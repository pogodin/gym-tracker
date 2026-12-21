import { useEffect, useRef } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { DataProvider, useLayout, useRead, useSettings } from './features/data';
import { getActiveWorkout } from './data/repos/workouts';
import { shouldResumeOnOpen } from './features/start';
import { wireBackButton } from './platform/lifecycle';
import { Shell } from './ui/screens/Shell';
import { Journal } from './ui/screens/Journal';
import { Analytics, ExerciseHistory } from './ui/screens/Analytics';
import { Start } from './ui/screens/Start';
import { TemplateDetail, TemplateEdit, TemplateVersions } from './ui/screens/Templates';
import { Workout } from './ui/screens/Workout';
import { WorkoutDetail, WorkoutVersions } from './ui/screens/History';
import { isDark } from './domain/theme';
import { Profile, Trash } from './ui/screens/Profile';
import { AssistantPanel, } from './ui/screens/Assistant';
import { useAssistantStore } from './features/assistant';

/** AC-4: light, dark, or follow the phone; AI-1: accent color from the layout. */
function ThemeSync() {
  const { theme } = useSettings();
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', isDark(theme, media.matches));
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  const { accent } = useLayout().theme;
  useEffect(() => { document.documentElement.dataset.accent = accent; }, [accent]);
  return null;
}

/** Android back: close the assistant first, then go back; exit from the journal. */
function BackButton() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => wireBackButton(() => {
    const assistant = useAssistantStore.getState();
    if (assistant.open) { assistant.setOpen(false); return true; }
    if (location.pathname === '/') return false;
    navigate(-1);
    return true;
  }), [navigate, location.pathname]);
  return null;
}

/** WR-8: opening the app with an unfinished workout goes straight back to it (once per app start). */
function ResumeOnOpen() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data: active, isSuccess } = useRead(['active-workout'], getActiveWorkout);
  const checked = useRef(false);
  useEffect(() => {
    if (!isSuccess || checked.current) return;
    checked.current = true;
    if (shouldResumeOnOpen(pathname, !!active)) navigate('/workout');
  }, [isSuccess, active, pathname, navigate]);
  return null;
}

export default function App() {
  return (
    <DataProvider>
      <ThemeSync />
      <BrowserRouter>
        <BackButton />
        <ResumeOnOpen />
        <div className="h-full bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
          <Routes>
            <Route element={<Shell />}>
              <Route path="/" element={<Journal />} />
              <Route path="/analytics" element={<Analytics />} />
            </Route>
            <Route path="/start" element={<Start />} />
            <Route path="/templates/new" element={<TemplateEdit />} />
            <Route path="/templates/:id" element={<TemplateDetail />} />
            <Route path="/templates/:id/edit" element={<TemplateEdit />} />
            <Route path="/templates/:id/versions" element={<TemplateVersions />} />
            <Route path="/workout" element={<Workout />} />
            <Route path="/history/:id" element={<WorkoutDetail />} />
            <Route path="/history/:id/versions" element={<WorkoutVersions />} />
            <Route path="/exercise/:id" element={<ExerciseHistory />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/profile/trash" element={<Trash />} />
            <Route path="*" element={<Journal />} />
          </Routes>
          <AssistantPanel />
        </div>
      </BrowserRouter>
    </DataProvider>
  );
}
