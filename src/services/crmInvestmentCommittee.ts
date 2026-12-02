/**
 * Investment Committee — one record per committee meeting, in a single CRM
 * module (`Investment_Committee`). Members, agenda (conflicts, votes,
 * resolutions), memos, document index and the decision history are JSON in
 * large-text fields on the record (see lib/investmentCommittee.ts).
 *
 * Every write goes through `mutate`: re-read the record, apply the change,
 * append the hash-chained history entries, write everything back in ONE update
 * — so a change and its history entry can never be saved apart. Two people
 * saving the same meeting at the same instant can still lose one change (last
 * write wins), the same trade-off the app accepts for its other JSON fields.
 *
 * Investor-side only, read and written with the user's own token; CRM profile
 * permissions and record sharing decide who can read a meeting at all.
 */
import {
  zohoList, zohoCreate, zohoUpdate, zohoGetById, zohoGetSettings, zohoUploadFile, fetchModuleAccess,
  fetchFieldPicklists, downloadFieldFile, ZohoApiError, type ZohoRecord,
} from './zohoApi';
import {
  APPROVAL_RULES, MEETING_STATUSES, appendHistory, eligibleVoters, isRecused, newId, parseAgenda, parseDocIndex,
  parseHistory, parseMembers, parseMemos, quorum, resolutionErrors, sameEmail, sha256, stringifyGuarded, suggestedOutcome,
  tallyVotes, type Actor, type AgendaItem, type CommitteeMember, type Conflict, type DocIndexEntry, type HistoryEntry,
  type InvestmentMemo, type NewHistory, type Outcome, type VoteOption,
} from '../lib/investmentCommittee';

export const IC_MODULE = 'Investment_Committee';

export interface ICDocument { attachmentId: string; fileId: string; fileName: string }

export interface ICMeeting {
  id: string;
  title: string;
  date: string;
  status: string;
  location: string;
  link: string;
  quorumRecorded: number | null;
  rule: string;
  confidential: boolean;
  minutesFinalized: boolean;
  ownerName: string;
  ownerEmail: string;
  members: CommitteeMember[];
  agenda: AgendaItem[];
  /** Detail-only (empty on the list). */
  memos: InvestmentMemo[];
  history: HistoryEntry[];
  minutes: string;
  documents: ICDocument[];
  docIndex: DocIndexEntry[];
  modifiedTime: string;
}

const LIST_FIELDS = [
  'Name', 'Meeting_Date', 'Meeting_Status', 'Location', 'Meeting_Link', 'Quorum_Required', 'Approval_Rule',
  'Confidential', 'Minutes_Finalized', 'Committee_Members', 'Agenda', 'Owner', 'Modified_Time',
];
const DETAIL_FIELDS = [...LIST_FIELDS, 'Investment_Memos', 'Decision_History', 'Minutes', 'IC_Documents', 'Document_Index'].join(',');

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const owner = (v: unknown, key: 'name' | 'email') => (v && typeof v === 'object' ? str((v as Record<string, unknown>)[key]) : '');
/** Zoho rejects milliseconds and a bare 'Z' on datetime fields. */
export const zohoDateTime = (iso: string): string => new Date(iso).toISOString().replace(/\.\d{3}Z$/, '+00:00');

function parseDocuments(v: unknown): ICDocument[] {
  return ((Array.isArray(v) ? v : []) as Record<string, unknown>[])
    .map(f => ({ attachmentId: str(f['id'] ?? f['attachment_Id']), fileId: str(f['File_Id__s'] ?? f['file_Id']), fileName: str(f['File_Name__s'] ?? f['file_Name']) }))
    .filter(d => d.attachmentId);
}

function fromRecord(r: ZohoRecord): ICMeeting {
  return {
    id: r.id,
    title: str(r['Name']),
    date: str(r['Meeting_Date']),
    status: str(r['Meeting_Status']),
    location: str(r['Location']),
    link: str(r['Meeting_Link']),
    quorumRecorded: num(r['Quorum_Required']),
    rule: str(r['Approval_Rule']) || 'Simple Majority',
    confidential: r['Confidential'] === true,
    minutesFinalized: r['Minutes_Finalized'] === true,
    ownerName: owner(r['Owner'], 'name'),
    ownerEmail: owner(r['Owner'], 'email'),
    members: parseMembers(str(r['Committee_Members'])),
    agenda: parseAgenda(str(r['Agenda'])),
    memos: parseMemos(str(r['Investment_Memos'])),
    history: parseHistory(str(r['Decision_History'])),
    minutes: str(r['Minutes']),
    documents: parseDocuments(r['IC_Documents']),
    docIndex: parseDocIndex(str(r['Document_Index'])),
    modifiedTime: str(r['Modified_Time']),
  };
}

export async function fetchMeetings(): Promise<ICMeeting[]> {
  const list = await zohoList(IC_MODULE, { per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: LIST_FIELDS.join(',') });
  return list.map(fromRecord);
}

export async function fetchMeeting(id: string): Promise<ICMeeting | null> {
  const r = await zohoGetById(IC_MODULE, id, DETAIL_FIELDS);
  return r ? fromRecord(r) : null;
}

async function fetchOne(id: string): Promise<ICMeeting> {
  const m = await fetchMeeting(id);
  if (!m) throw new Error('This meeting no longer exists.');
  return m;
}

/** Every committee decision taken on one Deal Flow deal, newest first. A list + client-side filter (agenda is JSON). */
export async function fetchDecisionsForDeal(dealId: string): Promise<Array<{ meeting: ICMeeting; item: AgendaItem }>> {
  const meetings = await fetchMeetings();
  return meetings
    .flatMap(meeting => meeting.agenda.filter(i => i.dealId === dealId).map(item => ({ meeting, item })))
    .sort((a, b) => (b.meeting.date || '').localeCompare(a.meeting.date || ''));
}

export interface ICOptions { statuses: string[]; rules: string[] }

export async function fetchICOptions(): Promise<ICOptions> {
  const p = await fetchFieldPicklists(IC_MODULE).catch(() => null);
  const pick = (field: string, fallback: readonly string[]) => {
    const v = p?.[field]?.map(o => o.actual);
    return v && v.length ? v : [...fallback];
  };
  return { statuses: pick('Meeting_Status', MEETING_STATUSES), rules: pick('Approval_Rule', APPROVAL_RULES) };
}

export const fetchICAccess = () => fetchModuleAccess(IC_MODULE);

export function isICPermissionError(err: unknown): boolean {
  if (!(err instanceof ZohoApiError)) return false;
  return /NO_PERMISSION|NOT_ALLOWED|INSUFFICIENT|PERMISSION/i.test(err.code) || err.status === 403;
}

/** Thrown when a write would change something the record has already fixed (a decided item, finalized minutes). */
export class ICLockedError extends Error {
  reason: 'decided' | 'finalized';
  constructor(reason: 'decided' | 'finalized') { super('IC_LOCKED'); this.name = 'ICLockedError'; this.reason = reason; }
}
export class ICValidationError extends Error {
  problems: string[];
  constructor(problems: string[]) { super('IC_INVALID'); this.name = 'ICValidationError'; this.problems = problems; }
}

// ─── The one write path ──────────────────────────────────────────────────────

interface State {
  members: CommitteeMember[];
  agenda: AgendaItem[];
  memos: InvestmentMemo[];
  history: HistoryEntry[];
  docIndex: DocIndexEntry[];
  minutesFinalized: boolean;
  quorumRecorded: number | null;
  rule: string;
}

async function mutate(
  id: string,
  change: (state: State) => { payload?: Record<string, unknown>; history: NewHistory[]; allowWhenFinalized?: boolean },
  actor: Actor,
): Promise<ICMeeting> {
  const r = await zohoGetById(IC_MODULE, id, 'Committee_Members,Agenda,Investment_Memos,Decision_History,Document_Index,Minutes_Finalized,Quorum_Required,Approval_Rule');
  if (!r) throw new Error('This meeting no longer exists.');
  const state: State = {
    members: parseMembers(str(r['Committee_Members'])),
    agenda: parseAgenda(str(r['Agenda'])),
    memos: parseMemos(str(r['Investment_Memos'])),
    history: parseHistory(str(r['Decision_History'])),
    docIndex: parseDocIndex(str(r['Document_Index'])),
    minutesFinalized: r['Minutes_Finalized'] === true,
    quorumRecorded: num(r['Quorum_Required']),
    rule: str(r['Approval_Rule']) || 'Simple Majority',
  };
  const result = change(state);
  if (state.minutesFinalized && !result.allowWhenFinalized) throw new ICLockedError('finalized');
  const history = await appendHistory(state.history, result.history, actor);
  await zohoUpdate(IC_MODULE, id, { ...(result.payload ?? {}), Decision_History: stringifyGuarded(history) });
  return fetchOne(id);
}

const findItem = (state: State, itemId: string): AgendaItem => {
  const item = state.agenda.find(i => i.id === itemId);
  if (!item) throw new Error('This agenda item no longer exists.');
  return item;
};
const agendaPayload = (state: State) => ({ Agenda: stringifyGuarded(state.agenda) });

// ─── Meetings ────────────────────────────────────────────────────────────────

export interface MeetingInput {
  title: string;
  date: string;
  status: string;
  location: string;
  link: string;
  quorum: string;
  rule: string;
  confidential: boolean;
}

function meetingPayload(input: MeetingInput): Record<string, unknown> {
  const q = Number(input.quorum);
  return {
    Name: input.title.trim(),
    Meeting_Date: input.date ? zohoDateTime(input.date) : null,
    Meeting_Status: input.status,
    Location: input.location.trim() || null,
    Meeting_Link: input.link.trim() || null,
    Quorum_Required: input.quorum.trim() && Number.isFinite(q) && q > 0 ? Math.round(q) : null,
    Approval_Rule: input.rule,
    Confidential: input.confidential,
  };
}

export async function createMeeting(input: MeetingInput, members: CommitteeMember[], actor: Actor): Promise<string> {
  const history = await appendHistory([], [{
    type: 'meeting_created', summary: input.title.trim(),
    data: { date: input.date, rule: input.rule, quorum: input.quorum || null, confidential: input.confidential, members: members.map(m => ({ email: m.email, role: m.role, voting: m.voting })) },
  }], actor);
  return zohoCreate(IC_MODULE, {
    ...meetingPayload(input),
    Committee_Members: stringifyGuarded(members),
    Agenda: '[]',
    Decision_History: stringifyGuarded(history),
  });
}

/** Quorum, rule and confidentiality changes are recorded in the history, since they decide how votes count. */
export function updateMeeting(id: string, input: MeetingInput, actor: Actor): Promise<ICMeeting> {
  return mutate(id, () => ({
    payload: meetingPayload(input),
    history: [{ type: 'meeting_updated', summary: input.title.trim(), data: { status: input.status, date: input.date, rule: input.rule, quorum: input.quorum || null, confidential: input.confidential } }],
    // A finalized meeting's record stays editable for status/logistics only; decisions are locked elsewhere.
    allowWhenFinalized: true,
  }), actor);
}

export function saveMembers(id: string, members: CommitteeMember[], actor: Actor): Promise<ICMeeting> {
  return mutate(id, () => ({
    payload: { Committee_Members: stringifyGuarded(members) },
    history: [{ type: 'members_updated', summary: members.map(m => `${m.name} (${m.role}${m.voting ? '' : ', non-voting'})`).join(', '), data: { members: members.map(m => ({ email: m.email, role: m.role, voting: m.voting })) } }],
  }), actor);
}

export function setAttendance(id: string, email: string, attendance: CommitteeMember['attendance'], actor: Actor): Promise<ICMeeting> {
  return mutate(id, state => {
    const m = state.members.find(x => sameEmail(x.email, email));
    if (!m) throw new Error('This member is no longer on the committee for this meeting.');
    m.attendance = attendance;
    return { payload: { Committee_Members: stringifyGuarded(state.members) }, history: [{ type: 'attendance', summary: `${m.name}: ${attendance}`, data: { email, attendance } }] };
  }, actor);
}

// ─── Agenda ──────────────────────────────────────────────────────────────────

export interface AgendaInput { title: string; dealId: string; dealName: string; presenter: string; durationMins: string; confidential: boolean }

export function addAgendaItem(id: string, input: AgendaInput, actor: Actor): Promise<ICMeeting> {
  return mutate(id, state => {
    const dur = Number(input.durationMins);
    const item: AgendaItem = {
      id: newId('item'), title: input.title.trim(), dealId: input.dealId, dealName: input.dealName, presenter: input.presenter.trim(),
      durationMins: input.durationMins.trim() && Number.isFinite(dur) ? Math.round(dur) : null, confidential: input.confidential,
      conflicts: [], votes: [], resolution: null, createdAt: new Date().toISOString(),
    };
    state.agenda.push(item);
    return { payload: agendaPayload(state), history: [{ type: 'item_added', itemId: item.id, summary: item.title, data: { dealId: item.dealId, confidential: item.confidential } }] };
  }, actor);
}

export function updateAgendaItem(id: string, itemId: string, input: AgendaInput, actor: Actor): Promise<ICMeeting> {
  return mutate(id, state => {
    const item = findItem(state, itemId);
    if (item.resolution) throw new ICLockedError('decided');
    const dur = Number(input.durationMins);
    Object.assign(item, {
      title: input.title.trim(), dealId: input.dealId, dealName: input.dealName, presenter: input.presenter.trim(),
      durationMins: input.durationMins.trim() && Number.isFinite(dur) ? Math.round(dur) : null, confidential: input.confidential,
    });
    return { payload: agendaPayload(state), history: [{ type: 'item_updated', itemId, summary: item.title, data: { dealId: item.dealId, confidential: item.confidential } }] };
  }, actor);
}

export function saveMemo(id: string, memo: InvestmentMemo, actor: Actor): Promise<ICMeeting> {
  return mutate(id, state => {
    const item = findItem(state, memo.itemId);
    if (item.resolution) throw new ICLockedError('decided');
    const saved = { ...memo, updatedAt: new Date().toISOString(), updatedBy: actor.name };
    state.memos = [...state.memos.filter(m => m.itemId !== memo.itemId), saved];
    return { payload: { Investment_Memos: stringifyGuarded(state.memos) }, history: [{ type: 'memo_saved', itemId: item.id, summary: item.title, data: { recommendation: memo.recommendation, proposedAmount: memo.proposedAmount, currency: memo.currency } }] };
  }, actor);
}

/** Declare (or update) a member's conflict on an item. Recusal takes them out of the vote; any vote they cast is set aside. */
export function declareConflict(id: string, itemId: string, input: { memberEmail: string; nature: string; recused: boolean }, actor: Actor): Promise<ICMeeting> {
  return mutate(id, state => {
    const item = findItem(state, itemId);
    if (item.resolution) throw new ICLockedError('decided');
    const member = state.members.find(m => sameEmail(m.email, input.memberEmail));
    if (!member) throw new Error('Choose a committee member.');
    const conflict: Conflict = { id: newId('cf'), memberEmail: member.email, memberName: member.name, nature: input.nature.trim(), recused: input.recused, at: new Date().toISOString(), recordedBy: actor.name };
    item.conflicts = [...item.conflicts.filter(c => !sameEmail(c.memberEmail, member.email)), conflict];
    return { payload: agendaPayload(state), history: [{ type: 'conflict', itemId, summary: `${member.name}${input.recused ? ' recused' : ' declared a conflict'}`, data: { email: member.email, nature: conflict.nature, recused: input.recused } }] };
  }, actor);
}

/**
 * Record a member's vote. Only an eligible voter (voting, present, not recused)
 * can vote; changing a vote before the resolution replaces it on the item, while
 * the history keeps every vote ever cast.
 */
export function castVote(
  id: string, itemId: string, input: { memberEmail: string; vote: VoteOption; rationale: string; conditions: string }, actor: Actor,
): Promise<ICMeeting> {
  return mutate(id, state => {
    const item = findItem(state, itemId);
    if (item.resolution) throw new ICLockedError('decided');
    const member = eligibleVoters(item, state.members).find(m => sameEmail(m.email, input.memberEmail));
    if (!member) throw new ICValidationError(isRecused(item, input.memberEmail) ? ['recused'] : ['ineligible']);
    if (input.vote === 'conditional' && !input.conditions.trim()) throw new ICValidationError(['conditions']);
    const vote = {
      memberEmail: member.email, memberName: member.name, vote: input.vote, rationale: input.rationale.trim(),
      conditions: input.vote === 'conditional' ? input.conditions.trim() : '', at: new Date().toISOString(),
      recordedBy: actor.name, recordedByEmail: actor.email,
    };
    item.votes = [...item.votes.filter(v => !sameEmail(v.memberEmail, member.email)), vote];
    return { payload: agendaPayload(state), history: [{ type: 'vote', itemId, summary: `${member.name}: ${input.vote}`, data: { email: member.email, vote: input.vote, rationale: vote.rationale, conditions: vote.conditions } }] };
  }, actor);
}

/**
 * Record the committee's resolution on an item — once. The tally, quorum and
 * rule at that moment are frozen into it, and the item is locked from then on.
 */
export function recordResolution(
  id: string, itemId: string, input: { outcome: Outcome; rationale: string; conditions: string }, actor: Actor,
): Promise<ICMeeting> {
  return mutate(id, state => {
    const item = findItem(state, itemId);
    const q = quorum(state.members, state.quorumRecorded);
    const problems = resolutionErrors(item, input.outcome, input.rationale, input.conditions, q.met);
    if (problems.includes('decided')) throw new ICLockedError('decided');
    if (problems.length) throw new ICValidationError(problems);
    const tally = tallyVotes(item, state.members);
    const suggested = suggestedOutcome(tally, state.rule);
    item.resolution = {
      outcome: input.outcome, rationale: input.rationale.trim(), conditions: input.outcome === 'conditional' ? input.conditions.trim() : '',
      decidedAt: new Date().toISOString(), decidedBy: actor.name, decidedByEmail: actor.email, tally,
      eligible: eligibleVoters(item, state.members).length, present: q.present, quorumRequired: q.required, quorumMet: q.met,
      rule: state.rule, suggested,
    };
    return {
      payload: agendaPayload(state),
      history: [{ type: 'resolution', itemId, summary: `${item.title}: ${input.outcome}`, data: { ...item.resolution } }],
    };
  }, actor);
}

/** A correction or note on a decided item. It never changes the resolution — it is added to the history beside it. */
export function recordAmendment(id: string, itemId: string, text: string, actor: Actor): Promise<ICMeeting> {
  return mutate(id, state => {
    const item = findItem(state, itemId);
    if (!text.trim()) throw new ICValidationError(['rationale']);
    return { history: [{ type: 'amendment', itemId, summary: item.title, data: { text: text.trim() } }], allowWhenFinalized: true };
  }, actor);
}

// ─── Minutes ─────────────────────────────────────────────────────────────────

export function saveMinutes(id: string, minutes: string, actor: Actor): Promise<ICMeeting> {
  return mutate(id, () => ({ payload: { Minutes: minutes }, history: [] }), actor);
}

/** Locks the meeting: minutes, members, agenda, votes and conflicts can no longer change. */
export async function finalizeMinutes(id: string, minutes: string, actor: Actor): Promise<ICMeeting> {
  // The minutes' hash goes into the chained history, so a later edit to the Minutes field is detectable.
  const minutesHash = await sha256(minutes);
  return mutate(id, state => ({
    payload: { Minutes: minutes, Minutes_Finalized: true, Meeting_Status: 'Completed' },
    history: [{ type: 'minutes_finalized', summary: `${state.agenda.filter(i => i.resolution).length}/${state.agenda.length}`, data: { minutesHash } }],
  }), actor);
}

// ─── Documents ───────────────────────────────────────────────────────────────

export class SingleFileICFieldError extends Error {
  constructor() { super('SINGLE_FILE_FIELD'); this.name = 'SingleFileICFieldError'; }
}

async function documentsLimit(): Promise<number | null> {
  const res = await zohoGetSettings<{ fields?: Array<{ api_name?: string; length?: number }> }>(`/crm/v2/settings/fields?module=${IC_MODULE}`);
  const f = res?.fields?.find(x => x.api_name === 'IC_Documents');
  return typeof f?.length === 'number' ? f.length : null;
}

/**
 * Attach a supporting document (optionally to one agenda item, optionally
 * confidential). The files already attached are re-submitted alongside the new
 * one (the write replaces the field); the new entry is found by diffing ids.
 */
export async function uploadICDocument(id: string, file: File, opts: { itemId: string; confidential: boolean }, actor: Actor): Promise<ICMeeting> {
  const current = await zohoGetById(IC_MODULE, id, 'IC_Documents,Minutes_Finalized');
  if (current?.['Minutes_Finalized'] === true) throw new ICLockedError('finalized');
  const existing = parseDocuments(current?.['IC_Documents']);
  if (existing.length > 0) {
    const limit = await documentsLimit();
    if (limit !== null && existing.length >= limit) throw new SingleFileICFieldError();
  }
  const fileId = await zohoUploadFile(file, file.name);
  await zohoUpdate(IC_MODULE, id, { IC_Documents: [...existing.map(d => ({ file_id: d.fileId })).filter(d => d.file_id), { file_id: fileId }] });
  const after = parseDocuments((await zohoGetById(IC_MODULE, id, 'IC_Documents'))?.['IC_Documents']);
  const added = after.find(d => !existing.some(e => e.attachmentId === d.attachmentId));
  return mutate(id, state => {
    if (added) state.docIndex.push({ attachmentId: added.attachmentId, itemId: opts.itemId, confidential: opts.confidential, uploadedBy: actor.name, uploadedAt: new Date().toISOString() });
    return { payload: { Document_Index: stringifyGuarded(state.docIndex) }, history: [{ type: 'document', itemId: opts.itemId, summary: file.name, data: { confidential: opts.confidential } }] };
  }, actor);
}

export async function downloadICDocument(id: string, attachmentId: string): Promise<Blob> {
  const current = await zohoGetById(IC_MODULE, id, 'IC_Documents');
  if (!parseDocuments(current?.['IC_Documents']).some(d => d.attachmentId === attachmentId)) throw new Error('This file is no longer attached to the meeting.');
  return downloadFieldFile(IC_MODULE, id, attachmentId, false);
}
