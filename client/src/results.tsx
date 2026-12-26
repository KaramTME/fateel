import { useEffect, useState } from 'react';
import { TIER_NAMES } from '../../shared/content';
import type { Ack, Results, RoomState } from '../../shared/protocol';
import { Rug } from './bomb';
import { Character } from './characters';
import { confetti } from './confetti';
import { LeaveDialog } from './lobby';
import { ask, ERRORS, tell } from './net';
import { sfx, stopBeat } from './sound';
import { Icon, SoundButton, tierColor, useCountdown, useStore } from './ui';

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} ث`;
const times = (n: number) => (n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : n <= 10 ? `${n} مرات` : `${n} مرة`);
const answers = (n: number) => (n === 0 ? 'لا إجابات' : n === 1 ? 'إجابة واحدة' : n === 2 ? 'إجابتان' : n >= 3 && n <= 10 ? `${n} إجابات` : `${n} إجابة`);

export function ResultsScreen({ room, results: r }: { room: RoomState; results: Results }) {
  const by = (id: string | null) => room.players.find((p) => p.id === id), name = (id: string) => by(id)?.name ?? 'لاعب غادر';
  const host = room.hostId === room.you, me = by(room.you), winner = by(r.winner), won = r.winner === room.you;
  const [leaving, setLeaving] = useState(false), [error, setError] = useState(''), { phaseEndsAt } = useStore(), left = useCountdown(phaseEndsAt);
  useEffect(() => { stopBeat(); sfx.win(); confetti(120, ['#FFC02E', '#F58FB0', '#A6F0D8', '#fff', '#F2452F'], true); }, []);
  const go = async (event: 'room:start' | 'room:lobby') => { const a = await ask<Ack>(event); if (!a.ok) setError(ERRORS[a.error]); };
  const active = room.players.filter((p) => p.connected && !p.left), readyCount = active.filter((p) => p.ready).length;
  const award = Object.fromEntries(r.awards.map((a) => [a.player, a]));
  return (
    <div className="page results" data-testid="results">
      <header className="bar"><button className="icon-btn" onClick={() => setLeaving(true)} aria-label="غادر الغرفة"><Icon name="close" /></button><span className="bar-title">انتهت المباراة</span><SoundButton /></header>
      <div className="res-grid">
        <section className="winner">
          <div className="podium"><Rug />{winner && <Character id={winner.avatar} mood="win" size="100%" />}</div>
          <h1>{won ? 'فزت!' : winner ? <>الفائز <bdi>{winner.name}</bdi></> : 'انتهت بلا فائز'}</h1>
          <p className="muted">{r.totalCorrect ? `${answers(r.totalCorrect)} ${r.totalCorrect === 2 ? 'صحيحتان' : 'صحيحة'} في هذه المباراة` : 'لم يُجب أحد هذه المرة!'}</p>
        </section>
        <section className="facts">
          {r.rarest && <div><small>أندر إجابة</small><b style={{ color: tierColor(r.rarest.tier) }}>{r.rarest.text}</b><span>{TIER_NAMES[r.rarest.tier]}، قالها {name(r.rarest.player)}</span></div>}
          {r.fastest && <div><small>أسرع إجابة</small><b>{secs(r.fastest.ms)}</b><span>«{r.fastest.text}» من {name(r.fastest.player)}</span></div>}
          {r.mostExplosions && <div><small>أكثر من انفجرت عنده</small><b>{name(r.mostExplosions.player)}</b><span>{times(r.mostExplosions.count)}</span></div>}
        </section>
        <ol className="ranking">{r.ranking.map((x) => { const p = by(x.id), a = award[x.id]; return (
          <li key={x.id} className={x.id === room.you ? 'me' : ''}>
            <span className="place">{x.place}</span>
            {p && <Character id={p.avatar} size={54} mood={x.id === r.winner ? 'win' : 'idle'} still />}
            <span className="who"><b><bdi>{name(x.id)}</bdi>{p?.ready && <Icon name="check" size={16} />}</b>{a && <em>{a.title}</em>}{a && <small>{a.detail}</small>}</span>
            <span className="score">{answers(x.correct)}<small>{x.fastestMs !== null ? `أسرعها ${secs(x.fastestMs)}` : ''}</small></span>
          </li>); })}</ol>
      </div>
      <footer className="dock">
        {error && <p className="error" role="alert">{error}</p>}
        {left !== null && <p className="waiting">تبدأ مباراة جديدة بعد {left}</p>}
        <div className="two">
          {host ? <><button className="btn main big" data-testid="rematch" onClick={() => go('room:start')}>العب مرة أخرى</button><button className="btn quiet big" data-testid="to-lobby" onClick={() => go('room:lobby')}>غيّر الإعدادات</button></>
            : <><button className="btn main big" data-testid="rematch" disabled={me?.ready} onClick={() => tell('room:ready')}>{me?.ready ? `جاهز، بانتظار البقية (${readyCount} من ${active.length})` : 'العب مرة أخرى'}</button><button className="btn quiet big" onClick={() => setLeaving(true)}>غادر</button></>}
        </div>
      </footer>
      {leaving && <LeaveDialog playing={false} onClose={() => setLeaving(false)} />}
    </div>
  );
}
