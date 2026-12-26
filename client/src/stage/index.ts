import type { CreateStage, Stage, StageState } from './contract';

/** Last resort when even the art fails to load: a still of the scene, with seats still reported for the interface. */
async function still(host: HTMLElement): Promise<Stage> {
  const { baseOf, computeLayout } = await import('./layout'), d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0;background:#081230 url(/art/fallback.png) center/cover;image-rendering:pixelated'; host.append(d);
  let cb: Parameters<Stage['onLayout']>[0] | null = null, state: StageState | null = null;
  const go = () => { if (!state || !cb) return; const l = computeLayout(state, host.clientWidth || 1, host.clientHeight || 1, devicePixelRatio || 1); cb(l.seats.map((s) => ({ id: s.id, x: s.x * l.P, y: baseOf(s) * l.P, w: l.box.hw * 2 * l.P, h: 90 * l.P, scale: l.P })), { x: l.cx * l.P, y: l.cy * l.P }); };
  const ro = new ResizeObserver(go); ro.observe(host);
  return { set(s) { state = s; go(); }, fx() {}, onLayout(f) { cb = f; go(); }, destroy() { ro.disconnect(); d.remove(); } };
}

export const createStage: CreateStage = async (host) => {
  try { const { createLive } = await import('./live'); return await createLive(host); } catch (e) { console.warn('stage: falling back to a still', e); return still(host); }
};
