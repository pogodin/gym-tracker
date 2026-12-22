import { useEffect, useRef, useState } from 'react';
import { tid } from './tid';

/**
 * Numeric input that commits on blur/Enter. WR-9: when empty, shows `placeholder` in grey and
 * tapping fills it with that value (selected, so typing replaces it), unless `fillOnFocus` is false:
 * then only typing enters a value.
 */
export function NumberField({ value, placeholder, onCommit, onDraft, testId, label, className = '', decimals = true, readOnly, fillOnFocus = true }: {
  value: number | null; placeholder?: number | null; onCommit: (v: number | null) => void;
  /** Called on every keystroke with the parsed value, before the field commits on blur. */
  onDraft?: (v: number | null) => void; testId?: string;
  label: string; className?: string; decimals?: boolean; readOnly?: boolean; fillOnFocus?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const ref = useRef<HTMLInputElement>(null);
  const focused = useRef(false);
  const selectPending = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value === null ? '' : String(value));
  }, [value]);

  const parse = (raw: string) => {
    const t = raw.trim().replace(',', '.');
    const n = t === '' ? null : Number(t);
    return n === null || Number.isNaN(n) ? null : Math.max(0, decimals ? n : Math.round(n));
  };

  const commit = () => {
    focused.current = false;
    const next = parse(text);
    if (next !== value) onCommit(next);
    else setText(value === null ? '' : String(value));
  };

  return (
    <input
      ref={ref}
      {...(testId ? tid(testId) : {})}
      aria-label={label}
      enterKeyHint="done"
      inputMode={decimals ? 'decimal' : 'numeric'}
      readOnly={readOnly}
      className={`w-full min-w-0 rounded-lg bg-gray-100 px-2 py-2 text-center text-base tabular-nums placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-accent-500 dark:bg-gray-800 ${className}`}
      placeholder={placeholder === null || placeholder === undefined ? '' : String(placeholder)}
      value={text}
      onFocus={(e) => {
        focused.current = true;
        // Select the whole value, so typing replaces it instead of being inserted at the tap point.
        // The tap that focused the field may move the caret afterwards, so select again on its
        // pointer-up and on the next frame, unless the user has already typed.
        selectPending.current = true;
        const input = e.target;
        if (fillOnFocus && text === '' && placeholder !== null && placeholder !== undefined) setText(String(placeholder));
        else input.select();
        requestAnimationFrame(() => { if (selectPending.current && document.activeElement === input) input.select(); });
      }}
      onPointerUp={(e) => {
        if (!selectPending.current) return;
        e.preventDefault();
        e.currentTarget.select();
      }}
      onKeyDownCapture={() => { selectPending.current = false; }}
      onChange={(e) => { selectPending.current = false; setText(e.target.value); onDraft?.(parse(e.target.value)); }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}
