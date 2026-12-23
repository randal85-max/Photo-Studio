import NumberBox from './NumberBox';

/** Range input with a number box. `onChange` previews; `onDone` records one history step. */
export default function Slider({ label, value, min, max, onChange, onDone, wide }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; onDone?: () => void; wide?: boolean;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v))));
  return (
    <label className={`flex items-center gap-2 ${wide ? 'w-full' : ''}`}>
      <span className={wide ? 'w-24 shrink-0' : 'whitespace-nowrap'}>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} value={value} className={wide ? 'flex-1 min-w-0' : 'w-24'}
        onChange={(e) => set(Number(e.target.value))} onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone} />
      <NumberBox label={`${label} value`} value={value} min={min} max={max} onChange={set} onDone={onDone} />
    </label>
  );
}
