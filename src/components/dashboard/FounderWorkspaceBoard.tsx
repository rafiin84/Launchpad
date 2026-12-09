import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlarmClock, AlertCircle, ArrowUpRight, Building2, CalendarDays, ChevronDown, ChevronRight, FileBarChart, Flag, Handshake,
  MessagesSquare, Plus, RefreshCw, Rocket, Search, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/cn';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import { AUDIENCE, taskStatus } from '../../lib/tasksCalendar';
import { periodLabel } from '../../lib/financeReports';
import { isOpen as roundIsOpen } from '../../lib/fundraising';
import { shownProgress } from '../../lib/milestones';
import { avatarTone, compactTotal } from '../../lib/dealBoard';
import {
  averageProgress, awaitingFounder, boardRounds, dayKey, dueState, financeCards, latestRevenue, nextConversationStep,
  openMilestones, openRelations, openTargets, relationDate, relationStep, sortCards, type DueState,
} from '../../lib/founderBoard';
import { fetchTasks, type TaskItem } from '../../services/crmTasksCalendar';
import { fetchFounderItems } from '../../services/crmInvestorRelations';
import { fetchFounderMilestones } from '../../services/crmMilestones';
import { fetchMyRounds } from '../../services/crmFundraising';
import { fetchReportsForFounder } from '../../services/crmFinanceReports';
import { findCompanyRecordIdForEmail } from '../../services/founderCompanyLookup';
import type { RelationItem } from '../../lib/investorRelations';
import type { Milestone } from '../../lib/milestones';
import type { FundraisingRound } from '../../lib/fundraising';
import type { FinanceReport } from '../../lib/financeReports';
import { typeLabel as relTypeLabel } from '../relations/relationsFormat';
import { statusLabel as roundStatusLabel } from '../fundraising/fundraisingFormat';
import { catLabel, categoryMeta } from '../milestones/milestonesFormat';
import { initials } from '../dealflow/dealHelpers';

const COLLAPSED_KEY = 'lp_founder_board_collapsed';
const readCollapsed = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; }
};
const localToday = () => dayKey(new Date().toISOString());

type ColumnId = 'tasks' | 'relations' | 'finance' | 'fundraising' | 'milestones';
type Filter = 'all' | 'action' | 'overdue';

interface Card {
  id: string;
  title: string;
  step: string;
  /** Show `step` as-is, without the "Next step:" prefix. */
  plainStep?: boolean;
  date: string;
  state: DueState;
  tag: string;
  path: string;
  people: string[];
  action: boolean;
  urgent?: boolean;
  /** Prominent amount line (fundraising). */
  amount?: { value: string; rest: string };
  progress?: number | null;
  tile: { icon: LucideIcon; className: string };
}

interface Column {
  id: ColumnId;
  title: string;
  path: string;
  icon: LucideIcon;
  tint: string;
  metricLabel: string;
  metricValue: string | null;
  cards: Card[];
}

interface Data {
  tasks: TaskItem[];
  relations: RelationItem[];
  reports: FinanceReport[];
  rounds: FundraisingRound[];
  milestones: Milestone[];
}
const EMPTY: Data = { tasks: [], relations: [], reports: [], rounds: [], milestones: [] };

/**
 * The founder's dashboard as a workspace board: one column per founder module
 * with its headline figure and counts, a card per open item with what happens
 * next. Read-only here — every card opens the page where the work is done.
 * Everything is read with the founder's own portal token and scoped to their
 * company (the same reads each module page makes).
 */
export default function FounderWorkspaceBoard() {
  const { t: all, language } = useLanguage();
  const t = all.founderBoard;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const navigate = useNavigate();
  const { currentUser, zohoEmail, portalSession } = useAuth();
  const email = zohoEmail || portalSession?.email || currentUser.email || '';

  const [data, setData] = useState<Data>(EMPTY);
  const [companyId, setCompanyId] = useState<string | null | undefined>(undefined);
  const [failed, setFailed] = useState<ColumnId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [collapsed, setCollapsed] = useState<string[]>(readCollapsed);

  const load = useCallback(async (mode: 'initial' | 'full' | 'silent' = 'full') => {
    if (mode === 'full') { setLoading(true); setError(''); }
    try {
      const cid = email ? await findCompanyRecordIdForEmail(email).catch(() => null) : null;
      const results = await Promise.allSettled([
        fetchTasks(),
        cid ? fetchFounderItems(cid) : Promise.resolve([] as RelationItem[]),
        fetchReportsForFounder(),
        fetchMyRounds(),
        cid ? fetchFounderMilestones(cid) : Promise.resolve([] as Milestone[]),
      ] as const);
      const ids: ColumnId[] = ['tasks', 'relations', 'finance', 'fundraising', 'milestones'];
      const bad = ids.filter((_, i) => results[i].status === 'rejected');
      if (bad.length === ids.length) throw (results[0] as PromiseRejectedResult).reason;
      const val = <T,>(i: number, fallback: T): T => (results[i].status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<T>).value : fallback);
      setData(prev => ({
        tasks: val(0, prev.tasks),
        relations: val(1, prev.relations),
        reports: val<FinanceReport[]>(2, prev.reports).filter(r => !cid || !r.founderCompanyId || r.founderCompanyId === cid),
        rounds: val<FundraisingRound[]>(3, prev.rounds).filter(r => !cid || !r.founderCompanyId || r.founderCompanyId === cid),
        milestones: val(4, prev.milestones),
      }));
      setCompanyId(cid); setFailed(bad); setLoadedAt(new Date()); setError('');
    } catch (err) {
      if (mode !== 'silent') setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      if (mode !== 'silent') setLoading(false);
    }
  }, [email, t.loadFailed]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load('initial'); }, [load]);
  useLiveRefresh(() => { void load('silent'); }, 60_000, !loading && !error);

  const today = localToday();

  const columns = useMemo<Column[]>(() => {
    const fmtMoney = (amount: number, currency: string) => compactTotal([{ currency, amount }], locale);
    const now = new Date();

    // Tasks & Calendar — the founder's own items and items investors shared with them.
    const weekEnd = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6).toISOString());
    const taskCards: Card[] = [];
    for (const it of data.tasks) {
      const s = taskStatus(it, now);
      if (!['overdue', 'today', 'upcoming', 'undated'].includes(s.state)) continue;
      const at = s.occurrence ? (s.state === 'overdue' ? s.occurrence.dueAt : s.occurrence.start) : null;
      const date = at ? dayKey(at.toISOString()) : '';
      const shared = it.audience === AUDIENCE.sharedWithFounder;
      const who = it.founderAssignee || it.assignedName || '';
      taskCards.push({
        id: `task:${it.id}`, title: it.subject || all.tasks.untitled,
        step: shared ? t.taskShared : '',
        date, state: s.state === 'undated' ? 'none' : (s.state as DueState), tag: all.tasks.types[it.type] ?? it.type, path: `/tasks?item=${it.id}`,
        plainStep: true, people: who ? [who] : [], action: it.status !== 'Waiting',
        tile: { icon: CalendarDays, className: 'bg-sky-100 text-sky-600' },
      });
    }
    const dueWeek = taskCards.filter(c => c.state === 'overdue' || (c.date && c.date >= today && c.date <= weekEnd)).length;

    // Investor Relations — open shared items, what each needs.
    const relCards: Card[] = openRelations(data.relations).map(i => {
      const step = relationStep(i);
      const pending = i.requestedItems.filter(r => !r.provided).length;
      const date = relationDate(i);
      return {
        id: `ir:${i.id}`, title: i.subject,
        step: step === 'reply' ? t.relReply : step === 'answer' ? t.relAnswer.replace('{n}', String(pending)) : step === 'meeting' ? t.relMeeting : step === 'waiting' ? t.relWaiting : t.relOpen,
        date, state: step === 'waiting' ? 'none' : dueState(date, today), tag: relTypeLabel(all.relations, i.type), path: '/investor-relations',
        people: i.authorRole === 'Investor' && i.authorName ? [i.authorName] : [], action: step === 'reply' || step === 'answer', urgent: step === 'reply' || step === 'answer',
        tile: { icon: MessagesSquare, className: 'bg-violet-100 text-violet-600' },
      };
    });

    // Finance Updates — periods that need something.
    const finCards: Card[] = financeCards(data.reports, today).map(c => ({
      id: `fin:${c.key}`, title: c.step === 'first' ? t.finFirstTitle : periodLabel(c.frequency, c.year, c.number, locale),
      step: { overdue: t.finOverdue, due: t.finDue, draft: t.finDraft, changes: t.finChanges, review: t.finReview, first: t.finFirst }[c.step],
      date: c.step === 'overdue' || c.step === 'due' ? c.end : '', state: c.step === 'overdue' ? 'overdue' : c.step === 'due' ? dueState(c.end, today) : 'none',
      tag: c.step === 'first' ? '' : c.frequency, path: '/finance-updates', people: [],
      action: c.step !== 'review', urgent: c.step === 'changes',
      tile: { icon: FileBarChart, className: 'bg-emerald-100 text-emerald-600' },
    }));
    const revenue = latestRevenue(data.reports);

    // Fundraising — open rounds (and ones closed lately), raised vs target in front.
    const shownRounds = boardRounds(data.rounds, today);
    const roundCards: Card[] = shownRounds.map(r => {
      const next = nextConversationStep(r);
      const open = roundIsOpen(r);
      const date = next?.date || (open ? r.targetCloseDate : '');
      return {
        id: `fr:${r.id}`, title: r.name,
        step: next ? `${next.step}${next.investor ? ` · ${next.investor}` : ''}` : (open && r.targetCloseDate ? '' : roundStatusLabel(all.fundraising, r.status)),
        date, state: open ? dueState(date, today) : 'none', tag: roundStatusLabel(all.fundraising, r.status), path: '/fundraising', people: next?.investor ? [next.investor] : [],
        action: open && !!next,
        amount: { value: fmtMoney(r.amountRaised ?? 0, r.currency), rest: r.targetRaise !== null ? t.roundOf.replace('{target}', fmtMoney(r.targetRaise, r.currency)) : t.roundNoTarget },
        tile: { icon: Rocket, className: 'bg-amber-100 text-amber-600' },
      };
    });
    const targets = openTargets(shownRounds);

    // Milestones — open goals by target date, with progress.
    const msCards: Card[] = openMilestones(data.milestones).map(m => {
      const p = shownProgress(m);
      const meta = categoryMeta(m.category);
      return {
        id: `ms:${m.id}`, title: m.title, step: p === null ? t.msNoProgress : t.msProgress.replace('{pct}', String(p)),
        date: m.targetDate, state: dueState(m.targetDate, today), tag: catLabel(all.milestonesHub, m.category), path: '/milestones',
        people: m.owner ? [m.owner] : [], action: dueState(m.targetDate, today) === 'overdue', progress: p,
        tile: { icon: meta.icon, className: meta.tile },
      };
    });
    const avg = averageProgress(data.milestones);

    return [
      { id: 'tasks', title: t.colTasks, path: '/tasks', icon: CalendarDays, tint: 'bg-sky-100 text-sky-600', metricLabel: t.metricDueWeek, metricValue: String(dueWeek), cards: sortCards(taskCards) },
      { id: 'relations', title: t.colRelations, path: '/investor-relations', icon: Handshake, tint: 'bg-violet-100 text-violet-600', metricLabel: t.metricAwaiting, metricValue: String(awaitingFounder(data.relations)), cards: sortCards(relCards) },
      { id: 'finance', title: t.colFinance, path: '/finance-updates', icon: FileBarChart, tint: 'bg-emerald-100 text-emerald-600', metricLabel: t.metricRevenue, metricValue: revenue ? fmtMoney(revenue.amount, revenue.currency) : null, cards: sortCards(finCards) },
      { id: 'fundraising', title: t.colFundraising, path: '/fundraising', icon: Rocket, tint: 'bg-amber-100 text-amber-600', metricLabel: t.metricTarget, metricValue: targets.length ? compactTotal(targets, locale) : null, cards: sortCards(roundCards) },
      { id: 'milestones', title: t.colMilestones, path: '/milestones', icon: Flag, tint: 'bg-rose-100 text-rose-600', metricLabel: t.metricProgress, metricValue: avg === null ? null : `${avg}%`, cards: sortCards(msCards) },
    ];
  }, [data, today, locale, t, all]);

  const visibleCards = (c: Column) => {
    const q = query.trim().toLowerCase();
    return c.cards.filter(card =>
      (filter === 'all' || (filter === 'action' ? card.action : card.state === 'overdue')) &&
      (!q || [card.title, card.step, card.tag, ...card.people].some(v => v.toLowerCase().includes(q))));
  };
  const filtersActive = !!query || filter !== 'all';

  function toggleCollapsed(id: string) {
    setCollapsed(prev => {
      const next = prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id];
      try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch { /* per-browser only */ }
      return next;
    });
  }

  const fmtDate = (key: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  };

  function card(c: Card) {
    const when = c.state === 'overdue' ? `${t.overdue}${c.date ? ` · ${fmtDate(c.date)}` : ''}` : c.state === 'today' ? t.today : c.date ? fmtDate(c.date) : '';
    return (
      <article key={c.id} tabIndex={0} aria-label={c.title}
        onClick={() => navigate(c.path)} onKeyDown={e => { if (e.key === 'Enter') navigate(c.path); }}
        className={cn('group bg-white rounded-2xl p-4 cursor-pointer transition-all ring-1 ring-gray-100',
          'shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_16px_-8px_rgba(16,24,40,0.10)] hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-12px_rgba(16,24,40,0.18)] hover:-translate-y-px',
          'focus:outline-none focus:ring-2 focus:ring-indigo-200')}>
        <div className="flex items-center gap-2.5">
          <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', c.tile.className)}><c.tile.icon size={14} /></span>
          <p className="flex-1 min-w-0 text-[15px] font-semibold text-gray-900 truncate" title={c.title}>{c.title}</p>
          {c.urgent
            ? <span title={t.needsYou} className="w-2 h-2 rounded-full bg-rose-500 flex-shrink-0" />
            : c.state !== 'none' && (
              <AlarmClock size={15} aria-label={when}
                className={cn('flex-shrink-0', c.state === 'overdue' ? 'text-rose-500' : c.state === 'today' ? 'text-amber-500' : 'text-orange-200 group-hover:text-orange-300')} />
            )}
        </div>
        {c.amount && (
          <p className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
            <span className="text-[11px] font-medium text-gray-500">{t.roundRaised}</span>
            <span className="text-base font-bold text-gray-900 tabular-nums">{c.amount.value}</span>
            <span className="text-xs font-semibold text-gray-500 tabular-nums truncate">{c.amount.rest}</span>
          </p>
        )}
        {c.step && <p className="mt-2 text-xs text-gray-700 truncate" title={c.step}>{c.plainStep ? c.step : t.nextStep.replace('{step}', c.step)}</p>}
        {c.progress !== undefined && c.progress !== null && (
          <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full rounded-full bg-rose-300" style={{ width: `${c.progress}%` }} /></div>
        )}
        {when && <p className={cn('mt-1.5 text-[11px] tabular-nums', c.state === 'overdue' ? 'text-rose-600 font-medium' : c.state === 'today' ? 'text-amber-600 font-medium' : 'text-gray-400')}>{when}</p>}
        {(c.people.length > 0 || c.tag) && (
          <div className="mt-3 flex items-center gap-2 min-w-0">
            {c.people.length > 0 && (
              <div className="flex -space-x-1.5">
                {c.people.slice(0, 2).map(p => (
                  <span key={p} title={p} className={cn('w-6 h-6 rounded-full text-[9px] font-bold flex items-center justify-center ring-2 ring-white flex-shrink-0', avatarTone(p))}>{initials(p)}</span>
                ))}
              </div>
            )}
            {c.tag && <span className="ml-1 text-[11px] font-medium text-gray-500 bg-gray-50 ring-1 ring-gray-100 rounded-md px-2 py-0.5 truncate">{c.tag}</span>}
          </div>
        )}
      </article>
    );
  }

  const failedNames = failed.map(id => columns.find(c => c.id === id)?.title ?? id).join(', ');

  return (
    <div className="space-y-4">
      <div className="bg-white/90 backdrop-blur rounded-2xl ring-1 ring-gray-100 shadow-[0_10px_30px_-18px_rgba(79,70,229,0.35)] p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <label className="relative flex-[2] min-w-[12rem]">
            <span className="sr-only">{t.keywords}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.keywords}
              className="w-full h-10 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          <label className="relative flex-1 min-w-[11rem]">
            <span className="sr-only">{t.show}</span>
            <select value={filter} onChange={e => setFilter(e.target.value as Filter)}
              className={cn('w-full h-10 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100', filter === 'all' ? 'text-gray-500' : 'text-gray-900 font-medium')}>
              <option value="all">{t.filterAll}</option>
              <option value="action">{t.filterAction}</option>
              <option value="overdue">{t.filterOverdue}</option>
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
          </label>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-400">
          {loadedAt && (
            <button type="button" onClick={() => void load('silent')} title={t.refresh} className="inline-flex items-center gap-1.5 hover:text-gray-700">
              <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-300 animate-ping opacity-60" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
              {t.live.replace('{time}', loadedAt.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }))}<RefreshCw size={11} />
            </button>
          )}
          {failed.length > 0 && <span className="text-amber-600">{t.partial.replace('{names}', failedNames)}</span>}
          {filtersActive && <button type="button" onClick={() => { setQuery(''); setFilter('all'); }} className="font-medium text-indigo-600 hover:underline">{t.clear}</button>}
        </div>
      </div>

      {!loading && !error && companyId === null && (
        <div className="flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl px-4 py-3">
          <Building2 size={15} className="text-amber-500" />
          <p className="flex-1 text-xs text-amber-800">{t.noCompany}</p>
          <Link to="/company" className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-full">{t.goCompany}</Link>
        </div>
      )}

      {loading ? (
        <div className="flex gap-4 overflow-hidden" aria-busy="true" aria-label={t.loading}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="w-[19rem] shrink-0 rounded-3xl bg-gray-50 ring-1 ring-gray-100 p-4 space-y-3">
              <div className="h-5 w-28 mx-auto bg-gray-200/70 rounded animate-pulse" />
              <div className="h-3 w-20 mx-auto bg-gray-200/60 rounded animate-pulse" />
              {[0, 1, 2].map(j => <div key={j} className="h-28 bg-white rounded-2xl ring-1 ring-gray-100 animate-pulse" />)}
            </div>
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-700">{t.loadFailed}</p>
          <p className="text-xs text-red-500 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
        </div>
      ) : (
        <div className="overflow-x-auto pb-3 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex gap-4 min-w-max items-start">
            {columns.map(col => {
              const items = visibleCards(col);
              const overdue = items.filter(c => c.state === 'overdue').length;
              if (collapsed.includes(col.id)) {
                return (
                  <section key={col.id} aria-label={col.title} className="w-14 shrink-0 rounded-3xl ring-1 ring-gray-100 bg-gray-50/90 flex flex-col items-center gap-3 py-4 min-h-[22rem]">
                    <button type="button" onClick={() => toggleCollapsed(col.id)} title={t.expand} aria-label={`${t.expand}: ${col.title}`}
                      className="w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-gray-600"><ChevronRight size={16} /></button>
                    <span className="w-6 h-6 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{items.length}</span>
                    <h3 className="text-sm font-bold tracking-tight text-gray-900 [writing-mode:vertical-rl] rotate-180 whitespace-nowrap">{col.title}</h3>
                  </section>
                );
              }
              return (
                <section key={col.id} aria-label={col.title}
                  className="w-[19rem] shrink-0 rounded-3xl ring-1 ring-gray-100 bg-gray-50/90 flex flex-col max-h-[calc(100vh-17rem)] min-h-[22rem] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_12px_30px_-22px_rgba(16,24,40,0.25)]">
                  <header className="relative px-10 pt-5 pb-4 text-center border-b border-gray-200/70">
                    <Link to={col.path} title={t.openPage.replace('{name}', col.title)}
                      className="absolute left-3 top-5 w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-gray-500 hover:text-gray-900"><ArrowUpRight size={15} /></Link>
                    <h3 className="text-lg font-bold tracking-tight text-gray-900 truncate" title={col.title}>{col.title}</h3>
                    <button type="button" onClick={() => toggleCollapsed(col.id)} title={t.collapse} aria-label={`${t.collapse}: ${col.title}`}
                      className="absolute right-3 top-5 w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-gray-700"><ChevronDown size={16} /></button>
                    <p className="mt-1.5 flex items-baseline justify-center gap-1.5 min-w-0">
                      <span className="text-xs font-medium text-gray-500">{col.metricLabel}</span>
                      <span className={cn('text-base font-bold tabular-nums truncate', col.metricValue ? 'text-gray-900' : 'text-gray-300')}>{col.metricValue ?? '—'}</span>
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-1.5">
                      <span title={t.countItems.replace('{n}', String(items.length))}
                        className="min-w-6 h-6 px-1 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{items.length}</span>
                      <span title={t.countOverdue.replace('{n}', String(overdue))}
                        className={cn('min-w-6 h-6 px-1 rounded-full text-[10px] font-semibold text-white flex items-center justify-center tabular-nums', overdue ? 'bg-rose-500' : 'bg-gray-900')}>{overdue}</span>
                    </div>
                  </header>
                  <div className="flex-1 overflow-y-auto p-3 space-y-3">
                    {col.id === 'tasks' && (
                      <div className="py-3">
                        <button type="button" onClick={() => navigate('/tasks?new=1')}
                          className="mx-auto flex items-center gap-2 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold px-5 py-2.5 shadow-[0_8px_20px_-8px_rgba(6,78,59,0.6)] transition-colors">
                          <Plus size={16} strokeWidth={2.5} /> {t.addTask}
                        </button>
                      </div>
                    )}
                    {items.length === 0 && <p className="text-xs text-gray-400 text-center py-10">{filtersActive ? t.noMatches : t.columnEmpty}</p>}
                    {items.map(card)}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
