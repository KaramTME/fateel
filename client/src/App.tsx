import { useEffect, useState } from 'react';
import { connect, takeOver } from './net';
import { Logo, useStore, useViewport } from './ui';
import { Bomb } from './bomb';
import { Home, Invite } from './home';
import { Lobby } from './lobby';
import { Game } from './game';
import { ResultsScreen } from './results';

export default function App({ live = true }: { live?: boolean }) {
  useViewport();
  useEffect(() => { if (live) connect(); }, [live]);
  const { link, room, closed, invite } = useStore();
  // Never hold people on the logo: after a moment show the page and let the connection finish behind it.
  const [patient, setPatient] = useState(true);
  useEffect(() => { const t = setTimeout(() => setPatient(false), 1500); return () => clearTimeout(t); }, []);
  const heat = room && room.phase === 'play' ? room.heat : room?.phase === 'boom' ? 3 : 0;
  useEffect(() => { document.documentElement.dataset.heat = String(heat); }, [heat]);

  let screen;
  if (closed === 'replaced') screen = <Closed title="اللعبة مفتوحة في نافذة أخرى" text="يمكنك متابعة اللعب من هنا، وستتوقف النافذة الأخرى." action="تابع من هنا" onClick={takeOver} />;
  else if (link === 'booting' && !room && patient) screen = <div className="page mid"><Logo width={260} /></div>;
  else if (room?.phase === 'lobby') screen = <Lobby room={room} />;
  else if (room?.phase === 'results' && room.results) screen = <ResultsScreen room={room} results={room.results} />;
  else if (room) screen = <Game room={room} />;
  else if (invite) screen = <Invite code={invite} />;
  else screen = <Home />;
  return (
    <div className="app">
      {screen}
      {link === 'offline' && closed !== 'replaced' && (
        <div className="veil offline" role="alertdialog" aria-label="انقطع الاتصال"><div className="dialog"><Bomb asleep lit={false} size={96} /><h2>انقطع الاتصال</h2><p>نحاول إعادتك تلقائيًا… {room ? 'مكانك وقلوبك محفوظة.' : ''}</p></div></div>
      )}
    </div>
  );
}
function Closed({ title, text, action, onClick }: { title: string; text: string; action: string; onClick: () => void }) {
  return <div className="page mid"><Bomb asleep lit={false} size={130} /><h2>{title}</h2><p>{text}</p><button className="btn main" onClick={onClick}>{action}</button></div>;
}
