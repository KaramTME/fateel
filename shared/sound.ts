/**
 * Cross-script matching: compares an Arabic spelling with a Latin name by consonant sound, so that
 * "كانيجيا" finds "Caniggia". Only used against closed lists of verified people, never open text.
 */
const AR: Record<string, string> = { ب: 'B', ت: 'T', ث: 'T', ج: 'K', ح: '', خ: 'K', د: 'D', ذ: 'D', ر: 'R', ز: 'S', س: 'S', ش: 'S', ص: 'S', ض: 'D', ط: 'T', ظ: 'D', غ: 'K', ف: 'F', ق: 'K', ك: 'K', ل: 'L', م: 'M', ن: 'N' };
const squash = (s: string) => s.replace(/TS/g, 'S').replace(/DS/g, 'S').replace(/KS/g, 'S').replace(/(.)\1+/g, '$1');

/** Input must already be normalised. Returns the plausible sound keys (ج may be "g" or "j"). */
export function arabicSounds(norm: string): string[] {
  let outs = [''];
  for (const w of norm.split(' ')) {
    const t = w.length > 4 && w.startsWith('ال') ? w.slice(2) : w;
    for (const ch of t) { const v = AR[ch]; if (v === undefined || v === '') continue; outs = ch === 'ج' && outs.length < 8 ? outs.flatMap((o) => [o + 'K', o + 'S']) : outs.map((o) => o + v); }
  }
  return [...new Set(outs.map(squash))];
}
const RULES: [RegExp, string[]][] = [
  [/^sch/, ['S', 'SK']], [/^(?:tsch|tch|sh|sz|cz|ts|tz|zh|zz|ss)/, ['S']], [/^ch/, ['S', 'K']], [/^(?:ck|kh|gh|qu|cc(?![ei]))/, ['K']], [/^x/, ['S', 'K']], [/^th/, ['T']], [/^(?:ph|ff)/, ['F']], [/^dj/, ['K']],
  [/^gg(?=[ei])/, ['K', 'S']], [/^g(?=n)/, ['', 'K']], [/^g(?=[eiy])/, ['K', 'S']], [/^c(?=[eiy])/, ['S']], [/^ll/, ['L', '']], [/^lh/, ['L']], [/^j/, ['K', '', 'S']],
  [/^[ckqg]/, ['K']], [/^[szçšž]/, ['S']], [/^[bp]/, ['B']], [/^[fv]/, ['F']], [/^w/, ['', 'F']], [/^t/, ['T']], [/^d/, ['D']], [/^l/, ['L']], [/^m/, ['M']], [/^n/, ['N']], [/^r/, ['R']], [/^./, ['']],
];
export function latinSounds(name: string): string[] {
  let s = name.toLowerCase().normalize('NFKD').replace(/[şšș]/g, 'sh').replace(/s\u030c|s\u0327|s\u0326/g, 'sh').replace(/c\u030c|c\u0301/g, 'ch').replace(/z\u030c/g, 'z').replace(/c\u0327/g, 's').replace(/\p{M}/gu, '').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/đ/g, 'd');
  s = s.replace(/\b(?:al|el)[- ]/g, '').replace(/[^a-z]/g, '');
  let outs = [''];
  while (s) { for (const [re, vs] of RULES) { const m = re.exec(s); if (!m) continue; s = s.slice(m[0].length || 1); outs = vs.length === 1 || outs.length >= 16 ? outs.map((o) => o + vs[0]) : outs.flatMap((o) => vs.map((v) => o + v)); break; } }
  return [...new Set(outs.map(squash))];
}
