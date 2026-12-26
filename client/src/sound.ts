/** All audio is synthesised: a sunken arcade machine. Sonar pings, bubbles and a heartbeat that races as the Wick heats up. */
import type { Tier } from '../../shared/content';

let ctx: AudioContext | null = null, out: GainNode, wet: GainNode, noise: AudioBuffer;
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
    // a short dark echo puts every sound inside the trench
    wet = ctx.createGain(); wet.gain.value = 0.34; const d1 = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
    d1.delayTime.value = 0.19; fb.gain.value = 0.42; lp.type = 'lowpass'; lp.frequency.value = 1500; wet.connect(d1).connect(lp).connect(fb).connect(d1); lp.connect(out);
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
  o.connect(g).connect(out); g.connect(wet); o.start(at); o.stop(at + dur + 0.03);
}
function hiss(at: number, dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', to?: number) {
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, at); if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(out); g.connect(wet); s.start(at, Math.random()); s.stop(at + dur + 0.03);
}
const thump = (t: number, v = 0.5) => { tone(98, t, 0.24, v, 'sine', 40); hiss(t, 0.05, v * 0.2, 260, 1, 'lowpass'); };
const bubble = (t: number, v = 0.12, f = 420) => tone(f, t, 0.085, v, 'sine', f * 2.3);
const click = (t: number, v = 0.1) => hiss(t, 0.022, v, 4200, 5);
const ping = (f: number, t: number, v = 0.16, dur = 0.55) => { tone(f, t, dur, v, 'sine'); tone(f * 2.003, t, dur * 0.4, v * 0.28, 'sine'); };
const chip = (f: number, t: number, dur = 0.12, v = 0.1) => { tone(f, t, dur, v, 'square'); tone(f / 2, t, dur * 1.3, v * 0.7, 'triangle'); };

// heartbeat + bubbles; the bass line climbs with the heat
const PATTERNS = [
  { bpm: 72, steps: 'Hh..b...', bass: [55] }, { bpm: 92, steps: 'Hh.bHh.c', bass: [55, 58.3] }, { bpm: 122, steps: 'HhcbHhcb', bass: [58.3, 61.7] }, { bpm: 164, steps: 'HhHcHhHc', bass: [65.4, 69.3] },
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
      if (c === 'H') thump(nextAt, 0.4 * v); else if (c === 'h') thump(nextAt, 0.22 * v); else if (c === 'b') bubble(nextAt, 0.06 * v, 300 + Math.random() * 300); else if (c === 'c') click(nextAt, 0.1 * v);
      if (step % 4 === 0) tone(p.bass[(step >> 2) % p.bass.length], nextAt, 0.42, 0.1 + heatLevel * 0.02, heatLevel > 1 ? 'sawtooth' : 'triangle');
      if (heatLevel === 3 && step % 4 === 2) tone(step % 8 === 2 ? 932 : 880, nextAt, 0.09, 0.05, 'square');
      nextAt += 60 / p.bpm / 2; step++;
    }
  }, 60);
}
export function stopBeat() { if (beat) clearInterval(beat); beat = null; }

const go = (f: (t: number) => void) => { if (ready()) f(ctx!.currentTime + 0.01); };
// major pentatonic from D4, three octaves
const SCALE = [293.7, 329.6, 370, 440, 493.9, 587.3, 659.3, 740, 880, 987.8, 1174.7, 1318.5, 1480, 1760];
export const sfx = {
  tap: () => go((t) => { chip(660, t, 0.035, 0.05); click(t, 0.05); }),
  pass: () => go((t) => { hiss(t, 0.42, 0.26, 260, 0.9, 'bandpass', 1900); [0.08, 0.15, 0.21, 0.3].forEach((d, i) => bubble(t + d, 0.08, 360 + i * 120)); tone(120, t + 0.46, 0.12, 0.3, 'sine', 60); }),
  turn: () => go((t) => { thump(t, 0.5); ping(740, t + 0.03, 0.2, 0.3); ping(1174.7, t + 0.14, 0.2, 0.6); }),
  correct: (tier: Tier) => go((t) => {
    const runs: number[][] = [[], [5, 8], [3, 5, 8], [2, 5, 7, 8], [0, 3, 5, 7, 10], [0, 2, 5, 7, 8, 10, 12], [0, 2, 3, 5, 7, 8, 10, 11, 12, 13]];
    runs[tier].forEach((n, i) => { chip(SCALE[n], t + i * 0.062, 0.1, 0.055 + tier * 0.004); if (tier >= 3) ping(SCALE[n], t + i * 0.062, 0.08); });
    const end = t + runs[tier].length * 0.062;
    if (tier >= 4) { [5, 8, 10].forEach((n) => ping(SCALE[n], end, 0.09, 1.1)); hiss(end, 0.9, 0.05, 5200, 1, 'highpass'); }
    if (tier === 6) { thump(end, 0.7); hiss(end, 1.6, 0.16, 300, 0.7, 'bandpass', 4200); [0, 3, 5, 8, 10, 12].forEach((n, i) => { ping(SCALE[n], end + i * 0.09, 0.12, 1.4); bubble(end + 0.1 + i * 0.07, 0.08, 500 + i * 90); }); }
  }),
  wrong: () => go((t) => { chip(155.6, t, 0.09, 0.13); chip(116.5, t + 0.09, 0.16, 0.13); bubble(t + 0.05, 0.08, 180); }),
  used: () => go((t) => { chip(329.6, t, 0.06, 0.08); chip(329.6, t + 0.1, 0.06, 0.08); chip(247, t + 0.2, 0.14, 0.08); }),
  boom: () => go((t) => { hiss(t, 0.09, 0.6, 3200, 0.6); tone(150, t, 1.3, 1, 'sine', 24); hiss(t + 0.02, 1.7, 0.95, 1300, 0.4, 'lowpass', 60); for (let i = 0; i < 14; i++) bubble(t + 0.45 + i * 0.085 + Math.random() * 0.05, 0.11 * (1 - i / 18), 160 + Math.random() * 500); tone(41, t + 0.3, 1.4, 0.35, 'triangle', 30); }),
  heart: () => go((t) => { thump(t, 0.45); thump(t + 0.18, 0.3); [5, 7, 8, 10].forEach((n, i) => { ping(SCALE[n], t + 0.1 + i * 0.08, 0.15, 0.6); chip(SCALE[n], t + 0.1 + i * 0.08, 0.07, 0.04); }); }),
  out: () => go((t) => { [440, 349.2, 293.7, 220].forEach((f, i) => ping(f, t + i * 0.19, 0.17, 0.5)); [0.8, 0.95, 1.05, 1.2].forEach((d) => bubble(t + d, 0.07, 240)); }),
  start: () => go((t) => { hiss(t, 0.9, 0.2, 200, 0.8, 'bandpass', 1800); [0, 3, 5, 8].forEach((n, i) => chip(SCALE[n], t + i * 0.1, 0.09, 0.08)); ping(SCALE[10], t + 0.42, 0.2, 1); thump(t + 0.42, 0.6); }),
  question: () => go((t) => { ping(587.3, t, 0.18, 0.4); ping(880, t + 0.13, 0.16, 0.8); bubble(t + 0.05, 0.06); }),
  join: () => go((t) => { bubble(t, 0.14, 320); bubble(t + 0.07, 0.14, 480); ping(880, t + 0.13, 0.1, 0.35); }),
  leave: () => go((t) => { tone(520, t, 0.2, 0.12, 'sine', 170); bubble(t + 0.12, 0.08, 200); }),
  win: () => go((t) => {
    const s = 0.115, tune: [number, number, number][] = [[3, 0, 1], [3, 1, 1], [5, 2, 2], [3, 4, 1], [5, 5, 1], [7, 6, 2], [8, 8, 2], [7, 10, 1], [8, 11, 1], [10, 12, 6]];
    tune.forEach(([n, i, l]) => { chip(SCALE[n], t + i * s, l * s * 1.05, 0.1); ping(SCALE[n], t + i * s, 0.09, l * s * 2); });
    [73.4, 73.4, 98, 110, 146.8].forEach((f, i) => tone(f, t + i * 4 * s * 0.8, 0.4, 0.2, 'triangle')); for (let i = 0; i < 5; i++) thump(t + i * 3.2 * s, 0.42);
    [5, 8, 10, 12].forEach((n) => ping(SCALE[n], t + 12 * s, 0.09, 1.8)); for (let i = 0; i < 12; i++) bubble(t + 12 * s + i * 0.07, 0.06, 300 + i * 60);
  }),
};
export const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };
