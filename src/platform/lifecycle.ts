import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

/** Calls fn when the app returns to the foreground. Returns an unsubscribe function. */
export function onResume(fn: () => void): () => void {
  if (Capacitor.isNativePlatform()) {
    const handle = App.addListener('resume', fn);
    return () => { void handle.then((h) => h.remove()); };
  }
  const listener = () => { if (document.visibilityState === 'visible') fn(); };
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
}

/** Android hardware back button → history back (Maestro "back" uses it too). */
export function wireBackButton(goBack: () => boolean) {
  if (!Capacitor.isNativePlatform()) return () => {};
  const handle = App.addListener('backButton', () => { if (!goBack()) void App.exitApp(); });
  return () => { void handle.then((h) => h.remove()); };
}
