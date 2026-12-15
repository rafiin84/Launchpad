import { useEffect, useState } from 'react';
import { Building2, Columns3, LayoutDashboard } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { cn } from '../lib/cn';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import FounderDashboard from './FounderDashboard';
import FounderWorkspaceBoard from '../components/dashboard/FounderWorkspaceBoard';

type View = 'board' | 'overview';
const VIEW_KEY = 'lp_founder_home_view';

/**
 * The founder's Home: the workspace board (default) or the overview dashboard,
 * switched from the heading row and remembered per browser. Like the
 * investor's Home, the heading row replaces the desktop top bar.
 */
export default function FounderHome() {
  const { t, language } = useLanguage();
  const { currentUser, founderCompanyName } = useAuth();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();
  const [view, setView] = useState<View>(() => { try { return localStorage.getItem(VIEW_KEY) === 'overview' ? 'overview' : 'board'; } catch { return 'board'; } });
  const pick = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-browser only */ } };

  useEffect(() => {
    setPageTitle(t.nav.dashboard);
    return () => setPageTitle(null);
  }, [t, setPageTitle]);

  const fb = t.founderBoard;
  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? t.dashboard.goodMorning : h < 17 ? t.dashboard.goodAfternoon : t.dashboard.goodEvening;
  })();
  const today = new Date().toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="relative px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {/* Heading row: greeting, company, view switch and the top bar's controls */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-4 px-1">
        <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-white shadow flex-shrink-0 relative bg-indigo-100">
          <span className="absolute inset-0 flex items-center justify-center text-indigo-700 font-bold text-sm">
            {currentUser.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
          </span>
          {currentUser.avatar && (
            <img src={currentUser.avatar} alt={currentUser.name} className="relative w-full h-full object-cover"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
              onLoad={(e) => { const img = e.currentTarget; if (img.naturalWidth < 4 || img.naturalHeight < 4) img.style.display = 'none'; }} />
          )}
        </div>
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-gray-900 truncate">{greeting}, {currentUser.name.split(' ')[0]}</h1>
          <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5 min-w-0">
            {founderCompanyName && <><Building2 size={12} className="flex-shrink-0 text-gray-400" /><span className="font-medium text-gray-600 truncate">{founderCompanyName}</span><span aria-hidden>·</span></>}
            <span className="truncate">{view === 'board' ? fb.greeting : t.founderOverview.subtitle}</span>
            <span aria-hidden className="hidden sm:inline">·</span>
            <span className="hidden sm:inline whitespace-nowrap">{today}</span>
          </p>
        </div>
        <div className="inline-flex items-center rounded-full bg-white ring-1 ring-gray-200 p-1 shadow-sm flex-shrink-0" role="group" aria-label={fb.viewSwitch}>
          {([['board', fb.viewBoard, Columns3], ['overview', fb.viewOverview, LayoutDashboard]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => pick(id)} aria-pressed={view === id}
              className={cn('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                view === id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900')}>
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      {view === 'overview' ? <FounderDashboard /> : <FounderWorkspaceBoard />}
    </div>
  );
}
