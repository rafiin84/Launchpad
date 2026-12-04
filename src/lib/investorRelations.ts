/**
 * Investor Relations — pure helpers (no I/O) for the `Investor_Relations`
 * module: the shared space between one founder company and the investor team.
 * One record per item: an investor update or message from the founder, or a
 * message, meeting, follow-up request or information request from the
 * investor team. Replies, requested items and action items are JSON on the item.
 *
 * EVERYTHING in this module is founder-visible by design. Investors' private
 * notes never belong here (they stay in Deal Flow / Tasks / Investment
 * Committee); there is deliberately no "hidden from founder" flag, because a
 * flag would only be a display rule on data the founder's token can read.
 */

export const ITEM_TYPES = ['Update', 'Message', 'Meeting', 'Follow-up Request', 'Information Request'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export type Role = 'Founder' | 'Investor';

/** What a founder may start; everything else is started by the investor team. */
export const FOUNDER_TYPES: ItemType[] = ['Update', 'Message'];
export const INVESTOR_TYPES: ItemType[] = ['Message', 'Meeting', 'Follow-up Request', 'Information Request'];

export const STATUS = {
  open: 'Open', awaitingFounder: 'Awaiting Founder', awaitingInvestor: 'Awaiting Investor', completed: 'Completed',
  closed: 'Closed', scheduled: 'Scheduled', held: 'Held', cancelled: 'Cancelled',
} as const;
export const CLOSED_STATUSES: string[] = [STATUS.completed, STATUS.closed, STATUS.cancelled];
export const MEETING_STATUSES = [STATUS.scheduled, STATUS.held, STATUS.cancelled];
export const THREAD_STATUSES = [STATUS.open, STATUS.awaitingFounder, STATUS.awaitingInvestor, STATUS.completed, STATUS.closed];

export interface ThreadEntry { id: string; role: Role; name: string; email: string; body: string; at: string }
export interface RequestedItem { id: string; label: string; provided: boolean; response: string; providedAt: string }
export interface ActionItem { id: string; text: string; owner: Role; due: string; done: boolean }
export interface TeamContact { id: string; name: string; title: string; email: string; phone: string; primary: boolean }

export interface RelationItem {
  id: string;
  subject: string;
  founderCompanyId: string;
  type: ItemType;
  status: string;
  body: string;
  highlights: string;
  challenges: string;
  asks: string;
  dueDate: string;
  meetingStart: string;
  meetingEnd: string;
  meetingLocation: string;
  meetingAttendees: string;
  meetingSummary: string;
  actionItems: ActionItem[];
  requestedItems: RequestedItem[];
  thread: ThreadEntry[];
  repliesEnabled: boolean;
  authorRole: Role;
  authorName: string;
  authorEmail: string;
  founderEmail: string;
  lastActivityAt: string;
  lastActivityRole: Role | '';
  founderLastRead: string;
  investorLastRead: string;
  linkUrl: string;
  createdTime: string;
}

// ─── JSON fields ─────────────────────────────────────────────────────────────

export const JSON_LIMIT = 30000;
export class RelationsFieldFullError extends Error {
  constructor() { super('FIELD_FULL'); this.name = 'RelationsFieldFullError'; }
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const role = (v: unknown): Role => (v === 'Investor' ? 'Investor' : 'Founder');
const list = (raw: unknown): Record<string, unknown>[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? a.filter(x => x && typeof x === 'object') : []; } catch { return []; }
};

export const parseThread = (raw: unknown): ThreadEntry[] =>
  list(raw).map((x, i) => ({ id: s(x.id) || `t${i}`, role: role(x.role), name: s(x.name), email: s(x.email), body: s(x.body), at: s(x.at) })).filter(x => x.body);
export const parseRequested = (raw: unknown): RequestedItem[] =>
  list(raw).map((x, i) => ({ id: s(x.id) || `r${i}`, label: s(x.label), provided: x.provided === true, response: s(x.response), providedAt: s(x.providedAt) })).filter(x => x.label);
export const parseActions = (raw: unknown): ActionItem[] =>
  list(raw).map((x, i) => ({ id: s(x.id) || `a${i}`, text: s(x.text), owner: role(x.owner), due: s(x.due), done: x.done === true })).filter(x => x.text);
export const parseTeam = (raw: unknown): TeamContact[] =>
  list(raw).map((x, i) => ({ id: s(x.id) || `p${i}`, name: s(x.name), title: s(x.title), email: s(x.email), phone: s(x.phone), primary: x.primary === true })).filter(x => x.name);

/** Serialize for a large text field; refuse (never truncate) past the limit. */
export function stringifyList(items: unknown[]): string | null {
  if (items.length === 0) return null;
  const out = JSON.stringify(items);
  if (out.length > JSON_LIMIT) throw new RelationsFieldFullError();
  return out;
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ─── Workflow ────────────────────────────────────────────────────────────────

/** A Zoho datetime (any offset) or ISO string → epoch ms; 0 when absent or unparseable. */
export const time = (v: string) => { const n = Date.parse(v); return Number.isFinite(n) ? n : 0; };

export const isClosed = (i: { status: string }) => CLOSED_STATUSES.includes(i.status);
export const isRequest = (i: { type: ItemType }) => i.type === 'Follow-up Request' || i.type === 'Information Request';

/** The status an item starts in, from who starts it and what it is. */
export function initialStatus(type: ItemType, author: Role, meetingStart = '', now = new Date().toISOString()): string {
  if (type === 'Meeting') return meetingStart && time(meetingStart) < time(now) ? STATUS.held : STATUS.scheduled;
  if (type === 'Update') return STATUS.open;
  return author === 'Founder' ? STATUS.awaitingInvestor : STATUS.awaitingFounder;
}

/** After a reply the ball is in the other side's court; meetings and closed items keep their status. */
export function statusAfterReply(item: Pick<RelationItem, 'type' | 'status'>, by: Role): string {
  if (item.type === 'Meeting' || isClosed(item)) return item.status;
  return by === 'Founder' ? STATUS.awaitingInvestor : STATUS.awaitingFounder;
}

/** A founder may reply only where the investor team allowed it and the item is still open. */
export const founderCanReply = (i: Pick<RelationItem, 'repliesEnabled' | 'status'>) => i.repliesEnabled && !isClosed(i);

export const awaiting = (i: { status: string }, me: Role) => i.status === (me === 'Founder' ? STATUS.awaitingFounder : STATUS.awaitingInvestor);

/** New activity from the other side since I last opened it. */
export function isUnread(i: Pick<RelationItem, 'lastActivityAt' | 'lastActivityRole' | 'founderLastRead' | 'investorLastRead'>, me: Role): boolean {
  if (!i.lastActivityAt || !i.lastActivityRole || i.lastActivityRole === me) return false;
  const read = me === 'Founder' ? i.founderLastRead : i.investorLastRead;
  return !read || time(i.lastActivityAt) > time(read);
}

export const isOverdue = (i: Pick<RelationItem, 'dueDate' | 'status'>, today: string) => !!i.dueDate && i.dueDate < today && !isClosed(i);

export function requestProgress(i: Pick<RelationItem, 'requestedItems'>): { done: number; total: number } {
  return { done: i.requestedItems.filter(r => r.provided).length, total: i.requestedItems.length };
}

/** The soonest scheduled meeting from now on. */
export function nextMeeting(items: RelationItem[], nowIso: string): RelationItem | null {
  return items.filter(i => i.type === 'Meeting' && i.status === STATUS.scheduled && i.meetingStart && time(i.meetingStart) >= time(nowIso))
    .sort((a, b) => time(a.meetingStart) - time(b.meetingStart))[0] ?? null;
}

export type Filter = 'all' | 'updates' | 'messages' | 'meetings' | 'requests' | 'awaiting';
export function matchesFilter(i: RelationItem, f: Filter, me: Role): boolean {
  switch (f) {
    case 'updates': return i.type === 'Update';
    case 'messages': return i.type === 'Message';
    case 'meetings': return i.type === 'Meeting';
    case 'requests': return isRequest(i);
    case 'awaiting': return awaiting(i, me);
    default: return true;
  }
}

/** Newest activity first; anything waiting on me floats to the top. */
export function sortInbox(items: RelationItem[], me: Role): RelationItem[] {
  const when = (i: RelationItem) => time(i.lastActivityAt || i.meetingStart || i.createdTime);
  return [...items].sort((a, b) => Number(awaiting(b, me)) - Number(awaiting(a, me)) || when(b) - when(a));
}

/**
 * Only this company's items, ever. A founder's portal token already returns
 * only records tied to their Contact; this second filter on the company lookup
 * means a record mis-linked to the wrong Contact still never shows another
 * company's conversation.
 */
export const onlyCompany = (items: RelationItem[], founderCompanyId: string) => items.filter(i => i.founderCompanyId === founderCompanyId);

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?';
