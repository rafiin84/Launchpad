/**
 * Company-wise investment performance for the investor dashboard — pure, no I/O.
 *
 * Sources, read with the investor's own token:
 *  - `Investments` records (one per round: dated cash flows, holding value with
 *    its as-of date), and
 *  - the `Portfolios` (Companies) records, whose single `Investment_Amount` is
 *    what the dashboard's "Total Invested" adds up.
 *
 * METHOD (also shown on the dashboard):
 *  - One row per company and currency. Amounts in different currencies are
 *    never added together. Cancelled investments are left out.
 *  - Invested = funding − refunds over the company's investments. A company
 *    with no funding recorded on any investment falls back to the amount on its
 *    Companies record (no currency there, so it is shown in the dashboard's).
 *  - Current value = the sum of the holding values of the company's
 *    investments. It is only shown when EVERY one of them has a holding value —
 *    a partly valued company would otherwise look like a loss. Nothing is
 *    estimated: no holding value means "not valued yet", never 0 and never cost.
 *  - Profit / loss = current value + proceeds already returned − invested.
 *    Return % = profit / loss ÷ invested. Multiple = (value + proceeds) ÷ invested.
 */
import { amountsOf, type CashFlow } from './investmentCalc';

export interface PerfInvestment {
  companyId: string;
  companyName: string;
  currency: string;
  status: string;
  cashFlows: CashFlow[];
  storedFunded: number | null;
  storedRealized: number | null;
  storedRefunded: number | null;
  holdingValue: number | null;
  holdingValueAsOf: string;
}

export interface PerfCompany {
  id: string;
  companyName: string;
  investmentAmount: string;
}

export interface CompanyPerformance {
  key: string;
  companyId: string;
  companyName: string;
  /** '' when the amount comes from the Companies record (no currency there). */
  currency: string;
  investedSource: 'investments' | 'company';
  rounds: number;
  invested: number | null;
  realized: number | null;
  currentValue: number | null;
  /** Latest holding-value date among the company's investments. */
  valueAsOf: string;
  /** Investments of this company still without a holding value. */
  unvalued: number;
  gain: number | null;
  gainPct: number | null;
  multiple: number | null;
}

export type PerfState = 'profit' | 'loss' | 'flat' | 'unvalued';

export function perfState(r: CompanyPerformance): PerfState {
  if (r.gain === null) return 'unvalued';
  return r.gain > 0 ? 'profit' : r.gain < 0 ? 'loss' : 'flat';
}

const norm = (s: string) => (s || '').trim().toLowerCase();

export function companyPerformance(investments: PerfInvestment[], companies: PerfCompany[]): CompanyPerformance[] {
  const groups = new Map<string, PerfInvestment[]>();
  for (const inv of investments) {
    if (inv.status === 'Cancelled') continue;
    const who = inv.companyId || `name:${norm(inv.companyName)}`;
    const k = `${who}|${inv.currency || ''}`;
    groups.set(k, [...(groups.get(k) ?? []), inv]);
  }

  const rows: CompanyPerformance[] = [];
  const covered = new Set<string>();
  for (const [k, list] of groups) {
    const first = list[0];
    const company = companies.find(c => (first.companyId && c.id === first.companyId) || norm(c.companyName) === norm(first.companyName));
    let funded = 0, refunded = 0, realized = 0, anyFunded = false, anyRealized = false;
    for (const inv of list) {
      const a = amountsOf(inv);
      if (a.funded !== null) { anyFunded = true; funded += a.funded; }
      if (a.refunded !== null) refunded += a.refunded;
      if (a.realized !== null && a.realized !== 0) { anyRealized = true; realized += a.realized; }
    }
    const valued = list.filter(i => i.holdingValue !== null);
    const unvalued = list.length - valued.length;
    const fallback = company ? parseFloat(company.investmentAmount) : NaN;
    const useCompany = !anyFunded && Number.isFinite(fallback) && fallback > 0;
    const invested = anyFunded ? funded - refunded : useCompany ? fallback : null;
    if (company) covered.add(company.id);
    rows.push(finish({
      key: k,
      companyId: company?.id || first.companyId,
      companyName: company?.companyName || first.companyName,
      currency: useCompany ? '' : first.currency,
      investedSource: useCompany ? 'company' : 'investments',
      rounds: list.length,
      invested,
      realized: anyRealized ? realized : null,
      currentValue: unvalued === 0 && valued.length ? valued.reduce((s, i) => s + (i.holdingValue as number), 0) : null,
      valueAsOf: valued.map(i => (i.holdingValueAsOf || '').slice(0, 10)).filter(Boolean).sort().pop() ?? '',
      unvalued,
    }));
  }

  // Companies with no investment record: the amount on the Companies record, never valued.
  for (const c of companies) {
    if (covered.has(c.id)) continue;
    const amt = parseFloat(c.investmentAmount);
    rows.push(finish({
      key: `company:${c.id}`, companyId: c.id, companyName: c.companyName, currency: '', investedSource: 'company', rounds: 0,
      invested: Number.isFinite(amt) && amt > 0 ? amt : null, realized: null, currentValue: null, valueAsOf: '', unvalued: 0,
    }));
  }

  return rows.sort((a, b) =>
    Number(b.gain !== null) - Number(a.gain !== null)
    || (b.gainPct ?? 0) - (a.gainPct ?? 0)
    || (b.invested ?? -1) - (a.invested ?? -1)
    || a.companyName.localeCompare(b.companyName));
}

function finish(r: Omit<CompanyPerformance, 'gain' | 'gainPct' | 'multiple'>): CompanyPerformance {
  if (r.currentValue === null || r.invested === null || r.invested <= 0) return { ...r, gain: null, gainPct: null, multiple: null };
  const back = r.currentValue + (r.realized ?? 0);
  const gain = back - r.invested;
  return { ...r, gain, gainPct: (gain / r.invested) * 100, multiple: back / r.invested };
}

export interface PerfTotals {
  currency: string;
  /** Only companies that have a current value — so the three figures compare like with like. */
  invested: number;
  value: number;
  /** Proceeds already returned by these companies (part of the gain, not of the value). */
  returned: number;
  gain: number;
  gainPct: number | null;
  companies: number;
}

/** Totals per currency over the valued rows only (never summed across currencies). */
export function perfTotals(rows: CompanyPerformance[]): PerfTotals[] {
  const m = new Map<string, PerfTotals>();
  for (const r of rows) {
    if (r.gain === null || r.invested === null || r.currentValue === null) continue;
    const t = m.get(r.currency) ?? { currency: r.currency, invested: 0, value: 0, returned: 0, gain: 0, gainPct: null, companies: 0 };
    t.invested += r.invested; t.value += r.currentValue; t.returned += r.realized ?? 0; t.gain += r.gain; t.companies += 1;
    m.set(r.currency, t);
  }
  return [...m.values()].map(t => ({ ...t, gainPct: t.invested > 0 ? (t.gain / t.invested) * 100 : null }))
    .sort((a, b) => b.companies - a.companies || a.currency.localeCompare(b.currency));
}
