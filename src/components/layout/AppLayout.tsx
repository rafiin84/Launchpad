import { useState, type CSSProperties } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { MobileHeader } from './MobileHeader';
import { DesktopHeader } from './DesktopHeader';
import { PageTitleProvider, usePageTitle } from '../../context/PageTitleContext';
import { TaskAlertsProvider } from '../../context/TaskAlertsContext';
import { cn } from '../../lib/cn';
import { PAGE_WASH } from '../ui/tones';

const EXPANDED_KEY = 'lp_sidebar_expanded';

/**
 * Desktop: the menu floats over the left edge of the page instead of taking a
 * column of its own, so a page's background (e.g. the colour wash at the top of
 * Home) runs behind it. `--sidebar-w` is the space it covers — the page is
 * padded by it, and a page background can reach under the menu with
 * `left-[calc(-1*var(--sidebar-w,0px))]`.
 */
function DesktopLayout() {
  const { title, subtitle, headerInPage } = usePageTitle();
  const [expanded, setExpanded] = useState(() => { try { return localStorage.getItem(EXPANDED_KEY) === '1'; } catch { return false; } });
  const toggle = () => setExpanded(v => { const next = !v; try { localStorage.setItem(EXPANDED_KEY, next ? '1' : '0'); } catch { /* per-browser only */ } return next; });
  return (
    <div className="hidden md:block relative isolate h-screen overflow-hidden bg-gray-50"
      style={{ '--sidebar-w': expanded ? '17.5rem' : '5.75rem' } as CSSProperties}>
      {/* The dashboard's colour wash, behind every page and the menu */}
      <div aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 h-[28rem] -z-10', PAGE_WASH)} />
      <div className="absolute left-0 top-0 bottom-0 z-30 w-[var(--sidebar-w)] transition-[width] duration-200">
        <Sidebar expanded={expanded} onToggle={toggle} />
      </div>
      <div className="h-full flex flex-col min-h-0 min-w-0">
        {!headerInPage && <div className="pl-[var(--sidebar-w)] transition-[padding] duration-200"><DesktopHeader title={title} subtitle={subtitle} /></div>}
        <main className="flex-1 overflow-y-auto overflow-x-hidden pl-[var(--sidebar-w)] transition-[padding] duration-200">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function AppLayout() {
  return (
    <PageTitleProvider>
      <TaskAlertsProvider>
      <div className="min-h-screen bg-gray-50">
        <DesktopLayout />
        <div className="md:hidden relative isolate min-h-screen flex flex-col bg-white">
          <div aria-hidden className={cn('pointer-events-none absolute inset-x-0 top-0 h-80 -z-10', PAGE_WASH)} />
          <MobileHeader />
          <main className="flex-1 overflow-y-auto pb-20">
            <Outlet />
          </main>
          <BottomNav />
        </div>
      </div>
      </TaskAlertsProvider>
    </PageTitleProvider>
  );
}
