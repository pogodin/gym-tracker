// scripts/release-check/side-by-side.sh against a stand-in for adb. The list of packages is long, as on a real phone:
// the first version of the script stopped reading it at the match and then called the app missing (run 53123128635).
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const STORE = 'ai.pogodin.gymtracker', DEV = `${STORE}.dev`;
const ADB = `#!/usr/bin/env bash
cd "$(dirname "$0")"
case "$*" in
  "shell pm list packages") sed 's/^/package:/' apps; seq -f 'package:other.app%.0f' 30000 ;;
  "install "*) [ "$CASE" != refuses ] || exit 1; [ "$CASE" != replaces ] || : > apps; echo ${STORE} >> apps ;;
  "shell dumpsys package "*) if [ "$CASE" = anew ] && grep -qx ${STORE} apps; then echo "    firstInstallTime=later"; else echo "    firstInstallTime=before"; fi ;;
  "shell pidof "*) [ "$CASE" != crashes ] || [ "$3" = ${DEV} ] || exit 1; echo 42 ;;
esac
`;

function run(CASE, apps = [DEV]) {
  const dir = mkdtempSync(join(tmpdir(), 'adb-'));
  writeFileSync(join(dir, 'adb'), ADB); chmodSync(join(dir, 'adb'), 0o755);
  writeFileSync(join(dir, 'apps'), apps.map((a) => `${a}\n`).join(''));
  const r = spawnSync('scripts/release-check/side-by-side.sh', ['store.apk'], {
    encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, CASE, SETTLE_S: '0', GITHUB_STEP_SUMMARY: join(dir, 'summary') },
  });
  return r.status === 0 ? 'passed' : /Side by side: (.*)/.exec(r.stdout)?.[1];
}

it('passes when both apps stand and run together', () => expect(run('good')).toBe('passed'));

it.each([
  ['good', [], 'the development app is not installed'],
  ['good', [DEV, STORE], "the development build still has the store's package name"],
  ['refuses', [DEV], "the store's build does not install beside the development app"],
  ['replaces', [DEV], 'one app replaced the other'],
  ['anew', [DEV], 'the development app was installed anew'],
  ['crashes', [DEV], 'the two apps do not run together'],
])('%s with %j: %s', (name, apps, why) => expect(run(name, apps)).toBe(why));
