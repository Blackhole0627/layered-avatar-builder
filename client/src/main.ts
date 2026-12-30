import './style.css';
import { avatarPngUrl, fetchSession, fetchTest, load, Saver, userIdFromUrl, type SaveStatus } from './api';
import { colorFor, defaultState, fixUnavailable, isAvailable, resolveLayers, variantFor } from './avatar';
import { AvatarCanvas, drawThumb, loadImage, preload } from './renderer';
import { categoryIcon, icon, STAGE_ICONS } from './icons';
import { createTransition } from './transition';
import type { AvatarState, Category, Manifest, Option, Personality, Progress, Question, Session, StageProgress, TestData, Variant } from './types';

const asset = (src: string) => import.meta.env.BASE_URL + src;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (className: string, ...children: (Node | string)[]) => {
  const b = el('button', className);
  b.type = 'button';
  b.append(...children);
  return b;
};

// Stage names and titles confirmed by the client; subtitles are placeholders.
const STAGE_COPY = [
  { name: 'Tu base', title: 'Crea tu personaje', subtitle: 'Empecemos por lo básico' },
  { name: 'Tu estilo', title: 'Dale personalidad', subtitle: 'Hazlo tan único como tú' },
  { name: 'Tu toque', title: 'Agrega eso que te hace único', subtitle: 'Los detalles que te definen' },
];

const iconSpan = (svg: string, className = 'icon') => {
  const s = el('span', className);
  s.innerHTML = svg;
  return s;
};

/** Restarts a short CSS animation on an element. */
const replay = (node: HTMLElement, className: string) => {
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
};

const pieceLayers = (v: Variant) => v.layers.filter((l) => !l.when).map((l) => asset(l.src));

/** Tells the host platform (when embedded) what happened, so it can move on. */
const notify = (type: string, data: Record<string, unknown> = {}) => {
  if (window.parent !== window) window.parent.postMessage({ source: 'avatar', type, ...data }, '*');
};

const loadManifest = () => load<Manifest>('assets/manifest.json', { cache: 'no-cache' });

function showMessage(root: HTMLElement, title: string, text: string, retry = false) {
  const box = el('div', 'message');
  box.append(el('h1', 'title', title), el('p', 'message-text', text));
  if (retry) {
    const b = button('primary', 'Intentar de nuevo');
    b.addEventListener('click', () => location.reload());
    box.append(b);
  }
  root.replaceChildren(box);
}

/** Saved selections merged over the defaults, ignoring anything that no longer exists in the artwork. */
function restoreAvatar(manifest: Manifest, saved: AvatarState): AvatarState {
  const state = defaultState(manifest);
  for (const cat of manifest.categories) {
    const s = saved[cat.id];
    if (!s) continue;
    if (s.option === null ? !cat.required : cat.options.some((o) => o.id === s.option)) state[cat.id].option = s.option;
    if (cat.colors.some((c) => c.id === s.color)) state[cat.id].color = s.color;
  }
  fixUnavailable(manifest, state);
  return state;
}

type View =
  | { kind: 'stage'; stage: number; step: StageProgress['step']; q: number }
  | { kind: 'result' }
  | { kind: 'missing' };

async function boot(root: HTMLElement) {
  const userId = userIdFromUrl();
  if (!userId) {
    showMessage(root, 'No encontramos tu usuario', 'Entra desde la plataforma de tu diagnóstico para crear tu avatar.');
    return;
  }

  // enter animation while the data loads; skipped if it is not ready soon (slow connection)
  const transition = createTransition(import.meta.env.BASE_URL);
  void transition.whenReady(2500).then((ok) => (ok ? transition.play('enter') : undefined));

  let manifest: Manifest;
  let testData: TestData;
  let session: Session;
  try {
    [manifest, testData, session] = await Promise.all([loadManifest(), fetchTest(), fetchSession(userId)]);
  } catch {
    showMessage(root, 'Algo salió mal', 'No pudimos cargar tu avatar. Revisa tu conexión e intenta de nuevo.', true);
    return;
  }

  const stages = manifest.stages;
  const lastStage = stages[stages.length - 1];
  const params = new URLSearchParams(location.search);
  const etapaParam = Number(params.get('etapa'));
  /** With ?etapa=N only that stage runs (one per section of the host survey). Without it, all stages run in a row. */
  const single = stages.includes(etapaParam);

  const state = restoreAvatar(manifest, session.avatar ?? {});
  const answers: Record<number, string> = { ...session.answers };
  const progress: Progress = { ...session.progress };
  let result: Personality | null = session.result;
  let missing: number[] = session.missing;

  const questionsOf = (stage: number) => testData.questions.filter((q) => q.stage === stage).sort((a, b) => a.n - b.n);
  const stageCats = (stage: number) => manifest.categories.filter((c) => c.stage === stage && !c.fixed);

  const saver = new Saver(userId);
  saver.onSaved = (s) => {
    result = s.result;
    missing = s.missing;
  };

  // ---------- layout ----------
  const header = el('header', 'top');
  const brandRow = el('div', 'brand-row');
  const logo = el('div', 'logo');
  logo.append(el('span', 'logo-text', 'Recreo'), el('span', 'logo-rays'));
  logo.setAttribute('aria-label', 'Recreo');
  const status = el('span', 'save-status');
  status.setAttribute('aria-live', 'polite');
  // music of the enter / exit animation, optional; shown only when the animation is available
  const soundBtn = button('sound-toggle');
  soundBtn.hidden = true;
  const showSound = () => {
    soundBtn.replaceChildren(iconSpan(icon(transition.sound ? 'soundOn' : 'soundOff')));
    soundBtn.setAttribute('aria-pressed', String(transition.sound));
    soundBtn.setAttribute('aria-label', transition.sound ? 'Música activada' : 'Música desactivada');
  };
  soundBtn.addEventListener('click', () => {
    transition.setSound(!transition.sound);
    showSound();
  });
  transition.onReady(() => {
    showSound();
    soundBtn.hidden = false;
  });
  const brandActions = el('div', 'brand-actions');
  brandActions.append(status, soundBtn);
  brandRow.append(logo, brandActions);

  const stepper = el('ol', 'stepper');
  stepper.setAttribute('aria-label', 'Etapas');
  const stepItems = stages.map((_, i) => {
    const li = el('li', 'step');
    li.append(iconSpan(icon(STAGE_ICONS[i] ?? 'sparkles'), 'step-icon'), el('span', 'step-name', STAGE_COPY[i]?.name ?? `Etapa ${i + 1}`));
    return li;
  });
  stepper.append(...stepItems);

  const head = el('div', 'head');
  const eyebrow = el('p', 'eyebrow');
  const title = el('h1', 'title');
  const subtitle = el('p', 'subtitle');
  head.append(eyebrow, title, subtitle);

  const progressEl = el('div', 'progress');
  progressEl.setAttribute('role', 'progressbar');
  progressEl.setAttribute('aria-valuemin', '0');
  progressEl.setAttribute('aria-valuemax', '100');
  const bar = el('span', 'progress-bar');
  progressEl.append(bar);
  header.append(brandRow, stepper, head, progressEl);

  const preview = el('section', 'preview');
  const scene = el('div', 'scene');
  const stageCard = el('div', 'stage-card');
  const canvas = el('canvas', 'avatar');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Vista previa de tu avatar');
  stageCard.append(canvas);
  scene.append(el('span', 'blob'), el('span', 'floor'), stageCard, el('span', 'spark s1'), el('span', 'spark s2'), el('span', 'spark s3'));
  preview.append(scene);

  const editor = el('section', 'editor');
  const tabs = el('nav', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const panel = el('div', 'panel');
  editor.append(tabs, panel);

  const actions = el('footer', 'actions');
  const back = button('secondary');
  const next = button('primary');
  actions.append(back, next);

  root.replaceChildren(header, preview, editor, actions);

  const avatar = new AvatarCanvas(canvas, manifest.canvas, asset);

  const statusText: Record<SaveStatus, string> = { idle: '', saving: 'Guardando…', saved: 'Guardado', error: 'Sin conexión' };
  saver.onStatus = (s) => {
    status.replaceChildren(...(s === 'saved' ? [iconSpan(icon('check'))] : []), statusText[s]);
    status.dataset.state = s;
  };

  let view: View = { kind: 'stage', stage: stages[0], step: 'avatar', q: 0 };
  let active = '';

  stageCard.classList.add('is-loading');
  const refresh = (maxStage: number) =>
    void avatar.draw(resolveLayers(manifest, state, maxStage)).then(() => stageCard.classList.remove('is-loading'));
  const saveAvatar = () => saver.queue({ avatar: state });
  /** A user change: redraw with a small bounce of the character. */
  const changed = (stage: number) => {
    fixUnavailable(manifest, state);
    refresh(stage);
    replay(scene, 'bump');
    saveAvatar();
  };

  /** Everything the user will need from this stage on: first the avatar of all stages, then the questions in order. */
  const preloadFrom = (stage: number) => {
    const srcs = (variants: Variant[]) => variants.flatMap((v) => v.layers.map((l) => l.src));
    const options = (s: number) => stageCats(s).flatMap((c) => c.options.map((o) => ({ shown: variantFor(o, colorFor(c, state)), all: o.variants })));
    const todo = single ? [stage] : stages.slice(stages.indexOf(stage));
    preload(
      [
        ...resolveLayers(manifest, state, lastStage).map((l) => l.src),
        ...todo.flatMap((s) => srcs(options(s).map((o) => o.shown))),
        ...todo.flatMap(questionsOf).flatMap((q) => [q.image, ...q.options.map((o) => o.image)]),
        ...todo.flatMap((s) => srcs(options(s).flatMap((o) => o.all))), // the other colors
      ]
        .filter((src): src is string => !!src)
        .map(asset),
    );
  };

  /** Shows a picture when it has really arrived (a request that hangs is made again). */
  const showWhenLoaded = (img: HTMLImageElement, src: string) =>
    loadImage(asset(src)).then(
      () => {
        img.src = asset(src);
        return true;
      },
      () => false,
    );

  function setProgress(fraction: number) {
    const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
    bar.style.width = `${pct}%`;
    progressEl.setAttribute('aria-valuenow', String(pct));
  }

  function setNext(label: string, arrow = true) {
    next.replaceChildren(el('span', '', label), ...(arrow ? [el('span', 'arrow')] : []));
  }

  // ---------- avatar step ----------
  function renderTabs(stage: number) {
    const cats = stageCats(stage);
    tabs.replaceChildren(
      ...cats.map((cat) => {
        const b = button('tab', iconSpan(categoryIcon(cat.id)), el('span', 'tab-label', cat.label));
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(cat.id === active));
        b.addEventListener('click', () => {
          if (active === cat.id) return;
          active = cat.id;
          renderTabs(stage);
          renderOptions(stage);
        });
        return b;
      }),
    );
    tabs.hidden = cats.length < 2;
    tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function swatchRow(cat: Category, big: boolean, stage: number, onPick: () => void) {
    const row = el('div', big ? 'swatches big' : 'swatches');
    // each garment comes in its own colors
    const option = cat.options.find((o) => o.id === state[cat.id].option);
    const colors = option ? cat.colors.filter((c) => option.variants.some((v) => v.color === c.id)) : cat.colors;
    const buttons = colors.map((c) => {
      const b = button('swatch');
      b.style.setProperty('--swatch', c.hex);
      b.setAttribute('aria-label', c.label);
      b.title = c.label;
      b.setAttribute('aria-pressed', String(state[cat.id].color === c.id));
      if (big) b.append(el('span', 'swatch-label', c.label));
      b.addEventListener('click', () => {
        state[cat.id].color = c.id;
        buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(colors[i].id === c.id)));
        replay(b, 'pop');
        changed(stage);
        onPick();
      });
      return b;
    });
    row.append(...buttons);
    return row;
  }

  const section = (label: string) => el('p', 'section-title', label);

  /** Horizontal row of cards with arrows and page dots, so it is clear there are more options. */
  function carousel(cards: HTMLElement[]) {
    const wrap = el('div', 'carousel');
    const track = el('div', 'track');
    track.append(...cards);
    const prev = button('nav prev', iconSpan(icon('arrowLeft')));
    const next = button('nav next', iconSpan(icon('arrowRight')));
    prev.setAttribute('aria-label', 'Ver opciones anteriores');
    next.setAttribute('aria-label', 'Ver más opciones');
    const dots = el('div', 'dots');
    dots.setAttribute('aria-hidden', 'true');
    wrap.append(prev, track, next);

    const page = () => Math.max(1, track.clientWidth);
    const update = () => {
      const pages = Math.max(1, Math.round(track.scrollWidth / page() + 0.25));
      const max = track.scrollWidth - track.clientWidth;
      const current = max <= 1 ? 0 : Math.round((track.scrollLeft / max) * (pages - 1));
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max - 2;
      wrap.classList.toggle('static', max <= 2);
      if (dots.childElementCount !== pages) dots.replaceChildren(...Array.from({ length: pages }, () => el('span', 'dot')));
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === current));
      dots.hidden = pages < 2;
    };
    const by = (dir: number) => track.scrollBy({ left: dir * page() * 0.8, behavior: 'smooth' });
    prev.addEventListener('click', () => by(-1));
    next.addEventListener('click', () => by(1));
    track.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(track);
    return { wrap, dots, track, update };
  }

  function renderOptions(stage: number) {
    const cat = manifest.categories.find((c) => c.id === active);
    avatar.focus(cat?.zoom ?? null);
    panel.replaceChildren();
    panel.setAttribute('role', 'tabpanel');
    if (!cat) return;

    if (cat.kind === 'color') {
      panel.append(section(cat.title ?? `Elige tu ${cat.label.toLowerCase()}`), swatchRow(cat, true, stage, () => {}));
      return;
    }

    const thumbs: Array<[HTMLCanvasElement, Option]> = [];
    const drawThumbs = () => {
      const color = colorFor(cat, state);
      // faint pieces are shown on the face itself
      const base = (cat.thumbBase ?? []).flatMap((id) => {
        const c = manifest.categories.find((x) => x.id === id);
        const o = c?.options.find((x) => x.id === state[id]?.option);
        return c && o ? variantFor(o, colorFor(c, state)).layers.filter((l) => !l.when && !l.slot).map((l) => asset(l.src)) : [];
      });
      for (const [thumb, o] of thumbs) {
        const v = variantFor(o, color);
        void drawThumb(thumb, [...base, ...pieceLayers(v)], base.length ? (cat.thumbBox ?? cat.zoom ?? v.bbox) : v.bbox);
      }
    };

    let swatches = cat.colors.length > 1 ? swatchRow(cat, false, stage, drawThumbs) : null;
    if (swatches) panel.append(swatches);

    const buttons: HTMLButtonElement[] = [];
    const select = (b: HTMLButtonElement, id: string | null) => {
      state[cat.id].option = id;
      const option = cat.options.find((o) => o.id === id);
      if (swatches && option) {
        if (!option.variants.some((v) => v.color === state[cat.id].color)) state[cat.id].color = option.variants[0].color;
        const row = swatchRow(cat, false, stage, drawThumbs);
        swatches.replaceWith(row);
        swatches = row;
        drawThumbs();
      }
      for (const x of buttons) x.setAttribute('aria-pressed', String(x.dataset.id === (id ?? '')));
      replay(b, 'pop');
      changed(stage);
    };

    if (!cat.required) {
      const b = button('option none', iconSpan(icon('none'), 'none-icon'));
      b.setAttribute('aria-label', 'Ninguno');
      b.dataset.id = '';
      b.setAttribute('aria-pressed', String(state[cat.id].option === null));
      b.addEventListener('click', () => select(b, null));
      buttons.push(b);
    }

    cat.options.filter((o) => isAvailable(o, state)).forEach((o, i) => {
      const thumb = el('canvas', 'thumb');
      thumb.setAttribute('aria-hidden', 'true');
      const b = button('option', thumb);
      b.setAttribute('aria-label', `${cat.label} ${i + 1}`);
      b.dataset.id = o.id;
      b.setAttribute('aria-pressed', String(state[cat.id].option === o.id));
      b.addEventListener('click', () => select(b, o.id));
      buttons.push(b);
      thumbs.push([thumb, o]);
    });

    const c = carousel(buttons);
    panel.append(c.wrap, c.dots);
    requestAnimationFrame(() => {
      drawThumbs();
      const sel = buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
      if (sel) c.track.scrollLeft = Math.max(0, sel.offsetLeft - c.track.offsetLeft - c.track.clientWidth / 2 + sel.clientWidth / 2);
      c.update();
    });
  }

  // ---------- question step ----------
  let advanceTimer = 0;

  function renderQuestion(stage: number, q: Question, idx: number, total: number) {
    tabs.hidden = true;
    panel.removeAttribute('role');
    const wrap = el('div', 'question');
    const bubble = el('div', 'q-bubble');
    const h = el('h2', 'q-text', q.text);
    h.id = `q${q.n}`;
    bubble.append(h);
    if (q.image) {
      const img = el('img', 'q-art');
      void showWhenLoaded(img, q.image);
      img.alt = '';
      bubble.append(img);
      bubble.classList.add('has-art');
    }
    wrap.append(bubble);
    const list = el('div', q.options.some((o) => o.image) ? 'answers has-images' : 'answers');
    if (q.imageRatio) list.style.setProperty('--img-ratio', String(q.imageRatio));
    if (q.imageOnly) list.classList.add('image-only');
    list.setAttribute('role', 'radiogroup');
    list.setAttribute('aria-labelledby', h.id);
    const nextLabel = idx < total - 1 ? 'Siguiente' : stage === lastStage && !single ? 'Ver mi resultado' : 'Terminar';
    const buttons = q.options.map((o) => {
      const b = button('answer');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(answers[q.n] === o.key));
      if (o.image) {
        const img = el('img', 'answer-image');
        img.alt = '';
        // slow connection: show the written answer until the picture arrives
        const late = window.setTimeout(() => b.classList.add('no-picture'), 400);
        void showWhenLoaded(img, o.image).then((ok) => {
          clearTimeout(late);
          b.classList.toggle('no-picture', !ok);
          b.classList.toggle('picture-failed', !ok);
        });
        b.append(img);
      }
      b.append(el('span', 'answer-key', o.key.toUpperCase()), el('span', 'answer-text', o.text));
      b.append(iconSpan(icon('check'), 'answer-check'));
      b.addEventListener('click', () => {
        answers[q.n] = o.key;
        buttons.forEach((x, i) => x.setAttribute('aria-checked', String(q.options[i].key === o.key)));
        replay(b, 'pop');
        next.classList.remove('waiting');
        setNext(nextLabel);
        saver.queue({ answers: { [q.n]: o.key } }, 300);
        clearTimeout(advanceTimer);
        advanceTimer = window.setTimeout(() => goNext(), 520);
      });
      return b;
    });
    list.append(...buttons);
    wrap.append(list);
    panel.replaceChildren(wrap);
    panel.scrollTop = 0;
    next.classList.toggle('waiting', !answers[q.n]);
    setNext(nextLabel);
  }

  // ---------- end screens ----------
  function renderStageDone(stage: number) {
    tabs.hidden = true;
    const box = el('div', 'done');
    box.append(
      iconSpan(icon('check'), 'done-icon'),
      el('h2', 'done-title', '¡Listo!'),
      el('p', 'done-text', 'Guardamos tu avatar y tus respuestas. Ya puedes continuar con tu diagnóstico.'),
    );
    panel.replaceChildren(box);
    back.hidden = false;
    back.textContent = 'Editar mi avatar';
    back.onclick = () => go({ kind: 'stage', stage, step: 'avatar', q: 0 });
    next.hidden = true;
  }

  function renderMissing() {
    tabs.hidden = true;
    const first = testData.questions.find((q) => missing.includes(q.n));
    const box = el('div', 'done');
    box.append(
      el('h2', 'done-title', 'Te faltan algunas respuestas'),
      el('p', 'done-text', `Para ver tu resultado responde ${missing.length === 1 ? 'la pregunta pendiente' : `las ${missing.length} preguntas pendientes`}.`),
    );
    panel.replaceChildren(box);
    back.hidden = true;
    next.hidden = !first;
    setNext('Responder ahora');
    next.disabled = false;
    next.onclick = () => {
      if (!first) return;
      go({ kind: 'stage', stage: first.stage, step: 'test', q: questionsOf(first.stage).indexOf(first) });
    };
  }

  function renderResult(p: Personality) {
    tabs.hidden = true;
    const card = el('div', 'result');
    const emoji = el('div', 'result-emoji', p.emoji);
    emoji.setAttribute('aria-hidden', 'true');
    let picture: HTMLImageElement | null = null;
    if (p.image) {
      picture = el('img', 'result-image');
    }
    const sp = el('p', 'result-power');
    sp.append(el('strong', '', 'Superpoder: '), p.superpower);

    const download = el('a', 'primary', 'Descargar mi avatar');
    download.href = avatarPngUrl(userId!, true);
    download.setAttribute('download', 'mi-avatar.png');

    const share = button('secondary', 'Compartir');
    share.addEventListener('click', () => void shareAvatar(p, share));

    const buttons = el('div', 'result-actions');
    buttons.append(download, share);
    const text = el('div', 'result-text');
    text.append(el('p', 'result-label', 'Tu personalidad es'), el('h2', 'result-name', p.name), el('p', 'result-desc', p.description), sp);
    // the personality picture already contains all the text, so the text stays only for screen readers
    if (picture) {
      card.classList.add('has-picture');
      picture.alt = '';
      void showWhenLoaded(picture, p.image!).then((ok) => {
        if (ok) return;
        card.classList.remove('has-picture');
        picture.replaceWith(emoji);
      });
    }
    card.append(picture ?? emoji, text, buttons);
    panel.replaceChildren(card);
    panel.scrollTop = 0;
    back.hidden = true;
    next.hidden = true;
    actions.hidden = true;
  }

  async function shareAvatar(p: Personality, b: HTMLButtonElement) {
    const url = avatarPngUrl(userId!);
    const text = `Mi personalidad es ${p.name} ${p.emoji}`;
    try {
      if (navigator.share) {
        const blob = await fetch(url, { cache: 'no-store' }).then((r) => r.blob());
        const file = new File([blob], 'mi-avatar.png', { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
        else await navigator.share({ url, text });
        return;
      }
      await navigator.clipboard.writeText(url);
      b.textContent = 'Enlace copiado';
      setTimeout(() => (b.textContent = 'Compartir'), 2000);
    } catch {
      /* user closed the share sheet */
    }
  }

  // ---------- navigation ----------
  /** Completed, current and pending stages in the top path. */
  function setStepper(current: number, currentDone: boolean) {
    stepItems.forEach((li, i) => {
      const s = stages[i];
      const done = s === current ? currentDone : progress[s]?.step === 'done' || (!single && s < current);
      li.classList.toggle('is-done', done);
      li.classList.toggle('is-current', s === current);
      if (s === current) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
  }

  function setHeader(mode: 'avatar' | 'test' | 'end', t: string, sub = '', eb = '') {
    header.dataset.mode = mode;
    title.textContent = t;
    subtitle.textContent = sub;
    subtitle.hidden = !sub;
    eyebrow.textContent = eb;
    eyebrow.hidden = !eb;
    stepper.hidden = mode === 'test' || stages.length < 2;
    progressEl.hidden = mode !== 'test';
  }

  function go(v: View) {
    clearTimeout(advanceTimer);
    view = v;
    if (v.kind !== 'stage' || v.step !== 'avatar') avatar.focus(null);
    root.classList.toggle('mode-test', v.kind === 'stage' && v.step === 'test');
    root.classList.toggle('mode-end', v.kind !== 'stage' || v.step === 'done');
    actions.hidden = false;
    back.hidden = false;
    next.hidden = false;
    next.disabled = false;
    next.classList.remove('waiting');
    back.onclick = null;
    next.onclick = null;

    const url = new URL(location.href);
    if (v.kind === 'stage' && !single) url.searchParams.delete('etapa');
    history.replaceState(null, '', url);

    if (v.kind === 'result') {
      setStepper(lastStage, true);
      setHeader('end', '¡Tu avatar está listo!');
      refresh(lastStage);
      if (result) renderResult(result);
      notify('complete', { result: result?.code, avatarUrl: avatarPngUrl(userId!) });
      return;
    }
    if (v.kind === 'missing') {
      setStepper(lastStage, false);
      setHeader('end', 'Un último paso', 'Casi terminamos');
      refresh(lastStage);
      renderMissing();
      return;
    }

    const stageIdx = stages.indexOf(v.stage);
    const copy = STAGE_COPY[stageIdx];
    progress[v.stage] = { step: v.step, q: v.q };
    saver.queue({ progress: { [v.stage]: progress[v.stage] } }, 200);
    refresh(v.stage);

    if (v.step === 'avatar') {
      setStepper(v.stage, false);
      setHeader('avatar', copy?.title ?? 'Crea tu avatar', copy?.subtitle);
      if (!stageCats(v.stage).some((c) => c.id === active)) active = stageCats(v.stage)[0]?.id ?? '';
      renderTabs(v.stage);
      renderOptions(v.stage);
      setNext('Continuar');
      back.hidden = single || stageIdx === 0;
      back.textContent = 'Atrás';
      back.onclick = () => goBack();
      next.onclick = () => goNext();
      return;
    }

    if (v.step === 'test') {
      const qs = questionsOf(v.stage);
      const q = qs[Math.min(v.q, qs.length - 1)];
      const total = testData.questions.length;
      setHeader('test', `Pregunta ${q.n} de ${total}`, '', `Etapa ${stageIdx + 1} de ${stages.length}`);
      setProgress(q.n / total);
      renderQuestion(v.stage, q, v.q, qs.length);
      back.textContent = 'Anterior';
      back.onclick = () => goBack();
      next.onclick = () => goNext();
      return;
    }

    // done
    setStepper(v.stage, true);
    setHeader('end', 'Etapa completada', copy?.name);
    renderStageDone(v.stage);
  }

  async function finishStage(stage: number) {
    clearTimeout(advanceTimer); // a tap on the button right after an answer must not finish the stage twice
    const from = view;
    progress[stage] = { step: 'done', q: 0 };
    saver.queue({ progress: { [stage]: progress[stage] } }, 0);

    // all stages in a row: move on right away, the save goes on in the background
    if (stage !== lastStage && !single) {
      void saver.flush().then(() => notify('stage-complete', { stage }));
      go({ kind: 'stage', stage: stages[stages.indexOf(stage) + 1], step: 'avatar', q: 0 });
      return;
    }

    // the next screen needs the server (result) or tells the user that everything is saved
    panel.inert = true;
    back.disabled = true;
    next.disabled = true;
    setNext(stage === lastStage ? 'Calculando…' : 'Guardando…', false);
    const saved = await saver.flush();
    // back to the host survey: exit animation only after everything is saved, buttons stay locked meanwhile
    if (saved && view === from) await transition.play('exit');
    panel.inert = false;
    back.disabled = false;
    if (view !== from) return;
    if (!saved) {
      next.disabled = false;
      setNext('Intentar de nuevo', false);
      return;
    }
    notify('stage-complete', { stage });
    if (stage !== lastStage) go({ kind: 'stage', stage, step: 'done', q: 0 });
    else go(result ? { kind: 'result' } : { kind: 'missing' });
  }

  function goNext() {
    if (view.kind !== 'stage') return;
    const { stage, step, q } = view;
    const qs = questionsOf(stage);
    if (step === 'avatar') {
      void saver.flush();
      if (qs.length) go({ kind: 'stage', stage, step: 'test', q: 0 });
      else void finishStage(stage);
      return;
    }
    if (step === 'test') {
      if (!answers[qs[q].n]) {
        // pressed without an answer: say what is missing instead of doing nothing
        setNext('Elige una opción', false);
        panel.querySelectorAll<HTMLElement>('.answer').forEach((b) => replay(b, 'nudge'));
        return;
      }
      if (q < qs.length - 1) go({ kind: 'stage', stage, step: 'test', q: q + 1 });
      else void finishStage(stage);
    }
  }

  function goBack() {
    if (view.kind !== 'stage') return;
    const { stage, step, q } = view;
    if (step === 'test') {
      if (q > 0) go({ kind: 'stage', stage, step: 'test', q: q - 1 });
      else go({ kind: 'stage', stage, step: 'avatar', q: 0 });
      return;
    }
    if (step === 'avatar' && !single) {
      const prev = stages[stages.indexOf(stage) - 1];
      if (prev !== undefined) go({ kind: 'stage', stage: prev, step: 'test', q: Math.max(0, questionsOf(prev).length - 1) });
    }
  }

  // ---------- resume ----------
  function initialView(): View {
    if (single) {
      const p = progress[etapaParam];
      if (p?.step === 'done') {
        if (etapaParam === lastStage) return result ? { kind: 'result' } : { kind: 'missing' };
        return { kind: 'stage', stage: etapaParam, step: 'done', q: 0 };
      }
      return { kind: 'stage', stage: etapaParam, step: p?.step ?? 'avatar', q: p?.q ?? 0 };
    }
    const open = stages.find((s) => progress[s]?.step !== 'done');
    if (open === undefined) return result ? { kind: 'result' } : { kind: 'missing' };
    const p = progress[open];
    return { kind: 'stage', stage: open, step: p?.step ?? 'avatar', q: p?.q ?? 0 };
  }

  const first = initialView();
  go(first);
  if (first.kind === 'stage' && first.step !== 'done') preloadFrom(first.stage);
  notify('ready', { stage: single ? etapaParam : null });
}

const root = document.getElementById('app');
if (root) void boot(root);
