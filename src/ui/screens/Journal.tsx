// HI-1: Journal as a list or a month calendar; WR-20 and AI-6 notices; Profile and assistant from the header.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAction, useLayout, useRead, useSettings } from '../../features/data';
import { listJournal, type JournalItem } from '../../data/repos/history';
import { setSetting } from '../../data/repos/settings';
import { Page, Empty } from '../kit/Page';
import { Icon } from '../kit/Icon';
import { tid } from '../kit/tid';
import { fmtDate, fmtDuration, fmtShortDate } from '../kit/format';
import { Slot } from '../layout/Slot';
import { resolveSlot } from '../layout/resolve';
import { AssistantButton } from './Assistant';
import { StartButton } from './Shell';
import { HeaderIconButton } from '../kit/HeaderIconButton';

export function Journal() {
  const layout = useLayout();
  const settings = useSettings();
  const navigate = useNavigate();
  const run = useAction();
  const { data: items = [] } = useRead(['journal'], listJournal);
  const views = resolveSlot(layout, 'journal', 'body').filter((b) => b.props.visible !== false).map((b) => b.block);
  const [view, setView] = useState<'journal-list' | 'journal-calendar'>('journal-list');
  const active = views.includes(view) ? view : (views[0] as typeof view | undefined);

  return (
    <Page
      title="Journal"
      header={(title) => (
        <Slot layout={layout} screen="journal" slot="header" direction="row" defaultAlign="right" title={title}
          extra={views.length > 1 && (
            <HeaderIconButton id="journal-toggle" label={active === 'journal-list' ? 'Calendar view' : 'List view'}
              icon={active === 'journal-list' ? 'calendar' : 'list'}
              onClick={() => setView(active === 'journal-list' ? 'journal-calendar' : 'journal-list')} />
          )}
          render={{
            'settings-entry': (p, k) => <HeaderIconButton key={k} id="profile" label="Profile" icon="user" props={p} onClick={() => navigate('/profile')} />,
            'assistant-button': (p, k) => <AssistantButton key={k} screen="journal" props={p} />,
            'start-button': (p, k) => <StartButton key={k} props={p} size="small" />,
          }} />
      )}
    >
      {settings.autoFinishedNotice && (
        <div className="m-3 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100" {...tid('auto-finish-notice')}>
          <span className="flex-1">Your last workout had no activity for 20 minutes, so it was finished and saved automatically.</span>
          <button className="font-semibold" onClick={() => run((ctx) => setSetting(ctx, 'autoFinishedNotice', null))}>OK</button>
        </div>
      )}
      {settings.deliveredNotice.length > 0 && (
        <div className="m-3 flex items-start gap-3 rounded-xl bg-purple-50 p-3 text-sm text-purple-900 dark:bg-purple-900/30 dark:text-purple-100" {...tid('delivered-notice')}>
          <div className="flex-1 space-y-2">
            {settings.deliveredNotice.map((d) => (
              <p key={d.id}>
                You asked: “{d.text}”. {d.applied
                  ? 'This version of the app can do it, so I added it for you. You can undo it in the assistant.'
                  : 'This version of the app can do it. Ask the assistant again to add it.'}
              </p>
            ))}
          </div>
          <button className="font-semibold" onClick={() => run((ctx) => setSetting(ctx, 'deliveredNotice', []))}>OK</button>
        </div>
      )}
      {active === 'journal-calendar' ? <JournalCalendar items={items} /> : <JournalList items={items} />}
      <Slot layout={layout} screen="journal" slot="footer" defaultAlign="center" className="p-4" render={{
        'start-button': (p, k) => <StartButton key={k} props={p} />,
      }} />
    </Page>
  );
}

function JournalList({ items }: { items: JournalItem[] }) {
  if (!items.length) return <Empty>No workouts yet. Tap + to start one.</Empty>;
  return (
    <ul {...tid('journal-list')} className="divide-y divide-gray-100 dark:divide-gray-800">
      {items.map((w, i) => (
        <li key={w.id}>
          <Link to={`/history/${w.id}`} {...tid(`journal-item-${i}`)} className="block px-4 py-3 active:bg-gray-50 dark:active:bg-gray-900">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{w.templateName ?? 'Workout'}</span>
              <span className="text-xs text-gray-500">{fmtDate(w.startedAt)}</span>
            </div>
            <div className="mt-0.5 truncate text-sm text-gray-600 dark:text-gray-400">{w.exerciseNames.join(', ') || 'No exercises'}</div>
            <div className="mt-0.5 text-xs text-gray-500">
              {w.setCount} {w.setCount === 1 ? 'set' : 'sets'} · {fmtDuration(w.finishedAt - w.startedAt)}{w.edited ? ' · Edited' : ''}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function JournalCalendar({ items }: { items: JournalItem[] }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selected, setSelected] = useState<string | null>(null);
  const byDay = useMemo(() => {
    const m = new Map<string, JournalItem[]>();
    for (const w of items) {
      const d = new Date(w.startedAt);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      m.set(key, [...(m.get(key) ?? []), w]);
    }
    return m;
  }, [items]);
  const first = month.getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const keyOf = (day: number) => `${month.getFullYear()}-${month.getMonth()}-${day}`;
  const shown = selected ? byDay.get(selected) ?? [] : [];

  return (
    <div {...tid('journal-calendar')} className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <button aria-label="Previous month" className="rounded-full p-2" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Icon name="back" /></button>
        <span className="font-semibold">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        <button aria-label="Next month" className="rotate-180 rounded-full p-2" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Icon name="back" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-gray-500">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <div key={i}>{d}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (day === null) return <div key={i} />;
          const has = byDay.has(keyOf(day));
          const isSel = selected === keyOf(day);
          return (
            <button key={i} onClick={() => setSelected(has ? keyOf(day) : null)}
              className={`aspect-square rounded-full text-sm ${has ? 'bg-accent-600 font-semibold text-white' : 'text-gray-700 dark:text-gray-300'} ${isSel ? 'ring-2 ring-accent-300' : ''}`}>
              {day}
            </button>
          );
        })}
      </div>
      {shown.map((w) => (
        <Link key={w.id} to={`/history/${w.id}`} className="mt-3 block rounded-xl bg-gray-50 p-3 dark:bg-gray-900">
          <div className="font-semibold">{w.templateName ?? 'Workout'}</div>
          <div className="text-sm text-gray-500">{fmtShortDate(w.startedAt)} · {w.setCount} sets</div>
        </Link>
      ))}
    </div>
  );
}
