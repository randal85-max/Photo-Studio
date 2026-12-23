import { engine, type Session } from '../Engine';
import { reshapeCanvas } from '../layers';
import { useEditor } from '../../store/editorStore';
import type { Point } from './paint';
import type { Rect } from '../types';

export const CROP_RATIOS: Record<string, number> = { free: 0, original: -1, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16 };

export class CropSession implements Session {
  rect: Rect;
  readonly explicitOnly = true;
  private touched = false;
  private drag: { hx: number; hy: number; kind: 'move' | 'size'; start: Point; rect: Rect; anchor: Point } | null = null;

  constructor() {
    const d = useEditor.getState().doc!;
    this.rect = d.selection ? { ...d.selection.bounds } : { x: 0, y: 0, w: d.width, h: d.height };
    this.applyRatio();
  }

  static start() {
    if (engine.session instanceof CropSession) return engine.session;
    engine.endSession(true);
    const s = new CropSession();
    engine.session = s;
    engine.invalidate();
    return s;
  }

  private ratio() {
    const s = useEditor.getState();
    const r = CROP_RATIOS[s.opts.cropRatio] ?? 0;
    return r < 0 ? s.doc!.width / s.doc!.height : r;
  }

  applyRatio() {
    const d = useEditor.getState().doc!, ratio = this.ratio();
    if (!ratio) return;
    let w = d.width, h = w / ratio;
    if (h > d.height) { h = d.height; w = h * ratio; }
    this.rect = { x: Math.round((d.width - w) / 2), y: Math.round((d.height - h) / 2), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
    engine.invalidate();
  }

  private screen(x: number, y: number) {
    const v = engine.view;
    return { x: v.x + x * v.scale, y: v.y + y * v.scale };
  }

  overlay(ctx: CanvasRenderingContext2D) {
    const d = useEditor.getState().doc!, r = this.rect;
    const a = this.screen(r.x, r.y), b = this.screen(r.x + r.w, r.y + r.h);
    const o = this.screen(0, 0), e = this.screen(d.width, d.height);
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath();
    ctx.rect(o.x, o.y, e.x - o.x, e.y - o.y);
    ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const k of [1 / 3, 2 / 3]) {
      ctx.moveTo(a.x + (b.x - a.x) * k, a.y); ctx.lineTo(a.x + (b.x - a.x) * k, b.y);
      ctx.moveTo(a.x, a.y + (b.y - a.y) * k); ctx.lineTo(b.x, a.y + (b.y - a.y) * k);
    }
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fillStyle = '#fff';
    for (const hx of [0, 0.5, 1]) for (const hy of [0, 0.5, 1]) {
      if (hx === 0.5 && hy === 0.5) continue;
      ctx.fillRect(a.x + (b.x - a.x) * hx - 4, a.y + (b.y - a.y) * hy - 4, 8, 8);
    }
  }

  pristine() { return !this.touched; }

  down(screen: Point, doc: Point) {
    const r = this.rect;
    for (const hx of [-1, 0, 1]) for (const hy of [-1, 0, 1]) {
      if (!hx && !hy) continue;
      const p = this.screen(r.x + (r.w * (hx + 1)) / 2, r.y + (r.h * (hy + 1)) / 2);
      if (Math.hypot(p.x - screen.x, p.y - screen.y) <= 9) {
        const anchor = { x: hx > 0 ? r.x : r.x + r.w, y: hy > 0 ? r.y : r.y + r.h };
        this.drag = { kind: 'size', hx, hy, start: doc, rect: { ...r }, anchor };
        return;
      }
    }
    const inside = doc.x >= r.x && doc.y >= r.y && doc.x <= r.x + r.w && doc.y <= r.y + r.h;
    const d = useEditor.getState().doc!;
    const full = r.w === d.width && r.h === d.height;
    this.drag = inside && !full
      ? { kind: 'move', hx: 0, hy: 0, start: doc, rect: { ...r }, anchor: doc }
      : { kind: 'size', hx: 1, hy: 1, start: doc, rect: { ...r }, anchor: { x: Math.min(d.width, Math.max(0, doc.x)), y: Math.min(d.height, Math.max(0, doc.y)) } };
  }

  move(doc: Point) {
    const g = this.drag;
    if (!g) return;
    this.touched = true;
    const d = useEditor.getState().doc!;
    const clampX = (x: number) => Math.min(d.width, Math.max(0, x)), clampY = (y: number) => Math.min(d.height, Math.max(0, y));
    if (g.kind === 'move') {
      this.rect = {
        x: Math.round(Math.min(d.width - g.rect.w, Math.max(0, g.rect.x + doc.x - g.start.x))),
        y: Math.round(Math.min(d.height - g.rect.h, Math.max(0, g.rect.y + doc.y - g.start.y))),
        w: g.rect.w, h: g.rect.h,
      };
    } else {
      let x0 = g.rect.x, x1 = g.rect.x + g.rect.w, y0 = g.rect.y, y1 = g.rect.y + g.rect.h;
      if (g.hx) { x0 = g.anchor.x; x1 = clampX(doc.x); }
      if (g.hy) { y0 = g.anchor.y; y1 = clampY(doc.y); }
      const ratio = this.ratio();
      if (ratio) {
        const dirX = x1 >= x0 ? 1 : -1, dirY = y1 >= y0 ? 1 : -1;
        const maxW = dirX > 0 ? d.width - x0 : x0, maxH = dirY > 0 ? d.height - y0 : y0;
        let w = g.hx ? Math.abs(x1 - x0) : Math.abs(y1 - y0) * ratio;
        w = Math.min(w, maxW, maxH * ratio);
        x1 = x0 + dirX * w;
        y1 = y0 + (dirY * w) / ratio;
      }
      const x = Math.round(Math.min(x0, x1)), y = Math.round(Math.min(y0, y1));
      const w = Math.round(Math.max(x0, x1)) - x, h = Math.round(Math.max(y0, y1)) - y;
      if (w >= 1 && h >= 1) this.rect = { x, y, w, h };
    }
    engine.invalidate();
  }

  up() { this.drag = null; }

  commit() {
    const state = useEditor.getState();
    const d = state.doc!, r = this.rect;
    if (r.x === 0 && r.y === 0 && r.w === d.width && r.h === d.height) return;
    state.commit('Crop', reshapeCanvas(d, r.x, r.y, r.w, r.h));
  }

  cancel() {}
}
