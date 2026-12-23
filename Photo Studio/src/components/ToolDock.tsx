import { ArrowUpDown, RotateCcw } from 'lucide-react';
import { TOOLS } from '../tools';
import { useEditor } from '../store/editorStore';

export default function ToolDock() {
  const { tool, setTool, fg, bg, openDialog, swapColors, resetColors } = useEditor();
  return (
    <div className="w-[68px] bg-s1 border-r border-black/60 flex flex-col items-center py-2 overflow-y-auto">
      <div className="grid grid-cols-2 gap-0.5">
        {TOOLS.map((t) => (
          <button key={t.id} aria-label={t.name} title={`${t.name} (${t.key})`} onClick={() => setTool(t.id)}
            className={`w-8 h-8 grid place-items-center rounded ${tool === t.id ? 'bg-accent text-white' : 'hover:bg-s3'}`}>
            <t.icon size={16} />
          </button>
        ))}
      </div>
      <div className="relative w-12 h-12 mt-4 shrink-0">
        <button title="Background colour" onClick={() => openDialog('bg')} className="absolute right-0 bottom-0 w-8 h-8 border-2 border-neutral-300" style={{ background: bg }} />
        <button title="Foreground colour" onClick={() => openDialog('fg')} className="absolute left-0 top-0 w-8 h-8 border-2 border-neutral-300" style={{ background: fg }} />
      </div>
      <div className="flex gap-3 mt-1">
        <button title="Default colours (D)" onClick={resetColors}><RotateCcw size={13} /></button>
        <button title="Swap colours (X)" onClick={swapColors}><ArrowUpDown size={13} /></button>
      </div>
    </div>
  );
}
