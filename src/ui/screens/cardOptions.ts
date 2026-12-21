// Which per-exercise blocks the workout screen shows, from the workout.exercise slot.
import { findBlock, isVisible, resolveSlot } from '../layout/resolve';
import type { LayoutConfig } from '../layout/schema';
import type { CardOptions } from './ExerciseCard';
import type { CommonProps } from '../layout/blocks';

export function cardOptions(layout: LayoutConfig, live: boolean): CardOptions {
  const slot = resolveSlot(layout, 'workout', 'exercise');
  const has = (id: string) => slot.some((b) => b.block === id && b.props.visible !== false);
  const timer = findBlock(layout, 'workout', 'rest-timer');
  const timerInCard = slot.find((b) => b.block === 'rest-timer' && b.props.visible !== false);
  return {
    showPrevious: has('previous-column'),
    showPlates: has('plate-calculator'),
    showAddSet: has('add-set-button'),
    showWarmup: has('warmup-button'),
    restTimer: live && timerInCard ? ((timerInCard.props.position as 'top' | 'bottom' | undefined) ?? 'bottom') : null,
    startRest: live && isVisible(timer),
    actionOrder: slot.map((b) => b.block),
    actionProps: Object.fromEntries(slot.map((b) => [b.block, b.props as CommonProps])),
  };
}

