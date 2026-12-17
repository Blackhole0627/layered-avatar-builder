// Copies the illustrator's PNG folder into the layers dir using our naming convention.
// usage: node scripts/import-layers.mjs <source folder>
// Mapping rules live in assets.config.json under "import":
//   files:    exact "Folder/file name" (no extension) -> target name
//   patterns: [{ match: regex on "Folder/file name", to: replacement }], first match wins
// Target names are slugged (lowercase, no accents, spaces -> "-"). Unmapped files are reported, not copied.
import { copyFile, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const src = process.argv[2];
if (!src) throw new Error('usage: node scripts/import-layers.mjs <source folder>');

const config = JSON.parse(await readFile('assets.config.json', 'utf8'));
const rules = config.import ?? { files: {}, patterns: [] };
const patterns = (rules.patterns ?? []).map((p) => ({ re: new RegExp(`^${p.match}$`, 'i'), to: p.to }));

const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '');

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (entry.name.toLowerCase().endsWith('.png')) out.push(p);
  }
  return out;
}

const files = await walk(src);
const plan = [];
const unmapped = [];
for (const file of files) {
  const key = relative(src, file).split(sep).join('/').replace(/\.png$/i, '');
  const exact = Object.entries(rules.files ?? {}).find(([k]) => k.toLowerCase() === key.toLowerCase());
  let target = exact?.[1];
  if (!target) {
    const p = patterns.find((x) => x.re.test(key));
    if (p) target = key.replace(p.re, p.to);
  }
  if (!target) unmapped.push(key);
  else plan.push({ file, target: `${slug(target)}.png` });
}

const dupes = plan.map((p) => p.target).filter((t, i, a) => a.indexOf(t) !== i);
if (dupes.length) throw new Error(`two files map to the same name: ${[...new Set(dupes)].join(', ')}`);

if (!plan.length) throw new Error('no file matches the "import" rules in assets.config.json, nothing was changed');
await rm(config.layersDir, { recursive: true, force: true });
await mkdir(config.layersDir, { recursive: true });
for (const { file, target } of plan) await copyFile(file, join(config.layersDir, target));

console.log(`imported ${plan.length} files into ${config.layersDir}`);
for (const { file, target } of plan) console.log(`  ${relative(src, file)} -> ${target}`);
for (const k of unmapped) console.warn(`warning: no rule for ${k}, skipped`);
