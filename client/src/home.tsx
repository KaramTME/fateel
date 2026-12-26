import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AVATARS, LIMITS, type Ack, type Profile, type PublicRoom } from '../../shared/protocol';
import { ask, cleanCode, ERRORS, goBackToRoom, otherRoom, set } from './net';
import { sfx } from './sound';
import { Pix } from './stage/sprite';
import { AVATAR_NAMES, Icon, Logo, SoundButton, useEdge, useMedia, useProfile, useStore } from './ui';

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
  const [hot, setHot] = useState<string | null>(null), wide = useMedia('(min-width: 900px)');
  return (
    <div className="profile">
      <label className="field"><span className="cap">اسمك</span>
        <input ref={nameRef} data-testid="name-input" value={me.name} maxLength={LIMITS.nameMax} autoFocus={autoFocus} placeholder="اكتب اسمك" autoComplete="nickname" enterKeyHint="done" onChange={(e) => change({ name: e.target.value })} />
      </label>
      <div className="cap row"><span>مخلوقك</span><b>{AVATAR_NAMES[me.avatar]}</b></div>
      <div className="picker" role="radiogroup" aria-label="اختر مخلوقك">
        {AVATARS.map((a) => <button key={a} type="button" role="radio" aria-checked={a === me.avatar} aria-label={AVATAR_NAMES[a]} data-tip={AVATAR_NAMES[a]} onPointerEnter={() => setHot(a)} onPointerLeave={() => setHot(null)} onClick={() => { change({ avatar: a }); sfx.tap(); }}><Pix anim={`${a}/${a === me.avatar ? 'happy' : 'idle'}`} scale={wide ? 1 : 0.67} box={[84, 80]} play={a === me.avatar || a === hot} /></button>)}
      </div>
    </div>
  );
}

function RoomList({ rooms, busy, onJoin }: { rooms: PublicRoom[] | null; busy: boolean; onJoin: (code: string) => void }) {
  if (!rooms?.length) return <p className="empty">{rooms ? 'لا توجد غرف عامة الآن. أنشئ غرفة واجعلها متاحة لأي لاعب.' : 'جارٍ البحث…'}</p>;
  return <ul className="rooms">{rooms.map((r) => (
    <li key={r.code}><span className="thumb"><Pix anim={`${r.hostAvatar}/idle`} scale={0.67} box={[80, 72]} play={false} /></span>
      <span className="room-info"><b><bdi>{r.host}</bdi></b><small>{r.phase === 'lobby' ? 'في الانتظار' : 'المباراة جارية'}</small></span>
      <span className="count" dir="ltr">{r.players}/{r.max}</span>
      <button className="btn small" disabled={busy} onClick={() => onJoin(r.code)}>{r.phase === 'lobby' ? 'انضم' : 'شاهد'}</button></li>))}</ul>;
}

export function Home() {
  const { closed, notice } = useStore(), wide = useMedia('(min-width: 900px)');
  const [me, change] = useProfile(), { busy, error, setError, enter, nameRef } = useEnter(me);
  const [code, setCode] = useState(''), [rooms, setRooms] = useState<PublicRoom[] | null>(null), [tab, setTab] = useState<'play' | 'rooms'>('play');
  const panel = useEdge(wide ? 'right' : 'bottom'), head = useEdge('top');
  useEffect(() => {
    let live = true; const load = async () => { const r = await ask<PublicRoom[] | { ok: false }>('rooms:list'); if (live) setRooms(Array.isArray(r) ? r : []); };
    void load(); const t = setInterval(load, 5000); return () => { live = false; clearInterval(t); };
  }, []);
  const join = (e: FormEvent) => { e.preventDefault(); if (code.length < 4) { setError('الرمز أربعة أحرف.'); return; } void enter('room:join', { code }); };
  const message = error || (closed === 'kicked' ? ERRORS.kicked : closed === 'closed' ? 'أُغلقت الغرفة.' : notice ?? '');
  return (
    <div className="home">
      <header className="masthead" ref={head}><Logo size={wide ? 3 : 1.5} /><p className="tagline">سؤال واحد، ووهّاج يقفز بينكم. أجب قبل أن ينفجر!</p></header>
      <div className="corner"><SoundButton /></div>
      <main className="panel home-panel" ref={panel}>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'play'} onClick={() => setTab('play')}><Icon name="play" /> العب</button>
          <button role="tab" aria-selected={tab === 'rooms'} onClick={() => setTab('rooms')}><Icon name="globe" /> الغرف العامة {!!rooms?.length && <b className="badge">{rooms.length}</b>}</button>
        </div>
        {tab === 'play' ? <div className="stack">
          <ProfileEditor me={me} change={change} nameRef={nameRef} />
          {message && <p className="error" role="alert"><Icon name="cross" />{message}</p>}
          <button className="btn main big" data-testid="create-room" disabled={busy} onClick={() => enter('room:create')}>أنشئ غرفة</button>
          <form className="join" onSubmit={join}>
            <input data-testid="join-code" dir="ltr" className="code-in" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="CODE" aria-label="رمز الغرفة" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
            <button className="btn" data-testid="join-submit" disabled={busy}>ادخل بالرمز</button>
          </form>
          <button className="btn" data-testid="quick-play" disabled={busy} onClick={() => enter('room:quick')}><Icon name="bolt" /> مباراة سريعة مع أي لاعبين</button>
        </div> : <div className="stack">{message && <p className="error" role="alert"><Icon name="cross" />{message}</p>}<RoomList rooms={rooms} busy={busy} onJoin={(c) => { if (!me.name.trim()) setTab('play'); void enter('room:join', { code: c }); }} /></div>}
      </main>
    </div>
  );
}

export function Invite({ code }: { code: string }) {
  const { notice } = useStore(), wide = useMedia('(min-width: 900px)');
  const [me, change] = useProfile(), { busy, error, enter, nameRef } = useEnter(me);
  const panel = useEdge(wide ? 'right' : 'bottom'), head = useEdge('top');
  return (
    <div className="home">
      <header className="masthead" ref={head}><Logo size={wide ? 3 : 1.5} /></header>
      <div className="corner"><SoundButton /></div>
      <form className="panel home-panel" ref={panel} onSubmit={(e) => { e.preventDefault(); void enter('room:join', { code }); }}>
        <div className="invite-head"><span>دعوة إلى الغرفة</span><b className="code" dir="ltr">{code}</b></div><hr />
        <div className="stack">
          <ProfileEditor me={me} change={change} nameRef={nameRef} autoFocus={!me.name} />
          {(error || notice) && <p className="error" role="alert"><Icon name="cross" />{error || notice}</p>}
          <button className="btn main big" data-testid="join-submit" disabled={busy}>انضم إلى الغرفة</button>
          {otherRoom() && <button type="button" className="btn" onClick={goBackToRoom}>ارجع إلى غرفتك السابقة</button>}
          <button type="button" className="link" onClick={() => { history.replaceState(null, '', '/'); set({ invite: null, notice: null }); }}>الصفحة الرئيسية</button>
        </div>
      </form>
    </div>
  );
}
