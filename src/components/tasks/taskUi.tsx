import { AlertCircle, Lock, Repeat } from 'lucide-react';
import { cn } from '../../lib/cn';
import { daysOverdue, type TaskStatus } from '../../lib/tasksCalendar';
import { PRIORITY_DOT, STATE_TEXT, fmtDate, fmtTime, initials, label, typeStyle, type TaskText } from './taskFormat';

export function TypeIcon({ type, size = 14, className }: { type: string; size?: number; className?: string }) {
  const Icon = typeStyle(type).icon;
  return <Icon size={size} className={className} aria-hidden />;
}

export function TypeBadge({ type, t }: { type: string; t: TaskText }) {
  const st = typeStyle(type);
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap', st.chip)}>
      <st.icon size={11} aria-hidden /> {label(t.types, type)}
    </span>
  );
}

const STATUS_STYLE: Record<string, string> = {
  'Not Started': 'bg-gray-50 text-gray-600 border-gray-200',
  'In Progress': 'bg-sky-50 text-sky-700 border-sky-100',
  Waiting: 'bg-amber-50 text-amber-700 border-amber-100',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  Cancelled: 'bg-gray-100 text-gray-400 border-gray-200 line-through',
};

export function StatusBadge({ status, t }: { status: string; t: TaskText }) {
  return (
    <span className={cn('inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full border whitespace-nowrap',
      STATUS_STYLE[status] ?? 'bg-gray-50 text-gray-600 border-gray-200')}>
      {label(t.statuses, status)}
    </span>
  );
}

const PRIORITY_STYLE: Record<string, string> = {
  Urgent: 'bg-red-50 text-red-700 border-red-100',
  High: 'bg-orange-50 text-orange-700 border-orange-100',
  Medium: 'bg-amber-50 text-amber-700 border-amber-100',
  Low: 'bg-gray-50 text-gray-500 border-gray-200',
};

export function PriorityBadge({ priority, t }: { priority: string; t: TaskText }) {
  if (!priority) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md border whitespace-nowrap',
      PRIORITY_STYLE[priority] ?? 'bg-gray-50 text-gray-500 border-gray-200')}>
      <span className={cn('w-1.5 h-1.5 rounded-full', PRIORITY_DOT[priority] ?? 'bg-gray-300')} />
      {label(t.priorities, priority)}
    </span>
  );
}

export function RecurringMark({ t }: { t: TaskText }) {
  return <span title={t.recurring} className="inline-flex text-gray-400"><Repeat size={12} aria-label={t.recurring} /></span>;
}

export function ReadOnlyMark({ t }: { t: TaskText }) {
  return <span title={t.readOnlyItem} className="inline-flex text-gray-300"><Lock size={11} aria-label={t.readOnlyItem} /></span>;
}

/** "Overdue · 3 days", "Today · 3:00 PM", "Mon, Dec 7" … */
export function WhenLabel({ status, t, locale, className }: { status: TaskStatus; t: TaskText; locale: string; className?: string }) {
  const o = status.occurrence;
  let text: string;
  switch (status.state) {
    case 'overdue':
      text = o ? `${t.stateOverdue} · ${t.daysLate.replace('{n}', String(daysOverdue(o)))}` : t.stateOverdue;
      if (status.overdueCount > 1) text += ` · ${t.missedCount.replace('{n}', String(status.overdueCount))}`;
      break;
    case 'today':
      text = o && !o.allDay ? `${t.stateToday} · ${fmtTime(o.start, locale)}` : t.stateToday;
      break;
    case 'upcoming':
      text = o ? `${fmtDate(o.start, locale, { weekday: 'short', month: 'short', day: 'numeric' })}${o.allDay ? '' : ` · ${fmtTime(o.start, locale)}`}` : '';
      break;
    case 'undated': text = t.stateNoDate; break;
    case 'completed': text = t.stateCompleted; break;
    case 'cancelled': text = t.stateCancelled; break;
    case 'past': text = t.statePast; break;
    case 'ended': text = t.stateEnded; break;
  }
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap', STATE_TEXT[status.state], className)}>
      {status.state === 'overdue' && <AlertCircle size={11} aria-hidden />}
      {text}
    </span>
  );
}

const AVATAR_TINTS = ['bg-indigo-100 text-indigo-700', 'bg-sky-100 text-sky-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-700', 'bg-rose-100 text-rose-700', 'bg-violet-100 text-violet-700'];
export function Avatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  const tint = AVATAR_TINTS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TINTS.length];
  return (
    <span title={name} className={cn('rounded-full font-bold flex items-center justify-center flex-shrink-0', tint,
      size === 'sm' ? 'w-5 h-5 text-[9px]' : 'w-7 h-7 text-[10px]')}>
      {name ? initials(name) : '–'}
    </span>
  );
}
