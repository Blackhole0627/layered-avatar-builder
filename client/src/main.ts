import './style.css';
import { colorFor, defaultState, resolveLayers, variantFor } from './avatar';
import { AvatarCanvas, drawThumb, loadImage } from './renderer';
import type { AvatarState, Category, Manifest, Option, Variant } from './types';

const asset = (src: string) => import.meta.env.BASE_URL + src;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// Placeholder copy until the client sends the final texts for each stage.
const STAGE_TITLES = ['Empecemos por lo básico', 'Ahora dale tu estilo', 'Los últimos detalles'];

const mainLayer = (v: Variant) => v.layers.find((l) => !l.src.includes('__')) ?? v.layers[0];

async function loadManifest(): Promise<Manifest> {
  const res = await fetch(asset('assets/manifest.json'), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`manifest ${res.status}`);
  return res.json();
}

async function boot(root: HTMLElement) {
  let manifest: Manifest;
  try {
    manifest = await loadManifest();
  } catch {
    root.replaceChildren(el('p', 'error', 'No se pudo cargar el avatar. Recarga la página para intentar de nuevo.'));
    return;
  }

  const params = new URLSearchParams(location.search);
  const stages = manifest.stages;
  let stageIdx = Math.max(0, stages.indexOf(Number(params.get('etapa'))));
  const state: AvatarState = defaultState(manifest);
  const stageCats = () => manifest.categories.filter((c) => c.stage === stages[stageIdx] && !c.fixed);
  let active = stageCats()[0]?.id ?? '';

  // layout
  const header = el('header', 'top');
  const eyebrow = el('p', 'eyebrow');
  const title = el('h1', 'title');
  const progress = el('div', 'progress');
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-valuemin', '1');
  progress.setAttribute('aria-valuemax', String(stages.length));
  const bar = el('span', 'progress-bar');
  progress.append(bar);
  header.append(eyebrow, title, progress);

  const preview = el('section', 'preview');
  const stageCard = el('div', 'stage-card');
  const canvas = el('canvas', 'avatar');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Vista previa de tu avatar');
  stageCard.style.aspectRatio = `${manifest.canvas.width} / ${manifest.canvas.height}`;
  stageCard.append(canvas);
  preview.append(stageCard);

  const editor = el('section', 'editor');
  const tabs = el('nav', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const panel = el('div', 'panel');
  panel.setAttribute('role', 'tabpanel');
  editor.append(tabs, panel);

  const actions = el('footer', 'actions');
  const next = el('button', 'primary');
  next.type = 'button';
  actions.append(next);

  root.replaceChildren(header, preview, editor, actions);

  const avatar = new AvatarCanvas(canvas, manifest.canvas, asset);
  const refresh = () => void avatar.draw(resolveLayers(manifest, state, stages[stageIdx]));

  // preload the current stage so switching options feels instant
  const preloadStage = () => {
    for (const cat of stageCats()) {
      for (const o of cat.options) for (const v of o.variants) for (const l of v.layers) void loadImage(asset(l.src)).catch(() => null);
    }
  };

  function renderSteps() {
    eyebrow.textContent = `Etapa ${stageIdx + 1} de ${stages.length}`;
    title.textContent = STAGE_TITLES[stageIdx] ?? 'Crea tu avatar';
    bar.style.width = `${((stageIdx + 1) / stages.length) * 100}%`;
    progress.setAttribute('aria-valuenow', String(stageIdx + 1));
    next.replaceChildren(
      el('span', '', stageIdx < stages.length - 1 ? 'Continuar' : 'Terminar'),
      el('span', 'arrow'),
    );
  }

  function renderTabs() {
    const cats = stageCats();
    tabs.replaceChildren(
      ...cats.map((cat) => {
        const b = el('button', 'tab', cat.label);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(cat.id === active));
        b.addEventListener('click', () => {
          active = cat.id;
          renderTabs();
          renderPanel();
        });
        return b;
      }),
    );
    tabs.hidden = cats.length < 2;
  }

  function swatchRow(cat: Category, big: boolean, onPick: () => void) {
    const row = el('div', big ? 'swatches big' : 'swatches');
    const buttons = cat.colors.map((c) => {
      const b = el('button', 'swatch');
      b.type = 'button';
      b.style.setProperty('--swatch', c.hex);
      b.setAttribute('aria-label', c.label);
      b.title = c.label;
      b.setAttribute('aria-pressed', String(state[cat.id].color === c.id));
      if (big) b.append(el('span', 'swatch-label', c.label));
      b.addEventListener('click', () => {
        state[cat.id].color = c.id;
        buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(cat.colors[i].id === c.id)));
        refresh();
        onPick();
      });
      return b;
    });
    row.append(...buttons);
    return row;
  }

  const section = (label: string) => el('p', 'section-title', label);

  function renderPanel() {
    const cat = manifest.categories.find((c) => c.id === active);
    panel.replaceChildren();
    if (!cat) return;

    if (cat.kind === 'color') {
      panel.append(section(`Elige tu ${cat.label.toLowerCase()}`), swatchRow(cat, true, () => {}));
      return;
    }

    const drawThumbs = () => {
      const color = colorFor(cat, state);
      for (const [thumb, o] of thumbs) {
        const v = variantFor(o, color);
        void drawThumb(thumb, asset(mainLayer(v).src), v.bbox);
      }
    };

    if (cat.colors.length > 1) panel.append(section('Color'), swatchRow(cat, false, drawThumbs));
    panel.append(section('Estilo'));

    const grid = el('div', 'grid');
    const buttons: HTMLButtonElement[] = [];
    const select = (id: string | null) => {
      state[cat.id].option = id;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.id === (id ?? '')));
      refresh();
    };

    if (!cat.required) {
      const b = el('button', 'option none');
      b.type = 'button';
      b.dataset.id = '';
      b.setAttribute('aria-pressed', String(state[cat.id].option === null));
      b.append(el('span', 'none-icon'), el('span', 'option-label', 'Ninguno'));
      b.addEventListener('click', () => select(null));
      buttons.push(b);
    }

    const thumbs: Array<[HTMLCanvasElement, Option]> = [];
    for (const o of cat.options) {
      const b = el('button', 'option');
      b.type = 'button';
      b.dataset.id = o.id;
      b.setAttribute('aria-pressed', String(state[cat.id].option === o.id));
      const thumb = el('canvas', 'thumb');
      thumb.setAttribute('aria-hidden', 'true');
      b.append(thumb, el('span', 'option-label', o.label));
      b.addEventListener('click', () => select(o.id));
      buttons.push(b);
      thumbs.push([thumb, o]);
    }

    grid.append(...buttons);
    panel.append(grid);
    requestAnimationFrame(drawThumbs);
  }

  function goToStage(idx: number) {
    stageIdx = idx;
    active = stageCats()[0]?.id ?? '';
    const url = new URL(location.href);
    url.searchParams.set('etapa', String(stages[stageIdx]));
    history.replaceState(null, '', url);
    renderSteps();
    renderTabs();
    renderPanel();
    preloadStage();
    refresh();
  }

  next.addEventListener('click', () => {
    if (stageIdx < stages.length - 1) {
      goToStage(stageIdx + 1);
      return;
    }
    // Step 4 will save the final PNG and hand control back to the survey platform here.
    next.disabled = true;
    next.replaceChildren(el('span', '', 'Avatar listo'));
  });

  goToStage(stageIdx);
}

const root = document.getElementById('app');
if (root) void boot(root);
