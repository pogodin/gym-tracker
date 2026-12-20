// WR-20: a workout with no activity for 20 minutes is finished automatically.
export const AUTO_FINISH_AFTER_MS = 20 * 60 * 1000;

export function shouldAutoFinish(lastActivityAt: number, now: number): boolean {
  return now - lastActivityAt >= AUTO_FINISH_AFTER_MS;
}

/** The finish time recorded for an auto-finished workout: its last activity, not "now". */
export function autoFinishTime(lastActivityAt: number): number {
  return lastActivityAt;
}
