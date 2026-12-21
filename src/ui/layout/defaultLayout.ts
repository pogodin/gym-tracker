// AI-3: every user starts from this layout (Figma mockups: Journal | + | Analytics, Profile from the Journal header).
import type { LayoutConfig } from './schema';

export const DEFAULT_LAYOUT: LayoutConfig = {
  schemaVersion: 1,
  theme: { accent: 'blue' },
  screens: {
    nav: {
      bar: [{ block: 'bottom-bar', props: {} }],
      center: [{ block: 'start-button', props: { shape: 'round', color: 'blue' } }],
      corner: [],
    },
    journal: {
      header: [{ block: 'settings-entry', props: { align: 'right' } }, { block: 'assistant-button', props: { align: 'right' } }],
      body: [{ block: 'journal-list', props: {} }, { block: 'journal-calendar', props: {} }],
      footer: [],
    },
    start: {
      body: [{ block: 'template-list', props: {} }, { block: 'empty-workout-button', props: {} }],
      footer: [],
    },
    workout: {
      header: [
        { block: 'elapsed-time', props: { align: 'left' } },
        { block: 'assistant-button', props: {} },
        { block: 'finish-button', props: { align: 'right', shape: 'rounded', color: 'blue' } },
      ],
      exercise: [
        { block: 'previous-column', props: { visible: true } },
        { block: 'set-row', props: {} },
        { block: 'plate-calculator', props: {} },
        { block: 'add-set-button', props: {} },
        { block: 'warmup-button', props: {} },
        { block: 'rest-timer', props: { visible: true, position: 'bottom' } },
      ],
      footer: [{ block: 'add-exercise-button', props: {} }, { block: 'cancel-button', props: { color: 'red' } }],
    },
    analytics: {
      header: [{ block: 'period-selector', props: {} }],
      body: [{ block: 'chart-card', props: {} }],
    },
    profile: {
      body: [
        { block: 'units-setting', props: {} },
        { block: 'theme-setting', props: {} },
        { block: 'plates-setting', props: {} },
        { block: 'trash-entry', props: {} },
        { block: 'data-entry', props: {} },
        { block: 'layout-reset', props: {} },
      ],
    },
  },
};
