import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle, AlertTriangle, BarChart3, Building2, CalendarClock, ChevronRight, Download, FilePen, FileSpreadsheet, LineChart, ListChecks,
  MessageSquareWarning, PartyPopper, Plus, RefreshCw, RotateCcw, Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { Pill } from '../components/reports/reportUi';
import { fetchFieldPicklists, type PicklistOption } from '../services/zohoApi';
import { FINANCE_MODULE, TooManyDocumentsError, fetchAgreedMetrics, fetchReportsForFounder, saveFounderReport } from '../services/crmFinanceReports';
import FinancialStatementsTable from '../components/finance/FinancialStatementsTable';
import { MAX_FINANCE_DOCUMENTS } from '../lib/financeReports';
import { isPermissionError } from '../services/crmInvestments';
import { findCompanyRecordIdForEmail } from '../services/founderCompanyLookup';
import {
  FREQUENCY_MONTHS, METRICS, STATUS, groupByPeriod, isFrequency, latestPerPeriod, nextAction, periodLabel,
  reportingStatus, statusCounts, type FinanceReport, type Frequency, type MetricKey, type NextAction, type PeriodStatus,
} from '../lib/financeReports';
import { formatDate, toCsv } from '../lib/portfolioFormat';
import { cn } from '../lib/cn';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import FinanceSubmitModal, { type SubmitValues } from '../components/finance/FinanceSubmitModal';
import FinanceReportDrawer from '../components/finance/FinanceReportDrawer';
import FinanceTrends from '../components/finance/FinanceTrends';
import { StatusFlow } from '../components/finance/FinanceStatusFlow';
import { formatMetric, metricLabel, statusText, statusTone, type FinText } from '../components/finance/financeText';
import { CTA_PRIMARY } from '../components/ui/cta';

const today = () => new Date().toISOString().slice(0, 10);
const CALENDAR_PERIODS = 8;
type Tab = 'reports' | 'trends' | 'statements';

/**
 * Finance Updates — the founder's own reporting workspace over the Finance
 * Reports module (one record per version; see crmFinanceReports.ts). Founders
 * only: an investor reads and reviews the same records on a company's Finance
 * Update tab. Everything is read and written with the founder's portal token.
 */
export default function FinanceUpdates() {
  const { isInvestor, isFounder } = useAuth();
  if (isInvestor || !isFounder) return <Navigate to="/" replace />;
  return <FinanceUpdatesPage />;
}

function FinanceUpdatesPage() {
  const { t: all, language } = useLanguage();
  const t = all.finance;
  const st = all.statements;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser, zohoEmail, portalSession, founderCompanyName } = useAuth();
  const { setPageTitle } = usePageTitle();
  const userEmail = zohoEmail || portalSession?.email || currentUser.email || '';

  useEffect(() => { setPageTitle(t.pageTitle, t.pageIntro); }, [setPageTitle, t.pageTitle, t.pageIntro]);

  // undefined = still looking, null = the founder has no company record yet.
  const [companyLookup, setCompanyLookup] = useState<string | null | undefined>(undefined);
  const companyId = userEmail ? companyLookup : null;
  useEffect(() => {
    if (!userEmail) return;
    let cancelled = false;
    void findCompanyRecordIdForEmail(userEmail).then(id => { if (!cancelled) setCompanyLookup(id); });
    return () => { cancelled = true; };
  }, [userEmail]);

  const [reports, setReports] = useState<FinanceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picklists, setPicklists] = useState<Record<string, PicklistOption[]> | null>(null);
  const [freq, setFreq] = useState<Frequency | ''>('');
  const [tab, setTab] = useState<Tab>('reports');
  const [statusFilter, setStatusFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [form, setForm] = useState<null | { frequency: Frequency; year: number; number: number }>(null);
  const [drawerKey, setDrawerKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  /** The company's agreed metrics: undefined = still reading, null = no agreement (standard set). */
  const [agreed, setAgreed] = useState<MetricKey[] | null | undefined>(undefined);
  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    void fetchAgreedMetrics(companyId).catch(() => null).then(a => { if (!cancelled) setAgreed(a); });
    return () => { cancelled = true; };
  }, [companyId]);

  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  /** `silent` = background refresh: keep what is on screen, never swap it for a skeleton or an error. */
  const load = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(''); }
    try { setReports(await fetchReportsForFounder()); setLoadedAt(new Date()); if (silent) setError(''); }
    catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  // An investor's review shows up without a reload: every minute and when the founder returns to the tab.
  useLiveRefresh(() => { if (!saving) void load(true); }, 60_000);
  useEffect(() => { void fetchFieldPicklists(FINANCE_MODULE, true).then(setPicklists); }, []);

  const frequencies = useMemo<Frequency[]>(() => {
    const fromCrm = picklists?.['Frequency']?.map(o => o.actual).filter(isFrequency);
    return fromCrm && fromCrm.length ? fromCrm : (Object.keys(FREQUENCY_MONTHS) as Frequency[]);
  }, [picklists]);
  const currencies = useMemo(() => {
    const fromCrm = picklists?.['Report_Currency']?.map(o => o.actual);
    const own = [...new Set(reports.map(r => r.currency).filter(Boolean))];
    return fromCrm && fromCrm.length ? fromCrm : own.length ? own : ['USD'];
  }, [picklists, reports]);

  // The frequency the founder last worked in, unless they picked one.
  const recentFreq = useMemo(() => {
    const newest = [...reports].sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))[0];
    return newest && isFrequency(newest.frequency) ? newest.frequency : '';
  }, [reports]);
  const activeFreq: Frequency = freq || recentFreq || (frequencies.includes('Quarterly') ? 'Quarterly' : frequencies[0] ?? 'Quarterly');

  const inFreq = useMemo(() => reports.filter(r => r.frequency === activeFreq), [reports, activeFreq]);
  const byPeriod = useMemo(() => groupByPeriod(inFreq), [inFreq]);
  const series = useMemo(() => latestPerPeriod(inFreq.filter(r => r.status !== STATUS.draft)), [inFreq]);
  const calendar = useMemo(() => reportingStatus(activeFreq, reports, today(), CALENDAR_PERIODS), [activeFreq, reports]);
  const action = useMemo(() => nextAction(activeFreq, reports, today(), CALENDAR_PERIODS), [activeFreq, reports]);
  const counts = useMemo(() => statusCounts(inFreq), [inFreq]);
  const years = useMemo(() => [...new Set(inFreq.map(r => r.year))].sort((a, b) => b - a), [inFreq]);

  const history = useMemo(() => [...byPeriod.entries()]
    .filter(([, v]) => (!statusFilter || v[0].status === statusFilter) && (!yearFilter || String(v[0].year) === yearFilter))
    .sort((x, y) => y[1][0].periodStart.localeCompare(x[1][0].periodStart)), [byPeriod, statusFilter, yearFilter]);

  const label = (r: { frequency: string; year: number; number: number }) => periodLabel(r.frequency as Frequency, r.year, r.number, locale);
  const openForm = (frequency: Frequency, year: number, number: number) => { setFormError(''); setNotice(''); setForm({ frequency, year, number }); };

  async function save(values: SubmitValues, asDraft: boolean) {
    if (!companyId) return;
    setSaving(true); setFormError('');
    try {
      await saveFounderReport({
        founderCompanyId: companyId, companyName: founderCompanyName || currentUser.name, frequency: values.frequency,
        year: values.year, number: values.number, currency: values.currency, metrics: values.metrics,
        founderNotes: values.notes, submitter: { name: currentUser.name, email: userEmail }, asDraft, existing: reports, agreed: agreed ?? null,
        statements: values.statements, files: values.files,
      });
      setForm(null); setDrawerKey(''); setFreq(values.frequency);
      setNotice(asDraft ? t.savedDraft : t.submitted);
      await load();
    } catch (err) {
      setFormError(isPermissionError(err) ? t.noPermission
        : err instanceof TooManyDocumentsError ? st.tooMany.replace('{n}', String(MAX_FINANCE_DOCUMENTS))
        : err instanceof Error && err.message ? err.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    const header = [t.colPeriod, t.colVersion, t.colStatus, t.formCurrency, ...METRICS.map(m => metricLabel(t, m.key)), t.colSubmitted, t.founderNotes, t.reviewNotes];
    const rows = [...inFreq].sort((a, b) => b.periodStart.localeCompare(a.periodStart) || b.version - a.version).map(r => [
      label(r), r.version, statusText(t, r.status), r.currency, ...METRICS.map(m => r[m.key]), r.submittedOn ? r.submittedOn.slice(0, 10) : '', r.founderNotes, r.reviewNotes,
    ]);
    const blob = new Blob(['﻿' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${t.csvFile}-${activeFreq.toLowerCase()}-${today()}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  if (companyId === undefined || (loading && !error) || (companyId && agreed === undefined)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
        <div className="h-44 rounded-3xl bg-gradient-to-br from-indigo-50 to-violet-50 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">{[0, 1, 2, 3, 4].map(i => <div key={i} className="h-28 bg-white border border-gray-100 rounded-2xl animate-pulse" />)}</div>
        <div className="h-64 bg-white border border-gray-100 rounded-3xl animate-pulse" />
      </div>
    );
  }
  if (companyId === null) {
    return (
      <div className="max-w-lg mx-auto text-center py-16">
        <span className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-400 inline-flex items-center justify-center mb-4"><Building2 size={24} /></span>
        <p className="text-base font-semibold text-gray-900">{t.pageNoProfileTitle}</p>
        <p className="text-sm text-gray-500 mt-1">{t.pageNoProfile}</p>
        <Link to="/company" className={cn(CTA_PRIMARY, 'mt-5')}>{t.openCompany}<ChevronRight size={14} /></Link>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-8 text-center">
        <AlertCircle size={22} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }

  const drawerVersions = drawerKey ? byPeriod.get(drawerKey) : undefined;
  const openPeriod = (s: PeriodStatus) => {
    const key = `${activeFreq}|${s.year}|${s.number}`;
    if (byPeriod.has(key)) setDrawerKey(key); else openForm(activeFreq, s.year, s.number);
  };

  return (
    <div className="space-y-6">
      <Hero action={action} freq={activeFreq} latest={series[series.length - 1]} t={t} locale={locale}
        onAct={(f, y, n) => openForm(f, y, n)} onNew={() => openForm(activeFreq, calendar[0].year, calendar[0].number)} />

      <AgreedStrip agreed={agreed} t={t} />

      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}

      <section aria-label={t.flowTitle}>
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <h2 className="text-sm font-semibold text-gray-900">{t.flowTitle}</h2>
          {loadedAt && (
            <button type="button" onClick={() => void load(true)} title={t.liveNote} className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-700">
              <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-300 animate-ping opacity-60" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
              {t.updatedAt.replace('{time}', loadedAt.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }))}
              <RefreshCw size={11} />
            </button>
          )}
        </div>
        <StatusFlow t={t} counts={counts} active={statusFilter} onPick={s => { setStatusFilter(s); setTab('reports'); }} />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-gray-100/80 rounded-full" role="tablist">
          {([['reports', t.tabReports, BarChart3], ['trends', t.tabTrends, LineChart], ['statements', st.tabStatements, FileSpreadsheet]] as const).map(([id, text, Icon]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn('inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition-all', tab === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
              <Icon size={14} />{text}
            </button>
          ))}
        </div>
        <div className="inline-flex p-1 bg-gray-100/80 rounded-full overflow-x-auto max-w-full" role="tablist" aria-label={t.formFrequency}>
          {frequencies.map(f => (
            <button key={f} role="tab" aria-selected={activeFreq === f} onClick={() => { setFreq(f); setYearFilter(''); }}
              className={cn('px-3.5 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all', activeFreq === f ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>{f}</button>
          ))}
        </div>
      </div>

      {tab === 'reports' ? (
        <>
          <section className="bg-white border border-gray-100 rounded-3xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><CalendarClock size={15} className="text-indigo-400" />{t.calendarTitle}</h3>
                <p className="text-[11px] text-gray-400 mt-0.5">{t.calendarNote.replace('{n}', String(CALENDAR_PERIODS))}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {calendar.map(s => <PeriodTile key={`${s.year}-${s.number}`} s={s} freq={activeFreq} t={t} locale={locale} onOpen={() => openPeriod(s)} />)}
            </div>
          </section>

          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h3 className="text-sm font-semibold text-gray-900">{t.historyTitle}</h3>
              <div className="flex flex-wrap items-center gap-2">
                {statusFilter && (
                  <button onClick={() => setStatusFilter('')} className="text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-full px-2.5 py-1">
                    {statusText(t, statusFilter)} ×
                  </button>
                )}
                <select value={yearFilter} onChange={e => setYearFilter(e.target.value)} aria-label={t.formYear}
                  className="text-xs border border-gray-200 rounded-xl px-2.5 py-1.5 bg-white text-gray-700">
                  <option value="">{t.allYears}</option>
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
                <Button variant="outline" size="sm" onClick={exportCsv} disabled={inFreq.length === 0}><Download size={12} className="mr-1.5" />{t.exportCsv}</Button>
                <Button variant="primary" size="sm" onClick={() => openForm(activeFreq, calendar[0].year, calendar[0].number)}><Plus size={12} className="mr-1.5" />{t.newReport}</Button>
              </div>
            </div>

            {byPeriod.size === 0 ? (
              <EmptyReports t={t} onStart={() => openForm(activeFreq, calendar[0].year, calendar[0].number)} />
            ) : history.length === 0 ? (
              <p className="text-sm text-gray-400 bg-white border border-gray-100 rounded-3xl px-5 py-8 text-center">{t.noMatch}</p>
            ) : (
              <ul className="space-y-2.5">
                {history.map(([key, versions]) => <HistoryRow key={key} versions={versions} t={t} locale={locale} onOpen={() => setDrawerKey(key)} />)}
              </ul>
            )}
          </section>
        </>
      ) : tab === 'statements' ? (
        <FinancialStatementsTable reports={series} st={st} locale={locale} emptyText={st.noStatementsFounder} />
      ) : series.length ? (
        <FinanceTrends series={series} t={t} locale={locale} />
      ) : (
        <EmptyReports t={t} onStart={() => openForm(activeFreq, calendar[0].year, calendar[0].number)} />
      )}

      {drawerVersions && (
        <FinanceReportDrawer versions={drawerVersions} t={t} st={st} locale={locale} onClose={() => setDrawerKey('')}
          onEdit={() => { const v = drawerVersions[0]; openForm(v.frequency as Frequency, v.year, v.number); }} />
      )}
      {form && (
        <FinanceSubmitModal frequencies={frequencies} currencies={currencies} existing={reports} initial={form} agreed={agreed ?? null}
          today={today()} locale={locale} saving={saving} error={formError} t={t} st={st}
          onSave={(v, d) => void save(v, d)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

const HERO = {
  changes: { bg: 'from-rose-50 via-white to-orange-50', ring: 'border-rose-100', chip: 'bg-rose-100 text-rose-600', blob: 'bg-rose-100/70', icon: MessageSquareWarning },
  overdue: { bg: 'from-amber-50 via-white to-orange-50', ring: 'border-amber-100', chip: 'bg-amber-100 text-amber-700', blob: 'bg-amber-100/70', icon: AlertTriangle },
  draft: { bg: 'from-indigo-50 via-white to-violet-50', ring: 'border-indigo-100', chip: 'bg-indigo-100 text-indigo-600', blob: 'bg-violet-100/70', icon: FilePen },
  current: { bg: 'from-sky-50 via-white to-indigo-50', ring: 'border-sky-100', chip: 'bg-sky-100 text-sky-700', blob: 'bg-sky-100/70', icon: CalendarClock },
  clear: { bg: 'from-emerald-50 via-white to-teal-50', ring: 'border-emerald-100', chip: 'bg-emerald-100 text-emerald-700', blob: 'bg-emerald-100/70', icon: PartyPopper },
} as const;

function Hero({ action, freq, latest, t, locale, onAct, onNew }: {
  action: NextAction; freq: Frequency; latest: FinanceReport | undefined; t: FinText; locale: string;
  onAct: (f: Frequency, y: number, n: number) => void; onNew: () => void;
}) {
  const style = HERO[action.kind];
  const p = (y: number, n: number) => periodLabel(freq, y, n, locale);
  let title = t.heroClear, sub = t.heroClearSub, cta: null | { text: string; icon: typeof Plus; go: () => void } = null;
  switch (action.kind) {
    case 'changes': {
      const r = action.report;
      title = t.heroChanges.replace('{period}', p(r.year, r.number));
      sub = t.heroChangesSub.replace('{name}', r.reviewedBy || '—').replace('{n}', String(r.version)).replace('{date}', formatDate(r.reviewedOn, locale));
      cta = { text: t.actionRevise, icon: RotateCcw, go: () => onAct(freq, r.year, r.number) };
      break;
    }
    case 'overdue':
      title = t.heroOverdue.replace('{period}', p(action.year, action.number));
      sub = action.count > 1 ? t.heroOverdueMore.replace('{n}', String(action.count)) : t.heroOverdueOne;
      cta = { text: t.actionSubmitNow, icon: Plus, go: () => onAct(freq, action.year, action.number) };
      break;
    case 'draft':
      title = t.heroDraft.replace('{period}', p(action.report.year, action.report.number));
      sub = t.heroDraftSub;
      cta = { text: t.actionContinue, icon: FilePen, go: () => onAct(freq, action.report.year, action.report.number) };
      break;
    case 'current':
      title = t.heroCurrent.replace('{period}', p(action.year, action.number));
      sub = t.heroCurrentSub.replace('{date}', formatDate(action.end, locale));
      cta = { text: t.actionStart, icon: Plus, go: () => onAct(freq, action.year, action.number) };
      break;
  }
  const feedback = action.kind === 'changes' ? action.report.reviewNotes : '';
  const snapshot = latest ? (['revenue', 'cash', 'runway'] as const).map(k => ({ k, def: METRICS.find(m => m.key === k)! })) : [];

  return (
    <section className={cn('relative overflow-hidden rounded-3xl border bg-gradient-to-br p-6 sm:p-7', style.bg, style.ring)}>
      <span aria-hidden className={cn('absolute -top-16 -right-12 w-56 h-56 rounded-full', style.blob)} />
      <span aria-hidden className={cn('absolute bottom-[-3rem] right-40 w-28 h-28 rounded-full opacity-60', style.blob)} />
      <svg aria-hidden className="absolute right-6 bottom-4 w-56 h-20 opacity-50 hidden md:block" viewBox="0 0 220 80" fill="none">
        <path d="M0 70 C30 64 40 40 70 46 S110 18 140 26 S190 8 220 4" stroke="url(#hg)" strokeWidth="3" strokeLinecap="round" />
        <defs><linearGradient id="hg" x1="0" x2="220" y1="0" y2="0"><stop stopColor="#a5b4fc" /><stop offset="1" stopColor="#f0abfc" /></linearGradient></defs>
      </svg>
      <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-full px-2.5 py-1', style.chip)}>
            <style.icon size={12} />{t.nextUp}
          </span>
          <h2 className="mt-3 text-2xl sm:text-[1.7rem] font-bold text-gray-900 tracking-tight">{title}</h2>
          <p className="mt-1.5 text-sm text-gray-600 max-w-xl">{sub}</p>
          {feedback && (
            <blockquote className="mt-3 max-w-xl text-sm text-gray-700 bg-white/80 border border-rose-100 rounded-2xl px-4 py-3 whitespace-pre-wrap break-words line-clamp-4">“{feedback}”</blockquote>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            {cta && <Button variant="primary" onClick={cta.go}><cta.icon size={14} className="mr-1.5" />{cta.text}</Button>}
            <Button variant={cta ? 'outline' : 'primary'} onClick={onNew} className={cta ? 'bg-white/70' : ''}><Plus size={14} className="mr-1.5" />{t.newReport}</Button>
          </div>
        </div>
        {latest && (
          <div className="bg-white/80 backdrop-blur border border-white rounded-2xl p-4 w-full lg:w-72 shadow-sm">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400"><Wallet size={12} />{t.latestReport.replace('{period}', periodLabel(freq, latest.year, latest.number, locale))}</p>
            <dl className="mt-2 space-y-2">
              {snapshot.map(({ k, def }) => (
                <div key={k} className="flex items-baseline justify-between gap-3">
                  <dt className="text-xs text-gray-500">{metricLabel(t, k)}</dt>
                  <dd className="text-base font-bold text-gray-900 tabular-nums">{formatMetric(t, def, latest[k], latest.currency, locale)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3"><Pill tone={statusTone(latest.status)}>{statusText(t, latest.status)}</Pill></div>
          </div>
        )}
      </div>
    </section>
  );
}

function AgreedStrip({ agreed, t }: { agreed: MetricKey[] | null | undefined; t: FinText }) {
  if (agreed === undefined) return null;
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-white border border-gray-100 rounded-2xl px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><ListChecks size={15} className="text-violet-400" />{t.agreedFounderTitle}</p>
      <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
        {agreed ? agreed.map(k => (
          <span key={k} className="text-[11px] font-medium text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">{metricLabel(t, k)}</span>
        )) : <span className="text-[11px] text-gray-500">{t.agreedFounderStandard}</span>}
      </div>
      <p className="text-[11px] text-gray-400 w-full sm:w-auto">{t.agreedFounderNote}</p>
    </section>
  );
}

function PeriodTile({ s, freq, t, locale, onOpen }: { s: PeriodStatus; freq: Frequency; t: FinText; locale: string; onOpen: () => void }) {
  const status = s.report && s.state !== 'overdue' && s.state !== 'inProgress' ? s.report.status : '';
  const bar = status ? {
    [STATUS.draft]: 'bg-gray-300', [STATUS.submitted]: 'bg-indigo-300', [STATUS.underReview]: 'bg-sky-300',
    [STATUS.approved]: 'bg-emerald-300', [STATUS.needsChanges]: 'bg-rose-300',
  }[status] ?? 'bg-gray-200' : s.state === 'overdue' ? 'bg-amber-300' : 'bg-gray-100';
  return (
    <button type="button" onClick={onOpen}
      className={cn('group relative text-left rounded-2xl border p-3.5 pt-4 overflow-hidden transition-all hover:shadow-sm hover:-translate-y-0.5',
        s.state === 'overdue' ? 'border-amber-100 bg-amber-50/40' : s.state === 'inProgress' ? 'border-dashed border-gray-200 bg-white' : 'border-gray-100 bg-white')}>
      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-1', bar)} />
      <p className="text-sm font-semibold text-gray-900">{periodLabel(freq, s.year, s.number, locale)}</p>
      <p className="text-[10px] text-gray-400">{formatDate(s.start, locale)} – {formatDate(s.end, locale)}</p>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        {status ? <Pill tone={statusTone(status)}>{statusText(t, status)}</Pill>
          : <Pill tone={s.state === 'overdue' ? 'amber' : 'gray'}>{s.state === 'overdue' ? t.stateOverdue : t.stateInProgress}</Pill>}
        {s.report && s.report.version > 1 && <span className="text-[10px] font-medium text-gray-400">{t.versionShort.replace('{n}', String(s.report.version))}</span>}
      </div>
      <ChevronRight size={14} className="absolute right-3 top-4 text-gray-300 group-hover:text-gray-500" />
    </button>
  );
}

function HistoryRow({ versions, t, locale, onOpen }: { versions: FinanceReport[]; t: FinText; locale: string; onOpen: () => void }) {
  const r = versions[0];
  const shown = METRICS.filter(m => ['revenue', 'netProfit', 'cash', 'runway'].includes(m.key));
  return (
    <li>
      <button type="button" onClick={onOpen}
        className="w-full text-left bg-white border border-gray-100 rounded-2xl p-4 flex flex-wrap lg:flex-nowrap items-center gap-4 hover:border-gray-200 hover:shadow-sm transition-all">
        <div className="w-28 shrink-0">
          <p className="text-sm font-bold text-gray-900">{periodLabel(r.frequency as Frequency, r.year, r.number, locale)}</p>
          <p className="text-[11px] text-gray-400">{versions.length > 1 ? t.versionCount.replace('{n}', String(versions.length)) : t.versionShort.replace('{n}', String(r.version))}</p>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-1 flex-1 min-w-0">
          {shown.map(m => (
            <div key={m.key} className="min-w-0">
              <dt className="text-[10px] uppercase tracking-wide text-gray-400">{metricLabel(t, m.key)}</dt>
              <dd className={cn('text-sm font-semibold tabular-nums truncate', m.key === 'netProfit' && (r.netProfit ?? 0) < 0 ? 'text-rose-500' : 'text-gray-900')}>
                {formatMetric(t, m, r[m.key], r.currency, locale)}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-3 shrink-0 ml-auto">
          <div className="text-right">
            <Pill tone={statusTone(r.status)}>{statusText(t, r.status)}</Pill>
            <p className="text-[10px] text-gray-400 mt-1">{r.submittedOn ? formatDate(r.submittedOn, locale) : t.stateDraft}</p>
          </div>
          <ChevronRight size={16} className="text-gray-300" />
        </div>
      </button>
    </li>
  );
}

function EmptyReports({ t, onStart }: { t: FinText; onStart: () => void }) {
  return (
    <div className="relative overflow-hidden text-center py-14 px-6 bg-white border border-gray-100 rounded-3xl">
      <svg aria-hidden viewBox="0 0 120 72" className="w-32 h-20 mx-auto mb-4">
        <rect x="8" y="40" width="16" height="24" rx="4" fill="#c7d2fe" />
        <rect x="32" y="28" width="16" height="36" rx="4" fill="#a5f3fc" />
        <rect x="56" y="34" width="16" height="30" rx="4" fill="#a7f3d0" />
        <rect x="80" y="16" width="16" height="48" rx="4" fill="#ddd6fe" />
        <path d="M10 30 L40 18 L64 24 L92 6" stroke="#a5b4fc" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <circle cx="92" cy="6" r="3.5" fill="#818cf8" />
      </svg>
      <p className="text-sm font-semibold text-gray-800 mb-1">{t.noReportsTitle}</p>
      <p className="text-xs text-gray-400 mb-4">{t.noReportsFounder}</p>
      <Button variant="primary" onClick={onStart}><Plus size={14} className="mr-1.5" />{t.newReport}</Button>
    </div>
  );
}
