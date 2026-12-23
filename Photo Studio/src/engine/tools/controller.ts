import { engine } from '../Engine';
import { useEditor } from '../../store/editorStore';
import { beginStroke, setCloneSource, type Point } from './paint';
import { bucket, gradient } from './fill';
import { beginShape } from './shape';
import { beginMove, TransformSession } from './transform';
import { CropSession } from './crop';
import { startText, TextSession } from './text';
import { beginLasso, beginMarquee, PolygonSession, wand } from './select';

interface Drag { move(p: Point, shift: boolean, alt: boolean, screen: Point): void; end(): void }

let drag: Drag | null = null;

/** True while a pointer drag is editing; shortcuts are ignored meanwhile. */
export const isDragging = () => !!drag;

function sessionDrag(s: TransformSession | CropSession, screen: Point, doc: Point): Drag {
  s.down(screen, doc);
  return { move: (p, shift) => s.move(p, shift), end: () => s.up() };
}

function start(screen: Point, doc: Point, e: PointerEvent, space: boolean): Drag | null {
  const state = useEditor.getState();
  const { tool, opts } = state;
  if (e.button === 1 || (e.button === 0 && (space || tool === 'hand'))) {
    let last = screen;
    return { move: (_p, _s, _a, sc) => { engine.pan(sc.x - last.x, sc.y - last.y); last = sc; }, end() {} };
  }
  if (e.button !== 0) return null;

  if (engine.session instanceof TransformSession) return sessionDrag(engine.session, screen, doc);

  if (tool === 'zoom') { engine.zoomBy(e.altKey ? 0.5 : 2, screen.x, screen.y); return null; }
  if (tool === 'eyedropper' || (e.altKey && (tool === 'brush' || tool === 'bucket'))) {
    const pick = (p: Point) => { const hex = engine.sample(p.x, p.y); if (hex) useEditor.getState().setColor('fg', hex); };
    pick(doc);
    return { move: pick, end() {} };
  }
  if (tool === 'crop') return sessionDrag(CropSession.start(), screen, doc);
  if (tool === 'lasso' && opts.lasso === 'polygon') { PolygonSession.click(doc, e.shiftKey, e.altKey, e.detail >= 2); return null; }
  if (tool === 'text') { if (engine.session instanceof TextSession) engine.endSession(true); else startText(doc, screen); return null; }

  engine.endSession(true);
  switch (tool) {
    case 'move': return beginMove(doc);
    case 'marquee': return beginMarquee(doc, e.shiftKey, e.altKey);
    case 'lasso': return beginLasso(doc, e.shiftKey, e.altKey);
    case 'wand': wand(doc, e.shiftKey, e.altKey); return null;
    case 'brush':
    case 'eraser': return beginStroke(tool, doc);
    case 'clone':
      if (e.altKey) { setCloneSource(doc); return null; }
      return beginStroke('clone', doc);
    case 'bucket': {
      if (opts.fillMode === 'bucket') { bucket(doc); return null; }
      let end = doc;
      engine.dragOverlay = (ctx) => {
        const v = engine.view;
        for (const [color, width] of [['#000', 3], ['#fff', 1]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(v.x + doc.x * v.scale, v.y + doc.y * v.scale);
          ctx.lineTo(v.x + end.x * v.scale, v.y + end.y * v.scale);
          ctx.stroke();
        }
      };
      return { move: (p) => { end = p; engine.invalidate(); }, end: () => { engine.dragOverlay = null; gradient(doc, end); engine.invalidate(); } };
    }
    case 'shape': return beginShape(doc);
    default: return null;
  }
}

export function pointerDown(screen: Point, e: PointerEvent, space: boolean) {
  if (drag || !engine.doc || useEditor.getState().busy) return false;
  drag = start(screen, engine.view.toDocument(screen.x, screen.y), e, space);
  return !!drag;
}

export function pointerMove(screen: Point, e: PointerEvent) {
  engine.pointer = screen;
  const doc = engine.view.toDocument(screen.x, screen.y);
  if (drag) drag.move(doc, e.shiftKey, e.altKey, screen);
  else if (engine.session instanceof PolygonSession) engine.session.move(doc);
  engine.invalidate();
}

export function pointerUp() {
  const d = drag;
  drag = null;
  d?.end();
}

export function doubleClick() {
  if (engine.session instanceof CropSession || engine.session instanceof TransformSession) {
    engine.applySession();
  }
}
