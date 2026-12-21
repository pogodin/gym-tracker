import { useEffect, type ReactNode } from 'react';
import { tid } from './tid';

/** Bottom sheet / dialog. Closes on backdrop tap. */
export function Sheet({ open, onClose, title, children, testId }: {
  open: boolean; onClose: () => void; title?: string; children: ReactNode; testId?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        {...(testId ? tid(testId) : {})}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl dark:bg-gray-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {title && <h2 className="mb-3 text-lg font-semibold">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Confirm({ open, title, message, confirmLabel, cancelLabel = 'Keep', danger, onConfirm, onCancel }: {
  open: boolean; title: string; message?: string; confirmLabel: string; cancelLabel?: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel} title={title}>
      {message && <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">{message}</p>}
      <div className="flex gap-2">
        <button className="flex-1 rounded-xl bg-gray-100 py-3 font-medium dark:bg-gray-800" onClick={onCancel}>{cancelLabel}</button>
        <button className={`flex-1 rounded-xl py-3 font-semibold text-white ${danger ? 'bg-red-600' : 'bg-accent-600'}`} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Sheet>
  );
}
