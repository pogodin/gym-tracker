// TP-6: built-in exercise catalogue. Ships with the app, so suggestions work offline.
// How the list and the muscles were chosen: docs/research/exercise-catalogue.md.
import type { ExerciseKind } from './model';

export const MUSCLES = [
  'chest', 'front_delts', 'side_delts', 'rear_delts', 'triceps', 'biceps', 'forearms',
  'lats', 'upper_back', 'traps', 'lower_back', 'abs', 'glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight';

export interface CatalogExercise {
  name: string;
  equipment: Equipment;
  /** Drives WR-11, WR-17 and WR-18, like the type the user picks by hand. */
  kind: ExerciseKind;
  /** Muscles the exercise is done for. */
  primary: Muscle[];
  /** Muscles that work noticeably, but less. */
  secondary: Muscle[];
  /** Other names people type for it. */
  aliases: string[];
}

const KIND: Record<Equipment, ExerciseKind> = {
  barbell: 'barbell', dumbbell: 'dumbbell_machine', machine: 'dumbbell_machine', cable: 'dumbbell_machine', bodyweight: 'bodyweight',
};

const ex = (name: string, equipment: Equipment, primary: Muscle[], secondary: Muscle[] = [], aliases: string[] = [], kind = KIND[equipment]): CatalogExercise =>
  ({ name, equipment, kind, primary, secondary, aliases });

export const EXERCISE_CATALOG: CatalogExercise[] = [
  // Chest
  ex('Bench Press', 'barbell', ['chest'], ['front_delts', 'triceps'], ['Barbell Bench Press', 'Flat Bench Press']),
  ex('Incline Bench Press', 'barbell', ['chest'], ['front_delts', 'triceps'], ['Inclined Bench Press', 'Incline Barbell Press']),
  ex('Dumbbell Bench Press', 'dumbbell', ['chest'], ['front_delts', 'triceps'], ['Dumbbell Chest Press', 'Flat Dumbbell Press']),
  ex('Incline Dumbbell Press', 'dumbbell', ['chest'], ['front_delts', 'triceps'], ['Incline Dumbbell Bench Press', 'Inclined Dumbbell Press']),
  ex('Machine Chest Press', 'machine', ['chest'], ['front_delts', 'triceps'], ['Chest Press', 'Seated Chest Press']),
  ex('Cable Fly', 'cable', ['chest'], ['front_delts'], ['Cable Crossover', 'Cable Chest Fly', 'Standing Cable Fly']),
  ex('Pec Deck', 'machine', ['chest'], ['front_delts'], ['Machine Fly', 'Butterfly', 'Chest Fly Machine']),
  ex('Push-Up', 'bodyweight', ['chest'], ['front_delts', 'triceps'], ['Pushup', 'Press-Up']),
  ex('Dips', 'bodyweight', ['chest', 'triceps'], ['front_delts'], ['Chest Dip', 'Triceps Dip', 'Parallel Bar Dip']),

  // Back
  ex('Deadlift', 'barbell', ['glutes', 'hamstrings', 'lower_back'], ['quads', 'upper_back', 'traps', 'lats', 'forearms'], ['Conventional Deadlift']),
  ex('Barbell Row', 'barbell', ['upper_back', 'lats'], ['biceps', 'rear_delts', 'lower_back'], ['Bent Over Row', 'Pendlay Row']),
  ex('Dumbbell Row', 'dumbbell', ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['One Arm Dumbbell Row', 'Single Arm Row']),
  ex('Seated Cable Row', 'cable', ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Cable Row', 'Low Row']),
  ex('Machine Row', 'machine', ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Seated Row Machine', 'Chest Supported Row']),
  ex('Lat Pulldown', 'cable', ['lats'], ['biceps', 'upper_back'], ['Lat Pull Down', 'Cable Pulldown']),
  ex('Pull-Up', 'bodyweight', ['lats'], ['biceps', 'upper_back'], ['Pullup', 'Wide Grip Pull-Up']),
  ex('Chin-Up', 'bodyweight', ['lats', 'biceps'], ['upper_back'], ['Chinup', 'Underhand Pull-Up']),
  ex('Back Extension', 'bodyweight', ['lower_back'], ['glutes', 'hamstrings'], ['Hyperextension']),
  ex('Dumbbell Shrug', 'dumbbell', ['traps'], ['forearms']),

  // Shoulders
  ex('Overhead Press', 'barbell', ['front_delts'], ['side_delts', 'triceps'], ['OHP', 'Military Press', 'Barbell Shoulder Press', 'Standing Press']),
  ex('Dumbbell Shoulder Press', 'dumbbell', ['front_delts'], ['side_delts', 'triceps'], ['Seated Dumbbell Press', 'Arnold Press']),
  ex('Machine Shoulder Press', 'machine', ['front_delts'], ['side_delts', 'triceps'], ['Shoulder Press Machine']),
  ex('Lateral Raise', 'dumbbell', ['side_delts'], [], ['Dumbbell Lateral Raise', 'Side Lateral Raise', 'Side Raise']),
  ex('Reverse Fly', 'dumbbell', ['rear_delts'], ['upper_back'], ['Rear Delt Fly', 'Bent Over Fly']),
  ex('Face Pull', 'cable', ['rear_delts'], ['upper_back'], ['Cable Face Pull']),

  // Arms
  ex('Barbell Curl', 'barbell', ['biceps'], ['forearms'], ['Barbell Biceps Curl', 'EZ Bar Curl']),
  ex('Dumbbell Curl', 'dumbbell', ['biceps'], ['forearms'], ['Dumbbell Biceps Curl', 'Seated Dumbbell Curl']),
  ex('Hammer Curl', 'dumbbell', ['biceps', 'forearms'], [], ['Dumbbell Hammer Curl']),
  ex('Preacher Curl', 'barbell', ['biceps'], ['forearms'], ['Scott Curl']),
  ex('Close-Grip Bench Press', 'barbell', ['triceps', 'chest'], ['front_delts'], ['Narrow Grip Bench Press']),
  ex('Triceps Pushdown', 'cable', ['triceps'], [], ['Tricep Push Down', 'Rope Pushdown', 'Cable Pushdown']),
  ex('Overhead Triceps Extension', 'dumbbell', ['triceps'], [], ['Dumbbell Triceps Extension']),
  ex('Skull Crusher', 'barbell', ['triceps'], [], ['Lying Triceps Extension']),

  // Legs
  ex('Squat', 'barbell', ['quads', 'glutes'], ['hamstrings', 'lower_back', 'adductors'], ['Back Squat', 'Barbell Squat']),
  ex('Leg Press', 'machine', ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Leg Press Machine']),
  ex('Hack Squat', 'machine', ['quads', 'glutes'], ['hamstrings', 'adductors']),
  ex('Bulgarian Split Squat', 'dumbbell', ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Split Squat']),
  ex('Lunge', 'dumbbell', ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Dumbbell Lunge', 'Walking Lunge', 'Reverse Lunge']),
  ex('Leg Extension', 'machine', ['quads'], [], ['Quad Extension']),
  ex('Romanian Deadlift', 'barbell', ['hamstrings', 'glutes'], ['lower_back', 'forearms'], ['RDL', 'Stiff Leg Deadlift', 'Stiff Legged Deadlift']),
  ex('Lying Leg Curl', 'machine', ['hamstrings'], [], ['Leg Curl', 'Hamstring Curl']),
  ex('Seated Leg Curl', 'machine', ['hamstrings'], [], ['Seated Hamstring Curl']),
  ex('Hip Thrust', 'barbell', ['glutes'], ['hamstrings', 'quads'], ['Barbell Hip Thrust']),
  ex('Hip Abduction', 'machine', ['abductors'], ['glutes'], ['Hip Abductor Machine', 'Abductor Machine']),
  ex('Hip Adduction', 'machine', ['adductors'], [], ['Hip Adductor Machine', 'Adductor Machine', 'Inner Thigh Machine']),
  ex('Standing Calf Raise', 'machine', ['calves'], [], ['Calf Raise']),
  ex('Seated Calf Raise', 'machine', ['calves'], [], ['Seated Calf Machine']),

  // Core
  ex('Crunch', 'bodyweight', ['abs'], [], ['Sit-Up', 'Situp', 'Ab Crunch']),
  ex('Hanging Leg Raise', 'bodyweight', ['abs'], ['forearms'], ['Leg Raise', 'Hanging Knee Raise', 'Captains Chair']),
  ex('Plank', 'bodyweight', ['abs'], [], ['Front Plank'], 'timed'),
];

const SHORT: Record<string, string> = { db: 'dumbbell', bb: 'barbell', tricep: 'triceps', bicep: 'biceps' };

/** Lower-case words without punctuation; "db" and "bb" spelled out. "Push-Up" and "push up" give the same words. */
function words(text: string): string[] {
  return text.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => SHORT[w] ?? w);
}

const singular = (w: string) => (w.length > 2 ? w.replace(/s$/, '') : w);

/** One key per exercise name: word order, case, punctuation and a plural "s" do not matter. */
export function exerciseNameKey(name: string): string {
  return words(name).map(singular).sort().join(' ');
}

const byKey = new Map<string, CatalogExercise>();
for (const e of EXERCISE_CATALOG) for (const n of [e.name, ...e.aliases]) if (!byKey.has(exerciseNameKey(n))) byKey.set(exerciseNameKey(n), e);

/** The catalogue exercise a typed name stands for, by its name or an alias; undefined when unknown. */
export function findInCatalog(name: string): CatalogExercise | undefined {
  return byKey.get(exerciseNameKey(name));
}

/** Every typed word starts a word of the name; a plural "s" is ignored. */
function matches(typed: string[], name: string): boolean {
  const own = words(name);
  return typed.every((t) => own.some((w) => w.startsWith(singular(t))));
}

/** TP-6: catalogue exercises for the typed text; hits on the name come before hits on an alias. */
export function suggestFromCatalog(text: string, limit = 5): CatalogExercise[] {
  const typed = words(text);
  if (!typed.length) return [];
  const exact = findInCatalog(text);
  const rank = (e: CatalogExercise) => {
    if (e === exact) return 0;
    if (matches(typed, e.name)) return words(e.name)[0].startsWith(typed[0]) ? 1 : 2;
    return e.aliases.some((a) => matches(typed, a)) ? 3 : 4;
  };
  return EXERCISE_CATALOG.map((e) => ({ e, r: rank(e) })).filter((x) => x.r < 4)
    .sort((a, b) => a.r - b.r).slice(0, limit).map((x) => x.e);
}
