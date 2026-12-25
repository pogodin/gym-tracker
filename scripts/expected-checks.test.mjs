// The reviewer waits for the workflows in .github/ai-review/expected-checks.txt. One that is missing there could fail
// to start without anyone noticing.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

const DIR = '.github/workflows';

it('the reviewer expects every workflow that always runs on a pull request', () => {
  const listed = readFileSync('.github/ai-review/expected-checks.txt', 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const always = readdirSync(DIR).filter((f) => f.endsWith('.yml')).filter((f) => {
    const { on } = parse(readFileSync(`${DIR}/${f}`, 'utf8'));
    return typeof on === 'object' && 'pull_request' in on && !on.pull_request?.paths && !on.pull_request?.['paths-ignore'];
  });
  expect(listed.sort()).toEqual(always.sort());
});
