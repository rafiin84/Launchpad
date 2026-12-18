import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, FilePen, Lock, MessageSquareQuote, Pencil, RotateCcw, Send, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Pill } from '../reports/reportUi';
import {
  METRICS, METRIC_GROUPS, STATUS, changedMetrics, periodLabel, type FinanceReport, type Frequency,
} from '../../lib/financeReports';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { ReportProgress } from './FinanceStatusFlow';
import { formatMetric, metricLabel, statusText, statusTone, type FinText } from './financeText';
import FinancialStatementsTable from './FinancialStatementsTable';
import FinanceDocumentLinks from './FinanceDocumentLinks';
import type { StText } from './statementsFormat';

const GROUP_LABEL = { revenue: 'groupRevenue', profit: 'groupProfit', cash: 'groupCash', growth: 'groupGrowth', team: 'groupTeam' } as const;

/**
 * One period's report: every version (newest first), where the chosen one
 * stands, the investor's feedback, its figures, what changed from the version
 * before, and the period's activity. Submitted versions are read-only — the
 * only actions are editing a draft or starting a new version.
 */
export default function FinanceReportDrawer({ versions, t, st, locale, onClose, onEdit }: {
  /** All versions of one period, newest first. */
  versions: FinanceReport[];
  t: FinText;
  st: StText;
  locale: string;
  onClose: () => void;
  /** Open the editor for this period (edits the draft if there is one, else starts the next version). */
  onEdit: () => void;
}) {
  const [picked, setPicked] = useState(versions[0]?.id ?? '');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const v = versions.find(x => x.id === picked) ?? versions[0];
  if (!v) return null;
  const idx = versions.indexOf(v);
  const older = versions[idx + 1];
  const newest = versions[0];
  const isLatest = idx === 0;
  const changed = older ? new Set(changedMetrics(older, v)) : new Set<string>();
  const period = periodLabel(v.frequency as Frequency, v.year, v.number, locale);
  const action = newest.status === STATUS.draft
    ? { icon: Pencil, text: t.actionContinue }
    : newest.status === STATUS.needsChanges ? { icon: RotateCcw, text: t.actionRevise } : { icon: RotateCcw, text: t.submitCorrection };

  // Oldest first: each version's own submission, then its review.
  const events = [...versions].reverse().flatMap(r => {
    const out: Array<{ key: string; icon: typeof Send; tone: string; text: string; date: string }> = [];
    if (r.status === STATUS.draft) out.push({ key: `${r.id}d`, icon: FilePen, tone: 'bg-gray-100 text-gray-500', text: t.evDraft.replace('{name}', r.submittedBy || '—'), date: r.modifiedTime });
    else out.push({ key: `${r.id}s`, icon: Send, tone: 'bg-indigo-100 text-indigo-500', text: t.evSubmitted.replace('{n}', String(r.version)).replace('{name}', r.submittedBy || '—'), date: r.submittedOn });
    if (r.reviewedOn && r.status !== STATUS.draft && r.status !== STATUS.submitted) {
      out.push({
        key: `${r.id}r`, icon: r.status === STATUS.approved ? CheckCircle2 : r.status === STATUS.needsChanges ? MessageSquareQuote : Clock,
        tone: r.status === STATUS.approved ? 'bg-emerald-100 text-emerald-600' : r.status === STATUS.needsChanges ? 'bg-rose-100 text-rose-500' : 'bg-sky-100 text-sky-600',
        text: t.evReviewed.replace('{status}', statusText(t, r.status)).replace('{name}', r.reviewedBy || '—'), date: r.reviewedOn,
      });
    }
    return out;
  }).reverse();

  const feedbackTone = v.status === STATUS.needsChanges ? 'border-rose-100 from-rose-50' : v.status === STATUS.approved ? 'border-emerald-100 from-emerald-50' : 'border-sky-100 from-sky-50';

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={period}
        className="relative w-full max-w-xl h-full bg-white shadow-2xl flex flex-col animate-[slideIn_.18s_ease-out]">
        <header className="relative overflow-hidden px-5 pt-5 pb-4 border-b border-gray-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50">
          <span aria-hidden className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-violet-100/60" />
          <span aria-hidden className="absolute top-8 right-16 w-12 h-12 rounded-full bg-indigo-100/70" />
          <div className="relative flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-400">{v.frequency}</p>
              <h2 className="text-xl font-bold text-gray-900">{period}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{t.periodDates.replace('{start}', formatDate(v.periodStart, locale)).replace('{end}', formatDate(v.periodEnd, locale))} · {v.currency}</p>
            </div>
            <button onClick={onClose} aria-label={t.close} className="p-1.5 rounded-full text-gray-400 hover:bg-white hover:text-gray-700"><X size={18} /></button>
          </div>
          {versions.length > 1 && (
            <div className="relative flex flex-wrap items-center gap-1.5 mt-3" role="tablist" aria-label={t.versionsLabel}>
              {versions.map((x, i) => (
                <button key={x.id} role="tab" aria-selected={x.id === v.id} onClick={() => setPicked(x.id)}
                  className={cn('text-xs font-medium px-2.5 py-1 rounded-full border transition-colors',
                    x.id === v.id ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300')}>
                  {t.versionShort.replace('{n}', String(x.version))}{i === 0 ? ` · ${t.latestTag}` : ''}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-gray-900">{t.drawerVersion.replace('{n}', String(v.version))}</p>
            <Pill tone={statusTone(v.status)}>{statusText(t, v.status)}</Pill>
          </div>
          <ReportProgress t={t} status={v.status} />

          {(v.reviewNotes || v.status === STATUS.needsChanges || v.status === STATUS.approved) && (
            <section className={cn('rounded-2xl border bg-gradient-to-br to-white p-4', feedbackTone)}>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-700"><MessageSquareQuote size={14} />{t.feedbackTitle}</p>
              <p className="text-sm text-gray-800 mt-1.5 whitespace-pre-wrap break-words">{v.reviewNotes || t.noFeedbackNotes}</p>
              {v.reviewedOn && <p className="text-[11px] text-gray-400 mt-2">{t.feedbackFrom.replace('{name}', v.reviewedBy || '—').replace('{date}', formatDate(v.reviewedOn, locale))}</p>}
            </section>
          )}

          <section>
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="text-sm font-semibold text-gray-900">{t.metricsTitle}{v.agreedMetrics && <span className="ml-2 text-[11px] font-medium text-violet-600">{t.agreedInForm.replace('{n}', String(v.agreedMetrics.length))}</span>}</h3>
              {older && <p className="text-[11px] text-gray-400">{changed.size ? `${t.changedFrom.replace('{n}', String(older.version))}: ${changed.size}` : t.noChanges.replace('{n}', String(older.version))}</p>}
            </div>
            <div className="space-y-3">
              {METRIC_GROUPS.map(g => ({ ...g, keys: g.keys.filter(k => !v.agreedMetrics || v.agreedMetrics.includes(k)) })).filter(g => g.keys.length > 0).map(g => (
                <div key={g.id} className="rounded-2xl border border-gray-100 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-2">{t[GROUP_LABEL[g.id]]}</p>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                    {g.keys.map(k => {
                      const def = METRICS.find(m => m.key === k)!;
                      const was = older && changed.has(k) ? formatMetric(t, def, older[k], older.currency, locale) : null;
                      return (
                        <div key={k} className={cn('rounded-xl -m-1 p-1', was !== null && 'bg-amber-50/70')}>
                          <dt className="text-[11px] text-gray-400">{metricLabel(t, k)}</dt>
                          <dd className="text-sm font-semibold text-gray-900 tabular-nums">{formatMetric(t, def, v[k], v.currency, locale)}</dd>
                          {was !== null && <dd className="text-[10px] text-amber-700 tabular-nums line-through decoration-amber-300">{was}</dd>}
                        </div>
                      );
                    })}
                  </dl>
                </div>
              ))}
            </div>
            {v.founderNotes && <p className="mt-3 text-xs text-gray-600 bg-gray-50 rounded-xl px-3 py-2 whitespace-pre-wrap"><span className="font-medium">{t.founderNotes}:</span> {v.founderNotes}</p>}
          </section>

          {(v.statements || (v.documents?.length ?? 0) > 0) && (
            <section>
              <h3 className="text-sm font-semibold text-gray-900">{st.sectionTitle}</h3>
              {v.statements && <p className="text-[11px] text-gray-400 mt-0.5 mb-3">{v.statements.source === 'document' && v.statements.documentNames.length ? st.sourceDocument.replace('{names}', v.statements.documentNames.join(', ')) : st.sourceManual}</p>}
              {(v.documents?.length ?? 0) > 0 && <div className="mb-3"><FinanceDocumentLinks report={v} st={st} /></div>}
              {v.statements && <FinancialStatementsTable key={v.id} compact reports={[v]} st={st} locale={locale} emptyText="" />}
            </section>
          )}

          <section>
            <h3 className="text-sm font-semibold text-gray-900 mb-3">{t.timelineTitle}</h3>
            <ol className="relative space-y-3 before:absolute before:left-[13px] before:top-2 before:bottom-2 before:w-px before:bg-gray-100">
              {events.map(e => (
                <li key={e.key} className="relative flex items-start gap-3">
                  <span className={cn('relative w-7 h-7 rounded-full flex items-center justify-center ring-4 ring-white shrink-0', e.tone)}><e.icon size={13} /></span>
                  <div className="min-w-0 pt-0.5">
                    <p className="text-sm text-gray-800">{e.text}</p>
                    {e.date && <p className="text-[11px] text-gray-400">{formatDate(e.date, locale)}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <footer className="px-5 py-3.5 border-t border-gray-100 bg-white space-y-2">
          {v.status !== STATUS.draft && (
            <p className="flex items-start gap-1.5 text-[11px] text-gray-400"><Lock size={11} className="mt-0.5 shrink-0" />{t.lockedNote}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>{t.close}</Button>
            {(isLatest || newest.status === STATUS.draft) && (
              <Button variant="primary" onClick={onEdit}><action.icon size={14} className="mr-1.5" />{action.text}</Button>
            )}
          </div>
        </footer>
      </aside>
    </div>
  );
}
