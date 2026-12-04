import { useEffect, useState } from 'react';
import { Columns3, LayoutDashboard } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { cn } from '../lib/cn';
import FounderDashboard from './FounderDashboard';
import FounderWorkspaceBoard from '../components/dashboard/FounderWorkspaceBoard';

type View = 'board' | 'overview';
const VIEW_KEY = 'lp_founder_home_view';

/**
 * The founder's Home: the workspace board (default) or the original overview
 * dashboard, switched from the header and remembered per browser.
 */
export default function FounderHome() {
  const { t } = useLanguage();
  const { currentUser, founderCompanyName } = useAuth();
  const { setPageTitle } = usePageTitle();
  const [view, setView] = useState<View>(() => { try { return localStorage.getItem(VIEW_KEY) === 'overview' ? 'overview' : 'board'; } catch { return 'board'; } });
  const pick = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-browser only */ } };

  useEffect(() => {
    if (view !== 'board') return;
    setPageTitle(t.nav.dashboard);
    return () => setPageTitle(null);
  }, [view, t, setPageTitle]);

  const fb = t.founderBoard;
  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? t.dashboard.goodMorning : h < 17 ? t.dashboard.goodAfternoon : t.dashboard.goodEvening;
  })();

  const switcher = (
    <div className="inline-flex items-center rounded-full bg-white ring-1 ring-gray-200 p-1 shadow-sm flex-shrink-0" role="group" aria-label={fb.viewSwitch}>
      {([['board', fb.viewBoard, Columns3], ['overview', fb.viewOverview, LayoutDashboard]] as const).map(([id, label, Icon]) => (
        <button key={id} type="button" onClick={() => pick(id)} aria-pressed={view === id}
          className={cn('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
            view === id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900')}>
          <Icon size={13} /> {label}
        </button>
      ))}
    </div>
  );

  if (view === 'overview') {
    return (
      <>
        <div className="px-4 sm:px-6 lg:px-8 pt-3 flex justify-end">{switcher}</div>
        <FounderDashboard />
      </>
    );
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-2 pb-6 sm:pt-3 sm:pb-8">
      <div className="flex flex-wrap items-center gap-4 mb-6">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">{greeting}, {currentUser.name.split(' ')[0]}</h1>
          <p className="text-sm text-gray-500 mt-1 truncate">{founderCompanyName ? `${founderCompanyName} · ` : ''}{fb.greeting}</p>
        </div>
        {switcher}
      </div>
      <FounderWorkspaceBoard />
    </div>
  );
}
