import { useEffect, useMemo, useState, type ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import { TOPICS } from '../../shared/content';
import { LIMITS, type Ack, type FuseMode, type RoomState, type Settings } from '../../shared/protocol';
import { ask, ERRORS, leave, onFx } from './net';
import { buzz, sfx } from './sound';
import { Pix } from './stage/sprite';
import { copyText, Dialog, Icon, IconButton, SoundButton, useCountdown, useEdge, useMedia, useMore, useStore } from './ui';
import { onPickPlayer } from './world';

const Qr = ({ text }: { text: string }) => {
  const d = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let p = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) p += `M${x} ${y}h1v1h-1z`; return { n, p }; }, [text]);
  return <svg className="qr" viewBox={`-3 -3 ${d.n + 6} ${d.n + 6}`} role="img" aria-label="رمز QR للانضمام" shapeRendering="crispEdges"><rect x="-3" y="-3" width={d.n + 6} height={d.n + 6} fill="#eafcff" /><path d={d.p} fill="#050a1c" /></svg>;
};
const FUSES: [FuseMode, string][] = [['calm', 'هادئ'], ['normal', 'عادي'], ['hot', 'سريع']];
const LEVELS: [1 | 2 | 3, string][] = [[1, 'سهل'], [2, 'متوسط'], [3, 'صعب']];
const RARITY: [Settings['rarity'], string][] = [['off', 'بلا'], ['normal', 'عادية'], ['generous', 'سخية']];
const PACKS: [string, string[]][] = [['كل المواضيع', []], ['معلومات عامة', ['geo', 'history', 'science', 'people', 'nature']], ['رياضة', ['football', 'sports']], ['ترفيه', ['screen', 'games', 'music']], ['للعائلة', ['home', 'food', 'nature', 'creative', 'words']]];
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function Choice<T extends string | number>({ label, options, isOn, onPick }: { label: string; options: [T, string][]; isOn: (v: T) => boolean; onPick: (v: T) => void }) {
  return <div className="set"><span className="set-label">{label}</span><div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} type="button" aria-pressed={isOn(v)} onClick={() => onPick(v)}>{t}</button>)}</div></div>;
}
function Stepper({ label, value, min, max, onChange, children }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; children?: ReactNode }) {
  return <div className="set"><span className="set-label">{label}</span><div className="stepper"><button type="button" aria-label={`${label}: أكثر`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" /></button><b>{children ?? value}</b><button type="button" aria-label={`${label}: أقل`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" /></button></div></div>;
}
function Toggle({ label, on, onChange, yes, no }: { label: string; on: boolean; onChange: (v: boolean) => void; yes: string; no: string }) {
  return <div className="set"><span className="set-label">{label}<small>{on ? yes : no}</small></span><button type="button" className="toggle" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button></div>;
}

export function Lobby({ room }: { room: RoomState }) {
  const s = room.settings, host = room.hostId === room.you, players = room.players.filter((p) => !p.spectator), watchers = room.players.filter((p) => p.spectator), wide = useMedia('(min-width: 900px)');
  const [error, setError] = useState(''), [toast, setToast] = useState(''), [dialog, setDialog] = useState<'qr' | 'leave' | null>(null), [tab, setTab] = useState<'invite' | 'people' | 'settings'>('invite'), [picked, setPicked] = useState<string | null>(null);
  const { phaseEndsAt } = useStore(), left = useCountdown(phaseEndsAt);
  const start = useEdge(wide ? 'right' : null), end = useEdge(wide ? 'left' : null), foot = useEdge('bottom'), head = useEdge('top'), startMore = useMore(start), endMore = useMore(end), sheetMore = useMore();
  const link = `${location.origin}/room/${room.code}`, invite = `تحدٍّ جديد في فتيل! ادخل الغرفة وأجب قبل أن ينفجر وهّاج:\n${link}`;
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 1800); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (!error) return; const t = setTimeout(() => setError(''), 4000); return () => clearTimeout(t); }, [error]);
  useEffect(() => { if (!picked) return; const t = setTimeout(() => setPicked(null), 2500); return () => clearTimeout(t); }, [picked]);
  useEffect(() => onFx((f) => { if (f.t === 'join') sfx.join(); if (f.t === 'leave') sfx.leave(); }), []);
  useEffect(() => onPickPlayer((id) => { setTab('people'); setPicked(id); }), []);
  const run = async (event: Parameters<typeof ask>[0], ...a: unknown[]) => { const r = await ask<Ack>(event, ...a); if (!r.ok) setError(ERRORS[r.error]); return r.ok; };
  const patch = (p: Partial<Settings>) => { sfx.tap(); void run('room:settings', p); };
  const copy = async (t: string, m: string) => { sfx.tap(); if (await copyText(t)) { setToast(m); buzz(20); } };
  const share = async () => { try { await navigator.share({ title: 'فتيل', text: invite }); } catch { /* closed the sheet */ } };
  const enough = players.filter((p) => p.connected).length >= LIMITS.minPlayers;
  const toggleTopic = (id: string) => { const all = TOPICS.map((t) => t.id), cur = s.topics.length ? s.topics : all, next = cur.includes(id) ? cur.filter((t) => t !== id) : [...cur, id]; if (next.length) patch({ topics: next.length === all.length ? [] : next }); };
  const on = (id: string) => !s.topics.length || s.topics.includes(id);
  const kind = room.quick ? 'مباراة سريعة' : s.isPublic ? 'غرفة عامة' : 'غرفة خاصة';

  const Code = <button className="code-btn" data-testid="room-code" dir="ltr" onClick={() => copy(room.code, 'نُسخ الرمز')} aria-label={`رمز الغرفة ${room.code.split('').join(' ')}، اضغط لنسخه`}>{[...room.code].map((c, i) => <span key={i}>{c}</span>)}</button>;
  const Invite = <div className="invite">
    <a className="btn good" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" /> أرسل عبر واتساب</a>
    <button className="btn" data-testid="copy-link" onClick={() => copy(link, 'نُسخ الرابط')}><Icon name="link" /> انسخ الرابط</button>
    <button className="btn" onClick={() => copy(room.code, 'نُسخ الرمز')}><Icon name="copy" /> انسخ الرمز</button>
    <button className="btn" onClick={() => setDialog('qr')}><Icon name="qr" /> رمز QR</button>
    {'share' in navigator && <button className="btn" onClick={share}><Icon name="share" /> مشاركة</button>}
  </div>;
  const People = <ul className="people">{[...players, ...watchers].map((p) => (
    <li key={p.id} className={`${p.connected ? '' : 'away'}${p.id === room.you ? ' me' : ''}${picked === p.id ? ' picked' : ''}`}>
      <span className="thumb"><Pix anim={`${p.avatar}/idle`} face={[48, 40]} play={false} /></span>
      <span className="who"><bdi>{p.name}</bdi><small>{[p.id === room.you && 'أنت', p.id === room.hostId && 'المضيف', p.spectator && 'متفرج', !p.connected && 'انقطع اتصاله'].filter(Boolean).join('، ')}</small></span>
      {p.id === room.hostId && <Icon name="crown" />}{p.spectator && <Icon name="eye" />}
      {host && p.id !== room.you && <span className="acts">
        <IconButton icon="crown" label={`اجعل ${p.name} المضيف`} data-testid={`host-${p.id}`} onClick={() => run('room:host', { id: p.id })} />
        <IconButton icon="kick" tone="bad" label={`أخرج ${p.name} من الغرفة`} data-testid={`kick-${p.id}`} onClick={() => run('room:kick', { id: p.id })} /></span>}
    </li>))}</ul>;
  const Rules = host ? <div className="settings" aria-label="إعدادات اللعبة">
    <Choice label="الصعوبة" options={LEVELS} isOn={(v) => s.levels.includes(v)} onPick={(v) => { const n = s.levels.includes(v) ? s.levels.filter((x) => x !== v) : [...s.levels, v].sort(); if (n.length) patch({ levels: n }); }} />
    <Choice label="سرعة وهّاج" options={FUSES} isOn={(v) => s.fuse === v} onPick={(v) => patch({ fuse: v })} />
    <Choice label="مكافأة الندرة" options={RARITY} isOn={(v) => s.rarity === v} onPick={(v) => patch({ rarity: v })} />
    <Stepper label="القلوب لكل لاعب" value={s.hearts} min={1} max={LIMITS.maxHearts} onChange={(n) => patch({ hearts: n })}><span className="num">{s.hearts}</span><Icon name="heart" play={false} /></Stepper>
    <Stepper label="أقصى عدد للاعبين" value={s.maxPlayers} min={Math.max(LIMITS.minPlayers, players.length)} max={LIMITS.maxPlayers} onChange={(n) => patch({ maxPlayers: n })}><span className="num">{s.maxPlayers}</span><Icon name="people" /></Stepper>
    <Toggle label="غرفة عامة" on={s.isPublic} yes="يدخلها أي لاعب" no="بالرابط أو الرمز فقط" onChange={(v) => patch({ isPublic: v })} />
    <Toggle label="قفل الغرفة" on={s.locked} yes="لا يدخل أحد" no="الدخول متاح" onChange={(v) => patch({ locked: v })} />
    <div className="set col"><span className="set-label">المواضيع</span>
      <div className="packs">{PACKS.map(([t, ids]) => <button key={t} type="button" aria-pressed={same(ids, s.topics)} onClick={() => patch({ topics: ids })}>{t}</button>)}</div>
      <div className="topics">{TOPICS.map((t) => <button key={t.id} type="button" aria-pressed={on(t.id)} onClick={() => toggleTopic(t.id)}><i />{t.name}</button>)}</div></div>
  </div> : <dl className="summary">
    <div><dt>الصعوبة</dt><dd>{LEVELS.filter(([v]) => s.levels.includes(v)).map(([, t]) => t).join('، ')}</dd></div>
    <div><dt>سرعة وهّاج</dt><dd>{FUSES.find(([v]) => v === s.fuse)![1]}</dd></div>
    <div><dt>القلوب</dt><dd>{Array.from({ length: s.hearts }, (_, i) => <Icon key={i} name="heart" play={false} />)}</dd></div>
    <div><dt>مكافأة الندرة</dt><dd>{RARITY.find(([v]) => v === s.rarity)![1]}</dd></div>
    <div><dt>المواضيع</dt><dd>{s.topics.length ? TOPICS.filter((t) => s.topics.includes(t.id)).map((t) => t.name).join('، ') : 'كل المواضيع'}</dd></div>
  </dl>;

  const count = <span className="count" dir="ltr">{players.length}/{s.maxPlayers}</span>;
  const wait = room.quick && left !== null ? <>تبدأ المباراة بعد <b className="num">{left}</b></> : enough ? (host ? 'الجميع بانتظار إشارتك' : 'بانتظار المضيف ليبدأ') : 'بانتظار لاعب آخر';
  const Dock = <footer className="dock" ref={wide ? foot : undefined}>
    {error && <p className="error" role="alert"><Icon name="cross" />{error}</p>}
    {host || room.quick ? <button className="btn main big" data-testid="start-game" disabled={!enough || (!host && room.quick)} onClick={() => run('room:start')}>{!enough ? 'أرسل الرابط لصديق كي تبدأ' : !host && left !== null ? `تبدأ بعد ${left}` : 'ابدأ اللعبة'}</button> : <p className="waiting">{wait}</p>}
  </footer>;
  const tabs = [['invite', 'link', 'الدعوة'], ['people', 'people', 'اللاعبون'], ['settings', 'gear', host ? 'الإعدادات' : 'القواعد']] as const;
  return (
    <div className="lobby">
      <header className="topbar" ref={head}>
        <IconButton icon="exit" label="غادر الغرفة" onClick={() => setDialog('leave')} />
        <span className="topbar-mid">{wide ? <span className="plaque">{kind}{s.locked && <Icon name="lock" />}<i className="sep" />{wait}</span> : Code}</span>
        <SoundButton />
      </header>
      {wide ? <>
        <section className="panel side start" ref={startMore}><h2>رمز الغرفة</h2>{Code}{Invite}<hr /><h2>اللاعبون {count}</h2>{People}</section>
        <section className="panel side end" ref={endMore}><h2>{host ? 'إعدادات اللعبة' : 'قواعد هذه الغرفة'}</h2><hr />{Rules}</section>
        {Dock}
      </> : <div className="sheet" ref={foot}>
        <div className="panel">
          <div className="tabs" role="tablist">{tabs.map(([k, i, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><Icon name={i} /> {t}{k === 'people' && count}</button>)}</div>
          <div className={`sheet-body${tab === 'invite' ? ' fit' : ''}`} ref={sheetMore}>{tab === 'invite' ? Invite : tab === 'people' ? People : Rules}</div>
        </div>
        {Dock}
      </div>}
      {toast && <div className="toast" role="status"><Icon name="check" />{toast}</div>}
      {dialog === 'qr' && <Dialog title="امسح الرمز للانضمام" onClose={() => setDialog(null)}><Qr text={link} /><p dir="ltr" className="qr-link">{link.replace(/^https?:\/\//, '')}</p><button className="btn" onClick={() => setDialog(null)}>إغلاق</button></Dialog>}
      {dialog === 'leave' && <LeaveDialog onClose={() => setDialog(null)} playing={false} />}
    </div>
  );
}
export function LeaveDialog({ onClose, playing }: { onClose: () => void; playing: boolean }) {
  return <Dialog title="هل تريد المغادرة؟" onClose={onClose}><p>{playing ? 'ستخرج من المباراة ولن تعود إلى مكانك فيها.' : 'يمكنك العودة لاحقًا بالرابط نفسه.'}</p><div className="two"><button className="btn main" onClick={onClose}>ابقَ في الغرفة</button><button className="btn bad" data-testid="leave-confirm" onClick={leave}>غادر</button></div></Dialog>;
}
