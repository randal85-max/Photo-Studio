import { useState } from 'react';

/** Keeps what is being typed until it is a valid value; clamps when editing finishes. */
export default function NumberBox({ label, value, min, max, onChange, onDone, className = 'w-14' }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; onDone?: () => void; className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft.trim() !== '' && Number.isFinite(Number(draft))) {
      const v = Math.min(max, Math.max(min, Math.round(Number(draft))));
      if (v !== value) onChange(v);
    }
    setDraft(null);
    onDone?.();
  };
  return (
    <input type="number" aria-label={label} min={min} max={max} value={draft ?? value} className={className}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const v = Number(text);
        if (text !== '' && Number.isInteger(v) && v >= min && v <= max) onChange(v);
      }}
      onBlur={finish} onKeyDown={(e) => { if (e.key === 'Enter') { if (onDone) e.preventDefault(); finish(); } }} />
  );
}
