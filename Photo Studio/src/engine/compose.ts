import { applyAdjustment } from './adjust';
import { createCanvas, ctx2d } from './canvas';
import type { Doc, Layer, Rect } from './types';

/** Draw a layer's own pixels (with transform) into a canvas whose origin is rect.x/rect.y. */
export function drawPixels(ctx: CanvasRenderingContext2D, layer: Layer, rect: Rect) {
  if (!layer.canvas) return;
  ctx.save();
  ctx.translate(-rect.x, -rect.y);
  if (layer.preview) { const p = layer.preview; ctx.transform(p.a, p.b, p.c, p.d, p.e, p.f); }
  if (layer.matrix) ctx.transform(...layer.matrix);
  ctx.drawImage(layer.canvas, layer.x, layer.y);
  ctx.restore();
}

function drawMask(ctx: CanvasRenderingContext2D, layer: Layer, rect: Rect) {
  const m = layer.mask!;
  ctx.save();
  ctx.translate(-rect.x, -rect.y);
  if (layer.preview) { const p = layer.preview; ctx.transform(p.a, p.b, p.c, p.d, p.e, p.f); }
  ctx.drawImage(m.canvas, m.x, m.y);
  ctx.restore();
}

/** Layer pixels with its mask applied, sized to rect. */
function content(layer: Layer, rect: Rect) {
  const c = createCanvas(rect.w, rect.h);
  const ctx = ctx2d(c);
  drawPixels(ctx, layer, rect);
  if (layer.mask && layer.maskOn) {
    ctx.globalCompositeOperation = 'destination-out';
    drawMask(ctx, layer, rect);
  }
  return c;
}

/** Adjustment layers re-colour whatever is already in `ctx`, limited by opacity and mask. */
function adjustInPlace(ctx: CanvasRenderingContext2D, layer: Layer, rect: Rect) {
  const amount = layer.opacity * layer.fill;
  if (!layer.adjust || amount <= 0) return;
  const image = ctx.getImageData(0, 0, rect.w, rect.h);
  const out = new Uint8ClampedArray(image.data);
  applyAdjustment(out, layer.adjust);
  let hidden: Uint8ClampedArray | null = null;
  if (layer.mask && layer.maskOn) {
    const m = createCanvas(rect.w, rect.h);
    drawMask(ctx2d(m), layer, rect);
    hidden = ctx2d(m).getImageData(0, 0, rect.w, rect.h).data;
  }
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = hidden ? amount * (1 - hidden[i + 3] / 255) : amount;
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (out[i + c] - d[i + c]) * k;
  }
  ctx.putImageData(image, 0, 0);
}

function paintOnto(ctx: CanvasRenderingContext2D, layer: Layer, source: HTMLCanvasElement) {
  ctx.save();
  ctx.globalAlpha = layer.opacity * layer.fill;
  ctx.globalCompositeOperation = layer.blend;
  ctx.drawImage(source, 0, 0);
  ctx.restore();
}

/** A clipped layer shows only inside its base layer and never changes the base's transparency. */
function paintClipped(group: HTMLCanvasElement, base: HTMLCanvasElement, layer: Layer, rect: Rect) {
  const src = content(layer, rect);
  const s = ctx2d(src);
  s.globalCompositeOperation = 'destination-in';
  s.drawImage(base, 0, 0);
  const g = ctx2d(group);
  if (layer.blend === 'source-over') {
    g.save();
    g.globalAlpha = layer.opacity * layer.fill;
    g.globalCompositeOperation = 'source-atop';
    g.drawImage(src, 0, 0);
    g.restore();
  } else {
    const blended = createCanvas(rect.w, rect.h);
    ctx2d(blended).drawImage(group, 0, 0);
    paintOnto(ctx2d(blended), layer, src);
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.drawImage(blended, 0, 0);
    g.restore();
  }
}

/** Composite the layer stack for one rectangle of the document onto `ctx` (rect-sized, cleared). */
export function compose(layers: Layer[], rect: Rect, ctx: CanvasRenderingContext2D) {
  ctx.clearRect(0, 0, rect.w, rect.h);
  for (let i = 0; i < layers.length;) {
    const base = layers[i++];
    const clipped: Layer[] = [];
    if (base.type !== 'adjustment') while (i < layers.length && layers[i].clip) clipped.push(layers[i++]);
    if (!base.visible) continue;
    if (base.type === 'adjustment') { adjustInPlace(ctx, base, rect); continue; }
    const members = clipped.filter((l) => l.visible);
    if (!members.length) {
      if (!base.mask || !base.maskOn) {
        ctx.save();
        ctx.globalAlpha = base.opacity * base.fill;
        ctx.globalCompositeOperation = base.blend;
        drawPixels(ctx, base, rect);
        ctx.restore();
      } else paintOnto(ctx, base, content(base, rect));
      continue;
    }
    const shape = content(base, rect);
    const group = content(base, rect);
    for (const layer of members) {
      if (layer.type === 'adjustment') adjustInPlace(ctx2d(group), layer, rect);
      else paintClipped(group, shape, layer, rect);
    }
    paintOnto(ctx, base, group);
  }
}

export function flatten(doc: Doc, background?: string) {
  const out = createCanvas(doc.width, doc.height);
  compose(doc.layers, { x: 0, y: 0, w: doc.width, h: doc.height }, ctx2d(out));
  if (background) {
    const ctx = ctx2d(out);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, doc.width, doc.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  return out;
}
