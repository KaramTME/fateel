/** Downloads the raw open datasets listed in knowledge/manifest.json into .cache/raw. */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { unzipSync } from 'fflate';

const manifest = JSON.parse(readFileSync('knowledge/manifest.json', 'utf8'));
mkdirSync('.cache/raw', { recursive: true });
const force = process.argv.includes('--force');

async function bytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return new Uint8Array(await r.arrayBuffer());
}
async function pypi(spec: string): Promise<Uint8Array> {
  const [, pkg, path] = spec.split(':');
  const meta: any = await (await fetch(`https://pypi.org/pypi/${pkg}/json`)).json();
  const wheel = meta.urls.find((u: any) => u.packagetype === 'bdist_wheel');
  const file = unzipSync(await bytes(wheel.url), { filter: (f) => f.name === path })[path];
  if (!file) throw new Error(`${path} not in ${pkg}`);
  return file;
}
for (const s of manifest.sources) for (const [file, from] of Object.entries<string>(s.raw ?? {})) {
  if (file === 'npm') continue; // installed as a dev dependency
  const out = `.cache/raw/${file}`;
  if (existsSync(out) && !force) { console.log('cached ', file); continue; }
  writeFileSync(out, from.startsWith('pypi:') ? await pypi(from) : await bytes(from));
  console.log('fetched', file);
}
console.log('Now run: npm run kb:extract && npm run content:build');
