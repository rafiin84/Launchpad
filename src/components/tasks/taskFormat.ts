import { CalendarClock, CheckSquare, Flag, Phone, Users, AlarmClock, type LucideIcon } from 'lucide-react';
import type { TranslationKeys } from '../../i18n';
import { addDays, startOfDay, startOfWeek, type TaskState } from '../../lib/tasksCalendar';

export type TaskText = TranslationKeys['tasks'];

/** Display text for a CRM picklist value; an unknown (newly added in CRM) value shows as-is. */
export function label(map: Record<string, string>, value: string): string {
  return map[value] ?? value;
}

export const TYPE_STYLE: Record<string, { icon: LucideIcon; chip: string; dot: string; block: string; text: string; accent: string }> = {
  Task:     { icon: CheckSquare,   chip: 'bg-indigo-50 text-indigo-700 border-indigo-100',   dot: 'bg-indigo-400',  block: 'bg-indigo-50 border-indigo-200 hover:bg-indigo-100',   text: 'text-indigo-800', accent: 'border-indigo-400' },
  Meeting:  { icon: Users,         chip: 'bg-sky-50 text-sky-700 border-sky-100',            dot: 'bg-sky-400',     block: 'bg-sky-50 border-sky-200 hover:bg-sky-100',            text: 'text-sky-800', accent: 'border-sky-400' },
  Call:     { icon: Phone,         chip: 'bg-emerald-50 text-emerald-700 border-emerald-100', dot: 'bg-emerald-400', block: 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100', text: 'text-emerald-800', accent: 'border-emerald-400' },
  Reminder: { icon: AlarmClock,    chip: 'bg-amber-50 text-amber-700 border-amber-100',      dot: 'bg-amber-400',   block: 'bg-amber-50 border-amber-200 hover:bg-amber-100',      text: 'text-amber-800', accent: 'border-amber-400' },
  Deadline: { icon: Flag,          chip: 'bg-rose-50 text-rose-700 border-rose-100',         dot: 'bg-rose-400',    block: 'bg-rose-50 border-rose-200 hover:bg-rose-100',         text: 'text-rose-800', accent: 'border-rose-400' },
};
const FALLBACK_TYPE = { icon: CalendarClock, chip: 'bg-gray-50 text-gray-600 border-gray-200', dot: 'bg-gray-400', block: 'bg-gray-50 border-gray-200 hover:bg-gray-100', text: 'text-gray-800', accent: 'border-gray-300' };
export const typeStyle = (type: string) => TYPE_STYLE[type] ?? FALLBACK_TYPE;

export const PRIORITY_DOT: Record<string, string> = { Urgent: 'bg-red-500', High: 'bg-orange-400', Medium: 'bg-amber-300', Low: 'bg-gray-300' };

export const STATE_TEXT: Record<TaskState, string> = {
  overdue: 'text-red-600', today: 'text-amber-600', upcoming: 'text-gray-500', undated: 'text-gray-400',
  completed: 'text-emerald-600', cancelled: 'text-gray-400', past: 'text-gray-400', ended: 'text-gray-400',
};

export function fmtDate(d: Date, locale: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  return d.toLocaleDateString(locale, opts);
}
export function fmtTime(d: Date, locale: string): string {
  return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || '?';
}

export function reminderLabel(minutes: number, t: TaskText): string {
  if (minutes === 0) return t.remAtTime;
  if (minutes < 60) return t.remMinutes.replace('{n}', String(minutes));
  if (minutes < 1440) return t.remHours.replace('{n}', String(minutes / 60));
  if (minutes < 10080) return t.remDays.replace('{n}', String(minutes / 1440));
  return t.remWeeks.replace('{n}', String(minutes / 10080));
}

export type CalendarMode = 'month' | 'week' | 'day';

/** The calendar's visible range for a mode and anchor date. */
export function calendarRange(mode: CalendarMode, anchor: Date): { from: Date; to: Date } {
  if (mode === 'day') { const d = startOfDay(anchor); return { from: d, to: new Date(addDays(d, 1).getTime() - 1) }; }
  if (mode === 'week') { const d = startOfWeek(anchor); return { from: d, to: new Date(addDays(d, 7).getTime() - 1) }; }
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const from = startOfWeek(first);
  return { from, to: new Date(addDays(from, 42).getTime() - 1) };
}
