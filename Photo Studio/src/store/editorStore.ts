import { create } from 'zustand';
import type { ToolId } from '../tools';
import type { AdjustType, Doc } from '../engine/types';
import type { SelectMode } from '../engine/selection';

export type DialogId = 'new' | 'export' | 'about' | 'fg' | 'bg' | 'imageSize' | 'canvasSize' | { effect: AdjustType | 'blur' | 'sharpen' } | null;

export const defaultOptions = {
  size: 30, hardness: 80, opacity: 100, flow: 100,
  tolerance: 32, contiguous: true, sampleAll: false,
  selMode: 'new' as SelectMode, feather: 0, marquee: 'rect' as 'rect' | 'ellipse', lasso: 'free' as 'free' | 'polygon',
  font: 'Arial', fontSize: 64, bold: false, italic: false, align: 'left' as 'left' | 'center' | 'right',
  shape: 'rect' as 'rect' | 'ellipse' | 'line' | 'polygon', shapeFill: true, shapeStroke: false, strokeWidth: 4, sides: 5,
  gradient: 'linear' as 'linear' | 'radial', gradientTo: 'bg' as 'bg' | 'transparent', fillMode: 'bucket' as 'bucket' | 'gradient',
  cropRatio: 'free', aligned: true, autoSelect: false,
};
export type Options = typeof defaultOptions;

export interface HistoryEntry { label: string; doc: Doc }
const MAX_STATES = 60;
const MAX_BYTES = 800 * 1024 * 1024;

/** Drop the oldest states once unique pixel data gets too large. */
function trim(history: HistoryEntry[]) {
  const seen = new Set<HTMLCanvasElement>();
  let bytes = 0, keep = 0;
  for (let i = history.length - 1; i >= 0 && keep < MAX_STATES; i--, keep++) {
    const d = history[i].doc;
    const canvases = [d.selection?.mask, ...d.layers.flatMap((l) => [l.canvas, l.mask?.canvas])];
    for (const c of canvases) if (c && !seen.has(c)) { seen.add(c); bytes += c.width * c.height * 4; }
    if (bytes > MAX_BYTES && keep >= 2) break;
  }
  return history.slice(history.length - keep);
}

interface EditorState {
  tool: ToolId;
  fg: string;
  bg: string;
  opts: Options;
  doc: Doc | null;
  history: HistoryEntry[];
  index: number;
  rev: number;               // bumps when pixels may have changed, for thumbnails
  savedDoc: Doc | null;
  editMask: boolean;
  zoom: number;
  showGrid: boolean;
  showRulers: boolean;
  dialog: DialogId;
  notice: string;
  busy: string;
  textEdit: { id: string; x: number; y: number } | null;
  setTool: (tool: ToolId) => void;
  setOpt: <K extends keyof Options>(key: K, value: Options[K]) => void;
  setColor: (which: 'fg' | 'bg', hex: string) => void;
  swapColors: () => void;
  resetColors: () => void;
  load: (doc: Doc, label: string) => void;
  preview: (doc: Doc) => void;
  commit: (label: string, doc?: Doc) => void;
  revert: () => void;
  setActive: (id: string) => void;
  jump: (index: number) => void;
  toggle: (key: 'showGrid' | 'showRulers') => void;
  setZoom: (zoom: number) => void;
  openDialog: (dialog: DialogId) => void;
  notify: (notice: string) => void;
}

export const useEditor = create<EditorState>()((set, get) => ({
  tool: 'brush', fg: '#000000', bg: '#ffffff', opts: defaultOptions,
  doc: null, history: [], index: 0, rev: 0, savedDoc: null, editMask: false,
  zoom: 1, showGrid: false, showRulers: true, dialog: null, notice: '', busy: '', textEdit: null,
  setTool: (tool) => set({ tool }),
  setOpt: (key, value) => set((s) => ({ opts: { ...s.opts, [key]: value } })),
  setColor: (which, hex) => set(which === 'fg' ? { fg: hex } : { bg: hex }),
  swapColors: () => set((s) => ({ fg: s.bg, bg: s.fg })),
  resetColors: () => set({ fg: '#000000', bg: '#ffffff' }),
  load: (doc, label) => set((s) => ({ doc, history: [{ label, doc }], index: 0, savedDoc: doc, editMask: false, textEdit: null, rev: s.rev + 1 })),
  preview: (doc) => set({ doc }),
  commit: (label, next) => {
    const { doc, history, index, rev } = get();
    const d = next ?? doc;
    if (!d || d === history[index]?.doc) return;
    const list = trim([...history.slice(0, index + 1), { label, doc: d }]);
    set({ doc: d, history: list, index: list.length - 1, rev: rev + 1 });
  },
  revert: () => { const { history, index, rev } = get(); if (history[index]) set({ doc: history[index].doc, rev: rev + 1 }); },
  setActive: (id) => {
    const { doc, history, index, savedDoc } = get();
    if (!doc || doc.activeId === id) return;
    const next = { ...doc, activeId: id };
    set({ doc: next, history: history.map((h, i) => (i === index ? { ...h, doc: next } : h)), savedDoc: doc === savedDoc ? next : savedDoc });
  },
  jump: (i) => {
    const { history, rev } = get();
    if (i < 0 || i >= history.length) return;
    set({ index: i, doc: history[i].doc, rev: rev + 1, editMask: false });
  },
  toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<EditorState>),
  setZoom: (zoom) => set({ zoom }),
  openDialog: (dialog) => set({ dialog }),
  notify: (notice) => set({ notice }),
}));
