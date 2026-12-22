// Block catalog (adaptive-ui.md): what the layout config may place, where, and with which props.
// Adding a block = component + entry here + tests, shipped in an app release (no downloaded code).
import { z } from 'zod';
import { GENERATED_CATALOG } from '../blocks/catalog';

export const COLORS = ['blue', 'green', 'red', 'orange', 'purple', 'gray'] as const;

/** Props every block understands. */
export const commonProps = z.object({
  visible: z.boolean().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  shape: z.enum(['square', 'rounded', 'round']).optional(),
  size: z.enum(['s', 'm', 'l']).optional(),
  color: z.enum(COLORS).optional(),
}).strict();

export type CommonProps = z.infer<typeof commonProps>;

export const SCREENS = ['journal', 'analytics', 'start', 'workout', 'profile', 'nav'] as const;
export type ScreenId = (typeof SCREENS)[number];

export interface BlockMeta {
  id: string;
  /** "screen.slot" places this block may go. */
  slots: string[];
  /** AI-9: core action; may be moved and restyled but never removed or hidden. */
  locked?: boolean;
  /** One line for the AI catalog. */
  description: string;
  props: z.ZodObject;
}

const block = (id: string, slots: string[], description: string, extra: z.ZodRawShape = {}, locked = false): BlockMeta =>
  ({ id, slots, description, locked, props: commonProps.extend(extra).strict() });

export const BLOCKS: BlockMeta[] = [
  block('bottom-bar', ['nav.bar'], 'Bottom navigation bar with Journal and Analytics tabs around the start button'),
  block('start-button', ['nav.center', 'journal.header', 'journal.footer'], 'Central "+" button that starts or resumes a workout', {}, true),
  block('assistant-button', ['nav.corner', 'journal.header', 'workout.header'], 'Opens the AI assistant to change the interface', {}, true),
  block('settings-entry', ['journal.header', 'nav.corner'], 'Opens Profile and settings', {}, true),
  block('journal-list', ['journal.body'], 'List of past workouts (date, program, exercises, sets)'),
  block('journal-calendar', ['journal.body'], 'Month calendar with workout days highlighted'),
  block('template-list', ['start.body'], 'Programs (templates) to start a workout from'),
  block('empty-workout-button', ['start.body', 'start.footer'], 'Starts a workout without a program'),
  block('elapsed-time', ['workout.header', 'workout.footer'], 'Time since the workout started'),
  block('finish-button', ['workout.header', 'workout.footer'], 'Finishes and saves the workout', {}, true),
  block('cancel-button', ['workout.header', 'workout.footer'], 'Cancels the workout (moves it to the trash)'),
  block('set-row', ['workout.exercise'], 'Row to log one set: weight and reps; entering reps marks it done', {}, true),
  block('previous-column', ['workout.exercise'], 'Shows last workout\'s weight x reps next to each set'),
  block('add-set-button', ['workout.exercise'], 'Adds a set to the exercise'),
  block('warmup-button', ['workout.exercise'], 'Adds warm-up sets for barbell exercises'),
  block('plate-calculator', ['workout.exercise'], 'Plate icon on barbell weights that shows plates per side'),
  block('rest-timer', ['workout.exercise', 'workout.footer', 'workout.header'], 'Rest countdown started when the reps of a set are entered',
    { position: z.enum(['top', 'bottom']).optional() }),
  block('add-exercise-button', ['workout.footer'], 'Adds an exercise to the workout'),
  block('period-selector', ['analytics.header'], 'Week / Month / 3M / 6M / 1Y / Max selector'),
  block('chart-card', ['analytics.body'], 'Progress chart of best weight per exercise'),
  block('units-setting', ['profile.body'], 'lb / kg switch'),
  block('theme-setting', ['profile.body'], 'Light / dark / system theme'),
  block('plates-setting', ['profile.body'], 'Bar weight and available plates'),
  block('trash-entry', ['profile.body'], 'Opens the trash'),
  block('data-entry', ['profile.body'], 'Export and import data'),
  block('layout-reset', ['profile.body'], 'Undo last interface change and reset to the default layout'),
  ...GENERATED_CATALOG.map((g) => block(g.id, g.slots, g.description, g.extra ?? {})),
];

export const BLOCKS_BY_ID = new Map(BLOCKS.map((b) => [b.id, b]));
/** Raised by every generated block, so the Worker knows which blocks an app version has (AI-6). */
export const CATALOG_VERSION = 1 + GENERATED_CATALOG.length;
