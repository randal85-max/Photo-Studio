import { createCanvas, ctx2d } from '../canvas';
import { insertLayer, makeLayer, nextName } from '../layers';
import { useEditor, type Options } from '../../store/editorStore';
import type { Point } from './paint';

export function polygonPoints(c: Point, to: Point, sides: number): Point[] {
  const r = Math.hypot(to.x - c.x, to.y - c.y), start = Math.atan2(to.y - c.y, to.x - c.x);
  return Array.from({ length: sides }, (_, i) => ({ x: c.x + r * Math.cos(start + (i * 2 * Math.PI) / sides), y: c.y + r * Math.sin(start + (i * 2 * Math.PI) / sides) }));
}

/** Shift constrains (square, circle, 45°); Alt draws from the centre. */
export function constrain(a: Point, b: Point, shape: Options['shape'], shift: boolean, alt: boolean): [Point, Point] {
  let end = b;
  if (shift && shape === 'line') {
    const len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
    end = { x: a.x + len * Math.cos(ang), y: a.y + len * Math.sin(ang) };
  } else if (shift && shape !== 'polygon') {
    const s = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    end = { x: a.x + s * (b.x < a.x ? -1 : 1), y: a.y + s * (b.y < a.y ? -1 : 1) };
  }
  const start = alt && shape !== 'polygon' ? { x: 2 * a.x - end.x, y: 2 * a.y - end.y } : a;
  return [start, end];
}

export function beginShape(start: Point) {
  const base = useEditor.getState().doc!;
  const id = makeLayer({ name: '' }).id;
  let made = false;
  return {
    move(p: Point, shift: boolean, alt: boolean) {
      const state = useEditor.getState();
      const o = state.opts;
      const [a, b] = constrain(start, p, o.shape, shift, alt);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1) return;
      const points = o.shape === 'polygon' ? polygonPoints(a, b, o.sides) : [a, b];
      const pad = Math.ceil(o.strokeWidth) + 2;
      const xs = points.map((q) => q.x), ys = points.map((q) => q.y);
      const x = Math.floor(Math.min(...xs)) - pad, y = Math.floor(Math.min(...ys)) - pad;
      const w = Math.min(8192, Math.ceil(Math.max(...xs)) - x + pad), h = Math.min(8192, Math.ceil(Math.max(...ys)) - y + pad);
      const canvas = createCanvas(w, h);
      const ctx = ctx2d(canvas);
      ctx.translate(-x, -y);
      ctx.fillStyle = state.fg;
      ctx.strokeStyle = o.shapeFill && o.shape !== 'line' ? state.bg : state.fg;
      ctx.lineWidth = o.strokeWidth;
      ctx.beginPath();
      if (o.shape === 'rect') ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      else if (o.shape === 'ellipse') ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
      else if (o.shape === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineCap = 'round'; }
      else { points.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); }
      if (o.shape === 'line') ctx.stroke();
      else {
        if (o.shapeFill || !o.shapeStroke) ctx.fill();
        if (o.shapeStroke) ctx.stroke();
      }
      const name = nextName(base, o.shape === 'rect' ? 'Rectangle' : o.shape === 'ellipse' ? 'Ellipse' : o.shape === 'line' ? 'Line' : 'Polygon');
      state.preview(insertLayer(base, makeLayer({ id, name, canvas, x, y })));
      made = true;
    },
    end() {
      if (made) useEditor.getState().commit('Draw Shape');
    },
  };
}
