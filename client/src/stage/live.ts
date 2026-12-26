import type { Stage, StageState } from './contract';
import { Engine } from './engine';
import { Gpu, loadArt, type Painter } from './gpu';
import { Paint2d } from './paint2d';

export interface LiveStage extends Stage { engine: Engine; auto(on: boolean): void }
export async function createLive(host: HTMLElement, plain = false): Promise<LiveStage> {
  let cb: Parameters<Stage['onLayout']>[0] | null = null, raf = 0, last = 0, run = true, dead = false, slow = 0, avg = 16, state: StageState | null = null, engine!: Engine, paint!: Painter;
  const lost = (e: Event) => { // a lost context takes every texture with it: start over from the files, which are in the cache
    e.preventDefault(); cancelAnimationFrame(raf); raf = 0; const q = engine.quality;
    setTimeout(() => { if (!dead) void open(Math.min(q, 1)).then(wake).catch(() => open(0, true).then(wake)); }, 300);
  };
  const open = async (quality: number, flat = plain) => {
    const art = await loadArt(); let p: Painter;
    if (flat) p = new Paint2d(art); else try { const g = new Gpu(700); await g.init(art); p = g; } catch (e) { console.warn('stage: no WebGL2, painting flat', e); p = new Paint2d(art); }
    if (dead) { p.destroy(); return; }
    paint?.canvas.removeEventListener('webglcontextlost', lost); paint?.canvas.remove(); paint = p; engine = new Engine(p, art); engine.quality = p instanceof Paint2d ? 0 : quality; engine.onLayout = cb; api.engine = engine;
    host.append(p.canvas); p.canvas.addEventListener('webglcontextlost', lost); fit(); if (state) engine.set(state);
  };
  const fit = (force = false) => engine.resize(host.clientWidth || innerWidth, host.clientHeight || innerHeight, Math.max(1, devicePixelRatio || 1), force);
  let skip = 0; const frame = (now: number) => {
    raf = 0; if (dead || document.hidden) return; if (paint instanceof Paint2d && ++skip % 3) { raf = requestAnimationFrame(frame); return; } // 20 fps is plenty without light
    const ms = last ? now - last : 16; last = now;
    // hold the frame rate: give up bloom first, then screen texture and resolution
    if (!(paint instanceof Paint2d)) { avg += (Math.min(ms, 120) - avg) * 0.1; if (avg > 23) { slow += Math.min(ms, 500); if (slow > 1500 && engine.quality > 0) { engine.quality--; slow = 0; avg = 16; fit(true); } } else slow = 0; }
    let dt = Math.min(0.1, ms / 1000); while (dt > 0) { engine.step(Math.min(dt, 1 / 30)); dt -= 1 / 30; } engine.draw(); if (run) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && run && !dead && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const api: LiveStage = {
    engine, set(s) { state = s; engine.set(s); }, fx(f) { engine.fx(f); }, onLayout(f) { cb = f; engine.onLayout = f; engine.report(); },
    auto(on) { run = on; if (on) wake(); else { cancelAnimationFrame(raf); raf = 0; } },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', wake); paint.canvas.removeEventListener('webglcontextlost', lost); paint.destroy(); },
  };
  await open(2); const ro = new ResizeObserver(() => { fit(); if (engine.state && raf) engine.draw(); }); ro.observe(host); document.addEventListener('visibilitychange', wake); wake(); return api;
}
