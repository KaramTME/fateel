/** Boils the raw datasets in .cache/raw down to small, reviewable snapshots in knowledge/sources. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { decode } from '@msgpack/msgpack';
import worldCountries from 'world-countries/countries.json';
import { normalize } from '../../shared/arabic';
import { parseCsv } from './csv';

const raw = (f: string) => readFileSync(`.cache/raw/${f}`, 'utf8');
const save = (f: string, data: unknown) => { const s = JSON.stringify(data); writeFileSync(`knowledge/sources/${f}`, s); console.log(f, (s.length / 1024).toFixed(0) + 'KB'); };
mkdirSync('knowledge/sources', { recursive: true });

// --- countries
const pops = new Map<string, number>(JSON.parse(raw('dr_countries.json')).map((c: any) => [c.iso2, Number(c.population) || 0]));
const by3 = new Map((worldCountries as any[]).map((c) => [c.cca3, c.cca2]));
save('countries.json', (worldCountries as any[]).map((c) => ({
  c: c.cca2, en: c.name.common, region: c.region, sub: c.subregion, land: c.landlocked, area: c.area, pop: pops.get(c.cca2) ?? 0,
  langs: Object.keys(c.languages ?? {}), cur: Object.keys(c.currencies ?? {}), borders: (c.borders ?? []).map((b: string) => by3.get(b)).filter(Boolean),
})));

// --- word frequencies (zipf scale) for familiarity
const packed: any = decode(gunzipSync(readFileSync('.cache/raw/large_ar.msgpack.gz')));
const freq = new Map<string, number>();
packed.slice(1).forEach((bucket: string[], i: number) => { for (const w of bucket) { const n = normalize(w); if (n && !n.includes(' ') && /^[\u0600-\u06ff]+$/.test(n)) { const z = +(9 - i / 100).toFixed(2); if (z >= 1.5 && (freq.get(n) ?? 0) < z) freq.set(n, z); } } });
writeFileSync('knowledge/sources/freq-ar.json.gz', gzipSync(JSON.stringify([...freq].map(([w, z]) => w + '|' + z).join('\n'))));
console.log('freq words', freq.size);

// --- cities with an Arabic name
const FOREIGN = /[پچژگڤۆێەھیکہےںٹڈڑېۇۋۈڭۀځڅښړټډڼۍئ\u0671\u06d0-\u06ff]/; // Persian, Urdu, Kurdish, Pashto, Uyghur spellings
const tidy = (s: string) => s.normalize('NFC').replace(/[\u064b-\u0652\u0640\u200c-\u200f]/g, '').replace(/[،,(].*$/, '').replace(/\s+/g, ' ').trim();
const known = (s: string) => { const t = normalize(s).split(' '); return Math.min(...t.map((x) => freq.get(x) ?? freq.get(x.replace(/^ال/, '')) ?? 0)); };
const cities: any[] = [];
for (const v of Object.values<any>(JSON.parse(raw('cities15000.json')))) {
  const ar = [...new Set((v.alternatenames as string[]).filter((a) => /^[\u0621-\u064a\u0670-\u06ff\u064b-\u0652 \-،,()]+$/.test(a) && !FOREIGN.test(a)).map(tidy))].filter((a) => a.length > 1 && normalize(a).length > 2);
  if (!ar.length) continue;
  ar.sort((a, b) => known(b) - known(a) || Number(/[أإآة]/.test(b)) - Number(/[أإآة]/.test(a)) || a.length - b.length);
  // among spellings that normalise the same, show the fully written one (hamza, taa marbuta)
  const best = ar.filter((a) => normalize(a) === normalize(ar[0])).sort((a, b) => Number(/[أإآة]/.test(b)) - Number(/[أإآة]/.test(a)))[0];
  cities.push([best, ar.filter((a) => a !== best).slice(0, 6), v.name, v.countrycode, v.population, +v.latitude.toFixed(1), +known(best).toFixed(2)]);
}
cities.sort((a, b) => b[4] - a[4]);
save('cities.json', cities);

// --- provinces / states and languages from CLDR
const subs: Record<string, string[]> = {};
for (const m of raw('sub_ar.xml').matchAll(/<subdivision type="([a-z]{2})([a-z0-9]+)"[^>]*>([^<]+)</g)) (subs[m[1].toUpperCase()] ??= []).push(m[3].trim());
save('subdivisions.json', subs);
const main = raw('cldr_ar.xml');
save('languages.json', [...main.matchAll(/<language type="([a-z]{2,3})"(?![^>]*alt=)[^>]*>([^<]+)<\/language>/g)].map((m) => [m[1], m[2]]));

// --- football: national teams
const results = parseCsv(raw('intl_results.csv'));
const comps: Record<string, string> = { 'FIFA World Cup': 'wc', 'African Cup of Nations': 'afcon', 'AFC Asian Cup': 'asian', 'Copa América': 'copa', 'UEFA Euro': 'euro', 'Gold Cup': 'gold', 'Arab Cup': 'arabcup' };
const played: Record<string, Record<string, Set<string>>> = {}; const beat: Record<string, Set<string>> = {}; const wcMet: Record<string, Set<string>> = {};
const shoot = new Map(parseCsv(raw('intl_shoot.csv')).map((r) => [r.date + r.home_team + r.away_team, r.winner]));
for (const r of results) {
  if (r.home_score === 'NA' || r.home_score === '') continue;
  const { home_team: h, away_team: a } = r, year = r.date.slice(0, 4);
  const c = comps[r.tournament];
  if (c) for (const t of [h, a]) ((played[c] ??= {})[t] ??= new Set()).add(year);
  if (c === 'wc') { (wcMet[h] ??= new Set()).add(a); (wcMet[a] ??= new Set()).add(h); }
  const d = Number(r.home_score) - Number(r.away_score);
  const w = d > 0 ? h : d < 0 ? a : shoot.get(r.date + h + a);
  if (w) (beat[w === h ? a : h] ??= new Set()).add(w);
}
const plain = (o: Record<string, Set<string>>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v].sort()]));
save('national-teams.json', { through: results.at(-1)!.date, played: Object.fromEntries(Object.entries(played).map(([k, v]) => [k, plain(v)])), beatenBy: plain(beat), wcMet: plain(wcMet) });

// --- football: men who played at or scored in World Cups, and every international goalscorer
const men = new Set(parseCsv(raw('wc_players.csv')).filter((p) => p.female === '0').map((p) => p.player_id));
type P = { g: string; f: string; t: string; wc?: number[]; n10?: 1; wcg?: number; ig?: number; gk?: 1; last?: number };
const players = new Map<string, P>();
const clean = (s: string) => (s === 'not applicable' ? '' : s);
for (const s of parseCsv(raw('wc_squads.csv'))) {
  if (!men.has(s.player_id)) continue;
  const p = players.get(s.player_id) ?? { g: clean(s.given_name), f: s.family_name, t: s.team_name, wc: [] };
  p.wc!.push(Number(s.tournament_id.slice(3))); if (s.shirt_number === '10') p.n10 = 1; if (s.position_code === 'GK') p.gk = 1;
  players.set(s.player_id, p);
}
for (const g of parseCsv(raw('wc_goals.csv'))) { const p = players.get(g.player_id); if (p && g.own_goal === '0') p.wcg = (p.wcg ?? 0) + 1; }
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z ]/g, '');
const index = new Map([...players.values()].map((p) => [p.t + '|' + fold(`${p.g} ${p.f}`.trim()), p]));
const wcDates = new Set(results.filter((r) => r.tournament === 'FIFA World Cup' && r.date.startsWith('2026')).map((r) => r.date + r.home_team + r.away_team));
for (const g of parseCsv(raw('intl_goals.csv'))) {
  if (g.own_goal === 'TRUE' || !g.scorer || g.scorer === 'NA') continue;
  const key = g.team + '|' + fold(g.scorer);
  let p = index.get(key);
  if (!p) { const t = g.scorer.split(' '); p = { g: t.slice(0, -1).join(' '), f: t.at(-1)!, t: g.team }; index.set(key, p); }
  p.ig = (p.ig ?? 0) + 1; p.last = Math.max(p.last ?? 0, Number(g.date.slice(0, 4)));
  if (wcDates.has(g.date + g.home_team + g.away_team)) p.wcg = (p.wcg ?? 0) + 1;
}
save('footballers.json', [...index.values()]);

// --- elements, surahs, dictionary, film facts used for cross-checking
save('elements.json', JSON.parse(raw('elements.json')).elements.filter((e: any) => e.number <= 118).map((e: any) => ({ n: e.number, s: e.symbol, en: e.name, cat: e.category, ph: e.phase, p: e.period, g: e.group, melt: e.melt, by: e.discovered_by })));
save('surahs.json', JSON.parse(raw('surah.json')).map((s: any) => [s.titleAr, s.type === 'Makkiyah' ? 'mk' : 'md', s.count]));
const NOUNS_FROM = 14084, NOUNS_TO = 52820;
const dic = raw('ar.dic').split('\n'); const words = new Map<string, string>();
dic.forEach((line, i) => {
  if (i < NOUNS_FROM) return;
  const w = line.split(/[\/\t]/)[0].trim();
  if (!/^[\u0621-\u063a\u0641-\u064a]{3,6}$/.test(w)) return;
  const n = normalize(w); if (n.length < 2) return;
  const noun = i < NOUNS_TO; if (!noun && (freq.get(n) ?? 0) < 2.2) return; // verb forms only when really used
  const cur = words.get(w); if (!cur) words.set(w, noun ? 'n' : 'v');
});
writeFileSync('knowledge/sources/dictionary.json.gz', gzipSync(JSON.stringify([...words].map(([w, k]) => w + k).join('\n')))); console.log('dictionary', words.size);
save('films-check.json', JSON.parse(raw('movies.json')).filter((m: any) => m.year >= 1930).map((m: any) => [m.title, m.year, (m.cast ?? []).slice(0, 14)]).filter((m: any) => m[2].length));
