/**
 * Investor Relations — the one CRM module (`Investor_Relations`) behind the
 * founder's Investor Relations page and the investor's Relations tab on a
 * company. One record per item (update, message, meeting, follow-up request,
 * information request); replies, requested items and action items are JSON on
 * the item. The investor team's contacts shown to the founder live on the
 * company's Founder_Companies record (`Relationship_Team`).
 *
 * Isolation (never another company's data, never private investor notes):
 *  - Every record carries the `Founder_Company` lookup AND the founder's
 *    `Contact` lookup. Zoho's Client Portal only returns a founder records tied
 *    to their own Contact; the app additionally filters by company id
 *    (`onlyCompany`). An investor creating an item takes both ids from that
 *    company's own Founder_Companies record — never from user input.
 *  - Nothing private is ever written here: everything in this module is
 *    founder-visible by design (see lib/investorRelations.ts).
 *  - A founder only ever writes: new Update/Message items, replies, their
 *    answers on requested items, ticks on their own action items, and their
 *    read marker — `founderWrite` sends only those fields.
 */
import { portalCreate, portalGetById, portalList, portalUpdate, zohoCreate, zohoGetById, zohoList, zohoUpdate, type ZohoRecord } from './zohoApi';
import { addNotification } from './notifications';
import { NoFounderContactError } from './founderLink';
import { loadRole } from './oauth';
import { toZohoDateTime } from './crmTasksCalendar';
import {
  STATUS, initialStatus, newId, onlyCompany, parseActions, parseRequested, parseTeam, parseThread, statusAfterReply, stringifyList,
  type ActionItem, type ItemType, type RelationItem, type RequestedItem, type Role, type TeamContact, type ThreadEntry,
} from '../lib/investorRelations';

export const RELATIONS_MODULE = 'Investor_Relations';
const COMPANY_MODULE = 'Founder_Companies';
const TEAM_FIELD = 'Relationship_Team';

const FIELDS = [
  'Name', 'Founder_Company', 'Item_Type', 'Status', 'Body', 'Highlights', 'Challenges', 'Asks', 'Due_Date', 'Meeting_Start',
  'Meeting_End', 'Meeting_Location', 'Meeting_Attendees', 'Meeting_Summary', 'Action_Items', 'Requested_Items', 'Thread',
  'Replies_Enabled', 'Author_Role', 'Author_Name', 'Author_Email', 'Founder_Email', 'Last_Activity_At', 'Last_Activity_Role',
  'Founder_Last_Read', 'Investor_Last_Read', 'Link_URL', 'Created_Time',
].join(',');

const isFounder = () => loadRole() === 'founder';
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const lookupId = (v: unknown) => (v && typeof v === 'object' ? str((v as Record<string, unknown>).id) : '');
const nowZ = () => toZohoDateTime(new Date());

function fromRecord(r: ZohoRecord): RelationItem {
  const role = (v: unknown): Role | '' => (v === 'Founder' || v === 'Investor' ? v : '');
  return {
    id: r.id, subject: str(r['Name']), founderCompanyId: lookupId(r['Founder_Company']),
    type: (str(r['Item_Type']) || 'Message') as ItemType, status: str(r['Status']) || STATUS.open,
    body: str(r['Body']), highlights: str(r['Highlights']), challenges: str(r['Challenges']), asks: str(r['Asks']),
    dueDate: str(r['Due_Date']), meetingStart: str(r['Meeting_Start']), meetingEnd: str(r['Meeting_End']),
    meetingLocation: str(r['Meeting_Location']), meetingAttendees: str(r['Meeting_Attendees']), meetingSummary: str(r['Meeting_Summary']),
    actionItems: parseActions(r['Action_Items']), requestedItems: parseRequested(r['Requested_Items']), thread: parseThread(r['Thread']),
    repliesEnabled: r['Replies_Enabled'] === true, authorRole: role(r['Author_Role']) || 'Investor', authorName: str(r['Author_Name']),
    authorEmail: str(r['Author_Email']), founderEmail: str(r['Founder_Email']), lastActivityAt: str(r['Last_Activity_At']),
    lastActivityRole: role(r['Last_Activity_Role']), founderLastRead: str(r['Founder_Last_Read']),
    investorLastRead: str(r['Investor_Last_Read']), linkUrl: str(r['Link_URL']), createdTime: str(r['Created_Time']),
  };
}

/** A founder's items — portal-scoped to their Contact, and filtered again to their own company. */
export async function fetchFounderItems(founderCompanyId: string): Promise<RelationItem[]> {
  return onlyCompany((await portalList(RELATIONS_MODULE, { per_page: '200', fields: FIELDS })).map(fromRecord), founderCompanyId);
}

/** An investor's view of one company's items (list + client-side filter: no search on lookups). */
export async function fetchCompanyItems(founderCompanyId: string): Promise<RelationItem[]> {
  const records = await zohoList(RELATIONS_MODULE, { per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: FIELDS });
  return onlyCompany(records.map(fromRecord), founderCompanyId);
}

const fresh = async (id: string, fields: string) => (isFounder() ? portalGetById(RELATIONS_MODULE, id, fields) : zohoGetById(RELATIONS_MODULE, id, fields));
const write = (id: string, data: Record<string, unknown>) => (isFounder() ? portalUpdate(RELATIONS_MODULE, id, data) : zohoUpdate(RELATIONS_MODULE, id, data));

// ─── Relationship team (on the company record) ──────────────────────────────

export async function fetchTeam(founderCompanyId: string): Promise<TeamContact[]> {
  const r = isFounder() ? await portalGetById(COMPANY_MODULE, founderCompanyId, TEAM_FIELD) : await zohoGetById(COMPANY_MODULE, founderCompanyId, TEAM_FIELD);
  return parseTeam(r?.[TEAM_FIELD]);
}

/** Investors only. */
export async function saveTeam(founderCompanyId: string, team: TeamContact[]): Promise<void> {
  await zohoUpdate(COMPANY_MODULE, founderCompanyId, { [TEAM_FIELD]: stringifyList(team.filter(c => c.name.trim())) });
}

// ─── Creating items ─────────────────────────────────────────────────────────

export interface ItemInput {
  type: ItemType; subject: string; body: string; highlights: string; challenges: string; asks: string; dueDate: string;
  meetingStart: string; meetingEnd: string; meetingLocation: string; meetingAttendees: string; meetingSummary: string;
  actionItems: ActionItem[]; requestedItems: RequestedItem[]; repliesEnabled: boolean; linkUrl: string;
}
export const emptyItemInput = (type: ItemType): ItemInput => ({
  type, subject: '', body: '', highlights: '', challenges: '', asks: '', dueDate: '', meetingStart: '', meetingEnd: '',
  meetingLocation: '', meetingAttendees: '', meetingSummary: '', actionItems: [], requestedItems: [], repliesEnabled: true, linkUrl: '',
});

/** datetime from Zoho → a datetime-local input value in this browser's time. */
function toLocalInput(v: string): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** An existing item as editable form values. */
export const inputFromItem = (item: RelationItem): ItemInput => ({
  type: item.type, subject: item.subject, body: item.body, highlights: item.highlights, challenges: item.challenges, asks: item.asks,
  dueDate: item.dueDate, meetingStart: toLocalInput(item.meetingStart), meetingEnd: toLocalInput(item.meetingEnd),
  meetingLocation: item.meetingLocation, meetingAttendees: item.meetingAttendees, meetingSummary: item.meetingSummary,
  actionItems: item.actionItems, requestedItems: item.requestedItems, repliesEnabled: item.repliesEnabled, linkUrl: item.linkUrl,
});

export interface Author { name: string; email: string }

/** datetime-local value (local time, no zone) → Zoho datetime with this browser's offset. */
const localToZoho = (v: string) => (v ? toZohoDateTime(new Date(v)) : null);

function basePayload(i: ItemInput, author: Author, authorRole: Role): Record<string, unknown> {
  const start = localToZoho(i.meetingStart);
  return {
    Name: i.subject.trim(), Item_Type: i.type, Body: i.body.trim() || null,
    Highlights: i.highlights.trim() || null, Challenges: i.challenges.trim() || null, Asks: i.asks.trim() || null,
    Due_Date: i.dueDate || null, Meeting_Start: start, Meeting_End: localToZoho(i.meetingEnd),
    Meeting_Location: i.meetingLocation.trim() || null, Meeting_Attendees: i.meetingAttendees.trim() || null,
    Meeting_Summary: i.meetingSummary.trim() || null, Action_Items: stringifyList(i.actionItems.filter(a => a.text.trim())),
    Requested_Items: stringifyList(i.requestedItems.filter(r => r.label.trim())), Replies_Enabled: i.repliesEnabled,
    Link_URL: i.linkUrl.trim() || null, Author_Role: authorRole, Author_Name: author.name, Author_Email: author.email,
    Status: initialStatus(i.type, authorRole, start ? new Date(i.meetingStart).toISOString() : ''),
    Last_Activity_At: nowZ(), Last_Activity_Role: authorRole,
    [authorRole === 'Founder' ? 'Founder_Last_Read' : 'Investor_Last_Read']: nowZ(),
  };
}
const dropNulls = (p: Record<string, unknown>) => { for (const k of Object.keys(p)) if (p[k] === null) delete p[k]; return p; };

/** A founder sends an investor update or a message. Replies stay enabled on what the founder starts. */
export async function createFounderItem(i: ItemInput, ctx: { founderCompanyId: string; companyName: string; author: Author }): Promise<string> {
  if (i.type !== 'Update' && i.type !== 'Message') throw new Error('NOT_ALLOWED');
  const payload = dropNulls({
    ...basePayload({ ...i, repliesEnabled: true, actionItems: [], requestedItems: [], meetingStart: '', meetingEnd: '' }, ctx.author, 'Founder'),
    Founder_Company: { id: ctx.founderCompanyId }, Founder_Email: ctx.author.email,
  });
  const id = await portalCreate(RELATIONS_MODULE, payload);
  void notify({
    type: 'company_update', title: i.type === 'Update' ? 'Investor update received' : 'New message from a founder',
    message: `${ctx.companyName}: ${i.subject.trim()}`, actor: ctx.author.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio',
  });
  return id;
}

/**
 * The investor team starts an item for one company. The company link and the
 * founder's Contact (which is what makes it appear in that founder's portal)
 * are read from the company's own record, never typed in.
 */
export async function createInvestorItem(i: ItemInput, founderCompanyId: string, author: Author): Promise<string> {
  const company = await zohoGetById(COMPANY_MODULE, founderCompanyId, 'Contact,Email,Name');
  const contactId = lookupId(company?.['Contact']);
  if (!contactId) throw new NoFounderContactError();
  const founderEmail = str(company?.['Email']);
  const id = await zohoCreate(RELATIONS_MODULE, dropNulls({
    ...basePayload(i, author, 'Investor'), Founder_Company: { id: founderCompanyId }, Contact: { id: contactId }, Founder_Email: founderEmail || null,
  }));
  if (founderEmail) {
    void notify({
      type: 'company_update', title: i.type === 'Meeting' ? 'Meeting shared with you' : `New ${i.type.toLowerCase()} from your investors`,
      message: `${author.name}: ${i.subject.trim()}`, actor: author.name, actorRole: 'investor', targetRole: 'founder',
      targetEmail: founderEmail, link: '/investor-relations',
    });
  }
  return id;
}

export { NoFounderContactError };

// ─── Working on an item ─────────────────────────────────────────────────────

/** Add a reply (fresh read of the thread first), pass the ball to the other side, mark it read for me. */
export async function reply(item: RelationItem, body: string, by: Role, author: Author, companyName = ''): Promise<ThreadEntry[]> {
  if (by === 'Founder' && !(item.repliesEnabled && !['Completed', 'Closed', 'Cancelled'].includes(item.status))) throw new Error('REPLIES_DISABLED');
  const current = parseThread((await fresh(item.id, 'Thread'))?.['Thread']);
  const next = [...current, { id: newId(), role: by, name: author.name, email: author.email, body: body.trim(), at: new Date().toISOString() }];
  await write(item.id, {
    Thread: stringifyList(next), Status: statusAfterReply(item, by), Last_Activity_At: nowZ(), Last_Activity_Role: by,
    [by === 'Founder' ? 'Founder_Last_Read' : 'Investor_Last_Read']: nowZ(),
  });
  if (by === 'Founder') {
    void notify({ type: 'company_update', title: 'Founder replied', message: `${companyName || author.name}: ${item.subject}`, actor: author.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  } else if (item.founderEmail) {
    void notify({ type: 'company_update', title: 'New reply from your investors', message: `${author.name}: ${item.subject}`, actor: author.name, actorRole: 'investor', targetRole: 'founder', targetEmail: item.founderEmail, link: '/investor-relations' });
  }
  return next;
}

/**
 * The founder answers an information request: only `provided` / `response`
 * change, on items that already exist (a fresh read, so the investor's list is
 * never altered). When everything is provided the request goes back to the
 * investor team.
 */
export async function answerRequestedItems(item: RelationItem, answers: Record<string, { provided: boolean; response: string }>, author: Author): Promise<RequestedItem[]> {
  const current = parseRequested((await fresh(item.id, 'Requested_Items'))?.['Requested_Items']);
  const next = current.map(r => {
    const a = answers[r.id];
    if (!a) return r;
    return { ...r, provided: a.provided, response: a.response.trim(), providedAt: a.provided ? (r.providedAt || new Date().toISOString()) : '' };
  });
  const allDone = next.length > 0 && next.every(r => r.provided);
  await write(item.id, {
    Requested_Items: stringifyList(next), Last_Activity_At: nowZ(), Last_Activity_Role: 'Founder', Founder_Last_Read: nowZ(),
    ...(allDone && item.status === STATUS.awaitingFounder ? { Status: STATUS.awaitingInvestor } : {}),
  });
  void notify({ type: 'company_update', title: 'Information provided', message: `${author.name} answered "${item.subject}" (${next.filter(r => r.provided).length}/${next.length})`, actor: author.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  return next;
}

/**
 * The side that wrote an item edits it. A founder only ever sends the fields of
 * an Update/Message (subject, body, highlights, challenges, asks, link). An
 * investor may also change the due date, meeting details, action items and the
 * requested items — re-read first so the founder's answers and ticks made since
 * this page loaded are kept (matched by id); only labels/texts change.
 */
export async function editItem(item: RelationItem, i: ItemInput, by: Role, author: Author, companyName = ''): Promise<void> {
  if (item.authorRole !== by) throw new Error('NOT_ALLOWED');
  const data: Record<string, unknown> = {
    Name: i.subject.trim(), Body: i.body.trim() || null, Link_URL: i.linkUrl.trim() || null,
    Highlights: i.highlights.trim() || null, Challenges: i.challenges.trim() || null, Asks: i.asks.trim() || null,
  };
  if (by === 'Investor') {
    const cur = await fresh(item.id, 'Requested_Items,Action_Items');
    const requested = parseRequested(cur?.['Requested_Items']);
    const actions = parseActions(cur?.['Action_Items']);
    Object.assign(data, {
      Due_Date: i.dueDate || null, Meeting_Start: localToZoho(i.meetingStart), Meeting_End: localToZoho(i.meetingEnd),
      Meeting_Location: i.meetingLocation.trim() || null, Meeting_Attendees: i.meetingAttendees.trim() || null,
      Meeting_Summary: i.meetingSummary.trim() || null, Replies_Enabled: i.repliesEnabled,
      Requested_Items: stringifyList(i.requestedItems.filter(r => r.label.trim()).map(r => { const f = requested.find(x => x.id === r.id); return f ? { ...f, label: r.label.trim() } : r; })),
      Action_Items: stringifyList(i.actionItems.filter(a => a.text.trim()).map(a => { const f = actions.find(x => x.id === a.id); return f ? { ...f, text: a.text.trim(), owner: a.owner } : a; })),
    });
  }
  data.Last_Activity_At = nowZ(); data.Last_Activity_Role = by;
  data[by === 'Founder' ? 'Founder_Last_Read' : 'Investor_Last_Read'] = nowZ();
  await write(item.id, data);
  if (by === 'Founder') {
    void notify({ type: 'company_update', title: 'Founder edited an item', message: `${companyName || author.name}: ${i.subject.trim()}`, actor: author.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  } else if (item.founderEmail) {
    void notify({ type: 'company_update', title: 'Investor Relations updated', message: `${author.name} edited "${i.subject.trim()}"`, actor: author.name, actorRole: 'investor', targetRole: 'founder', targetEmail: item.founderEmail, link: '/investor-relations' });
  }
}

/** Tick an action item. A founder may only tick items owned by the founder. */
export async function toggleActionItem(item: RelationItem, actionId: string, done: boolean, by: Role): Promise<ActionItem[]> {
  const current = parseActions((await fresh(item.id, 'Action_Items'))?.['Action_Items']);
  const next = current.map(a => (a.id === actionId && (by === 'Investor' || a.owner === 'Founder') ? { ...a, done } : a));
  await write(item.id, { Action_Items: stringifyList(next) });
  return next;
}

/** Remember that I have seen the latest activity (drives unread dots). */
export async function markRead(item: RelationItem, me: Role): Promise<void> {
  await write(item.id, { [me === 'Founder' ? 'Founder_Last_Read' : 'Investor_Last_Read']: nowZ() });
}

/** Investors only: change status, allow/stop replies, or record the shared meeting summary and action items. */
export async function investorUpdate(item: RelationItem, patch: Partial<{ status: string; repliesEnabled: boolean; meetingSummary: string; actionItems: ActionItem[] }>, author: Author): Promise<void> {
  const data: Record<string, unknown> = {};
  if (patch.status !== undefined) data.Status = patch.status;
  if (patch.repliesEnabled !== undefined) data.Replies_Enabled = patch.repliesEnabled;
  if (patch.meetingSummary !== undefined) data.Meeting_Summary = patch.meetingSummary.trim() || null;
  if (patch.actionItems !== undefined) data.Action_Items = stringifyList(patch.actionItems.filter(a => a.text.trim()));
  data.Last_Activity_At = nowZ(); data.Last_Activity_Role = 'Investor'; data.Investor_Last_Read = nowZ();
  await zohoUpdate(RELATIONS_MODULE, item.id, data);
  if (item.founderEmail && (patch.meetingSummary !== undefined || patch.status)) {
    void notify({ type: 'company_update', title: 'Investor Relations updated', message: `${author.name} updated "${item.subject}"${patch.status ? ` (${patch.status})` : ''}`, actor: author.name, actorRole: 'investor', targetRole: 'founder', targetEmail: item.founderEmail, link: '/investor-relations' });
  }
}

async function notify(n: Parameters<typeof addNotification>[0]): Promise<void> {
  try { await addNotification(n); window.dispatchEvent(new Event('notifications-updated')); } catch { /* the item is saved either way */ }
}
