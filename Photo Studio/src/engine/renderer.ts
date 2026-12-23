import { createCanvas } from './canvas';
import type { Viewport } from './viewport';
import type { Session } from './Engine';
import type { Doc } from './types';
import { useEditor } from '../store/editorStore';

interface Scene {
  view: Viewport;
  doc: Doc | null;
  size: { w: number; h: number };
  session: Session | null;
  dragOverlay: ((ctx: CanvasRenderingContext2D) => void) | null;
  pointer: { x: number; y: number } | null;
  cloneMarker: { x: number; y: number } | null;
  composite(): HTMLCanvasElement;
  fitIfResized(): void;
}

const RULER = 18;
let checker: CanvasPattern | null = null;

function checkerPattern(ctx: CanvasRenderingContext2D) {
  if (checker) return checker;
  const tile = createCanvas(16, 16);
  const t = tile.getContext('2d')!;
  t.fillStyle = '#ffffff';
  t.fillRect(0, 0, 16, 16);
  t.fillStyle = '#cccccc';
  t.fillRect(0, 0, 8, 8);
  t.fillRect(8, 8, 8, 8);
  return (checker = ctx.createPattern(tile, 'repeat')!);
}

/** A "nice" document-pixel spacing (1/2/5 x 10^n) at least minScreen pixels apart. */
function niceStep(scale: number, minScreen: number) {
  const raw = minScreen / scale;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return Math.max(1, ([1, 2, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow);
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene) {
  scene.fitIfResized();
  const { view, doc, size: { w, h } } = scene;
  const state = useEditor.getState();
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1e1e1e';
  ctx.fillRect(0, 0, w, h);
  if (!doc) return;

  const x0 = Math.max(0, view.x), y0 = Math.max(0, view.y);
  const x1 = Math.min(w, view.x + doc.width * view.scale), y1 = Math.min(h, view.y + doc.height * view.scale);
  if (x1 > x0 && y1 > y0) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
    ctx.fillStyle = checkerPattern(ctx);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    ctx.imageSmoothingEnabled = view.scale < 4;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(scene.composite(), 0, 0);
    ctx.restore();

    if (state.showGrid) {
      const step = niceStep(view.scale, 24);
      ctx.beginPath();
      for (let d = Math.ceil((x0 - view.x) / view.scale / step) * step; view.x + d * view.scale <= x1; d += step) {
        const x = Math.round(view.x + d * view.scale) + 0.5;
        ctx.moveTo(x, y0);
        ctx.lineTo(x, y1);
      }
      for (let d = Math.ceil((y0 - view.y) / view.scale / step) * step; view.y + d * view.scale <= y1; d += step) {
        const y = Math.round(view.y + d * view.scale) + 0.5;
        ctx.moveTo(x0, y);
        ctx.lineTo(x1, y);
      }
      ctx.strokeStyle = 'rgba(45,140,235,.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  if (doc.selection) {
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    ctx.lineWidth = 1 / view.scale;
    ctx.strokeStyle = '#fff';
    ctx.stroke(doc.selection.path);
    ctx.setLineDash([4 / view.scale, 4 / view.scale]);
    ctx.lineDashOffset = -((performance.now() / 80) % 8) / view.scale;
    ctx.strokeStyle = '#000';
    ctx.stroke(doc.selection.path);
    ctx.restore();
  }

  for (const overlay of [scene.session?.overlay?.bind(scene.session), scene.dragOverlay]) {
    if (!overlay) continue;
    ctx.save();
    overlay(ctx);
    ctx.restore();
  }

  const circle = (x: number, y: number, r: number) => {
    for (const [color, width] of [['#000', 2.5], ['#fff', 1]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  };
  if (scene.pointer && ['brush', 'eraser', 'clone'].includes(state.tool)) circle(scene.pointer.x, scene.pointer.y, Math.max(1.5, (state.opts.size / 2) * view.scale));
  if (scene.cloneMarker && state.tool === 'clone') {
    const x = view.x + scene.cloneMarker.x * view.scale, y = view.y + scene.cloneMarker.y * view.scale;
    circle(x, y, 4);
    ctx.beginPath();
    ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y); ctx.moveTo(x, y - 9); ctx.lineTo(x, y + 9);
    ctx.strokeStyle = '#000';
    ctx.stroke();
  }

  if (state.showRulers) drawRulers(ctx, view, w, h);
}

function drawRulers(ctx: CanvasRenderingContext2D, view: Viewport, w: number, h: number) {
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(0, 0, w, RULER);
  ctx.fillRect(0, 0, RULER, h);
  ctx.fillStyle = '#aaa';
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.font = '9px sans-serif';
  const step = niceStep(view.scale, 60);
  for (const horizontal of [true, false]) {
    const offset = horizontal ? view.x : view.y;
    const length = horizontal ? w : h;
    for (let d = Math.floor((RULER - offset) / view.scale / step) * step; offset + d * view.scale <= length; d += step) {
      const p = Math.round(offset + d * view.scale) + 0.5;
      if (p < RULER) continue;
      ctx.beginPath();
      if (horizontal) { ctx.moveTo(p, 0); ctx.lineTo(p, RULER); }
      else { ctx.moveTo(0, p); ctx.lineTo(RULER, p); }
      ctx.stroke();
      ctx.save();
      if (horizontal) ctx.translate(p + 3, 9);
      else { ctx.translate(9, p - 3); ctx.rotate(-Math.PI / 2); }
      ctx.fillText(String(Math.round(d)), 0, 0);
      ctx.restore();
    }
  }
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(0, 0, RULER, RULER);
}
