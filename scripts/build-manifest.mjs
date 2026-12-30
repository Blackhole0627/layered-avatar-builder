// Scans the layer PNGs and builds client/public/assets/manifest.json.
// Naming convention (agreed with the client):
//   categoria_pieza_color.png        e.g. cabello_largo_negro.png
//   categoria_pieza.png              piece without color variants, e.g. fondo_playa.png
//   categoria_pieza_color__parte.png extra part with its own depth, e.g. cabello_largo_negro__atras.png
// A name listed in the category's "when" is a condition: that picture replaces the main layer (or the part
// before it, e.g. top_hoodie_rojo__manga__robusto) while another category has a given option.
// Conditions combine (top_blusa_rosa__cabello-largo__robusto); the picture whose conditions all hold and are
// the most specific wins. "needs" lists conditions an option must have a picture for, otherwise it is not
// offered while that condition holds (no sweater for the robust body yet).
// "order" sets the order of the options (by id), the rest follow by name.
// "zoom" is the part of the canvas shown while the category is being edited (the face), without it the whole body.
// "hides" lists the categories a piece covers completely (a dress replaces the top).
// For categories with "colorFrom" (e.g. cuerpo uses piel) the color token is the color id of that group (tono1, tono2...).
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import sharp from 'sharp';

const config = JSON.parse(await readFile('assets.config.json', 'utf8'));
const warnings = [];
const WEBP = { quality: 90, alphaQuality: 100, effort: 4 };
const bytes = { png: 0, webp: 0 };

const pretty = (token) => {
  if (/^\d+$/.test(token)) return `Estilo ${Number(token)}`;
  const s = token.replace(/[-_]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const naturalSort = (a, b) => a.localeCompare(b, 'es', { numeric: true });

const catById = new Map(config.categories.map((c) => [c.id, c]));
const files = (await readdir(config.layersDir)).filter((f) => f.toLowerCase().endsWith('.png')).sort(naturalSort);
if (files.length === 0) throw new Error(`no PNG files in ${config.layersDir}`);

let canvas = null;
const pieces = new Map(); // categoryId -> Map(pieceId -> Map(colorKey -> {layers, bbox}))

for (const file of files) {
  const base = file.slice(0, -4).toLowerCase();
  const [main, ...extra] = base.split('__');
  const [catId, pieceId, color = null, ...rest] = main.split('_');
  const cat = catById.get(catId);
  if (!cat || cat.kind === 'color' || !pieceId || rest.length) {
    warnings.push(`ignored ${file} (unknown category or bad name)`);
    continue;
  }

  const path = join(config.layersDir, file);
  const meta = await sharp(path).metadata();
  if (!canvas) canvas = { width: meta.width, height: meta.height };
  else if (meta.width !== canvas.width || meta.height !== canvas.height) {
    warnings.push(`${file} is ${meta.width}x${meta.height}, expected ${canvas.width}x${canvas.height}`);
  }

  if (cat.colorFrom) {
    const group = config.colorGroups[catById.get(cat.colorFrom)?.colorGroup];
    if (!group?.colors[color]) warnings.push(`${file}: color "${color}" is not in group ${cat.colorFrom}`);
  }

  const conds = extra.filter((t) => cat.when?.[t]);
  const part = extra.find((t) => !cat.when?.[t]);
  if (extra.length - conds.length > 1) warnings.push(`${file}: more than one part name`);
  const when = conds.length ? Object.assign({}, ...conds.map((t) => cat.when[t])) : undefined;
  const z = part ? (cat.parts?.[part] ?? cat.z - 1) : cat.z;
  if (part && cat.parts?.[part] === undefined) warnings.push(`${file}: part "${part}" has no depth in config, using ${z}`);

  // the browser and the server render use a much lighter WebP copy; the PNG stays as the source
  const webp = `${file.slice(0, -4)}.webp`;
  const webpPath = join(config.layersDir, webp);
  if (!existsSync(webpPath) || statSync(webpPath).mtimeMs < statSync(path).mtimeMs) {
    await sharp(path).webp(WEBP).toFile(webpPath);
  }
  bytes.png += statSync(path).size;
  bytes.webp += statSync(webpPath).size;

  const byPiece = pieces.get(catId) ?? new Map();
  const byColor = byPiece.get(pieceId) ?? new Map();
  const key = color ?? '';
  const variant = byColor.get(key) ?? { color, layers: [], bbox: null };
  // the version makes browsers and the saved renders pick up a picture that changed under the same name
  const version = createHash('sha1').update(await readFile(webpPath)).digest('hex').slice(0, 8);
  variant.layers.push({ src: `${posix.join('assets/layers', webp)}?v=${version}`, z, slot: part, when, conds });

  if (!when) {
    try {
      const { info } = await sharp(path).trim().toBuffer({ resolveWithObject: true });
      const b = { x: -(info.trimOffsetLeft ?? 0), y: -(info.trimOffsetTop ?? 0), w: info.width, h: info.height };
      const a = variant.bbox ?? b;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      variant.bbox = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
    } catch {
      variant.bbox ??= { x: 0, y: 0, w: meta.width, h: meta.height };
    }
  }

  byColor.set(key, variant);
  byPiece.set(pieceId, byColor);
  pieces.set(catId, byPiece);
}

// colors are shown in the order of the swatches in the config
const swatchOrder = Object.keys(config.swatches);
const bySwatch = (a, b) => swatchOrder.indexOf(a) - swatchOrder.indexOf(b) || naturalSort(a, b);

const colorDef = (id) => {
  const hex = config.swatches[id] ?? '#cccccc';
  if (!config.swatches[id]) warnings.push(`color "${id}" has no swatch in config, using grey`);
  return { id, label: pretty(id), hex };
};

const categories = [];
for (const cat of config.categories) {
  if (cat.kind === 'color') {
    const group = config.colorGroups[cat.colorGroup];
    categories.push({
      id: cat.id,
      label: cat.label,
      title: cat.title,
      zoom: cat.zoom,
      stage: cat.stage,
      kind: 'color',
      required: true,
      options: [],
      colors: Object.entries(group.colors).map(([id, c]) => ({ id, label: c.label ?? pretty(id), hex: c.hex })),
    });
    continue;
  }

  const byPiece = pieces.get(cat.id);
  if (!byPiece) {
    warnings.push(`category "${cat.id}" has no PNG files`);
    continue;
  }
  const rank = (id) => (cat.order?.includes(id) ? cat.order.indexOf(id) : Infinity);
  const entries = [...byPiece.entries()].sort(([a], [b]) => rank(a) - rank(b) || naturalSort(a, b));
  const options = entries.map(([id, byColor]) => {
    const variants = [...byColor.values()].sort((a, b) => naturalSort(a.color ?? '', b.color ?? ''));
    const has = new Set(variants.flatMap((v) => v.layers.flatMap((l) => l.conds)));
    const missing = (cat.needs ?? []).filter((t) => !has.has(t));
    for (const v of variants) {
      for (const l of v.layers) {
        delete l.conds;
        if (!l.slot) delete l.slot;
        if (!l.when) delete l.when;
      }
      v.layers.sort((a, b) => a.z - b.z);
      if (!v.bbox) {
        warnings.push(`${cat.id}_${id}_${v.color}: only extra parts, no main layer`);
        v.bbox = { x: 0, y: 0, w: canvas.width, h: canvas.height };
      }
    }
    const unavailable = missing.length ? missing.map((t) => cat.when[t]) : undefined;
    return { id, label: pretty(id), hides: cat.hides?.[id], unavailable, variants };
  });

  const ownColors = cat.colorFrom
    ? []
    : [...new Set(options.flatMap((o) => o.variants.map((v) => v.color)).filter(Boolean))].sort(bySwatch).map(colorDef);

  if (cat.default && !options.some((o) => o.id === cat.default)) warnings.push(`category "${cat.id}": default "${cat.default}" not found`);

  categories.push({
    id: cat.id,
    label: cat.label,
    zoom: cat.zoom,
    thumbBase: cat.thumbBase,
    thumbBox: cat.thumbBox,
    stage: cat.stage,
    kind: 'layer',
    colorFrom: cat.colorFrom,
    fixed: cat.fixed ? true : undefined,
    defaultOption: options.some((o) => o.id === cat.default) ? cat.default : undefined,
    defaultColor: ownColors.some((c) => c.id === cat.defaultColor) ? cat.defaultColor : undefined,
    required: Boolean(cat.required),
    options,
    colors: ownColors,
  });
}

const manifest = {
  version: 1,
  canvas,
  stages: [...new Set(categories.map((c) => c.stage))].sort((a, b) => a - b),
  categories,
};

await writeFile(config.manifestOut, JSON.stringify(manifest, null, 2));
console.log(`manifest: ${categories.length} categories, ${files.length} files, canvas ${canvas.width}x${canvas.height}`);
console.log(`layers: ${Math.round(bytes.png / 1024)} KB as PNG, ${Math.round(bytes.webp / 1024)} KB as WebP`);
for (const w of warnings) console.warn(`warning: ${w}`);
