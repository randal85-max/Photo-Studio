import { useEffect } from 'react';
import { useEditor } from '../store/editorStore';
import { APP_NAME, CREDIT } from '../brand';

export default function StatusBar() {
  const zoom = useEditor((s) => s.zoom);
  const width = useEditor((s) => s.doc?.width);
  const height = useEditor((s) => s.doc?.height);
  const notice = useEditor((s) => s.notice);
  const notify = useEditor((s) => s.notify);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => notify(''), 6000);
    return () => clearTimeout(t);
  }, [notice, notify]);
  return (
    <div className="flex items-center gap-4 h-6 px-3 bg-s2 border-t border-black/60 text-[11px] text-neutral-400">
      <span id="zoom" className="w-14 text-neutral-200">{(zoom * 100).toFixed(zoom < 0.1 ? 1 : 0)}%</span>
      {width && <span>{width} × {height} px</span>}
      <span role="status" className="flex-1 truncate text-amber-300">{notice}</span>
      <span>{APP_NAME} · {CREDIT}</span>
    </div>
  );
}
