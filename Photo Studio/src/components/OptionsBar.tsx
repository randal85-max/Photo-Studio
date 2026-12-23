import type { ReactNode } from 'react';
import { TOOLS } from '../tools';
import { useEditor, type Options } from '../store/editorStore';
import { commands as c } from '../commands';
import { engine } from '../engine/Engine';
import { CROP_RATIOS } from '../engine/tools/crop';
import { TransformSession } from '../engine/tools/transform';
import { setText } from '../engine/tools/text';
import { activeLayer } from '../engine/layers';
import { FONTS } from '../engine/text';
import Slider from './Slider';
import NumberBox from './NumberBox';

const btn = 'px-2 py-0.5 rounded border border-s3 hover:bg-s3 whitespace-nowrap';

function Select<K extends keyof Options>({ name, label, options }: { name: K; label: string; options: [Options[K] & string, string][] }) {
  const value = useEditor((s) => s.opts[name]) as string;
  const set = useEditor((s) => s.setOpt);
  return (
    <label className="flex items-center gap-1 whitespace-nowrap">{label}
      <select aria-label={label} value={value} onChange={(e) => { set(name, e.target.value as Options[K]); e.target.blur(); }}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function Check({ name, label }: { name: 'contiguous' | 'sampleAll' | 'aligned' | 'autoSelect' | 'shapeFill' | 'shapeStroke'; label: string }) {
  const value = useEditor((s) => s.opts[name]);
  const set = useEditor((s) => s.setOpt);
  return <label className="flex items-center gap-1 whitespace-nowrap"><input type="checkbox" checked={value} onChange={(e) => set(name, e.target.checked)} />{label}</label>;
}

function Num({ name, label, min, max }: { name: 'size' | 'hardness' | 'opacity' | 'flow' | 'tolerance' | 'feather' | 'strokeWidth' | 'sides'; label: string; min: number; max: number }) {
  const value = useEditor((s) => s.opts[name]);
  const set = useEditor((s) => s.setOpt);
  return <Slider label={label} value={value} min={min} max={max} onChange={(v) => { set(name, v); engine.invalidate(); }} />;
}

function TextOptions() {
  const o = useEditor((s) => s.opts);
  const fg = useEditor((s) => s.fg);
  const layer = useEditor((s) => (s.doc ? activeLayer(s.doc) : null));
  const t = layer?.text;
  const state = useEditor.getState();
  const font = t?.font ?? o.font, size = t?.size ?? o.fontSize, bold = t?.bold ?? o.bold, italic = t?.italic ?? o.italic, align = t?.align ?? o.align;
  return (
    <>
      <select aria-label="Font" value={font} onChange={(e) => { state.setOpt('font', e.target.value); setText({ font: e.target.value }); }}>
        {[...new Set([font, ...FONTS])].map((f) => <option key={f}>{f}</option>)}
      </select>
      <label className="flex items-center gap-1">Size
        <NumberBox label="Font size" className="w-16" min={4} max={1000} value={size} onChange={(v) => { state.setOpt('fontSize', v); setText({ size: v }); }} />
      </label>
      <button aria-pressed={bold} className={`${btn} font-bold ${bold ? 'bg-accent' : ''}`} onClick={() => { state.setOpt('bold', !bold); setText({ bold: !bold }); }}>B</button>
      <button aria-pressed={italic} className={`${btn} italic ${italic ? 'bg-accent' : ''}`} onClick={() => { state.setOpt('italic', !italic); setText({ italic: !italic }); }}>I</button>
      <select aria-label="Alignment" value={align} onChange={(e) => { const v = e.target.value as Options['align']; state.setOpt('align', v); setText({ align: v }); }}>
        <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
      </select>
      <label className="flex items-center gap-1">Colour
        <input type="color" aria-label="Text colour" className="w-8 h-6 p-0" value={t?.color ?? fg} onChange={(e) => { state.setColor('fg', e.target.value); if (!state.textEdit) setText({ color: e.target.value }); }} />
      </label>
      <span className="text-neutral-400 whitespace-nowrap">Click to type · Ctrl+Enter to finish</span>
    </>
  );
}

export default function OptionsBar() {
  const id = useEditor((s) => s.tool);
  const fg = useEditor((s) => s.fg);
  const o = useEditor((s) => s.opts);
  const tool = TOOLS.find((t) => t.id === id)!;

  const sessionButtons = (
    <>
      <button className={`${btn} bg-accent`} onClick={() => engine.applySession()}>Apply</button>
      <button className={btn} onClick={() => engine.endSession(false)}>Cancel</button>
    </>
  );
  const selectionOptions = (
    <>
      <Select name="selMode" label="Mode" options={[['new', 'New'], ['add', 'Add (Shift)'], ['subtract', 'Subtract (Alt)'], ['intersect', 'Intersect']]} />
      <Num name="feather" label="Feather" min={0} max={100} />
    </>
  );

  let content: ReactNode;
  switch (id) {
    case 'move':
      content = <><Check name="autoSelect" label="Auto-select layer" /><button className={btn} onClick={() => TransformSession.start()}>Free Transform (Ctrl+T)</button>
        <button className={btn} onClick={() => engine.applySession()}>Apply (Enter)</button><button className={btn} onClick={() => engine.endSession(false)}>Cancel (Esc)</button></>;
      break;
    case 'marquee': content = <><Select name="marquee" label="Shape" options={[['rect', 'Rectangle'], ['ellipse', 'Ellipse']]} />{selectionOptions}</>; break;
    case 'lasso': content = <><Select name="lasso" label="Type" options={[['free', 'Freehand'], ['polygon', 'Polygonal']]} />{selectionOptions}{o.lasso === 'polygon' && <span className="text-neutral-400">Double-click or Enter to close</span>}</>; break;
    case 'wand': content = <><Num name="tolerance" label="Tolerance" min={0} max={255} /><Check name="contiguous" label="Contiguous" /><Check name="sampleAll" label="Sample all layers" />{selectionOptions}</>; break;
    case 'crop':
      content = <><Select name="cropRatio" label="Ratio" options={Object.keys(CROP_RATIOS).map((k) => [k, k === 'free' ? 'Free' : k === 'original' ? 'Original' : k] as [string, string])} />{sessionButtons}</>;
      break;
    case 'eyedropper': content = <span className="text-neutral-400">Click or drag to set the foreground colour: <b className="text-neutral-200 uppercase">{fg}</b></span>; break;
    case 'brush':
    case 'eraser': content = <><Num name="size" label="Size" min={1} max={1000} /><Num name="hardness" label="Hardness" min={0} max={100} /><Num name="opacity" label="Opacity" min={1} max={100} /><Num name="flow" label="Flow" min={1} max={100} /></>; break;
    case 'clone': content = <><Num name="size" label="Size" min={1} max={1000} /><Num name="hardness" label="Hardness" min={0} max={100} /><Num name="opacity" label="Opacity" min={1} max={100} /><Check name="aligned" label="Aligned" /><Check name="sampleAll" label="All layers" /><span className="text-neutral-400">Alt+click: source</span></>; break;
    case 'bucket':
      content = <><Select name="fillMode" label="Tool" options={[['bucket', 'Paint Bucket'], ['gradient', 'Gradient']]} />
        {o.fillMode === 'bucket'
          ? <><Num name="tolerance" label="Tolerance" min={0} max={255} /><Check name="contiguous" label="Contiguous" /><Check name="sampleAll" label="All layers" /></>
          : <><Select name="gradient" label="Style" options={[['linear', 'Linear'], ['radial', 'Radial']]} /><Select name="gradientTo" label="To" options={[['bg', 'Background'], ['transparent', 'Transparent']]} /></>}
        <Num name="opacity" label="Opacity" min={1} max={100} /></>;
      break;
    case 'text': content = <TextOptions />; break;
    case 'shape':
      content = <><Select name="shape" label="Shape" options={[['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line'], ['polygon', 'Polygon']]} />
        {o.shape !== 'line' && <><Check name="shapeFill" label="Fill (foreground)" /><Check name="shapeStroke" label="Stroke" /></>}
        <Num name="strokeWidth" label="Width" min={1} max={200} />{o.shape === 'polygon' && <Num name="sides" label="Sides" min={3} max={12} />}</>;
      break;
    default:
      content = <><button className={btn} onClick={c.zoomIn}>Zoom In</button><button className={btn} onClick={c.zoomOut}>Zoom Out</button>
        <button className={btn} onClick={c.fit}>Fit Screen</button><button className={btn} onClick={c.actualSize}>100%</button>
        <span className="text-neutral-400">{id === 'zoom' ? 'Click to zoom in, Alt+click to zoom out' : 'Drag to pan'}</span></>;
  }

  return (
    <div className="flex items-center gap-3 h-9 shrink-0 px-3 bg-s1 border-b border-black/60 overflow-x-auto overflow-y-hidden">
      <tool.icon size={15} className="shrink-0" />
      <span className="font-semibold whitespace-nowrap">{tool.name}</span>
      <span className="h-5 border-l border-s3" />
      {content}
    </div>
  );
}
