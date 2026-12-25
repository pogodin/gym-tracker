// Crash reports: errors go to Firebase Crashlytics in the app people install, and nowhere else.
// A crash of the Android part is caught by the Crashlytics SDK itself. This file adds the JavaScript part, where almost
// all of the app lives. What leaves the phone: docs/architecture/README.md, section 4.
import { Capacitor } from '@capacitor/core';
import { FirebaseCrashlytics } from '@capacitor-firebase/crashlytics';

const enabled = () => Capacitor.isNativePlatform() && import.meta.env.VITE_AUTH_MODE === 'firebase';

/** One broken screen can throw on every render: each error is sent once per app start, and at most this many. */
const MAX_PER_START = 20;
const sent = new Set<string>();

/** Being offline is normal for this app, not a defect. */
const OFFLINE = /failed to fetch|networkerror|load failed|network request failed/i;

/** Error texts can quote what the user typed (a broken import file, a name). Quoted parts never leave the phone. */
export function withoutQuotes(text: string): string {
  return text.replace(/"(?:[^"\\]|\\.)*"?|'[^']*'?|`[^`]*`?|“[^”]*”?/g, '"…"').replace(/\s+/g, ' ').slice(0, 200);
}

interface Frame { functionName: string; fileName: string; lineNumber: number }

/**
 * Frames of a stack written by Chrome's engine: "at name (http://localhost/assets/index-ab12.js:1:2345)".
 * A built file is one long line, so the column is what finds the place; Crashlytics has no field for it and
 * it becomes part of the file name.
 */
export function frames(stack = ''): Frame[] {
  return [...stack.matchAll(/^\s*at (?:(.+?) \()?(?:.*\/)?([^/\s()]+):(\d+):(\d+)\)?$/gm)].slice(0, 30)
    .map(([, name, file, line, column]) => ({ functionName: name ?? '(anonymous)', fileName: `${file}:${line}:${column}`, lineNumber: Number(line) }));
}

/** Sends an error the app survived. `where` is a fixed word from the code, never something the user typed. Never throws. */
export async function reportError(error: unknown, where: string): Promise<void> {
  if (!enabled()) return;
  const e = error instanceof Error ? error : new Error(String(error));
  if (OFFLINE.test(e.message)) return;
  const message = `${e.name}: ${withoutQuotes(e.message)}`;
  const stacktrace = frames(e.stack);
  const key = `${where} ${message} ${stacktrace[0]?.fileName ?? ''}`;
  if (sent.has(key) || sent.size >= MAX_PER_START) return;
  sent.add(key);
  try {
    await FirebaseCrashlytics.recordException({ message, stacktrace, keysAndValues: [{ key: 'where', value: where, type: 'string' }] });
  } catch { /* reporting an error must not cause another one */ }
}

/** Errors nobody caught, including those thrown while a screen is drawn (React passes them on to the window). */
export function watchErrors(): void {
  window.addEventListener('error', (e) => { if (e.error) void reportError(e.error, 'uncaught'); });
  window.addEventListener('unhandledrejection', (e) => { void reportError(e.reason, 'unhandled-promise'); });
}
