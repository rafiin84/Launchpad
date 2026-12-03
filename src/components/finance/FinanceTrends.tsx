import { useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { Select } from '../ui/Input';
import { Card, Kpi, Pill, Table } from '../reports/reportUi';
import { METRICS, compareReports, periodKey, periodLabel, type FinanceReport, type Frequency, type MetricDef } from '../../lib/financeReports';
import { formatAmount } from '../../lib/investmentCalc';
import { AreaLines, CountLines, GroupedBars, type SeriesRow } from './FinanceCharts';
import { formatMetric, metricLabel, type FinText } from './financeText';

/**
 * Latest-period KPI cards, four trend charts and a period-vs-period comparison,
 * all over `series` — the newest SUBMITTED version of each period, oldest first,
 * in one frequency. Shared by the investor's Finance Update tab and the
 * founder's Finance Updates page so both read the numbers the same way.
 */
export default function FinanceTrends({ series, t, locale }: { series: FinanceReport[]; t: FinText; locale: string }) {
  const [cmpA, setCmpA] = useState('');
  const [cmpB, setCmpB] = useState('');
  const latest = series[series.length - 1];
  const previous = series[series.length - 2];
  const label = (r: { frequency: string; year: number; number: number }) => periodLabel(r.frequency as Frequency, r.year, r.number, locale);
  const money = (n: number) => formatAmount(n, latest?.currency ?? '', locale);
  const chartData = useMemo<SeriesRow[]>(() => series.slice(-12).map(r => ({
    label: periodLabel(r.frequency as Frequency, r.year, r.number, locale),
    revenue: r.revenue, expenses: r.expenses, netProfit: r.netProfit, cash: r.cash, burn: r.burn, customers: r.customers, employees: r.employees,
  })), [series, locale]);

  const a = series.find(r => periodKey(r) === cmpA) ?? previous;
  const b = series.find(r => periodKey(r) === cmpB) ?? latest;
  const deltas = useMemo(() => (a && b ? compareReports(a, b) : []), [a, b]);

  if (!latest) return null;

  const kpiDefs: MetricDef[] = METRICS.filter(m => ['revenue', 'netProfit', 'cash', 'burn', 'runway', 'customers', 'employees'].includes(m.key));
  const delta = (def: MetricDef) => {
    if (!previous || def.kind === 'percent') return undefined;
    const d = compareReports(previous, latest).find(x => x.key === def.key);
    return d?.pct == null ? undefined : `${d.pct >= 0 ? '+' : ''}${d.pct.toFixed(0)}% ${t.vsPrevious.replace('{period}', label(previous))}`;
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-gray-500 mb-2">{t.latestReport.replace('{period}', label(latest))}</p>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {kpiDefs.map((def, i) => (
            <Kpi key={def.key} icon={TrendingUp} tone={(['emerald', 'sky', 'violet', 'amber', 'indigo', 'rose', 'sky'] as const)[i % 7]}
              label={metricLabel(t, def.key)} value={formatMetric(t, def, latest[def.key], latest.currency, locale)} sub={delta(def)} />
          ))}
        </div>
      </div>

      {series.length >= 2 ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card title={t.chartRevenueExpenses}><GroupedBars data={chartData} format={money} series={[{ key: 'revenue', name: metricLabel(t, 'revenue') }, { key: 'expenses', name: metricLabel(t, 'expenses') }]} /></Card>
          <Card title={t.chartProfit}><AreaLines data={chartData} format={money} series={[{ key: 'netProfit', name: metricLabel(t, 'netProfit') }]} /></Card>
          <Card title={t.chartCash}><AreaLines data={chartData} format={money} series={[{ key: 'cash', name: metricLabel(t, 'cash') }, { key: 'burn', name: metricLabel(t, 'burn') }]} /></Card>
          <Card title={t.chartPeople}><CountLines data={chartData} format={n => n.toLocaleString(locale)} series={[{ key: 'customers', name: metricLabel(t, 'customers') }, { key: 'employees', name: metricLabel(t, 'employees') }]} /></Card>
        </div>
      ) : <p className="text-xs text-gray-400">{t.chartNeedTwo}</p>}

      {series.length >= 2 ? (
        <Card title={t.sectionCompare}>
          <div className="grid grid-cols-2 gap-3 max-w-md mb-4">
            <Select label={t.compareA} value={a ? periodKey(a) : ''} onChange={e => setCmpA(e.target.value)} options={series.map(r => ({ value: periodKey(r), label: label(r) }))} />
            <Select label={t.compareB} value={b ? periodKey(b) : ''} onChange={e => setCmpB(e.target.value)} options={series.map(r => ({ value: periodKey(r), label: label(r) }))} />
          </div>
          {a && b && (
            <Table head={['', label(a), label(b), t.compareChange]}>
              {METRICS.map(def => {
                const d = deltas.find(x => x.key === def.key);
                return (
                  <tr key={def.key} className="border-b border-gray-50 last:border-0">
                    <td className="px-4 py-2.5 text-gray-600">{metricLabel(t, def.key)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{formatMetric(t, def, a[def.key], a.currency, locale)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{formatMetric(t, def, b[def.key], b.currency, locale)}</td>
                    <td className="px-4 py-2.5">{d?.pct == null ? '—' : <Pill tone={d.pct >= 0 ? 'emerald' : 'rose'}>{d.pct >= 0 ? '+' : ''}{d.pct.toFixed(1)}%</Pill>}</td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
      ) : <p className="text-xs text-gray-400">{t.compareNeedTwo}</p>}
    </div>
  );
}
