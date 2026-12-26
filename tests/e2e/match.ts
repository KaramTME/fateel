/**
 * Real browsers playing real matches. Every player has a separate browser context (own storage, own socket).
 *   npm run test:e2e                      starts nothing: point URL at a running server (default http://127.0.0.1:3000)
 *   URL=https://game.example npm run test:e2e
 *   ONLY=ten,rematch npm run test:e2e     run some scenarios
 */
import { existsSync, mkdirSync } from 'node:fs';
import { chromium, devices, type Browser, type BrowserContext, type Page } from 'playwright';
import type { RoomState } from '../../shared/protocol';
import { freshAnswer } from '../answers';

const URL_ = (process.env.URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const SHOTS = process.env.SHOTS ?? '/tmp/e2e';
const local = '/opt/pw-browsers/chromium';
const executablePath = process.env.CHROMIUM ?? (existsSync(local) ? local : undefined);
mkdirSync(SHOTS, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const IGNORED = /favicon|net::ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|WebSocket connection .* failed|vibrat|autoplay|AudioContext/i;

const DESKTOP = { viewport: { width: 1280, height: 800 } };
const IPHONE = { ...devices['iPhone 14'], defaultBrowserType: undefined };
const ANDROID = { ...devices['Pixel 7'], defaultBrowserType: undefined };
const KINDS = [DESKTOP, IPHONE, ANDROID];

class Player {
  state: RoomState | null = null; errors: string[] = []; syncs = 0;
  constructor(readonly name: string, readonly ctx: BrowserContext, readonly page: Page) {
    page.on('websocket', (ws) => ws.on('framereceived', (f) => {
      const t = typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8');
      const m = t.match(/^42(\[.*)$/s); if (!m) return;
      try { const [ev, s] = JSON.parse(m[1]); if (ev === 'sync') { this.state = s; this.syncs++; } } catch { /* not ours */ }
    }));
    page.on('pageerror', (e) => this.errors.push('page: ' + e.message));
    page.on('console', (c) => { if (c.type() === 'error' && !IGNORED.test(c.text())) this.errors.push('console: ' + c.text()); });
  }
  id = (t: string) => this.page.getByTestId(t);
  shot = (n: string) => this.page.screenshot({ path: `${SHOTS}/${n}.png` });
  get me() { return this.state?.players.find((p) => p.id === this.state!.you); }
  async wait(what: string, test: (s: RoomState) => boolean, ms = 15000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (this.state && test(this.state)) return this.state; await sleep(40); }
    throw new Error(`${this.name}: timed out waiting for ${what} (phase=${this.state?.phase} turn=${this.state?.turn} players=${this.state?.players.length})`);
  }
  async answer(text: string) { await this.id('answer-input').fill(text); await this.id('answer-input').press('Enter'); }
}

let browser: Browser;
let everyone: Player[] = [];
async function player(name: string, kind: object = DESKTOP, path = '/'): Promise<Player> {
  const ctx = await browser.newContext({ locale: 'ar', ...kind });
  const p = new Player(name, ctx, await ctx.newPage());
  everyone.push(p);
  await p.page.goto(URL_ + path, { waitUntil: 'load', timeout: 90000 });
  return p;
}
async function host(name: string, kind?: object) {
  const p = await player(name, kind);
  await p.id('name-input').fill(name);
  await p.id('create-room').click();
  const s = await p.wait('the lobby', (x) => x.phase === 'lobby');
  return { p, code: s.code };
}
async function join(name: string, code: string, kind?: object) {
  const p = await player(name, kind, `/room/${code}`);
  await p.id('name-input').fill(name);
  await p.id('join-submit').click();
  await p.wait('joining the room', (x) => x.code === code);
  return p;
}
const assert = (ok: unknown, what: string) => { if (!ok) throw new Error('expected: ' + what); };
const holder = (ps: Player[]) => { const h = ps[0].state?.holder; return ps.find((p) => p.state?.you === h); };

/** Everyone answers properly except those named in `freeze`, until `done` says stop. */
async function play(ps: Player[], done: (s: RoomState) => boolean, opt: { freeze?: Set<string>; ms?: number } = {}) {
  const end = Date.now() + (opt.ms ?? 240000); let last = ''; let answered = 0;
  while (Date.now() < end) {
    const s = ps[0].state!;
    if (done(s)) return answered;
    const h = holder(ps);
    if (s.phase === 'play' && h && h.state?.phase === 'play' && h.state.turn === s.turn && !opt.freeze?.has(h.name) && s.question) {
      const key = s.round + ':' + s.question.id + ':' + s.turn;
      if (key !== last) {
        const a = freshAnswer(s.question.id, s.used.map((u) => u.text), 0.05);
        if (a) { await h.answer(a); last = key; answered++; }
        // pace like a person, and let some bombs go off
        for (let i = 0; i < 25 && ps[0].state!.turn === s.turn && ps[0].state!.phase === 'play'; i++) await sleep(40);
        if (ps[0].state!.turn === s.turn && ps[0].state!.phase === 'play') last = ''; // not accepted: try another
      }
    }
    await sleep(60);
  }
  throw new Error(`match did not get there in time (phase=${ps[0].state?.phase} round=${ps[0].state?.round})`);
}
const start = async (h: Player) => { await h.id('start-game').click(); await h.wait('the first question', (s) => s.phase === 'play', 20000); };

/** Shortens a ten-player match: the host turns hearts down to one in the lobby settings. */
async function oneHeart(h: Player) {
  const tab = h.page.getByRole('tab', { name: 'الإعدادات' });
  if (await tab.count()) await tab.click(); // phones keep the settings in a tab
  const less = h.page.getByRole('button', { name: /القلوب.*أقل/ });
  for (let i = 0; i < 4 && h.state!.settings.hearts > 1; i++) { await less.click(); await sleep(400); }
  assert(h.state!.settings.hearts === 1, 'the host can change hearts');
}

const scenarios: Record<string, () => Promise<string>> = {
  async rematch() {
    const { p: a, code } = await host('سالم');
    assert((await a.id('room-code').innerText()).replace(/\s/g, '').includes(code), 'the code is shown in the lobby');
    await a.shot('01-lobby-desktop');
    const b = await join('ليلى', code, IPHONE);
    await a.wait('two players', (s) => s.players.length === 2);
    await b.shot('02-lobby-iphone');
    await start(a);
    assert((await a.id('question').innerText()).trim() === (await b.id('question').innerText()).trim(), 'both see the same question');
    await a.shot('03-play-desktop'); await b.shot('04-play-iphone');
    let total = 0;
    for (let m = 1; m <= 3; m++) {
      total += await play([a, b], (s) => s.phase === 'results', { freeze: new Set(m === 2 ? ['سالم'] : ['ليلى']) });
      const r = (await b.wait('results on the other phone', (s) => s.phase === 'results')).results!;
      assert(r.winner, 'there is a winner');
      assert(a.state!.players.find((p) => p.id === r.winner)!.name === (m === 2 ? 'ليلى' : 'سالم'), 'the survivor won');
      await a.id('results').waitFor(); await b.id('results').waitFor();
      if (m === 1) { await sleep(1200); await a.shot('05-results-desktop'); await b.shot('06-results-iphone'); }
      if (m < 3) { await a.id('rematch').click(); await a.wait('the rematch', (s) => s.phase === 'intro' || s.phase === 'play'); assert(a.state!.players.every((p) => p.hearts === a.state!.settings.hearts), 'hearts are back to full'); await b.wait('the rematch', (s) => s.phase === 'play'); }
    }
    return `3 matches in one room, ${total} answers`;
  },
  async ten() {
    const { p: a, code } = await host('مريم', ANDROID);
    const ps = [a];
    for (let i = 1; i < 10; i++) ps.push(await join('لاعب ' + (i + 1), code, KINDS[i % 3]));
    await a.wait('ten players', (s) => s.players.length === 10);
    await a.shot('10-lobby-ten-android');
    await oneHeart(a);
    await start(a);
    await play(ps, (s) => s.turn >= 12 || s.players.filter((p) => !p.alive).length > 0, { ms: 60000 });
    await ps[3].shot('11-ten-desktop'); await ps[1].shot('12-ten-iphone'); await ps[2].shot('13-ten-android');
    await sleep(300);
    const seen = new Set(ps.map((p) => `${p.state!.round}:${p.state!.phase}:${p.state!.turn}:${p.state!.holder}`));
    assert(seen.size === 1, 'all ten agree: ' + [...seen].join(' | '));
    await play(ps, (s) => s.phase === 'results', { freeze: new Set(ps.slice(1).map((p) => p.name)), ms: 700000 });
    await a.shot('14-results-ten-android');
    return 'ten mixed devices, full match';
  },
  async tworooms() {
    const [x, y] = await Promise.all([host('نور'), host('عمر')]);
    assert(x.code !== y.code, 'codes differ');
    const [x2, y2] = await Promise.all([join('هند', x.code), join('زيد', y.code)]);
    await Promise.all([start(x.p), start(y.p)]);
    await Promise.all([play([x.p, x2], (s) => s.used.length >= 3 || s.round > 1, { ms: 60000 }), play([y.p, y2], (s) => s.used.length >= 3 || s.round > 1, { ms: 60000 })]);
    assert(!x.p.state!.players.some((p) => ['عمر', 'زيد'].includes(p.name)), 'rooms do not leak into each other');
    return `${x.code} and ${y.code} independent`;
  },
  async race() {
    const { p: a, code } = await host('كريم'); const b = await join('دانة', code, ANDROID);
    await start(a);
    for (let i = 0; i < 4; i++) {
      const s = await a.wait('a turn', (x) => x.phase === 'play', 30000);
      const h = holder([a, b])!, o = h === a ? b : a; const text = freshAnswer(s.question!.id, s.used.map((u) => u.text), 0.02)!;
      await Promise.all([h.answer(text), o.answer(text)]); // both press Enter together
      await sleep(700);
      const n = a.state!; if (n.round !== s.round || n.phase !== 'play') continue;
      const texts = n.used.map((u) => u.text); assert(new Set(texts).size === texts.length, 'the answer counted once: ' + texts.join('، '));
    }
    return 'simultaneous submissions counted once';
  },
  async refresh() {
    const { p: a, code } = await host('طارق'); const b = await join('سلمى', code, IPHONE);
    await start(a);
    await play([a, b], (s) => s.players.some((p) => p.hearts < s.settings.hearts), { freeze: new Set(['سلمى']), ms: 90000 });
    const before = b.me!;
    b.state = null; await b.page.reload();
    const s = await b.wait('coming back after refresh', (x) => x.code === code, 15000);
    const after = s.players.find((p) => p.id === s.you)!;
    assert(after.id === before.id && after.name === before.name, 'same seat'); assert(after.hearts <= before.hearts && after.hearts > 0, 'same hearts');
    assert(s.players.length === 2, 'no ghost player');
    await b.shot('20-after-refresh-iphone');
    return `seat kept, ${after.hearts} hearts`;
  },
  async offline() {
    const { p: a, code } = await host('ياسر'); const b = await join('ريم', code, ANDROID);
    await start(a);
    const id = b.me!.id;
    await b.ctx.setOffline(true);
    await b.page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await a.wait('noticing the drop', (s) => s.players.some((p) => p.id === id && !p.connected) || s.phase === 'results', 60000);
    await b.shot('21-offline-android');
    await b.ctx.setOffline(false);
    await a.wait('the player is back', (s) => s.players.some((p) => p.id === id && p.connected), 30000);
    const n = b.syncs; await a.wait('the match goes on', (s) => s.phase !== 'lobby'); await sleep(1500);
    assert(b.syncs > 0 && b.syncs >= n, 'the returning player gets updates'); assert(b.me!.id === id, 'same identity');
    return 'dropped, returned, same seat';
  },
  async migrate() {
    const { p: a, code } = await host('فادي'); const b = await join('جود', code); const c = await join('سارة', code, IPHONE);
    const old = a.state!.hostId;
    await a.ctx.close();
    const s = await b.wait('a new host', (x) => x.hostId !== old, 45000);
    const h = [b, c].find((p) => p.state!.you === s.hostId)!;
    assert(h, 'the new host is someone who is here');
    await h.id('start-game').waitFor(); await start(h);
    return h.name + ' took over and started';
  },
  async leaver() {
    const { p: a, code } = await host('بدر'); const b = await join('منى', code); const c = await join('حسن', code);
    await start(a);
    const s = await a.wait('a turn', (x) => x.phase === 'play'); const h = holder([a, b, c])!; const rest = [a, b, c].filter((p) => p !== h);
    await h.ctx.close();
    await rest[0].wait('the bomb moving on or going off', (x) => x.holder !== s.holder || x.phase !== 'play', 50000);
    const active = await rest[0].wait('play continuing', (x) => x.phase === 'play' || x.phase === 'results', 30000);
    return `game went on (${active.phase})`;
  },
  async late() {
    const { p: a, code } = await host('وليد'); const b = await join('آية', code);
    await start(a);
    const c = await join('راما', code, IPHONE);
    const s = await c.wait('watching', (x) => x.phase !== 'lobby');
    assert(s.players.find((p) => p.id === s.you)!.spectator, 'late joiner is a spectator'); await sleep(500); await c.shot('22-spectator-iphone');
    await play([a, b], (x) => x.phase === 'results', { freeze: new Set(['آية']) });
    await a.id('rematch').click();
    const n = await c.wait('playing in the rematch', (x) => x.phase === 'play', 20000);
    assert(!n.players.find((p) => p.id === n.you)!.spectator, 'the spectator plays in the rematch');
    return 'watched, then joined the rematch';
  },
  async keyboard() {
    const { p: a, code } = await host('أمل', { ...IPHONE, viewport: { width: 390, height: 664 } }); const b = await join('زياد', code);
    await start(a);
    await a.page.setViewportSize({ width: 390, height: 360 }); // what is left when an iPhone keyboard is open
    await sleep(500); await a.shot('23-keyboard-open');
    for (const t of ['question', 'answer-input', 'turn']) {
      const r = await a.id(t).first().boundingBox();
      assert(r && r.y >= -1 && r.y + r.height <= 361 && r.x >= -1 && r.x + r.width <= 391, `${t} fully visible above the keyboard (${JSON.stringify(r)})`);
    }
    assert((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= 391, 'no sideways scrolling');
    void b; return 'question, turn and answer box stay visible';
  },
  async kick() {
    const { p: a, code } = await host('رائد'); const b = await join('لمى', code); const c = await join('نادر', code);
    const idB = b.state!.you, idC = c.state!.you;
    await a.id('host-' + idC).click().catch(async () => { await a.id('player-' + idC).click(); await a.id('host-' + idC).click(); });
    await c.wait('receiving host', (s) => s.hostId === idC);
    await c.id('kick-' + idB).click().catch(async () => { await c.id('player-' + idB).click(); await c.id('kick-' + idB).click(); });
    await c.wait('the kick', (s) => !s.players.some((p) => p.id === idB));
    await c.page.getByTestId('room-code').waitFor();
    return 'host passed on, player removed';
  },
  async code() {
    const { p: a, code } = await host('إياد'); const p = await player('شهد', ANDROID);
    await p.id('name-input').fill('شهد'); await p.id('join-code').fill(code.toLowerCase());
    if (!p.state) await p.id('join-submit').click({ timeout: 4000 }).catch(() => {});
    await p.wait('joining by code', (s) => s.code === code); await a.wait('two', (s) => s.players.length === 2);
    const bad = await player('خطأ'); await bad.id('name-input').fill('خطأ'); await bad.id('join-code').fill('ZZZZ'); await bad.id('join-submit').click({ timeout: 4000 }).catch(() => {}); await sleep(1200);
    assert(!bad.state, 'a wrong code does not join'); await bad.shot('24-wrong-code');
    return 'joined by lower-case code';
  },
};

browser = await chromium.launch({ executablePath, args: process.env.WEBGL ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-3d-apis'] });
const only = process.env.ONLY?.split(',');
const out: [string, boolean, string][] = [];
for (const [name, run] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) continue;
  everyone = []; const t = Date.now(); let ok = true, note = '';
  try { note = await run(); } catch (e: any) { ok = false; note = String(e.message ?? e).split('\n').slice(0, 3).join(' '); for (const [i, p] of everyone.entries()) await p.shot(`FAIL-${name}-${i}`).catch(() => {}); }
  const errors = everyone.flatMap((p) => p.errors.map((x) => `${p.name}: ${x}`));
  if (errors.length) { ok = false; note += ' | browser errors: ' + [...new Set(errors)].slice(0, 4).join(' ; '); }
  for (const p of everyone) await p.ctx.close().catch(() => {});
  out.push([name, ok, note]); console.log(ok ? 'PASS' : 'FAIL', name, `${((Date.now() - t) / 1000).toFixed(1)}s`, note);
}
await browser.close();
const failed = out.filter((r) => !r[1]).length;
console.log(`${out.length - failed}/${out.length} scenarios passed. Screenshots: ${SHOTS}`);
process.exit(failed ? 1 : 0);
