import { engine } from '../Engine';
import { createCanvas, ctx2d } from '../canvas';
import { activeLayer, docPixels, paintableCanvas, updateLayer } from '../layers';
import { floodCanvas } from '../selection';
import { useEditor } from '../../store/editorStore';
import { blocked, type Point } from './paint';
import { hexToRgb } from '../color';

/** Draw doc-space paint onto the active layer (or its mask), limited by the selection. */
export function applyToLayer(label: string, paint: HTMLCanvasElement, opacity = 1, mode: 'paint' | 'erase' = 'paint') {
  const state = useEditor.getState();
  const doc = state.doc!;
  const layer = activeLayer(doc);
  const onMask = !!layer.mask && (state.editMask || layer.type === 'adjustment');
  const why = blocked(layer, onMask) ?? (layer.type === 'adjustment' && !onMask ? 'Select a pixel layer first.' : null);
  if (why) return state.notify(why);

  const part = createCanvas(doc.width, doc.height);
  const p = ctx2d(part);
  p.drawImage(paint, 0, 0);
  if (doc.selection) {
    p.globalCompositeOperation = 'destination-in';
    p.drawImage(doc.selection.mask, 0, 0);
  }
  const src = onMask ? layer.mask!.canvas : layer.canvas;
  const target = paintableCanvas(doc, src, onMask ? layer.mask!.x : layer.x, onMask ? layer.mask!.y : layer.y);
  const t = ctx2d(target.canvas);
  t.translate(-target.x, -target.y);
  t.globalAlpha = opacity;
  if (onMask) {
    // Mask pixels store "hidden": dark paint adds to it, light paint removes it.
    const image = p.getImageData(0, 0, doc.width, doc.height);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i + 3] * (1 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255);
    const dark = createCanvas(doc.width, doc.height);
    ctx2d(dark).putImageData(image, 0, 0);
    t.globalCompositeOperation = 'destination-out';
    t.drawImage(part, 0, 0);
    if (mode === 'paint') {
      t.globalCompositeOperation = 'lighter';
      t.drawImage(dark, 0, 0);
    }
  } else {
    t.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
    t.drawImage(part, 0, 0);
  }
  const next = { canvas: target.canvas, x: target.x, y: target.y };
  state.commit(label, updateLayer(doc, layer.id, onMask ? { mask: next } : next));
}

export function solid(width: number, height: number, color: string) {
  const c = createCanvas(width, height);
  const ctx = ctx2d(c);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return c;
}

export function bucket(p: Point) {
  const { doc, fg, opts } = useEditor.getState();
  if (!doc) return;
  const x = Math.floor(p.x), y = Math.floor(p.y);
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return;
  const source = opts.sampleAll ? engine.composite() : docPixels(doc, activeLayer(doc));
  const region = floodCanvas(source, x, y, opts.tolerance, opts.contiguous);
  const ctx = ctx2d(region);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, doc.width, doc.height);
  applyToLayer('Paint Bucket', region, opts.opacity / 100);
}

export function gradient(from: Point, to: Point) {
  const { doc, fg, bg, opts } = useEditor.getState();
  if (!doc || Math.hypot(to.x - from.x, to.y - from.y) < 1) return;
  const c = createCanvas(doc.width, doc.height);
  const ctx = ctx2d(c);
  const g = opts.gradient === 'linear'
    ? ctx.createLinearGradient(from.x, from.y, to.x, to.y)
    : ctx.createRadialGradient(from.x, from.y, 0, from.x, from.y, Math.hypot(to.x - from.x, to.y - from.y));
  const { r, g: gg, b } = hexToRgb(fg)!;
  g.addColorStop(0, fg);
  g.addColorStop(1, opts.gradientTo === 'bg' ? bg : `rgba(${r},${gg},${b},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, doc.width, doc.height);
  applyToLayer('Gradient', c, opts.opacity / 100);
}
