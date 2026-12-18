import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Pencil, Plus, RefreshCw, TrendingUp } from 'lucide-react';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';
import { ModalFrame } from '../portfolio/portfolioUi';
import { Card, Pill } from '../reports/reportUi';
import { tileTone } from '../ui/tones';
import { fetchFieldPicklists, type PicklistOption } from '../../services/zohoApi';
import {
  FINANCE_MODULE, REVIEW_STATUSES, fetchAgreedMetrics, fetchReportsForInvestor, reviewReport, saveInvestorReport,
} from '../../services/crmFinanceReports';
import { NoFounderContactError } from '../../services/founderLink';
import { isPermissionError } from '../../services/crmInvestments';
import {
  FREQUENCY_MONTHS, METRICS, STATUS, groupByPeriod, isFrequency, latestPerPeriod, periodKey, periodLabel,
  reportingStatus, type FinanceReport, type Frequency, type MetricKey, type PeriodStatus,
} from '../../lib/financeReports';
import { formatDate } from '../../lib/portfolioFormat';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import { cn } from '../../lib/cn';
import FinanceTrends from './FinanceTrends';
import AgreedMetricsCard from './AgreedMetricsCard';
import FinanceSubmitModal, { type SubmitValues } from './FinanceSubmitModal';
import { formatMetric, metricLabel, statusText, statusTone, type FinText } from './financeText';
import FinancialStatementsTable from './FinancialStatementsTable';
import FinanceAttachments from './FinanceAttachments';
import { useLanguage } from '../../context/LanguageContext';
import { MAX_FINANCE_DOCUMENTS, currencyOptions } from '../../lib/financeReports';
import { TooManyDocumentsError } from '../../services/crmFinanceReports';

const today = () => new Date().toISOString().slice(0, 10);

interface Props {
  /** The company's Founder_Companies record id. undefined = still resolving, null = none exists. */
  founderCompanyId: string | null | undefined;
  /** The signed-in investor (the reviewer). */
  user: { name: string; email: string };
  t: FinText;
  locale: string;
}

/**
 * The investor's Finance Update tab on a company: reads (and reviews) the
 * company's Finance Updates records, sets which metrics the company has agreed
 * to report, and lets the investor record an update themselves (a new
 * submitted version in the same module — the founder sees it on their own
 * Finance Updates page, pages/FinanceUpdates.tsx).
 */
/** Tab dot colour per review-status tone. */
const STATUS_DOT: Record<string, string> = {
  emerald: 'bg-emerald-400', rose: 'bg-rose-400', amber: 'bg-amber-400', sky: 'bg-sky-400', indigo: 'bg-indigo-400', gray: 'bg-gray-300',
};

export default function FinanceReportsPanel({ founderCompanyId, t, locale, user }: Props) {
  const st = useLanguage().t.statements;
  const [reports, setReports] = useState<FinanceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picklists, setPicklists] = useState<Record<string, PicklistOption[]> | null>(null);
  const [freq, setFreq] = useState<Frequency | ''>('');
  const [openKey, setOpenKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [review, setReview] = useState<null | FinanceReport>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState<null | { frequency: Frequency; year: number; number: number }>(null);
  const [agreed, setAgreed] = useState<MetricKey[] | null>(null);

  /** `silent` = a background refresh: keep showing what is there, never swap it for a skeleton or an error. */
  const load = useCallback(async (silent = false) => {
    if (!founderCompanyId) { setLoading(false); return; }
    if (silent) setRefreshing(true); else { setLoading(true); setError(''); }
    try {
      setReports(await fetchReportsForInvestor(founderCompanyId));
      setLoadedAt(new Date());
      if (silent) setError('');
    } catch (err) {
      if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      if (silent) setRefreshing(false); else setLoading(false);
    }
  }, [founderCompanyId, t.loadFailed]);

  useEffect(() => { void load(); }, [load]);
  // A founder's new submission shows up without a reload: every minute and whenever the window regains focus.
  useLiveRefresh(() => { if (!saving && !form) void load(true); }, 60_000, !!founderCompanyId);
  useEffect(() => { void fetchFieldPicklists(FINANCE_MODULE).then(setPicklists); }, []);

  // Options come from the CRM picklists; if the metadata can't be read, from the data itself.
  const frequencies = useMemo<Frequency[]>(() => {
    const fromCrm = picklists?.['Frequency']?.map(o => o.actual).filter(isFrequency);
    return fromCrm && fromCrm.length ? fromCrm : (Object.keys(FREQUENCY_MONTHS) as Frequency[]);
  }, [picklists]);
  const statusLabel = useCallback((actual: string) => statusText(t, actual), [t]);
  const currencies = useMemo(() => currencyOptions(picklists?.['Report_Currency']?.map(o => o.actual), reports.map(r => r.currency)), [picklists, reports]);
  const reviewChoices = useMemo(() => {
    const fromCrm = picklists?.['Review_Status']?.map(o => o.actual).filter(a => (REVIEW_STATUSES as readonly string[]).includes(a));
    return fromCrm && fromCrm.length ? fromCrm : [...REVIEW_STATUSES];
  }, [picklists]);

  const activeFreq: Frequency | '' = freq || (isFrequency(reports[0]?.frequency ?? '') ? (reports[0].frequency as Frequency) : (frequencies.includes('Quarterly') ? 'Quarterly' : frequencies[0] ?? ''));
  const sentOnly = useMemo(() => reports.filter(r => r.status !== STATUS.draft), [reports]);
  const series = useMemo(() => latestPerPeriod(sentOnly.filter(r => r.frequency === activeFreq)), [sentOnly, activeFreq]);
  const byPeriod = useMemo(() => groupByPeriod(reports.filter(r => r.frequency === activeFreq)), [reports, activeFreq]);
  const statusRows = useMemo(() => (activeFreq ? reportingStatus(activeFreq, reports, today(), 8) : []), [reports, activeFreq]);
  const latest = series[series.length - 1];

  const label = (r: { frequency: string; year: number; number: number }) => periodLabel(r.frequency as Frequency, r.year, r.number, locale);

  const failText = (err: unknown, fallback: string, perm: string) =>
    isPermissionError(err) ? perm : err instanceof Error && err.message ? err.message : fallback;

  /** Open the editor for a period — a new period, or the next version of one already reported. */
  async function openForm(period?: { frequency: Frequency; year: number; number: number }) {
    if (!founderCompanyId) return;
    setFormError(''); setNotice(null);
    // The agreement decides which metrics are captured; read it fresh (it can change on this tab).
    setAgreed(await fetchAgreedMetrics(founderCompanyId).catch(() => null));
    if (period) { setForm(period); return; }
    const f: Frequency = activeFreq || 'Quarterly';
    // The most recent period with nothing accepted yet, else the current one.
    const recent = reportingStatus(f, reports, today(), 8);
    const pick = recent.find(s => s.state === 'overdue') ?? recent[0];
    setForm({ frequency: f, year: pick.year, number: pick.number });
  }

  async function saveInvestorUpdate(values: SubmitValues) {
    if (!founderCompanyId) return;
    setSaving(true); setFormError('');
    try {
      const { attachFailed } = await saveInvestorReport({
        founderCompanyId, frequency: values.frequency, year: values.year, number: values.number, currency: values.currency,
        metrics: values.metrics, notes: values.notes, author: user, agreed, statements: values.statements, files: values.files,
      });
      setForm(null); setFreq(values.frequency);
      setNotice(attachFailed.length ? { ok: false, message: st.attachFailedNotice.replace('{files}', attachFailed.join(', ')) } : { ok: true, message: t.invSaved });
      // Open the period just saved so its attachments are in view.
      setOpenKey(periodKey({ frequency: values.frequency, year: values.year, number: values.number }));
      await load(true);
    } catch (err) {
      setFormError(err instanceof NoFounderContactError ? t.invNoContact
        : err instanceof TooManyDocumentsError ? st.tooMany.replace('{n}', String(MAX_FINANCE_DOCUMENTS))
        : failText(err, t.saveFailed, t.invNoPermission));
    } finally {
      setSaving(false);
    }
  }

  async function saveReview(r: FinanceReport, status: string, notes: string) {
    setSaving(true); setFormError('');
    try {
      await reviewReport(r, status, notes, user.name);
      setReview(null);
      setNotice({ ok: true, message: t.reviewSaved });
      await load();
    } catch (err) {
      setFormError(failText(err, t.reviewFailed, t.reviewNoPermission));
    } finally {
      setSaving(false);
    }
  }

  if (founderCompanyId === undefined) {
    return <div className="h-40 bg-white border border-gray-100 rounded-3xl animate-pulse" aria-busy="true" aria-label={t.loading} />;
  }
  if (founderCompanyId === null) {
    return <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl px-4 py-3">{t.noCompany}</p>;
  }
  if (loading) {
    return <div className="space-y-3" aria-busy="true" aria-label={t.loading}>{[0, 1, 2].map(i => <div key={i} className="h-28 bg-white border border-gray-100 rounded-3xl animate-pulse" />)}</div>;
  }
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-6 text-center">
        <AlertCircle size={20} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }

  const pill = (status: string) => <Pill tone={statusTone(status)}>{statusLabel(status)}</Pill>;
  const stateCell = (s: PeriodStatus) => {
    if (s.state === 'submitted' && s.report) return pill(s.report.status);
    if (s.state === 'draft') return <Pill tone="gray">{t.stateDraft}</Pill>;
    return <Pill tone={s.state === 'overdue' ? 'rose' : 'gray'}>{s.state === 'overdue' ? t.stateOverdue : t.stateInProgress}</Pill>;
  };
  const metricCols = METRICS.filter(m => ['revenue', 'expenses', 'netProfit', 'cash'].includes(m.key));
  /** Reported periods, newest first, and the one whose tab is open (the newest until another is picked). */
  const periods = [...byPeriod.entries()].sort((x, y) => y[1][0].periodStart.localeCompare(x[1][0].periodStart));
  const selected = periods.find(([k]) => k === openKey) ?? periods[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-gray-100/80 rounded-full overflow-x-auto max-w-full" role="tablist">
          {frequencies.map(f => (
            <button key={f} role="tab" aria-selected={activeFreq === f} onClick={() => setFreq(f)}
              className={cn('px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all', activeFreq === f ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>{f}</button>
          ))}
        </div>
        <Button variant="primary" onClick={() => void openForm()}><Plus size={14} className="mr-1.5" />{t.invAdd}</Button>
      </div>
      {founderCompanyId && <AgreedMetricsCard founderCompanyId={founderCompanyId} t={t} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-gray-400">{t.scopeNote}</p>
        {loadedAt && (
          <button type="button" onClick={() => void load(true)} disabled={refreshing} title={t.liveNote}
            className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-700 disabled:opacity-60">
            <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-300 animate-ping opacity-60" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
            {t.updatedAt.replace('{time}', loadedAt.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }))}
            <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} />
          </button>
        )}
      </div>
      {notice && <div role={notice.ok ? 'status' : 'alert'} className={cn('text-xs rounded-xl px-3 py-2', notice.ok ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600')}>{notice.message}</div>}

      {series.length === 0 && reports.length === 0 ? (
        <div className="text-center py-14 bg-white border border-gray-100 rounded-3xl">
          <span className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-300 inline-flex items-center justify-center mb-3"><TrendingUp size={22} /></span>
          <p className="text-sm font-medium text-gray-700 mb-1">{t.noReportsTitle}</p>
          <p className="text-xs text-gray-400">{t.noReportsInvestor}</p>
        </div>
      ) : null}

      {latest && <FinanceTrends series={series} t={t} locale={locale} />}
      {reports.length > 0 && <FinancialStatementsTable reports={series} st={st} locale={locale} emptyText={st.noStatementsInvestor.replace('{freq}', activeFreq.toLowerCase())} />}

      {activeFreq && (
        <Card title={t.sectionStatus}>
          <ul className="divide-y divide-gray-50">
            {statusRows.map(s => (
              <li key={`${s.year}-${s.number}`} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="text-sm font-medium text-gray-900 w-24">{periodLabel(activeFreq, s.year, s.number, locale)}</span>
                {stateCell(s)}
                <span className="text-[11px] text-gray-400 flex-1 min-w-0 truncate">
                  {s.report && s.state === 'submitted' && t.submittedOnBy.replace('{date}', formatDate(s.report.submittedOn, locale)).replace('{name}', s.report.submittedBy || '—')}
                  {s.report && s.report.reviewedOn && ` · ${t.reviewedOnBy.replace('{date}', formatDate(s.report.reviewedOn, locale)).replace('{name}', s.report.reviewedBy || '—')}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {periods.length > 0 && selected && (
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-3">{t.sectionHistory}</h3>
          {/* One tab per reported period, newest first; the chosen one is open below. */}
          <div className="inline-flex p-1 bg-gray-100/80 rounded-full overflow-x-auto max-w-full" role="tablist" aria-label={t.sectionHistory}>
            {periods.map(([key, versions]) => {
              const cur = versions[0];
              const on = key === selected[0];
              return (
                <button key={key} type="button" role="tab" aria-selected={on} onClick={() => setOpenKey(key)}
                  className={cn('inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all',
                    on ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
                  <span className={cn('w-1.5 h-1.5 rounded-full', STATUS_DOT[statusTone(cur.status)] ?? 'bg-gray-300')} aria-hidden />
                  {label(cur)}
                  {versions.length > 1 && <span className="text-[10px] font-semibold text-gray-400">v{cur.version}</span>}
                </button>
              );
            })}
          </div>

          {(() => {
            const [, versions] = selected;
            const cur = versions[0];
            const older = versions.slice(1);
            const versionCard = (v: FinanceReport, latest: boolean) => (
              <div className={cn(latest ? '' : 'bg-white border border-gray-100 rounded-2xl p-4')}>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className={cn('font-semibold text-gray-900', latest ? 'text-base' : 'text-sm')}>{latest ? label(v) : t.versionShort.replace('{n}', String(v.version))}</span>
                  {latest && <span className="text-xs text-gray-400">{t.versionShort.replace('{n}', String(v.version))}</span>}
                  {pill(v.status)}
                  <span className="text-[11px] text-gray-400">{v.submittedOn ? t.submittedOnBy.replace('{date}', formatDate(v.submittedOn, locale)).replace('{name}', v.submittedBy || '—') : t.stateDraft}</span>
                  {v.reviewedOn && <span className="text-[11px] text-gray-400">· {t.reviewedOnBy.replace('{date}', formatDate(v.reviewedOn, locale)).replace('{name}', v.reviewedBy || '—')}</span>}
                  {latest && (
                    <span className="ml-auto flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => void openForm({ frequency: v.frequency as Frequency, year: v.year, number: v.number })}><Pencil size={12} className="mr-1.5" />{t.invEdit}</Button>
                      <Button variant="outline" size="sm" onClick={() => { setFormError(''); setReview(v); }}>{t.reviewTitle}</Button>
                    </span>
                  )}
                </div>
                {latest && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                    {metricCols.map((m, i) => (
                      <div key={m.key} className={cn('rounded-2xl px-4 py-3', tileTone(i))}>
                        <p className="text-[11px] font-medium text-gray-500">{metricLabel(t, m.key)}</p>
                        <p className={cn('text-lg font-bold tabular-nums', typeof v[m.key] === 'number' && (v[m.key] as number) < 0 ? 'text-rose-600' : 'text-gray-900')}>{formatMetric(t, m, v[m.key], v.currency, locale)}</p>
                      </div>
                    ))}
                  </div>
                )}
                <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2">
                  {METRICS.filter(m => !latest || !metricCols.includes(m)).map(m => (
                    <div key={m.key}><dt className="text-[11px] text-gray-400">{metricLabel(t, m.key)}</dt><dd className="text-sm font-medium text-gray-800 tabular-nums">{formatMetric(t, m, v[m.key], v.currency, locale)}</dd></div>
                  ))}
                </dl>
                <div className="mt-4"><FinanceAttachments report={v} st={st} locale={locale} /></div>
                {v.statements && <p className="mt-2 text-[11px] text-gray-400">{st.sectionTitle} · {v.statements.source === 'document' && v.statements.documentNames.length ? st.sourceDocument.replace('{names}', v.statements.documentNames.join(', ')) : st.sourceManual}</p>}
                {v.founderNotes && <p className="mt-3 text-xs text-gray-600"><span className="font-medium">{t.founderNotes}:</span> {v.founderNotes}</p>}
                {v.reviewNotes && <p className="mt-1 text-xs text-gray-600"><span className="font-medium">{t.reviewNotes}:</span> {v.reviewNotes}</p>}
              </div>
            );
            return (
              <div role="tabpanel" aria-label={label(cur)} className="mt-3 bg-white border border-gray-100 rounded-3xl p-5 shadow-sm">
                {versionCard(cur, true)}
                {older.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-gray-100">
                    <p className="text-xs font-semibold text-gray-700 mb-3">{t.sectionVersions} · {label(cur)}</p>
                    <ol className="space-y-3">{older.map(v => <li key={v.id}>{versionCard(v, false)}</li>)}</ol>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {form && (
        <FinanceSubmitModal frequencies={frequencies} currencies={currencies} existing={reports} initial={form} agreed={agreed}
          today={today()} locale={locale} saving={saving} error={formError} t={t} st={st} allowDraft={false}
          onSave={v => void saveInvestorUpdate(v)} onClose={() => { if (!saving) setForm(null); }} />
      )}
      {review && (
        <ReviewModal report={review} choices={reviewChoices} statusLabel={statusLabel} saving={saving} error={formError} t={t}
          period={label(review)} onSave={(s, n) => void saveReview(review, s, n)} onClose={() => { if (!saving) setReview(null); }} />
      )}
    </div>
  );
}

function ReviewModal({ report, choices, statusLabel, saving, error, t, period, onSave, onClose }: {
  report: FinanceReport; choices: string[]; statusLabel: (s: string) => string; saving: boolean; error: string; t: FinText;
  period: string; onSave: (status: string, notes: string) => void; onClose: () => void;
}) {
  const [notes, setNotes] = useState(report.reviewNotes);
  return (
    <ModalFrame title={t.reviewTitle} onClose={onClose}
      footer={<Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>}>
      <div className="space-y-4">
        <p className="text-sm text-gray-600">{t.reviewPrompt.replace('{period}', period).replace('{n}', String(report.version))}</p>
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}
        <Textarea label={t.reviewNotesLabel} value={notes} onChange={e => setNotes(e.target.value)} rows={3} />
        <div className="flex flex-wrap gap-2">
          {choices.map(c => (
            <Button key={c} variant={c === STATUS.approved ? 'primary' : 'outline'} disabled={saving} onClick={() => onSave(c, notes)}>{statusLabel(c)}</Button>
          ))}
        </div>
      </div>
    </ModalFrame>
  );
}
