// Maps the common block props (align, shape, size, color) to Tailwind classes, so every block
// the assistant restyles actually changes on screen (AI-1, AI-2). No color = the theme accent.
import type { CommonProps } from '../layout/blocks';

const SOLID: Record<string, string> = {
  accent: 'bg-accent-600 text-white active:bg-accent-700',
  blue: 'bg-blue-600 text-white active:bg-blue-700',
  green: 'bg-green-600 text-white active:bg-green-700',
  red: 'bg-red-600 text-white active:bg-red-700',
  orange: 'bg-orange-500 text-white active:bg-orange-600',
  purple: 'bg-purple-600 text-white active:bg-purple-700',
  gray: 'bg-gray-200 text-gray-900 dark:bg-gray-700 dark:text-gray-100',
};
const SOFT: Record<string, string> = {
  accent: 'bg-accent-50 text-accent-700 dark:bg-accent-900/30 dark:text-accent-200',
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200',
  green: 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-200',
  red: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200',
  orange: 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-200',
  purple: 'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-200',
  gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200',
};
const TEXT: Record<string, string> = {
  accent: 'text-accent-600', blue: 'text-blue-600', green: 'text-green-600', red: 'text-red-600',
  orange: 'text-orange-500', purple: 'text-purple-600', gray: 'text-gray-500',
};
const SHAPE = { square: 'rounded-none', rounded: 'rounded-xl', round: 'rounded-full' } as const;
const SIZE = { s: 'px-3 py-1.5 text-sm', m: 'px-4 py-2 text-base', l: 'px-6 py-3 text-lg' } as const;
const ALIGN = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const;
const SELF = { left: 'self-start', center: 'self-center', right: 'self-end' } as const;

/** Filled button: primary actions (Finish, Start). */
export function buttonClass(p: CommonProps, fallbackColor = 'accent'): string {
  return [SOLID[p.color ?? fallbackColor], SHAPE[p.shape ?? 'rounded'], SIZE[p.size ?? 'm'], 'font-semibold'].join(' ');
}

/** Tinted button: secondary actions (Add exercise, Add set). */
export function softButtonClass(p: CommonProps, fallbackColor = 'accent'): string {
  return [SOFT[p.color ?? fallbackColor], SHAPE[p.shape ?? 'rounded'], SIZE[p.size ?? 'm'], 'font-semibold'].join(' ');
}

/** Text-only button: low-emphasis actions (Cancel workout). */
export function textButtonClass(p: CommonProps, fallbackColor = 'accent'): string {
  return [TEXT[p.color ?? fallbackColor], SHAPE[p.shape ?? 'rounded'], SIZE[p.size ?? 's'], 'font-semibold'].join(' ');
}

export const alignClass = (p: CommonProps) => ALIGN[p.align ?? 'left'];
/** Position of one block inside a vertical slot. */
export const selfClass = (p: CommonProps, fallback: keyof typeof SELF = 'center') => SELF[p.align ?? fallback];
export const textColor = (c: string | undefined) => TEXT[c ?? 'accent'];

/** Icon-only buttons (Profile, Assistant): shape follows the prop, round by default. */
export const iconShape = (p: CommonProps) => SHAPE[p.shape ?? 'round'];
