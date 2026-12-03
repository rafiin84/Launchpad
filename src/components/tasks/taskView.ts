import { WEEKDAYS, isTimed, repeatDays, taskPermissions, taskStatus, type ModuleAccess, type TaskPermissions, type TaskStatus, type Viewer } from '../../lib/tasksCalendar';
import type { LinkKind, TaskItem } from '../../services/crmTasksCalendar';
import type { TaskText } from './taskFormat';

export interface TaskView { task: TaskItem; status: TaskStatus; perms: TaskPermissions }

export function toView(task: TaskItem, viewer: Viewer, access: ModuleAccess, now: Date): TaskView {
  return { task, status: taskStatus(task, now), perms: taskPermissions(task, viewer, access) };
}

const lc = (v: string) => v.trim().toLowerCase();

/** "Mine": assigned to me, owned by me and unassigned, or a meeting/call I attend. */
export function isMine(t: TaskItem, email: string): boolean {
  const me = lc(email);
  if (!me) return false;
  if (lc(t.assignedEmail) === me) return true;
  if (!t.assignedEmail && !t.assignedId && (lc(t.ownerEmail) === me || (!t.ownerEmail && lc(t.createdByEmail) === me))) return true;
  return isTimed(t) && t.attendees.some(a => lc(a.email) === me);
}

/** I own it and someone else is doing it. */
export function isDelegated(t: TaskItem, email: string): boolean {
  const me = lc(email);
  return !!me && lc(t.ownerEmail) === me && !!t.assignedEmail && lc(t.assignedEmail) !== me;
}

export function recurrenceText(t: TaskItem, tx: TaskText, locale: string): string {
  if (!t.repeats || t.repeats === 'None') return '';
  const every = Math.max(1, t.repeatEvery ?? 1);
  let text: string;
  switch (t.repeats) {
    case 'Daily': text = every === 1 ? tx.rDaily : tx.rEveryNDays.replace('{n}', String(every)); break;
    case 'Weekdays': text = tx.rWeekdays; break;
    case 'Weekly': {
      const days = repeatDays(t).map(i => tx.weekdaysShort[WEEKDAYS[i]]).join(', ');
      text = (every === 1 ? tx.rWeekly : tx.rEveryNWeeks.replace('{n}', String(every))) + (days ? ` · ${days}` : '');
      break;
    }
    case 'Monthly': text = every === 1 ? tx.rMonthly : tx.rEveryNMonths.replace('{n}', String(every)); break;
    case 'Yearly': text = every === 1 ? tx.rYearly : tx.rEveryNYears.replace('{n}', String(every)); break;
    default: text = t.repeats;
  }
  if (t.repeatUntil) {
    const d = new Date(`${t.repeatUntil}T00:00:00`);
    if (!Number.isNaN(d.getTime())) text += ` · ${tx.rUntil.replace('{date}', d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' }))}`;
  }
  return text;
}

/** Where a related record opens in this app — null when the viewer can't open that page (reviewers). */
export function linkPath(kind: LinkKind, id: string, isReviewer: boolean): string | null {
  switch (kind) {
    case 'application': return `/applications/${id}`;
    case 'founder': return `/founders/${id}`;
    case 'company': return isReviewer ? null : `/portfolio/${id}`;
    case 'deal': return isReviewer ? null : `/deal-flow/${id}`;
    case 'investment': return isReviewer ? null : '/investments';
    case 'icMeeting': return isReviewer ? null : `/investment-committee/${id}`;
  }
}

/** Only http(s) meeting links are rendered as links. */
export function safeUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
