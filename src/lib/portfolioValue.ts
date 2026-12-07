/**
 * Portfolio Value overview on the Portfolio Management page — pure, no I/O.
 *
 * Source: the investor's `Investments` records (dated cash flows, holding value
 * with its as-of date, post-money valuation with its date), read with their own
 * token. Nothing is stored; every figure is worked out from those records.
 *
 * METHOD (also shown on the page):
 *  - One currency at a time (the one most investments use, or the one chosen);
 *    investments in other currencies are left out and counted, never converted.
 *    Cancelled investments are left out.
 *  - Portfolio valuation at a date = Σ, over investments funded by then, of the
 *    holding value when one is recorded on or before that date, otherwise the
 *    net capital paid in by then (held at cost until a valuation is recorded).
 *  - Company valuation at a date = Σ, over companies, of the latest post-money
 *    valuation dated on or before that date. A company with none yet adds nothing.
 *  - Total invested = funding − refunds; total proceeds = proceeds, both dated on
 *    or before the end date.
 *  - Unrealised IRR = XIRR over the cash flows of investments that have a holding
 *    value, with that value as a final inflow on its as-of date.
 *  - Realised IRR = XIRR over the cash flows of investments that have proceeds,
 *    without any holding value (only money actually returned).
 *  - A figure that can't be worked out is shown as unavailable, never as 0.
 */
import { xirr, type CashFlow } from './investmentCalc';

export interface ValueInvestment {
  id: string;
  companyId: string;
  companyName: string;
  currency: string;
  status: string;
  investorEntity: string;
  cashFlows: CashFlow[];
  holdingValue: number | null;
  holdingValueAsOf: string;
  postMoney: number | null;
  valuationDate: string;
}

export type Range = '1Q' | '1Y' | '2Y' | 'All';
export type Granularity = 'month' | 'quarter' | 'year';

const d10 = (s: string) => (s || '').slice(0, 10);
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (k: string) => new Date(`${k}T00:00:00Z`);
/** Last day of the month `months` after the month of `k`. */
const monthEnd = (k: string, months = 0) => { const d = parse(k); return key(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1 + months, 0))); };

/** The currency most (non-cancelled) investments use; '' when there are none. */
export function mainCurrency(invs: ValueInvestment[]): string {
  const m = new Map<string, number>();
  for (const i of invs) if (i.status !== 'Cancelled' && i.currency) m.set(i.currency, (m.get(i.currency) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '';
}

/** The earliest dated activity (cash flow or valuation) — where "All" starts. */
export function firstActivity(invs: ValueInvestment[]): string {
  const dates = invs.flatMap(i => [...i.cashFlows.map(f => d10(f.date)), d10(i.valuationDate), d10(i.holdingValueAsOf)]).filter(isDay).sort();
  return dates[0] ?? '';
}

/** Start date for a preset range ending at `end`; "All" starts at the first activity (or a year back if none). */
export function rangeStart(range: Range, end: string, first: string): string {
  const back = (months: number) => { const d = parse(end); return key(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, d.getUTCDate()))); };
  if (range === '1Q') return back(3);
  if (range === '1Y') return back(12);
  if (range === '2Y') return back(24);
  return first && first < end ? first : back(12);
}

export function granularityFor(start: string, end: string): Granularity {
  const months = (parse(end).getTime() - parse(start).getTime()) / (30.44 * 86400000);
  return months <= 15 ? 'month' : months <= 48 ? 'quarter' : 'year';
}

/** Point dates (period ends) from start to end; the last point is always `end` itself. */
export function timePoints(start: string, end: string, g: Granularity = granularityFor(start, end)): string[] {
  if (!isDay(start) || !isDay(end) || start > end) return isDay(end) ? [end] : [];
  const out: string[] = [];
  let k = monthEnd(start);
  if (g === 'quarter') { const d = parse(k); k = monthEnd(k, (3 - ((d.getUTCMonth() + 1) % 3)) % 3); }
  if (g === 'year') k = `${start.slice(0, 4)}-12-31`;
  const step = g === 'month' ? 1 : g === 'quarter' ? 3 : 12;
  while (k < end && out.length < 400) { out.push(k); k = monthEnd(k, step); }
  out.push(end);
  return out;
}

function flowsTo(i: ValueInvestment, t: string) {
  let funded = 0, refunded = 0, proceeds = 0, any = false;
  for (const f of i.cashFlows) {
    if (!isDay(d10(f.date)) || d10(f.date) > t) continue;
    any = true;
    if (f.type === 'Funding') funded += f.amount;
    else if (f.type === 'Refund') refunded += f.amount;
    else if (f.type === 'Proceeds') proceeds += f.amount;
  }
  return { funded, refunded, proceeds, any };
}

/** One investment's value at `t`: its holding value once recorded, else net paid-in; null when not yet held. */
export function valueAt(i: ValueInvestment, t: string): number | null {
  const hv = d10(i.holdingValueAsOf);
  if (i.holdingValue !== null && isDay(hv) && hv <= t) return i.holdingValue;
  const { funded, refunded } = flowsTo(i, t);
  const net = funded - refunded;
  return net > 0 ? net : null;
}

const inScope = (invs: ValueInvestment[], currency: string) => invs.filter(i => i.status !== 'Cancelled' && i.currency === currency);

export interface SeriesPoint { date: string; value: number | null }

export function portfolioSeries(invs: ValueInvestment[], currency: string, points: string[]): SeriesPoint[] {
  const scoped = inScope(invs, currency);
  return points.map(t => {
    const vals = scoped.map(i => valueAt(i, t)).filter((v): v is number => v !== null);
    return { date: t, value: vals.length ? vals.reduce((a, b) => a + b, 0) : null };
  });
}

export function companySeries(invs: ValueInvestment[], currency: string, points: string[]): SeriesPoint[] {
  const byCompany = new Map<string, Array<{ date: string; value: number }>>();
  for (const i of inScope(invs, currency)) {
    if (i.postMoney === null || !isDay(d10(i.valuationDate))) continue;
    const k = i.companyId || i.companyName || i.id;
    const list = byCompany.get(k) ?? [];
    list.push({ date: d10(i.valuationDate), value: i.postMoney });
    byCompany.set(k, list);
  }
  return points.map(t => {
    let sum = 0, any = false;
    for (const list of byCompany.values()) {
      const latest = list.filter(p => p.date <= t).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (latest) { sum += latest.value; any = true; }
    }
    return { date: t, value: any ? sum : null };
  });
}

export interface ValueKpis {
  currency: string;
  investments: number;
  /** Investments left out because they are in another currency. */
  otherCurrency: number;
  totalInvested: number | null;
  totalProceeds: number | null;
  portfolioValuation: number | null;
  unrealisedIrrPct: number | null;
  realisedIrrPct: number | null;
}

export function valueKpis(invs: ValueInvestment[], currency: string, end: string): ValueKpis {
  const live = invs.filter(i => i.status !== 'Cancelled');
  const scoped = inScope(invs, currency);
  let invested = 0, proceeds = 0, anyFlow = false, anyProceeds = false;
  const unreal: Array<{ date: string; amount: number }> = [];
  const real: Array<{ date: string; amount: number }> = [];
  for (const i of scoped) {
    const f = flowsTo(i, end);
    if (f.any) { anyFlow = true; invested += f.funded - f.refunded; }
    if (f.proceeds > 0) { anyProceeds = true; proceeds += f.proceeds; }
    const dated = i.cashFlows.filter(c => isDay(d10(c.date)) && d10(c.date) <= end)
      .map(c => ({ date: d10(c.date), amount: c.type === 'Funding' ? -c.amount : c.amount }));
    const hv = d10(i.holdingValueAsOf);
    if (i.holdingValue !== null && isDay(hv) && hv <= end && dated.some(c => c.amount < 0)) unreal.push(...dated, { date: hv, amount: i.holdingValue });
    if (f.proceeds > 0 && dated.some(c => c.amount < 0)) real.push(...dated);
  }
  const values = scoped.map(i => valueAt(i, end)).filter((v): v is number => v !== null);
  return {
    currency,
    investments: scoped.length,
    otherCurrency: live.length - scoped.length,
    totalInvested: anyFlow ? invested : null,
    totalProceeds: anyProceeds ? proceeds : null,
    portfolioValuation: values.length ? values.reduce((a, b) => a + b, 0) : null,
    unrealisedIrrPct: unreal.length ? xirr(unreal) : null,
    realisedIrrPct: real.length ? xirr(real) : null,
  };
}

/** Axis/tick label for a point, by granularity. */
export function pointLabel(date: string, g: Granularity, locale: string): string {
  const d = parse(date);
  if (g === 'year') return String(d.getUTCFullYear());
  if (g === 'quarter') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${String(d.getUTCFullYear()).slice(2)}`;
  return d.toLocaleDateString(locale, { month: 'short', year: '2-digit', timeZone: 'UTC' });
}
