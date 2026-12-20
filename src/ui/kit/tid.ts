/** Stable test id (spec/scenarios testID convention): HTML id for Maestro on Android WebView + data-testid. */
export const tid = (id: string) => ({ id, 'data-testid': id });
