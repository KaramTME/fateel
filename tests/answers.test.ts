import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ContentPack } from '../shared/content';
import { normalize } from '../shared/arabic';
import { QuestionMatcher, hydrate, loadContext } from '../server/src/validator';

const pack: ContentPack = JSON.parse(readFileSync('knowledge/build/content.json', 'utf8'));
const ctx = loadContext(pack);
const m = new Map<string, QuestionMatcher>();
const q = (id: string) => { if (!m.has(id)) { const i = pack.questions.findIndex((x) => x.id === id); if (i < 0) throw new Error('no question ' + id); m.set(id, new QuestionMatcher(hydrate(pack, i), ctx)); } return m.get(id)!; };
const ask = (id: string, text: string, used: string[] = []) => { const v = q(id).check(text, new Set(used)); return v.status === 'ok' ? v.answer.text : v.status; };

describe('same answer, many spellings', () => {
  const cases: [string, string, string[]][] = [
    ['arab_country', 'السعودية', ['السعوديه', 'المملكة العربية السعودية', 'سعودية', 'السُّعوديّة', 'السعـــودية', 'دولة السعودية', 'KSA', 'hgsu,]dm']],
    ['euro_country', 'ألمانيا', ['المانيا', 'ألمانيه', 'germany', 'المانياا', 'ألمنيا']],
    ['country_star', 'أمريكا', ['الولايات المتحدة', 'الولايات المتحدة الأمريكية', 'امريكا', 'USA', 'أميركا']],
    ['pl_realmadrid', 'كريستيانو رونالدو', ['كريستيانو', 'CR7', 'Cristiano Ronaldo', 'كرستيانو', 'رونالدو كريستيانو', 'الدون']],
    ['club_england', 'مانشستر يونايتد', ['مان يونايتد', 'المان يونايتد', 'مانشيستر يونايتد', 'نادي مانشستر يونايتد']],
    ['kitchen', 'ملعقة', ['ملاعق', 'ملعقه', 'الملعقة']], ['f_fruit', 'فراولة', ['فراوله', 'الفراولة', 'فراوله ', 'فريز']],
    ['an_any', 'زرافة', ['زرافه', 'زراافة', 'الزرافة']], ['fast_food', 'ماكدونالدز', ['ماكدونلدز', 'ماك', "McDonald's", 'mcdonalds', 'ماكدونالز']],
    ['mv_any', 'تايتانيك', ['تيتانيك', 'titanic', 'فيلم تايتانيك']], ['capital_arab', 'أبوظبي', ['ابو ظبي', 'أبو ظبي', 'ابوظبي']],
  ];
  for (const [id, want, forms] of cases) for (const f of [want, ...forms]) it(`${id}: ${f}`, () => expect(ask(id, f)).toBe(want));
});

describe('does not accept what is not an answer', () => {
  for (const [id, text] of [['euro_country', 'النيجر'], ['euro_country', 'مالي'], ['euro_country', 'السعودية'], ['africa_country', 'النرويج'], ['arab_country', 'إيران'], ['f_fruit', 'جزر'], ['kitchen', 'طائرة'], ['an_bird', 'قطة'], ['prophet', 'فرعون'], ['euro_country', 'بطيخ'], ['pl_brazil', 'ميسي'], ['country_pop100', 'قطر'], ['an_nofly', 'صقر'], ['euro_country', 'ا'], ['euro_country', '؟؟'], ['nm_girl_n', 'سارة'], ['country_l_م', 'فرنسا']] as const) it(`${id}: ${text}`, () => expect(['wrong', 'close', 'ambiguous']).toContain(ask(id, text)));
});

describe('used answers and ambiguity', () => {
  it('recognises a repeat in another spelling', () => { const v = q('arab_country').check('المملكة العربية السعودية', new Set()); expect(v.status).toBe('ok'); if (v.status === 'ok') expect(ask('arab_country', 'السعوديه', [v.answer.id])).toBe('used'); });
  it('asks which one when a first name fits many players', () => expect(ask('pl_saudi', 'محمد')).toBe('ambiguous'));
  it('letter rules use the official spelling, not aliases', () => expect(['wrong', 'close']).toContain(ask('country_l_ك', 'كوت ديفوار')));
});

describe('word challenges', () => {
  it('accepts a dictionary word that fits', () => expect(ask('word_4', 'كتاب')).toBe('كتاب'));
  it('checks length', () => expect(ask('word_4', 'مدرسة')).toBe('wrong'));
  it('rejects invented words', () => expect(ask('word_4', 'قثضظ')).toBe('wrong'));
  it('checks the starting letter', () => { expect(ask('word_4_م', 'ملعب')).toBe('ملعب'); expect(ask('word_4_م', 'كتاب')).toBe('wrong'); });
});

describe('people known only in Latin script', () => {
  for (const [id, n] of [['pl_argentina', 'كانيجيا'], ['pl_france', 'تريزيجيه'], ['pl_italy', 'سكيلاتشي'], ['pl_germany', 'بودولسكي'], ['pl_spain', 'مورينتيس'], ['pl_wcgoal', 'سكيلاتشي']]) it(`${id}: ${n}`, () => expect(['wrong', 'close']).not.toContain(ask(id, n)));
  it('does not turn random words into players', () => { const junk = 'طاولة كرسي مدرسة سيارة برتقال هاتف مستشفى مكتبة شجرة نافذة حديقة مفتاح قلم دفتر سماء بحيرة جبل صحراء قطار سفينة ملعقة ثلاجة مروحة خزانة وسادة ستارة مصباح مرآة صابون منشفة'.split(' '); const hits = ['pl_brazil', 'pl_italy', 'pl_france', 'pl_wcgoal'].flatMap((id) => junk.filter((w) => !['wrong', 'close'].includes(ask(id, w))).map((w) => id + ':' + w)); expect(hits).toEqual([]); });
});

describe('whole library', () => {
  it('every listed answer is accepted by its own question, fast', () => {
    let bad = 0, n = 0, slow = 0; const samples: string[] = [];
    pack.questions.forEach((pq, i) => { if (pq.r) return; const mm = new QuestionMatcher(hydrate(pack, i), ctx); for (const a of mm.question.answers) { n++; const t = performance.now(); const v = mm.check(a.text, new Set()); slow = Math.max(slow, performance.now() - t); if (v.status !== 'ok' || normalize(v.answer.text) !== normalize(a.text)) { bad++; if (samples.length < 25) samples.push(`${pq.id}:${a.text}->${v.status === 'ok' ? v.answer.text : v.status}`); } } });
    process.stdout.write(JSON.stringify({ n, bad, slowestMs: +slow.toFixed(1), samples }) + "\n"); expect(bad / n).toBeLessThan(0.001);
  }, 120000);
  it('forgives one slip in a long answer, and does not swap answers', () => {
    let ok = 0, wrongSwap = 0, n = 0; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const sw: string[] = [];
    for (const id of ['euro_country', 'asia_country', 'capital_any', 'an_any', 'f_fruit', 'kitchen', 'car_any', 'pl_realmadrid', 'sr_arab', 'g_any', 'job', 'sport_any', 'el_any']) for (const a of q(id).question.answers) {
      if (!/^[\u0600-\u06ff ]+$/.test(a.text) || normalize(a.text).replace(/ /g, '').length < 6) continue; const s = [...a.text]; const i = 2 + Math.floor(rnd() * (s.length - 3)); const kind = Math.floor(rnd() * 3); if (kind === 0) s.splice(i, 1); else if (kind === 1) s.splice(i, 0, s[i]); else [s[i], s[i - 1]] = [s[i - 1], s[i]];
      n++; const r = ask(id, s.join('')); if (r === a.text) ok++; else if (!['wrong', 'close', 'ambiguous', 'used'].includes(r)) { wrongSwap++; sw.push(`${s.join('')}(${a.text})->${r}`); } }
    process.stdout.write(JSON.stringify({ n, accepted: (ok / n).toFixed(3), wrongSwap, sw: sw.slice(0, 12) }) + "\n"); expect(ok / n).toBeGreaterThan(0.85); expect(wrongSwap / n).toBeLessThan(0.02);
  });
});
