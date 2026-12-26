/** Turns the content pack into playable questions and decides which one comes next. */
import { readFileSync } from 'node:fs';
import type { ContentPack, Question, Tier } from '../../shared/content';
import type { QuestionView } from '../../shared/protocol';
import { normalize } from '../../shared/arabic';
import { fitsRule, hydrate, loadContext, QuestionMatcher, type MatchContext } from './validator';
import { LiveRarity, weightOf } from './rarity';
import type { LiveQuestion, PickRequest } from './room';

export interface Override { question: string; kind: 'alias' | 'answer'; answerId: string | null; text: string }
export const loadPack = (file: string): ContentPack => JSON.parse(readFileSync(file, 'utf8'));

interface Ready { q: Question; matcher: QuestionMatcher; weight: number }
const CACHE = 300;

export class QuestionBank {
  private ctx: MatchContext;
  private index = new Map<string, number>();
  private byTopic = new Map<string, number[]>();
  private cache = new Map<number, Ready>();
  private overrides = new Map<string, Override[]>();
  onRejected: (question: string, text: string) => void = () => {};

  constructor(readonly pack: ContentPack, readonly rarity: LiveRarity) {
    this.ctx = loadContext(pack);
    pack.questions.forEach((q, i) => {
      this.index.set(q.id, i);
      const l = this.byTopic.get(q.topic); if (l) l.push(i); else this.byTopic.set(q.topic, [i]);
    });
  }

  setOverrides(list: Override[]) { this.overrides.clear(); this.cache.clear(); for (const o of list) this.addOverride(o); }
  addOverride(o: Override) {
    const l = this.overrides.get(o.question); if (l) l.push(o); else this.overrides.set(o.question, [o]);
    const i = this.index.get(o.question); if (i !== undefined) this.cache.delete(i);
  }

  meta(id: string) { const i = this.index.get(id); return i === undefined ? null : this.pack.questions[i]; }
  answersOf(id: string) { const i = this.index.get(id); return i === undefined ? [] : this.ready(i).q.answers; }

  private ready(i: number): Ready {
    let r = this.cache.get(i);
    if (r) { this.cache.delete(i); this.cache.set(i, r); return r; }
    const base = hydrate(this.pack, i);
    const extra = this.overrides.get(base.id);
    const q: Question = extra ? { ...base, answers: base.answers.map((a) => ({ ...a, aliases: [...a.aliases] })) } : base;
    for (const o of extra ?? []) {
      if (o.kind === 'alias') q.answers.find((a) => a.id === o.answerId)?.aliases.push(o.text);
      else q.answers.push({ id: 'x:' + normalize(o.text), text: o.text, aliases: [], tier: 5 });
    }
    r = { q, matcher: new QuestionMatcher(q, this.ctx), weight: q.rule || q.latin?.length ? 0 : q.answers.reduce((s, a) => s + weightOf(a.tier), 0) };
    this.cache.set(i, r);
    if (this.cache.size > CACHE) this.cache.delete(this.cache.keys().next().value!);
    return r;
  }

  live(i: number): LiveQuestion {
    const { q, matcher, weight } = this.ready(i), meta = this.pack.questions[i];
    const view: QuestionView = { id: q.id, text: q.text, topic: q.topic, level: q.level, ...(q.plain ? { plain: true } : {}) };
    return {
      view, size: Math.max(meta.size, q.answers.length),
      check: (raw, used) => matcher.check(raw, used as Set<string>) as ReturnType<LiveQuestion['check']>,
      tier: (id, curated) => this.rarity.tier(q.id, id, curated, weight),
      suggest: (used, n, rng) => (q.rule ? this.words(q, used, n, rng) : suggest(q, used, n, rng)),
      onAccepted: (id, usedBefore) => this.rarity.record(q.id, id, usedBefore),
      onRejected: (raw) => this.onRejected(q.id, raw),
    };
  }

  /** Dictionary questions have no answer list, so draw everyday words until some fit the rule. */
  private words(q: Question, used: ReadonlySet<string>, n: number, rng: () => number): string[] {
    const w = this.ctx.commonWords, out = new Set<string>(), said = new Set([...used].map((u) => normalize(u.replace(/^\w+:/, ''))));
    for (let i = 0; i < 20_000 && out.size < n && w.length; i++) { const x = w[Math.floor(rng() * w.length)]; if (fitsRule(x, q.rule!) && !said.has(normalize(x))) out.add(x); }
    return [...out];
  }

  /** Topic first, then a question inside it, so big topics can't drown out small ones. Relaxes wishes one by one if nothing fits. */
  pick(r: PickRequest): LiveQuestion | null {
    const played = new Set(r.history), recentFamilies = new Set(r.history.slice(-6).map(family));
    const need = r.alive <= 2 ? 8 : r.alive === 3 ? 11 : 4 * r.alive + 4;
    const topics = (r.settings.topics.length ? r.settings.topics : [...this.byTopic.keys()]).filter((t) => this.byTopic.has(t));
    const pool = topics.length ? topics : [...this.byTopic.keys()];
    const level = rampedLevel(r);
    const recent = new Set(r.recentTopics.slice(-Math.min(3, pool.length - 1)));
    const wishes = { recent: true, family: true, level: true, played: true, size: true, levels: true };
    for (const relax of [null, 'family', 'level', 'recent', 'played', 'size', 'levels'] as const) {
      if (relax) wishes[relax] = false;
      const options = pool.filter((t) => !wishes.recent || !recent.has(t)).map((t) => this.byTopic.get(t)!.filter((i) => {
        const q = this.pack.questions[i];
        if (wishes.levels && !r.settings.levels.includes(q.level)) return false;
        if (wishes.level && q.level !== level) return false;
        if (wishes.played && played.has(q.id)) return false;
        if (wishes.family && recentFamilies.has(family(q.id))) return false;
        return q.size >= (wishes.size ? need : 5);
      })).filter((l) => l.length);
      if (!options.length) continue;
      // topics are equal, except that one with only a few questions left comes up a little less often
      const w = options.map((l) => Math.min(1, 0.35 + l.length / 12)); let x = r.rng() * w.reduce((a, b) => a + b, 0), k = 0;
      while (k < w.length - 1 && (x -= w[k]) > 0) k++;
      return this.live(options[k][Math.floor(r.rng() * options[k].length)]);
    }
    return null;
  }
}

/** "country_letter:م" and "country_letter:ب" are the same idea; don't play them back to back. */
const family = (id: string) => id.replace(/[:/#~].*$/, '').replace(/_(?:[A-Z][^_]*|[^_]{1,2})$/, '').replace(/\d+$/, '');

function rampedLevel({ settings, round, rng }: PickRequest): 1 | 2 | 3 {
  const t = Math.min(1, (round - 1) / 9); // reaches full difficulty around round 10
  const w = settings.levels.map((l) => (l === 1 ? 3 - 2.2 * t : l === 2 ? 1.6 + 0.4 * t : 0.5 + 1.8 * t));
  let x = rng() * w.reduce((a, b) => a + b, 0), i = 0;
  while (i < w.length - 1 && (x -= w[i]) > 0) i++;
  return settings.levels[i];
}

function suggest(q: Question, used: ReadonlySet<string>, n: number, rng: () => number): string[] {
  const open = q.answers.filter((a) => !a.quiet && !used.has(a.id));
  const nice = open.filter((a) => a.tier >= 2 && a.tier <= 4), from = nice.length >= n ? nice : open;
  const out: string[] = [], seen = new Set<number>();
  while (out.length < Math.min(n, from.length)) { const i = Math.floor(rng() * from.length); if (!seen.has(i)) { seen.add(i); out.push(from[i].text); } }
  return out;
}
export type { Tier };
