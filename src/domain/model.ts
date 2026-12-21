// Plain data types shared by data, features and UI. Weights in grams (AC-3), times in ms.
export type ExerciseKind = 'barbell' | 'dumbbell_machine' | 'bodyweight' | 'timed';

export const EXERCISE_KINDS: { kind: ExerciseKind; label: string }[] = [
  { kind: 'barbell', label: 'Barbell' },
  { kind: 'dumbbell_machine', label: 'Dumbbell / machine' },
  { kind: 'bodyweight', label: 'Bodyweight' },
  { kind: 'timed', label: 'Timed' },
];

export interface Exercise {
  id: string;
  name: string;
  kind: ExerciseKind;
  restSeconds: number;
}

export interface Template {
  id: string;
  versionId: string;
  versionNo: number;
  name: string;
  exercises: Exercise[];
  updatedAt: number;
  deletedAt: number | null;
}

export interface TemplateVersion {
  id: string;
  versionNo: number;
  name: string;
  exerciseNames: string[];
  changeNote: string | null;
  createdAt: number;
}

export interface WorkoutSet {
  id: string;
  setNumber: number;
  isWarmup: boolean;
  weightG: number | null;
  reps: number | null;
  durationS: number | null;
  done: boolean;
}

export interface WorkoutExercise {
  id: string;
  position: number;
  exercise: Exercise;
  sets: WorkoutSet[];
}

export type FinishReason = 'user' | 'auto_inactive';
export type TrashReason = 'deleted' | 'cancelled';

export interface Workout {
  id: string;
  templateId: string | null;
  templateVersionId: string | null;
  templateName: string | null;
  startedAt: number;
  finishedAt: number | null;
  finishReason: FinishReason | null;
  lastActivityAt: number;
  trashReason: TrashReason | null;
  editCount: number;
  deletedAt: number | null;
  exercises: WorkoutExercise[];
}

/** Snapshot of a workout's content, stored in workout_version (HI-3). */
export interface WorkoutSnapshot {
  startedAt: number;
  finishedAt: number | null;
  exercises: { exerciseId: string; sets: Omit<WorkoutSet, 'id'>[] }[];
}
