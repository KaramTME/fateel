import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JOBS, absorb, absorbAliases, cleanLabel, fill, finish, pageQuery, titlesIn, type Items } from '../../scripts/kb/wikidata';

const load = (f: string) => JSON.parse(readFileSync(`tests/fixtures/${f}.json`, 'utf8'));

describe('Wikidata importer (hand-written sample, not live data)', () => {
  const items: Items = new Map();
  absorb(items, { tags: ['nolan'] }, load('wikidata-films'));
  absorb(items, { tags: ['wb'] }, load('wikidata-films'));
  absorbAliases(items, load('wikidata-aliases'));
  const out = finish(items);

  it('keeps only entities with an Arabic label', () => expect(out.map((e) => e.en).sort()).toEqual(['Inception', 'The Dark Knight']));
  it('merges tags from several jobs and keeps the first release year', () => {
    const d = out.find((e) => e.en === 'The Dark Knight')!;
    expect(d.tags.sort()).toEqual(['nolan', 'wb', 'y2008']); expect(d.fame).toBe(110);
  });
  it('drops the qualifier in brackets and adds Arabic and English aliases once', () => {
    const e = out.find((x) => x.en === 'Inception')!;
    expect(e.text).toBe('استهلال'); expect(e.aliases).toEqual(['Inception', 'إنسبشن']);
  });
  it('cleans labels', () => expect(cleanLabel('ميسـي (لاعب)')).toBe('ميسي'));
  it('resolves article titles, including ones with full stops', () => {
    const w = '?item wdt:P54 {Chelsea F.C.} .'; expect(titlesIn(w)).toEqual(['Chelsea F.C.']);
    expect(fill(w, new Map([['Chelsea F.C.', 'Q9616']]))).toBe('?item wdt:P54 wd:Q9616 .'); expect(fill(w, new Map())).toBeNull();
  });
  it('leaves UNION groups alone', () => {
    const w = '{ ?item wdt:P1532 {Brazil} } UNION { ?item wdt:P27 {Brazil} }';
    expect(fill(w, new Map([['Brazil', 'Q155']]))).toBe('{ ?item wdt:P1532 wd:Q155 } UNION { ?item wdt:P27 wd:Q155 }');
  });
  it('every job produces a balanced query and at least one title or class', () => {
    for (const j of JOBS) { const q = pageQuery(j, fill(j.where, new Map(titlesIn(j.where).map((t) => [t, 'Q1'])))!, 0); expect(q.split('{').length, q).toBe(q.split('}').length); expect(q).not.toMatch(/\{[A-Z][^{}?]*\}/); }
  });
  it('uses tags that the curated banks already know', () => {
    for (const bank of ['players', 'movies', 'games', 'series', 'actors', 'singers', 'people', 'animals', 'carmakers']) {
      const known = new Set<string>(); let on = false;
      for (const f of ['sport', 'screen', 'games', 'people', 'nature', 'brands']) for (const l of readFileSync(`knowledge/curated/${f}.txt`, 'utf8').split('\n')) {
        if (l.startsWith('@ ')) on = l.startsWith(`@ ${bank} `); else if (l.startsWith('?')) on = false;
        if (on) for (const t of l.replace(/^=.*$/, '').match(/[a-z][a-z0-9]*/g) ?? []) known.add(t);
      }
      const extra = [...new Set(JOBS.filter((j) => j.bank === bank).flatMap((j) => j.tags))].filter((t) => !known.has(t));
      expect(extra, bank).toEqual([]);
    }
  });
});
