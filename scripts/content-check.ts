import { readFileSync, readdirSync } from 'node:fs';
import { parseCurated, problems, select } from './kb/parse';
const dir = 'knowledge/curated'; const r = parseCurated(readdirSync(dir).filter((f) => f.endsWith('.txt') && f !== 'synonyms.txt').map((name) => ({ name, text: readFileSync(`${dir}/${name}`, 'utf8') })));
console.log([...r.banks.values()].map((b) => `${b.id}:${b.ents.length}`).join(' ')); console.log('lists', r.qs.length, 'derived', r.derived.length, 'families', r.letterFamilies.length);
for (const d of r.derived) { const b = r.banks.get(d.bank); if (!b) { console.log('no bank', d); continue; } const n = select(b, d.sel).length; if (n < 12) console.log('small', d.id, n); }
for (const q of r.qs) if (q.ents.length < 20) console.log('small list', q.id, q.ents.length);
console.log(problems.join('\n'));
