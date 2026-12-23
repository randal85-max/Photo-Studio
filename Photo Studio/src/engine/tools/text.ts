import { engine, type Session } from '../Engine';
import { activeLayer, insertLayer, retext, textLayer, updateLayer, nextName } from '../layers';
import { useEditor } from '../../store/editorStore';
import type { Point } from './paint';
import type { TextProps } from '../types';

export class TextSession implements Session {
  constructor(private isNew: boolean) {}

  commit() {
    const state = useEditor.getState();
    const id = state.textEdit!.id;
    const layer = state.doc!.layers.find((l) => l.id === id);
    useEditor.setState({ textEdit: null });
    if (!layer?.text?.text.trim()) {
      state.revert();
      if (!this.isNew && layer) {
        const d = useEditor.getState().doc!;
        const layers = d.layers.filter((l) => l.id !== id);
        if (layers.length) state.commit('Delete Text', { ...d, layers, activeId: layers[layers.length - 1].id });
      }
      return;
    }
    const before = state.history[state.index].doc.layers.find((l) => l.id === id);
    if (before && JSON.stringify(before.text) === JSON.stringify(layer.text)) return state.revert();
    const name = layer.text.text.trim().split('\n')[0].slice(0, 24);
    state.commit(this.isNew ? 'Type' : 'Edit Text', updateLayer(state.doc!, id, { name }));
  }

  cancel() {
    useEditor.setState({ textEdit: null });
    useEditor.getState().revert();
  }
}

export function setText(patch: Partial<TextProps>) {
  const state = useEditor.getState();
  const id = state.textEdit?.id ?? (state.doc && activeLayer(state.doc).id);
  const layer = state.doc?.layers.find((l) => l.id === id);
  if (!layer?.text || layer.locked) return;
  const next = updateLayer(state.doc!, layer.id, retext(layer, { ...layer.text, ...patch }));
  if (state.textEdit) state.preview(next);
  else state.commit('Edit Text', next);
}

/** Click with the text tool: edit the text layer under the pointer, or start a new one. */
export function startText(doc: Point, screen: Point) {
  engine.endSession(true);
  const state = useEditor.getState();
  const d = state.doc!;
  const hit = [...d.layers].reverse().find((l) => {
    if (l.type !== 'text' || !l.visible || l.locked) return false;
    const p = new DOMMatrix(l.matrix!).inverse().transformPoint(doc);
    return p.x >= 0 && p.y >= 0 && p.x <= l.canvas!.width && p.y <= l.canvas!.height;
  });
  const o = state.opts;
  let id: string;
  if (hit) {
    id = hit.id;
    state.preview({ ...d, activeId: id });
    const t = hit.text!;
    for (const [k, v] of [['font', t.font], ['fontSize', t.size], ['bold', t.bold], ['italic', t.italic], ['align', t.align]] as const) state.setOpt(k, v);
  } else {
    const layer = textLayer({ text: '', font: o.font, size: o.fontSize, bold: o.bold, italic: o.italic, color: state.fg, align: o.align }, doc.x, doc.y - o.fontSize * 0.6, nextName(d, 'Text'));
    id = layer.id;
    state.preview(insertLayer(d, layer));
  }
  useEditor.setState({ textEdit: { id, x: screen.x, y: screen.y } });
  engine.session = new TextSession(!hit);
}
