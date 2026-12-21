import { useNavigate } from 'react-router-dom';
import { useRead } from './data';
import { getActiveWorkout } from '../data/repos/workouts';

/** The "+" action: resume the unfinished workout (WR-8) or pick how to start one. */
export function useStartAction() {
  const navigate = useNavigate();
  const { data: active } = useRead(['active-workout'], getActiveWorkout);
  return () => navigate(active ? '/workout' : '/start');
}

/**
 * WR-8: when the app opens on its home screen and a workout is unfinished, show the workout.
 * A deep link to another screen is left alone; "+" resumes from anywhere (useStartAction).
 */
export function shouldResumeOnOpen(pathname: string, hasActiveWorkout: boolean): boolean {
  return hasActiveWorkout && pathname === '/';
}
