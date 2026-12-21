// WR-13..WR-15: one running rest countdown at a time, with a scheduled notification for background/locked.
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { adjustRest, restRemaining } from '../domain/restTimer';
import { cancelRestAlert, restOverFeedback, scheduleRestAlert } from '../platform/notifications';

interface RestState {
  workoutExerciseId: string | null;
  exerciseId: string | null;
  exerciseName: string;
  startedAt: number;
  seconds: number;
  start(p: { workoutExerciseId: string; exerciseId: string; exerciseName: string; seconds: number }): void;
  /** Returns the new total seconds (to remember for the exercise, WR-14). */
  adjust(delta: number): number;
  /** WR-14: a typed rest time replaces the total; the running countdown keeps its start. */
  setTotal(seconds: number): void;
  stop(): void;
}

export const useRestTimer = create<RestState>((set, get) => ({
  workoutExerciseId: null,
  exerciseId: null,
  exerciseName: '',
  startedAt: 0,
  seconds: 0,
  start: ({ workoutExerciseId, exerciseId, exerciseName, seconds }) => {
    const startedAt = Date.now();
    set({ workoutExerciseId, exerciseId, exerciseName, startedAt, seconds });
    void scheduleRestAlert(new Date(startedAt + seconds * 1000), exerciseName);
  },
  adjust: (delta) => {
    const s = get();
    const seconds = adjustRest(s.seconds, delta);
    set({ seconds });
    if (s.workoutExerciseId) void scheduleRestAlert(new Date(s.startedAt + seconds * 1000), s.exerciseName);
    return seconds;
  },
  setTotal: (seconds) => {
    const s = get();
    set({ seconds });
    if (s.workoutExerciseId) void scheduleRestAlert(new Date(s.startedAt + seconds * 1000), s.exerciseName);
  },
  stop: () => {
    set({ workoutExerciseId: null, exerciseId: null });
    void cancelRestAlert();
  },
}));

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Seconds left on the running timer; fires the in-app alert once when it reaches zero. */
export function useRestRemaining(): number | null {
  const { workoutExerciseId, startedAt, seconds, stop } = useRestTimer();
  const now = useNow(250);
  const remaining = workoutExerciseId ? restRemaining(startedAt, seconds, now) : null;
  useEffect(() => {
    if (remaining === 0) {
      void restOverFeedback();
      // The OS notification already fired if the app was in the background.
      const t = setTimeout(stop, 1500);
      return () => clearTimeout(t);
    }
  }, [remaining, stop]);
  return remaining;
}
