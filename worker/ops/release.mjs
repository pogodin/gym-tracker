// Which version of the server runs, and the way back to an earlier one (docs/ops/server-rescue.md).
//   node worker/ops/release.mjs current <worker>             prints the version that serves people now
//   node worker/ops/release.mjs back <worker> <version> <url>  returns to it and waits until it answers
// The database stays as it is: old code must work with the new database (docs/architecture/data-model.md).
import { fileURLToPath } from 'node:url';
import { json, wrangler } from './d1.mjs';

export function current(worker) {
  const { versions } = json(wrangler('deployments', 'status', '--name', worker, '--json'));
  return versions.reduce((a, b) => (b.percentage > a.percentage ? b : a)).version_id;
}

/** Waits until `ok` accepts what /health says, three times in a row: a change takes a while to reach every place. */
export async function healthy(url, ok = (h) => h.ok, tries = 40) {
  let last = 'no answer';
  for (let row = 0, i = 0; i < tries; i++) {
    try {
      const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(10_000) });
      last = `${res.status} ${(await res.text()).slice(0, 200)}`;
      row = res.ok && ok(JSON.parse(last.slice(4))) ? row + 1 : 0;
    } catch (e) { last = String(e); row = 0; }
    if (row === 3) return;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`${url}/health is not as expected: ${last}`);
}

export async function back(worker, version, url, ok) {
  wrangler('rollback', version, '--name', worker, '--message', 'Way back after a bad release', '--yes');
  if (current(worker) !== version) throw new Error(`${worker} does not run ${version} after the rollback`);
  await healthy(url, ok);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [action, worker, version, url] = process.argv.slice(2);
  if (action === 'current' && worker) console.log(current(worker));
  else if (action === 'back' && url) await back(worker, version, url);
  else { console.error('usage: release.mjs current <worker> | back <worker> <version> <url>'); process.exit(2); }
}
