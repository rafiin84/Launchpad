import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, ChevronDown, Info, Minus, Plus } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { cn } from '../../lib/cn';
import { formatAmount } from '../../lib/investmentCalc';
import { companyPerformance, perfState, perfTotals, type CompanyPerformance, type PerfCompany, type PerfInvestment, type PerfState } from '../../lib/companyPerformance';
import { CompanyLogo } from '../ui/CompanyLogo';
import { useLanguage } from '../../context/LanguageContext';

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

/** The Companies record's amount carries no currency; shown in dollars, as the dashboard's Total Invested is. */
const DASHBOARD_CURRENCY = 'USD';
/** Rows shown before "Show all". */
const FIRST_ROWS = 8;
/** Soft pastel slices for the allocation donut (same family as the report charts). */
const SLICES = ['#818cf8', '#34d399', '#fbbf24', '#a78bfa', '#38bdf8', '#fb7185'];
const OTHER_SLICE = '#e5e7eb';

type Filter = 'all' | PerfState;

/**
 * Company-wise investment performance on the investor's portfolio overview:
 * invested, current value and profit / loss per company, the allocation of the
 * amount invested and how many companies have a valuation. Maths in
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
  const [expanded, setExpanded] = useState(false);

  const rows = useMemo(() => companyPerformance(investments, companies), [investments, companies]);
  const totals = useMemo(() => perfTotals(rows), [rows]);
  const count = (s: PerfState) => rows.filter(r => perfState(r) === s).length;
  const shown = filter === 'all' ? rows : rows.filter(r => perfState(r) === filter);
  const visible = expanded ? shown : shown.slice(0, FIRST_ROWS);
  const valuedCount = rows.filter(r => r.gain !== null).length;

  const cur = (c: string) => c || DASHBOARD_CURRENCY;
  const money = (n: number | null, currency: string) => (n === null ? '—' : formatAmount(n, cur(currency), locale));
  const signed = (n: number, currency: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), currency)}`;
  const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
  const dateText = (d: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  // Allocation: the amount invested per company in the most-used display currency (never mixed).
  const allocation = useMemo(() => {
    const byCur = new Map<string, CompanyPerformance[]>();
    for (const r of rows) if (r.invested !== null && r.invested > 0) byCur.set(cur(r.currency), [...(byCur.get(cur(r.currency)) ?? []), r]);
    const [currency, list] = [...byCur.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [DASHBOARD_CURRENCY, []];
    const sorted = [...list].sort((a, b) => (b.invested ?? 0) - (a.invested ?? 0));
    const total = sorted.reduce((s, r) => s + (r.invested ?? 0), 0);
    const top = sorted.slice(0, SLICES.length - 1);
    const rest = sorted.slice(SLICES.length - 1).reduce((s, r) => s + (r.invested ?? 0), 0);
    const slices = top.map((r, i) => ({ name: r.companyName || '—', value: r.invested ?? 0, color: SLICES[i] }));
    if (rest > 0) slices.push({ name: `${cp.other} (${sorted.length - top.length})`, value: rest, color: OTHER_SLICE });
    return { currency, total, slices, others: byCur.size - 1 };
  }, [rows, cp.other]);
  const maxInvested = Math.max(1, ...rows.filter(r => cur(r.currency) === allocation.currency).map(r => r.invested ?? 0));

  const chips: Array<[Filter, string, number, string]> = [
    ['all', cp.all, rows.length, ''],
    ['profit', cp.inProfit, count('profit'), 'bg-emerald-500'],
    ['loss', cp.inLoss, count('loss'), 'bg-rose-500'],
    ['unvalued', cp.notValued, count('unvalued'), 'bg-amber-400'],
  ];
  const th = 'text-left text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-2.5 whitespace-nowrap';

  return (
    <section className={cn(CARD, 'overflow-hidden')}>
      <header className="px-5 sm:px-6 pt-5 pb-4 flex flex-wrap items-start gap-3 bg-gradient-to-r from-indigo-50 via-sky-50/70 to-emerald-50/60">
        <div className="mr-auto min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-gray-900">{cp.title}</h2>
            <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{rows.length}</span>
          </div>
          <p className="text-xs text-gray-500 mt-1">{cp.subtitle}</p>
        </div>
        <Link to="/investments" className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-white ring-1 ring-gray-200 hover:ring-gray-400 text-xs font-semibold text-gray-800 shadow-sm transition-colors">
          {cp.openInvestments} <ArrowUpRight size={13} />
        </Link>
      </header>

      {failed && <p role="alert" className="mx-5 sm:mx-6 mb-3 text-xs text-amber-800 bg-amber-50 ring-1 ring-amber-100 rounded-xl px-3.5 py-2.5">{cp.investmentsFailed}</p>}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem] border-t border-gray-100">
        {/* Ranked list */}
        <div className="min-w-0">
          <div className="px-5 sm:px-6 py-3">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-gray-100 p-1" role="group" aria-label={cp.title}>
              {chips.map(([id, label, n, dot]) => (
                <button key={id} type="button" onClick={() => { setFilter(id); setExpanded(false); }} aria-pressed={filter === id}
                  className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors',
                    filter === id ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-900')}>
                  {dot && <span className={cn('w-1.5 h-1.5 rounded-full', dot)} />}{label}<span className="tabular-nums text-gray-400">{n}</span>
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="divide-y divide-gray-100 border-t border-gray-100">
              {[1, 2, 3, 4].map(i => <div key={i} className="px-6 py-4 flex gap-4 animate-pulse"><div className="w-9 h-9 bg-gray-100 rounded-xl" /><div className="flex-1 space-y-2 mt-1"><div className="h-3.5 w-40 bg-gray-100 rounded" /><div className="h-2.5 w-24 bg-gray-100 rounded" /></div></div>)}
            </div>
          ) : shown.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-14 border-t border-gray-100">{rows.length ? cp.noneInFilter : cp.empty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead>
                  <tr className="bg-gray-50/80 border-y border-gray-100">
                    <th className={cn(th, 'pl-5 sm:pl-6')}>{cp.colCompany}</th>
                    <th className={cn(th, 'w-44')}>{cp.invested}</th>
                    <th className={cn(th, 'text-right')}>{cp.currentValue}</th>
                    <th className={cn(th, 'text-right')}>{cp.profitLoss}</th>
                    <th className={th}>{cp.colReturn}</th>
                    <th className={cn(th, 'pr-5 sm:pr-6')}>{cp.colValuedOn}</th>
                  </tr>
                </thead>
                <tbody>{visible.map(renderRow)}</tbody>
              </table>
            </div>
          )}

          {!loading && shown.length > FIRST_ROWS && (
            <button type="button" onClick={() => setExpanded(v => !v)}
              className="w-full flex items-center justify-center gap-1.5 py-3 border-t border-gray-100 text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-50/70 transition-colors">
              {expanded ? cp.showLess : cp.showAll.replace('{n}', String(shown.length))}
              <ChevronDown size={14} className={cn('transition-transform', expanded && 'rotate-180')} />
            </button>
          )}
        </div>

        {/* Side panel: allocation + valuation coverage */}
        <aside className="border-t xl:border-t-0 xl:border-l border-gray-100 bg-gradient-to-b from-violet-50/80 via-indigo-50/40 to-white p-5 sm:p-6 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-gray-900">{cp.allocation}</h3>
            <p className="text-[11px] text-gray-500 mt-0.5">{cp.allocationSub}</p>
            {loading ? (
              <div className="mt-4 mx-auto w-40 h-40 rounded-full border-[14px] border-gray-100 animate-pulse" />
            ) : allocation.slices.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">{cp.empty}</p>
            ) : (
              <>
                <div className="relative mx-auto mt-3 w-44 h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={allocation.slices} dataKey="value" nameKey="name" innerRadius={58} outerRadius={80} paddingAngle={2} cornerRadius={4} strokeWidth={0} isAnimationActive={false}>
                        {allocation.slices.map(s => <Cell key={s.name} fill={s.color} />)}
                      </Pie>
                      <Tooltip formatter={(v) => [typeof v === 'number' ? money(v, allocation.currency) : '—', cp.invested]}
                        contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 10px 30px -12px rgba(0,0,0,0.25)', fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-lg font-bold text-gray-900 tabular-nums">{money(allocation.total, allocation.currency)}</span>
                    <span className="text-[10px] text-gray-500">{cp.invested}</span>
                  </div>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {allocation.slices.map(s => (
                    <li key={s.name} className="flex items-center gap-2 text-xs">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="flex-1 min-w-0 truncate text-gray-600">{s.name}</span>
                      <span className="tabular-nums font-semibold text-gray-900">{((s.value / allocation.total) * 100).toFixed(0)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="pt-5 border-t border-gray-100">
            <h3 className="text-sm font-bold text-gray-900">{cp.coverage}</h3>
            <p className="text-[11px] text-gray-500 mt-0.5">{cp.coverageText.replace('{n}', String(valuedCount)).replace('{total}', String(rows.length))}</p>
            <div className="mt-3 h-2 rounded-full bg-white ring-1 ring-gray-100 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-all" style={{ width: `${rows.length ? (valuedCount / rows.length) * 100 : 0}%` }} />
            </div>
            {totals.length > 0 ? (
              <div className="mt-4 space-y-3">
                {totals.map(tt => (
                  <div key={tt.currency || '-'} className="rounded-2xl bg-white ring-1 ring-gray-100 p-3.5">
                    <p className="text-[11px] font-semibold text-gray-500">{cp.valuedTotals} · {cp.ofValued.replace('{n}', String(tt.companies))}</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div><p className="text-sm font-bold tabular-nums text-gray-900">{money(tt.invested, tt.currency)}</p><p className="text-[10px] text-gray-500">{cp.invested}</p></div>
                      <div><p className="text-sm font-bold tabular-nums text-gray-900">{money(tt.value, tt.currency)}</p><p className="text-[10px] text-gray-500">{cp.currentValue}</p></div>
                    </div>
                    <p className={cn('mt-2 text-sm font-bold tabular-nums', tt.gain > 0 ? 'text-emerald-600' : tt.gain < 0 ? 'text-rose-600' : 'text-gray-900')}>
                      {signed(tt.gain, tt.currency)}{tt.gainPct !== null && <span className="text-xs font-semibold ml-1.5">{pct(tt.gainPct)}</span>}
                      <span className="block text-[10px] font-normal text-gray-500">{cp.profitLoss}{tt.returned > 0 ? ` · ${cp.plusReturned.replace('{amount}', money(tt.returned, tt.currency))}` : ''}</span>
                    </p>
                  </div>
                ))}
              </div>
            ) : !loading && (
              <div className="mt-4 rounded-2xl bg-white ring-1 ring-gray-100 p-3.5">
                <p className="text-[11px] text-gray-500 leading-relaxed">{cp.notValuedHint}</p>
                <Link to="/investments" className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                  <Plus size={12} /> {cp.recordValuation}
                </Link>
              </div>
            )}
          </div>
        </aside>
      </div>

      <p className="px-5 sm:px-6 py-3.5 border-t border-gray-100 flex items-start gap-1.5 text-[11px] text-gray-400">
        <Info size={12} className="mt-0.5 flex-shrink-0" />{cp.method}
      </p>
    </section>
  );

  function renderRow(r: CompanyPerformance) {
    const state = perfState(r);
    const up = state === 'profit', down = state === 'loss';
    // Return bar: value as a share of invested — the tick at 1/3 marks break-even, capped at 3×.
    const ratio = r.multiple !== null ? Math.min(r.multiple, 3) / 3 : 0;
    const share = r.invested !== null && cur(r.currency) === allocation.currency ? r.invested / maxInvested : 0;
    return (
      <tr key={r.key} className="group border-t border-gray-100 first:border-t-0 hover:bg-gray-50/70 transition-colors">
        <td className="pl-5 sm:pl-6 px-3 py-3">
          <Link to={r.companyId ? `/portfolio/${r.companyId}` : '/investments'} className="flex items-center gap-3 min-w-0">
            <CompanyLogo name={r.companyName || '?'} website={websiteFor(r.companyId)} logoUrl={logoFor(r.companyName)} size={9} className="rounded-xl" />
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 truncate group-hover:text-indigo-600">{r.companyName || '—'}</p>
              <p className="text-[11px] text-gray-400 truncate">
                {r.investedSource === 'company' ? cp.fromCompanyRecord : cp.rounds.replace('{n}', String(r.rounds))}{r.currency ? ` · ${r.currency}` : ''}
              </p>
            </div>
          </Link>
        </td>
        <td className="px-3 py-3">
          <p className="font-bold text-gray-900 tabular-nums">{money(r.invested, r.currency)}</p>
          {share > 0 && <div className="mt-1.5 h-1 w-32 rounded-full bg-gray-100 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-violet-400" style={{ width: `${share * 100}%` }} /></div>}
        </td>
        {r.gain === null ? (
          <td colSpan={4} className="px-3 py-3 pr-5 sm:pr-6">
            <span title={cp.notValuedHint}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 ring-1 ring-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-700">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              {r.unvalued > 0 && r.rounds > r.unvalued ? cp.partlyValued.replace('{n}', String(r.unvalued)) : cp.notValued}
            </span>
          </td>
        ) : (
          <>
            <td className="px-3 py-3 text-right tabular-nums">
              <span className="font-bold text-gray-900">{money(r.currentValue, r.currency)}</span>
              {r.realized !== null && <p className="text-[11px] text-gray-400">{cp.plusReturned.replace('{amount}', money(r.realized, r.currency))}</p>}
            </td>
            <td className={cn('px-3 py-3 text-right font-bold tabular-nums', up ? 'text-emerald-600' : down ? 'text-rose-600' : 'text-gray-500')}>
              {signed(r.gain, r.currency)}
            </td>
            <td className="px-3 py-3">
              <div className="flex items-center gap-2.5">
                <span className={cn('inline-flex items-center gap-0.5 min-w-[4.5rem] justify-center rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                  up ? 'bg-emerald-50 text-emerald-700' : down ? 'bg-rose-50 text-rose-700' : 'bg-gray-100 text-gray-600')}>
                  {up ? <ArrowUpRight size={12} /> : down ? <ArrowDownRight size={12} /> : <Minus size={12} />}{r.gainPct !== null ? pct(r.gainPct) : '—'}
                </span>
                <span className="relative w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden" title={r.multiple !== null ? `${r.multiple.toFixed(2)}×` : undefined}>
                  <span className={cn('absolute inset-y-0 left-0 rounded-full', up ? 'bg-emerald-300' : down ? 'bg-rose-300' : 'bg-gray-300')} style={{ width: `${ratio * 100}%` }} />
                  <span className="absolute inset-y-0 w-px bg-gray-400" style={{ left: `${100 / 3}%` }} aria-hidden />
                </span>
              </div>
            </td>
            <td className="px-3 py-3 pr-5 sm:pr-6 text-gray-600 whitespace-nowrap">{dateText(r.valueAsOf) || '—'}</td>
          </>
        )}
      </tr>
    );
  }
}
