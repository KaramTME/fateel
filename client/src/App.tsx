import { useEffect, useState, type ReactNode } from 'react';
import { connect, takeOver } from './net';
import { Icon, Logo, useStore, useViewport } from './ui';
import { World } from './world';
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

  let screen: ReactNode, key: string;
  if (closed === 'replaced') { key = 'closed'; screen = <Notice icon="link" title="اللعبة مفتوحة في نافذة أخرى" text="يمكنك متابعة اللعب من هنا، وستتوقف النافذة الأخرى."><button className="btn main" onClick={takeOver}>تابع من هنا</button></Notice>; }
  else if (link === 'booting' && !room && patient) { key = 'boot'; screen = <div className="boot"><Logo size={3} /><Loading /></div>; }
  else if (room?.phase === 'lobby') { key = 'lobby'; screen = <Lobby room={room} />; }
  else if (room?.phase === 'results' && room.results) { key = 'results'; screen = <ResultsScreen room={room} results={room.results} />; }
  else if (room) { key = 'game'; screen = <Game room={room} />; }
  else if (invite) { key = 'invite'; screen = <Invite code={invite} />; }
  else { key = 'home'; screen = <Home />; }
  return (
    <div className="app">
      <World />
      <div className="screen" key={key}>{screen}</div>
      {link === 'offline' && closed !== 'replaced' && (
        <div className="veil offline" role="alertdialog" aria-label="انقطع الاتصال"><div className="panel dialog"><h2><Icon name="wifi" size={1.5} /> انقطع الاتصال</h2><hr /><div className="dialog-body"><p>نحاول إعادتك تلقائيًا. {room ? 'مكانك وقلوبك محفوظة.' : ''}</p><Loading /></div></div></div>
      )}
    </div>
  );
}
export const Loading = () => <span className="loading" role="status" aria-label="جارٍ التحميل">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.1}s` }} />)}</span>;
function Notice({ icon, title, text, children }: { icon: string; title: string; text: string; children: ReactNode }) {
  return <div className="center-box"><div className="panel dialog"><h2><Icon name={icon} size={1.5} /> {title}</h2><hr /><div className="dialog-body"><p>{text}</p>{children}</div></div></div>;
}
