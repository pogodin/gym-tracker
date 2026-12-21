// AI_MODE=recorded: fixed answers for the acceptance flows and CI (no LLM call, repeatable).
import type { ModelAnswer } from './ai';

export const RECORDED: Record<string, ModelAnswer> = {
  'remove the rest timer': {
    kind: 'apply',
    ops: [{ op: 'replace', path: '/screens/workout/exercise/5/props/visible', value: false }],
    summary: 'Done: the rest timer is hidden. Say "undo" or tap Undo to bring it back.',
  },
  'make the finish button round': {
    kind: 'apply',
    ops: [{ op: 'replace', path: '/screens/workout/header/2/props/shape', value: 'round' }],
    summary: 'Done: the Finish button is round now.',
  },
  'make the app green': {
    kind: 'apply',
    ops: [{ op: 'replace', path: '/theme/accent', value: 'green' }],
    summary: 'Done: the app is green now. Say "undo" or tap Undo to go back.',
  },
  'move the finish button to the left': {
    kind: 'apply',
    ops: [{ op: 'replace', path: '/screens/workout/header/2/props/align', value: 'left' }],
    summary: 'Done: the Finish button is on the left now.',
  },
  'show my heart rate during the workout': {
    kind: 'cannot',
    missing: 'A heart-rate block (needs a heart-rate sensor connection).',
    summary: "I can't show heart rate yet: the app has no heart-rate block. I've sent your request to the developer, and when a version with it ships, I'll add it for you.",
  },
  // A request that tries to remove a core action: the validator must reject it.
  'remove the finish button': {
    kind: 'apply',
    ops: [{ op: 'remove', path: '/screens/workout/header/2' }],
    summary: 'Removed the finish button.',
  },
};

export const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
