import { useEffect, useRef, useState } from 'react';
import { Aperture, Check } from 'lucide-react';
import { commands as c } from '../commands';
import { useEditor } from '../store/editorStore';
import { APP_NAME, CREDIT } from '../brand';
import { ADJUSTMENTS, type AdjustType } from '../engine/types';

interface Item { label: string; hint?: string; action?: () => void; checked?: boolean; sep?: boolean }
const sep: Item = { label: '', sep: true };
const adjustments = Object.keys(ADJUSTMENTS) as AdjustType[];

export default function MenuBar() {
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const showGrid = useEditor((s) => s.showGrid);
  const showRulers = useEditor((s) => s.showRulers);
  const docName = useEditor((s) => s.doc?.name);
  const openDialog = useEditor((s) => s.openDialog);

  useEffect(() => {
    const close = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, []);

  const menus: Record<string, Item[]> = {
    File: [
      { label: 'New Canvas…', hint: 'Ctrl+N', action: c.newDocument },
      { label: 'Open Image…', hint: 'Ctrl+O', action: c.openImage },
      { label: 'Place Embedded…', action: c.placeImage }, sep,
      { label: 'Export PNG / JPG / WEBP…', hint: 'Ctrl+Shift+S', action: c.exportImage }, sep,
      { label: 'Save Project (.json)', hint: 'Ctrl+S', action: c.saveProject },
      { label: 'Load Project (.json)…', action: c.loadProject },
    ],
    Edit: [
      { label: 'Undo', hint: 'Ctrl+Z', action: c.undo }, { label: 'Redo', hint: 'Ctrl+Shift+Z', action: c.redo }, sep,
      { label: 'Free Transform', hint: 'Ctrl+T', action: c.freeTransform },
      { label: 'Fill with Foreground', hint: 'Alt+Bksp', action: c.fillFg },
      { label: 'Fill with Background', hint: 'Ctrl+Bksp', action: c.fillBg },
      { label: 'Clear', hint: 'Del', action: c.clear },
    ],
    Image: [
      { label: 'Image Size…', action: c.imageSize }, { label: 'Canvas Size…', action: c.canvasSize }, sep,
      ...adjustments.map((t) => ({ label: `${ADJUSTMENTS[t].label}…`, action: () => c.effect(t) })),
    ],
    Filter: [
      { label: 'Gaussian Blur…', action: () => c.effect('blur') }, { label: 'Sharpen…', action: () => c.effect('sharpen') }, sep,
      ...(['invert', 'grayscale', 'sepia', 'threshold'] as const).map((t) => ({ label: `${ADJUSTMENTS[t].label}…`, action: () => c.effect(t) })),
    ],
    Layer: [
      { label: 'New Layer', hint: 'Ctrl+Shift+N', action: c.newLayer }, { label: 'Duplicate Layer', action: c.duplicateLayer },
      { label: 'Layer Via Copy', hint: 'Ctrl+J', action: c.layerViaCopy }, { label: 'Delete Layer', action: c.deleteLayer }, sep,
      { label: 'Rasterize', action: c.rasterize }, { label: 'Toggle Clipping Mask', hint: 'Ctrl+Alt+G', action: c.toggleClip }, sep,
      { label: 'Add Layer Mask', action: () => c.addMask() }, { label: 'Add Mask: Hide All', action: () => c.addMask('hide') },
      { label: 'Apply Layer Mask', action: c.applyMask }, { label: 'Delete Layer Mask', action: c.deleteMask }, sep,
      { label: 'Merge Down', hint: 'Ctrl+E', action: c.mergeDown }, { label: 'Flatten Image', action: c.flatten },
    ],
    Select: [{ label: 'All', hint: 'Ctrl+A', action: c.selectAll }, { label: 'Deselect', hint: 'Ctrl+D', action: c.deselect }, { label: 'Inverse', hint: 'Ctrl+Shift+I', action: c.invertSelection }],
    View: [
      { label: 'Zoom In', hint: 'Ctrl++', action: c.zoomIn },
      { label: 'Zoom Out', hint: 'Ctrl+-', action: c.zoomOut },
      { label: 'Fit to Screen', hint: 'Ctrl+0', action: c.fit },
      { label: 'Actual Pixels (100%)', hint: 'Ctrl+1', action: c.actualSize }, sep,
      { label: 'Grid', hint: "Ctrl+'", action: c.toggleGrid, checked: showGrid },
      { label: 'Rulers', hint: 'Ctrl+R', action: c.toggleRulers, checked: showRulers },
    ],
    Help: [{ label: `About ${APP_NAME}`, action: () => openDialog('about') }],
  };

  return (
    <div ref={root} className="flex items-center h-8 px-2 gap-1 bg-s2 border-b border-black/60">
      <Aperture size={16} className="text-accent mr-2" />
      {Object.entries(menus).map(([name, items]) => (
        <div key={name} className="relative">
          <button className={`px-2.5 py-1 rounded hover:bg-s3 ${open === name ? 'bg-s3' : ''}`}
            onClick={() => setOpen(open === name ? null : name)} onPointerEnter={() => open && setOpen(name)}>{name}</button>
          {open === name && (
            <div className="absolute left-0 top-full z-30 w-64 max-h-[80vh] overflow-y-auto py-1 bg-s2 border border-s3 rounded shadow-xl shadow-black/50">
              {items.map((it, i) => it.sep ? <div key={i} className="my-1 border-t border-s3" /> : (
                <button key={it.label}
                  className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-accent hover:text-white"
                  onClick={() => { setOpen(null); it.action?.(); }}>
                  <span className="w-3">{it.checked && <Check size={12} />}</span>
                  <span className="flex-1">{it.label}</span>
                  <span className="text-[10px] opacity-60">{it.hint}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <span className="flex-1 truncate text-center text-neutral-400">{docName}</span>
      <span className="text-neutral-400 whitespace-nowrap">{CREDIT}</span>
    </div>
  );
}
