// Minimal D1Database over sql.js for unit tests (prepare/bind/first/all/run/batch).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import initSqlJs, { type Database } from 'sql.js';

type Value = string | number | null;

class Stmt {
  private db: Database;
  private sql: string;
  private params: Value[];
  constructor(db: Database, sql: string, params: Value[] = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...params: unknown[]) {
    return new Stmt(this.db, this.sql, params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : (p as Value) ?? null)));
  }
  private rows<T>(): T[] {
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
  async first<T>() { return (this.rows<T>()[0] ?? null) as T | null; }
  async all<T>() { return { results: this.rows<T>(), success: true }; }
  async run() { this.rows(); return { success: true }; }
}

export async function fakeD1(): Promise<D1Database> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../migrations/0001_init.sql'), 'utf8'));
  return {
    prepare: (sql: string) => new Stmt(db, sql),
    batch: async (stmts: Stmt[]) => Promise.all(stmts.map((s) => s.run())),
  } as unknown as D1Database;
}
