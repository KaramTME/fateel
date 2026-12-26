import { memo } from 'react';

const INK = '#2B1638';
const FUSE_TIP: [number, number] = [96, 10];

/** The star of the show. Heat only changes its mood, never tells the time left. */
export const Bomb = memo(function Bomb({ heat = 0, size, lit = true, asleep }: { heat?: 0 | 1 | 2 | 3; size?: number | string; lit?: boolean; asleep?: boolean }) {
  const skin = ['#3A2150', '#4A2058', '#6A1D50', '#8E1637'][heat], shine = ['#5C3D77', '#70407F', '#96457A', '#C24360'][heat], dark = ['#24112F', '#2F1239', '#451033', '#5E0C24'][heat];
  const eye = (cx: number) => {
    if (asleep) return <path key={cx} d={`M${cx - 7} 66q7 7 14 0`} stroke="#fff" strokeWidth="3.600" strokeLinecap="round" fill="none" />;
    const r = [8.5, 10, 11, 13][heat], p = [4.6, 5, 4.4, 3][heat];
    return <g key={cx}><circle cx={cx} cy="65" r={r} fill="#fff" /><circle cx={cx + (heat === 3 ? 0 : 1.5)} cy={heat === 0 ? 67 : 65} r={p} fill={INK} />{heat < 3 && <circle cx={cx + 3} cy="63.500" r="1.600" fill="#fff" />}
      {heat === 0 && <path d={`M${cx - 9.2} 64.500a9.200 9.200 0 0 1 18.400 0z`} fill={skin} />}</g>;
  };
  return (
    <svg viewBox="0 -6 120 126" width={size} height={size} className={`bomb h${heat}`} aria-hidden="true">
      <g className="bomb-body">
        <path d="M73 32q4 -22 23 -22" stroke="#E9C48B" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M75 26l6 2M80 17l5 4M88 12l2 5" stroke="#B98A4A" strokeWidth="2.400" strokeLinecap="round" />
        <path d="M44 112l-7 6h14zM76 112l7 6H69z" fill="#FFC02E" />
        <circle cx="56" cy="70" r="46" fill={skin} />
        <path d="M14 88a46 46 0 0 0 84 0a50 50 0 0 1 -84 0z" fill={dark} />
        <path d="M24 56q6 -20 24 -24" stroke={shine} strokeWidth="8" strokeLinecap="round" fill="none" />
        <rect x="59" y="22" width="25" height="13" rx="5" transform="rotate(24 71 28)" fill={dark} />
        {eye(42)}{eye(72)}
        {!asleep && heat === 0 && <path d="M46 86q11 8 21 -2" stroke="#fff" strokeWidth="3.600" strokeLinecap="round" fill="none" />}
        {asleep && <path d="M51 86h12" stroke="#fff" strokeWidth="3.600" strokeLinecap="round" />}
        {heat === 1 && <><path d="M34 50l13 -2M67 48l13 2" stroke="#fff" strokeWidth="3.400" strokeLinecap="round" /><ellipse cx="57" cy="88" rx="5" ry="5.500" fill="#fff" /></>}
        {heat === 2 && <><path d="M32 52l13 -6M69 46l13 6" stroke="#fff" strokeWidth="3.600" strokeLinecap="round" /><rect x="40" y="82" width="34" height="13" rx="5" fill="#fff" /><path d="M48 82v13M57 82v13M66 82v13M40 88.500h34" stroke={dark} strokeWidth="2" /></>}
        {heat === 3 && <><path d="M26 50l15 -9M73 41l15 9" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><ellipse cx="57" cy="94" rx="13" ry="12" fill="#1C0710" /><path d="M47 99q10 -7 20 0q-3 7 -10 7t-10 -7z" fill="#FF6B57" /></>}
        {heat >= 2 && <g className="drops" fill="#BDF0FF"><path d="M16 44q6 8 0 12q-6 -4 0 -12z" /><path d="M100 50q6 8 0 12q-6 -4 0 -12z" /></g>}
      </g>
      {lit && <g transform={`translate(${FUSE_TIP[0]} ${FUSE_TIP[1]})`}><g className="spark"><path d="M0 -15L4 -5L14 -6L7 2L12 12L2 7L-6 14L-5 4L-14 0L-5 -4L-8 -13z" fill="#F2452F" /><path d="M0 -8L3 -2L8 -2L4 2L6 7L0 4L-5 7L-3 1L-8 -1L-2 -3z" fill="#FFE08A" /></g></g>}
    </svg>
  );
});

const BURST = Array.from({ length: 32 }, (_, i) => { const a = (i * Math.PI) / 16, r = i % 2 ? 58 : i % 4 ? 84 : 98; return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`; }).join(' ');
export const Burst = () => (
  <svg viewBox="-100 -100 200 200" aria-hidden="true" className="burst"><polygon points={BURST} fill="#F2452F" /><polygon points={BURST} fill="#FFC02E" transform="scale(.74) rotate(9)" /><polygon points={BURST} fill="#fff" transform="scale(.46) rotate(-6)" /></svg>
);

/** The woven rug everyone sits around. */
const ring = (n: number, r1: number, r2: number, kind: 'tri' | 'dia' | 'step') => {
  let d = '';
  const at = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, w = Math.PI / n, m = (r1 + r2) / 2;
    if (kind === 'tri') d += `M${at(r1, a - w)}L${at(r2, a)}L${at(r1, a + w)}Z`;
    if (kind === 'dia') d += `M${at(m, a - w * 0.72)}L${at(r2, a)}L${at(m, a + w * 0.72)}L${at(r1, a)}Z`;
    if (kind === 'step') d += `M${at(r1, a - w * 0.5)}L${at(r2, a - w * 0.5)}L${at(r2, a + w * 0.5)}L${at(r1, a + w * 0.5)}Z`;
  }
  return d;
};
const FRINGE = Array.from({ length: 120 }, (_, i) => { const a = (i / 120) * Math.PI * 2; return `M${(190 * Math.cos(a)).toFixed(1)} ${(190 * Math.sin(a)).toFixed(1)}L${(199 * Math.cos(a)).toFixed(1)} ${(199 * Math.sin(a)).toFixed(1)}`; }).join('');
const P = { tri1: ring(44, 162, 178, 'tri'), tri2: ring(44, 160, 146, 'tri'), dia: ring(30, 120, 142, 'dia'), dot: ring(30, 127, 135, 'dia'), step: ring(56, 108, 114, 'step') };
export const Rug = memo(function Rug() {
  return (
    <svg className="rug" viewBox="-200 -200 400 400" preserveAspectRatio="none" aria-hidden="true">
      <path d={FRINGE} stroke="#FBE9D0" strokeWidth="3.200" strokeLinecap="round" />
      <circle r="191" fill="#7A1B2E" /><circle r="183" fill="#F2452F" />
      <path d={P.tri1} fill="#FFC02E" /><circle r="162" fill="#2B1638" /><path d={P.tri2} fill="#F58FB0" />
      <circle r="145" fill="#FBE9D0" /><path d={P.dia} fill="#C9302A" /><path d={P.dot} fill="#FFC02E" />
      <circle r="117" fill="#7A1B2E" /><path d={P.step} fill="#FFC02E" /><circle r="105" fill="#2B1638" />
    </svg>
  );
});
