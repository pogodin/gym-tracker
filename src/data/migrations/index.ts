import type { Db } from '../db';
import { sql as legacySql } from './001_legacy';
import { up as v2Up } from './002_v2';

export interface Migration {
  version: number;
  name: string;
  up(tx: Db): Promise<void>;
}

/** Ordered list. Never edit a shipped migration; add a new one. */
export const migrations: Migration[] = [
  { version: 1, name: '001_legacy', up: (tx) => tx.exec(legacySql) },
  { version: 2, name: '002_v2', up: v2Up },
];

export const LATEST_VERSION = migrations[migrations.length - 1].version;
