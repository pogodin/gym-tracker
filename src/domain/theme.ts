// AC-4: light, dark, or follow the phone (the default).
export type Theme = 'system' | 'light' | 'dark';

/** AC-4: whether the dark theme is shown, given the setting and the phone's own preference. */
export function isDark(theme: Theme, systemPrefersDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && systemPrefersDark);
}
