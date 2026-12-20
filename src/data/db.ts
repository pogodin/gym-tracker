// Minimal async SQLite interface shared by the native (Capacitor) and sql.js (tests, web) drivers.
// Every multi-row write goes through transaction() so partial writes roll back (architecture §4).

export type SqlValue = string | number | null;

export interface Db {
  /** Run one or more statements without parameters (DDL, PRAGMA). */
  exec(sql: string): Promise<void>;
  /** Run one statement with parameters. */
  run(sql: string, params?: SqlValue[]): Promise<void>;
  /** Run a query and return rows as plain objects. */
  all<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Run fn inside BEGIN/COMMIT; ROLLBACK on error. Nested calls join the outer transaction. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

/** Low-level driver: no locking, no transactions. */
export interface Driver {
  exec(sql: string): Promise<void>;
  run(sql: string, params: SqlValue[]): Promise<void>;
  all<T>(sql: string, params: SqlValue[]): Promise<T[]>;
  /** Called after each committed write (web persistence). */
  afterCommit?(): Promise<void>;
  /** Native transaction API, when the driver has one; otherwise BEGIN/COMMIT/ROLLBACK are executed. */
  begin?(): Promise<void>;
  commit?(): Promise<void>;
  rollback?(): Promise<void>;
}

/**
 * Wraps a driver with a FIFO lock so a transaction on the single connection is never interleaved
 * with other statements.
 */
export function createDb(driver: Driver): Db {
  let tail: Promise<unknown> = Promise.resolve();

  const lock = <T>(fn: () => Promise<T>): Promise<T> => {
    const result = tail.then(fn, fn);
    tail = result.catch(() => undefined);
    return result;
  };

  const inTx: Db = {
    exec: (sql) => driver.exec(sql),
    run: (sql, params = []) => driver.run(sql, params),
    all: <T>(sql: string, params: SqlValue[] = []) => driver.all<T>(sql, params),
    transaction: (fn) => fn(inTx),
  };

  return {
    exec: (sql) => lock(async () => { await driver.exec(sql); await driver.afterCommit?.(); }),
    run: (sql, params = []) => lock(async () => { await driver.run(sql, params); await driver.afterCommit?.(); }),
    all: <T>(sql: string, params: SqlValue[] = []) => lock(() => driver.all<T>(sql, params)),
    transaction: <T>(fn: (tx: Db) => Promise<T>) =>
      lock(async () => {
        await (driver.begin ? driver.begin() : driver.exec('BEGIN'));
        try {
          const value = await fn(inTx);
          await (driver.commit ? driver.commit() : driver.exec('COMMIT'));
          await driver.afterCommit?.();
          return value;
        } catch (err) {
          await (driver.rollback ? driver.rollback() : driver.exec('ROLLBACK'));
          throw err;
        }
      }),
  };
}
