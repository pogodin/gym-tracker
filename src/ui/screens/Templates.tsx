// Template detail, editor (TP-1, TP-5) and version history with restore (TP-3).
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAction, useRead } from '../../features/data';
import { createTemplate, getTemplate, listTemplateVersions, restoreTemplateVersion, saveTemplate } from '../../data/repos/templates';
import { startWorkout } from '../../data/repos/workouts';
import { EXERCISE_KINDS, type ExerciseKind, type TemplateVersion } from '../../domain/model';
import { Page } from '../kit/Page';
import { Icon } from '../kit/Icon';
import { tid } from '../kit/tid';
import { Sheet } from '../kit/Sheet';
import { fmtDate } from '../kit/format';
import { ExercisePicker } from './ExercisePicker';

const kindLabel = (k: ExerciseKind) => EXERCISE_KINDS.find((x) => x.kind === k)?.label ?? k;

export function TemplateDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const run = useAction();
  const { data: t } = useRead(['template', id], (ctx) => getTemplate(ctx, id));
  if (!t) return null;
  return (
    <Page title={t.name} back actions={<button className="px-3 font-semibold text-accent-600" onClick={() => navigate(`/templates/${id}/edit`, { replace: true })}>Edit</button>}>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {t.exercises.map((e) => (
          <li key={e.id} className="px-4 py-3">
            <div className="font-medium">{e.name}</div>
            <div className="text-xs text-gray-500">{`Type: ${kindLabel(e.kind)}`}</div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 p-4">
        <button className="rounded-xl bg-accent-600 py-3 font-semibold text-white"
          onClick={async () => { await run((ctx) => startWorkout(ctx, id)); navigate('/workout', { replace: true }); }}>Start workout</button>
        <button className="rounded-xl bg-gray-100 py-3 font-medium dark:bg-gray-800" onClick={() => navigate(`/templates/${id}/versions`)}>
          Versions (v{t.versionNo})
        </button>
      </div>
    </Page>
  );
}

interface Draft { name: string; kind: ExerciseKind }

export function TemplateEdit() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const run = useAction();
  const { data: t } = useRead(['template', id ?? 'new'], (ctx) => (id ? getTemplate(ctx, id) : Promise.resolve(null)));
  const [name, setName] = useState('');
  const [exercises, setExercises] = useState<Draft[]>([]);
  const [picker, setPicker] = useState(false);
  const [loaded, setLoaded] = useState(isNew);
  const [error, setError] = useState('');

  useEffect(() => {
    if (t && !loaded) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time load of the saved template into the form
      setName(t.name);
      setExercises(t.exercises.map((e) => ({ name: e.name, kind: e.kind })));
      setLoaded(true);
    }
  }, [t, loaded]);

  const move = (i: number, d: number) => {
    const next = [...exercises];
    const [x] = next.splice(i, 1);
    next.splice(Math.max(0, Math.min(next.length, i + d)), 0, x);
    setExercises(next);
  };

  const save = async () => {
    if (!name.trim()) { setError('Give the program a name.'); return; }
    // Back to the program list (the detail screen was replaced by this editor).
    if (isNew) await run((ctx) => createTemplate(ctx, name, exercises));
    else await run((ctx) => saveTemplate(ctx, id!, name, exercises));
    navigate(-1);
  };

  return (
    <Page title={isNew ? 'New template' : 'Edit template'} back actions={<button className="px-3 font-semibold text-accent-600" onClick={save}>Save</button>}>
      <div className="p-4">
        <input {...tid('template-name-input')} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Program name, e.g. Push Day"
          aria-label="Program name" className="w-full rounded-xl bg-gray-100 px-3 py-3 text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-accent-500 dark:bg-gray-800" />
        {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {exercises.map((e, i) => (
          <li key={`${e.name}-${i}`} className="flex items-center gap-1 px-4 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{e.name}</div>
              <div className="text-xs text-gray-500">{`Type: ${kindLabel(e.kind)}`}</div>
            </div>
            <button aria-label={`Move ${e.name} up`} disabled={i === 0} className="p-2 disabled:opacity-30" onClick={() => move(i, -1)}><Icon name="up" /></button>
            <button aria-label={`Move ${e.name} down`} disabled={i === exercises.length - 1} className="p-2 disabled:opacity-30" onClick={() => move(i, 1)}><Icon name="down" /></button>
            <button className="rounded-lg px-2 py-1 text-sm text-red-600" onClick={() => setExercises(exercises.filter((_, j) => j !== i))}>
              Remove {e.name}
            </button>
          </li>
        ))}
      </ul>
      <div className="p-4">
        <button {...tid('add-exercise')} onClick={() => setPicker(true)} className="w-full rounded-xl border-2 border-dashed border-gray-300 py-3 font-semibold text-accent-600 dark:border-gray-700">
          + Add exercise
        </button>
      </div>
      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={(n, kind) => { setExercises([...exercises, { name: n, kind }]); setPicker(false); }} />
    </Page>
  );
}

export function TemplateVersions() {
  const { id = '' } = useParams();
  const run = useAction();
  const { data: versions = [] } = useRead(['template-versions', id], (ctx) => listTemplateVersions(ctx, id));
  const [open, setOpen] = useState<TemplateVersion | null>(null);
  return (
    <Page title="Versions" back>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {versions.map((v, i) => (
          <li key={v.id}>
            {/* The accessible name is just "Version N" (Android merges a button's text into one node);
                the date and note stay readable as its description. */}
            <button className="w-full px-4 py-3 text-left" onClick={() => setOpen(v)}
              aria-label={`Version ${v.versionNo}`} aria-describedby={`${i === 0 ? 'template-version-current ' : ''}template-version-${v.versionNo}-details`}>
              <div className="flex justify-between">
                <span className="font-semibold">Version {v.versionNo}</span>
                {i === 0 && <span id="template-version-current" className="text-xs text-green-600">current</span>}
              </div>
              <div id={`template-version-${v.versionNo}-details`} className="text-sm text-gray-500">
                {fmtDate(v.createdAt)}{v.changeNote ? ` · ${v.changeNote}` : ''}
              </div>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `Version ${open.versionNo}: ${open.name}` : ''}>
        {open && (
          <>
            <ul className="mb-4 list-inside list-disc text-sm">{open.exerciseNames.map((n, i) => <li key={i}>{n}</li>)}</ul>
            {open.versionNo !== versions[0]?.versionNo && (
              <button className="w-full rounded-xl bg-accent-600 py-3 font-semibold text-white"
                onClick={async () => { const v = open; setOpen(null); await run((ctx) => restoreTemplateVersion(ctx, id, v.versionNo)); }}>
                Restore
              </button>
            )}
          </>
        )}
      </Sheet>
    </Page>
  );
}
