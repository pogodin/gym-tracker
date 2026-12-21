import { fromGrams, type WeightUnit } from '../../domain/units';

export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const fmtShortDate = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** "135 × 8", "BW × 12", "45 s" */
export function fmtSet(s: { weightG: number | null; reps: number | null; durationS: number | null }, unit: WeightUnit): string {
  if (s.durationS) return `${s.durationS} s`;
  const w = s.weightG === null ? null : fromGrams(s.weightG, unit);
  if (w === null && s.reps === null) return '';
  return `${w ?? 'BW'} × ${s.reps ?? '–'}`;
}
