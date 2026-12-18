/**
 * Finance Updates — the one CRM module (`Finance_Updates`) behind the founder's
 * Finance Updates page and the investor's Finance Update tab on a company.
 * One record per VERSION of a report: a founder submits a period, and submitting
 * it again adds version N+1 instead of editing the old record, so the version
 * history is simply the set of records for a period. Every record links to the
 * company through the `Founder_Company` lookup (→ Founder_Companies), which is
 * how the investor's company page finds it.
 *
 * Who can do what, and why it is safe:
 *  - A founder writes with their own portal token and only reaches their own
 *    records (Zoho scopes a portal user to records associated with their
 *    Contact). They can edit a Draft in place; anything already submitted is
 *    never edited — a correction is a new version.
 *  - An investor reads with their own token. Whether they can see a given
 *    company's reports is Zoho's call (profile + record sharing), so the app
 *    never widens it. Drafts are never requested for an investor.
 *  - Review fields (Review_Status, Reviewed_By, Reviewed_On, Review_Notes) are
 *    written by investors only. Founders must be set to read-only on them under
 *    Setup → Portals → Field Permissions — that is what stops a founder from
 *    approving their own report; the app also never sends them from a founder.
 */
import {
  zohoCreate, zohoGetById, zohoList, zohoUpdate, portalCreate, portalGetById, portalList, portalUpdate, type ZohoRecord,
  zohoUploadFile, portalUploadFile, downloadFieldFile, zohoGetAttachments, zohoDownloadAttachment, zohoUploadAttachment,
} from './zohoApi';
import { parseStatements, stringifyStatements, type FinancialStatements } from '../lib/financeStatements';
import { addNotification } from './notifications';
import { loadRole } from './oauth';
import { fetchFounderLink } from './founderLink';
import {
  METRICS, STATUS, AGREED_VALUE, nextVersion, normalizeStatus, parseAgreed, parseAgreedSnapshot, periodBounds, periodKey, periodLabel, groupByPeriod, isFrequency,
  MAX_FINANCE_DOCUMENTS, type FinanceAttachment, type FinanceDocument, type FinanceReport, type Frequency, type MetricKey, type Metrics,
} from '../lib/financeReports';

export const FINANCE_MODULE = 'Finance_Updates';
/** File Upload field (up to 5 files) holding the documents a version's figures came from. */
const DOCS_FIELD = 'Finance_Documents';

const FIELDS = [
  'Name', 'Founder_Company', 'Frequency', 'Period_Year', 'Period_Number', 'Period_Start', 'Period_End',
  'Report_Currency', ...METRICS.map(m => m.field), 'Review_Status', 'Submitted_On', 'Submitted_By',
  'Submitted_By_Email', 'Reviewed_By', 'Reviewed_On', 'Review_Notes', 'Version', 'Founder_Notes', 'Agreed_Metrics', 'Modified_Time',
  'Financial_Statements', DOCS_FIELD,
].join(',');

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const lookupId = (v: unknown): string => (v && typeof v === 'object' ? str((v as Record<string, unknown>).id) : '');

function fromRecord(r: ZohoRecord): FinanceReport {
  const m = {} as Metrics;
  for (const def of METRICS) m[def.key] = num(r[def.field]);
  return {
    ...m,
    id: r.id,
    name: str(r['Name']),
    founderCompanyId: lookupId(r['Founder_Company']),
    founderCompanyName: r['Founder_Company'] && typeof r['Founder_Company'] === 'object' ? str((r['Founder_Company'] as Record<string, unknown>).name) : '',
    frequency: str(r['Frequency']),
    year: num(r['Period_Year']) ?? 0,
    number: num(r['Period_Number']) ?? 0,
    periodStart: str(r['Period_Start']),
    periodEnd: str(r['Period_End']),
    currency: str(r['Report_Currency']),
    status: normalizeStatus(str(r['Review_Status'])),
    submittedOn: str(r['Submitted_On']),
    submittedBy: str(r['Submitted_By']),
    submittedByEmail: str(r['Submitted_By_Email']),
    reviewedBy: str(r['Reviewed_By']),
    reviewedOn: str(r['Reviewed_On']),
    reviewNotes: str(r['Review_Notes']),
    version: num(r['Version']) ?? 1,
    founderNotes: str(r['Founder_Notes']),
    modifiedTime: str(r['Modified_Time']),
    agreedMetrics: parseAgreedSnapshot(r['Agreed_Metrics']),
    statements: parseStatements(r['Financial_Statements']),
    documents: parseDocuments(r[DOCS_FIELD]),
  };
}

/** A File Upload field reads back with different key names on the admin and portal APIs (see crmDocuments.ts). */
function parseDocuments(v: unknown): FinanceDocument[] {
  return (Array.isArray(v) ? v as Record<string, unknown>[] : []).map(f => ({
    attachmentId: str(f['id'] ?? f['attachment_Id'] ?? f['attachment_Id__s']),
    fileId: str(f['File_Id__s'] ?? f['file_Id']),
    fileName: str(f['File_Name__s'] ?? f['file_Name'] ?? f['file_name']),
    size: num(f['Size__s'] ?? f['file_Size'] ?? f['size']),
  })).filter(f => f.attachmentId);
}

export class TooManyDocumentsError extends Error { constructor() { super('TOO_MANY_DOCUMENTS'); this.name = 'TooManyDocumentsError'; } }

/** Upload the new files and return the File Upload value: the files already on the record (re-sent — Zoho replaces the whole value) plus the new ones. */
async function documentsValue(existing: FinanceDocument[], files: File[], portal: boolean): Promise<Array<{ file_id: string }> | undefined> {
  if (!files.length) return undefined;
  if (existing.length + files.length > MAX_FINANCE_DOCUMENTS) throw new TooManyDocumentsError();
  const ids: string[] = [];
  for (const f of files) ids.push(portal ? await portalUploadFile(f, f.name) : await zohoUploadFile(f, f.name));
  return [...existing.map(d => ({ file_id: d.fileId })).filter(d => d.file_id), ...ids.map(file_id => ({ file_id }))];
}

/** Fresh read of the field, confirm the document is still attached, then download it (object URL). */
export async function openFinanceDocument(report: FinanceReport, attachmentId: string): Promise<string> {
  return URL.createObjectURL(await fieldDocumentBlob(report.id, attachmentId));
}

async function fieldDocumentBlob(reportId: string, attachmentId: string): Promise<Blob> {
  const portal = loadRole() === 'founder';
  const r = portal ? await portalGetById(FINANCE_MODULE, reportId, DOCS_FIELD) : await zohoGetById(FINANCE_MODULE, reportId, DOCS_FIELD);
  if (!parseDocuments(r?.[DOCS_FIELD]).some(d => d.attachmentId === attachmentId)) throw new Error('This document is no longer attached to the report.');
  return downloadFieldFile(FINANCE_MODULE, reportId, attachmentId, portal);
}

/**
 * Everything attached to one version, read fresh: the files in its
 * Finance_Documents field plus — for an investor — the record's Attachments
 * related list in Zoho CRM (where an investor's uploads also go, and where
 * anyone may attach a file directly in CRM). A file present in both is shown
 * once (the CRM attachment). Founders get the field only: the portal can't
 * use the Attachments API.
 */
export async function fetchReportAttachments(report: FinanceReport): Promise<FinanceAttachment[]> {
  const portal = loadRole() === 'founder';
  const r = portal ? await portalGetById(FINANCE_MODULE, report.id, DOCS_FIELD) : await zohoGetById(FINANCE_MODULE, report.id, DOCS_FIELD);
  const field: FinanceAttachment[] = parseDocuments(r?.[DOCS_FIELD]).map(d => ({
    source: 'field', id: d.attachmentId, fileName: d.fileName, size: d.size ?? null,
    addedOn: report.submittedOn, addedBy: report.submittedBy,
  }));
  if (portal) return field;
  const crm: FinanceAttachment[] = (await zohoGetAttachments(FINANCE_MODULE, report.id)).map(a => ({
    source: 'crm', id: a.id, fileName: str(a.File_Name), size: num(a.Size),
    addedOn: str(a.Created_Time), addedBy: str(a.Created_By?.name),
  }));
  const fieldByName = new Map(field.map(f => [f.fileName.toLowerCase(), f.id]));
  const inCrm = new Set(crm.map(a => a.fileName.toLowerCase()));
  return [
    ...crm.map(a => ({ ...a, fieldId: fieldByName.get(a.fileName.toLowerCase()) })),
    ...field.filter(f => !inCrm.has(f.fileName.toLowerCase())),
  ];
}

/** A file attached directly in Zoho CRM (no copy on the report) that the browser isn't allowed to download. */
export class CrmOnlyAttachmentError extends Error { constructor() { super('CRM_ONLY_ATTACHMENT'); this.name = 'CrmOnlyAttachmentError'; } }

/**
 * The file behind one attachment, downloaded with the user's own token.
 *
 * Zoho's Attachments download (`/{module}/{id}/Attachments/{id}`) sends no
 * CORS header, so a browser call fails with "Failed to fetch". Every file
 * uploaded through the app also sits in Finance_Documents, whose download
 * action does allow the browser, so that copy is what is downloaded. Only a
 * file attached directly in CRM has no such copy; it is tried, and if the
 * browser blocks it the caller says to open it in Zoho CRM.
 */
export async function attachmentBlob(reportId: string, a: FinanceAttachment): Promise<Blob> {
  if (a.source === 'field') return fieldDocumentBlob(reportId, a.id);
  if (a.fieldId) return fieldDocumentBlob(reportId, a.fieldId);
  let blob: Blob | null = null;
  try { blob = await zohoDownloadAttachment(FINANCE_MODULE, reportId, a.id); } catch { throw new CrmOnlyAttachmentError(); }
  if (!blob) throw new CrmOnlyAttachmentError();
  return blob;
}

/** Zoho wants a datetime as yyyy-MM-ddTHH:mm:ss±HH:mm. */
const zohoNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');

/**
 * An investor's view of a company's reports: every version CRM lets them read,
 * except drafts (a draft is the founder's working copy, not a report).
 *
 * This is a plain list + client-side filter, not a search criteria query:
 * `Founder_Company` is a lookup field, and Zoho's Search Records API does not
 * support `equals` on lookup fields (nor `not_equal` on any field) — trying it
 * returns "Invalid query formed". Filtering client-side only narrows what the
 * investor's own token already returned, so it never widens access.
 */
export async function fetchReportsForInvestor(founderCompanyId: string): Promise<FinanceReport[]> {
  const records = await zohoList(FINANCE_MODULE, {
    per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: FIELDS,
  });
  return records.map(fromRecord).filter(r => r.founderCompanyId === founderCompanyId && r.status !== STATUS.draft && isFrequency(r.frequency));
}

/**
 * Every finance update the investor's token can read, across all companies
 * (no drafts) — for the dashboard's per-company growth. Same plain list +
 * client-side filter as above; it never widens what CRM returns.
 */
export async function fetchAllFinanceReports(): Promise<FinanceReport[]> {
  const records = await zohoList(FINANCE_MODULE, {
    per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: FIELDS,
  });
  return records.map(fromRecord).filter(r => r.status !== STATUS.draft && isFrequency(r.frequency));
}

/**
 * Every version of one company's reports the investor's token can read, drafts
 * included — used only to number an investor's new version so it never
 * collides with a founder's draft for the same period. Never shown.
 */
async function allVersionsForInvestor(founderCompanyId: string): Promise<FinanceReport[]> {
  const records = await zohoList(FINANCE_MODULE, { per_page: '200', fields: FIELDS });
  return records.map(fromRecord).filter(r => r.founderCompanyId === founderCompanyId && isFrequency(r.frequency));
}

/** A founder's own reports, drafts included — Zoho returns only the portal user's own records. */
export async function fetchReportsForFounder(): Promise<FinanceReport[]> {
  const records = await portalList(FINANCE_MODULE, { per_page: '200', fields: FIELDS });
  return records.map(fromRecord).filter(r => isFrequency(r.frequency));
}

export interface SubmitInput {
  founderCompanyId: string;
  companyName: string;
  frequency: Frequency;
  year: number;
  number: number;
  currency: string;
  metrics: Metrics;
  founderNotes: string;
  submitter: { name: string; email: string };
  /** Save without sending: stays a Draft the investor never sees. */
  asDraft: boolean;
  /** Every version this founder already has for any period (used to number the new one). */
  existing: FinanceReport[];
  /** The company's agreed metrics at the time of saving (null = standard set) — kept on the version. */
  agreed: MetricKey[] | null;
  /** The period's financial statements (null = none given). */
  statements: FinancialStatements | null;
  /** Documents to attach to this version. */
  files: File[];
}

/**
 * Save a founder's report. A Draft for the period is edited in place; submitting
 * promotes it. Anything already submitted is left untouched — a correction is
 * written as the next version. Review fields are never included.
 */
export async function saveFounderReport(i: SubmitInput): Promise<string> {
  const versions = groupByPeriod(i.existing).get(periodKey({ frequency: i.frequency, year: i.year, number: i.number })) ?? [];
  const draft = versions.find(v => v.status === STATUS.draft);
  const version = draft ? draft.version : nextVersion(versions);
  const { start, end } = periodBounds(i.frequency, i.year, i.number);

  const payload: Record<string, unknown> = {
    Name: `${i.companyName} · ${periodLabel(i.frequency, i.year, i.number)} · v${version}`,
    Founder_Company: { id: i.founderCompanyId },
    Frequency: i.frequency, Period_Year: i.year, Period_Number: i.number, Period_Start: start, Period_End: end,
    Report_Currency: i.currency, Version: version, Founder_Notes: i.founderNotes.trim() || null,
    Submitted_By: i.submitter.name, Submitted_By_Email: i.submitter.email,
    Review_Status: i.asDraft ? STATUS.draft : STATUS.submitted,
    Submitted_On: i.asDraft ? null : zohoNow(),
    Agreed_Metrics: i.agreed && i.agreed.length ? i.agreed.join(',') : null,
    Financial_Statements: stringifyStatements(i.statements),
  };
  for (const def of METRICS) payload[def.field] = i.metrics[def.key];
  // A draft keeps the documents already on it; a new version starts with only what was attached now.
  const docs = await documentsValue(draft?.documents ?? [], i.files, true);
  if (docs) payload[DOCS_FIELD] = docs;

  let id: string;
  if (draft) { await portalUpdate(FINANCE_MODULE, draft.id, payload); id = draft.id; }
  else {
    // A brand-new record carries no empty values.
    for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
    id = await portalCreate(FINANCE_MODULE, payload);
  }
  if (!i.asDraft) {
    // Tell the investor team; the report itself is already on the company's Finance Update tab.
    void notify({
      type: 'company_update', title: 'Finance report submitted',
      message: `${i.companyName} submitted the ${periodLabel(i.frequency, i.year, i.number)} finance report${version > 1 ? ` (version ${version})` : ''}`,
      actor: i.submitter.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio',
    });
  }
  return id;
}

export interface InvestorSubmitInput {
  founderCompanyId: string;
  frequency: Frequency;
  year: number;
  number: number;
  currency: string;
  metrics: Metrics;
  notes: string;
  author: { name: string; email: string };
  agreed: MetricKey[] | null;
  statements: FinancialStatements | null;
  files: File[];
}

/**
 * An investor records a finance update for a company — in the same module and
 * the same shape as a founder's, so it appears on the founder's Finance Updates
 * page too. It is always a submitted version (an investor has no drafts) and,
 * like a founder's correction, editing a period writes the next version rather
 * than changing an old one. The founder's Contact is set from the company
 * record: without it the founder's portal would never return the record.
 * Submitted_By / Submitted_By_Email are the investor's, so every version says
 * who entered it.
 */
export async function saveInvestorReport(i: InvestorSubmitInput): Promise<{ id: string; attachFailed: string[] }> {
  const [link, all] = await Promise.all([fetchFounderLink(i.founderCompanyId), allVersionsForInvestor(i.founderCompanyId)]);
  const versions = groupByPeriod(all).get(periodKey({ frequency: i.frequency, year: i.year, number: i.number })) ?? [];
  const version = nextVersion(versions);
  const { start, end } = periodBounds(i.frequency, i.year, i.number);
  const payload: Record<string, unknown> = {
    Name: `${link.companyName || 'Company'} · ${periodLabel(i.frequency, i.year, i.number)} · v${version}`,
    Founder_Company: { id: i.founderCompanyId }, Contact: { id: link.contactId },
    Frequency: i.frequency, Period_Year: i.year, Period_Number: i.number, Period_Start: start, Period_End: end,
    Report_Currency: i.currency, Version: version, Founder_Notes: i.notes.trim() || null,
    Submitted_By: i.author.name, Submitted_By_Email: i.author.email,
    Review_Status: STATUS.submitted, Submitted_On: zohoNow(),
    Agreed_Metrics: i.agreed && i.agreed.length ? i.agreed.join(',') : null,
    Financial_Statements: stringifyStatements(i.statements),
  };
  for (const def of METRICS) payload[def.field] = i.metrics[def.key];
  for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  const docs = await documentsValue([], i.files, false);
  if (docs) payload[DOCS_FIELD] = docs;
  const id = await zohoCreate(FINANCE_MODULE, payload);
  // Also attach each file to the record's Attachments related list, so it shows
  // as an attachment on the Finance Update in Zoho CRM. The Finance_Documents
  // copy stays: it is the one the founder's portal can read.
  const attachFailed: string[] = [];
  for (const f of i.files) {
    try { await zohoUploadAttachment(FINANCE_MODULE, id, f, f.name); } catch { attachFailed.push(f.name); }
  }
  if (link.founderEmail) {
    void notify({
      type: 'company_update', title: 'Finance update added by your investors',
      message: `${i.author.name} recorded the ${periodLabel(i.frequency, i.year, i.number)} finance update${version > 1 ? ` (version ${version})` : ''}`,
      actor: i.author.name, actorRole: 'investor', targetRole: 'founder', targetEmail: link.founderEmail, link: '/finance-updates',
    });
  }
  return { id, attachFailed };
}

/** A notification never decides whether the save succeeded. */
async function notify(n: Parameters<typeof addNotification>[0]): Promise<void> {
  try {
    await addNotification(n);
    window.dispatchEvent(new Event('notifications-updated'));
  } catch { /* the report is saved either way */ }
}

export const REVIEW_STATUSES = [STATUS.underReview, STATUS.approved, STATUS.needsChanges] as const;

const REVIEW_WORD: Record<string, string> = {
  [STATUS.underReview]: 'is under review', [STATUS.approved]: 'was accepted', [STATUS.needsChanges]: 'needs changes',
};

/**
 * An investor records their review of one version. Only the review fields are
 * written; the founder who submitted it is then notified (scoped to their email).
 */
export async function reviewReport(report: FinanceReport, status: string, notes: string, reviewerName: string): Promise<void> {
  await zohoUpdate(FINANCE_MODULE, report.id, {
    Review_Status: status, Reviewed_By: reviewerName, Reviewed_On: zohoNow(), Review_Notes: notes.trim() || null,
  });
  if (report.submittedByEmail && isFrequency(report.frequency)) {
    const period = periodLabel(report.frequency, report.year, report.number);
    void notify({
      type: 'company_update', title: 'Finance report reviewed',
      message: `Your ${period} finance report (version ${report.version}) ${REVIEW_WORD[status] ?? `is ${status}`}${notes.trim() ? `: "${notes.trim().slice(0, 140)}"` : ''}`,
      actor: reviewerName, actorRole: 'investor', targetRole: 'founder', targetEmail: report.submittedByEmail, link: '/finance-updates',
    });
  }
}

// ─── Agreed metrics (on the company's Founder_Companies record) ─────────────

const COMPANY_MODULE = 'Founder_Companies';
const AGREED_FIELD = 'Agreed_Finance_Metrics';

/**
 * Which metrics this company has agreed to report (null = no agreement recorded:
 * the standard set). Read with whichever token the user has — a founder needs
 * Read on this field in the portal's Field Permissions; if the founder can't
 * read it, it comes back empty and the form falls back to the standard set.
 */
export async function fetchAgreedMetrics(founderCompanyId: string): Promise<MetricKey[] | null> {
  const founder = loadRole() === 'founder';
  const r = founder ? await portalGetById(COMPANY_MODULE, founderCompanyId, AGREED_FIELD) : await zohoGetById(COMPANY_MODULE, founderCompanyId, AGREED_FIELD);
  return parseAgreed(r?.[AGREED_FIELD]);
}

/** Investors only: record the agreed metrics (null or [] = back to the standard set). */
export async function saveAgreedMetrics(founderCompanyId: string, keys: MetricKey[] | null): Promise<void> {
  await zohoUpdate(COMPANY_MODULE, founderCompanyId, { [AGREED_FIELD]: keys && keys.length ? keys.map(k => AGREED_VALUE[k]) : [] });
}
