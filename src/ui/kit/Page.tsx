import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';

/** Screen frame: sticky header with optional back button and actions, scrollable body. */
export function Page({ title, back, actions, header, children, footer }: {
  title: ReactNode; back?: boolean | string; actions?: ReactNode; children: ReactNode; footer?: ReactNode;
  /** Replaces title + actions with a layout-driven header row (see Slot direction="row"). */
  header?: (title: ReactNode) => ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <header className="safe-area-header sticky top-0 z-10 border-b border-gray-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-950/95">
        <div className="flex h-14 items-center gap-2 px-3">
          {back && (
            <button aria-label="Back" className="-ml-1 rounded-full p-2 active:bg-gray-100 dark:active:bg-gray-800"
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}>
              <Icon name="back" />
            </button>
          )}
          {header ? header(<h1 className="truncate text-lg font-semibold">{title}</h1>) : (
            <>
              <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
              {actions}
            </>
          )}
        </div>
      </header>
      <main className="flex-1 overflow-y-auto">{children}</main>
      {footer}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-6 py-12 text-center text-gray-500">{children}</p>;
}
