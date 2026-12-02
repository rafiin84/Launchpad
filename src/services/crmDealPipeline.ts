/**
 * Deal Flow Pipeline — one record per qualified opportunity, in a single CRM
 * module (`Deal_Flow_Pipeline`). Evaluation, due diligence, activities and stage
 * history are JSON in large-text fields on the record (see lib/dealPipeline.ts).
 *
 * The deal LINKS to its origin rather than copying it: `Application` (lookup to
 * Applications), `Company` (lookup to Portfolios, the Companies page) and, once
 * invested, `Investment_Record` (lookup to Investments). The detail page reads
 * those records live.
 *
 * Investor-side only, read and written with the investor's own token. Who may
 * edit is Zoho's call (profile permissions); the page only reads the module's
 * `creatable` / `editable` flags to hide controls the user can't use.
 */
import {
  zohoList, zohoCreate, zohoUpdate, zohoGetById, zohoGetSettings, zohoUploadFile, fetchModuleAccess,
  fetchFieldPicklists, downloadFieldFile, ZohoApiError, type ZohoRecord,
} from './zohoApi';
import {
  DEAL_SOURCES, FALLBACK_STAGES, LOST_STAGE, PASS_REASONS, PRIORITIES, buildActivity, isClosedStage,
  parseActivities, parseDueDiligence, parseEvaluation, parseStageHistory, stageChange, stringifyGuarded,
  type Actor, type DDItem, type DealActivity, type Evaluation, type StageChange,
} from '../lib/dealPipeline';
import { CURRENCIES, INSTRUMENTS, ROUNDS } from './crmInvestments';

export const DEAL_MODULE = 'Deal_Flow_Pipeline';

export interface DealDocument { attachmentId: string; fileId: string; fileName: string }

export interface PipelineDeal {
  id: string;
  name: string;
  stage: string;
  priority: string;
  expectedAmount: number | null;
  currency: string;
  probability: number | null;
  expectedCloseDate: string;
  nextAction: string;
  nextActionDate: string;
  source: string;
  applicationId: string;
  applicationName: string;
  companyId: string;
  companyName: string;
  investmentId: string;
  investmentName: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  stageChangedOn: string;
  passReason: string;
  closedOn: string;
  thesis: string;
  instrument: string;
  round: string;
  preMoney: number | null;
  targetOwnership: number | null;
  leadInvestor: string;
  coInvestors: string;
  termSheetDate: string;
  /** Detail-only (empty on the list, which doesn't fetch the large fields). */
  stageHistory: StageChange[];
  evaluation: Evaluation;
  dueDiligence: DDItem[];
  activities: DealActivity[];
  documents: DealDocument[];
  createdTime: string;
  modifiedTime: string;
}

const LIST_FIELDS = [
  'Name', 'Stage', 'Priority', 'Expected_Amount', 'Deal_Currency', 'Probability', 'Expected_Close_Date',
  'Next_Action', 'Next_Action_Date', 'Deal_Source', 'Application', 'Company', 'Investment_Record', 'Owner',
  'Stage_Changed_On', 'Pass_Reason', 'Closed_On', 'Instrument', 'Round', 'Pre_Money_Valuation',
  'Target_Ownership', 'Lead_Investor', 'Co_Investors', 'Term_Sheet_Date', 'Created_Time', 'Modified_Time',
];
const DETAIL_FIELDS = [
  ...LIST_FIELDS, 'Stage_History', 'Evaluation', 'Due_Diligence', 'Deal_Activities', 'Deal_Documents', 'Investment_Thesis',
].join(',');

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const lookup = (v: unknown, key: 'id' | 'name' | 'email'): string =>
  (v && typeof v === 'object' ? str((v as Record<string, unknown>)[key]) : '');
/** Zoho rejects milliseconds and a bare 'Z' on datetime fields. */
const zohoDateTime = (d: Date): string => d.toISOString().replace(/\.\d{3}Z$/, '+00:00');

function parseDocuments(v: unknown): DealDocument[] {
  const arr = Array.isArray(v) ? v : [];
  return (arr as Record<string, unknown>[])
    .map(f => ({
      attachmentId: str(f['id'] ?? f['attachment_Id']),
      fileId: str(f['File_Id__s'] ?? f['file_Id']),
      fileName: str(f['File_Name__s'] ?? f['file_Name']),
    }))
    .filter(d => d.attachmentId);
}

function fromRecord(r: ZohoRecord): PipelineDeal {
  return {
    id: r.id,
    name: str(r['Name']),
    stage: str(r['Stage']),
    priority: str(r['Priority']),
    expectedAmount: num(r['Expected_Amount']),
    currency: str(r['Deal_Currency']),
    probability: num(r['Probability']),
    expectedCloseDate: str(r['Expected_Close_Date']),
    nextAction: str(r['Next_Action']),
    nextActionDate: str(r['Next_Action_Date']),
    source: str(r['Deal_Source']),
    applicationId: lookup(r['Application'], 'id'),
    applicationName: lookup(r['Application'], 'name'),
    companyId: lookup(r['Company'], 'id'),
    companyName: lookup(r['Company'], 'name'),
    investmentId: lookup(r['Investment_Record'], 'id'),
    investmentName: lookup(r['Investment_Record'], 'name'),
    ownerId: lookup(r['Owner'], 'id'),
    ownerName: lookup(r['Owner'], 'name'),
    ownerEmail: lookup(r['Owner'], 'email'),
    stageChangedOn: str(r['Stage_Changed_On']),
    passReason: str(r['Pass_Reason']),
    closedOn: str(r['Closed_On']),
    thesis: str(r['Investment_Thesis']),
    instrument: str(r['Instrument']),
    round: str(r['Round']),
    preMoney: num(r['Pre_Money_Valuation']),
    targetOwnership: num(r['Target_Ownership']),
    leadInvestor: str(r['Lead_Investor']),
    coInvestors: str(r['Co_Investors']),
    termSheetDate: str(r['Term_Sheet_Date']),
    stageHistory: parseStageHistory(str(r['Stage_History'])),
    evaluation: parseEvaluation(str(r['Evaluation'])),
    dueDiligence: parseDueDiligence(str(r['Due_Diligence'])),
    activities: parseActivities(str(r['Deal_Activities'])),
    documents: parseDocuments(r['Deal_Documents']),
    createdTime: str(r['Created_Time']),
    modifiedTime: str(r['Modified_Time']),
  };
}

/** The company a deal is about, for display: the linked Companies record, else the application's name. */
export const dealCompanyName = (d: PipelineDeal): string => d.companyName || d.applicationName || d.name;

export async function fetchPipelineDeals(): Promise<PipelineDeal[]> {
  const records = await zohoList(DEAL_MODULE, {
    per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: LIST_FIELDS.join(','),
  });
  return records.map(fromRecord);
}

export async function fetchPipelineDeal(id: string): Promise<PipelineDeal | null> {
  const r = await zohoGetById(DEAL_MODULE, id, DETAIL_FIELDS);
  return r ? fromRecord(r) : null;
}

async function fetchOne(id: string): Promise<PipelineDeal> {
  const d = await fetchPipelineDeal(id);
  if (!d) throw new Error('This deal no longer exists.');
  return d;
}

/**
 * Deals opened from one application. A plain list + client-side filter: Zoho's
 * search API does not support `equals` on a lookup field.
 */
export async function fetchDealsForApplication(applicationId: string): Promise<PipelineDeal[]> {
  return (await fetchPipelineDeals()).filter(d => d.applicationId === applicationId);
}

// ─── Options and access ──────────────────────────────────────────────────────

export interface DealOptions {
  stages: string[];
  priorities: string[];
  currencies: string[];
  sources: string[];
  instruments: string[];
  rounds: string[];
  passReasons: string[];
}

/** Picklists come from CRM (stages are configurable there); the code lists are a fallback only. */
export async function fetchDealOptions(): Promise<DealOptions> {
  const p = await fetchFieldPicklists(DEAL_MODULE).catch(() => null);
  const pick = (field: string, fallback: readonly string[]) => {
    const values = p?.[field]?.map(o => o.actual);
    return values && values.length ? values : [...fallback];
  };
  return {
    stages: pick('Stage', FALLBACK_STAGES),
    priorities: pick('Priority', PRIORITIES),
    currencies: pick('Deal_Currency', CURRENCIES),
    sources: pick('Deal_Source', DEAL_SOURCES),
    instruments: pick('Instrument', INSTRUMENTS),
    rounds: pick('Round', ROUNDS),
    passReasons: pick('Pass_Reason', PASS_REASONS),
  };
}

export const fetchDealAccess = (): Promise<{ canCreate: boolean | null; canEdit: boolean | null }> => fetchModuleAccess(DEAL_MODULE);

export function isDealPermissionError(err: unknown): boolean {
  if (!(err instanceof ZohoApiError)) return false;
  return /NO_PERMISSION|NOT_ALLOWED|INSUFFICIENT|PERMISSION/i.test(err.code) || err.status === 403;
}

// ─── Writes ──────────────────────────────────────────────────────────────────

/** What the deal form edits. Blank strings mean "not recorded". */
export interface DealInput {
  name: string;
  stage: string;
  priority: string;
  ownerId: string;
  expectedAmount: string;
  currency: string;
  probability: string;
  expectedCloseDate: string;
  nextAction: string;
  nextActionDate: string;
  source: string;
  applicationId: string;
  companyId: string;
  thesis: string;
  instrument: string;
  round: string;
  preMoney: string;
  targetOwnership: string;
  leadInvestor: string;
  coInvestors: string;
  termSheetDate: string;
}

export function emptyDealInput(stage: string): DealInput {
  return {
    name: '', stage, priority: 'Medium', ownerId: '', expectedAmount: '', currency: 'USD', probability: '',
    expectedCloseDate: '', nextAction: '', nextActionDate: '', source: 'Application', applicationId: '', companyId: '',
    thesis: '', instrument: '', round: '', preMoney: '', targetOwnership: '', leadInvestor: '', coInvestors: '', termSheetDate: '',
  };
}

export function inputFromDeal(d: PipelineDeal): DealInput {
  const n = (v: number | null) => (v === null ? '' : String(v));
  return {
    name: d.name, stage: d.stage, priority: d.priority, ownerId: d.ownerId, expectedAmount: n(d.expectedAmount),
    currency: d.currency, probability: n(d.probability), expectedCloseDate: d.expectedCloseDate, nextAction: d.nextAction,
    nextActionDate: d.nextActionDate, source: d.source, applicationId: d.applicationId, companyId: d.companyId,
    thesis: d.thesis, instrument: d.instrument, round: d.round, preMoney: n(d.preMoney), targetOwnership: n(d.targetOwnership),
    leadInvestor: d.leadInvestor, coInvestors: d.coInvestors, termSheetDate: d.termSheetDate,
  };
}

const CLEARABLE = [
  'Expected_Amount', 'Probability', 'Expected_Close_Date', 'Next_Action', 'Next_Action_Date', 'Deal_Source',
  'Application', 'Company', 'Investment_Thesis', 'Instrument', 'Round', 'Pre_Money_Valuation', 'Target_Ownership',
  'Lead_Investor', 'Co_Investors', 'Term_Sheet_Date',
];

function toPayload(input: DealInput): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const text = (key: string, v: string) => { if (v.trim() !== '') p[key] = v.trim(); };
  const number = (key: string, v: string, integer = false) => {
    if (v.trim() === '') return;
    const n = Number(v);
    if (Number.isFinite(n)) p[key] = integer ? Math.round(n) : n;
  };
  p['Name'] = input.name.trim();
  text('Priority', input.priority);
  text('Deal_Currency', input.currency);
  number('Expected_Amount', input.expectedAmount);
  number('Probability', input.probability, true);
  text('Expected_Close_Date', input.expectedCloseDate);
  text('Next_Action', input.nextAction);
  text('Next_Action_Date', input.nextActionDate);
  text('Deal_Source', input.source);
  if (input.applicationId) p['Application'] = { id: input.applicationId };
  if (input.companyId) p['Company'] = { id: input.companyId };
  if (input.ownerId) p['Owner'] = { id: input.ownerId };
  text('Investment_Thesis', input.thesis);
  text('Instrument', input.instrument);
  text('Round', input.round);
  number('Pre_Money_Valuation', input.preMoney);
  number('Target_Ownership', input.targetOwnership);
  text('Lead_Investor', input.leadInvestor);
  text('Co_Investors', input.coInvestors);
  text('Term_Sheet_Date', input.termSheetDate);
  return p;
}

export class DuplicateDealError extends Error {
  dealId: string;
  constructor(dealId: string) { super('DUPLICATE_DEAL'); this.name = 'DuplicateDealError'; this.dealId = dealId; }
}

/**
 * Open a deal. Its first stage-history entry is written in the same create call.
 * One deal per application: refuses (DuplicateDealError) when the application
 * already has one, rather than splitting its history across two records.
 */
export async function createDeal(input: DealInput, actor: Actor, now = new Date()): Promise<string> {
  if (input.applicationId) {
    const existing = await fetchDealsForApplication(input.applicationId);
    if (existing.length > 0) throw new DuplicateDealError(existing[0].id);
  }
  const payload = toPayload(input);
  payload['Stage'] = input.stage;
  payload['Stage_Changed_On'] = zohoDateTime(now);
  payload['Stage_History'] = stringifyGuarded([stageChange(null, input.stage, actor, '', '', now)]);
  if (isClosedStage(input.stage)) payload['Closed_On'] = now.toISOString().slice(0, 10);
  return zohoCreate(DEAL_MODULE, payload);
}

/** Edit the deal's details. The stage only changes through moveDealStage, so its history stays complete. */
export async function updateDeal(id: string, input: DealInput): Promise<PipelineDeal> {
  const payload = toPayload(input);
  for (const key of CLEARABLE) if (!(key in payload)) payload[key] = null;
  await zohoUpdate(DEAL_MODULE, id, payload);
  return fetchOne(id);
}

export interface StageMove { note: string; passReason: string; closedOn: string }

/**
 * Move a deal to another stage and append the change to Stage_History — a
 * read-modify-write (Zoho replaces a field's whole value), written together with
 * Stage, Stage_Changed_On, Pass_Reason and Closed_On so they never disagree.
 */
export async function moveDealStage(id: string, to: string, actor: Actor, move: StageMove, now = new Date()): Promise<PipelineDeal> {
  const current = await zohoGetById(DEAL_MODULE, id, 'Stage,Stage_History');
  const from = str(current?.['Stage']) || null;
  if (from === to) return fetchOne(id);
  const history = [...parseStageHistory(str(current?.['Stage_History'])), stageChange(from, to, actor, move.note, to === LOST_STAGE ? move.passReason : '', now)];
  await zohoUpdate(DEAL_MODULE, id, {
    Stage: to,
    Stage_History: stringifyGuarded(history),
    Stage_Changed_On: zohoDateTime(now),
    Pass_Reason: to === LOST_STAGE ? move.passReason || null : null,
    Closed_On: isClosedStage(to) ? move.closedOn || now.toISOString().slice(0, 10) : null,
  });
  return fetchOne(id);
}

export async function saveEvaluation(id: string, evaluation: Evaluation, actor: Actor, now = new Date()): Promise<PipelineDeal> {
  const value: Evaluation = { ...evaluation, updatedBy: actor.name, updatedByEmail: actor.email, updatedAt: now.toISOString() };
  await zohoUpdate(DEAL_MODULE, id, { Evaluation: stringifyGuarded(value) });
  return fetchOne(id);
}

/** The checklist is saved whole — the person editing it sees and saves every item. */
export async function saveDueDiligence(id: string, items: DDItem[]): Promise<PipelineDeal> {
  await zohoUpdate(DEAL_MODULE, id, { Due_Diligence: stringifyGuarded(items) });
  return fetchOne(id);
}

/** Read-modify-write on Deal_Activities, so an entry logged elsewhere meanwhile is kept. */
export async function addDealActivity(
  id: string, input: { type: string; title: string; date: string; details: string }, actor: Actor,
): Promise<PipelineDeal> {
  const current = await zohoGetById(DEAL_MODULE, id, 'Deal_Activities');
  const list = [...parseActivities(str(current?.['Deal_Activities'])), buildActivity(input, actor)];
  await zohoUpdate(DEAL_MODULE, id, { Deal_Activities: stringifyGuarded(list) });
  return fetchOne(id);
}

export async function linkInvestmentRecord(id: string, investmentId: string | null): Promise<PipelineDeal> {
  await zohoUpdate(DEAL_MODULE, id, { Investment_Record: investmentId ? { id: investmentId } : null });
  return fetchOne(id);
}

// ─── Documents ───────────────────────────────────────────────────────────────

export class SingleFileDealFieldError extends Error {
  constructor() { super('SINGLE_FILE_FIELD'); this.name = 'SingleFileDealFieldError'; }
}

async function documentsLimit(): Promise<number | null> {
  const res = await zohoGetSettings<{ fields?: Array<{ api_name?: string; length?: number }> }>(
    `/crm/v2/settings/fields?module=${DEAL_MODULE}`);
  const f = res?.fields?.find(x => x.api_name === 'Deal_Documents');
  return typeof f?.length === 'number' ? f.length : null;
}

/**
 * Attach a file to Deal_Documents, keeping the files already there (the write
 * replaces the field, so existing `file_id`s are re-submitted). When CRM limits
 * the field to one file and one is attached, refuse BEFORE writing rather than
 * silently replace it.
 */
export async function uploadDealDocument(id: string, file: File): Promise<PipelineDeal> {
  const current = await zohoGetById(DEAL_MODULE, id, 'Deal_Documents');
  const existing = parseDocuments(current?.['Deal_Documents']);
  if (existing.length > 0) {
    const limit = await documentsLimit();
    if (limit !== null && existing.length >= limit) throw new SingleFileDealFieldError();
  }
  const fileId = await zohoUploadFile(file, file.name);
  const keep = existing.map(d => ({ file_id: d.fileId })).filter(d => d.file_id);
  await zohoUpdate(DEAL_MODULE, id, { Deal_Documents: [...keep, { file_id: fileId }] });
  return fetchOne(id);
}

/** Fetches one document fresh and returns its blob. */
export async function downloadDealDocument(id: string, attachmentId: string): Promise<Blob> {
  const current = await zohoGetById(DEAL_MODULE, id, 'Deal_Documents');
  if (!parseDocuments(current?.['Deal_Documents']).some(d => d.attachmentId === attachmentId)) {
    throw new Error('This file is no longer attached to the deal.');
  }
  return downloadFieldFile(DEAL_MODULE, id, attachmentId, false);
}
