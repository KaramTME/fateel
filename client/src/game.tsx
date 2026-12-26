import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { TIER_NAMES, TOPICS, type Tier } from '../../shared/content';
import { LIMITS, REACTIONS, type Ack, type AnswerReply, type Fx, type RoomState } from '../../shared/protocol';
import { Arena } from './arena';
import { Burst } from './bomb';
import type { Mood } from './characters';
import { ask, onFx, tell } from './net';
import { confetti } from './confetti';
import { LeaveDialog } from './lobby';
import { buzz, sfx, startBeat, stopBeat } from './sound';
import { HeartGauge, Icon, SoundButton, tierColor, useStore } from './ui';

type Note = { kind: 'bad' | 'good' | 'info'; text: string; report?: { questionId: string; text: string } } | null;
type Cheer = { id: number; player: string; text: string; tier: Tier; points: number } | null;
/** Shrinks a long word so it never breaks in the middle of the rug. */
const fit = (t: string, room: number) => ({ display: 'block', fontSize: `${Math.min(1, room / Math.max(...t.split(' ').map((w) => w.length), 1)).toFixed(2)}em` });
const TOPIC = Object.fromEntries(TOPICS.map((t) => [t.id, t.name]));

export function Game({ room }: { room: RoomState }) {
  const { typing } = useStore();
  const me = room.players.find((p) => p.id === room.you), seats = room.players.filter((p) => !p.spectator);
  const name = useCallback((id: string | null) => room.players.find((p) => p.id === id)?.name ?? '', [room.players]);
  const playing = !!me && !me.spectator && me.alive, mine = room.phase === 'play' && room.holder === room.you;
  const [text, setText] = useState(''), [note, setNote] = useState<Note>(null), [cheer, setCheer] = useState<Cheer>(null), [happy, setHappy] = useState<string | null>(null), [shake, setShake] = useState(0);
  const [floats, setFloats] = useState<{ id: number; player: string; text: string; color: string }[]>([]), [leaving, setLeaving] = useState(false), [reactOpen, setReactOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null), busy = useRef(false), names = useRef(name); names.current = name;

  const say = useCallback((n: Note, ms = 2600) => { setNote(n); if (n) setTimeout(() => setNote((c) => (c === n ? null : c)), n.report ? 6500 : ms); }, []);
  const float = useCallback((player: string, t: string, color: string) => { const id = Math.random(); setFloats((f) => [...f.slice(-10), { id, player, text: t, color }]); setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 1500); }, []);

  useEffect(() => onFx((f: Fx, s) => {
    const you = s.you;
    if (f.t === 'pass') {
      sfx.pass(); sfx.correct(f.tier); setHappy(f.from); setTimeout(() => setHappy((h) => (h === f.from ? null : h)), 1300);
      const c = { id: Math.random(), player: f.from, text: f.text, tier: f.tier, points: f.points };
      setCheer(c); setTimeout(() => setCheer((x) => (x === c ? null : x)), f.tier >= 4 ? 2100 : f.tier === 3 ? 1600 : 1000);
      if (f.points) float(f.from, `+${f.points}`, '#FFC02E');
      if (f.tier >= 3 && !s.question?.plain) confetti(f.tier * 14, [tierColor(f.tier), '#FFC02E', '#fff']);
      if (f.from === you && f.tier >= 3) buzz([30, 40, 30]);
    } else if (f.t === 'heart') { sfx.heart(); float(f.player, '♥ قلب!', '#FF8C7A'); }
    else if (f.t === 'boom') { stopBeat(); sfx.boom(); buzz(f.player === you ? [120, 50, 260] : [70, 40, 90]); confetti(90, ['#F2452F', '#FFC02E', '#F58FB0', '#fff'], true); if (f.out) setTimeout(sfx.out, 900); }
    else if (f.t === 'heat') { startBeat(f.level); if (s.holder === you) buzz(f.level === 3 ? [40, 60, 40, 60, 40] : 35); }
    else if (f.t === 'start') sfx.start();
    else if (f.t === 'newQuestion') { sfx.question(); setNote(null); setText(''); if (f.reason === 'exhausted') say({ kind: 'info', text: 'نفدت الإجابات! إليكم سؤالًا جديدًا.' }); }
    else if (f.t === 'wrong' && f.player !== you) float(f.player, f.text ? `✕ ${f.text}` : '✕', '#FFD3CC');
    else if (f.t === 'host' && f.player === you) say({ kind: 'info', text: 'أصبحت مضيف الغرفة.' });
    else if (f.t === 'leave') { const n = names.current(f.player); if (n) say({ kind: 'info', text: `غادر ${n}` }); }
  }), [float, say]);

  // the drums run only while the fuse is burning
  useEffect(() => { if (room.phase === 'play') startBeat(room.heat); else stopBeat(); }, [room.phase, room.heat]);
  useEffect(() => stopBeat, []);
  useEffect(() => { if (mine) { sfx.turn(); buzz(60); input.current?.focus({ preventScroll: true }); if (text) sendTyping(text); } }, [mine, room.turn]);
  useEffect(() => { if (playing) input.current?.focus({ preventScroll: true }); }, [playing]);
  useEffect(() => { // on a computer, typing anywhere goes into the answer box
    const k = (e: KeyboardEvent) => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !leaving && document.activeElement !== input.current) input.current?.focus({ preventScroll: true }); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [leaving]);

  const lastSent = useRef(0), pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sendTyping = (t: string) => { clearTimeout(pending.current); const wait = 130 - (Date.now() - lastSent.current); const go = () => { lastSent.current = Date.now(); tell('game:typing', { text: t }); }; if (wait <= 0) go(); else pending.current = setTimeout(go, wait); };

  const submit = async (e: FormEvent) => {
    e.preventDefault(); const t = text.trim(); if (!t || busy.current) return;
    if (!mine) { say({ kind: 'info', text: room.phase === 'play' ? 'إجابتك جاهزة، أرسلها عندما يصل دورك.' : 'انتظر حتى يبدأ السؤال.' }); return; }
    busy.current = true; clearTimeout(pending.current);
    const questionId = room.question?.id ?? '';
    const r = await ask<AnswerReply & { error?: string }>('game:answer', { text: t, turn: room.turn });
    busy.current = false;
    if (r.ok) { setText((cur) => (cur.trim() === t ? '' : cur)); setNote(null); return; }
    if (r.error) { say({ kind: 'bad', text: 'لم تصل إجابتك، أعد إرسالها.' }); return; }
    if (r.why === 'stale') return;
    const texts = { wrong: 'ليست صحيحة، جرّب إجابة أخرى', close: 'قريبة جدًا! راجع الكتابة', ambiguous: 'من تقصد؟ اكتب الاسم كاملًا', slow: 'تمهّل لحظة ثم أعد المحاولة' } as const;
    if (r.why === 'used') { sfx.used(); say({ kind: 'bad', text: r.by === room.you ? `سبق أن قلت «${r.text}»!` : `سبق أن قالها ${names.current(r.by)}!` }); }
    else { sfx.wrong(); say({ kind: 'bad', text: texts[r.why], report: r.why !== 'slow' && r.canReport ? { questionId, text: t } : undefined }); }
    buzz(40); setShake((n) => n + 1); input.current?.select();
  };
  const report = async () => { if (!note?.report) return; const p = note.report; say({ kind: 'good', text: 'شكرًا، سنراجع إجابتك.' }); await ask<Ack>('game:report', p); input.current?.focus({ preventScroll: true }); };

  const moods = useMemo(() => {
    const m: Record<string, Mood> = {};
    for (const p of seats) m[p.id] = !p.alive && !(room.phase === 'boom' && room.boom?.player === p.id) ? 'out' : room.phase === 'boom' ? (p.id === room.boom?.player ? 'hurt' : 'happy') : p.id === room.holder && room.phase === 'play' ? (typing[p.id] && room.heat < 3 ? 'type' : 'scared') : p.id === happy ? 'happy' : 'idle';
    return m;
  }, [seats, room.phase, room.holder, room.heat, room.boom, typing, happy]);

  const holderName = name(room.holder), heard = room.holder ? typing[room.holder] : undefined, live = mine ? text : heard;
  const heat = room.phase === 'play' ? room.heat : 0;
  let center;
  if (room.phase === 'intro') center = <div className="c-intro" key={room.question?.id}><b>{TOPIC[room.question?.topic ?? ''] ?? 'استعدوا'}</b><span>{room.holder === room.you ? 'ستبدأ أنت!' : holderName ? `يبدأ ${holderName}` : 'استعدوا'}</span></div>;
  else if (room.phase === 'boom' && room.boom) center = <div className="c-boom"><b>{room.boom.player === room.you ? 'انفجرت عندك!' : `انفجرت عند ${name(room.boom.player)}!`}</b><span>{room.boom.out ? 'خرج من المباراة' : 'خسر قلبًا'}</span></div>;
  else if (cheer) center = <div className={`c-cheer t${cheer.tier}`} key={cheer.id} style={{ color: tierColor(cheer.tier) }}><b><i style={fit(cheer.text, cheer.tier >= 5 ? 7 : 8.5)}>{cheer.text}</i></b>{cheer.tier >= 2 && !room.question?.plain && <span>{cheer.tier === 6 ? 'إجابة أسطورية!' : `إجابة ${TIER_NAMES[cheer.tier]}!`}</span>}</div>;
  else center = <div className={`c-turn${mine ? ' mine' : ''}`}><b data-testid="turn">{mine ? 'دورك!' : `دور ${holderName}`}</b>{live ? <span className="live"><i style={fit(live, 11)}>{live}</i></span> : <span className="hint">{mine ? (room.heat >= 2 ? 'أسرع قبل أن تنفجر!' : 'اكتب إجابتك') : room.heat >= 2 ? 'القنبلة على وشك الانفجار!' : 'يفكر…'}</span>}</div>;

  const used = [...room.used].reverse();
  return (
    <div className={`game${mine ? ' my-turn' : ''}${room.phase === 'boom' ? ' booming' : ''}`}>
      <header className="q-head">
        <button className="icon-btn" onClick={() => setLeaving(true)} aria-label="غادر المباراة"><Icon name="close" /></button>
        <h1 className="question" data-testid="question" key={room.question?.id}>{room.question?.text ?? '…'}</h1>
        <SoundButton />
      </header>
      <div className="stage">
        <Arena room={room} players={seats} moods={moods} heat={heat} holder={room.phase === 'boom' ? null : room.holder} floats={floats} boomAt={room.phase === 'boom' ? room.boom?.player : null} burst={<Burst />}>{center}</Arena>
        <div className={`react-bar${reactOpen ? ' open' : ''}`}>
          <button className="icon-btn" aria-expanded={reactOpen} aria-label="تفاعل" onPointerDown={(e) => e.preventDefault()} onClick={() => setReactOpen((o) => !o)}><Icon name="smile" size={26} /></button>
          {reactOpen && REACTIONS.map((r) => <button key={r} className="emoji" onPointerDown={(e) => e.preventDefault()} onClick={() => { tell('react', { emoji: r }); setReactOpen(false); }} aria-label={`أرسل ${r}`}>{r}</button>)}
        </div>
      </div>
      <aside className="used" aria-label="الإجابات السابقة"><h2>قيلت حتى الآن <span>{room.used.length || ''}</span></h2>
        <ol>{used.map((u, i) => <li key={room.used.length - i} style={{ color: room.question?.plain ? '#fff' : tierColor(u.tier) }}><bdi>{u.text}</bdi><small>{name(u.by)}</small></li>)}</ol>{!used.length && <p className="muted">كل الإجابات متاحة</p>}</aside>
      <div className="status" aria-live="polite">
        {note ? <p className={`note ${note.kind}`}>{note.text}{note.report && <button onPointerDown={(e) => e.preventDefault()} onClick={report}>إجابتي صحيحة</button>}</p>
          : room.phase === 'boom' && room.boom?.missed.length ? <p className="note info missed">كان يمكن أن تقولوا: <b>{room.boom.missed.join('، ')}</b></p>
          : <div className="strip" aria-hidden="true">{used.slice(0, 30).map((u, i) => <span key={room.used.length - i} style={{ color: room.question?.plain ? '#fff' : tierColor(u.tier) }}>{u.text}</span>)}{!used.length && <em>لم تُقل أي إجابة بعد</em>}</div>}
      </div>
      {playing ? (
        <form className={`answer${mine ? ' mine' : ''}`} onSubmit={submit}>
          {room.settings.rarity !== 'off' && <span className="my-gauge" title="كلما ندرت إجابتك اقترب قلب جديد"><HeartGauge progress={me!.progress} size={34} /></span>}
          <input ref={input} key="a" data-testid="answer-input" className={shake ? `sh${shake % 2}` : ''} value={text} maxLength={LIMITS.answerMax} onChange={(e) => { setText(e.target.value); if (mine) sendTyping(e.target.value); }} placeholder={mine ? 'اكتب إجابتك هنا' : 'جهّز إجابتك'} aria-label="إجابتك" dir="auto" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send" />
          <button data-testid="answer-submit" onPointerDown={(e) => e.preventDefault()} aria-label="أرسل الإجابة" disabled={!text.trim()}><Icon name="send" size={26} /></button>
        </form>
      ) : <p className="watching"><Icon name="eye" /> {me?.spectator ? 'أنت تشاهد، وستلعب في المباراة القادمة' : 'خرجت من المباراة، شجّع من بقي!'}</p>}
      {leaving && <LeaveDialog playing={playing} onClose={() => setLeaving(false)} />}
    </div>
  );
}
