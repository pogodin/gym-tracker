import { describe, expect, it } from 'vitest';
import { AUTO_FINISH_AFTER_MS, autoFinishTime, shouldAutoFinish } from './autoFinish';
import { formatCountdown, restRemaining } from './restTimer';

describe('WR-20 auto-finish (fake clock)', () => {
  const t0 = Date.UTC(2026, 11, 20, 10, 0, 0);
  it('keeps a workout open before 20 minutes of inactivity', () => {
    expect(shouldAutoFinish(t0, t0 + AUTO_FINISH_AFTER_MS - 1)).toBe(false);
  });
  it('finishes it after the inactivity window', () => {
    expect(shouldAutoFinish(t0, t0 + AUTO_FINISH_AFTER_MS)).toBe(true);
  });
  it('records the last activity as the finish time', () => {
    expect(autoFinishTime(t0)).toBe(t0);
  });
});

describe('WR-13 countdown', () => {
  it('formats and counts down', () => {
    expect(formatCountdown(180)).toBe('3:00');
    expect(formatCountdown(restRemaining(0, 180, 1500))).toBe('2:59');
    expect(formatCountdown(restRemaining(0, 180, 999_999))).toBe('0:00');
  });
});
