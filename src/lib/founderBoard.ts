/**
 * The founder dashboard's workspace board — pure helpers, no I/O.
 *
 * One column per founder workspace (Tasks & Calendar, Investor Relations,
 * Finance Updates, Fundraising & Funding, Milestones); each card is one thing
 * that is open and what happens next. Everything is worked out from the
 * founder's own records each time the board loads — nothing is stored.
 */
import { isFrequency, reportingStatus, STATUS as FIN, type FinanceReport, type Frequency } from './financeReports';
import { CLOSED_STATUSES, STATUS as REL, isRequest, type RelationItem } from './investorRelations';
import { isOpen as roundIsOpen, type FundraisingRound } from './fundraising';
import { isClosed as milestoneClosed, shownProgress, type Milestone } from './milestones';

export type DueState = 'overdue' | 'today' | 'upcoming' | 'none';

/** YYYY-MM-DD of a date or an ISO datetime (local day for datetimes). */
export function dayKey(v: string): string {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dueState(date: string, today: string, done = false): DueState {
  const k = dayKey(date);
  if (!k || done) return 'none';
  return k < today ? 'overdue' : k === today ? 'today' : 'upcoming';
}

const RANK: Record<DueState, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };

/** Overdue first, then by date (undated last), then by title. */
export function sortCards<T extends { state: DueState; date: string; title: string; urgent?: boolean }>(cards: T[]): T[] {
  return [...cards].sort((a, b) =>
    Number(!!b.urgent) - Number(!!a.urgent)
    || RANK[a.state] - RANK[b.state]
    || (a.date && b.date ? dayKey(a.date).localeCompare(dayKey(b.date)) : a.date ? -1 : b.date ? 1 : 0)
    || a.title.localeCompare(b.title));
}

// ─── Investor Relations ─────────────────────────────────────────────────────

export type RelationStep = 'reply' | 'answer' | 'meeting' | 'waiting' | 'open';

/** What an open shared item needs from the founder. */
export function relationStep(i: RelationItem): RelationStep {
  if (i.type === 'Meeting') return 'meeting';
  if (i.type === 'Information Request' && i.status === REL.awaitingFounder) return 'answer';
  if (i.status === REL.awaitingFounder) return 'reply';
  if (i.status === REL.awaitingInvestor) return 'waiting';
  return 'open';
}

export const openRelations = (items: RelationItem[]) => items.filter(i => !CLOSED_STATUSES.includes(i.status) && i.status !== REL.held);
export const relationDate = (i: RelationItem) => (i.type === 'Meeting' ? i.meetingStart : isRequest(i) ? i.dueDate : '');
export const awaitingFounder = (items: RelationItem[]) => openRelations(items).filter(i => i.status === REL.awaitingFounder).length;

// ─── Finance Updates ────────────────────────────────────────────────────────

export type FinanceStep = 'overdue' | 'due' | 'draft' | 'changes' | 'review' | 'first';

export interface FinanceCard {
  key: string;
  frequency: Frequency;
  year: number;
  number: number;
  end: string;
  step: FinanceStep;
  report: FinanceReport | null;
}

/**
 * In the frequency the founder reported in most recently, the recent periods
 * that need something: overdue, running now, an unsent draft, changes
 * requested, or still being reviewed. Accepted periods are done and left out.
 * A founder with no reports at all gets one "submit your first update" card.
 */
export function financeCards(reports: FinanceReport[], today: string, count = 4): FinanceCard[] {
  const newest = [...reports].sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))[0];
  if (!newest || !isFrequency(newest.frequency)) {
    return [{ key: 'first', frequency: 'Quarterly' as Frequency, year: 0, number: 0, end: '', step: 'first', report: null }];
  }
  const f = newest.frequency as Frequency;
  const out: FinanceCard[] = [];
  for (const p of reportingStatus(f, reports, today, count)) {
    const base = { key: `${f}:${p.year}:${p.number}`, frequency: f, year: p.year, number: p.number, end: p.end, report: p.report };
    if (p.state === 'overdue') out.push({ ...base, step: 'overdue' });
    else if (p.state === 'inProgress') out.push({ ...base, step: 'due' });
    else if (p.state === 'draft') out.push({ ...base, step: 'draft' });
    else if (p.report?.status === FIN.needsChanges) out.push({ ...base, step: 'changes' });
    else if (p.report && (p.report.status === FIN.submitted || p.report.status === FIN.underReview)) out.push({ ...base, step: 'review' });
  }
  return out;
}

/** Revenue from the newest submitted (non-draft) report, with its currency. */
export function latestRevenue(reports: FinanceReport[]): { amount: number; currency: string } | null {
  const sent = reports.filter(r => r.status !== FIN.draft && r.revenue !== null)
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.version - a.version)[0];
  return sent && sent.revenue !== null ? { amount: sent.revenue, currency: sent.currency } : null;
}

// ─── Fundraising ────────────────────────────────────────────────────────────

/** Rounds worth showing: open ones, plus closed ones closed in the last 90 days. Cancelled never. */
export function boardRounds(rounds: FundraisingRound[], today: string): FundraisingRound[] {
  const cutoff = new Date(Date.parse(today) - 90 * 86400000).toISOString().slice(0, 10);
  return rounds.filter(r => r.status !== 'Cancelled' && (roundIsOpen(r) || (r.closedOn || r.modifiedTime.slice(0, 10)) >= cutoff));
}

/** Target raise of open rounds, per currency (never summed across currencies). */
export function openTargets(rounds: FundraisingRound[]): Array<{ currency: string; amount: number }> {
  const m = new Map<string, number>();
  for (const r of rounds) if (roundIsOpen(r) && r.targetRaise !== null) m.set(r.currency, (m.get(r.currency) ?? 0) + r.targetRaise);
  return [...m.entries()].map(([currency, amount]) => ({ currency, amount }));
}

/** The earliest upcoming next step across a round's investor conversations. */
export function nextConversationStep(r: FundraisingRound): { step: string; date: string; investor: string } | null {
  const open = r.conversations.filter(c => c.stage !== 'Passed' && c.stage !== 'Committed' && c.nextStep);
  const first = open.sort((a, b) => (a.nextStepDate || '9999').localeCompare(b.nextStepDate || '9999'))[0];
  return first ? { step: first.nextStep, date: first.nextStepDate, investor: first.investor || first.firm } : null;
}

// ─── Milestones ─────────────────────────────────────────────────────────────

export const openMilestones = (ms: Milestone[]) => ms.filter(m => !milestoneClosed(m));

/** Average shown progress of open milestones that have one; null when none do. */
export function averageProgress(ms: Milestone[]): number | null {
  const vals = openMilestones(ms).map(shownProgress).filter((p): p is number => p !== null);
  return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
}
