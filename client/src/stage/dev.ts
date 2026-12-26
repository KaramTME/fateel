/** Bench for the painted world, dev server only: /stage.html?mode=game&n=6&heat=2&holder=1&t=3&fx=boom&ft=0.2 */
import { AVATARS, type Fx } from '../../../shared/protocol';
import type { Tier } from '../../../shared/content';
import type { StageState } from './contract';
import { createLive } from './live';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d), n = num('n', 6), mode = (q.get('mode') ?? 'game') as StageState['mode'];
const host = document.getElementById('stage')!, tags = document.getElementById('tags')!;
const safe = { top: num('top', innerHeight < 420 ? 70 : 118), bottom: num('bottom', mode === 'home' ? 200 : innerHeight < 420 ? 58 : 84), left: num('left', 0), right: num('right', 0) }, holder = q.get('holder') ?? (mode === 'game' ? '1' : ''), out = (q.get('out') ?? '').split(','), off = (q.get('off') ?? '').split(',');
const state: StageState = { mode, heat: num('heat', 0) as 0, holder: holder === '' ? null : `p${holder}`, winner: mode === 'results' ? 'p1' : null, safe, reducedMotion: q.has('still'), players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, avatar: AVATARS[(i + num('a', 0)) % AVATARS.length], mood: mode === 'results' && i === 1 ? 'win' : out.includes(String(i)) ? 'out' : String(i) === holder && num('heat', 0) ? 'scared' : 'idle', me: i === 0, alive: !out.includes(String(i)), connected: !off.includes(String(i)) })) };
void (async () => {
  const stage = await createLive(host, q.has('flat')), names = ['ريم', 'Omar_92', 'خالد', 'نورة', 'Sultan', 'ليان', 'Abdulrahman', 'سارة', 'Fay', 'ماجد'];
  stage.onLayout((seats) => { if (!q.has('tags')) return; tags.innerHTML = seats.map((s, i) => `<div style="position:absolute;transform:translate(-50%,0);left:${s.x}px;top:${s.y + 2}px;font:12px monospace;color:#dff;background:#050a1ccc;padding:2px 6px;border:1px solid #265499">${names[i % 10]}</div>`).join(''); });
  if (q.has('q')) stage.engine.quality = num('q', 2); stage.engine.seed(5); stage.auto(false); stage.set(state); const run = (s: number) => { for (let i = 0; i < s * 60; i++) stage.engine.step(1 / 60); };
  run(num('t', 3)); const f = q.get('fx');
  if (f) { const to = q.get('to') ?? '3', ev: Fx = f === 'pass' ? { t: 'pass', from: state.holder!, to: `p${to}`, text: '', tier: num('tier', 1) as Tier, points: 1 } : ({ t: f, player: f === 'win' ? 'p1' : state.holder ?? 'p1', out: false, level: 3, reason: 'round' } as never); if (f === 'pass') stage.set({ ...state, holder: `p${to}` }); if (f === 'boom') stage.set({ ...state, holder: null, heat: 0 }); stage.fx([ev]); run(num('ft', 0.2)); }
  stage.engine.draw(); (window as never as Record<string, unknown>).stage = stage; (window as never as Record<string, unknown>).run = (s: number) => { run(s); stage.engine.draw(); }; if (q.has('live')) stage.auto(true); document.title = 'ready';
})();
