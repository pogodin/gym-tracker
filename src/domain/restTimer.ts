// WR-13..WR-15 rest timer rules.
export const DEFAULT_REST_SECONDS = 180;
export const REST_STEP_SECONDS = 15;
export const MIN_REST_SECONDS = 15;

/** WR-14: the last value chosen for this exercise, or 3:00 the first time. */
export function restSecondsFor(history: Record<string, number>, exercise: string): number {
  return history[exercise] ?? DEFAULT_REST_SECONDS;
}

/** WR-14: +/- 15 s, never below 15 s. */
export function adjustRest(seconds: number, delta: number): number {
  return Math.max(MIN_REST_SECONDS, seconds + delta);
}

/** "2:59" style countdown text. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds left of a rest that started at `startedAt` (ms) for `seconds`. */
export function restRemaining(startedAt: number, seconds: number, now: number): number {
  return Math.max(0, seconds - (now - startedAt) / 1000);
}
