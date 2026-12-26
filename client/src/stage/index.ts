import type { CreateStage, Stage, StageState } from './contract';

/** A still of the same scene for browsers without WebGL2. The interface draws its own creatures on top of it. */
function still(host: HTMLElement): Stage {
  const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0;background:#081230 url(/art/fallback.png) center top/cover;image-rendering:pixelated'; host.append(d);
  let cb: Parameters<Stage['onLayout']>[0] | null = null, state: StageState | null = null, L: typeof import('./layout') | null = null;
  const go = () => { if (!L || !state || !cb) return; const l = L.computeLayout(state, host.clientWidth || 1, host.clientHeight || 1, devicePixelRatio || 1); cb(l.seats.map((s) => ({ id: s.id, x: s.x * l.P, y: L!.baseOf(s) * l.P, w: l.box.hw * 2 * l.P, h: 90 * l.P, scale: l.P })), { x: l.cx * l.P, y: l.cy * l.P }); };
  void import('./layout').then((m) => { L = m; go(); }); const ro = new ResizeObserver(go); ro.observe(host);
  return { set(s) { state = s; go(); }, fx() {}, onLayout(f) { cb = f; go(); }, destroy() { ro.disconnect(); d.remove(); } };
}

export const createStage: CreateStage = async (host) => {
  try {
    const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) return still(host); probe.getExtension('WEBGL_lose_context')?.loseContext();
    const { createLive } = await import('./live'); return await createLive(host);
  } catch (e) { console.warn('stage: falling back to a still', e); return still(host); }
};
