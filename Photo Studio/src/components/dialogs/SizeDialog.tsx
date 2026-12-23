import { useState } from 'react';
import Modal from './Modal';
import { useEditor } from '../../store/editorStore';
import { checkSize } from '../../engine/canvas';
import { reshapeCanvas, resizeImage } from '../../engine/layers';

export default function SizeDialog({ mode }: { mode: 'imageSize' | 'canvasSize' }) {
  const doc = useEditor((s) => s.doc)!;
  const [w, setW] = useState(String(doc.width));
  const [h, setH] = useState(String(doc.height));
  const [lock, setLock] = useState(mode === 'imageSize');
  const [anchor, setAnchor] = useState(4);
  const ratio = doc.width / doc.height;

  const apply = () => {
    const s = useEditor.getState();
    s.openDialog(null);
    const width = Number(w), height = Number(h);
    if (width === doc.width && height === doc.height) return;
    try {
      checkSize(width, height);
      if (mode === 'imageSize') s.commit('Image Size', resizeImage(doc, width, height));
      else {
        const x = Math.round(((doc.width - width) * (anchor % 3)) / 2), y = Math.round(((doc.height - height) * Math.floor(anchor / 3)) / 2);
        s.commit('Canvas Size', reshapeCanvas(doc, x, y, width, height));
      }
    } catch (e) {
      s.notify((e as Error).message);
    }
  };

  return (
    <Modal title={mode === 'imageSize' ? 'Image Size' : 'Canvas Size'} onSubmit={apply}>
      <div className="grid grid-cols-[90px_1fr] items-center gap-2">
        <label htmlFor="sw">Width (px)</label>
        <input id="sw" type="number" min={1} max={16384} required value={w}
          onChange={(e) => { setW(e.target.value); if (lock && +e.target.value > 0) setH(String(Math.max(1, Math.round(+e.target.value / ratio)))); }} />
        <label htmlFor="sh">Height (px)</label>
        <input id="sh" type="number" min={1} max={16384} required value={h}
          onChange={(e) => { setH(e.target.value); if (lock && +e.target.value > 0) setW(String(Math.max(1, Math.round(+e.target.value * ratio)))); }} />
        {mode === 'imageSize' ? (
          <><span /><label className="flex items-center gap-1"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />Keep proportions</label></>
        ) : (
          <><span>Anchor</span>
            <div className="grid grid-cols-3 gap-0.5 w-20">
              {Array.from({ length: 9 }, (_, i) => (
                <button key={i} type="button" aria-label={`Anchor ${i + 1}`} aria-pressed={anchor === i} onClick={() => setAnchor(i)} className={`h-6 rounded-sm border border-s3 ${anchor === i ? 'bg-accent' : 'bg-s1'}`} />
              ))}
            </div></>
        )}
      </div>
    </Modal>
  );
}
