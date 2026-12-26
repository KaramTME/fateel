/**
 * Wikidata importer: grows the knowledge banks with verified entities that have an Arabic label.
 *
 *   npx tsx scripts/kb/wikidata.ts                 import everything (resumes where it stopped)
 *   npx tsx scripts/kb/wikidata.ts players movies  only these banks
 *   npx tsx scripts/kb/wikidata.ts --list          show the jobs without any network access
 *   npx tsx scripts/kb/wikidata.ts --fresh         ignore cached pages
 *
 * Output: knowledge/sources/wikidata/<bank>.json, tagged with the same tags as knowledge/curated/*.txt.
 * Everything specific (clubs, directors, studios...) is named by its English Wikipedia title and resolved
 * to an item at run time, so the table below can be read and extended without knowing any Q-numbers.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const AGENT = process.env.WIKIDATA_USER_AGENT ?? 'FateelTriviaImporter/1.0 (Arabic party game; set WIKIDATA_USER_AGENT to your contact address)';
const CACHE = '.cache/wikidata', OUT = 'knowledge/sources/wikidata';
const PAGE = 2000, GAP_MS = 1500;

export interface Job {
  bank: string;
  tags: string[];
  /** SPARQL triples that select ?item. `{Title of article}` stands for the item of that English Wikipedia article. */
  where: string;
  /** Lowest number of Wikipedia editions: keeps out entities nobody could be expected to name. */
  links: number;
  /** Also read the year of this property into a y#### tag. */
  year?: 'P577';
}
type Pairs = Record<string, string>; // tag -> English Wikipedia title
const each = (p: Pairs, make: (title: string, tag: string) => Omit<Job, 'tags'> & { tags?: string[] }): Job[] =>
  Object.entries(p).map(([tag, title]) => { const j = make(title, tag); return { ...j, tags: [...(j.tags ?? []), tag] }; });

const HUMAN = '?item wdt:P31 wd:Q5 .', PLAYER = `${HUMAN} ?item wdt:P106 wd:Q937857 .`;
const FILM = '?item wdt:P31/wdt:P279* wd:Q11424 .', GAME = '?item wdt:P31 wd:Q7889 .', TV = '?item wdt:P31/wdt:P279* wd:Q5398426 .';
const film = (prop: string, links = 12) => (t: string) => ({ bank: 'movies', where: `${FILM} ?item ${prop} {${t}} .`, links, year: 'P577' as const });
const game = (prop: string, links = 8) => (t: string) => ({ bank: 'games', where: `${GAME} ?item ${prop} {${t}} .`, links, year: 'P577' as const });
const person = (bank: string, occupation: string, links: number, tags: string[]): Job => ({ bank, tags, where: `${HUMAN} ?item wdt:P106 {${occupation}} .`, links });
const NATIONS: Pairs = { bra: 'Brazil', arg: 'Argentina', fra: 'France', esp: 'Spain', ger: 'Germany', ita: 'Italy', por: 'Portugal', ned: 'Netherlands', bel: 'Belgium', cro: 'Croatia', ury: 'Uruguay', col: 'Colombia', chi: 'Chile', mex: 'Mexico', swe: 'Sweden', den: 'Denmark', nor: 'Norway', pol: 'Poland', ser: 'Serbia', tur: 'Turkey', sui: 'Switzerland', aut: 'Austria', sen: 'Senegal', civ: 'Ivory Coast', cmr: 'Cameroon', nga: 'Nigeria', gha: 'Ghana', jpn: 'Japan', kor: 'South Korea' };
const ARAB: Pairs = { sau: 'Saudi Arabia', egy: 'Egypt', mar: 'Morocco', alg: 'Algeria', tun: 'Tunisia', syr: 'Syria', irq: 'Iraq', jor: 'Jordan', qat: 'Qatar', uae: 'United Arab Emirates', kuw: 'Kuwait', omn: 'Oman' };
const CLUBS: Pairs = { rma: 'Real Madrid CF', bar: 'FC Barcelona', atm: 'Atlético Madrid', mun: 'Manchester United F.C.', mci: 'Manchester City F.C.', liv: 'Liverpool F.C.', che: 'Chelsea F.C.', ars: 'Arsenal F.C.', tot: 'Tottenham Hotspur F.C.', juv: 'Juventus FC', mil: 'AC Milan', int: 'Inter Milan', nap: 'SSC Napoli', rom: 'AS Roma', bay: 'FC Bayern Munich', bvb: 'Borussia Dortmund', psg: 'Paris Saint-Germain FC', hil: 'Al Hilal SFC', nas: 'Al-Nassr FC', itt: 'Al-Ittihad Club (Jeddah)', ahl: 'Al-Ahli Saudi FC' };
const CLASSES: [string, string, string[]][] = [ // taxon article, minimum sitelinks, tags
  ['Mammal', '45', ['mammal']], ['Bird', '40', ['bird', 'egg']], ['Actinopterygii', '35', ['fish', 'egg']], ['Reptile', '40', ['rept']], ['Amphibian', '40', ['amph', 'egg']], ['Insect', '35', ['insect', 'egg']], ['Arachnid', '40', ['arach', 'egg']], ['Mollusca', '45', ['moll', 'egg']], ['Crustacean', '45', ['crust', 'egg']], ['Felidae', '30', ['mammal', 'cat', 'carn']], ['Canidae', '30', ['mammal', 'dog']], ['Rodent', '40', ['mammal', 'rod']], ['Primate', '40', ['mammal', 'prim']], ['Cetacea', '35', ['mammal', 'whale', 'sea']], ['Shark', '30', ['fish', 'sea', 'carn']], ['Marsupial', '35', ['mammal', 'mars']], ['Penguin', '30', ['bird', 'egg', 'nofly', 'sea']],
];

export const JOBS: Job[] = [
  // football
  ...each(CLUBS, (t) => ({ bank: 'players', where: `${PLAYER} ?item wdt:P54 {${t}} .`, links: 12 })),
  ...each(NATIONS, (t) => ({ bank: 'players', where: `${PLAYER} { ?item wdt:P1532 {${t}} } UNION { ?item wdt:P27 {${t}} }`, links: 18 })),
  { bank: 'players', tags: ['eng'], where: `${PLAYER} ?item wdt:P1532 {England} .`, links: 18 },
  ...each(ARAB, (t) => ({ bank: 'players', tags: ['arab'], where: `${PLAYER} { ?item wdt:P1532 {${t}} } UNION { ?item wdt:P27 {${t}} }`, links: 5 })),
  ...each({ gk: 'Goalkeeper (association football)', def: 'Defender (association football)', fwd: 'Forward (association football)' }, (t) => ({ bank: 'players', where: `${PLAYER} ?item wdt:P413/wdt:P279* {${t}} .`, links: 25 })),
  { bank: 'players', tags: ['bal'], where: `${PLAYER} ?item wdt:P166 {Ballon d'Or} .`, links: 5 },
  // films
  ...each({ nolan: 'Christopher Nolan', spielberg: 'Steven Spielberg', tarantino: 'Quentin Tarantino', scorsese: 'Martin Scorsese', cameron: 'James Cameron', scott: 'Ridley Scott', hitchcock: 'Alfred Hitchcock', kubrick: 'Stanley Kubrick', fincher: 'David Fincher', villeneuve: 'Denis Villeneuve', jackson: 'Peter Jackson', coppola: 'Francis Ford Coppola', chaplin: 'Charlie Chaplin', kurosawa: 'Akira Kurosawa', chahine: 'Youssef Chahine' }, film('wdt:P57', 6)),
  ...each({ dicaprio: 'Leonardo DiCaprio', hanks: 'Tom Hanks', cruise: 'Tom Cruise', smith: 'Will Smith', pitt: 'Brad Pitt', adel: 'Adel Emam' }, film('wdt:P161', 6)),
  ...each({ pixar: 'Pixar', dreamworks: 'DreamWorks Animation', ghibli: 'Studio Ghibli', illumination: 'Illumination (company)' }, (t, tag) => ({ ...film('wdt:P272', 6)(t), tags: tag === 'pixar' ? ['anim', 'disney'] : tag === 'ghibli' ? ['anim', 'anime'] : ['anim'] })),
  { bank: 'movies', tags: ['disney', 'anim'], where: `${FILM} ?item wdt:P272 {Walt Disney Animation Studios} .`, links: 8, year: 'P577' },
  { bank: 'movies', tags: ['marvel', 'hero'], where: `${FILM} ?item wdt:P272 {Marvel Studios} .`, links: 8, year: 'P577' },
  { bank: 'movies', tags: ['anim'], where: '?item wdt:P31/wdt:P279* {Animated film} .', links: 20, year: 'P577' },
  ...each({ horror: 'Horror film', scifi: 'Science fiction film', war: 'War film', comedy: 'Comedy film', crime: 'Crime film', bio: 'Biographical film', hist: 'Historical film', fantasy: 'Fantasy film', musical: 'Musical film', western: 'Western film', rom: 'Romance film', hero: 'Superhero film' }, film('wdt:P136', 28)),
  ...each({ osc: 'Academy Award for Best Picture', oscanim: 'Academy Award for Best Animated Feature' }, film('wdt:P166', 5)),
  { bank: 'movies', tags: ['arabm', 'egym'], where: `${FILM} ?item wdt:P495 {Egypt} .`, links: 2, year: 'P577' },
  // series
  { bank: 'series', tags: ['foreign'], where: `${TV} ?item wdt:P495 {United States} .`, links: 28 },
  { bank: 'series', tags: ['netflix'], where: `${TV} ?item wdt:P449 {Netflix} .`, links: 18 },
  { bank: 'series', tags: ['hbo'], where: `${TV} ?item wdt:P449 {HBO} .`, links: 18 },
  { bank: 'series', tags: ['tr'], where: `${TV} ?item wdt:P495 {Turkey} .`, links: 6 },
  { bank: 'series', tags: ['anime'], where: '?item wdt:P31/wdt:P279* {Anime} .', links: 18 },
  ...each({ egy: 'Egypt', syr: 'Syria', ksa: 'Saudi Arabia', kwt: 'Kuwait', leb: 'Lebanon' }, (t) => ({ bank: 'series', tags: ['arabs'], where: `${TV} ?item wdt:P495 {${t}} .`, links: 1 })),
  // games
  ...each({ rock: 'Rockstar Games', ubi: 'Ubisoft', ea: 'Electronic Arts', nint: 'Nintendo', sony: 'Sony Interactive Entertainment', ms: 'Xbox Game Studios', capcom: 'Capcom', konami: 'Konami', square: 'Square Enix', valve: 'Valve Corporation', bliz: 'Blizzard Entertainment', activ: 'Activision', namco: 'Bandai Namco Entertainment', sega: 'Sega', beth: 'Bethesda Softworks', from: 'FromSoftware' }, game('(wdt:P178|wdt:P123)')),
  { bank: 'games', tags: ['ps2'], where: `${GAME} ?item wdt:P400 {PlayStation 2} .`, links: 14, year: 'P577' },
  { bank: 'games', tags: ['mob'], where: `${GAME} ?item wdt:P400 {Android (operating system)} .`, links: 16, year: 'P577' },
  ...each({ fps: 'First-person shooter', rpg: 'Role-playing video game', fight: 'Fighting game', plat: 'Platformer', strat: 'Strategy video game', sim: 'Simulation video game', cars: 'Racing game', sportg: 'Sports video game', puz: 'Puzzle video game', horr: 'Survival horror', br: 'Battle royale game' }, game('wdt:P136/wdt:P279*', 14)),
  { bank: 'games', tags: ['goty'], where: `${GAME} ?item wdt:P166 {The Game Award for Game of the Year} .`, links: 5, year: 'P577' },
  // people
  person('actors', 'Actor', 60, ['frgn']),
  ...each({ egy: 'Egypt', syr: 'Syria', leb: 'Lebanon', kwt: 'Kuwait', ksa: 'Saudi Arabia' }, (t) => ({ bank: 'actors', tags: ['arab'], where: `${HUMAN} ?item wdt:P106/wdt:P279* {Actor} . ?item wdt:P27 {${t}} .`, links: 4 })),
  ...['Academy Award for Best Actor', 'Academy Award for Best Actress', 'Academy Award for Best Supporting Actor', 'Academy Award for Best Supporting Actress'].map((t): Job => ({ bank: 'actors', tags: ['frgn', 'osc'], where: `${HUMAN} ?item wdt:P166 {${t}} .`, links: 10 })),
  person('singers', 'Singer', 60, ['frgn']),
  ...each({ egy: 'Egypt', leb: 'Lebanon', syr: 'Syria', irq: 'Iraq', ksa: 'Saudi Arabia', kwt: 'Kuwait', uae: 'United Arab Emirates', mar: 'Morocco', alg: 'Algeria', tun: 'Tunisia', jor: 'Jordan', pal: 'State of Palestine' }, (t) => ({ bank: 'singers', tags: ['arab'], where: `${HUMAN} ?item wdt:P106/wdt:P279* {Singer} . ?item wdt:P27 {${t}} .`, links: 5 })),
  ...each({ phys: 'Physicist', chem: 'Chemist', bio: 'Biologist', math: 'Mathematician', astro: 'Astronomer', inv: 'Inventor' }, (t) => ({ bank: 'people', tags: ['sci'], where: `${HUMAN} ?item wdt:P106 {${t}} .`, links: 55 })),
  ...each({ philo: 'Philosopher', writer: 'Writer', poet: 'Poet', art: 'Painter' }, (t) => ({ bank: 'people', where: `${HUMAN} ?item wdt:P106 {${t}} .`, links: 60 })),
  ...['Nobel Prize in Physics', 'Nobel Prize in Chemistry', 'Nobel Prize in Physiology or Medicine'].map((t, i): Job => ({ bank: 'people', tags: ['sci', 'nob', ['phys', 'chem', 'med'][i]], where: `${HUMAN} ?item wdt:P166 {${t}} .`, links: 5 })),
  { bank: 'people', tags: ['writer', 'nob', 'noblit'], where: `${HUMAN} ?item wdt:P166 {Nobel Prize in Literature} .`, links: 5 },
  { bank: 'rulers', tags: ['us'], where: `${HUMAN} ?item wdt:P39 {President of the United States} .`, links: 40 },
  // nature
  ...CLASSES.map(([t, links, tags]): Job => ({ bank: 'animals', tags, where: `?item wdt:P31 wd:Q16521 . ?item wdt:P171* {${t}} .`, links: Number(links) })),
  // places, companies, other banks (new ones are picked up by the content build as they appear)
  { bank: 'cities', tags: ['city'], where: '?item wdt:P31/wdt:P279* wd:Q515 .', links: 50 },
  { bank: 'mountains', tags: ['mountain'], where: '?item wdt:P31 wd:Q8502 .', links: 25 },
  { bank: 'rivers', tags: ['river'], where: '?item wdt:P31 wd:Q4022 .', links: 30 },
  { bank: 'airlines', tags: ['airline'], where: '?item wdt:P31 wd:Q46970 .', links: 10 },
  { bank: 'books', tags: ['book'], where: '?item wdt:P31/wdt:P279* {Literary work} .', links: 35 },
  { bank: 'companies', tags: ['company'], where: '?item wdt:P31/wdt:P279* {Company} .', links: 45 },
  ...each({ de: 'Germany', jp: 'Japan', us: 'United States', gb: 'United Kingdom', it: 'Italy', fr: 'France', cn: 'China', kr: 'South Korea', se: 'Sweden', ru: 'Russia' }, (t) => ({ bank: 'carmakers', where: `?item wdt:P31/wdt:P279* wd:Q786820 . ?item wdt:P17 {${t}} .`, links: 10 })),
  ...each({ toyota: 'Toyota', ford: 'Ford Motor Company', nissan: 'Nissan', bmw: 'BMW', honda: 'Honda', mercedes: 'Mercedes-Benz', chevrolet: 'Chevrolet', hyundai: 'Hyundai Motor Company' }, (t) => ({ bank: 'carmodels', where: `?item wdt:P31/wdt:P279* wd:Q3231690 . ?item (wdt:P176|wdt:P1716) {${t}} .`, links: 8 })),
];

// ---------------------------------------------------------------- pure transforms (covered by tests/fixtures)

export interface SparqlJson { results: { bindings: Record<string, { value: string; 'xml:lang'?: string }>[] } }
export interface Entity { text: string; aliases: string[]; en: string; tags: string[]; fame: number }
export interface Raw { ar: string; en: string; links: number; tags: Set<string>; aliases: Set<string> }
export type Items = Map<string, Raw>;

const qid = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);
/** "بلاك (فيلم)" -> "بلاك", and no diacritics, tatweel or invisible marks. */
export const cleanLabel = (s: string) => s.normalize('NFC').replace(/[\u064b-\u0652\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
const arabic = (s: string) => /[\u0621-\u064a]/.test(s) && !/[A-Za-z]/.test(s);

/** Adds one page of results for a job. Returns how many rows the page had, to know whether another follows. */
export function absorb(items: Items, job: Pick<Job, 'tags'>, page: SparqlJson): number {
  for (const b of page.results.bindings) {
    const ar = cleanLabel(b.ar?.value ?? '');
    if (!arabic(ar) || ar.length < 2) continue; // an Arabic label is required
    const id = qid(b.item.value);
    let r = items.get(id);
    if (!r) items.set(id, (r = { ar, en: cleanLabel(b.en?.value ?? ''), links: 0, tags: new Set(), aliases: new Set() }));
    r.links = Math.max(r.links, Number(b.links?.value ?? 0));
    for (const t of job.tags) r.tags.add(t);
    const y = b.year?.value; // several release dates: keep the earliest
    if (y) { const old = [...r.tags].find((t) => /^y\d{4}$/.test(t)); if (!old || Number(old.slice(1)) > Number(y)) { if (old) r.tags.delete(old); r.tags.add('y' + y); } }
  }
  return page.results.bindings.length;
}
export function absorbAliases(items: Items, page: SparqlJson) {
  for (const b of page.results.bindings) { const r = items.get(qid(b.item.value)); const a = cleanLabel(b.alias?.value ?? ''); if (r && a.length > 1 && a.length <= 40) r.aliases.add(a); }
}
/** Same Arabic name twice means two different things a player cannot tell apart: the famous one keeps the short aliases. */
export function finish(items: Items): Entity[] {
  const out: Entity[] = [], seen = new Map<string, Entity>();
  for (const r of [...items.values()].sort((a, b) => b.links - a.links)) {
    const twin = seen.get(r.ar);
    if (twin) { twin.tags = [...new Set([...twin.tags, ...[...r.tags].filter((t) => !/^y\d{4}$/.test(t))])]; continue; }
    const aliases = [...r.aliases].filter((a) => a !== r.ar && a !== r.en);
    if (r.en) aliases.unshift(r.en);
    const e: Entity = { text: r.ar, aliases: aliases.slice(0, 12), en: r.en, tags: [...r.tags], fame: r.links };
    seen.set(r.ar, e); out.push(e);
  }
  return out;
}
export const titlesIn = (where: string) => [...where.matchAll(/\{([^{}?]+?)\}/g)].map((m) => m[1]).filter((t) => !/[?.]|wdt:/.test(t) || /F\.C\./.test(t));
export function fill(where: string, ids: Map<string, string>): string | null {
  let ok = true;
  const q = where.replace(/\{([^{}?]+?)\}/g, (all, t) => (titlesIn(all).length ? ids.has(t) ? 'wd:' + ids.get(t) : ((ok = false), all) : all));
  return ok ? q : null;
}
export function pageQuery(job: Job, where: string, offset: number): string {
  return `SELECT ?item ?ar ?en ?links ${job.year ? '(MIN(YEAR(?date)) AS ?year)' : ''} WHERE {
  { SELECT DISTINCT ?item ?links WHERE { ${where} ?item wikibase:sitelinks ?links . FILTER(?links >= ${job.links}) ?item rdfs:label ?has . FILTER(LANG(?has) = "ar") } ORDER BY DESC(?links) ?item LIMIT ${PAGE} OFFSET ${offset} }
  ?item rdfs:label ?ar . FILTER(LANG(?ar) = "ar")
  OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en) = "en") }
  ${job.year ? `OPTIONAL { ?item wdt:${job.year} ?date }` : ''}
}${job.year ? ' GROUP BY ?item ?ar ?en ?links' : ''}`;
}
const quote = (t: string) => `"${t.replace(/["\\]/g, '\\$&')}"@en`;
const titleQuery = (titles: string[]) => `SELECT ?item ?title WHERE { VALUES ?title { ${titles.map(quote).join(' ')} } ?a schema:name ?title ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?item }`;
const aliasQuery = (ids: string[]) => `SELECT ?item ?alias WHERE { VALUES ?item { ${ids.map((i) => 'wd:' + i).join(' ')} } ?item skos:altLabel ?alias . FILTER(LANG(?alias) IN ("ar", "en")) }`;

// ---------------------------------------------------------------- network

let last = 0;
async function sparql(query: string, fresh: boolean): Promise<SparqlJson> {
  const file = `${CACHE}/${createHash('sha1').update(query).digest('hex')}.json`;
  if (!fresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let attempt = 0; ; attempt++) {
    await new Promise((r) => setTimeout(r, Math.max(0, last + GAP_MS - Date.now())));
    last = Date.now();
    let wait = Math.min(60000, 3000 * 2 ** attempt), why: string;
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', body: new URLSearchParams({ query }), headers: { accept: 'application/sparql-results+json', 'user-agent': AGENT }, signal: AbortSignal.timeout(90000) });
      if (r.ok) { const json = (await r.json()) as SparqlJson; writeFileSync(file, JSON.stringify(json)); return json; }
      if (r.status === 400) throw Object.assign(new Error('bad query: ' + (await r.text()).slice(0, 300)), { fatal: true });
      if (r.status === 403) throw Object.assign(new Error('access refused (403): this network or user agent may not use the service'), { fatal: true });
      const after = Number(r.headers.get('retry-after')); if (after) wait = after * 1000;
      why = 'HTTP ' + r.status;
    } catch (e: any) { if (e.fatal) throw e; why = e.message; }
    if (attempt >= 5) throw new Error(`gave up after ${attempt + 1} tries: ${why}`);
    console.warn(`  ${why}; trying again in ${Math.round(wait / 1000)}s`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

async function main(args: string[]) {
  const banks = args.filter((a) => !a.startsWith('--')), fresh = args.includes('--fresh');
  const jobs = JOBS.filter((j) => !banks.length || banks.includes(j.bank));
  if (args.includes('--list')) { for (const j of jobs) console.log(j.bank.padEnd(10), j.tags.join(' ').padEnd(22), j.where); console.log(jobs.length, 'jobs'); return; }
  mkdirSync(CACHE, { recursive: true }); mkdirSync(OUT, { recursive: true });

  const titles = [...new Set(jobs.flatMap((j) => titlesIn(j.where)))], ids = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 60) for (const b of (await sparql(titleQuery(titles.slice(i, i + 60)), fresh)).results.bindings) ids.set(b.title.value, qid(b.item.value));
  const missing = titles.filter((t) => !ids.has(t));
  if (missing.length) console.warn('No Wikipedia article with this exact title (jobs skipped):', missing.join(' | '));

  const failed: string[] = [];
  for (const bank of new Set(jobs.map((j) => j.bank))) {
    const items: Items = new Map();
    for (const job of jobs.filter((j) => j.bank === bank)) {
      const where = fill(job.where, ids); if (!where) { failed.push(`${bank}/${job.tags.join('+')}: unresolved title`); continue; }
      try { for (let offset = 0; ; offset += PAGE) if (absorb(items, job, await sparql(pageQuery(job, where, offset), fresh)) < PAGE * 0.95) break; }
      catch (e: any) { failed.push(`${bank}/${job.tags.join('+')}: ${e.message}`); if (/refused/.test(e.message)) throw e; }
    }
    const keys = [...items.keys()];
    for (let i = 0; i < keys.length; i += 250) try { absorbAliases(items, await sparql(aliasQuery(keys.slice(i, i + 250)), fresh)); } catch (e: any) { failed.push(`${bank} aliases ${i}: ${e.message}`); }
    const entities = finish(items);
    if (!entities.length) { console.warn(bank, 'came back empty, keeping the previous file'); continue; }
    writeFileSync(`${OUT}/${bank}.json`, JSON.stringify({ bank, retrieved: new Date().toISOString().slice(0, 10), license: 'CC0-1.0', source: 'https://www.wikidata.org', entities }));
    console.log(bank.padEnd(10), entities.length, 'entities');
  }
  if (failed.length) { console.warn(`\n${failed.length} jobs did not finish; run the same command again to retry them:\n  ` + failed.join('\n  ')); process.exitCode = 1; }
  else console.log('\nNow run: npm run content:build && npm run content:audit');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
