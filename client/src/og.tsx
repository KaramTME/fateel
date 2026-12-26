import { Bomb, Rug } from './bomb';
import { Character } from './characters';
import type { AvatarId } from '../../shared/protocol';

/** Dev only: the picture used for link previews and the app icon (/?og, /?icon). */
export default function Og({ icon }: { icon?: boolean }) {
  if (icon) return <div style={{ width: 512, height: 512, background: '#0E5A58', display: 'grid', placeItems: 'center' }}><Bomb heat={0} size={350} /></div>;
  const seats: [AvatarId, number, number, 'idle' | 'scared' | 'happy'][] = [['octopus', 215, 105, 'idle'], ['cactus', 385, 105, 'idle'], ['coffee', 62, 235, 'idle'], ['cat', 535, 235, 'idle'], ['owl', 130, 400, 'idle'], ['watermelon', 480, 400, 'happy'], ['camel', 305, 455, 'scared']];
  return (
    <div style={{ width: 1200, height: 630, background: '#0E5A58', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 40, top: 25, width: 610, height: 580 }}>
        <div style={{ position: 'absolute', left: 20, top: 75, width: 570, height: 420 }}><Rug /></div>
        <div style={{ position: 'absolute', left: 230, top: 200 }}><Bomb heat={1} size={150} /></div>
        {seats.map(([a, x, y, m]) => <div key={a} style={{ position: 'absolute', left: x - 72, top: y - 72 }}><Character id={a} mood={m} size={144} still look={[(305 - x) / 260, (280 - y) / 260]} /></div>)}
      </div>
      <div style={{ position: 'absolute', right: 60, top: 100, width: 470, textAlign: 'center' }}>
        <div style={{ font: '700 200px/1.45 var(--display)' }}>فتيل</div>
        <div style={{ font: '700 46px/1.5 var(--display)', color: '#FFC02E' }}>أجب قبل أن تنفجر!</div>
      </div>
    </div>
  );
}
