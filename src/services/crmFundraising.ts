/**
 * Fundraising & Funding — the one CRM module (`Fundraising_Funding`) behind the
 * founder's Fundraising & Funding page and the investor's Fundraising tab on a
 * company. One record per round; use of funds and funding conversations are
 * JSON in its own large text fields. Each round links to the company through
 * the `Founder_Company` lookup (→ Founder_Companies), like Finance Updates.
 *
 * Who writes what:
 *  - The founder (portal token) creates and edits their own rounds: terms,
 *    founder-reported amounts, use of funds, conversations. Founders never
 *    send the confirmation fields — those must also be Read-only for the
 *    Founder profile in the portal's Field Permissions.
 *  - An investor (own token) reads the rounds CRM lets them see, writes the
 *    confirmation fields (`confirmRound`), and can also add or edit a round and
 *    its conversations for the company (`createRoundForCompany`,
 *    `updateRoundForCompany`, `mutateConversations`) — same module, same
 *    fields, so the founder sees the change on their own page. An investor-
 *    created round carries the founder's `Contact` (read from the company
 *    record), which is what makes it appear in the founder's portal.
 */
import { portalCreate, portalGetById, portalList, portalUpdate, zohoCreate, zohoGetById, zohoList, zohoUpdate, type ZohoRecord } from './zohoApi';
import { addNotification } from './notifications';
import { loadRole } from './oauth';
import { fetchFounderLink } from './founderLink';
import {
  CONFIRMATION, parseConversations, parseUseOfFunds, stringifyList, toNumber,
  type Conversation, type FundraisingRound, type RoundInput,
} from '../lib/fundraising';

export const FUNDRAISING_MODULE = 'Fundraising_Funding';

const FIELDS = [
  'Name', 'Founder_Company', 'Funding_Stage', 'Instrument', 'Round_Status', 'Round_Currency', 'Target_Raise', 'Minimum_Raise',
  'Amount_Raised', 'Pre_Money_Valuation', 'Valuation_Cap', 'Discount_Rate', 'Opened_On', 'Target_Close_Date', 'Closed_On',
  'Lead_Investor', 'Use_of_Funds', 'Funding_Conversations', 'Supporting_Details', 'Founder_Email', 'Last_Updated_By',
  'Confirmation_Status', 'Confirmed_Amount', 'Confirmed_On', 'Confirmed_By', 'Confirmation_Note', 'Investment_Record',
  'Modified_Time', 'Created_Time',
].join(',');

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const lookup = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : null);

function fromRecord(r: ZohoRecord): FundraisingRound {
  const inv = lookup(r['Investment_Record']);
  return {
    id: r.id, name: str(r['Name']), founderCompanyId: str(lookup(r['Founder_Company'])?.id),
    stage: str(r['Funding_Stage']), instrument: str(r['Instrument']), status: str(r['Round_Status']) || 'Planning',
    currency: str(r['Round_Currency']), targetRaise: num(r['Target_Raise']), minimumRaise: num(r['Minimum_Raise']),
    amountRaised: num(r['Amount_Raised']), preMoney: num(r['Pre_Money_Valuation']), valuationCap: num(r['Valuation_Cap']),
    discountRate: num(r['Discount_Rate']), openedOn: str(r['Opened_On']), targetCloseDate: str(r['Target_Close_Date']),
    closedOn: str(r['Closed_On']), leadInvestor: str(r['Lead_Investor']), useOfFunds: parseUseOfFunds(r['Use_of_Funds']),
    conversations: parseConversations(r['Funding_Conversations']), supportingDetails: str(r['Supporting_Details']),
    founderEmail: str(r['Founder_Email']), lastUpdatedBy: str(r['Last_Updated_By']),
    confirmationStatus: str(r['Confirmation_Status']) || CONFIRMATION.unconfirmed, confirmedAmount: num(r['Confirmed_Amount']),
    confirmedOn: str(r['Confirmed_On']), confirmedBy: str(r['Confirmed_By']), confirmationNote: str(r['Confirmation_Note']),
    investmentId: str(inv?.id), investmentName: str(inv?.name), modifiedTime: str(r['Modified_Time']), createdTime: str(r['Created_Time']),
  };
}

/** A founder's own rounds — Zoho returns only the portal user's records. */
export async function fetchMyRounds(): Promise<FundraisingRound[]> {
  return (await portalList(FUNDRAISING_MODULE, { per_page: '200', fields: FIELDS })).map(fromRecord);
}

/**
 * An investor's view of one company's rounds. Plain list + client-side filter:
 * Zoho's search API can't filter on a lookup field (see Finance Updates). The
 * filter only narrows what the investor's own token already returned.
 */
export async function fetchRoundsForInvestor(founderCompanyId: string): Promise<FundraisingRound[]> {
  const records = await zohoList(FUNDRAISING_MODULE, { per_page: '200', sort_by: 'Modified_Time', sort_order: 'desc', fields: FIELDS });
  return records.map(fromRecord).filter(r => r.founderCompanyId === founderCompanyId);
}

export interface FounderContext { founderCompanyId: string; companyName: string; user: { name: string; email: string } }

/** The founder's part of the record. Confirmation fields are never included. */
function founderPayload(i: RoundInput, ctx: FounderContext): Record<string, unknown> {
  return {
    Name: i.name.trim(), Founder_Company: { id: ctx.founderCompanyId }, Funding_Stage: i.stage, Instrument: i.instrument,
    Round_Status: i.status, Round_Currency: i.currency, Target_Raise: toNumber(i.targetRaise), Minimum_Raise: toNumber(i.minimumRaise),
    Amount_Raised: toNumber(i.amountRaised), Pre_Money_Valuation: toNumber(i.preMoney), Valuation_Cap: toNumber(i.valuationCap),
    Discount_Rate: toNumber(i.discountRate), Opened_On: i.openedOn || null, Target_Close_Date: i.targetCloseDate || null,
    Closed_On: i.closedOn || null, Lead_Investor: i.leadInvestor.trim() || null,
    Use_of_Funds: stringifyList(i.useOfFunds.filter(x => x.category.trim())), Supporting_Details: i.supportingDetails.trim() || null,
    Founder_Email: ctx.user.email, Last_Updated_By: ctx.user.name,
  };
}

export async function createRound(i: RoundInput, ctx: FounderContext): Promise<string> {
  const payload = founderPayload(i, ctx);
  for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  const id = await portalCreate(FUNDRAISING_MODULE, payload);
  void notify({
    type: 'company_update', title: 'New fundraising round',
    message: `${ctx.companyName} added a ${i.stage} round: ${i.name.trim()} (${i.status})`,
    actor: ctx.user.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio',
  });
  return id;
}

export async function updateRound(previous: FundraisingRound, i: RoundInput, ctx: FounderContext): Promise<void> {
  await portalUpdate(FUNDRAISING_MODULE, previous.id, founderPayload(i, ctx));
  if (previous.status !== i.status && (i.status === 'Closed' || i.status === 'Term Sheet' || i.status === 'Closing')) {
    void notify({
      type: 'company_update', title: 'Fundraising round updated',
      message: `${ctx.companyName}: ${i.name.trim()} moved to ${i.status}`,
      actor: ctx.user.name, actorRole: 'founder', targetRole: 'investor', link: '/portfolio',
    });
  }
}

/** The investor team adds a round for a company. Founder_Email stays the founder's, so they are notified of it and of later reviews. */
export async function createRoundForCompany(i: RoundInput, founderCompanyId: string, user: { name: string; email: string }): Promise<string> {
  const link = await fetchFounderLink(founderCompanyId);
  const payload: Record<string, unknown> = {
    ...founderPayload(i, { founderCompanyId, companyName: link.companyName, user }),
    Founder_Email: link.founderEmail || null, Contact: { id: link.contactId },
  };
  for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  const id = await zohoCreate(FUNDRAISING_MODULE, payload);
  if (link.founderEmail) {
    void notify({
      type: 'company_update', title: 'Fundraising round added by your investors',
      message: `${user.name} added the ${i.stage} round "${i.name.trim()}" (${i.status})`,
      actor: user.name, actorRole: 'investor', targetRole: 'founder', targetEmail: link.founderEmail, link: '/fundraising',
    });
  }
  return id;
}

/** The investor team edits a round's terms and figures (never the founder's email or the confirmation fields). */
export async function updateRoundForCompany(previous: FundraisingRound, i: RoundInput, user: { name: string; email: string }): Promise<void> {
  const payload = founderPayload(i, { founderCompanyId: previous.founderCompanyId, companyName: '', user });
  payload.Founder_Email = previous.founderEmail || null;
  await zohoUpdate(FUNDRAISING_MODULE, previous.id, payload);
  if (previous.founderEmail) {
    void notify({
      type: 'company_update', title: 'Fundraising round updated by your investors',
      message: `${user.name} updated "${i.name.trim()}"${previous.status !== i.status ? ` (now ${i.status})` : ''}`,
      actor: user.name, actorRole: 'investor', targetRole: 'founder', targetEmail: previous.founderEmail, link: '/fundraising',
    });
  }
}

/**
 * Change the round's conversation list. A fresh read first, so a second tab's
 * edit since this page loaded isn't overwritten; then the whole list is written
 * (Zoho replaces a field's value on write).
 */
export async function mutateConversations(roundId: string, change: (list: Conversation[]) => Conversation[], userName: string): Promise<Conversation[]> {
  const founder = loadRole() === 'founder';
  const fresh = founder ? await portalGetById(FUNDRAISING_MODULE, roundId, 'Funding_Conversations') : await zohoGetById(FUNDRAISING_MODULE, roundId, 'Funding_Conversations');
  const next = change(parseConversations(fresh?.['Funding_Conversations']));
  const data = { Funding_Conversations: stringifyList(next), Last_Updated_By: userName };
  if (founder) await portalUpdate(FUNDRAISING_MODULE, roundId, data); else await zohoUpdate(FUNDRAISING_MODULE, roundId, data);
  return next;
}

export interface ConfirmInput { status: string; amount: number | null; date: string; note: string; investmentId: string }

/** Investors only: record whether the round's investment is confirmed. Writes only the confirmation fields. */
export async function confirmRound(round: FundraisingRound, c: ConfirmInput, reviewerName: string): Promise<void> {
  await zohoUpdate(FUNDRAISING_MODULE, round.id, {
    Confirmation_Status: c.status,
    Confirmed_Amount: c.status === CONFIRMATION.confirmed ? c.amount : null,
    Confirmed_On: c.status === CONFIRMATION.confirmed ? c.date || null : null,
    Confirmed_By: reviewerName, Confirmation_Note: c.note.trim() || null,
    Investment_Record: c.investmentId ? { id: c.investmentId } : null,
  });
  if (round.founderEmail) {
    const what = c.status === CONFIRMATION.confirmed ? 'was confirmed by the investor team'
      : c.status === CONFIRMATION.query ? 'has a question from the investor team' : 'was marked unconfirmed';
    void notify({
      type: 'company_update', title: 'Fundraising round reviewed',
      message: `Your round "${round.name}" ${what}${c.note.trim() ? `: "${c.note.trim().slice(0, 140)}"` : ''}`,
      actor: reviewerName, actorRole: 'investor', targetRole: 'founder', targetEmail: round.founderEmail, link: '/fundraising',
    });
  }
}

/** A notification never decides whether the save succeeded. */
async function notify(n: Parameters<typeof addNotification>[0]): Promise<void> {
  try { await addNotification(n); window.dispatchEvent(new Event('notifications-updated')); } catch { /* saved either way */ }
}
