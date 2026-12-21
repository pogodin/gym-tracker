import { useEffect, useRef, useState } from 'react';
import { tid } from './tid';

/**
 * Numeric input that commits on blur/Enter. WR-9: when empty, shows `placeholder` in grey and
 * tapping fills it with that value (selected, so typing replaces it).
 */
export function NumberField({ value, placeholder, onCommit, testId, label, className = '', decimals = true, readOnly }: {
  value: number | null; placeholder?: number | null; onCommit: (v: number | null) => void; testId?: string;
  label: string; className?: string; decimals?: boolean; readOnly?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const ref = useRef<HTMLInputElement>(null);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value === null ? '' : String(value));
  }, [value]);

  const commit = () => {
    focused.current = false;
    const t = text.trim().replace(',', '.');
    const n = t === '' ? null : Number(t);
    const next = n === null || Number.isNaN(n) ? null : Math.max(0, decimals ? n : Math.round(n));
    if (next !== value) onCommit(next);
    else setText(value === null ? '' : String(value));
  };

  return (
    <input
      ref={ref}
      {...(testId ? tid(testId) : {})}
      aria-label={label}
      inputMode={decimals ? 'decimal' : 'numeric'}
      readOnly={readOnly}
      className={`w-full min-w-0 rounded-lg bg-gray-100 px-2 py-2 text-center text-base tabular-nums placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-accent-500 dark:bg-gray-800 ${className}`}
      placeholder={placeholder === null || placeholder === undefined ? '' : String(placeholder)}
      value={text}
      onFocus={(e) => {
        focused.current = true;
        if (text === '' && placeholder !== null && placeholder !== undefined) {
          setText(String(placeholder));
          requestAnimationFrame(() => e.target.select());
        }
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}
