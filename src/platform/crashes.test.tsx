// @vitest-environment happy-dom
// Which errors leave the phone, and what is in them.
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const recordException = vi.fn(async (report: { message: string; stacktrace: { fileName: string }[]; keysAndValues: unknown }) => { void report; });
let native = true;
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));
vi.mock('@capacitor-firebase/crashlytics', () => ({ FirebaseCrashlytics: { recordException: (o: never) => recordException(o) } }));

async function load() {
  vi.resetModules();
  return import('./crashes');
}

beforeEach(() => { native = true; recordException.mockClear(); vi.stubEnv('VITE_AUTH_MODE', 'firebase'); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('crash reports', () => {
  it('an error is sent with its place and stack', async () => {
    const { reportError } = await load();
    const e = new TypeError('x is not a function');
    e.stack = 'TypeError: x is not a function\n    at saveSet (http://localhost/assets/index-ab12.js:1:2345)\n    at http://localhost/assets/index-ab12.js:7:89';
    await reportError(e, 'sync');
    expect(recordException).toHaveBeenCalledExactlyOnceWith({
      message: 'TypeError: x is not a function',
      stacktrace: [
        { functionName: 'saveSet', fileName: 'index-ab12.js:1:2345', lineNumber: 1 },
        { functionName: '(anonymous)', fileName: 'index-ab12.js:7:89', lineNumber: 7 },
      ],
      keysAndValues: [{ key: 'where', value: 'sync', type: 'string' }],
    });
  });

  it('text the user typed does not leave the phone', async () => {
    const { reportError } = await load();
    let error: unknown;
    try { JSON.parse('{"name": "Anna\'s knee rehab", oops'); } catch (e) { error = e; }
    await reportError(error, 'import');
    await reportError(new Error('No exercise “Secret Squat” or `Secret Press`'), 'import');
    expect(recordException).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(recordException.mock.calls)).not.toMatch(/Anna|knee|Secret/);
  });

  it('being offline is not reported', async () => {
    const { reportError } = await load();
    await reportError(new TypeError('Failed to fetch'), 'sync');
    expect(recordException).not.toHaveBeenCalled();
  });

  it('the same error is sent once, and never more than 20 in one start', async () => {
    const { reportError } = await load();
    const same = new Error('again');
    for (let i = 0; i < 5; i++) await reportError(same, 'sync');
    expect(recordException).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 50; i++) await reportError(new Error(`error ${i}`), 'sync');
    expect(recordException).toHaveBeenCalledTimes(20);
  });

  it('nothing is sent from a browser or a test build', async () => {
    const { reportError } = await load();
    native = false;
    await reportError(new Error('a'), 'sync');
    native = true;
    vi.stubEnv('VITE_AUTH_MODE', 'test');
    await reportError(new Error('b'), 'sync');
    expect(recordException).not.toHaveBeenCalled();
  });

  it('a failing report causes no second error', async () => {
    const { reportError } = await load();
    recordException.mockRejectedValueOnce(new Error('no Firebase'));
    await expect(reportError(new Error('a'), 'sync')).resolves.toBeUndefined();
  });

  it('a screen that breaks while it is drawn and a forgotten promise are both caught', async () => {
    const { watchErrors } = await load();
    watchErrors();
    const Broken = () => { throw new Error('broken screen'); };
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
    createRoot(document.createElement('div')).render(<Broken />);
    await vi.waitFor(() => expect(recordException.mock.calls.map(([o]) => o.message)).toContain('Error: broken screen'));
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('forgotten') }));
    await vi.waitFor(() => expect(recordException.mock.calls.map(([o]) => o.message)).toContain('Error: forgotten'));
  });
});
