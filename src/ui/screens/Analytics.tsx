// PR-1..PR-4: up to 3 exercises, best working weight per workout, period selector, change over period.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLayout, useRead, useSettings } from '../../features/data';
import { bestWeightSeries, exercisesWithHistory, exerciseHistory, type ProgressPoint } from '../../data/repos/progress';
import { fromGrams, type WeightUnit } from '../../domain/units';
import { useParams } from 'react-router-dom';
import { Page, Empty } from '../kit/Page';
import { Sheet } from '../kit/Sheet';
import { tid } from '../kit/tid';
import { fmtDate, fmtSet, fmtShortDate } from '../kit/format';
import { Slot } from '../layout/Slot';

const DAY = 86_400_000;
const PERIODS = [
  { id: 'week', label: 'Week', days: 7 }, { id: 'month', label: 'Month', days: 30 }, { id: '3m', label: '3M', days: 91 },
  { id: '6m', label: '6M', days: 182 }, { id: '1y', label: '1Y', days: 365 }, { id: 'max', label: 'Max', days: 0 },
] as const;

export function Analytics() {
  const layout = useLayout();
  const { unit } = useSettings();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('3m');
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [picking, setPicking] = useState(false);
  const { data: options = [] } = useRead(['exercises-with-history'], exercisesWithHistory);
  const selected = (chosen ?? options.slice(0, 3).map((o) => o.id)).filter((id) => options.some((o) => o.id === id));
  const days = PERIODS.find((p) => p.id === period)!.days;
  const [today] = useState(() => Date.now());
  const since = days ? today - days * DAY : 0;

  return (
    <Page title="Analytics" actions={<button className="px-3 text-sm font-semibold text-accent-600" onClick={() => setPicking(true)}>Exercises</button>}>
      <Slot layout={layout} screen="analytics" slot="header" render={{
        'period-selector': (_p, k) => (
          <div key={k} {...tid('period-selector')} className="flex gap-1 p-3">
            {PERIODS.map((p) => (
              <button key={p.id} onClick={() => setPeriod(p.id)}
                className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${p.id === period ? 'bg-accent-600 text-white' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>
                {p.label}
              </button>
            ))}
          </div>
        ),
      }} />
      {!options.length && <Empty>Finish a workout to see your progress here.</Empty>}
      <Slot layout={layout} screen="analytics" slot="body" render={{
        'chart-card': (_p, k) => (
          <div key={k} className="space-y-3 px-3 pb-6">
            {selected.map((id, i) => (
              <ChartCard key={id} index={i} exerciseId={id} name={options.find((o) => o.id === id)?.name ?? ''} since={since} unit={unit} />
            ))}
          </div>
        ),
      }} />
      <Sheet open={picking} onClose={() => setPicking(false)} title="Pick up to 3 exercises">
        <ul>
          {options.map((o) => {
            const on = selected.includes(o.id);
            return (
              <li key={o.id}>
                <button className={`w-full py-2.5 text-left ${on ? 'font-semibold text-accent-600' : ''}`} disabled={!on && selected.length >= 3}
                  onClick={() => setChosen(on ? selected.filter((x) => x !== o.id) : [...selected, o.id])}>
                  {on ? '✓ ' : ''}{o.name}
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </Page>
  );
}

function ChartCard({ exerciseId, name, since, unit, index }: { exerciseId: string; name: string; since: number; unit: WeightUnit; index: number }) {
  const { data: points = [] } = useRead(['series', exerciseId, since], (ctx) => bestWeightSeries(ctx, exerciseId, since));
  const values = points.map((p) => fromGrams(p.bestG, unit));
  const current = values.length ? values[values.length - 1] : null;
  const change = values.length > 1 ? Math.round((values[values.length - 1] - values[0]) * 10) / 10 : 0;
  return (
    <section {...tid(`chart-card-${index}`)} className="rounded-2xl bg-white p-3 shadow-sm dark:bg-gray-900">
      <div className="flex items-baseline justify-between">
        <Link to={`/exercise/${exerciseId}`} className="font-semibold">{name}</Link>
        <span className="text-xl font-bold">{current !== null ? `${current} ${unit}` : '–'}</span>
      </div>
      {values.length > 0 && (
        <div className={`text-sm ${change > 0 ? 'text-green-600' : change < 0 ? 'text-red-600' : 'text-gray-500'}`}>
          {change > 0 ? '+' : ''}{change} {unit} this period
        </div>
      )}
      <LineChart points={points} values={values} />
    </section>
  );
}

function LineChart({ points, values }: { points: ProgressPoint[]; values: number[] }) {
  if (points.length === 0) return <p className="py-6 text-center text-sm text-gray-500">No weighted sets in this period</p>;
  const W = 320, H = 120, P = 8;
  const min = Math.min(...values), max = Math.max(...values);
  const t0 = points[0].date, t1 = points[points.length - 1].date;
  const x = (t: number) => (t1 === t0 ? W / 2 : P + ((t - t0) / (t1 - t0)) * (W - 2 * P));
  const y = (v: number) => (max === min ? H / 2 : H - P - ((v - min) / (max - min)) * (H - 2 * P));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(values[i]).toFixed(1)}`).join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 h-32 w-full text-accent-600" role="img" aria-label="Best weight over time">
        <path d={d} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
        {points.map((p, i) => <circle key={p.workoutId} cx={x(p.date)} cy={y(values[i])} r={3} fill="currentColor" />)}
      </svg>
      <div className="flex justify-between text-xs text-gray-400"><span>{fmtShortDate(t0)}</span><span>{fmtShortDate(t1)}</span></div>
    </div>
  );
}

/** PR-5: all past sets of one exercise. */
export function ExerciseHistory() {
  const { id = '' } = useParams();
  const { unit } = useSettings();
  const { data: entries = [] } = useRead(['exercise-history', id], (ctx) => exerciseHistory(ctx, id));
  const { data: options = [] } = useRead(['exercises-with-history'], exercisesWithHistory);
  return (
    <Page title={options.find((o) => o.id === id)?.name ?? 'Exercise'} back>
      {!entries.length && <Empty>No finished sets yet.</Empty>}
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {entries.map((e) => (
          <li key={e.workoutId} className="px-4 py-3">
            <Link to={`/history/${e.workoutId}`} className="text-sm font-semibold">{fmtDate(e.date)}</Link>
            <div className="mt-1 flex flex-wrap gap-x-3 text-sm tabular-nums text-gray-600 dark:text-gray-300">
              {e.sets.map((s) => <span key={s.id}>{fmtSet(s, unit)}</span>)}
            </div>
          </li>
        ))}
      </ul>
    </Page>
  );
}
