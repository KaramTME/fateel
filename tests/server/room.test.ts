import { describe, expect, it } from 'vitest';
import { FUSE, type Fx, type Settings } from '../../shared/protocol';
import type { Tier } from '../../shared/content';
import { Room, TIMING, type LiveQuestion, type Member, type RoomDeps } from '../../server/src/room';

/** A clock we turn by hand. */
class Clock {
  t = 0; private id = 0; private q = new Map<number, { at: number; fn: () => void }>();
  now = () => this.t;
  set = (fn: () => void, ms: number) => { this.q.set(++this.id, { at: this.t + ms, fn }); return this.id; };
  clear = (id: unknown) => { this.q.delete(id as number); };
  run(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const next = [...this.q].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      this.q.delete(next[0]); this.t = Math.max(this.t, next[1].at); next[1].fn();
    }
    this.t = end;
  }
  get pending() { return this.q.size; }
}
/** Any "a<number>" is right; "r<number>" is a legendary answer. */
const question = (n: number, size = 500, tier: Tier = 1): LiveQuestion => ({
  view: { id: 'q' + n, text: 'سؤال ' + n, topic: 't' + (n % 5), level: 1 }, size,
  check: (raw, used) => {
    if (raw === 'قريب') return { status: 'close' };
    if (raw === 'محمد') return { status: 'ambiguous' };
    if (!/^[ar]\d+$/.test(raw)) return { status: 'wrong' };
    const answer = { id: raw, text: raw, tier: (raw[0] === 'r' ? 6 : tier) as Tier };
    return { status: used.has(raw) ? 'used' : 'ok', answer };
  },
  tier: (_id, t) => t, suggest: () => ['س', 'ص', 'ع'],
});

function setup(n = 3, settings: Partial<Settings> = {}, opt: { size?: number; seed?: number; quick?: boolean } = {}) {
  const c = new Clock(); let seed = opt.seed ?? 7, qn = 0; const fx: Fx[] = []; const states: unknown[] = []; let closed = false; const kicked: string[] = [];
  const picks: string[][] = [];
  const d: RoomDeps = {
    now: c.now, setTimeout: c.set, clearTimeout: c.clear,
    rng: () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646,
    pick: (r) => { picks.push([...r.history]); return question(++qn, opt.size); },
    sync: (r, f) => { fx.push(...f); states.push(r.view()); }, onClose: () => { closed = true; }, kicked: (m, r) => kicked.push(m.id + r),
  };
  const room = new Room('BCDF', d, settings, opt.quick);
  const people: Member[] = [];
  for (let i = 0; i < n; i++) { const r = room.join('uid' + i, { name: 'لاعب' + i, avatar: 'crab' }); if (!r.ok) throw new Error(r.error); people.push(r.member); }
  let k = 0;
  const holder = () => room.byId(room.holder)!;
  const good = (text = 'a' + ++k) => { c.run(TIMING.submitGap); return room.answer(holder(), text, room.turn); };
  const start = () => { expect(room.start(room.byId(room.hostId)!)).toBeNull(); c.run(TIMING.intro); expect(room.phase).toBe('play'); };
  /** Lets the bomb go off and moves on to the next phase. Returns how long the holder had. */
  const blow = () => { const t0 = c.t; while (room.phase === 'play') c.run(10); return c.t - t0; };
  return { c, room, people, holder, good, start, blow, fx, states, picks, kicked, isClosed: () => closed };
}

describe('lobby', () => {
  it('needs two connected players and only the host may start', () => {
    const { room, people } = setup(1);
    expect(room.start(people[0])).toBe('need_players');
    const b = room.join('uidB', { name: 'ب', avatar: 'eel' }); if (!b.ok) throw 0;
    expect(room.start(b.member)).toBe('not_host');
    expect(room.start(people[0])).toBeNull();
  });
  it('seats ten, sends the eleventh to the stands, and keeps names apart', () => {
    const { room } = setup(10);
    const r = room.join('x', { name: 'لاعب0', avatar: 'crab' }); if (!r.ok) throw 0;
    expect(r.member.spectator).toBe(true); expect(r.member.name).not.toBe('لاعب0');
  });
  it('lock, kick and ban', () => {
    const { room, people, kicked } = setup(3);
    expect(room.kick(people[1], people[2].id)).toBe('not_host');
    expect(room.kick(people[0], people[2].id)).toBeNull();
    expect(kicked).toEqual([people[2].id + 'kicked']);
    expect(room.join('uid2', { name: 'عائد', avatar: 'crab' })).toEqual({ ok: false, error: 'kicked' });
    room.update(people[0], { locked: true });
    expect(room.join('new', { name: 'جديد', avatar: 'crab' })).toEqual({ ok: false, error: 'locked' });
    expect(room.join('uid1', { name: 'لاعب1', avatar: 'crab' }).ok).toBe(true); // already inside
  });
  it('cleans hostile settings', () => {
    const { room, people } = setup(2);
    room.update(people[0], { hearts: 99, maxPlayers: 1, fuse: 'x' as never, levels: [] as never, topics: ['geo', '<b>'], rarity: 4 as never });
    expect(room.settings).toMatchObject({ hearts: 5, maxPlayers: 2, fuse: 'normal', levels: [1, 2], topics: ['geo'], rarity: 'normal' });
  });
});

describe('the fuse', () => {
  it('lasts 10–30 s when nobody answers, and differs between rounds', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) { const s = setup(2, {}, { seed: seed * 977 }); s.start(); const ms = s.blow(); seen.add(Math.round(ms / 500)); expect(ms).toBeGreaterThanOrEqual(FUSE.normal.min); expect(ms).toBeLessThanOrEqual(FUSE.normal.max + 10); }
    expect(seen.size).toBeGreaterThan(12);
  });
  it('is not reset by passing: quick passes still end within the original fuse plus the grace', () => {
    const s = setup(3); s.start();
    const t0 = s.c.t; let passes = 0;
    while (s.c.t - t0 < 9000) { expect(s.good().ok).toBe(true); passes++; s.c.run(400); }
    expect(passes).toBeGreaterThan(10);
    s.blow();
    expect(s.c.t - t0).toBeLessThanOrEqual(FUSE.normal.max + 10);
  });
  it('always leaves the receiver at least 8 s, and exactly that when it was about to go', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const probe = setup(2, {}, { seed: seed * 31 }); probe.start(); const full = probe.blow();
      const s = setup(2, {}, { seed: seed * 31 }); s.start();
      s.c.run(full - 300); expect(s.good().ok).toBe(true);
      const got = s.blow(); expect(got).toBeGreaterThanOrEqual(FUSE.normal.grace); expect(got).toBeLessThanOrEqual(FUSE.normal.grace + 10);
    }
  });
  it('heat only rises, and nothing sent to clients mentions the time left', () => {
    const s = setup(3); s.start(); s.good(); s.blow();
    const heats = s.fx.filter((f) => f.t === 'heat').map((f) => (f as { level: number }).level);
    expect(heats).toEqual([...heats].sort()); expect(heats.at(-1)).toBe(3);
    const wire = JSON.stringify(s.states);
    expect(wire).not.toMatch(/deadline|fuseMs|heatAt|paused/);
    for (const st of s.states as { phase: string; phaseMs: number | null }[]) if (st.phase === 'play') expect(st.phaseMs).toBeNull();
  });
});

describe('answers', () => {
  it('a right answer passes the bomb to the next seat', () => {
    const s = setup(4); s.start();
    const order = s.room.members.map((m) => m.id), i = order.indexOf(s.room.holder!);
    s.good(); expect(s.room.holder).toBe(order[(i + 1) % 4]);
    s.good(); expect(s.room.holder).toBe(order[(i + 2) % 4]);
  });
  it('double submissions and answers for an old turn are ignored', () => {
    const s = setup(3); s.start();
    const h = s.holder(), turn = s.room.turn; s.c.run(100);
    expect(s.room.answer(h, 'a1', turn).ok).toBe(true);
    expect(s.room.answer(h, 'a2', turn)).toEqual({ ok: false, why: 'stale' });
    expect(s.room.answer(h, 'a2', s.room.turn)).toEqual({ ok: false, why: 'stale' }); // no longer the holder
    expect(s.room.used.length).toBe(1);
  });
  it('when everyone sends at the same instant only the holder counts', () => {
    const s = setup(10); s.start(); s.c.run(100);
    const h = s.holder(), turn = s.room.turn;
    const oks = s.room.members.map((m, i) => [m, s.room.answer(m, 'a' + i, turn)] as const).filter(([, r]) => r.ok);
    expect(oks.length).toBe(1); expect(oks[0][0]).toBe(h);
  });
  it('says who already used an answer, and allows retries', () => {
    const s = setup(2); s.start(); const first = s.holder(); s.good('a5');
    expect(s.good('a5')).toEqual({ ok: false, why: 'used', by: first.id, text: 'a5' });
    expect(s.good('خطأ')).toMatchObject({ ok: false, why: 'wrong', canReport: true });
    expect(s.good('قريب')).toMatchObject({ why: 'close' }); expect(s.good('محمد')).toMatchObject({ why: 'ambiguous', canReport: false });
    expect(s.good('a6').ok).toBe(true);
  });
  it('hides rejected text in public rooms', () => {
    const a = setup(2, { isPublic: true }); a.start(); a.good('كلام'); expect(a.fx.find((f) => f.t === 'wrong')).toMatchObject({ text: undefined });
    const b = setup(2); b.start(); b.good('كلام'); expect(b.fx.find((f) => f.t === 'wrong')).toMatchObject({ text: 'كلام' });
  });
  it('an answer after the fuse ran out does not count', () => {
    const s = setup(2); s.start(); const h = s.holder(), turn = s.room.turn; s.blow();
    expect(s.room.answer(h, 'a1', turn)).toEqual({ ok: false, why: 'stale' });
  });
  it('replaces a question that is running out without resetting the fuse or the holder', () => {
    const s = setup(2, {}, { size: 8 }); s.start(); let i = 0;
    while (s.room.phase === 'play' && i < 20) { s.good(); i++; }
    expect(s.room.phase).toBe('intro'); expect(s.fx.at(-1)).toEqual({ t: 'newQuestion', reason: 'exhausted' });
    const h = s.room.holder; expect(s.room.used).toEqual([]); s.c.run(TIMING.intro);
    expect(s.room.phase).toBe('play'); expect(s.room.holder).toBe(h);
    expect(s.blow()).toBeGreaterThanOrEqual(FUSE.normal.grace - 10);
    expect(s.holder().hearts).toBe(2);
  });
});

describe('hearts', () => {
  it('an explosion costs one heart, brings a new question and moves on to the next player', () => {
    const s = setup(3); s.start(); const h = s.holder(), q = s.room.question!.view.id;
    s.blow(); expect(h.hearts).toBe(2); expect(s.room.phase).toBe('boom'); expect(s.room.boom).toMatchObject({ player: h.id, out: false, missed: ['س', 'ص', 'ع'] });
    s.c.run(TIMING.boom); expect(s.room.phase).toBe('intro'); expect(s.room.question!.view.id).not.toBe(q); expect(s.room.holder).not.toBe(h.id);
    expect(s.picks.at(-1)).toContain(q);
  });
  it('rare answers fill the meter and a full meter becomes a heart', () => {
    const s = setup(2); s.start(); const h = s.holder(); s.good('r1');
    expect(h.hearts).toBe(4); expect(h.progress).toBe(0); expect(s.fx).toContainEqual({ t: 'heart', player: h.id });
  });
  it('with all five hearts the full meter waits until one is lost', () => {
    const s = setup(2, { hearts: 5 }); s.start(); const h = s.holder(); s.good('r1');
    expect(h.hearts).toBe(5); expect(h.progress).toBe(100);
    s.good(); s.room.holder === h.id && s.blow();
    expect(h.stats.explosions).toBe(1); expect(h.hearts).toBe(5); expect(h.progress).toBe(0);
  });
  it('rewards can be generous or off', () => {
    const a = setup(2, { rarity: 'off' }); a.start(); const x = a.holder(); a.good('r1'); expect([x.hearts, x.progress]).toEqual([3, 0]);
    const b = setup(2, { rarity: 'generous' }); b.start(); const y = b.holder(); b.good('a1'); expect(y.progress).toBe(6);
  });
  it('plays down to one survivor, with places and one award each', () => {
    const s = setup(5); s.start(); let guard = 0;
    while (s.room.phase !== 'results' && guard++ < 20000) { if (s.room.phase === 'play') { s.good(); s.blow(); } s.c.run(50); }
    const r = s.room.results!;
    expect(s.room.phase).toBe('results'); expect(r.ranking.map((x) => x.place)).toEqual([1, 2, 3, 4, 5]); expect(r.winner).toBe(r.ranking[0].id);
    expect(new Set(r.awards.map((a) => a.player)).size).toBe(5); expect(new Set(r.awards.map((a) => a.title)).size).toBe(5);
    expect(r.totalCorrect).toBeGreaterThan(5); expect(r.mostExplosions!.count).toBe(3);
  });
  it('ten players finish a whole match and rematch at once, without repeating questions', () => {
    const s = setup(10, { hearts: 1 }); const play = () => { let g = 0; while (s.room.phase !== 'results' && g++ < 5000) s.c.run(200); };
    s.start(); play(); expect(s.room.phase).toBe('results');
    s.start(); expect(s.room.members.every((m) => m.hearts === 1 && m.alive)).toBe(true); play();
    const all = s.picks.at(-1)!; expect(new Set(all).size).toBe(all.length);
  });
});

describe('rematch', () => {
  const finish = (s: ReturnType<typeof setup>) => { let g = 0; while (s.room.phase !== 'results' && g++ < 5000) s.c.run(200); };
  it('starts by itself when everyone is ready, or 10 s after everyone but the host', () => {
    const s = setup(3, { hearts: 1 }); s.start(); finish(s);
    s.room.members.forEach((m) => s.room.ready(m)); expect(s.room.phase).toBe('intro');
    finish(s); s.room.members.filter((m) => m.id !== s.room.hostId).forEach((m) => s.room.ready(m));
    expect(s.room.phase).toBe('results'); s.c.run(TIMING.readyStart); expect(s.room.phase).toBe('intro');
  });
  it('late joiners watch, then play in the next match; the host can bring everyone back to the lobby', () => {
    const s = setup(2, { hearts: 1 }); s.start();
    const late = s.room.join('late', { name: 'متأخر', avatar: 'eel' }); if (!late.ok) throw 0; expect(late.member.spectator).toBe(true);
    finish(s); expect(s.room.lobby(s.room.byId(s.room.hostId)!)).toBeNull(); expect(s.room.phase).toBe('lobby'); expect(late.member.spectator).toBe(false);
    s.start(); expect(late.member.alive).toBe(true);
  });
  it('quick rooms run themselves', () => {
    const s = setup(1, {}, { quick: true }); s.c.run(60_000); expect(s.room.phase).toBe('lobby');
    s.room.join('b', { name: 'ب', avatar: 'crab' }); s.c.run(TIMING.quickLobby); expect(s.room.phase).toBe('intro');
    finish(s); s.c.run(TIMING.quickResults); expect(s.room.phase).toBe('lobby'); s.c.run(TIMING.quickLobby); expect(s.room.phase).toBe('intro');
  });
});

describe('connections', () => {
  it('a player who returns keeps their seat, hearts and meter', () => {
    const s = setup(3); s.start(); const h = s.holder(); s.good('a1'); const before = [h.hearts, h.progress, h.id];
    s.room.disconnect(h); s.c.run(5000); const r = s.room.join('uid' + s.people.indexOf(h), { name: h.name, avatar: 'crab' }); if (!r.ok) throw 0;
    expect([r.member.hearts, r.member.progress, r.member.id]).toEqual(before); expect(r.member.connected).toBe(true); expect(r.member.alive).toBe(true);
  });
  it('an absent holder does not hold everyone up, and is out after 45 s', () => {
    const s = setup(3, { fuse: 'calm' }); s.start(); const h = s.holder(); s.room.disconnect(h);
    expect(s.blow()).toBeLessThanOrEqual(TIMING.offlineFuse + 10); expect(h.hearts).toBe(2);
    s.c.run(TIMING.offlineOut); expect(h.left).toBe(true); expect(h.alive).toBe(false); expect(s.room.living.length).toBe(2);
  });
  it('leaving with the bomb hands it on, unharmed and with the full grace', () => {
    const s = setup(3); s.start(); const h = s.holder(), t = s.room.turn; s.room.leave(h);
    expect(s.room.holder).not.toBe(h.id); expect(s.room.turn).toBe(t + 1); expect(s.holder().hearts).toBe(3); expect(s.blow()).toBeGreaterThanOrEqual(FUSE.normal.grace);
  });
  it('when only one is left the match ends', () => {
    const s = setup(2); s.start(); const stay = s.room.members.find((m) => m.id !== s.room.holder)!; s.room.leave(s.holder());
    expect(s.room.phase).toBe('results'); expect(s.room.results!.winner).toBe(stay.id);
  });
  it('everyone vanishing never leaves a room stuck', () => {
    const s = setup(4); s.start(); s.people.forEach((m) => s.room.disconnect(m)); s.c.run(TIMING.offlineOut + TIMING.seatHold + TIMING.emptyRoom + 60_000);
    expect(s.isClosed()).toBe(true); expect(s.c.pending).toBe(0);
  });
  it('host duties move on 8 s after a drop in a match, at once on leaving, and can be handed over', () => {
    const s = setup(3); s.start(); const host = s.room.byId(s.room.hostId)!; s.room.disconnect(host); s.c.run(TIMING.hostGraceMatch - 1); expect(s.room.hostId).toBe(host.id);
    s.c.run(1); expect(s.room.hostId).not.toBe(host.id); s.room.connect(host); expect(s.room.hostId).not.toBe(host.id);
    const now = s.room.byId(s.room.hostId)!; expect(s.room.transferHost(host, host.id)).toBe('not_host'); expect(s.room.transferHost(now, host.id)).toBeNull(); expect(s.room.hostId).toBe(host.id);
    s.room.leave(host); expect(s.room.hostId).not.toBe(host.id);
  });
  it('a host who pops out to WhatsApp for a moment stays host', () => {
    const s = setup(2); s.room.disconnect(s.people[0]); s.c.run(15_000); s.room.connect(s.people[0]); s.c.run(60_000); expect(s.room.hostId).toBe(s.people[0].id);
  });
  it('survives a restart in the middle of a match', () => {
    const s = setup(3); s.start(); s.good(); const h = s.holder(); s.blow();
    const saved = JSON.parse(JSON.stringify(s.room.snapshot())); const c = new Clock(); let n = 100;
    const r = Room.restore(saved, { now: c.now, setTimeout: c.set, clearTimeout: c.clear, rng: () => 0.5, pick: () => question(++n), sync: () => {}, onClose: () => {} });
    for (let i = 0; i < 3; i++) expect(r.join('uid' + i, { name: 'لاعب' + i, avatar: 'crab' }).ok).toBe(true);
    expect(r.byId(h.id)!.hearts).toBe(2); c.run(TIMING.intro + 5000); expect(r.phase).toBe('play');
  });
});
