/**
 * One room, one match, no I/O. Time, randomness, questions and delivery are injected, so every rule can be tested
 * with a fake clock. Nothing that leaves this file reveals how long the fuse is or how much of it is left.
 */
import { TIER_POINTS, type Tier } from '../../shared/content';
import { normalize } from '../../shared/arabic';
import {
  DEFAULT_SETTINGS, FUSE, LIMITS,
  type AnswerReply, type Award, type ErrorCode, type Fx, type Mood, type Phase, type PlayerView, type Profile,
  type QuestionView, type Results, type RoomState, type Settings, type UsedAnswer,
  AVATARS,
} from '../../shared/protocol';

export const TIMING = {
  intro: 2600,
  boom: 4200,
  quickLobby: 15_000,
  quickResults: 20_000,
  readyStart: 10_000, // everyone but the host wants a rematch
  hostGraceMatch: 8_000,
  hostGraceLobby: 25_000, // people leave the page to paste the invite into WhatsApp
  offlineFuse: 8_000,
  offlineOut: 45_000,
  seatHold: 180_000, // an offline seat in the lobby
  emptyRoom: 300_000,
  idleLobby: 45 * 60_000,
  submitGap: 90,
} as const;

export type Verdict =
  | { status: 'ok' | 'used'; answer: { id: string; text: string; tier: Tier } }
  | { status: 'ambiguous' | 'close' | 'wrong' };

/** A question that is ready to be played. Implemented by questions.ts, faked in tests. */
export interface LiveQuestion {
  view: QuestionView;
  size: number;
  check(raw: string, used: ReadonlySet<string>): Verdict;
  /** Rarity right now (curated weight blended with what people really answer). */
  tier(answerId: string, curated: Tier): Tier;
  suggest(used: ReadonlySet<string>, n: number, rng: () => number): string[];
  onAccepted?(answerId: string, usedBefore: ReadonlySet<string>): void;
  onRejected?(raw: string): void;
}
export interface PickRequest { history: string[]; recentTopics: string[]; alive: number; round: number; settings: Settings; rng: () => number }

export type Timer = unknown;
export interface RoomDeps {
  now(): number;
  setTimeout(fn: () => void, ms: number): Timer;
  clearTimeout(t: Timer): void;
  rng(): number;
  pick(req: PickRequest): LiveQuestion | null;
  sync(room: Room, fx: Fx[]): void;
  onClose(room: Room): void;
  onMatchEnd?(room: Room, results: Results, durationMs: number): void;
  kicked?(member: Member, reason: 'kicked' | 'closed'): void;
}

interface Stats { correct: number; wrong: number; repeats: number; explosions: number; hot: number; rare: number; totalMs: number; bestTier: Tier | 0; bestText: string; bestQuestion: string; fastMs: number | null; fastText: string; outOrder: number }
const freshStats = (): Stats => ({ correct: 0, wrong: 0, repeats: 0, explosions: 0, hot: 0, rare: 0, totalMs: 0, bestTier: 0, bestText: '', bestQuestion: '', fastMs: null, fastText: '', outOrder: 0 });

export interface Member {
  id: string; uid: string; name: string; avatar: Profile['avatar'];
  connected: boolean; spectator: boolean; wantsWatch: boolean;
  hearts: number; progress: number; alive: boolean; ready: boolean; left: boolean;
  offline: Timer | null; lastSubmit: number; stats: Stats;
}

export class Room {
  phase: Phase = 'lobby';
  hostId = '';
  settings: Settings;
  members: Member[] = [];
  round = 0;
  turn = 0;
  heat: 0 | 1 | 2 | 3 = 0;
  holder: string | null = null;
  used: UsedAnswer[] = [];
  boom: RoomState['boom'] = null;
  results: Results | null = null;
  question: LiveQuestion | null = null;
  readonly createdAt: number;
  lastActivity: number;
  closed = false;

  private usedIds = new Set<string>();
  private history: string[] = [];
  private topics: string[] = [];
  private banned = new Set<string>();
  private nextId = 1;
  private outCount = 0;
  private matchStart = 0;
  private turnStart = 0;

  private deadline = 0; // secret
  private heatAt: number[] = []; // secret
  private paused: { left: number; heatIn: number[] } | null = null; // fuse kept across a question swap
  private fuseTimer: Timer | null = null;
  private heatTimer: Timer | null = null;
  private phaseTimer: Timer | null = null;
  private phaseEnds = 0;
  private hostTimer: Timer | null = null;
  private emptyTimer: Timer | null = null;
  private idleTimer: Timer | null = null;
  private fx: Fx[] = [];

  constructor(readonly code: string, private d: RoomDeps, settings: Partial<Settings> = {}, readonly quick = false) {
    this.settings = cleanSettings({ ...DEFAULT_SETTINGS, ...settings }, quick ? { ...DEFAULT_SETTINGS, isPublic: true } : DEFAULT_SETTINGS);
    if (quick) { this.settings.isPublic = true; this.settings.locked = false; }
    this.createdAt = this.lastActivity = d.now();
    this.touch();
    this.watchEmpty();
  }

  // ------------------------------------------------------------------ people

  byId(id: string | null) { return this.members.find((m) => m.id === id); }
  byUid(uid: string) { return this.members.find((m) => m.uid === uid && !m.left); }
  get seated() { return this.members.filter((m) => !m.spectator && !m.left); }
  get living() { return this.members.filter((m) => m.alive); }
  private get online() { return this.members.filter((m) => m.connected && !m.left); }
  get inMatch() { return this.phase === 'intro' || this.phase === 'play' || this.phase === 'boom'; }

  join(uid: string, p: Profile, spectate = false): { ok: true; member: Member } | { ok: false; error: ErrorCode } {
    if (this.closed) return { ok: false, error: 'not_found' };
    if (this.banned.has(uid)) return { ok: false, error: 'kicked' };
    const old = this.byUid(uid);
    if (old) {
      old.name = this.uniqueName(p.name, old); old.avatar = p.avatar; old.wantsWatch = spectate;
      if (this.phase === 'lobby') { if (spectate) old.spectator = true; else if (old.spectator && this.seated.length < this.settings.maxPlayers) old.spectator = false; }
      this.connect(old);
      return { ok: true, member: old };
    }
    if (this.settings.locked) return { ok: false, error: 'locked' };
    const seat = this.phase === 'lobby' && !spectate && this.seated.length < this.settings.maxPlayers;
    if (!seat && this.members.filter((m) => m.spectator && !m.left).length >= LIMITS.maxSpectators) return { ok: false, error: 'full' };
    const member: Member = {
      id: 'p' + this.nextId++, uid, name: '', avatar: this.freeAvatar(p.avatar), connected: true, spectator: !seat, wantsWatch: spectate,
      hearts: this.settings.hearts, progress: 0, alive: false, ready: false, left: false, offline: null, lastSubmit: 0, stats: freshStats(),
    };
    member.name = this.uniqueName(p.name, member);
    this.members.push(member);
    if (!this.byId(this.hostId)) this.hostId = member.id;
    this.fx.push({ t: 'join', player: member.id });
    this.touch(); this.watchEmpty(); this.watchHost(); this.quickLobby();
    this.flush();
    return { ok: true, member };
  }

  /** The player's socket is back. */
  connect(m: Member) {
    this.d.clearTimeout(m.offline); m.offline = null; m.connected = true;
    this.touch(); this.watchEmpty(); this.watchHost(); this.quickLobby();
    this.flush();
  }

  disconnect(m: Member) {
    if (!m.connected || m.left) return;
    m.connected = false; m.ready = false;
    this.d.clearTimeout(m.offline);
    m.offline = this.d.setTimeout(() => this.leave(m), this.inMatch && m.alive ? TIMING.offlineOut : TIMING.seatHold);
    if (this.phase === 'play' && this.holder === m.id) this.shortenForAbsent();
    this.watchHost(); this.watchEmpty(); this.quickLobby(); this.checkReady();
    this.flush();
  }

  /** Leaves for good: pressed "leave", was kicked, or stayed offline too long. */
  leave(m: Member) {
    if (m.left || !this.members.includes(m)) return;
    this.d.clearTimeout(m.offline); m.offline = null;
    m.connected = false; m.ready = false;
    const wasAlive = m.alive;
    this.fx.push({ t: 'leave', player: m.id });
    const keepSeat = (this.inMatch || this.phase === 'results') && !m.spectator;
    if (keepSeat) {
      m.left = true;
      if (wasAlive) { m.alive = false; m.hearts = 0; m.stats.outOrder = ++this.outCount; }
      if (wasAlive && this.inMatch && this.living.length >= 2 && this.holder === m.id && this.phase !== 'boom') {
        const next = this.nextAlive(m.id)!;
        this.holder = next.id; this.turn++; this.turnStart = this.d.now();
        this.fx.push({ t: 'pass', from: m.id, to: next.id, text: '', tier: 1, points: 0 });
        if (this.phase === 'play') this.grant(next);
      }
    } else this.members = this.members.filter((x) => x !== m);
    if (this.hostId === m.id) this.migrateHost();
    if (wasAlive && this.inMatch && this.phase !== 'boom' && this.living.length <= 1) this.finish();
    this.watchHost(); this.watchEmpty(); this.quickLobby(); this.checkReady();
    this.flush();
  }

  kick(by: Member, id: string): ErrorCode | null {
    if (by.id !== this.hostId) return 'not_host';
    const m = this.byId(id);
    if (!m || m === by || m.left) return 'bad_input';
    this.banned.add(m.uid);
    this.d.kicked?.(m, 'kicked');
    this.leave(m);
    return null;
  }

  transferHost(by: Member, id: string): ErrorCode | null {
    if (by.id !== this.hostId) return 'not_host';
    const m = this.byId(id);
    if (!m || m.left || !m.connected) return 'bad_input';
    this.setHost(m); this.watchHost(); this.flush();
    return null;
  }

  profile(m: Member, p: Profile) {
    m.avatar = p.avatar;
    if (!this.inMatch) m.name = this.uniqueName(p.name, m);
    this.flush();
  }

  private setHost(m: Member) { if (this.hostId === m.id) return; this.hostId = m.id; this.fx.push({ t: 'host', player: m.id }); }
  private migrateHost() {
    const pool = this.online.filter((m) => m.id !== this.hostId);
    const next = pool.find((m) => m.alive) ?? pool.find((m) => !m.spectator) ?? pool[0];
    if (next) this.setHost(next);
    else if (!this.byId(this.hostId) || this.byId(this.hostId)!.left) this.hostId = this.members.find((m) => !m.left)?.id ?? '';
  }
  private watchHost() {
    const host = this.byId(this.hostId);
    if (host?.connected) { this.d.clearTimeout(this.hostTimer); this.hostTimer = null; return; }
    if (this.hostTimer || !this.online.length) return;
    this.hostTimer = this.d.setTimeout(() => {
      this.hostTimer = null;
      if (!this.byId(this.hostId)?.connected) { this.migrateHost(); this.flush(); }
    }, this.inMatch ? TIMING.hostGraceMatch : TIMING.hostGraceLobby);
  }
  /** Twelve creatures, ten seats: a newcomer whose creature is taken gets one nobody has. They can still pick a double on purpose. */
  private freeAvatar(want: Profile['avatar']): Profile['avatar'] {
    const taken = new Set(this.members.filter((m) => !m.left).map((m) => m.avatar));
    return taken.has(want) ? AVATARS.find((a) => !taken.has(a)) ?? want : want;
  }
  private uniqueName(name: string, self: Member) {
    const taken = new Set(this.members.filter((m) => m !== self && !m.left).map((m) => m.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) { const n = `${name.slice(0, LIMITS.nameMax - 2)} ${i}`; if (!taken.has(n)) return n; }
  }

  // ------------------------------------------------------------------ lobby

  update(by: Member, patch: Partial<Settings>): ErrorCode | null {
    if (by.id !== this.hostId) return 'not_host';
    const locked = patch.locked;
    if (this.inMatch) { // mid-match only the door can be moved
      if (typeof locked !== 'boolean') return 'bad_input';
      this.settings = { ...this.settings, locked };
    } else {
      this.settings = cleanSettings({ ...this.settings, ...patch }, this.settings);
      if (this.quick) { this.settings.isPublic = true; }
      this.settings.maxPlayers = Math.max(this.settings.maxPlayers, this.seated.length);
    }
    this.touch(); this.flush();
    return null;
  }

  start(by: Member): ErrorCode | null {
    if (by.id !== this.hostId) return 'not_host';
    if (this.inMatch) return 'bad_input';
    return this.begin() ? null : 'need_players';
  }

  ready(m: Member) {
    if (this.phase !== 'results' || m.left || m.ready) return;
    m.ready = true;
    this.checkReady(); this.flush();
  }

  private checkReady() {
    if (this.phase !== 'results' || this.quick) return;
    const here = this.online.filter((m) => !m.wantsWatch);
    if (here.length < 2) return this.stopPhase();
    if (here.every((m) => m.ready)) { this.begin(); return; }
    if (here.every((m) => m.ready || m.id === this.hostId)) { if (!this.phaseTimer) this.phaseIn(TIMING.readyStart, () => { if (!this.begin()) this.toLobby(); }); }
    else this.stopPhase();
  }

  lobby(by: Member): ErrorCode | null {
    if (by.id !== this.hostId) return 'not_host';
    if (this.phase !== 'results') return 'bad_input';
    this.toLobby(); this.flush();
    return null;
  }

  private toLobby() {
    this.stopAll();
    this.phase = 'lobby'; this.question = null; this.used = []; this.usedIds.clear(); this.holder = null; this.boom = null; this.results = null; this.heat = 0; this.round = 0;
    this.members = this.members.filter((m) => !m.left);
    this.seatEveryone();
    for (const m of this.members) { m.ready = false; m.alive = false; m.hearts = this.settings.hearts; m.progress = 0; }
    this.touch(); this.quickLobby();
  }

  /** Late joiners get a seat as soon as a match is not running. */
  private seatEveryone() {
    for (const m of this.members) if (m.spectator && !m.wantsWatch && m.connected && this.seated.length < this.settings.maxPlayers) m.spectator = false;
  }

  private quickLobby() {
    if (!this.quick || this.phase !== 'lobby') return;
    const n = this.seated.filter((m) => m.connected).length;
    if (n < 2) return this.stopPhase();
    if (!this.phaseTimer) this.phaseIn(TIMING.quickLobby, () => this.begin());
  }

  // ------------------------------------------------------------------ match

  private begin(): boolean {
    this.members = this.members.filter((m) => !m.left);
    this.seatEveryone();
    const playing = this.seated.filter((m) => m.connected);
    if (playing.length < LIMITS.minPlayers) { this.flush(); return false; }
    this.stopAll();
    for (const m of this.members) {
      m.alive = playing.includes(m); m.spectator = !m.alive;
      m.hearts = m.alive ? this.settings.hearts : 0; m.progress = 0; m.ready = false; m.stats = freshStats();
    }
    // new seating every match keeps rematches fresh
    const seats = shuffle(playing, this.d.rng);
    this.members = [...seats, ...this.members.filter((m) => !m.alive)];
    this.round = 0; this.outCount = 0; this.results = null; this.boom = null;
    this.matchStart = this.d.now();
    this.holder = seats[Math.floor(this.d.rng() * seats.length)].id;
    this.fx.push({ t: 'start' });
    this.nextQuestion('round');
    this.touch(); this.watchHost();
    this.flush();
    return true;
  }

  private nextQuestion(reason: 'round' | 'exhausted') {
    this.stopFuse();
    if (reason === 'round') { this.round++; this.heat = 0; this.paused = null; }
    const q = this.d.pick({ history: this.history, recentTopics: this.topics.slice(-3), alive: this.living.length, round: this.round, settings: this.settings, rng: this.d.rng });
    if (!q) { this.finish(); return; }
    this.question = q;
    this.history.push(q.view.id); if (this.history.length > 600) this.history.shift();
    this.topics.push(q.view.topic); if (this.topics.length > 6) this.topics.shift();
    this.used = []; this.usedIds = new Set(); this.boom = null;
    this.turn++; this.phase = 'intro';
    this.fx.push({ t: 'newQuestion', reason });
    this.phaseIn(TIMING.intro, () => this.light());
  }

  /** The question has been read: the fuse starts (or resumes, after an exhausted question was swapped out). */
  private light() {
    this.phase = 'play';
    const now = this.d.now(), f = FUSE[this.settings.fuse], r = this.d.rng;
    if (this.paused) {
      this.deadline = now + this.paused.left; this.heatAt = this.paused.heatIn.map((h) => now + h); this.paused = null;
    } else {
      const fuse = f.min + r() * (f.max - f.min);
      this.deadline = now + fuse;
      this.heatAt = [0.28 + r() * 0.24, 0.56 + r() * 0.2, 0.8 + r() * 0.14].map((k) => now + k * fuse);
    }
    this.turnStart = now;
    const h = this.byId(this.holder);
    if (h && !h.connected) this.deadline = Math.min(this.deadline, now + TIMING.offlineFuse);
    this.armFuse(); this.armHeat();
    this.flush();
  }

  /** The receiving player always gets the minimum time; a long fuse is never touched. */
  private grant(next: Member) {
    const now = this.d.now();
    const least = next.connected ? FUSE[this.settings.fuse].grace : TIMING.offlineFuse;
    this.deadline = Math.max(this.deadline, now + least);
    if (!next.connected) this.deadline = Math.min(this.deadline, now + TIMING.offlineFuse);
    this.armFuse();
  }
  private shortenForAbsent() { this.deadline = Math.min(this.deadline, this.d.now() + TIMING.offlineFuse); this.armFuse(); }

  private armFuse() { this.d.clearTimeout(this.fuseTimer); this.fuseTimer = this.d.setTimeout(() => this.explode(), Math.max(0, this.deadline - this.d.now())); }
  private armHeat() {
    this.d.clearTimeout(this.heatTimer); this.heatTimer = null;
    if (this.heat >= 3) return;
    const level = (this.heat + 1) as 1 | 2 | 3;
    this.heatTimer = this.d.setTimeout(() => {
      if (this.phase !== 'play') return;
      this.heat = level; this.fx.push({ t: 'heat', level }); this.armHeat(); this.flush();
    }, Math.max(0, this.heatAt[level - 1] - this.d.now()));
  }

  answer(m: Member, raw: string, turn: number): AnswerReply {
    const now = this.d.now();
    if (this.phase !== 'play' || this.holder !== m.id || turn !== this.turn || now >= this.deadline || !this.question) return { ok: false, why: 'stale' };
    if (now - m.lastSubmit < TIMING.submitGap) return { ok: false, why: 'slow' };
    m.lastSubmit = now;
    const text = raw.slice(0, LIMITS.answerMax), q = this.question;
    const v = q.check(text, this.usedIds);
    const shown = this.settings.isPublic ? undefined : text;
    if (v.status === 'used') {
      m.stats.repeats++;
      const by = this.used.find((u) => u.text === v.answer.text)?.by ?? m.id;
      this.fx.push({ t: 'wrong', player: m.id, why: 'used', text: shown }); this.flush();
      return { ok: false, why: 'used', by, text: v.answer.text };
    }
    if (v.status !== 'ok') {
      m.stats.wrong++;
      if (v.status === 'wrong') q.onRejected?.(text);
      this.fx.push({ t: 'wrong', player: m.id, why: v.status, text: shown }); this.flush();
      return { ok: false, why: v.status, canReport: v.status !== 'ambiguous' && normalize(text).length >= 2 };
    }

    const a = v.answer, tier = q.tier(a.id, a.tier);
    q.onAccepted?.(a.id, this.usedIds);
    this.usedIds.add(a.id);
    this.used.push({ text: a.text, tier, by: m.id });
    const ms = Math.max(1, now - this.turnStart), s = m.stats;
    s.correct++; s.totalMs += ms; if (this.heat === 3) s.hot++; if (tier >= 4) s.rare++;
    if (tier > s.bestTier) { s.bestTier = tier; s.bestText = a.text; s.bestQuestion = q.view.text; }
    if (s.fastMs === null || ms < s.fastMs) { s.fastMs = ms; s.fastText = a.text; }
    const points = Math.round(TIER_POINTS[tier] * (this.settings.rarity === 'off' ? 0 : this.settings.rarity === 'generous' ? 1.6 : 1));
    m.progress = Math.min(this.heartsFull(m) ? 100 : 199, m.progress + points);
    this.redeem(m);

    const next = this.nextAlive(m.id) ?? m;
    this.holder = next.id; this.turn++; this.turnStart = now;
    this.fx.unshift({ t: 'pass', from: m.id, to: next.id, text: a.text, tier, points });
    this.grant(next);
    if (q.size - this.used.length <= Math.max(1, Math.min(6, Math.floor(q.size * 0.15)))) {
      this.paused = { left: this.deadline - now, heatIn: this.heatAt.map((h) => h - now) };
      this.nextQuestion('exhausted');
    }
    this.touch(); this.flush();
    return { ok: true, tier, points, text: a.text };
  }

  private heartsFull(m: Member) { return m.hearts >= LIMITS.maxHearts; }
  /** A full meter becomes a heart; with all hearts already full it waits until one is lost. */
  private redeem(m: Member) {
    if (m.progress >= 100 && m.hearts > 0 && !this.heartsFull(m)) {
      m.hearts++; m.progress -= 100;
      if (this.heartsFull(m)) m.progress = Math.min(100, m.progress);
      this.fx.push({ t: 'heart', player: m.id });
    }
  }

  private explode() {
    if (this.phase !== 'play') return;
    const m = this.byId(this.holder); if (!m) return;
    this.stopFuse();
    m.hearts--; m.stats.explosions++;
    const out = m.hearts <= 0;
    this.fx.push({ t: 'boom', player: m.id, out });
    if (out) { m.hearts = 0; m.alive = false; m.stats.outOrder = ++this.outCount; } else this.redeem(m);
    this.phase = 'boom'; this.turn++;
    this.boom = { player: m.id, missed: this.question?.suggest(this.usedIds, 3, this.d.rng) ?? [], out };
    this.phaseIn(TIMING.boom, () => {
      if (this.living.length <= 1) this.finish();
      else { this.holder = this.nextAlive(m.id)!.id; this.nextQuestion('round'); }
      this.flush();
    });
    this.touch(); this.flush();
  }

  private nextAlive(id: string): Member | undefined {
    const i = this.members.findIndex((m) => m.id === id), n = this.members.length;
    for (let k = 1; k <= n; k++) { const m = this.members[(i + k) % n]; if (m.alive && m.id !== id) return m; }
    return undefined;
  }

  private finish() {
    this.stopAll();
    this.phase = 'results'; this.boom = null; this.holder = null; this.heat = 0;
    const winner = this.living.length === 1 ? this.living[0] : [...this.living].sort((a, b) => b.hearts - a.hearts || b.stats.correct - a.stats.correct)[0] ?? null;
    this.results = this.summarise(winner);
    if (winner) this.fx.push({ t: 'win', player: winner.id });
    for (const m of this.members) { m.alive = false; m.ready = false; if (!m.connected && !m.left && !m.spectator) { this.d.clearTimeout(m.offline); m.offline = this.d.setTimeout(() => this.leave(m), TIMING.seatHold); } }
    this.d.onMatchEnd?.(this, this.results, this.d.now() - this.matchStart);
    if (this.quick) this.phaseIn(TIMING.quickResults, () => { this.toLobby(); this.flush(); });
    this.touch();
  }

  private summarise(winner: Member | null): Results {
    const ps = this.members.filter((m) => !m.spectator);
    const ranked = [...ps].sort((a, b) => (a === winner ? -1 : b === winner ? 1 : 0) || Number(b.alive) - Number(a.alive) || b.stats.outOrder - a.stats.outOrder);
    const top = <T>(f: (m: Member) => number | null) => ps.reduce<Member | null>((best, m) => { const v = f(m); if (v === null || v <= 0) return best; return !best || v > f(best)! ? m : best; }, null);
    const rare = top((m) => m.stats.bestTier), fast = top((m) => (m.stats.fastMs === null ? null : 1e9 - m.stats.fastMs)), bomb = top((m) => m.stats.explosions);
    return {
      winner: winner?.id ?? null,
      ranking: ranked.map((m, i) => ({ id: m.id, place: i + 1, correct: m.stats.correct, explosions: m.stats.explosions, wrong: m.stats.wrong + m.stats.repeats, bestTier: m.stats.bestTier, fastestMs: m.stats.fastMs })),
      totalCorrect: ps.reduce((n, m) => n + m.stats.correct, 0),
      rarest: rare && { player: rare.id, text: rare.stats.bestText, tier: rare.stats.bestTier as Tier, question: rare.stats.bestQuestion },
      fastest: fast && { player: fast.id, text: fast.stats.fastText, ms: fast.stats.fastMs! },
      mostExplosions: bomb && { player: bomb.id, count: bomb.stats.explosions },
      awards: giveAwards(ranked, winner),
    };
  }

  // ------------------------------------------------------------------ clocks and delivery

  private phaseIn(ms: number, fn: () => void) {
    this.d.clearTimeout(this.phaseTimer); this.phaseEnds = this.d.now() + ms;
    this.phaseTimer = this.d.setTimeout(() => { this.phaseTimer = null; fn(); }, ms);
  }
  private stopPhase() { this.d.clearTimeout(this.phaseTimer); this.phaseTimer = null; }
  private stopFuse() { this.d.clearTimeout(this.fuseTimer); this.d.clearTimeout(this.heatTimer); this.fuseTimer = this.heatTimer = null; }
  private stopAll() { this.stopFuse(); this.stopPhase(); this.paused = null; }

  private touch() {
    this.lastActivity = this.d.now();
    this.d.clearTimeout(this.idleTimer);
    this.idleTimer = this.closed ? null : this.d.setTimeout(() => (this.inMatch ? this.touch() : this.close()), TIMING.idleLobby);
  }
  private watchEmpty() {
    if (this.online.length) { this.d.clearTimeout(this.emptyTimer); this.emptyTimer = null; return; }
    if (!this.emptyTimer && !this.closed) this.emptyTimer = this.d.setTimeout(() => this.close(), this.members.some((m) => !m.left) || !this.members.length ? TIMING.emptyRoom : 0);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.stopAll();
    for (const t of [this.hostTimer, this.emptyTimer, this.idleTimer]) this.d.clearTimeout(t);
    for (const m of this.members) { this.d.clearTimeout(m.offline); if (m.connected) this.d.kicked?.(m, 'closed'); }
    this.d.onClose(this);
  }

  private flush() { const fx = this.fx; this.fx = []; if (!this.closed) this.d.sync(this, fx); }

  /** What everybody sees. `you` is filled in per recipient. */
  view(): Omit<RoomState, 'you'> {
    return {
      code: this.code, phase: this.phase, hostId: this.hostId, quick: this.quick, settings: this.settings,
      players: this.members.map((m): PlayerView => ({ id: m.id, name: m.name, avatar: m.avatar, connected: m.connected, spectator: m.spectator, hearts: m.hearts, progress: Math.min(100, m.progress), alive: m.alive, ready: m.ready, ...(m.left ? { left: true } : {}) })),
      round: this.round, question: this.question?.view ?? null, used: this.used, holder: this.holder, turn: this.turn, heat: this.heat,
      // a running fuse has no visible clock, only the other phases do
      phaseMs: this.phase !== 'play' && this.phaseTimer ? Math.max(0, this.phaseEnds - this.d.now()) : null,
      boom: this.boom, results: this.results,
    };
  }

  // ------------------------------------------------------------------ surviving a server restart

  snapshot() {
    return {
      v: 1 as const, code: this.code, quick: this.quick, settings: this.settings, hostId: this.hostId, phase: this.phase, round: this.round, holder: this.holder,
      history: this.history, topics: this.topics, banned: [...this.banned], nextId: this.nextId, outCount: this.outCount, results: this.results,
      members: this.members.map(({ offline, connected, lastSubmit, ...m }) => m),
    };
  }
  static restore(s: ReturnType<Room['snapshot']>, d: RoomDeps): Room {
    const r = new Room(s.code, d, s.settings, s.quick);
    Object.assign(r, { hostId: s.hostId, round: s.round, holder: s.holder, history: s.history, topics: s.topics, banned: new Set(s.banned), nextId: s.nextId, outCount: s.outCount, results: s.results });
    r.members = s.members.map((m) => ({ ...m, connected: false, offline: null, lastSubmit: 0 }));
    r.matchStart = d.now();
    const wasPlaying = s.phase === 'intro' || s.phase === 'play' || s.phase === 'boom';
    r.phase = wasPlaying ? 'intro' : s.phase;
    for (const m of r.members) if (!m.left) m.offline = d.setTimeout(() => r.leave(m), wasPlaying && m.alive ? TIMING.offlineOut : TIMING.seatHold);
    if (wasPlaying) {
      if (r.living.length <= 1) r.finish();
      else { if (!r.byId(r.holder)?.alive) r.holder = r.living[0].id; r.round--; r.nextQuestion('round'); r.phaseIn(TIMING.intro + 5000, () => r.light()); }
    }
    return r;
  }
}

export function cleanSettings(s: Settings, prev: Settings): Settings {
  const int = (v: unknown, lo: number, hi: number, d: number) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v as number)) : d);
  const levels = Array.isArray(s.levels) ? ([1, 2, 3] as const).filter((l) => s.levels.includes(l)) : [];
  return {
    maxPlayers: int(s.maxPlayers, LIMITS.minPlayers, LIMITS.maxPlayers, prev.maxPlayers),
    hearts: int(s.hearts, 1, LIMITS.maxHearts, prev.hearts),
    fuse: s.fuse in FUSE ? s.fuse : prev.fuse,
    levels: levels.length ? levels : prev.levels,
    topics: Array.isArray(s.topics) ? [...new Set(s.topics.filter((t) => typeof t === 'string' && /^[a-z]{2,16}$/.test(t)))].slice(0, 40) : prev.topics,
    rarity: s.rarity === 'off' || s.rarity === 'normal' || s.rarity === 'generous' ? s.rarity : prev.rarity,
    isPublic: typeof s.isPublic === 'boolean' ? s.isPublic : prev.isPublic,
    locked: typeof s.locked === 'boolean' ? s.locked : prev.locked,
  };
}

export function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const seconds = (ms: number) => (ms / 1000).toFixed(1);
const times = (n: number) => (n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : n <= 10 ? `${n} مرات` : `${n} مرة`);
const answers = (n: number) => (n === 1 ? 'إجابة واحدة' : n === 2 ? 'إجابتان' : n <= 10 ? `${n} إجابات` : `${n} إجابة`);

/** Everyone goes home with a title. Strongest claims are settled first; each title is given once. */
function giveAwards(ranked: Member[], winner: Member | null): Award[] {
  const out: Award[] = [], left = new Set(ranked);
  const give = (m: Member | null | undefined, mood: Mood, title: string, detail: string) => { if (m && left.delete(m)) out.push({ player: m.id, mood, title, detail }); };
  const best = (f: (m: Member) => number, min = 1) => { let b: Member | null = null, bv = 0; for (const m of left) { const v = f(m); if (v >= min && v > bv) { b = m; bv = v; } } return b; };
  give(winner, 'winner', 'آخر الصامدين', winner ? (winner.stats.explosions ? `نجا رغم ${winner.stats.explosions === 1 ? 'انفجار واحد' : winner.stats.explosions === 2 ? 'انفجارين' : `${winner.stats.explosions} انفجارات`}` : 'لم تنفجر في وجهه ولا مرة') : '');
  let m = best((x) => (x.stats.bestTier >= 4 ? x.stats.bestTier * 100 + x.stats.rare : 0));
  give(m, 'rare', 'صائد النوادر', `قال «${m?.stats.bestText}»`);
  m = best((x) => x.stats.explosions, 2);
  give(m, 'boom', 'مغناطيس القنابل', `انفجرت بين يديه ${times(m?.stats.explosions ?? 0)}`);
  m = best((x) => (x.stats.fastMs !== null && x.stats.fastMs < 4000 ? 1e6 - x.stats.fastMs : 0));
  give(m, 'fast', 'أسرع من الفتيل', `أجاب في ${seconds(m?.stats.fastMs ?? 0)} ثانية`);
  m = best((x) => x.stats.hot);
  give(m, 'nerves', 'أعصاب من حديد', `أنقذ نفسه في اللحظات الأخيرة ${times(m?.stats.hot ?? 0)}`);
  m = best((x) => x.stats.repeats, 2);
  give(m, 'echo', 'صدى الصوت', `كرر إجابات غيره ${times(m?.stats.repeats ?? 0)}`);
  m = best((x) => x.stats.wrong, 4);
  give(m, 'butter', 'محاولات لا تنتهي', `أخطأ ${times(m?.stats.wrong ?? 0)} ولم يستسلم`);
  m = best((x) => x.stats.correct, 4);
  give(m, 'brain', 'موسوعة متنقلة', `${answers(m?.stats.correct ?? 0)} صحيحة`);
  m = best((x) => (x.stats.correct >= 2 && !x.stats.wrong && !x.stats.repeats ? x.stats.correct : 0));
  give(m, 'steady', 'لا يخطئ', 'كل إجاباته صحيحة من أول محاولة');
  const spare: [Mood, string, (x: Member) => string][] = [
    ['peace', 'ضيف الشرف', (x) => (x.stats.correct ? `${answers(x.stats.correct)} صحيحة وابتسامة عريضة` : 'جاء من أجل الأجواء')],
    ['steady', 'خطوة بخطوة', (x) => (x.stats.correct ? `${answers(x.stats.correct)} صحيحة بهدوء` : 'يجمع قواه للجولة القادمة')],
    ['brain', 'مفكّر عميق', (x) => (x.stats.correct ? `فكّر طويلًا وأصاب ${times(x.stats.correct)}` : 'ما زال يفكر في السؤال الأول')],
    ['peace', 'صديق القنبلة', () => 'لا يحمل لها أي ضغينة'],
    ['nerves', 'هادئ وسط العاصفة', () => 'لم يرمش له جفن'],
    ['steady', 'سر الفريق', () => 'وجوده يكفي'],
    ['peace', 'بطل الجولة القادمة', () => 'هكذا يقول هو'],
    ['butter', 'ضحية لوحة المفاتيح', () => 'الإجابة كانت على طرف أصابعه'],
    ['peace', 'مشجع من الدرجة الأولى', () => 'شجّع الجميع بلا استثناء'],
  ];
  for (const x of [...left]) { const [mood, title, detail] = spare.shift()!; give(x, mood, title, detail(x)); }
  return out;
}
