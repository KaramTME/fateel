/** Gives test players real answers, read from the same content pack the server uses. */
import { readFileSync } from 'node:fs';
import type { ContentPack, WordRule } from '../shared/content';
import { normalize } from '../shared/arabic';

const pack: ContentPack = JSON.parse(readFileSync('knowledge/build/content.json', 'utf8'));
const byId = new Map(pack.questions.map((q) => [q.id, q]));
let words: string[] | null = null;

const DOTTED = /[بتثجخذزشضظغفقنيةئ]/;
function fits(w: string, r: WordRule): boolean {
  const f = (s: string) => s.replace(/[أإآ]/g, 'ا');
  const x = f(w);
  if (r.len && w.length !== r.len) return false;
  if (r.starts && !x.startsWith(f(r.starts))) return false;
  if (r.ends && !x.endsWith(f(r.ends))) return false;
  if (r.has && !x.includes(f(r.has))) return false;
  if (r.nodots && DOTTED.test(w)) return false;
  if (r.triple && ![...x].some((c) => [...x].filter((d) => d === c).length >= 3)) return false;
  return true;
}
function dictionary(): string[] {
  if (words) return words;
  let text = pack.dictionary ?? '';
  if (text.length < 200) { try { text = readFileSync(`knowledge/build/${text}`, 'utf8'); } catch { text = ''; } }
  return (words = text.split('\n').map((l) => l.match(/^[\u0621-\u064a]+/)?.[0] ?? '').filter(Boolean));
}

const cache = new Map<string, string[]>();
/** Accepted answers for a question, easiest first. */
export function answersFor(questionId: string): string[] {
  let list = cache.get(questionId);
  if (list) return list;
  const q = byId.get(questionId);
  if (!q) return [];
  const rows: [string, number][] = [];
  for (let i = 0; i < q.a.length; i += 2) rows.push([pack.entities[q.a[i]][1], q.a[i + 1]]);
  list = rows.sort((a, b) => a[1] - b[1]).map((r) => r[0]);
  if (q.r) list = list.concat(dictionary().filter((w) => fits(w, q.r!)).slice(0, 400));
  cache.set(questionId, list);
  return list;
}
/** A correct answer nobody has used yet, or null when none is left. */
export function freshAnswer(questionId: string, used: string[], pick = Math.random()): string | null {
  const taken = new Set(used.map(normalize));
  const open = answersFor(questionId).filter((a) => !taken.has(normalize(a)));
  return open.length ? open[Math.floor(pick * Math.min(open.length, 40))] : null;
}
