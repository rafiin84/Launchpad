/**
 * Finance updates — pure helpers (no I/O) for the Finance Updates module: one CRM
 * record per submitted report, one record per VERSION of a report. A period is
 * identified by (frequency, year, number); re-submitting a period never edits
 * the old record, it adds version N+1, so the history is the set of records.
 *
 * What is NOT hardcoded here: nothing about a company's numbers. What is code:
 * the arithmetic that turns a frequency into a calendar period, and the names of
 * the review states the workflow reasons about (their display values and the
 * list of options come from the CRM picklists at runtime; see fetchFieldPicklists).
 */

import type { FinancialStatements } from './financeStatements';

/** Months in one reporting period, per frequency. Calendar maths needs this; the option list itself comes from CRM. */
export const FREQUENCY_MONTHS = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Yearly: 12 } as const;
export type Frequency = keyof typeof FREQUENCY_MONTHS;
export const isFrequency = (v: string): v is Frequency => v in FREQUENCY_MONTHS;

/**
 * The review states the workflow reasons about — the actual values of the
 * `Review_Status` picklist on the Finance Updates module: Draft, Submitted,
 * Under Review, Accepted, Changes Requested. (The key names `approved` /
 * `needsChanges` are kept so callers read naturally.) `normalizeStatus` also
 * accepts the older spellings "Approved" / "Needs Changes" from the retired
 * Finance Reports module, in case any such value is ever read back.
 */
export const STATUS = {
  draft: 'Draft', submitted: 'Submitted', underReview: 'Under Review', approved: 'Accepted', needsChanges: 'Changes Requested',
} as const;

const STATUS_ALIASES: Record<string, string> = {
  accepted: STATUS.approved, approved: STATUS.approved,
  'changes requested': STATUS.needsChanges, 'needs changes': STATUS.needsChanges,
  draft: STATUS.draft, submitted: STATUS.submitted, 'under review': STATUS.underReview,
};

/** A status as read from CRM → one of STATUS. Empty = Submitted. */
export const normalizeStatus = (raw: string): string => {
  const v = raw.trim();
  return v ? STATUS_ALIASES[v.toLowerCase()] ?? v : STATUS.submitted;
};

/** Order of the states, for the status flow and the status filter. */
export const STATUS_ORDER = [STATUS.draft, STATUS.submitted, STATUS.underReview, STATUS.approved, STATUS.needsChanges] as const;

/** Metrics grouped the way a founder thinks about them; every metric appears in exactly one group. */
export const METRIC_GROUPS: Array<{ id: 'revenue' | 'profit' | 'cash' | 'growth' | 'team'; keys: MetricKey[] }> = [
  { id: 'revenue', keys: ['revenue', 'mrr', 'arr'] },
  { id: 'profit', keys: ['expenses', 'netProfit'] },
  { id: 'cash', keys: ['cash', 'burn', 'runway'] },
  { id: 'growth', keys: ['customers', 'mom', 'yoy'] },
  { id: 'team', keys: ['employees'] },
];

export interface Metrics {
  revenue: number | null; mrr: number | null; arr: number | null; expenses: number | null;
  netProfit: number | null; cash: number | null; burn: number | null; runway: number | null;
  customers: number | null; mom: number | null; yoy: number | null; employees: number | null;
}
export type MetricKey = keyof Metrics;

export interface MetricDef {
  key: MetricKey;
  /** The CRM field API name on Finance_Updates. */
  field: string;
  kind: 'money' | 'count' | 'percent' | 'months';
  /** MRR/ARR/growth are "where applicable", so they are optional. */
  required: boolean;
}

export const METRICS: MetricDef[] = [
  { key: 'revenue', field: 'Revenue', kind: 'money', required: true },
  { key: 'mrr', field: 'MRR', kind: 'money', required: false },
  { key: 'arr', field: 'ARR', kind: 'money', required: false },
  { key: 'expenses', field: 'Expenses', kind: 'money', required: true },
  { key: 'netProfit', field: 'Net_Profit_Loss', kind: 'money', required: true },
  { key: 'cash', field: 'Cash_Balance', kind: 'money', required: true },
  { key: 'burn', field: 'Burn_Rate', kind: 'money', required: true },
  { key: 'runway', field: 'Runway_Months', kind: 'months', required: true },
  { key: 'customers', field: 'Customer_Count', kind: 'count', required: true },
  { key: 'mom', field: 'MoM_Growth', kind: 'percent', required: false },
  { key: 'yoy', field: 'YoY_Growth', kind: 'percent', required: false },
  { key: 'employees', field: 'Employee_Count', kind: 'count', required: true },
];

export interface FinanceReport extends Metrics {
  id: string;
  name: string;
  founderCompanyId: string;
  frequency: string;
  year: number;
  number: number;
  periodStart: string;
  periodEnd: string;
  currency: string;
  status: string;
  submittedOn: string;
  submittedBy: string;
  submittedByEmail: string;
  reviewedBy: string;
  reviewedOn: string;
  reviewNotes: string;
  version: number;
  founderNotes: string;
  modifiedTime: string;
  /** The metrics the company had agreed to report when this version was saved; null = standard set (or saved before agreements existed). */
  agreedMetrics: MetricKey[] | null;
  /** Display name of the linked Founder_Companies record, as the lookup returns it ('' when unknown). */
  founderCompanyName?: string;
  /** The period's Income Statement / Balance Sheet / Cash Flow, when given (Financial_Statements JSON). */
  statements?: FinancialStatements | null;
  /** Documents attached to this version (Finance_Documents File Upload field). */
  documents?: FinanceDocument[];
}

export interface FinanceDocument { attachmentId: string; fileId: string; fileName: string; size?: number | null }

/**
 * One file shown under a version's Attachments. `field` = stored in the
 * record's Finance_Documents File Upload field (readable by founder and
 * investor); `crm` = in the record's Attachments related list in Zoho CRM
 * (investor token only — the portal can't use the Attachments API).
 */
export interface FinanceAttachment {
  source: 'field' | 'crm';
  id: string;
  fileName: string;
  size: number | null;
  addedOn: string;
  addedBy: string;
  /** For a CRM attachment: the same file in Finance_Documents, which is what gets downloaded (see attachmentBlob). */
  fieldId?: string;
}
/**
 * The `Report_Currency` picklist values on Finance_Updates (kept in step with
 * CRM). The live picklist is used when it can be read; this list covers the
 * founder portal, which may not return field settings — without it a founder
 * would only ever be offered USD.
 */
export const REPORT_CURRENCIES = [
  'USD', 'INR', 'EUR', 'GBP', 'SGD', 'AED', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'HKD', 'NZD',
  'ZAR', 'BRL', 'MYR', 'IDR', 'THB', 'PHP', 'KRW', 'SAR', 'QAR', 'KWD', 'NGN', 'KES',
];

/** Currencies to offer: the CRM picklist (else the list above), plus any currency already used in a report. */
export function currencyOptions(fromCrm: string[] | undefined, used: string[]): string[] {
  const base = fromCrm && fromCrm.length ? fromCrm : REPORT_CURRENCIES;
  return [...new Set([...base, ...used.filter(Boolean)])];
}

/** "INR — Indian Rupee" (just the code when the browser has no name for it). */
export function currencyLabel(code: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'currency' }).of(code);
    return name && name !== code ? `${code} — ${name}` : code;
  } catch { return code; }
}

/** Finance_Documents holds up to 5 files per version. */
export const MAX_FINANCE_DOCUMENTS = 5;

// ─── Calendar periods ────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const periodsPerYear = (f: Frequency) => 12 / FREQUENCY_MONTHS[f];

/** First and last day of a period. `number` is 1-based within the year (month, quarter, half, or 1 for a year). */
export function periodBounds(f: Frequency, year: number, number: number): { start: string; end: string } {
  const months = FREQUENCY_MONTHS[f];
  const startMonth = (number - 1) * months + 1;
  const endMonth = startMonth + months - 1;
  return { start: iso(year, startMonth, 1), end: iso(year, endMonth, lastDay(year, endMonth)) };
}

export function periodLabel(f: Frequency, year: number, number: number, locale = 'en-US'): string {
  switch (f) {
    case 'Monthly': return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });
    case 'Quarterly': return `Q${number} ${year}`;
    case 'Half-yearly': return `H${number} ${year}`;
    default: return String(year);
  }
}

/** The period that contains `today` (YYYY-MM-DD). */
export function periodContaining(f: Frequency, today: string): { year: number; number: number } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return { year, number: Math.ceil(month / FREQUENCY_MONTHS[f]) };
}

export function previousPeriod(f: Frequency, year: number, number: number): { year: number; number: number } {
  return number > 1 ? { year, number: number - 1 } : { year: year - 1, number: periodsPerYear(f) };
}

/** The most recent `count` periods ending with the one containing `today`, newest first. */
export function recentPeriods(f: Frequency, today: string, count: number): Array<{ year: number; number: number }> {
  const out: Array<{ year: number; number: number }> = [];
  let p = periodContaining(f, today);
  for (let i = 0; i < count; i++) { out.push(p); p = previousPeriod(f, p.year, p.number); }
  return out;
}

// ─── Versions and the latest report per period ───────────────────────────────

export const periodKey = (r: { frequency: string; year: number; number: number }) => `${r.frequency}|${r.year}|${r.number}`;

/** All versions of each period, newest version first. */
export function groupByPeriod(reports: FinanceReport[]): Map<string, FinanceReport[]> {
  const m = new Map<string, FinanceReport[]>();
  for (const r of reports) {
    const k = periodKey(r);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  for (const [k, v] of m) m.set(k, v.sort((a, b) => b.version - a.version || b.submittedOn.localeCompare(a.submittedOn)));
  return m;
}

/** The newest version of every period, oldest period first. */
export function latestPerPeriod(reports: FinanceReport[]): FinanceReport[] {
  return [...groupByPeriod(reports).values()].map(v => v[0]).sort((a, b) => a.periodStart.localeCompare(b.periodStart));
}

export const nextVersion = (versions: FinanceReport[]) => versions.reduce((m, v) => Math.max(m, v.version), 0) + 1;

// ─── Reporting status ────────────────────────────────────────────────────────

export type ReportingState = 'submitted' | 'draft' | 'inProgress' | 'overdue';

export interface PeriodStatus {
  year: number;
  number: number;
  start: string;
  end: string;
  state: ReportingState;
  /** The newest version, when there is one. */
  report: FinanceReport | null;
}

/**
 * One row per recent period for a frequency: the newest submitted version if any
 * (its own review status says where it stands), a draft the founder hasn't sent,
 * a period still running, or one that ended with nothing submitted — overdue.
 */
export function reportingStatus(f: Frequency, reports: FinanceReport[], today: string, count: number): PeriodStatus[] {
  const groups = groupByPeriod(reports.filter(r => r.frequency === f));
  return recentPeriods(f, today, count).map(({ year, number }) => {
    const { start, end } = periodBounds(f, year, number);
    const versions = groups.get(periodKey({ frequency: f, year, number })) ?? [];
    const sent = versions.find(v => v.status !== STATUS.draft);
    if (sent) return { year, number, start, end, state: 'submitted' as const, report: sent };
    if (versions.length > 0) return { year, number, start, end, state: 'draft' as const, report: versions[0] };
    return { year, number, start, end, state: end >= today ? 'inProgress' as const : 'overdue' as const, report: null };
  });
}

// ─── Form helpers ────────────────────────────────────────────────────────────

export type MetricInput = Record<MetricKey, string>;
export const emptyMetricInput = (): MetricInput =>
  Object.fromEntries(METRICS.map(m => [m.key, ''])) as MetricInput;

export function metricInputFrom(r: Metrics): MetricInput {
  return Object.fromEntries(METRICS.map(m => [m.key, r[m.key] === null ? '' : String(r[m.key])])) as MetricInput;
}

export type MetricErrors = Partial<Record<MetricKey, 'required' | 'number' | 'negative'>>;

/**
 * Required metrics must be present; every given value must be a number; counts,
 * runway and money-out can't be negative. With an agreement, only the agreed
 * metrics are checked — and each of them is required, since that is what the
 * company committed to report.
 */
export function validateMetrics(input: MetricInput, agreed: MetricKey[] | null = null): MetricErrors {
  const errors: MetricErrors = {};
  for (const m of activeMetrics(agreed)) {
    const raw = input[m.key].trim();
    if (raw === '') { if (m.required) errors[m.key] = 'required'; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n)) { errors[m.key] = 'number'; continue; }
    const mayBeNegative = m.key === 'netProfit' || m.key === 'mom' || m.key === 'yoy' || m.key === 'cash';
    if (n < 0 && !mayBeNegative) errors[m.key] = 'negative';
  }
  return errors;
}

/** The form's values as numbers. A metric outside the agreement is never captured — it is always null. */
export function toMetrics(input: MetricInput, agreed: MetricKey[] | null = null): Metrics {
  const keep = new Set(activeMetrics(agreed).map(m => m.key));
  const out = {} as Metrics;
  for (const m of METRICS) {
    const raw = input[m.key].trim();
    out[m.key] = raw === '' || !keep.has(m.key) ? null : Number(raw);
  }
  return out;
}

// ─── Agreed metrics ──────────────────────────────────────────────────────────

/**
 * The values of the `Agreed_Finance_Metrics` multi-select on Founder_Companies,
 * per metric. The investor team records there which metrics a company has
 * agreed to report; the founder's form then captures only those.
 */
export const AGREED_VALUE: Record<MetricKey, string> = {
  revenue: 'Revenue', mrr: 'MRR', arr: 'ARR', expenses: 'Expenses', netProfit: 'Net Profit / Loss', cash: 'Cash Balance',
  burn: 'Burn Rate', runway: 'Runway', customers: 'Customers', mom: 'MoM Growth', yoy: 'YoY Growth', employees: 'Employees',
};

/** CRM multi-select value → metric keys in METRICS order. Empty/absent = null (no agreement: the standard set). */
export function parseAgreed(value: unknown): MetricKey[] | null {
  const raw = Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? value.split(';') : [];
  const wanted = new Set(raw.map(v => v.trim().toLowerCase()));
  const keys = METRICS.map(m => m.key).filter(k => wanted.has(AGREED_VALUE[k].toLowerCase()));
  return keys.length ? keys : null;
}

/** The per-version snapshot (`Agreed_Metrics`, comma-separated keys) → keys, or null. */
export function parseAgreedSnapshot(value: unknown): MetricKey[] | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const keys = new Set(value.split(',').map(v => v.trim()));
  const out = METRICS.map(m => m.key).filter(k => keys.has(k));
  return out.length ? out : null;
}

/** The metrics a report captures: the agreed ones (all required), else the standard set with its own required flags. */
export function activeMetrics(agreed: MetricKey[] | null): Array<MetricDef> {
  if (!agreed || agreed.length === 0) return METRICS;
  const set = new Set(agreed);
  return METRICS.filter(m => set.has(m.key)).map(m => ({ ...m, required: true }));
}

/** Net profit/loss from the two numbers the founder already gave. */
export const suggestNetProfit = (revenue: number | null, expenses: number | null): number | null =>
  revenue === null || expenses === null ? null : revenue - expenses;

/** Runway in months from cash ÷ monthly burn. No burn (or none given) = no suggestion. */
export const suggestRunway = (cash: number | null, burn: number | null): number | null =>
  cash === null || burn === null || burn <= 0 ? null : Math.round((cash / burn) * 10) / 10;

/** ARR from MRR × 12. */
export const suggestArr = (mrr: number | null): number | null => (mrr === null ? null : mrr * 12);

/**
 * Metrics that moved more than `threshold` % against the previous submitted period.
 * Only a hint to double-check a typo — never blocks a save.
 */
export function bigChanges(current: Metrics, previous: Metrics | null | undefined, threshold = 50): MetricKey[] {
  if (!previous) return [];
  return compareReports(previous, current)
    .filter(d => d.pct !== null && Math.abs(d.pct) > threshold && !['mom', 'yoy'].includes(d.key))
    .map(d => d.key);
}

/** The metrics whose value differs between two versions. */
export const changedMetrics = (a: Metrics, b: Metrics): MetricKey[] => METRICS.filter(m => a[m.key] !== b[m.key]).map(m => m.key);

/**
 * Growth worked out from the founder's own earlier reports: month-over-month
 * (monthly reporting only) against the prior period's revenue, and year-over-year
 * against the same period a year earlier. Null when the earlier report isn't there.
 */
export function suggestGrowth(
  latest: FinanceReport[], f: Frequency, year: number, number: number, revenue: number | null,
): { mom: number | null; yoy: number | null } {
  if (revenue === null) return { mom: null, yoy: null };
  const find = (y: number, n: number) => latest.find(r => r.frequency === f && r.year === y && r.number === n && r.status !== STATUS.draft);
  const pct = (prev: FinanceReport | undefined) => (prev && prev.revenue !== null && prev.revenue > 0 ? (revenue / prev.revenue - 1) * 100 : null);
  const prior = previousPeriod(f, year, number);
  return { mom: f === 'Monthly' ? pct(find(prior.year, prior.number)) : null, yoy: pct(find(year - 1, number)) };
}

// ─── Comparison ──────────────────────────────────────────────────────────────

export interface MetricDelta { key: MetricKey; a: number | null; b: number | null; delta: number | null; pct: number | null }

/** b relative to a, per metric. A change from zero has no percentage. */
export function compareReports(a: Metrics, b: Metrics): MetricDelta[] {
  return METRICS.map(({ key }) => {
    const x = a[key], y = b[key];
    const delta = x === null || y === null ? null : y - x;
    const pct = delta === null || x === null || x === 0 ? null : (delta / Math.abs(x)) * 100;
    return { key, a: x, b: y, delta, pct };
  });
}

// ─── What the founder should do next ────────────────────────────────────────

export type NextAction =
  | { kind: 'changes'; report: FinanceReport }
  | { kind: 'overdue'; year: number; number: number; count: number }
  | { kind: 'draft'; report: FinanceReport }
  | { kind: 'current'; year: number; number: number; end: string }
  | { kind: 'clear' };

/**
 * The one thing that most needs the founder: an investor asking for changes
 * first, then the most recent period that ended unreported, then an unsent
 * draft, then the period now running if it hasn't been started.
 */
export function nextAction(f: Frequency, reports: FinanceReport[], today: string, count = 8): NextAction {
  const rows = reportingStatus(f, reports, today, count);
  const changes = rows.find(r => r.state === 'submitted' && r.report?.status === STATUS.needsChanges && isNewest(r.report, reports));
  if (changes?.report) return { kind: 'changes', report: changes.report };
  const overdue = rows.filter(r => r.state === 'overdue');
  if (overdue.length) return { kind: 'overdue', year: overdue[0].year, number: overdue[0].number, count: overdue.length };
  const draft = rows.find(r => r.state === 'draft');
  if (draft?.report) return { kind: 'draft', report: draft.report };
  const current = rows[0];
  if (current && current.state === 'inProgress') return { kind: 'current', year: current.year, number: current.number, end: current.end };
  return { kind: 'clear' };
}

/** True when no later version (draft or sent) exists for the report's period. */
function isNewest(r: FinanceReport, all: FinanceReport[]): boolean {
  return !all.some(o => periodKey(o) === periodKey(r) && o.version > r.version);
}

/** How many periods currently sit in each state (newest version of each period). */
export function statusCounts(reports: FinanceReport[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(STATUS_ORDER.map(s => [s, 0]));
  for (const versions of groupByPeriod(reports).values()) {
    const s = versions[0].status;
    out[s] = (out[s] ?? 0) + 1;
  }
  return out;
}
