import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AVATARS, REACTIONS, type Fx, type PlayerView, type RoomState } from '../../shared/protocol';
import { onFx, onReact } from './net';
import type { CreatureMood, SeatLayout, Stage, StageState } from './stage/contract';
import { Pix } from './stage/sprite';
import { Hearts, Icon, measureEdges, onEdges, reducedMotion, tierColor, useProfile, useStore } from './ui';

const engine = import.meta.glob<{ createStage: import('./stage/contract').CreateStage }>('./stage/index.ts');
type Mark = { id: number; player: string; text: string; color: string; icon?: string };

/** Tapping a creature in the lobby selects that player in the list. */
let picked: ((id: string) => void) | null = null;
export const onPickPlayer = (f: typeof picked) => { picked = f; return () => { if (picked === f) picked = null; }; };

/** Seats without a renderer: an even ring, the first seat nearest the viewer. */
function ring(n: number, w: number, h: number, safe: StageState['safe']): SeatLayout[] {
  const W = w - safe.left - safe.right, H = h - safe.top - safe.bottom, s = Math.max(36, Math.min(96, W / 4.2, H / 3.1)), cx = safe.left + W / 2, cy = safe.top + H / 2 + s * 0.3, rx = Math.max(0, Math.min(W / 2 - s * 0.6, H)), ry = Math.max(0, H / 2 - s * 0.75);
  return Array.from({ length: n }, (_, i) => { const a = Math.PI / 2 + (i / n) * Math.PI * 2; return { id: '', x: cx + (n === 1 ? 0 : rx * Math.cos(a)), y: cy + (n === 1 ? 0 : ry * Math.sin(a)), w: s, h: s, scale: s / 72 }; });
}

/** The living world. Mounted once under every screen; the DOM layer above it carries names, hearts and floating marks. */
export function World() {
  const { room, typing, phaseEndsAt } = useStore(); void phaseEndsAt;
  const [me] = useProfile(), host = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), els = useRef(new Map<string, HTMLElement>()), seats = useRef<SeatLayout[]>([]);
  const [happy, setHappy] = useState<Record<string, number>>({}), [marks, setMarks] = useState<Mark[]>([]), [faces, setFaces] = useState<{ id: number; player: string; face: number }[]>([]), [plain, setPlain] = useState(false), [safe, setSafe] = useState({ top: 0, bottom: 0, left: 0, right: 0 }), [idleHolder, setIdleHolder] = useState(0), [tiny, setTiny] = useState(false), [vast, setVast] = useState(0), [flat, setFlat] = useState(false);

  const mode: StageState['mode'] = !room ? 'home' : room.phase === 'lobby' ? 'lobby' : room.phase === 'results' ? 'results' : 'game';
  useEffect(() => { if (room || reducedMotion()) return; const t = setInterval(() => setIdleHolder((n) => n + 1), 4600); return () => clearInterval(t); }, [!room]);

  const state = useMemo<StageState>(() => {
    const still = reducedMotion();
    if (!room) {
      const at = AVATARS.indexOf(me.avatar), others = Array.from({ length: 5 }, (_, i) => AVATARS[(at + 2 + i * 2) % AVATARS.length]), list = [me.avatar, ...others], hold = idleHolder % 6;
      return { mode, players: list.map((avatar, i) => ({ id: i ? `d${i}` : 'me', avatar, mood: i === hold ? 'scared' : i === (hold + 5) % 6 && idleHolder ? 'happy' : 'idle', me: !i, alive: true, connected: true })), holder: hold ? `d${hold}` : 'me', heat: (idleHolder % 3 === 2 ? 1 : 0), safe, reducedMotion: still };
    }
    const boom = room.phase === 'boom' ? room.boom?.player : null, playing = room.phase === 'play', winner = room.results?.winner ?? null;
    const mood = (p: PlayerView): CreatureMood => {
      if (mode === 'results') return p.id === winner ? 'win' : p.ready ? 'happy' : 'idle';
      if (mode === 'game' && p.id === boom) return 'hurt';
      if (mode === 'game' && !p.alive) return 'out';
      if (happy[p.id]) return 'happy';
      if (boom) return 'scared';
      if (playing && p.id === room.holder) return typing[p.id] && room.heat < 3 ? 'typing' : room.heat ? 'scared' : 'idle';
      return 'idle';
    };
    return { mode, players: room.players.filter((p) => !p.spectator).map((p) => ({ id: p.id, avatar: p.avatar, mood: mood(p), me: p.id === room.you, alive: mode === 'game' ? p.alive : true, connected: p.connected })), holder: playing || room.phase === 'intro' ? room.holder : null, heat: playing ? room.heat : 0, winner, safe, reducedMotion: still };
  }, [room, typing, happy, me.avatar, safe, idleHolder, mode]);
  const latest = useRef(state); latest.current = state;

  const place = () => {
    const H = host.current; if (!H) return; const w = H.clientWidth, h = H.clientHeight;
    for (const s of seats.current) {
      const el = els.current.get(s.id); if (!el) continue;
      const half = el.offsetWidth / 2, x = Math.round(Math.max(half + 2, Math.min(w - half - 2, s.x))), y = Math.round(Math.min(h - latest.current.safe.bottom - el.offsetHeight + 24, s.y + 14));
      el.style.transform = `translate(${x}px, ${y}px)`; el.style.setProperty('--lift', `${Math.round(s.h)}px`); el.style.visibility = latest.current.mode === 'results' && s.y > h - latest.current.safe.bottom - 4 ? 'hidden' : 'visible'; // behind the ranking sheet
    }
  };
  const fallback = () => { if (!host.current || stage.current) return; const list = latest.current.players; seats.current = ring(list.length, host.current.clientWidth, host.current.clientHeight, latest.current.safe).map((s, i) => ({ ...s, id: list[i].id })); place(); };

  useEffect(() => {
    const H = host.current!; let off = false; const measure = () => setSafe((o) => { const n = measureEdges(H); setFlat(H.clientHeight - n.top - n.bottom < 260); setVast(H.clientHeight < 760 ? 0 : H.clientWidth - n.left - n.right > 1500 ? 10 : H.clientWidth - n.left - n.right > 1050 ? 8 : 0); setTiny(H.clientWidth < 560 || H.clientHeight - n.top - n.bottom < 360); return (Object.keys(n) as (keyof typeof n)[]).every((k) => Math.abs(n[k] - o[k]) < 1) ? o : n; });
    let queued = 0; const later = () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(() => { measure(); fallback(); }); };
    const stopEdges = onEdges(later), ro = new ResizeObserver(later); ro.observe(H); later();
    const canvas = H.querySelector<HTMLDivElement>('.world-canvas')!, load = engine['./stage/index.ts'];
    // the site forbids compiling code at run time (CSP); this Pixi add-on replaces the parts that would
    void (load ? import('pixi.js/unsafe-eval').then(load).then((m) => m.createStage(canvas)) : Promise.reject(new Error('no stage'))).then((s) => {
      if (off) { s.destroy(); return; }
      stage.current = s; s.onLayout((list) => { seats.current = list; place(); }); s.set(latest.current); setPlain(false);
    }).catch(() => { if (!off) { setPlain(true); fallback(); } });
    return () => { off = true; stopEdges(); ro.disconnect(); stage.current?.destroy(); stage.current = null; };
  }, []);
  useLayoutEffect(() => { if (stage.current) stage.current.set(state); else fallback(); }, [state]);
  useLayoutEffect(place);

  useEffect(() => {
    let queue: Fx[] = [], timer: ReturnType<typeof setTimeout> | undefined; // the state goes first, then what happened
    const mark = (player: string, text: string, color: string, icon?: string) => { const m = { id: Math.random(), player, text, color, icon }; setMarks((a) => [...a.slice(-10), m]); setTimeout(() => setMarks((a) => a.filter((x) => x !== m)), 1500); };
    const cheer = (id: string, ms: number) => { const k = Math.random(); setHappy((h) => ({ ...h, [id]: k })); setTimeout(() => setHappy((h) => { if (h[id] !== k) return h; const n = { ...h }; delete n[id]; return n; }), ms); };
    const a = onFx((f, s) => {
      queue.push(f); timer ??= setTimeout(() => { timer = undefined; const q = queue; queue = []; stage.current?.fx(q); });
      if (f.t === 'pass') { cheer(f.from, 1300); if (f.points) mark(f.from, `+${f.points}`, tierColor(f.tier)); }
      else if (f.t === 'heart') { cheer(f.player, 1600); mark(f.player, 'قلب جديد', '#ffd766', 'heart'); }
      else if (f.t === 'wrong' && f.player !== s.you) mark(f.player, f.text ?? '', '#ff9d8c', 'cross');
      else if (f.t === 'join') cheer(f.player, 1300);
    });
    const b = onReact(({ player, emoji }) => { const face = (REACTIONS as readonly string[]).indexOf(emoji); if (face < 0) return; const r = { id: Math.random(), player, face }; setFaces((l) => [...l.slice(-8), r]); setTimeout(() => setFaces((l) => l.filter((x) => x !== r)), 2300); });
    return () => { a(); b(); clearTimeout(timer); };
  }, []);

  const tag = (id: string) => (el: HTMLElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id); };
  const crowd = state.players.length > 6, big = state.players.length <= vast, quiet = mode === 'results' && tiny; // on a phone the ranking below already names everyone
  return (
    <div className={`world m-${mode}${tiny ? ' tiny' : ''}${crowd ? ' crowd' : ''}${big ? ' big' : ''}${flat ? ' flat' : ''}`} ref={host}>
      <div className="world-canvas" aria-hidden="true" />
      <div className="tags">
        {!room && me.name.trim() && <div className="tag" ref={tag('me')}><div className="plate me"><bdi className="nm">{me.name}</bdi></div></div>}
        {plain && !room && state.players.map((p) => <div key={p.id} className="tag" ref={p.id === 'me' && me.name.trim() ? undefined : tag(p.id)}><Pix className="body" anim={`${p.avatar}/${p.mood}`} scale={1} /></div>)}
        {room && room.players.filter((p) => !p.spectator && (!quiet || p.id === state.winner || p.id === room.you)).map((p) => {
          const holding = p.id === room.holder && (room.phase === 'play' || room.phase === 'intro'), heard = typing[p.id];
          return (
            <div key={p.id} className="tag" ref={tag(p.id)} style={{ zIndex: holding ? 3 : p.id === room.you ? 2 : 1 }}>
              {plain && <Pix className="body" anim={`${p.avatar}/${state.players.find((x) => x.id === p.id)?.mood}`} scale={tiny ? 0.75 : 1} />}
              <div data-testid={`player-${p.id}`} data-hearts={p.hearts} data-alive={p.alive} onClick={() => picked?.(p.id)} className={`plate${p.id === room.you ? ' me' : ''}${holding ? ' hot' : ''}${p.connected ? '' : ' away'}${mode === 'game' && !p.alive ? ' dead' : ''}`}>
                <span className="nm">{p.id === room.hostId && mode === 'lobby' && <Icon name="crown" />}{!p.connected && !p.left && <span title="انقطع اتصاله"><Icon name="wifi" /></span>}<bdi>{p.name}</bdi></span>
                {mode === 'game' && (p.alive ? <Hearts hearts={p.hearts} progress={p.progress} small={tiny || big} size={big ? 3 : 1} compact={(crowd && tiny) || flat} showNext={room.settings.rarity !== 'off' && !flat} /> : <span className="gone-tag">{p.left ? 'غادر' : 'خرج'}</span>)}
              </div>
              {holding && p.id !== room.you && heard && <span className="bubble"><bdi>{heard}</bdi></span>}
              {marks.filter((m) => m.player === p.id).map((m) => <span key={m.id} className="mark" style={{ color: m.color }}>{m.icon && <Icon name={m.icon} />}<bdi>{m.text}</bdi></span>)}
              {faces.filter((r) => r.player === p.id).map((r) => <span key={r.id} className="face"><Pix anim={`react/${r.face}`} scale={tiny ? 1.5 : 2} /></span>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
export type { RoomState };
