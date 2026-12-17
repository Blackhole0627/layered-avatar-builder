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

/** Draws the stacked layers on a canvas that keeps the artwork's aspect ratio and stays sharp on high density screens. */
export class AvatarCanvas {
  private token = 0;
  private last: LayerRef[] = [];
  private drawn = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private art: { width: number; height: number },
    private resolve: (src: string) => string,
  ) {
    new ResizeObserver(() => void this.draw(this.last)).observe(canvas);
  }

  async draw(layers: LayerRef[]): Promise<void> {
    this.last = layers;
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
      if (token === this.token && this.needsPaint() && images.some(Boolean)) this.paint(images, token);
      await all;
    }
    if (token !== this.token) return; // a newer selection already started drawing
    this.paint(images, token);
  }

  private size() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    return { width, height };
  }

  /** True when the canvas is empty or has a size from another layout. */
  private needsPaint() {
    const { width, height } = this.size();
    return !this.drawn || this.canvas.width !== width || this.canvas.height !== height;
  }

  private paint(images: Array<HTMLImageElement | null>, token: number) {
    const { width, height } = this.size();
    const resized = this.canvas.width !== width || this.canvas.height !== height;

    // fit the artwork inside the box (never stretched), centered
    const scale = Math.min(width / this.art.width, height / this.art.height);
    const w = this.art.width * scale;
    const h = this.art.height * scale;
    const x = (width - w) / 2;
    const y = (height - h) / 2;

    const next = document.createElement('canvas');
    next.width = width;
    next.height = height;
    const nctx = next.getContext('2d');
    if (!nctx) return;
    nctx.imageSmoothingQuality = 'high';
    for (const img of images) if (img) nctx.drawImage(img, x, y, w, h);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (resized || !this.drawn || reduceMotion) {
      if (resized) {
        this.canvas.width = width;
        this.canvas.height = height;
      }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(next, 0, 0);
      this.drawn = true;
      return;
    }

    // short crossfade from the current frame to the new one
    const prev = document.createElement('canvas');
    prev.width = width;
    prev.height = height;
    prev.getContext('2d')?.drawImage(this.canvas, 0, 0);
    const start = performance.now();
    const step = (now: number) => {
      if (token !== this.token) return;
      const t = Math.min(1, (now - start) / 160);
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = 1 - t;
      ctx.drawImage(prev, 0, 0);
      ctx.globalAlpha = t;
      ctx.drawImage(next, 0, 0);
      ctx.globalAlpha = 1;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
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
