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

const EXPANDED_KEY = 'lp_sidebar_expanded';

/** Icon-only by default; the expand button opens the full menu. The choice is remembered per browser. */
export function Sidebar() {
  const [expanded, setExpanded] = useState(() => { try { return localStorage.getItem(EXPANDED_KEY) === '1'; } catch { return false; } });
  const toggle = () => setExpanded(v => { const next = !v; try { localStorage.setItem(EXPANDED_KEY, next ? '1' : '0'); } catch { /* per-browser only */ } return next; });
  const { isInvestor, isReviewer, logout } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const { overdueCount } = useTaskAlerts();

  // Reviewers (Level 1/2/3) never get Companies or Portal Users — those
  // expose the CEO's portfolio/financial data and portal-invite management,
  // neither of which is reviewer-facing information.
  const investorNav: NavItem[] = [
    { label: t.nav.dashboard,     path: '/',             icon: LayoutDashboard },
    { label: t.nav.myActivities,  path: '/activities',   icon: Rss },
    ...(isReviewer ? [] : [{ label: t.nav.company,      path: '/portfolio',    icon: PieChart }]),
    { label: t.nav.applications,  path: '/applications', icon: Inbox },
    // Investment lifecycle order: screen → decide → invest → manage.
    ...(isReviewer ? [] : [
      { label: t.nav.dealFlowPipeline,    path: '/deal-flow',            icon: GitPullRequestArrow },
      { label: t.nav.investmentCommittee, path: '/investment-committee', icon: Gavel },
      { label: t.nav.investments,         path: '/investments',          icon: Landmark },
      { label: t.nav.portfolioManagement, path: '/portfolio-management', icon: Briefcase },
      { label: t.nav.applicants,          path: '/applicants',           icon: Users },
    ]),
    { label: t.nav.documents,     path: '/documents',    icon: FileText },
    ...(isReviewer ? [] : [{ label: t.nav.reportsAnalytics, path: '/reports', icon: BarChart3 }]),
    { label: t.nav.tasksCalendar, path: '/tasks',        icon: CalendarCheck, badge: overdueCount ?? 0 },
  ];

  const founderNav: NavItem[] = [
    { label: t.nav.dashboard,     path: '/',                   icon: Home },
    { label: t.nav.myActivities,  path: '/activities',         icon: Rss },
    { label: t.nav.applications,  path: '/applications/track', icon: Inbox },
    { label: t.nav.myCompany,     path: '/company',            icon: Building2 },
    { label: t.nav.financeUpdates, path: '/finance-updates',   icon: TrendingUp },
    { label: t.nav.fundraising,   path: '/fundraising',        icon: HandCoins },
    { label: t.nav.investorRelations, path: '/investor-relations', icon: Handshake },
    { label: t.nav.milestonesNav, path: '/milestones',         icon: Flag },
    { label: t.nav.tasksCalendar, path: '/tasks',              icon: CalendarCheck, badge: overdueCount ?? 0 },
    { label: t.nav.documents,     path: '/documents',          icon: FileText },
  ];

  const navItems = isInvestor ? investorNav : founderNav;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className={cn('h-screen sticky top-0 flex flex-col border-r border-gray-100 bg-white overflow-hidden transition-[width] duration-200 flex-shrink-0',
      expanded ? 'w-64' : 'w-[4.75rem]')}>
      {/* Logo + expand / collapse */}
      <div className={cn('py-5 flex items-center flex-shrink-0', expanded ? 'px-5 gap-2.5' : 'px-0 flex-col gap-3')}>
        <div className="w-9 h-9 bg-black rounded-xl flex items-center justify-center flex-shrink-0">
          <Rocket size={16} className="text-white" />
        </div>
        {expanded && <span className="flex-1 min-w-0 text-lg font-bold tracking-tight text-gray-900 truncate">Zoho VC CRM</span>}
        <button type="button" onClick={toggle} aria-expanded={expanded}
          title={expanded ? t.nav.collapseMenu : t.nav.expandMenu} aria-label={expanded ? t.nav.collapseMenu : t.nav.expandMenu}
          className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-100 transition-colors flex-shrink-0">
          {expanded ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
        </button>
      </div>

      {/* Navigation */}
      <nav className={cn('flex-1 overflow-y-auto overflow-x-hidden flex flex-col gap-1 pb-4', expanded ? 'px-3' : 'px-3 items-center')}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.path === '/'
              ? location.pathname === '/'
              : pathMatches(location.pathname, item.path);
          const badge = item.badge ? (item.badge > 99 ? '99+' : String(item.badge)) : '';

          return (
            <NavLink
              key={item.path}
              to={item.path}
              title={expanded ? undefined : item.label}
              aria-label={item.label}
              className={cn(
                'relative flex items-center rounded-xl text-sm font-medium transition-all',
                expanded ? 'gap-3 px-3 py-2.5' : 'w-11 h-11 justify-center',
                isActive
                  ? 'bg-black text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              )}
            >
              <Icon size={expanded ? 17 : 19} className="flex-shrink-0" />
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
      </nav>

      {/* Logout */}
      <div className={cn('py-4 border-t border-gray-100 flex-shrink-0', expanded ? 'px-4' : 'px-3 flex justify-center')}>
        <button
          onClick={handleLogout}
          title={expanded ? undefined : t.nav.logout}
          aria-label={t.nav.logout}
          className={cn('flex items-center rounded-xl text-sm text-gray-500 hover:bg-red-50 hover:text-red-600 transition-all',
            expanded ? 'w-full gap-2.5 px-3 py-2' : 'w-11 h-11 justify-center')}
        >
          <LogOut size={expanded ? 15 : 18} />
          {expanded && t.nav.logout}
        </button>
      </div>
    </aside>
  );
}
