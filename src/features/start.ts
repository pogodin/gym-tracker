import { useNavigate } from 'react-router-dom';
import { useRead } from './data';
import { getActiveWorkout } from '../data/repos/workouts';

/** The "+" action: resume the unfinished workout (WR-8) or pick how to start one. */
export function useStartAction() {
  const navigate = useNavigate();
  const { data: active } = useRead(['active-workout'], getActiveWorkout);
  return () => navigate(active ? '/workout' : '/start');
}
