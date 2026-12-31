// The request loop's way into the database (.github/workflows/ai-build.yml). It prints numbers and states only: the
// log of a run is public, the words of a user are not.
//   node worker/ops/requests.mjs next <database> <per day> [number]   start the oldest new request, print its number
//   node worker/ops/requests.mjs write <database> <number> <file>     its words, for the step that reads them
//   node worker/ops/requests.mjs mark <database> <number> <state>
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as d1 from './d1.mjs';

const STATES = ['declined', 'needs-owner', 'pr', 'failed'];
const DAY_MS = 24 * 60 * 60 * 1000;

function whole(value, what) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${what} must be a whole number`);
  return n;
}

/** null when there is nothing to do or enough was started in the last 24 hours. */
export function next(db, perDay, wanted, now = Date.now()) {
  const [{ n }] = d1.query(db, `SELECT COUNT(*) AS n FROM request_queue WHERE started_at > ${now - DAY_MS}`);
  if (n >= whole(perDay, 'per day')) return null;
  const one = wanted ? `AND number = ${whole(wanted, 'number')}` : '';
  // Without its words (the account was deleted) a request is nobody's any more.
  const [row] = d1.query(db, `SELECT number FROM request_queue WHERE state = 'new' ${one} AND number IN (SELECT issue_number FROM ai_request) ORDER BY number LIMIT 1`);
  if (!row) return null;
  d1.execute(db, `UPDATE request_queue SET state = 'started', started_at = ${now} WHERE number = ${row.number};`);
  return row.number;
}

/** What the triage reads: the words, the screen and what was missing. No user id. */
export function words(db, number) {
  const [row] = d1.query(db, `SELECT r.text, r.screen, r.missing, q.catalog_version, q.app_version FROM ai_request r JOIN request_queue q ON q.number = r.issue_number WHERE q.number = ${whole(number, 'number')} ORDER BY r.created_at LIMIT 1`);
  if (!row) throw new Error(`request ${number} has no words any more`);
  return `# Request ${number}\n\nRequest: ${row.text}\nScreen: ${row.screen}\nMissing: ${row.missing ?? ''}\nCatalog: v${row.catalog_version}, app ${row.app_version}\n`;
}

export function mark(db, number, state) {
  if (!STATES.includes(state)) throw new Error(`unknown state ${state}`);
  d1.execute(db, `UPDATE request_queue SET state = '${state}' WHERE number = ${whole(number, 'number')};`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, db, a, b] = process.argv.slice(2);
  if (command === 'next') process.stdout.write(String(next(db, a, b) ?? ''));
  else if (command === 'write') writeFileSync(b, words(db, a));
  else if (command === 'mark') mark(db, a, b);
  else throw new Error('next, write or mark');
}
