// sql.js driver: unit tests (Node) and fixture migrations.
import type { Database, SqlJsStatic } from 'sql.js';
import { createDb, type Db, type Driver } from './db';

export function sqljsDriver(database: Database): Driver {
  return {
    async exec(sql) {
      database.exec(sql);
    },
    async run(sql, params) {
      database.run(sql, params);
    },
    async all<T>(sql: string, params: (string | number | null)[]) {
      const stmt = database.prepare(sql);
      try {
        stmt.bind(params);
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
  };
}

export function openSqljs(SQL: SqlJsStatic, data?: Uint8Array): { db: Db; database: Database } {
  const database = new SQL.Database(data);
  database.exec('PRAGMA foreign_keys = ON');
  return { db: createDb(sqljsDriver(database)), database };
}
