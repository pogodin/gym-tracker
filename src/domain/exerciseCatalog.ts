// TP-6: built-in exercise catalogue. Ships with the app, so suggestions work offline.
// How the list and the muscles were chosen: docs/research/exercise-catalogue.md.
import type { ExerciseKind } from './model';

export const MUSCLES = [
  'chest', 'front_delts', 'side_delts', 'rear_delts', 'triceps', 'biceps', 'forearms',
  'lats', 'upper_back', 'traps', 'lower_back', 'abs', 'glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'kettlebell';

export interface CatalogExercise {
  name: string;
  equipment: Equipment;
  /** Drives WR-11, WR-17 and WR-18, like the type the user picks by hand. */
  kind: ExerciseKind;
  /** How often people do it: sets logged in Fitbod, in hundreds of thousands, at least 1. Only orders suggestions. */
  popularity: number;
  /** Muscles the exercise is done for. */
  primary: Muscle[];
  /** Muscles that work noticeably, but less. */
  secondary: Muscle[];
  /** Other names people type for it. */
  aliases: string[];
}

const KIND: Record<Equipment, ExerciseKind> = {
  barbell: 'barbell', dumbbell: 'dumbbell_machine', machine: 'dumbbell_machine', cable: 'dumbbell_machine', kettlebell: 'dumbbell_machine', bodyweight: 'bodyweight',
};

const ex = (name: string, equipment: Equipment, popularity: number, primary: Muscle[], secondary: Muscle[] = [], aliases: string[] = [], kind = KIND[equipment]): CatalogExercise =>
  ({ name, equipment, kind, popularity, primary, secondary, aliases });

export const EXERCISE_CATALOG: CatalogExercise[] = [
  // Chest
  ex('Bench Press', 'barbell', 87, ['chest'], ['front_delts', 'triceps'], ['Barbell Bench Press', 'Flat Bench Press']),
  ex('Incline Bench Press', 'barbell', 40, ['chest'], ['front_delts', 'triceps'], ['Inclined Bench Press', 'Incline Barbell Press']),
  ex('Decline Bench Press', 'barbell', 12, ['chest'], ['triceps', 'front_delts'], ['Decline Barbell Press']),
  ex('Dumbbell Bench Press', 'dumbbell', 100, ['chest'], ['front_delts', 'triceps'], ['Dumbbell Chest Press', 'Flat Dumbbell Press']),
  ex('Incline Dumbbell Press', 'dumbbell', 51, ['chest'], ['front_delts', 'triceps'], ['Incline Dumbbell Bench Press', 'Inclined Dumbbell Press']),
  ex('Decline Dumbbell Press', 'dumbbell', 7, ['chest'], ['triceps', 'front_delts'], ['Decline Dumbbell Bench Press']),
  ex('Machine Chest Press', 'machine', 21, ['chest'], ['front_delts', 'triceps'], ['Chest Press', 'Seated Chest Press', 'Machine Bench Press']),
  ex('Incline Machine Chest Press', 'machine', 14, ['chest'], ['front_delts', 'triceps'], ['Incline Chest Press']),
  ex('Decline Machine Chest Press', 'machine', 9, ['chest'], ['triceps', 'front_delts'], ['Decline Chest Press']),
  ex('Smith Machine Bench Press', 'machine', 11, ['chest'], ['front_delts', 'triceps'], ['Smith Bench Press']),
  ex('Smith Machine Incline Bench Press', 'machine', 9, ['chest'], ['front_delts', 'triceps'], ['Smith Incline Press']),
  ex('Cable Chest Press', 'cable', 5, ['chest'], ['front_delts', 'triceps'], ['Standing Cable Press']),
  ex('Dumbbell Fly', 'dumbbell', 77, ['chest'], ['front_delts'], ['Dumbbell Chest Fly', 'Flat Dumbbell Fly', 'Dumbbell Flye']),
  ex('Incline Dumbbell Fly', 'dumbbell', 14, ['chest'], ['front_delts'], ['Incline Fly']),
  ex('Cable Fly', 'cable', 31, ['chest'], ['front_delts'], ['Cable Crossover', 'Cable Chest Fly', 'Standing Cable Fly']),
  ex('Low Cable Fly', 'cable', 11, ['chest'], ['front_delts'], ['Low To High Cable Fly']),
  ex('Pec Deck', 'machine', 37, ['chest'], ['front_delts'], ['Machine Fly', 'Butterfly', 'Chest Fly Machine']),
  ex('Dumbbell Pullover', 'dumbbell', 1, ['chest', 'lats'], ['triceps'], ['Pullover']),
  ex('Dumbbell Squeeze Press', 'dumbbell', 14, ['chest'], ['triceps', 'front_delts'], ['Hex Press']),
  ex('Floor Press', 'barbell', 5, ['chest', 'triceps'], ['front_delts'], ['Barbell Floor Press']),
  ex('Dumbbell Floor Press', 'dumbbell', 13, ['chest', 'triceps'], ['front_delts']),
  ex('Push-Up', 'bodyweight', 67, ['chest'], ['front_delts', 'triceps'], ['Pushup', 'Press-Up']),
  ex('Knee Push-Up', 'bodyweight', 22, ['chest'], ['front_delts', 'triceps'], ['Knee Pushup', 'Push-Up On Knees']),
  ex('Incline Push-Up', 'bodyweight', 17, ['chest'], ['front_delts', 'triceps'], ['Incline Pushup']),
  ex('Decline Push-Up', 'bodyweight', 30, ['chest'], ['front_delts', 'triceps'], ['Decline Pushup']),
  ex('Dips', 'bodyweight', 32, ['chest', 'triceps'], ['front_delts'], ['Chest Dip', 'Triceps Dip', 'Parallel Bar Dip']),
  ex('Assisted Dip', 'machine', 7, ['chest', 'triceps'], ['front_delts'], ['Assisted Dip Machine']),

  // Back
  ex('Lat Pulldown', 'cable', 97, ['lats'], ['biceps', 'upper_back'], ['Lat Pull Down', 'Cable Pulldown', 'Wide Grip Lat Pulldown']),
  ex('Close-Grip Lat Pulldown', 'cable', 14, ['lats'], ['biceps', 'upper_back'], ['V-Bar Pulldown', 'Neutral Grip Pulldown']),
  ex('Reverse-Grip Lat Pulldown', 'cable', 10, ['lats', 'biceps'], ['upper_back'], ['Underhand Pulldown', 'Reverse Grip Pulldown']),
  ex('Single-Arm Lat Pulldown', 'cable', 9, ['lats'], ['biceps', 'upper_back'], ['One Arm Lat Pulldown']),
  ex('Straight-Arm Pulldown', 'cable', 13, ['lats'], ['triceps', 'upper_back'], ['Straight Arm Pushdown', 'Cable Pullover']),
  ex('Pull-Up', 'bodyweight', 43, ['lats'], ['biceps', 'upper_back'], ['Pullup', 'Wide Grip Pull-Up']),
  ex('Chin-Up', 'bodyweight', 22, ['lats', 'biceps'], ['upper_back'], ['Chinup', 'Underhand Pull-Up']),
  ex('Neutral-Grip Pull-Up', 'bodyweight', 10, ['lats'], ['biceps', 'upper_back'], ['Hammer Grip Pull-Up']),
  ex('Assisted Pull-Up', 'machine', 8, ['lats'], ['biceps', 'upper_back'], ['Assisted Pullup', 'Assisted Pull-Up Machine', 'Assisted Chin-Up']),
  ex('Barbell Row', 'barbell', 34, ['upper_back', 'lats'], ['biceps', 'rear_delts', 'lower_back'], ['Bent Over Row', 'Bent Over Barbell Row']),
  ex('Reverse-Grip Barbell Row', 'barbell', 10, ['upper_back', 'lats'], ['biceps', 'rear_delts', 'lower_back'], ['Underhand Barbell Row', 'Yates Row']),
  ex('Pendlay Row', 'barbell', 3, ['upper_back', 'lats'], ['biceps', 'rear_delts', 'lower_back']),
  ex('T-Bar Row', 'barbell', 6, ['upper_back', 'lats'], ['biceps', 'rear_delts', 'lower_back'], ['Landmine Row']),
  ex('Dumbbell Row', 'dumbbell', 101, ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['One Arm Dumbbell Row', 'Single Arm Row', 'Dumbbell Bent Over Row']),
  ex('Chest-Supported Dumbbell Row', 'dumbbell', 13, ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Incline Dumbbell Row', 'Chest Supported Row']),
  ex('Kettlebell Row', 'kettlebell', 9, ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Gorilla Row']),
  ex('Renegade Row', 'dumbbell', 5, ['upper_back', 'lats'], ['abs', 'biceps']),
  ex('Seated Cable Row', 'cable', 72, ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Cable Row', 'Low Row']),
  ex('Machine Row', 'machine', 22, ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Seated Row Machine', 'Iso Row']),
  ex('Machine High Row', 'machine', 16, ['lats', 'upper_back'], ['biceps', 'rear_delts'], ['High Row']),
  ex('Smith Machine Row', 'machine', 10, ['upper_back', 'lats'], ['biceps', 'rear_delts', 'lower_back']),
  ex('Inverted Row', 'bodyweight', 6, ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Australian Pull-Up', 'Bodyweight Row']),
  ex('Deadlift', 'barbell', 51, ['glutes', 'hamstrings', 'lower_back'], ['quads', 'upper_back', 'traps', 'lats', 'forearms'], ['Conventional Deadlift']),
  ex('Sumo Deadlift', 'barbell', 6, ['glutes', 'adductors', 'quads'], ['hamstrings', 'lower_back', 'traps', 'forearms']),
  ex('Trap Bar Deadlift', 'barbell', 4, ['glutes', 'quads'], ['hamstrings', 'lower_back', 'traps', 'forearms'], ['Hex Bar Deadlift']),
  ex('Rack Pull', 'barbell', 7, ['lower_back', 'glutes'], ['traps', 'hamstrings', 'forearms']),
  ex('Good Morning', 'barbell', 21, ['hamstrings', 'lower_back'], ['glutes'], ['Barbell Good Morning']),
  ex('Back Extension', 'bodyweight', 40, ['lower_back'], ['glutes', 'hamstrings'], ['Hyperextension', 'Roman Chair']),
  ex('Machine Back Extension', 'machine', 24, ['lower_back'], ['glutes'], ['Seated Back Extension']),
  ex('Reverse Hyperextension', 'machine', 4, ['glutes', 'lower_back'], ['hamstrings'], ['Reverse Hyper']),
  ex('Superman', 'bodyweight', 60, ['lower_back'], ['glutes'], ['Superman Hold']),
  ex('Barbell Shrug', 'barbell', 13, ['traps'], ['forearms']),
  ex('Dumbbell Shrug', 'dumbbell', 30, ['traps'], ['forearms']),
  ex('Smith Machine Shrug', 'machine', 3, ['traps'], ['forearms'], ['Machine Shrug']),
  ex('Dead Hang', 'bodyweight', 9, ['forearms'], ['lats'], ['Bar Hang'], 'timed'),

  // Shoulders
  ex('Overhead Press', 'barbell', 38, ['front_delts'], ['side_delts', 'triceps'], ['OHP', 'Military Press', 'Barbell Shoulder Press', 'Standing Press']),
  ex('Seated Barbell Shoulder Press', 'barbell', 9, ['front_delts'], ['side_delts', 'triceps'], ['Seated Military Press', 'Seated Overhead Press']),
  ex('Push Press', 'barbell', 11, ['front_delts'], ['side_delts', 'triceps', 'quads']),
  ex('Dumbbell Shoulder Press', 'dumbbell', 80, ['front_delts'], ['side_delts', 'triceps'], ['Seated Dumbbell Press', 'Dumbbell Overhead Press']),
  ex('Arnold Press', 'dumbbell', 26, ['front_delts'], ['side_delts', 'triceps'], ['Dumbbell Arnold Press']),
  ex('Machine Shoulder Press', 'machine', 14, ['front_delts'], ['side_delts', 'triceps'], ['Shoulder Press Machine']),
  ex('Smith Machine Shoulder Press', 'machine', 4, ['front_delts'], ['side_delts', 'triceps'], ['Smith Overhead Press']),
  ex('Lateral Raise', 'dumbbell', 45, ['side_delts'], [], ['Dumbbell Lateral Raise', 'Side Lateral Raise', 'Side Raise']),
  ex('Cable Lateral Raise', 'cable', 24, ['side_delts']),
  ex('Machine Lateral Raise', 'machine', 7, ['side_delts'], [], ['Lateral Raise Machine']),
  ex('Front Raise', 'dumbbell', 67, ['front_delts'], ['side_delts'], ['Dumbbell Front Raise', 'Plate Front Raise']),
  ex('Upright Row', 'barbell', 22, ['side_delts', 'traps'], ['front_delts', 'biceps'], ['Barbell Upright Row']),
  ex('Dumbbell Upright Row', 'dumbbell', 17, ['side_delts', 'traps'], ['front_delts', 'biceps']),
  ex('Cable Upright Row', 'cable', 6, ['side_delts', 'traps'], ['front_delts', 'biceps']),
  ex('Kettlebell Overhead Press', 'kettlebell', 2, ['front_delts'], ['side_delts', 'triceps'], ['Kettlebell Press', 'Kettlebell Shoulder Press']),
  ex('Reverse Fly', 'dumbbell', 50, ['rear_delts'], ['upper_back'], ['Rear Delt Fly', 'Rear Delt Raise', 'Bent Over Fly', 'Dumbbell Reverse Fly']),
  ex('Reverse Pec Deck', 'machine', 4, ['rear_delts'], ['upper_back'], ['Machine Reverse Fly', 'Rear Delt Machine']),
  ex('Cable Rear Delt Fly', 'cable', 8, ['rear_delts'], ['upper_back'], ['Cable Reverse Fly']),
  ex('Face Pull', 'cable', 25, ['rear_delts'], ['upper_back'], ['Cable Face Pull']),
  ex('Pike Push-Up', 'bodyweight', 10, ['front_delts'], ['triceps', 'side_delts'], ['Pike Pushup']),

  // Arms
  ex('Dumbbell Curl', 'dumbbell', 120, ['biceps'], ['forearms'], ['Dumbbell Biceps Curl', 'Seated Dumbbell Curl', 'Biceps Curl']),
  ex('Barbell Curl', 'barbell', 64, ['biceps'], ['forearms'], ['Barbell Biceps Curl', 'Standing Barbell Curl']),
  ex('EZ-Bar Curl', 'barbell', 48, ['biceps'], ['forearms'], ['EZ Curl', 'EZ Bar Biceps Curl']),
  ex('Hammer Curl', 'dumbbell', 104, ['biceps', 'forearms'], [], ['Dumbbell Hammer Curl', 'Cross Body Hammer Curl']),
  ex('Incline Dumbbell Curl', 'dumbbell', 20, ['biceps'], ['forearms'], ['Incline Curl']),
  ex('Concentration Curl', 'dumbbell', 32, ['biceps'], ['forearms']),
  ex('Preacher Curl', 'barbell', 19, ['biceps'], ['forearms'], ['Scott Curl', 'EZ Bar Preacher Curl']),
  ex('Dumbbell Preacher Curl', 'dumbbell', 5, ['biceps'], ['forearms'], ['Single Arm Preacher Curl']),
  ex('Machine Curl', 'machine', 15, ['biceps'], ['forearms'], ['Machine Biceps Curl', 'Machine Preacher Curl']),
  ex('Cable Curl', 'cable', 23, ['biceps'], ['forearms'], ['Cable Biceps Curl']),
  ex('Cable Hammer Curl', 'cable', 1, ['biceps', 'forearms'], [], ['Rope Hammer Curl']),
  ex('Spider Curl', 'dumbbell', 3, ['biceps'], ['forearms']),
  ex('Drag Curl', 'barbell', 11, ['biceps'], ['forearms'], ['Barbell Drag Curl']),
  ex('Zottman Curl', 'dumbbell', 9, ['biceps', 'forearms']),
  ex('Reverse Curl', 'barbell', 25, ['forearms'], ['biceps'], ['Reverse Barbell Curl', 'Reverse Grip Curl']),
  ex('Wrist Curl', 'dumbbell', 7, ['forearms'], [], ['Dumbbell Wrist Curl', 'Barbell Wrist Curl']),
  ex('Reverse Wrist Curl', 'dumbbell', 6, ['forearms'], [], ['Wrist Extension']),
  ex("Farmer's Walk", 'dumbbell', 2, ['forearms'], ['traps', 'abs'], ['Farmers Carry']),
  ex('Close-Grip Bench Press', 'barbell', 40, ['triceps', 'chest'], ['front_delts'], ['Narrow Grip Bench Press']),
  ex('Triceps Pushdown', 'cable', 66, ['triceps'], [], ['Tricep Push Down', 'Rope Pushdown', 'Cable Pushdown', 'Cable Triceps Extension']),
  ex('Overhead Cable Triceps Extension', 'cable', 9, ['triceps'], [], ['Rope Overhead Extension']),
  ex('Single-Arm Cable Triceps Extension', 'cable', 8, ['triceps'], [], ['One Arm Cable Pushdown']),
  ex('Overhead Triceps Extension', 'dumbbell', 53, ['triceps'], [], ['Dumbbell Triceps Extension', 'Seated Triceps Press', 'Dumbbell Overhead Extension']),
  ex('Skull Crusher', 'barbell', 30, ['triceps'], [], ['Lying Triceps Extension', 'EZ Bar Skull Crusher']),
  ex('Dumbbell Skull Crusher', 'dumbbell', 70, ['triceps'], [], ['Lying Dumbbell Triceps Extension']),
  ex('Triceps Kickback', 'dumbbell', 47, ['triceps'], [], ['Dumbbell Kickback']),
  ex('Machine Triceps Extension', 'machine', 13, ['triceps'], [], ['Triceps Extension Machine']),
  ex('Machine Dip', 'machine', 15, ['triceps', 'chest'], ['front_delts'], ['Seated Dip Machine', 'Triceps Press Machine']),
  ex('Bench Dip', 'bodyweight', 42, ['triceps'], ['chest', 'front_delts']),
  ex('Diamond Push-Up', 'bodyweight', 26, ['triceps', 'chest'], ['front_delts'], ['Diamond Pushup', 'Close Grip Push-Up', 'Triceps Push-Up']),

  // Legs
  ex('Squat', 'barbell', 60, ['quads', 'glutes'], ['hamstrings', 'lower_back', 'adductors'], ['Back Squat', 'Barbell Squat']),
  ex('Front Squat', 'barbell', 20, ['quads'], ['glutes', 'upper_back', 'abs'], ['Barbell Front Squat']),
  ex('Box Squat', 'barbell', 3, ['quads', 'glutes'], ['hamstrings', 'lower_back', 'adductors']),
  ex('Smith Machine Squat', 'machine', 10, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Smith Squat']),
  ex('Hack Squat', 'machine', 11, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Hack Squat Machine']),
  ex('Leg Press', 'machine', 55, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Leg Press Machine', 'Sled Leg Press']),
  ex('Bodyweight Squat', 'bodyweight', 54, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Air Squat']),
  ex('Jump Squat', 'bodyweight', 16, ['quads', 'glutes'], ['calves', 'hamstrings'], ['Squat Jump']),
  ex('Dumbbell Squat', 'dumbbell', 37, ['quads', 'glutes'], ['hamstrings', 'adductors']),
  ex('Goblet Squat', 'dumbbell', 10, ['quads', 'glutes'], ['hamstrings', 'adductors', 'abs'], ['Dumbbell Goblet Squat', 'Kettlebell Goblet Squat']),
  ex('Dumbbell Sumo Squat', 'dumbbell', 16, ['glutes', 'quads', 'adductors'], ['hamstrings'], ['Sumo Squat', 'Plie Squat']),
  ex('Kettlebell Sumo Squat', 'kettlebell', 14, ['glutes', 'quads', 'adductors'], ['hamstrings']),
  ex('Dumbbell Thruster', 'dumbbell', 25, ['quads', 'front_delts'], ['glutes', 'triceps', 'side_delts'], ['Squat To Press', 'Dumbbell Squat To Shoulder Press']),
  ex('Barbell Thruster', 'barbell', 1, ['quads', 'front_delts'], ['glutes', 'triceps', 'side_delts']),
  ex('Bulgarian Split Squat', 'dumbbell', 11, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Rear Foot Elevated Split Squat', 'Dumbbell Bulgarian Split Squat']),
  ex('Split Squat', 'dumbbell', 2, ['quads', 'glutes'], ['hamstrings', 'adductors']),
  ex('Lunge', 'dumbbell', 51, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Dumbbell Lunge', 'Forward Lunge']),
  ex('Barbell Lunge', 'barbell', 10, ['quads', 'glutes'], ['hamstrings', 'adductors']),
  ex('Bodyweight Lunge', 'bodyweight', 35, ['quads', 'glutes'], ['hamstrings', 'adductors']),
  ex('Walking Lunge', 'dumbbell', 14, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Dumbbell Walking Lunge']),
  ex('Reverse Lunge', 'dumbbell', 1, ['quads', 'glutes'], ['hamstrings', 'adductors'], ['Rear Lunge', 'Dumbbell Reverse Lunge']),
  ex('Side Lunge', 'bodyweight', 17, ['adductors', 'quads', 'glutes'], ['hamstrings'], ['Lateral Lunge']),
  ex('Curtsy Lunge', 'dumbbell', 2, ['glutes', 'quads'], ['abductors', 'adductors'], ['Dumbbell Curtsy Lunge']),
  ex('Step-Up', 'dumbbell', 17, ['quads', 'glutes'], ['hamstrings'], ['Dumbbell Step Up', 'Stepup']),
  ex('Leg Extension', 'machine', 65, ['quads'], [], ['Quad Extension']),
  ex('Single-Leg Extension', 'machine', 8, ['quads'], [], ['Single Leg Leg Extension']),
  ex('Wall Sit', 'bodyweight', 5, ['quads'], ['glutes'], [], 'timed'),
  ex('Romanian Deadlift', 'barbell', 34, ['hamstrings', 'glutes'], ['lower_back', 'forearms'], ['RDL', 'Barbell RDL', 'Stiff Leg Deadlift', 'Stiff Legged Deadlift']),
  ex('Dumbbell Romanian Deadlift', 'dumbbell', 46, ['hamstrings', 'glutes'], ['lower_back', 'forearms'], ['Dumbbell RDL', 'Dumbbell Stiff Leg Deadlift']),
  ex('Single-Leg Romanian Deadlift', 'dumbbell', 19, ['hamstrings', 'glutes'], ['lower_back'], ['Single Leg RDL', 'Single Leg Deadlift']),
  ex('Lying Leg Curl', 'machine', 28, ['hamstrings'], ['calves'], ['Leg Curl', 'Hamstring Curl', 'Prone Leg Curl']),
  ex('Seated Leg Curl', 'machine', 43, ['hamstrings'], ['calves'], ['Seated Hamstring Curl']),
  ex('Standing Leg Curl', 'machine', 4, ['hamstrings'], ['calves']),
  ex('Nordic Curl', 'bodyweight', 1, ['hamstrings'], ['glutes'], ['Nordic Hamstring Curl']),
  ex('Kettlebell Swing', 'kettlebell', 15, ['glutes', 'hamstrings'], ['lower_back', 'abs']),
  ex('Hip Thrust', 'barbell', 23, ['glutes'], ['hamstrings', 'quads'], ['Barbell Hip Thrust']),
  ex('Dumbbell Hip Thrust', 'dumbbell', 11, ['glutes'], ['hamstrings', 'quads']),
  ex('Bodyweight Hip Thrust', 'bodyweight', 43, ['glutes'], ['hamstrings']),
  ex('Glute Bridge', 'bodyweight', 10, ['glutes'], ['hamstrings'], ['Hip Bridge']),
  ex('Single-Leg Glute Bridge', 'bodyweight', 20, ['glutes'], ['hamstrings'], ['Single Leg Hip Thrust']),
  ex('Barbell Glute Bridge', 'barbell', 8, ['glutes'], ['hamstrings']),
  ex('Glute Kickback Machine', 'machine', 17, ['glutes'], ['hamstrings'], ['Machine Glute Kickback', 'Machine Hip Extension']),
  ex('Cable Glute Kickback', 'cable', 13, ['glutes'], ['hamstrings'], ['Cable Kickback', 'Cable Hip Extension']),
  ex('Bodyweight Glute Kickback', 'bodyweight', 30, ['glutes'], ['hamstrings'], ['Donkey Kick', 'Single Leg Kickback']),
  ex('Cable Pull-Through', 'cable', 11, ['glutes', 'hamstrings'], ['lower_back'], ['Pull Through']),
  ex('Hip Abduction', 'machine', 17, ['abductors'], ['glutes'], ['Hip Abductor Machine', 'Abductor Machine']),
  ex('Cable Hip Abduction', 'cable', 2, ['abductors'], ['glutes']),
  ex('Side-Lying Leg Raise', 'bodyweight', 7, ['abductors'], ['glutes'], ['Side Leg Raise']),
  ex('Clamshell', 'bodyweight', 8, ['abductors'], ['glutes'], ['Clam']),
  ex('Hip Adduction', 'machine', 14, ['adductors'], [], ['Hip Adductor Machine', 'Adductor Machine', 'Inner Thigh Machine']),
  ex('Cable Hip Adduction', 'cable', 2, ['adductors']),
  ex('Standing Calf Raise', 'machine', 6, ['calves'], [], ['Machine Calf Raise', 'Calf Raise Machine']),
  ex('Bodyweight Calf Raise', 'bodyweight', 15, ['calves'], [], ['Calf Raise', 'Single Leg Calf Raise']),
  ex('Seated Calf Raise', 'machine', 15, ['calves'], [], ['Seated Calf Machine', 'Seated Calf Press']),
  ex('Leg Press Calf Raise', 'machine', 13, ['calves'], [], ['Calf Press']),
  ex('Barbell Calf Raise', 'barbell', 9, ['calves']),
  ex('Dumbbell Calf Raise', 'dumbbell', 5, ['calves']),
  ex('Smith Machine Calf Raise', 'machine', 5, ['calves']),
  ex('Box Jump', 'bodyweight', 4, ['quads', 'glutes'], ['calves', 'hamstrings']),

  // Core
  ex('Plank', 'bodyweight', 50, ['abs'], [], ['Front Plank'], 'timed'),
  ex('Side Plank', 'bodyweight', 12, ['abs'], ['abductors'], ['Side Bridge'], 'timed'),
  ex('Crunch', 'bodyweight', 64, ['abs'], [], ['Ab Crunch', 'Floor Crunch']),
  ex('Sit-Up', 'bodyweight', 31, ['abs'], [], ['Situp']),
  ex('Bicycle Crunch', 'bodyweight', 54, ['abs']),
  ex('Reverse Crunch', 'bodyweight', 18, ['abs']),
  ex('Decline Crunch', 'bodyweight', 14, ['abs'], [], ['Decline Sit-Up']),
  ex('Oblique Crunch', 'bodyweight', 21, ['abs'], [], ['Side Crunch']),
  ex('Stability Ball Crunch', 'bodyweight', 16, ['abs'], [], ['Swiss Ball Crunch', 'Exercise Ball Crunch']),
  ex('Machine Crunch', 'machine', 28, ['abs'], [], ['Ab Crunch Machine', 'Ab Machine']),
  ex('Cable Crunch', 'cable', 17, ['abs'], [], ['Kneeling Cable Crunch']),
  ex('Russian Twist', 'bodyweight', 42, ['abs']),
  ex('Lying Leg Raise', 'bodyweight', 45, ['abs'], [], ['Leg Raise']),
  ex('Hanging Leg Raise', 'bodyweight', 12, ['abs'], ['forearms']),
  ex('Hanging Knee Raise', 'bodyweight', 10, ['abs'], ['forearms']),
  ex("Captain's Chair Knee Raise", 'bodyweight', 17, ['abs'], [], ['Vertical Knee Raise', 'Captains Chair']),
  ex('Leg Pull-In', 'bodyweight', 30, ['abs'], [], ['Seated Knee Tuck']),
  ex('Scissor Kick', 'bodyweight', 29, ['abs']),
  ex('Flutter Kick', 'bodyweight', 25, ['abs']),
  ex('V-Up', 'bodyweight', 15, ['abs'], [], ['Jackknife Sit-Up', 'Vup']),
  ex('Toe Touch Crunch', 'bodyweight', 14, ['abs'], [], ['Toe Toucher']),
  ex('Dead Bug', 'bodyweight', 24, ['abs']),
  ex('Bird Dog', 'bodyweight', 13, ['lower_back', 'abs'], ['glutes']),
  ex('Ab Wheel Rollout', 'bodyweight', 12, ['abs'], ['lats'], ['Ab Rollout', 'Ab Roller', 'Ab Wheel']),
  ex('Cable Woodchop', 'cable', 8, ['abs'], [], ['Wood Chop', 'Cable Wood Chopper']),
  ex('Pallof Press', 'cable', 1, ['abs']),
  ex('Dumbbell Side Bend', 'dumbbell', 11, ['abs'], [], ['Side Bend']),
  ex('Mountain Climber', 'bodyweight', 21, ['abs'], ['quads', 'front_delts']),
  ex('Burpee', 'bodyweight', 26, ['chest', 'quads'], ['front_delts', 'triceps', 'glutes']),
  ex('Bear Crawl', 'bodyweight', 7, ['abs', 'front_delts'], ['quads']),

  // Olympic lifts and full body
  ex('Power Clean', 'barbell', 6, ['glutes', 'hamstrings', 'traps'], ['quads', 'upper_back', 'front_delts']),
  ex('Clean', 'barbell', 3, ['glutes', 'hamstrings', 'quads'], ['traps', 'upper_back', 'front_delts'], ['Squat Clean']),
  ex('Hang Clean', 'barbell', 2, ['glutes', 'hamstrings', 'traps'], ['quads', 'upper_back', 'front_delts'], ['Hang Power Clean']),
  ex('Clean and Jerk', 'barbell', 1, ['glutes', 'quads', 'front_delts'], ['hamstrings', 'traps', 'triceps']),
  ex('Clean and Press', 'barbell', 1, ['glutes', 'front_delts'], ['hamstrings', 'traps', 'triceps', 'quads']),
  ex('Snatch', 'barbell', 1, ['glutes', 'hamstrings', 'traps'], ['quads', 'front_delts', 'upper_back'], ['Power Snatch']),
  ex('Dumbbell Clean', 'dumbbell', 11, ['glutes', 'hamstrings', 'traps'], ['quads', 'upper_back', 'front_delts']),
  ex('Dumbbell Snatch', 'dumbbell', 3, ['glutes', 'front_delts'], ['hamstrings', 'traps', 'quads']),
  ex('Kettlebell Clean', 'kettlebell', 2, ['glutes', 'hamstrings'], ['traps', 'forearms']),
  ex('Kettlebell Snatch', 'kettlebell', 1, ['glutes', 'front_delts'], ['hamstrings', 'traps']),
  ex('Turkish Get-Up', 'kettlebell', 1, ['front_delts', 'abs'], ['glutes', 'triceps'], ['Turkish Getup']),
  ex('Muscle-Up', 'bodyweight', 1, ['lats', 'chest'], ['triceps', 'biceps'], ['Muscle Up Bar']),
];

const SHORT: Record<string, string> = { db: 'dumbbell', bb: 'barbell', tricep: 'triceps', bicep: 'biceps' };

/** Lower-case words without punctuation; "db" and "bb" spelled out. "Push-Up" and "push up" give the same words. */
function words(text: string): string[] {
  return text.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => SHORT[w] ?? w);
}

const singular = (w: string) => (w.length > 2 ? w.replace(/s$/, '') : w);

/** The server stores answers under this key, with this version. Raise it whenever a change below gives any name another key. */
export const NAME_KEY_VERSION = 1;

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

/** TP-6: catalogue exercises for the typed text; hits on the name come before hits on an alias, popular ones first. */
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
    .sort((a, b) => a.r - b.r || b.e.popularity - a.e.popularity).slice(0, limit).map((x) => x.e);
}
