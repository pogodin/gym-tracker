// AI-5: the request loop's side of the queue (worker/ops/requests.mjs). wrangler is replaced by a database in memory.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeEach, expect, it, vi } from 'vitest';
import { mark, next, words } from '../ops/requests.mjs';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
let db: InstanceType<typeof DatabaseSync>;
vi.mock('../ops/d1.mjs', () => ({
  query: (_: string, sql: string) => db.prepare(sql).all(),
  execute: (_: string, sql: string) => { db.exec(sql); },
}));

const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const ask = (number: number, { user = 'uid-alice', text = `idea ${number}`, words: kept = true } = {}) => {
  db.prepare("INSERT OR IGNORE INTO request_queue (number, catalog_version, app_version, created_at) VALUES (?, 1, '0.1.0', ?)").run(number, NOW);
  if (kept) db.prepare("INSERT INTO ai_request (id, user_id, anon_id, text, norm_text, screen, missing, status, issue_number, created_at) VALUES (?, ?, '', ?, ?, 'workout', 'a block', 'filed', ?, ?)")
    .run(`${number}-${user}`, user, text, text, number, NOW);
};
const state = (number: number) => (db.prepare('SELECT state FROM request_queue WHERE number = ?').get(number) as { state: string }).state;

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
});

it('takes the oldest new request once, and no more than allowed in 24 hours', () => {
  ask(1); ask(2); ask(3);
  expect(next('db', '2', '', NOW)).toBe(1);
  expect(state(1)).toBe('started');
  expect(next('db', '2', '', NOW + HOUR)).toBe(2);
  expect(next('db', '2', '', NOW + 2 * HOUR)).toBeNull();
  expect(next('db', '2', '', NOW + 26 * HOUR)).toBe(3);
  expect(next('db', '2', '', NOW + 60 * HOUR)).toBeNull();
});

it('takes the one that was asked for, unless it was started already', () => {
  ask(1); ask(2);
  expect(next('db', '5', '2', NOW)).toBe(2);
  expect(next('db', '5', '2', NOW)).toBeNull();
  expect(() => next('db', '5', '2 OR 1=1', NOW)).toThrow(/whole number/);
});

it('leaves out a request whose words went away with the account', () => {
  ask(1, { words: false });
  expect(next('db', '2', '', NOW)).toBeNull();
  expect(() => words('db', '1')).toThrow(/no words/);
});

it('the triage gets the words and the screen, never who asked', () => {
  ask(1, { text: 'show my heart rate' });
  ask(1, { user: 'uid-bob', text: 'Show my heart-rate!' });
  const text = words('db', '1');
  expect(text).toContain('Request: show my heart rate\nScreen: workout\nMissing: a block');
  expect(text).not.toMatch(/uid-|bob|alice/);
});

it('marks how it ended, and only with a state that exists', () => {
  ask(1);
  mark('db', '1', 'declined');
  expect(state(1)).toBe('declined');
  expect(() => mark('db', '1', "new'; DROP TABLE row; --")).toThrow(/unknown state/);
});
