/** All audio is synthesised: a little frame-drum band that gets more nervous as the bomb heats up. */
import type { Tier } from '../../shared/content';

let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;
let muted = (() => { try { return localStorage.getItem('fateel.mute') === '1'; } catch { return false; } })();
const listeners = new Set<() => void>();

export const isMuted = () => muted;
export const onMute = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export function setMuted(m: boolean) { muted = m; try { localStorage.setItem('fateel.mute', m ? '1' : '0'); } catch { /* private mode */ } if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02); listeners.forEach((f) => f()); }

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8; out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') void ctx.resume();
}
if (typeof window !== 'undefined') {
  for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) void ctx.suspend(); else void ctx.resume(); });
}

const ready = () => ctx && ctx.state === 'running' && !muted;
function tone(f: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', to?: number) {
  const o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out); o.start(at); o.stop(at + dur + 0.03);
}
function hiss(at: number, dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', to?: number) {
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, at); if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + dur + 0.03);
}
const dum = (t: number, v = 0.5) => { tone(150, t, 0.2, v, 'sine', 62); hiss(t, 0.03, v * 0.25, 500); };
const tak = (t: number, v = 0.2) => { hiss(t, 0.06, v, 2900, 2.2); tone(620, t, 0.05, v * 0.35, 'triangle', 420); };
const tick = (t: number, v = 0.1) => hiss(t, 0.025, v, 6200, 4);

const PATTERNS = [
  { bpm: 92, steps: 'D..t..t.' }, { bpm: 112, steps: 'D.tkD.tk' }, { bpm: 138, steps: 'DktkDttk' }, { bpm: 176, steps: 'DtktDtkt' },
];
let beat: ReturnType<typeof setInterval> | null = null, heatLevel = 0, step = 0, nextAt = 0;
export function startBeat(heat: number) {
  heatLevel = heat;
  if (beat) return;
  step = 0; nextAt = 0;
  beat = setInterval(() => {
    if (!ready()) { nextAt = 0; return; }
    const now = ctx!.currentTime; if (nextAt < now) nextAt = now + 0.05;
    while (nextAt < now + 0.16) {
      const p = PATTERNS[heatLevel], c = p.steps[step % 8], v = 0.7 + heatLevel * 0.12;
      if (c === 'D') dum(nextAt, 0.34 * v); else if (c === 't') tak(nextAt, 0.13 * v); else if (c === 'k') tick(nextAt, 0.1 * v);
      if (heatLevel === 3 && step % 8 === 0) tone(step % 16 ? 233 : 220, nextAt, 0.34, 0.06, 'sawtooth');
      nextAt += 60 / p.bpm / 2; step++;
    }
  }, 60);
}
export function stopBeat() { if (beat) clearInterval(beat); beat = null; }

const go = (f: (t: number) => void) => { if (ready()) f(ctx!.currentTime + 0.01); };
const HIJAZ = [293.7, 311.1, 370, 392, 440, 466.2, 523.3, 587.3, 622.3, 740, 784, 880, 1174.7];
export const sfx = {
  tap: () => go((t) => tak(t, 0.12)),
  pass: () => go((t) => hiss(t, 0.28, 0.22, 500, 1.2, 'bandpass', 3400)),
  turn: () => go((t) => { dum(t, 0.55); tone(587.3, t + 0.05, 0.16, 0.2, 'triangle'); tone(880, t + 0.16, 0.26, 0.22, 'triangle'); }),
  correct: (tier: Tier) => go((t) => {
    const runs: number[][] = [[], [4, 7], [2, 4, 7], [0, 2, 4, 7], [0, 2, 4, 7, 9], [0, 2, 4, 7, 9, 11], [0, 1, 2, 4, 5, 7, 8, 9, 11, 12]];
    const gap = tier >= 5 ? 0.065 : 0.075;
    runs[tier].forEach((n, i) => tone(HIJAZ[n], t + i * gap, 0.3 + tier * 0.03, 0.17, 'triangle'));
    const end = t + runs[tier].length * gap;
    if (tier >= 4) { tone(HIJAZ[9], end, 0.7, 0.1); tone(HIJAZ[11], end, 0.7, 0.1); hiss(end, 0.5, 0.06, 7000, 1, 'highpass'); }
    if (tier === 6) { [0, 0.12, 0.24, 0.3, 0.36].forEach((d) => tak(end + d, 0.25)); dum(end + 0.48, 0.6); [587.3, 740, 880, 1174.7].forEach((f) => tone(f, end + 0.48, 1.1, 0.12, 'triangle')); }
  }),
  wrong: () => go((t) => { tone(196, t, 0.13, 0.22, 'square', 165); tone(147, t + 0.1, 0.18, 0.2, 'square', 120); }),
  used: () => go((t) => { tone(330, t, 0.08, 0.2, 'triangle'); tone(330, t + 0.11, 0.08, 0.2, 'triangle'); tone(262, t + 0.22, 0.16, 0.2, 'triangle'); }),
  boom: () => go((t) => { tone(170, t, 0.9, 0.95, 'sine', 30); hiss(t, 1.1, 0.8, 1600, 0.4, 'lowpass', 90); hiss(t, 0.12, 0.5, 3000, 0.7); [0.25, 0.42, 0.63, 0.9].forEach((d) => tick(t + d, 0.18)); }),
  heart: () => go((t) => { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, t + i * 0.09, 0.32, 0.2, 'sine')); dum(t, 0.4); dum(t + 0.36, 0.4); }),
  out: () => go((t) => [392, 370, 311.1, 293.7].forEach((f, i) => tone(f, t + i * 0.2, 0.32, 0.18, 'triangle', f * 0.96))),
  start: () => go((t) => { [0, 0.18, 0.27, 0.36].forEach((d, i) => (i % 3 ? tak(t + d, 0.25) : dum(t + d, 0.5))); tone(587.3, t + 0.36, 0.4, 0.2, 'triangle'); }),
  question: () => go((t) => { tak(t, 0.2); tone(440, t, 0.14, 0.14, 'triangle'); tone(587.3, t + 0.1, 0.22, 0.14, 'triangle'); }),
  join: () => go((t) => { tone(440, t, 0.1, 0.14, 'triangle'); tone(659.3, t + 0.08, 0.16, 0.14, 'triangle'); }),
  leave: () => go((t) => { tone(440, t, 0.1, 0.12, 'triangle'); tone(311.1, t + 0.08, 0.16, 0.12, 'triangle'); }),
  win: () => go((t) => {
    const s = 0.14, tune: [number, number][] = [[4, 0], [4, 1], [4, 2], [7, 3], [5, 5], [7, 6], [9, 7], [11, 9], [9, 11], [11, 12], [12, 14]];
    tune.forEach(([n, i]) => { tone(HIJAZ[n], t + i * s, i === 14 ? 1 : 0.28, 0.2, 'triangle'); tone(HIJAZ[n] / 2, t + i * s, 0.28, 0.08, 'square'); });
    for (let i = 0; i < 16; i++) (i % 4 === 0 ? dum(t + i * s, 0.5) : tak(t + i * s, i % 2 ? 0.1 : 0.2));
  }),
};
export const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };
