import { useEffect, useRef, useState } from 'react';
import { tid } from './tid';

/** What the field showed when the user entered it: its value, and the grey suggestion. */
export interface FieldStart { value: number | null; suggested: number | null }

/**
 * Numeric input. WR-22: `onDraft` gets every value the moment it is in the field, so that the caller can
 * store it; the phone may close the app before the field is left. `onCommit` follows on blur/Enter.
 * WR-9: when empty, shows `placeholder` in grey and tapping fills it with that value (selected, so
 * typing replaces it).
 */
export function NumberField({ value, placeholder, onCommit, onDraft, testId, label, className = '', decimals = true, readOnly }: {
  value: number | null; placeholder?: number | null;
  /** The user left the field after changing it. */
  onCommit: (v: number | null, start: FieldStart) => void;
  /** Called on every keystroke, and when a tap fills in the placeholder. */
  onDraft: (v: number | null, start: FieldStart) => void; testId?: string;
  label: string; className?: string; decimals?: boolean; readOnly?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const ref = useRef<HTMLInputElement>(null);
  const focused = useRef(false);
  const selectPending = useRef(false);
  // `value` may already be the draft when the field is left (a sync re-reads the data), so whether
  // there is something to commit is remembered here.
  const start = useRef<FieldStart>({ value: null, suggested: null });
  const draft = useRef<{ value: number | null } | null>(null);

  useEffect(() => {
    if (!focused.current) setText(value === null ? '' : String(value));
  }, [value]);

  const parse = (raw: string) => {
    const t = raw.trim().replace(',', '.');
    const n = t === '' ? null : Number(t);
    return n === null || Number.isNaN(n) ? null : Math.max(0, decimals ? n : Math.round(n));
  };

  const change = (raw: string) => {
    setText(raw);
    const next = parse(raw);
    draft.current = { value: next };
    onDraft(next, start.current);
  };

  const commit = () => {
    focused.current = false;
    const changed = draft.current;
    draft.current = null;
    if (changed) onCommit(changed.value, start.current);
    const shown = changed ? changed.value : value;
    setText(shown === null ? '' : String(shown));
  };

  // Android's back button leaves the screen without a blur event.
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; });
  useEffect(() => () => { if (draft.current) commitRef.current(); }, []);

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
        start.current = { value, suggested: placeholder ?? null };
        // Select the whole value, so typing replaces it instead of being inserted at the tap point.
        // The tap that focused the field may move the caret afterwards, so select again on its
        // pointer-up and on the next frame, unless the user has already typed.
        selectPending.current = true;
        const input = e.target;
        if (text === '' && placeholder !== null && placeholder !== undefined) change(String(placeholder));
        else input.select();
        requestAnimationFrame(() => { if (selectPending.current && document.activeElement === input) input.select(); });
      }}
      onPointerUp={(e) => {
        if (!selectPending.current) return;
        e.preventDefault();
        e.currentTarget.select();
      }}
      onKeyDownCapture={() => { selectPending.current = false; }}
      onChange={(e) => { selectPending.current = false; change(e.target.value); }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}
