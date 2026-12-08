import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, AlertTriangle, ChevronDown, Columns3, Download, Flame, GitPullRequestArrow, Info, List, Loader2, Lock, Plus,
  RefreshCw, Search, TrendingUp, Trophy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { cn } from '../lib/cn';
import {
  DuplicateDealError, createDeal, dealCompanyName, emptyDealInput, fetchDealAccess, fetchDealOptions,
  fetchPipelineDeals, isDealPermissionError, moveDealStage, type DealInput, type DealOptions, type PipelineDeal,
  type StageMove,
} from '../services/crmDealPipeline';
import { fetchCRMPortfolio, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { getApplications } from '../services/investmentApplications';
import { fetchCrmUserDirectory, type CrmUserLite } from '../services/zohoApi';
import {
  DealFieldFullError, FALLBACK_STAGES, WON_STAGE, daysSince, isClosedStage, nextActionState, weightedAmount,
} from '../lib/dealPipeline';
import { formatAmount, sumByCurrency } from '../lib/investmentCalc';
import { toCsv } from '../lib/portfolioFormat';
import DealKanban from '../components/dealflow/DealKanban';
import DealList from '../components/dealflow/DealList';
import DealFormModal, { type ApplicationChoice } from '../components/dealflow/DealFormModal';
import StageChangeModal from '../components/dealflow/StageChangeModal';
import { label } from '../components/dealflow/dealHelpers';

type View = 'kanban' | 'list';
const VIEW_KEY = 'lp_dealflow_view';
/** Applications an investor may open a deal from: cleared all three screening levels. */
const SCREENED = new Set(['level3_cleared', 'approved', 'invested']);

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

function loadView(): View {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'kanban'; } catch { return 'kanban'; }
}

function DealFlowPage() {
  const { t: all, language } = useLanguage();
  const t = all.dealFlow;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();

  useEffect(() => {
    setPageTitle(t.title, t.intro);
    return () => setPageTitle(null);
  }, [t]);

  const [deals, setDeals] = useState<PipelineDeal[]>([]);
  const [options, setOptions] = useState<DealOptions | null>(null);
  const [access, setAccess] = useState<{ canCreate: boolean | null; canEdit: boolean | null }>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** Company websites (Companies records) — only for the logos on cards and rows. */
  const [websites, setWebsites] = useState<Record<string, string>>({});

  const [view, setView] = useState<View>(loadView);
  const [query, setQuery] = useState('');
  const [owner, setOwner] = useState('');
  const [stage, setStage] = useState('');
  const [priority, setPriority] = useState('');
  const [showClosed, setShowClosed] = useState(false);

  const [form, setForm] = useState<DealInput | null>(null);
  const [formData, setFormData] = useState<{ applications: ApplicationChoice[]; companies: CRMPortfolioRecord[]; users: CrmUserLite[] }>({ applications: [], companies: [], users: [] });
  const [preparingAdd, setPreparingAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<React.ReactNode>('');

  const [move, setMove] = useState<{ deal: PipelineDeal; to: string } | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState('');
  const [notice, setNotice] = useState('');

  const canCreate = access.canCreate !== false;
  const canEdit = access.canEdit !== false;
  const stages = useMemo(() => options?.stages ?? [...FALLBACK_STAGES], [options]);
  const actor = { name: currentUser.name, email: currentUser.email };

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [list, opts, acc] = await Promise.all([fetchPipelineDeals(), fetchDealOptions(), fetchDealAccess()]);
      setDeals(list); setOptions(opts); setAccess(acc);
      // Logos only — a failure here never blocks the pipeline.
      fetchCRMPortfolio().then(cs => setWebsites(Object.fromEntries(cs.filter(c => c.website).map(c => [c.id, c.website])))).catch(() => {});
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [t.loadFailed]);

  useEffect(() => { void load(); }, [load]);

  // ?new=1 — "Add a new company" on the dashboard board opens the Add Deal form here once the pipeline has loaded.
  const [params, setParams] = useSearchParams();
  const wantsNew = params.get('new') === '1';
  useEffect(() => {
    if (!wantsNew || loading || error || !options) return;
    setParams(p => { p.delete('new'); return p; }, { replace: true });
    if (access.canCreate !== false) void openAdd();
    // openAdd reads the loaded deals; run once per ?new=1.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew, loading, error, options]);

  function changeView(v: View) {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-browser convenience only */ }
  }

  const owners = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of deals) if (d.ownerId) m.set(d.ownerId, d.ownerName || d.ownerEmail);
    return [...m.entries()].map(([value, text]) => ({ value, label: text })).sort((a, b) => a.label.localeCompare(b.label));
  }, [deals]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deals.filter(d =>
      (!owner || d.ownerId === owner) &&
      (!stage || d.stage === stage) &&
      (!priority || d.priority === priority) &&
      // Choosing a closing stage in the filter shows it even with "show closed" off.
      (showClosed || stage !== '' || !isClosedStage(d.stage)) &&
      (!q || [d.name, dealCompanyName(d), d.nextAction, d.ownerName, d.leadInvestor].some(v => v.toLowerCase().includes(q))));
  }, [deals, query, owner, stage, priority, showClosed]);

  const columns = useMemo(() => {
    if (stage) return [stage];
    return showClosed ? stages : stages.filter(s => !isClosedStage(s));
  }, [stages, stage, showClosed]);

  // Summary over what the filters show, but always about active deals; amounts per currency.
  const summary = useMemo(() => {
    const scoped = deals.filter(d =>
      (!owner || d.ownerId === owner) && (!priority || d.priority === priority));
    const active = scoped.filter(d => !isClosedStage(d.stage));
    return {
      active: active.length,
      value: sumByCurrency(active, d => d.expectedAmount),
      weighted: sumByCurrency(active, d => weightedAmount(d.expectedAmount, d.probability)),
      overdue: active.filter(d => nextActionState(d.nextAction, d.nextActionDate, d.stage) === 'overdue').length,
      high: active.filter(d => d.priority === 'High').length,
      invested: scoped.filter(d => d.stage === WON_STAGE).length,
    };
  }, [deals, owner, priority]);

  const filtersActive = !!(query || owner || stage || priority || showClosed);
  const filterSelect = (aria: string, placeholder: string, value: string, set: (v: string) => void, opts: Array<{ value: string; label: string }>) => (
    <label className="relative flex-1 min-w-[9.5rem]">
      <span className="sr-only">{aria}</span>
      <select value={value} onChange={e => set(e.target.value)}
        className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
          value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
        <option value="">{placeholder}</option>
        {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
    </label>
  );
  const money = (items: Array<{ currency: string; amount: number }>) =>
    items.length === 0 ? t.notRecorded : items.map(i => formatAmount(i.amount, i.currency, locale)).join(' · ');

  async function openAdd() {
    setPreparingAdd(true); setFormError('');
    const [apps, companies, users] = await Promise.all([
      getApplications(true, undefined, 'investor').catch(() => []),
      fetchCRMPortfolio().catch(() => []),
      fetchCrmUserDirectory().catch(() => []),
    ]);
    const taken = new Set(deals.map(d => d.applicationId).filter(Boolean));
    setFormData({
      applications: apps.filter(a => SCREENED.has(a.status))
        .map(a => ({ id: a.id, companyName: a.companyName, founderName: a.founderName, taken: taken.has(a.id) }))
        .sort((a, b) => Number(a.taken) - Number(b.taken) || a.companyName.localeCompare(b.companyName)),
      companies, users,
    });
    setPreparingAdd(false);
    setForm(emptyDealInput(stages[0] ?? FALLBACK_STAGES[0]));
  }

  async function save(input: DealInput) {
    setSaving(true); setFormError('');
    try {
      const id = await createDeal(input, actor);
      setForm(null);
      navigate(`/deal-flow/${id}`);
    } catch (err) {
      if (err instanceof DuplicateDealError) {
        setFormError(<>{t.duplicate} <Link to={`/deal-flow/${err.dealId}`} className="underline font-medium">{t.openExisting}</Link></>);
      } else {
        setFormError(isDealPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.actionFailed);
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmMove(to: string, m: StageMove) {
    if (!move) return;
    setMoving(true); setMoveError('');
    try {
      const updated = await moveDealStage(move.deal.id, to, actor, m);
      setDeals(prev => prev.map(d => (d.id === updated.id ? { ...d, ...updated } : d)));
      setMove(null);
      setNotice(t.moved.replace('{stage}', to));
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setMoveError(err instanceof DealFieldFullError ? t.fieldFull
        : isDealPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.actionFailed);
    } finally {
      setMoving(false);
    }
  }

  function exportCsv() {
    const header = [t.colDeal, t.colCompany, t.colStage, t.colPriority, t.colOwner, t.colAmount, t.colCurrency, t.colProbability,
      t.colClose, t.colNextAction, t.colNextActionDate, t.colDaysInStage, t.colSource, t.colUpdated];
    const rows = visible.map(d => [d.name, dealCompanyName(d), d.stage, d.priority, d.ownerName, d.expectedAmount, d.currency,
      d.probability, d.expectedCloseDate, d.nextAction, d.nextActionDate, daysSince(d.stageChangedOn || d.createdTime), d.source, d.modifiedTime]);
    const blob = new Blob(['﻿' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${t.exportFilename}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const tiles = [
    { label: t.sumActive, value: String(summary.active), icon: GitPullRequestArrow, tint: 'bg-indigo-50 text-indigo-600' },
    { label: t.sumPipelineValue, value: money(summary.value), sub: summary.weighted.length ? t.sumWeighted.replace('{value}', money(summary.weighted)) : '', icon: TrendingUp, tint: 'bg-sky-50 text-sky-600', wide: true },
    { label: t.sumOverdue, value: String(summary.overdue), icon: AlertTriangle, tint: summary.overdue ? 'bg-rose-50 text-rose-600' : 'bg-gray-100 text-gray-400' },
    { label: t.sumHighPriority, value: String(summary.high), icon: Flame, tint: 'bg-orange-50 text-orange-500' },
    { label: t.sumInvested, value: String(summary.invested), icon: Trophy, tint: 'bg-emerald-50 text-emerald-600' },
  ];
  const websiteFor = (companyId: string) => (companyId ? websites[companyId] : undefined);
  const clearFilters = () => { setQuery(''); setOwner(''); setStage(''); setPriority(''); setShowClosed(false); };
  const ready = !loading && !error;

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {/* Header card: title, actions, filters and headline figures */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
          <div className="mr-auto min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
            <p className="text-xs text-gray-500 mt-0.5">{t.intro}</p>
          </div>
          <div className="inline-flex items-center rounded-full ring-1 ring-gray-300 p-0.5" role="group" aria-label={t.viewLabel}>
            {([['kanban', t.viewKanban, Columns3], ['list', t.viewList, List]] as const).map(([v, text, Icon]) => (
              <button key={v} type="button" onClick={() => changeView(v)} aria-pressed={view === v} title={text}
                className={cn('w-9 h-7 rounded-full flex items-center justify-center transition-colors', view === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900')}>
                <Icon size={14} />
              </button>
            ))}
          </div>
          <button type="button" onClick={exportCsv} disabled={visible.length === 0}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 text-sm font-semibold text-gray-800 transition-colors disabled:opacity-40">
            <Download size={14} /> {t.exportCsv}
          </button>
          {canCreate && (
            <button type="button" onClick={() => void openAdd()} disabled={preparingAdd || loading}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold transition-colors disabled:opacity-50">
              {preparingAdd ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} {t.addDeal}
            </button>
          )}
          <div className="hidden md:flex items-center gap-2 pl-1">
            <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
            <HeaderActions />
          </div>
        </div>
      <section className={cn(CARD, 'px-5 py-4 sm:px-6 mb-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-[1.3] min-w-[12rem]">
            <span className="sr-only">{t.searchPlaceholder}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.searchPlaceholder}
              className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          {filterSelect(t.colOwner, t.allOwners, owner, setOwner, owners)}
          {filterSelect(t.colStage, t.allStages, stage, setStage, stages.map(s => ({ value: s, label: s })))}
          {filterSelect(t.colPriority, t.allPriorities, priority, setPriority, (options?.priorities ?? []).map(p => ({ value: p, label: label(t.priorities, p) })))}
          <button type="button" onClick={() => setShowClosed(v => !v)} aria-pressed={showClosed}
            className={cn('inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap',
              showClosed ? 'bg-gray-900 text-white' : 'ring-1 ring-gray-300 text-gray-700 hover:ring-gray-400')}>
            <Trophy size={13} /> {showClosed ? t.dfHideClosed : t.showClosed}
          </button>
          <button type="button" onClick={() => void load()} disabled={loading} title={t.dfRefresh} aria-label={t.dfRefresh}
            className="w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {(filtersActive || (ready && access.canEdit === false) || (ready && canEdit && view === 'kanban' && deals.length > 0)) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-400">
            {ready && access.canEdit === false && <span className="inline-flex items-center gap-1"><Lock size={11} /> {t.readOnlyNote}</span>}
            {ready && canEdit && view === 'kanban' && deals.length > 0 && <span className="hidden md:inline">{t.dragHint}</span>}
            {filtersActive && <button type="button" onClick={clearFilters} className="font-medium text-indigo-600 hover:underline">{t.clearFilters}</button>}
          </div>
        )}

        {ready && deals.length > 0 && (
          <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center gap-2">
            {tiles.map(tile => (
              <div key={tile.label} title={tile.sub || undefined}
                className={cn('rounded-xl bg-gray-50 ring-1 ring-gray-100 px-3 py-2 flex items-center gap-2.5 min-w-0', tile.wide ? 'flex-[2_1_16rem]' : 'flex-[1_1_7.5rem]')}>
                <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', tile.tint)}><tile.icon size={14} /></span>
                <p className={cn('text-lg font-bold tabular-nums tracking-tight whitespace-nowrap flex-shrink-0', tile.value === t.notRecorded ? 'text-gray-300' : 'text-gray-900')}>{tile.value}</p>
                <p className="text-xs text-gray-500 truncate min-w-0">{tile.label}{tile.sub && <span className="text-gray-400"> · {tile.sub}</span>}</p>
              </div>
            ))}
            <span title={t.summaryNote} aria-label={t.summaryNote} className="text-gray-300 hover:text-gray-500 cursor-help"><Info size={14} /></span>
          </div>
        )}
      </section>

      {notice && <p role="status" className="text-xs text-emerald-700 bg-emerald-50 ring-1 ring-emerald-100 rounded-xl px-3.5 py-2 mb-4">{notice}</p>}

      {loading && (
        <div className="flex gap-4 overflow-hidden" aria-busy="true" aria-label={t.loading}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="w-[18.5rem] shrink-0 rounded-3xl bg-gray-50 ring-1 ring-gray-100 p-4 space-y-3">
              <div className="h-5 w-28 mx-auto bg-gray-200/70 rounded animate-pulse" />
              <div className="h-3 w-20 mx-auto bg-gray-200/60 rounded animate-pulse" />
              {[0, 1, 2].map(j => <div key={j} className="h-32 bg-white rounded-2xl ring-1 ring-gray-100 animate-pulse" />)}
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div role="alert" className={cn(CARD, 'p-8 text-center')}>
          <span className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto mb-3"><AlertCircle size={18} /></span>
          <p className="text-sm font-semibold text-gray-900">{t.loadFailed}</p>
          <p className="text-xs text-gray-500 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 text-sm font-semibold text-gray-800">
            <RefreshCw size={13} /> {t.retry}
          </button>
        </div>
      )}

      {ready && deals.length === 0 && (
        <div className={cn(CARD, 'text-center py-16 px-6')}>
          <span className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mx-auto mb-3"><GitPullRequestArrow size={20} /></span>
          <p className="text-sm font-semibold text-gray-900 mb-1">{t.emptyTitle}</p>
          <p className="text-xs text-gray-500 mb-5">{t.emptyDesc}</p>
          {canCreate && (
            <button type="button" onClick={() => void openAdd()} disabled={preparingAdd}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold disabled:opacity-50">
              <Plus size={15} /> {t.addDeal}
            </button>
          )}
        </div>
      )}

      {ready && deals.length > 0 && (
        view === 'kanban' ? (
          <DealKanban deals={visible} columns={columns} allStages={stages} canEdit={canEdit} t={t} locale={locale}
            filtersActive={filtersActive} websiteFor={websiteFor}
            onOpen={id => navigate(`/deal-flow/${id}`)}
            onMove={(deal, to) => { setMoveError(''); setMove({ deal, to }); }} />
        ) : visible.length === 0 ? (
          <p className={cn(CARD, 'text-sm text-gray-500 text-center py-12')}>{t.noMatches}</p>
        ) : (
          <DealList deals={visible} stages={stages} t={t} locale={locale} heading={t.dfDeals} websiteFor={websiteFor}
            onOpen={id => navigate(`/deal-flow/${id}`)} />
        )
      )}

      {form && options && (
        <DealFormModal mode="add" initial={form} options={options} applications={formData.applications}
          companies={formData.companies} users={formData.users} saving={saving} error={formError} t={t}
          onSave={input => void save(input)} onClose={() => { if (!saving) setForm(null); }} />
      )}

      {move && (
        <StageChangeModal dealName={move.deal.name || dealCompanyName(move.deal)} from={move.deal.stage} initialTo={move.to}
          stages={stages} passReasons={options?.passReasons ?? []} saving={moving} error={moveError} t={t}
          onConfirm={(to, m) => void confirmMove(to, m)} onClose={() => { if (!moving) setMove(null); }} />
      )}
    </div>
  );
}

// Investor-side only: reviewers and founders never see the deal pipeline.
export default function DealFlowPipeline() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <DealFlowPage />;
}
