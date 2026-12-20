// Native SQLite through @capacitor-community/sqlite (Android/iOS); jeep-sqlite in a desktop browser.
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import { Capacitor } from '@capacitor/core';
import { createDb, type Db, type Driver } from './db';

export const DB_NAME = 'gym_tracker';

async function openConnection(): Promise<{ conn: SQLiteDBConnection; sqlite: SQLiteConnection; web: boolean }> {
  const web = Capacitor.getPlatform() === 'web';
  if (web) {
    const { defineCustomElements } = await import('jeep-sqlite/loader');
    await defineCustomElements(window);
    if (!document.querySelector('jeep-sqlite')) {
      const el = document.createElement('jeep-sqlite');
      document.body.appendChild(el);
    }
    await customElements.whenDefined('jeep-sqlite');
  }
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  if (web) await sqlite.initWebStore();
  const existing = (await sqlite.isConnection(DB_NAME, false)).result;
  const conn = existing
    ? await sqlite.retrieveConnection(DB_NAME, false)
    : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  await conn.open();
  await conn.execute('PRAGMA foreign_keys = ON;', false);
  return { conn, sqlite, web };
}

export async function openCapacitorDb(): Promise<Db> {
  const { conn, sqlite, web } = await openConnection();
  const driver: Driver = {
    async exec(sql) {
      await conn.execute(sql, false);
    },
    async run(sql, params) {
      await conn.run(sql, params, false);
    },
    async all<T>(sql: string, params: (string | number | null)[]) {
      const res = await conn.query(sql, params);
      return (res.values ?? []) as T[];
    },
    async begin() {
      await conn.beginTransaction();
    },
    async commit() {
      await conn.commitTransaction();
    },
    async rollback() {
      await conn.rollbackTransaction();
    },
    afterCommit: web ? () => sqlite.saveToStore(DB_NAME) : undefined,
  };
  return createDb(driver);
}
