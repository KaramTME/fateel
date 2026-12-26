/**
 * Rarity that learns. Each question starts from curated tiers; every accepted answer then nudges them.
 *
 * Popular answers are used up first and can't be given again in that round, so raw counts would undersell them.
 * We therefore count how often an answer was given out of the times it was still *available*:
 *   rate = (hits + K·prior) / (events − closed + K)
 * and read the tier back off the same scale the prior came from. With no data the result is exactly the curated tier.
 */
import type { Tier } from '../../shared/content';

const WEIGHT = [0, 100, 45, 20, 8, 3, 1] as const;
const EDGES = [1, 2, 3, 4, 5].map((t) => Math.sqrt(WEIGHT[t] * WEIGHT[t + 1])); // geometric midpoints
const K = 150;

interface QStats { events: number; a: Map<string, { hits: number; closed: number }> }
export interface StatDelta { q: string; a: string; hits: number; closed: number }

export const weightOf = (t: Tier) => WEIGHT[t];

export class LiveRarity {
  private q = new Map<string, QStats>();
  constructor(private onDelta: (d: StatDelta) => void = () => {}) {}

  private slot(q: string) { let s = this.q.get(q); if (!s) this.q.set(q, (s = { events: 0, a: new Map() })); return s; }
  private cell(s: QStats, a: string) { let c = s.a.get(a); if (!c) s.a.set(a, (c = { hits: 0, closed: 0 })); return c; }

  load(rows: Iterable<StatDelta>) {
    for (const r of rows) { const s = this.slot(r.q), c = this.cell(s, r.a); c.hits += r.hits; c.closed += r.closed; s.events += r.hits; }
  }

  record(q: string, answer: string, usedBefore: Iterable<string>) {
    const s = this.slot(q);
    s.events++; this.cell(s, answer).hits++; this.onDelta({ q, a: answer, hits: 1, closed: 0 });
    for (const u of usedBefore) { this.cell(s, u).closed++; this.onDelta({ q, a: u, hits: 0, closed: 1 }); }
  }

  /** `totalWeight` = sum of weightOf(tier) over all answers of the question; 0 when unknown (dictionary questions). */
  tier(q: string, answer: string, curated: Tier, totalWeight: number): Tier {
    const s = this.q.get(q);
    if (!s?.events || totalWeight <= 0) return curated;
    const c = s.a.get(answer), prior = WEIGHT[curated] / totalWeight;
    const seen = Math.max(0, s.events - (c?.closed ?? 0));
    const w = (((c?.hits ?? 0) + K * prior) / (seen + K)) * totalWeight;
    const i = EDGES.findIndex((e) => w >= e);
    return (i < 0 ? 6 : i + 1) as Tier;
  }
  get tracked() { return this.q.size; }
}
