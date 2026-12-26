import { useEffect, useRef, useState } from 'react';
import type { Atlas, PixProps } from './contract';

type Anim = Atlas['anims'][string] & { img: HTMLImageElement };
const anims = new Map<string, Anim>(), waiting = new Set<() => void>();
async function load(file: string) {
  try {
    const t = await (await fetch(`/art/${file}`, { cache: 'no-cache' })).text(), a: Atlas = JSON.parse(t);
    let v = 5381; for (let i = 0; i < t.length; i++) v = (v * 33 + t.charCodeAt(i)) >>> 0; // same picture address as the world uses, so it is downloaded once
    const imgs = Object.fromEntries(await Promise.all(Object.entries(a.sheets).map(async ([k, s]) => { const i = new Image(); i.src = `/art/${s.image}?v=${v.toString(36)}`; await i.decode(); return [k, i] as const; })));
    for (const [k, v] of Object.entries(a.anims)) if (!anims.has(k)) anims.set(k, { ...v, img: imgs[v.sheet] });
    waiting.forEach((f) => f());
  } catch { /* the interface works without pictures */ }
}
if (typeof window !== 'undefined') { void load('ui.json'); void load('atlas.json'); }

// one clock for every sprite on the page
const live = new Set<(t: number) => void>(); let raf = 0;
const tick = (t: number) => { live.forEach((f) => f(t)); raf = live.size ? requestAnimationFrame(tick) : 0; };
const still = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)');

/** Where each creature looks from, in art pixels from its feet: portraits are framed around the eyes. */
const EYES: Record<string, [number, number]> = { crab: [0, -30], octopus: [0, -23], seahorse: [-3, -37], jelly: [0, -32], turtle: [-1, -26], manta: [0, -35], nautilus: [-6, -21], eel: [0, -40], lobster: [-1, -33], slug: [-5, -16], hammerhead: [-2, -34], isopod: [0, -17] };
/** Draws one atlas animation at a whole number of screen pixels per art pixel. `face` is a portrait window in CSS pixels, framed on the eyes. */
export function Pix({ anim, scale = 1, className = '', play = true, title, face }: PixProps & { face?: [number, number] }) {
  const ref = useRef<HTMLCanvasElement>(null), [, again] = useState(0), a = anims.get(anim) ?? (anim.includes('/') ? anims.get(anim.replace(/\/.*/, '/idle')) : undefined);
  useEffect(() => { if (a) return; const f = () => again((n) => n + 1); waiting.add(f); return () => { waiting.delete(f); }; }, [a]);
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, k = Math.max(1, Math.round(scale * dpr));
  const [w, h] = face ? [Math.ceil((face[0] * dpr) / k), Math.ceil((face[1] * dpr) / k)] : a ? [a.frames[0][2], a.frames[0][3]] : [16, 16];
  const [ex, ey] = EYES[anim.split('/')[0]] ?? [0, 0], frame = (size: number, eye: number, room: number) => Math.round(size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, room / 2 - eye)));
  useEffect(() => {
    const g = ref.current?.getContext('2d'); if (!g || !a) return;
    let last = -1; const start = performance.now();
    const draw = (i: number) => { if (i === last) return; last = i; const [x, y, fw, fh] = a.frames[i]; g.clearRect(0, 0, w, h); g.drawImage(a.img, x, y, fw, fh, face ? frame(fw, a.ax + ex, w) : 0, face ? frame(fh, a.ay + ey, h) : 0, fw, fh); };
    const n = a.frames.length;
    if (!play || n === 1 || still?.matches) { draw(a.loop ? 0 : n - 1); return; }
    const step = (t: number) => { const i = Math.max(0, Math.floor(((t - start) / 1000) * a.fps)); draw(a.loop ? i % n : Math.min(n - 1, i)); if (!a.loop && i >= n - 1) live.delete(step); };
    draw(0); live.add(step); raf ||= requestAnimationFrame(tick); return () => { live.delete(step); };
  }, [a, play, w, h]);
  return <canvas ref={ref} width={w} height={h} className={`pix ${className}`} style={{ width: (w * k) / dpr, height: (h * k) / dpr }} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} />;
}
