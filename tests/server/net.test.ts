/** Real sockets against the real app and content. Slow parts are kept short by using the "hot" fuse. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { AnswerReply, ClientToServer, Fx, RoomState, ServerToClient } from '../../shared/protocol';
import { createApp, type App } from '../../server/src/app';

type S = Socket<ServerToClient, ClientToServer> & { state?: RoomState; fx: Fx[]; kick?: string };
let app: App, url: string; const all: S[] = [];
const uid = (n: string) => ('test_uid_' + n).padEnd(24, '0');
const connect = (n: string) => new Promise<S>((ok) => {
  const s = io(url, { auth: { uid: uid(n) }, transports: ['websocket'], reconnection: false, forceNew: true }) as unknown as S; s.fx = []; all.push(s);
  s.on('sync', (st, fx) => { s.state = st; s.fx.push(...fx); }); s.on('kicked', (k) => { s.kick = k.reason; }); s.on('connect', () => ok(s));
});
const until = async (f: () => unknown, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout: ' + f); await new Promise((r) => setTimeout(r, 15)); } };
const call = <T,>(f: (ack: (r: T) => void) => void) => new Promise<T>((r) => f(r));
const me = (name: string) => ({ name, avatar: 'crab' as const });
const TOKEN = 'a-long-admin-token';

beforeAll(async () => {
  app = await createApp({ env: { DATA_DIR: mkdtempSync(join(tmpdir(), 'fateel-')), ADMIN_TOKEN: TOKEN, RATE_LIMIT: 'off' } });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
}, 30_000);
afterAll(async () => { all.forEach((s) => s.close()); await app.close(); });

it('two friends play a real match with real Arabic answers, one refreshes, one opens a second tab', async () => {
  const a = await connect('a'), b = await connect('b');
  const made = await call<any>((k) => a.emit('room:create', { ...me('سعاد'), settings: { hearts: 1, fuse: 'hot' } }, k)); expect(made.ok).toBe(true); expect(made.code).toMatch(/^[A-Z]{4}$/);
  expect(await call<any>((k) => b.emit('room:join', { ...me('كريم'), code: made.code.toLowerCase() }, k))).toMatchObject({ ok: true });
  await until(() => a.state?.players.length === 2 && b.state?.players.length === 2);
  expect(b.state!.you).not.toBe(a.state!.you);
  expect(await call<any>((k) => b.emit('room:start', k))).toEqual({ ok: false, error: 'not_host' });
  expect(await call<any>((k) => a.emit('room:start', k))).toEqual({ ok: true });
  await until(() => a.state?.phase === 'play');

  let ses: Record<string, S> = { [a.state!.you]: a, [b.state!.you]: b };
  for (let i = 0; i < 4; i++) {
    const h = ses[a.state!.holder!], turn = h.state!.turn, qid = h.state!.question!.id;
    const answer = app.bank.answersOf(qid).find((x) => !h.state!.used.some((u) => u.text === x.text));
    if (!answer) break;
    await new Promise((r) => setTimeout(r, 100));
    const [r1, r2] = await Promise.all([1, 2].map(() => call<AnswerReply>((k) => h.emit('game:answer', { text: answer.text, turn }, k))));
    if (r1.ok) { expect(r2).toEqual({ ok: false, why: 'stale' }); await until(() => a.state!.turn > turn && b.state!.turn === a.state!.turn); expect(a.state!.used).toEqual(b.state!.used); }
  }
  const before = b.state!.players.find((p) => p.id === b.state!.you)!;
  b.close(); await until(() => a.state!.players.some((p) => !p.connected));
  const b2 = await connect('b'); await until(() => b2.state); expect(b2.state!.you).toBe(before.id); expect(b2.state!.players.find((p) => p.id === before.id)).toMatchObject({ connected: true });
  expect(await call<any>((k) => b2.emit('room:resume', k))).toEqual({ ok: true, code: made.code });
  const b3 = await connect('b'); await until(() => b2.kick); expect(b2.kick).toBe('replaced'); await until(() => b3.state); expect(b3.state!.you).toBe(before.id);
  await until(() => a.state!.phase === 'results', 40_000);
  expect(a.state!.results!.awards.length).toBe(2); expect(b3.state!.results!.winner).toBe(a.state!.results!.winner);
  expect(await call<any>((k) => a.emit('room:start', k))).toEqual({ ok: true }); await until(() => b3.state!.phase === 'intro');
  a.emit('room:leave'); await until(() => b3.state!.phase === 'results'); expect(b3.state!.hostId).toBe(b3.state!.you);
}, 90_000);

it('many rooms stay apart; matchmaking fills an open room', async () => {
  const hosts = await Promise.all([...'cdefgh'].map(connect));
  const codes = await Promise.all(hosts.map((h, i) => call<any>((k) => h.emit('room:create', me('مضيف' + i), k)))); expect(new Set(codes.map((c) => c.code)).size).toBe(6);
  hosts.forEach((h, i) => { expect(h.state!.code).toBe(codes[i].code); expect(h.state!.players.length).toBe(1); });
  const [x, y] = await Promise.all([connect('x'), connect('y')]);
  const qx = await call<any>((k) => x.emit('room:quick', me('أ'), k)), qy = await call<any>((k) => y.emit('room:quick', me('ب'), k)); expect(qy.code).toBe(qx.code); expect(y.state!.quick).toBe(true);
  expect((await call<any[]>((k) => hosts[0].emit('rooms:list', k))).map((r) => r.code)).toEqual([qx.code]); // private rooms are never listed
});

it('shrugs off garbage', async () => {
  const s = await connect('z'), raw = s as any;
  for (const ev of ['room:create', 'room:join', 'room:settings', 'room:kick', 'game:answer', 'game:report', 'room:quick']) for (const p of [null, 5, 'x', [], { name: 5 }, { text: 'x'.repeat(500), turn: 'z' }]) { raw.emit(ev, p); const r = await call<any>((k) => raw.emit(ev, p, k)); expect(r.ok, ev + JSON.stringify(p)).toBe(false); }
  expect(await call<any>((k) => raw.emit('room:join', { ...me('حسن'), code: { a: 1 } }, k))).toEqual({ ok: false, error: 'not_found' });
  for (const ev of ['room:ready', 'react', 'game:typing', 'room:profile', 'room:leave', 'rooms:list', 'room:start']) raw.emit(ev, undefined);
  expect(await call<any>((k) => s.emit('room:create', me('كس امك'), k))).toEqual({ ok: false, error: 'bad_name' });
  expect(await call<any>((k) => s.emit('room:join', { ...me('حسن'), code: 'ZZZZ' }, k))).toEqual({ ok: false, error: 'not_found' });
  const h = await (await fetch(url + '/healthz')).json(); expect(h.ok).toBe(true); expect(h.questions).toBeGreaterThan(300);
});

it('invitation pages carry a preview; reports can be approved in the studio and work at once', async () => {
  const s = await connect('r'); const { code } = await call<any>((k) => s.emit('room:create', me('ليلى'), k));
  const page = await (await fetch(`${url}/room/${code}`, { headers: { 'x-forwarded-proto': 'https', host: 'x' } })).text();
  expect(page).toContain('ليلى يدعوك إلى تحدي فتيل'); expect(page).toMatch(/og:image" content="https?:\/\/[^"]+\/og\.png"/);
  const q = app.bank.pack.questions.find((x) => x.kind === 'thing' && x.a.length > 20)!;
  expect(await call<any>((k) => s.emit('game:report', { questionId: q.id, text: 'شيء جديد تمامًا' }, k))).toEqual({ ok: true });
  expect((await fetch(url + '/studio')).status).toBe(401);
  expect((await fetch(url + '/studio/login', { method: 'POST', body: new URLSearchParams({ token: 'nope' }) })).status).toBe(401);
  const login = await fetch(url + '/studio/login', { method: 'POST', body: new URLSearchParams({ token: TOKEN }), redirect: 'manual' }), cookie = login.headers.get('set-cookie')!.split(';')[0];
  const list = await (await fetch(url + '/studio/reports', { headers: { cookie } })).text(); expect(list).toContain('شيء جديد تمامًا'); const id = /studio\/reports\/(\d+)/.exec(list)![1];
  expect((await fetch(url + '/studio', { headers: { cookie } })).status).toBe(200); expect((await fetch(url + '/studio/rejected', { headers: { cookie } })).status).toBe(200);
  await fetch(`${url}/studio/reports/${id}`, { method: 'POST', headers: { cookie }, body: new URLSearchParams({ do: 'answer', text: 'شيء جديد تمامًا' }) });
  expect(app.bank.answersOf(q.id).some((a) => a.text === 'شيء جديد تمامًا')).toBe(true);
});
