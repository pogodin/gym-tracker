import { describe, expect, it } from 'vitest';
import { shouldResumeOnOpen } from './start';

describe('WR-8 resume on open', () => {
  it('goes to the unfinished workout when the app opens on the home screen', () => {
    expect(shouldResumeOnOpen('/', true)).toBe(true);
  });
  it('stays on the journal when there is no unfinished workout', () => {
    expect(shouldResumeOnOpen('/', false)).toBe(false);
  });
  it('leaves other screens alone', () => {
    expect(shouldResumeOnOpen('/profile', true)).toBe(false);
    expect(shouldResumeOnOpen('/workout', true)).toBe(false);
  });
});
