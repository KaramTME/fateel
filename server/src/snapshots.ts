/** Lets running rooms survive a deploy: saved to Redis when available, otherwise to DATA_DIR on shutdown. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Redis } from 'ioredis';
import { errInfo, log } from './log';
import { Room, type RoomDeps } from './room';

const KEY = 'fateel:rooms', MAX_AGE = 10 * 60_000;
type Saved = { at: number; room: ReturnType<Room['snapshot']> };

export class Snapshots {
  private redis: Redis | null = null;
  private dirty = new Map<string, Room>(); private gone = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private file: string;
  constructor(url: string | undefined, dir: string) {
    this.file = join(dir, 'rooms.json');
    if (url) {
      this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: true, lazyConnect: false });
      this.redis.on('error', (e: Error) => log('warn', 'redis unavailable', { error: e.message }));
      this.timer = setInterval(() => void this.flush(), 1500); this.timer.unref();
    }
  }
  mark(r: Room) { if (this.redis) this.dirty.set(r.code, r); }
  drop(code: string) { if (this.redis) { this.dirty.delete(code); this.gone.add(code); } }

  private async flush() {
    if (!this.redis || (!this.dirty.size && !this.gone.size)) return;
    const set = [...this.dirty.values()], del = [...this.gone]; this.dirty.clear(); this.gone.clear();
    try {
      if (del.length) await this.redis.hdel(KEY, ...del);
      if (set.length) await this.redis.hset(KEY, Object.fromEntries(set.map((r) => [r.code, JSON.stringify({ at: Date.now(), room: r.snapshot() } satisfies Saved)])));
    } catch (e) { log('warn', 'snapshot failed', errInfo(e)); }
  }
  async restore(deps: RoomDeps, adopt: (r: Room) => void): Promise<number> {
    let saved: Saved[] = [];
    try {
      if (this.redis) { saved = Object.values(await this.redis.hgetall(KEY)).map((s) => JSON.parse(s)); await this.redis.del(KEY); }
      else { saved = JSON.parse(readFileSync(this.file, 'utf8')); rmSync(this.file); }
    } catch (e) { if (this.redis) log('warn', 'restore failed', errInfo(e)); }
    let n = 0;
    for (const s of saved) {
      if (Date.now() - s.at > MAX_AGE || !s.room.members.length) continue;
      try { adopt(Room.restore(s.room, deps)); n++; } catch (e) { log('warn', 'room not restored', { code: s.room?.code, ...errInfo(e) }); }
    }
    return n;
  }
  async close(rooms: Iterable<Room>) {
    if (this.timer) clearInterval(this.timer);
    const all = [...rooms].filter((r) => r.members.some((m) => !m.left));
    if (this.redis) { for (const r of all) this.dirty.set(r.code, r); await this.flush(); await this.redis.quit().catch(() => {}); return; }
    try { mkdirSync(join(this.file, '..'), { recursive: true }); writeFileSync(this.file, JSON.stringify(all.map((room) => ({ at: Date.now(), room: room.snapshot() })))); } catch { /* read-only disk */ }
  }
}
