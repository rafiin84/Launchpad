import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Inbox, Search, XCircle, ArrowUpRight, ChevronDown, RefreshCw, MapPin,
  BarChart3, CheckCircle2, Layers, Check, Lock, X as XIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  getApplications,
  getPipelineState,
  canViewApplication,
  REVIEW_LEVELS,
  type InvestmentApplication,
  type ApplicationStatus,
} from '../services/investmentApplications';
import { cn } from '../lib/cn';
import { usePageTitle } from '../context/PageTitleContext';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import { avatarTone } from '../lib/dealBoard';
import { initials } from '../components/dealflow/dealHelpers';

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

function createRelativeTime(t: { activities: { justNow: string; minutesAgo: string; hoursAgo: string; yesterday: string; daysAgo: string } }, language: string) {
  return function relativeTime(iso: string): string {
    const now = Date.now();
    const then = new Date(iso).getTime();
    const diff = now - then;
    const seconds = Math.floor(diff / 1000);
    if (seconds < 60) return t.activities.justNow;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return t.activities.minutesAgo.replace('{n}', String(minutes));
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return t.activities.hoursAgo.replace('{n}', String(hours));
    const days = Math.floor(hours / 24);
    if (days === 1) return t.activities.yesterday;
    if (days < 7) return t.activities.daysAgo.replace('{n}', String(days));
    return new Date(iso).toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', day: 'numeric' });
  };
}

// ─── Status & stage styling ───────────────────────────────────────────────────

const STATUS_CONFIG: Record<ApplicationStatus, { label: string; color: string; bg: string }> = {
  draft:                { label: 'Draft',              color: 'text-gray-600',    bg: 'bg-gray-100' },
  submitted:            { label: 'Submitted',          color: 'text-blue-600',    bg: 'bg-blue-50' },
  under_review:         { label: 'Under Review',       color: 'text-indigo-600',  bg: 'bg-indigo-50' },
  interested:           { label: 'Interested',         color: 'text-emerald-600', bg: 'bg-emerald-50' },
  more_info_requested:  { label: 'More Info',          color: 'text-amber-600',   bg: 'bg-amber-50' },
  documents_requested:  { label: 'Docs Requested',     color: 'text-yellow-600',  bg: 'bg-yellow-50' },
  shortlisted:          { label: 'Shortlisted',        color: 'text-purple-600',  bg: 'bg-purple-50' },
  meeting_scheduled:    { label: 'Meeting',            color: 'text-violet-600',  bg: 'bg-violet-50' },
  due_diligence:        { label: 'Due Diligence',      color: 'text-orange-600',  bg: 'bg-orange-50' },
  on_hold:              { label: 'On Hold',            color: 'text-slate-600',   bg: 'bg-slate-100' },
  level1_screening:     { label: 'L1 Screening',       color: 'text-sky-600',     bg: 'bg-sky-50' },
  level1_cleared:       { label: 'L1 Cleared',         color: 'text-sky-700',     bg: 'bg-sky-100' },
  level2_cleared:       { label: 'L2 Cleared',         color: 'text-indigo-700',  bg: 'bg-indigo-100' },
  level3_cleared:       { label: 'L3 Cleared',         color: 'text-violet-700',  bg: 'bg-violet-100' },
  not_shortlisted:      { label: 'Not Shortlisted',    color: 'text-red-600',     bg: 'bg-red-50' },
  approved:             { label: 'Approved',           color: 'text-green-600',   bg: 'bg-green-50' },
  invested:             { label: 'Invested',           color: 'text-green-700',   bg: 'bg-green-100' },
  rejected:             { label: 'Rejected',           color: 'text-red-600',     bg: 'bg-red-50' },
};

const STAGE_COLORS: Record<string, { color: string; bg: string }> = {
  Idea:        { color: 'text-gray-600',    bg: 'bg-gray-100' },
  'Pre-Seed':  { color: 'text-sky-600',     bg: 'bg-sky-50' },
  Seed:        { color: 'text-blue-600',    bg: 'bg-blue-50' },
  'Series A':  { color: 'text-indigo-600',  bg: 'bg-indigo-50' },
  'Series B':  { color: 'text-violet-600',  bg: 'bg-violet-50' },
  'Series C':  { color: 'text-purple-600',  bg: 'bg-purple-50' },
  Growth:      { color: 'text-emerald-600', bg: 'bg-emerald-50' },
};

function StatusBadge({ status }: { status: ApplicationStatus }) {
  const { t } = useLanguage();
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.submitted;
  const statusLabels: Record<string, string> = {
    draft: t.applicationTracker.statusDraft,
    submitted: t.applicationTracker.statusSubmitted,
    under_review: t.applicationTracker.statusUnderReview,
    interested: t.applicationTracker.statusInterested,
    more_info_requested: t.applicationTracker.statusMoreInfo,
    documents_requested: t.applicationTracker.statusDocsRequested,
    shortlisted: t.applicationTracker.statusShortlisted,
    meeting_scheduled: t.applicationTracker.statusMeeting,
    due_diligence: t.applicationTracker.statusDueDiligence,
    on_hold: t.applicationTracker.statusOnHold,
    level1_screening: t.applicationTracker.statusLevel1Screening,
    level1_cleared: t.applicationTracker.statusLevel1Cleared,
    level2_cleared: t.applicationTracker.statusLevel2Cleared,
    level3_cleared: t.applicationTracker.statusLevel3Cleared,
    not_shortlisted: t.applicationTracker.statusNotShortlisted,
    approved: t.applicationTracker.statusApproved,
    invested: t.applicationTracker.statusInvested,
    rejected: t.applicationTracker.statusRejected,
  };
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full', cfg.color, cfg.bg)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', statusAccent(status).dot)} />
      {statusLabels[status] || cfg.label}
    </span>
  );
}

/** The colour family of a status: dot in badges, stripe on the row. */
function statusAccent(status: ApplicationStatus): { dot: string; stripe: string } {
  if (status === 'approved' || status === 'invested' || status === 'interested') return { dot: 'bg-emerald-500', stripe: 'bg-emerald-400' };
  if (status === 'rejected' || status === 'not_shortlisted') return { dot: 'bg-rose-500', stripe: 'bg-rose-400' };
  if (status === 'level3_cleared') return { dot: 'bg-violet-500', stripe: 'bg-violet-400' };
  if (status === 'level2_cleared') return { dot: 'bg-indigo-500', stripe: 'bg-indigo-400' };
  if (status === 'level1_cleared' || status === 'level1_screening') return { dot: 'bg-sky-500', stripe: 'bg-sky-400' };
  if (status === 'more_info_requested' || status === 'documents_requested' || status === 'due_diligence') return { dot: 'bg-amber-500', stripe: 'bg-amber-400' };
  if (status === 'on_hold' || status === 'draft') return { dot: 'bg-gray-400', stripe: 'bg-gray-300' };
  return { dot: 'bg-blue-500', stripe: 'bg-blue-400' };
}

function StageBadge({ stage }: { stage: string }) {
  const cfg = STAGE_COLORS[stage] ?? { color: 'text-gray-600', bg: 'bg-gray-100' };
  return (
    <span className={cn('inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full', cfg.color, cfg.bg)}>
      {stage || 'Unknown'}
    </span>
  );
}

// ─── Filter tabs ──────────────────────────────────────────────────────────────

type FilterTab = 'all' | ApplicationStatus;

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all',              label: 'All' },
  { id: 'submitted',        label: 'Awaiting L1' },
  { id: 'level1_cleared',   label: 'L1 Cleared' },
  { id: 'level2_cleared',   label: 'L2 Cleared' },
  { id: 'level3_cleared',   label: 'Ready for Decision' },
  { id: 'not_shortlisted',  label: 'Not Shortlisted' },
  { id: 'approved',         label: 'Approved' },
  { id: 'rejected',         label: 'Rejected' },
];

// ─── Level progress indicator (list view) ─────────────────────────────────────

function LevelProgress({ app }: { app: InvestmentApplication }) {
  const { t } = useLanguage();
  const state = getPipelineState(app);
  const { clearedCount, droppedAtLevel, currentLevel } = state;

  return (
    <div className="flex items-center gap-1" title={
      droppedAtLevel !== null
        ? t.reviewPipeline.droppedBanner.replace('{n}', String(droppedAtLevel))
        : currentLevel !== null
        ? t.reviewPipeline.reviewLevel.replace('{n}', String(currentLevel))
        : t.reviewPipeline.finalStage
    }>
      {REVIEW_LEVELS.map(level => {
        const cleared = clearedCount >= level;
        const dropped = droppedAtLevel === level;
        const isCurrent = currentLevel === level;
        return (
          <span
            key={level}
            className={cn(
              'w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-bold ring-1',
              dropped   ? 'bg-red-50 text-red-600 ring-red-200'
                : cleared ? 'bg-emerald-50 text-emerald-600 ring-emerald-200'
                : isCurrent ? 'bg-amber-50 text-amber-700 ring-amber-300'
                : 'bg-gray-50 text-gray-300 ring-gray-200',
            )}
          >
            {dropped ? <XIcon size={9} /> : cleared ? <Check size={9} /> : isCurrent ? level : <Lock size={8} />}
          </span>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function InvestorApplications() {
  const { isInvestor, viewerRole, reviewerLevel, isReviewer } = useAuth();
  const { t, language } = useLanguage();
  const { setPageTitle } = usePageTitle();
  const relativeTime = createRelativeTime(t, language);
  const navigate = useNavigate();
  const [applications, setApplications] = useState<InvestmentApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [industryF, setIndustryF] = useState('');
  const [stageF, setStageF] = useState('');
  useHeaderInPage();

  const filterLabels: Record<string, string> = {
    all: t.investorApplications.all,
    submitted: t.investorApplications.submitted,
    under_review: t.investorApplications.underReview,
    shortlisted: t.investorApplications.shortlisted,
    meeting_scheduled: t.investorApplications.meeting,
    on_hold: t.investorApplications.onHold,
    approved: t.investorApplications.approved,
    rejected: t.investorApplications.rejected,
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Stage-scoped: the service asks CRM only for the statuses this viewer
      // may see. The extra filter is a safety net, not the mechanism.
      const all = await getApplications(isInvestor, undefined, viewerRole);
      setApplications(all.filter(a => a.status !== 'draft' && canViewApplication(a, viewerRole)));
    } catch { /* ignore */ }
    setLoading(false);
  }, [isInvestor, viewerRole]);

  useEffect(() => { setPageTitle(t.nav.applications, t.applications.title); return () => setPageTitle(null); }, [t]);
  useEffect(() => { load(); }, [load]);

  // ── Filtering ─────────────────────────────────────────────────────────────

  const filtered = applications.filter(app => {
    // Status filter
    // "Approved" includes invested, matching the Approved count above.
    if (activeTab === 'approved' ? !(app.status === 'approved' || app.status === 'invested') : activeTab !== 'all' && app.status !== activeTab) return false;
    if (industryF && (app.companyIndustry || '').trim() !== industryF) return false;
    if (stageF && (app.companyStage || '').trim() !== stageF) return false;
    // Search filter
    if (query) {
      const q = query.toLowerCase();
      return (
        app.companyName.toLowerCase().includes(q) ||
        app.companyIndustry.toLowerCase().includes(q) ||
        app.founderName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // ── Stats ─────────────────────────────────────────────────────────────────

  const stats = [
    { label: t.investorApplications.total,       value: applications.length,                                                                                             icon: BarChart3,    color: 'text-blue-600',    surface: 'from-blue-100/80 ring-blue-100',       bar: 'bg-blue-400' },
    { label: t.reviewPipeline.title,             value: applications.filter(a => ['submitted','under_review','level1_screening','level1_cleared','level2_cleared','level3_cleared'].includes(a.status)).length, icon: Layers,       color: 'text-violet-600',  surface: 'from-violet-100/80 ring-violet-100',   bar: 'bg-violet-400' },
    { label: t.investorApplications.approved,    value: applications.filter(a => a.status === 'approved' || a.status === 'invested').length,                              icon: CheckCircle2, color: 'text-emerald-600', surface: 'from-emerald-100/80 ring-emerald-100', bar: 'bg-emerald-400' },
    { label: t.investorApplications.rejected,    value: applications.filter(a => a.status === 'rejected').length,                                                        icon: XCircle,      color: 'text-rose-600',    surface: 'from-rose-100/80 ring-rose-100',       bar: 'bg-rose-400' },
  ];

  // Queue identity: each reviewer level gets its own framing, and the tabs
  // only offer statuses that can actually appear in that queue.
  const queueTitle = reviewerLevel === 1 ? t.reviewerQueue.l1Title
    : reviewerLevel === 2 ? t.reviewerQueue.l2Title
    : reviewerLevel === 3 ? t.reviewerQueue.l3Title
    : t.reviewerQueue.investorTitle;
  const queueDesc = reviewerLevel === 1 ? t.reviewerQueue.l1Desc
    : reviewerLevel === 2 ? t.reviewerQueue.l2Desc
    : reviewerLevel === 3 ? t.reviewerQueue.l3Desc
    : t.reviewerQueue.investorDesc;
  const emptyDesc = reviewerLevel === 1 ? t.reviewerQueue.emptyL1Desc
    : isReviewer ? t.reviewerQueue.emptyQueueDesc
    : t.reviewerQueue.emptyInvestorDesc;

  // Reviewers have a single-stage queue, so status tabs are meaningless for
  // them; only the investor sees more than one status.
  const visibleTabs = isReviewer
    ? []
    : FILTER_TABS.filter(tab => ['all', 'level3_cleared', 'approved', 'rejected'].includes(tab.id));

  const ia = t.investorApplications;
  const used = (pick: (a: InvestmentApplication) => string) =>
    [...new Set(applications.map(pick).map(v => (v || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const select = (label: string, value: string, set: (v: string) => void, opts: string[]) => (
    <label className="relative flex-1 min-w-[9.5rem]">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={e => set(e.target.value)}
        className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
          value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
        <option value="">{label}</option>
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
    </label>
  );
  const active = !!(query || industryF || stageF || activeTab !== 'all');
  const th = 'text-left text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-3 whitespace-nowrap';

  return (
    <div className="relative px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {/* Soft colour wash behind the top of the page (reaches under the menu) */}
      <div aria-hidden className="pointer-events-none absolute right-0 left-[calc(-1*var(--sidebar-w,0px))] top-0 h-96 bg-[radial-gradient(60%_80%_at_15%_0%,rgba(186,230,253,0.45),transparent_70%),radial-gradient(50%_70%_at_85%_10%,rgba(221,214,254,0.5),transparent_70%)]" />
      {/* Header card — whose queue this is, filters and the headline counts */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
          <div className="mr-auto min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-gray-900">{queueTitle}</h1>
            <p className="text-xs text-gray-500 mt-0.5">{queueDesc}</p>
            {isReviewer && (
              <p className="text-[11px] text-gray-400 mt-1.5 inline-flex items-center gap-1">
                <Lock size={10} /> {t.reviewerQueue.stageScoped}
              </p>
            )}
          </div>
          <div className="hidden md:flex items-center gap-2 pl-1">
            <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
            <HeaderActions />
          </div>
        </div>
      <section className={cn(CARD, 'relative px-5 py-4 sm:px-6 mb-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-[1.3] min-w-[12rem]">
            <span className="sr-only">{ia.iaKeywords}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={ia.searchPlaceholder}
              className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          {select(ia.iaIndustry, industryF, setIndustryF, used(a => a.companyIndustry))}
          {select(ia.iaStage, stageF, setStageF, used(a => a.companyStage))}
          <button type="button" onClick={load} disabled={loading} title={ia.iaRefresh} aria-label={ia.iaRefresh}
            className="w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {visibleTabs.length > 0 && (
          <div className="mt-3 inline-flex flex-wrap items-center gap-1 rounded-full bg-gray-100 p-1" role="group" aria-label={ia.iaStatus}>
            {visibleTabs.map(tab => (
              <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} aria-pressed={activeTab === tab.id}
                className={cn('px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors',
                  activeTab === tab.id ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-900')}>
                {tab.id === 'level3_cleared' ? ia.iaReady : filterLabels[tab.id] || tab.label}
              </button>
            ))}
          </div>
        )}
        {active && (
          <button type="button" onClick={() => { setQuery(''); setIndustryF(''); setStageF(''); setActiveTab('all'); }}
            className="mt-3 ml-1 text-xs font-medium text-indigo-600 hover:underline">{ia.iaClear}</button>
        )}

        <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-2">
          {(isReviewer ? stats.slice(0, 1) : stats).map(stat => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className={cn('flex-[1_1_10rem] rounded-2xl bg-gradient-to-br to-white ring-1 px-3.5 py-2.5 min-w-0', stat.surface)}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-white shadow-sm flex items-center justify-center flex-shrink-0"><Icon size={15} className={stat.color} /></span>
                  <p className="text-xl font-bold tabular-nums tracking-tight text-gray-900">
                    {loading ? <span className="inline-block h-5 w-10 bg-white/80 rounded animate-pulse align-middle" /> : stat.value}
                  </p>
                  <p className="text-xs text-gray-600 truncate">{stat.label}</p>
                </div>
                <div className="mt-2 h-1 rounded-full bg-white/80 overflow-hidden" aria-hidden>
                  <div className={cn('h-full rounded-full transition-[width] duration-500', stat.bar)}
                    style={{ width: `${loading || applications.length === 0 ? 0 : Math.round((stat.value / applications.length) * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* The queue */}
      <section className={cn(CARD, 'relative overflow-hidden')}>
        <header className="px-5 sm:px-7 py-4 border-b border-gray-100 flex items-center gap-3">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-100 to-violet-100 flex items-center justify-center"><Inbox size={15} className="text-violet-600" /></span>
          <h2 className="text-sm font-bold text-gray-900">{ia.iaApplications}</h2>
          <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{filtered.length}</span>
          <span className="ml-auto text-xs text-gray-400 hidden sm:inline">{t.reviewerQueue.queueCount.replace('{n}', String(filtered.length))}</span>
        </header>

        {loading ? (
          <div className="divide-y divide-gray-100">
            {[1, 2, 3].map(i => (
              <div key={i} className="px-5 sm:px-7 py-4 flex gap-4 animate-pulse">
                <div className="w-9 h-9 bg-gray-100 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-100 rounded w-1/3" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-14 px-6">
            <Inbox size={28} className="text-gray-200 mx-auto mb-3" />
            {applications.length > 0 && active ? (
              <p className="text-sm text-gray-500">{ia.iaNoMatches}</p>
            ) : (
              <>
                <p className="text-sm font-medium text-gray-500 mb-1">{t.reviewerQueue.emptyQueue}</p>
                <p className="text-xs text-gray-400 max-w-sm mx-auto">{emptyDesc}</p>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-sky-50 via-violet-50/70 to-rose-50/50">
                  <th className={cn(th, 'pl-5 sm:pl-7')}>{ia.colCompany}</th>
                  <th className={th}>{ia.colIndustryStage}</th>
                  <th className={th}>{ia.colFounder}</th>
                  <th className={th}>{ia.colStatus}</th>
                  <th className={th}>{ia.colReview}</th>
                  <th className={cn(th, 'text-right')}>{ia.colAsk}</th>
                  <th className={cn(th, 'pr-5 sm:pr-7')}>{ia.colSubmitted}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(app => (
                  <tr key={app.id} onClick={() => navigate(`/applications/${app.id}`)}
                    className="group border-t border-gray-100 hover:bg-violet-50/40 transition-colors cursor-pointer">
                    <td className="relative pl-5 sm:pl-7 px-3 py-3.5">
                      <span aria-hidden className={cn('absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full', statusAccent(app.status).stripe)} />
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CompanyLogo name={app.companyName || '?'} website={app.companyWebsite} size={8} className="rounded-lg" />
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900 truncate group-hover:text-violet-700">{app.companyName || ia.untitled}</p>
                          {app.companyLocation && <p className="text-[11px] text-gray-400 truncate flex items-center gap-1"><MapPin size={10} />{app.companyLocation}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-600">{app.companyIndustry || ia.noIndustry}</span>
                        {app.companyStage && <StageBadge stage={app.companyStage} />}
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      {app.founderName ? (
                        <span className="inline-flex items-center gap-2 text-gray-700 min-w-0 max-w-[14rem]" title={app.founderEmail || undefined}>
                          <span className={cn('w-6 h-6 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0', avatarTone(app.founderName))}>{initials(app.founderName)}</span>
                          <span className="truncate">{app.founderName}</span>
                        </span>
                      ) : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-3 py-3.5"><StatusBadge status={app.status} /></td>
                    <td className="px-3 py-3.5"><LevelProgress app={app} /></td>
                    <td className="px-3 py-3.5 text-right font-bold text-emerald-700 tabular-nums">
                      {app.fundingAsk && Number.isFinite(parseFloat(app.fundingAsk)) ? formatCurrency(parseFloat(app.fundingAsk)) : <span className="font-normal text-gray-400">—</span>}
                    </td>
                    <td className="px-3 py-3.5 pr-5 sm:pr-7 text-gray-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        {app.submittedAt ? relativeTime(app.submittedAt) : '—'}
                        <ArrowUpRight size={14} className="text-gray-300 group-hover:text-gray-700 transition-colors" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
