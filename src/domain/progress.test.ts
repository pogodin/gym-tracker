import { describe, expect, it } from 'vitest';
import { PERIODS, periodStart, periodSummary } from './progress';
import { isDark } from './theme';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 21, 12);

describe('analytics periods (PR-2)', () => {
  it('PR-2 offers Week, Month, 3M, 6M, 1Y, Max in that order', () => {
    expect(PERIODS.map((p) => p.label)).toEqual(['Week', 'Month', '3M', '6M', '1Y', 'Max']);
  });

  it('PR-2 each period starts the right number of days back; Max has no lower bound', () => {
    expect(periodStart('week', NOW)).toBe(NOW - 7 * DAY);
    expect(periodStart('month', NOW)).toBe(NOW - 30 * DAY);
    expect(periodStart('3m', NOW)).toBe(NOW - 91 * DAY);
    expect(periodStart('6m', NOW)).toBe(NOW - 182 * DAY);
    expect(periodStart('1y', NOW)).toBe(NOW - 365 * DAY);
    expect(periodStart('max', NOW)).toBe(0);
  });
});

describe('chart card summary (PR-3)', () => {
  it('PR-3 current best is the latest point; change is latest minus first', () => {
    expect(periodSummary([135, 140, 155])).toEqual({ current: 155, change: 20 });
  });

  it('PR-3 a drop is negative and rounded to 0.1', () => {
    expect(periodSummary([62.5, 60.3])).toEqual({ current: 60.3, change: -2.2 });
  });

  it('PR-3 one point has no change; no points has no current best', () => {
    expect(periodSummary([135])).toEqual({ current: 135, change: 0 });
    expect(periodSummary([])).toEqual({ current: null, change: 0 });
  });
});

describe('theme (AC-4)', () => {
  it('AC-4 light and dark ignore the phone; system follows it', () => {
    expect(isDark('light', true)).toBe(false);
    expect(isDark('dark', false)).toBe(true);
    expect(isDark('system', true)).toBe(true);
    expect(isDark('system', false)).toBe(false);
  });
});
