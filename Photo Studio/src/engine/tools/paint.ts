import { engine } from '../Engine';
import { copyCanvas, createCanvas, ctx2d, intersect, roundOut, union } from '../canvas';
import { activeLayer, docPixels, paintableCanvas, updateLayer } from '../layers';
import { useEditor } from '../../store/editorStore';
import { hexToRgb } from '../color';
import type { Layer, Rect } from '../types';

export interface Point { x: number; y: number }

/** Why pixels of this layer cannot be edited right now, or null. */
export function blocked(layer: Layer, editingMask: boolean) {
  if (!layer.visible) return 'The layer is hidden.';
  if (layer.locked) return 'The layer is locked.';
  if (!editingMask && layer.type === 'text') return 'Rasterize the text layer first (Layer > Rasterize).';
  return null;
}

function brushTip(size: number, hardness: number, color: string) {
  const d = Math.ceil(size) + 2, c = d / 2, r = Math.max(0.5, size / 2);
  const tip = createCanvas(d, d);
  const ctx = ctx2d(tip);
  const { r: cr, g: cg, b: cb } = hexToRgb(color)!;
  const h = hardness / 100;
  if (h >= 0.99) ctx.fillStyle = color;
  else {
    const g = ctx.createRadialGradient(c, c, 0, c, c, r);
    g.addColorStop(0, `rgba(${cr},${cg},${cb},1)`);
    g.addColorStop(h, `rgba(${cr},${cg},${cb},1)`);
    g.addColorStop(h + (1 - h) * 0.5, `rgba(${cr},${cg},${cb},.45)`);
    g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = g;
  }
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  return tip;
}

let cloneSource: Point | null = null;
let cloneOffset: Point | null = null;

export function setCloneSource(p: Point) {
  cloneSource = { x: p.x, y: p.y };
  cloneOffset = null;
  engine.cloneMarker = cloneSource;
  engine.invalidate();
}

export function resetClone() { cloneSource = cloneOffset = engine.cloneMarker = null; }

/**
 * A brush, eraser or clone stroke. Dabs accumulate (with flow) in a buffer which is then laid over an
 * untouched copy of the layer (with opacity), so overlapping dabs never exceed the chosen opacity.
 */
export function beginStroke(tool: 'brush' | 'eraser' | 'clone', start: Point) {
  const state = useEditor.getState();
  const doc = state.doc!;
  const layer = activeLayer(doc);
  const onMask = !!layer.mask && (state.editMask || layer.type === 'adjustment');
  const why = blocked(layer, onMask) ?? (layer.type === 'adjustment' && !onMask ? 'This adjustment layer has no mask to paint on.' : null)
    ?? (tool === 'clone' && onMask ? 'The clone stamp works on pixels, not masks.' : null)
    ?? (tool === 'clone' && !cloneSource ? 'Alt+click first to set the clone source.' : null);
  if (why) { state.notify(why); return null; }

  const { size, hardness, opacity, flow, aligned, sampleAll } = state.opts;
  const color = tool === 'brush' ? state.fg : state.bg;
  const target = onMask ? paintableCanvas(doc, layer.mask!.canvas, layer.mask!.x, layer.mask!.y) : paintableCanvas(doc, layer.canvas, layer.x, layer.y);
  const base = copyCanvas(target.canvas);
  const buffer = createCanvas(doc.width, doc.height);
  const tip = brushTip(size, hardness, tool === 'brush' && !onMask ? state.fg : '#000000');
  const selection = doc.selection;

  // Gray level of the painted colour decides how strongly a mask hides.
  const { r, g, b } = hexToRgb(color)!;
  const gray = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  let source: HTMLCanvasElement | null = null;
  if (tool === 'clone') {
    if (!aligned || !cloneOffset) cloneOffset = { x: cloneSource!.x - start.x, y: cloneSource!.y - start.y };
    source = sampleAll ? copyCanvas(engine.composite()) : docPixels(doc, layer);
  }
  const offset = cloneOffset;
  const stamp = source && createCanvas(tip.width, tip.height);

  state.preview(updateLayer(doc, layer.id, onMask ? { mask: { canvas: target.canvas, x: target.x, y: target.y } } : { canvas: target.canvas, x: target.x, y: target.y }));

  let dirty: Rect | null = null;
  const dab = (p: Point) => {
    const ctx = ctx2d(buffer);
    const half = tip.width / 2;
    ctx.globalAlpha = flow / 100;
    if (stamp && source) {
      const s = ctx2d(stamp);
      s.globalCompositeOperation = 'source-over';
      s.clearRect(0, 0, stamp.width, stamp.height);
      s.drawImage(source, half - p.x - offset!.x, half - p.y - offset!.y);
      s.globalCompositeOperation = 'destination-in';
      s.drawImage(tip, 0, 0);
      ctx.drawImage(stamp, p.x - half, p.y - half);
      engine.cloneMarker = { x: p.x + offset!.x, y: p.y + offset!.y };
    } else ctx.drawImage(tip, p.x - half, p.y - half);
    const r2 = roundOut({ x: p.x - half, y: p.y - half, w: tip.width, h: tip.height });
    dirty = dirty ? union(dirty, r2) : r2;
  };

  /** Re-blend only the rectangle touched since the last flush. */
  const flush = () => {
    const area = dirty && intersect(dirty, { x: 0, y: 0, w: doc.width, h: doc.height });
    dirty = null;
    if (!area) return;
    const part = createCanvas(area.w, area.h);
    const p = ctx2d(part);
    p.drawImage(buffer, -area.x, -area.y);
    if (selection) {
      p.globalCompositeOperation = 'destination-in';
      p.drawImage(selection.mask, -area.x, -area.y);
    }
    const t = ctx2d(target.canvas);
    const lx = area.x - target.x, ly = area.y - target.y;
    t.clearRect(lx, ly, area.w, area.h);
    t.drawImage(base, lx, ly, area.w, area.h, lx, ly, area.w, area.h);
    t.save();
    t.globalAlpha = opacity / 100;
    if (onMask) {
      t.globalCompositeOperation = 'destination-out';
      t.drawImage(part, lx, ly);
      t.globalCompositeOperation = 'lighter';
      t.globalAlpha = (opacity / 100) * (1 - gray);
      t.drawImage(part, lx, ly);
    } else {
      t.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      t.drawImage(part, lx, ly);
    }
    t.restore();
    engine.markDirty(area);
  };

  // Quadratic smoothing through midpoints, with evenly spaced dabs along the curve.
  const spacing = Math.max(1, size * 0.1);
  let last = start, mid = start, travelled = 0;
  const curve = (from: Point, control: Point, to: Point) => {
    const length = Math.hypot(control.x - from.x, control.y - from.y) + Math.hypot(to.x - control.x, to.y - control.y);
    const steps = Math.max(1, Math.ceil(length));
    let prev = from;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const next = { x: u * u * from.x + 2 * u * t * control.x + t * t * to.x, y: u * u * from.y + 2 * u * t * control.y + t * t * to.y };
      const seg = Math.hypot(next.x - prev.x, next.y - prev.y);
      let along = spacing - travelled;
      for (; along <= seg; along += spacing) {
        const k = along / seg;
        dab({ x: prev.x + (next.x - prev.x) * k, y: prev.y + (next.y - prev.y) * k });
      }
      travelled = (travelled + seg) % spacing;
      prev = next;
    }
  };

  dab(start);
  flush();

  return {
    move(p: Point) {
      const m = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
      curve(mid, last, m);
      last = p;
      mid = m;
      flush();
    },
    end() {
      curve(mid, last, last);
      flush();
      useEditor.getState().commit(tool === 'brush' ? (onMask ? 'Paint Mask' : 'Brush') : tool === 'eraser' ? 'Eraser' : 'Clone Stamp');
    },
  };
}
