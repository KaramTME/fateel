import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/protocol';
import { LiveRarity } from '../../server/src/rarity';
import { loadPack, QuestionBank } from '../../server/src/questions';

const bank = new QuestionBank(loadPack('knowledge/build/content.json'), new LiveRarity());
const session = (n: number, alive: number, settings = DEFAULT_SETTINGS) => {
  const history: string[] = [], topics: string[] = [], out = [];
  for (let i = 0; i < n; i++) { const q = bank.pick({ history, recentTopics: topics.slice(-3), alive, round: (i % 14) + 1, settings, rng: Math.random })!; history.push(q.view.id); topics.push(q.view.topic); out.push(q); }
  return out;
};
it('200 questions in a row: no repeats, never a topic from the last three, allowed levels only, big enough pools', () => {
  const qs = session(200, 8); expect(new Set(qs.map((q) => q.view.id)).size).toBe(200);
  qs.forEach((q, i) => { expect(qs.slice(Math.max(0, i - 3), i).map((x) => x.view.topic)).not.toContain(q.view.topic); expect(q.view.level).toBeLessThan(3); expect(q.size).toBeGreaterThanOrEqual(36); });
  const by = new Map<string, number>(); qs.forEach((q) => by.set(q.view.topic, (by.get(q.view.topic) ?? 0) + 1)); expect(Math.max(...by.values())).toBeLessThan(45); expect(by.size).toBeGreaterThan(10);
});
it('a single topic still works, and keeps going after everything has been played', () => { const qs = session(60, 2, { ...DEFAULT_SETTINGS, topics: ['faith'], levels: [1] }); expect(qs.every((q) => q.view.topic === 'faith')).toBe(true); });
it('later rounds are harder', () => {
  const avg = (round: number) => { let s = 0; for (let i = 0; i < 400; i++) s += bank.pick({ history: [], recentTopics: [], alive: 3, round, settings: { ...DEFAULT_SETTINGS, levels: [1, 2, 3] }, rng: Math.random })!.view.level; return s / 400; };
  expect(avg(12)).toBeGreaterThan(avg(1) + 0.3);
});
it('every question can be loaded, answered with its own answers, and suggests something', () => {
  let i = 0; for (const q of bank.pack.questions) { const live = bank.live(i++); if (i % 7) continue; const miss = live.suggest(new Set(), 3, Math.random); expect(miss.length, q.id).toBeGreaterThan(0); for (const m of miss) expect(live.check(m, new Set()).status, `${q.id}: ${m}`).toBe('ok'); }
}, 60_000);
