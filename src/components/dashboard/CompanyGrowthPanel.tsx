import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, BarChart3, Info, Minus, TrendingDown, TrendingUp, X } from 'lucide-react';
import { Bar, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '../../lib/cn';
import { growthSeries, metricsWithData, rangeChange, type GrowthPoint } from '../../lib/companyGrowth';
import { perfState, type CompanyPerformance } from '../../lib/companyPerformance';
import type { FinanceReport, MetricKey } from '../../lib/financeReports';
import { formatAmount } from '../../lib/investmentCalc';
import { useLanguage } from '../../context/LanguageContext';
import { CompanyLogo } from '../ui/CompanyLogo';

const UP = '#34d399';
const DOWN = '#fb7185';
const FLAT = '#c4b8fa';
type Range = 4 | 8 | 0;

const OPEN_MS = 480;
const CLOSE_MS = 320;
const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A company's growth, period by period, from the finance updates its founder
 * shared — opened from a row of Company performance. Each candle runs from the
 * previous reported value to this one (green up, red down); accepted versions
 * are solid, ones still awaiting review lighter. Maths in lib/companyGrowth.ts.
 *
 * `origin` is the row that was clicked: the pop-up grows out of it and shrinks
 * back into it on close (plain fade / zoom when there is no row, none at all
 * with reduced motion).
 */
export default function CompanyGrowthPanel({ row, reports, logoUrl, website, origin, onClose }: {
  row: CompanyPerformance; reports: FinanceReport[]; logoUrl?: string; website?: string; origin?: HTMLElement | null; onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const cp = t.companyPerformance;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';

  const METRIC_LABELS: Array<[MetricKey, string]> = [
    ['revenue', cp.mRevenue], ['netProfit', cp.mNetProfit], ['cash', cp.mCash], ['customers', cp.mCustomers], ['arr', cp.mArr],
  ];
  const available = metricsWithData(reports, METRIC_LABELS.map(([k]) => k));
  const [metric, setMetric] = useState<MetricKey>(available[0] ?? 'revenue');
  const [range, setRange] = useState<Range>(8);

  const asideRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);

  /** The transform that lays the pop-up exactly over the clicked row (transform-origin: top left). */
  const overOrigin = useCallback((aside: HTMLElement): string => {
    const o = origin?.isConnected ? origin.getBoundingClientRect() : null;
    const f = aside.getBoundingClientRect();
    if (!o || !o.width || !o.height || !f.width || !f.height) return 'translateY(24px) scale(0.94)';
    return `translate(${o.left - f.left}px, ${o.top - f.top}px) scale(${o.width / f.width}, ${o.height / f.height})`;
  }, [origin]);

  const stopAnimations = (aside: HTMLElement) => {
    aside.getAnimations().forEach(a => a.cancel());
    Array.from(aside.children).forEach(c => c.getAnimations().forEach(a => a.cancel()));
    backdropRef.current?.getAnimations().forEach(a => a.cancel());
  };

  // Open: grow out of the row, then fade the content in.
  useLayoutEffect(() => {
    const aside = asideRef.current;
    if (!aside?.animate || reducedMotion()) return;
    stopAnimations(aside);
    const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    aside.animate([{ transform: overOrigin(aside), opacity: 0.35 }, { opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }], { duration: OPEN_MS, easing });
    Array.from(aside.children).forEach(c => c.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: OPEN_MS, easing }));
    backdropRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.7, easing: 'ease-out' });
    return () => stopAnimations(aside);
  }, [overOrigin]);

  // Close: fade the content, shrink back into the row, then unmount.
  const close = useCallback(() => {
    const aside = asideRef.current;
    if (closing.current) return;
    if (!aside?.animate || reducedMotion()) { onClose(); return; }
    closing.current = true;
    stopAnimations(aside);
    const easing = 'cubic-bezier(0.4, 0, 0.2, 1)';
    const opts = { duration: CLOSE_MS, easing, fill: 'forwards' as const };
    Array.from(aside.children).forEach(c => c.animate([{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], opts));
    backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    const shrink = aside.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.75 }, { transform: overOrigin(aside), opacity: 0 }], opts);
    shrink.onfinish = () => onClose();
    shrink.oncancel = () => { closing.current = false; };
  }, [onClose, overOrigin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const series = useMemo(() => growthSeries(reports, metric, locale), [reports, metric, locale]);
  const points = range ? series.points.slice(-range) : series.points;
  const latest = points[points.length - 1] ?? null;
  const overRange = rangeChange(points);
  const isCount = metric === 'customers';
  const fmt = (n: number) => (isCount ? new Intl.NumberFormat(locale).format(n) : formatAmount(n, series.currency || 'USD', locale));
  const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
  const money = (n: number | null, c: string) => (n === null ? '—' : formatAmount(n, c || 'USD', locale));

  const data = points.map(p => ({
    ...p,
    // Floating bar from the previous value to this one; the first period is a thin mark at its value.
    candle: [Math.min(p.prev ?? p.value, p.value), Math.max(p.prev ?? p.value, p.value)] as [number, number],
  }));
  const values = points.flatMap(p => [p.value, p.prev ?? p.value]);
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1;
  const domain: [number, number] = values.length ? [lo - pad, hi + pad] : [0, 1];

  const state = perfState(row);
  const invest: Array<{ label: string; value: string; tone?: string; icon?: React.ReactNode }> = [
    { label: cp.invested, value: money(row.invested, row.currency) },
    { label: cp.currentValue, value: row.currentValue !== null ? money(row.currentValue, row.currency) : cp.notValued, tone: row.currentValue === null ? 'text-gray-400 text-sm' : '' },
    {
      label: cp.profitLoss, value: row.gain !== null ? `${row.gain > 0 ? '+' : row.gain < 0 ? '−' : ''}${money(Math.abs(row.gain), row.currency)}` : '—',
      tone: state === 'profit' ? 'text-emerald-600' : state === 'loss' ? 'text-rose-600' : 'text-gray-400',
      icon: state === 'profit' ? <TrendingUp size={14} /> : state === 'loss' ? <TrendingDown size={14} /> : null,
    },
    { label: cp.colReturn, value: row.gainPct !== null ? pct(row.gainPct) : '—', tone: state === 'profit' ? 'text-emerald-600' : state === 'loss' ? 'text-rose-600' : 'text-gray-400' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-6" role="dialog" aria-modal="true" aria-label={`${row.companyName} — ${cp.growthTitle}`}>
      <button ref={backdropRef} type="button" aria-label={cp.close} onClick={close} className="absolute inset-0 bg-gray-900/30 backdrop-blur-[2px] cursor-default" />
      <aside ref={asideRef} style={{ transformOrigin: 'top left' }} className="relative w-full max-w-3xl h-full sm:h-auto sm:max-h-[90vh] overflow-y-auto bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <header className="sticky top-0 z-10 bg-gradient-to-r from-violet-50/90 to-white/95 backdrop-blur px-5 sm:px-6 py-4 border-b border-gray-100 flex items-center gap-3">
          <CompanyLogo name={row.companyName || '?'} website={website} logoUrl={logoUrl} size={10} className="rounded-xl" />
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-bold text-gray-900 truncate">{row.companyName || '—'}</h2>
            <p className="text-[11px] text-gray-500 truncate">{cp.growthSub}</p>
          </div>
          <button type="button" onClick={close} aria-label={cp.close} className="w-9 h-9 rounded-full hover:bg-white ring-1 ring-transparent hover:ring-gray-200 flex items-center justify-center text-gray-600">
            <X size={17} />
          </button>
        </header>

        <div className="p-5 sm:p-6 space-y-5">
          {reports.length === 0 ? (
            <div className="rounded-3xl bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 px-6 py-12 text-center">
              <span className="w-12 h-12 mx-auto rounded-2xl bg-white text-violet-500 ring-1 ring-violet-100 flex items-center justify-center"><BarChart3 size={20} /></span>
              <p className="mt-3 text-sm font-semibold text-gray-900">{cp.noUpdatesTitle}</p>
              <p className="mt-1 text-xs text-gray-500 max-w-sm mx-auto leading-relaxed">{cp.noUpdatesHint}</p>
            </div>
          ) : (
            <>
              {/* Metric + range */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-gray-100 p-1" role="group" aria-label={cp.growthTitle}>
                  {METRIC_LABELS.map(([key, label]) => (
                    <button key={key} type="button" onClick={() => setMetric(key)} aria-pressed={metric === key} disabled={!available.includes(key)}
                      className={cn('px-3 py-1.5 rounded-full text-xs font-semibold transition-colors disabled:opacity-35 disabled:cursor-not-allowed',
                        metric === key ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-900')}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="ml-auto inline-flex items-center gap-1" role="group">
                  {([[4, cp.rangeLast4], [8, cp.rangeLast8], [0, cp.rangeAll]] as const).map(([r, label]) => (
                    <button key={r} type="button" onClick={() => setRange(r)} aria-pressed={range === r}
                      className={cn('px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors',
                        range === r ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900')}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Latest figure, stock-ticker style */}
              {latest ? (
                <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{latest.label}</p>
                    <p className="text-3xl font-bold tracking-tight tabular-nums text-gray-900">{fmt(latest.value)}</p>
                  </div>
                  <ChangeBadge change={latest.change} up={latest.up} text={latest.prev === null ? cp.firstPeriod : cp.vsPrevious} pct={pct} />
                  <p className="ml-auto text-[11px] text-gray-400">
                    {cp.periodsShown.replace('{n}', String(points.length)).replace('{frequency}', series.frequency)}{series.currency && !isCount ? ` · ${series.currency}` : ''}
                  </p>
                </div>
              ) : <p className="text-sm text-gray-500 py-6 text-center">{cp.noMetric}</p>}

              {/* Candle chart */}
              {points.length > 0 && (
                <div className="rounded-3xl ring-1 ring-gray-100 bg-gradient-to-b from-white to-violet-50/30 p-3 sm:p-4">
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={data} margin={{ top: 12, right: 8, bottom: 4, left: 8 }}>
                        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#e5e7eb' }} tick={{ fontSize: 11, fill: '#6b7280' }} interval="preserveStartEnd" minTickGap={8} />
                        <YAxis orientation="right" domain={domain} tickLine={false} axisLine={false} width={72}
                          tick={{ fontSize: 11, fill: '#6b7280' }} tickFormatter={(v: number) => (isCount ? new Intl.NumberFormat(locale, { notation: 'compact' }).format(v) : formatAmount(v, series.currency || 'USD', locale))} />
                        <Tooltip cursor={{ fill: 'rgba(139,124,246,0.06)' }} content={<CandleTip fmt={fmt} pct={pct} t={cp} />} />
                        <Bar dataKey="candle" barSize={18} radius={4} minPointSize={3} isAnimationActive={false}>
                          {data.map(d => <Cell key={d.key} fill={d.up === null ? FLAT : d.up ? UP : DOWN} fillOpacity={d.accepted ? 1 : 0.45} />)}
                        </Bar>
                        <Line type="linear" dataKey="value" stroke="#c4b8fa" strokeWidth={1.5} dot={false} activeDot={false} isAnimationActive={false} />
                        {latest && (
                          <ReferenceLine y={latest.value} stroke={latest.up === false ? DOWN : latest.up ? UP : FLAT} strokeDasharray="4 4"
                            label={{ value: fmt(latest.value), position: 'insideTopRight', fontSize: 10, fontWeight: 700, fill: '#374151' }} />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-2 px-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                    <span className="text-gray-500">{cp.rangeChange}:</span>
                    <span className={cn('font-bold tabular-nums', overRange === null ? 'text-gray-400' : overRange > 0 ? 'text-emerald-600' : overRange < 0 ? 'text-rose-600' : 'text-gray-600')}>
                      {overRange === null ? '—' : pct(overRange)}
                    </span>
                    <span className="ml-auto inline-flex items-center gap-3 text-gray-500">
                      <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: UP }} />{cp.accepted}</span>
                      <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm opacity-45" style={{ backgroundColor: UP }} />{cp.awaiting}</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Period list */}
              {points.length > 0 && (
                <ul className="divide-y divide-gray-100 rounded-2xl ring-1 ring-gray-100 overflow-hidden">
                  {[...points].reverse().map(p => (
                    <li key={p.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <span className="w-20 text-xs font-semibold text-gray-600">{p.label}</span>
                      <span className="flex-1 font-bold tabular-nums text-gray-900">{fmt(p.value)}</span>
                      {!p.accepted && <span className="text-[10px] font-medium text-orange-700 bg-orange-50 ring-1 ring-orange-100 rounded-full px-2 py-0.5">{cp.awaiting}</span>}
                      <ChangeBadge change={p.change} up={p.up} pct={pct} compact />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {/* Investment snapshot */}
          <section className="rounded-3xl bg-gray-50/80 ring-1 ring-gray-100 p-4">
            <h3 className="text-xs font-bold text-gray-900">{cp.investment}</h3>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {invest.map(i => (
                <div key={i.label} className="min-w-0">
                  <p className={cn('inline-flex items-center gap-1 text-base font-bold tabular-nums truncate', i.tone || 'text-gray-900')}>{i.icon}{i.value}</p>
                  <p className="text-[11px] text-gray-500 truncate">{i.label}</p>
                </div>
              ))}
            </div>
            {row.currentValue !== null && row.valueAsOf && (
              <p className="mt-2 text-[11px] text-gray-400">{cp.colValuedOn}: {new Date(`${row.valueAsOf}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
            )}
          </section>

          {row.companyId && (
            <div className="flex flex-wrap gap-2">
              <Link to={`/portfolio/${row.companyId}?tab=finance`} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold">
                <BarChart3 size={14} /> {cp.openFinance}
              </Link>
              <Link to={`/portfolio/${row.companyId}`} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 text-sm font-semibold text-gray-800">
                {cp.openCompany} <ArrowUpRight size={14} />
              </Link>
            </div>
          )}

          <p className="flex items-start gap-1.5 text-[11px] text-gray-400"><Info size={12} className="mt-0.5 flex-shrink-0" />{cp.growthMethod}</p>
        </div>
      </aside>
    </div>
  );
}

/** ▲ +4.3 % / ▼ −2.1 % — green up, red down, grey when there is nothing to compare. */
export function ChangeBadge({ change, up, pct, text, compact = false }: {
  change: number | null; up: boolean | null; pct: (n: number) => string; text?: string; compact?: boolean;
}) {
  const tone = up === true ? 'bg-emerald-50 text-emerald-700' : up === false ? 'bg-rose-50 text-rose-700' : 'bg-gray-100 text-gray-500';
  return (
    <span className={cn('inline-flex items-center gap-1.5', !compact && 'mb-1')}>
      <span className={cn('inline-flex items-center gap-0.5 rounded-full font-bold tabular-nums', compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs', tone)}>
        {up === true ? <ArrowUpRight size={compact ? 10 : 12} /> : up === false ? <ArrowDownRight size={compact ? 10 : 12} /> : <Minus size={compact ? 10 : 12} />}
        {change === null ? '—' : pct(change)}
      </span>
      {text && <span className="text-[11px] text-gray-500">{text}</span>}
    </span>
  );
}

function CandleTip({ active, payload, fmt, pct, t }: {
  active?: boolean; payload?: Array<{ payload: GrowthPoint }>; fmt: (n: number) => string; pct: (n: number) => string;
  t: { vsPrevious: string; firstPeriod: string; awaiting: string; accepted: string };
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="bg-gray-900 text-white text-xs px-3 py-2 rounded-xl shadow-xl">
      <p className="font-semibold">{p.label}</p>
      <p className="mt-0.5 text-sm font-bold tabular-nums">{fmt(p.value)}</p>
      <p className={cn('tabular-nums', p.up === true ? 'text-emerald-300' : p.up === false ? 'text-rose-300' : 'text-gray-400')}>
        {p.change === null ? t.firstPeriod : `${pct(p.change)} ${t.vsPrevious}`}
      </p>
      <p className="text-[10px] text-gray-400 mt-0.5">{p.accepted ? t.accepted : t.awaiting}</p>
    </div>
  );
}
