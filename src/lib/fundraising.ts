/**
 * Fundraising & Funding — pure helpers (no I/O) for the `Fundraising_Funding`
 * module: one record per round a founder is raising (or has raised).
 *
 * The central rule is the difference between what the FOUNDER says and what
 * an INVESTOR has confirmed:
 *  - Target / minimum raise, valuation terms and "amount raised" are the
 *    founder's own figures — estimates and targets, shown as "founder-reported".
 *  - `Confirmed_Amount` / `Confirmation_Status` are written only by the investor
 *    team (the founder's portal profile has them read-only and the app never
 *    sends them from a founder), and only a Confirmed status counts as a
 *    completed investment.
 * A founder-reported amount is never shown as confirmed, and nothing is ever
 * added up across currencies.
 */

export const ROUND_STATUSES = ['Planning', 'Actively Raising', 'Term Sheet', 'Closing', 'Closed', 'On Hold', 'Cancelled'] as const;
export const OPEN_STATUSES = ['Planning', 'Actively Raising', 'Term Sheet', 'Closing', 'On Hold'];
export const CONFIRMATION = { unconfirmed: 'Unconfirmed', confirmed: 'Confirmed', query: 'Query Raised' } as const;

/** Where a conversation with one investor stands. Stored in JSON, so the list is code. */
export const CONVERSATION_STAGES = ['Intro', 'In Discussion', 'Due Diligence', 'Term Sheet', 'Committed', 'Passed'] as const;
export type ConversationStage = (typeof CONVERSATION_STAGES)[number];

/** Common use-of-funds buckets offered as suggestions; any text is allowed. */
export const FUND_CATEGORIES = ['Product & Engineering', 'Sales & Marketing', 'Hiring', 'Operations', 'Working Capital', 'Research & Development', 'Debt Repayment', 'Other'];

export interface UseOfFundsItem { id: string; category: string; percent: number | null; amount: number | null; note: string }

export interface Conversation {
  id: string;
  investor: string;
  firm: string;
  stage: ConversationStage;
  /** What the founder expects this investor to put in — an estimate, never a confirmation. */
  expectedAmount: number | null;
  lastContact: string;
  nextStep: string;
  nextStepDate: string;
  note: string;
  updatedAt: string;
}

export interface FundraisingRound {
  id: string;
  name: string;
  founderCompanyId: string;
  stage: string;
  instrument: string;
  status: string;
  currency: string;
  targetRaise: number | null;
  minimumRaise: number | null;
  amountRaised: number | null;
  preMoney: number | null;
  valuationCap: number | null;
  discountRate: number | null;
  openedOn: string;
  targetCloseDate: string;
  closedOn: string;
  leadInvestor: string;
  useOfFunds: UseOfFundsItem[];
  conversations: Conversation[];
  supportingDetails: string;
  founderEmail: string;
  lastUpdatedBy: string;
  confirmationStatus: string;
  confirmedAmount: number | null;
  confirmedOn: string;
  confirmedBy: string;
  confirmationNote: string;
  investmentId: string;
  investmentName: string;
  modifiedTime: string;
  createdTime: string;
}

export const isOpen = (r: { status: string }) => OPEN_STATUSES.includes(r.status);
export const isConfirmed = (r: { confirmationStatus: string; confirmedAmount: number | null }) =>
  r.confirmationStatus === CONFIRMATION.confirmed && r.confirmedAmount !== null;

// ─── JSON fields ─────────────────────────────────────────────────────────────

/** Large text fields hold 32,000 characters; refuse past 30,000 rather than truncate. */
export const JSON_LIMIT = 30000;
export class FundraisingFieldFullError extends Error {
  constructor() { super('FIELD_FULL'); this.name = 'FundraisingFieldFullError'; }
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseUseOfFunds(raw: unknown): UseOfFundsItem[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(x => x && typeof x === 'object').map((x, i) => ({
      id: s(x.id) || `u${i}`, category: s(x.category), percent: n(x.percent), amount: n(x.amount), note: s(x.note),
    })).filter(x => x.category) : [];
  } catch { return []; }
}

export function parseConversations(raw: unknown): Conversation[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(x => x && typeof x === 'object').map((x, i) => ({
      id: s(x.id) || `c${i}`, investor: s(x.investor), firm: s(x.firm),
      stage: (CONVERSATION_STAGES as readonly string[]).includes(x.stage) ? x.stage : 'Intro',
      expectedAmount: n(x.expectedAmount), lastContact: s(x.lastContact), nextStep: s(x.nextStep),
      nextStepDate: s(x.nextStepDate), note: s(x.note), updatedAt: s(x.updatedAt),
    })).filter(x => x.investor || x.firm) : [];
  } catch { return []; }
}

/** Serialize a JSON list for a large text field, refusing (never truncating) past the limit. */
export function stringifyList(list: unknown[]): string | null {
  if (list.length === 0) return null;
  const out = JSON.stringify(list);
  if (out.length > JSON_LIMIT) throw new FundraisingFieldFullError();
  return out;
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ─── Figures ─────────────────────────────────────────────────────────────────

export interface RoundFigures {
  target: number | null;
  minimum: number | null;
  /** Founder-reported amount raised. */
  reported: number | null;
  /** Investor-confirmed amount — only when the confirmation status is Confirmed. */
  confirmed: number | null;
  /** Sum of expected amounts from conversations marked Committed (founder estimates). */
  softCommitted: number | null;
  /** Sum of expected amounts from conversations still in progress (not Committed / Passed). */
  pipeline: number | null;
  /** Percent of target, each capped to 0–100 for drawing; null without a target. */
  confirmedPct: number | null;
  reportedPct: number | null;
  minimumPct: number | null;
}

const sum = (xs: Array<number | null>): number | null => {
  const vals = xs.filter((x): x is number => x !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};
const pctOf = (v: number | null, of: number | null) => (v === null || of === null || of <= 0 ? null : Math.max(0, Math.min(100, (v / of) * 100)));

export function roundFigures(r: FundraisingRound): RoundFigures {
  const confirmed = isConfirmed(r) ? r.confirmedAmount : null;
  const softCommitted = sum(r.conversations.filter(c => c.stage === 'Committed').map(c => c.expectedAmount));
  const pipeline = sum(r.conversations.filter(c => c.stage !== 'Committed' && c.stage !== 'Passed').map(c => c.expectedAmount));
  return {
    target: r.targetRaise, minimum: r.minimumRaise, reported: r.amountRaised, confirmed, softCommitted, pipeline,
    confirmedPct: pctOf(confirmed, r.targetRaise), reportedPct: pctOf(r.amountRaised, r.targetRaise), minimumPct: pctOf(r.minimumRaise, r.targetRaise),
  };
}

/** Totals per currency — never summed across currencies. */
export function totalsByCurrency(rounds: FundraisingRound[]): Array<{ currency: string; target: number | null; reported: number | null; confirmed: number | null }> {
  const by = new Map<string, FundraisingRound[]>();
  for (const r of rounds) if (r.status !== 'Cancelled') by.set(r.currency || '—', [...(by.get(r.currency || '—') ?? []), r]);
  return [...by.entries()].map(([currency, rs]) => ({
    currency,
    target: sum(rs.filter(isOpen).map(r => r.targetRaise)),
    reported: sum(rs.map(r => r.amountRaised)),
    confirmed: sum(rs.map(r => (isConfirmed(r) ? r.confirmedAmount : null))),
  }));
}

/** The round the founder is working on now: the newest open one, else the newest. */
export function currentRound(rounds: FundraisingRound[]): FundraisingRound | null {
  const byNew = [...rounds].sort((a, b) => (b.openedOn || b.createdTime).localeCompare(a.openedOn || a.createdTime));
  return byNew.find(isOpen) ?? byNew[0] ?? null;
}

export function allocatedPercent(items: UseOfFundsItem[]): number {
  return Math.round(items.reduce((a, x) => a + (x.percent ?? 0), 0) * 10) / 10;
}

export function daysBetween(fromIso: string, toIso: string): number | null {
  if (!fromIso || !toIso) return null;
  const a = Date.parse(fromIso.slice(0, 10)), b = Date.parse(toIso.slice(0, 10));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
}

// ─── Form ────────────────────────────────────────────────────────────────────

export interface RoundInput {
  name: string; stage: string; instrument: string; status: string; currency: string;
  targetRaise: string; minimumRaise: string; amountRaised: string; preMoney: string; valuationCap: string; discountRate: string;
  openedOn: string; targetCloseDate: string; closedOn: string; leadInvestor: string;
  useOfFunds: UseOfFundsItem[]; supportingDetails: string;
}

export const emptyRoundInput = (currency = 'INR'): RoundInput => ({
  name: '', stage: '', instrument: '', status: 'Planning', currency, targetRaise: '', minimumRaise: '', amountRaised: '',
  preMoney: '', valuationCap: '', discountRate: '', openedOn: '', targetCloseDate: '', closedOn: '', leadInvestor: '',
  useOfFunds: [], supportingDetails: '',
});

const str = (v: number | null) => (v === null ? '' : String(v));
export const inputFromRound = (r: FundraisingRound): RoundInput => ({
  name: r.name, stage: r.stage, instrument: r.instrument, status: r.status, currency: r.currency,
  targetRaise: str(r.targetRaise), minimumRaise: str(r.minimumRaise), amountRaised: str(r.amountRaised), preMoney: str(r.preMoney),
  valuationCap: str(r.valuationCap), discountRate: str(r.discountRate), openedOn: r.openedOn, targetCloseDate: r.targetCloseDate,
  closedOn: r.closedOn, leadInvestor: r.leadInvestor, useOfFunds: r.useOfFunds, supportingDetails: r.supportingDetails,
});

export type RoundErrorKey =
  | 'name' | 'stage' | 'instrument' | 'status' | 'currency' | 'targetRaise' | 'minimumRaise' | 'amountRaised'
  | 'preMoney' | 'valuationCap' | 'discountRate' | 'targetCloseDate' | 'closedOn' | 'useOfFunds';
export type RoundErrors = Partial<Record<RoundErrorKey, 'required' | 'number' | 'negative' | 'aboveTarget' | 'beforeOpen' | 'over100' | 'percentRange'>>;

export const toNumber = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw));

/** Required: name, stage, instrument, status, currency and a positive target. Everything else optional but must be sane. */
export function validateRound(i: RoundInput): RoundErrors {
  const e: RoundErrors = {};
  if (!i.name.trim()) e.name = 'required';
  if (!i.stage) e.stage = 'required';
  if (!i.instrument) e.instrument = 'required';
  if (!i.status) e.status = 'required';
  if (!i.currency) e.currency = 'required';
  for (const k of ['targetRaise', 'minimumRaise', 'amountRaised', 'preMoney', 'valuationCap', 'discountRate'] as const) {
    const raw = i[k].trim();
    if (raw === '') continue;
    const v = Number(raw);
    if (!Number.isFinite(v)) e[k] = 'number';
    else if (v < 0) e[k] = 'negative';
  }
  if (!i.targetRaise.trim()) e.targetRaise = 'required';
  else if (!e.targetRaise && Number(i.targetRaise) <= 0) e.targetRaise = 'negative';
  const target = toNumber(i.targetRaise), min = toNumber(i.minimumRaise);
  if (!e.minimumRaise && min !== null && target !== null && min > target) e.minimumRaise = 'aboveTarget';
  if (!e.discountRate && i.discountRate.trim() && Number(i.discountRate) > 100) e.discountRate = 'percentRange';
  if (i.openedOn && i.targetCloseDate && i.targetCloseDate < i.openedOn) e.targetCloseDate = 'beforeOpen';
  if (i.openedOn && i.closedOn && i.closedOn < i.openedOn) e.closedOn = 'beforeOpen';
  if (i.useOfFunds.some(x => x.percent !== null && (x.percent < 0 || x.percent > 100))) e.useOfFunds = 'percentRange';
  else if (allocatedPercent(i.useOfFunds) > 100) e.useOfFunds = 'over100';
  return e;
}
