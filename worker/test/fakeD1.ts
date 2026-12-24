// Minimal D1Database over sql.js for unit tests (prepare/bind/first/all/run/batch).
// With D1_ENGINE=real the same tests run on Cloudflare's own local engine instead (`npm run test:d1`, realD1.ts), which
// enforces limits that sql.js does not have: docs/testing/server-on-real-engine.md.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import initSqlJs, { type Database } from 'sql.js';

type Value = string | number | null;

class Stmt {
  private db: Database;
  private sql: string;
  private params: Value[];
  private onQuery: () => void;
  constructor(db: Database, sql: string, params: Value[], onQuery: () => void) {
    this.db = db;
    this.sql = sql;
    this.params = params;
    this.onQuery = onQuery;
  }
  bind(...params: unknown[]) {
    return new Stmt(this.db, this.sql, params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : (p as Value) ?? null)), this.onQuery);
  }
  rows<T>(): T[] {
    const s = this.db.prepare(this.sql);
    try {
      s.bind(this.params);
      const out: T[] = [];
      while (s.step()) out.push(s.getAsObject() as T);
      return out;
    } finally {
      s.free();
    }
  }
  async first<T>() { this.onQuery(); return (this.rows<T>()[0] ?? null) as T | null; }
  async all<T>() { this.onQuery(); return { results: this.rows<T>(), success: true }; }
  async run() { this.onQuery(); this.rows(); return { success: true }; }
}

export async function fakeD1(): Promise<D1Database & { queries: number }> {
  if (process.env.D1_ENGINE === 'real') return (await import('./realD1')).realD1();
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  // Every migration in order, the way `wrangler d1 migrations apply` runs them.
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(join(dir, file), 'utf8'));
  let queries = 0;
  return {
    /** Queries as D1 counts them: one per statement run on its own, one per batch. */
    get queries() { return queries; },
    prepare: (sql: string) => new Stmt(db, sql, [], () => { queries++; }),
    batch: async (stmts: Stmt[]) => {
      queries++;
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => ({ results: s.rows(), success: true }));
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as D1Database & { queries: number };
}
