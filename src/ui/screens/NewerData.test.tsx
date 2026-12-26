// @vitest-environment happy-dom
// AC-9 on the real start of the app: data saved by a newer version is not opened, and the user is told to update.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getVersion, migrate } from '../../data/migrate';
import { LATEST_VERSION } from '../../data/migrations';
import { openTestDb } from '../../data/testing/openTestDb';
import { DataProvider } from '../../features/data';

vi.mock('../../features/identity', () => ({ initIdentity: vi.fn(), requestSync: vi.fn() }));
vi.mock('../../features/muscles', () => ({ requestMuscles: vi.fn(async () => false) }));
vi.mock('../../platform/lifecycle', () => ({ onResume: () => () => {} }));

beforeAll(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterAll(() => { vi.unstubAllGlobals(); });

it('AC-9: data of a newer app version is left as it is and the user is asked to update', async () => {
  const { db } = await openTestDb();
  await migrate(db);
  await db.exec(`PRAGMA user_version = ${LATEST_VERSION + 1}`);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => { root.render(<DataProvider open={async () => db}>the app</DataProvider>); });
  await vi.waitFor(async () => { await act(async () => {}); expect(host.textContent).toContain('Please update the app'); });
  expect(await getVersion(db)).toBe(LATEST_VERSION + 1);
  await act(async () => { root.unmount(); });
});
