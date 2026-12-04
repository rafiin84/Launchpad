import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { ElementType } from 'react';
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

export function Sidebar() {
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
    <aside className="w-64 h-screen sticky top-0 flex flex-col border-r border-gray-100 bg-white overflow-hidden">
      {/* Logo */}
      <div className="px-6 py-5 flex items-center gap-2.5 flex-shrink-0">
        <div className="w-8 h-8 bg-black rounded-xl flex items-center justify-center">
          <Rocket size={15} className="text-white" />
        </div>
        <span className="text-lg font-bold tracking-tight text-gray-900">Zoho VC CRM</span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto flex flex-col gap-0.5 px-3 pb-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.path === '/'
              ? location.pathname === '/'
              : pathMatches(location.pathname, item.path);

          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                isActive
                  ? 'bg-black text-white'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              )}
            >
              <Icon size={17} className="flex-shrink-0" />
              <span className="flex-1 min-w-0 truncate">{item.label}</span>
              {!!item.badge && (
                <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center"
                  title={t.tasks.overdueBadge.replace('{n}', String(item.badge))}>
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Logout */}
      <div className="px-4 py-4 border-t border-gray-100 flex-shrink-0">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-gray-500 hover:bg-red-50 hover:text-red-600 transition-all"
        >
          <LogOut size={15} />
          {t.nav.logout}
        </button>
      </div>
    </aside>
  );
}
