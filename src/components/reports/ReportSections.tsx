import { Building2, Layers, TrendingUp } from 'lucide-react';
import { formatDate, formatPercent } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import type { Report } from '../../lib/reportAnalytics';
import { AreaSpark, DonutChart } from './ReportCharts';
import {
  CapitalLadder, CapitalTreemap, DeploymentChart, Leaderboard, MoicGauge, RunwayRing, type Datum,
} from './ReportVisuals';
import { Card, Pill } from './reportUi';
import { BAND_STYLE, FILLS, runwayBand, type RunwayBand } from './reportTheme';
import { moneyFullOf, moneyOf, plainNumber, type RepText } from './reportText';

interface P { report: Report; t: RepText; locale: string }

const PANEL = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] break-inside-avoid';
const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-500';

const hasMetrics = (c: Report['companies'][number]) => [c.revenue, c.growthPct, c.burn, c.runwayMonths].some(v => v !== null);

const toData = (buckets: Report['activity']['byYear']): Datum[] =>
  buckets.map(b => ({ label: b.label, value: b.funded, count: b.count }));

const empty = <p className="text-sm text-gray-500">—</p>;

/** Year buckets come back in calendar order; the biggest and the average describe the pace. */
function paceOf(years: Datum[]) {
  if (years.length === 0) return null;
  const best = years.reduce((a, b) => (b.value > a.value ? b : a));
  return { best, avg: years.reduce((s, d) => s + d.value, 0) / years.length };
}

// ─── Portfolio summary ──────────────────────────────────────────────────────

export function SummarySection({ report, t, locale }: P) {
  const money = moneyOf(report, locale);
  const full = moneyFullOf(report, locale);
  const s = report.summary;
  const dist: Datum[] = s.distribution.map(d => ({ label: d.label, value: d.invested, count: d.count }));
  const years = toData(report.activity.byYear);
  const pace = paceOf(years);
  const count = (n: number) => t.actCount.replace('{n}', String(n));
  const top = [...dist].sort((a, b) => b.value - a.value)[0];
  return (
    <div className="space-y-4">
      {/* Hero: the headline figure, the capital ladder, and where it sits */}
      <section className={cn(PANEL, 'overflow-hidden grid grid-cols-1 lg:grid-cols-12')}>
        <div className="lg:col-span-5 p-6 sm:p-7 lg:border-r border-gray-100 flex flex-col">
          <p className={EYEBROW}>{t.sumDeployed}</p>
          <p className="mt-2 text-4xl sm:text-5xl font-bold tracking-tight text-gray-900 tabular-nums" title={full(s.deployed)}>{money(s.deployed)}</p>
          <p className="mt-2 text-sm text-gray-500 leading-relaxed">
            {t.heroSentence.replace('{companies}', String(s.companies)).replace('{investments}', String(s.investments)).replace('{date}', formatDate(report.periodEnd, locale))}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-3.5 py-2.5 flex items-center gap-2.5">
              <Building2 size={15} className="text-gray-400" />
              <span className="text-lg font-bold text-gray-900 tabular-nums">{s.companies}</span>
              <span className="text-xs text-gray-500 truncate">{t.sumCompanies}</span>
            </div>
            <div className="rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-3.5 py-2.5 flex items-center gap-2.5">
              <Layers size={15} className="text-gray-400" />
              <span className="text-lg font-bold text-gray-900 tabular-nums">{s.investments}</span>
              <span className="text-xs text-gray-500 truncate">{t.sumInvestments}</span>
            </div>
          </div>
          <div className="mt-6 pt-5 border-t border-gray-100 flex-1">
            <p className={cn(EYEBROW, 'mb-3')}>{t.ladderTitle}</p>
            <CapitalLadder format={money} rows={[
              { label: t.sumCommitted, value: s.committed, fill: FILLS[3] },
              { label: t.sumTotalFunded, value: s.totalFunded, fill: FILLS[0] },
              { label: t.ladderRefunded, value: s.refunded, fill: FILLS[5] },
              { label: t.sumDeployed, value: s.deployed, fill: FILLS[4], strong: true },
            ]} />
          </div>
        </div>
        <div className="lg:col-span-7 p-6 sm:p-7 bg-gray-50/40">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <p className={EYEBROW}>{t.sumDistribution}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">{t.sumDistributionNote}</p>
            </div>
            {top && <p className="text-xs text-gray-600">{t.largestShare.replace('{label}', top.label)}</p>}
          </div>
          {dist.length === 0 ? empty : <CapitalTreemap data={dist} format={money} height={320} />}
        </div>
      </section>

      {/* Deployment over time */}
      <Card title={t.deployTitle} note={t.deployNote}
        action={pace && (
          <div className="hidden sm:flex items-center gap-2">
            <span className="rounded-full bg-gray-50 ring-1 ring-gray-100 px-3 py-1 text-[11px] text-gray-600">
              {t.deployBest}: <b className="text-gray-900">{pace.best.label}</b> · {money(pace.best.value)}
            </span>
            <span className="rounded-full bg-gray-50 ring-1 ring-gray-100 px-3 py-1 text-[11px] text-gray-600">
              {t.deployAvg}: <b className="text-gray-900">{money(pace.avg)}</b>
            </span>
          </div>
        )}>
        {years.length === 0 ? empty : (
          <>
            <DeploymentChart data={years} format={money} countLabel={count} cumulativeLabel={t.deployRunning} />
            <div className="mt-3 flex items-center gap-4 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-indigo-200" />{t.deployPerYear}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 rounded bg-violet-300" />{t.deployRunning}</span>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

// ─── Performance ────────────────────────────────────────────────────────────

export function PerformanceSection({ report, t, locale }: P) {
  const money = moneyOf(report, locale);
  const full = moneyFullOf(report, locale);
  const r = report.returns;
  const s = report.summary;
  const recorded = r.rows.some(x => x.realized !== null);
  const valued = r.rows.some(x => x.unrealized !== null);
  const scale = Math.max(0, ...r.rows.map(x => Math.max(x.funded ?? 0, (x.realized ?? 0) + (x.unrealized ?? 0))));
  const pct = (n: number) => `${scale > 0 ? (n / scale) * 100 : 0}%`;
  const stats = [
    { label: t.perfIrr, value: r.irrPct === null ? t.notAvailable : `${r.irrPct.toFixed(1)}%`, tone: r.irrPct === null ? '' : r.irrPct >= 0 ? 'text-emerald-600' : 'text-rose-600' },
    { label: t.perfRealized, value: recorded ? money(s.realized) : t.notAvailable, hint: recorded ? full(s.realized) : undefined },
    { label: t.perfPortfolioValue, value: valued ? money(s.portfolioValue) : t.notAvailable, hint: valued ? full(s.portfolioValue) : undefined },
  ];
  return (
    <div className="space-y-4">
      {/* Returns hero */}
      <section className={cn(PANEL, 'overflow-hidden grid grid-cols-1 lg:grid-cols-12')}>
        <div className="lg:col-span-4 p-6 sm:p-7 lg:border-r border-gray-100 flex flex-col justify-center">
          <p className={cn(EYEBROW, 'mb-2')}>{t.perfReturnsTitle}</p>
          <MoicGauge moic={r.moic} label={t.perfMoic} empty={t.notAvailable} />
        </div>
        <div className="lg:col-span-8 p-6 sm:p-7 flex flex-col justify-center">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-gray-100">
            {stats.map(st => (
              <div key={st.label} className="sm:px-5 first:sm:pl-0">
                <p className={EYEBROW}>{st.label}</p>
                <p className={cn('mt-2 text-3xl font-bold tracking-tight tabular-nums', st.value === t.notAvailable ? 'text-base text-gray-400 font-medium' : st.tone || 'text-gray-900')} title={st.hint}>{st.value}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 pt-4 border-t border-gray-100 text-xs text-gray-500">
            {r.moic === null ? t.perfReturnsUnavailable : t.perfBasedOn.replace('{n}', String(r.eligible)).replace('{total}', String(r.total))}
            {r.moic !== null && r.irrPct === null && ` ${t.perfIrrUnavailable}`}
          </p>
        </div>
      </section>

      {/* Value creation per investment */}
      {r.rows.length > 0 && (
        <Card title={t.valueTitle} note={t.valueNote}
          action={(
            <div className="hidden md:flex items-center gap-3 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm bg-gray-200" />{t.colFunded}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm" style={{ background: FILLS[2] }} />{t.colRealized}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm" style={{ background: FILLS[1] }} />{t.colUnrealized}</span>
            </div>
          )}>
          <ul className="divide-y divide-gray-100">
            {[...r.rows].sort((a, b) => (b.moic ?? -1) - (a.moic ?? -1)).map(x => {
              const hasValue = x.realized !== null || x.unrealized !== null;
              return (
                <li key={x.id} className="py-3 grid grid-cols-1 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{x.company || '—'}</p>
                    <p className="text-[11px] text-gray-500 truncate">{x.round || '—'}</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-gray-50 overflow-hidden">
                      <div className="h-full rounded-full bg-gray-200" style={{ width: pct(x.funded ?? 0) }} />
                    </div>
                    {hasValue ? (
                      <div className="h-2 rounded-full bg-gray-50 overflow-hidden flex">
                        <div className="h-full" style={{ width: pct(x.realized ?? 0), background: FILLS[2] }} />
                        <div className="h-full rounded-r-full" style={{ width: pct(x.unrealized ?? 0), background: FILLS[1] }} />
                      </div>
                    ) : (
                      <div className="h-2 rounded-full border border-dashed border-gray-200" title={t.notValued} />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 md:flex-nowrap md:justify-end text-xs tabular-nums whitespace-nowrap">
                    <span className="text-gray-500">{t.colFunded} <b className="text-gray-900">{x.funded === null ? '—' : money(x.funded)}</b></span>
                    <span className="text-gray-500">{t.valueNow} <b className="text-gray-900">{hasValue ? money((x.realized ?? 0) + (x.unrealized ?? 0)) : t.notValued}</b></span>
                    <span className="w-14 text-right">{x.moic === null ? <span className="text-gray-300">—</span> : <Pill tone={x.moic >= 1 ? 'emerald' : 'rose'}>{x.moic.toFixed(2)}x</Pill>}</span>
                    <span className="w-14 text-right text-gray-600">{x.irrPct === null ? '—' : `${x.irrPct.toFixed(1)}%`}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* Valuation trend */}
      <Card title={t.perfValuationTrend} note={t.perfValuationNote.replace('{currency}', report.currency)}>
        {report.valuation.length === 0 ? (
          <p className="text-sm text-gray-500">{t.perfNoTrend}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {[...report.valuation].sort((a, b) => b.points.length - a.points.length).map((v, i) => {
              const last = v.points[v.points.length - 1];
              return (
                <div key={v.companyId || v.company} className="rounded-2xl bg-gray-50/60 ring-1 ring-gray-100 p-4 break-inside-avoid">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-600 truncate">{v.company || '—'}</p>
                      <p className="text-xl font-bold text-gray-900 tabular-nums tracking-tight">{money(last.value)}</p>
                    </div>
                    {v.changePct === null
                      ? <Pill tone="gray">{t.perfSinglePoint}</Pill>
                      : <Pill tone={v.changePct >= 0 ? 'emerald' : 'rose'}>{v.changePct >= 0 ? '+' : ''}{v.changePct.toFixed(0)}%</Pill>}
                  </div>
                  {v.points.length > 1 ? (
                    <>
                      <AreaSpark points={v.points.map(p => ({ label: p.date, value: p.value }))} color={i} label={v.company} />
                      <div className="flex justify-between text-[10px] text-gray-400 mt-1">
                        <span>{v.points[0].round || ''} · {formatDate(v.points[0].date, locale)}</span>
                        <span>{last.round || ''} · {formatDate(last.date, locale)}</span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-4 text-[11px] text-gray-400">{[last.round, formatDate(last.date, locale)].filter(Boolean).join(' · ')}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

// ─── Investment activity ────────────────────────────────────────────────────

export function ActivitySection({ report, t, locale }: P) {
  const money = moneyOf(report, locale);
  const count = (n: number) => t.actCount.replace('{n}', String(n));
  const a = report.activity;
  const total = report.summary.totalFunded;
  const years = toData(a.byYear);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 px-1">{t.actNote}</p>
      <Card title={t.deployTitle} note={t.deployNote}>
        {years.length === 0 ? empty : <DeploymentChart data={years} format={money} countLabel={count} cumulativeLabel={t.deployRunning} />}
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title={t.actByStage}>{<Leaderboard data={toData(a.byStage)} format={money} countLabel={count} />}</Card>
        <Card title={t.actByGeography}>{<Leaderboard data={toData(a.byGeography)} format={money} countLabel={count} />}</Card>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-3" title={t.actBySector}>
          {a.bySector.length === 0 ? empty : <CapitalTreemap data={toData(a.bySector)} format={money} height={280} />}
        </Card>
        <Card className="lg:col-span-2" title={t.actByInstrument}>
          {a.byInstrument.length === 0 ? empty : <DonutChart data={toData(a.byInstrument)} format={money} centerLabel={t.colFunded} centerValue={money(total)} countLabel={count} />}
        </Card>
      </div>
    </div>
  );
}

// ─── Company performance ────────────────────────────────────────────────────

export function CompaniesSection({ report, t, locale }: P) {
  const bands: RunwayBand[] = ['short', 'mid', 'long', 'unknown'];
  const bandLabel: Record<RunwayBand, string> = { short: t.runwayShort, mid: t.runwayMid, long: t.runwayLong, unknown: t.notReported };
  const tally = bands.map(b => ({ band: b, n: report.companies.filter(c => runwayBand(c.runwayMonths) === b).length }));
  const totalCos = report.companies.length;
  // Shortest runway first — those are the companies to look at — then the rest.
  const order = (c: Report['companies'][number]) =>
    c.runwayMonths !== null ? c.runwayMonths : hasMetrics(c) ? 1e6 : 2e6;
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 px-1">{t.coNote}</p>
      {totalCos === 0 ? empty : (
        <>
          <section className={cn(PANEL, 'p-5 sm:p-6')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
              <div>
                <p className={EYEBROW}>{t.runwayWatch}</p>
                <p className="text-[11px] text-gray-500 mt-0.5">{t.runwayWatchNote}</p>
              </div>
            </div>
            <div className="flex h-3 rounded-full overflow-hidden bg-gray-100 gap-0.5">
              {tally.filter(x => x.n > 0).map(x => (
                <div key={x.band} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(x.n / totalCos) * 100}%`, background: BAND_STYLE[x.band].fill }} />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2">
              {tally.map(x => (
                <div key={x.band} className="rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: BAND_STYLE[x.band].ring }} />
                  <span className="text-lg font-bold text-gray-900 tabular-nums">{x.n}</span>
                  <span className="text-xs text-gray-500 truncate">{bandLabel[x.band]}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[...report.companies].sort((x, y) => order(x) - order(y)).map(c => {
              const band = runwayBand(c.runwayMonths);
              return (
                <div key={c.key} className={cn(PANEL, 'p-5 flex flex-col')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-gray-900 truncate">{c.name}</p>
                      <p className="text-[11px] text-gray-500 truncate">{[c.sector, c.stage].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                    {c.growthPct !== null && <Pill tone={c.growthPct >= 0 ? 'emerald' : 'rose'}>{c.growthPct >= 0 ? '+' : ''}{formatPercent(c.growthPct, 0)}</Pill>}
                  </div>

                  <div className="mt-4 mb-4 flex items-center gap-4">
                    <RunwayRing months={c.runwayMonths} unit={t.monthsShort} locale={locale} />
                    <div className="flex-1 min-w-0 grid grid-cols-1 gap-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-gray-500">{t.colRevenue}</span>
                        <span className="text-base font-bold text-gray-900 tabular-nums">{c.revenue === null ? <span className="text-xs font-medium text-gray-400">{t.notReported}</span> : plainNumber(c.revenue, locale)}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-gray-500">{t.colBurn}</span>
                        <span className="text-base font-bold text-gray-900 tabular-nums">{c.burn === null ? <span className="text-xs font-medium text-gray-400">—</span> : plainNumber(c.burn, locale)}</span>
                      </div>
                      <p className={cn('text-[11px] font-semibold', BAND_STYLE[band].text)}>{t.colRunway}: {bandLabel[band]}</p>
                    </div>
                  </div>

                  <div className="mt-auto pt-3 border-t border-gray-100 text-[11px] text-gray-500 space-y-0.5">
                    <p className="truncate">
                      {t.colMilestones}: {c.milestones === 0 ? t.milestonesNone : t.milestonesRecorded.replace('{n}', String(c.milestones))}
                      {c.latestMilestone && <span className="text-gray-400"> · {t.milestoneLatest.replace('{title}', c.latestMilestone.title)}</span>}
                    </p>
                    {c.metricsAsOf && <p className="text-gray-400 flex items-center gap-1"><TrendingUp size={11} /> {t.colMetricsAsOf} {formatDate(c.metricsAsOf, locale)}{c.reportingPeriod ? ` · ${c.reportingPeriod}` : ''}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
