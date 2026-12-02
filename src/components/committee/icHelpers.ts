import type { VoteOption } from '../../lib/investmentCommittee';

export const VOTE_STYLE: Record<VoteOption, { on: string; dot: string }> = {
  approve: { on: 'bg-emerald-600 text-white border-emerald-600', dot: 'bg-emerald-400' },
  conditional: { on: 'bg-teal-600 text-white border-teal-600', dot: 'bg-teal-400' },
  reject: { on: 'bg-rose-600 text-white border-rose-600', dot: 'bg-rose-400' },
  defer: { on: 'bg-amber-500 text-white border-amber-500', dot: 'bg-amber-300' },
  abstain: { on: 'bg-gray-600 text-white border-gray-600', dot: 'bg-gray-300' },
};

export function formatDateTime(iso: string, locale: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** `datetime-local` wants local "YYYY-MM-DDTHH:mm"; CRM stores an absolute time. */
export const toLocalInput = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
