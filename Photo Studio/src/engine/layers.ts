import { alphaBounds, createCanvas, ctx2d, reframe, roundOut, union } from './canvas';
import { compose, drawPixels } from './compose';
import { renderText } from './text';
import type { Adjustment, Doc, Layer, Matrix, Rect, TextProps } from './types';
import { ADJUSTMENTS } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10);

export function makeLayer(props: Partial<Layer> & { name: string }): Layer {
  return { id: uid(), type: 'raster', canvas: null, x: 0, y: 0, visible: true, opacity: 1, fill: 1, blend: 'source-over', locked: false, clip: false, mask: null, maskOn: true, ...props };
}

export const activeLayer = (doc: Doc) => doc.layers.find((l) => l.id === doc.activeId) ?? doc.layers[doc.layers.length - 1];

export const updateLayer = (doc: Doc, id: string, patch: Partial<Layer>): Doc => ({ ...doc, layers: doc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

/** Insert above the active layer and make it active. */
export function insertLayer(doc: Doc, layer: Layer): Doc {
  const at = doc.layers.findIndex((l) => l.id === doc.activeId) + 1;
  const layers = [...doc.layers];
  layers.splice(at || layers.length, 0, layer);
  return { ...doc, layers, activeId: layer.id };
}

export function nextName(doc: Doc, prefix: string) {
  let n = 1;
  while (doc.layers.some((l) => l.name === `${prefix} ${n}`)) n++;
  return `${prefix} ${n}`;
}

export const newRasterLayer = (doc: Doc) => makeLayer({ name: nextName(doc, 'Layer'), canvas: createCanvas(doc.width, doc.height) });

export const newAdjustmentLayer = (adjust: Adjustment) => makeLayer({ name: ADJUSTMENTS[adjust.type].label, type: 'adjustment', adjust });

/** Bounding box of a canvas (at x, y) after a matrix. */
export function transformedRect(m: DOMMatrix, r: Rect): Rect {
  const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => m.transformPoint({ x, y }));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** Document-space rectangle covered by a layer's canvas. */
export function layerRect(l: Layer): Rect | null {
  if (!l.canvas) return null;
  const r = { x: l.x, y: l.y, w: l.canvas.width, h: l.canvas.height };
  return l.matrix ? transformedRect(new DOMMatrix(l.matrix), r) : r;
}

export function moveLayer(l: Layer, dx: number, dy: number): Layer {
  const next = { ...l };
  if (l.matrix) next.matrix = [l.matrix[0], l.matrix[1], l.matrix[2], l.matrix[3], l.matrix[4] + dx, l.matrix[5] + dy];
  else { next.x = l.x + dx; next.y = l.y + dy; }
  if (l.mask) next.mask = { ...l.mask, x: l.mask.x + dx, y: l.mask.y + dy };
  return next;
}

/** Turn a text layer into plain pixels. */
export function rasterize(l: Layer): Layer {
  if (l.type !== 'text') return l;
  const area = roundOut(layerRect(l)!);
  const canvas = createCanvas(area.w, area.h);
  drawPixels(ctx2d(canvas), l, area);
  return { ...l, type: 'raster', canvas, x: area.x, y: area.y, matrix: undefined, text: undefined };
}

/** Bake a matrix (scale/rotate/translate in document space) into a layer. */
export function transformLayer(l: Layer, m: DOMMatrix): Layer {
  const next: Layer = { ...l, preview: undefined };
  if (l.matrix) {
    const r = m.multiply(new DOMMatrix(l.matrix));
    next.matrix = [r.a, r.b, r.c, r.d, r.e, r.f];
  } else if (l.canvas) {
    const area = roundOut(transformedRect(m, layerRect(l)!));
    const canvas = createCanvas(area.w, area.h);
    const ctx = ctx2d(canvas);
    ctx.imageSmoothingQuality = 'high';
    drawPixels(ctx, { ...l, preview: m }, area);
    next.canvas = canvas; next.x = area.x; next.y = area.y;
  }
  if (l.mask) {
    const area = roundOut(transformedRect(m, { x: l.mask.x, y: l.mask.y, w: l.mask.canvas.width, h: l.mask.canvas.height }));
    const canvas = createCanvas(area.w, area.h);
    const ctx = ctx2d(canvas);
    ctx.translate(-area.x, -area.y);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.drawImage(l.mask.canvas, l.mask.x, l.mask.y);
    next.mask = { canvas, x: area.x, y: area.y };
  }
  return next;
}

export function textLayer(props: TextProps, x: number, y: number, name: string): Layer {
  const { canvas, anchor, pad } = renderText(props);
  return makeLayer({ name, type: 'text', canvas, text: props, matrix: [1, 0, 0, 1, Math.round(x - anchor), Math.round(y - pad)] });
}

/** Re-render a text layer, keeping its alignment point where it was. */
export function retext(l: Layer, text: TextProps): Layer {
  const before = renderText(l.text!);
  const after = renderText(text);
  const m = new DOMMatrix(l.matrix!).translate(before.anchor - after.anchor, before.pad - after.pad);
  return { ...l, text, canvas: after.canvas, matrix: [m.a, m.b, m.c, m.d, m.e, m.f] };
}

/** Layer pixels copied into a document-sized canvas (ignores mask and opacity). */
export function docPixels(doc: Doc, l: Layer) {
  const c = createCanvas(doc.width, doc.height);
  drawPixels(ctx2d(c), l, { x: 0, y: 0, w: doc.width, h: doc.height });
  return c;
}

export function mergeDown(doc: Doc): Doc {
  const i = doc.layers.findIndex((l) => l.id === doc.activeId);
  if (i <= 0) throw new Error('There is no layer below to merge into.');
  const top = doc.layers[i], below = doc.layers[i - 1];
  if (below.type === 'adjustment') throw new Error('Cannot merge into an adjustment layer.');
  if (!below.visible || !top.visible) throw new Error('Both layers must be visible to merge.');
  if (below.locked || top.locked) throw new Error('Unlock the layers before merging.');
  let area: Rect = { x: 0, y: 0, w: doc.width, h: doc.height };
  for (const l of [below, top]) { const r = layerRect(l); if (r) area = union(area, roundOut(r)); }
  const canvas = createCanvas(area.w, area.h);
  // A top layer clipped to some other base must not be clipped to `below` unless it already was.
  compose([{ ...below, blend: 'source-over', clip: false }, { ...top, clip: top.clip && !below.clip }], area, ctx2d(canvas));
  const merged = makeLayer({ name: below.name, canvas, x: area.x, y: area.y, blend: below.blend, clip: below.clip });
  const layers = [...doc.layers];
  layers.splice(i - 1, 2, merged);
  return { ...doc, layers, activeId: merged.id };
}

export function resizeImage(doc: Doc, width: number, height: number): Doc {
  const sx = width / doc.width, sy = height / doc.height;
  const scale = new DOMMatrix([sx, 0, 0, sy, 0, 0]);
  return { ...doc, width, height, selection: null, layers: doc.layers.map((l) => transformLayer(l, scale)) };
}

/** Change the canvas rectangle without resampling: used by Canvas Size and Crop. */
export function reshapeCanvas(doc: Doc, x: number, y: number, width: number, height: number): Doc {
  return { ...doc, width, height, selection: null, layers: doc.layers.map((l) => moveLayer(l, -x, -y)) };
}

/** A copy of the layer's canvas that covers at least the whole document, safe to draw on. */
export function paintableCanvas(doc: Doc, src: HTMLCanvasElement | null, x: number, y: number) {
  const docRect = { x: 0, y: 0, w: doc.width, h: doc.height };
  const area = src ? union(docRect, { x, y, w: src.width, h: src.height }) : docRect;
  return { canvas: reframe(src, x, y, area), x: area.x, y: area.y };
}

export const hasPixels = (l: Layer) => !!l.canvas && !!alphaBounds(l.canvas);
export type { Matrix };
