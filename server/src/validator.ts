import type { Answer, ContentPack, LatinPerson, Question, Tier, WordRule } from '../../shared/content';
import { fixKeyboardLayout, looseKey, normalize, typoBudget, typoDistance } from '../../shared/arabic';
import { arabicSounds, latinSounds } from '../../shared/sound';

export type Verdict =
  | { status: 'ok'; answer: Answer; via: string }
  | { status: 'used'; answer: Answer }
  | { status: 'ambiguous' } // matches several answers: "محمد مين؟"
  | { status: 'close' } // nearly something, not near enough to accept
  | { status: 'wrong' };

/** Words people put before an answer that add nothing: "مدينة جدة", "نادي الهلال". */
const LEAD_WORDS = new Set(
  ('دوله مدينه محافظه منطقه عاصمه حي ناد نادي فريق منتخب لاعب اللاعب المدرب مدرب شركه سياره سيارات مسلسل فيلم فلم لعبه تطبيق برنامج ' +
    'مطعم مطاعم كافيه قهوه مقهي اكله فاكهه خضار طائر طير سمك سمكه حيوان حشره شجره زهره ورده عصير مشروب شاي جبن جبنه خبز شوربه سلطه صوص ' +
    'قناه جامعه مطار جبل نهر بحر جزيره بحيره صحراء صحرا خليج محيط وادي برج ملك الملك النبي نبي سيدنا الصحابي الشيخ الشاعر الفنان الفنانه المغني الممثل الممثله ' +
    'سوره غزوه معركه عمله لغه اللغه ماركه متجر محل بنك مصرف كوكب عنصر حجر لون اللون رياضه مهنه دكتور كلب قطه تمر بهار شكل اله الاله مرض فيتامين كره').split(' '),
);
const HONORIFICS = /(?: عليه (?:السلام|الصلاه والسلام)| رضي الله عن(?:ه|ها)| صلي الله عليه وسلم)$/;

const stripLead = (norm: string): string | null => {
  const t = norm.split(' ');
  if (t.length < 2) return null;
  if (LEAD_WORDS.has(t[0]) || (t[0].startsWith('ال') && LEAD_WORDS.has(t[0].slice(2)))) return t.slice(1).join(' ');
  return null;
};

type Index = Map<string, Set<number>>;
const add = (m: Index, k: string, i: number) => { if (!k) return; const s = m.get(k); if (s) s.add(i); else m.set(k, new Set([i])); };

/**
 * One matcher per question. Lookup order, strictest first:
 *   1. exact canonical name / alias (after normalisation)
 *   2. same, ignoring "ال", spacing and doubled letters
 *   3. same, after dropping a lead word ("مدينة ...")
 *   4. singular / regular plural / "one of" forms, for common nouns
 *   5. unambiguous part of a person's name
 *   6. typo tolerance, unless what was typed is itself a real word from elsewhere in the library
 *   7. for footballers: verified people we only know in Latin script, matched by sound
 * Word challenges skip all of that: the word must be in the dictionary and satisfy the spelling rule.
 */
export class QuestionMatcher {
  private exact: Index = new Map();
  private loose: Index = new Map();
  private partial: Index = new Map();
  private canon: Map<string, number> = new Map();
  private fuzzyPool: { key: string; i: number }[] = [];
  private latinFull: Map<string, LatinPerson[]> = new Map();
  private latinFamily: Map<string, LatinPerson[]> = new Map();
  private latinText: Map<string, LatinPerson[]> = new Map();
  private lexicon: ReadonlySet<string>;

  constructor(readonly question: Question, private ctx: MatchContext) {
    this.lexicon = ctx.lexicon;
    const pool = new Set<string>();
    question.answers.forEach((a, i) => {
      this.canon.set(normalize(a.text), i);
      for (const raw of [a.text, ...a.aliases]) {
        const n = normalize(raw);
        const forms = [n];
        const s = stripLead(n);
        if (s && s.length >= 3) forms.push(s);
        for (const f of forms) {
          add(this.exact, f, i);
          const k = looseKey(f);
          add(this.loose, k, i);
          pool.add(k + '\u0000' + i);
        }
      }
      if (question.kind === 'person') {
        const tokens = normalize(a.text).split(' ');
        if (tokens.length > 1) {
          for (const t of tokens) if (looseKey(t).length >= 3) add(this.partial, looseKey(t), i);
          for (let k = 0; k + 1 < tokens.length; k++) add(this.partial, looseKey(tokens.slice(k, k + 2).join(' ')), i);
          add(this.partial, looseKey(tokens[0] + ' ' + tokens[tokens.length - 1]), i);
          add(this.partial, looseKey([...tokens].reverse().join(' ')), i);
        }
      }
    });
    for (const [k, set] of this.partial) if (set.size === 1 && k.length >= 5) for (const i of set) pool.add(k + '\u0000' + i);
    for (const p of pool) { const [key, i] = p.split('\u0000'); this.fuzzyPool.push({ key, i: Number(i) }); }
    const put = (m: Map<string, LatinPerson[]>, k: string, p: LatinPerson) => { const l = m.get(k); if (l) { if (!l.includes(p)) l.push(p); } else m.set(k, [p]); };
    for (const p of question.latin ?? []) {
      const parts = p.given.split(/[\s-]+/).filter(Boolean);
      put(this.latinText, looseKey(normalize(p.family)), p); put(this.latinText, looseKey(normalize(`${p.given} ${p.family}`)), p);
      if (parts.length > 1) put(this.latinText, looseKey(normalize(`${parts[0]} ${p.family}`)), p);
      for (const s of latinSounds(p.family)) if (s.length >= 3) put(this.latinFamily, s, p);
      for (const g of new Set([p.given, parts[0] ?? ''])) if (g) for (const s of latinSounds(`${g} ${p.family}`)) if (s.length >= 4) put(this.latinFull, s, p);
    }
  }

  check(raw: string, used: ReadonlySet<string>): Verdict {
    const norm = normalize(raw.slice(0, 60)).replace(HONORIFICS, '');
    if (!norm) return { status: 'wrong' };
    if (this.question.rule) return this.word(raw, norm, used);
    const first = this.lookup(norm, used);
    if (first.status !== 'wrong') return first;
    const swapped = fixKeyboardLayout(raw.slice(0, 60));
    if (swapped) {
      const second = this.lookup(normalize(swapped), used);
      if (second.status === 'ok' || second.status === 'used') return second;
    }
    return first;
  }

  private word(raw: string, norm: string, used: ReadonlySet<string>): Verdict {
    const tries = [norm]; if (norm.startsWith('ال') && norm.length > 4) tries.push(norm.slice(2));
    let taken: Answer | null = null;
    for (const n of tries) for (const [text, tier] of this.ctx.dictionary.get(n) ?? []) {
      if (!fitsRule(text, this.question.rule!)) continue;
      const answer: Answer = { id: 'd:' + n, text, aliases: [], tier };
      if (used.has(answer.id)) taken = answer; else return { status: 'ok', answer, via: 'dictionary' };
    }
    void raw;
    return taken ? { status: 'used', answer: taken } : { status: 'wrong' };
  }

  /** A few answers nobody gave, for the "you could have said" line. Never quiet or obscure ones. */
  suggestions(used: ReadonlySet<string>, rnd: () => number, n = 3): string[] {
    let pool: string[];
    if (this.question.rule) { const rule = this.question.rule; pool = this.ctx.commonWords.filter((w) => fitsRule(w, rule) && !used.has('d:' + normalize(w))); }
    else { const open = this.question.answers.filter((a) => !a.quiet && !used.has(a.id)); const nice = open.filter((a) => a.tier >= 2 && a.tier <= 4); pool = (nice.length >= n ? nice : open).map((a) => a.text); }
    const out: string[] = []; const c = [...pool];
    while (out.length < n && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0]);
    return out;
  }

  /** People we hold in Latin script only: exact Latin spelling, else same consonant sounds. */
  private latin(raw: string, norm: string, used: ReadonlySet<string>): Verdict | null {
    if (!this.question.latin?.length) return null;
    let hits = /[a-z]/.test(norm) ? this.latinText.get(looseKey(norm)) ?? [] : [];
    if (!hits.length && /[\u0600-\u06ff]/.test(norm)) {
      const sounds = arabicSounds(norm); const words = norm.split(' ').length;
      if (words > 1) for (const s of sounds) { hits = this.latinFull.get(s) ?? []; if (hits.length) break; }
      if (!hits.length && words === 1 && norm.length >= 4) for (const s of sounds) { hits = this.latinFamily.get(s) ?? []; if (hits.length) break; }
    }
    if (!hits.length) return null;
    const open = hits.find((p) => !used.has(p.id)); const p = open ?? hits[0];
    const answer: Answer = { id: p.id, text: /[\u0600-\u06ff]/.test(raw) ? raw.trim() : `${p.given} ${p.family}`.trim(), aliases: [], tier: 5 };
    return open ? { status: 'ok', answer, via: 'sound' } : { status: 'used', answer };
  }

  private lookup(norm: string, used: ReadonlySet<string>): Verdict {
    const own = this.canon.get(norm);
    if (own !== undefined) { const a = this.question.answers[own]; if (!used.has(a.id)) return { status: 'ok', answer: a, via: 'name' }; }
    const key = looseKey(norm);
    const lead = stripLead(norm);
    const hit =
      this.pick(this.exact.get(norm), used, 'exact') ??
      this.pick(this.loose.get(key), used, 'loose') ??
      (lead ? this.pick(this.exact.get(lead), used, 'lead') ?? this.pick(this.loose.get(looseKey(lead)), used, 'lead') : null);
    if (hit) return hit;

    const { kind } = this.question;
    if (kind === 'person') {
      const p = this.pick(this.partial.get(key), used, 'partial') ?? (lead ? this.pick(this.partial.get(looseKey(lead)), used, 'partial') : null);
      if (p && p.status !== 'used') return p;
      // a single everyday word ("كرسي") may sound like somebody's surname; do not take it for one
      const everyday = !norm.includes(' ') && this.lexicon.has(key);
      const l = everyday ? null : this.latin(norm, norm, used);
      if (l) return l;
      if (p) return p;
    }
    // A real word that simply isn't an answer here ("النيجر" for a European country) must never be "corrected".
    if (this.ctx.names.has(key) || (lead && this.ctx.names.has(looseKey(lead)))) return { status: 'wrong' };
    // Ordinary dictionary words get only the smallest correction ("المانيه" -> "ألمانيا").
    if (this.lexicon.has(key)) return this.fuzzy(key, used, 0.5);

    if (kind === 'thing') {
      for (const f of nounForms(key)) { const h = this.pick(this.loose.get(f), used, 'form'); if (h) return h; }
      if (lead) for (const f of nounForms(looseKey(lead))) { const h = this.pick(this.loose.get(f), used, 'form'); if (h) return h; }
    }
    const fuzzy = this.fuzzy(key, used);
    if (fuzzy.status !== 'wrong' || !lead) return fuzzy;
    return this.fuzzy(looseKey(lead), used);
  }

  private pick(set: Set<number> | undefined, used: ReadonlySet<string>, via: string): Verdict | null {
    if (!set?.size) return null;
    const all = [...set].map((i) => this.question.answers[i]);
    const open = all.filter((a) => !used.has(a.id));
    if (open.length === 1) return { status: 'ok', answer: open[0], via };
    if (open.length === 0) return { status: 'used', answer: all[0] };
    // "سواريز" when one of them is far better known: take the famous one instead of asking.
    const famous = open.filter((a) => a.tier <= 2);
    if (famous.length === 1) return { status: 'ok', answer: famous[0], via };
    return { status: 'ambiguous' };
  }

  private fuzzy(key: string, used: ReadonlySet<string>, cap = Infinity): Verdict {
    const strict = this.question.kind === 'name';
    const base = typoBudget(key.length);
    const budget = Math.min(cap, strict ? Math.min(0.5, base) : base);
    const reach = budget + 0.75;
    let best = Infinity, second = Infinity, bestI = -1;
    for (const { key: k, i } of this.fuzzyPool) {
      if (k.length < 4) continue;
      const d = typoDistance(key, k, Math.min(reach, second));
      if (d === Infinity) continue;
      if (i === bestI) { if (d < best) best = d; continue; }
      if (d < best) { second = best; best = d; bestI = i; } else if (d < second) second = d;
    }
    if (bestI < 0) return { status: 'wrong' };
    const answer = this.question.answers[bestI];
    if (best <= budget && second - best >= 0.5) {
      return used.has(answer.id) ? { status: 'used', answer } : { status: 'ok', answer, via: `typo:${best}` };
    }
    return key.length >= 4 && best <= budget + 0.5 ? { status: 'close' } : { status: 'wrong' };
  }
}

/** Regular number/unit forms of a common noun: سيارة ↔ سيارات, موز ↔ موزة, معلم ↔ معلمين. */
function nounForms(k: string): string[] {
  const out: string[] = [];
  const cut = (n: number) => k.slice(0, -n);
  if (k.length >= 5 && k.endsWith('ات')) out.push(cut(2) + 'ه', cut(2));
  if (k.length >= 5 && /(?:ين|ان|ون)$/.test(k)) out.push(cut(2), cut(2) + 'ه');
  if (k.length >= 4 && k.endsWith('ه')) out.push(cut(1) + 'ات', cut(1));
  if (k.length >= 3 && !k.endsWith('ه')) out.push(k + 'ه', k + 'ات');
  if (k.length >= 5 && k.endsWith('ي')) out.push(cut(1));
  return out;
}

export interface MatchContext {
  /** every name and alias in the library: a real answer to some other question */
  names: ReadonlySet<string>;
  lexicon: ReadonlySet<string>;
  /** normalised word -> spellings with their rarity tier */
  dictionary: ReadonlyMap<string, [string, Tier][]>;
  commonWords: string[];
}
const alefless = (s: string) => s.replace(/[أإآ]/g, 'ا');
export function fitsRule(w: string, r: WordRule): boolean {
  if (r.len && w.length !== r.len) return false;
  if (r.starts && !alefless(w).startsWith(r.starts)) return false;
  if (r.ends && !(r.ends === 'ا' ? /[اأ]$/.test(w) : w.endsWith(r.ends))) return false;
  if (r.has && !w.includes(r.has)) return false;
  if (r.nodots && !/^[اأإآىحدرسصطعكلمهوءؤ]+$/.test(w)) return false;
  if (r.triple && ![...w].some((c) => [...w].filter((x) => x === c).length >= 3)) return false;
  return true;
}
const RUDE = /خرا|زنا|عاهر|قحب|شرموط|نيك|طيز|كس$|لوط|سكس|بغي|دعار|فرج|حمار|كلب|خنزير|زب$|عرص|ديوث|مص$|شاذ|يهود|كافر/;

export function loadContext(pack: ContentPack): MatchContext {
  const dictionary = new Map<string, [string, Tier][]>(); const commonWords: string[] = [];
  if (pack.dictionary) for (const x of pack.dictionary.split('|')) {
    const w = x.slice(0, -1), t = Number(x.slice(-1)) as Tier, n = normalize(w);
    const l = dictionary.get(n); if (l) l.push([w, t]); else dictionary.set(n, [[w, t]]);
    if (t <= 3 && w.length >= 3 && !RUDE.test(w)) commonWords.push(w);
  }
  const names = new Set<string>();
  for (const [, text, aliases] of pack.entities) for (const x of [text, ...aliases]) { const k = looseKey(normalize(x)); if (k.length >= 3) names.add(k); }
  return { names, lexicon: new Set(pack.lexicon), dictionary, commonWords };
}

/** Expands one packed question into the full form the matcher works with. */
export function hydrate(pack: ContentPack, index: number): Question {
  const q = pack.questions[index]; const answers: Answer[] = [];
  for (let i = 0; i < q.a.length; i += 2) { const [id, text, aliases, quiet] = pack.entities[q.a[i]]; answers.push({ id, text, aliases, tier: q.a[i + 1] as Tier, ...(quiet ? { quiet: true } : {}) }); }
  return { id: q.id, topic: q.topic, level: q.level, text: q.text, kind: q.kind, answers, ...(q.c ? { creative: true } : {}), ...(q.p ? { plain: true } : {}), ...(q.r ? { rule: q.r } : {}), ...(q.l ? { latin: q.l.map((p) => ({ id: 'p:' + p, given: pack.people[p][0], family: pack.people[p][1] })) } : {}) };
}
