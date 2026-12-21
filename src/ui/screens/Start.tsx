// Start a workout: programs (templates) with start/menu, new program, empty workout (WR-7).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAction, useLayout, useRead } from '../../features/data';
import { duplicateTemplate, listTemplates, trashTemplate } from '../../data/repos/templates';
import { startWorkout } from '../../data/repos/workouts';
import type { Template } from '../../domain/model';
import { Page, Empty } from '../kit/Page';
import { Icon } from '../kit/Icon';
import { tid } from '../kit/tid';
import { Confirm, Sheet } from '../kit/Sheet';
import { Slot } from '../layout/Slot';
import { softButtonClass } from '../kit/blockStyle';

export function Start() {
  const layout = useLayout();
  const navigate = useNavigate();
  const run = useAction();
  const { data: templates = [] } = useRead(['templates'], listTemplates);
  const [menu, setMenu] = useState<Template | null>(null);
  const [toDelete, setToDelete] = useState<Template | null>(null);

  const start = async (templateId: string | null) => {
    await run((ctx) => startWorkout(ctx, templateId));
    navigate('/workout', { replace: true });
  };

  return (
    <Page title="Start workout" back="/" actions={
      <button className="rounded-full px-3 py-1.5 text-sm font-semibold text-accent-600" onClick={() => navigate('/templates/new')}>New template</button>
    }>
      <Slot layout={layout} screen="start" slot="body" render={{
        'template-list': (_p, k) => (
          <section key={k}>
            <h2 className="px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">Programs</h2>
            {!templates.length && <Empty>No programs yet. Create your first one above.</Empty>}
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {templates.map((t) => (
                <li key={t.id} className="flex items-center gap-2 px-4 py-3">
                  <button {...tid(`template-item-${t.name}`)} className="min-w-0 flex-1 text-left" onClick={() => navigate(`/templates/${t.id}`)}>
                    <div className="truncate font-semibold">{t.name}</div>
                    <div className="truncate text-sm text-gray-500">{t.exercises.map((e) => e.name).join(', ') || 'No exercises'}</div>
                  </button>
                  <button {...tid(`template-start-${t.name}`)} onClick={() => start(t.id)} className="rounded-full bg-accent-600 px-4 py-2 text-sm font-semibold text-white">Start</button>
                  <button {...tid(`template-menu-${t.name}`)} aria-label={`More for ${t.name}`} onClick={() => setMenu(t)} className="rounded-full p-2 text-gray-500"><Icon name="more" /></button>
                </li>
              ))}
            </ul>
          </section>
        ),
        'empty-workout-button': (p, k) => (
          <div key={k} className="p-4">
            <button {...tid('start-empty')} onClick={() => start(null)}
              className={p.color || p.shape || p.size
                ? `w-full ${softButtonClass({ size: 'l', ...p })}`
                : 'w-full rounded-xl border-2 border-dashed border-gray-300 py-3 font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300'}>
              Empty workout
            </button>
          </div>
        ),
      }} />

      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.name}>
        {menu && (
          <div className="flex flex-col">
            {[
              ['Edit', () => navigate(`/templates/${menu.id}/edit`)],
              ['Duplicate', () => run((ctx) => duplicateTemplate(ctx, menu.id))],
              ['Versions', () => navigate(`/templates/${menu.id}/versions`)],
              ['Delete', () => setToDelete(menu)],
            ].map(([label, fn]) => (
              <button key={label as string} className={`py-3 text-left text-base ${label === 'Delete' ? 'text-red-600' : ''}`}
                onClick={() => { setMenu(null); void (fn as () => unknown)(); }}>
                {label as string}
              </button>
            ))}
          </div>
        )}
      </Sheet>
      <Confirm open={!!toDelete} title={`Delete “${toDelete?.name}”?`}
        message="The program moves to the trash for 30 days. Workouts you did with it stay in your journal."
        confirmLabel="Move to trash" danger onCancel={() => setToDelete(null)}
        onConfirm={() => { const t = toDelete!; setToDelete(null); void run((ctx) => trashTemplate(ctx, t.id)); }} />
    </Page>
  );
}
