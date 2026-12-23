import { engine } from './engine/Engine';
import { loadProject, openImage, pickFile, placeImage, run, saveProject } from './engine/documentIO';
import { createCanvas, ctx2d } from './engine/canvas';
import { flatten } from './engine/compose';
import { activeLayer, docPixels, insertLayer, makeLayer, mergeDown, moveLayer, newAdjustmentLayer, newRasterLayer, rasterize, uid, updateLayer } from './engine/layers';
import { fromMask, shapeMask } from './engine/selection';
import { applyToLayer, solid } from './engine/tools/fill';
import { setSelection } from './engine/tools/select';
import { TransformSession } from './engine/tools/transform';
import { useEditor } from './store/editorStore';
import { defaultAdjustment, type AdjustType, type Doc, type Layer, type Mask } from './engine/types';

/** Finish any modal edit, then run a document change with error reporting. */
function edit(label: string, change: (doc: Doc) => Doc | null | void) {
  engine.endSession(true);
  const state = useEditor.getState();
  if (!state.doc) return;
  try {
    const next = change(state.doc);
    if (next) state.commit(label, next);
  } catch (e) {
    state.notify((e as Error).message);
  }
}

export function removeLayer(doc: Doc, id: string): Doc {
  if (doc.layers.length === 1) throw new Error('A document needs at least one layer.');
  const i = doc.layers.findIndex((l) => l.id === id);
  if (doc.layers[i].locked) throw new Error('The layer is locked.');
  const layers = doc.layers.filter((l) => l.id !== id);
  return { ...doc, layers, activeId: layers[Math.max(0, i - 1)].id };
}

/** Move `id` so it ends up at array position `to` (0 = bottom). */
export function reorder(doc: Doc, id: string, to: number): Doc | null {
  const from = doc.layers.findIndex((l) => l.id === id);
  const target = Math.max(0, Math.min(doc.layers.length - 1, to));
  if (from < 0 || from === target) return null;
  const layers = [...doc.layers];
  const [layer] = layers.splice(from, 1);
  layers.splice(target, 0, layer);
  return { ...doc, layers };
}

function maskFor(doc: Doc, kind: 'reveal' | 'hide' | 'selection'): Mask {
  const canvas = createCanvas(doc.width, doc.height);
  const ctx = ctx2d(canvas);
  if (kind !== 'reveal') {
    ctx.fillRect(0, 0, doc.width, doc.height);
    if (kind === 'selection' && doc.selection) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(doc.selection.mask, 0, 0);
    }
  }
  return { canvas, x: 0, y: 0 };
}

export const commands = {
  newDocument: () => { engine.endSession(true); useEditor.getState().openDialog('new'); },
  openImage: () => pickFile('image/*', openImage),
  placeImage: () => pickFile('image/*', placeImage),
  loadProject: () => pickFile('.json,application/json', loadProject),
  saveProject: () => run(saveProject),
  exportImage: () => { engine.endSession(true); useEditor.getState().openDialog('export'); },
  imageSize: () => { engine.endSession(true); useEditor.getState().openDialog('imageSize'); },
  canvasSize: () => { engine.endSession(true); useEditor.getState().openDialog('canvasSize'); },
  effect: (effect: AdjustType | 'blur' | 'sharpen') => { engine.endSession(true); useEditor.getState().openDialog({ effect }); },

  undo: () => {
    if (engine.session) {
      const untouched = engine.session.pristine?.();
      engine.endSession(false);
      if (!untouched) return;
    }
    const s = useEditor.getState();
    s.jump(s.index - 1);
  },
  redo: () => { engine.endSession(true); const s = useEditor.getState(); s.jump(s.index + 1); },
  jump: (i: number) => { engine.endSession(false); useEditor.getState().jump(i); },

  freeTransform: () => TransformSession.start(),
  fillFg: () => edit('Fill', (d) => applyToLayer('Fill', solid(d.width, d.height, useEditor.getState().fg))),
  fillBg: () => edit('Fill', (d) => applyToLayer('Fill', solid(d.width, d.height, useEditor.getState().bg))),
  clear: () => edit('Clear', (d) => applyToLayer('Clear', solid(d.width, d.height, '#000000'), 1, 'erase')),

  newLayer: () => edit('New Layer', (d) => insertLayer(d, newRasterLayer(d))),
  duplicateLayer: () => edit('Duplicate Layer', (d) => {
    const src = activeLayer(d);
    return insertLayer(d, { ...src, id: uid(), name: `${src.name} copy`, locked: false });
  }),
  deleteLayer: () => edit('Delete Layer', (d) => removeLayer(d, d.activeId)),
  mergeDown: () => edit('Merge Down', mergeDown),
  flatten: () => edit('Flatten Image', (d) => {
    const layer = makeLayer({ name: 'Background', canvas: flatten(d, '#ffffff') });
    return { ...d, layers: [layer], activeId: layer.id };
  }),
  rasterize: () => edit('Rasterize', (d) => {
    const l = activeLayer(d);
    return l.type === 'text' ? updateLayer(d, l.id, rasterize(l)) : null;
  }),
  raise: (step: 1 | -1) => edit('Reorder Layer', (d) => reorder(d, d.activeId, d.layers.findIndex((l) => l.id === d.activeId) + step)),
  toggleClip: () => edit('Clipping Mask', (d) => {
    const l = activeLayer(d);
    if (d.layers.indexOf(l) === 0) throw new Error('The bottom layer cannot be clipped.');
    return updateLayer(d, l.id, { clip: !l.clip });
  }),
  patchLayer: (id: string, patch: Partial<Layer>, label: string) => edit(label, (d) => updateLayer(d, id, patch)),
  addAdjustment: (type: AdjustType) => edit('Adjustment Layer', (d) => {
    const layer = { ...newAdjustmentLayer(defaultAdjustment(type)), mask: maskFor(d, d.selection ? 'selection' : 'reveal') };
    return insertLayer(d, layer);
  }),
  addMask: (kind: 'reveal' | 'hide' | 'selection' = 'reveal') => edit('Add Layer Mask', (d) => {
    const l = activeLayer(d);
    if (l.mask) throw new Error('This layer already has a mask.');
    useEditor.setState({ editMask: true });
    return updateLayer(d, l.id, { mask: maskFor(d, kind === 'reveal' && d.selection ? 'selection' : kind), maskOn: true });
  }),
  deleteMask: () => edit('Delete Mask', (d) => {
    const l = activeLayer(d);
    if (!l.mask) return null;
    useEditor.setState({ editMask: false });
    return updateLayer(d, l.id, { mask: null });
  }),
  applyMask: () => edit('Apply Mask', (d) => {
    const l = activeLayer(d);
    if (!l.mask || l.type !== 'raster') throw new Error('Only a mask on a pixel layer can be applied.');
    const canvas = createCanvas(l.canvas!.width, l.canvas!.height);
    const ctx = ctx2d(canvas);
    ctx.drawImage(l.canvas!, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(l.mask.canvas, l.mask.x - l.x, l.mask.y - l.y);
    useEditor.setState({ editMask: false });
    return updateLayer(d, l.id, { canvas, mask: null });
  }),

  selectAll: () => edit('Select All', (d) => setSelection('Select All', fromMask(shapeMask(d.width, d.height, (c) => c.rect(0, 0, d.width, d.height))))),
  deselect: () => edit('Deselect', () => setSelection('Deselect', null)),
  invertSelection: () => edit('Inverse', (d) => {
    const mask = shapeMask(d.width, d.height, (c) => c.rect(0, 0, d.width, d.height));
    if (d.selection) {
      const ctx = ctx2d(mask);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(d.selection.mask, 0, 0);
    }
    setSelection('Inverse', fromMask(mask));
  }),
  layerViaCopy: () => edit('Layer Via Copy', (d) => {
    const src = activeLayer(d);
    if (!d.selection || src.type === 'adjustment') { commands.duplicateLayer(); return null; }
    const canvas = docPixels(d, src);
    const ctx = ctx2d(canvas);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(d.selection.mask, 0, 0);
    return insertLayer(d, makeLayer({ name: `${src.name} copy`, canvas }));
  }),

  nudge: (dx: number, dy: number) => edit('Nudge', (d) => {
    const l = activeLayer(d);
    if (l.locked) throw new Error('The layer is locked.');
    return updateLayer(d, l.id, moveLayer(l, dx, dy));
  }),
  zoomIn: () => engine.zoomBy(1.25),
  zoomOut: () => engine.zoomBy(0.8),
  actualSize: () => engine.zoomTo(1),
  fit: () => engine.fit(),
  toggleGrid: () => useEditor.getState().toggle('showGrid'),
  toggleRulers: () => useEditor.getState().toggle('showRulers'),
};
