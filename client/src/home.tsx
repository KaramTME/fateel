import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AVATARS, LIMITS, type Ack, type AvatarId, type Profile, type PublicRoom } from '../../shared/protocol';
import { AVATAR_NAMES, Character, type Mood } from './characters';
import { Rug, Bomb } from './bomb';
import { ask, cleanCode, ERRORS, goBackToRoom, loadProfile, otherRoom, saveProfile, set } from './net';
import { sfx } from './sound';
import { Icon, Logo, SoundButton, useStore } from './ui';

export function useProfile() {
  const [me, setMe] = useState<Profile>(loadProfile);
  return [me, (p: Partial<Profile>) => setMe((m) => { const n = { ...m, ...p }; saveProfile(n); return n; })] as const;
}
function useEnter(me: Profile) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const enter = async (event: 'room:create' | 'room:join' | 'room:quick', extra: object = {}) => {
    const name = me.name.trim();
    if (!name) { setError('اكتب اسمك أولًا.'); nameRef.current?.focus(); return; }
    setBusy(true); setError(''); sfx.tap(); set({ notice: null });
    const r = await ask<Ack<{ code: string }>>(event, { name, avatar: me.avatar, ...extra });
    setBusy(false); if (!r.ok) setError(ERRORS[r.error]);
  };
  return { busy, error, setError, enter, nameRef };
}

export function ProfileEditor({ me, change, nameRef, autoFocus }: { me: Profile; change: (p: Partial<Profile>) => void; nameRef?: React.RefObject<HTMLInputElement | null>; autoFocus?: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  const [mood, setMood] = useState<Mood>('idle');
  const pick = (a: AvatarId) => { change({ avatar: a }); setMood('happy'); sfx.tap(); };
  useEffect(() => { if (mood !== 'happy') return; const t = setTimeout(() => setMood('idle'), 900); return () => clearTimeout(t); }, [mood, me.avatar]);
  useEffect(() => { const el = strip.current?.querySelector<HTMLElement>('[aria-checked=true]'); if (el && strip.current) strip.current.scrollTo({ left: el.offsetLeft - strip.current.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' }); }, [me.avatar]);
  return (
    <div className="profile">
      <div className="profile-row">
        <div className="profile-char"><Character id={me.avatar} mood={mood} size="100%" look={[-0.6, 0.2]} /></div>
        <label className="field"><span>اسمك في اللعبة</span>
          <input ref={nameRef} data-testid="name-input" value={me.name} maxLength={LIMITS.nameMax} autoFocus={autoFocus} placeholder="اكتب اسمك" autoComplete="nickname" enterKeyHint="done" onChange={(e) => { change({ name: e.target.value }); setMood('type'); }} onBlur={() => setMood('idle')} />
        </label>
      </div>
      <div className="avatars" role="radiogroup" aria-label="اختر شخصيتك" ref={strip}>
        {AVATARS.map((a) => <button key={a} type="button" role="radio" aria-checked={a === me.avatar} aria-label={AVATAR_NAMES[a]} onClick={() => pick(a)}><Character id={a} size={52} still /></button>)}
      </div>
    </div>
  );
}

export function Home() {
  const { closed, notice } = useStore();
  const [me, change] = useProfile();
  const { busy, error, setError, enter, nameRef } = useEnter(me);
  const [code, setCode] = useState(''), [rooms, setRooms] = useState<PublicRoom[] | null>(null);
  useEffect(() => {
    let live = true; const load = async () => { const r = await ask<PublicRoom[] | { ok: false }>('rooms:list'); if (live) setRooms(Array.isArray(r) ? r : []); };
    void load(); const t = setInterval(load, 5000); return () => { live = false; clearInterval(t); };
  }, []);
  const join = (e: FormEvent) => { e.preventDefault(); if (code.length < 4) { setError('الرمز أربعة أحرف.'); return; } void enter('room:join', { code }); };
  const message = error || (closed === 'kicked' ? ERRORS.kicked : closed === 'closed' ? 'أُغلقت الغرفة.' : notice ?? '');
  return (
    <div className="page home">
      <div className="corner"><SoundButton /></div>
      <section className="home-art" aria-hidden="true">
        <div className="art-rug"><Rug />
          {(['camel', 'owl', 'coffee', 'octopus', 'cactus', 'cat', 'watermelon'] as AvatarId[]).map((a, i) => <span key={a} className={`art-char a${i}`}><Character id={a} size="100%" mood={i === 0 ? 'scared' : i === 6 ? 'happy' : 'idle'} look={[Math.cos(i), 0.4]} delay={i * 0.9} /></span>)}
          <span className="art-bomb"><Bomb heat={1} size="100%" /></span>
        </div>
      </section>
      <main className="home-main">
        <header className="home-head"><Logo width="min(300px, 72vw)" /><p className="tagline">سؤال واحد وقنبلة تنتقل بينكم. أجب قبل أن تنفجر!</p></header>
        <ProfileEditor me={me} change={change} nameRef={nameRef} />
        {message && <p className="error" role="alert">{message}</p>}
        <button className="btn main big" data-testid="create-room" disabled={busy} onClick={() => enter('room:create')}>أنشئ غرفة لأصدقائك</button>
        <form className="join" onSubmit={join}>
          <input data-testid="join-code" dir="ltr" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="ABCD" aria-label="رمز الغرفة" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
          <button className="btn" data-testid="join-submit" disabled={busy}>ادخل بالرمز</button>
        </form>
        <button className="btn quiet" data-testid="quick-play" disabled={busy} onClick={() => enter('room:quick')}>العب الآن مع لاعبين آخرين</button>
        <section className="rooms">
          <h2>غرف عامة مفتوحة</h2>
          {!rooms?.length ? <p className="muted">{rooms ? 'لا توجد غرف عامة الآن. أنشئ غرفة وشارك رابطها.' : 'جارٍ البحث…'}</p> : (
            <ul>{rooms.map((r) => (
              <li key={r.code}><Character id={r.hostAvatar} size={40} still /><span className="room-info"><b><bdi>غرفة {r.host}</bdi></b><small>{r.players} من {r.max} لاعبين{r.phase === 'lobby' ? '' : '، المباراة جارية'}</small></span>
                <button className="btn small" disabled={busy} onClick={() => enter('room:join', { code: r.code })}>{r.phase === 'lobby' ? 'انضم' : 'شاهد'}</button></li>))}</ul>)}
        </section>
      </main>
    </div>
  );
}

export function Invite({ code }: { code: string }) {
  const { notice } = useStore();
  const [me, change] = useProfile();
  const { busy, error, enter, nameRef } = useEnter(me);
  return (
    <div className="page invite">
      <div className="corner"><SoundButton /></div>
      <form className="invite-box" onSubmit={(e) => { e.preventDefault(); void enter('room:join', { code }); }}>
        <Logo width={210} />
        <p className="tagline">دعوة إلى الغرفة <b dir="ltr" className="inline-code">{code}</b></p>
        <ProfileEditor me={me} change={change} nameRef={nameRef} autoFocus={!me.name} />
        {(error || notice) && <p className="error" role="alert">{error || notice}</p>}
        <button className="btn main big" data-testid="join-submit" disabled={busy}>انضم إلى الغرفة</button>
        {otherRoom() && <button type="button" className="btn quiet" onClick={goBackToRoom}>ارجع إلى غرفتك السابقة</button>}
        <button type="button" className="link" onClick={() => { history.replaceState(null, '', '/'); set({ invite: null, notice: null }); }}>الصفحة الرئيسية</button>
      </form>
    </div>
  );
}
