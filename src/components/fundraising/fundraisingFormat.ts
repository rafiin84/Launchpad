import { useEffect, useMemo, useState } from 'react';
import type { TranslationKeys } from '../../i18n';
import { fetchFieldPicklists, type PicklistOption } from '../../services/zohoApi';
import { FUNDRAISING_MODULE } from '../../services/crmFundraising';
import { ROUND_STATUSES } from '../../lib/fundraising';
import { formatAmount } from '../../lib/investmentCalc';

export type FrText = TranslationKeys['fundraising'];
export type PillTone = 'emerald' | 'rose' | 'gray' | 'indigo' | 'amber' | 'sky';

export const STATUS_TONE: Record<string, PillTone> = {
  Planning: 'gray', 'Actively Raising': 'indigo', 'Term Sheet': 'sky', Closing: 'amber', Closed: 'emerald', 'On Hold': 'gray', Cancelled: 'rose',
};
export const CONFIRM_TONE: Record<string, PillTone> = { Unconfirmed: 'gray', Confirmed: 'emerald', 'Query Raised': 'amber' };
export const STAGE_DOT: Record<string, string> = {
  Intro: 'bg-gray-300', 'In Discussion': 'bg-sky-300', 'Due Diligence': 'bg-violet-300', 'Term Sheet': 'bg-amber-300', Committed: 'bg-emerald-400', Passed: 'bg-rose-300',
};

const lookup = (m: Record<string, string>, k: string) => m[k] ?? k;
export const statusLabel = (t: FrText, s: string) => lookup(t.statuses as Record<string, string>, s);
export const stageLabel = (t: FrText, s: string) => lookup(t.convStages as Record<string, string>, s);
export const confirmLabel = (t: FrText, s: string) => lookup(t.confirmations as Record<string, string>, s);
export const money = (n: number | null, currency: string, locale: string) => formatAmount(n, currency, locale);

const FALLBACK = {
  stages: ['Pre-Seed', 'Seed', 'Pre-Series A', 'Series A', 'Series B', 'Series C', 'Series D+', 'Bridge', 'Growth', 'Debt Round', 'Grant', 'Other'],
  instruments: ['Equity', 'CCPS', 'CCD', 'SAFE', 'Convertible Note', 'Venture Debt', 'Revenue-Based Financing', 'Grant', 'Other'],
  statuses: [...ROUND_STATUSES] as string[],
  currencies: ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'JPY', 'CAD', 'AUD'],
};

export interface FundraisingOptions { stages: PicklistOption[]; instruments: PicklistOption[]; statuses: PicklistOption[]; currencies: PicklistOption[] }

/** Picklist options from the CRM field metadata (so a value added in Zoho Setup appears without a deploy); a fixed list only if metadata can't be read. */
export function useFundraisingOptions(portal: boolean): FundraisingOptions {
  const [lists, setLists] = useState<Record<string, PicklistOption[]> | null>(null);
  useEffect(() => { void fetchFieldPicklists(FUNDRAISING_MODULE, portal).then(setLists).catch(() => setLists(null)); }, [portal]);
  return useMemo(() => {
    const pick = (field: string, fallback: string[]) => {
      const v = lists?.[field];
      return v && v.length ? v : fallback.map(a => ({ actual: a, display: a }));
    };
    return {
      stages: pick('Funding_Stage', FALLBACK.stages), instruments: pick('Instrument', FALLBACK.instruments),
      statuses: pick('Round_Status', FALLBACK.statuses), currencies: pick('Round_Currency', FALLBACK.currencies),
    };
  }, [lists]);
}

export const optionText = (opts: PicklistOption[], actual: string) => opts.find(o => o.actual === actual)?.display ?? actual;
