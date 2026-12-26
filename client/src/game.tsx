import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { TIER_NAMES, TOPICS, type Tier } from '../../shared/content';
import { LIMITS, REACTIONS, type Ack, type AnswerReply, type Fx, type RoomState } from '../../shared/protocol';
import { ask, getStore, onFx, set, tell } from './net';
import { LeaveDialog } from './lobby';
import { buzz, sfx, startBeat, stopBeat } from './sound';
import { Pix } from './stage/sprite';
import { HeartGauge, Icon, IconButton, reducedMotion, SoundButton, tierColor, useEdge, useMedia, useStore } from './ui';

type Note = { kind: 'bad' | 'good' | 'info'; text: string; report?: { questionId: string; text: string } } | null;
type Cheer = { id: number; player: string; text: string; tier: Tier; points: number } | null;
const TOPIC = Object.fromEntries(TOPICS.map((t) => [t.id, t.name])), FACES = ['ضحك', 'نار', 'صراخ', 'تصفيق', 'جمجمة', 'نوم'];

/** Square sparks thrown out of an accepted answer; more of them, further and hotter, the rarer it is. */
function spray(el: HTMLElement | null, tier: Tier) {
  if (!el || reducedMotion()) return;
  const n = tier * 7, colors = [tierColor(tier), '#ffffff', tier >= 5 ? '#ffd766' : tierColor(tier)];
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i'), a = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = 70 + tier * 26 * (0.4 + Math.random()), s = 2 * (1 + Math.floor(Math.random() * (tier > 3 ? 4 : 3)));
    b.className = 'spark'; b.style.cssText = `width:${s}px;height:${s}px;background:${colors[i % 3]}`; el.append(b);
    b.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d * 1.3}px,${Math.sin(a) * d * 0.6}px)`, opacity: 1, offset: 0.6 }, { transform: `translate(${Math.cos(a) * d * 1.4}px,${Math.sin(a) * d * 0.6 - 26}px)`, opacity: 0 }], { duration: 620 + tier * 130 * Math.random() + tier * 60, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => b.remove();
  }
}
const Pips = ({ tier }: { tier: Tier }) => <span className="pips" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map((n) => <i key={n} className={n <= tier ? 'on' : ''} />)}</span>;

export function Game({ room }: { room: RoomState }) {
  const { typing } = useStore(), wide = useMedia('(min-width: 900px)');
  const me = room.players.find((p) => p.id === room.you);
  const name = useCallback((id: string | null) => room.players.find((p) => p.id === id)?.name ?? '', [room.players]);
  const playing = !!me && !me.spectator && me.alive, mine = room.phase === 'play' && room.holder === room.you;
  const [text, setText] = useState(''), [note, setNote] = useState<Note>(null), [cheer, setCheer] = useState<Cheer>(null), [shake, setShake] = useState(0);
  const [leaving, setLeaving] = useState(false), [reactOpen, setReactOpen] = useState(false);
  const head = useEdge('top'), foot = useEdge('bottom'), side = useEdge(wide ? 'left' : null), banner = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null), busy = useRef(false), names = useRef(name); names.current = name;

  const say = useCallback((n: Note, ms = 2600) => { setNote(n); if (n) setTimeout(() => setNote((c) => (c === n ? null : c)), n.report ? 6500 : ms); }, []);

  useEffect(() => onFx((f: Fx, s) => {
    const you = s.you;
    if (f.t === 'pass') {
      sfx.pass(); sfx.correct(f.tier);
      const c = { id: Math.random(), player: f.from, text: f.text, tier: f.tier, points: f.points };
      setCheer(c); setTimeout(() => setCheer((x) => (x === c ? null : x)), f.tier >= 4 ? 2100 : f.tier === 3 ? 1600 : 1000);
      if (f.from === you && f.tier >= 3) buzz([30, 40, 30]);
    } else if (f.t === 'heart') sfx.heart();
    else if (f.t === 'boom') { stopBeat(); sfx.boom(); buzz(f.player === you ? [120, 50, 260] : [70, 40, 90]); if (f.out) setTimeout(sfx.out, 900); }
    else if (f.t === 'heat') { startBeat(f.level); if (s.holder === you) buzz(f.level === 3 ? [40, 60, 40, 60, 40] : 35); }
    else if (f.t === 'start') sfx.start();
    else if (f.t === 'newQuestion') { sfx.question(); setNote(null); setText(''); if (f.reason === 'exhausted') say({ kind: 'info', text: 'نفدت الإجابات! إليكم سؤالًا جديدًا.' }); }
    else if (f.t === 'host' && f.player === you) say({ kind: 'info', text: 'أصبحت مضيف الغرفة.' });
    else if (f.t === 'leave') { const n = names.current(f.player); if (n) say({ kind: 'info', text: `غادر ${n}` }); }
  }), [say]);
  useEffect(() => { if (cheer && !room.question?.plain) spray(banner.current, cheer.tier); }, [cheer]);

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
  const sendTyping = (t: string) => { set({ typing: { ...getStore().typing, [room.you]: t || null } }); clearTimeout(pending.current); const wait = 130 - (Date.now() - lastSent.current); const go = () => { lastSent.current = Date.now(); tell('game:typing', { text: t }); }; if (wait <= 0) go(); else pending.current = setTimeout(go, wait); };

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

  const holderName = name(room.holder), heat = room.phase === 'play' ? room.heat : 0, plain = !!room.question?.plain, tier = (t: Tier) => (plain ? TIER_COLORLESS : tierColor(t));
  const turn = room.phase === 'boom' && room.boom ? { cls: 'hot', title: room.boom.player === room.you ? 'انفجر وهّاج عندك' : `انفجر وهّاج عند ${name(room.boom.player)}`, hint: '' }
    : room.phase === 'intro' ? { cls: '', title: room.holder === room.you ? 'ستبدأ أنت' : holderName ? `يبدأ ${holderName}` : 'استعدوا', hint: '' }
    : mine ? { cls: heat >= 2 ? 'mine hot' : 'mine', title: 'دورك!', hint: heat >= 2 ? 'أسرع قبل أن ينفجر!' : 'اكتب إجابتك' }
    : { cls: heat >= 2 ? 'warm' : '', title: `دور ${holderName}`, hint: heat >= 2 ? 'وهّاج على وشك الانفجار!' : typing[room.holder ?? ''] ? 'يكتب الآن' : 'يفكر' };
  let center;
  if (room.phase === 'intro') center = <div className="banner intro" key={'i' + room.question?.id}><small>{room.round > 0 ? <>الجولة <b className="num">{room.round}</b></> : 'سؤال جديد'}</small><b>{TOPIC[room.question?.topic ?? ''] ?? 'استعدوا'}</b></div>;
  else if (room.phase === 'boom' && room.boom) center = <div className="banner boom" key={'b' + room.round}><b>{room.boom.player === room.you ? 'انفجر وهّاج عندك!' : `انفجر وهّاج عند ${name(room.boom.player)}!`}</b><small>{room.boom.out ? <><Icon name="skull" /> خرج من المباراة</> : <><Pix anim="icon/heart_break" /> خسر قلبًا</>}</small></div>;
  else if (cheer) center = <div className={`banner cheer t${plain ? 1 : cheer.tier}`} key={cheer.id} style={{ '--tier': tier(cheer.tier) } as React.CSSProperties} ref={banner}><b style={{ '--n': Math.max(6, cheer.text.length) } as React.CSSProperties}><bdi>{cheer.text}</bdi></b>{!plain && <small><Pips tier={cheer.tier} />{cheer.tier === 6 ? 'إجابة أسطورية!' : `إجابة ${TIER_NAMES[cheer.tier]}`}</small>}</div>;

  const used = [...room.used].reverse(), keep = (e: React.PointerEvent) => e.preventDefault(); // never steal focus from the answer box: the phone keyboard would close
  return (
    <div className={`game h${heat}${mine ? ' my-turn' : ''}${room.phase === 'boom' ? ' booming' : ''}`}>
      <header className="qbar" ref={head}>
        <IconButton icon="exit" label="غادر المباراة" onPointerDown={keep} onClick={() => setLeaving(true)} />
        <div className="qbox">
          <div className="panel qpanel"><h1 className="question" data-testid="question" key={room.question?.id}>{room.question?.text ?? '…'}</h1></div>
          <p className={`turn ${turn.cls}`} data-testid="turn"><b>{turn.title}</b>{turn.hint && <span>{turn.hint}</span>}</p>
        </div>
        <SoundButton />
      </header>
      <div className="mid" aria-live="polite">{center}</div>
      {wide && <aside className="used panel" aria-label="الإجابات السابقة" ref={side}><h2>قيلت حتى الآن <span className="count">{room.used.length}</span></h2><hr />
        <ol>{used.map((u, i) => <li key={room.used.length - i} style={{ '--tier': tier(u.tier) } as React.CSSProperties}><bdi>{u.text}</bdi><small>{name(u.by)}</small></li>)}</ol>{!used.length && <p className="empty">كل الإجابات متاحة</p>}</aside>}
      <footer className="foot" ref={foot}>
        <div className="status" aria-live="polite">
          {note ? <p className={`note ${note.kind}`}><Icon name={note.kind === 'bad' ? 'cross' : note.kind === 'good' ? 'check' : 'flag'} /><span>{note.text}</span>{note.report && <button className="btn small" onPointerDown={keep} onClick={report}>إجابتي صحيحة</button>}</p>
            : room.phase === 'boom' && room.boom?.missed.length ? <p className="note missed"><span>كان يمكن أن تقولوا: <b>{room.boom.missed.join('، ')}</b></span></p>
            : !wide && <div className="strip" aria-hidden="true">{used.slice(0, 30).map((u, i) => <span key={room.used.length - i} style={{ '--tier': tier(u.tier) } as React.CSSProperties}>{u.text}</span>)}{!used.length && <em>لم تُقل أي إجابة بعد</em>}</div>}
        </div>
        <div className={`console${mine ? ' mine' : ''}`}>
          <div className="react-box">
            <button type="button" className="ib" aria-expanded={reactOpen} aria-label="تفاعل" data-tip="تفاعل" onPointerDown={keep} onClick={() => setReactOpen((o) => !o)}><Icon name="smile" size={1.5} /></button>
            {reactOpen && <div className="faces">{REACTIONS.map((r, i) => <button key={r} type="button" onPointerDown={keep} onClick={() => { tell('react', { emoji: r }); setReactOpen(false); }} aria-label={`أرسل تفاعل: ${FACES[i]}`}><Pix anim={`react/${i}`} scale={1.5} /></button>)}</div>}
          </div>
          {playing ? (
            <form className="answer" onSubmit={submit}>
              {room.settings.rarity !== 'off' && <span className="my-gauge" title="كلما ندرت إجابتك اقترب قلب جديد"><HeartGauge progress={me!.progress} size={1.5} /></span>}
              <input ref={input} key="a" data-testid="answer-input" className={shake ? `sh${shake % 2}` : ''} value={text} maxLength={LIMITS.answerMax} onChange={(e) => { setText(e.target.value); if (mine) sendTyping(e.target.value); }} placeholder={mine ? 'اكتب إجابتك هنا' : 'جهّز إجابتك'} aria-label="إجابتك" dir="auto" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send" />
              <button className={`btn send${mine ? ' main' : ''}`} data-testid="answer-submit" onPointerDown={keep} aria-label="أرسل الإجابة" disabled={!text.trim()}><Icon name="send" size={1.5} /></button>
            </form>
          ) : <p className="watching"><Icon name="eye" /> {me?.spectator ? 'أنت تشاهد، وستلعب في المباراة القادمة' : 'خرجت من المباراة، شجّع من بقي!'}</p>}
        </div>
      </footer>
      {leaving && <LeaveDialog playing={playing} onClose={() => setLeaving(false)} />}
    </div>
  );
}
const TIER_COLORLESS = '#dbe7f2';
