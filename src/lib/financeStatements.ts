/**
 * Full financial statements for one finance-update version — pure (no I/O).
 *
 * A Finance_Updates record is one period, one version. Besides the 12 key
 * metrics it can carry the period's three statements — Income Statement,
 * Balance Sheet, Cash Flow — as JSON in its own `Financial_Statements` field
 * (one module per feature: no child module). Figures are stored in the report's
 * currency, in whole units (a document "in crores" is multiplied out when it is
 * imported), so every record is comparable with every other.
 *
 * Totals (gross profit, EBITDA, total assets …) can be entered, or left blank
 * and worked out from their parts — `resolveStatements` marks a worked-out
 * value as derived so the table can say so (italics). A total is only derived
 * when its essential parts are known (`formula.required`, e.g. net profit
 * needs profit before tax); optional parts left blank — no tax, no other
 * income, no inventory — count as nothing.
 */

export type StatementKind = 'income' | 'balance' | 'cashflow';
export const STATEMENT_KINDS: StatementKind[] = ['income', 'balance', 'cashflow'];

export interface LineDef {
  key: string;
  kind: StatementKind;
  /** The row this one sits under (collapsible in the table). */
  parent?: string;
  /** Section heading / total: drawn bold. */
  strong?: boolean;
  /**
   * How a blank total is worked out from its parts. `required` parts must all
   * be known; without `required`, at least one part must be. Other parts that
   * are blank count as nothing (no other income, no tax, no inventory …).
   */
  formula?: { plus: string[]; minus?: string[]; required?: string[] };
  /** May legitimately be negative (losses, outflows). Everything else must be ≥ 0. */
  signed?: boolean;
  /** Ways the line is labelled in statements people upload (normalised lower-case words). */
  aliases: string[];
}

export const LINES: LineDef[] = [
  // ── Income statement ──
  { key: 'revenue', kind: 'income', strong: true, aliases: ['revenue', 'revenues', 'total revenue', 'revenue from operations', 'net revenue', 'net revenues', 'sales', 'net sales', 'total sales', 'turnover', 'operating revenue', 'income from operations', 'total operating revenue'] },
  { key: 'costOfRevenue', kind: 'income', parent: 'revenue', aliases: ['cost of revenue', 'cost of revenues', 'cost of sales', 'cost of goods sold', 'cogs', 'cost of materials consumed', 'direct costs', 'cost of services'] },
  { key: 'grossProfit', kind: 'income', strong: true, signed: true, formula: { plus: ['revenue'], minus: ['costOfRevenue'], required: ['revenue'] }, aliases: ['gross profit', 'gross margin', 'gross profit loss'] },
  { key: 'operatingExpenses', kind: 'income', strong: true, formula: { plus: ['employeeCosts', 'salesMarketing', 'generalAdmin', 'researchDevelopment', 'otherOperatingExpenses'] }, aliases: ['operating expenses', 'total operating expenses', 'opex', 'operating costs'] },
  { key: 'employeeCosts', kind: 'income', parent: 'operatingExpenses', aliases: ['employee benefit expenses', 'employee benefits expense', 'employee costs', 'salaries and wages', 'salaries', 'staff costs', 'payroll', 'personnel expenses'] },
  { key: 'salesMarketing', kind: 'income', parent: 'operatingExpenses', aliases: ['sales and marketing', 'selling and marketing', 'marketing expenses', 'advertising and promotion', 'selling expenses', 'marketing'] },
  { key: 'generalAdmin', kind: 'income', parent: 'operatingExpenses', aliases: ['general and administrative', 'general administrative', 'administrative expenses', 'g and a', 'admin expenses', 'sg and a', 'selling general and administrative'] },
  { key: 'researchDevelopment', kind: 'income', parent: 'operatingExpenses', aliases: ['research and development', 'r and d', 'product development', 'technology expenses'] },
  { key: 'otherOperatingExpenses', kind: 'income', parent: 'operatingExpenses', aliases: ['other expenses', 'other operating expenses', 'other operating costs'] },
  { key: 'totalExpenses', kind: 'income', strong: true, aliases: ['total expenses', 'expenses', 'total expenditure', 'expenditure', 'total costs', 'total expenses for the year'] },
  { key: 'ebitda', kind: 'income', strong: true, signed: true, formula: { plus: ['grossProfit'], minus: ['operatingExpenses'], required: ['grossProfit', 'operatingExpenses'] }, aliases: ['ebitda', 'operating profit before depreciation', 'earnings before interest tax depreciation and amortisation', 'earnings before interest tax depreciation and amortization'] },
  { key: 'depreciation', kind: 'income', parent: 'ebitda', aliases: ['depreciation and amortisation', 'depreciation and amortization', 'depreciation and amortisation expense', 'depreciation and amortization expense', 'depreciation', 'd and a', 'amortisation', 'amortization'] },
  { key: 'ebit', kind: 'income', strong: true, signed: true, formula: { plus: ['ebitda'], minus: ['depreciation'], required: ['ebitda'] }, aliases: ['ebit', 'operating profit', 'operating income', 'operating profit loss', 'earnings before interest and tax', 'earnings before interest and taxes'] },
  { key: 'interestExpense', kind: 'income', parent: 'ebit', aliases: ['finance costs', 'finance cost', 'interest expense', 'interest', 'interest costs', 'interest paid'] },
  { key: 'otherIncome', kind: 'income', parent: 'ebit', signed: true, aliases: ['other income', 'non operating income', 'other non operating income', 'interest income'] },
  { key: 'profitBeforeTax', kind: 'income', strong: true, signed: true, formula: { plus: ['ebit', 'otherIncome'], minus: ['interestExpense'], required: ['ebit'] }, aliases: ['profit before tax', 'profit loss before tax', 'pbt', 'income before tax', 'income before taxes', 'earnings before tax', 'loss before tax'] },
  { key: 'tax', kind: 'income', parent: 'profitBeforeTax', signed: true, aliases: ['tax', 'taxes', 'tax expense', 'income tax', 'income tax expense', 'total tax expense', 'provision for tax', 'current tax'] },
  { key: 'netProfit', kind: 'income', strong: true, signed: true, formula: { plus: ['profitBeforeTax'], minus: ['tax'], required: ['profitBeforeTax'] }, aliases: ['net profit', 'net income', 'net loss', 'net profit loss', 'profit for the year', 'profit for the period', 'loss for the year', 'loss for the period', 'profit after tax', 'pat', 'net earnings', 'profit loss for the year', 'profit loss for the period'] },

  // ── Balance sheet ──
  { key: 'totalAssets', kind: 'balance', strong: true, formula: { plus: ['currentAssets', 'nonCurrentAssets'] }, aliases: ['total assets'] },
  { key: 'currentAssets', kind: 'balance', strong: true, parent: 'totalAssets', formula: { plus: ['cashEquivalents', 'receivables', 'inventory', 'otherCurrentAssets'] }, aliases: ['current assets', 'total current assets'] },
  { key: 'cashEquivalents', kind: 'balance', parent: 'currentAssets', aliases: ['cash and cash equivalents', 'cash and short term investments', 'cash and bank balances', 'cash and bank', 'cash and bank balance', 'cash', 'cash and equivalents', 'cash at bank', 'bank balances'] },
  { key: 'receivables', kind: 'balance', parent: 'currentAssets', aliases: ['trade receivables', 'accounts receivable', 'receivables', 'total receivables', 'debtors', 'sundry debtors'] },
  { key: 'inventory', kind: 'balance', parent: 'currentAssets', aliases: ['inventory', 'inventories', 'total inventory', 'stock'] },
  { key: 'otherCurrentAssets', kind: 'balance', parent: 'currentAssets', aliases: ['other current assets', 'prepaid expenses', 'short term loans and advances', 'loans and advances'] },
  { key: 'nonCurrentAssets', kind: 'balance', strong: true, parent: 'totalAssets', formula: { plus: ['fixedAssets', 'intangibles', 'longTermInvestments', 'otherNonCurrentAssets'] }, aliases: ['non current assets', 'total non current assets', 'fixed assets total', 'long term assets'] },
  { key: 'fixedAssets', kind: 'balance', parent: 'nonCurrentAssets', aliases: ['property plant and equipment', 'net property plant and equipment', 'property plant equipment', 'fixed assets', 'net fixed assets', 'net block', 'tangible assets', 'ppe'] },
  { key: 'intangibles', kind: 'balance', parent: 'nonCurrentAssets', aliases: ['intangible assets', 'intangibles', 'goodwill', 'goodwill and intangibles'] },
  { key: 'longTermInvestments', kind: 'balance', parent: 'nonCurrentAssets', aliases: ['long term investments', 'non current investments', 'investments'] },
  { key: 'otherNonCurrentAssets', kind: 'balance', parent: 'nonCurrentAssets', aliases: ['other non current assets', 'other long term assets', 'other assets', 'deferred tax assets'] },
  { key: 'totalLiabilities', kind: 'balance', strong: true, formula: { plus: ['currentLiabilities', 'nonCurrentLiabilities'] }, aliases: ['total liabilities'] },
  { key: 'currentLiabilities', kind: 'balance', strong: true, parent: 'totalLiabilities', formula: { plus: ['accountsPayable', 'shortTermDebt', 'otherCurrentLiabilities'] }, aliases: ['current liabilities', 'total current liabilities'] },
  { key: 'accountsPayable', kind: 'balance', parent: 'currentLiabilities', aliases: ['accounts payable', 'trade payables', 'payables', 'creditors', 'sundry creditors'] },
  { key: 'shortTermDebt', kind: 'balance', parent: 'currentLiabilities', aliases: ['short term borrowings', 'short term debt', 'current borrowings', 'current portion of long term debt'] },
  { key: 'otherCurrentLiabilities', kind: 'balance', parent: 'currentLiabilities', aliases: ['other current liabilities', 'provisions', 'accrued expenses', 'deferred revenue'] },
  { key: 'nonCurrentLiabilities', kind: 'balance', strong: true, parent: 'totalLiabilities', formula: { plus: ['longTermDebt', 'otherNonCurrentLiabilities'] }, aliases: ['non current liabilities', 'total non current liabilities', 'long term liabilities'] },
  { key: 'longTermDebt', kind: 'balance', parent: 'nonCurrentLiabilities', aliases: ['long term borrowings', 'long term debt', 'non current borrowings', 'borrowings', 'term loans'] },
  { key: 'otherNonCurrentLiabilities', kind: 'balance', parent: 'nonCurrentLiabilities', aliases: ['other non current liabilities', 'other long term liabilities', 'long term provisions', 'deferred tax liabilities'] },
  { key: 'equity', kind: 'balance', strong: true, signed: true, formula: { plus: ['shareCapital', 'reserves'] }, aliases: ['shareholders equity', 'total equity', 'stockholders equity', 'shareholders funds', 'net worth', 'equity', 'total shareholders equity'] },
  { key: 'shareCapital', kind: 'balance', parent: 'equity', aliases: ['share capital', 'equity share capital', 'common stock', 'paid up capital'] },
  { key: 'reserves', kind: 'balance', parent: 'equity', signed: true, aliases: ['reserves and surplus', 'retained earnings', 'other equity', 'accumulated deficit', 'reserves'] },
  { key: 'totalLiabilitiesEquity', kind: 'balance', strong: true, formula: { plus: ['totalLiabilities', 'equity'], required: ['totalLiabilities', 'equity'] }, aliases: ['total liabilities and equity', 'total equity and liabilities', 'total liabilities and shareholders equity', 'total liabilities and stockholders equity'] },

  // ── Cash flow ──
  { key: 'openingCash', kind: 'cashflow', strong: true, signed: true, aliases: ['opening cash balance', 'opening cash', 'cash at beginning of period', 'cash at beginning of year', 'cash and cash equivalents at beginning of period', 'cash and cash equivalents at beginning of the year', 'beginning cash'] },
  { key: 'operatingCashFlow', kind: 'cashflow', signed: true, aliases: ['cash flow from operating activities', 'net cash from operating activities', 'net cash flow from operating activities', 'operating activities', 'net cash used in operating activities', 'net cash provided by operating activities', 'cash from operations'] },
  { key: 'investingCashFlow', kind: 'cashflow', signed: true, aliases: ['cash flow from investing activities', 'net cash from investing activities', 'net cash flow from investing activities', 'investing activities', 'net cash used in investing activities', 'net cash provided by investing activities'] },
  { key: 'financingCashFlow', kind: 'cashflow', signed: true, aliases: ['cash flow from financing activities', 'net cash from financing activities', 'net cash flow from financing activities', 'financing activities', 'net cash used in financing activities', 'net cash provided by financing activities'] },
  { key: 'netChangeInCash', kind: 'cashflow', strong: true, signed: true, formula: { plus: ['operatingCashFlow', 'investingCashFlow', 'financingCashFlow'] }, aliases: ['net change in cash', 'net increase in cash', 'net decrease in cash', 'net increase decrease in cash', 'net increase decrease in cash and cash equivalents', 'net cash flow', 'net change in cash and cash equivalents'] },
  { key: 'closingCash', kind: 'cashflow', strong: true, signed: true, formula: { plus: ['openingCash', 'netChangeInCash'], required: ['openingCash', 'netChangeInCash'] }, aliases: ['closing cash balance', 'closing cash', 'cash at end of period', 'cash at end of year', 'cash and cash equivalents at end of period', 'cash and cash equivalents at end of the year', 'ending cash'] },
];

export const LINE_BY_KEY = new Map(LINES.map(l => [l.key, l]));
export const linesOf = (kind: StatementKind) => LINES.filter(l => l.kind === kind);

export type StatementValues = Record<string, number | null>;

export interface FinancialStatements {
  /** How the figures were captured. Both is fine: a document imported, then corrected by hand. */
  source: 'manual' | 'document';
  /** Names of the documents the figures were read from (the files themselves are on Finance_Documents). */
  documentNames: string[];
  values: StatementValues;
}

export const emptyStatements = (): FinancialStatements => ({ source: 'manual', documentNames: [], values: {} });

/** True when at least one line has a figure. */
export const hasStatements = (s: FinancialStatements | null | undefined): s is FinancialStatements =>
  !!s && Object.values(s.values).some(v => v !== null && v !== undefined);

export const hasKind = (s: FinancialStatements | null | undefined, kind: StatementKind): boolean =>
  !!s && linesOf(kind).some(l => typeof s.values[l.key] === 'number');

// ─── Storage (the Financial_Statements large textarea) ───────────────────────

const toNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseStatements(raw: unknown): FinancialStatements | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const vals = (o.values && typeof o.values === 'object' ? o.values : {}) as Record<string, unknown>;
    const values: StatementValues = {};
    for (const l of LINES) { const n = toNum(vals[l.key]); if (n !== null) values[l.key] = n; }
    const s: FinancialStatements = {
      source: o.source === 'document' ? 'document' : 'manual',
      documentNames: Array.isArray(o.documentNames) ? o.documentNames.map(String).slice(0, 10) : [],
      values,
    };
    return hasStatements(s) ? s : null;
  } catch { return null; }
}

/** Only known lines with a figure are written; an empty set is written as null (field left blank). */
export function stringifyStatements(s: FinancialStatements | null | undefined): string | null {
  if (!hasStatements(s)) return null;
  const values: StatementValues = {};
  for (const l of LINES) { const v = s.values[l.key]; if (typeof v === 'number' && Number.isFinite(v)) values[l.key] = v; }
  return JSON.stringify({ v: 1, source: s.source, documentNames: s.documentNames, values });
}

// ─── Derived totals ──────────────────────────────────────────────────────────

export interface ResolvedStatements { values: StatementValues; derived: Set<string> }

/**
 * Entered figures, plus every blank total that can be worked out. Totals build
 * on other totals (net profit ← PBT ← EBIT ← EBITDA ← gross profit; total
 * assets ← current assets ← cash …), so each total resolves its parts first.
 */
export function resolveStatements(values: StatementValues): ResolvedStatements {
  const out: StatementValues = { ...values };
  const derived = new Set<string>();
  const done = new Set<string>();
  const resolve = (key: string): number | null => {
    if (typeof out[key] === 'number') return out[key] as number;
    const l = LINE_BY_KEY.get(key);
    if (!l?.formula || done.has(key)) return null;
    done.add(key);
    const parts = [...l.formula.plus, ...(l.formula.minus ?? [])];
    const got = new Map(parts.map(p => [p, resolve(p)]));
    const known = (p: string) => got.get(p) !== null;
    if (l.formula.required ? !l.formula.required.every(known) : !parts.some(known)) return null;
    const val = (p: string) => got.get(p) ?? 0;
    const v = l.formula.plus.reduce((sum, p) => sum + val(p), 0) - (l.formula.minus ?? []).reduce((sum, p) => sum + val(p), 0);
    out[key] = v;
    derived.add(key);
    return v;
  };
  for (const l of LINES) resolve(l.key);
  return { values: out, derived };
}

/** Balance sheet check: assets vs liabilities + equity (null when either side is unknown). */
export function balanceGap(r: ResolvedStatements): number | null {
  const a = r.values.totalAssets, le = r.values.totalLiabilitiesEquity;
  return typeof a === 'number' && typeof le === 'number' ? a - le : null;
}

/** Cash flow check: opening + net change vs closing (null when unknown). */
export function cashGap(r: ResolvedStatements): number | null {
  const { openingCash: o, netChangeInCash: n, closingCash: c } = r.values;
  return typeof o === 'number' && typeof n === 'number' && typeof c === 'number' ? o + n - c : null;
}

export interface Ratio { key: string; kind: StatementKind; value: number | null; unit: '%' | 'x' }

const div = (a: number | null | undefined, b: number | null | undefined) =>
  typeof a === 'number' && typeof b === 'number' && b !== 0 ? a / b : null;

/** Ratios shown under each statement. Null when an input is missing or the divisor is zero. */
export function ratios(r: ResolvedStatements): Ratio[] {
  const v = r.values;
  const pct = (x: number | null) => (x === null ? null : x * 100);
  const debt = typeof v.shortTermDebt === 'number' || typeof v.longTermDebt === 'number' ? (v.shortTermDebt ?? 0) + (v.longTermDebt ?? 0) : null;
  return [
    { key: 'grossMargin', kind: 'income', value: pct(div(v.grossProfit, v.revenue)), unit: '%' },
    { key: 'ebitdaMargin', kind: 'income', value: pct(div(v.ebitda, v.revenue)), unit: '%' },
    { key: 'operatingMargin', kind: 'income', value: pct(div(v.ebit, v.revenue)), unit: '%' },
    { key: 'netMargin', kind: 'income', value: pct(div(v.netProfit, v.revenue)), unit: '%' },
    { key: 'currentRatio', kind: 'balance', value: div(v.currentAssets, v.currentLiabilities), unit: 'x' },
    { key: 'debtToEquity', kind: 'balance', value: div(debt, v.equity), unit: 'x' },
  ];
}

// ─── Validation & form helpers ───────────────────────────────────────────────

export type StatementInput = Record<string, string>;

export const statementInputFrom = (s: FinancialStatements | null | undefined): StatementInput =>
  Object.fromEntries(LINES.map(l => [l.key, typeof s?.values[l.key] === 'number' ? String(s!.values[l.key]) : '']));

export function validateStatementInput(input: StatementInput): Record<string, 'number' | 'negative'> {
  const errors: Record<string, 'number' | 'negative'> = {};
  for (const l of LINES) {
    const raw = (input[l.key] ?? '').trim();
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) errors[l.key] = 'number';
    else if (n < 0 && !l.signed) errors[l.key] = 'negative';
  }
  return errors;
}

export function toStatementValues(input: StatementInput): StatementValues {
  const out: StatementValues = {};
  for (const l of LINES) {
    const raw = (input[l.key] ?? '').trim();
    if (raw && Number.isFinite(Number(raw))) out[l.key] = Number(raw);
  }
  return out;
}

/**
 * Key metrics the statements already answer — offered to fill the metric
 * fields that are still empty, never to overwrite one the user typed.
 */
export function metricsFromStatements(values: StatementValues): { revenue: number | null; expenses: number | null; netProfit: number | null; cash: number | null } {
  const r = resolveStatements(values).values;
  const costs = r.totalExpenses ?? (typeof r.costOfRevenue === 'number' && typeof r.operatingExpenses === 'number' ? r.costOfRevenue + r.operatingExpenses : null);
  return {
    revenue: r.revenue ?? null,
    expenses: costs,
    netProfit: r.netProfit ?? null,
    cash: r.cashEquivalents ?? r.closingCash ?? null,
  };
}

// ─── Display units ───────────────────────────────────────────────────────────

export const UNITS = { units: 1, thousands: 1e3, lakhs: 1e5, millions: 1e6, crores: 1e7, billions: 1e9 } as const;
export type Unit = keyof typeof UNITS;

/** The unit a table reads best in: crores/lakhs for INR, millions/thousands otherwise. */
export function bestUnit(values: number[], currency: string): Unit {
  const max = Math.max(0, ...values.map(Math.abs));
  // Pick the unit that keeps the biggest figure readable without decimals on the
  // smaller lines (a $118K revenue shown "in millions" would read 0.12).
  if (currency === 'INR') return max >= 1e8 ? 'crores' : max >= 1e5 ? 'lakhs' : 'units';
  return max >= 1e10 ? 'billions' : max >= 1e7 ? 'millions' : max >= 1e4 ? 'thousands' : 'units';
}
