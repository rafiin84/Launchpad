import type { TranslationKeys } from '../../i18n';
import { formatAmount } from '../../lib/investmentCalc';
import { STATUS, type MetricDef, type MetricKey } from '../../lib/financeReports';

export type FinText = TranslationKeys['finance'];

const LABELS: Record<MetricKey, keyof FinText> = {
  revenue: 'metricRevenue', mrr: 'metricMrr', arr: 'metricArr', expenses: 'metricExpenses', netProfit: 'metricNetProfit',
  cash: 'metricCash', burn: 'metricBurn', runway: 'metricRunway', customers: 'metricCustomers', mom: 'metricMom',
  yoy: 'metricYoy', employees: 'metricEmployees',
};
const HINTS: Record<MetricKey, keyof FinText> = {
  revenue: 'hintRevenue', mrr: 'hintMrr', arr: 'hintArr', expenses: 'hintExpenses', netProfit: 'hintNetProfit',
  cash: 'hintCash', burn: 'hintBurn', runway: 'hintRunway', customers: 'hintCustomers', mom: 'hintMom',
  yoy: 'hintYoy', employees: 'hintEmployees',
};

export const metricLabel = (t: FinText, k: MetricKey): string => t[LABELS[k]] as string;
export const metricHint = (t: FinText, k: MetricKey): string => t[HINTS[k]] as string;

/** A metric value in the report's own currency (money), or as a count / percent / months. */
export function formatMetric(t: FinText, def: MetricDef, value: number | null, currency: string, locale: string): string {
  if (value === null) return '—';
  switch (def.kind) {
    case 'money': return formatAmount(value, currency, locale);
    case 'percent': return `${value.toLocaleString(locale, { maximumFractionDigits: 1 })}%`;
    case 'months': return t.months.replace('{n}', value.toLocaleString(locale, { maximumFractionDigits: 1 }));
    default: return value.toLocaleString(locale);
  }
}

export type StatusTone = 'emerald' | 'rose' | 'gray' | 'indigo' | 'amber' | 'sky';

/** Review states as the requirement names them: Draft, Submitted, Under Review, Accepted, Changes Requested. */
const STATUS_TEXT: Record<string, { label: keyof FinText; desc: keyof FinText; tone: StatusTone }> = {
  [STATUS.draft]: { label: 'statusDraft', desc: 'descDraft', tone: 'gray' },
  [STATUS.submitted]: { label: 'statusSubmitted', desc: 'descSubmitted', tone: 'indigo' },
  [STATUS.underReview]: { label: 'statusUnderReview', desc: 'descUnderReview', tone: 'sky' },
  [STATUS.approved]: { label: 'statusAccepted', desc: 'descAccepted', tone: 'emerald' },
  [STATUS.needsChanges]: { label: 'statusChangesRequested', desc: 'descChangesRequested', tone: 'rose' },
};

export const statusText = (t: FinText, status: string): string => (STATUS_TEXT[status] ? (t[STATUS_TEXT[status].label] as string) : status);
export const statusDesc = (t: FinText, status: string): string => (STATUS_TEXT[status] ? (t[STATUS_TEXT[status].desc] as string) : '');
export const statusTone = (status: string): StatusTone => STATUS_TEXT[status]?.tone ?? 'gray';
