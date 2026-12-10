import { useState } from 'react';
import { ChevronDown, ChevronRight, ListChecks, MessageSquare } from 'lucide-react';
import { cn } from '../../lib/cn';
import { COMPLETED, addDays, isRecurring, startOfDay } from '../../lib/tasksCalendar';
import { LINK_KINDS } from '../../services/crmTasksCalendar';
import { Avatar, PriorityBadge, ReadOnlyMark, RecurringMark, StatusBadge, TypeIcon, WhenLabel } from './taskUi';
import { typeStyle, type TaskText } from './taskFormat';
import type { TaskView } from './taskView';

type Group = 'overdue' | 'today' | 'week' | 'later' | 'undated' | 'done';

const PRIORITY_RANK: Record<string, number> = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

function groupOf(v: TaskView, now: Date): Group {
  const s = v.status.state;
  if (s === 'completed' || s === 'cancelled' || s === 'past' || s === 'ended') return 'done';
  if (s === 'overdue') return 'overdue';
  if (s === 'today') return 'today';
  if (s === 'undated' || !v.status.occurrence) return 'undated';
  return v.status.occurrence.start < addDays(startOfDay(now), 8) ? 'week' : 'later';
}

const sortKey = (v: TaskView) => v.status.occurrence?.start.getTime() ?? Number.MAX_SAFE_INTEGER;

export default function TaskList({
  views, t, locale, now, onOpen, onToggleComplete,
}: {
  views: TaskView[];
  t: TaskText;
  locale: string;
  now: Date;
  onOpen: (id: string) => void;
  onToggleComplete: (v: TaskView) => void;
}) {
  const [collapsed, setCollapsed] = useState<Partial<Record<Group, boolean>>>({ done: true });
  const order: Group[] = ['overdue', 'today', 'week', 'later', 'undated', 'done'];
  const titles: Record<Group, string> = {
    overdue: t.gOverdue, today: t.gToday, week: t.gWeek, later: t.gLater, undated: t.gUndated, done: t.gDone,
  };
  const groups = new Map<Group, TaskView[]>();
  for (const v of views) {
    const g = groupOf(v, now);
    groups.set(g, [...(groups.get(g) ?? []), v]);
  }
  for (const [g, list] of groups) {
    list.sort((a, b) => g === 'done'
      ? (b.task.completedOn || b.task.modifiedTime).localeCompare(a.task.completedOn || a.task.modifiedTime)
      : sortKey(a) - sortKey(b) || (PRIORITY_RANK[a.task.priority] ?? 9) - (PRIORITY_RANK[b.task.priority] ?? 9));
  }

  const tone: Record<Group, { dot: string; text: string; head: string }> = {
    overdue: { dot: 'bg-red-500', text: 'text-red-700', head: 'bg-red-50/70' },
    today: { dot: 'bg-amber-400', text: 'text-amber-700', head: 'bg-amber-50/60' },
    week: { dot: 'bg-indigo-400', text: 'text-gray-900', head: '' },
    later: { dot: 'bg-sky-400', text: 'text-gray-900', head: '' },
    undated: { dot: 'bg-gray-300', text: 'text-gray-900', head: '' },
    done: { dot: 'bg-emerald-400', text: 'text-gray-500', head: '' },
  };

  return (
    <div className="space-y-4">
      {order.filter(g => groups.get(g)?.length).map(g => {
        const list = groups.get(g)!;
        const closed = collapsed[g];
        return (
          <section key={g} className="bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] overflow-hidden">
            <button onClick={() => setCollapsed(prev => ({ ...prev, [g]: !closed }))} aria-expanded={!closed}
              className={cn('w-full flex items-center gap-2.5 px-5 sm:px-6 py-3.5 text-left', tone[g].head, !closed && 'border-b border-gray-100')}>
              <span className={cn('w-2 h-2 rounded-full', tone[g].dot)} />
              <span className={cn('text-sm font-bold', tone[g].text)}>{titles[g]}</span>
              <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900/80 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums bg-white">{list.length}</span>
              <span className="ml-auto text-gray-400">{closed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</span>
            </button>
            {!closed && (
              <ul className="divide-y divide-gray-100">
                {list.map(v => {
                  const { task } = v;
                  const st = typeStyle(task.type);
                  const doneItem = task.status === COMPLETED;
                  const linked = LINK_KINDS.map(k => task.links[k]).filter(Boolean);
                  const checks = task.checklist.length;
                  const doneChecks = task.checklist.filter(i => i.done).length;
                  return (
                    <li key={task.id} className="group relative flex items-center gap-3 sm:gap-4 pl-5 sm:pl-6 pr-4 sm:pr-6 py-3.5 hover:bg-gray-50/70 transition-colors">
                      <span aria-hidden className={cn('absolute left-0 top-3 bottom-3 w-1 rounded-r-full', st.dot)} />
                      <input type="checkbox" className="rounded-full border-gray-300 w-[18px] h-[18px] flex-shrink-0 disabled:opacity-40 cursor-pointer"
                        checked={doneItem} disabled={!v.perms.progress || isRecurring(task)}
                        title={isRecurring(task) ? t.recurringCompleteHint : !v.perms.progress ? t.readOnlyItem : doneItem ? t.reopen : t.markComplete}
                        aria-label={`${doneItem ? t.reopen : t.markComplete}: ${task.subject}`}
                        onChange={() => onToggleComplete(v)} />
                      <span className={cn('hidden sm:flex w-9 h-9 rounded-xl items-center justify-center flex-shrink-0 border', st.chip)}>
                        <TypeIcon type={task.type} />
                      </span>
                      <button onClick={() => onOpen(task.id)} className="min-w-0 flex-1 text-left">
                        <p className={cn('text-[15px] font-semibold truncate', doneItem || task.status === 'Cancelled' ? 'text-gray-400 line-through' : 'text-gray-900 group-hover:text-indigo-700')}>
                          {task.subject || t.untitled}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1">
                          <WhenLabel status={v.status} t={t} locale={locale} />
                          {isRecurring(task) && <RecurringMark t={t} />}
                          {linked.slice(0, 2).map(l => (
                            <span key={l!.id} className="inline-flex items-center text-[11px] text-gray-600 bg-gray-100 rounded-md px-1.5 py-0.5 truncate max-w-[12rem]">{l!.name}</span>
                          ))}
                          {checks > 0 && (
                            <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500">
                              <ListChecks size={12} />
                              <span className="w-10 h-1 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full bg-emerald-400" style={{ width: `${(doneChecks / checks) * 100}%` }} /></span>
                              {doneChecks}/{checks}
                            </span>
                          )}
                          {task.comments.length > 0 && <span className="inline-flex items-center gap-1 text-[11px] text-gray-500"><MessageSquare size={11} /> {task.comments.length}</span>}
                        </div>
                      </button>
                      <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
                        <PriorityBadge priority={task.priority} t={t} />
                        <StatusBadge status={task.status} t={t} />
                        <span className="hidden lg:inline-flex w-36 items-center gap-2 text-xs text-gray-600 min-w-0 pl-1">
                          <Avatar name={task.assignedName || task.ownerName || '?'} size="md" />
                          <span className="truncate">{task.assignedName || <span className="text-gray-400">{t.fUnassigned}</span>}</span>
                        </span>
                        {!v.perms.edit && <ReadOnlyMark t={t} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
