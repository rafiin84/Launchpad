/**
 * Company growth from the founders' Finance Updates — pure, no I/O.
 *
 * Source: `Finance_Updates` records (one per version of a period), read with
 * the investor's own token. Only submitted versions are used (never drafts),
 * and only the newest version of each period.
 *
 * METHOD (also shown in the growth panel):
 *  - A company's series uses the frequency of its most recent report (a
 *    quarterly reporter is charted by quarter, a monthly one by month) and the
 *    currency of that report; reports in another frequency or currency are left
 *    out, never converted.
 *  - Each period is drawn from the previous reported value to this one — up when
 *    it grew, down when it fell. The first period has nothing to compare with.
 *  - Change = (this − previous) ÷ |previous|. No previous value, or a previous
 *    value of 0, means no change figure — never 0 %.
 *  - A missing metric in a period is left out of that metric's series.
 */
import { STATUS, isFrequency, latestPerPeriod, periodLabel, type FinanceReport, type Frequency, type MetricKey } from './financeReports';

const norm = (s: string) => (s || '').trim().toLowerCase();

/**
 * Finance reports per Companies record: by the founder's email first
 * (Submitted_By_Email ↔ the company's founder email), else by an exact,
 * unambiguous company name (two companies with the same name link nothing).
 */
export function reportsByCompany(
  reports: FinanceReport[],
  companies: Array<{ id: string; companyName: string; founderEmail?: string }>,
): Map<string, FinanceReport[]> {
  const byEmail = new Map<string, string[]>();
  const byName = new Map<string, string[]>();
  for (const c of companies) {
    if (c.founderEmail) byEmail.set(norm(c.founderEmail), [...(byEmail.get(norm(c.founderEmail)) ?? []), c.id]);
    if (c.companyName) byName.set(norm(c.companyName), [...(byName.get(norm(c.companyName)) ?? []), c.id]);
  }
  const out = new Map<string, FinanceReport[]>();
  for (const r of reports) {
    const email = byEmail.get(norm(r.submittedByEmail));
    const name = byName.get(norm(r.founderCompanyName ?? ''));
    const id = email?.length === 1 ? email[0] : name?.length === 1 ? name[0] : null;
    if (id) out.set(id, [...(out.get(id) ?? []), r]);
  }
  return out;
}

export interface GrowthPoint {
  key: string;
  label: string;
  periodEnd: string;
  value: number;
  /** The previous reported value in this series; null for the first point. */
  prev: number | null;
  /** % change from prev; null when there is no prev or prev is 0. */
  change: number | null;
  /** true up, false down, null flat / first point. */
  up: boolean | null;
  /** The investor accepted this version (otherwise submitted / under review / changes requested). */
  accepted: boolean;
}

export interface GrowthSeries {
  frequency: Frequency | '';
  currency: string;
  points: GrowthPoint[];
}

export function growthSeries(reports: FinanceReport[], metric: MetricKey, locale = 'en-US'): GrowthSeries {
  const usable = reports.filter(r => r.status !== STATUS.draft && isFrequency(r.frequency));
  if (!usable.length) return { frequency: '', currency: '', points: [] };
  const newest = [...usable].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.version - a.version)[0];
  const frequency = newest.frequency as Frequency;
  const currency = newest.currency;
  const periods = latestPerPeriod(usable.filter(r => r.frequency === frequency && r.currency === currency));
  const points: GrowthPoint[] = [];
  for (const r of periods) {
    const value = r[metric];
    if (value === null) continue;
    const prev = points.length ? points[points.length - 1].value : null;
    const change = prev === null || prev === 0 ? null : ((value - prev) / Math.abs(prev)) * 100;
    points.push({
      key: `${r.year}-${r.number}`,
      label: periodLabel(frequency, r.year, r.number, locale),
      periodEnd: r.periodEnd,
      value, prev, change,
      up: prev === null || value === prev ? null : value > prev,
      accepted: r.status === STATUS.approved,
    });
  }
  return { frequency, currency, points };
}

/** Change from the first to the last point shown; null when it can't be worked out. */
export function rangeChange(points: GrowthPoint[]): number | null {
  if (points.length < 2) return null;
  const a = points[0].value, b = points[points.length - 1].value;
  return a === 0 ? null : ((b - a) / Math.abs(a)) * 100;
}

/** The metrics that have at least one reported value, in the order given. */
export function metricsWithData(reports: FinanceReport[], metrics: MetricKey[]): MetricKey[] {
  return metrics.filter(m => reports.some(r => r.status !== STATUS.draft && r[m] !== null));
}
