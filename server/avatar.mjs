import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

/** Keeps only selections that exist in the manifest, so stored data can never point outside the artwork. */
export function cleanAvatar(manifest, input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const cat of manifest.categories) {
    const sel = input[cat.id];
    if (!sel || typeof sel !== 'object') continue;
    const option = cat.options.some((o) => o.id === sel.option) ? sel.option : null;
    const color = cat.colors.some((c) => c.id === sel.color) ? sel.color : null;
    if (option !== null || color !== null || sel.option === null) out[cat.id] = { option, color };
  }
  return out;
}

/** Same rules as the browser: defaults for anything not chosen, color taken from colorFrom, sorted back to front. */
export function resolveLayers(manifest, avatar) {
  const state = {};
  for (const cat of manifest.categories) {
    const def = {
      option: cat.kind === 'layer' && cat.required ? (cat.defaultOption ?? cat.options[0]?.id ?? null) : null,
      color: cat.defaultColor ?? cat.colors[0]?.id ?? null,
    };
    const saved = avatar[cat.id];
    state[cat.id] = {
      option: saved && (saved.option === null ? !cat.required : cat.options.some((o) => o.id === saved.option)) ? saved.option : def.option,
      color: cat.colors.some((c) => c.id === saved?.color) ? saved.color : def.color,
    };
  }
  const applies = (rule) => Object.entries(rule).every(([cat, option]) => state[cat]?.option === option);
  const available = (o) => !o.unavailable?.some(applies);
  // a piece that does not exist for the chosen body falls back to the default one
  for (const cat of manifest.categories) {
    const o = cat.options.find((x) => x.id === state[cat.id].option);
    if (o && !available(o)) {
      const next = cat.options.find((x) => x.id === cat.defaultOption && available(x)) ?? cat.options.find(available);
      state[cat.id].option = cat.required ? (next?.id ?? null) : null;
    }
  }
  const chosen = manifest.categories
    .filter((cat) => cat.kind === 'layer')
    .map((cat) => ({ cat, option: cat.options.find((o) => o.id === state[cat.id].option) }));
  const hidden = new Set(chosen.flatMap(({ option }) => option?.hides ?? []));
  // per slot (main picture, sleeve...) the picture whose conditions all hold, the most specific one
  const pick = (layers) => {
    const best = new Map();
    const size = (l) => (l?.when ? Object.keys(l.when).length : 0);
    for (const l of layers) {
      if (l.when && !applies(l.when)) continue;
      const cur = best.get(l.slot ?? '');
      if (!cur || size(l) > size(cur)) best.set(l.slot ?? '', l);
    }
    return [...best.values()];
  };
  const layersOf = ({ cat, option }) => {
    if (!option || hidden.has(cat.id)) return [];
    const color = cat.colorFrom ? state[cat.colorFrom]?.color : state[cat.id].color;
    return pick((option.variants.find((v) => v.color === color) ?? option.variants[0]).layers);
  };
  return chosen.flatMap(layersOf).sort((a, b) => a.z - b.z);
}

const OUT_WIDTH = 800;

/**
 * Renders the avatar as a PNG on a soft background. Results are cached on disk by the
 * hash of the layer list, so the same avatar is only composed once.
 */
export async function renderAvatar({ manifest, avatar, assetsDir, cacheDir }) {
  const layers = resolveLayers(manifest, avatar);
  const key = createHash('sha1').update(JSON.stringify(layers.map((l) => l.src))).digest('hex').slice(0, 16);
  const file = join(cacheDir, `${key}.png`);
  if (existsSync(file)) return readFile(file);

  const { width, height } = manifest.canvas;
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs><radialGradient id="g" cx="50%" cy="35%" r="80%">
        <stop offset="0%" stop-color="#eef8ff"/><stop offset="100%" stop-color="#ceecff"/>
      </radialGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
    </svg>`,
  );
  const inputs = layers.map((l) => ({ input: join(assetsDir, l.src.replace(/^assets\//, '').replace(/\?.*$/, '')) })).filter((l) => existsSync(l.input));
  const composed = await sharp(bg).composite(inputs).png().toBuffer();
  const png = await sharp(composed).resize({ width: OUT_WIDTH }).png({ compressionLevel: 9 }).toBuffer();

  mkdirSync(cacheDir, { recursive: true });
  await writeFile(file, png);
  return png;
}
