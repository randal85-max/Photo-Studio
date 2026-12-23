import { alphaBounds, createCanvas, ctx2d } from './canvas';
import { floodMask } from './flood';
import type { Selection } from './types';

export type SelectMode = 'new' | 'add' | 'subtract' | 'intersect';

/** Outline of the selected area (alpha >= 128) as merged horizontal and vertical edge runs. */
function outline(mask: HTMLCanvasElement) {
  const { width: w, height: h } = mask;
  const d = ctx2d(mask).getImageData(0, 0, w, h).data;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128;
  const path = new Path2D();
  for (let y = 0; y <= h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const edge = x < w && on(x, y) !== on(x, y - 1);
      if (edge && start < 0) start = x;
      else if (!edge && start >= 0) { path.moveTo(start, y); path.lineTo(x, y); start = -1; }
    }
  }
  for (let x = 0; x <= w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const edge = y < h && on(x, y) !== on(x - 1, y);
      if (edge && start < 0) start = y;
      else if (!edge && start >= 0) { path.moveTo(x, start); path.lineTo(x, y); start = -1; }
    }
  }
  return path;
}

export function fromMask(mask: HTMLCanvasElement): Selection | null {
  const bounds = alphaBounds(mask);
  return bounds ? { mask, bounds, path: outline(mask) } : null;
}

/** Combine a freshly drawn shape (doc-sized canvas) with the existing selection. */
export function combine(current: Selection | null, shape: HTMLCanvasElement, mode: SelectMode, feather = 0) {
  let next = shape;
  if (feather > 0) {
    next = createCanvas(shape.width, shape.height);
    const f = ctx2d(next);
    f.filter = `blur(${feather}px)`;
    f.drawImage(shape, 0, 0);
  }
  if (mode === 'new') return fromMask(next);
  if (!current) return mode === 'add' ? fromMask(next) : null;
  const out = createCanvas(shape.width, shape.height);
  const ctx = ctx2d(out);
  ctx.drawImage(current.mask, 0, 0);
  ctx.globalCompositeOperation = mode === 'add' ? 'source-over' : mode === 'subtract' ? 'destination-out' : 'destination-in';
  ctx.drawImage(next, 0, 0);
  return fromMask(out);
}

export function shapeMask(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = createCanvas(width, height);
  const ctx = ctx2d(c);
  ctx.fillStyle = '#000';
  ctx.beginPath();
  draw(ctx);
  ctx.fill();
  return c;
}

/** Flood-select on a doc-sized source canvas. */
export function floodCanvas(source: HTMLCanvasElement, x: number, y: number, tolerance: number, contiguous: boolean) {
  const { width: w, height: h } = source;
  const hits = floodMask(ctx2d(source).getImageData(0, 0, w, h).data, w, h, x, y, tolerance, contiguous);
  const out = createCanvas(w, h);
  const image = ctx2d(out).createImageData(w, h);
  for (let p = 0; p < hits.length; p++) if (hits[p]) image.data[p * 4 + 3] = 255;
  ctx2d(out).putImageData(image, 0, 0);
  return out;
}
