import { useEffect, useState } from 'react';
import { TIER_NAMES } from '../../shared/content';
import type { Ack, Results, RoomState } from '../../shared/protocol';
import { LeaveDialog } from './lobby';
import { ask, ERRORS, tell } from './net';
import { sfx, stopBeat } from './sound';
import { Pix } from './stage/sprite';
import { Icon, IconButton, SoundButton, tierColor, useCountdown, useEdge, useMedia, useMore, useStore } from './ui';

const secs = (ms: number) => <><b className="num">{(ms / 1000).toFixed(1)}</b> ث</>;
const times = (n: number) => (n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : n <= 10 ? `${n} مرات` : `${n} مرة`);
const answers = (n: number) => (n === 0 ? 'لا إجابات' : n === 1 ? 'إجابة واحدة' : n === 2 ? 'إجابتان' : n >= 3 && n <= 10 ? `${n} إجابات` : `${n} إجابة`);

export function ResultsScreen({ room, results: r }: { room: RoomState; results: Results }) {
  const by = (id: string | null) => room.players.find((p) => p.id === id), name = (id: string) => by(id)?.name ?? 'لاعب غادر';
  const host = room.hostId === room.you, me = by(room.you), winner = by(r.winner), won = r.winner === room.you, wide = useMedia('(min-width: 900px)');
  const [leaving, setLeaving] = useState(false), [error, setError] = useState(''), { phaseEndsAt } = useStore(), left = useCountdown(phaseEndsAt);
  const head = useEdge('top'), foot = useEdge('bottom'), side = useEdge(wide ? 'right' : null), end = useEdge(wide ? 'left' : null), sideMore = useMore(side), sheetMore = useMore();
  useEffect(() => { stopBeat(); sfx.win(); }, []);
  const go = async (event: 'room:start' | 'room:lobby') => { const a = await ask<Ack>(event); if (!a.ok) setError(ERRORS[a.error]); };
  const active = room.players.filter((p) => p.connected && !p.left), readyCount = active.filter((p) => p.ready).length;
  const award = Object.fromEntries(r.awards.map((a) => [a.player, a]));
  const Facts = <div className="facts">
    {r.rarest && <div><small><Icon name="star" /> أندر إجابة</small><b style={{ color: tierColor(r.rarest.tier) }}><bdi>{r.rarest.text}</bdi></b><span>{TIER_NAMES[r.rarest.tier]}، قالها {name(r.rarest.player)}</span></div>}
    {r.fastest && <div><small><Icon name="bolt" /> أسرع إجابة</small><b>{secs(r.fastest.ms)}</b><span>«{r.fastest.text}» من {name(r.fastest.player)}</span></div>}
    {r.mostExplosions && <div><small><Icon name="skull" /> الأكثر انفجارًا</small><b>{name(r.mostExplosions.player)}</b><span>{times(r.mostExplosions.count)}</span></div>}
  </div>;
  const Ranking = <ol className="ranking">{r.ranking.map((x) => { const p = by(x.id), a = award[x.id]; return (
    <li key={x.id} className={`${x.id === room.you ? 'me ' : ''}p${x.place}`}>
      <span className="place">{x.place}</span>
      <span className="thumb">{p && <Pix anim={`${p.avatar}/${x.id === r.winner ? 'win' : 'idle'}`} face={[54, 48]} play={x.id === r.winner} />}</span>
      <span className="who"><b><bdi>{name(x.id)}</bdi>{p?.ready && <Icon name="check" />}</b>{a && <em>{a.title}</em>}{a && <small>{a.detail}</small>}</span>
      <span className="score">{answers(x.correct)}{x.fastestMs !== null && <small>أسرعها {secs(x.fastestMs)}</small>}</span>
    </li>); })}</ol>;
  const Dock = <footer className="dock" ref={wide ? foot : undefined}>
    {error && <p className="error" role="alert"><Icon name="cross" />{error}</p>}
    {left !== null && <p className="waiting">تبدأ مباراة جديدة بعد <b className="num">{left}</b></p>}
    <div className="two">
      {host ? <><button className="btn main big" data-testid="rematch" onClick={() => go('room:start')}><Icon name="refresh" /> العب مرة أخرى</button><button className="btn big" data-testid="to-lobby" onClick={() => go('room:lobby')}><Icon name="gear" /> الإعدادات</button></>
        : <><button className="btn main big" data-testid="rematch" disabled={me?.ready} onClick={() => tell('room:ready')}>{me?.ready ? <>بانتظار البقية <span className="count" dir="ltr">{readyCount}/{active.length}</span></> : <><Icon name="refresh" /> العب مرة أخرى</>}</button><button className="btn big" onClick={() => setLeaving(true)}>غادر</button></>}
    </div>
  </footer>;
  return (
    <div className="results">
      <header className="topbar" data-testid="results" ref={head}>
        <IconButton icon="exit" label="غادر الغرفة" onClick={() => setLeaving(true)} />
        <div className="victory"><small><Icon name="trophy" /> {winner ? (won ? 'آخر من بقي' : 'الفائز') : 'انتهت المباراة'}</small><h1>{won ? 'فزت!' : winner ? <bdi>{winner.name}</bdi> : 'بلا فائز'}</h1></div>
        <SoundButton />
      </header>
      {wide ? <>
        <section className="panel side start" ref={sideMore}><h2><Icon name="trophy" /> الترتيب</h2><hr />{Ranking}</section>
        <section className="panel side end" ref={end}><h2>لحظات المباراة</h2><hr />{Facts}<p className="muted">{r.totalCorrect ? `${answers(r.totalCorrect)} ${r.totalCorrect === 2 ? 'صحيحتان' : 'صحيحة'} في هذه المباراة` : 'لم يُجب أحد هذه المرة!'}</p></section>
        {Dock}
      </> : <div className="sheet" ref={foot}><div className="panel"><div className="sheet-body" ref={sheetMore}>{Ranking}<hr />{Facts}</div></div>{Dock}</div>}
      {leaving && <LeaveDialog playing={false} onClose={() => setLeaving(false)} />}
    </div>
  );
}
