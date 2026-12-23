import { engine } from './Engine';
import { checkSize, createCanvas, ctx2d } from './canvas';
import { flatten } from './compose';
import { insertLayer, makeLayer, uid } from './layers';
import { resetClone } from './tools/paint';
import { TransformSession } from './tools/transform';
import { renderText } from './text';
import { useEditor } from '../store/editorStore';
import { ADJUSTMENTS, BLEND_MODES, defaultAdjustment, type Doc, type Layer } from './types';

const baseName = (file: string) => file.replace(/\.[^.]+$/, '') || 'Untitled';

export const isDirty = () => { const s = useEditor.getState(); return !!s.doc && s.doc !== s.savedDoc && s.index > 0; };

const confirmDiscard = () => !isDirty() || window.confirm('Discard unsaved changes to the current document?');

function show(doc: Doc, label: string) {
  engine.endSession(false);
  resetClone();
  useEditor.getState().load(doc, label);
  engine.fit();
}

export function newDocument(name: string, width: number, height: number, background: string | null) {
  checkSize(width, height);
  if (!confirmDiscard()) return;
  const canvas = createCanvas(width, height);
  if (background) {
    const ctx = ctx2d(canvas);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  const layer = makeLayer({ name: background ? 'Background' : 'Layer 1', canvas });
  show({ name: name.trim() || 'Untitled', width, height, layers: [layer], activeId: layer.id, selection: null }, 'New');
}

async function decode(blob: Blob) {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new Error('This file is not an image the editor can read (use PNG, JPG, WEBP, GIF or BMP).');
  }
}

async function imageCanvas(blob: Blob) {
  const bitmap = await decode(blob);
  try {
    checkSize(bitmap.width, bitmap.height);
    const canvas = createCanvas(bitmap.width, bitmap.height);
    ctx2d(canvas).drawImage(bitmap, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function openImage(file: File) {
  const canvas = await imageCanvas(file);
  if (!confirmDiscard()) return;
  const layer = makeLayer({ name: 'Background', canvas });
  show({ name: baseName(file.name), width: canvas.width, height: canvas.height, layers: [layer], activeId: layer.id, selection: null }, 'Open');
}

/** Add an image as a new layer, shrunk to fit, then let the user position it. */
export async function placeImage(file: File) {
  const source = await imageCanvas(file);
  engine.endSession(true);
  const state = useEditor.getState();
  const doc = state.doc!;
  const k = Math.min(1, doc.width / source.width, doc.height / source.height);
  const canvas = createCanvas(source.width * k, source.height * k);
  const ctx = ctx2d(canvas);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const layer = makeLayer({ name: baseName(file.name), canvas, x: Math.round((doc.width - canvas.width) / 2), y: Math.round((doc.height - canvas.height) / 2) });
  state.commit('Place Embedded', insertLayer(doc, layer));
  TransformSession.start('Transform Placed');
}

interface SavedLayer extends Omit<Layer, 'canvas' | 'mask' | 'preview'> {
  data?: string;
  mask: { data: string; x: number; y: number } | null;
}
interface ProjectFile { app: 'photostudio'; version: 2; name: string; width: number; height: number; activeId: string; layers: SavedLayer[] }

async function embedded(data: unknown) {
  // Only embedded data is accepted, so opening a project never contacts the network.
  if (typeof data !== 'string' || !data.startsWith('data:image/png;base64,')) throw new Error('The project contains an unsupported layer.');
  return imageCanvas(await (await fetch(data)).blob());
}

const num = (v: unknown, fallback: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);

export async function loadProject(file: File) {
  let project: ProjectFile;
  try {
    project = JSON.parse(await file.text());
  } catch {
    throw new Error('This is not a valid project file.');
  }
  if (project?.app !== 'photostudio' || project.version !== 2 || !Array.isArray(project.layers) || !project.layers.length) {
    throw new Error('This is not a PhotoStudio project file.');
  }
  checkSize(project.width, project.height);
  const layers: Layer[] = [];
  for (const s of project.layers) {
    const type = s.type === 'text' || s.type === 'adjustment' ? s.type : 'raster';
    const layer = makeLayer({
      id: typeof s.id === 'string' && !layers.some((l) => l.id === s.id) ? s.id : uid(),
      name: String(s.name), type,
      x: num(s.x, 0, -1e6, 1e6), y: num(s.y, 0, -1e6, 1e6),
      visible: s.visible !== false, opacity: num(s.opacity, 1, 0, 1), fill: num(s.fill, 1, 0, 1),
      blend: BLEND_MODES.some(([m]) => m === s.blend) ? s.blend : 'source-over',
      locked: !!s.locked, clip: !!s.clip, maskOn: s.maskOn !== false,
    });
    if (s.mask) layer.mask = { canvas: await embedded(s.mask.data), x: num(s.mask.x, 0, -1e6, 1e6), y: num(s.mask.y, 0, -1e6, 1e6) };
    if (type === 'adjustment') {
      if (!s.adjust || !(s.adjust.type in ADJUSTMENTS)) throw new Error('The project contains an unknown adjustment.');
      const adjust = defaultAdjustment(s.adjust.type);
      for (const [key, , min, max, def] of ADJUSTMENTS[s.adjust.type].params) adjust.values[key] = num(s.adjust.values?.[key], def, min, max);
      layer.adjust = adjust;
    } else if (type === 'text') {
      const t = s.text;
      if (!t || typeof t.text !== 'string' || !Array.isArray(s.matrix) || s.matrix.length !== 6 || !s.matrix.every((v) => Number.isFinite(v))) throw new Error('The project contains a damaged text layer.');
      layer.text = { text: t.text, font: String(t.font).replace(/"/g, ''), size: num(t.size, 64, 1, 2000), bold: !!t.bold, italic: !!t.italic, color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#000000', align: t.align === 'center' || t.align === 'right' ? t.align : 'left' };
      layer.matrix = s.matrix;
      layer.canvas = renderText(layer.text).canvas;
    } else layer.canvas = await embedded(s.data);
    layers.push(layer);
  }
  if (!confirmDiscard()) return;
  const activeId = layers.some((l) => l.id === project.activeId) ? project.activeId : layers[layers.length - 1].id;
  show({ name: String(project.name), width: project.width, height: project.height, layers, activeId, selection: null }, 'Load Project');
}

export function serialize(doc: Doc) {
  const project: ProjectFile = {
    app: 'photostudio', version: 2, name: doc.name, width: doc.width, height: doc.height, activeId: doc.activeId,
    layers: doc.layers.map(({ canvas, mask, preview: _preview, ...rest }) => ({
      ...rest,
      data: rest.type === 'raster' ? canvas!.toDataURL('image/png') : undefined,
      mask: mask && { data: mask.canvas.toDataURL('image/png'), x: mask.x, y: mask.y },
    })),
  };
  return JSON.stringify(project);
}

/** Save through the native "Save As" window where available, otherwise as a download. */
async function saveBlob(make: () => Promise<Blob>, filename: string) {
  const picker = (window as any).showSaveFilePicker;
  if (picker) {
    let handle;
    try {
      handle = await picker({ suggestedName: filename });
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false;
      throw e;
    }
    const blob = await make();
    const stream = await handle.createWritable();
    await stream.write(blob);
    await stream.close();
    return true;
  }
  const url = URL.createObjectURL(await make());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

const safeName = () => (useEditor.getState().doc?.name ?? 'Untitled').replace(/[\\/:*?"<>|]/g, '_');

export type ExportFormat = 'png' | 'jpeg' | 'webp';

export async function exportImage(format: ExportFormat, quality: number) {
  const name = `${safeName()}.${format === 'jpeg' ? 'jpg' : format}`;
  const make = () => {
    // JPEG has no transparency, so it is flattened onto white.
    const canvas = flatten(useEditor.getState().doc!, format === 'jpeg' ? '#ffffff' : undefined);
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed (image may be too large).'))), `image/${format}`, quality));
  };
  if (await saveBlob(make, name)) useEditor.getState().notify(`Exported ${name}`);
}

export async function saveProject() {
  engine.endSession(true);
  const { doc, notify } = useEditor.getState();
  if (!doc) return;
  if (await saveBlob(async () => new Blob([serialize(doc)], { type: 'application/json' }), `${safeName()}.json`)) {
    useEditor.setState({ savedDoc: doc });
    notify('Project saved');
  }
}

export function pickFile(accept: string, onFile: (file: File) => Promise<void>) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () => { const f = input.files?.[0]; if (f) run(() => onFile(f)); };
  input.click();
}

/** Run an action and show any failure to the user. */
export function run(action: () => void | Promise<unknown>) {
  Promise.resolve().then(action).catch((e: Error) => useEditor.getState().notify(e.message));
}
