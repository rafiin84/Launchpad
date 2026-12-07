import { NavLink, Link, useLocation } from 'react-router-dom';
import { type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { NotificationBell } from '../ui/NotificationBell';
import { LanguageSelector } from '../ui/LanguageSelector';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { TranslationKeys } from '../../i18n/en';
import { cn } from '../../lib/cn';

interface Props {
  title?: ReactNode;
  subtitle?: ReactNode;
}

/**
 * Routes whose "back" control lives in this header instead of in the page
 * body, keyed by first path segment.
 *
 * `except` names sibling routes that are pages in their own right rather than
 * a detail of the list — /applications/apply is a form a founder fills in, not
 * an application being viewed — so those keep the plain header.
 */
const BACK_IN_HEADER: Record<string, { to: string; label: (t: TranslationKeys) => string; except?: string[] }> = {
  applications:  { to: '/applications',  label: t => t.backLinks.applications, except: ['track', 'review', 'apply'] },
  applicants:    { to: '/applicants',    label: t => t.backLinks.applicants },
  founders:      { to: '/founders',      label: t => t.backLinks.founders },
  portfolio:     { to: '/portfolio',     label: t => t.backLinks.portfolio },
  companies:     { to: '/companies',     label: t => t.backLinks.companies },
  activities:    { to: '/activities',    label: t => t.backLinks.activities },
  conversations: { to: '/conversations', label: t => t.backLinks.conversations },
  discussions:   { to: '/discussions',   label: t => t.backLinks.discussions },
  documents:     { to: '/documents',     label: t => t.backLinks.documents },
  'deal-flow':   { to: '/deal-flow',     label: t => t.backLinks.dealFlow },
  'investment-committee': { to: '/investment-committee', label: t => t.backLinks.committee },
  profile:       { to: '/profile',       label: t => t.backLinks.profile },
};

/** Language, notifications and the profile link — the top bar's right side, also placed inside pages' header cards. */
export function HeaderActions({ className }: { className?: string }) {
  const { currentUser, role } = useAuth();
  const { t } = useLanguage();
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <LanguageSelector variant="icon" />
      <NotificationBell />
      <NavLink
        to="/profile"
        className="flex items-center gap-2.5 ml-1 px-2.5 py-1.5 rounded-xl hover:bg-gray-50 transition-colors"
      >
        <Avatar src={currentUser.avatar} name={currentUser.name} size="sm" />
        <div className="hidden lg:block min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate leading-tight">{currentUser.name}</p>
          <p className="text-[11px] text-gray-400 capitalize leading-tight">{role === 'investor' ? t.login.investor : t.login.founder}</p>
        </div>
      </NavLink>
    </div>
  );
}

export function DesktopHeader({ title, subtitle }: Props) {
  const { t } = useLanguage();
  const { pathname } = useLocation();

  // Derived from the route rather than set by the page: a page that pushes into
  // shared header state has to remember to clear it, and forgetting leaves a
  // stale back link pointing somewhere the user is no longer coming from.
  const segments = pathname.split('/').filter(Boolean);
  const cfg = segments.length === 2 ? BACK_IN_HEADER[segments[0]] : undefined;
  const back = cfg && !(cfg.except ?? []).includes(segments[1])
    ? { to: cfg.to, label: cfg.label(t) }
    : null;

  return (
    <header className="sticky top-0 z-20 bg-gray-50/80 backdrop-blur-sm border-b border-gray-100">
      <div className="flex items-center justify-between gap-4 px-6 py-2.5">
        {back || title ? (
          <div className="min-w-0 flex items-center gap-3">
            {back && (
              <Link
                to={back.to}
                className="group inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-indigo-600 transition-colors flex-shrink-0"
              >
                <ArrowLeft size={15} className="transition-transform group-hover:-translate-x-0.5" />
                {back.label}
              </Link>
            )}
            {title && (
              <div className={cn('min-w-0', back && 'border-l border-gray-200 pl-3')}>
                <h1 className="text-lg font-bold text-gray-900 truncate">{title}</h1>
                {subtitle && <p className="text-xs text-gray-400 truncate">{subtitle}</p>}
              </div>
            )}
          </div>
        ) : <div />}
        <HeaderActions />
      </div>
    </header>
  );
}
