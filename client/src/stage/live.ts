import type { Stage, StageState } from './contract';
import { Engine } from './engine';
import { Gpu, loadArt } from './gpu';

export interface LiveStage extends Stage { engine: Engine; auto(on: boolean): void }
export async function createLive(host: HTMLElement): Promise<LiveStage> {
  const art = await loadArt(); let gpu = new Gpu(700); await gpu.init(art); let engine = new Engine(gpu, art);
  host.append(gpu.r.canvas); let cb: Parameters<Stage['onLayout']>[0] | null = null, raf = 0, last = 0, run = true, dead = false, slow = 0, fast = 0, avg = 16, state: StageState | null = null;
  const fit = (force = false) => engine.resize(host.clientWidth || innerWidth, host.clientHeight || innerHeight, Math.max(1, devicePixelRatio || 1), force); fit();
  const frame = (now: number) => {
    raf = 0; if (dead || document.hidden) return; const ms = last ? now - last : 16; last = now;
    // hold 60: give up bloom, then resolution, before giving up smoothness
    if (ms < 250) { avg += (ms - avg) * 0.05; if (avg > 23) { if (++slow > 70 && engine.quality > 0) { engine.quality--; slow = 0; avg = 16; fit(true); } } else slow = 0; void fast; }
    let dt = Math.min(0.1, ms / 1000); while (dt > 0) { engine.step(Math.min(dt, 1 / 30)); dt -= 1 / 30; } engine.draw(); if (run) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && run && !dead && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const ro = new ResizeObserver(() => { fit(); if (engine.state && raf) engine.draw(); }); ro.observe(host); document.addEventListener('visibilitychange', wake);
  // a lost context takes every texture with it: build the renderer again from the images we still hold
  const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; setTimeout(async () => { if (dead) return; const q = engine.quality; try { gpu.r.canvas.remove(); const a = await loadArt(); gpu = new Gpu(700); await gpu.init(a); engine = new Engine(gpu, a); engine.quality = Math.min(q, 1); engine.onLayout = cb; api.engine = engine; host.append(gpu.r.canvas); gpu.r.canvas.addEventListener('webglcontextlost', lost as never); fit(); if (state) engine.set(state); wake(); } catch { /* stays on the last colour of the page */ } }, 300); };
  gpu.r.canvas.addEventListener('webglcontextlost', lost as never); wake();
  const api: LiveStage = {
    engine, set(s) { state = s; engine.set(s); }, fx(f) { engine.fx(f); }, onLayout(f) { cb = f; engine.onLayout = f; if (engine.state) engine.set({ ...engine.state }); engine.report(); },
    auto(on) { run = on; if (on) wake(); else { cancelAnimationFrame(raf); raf = 0; } },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', wake); gpu.r.canvas.removeEventListener('webglcontextlost', lost as never); gpu.destroy(); },
  };
  return api;
}
