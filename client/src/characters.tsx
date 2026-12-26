import { memo, type ReactNode } from 'react';
import type { AvatarId } from '../../shared/protocol';

export type Mood = 'idle' | 'type' | 'scared' | 'happy' | 'hurt' | 'out' | 'win';
export const MOODS: Mood[] = ['idle', 'type', 'scared', 'happy', 'hurt', 'out', 'win'];
export const AVATAR_NAMES: Record<AvatarId, string> = {
  camel: 'الجمل', cat: 'القط', falcon: 'الصقر', date: 'التمرة', cactus: 'الصبّارة', hedgehog: 'القنفذ',
  watermelon: 'البطيخة', coffee: 'الفنجان', octopus: 'الأخطبوط', owl: 'البومة', lantern: 'الفانوس', turtle: 'السلحفاة',
};

const INK = '#2B1638';
const star = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; return `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)}`; }).join(' ');

interface FaceProps { x: number; y: number; gap: number; s?: number; my?: number; mood: Mood; look: [number, number]; beak?: boolean; lid?: string; blush?: string; ring?: boolean }

/** One face for the whole cast: eyes, brows and mouth all come from the mood. */
function Face({ x, y, gap, s = 1, my = 21, mood, look, beak, lid, blush, ring }: FaceProps) {
  const [lx, ly] = mood === 'type' ? [0, 1] : look;
  const eye = (side: -1 | 1) => {
    const cx = side * gap;
    if (mood === 'happy') return <path key={side} d={`M${cx - 7} 3q7 -11 14 0`} className="ln" />;
    if (mood === 'out') return <path key={side} d={`M${cx - 6} 0q6 6 12 0`} className="ln" />;
    if (mood === 'win') return <polygon key={side} points={star(cx, 0, 10.5)} fill="#FFC02E" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />;
    if (mood === 'hurt') return side < 0
      ? <path key={side} d={`M${cx - 6} -6l12 12M${cx + 6} -6l-12 12`} className="ln" />
      : <path key={side} d={`M${cx} 0m-1 0a2 2 0 1 1 3 2a5 5 0 1 1 -8 -4a8 8 0 1 1 12 8`} className="ln thin" />;
    const big = mood === 'scared', rx = big ? 9.5 : 8, ry = big ? 11 : 9, pr = big ? 3 : 4.8;
    return (
      <g key={side}>
        <ellipse cx={cx} cy="0" rx={rx} ry={ry} fill="#fff" stroke={ring ? INK : undefined} strokeWidth={ring ? 2.4 : undefined} />
        <circle cx={cx + lx * (rx - pr - 1)} cy={ly * (ry - pr - 1)} r={pr} fill={INK} />
        {!big && <circle cx={cx + lx * (rx - pr - 1) + 1.6} cy={ly * (ry - pr - 1) - 1.8} r="1.4" fill="#fff" />}
        {lid && !big && <path d={`M${cx - rx - 0.6} -1.5a${rx + 0.6} ${ry + 0.6} 0 0 1 ${2 * rx + 1.2} 0z`} fill={lid} />}
      </g>
    );
  };
  const brow = (side: -1 | 1) => {
    const cx = side * gap;
    if (mood === 'scared') return <path key={side} d={`M${cx - 7 * side} -19l${13 * side} 5`} className="ln" />;
    if (mood === 'type') return <path key={side} d={`M${cx - 6 * side} -10l${12 * side} -3.5`} className="ln" />;
    if (mood === 'hurt') return <path key={side} d={`M${cx - 6 * side} -14l${12 * side} 3`} className="ln" />;
    return null;
  };
  const mouth = beak ? BEAK[mood] : MOUTH[mood];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {blush && mood !== 'hurt' && mood !== 'out' && <><ellipse cx={-gap - 9} cy="12" rx="5" ry="3.2" fill={blush} /><ellipse cx={gap + 9} cy="12" rx="5" ry="3.2" fill={blush} /></>}
      <g className="eyes">{eye(-1)}{eye(1)}</g>
      {brow(-1)}{brow(1)}
      <g transform={`translate(0 ${my})`} className={mood === 'scared' ? 'tremble' : undefined}>{mouth}</g>
      {mood === 'scared' && <path className="sweat" d={`M${gap + 14} -14q6 8 0 11q-6 -3 0 -11z`} fill="#BDF0FF" />}
    </g>
  );
}

const MOUTH: Record<Mood, ReactNode> = {
  idle: <path d="M-7 -2q7 7 14 0" className="ln" />,
  type: <><path d="M-6 0h12" className="ln" /><path d="M1 1.5h6v4a3 3 0 0 1 -6 0z" fill="#F2452F" /></>,
  scared: <path d="M-9 3q3 -7 6 -1.5q3 -7 6 0q3 -6 6 1.5" className="ln" />,
  happy: <><path d="M-9 -4h18q-1 12 -9 12t-9 -12z" fill={INK} /><path d="M-5 4q5 -4 10 0q-2 4 -5 4t-5 -4z" fill="#F2452F" /></>,
  hurt: <path d="M-8 2l4 -4l4 4l4 -4l4 4" className="ln" />,
  out: <path d="M-5 2h10" className="ln" />,
  win: <><path d="M-11 -5h22q-1 15 -11 15t-11 -15z" fill={INK} /><path d="M-9 -5h18v3.5h-18z" fill="#fff" /><path d="M-6 5q6 -5 12 0q-2 5 -6 5t-6 -5z" fill="#F2452F" /></>,
};
const beakShut = <path d="M-9 -7h18q-2 14 -9 15q-7 -1 -9 -15z" fill="#FFC02E" />;
const beakOpen = <><path d="M-8 1q8 13 16 0z" fill="#D98A00" /><path d="M-6 1h12q-6 7 -12 0z" fill={INK} /><path d="M-9 -9h18q-2 11 -9 12q-7 -1 -9 -12z" fill="#FFC02E" /></>;
const BEAK: Record<Mood, ReactNode> = { idle: beakShut, type: beakShut, scared: beakOpen, happy: beakOpen, hurt: beakShut, out: beakShut, win: beakOpen };

interface Cast { body: ReactNode; face: Omit<FaceProps, 'mood' | 'look'>; front?: ReactNode }
const spikes = (cx: number, cy: number, r1: number, r2: number, n: number, from = 0, to = Math.PI * 2) =>
  Array.from({ length: n * 2 + 1 }, (_, i) => { const a = from + ((to - from) * i) / (n * 2), r = i % 2 ? r2 : r1; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; }).join(' ');

const CAST: Record<AvatarId, Cast> = {
  camel: {
    body: <>
      <path d="M40 118q2 -34 8 -46h24q6 12 8 46z" fill="#D68F3E" />
      <path d="M34 36q-16 -5 -15 -17q12 0 19 10zM86 36q16 -5 15 -17q-12 0 -19 10z" fill="#D68F3E" />
      <path d="M60 12c20 0 28 14 28 32c0 10 -2 18 -4 24h-48c-2 -6 -4 -14 -4 -24c0 -18 8 -32 28 -32z" fill="#EDAE5C" />
      <path d="M44 17q4 -13 10 -7q5 -10 9 -1q9 -7 12 7q-15 8 -31 1z" fill="#A9622A" />
      <path d="M30 78c0 -14 13 -21 30 -21s30 7 30 21s-12 23 -30 23s-30 -9 -30 -23z" fill="#FFD79A" />
      <ellipse cx="51" cy="69" rx="3" ry="2.2" fill="#A9622A" /><ellipse cx="69" cy="69" rx="3" ry="2.2" fill="#A9622A" />
    </>,
    face: { x: 60, y: 42, gap: 13, my: 41, lid: '#D68F3E' },
  },
  cat: {
    body: <>
      <path d="M96 116c18 -6 16 -26 8 -34c-3 -3 -8 0 -6 4c4 8 2 14 -8 18z" fill="#E06F22" />
      <path d="M22 50L20 14q1 -5 6 -2L50 26zM98 50L100 14q-1 -5 -6 -2L70 26z" fill="#F78B3D" />
      <path d="M28 38L27 23l12 7zM92 38L93 23l-12 7z" fill="#F58FB0" />
      <path d="M60 22c26 0 42 16 42 40c0 32 -14 56 -42 56s-42 -24 -42 -56c0 -24 16 -40 42 -40z" fill="#F78B3D" />
      <path d="M54 22h12l-2 13h-8zM40 25l8 -2l1 10h-5zM80 25l-8 -2l-1 10h5z" fill="#C95612" />
      <path d="M60 74c15 0 22 8 22 18s-8 26 -22 26s-22 -16 -22 -26s7 -18 22 -18z" fill="#FFE3C2" />
      <path d="M12 68l16 3M12 80l16 -2M108 68l-16 3M108 80l-16 -2" stroke="#FFE3C2" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M55 72h10q-1 6 -5 6t-5 -6z" fill="#F2452F" />
    </>,
    face: { x: 60, y: 58, gap: 18, my: 28 },
  },
  falcon: {
    body: <>
      <path d="M20 118c-4 -40 4 -62 14 -72h52c10 10 18 32 14 72z" fill="#6B4632" />
      <path d="M60 10c24 0 36 16 36 36c0 22 -14 34 -36 34s-36 -12 -36 -34c0 -20 12 -36 36 -36z" fill="#8C6046" />
      <path d="M60 34c16 0 28 6 28 18c0 16 -12 26 -28 26s-28 -10 -28 -26c0 -12 12 -18 28 -18z" fill="#FFF1DC" />
      <path d="M34 54q4 0 6 6l-2 18q-9 -6 -9 -20zM86 54q-4 0 -6 6l2 18q9 -6 9 -20z" fill="#6B4632" />
      <path d="M38 84h44q6 16 4 34h-52q-2 -18 4 -34z" fill="#FFF1DC" />
      <path d="M46 92l4 5l4 -5M58 92l4 5l4 -5M70 92l4 5l4 -5M50 105l4 5l4 -5M64 105l4 5l4 -5" fill="none" stroke="#8C6046" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </>,
    face: { x: 60, y: 45, gap: 15, my: 17, beak: true, lid: '#8C6046', ring: true },
  },
  date: {
    body: <>
      <path d="M60 16c25 0 36 24 36 52s-12 50 -36 50s-36 -22 -36 -50s11 -52 36 -52z" fill="#A8441C" />
      <path d="M37 44c-6 14 -6 36 1 50" stroke="#D0703C" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path d="M84 40c5 12 6 24 4 34" stroke="#7E2E10" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M60 8c5 0 8 4 8 8c8 -2 15 2 17 9c-7 5 -14 4 -18 1c-2 5 -5 7 -7 7s-5 -2 -7 -7c-4 3 -11 4 -18 -1c2 -7 9 -11 17 -9c0 -4 3 -8 8 -8z" fill="#FFC02E" />
      <path d="M57 11q-1 -8 5 -10" stroke="#B9850F" strokeWidth="5" strokeLinecap="round" fill="none" />
    </>,
    face: { x: 60, y: 60, gap: 14, my: 24, blush: '#D0703C' },
  },
  cactus: {
    body: <>
      <path d="M36 82H26c-10 0 -16 -7 -16 -16V54a8 8 0 0 1 16 0v10q0 3 3 3h7zM84 72h9q3 0 3 -3V46a8 8 0 0 1 16 0v26c0 9 -6 15 -15 15H84z" fill="#3E9C5B" />
      <path d="M60 18c18 0 28 12 28 30v70H32V48c0 -18 10 -30 28 -30z" fill="#57BE74" />
      <path d="M41 92v18M60 98v14M79 92v18M43 32v8M77 32v8" stroke="#2F7F48" strokeWidth="3.4" strokeLinecap="round" />
      <g fill="#F58FB0"><circle cx="50" cy="14" r="7.5" /><circle cx="70" cy="14" r="7.5" /><circle cx="60" cy="7" r="7.5" /><circle cx="54" cy="22" r="7" /><circle cx="66" cy="22" r="7" /></g>
      <circle cx="60" cy="15" r="6" fill="#FFC02E" />
    </>,
    face: { x: 60, y: 56, gap: 14, my: 22, blush: '#F58FB0' },
  },
  hedgehog: {
    body: <>
      <polygon points={spikes(60, 66, 58, 44, 17, Math.PI * 0.93, Math.PI * 2.07)} fill="#5A3E36" />
      <polygon points={spikes(60, 70, 48, 38, 13, Math.PI * 0.95, Math.PI * 2.05)} fill="#7D584A" />
      <path d="M14 78h92c0 24 -14 40 -46 40s-46 -16 -46 -40z" fill="#5A3E36" />
      <circle cx="28" cy="58" r="9" fill="#E2AE7C" /><circle cx="92" cy="58" r="9" fill="#E2AE7C" />
      <path d="M60 46c10 -8 36 -4 36 26c0 28 -14 46 -36 46s-36 -18 -36 -46c0 -30 26 -34 36 -26z" fill="#FFD9AE" />
      <ellipse cx="60" cy="82" rx="7" ry="5" fill={INK} />
    </>,
    face: { x: 60, y: 68, gap: 16, my: 27, blush: '#F7B08A' },
  },
  watermelon: {
    body: <>
      <path d="M4 40h112c0 42 -20 76 -56 76S4 82 4 40z" fill="#1E8C50" />
      <path d="M10 40h100c0 37 -18 68 -50 68S10 77 10 40z" fill="#D9F2B4" />
      <path d="M16 40h88c0 33 -15 61 -44 61S16 73 16 40z" fill="#FF5C5C" />
      <rect x="4" y="33" width="112" height="11" rx="5.5" fill="#FF8080" />
      <g fill={INK}><ellipse cx="27" cy="52" rx="2.4" ry="4" /><ellipse cx="93" cy="52" rx="2.4" ry="4" /><ellipse cx="34" cy="76" rx="2.4" ry="4" /><ellipse cx="86" cy="76" rx="2.4" ry="4" /><ellipse cx="60" cy="51" rx="2.4" ry="4" /></g>
    </>,
    face: { x: 60, y: 62, gap: 15, my: 21 },
  },
  coffee: {
    body: <>
      <path className="steam" d="M46 24q-7 -7 0 -13q6 -5 1 -10M70 24q-7 -7 0 -13q6 -5 1 -10" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" fill="none" />
      <path d="M14 34h92c0 46 -14 70 -30 76H44C28 104 14 80 14 34z" fill="#fff" />
      <path d="M31 92h58q-5 9 -13 18H44q-8 -9 -13 -18z" fill="#F2452F" />
      <path d="M38 101l5.500 -5l5.500 5l5.500 -5l5.500 5l5.500 -5l5.500 5l5.500 -5l5.500 5" fill="none" stroke="#FFC02E" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <rect x="42" y="108" width="36" height="9" rx="4" fill="#E9DDF0" />
      <ellipse cx="60" cy="34" rx="46" ry="10" fill="#E9DDF0" /><ellipse cx="60" cy="35" rx="38" ry="7" fill="#6B3418" />
    </>,
    face: { x: 60, y: 60, gap: 16, my: 20, blush: '#F9B4CB', ring: true },
  },
  octopus: {
    body: <>
      <path d="M24 78c-16 6 -22 18 -16 28c4 6 12 4 12 -2c0 -5 -4 -5 -4 -9c0 -5 8 -7 16 -5zM96 78c16 6 22 18 16 28c-4 6 -12 4 -12 -2c0 -5 4 -5 4 -9c0 -5 -8 -7 -16 -5z" fill="#A9447F" />
      <path d="M26 80h68v24a8.500 8.500 0 0 1 -17 0a8.500 8.500 0 0 1 -17 6a8.500 8.500 0 0 1 -17 -6a8.500 8.500 0 0 1 -17 0z" fill="#C9599A" />
      <path d="M60 10c28 0 42 18 42 42c0 14 -4 24 -8 34H26c-4 -10 -8 -20 -8 -34c0 -24 14 -42 42 -42z" fill="#E77BB5" />
      <circle cx="38" cy="28" r="5" fill="#F9B4D6" /><circle cx="50" cy="20" r="3.500" fill="#F9B4D6" /><circle cx="82" cy="30" r="4" fill="#C9599A" />
    </>,
    face: { x: 60, y: 54, gap: 17, s: 1.1, my: 21, blush: '#C9599A' },
  },
  owl: {
    body: <>
      <path d="M22 40L18 12q0 -5 5 -3l22 14zM98 40l4 -28q0 -5 -5 -3l-22 14z" fill="#6B5AB8" />
      <path d="M60 18c28 0 42 18 42 48s-14 52 -42 52s-42 -22 -42 -52s14 -48 42 -48z" fill="#8C7BDB" />
      <path d="M18 66c-8 14 -6 32 4 42c8 -8 12 -24 8 -40zM102 66c8 14 6 32 -4 42c-8 -8 -12 -24 -8 -40z" fill="#6B5AB8" />
      <path d="M60 78c16 0 24 10 24 22s-8 18 -24 18s-24 -6 -24 -18s8 -22 24 -22z" fill="#E4DCFF" />
      <path d="M48 92l4 4l4 -4M64 92l4 4l4 -4M56 103l4 4l4 -4" fill="none" stroke="#8C7BDB" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="42" cy="50" r="19" fill="#E4DCFF" /><circle cx="78" cy="50" r="19" fill="#E4DCFF" />
    </>,
    face: { x: 60, y: 50, gap: 15.500, s: 1.18, my: 15, beak: true },
  },
  lantern: {
    body: <>
      <circle cx="60" cy="9" r="6.500" fill="none" stroke="#C9302A" strokeWidth="4.500" />
      <path d="M60 14c16 0 26 8 28 20H32c2 -12 12 -20 28 -20z" fill="#F2452F" />
      <rect x="24" y="33" width="72" height="9" rx="4.500" fill="#C9302A" />
      <path d="M29 42h62l8 26l-10 34H31L21 68z" fill="#FFC02E" />
      <path d="M44 42h32l5 26l-6 34H45l-6 -34z" fill="#FFE08A" />
      <rect x="24" y="100" width="72" height="9" rx="4.500" fill="#C9302A" /><path d="M34 109h52l5 9H29z" fill="#F2452F" />
      <path d="M46 28l4.500 -6l4.500 6zM56 28l4.500 -6l4.500 6zM66 28l4.500 -6l4.500 6z" fill="#FFE08A" />
    </>,
    face: { x: 60, y: 64, gap: 15, my: 21, blush: '#F7A05A' },
  },
  turtle: {
    body: <>
      <path d="M60 24c32 0 50 22 50 52c0 24 -12 38 -50 38S10 100 10 76c0 -30 18 -52 50 -52z" fill="#B4581C" />
      <path d="M22 54l14 -14l12 8l-6 16l-16 4zM98 54l-14 -14l-12 8l6 16l16 4zM16 78l12 -4l6 16l-12 10q-6 -10 -6 -22zM104 78l-12 -4l-6 16l12 10q6 -10 6 -22z" fill="#E0863A" />
      <path d="M60 34c20 0 30 13 30 34s-10 38 -30 38s-30 -17 -30 -38s10 -34 30 -34z" fill="#A5D86B" />
      <path d="M22 104c-6 6 -4 14 6 14h14c4 0 6 -6 2 -10zM98 104c6 6 4 14 -6 14H78c-4 0 -6 -6 -2 -10z" fill="#86BD4C" />
      <circle cx="47" cy="44" r="3" fill="#86BD4C" /><circle cx="73" cy="44" r="3" fill="#86BD4C" /><circle cx="60" cy="40" r="3" fill="#86BD4C" />
    </>,
    face: { x: 60, y: 65, gap: 13.500, my: 23, blush: '#86BD4C' },
  },
};

export interface CharacterProps { id: AvatarId; mood?: Mood; look?: [number, number]; size?: number | string; still?: boolean; delay?: number }

export const Character = memo(function Character({ id, mood = 'idle', look = [0, 0], size, still, delay = 0 }: CharacterProps) {
  const c = CAST[id] ?? CAST.cat;
  return (
    <svg viewBox="0 -4 120 126" width={size} height={size} className={`char m-${mood}${still ? ' still' : ''}`} style={{ '--d': `${-delay}s` } as React.CSSProperties} aria-hidden="true">
      <g className="breathe">
        <g className="body">{c.body}</g>
        {mood === 'hurt' && <g fill={INK} opacity=".62"><path d="M24 40q10 -14 20 -4q4 10 -6 12q-14 4 -14 -8z" /><path d="M76 92q14 -8 18 4q-2 12 -14 8q-10 -4 -4 -12z" /><path d="M82 26q10 -2 10 8q-8 8 -14 0q-2 -6 4 -8z" /></g>}
        <Face {...c.face} mood={mood} look={look} />
        {c.front}
      </g>
      {mood === 'hurt' && <g className="puff" fill="#D9CFE0"><circle cx="50" cy="8" r="6" /><circle cx="62" cy="3" r="8" /><circle cx="73" cy="9" r="5.500" /></g>}
      {mood === 'out' && <g className="zz" fill="#fff"><path d="M88 22h10l-7 9h7v4H86l7 -9h-5z" /><path d="M102 6h12l-8 11h8v4H100l8 -11h-6z" /></g>}
    </svg>
  );
});
