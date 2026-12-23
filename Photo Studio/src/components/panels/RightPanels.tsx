import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownRight, ChevronDown, ChevronRight, CircleHalfStroke, Copy, Eye, EyeOff, Lock, LockOpen, Plus, SquareDashedBottom, Trash2, Type } from './icons';
import { engine } from '../../engine/Engine';
import { commands as c, reorder } from '../../commands';
import { useEditor } from '../../store/editorStore';
import { activeLayer, updateLayer } from '../../engine/layers';
import { drawPixels } from '../../engine/compose';
import { ADJUSTMENTS, BLEND_MODES, type AdjustType, type BlendMode, type Layer } from '../../engine/types';
import Slider from '../Slider';

function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`border-b border-black/60 ${className}`}>
      <button className="flex items-center gap-1 w-full px-2 h-7 bg-s2 font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{title}
      </button>
      {open && <div className="p-2 space-y-1.5">{children}</div>}
    </section>
  );
}

/** Commit whatever a slider has been previewing. */
const done = (label: string) => () => useEditor.getState().commit(label);

function preview(id: string, patch: Partial<Layer>) {
  const s = useEditor.getState();
  s.preview(updateLayer(s.doc!, id, patch));
}

function Properties() {
  const doc = useEditor((s) => s.doc)!;
  const layer = activeLayer(doc);
  const adj = layer.type === 'adjustment' ? layer.adjust! : null;
  return (
    <Panel title="Properties">
      {adj ? (
        <>
          <div className="font-semibold">{ADJUSTMENTS[adj.type].label}</div>
          {ADJUSTMENTS[adj.type].params.map(([key, label, min, max]) => (
            <div key={key}>
              <div className="text-neutral-400">{label}</div>
              <Slider wide label="" value={adj.values[key]} min={min} max={max} onDone={done(ADJUSTMENTS[adj.type].label)}
                onChange={(v) => preview(layer.id, { adjust: { ...adj, values: { ...adj.values, [key]: v } } })} />
            </div>
          ))}
          {!ADJUSTMENTS[adj.type].params.length && <p className="text-neutral-400">This adjustment has no settings.</p>}
        </>
      ) : (
        <div className="text-neutral-400">{doc.name} · {doc.width} × {doc.height} px</div>
      )}
      <select aria-label="Add adjustment layer" className="w-full" value="" onChange={(e) => { c.addAdjustment(e.target.value as AdjustType); e.target.blur(); }}>
        <option value="" disabled>Add adjustment layer…</option>
        {(Object.keys(ADJUSTMENTS) as AdjustType[]).map((t) => <option key={t} value={t}>{ADJUSTMENTS[t].label}</option>)}
      </select>
    </Panel>
  );
}

function Thumb({ layer, mask }: { layer: Layer; mask?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rev = useEditor((s) => s.rev);
  const w = useEditor((s) => s.doc!.width), h = useEditor((s) => s.doc!.height);
  const k = Math.min(32 / w, 28 / h);
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ref.current!.width, ref.current!.height);
    ctx.scale(k, k);
    if (mask && layer.mask) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(layer.mask.canvas, layer.mask.x, layer.mask.y);
    } else drawPixels(ctx, layer, { x: 0, y: 0, w, h });
  }, [layer.canvas, layer.mask, layer.x, layer.y, layer.matrix, rev, w, h, k, mask]);
  return <canvas ref={ref} width={Math.max(1, Math.round(w * k))} height={Math.max(1, Math.round(h * k))} className="bg-neutral-500" />;
}

function LayerRow({ layer, index }: { layer: Layer; index: number }) {
  const active = useEditor((s) => activeLayer(s.doc!).id === layer.id);
  const editMask = useEditor((s) => s.editMask);
  const [renaming, setRenaming] = useState(false);
  const select = (mask: boolean) => {
    useEditor.setState({ editMask: mask });
    useEditor.getState().setActive(layer.id);
  };
  const ring = (on: boolean) => `p-px border ${active && on ? 'border-white' : 'border-transparent'}`;
  return (
    <li data-testid="layer" draggable={!renaming} aria-selected={active}
      className={`flex items-center gap-1.5 px-1 py-1 border-b border-black/40 ${active ? 'bg-[#4a5a70]' : 'bg-s3'}`}
      onClick={() => select(false)}
      onDragStart={(e) => e.dataTransfer.setData('text/layer', layer.id)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const s = useEditor.getState();
        const next = reorder(s.doc!, e.dataTransfer.getData('text/layer'), index);
        if (next) s.commit('Reorder Layer', next);
      }}>
      <button aria-label={layer.visible ? 'Hide layer' : 'Show layer'} title="Visibility" onClick={(e) => { e.stopPropagation(); c.patchLayer(layer.id, { visible: !layer.visible }, 'Visibility'); }}>
        {layer.visible ? <Eye size={14} /> : <EyeOff size={14} className="opacity-50" />}
      </button>
      {layer.clip && <ArrowDownRight size={12} aria-label="Clipped" />}
      <span className={ring(!editMask)}>
        {layer.type === 'adjustment' ? <CircleHalfStroke size={24} /> : layer.type === 'text' ? <Type size={24} /> : <Thumb layer={layer} />}
      </span>
      {layer.mask && (
        <button title="Layer mask (click to paint on it, Shift+click to disable)" aria-label="Layer mask"
          className={`${ring(editMask || layer.type === 'adjustment')} ${layer.maskOn ? '' : 'opacity-30'}`}
          onClick={(e) => { e.stopPropagation(); if (e.shiftKey) c.patchLayer(layer.id, { maskOn: !layer.maskOn }, 'Toggle Mask'); else select(true); }}>
          <Thumb layer={layer} mask />
        </button>
      )}
      {renaming ? (
        <input autoFocus defaultValue={layer.name} aria-label="Layer name" className="flex-1 min-w-0" onClick={(e) => e.stopPropagation()}
          onBlur={(e) => { setRenaming(false); const name = e.target.value.trim(); if (name && name !== layer.name) c.patchLayer(layer.id, { name }, 'Rename Layer'); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = layer.name; e.currentTarget.blur(); } }} />
      ) : <span className="flex-1 truncate" onDoubleClick={() => setRenaming(true)} title="Double-click to rename">{layer.name}</span>}
      <button aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'} title="Lock" onClick={(e) => { e.stopPropagation(); c.patchLayer(layer.id, { locked: !layer.locked }, layer.locked ? 'Unlock' : 'Lock'); }}>
        {layer.locked ? <Lock size={13} /> : <LockOpen size={13} className="opacity-30" />}
      </button>
    </li>
  );
}

function Layers() {
  const doc = useEditor((s) => s.doc)!;
  const layer = activeLayer(doc);
  const icon = 'p-1 rounded hover:bg-s3';
  return (
    <Panel title="Layers">
      <select aria-label="Blend mode" className="w-full" value={layer.blend} disabled={layer.type === 'adjustment'}
        onChange={(e) => { c.patchLayer(layer.id, { blend: e.target.value as BlendMode }, 'Blend Mode'); e.target.blur(); }}>
        {BLEND_MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <Slider wide label="Opacity %" value={Math.round(layer.opacity * 100)} min={0} max={100} onChange={(v) => preview(layer.id, { opacity: v / 100 })} onDone={done('Layer Opacity')} />
      <Slider wide label="Fill %" value={Math.round(layer.fill * 100)} min={0} max={100} onChange={(v) => preview(layer.id, { fill: v / 100 })} onDone={done('Layer Fill')} />
      <ul className="max-h-72 overflow-y-auto">
        {doc.layers.map((l, i) => <LayerRow key={l.id} layer={l} index={i} />).reverse()}
      </ul>
      <div className="flex justify-end gap-1">
        <button className={icon} title="Toggle clipping mask" aria-label="Toggle clipping mask" onClick={c.toggleClip}><ArrowDownRight size={15} /></button>
        <button className={icon} title="Add layer mask" aria-label="Add layer mask" onClick={() => c.addMask()}><SquareDashedBottom size={15} /></button>
        <button className={icon} title="Add adjustment layer" aria-label="Add brightness adjustment layer" onClick={() => c.addAdjustment('brightnessContrast')}><CircleHalfStroke size={15} /></button>
        <button className={icon} title="Duplicate layer" aria-label="Duplicate layer" onClick={c.duplicateLayer}><Copy size={15} /></button>
        <button className={icon} title="Create new layer" aria-label="New layer" onClick={c.newLayer}><Plus size={15} /></button>
        <button className={icon} title="Delete layer" aria-label="Delete layer" onClick={c.deleteLayer}><Trash2 size={15} /></button>
      </div>
    </Panel>
  );
}

function History() {
  const history = useEditor((s) => s.history);
  const index = useEditor((s) => s.index);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }); }, [index, history.length]);
  return (
    <Panel title="History">
      <div className="max-h-48 overflow-y-auto">
        {history.map((h, i) => (
          <button key={i} data-testid="history" ref={i === index ? current : undefined} onClick={() => c.jump(i)}
            className={`block w-full text-left px-2 py-0.5 ${i === index ? 'bg-accent text-white' : i > index ? 'text-neutral-500' : 'hover:bg-s3'}`}>{h.label}</button>
        ))}
      </div>
    </Panel>
  );
}

export default function RightPanels() {
  const ready = useEditor((s) => !!s.doc);
  return (
    // Any panel interaction first finishes an on-canvas edit such as a transform.
    <aside className="w-72 shrink-0 bg-s1 border-l border-black/60 overflow-y-auto" onPointerDownCapture={() => engine.endSession(true)}>
      {ready && <><Properties /><Layers /><History /></>}
    </aside>
  );
}
