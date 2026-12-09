// Converts the test images (PNG/JPG) to WebP and names them by question and answer.
// Usage: npm run test-images -- "<folder>"
// Accepted names: p1_a.png, P1-A.png, 1a.png, "pregunta 1 a.png", "pregunta 1.png" (image for the question itself).
import { readdirSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { join, extname, basename, resolve } from 'node:path';
import sharp from 'sharp';

const src = process.argv[2];
if (!src) {
  console.error('Usage: npm run test-images -- "<folder with images>"');
  process.exit(1);
}

const OUT = resolve('client/public/assets/test');
const MAX_WIDTH = 720;

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const files = walk(resolve(src)).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
const targets = new Map();
const skipped = [];

for (const file of files) {
  const name = basename(file, extname(file)).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const m = name.match(/^(?:p|pregunta|q)?[\s_-]*0*(\d{1,2})(?:[\s_-]*([a-f]))?$/);
  if (!m) {
    skipped.push(basename(file));
    continue;
  }
  const target = m[2] ? `p${Number(m[1])}_${m[2]}.webp` : `p${Number(m[1])}.webp`;
  if (targets.has(target)) throw new Error(`Two files map to ${target}: ${targets.get(target)} and ${file}`);
  targets.set(target, file);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

let before = 0;
let after = 0;
for (const [target, file] of [...targets].sort()) {
  const info = await sharp(file)
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(join(OUT, target));
  before += statSync(file).size;
  after += info.size;
  console.log(`${basename(file).padEnd(36)} -> ${target}`);
}

console.log(`\n${targets.size} images, ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB`);
if (skipped.length) console.warn(`Skipped (name not recognized): ${skipped.join(', ')}`);
