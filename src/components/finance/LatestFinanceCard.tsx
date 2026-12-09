import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, TrendingUp } from 'lucide-react';
import { Pill } from '../reports/reportUi';
import { fetchReportsForInvestor } from '../../services/crmFinanceReports';
import { METRICS, latestPerPeriod, periodLabel, type FinanceReport, type Frequency } from '../../lib/financeReports';
import { formatDate } from '../../lib/portfolioFormat';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import { formatMetric, metricLabel, statusText, statusTone, type FinText } from './financeText';

const SHOWN = ['revenue', 'netProfit', 'cash', 'burn', 'runway', 'customers'] as const;

/**
 * The newest finance update a founder has submitted, at the top of the
 * investor's company Overview — so the latest numbers are visible without
 * opening the Finance Update tab. Reads the Finance Updates module with the
 * investor's own token and re-reads every minute / on focus. Renders nothing
 * until the founder has submitted something (drafts never reach investors).
 */
export default function LatestFinanceCard({ founderCompanyId, t, locale, onOpen }: {
  founderCompanyId: string; t: FinText; locale: string; onOpen: () => void;
}) {
  const [latest, setLatest] = useState<FinanceReport | null>(null);

  const load = useCallback(async () => {
    try {
      const reports = await fetchReportsForInvestor(founderCompanyId);
      // Newest submitted period first (any frequency), newest version of it.
      const byPeriod = latestPerPeriod(reports);
      const newest = [...byPeriod].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.submittedOn.localeCompare(a.submittedOn))[0];
      setLatest(newest ?? null);
    } catch { /* the Finance Update tab shows the error in full */ }
  }, [founderCompanyId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => void load(), 60_000);

  if (!latest) return null;
  const period = periodLabel(latest.frequency as Frequency, latest.year, latest.number, locale);

  return (
    <section className="relative overflow-hidden mb-4 rounded-3xl ring-1 ring-teal-100 bg-gradient-to-br from-teal-50 via-white to-sky-50 p-5 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]">
      <span aria-hidden className="absolute -top-14 -right-10 w-44 h-44 rounded-full bg-sky-100/60 blur-2xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-white ring-1 ring-teal-100 text-teal-600 flex items-center justify-center"><TrendingUp size={17} /></span>
          <div>
            <p className="text-sm font-semibold text-gray-900">{t.latestUpdateTitle.replace('{period}', period)}</p>
            <p className="text-[11px] text-gray-500">
              {t.submittedOnBy.replace('{date}', formatDate(latest.submittedOn, locale)).replace('{name}', latest.submittedBy || '—')}
              {latest.version > 1 && ` · ${t.versionShort.replace('{n}', String(latest.version))}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={statusTone(latest.status)}>{statusText(t, latest.status)}</Pill>
          <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-gray-900 hover:bg-gray-800 px-3 py-1.5 rounded-full">
            {t.viewAllUpdates}<ArrowRight size={12} />
          </button>
        </div>
      </div>
      <dl className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {SHOWN.map(k => {
          const def = METRICS.find(m => m.key === k)!;
          return (
            <div key={k} className="bg-white/90 ring-1 ring-white rounded-2xl px-3 py-2.5 min-w-0 shadow-sm">
              <dt className="text-[11px] text-gray-400 truncate">{metricLabel(t, k)}</dt>
              <dd className="text-sm font-bold text-gray-900 tabular-nums truncate">{formatMetric(t, def, latest[k], latest.currency, locale)}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
