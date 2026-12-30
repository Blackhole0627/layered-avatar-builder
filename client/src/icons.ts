// Small line icons (24x24, stroke = currentColor) for stages and avatar categories.
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICONS: Record<string, string> = {
  face: svg('<circle cx="12" cy="12" r="8.5"/><path d="M7.5 9.5c1.6-2.4 6.8-3.4 9-1"/><circle cx="9.3" cy="12.6" r=".6" fill="currentColor"/><circle cx="14.7" cy="12.6" r=".6" fill="currentColor"/><path d="M9.6 15.6c1.4 1 3.4 1 4.8 0"/>'),
  hair: svg('<path d="M12 3.5c-4.4 0-7 3.3-7 7.6 0 3.6-.8 6.4-2 8.4 2.2.6 4.3.4 5.6-.6"/><path d="M12 3.5c4.4 0 7 3.3 7 7.6 0 3.6.8 6.4 2 8.4-2.2.6-4.3.4-5.6-.6"/><path d="M8.6 18.9V13c2.8-.4 5.2-2.3 6.4-5.2.5 2.1 1.1 3.8 2.4 5v6.1"/><path d="M8.6 13c0 3.2 1.5 5.4 3.4 5.4s3.4-2.2 3.4-5.4"/>'),
  sparkles: svg('<path d="M9.5 4.5l1.3 3.7 3.7 1.3-3.7 1.3-1.3 3.7-1.3-3.7-3.7-1.3 3.7-1.3z"/><path d="M17 12.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/><path d="M16.5 3.5l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z"/><path d="M7 16.5l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z"/>'),
  person: svg('<circle cx="12" cy="6" r="2.8"/><path d="M6.5 21v-6.2a5.5 5.5 0 0 1 11 0V21"/>'),
  skin: svg('<path d="M12 3.5c3 3.6 5.5 6.8 5.5 10a5.5 5.5 0 0 1-11 0c0-3.2 2.5-6.4 5.5-10z"/>'),
  eye: svg('<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.8"/>'),
  brows: svg('<path d="M3.5 11c1.8-2.2 4.6-2.8 7-1.6"/><path d="M20.5 11c-1.8-2.2-4.6-2.8-7-1.6"/><path d="M5 15.5h4M15 15.5h4"/>'),
  nose: svg('<path d="M12.5 4.5c-.5 4-2.5 7.5-4 10 1 1.5 3.5 1.8 5.5.8"/><path d="M8.5 16.8c-.8.4-1.2 1.1-.6 1.6M15.3 16.8c.8.4 1.2 1.1.6 1.6"/>'),
  mouth: svg('<path d="M4.5 10.5c4.5 1.6 10.5 1.6 15 0"/><path d="M4.5 10.5c2 5 13 5 15 0"/>'),
  beard: svg('<path d="M5 8v3.5c0 4.5 3 8.5 7 8.5s7-4 7-8.5V8"/><path d="M8.5 13.5c1.6-1 5.4-1 7 0"/><path d="M5 8c2.5 2 4.5 2.5 7 2.5S16.5 10 19 8"/>'),
  shirt: svg('<path d="M8.5 3.5L3.5 6.5l2 4 2-1V20.5h9V9.5l2 1 2-4-5-3c-.5 1.6-1.8 2.6-3.5 2.6S9 5.1 8.5 3.5z"/>'),
  pants: svg('<path d="M6.5 3.5h11l1 17h-4.3L12 10l-2.2 10.5H5.5z"/><path d="M6.5 7h11"/>'),
  dress: svg('<path d="M9.5 3.5h5l-1 4.5 4.5 12.5H6L10.5 8z"/><path d="M10.5 8h3"/>'),
  shoe: svg('<path d="M3.5 8.5v8.5h17v-1.5c0-1.8-1.3-3-3.2-3.4L13 11 10.5 7.5H8c-.6 1.5-2 2.2-4.5 1z"/><path d="M3.5 14.5h17"/>'),
  glasses: svg('<circle cx="6.5" cy="14" r="3.5"/><circle cx="17.5" cy="14" r="3.5"/><path d="M10 13.2c1.2-.8 2.8-.8 4 0"/><path d="M3 14l1.5-6M21 14l-1.5-6"/>'),
  hat: svg('<path d="M2.5 16.5c3 1.6 16 1.6 19 0"/><path d="M6 16V11a6 6 0 0 1 12 0v5"/>'),
  gem: svg('<path d="M7 4.5h10l3.5 5L12 20 3.5 9.5z"/><path d="M3.5 9.5h17M9.5 4.5L8 9.5l4 10.5 4-10.5-1.5-5"/>'),
  scarf: svg('<path d="M7 4.5c2.8 1.6 7.2 1.6 10 0l1 4c-3.6 2-8.4 2-12 0z"/><path d="M14 9.6l1.5 9.9h-4l-.8-9.6"/><path d="M11.5 15.5h3.6"/>'),
  cup: svg('<path d="M4.5 8.5h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.5a2.5 2.5 0 0 1 0 5h-1.8"/><path d="M8.5 3.5c-.6 1 .6 1.6 0 2.8M12.5 3.5c-.6 1 .6 1.6 0 2.8"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  arrowLeft: svg('<path d="M15 5l-7 7 7 7"/>'),
  arrowRight: svg('<path d="M9 5l7 7-7 7"/>'),
  none: svg('<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>'),
  soundOn: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  soundOff: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
};

/** Icon for an avatar category, picked from its id. */
const CATEGORY_ICON: Array<[RegExp, string]> = [
  [/personaje|genero|sexo/, 'person'],
  [/complex|cuerpo/, 'person'],
  [/piel|tono/, 'skin'],
  [/ojo|mirada/, 'eye'],
  [/arruga/, 'face'],
  [/ceja/, 'brows'],
  [/nariz/, 'nose'],
  [/boca/, 'mouth'],
  [/barba|bigote/, 'beard'],
  [/cabello|pelo|peinado/, 'hair'],
  [/vestido|completa/, 'dress'],
  [/top|superior|playera|camisa|blusa/, 'shirt'],
  [/bottom|inferior|pantal|falda/, 'pants'],
  [/calzado|zapato|tenis/, 'shoe'],
  [/lente/, 'glasses'],
  [/bufanda|accesorio/, 'scarf'],
  [/arete|collar|pulsera|joya/, 'gem'],
  [/gorra|sombrero/, 'hat'],
  [/aficion|hobby/, 'cup'],
];

export function icon(name: string): string {
  return ICONS[name] ?? ICONS.sparkles;
}

export function categoryIcon(id: string): string {
  const hit = CATEGORY_ICON.find(([re]) => re.test(id));
  return icon(hit ? hit[1] : 'sparkles');
}

export const STAGE_ICONS = ['face', 'hair', 'sparkles'];
