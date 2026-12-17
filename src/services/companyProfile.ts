/**
 * companyProfile.ts
 *
 * Client-side service for founder company profiles.
 * All CRM calls go directly to Zoho via zohoApi.ts — no /api/* server proxy.
 * localStorage is used as local cache and offline fallback.
 */

import {
  zohoUpsert, zohoSearch, zohoList, zohoCreate, zohoUpdate, zohoGetRecordPhoto, portalGetRecordPhoto,
  zohoUploadRecordPhoto, portalUploadRecordPhoto,
  portalList, portalSearch, portalUpsert, portalUpdate,
} from './zohoApi';
import { loadRole } from './oauth';

export interface CompanyData {
  name: string;
  tagline: string;
  description: string;
  website: string;
  industry: string;
  stage: string;
  foundedYear: string;
  location: string;
  founderNames: string;
  teamSize: string;
  openRoles: string;
  productDescription: string;
  mrr: string;
  arr: string;
  activeCustomers: string;
  momGrowth: string;
  churnRate: string;
  nps: string;
  keyMetric: string;
  keyMetricLabel: string;
  totalRaised: string;
  lastRoundSize: string;
  lastRoundStage: string;
  lastRoundDate: string;
  preMoneyValuation: string;
  monthlyBurn: string;
  runway: string;
  revenueModel: string;
  tam: string;
  sam: string;
  som: string;
  targetMarket: string;
  keyCompetitors: string;
  differentiator: string;
  currentAsk: string;
  useOfFunds: string;
  keyRisks: string;
  nextMilestones: string;
  problemStatement: string;
  solution: string;
  teamInformation: string;
}

export const EMPTY: CompanyData = {
  name: '', tagline: '', description: '', website: '', industry: '', stage: '', foundedYear: '', location: '',
  founderNames: '', teamSize: '', openRoles: '',
  productDescription: '', mrr: '', arr: '', activeCustomers: '', momGrowth: '', churnRate: '', nps: '', keyMetric: '', keyMetricLabel: '',
  totalRaised: '', lastRoundSize: '', lastRoundStage: '', lastRoundDate: '', preMoneyValuation: '', monthlyBurn: '', runway: '', revenueModel: '',
  tam: '', sam: '', som: '', targetMarket: '', keyCompetitors: '', differentiator: '',
  currentAsk: '', useOfFunds: '', keyRisks: '', nextMilestones: '',
  problemStatement: '', solution: '', teamInformation: '',
};

// ─── CRM field mapping ───────────────────────────────────────────────────────

// Module: Founder_Companies (API name). "Name" is the system name field (Company Name label).
const MODULE = 'Founder_Companies';

// CRM field name → client key
const CRM_TO_CLIENT: Record<string, keyof CompanyData> = {
  Name:                'name',
  Tagline:             'tagline',
  Description:         'description',
  Website:             'website',
  Industry:            'industry',
  Stage:               'stage',
  Founded_Year:        'foundedYear',
  Location:            'location',
  Founder_Names:       'founderNames',
  Team_Size:           'teamSize',
  Open_Roles:          'openRoles',
  Product_Description: 'productDescription',
  MRR:                 'mrr',
  ARR:                 'arr',
  Active_Customers:    'activeCustomers',
  MoM_Growth:          'momGrowth',
  Churn_Rate:          'churnRate',
  NPS:                 'nps',
  Key_Metric:          'keyMetric',
  Key_Metric_Label:    'keyMetricLabel',
  Total_Raised:        'totalRaised',
  Last_Round_Size:     'lastRoundSize',
  Last_Round_Stage:    'lastRoundStage',
  Last_Round_Date:     'lastRoundDate',
  Pre_Money_Valuation: 'preMoneyValuation',
  Monthly_Burn:        'monthlyBurn',
  Runway:              'runway',
  Revenue_Model:       'revenueModel',
  TAM:                 'tam',
  SAM:                 'sam',
  SOM:                 'som',
  Target_Market:       'targetMarket',
  Key_Competitors:     'keyCompetitors',
  Differentiator:      'differentiator',
  Current_Ask:         'currentAsk',
  Use_of_Funds:        'useOfFunds',
  Key_Risks:           'keyRisks',
  Next_Milestones:     'nextMilestones',
  Problem_Statement:   'problemStatement',
  Solution:            'solution',
  Team_Information:    'teamInformation',
};

// All CRM field names for list queries
const ALL_CRM_FIELDS = ['Email', ...Object.keys(CRM_TO_CLIENT)].join(',');

// client key → CRM field name (reverse map)
const CLIENT_TO_CRM: Record<string, string> = {};
for (const [crmKey, clientKey] of Object.entries(CRM_TO_CLIENT)) {
  CLIENT_TO_CRM[clientKey] = crmKey;
}

function crmRecordToData(record: Record<string, unknown>): CompanyData {
  const data: CompanyData = { ...EMPTY };
  for (const [crmKey, clientKey] of Object.entries(CRM_TO_CLIENT)) {
    const val = record[crmKey];
    if (val != null) {
      data[clientKey] = String(val);
    }
  }
  return data;
}

function dataToCrmPayload(data: CompanyData): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [clientKey, crmKey] of Object.entries(CLIENT_TO_CRM)) {
    const val = data[clientKey as keyof CompanyData];
    if (val !== undefined) {
      payload[crmKey] = val;
    }
  }
  return payload;
}

// ─── localStorage helpers ─────────────────────────────────────────────────────

const STORAGE_PREFIX = 'lp_founder_company_';
const ID_PREFIX = 'lp_fc_crm_id_'; // fc = Founder_Companies (changed from lp_founder_crm_id_ to avoid stale Founders module IDs)

function storageKey(email: string): string {
  return `${STORAGE_PREFIX}${email.toLowerCase()}`;
}

function loadLocal(email: string): CompanyData {
  if (!email) return EMPTY;
  try {
    const s = localStorage.getItem(storageKey(email));
    if (s) return { ...EMPTY, ...JSON.parse(s) };
  } catch { /* ignore */ }
  return EMPTY;
}

function saveLocal(email: string, d: CompanyData) {
  if (!email) return;
  localStorage.setItem(storageKey(email), JSON.stringify(d));
}

function saveCrmId(email: string, id: string) {
  if (!email || !id) return;
  localStorage.setItem(`${ID_PREFIX}${email.toLowerCase()}`, id);
}

function loadCrmId(email: string): string | null {
  if (!email) return null;
  return localStorage.getItem(`${ID_PREFIX}${email.toLowerCase()}`);
}

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface CompanyProfileResult {
  data: CompanyData;
  logo: string | null;
}

export interface SaveResult {
  success: boolean;
  crmSynced: boolean;
}

function isFounder(): boolean {
  return loadRole() === 'founder';
}

// ─── Company logo (Zoho Record Image) ────────────────────────────────────────
// The logo is stored via Zoho's Record Image API, not a custom field — this
// is what makes it show as the record's own thumbnail (top-left, next to the
// company name) inside Zoho CRM itself. A custom File Upload field's value
// never populates that thumbnail, so Record Image is the only mechanism that
// satisfies both "read back in this app" and "shown correctly in Zoho CRM".
async function resolveCompanyLogo(recordId: string): Promise<string | null> {
  try {
    return isFounder()
      ? await portalGetRecordPhoto(MODULE, recordId)
      : await zohoGetRecordPhoto(MODULE, recordId);
  } catch {
    return null;
  }
}

// The Record Image endpoint 415s unless the upload is a format it actually
// accepts (JPEG/PNG-ish) — a phone photo can be HEIC/WEBP/etc. and still
// correctly report an image/* type, so checking the type string isn't
// enough. Every other working Record Image upload in this app (founder
// profile photo's crop step) sidesteps this by re-encoding through a canvas
// into a guaranteed real JPEG rather than trusting the original file's
// format — do the same here instead of just relabeling the original bytes.
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')); };
    img.src = url;
  });
}

async function normalizeImageBlob(file: File): Promise<Blob> {
  try {
    const img = await loadImage(file);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Uploads a new company logo as the record's Record Image. */
export async function uploadCompanyLogo(email: string, file: File): Promise<boolean> {
  try {
    let recordId = loadCrmId(email);
    if (!recordId) {
      const records = await (isFounder()
        ? portalList(MODULE, { per_page: '1', fields: 'Email' })
        : zohoSearch(MODULE, `(Email:equals:${email})`));
      if (!records.length) return false;
      recordId = records[0].id;
      saveCrmId(email, recordId);
    }

    // Always a real re-encoded JPEG now (see normalizeImageBlob) — name it
    // to match so the extension never disagrees with the actual content.
    const blob = await normalizeImageBlob(file);
    if (isFounder()) {
      await portalUploadRecordPhoto(MODULE, recordId, blob, 'logo.jpg');
    } else {
      await zohoUploadRecordPhoto(MODULE, recordId, blob, 'logo.jpg');
    }
    return true;
  } catch (err) {
    console.warn('[CompanyProfile] Logo upload failed:', err);
    return false;
  }
}

/**
 * Investor side, from the Add Company page: create the founder's Founder
 * Companies record (keyed by their email), or fill in an existing one. A value
 * the founder already entered is never overwritten — only empty fields are
 * filled — and the Contact lookup (what scopes the record to the founder's
 * portal) is set only when the record has none. Returns the record id.
 */
export async function seedFounderCompany(email: string, data: Partial<CompanyData>, contactId: string | null): Promise<string> {
  const filled: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    const crmKey = CLIENT_TO_CRM[key];
    if (crmKey && typeof value === 'string' && value.trim()) filled[crmKey] = value.trim();
  }
  const found = await zohoSearch(MODULE, `(Email:equals:${email})`, `${ALL_CRM_FIELDS},Contact`).catch(() => []);
  const existing = found[0];
  if (!existing) {
    const payload: Record<string, unknown> = { ...filled, Email: email };
    if (contactId) payload.Contact = { id: contactId };
    const id = await zohoCreate(MODULE, payload);
    saveCrmId(email, id);
    return id;
  }
  const patch: Record<string, unknown> = {};
  for (const [crmKey, value] of Object.entries(filled)) {
    const current = existing[crmKey];
    if (current === null || current === undefined || String(current).trim() === '') patch[crmKey] = value;
  }
  if (contactId && !existing['Contact']) patch.Contact = { id: contactId };
  if (Object.keys(patch).length) await zohoUpdate(MODULE, existing.id, patch);
  saveCrmId(email, existing.id);
  return existing.id;
}

/** Investor side: set a Founder Companies record's logo (Record Image) by record id. */
export async function uploadCompanyLogoForRecord(recordId: string, file: File): Promise<void> {
  const blob = await normalizeImageBlob(file);
  await zohoUploadRecordPhoto(MODULE, recordId, blob, 'logo.jpg');
}

async function searchFounders(email: string): Promise<import('./zohoApi').ZohoRecord[]> {
  if (isFounder()) {
    // Portal tokens only work on zcrmportals.in.
    // portalList returns the portal user's own records automatically — no email filter needed.
    try {
      const records = await portalList(MODULE, { per_page: '1', fields: ALL_CRM_FIELDS });
      if (records.length > 0) return records;
    } catch { /* try search next */ }
    // Fallback: portal search with explicit email criteria
    try {
      const records = await portalSearch(MODULE, `(Email:equals:${email})`);
      if (records.length > 0) return records;
    } catch { /* fall through */ }
    return [];
  }
  // Investors use standard CRM domain
  return zohoSearch(MODULE, `(Email:equals:${email})`);
}

async function upsertFounder(email: string, payload: Record<string, unknown>): Promise<void> {
  if (isFounder()) {
    // Prefer direct PUT to the known record ID — portal always allows updating own record.
    const recordId = loadCrmId(email);
    if (recordId) {
      await portalUpdate(MODULE, recordId, payload);
      return;
    }
    // No cached ID yet — try upsert (creates or updates by email).
    try {
      const result = await portalUpsert(MODULE, payload, ['Email']);
      saveCrmId(email, result.id);
      return;
    } catch (err) {
      console.warn('[CompanyProfile] portalUpsert failed:', err);
    }
    return;
  }
  await zohoUpsert(MODULE, payload, ['Email']);
}

// ─── Internal sync ─────────────────────────────────────────────────────────────

function syncToCrm(email: string, data: CompanyData): void {
  const payload = { ...dataToCrmPayload(data), Email: email };
  upsertFounder(email, payload).then(() => {
    console.log('[CompanyProfile] Auto-sync done');
  }).catch(err => {
    console.warn('[CompanyProfile] Auto-sync failed:', err);
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function fetchCompanyProfile(email: string): Promise<CompanyProfileResult> {
  let crmData: CompanyData | null = null;
  let logo: string | null = null;

  try {
    const records = await searchFounders(email);
    if (records.length > 0) {
      const record = records[0];
      crmData = crmRecordToData(record as Record<string, unknown>);
      saveLocal(email, crmData);
      saveCrmId(email, record.id); // cache record ID for direct updates

      logo = await resolveCompanyLogo(record.id);
    }
  } catch (err) {
    console.warn('[CompanyProfile] CRM fetch failed, using localStorage:', err);
  }

  if (crmData) return { data: crmData, logo };

  const local = loadLocal(email);
  // Do NOT auto-sync here — let the user explicitly save to avoid duplicate records
  // when the portal module was recently configured or the token just became valid.
  return { data: local, logo: null };
}

/**
 * The founder's company profile as CRM holds it, for someone ELSE to read (the
 * investor's Company page). Unlike fetchCompanyProfile it never falls back to —
 * or writes to — the browser's local copy: that copy belongs to whoever last used
 * this browser, and showing it to an investor would present stale or foreign data
 * as this company's. Null when the founder has no record; throws when CRM can't be read.
 */
export async function fetchCompanyProfileFromCrm(email: string): Promise<{ data: CompanyData; recordId: string; logo: string | null } | null> {
  const records = await searchFounders(email);
  if (records.length === 0) return null;
  const record = records[0];
  return {
    data: crmRecordToData(record as Record<string, unknown>),
    recordId: record.id,
    logo: await resolveCompanyLogo(record.id).catch(() => null),
  };
}

/**
 * Investor-side fallback when a company's founder email doesn't lead to a
 * founder profile (no Founder_Email on the Companies record, or the founder
 * signed up with a different address): look the profile up by company name.
 * Used only when the name matches exactly ONE profile — two companies with the
 * same name are ambiguous, and linking the wrong one would show another
 * company's finance reports.
 */
export async function fetchCompanyProfileByName(name: string): Promise<{ data: CompanyData; recordId: string; logo: string | null } | null> {
  const clean = name.trim();
  if (!clean || isFounder()) return null;
  const escaped = clean.replace(/([(),\\])/g, '\\$1');
  const records = await zohoSearch(MODULE, `(Name:equals:${escaped})`).catch(() => []);
  if (records.length !== 1) return null;
  const record = records[0];
  return {
    data: crmRecordToData(record as Record<string, unknown>),
    recordId: record.id,
    logo: await resolveCompanyLogo(record.id).catch(() => null),
  };
}

export async function saveCompanyProfile(email: string, data: CompanyData): Promise<SaveResult> {
  saveLocal(email, data);
  window.dispatchEvent(new Event('founder-company-updated'));

  try {
    const payload = { ...dataToCrmPayload(data), Email: email };
    await upsertFounder(email, payload);
    return { success: true, crmSynced: true };
  } catch (err) {
    console.warn('[CompanyProfile] CRM save error:', err);
    return { success: true, crmSynced: false };
  }
}

export async function fetchAllCompanyProfiles(): Promise<Array<{ email: string; data: CompanyData; logo: string | null }>> {
  try {
    const records = await zohoList(MODULE, {
      per_page: '200',
      sort_by: 'Modified_Time',
      sort_order: 'desc',
      fields: ALL_CRM_FIELDS,
    });

    const results = await Promise.all(records.map(async record => {
      const r = record as Record<string, unknown>;
      const email = String(r.Email || '');
      const data = crmRecordToData(r);
      const logo = await resolveCompanyLogo(record.id);
      return { email, data, logo };
    }));

    return results;
  } catch (err) {
    console.warn('[CompanyProfile] CRM fetch all failed:', err);
    return [];
  }
}

export async function fetchCompanyLogo(email: string): Promise<string | null> {
  try {
    const recordId = loadCrmId(email);
    if (recordId) {
      return resolveCompanyLogo(recordId);
    }
    // Fallback: search by email (investor path)
    const records = await zohoSearch(MODULE, `(Email:equals:${email})`);
    if (!records.length) return null;
    return resolveCompanyLogo(records[0].id);
  } catch {
    return null;
  }
}

