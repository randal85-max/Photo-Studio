import { useState } from 'react';
import Modal from './Modal';
import { newDocument } from '../../engine/documentIO';
import { useEditor } from '../../store/editorStore';

const PRESETS: [string, number, number][] = [
  ['Full HD', 1920, 1080], ['Instagram Square', 1080, 1080], ['A4 @ 300 dpi', 2480, 3508], ['4K UHD', 3840, 2160], ['Web Banner', 1200, 628],
];

export default function NewDocumentDialog() {
  const { openDialog, bg, notify } = useEditor();
  const [name, setName] = useState('Untitled');
  const [w, setW] = useState('1920');
  const [h, setH] = useState('1080');
  const [fill, setFill] = useState('white');
  const create = () => {
    try {
      newDocument(name, Number(w), Number(h), fill === 'white' ? '#ffffff' : fill === 'bg' ? bg : null);
      openDialog(null);
    } catch (e) {
      notify((e as Error).message);
      openDialog(null);
    }
  };
  return (
    <Modal title="New Canvas" submit="Create" onSubmit={create}>
      <div className="grid grid-cols-[90px_1fr] items-center gap-2">
        <label htmlFor="n">Name</label><input id="n" value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="p">Preset</label>
        <select id="p" onChange={(e) => { const p = PRESETS[Number(e.target.value)]; if (p) { setW(String(p[1])); setH(String(p[2])); } }}>
          {PRESETS.map((p, i) => <option key={p[0]} value={i}>{p[0]} ({p[1]}×{p[2]})</option>)}
        </select>
        <label htmlFor="w">Width (px)</label><input id="w" type="number" min={1} max={16384} required value={w} onChange={(e) => setW(e.target.value)} />
        <label htmlFor="h">Height (px)</label><input id="h" type="number" min={1} max={16384} required value={h} onChange={(e) => setH(e.target.value)} />
        <label htmlFor="b">Background</label>
        <select id="b" value={fill} onChange={(e) => setFill(e.target.value)}>
          <option value="white">White</option><option value="bg">Background colour</option><option value="none">Transparent</option>
        </select>
      </div>
    </Modal>
  );
}
