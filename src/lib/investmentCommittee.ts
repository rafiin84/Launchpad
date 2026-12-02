/**
 * Investment Committee — the pure logic behind the `Investment_Committee` module.
 *
 * One CRM record per committee meeting. Its members, agenda (with each item's
 * conflicts, votes and resolution), investment memos, document index and
 * decision history are JSON in large-text fields on that record.
 *
 * The decision history is append-only and hash-chained: every entry carries the
 * SHA-256 of the previous one, so an entry edited or removed outside the app
 * (e.g. directly in CRM) breaks the chain and the page says so. The app itself
 * never edits or deletes an entry; a correction is a new "amendment" entry.
 *
 * Pure functions apart from `sha256` (Web Crypto).
 */

export const MEMBER_ROLES = ['Chair', 'Member', 'Secretary', 'Observer'] as const;
export const APPROVAL_RULES = ['Simple Majority', 'Two-Thirds Majority', 'Unanimous'] as const;
export const MEETING_STATUSES = ['Scheduled', 'In Progress', 'Completed', 'Cancelled'] as const;
export const VOTE_OPTIONS = ['approve', 'reject', 'abstain', 'defer', 'conditional'] as const;
export type VoteOption = (typeof VOTE_OPTIONS)[number];
export const OUTCOMES = ['approved', 'conditional', 'rejected', 'deferred', 'abstained'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type Attendance = 'present' | 'absent' | 'unknown';

export interface Actor { name: string; email: string }

export interface CommitteeMember {
  email: string;
  name: string;
  userId: string;
  role: string;
  voting: boolean;
  attendance: Attendance;
}

export interface Conflict {
  id: string;
  memberEmail: string;
  memberName: string;
  nature: string;
  recused: boolean;
  at: string;
  recordedBy: string;
}

export interface Vote {
  memberEmail: string;
  memberName: string;
  vote: VoteOption;
  rationale: string;
  conditions: string;
  at: string;
  recordedBy: string;
  recordedByEmail: string;
}

export type Tally = Record<VoteOption, number>;

export interface Resolution {
  outcome: Outcome;
  rationale: string;
  conditions: string;
  decidedAt: string;
  decidedBy: string;
  decidedByEmail: string;
  tally: Tally;
  eligible: number;
  present: number;
  quorumRequired: number;
  quorumMet: boolean;
  rule: string;
  /** What the votes indicated under the rule; null when no votes were cast. */
  suggested: Outcome | null;
}

export interface AgendaItem {
  id: string;
  title: string;
  dealId: string;
  dealName: string;
  presenter: string;
  durationMins: number | null;
  confidential: boolean;
  conflicts: Conflict[];
  votes: Vote[];
  resolution: Resolution | null;
  createdAt: string;
}

export interface InvestmentMemo {
  itemId: string;
  summary: string;
  thesis: string;
  risks: string;
  recommendation: string;
  proposedAmount: number | null;
  currency: string;
  terms: string;
  updatedAt: string;
  updatedBy: string;
}

export interface DocIndexEntry {
  attachmentId: string;
  itemId: string;
  confidential: boolean;
  uploadedBy: string;
  uploadedAt: string;
}

export const HISTORY_TYPES = [
  'meeting_created', 'meeting_updated', 'members_updated', 'attendance', 'item_added', 'item_updated', 'memo_saved',
  'conflict', 'vote', 'resolution', 'amendment', 'document', 'minutes_finalized',
] as const;
export type HistoryType = (typeof HISTORY_TYPES)[number];

export interface HistoryEntry {
  seq: number;
  type: HistoryType;
  itemId: string;
  summary: string;
  data: Record<string, unknown>;
  at: string;
  by: string;
  byEmail: string;
  prevHash: string;
  hash: string;
}

export type NewHistory = Pick<HistoryEntry, 'type' | 'summary'> & { itemId?: string; data?: Record<string, unknown> };

// ─── Parsing ─────────────────────────────────────────────────────────────────

/** A large-text field holds 32,000 characters; refuse a write before CRM would truncate it. */
export const MAX_JSON_CHARS = 30_000;
export class CommitteeFieldFullError extends Error {
  constructor() { super('COMMITTEE_FIELD_FULL'); this.name = 'CommitteeFieldFullError'; }
}
export function stringifyGuarded(value: unknown): string {
  const json = JSON.stringify(value);
  if (json.length > MAX_JSON_CHARS) throw new CommitteeFieldFullError();
  return json;
}

const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
function parseJson(json: string): unknown {
  if (!json || !json.trim()) return null;
  try { return JSON.parse(json); } catch { return null; }
}
const records = (raw: unknown): Record<string, unknown>[] =>
  Array.isArray(raw) ? raw.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  ((list as readonly string[]).includes(s(v)) ? (s(v) as T) : fallback);

export const newId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
export const sameEmail = (a: string, b: string): boolean => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

export function parseMembers(json: string): CommitteeMember[] {
  return records(parseJson(json)).filter(m => s(m.email)).map(m => ({
    email: s(m.email), name: s(m.name) || s(m.email), userId: s(m.userId), role: s(m.role) || 'Member',
    voting: m.voting !== false && s(m.role) !== 'Observer',
    attendance: oneOf(['present', 'absent', 'unknown'] as const, m.attendance, 'unknown'),
  }));
}

function parseTally(raw: unknown): Tally {
  const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(VOTE_OPTIONS.map(o => [o, n(t[o]) ?? 0])) as Tally;
}

export function parseAgenda(json: string): AgendaItem[] {
  return records(parseJson(json)).filter(i => s(i.title).trim()).map(i => {
    const r = i.resolution && typeof i.resolution === 'object' ? (i.resolution as Record<string, unknown>) : null;
    return {
      id: s(i.id) || newId('item'),
      title: s(i.title).trim(),
      dealId: s(i.dealId), dealName: s(i.dealName), presenter: s(i.presenter),
      durationMins: n(i.durationMins), confidential: i.confidential === true, createdAt: s(i.createdAt),
      conflicts: records(i.conflicts).filter(c => s(c.memberEmail)).map(c => ({
        id: s(c.id) || newId('cf'), memberEmail: s(c.memberEmail), memberName: s(c.memberName), nature: s(c.nature),
        recused: c.recused === true, at: s(c.at), recordedBy: s(c.recordedBy),
      })),
      votes: records(i.votes).filter(v => s(v.memberEmail)).map(v => ({
        memberEmail: s(v.memberEmail), memberName: s(v.memberName), vote: oneOf(VOTE_OPTIONS, v.vote, 'abstain'),
        rationale: s(v.rationale), conditions: s(v.conditions), at: s(v.at), recordedBy: s(v.recordedBy), recordedByEmail: s(v.recordedByEmail),
      })),
      resolution: r && OUTCOMES.includes(s(r.outcome) as Outcome) ? {
        outcome: s(r.outcome) as Outcome, rationale: s(r.rationale), conditions: s(r.conditions), decidedAt: s(r.decidedAt),
        decidedBy: s(r.decidedBy), decidedByEmail: s(r.decidedByEmail), tally: parseTally(r.tally), eligible: n(r.eligible) ?? 0,
        present: n(r.present) ?? 0, quorumRequired: n(r.quorumRequired) ?? 0, quorumMet: r.quorumMet === true, rule: s(r.rule),
        suggested: OUTCOMES.includes(s(r.suggested) as Outcome) ? (s(r.suggested) as Outcome) : null,
      } : null,
    };
  });
}

export function parseMemos(json: string): InvestmentMemo[] {
  return records(parseJson(json)).filter(m => s(m.itemId)).map(m => ({
    itemId: s(m.itemId), summary: s(m.summary), thesis: s(m.thesis), risks: s(m.risks), recommendation: s(m.recommendation),
    proposedAmount: n(m.proposedAmount), currency: s(m.currency), terms: s(m.terms), updatedAt: s(m.updatedAt), updatedBy: s(m.updatedBy),
  }));
}

export function emptyMemo(itemId: string): InvestmentMemo {
  return { itemId, summary: '', thesis: '', risks: '', recommendation: '', proposedAmount: null, currency: 'USD', terms: '', updatedAt: '', updatedBy: '' };
}

export function parseDocIndex(json: string): DocIndexEntry[] {
  return records(parseJson(json)).filter(d => s(d.attachmentId)).map(d => ({
    attachmentId: s(d.attachmentId), itemId: s(d.itemId), confidential: d.confidential === true,
    uploadedBy: s(d.uploadedBy), uploadedAt: s(d.uploadedAt),
  }));
}

export function parseHistory(json: string): HistoryEntry[] {
  return records(parseJson(json)).map(e => ({
    seq: n(e.seq) ?? 0, type: oneOf(HISTORY_TYPES, e.type, 'amendment'), itemId: s(e.itemId), summary: s(e.summary),
    data: e.data && typeof e.data === 'object' ? (e.data as Record<string, unknown>) : {}, at: s(e.at), by: s(e.by),
    byEmail: s(e.byEmail), prevHash: s(e.prevHash), hash: s(e.hash),
  }));
}

// ─── Quorum, eligibility, tally ──────────────────────────────────────────────

export const votingMembers = (members: CommitteeMember[]) => members.filter(m => m.voting);

/** Required present voting members: the recorded number, else a simple majority of voting members. */
export function quorumRequired(members: CommitteeMember[], recorded: number | null): number {
  if (recorded !== null && recorded > 0) return recorded;
  return Math.floor(votingMembers(members).length / 2) + 1;
}

export function quorum(members: CommitteeMember[], recorded: number | null) {
  const present = votingMembers(members).filter(m => m.attendance === 'present').length;
  const required = quorumRequired(members, recorded);
  return { present, required, met: present >= required };
}

export const isRecused = (item: AgendaItem, email: string) => item.conflicts.some(c => c.recused && sameEmail(c.memberEmail, email));

/** Who may vote on an item: voting members who are present and not recused from it. */
export function eligibleVoters(item: AgendaItem, members: CommitteeMember[]): CommitteeMember[] {
  return votingMembers(members).filter(m => m.attendance === 'present' && !isRecused(item, m.email));
}

/** Counts only votes from members who are eligible now — a vote from someone since recused or absent is set aside. */
export function tallyVotes(item: AgendaItem, members: CommitteeMember[]): Tally {
  const eligible = eligibleVoters(item, members);
  const t = Object.fromEntries(VOTE_OPTIONS.map(o => [o, 0])) as Tally;
  for (const v of item.votes) if (eligible.some(m => sameEmail(m.email, v.memberEmail))) t[v.vote] += 1;
  return t;
}

/**
 * What the votes indicate under the meeting's rule. Abstain and Defer are not
 * counted as votes cast; Conditional counts as an approval.
 */
export function suggestedOutcome(t: Tally, rule: string): Outcome | null {
  const approvals = t.approve + t.conditional;
  const cast = approvals + t.reject;
  if (cast + t.abstain + t.defer === 0) return null;
  if (t.defer > approvals && t.defer > t.reject) return 'deferred';
  if (cast === 0) return t.defer > 0 ? 'deferred' : 'abstained';
  const passed = rule === 'Unanimous' ? t.reject === 0 && approvals > 0
    : rule === 'Two-Thirds Majority' ? approvals * 3 >= cast * 2
      : approvals * 2 > cast;
  if (!passed) return 'rejected';
  return t.conditional > 0 ? 'conditional' : 'approved';
}

export type ResolutionError = 'rationale' | 'conditions' | 'quorum' | 'decided';

/** Why a resolution can't be recorded yet; empty when it can. Approving needs quorum; every outcome needs a rationale. */
export function resolutionErrors(
  item: AgendaItem, outcome: Outcome, rationale: string, conditions: string, quorumMet: boolean,
): ResolutionError[] {
  const errs: ResolutionError[] = [];
  if (item.resolution) errs.push('decided');
  if (!rationale.trim()) errs.push('rationale');
  if (outcome === 'conditional' && !conditions.trim()) errs.push('conditions');
  if ((outcome === 'approved' || outcome === 'conditional' || outcome === 'rejected') && !quorumMet) errs.push('quorum');
  return errs;
}

// ─── Confidentiality ─────────────────────────────────────────────────────────

/**
 * Confidential material (a confidential meeting, item or document) is shown only
 * to that meeting's committee members and the record owner. This is a display
 * rule — CRM record sharing decides who can read the record at all.
 */
export function canSeeConfidential(members: CommitteeMember[], ownerEmail: string, viewerEmail: string): boolean {
  return sameEmail(ownerEmail, viewerEmail) || members.some(m => sameEmail(m.email, viewerEmail));
}

// ─── Hash-chained history ────────────────────────────────────────────────────

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const canonical = (e: Omit<HistoryEntry, 'hash'>) =>
  JSON.stringify([e.seq, e.type, e.itemId, e.summary, e.data, e.at, e.by, e.byEmail, e.prevHash]);

/** Existing entries + the new ones, each chained to the one before. Never alters an existing entry. */
export async function appendHistory(existing: HistoryEntry[], additions: NewHistory[], actor: Actor, now = new Date()): Promise<HistoryEntry[]> {
  const out = [...existing];
  for (const a of additions) {
    const prev = out[out.length - 1];
    const base = {
      seq: (prev?.seq ?? 0) + 1, type: a.type, itemId: a.itemId ?? '', summary: a.summary, data: a.data ?? {},
      at: now.toISOString(), by: actor.name, byEmail: actor.email, prevHash: prev?.hash ?? '',
    };
    out.push({ ...base, hash: await sha256(canonical(base)) });
  }
  return out;
}

/** Recomputes the chain. `brokenAt` is the first entry whose hash or link no longer matches. */
export async function verifyHistory(entries: HistoryEntry[]): Promise<{ ok: boolean; brokenAt: number | null }> {
  let prevHash = '';
  for (let i = 0; i < entries.length; i++) {
    const { hash, ...rest } = entries[i];
    if (rest.prevHash !== prevHash || rest.seq !== i + 1 || (await sha256(canonical(rest))) !== hash) {
      return { ok: false, brokenAt: rest.seq || i + 1 };
    }
    prevHash = hash;
  }
  return { ok: true, brokenAt: null };
}
