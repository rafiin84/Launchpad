import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Building2, Check, GitPullRequestArrow, Loader2, Lock, Pencil, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { cn } from '../lib/cn';
import {
  addDealActivity, dealCompanyName, downloadDealDocument, fetchDealAccess, fetchDealOptions, fetchPipelineDeal,
  inputFromDeal, isDealPermissionError, linkInvestmentRecord, moveDealStage, saveDueDiligence, saveEvaluation,
  SingleFileDealFieldError, updateDeal, uploadDealDocument, type DealInput, type DealOptions, type PipelineDeal, type StageMove,
} from '../services/crmDealPipeline';
import { fetchCRMPortfolio, getCRMPortfolioRecord, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { getApplicationById, type InvestmentApplication } from '../services/investmentApplications';
import { fetchCrmUserDirectory, type CrmUserLite } from '../services/zohoApi';
import {
  DealFieldFullError, FALLBACK_STAGES, LOST_STAGE, daysSince, ddProgress, evaluationScore, isClosedStage,
} from '../lib/dealPipeline';
import { formatAmount } from '../lib/investmentCalc';
import { formatDate } from '../lib/portfolioFormat';
import DealFormModal from '../components/dealflow/DealFormModal';
import StageChangeModal from '../components/dealflow/StageChangeModal';
import DealOverviewTab from '../components/dealflow/DealOverviewTab';
import EvaluationTab from '../components/dealflow/EvaluationTab';
import DueDiligenceTab from '../components/dealflow/DueDiligenceTab';
import DealDocumentsTab from '../components/dealflow/DealDocumentsTab';
import DealActivitiesTab from '../components/dealflow/DealActivitiesTab';
import InvestmentTab from '../components/dealflow/InvestmentTab';
import StageHistoryTab from '../components/dealflow/StageHistoryTab';
import { OwnerChip, PriorityBadge, StageBadge } from '../components/dealflow/dealUi';
import { download, stageStyle } from '../components/dealflow/dealHelpers';

type Tab = 'overview' | 'evaluation' | 'diligence' | 'documents' | 'activities' | 'investment' | 'history';

function DealDetailPage({ id }: { id: string }) {
  const { t: all, language } = useLanguage();
  const t = all.dealFlow;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser, viewerRole } = useAuth();
  const { setPageTitle } = usePageTitle();

  const [deal, setDeal] = useState<PipelineDeal | null>(null);
  const [options, setOptions] = useState<DealOptions | null>(null);
  const [access, setAccess] = useState<{ canCreate: boolean | null; canEdit: boolean | null }>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [application, setApplication] = useState<InvestmentApplication | null>(null);
  const [applicationError, setApplicationError] = useState(false);
  const [company, setCompany] = useState<CRMPortfolioRecord | null>(null);
  const [tab, setTab] = useState<Tab>('overview');

  const [moveOpen, setMoveOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState('');
  const [edit, setEdit] = useState<{ input: DealInput; companies: CRMPortfolioRecord[]; users: CrmUserLite[] } | null>(null);
  const [preparingEdit, setPreparingEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const canEdit = access.canEdit !== false;
  const stages = options?.stages ?? [...FALLBACK_STAGES];
  const actor = { name: currentUser.name, email: currentUser.email };

  useEffect(() => {
    if (deal) setPageTitle(deal.name || dealCompanyName(deal), t.title);
    else setPageTitle(t.title);
    return () => setPageTitle(null);
  }, [deal?.name, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [d, opts, acc] = await Promise.all([fetchPipelineDeal(id), fetchDealOptions(), fetchDealAccess()]);
      setDeal(d); setOptions(opts); setAccess(acc);
      if (!d) setError(t.notFound);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [id, t.notFound, t.loadFailed]);

  useEffect(() => { void load(); }, [load]);

  // The linked records are read live — the deal never copies them.
  const applicationId = deal?.applicationId ?? '';
  const companyId = deal?.companyId ?? '';
  useEffect(() => {
    if (!applicationId) return;
    let cancelled = false;
    getApplicationById(applicationId, true, viewerRole)
      .then(a => { if (!cancelled) { setApplication(a); setApplicationError(!a); } })
      .catch(() => { if (!cancelled) setApplicationError(true); });
    return () => { cancelled = true; };
  }, [applicationId, viewerRole]);
  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    getCRMPortfolioRecord(companyId).then(c => { if (!cancelled) setCompany(c); }).catch(() => {});
    return () => { cancelled = true; };
  }, [companyId]);
  // An edit can re-link the company; never show a record the deal no longer points at.
  const linkedCompany = company && company.id === companyId ? company : null;
  const linkedApplication = application && application.id === applicationId ? application : null;

  function failMessage(err: unknown): string {
    if (err instanceof DealFieldFullError) return t.fieldFull;
    if (err instanceof SingleFileDealFieldError) return t.docSingleFile;
    if (isDealPermissionError(err)) return t.noPermission;
    return err instanceof Error && err.message ? err.message : t.actionFailed;
  }

  /** Runs a write; returns an error message, or null after updating the deal. */
  const run = (write: () => Promise<PipelineDeal>) => async (): Promise<string | null> => {
    try { setDeal(await write()); return null; } catch (err) { return failMessage(err); }
  };

  async function confirmMove(to: string, m: StageMove) {
    if (!deal) return;
    setMoving(true); setMoveError('');
    try {
      setDeal(await moveDealStage(deal.id, to, actor, m));
      setMoveOpen(false);
    } catch (err) {
      setMoveError(failMessage(err));
    } finally {
      setMoving(false);
    }
  }

  async function openEdit() {
    if (!deal) return;
    setPreparingEdit(true); setEditError('');
    const [companies, users] = await Promise.all([fetchCRMPortfolio().catch(() => []), fetchCrmUserDirectory().catch(() => [])]);
    setPreparingEdit(false);
    setEdit({ input: inputFromDeal(deal), companies, users });
  }

  async function saveEdit(input: DealInput) {
    if (!deal) return;
    setSaving(true); setEditError('');
    try {
      setDeal(await updateDeal(deal.id, input));
      setEdit(null);
    } catch (err) {
      setEditError(failMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function downloadDoc(doc: { attachmentId: string; fileName: string }): Promise<string | null> {
    if (!deal) return null;
    try { download(await downloadDealDocument(deal.id, doc.attachmentId), doc.fileName || 'document'); return null; } catch { return t.docFailed; }
  }

  if (loading) return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 space-y-4 animate-pulse" aria-busy="true" aria-label={t.loading}>
      <div className="h-36 bg-white border border-gray-100 rounded-2xl" />
      <div className="h-10 bg-white border border-gray-100 rounded-xl w-2/3" />
      <div className="h-72 bg-white border border-gray-100 rounded-2xl" />
    </div>
  );

  if (error || !deal) return (
    <div className="px-4 sm:px-6 lg:px-8 py-6">
      <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
        <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-700">{error || t.notFound}</p>
        <div className="mt-3 flex justify-center gap-2">
          <button onClick={() => void load()} className="inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
          <Link to="/deal-flow" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 bg-white border border-gray-200 px-3 py-1.5 rounded-full">{t.backToPipeline}</Link>
        </div>
      </div>
    </div>
  );

  const evalScore = evaluationScore(deal.evaluation);
  const dd = ddProgress(deal.dueDiligence);
  const days = daysSince(deal.stageChangedOn || deal.createdTime);
  const closed = isClosedStage(deal.stage);
  const pathStages = stages.filter(s => s !== LOST_STAGE);
  const currentIdx = pathStages.indexOf(deal.stage);
  const tabs: Array<{ id: Tab; label: string; count?: string }> = [
    { id: 'overview', label: t.tabOverview },
    { id: 'evaluation', label: t.tabEvaluation, count: evalScore.average === null ? undefined : evalScore.average.toFixed(1) },
    { id: 'diligence', label: t.tabDiligence, count: dd.pct === null ? undefined : `${dd.pct}%` },
    { id: 'documents', label: t.tabDocuments, count: deal.documents.length ? String(deal.documents.length) : undefined },
    { id: 'activities', label: t.tabActivities, count: deal.activities.length ? String(deal.activities.length) : undefined },
    { id: 'investment', label: t.tabInvestment },
    { id: 'history', label: t.tabHistory, count: String(deal.stageHistory.length) },
  ];

  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-8">
      <Link to="/deal-flow" className="md:hidden inline-flex items-center gap-1.5 mb-3 text-sm font-medium text-gray-500 hover:text-indigo-600">
        <ArrowLeft size={15} /> {t.backToPipeline}
      </Link>

      <header className="bg-white border border-gray-100 rounded-2xl p-5 mb-5">
        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
          <div className="flex items-start gap-4 flex-1 min-w-0">
            <span className={cn('w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0', stageStyle(deal.stage, stages).tint, stageStyle(deal.stage, stages).text)}>
              <GitPullRequestArrow size={22} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-gray-900 truncate">{deal.name || dealCompanyName(deal)}</h1>
                <StageBadge stage={deal.stage} stages={stages} />
                <PriorityBadge priority={deal.priority} t={t} />
              </div>
              <div className="flex items-center gap-3 text-sm text-gray-500 mt-1 flex-wrap">
                <span className="inline-flex items-center gap-1"><Building2 size={13} /> {dealCompanyName(deal)}</span>
                <OwnerChip name={deal.ownerName} t={t} />
                {days !== null && !closed && <span className="text-xs">{t.daysInStage.replace('{n}', String(days))}</span>}
                {closed && deal.closedOn && <span className="text-xs">{t.closedInfo.replace('{date}', formatDate(deal.closedOn, locale))}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 lg:gap-6 flex-wrap">
            <div className="text-right">
              <p className="text-[11px] text-gray-400">{t.colAmount}</p>
              <p className="text-xl font-bold text-gray-900 tabular-nums">{formatAmount(deal.expectedAmount, deal.currency, locale)}</p>
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => void openEdit()} disabled={preparingEdit}>
                  {preparingEdit ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Pencil size={14} className="mr-1.5" />} {t.edit}
                </Button>
                <Button variant="primary" onClick={() => { setMoveError(''); setMoveOpen(true); }}>{t.moveStage}</Button>
              </div>
            )}
          </div>
        </div>

        {/* Where the deal is on the path; Passed sits off the path, so it is shown as a badge instead. */}
        <ol className="mt-5 flex items-center gap-1 overflow-x-auto pb-1" aria-label={t.colStage}>
          {pathStages.map((s, i) => {
            const done = deal.stage !== LOST_STAGE && currentIdx >= 0 && i < currentIdx;
            const current = s === deal.stage;
            return (
              <li key={s} className="flex items-center gap-1 flex-shrink-0">
                <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full whitespace-nowrap',
                  current ? 'bg-gray-900 text-white' : done ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-50 text-gray-400')}
                  aria-current={current ? 'step' : undefined}>
                  {done && <Check size={11} />}{s}
                </span>
                {i < pathStages.length - 1 && <span className={cn('w-4 h-px', done ? 'bg-emerald-200' : 'bg-gray-200')} />}
              </li>
            );
          })}
        </ol>
        {!canEdit && <p className="flex items-center gap-2 text-xs text-gray-500 mt-3"><Lock size={12} /> {t.readOnlyNote}</p>}
      </header>

      <div className="flex gap-1 overflow-x-auto mb-5 bg-gray-100/70 rounded-full p-1 w-fit max-w-full" role="tablist">
        {tabs.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
            className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors',
              tab === x.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
            {x.label}
            {x.count && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">{x.count}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'overview' && <DealOverviewTab deal={deal} application={linkedApplication} applicationError={applicationError} company={linkedCompany} t={t} locale={locale} />}
        {tab === 'evaluation' && (
          <EvaluationTab evaluation={deal.evaluation} canEdit={canEdit} t={t} locale={locale}
            onSave={e => run(() => saveEvaluation(deal.id, e, actor))()} />
        )}
        {tab === 'diligence' && (
          <DueDiligenceTab items={deal.dueDiligence} canEdit={canEdit} t={t}
            onSave={items => run(() => saveDueDiligence(deal.id, items))()} />
        )}
        {tab === 'documents' && (
          <DealDocumentsTab documents={deal.documents} application={linkedApplication} applicationId={deal.applicationId} canEdit={canEdit} t={t}
            onUpload={file => run(() => uploadDealDocument(deal.id, file))()} onDownload={downloadDoc} />
        )}
        {tab === 'activities' && (
          <DealActivitiesTab activities={deal.activities} canEdit={canEdit} t={t} locale={locale}
            onAdd={input => run(() => addDealActivity(deal.id, input, actor))()} />
        )}
        {tab === 'investment' && (
          <InvestmentTab deal={deal} canEdit={canEdit} t={t} locale={locale}
            onLink={invId => run(() => linkInvestmentRecord(deal.id, invId))()} />
        )}
        {tab === 'history' && <StageHistoryTab history={deal.stageHistory} stages={stages} t={t} locale={locale} />}
      </div>

      {moveOpen && (
        <StageChangeModal dealName={deal.name || dealCompanyName(deal)} from={deal.stage} initialTo="" stages={stages}
          passReasons={options?.passReasons ?? []} saving={moving} error={moveError} t={t}
          onConfirm={(to, m) => void confirmMove(to, m)} onClose={() => { if (!moving) setMoveOpen(false); }} />
      )}

      {edit && options && (
        <DealFormModal mode="edit" initial={edit.input} options={options}
          applications={deal.applicationId ? [{ id: deal.applicationId, companyName: linkedApplication?.companyName || deal.applicationName, founderName: linkedApplication?.founderName ?? '', taken: false }] : []}
          companies={edit.companies} users={edit.users} saving={saving} error={editError} t={t}
          onSave={input => void saveEdit(input)} onClose={() => { if (!saving) setEdit(null); }} />
      )}
    </div>
  );
}

// Investor-side only, like the pipeline list.
export default function DealFlowDetail() {
  const { id } = useParams<{ id: string }>();
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  if (!id) return <Navigate to="/deal-flow" replace />;
  return <DealDetailPage key={id} id={id} />;
}
