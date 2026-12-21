// Profile and settings (AC-3, AC-4, AC-5, AC-8, AI-8) and the trash (HI-5).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAction, useLayout, useRead, useSettings } from '../../features/data';
import { setSetting, type Theme } from '../../data/repos/settings';
import { deleteWorkoutForever, listTrash, restoreWorkout, TRASH_DAYS, type TrashItem } from '../../data/repos/history';
import { deleteTemplateForever, restoreTemplate } from '../../data/repos/templates';
import { exportAll, importAll } from '../../data/repos/exportImport';
import { resetToDefault, undoLastChange } from '../../features/assistant';
import { DEFAULT_PLATES } from '../../domain/plates';
import type { WeightUnit } from '../../domain/units';
import { saveJsonFile, pickJsonFile } from '../../platform/files';
import { Page, Empty } from '../kit/Page';
import { tid } from '../kit/tid';
import { Confirm, Sheet } from '../kit/Sheet';
import { fmtDate } from '../kit/format';
import { Slot } from '../layout/Slot';
import { APP_VERSION } from '../../features/assistant';
import { AccountSection } from './AccountSection';

function Row({ label, value, onClick, testId, danger }: { label: string; value?: string; onClick: () => void; testId?: string; danger?: boolean }) {
  return (
    <button {...(testId ? tid(testId) : {})} onClick={onClick} className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-gray-50 dark:active:bg-gray-900">
      <span className={danger ? 'text-red-600' : ''}>{label}</span>
      {value && <span className="text-gray-500">{value}</span>}
    </button>
  );
}

function Choice<T extends string>({ open, title, options, value, onPick, onClose }: {
  open: boolean; title: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col">
        {options.map((o) => (
          <button key={o.value} className={`py-3 text-left ${o.value === value ? 'font-semibold text-accent-600' : ''}`} onClick={() => { onPick(o.value); onClose(); }}>
            {o.label}{o.value === value ? ' ✓' : ''}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function Profile() {
  const settings = useSettings();
  const layout = useLayout();
  const navigate = useNavigate();
  const run = useAction();
  const [sheet, setSheet] = useState<'units' | 'theme' | 'plates' | 'data' | null>(null);
  const [message, setMessage] = useState('');
  const unit = settings.unit;

  return (
    <Page title="Profile" back="/">
      {message && <p className="mx-4 mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800 dark:bg-green-900/30 dark:text-green-200">{message}</p>}
      <AccountSection onMessage={setMessage} />
      <Slot layout={layout} screen="profile" slot="body" className="divide-y divide-gray-100 dark:divide-gray-800" render={{
        'units-setting': (_p, k) => <Row key={k} testId="settings-units" label="Units" value={unit} onClick={() => setSheet('units')} />,
        'theme-setting': (_p, k) => <Row key={k} testId="settings-theme" label="Theme" value={{ system: 'Follow phone', light: 'Light', dark: 'Dark' }[settings.theme]} onClick={() => setSheet('theme')} />,
        'plates-setting': (_p, k) => <Row key={k} testId="settings-plates" label="Bar and plates" value={`${settings.plates[unit].bar} ${unit} bar`} onClick={() => setSheet('plates')} />,
        'trash-entry': (_p, k) => <Row key={k} testId="trash" label="Trash" onClick={() => navigate('/profile/trash')} />,
        'data-entry': (_p, k) => <Row key={k} testId="settings-data" label="Export or import data" onClick={() => setSheet('data')} />,
        'layout-reset': (_p, k) => (
          <div key={k}>
            <Row label="Undo last interface change" onClick={async () => { const v = await run(undoLastChange); setMessage(v ? 'Undone.' : 'Nothing to undo.'); }} />
            <Row label="Reset to default layout" onClick={async () => { await run(resetToDefault); setMessage('Interface reset to the default layout.'); }} />
          </div>
        ),
      }} />
      <p className="px-4 py-6 text-center text-xs text-gray-400">Gym Tracker {APP_VERSION}</p>

      <Choice open={sheet === 'units'} title="Units" value={unit} onClose={() => setSheet(null)}
        options={[{ value: 'lb', label: 'lb' }, { value: 'kg', label: 'kg' }]}
        onPick={(v: WeightUnit) => run((ctx) => setSetting(ctx, 'unit', v))} />
      <Choice open={sheet === 'theme'} title="Theme" value={settings.theme} onClose={() => setSheet(null)}
        options={[{ value: 'system', label: 'Follow phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
        onPick={(v: Theme) => run((ctx) => setSetting(ctx, 'theme', v))} />
      <PlatesSheet key={`${unit}-${sheet}`} open={sheet === 'plates'} onClose={() => setSheet(null)} />
      <Sheet open={sheet === 'data'} onClose={() => setSheet(null)} title="Your data">
        <div className="flex flex-col gap-2">
          <button className="rounded-xl bg-accent-600 py-3 font-semibold text-white" onClick={async () => {
            const file = await run(exportAll);
            await saveJsonFile(`gym-tracker-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(file));
            setSheet(null);
          }}>Export all data</button>
          <button className="rounded-xl bg-gray-100 py-3 font-semibold dark:bg-gray-800" onClick={async () => {
            const json = await pickJsonFile();
            if (!json) return;
            try {
              await run((ctx) => importAll(ctx, json));
              setMessage('Import finished.');
            } catch (e) {
              setMessage(e instanceof Error ? e.message : 'Import failed.');
            }
            setSheet(null);
          }}>Import from a file</button>
        </div>
      </Sheet>
    </Page>
  );
}

function PlatesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const run = useAction();
  const unit = settings.unit;
  const cfg = settings.plates[unit];
  const [bar, setBar] = useState(String(cfg.bar));
  const [plates, setPlates] = useState(cfg.plates.join(', '));
  const save = () => {
    const list = plates.split(/[,\s]+/).map(Number).filter((n) => n > 0).sort((a, b) => b - a);
    const b = Number(bar);
    if (!(b > 0) || !list.length) return;
    void run((ctx) => setSetting(ctx, 'plates', { ...settings.plates, [unit]: { bar: b, plates: list } }));
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Bar and plates (${unit})`}>
      <label className="block text-sm text-gray-500">Bar weight
        <input value={bar} onChange={(e) => setBar(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-xl bg-gray-100 px-3 py-2 text-base text-gray-900 dark:bg-gray-800 dark:text-gray-100" />
      </label>
      <label className="mt-3 block text-sm text-gray-500">Available plates (pairs)
        <input value={plates} onChange={(e) => setPlates(e.target.value)} className="mt-1 w-full rounded-xl bg-gray-100 px-3 py-2 text-base text-gray-900 dark:bg-gray-800 dark:text-gray-100" />
      </label>
      <div className="mt-4 flex gap-2">
        <button className="flex-1 rounded-xl bg-gray-100 py-3 dark:bg-gray-800" onClick={() => { setBar(String(DEFAULT_PLATES[unit].bar)); setPlates(DEFAULT_PLATES[unit].plates.join(', ')); }}>Defaults</button>
        <button className="flex-1 rounded-xl bg-accent-600 py-3 font-semibold text-white" onClick={save}>Save</button>
      </div>
    </Sheet>
  );
}

export function Trash() {
  const run = useAction();
  const { data: items = [] } = useRead(['trash'], listTrash);
  const [forever, setForever] = useState<TrashItem | null>(null);
  const restore = (t: TrashItem) => run((ctx) => (t.kind === 'workout' ? restoreWorkout(ctx, t.id) : restoreTemplate(ctx, t.id)));
  return (
    <Page title="Trash" back>
      <p className="px-4 pt-3 text-sm text-gray-500">Items stay here for {TRASH_DAYS} days, then are removed.</p>
      {!items.length && <Empty>The trash is empty.</Empty>}
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {items.map((t, i) => (
          <li key={`${t.kind}-${t.id}`} {...tid(`trash-item-${i}`)} className="flex items-center gap-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{t.title}</div>
              <div className="text-xs text-gray-500">
                {t.kind === 'template' ? 'Program' : 'Workout'} · {t.reason === 'cancelled' ? 'cancelled' : 'deleted'} {fmtDate(t.deletedAt)}
              </div>
            </div>
            <button {...tid(`trash-restore-${i}`)} className="rounded-lg bg-accent-50 px-3 py-1.5 text-sm font-semibold text-accent-700 dark:bg-accent-900/30 dark:text-accent-200" onClick={() => restore(t)}>Restore</button>
            <button className="rounded-lg px-2 py-1.5 text-sm text-red-600" onClick={() => setForever(t)}>Delete</button>
          </li>
        ))}
      </ul>
      <Confirm open={!!forever} title="Delete forever?" message="This cannot be undone." confirmLabel="Delete forever" cancelLabel="Keep" danger
        onCancel={() => setForever(null)}
        onConfirm={() => { const t = forever!; setForever(null); void run((ctx) => (t.kind === 'workout' ? deleteWorkoutForever(ctx, t.id) : deleteTemplateForever(ctx, t.id))); }} />
    </Page>
  );
}
