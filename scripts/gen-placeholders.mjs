// Generates simple placeholder PNG layers until the illustrator's real PNGs arrive.
// File names follow the agreed convention: categoria_pieza_color.png (optional __parte).
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const W = 1000;
const H = 1250;
const OUT = 'client/public/assets/layers';

const skin = { tono1: '#f3d5c0', tono2: '#e0ac8a', tono3: '#b57a55', tono4: '#7a4a2e' };
const hair = { negro: '#262626', castano: '#6b4226', rubio: '#e2c06b', rojo: '#b5442c' };
const eyes = { cafe: '#5a3a22', verde: '#3d8a4f', azul: '#3b6fb6' };
const cloth = { azul: '#3b6fb6', rojo: '#b5442c', verde: '#3d8a4f' };
const acc = { negro: '#262626', azul: '#3b6fb6' };

const darker = (hex, f = 0.8) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;

const files = {};

// cuerpo: neck + torso, width depends on body type
const bodies = { delgado: 300, medio: 380, amplio: 460 };
for (const [piece, w] of Object.entries(bodies)) {
  for (const [tone, c] of Object.entries(skin)) {
    files[`cuerpo_${piece}_${tone}`] = svg(
      `<rect x="455" y="500" width="90" height="140" fill="${darker(c, 0.92)}"/>` +
        `<rect x="${500 - w / 2}" y="600" width="${w}" height="760" rx="130" fill="${c}"/>`,
    );
  }
}

// cara: head + ears + mouth
const faces = { ovalada: [150, 190], redonda: [170, 170] };
for (const [piece, [rx, ry]] of Object.entries(faces)) {
  for (const [tone, c] of Object.entries(skin)) {
    files[`cara_${piece}_${tone}`] = svg(
      `<circle cx="${500 - rx}" cy="390" r="32" fill="${darker(c, 0.92)}"/>` +
        `<circle cx="${500 + rx}" cy="390" r="32" fill="${darker(c, 0.92)}"/>` +
        `<ellipse cx="500" cy="380" rx="${rx}" ry="${ry}" fill="${c}"/>` +
        `<path d="M455 470 Q500 505 545 470" stroke="${darker(c, 0.55)}" stroke-width="9" fill="none" stroke-linecap="round"/>`,
    );
  }
}

// ojos
for (const [color, c] of Object.entries(eyes)) {
  files[`ojos_redondos_${color}`] = svg(
    [440, 560]
      .map((x) => `<circle cx="${x}" cy="375" r="28" fill="#fff"/><circle cx="${x}" cy="378" r="16" fill="${c}"/><circle cx="${x}" cy="378" r="7" fill="#111"/>`)
      .join(''),
  );
  files[`ojos_almendrados_${color}`] = svg(
    [440, 560]
      .map((x) => `<ellipse cx="${x}" cy="378" rx="36" ry="18" fill="#fff"/><circle cx="${x}" cy="378" r="14" fill="${c}"/><circle cx="${x}" cy="378" r="6" fill="#111"/>`)
      .join(''),
  );
}

// ropa
for (const [color, c] of Object.entries(cloth)) {
  files[`ropa_camiseta_${color}`] = svg(
    `<path d="M265 700 Q265 630 360 615 L450 600 Q500 650 550 600 L640 615 Q735 630 735 700 L735 1250 L265 1250 Z" fill="${c}"/>`,
  );
  files[`ropa_sueter_${color}`] = svg(
    `<path d="M255 700 Q255 620 360 605 L440 590 Q500 620 560 590 L640 605 Q745 620 745 700 L745 1250 L255 1250 Z" fill="${c}"/>` +
      `<rect x="255" y="1150" width="490" height="100" fill="${darker(c)}"/>` +
      `<path d="M440 590 Q500 640 560 590" stroke="${darker(c)}" stroke-width="22" fill="none"/>`,
  );
}

// cabello (largo has a back part drawn behind the head)
for (const [color, c] of Object.entries(hair)) {
  files[`cabello_corto_${color}`] = svg(
    `<path d="M335 360 Q330 175 500 170 Q670 175 665 360 Q630 260 500 255 Q370 260 335 360 Z" fill="${c}"/>`,
  );
  files[`cabello_largo_${color}`] = svg(
    `<path d="M330 380 Q320 165 500 160 Q680 165 670 380 Q640 250 500 245 Q360 250 330 380 Z" fill="${c}"/>`,
  );
  files[`cabello_largo_${color}__atras`] = svg(
    `<rect x="315" y="250" width="370" height="480" rx="120" fill="${darker(c, 0.85)}"/>`,
  );
}

// accesorios
for (const [color, c] of Object.entries(acc)) {
  files[`accesorio_lentes_${color}`] = svg(
    `<circle cx="440" cy="376" r="46" stroke="${c}" stroke-width="10" fill="none"/>` +
      `<circle cx="560" cy="376" r="46" stroke="${c}" stroke-width="10" fill="none"/>` +
      `<path d="M486 372 Q500 360 514 372" stroke="${c}" stroke-width="10" fill="none"/>`,
  );
  files[`accesorio_gorra_${color}`] = svg(
    `<path d="M335 280 Q335 140 500 140 Q665 140 665 280 Z" fill="${c}"/>` +
      `<rect x="300" y="268" width="420" height="34" rx="17" fill="${darker(c)}"/>`,
  );
}

// fondo (entorno), no color variants
files['fondo_playa'] = svg(
  `<rect width="${W}" height="${H}" fill="#9fd3f0"/><circle cx="820" cy="170" r="80" fill="#ffd45e"/>` +
    `<rect y="820" width="${W}" height="140" fill="#4aa3d8"/><rect y="940" width="${W}" height="310" fill="#f0d9a0"/>`,
);
files['fondo_ciudad'] = svg(
  `<rect width="${W}" height="${H}" fill="#d7dee8"/>` +
    [[40, 520, 160], [220, 380, 150], [400, 600, 140], [570, 430, 170], [770, 560, 190]]
      .map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${H - y}" fill="#9aa6b5"/>`)
      .join('') +
    `<rect y="1080" width="${W}" height="170" fill="#7d8794"/>`,
);

await mkdir(OUT, { recursive: true });
for (const f of await readdir(OUT)) {
  if (f.endsWith('.png')) await rm(join(OUT, f));
}
await Promise.all(
  Object.entries(files).map(([name, body]) => sharp(Buffer.from(body)).png().toFile(join(OUT, `${name}.png`))),
);
console.log(`placeholders: ${Object.keys(files).length} PNG files in ${OUT}`);
