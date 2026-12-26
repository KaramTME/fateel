/**
 * Arabic text normalisation. Everything the validator compares goes through here first,
 * so two spellings that a reader would call "the same word" end up as the same string.
 */

const LETTER_MAP: Record<string, string> = {
  'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ې': 'ي', 'ة': 'ه', 'ہ': 'ه', 'ۀ': 'ه', 'ە': 'ه', 'ھ': 'ه',
  'ک': 'ك', 'ڪ': 'ك', 'گ': 'ق', 'چ': 'تش', 'پ': 'ب', 'ڤ': 'ف', 'ڥ': 'ف', 'ژ': 'ج', 'ڨ': 'ق', 'ء': '',
  'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ı': 'i', 'đ': 'd', 'ł': 'l',
};

/** Canonical comparison form: words separated by single spaces, no diacritics, unified letters. */
export function normalize(input: string): string {
  let s = input.normalize('NFKD').replace(/\p{M}+/gu, ''); // drops tashkeel and splits أ إ آ ؤ ئ into base letters
  s = s.replace(/[\u0640\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '');
  s = s.toLowerCase();
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (ch in LETTER_MAP) out += LETTER_MAP[ch];
    else if (/[\p{L}\p{N}]/u.test(ch)) out += ch;
    else if (/['’`‘.]/.test(ch)) out += '';
    else out += ' ';
  }
  // "رااائع" -> "رائع": three or more of the same letter is emphasis, never spelling
  out = out.replace(/([^\d\s])\1{2,}/gu, '$1');
  return out.replace(/\s+/g, ' ').trim();
}

export function stripArticle(token: string): string {
  if (token.length > 4 && token.startsWith('ال')) return token.slice(2);
  if (token.length === 4 && token.startsWith('ال')) return token.slice(2);
  return token;
}

/** Spacing-, article- and doubling-insensitive key. Input must already be normalised. */
export function looseKey(norm: string): string {
  return norm.split(' ').map(stripArticle).join('').replace(/(\D)\1+/gu, '$1');
}

/** Plain letters of a display name, for "starts with / doesn't contain" rules. */
export function bareLetters(display: string): string {
  return normalize(display).split(' ').map(stripArticle).join('');
}

const pairs = (list: string) => {
  const m = new Set<string>();
  for (const p of list.split(' ')) { m.add(p[0] + p[1]); m.add(p[1] + p[0]); }
  return m;
};

// Letters Arabic speakers really do swap: same sound, dialect sound, or transliteration choice.
const SOUND_ALIKE = pairs('ضظ ذز ذد ثت ثس سص تط قغ قج قك كج غج غك دض زظ ذظ صز هح حخ سز اي او وي اه خك بف فو شس');
const CLOSE_SOUND = pairs('ضظ ذز ذد ثت ثس سص تط قغ قج غج كج غك قك ذظ اه');
// Neighbouring keys on the iOS / Android / Windows Arabic layouts.
const KEY_ROWS = ['ضصثقفغعهخحجد', 'شسيبلاتنمكط', 'ئءؤرلىةوزظ', 'ذضصثقفغعهخحج'];
const NEIGHBOURS = new Set<string>();
for (const row of KEY_ROWS) for (let i = 0; i + 1 < row.length; i++) { NEIGHBOURS.add(row[i] + row[i + 1]); NEIGHBOURS.add(row[i + 1] + row[i]); }
const WEAK = new Set(['ا', 'و', 'ي']);

function subCost(a: string, b: string): number {
  const k = a + b;
  if (CLOSE_SOUND.has(k)) return 0.5;
  if (SOUND_ALIKE.has(k)) return 0.75;
  if (NEIGHBOURS.has(k)) return 0.9;
  return 1;
}
const gapCost = (ch: string, prev: string | undefined) => (ch === prev ? 0.25 : WEAK.has(ch) ? 0.5 : 1);

/**
 * Damerau–Levenshtein with costs tuned for Arabic: long vowels and sound-alike letters are cheap,
 * unrelated consonants cost a full edit, and changing the first letter costs extra.
 * Returns Infinity as soon as the distance must exceed `max`.
 */
export function typoDistance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  const n = a.length, m = b.length;
  if (Math.abs(n - m) * 0.25 > max) return Infinity;
  let prev2: number[] = [];
  let prev: number[] = [0];
  for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + gapCost(b[j - 1], b[j - 2]) + (j === 1 ? 0.25 : 0);
  for (let i = 1; i <= n; i++) {
    const cur: number[] = [prev[0] + gapCost(a[i - 1], a[i - 2]) + (i === 1 ? 0.25 : 0)];
    let best = cur[0];
    for (let j = 1; j <= m; j++) {
      const same = a[i - 1] === b[j - 1];
      const first = i === 1 && j === 1;
      let v = prev[j - 1] + (same ? 0 : subCost(a[i - 1], b[j - 1]) + (first ? 0.4 : 0));
      v = Math.min(v, prev[j] + gapCost(a[i - 1], a[i - 2]), cur[j - 1] + gapCost(b[j - 1], b[j - 2]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 0.75);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return Infinity;
    prev2 = prev; prev = cur;
  }
  return prev[m] <= max ? prev[m] : Infinity;
}

/** How much typo cost a word of this length may carry. Short words get almost nothing. */
export function typoBudget(len: number): number {
  if (len <= 3) return 0;
  if (len === 4) return 0.5;
  if (len <= 6) return 1;
  if (len <= 8) return 1.25;
  if (len <= 12) return 1.75;
  return 2.25;
}

const QWERTY = "`qwertyuiop[]asdfghjkl;'zxcvbnm,./";
const ARABIC = ['ذ', 'ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د', 'ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط', 'ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ'];
/** Someone typed Arabic with the keyboard still on English: "hgvdhq" -> "الرياض". */
export function fixKeyboardLayout(raw: string): string | null {
  if (!/[a-z]/i.test(raw) || /[\u0600-\u06ff]/.test(raw)) return null;
  let out = '';
  for (const ch of raw.toLowerCase()) {
    const i = QWERTY.indexOf(ch);
    if (i >= 0) out += ARABIC[i]; else if (ch === ' ') out += ' '; else return null;
  }
  return out;
}

/** Arabic count + noun agreement for the handful of UI nouns we need. */
export function countNoun(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  const r = n % 100;
  if (n === 0) return `0 ${many}`;
  if (r >= 3 && r <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
