import { useEffect } from 'react';
import { commands as c } from '../commands';
import { TOOLS } from '../tools';
import { useEditor } from '../store/editorStore';
import { engine } from '../engine/Engine';
import { isDragging } from '../engine/tools/controller';
import { PolygonSession } from '../engine/tools/select';
import { isDirty } from '../engine/documentIO';

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement;
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio'].includes((el as HTMLInputElement).type));
};

function ctrlAction(k: string, shift: boolean, alt: boolean): (() => unknown) | null {
  switch (k) {
    case 'z': return shift ? c.redo : c.undo;
    case 'y': return c.redo;
    case 'a': return c.selectAll;
    case 'd': return c.deselect;
    case 'i': return shift ? c.invertSelection : () => c.effect('invert');
    case 'u': return () => c.effect('hueSaturation');
    case 'j': return c.layerViaCopy;
    case 'e': return c.mergeDown;
    case 't': return c.freeTransform;
    case 'n': return shift ? c.newLayer : c.newDocument;
    case 'g': return alt ? c.toggleClip : null;
    case 'o': return c.openImage;
    case 's': return shift ? c.exportImage : c.saveProject;
    case '=': case '+': return c.zoomIn;
    case '-': return c.zoomOut;
    case '0': return c.fit;
    case '1': return c.actualSize;
    case "'": return c.toggleGrid;
    case 'r': return c.toggleRulers;
    case '[': return () => c.raise(-1);
    case ']': return () => c.raise(1);
    case 'backspace': return c.fillBg;
    default: return null;
  }
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      if (s.busy) return e.preventDefault();
      if (s.dialog) {
        if (e.key === 'Escape') {
          if (typeof s.dialog === 'object') engine.endSession(false);
          s.openDialog(null);
        }
        // Keep the browser's own shortcuts from acting behind a dialog.
        if ((e.ctrlKey || e.metaKey) && !typing(e.target)) e.preventDefault();
        return;
      }
      if (typing(e.target)) return;
      if (isDragging()) return e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        // Physical key for letters so that Ctrl+Alt combinations still match.
        const k = /^Key[A-Z]$/.test(e.code) ? e.key.length === 1 && /[a-z]/i.test(e.key) ? e.key.toLowerCase() : e.code[3].toLowerCase() : e.key.toLowerCase();
        const action = ctrlAction(k, e.shiftKey, e.altKey);
        if (action) { e.preventDefault(); action(); }
        return;
      }
      if ((e.target as HTMLInputElement).type === 'range' && e.key.startsWith('Arrow')) return;
      if (e.key === 'Escape') return engine.endSession(false);
      if (e.key === 'Enter') { if (engine.session) { e.preventDefault(); engine.applySession(); } return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (engine.session instanceof PolygonSession) return engine.session.pop();
        if (engine.session) return;
        return e.altKey ? c.fillFg() : c.clear();
      }
      if (e.altKey) return;
      if (e.key.startsWith('Arrow') && s.tool === 'move' && !engine.session) {
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1;
        return c.nudge(e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0, e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0);
      }
      const o = s.opts;
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        const up = e.code === 'BracketRight';
        if (e.shiftKey) return s.setOpt('hardness', Math.min(100, Math.max(0, o.hardness + (up ? 25 : -25))));
        const step = o.size < 10 ? 1 : o.size < 50 ? 5 : o.size < 200 ? 10 : 50;
        s.setOpt('size', Math.min(1000, Math.max(1, o.size + (up ? step : -step))));
        return engine.invalidate();
      }
      if (/^[0-9]$/.test(e.key)) return s.setOpt('opacity', e.key === '0' ? 100 : Number(e.key) * 10);
      const k = e.key.toUpperCase();
      if (k === 'D') return s.resetColors();
      if (k === 'X') return s.swapColors();
      const tool = TOOLS.find((x) => x.key === k);
      if (!tool) return;
      if (e.shiftKey) {
        if (tool.id === 'marquee') s.setOpt('marquee', o.marquee === 'rect' ? 'ellipse' : 'rect');
        if (tool.id === 'lasso') s.setOpt('lasso', o.lasso === 'free' ? 'polygon' : 'free');
        if (tool.id === 'bucket') s.setOpt('fillMode', o.fillMode === 'bucket' ? 'gradient' : 'bucket');
        if (tool.id === 'shape') s.setOpt('shape', (['rect', 'ellipse', 'line', 'polygon'] as const)[(['rect', 'ellipse', 'line', 'polygon'].indexOf(o.shape) + 1) % 4]);
      }
      s.setTool(tool.id);
    };
    const leaving = (e: BeforeUnloadEvent) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', leaving);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', leaving); };
  }, []);
}
