import { type ReactNode, type FormEvent } from 'react';
import { useEditor } from '../../store/editorStore';

export default function Modal({ title, submit = 'OK', onSubmit, onCancel, children, dim = true }: {
  title: string; submit?: string; onSubmit?: () => void; onCancel?: () => void; children: ReactNode; dim?: boolean;
}) {
  const close = useEditor((s) => s.openDialog);
  const handle = (e: FormEvent) => { e.preventDefault(); onSubmit?.(); };
  return (
    <div className={`fixed inset-0 z-40 flex items-center ${dim ? 'justify-center bg-black/50' : 'justify-end pr-80'}`}>
      <form role="dialog" aria-label={title} onSubmit={handle} className="min-w-80 bg-s2 border border-s3 rounded-lg shadow-2xl">
        <h2 className="px-4 py-2 border-b border-s3 font-semibold">{title}</h2>
        <div className="p-4 space-y-3">{children}</div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-s3">
          <button type="button" className="px-4 py-1 rounded border border-s3 hover:bg-s3" onClick={() => (onCancel ? onCancel() : close(null))}>{onSubmit ? 'Cancel' : 'Close'}</button>
          {onSubmit && <button type="submit" autoFocus className="px-4 py-1 rounded bg-accent text-white">{submit}</button>}
        </div>
      </form>
    </div>
  );
}
