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
    <section className="relative overflow-hidden mb-5 rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5">
      <span aria-hidden className="absolute -top-14 -right-10 w-44 h-44 rounded-full bg-violet-100/60" />
      <div className="relative flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-500 flex items-center justify-center"><TrendingUp size={17} /></span>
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
          <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
            {t.viewAllUpdates}<ArrowRight size={12} />
          </button>
        </div>
      </div>
      <dl className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {SHOWN.map(k => {
          const def = METRICS.find(m => m.key === k)!;
          return (
            <div key={k} className="bg-white/80 border border-white rounded-2xl px-3 py-2.5 min-w-0">
              <dt className="text-[11px] text-gray-400 truncate">{metricLabel(t, k)}</dt>
              <dd className="text-sm font-bold text-gray-900 tabular-nums truncate">{formatMetric(t, def, latest[k], latest.currency, locale)}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
