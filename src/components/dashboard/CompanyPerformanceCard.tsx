import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Info, Minus } from 'lucide-react';
import { cn } from '../../lib/cn';
import { formatAmount } from '../../lib/investmentCalc';
import { companyPerformance, perfState, perfTotals, type CompanyPerformance, type PerfCompany, type PerfInvestment, type PerfState } from '../../lib/companyPerformance';
import { CompanyLogo } from '../ui/CompanyLogo';
import { useLanguage } from '../../context/LanguageContext';

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

/** The Companies record's amount carries no currency; shown in dollars, as the dashboard's Total Invested is. */
const DASHBOARD_CURRENCY = 'USD';

type Filter = 'all' | PerfState;

/**
 * Company-wise investment performance on the investor's portfolio overview:
 * invested, current value and profit / loss per company. Maths in
 * lib/companyPerformance.ts — a company without a holding value is shown as
 * "not valued yet", never as a gain or a loss.
 */
export default function CompanyPerformanceCard({ investments, companies, loading, failed, logoFor, websiteFor }: {
  investments: PerfInvestment[]; companies: PerfCompany[]; loading: boolean; failed: boolean;
  logoFor: (name: string) => string | undefined; websiteFor: (id: string) => string | undefined;
}) {
  const { t, language } = useLanguage();
  const cp = t.companyPerformance;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const [filter, setFilter] = useState<Filter>('all');

  const rows = useMemo(() => companyPerformance(investments, companies), [investments, companies]);
  const totals = useMemo(() => perfTotals(rows), [rows]);
  const count = (s: PerfState) => rows.filter(r => perfState(r) === s).length;
  const shown = filter === 'all' ? rows : rows.filter(r => perfState(r) === filter);
  const money = (n: number | null, currency: string) => (n === null ? '—' : formatAmount(n, currency || DASHBOARD_CURRENCY, locale));
  const signed = (n: number, currency: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), currency)}`;
  const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
  const dateText = (d: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  const chips: Array<[Filter, string, number, string]> = [
    ['all', cp.all, rows.length, 'bg-gray-900'],
    ['profit', cp.inProfit, count('profit'), 'bg-emerald-500'],
    ['loss', cp.inLoss, count('loss'), 'bg-rose-500'],
    ['unvalued', cp.notValued, count('unvalued'), 'bg-gray-300'],
  ];
  const th = 'text-left text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-3 whitespace-nowrap';

  return (
    <section className={cn(CARD, 'overflow-hidden mb-8')}>
      <header className="px-5 sm:px-7 pt-5 pb-4 border-b border-gray-100">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-bold text-gray-900">{cp.title}</h2>
          <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{rows.length}</span>
          <Link to="/investments" className="ml-auto text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">{cp.openInvestments} <ArrowUpRight size={12} /></Link>
        </div>
        <p className="text-xs text-gray-500 mt-1">{cp.subtitle}</p>

        {/* Totals over the valued companies, per currency */}
        {!loading && totals.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-3">
            {totals.map(tt => (
              <div key={tt.currency || '-'} className="flex-[1_1_18rem] rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-4 py-3.5 grid grid-cols-3 gap-3">
                <div><p className="text-xl font-bold tabular-nums text-gray-900">{money(tt.invested, tt.currency)}</p><p className="text-xs text-gray-500">{cp.invested}</p></div>
                <div>
                  <p className="text-xl font-bold tabular-nums text-gray-900">{money(tt.value, tt.currency)}</p>
                  <p className="text-xs text-gray-500">{cp.currentValue}{tt.returned > 0 && <span className="text-gray-400"> · {cp.plusReturned.replace('{amount}', money(tt.returned, tt.currency))}</span>}</p>
                </div>
                <div>
                  <p className={cn('text-xl font-bold tabular-nums', tt.gain > 0 ? 'text-emerald-600' : tt.gain < 0 ? 'text-rose-600' : 'text-gray-900')}>
                    {signed(tt.gain, tt.currency)}{tt.gainPct !== null && <span className="text-sm font-semibold ml-1.5">{pct(tt.gainPct)}</span>}
                  </p>
                  <p className="text-xs text-gray-500">{cp.profitLoss} · {cp.ofValued.replace('{n}', String(tt.companies))}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 inline-flex flex-wrap items-center gap-1 rounded-full bg-gray-100 p-1" role="group" aria-label={cp.title}>
          {chips.map(([id, label, n, dot]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id}
              className={cn('inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors',
                filter === id ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-900')}>
              {id !== 'all' && <span className={cn('w-1.5 h-1.5 rounded-full', dot)} />}{label}<span className="tabular-nums text-gray-400">{n}</span>
            </button>
          ))}
        </div>
      </header>

      {failed && <p role="alert" className="mx-5 sm:mx-7 mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3.5 py-2.5">{cp.investmentsFailed}</p>}

      {loading ? (
        <div className="divide-y divide-gray-100">
          {[1, 2, 3].map(i => <div key={i} className="px-5 sm:px-7 py-4 flex gap-4 animate-pulse"><div className="w-8 h-8 bg-gray-100 rounded-lg" /><div className="flex-1 h-4 bg-gray-100 rounded mt-2" /></div>)}
        </div>
      ) : shown.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-12">{rows.length ? cp.noneInFilter : cp.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="bg-gray-50/80">
                <th className={cn(th, 'pl-5 sm:pl-7')}>{cp.colCompany}</th>
                <th className={cn(th, 'text-right')}>{cp.invested}</th>
                <th className={cn(th, 'text-right')}>{cp.currentValue}</th>
                <th className={cn(th, 'text-right')}>{cp.profitLoss}</th>
                <th className={cn(th, 'w-56')}>{cp.colReturn}</th>
                <th className={cn(th, 'pr-5 sm:pr-7')}>{cp.colValuedOn}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(renderRow)}
            </tbody>
          </table>
        </div>
      )}

      <p className="px-5 sm:px-7 py-4 border-t border-gray-100 flex items-start gap-1.5 text-[11px] text-gray-400">
        <Info size={12} className="mt-0.5 flex-shrink-0" />{cp.method}
      </p>
    </section>
  );

  function renderRow(r: CompanyPerformance) {
    const state = perfState(r);
    const up = state === 'profit', down = state === 'loss';
    // Bar: current value as a share of invested — 100% marks break-even, capped at 3×.
    const ratio = r.multiple !== null ? Math.min(r.multiple, 3) / 3 : 0;
    return (
      <tr key={r.key} className="group border-t border-gray-100 hover:bg-gray-50/70 transition-colors">
        <td className="pl-5 sm:pl-7 px-3 py-3.5">
          <Link to={r.companyId ? `/portfolio/${r.companyId}` : '/investments'} className="flex items-center gap-2.5 min-w-0">
            <CompanyLogo name={r.companyName || '?'} website={websiteFor(r.companyId)} logoUrl={logoFor(r.companyName)} size={8} className="rounded-lg" />
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 truncate group-hover:text-indigo-600">{r.companyName || '—'}</p>
              <p className="text-[11px] text-gray-400 truncate">
                {r.investedSource === 'company' ? cp.fromCompanyRecord : cp.rounds.replace('{n}', String(r.rounds))}{r.currency ? ` · ${r.currency}` : ''}
              </p>
            </div>
          </Link>
        </td>
        <td className="px-3 py-3.5 text-right font-bold text-gray-900 tabular-nums">{money(r.invested, r.currency)}</td>
        <td className="px-3 py-3.5 text-right tabular-nums">
          {r.currentValue !== null ? (
            <>
              <span className="font-bold text-gray-900">{money(r.currentValue, r.currency)}</span>
              {r.realized !== null && <p className="text-[11px] text-gray-400">{cp.plusReturned.replace('{amount}', money(r.realized, r.currency))}</p>}
            </>
          ) : (
            <span className="text-xs text-gray-400" title={cp.notValuedHint}>
              {r.unvalued > 0 && r.rounds > r.unvalued ? cp.partlyValued.replace('{n}', String(r.unvalued)) : cp.notValued}
            </span>
          )}
        </td>
        <td className={cn('px-3 py-3.5 text-right font-bold tabular-nums', up ? 'text-emerald-600' : down ? 'text-rose-600' : 'text-gray-400')}>
          {r.gain !== null ? signed(r.gain, r.currency) : '—'}
        </td>
        <td className="px-3 py-3.5">
          {r.gainPct !== null ? (
            <div className="flex items-center gap-3">
              <span className={cn('inline-flex items-center gap-0.5 min-w-[4.75rem] justify-center rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                up ? 'bg-emerald-50 text-emerald-700' : down ? 'bg-rose-50 text-rose-700' : 'bg-gray-100 text-gray-600')}>
                {up ? <ArrowUpRight size={12} /> : down ? <ArrowDownRight size={12} /> : <Minus size={12} />}{pct(r.gainPct)}
              </span>
              <span className="relative flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden" title={r.multiple !== null ? `${r.multiple.toFixed(2)}×` : undefined}>
                <span className={cn('absolute inset-y-0 left-0 rounded-full', up ? 'bg-emerald-300' : down ? 'bg-rose-300' : 'bg-gray-300')} style={{ width: `${ratio * 100}%` }} />
                <span className="absolute inset-y-0 w-px bg-gray-400" style={{ left: `${100 / 3}%` }} aria-hidden />
              </span>
            </div>
          ) : <span className="text-gray-300">—</span>}
        </td>
        <td className="px-3 py-3.5 pr-5 sm:pr-7 text-gray-600 whitespace-nowrap">{(r.currentValue !== null && dateText(r.valueAsOf)) || '—'}</td>
      </tr>
    );
  }
}
