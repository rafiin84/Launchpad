import { useMemo, useState } from 'react';
import { CalendarDays, Info } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '../../lib/cn';
import {
  companySeries, firstActivity, granularityFor, mainCurrency, pointLabel, portfolioSeries, rangeStart, timePoints, valueKpis,
  type Range, type SeriesPoint, type ValueInvestment,
} from '../../lib/portfolioValue';
import type { PMText } from './portfolioText';
import { tileTone } from '../ui/tones';

const RANGES: Range[] = ['1Q', '1Y', '2Y', 'All'];
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function money(n: number, currency: string, locale: string, compact = false): string {
  try {
    if (/^[A-Z]{3}$/.test(currency)) {
      const num = new Intl.NumberFormat(locale, compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(n);
      return `${num} ${currency}`;
    }
  } catch { /* below */ }
  return new Intl.NumberFormat(locale, compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(n);
}

function ValueChart({ title, span, data, tone, currency, locale, empty }: {
  title: string; span: string; data: Array<{ label: string; value: number | null }>; tone: 'peach' | 'lavender'; currency: string; locale: string; empty: string;
}) {
  const hasData = data.some(d => d.value !== null);
  return (
    <div className={cn('rounded-2xl p-5 min-w-0', tone === 'peach' ? 'bg-[#f8d6c6]' : 'bg-[#cfc5ef]')}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold text-gray-900">{title}</h3>
        <span className="text-[11px] font-semibold text-gray-700/80 tabular-nums whitespace-nowrap">{span}</span>
      </div>
      <div className="h-64 mt-3">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 10, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.55)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={6}
                tick={{ fontSize: 11, fill: '#3f3f46', fontWeight: 600 }} angle={-40} textAnchor="end" height={44} />
              <YAxis tickLine={false} axisLine={false} width={86} tick={{ fontSize: 11, fill: '#3f3f46', fontWeight: 600 }}
                tickFormatter={(v: number) => money(v, currency, locale, true)} />
              <Tooltip cursor={{ stroke: 'rgba(0,0,0,0.15)' }}
                formatter={(v) => [typeof v === 'number' ? money(v, currency, locale) : '—', title]}
                contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 10px 30px -12px rgba(0,0,0,0.25)', fontSize: 12 }} />
              <Line type="linear" dataKey="value" stroke="#2f2f33" strokeWidth={2.5} connectNulls
                dot={{ r: 5, fill: '#fff', stroke: '#2f2f33', strokeWidth: 2 }} activeDot={{ r: 6, fill: '#fff', stroke: '#2f2f33', strokeWidth: 2.5 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-sm text-gray-700/70 text-center px-6">{empty}</div>
        )}
      </div>
    </div>
  );
}

/**
 * "Investments overview": range presets / dates, the portfolio and company
 * valuation charts and the headline figures, all from the investments passed in
 * (already narrowed by the page's filters). Maths in lib/portfolioValue.ts.
 */
export default function PortfolioValueOverview({ investments, companies, loading, failed, t, locale }: {
  investments: ValueInvestment[]; companies: number; loading: boolean; failed: boolean; t: PMText; locale: string;
}) {
  const today = todayKey();
  const [range, setRange] = useState<Range>('All');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [currencyPick, setCurrencyPick] = useState('');

  const currencies = useMemo(() => [...new Set(investments.filter(i => i.status !== 'Cancelled' && i.currency).map(i => i.currency))].sort(), [investments]);
  const currency = currencyPick && currencies.includes(currencyPick) ? currencyPick : mainCurrency(investments);
  const end = customEnd || today;
  const start = customStart || rangeStart(range, end, firstActivity(investments.filter(i => i.currency === currency)));

  const view = useMemo(() => {
    const g = granularityFor(start, end);
    const points = timePoints(start, end, g);
    const label = (s: SeriesPoint) => ({ label: pointLabel(s.date, g, locale), value: s.value });
    return {
      portfolio: portfolioSeries(investments, currency, points).map(label),
      company: companySeries(investments, currency, points).map(label),
      kpis: valueKpis(investments, currency, end),
      span: start.slice(0, 4) === end.slice(0, 4) ? end.slice(0, 4) : `${start.slice(0, 4)}–${end.slice(0, 4)}`,
    };
  }, [investments, currency, start, end, locale]);

  const k = view.kpis;
  const pct = (v: number | null) => (v === null ? null : `${v.toFixed(2)}%`);
  const amt = (v: number | null) => (v === null ? null : money(v, currency, locale));
  const tiles: Array<{ label: string; value: string | null; wide?: boolean }> = [
    { label: t.pvKpiCompanies, value: String(companies) },
    { label: t.pvKpiUnrealisedIrr, value: pct(k.unrealisedIrrPct) },
    { label: t.pvKpiRealisedIrr, value: pct(k.realisedIrrPct) },
    { label: t.pvKpiInvested, value: amt(k.totalInvested), wide: true },
    { label: t.pvKpiProceeds, value: amt(k.totalProceeds), wide: true },
    { label: t.pvKpiValuation, value: amt(k.portfolioValuation), wide: true },
  ];

  const presetActive = !customStart && !customEnd;

  return (
    <section className="bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] overflow-hidden">
      <header className="px-5 sm:px-7 py-4 border-b border-gray-100">
        <h2 className="text-sm font-bold text-gray-900">{t.pvOverview}</h2>
      </header>
      <div className="p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1" role="group" aria-label={t.pvOverview}>
            {RANGES.map(r => (
              <button key={r} type="button" onClick={() => { setRange(r); setCustomStart(''); setCustomEnd(''); }} aria-pressed={presetActive && range === r}
                className={cn('min-w-12 px-3.5 py-1.5 rounded-full text-sm transition-colors',
                  presetActive && range === r ? 'bg-white ring-1 ring-gray-200 shadow-sm font-bold text-gray-900' : 'text-gray-500 hover:text-gray-900')}>
                {r === 'All' ? t.pvRangeAll : r}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {currencies.length > 1 && (
              <select value={currency} onChange={e => setCurrencyPick(e.target.value)} aria-label={t.pvCurrency}
                className="h-10 rounded-xl bg-gray-100 border-0 px-3 text-sm font-medium text-gray-800 outline-none focus:ring-2 focus:ring-gray-200">
                {currencies.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            {([[t.pvStart, customStart, setCustomStart, start], [t.pvEnd, customEnd, setCustomEnd, end]] as const).map(([label, value, set, shown]) => (
              <label key={label} className="relative">
                <span className="sr-only">{label}</span>
                <CalendarDays size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-800" />
                {/* Shown as a labelled text box until used, then a date picker — a native date box can't show "Start date". */}
                <input type={value ? 'date' : 'text'} placeholder={label} value={value} max={label === t.pvStart ? end : today}
                  onFocus={e => { e.currentTarget.type = 'date'; }} onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = 'text'; }}
                  onChange={e => set(e.target.value)} title={label}
                  className={cn('h-10 w-44 rounded-xl bg-gray-100 border-0 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-gray-200', value ? 'text-gray-900 font-medium' : 'text-gray-500 placeholder:text-gray-500')}
                  aria-label={`${label}${value ? '' : ` (${shown})`}`} />
              </label>
            ))}
          </div>
        </div>

        {failed && <p role="alert" className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3.5 py-2.5">{t.pvInvestmentsFailed}</p>}

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">{[0, 1].map(i => <div key={i} className="h-80 rounded-2xl bg-gray-100 animate-pulse" />)}</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ValueChart title={t.pvPortfolioValuation} span={view.span} data={view.portfolio} tone="peach" currency={currency} locale={locale} empty={t.pvNoChartData} />
            <ValueChart title={t.pvCompanyValuation} span={view.span} data={view.company} tone="lavender" currency={currency} locale={locale} empty={t.pvNoChartData} />
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          {tiles.map((tile, i) => (
            <div key={tile.label} className={cn('rounded-2xl px-4 py-3.5 min-w-[8.5rem]', tile.wide ? 'flex-[2_1_14rem]' : 'flex-[1_1_8.5rem]', tileTone(i))}
              title={tile.value === null ? t.pvUnavailable : undefined}>
              <p className={cn('text-2xl font-bold tabular-nums tracking-tight break-words', tile.value === null ? 'text-gray-300' : 'text-gray-900')}>
                {loading ? <span className="inline-block h-7 w-24 bg-white/80 rounded animate-pulse align-middle" /> : tile.value ?? '—'}
              </p>
              <p className="mt-1 text-sm text-gray-500">{tile.label}</p>
            </div>
          ))}
        </div>

        {k.otherCurrency > 0 && currencies.length > 1 && <p className="text-xs text-gray-500">{t.pvOtherCurrency.replace('{n}', String(k.otherCurrency))}</p>}
        <p className="flex items-start gap-1.5 text-[11px] text-gray-400"><Info size={12} className="mt-0.5 flex-shrink-0" />{t.pvMethod}</p>
      </div>
    </section>
  );
}
