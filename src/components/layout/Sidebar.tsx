import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useState, type ElementType } from 'react';
import {
  Home,
  Inbox,
  PieChart,
  FileText,
  Rocket,
  LayoutDashboard,
  LogOut,
  Rss,
  Building2,
  Users,
  Briefcase,
  Landmark,
  BarChart3,
  GitPullRequestArrow,
  Gavel,
  CalendarCheck,
  TrendingUp,
  HandCoins,
  Handshake,
  Flag,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { pathMatches } from '../../lib/pathMatches';
import { avatarTone } from '../../lib/dealBoard';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTaskAlerts } from '../../context/TaskAlertsContext';

interface NavItem {
  label: string;
  path: string;
  icon: ElementType;
  /** Red count bubble (overdue items). */
  badge?: number;
}

interface NavSection { title: string; items: NavItem[] }

const EXPANDED_KEY = 'lp_sidebar_expanded';

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || '?';

/**
 * The desktop menu: a floating card on the page's grey background, grouped into
 * sections, with the signed-in user at the foot. Icon-only by default; the button
 * by the logo expands it to the full menu, remembered per browser.
 */
export function Sidebar() {
  const [expanded, setExpanded] = useState(() => { try { return localStorage.getItem(EXPANDED_KEY) === '1'; } catch { return false; } });
  const toggle = () => setExpanded(v => { const next = !v; try { localStorage.setItem(EXPANDED_KEY, next ? '1' : '0'); } catch { /* per-browser only */ } return next; });
  const { isInvestor, isReviewer, isFounder, currentUser, crmProfileName, logout } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const { overdueCount } = useTaskAlerts();
  const tasksItem: NavItem = { label: t.nav.tasksCalendar, path: '/tasks', icon: CalendarCheck, badge: overdueCount ?? 0 };

  // Reviewers (Level 1/2/3) never get Companies or Portal Users — those
  // expose the CEO's portfolio/financial data and portal-invite management,
  // neither of which is reviewer-facing information.
  const investorNav: NavSection[] = [
    { title: t.nav.secOverview, items: [
      { label: t.nav.dashboard, path: '/', icon: LayoutDashboard },
      { label: t.nav.myActivities, path: '/activities', icon: Rss },
    ] },
    // Investment lifecycle order: screen → decide → invest → manage.
    { title: t.nav.secPipeline, items: [
      { label: t.nav.applications, path: '/applications', icon: Inbox },
      ...(isReviewer ? [] : [
        { label: t.nav.dealFlowPipeline, path: '/deal-flow', icon: GitPullRequestArrow },
        { label: t.nav.investmentCommittee, path: '/investment-committee', icon: Gavel },
      ]),
    ] },
    ...(isReviewer ? [] : [{ title: t.nav.secPortfolio, items: [
      { label: t.nav.company, path: '/portfolio', icon: PieChart },
      { label: t.nav.investments, path: '/investments', icon: Landmark },
      { label: t.nav.portfolioManagement, path: '/portfolio-management', icon: Briefcase },
    ] }]),
    { title: t.nav.secWorkspace, items: [
      ...(isReviewer ? [] : [{ label: t.nav.applicants, path: '/applicants', icon: Users }]),
      { label: t.nav.documents, path: '/documents', icon: FileText },
      ...(isReviewer ? [] : [{ label: t.nav.reportsAnalytics, path: '/reports', icon: BarChart3 }]),
      tasksItem,
    ] },
  ];

  const founderNav: NavSection[] = [
    { title: t.nav.secOverview, items: [
      { label: t.nav.dashboard, path: '/', icon: Home },
      { label: t.nav.myActivities, path: '/activities', icon: Rss },
      { label: t.nav.applications, path: '/applications/track', icon: Inbox },
    ] },
    { title: t.nav.secCompany, items: [
      { label: t.nav.myCompany, path: '/company', icon: Building2 },
      { label: t.nav.financeUpdates, path: '/finance-updates', icon: TrendingUp },
      { label: t.nav.fundraising, path: '/fundraising', icon: HandCoins },
      { label: t.nav.milestonesNav, path: '/milestones', icon: Flag },
    ] },
    { title: t.nav.secInvestors, items: [
      { label: t.nav.investorRelations, path: '/investor-relations', icon: Handshake },
      tasksItem,
      { label: t.nav.documents, path: '/documents', icon: FileText },
    ] },
  ];

  const sections = (isInvestor ? investorNav : founderNav).filter(s => s.items.length > 0);
  const roleLabel = isFounder ? t.login.founder : (crmProfileName || t.login.investor);
  const name = currentUser?.name || '';

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className={cn('h-screen sticky top-0 flex-shrink-0 p-3 pr-0 transition-[width] duration-200', expanded ? 'w-[17.5rem]' : 'w-[5.75rem]')}>
      <div className="h-full flex flex-col bg-white rounded-[28px] ring-1 ring-gray-100 shadow-[0_10px_30px_-18px_rgba(16,24,40,0.28)] overflow-hidden">
        {/* Brand + expand / collapse */}
        <div className={cn('flex items-center flex-shrink-0', expanded ? 'px-4 pt-4 pb-3 gap-3' : 'flex-col px-0 pt-4 pb-2 gap-2.5')}>
          <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-gray-900 to-gray-700 flex items-center justify-center flex-shrink-0 shadow-[0_8px_18px_-8px_rgba(15,23,42,0.7)]">
            <Rocket size={17} className="text-teal-300" />
          </div>
          {expanded && (
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-bold tracking-tight text-gray-900 truncate">Zoho VC CRM</p>
              <p className="text-[11px] text-gray-500 truncate">{isFounder ? t.nav.founderWorkspace : t.nav.investorWorkspace}</p>
            </div>
          )}
          <button type="button" onClick={toggle} aria-expanded={expanded}
            title={expanded ? t.nav.collapseMenu : t.nav.expandMenu} aria-label={expanded ? t.nav.collapseMenu : t.nav.expandMenu}
            className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-100 transition-colors flex-shrink-0">
            {expanded ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
        </div>

        {/* Navigation */}
        <nav className={cn('no-scrollbar flex-1 overflow-y-auto overflow-x-hidden pb-3', expanded ? 'px-3' : 'px-0')}>
          {sections.map((section, si) => (
            <div key={section.title} className={cn(si > 0 && (expanded ? 'mt-4' : 'mt-2 pt-2 border-t border-gray-100 mx-4'))}>
              {expanded && (
                <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-400">{section.title}</p>
              )}
              <div className={cn('flex flex-col gap-0.5', !expanded && 'items-center')}>
                {section.items.map(item => {
                  const Icon = item.icon;
                  const isActive = item.path === '/' ? location.pathname === '/' : pathMatches(location.pathname, item.path);
                  const badge = item.badge ? (item.badge > 99 ? '99+' : String(item.badge)) : '';
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      title={expanded ? undefined : item.label}
                      aria-label={item.label}
                      className={cn(
                        'group relative flex items-center rounded-2xl text-sm transition-all',
                        expanded ? 'gap-3 pl-2 pr-3 h-10' : 'w-11 h-11 justify-center',
                        isActive
                          ? 'bg-gray-900 text-white font-semibold shadow-[0_8px_18px_-10px_rgba(15,23,42,0.8)]'
                          : 'text-gray-600 font-medium hover:bg-gray-50 hover:text-gray-900',
                      )}
                    >
                      <span className={cn('flex items-center justify-center flex-shrink-0 rounded-xl transition-colors',
                        expanded ? 'w-7 h-7' : 'w-7 h-7',
                        isActive ? 'text-teal-300' : 'text-gray-400 group-hover:text-gray-700')}>
                        <Icon size={expanded ? 17 : 19} />
                      </span>
                      {expanded && <span className="flex-1 min-w-0 truncate">{item.label}</span>}
                      {badge && (
                        <span className={cn('rounded-full bg-red-500 text-white font-bold flex items-center justify-center',
                            expanded ? 'min-w-[1.25rem] h-5 px-1.5 text-[10px]' : 'absolute -top-0.5 -right-0.5 min-w-[1.05rem] h-[1.05rem] px-1 text-[9px] ring-2 ring-white')}
                          title={t.tasks.overdueBadge.replace('{n}', String(item.badge))}>
                          {badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Signed-in user + log out */}
        <div className={cn('flex-shrink-0 p-3 border-t border-gray-100', !expanded && 'flex flex-col items-center gap-2')}>
          {expanded ? (
            <div className="flex items-center gap-2.5 rounded-2xl bg-gray-50 ring-1 ring-gray-100 p-2">
              {currentUser?.avatar
                ? <img src={currentUser.avatar} alt="" className="w-9 h-9 rounded-xl object-cover flex-shrink-0" />
                : <span className={cn('w-9 h-9 rounded-xl text-xs font-bold flex items-center justify-center flex-shrink-0', avatarTone(name || '?'))}>{initialsOf(name)}</span>}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">{name}</p>
                <p className="text-[11px] text-gray-500 truncate">{roleLabel}</p>
              </div>
              <button type="button" onClick={handleLogout} title={t.nav.logout} aria-label={t.nav.logout}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors flex-shrink-0">
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <>
              {currentUser?.avatar
                ? <img src={currentUser.avatar} alt="" title={name} className="w-9 h-9 rounded-xl object-cover" />
                : <span title={name} className={cn('w-9 h-9 rounded-xl text-xs font-bold flex items-center justify-center', avatarTone(name || '?'))}>{initialsOf(name)}</span>}
              <button type="button" onClick={handleLogout} title={t.nav.logout} aria-label={t.nav.logout}
                className="w-11 h-9 rounded-xl flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                <LogOut size={16} />
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
