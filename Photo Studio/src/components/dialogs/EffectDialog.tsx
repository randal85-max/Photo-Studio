import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Slider from '../Slider';
import { useEditor } from '../../store/editorStore';
import { engine } from '../../engine/Engine';
import { applyAdjustment } from '../../engine/adjust';
import { runFilter } from '../../engine/filters';
import { createCanvas, ctx2d, reframe } from '../../engine/canvas';
import { activeLayer, updateLayer } from '../../engine/layers';
import { blocked } from '../../engine/tools/paint';
import { ADJUSTMENTS, type AdjustType, type Doc, type Layer } from '../../engine/types';

type Effect = AdjustType | 'blur' | 'sharpen';

const FILTERS = {
  blur: { label: 'Gaussian Blur', params: [['radius', 'Radius (px)', 1, 100, 4]] },
  sharpen: { label: 'Sharpen', params: [['amount', 'Amount %', 1, 300, 80]] },
} as const;

/** Is every pixel solid? Such layers blur with repeated edges instead of fading at the border. */
function opaque(data: Uint8ClampedArray) {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
  return true;
}

async function compute(doc: Doc, layer: Layer, effect: Effect, values: Record<string, number>) {
  const src = layer.canvas!;
  let base = src, x = layer.x, y = layer.y;
  if (effect === 'blur' && !opaque(ctx2d(src).getImageData(0, 0, src.width, src.height).data)) {
    const pad = Math.ceil(values.radius * 3);
    x -= pad; y -= pad;
    base = reframe(src, layer.x, layer.y, { x, y, w: src.width + pad * 2, h: src.height + pad * 2 });
  }
  let image = ctx2d(base).getImageData(0, 0, base.width, base.height);
  if (effect === 'blur') image = await runFilter('blur', image, values.radius);
  else if (effect === 'sharpen') image = await runFilter('sharpen', image, values.amount / 100);
  else applyAdjustment(image.data, { type: effect, values });
  let out = createCanvas(base.width, base.height);
  ctx2d(out).putImageData(image, 0, 0);

  if (doc.selection) {
    // Blend original and result by selection strength.
    ctx2d(out).globalCompositeOperation = 'destination-in';
    ctx2d(out).drawImage(doc.selection.mask, -x, -y);
    const mixed = createCanvas(base.width, base.height);
    const m = ctx2d(mixed);
    m.drawImage(base, 0, 0);
    m.globalCompositeOperation = 'destination-out';
    m.drawImage(doc.selection.mask, -x, -y);
    m.globalCompositeOperation = 'lighter';
    m.drawImage(out, 0, 0);
    out = mixed;
  }
  return { canvas: out, x, y };
}

export default function EffectDialog({ effect }: { effect: Effect }) {
  const def = effect === 'blur' || effect === 'sharpen' ? FILTERS[effect] : ADJUSTMENTS[effect];
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(def.params.map((p) => [p[0], p[4]])));
  const [working, setWorking] = useState(false);
  const original = useRef<{ doc: Doc; layer: Layer } | null>(null);
  const latest = useRef<Promise<void>>(Promise.resolve());
  const token = useRef(0);
  const closed = useRef(false);

  const close = () => { closed.current = true; engine.session = null; useEditor.getState().openDialog(null); };
  const cancel = () => { close(); useEditor.getState().revert(); };

  useEffect(() => {
    const s = useEditor.getState();
    const doc = original.current?.doc ?? s.doc!;
    const layer = activeLayer(doc);
    const why = layer.type === 'adjustment' ? 'Select a pixel layer first.' : blocked(layer, false);
    if (why) { s.notify(why); s.openDialog(null); return; }
    original.current = { doc, layer };
    closed.current = false;
    engine.session = { commit: () => {}, cancel: () => { closed.current = true; useEditor.getState().revert(); } };
  }, []);

  useEffect(() => {
    const from = original.current;
    if (!from) return;
    const mine = ++token.current;
    setWorking(true);
    // Debounce so dragging a slider does not queue a filter per tick.
    latest.current = new Promise<void>((resolve) => setTimeout(resolve, 60)).then(async () => {
      if (mine !== token.current || closed.current) return;
      const result = await compute(from.doc, from.layer, effect, values);
      if (mine !== token.current || closed.current) return;
      useEditor.getState().preview(updateLayer(from.doc, from.layer.id, result));
      setWorking(false);
    }).catch((e: Error) => { useEditor.getState().notify(e.message); cancel(); });
  }, [values]);

  const ok = async () => {
    useEditor.setState({ busy: `Applying ${def.label}…` });
    try {
      await latest.current;
      if (!closed.current) { close(); useEditor.getState().commit(def.label); }
    } finally {
      useEditor.setState({ busy: '' });
    }
  };

  return (
    <Modal title={def.label} onSubmit={ok} onCancel={cancel} dim={false}>
      {def.params.map(([key, label, min, max]) => (
        <Slider key={key} wide label={label} min={min} max={max} value={values[key]} onChange={(v) => setValues((old) => ({ ...old, [key]: v }))} />
      ))}
      <p className="text-neutral-400 h-4">{working ? 'Updating preview…' : 'Live preview on the canvas.'}</p>
    </Modal>
  );
}
