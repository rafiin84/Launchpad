import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, AlertTriangle, Columns3, Download, Flame, GitPullRequestArrow, List, Loader2, Lock, Plus,
  RefreshCw, Search, TrendingUp, Trophy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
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

  useEffect(() => {
    setPageTitle(t.title, t.intro);
    return () => setPageTitle(null);
  }, [t]);

  const [deals, setDeals] = useState<PipelineDeal[]>([]);
  const [options, setOptions] = useState<DealOptions | null>(null);
  const [access, setAccess] = useState<{ canCreate: boolean | null; canEdit: boolean | null }>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  const cards = [
    { label: t.sumActive, value: String(summary.active), icon: GitPullRequestArrow, tint: 'bg-indigo-50 text-indigo-600' },
    { label: t.sumPipelineValue, value: money(summary.value), sub: summary.weighted.length ? t.sumWeighted.replace('{value}', money(summary.weighted)) : '', icon: TrendingUp, tint: 'bg-sky-50 text-sky-600' },
    { label: t.sumOverdue, value: String(summary.overdue), icon: AlertTriangle, tint: summary.overdue ? 'bg-red-50 text-red-600' : 'bg-gray-50 text-gray-400' },
    { label: t.sumHighPriority, value: String(summary.high), icon: Flame, tint: 'bg-rose-50 text-rose-500' },
    { label: t.sumInvested, value: String(summary.invested), icon: Trophy, tint: 'bg-emerald-50 text-emerald-600' },
  ];

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <div className="inline-flex bg-gray-100 rounded-xl p-1" role="group" aria-label={t.viewLabel}>
          {([['kanban', t.viewKanban, Columns3], ['list', t.viewList, List]] as const).map(([v, text, Icon]) => (
            <button key={v} onClick={() => changeView(v)} aria-pressed={view === v}
              className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                view === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
              <Icon size={14} /> {text}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={visible.length === 0}>
            <Download size={14} className="mr-1.5" /> {t.exportCsv}
          </Button>
          {canCreate && (
            <Button variant="primary" onClick={() => void openAdd()} disabled={preparingAdd || loading}>
              {preparingAdd ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Plus size={14} className="mr-1.5" />}
              {t.addDeal}
            </Button>
          )}
        </div>
      </div>

      {!loading && !error && access.canEdit === false && (
        <p role="status" className="flex items-center gap-2 text-xs text-gray-500 mb-4"><Lock size={12} /> {t.readOnlyNote}</p>
      )}
      {notice && <p role="status" className="text-xs text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2 mb-4">{notice}</p>}

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">{[0, 1, 2, 3, 4].map(i => <div key={i} className="h-20 bg-white border border-gray-100 rounded-2xl animate-pulse" />)}</div>
          <div className="flex gap-3">{[0, 1, 2, 3].map(i => <div key={i} className="w-72 h-80 bg-white border border-gray-100 rounded-2xl animate-pulse flex-shrink-0" />)}</div>
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-700">{t.loadFailed}</p>
          <p className="text-xs text-red-500 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-lg">
            <RefreshCw size={12} /> {t.retry}
          </button>
        </div>
      )}

      {!loading && !error && deals.length === 0 && (
        <div className="text-center py-16 border-2 border-dashed border-gray-100 rounded-2xl">
          <GitPullRequestArrow size={28} className="text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-700 mb-1">{t.emptyTitle}</p>
          <p className="text-xs text-gray-400 mb-4">{t.emptyDesc}</p>
          {canCreate && <Button variant="primary" onClick={() => void openAdd()} disabled={preparingAdd}><Plus size={14} className="mr-1.5" /> {t.addDeal}</Button>}
        </div>
      )}

      {!loading && !error && deals.length > 0 && (
        <div className="space-y-5">
          <div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {cards.map(c => (
                <div key={c.label} className="bg-white border border-gray-100 rounded-2xl px-4 py-3 flex items-start gap-3 min-w-0">
                  <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0', c.tint)}><c.icon size={15} /></span>
                  <div className="min-w-0">
                    <p className="text-[11px] text-gray-400">{c.label}</p>
                    <p className="text-lg font-bold text-gray-900 tabular-nums break-words leading-snug">{c.value}</p>
                    {c.sub && <p className="text-[10px] text-gray-400 break-words">{c.sub}</p>}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-gray-400 mt-2">{t.summaryNote}</p>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center gap-2">
            <div className="flex-1 lg:max-w-sm">
              <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder} icon={<Search size={15} />} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 lg:w-[30rem]">
              <Select value={owner} onChange={e => setOwner(e.target.value)} aria-label={t.colOwner}
                options={[{ value: '', label: t.allOwners }, ...owners]} />
              <Select value={stage} onChange={e => setStage(e.target.value)} aria-label={t.colStage}
                options={[{ value: '', label: t.allStages }, ...stages.map(s => ({ value: s, label: s }))]} />
              <Select value={priority} onChange={e => setPriority(e.target.value)} aria-label={t.colPriority}
                options={[{ value: '', label: t.allPriorities }, ...(options?.priorities ?? []).map(p => ({ value: p, label: label(t.priorities, p) }))]} />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap lg:ml-2">
              <input type="checkbox" className="rounded border-gray-300" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} />
              {t.showClosed}
            </label>
            {filtersActive && (
              <button onClick={() => { setQuery(''); setOwner(''); setStage(''); setPriority(''); setShowClosed(false); }}
                className="text-xs font-medium text-indigo-600 hover:underline whitespace-nowrap lg:ml-auto">{t.clearFilters}</button>
            )}
          </div>

          {view === 'kanban' ? (
            <DealKanban deals={visible} columns={columns} allStages={stages} canEdit={canEdit} t={t} locale={locale}
              onOpen={id => navigate(`/deal-flow/${id}`)}
              onMove={(deal, to) => { setMoveError(''); setMove({ deal, to }); }} />
          ) : visible.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-10">{t.noMatches}</p>
          ) : (
            <DealList deals={visible} stages={stages} t={t} locale={locale} onOpen={id => navigate(`/deal-flow/${id}`)} />
          )}
        </div>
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
