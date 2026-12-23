import { engine, type Session } from '../Engine';
import { alphaBounds, createCanvas, ctx2d, roundOut } from '../canvas';
import { activeLayer, layerRect, paintableCanvas, transformLayer, updateLayer } from '../layers';
import { fromMask } from '../selection';
import { drawPixels } from '../compose';
import { useEditor } from '../../store/editorStore';
import type { Point } from './paint';
import { moveLayer } from '../layers';
import type { Layer, Rect } from '../types';

/** Document rectangle of the layer's visible pixels. */
function contentRect(l: Layer): Rect | null {
  const full = layerRect(l);
  if (!full) return null;
  const area = roundOut(full);
  const c = createCanvas(area.w, area.h);
  drawPixels(ctx2d(c), l, area);
  const b = alphaBounds(c);
  return b && { x: b.x + area.x, y: b.y + area.y, w: b.w, h: b.h };
}

export class TransformSession implements Session {
  private cx: number;
  private cy: number;
  private sx = 1;
  private sy = 1;
  private rot = 0;
  private drag: { kind: 'move' | 'rotate' | 'scale'; hx: number; hy: number; start: Point; cx: number; cy: number; sx: number; sy: number; rot: number } | null = null;

  private constructor(private layerId: string, private box: Rect, private label: string) {
    this.cx = box.x + box.w / 2;
    this.cy = box.y + box.h / 2;
  }

  static start(label = 'Free Transform') {
    engine.endSession(true);
    const { doc, notify } = useEditor.getState();
    if (!doc) return;
    const layer = activeLayer(doc);
    if (layer.locked || !layer.visible) return notify(layer.locked ? 'The layer is locked.' : 'The layer is hidden.');
    const box = layer.type === 'adjustment' ? null : contentRect(layer);
    if (!box) return notify('This layer has no pixels to transform.');
    engine.session = new TransformSession(layer.id, box, label);
    engine.invalidate();
  }

  private matrix() {
    return new DOMMatrix().translate(this.cx, this.cy).rotate((this.rot * 180) / Math.PI).scale(this.sx, this.sy)
      .translate(-(this.box.x + this.box.w / 2), -(this.box.y + this.box.h / 2));
  }

  private apply() {
    const state = useEditor.getState();
    state.preview(updateLayer(state.doc!, this.layerId, { preview: this.matrix() }));
  }

  /** Handle position in screen space; hx/hy are -1, 0 or 1. */
  private handle(hx: number, hy: number) {
    const p = this.matrix().transformPoint({ x: this.box.x + this.box.w * (hx + 1) / 2, y: this.box.y + this.box.h * (hy + 1) / 2 });
    const v = engine.view;
    return { x: v.x + p.x * v.scale, y: v.y + p.y * v.scale };
  }

  private static HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

  pristine() { return this.matrix().isIdentity; }

  overlay(ctx: CanvasRenderingContext2D) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => this.handle(x, y));
    ctx.strokeStyle = '#2d8ceb';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const [x, y] of TransformSession.HANDLES) {
      const p = this.handle(x, y);
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
      ctx.strokeRect(p.x - 4, p.y - 4, 8, 8);
    }
  }

  down(screen: Point, doc: Point) {
    const hit = TransformSession.HANDLES.find(([x, y]) => { const p = this.handle(x, y); return Math.hypot(p.x - screen.x, p.y - screen.y) <= 8; });
    const local = this.matrix().inverse().transformPoint(doc);
    const inside = local.x >= this.box.x && local.y >= this.box.y && local.x <= this.box.x + this.box.w && local.y <= this.box.y + this.box.h;
    this.drag = { kind: hit ? 'scale' : inside ? 'move' : 'rotate', hx: hit?.[0] ?? 0, hy: hit?.[1] ?? 0, start: doc, cx: this.cx, cy: this.cy, sx: this.sx, sy: this.sy, rot: this.rot };
  }

  move(doc: Point, shift: boolean) {
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'move') {
      this.cx = d.cx + Math.round(doc.x - d.start.x);
      this.cy = d.cy + Math.round(doc.y - d.start.y);
    } else if (d.kind === 'rotate') {
      let rot = d.rot + Math.atan2(doc.y - d.cy, doc.x - d.cx) - Math.atan2(d.start.y - d.cy, d.start.x - d.cx);
      if (shift) rot = Math.round(rot / (Math.PI / 12)) * (Math.PI / 12);
      this.rot = rot;
    } else {
      // Scale about the opposite handle, measured in the box's own (rotated) axes.
      const cos = Math.cos(d.rot), sin = Math.sin(d.rot);
      const hw = (this.box.w / 2) * d.sx, hh = (this.box.h / 2) * d.sy;
      const anchor = { x: d.cx + cos * (-d.hx * hw) - sin * (-d.hy * hh), y: d.cy + sin * (-d.hx * hw) + cos * (-d.hy * hh) };
      const dx = doc.x - anchor.x, dy = doc.y - anchor.y;
      const along = { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
      const limit = (v: number, size: number) => Math.min(8192 / size, Math.max(1 / size, v));
      let sx = d.hx ? limit(along.x / (d.hx * this.box.w), this.box.w) : d.sx;
      let sy = d.hy ? limit(along.y / (d.hy * this.box.h), this.box.h) : d.sy;
      if (d.hx && d.hy && !shift) {
        const k = Math.max(sx / d.sx, sy / d.sy);
        sx = d.sx * k; sy = d.sy * k;
      }
      this.sx = sx; this.sy = sy;
      const ox = (d.hx * this.box.w * sx) / 2, oy = (d.hy * this.box.h * sy) / 2;
      this.cx = anchor.x + cos * ox - sin * oy;
      this.cy = anchor.y + sin * ox + cos * oy;
    }
    this.apply();
  }

  up() { this.drag = null; }

  commit() {
    const state = useEditor.getState();
    const m = this.matrix();
    if (m.isIdentity) return state.revert();
    const layer = state.doc!.layers.find((l) => l.id === this.layerId)!;
    state.commit(this.label, updateLayer(state.doc!, this.layerId, transformLayer(layer, m)));
  }

  cancel() { useEditor.getState().revert(); }
}

/** Move tool drag: the whole layer, or just the selected pixels when there is a selection. */
export function beginMove(start: Point) {
  const state = useEditor.getState();
  let doc = state.doc!;
  if (state.opts.autoSelect) {
    const x = Math.floor(start.x), y = Math.floor(start.y);
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const l = doc.layers[i];
      if (!l.visible || l.type === 'adjustment') continue;
      const one = createCanvas(1, 1);
      drawPixels(ctx2d(one), l, { x, y, w: 1, h: 1 });
      if (ctx2d(one).getImageData(0, 0, 1, 1).data[3] > 16) { state.setActive(l.id); doc = useEditor.getState().doc!; break; }
    }
  }
  const layer = activeLayer(doc);
  if (layer.locked || !layer.visible) { state.notify(layer.locked ? 'The layer is locked.' : 'The layer is hidden.'); return null; }

  const selection = layer.type === 'raster' && doc.selection ? doc.selection : null;
  let floating: ((dx: number, dy: number) => void) | null = null;
  if (selection) {
    const target = paintableCanvas(doc, layer.canvas, layer.x, layer.y);
    const piece = createCanvas(target.canvas.width, target.canvas.height);
    const p = ctx2d(piece);
    p.drawImage(target.canvas, 0, 0);
    p.globalCompositeOperation = 'destination-in';
    p.drawImage(selection.mask, -target.x, -target.y);
    const rest = createCanvas(piece.width, piece.height);
    const r = ctx2d(rest);
    r.drawImage(target.canvas, 0, 0);
    r.globalCompositeOperation = 'destination-out';
    r.drawImage(selection.mask, -target.x, -target.y);
    floating = (dx, dy) => {
      const canvas = createCanvas(piece.width + Math.abs(dx), piece.height + Math.abs(dy));
      const c = ctx2d(canvas);
      const ox = Math.max(0, -dx), oy = Math.max(0, -dy);
      c.drawImage(rest, ox, oy);
      c.globalCompositeOperation = 'lighter';
      c.drawImage(piece, ox + dx, oy + dy);
      const mask = createCanvas(doc.width, doc.height);
      ctx2d(mask).drawImage(selection.mask, dx, dy);
      useEditor.getState().preview({ ...updateLayer(doc, layer.id, { canvas, x: target.x - ox, y: target.y - oy }), selection: fromMask(mask) });
    };
  }

  let moved = false;
  return {
    move(p: Point, shift: boolean) {
      let dx = Math.round(p.x - start.x), dy = Math.round(p.y - start.y);
      if (shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (!moved && !dx && !dy) return;
      moved = true;
      if (floating) floating(dx, dy);
      else useEditor.getState().preview(updateLayer(doc, layer.id, moveLayer(layer, dx, dy)));
    },
    end() {
      if (moved) useEditor.getState().commit(selection ? 'Move Selection' : 'Move Layer');
    },
  };
}
