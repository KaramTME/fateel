import { useEffect, useRef, useState } from 'react';
import type { Atlas, PixProps } from './contract';

type Anim = Atlas['anims'][string] & { img: HTMLImageElement };
const anims = new Map<string, Anim>(), waiting = new Set<() => void>();
async function load(file: string) {
  try {
    const a: Atlas = await (await fetch(`/art/${file}`)).json();
    const imgs = Object.fromEntries(await Promise.all(Object.entries(a.sheets).map(async ([k, s]) => { const i = new Image(); i.src = `/art/${s.image}`; await i.decode(); return [k, i] as const; })));
    for (const [k, v] of Object.entries(a.anims)) if (!anims.has(k)) anims.set(k, { ...v, img: imgs[v.sheet] });
    waiting.forEach((f) => f());
  } catch { /* the interface works without pictures */ }
}
if (typeof window !== 'undefined') { void load('ui.json'); void load('atlas.json'); }

// one clock for every sprite on the page
const live = new Set<(t: number) => void>(); let raf = 0;
const tick = (t: number) => { live.forEach((f) => f(t)); raf = live.size ? requestAnimationFrame(tick) : 0; };
const still = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)');

/** Draws one atlas animation at a whole number of screen pixels per art pixel. `box` centres it in a fixed cell (art pixels), standing on its floor. */
export function Pix({ anim, scale = 1, className = '', play = true, title, box }: PixProps & { box?: [number, number] }) {
  const ref = useRef<HTMLCanvasElement>(null), [, again] = useState(0), a = anims.get(anim) ?? (anim.includes('/') ? anims.get(anim.replace(/\/.*/, '/idle')) : undefined);
  useEffect(() => { if (a) return; const f = () => again((n) => n + 1); waiting.add(f); return () => { waiting.delete(f); }; }, [a]);
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, k = Math.max(1, Math.round(scale * dpr));
  const [w, h] = box ?? (a ? [a.frames[0][2], a.frames[0][3]] : [16, 16]);
  useEffect(() => {
    const g = ref.current?.getContext('2d'); if (!g || !a) return;
    let last = -1; const start = performance.now();
    const draw = (i: number) => { if (i === last) return; last = i; const [x, y, fw, fh] = a.frames[i]; g.clearRect(0, 0, w, h); g.drawImage(a.img, x, y, fw, fh, box ? Math.round(w / 2 - a.ax) : 0, box ? h - a.ay : 0, fw, fh); };
    const n = a.frames.length;
    if (!play || n === 1 || still?.matches) { draw(a.loop ? 0 : n - 1); return; }
    const step = (t: number) => { const i = Math.max(0, Math.floor(((t - start) / 1000) * a.fps)); draw(a.loop ? i % n : Math.min(n - 1, i)); if (!a.loop && i >= n - 1) live.delete(step); };
    draw(0); live.add(step); raf ||= requestAnimationFrame(tick); return () => { live.delete(step); };
  }, [a, play, w, h]);
  return <canvas ref={ref} width={w} height={h} className={`pix ${className}`} style={{ width: (w * k) / dpr, height: (h * k) / dpr }} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} />;
}
