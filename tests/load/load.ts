/**
 * Plays complete matches with many WebSocket clients and checks that the game never breaks its own rules.
 *   URL=http://127.0.0.1:3000 ROOMS=10 PLAYERS=10 SECONDS=120 npm run test:load
 */
import { randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { AVATARS, FUSE, type Ack, type AnswerReply, type ClientToServer, type Fx, type RoomState, type ServerToClient } from '../../shared/protocol';
import { normalize } from '../../shared/arabic';
import { freshAnswer } from '../answers';

const URL_ = process.env.URL ?? 'http://127.0.0.1:3000';
const ROOMS = Number(process.env.ROOMS ?? 10), PLAYERS = Number(process.env.PLAYERS ?? 6), SECONDS = Number(process.env.SECONDS ?? 60);
type Sock = Socket<ServerToClient, ClientToServer>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const problems = new Map<string, number>();
const problem = (what: string, detail = '') => { if (!problems.has(what)) console.error('  PROBLEM:', what, detail); problems.set(what, (problems.get(what) ?? 0) + 1); };
const latency: number[] = [];
const count = { answers: 0, accepted: 0, wrong: 0, used: 0, stale: 0, slow: 0, matches: 0, booms: 0, passes: 0, syncs: 0, disconnects: 0 };
let stopping = false;

const ask = <T>(run: (ack: (r: T) => void) => void, ms = 10000) => new Promise<T>((ok, no) => { const t = setTimeout(() => no(new Error('no reply within ' + ms + 'ms')), ms); run((r) => { clearTimeout(t); ok(r); }); });

/** What the room as a whole has shown; every client's view is checked against it. */
class RoomWatch {
  turns = new Map<string, string>(); // match:turn -> holder
  match = 0; seenStart = 0; changed = Date.now(); phase = ''; lastTurn = -1;
  constructor(readonly code: string) {}
  view(s: RoomState, first: boolean) {
    const where = `${this.code} phase=${s.phase} turn=${s.turn}`;
    if (first) {
      if (s.phase !== this.phase || s.turn !== this.lastTurn) this.changed = Date.now();
      if (s.phase === 'results' && this.phase !== 'results') {
        count.matches++;
        const alive = s.players.filter((p) => p.hearts > 0 && !p.spectator && !p.left); // hearts tell: the server clears `alive` once a match ends
        if (!s.results) problem('results phase without results', where);
        else if (!s.results.winner) problem('match ended without a winner', where);
        else if (alive.length !== 1 || alive[0].id !== s.results.winner) problem('winner is not the only survivor', where + ` alive=${alive.length}`);
      }
      this.phase = s.phase; this.lastTurn = s.turn;
    }
    for (const p of s.players) if (p.hearts < 0 || (p.alive && !p.spectator && s.phase !== 'lobby' && s.phase !== 'results' && p.hearts < 1)) problem('impossible heart count', `${where} hearts=${p.hearts}`);
    if (s.phase === 'play') {
      const h = s.players.filter((p) => p.id === s.holder);
      if (h.length !== 1) problem('bomb has no holder', where);
      else if (!h[0].alive || h[0].spectator) problem('bomb held by someone who is out', where);
      const key = `${s.round}:${s.question?.id}:${s.turn}`, seen = this.turns.get(key);
      if (seen && seen !== s.holder) problem('clients disagree about the holder', where);
      this.turns.set(key, s.holder ?? '');
      const texts = s.used.map((u) => normalize(u.text));
      if (new Set(texts).size !== texts.length) problem('an answer was accepted twice', where + ' ' + texts.join(','));
    }
    if (s.players.length > s.settings.maxPlayers + 20) problem('room over capacity', where);
  }
  stuck() {
    const f = FUSE.hot, idle = Date.now() - this.changed;
    const limit = this.phase === 'play' ? Math.max(f.max, f.grace) + 4000 : this.phase === 'intro' || this.phase === 'boom' ? 12000 : Infinity;
    if (idle > limit) { problem('room is stuck', `${this.code} ${this.phase} for ${(idle / 1000).toFixed(1)}s`); this.changed = Date.now(); }
  }
}

class Bot {
  sock: Sock; state: RoomState | null = null; busy = -1; lastTurn = -1; lastRound = -1;
  constructor(readonly name: string, readonly first: boolean, private watch: () => RoomWatch | null) {
    this.sock = io(URL_, { auth: { uid: randomUUID() }, transports: ['websocket'], forceNew: true });
    this.sock.on('sync', (s, fx) => this.onSync(s, fx));
    this.sock.on('disconnect', () => { if (!stopping) count.disconnects++; });
    this.sock.on('kicked', (k) => { if (!stopping) problem('kicked unexpectedly', k.reason); });
  }
  onSync(s: RoomState, fx: Fx[]) {
    count.syncs++;
    if (this.state && s.phase === 'play' && this.state.phase === 'play' && s.round === this.state.round && s.turn < this.state.turn) problem('turn went backwards', `${s.code} ${this.state.turn}->${s.turn}`);
    this.state = s;
    this.watch()?.view(s, this.first);
    if (this.first) for (const f of fx) { if (f.t === 'boom') count.booms++; if (f.t === 'pass') count.passes++; }
    if (s.phase === 'play' && s.holder === s.you && this.busy !== s.turn) { this.busy = s.turn; void this.play(s.turn); }
  }
  private async play(turn: number) {
    if (Math.random() < 0.12) return; // this one freezes and lets it blow
    await sleep(150 + Math.random() * 900);
    for (let tries = 0; tries < 8; tries++) {
      const s = this.state;
      if (stopping || !s || s.phase !== 'play' || s.holder !== s.you || s.turn !== turn || !s.question) return;
      const r = Math.random();
      const text = r < 0.1 ? 'كلمة بلا معنى زقفطر' : r < 0.18 && s.used.length ? s.used[0].text : freshAnswer(s.question.id, s.used.map((u) => u.text));
      if (!text) return;
      this.sock.emit('game:typing', { text: text.slice(0, 3) });
      const t0 = performance.now();
      const sends = [ask<AnswerReply>((ack) => this.sock.emit('game:answer', { text, turn }, ack))];
      if (Math.random() < 0.1) sends.push(ask<AnswerReply>((ack) => this.sock.emit('game:answer', { text, turn }, ack))); // impatient double tap
      const replies = await Promise.all(sends).catch(() => { problem('answer got no reply', s.code); return [] as AnswerReply[]; });
      if (!replies.length) return;
      latency.push(performance.now() - t0);
      if (replies.filter((x) => x.ok).length > 1) problem('double tap counted twice', s.code);
      count.answers++;
      const best = replies.find((x) => x.ok) ?? replies[0];
      if (best.ok) { count.accepted++; return; }
      count[best.why === 'used' ? 'used' : best.why === 'stale' ? 'stale' : best.why === 'slow' ? 'slow' : 'wrong']++;
      if (r >= 0.18 && best.why === 'wrong') problem('a listed answer was rejected', `${s.question.id}: ${text}`);
      await sleep(200 + Math.random() * 500);
    }
  }
}

async function room(i: number): Promise<{ bots: Bot[]; watch: RoomWatch }> {
  let watch: RoomWatch | null = null;
  const bots = Array.from({ length: PLAYERS }, (_, k) => new Bot(`لاعب ${k + 1}`, k === 0, () => watch));
  const profile = (k: number) => ({ name: `لاعب ${k + 1}`, avatar: AVATARS[k % AVATARS.length] });
  const made = await ask<Ack<{ code: string }>>((ack) => bots[0].sock.emit('room:create', { ...profile(0), settings: { fuse: 'hot', hearts: 1 + (i % 2), maxPlayers: 10, levels: [1, 2, 3], isPublic: false } }, ack), 30000);
  if (!made.ok) throw new Error('create: ' + made.error);
  watch = new RoomWatch(made.code);
  for (let k = 1; k < PLAYERS; k++) {
    const j = await ask<Ack<{ code: string }>>((ack) => bots[k].sock.emit('room:join', { ...profile(k), code: made.code }, ack));
    if (!j.ok) throw new Error('join: ' + j.error);
  }
  const started = await ask<Ack>((ack) => bots[0].sock.emit('room:start', ack));
  if (!started.ok) throw new Error('start: ' + started.error);
  return { bots, watch };
}

async function health(): Promise<any> { try { return await (await fetch(URL_ + '/healthz')).json(); } catch { return null; } }
const pct = (p: number) => { const s = [...latency].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1) : '-'; };

console.log(`${ROOMS} rooms x ${PLAYERS} players for ${SECONDS}s against ${URL_}`);
const rooms: Awaited<ReturnType<typeof room>>[] = [];
for (let i = 0; i < ROOMS; i += 5) {
  const made = await Promise.allSettled(Array.from({ length: Math.min(5, ROOMS - i) }, (_, k) => room(i + k)));
  for (const m of made) if (m.status === 'fulfilled') rooms.push(m.value); else problem('room could not be set up', String(m.reason));
}
const end = Date.now() + SECONDS * 1000;
while (Date.now() < end) {
  await sleep(500);
  for (const { bots, watch } of rooms) {
    watch.stuck();
    const views = new Set(bots.map((b) => (b.state ? `${b.state.phase}:${b.state.turn}:${b.state.holder}` : 'none')));
    if (views.size > 1) { await sleep(400); const again = new Set(bots.map((b) => (b.state ? `${b.state.phase}:${b.state.round}` : 'none'))); if (again.size > 1 && Date.now() - watch.changed > 1500) problem('clients drifted apart', watch.code + ' ' + [...again].join(' | ')); }
    if (bots[0].state?.phase === 'results' && Date.now() - watch.changed > 700) { const s = await ask<Ack>((ack) => bots[0].sock.emit('room:start', ack)).catch(() => null); if (s && !s.ok) problem('rematch refused', s.error); }
  }
}
const h = await health();
stopping = true;
for (const { bots } of rooms) for (const b of bots) b.sock.disconnect();
console.log(JSON.stringify({ players: rooms.length * PLAYERS, ...count, latencyMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1) }, health: h }, null, 2));
if (problems.size) { console.error('FAILED', Object.fromEntries(problems)); process.exit(1); }
if (!count.matches) { console.error('FAILED: no match finished, run it for longer'); process.exit(1); }
console.log('All rules held.');
process.exit(0);
