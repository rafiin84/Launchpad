/**
 * Milestones — pure helpers (no I/O) for the `Milestones` CRM module: one record
 * per company goal (product release, customer target, hiring, expansion,
 * regulatory step, fundraising…). The founder owns the milestone and its
 * progress; investors review it and follow up. Progress history and follow-up
 * threads are JSON on the record; supporting files are its File Upload field.
 *
 * "Overdue" is never stored — it is worked out from the target date and the
 * status, so it can never disagree with them.
 */

export const CATEGORIES = ['Product Release', 'Customer Target', 'Revenue', 'Hiring', 'Expansion', 'Regulatory', 'Fundraising', 'Partnership', 'Other'] as const;
export const STATUSES = ['Not Started', 'On Track', 'At Risk', 'Delayed', 'Completed', 'Cancelled'] as const;
export const PRIORITIES = ['High', 'Medium', 'Low'] as const;
export const REVIEW = { none: 'Not Reviewed', acknowledged: 'Acknowledged', followUp: 'Follow-up Requested', verified: 'Verified' } as const;
export const REVIEW_STATUSES = [REVIEW.none, REVIEW.acknowledged, REVIEW.followUp, REVIEW.verified];
export const MAX_FILES = 5;

export type Role = 'Founder' | 'Investor';
export interface ProgressUpdate { id: string; at: string; by: string; progress: number | null; status: string; currentValue: number | null; note: string }
export interface FollowUp { id: string; at: string; by: string; role: Role; body: string; resolved: boolean }
export interface MilestoneFile { attachmentId: string; fileId: string; fileName: string }

export interface Milestone {
  id: string;
  title: string;
  founderCompanyId: string;
  category: string;
  description: string;
  startDate: string;
  targetDate: string;
  completedDate: string;
  status: string;
  progress: number | null;
  priority: string;
  metricName: string;
  metricUnit: string;
  baselineValue: number | null;
  targetValue: number | null;
  currentValue: number | null;
  owner: string;
  updates: ProgressUpdate[];
  files: MilestoneFile[];
  reviewStatus: string;
  reviewedBy: string;
  reviewedOn: string;
  followUps: FollowUp[];
  founderEmail: string;
  lastUpdatedBy: string;
  lastUpdateAt: string;
  roundId: string;
  roundName: string;
  createdTime: string;
}

export const isClosed = (m: { status: string }) => m.status === 'Completed' || m.status === 'Cancelled';
export const isOverdue = (m: Pick<Milestone, 'targetDate' | 'status'>, today: string) => !!m.targetDate && m.targetDate < today && !isClosed(m);
export const daysUntil = (date: string, today: string): number | null => {
  if (!date) return null;
  const a = Date.parse(today), b = Date.parse(date);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
};

/** Progress from a measurable target: how far current has moved from baseline toward target (0–100). */
export function metricProgress(m: Pick<Milestone, 'baselineValue' | 'targetValue' | 'currentValue'>): number | null {
  const { targetValue: t, currentValue: c } = m;
  const b = m.baselineValue ?? 0;
  if (t === null || c === null || t === b) return null;
  return Math.max(0, Math.min(100, Math.round(((c - b) / (t - b)) * 100)));
}

/** The progress to show: what the founder reported, else what the metric implies, else 100 when completed. */
export function shownProgress(m: Milestone): number | null {
  if (m.status === 'Completed') return 100;
  return m.progress ?? metricProgress(m);
}

/** Investor follow-ups the founder hasn't seen resolved, whose last word is the investor's. */
export const openFollowUps = (m: Pick<Milestone, 'followUps'>) => m.followUps.filter(f => !f.resolved && f.role === 'Investor').length;

export interface Summary { total: number; completed: number; onTrack: number; atRisk: number; overdue: number; avgProgress: number | null; next: Milestone | null }
export function summarize(list: Milestone[], today: string): Summary {
  const live = list.filter(m => m.status !== 'Cancelled');
  const open = live.filter(m => !isClosed(m));
  const progresses = live.map(shownProgress).filter((x): x is number => x !== null);
  return {
    total: live.length,
    completed: live.filter(m => m.status === 'Completed').length,
    onTrack: open.filter(m => m.status === 'On Track' && !isOverdue(m, today)).length,
    atRisk: open.filter(m => m.status === 'At Risk' || m.status === 'Delayed').length,
    overdue: open.filter(m => isOverdue(m, today)).length,
    avgProgress: progresses.length ? Math.round(progresses.reduce((a, b) => a + b, 0) / progresses.length) : null,
    next: open.filter(m => m.targetDate && m.targetDate >= today).sort((a, b) => a.targetDate.localeCompare(b.targetDate))[0] ?? null,
  };
}

/** Open milestones first (soonest target first, undated last), then completed newest first, cancelled last. */
export function sortMilestones(list: Milestone[]): Milestone[] {
  const rank = (m: Milestone) => (m.status === 'Cancelled' ? 2 : m.status === 'Completed' ? 1 : 0);
  return [...list].sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 1 ? (b.completedDate || b.targetDate).localeCompare(a.completedDate || a.targetDate) : (a.targetDate || '9999').localeCompare(b.targetDate || '9999')));
}

/** Roadmap lanes: one per calendar quarter of the target date, in order; undated last. */
export function byQuarter(list: Milestone[]): Array<{ key: string; year: number; quarter: number; items: Milestone[] }> {
  const map = new Map<string, Milestone[]>();
  for (const m of sortMilestones(list)) {
    const key = m.targetDate ? `${m.targetDate.slice(0, 4)}-Q${Math.ceil(Number(m.targetDate.slice(5, 7)) / 3)}` : 'none';
    map.set(key, [...(map.get(key) ?? []), m]);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] === 'none' ? 1 : b[0] === 'none' ? -1 : a[0].localeCompare(b[0])))
    .map(([key, items]) => ({ key, year: key === 'none' ? 0 : Number(key.slice(0, 4)), quarter: key === 'none' ? 0 : Number(key.slice(6)), items }));
}

// ─── JSON fields ─────────────────────────────────────────────────────────────

export const JSON_LIMIT = 30000;
export class MilestoneFieldFullError extends Error {
  constructor() { super('FIELD_FULL'); this.name = 'MilestoneFieldFullError'; }
}
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (raw: unknown): Record<string, unknown>[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? a.filter(x => x && typeof x === 'object') : []; } catch { return []; }
};
export const parseUpdates = (raw: unknown): ProgressUpdate[] =>
  arr(raw).map((x, i) => ({ id: s(x.id) || `u${i}`, at: s(x.at), by: s(x.by), progress: n(x.progress), status: s(x.status), currentValue: n(x.currentValue), note: s(x.note) }));
export const parseFollowUps = (raw: unknown): FollowUp[] =>
  arr(raw).map((x, i) => ({ id: s(x.id) || `f${i}`, at: s(x.at), by: s(x.by), role: x.role === 'Founder' ? 'Founder' as const : 'Investor' as const, body: s(x.body), resolved: x.resolved === true })).filter(f => f.body);
export function stringifyList(list: unknown[]): string | null {
  if (list.length === 0) return null;
  const out = JSON.stringify(list);
  if (out.length > JSON_LIMIT) throw new MilestoneFieldFullError();
  return out;
}
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ─── Form ────────────────────────────────────────────────────────────────────

export interface MilestoneInput {
  title: string; category: string; description: string; priority: string; status: string; owner: string;
  startDate: string; targetDate: string; completedDate: string; progress: string;
  metricName: string; metricUnit: string; baselineValue: string; targetValue: string; currentValue: string; roundId: string;
}
export const emptyMilestoneInput = (): MilestoneInput => ({
  title: '', category: '', description: '', priority: 'Medium', status: 'Not Started', owner: '', startDate: '', targetDate: '',
  completedDate: '', progress: '0', metricName: '', metricUnit: '', baselineValue: '', targetValue: '', currentValue: '', roundId: '',
});
const str = (v: number | null) => (v === null ? '' : String(v));
export const inputFromMilestone = (m: Milestone): MilestoneInput => ({
  title: m.title, category: m.category, description: m.description, priority: m.priority || 'Medium', status: m.status, owner: m.owner,
  startDate: m.startDate, targetDate: m.targetDate, completedDate: m.completedDate, progress: str(m.progress),
  metricName: m.metricName, metricUnit: m.metricUnit, baselineValue: str(m.baselineValue), targetValue: str(m.targetValue),
  currentValue: str(m.currentValue), roundId: m.roundId,
});
export const toNumber = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw));

export type MilestoneErrors = Partial<Record<keyof MilestoneInput, 'required' | 'number' | 'range' | 'beforeStart' | 'future'>>;
export function validateMilestone(i: MilestoneInput, today: string): MilestoneErrors {
  const e: MilestoneErrors = {};
  if (!i.title.trim()) e.title = 'required';
  if (!i.category) e.category = 'required';
  if (!i.targetDate) e.targetDate = 'required';
  if (i.startDate && i.targetDate && i.targetDate < i.startDate) e.targetDate = 'beforeStart';
  if (i.completedDate && i.completedDate > today) e.completedDate = 'future';
  if (i.progress.trim()) {
    const p = Number(i.progress);
    if (!Number.isFinite(p)) e.progress = 'number';
    else if (p < 0 || p > 100) e.progress = 'range';
  }
  for (const k of ['baselineValue', 'targetValue', 'currentValue'] as const) {
    if (i[k].trim() && !Number.isFinite(Number(i[k]))) e[k] = 'number';
  }
  return e;
}
