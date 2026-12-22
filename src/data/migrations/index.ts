import type { Db } from '../db';
import { sql as legacySql } from './001_legacy';
import { up as v2Up } from './002_v2';
import { up as v3Up } from './003_enqueue_all';
import { up as v4Up } from './004_exercise_muscles';

export interface Migration {
  version: number;
  name: string;
  up(tx: Db): Promise<void>;
}

/** Ordered list. Never edit a shipped migration; add a new one. */
export const migrations: Migration[] = [
  { version: 1, name: '001_legacy', up: (tx) => tx.exec(legacySql) },
  { version: 2, name: '002_v2', up: v2Up },
  { version: 3, name: '003_enqueue_all', up: v3Up },
  { version: 4, name: '004_exercise_muscles', up: v4Up },
];

export const LATEST_VERSION = migrations[migrations.length - 1].version;
