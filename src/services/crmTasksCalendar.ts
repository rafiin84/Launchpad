/**
 * Tasks & Calendar — every task, meeting, call, reminder and deadline is one
 * record in a single CRM module, `Tasks_Calendar` (see lib/tasksCalendar.ts for
 * the rules). Read and written with the signed-in CRM user's own token.
 *
 * Related records are LINKED by lookup (Applications, Portfolios = Companies,
 * Deal_Flow_Pipeline, Investments, Investment_Committee, Contacts), never copied.
 *
 * Permission model, outermost first:
 *   1. Zoho decides which records the user receives and whether their profile
 *      may create / edit / delete in the module (read via the module's
 *      `creatable` / `editable` / `deletable` flags to hide controls).
 *   2. The app's record-level rule (taskPermissions): owner/admin edit, assignee
 *      progresses, attendee comments. Every write here RE-READS the record and
 *      re-checks that rule against the fresh copy before writing, and an
 *      assignee's checklist save is refused if it adds, removes or renames items.
 *   3. Zoho rejects anything the profile can't do; that refusal is reported as
 *      a permission error.
 */
import {
  zohoList, zohoCreate, zohoUpdate, zohoGetById, zohoDelete, zohoGetSettings, fetchCrmUserDirectory,
  portalList, portalCreate, portalUpdate, portalGetById, portalDelete,
  ZohoApiError, type ZohoRecord, type CrmUserLite,
} from './zohoApi';
import { loadRole } from './oauth';
import { addNotification } from './notifications';
import {
  ASSIGNEE, AUDIENCE, COMPLETED, TaskPermissionError, founderMaySee, investorMaySee, isFounderAuthored, describeChanges, historyEntry, isTimed, parseChecklist, parseComments,
  parseDateKey, parseHistory, parseOccurrenceLog, parsePeople, parseTime, newId, stringifyGuarded,
  stringifyHistory, taskPermissions,
  type Actor, type ChecklistItem, type HistoryEntry, type ModuleAccess, type OccurrenceMark, type Person,
  type TaskComment, type TaskCore, type TaskPermissions, type Viewer,
} from '../lib/tasksCalendar';

export const TASK_MODULE = 'Tasks_Calendar';

export type LinkKind = 'application' | 'company' | 'deal' | 'investment' | 'icMeeting' | 'founder';
export const LINK_FIELDS: Record<LinkKind, string> = {
  application: 'Related_Application',
  company: 'Related_Company',
  deal: 'Related_Deal',
  investment: 'Related_Investment',
  icMeeting: 'Related_IC_Meeting',
  founder: 'Related_Founder',
};
export const LINK_KINDS = Object.keys(LINK_FIELDS) as LinkKind[];
export interface RecordLink { id: string; name: string }

export interface TaskItem extends TaskCore {
  id: string;
  subject: string;
  priority: string;
  description: string;
  location: string;
  meetingLink: string;
  assignedId: string;
  assignedName: string;
  assignedEmail: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  createdByName: string;
  createdByEmail: string;
  completedOn: string;
  completedBy: string;
  attendees: Person[];
  checklist: ChecklistItem[];
  /** Detail-only (empty on the list). */
  comments: TaskComment[];
  history: HistoryEntry[];
  links: Partial<Record<LinkKind, RecordLink>>;
  createdTime: string;
  modifiedTime: string;
  /** Who the item belongs to — see AUDIENCE in lib/tasksCalendar.ts. */
  audience: string;
  /** The person who wrote it (founder items: the founder; Owner is the portal's default owner there). */
  authorName: string;
  authorEmail: string;
  /** A founder's own items name their assignee as text (founders can't pick CRM users). */
  founderAssignee: string;
  founderCompanyId: string;
  founderCompanyName: string;
  /** Who it is assigned to — see ASSIGNEE. '' = unassigned (or an older record). */
  assigneeKind: string;
  /** Read-only deadlines from other founder modules: where the item opens. */
  externalPath?: string;
}

const LIST_FIELDS = [
  'Name', 'Item_Type', 'Status', 'Priority', 'Due_Date', 'Due_Time', 'Starts_At', 'Ends_At', 'Assigned_To', 'Owner',
  'Created_By', 'Location', 'Meeting_Link', 'Reminder_Minutes', 'Repeats', 'Repeat_Every', 'Repeat_On', 'Repeat_Until',
  'Completed_On', 'Completed_By', 'Attendees', 'Checklist', 'Occurrence_Log', ...Object.values(LINK_FIELDS),
  'Founder_Company', 'Founder_Contact', 'Audience', 'Author_Name', 'Author_Email', 'Founder_Assignee', 'Assignee_Kind', 'Assignee_Email',
  'Created_Time', 'Modified_Time',
];
/** A founder's portal profile never gets the investor-only link fields. */
const FOUNDER_LIST_FIELDS = LIST_FIELDS.filter(f => !Object.values(LINK_FIELDS).includes(f) && f !== 'Assigned_To' && f !== 'Owner' && f !== 'Created_By');

const isFounder = () => loadRole() === 'founder';
/** The same calls, through the founder's portal token or the CRM user's token. */
const api = {
  list: (params: Record<string, string>) => (isFounder() ? portalList(TASK_MODULE, params) : zohoList(TASK_MODULE, params)),
  get: (id: string, fields: string) => (isFounder() ? portalGetById(TASK_MODULE, id, fields) : zohoGetById(TASK_MODULE, id, fields)),
  create: (data: Record<string, unknown>) => (isFounder() ? portalCreate(TASK_MODULE, data) : zohoCreate(TASK_MODULE, data)),
  update: (id: string, data: Record<string, unknown>) => (isFounder() ? portalUpdate(TASK_MODULE, id, data) : zohoUpdate(TASK_MODULE, id, data)),
  del: (id: string) => (isFounder() ? portalDelete(TASK_MODULE, id) : zohoDelete(TASK_MODULE, id)),
};
/** Founders receive only founder-visible items; investors never see a founder's private ones. */
const visibleToMe = (t: TaskItem) => (isFounder() ? founderMaySee(t) : investorMaySee(t));
const DETAIL_FIELDS = [...LIST_FIELDS, 'Description', 'Task_Comments', 'Task_History'].join(',');
const FOUNDER_DETAIL_FIELDS = [...FOUNDER_LIST_FIELDS, 'Description', 'Task_Comments', 'Task_History'].join(',');

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const lookup = (v: unknown, key: 'id' | 'name' | 'email'): string =>
  (v && typeof v === 'object' ? str((v as Record<string, unknown>)[key]) : '');

/** Local wall-clock time with its offset — Zoho rejects milliseconds and a bare 'Z'. */
export function toZohoDateTime(d: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
    + `${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}

function fromRecord(r: ZohoRecord, users: Map<string, CrmUserLite>): TaskItem {
  const assignedId = lookup(r['Assigned_To'], 'id');
  const kind = str(r['Assignee_Kind']) || (assignedId ? ASSIGNEE.crmUser : str(r['Founder_Assignee']) ? ASSIGNEE.founderTeam : '');
  // Assigned across sides: the person is a name + email on the record (no CRM-user lookup).
  const crossSide = kind === ASSIGNEE.founder || kind === ASSIGNEE.investorContact;
  const links: Partial<Record<LinkKind, RecordLink>> = {};
  for (const k of LINK_KINDS) {
    const id = lookup(r[LINK_FIELDS[k]], 'id');
    if (id) links[k] = { id, name: lookup(r[LINK_FIELDS[k]], 'name') };
  }
  return {
    id: r.id,
    subject: str(r['Name']),
    type: str(r['Item_Type']) || 'Task',
    status: str(r['Status']) || 'Not Started',
    priority: str(r['Priority']) || 'Medium',
    dueDate: str(r['Due_Date']),
    dueTime: str(r['Due_Time']),
    startsAt: str(r['Starts_At']),
    endsAt: str(r['Ends_At']),
    repeats: str(r['Repeats']) || 'None',
    repeatEvery: num(r['Repeat_Every']),
    repeatOn: str(r['Repeat_On']),
    repeatUntil: str(r['Repeat_Until']),
    reminderMinutes: num(r['Reminder_Minutes']),
    occurrenceLog: parseOccurrenceLog(str(r['Occurrence_Log'])),
    description: str(r['Description']),
    location: str(r['Location']),
    meetingLink: str(r['Meeting_Link']),
    assignedId,
    assignedName: crossSide ? str(r['Founder_Assignee']) : lookup(r['Assigned_To'], 'name') || users.get(assignedId)?.full_name || '',
    // A user-lookup value carries no email; the CRM user list supplies it.
    assignedEmail: crossSide ? str(r['Assignee_Email']) : lookup(r['Assigned_To'], 'email') || users.get(assignedId)?.email || '',
    ownerId: lookup(r['Owner'], 'id'),
    ownerName: users.get(lookup(r['Owner'], 'id'))?.full_name || lookup(r['Owner'], 'name'),
    ownerEmail: lookup(r['Owner'], 'email') || users.get(lookup(r['Owner'], 'id'))?.email || '',
    createdByName: lookup(r['Created_By'], 'name'),
    createdByEmail: lookup(r['Created_By'], 'email'),
    completedOn: str(r['Completed_On']),
    completedBy: str(r['Completed_By']),
    attendees: parsePeople(str(r['Attendees'])),
    checklist: parseChecklist(str(r['Checklist'])),
    comments: parseComments(str(r['Task_Comments'])),
    history: parseHistory(str(r['Task_History'])),
    links,
    createdTime: str(r['Created_Time']),
    modifiedTime: str(r['Modified_Time']),
    audience: str(r['Audience']) || AUDIENCE.internal,
    authorName: str(r['Author_Name']),
    authorEmail: str(r['Author_Email']),
    founderAssignee: kind === ASSIGNEE.founderTeam ? str(r['Founder_Assignee']) : '',
    assigneeKind: kind,
    founderCompanyId: lookup(r['Founder_Company'], 'id'),
    founderCompanyName: lookup(r['Founder_Company'], 'name'),
  };
}

async function userMap(): Promise<Map<string, CrmUserLite>> {
  if (isFounder()) return new Map(); // a portal token can't read the CRM user list
  const users = await fetchCrmUserDirectory().catch(() => [] as CrmUserLite[]);
  return new Map(users.map(u => [u.id, u]));
}

/** Every item CRM returns for this user (paged, up to 2,000). */
export async function fetchTasks(): Promise<TaskItem[]> {
  const [users, records] = await Promise.all([userMap(), (async () => {
    const all: ZohoRecord[] = [];
    for (let page = 1; page <= 10; page++) {
      const batch = await api.list({
        per_page: '200', page: String(page), ...(isFounder() ? {} : { sort_by: 'Modified_Time', sort_order: 'desc' }),
        fields: (isFounder() ? FOUNDER_LIST_FIELDS : LIST_FIELDS).join(','),
      });
      all.push(...batch);
      if (batch.length < 200) break;
    }
    return all;
  })()]);
  return records.map(r => fromRecord(r, users)).filter(visibleToMe);
}

export async function fetchTask(id: string): Promise<TaskItem | null> {
  const [users, r] = await Promise.all([userMap(), api.get(id, isFounder() ? FOUNDER_DETAIL_FIELDS : DETAIL_FIELDS)]);
  const t = r ? fromRecord(r, users) : null;
  return t && visibleToMe(t) ? t : null;
}

async function fetchOne(id: string): Promise<TaskItem> {
  const t = await fetchTask(id);
  if (!t) throw new Error('This item no longer exists.');
  return t;
}

/** Items linked to one record of another module — a list + client-side filter (no search on lookups). */
export async function fetchTasksLinkedTo(kind: LinkKind, recordId: string): Promise<TaskItem[]> {
  return (await fetchTasks()).filter(t => t.links[kind]?.id === recordId);
}

// ─── Access ─────────────────────────────────────────────────────────────────

export async function fetchTaskAccess(): Promise<ModuleAccess> {
  const res = await zohoGetSettings<{ modules?: Array<Record<string, unknown>> }>(`/crm/v2/settings/modules/${TASK_MODULE}`, isFounder());
  const m = res?.modules?.[0];
  const flag = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
  return {
    canCreate: m ? flag(m['creatable']) : null,
    canEdit: m ? flag(m['editable']) : null,
    canDelete: m ? flag(m['deletable']) : null,
  };
}

export function isTaskPermissionError(err: unknown): boolean {
  if (err instanceof TaskPermissionError) return true;
  if (!(err instanceof ZohoApiError)) return false;
  return /NO_PERMISSION|NOT_ALLOWED|INSUFFICIENT|PERMISSION/i.test(err.code) || err.status === 403;
}

export interface WriteContext {
  actor: Actor; viewer: Viewer; access: ModuleAccess;
  /** Founders: their company record and their own Contact (the portal link). */
  founder?: { companyId: string; contactId: string };
}

/** Fresh read + permission check. Throws TaskPermissionError when the action isn't allowed. */
async function guard(id: string, ctx: WriteContext, need: keyof Omit<TaskPermissions, 'roles'>): Promise<TaskItem> {
  const fresh = await fetchOne(id);
  const perms = taskPermissions(fresh, ctx.viewer, ctx.access);
  if (!perms[need]) throw new TaskPermissionError();
  return fresh;
}

// ─── Input ──────────────────────────────────────────────────────────────────

/** What the form edits. Blank strings mean "not recorded". */
export interface TaskInput {
  subject: string;
  type: string;
  status: string;
  priority: string;
  dueDate: string;
  dueTime: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  assignedId: string;
  description: string;
  location: string;
  meetingLink: string;
  reminderMinutes: string;
  repeats: string;
  repeatEvery: string;
  repeatOn: string[];
  repeatUntil: string;
  attendees: Person[];
  links: Partial<Record<LinkKind, string>>;
  /** Investor: put this item in one founder's calendar (that company's Founder_Companies id). */
  shareWithFounder: boolean;
  founderCompanyId: string;
  /** Founder: show their own item to the investor team (otherwise it stays private). */
  shareWithInvestors: boolean;
  founderAssignee: string;
  /**
   * Who it is assigned to across sides (ASSIGNEE): investors pick a CRM user
   * (`assignedId`) or "Founder" (the founder of `founderCompanyId`); founders
   * pick a team member (`founderAssignee`, a name) or an investor-team contact
   * (`assigneeEmail` + `founderAssignee` as the name).
   */
  assigneeKind: string;
  assigneeEmail: string;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const localTime = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

export function emptyTaskInput(defaults: Partial<TaskInput> = {}): TaskInput {
  return {
    subject: '', type: 'Task', status: 'Not Started', priority: 'Medium', dueDate: '', dueTime: '',
    startDate: '', startTime: '', endDate: '', endTime: '', assignedId: '', description: '', location: '',
    meetingLink: '', reminderMinutes: '', repeats: 'None', repeatEvery: '1', repeatOn: [], repeatUntil: '',
    attendees: [], links: {}, shareWithFounder: false, founderCompanyId: '', shareWithInvestors: false, founderAssignee: '', assigneeKind: '', assigneeEmail: '', ...defaults,
  };
}

export function inputFromTask(t: TaskItem): TaskInput {
  const start = t.startsAt ? new Date(t.startsAt) : null;
  const end = t.endsAt ? new Date(t.endsAt) : null;
  const links: Partial<Record<LinkKind, string>> = {};
  for (const k of LINK_KINDS) if (t.links[k]) links[k] = t.links[k]!.id;
  return {
    subject: t.subject, type: t.type, status: t.status, priority: t.priority, dueDate: t.dueDate, dueTime: t.dueTime,
    startDate: start ? localDate(start) : '', startTime: start ? localTime(start) : '',
    endDate: end ? localDate(end) : '', endTime: end ? localTime(end) : '',
    assignedId: t.assignedId, description: t.description, location: t.location, meetingLink: t.meetingLink,
    reminderMinutes: t.reminderMinutes === null ? '' : String(t.reminderMinutes), repeats: t.repeats,
    repeatEvery: t.repeatEvery === null ? '1' : String(t.repeatEvery),
    repeatOn: t.repeatOn ? t.repeatOn.split(',').filter(Boolean) : [], repeatUntil: t.repeatUntil,
    attendees: t.attendees, links,
    shareWithFounder: t.audience === AUDIENCE.sharedWithFounder, founderCompanyId: t.founderCompanyId,
    shareWithInvestors: t.audience === AUDIENCE.sharedByFounder,
    founderAssignee: t.assigneeKind === ASSIGNEE.investorContact ? t.assignedName : t.founderAssignee,
    assigneeKind: t.assigneeKind, assigneeEmail: t.assigneeKind === ASSIGNEE.investorContact ? t.assignedEmail : '',
  };
}

function combine(date: string, time: string): Date | null {
  const d = parseDateKey(date);
  if (!d) return null;
  const tm = parseTime(time) ?? { h: 0, m: 0 };
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), tm.h, tm.m);
}

function toPayload(input: TaskInput): Record<string, unknown> {
  const timed = isTimed(input);
  const recurring = input.repeats && input.repeats !== 'None';
  const start = timed ? combine(input.startDate, input.startTime) : null;
  const end = timed ? combine(input.endDate || input.startDate, input.endTime) : null;
  const every = Number(input.repeatEvery);
  const reminder = input.reminderMinutes.trim() === '' ? null : Number(input.reminderMinutes);
  const p: Record<string, unknown> = {
    Name: input.subject.trim(),
    Item_Type: input.type,
    Status: input.status,
    Priority: input.priority,
    Due_Date: !timed && input.dueDate ? input.dueDate : null,
    Due_Time: !timed && input.dueDate && parseTime(input.dueTime) ? input.dueTime : null,
    Starts_At: start ? toZohoDateTime(start) : null,
    Ends_At: start && end && end > start ? toZohoDateTime(end) : null,
    Assigned_To: input.assignedId ? { id: input.assignedId } : null,
    Description: input.description.trim() || null,
    Location: input.location.trim() || null,
    Meeting_Link: input.meetingLink.trim() || null,
    Reminder_Minutes: reminder !== null && Number.isFinite(reminder) ? Math.round(reminder) : null,
    Repeats: recurring ? input.repeats : 'None',
    Repeat_Every: recurring && Number.isFinite(every) && every >= 1 ? Math.round(every) : null,
    Repeat_On: recurring && input.repeats === 'Weekly' && input.repeatOn.length ? input.repeatOn.join(',') : null,
    Repeat_Until: recurring && input.repeatUntil ? input.repeatUntil : null,
    Attendees: input.attendees.length ? stringifyGuarded(input.attendees) : null,
  };
  if (isFounder()) {
    // A founder's own item: no CRM-user lookup, no investor-module links. Assigned to one of their own
    // team (a name) or to an investor-team contact — which shares it with the investor team.
    delete p.Assigned_To;
    const toInvestor = input.assigneeKind === ASSIGNEE.investorContact && !!input.assigneeEmail.trim();
    const name = input.founderAssignee.trim();
    p.Assignee_Kind = toInvestor ? ASSIGNEE.investorContact : name ? ASSIGNEE.founderTeam : null;
    p.Assignee_Email = toInvestor ? input.assigneeEmail.trim() : null;
    p.Founder_Assignee = name || null;
    p.Audience = input.shareWithInvestors || toInvestor ? AUDIENCE.sharedByFounder : AUDIENCE.founderOnly;
    return p;
  }
  // Investor: a CRM user, or the founder of the company it is shared with (filled in by sharingFields).
  p.Assignee_Kind = input.assigneeKind === ASSIGNEE.founder ? ASSIGNEE.founder : input.assignedId ? ASSIGNEE.crmUser : null;
  if (input.assigneeKind === ASSIGNEE.founder) p.Assigned_To = null;
  if (input.assigneeKind !== ASSIGNEE.founder) { p.Founder_Assignee = null; p.Assignee_Email = null; }
  for (const k of LINK_KINDS) p[LINK_FIELDS[k]] = input.links[k] ? { id: input.links[k] } : null;
  return p;
}

/**
 * Investor sharing. Ticking "Share with founder" sets the company AND the
 * founder's own Contact (read from that company's record) — the Contact is what
 * puts it in the founder's portal. Unticking clears both, so it leaves the
 * founder's calendar. Related_Founder is never used for this: it marks
 * internal items about a founder, which must stay internal.
 */
async function sharingFields(input: TaskInput): Promise<Record<string, unknown>> {
  // Assigning to the founder always shares it with them.
  const share = (input.shareWithFounder || input.assigneeKind === ASSIGNEE.founder) && !!input.founderCompanyId;
  if (!share) return { Audience: AUDIENCE.internal, Founder_Company: null, Founder_Contact: null };
  const company = await zohoGetById('Founder_Companies', input.founderCompanyId, 'Contact,Email');
  const contactId = lookup(company?.['Contact'], 'id');
  if (!contactId) throw new NoFounderContactError();
  const out: Record<string, unknown> = { Audience: AUDIENCE.sharedWithFounder, Founder_Company: { id: input.founderCompanyId }, Founder_Contact: { id: contactId } };
  if (input.assigneeKind === ASSIGNEE.founder) {
    out.Founder_Assignee = lookup(company?.['Contact'], 'name') || null;
    out.Assignee_Email = str(company?.['Email']) || null;
  }
  return out;
}

/** Tell the person an item was just assigned to, across sides. Never blocks the save. */
function notifyAssigned(payload: Record<string, unknown>, subject: string, actor: Actor): void {
  const kind = payload['Assignee_Kind'];
  const email = str(payload['Assignee_Email']);
  const text = `${actor.name} assigned you: ${subject.trim()}`;
  const send = (n: Parameters<typeof addNotification>[0]) =>
    void addNotification(n).then(() => window.dispatchEvent(new Event('notifications-updated'))).catch(() => undefined);
  if (kind === ASSIGNEE.founder && email) {
    send({ type: 'company_update', title: 'Task assigned to you', message: text, actor: actor.name, actorRole: 'investor', targetRole: 'founder', targetEmail: email, link: '/tasks' });
  } else if (kind === ASSIGNEE.investorContact) {
    send({ type: 'company_update', title: 'A founder assigned you a task', message: `${text} (${str(payload['Founder_Assignee']) || email})`, actor: actor.name, actorRole: 'founder', targetRole: 'investor', link: '/tasks' });
  }
}

/** The chosen company's founder profile has no Contact, so a shared item could never reach the founder. */
export class NoFounderContactError extends Error {
  constructor() { super('NO_FOUNDER_CONTACT'); this.name = 'NoFounderContactError'; }
}

/** Keys compared for the history tab, with the payload key they come from. */
const TRACKED: Array<[keyof TaskInput, string]> = [
  ['subject', 'subject'], ['type', 'type'], ['status', 'status'], ['priority', 'priority'],
  ['dueDate', 'dueDate'], ['dueTime', 'dueTime'], ['startDate', 'startDate'], ['startTime', 'startTime'],
  ['endDate', 'endDate'], ['endTime', 'endTime'], ['location', 'location'], ['meetingLink', 'meetingLink'],
  ['reminderMinutes', 'reminderMinutes'], ['repeats', 'repeats'], ['repeatEvery', 'repeatEvery'],
  ['repeatOn', 'repeatOn'], ['repeatUntil', 'repeatUntil'], ['attendees', 'attendees'],
  ['shareWithFounder', 'shareWithFounder'], ['shareWithInvestors', 'shareWithInvestors'], ['founderAssignee', 'founderAssignee'],
  ['assigneeKind', 'assigneeKind'], ['assigneeEmail', 'assigneeEmail'],
];

function completionFields(status: string, prev: string, actor: Actor, now: Date): Record<string, unknown> {
  if (status === COMPLETED && prev !== COMPLETED) return { Completed_On: toZohoDateTime(now), Completed_By: actor.name || actor.email };
  if (status !== COMPLETED && prev === COMPLETED) return { Completed_On: null, Completed_By: null };
  return {};
}

// ─── Writes ─────────────────────────────────────────────────────────────────

export async function createTask(input: TaskInput, ctx: WriteContext, assigneeName = '', now = new Date()): Promise<string> {
  if (ctx.access.canCreate === false) throw new TaskPermissionError();
  const history = [historyEntry(ctx.actor, 'created', input.type, now)];
  if (input.assignedId) history.push(historyEntry(ctx.actor, 'assigned', assigneeName, now));
  const payload = toPayload(input);
  payload['Task_History'] = stringifyHistory(history);
  payload['Author_Name'] = ctx.actor.name; payload['Author_Email'] = ctx.actor.email;
  Object.assign(payload, completionFields(input.status, '', ctx.actor, now));
  if (isFounder()) {
    if (!ctx.founder) throw new TaskPermissionError();
    payload['Founder_Company'] = { id: ctx.founder.companyId };
    if (ctx.founder.contactId) payload['Founder_Contact'] = { id: ctx.founder.contactId };
    for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  } else {
    Object.assign(payload, await sharingFields(input));
  }
  const id = await api.create(payload);
  notifyAssigned(payload, input.subject, ctx.actor);
  return id;
}

/**
 * Edit an item's details. Needs `edit` (owner/admin) on a FRESH copy of the
 * record. Changed fields are appended to Task_History in the same write.
 */
export async function updateTask(id: string, input: TaskInput, ctx: WriteContext, names: { assignee: string }, now = new Date()): Promise<TaskItem> {
  const fresh = await guard(id, ctx, 'edit');
  const before = inputFromTask(fresh);
  const history = [...fresh.history];
  for (const c of describeChanges(before as unknown as Record<string, unknown>, input as unknown as Record<string, unknown>, TRACKED.map(t => t[0]))) {
    history.push(historyEntry(ctx.actor, 'changed', `${String(c.key)}: ${c.from || '—'} → ${c.to || '—'}`, now));
  }
  if (before.assignedId !== input.assignedId) history.push(historyEntry(ctx.actor, input.assignedId ? 'assigned' : 'unassigned', names.assignee, now));
  const linksChanged = LINK_KINDS.some(k => (before.links[k] ?? '') !== (input.links[k] ?? ''));
  if (linksChanged) history.push(historyEntry(ctx.actor, 'links', '', now));
  if (before.description !== input.description) history.push(historyEntry(ctx.actor, 'changed', 'description', now));

  const payload = toPayload(input);
  payload['Task_History'] = stringifyHistory(history);
  Object.assign(payload, completionFields(input.status, fresh.status, ctx.actor, now));
  if (!isFounder()) {
    if (isFounderAuthored(fresh)) throw new TaskPermissionError();
    Object.assign(payload, await sharingFields(input));
  }
  await api.update(id, payload);
  const reassigned = before.assigneeKind !== input.assigneeKind || before.assigneeEmail !== input.assigneeEmail || (input.assigneeKind === ASSIGNEE.founder && before.founderCompanyId !== input.founderCompanyId);
  if (reassigned) notifyAssigned(payload, input.subject, ctx.actor);
  return fetchOne(id);
}

/** Change only the status — the assignee's path. */
export async function setTaskStatus(id: string, status: string, ctx: WriteContext, now = new Date()): Promise<TaskItem> {
  const fresh = await guard(id, ctx, 'progress');
  if (fresh.status === status) return fresh;
  const history = [...fresh.history, historyEntry(ctx.actor, 'status', `${fresh.status} → ${status}`, now)];
  await api.update(id, {
    Status: status, Task_History: stringifyHistory(history), ...completionFields(status, fresh.status, ctx.actor, now),
  });
  return fetchOne(id);
}

/**
 * Mark one occurrence of a recurring item done or skipped, or reopen it
 * (`status: null`). Read-modify-write on Occurrence_Log.
 */
export async function markOccurrence(id: string, key: string, status: OccurrenceMark['status'] | null, ctx: WriteContext, now = new Date()): Promise<TaskItem> {
  const fresh = await guard(id, ctx, 'progress');
  const log = fresh.occurrenceLog.filter(o => o.date !== key);
  if (status) log.push({ date: key, status, by: ctx.actor.name || ctx.actor.email, at: now.toISOString() });
  log.sort((a, b) => a.date.localeCompare(b.date));
  const history = [...fresh.history, historyEntry(ctx.actor, status ? `occurrence_${status}` : 'occurrence_reopened', key, now)];
  await api.update(id, { Occurrence_Log: stringifyGuarded(log), Task_History: stringifyHistory(history) });
  return fetchOne(id);
}

/**
 * Save the checklist. With `edit` any change is allowed; with only `progress`
 * (the assignee) the items must be exactly the same items with the same text —
 * only their ticks may change — or the save is refused.
 */
export async function saveChecklist(id: string, items: ChecklistItem[], ctx: WriteContext, now = new Date()): Promise<TaskItem> {
  const fresh = await guard(id, ctx, 'progress');
  const perms = taskPermissions(fresh, ctx.viewer, ctx.access);
  if (!perms.edit) {
    const sig = (list: ChecklistItem[]) => list.map(i => `${i.id}\u0000${i.text}`).sort().join('\u0001');
    if (sig(items) !== sig(fresh.checklist)) throw new TaskPermissionError();
  }
  const prev = new Map(fresh.checklist.map(i => [i.id, i]));
  const stamped = items.map(i => {
    const was = prev.get(i.id);
    if (i.done && !was?.done) return { ...i, doneBy: ctx.actor.name || ctx.actor.email, doneAt: now.toISOString() };
    if (!i.done) return { id: i.id, text: i.text, done: false };
    return i;
  });
  const done = stamped.filter(i => i.done).length;
  const history = [...fresh.history, historyEntry(ctx.actor, 'checklist', `${done}/${stamped.length}`, now)];
  await api.update(id, { Checklist: stamped.length ? stringifyGuarded(stamped) : null, Task_History: stringifyHistory(history) });
  return fetchOne(id);
}

export async function addComment(id: string, text: string, ctx: WriteContext, now = new Date()): Promise<TaskItem> {
  const fresh = await guard(id, ctx, 'comment');
  const comment: TaskComment = { id: newId(), by: ctx.actor.name, byEmail: ctx.actor.email, at: now.toISOString(), text: text.trim() };
  await api.update(id, { Task_Comments: stringifyGuarded([...fresh.comments, comment]) });
  return fetchOne(id);
}

/**
 * Move a non-recurring item to another day (calendar drag), keeping its time
 * and duration. Needs `edit`. Recurring series are moved from the edit form.
 */
export async function rescheduleTask(id: string, toDay: string, ctx: WriteContext, now = new Date()): Promise<TaskItem> {
  const fresh = await guard(id, ctx, 'edit');
  if (fresh.repeats && fresh.repeats !== 'None') throw new Error('RECURRING');
  const target = parseDateKey(toDay);
  if (!target) throw new Error('Invalid date');
  const payload: Record<string, unknown> = {};
  let from: string;
  if (isTimed(fresh)) {
    const start = new Date(fresh.startsAt);
    if (Number.isNaN(start.getTime())) throw new Error('No start time');
    from = localDate(start);
    const shifted = new Date(target.getFullYear(), target.getMonth(), target.getDate(), start.getHours(), start.getMinutes());
    payload['Starts_At'] = toZohoDateTime(shifted);
    if (fresh.endsAt) {
      const end = new Date(fresh.endsAt);
      payload['Ends_At'] = toZohoDateTime(new Date(shifted.getTime() + (end.getTime() - start.getTime())));
    }
  } else {
    from = fresh.dueDate;
    payload['Due_Date'] = toDay;
  }
  if (from === toDay) return fresh;
  payload['Task_History'] = stringifyHistory([...fresh.history, historyEntry(ctx.actor, 'rescheduled', `${from || '—'} → ${toDay}`, now)]);
  await api.update(id, payload);
  return fetchOne(id);
}

/** Moves the record to Zoho's recycle bin (recoverable there). Owner/admin only. */
export async function deleteTask(id: string, ctx: WriteContext): Promise<void> {
  await guard(id, ctx, 'delete');
  await api.del(id);
}
