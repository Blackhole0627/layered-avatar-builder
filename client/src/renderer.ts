import type { Box, LayerRef } from './types';

const cache = new Map<string, Promise<HTMLImageElement>>();
const IMAGE_TIMEOUT = 10000;

function tryImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const fail = () => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      img.src = ''; // cancels a request that never came back
      reject(new Error(`could not load ${src}`));
    };
    const timer = window.setTimeout(fail, IMAGE_TIMEOUT);
    img.decoding = 'async';
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = fail;
    img.src = src;
  });
}

/** Loads a picture once and shares it. A picture that hangs or fails is requested again. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = cache.get(src);
  if (!p) {
    p = tryImage(src)
      .catch(() => tryImage(src))
      .catch(() => tryImage(src));
    p.catch(() => cache.delete(src));
    cache.set(src, p);
  }
  return p;
}

/** Loads pictures in the background, in order and a few at a time, so they never block the saves. */
export function preload(sources: string[]) {
  const queue = [...new Set(sources)];
  const worker = async () => {
    for (let src = queue.shift(); src; src = queue.shift()) await loadImage(src).catch(() => null);
  };
  for (let i = 0; i < 3; i++) void worker();
}

const FADE_MS = 160;
const ZOOM_MS = 420;

/** What the canvas shows: center and size of the visible square in artwork pixels, and how much of a portrait it is (0 to 1). */
interface Camera {
  cx: number;
  cy: number;
  size: number;
  portrait: number;
}

/** Draws the stacked layers on a square canvas, whole body or a round close-up, sharp on high density screens. */
export class AvatarCanvas {
  private token = 0;
  private drawn = false;
  /** All layers in one picture at artwork size, so moving the camera only draws one image per frame. */
  private flat: HTMLCanvasElement | null = null;
  private old: HTMLCanvasElement | null = null;
  private fadeStart = 0;
  private camera: Camera;
  private from: Camera;
  private to: Camera;
  private zoomStart = 0;
  private frame = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private art: { width: number; height: number },
    private resolve: (src: string) => string,
  ) {
    this.camera = this.from = this.to = this.cameraFor(null);
    new ResizeObserver(() => this.render()).observe(canvas);
  }

  async draw(layers: LayerRef[]): Promise<void> {
    const token = ++this.token;
    const images: Array<HTMLImageElement | null> = layers.map(() => null);
    const all = Promise.all(
      layers.map(async (l, i) => {
        images[i] = await loadImage(this.resolve(l.src)).catch(() => null);
      }),
    ).then(() => true);
    // slow connection: show the layers that are ready instead of an empty scene
    const ready = await Promise.race([all, new Promise<false>((r) => setTimeout(() => r(false), 500))]);
    if (!ready) {
      if (token === this.token && !this.drawn && images.some(Boolean)) this.show(images);
      await all;
    }
    if (token !== this.token) return; // a newer selection already started drawing
    this.show(images);
  }

  /** Moves in on a part of the artwork, or back to the whole body with null. */
  focus(box: Box | null) {
    const to = this.cameraFor(box);
    if (to.cx === this.to.cx && to.cy === this.to.cy && to.size === this.to.size) return;
    this.to = to;
    if (!this.drawn || this.still()) {
      this.camera = this.from = to;
      this.zoomStart = 0;
    } else {
      this.from = this.camera;
      this.zoomStart = performance.now();
    }
    this.render();
  }

  private cameraFor(box: Box | null): Camera {
    const b = box ?? { x: 0, y: 0, w: this.art.width, h: this.art.height };
    return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, size: Math.max(b.w, b.h), portrait: box ? 1 : 0 };
  }

  private still() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private show(images: Array<HTMLImageElement | null>) {
    const next = this.old ?? document.createElement('canvas');
    next.width = this.art.width; // also clears it
    next.height = this.art.height;
    const ctx = next.getContext('2d');
    if (!ctx) return;
    for (const img of images) if (img) ctx.drawImage(img, 0, 0, this.art.width, this.art.height);
    this.old = this.flat;
    this.flat = next;
    this.fadeStart = this.drawn && this.old && !this.still() ? performance.now() : 0;
    this.drawn = true;
    this.render();
  }

  /** Paints now and keeps painting while a fade or a camera move is running. */
  private render() {
    cancelAnimationFrame(this.frame);
    const now = performance.now();

    const z = this.zoomStart ? Math.min(1, Math.max(0, now - this.zoomStart) / ZOOM_MS) : 1;
    if (z < 1) {
      const e = z < 0.5 ? 4 * z * z * z : 1 - (-2 * z + 2) ** 3 / 2;
      const mix = (a: number, b: number) => a + (b - a) * e;
      this.camera = {
        cx: mix(this.from.cx, this.to.cx),
        cy: mix(this.from.cy, this.to.cy),
        size: mix(this.from.size, this.to.size),
        portrait: mix(this.from.portrait, this.to.portrait),
      };
    } else {
      this.camera = this.to;
      this.zoomStart = 0;
    }

    const f = this.fadeStart ? Math.min(1, Math.max(0, now - this.fadeStart) / FADE_MS) : 1;
    if (f === 1) this.fadeStart = 0;

    this.paint(f);
    if (z < 1 || f < 1) this.frame = requestAnimationFrame(() => this.render());
  }

  private paint(fade: number) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !this.flat) return;
    // layout size, so the bounce animation does not count; zero while the avatar is hidden (it paints again when it comes back)
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.round(clientWidth * dpr);
    const height = Math.round(clientHeight * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    const { cx, cy, size, portrait } = this.camera;
    // whole body: fits the box by height and width. Close-up: fills the circle.
    const full = Math.min(width / this.art.width, height / this.art.height);
    const side = Math.min(width, height);
    const body = (full * Math.max(this.art.width, this.art.height)) / side; // 1 in a square box
    const scale = (side / size) * (body + (1 - body) * portrait);
    const x = width / 2 - cx * scale;
    const y = height / 2 - cy * scale;
    const w = this.art.width * scale;
    const h = this.art.height * scale;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    const ring = 4 * dpr;
    const radius = side / 2 - ring / 2;
    if (portrait > 0) {
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
      ctx.globalAlpha = portrait;
      ctx.fillStyle = '#dff2fc';
      ctx.fill();
      ctx.globalAlpha = 1;
      // the avatar is cut by a circle that closes in from outside the box while the camera moves
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, radius + (1 - portrait) * side * 0.4, 0, Math.PI * 2);
      ctx.clip();
    }
    if (fade < 1 && this.old) {
      ctx.globalAlpha = 1 - fade;
      ctx.drawImage(this.old, x, y, w, h);
      ctx.globalAlpha = fade;
    }
    ctx.drawImage(this.flat, x, y, w, h);
    ctx.restore();
    if (portrait > 0) {
      ctx.globalAlpha = portrait;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
      ctx.lineWidth = ring;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

/** Draws only the visible part of a piece (its bounding box) centered in a small thumbnail canvas. */
export async function drawThumb(canvas: HTMLCanvasElement, srcs: string[], box: Box): Promise<void> {
  const token = String(Number(canvas.dataset.token ?? 0) + 1);
  canvas.dataset.token = token;
  const images = await Promise.all(srcs.map((src) => loadImage(src).catch(() => null)));
  if (!images.some(Boolean) || canvas.dataset.token !== token) return; // another color was chosen meanwhile
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const size = Math.round((canvas.clientWidth || 88) * dpr);
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pad = size * 0.1;
  const scale = Math.min((size - pad * 2) / box.w, (size - pad * 2) / box.h);
  const w = box.w * scale;
  const h = box.h * scale;
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  for (const img of images) if (img) ctx.drawImage(img, box.x, box.y, box.w, box.h, (size - w) / 2, (size - h) / 2, w, h);
}
