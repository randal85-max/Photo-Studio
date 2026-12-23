import { useState } from 'react';
import Modal from './Modal';
import { hexToRgb, hsbToRgb, rgbToHex, rgbToHsb, type HSB, type RGB } from '../../engine/color';
import { useEditor } from '../../store/editorStore';

const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v || 0));

export default function ColorPickerDialog({ which }: { which: 'fg' | 'bg' }) {
  const state = useEditor();
  const initial = state[which];
  // HSB is the source of truth so hue survives when saturation or brightness reach zero.
  const [hsb, setHsb] = useState<HSB>(() => rgbToHsb(hexToRgb(initial)!));
  const [hexText, setHexText] = useState(initial);
  const rgb = hsbToRgb(hsb);
  const hex = rgbToHex(rgb);

  const fromHsb = (next: HSB) => { setHsb(next); setHexText(rgbToHex(hsbToRgb(next))); };
  const fromRgb = (next: RGB) => { setHsb(rgbToHsb(next)); setHexText(rgbToHex(next)); };
  const pickSB = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!(e.buttons & 1)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    fromHsb({ h: hsb.h, s: clamp(((e.clientX - r.left) / r.width) * 100, 100), b: clamp(100 - ((e.clientY - r.top) / r.height) * 100, 100) });
  };

  return (
    <Modal title={which === 'fg' ? 'Foreground Colour' : 'Background Colour'} onSubmit={() => { state.setColor(which, hex); state.openDialog(null); }}>
      <div className="flex gap-3">
        <div onPointerDown={pickSB} onPointerMove={pickSB} className="relative w-52 h-52 cursor-crosshair touch-none"
          style={{ background: `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hsb.h} 100% 50%))` }}>
          <div className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full border-2 border-white outline outline-black pointer-events-none"
            style={{ left: `${hsb.s}%`, top: `${100 - hsb.b}%` }} />
        </div>
        <div className="w-36 space-y-1.5">
          <div className="h-10 border border-s3" style={{ background: hex }} />
          {(['h', 's', 'b'] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 uppercase">{k}
              <input type="number" className="w-full" min={0} max={k === 'h' ? 359 : 100} value={Math.round(hsb[k])}
                onChange={(e) => fromHsb({ ...hsb, [k]: clamp(+e.target.value, k === 'h' ? 359 : 100) })} />
            </label>
          ))}
          {(['r', 'g', 'b'] as const).map((k) => (
            <label key={'rgb' + k} className="flex items-center gap-2 uppercase">{k}
              <input type="number" className="w-full" min={0} max={255} value={Math.round(rgb[k])}
                onChange={(e) => fromRgb({ ...rgb, [k]: clamp(+e.target.value, 255) })} />
            </label>
          ))}
          <label className="flex items-center gap-2">Hex
            <input className="w-full" value={hexText} maxLength={7}
              onChange={(e) => { setHexText(e.target.value); const v = hexToRgb(e.target.value); if (v) setHsb(rgbToHsb(v)); }} />
          </label>
        </div>
      </div>
      <input aria-label="Hue" type="range" min={0} max={359} value={Math.round(hsb.h)} onChange={(e) => fromHsb({ ...hsb, h: +e.target.value })}
        className="w-full h-3 appearance-none rounded" style={{ background: 'linear-gradient(to right,red,#ff0,lime,cyan,blue,magenta,red)' }} />
    </Modal>
  );
}
