import type { Fx } from '../../../shared/protocol';
import type { CreatureMood, SeatLayout, StagePlayer, StageState } from './contract';
import { baseOf, computeLayout, topOf, type Layout, type Seat } from './layout';
import { FLOATS, type Anim, type Art, type Frame, type Painter } from './gpu';

type RGB = [number, number, number];
interface Cmd { key: number; a: Anim; f: Frame; x: number; y: number; w: number; h: number; base: number; mode: number; flip: boolean; tint: RGB; op: number; desat: number; emis: number; flash: number; amb: number; sway: number; ph: number; sp: number; bio: number }
interface Prop { name: string; x: number; y: number; flip: boolean; sway: number; ph: number; amb: number; bio: number; op: number; key?: number }
interface Actor { p: StagePlayer; seat: Seat; x: number; y: number; anim: string; t0: number; ph: number; flip: boolean; hop: number; gone: number; dead: number; off: number; scorch: number; flinch: number; cheer: number; plat: number }
interface Bit { kind: string; f: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; g: number; drag: number; wob: number; grow: number; glow: boolean }
const WHITE: RGB = [1, 1, 1];
const TIER: { c: RGB; bit: string }[] = [{ c: WHITE, bit: 'bit/bubble' }, { c: [0.6, 0.85, 1], bit: 'bit/bubble' }, { c: [0.35, 1, 0.65], bit: 'bit/glint' }, { c: [0.25, 0.75, 1], bit: 'bit/glint' }, { c: [0.72, 0.5, 1], bit: 'bit/violet' }, { c: [1, 0.78, 0.25], bit: 'bit/gold' }, { c: [0.25, 1, 0.9], bit: 'bit/gold' }];
const ease = (t: number) => t * t * (3 - 2 * t), clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** small seeded generator so the scenery is the same on every visit */
const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class Engine {
  time = 0; state: StageState | null = null; L: Layout | null = null; quality = 2; freeze = false;
  private actors = new Map<string, Actor>(); private leaving: Actor[] = []; private props: Prop[] = []; private bits: Bit[] = []; private cmds: Cmd[] = []; private pool: Cmd[] = []; private nc = 0;
  private wick = { x: 0, y: 0, z: 40, seen: false, anim: 'wick/calm', t0: 0, at: null as string | null, fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, t: 1, dur: 0.44, wait: 0, squash: 0, flip: false, rise: 1, tier: 0, hop: 0 };
  private heat = 0; private heatS = 0; private shock = { x: 0, y: 0, r: 0, a: 0 }; private flash = 0; private dim = 0; private shake = 0; private chroma = 0; private stop = 0; private wave = { x: 0, y: 0, r: 0, a: 0, c: [0, 0, 0] as RGB, v: 0 };
  private glow = { x: 0, y: 0, z: 0, a: 0, c: [1, 0.7, 0.3] as RGB }; private spot = 0; private pan = 0; private dissolve = 0; private whale = { t: -14, dir: 1 }; private ray = { t: -30, dir: -1, y: 0 }; private emit = 0; private w = 1; private h = 1; private dpr = 1; private vents: { x: number; y: number; h: number }[] = [];
  onLayout: ((s: SeatLayout[], w: { x: number; y: number }) => void) | null = null;
  private rnd = Math.random; private boomAt = 0; private pend: { t: number; f: () => void }[] = []; private emberBlink = 0;
  constructor(readonly gpu: Painter, readonly art: Art) {}
  seed(n: number) { this.rnd = seeded(n); }

  resize(w: number, h: number, dpr: number, force = false) { if (!force && w === this.w && h === this.h && dpr === this.dpr) return; this.w = Math.max(80, w); this.h = Math.max(80, h); this.dpr = dpr; if (this.state) this.relayout(true); }
  set(s: StageState) {
    const o = this.state; this.state = s; this.heat = s.heat;
    const ids = (q: StageState | null) => q ? `${q.mode}|${q.winner ?? ''}|${q.players.map((p) => p.id + (p.me ? '*' : '')).join()}|${Object.values(q.safe).map((v) => Math.round(v)).join()}` : '';
    for (const p of s.players) { const a = this.actors.get(p.id); if (a) a.p = p; }
    if (!o || ids(o) !== ids(s)) this.relayout(!o || o.mode !== s.mode);
    this.aim(o);
  }
  private relayout(cut: boolean) {
    const s = this.state!, o = this.L, L = computeLayout(s, this.w, this.h, this.dpr); this.L = L;
    const size = !o || o.W !== L.W || o.H !== L.H || o.k !== L.k; cut = size || (cut && !!o);
    const area = L.W * L.H * L.k * L.k, cap = this.quality === 2 ? 4.2e6 : this.quality === 1 ? 1.6e6 : 1; let k = L.k; if (k >= 6 && k % 2 === 0) k /= 2; while (k > 1 && area * (k / L.k) ** 2 > cap) k--;
    if (cut) { this.gpu.size(L.W, L.H, k, !!o); this.dissolve = o && !s.reducedMotion ? 1 : 0; const c = this.gpu.canvas; c.style.cssText = `display:block;position:absolute;left:0;top:0;width:${L.W * L.P}px;height:${L.H * L.P}px;image-rendering:pixelated`; }
    const keep = new Set<string>(); 
    L.seats.forEach((seat, i) => {
      const p = s.players[i]; keep.add(p.id); let a = this.actors.get(p.id);
      if (!a) { a = { p, seat, x: seat.x, y: seat.y, anim: '', t0: this.time - this.rnd() * 2, ph: this.rnd() * 9, flip: seat.x > L.cx, hop: o && !cut ? 0 : 1, gone: 0, dead: p.alive ? 0 : 1, off: p.connected ? 0 : 1, scorch: 0, flinch: 0, cheer: 0, plat: [...p.id].reduce((q, c) => (q * 31 + c.charCodeAt(0)) >>> 0, 7) % 8 }; if (s.reducedMotion) a.hop = 1; this.actors.set(p.id, a); if (a.hop === 0) this.after(0.42, () => this.silt(a!.x, topOf(a!.seat), 5)); }
      a.seat = seat; if (cut) { a.x = seat.x; a.y = seat.y; }
    });
    const used = new Set<number>(); for (const seat of L.seats) { const a = this.actors.get(seat.id)!; while (used.has(a.plat) && used.size < 8) a.plat = (a.plat + 1) % 8; used.add(a.plat); }
    for (const [id, a] of this.actors) if (!keep.has(id)) { this.actors.delete(id); if (!cut) this.leaving.push(a); }
    if (cut || !o) this.dress(); else this.dress(true);
    this.aim(null, cut); this.report();
  }
  report() {
    const L = this.L, w = this.wick; if (!this.onLayout || !L) return;
    this.onLayout(L.seats.map((s) => { const a = this.actors.get(s.id)!; return { id: s.id, x: a.x * L.P, y: (a.y + baseOf(s) - s.y) * L.P, w: L.box.hw * 2 * L.P, h: (baseOf(s) - topOf(s) + 62) * L.P, scale: L.P }; }), { x: w.tx * L.P, y: (w.ty - w.tz) * L.P });
  }

  /* ---------- scenery ---------- */
  private dress(soft = false) {
    const L = this.L!, r = seeded(1234), old = this.props, out: Prop[] = []; this.vents = [];
    const put = (name: string, x: number, y: number, o: Partial<Prop> = {}) => { const p: Prop = { name, x: Math.round(x), y: Math.round(y), flip: false, sway: 0, ph: r() * 6.28, amb: 1, bio: 0.25, op: 1, ...o }; out.push(p); if (name.startsWith('vent')) this.vents.push({ x: p.x, y: p.y, h: this.art.anims.get(name)!.frames[0][3] - 26 }); return p; };
    const size = (n: string) => { const f = this.art.anims.get(n)!.frames[0]; return f; };
    const taken: [number, number, number][] = [];
    const tryPut = (name: string, x: number, y: number, o: Partial<Prop> = {}, edge = 0.4) => { void edge;
      const f = size(name), hw = f[2] / 2, x0 = x - hw, x1 = x + hw, y0 = y - f[5], y1 = y + f[3] - f[5];
      // keep clear of players; a prop may hang over the frame edge but not over a face
      for (const s of L.seats) { const behind = y < s.y - 16, top = topOf(s) - 58, low = baseOf(s) + L.label; if (y1 < top || y0 > low) continue; const ox = Math.min(x1, s.x + L.box.hw + 3) - Math.max(x0, s.x - L.box.hw - 3); if (ox > (behind ? hw * 0.55 : 0)) return false; }
      for (const t of taken) if (Math.abs(t[0] - x) < (t[2] + hw) * 0.62 && Math.abs(t[1] - y) < 15) return false;
      taken.push([x, y, hw]); put(name, x, y, o); return true;
    };
    const W = L.W, H = L.H, h0 = L.hor, wide = W > 330;
    const wall = (name: string, side: number, d: number, y: number, o: Partial<Prop>) => { for (let q = 0; q < 5; q++) if (tryPut(name, side < 0 ? d - q * 12 : W - d + q * 12, y, o)) return true; return false; };
    // far rim of the sea floor: low and small, melting into the haze
    for (let i = 0, x = -10; x < W + 20; i++, x += 26 + r() * 46) { const n = ['rock/5', 'rock/4', 'kelp/3', 'rock/7', 'coral/2', 'rock/5'][Math.floor(r() * 6)], e = Math.abs(x / W - 0.5) * 2; if (r() < 0.45 + e * 0.5) tryPut(n, x, h0 + 6 + r() * 16, { flip: r() < 0.5, sway: n[0] === 'k' ? 2.4 : 0 }); }
    for (let x = -6, i = 0; x < W + 10; i++, x += 7 + r() * 13) put(['rock/5', 'rock/4', 'rock/5', 'rock/7'][Math.floor(r() * 4)], x, h0 + 1 + r() * 7, { flip: r() < 0.5, key: h0 - 5 + r(), bio: 0, op: r() < 0.72 ? 1 : 0 });
    // the walls of the trench: tall columns at both sides, shorter toward the middle
    for (const side of [-1, 1]) {
      const at = (d: number) => (side < 0 ? d : W - d);
      wall(side < 0 ? 'column/3' : 'column/0', side, wide ? 16 : 2, h0 + 34, { flip: side > 0, amb: 0.95 });
      if (wide) { tryPut(side < 0 ? 'column/1' : 'column/5', at(74), h0 + 22, { flip: side < 0 }); tryPut('column/4', at(side < 0 ? 122 : 150), h0 + 14, { flip: side > 0 }); }
      const v = wide ? (side < 0 ? [['vent/2', 66, 0.40]] : [['vent/1', 58, 0.52]]) : side < 0 ? [['vent/1', 20, 0.3]] : [['vent/0', 14, 0.52]];
      for (const [n, d, fy] of v as [string, number, number][]) for (let q = 0; q < 6; q++) if (tryPut(n, at(d - q * 5), h0 + (H - h0) * (fy + q * 0.07), { flip: side > 0 }, 0.75)) break;
      const mid = wide ? ['column/2', 'column/5', 'rock/0', 'rock/6'] : ['rock/1', 'column/4', 'rock/2', 'rock/7'];
      for (let y = h0 + 60, i = 0; y < H + 6; y += 30 + r() * 20, i++) wall(mid[(i + (side > 0 ? 1 : 0)) % 4], side, r() * (wide ? 26 : 4) - 4, y, { flip: r() < 0.5, amb: mix(1, 0.72, (y - h0) / (H - h0)) });
      // gardens between the rocks
      for (let y = h0 + 26; y < H; y += 9) {
        const room = wide ? (W - Math.min(W, L.rx * 2 + L.box.hw * 2.4)) / 2 + 24 : 26, t = (y - h0) / (H - h0);
        for (let q = 0; q < (wide ? 2 : 1); q++) { const d = Math.pow(r(), 1.5) * room, k = r(), n = k < 0.17 ? `kelp/${t < 0.3 ? 3 : 1 + Math.floor(r() * 3)}` : k < 0.42 ? `coral/${Math.floor(r() * 6)}` : k < 0.62 ? `anemone/${Math.floor(r() * 3)}` : `rock/${3 + Math.floor(r() * 5)}`;
          tryPut(n, at(d), y, { flip: r() < 0.5, sway: n[0] === 'k' ? 4 + r() * 2.5 : n[0] === 'a' ? 1 : 0, bio: n[0] === 'r' ? 0.2 : 1, amb: mix(1, 0.8, t) }, 0.55); }
      }
      // foreground frame: big, dark, half out of the picture
      if (H > 230) {
        const f = { amb: 0.5, key: 1e4, bio: 0.5 }, kx = wide ? 26 : 4;
        tryPut(side < 0 ? 'kelp/0' : 'kelp/1', at(kx + 10), H + 16, { ...f, sway: 7, flip: side > 0 }, 0.9) || tryPut('kelp/2', at(kx), H + 14, { ...f, sway: 5, flip: side > 0 }); if (wide) tryPut('kelp/0', at(kx + 48), H + 40, { ...f, sway: 7, flip: side < 0 }, 0.9);
        tryPut(side < 0 ? 'column/2' : 'rock/0', at(wide ? 8 : -22), H + (wide ? 14 : 24), { ...f, key: 1e4 + 1, flip: side > 0 }); if (wide) tryPut('rock/2', at(72), H + 6, { ...f, key: 1e4 + 3, flip: side < 0 }); if (wide) tryPut(side < 0 ? 'rock/6' : 'coral/1', at(66), H + 14, { ...f, key: 1e4 + 2, flip: side > 0 });
      }
    }
    this.props = out; if (soft) for (const p of out) { const q = old.find((v) => v.name === p.name && v.x === p.x && v.y === p.y); p.op = q ? q.op : 0; }
  }

  /* ---------- the Wick ---------- */
  private spotFor(id: string | null): [number, number, number, boolean] {
    const L = this.L!, s = id ? L.seats.find((q) => q.id === id) : null;
    if (!s) {
      if (this.state?.mode === 'results') { const w = L.seats.find((q) => q.tall) ?? L.seats[0]; return w ? [clamp(w.x + 74, 40, L.W - 34), w.y + 4, 92, true] : [L.cx, L.cy, 40, false]; }
      // nobody holds it: rest near the middle, wherever it hides no face and no name
      const f = this.state!.safe, x0 = f.left / L.P + 34, x1 = L.W - f.right / L.P - 34, y0 = f.top / L.P + 40, y1 = L.H - f.bottom / L.P - 30; let low = 1e9, rx = L.cx, ry = L.cy - 28;
      for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
        const x = clamp(L.cx + i * 14, Math.min(x0, x1), Math.max(x0, x1)), y = clamp(L.cy - 28 + j * 12, Math.min(y0, y1), Math.max(y0, y1)), r = 32; let c = Math.hypot(x - L.cx, y - L.cy + 28) * 3;
        for (const q of L.seats) { const t = topOf(q), ox = Math.min(x + r, q.x + 30) - Math.max(x - r, q.x - 30), oy = Math.min(y + 24, t) - Math.max(y - 44, t - 60), lx = Math.min(x + r, q.x + 34) - Math.max(x - r, q.x - 34), ly = Math.min(y + 24, baseOf(q) + L.label) - Math.max(y - 44, baseOf(q)); if (ox > 0 && oy > 0) c += ox * oy; if (lx > 0 && ly > 0) c += lx * ly * 0.8; }
        if (c < low) { low = c; rx = x; ry = y; }
      }
      return [Math.round(rx), Math.round(ry + 34), 34, false];
    }
    const head = topOf(s) - 34, vx = L.cx - s.x, vy = L.cy - 26 - head, vl = Math.hypot(vx, vy) || 1, ux = vx / vl, uy = vy / vl; let best = 1e9, bx = s.x, by = head - 62;
    const cands: [number, number][] = [[0, -62], [48, -50], [-48, -50], [66, -26], [-66, -26], [72, 2], [-72, 2], [64, 34], [-64, 34], [ux * 72, uy * 66 - 12], [ux * 84, uy * 74 - 16], [ux * 70, uy * 60 - 30], [ux * 96, uy * 84 - 8]];
    for (const [dx, dy] of cands) {
      const x = s.x + dx, y = head + dy, dc = Math.hypot(x - L.cx, (y - L.cy) * 1.2), d0 = Math.hypot(s.x - L.cx, (head - L.cy) * 1.2); let c = (dc - d0) * 1.5 + (dc > d0 ? 40 : 0);
      const r = 32; c += Math.max(0, r - x) * 22 + Math.max(0, x + r - L.W) * 22 + Math.max(0, this.state!.safe.top / L.P + r - 6 - y) * 7 + Math.max(0, y + r - (L.H - this.state!.safe.bottom / L.P)) * 7;
      for (const q of L.seats) { const t = topOf(q), ox = Math.min(x + r, q.x + 27) - Math.max(x - r, q.x - 27), oy = Math.min(y + r, t) - Math.max(y - r, t - 58), lx = Math.min(x + r, q.x + 40) - Math.max(x - r, q.x - 40), ly = Math.min(y + r, baseOf(q) + L.label) - Math.max(y - r, baseOf(q)); if (ox > 0 && oy > 0) c += ox * oy * (q === s ? 1.1 : 0.5); if (lx > 0 && ly > 0) c += lx * ly * 0.45; }
      if (c < best) { best = c; bx = x; by = y; }
    }
    const ground = s.y + 3; return [Math.round(bx), ground, Math.round(ground - by), bx < s.x];
  }
  private aim(o: StageState | null, snap = false) {
    const s = this.state!, w = this.wick, L = this.L!; if (!L) return; const [x, y, z, flip] = this.spotFor(s.holder);
    if (snap) { if (this.boomAt) return; w.tx = x; w.ty = y; w.tz = z; w.flip = flip; if (w.t >= 1 || !w.seen) { w.x = x; w.y = y; w.z = z; w.t = 1; } w.at = s.holder; if (!o && !this.boomAt) w.seen = true; return; }
    if (this.boomAt && !s.holder) return; // still gone up in smoke
    if (this.boomAt || !w.seen) { this.boomAt = 0; w.seen = true; w.rise = 0; w.x = L.cx; w.y = L.cy + 4; w.z = -6; this.silt(L.cx, L.cy, 9); w.at = '~'; }
    if (w.at !== s.holder || Math.abs(w.tx - x) + Math.abs(w.ty - y) + Math.abs(w.tz - z) > 1) {
      const moved = w.at !== s.holder; w.at = s.holder; w.fx = w.x; w.fy = w.y; w.fz = w.z; w.tx = x; w.ty = y; w.tz = z; w.flip = flip; w.t = 0; const d = Math.hypot(x - w.x, y - z - w.y + w.z);
      if (s.reducedMotion) { w.t = 1; w.x = x; w.y = y; w.z = z; return; }
      w.hop = moved ? 1 : 0; w.wait = moved ? (w.rise < 1 ? 0.35 : 0.09) : 0; w.dur = moved ? 0.34 + Math.min(0.2, d / 900) : 0.25;
    }
  }

  /* ---------- effects ---------- */
  private after(t: number, f: () => void) { this.pend.push({ t: this.time + t, f }); }
  bit(kind: string, x: number, y: number, z: number, o: Partial<Bit> = {}) {
    const cap = this.quality === 2 ? 340 : this.quality === 1 ? 170 : 80; if (this.bits.length >= cap) this.bits.shift();
    const a = this.art.anims.get(kind)!, max = o.max ?? 1; this.bits.push({ kind, f: Math.floor(this.rnd() * a.frames.length), x, y, z, vx: 0, vy: 0, vz: 0, life: max, max, g: 0, drag: 0.6, wob: 0, grow: 0, glow: kind === 'bit/ember' || kind === 'bit/glint' || kind === 'bit/gold' || kind === 'bit/violet' || kind === 'bit/heart', ...o });
  }
  private R(a: number, b: number) { return a + this.rnd() * (b - a); }
  private silt(x: number, y: number, n: number) { for (let i = 0; i < n; i++) { const a = this.R(0, 6.28), v = this.R(14, 46); this.bit('bit/silt', x, y, 2, { vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.45, vz: this.R(4, 18), g: 10, drag: 3, max: this.R(0.4, 0.9), f: Math.floor(this.rnd() * 4) }); } }
  private burst(kind: string, x: number, y: number, z: number, n: number, v: number, o: Partial<Bit> = {}) { for (let i = 0; i < n; i++) { const a = this.R(0, 6.28), e = this.R(-0.4, 1.2), q = v * this.R(0.35, 1); this.bit(kind, x, y, z, { vx: Math.cos(a) * Math.cos(e) * q, vy: Math.sin(a) * Math.cos(e) * q * 0.4, vz: Math.sin(e) * q, drag: 2.2, g: 26, max: this.R(0.4, 1.1), ...o }); } }
  private at(id: string) { const a = this.actors.get(id); return a ? { a, x: a.x, y: a.y, top: topOf(a.seat) - a.seat.y + a.y } : null; }
  fx(list: Fx[]) {
    const s = this.state, L = this.L; if (!s || !L) return; const calm = s.reducedMotion;
    for (const f of list) {
      if (f.t === 'pass') {
        const w = this.wick, a = this.at(f.from); w.tier = f.tier; const T = TIER[f.tier]; if (a) a.a.cheer = 1;
        if (a) this.burst('bit/bubble', a.x, a.y, a.y - a.top + 34, 5 + f.tier, 40, { g: -34, max: 0.9 });
        if (a && f.tier >= 2) { this.burst(T.bit, a.x, a.y, a.y - a.top + 40, 6 + f.tier * 4, 50 + f.tier * 12, { g: 10, max: this.R(0.7, 1.4) }); this.glow = { x: a.x, y: a.y, z: 60, a: 0.35 + f.tier * 0.16, c: T.c }; }
        if (a && f.tier >= 4 && !calm) { this.wave = { x: a.x, y: a.y, r: 0, a: [0, 0, 0, 0, 0.95, 1.5, 2.4][f.tier], c: T.c, v: f.tier === 6 ? 330 : 240 }; }
        if (f.tier === 6 && !calm) { this.shock = { x: a?.x ?? L.cx, y: a?.y ?? L.cy, r: 0, a: 0.5 }; for (let i = 0; i < 70; i++) this.after(this.R(0.1, 1.6), () => this.bit(this.rnd() < 0.5 ? 'bit/gold' : 'bit/glint', this.R(0, L.W), this.R(L.hor + 10, L.H), 0, { vz: this.R(14, 40), wob: 1, max: this.R(0.9, 2) })); }
        const land = this.at(f.to); if (land) this.after(0.45, () => { for (const o of this.actors.values()) if (o.p.id !== f.to && o.p.id !== f.from && Math.hypot(o.x - land.x, o.y - land.y) < 130) o.flinch = 1; });
      } else if (f.t === 'boom') {
        const a = this.at(f.player), w = this.wick; this.boomAt = 1; const x = w.x, y = w.y, z = w.z; w.seen = false; if (a) a.a.scorch = 1;
        this.flash = calm ? 0.25 : 1; this.stop = calm ? 0 : 0.045; this.dim = 1; this.glow = { x, y, z, a: 2.1, c: [1, 0.40, 0.09] }; this.wick.anim = 'wick/burst'; this.wick.t0 = this.time;
        if (!calm) { this.shock = { x, y: y - z, r: 6, a: 1 }; this.shake = 1; this.chroma = 1; }
        this.burst('bit/ember', x, y, z, calm ? 12 : 54, 190, { g: 60, max: 1.3 }); this.burst('bit/ember', x, y, z, 20, 90, { g: -14, max: 2.2 }); this.burst('bit/bubble', x, y, z, 34, 90, { g: -46, max: 1.7, wob: 1 }); this.after(0.16, () => this.burst('bit/smoke', x, y, z, 22, 90, { g: -20, max: 1.6 })); this.after(0.14, () => { for (let i = 0; i < 34; i++) { const q = (i / 34) * 6.283, v = this.R(70, 120); this.bit('bit/silt', x + Math.cos(q) * 34, y + Math.sin(q) * 15, 1, { vx: Math.cos(q) * v, vy: Math.sin(q) * v * 0.45, vz: this.R(6, 26), g: 9, drag: 1.9, max: this.R(0.8, 1.6), f: i % 4 }); } });
        for (let i = 0; i < 26; i++) this.after(0.1 + i * 0.05, () => this.bit(i % 3 ? 'bit/bubble' : 'bit/smoke', x + this.R(-14, 14), y + this.R(-4, 4), z * 0.5, { vz: this.R(40, 90), wob: 1, max: this.R(1, 2), drag: 0.3 }));
        for (const o of this.actors.values()) if (o !== a?.a) o.flinch = 1;
      } else if (f.t === 'heart') { const a = this.at(f.player); if (a) { this.glow = { x: a.x, y: a.y, z: 70, a: 1.1, c: [1, 0.72, 0.4] }; a.a.cheer = 1; for (let i = 0; i < 16; i++) this.after(i * 0.05, () => this.bit(i % 3 ? 'bit/gold' : 'bit/heart', a.x + this.R(-24, 24), a.y + 2, a.y - a.top + this.R(0, 20), { vz: this.R(24, 52), wob: 1, max: this.R(0.7, 1.4) })); } }
      else if (f.t === 'heat') { const w = this.wick; w.squash = 1; this.burst('bit/ember', w.x, w.y, w.z, 6 + f.level * 5, 80, { max: 0.7 }); this.glow = { x: w.x, y: w.y, z: w.z, a: 0.5 + f.level * 0.3, c: [1, 0.5, 0.2] }; }
      else if (f.t === 'wrong') { const a = this.at(f.player); if (a) { a.a.flinch = 0.8; this.burst('bit/bubble', a.x, a.y, a.y - a.top + 26, 5, 30, { g: -30, max: 0.7 }); } }
      else if (f.t === 'start') { if (!calm) { this.wave = { x: L.cx, y: L.cy, r: 0, a: 0.6, c: [0.2, 0.8, 1], v: 260 }; } this.silt(L.cx, L.cy, 10); }
      else if (f.t === 'newQuestion') { this.silt(L.cx, L.cy, 6); this.burst('bit/bubble', L.cx, L.cy, 2, 12, 24, { g: -50, max: 1.5, wob: 1 }); }
      else if (f.t === 'win') { const a = this.at(f.player); if (a) a.a.cheer = 2; if (!calm) this.wave = { x: a?.x ?? L.cx, y: a?.y ?? L.cy, r: 0, a: 1, c: [1, 0.8, 0.35], v: 240 }; }
      else if (f.t === 'join') { const a = this.at(f.player); if (a) this.burst('bit/bubble', a.x, a.y, 20, 8, 40, { g: -40, max: 0.9 }); }
    }
  }

  /* ---------- time ---------- */
  step(dt: number) {
    const s = this.state, L = this.L; if (!s || !L) return; if (this.stop > 0) { this.stop -= dt; this.flash = Math.max(this.flash, 0.9); return; }
    this.time += dt; const t = this.time, calm = s.reducedMotion, R = (a: number, b: number) => this.R(a, b);
    for (let i = this.pend.length - 1; i >= 0; i--) if (this.pend[i].t <= t) { const p = this.pend[i]; this.pend.splice(i, 1); p.f(); }
    const dec = (v: number, r: number) => Math.max(0, v - dt * r);
    this.flash = dec(this.flash, 7); this.dim = dec(this.dim, 0.42); this.shake = dec(this.shake, 2.2); this.chroma = dec(this.chroma, 3); this.glow.a = dec(this.glow.a, this.glow.a > 1.3 ? 1.5 : this.boomAt ? 0.6 : 1); this.dissolve = dec(this.dissolve, 4.2);
    if (this.shock.a > 0) { this.shock.r += dt * 330; this.shock.a = dec(this.shock.a, 1.25); }
    if (this.wave.a > 0) { this.wave.r += dt * this.wave.v; if (this.wave.r > L.W + L.H) this.wave.a = 0; else this.wave.a = Math.max(0, this.wave.a - dt * 0.28); }
    this.spot += ((s.mode === 'results' && s.winner ? 1 : 0) - this.spot) * Math.min(1, dt * 2.5); this.heatS += (this.heat - this.heatS) * Math.min(1, dt * 4);
    const win = s.mode === 'results' ? L.seats.find((q) => q.tall) : null; this.pan += ((win ? clamp((L.cy - win.y) * 0.14, -10, 10) : 0) - this.pan) * Math.min(1, dt * 1.6);
    for (const p of this.props) if (p.op < 1) p.op = Math.min(1, p.op + dt * 4);
    // seats glide to their new places
    let moved = false; for (const a of this.actors.values()) {
      const dx = a.seat.x - a.x, dy = a.seat.y - a.y; if (Math.abs(dx) + Math.abs(dy) > 0.4) { const k = calm ? 1 : 1 - Math.exp(-dt * 11); a.x += dx * k; a.y += dy * k; if (Math.abs(a.seat.x - a.x) + Math.abs(a.seat.y - a.y) < 0.6) { a.x = a.seat.x; a.y = a.seat.y; } moved = true; }
      a.hop = Math.min(1, a.hop + dt * 1.9); a.dead += ((a.p.alive ? 0 : 1) - a.dead) * Math.min(1, dt * 2.4); a.off += ((a.p.connected ? 0 : 1) - a.off) * Math.min(1, dt * 3); a.scorch = dec(a.scorch, 0.11); a.flinch = dec(a.flinch, 1.5); a.cheer = dec(a.cheer, 0.9);
      const wx = this.wick.seen ? this.wick.x : L.cx; if (Math.abs(wx - a.x) > 12) a.flip = wx < a.x;
      const mood = this.mood(a); if (mood !== a.anim) { a.anim = mood; a.t0 = t - (mood === 'idle' ? a.ph : 0); }
    }
    if (moved) this.report();
    for (let i = this.leaving.length - 1; i >= 0; i--) if ((this.leaving[i].gone += dt * 1.6) >= 1) this.leaving.splice(i, 1);
    this.moveWick(dt);
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; if ((b.life -= dt) <= 0) { this.bits.splice(i, 1); continue; } const d = Math.exp(-b.drag * dt); b.vx *= d; b.vy *= d; b.vz = b.vz * d - b.g * dt; b.x += b.vx * dt + (b.wob ? Math.sin(t * 5 + i) * 9 * dt : 0); b.y += b.vy * dt; b.z += b.vz * dt; if (b.z < 0 && b.g > 0) { b.z = 0; b.vz *= -0.3; b.vx *= 0.5; }
    }
    // the trench breathes: vents, snow, glints, the odd bubble string
    if (!calm && (this.emit += dt) > 0.05) {
      this.emit = 0; const v = this.vents.length ? this.vents[Math.floor(this.rnd() * this.vents.length)] : null;
      if (v && this.rnd() < 0.75) this.bit(this.rnd() < 0.5 ? 'bit/smoke' : 'bit/bubble', v.x + R(-4, 6), v.y, v.h * 0.72 * 1, { vz: R(18, 40), vx: R(-2, 6), wob: 1, max: R(1.4, 2.8), drag: 0.15, f: this.rnd() < 0.3 ? 2 : this.rnd() < 0.5 ? 1 : 0 });
      if (v && this.rnd() < 0.2) this.bit('bit/ember', v.x + R(-3, 5), v.y, v.h * 0.72, { vz: R(20, 44), wob: 1, max: R(0.5, 1.3), drag: 0.4 });
      if (this.rnd() < 0.35) this.bit('bit/snow', R(-20, L.W), R(L.hor + 20, L.H + 40), R(70, 230), { vz: -R(5, 11), vx: R(2, 7), max: R(5, 9), drag: 0 });
      if (this.rnd() < 0.05) this.bit('bit/glint', R(0, L.W), R(L.hor + 20, L.H), R(6, 60), { vz: R(-2, 5), vx: R(-4, 4), wob: 1, max: R(1.2, 2.6), drag: 0, f: 3 });
      if (this.rnd() < 0.02) { const x = R(8, L.W - 8), y = R(L.hor + 30, L.H); if (Math.abs(x - L.cx) > L.W * 0.27) for (let i = 0; i < 6; i++) this.after(i * 0.16, () => this.bit('bit/bubble', x, y, 0, { vz: R(26, 36), wob: 1, max: 3.4, drag: 0, f: i % 3 === 0 ? 0 : 2 })); }
      if (win) for (let i = 0; i < 2; i++) this.bit(['bit/gold', 'bit/glint', 'bit/violet', 'bit/heart'][Math.floor(this.rnd() * 4)], win.x + R(-1, 1) * Math.min(150, L.W * 0.5), win.y + R(-20, 50), R(150, 230), { vz: -R(16, 34), vx: R(-6, 6), wob: 1, max: R(3, 5), drag: 0 });
    }
    const wh = this.whale; wh.t += dt; if (wh.t > 52) { wh.t = -30; wh.dir *= -1; } const ry = this.ray; ry.t += dt; if (ry.t > 40) { ry.t = -26; ry.dir *= -1; ry.y = this.rnd(); }
  }
  private mood(a: Actor): CreatureMood { const p = a.p; if (!p.alive) return 'out'; if (p.mood !== 'idle' && p.mood !== 'typing') return p.mood; if (a.flinch > 0.45) return 'scared'; if (a.cheer > 0.3) return 'happy'; return p.mood; }
  private pose() { const w = this.wick, fly = w.t < 1 && !!w.hop && w.wait <= 0, want = fly ? 'wick/leap' : ['wick/calm', 'wick/uneasy', 'wick/tense', 'wick/critical'][Math.round(this.heat)]; if (want !== w.anim) { w.anim = want; w.t0 = this.time; } return fly; }
  private moveWick(dt: number) {
    const w = this.wick, s = this.state!, t = this.time; const level = Math.round(this.heat); if (!w.seen) return;
    w.squash = Math.max(0, w.squash - dt * 4); w.rise = Math.min(1, w.rise + dt * 1.6);
    if (w.wait > 0) { w.wait -= dt; if (w.rise < 1) w.z = mix(-6, 30, ease(w.rise)); return; }
    if (w.t < 1) {
      w.t = Math.min(1, w.t + dt / w.dur); const k = w.hop ? w.t : ease(w.t), arc = w.hop ? 4 * k * (1 - k) * (26 + Math.hypot(w.tx - w.fx, w.ty - w.fy) * 0.24) : 0, ox = w.x, oz = w.z;
      w.x = mix(w.fx, w.tx, k); w.y = mix(w.fy, w.ty, k); w.z = mix(w.fz, w.tz, k) + arc;
      if (w.hop) { const T = TIER[w.tier]; for (let i = 0; i < 2 + (w.tier >> 1); i++) this.bit(this.rnd() < 0.45 ? 'bit/bubble' : w.tier >= 2 ? T.bit : 'bit/ember', mix(ox, w.x, this.rnd()) + this.R(-7, 7), w.y, mix(oz, w.z, this.rnd()) + this.R(-7, 7), { vz: this.R(6, 26), wob: 1, max: this.R(0.4, 1 + w.tier * 0.12), g: -8 }); }
      if (w.t >= 1 && w.hop) { w.squash = 1; w.hop = 0; const g = this.at(w.at ?? ''); if (g) { this.silt(g.x, g.top + 8, 7); g.a.flinch = Math.max(g.a.flinch, 0.5); } if (w.tier >= 3 && g) this.burst(TIER[w.tier].bit, w.x, w.y, w.z, w.tier * 3, 60, { max: 0.9 }); w.tier = 0; }
    }
    if (!s.reducedMotion && this.rnd() < dt * (1 + level * level * 3.4)) this.bit(level >= 2 && this.rnd() < 0.6 ? 'bit/ember' : 'bit/bubble', w.x + this.R(-16, 16), w.y, w.z + this.R(-6, 18), { vz: this.R(16, 44), wob: 1, max: this.R(0.5, 1.4), g: -10 });
    this.pose(); void t;
  }

  /* ---------- drawing ---------- */
  private cmd(name: string, x: number, y: number, base: number, o: Partial<Cmd> = {}, time = 0, once = false): Cmd | null {
    let a = this.art.anims.get(name) ?? (name.includes('/') ? this.art.anims.get(name.replace(/\/.*/, '/idle')) : undefined); if (!a) return null; if (this.nc >= this.gpu.cap) return null;
    const i = Math.floor(Math.max(0, time) * a.fps), f = a.frames[(a.loop && !once ? i : Math.min(i, a.frames.length - 1)) % a.frames.length];
    const c = (this.pool[this.nc] ??= {} as Cmd); this.nc++; c.a = a; c.f = f; c.flip = false; c.tint = WHITE; c.op = 1; c.desat = 0; c.emis = 1; c.flash = 0; c.amb = 1; c.sway = 0; c.ph = 0; c.sp = 1; c.bio = 0.2; c.mode = 0; c.base = base; c.key = base; c.w = f[2]; c.h = f[3]; Object.assign(c, o);
    const sx = c.w / f[2], sy = c.h / f[3]; c.x = Math.round(x - (c.flip ? f[2] - f[4] : f[4]) * sx); c.y = Math.round(y - f[5] * sy); return c;
  }
  private shadow(i: number, x: number, y: number, w: number, h: number, a: number, soft = 0.35, c: RGB = [0.008, 0.02, 0.07]) { const d = this.gpu.shadowData, o = i * FLOATS; if (o + FLOATS > d.length) return i; d.fill(0, o, o + FLOATS); d.set([Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h), soft, 0, 1, 1, 0, 0, 0, 0, c[0], c[1], c[2], a], o); return i + 1; }
  private stand(a: Actor, x: number, y: number, op: number) { // until every creature is sculpted
    const c: RGB = [[1, 0.45, 0.35], [0.8, 0.5, 1], [0.4, 1, 0.8], [1, 0.8, 0.4], [0.5, 0.8, 1]][a.plat % 5] as RGB; this.cmd('coral/3', x, y - 2, a.y, { tint: c, op, w: 44, h: 40 + Math.round(Math.sin(this.time * 2 + a.ph)) }); this.cmd('bit/bubble', x - 6, y - 24, a.y + 0.1, { mode: 2 }); this.cmd('bit/bubble', x + 8, y - 24, a.y + 0.1, { mode: 2 });
  }
  private drawActor(a: Actor, sh: number, going: number) {
    const L = this.L!, s = this.state!, seat = a.seat, t = this.time, sink = going * 34, plat = seat.tall ? 'platform/win' : seat.big ? `platform/${a.plat}` : `platform/s${a.plat}`, rise = seat.tall ? Math.round((1 - this.spot) * 40) : 0; const x = Math.round(a.x), y = Math.round(a.y), top = topOf(seat) - seat.y + y;
    const hp = a.hop < 1 ? a.hop : 1, op = 1 - going, bw = L.box.hw * 2;
    sh = this.shadow(sh, x + 5, y + 5, bw * 1.26, bw * 0.86, 0.55 * op, 0.45);
    const sc = a.scorch; this.cmd(this.art.anims.has(plat) ? plat : `platform/${a.plat}`, x, y + seat.sink + sink + rise, y, { op, amb: 1.05 - 0.6 * sc, flip: a.plat % 2 === 1, key: y - 1, bio: 0.35, tint: sc > 0.02 ? [1 + 0.3 * sc, 1 - 0.25 * sc, 1 - 0.35 * sc] : WHITE }); if (sc > 0.35 && !this.freeze && this.rnd() < 0.05) this.bit('bit/ember', x + this.R(-20, 20), y, y - top, { vz: this.R(8, 24), max: 0.9 });
    const lift = hp < 1 ? Math.round(Math.sin(Math.min(1, hp * 1.1) * Math.PI) * 26 + (1 - ease(hp)) * 14) : 0, bob = this.mood(a) === 'idle' && !s.reducedMotion ? Math.round(Math.sin(t * 1.7 + a.ph) * 0.8) : 0, sway = a.flinch > 0 && a.p.alive ? Math.round(Math.sin(t * 46) * a.flinch * 1.4) : 0, feet = top + 6 + rise + sink - lift - bob;
    const name = `${a.p.avatar}/${a.anim || 'idle'}`, dim = a.dead; this.cmd(`${a.p.avatar}/idle`, 0, 0, 0) ? this.nc-- : 0;
    // a small shade pooled under the feet, drawn as a flat dithered decal
    this.cmd('bit/blob', x + 1, top + 7 + rise + sink, y, { key: y - 0.5, op: lift > 9 ? 0 : op, mode: 1, amb: 0.8, bio: 0, w: 40 - lift * 2, h: 10 - (lift >> 1) });
    if (this.art.anims.has(`${a.p.avatar}/idle`)) this.cmd(name, x + sway, feet, y + 2, { flip: a.flip, op: op * (hp < 1 ? clamp(hp * 4, 0, 1) : 1), desat: Math.max(a.off * 0.85, dim * 0.82), tint: dim > 0.02 ? [1 - 0.52 * dim, 1 - 0.34 * dim, 1 - 0.16 * dim] : a.off > 0.02 ? [1 - 0.3 * a.off, 1 - 0.28 * a.off, 1 - 0.2 * a.off] : WHITE, amb: 1, bio: -0.15, emis: 1 - dim * 0.8 }, t - a.t0, a.anim === 'hurt');
    else this.stand(a, x + sway, feet, op);
    return sh;
  }
  private drawWick(sh: number) {
    const w = this.wick, t = this.time, L = this.L!, lv = Math.round(this.heat);
    if (!w.seen) { // white-hot for a blink, then the fireball opens slowly
      const a = this.art.anims.get('wick/burst'), e = t - w.t0, f = e < 0.04 ? 2 : e < 0.09 ? 3 : 4 + (e - 0.09) * 10.5; if (a && this.boomAt && f < a.frames.length) { const c = this.cmd('wick/burst', w.x, w.y - w.z - Math.max(0, e) * 16, w.y + 6, { key: w.y + 6, mode: 3 }, (f + 0.01) / a.fps, true); void c; } return sh; }
    const fly = this.pose(), want = w.anim;
    const hov = fly ? 0 : Math.round(Math.sin(t * (1.6 + lv * 0.9)) * 2.4), j = lv === 3 && !fly && !this.state!.reducedMotion ? Math.round((this.rnd() - 0.5) * 2.4) : 0, y = w.y - w.z + hov, x = w.x + j;
    sh = this.shadow(sh, w.x, w.y + 4, 40 - Math.min(16, w.z * 0.12), 20 - Math.min(9, w.z * 0.06), 0.42, 0.2);
    const a = this.art.anims.get(want), sq = w.wait > 0 && w.hop && w.rise >= 1 ? -0.16 : w.squash > 0 ? -0.2 * w.squash * Math.cos(w.squash * 9) : fly ? 0.16 * Math.sin(w.t * Math.PI) : 0, rs = mix(0.35, 1, ease(w.rise));
    if (a) { const f = a.frames[0]; this.cmd(want, x, y, w.y + 6, { flip: fly ? w.tx < w.fx : w.flip, w: Math.round(f[2] * (1 + (fly ? sq : -sq)) * rs), h: Math.round(f[3] * (1 + (fly ? -sq : sq)) * rs), key: w.y + 6, amb: 1, bio: -0.1 }, t - w.t0); }
    else { this.cmd('rock/3', x, y + 8, w.y + 6, { w: Math.round(40 * (1 - sq) * rs), h: Math.round(34 * (1 + sq) * rs), tint: [1.5, 0.7, 0.6] }); this.cmd('bit/ember', x, y - 18, w.y + 7, { mode: 3, key: w.y + 7 }); this.cmd('bit/ember', x - 7, y - 2, w.y + 7, { mode: 3, key: w.y + 7 }); this.cmd('bit/ember', x + 7, y - 2, w.y + 7, { mode: 3, key: w.y + 7 }); }
    void L; return sh;
  }
  private far() {
    const L = this.L!, W = L.W, h = L.hor, t = this.time, k = -4e4, cx = W / 2; const drift = Math.round(Math.sin(t * 0.05) * 3);
    this.cmd('far/ridge0', cx + drift, h - 6, h, { mode: 2, key: k, amb: -0.95 });
    const wh = this.whale; if (wh.t > 0) { const x = wh.dir > 0 ? -110 + wh.t * 11 : W + 110 - wh.t * 11; this.cmd('far/whale', x, h * 0.42 + Math.sin(t * 0.3) * 4, h, { mode: 2, key: k + 1, flip: wh.dir < 0, amb: -0.4 }); }
    this.cmd('far/ridge1', cx - drift + 7, h + 1, h, { mode: 2, key: k + 2, amb: -0.8 }); this.cmd('far/wreck', cx + Math.min(W * 0.3, 210) - 6, h + 5, h, { mode: 2, key: k + 3, amb: -0.6 });
    // two shoals turning together
    for (let g = 0; g < 2; g++) for (let i = 0; i < 17; i++) { const u = t * (0.1 + g * 0.03) + g * 2.4, a = i * 2.4, q = Math.sqrt(i) * (5.2 + Math.sin(t * 0.7 + g) * 1.2), X = cx + Math.cos(u) * W * 0.36 + Math.cos(a) * q * 1.6, Y = h * (0.52 + g * 0.16) + Math.sin(u * 1.7) * h * 0.13 + Math.sin(a) * q * 0.6 + Math.sin(t * 2 + i) * 1.1; this.cmd('bit/fish', X, Y, h, { mode: 2, key: k + 4 + g, flip: Math.sin(u) > 0 }, (t * 1 + i * 0.17)); }
    this.cmd('far/ridge2', cx, h + 7, h, { mode: 2, key: k + 7, amb: -0.62 });
    const ry = this.ray; if (ry.t > 0) { const p = ry.t / 30, x = ry.dir > 0 ? mix(-40, W + 40, p) : mix(W + 40, -40, p), fl = Math.sin(t * 2.1); this.cmd('far/ray', x, h + 26 + ry.y * 30 + Math.sin(t * 0.6) * 6, 0, { mode: 2, key: k + 9, w: Math.round(50 + fl * 6), flip: ry.dir < 0, op: 0.9 }); }
  }
  draw() {
    const s = this.state, L = this.L, g = this.gpu; if (!s || !L) return; const t = this.time, w = this.wick, u = g.world.uniforms as Record<string, Float32Array>, calm = s.reducedMotion; this.nc = 0; let sh = 0;
    this.far();
    this.cmd('decal/vent', L.cx, L.cy - 8, L.cy, { mode: 1, key: -3e4, emis: 0.5 + 0.2 * Math.sin(t * 1.1) + (w.rise < 1 ? 0.6 : 0), op: s.mode === 'results' ? 0 : 1 });
    for (const p of this.props) { const a = this.art.anims.get(p.name); if (!a) continue; const f = a.frames[0]; if (p.x + f[2] < -8 || p.x - f[2] > L.W + 8) continue; if (p.key === undefined && p.name[0] !== 'k') sh = this.shadow(sh, p.x + 4, p.y + 3, f[2] * 1.05, Math.min(64, f[2] * 0.5), 0.5 * p.op, 0.4); this.cmd(p.name, p.x, p.y, p.y, { flip: p.flip, sway: calm ? 0 : p.sway, ph: p.ph, sp: 0.9, amb: p.amb, bio: p.bio, op: p.op, key: p.key ?? p.y }, a.frames.length > 1 && !calm ? t + p.ph : 0); }
    for (const a of this.leaving) sh = this.drawActor(a, sh, a.gone); for (const a of this.actors.values()) sh = this.drawActor(a, sh, 0);
    sh = this.drawWick(sh);
    for (const b of this.bits) { const k = b.life / b.max; this.cmd(b.kind, b.x, b.y - b.z, b.y, { mode: b.glow ? 3 : b.kind === 'bit/snow' || b.kind === 'bit/bubble' ? 2 : 0, key: b.kind === 'bit/snow' ? 2e4 : b.y + 4, op: Math.min(1, k * 2.4), amb: 1 }, 0); const c = this.pool[this.nc - 1]; if (c) { c.f = c.a.frames[Math.min(b.f, c.a.frames.length - 1)]; c.w = c.f[2]; c.h = c.f[3]; c.x = Math.round(b.x - c.w / 2); c.y = Math.round(b.y - b.z - c.h / 2); } }
    const win = L.seats.find((q) => q.tall); if (win && this.spot > 0.1) for (let i = 0; i < 26; i++) { const a = t * 0.9 + (i / 26) * 6.283 + Math.sin(i * 7) * 0.2, R = 66 + Math.sin(i * 3.1) * 12, z = 84 + Math.sin(t * 0.8 + i) * 8 + (i % 5) * 7; this.cmd('bit/fish', win.x + Math.cos(a) * R, win.y + Math.sin(a) * R * 0.42 - z, win.y + Math.sin(a) * 20, { mode: 0, amb: 1.6, flip: Math.sin(a) > 0, op: this.spot }, i * 0.13); }
    const list = this.pool.slice(0, this.nc).sort((a, b) => a.key - b.key), d = g.data, shx = calm ? 0 : Math.round(Math.sin(t * 71) * this.shake * this.shake * 3.4), shy = calm ? 0 : Math.round(Math.cos(t * 57) * this.shake * this.shake * 2.6) + Math.round(this.pan);
    let o = 0; for (const c of list) { d[o] = c.x + shx; d[o + 1] = c.y + (c.key < -2.9e4 ? 0 : shy); d[o + 2] = c.w; d[o + 3] = c.h; d[o + 4] = c.f[0]; d[o + 5] = c.f[1]; d[o + 6] = c.f[2]; d[o + 7] = c.f[3]; d[o + 8] = c.a.tex; d[o + 9] = c.base + shy; d[o + 10] = c.mode; d[o + 11] = c.flip ? 1 : 0; d[o + 12] = c.tint[0]; d[o + 13] = c.tint[1]; d[o + 14] = c.tint[2]; d[o + 15] = c.op; d[o + 16] = c.desat; d[o + 17] = c.emis; d[o + 18] = c.flash; d[o + 19] = c.amb; d[o + 20] = c.sway; d[o + 21] = c.ph; d[o + 22] = c.sp; d[o + 23] = c.bio; o += FLOATS; }
    // light
    const hs = this.heatS, fl = calm ? 1 : 0.9 + 0.1 * Math.sin(t * (7 + hs * 6)) * Math.sin(t * 13.7) + (hs > 2.5 ? 0.14 * Math.sin(t * 24) : 0), dim = 1 - 0.55 * ease(Math.min(1, this.dim * 1.2)), on = w.seen ? 1 : 0, bright = on * fl * mix(0.35, 1, w.rise);
    u.uRes.set([L.W, L.H, L.hor + shy, t]); u.uAmb.set([dim * (1 - hs * 0.06) * (1 - this.spot * 0.3), (this.quality ? 0.62 : 0.4) * dim, this.flash * this.flash, 0]);
    const lz = Math.min(w.z, 44), ly = w.y - (w.z - lz); // same place on screen, read as nearer the floor, so the pool of light sits right under it
    u.uLP.set([w.x, ly - lz, ly + lz, 122 + hs * 32, this.glow.x, this.glow.y - this.glow.z, this.glow.y + this.glow.z, 190 + this.glow.a * 40]); u.uLC.set([1, 0.47 - hs * 0.05, 0.15 - hs * 0.02, bright * (0.62 + hs * 0.27), ...this.glow.c, this.glow.a]);
    const vs = [...this.vents].slice(0, 2); for (let i = 0; i < 2; i++) { const v = vs[i], q = 8 + i * 4; if (v) { u.uLP.set([v.x, v.y - v.h * 0.6, v.y + v.h * 0.6, 95], q); u.uLC.set([1, 0.42, 0.18, 0.42 * (0.85 + 0.15 * Math.sin(t * 3.1 + i * 2) * Math.sin(t * 7.3))], q); } else u.uLC.fill(0, q, q + 4); }
    u.uRing.set([L.cx, L.cy, Math.max(40, L.rx), Math.max(40, L.ry)]); u.uWave.set([this.wave.x, this.wave.y, this.wave.r, this.wave.a]); u.uWaveC.set([...this.wave.c, 0]); if (win) u.uSpot.set([win.x, win.y, 74, this.spot]); else u.uSpot.fill(0);
    const pl = (g.floor.uniforms as Record<string, Float32Array>).uPl, p2 = (g.floor.uniforms as Record<string, Float32Array>).uPl2; pl.fill(0); p2.fill(0); let i = 0; for (const a of this.actors.values()) { if (i > 11) break; pl.set([a.x, a.y + shy, L.box.hw * (a.seat.big ? 0.9 : 0.88), 0], i * 4); p2.set([a.seat.tall ? 74 : a.seat.big ? 26 : 18, 0, 0, 0], i * 4); i++; }
    const f = g.fin.uniforms as Record<string, Float32Array>, q = this.quality, [ow, oh] = g.oldSize; f.uRes.set([L.W, L.H, L.hor, t]); f.uOut.set([g.k, q ? (g.k > 2 ? 0.075 : 0.05) : 0, q === 2 ? 0.95 : 0, calm ? 0 : this.chroma * this.chroma * 2.4]);
    f.uCalm.set([L.cx, L.cy, Math.max(40, L.rx + 20), Math.max(40, L.ry + 20)]); f.uShock.set([this.shock.x, this.shock.y, this.shock.r, this.shock.a]); f.uPost.set([1 * dim, this.dissolve, 0.05, 0.62]); f.uOldS.set([ow / L.W, oh / L.H, ow, oh]); f.uSpot.set([win?.x ?? 0, win ? win.y + shy : 0, 52, win ? this.spot : 0]);
    g.render(this.nc, sh, q === 2);
  }
}
