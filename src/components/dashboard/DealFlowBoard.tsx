import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlarmClock, AlertCircle, ArrowUpRight, ChevronDown, ChevronRight, Columns3, List, Lock, Plus, RefreshCw, Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/cn';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import { DealFieldFullError, FALLBACK_STAGES, isClosedStage } from '../../lib/dealPipeline';
import { sumByCurrency } from '../../lib/investmentCalc';
import {
  avatarTone, compactTotal, dealHasInvestor, investorNames, nextTaskFor, tasksByDeal, type NextTask,
} from '../../lib/dealBoard';
import {
  dealCompanyName, fetchDealAccess, fetchDealOptions, fetchPipelineDeals, isDealPermissionError, moveDealStage,
  type DealOptions, type PipelineDeal, type StageMove,
} from '../../services/crmDealPipeline';
import { fetchTasks, type TaskItem } from '../../services/crmTasksCalendar';
import { CompanyLogo } from '../ui/CompanyLogo';
import DealList from '../dealflow/DealList';
import StageChangeModal from '../dealflow/StageChangeModal';
import { initials } from '../dealflow/dealHelpers';

const DRAG_TYPE = 'application/x-deal-id';
const LAYOUT_KEY = 'lp_home_board_layout';
const COLLAPSED_KEY = 'lp_home_board_collapsed';
type Layout = 'board' | 'list';

const readLayout = (): Layout => { try { return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'board'; } catch { return 'board'; } };
const readCollapsed = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; }
};

/** A plain select dressed as the reference design's filter dropdowns. */
function FilterSelect({ value, onChange, placeholder, options, label }: {
  value: string; onChange: (v: string) => void; placeholder: string; label: string; options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="relative flex-1 min-w-[9.5rem]">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}
        className={cn('w-full h-10 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none transition-colors hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
          value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
        <option value="">{placeholder}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
    </label>
  );
}

function Avatar({ name, title }: { name: string; title: string }) {
  return (
    <span title={title} className={cn('w-6 h-6 rounded-full text-[9px] font-bold flex items-center justify-center ring-2 ring-white flex-shrink-0', avatarTone(name))}>
      {initials(name)}
    </span>
  );
}

/**
 * The investor dashboard's deal flow, laid out like a pipeline workspace:
 * a filter bar, one column per pipeline stage (with its total and counts) and
 * a card per deal showing its next task. Same CRM data as /deal-flow —
 * `Deal_Flow_Pipeline` for the deals, `Tasks_Calendar` for the next tasks —
 * read with the investor's own token; moving a card goes through the same
 * stage-change step (and history) as the pipeline page.
 */
export default function DealFlowBoard({ logoFor, websiteFor }: {
  logoFor: (companyName: string) => string | undefined;
  websiteFor: (companyId: string) => string | undefined;
}) {
  const { t: all, language } = useLanguage();
  const t = all.dealBoard;
  const tf = all.dealFlow;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const [deals, setDeals] = useState<PipelineDeal[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [options, setOptions] = useState<DealOptions | null>(null);
  const [access, setAccess] = useState<{ canCreate: boolean | null; canEdit: boolean | null }>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [investor, setInvestor] = useState('');
  const [owner, setOwner] = useState('');
  const [showClosed, setShowClosed] = useState(false);
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [collapsed, setCollapsed] = useState<string[]>(readCollapsed);

  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [move, setMove] = useState<{ deal: PipelineDeal; to: string } | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState('');
  const [notice, setNotice] = useState('');

  /** 'full' shows the skeleton; 'silent' (live refresh) keeps the board as it is and ignores a failed re-read. */
  const load = useCallback(async (mode: 'full' | 'initial' | 'silent' = 'full') => {
    const silent = mode === 'silent';
    if (mode === 'full') { setLoading(true); setError(''); }
    try {
      const [list, opts, acc, taskList] = await Promise.all([
        fetchPipelineDeals(), fetchDealOptions(), fetchDealAccess(),
        // The next-task line falls back to the deal's own next action if tasks can't be read.
        fetchTasks().catch(() => [] as TaskItem[]),
      ]);
      setDeals(list); setOptions(opts); setAccess(acc); setTasks(taskList); setLoadedAt(new Date()); setError('');
    } catch (err) {
      if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [t.loadFailed]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load('initial'); }, [load]);
  useLiveRefresh(() => { if (!move && !dragId) void load('silent'); }, 60_000, !loading && !error);

  const canEdit = access.canEdit !== false;
  const canCreate = access.canCreate !== false;
  const stages = useMemo(() => options?.stages ?? [...FALLBACK_STAGES], [options]);
  const columns = useMemo(() => (showClosed ? stages : stages.filter(s => !isClosedStage(s))), [stages, showClosed]);

  const nextTasks = useMemo(() => {
    const byDeal = tasksByDeal(tasks);
    const now = new Date();
    const m = new Map<string, NextTask | null>();
    for (const d of deals) m.set(d.id, nextTaskFor(d, byDeal.get(d.id) ?? [], now));
    return m;
  }, [deals, tasks]);

  const owners = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of deals) if (d.ownerId) m.set(d.ownerId, d.ownerName || d.ownerEmail);
    return [...m.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [deals]);
  const investors = useMemo(() => investorNames(deals).map(n => ({ value: n, label: n })), [deals]);
  const sources = useMemo(() => {
    const used = new Set(deals.map(d => d.source).filter(Boolean));
    const known = (options?.sources ?? []).filter(s => used.has(s));
    return [...known, ...[...used].filter(s => !known.includes(s))].map(s => ({ value: s, label: s }));
  }, [deals, options]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deals.filter(d =>
      (!source || d.source === source) &&
      (!owner || d.ownerId === owner) &&
      (!investor || dealHasInvestor(d, investor)) &&
      (!q || [d.name, dealCompanyName(d), d.nextAction, d.ownerName, d.leadInvestor, d.coInvestors, d.source, nextTasks.get(d.id)?.subject ?? '']
        .some(v => v.toLowerCase().includes(q))));
  }, [deals, query, source, owner, investor, nextTasks]);

  const filtersActive = !!(query || source || investor || owner);

  function pickLayout(l: Layout) { setLayout(l); try { localStorage.setItem(LAYOUT_KEY, l); } catch { /* per-browser only */ } }
  function toggleCollapsed(stage: string) {
    setCollapsed(prev => {
      const next = prev.includes(stage) ? prev.filter(s => s !== stage) : [...prev, stage];
      try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch { /* per-browser only */ }
      return next;
    });
  }

  function drop(stage: string, e: React.DragEvent) {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_TYPE) || dragId;
    setOverStage(null); setDragId(null);
    const deal = deals.find(d => d.id === id);
    if (deal && deal.stage !== stage) { setMoveError(''); setMove({ deal, to: stage }); }
  }

  async function confirmMove(to: string, m: StageMove) {
    if (!move) return;
    setMoving(true); setMoveError('');
    try {
      const updated = await moveDealStage(move.deal.id, to, { name: currentUser.name, email: currentUser.email }, m);
      setDeals(prev => prev.map(d => (d.id === updated.id ? { ...d, ...updated } : d)));
      setMove(null);
      setNotice(tf.moved.replace('{stage}', to));
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setMoveError(err instanceof DealFieldFullError ? tf.fieldFull
        : isDealPermissionError(err) ? tf.noPermission : err instanceof Error && err.message ? err.message : tf.actionFailed);
    } finally {
      setMoving(false);
    }
  }

  const fmtDate = (d: Date) => d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });

  function card(d: PipelineDeal) {
    const company = dealCompanyName(d);
    const next = nextTasks.get(d.id) ?? null;
    const people = [
      d.ownerName ? { name: d.ownerName, title: t.ownerLabel.replace('{name}', d.ownerName) } : null,
      next?.assignee && next.assignee.toLowerCase() !== d.ownerName.toLowerCase()
        ? { name: next.assignee, title: t.assigneeLabel.replace('{name}', next.assignee) } : null,
    ].filter((p): p is { name: string; title: string } => !!p);
    const when = !next ? '' : next.state === 'overdue' ? `${t.overdue}${next.at ? ` · ${fmtDate(next.at)}` : ''}`
      : next.state === 'today' ? t.today : next.at ? fmtDate(next.at) : t.noDate;
    return (
      <article key={d.id}
        draggable={canEdit}
        onDragStart={e => { e.dataTransfer.setData(DRAG_TYPE, d.id); e.dataTransfer.effectAllowed = 'move'; setDragId(d.id); }}
        onDragEnd={() => { setDragId(null); setOverStage(null); }}
        onClick={() => navigate(`/deal-flow/${d.id}`)}
        onKeyDown={e => { if (e.key === 'Enter') navigate(`/deal-flow/${d.id}`); }}
        tabIndex={0}
        aria-label={company}
        className={cn('group bg-white rounded-2xl p-4 cursor-pointer transition-all ring-1 ring-gray-100',
          'shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_16px_-8px_rgba(16,24,40,0.10)] hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-12px_rgba(16,24,40,0.18)] hover:-translate-y-px',
          'focus:outline-none focus:ring-2 focus:ring-indigo-200', canEdit && 'active:cursor-grabbing', dragId === d.id && 'opacity-40')}>
        <div className="flex items-center gap-2.5">
          <CompanyLogo name={company || '?'} website={websiteFor(d.companyId)} logoUrl={logoFor(company)} size={7} className="rounded-lg" />
          <p className="flex-1 min-w-0 text-[15px] font-semibold text-gray-900 truncate" title={d.name && d.name !== company ? d.name : undefined}>{company || '—'}</p>
          {next && (
            <AlarmClock size={15} aria-label={when}
              className={cn('flex-shrink-0', next.state === 'overdue' ? 'text-rose-500' : next.state === 'today' ? 'text-amber-500' : 'text-orange-200 group-hover:text-orange-300')} />
          )}
        </div>
        <p className={cn('mt-2.5 text-xs truncate', next ? 'text-gray-700' : 'text-gray-400')}>
          {next ? t.nextTask.replace('{task}', next.subject) : t.noNextTask}
        </p>
        {next && <p className={cn('mt-1 text-[11px] tabular-nums', next.state === 'overdue' ? 'text-rose-600 font-medium' : next.state === 'today' ? 'text-amber-600 font-medium' : 'text-gray-400')}>{when}</p>}
        {(people.length > 0 || d.source) && (
          <div className="mt-3 flex items-center gap-2 min-w-0">
            {people.length > 0 && <div className="flex -space-x-1.5">{people.map(p => <Avatar key={p.name} name={p.name} title={p.title} />)}</div>}
            {d.source && <span className="ml-1 text-[11px] font-medium text-gray-500 bg-gray-50 ring-1 ring-gray-100 rounded-md px-2 py-0.5 truncate">{d.source}</span>}
          </div>
        )}
      </article>
    );
  }

  const addButton = canCreate && (
    <button type="button" onClick={() => navigate('/deal-flow?new=1')}
      className="mx-auto flex items-center gap-2 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold px-5 py-2.5 shadow-[0_8px_20px_-8px_rgba(6,78,59,0.6)] transition-colors">
      <Plus size={16} strokeWidth={2.5} /> {t.addCompany}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="bg-white/90 backdrop-blur rounded-2xl ring-1 ring-gray-100 shadow-[0_10px_30px_-18px_rgba(79,70,229,0.35)] p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <label className="relative flex-[1.3] min-w-[12rem]">
            <span className="sr-only">{t.keywords}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.keywords}
              className="w-full h-10 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          <FilterSelect label={t.source} placeholder={t.anySource} value={source} onChange={setSource} options={sources} />
          <FilterSelect label={t.investors} placeholder={t.anyInvestor} value={investor} onChange={setInvestor} options={investors} />
          <FilterSelect label={t.owner} placeholder={t.anyOwner} value={owner} onChange={setOwner} options={owners} />
          <div className="flex items-center gap-2 ml-auto">
            <button type="button" onClick={() => setShowClosed(v => !v)} title={showClosed ? t.hideClosed : t.showClosed} aria-pressed={showClosed}
              className="w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700 transition-colors">
              <ChevronDown size={16} className={cn('transition-transform', showClosed && 'rotate-180')} />
            </button>
            <div className="inline-flex items-center rounded-full ring-1 ring-gray-300 p-0.5" role="group" aria-label={all.dealFlow.viewLabel}>
              {([['board', t.layoutBoard, Columns3], ['list', t.layoutList, List]] as const).map(([id, label, Icon]) => (
                <button key={id} type="button" onClick={() => pickLayout(id)} aria-pressed={layout === id} title={label}
                  className={cn('w-9 h-7 rounded-full flex items-center justify-center transition-colors', layout === id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900')}>
                  <Icon size={14} />
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-400">
          {loadedAt && (
            <button type="button" onClick={() => void load('silent')} title={t.refresh} className="inline-flex items-center gap-1.5 hover:text-gray-700">
              <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-300 animate-ping opacity-60" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
              {t.live.replace('{time}', loadedAt.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }))}<RefreshCw size={11} />
            </button>
          )}
          {!loading && !error && access.canEdit === false && <span className="inline-flex items-center gap-1"><Lock size={11} /> {t.readOnly}</span>}
          {canEdit && !loading && !error && layout === 'board' && <span className="hidden md:inline">{tf.dragHint}</span>}
          {filtersActive && (
            <button type="button" onClick={() => { setQuery(''); setSource(''); setInvestor(''); setOwner(''); }} className="font-medium text-indigo-600 hover:underline">{t.clear}</button>
          )}
          <Link to="/deal-flow" className="ml-auto inline-flex items-center gap-1 font-medium text-gray-600 hover:text-gray-900">{t.openPipeline} <ArrowUpRight size={12} /></Link>
        </div>
      </div>

      {notice && <p role="status" className="text-xs text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">{notice}</p>}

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
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full">
            <RefreshCw size={12} /> {t.retry}
          </button>
        </div>
      ) : layout === 'list' ? (
        visible.length === 0
          ? <p className="text-sm text-gray-500 text-center py-10 bg-white rounded-2xl ring-1 ring-gray-100">{filtersActive ? t.noMatches : tf.emptyTitle}</p>
          : <DealList deals={showClosed ? visible : visible.filter(d => !isClosedStage(d.stage))} stages={stages} t={tf} locale={locale} onOpen={id => navigate(`/deal-flow/${id}`)} />
      ) : (
        <div className="overflow-x-auto pb-3 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex gap-4 min-w-max items-start">
            {columns.map((stage, idx) => {
              const items = visible.filter(d => d.stage === stage);
              const overdue = items.filter(d => nextTasks.get(d.id)?.state === 'overdue').length;
              const totals = sumByCurrency(items, d => d.expectedAmount);
              const isOver = overStage === stage && dragId !== null;
              const dropProps = canEdit ? {
                onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverStage(stage); },
                onDragLeave: () => setOverStage(prev => (prev === stage ? null : prev)),
                onDrop: (e: React.DragEvent) => drop(stage, e),
              } : {};

              if (collapsed.includes(stage)) {
                return (
                  <section key={stage} aria-label={stage} {...dropProps}
                    className={cn('w-14 shrink-0 rounded-3xl ring-1 flex flex-col items-center gap-3 py-4 min-h-[22rem] transition-colors',
                      isOver ? 'bg-indigo-50 ring-indigo-200' : 'bg-gray-50/90 ring-gray-100')}>
                    <button type="button" onClick={() => toggleCollapsed(stage)} title={t.expand} aria-label={`${t.expand}: ${stage}`}
                      className="w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-gray-600"><ChevronRight size={16} /></button>
                    <span className="w-6 h-6 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{items.length}</span>
                    <h3 className="text-sm font-bold tracking-tight text-gray-900 [writing-mode:vertical-rl] rotate-180 whitespace-nowrap">{stage}</h3>
                  </section>
                );
              }

              return (
                <section key={stage} aria-label={stage} {...dropProps}
                  className={cn('w-[19rem] shrink-0 rounded-3xl ring-1 flex flex-col max-h-[calc(100vh-17rem)] min-h-[22rem] transition-colors',
                    'shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_12px_30px_-22px_rgba(16,24,40,0.25)]',
                    isOver ? 'bg-indigo-50/70 ring-indigo-200' : 'bg-gray-50/90 ring-gray-100')}>
                  <header className="relative px-10 pt-5 pb-4 text-center border-b border-gray-200/70">
                    <h3 className="text-lg font-bold tracking-tight text-gray-900 truncate" title={stage}>{stage}</h3>
                    <button type="button" onClick={() => toggleCollapsed(stage)} title={t.collapse} aria-label={`${t.collapse}: ${stage}`}
                      className="absolute right-3 top-5 w-7 h-7 rounded-full hover:bg-white flex items-center justify-center text-gray-700">
                      <ChevronDown size={16} />
                    </button>
                    <p className="mt-1.5 flex items-baseline justify-center gap-1.5 min-w-0" title={totals.length ? t.total.replace('{value}', compactTotal(totals, locale)) : t.totalNone}>
                      <span className="text-xs font-medium text-gray-500">{t.totalLabel}</span>
                      <span className={cn('text-base font-bold tabular-nums truncate', totals.length ? 'text-gray-900' : 'text-gray-300')}>
                        {totals.length ? compactTotal(totals, locale) : '—'}
                      </span>
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-1.5">
                      <span title={t.countDeals.replace('{n}', String(items.length))}
                        className="min-w-6 h-6 px-1 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{items.length}</span>
                      <span title={t.countOverdue.replace('{n}', String(overdue))}
                        className={cn('min-w-6 h-6 px-1 rounded-full text-[10px] font-semibold text-white flex items-center justify-center tabular-nums', overdue ? 'bg-rose-500' : 'bg-gray-900')}>{overdue}</span>
                    </div>
                  </header>
                  <div className="flex-1 overflow-y-auto p-3 space-y-3">
                    {idx === 0 && addButton && <div className="py-3">{addButton}</div>}
                    {items.length === 0 && !(idx === 0 && addButton) && (
                      <p className="text-xs text-gray-400 text-center py-10">{filtersActive ? t.noMatches : t.columnEmpty}</p>
                    )}
                    {items.map(card)}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {move && (
        <StageChangeModal dealName={move.deal.name || dealCompanyName(move.deal)} from={move.deal.stage} initialTo={move.to}
          stages={stages} passReasons={options?.passReasons ?? []} saving={moving} error={moveError} t={tf}
          onConfirm={(to, m) => void confirmMove(to, m)} onClose={() => { if (!moving) setMove(null); }} />
      )}
    </div>
  );
}
