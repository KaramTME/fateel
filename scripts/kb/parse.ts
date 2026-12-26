import type { AnswerKind } from '../../shared/content';
import { normalize } from '../../shared/arabic';

export interface Ent { bank: string; text: string; aliases: string[]; tags: Set<string>; tier: number; quiet: boolean; year?: number; src: Set<string>; fame?: number; verified?: boolean }
export interface Bank { id: string; kind: AnswerKind; topic: string; ents: Ent[]; by: Map<string, Ent> }
export interface QDef { id: string; topic: string; level: 1 | 2 | 3; creative: boolean; plain: boolean; text: string; kind: AnswerKind; ents: Ent[]; origin: string; bank?: string; pool?: boolean; latin?: (p: any) => boolean }

export const problems: string[] = [];
const splitList = (s: string) => s.split('،').map((x) => x.trim()).filter(Boolean);

export function parseEntry(raw: string, bank: string, tier: number, tags: string[], src = 'curated'): Ent {
  let s = raw.trim(), quiet = false; const extra: string[] = [];
  if (s.startsWith('*')) { quiet = true; s = s.slice(1); }
  s = s.replace(/\{([^}]*)\}/g, (_, t) => { extra.push(...t.split(/\s+/).filter(Boolean)); return ''; }).trim();
  const [text, ...aliases] = s.split('/').map((x) => x.trim()).filter(Boolean);
  const all = [...tags, ...extra]; const y = all.map((t) => /^y(\d{4})$/.exec(t)?.[1]).find(Boolean);
  return { bank, text: text ?? '', aliases, tags: new Set(all), tier, quiet, year: y ? Number(y) : undefined, src: new Set([src]) };
}
export function addEnt(b: Bank, e: Ent) {
  const k = normalize(e.text); if (!k) return;
  const old = b.by.get(k);
  if (old) { for (const t of e.tags) old.tags.add(t); for (const a of e.aliases) if (!old.aliases.includes(a)) old.aliases.push(a); for (const s of e.src) old.src.add(s); old.tier = Math.min(old.tier, e.tier); old.year ??= e.year; if (old.src.size > 1) old.verified = true; return old; }
  b.by.set(k, e); b.ents.push(e); return e;
}

const LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');
export const LETTER_NAMES: Record<string, string> = { ا: 'الألف', ب: 'الباء', ت: 'التاء', ث: 'الثاء', ج: 'الجيم', ح: 'الحاء', خ: 'الخاء', د: 'الدال', ذ: 'الذال', ر: 'الراء', ز: 'الزاي', س: 'السين', ش: 'الشين', ص: 'الصاد', ض: 'الضاد', ط: 'الطاء', ظ: 'الظاء', ع: 'العين', غ: 'الغين', ف: 'الفاء', ق: 'القاف', ك: 'الكاف', ل: 'اللام', م: 'الميم', ن: 'النون', ه: 'الهاء', و: 'الواو', ي: 'الياء' };
export const ALL_LETTERS = LETTERS;

/** Spelling rules look only at the canonical display name, never at aliases. */
export const bare = (text: string) => text.normalize('NFC').replace(/[\u064b-\u0652\u0640]/g, '').replace(/[()«»!:؛.×+\-–'"]/g, ' ').split(/\s+/).filter(Boolean).map((w, i) => (i === 0 && w.length > 3 && w.startsWith('ال') ? w.slice(2) : w));
const alef = (c: string) => (/[أإآٱ]/.test(c) ? 'ا' : c);
export const startsWithLetter = (t: string, l: string) => { const w = bare(t)[0]; return !!w && alef(w[0]) === l; };
const DOTLESS = /^[اأإآٱىحدرسصطعكلمهوءؤ]+$/;
export const isDotless = (t: string) => bare(t).every((w) => DOTLESS.test(w));
export const letterCount = (t: string) => { const w = bare(t); return w.length === 1 && /^[\u0621-\u064a]+$/.test(w[0]) ? w[0].length : -1; };

function term(tok: string): (e: Ent) => boolean {
  if (tok === '*') return () => true;
  if (tok.startsWith('!')) { const f = term(tok.slice(1)); return (e) => !f(e); }
  if (tok.startsWith('^')) return (e) => startsWithLetter(e.text, tok.slice(1));
  if (tok.startsWith('$')) return (e) => bare(e.text).at(-1)?.endsWith(tok.slice(1)) ?? false;
  if (tok.startsWith('~')) return (e) => bare(e.text).some((w) => [...w].map(alef).includes(tok.slice(1)));
  if (tok.startsWith('#<')) return (e) => { const n = letterCount(e.text); return n > 0 && n <= Number(tok.slice(2)); };
  if (tok.startsWith('#')) return (e) => letterCount(e.text) === Number(tok.slice(1));
  if (tok === 'nodots') return (e) => isDotless(e.text);
  if (tok === 'oneword') return (e) => !e.text.trim().includes(' ') && /[\u0600-\u06ff]/.test(e.text);
  const yr = /^y(\d{4})-(\d{4})$/.exec(tok); if (yr) return (e) => !!e.year && e.year >= +yr[1] && e.year <= +yr[2];
  return (e) => e.tags.has(tok);
}
export function select(b: Bank, sel: string): Ent[] {
  const groups = sel.split(',').map((g) => g.trim().split(/\s+/).filter(Boolean).map(term));
  return b.ents.filter((e) => groups.some((g) => g.every((f) => f(e))));
}

export function parseCurated(files: { name: string; text: string }[]) {
  const banks = new Map<string, Bank>(); const qs: QDef[] = []; const letterFamilies: { base: string; level: 1 | 2 | 3; text: string; bank: string; sel: string; topic: string }[] = [];
  const derived: { id: string; lv: string; text: string; bank: string; sel: string; topic: string; origin: string }[] = []; const pools = new Map<string, Ent[]>(); const tagLines: { bank: Bank; tags: string[]; names: string[] }[] = [];
  const head = (lv: string) => ({ level: Number(lv[0]) as 1 | 2 | 3, creative: lv.includes('c'), plain: lv.includes('p') });
  const plus: { q: QDef; bank: string; sel: string }[] = [];
  for (const f of files) {
    let topic = '', bank: Bank | null = null, q: QDef | null = null;
    f.text.split('\n').forEach((line, ln) => {
      const l = line.trim(); if (!l) return; const at = `${f.name}:${ln + 1}`;
      if (l.startsWith('## ')) { topic = l.slice(3).trim(); bank = null; q = null; return; }
      if (l.startsWith('@@ letters ')) { const [a, lv, text, src] = l.slice(11).split('|').map((x) => x.trim()); const [b, sel] = src.split(/:(.*)/s).map((x) => x.trim()); letterFamilies.push({ base: a, level: Number(lv) as 1, text, bank: b, sel, topic }); return; }
      if (l.startsWith('@ ')) { const [id, kind] = l.slice(2).split('|').map((x) => x.trim()); bank = { id, kind: kind as AnswerKind, topic, ents: [], by: new Map() }; banks.set(id, bank); q = null; return; }
      if (l.startsWith('= ')) { const [id, lv, text, src] = l.slice(2).split('|').map((x) => x.trim()); const [b, sel] = src.split(/:(.*)/s).map((x) => x.trim()); derived.push({ id, lv, text, bank: b, sel, topic, origin: at }); return; }
      if (l.startsWith('?')) { const pool = l.startsWith('??'); const [id, lv, ...rest] = l.replace(/^\?+/, '').split('|').map((x) => x.trim()); q = { id, topic, ...head(lv), text: rest.join('|'), kind: 'thing', ents: [], origin: at, pool }; bank = null; if (pool) pools.set(id, q.ents); else qs.push(q); return; }
      if (l.startsWith('+ ') && q) { const [b, sel] = l.slice(2).split(':').map((x) => x.trim()); plus.push({ q, bank: b, sel }); return; }
      if (l.startsWith('% ') && bank) { const i = l.indexOf(':'); tagLines.push({ bank, tags: l.slice(2, i).trim().split(/\s+/), names: splitList(l.slice(i + 1)) }); return; }
      const m = /^([1-6])\s*(.*)$/.exec(l); if (!m) { problems.push(`${at}: سطر غير مفهوم: ${l.slice(0, 60)}`); return; }
      const tier = Number(m[1]);
      if (bank) { const i = m[2].indexOf(':'); const tags = m[2].slice(0, i).trim().split(/\s+/).filter(Boolean); // the first colon ends the tag list
        for (const e of splitList(m[2].slice(i + 1))) addEnt(bank, parseEntry(e, (bank as Bank).id, tier, tags)); }
      else if (q) for (const e of splitList(m[2])) q.ents.push(parseEntry(e, 'w', tier, []));
      else problems.push(`${at}: إجابات بلا سؤال`);
    });
  }
  for (const t of tagLines) for (const raw of t.names) { const e = parseEntry(raw, t.bank.id, 4, []); const hit = t.bank.by.get(normalize(e.text)) ?? t.bank.ents.find((x) => x.aliases.some((a) => normalize(a) === normalize(e.text))); if (hit) t.tags.forEach((g) => hit.tags.add(g)); else problems.push(`${t.bank.id}: وسم لكيان غير موجود: ${e.text}`); }
  return { banks, qs, derived, letterFamilies, pools, plus, head };
}
