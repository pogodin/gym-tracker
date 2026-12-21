// Maps the common block props (align, shape, size, color) to Tailwind classes.
import type { CommonProps } from '../layout/blocks';

const COLOR: Record<string, string> = {
  blue: 'bg-blue-600 text-white active:bg-blue-700',
  green: 'bg-green-600 text-white active:bg-green-700',
  red: 'bg-red-600 text-white active:bg-red-700',
  orange: 'bg-orange-500 text-white active:bg-orange-600',
  purple: 'bg-purple-600 text-white active:bg-purple-700',
  gray: 'bg-gray-200 text-gray-900 dark:bg-gray-700 dark:text-gray-100',
};
const SHAPE = { square: 'rounded-none', rounded: 'rounded-xl', round: 'rounded-full' } as const;
const SIZE = { s: 'px-3 py-1.5 text-sm', m: 'px-4 py-2 text-base', l: 'px-6 py-3 text-lg' } as const;
const ALIGN = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const;

export function buttonClass(p: CommonProps, fallbackColor = 'blue'): string {
  return [COLOR[p.color ?? fallbackColor], SHAPE[p.shape ?? 'rounded'], SIZE[p.size ?? 'm'], 'font-semibold'].join(' ');
}

export const alignClass = (p: CommonProps) => ALIGN[p.align ?? 'left'];
export const textColor = (c: string | undefined) =>
  ({ blue: 'text-blue-600', green: 'text-green-600', red: 'text-red-600', orange: 'text-orange-500', purple: 'text-purple-600', gray: 'text-gray-500' })[c ?? 'blue'];
