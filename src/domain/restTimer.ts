// WR-13..WR-15 rest timer rules.
export const DEFAULT_REST_SECONDS = 180;
export const REST_STEP_SECONDS = 15;
export const MIN_REST_SECONDS = 15;
export const MAX_REST_SECONDS = 60 * 60;

/** WR-14: the last value chosen for this exercise, or 3:00 the first time. */
export function restSecondsFor(history: Record<string, number>, exercise: string): number {
  return history[exercise] ?? DEFAULT_REST_SECONDS;
}

/** WR-14: +/- 15 s, kept between 15 s and 60 min. */
export function adjustRest(seconds: number, delta: number): number {
  return Math.min(MAX_REST_SECONDS, Math.max(MIN_REST_SECONDS, seconds + delta));
}

/**
 * WR-14: a rest time typed by the user, in seconds, or null when it is not a time.
 * "2:30" and "2.30" are minutes and seconds. A bare number up to 10 is minutes ("3" = 3:00); a larger one
 * is seconds ("90" = 1:30). The result is kept between 15 s and 60 min.
 */
export function parseRest(text: string): number | null {
  const t = text.trim();
  let seconds: number;
  const parts = /^(\d{1,2})[:.,](\d{1,2})$/.exec(t);
  if (parts) {
    if (Number(parts[2]) > 59) return null;
    seconds = Number(parts[1]) * 60 + Number(parts[2]);
  } else if (/^\d{1,4}$/.test(t)) {
    const n = Number(t);
    seconds = n <= 10 ? n * 60 : n;
  } else {
    return null;
  }
  if (seconds === 0) return null;
  return Math.min(MAX_REST_SECONDS, Math.max(MIN_REST_SECONDS, seconds));
}

/** Countdown text in "m:ss" form, for example "2:59". Never negative. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds left of a rest that started at `startedAt` (ms) for `seconds`. */
export function restRemaining(startedAt: number, seconds: number, now: number): number {
  return Math.max(0, seconds - (now - startedAt) / 1000);
}
