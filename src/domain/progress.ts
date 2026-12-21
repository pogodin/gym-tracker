// PR-2, PR-3: analytics periods and the summary shown on a chart card. Pure, no I/O.
const DAY_MS = 86_400_000;

/** PR-2: the periods offered on the Analytics screen. `days: 0` means no lower bound. */
export const PERIODS = [
  { id: 'week', label: 'Week', days: 7 }, { id: 'month', label: 'Month', days: 30 }, { id: '3m', label: '3M', days: 91 },
  { id: '6m', label: '6M', days: 182 }, { id: '1y', label: '1Y', days: 365 }, { id: 'max', label: 'Max', days: 0 },
] as const;

export type PeriodId = (typeof PERIODS)[number]['id'];

/** PR-2: earliest timestamp (ms) included in a period ending at `now`; 0 for Max. */
export function periodStart(period: PeriodId, now: number): number {
  const days = PERIODS.find((p) => p.id === period)!.days;
  return days ? now - days * DAY_MS : 0;
}

/**
 * PR-3: current best (the latest point) and the change from the first to the latest point
 * of the period, rounded to 0.1. `values` are oldest first, already in the user's unit.
 */
export function periodSummary(values: number[]): { current: number | null; change: number } {
  if (values.length === 0) return { current: null, change: 0 };
  const current = values[values.length - 1];
  return { current, change: values.length > 1 ? Math.round((current - values[0]) * 10) / 10 : 0 };
}
