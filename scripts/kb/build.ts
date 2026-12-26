/** curated banks + open-data snapshots -> generated, checked, de-duplicated question pack. */
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { looseKey, normalize } from '../../shared/arabic';
import { arabicSounds, latinSounds } from '../../shared/sound';
import type { ContentPack, WordRule } from '../../shared/content';
import { ALL_LETTERS, LETTER_NAMES, addEnt, bare, isDotless, parseCurated, parseEntry, problems, select, startsWithLetter, type Bank, type Ent, type QDef } from './parse';

const src = (f: string) => JSON.parse(readFileSync(`knowledge/sources/${f}`, 'utf8'));
const srcGz = (f: string): string => JSON.parse(gunzipSync(readFileSync(`knowledge/sources/${f}`)).toString());
const dir = 'knowledge/curated';
const K = parseCurated(readdirSync(dir).filter((f) => f.endsWith('.txt') && f !== 'synonyms.txt').map((name) => ({ name, text: readFileSync(`${dir}/${name}`, 'utf8') })));
const bank = (id: string) => K.banks.get(id)!;
const mk = (id: string, topic: string, kind: Bank['kind']): Bank => { const b: Bank = { id, topic, kind, ents: [], by: new Map() }; K.banks.set(id, b); return b; };

const freq = new Map<string, number>(srcGz('freq-ar.json.gz').split('\n').map((l) => { const i = l.indexOf('|'); return [l.slice(0, i), Number(l.slice(i + 1))]; }));
const zipf = (t: string) => { const w = normalize(t).split(' ').filter((x) => x.length > 1); return w.length ? Math.min(...w.map((x) => freq.get(x) ?? freq.get(x.replace(/^ال/, '')) ?? freq.get('ال' + x) ?? 1)) : 1; };
const fame = (e: Ent) => (e.fame ??= 10 - 1.6 * e.tier + 0.25 * zipf(e.text));

// ---------- optional Wikidata snapshots (npm run kb:wikidata)
let wikidataEntities = 0;
if (existsSync('knowledge/sources/wikidata')) for (const f of readdirSync('knowledge/sources/wikidata').filter((f) => f.endsWith('.json'))) {
  const d = src(`wikidata/${f}`); const b = K.banks.get(d.bank); if (!b) { problems.push(`wikidata: بنك مجهول ${d.bank}`); continue; }
  for (const x of d.entities) { const tier = x.fame >= 120 ? 2 : x.fame >= 60 ? 3 : x.fame >= 25 ? 4 : 5; const e = parseEntry([x.text, ...x.aliases, x.en].filter(Boolean).map((s: string) => s.replace(/[/،{}*]/g, ' ')).join('/'), b.id, tier, x.tags, 'wikidata'); e.verified = true; addEnt(b, e); wikidataEntities++; }
}

// ---------- countries: attach dataset facts
const info = new Map<string, any>(src('countries.json').map((c: any) => [c.c, c]));
const REGION: Record<string, string> = { Europe: 'europe', Asia: 'asia', Africa: 'africa', Americas: 'americas', Oceania: 'oceania' };
const FLAGS = 'AF:kgrw AL:rk DZ:gwr AD:byr AO:rky AG:rkbwy AR:bwy AM:rbo AU:brw AT:rw AZ:brgw BS:byk BH:rw BD:gr BB:byk BY:rgw BE:kyr BZ:brwg BJ:gyr BT:yow BO:ryg BA:byw BW:bwk BR:gybw BN:ywkr BG:wgr BF:rgy BI:rgw KH:brw CM:gry CA:rw CV:bwry CF:bwgyr TD:byr CL:rwb CN:ry CO:ybr KM:ywrbg CG:gyr CD:bry CR:bwr CI:ogw HR:rwb CU:bwr CY:wog CZ:wrb DK:rw DJ:bgwr DM:gykwr DO:brw EC:ybr EG:rwky SV:bw GQ:gwrb ER:grby EE:bkw SZ:byrkw ET:gyrb FJ:bwr FI:wb FR:bwr GA:gyb GM:rbgw GE:wr DE:kry GH:rygk GR:bw GD:ryg GT:bw GN:ryg GW:rygk GY:gyrkw HT:br HN:bw HU:rwg IS:bwr IN:owgb ID:rw IR:gwr IQ:rwkg IE:gwo IT:gwr JM:gyk JP:wr JO:kwgr KZ:by KE:krgw KI:rbyw KP:bwr KR:wrbk KW:gwrk KG:ry LA:rbw LV:rw LB:rwg LS:bwgk LR:rwb LY:rkgw LI:bry LT:ygr LU:rwb MG:wrg MW:krg MY:rwby MV:rgw ML:gyr MT:wr MH:bow MR:gyr MU:rbyg MX:gwr FM:bw MD:byr MC:rw MN:rby ME:ry MA:rg MZ:gkyrw MM:ygrw NA:brgwy NR:byw NP:rbw NL:rwb NZ:brw NI:bw NE:owg NG:gw NO:rwb MK:ry OM:wrg PK:gw PW:by PA:wrb PG:rkyw PY:rwb PE:rw PH:brwy PL:wr PT:gry QA:rw RO:byr RU:wbr RW:byg KN:gykrw LC:bykw VC:byg WS:rbw SM:wb ST:gyrk SA:gw SN:gyr RS:rbw SC:byrwg SL:gwb SG:rw SK:wbr SI:wbr SB:bygw SO:bw ZA:rgbkwy SS:krgwby ES:ry LK:ygor SD:rwkg SR:gwry SE:by CH:rw SY:gwkr TJ:rwgy TZ:gykb TH:rwb TL:rykw TG:gyrw TO:rw TT:rwk TN:rw TR:rw TM:grw TV:brwy UG:kyrw UA:by AE:rgwk GB:brw US:rwb UY:wby UZ:bwgr VU:rgky VE:ybrw VN:ry YE:rwk ZM:grko ZW:gyrkw PS:kwgr VA:yw';
const flags = new Map(FLAGS.split(' ').map((x) => x.split(':') as [string, string]));
const C = bank('countries'), CAP = bank('capitals');
const cc = (e: Ent) => [...e.tags].find((t) => /^[A-Z]{2}$/.test(t));
const byCc = new Map<string, Ent>(C.ents.filter(cc).map((e) => [cc(e)!, e]));
const DOLLAR = new Set('USD CAD AUD NZD SGD BSD BBD BZD GYD JMD TTD LRD NAD FJD XCD SBD TWD SRD'.split(' ')), FRANC = new Set('XOF XAF CHF GNF CDF RWF BIF KMF DJF'.split(' '));
for (const e of [...C.ents, ...CAP.ents]) {
  const code = cc(e), d = code && info.get(code); if (!d) continue;
  e.tags.add(REGION[d.region] ?? 'other'); e.src.add('world-countries'); e.verified = true;
  if (e.bank !== 'countries') { if (byCc.get(code!)?.tags.has('arab')) e.tags.add('arab'); continue; }
  if (d.land) e.tags.add('landlocked'); d.langs.forEach((l: string) => e.tags.add(l)); d.cur.forEach((c: string) => { e.tags.add(c); if (DOLLAR.has(c)) e.tags.add('dollar'); if (FRANC.has(c)) e.tags.add('franc'); });
  for (const f of flags.get(code!) ?? '') e.tags.add('flag' + f);
  if (d.pop > 1e8) e.tags.add('pop100'); if (d.pop > 5e7) e.tags.add('pop50'); if (d.pop > 1e7) e.tags.add('pop10'); if (d.pop && d.pop < 1e6) e.tags.add('popsmall');
  if (d.area > 1e6) e.tags.add('big'); if (d.area && d.area < 30000) e.tags.add('tiny'); if (d.borders.length >= 5) e.tags.add('nb5'); if (d.pop) e.src.add('csc');
}

const defs: QDef[] = [];
const push = (id: string, topic: string, level: number, text: string, kind: Bank['kind'], ents: Ent[], extra: Partial<QDef> = {}) => defs.push({ id, topic, level: level as 1, creative: false, plain: false, text, kind, ents, origin: 'generated', ...extra });
const fromBank = (id: string, level: number, text: string, b: Bank, sel: string, extra: Partial<QDef> = {}) => push(id, b.topic, level, text, b.kind, select(b, sel), { bank: b.id, ...extra });

// ---------- curated questions
for (const p of K.plus) for (const e of select(bank(p.bank), p.sel)) p.q.ents.push(e);
defs.push(...K.qs);
for (const d of K.derived) { const b = bank(d.bank); const h = K.head(d.lv); push(d.id, d.topic === b.topic || d.topic ? d.topic : b.topic, h.level, d.text, b.kind, select(b, d.sel), { ...h, bank: b.id, origin: d.origin }); }

// ---------- countries × facts
const CONT: [string, string][] = [['europe', 'أوروبية'], ['asia', 'آسيوية'], ['africa', 'أفريقية'], ['americas', 'في الأمريكتين']];
const COLORS: [string, string][] = [['r', 'الأحمر'], ['g', 'الأخضر'], ['b', 'الأزرق'], ['y', 'الأصفر'], ['k', 'الأسود'], ['w', 'الأبيض']];
const FACTS: [string, string, number][] = [['landlocked', 'لا تطل على أي بحر', 3], ['star', 'على علمها نجمة أو نجوم', 2], ['monarchy', 'يحكمها ملك أو أمير أو سلطان', 2], ['island', 'عبارة عن جزيرة أو جزر', 2], ['left', 'يقود سكانها السيارات على الجهة اليسرى', 3], ['eng', 'الإنجليزية لغة رسمية فيها', 2], ['fra', 'الفرنسية لغة رسمية فيها', 2], ['pop10', 'يزيد عدد سكانها على 10 ملايين نسمة', 2], ['pop50', 'يزيد عدد سكانها على 50 مليون نسمة', 2], ['popsmall', 'يقل عدد سكانها عن مليون نسمة', 3], ['big', 'تزيد مساحتها على مليون كيلومتر مربع', 3], ['nb5', 'تحدها خمس دول أو أكثر', 3], ['wc', 'شارك منتخبها في كأس العالم للرجال', 2], ...COLORS.map(([c, n]) => ['flag' + c, `في علمها اللون ${n}`, 2] as [string, string, number])];
for (const [c, n] of COLORS) fromBank(`country_flag_${c}`, 1, `اذكر دولة علمها يحتوي على اللون ${n}`, C, `flag${c}`);
fromBank('country_pop100', 2, 'اذكر دولة يزيد عدد سكانها على 100 مليون نسمة', C, 'pop100'); fromBank('country_pop50', 2, 'اذكر دولة يزيد عدد سكانها على 50 مليون نسمة', C, 'pop50'); fromBank('country_small', 3, 'اذكر دولة يقل عدد سكانها عن مليون نسمة', C, 'popsmall'); fromBank('country_big', 2, 'اذكر دولة تزيد مساحتها على مليون كيلومتر مربع', C, 'big'); fromBank('country_tiny', 3, 'اذكر دولة صغيرة تقل مساحتها عن 30 ألف كيلومتر مربع', C, 'tiny'); fromBank('country_nb5', 3, 'اذكر دولة تحدها خمس دول أو أكثر', C, 'nb5'); fromBank('country_dollar', 3, 'اذكر دولة عملتها الرسمية اسمها دولار', C, 'dollar'); fromBank('country_franc', 3, 'اذكر دولة عملتها الرسمية اسمها فرنك', C, 'franc'); fromBank('country_oceania', 3, 'اذكر دولة في قارة أوقيانوسيا', C, 'oceania'); fromBank('country_arab_af', 1, 'اذكر دولة عربية تقع في أفريقيا', C, 'arab africa'); fromBank('country_arab_as', 1, 'اذكر دولة عربية تقع في آسيا', C, 'arab asia'); fromBank('country_nodots', 3, 'اذكر دولة لا يحتوي اسمها على نقاط', C, 'nodots'); fromBank('country_5', 2, 'اذكر دولة يتكون اسمها من خمسة أحرف (بدون «ال» التعريف)', C, '#5'); fromBank('country_6', 2, 'اذكر دولة يتكون اسمها من ستة أحرف (بدون «ال» التعريف)', C, '#6'); fromBank('capital_nodots', 3, 'اذكر عاصمة لا يحتوي اسمها على نقاط', CAP, 'nodots'); fromBank('capital_4', 3, 'اذكر عاصمة يتكون اسمها من أربعة أحرف (بدون «ال» التعريف)', CAP, '#4'); fromBank('capital_noalef', 3, 'اذكر عاصمة لا يحتوي اسمها على حرف الألف', CAP, '!~ا');
for (const [ct, adj] of CONT) { const all = select(C, ct).length; for (const [f, phrase, lv] of FACTS) { const n = select(C, `${ct} ${f}`).length; if (n >= 9 && n <= all * 0.85) fromBank(`country_${ct}_${f}`, Math.max(lv, 2), `اذكر دولة ${adj} ${phrase}`, C, `${ct} ${f}`); } }
for (let i = 0; i < COLORS.length; i++) for (let j = i + 1; j < COLORS.length; j++) fromBank(`country_flags_${COLORS[i][0]}${COLORS[j][0]}`, 2, `اذكر دولة يجتمع في علمها اللونان ${COLORS[i][1]} و${COLORS[j][1]}`, C, `flag${COLORS[i][0]} flag${COLORS[j][0]}`);
for (const e of C.ents) { const d = cc(e) && info.get(cc(e)!); if (!d || e.tier > 4 || e.quiet) continue; const nb = d.borders.map((b: string) => byCc.get(b)).filter(Boolean) as Ent[]; if (nb.length >= 7) push(`borders_${d.c}`, 'geo', 3, `اذكر دولة لها حدود برية مع ${e.text}`, 'proper', nb, { bank: 'countries' }); }

// ---------- letter challenges: canonical spelling decides
for (const f of K.letterFamilies) for (const L of ALL_LETTERS) { const b = bank(f.bank); const ents = select(b, f.sel).filter((e) => startsWithLetter(e.text, L) && /[\u0600-\u06ff]/.test(e.text)); const min = b.kind === 'name' ? 10 : 9; if (ents.length >= min) push(`${f.base}_l_${L}`, b.id === 'countries' || b.id === 'capitals' ? 'geo' : b.kind === 'person' ? b.topic : 'words', f.level, f.text.replace('{L}', LETTER_NAMES[L]), b.kind, ents, { bank: b.id }); }

// ---------- cities
const loose = (s: string) => looseKey(normalize(s));
const CITY = mk('cities', 'geo', 'proper');
const spelling = new Map<string, Ent>(); // prefer the editors' spelling when we have one
for (const e of [...CAP.ents, ...[...K.pools.values()].flat(), ...K.qs.filter((q) => q.id === 'arab_city').flatMap((q) => q.ents)]) if (!spelling.has(loose(e.text))) spelling.set(loose(e.text), e);
const cityBy = new Map<string, Ent>();
const capKey = new Set(CAP.ents.map((e) => loose(e.text) + cc(e)));
for (const [name, aliases, en, code, pop, lat, z] of src('cities.json') as [string, string[], string, string, number, number, number][]) {
  if (['IL', 'XK', 'TW'].includes(code)) continue;
  const cur = spelling.get(loose(name)) ?? aliases.map((a) => spelling.get(loose(a))).find(Boolean);
  if (!cur && (/ى\S|[ٱٲٳ]|ااا|(?:^| )\S(?: |$)|^(?:دوله|الم|اله|سور)$/.test(name))) continue; // damaged spellings in the source
  const foreignTwin = cur && cur.bank === 'capitals' && cc(cur) !== code; // الرياض in Morocco is not the famous one
  const text = cur?.text ?? name.replace(/ى$/, (m) => (aliases.some((a) => a.endsWith('ي')) ? 'ي' : m)); const key = code + loose(text); if (loose(text).length < 3) continue;
  const old = cityBy.get(key); if (old) { for (const a of [name, ...aliases, en]) if (!old.aliases.includes(a)) old.aliases.push(a); continue; }
  const e: Ent = { bank: 'cities', text, aliases: [...new Set([...(cur?.aliases ?? []), name, ...aliases, en])].filter((a) => a !== text), tags: new Set([code, 'c' + (REGION[info.get(code)?.region] ?? 'x')]), tier: 3, quiet: !cur && z < 1.3, src: new Set(['geonames']), verified: true, fame: cur && !foreignTwin ? Math.max(10 - 1.6 * cur.tier, 0) + 0.4 * (Math.log10(pop) - 4) : Math.min(z, 2.6) + 1.2 * (Math.log10(pop) - 4) };
  if (pop >= 1e6) e.tags.add('m1'); if (pop >= 5e6) e.tags.add('m5'); if (lat < 0) e.tags.add('south'); if (capKey.has(loose(text) + code)) e.tags.add('capital'); if (byCc.get(code)?.tags.has('arab')) e.tags.add('arab');
  cityBy.set(key, e); CITY.ents.push(e);
}
const addPool = (pool: string, code: string) => { for (const p of K.pools.get(pool) ?? []) if (!cityBy.has(code + loose(p.text))) { const e: Ent = { ...p, bank: 'cities', tags: new Set([code, 'c' + REGION[info.get(code)!.region]]) }; if (byCc.get(code)?.tags.has('arab')) e.tags.add('arab'); cityBy.set(code + loose(p.text), e); CITY.ents.push(e); } };
addPool('us_city', 'US'); addPool('turkey_city', 'TR'); addPool('egypt_city', 'EG');
const subs = src('subdivisions.json') as Record<string, string[]>;
const LEAD = /^(?:تصنيف:\s*)?(?:ولاية|محافظة|إمارة|امارة|مقاطعة|إقليم|اقليم|منطقة|جهة|قسم|إدارة|مديرية|بلدية|كانتون|حاكمية|جمهورية|مدينة|أوبلاست|كراي|فويفود\S*|بلدة)\s+/;
const SUBW: Record<string, string> = { US: 'ولاية', IN: 'ولاية', NG: 'ولاية', BR: 'ولاية', MX: 'ولاية', AU: 'ولاية', DE: 'ولاية', MY: 'ولاية', VE: 'ولاية', SD: 'ولاية', DZ: 'ولاية', TN: 'ولاية', TR: 'ولاية', EG: 'محافظة', IQ: 'محافظة', SY: 'محافظة', YE: 'محافظة', JO: 'محافظة', OM: 'محافظة', JP: 'محافظة', IR: 'محافظة', MA: 'جهة أو إقليمًا', SA: 'منطقة إدارية', CN: 'مقاطعة', CA: 'مقاطعة', AR: 'مقاطعة', ES: 'مقاطعة أو إقليمًا', IT: 'مقاطعة أو إقليمًا', FR: 'مقاطعة أو إقليمًا', CH: 'كانتونًا' };
for (const e of C.ents) {
  const code = cc(e); if (!code || e.quiet || code === 'IL') continue; const lv = Math.min(3, Math.max(1, e.tier - (e.tags.has('arab') ? 1 : 0)));
  const cs = CITY.ents.filter((x) => x.tags.has(code));
  const known = cs.filter((x) => fame(x) >= 3).length;
  if (cs.length >= 14 && known >= 7 && e.tier <= 4) push(`city_${code}`, 'geo', Math.max(lv, known >= 25 ? 1 : 2), `اذكر مدينة في ${e.text}`, 'proper', cs, { bank: 'cities' });
  const big = cs.filter((x) => x.tags.has('m1')); if (big.length >= 14 && e.tier <= 3) push(`city1m_${code}`, 'geo', 3, `اذكر مدينة في ${e.text} يزيد عدد سكانها على مليون نسمة`, 'proper', big, { bank: 'cities' });
  const seen = new Set<string>();
  const list = (code === 'US' ? K.pools.get('us_state')! : (subs[code] ?? []).filter((n) => /^[\u0600-\u06ff\s\-()]+$/.test(n.replace(LEAD, ''))).map((n) => { const t = n.replace(LEAD, '').replace(/\s*\(.*$/, '').trim(); const s = spelling.get(loose(t)); return { bank: 'subdiv', text: s?.text ?? t, aliases: [n, ...(s?.aliases ?? [])], tags: new Set([code]), tier: 4, quiet: false, src: new Set(['cldr']), verified: true, fame: Math.min(Math.max(zipf(t), 1), 3.2) + (s ? 3 : 0) } as Ent; })).filter((x) => { const k = loose(x.text); if (k.length < 3 || seen.has(k)) return false; seen.add(k); return true; });
  if (list.length >= 13 && e.tier <= 3 && list.filter((x) => zipf(x.text) >= 2.2).length >= 7) push(`sub_${code}`, 'geo', code === 'US' ? 2 : 3, `اذكر ${SUBW[code] ?? 'محافظة أو مقاطعة'} في ${e.text}`, 'proper', list, { bank: 'subdiv' });
}
fromBank('city_world', 1, 'اذكر مدينة كبيرة يزيد عدد سكانها على مليون نسمة', CITY, 'm1'); fromBank('city_5m', 2, 'اذكر مدينة يزيد عدد سكانها على 5 ملايين نسمة', CITY, 'm5'); fromBank('city_south', 3, 'اذكر مدينة تقع جنوب خط الاستواء', CITY, 'south'); fromBank('city_nodots', 2, 'اذكر مدينة لا يحتوي اسمها على نقاط', CITY, 'nodots'); fromBank('city_3', 2, 'اذكر مدينة يتكون اسمها من ثلاثة أحرف (بدون «ال» التعريف)', CITY, '#3'); fromBank('city_4', 2, 'اذكر مدينة يتكون اسمها من أربعة أحرف (بدون «ال» التعريف)', CITY, '#4');
for (const [c, adj] of [['europe', 'أوروبية'], ['asia', 'آسيوية'], ['africa', 'أفريقية'], ['americas', 'في الأمريكتين']]) { fromBank(`city_${c}`, c === 'europe' ? 1 : 2, `اذكر مدينة ${adj} ليست عاصمة`, CITY, `c${c} !capital`); fromBank(`city1m_${c}`, 3, `اذكر مدينة ${adj} يزيد عدد سكانها على مليون نسمة`, CITY, `c${c} m1`); }
for (const L of ALL_LETTERS) { const es = CITY.ents.filter((e) => startsWithLetter(e.text, L)); if (es.filter((e) => fame(e) > 4).length >= 9) push(`city_l_${L}`, 'words', 2, `اذكر مدينة في العالم يبدأ اسمها بحرف ${LETTER_NAMES[L]}`, 'proper', es, { bank: 'cities' }); }

// ---------- languages, elements, surahs
const LANG = mk('languages', 'geo', 'proper');
for (const [code, n] of src('languages.json') as [string, string][]) { if (/[()،]|لغات|غير|محتوى|مبسط|لغة|\d/.test(n) || n.split(' ').length > 2) continue; const z = zipf(n); addEnt(LANG, { bank: 'languages', text: n, aliases: [n.replace(/^ال/, '')], tags: new Set([code]), tier: 3, quiet: z < 1.6, src: new Set(['cldr']), verified: true, fame: Math.min(z, 4.5) * 1.4 + (code.length === 2 ? 2 : 0) - (n.includes(' ') ? 3 : 0) }); }
fromBank('language', 1, 'اذكر لغة من لغات العالم', LANG, '*');
for (const L of ALL_LETTERS) { const es = LANG.ents.filter((e) => startsWithLetter(e.text, L)); if (es.filter((e) => fame(e) > 4.5).length >= 5 && es.length >= 10) push(`language_l_${L}`, 'words', 3, `اذكر لغة يبدأ اسمها بحرف ${LETTER_NAMES[L]} (بدون «ال»)`, 'proper', es, { bank: 'languages' }); }
const EL = mk('elements', 'science', 'proper');
const EL_AR = 'هيدروجين هيليوم ليثيوم بيريليوم بورون كربون نيتروجين/نتروجين/آزوت أكسجين/أوكسجين فلور نيون صوديوم مغنيسيوم/ماغنسيوم/مغنزيوم ألومنيوم/ألمنيوم سيليكون/سليكون فوسفور/فسفور كبريت كلور أرغون/أرجون بوتاسيوم كالسيوم سكانديوم تيتانيوم فاناديوم كروم منغنيز حديد كوبالت نيكل نحاس زنك/خارصين غاليوم/جاليوم جرمانيوم زرنيخ سيلينيوم بروم كريبتون روبيديوم سترونتيوم/سترونشيوم إتريوم زركونيوم نيوبيوم موليبدينوم/موليبدنوم تكنيشيوم/تكنيتيوم روثينيوم روديوم بلاديوم/بالاديوم فضة كادميوم إنديوم قصدير أنتيمون/إثمد تيلوريوم يود زينون سيزيوم باريوم لانثانوم سيريوم براسيوديميوم نيوديميوم بروميثيوم ساماريوم يوروبيوم غادولينيوم/جادولينيوم تيربيوم ديسبروسيوم هولميوم إربيوم ثوليوم إتيربيوم لوتيتيوم هافنيوم تنتالوم تنغستن/تنجستن رينيوم أوزميوم إيريديوم بلاتين ذهب زئبق ثاليوم رصاص بزموت بولونيوم أستاتين رادون فرانسيوم راديوم أكتينيوم ثوريوم بروتكتينيوم يورانيوم نبتونيوم بلوتونيوم أمريسيوم كوريوم بركليوم كاليفورنيوم أينشتاينيوم فيرميوم مندليفيوم نوبليوم لورنسيوم رذرفورديوم دوبنيوم سيبورغيوم بوريوم هاسيوم مايتنريوم دارمشتاتيوم رونتجينيوم كوبرنيسيوم نيهونيوم فليروفيوم موسكوفيوم ليفرموريوم تينيسين أوغانيسون'.split(' ');
(src('elements.json') as any[]).forEach((x, i) => { const e = parseEntry(`${EL_AR[i]}/${x.en}`, 'elements', 3, [], 'elements'); e.verified = true; e.fame = zipf(e.text) * 1.5; const t = e.tags; if (/metal/.test(x.cat) && !/nonmetal|metalloid/.test(x.cat)) t.add('metal'); if (/nonmetal|noble/.test(x.cat)) t.add('nonmetal'); if (x.ph === 'Gas') t.add('gas'); if (x.n >= 84 || x.n === 43 || x.n === 61) t.add('radio'); if (x.n <= 20) t.add('first20'); if (x.s.length === 1) t.add('sym1'); if (/transition/.test(x.cat)) t.add('trans'); if (/lanthan|actin/.test(x.cat)) t.add('rare'); if (x.p === 4) t.add('p4'); if (x.p === 5) t.add('p5'); if (x.p === 6) t.add('p6'); if (x.n >= 93) t.add('synthetic'); if (x.melt && x.melt > 2000 && x.n < 100) t.add('hot'); addEnt(EL, e); });
for (const [id, lv, t, s] of [['any', 1, 'اذكر عنصرًا من الجدول الدوري', '*'], ['metal', 1, 'اذكر عنصرًا فلزيًا (معدنًا)', 'metal'], ['nonmetal', 2, 'اذكر عنصرًا لا فلزيًا أو غازًا نبيلًا', 'nonmetal'], ['gas', 2, 'اذكر عنصرًا يكون غازًا في درجة حرارة الغرفة', 'gas'], ['radio', 3, 'اذكر عنصرًا مشعًا', 'radio'], ['first20', 2, 'اذكر عنصرًا من أول عشرين عنصرًا في الجدول الدوري', 'first20'], ['sym1', 3, 'اذكر عنصرًا رمزه الكيميائي حرف واحد فقط', 'sym1'], ['trans', 3, 'اذكر فلزًا انتقاليًا', 'trans'], ['rare', 3, 'اذكر عنصرًا من اللانثانيدات أو الأكتينيدات', 'rare'], ['p4', 3, 'اذكر عنصرًا في الدورة الرابعة من الجدول الدوري', 'p4'], ['synthetic', 3, 'اذكر عنصرًا أثقل من اليورانيوم', 'synthetic'], ['noyum', 3, 'اذكر عنصرًا كيميائيًا لا ينتهي اسمه بـ«يوم»', '!$يوم'], ['nodots', 3, 'اذكر عنصرًا كيميائيًا لا يحتوي اسمه على نقاط', 'nodots']] as [string, number, string, string][]) fromBank(`el_${id}`, lv, t, EL, s);
const SU = mk('surahs', 'faith', 'proper');
for (const [n, ty, cnt] of src('surahs.json') as [string, string, number][]) { const e = parseEntry(n, 'surahs', 3, [ty], 'surahs'); e.verified = true; e.fame = 3 + zipf(n) * 0.4 + (cnt <= 11 ? 3 : cnt > 100 ? 2 : 0); if (cnt < 20) e.tags.add('short'); if (cnt > 100) e.tags.add('long'); if (cnt >= 50) e.tags.add('v50'); addEnt(SU, e); }
for (const [id, lv, t, s] of [['any', 1, 'اذكر سورة من القرآن الكريم', '*'], ['short', 1, 'اذكر سورة يقل عدد آياتها عن عشرين آية', 'short'], ['long', 2, 'اذكر سورة يزيد عدد آياتها على مئة آية', 'long'], ['md', 3, 'اذكر سورة مدنية', 'md'], ['mk', 2, 'اذكر سورة مكية', 'mk'], ['nodots', 3, 'اذكر سورة لا يحتوي اسمها على نقاط', 'nodots'], ['no_al', 3, 'اذكر سورة لا يبدأ اسمها بـ«ال» التعريف', 'noal']] as [string, number, string, string][]) { if (id === 'no_al') for (const e of SU.ents) if (!e.text.startsWith('ال')) e.tags.add('noal'); fromBank(`surah_${id}`, lv, t, SU, s, { plain: true }); }
for (const L of ALL_LETTERS) { const es = SU.ents.filter((e) => startsWithLetter(e.text, L)); if (es.length >= 8) push(`surah_l_${L}`, 'faith', 2, `اذكر سورة يبدأ اسمها بحرف ${LETTER_NAMES[L]} (بدون «ال»)`, 'proper', es, { bank: 'surahs', plain: true }); }

// ---------- national teams, from every result since 1872
const nt = src('national-teams.json'); const asOf = nt.through as string;
const T = mk('teams', 'football', 'proper');
const EXTRA: Record<string, string> = { England: 'إنجلترا/انجلترا/England', Scotland: 'اسكتلندا/سكوتلندا/Scotland', Wales: 'ويلز/Wales', 'Northern Ireland': 'أيرلندا الشمالية/ايرلندا الشمالية/Northern Ireland', 'Curaçao': 'كوراساو/Curacao', 'Hong Kong': 'هونغ كونغ/هونج كونج/Hong Kong', Kosovo: '*كوسوفو/Kosovo', 'Faroe Islands': 'جزر فارو/Faroe', 'Puerto Rico': 'بورتوريكو/Puerto Rico', Guadeloupe: '*غوادلوب', Martinique: '*مارتينيك', Yugoslavia: '*يوغوسلافيا', Czechoslovakia: '*تشيكوسلوفاكيا', 'German DR': '*ألمانيا الشرقية', Zanzibar: '*زنجبار', Gibraltar: 'جبل طارق', Taiwan: '*تايوان', Israel: '*إسرائيل', 'New Caledonia': '*كاليدونيا الجديدة', Tahiti: '*تاهيتي', Macau: '*ماكاو', Bermuda: 'برمودا' };
const EN2: Record<string, string> = { 'United States': 'US', 'South Korea': 'KR', 'North Korea': 'KP', 'Ivory Coast': 'CI', 'DR Congo': 'CD', Congo: 'CG', 'Republic of Ireland': 'IE', 'China PR': 'CN', China: 'CN', 'Czech Republic': 'CZ', 'Cape Verde': 'CV', Turkey: 'TR', 'North Macedonia': 'MK', 'São Tomé and Príncipe': 'ST', Eswatini: 'SZ', 'Timor-Leste': 'TL', 'Saint Kitts and Nevis': 'KN', 'Saint Lucia': 'LC', 'Saint Vincent and the Grenadines': 'VC', Myanmar: 'MM', Brunei: 'BN', Gambia: 'GM', Palestine: 'PS' };
const enCc = new Map<string, string>([...info.values()].map((c: any) => [c.en, c.c]));
const team = new Map<string, Ent>();
const teamOf = (en: string): Ent | undefined => { if (team.has(en)) return team.get(en); let e: Ent | undefined; if (EXTRA[en]) { e = parseEntry(EXTRA[en], 'teams', ['England'].includes(en) ? 1 : ['Scotland', 'Wales'].includes(en) ? 3 : 5, [], 'intl-results'); } else { const c = byCc.get(EN2[en] ?? enCc.get(en) ?? ''); if (c && !(cc(c) === 'GB')) e = { ...c, bank: 'teams', src: new Set(['intl-results']), tags: new Set(c.tags) }; } if (e) { e.verified = true; team.set(en, e); T.ents.push(e); } return e; };
const teamsIn = (names: string[]) => names.map(teamOf).filter(Boolean) as Ent[];
const COMP: [string, string, number][] = [['wc', 'كأس العالم للرجال', 1], ['afcon', 'كأس الأمم الأفريقية', 2], ['asian', 'كأس آسيا', 2], ['euro', 'بطولة أمم أوروبا (اليورو)', 2], ['copa', 'كوبا أمريكا', 3], ['gold', 'الكأس الذهبية لأمريكا الشمالية (الكونكاكاف)', 3], ['arabcup', 'كأس العرب', 2]];
for (const [c, name, lv] of COMP) push(`nt_${c}`, 'football', lv, `اذكر منتخبًا شارك في نهائيات ${name}`, 'proper', teamsIn(Object.keys(nt.played[c])), { bank: 'teams' });
const wcp = nt.played.wc as Record<string, string[]>;
push('nt_wc5', 'football', 2, 'اذكر منتخبًا شارك في كأس العالم خمس مرات أو أكثر', 'proper', teamsIn(Object.keys(wcp).filter((t) => wcp[t].length >= 5)), { bank: 'teams' });
push('nt_wc_once', 'football', 3, 'اذكر منتخبًا شارك في كأس العالم مرة أو مرتين فقط', 'proper', teamsIn(Object.keys(wcp).filter((t) => wcp[t].length <= 2)), { bank: 'teams' });
push('nt_never', 'football', 2, 'اذكر دولة لم يشارك منتخبها في نهائيات كأس العالم للرجال قط (حتى 2026)', 'proper', C.ents.filter((e) => { const c = cc(e); return c && !e.quiet && !['GB', 'VA', 'MC', 'RU', 'RS', 'CZ', 'SK'].includes(c) && !Object.keys(wcp).some((t) => cc(teamOf(t) ?? e) === c && teamOf(t)); }), { bank: 'countries' });
for (const y of ['1982', '1986', '1990', '1994', '1998', '2002', '2006', '2010', '2014', '2018', '2022', '2026']) push(`nt_wc_${y}`, 'football', Number(y) >= 2018 ? 2 : 3, `اذكر منتخبًا شارك في كأس العالم ${y}`, 'proper', teamsIn(Object.keys(wcp).filter((t) => wcp[t].includes(y))), { bank: 'teams' });
const SEMI = 'Uruguay Argentina|United States|Yugoslavia|Italy|Czechoslovakia|Germany|Austria|Hungary|Brazil|Sweden|Spain|France|Chile|England|Portugal|Russia|Netherlands|Poland|Belgium|Bulgaria|Croatia|Turkey|South Korea|Morocco'.replace('Uruguay Argentina', 'Uruguay|Argentina').split('|');
push('nt_semi', 'football', 3, 'اذكر منتخبًا وصل إلى المربع الذهبي (نصف النهائي) في كأس العالم', 'proper', teamsIn(SEMI), { bank: 'teams' });
const BIG = 'Brazil Argentina Germany France Italy Spain England Netherlands Portugal Belgium Uruguay Croatia Mexico Japan South_Korea Morocco Egypt Algeria Tunisia Saudi_Arabia Iraq Nigeria Cameroon Senegal Ghana Ivory_Coast Colombia Chile United_States Sweden Denmark Switzerland Poland Turkey Russia Australia Iran Qatar United_Arab_Emirates Jordan'.split(' ').map((s) => s.replace(/_/g, ' '));
for (const b of BIG) { const e = teamOf(b); if (!e) continue; const w = teamsIn(nt.beatenBy[b] ?? []); if (w.length >= 12) push(`nt_beat_${b}`, 'football', w.length >= 40 ? 2 : 3, `اذكر منتخبًا سبق له الفوز على منتخب ${e.text}`, 'proper', w, { bank: 'teams' }); const m = teamsIn(nt.wcMet[b] ?? []); if (m.length >= 10) push(`nt_met_${b}`, 'football', 3, `اذكر منتخبًا واجه ${e.text} في كأس العالم`, 'proper', m, { bank: 'teams' }); }

// ---------- footballers: curated Arabic names joined with World Cup and goalscorer records
type FP = { g: string; f: string; t: string; wc?: number[]; n10?: 1; wcg?: number; ig?: number; gk?: 1; last?: number };
const P = bank('players'); const FPs = (src('footballers.json') as FP[]).filter((p) => p.f);
const NAT: Record<string, string> = { por: 'Portugal', arg: 'Argentina', bra: 'Brazil', egy: 'Egypt', fra: 'France', nor: 'Norway', esp: 'Spain', cro: 'Croatia', pol: 'Poland', ury: 'Uruguay', sen: 'Senegal', bel: 'Belgium', eng: 'England', alg: 'Algeria', mar: 'Morocco', ger: 'Germany', ita: 'Italy', wal: 'Wales', ned: 'Netherlands', swe: 'Sweden', civ: 'Ivory Coast', cmr: 'Cameroon', nga: 'Nigeria', kor: 'South Korea', jpn: 'Japan', ser: 'Serbia', tun: 'Tunisia', sau: 'Saudi Arabia', irq: 'Iraq', kuw: 'Kuwait', uae: 'United Arab Emirates', qat: 'Qatar', jor: 'Jordan', gha: 'Ghana', col: 'Colombia', chi: 'Chile', mex: 'Mexico', crc: 'Costa Rica', tur: 'Turkey', den: 'Denmark', sui: 'Switzerland', aut: 'Austria', usa: 'United States', rus: 'Russia', ukr: 'Ukraine', rou: 'Romania', bul: 'Bulgaria', hun: 'Hungary', cze: 'Czech Republic', irl: 'Republic of Ireland', sco: 'Scotland', geo: 'Georgia', gab: 'Gabon' };
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z ]/g, '').trim();
const linked = new Map<Ent, FP>(); const taken = new Set<FP>(); const byTeam = new Map<string, FP[]>(); for (const p of FPs) byTeam.set(p.t, [...(byTeam.get(p.t) ?? []), p]);
for (const e of P.ents) {
  const nat = [...e.tags].map((t) => NAT[t]).find(Boolean); if (!nat) continue; const pool = byTeam.get(nat) ?? [];
  const lat = e.aliases.filter((a) => /^[\w .'\-\u00c0-\u024f]+$/.test(a)).map(fold); const full = arabicSounds(normalize(e.text));
  const cand = pool.filter((p) => { const fam = fold(p.f), whole = fold(`${p.g} ${p.f}`); return lat.some((l) => l === whole || l === fam || (l.length > 4 && whole.split(' ').includes(l))) || (full[0].length >= 5 && latinSounds(`${p.g} ${p.f}`).some((s) => full.includes(s))); });
  const strong = cand.filter((p) => latinSounds(`${p.g} ${p.f}`).some((s) => full.includes(s)));
  const best = (strong.length ? strong : cand.length === 1 ? cand : []).sort((a, b) => (b.ig ?? 0) - (a.ig ?? 0))[0];
  if (best) { linked.set(e, best); taken.add(best); e.src.add('worldcup'); e.verified = true; if (best.wc?.length) { e.tags.add('wcplayer'); best.wc.forEach((y) => e.tags.add('wc' + y)); } if (best.n10) e.tags.add('n10'); if (best.wcg) e.tags.add('wcgoal'); e.aliases.push(`${best.g} ${best.f}`.trim()); }
}
const people: FP[] = []; const pIdx = new Map<FP, number>(); const idx = (p: FP) => { if (!pIdx.has(p)) { pIdx.set(p, people.length); people.push(p); } return pIdx.get(p)!; };
const latinPool = (f: (p: FP) => boolean) => FPs.filter((p) => !taken.has(p) && f(p));
const latinFor = new Map<string, FP[]>();
const natQ: Record<string, string> = { pl_brazil: 'bra', pl_argentina: 'arg', pl_france: 'fra', pl_spain: 'esp', pl_germany: 'ger', pl_italy: 'ita', pl_england: 'eng', pl_portugal: 'por', pl_saudi: 'sau' };
for (const [q, n] of Object.entries(natQ)) latinFor.set(q, latinPool((p) => p.t === NAT[n]));
latinFor.set('pl_ned_bel', latinPool((p) => p.t === 'Netherlands' || p.t === 'Belgium')); latinFor.set('pl_arab', latinPool((p) => ['Egypt', 'Morocco', 'Algeria', 'Tunisia', 'Iraq', 'Kuwait', 'Qatar', 'United Arab Emirates', 'Jordan', 'Syria', 'Lebanon', 'Oman', 'Bahrain', 'Libya', 'Sudan', 'Yemen', 'Palestine'].includes(p.t))); latinFor.set('pl_africa', latinPool((p) => ['Senegal', 'Ivory Coast', 'Cameroon', 'Nigeria', 'Ghana', 'Gabon', 'Mali', 'Togo', 'South Africa', 'DR Congo', 'Zambia', 'Angola', 'Burkina Faso', 'Guinea'].includes(p.t)));
const withLatin = (id: string, lv: number, text: string, sel: string, f: (p: FP) => boolean) => { fromBank(id, lv, text, P, sel); latinFor.set(id, latinPool(f)); };
withLatin('pl_wcgoal', 2, 'اذكر لاعبًا سجل هدفًا في كأس العالم للرجال', 'wcgoal', (p) => !!p.wcg);
withLatin('pl_n10', 3, 'اذكر لاعبًا ارتدى الرقم 10 مع منتخب بلاده في كأس العالم (حتى 2022)', 'n10', (p) => !!p.n10);
withLatin('pl_wcany', 1, 'اذكر لاعبًا شارك في قائمة منتخب بكأس العالم للرجال (حتى 2022)', 'wcplayer', (p) => !!p.wc?.length);
for (const y of [1998, 2002, 2006, 2010, 2014, 2018, 2022]) withLatin(`pl_wc${y}`, 3, `اذكر لاعبًا كان في قائمة منتخب بلاده في كأس العالم ${y}`, 'wc' + y, (p) => !!p.wc?.includes(y));
for (const [tag, name] of Object.entries(NAT)) { if (Object.values(natQ).includes(tag) || ['ned', 'bel'].includes(tag)) continue; const e = teamOf(name); const cur = select(P, tag); const lt = latinPool((p) => p.t === name); if (e && cur.length >= 4 && lt.length >= 25) { const id = `pl_nat_${tag}`; fromBank(id, 3, `اذكر لاعبًا مثّل منتخب ${e.text} لكرة القدم`, P, tag); latinFor.set(id, lt); } }
const CLUBN: Record<string, string> = { rma: 'ريال مدريد', bar: 'برشلونة', mun: 'مانشستر يونايتد', mci: 'مانشستر سيتي', liv: 'ليفربول', che: 'تشيلسي', ars: 'أرسنال', mil: 'ميلان', int: 'إنتر ميلان', juv: 'يوفنتوس', bay: 'بايرن ميونخ', psg: 'باريس سان جيرمان', atm: 'أتلتيكو مدريد', bvb: 'بوروسيا دورتموند', tot: 'توتنهام', rom: 'روما' };
for (const [c, n] of Object.entries(CLUBN)) if (!defs.some((d) => d.text.endsWith(`في ${n}`))) fromBank(`pl_club_${c}`, 3, `اذكر لاعبًا سبق له اللعب في ${n}`, P, c);
const NATADJ: Record<string, string> = { bra: 'برازيليًا', arg: 'أرجنتينيًا', fra: 'فرنسيًا', esp: 'إسبانيًا', ger: 'ألمانيًا', ita: 'إيطاليًا', eng: 'إنجليزيًا', ned: 'هولنديًا', por: 'برتغاليًا' };
for (const [n, adj] of Object.entries(NATADJ)) for (const [c, cn] of Object.entries(CLUBN)) if (select(P, `${n} ${c}`).length >= 24) fromBank(`pl_${n}_${c}`, 3, `اذكر لاعبًا ${adj} سبق له اللعب في ${cn}`, P, `${n} ${c}`);

// ---------- crossed facts for screen, games, people, animals, food
const cross = (b: Bank, A: [string, string][], B: [string, string][], text: (a: string, b: string) => string, lv: number, min = 10) => { for (const [a, an] of A) for (const [x, xn] of B) { const n = select(b, `${a} ${x}`).length; if (n >= min && n <= 0.85 * Math.min(select(b, a).length, select(b, x).length)) fromBank(`${b.id}_${a}_${x}`.replace(/\s/g, ''), lv, text(an, xn), b, `${a} ${x}`); } };
const DEC: [string, string][] = [['y1980-1989', 'في الثمانينيات'], ['y1990-1999', 'في التسعينيات'], ['y2000-2009', 'بين عامي 2000 و2009'], ['y2010-2019', 'بين عامي 2010 و2019'], ['y2020-2026', 'منذ عام 2020']];
cross(bank('movies'), [['anim', 'رسوم متحركة'], ['horror', 'رعب'], ['scifi', 'خيال علمي'], ['hero', 'أبطال خارقين'], ['comedy', 'كوميديًا'], ['war', 'حربيًا'], ['crime', 'جريمة'], ['rom', 'رومانسيًا'], ['fantasy', 'فانتازيا'], ['bio', 'سيرة ذاتية'], ['egym', 'مصريًا'], ['disney anim', 'رسوم متحركة من ديزني'], ['marvel', 'من عالم مارفل'], ['osc', 'فاز بأوسكار أفضل فيلم'], ['bill', 'تجاوزت إيراداته المليار دولار']], DEC, (a, d) => `اذكر فيلم ${a} صدر ${d}`.replace(/فيلم (كوميديًا|حربيًا|رومانسيًا|مصريًا|من|فاز|تجاوزت)/, 'فيلمًا $1'), 3, 9);
cross(bank('movies'), [['disney', 'ديزني'], ['wb', 'وارنر براذرز'], ['universal', 'يونيفرسال'], ['paramount', 'باراماونت'], ['sony', 'سوني (كولومبيا)'], ['fox', 'فوكس']], [['hero', 'أبطال خارقين'], ['scifi', 'خيال علمي'], ['horror', 'رعب']], (a, g) => `اذكر فيلم ${g} من إنتاج أو توزيع ${a}`, 3);
for (const [s, n] of [['wb', 'وارنر براذرز'], ['universal', 'يونيفرسال'], ['paramount', 'باراماونت'], ['sony', 'سوني (كولومبيا)'], ['fox', 'فوكس للقرن العشرين']]) fromBank(`mv_${s}`, 3, `اذكر فيلمًا من إنتاج أو توزيع ${n}`, bank('movies'), s);
cross(bank('games'), [['fps', 'تصويب'], ['ow', 'عالم مفتوح'], ['rpg', 'تقمص أدوار'], ['mob', 'جوال'], ['horr', 'رعب'], ['coop', 'تعاونية'], ['ps2', 'بلايستيشن 2'], ['cars', 'سيارات']], DEC, (a, d) => `اذكر لعبة ${a} صدرت ${d}`, 3, 9);
cross(bank('chars'), [['marvel', 'مارفل'], ['dc', 'دي سي'], ['anime', 'الأنمي'], ['disneyc', 'ديزني']], [['villain', 'شريرة'], ['hero', 'بطلة خارقة']], (a, v) => `اذكر شخصية ${v} من عالم ${a}`, 2);
cross(bank('series'), [['netflix', 'من نتفلكس'], ['foreign', 'أجنبيًا'], ['egy', 'مصريًا'], ['syr', 'سوريًا'], ['arabs', 'عربيًا']], [['crime', 'عن الجريمة'], ['hist', 'تاريخيًا'], ['comedy', 'كوميديًا'], ['fantasy', 'من عالم الفانتازيا'], ['scifi', 'من الخيال العلمي']], (a, g) => `اذكر مسلسلًا ${a} ${g}`, 2, 9);
cross(bank('people'), [['phys', 'عالم فيزياء'], ['math', 'عالم رياضيات'], ['chem', 'عالم كيمياء'], ['writer', 'كاتبًا'], ['philo', 'فيلسوفًا'], ['art', 'فنانًا'], ['inv', 'مخترعًا'], ['noblit', 'أديبًا حائزًا على نوبل']], [['gb', 'بريطانيًا'], ['fr', 'فرنسيًا'], ['de', 'ألمانيًا'], ['us', 'أمريكيًا'], ['ru', 'روسيًا'], ['it', 'إيطاليًا'], ['eg', 'مصريًا']], (a, n) => `اذكر ${a} ${n}`, 3, 8);
cross(bank('animals'), [['mammal', 'حيوانًا ثدييًا'], ['bird', 'طائرًا'], ['insect', 'حشرة'], ['rept', 'زاحفًا'], ['fish', 'نوعًا من الأسماك']], [['carn', 'يتغذى على اللحوم'], ['herb', 'يتغذى على النباتات'], ['night', 'ينشط ليلًا'], ['desert', 'يعيش في الصحراء'], ['af', 'يعيش في أفريقيا'], ['sea', 'يعيش في البحر'], ['farm', 'يعيش في المزرعة'], ['jungle', 'يعيش في الغابات الاستوائية'], ['asia', 'يعيش في آسيا'], ['water', 'يعيش قرب المياه العذبة'], ['venom', 'سامًا'], ['pet', 'يربيه الناس في المنزل'], ['migr', 'يهاجر موسميًا'], ['hoof', 'له حوافر'], ['fly', 'يطير']], (a, t) => `اذكر ${a} ${t}`.replace('حشرة سامًا', 'حشرة سامة').replace('حشرة ينشط', 'حشرة تنشط').replace('حشرة يطير', 'حشرة تطير').replace('حشرة يعيش', 'حشرة تعيش'), 2);
cross(bank('carmakers'), [['lux', 'فاخرة'], ['sport', 'رياضية']], [['de', 'ألمانية'], ['it', 'إيطالية'], ['gb', 'بريطانية'], ['jp', 'يابانية']], (a, n) => `اذكر شركة سيارات ${n} ${a}`, 3, 7);

// ---------- word challenges over a real dictionary
const dict = new Map<string, number>();
for (const l of srcGz('dictionary.json.gz').split('\n')) { const w = l.slice(0, -1), noun = l.at(-1) === 'n'; const z = freq.get(normalize(w)) ?? 0; if (!noun && z < 2.4) continue; dict.set(w, z >= 4.6 ? 1 : z >= 4 ? 2 : z >= 3.3 ? 3 : z >= 2.6 ? 4 : z >= 1.7 ? 5 : 6); }
const NUM = ['', '', '', 'ثلاثة', 'أربعة', 'خمسة', 'ستة']; const words: { id: string; lv: number; text: string; r: WordRule }[] = [];
for (const n of [3, 4, 5]) { words.push({ id: `word_${n}`, lv: 1, text: `اذكر كلمة عربية من ${NUM[n]} أحرف`, r: { len: n } }); for (const L of ALL_LETTERS) words.push({ id: `word_${n}_${L}`, lv: n === 5 ? 3 : 2, text: `اذكر كلمة من ${NUM[n]} أحرف تبدأ بحرف ${LETTER_NAMES[L]}`, r: { len: n, starts: L } }); }
for (const L of ALL_LETTERS) { words.push({ id: `word_end4_${L}`, lv: 2, text: `اذكر كلمة من أربعة أحرف تنتهي بحرف ${LETTER_NAMES[L]}`, r: { len: 4, ends: L } }); if ('ظضذثغطصخشزقجح'.includes(L)) words.push({ id: `word_has_${L}`, lv: 2, text: `اذكر كلمة تحتوي على حرف ${LETTER_NAMES[L]}`, r: { has: L } }); }
for (const [id, t, r] of [['ha', 'اذكر كلمة من أربعة أحرف تنتهي بتاء مربوطة', { len: 4, ends: 'ة' }], ['ha5', 'اذكر كلمة من خمسة أحرف تنتهي بتاء مربوطة', { len: 5, ends: 'ة' }], ['hamza', 'اذكر كلمة تنتهي بـ«اء»', { ends: 'اء' }], ['maq', 'اذكر كلمة تنتهي بألف مقصورة (ى)', { ends: 'ى' }], ['oon', 'اذكر كلمة تنتهي بـ«ان»', { ends: 'ان' }], ['est', 'اذكر كلمة تبدأ بـ«است»', { starts: 'است' }], ['mst', 'اذكر كلمة تبدأ بـ«مست»', { starts: 'مست' }], ['ent', 'اذكر كلمة تبدأ بـ«انت»', { starts: 'انت' }], ['tr', 'اذكر كلمة تبدأ بـ«تر»', { starts: 'تر' }], ['mk', 'اذكر كلمة تبدأ بـ«مك»', { starts: 'مك' }], ['mr', 'اذكر كلمة تبدأ بـ«مر»', { starts: 'مر' }], ['nd4', 'اذكر كلمة من أربعة أحرف بلا نقاط', { len: 4, nodots: true }], ['nd5', 'اذكر كلمة من خمسة أحرف بلا نقاط', { len: 5, nodots: true }], ['nd3', 'اذكر كلمة من ثلاثة أحرف بلا نقاط', { len: 3, nodots: true }], ['tri', 'اذكر كلمة يتكرر فيها حرف واحد ثلاث مرات', { triple: true }]] as [string, string, WordRule][]) words.push({ id: `word_${id}`, lv: id === 'tri' ? 3 : 2, text: t, r });
const alef = (s: string) => s.replace(/[أإآ]/g, 'ا');
const fits = (w: string, r: WordRule) => (!r.len || w.length === r.len) && (!r.starts || alef(w).startsWith(r.starts)) && (!r.ends || (r.ends.length === 1 && r.ends === 'ا' ? /[اأ]$/.test(w) : w.endsWith(r.ends))) && (!r.has || w.includes(r.has)) && (!r.nodots || isDotless(w) && !/[ةيئ]/.test(w)) && (!r.triple || [...w].some((c) => [...w].filter((x) => x === c).length >= 3));

// ---------- synonyms: a global list, plus pairs the editors used in two or more lists
const syn = new Map<string, Set<string>>(); const join2 = (g: string[]) => { const s = new Set(g); for (const x of g) for (const y of syn.get(normalize(x)) ?? []) s.add(y); for (const x of s) syn.set(normalize(x), s); };
readFileSync(`${dir}/synonyms.txt`, 'utf8').split('\n').filter(Boolean).forEach((l) => join2(l.split('/')));

// ---------- finalise: aliases, rarity, checks
const minPool = (d: QDef) => (d.id.startsWith('borders_') ? 7 : 8);
const out: ContentPack = { version: '', entities: [], people: [], questions: [], lexicon: [], dictionary: '' };
const entIdx = new Map<string, number>(); const quarantined: { id: string; text: string; reason: string }[] = []; const dup: [string, string][] = []; let ambiguous = 0; const kept: { id: string; keys: Set<string> }[] = []; const seenText = new Map<string, string>(); const stats = { curatedOnly: 0, verified: 0, aliasSet: new Set<string>(), entSet: new Map<string, Ent>(), rel: 0, latinRel: 0, wordRel: 0 };
const cuts = (n: number) => (n < 10 ? [0.45, 0.8, 1] : n < 20 ? [0.35, 0.65, 0.87, 1] : n < 35 ? [0.3, 0.55, 0.77, 0.92, 1] : [0.25, 0.48, 0.68, 0.84, 0.95, 1]);
for (const d of defs) {
  const uniq = new Map<string, Ent>(); for (const e of d.ents) { const k = normalize(e.text); if (!k) continue; const o = uniq.get(k); if (o) { uniq.set(k, { ...o, aliases: [...new Set([...o.aliases, ...e.aliases])] }); } else uniq.set(k, e); }
  let ents = [...uniq.values()];
  const latin = latinFor.get(d.id) ?? [];
  if (ents.length < minPool(d) && latin.length < 40) { quarantined.push({ id: d.id, text: d.text, reason: `إجابات قليلة (${ents.length})` }); continue; }
  // Open-ended domains: a short list would reject good answers, so the question waits until its pool grows.
  const openDomain = ['movies', 'games', 'players', 'series', 'people', 'singers', 'actors'].includes(d.bank ?? '') && !/disney|marvel|osc|bill|_dc|noblit|nolan|dicaprio|hanks|cruise|pixar|goty|adel|greek|nobel/.test(d.id);
  const need = /^pl_/.test(d.id) ? 24 : d.origin === 'generated' ? 18 : 12;
  if (openDomain && ents.length < need && !latin.length) { quarantined.push({ id: d.id, text: d.text, reason: `مجال مفتوح وإجاباته غير مكتملة (${ents.length})` }); continue; }
  const tkey = normalize(d.text); if (seenText.has(tkey)) { dup.push([d.id, seenText.get(tkey)!]); continue; }
  const keys = new Set(ents.map((e) => normalize(e.text))); const twin = kept.find((k) => Math.abs(k.keys.size - keys.size) <= keys.size * 0.08 && [...keys].filter((x) => k.keys.has(x)).length / new Set([...keys, ...k.keys]).size >= 0.92);
  if (twin && !latin.length) { dup.push([d.id, twin.id]); continue; }
  kept.push({ id: d.id, keys }); seenText.set(tkey, d.id);
  const canon = new Map(ents.map((e) => [normalize(e.text), e])); const owner = new Map<string, Ent>();
  const listed = d.kind === 'thing';
  const aliasOf = new Map<Ent, string[]>();
  for (const e of ents) for (const a of e.aliases) { const n = normalize(a); if (n && !canon.has(n)) { if (owner.has(n) && owner.get(n) !== e) ambiguous++; else owner.set(n, e); } }
  for (const e of ents) { const al = new Set(e.aliases.filter((a) => { const n = normalize(a); return n && (!canon.has(n) || canon.get(n) === e) && n !== normalize(e.text); })); if (listed) for (const x of [e.text, ...e.aliases]) for (const s of syn.get(normalize(x)) ?? []) { const n = normalize(s); if (!canon.has(n) && (!owner.has(n) || owner.get(n) === e)) { al.add(s); owner.set(n, e); } } aliasOf.set(e, [...new Map([...al].map((a) => [normalize(a), a])).values()].filter((a) => normalize(a) !== normalize(e.text))); }
  const ranked = [...ents].sort((a, b) => fame(b) - fame(a)); const total = ranked.length; const cu = cuts(total); const a: number[] = [];
  ranked.forEach((e, i) => { let t = cu.findIndex((c) => (i + 0.5) / total <= c) + 1 || cu.length; if (e.bank !== 'cities' && e.bank !== 'subdiv') { if (e.tier === 1) t = Math.min(t, 2); if (e.tier >= 5 && total >= 20) t = Math.max(t, 3); } const al = aliasOf.get(e)!; const sig = `${e.bank}:${normalize(e.text)}|${al.map(normalize).sort().join('/')}`; let ix = entIdx.get(sig); if (ix === undefined) { ix = out.entities.length; entIdx.set(sig, ix); out.entities.push([`${e.bank}:${normalize(e.text)}`, e.text, al, e.quiet ? 1 : 0]); } a.push(ix, t); stats.entSet.set(`${e.bank}:${normalize(e.text)}`, e); al.forEach((x) => stats.aliasSet.add(`${e.bank}:${normalize(e.text)}=${normalize(x)}`)); });
  stats.rel += total; stats.latinRel += latin.length;
  out.questions.push({ id: d.id, topic: d.topic, level: d.level, text: d.text, kind: d.kind, a, size: total + latin.length, ...(latin.length ? { l: latin.map(idx) } : {}), ...(d.creative ? { c: 1 as const } : {}), ...(d.plain ? { p: 1 as const } : {}) });
}
for (const w of words) { let n = 0, common = 0; for (const [x, t] of dict) if (fits(x, w.r)) { n++; if (t <= 3) common++; } if (common < 25) { quarantined.push({ id: w.id, text: w.text, reason: `كلمات شائعة قليلة (${common})` }); continue; } stats.wordRel += n; out.questions.push({ id: w.id, topic: 'words', level: w.lv as 1, text: w.text, kind: 'word', a: [], r: w.r, size: n }); }
out.people = people.map((p) => [p.g, p.f]);
const lex = new Set<string>(); for (const [, t, al] of out.entities) for (const x of [t, ...al]) { const k = loose(x); if (k.length >= 3) lex.add(k); } for (const [w, t] of dict) if (t <= 4) lex.add(loose(w)); out.lexicon = [...lex];
out.dictionary = [...dict].map(([w, t]) => w + t).join('|');

// ---------- cross-check film years and players against independent data
const films = new Map<string, number[]>(); for (const [t, y] of src('films-check.json')) films.set(fold(t), [...(films.get(fold(t)) ?? []), y]);
let yearsOk = 0; const yearClash: string[] = []; for (const e of bank('movies').ents) { if (!e.year) continue; const en = e.aliases.filter((x) => /[a-z]/i.test(x)).map(fold); const ys = en.flatMap((x) => films.get(x) ?? films.get(x.replace(/^the /, '')) ?? []); if (!ys.length) continue; if (ys.some((y) => Math.abs(y - e.year!) <= 1)) { yearsOk++; e.verified = true; e.src.add('movies'); } else yearClash.push(`${e.text}: ${e.year} مقابل ${ys.join('/')}`); }

for (const e of stats.entSet.values()) e.verified ? stats.verified++ : stats.curatedOnly++;
const count = (f: (q: ContentPack['questions'][number]) => boolean) => out.questions.filter(f).length;
const bySource: Record<string, number> = {}; for (const e of stats.entSet.values()) for (const s of e.src) bySource[s] = (bySource[s] ?? 0) + 1;
const report = {
  builtAt: new Date().toISOString(), footballResultsThrough: asOf,
  totals: { questions: out.questions.length, entities: stats.entSet.size, dictionaryWords: dict.size, latinOnlyPeople: people.length, aliases: stats.aliasSet.size, relationships: { listed: stats.rel, latinPeople: stats.latinRel, words: stats.wordRel, total: stats.rel + stats.latinRel + stats.wordRel }, averageAnswers: Math.round((stats.rel + stats.latinRel) / count((q) => q.kind !== 'word')) },
  byTopic: Object.fromEntries([...new Set(out.questions.map((q) => q.topic))].map((t) => [t, count((q) => q.topic === t)])), byLevel: { 1: count((q) => q.level === 1), 2: count((q) => q.level === 2), 3: count((q) => q.level === 3) },
  narrow: out.questions.filter((q) => q.size < 14).map((q) => ({ id: q.id, text: q.text, size: q.size })), quarantined, duplicates: dup, ambiguousAliases: ambiguous, missingArabicNames: people.length,
  verification: { crossChecked: stats.verified, curatedOnly: stats.curatedOnly, filmYearsConfirmed: yearsOk, filmYearConflicts: yearClash, playersLinkedToRecords: linked.size, playersTotal: P.ents.length }, sources: bySource, wikidataEntities, problems,
  manifest: JSON.parse(readFileSync('knowledge/manifest.json', 'utf8')),
};
out.version = createHash('sha1').update(JSON.stringify(out)).digest('hex').slice(0, 10);
mkdirSync('knowledge/build', { recursive: true }); writeFileSync('knowledge/build/content.json', JSON.stringify(out)); writeFileSync('knowledge/build/report.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report.totals, byTopic: report.byTopic, byLevel: report.byLevel, narrow: report.narrow.length, quarantined: quarantined.length, dup: dup.length, ambiguous, verification: { ...report.verification, filmYearConflicts: yearClash.length } }, null, 1)); if (process.argv.includes('-v')) console.log(yearClash.join('\n'), '\n', quarantined.map((q) => `${q.id} ${q.reason}`).join(' | '), '\n', dup.map((x) => x.join('=')).join(' | '), '\n', problems.join('\n'));
void bare;
