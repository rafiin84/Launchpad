import { CalendarDays, ClipboardList, FileQuestion, Mail, Megaphone, type LucideIcon } from 'lucide-react';
import type { TranslationKeys } from '../../i18n';
import type { ItemType } from '../../lib/investorRelations';

export type RelText = TranslationKeys['relations'];

/** Each item type's icon and pastel colours (chip, icon tile, unread dot). */
export const TYPE_META: Record<ItemType, { icon: LucideIcon; chip: string; tile: string; accent: string }> = {
  Update: { icon: Megaphone, chip: 'text-violet-700 bg-violet-50', tile: 'bg-violet-100 text-violet-600', accent: 'from-violet-50' },
  Message: { icon: Mail, chip: 'text-sky-700 bg-sky-50', tile: 'bg-sky-100 text-sky-600', accent: 'from-sky-50' },
  Meeting: { icon: CalendarDays, chip: 'text-emerald-700 bg-emerald-50', tile: 'bg-emerald-100 text-emerald-600', accent: 'from-emerald-50' },
  'Follow-up Request': { icon: ClipboardList, chip: 'text-amber-700 bg-amber-50', tile: 'bg-amber-100 text-amber-700', accent: 'from-amber-50' },
  'Information Request': { icon: FileQuestion, chip: 'text-rose-700 bg-rose-50', tile: 'bg-rose-100 text-rose-600', accent: 'from-rose-50' },
};

export const STATUS_TONE: Record<string, 'emerald' | 'rose' | 'gray' | 'indigo' | 'amber' | 'sky'> = {
  Open: 'indigo', 'Awaiting Founder': 'amber', 'Awaiting Investor': 'sky', Completed: 'emerald', Closed: 'gray',
  Scheduled: 'indigo', Held: 'emerald', Cancelled: 'rose',
};

const pick = (m: Record<string, string>, k: string) => m[k] ?? k;
export const typeLabel = (t: RelText, k: string) => pick(t.types as Record<string, string>, k);
export const statusLabel = (t: RelText, k: string) => pick(t.statuses as Record<string, string>, k);

/** "4 Dec 2026, 3:30 PM" from any Zoho/ISO datetime. */
export function formatWhen(v: string, locale: string, withTime = true): string {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, withTime ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** A Zoho datetime → the value a datetime-local input wants (local time). */
export function toLocalInput(v: string): string {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
