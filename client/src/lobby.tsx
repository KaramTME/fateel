import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { TOPICS } from '../../shared/content';
import { LIMITS, type Ack, type FuseMode, type RoomState, type Settings } from '../../shared/protocol';
import { Arena } from './arena';
import type { Mood } from './characters';
import { ask, ERRORS, leave, onFx } from './net';
import { buzz, sfx } from './sound';
import { copyText, Dialog, Icon, SoundButton, useCountdown, useStore, WhatsApp } from './ui';

const Qr = ({ text }: { text: string }) => {
  const d = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let p = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) p += `M${x} ${y}h1v1h-1z`; return { n, p }; }, [text]);
  return <svg className="qr" viewBox={`-3 -3 ${d.n + 6} ${d.n + 6}`} role="img" aria-label="رمز QR للانضمام" shapeRendering="crispEdges"><rect x="-3" y="-3" width={d.n + 6} height={d.n + 6} fill="#fff" /><path d={d.p} fill="#2B1638" /></svg>;
};
const FUSES: [FuseMode, string][] = [['calm', 'هادئ'], ['normal', 'عادي'], ['hot', 'سريع']];
const LEVELS: [1 | 2 | 3, string][] = [[1, 'سهل'], [2, 'متوسط'], [3, 'صعب']];
const RARITY: [Settings['rarity'], string][] = [['off', 'بلا مكافأة'], ['normal', 'عادية'], ['generous', 'سخية']];
const PACKS: [string, string[]][] = [['كل المواضيع', []], ['معلومات عامة', ['geo', 'history', 'science', 'people', 'nature']], ['رياضة', ['football', 'sports']], ['ترفيه', ['screen', 'games', 'music']], ['للعائلة', ['home', 'food', 'nature', 'creative', 'words']]];
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function Choice<T extends string | number>({ label, options, isOn, onPick, note }: { label: string; options: [T, string][]; isOn: (v: T) => boolean; onPick: (v: T) => void; note?: string }) {
  return <div className="set"><span className="set-label">{label}{note && <small>{note}</small>}</span><div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} type="button" aria-pressed={isOn(v)} onClick={() => onPick(v)}>{t}</button>)}</div></div>;
}
function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return <div className="set"><span className="set-label">{label}</span><div className="stepper"><button type="button" aria-label={`${label}: أكثر`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button><b>{value}</b><button type="button" aria-label={`${label}: أقل`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button></div></div>;
}

export function Lobby({ room }: { room: RoomState }) {
  const s = room.settings, host = room.hostId === room.you, players = room.players.filter((p) => !p.spectator), watchers = room.players.filter((p) => p.spectator);
  const [error, setError] = useState(''), [toast, setToast] = useState(''), [dialog, setDialog] = useState<'qr' | 'leave' | null>(null), [menu, setMenu] = useState<string | null>(null), [moods, setMoods] = useState<Record<string, Mood>>({});
  const { phaseEndsAt } = useStore(), left = useCountdown(phaseEndsAt);
  const link = `${location.origin}/room/${room.code}`, invite = `تحدٍّ جديد في فتيل! ادخل الغرفة وأجب قبل أن تنفجر القنبلة:\n${link}`;
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 1800); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (!error) return; const t = setTimeout(() => setError(''), 4000); return () => clearTimeout(t); }, [error]);
  useEffect(() => onFx((f) => { if (f.t === 'join') { sfx.join(); setMoods((m) => ({ ...m, [f.player]: 'happy' })); setTimeout(() => setMoods((m) => ({ ...m, [f.player]: 'idle' })), 1300); } if (f.t === 'leave') sfx.leave(); }), []);
  const run = async (event: Parameters<typeof ask>[0], ...a: unknown[]) => { const r = await ask<Ack>(event, ...a); if (!r.ok) setError(ERRORS[r.error]); return r.ok; };
  const patch = (p: Partial<Settings>) => { sfx.tap(); void run('room:settings', p); };
  const copy = async (t: string, m: string) => { sfx.tap(); if (await copyText(t)) { setToast(m); buzz(20); } };
  const share = async () => { try { await navigator.share({ title: 'فتيل', text: invite }); } catch { /* closed the sheet */ } };
  const enough = players.filter((p) => p.connected).length >= LIMITS.minPlayers;
  const toggleTopic = (id: string) => { const all = TOPICS.map((t) => t.id), cur = s.topics.length ? s.topics : all, next = cur.includes(id) ? cur.filter((t) => t !== id) : [...cur, id]; if (next.length) patch({ topics: next.length === all.length ? [] : next }); };
  const on = (id: string) => !s.topics.length || s.topics.includes(id);
  return (
    <div className="page lobby">
      <header className="bar"><button className="icon-btn" onClick={() => setDialog('leave')} aria-label="غادر الغرفة"><Icon name="close" /></button>
        <span className="bar-title">{room.quick ? 'مباراة عامة' : s.isPublic ? 'غرفة عامة' : 'غرفة خاصة'}{s.locked ? '، مقفلة' : ''}</span><SoundButton /></header>
      <div className="lobby-grid">
        <section className="invite-panel">
          <p className="muted">رمز الغرفة</p>
          <button className="room-code" data-testid="room-code" dir="ltr" onClick={() => copy(room.code, 'نُسخ الرمز')} aria-label={`رمز الغرفة ${room.code.split('').join(' ')}، اضغط لنسخه`}>{room.code}</button>
          <div className="share">
            <a className="btn wa" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer"><WhatsApp /> أرسل عبر واتساب</a>
            <button className="btn quiet" data-testid="copy-link" onClick={() => copy(link, 'نُسخ الرابط')}><Icon name="copy" /> انسخ الرابط</button>
            <button className="btn quiet" onClick={() => copy(room.code, 'نُسخ الرمز')}>انسخ الرمز</button>
            <button className="btn quiet" onClick={() => setDialog('qr')}><Icon name="qr" /> رمز QR</button>
            {'share' in navigator && <button className="btn quiet" onClick={share}><Icon name="share" /> مشاركة</button>}
          </div>
        </section>
        <section className="lobby-people">
          <div className="lobby-arena"><Arena room={room} players={players} moods={moods} heat={0} holder={null} lobby>
            <span className="lobby-count">{players.length} <small>من {s.maxPlayers}</small></span>
            <span className="lobby-wait">{room.quick && left !== null ? `تبدأ المباراة بعد ${left}` : enough ? (host ? 'الجميع بانتظار إشارتك' : 'بانتظار المضيف ليبدأ') : 'بانتظار لاعب آخر'}</span>
          </Arena></div>
          <ul className="people">{[...players, ...watchers].map((p) => (
            <li key={p.id} className={p.connected ? '' : 'away'}>
              <bdi>{p.name}</bdi>{p.id === room.you && <small>أنت</small>}{p.id === room.hostId && <small className="host"><Icon name="crown" size={15} fill /> المضيف</small>}{p.spectator && <small><Icon name="eye" size={15} /> متفرج</small>}{!p.connected && <small>انقطع اتصاله</small>}
              {host && p.id !== room.you && <span className="acts">
                <button data-testid={`host-${p.id}`} className="act" onClick={() => run('room:host', { id: p.id })} aria-label={`اجعل ${p.name} المضيف`} title="اجعله المضيف"><Icon name="crown" size={18} /></button>
                <button data-testid={`kick-${p.id}`} className={`act bad${menu === p.id ? ' sure' : ''}`} onClick={() => run('room:kick', { id: p.id })} aria-label={`أخرج ${p.name} من الغرفة`} title="أخرجه"><Icon name="kick" size={18} /></button></span>}
            </li>))}</ul>
        </section>
        <section className="settings" aria-label="إعدادات اللعبة">
          {host ? <>
            <h2>إعدادات اللعبة</h2>
            <Choice label="صعوبة الأسئلة" options={LEVELS} isOn={(v) => s.levels.includes(v)} onPick={(v) => { const n = s.levels.includes(v) ? s.levels.filter((x) => x !== v) : [...s.levels, v].sort(); if (n.length) patch({ levels: n }); }} />
            <Choice label="سرعة الفتيل" options={FUSES} isOn={(v) => s.fuse === v} onPick={(v) => patch({ fuse: v })} />
            <Stepper label="القلوب لكل لاعب" value={s.hearts} min={1} max={LIMITS.maxHearts} onChange={(n) => patch({ hearts: n })} />
            <Stepper label="أقصى عدد للاعبين" value={s.maxPlayers} min={Math.max(LIMITS.minPlayers, players.length)} max={LIMITS.maxPlayers} onChange={(n) => patch({ maxPlayers: n })} />
            <Choice label="مكافأة الإجابات النادرة" options={RARITY} isOn={(v) => s.rarity === v} onPick={(v) => patch({ rarity: v })} />
            <Choice label="من يستطيع الدخول" options={[['private', 'بالرابط فقط'], ['public', 'أي لاعب']]} isOn={(v) => s.isPublic === (v === 'public')} onPick={(v) => patch({ isPublic: v === 'public' })} />
            <Choice label="باب الغرفة" options={[['open', 'مفتوح'], ['locked', 'مقفل']]} isOn={(v) => s.locked === (v === 'locked')} onPick={(v) => patch({ locked: v === 'locked' })} />
            <div className="set col"><span className="set-label">المواضيع</span>
              <div className="packs">{PACKS.map(([t, ids]) => <button key={t} type="button" aria-pressed={same(ids, s.topics)} onClick={() => patch({ topics: ids })}>{t}</button>)}</div>
              <div className="topics">{TOPICS.map((t) => <button key={t.id} type="button" aria-pressed={on(t.id)} onClick={() => toggleTopic(t.id)}>{on(t.id) && <Icon name="check" size={15} />}{t.name}</button>)}</div></div>
          </> : <>
            <h2>قواعد هذه الغرفة</h2>
            <ul className="summary">
              <li>لكل لاعب <b>{s.hearts === 1 ? 'قلب واحد' : s.hearts === 2 ? 'قلبان' : `${s.hearts} قلوب`}</b></li>
              <li>الأسئلة: <b>{LEVELS.filter(([v]) => s.levels.includes(v)).map(([, t]) => t).join('، ')}</b></li>
              <li>سرعة الفتيل: <b>{FUSES.find(([v]) => v === s.fuse)![1]}</b></li>
              <li>المواضيع: <b>{s.topics.length ? TOPICS.filter((t) => s.topics.includes(t.id)).map((t) => t.name).join('، ') : 'كل المواضيع'}</b></li>
              <li>{s.rarity === 'off' ? 'لا توجد مكافأة للإجابات النادرة' : 'الإجابات النادرة تملأ قلبًا إضافيًا'}</li>
            </ul></>}
        </section>
      </div>
      <footer className="dock">
        {error && <p className="error" role="alert">{error}</p>}
        {host || room.quick ? <button className="btn main big" data-testid="start-game" disabled={!enough || (!host && room.quick)} onClick={() => run('room:start')}>{enough ? 'ابدأ اللعبة' : 'أرسل الرابط لصديق كي تبدأ'}</button> : <p className="waiting">سيبدأ المضيف اللعبة عندما يجتمع الجميع</p>}
      </footer>
      {toast && <div className="toast" role="status">{toast}</div>}
      {dialog === 'qr' && <Dialog title="امسح الرمز للانضمام" onClose={() => setDialog(null)}><Qr text={link} /><p dir="ltr" className="qr-link">{link.replace(/^https?:\/\//, '')}</p><button className="btn quiet" onClick={() => setDialog(null)}>إغلاق</button></Dialog>}
      {dialog === 'leave' && <LeaveDialog onClose={() => setDialog(null)} playing={false} />}
    </div>
  );
}
export function LeaveDialog({ onClose, playing }: { onClose: () => void; playing: boolean }) {
  return <Dialog title="هل تريد المغادرة؟" onClose={onClose}><p>{playing ? 'ستخرج من المباراة ولن تعود إلى مكانك فيها.' : 'يمكنك العودة لاحقًا بالرابط نفسه.'}</p><div className="two"><button className="btn main" onClick={onClose}>ابقَ في الغرفة</button><button className="btn quiet" data-testid="leave-confirm" onClick={leave}>غادر</button></div></Dialog>;
}
