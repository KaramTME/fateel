import { AVATARS } from '../../shared/protocol';
import { AVATAR_NAMES, Character, MOODS } from './characters';
import { Bomb, Burst, Rug } from './bomb';
import { Logo } from './ui';

/** Dev only: every character in every mood, plus the bomb. */
export default function Gallery() {
  return (
    <div style={{ padding: 16, height: '100%', overflow: 'auto' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Logo width={260} />{([0, 1, 2, 3] as const).map((h) => <Bomb key={h} heat={h} size={110} />)}<Bomb asleep lit={false} size={110} /><div style={{ width: 110 }}><Burst /></div><div style={{ width: 200, height: 150, position: 'relative' }}><Rug /></div></div>
      {AVATARS.map((a) => <div key={a} style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b style={{ width: 80 }}>{AVATAR_NAMES[a]}</b>{MOODS.map((m) => <Character key={m} id={a} mood={m} size={104} look={[0.7, 0.5]} />)}</div>)}
    </div>
  );
}
