import { Flag, Globe2, HandCoins, Handshake, Rocket, ShieldCheck, TrendingUp, UserPlus, Users, type LucideIcon } from 'lucide-react';
import type { TranslationKeys } from '../../i18n';
import { daysUntil, isOverdue, type Milestone } from '../../lib/milestones';
import { formatDate } from '../../lib/portfolioFormat';

export type MsText = TranslationKeys['milestonesHub'];
export type Tone = 'emerald' | 'rose' | 'gray' | 'indigo' | 'amber' | 'sky';

/** Each category's icon and pastel colours. */
export const CATEGORY_META: Record<string, { icon: LucideIcon; tile: string; bar: string; chip: string }> = {
  'Product Release': { icon: Rocket, tile: 'bg-indigo-100 text-indigo-600', bar: 'bg-indigo-400', chip: 'text-indigo-700 bg-indigo-50' },
  'Customer Target': { icon: Users, tile: 'bg-sky-100 text-sky-600', bar: 'bg-sky-400', chip: 'text-sky-700 bg-sky-50' },
  Revenue: { icon: TrendingUp, tile: 'bg-emerald-100 text-emerald-600', bar: 'bg-emerald-400', chip: 'text-emerald-700 bg-emerald-50' },
  Hiring: { icon: UserPlus, tile: 'bg-violet-100 text-violet-600', bar: 'bg-violet-400', chip: 'text-violet-700 bg-violet-50' },
  Expansion: { icon: Globe2, tile: 'bg-teal-100 text-teal-600', bar: 'bg-teal-400', chip: 'text-teal-700 bg-teal-50' },
  Regulatory: { icon: ShieldCheck, tile: 'bg-amber-100 text-amber-700', bar: 'bg-amber-400', chip: 'text-amber-700 bg-amber-50' },
  Fundraising: { icon: HandCoins, tile: 'bg-rose-100 text-rose-600', bar: 'bg-rose-400', chip: 'text-rose-700 bg-rose-50' },
  Partnership: { icon: Handshake, tile: 'bg-orange-100 text-orange-600', bar: 'bg-orange-400', chip: 'text-orange-700 bg-orange-50' },
  Other: { icon: Flag, tile: 'bg-gray-100 text-gray-600', bar: 'bg-gray-400', chip: 'text-gray-700 bg-gray-100' },
};
export const categoryMeta = (c: string) => CATEGORY_META[c] ?? CATEGORY_META.Other;

export const STATUS_TONE: Record<string, Tone> = { 'Not Started': 'gray', 'On Track': 'indigo', 'At Risk': 'amber', Delayed: 'rose', Completed: 'emerald', Cancelled: 'gray' };
export const REVIEW_TONE: Record<string, Tone> = { 'Not Reviewed': 'gray', Acknowledged: 'sky', 'Follow-up Requested': 'amber', Verified: 'emerald' };

const pick = (m: Record<string, string>, k: string) => m[k] ?? k;
export const catLabel = (t: MsText, k: string) => pick(t.categories as Record<string, string>, k);
export const statusLabel = (t: MsText, k: string) => pick(t.statuses as Record<string, string>, k);
export const reviewLabel = (t: MsText, k: string) => pick(t.reviews as Record<string, string>, k);
export const priorityLabel = (t: MsText, k: string) => pick(t.priorities as Record<string, string>, k);

/** "Due in 12 days" / "Overdue by 3 days" / "Completed 4 Dec 2026". */
export function dueText(m: Milestone, t: MsText, today: string, locale: string): { text: string; tone: 'gray' | 'amber' | 'rose' | 'emerald' } {
  if (m.status === 'Completed') return { text: t.completedOn.replace('{date}', formatDate(m.completedDate || m.targetDate, locale)), tone: 'emerald' };
  if (!m.targetDate || m.status === 'Cancelled') return { text: m.targetDate ? formatDate(m.targetDate, locale) : t.noDate, tone: 'gray' };
  const d = daysUntil(m.targetDate, today) ?? 0;
  if (isOverdue(m, today)) return { text: t.overdue.replace('{n}', String(-d)), tone: 'rose' };
  if (d === 0) return { text: t.dueToday, tone: 'amber' };
  return { text: t.dueIn.replace('{n}', String(d)), tone: d <= 14 ? 'amber' : 'gray' };
}

export const fmtValue = (v: number | null, unit: string, locale: string) => (v === null ? '—' : `${v.toLocaleString(locale, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`);
