// Bottom bar (Journal | + | Analytics) and the global start action (WR-8: resume, not duplicate).
import { NavLink, Outlet } from 'react-router-dom';
import { useLayout } from '../../features/data';
import { useStartAction } from '../../features/start';
import { Slot } from '../layout/Slot';
import { Icon } from '../kit/Icon';
import { tid } from '../kit/tid';
import { buttonClass } from '../kit/blockStyle';
import { AssistantButton } from './Assistant';
import { HeaderIconButton } from '../kit/HeaderIconButton';
import { useNavigate } from 'react-router-dom';
import type { CommonProps } from '../layout/blocks';

const DIAMETER = { s: 'h-10 w-10', m: 'h-14 w-14', l: 'h-16 w-16' } as const;

/** The "+" button. `size="small"` is its default in a header; the layout's size prop still wins. */
export function StartButton({ props, size }: { props: CommonProps; size?: 'small' }) {
  const start = useStartAction();
  const d = DIAMETER[props.size ?? (size === 'small' ? 's' : 'm')];
  return (
    <button {...tid('start-workout')} aria-label="Start workout" onClick={start}
      className={`${buttonClass({ shape: 'round', ...props })} flex ${d} items-center justify-center !p-0 shadow-lg`}>
      <Icon name="plus" className={props.size === 's' || (!props.size && size === 'small') ? 'h-5 w-5' : 'h-7 w-7'} />
    </button>
  );
}

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs ${isActive ? 'text-accent-600' : 'text-gray-500'}`;

export function Shell() {
  const layout = useLayout();
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1"><Outlet /></div>
      <Slot layout={layout} screen="nav" slot="bar" render={{
        'bottom-bar': (_p, key) => (
          <nav key={key} className="relative flex items-end border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-gray-800 dark:bg-gray-950">
            <NavLink to="/" end className={tab} {...tid('nav-journal')}><Icon name="journal" />Journal</NavLink>
            <div className="-mt-6 flex flex-1 justify-center">
              <Slot layout={layout} screen="nav" slot="center" render={{ 'start-button': (p, k) => <StartButton key={k} props={p} /> }} />
            </div>
            <NavLink to="/analytics" className={tab} {...tid('nav-analytics')}><Icon name="chart" />Analytics</NavLink>
            <Slot layout={layout} screen="nav" slot="corner" className="self-center pr-2" render={{
              'assistant-button': (p, k) => <AssistantButton key={k} screen="journal" props={p} />,
              'settings-entry': (p, k) => <HeaderIconButton key={k} id="profile" label="Profile" icon="user" props={p} onClick={() => navigate('/profile')} />,
            }} />
          </nav>
        ),
      }} />
    </div>
  );
}
