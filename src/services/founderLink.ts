/**
 * The link an investor needs to write a record on a founder's behalf.
 *
 * Every founder module (Finance Updates, Fundraising, Milestones, Investor
 * Relations …) is scoped in the Client Portal by the record's `Contact` lookup:
 * a founder only receives records tied to their own Contact. When a founder
 * creates a record through the portal, Zoho fills it in; when an investor
 * creates one with the CRM token, it must be set explicitly or the founder will
 * never see it. Both ids are read from the company's own Founder_Companies
 * record — never typed in — so an investor can't attach a record to the wrong
 * founder.
 */
import { zohoGetById } from './zohoApi';

export interface FounderLink {
  founderCompanyId: string;
  contactId: string;
  /** The founder's login email (used to target their notifications). */
  founderEmail: string;
  companyName: string;
}

/** The company's founder profile has no Contact, so a record could never reach the founder's portal. */
export class NoFounderContactError extends Error {
  constructor() { super('NO_FOUNDER_CONTACT'); this.name = 'NoFounderContactError'; }
}

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

export async function fetchFounderLink(founderCompanyId: string): Promise<FounderLink> {
  const r = await zohoGetById('Founder_Companies', founderCompanyId, 'Contact,Email,Name');
  const contact = r?.['Contact'];
  const contactId = contact && typeof contact === 'object' ? str((contact as Record<string, unknown>).id) : '';
  if (!contactId) throw new NoFounderContactError();
  return { founderCompanyId, contactId, founderEmail: str(r?.['Email']), companyName: str(r?.['Name']) };
}
