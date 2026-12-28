// AC-3, AC-4, AC-8 and app notices, stored as JSON values in the synced `setting` table.
import type { WeightUnit } from '../../domain/units';
import { DEFAULT_PLATES, type PlateConfig } from '../../domain/plates';
import { recordChange, type DataContext } from '../context';

import type { Theme } from '../../domain/theme';

export type { Theme };

/** `applied`: the change is on the user's screens; otherwise the app can do it now, but they have to ask again. */
export interface DeliveredRequest { id: string; text: string; applied: boolean }

export interface Settings {
  unit: WeightUnit;
  theme: Theme;
  plates: Record<WeightUnit, PlateConfig>;
  /** WR-20: id of a workout finished automatically, until the user has seen the note. */
  autoFinishedNotice: string | null;
  /** AI-6: requests a new app version has fulfilled, until the user has seen the note. */
  deliveredNotice: DeliveredRequest[];
}

export const DEFAULT_SETTINGS: Settings = {
  unit: 'lb',
  theme: 'system',
  plates: { lb: { ...DEFAULT_PLATES.lb, plates: [...DEFAULT_PLATES.lb.plates] }, kg: { ...DEFAULT_PLATES.kg, plates: [...DEFAULT_PLATES.kg.plates] } },
  autoFinishedNotice: null,
  deliveredNotice: [],
};

export async function getSettings(ctx: DataContext): Promise<Settings> {
  const rows = await ctx.db.all<{ key: string; value_json: string }>('SELECT key, value_json FROM setting');
  const stored = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value_json)]));
  return { ...DEFAULT_SETTINGS, ...stored } as Settings;
}

export async function setSetting<K extends keyof Settings>(ctx: DataContext, key: K, value: Settings[K]) {
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO setting (key, value_json, updated_at, device_id) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, device_id = excluded.device_id`,
      [key, JSON.stringify(value), ctx.hlc.now(), ctx.deviceId]);
    await recordChange(tx, 'setting', key);
  });
}
