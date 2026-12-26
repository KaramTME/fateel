import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientToServer, ErrorCode, Fx, Profile, RoomState, ServerToClient } from '../../shared/protocol';
import { AVATARS, CODE_RE } from '../../shared/protocol';

type Sock = Socket<ServerToClient, ClientToServer>;
// Someone types the code with the Arabic keyboard still on: read it by key position.
const AR_KEYS: Record<string, string> = { 'ض': 'Q', 'ص': 'W', 'ق': 'R', 'ف': 'T', 'ح': 'P', 'س': 'S', 'ي': 'D', 'ب': 'F', 'ل': 'G', 'ا': 'H', 'ت': 'J', 'ن': 'K', 'م': 'L', 'ئ': 'Z', 'ء': 'X', 'ؤ': 'C', 'ر': 'V', 'ى': 'N', 'ة': 'M' };
export const cleanCode = (s: string) => [...s].map((c) => AR_KEYS[c] ?? c.toUpperCase()).filter((c) => /[A-Z]/.test(c)).join('').slice(0, 4);

export interface Store {
  /** booting: first connection + "do I still have a seat?" check */
  link: 'booting' | 'online' | 'offline';
  room: RoomState | null;
  /** when the current phase ends, on this device's clock */
  phaseEndsAt: number | null;
  typing: Record<string, string | null>;
  closed: 'kicked' | 'replaced' | 'closed' | null;
  notice: string | null;
  /** room code in the address bar that we have not joined */
  invite: string | null;
}
let store: Store = { link: 'booting', room: null, phaseEndsAt: null, typing: {}, closed: null, notice: null, invite: codeFromPath() };
const subs = new Set<() => void>();
const fxSubs = new Set<(fx: Fx, s: RoomState) => void>();
const reactSubs = new Set<(p: { player: string; emoji: string }) => void>();

export const getStore = () => store;
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const onFx = (f: (fx: Fx, s: RoomState) => void) => { fxSubs.add(f); return () => { fxSubs.delete(f); }; };
export const onReact = (f: (p: { player: string; emoji: string }) => void) => { reactSubs.add(f); return () => { reactSubs.delete(f); }; };
export function set(patch: Partial<Store>) { store = { ...store, ...patch }; subs.forEach((f) => f()); }
export function emitFx(fx: Fx, s: RoomState) { fxSubs.forEach((f) => f(fx, s)); }
export function emitReact(p: { player: string; emoji: string }) { reactSubs.forEach((f) => f(p)); }

function codeFromPath(): string | null {
  const m = location.pathname.match(/^\/(?:room|r)\/([^/]+)/i);
  const code = m ? cleanCode(decodeURIComponent(m[1])) : '';
  return CODE_RE.test(code) ? code : null;
}
const KEY = 'fateel.uid';
function uid(): string {
  const fresh = () => (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
  let id: string | null = null;
  try { id = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY); } catch { /* storage blocked */ }
  id ??= fresh();
  try { sessionStorage.setItem(KEY, id); localStorage.setItem(KEY, id); } catch { /* storage blocked */ }
  return id;
}
export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem('fateel.me') ?? '');
    // creatures from an older version of the game turn into one of today's, always the same one, and the name stays
    if (typeof p.name === 'string') return { name: p.name, avatar: AVATARS.includes(p.avatar) ? p.avatar : AVATARS[[...String(p.avatar)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATARS.length] };
  } catch { /* first visit */ }
  return { name: '', avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)] };
}
export const saveProfile = (p: Profile) => { try { localStorage.setItem('fateel.me', JSON.stringify(p)); } catch { /* storage blocked */ } };

let sock: Sock | null = null;
export function connect() {
  if (sock) return;
  sock = io({ auth: { uid: uid() }, transports: ['websocket', 'polling'], tryAllTransports: true, reconnectionDelay: 400, reconnectionDelayMax: 3000, timeout: 5000 }) as Sock;
  sock.on('connect', () => {
    sock!.timeout(6000).emit('room:resume', (err: Error | null, r?: Ack<{ code: string | null }>) => {
      if (err || !r || !r.ok) { set({ link: 'online' }); return; }
      if (r.code) { set({ link: 'online', invite: store.invite === r.code ? null : store.invite }); return; }
      const lost = store.room;
      set({ link: 'online', room: null, invite: store.invite ?? (lost ? lost.code : null), notice: lost ? 'انتهت مدة انتظارك، يمكنك الانضمام من جديد.' : store.notice });
    });
  });
  sock.on('disconnect', () => { if (store.closed !== 'replaced') set({ link: 'offline' }); });
  sock.on('connect_error', () => { if (store.link === 'online') set({ link: 'offline' }); });
  sock.on('sync', (state, fx) => {
    if (store.invite && store.invite !== state.code) { resumed = state; return; } // opened someone else's invitation while still seated elsewhere
    apply(state, fx);
  });
  sock.on('typing', ({ player, text }) => set({ typing: { ...store.typing, [player]: text === null ? '…' : text } }));
  sock.on('react', emitReact);
  sock.on('kicked', ({ reason }) => { set({ closed: reason, room: null, invite: null }); history.replaceState(null, '', '/'); if (reason === 'replaced') sock!.disconnect(); });
  const wake = () => { if (!document.hidden && sock && !sock.connected && store.closed !== 'replaced') sock.connect(); };
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake); window.addEventListener('pageshow', wake);
}
let resumed: RoomState | null = null;
/** Seated in another room while looking at an invitation. */
export const otherRoom = () => resumed;
export function goBackToRoom() { if (resumed) { const r = resumed; resumed = null; set({ invite: null }); apply(r, []); } }

export function apply(state: RoomState, fx: Fx[]) {
  const passed = state.turn !== store.room?.turn;
  const path = `/room/${state.code}`;
  if (!fake && location.pathname !== path) history.replaceState(null, '', path);
  set({ room: state, invite: null, closed: null, typing: passed ? {} : store.typing, phaseEndsAt: state.phaseMs === null ? null : Date.now() + state.phaseMs });
  fx.forEach((f) => emitFx(f, state));
}
let fake = false;
export const useFake = () => { fake = true; };

type Fn = (...a: any[]) => void;
/** Emit with an acknowledgement and a timeout; network trouble comes back as { ok:false, error:'server' }. */
export function ask<T>(event: keyof ClientToServer, ...args: unknown[]): Promise<T> {
  return new Promise((resolve) => {
    if (!sock) return resolve({ ok: false, error: 'server' } as T);
    (sock.timeout(7000) as unknown as { emit: Fn }).emit(event, ...args, (err: Error | null, r: T) => resolve(err ? ({ ok: false, error: 'server' } as T) : r));
  });
}
export const tell = (event: keyof ClientToServer, ...args: unknown[]) => { (sock as unknown as { emit: Fn } | null)?.emit(event, ...args); };
export function leave() { tell('room:leave'); resumed = null; history.replaceState(null, '', '/'); set({ room: null, invite: null, typing: {} }); }
export function takeOver() { set({ closed: null, link: 'booting' }); sock?.connect(); }

export const ERRORS: Record<ErrorCode, string> = {
  not_found: 'لا توجد غرفة بهذا الرمز. تأكد منه أو اطلب رابطًا جديدًا.', full: 'الغرفة ممتلئة.', locked: 'المضيف أقفل الغرفة. اطلب منه فتحها.', kicked: 'أخرجك المضيف من هذه الغرفة.',
  bad_name: 'اختر اسمًا آخر.', bad_input: 'تأكد مما كتبته ثم أعد المحاولة.', rate: 'محاولات كثيرة. انتظر لحظة ثم أعد المحاولة.', not_host: 'هذا الخيار للمضيف فقط.',
  need_players: 'تحتاجون إلى لاعبَين على الأقل للبدء.', replaced: 'فُتحت اللعبة في نافذة أخرى.', server: 'تعذّر الاتصال. تأكد من الإنترنت ثم أعد المحاولة.',
};
