import { reducedMotion } from './ui';
interface Bit { x: number; y: number; vx: number; vy: number; r: number; vr: number; s: number; c: string; life: number; k: number }
let bits: Bit[] = [], cv: HTMLCanvasElement | null = null, raf = 0, last = 0;

/** Torn paper scraps, drawn on one canvas that only exists while something is falling. */
export function confetti(n: number, colors: string[], blast = false, at?: [number, number]) {
  if (reducedMotion() || typeof document === 'undefined') return;
  if (!cv) { cv = document.createElement('canvas'); cv.className = 'confetti'; document.body.append(cv); }
  const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight; if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  const [cx, cy] = at ?? [w / 2, h * 0.42];
  for (let i = 0; i < n && bits.length < 260; i++) { const a = Math.random() * Math.PI * 2, v = (blast ? 260 : 170) + Math.random() * (blast ? 520 : 300); bits.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 180, r: a, vr: (Math.random() - 0.5) * 14, s: 5 + Math.random() * 9, c: colors[i % colors.length], life: 1.3 + Math.random() * 0.9, k: i % 3 }); }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
}
function frame(now: number) {
  const dt = Math.min(0.04, (now - last) / 1000); last = now; const g = cv!.getContext('2d')!, dpr = Math.min(2, devicePixelRatio || 1);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
  bits = bits.filter((b) => (b.life -= dt) > 0 && b.y < innerHeight + 30);
  for (const b of bits) {
    b.vx *= 0.97; b.vy = b.vy * 0.97 + 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.globalAlpha = Math.min(1, b.life * 2); g.fillStyle = b.c; g.beginPath();
    if (b.k === 0) g.rect(-b.s / 2, -b.s / 4, b.s, b.s / 2); else if (b.k === 1) { g.moveTo(-b.s / 2, b.s / 2); g.lineTo(0, -b.s / 2); g.lineTo(b.s / 2, b.s / 2); } else g.arc(0, 0, b.s / 3, 0, 7);
    g.fill(); g.restore();
  }
  if (bits.length) raf = requestAnimationFrame(frame); else { raf = 0; cv!.remove(); cv = null; }
}
