import { useState } from 'react';
import Modal from './Modal';
import { exportImage, run, type ExportFormat } from '../../engine/documentIO';
import { useEditor } from '../../store/editorStore';

export default function ExportDialog() {
  const openDialog = useEditor((s) => s.openDialog);
  const [format, setFormat] = useState<ExportFormat>('png');
  const [quality, setQuality] = useState(92);
  return (
    <Modal title="Export Image" submit="Export" onSubmit={() => { openDialog(null); run(() => exportImage(format, quality / 100)); }}>
      <div className="grid grid-cols-[70px_1fr] items-center gap-2">
        <label htmlFor="f">Format</label>
        <select id="f" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
          <option value="png">PNG (keeps transparency)</option><option value="jpeg">JPG</option><option value="webp">WEBP</option>
        </select>
        {format !== 'png' && (
          <>
            <label htmlFor="q">Quality</label>
            <span className="flex gap-2"><input id="q" type="range" min={10} max={100} value={quality} className="flex-1" onChange={(e) => setQuality(Number(e.target.value))} />{quality}%</span>
          </>
        )}
      </div>
      {format === 'jpeg' && <p className="text-neutral-400">Transparent areas are filled with white.</p>}
    </Modal>
  );
}
