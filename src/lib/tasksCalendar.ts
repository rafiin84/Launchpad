/**
 * Tasks & Calendar — pure logic, no I/O.
 *
 * One CRM module (`Tasks_Calendar`) holds every task, meeting, call, reminder
 * and deadline. Checklist, comments, attendees, history and per-occurrence
 * completion of a recurring item are JSON in large-text fields on the record.
 *
 * Two kinds of item:
 *   - timed   (Meeting, Call):  `Starts_At` / `Ends_At` datetimes. A timed item
 *     is never "overdue" — once it has ended it is simply past.
 *   - due     (Task, Reminder, Deadline): `Due_Date` plus an optional `Due_Time`
 *     ("HH:MM", local). Without a time it is due at the end of that day.
 *     Overdue = its due moment has passed and it is neither Completed nor
 *     Cancelled.
 *
 * Recurring items are ONE record (the series). Occurrences are expanded here on
 * the fly; marking one occurrence done or skipped is a `{date, status}` entry in
 * `Occurrence_Log`, never a copy of the record.
 *
 * Permissions (taskPermissions) are the app's record-level rule on top of
 * Zoho's own profile permissions and data sharing, which remain the real
 * boundary — see the comment on taskPermissions.
 */

export const ITEM_TYPES = ['Task', 'Meeting', 'Call', 'Reminder', 'Deadline'] as const;
export const TIMED_TYPES: ReadonlySet<string> = new Set(['Meeting', 'Call']);
export const STATUSES = ['Not Started', 'In Progress', 'Waiting', 'Completed', 'Cancelled'] as const;
export const COMPLETED = 'Completed';
export const CANCELLED = 'Cancelled';
export const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'] as const;
export const REPEATS = ['None', 'Daily', 'Weekdays', 'Weekly', 'Monthly', 'Yearly'] as const;
/** Weekday codes, index = Date.getDay(). */
export const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
/** Reminder offsets offered in the form, in minutes before the item. */
export const REMINDER_CHOICES = [0, 5, 15, 30, 60, 120, 1440, 2880, 10080] as const;
/** An all-day item's reminder is measured back from 09:00 on its date. */
export const ALL_DAY_REMINDER_HOUR = 9;

export const MAX_JSON_CHARS = 30000;

export class TaskFieldFullError extends Error {
  constructor() { super('TASK_FIELD_FULL'); this.name = 'TaskFieldFullError'; }
}

export function stringifyGuarded(value: unknown): string {
  const json = JSON.stringify(value);
  if (json.length > MAX_JSON_CHARS) throw new TaskFieldFullError();
  return json;
}

// ─── JSON shapes ─────────────────────────────────────────────────────────────

export interface Person { id: string; name: string; email: string }
export interface ChecklistItem { id: string; text: string; done: boolean; doneBy?: string; doneAt?: string }
export interface TaskComment { id: string; by: string; byEmail: string; at: string; text: string }
export interface HistoryEntry { at: string; by: string; byEmail: string; action: string; detail: string }
export interface OccurrenceMark { date: string; status: 'done' | 'skipped'; by: string; at: string }

const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

function parseJsonArray(json: string): Record<string, unknown>[] {
  if (!json || !json.trim()) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  } catch {
    return [];
  }
}

export const parsePeople = (json: string): Person[] =>
  parseJsonArray(json).map(p => ({ id: s(p.id), name: s(p.name), email: s(p.email) })).filter(p => p.name || p.email);

export const parseChecklist = (json: string): ChecklistItem[] =>
  parseJsonArray(json).map(c => ({
    id: s(c.id) || newId(), text: s(c.text), done: c.done === true,
    doneBy: c.doneBy ? s(c.doneBy) : undefined, doneAt: c.doneAt ? s(c.doneAt) : undefined,
  })).filter(c => c.text);

export const parseComments = (json: string): TaskComment[] =>
  parseJsonArray(json).map(c => ({ id: s(c.id) || newId(), by: s(c.by), byEmail: s(c.byEmail), at: s(c.at), text: s(c.text) }))
    .filter(c => c.text);

export const parseHistory = (json: string): HistoryEntry[] =>
  parseJsonArray(json).map(h => ({ at: s(h.at), by: s(h.by), byEmail: s(h.byEmail), action: s(h.action), detail: s(h.detail) }));

export const parseOccurrenceLog = (json: string): OccurrenceMark[] =>
  parseJsonArray(json)
    .filter(o => /^\d{4}-\d{2}-\d{2}$/.test(s(o.date)) && (o.status === 'done' || o.status === 'skipped'))
    .map(o => ({ date: s(o.date), status: o.status as 'done' | 'skipped', by: s(o.by), at: s(o.at) }));

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * History is an audit trail, so it is never refused for being long: when the
 * field would overflow, the OLDEST entries are dropped and one marker entry says
 * so. (Checklist and comments refuse instead — losing someone's text silently
 * would be worse.)
 */
export function stringifyHistory(entries: HistoryEntry[]): string {
  let list = entries;
  let json = JSON.stringify(list);
  if (json.length <= MAX_JSON_CHARS) return json;
  const marker = (n: number): HistoryEntry => ({
    at: new Date().toISOString(), by: 'System', byEmail: '', action: 'trimmed', detail: String(n),
  });
  let dropped = 0;
  while (json.length > MAX_JSON_CHARS && list.length > 1) {
    const cut = Math.max(1, Math.ceil(list.length * 0.1));
    dropped += cut;
    list = list.slice(cut).filter(e => e.action !== 'trimmed');
    json = JSON.stringify([marker(dropped), ...list]);
  }
  return json;
}

// ─── The task as the logic sees it ──────────────────────────────────────────

export interface TaskCore {
  type: string;
  status: string;
  dueDate: string;   // YYYY-MM-DD
  dueTime: string;   // HH:MM or ''
  startsAt: string;  // ISO datetime
  endsAt: string;    // ISO datetime
  repeats: string;
  repeatEvery: number | null;
  repeatOn: string;  // "MO,WE"
  repeatUntil: string;
  reminderMinutes: number | null;
  occurrenceLog: OccurrenceMark[];
}

export const isTimed = (t: Pick<TaskCore, 'type'>): boolean => TIMED_TYPES.has(t.type);
export const isClosed = (t: Pick<TaskCore, 'status'>): boolean => t.status === COMPLETED || t.status === CANCELLED;
export const isRecurring = (t: Pick<TaskCore, 'repeats'>): boolean => !!t.repeats && t.repeats !== 'None';

// ─── Dates (always local time) ──────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');
export const dateKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseDateKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}
export function parseTime(hhmm: string): { h: number; m: number } | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null;
}
function parseIso(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds());
export const sameDay = (a: Date, b: Date): boolean => dateKey(a) === dateKey(b);
const endOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
/** Same day-of-month `months` later, clamped (31 Jan + 1 month = 28/29 Feb). */
function addMonthsClamped(base: Date, months: number, day: number): Date {
  const y = base.getFullYear() + Math.floor((base.getMonth() + months) / 12);
  const m = ((base.getMonth() + months) % 12 + 12) % 12;
  return new Date(y, m, Math.min(day, daysInMonth(y, m)), base.getHours(), base.getMinutes());
}
/** Monday-first week start. */
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7;
  return startOfDay(addDays(d, -day));
}

// ─── Occurrences ────────────────────────────────────────────────────────────

export interface Occurrence {
  /** YYYY-MM-DD of the occurrence — the key used in Occurrence_Log. */
  key: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  /** When it is due (due items) or ends (timed items). */
  dueAt: Date;
}

/** The first occurrence's start, or null when the item has no date. */
function anchor(t: TaskCore): { start: Date; end: Date | null; allDay: boolean } | null {
  if (isTimed(t)) {
    const start = parseIso(t.startsAt);
    if (!start) return null;
    const end = parseIso(t.endsAt);
    return { start, end: end && end > start ? end : null, allDay: false };
  }
  const day = parseDateKey(t.dueDate);
  if (!day) return null;
  const time = parseTime(t.dueTime);
  return time
    ? { start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.h, time.m), end: null, allDay: false }
    : { start: day, end: null, allDay: true };
}

function occurrenceAt(start: Date, durationMs: number | null, allDay: boolean): Occurrence {
  const end = durationMs !== null ? new Date(start.getTime() + durationMs) : null;
  return {
    key: dateKey(start), start, end, allDay,
    dueAt: end ?? (allDay ? endOfDay(start) : start),
  };
}

export function repeatDays(t: Pick<TaskCore, 'repeatOn'>): number[] {
  return t.repeatOn.split(',').map(x => WEEKDAYS.indexOf(x.trim().toUpperCase() as typeof WEEKDAYS[number])).filter(i => i >= 0);
}

/** Hard cap so a daily series started years ago can never hang the page. */
const MAX_STEPS = 4000;

/**
 * Every occurrence that overlaps [from, to], in order. A non-recurring item has
 * at most one. Expansion stops at `Repeat_Until` (inclusive), at `to`, or at the
 * step cap — whichever comes first.
 */
export function occurrencesBetween(t: TaskCore, from: Date, to: Date, limit = 500): Occurrence[] {
  const a = anchor(t);
  if (!a) return [];
  const duration = a.end ? a.end.getTime() - a.start.getTime() : null;
  const overlaps = (o: Occurrence) => o.start <= to && (o.end ?? o.dueAt) >= from;

  if (!isRecurring(t)) {
    const o = occurrenceAt(a.start, duration, a.allDay);
    return overlaps(o) ? [o] : [];
  }

  const until = parseDateKey(t.repeatUntil);
  const stopAt = until ? endOfDay(until) : null;
  const every = Math.max(1, Math.round(t.repeatEvery ?? 1));
  const out: Occurrence[] = [];
  const push = (start: Date): boolean => {
    if (start > to || (stopAt && start > stopAt)) return false;
    if (start >= a.start) {
      const o = occurrenceAt(start, duration, a.allDay);
      if (overlaps(o)) out.push(o);
    }
    return out.length < limit;
  };

  const baseDay = a.start.getDate();
  // Skip ahead cheaply for long-running daily series.
  const lead = Math.max(0, Math.floor((startOfDay(from).getTime() - startOfDay(a.start).getTime()) / 86400000) - 1);

  switch (t.repeats) {
    case 'Daily': {
      const skip = Math.floor(lead / every) * every;
      for (let i = 0; i < MAX_STEPS; i++) if (!push(addDays(a.start, skip + i * every))) break;
      break;
    }
    case 'Weekdays': {
      for (let i = 0; i < MAX_STEPS; i++) {
        const d = addDays(a.start, lead + i);
        const wd = d.getDay();
        if (wd === 0 || wd === 6) { if (d > to) break; continue; }
        if (!push(d)) break;
      }
      break;
    }
    case 'Weekly': {
      const days = repeatDays(t);
      const on = days.length ? days : [a.start.getDay()];
      const week0 = startOfWeek(a.start);
      const firstWeek = Math.floor(Math.floor(lead / 7) / every) * every;
      outer: for (let w = firstWeek; w < firstWeek + MAX_STEPS; w += every) {
        const weekStart = addDays(week0, w * 7);
        for (let i = 0; i < 7; i++) {
          const d = addDays(weekStart, i);
          if (!on.includes(d.getDay())) continue;
          const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), a.start.getHours(), a.start.getMinutes());
          if (!push(start)) break outer;
        }
      }
      break;
    }
    case 'Monthly': {
      for (let i = 0; i < MAX_STEPS; i++) if (!push(addMonthsClamped(a.start, i * every, baseDay))) break;
      break;
    }
    case 'Yearly': {
      for (let i = 0; i < MAX_STEPS; i++) if (!push(addMonthsClamped(a.start, i * every * 12, baseDay))) break;
      break;
    }
    default: {
      const o = occurrenceAt(a.start, duration, a.allDay);
      if (overlaps(o)) out.push(o);
    }
  }
  return out;
}

export function markFor(t: TaskCore, key: string): OccurrenceMark | undefined {
  return t.occurrenceLog.find(o => o.date === key);
}

// ─── State: overdue / today / upcoming ──────────────────────────────────────

export type TaskState = 'completed' | 'cancelled' | 'overdue' | 'today' | 'upcoming' | 'undated' | 'past' | 'ended';

export interface TaskStatus {
  state: TaskState;
  /** The occurrence the state is about (the overdue one, or the next one). */
  occurrence: Occurrence | null;
  /** Open past occurrences of a recurring due item (each one is overdue). */
  overdueCount: number;
}

/** How far back a recurring item's missed occurrences count as overdue. */
const OVERDUE_LOOKBACK_DAYS = 90;
const HORIZON_DAYS = 3660;

/**
 * The state the list, calendar and alerts use. A timed item (meeting/call) is
 * never overdue. A recurring due item is overdue while any occurrence in the
 * last 90 days is past due and neither done nor skipped.
 */
export function taskStatus(t: TaskCore, now = new Date()): TaskStatus {
  if (t.status === CANCELLED) return { state: 'cancelled', occurrence: null, overdueCount: 0 };
  if (t.status === COMPLETED) return { state: 'completed', occurrence: null, overdueCount: 0 };
  if (!anchor(t)) return { state: 'undated', occurrence: null, overdueCount: 0 };

  const today = (o: Occurrence) => sameDay(o.start, now) || (!!o.end && o.start <= now && o.end >= now);
  const open = (o: Occurrence) => !markFor(t, o.key);

  if (!isRecurring(t)) {
    const [o] = occurrencesBetween(t, new Date(0), new Date(8.64e15));
    if (!o) return { state: 'undated', occurrence: null, overdueCount: 0 };
    if (isTimed(t)) {
      if (o.dueAt < now) return { state: 'past', occurrence: o, overdueCount: 0 };
      return { state: today(o) ? 'today' : 'upcoming', occurrence: o, overdueCount: 0 };
    }
    if (o.dueAt < now) return { state: 'overdue', occurrence: o, overdueCount: 1 };
    return { state: today(o) ? 'today' : 'upcoming', occurrence: o, overdueCount: 0 };
  }

  if (!isTimed(t)) {
    const past = occurrencesBetween(t, addDays(startOfDay(now), -OVERDUE_LOOKBACK_DAYS), now)
      .filter(o => o.dueAt < now && open(o));
    if (past.length) return { state: 'overdue', occurrence: past[0], overdueCount: past.length };
  }
  const next = occurrencesBetween(t, now, addDays(now, HORIZON_DAYS), 50).find(o => o.dueAt >= now && open(o));
  if (!next) return { state: isTimed(t) ? 'past' : 'ended', occurrence: null, overdueCount: 0 };
  return { state: today(next) ? 'today' : 'upcoming', occurrence: next, overdueCount: 0 };
}

/** Whole days an overdue item is late (at least 1 once past). */
export function daysOverdue(o: Occurrence, now = new Date()): number {
  return Math.max(1, Math.ceil((startOfDay(now).getTime() - startOfDay(o.dueAt).getTime()) / 86400000));
}

// ─── Reminders ──────────────────────────────────────────────────────────────

export interface DueReminder { occurrence: Occurrence; remindAt: Date }

/**
 * Reminders whose time falls in (from, to] — used by the in-app reminder
 * poller. Only open occurrences of open items remind.
 */
export function remindersBetween(t: TaskCore, from: Date, to: Date): DueReminder[] {
  if (t.reminderMinutes === null || t.reminderMinutes < 0 || isClosed(t)) return [];
  const ms = t.reminderMinutes * 60000;
  // An occurrence reminds before it starts, so look ahead by the offset (+1 day for all-day items).
  const occ = occurrencesBetween(t, from, new Date(to.getTime() + ms + 86400000), 100);
  const out: DueReminder[] = [];
  for (const o of occ) {
    if (markFor(t, o.key)) continue;
    const base = o.allDay ? new Date(o.start.getFullYear(), o.start.getMonth(), o.start.getDate(), ALL_DAY_REMINDER_HOUR) : o.start;
    const remindAt = new Date(base.getTime() - ms);
    if (remindAt > from && remindAt <= to) out.push({ occurrence: o, remindAt });
  }
  return out;
}

// ─── Permissions ────────────────────────────────────────────────────────────

export interface Viewer {
  email: string;
  /** Holds the CRM "Administrator" profile. */
  isAdmin: boolean;
  isReviewer: boolean;
  /** A founder (Client Portal user) — see the founder rules in taskPermissions. */
  isFounder?: boolean;
}

/**
 * Who an item belongs to (the `Audience` picklist):
 *  - Internal: the investor team's own item — never reaches a founder.
 *  - Shared with Founder: an investor item put in one founder's calendar.
 *  - Founder Only: the founder's own item — never shown on investor screens.
 *  - Shared by Founder: the founder's own item they chose to show the investor team.
 * Empty (items saved before founders had the module) = Internal.
 */
export const AUDIENCE = { internal: 'Internal', sharedWithFounder: 'Shared with Founder', founderOnly: 'Founder Only', sharedByFounder: 'Shared by Founder', external: 'External' } as const;
/**
 * Who an item is assigned to (`Assignee_Kind`): a CRM user (`Assigned_To`), the
 * founder of the company it is shared with, a member of the founder's own team
 * (a name only), or an investor-team contact the founder picked (matched to a
 * CRM user by `Assignee_Email`). Assigning across sides always shares the item.
 */
export const ASSIGNEE = { crmUser: 'CRM User', founder: 'Founder', founderTeam: 'Founder Team', investorContact: 'Investor Contact' } as const;

export const isFounderAuthored = (t: { audience?: string }) => t.audience === AUDIENCE.founderOnly || t.audience === AUDIENCE.sharedByFounder;
/** What a founder may ever receive. Internal items never qualify, whatever CRM returns. */
export const founderMaySee = (t: { audience?: string }) => isFounderAuthored(t) || t.audience === AUDIENCE.sharedWithFounder || t.audience === AUDIENCE.external;
/** What investor screens may show: everything except a founder's private items. */
export const investorMaySee = (t: { audience?: string }) => t.audience !== AUDIENCE.founderOnly && t.audience !== AUDIENCE.external;

export interface TaskPeople {
  ownerEmail: string;
  createdByEmail: string;
  assignedEmail: string;
  attendees: Person[];
  audience?: string;
}

export interface ModuleAccess { canCreate: boolean | null; canEdit: boolean | null; canDelete: boolean | null }

export type TaskRole = 'owner' | 'assignee' | 'attendee' | 'admin';

export interface TaskPermissions {
  roles: TaskRole[];
  /** Shown at all. Reviewers only see items they are part of. */
  view: boolean;
  /** Change any detail: subject, dates, recurrence, links, attendees… */
  edit: boolean;
  /** Change status, tick the checklist, complete/skip an occurrence. */
  progress: boolean;
  comment: boolean;
  reassign: boolean;
  delete: boolean;
}

const lc = (v: string) => v.trim().toLowerCase();

export function rolesFor(task: TaskPeople, viewer: Viewer): TaskRole[] {
  const me = lc(viewer.email);
  const roles: TaskRole[] = [];
  if (!me) return viewer.isAdmin ? ['admin'] : [];
  if (lc(task.ownerEmail) === me || (!task.ownerEmail && lc(task.createdByEmail) === me)) roles.push('owner');
  if (lc(task.assignedEmail) === me) roles.push('assignee');
  if (task.attendees.some(a => lc(a.email) === me)) roles.push('attendee');
  if (viewer.isAdmin) roles.push('admin');
  return roles;
}

/**
 * Who may do what with one item:
 *   - owner / Administrator: everything (edit details, reassign, delete).
 *   - assignee: progress (status, checklist, occurrences) and comment — not the
 *     subject, dates, links or who it is assigned to.
 *   - attendee: comment only.
 *   - anyone else CRM lets read it: view only.
 * Every write is additionally capped by the module's own Zoho flags (a profile
 * without Edit can do nothing; without Delete, cannot delete).
 *
 * This is enforced in the UI AND re-checked by the service against a fresh
 * read of the record before every write, but it is still client-side code: the
 * hard boundary is Zoho's profile permissions and data sharing on the module
 * (set it to Private so users only receive records they own or are shared).
 */
export function taskPermissions(task: TaskPeople, viewer: Viewer, access: ModuleAccess): TaskPermissions {
  const none: TaskPermissions = { roles: [], view: false, edit: false, progress: false, comment: false, reassign: false, delete: false };
  const canEdit = access.canEdit !== false;
  // Read-only deadlines pulled from the founder's other modules.
  if (task.audience === AUDIENCE.external) return { ...none, view: !!viewer.isFounder };
  if (viewer.isFounder) {
    if (!founderMaySee(task)) return none;
    // The founder's own items: everything. Items an investor shared: progress and comment only.
    if (isFounderAuthored(task)) return { roles: ['owner'], view: true, edit: canEdit, progress: canEdit, comment: canEdit, reassign: canEdit, delete: access.canDelete !== false };
    return { roles: ['assignee'], view: true, edit: false, progress: canEdit, comment: canEdit, reassign: false, delete: false };
  }
  if (!investorMaySee(task)) return none;
  // A founder's item shared with the investor team: investors read and comment, never edit it —
  // except the investor the founder assigned it to, who may also progress it.
  if (task.audience === AUDIENCE.sharedByFounder) {
    if (viewer.isReviewer) return none;
    const assignedToMe = !!viewer.email && task.assignedEmail.trim().toLowerCase() === viewer.email.trim().toLowerCase();
    return { ...none, roles: assignedToMe ? ['assignee'] : [], view: true, progress: canEdit && assignedToMe, comment: canEdit };
  }
  const roles = rolesFor(task, viewer);
  const has = (r: TaskRole) => roles.includes(r);
  const full = has('owner') || has('admin');
  return {
    roles,
    view: !viewer.isReviewer || roles.length > 0,
    edit: canEdit && full,
    progress: canEdit && (full || has('assignee')),
    comment: canEdit && (full || has('assignee') || has('attendee')),
    reassign: canEdit && full,
    delete: access.canDelete !== false && full,
  };
}

export class TaskPermissionError extends Error {
  constructor() { super('TASK_NOT_PERMITTED'); this.name = 'TaskPermissionError'; }
}

// ─── History ────────────────────────────────────────────────────────────────

export interface Actor { name: string; email: string }

export function historyEntry(actor: Actor, action: string, detail = '', now = new Date()): HistoryEntry {
  return { at: now.toISOString(), by: actor.name, byEmail: actor.email, action, detail };
}

/** Field-by-field changes, for the history tab. `label` turns a key into display text. */
export function describeChanges<T extends Record<string, unknown>>(before: T, after: T, keys: Array<keyof T>): Array<{ key: keyof T; from: string; to: string }> {
  const show = (v: unknown) => (Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? s((x as Person).name || (x as Person).email) : s(x))).join(', ') : s(v));
  return keys
    .map(k => ({ key: k, from: show(before[k]), to: show(after[k]) }))
    .filter(c => c.from !== c.to);
}
