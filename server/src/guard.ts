/** Input checks, rate limits and a small nickname filter. */
import { AVATARS, LIMITS, REACTIONS, type Profile } from '../../shared/protocol';
import { normalize } from '../../shared/arabic';

export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

// Whole words, after normalisation; and stems that are never part of an innocent name.
const BAD_WORDS = new Set('كس كسم زب زبي طيز طيزي شرموط شرموطه قحبه قحاب عرص منيوك نيك منيك خول لوطي ديوث زق خرا خره احا معرص متناك متناكه كسمك كسختك سكس اير ايري fuck fucker shit bitch dick cock pussy cunt nigger nigga porn sex whore slut hitler nazi داعش'.split(' ').map(normalize));
const BAD_STEMS = ['شرموط', 'قحبه', 'منيوك', 'متناك', 'كسمك', 'كسختك', 'كسامك', 'ابنالمتناكه', 'ديوث', 'nigger', 'fuck'];

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = [...raw.normalize('NFC').replace(/[\p{C}\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, LIMITS.nameMax).join('').trim();
  if (!name || !/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(name)) return null;
  const n = normalize(name), joined = n.replace(/ /g, '');
  if (n.split(' ').some((w) => BAD_WORDS.has(w)) || BAD_WORDS.has(joined) || BAD_STEMS.some((s) => joined.includes(s))) return null;
  return name;
}
export function cleanProfile(p: unknown): Profile | null {
  if (!isObj(p)) return null;
  const name = cleanName(p.name);
  if (!name) return null;
  const avatar = (AVATARS as readonly string[]).includes(p.avatar as string) ? (p.avatar as Profile['avatar']) : AVATARS[0];
  return { name, avatar };
}
export const isReaction = (e: unknown): e is string => typeof e === 'string' && (REACTIONS as readonly string[]).includes(e);
export const cleanText = (t: unknown, max: number) => (typeof t === 'string' ? t.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').slice(0, max) : null);

/** Token buckets: `burst` at once, refilled at `perSec`. */
export class Limiter {
  private b = new Map<string, { n: number; t: number }>();
  constructor(private burst: number, private perSec: number, private now: () => number = Date.now) {}
  take(key: string, cost = 1): boolean {
    const t = this.now(), c = this.b.get(key) ?? { n: this.burst, t };
    c.n = Math.min(this.burst, c.n + ((t - c.t) / 1000) * this.perSec); c.t = t;
    const ok = c.n >= cost; if (ok) c.n -= cost;
    this.b.set(key, c);
    return ok;
  }
  drop(key: string) { this.b.delete(key); }
  /** Forget anyone whose bucket has refilled. */
  sweep() { const t = this.now(); for (const [k, c] of this.b) if (c.n + ((t - c.t) / 1000) * this.perSec >= this.burst) this.b.delete(k); }
}
