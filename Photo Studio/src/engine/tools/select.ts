import { engine, type Session } from '../Engine';
import { combine, floodCanvas, shapeMask, type SelectMode } from '../selection';
import { activeLayer, docPixels } from '../layers';
import { useEditor } from '../../store/editorStore';
import type { Point } from './paint';
import type { Selection } from '../types';

export function setSelection(label: string, selection: Selection | null) {
  const state = useEditor.getState();
  if (!state.doc || (!selection && !state.doc.selection)) return;
  state.commit(label, { ...state.doc, selection });
}

const modeFrom = (shift: boolean, alt: boolean): SelectMode => (shift && alt ? 'intersect' : shift ? 'add' : alt ? 'subtract' : useEditor.getState().opts.selMode);

const toScreen = (p: Point) => ({ x: engine.view.x + p.x * engine.view.scale, y: engine.view.y + p.y * engine.view.scale });

function strokeGuide(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.lineWidth = 1;
  for (const [color, dash] of [['#000', []], ['#fff', [4, 4]]] as const) {
    ctx.strokeStyle = color;
    ctx.setLineDash([...dash]);
    ctx.beginPath();
    draw();
    ctx.stroke();
  }
}

export function beginMarquee(start: Point, shift: boolean, alt: boolean) {
  const mode = modeFrom(shift, alt);
  let box: { x: number; y: number; w: number; h: number } | null = null;
  return {
    move(p: Point, shiftNow: boolean) {
      let w = p.x - start.x, h = p.y - start.y;
      // Shift held after starting constrains to a square/circle (at start it means "add").
      if (shiftNow && !shift) { const s = Math.max(Math.abs(w), Math.abs(h)); w = s * (w < 0 ? -1 : 1); h = s * (h < 0 ? -1 : 1); }
      box = { x: Math.round(Math.min(start.x, start.x + w)), y: Math.round(Math.min(start.y, start.y + h)), w: Math.round(Math.abs(w)), h: Math.round(Math.abs(h)) };
      const ellipse = useEditor.getState().opts.marquee === 'ellipse';
      engine.dragOverlay = (ctx) => {
        const a = toScreen(box!), s = engine.view.scale;
        strokeGuide(ctx, () => ellipse
          ? ctx.ellipse(a.x + (box!.w * s) / 2, a.y + (box!.h * s) / 2, (box!.w * s) / 2, (box!.h * s) / 2, 0, 0, Math.PI * 2)
          : ctx.rect(a.x, a.y, box!.w * s, box!.h * s));
      };
      engine.invalidate();
    },
    end() {
      engine.dragOverlay = null;
      const { doc, opts } = useEditor.getState();
      if (!box || box.w < 1 || box.h < 1) {
        if (mode === 'new') setSelection('Deselect', null);
        return engine.invalidate();
      }
      const b = box;
      const shape = shapeMask(doc!.width, doc!.height, (ctx) =>
        opts.marquee === 'ellipse' ? ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2) : ctx.rect(b.x, b.y, b.w, b.h));
      setSelection('Marquee', combine(doc!.selection, shape, mode, opts.feather));
    },
  };
}

function selectPolygon(points: Point[], mode: SelectMode, label: string) {
  const { doc, opts } = useEditor.getState();
  if (points.length < 3) return mode === 'new' ? setSelection('Deselect', null) : undefined;
  const shape = shapeMask(doc!.width, doc!.height, (ctx) => {
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  });
  setSelection(label, combine(doc!.selection, shape, mode, opts.feather));
}

function pathGuide(ctx: CanvasRenderingContext2D, points: Point[]) {
  strokeGuide(ctx, () => points.forEach((p, i) => { const s = toScreen(p); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }));
}

export function beginLasso(start: Point, shift: boolean, alt: boolean) {
  const mode = modeFrom(shift, alt);
  const points = [start];
  engine.dragOverlay = (ctx) => pathGuide(ctx, points);
  return {
    move(p: Point) { points.push(p); engine.invalidate(); },
    end() { engine.dragOverlay = null; selectPolygon(points, mode, 'Lasso'); engine.invalidate(); },
  };
}

/** Polygonal lasso: click for each corner; double-click, Enter or click the first point to close. */
export class PolygonSession implements Session {
  points: Point[];
  private hover: Point;
  constructor(start: Point, private mode: SelectMode) { this.points = [start]; this.hover = start; }

  static click(p: Point, shift: boolean, alt: boolean, double: boolean) {
    const s = engine.session;
    if (!(s instanceof PolygonSession)) {
      engine.endSession(true);
      engine.session = new PolygonSession(p, modeFrom(shift, alt));
    } else {
      const first = toScreen(s.points[0]), now = toScreen(p);
      if (double || (s.points.length > 2 && Math.hypot(first.x - now.x, first.y - now.y) < 8)) return engine.endSession(true);
      s.points.push(p);
    }
    engine.invalidate();
  }

  move(p: Point) { this.hover = p; engine.invalidate(); }
  pop() { if (this.points.length > 1) this.points.pop(); else engine.endSession(false); engine.invalidate(); }
  overlay(ctx: CanvasRenderingContext2D) { pathGuide(ctx, [...this.points, this.hover]); }
  commit() { selectPolygon(this.points, this.mode, 'Polygonal Lasso'); }
  cancel() {}
}

export function wand(p: Point, shift: boolean, alt: boolean) {
  const { doc, opts } = useEditor.getState();
  const x = Math.floor(p.x), y = Math.floor(p.y);
  const mode = modeFrom(shift, alt);
  if (!doc || x < 0 || y < 0 || x >= doc.width || y >= doc.height) return mode === 'new' ? setSelection('Deselect', null) : undefined;
  const source = opts.sampleAll ? engine.composite() : docPixels(doc, activeLayer(doc));
  setSelection('Magic Wand', combine(doc.selection, floodCanvas(source, x, y, opts.tolerance, opts.contiguous), mode, opts.feather));
}
