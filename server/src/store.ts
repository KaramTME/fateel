/**
 * Long-term memory: answer statistics, player reports, approved corrections, match history.
 * Games never wait for it. Writes are buffered and flushed in batches; if storage is down we log and play on.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import type { StatDelta } from './rarity';
import type { Override } from './questions';
import { errInfo, log } from './log';

export type ReportStatus = 'open' | 'approved' | 'rejected';
export interface Report { id: string; question: string; text: string; count: number; status: ReportStatus; last: string }
export interface Rejected { question: string; text: string; count: number }
export interface MatchRow { code: string; players: number; rounds: number; answers: number; durationMs: number; isPublic: boolean }
export interface Totals { matches: number; answers: number; openReports: number }

export interface Store {
  readonly kind: 'postgres' | 'file';
  init(): Promise<void>;
  stats(): Promise<StatDelta[]>;
  overrides(): Promise<Override[]>;
  addStat(d: StatDelta): void;
  addPlay(question: string): void;
  addReport(question: string, text: string): void;
  addRejected(question: string, text: string): void;
  addMatch(m: MatchRow): void;
  reports(status: ReportStatus, limit: number): Promise<Report[]>;
  report(id: string): Promise<Report | null>;
  setReport(id: string, status: ReportStatus): Promise<void>;
  addOverride(o: Override): Promise<void>;
  topRejected(limit: number): Promise<Rejected[]>;
  totals(): Promise<Totals>;
  flush(): Promise<void>;
  close(): Promise<void>;
}

const SEP = '\u0001';
/** Adds up small changes between flushes. */
class Tally {
  private m = new Map<string, number[]>();
  add(key: string[], ...n: number[]) { const k = key.join(SEP), c = this.m.get(k); if (c) n.forEach((v, i) => (c[i] += v)); else if (this.m.size < 50_000) this.m.set(k, n); }
  drain() { const out = [...this.m].map(([k, n]) => ({ key: k.split(SEP), n })); this.m.clear(); return out; }
}

abstract class Buffered {
  protected st = new Tally(); protected plays = new Tally(); protected rep = new Tally(); protected rej = new Tally(); protected matches: MatchRow[] = [];
  private timer: NodeJS.Timeout | null = null;
  private busy: Promise<void> = Promise.resolve();
  protected begin(everyMs: number) { this.timer = setInterval(() => void this.flush(), everyMs); this.timer.unref(); }
  addStat(d: StatDelta) { this.st.add([d.q, d.a], d.hits, d.closed); }
  addPlay(q: string) { this.plays.add([q], 1); }
  addReport(q: string, text: string) { this.rep.add([q, text], 1); }
  addRejected(q: string, text: string) { this.rej.add([q, text], 1); }
  addMatch(m: MatchRow) { if (this.matches.length < 5000) this.matches.push(m); }
  protected abstract write(): Promise<void>;
  flush(): Promise<void> { return (this.busy = this.busy.then(() => this.write()).catch((e) => log('error', 'store write failed', errInfo(e)))); }
  protected stop() { if (this.timer) clearInterval(this.timer); }
}

const SCHEMA = `
create table if not exists answer_stats (question text not null, answer text not null, hits bigint not null default 0, closed bigint not null default 0, primary key (question, answer));
create table if not exists question_stats (question text primary key, plays bigint not null default 0);
create table if not exists reports (id bigserial primary key, question text not null, text text not null, count int not null default 1, status text not null default 'open', last timestamptz not null default now(), unique (question, text));
create index if not exists reports_open on reports (status, count desc);
create table if not exists rejected (question text not null, text text not null, count int not null default 1, last timestamptz not null default now(), primary key (question, text));
create index if not exists rejected_top on rejected (count desc);
create table if not exists overrides (id bigserial primary key, question text not null, kind text not null, answer_id text, text text not null, created timestamptz not null default now(), unique (question, text));
create table if not exists matches (id bigserial primary key, code text not null, players int not null, rounds int not null, answers int not null, duration_ms int not null, is_public boolean not null, ended timestamptz not null default now());
`;

export class PgStore extends Buffered implements Store {
  readonly kind = 'postgres' as const;
  private pool: pg.Pool;
  constructor(url: string) {
    super();
    const local = /@(localhost|127\.0\.0\.1|\[::1\]|postgres|db)[:/]/.test(url) || /sslmode=disable/.test(url) || url.includes('host=/');
    this.pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30_000, ssl: local ? undefined : { rejectUnauthorized: process.env.PGSSL_NO_VERIFY !== '1' } });
    this.pool.on('error', (e) => log('error', 'postgres connection lost', errInfo(e)));
  }
  async init() { await this.pool.query(SCHEMA); this.begin(5000); }
  async stats() { return (await this.pool.query('select question q, answer a, hits::int, closed::int from answer_stats')).rows; }
  async overrides() { return (await this.pool.query('select question, kind, answer_id as "answerId", text from overrides order by id')).rows; }

  protected async write() {
    const st = this.st.drain(), pl = this.plays.drain(), rep = this.rep.drain(), rej = this.rej.drain(), ms = this.matches.splice(0);
    const col = (rows: { key: string[]; n: number[] }[], k: number) => rows.map((r) => r.key[k]);
    const num = (rows: { n: number[] }[], k: number) => rows.map((r) => r.n[k]);
    if (st.length) await this.pool.query('insert into answer_stats as s (question, answer, hits, closed) select * from unnest($1::text[],$2::text[],$3::int[],$4::int[]) on conflict (question, answer) do update set hits = s.hits + excluded.hits, closed = s.closed + excluded.closed', [col(st, 0), col(st, 1), num(st, 0), num(st, 1)]);
    if (pl.length) await this.pool.query('insert into question_stats as s (question, plays) select * from unnest($1::text[],$2::int[]) on conflict (question) do update set plays = s.plays + excluded.plays', [col(pl, 0), num(pl, 0)]);
    if (rep.length) await this.pool.query("insert into reports as r (question, text, count) select * from unnest($1::text[],$2::text[],$3::int[]) on conflict (question, text) do update set count = r.count + excluded.count, last = now()", [col(rep, 0), col(rep, 1), num(rep, 0)]);
    if (rej.length) await this.pool.query('insert into rejected as r (question, text, count) select * from unnest($1::text[],$2::text[],$3::int[]) on conflict (question, text) do update set count = r.count + excluded.count, last = now()', [col(rej, 0), col(rej, 1), num(rej, 0)]);
    for (const m of ms) await this.pool.query('insert into matches (code, players, rounds, answers, duration_ms, is_public) values ($1,$2,$3,$4,$5,$6)', [m.code, m.players, m.rounds, m.answers, Math.round(m.durationMs), m.isPublic]);
  }
  async reports(status: ReportStatus, limit: number) { await this.flush(); return (await this.pool.query('select id::text, question, text, count, status, last::text from reports where status = $1 order by count desc, last desc limit $2', [status, limit])).rows; }
  async report(id: string) { return /^\d{1,18}$/.test(id) ? (await this.pool.query('select id::text, question, text, count, status, last::text from reports where id = $1', [id])).rows[0] ?? null : null; }
  async setReport(id: string, status: ReportStatus) { await this.pool.query('update reports set status = $2 where id = $1', [id, status]); }
  async addOverride(o: Override) { await this.pool.query('insert into overrides (question, kind, answer_id, text) values ($1,$2,$3,$4) on conflict (question, text) do update set kind = excluded.kind, answer_id = excluded.answer_id', [o.question, o.kind, o.answerId, o.text]); }
  async topRejected(limit: number) { await this.flush(); return (await this.pool.query('select question, text, count from rejected order by count desc, last desc limit $1', [limit])).rows; }
  async totals() { await this.flush(); return (await this.pool.query("select (select count(*)::int from matches) matches, (select coalesce(sum(hits),0)::int from answer_stats) answers, (select count(*)::int from reports where status = 'open') \"openReports\"")).rows[0]; }
  async close() { this.stop(); await this.flush(); await this.pool.end().catch(() => {}); }
}

interface FileData { stats: Record<string, [number, number]>; plays: Record<string, number>; reports: Report[]; rejected: Record<string, number>; overrides: Override[]; matches: number; nextId: number }

/** No database configured: everything lives in one JSON file (or only in memory if the disk is read-only). */
export class FileStore extends Buffered implements Store {
  readonly kind = 'file' as const;
  private data: FileData = { stats: {}, plays: {}, reports: [], rejected: {}, overrides: [], matches: 0, nextId: 1 };
  private file: string; private writable = true;
  constructor(private dir: string) { super(); this.file = join(dir, 'store.json'); }
  async init() {
    try { mkdirSync(this.dir, { recursive: true }); } catch { this.writable = false; }
    try { this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, 'utf8')) }; } catch { /* first run */ }
    this.begin(15_000);
  }
  async stats() { return Object.entries(this.data.stats).map(([k, [hits, closed]]) => { const [q, a] = k.split(SEP); return { q, a, hits, closed }; }); }
  async overrides() { return [...this.data.overrides]; }
  protected async write() {
    const st = this.st.drain(), pl = this.plays.drain(), rep = this.rep.drain(), rej = this.rej.drain(), ms = this.matches.splice(0), d = this.data;
    if (!st.length && !pl.length && !rep.length && !rej.length && !ms.length && !this.dirty) return;
    for (const { key, n } of st) { const c = (d.stats[key.join(SEP)] ??= [0, 0]); c[0] += n[0]; c[1] += n[1]; }
    for (const { key, n } of pl) d.plays[key[0]] = (d.plays[key[0]] ?? 0) + n[0];
    for (const { key: [question, text], n } of rep) {
      const r = d.reports.find((x) => x.question === question && x.text === text), last = new Date().toISOString();
      if (r) { r.count += n[0]; r.last = last; } else if (d.reports.length < 5000) d.reports.push({ id: String(d.nextId++), question, text, count: n[0], status: 'open', last });
    }
    for (const { key, n } of rej) { const k = key.join(SEP); if (k in d.rejected || Object.keys(d.rejected).length < 20_000) d.rejected[k] = (d.rejected[k] ?? 0) + n[0]; }
    d.matches += ms.length; this.dirty = false;
    if (!this.writable) return;
    try { writeFileSync(this.file + '.tmp', JSON.stringify(d)); renameSync(this.file + '.tmp', this.file); }
    catch (e) { this.writable = false; log('warn', 'data folder not writable, keeping statistics in memory only', errInfo(e)); }
  }
  private dirty = false;
  async reports(status: ReportStatus, limit: number) { await this.flush(); return this.data.reports.filter((r) => r.status === status).sort((a, b) => b.count - a.count).slice(0, limit); }
  async report(id: string) { return this.data.reports.find((r) => r.id === id) ?? null; }
  async setReport(id: string, status: ReportStatus) { const r = this.data.reports.find((x) => x.id === id); if (r) { r.status = status; this.dirty = true; await this.flush(); } }
  async addOverride(o: Override) { this.data.overrides = this.data.overrides.filter((x) => x.question !== o.question || x.text !== o.text); this.data.overrides.push(o); this.dirty = true; await this.flush(); }
  async topRejected(limit: number) { await this.flush(); return Object.entries(this.data.rejected).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([k, count]) => { const [question, text] = k.split(SEP); return { question, text, count }; }); }
  async totals() { await this.flush(); return { matches: this.data.matches, answers: Object.values(this.data.stats).reduce((s, [h]) => s + h, 0), openReports: this.data.reports.filter((r) => r.status === 'open').length }; }
  async close() { this.stop(); await this.flush(); }
}

export async function openStore(env: NodeJS.ProcessEnv = process.env): Promise<Store> {
  if (env.DATABASE_URL) {
    const s = new PgStore(env.DATABASE_URL);
    for (let i = 1; i <= 3; i++) {
      try { await s.init(); log('info', 'store ready', { kind: 'postgres' }); return s; }
      catch (e) { log('warn', 'postgres not reachable', { attempt: i, ...errInfo(e) }); await new Promise((r) => setTimeout(r, 1000 * i)); }
    }
    await s.close().catch(() => {});
    log('error', 'starting without the database; statistics will not persist there');
  }
  const f = new FileStore(env.DATA_DIR || 'data');
  await f.init();
  log('info', 'store ready', { kind: 'file' });
  return f;
}
