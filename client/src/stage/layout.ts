import type { StageState } from './contract';

/** Everything below is in art pixels unless a name ends in Css. One art pixel is `k` device pixels, `P` CSS pixels. */
export interface Seat { id: string; x: number; y: number; big: boolean; tall: boolean; sink: number }
export interface Layout { k: number; P: number; W: number; H: number; hor: number; seats: Seat[]; cx: number; cy: number; rx: number; ry: number; box: Box; label: number }
export interface Box { hw: number; up: number; down: number }

/** Platform metrics: x,y of a seat is the centre of its column on the sea floor. */
export const BIG: Box = { hw: 47, up: 78, down: 32 }, SMALL: Box = { hw: 37, up: 68, down: 24 };
export const topOf = (s: Seat) => s.y - (s.tall ? 52 : s.big ? 18 : 13) + s.sink;
export const baseOf = (s: Seat) => s.y + (s.big ? BIG.down : SMALL.down);
const LABEL = 27;

function spread(n: number, rx: number, ry: number, e: number) {
  const N = 240, pts: [number, number][] = [], len = [0];
  const at = (i: number): [number, number] => { const a = Math.PI / 2 + (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [rx * Math.sign(c) * Math.abs(c) ** (2 / e), ry * Math.sign(s) * Math.abs(s) ** (2 / e)]; };
  for (let i = 0; i <= N; i++) { pts.push(at(i)); if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  const out: [number, number][] = [];
  for (let k = 0, i = 0; k < n; k++) { const goal = (k / n) * len[N]; while (len[i] < goal) i++; const a = pts[Math.max(0, i - 1)], b = pts[i], u = i ? (goal - len[i - 1]) / (len[i] - len[i - 1] || 1) : 0; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  return out;
}
/** summed overlap of seat boxes (creature + platform + name plate below) */
function clash(p: [number, number][], b: Box, label: number, ups?: number[]) {
  let sum = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    const ox = b.hw * 1.94 - Math.abs(p[i][0] - p[j][0]); if (ox <= 0) continue;
    const [a, c] = p[i][1] < p[j][1] ? [i, j] : [j, i], gap = p[c][1] - (ups?.[c] ?? b.up) + 5 - (p[a][1] + b.down + label), oy = -gap;
    if (oy > 0) sum += ox * oy;
  }
  return sum;
}

export function computeLayout(state: Pick<StageState, 'mode' | 'players' | 'safe' | 'winner'>, w: number, h: number, dpr: number): Layout {
  const n = Math.max(1, state.players.length), s = state.safe, results = state.mode === 'results' && !!state.winner;
  const top = Math.sqrt(Math.min(w, h)) / 10 + 0.06, floor = Math.max(w / 960, h / 900, 0.86), ks: number[] = [];
  for (let k = Math.max(1, Math.floor(top * dpr + 0.01)); k >= 1 && k / dpr >= floor * 0.99; k--) ks.push(k);
  if (!ks.length) ks.push(Math.max(1, Math.ceil(floor * dpr)));
  let best: { cost: number; k: number; b: Box; big: boolean; p: [number, number][]; sink: number; rx: number; ry: number; cx: number; cy: number } | null = null;
  search: for (const k of ks) for (const [b, big, sink] of [[BIG, true, 0], [SMALL, false, 0], [SMALL, false, 7]] as [Box, boolean, number][]) {
    if (big && n > 7 && w < 700) continue;
    const P = k / dpr, label = LABEL / P, bx = { ...b, up: b.up - sink };
    const x0 = s.left / P + b.hw + 1, x1 = (w - s.right) / P - b.hw - 1, y0 = s.top / P + bx.up, y1 = (h - s.bottom) / P - b.down - label;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, RX = Math.max(0, (x1 - x0) / 2), RY = Math.max(0, (y1 - y0) / 2), short = Math.max(0, x0 - x1) * 40 + Math.max(0, y0 - y1) * 40;
    if (results) {
      const up = b.up + 38, wi = Math.max(0, state.players.findIndex((p) => p.id === state.winner)), m = n - 1;
      for (const per of [m, Math.ceil(m / 2), Math.ceil(m / 3), Math.ceil(m / 4)].filter((v, i, a) => v > 0 && a.indexOf(v) === i).concat(m ? [] : [0])) for (const beside of m > 0 && Math.ceil(m / per) === 1 ? [true, false] : [false]) {
        const flank = beside, rowH = b.up + b.down + label, pts: [number, number][] = [];
        const wy = flank || !m ? cy + (m ? -4 : 20) : y0 + 38, rest: [number, number][] = [];
        if (flank) for (let i = 0; i < m; i++) { const side = i % 2 ? 1 : -1, r = Math.floor(i / 2) + 1; rest.push([cx + side * r * b.hw * 2.12, wy + 6 + r * r * 2.2]); }
        else for (let i = 0; i < m; i++) { const r = Math.floor(i / per), c = Math.min(per, m - r * per); rest.push([cx + ((i % per) - (c - 1) / 2) * b.hw * 2.04, wy + (r + 1) * rowH]); }
        rest.splice(wi, 0, [cx, wy]); pts.push(...rest);
        let cost = short + clash(pts, bx, label, pts.map((_, i) => (i === wi ? up : bx.up))) + (sink ? 1 : 0);
        for (const [x, y] of pts) cost += (Math.max(0, x0 - x) + Math.max(0, x - x1) + Math.max(0, y - y1)) * 30;
        if (wy - up < s.top / P - 4) cost += (s.top / P - 4 - wy + up) * 20;
        if (!best || cost < best.cost - 0.5) best = { cost, k, b, big, p: pts, sink, rx: RX, ry: RY, cx, cy };
        if (best.cost < 2) break search;
      }
      continue;
    }
    const me = Math.max(0, state.players.findIndex((p) => p.me)), wantY = Math.min(RY, (b.up + b.down + label) * (0.6 + 0.13 * n)), wantX = Math.min(RX, b.hw * (2.1 + 0.5 * n), n < 3 ? RX : wantY * 2.9);
    for (const e of [2, 2.5, 3.2, 5, 9]) for (const [rx, ry] of [[wantX, wantY], [RX, wantY], [RX, RY]]) {
      const yOff = (RY - ry) * 0.25, q: [number, number][] = n === 1 ? [[0, 0]]
        : n === 2 && RX > RY * 1.15 ? [[-Math.min(RX, b.hw * 3), Math.min(RY, b.up * 0.42)], [Math.min(RX, b.hw * 3), -Math.min(RY, b.up * 0.42)]] // a duel across the ring, room between for the throw
        : n === 3 ? [[0, ry], [-Math.min(RX, b.hw * 3.1), -ry * 0.55], [Math.min(RX, b.hw * 3.1), -ry * 0.55]] : spread(n, rx, ry, e), p = state.players.length ? state.players.map((_, i) => { const v = q[(i - me + n) % n]; return [cx + v[0], cy + yOff + v[1]] as [number, number]; }) : [];
      const cost = short + clash(p, bx, label) + (sink ? 1 : 0);
      const felt = cost + (cost < 2 ? 0 : (ks[0] - k) / dpr * 420); // a slight overlap beats tiny creatures
      if (!best || felt < best.cost - 0.5) best = { cost: felt, k, b, big, p, sink, rx, ry, cx, cy: cy + yOff };
      if (cost < 2) break search;
    }
  }
  const v = best!, P = v.k / dpr, W = Math.ceil(w / P), H = Math.ceil(h / P), first = Math.min(...v.p.map((q) => q[1]), v.cy);
  const hor = Math.round(Math.max(12, Math.min(H * 0.23, first - 34)));
  return { k: v.k, P, W, H, hor, cx: Math.round(v.cx), cy: Math.round(v.cy), rx: v.rx, ry: v.ry, box: v.b, label: LABEL / P,
    seats: state.players.map((p, i) => ({ id: p.id, x: Math.round(v.p[i][0]), y: Math.round(v.p[i][1]), big: v.big || (results && p.id === state.winner), tall: results && p.id === state.winner, sink: v.sink })) };
}

/** Sea floor perspective, shared with art/world/floor.c and the shaders. */
const TAU = 70, A = 0.8, B = 0.75, K = 0.707;
const F = (e: number) => Math.log(e) - (A / (A - B)) * Math.log(1 - A * e) + (B / (A - B)) * Math.log(1 - B * e);
export const floorY = (v: number) => (-TAU / K) * (F(Math.exp(-v / TAU)) - F(1));
