/** Connects sockets to rooms: identity, codes, matchmaking, limits. */
import type { Server, Socket } from 'socket.io';
import { CODE_ALPHABET, CODE_RE, LIMITS, type Ack, type AnswerReply, type ClientToServer, type ErrorCode, type PublicRoom, type ServerToClient, type Settings } from '../../shared/protocol';
import { cleanProfile, cleanText, isObj, isReaction, Limiter } from './guard';
import { errInfo, log } from './log';
import type { QuestionBank } from './questions';
import { Room, type Member, type RoomDeps } from './room';
import type { Store } from './store';

export type IO = Server<ClientToServer, ServerToClient>;
type Sock = Socket<ClientToServer, ServerToClient>;
const UID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export interface HubOptions { maxRooms: number; limits: boolean }

export class Hub {
  readonly rooms = new Map<string, Room>();
  private seats = new Map<string, string>(); // uid -> room code
  private socks = new Map<string, Sock>(); // uid -> live socket
  private ip = {
    connect: new Limiter(60, 2), create: new Limiter(12, 0.1), join: new Limiter(40, 0.6), miss: new Limiter(15, 0.2), report: new Limiter(30, 0.1),
  };
  private each = { answer: new Limiter(12, 5), typing: new Limiter(24, 12), react: new Limiter(6, 1.5), misc: new Limiter(25, 5) };
  private sweeper: NodeJS.Timeout;
  onDirty: (room: Room) => void = () => {};
  onGone: (code: string) => void = () => {};

  constructor(private io: IO, private bank: QuestionBank, private store: Store, private opt: HubOptions) {
    io.on('connection', (s) => this.accept(s as Sock));
    this.sweeper = setInterval(() => { for (const l of [...Object.values(this.ip), ...Object.values(this.each)]) l.sweep(); }, 60_000);
    this.sweeper.unref();
  }

  get stats() {
    let playing = 0; for (const r of this.rooms.values()) if (r.inMatch) playing++;
    return { rooms: this.rooms.size, playing, online: this.socks.size };
  }

  // -------------------------------------------------------------- rooms

  readonly deps: RoomDeps = {
    now: () => performance.now(),
    setTimeout: (fn, ms) => setTimeout(() => { try { fn(); } catch (e) { log('error', 'room timer failed', errInfo(e)); } }, ms),
    clearTimeout: (t) => clearTimeout(t as NodeJS.Timeout),
    rng: Math.random,
    pick: (r) => this.bank.pick(r),
    sync: (room, fx) => {
      const base = room.view();
      for (const m of room.members) if (m.connected) this.socks.get(m.uid)?.emit('sync', { ...base, you: m.id }, fx);
      for (const f of fx) if (f.t === 'newQuestion' && base.question) this.store.addPlay(base.question.id);
      this.onDirty(room);
    },
    onClose: (room) => {
      this.rooms.delete(room.code);
      for (const m of room.members) if (this.seats.get(m.uid) === room.code) this.seats.delete(m.uid);
      this.onGone(room.code);
    },
    onMatchEnd: (room, res, durationMs) => this.store.addMatch({ code: room.code, players: res.ranking.length, rounds: room.round, answers: res.totalCorrect, durationMs, isPublic: room.settings.isPublic }),
    kicked: (m, reason) => { this.seats.delete(m.uid); this.socks.get(m.uid)?.emit('kicked', { reason }); },
  };

  private newCode(): string {
    for (;;) {
      let c = ''; for (let i = 0; i < 4; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
  }
  private open(settings: Partial<Settings>, quick = false): Room | null {
    if (this.rooms.size >= this.opt.maxRooms) return null;
    const room = new Room(this.newCode(), this.deps, settings, quick);
    this.rooms.set(room.code, room);
    return room;
  }
  adopt(room: Room) { this.rooms.set(room.code, room); for (const m of room.members) if (!m.left) this.seats.set(m.uid, room.code); }

  publicRooms(): PublicRoom[] {
    const out: PublicRoom[] = [];
    for (const r of this.rooms.values()) {
      if (!r.settings.isPublic || r.settings.locked) continue;
      const host = r.byId(r.hostId); if (!host?.connected) continue;
      out.push({ code: r.code, host: host.name, hostAvatar: host.avatar, players: r.seated.filter((m) => m.connected).length, max: r.settings.maxPlayers, phase: r.phase, levels: r.settings.levels });
    }
    const open = (r: PublicRoom) => Number(!r.phase || r.phase === 'lobby' || r.phase === 'results') * 2 + Number(r.players < r.max);
    return out.sort((a, b) => open(b) - open(a) || b.players - a.players).slice(0, 40);
  }

  private seat(uid: string): { room: Room; me: Member } | null {
    const code = this.seats.get(uid), room = code ? this.rooms.get(code) : undefined, me = room?.byUid(uid);
    if (room && me) return { room, me };
    if (code) this.seats.delete(uid);
    return null;
  }
  private vacate(uid: string, except?: string) {
    const at = this.seat(uid);
    if (at && at.room.code !== except) { this.seats.delete(uid); at.room.leave(at.me); }
  }
  private enter(uid: string, room: Room, p: { name: string; avatar: Member['avatar'] }, spectate = false): Ack<{ code: string }> {
    this.vacate(uid, room.code);
    const r = room.join(uid, p, spectate);
    if (!r.ok) return r;
    this.seats.set(uid, room.code);
    return { ok: true, code: room.code };
  }

  // -------------------------------------------------------------- sockets

  private accept(s: Sock) {
    const uid = (s.handshake.auth as Record<string, unknown>)?.uid, ip = addressOf(s);
    if (typeof uid !== 'string' || !UID_RE.test(uid) || !this.ok(this.ip.connect, ip)) { s.disconnect(true); return; }
    const before = this.socks.get(uid);
    this.socks.set(uid, s);
    if (before) { before.emit('kicked', { reason: 'replaced' }); before.disconnect(true); }

    const at = this.seat(uid);
    if (at) at.room.connect(at.me);

    const gone = <T,>(ack: ((r: T) => void) | undefined, r: T) => { if (typeof ack === 'function') ack(r); };
    const no = (error: ErrorCode) => ({ ok: false as const, error });
    /** Every handler goes through here: bad input or a bug must never take the process down. */
    const on = (ev: string, fn: (...a: any[]) => void) => (s as Socket).on(ev, (...a: unknown[]) => {
      if (this.socks.get(uid) !== s) return;
      try { fn(...a); } catch (e) { log('error', 'handler failed', { ev, ...errInfo(e) }); const ack = a.at(-1); if (typeof ack === 'function') ack(no('server')); }
    });
    const hostCall = (ev: string, fn: (room: Room, me: Member, arg: unknown) => ErrorCode | null) => on(ev, (...a) => {
      const ack = a.at(-1), arg = a.length > 1 ? a[0] : undefined;
      if (!this.ok(this.each.misc, s.id)) return gone(ack, no('rate'));
      const x = this.seat(uid); if (!x) return gone(ack, no('not_found'));
      const err = fn(x.room, x.me, arg);
      gone(ack, err ? no(err) : { ok: true });
    });

    on('room:create', (p, ack) => {
      const prof = cleanProfile(p); if (!prof) return gone(ack, no('bad_name'));
      if (!this.ok(this.ip.create, ip)) return gone(ack, no('rate'));
      const room = this.open(isObj(p.settings) ? (p.settings as Partial<Settings>) : {});
      if (!room) return gone(ack, no('server'));
      gone(ack, this.enter(uid, room, prof));
    });
    on('room:join', (p, ack) => {
      const prof = cleanProfile(p); if (!prof) return gone(ack, no('bad_name'));
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
      if (!this.ok(this.ip.join, ip)) return gone(ack, no('rate'));
      const room = CODE_RE.test(code) ? this.rooms.get(code) : undefined;
      if (!room) return gone(ack, no(this.ok(this.ip.miss, ip) ? 'not_found' : 'rate')); // slows down guessing private codes
      gone(ack, this.enter(uid, room, prof, p.spectate === true));
    });
    on('room:resume', (ack) => {
      const x = this.seat(uid);
      gone(ack, { ok: true, code: x?.room.code ?? null });
      if (x) s.emit('sync', { ...x.room.view(), you: x.me.id }, []);
    });
    on('room:quick', (p, ack) => {
      const prof = cleanProfile(p); if (!prof) return gone(ack, no('bad_name'));
      if (!this.ok(this.ip.join, ip)) return gone(ack, no('rate'));
      const mine = this.seat(uid)?.room.code;
      const open = [...this.rooms.values()].filter((r) => r.code !== mine && r.settings.isPublic && !r.settings.locked && (r.phase === 'lobby' || (r.quick && r.phase === 'results')) && r.seated.length < r.settings.maxPlayers && r.seated.some((m) => m.connected));
      open.sort((a, b) => Number(b.phase === 'lobby') - Number(a.phase === 'lobby') || Number(b.quick) - Number(a.quick) || b.seated.length - a.seated.length);
      for (const r of open.slice(0, 5)) { const res = this.enter(uid, r, prof); if (res.ok) return gone(ack, res); }
      const room = this.open({ maxPlayers: 6 }, true);
      gone(ack, room ? this.enter(uid, room, prof) : no('server'));
    });
    on('room:leave', () => this.vacate(uid));
    hostCall('room:settings', (r, me, patch) => (isObj(patch) ? r.update(me, patch as Partial<Settings>) : 'bad_input'));
    hostCall('room:start', (r, me) => r.start(me));
    hostCall('room:lobby', (r, me) => r.lobby(me));
    hostCall('room:kick', (r, me, p) => (isObj(p) && typeof p.id === 'string' ? r.kick(me, p.id) : 'bad_input'));
    hostCall('room:host', (r, me, p) => (isObj(p) && typeof p.id === 'string' ? r.transferHost(me, p.id) : 'bad_input'));
    on('room:ready', () => { const x = this.seat(uid); if (x && this.ok(this.each.misc, s.id)) x.room.ready(x.me); });
    on('room:profile', (p) => { const x = this.seat(uid), prof = cleanProfile(p); if (x && prof && this.ok(this.each.misc, s.id)) x.room.profile(x.me, prof); });
    on('rooms:list', (ack) => gone(ack, this.ok(this.each.misc, s.id) ? this.publicRooms() : []));

    on('game:typing', (p) => {
      if (!isObj(p) || !this.ok(this.each.typing, s.id)) return;
      const x = this.seat(uid), text = cleanText(p.text, LIMITS.answerMax);
      if (!x || text === null || x.room.phase !== 'play' || x.room.holder !== x.me.id) return;
      const out = { player: x.me.id, text: x.room.settings.isPublic ? (text ? null : '') : text };
      for (const m of x.room.members) if (m !== x.me && m.connected) this.socks.get(m.uid)?.volatile.emit('typing', out);
    });
    on('game:answer', (p, ack) => {
      const reply = (r: AnswerReply) => gone(ack, r);
      const x = this.seat(uid), text = isObj(p) ? cleanText(p.text, LIMITS.answerMax) : null;
      if (!x || !text?.trim() || typeof p.turn !== 'number') return reply({ ok: false, why: 'stale' });
      if (!this.ok(this.each.answer, s.id)) return reply({ ok: false, why: 'slow' });
      reply(x.room.answer(x.me, text, p.turn));
    });
    on('game:report', (p, ack) => {
      const text = isObj(p) ? cleanText(p.text, LIMITS.answerMax)?.replace(/\s+/g, ' ').trim() : '';
      if (!text || typeof p.questionId !== 'string' || !this.bank.meta(p.questionId) || !this.seat(uid)) return gone(ack, no('bad_input'));
      if (!this.ok(this.ip.report, ip)) return gone(ack, no('rate'));
      this.store.addReport(p.questionId, text);
      gone(ack, { ok: true });
    });
    on('react', (p) => {
      const x = this.seat(uid);
      if (!x || !isObj(p) || !isReaction(p.emoji) || !this.ok(this.each.react, s.id)) return;
      for (const m of x.room.members) if (m.connected) this.socks.get(m.uid)?.emit('react', { player: x.me.id, emoji: p.emoji });
    });
    on('ping_', (ack) => gone(ack, undefined));

    s.on('disconnect', () => {
      for (const l of Object.values(this.each)) l.drop(s.id);
      if (this.socks.get(uid) !== s) return; // a newer tab already took over
      this.socks.delete(uid);
      const x = this.seat(uid); if (x) x.room.disconnect(x.me);
    });
  }

  private ok(l: Limiter, key: string) { return !this.opt.limits || l.take(key); }
  stop() { clearInterval(this.sweeper); }
}

/** Behind a proxy the socket address is the proxy's. These headers only feed rate limits, never trust decisions. */
function addressOf(s: Sock): string {
  const h = s.handshake.headers, one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return one(h['cf-connecting-ip']) ?? one(h['true-client-ip']) ?? one(h['x-forwarded-for'])?.split(',')[0].trim() ?? s.handshake.address;
}
