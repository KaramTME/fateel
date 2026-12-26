import { expect, it } from 'vitest';
import { LiveRarity, weightOf } from '../../server/src/rarity';
import type { Tier } from '../../shared/content';

const tiers: Record<string, Tier> = { فرنسا: 1, إيطاليا: 1, البرتغال: 2, منغوليا: 3, سورينام: 4, توفالو: 5, ناورو: 6 };
const total = Object.values(tiers).reduce((s, t) => s + weightOf(t), 0);
it('without data the curated tier stands', () => { const r = new LiveRarity(); for (const [a, t] of Object.entries(tiers)) expect(r.tier('q', a, t, total)).toBe(t); });
it('an answer everybody gives becomes common, one nobody gives becomes rarer', () => {
  const r = new LiveRarity(); for (let i = 0; i < 600; i++) r.record('q', 'ناورو', []);
  expect(r.tier('q', 'ناورو', 6, total)).toBe(1); expect(r.tier('q', 'فرنسا', 1, total)).toBeGreaterThan(1);
});
it('answers that are used up early are not punished for being unavailable later', () => {
  const r = new LiveRarity();
  for (let g = 0; g < 200; g++) { r.record('q', 'فرنسا', []); r.record('q', 'إيطاليا', ['فرنسا']); r.record('q', 'البرتغال', ['فرنسا', 'إيطاليا']); r.record('q', 'منغوليا', ['فرنسا', 'إيطاليا', 'البرتغال']); }
  expect(r.tier('q', 'فرنسا', 1, total)).toBe(1); expect(r.tier('q', 'إيطاليا', 1, total)).toBe(1);
});
it('reloads what it reported', () => {
  const rows: { q: string; a: string; hits: number; closed: number }[] = []; const a = new LiveRarity((d) => rows.push(d)); for (let i = 0; i < 300; i++) a.record('q', 'توفالو', ['فرنسا']);
  const b = new LiveRarity(); b.load(rows); expect(b.tier('q', 'توفالو', 5, total)).toBe(a.tier('q', 'توفالو', 5, total));
});
