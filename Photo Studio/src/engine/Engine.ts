import { Viewport } from './viewport';
import { compose } from './compose';
import { createCanvas, ctx2d, intersect, roundOut, union } from './canvas';
import { drawScene } from './renderer';
import { useEditor } from '../store/editorStore';
import type { Doc, Rect } from './types';

/** A modal edit in progress (transform, crop, text, filter preview, polygon lasso). */
export interface Session {
  commit(): void;
  cancel(): void;
  /** Applied only by Enter, Apply or double-click; anything else discards it. */
  explicitOnly?: boolean;
  /** True while nothing has been changed yet. */
  pristine?(): boolean;
  /** Extra drawing in screen coordinates. */
  overlay?(ctx: CanvasRenderingContext2D): void;
}

/** Owns the composite cache and render loop, outside React, so pointer movement never re-renders the UI. */
class Engine {
  readonly view = new Viewport();
  session: Session | null = null;
  /** Temporary overlay for the active drag (shape outline, gradient line, lasso path). */
  dragOverlay: ((ctx: CanvasRenderingContext2D) => void) | null = null;
  /** Pointer position in screen coordinates, for the brush outline. */
  pointer: { x: number; y: number } | null = null;
  cloneMarker: { x: number; y: number } | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private cache: HTMLCanvasElement | null = null;
  private dirty: Rect | null = null;
  private frame = 0;
  private fitted: string | null = null;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(canvas);
    const unsubscribe = useEditor.subscribe((s, prev) => {
      if (s.doc !== prev.doc || s.rev !== prev.rev) this.markDirty();
      else this.invalidate();
    });
    const ants = window.setInterval(() => { if (useEditor.getState().doc?.selection) this.invalidate(); }, 80);
    this.markDirty();
    this.resize();
    return () => {
      observer.disconnect();
      unsubscribe();
      clearInterval(ants);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.canvas = null;
    };
  }

  get doc(): Doc | null { return useEditor.getState().doc; }

  get size() { return { w: this.canvas?.clientWidth ?? 0, h: this.canvas?.clientHeight ?? 0 }; }

  markDirty(rect?: Rect) {
    const d = this.doc;
    if (!d) return;
    const all = { x: 0, y: 0, w: d.width, h: d.height };
    const next = rect ? intersect(roundOut(rect), all) : all;
    if (next) this.dirty = this.dirty ? union(this.dirty, next) : next;
    this.invalidate();
  }

  /** The up-to-date flattened document. Do not draw on the result. */
  composite(): HTMLCanvasElement {
    const d = this.doc!;
    if (!this.cache || this.cache.width !== d.width || this.cache.height !== d.height) {
      this.cache = createCanvas(d.width, d.height);
      this.dirty = { x: 0, y: 0, w: d.width, h: d.height };
    }
    const r = this.dirty && intersect(this.dirty, { x: 0, y: 0, w: d.width, h: d.height });
    if (r) {
      const part = createCanvas(r.w, r.h);
      compose(d.layers, r, ctx2d(part));
      const ctx = ctx2d(this.cache);
      ctx.clearRect(r.x, r.y, r.w, r.h);
      ctx.drawImage(part, r.x, r.y);
    }
    this.dirty = null;
    return this.cache;
  }

  sample(docX: number, docY: number): string | null {
    const d = this.doc;
    const x = Math.floor(docX), y = Math.floor(docY);
    if (!d || x < 0 || y < 0 || x >= d.width || y >= d.height) return null;
    const one = createCanvas(1, 1);
    ctx2d(one).drawImage(this.composite(), x, y, 1, 1, 0, 0, 1, 1);
    const [r, g, b, a] = ctx2d(one).getImageData(0, 0, 1, 1).data;
    return a === 0 ? null : '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /** The user explicitly applied the current edit. */
  applySession() { this.endSession(true, true); }

  endSession(commit: boolean, explicit = false) {
    const s = this.session;
    if (!s) return;
    this.session = null;
    if (commit && (explicit || !s.explicitOnly)) s.commit(); else s.cancel();
    this.invalidate();
  }

  fit() {
    const d = this.doc;
    const { w, h } = this.size;
    if (!w || !h || !d) return;
    this.view.fit(w, h, d.width, d.height);
    this.fitted = `${d.width}x${d.height}`;
    this.changed();
  }

  /** Re-fit only when the document dimensions changed (new file, crop, resize, undo of those). */
  fitIfResized() {
    const d = this.doc;
    if (d && this.fitted !== `${d.width}x${d.height}`) this.fit();
  }

  zoomTo(scale: number, sx = this.size.w / 2, sy = this.size.h / 2) {
    this.view.zoomAt(sx, sy, scale);
    this.changed();
  }

  zoomBy(factor: number, sx?: number, sy?: number) { this.zoomTo(this.view.scale * factor, sx, sy); }

  pan(dx: number, dy: number) {
    this.view.pan(dx, dy);
    this.invalidate();
  }

  invalidate() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const ctx = this.canvas?.getContext('2d');
      if (ctx) drawScene(ctx, this);
    });
  }

  private changed() {
    useEditor.getState().setZoom(this.view.scale);
  }

  private resize() {
    if (!this.canvas) return;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
    this.fitIfResized();
    this.invalidate();
  }
}

export const engine = new Engine();
