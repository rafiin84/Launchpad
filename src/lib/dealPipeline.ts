/**
 * Deal Flow Pipeline — the pure logic behind the `Deal_Flow_Pipeline` module.
 *
 * A deal is one qualified opportunity after screening. Its evaluation, due
 * diligence checklist, activity log and stage history are JSON arrays/objects
 * in large-text fields on the deal's own record (the same JSON-in-a-field
 * pattern as Timeline_Events and Cash_Flows), so the feature stays one module.
 *
 * Stages are read from the CRM picklist (configurable in Zoho Setup with no
 * deploy). The only stage names code reasons about are the two closing ones.
 *
 * Pure functions, no I/O.
 */

/** Used only when the CRM picklist can't be read. CRM's own order wins otherwise. */
export const FALLBACK_STAGES = [
  'Qualified', 'First Meeting', 'Evaluation', 'Due Diligence', 'Investment Committee',
  'Term Sheet', 'Closing', 'Invested', 'Passed',
] as const;
export const WON_STAGE = 'Invested';
export const LOST_STAGE = 'Passed';
export const PRIORITIES = ['High', 'Medium', 'Low'] as const;
export const PASS_REASONS = [
  'Team', 'Market Size', 'Product', 'Traction', 'Valuation', 'Terms', 'Thesis Fit', 'Competition', 'Founder Withdrew', 'Other',
] as const;
export const DEAL_SOURCES = ['Application', 'Referral', 'Inbound', 'Outbound', 'Event', 'Co-investor', 'Other'] as const;

export const isClosedStage = (stage: string): boolean => stage === WON_STAGE || stage === LOST_STAGE;
export const priorityRank = (p: string): number => {
  const i = (PRIORITIES as readonly string[]).indexOf(p);
  return i === -1 ? PRIORITIES.length : i;
};

/** A large-text field holds 32,000 characters; refuse a write before CRM would truncate it. */
export const MAX_JSON_CHARS = 30_000;
export class DealFieldFullError extends Error {
  constructor() { super('DEAL_FIELD_FULL'); this.name = 'DealFieldFullError'; }
}

export function stringifyGuarded(value: unknown): string {
  const json = JSON.stringify(value);
  if (json.length > MAX_JSON_CHARS) throw new DealFieldFullError();
  return json;
}

const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
function parseJson(json: string): unknown {
  if (!json || !json.trim()) return null;
  try { return JSON.parse(json); } catch { return null; }
}
const records = (raw: unknown): Record<string, unknown>[] =>
  Array.isArray(raw) ? raw.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];

export const newId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export interface Actor { name: string; email: string }

// ─── Stage history ───────────────────────────────────────────────────────────

export interface StageChange {
  id: string;
  /** null for the entry that opened the deal. */
  from: string | null;
  to: string;
  /** ISO timestamp. */
  at: string;
  by: string;
  byEmail: string;
  note: string;
  passReason: string;
}

/** Oldest first. Malformed entries are dropped, never thrown. */
export function parseStageHistory(json: string): StageChange[] {
  return records(parseJson(json))
    .filter(e => s(e.to) && s(e.at))
    .map(e => ({
      id: s(e.id) || newId('st'),
      from: e.from === null || e.from === undefined || e.from === '' ? null : s(e.from),
      to: s(e.to), at: s(e.at), by: s(e.by), byEmail: s(e.byEmail), note: s(e.note), passReason: s(e.passReason),
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

export function stageChange(from: string | null, to: string, actor: Actor, note = '', passReason = '', now = new Date()): StageChange {
  return { id: newId('st'), from, to, at: now.toISOString(), by: actor.name, byEmail: actor.email, note: note.trim(), passReason };
}

export interface StageSpan extends StageChange {
  /** When the deal left this stage; null while it is still there. */
  until: string | null;
  days: number;
}

/** Each entry with how long the deal stayed in that stage. */
export function stageSpans(history: StageChange[], now = new Date()): StageSpan[] {
  return history.map((h, i) => {
    const until = history[i + 1]?.at ?? null;
    const end = until ? new Date(until) : now;
    return { ...h, until, days: Math.max(0, Math.floor((end.getTime() - new Date(h.at).getTime()) / 86_400_000)) };
  });
}

/** Whole days since `sinceIso`; null when unknown. */
export function daysSince(sinceIso: string, now = new Date()): number | null {
  if (!sinceIso) return null;
  const t = new Date(sinceIso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}

// ─── Next action ─────────────────────────────────────────────────────────────

export type ActionState = 'none' | 'overdue' | 'today' | 'upcoming' | 'undated';

const todayISO = (now: Date) => {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 10);
};

export function nextActionState(action: string, date: string, stage: string, now = new Date()): ActionState {
  if (!action.trim() || isClosedStage(stage)) return 'none';
  if (!date) return 'undated';
  const today = todayISO(now);
  if (date < today) return 'overdue';
  if (date === today) return 'today';
  return 'upcoming';
}

// ─── Evaluation ──────────────────────────────────────────────────────────────

export const EVAL_CRITERIA = ['team', 'market', 'product', 'traction', 'businessModel', 'financials', 'competition'] as const;
export type CriterionKey = (typeof EVAL_CRITERIA)[number];
export const RECOMMENDATIONS = ['strong_yes', 'yes', 'neutral', 'no', 'strong_no'] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number] | '';

export interface CriterionScore { key: CriterionKey; score: number | null; notes: string }

export interface Evaluation {
  criteria: CriterionScore[];
  recommendation: Recommendation;
  strengths: string;
  risks: string;
  summary: string;
  updatedBy: string;
  updatedByEmail: string;
  updatedAt: string;
}

export function emptyEvaluation(): Evaluation {
  return {
    criteria: EVAL_CRITERIA.map(key => ({ key, score: null, notes: '' })),
    recommendation: '', strengths: '', risks: '', summary: '', updatedBy: '', updatedByEmail: '', updatedAt: '',
  };
}

export function parseEvaluation(json: string): Evaluation {
  const raw = parseJson(json);
  const base = emptyEvaluation();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const e = raw as Record<string, unknown>;
  const byKey = new Map(records(e.criteria).map(c => [s(c.key), c]));
  const rec = s(e.recommendation);
  return {
    criteria: base.criteria.map(c => {
      const saved = byKey.get(c.key);
      const n = saved ? Number(saved.score) : NaN;
      return { key: c.key, score: Number.isInteger(n) && n >= 1 && n <= 5 ? n : null, notes: saved ? s(saved.notes) : '' };
    }),
    recommendation: (RECOMMENDATIONS as readonly string[]).includes(rec) ? (rec as Recommendation) : '',
    strengths: s(e.strengths), risks: s(e.risks), summary: s(e.summary),
    updatedBy: s(e.updatedBy), updatedByEmail: s(e.updatedByEmail), updatedAt: s(e.updatedAt),
  };
}

/** Average of the criteria that have a score — an unscored criterion is left out, never counted as 0. */
export function evaluationScore(e: Evaluation): { average: number | null; scored: number } {
  const scores = e.criteria.map(c => c.score).filter((n): n is number => n !== null);
  return { average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null, scored: scores.length };
}

export const hasEvaluation = (e: Evaluation): boolean =>
  evaluationScore(e).scored > 0 || !!e.recommendation || !!(e.summary || e.strengths || e.risks).trim();

// ─── Due diligence ───────────────────────────────────────────────────────────

export const DD_AREAS = ['Legal', 'Financial', 'Commercial', 'Technical', 'Team', 'Regulatory', 'Other'] as const;
export const DD_STATUSES = ['not_started', 'in_progress', 'done', 'issue', 'na'] as const;
export type DDStatus = (typeof DD_STATUSES)[number];

export interface DDItem {
  id: string;
  area: string;
  title: string;
  status: DDStatus;
  owner: string;
  dueDate: string;
  notes: string;
  updatedAt: string;
}

/** The starting checklist offered for a deal with none saved yet. Nothing is written until the user saves. */
export const DEFAULT_DD_ITEMS: Array<{ area: (typeof DD_AREAS)[number]; title: string }> = [
  { area: 'Legal', title: 'Incorporation documents and good standing' },
  { area: 'Legal', title: 'Cap table and shareholder agreements' },
  { area: 'Legal', title: 'IP ownership and assignments' },
  { area: 'Legal', title: 'Material contracts and litigation' },
  { area: 'Financial', title: 'Historical financial statements' },
  { area: 'Financial', title: 'Financial model and projections' },
  { area: 'Financial', title: 'Burn, runway and use of funds' },
  { area: 'Commercial', title: 'Customer references' },
  { area: 'Commercial', title: 'Market sizing and competition' },
  { area: 'Technical', title: 'Product and technology review' },
  { area: 'Team', title: 'Founder background and reference checks' },
  { area: 'Regulatory', title: 'Regulatory and compliance review' },
];

export function defaultChecklist(now = new Date()): DDItem[] {
  return DEFAULT_DD_ITEMS.map(i => ({
    id: newId('dd'), area: i.area, title: i.title, status: 'not_started', owner: '', dueDate: '', notes: '', updatedAt: now.toISOString(),
  }));
}

export function parseDueDiligence(json: string): DDItem[] {
  return records(parseJson(json))
    .filter(i => s(i.title).trim())
    .map(i => {
      const st = s(i.status);
      return {
        id: s(i.id) || newId('dd'),
        area: s(i.area) || 'Other',
        title: s(i.title).trim(),
        status: (DD_STATUSES as readonly string[]).includes(st) ? (st as DDStatus) : 'not_started',
        owner: s(i.owner), dueDate: s(i.dueDate), notes: s(i.notes), updatedAt: s(i.updatedAt),
      };
    });
}

/** Done + not-applicable over the whole list. Null when there is no checklist. */
export function ddProgress(items: DDItem[]): { pct: number | null; done: number; issues: number; total: number } {
  const total = items.length;
  const done = items.filter(i => i.status === 'done' || i.status === 'na').length;
  const issues = items.filter(i => i.status === 'issue').length;
  return { pct: total ? Math.round((done / total) * 100) : null, done, issues, total };
}

// ─── Activities ──────────────────────────────────────────────────────────────

export const ACTIVITY_TYPES = ['Call', 'Meeting', 'Email', 'Note', 'Follow-up', 'Other'] as const;

export interface DealActivity {
  id: string;
  type: string;
  title: string;
  /** YYYY-MM-DD — when it happened (or is due, for a Follow-up). */
  date: string;
  details: string;
  by: string;
  byEmail: string;
  createdAt: string;
}

/** Newest first. */
export function parseActivities(json: string): DealActivity[] {
  return records(parseJson(json))
    .filter(a => s(a.title).trim())
    .map(a => ({
      id: s(a.id) || newId('act'), type: s(a.type) || 'Other', title: s(a.title).trim(), date: s(a.date),
      details: s(a.details), by: s(a.by), byEmail: s(a.byEmail), createdAt: s(a.createdAt),
    }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt.localeCompare(a.createdAt));
}

export function buildActivity(
  input: { type: string; title: string; date: string; details: string }, actor: Actor, now = new Date(),
): DealActivity {
  return {
    id: newId('act'), type: input.type, title: input.title.trim(), date: input.date, details: input.details.trim(),
    by: actor.name, byEmail: actor.email, createdAt: now.toISOString(),
  };
}

// ─── Investment terms ────────────────────────────────────────────────────────

/** Post-money and ownership implied by the proposed terms — only when both inputs are recorded. */
export function impliedTerms(amount: number | null, preMoney: number | null): { postMoney: number | null; ownershipPct: number | null } {
  if (amount === null || preMoney === null || amount < 0 || preMoney <= 0) return { postMoney: null, ownershipPct: null };
  const post = preMoney + amount;
  return { postMoney: post, ownershipPct: post > 0 ? (amount / post) * 100 : null };
}

/** Expected amount weighted by probability — only for deals that have both. */
export function weightedAmount(amount: number | null, probability: number | null): number | null {
  if (amount === null || probability === null) return null;
  return amount * (Math.min(100, Math.max(0, probability)) / 100);
}
