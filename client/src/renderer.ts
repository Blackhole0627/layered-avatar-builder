import type { Box, LayerRef } from './types';

const cache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        cache.delete(src);
        reject(new Error(`could not load ${src}`));
      };
      img.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

/** Draws the stacked layers on a canvas that keeps the artwork's aspect ratio and stays sharp on high density screens. */
export class AvatarCanvas {
  private token = 0;
  private last: LayerRef[] = [];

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
    const images = await Promise.all(layers.map((l) => loadImage(this.resolve(l.src)).catch(() => null)));
    if (token !== this.token) return; // a newer selection already started drawing

    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    // fit the artwork inside the box (never stretched), centered
    const scale = Math.min(width / this.art.width, height / this.art.height);
    const w = this.art.width * scale;
    const h = this.art.height * scale;
    const x = (width - w) / 2;
    const y = (height - h) / 2;

    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    for (const img of images) if (img) ctx.drawImage(img, x, y, w, h);
  }
}

/** Draws only the visible part of a layer (its bounding box) centered in a small thumbnail canvas. */
export async function drawThumb(canvas: HTMLCanvasElement, src: string, box: Box): Promise<void> {
  const img = await loadImage(src).catch(() => null);
  if (!img) return;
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
  ctx.drawImage(img, box.x, box.y, box.w, box.h, (size - w) / 2, (size - h) / 2, w, h);
}
