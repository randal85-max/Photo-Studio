import { useEffect, useRef } from 'react';
import { engine } from '../engine/Engine';
import { openImage, run } from '../engine/documentIO';
import { doubleClick, pointerDown, pointerMove, pointerUp } from '../engine/tools/controller';
import { resetClone } from '../engine/tools/paint';
import { CropSession } from '../engine/tools/crop';
import { setText } from '../engine/tools/text';
import { useEditor } from '../store/editorStore';

/** Pointer handling lives in refs and native listeners; nothing here re-renders while dragging. */
export default function ViewportCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const detach = engine.attach(canvas);
    let space = false, panning = false;

    const local = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const cursor = () => {
      const t = useEditor.getState().tool;
      canvas.style.cursor = panning ? 'grabbing' : space || t === 'hand' ? 'grab' : t === 'zoom' ? 'zoom-in'
        : t === 'move' ? 'move' : t === 'text' ? 'text' : ['brush', 'eraser', 'clone'].includes(t) ? 'none' : 'crosshair';
    };
    const down = (e: PointerEvent) => {
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur();
      if (!pointerDown(local(e), e, space)) return;
      panning = e.button === 1 || space || useEditor.getState().tool === 'hand';
      canvas.setPointerCapture(e.pointerId);
      cursor();
    };
    const move = (e: PointerEvent) => pointerMove(local(e), e);
    const up = () => { panning = false; pointerUp(); cursor(); };
    const leave = () => { engine.pointer = null; engine.invalidate(); };
    const dbl = () => doubleClick();
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) {
        const p = local(e);
        engine.zoomBy(Math.exp(-Math.max(-100, Math.min(100, e.deltaY * unit)) * 0.002), p.x, p.y);
      } else if (e.shiftKey) engine.pan(-(e.deltaY + e.deltaX) * unit, 0);
      else engine.pan(-e.deltaX * unit, -e.deltaY * unit);
    };
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.code !== 'Space' || useEditor.getState().dialog || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range')) return;
      e.preventDefault();
      space = e.type === 'keydown';
      cursor();
    };
    const blur = () => { space = false; up(); };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      if (file && !useEditor.getState().dialog && !useEditor.getState().busy) run(() => openImage(file));
    };
    const over = (e: DragEvent) => e.preventDefault();
    // Stop Ctrl+wheel over panels from zooming the whole interface.
    const noPageZoom = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault(); };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('dblclick', dbl);
    canvas.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    window.addEventListener('wheel', noPageZoom, { passive: false });

    const unsubscribe = useEditor.subscribe((s, prev) => {
      if (s.tool !== prev.tool) {
        engine.endSession(true);
        if (s.tool === 'crop' && s.doc) CropSession.start();
      }
      if (s.fg !== prev.fg && s.textEdit) queueMicrotask(() => setText({ color: s.fg }));
      if (s.opts.cropRatio !== prev.opts.cropRatio && engine.session instanceof CropSession) engine.session.applyRatio();
      if (s.savedDoc !== prev.savedDoc && s.index === 0) resetClone();
      cursor();
    });
    cursor();
    return () => {
      detach();
      unsubscribe();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('dblclick', dbl);
      canvas.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      window.removeEventListener('wheel', noPageZoom);
    };
  }, []);

  return <canvas ref={ref} id="viewport" className="absolute inset-0 w-full h-full touch-none" />;
}
