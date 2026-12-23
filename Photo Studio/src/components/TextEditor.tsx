import { useEditor } from '../store/editorStore';
import { engine } from '../engine/Engine';
import { setText } from '../engine/tools/text';

export default function TextEditor() {
  const edit = useEditor((s) => s.textEdit);
  const text = useEditor((s) => s.doc?.layers.find((l) => l.id === s.textEdit?.id)?.text?.text);
  if (!edit) return null;
  const { w, h } = engine.size;
  return (
    <div className="absolute z-20 w-60 p-2 bg-s2 border border-accent rounded shadow-xl"
      style={{ left: Math.max(20, Math.min(edit.x, w - 250)), top: Math.max(20, Math.min(edit.y + 40, h - 140)) }}>
      <textarea key={edit.id} autoFocus aria-label="Layer text" rows={3} value={text ?? ''} placeholder="Type here…"
        className="w-full resize-none bg-s0 border border-s3 rounded p-1 outline-none"
        onChange={(e) => setText({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.stopPropagation(); engine.endSession(false); }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); engine.endSession(true); }
        }} />
      <div className="flex justify-end gap-2 mt-1">
        <button className="px-2 rounded border border-s3" onClick={() => engine.endSession(false)}>Cancel</button>
        <button className="px-2 rounded bg-accent text-white" onClick={() => engine.endSession(true)}>Done</button>
      </div>
    </div>
  );
}
