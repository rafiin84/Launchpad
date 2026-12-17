/**
 * Milestones — the one CRM module (`Milestones`) behind the founder's
 * Milestones page and the investor's Milestones tab on a company. One record
 * per milestone, linked to the company by `Founder_Company` (and to the
 * founder's portal identity by `Contact`, which Zoho sets on portal-created
 * records). Progress history (`Progress_Updates`) and investor follow-ups
 * (`Follow_Ups`) are JSON on the record; supporting files are the
 * `Supporting_Files` File Upload field (up to MAX_FILES).
 *
 * Who writes what: both sides can create milestones, edit them, post progress
 * and upload files (the founder with the portal token, an investor with the CRM
 * token — same records, so each sees the other's changes); only an investor
 * reviews (`Review_Status`, `Reviewed_By/On`), and both write follow-ups. An
 * investor-created milestone carries the founder's `Contact` (read from the
 * company record) so it reaches the founder's portal, and `Founder_Email`
 * always stays the founder's (it targets their notifications).
 */
import {
  downloadFieldFile, portalCreate, portalGetById, portalList, portalUpdate, portalUploadFile,
  zohoCreate, zohoGetById, zohoList, zohoUpdate, zohoUploadFile, type ZohoRecord,
} from './zohoApi';
import { fetchFounderLink } from './founderLink';
import { addNotification } from './notifications';
import { loadRole } from './oauth';
import { toZohoDateTime } from './crmTasksCalendar';
import {
  MAX_FILES, REVIEW, newId, parseFollowUps, parseUpdates, stringifyList, toNumber,
  type FollowUp, type Milestone, type MilestoneFile, type MilestoneInput, type ProgressUpdate, type Role,
} from '../lib/milestones';

export const MILESTONES_MODULE = 'Milestones';
const FILES = 'Supporting_Files';
const FIELDS = [
  'Name', 'Founder_Company', 'Category', 'Description', 'Start_Date', 'Target_Date', 'Completed_Date', 'Milestone_Status', 'Progress',
  'Priority', 'Metric_Name', 'Metric_Unit', 'Baseline_Value', 'Target_Value', 'Current_Value', 'Milestone_Owner', 'Progress_Updates',
  FILES, 'Review_Status', 'Reviewed_By', 'Reviewed_On', 'Follow_Ups', 'Founder_Email', 'Last_Updated_By', 'Last_Update_At',
  'Related_Round', 'Created_Time',
].join(',');

const isFounder = () => loadRole() === 'founder';
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === '') return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const lookup = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : null);
const nowZ = () => toZohoDateTime(new Date());

/** A File Upload field reads back with different key names on the admin and portal APIs (see crmDocuments.ts). */
function parseFiles(v: unknown): MilestoneFile[] {
  return (Array.isArray(v) ? v as Record<string, unknown>[] : []).map(f => ({
    attachmentId: str(f['id'] ?? f['attachment_Id'] ?? f['attachment_Id__s']),
    fileId: str(f['File_Id__s'] ?? f['file_Id']),
    fileName: str(f['File_Name__s'] ?? f['file_Name'] ?? f['file_name']),
  })).filter(f => f.attachmentId);
}

function fromRecord(r: ZohoRecord): Milestone {
  const round = lookup(r['Related_Round']);
  return {
    id: r.id, title: str(r['Name']), founderCompanyId: str(lookup(r['Founder_Company'])?.id), category: str(r['Category']),
    description: str(r['Description']), startDate: str(r['Start_Date']), targetDate: str(r['Target_Date']), completedDate: str(r['Completed_Date']),
    status: str(r['Milestone_Status']) || 'Not Started', progress: num(r['Progress']), priority: str(r['Priority']),
    metricName: str(r['Metric_Name']), metricUnit: str(r['Metric_Unit']), baselineValue: num(r['Baseline_Value']),
    targetValue: num(r['Target_Value']), currentValue: num(r['Current_Value']), owner: str(r['Milestone_Owner']),
    updates: parseUpdates(r['Progress_Updates']), files: parseFiles(r[FILES]), reviewStatus: str(r['Review_Status']) || REVIEW.none,
    reviewedBy: str(r['Reviewed_By']), reviewedOn: str(r['Reviewed_On']), followUps: parseFollowUps(r['Follow_Ups']),
    founderEmail: str(r['Founder_Email']), lastUpdatedBy: str(r['Last_Updated_By']), lastUpdateAt: str(r['Last_Update_At']),
    roundId: str(round?.id), roundName: str(round?.name), createdTime: str(r['Created_Time']),
  };
}

const onlyCompany = (list: Milestone[], founderCompanyId: string) => list.filter(m => m.founderCompanyId === founderCompanyId);

/** The founder's own milestones (portal-scoped to their Contact, filtered again to their company). */
export async function fetchFounderMilestones(founderCompanyId: string): Promise<Milestone[]> {
  return onlyCompany((await portalList(MILESTONES_MODULE, { per_page: '200', fields: FIELDS })).map(fromRecord), founderCompanyId);
}
/** An investor's view of one company's milestones (list + client-side filter: no search on lookups). */
export async function fetchCompanyMilestones(founderCompanyId: string): Promise<Milestone[]> {
  const records = await zohoList(MILESTONES_MODULE, { per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: FIELDS });
  return onlyCompany(records.map(fromRecord), founderCompanyId);
}

const read = (id: string, fields: string) => (isFounder() ? portalGetById(MILESTONES_MODULE, id, fields) : zohoGetById(MILESTONES_MODULE, id, fields));
const write = (id: string, data: Record<string, unknown>) => (isFounder() ? portalUpdate(MILESTONES_MODULE, id, data) : zohoUpdate(MILESTONES_MODULE, id, data));

/** Who is writing and for which company — the founder on their page, or an investor on the company's tab. */
export interface FounderContext { founderCompanyId: string; companyName: string; user: { name: string; email: string } }
const today = () => new Date().toISOString().slice(0, 10);

function founderPayload(i: MilestoneInput, ctx: FounderContext): Record<string, unknown> {
  const progress = i.status === 'Completed' ? 100 : toNumber(i.progress);
  return {
    Name: i.title.trim(), Founder_Company: { id: ctx.founderCompanyId }, Category: i.category, Description: i.description.trim() || null,
    Priority: i.priority || null, Milestone_Status: i.status, Milestone_Owner: i.owner.trim() || null,
    Start_Date: i.startDate || null, Target_Date: i.targetDate || null,
    Completed_Date: i.status === 'Completed' ? (i.completedDate || today()) : null,
    Progress: progress === null ? null : Math.round(progress), Metric_Name: i.metricName.trim() || null, Metric_Unit: i.metricUnit.trim() || null,
    Baseline_Value: toNumber(i.baselineValue), Target_Value: toNumber(i.targetValue), Current_Value: toNumber(i.currentValue),
    Related_Round: i.roundId ? { id: i.roundId } : null, Founder_Email: ctx.user.email, Last_Updated_By: ctx.user.name, Last_Update_At: nowZ(),
  };
}

export async function createMilestone(i: MilestoneInput, ctx: FounderContext): Promise<string> {
  const payload = founderPayload(i, ctx);
  payload.Review_Status = REVIEW.none;
  for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  const id = await portalCreate(MILESTONES_MODULE, payload);
  notify({ title: 'New milestone', message: `${ctx.companyName} added a milestone: ${i.title.trim()}`, actor: ctx.user.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  return id;
}

export async function updateMilestone(previous: Milestone, i: MilestoneInput, ctx: FounderContext): Promise<void> {
  await portalUpdate(MILESTONES_MODULE, previous.id, founderPayload(i, ctx));
  if (previous.status !== i.status && (i.status === 'Completed' || i.status === 'At Risk' || i.status === 'Delayed')) {
    notify({ title: 'Milestone updated', message: `${ctx.companyName}: "${i.title.trim()}" is now ${i.status}`, actor: ctx.user.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  }
}

/** The investor team adds a milestone for a company. */
export async function createMilestoneForCompany(i: MilestoneInput, ctx: FounderContext): Promise<string> {
  const link = await fetchFounderLink(ctx.founderCompanyId);
  const payload: Record<string, unknown> = {
    ...founderPayload(i, ctx), Review_Status: REVIEW.none, Founder_Email: link.founderEmail || null, Contact: { id: link.contactId },
  };
  for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  const id = await zohoCreate(MILESTONES_MODULE, payload);
  if (link.founderEmail) notify({ title: 'Milestone added by your investors', message: `${ctx.user.name} added a milestone: ${i.title.trim()}`, actor: ctx.user.name, actorRole: 'investor', targetRole: 'founder', targetEmail: link.founderEmail, link: '/milestones' });
  return id;
}

/** The investor team edits a milestone (the founder's email and the review fields are left as they are). */
export async function updateMilestoneForCompany(previous: Milestone, i: MilestoneInput, ctx: FounderContext): Promise<void> {
  const payload = founderPayload(i, ctx);
  payload.Founder_Email = previous.founderEmail || null;
  await zohoUpdate(MILESTONES_MODULE, previous.id, payload);
  if (previous.founderEmail) notify({ title: 'Milestone updated by your investors', message: `${ctx.user.name} updated "${i.title.trim()}"${previous.status !== i.status ? ` (now ${i.status})` : ''}`, actor: ctx.user.name, actorRole: 'investor', targetRole: 'founder', targetEmail: previous.founderEmail, link: '/milestones' });
}

/**
 * Either side posts a progress update: appended to the history (fresh read
 * first) and written to Progress / Status / Current Value in the same update,
 * so the record and its history never disagree.
 */
export async function postProgress(m: Milestone, u: { progress: number; status: string; currentValue: number | null; note: string }, ctx: FounderContext): Promise<ProgressUpdate[]> {
  const history = parseUpdates((await read(m.id, 'Progress_Updates'))?.['Progress_Updates']);
  const progress = u.status === 'Completed' ? 100 : Math.max(0, Math.min(100, Math.round(u.progress)));
  const entry: ProgressUpdate = { id: newId(), at: new Date().toISOString(), by: ctx.user.name, progress, status: u.status, currentValue: u.currentValue, note: u.note.trim() };
  const next = [...history, entry];
  await write(m.id, {
    Progress_Updates: stringifyList(next), Progress: progress, Milestone_Status: u.status, Current_Value: u.currentValue,
    Completed_Date: u.status === 'Completed' ? (m.completedDate || today()) : null,
    Last_Updated_By: ctx.user.name, Last_Update_At: nowZ(),
  });
  const what = `"${m.title}" ${progress}% · ${u.status}${entry.note ? ` — ${entry.note.slice(0, 100)}` : ''}`;
  if (isFounder()) notify({ title: 'Milestone progress', message: `${ctx.companyName}: ${what}`, actor: ctx.user.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  else if (m.founderEmail) notify({ title: 'Milestone progress from your investors', message: `${ctx.user.name}: ${what}`, actor: ctx.user.name, actorRole: 'investor', targetRole: 'founder', targetEmail: m.founderEmail, link: '/milestones' });
  return next;
}

// ─── Supporting files ───────────────────────────────────────────────────────

export class TooManyFilesError extends Error { constructor() { super('TOO_MANY_FILES'); this.name = 'TooManyFilesError'; } }

/**
 * Attach a file, keeping the ones already there (Zoho replaces a File Upload
 * field's whole value on write, so the existing `file_id`s are re-sent).
 */
export async function uploadMilestoneFile(m: Milestone, file: File): Promise<MilestoneFile[]> {
  const existing = parseFiles((await read(m.id, FILES))?.[FILES]);
  if (existing.length >= MAX_FILES) throw new TooManyFilesError();
  const fileId = isFounder() ? await portalUploadFile(file, file.name) : await zohoUploadFile(file, file.name);
  await write(m.id, { [FILES]: [...existing.map(f => ({ file_id: f.fileId })).filter(f => f.file_id), { file_id: fileId }] });
  return parseFiles((await read(m.id, FILES))?.[FILES]);
}

/** Remove one file: re-send every other file's `file_id`. Read back to confirm it is gone. */
export async function removeMilestoneFile(m: Milestone, attachmentId: string): Promise<MilestoneFile[]> {
  const existing = parseFiles((await read(m.id, FILES))?.[FILES]);
  const keep = existing.filter(f => f.attachmentId !== attachmentId);
  await write(m.id, { [FILES]: keep.length ? keep.map(f => ({ file_id: f.fileId })) : [{ attachment_id: attachmentId, _delete: null }] });
  let after = parseFiles((await read(m.id, FILES))?.[FILES]);
  if (after.some(f => f.attachmentId === attachmentId)) {
    // Some Zoho editions keep unlisted entries; remove explicitly.
    await write(m.id, { [FILES]: [{ attachment_id: attachmentId, _delete: null }] });
    after = parseFiles((await read(m.id, FILES))?.[FILES]);
  }
  return after;
}

/** Fresh read of the field, confirm the file is still attached, then download it. */
export async function openMilestoneFile(m: Milestone, attachmentId: string): Promise<string> {
  const files = parseFiles((await read(m.id, FILES))?.[FILES]);
  if (!files.some(f => f.attachmentId === attachmentId)) throw new Error('This file is no longer attached to the milestone.');
  return URL.createObjectURL(await downloadFieldFile(MILESTONES_MODULE, m.id, attachmentId, isFounder()));
}

// ─── Review & follow-ups ────────────────────────────────────────────────────

/** Add a follow-up (investor question or founder answer). Fresh read, append, write. */
export async function addFollowUp(m: Milestone, body: string, role: Role, user: { name: string }, companyName = ''): Promise<FollowUp[]> {
  const current = parseFollowUps((await read(m.id, 'Follow_Ups'))?.['Follow_Ups']);
  const next = [...current, { id: newId(), at: new Date().toISOString(), by: user.name, role, body: body.trim(), resolved: false }];
  await write(m.id, { Follow_Ups: stringifyList(next) });
  if (role === 'Founder') notify({ title: 'Milestone follow-up answered', message: `${companyName || user.name}: "${m.title}"`, actor: user.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio' });
  else if (m.founderEmail) notify({ title: 'Investor follow-up on a milestone', message: `${user.name} on "${m.title}": ${body.trim().slice(0, 120)}`, actor: user.name, actorRole: 'investor', targetRole: 'founder', targetEmail: m.founderEmail, link: '/milestones' });
  return next;
}

/** Investors only: mark every follow-up resolved (or reopen them). */
export async function setFollowUpsResolved(m: Milestone, resolved: boolean): Promise<void> {
  const current = parseFollowUps((await zohoGetById(MILESTONES_MODULE, m.id, 'Follow_Ups'))?.['Follow_Ups']);
  await zohoUpdate(MILESTONES_MODULE, m.id, { Follow_Ups: stringifyList(current.map(f => ({ ...f, resolved }))) });
}

/** Investors only: record a review; a note becomes a follow-up the founder can answer. */
export async function reviewMilestone(m: Milestone, status: string, note: string, reviewer: { name: string }): Promise<void> {
  await zohoUpdate(MILESTONES_MODULE, m.id, { Review_Status: status, Reviewed_By: reviewer.name, Reviewed_On: nowZ() });
  if (note.trim()) await addFollowUp(m, note, 'Investor', reviewer);
  else if (m.founderEmail) notify({ title: 'Milestone reviewed', message: `${reviewer.name} marked "${m.title}" as ${status}`, actor: reviewer.name, actorRole: 'investor', targetRole: 'founder', targetEmail: m.founderEmail, link: '/milestones' });
}

function notify(n: Omit<Parameters<typeof addNotification>[0], 'type'>): void {
  void addNotification({ type: 'company_update', ...n }).then(() => window.dispatchEvent(new Event('notifications-updated'))).catch(() => undefined);
}
