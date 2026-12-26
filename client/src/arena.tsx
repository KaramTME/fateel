import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlayerView, RoomState } from '../../shared/protocol';
import { Character, type Mood } from './characters';
import { Bomb, Rug } from './bomb';
import { Hearts, Icon, reducedMotion } from './ui';
import { onReact } from './net';

export interface Spot { x: number; y: number }
/** n seats spaced evenly along an ellipse, the first at the bottom, then clockwise. */
function seatSpots(n: number, w: number, h: number, sw: number, sh: number, shift = 0): Spot[] {
  const cx = w / 2, cy = h / 2, rx = Math.max(10, Math.min(w / 2 - sw / 2 - (w < 500 ? 11 : 2), h * 0.95)), ry = Math.max(10, h / 2 - sh / 2 - 1);
  const N = 360, len = [0]; let px = cx, py = cy + ry;
  const at = (i: number) => { const a = Math.PI / 2 + (i / N) * Math.PI * 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; };
  for (let i = 1; i <= N; i++) { const [x, y] = at(i); len[i] = len[i - 1] + Math.hypot(x - px, y - py); px = x; py = y; }
  const out: Spot[] = [];
  for (let k = 0, i = 0; k < n; k++) { const goal = ((k + shift) / n) * len[N]; while (len[i] < goal) i++; const [x, y] = at(i); out.push({ x, y }); }
  return out;
}

interface Props { room: RoomState; players: PlayerView[]; moods: Record<string, Mood>; heat: 0 | 1 | 2 | 3; holder: string | null; children?: ReactNode; boomAt?: string | null; floats?: { id: number; player: string; text: string; color: string }[]; burst?: ReactNode; lobby?: boolean }

export function Arena({ room, players, moods, heat, holder, children, boomAt, floats = [], burst, lobby }: Props) {
  const box = useRef<HTMLDivElement>(null), bomb = useRef<HTMLDivElement>(null);
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!; const fit = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  const n = Math.max(players.length, 1);
  // on tall phones the rug stays close to round instead of stretching into a tunnel
  const H = Math.min(h, w * 1.3), top = (h - H) / 2, tight = H < 330;
  const loop = 2 * Math.PI * Math.sqrt(((w / 2 - 40) ** 2 + (H / 2 - 44) ** 2) / 2);
  const char = Math.round(Math.max(34, Math.min(w > 700 ? 128 : 96, (loop / n) * 0.66, H * (n > 6 ? 0.235 : 0.27), w * 0.24)));
  const label = char < 46 ? 11 : char < 80 ? 13 : 16, heart = char < 46 ? 9 : char < 80 ? 11 : 15;
  const sw = Math.max(char + 6, 58), sh = char + label * 1.45 + (lobby ? 0 : heart + 3);
  const start = Math.max(0, players.findIndex((p) => p.id === room.you));
  const spots = useMemo(() => { const s = seatSpots(n, w, H, sw, sh, tight && n % 2 === 0 && n <= 6 ? 0.5 : 0).map((p) => ({ x: p.x, y: p.y + top })); return Object.fromEntries(players.map((p, i) => [p.id, s[(i - start + players.length) % players.length]])); }, [players.map((p) => p.id).join(), w, H, top, sw, sh, start, tight]);
  const bombSize = Math.round(Math.max(36, Math.min(char * (tight ? 0.92 : 1), 118)));
  const cx = w / 2, cy = h / 2;
  // beside the holder, on the side facing the middle, clear of their face and name
  const [bombSpot, nudge] = useMemo<[Spot | null, Spot]>(() => {
    const s = holder ? spots[holder] : null; if (!s) return [null, { x: 0, y: 0 }];
    const dx = cx - s.x, dy = cy - s.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (tight && n <= 6 && Math.abs(uy) > 0.35) { // little height: hold it out to the side, away from the text
      const side = ux > 0.2 ? -1 : ux < -0.2 ? 1 : -1;
      return [{ x: Math.max(bombSize / 2, Math.min(w - bombSize / 2, s.x + side * (sw / 2 + bombSize * 0.3))), y: s.y - sh * 0.1 }, { x: 0, y: 0 }];
    }
    const k = Math.min(d * 0.86, Math.hypot(ux * (sw / 2 + bombSize * 0.06), uy * (sh / 2 + bombSize * (tight ? 0.2 : 0.32))));
    return [{ x: s.x + ux * k, y: s.y + uy * k + Math.abs(ux) * char * 0.14 }, { x: ux * bombSize * 0.44, y: uy * bombSize * (tight ? 0.4 : 0.1) }];
  }, [holder, spots, cx, cy, sw, sh, bombSize, tight, n, char, w]);
  const last = useRef<Spot | null>(null);
  useLayoutEffect(() => {
    const el = bomb.current; if (!el || !bombSpot) { last.current = bombSpot; return; }
    const to = `translate(${bombSpot.x}px, ${bombSpot.y}px)`, from = last.current; el.style.transform = to; last.current = bombSpot;
    if (!from || reducedMotion() || (Math.abs(from.x - bombSpot.x) < 4 && Math.abs(from.y - bombSpot.y) < 4)) return;
    const lift = Math.min(90, 24 + Math.hypot(from.x - bombSpot.x, from.y - bombSpot.y) * 0.32), spin = from.x > bombSpot.x ? -360 : 360;
    const steps = Array.from({ length: 13 }, (_, i) => { const t = i / 12, a = 4 * t * (1 - t); return { transform: `translate(${from.x + (bombSpot.x - from.x) * t}px, ${from.y + (bombSpot.y - from.y) * t - lift * a}px) rotate(${spin * t}deg) scale(${1 + 0.35 * a})` }; });
    const anim = el.animate([...steps, { transform: `${to} scale(1.12, .84)` }, { transform: to }], { duration: 520, easing: 'ease-in-out' });
    return () => anim.cancel();
  }, [holder, bombSpot?.x, bombSpot?.y]);

  const [reacts, setReacts] = useState<{ id: number; player: string; emoji: string }[]>([]);
  useEffect(() => onReact((r) => { const id = Math.random(); setReacts((a) => [...a.slice(-8), { ...r, id }]); setTimeout(() => setReacts((a) => a.filter((x) => x.id !== id)), 2200); }), []);
  const watch = bombSpot ?? { x: cx, y: cy };
  const rug = Math.min(w, H * 2.1);
  return (
    <div className={`arena${heat === 3 && holder ? ' panic' : ''}`} ref={box}>
      {w > 0 && <>
        <div className="rug-box" style={{ width: rug - sw * 0.7, height: H - sh * 0.62 }}><Rug /></div>
        <div className="center" style={{ maxWidth: Math.min((rug - sw * 0.7) * 0.52 - 2 * Math.abs(nudge.x), 420), fontSize: Math.max(13, Math.min(26, H * 0.058, w * 0.052)), marginLeft: nudge.x, marginTop: nudge.y }}>{children}</div>
        {players.map((p, i) => {
          const s = spots[p.id]; if (!s) return null;
          const dx = watch.x - s.x, dy = watch.y - s.y, d = Math.hypot(dx, dy) || 1, mood = moods[p.id] ?? 'idle';
          return (
            <div key={p.id} data-testid={`player-${p.id}`} data-hearts={p.hearts} data-alive={p.alive} className={`seat${p.id === holder ? ' holding' : ''}${p.id === room.you ? ' me' : ''}${p.connected ? '' : ' away'}${!p.alive && !lobby ? ' dead' : ''}`} style={{ width: sw, height: sh, transform: `translate(${s.x - sw / 2}px, ${s.y - sh / 2}px)`, zIndex: Math.round(s.y) }}>
              <Character id={p.avatar} mood={mood} size={char} look={[dx / d, dy / d]} delay={i * 0.77} />
              <span className="seat-name" style={{ fontSize: label }}>{p.id === room.hostId && lobby && <Icon name="crown" size={label} fill />}<bdi>{p.name}</bdi></span>
              {!lobby && (p.alive ? <Hearts hearts={p.hearts} progress={p.progress} size={heart} showNext={room.settings.rarity !== 'off'} /> : <span className="gone" style={{ fontSize: label - 1 }}>{p.left ? 'غادر' : 'خرج'}</span>)}
              {!p.connected && !p.left && <span className="wifi" title="انقطع اتصاله">…</span>}
              {reacts.filter((r) => r.player === p.id).map((r) => <span key={r.id} className="react">{r.emoji}</span>)}
              {floats.filter((f) => f.player === p.id).map((f) => <span key={f.id} className="float" style={{ color: f.color }}>{f.text}</span>)}
            </div>
          );
        })}
        {bombSpot && !boomAt && <div className="bomb-at" ref={bomb}><div style={{ width: bombSize, height: bombSize, margin: -bombSize / 2 }}><Bomb heat={heat} size={bombSize} /></div></div>}
        {boomAt && spots[boomAt] && <div className="burst-at" style={{ left: spots[boomAt].x, top: spots[boomAt].y, width: char * 2.6, height: char * 2.6 }}>{burst}</div>}
      </>}
    </div>
  );
}
