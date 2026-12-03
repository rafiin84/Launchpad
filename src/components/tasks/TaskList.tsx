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

  return (
    <div className="space-y-4">
      {order.filter(g => groups.get(g)?.length).map(g => {
        const list = groups.get(g)!;
        const closed = collapsed[g];
        return (
          <section key={g} className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
            <button onClick={() => setCollapsed(prev => ({ ...prev, [g]: !closed }))} aria-expanded={!closed}
              className={cn('w-full flex items-center gap-2 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider',
                g === 'overdue' ? 'text-red-600 bg-red-50/60' : g === 'today' ? 'text-amber-700 bg-amber-50/50' : 'text-gray-500 bg-gray-50/60')}>
              {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              {titles[g]}
              <span className="ml-1 text-[10px] font-bold bg-white/80 border border-black/5 rounded-full px-1.5 py-px">{list.length}</span>
            </button>
            {!closed && (
              <ul className="divide-y divide-gray-50">
                {list.map(v => {
                  const { task } = v;
                  const st = typeStyle(task.type);
                  const doneItem = task.status === COMPLETED;
                  const linked = LINK_KINDS.map(k => task.links[k]).filter(Boolean);
                  const checks = task.checklist.length;
                  return (
                    <li key={task.id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50/70 transition-colors">
                      <input type="checkbox" className="rounded-full border-gray-300 w-4 h-4 flex-shrink-0 disabled:opacity-40"
                        checked={doneItem} disabled={!v.perms.progress || isRecurring(task)}
                        title={isRecurring(task) ? t.recurringCompleteHint : !v.perms.progress ? t.readOnlyItem : doneItem ? t.reopen : t.markComplete}
                        aria-label={`${doneItem ? t.reopen : t.markComplete}: ${task.subject}`}
                        onChange={() => onToggleComplete(v)} />
                      <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 border', st.chip)}>
                        <TypeIcon type={task.type} />
                      </span>
                      <button onClick={() => onOpen(task.id)} className="min-w-0 flex-1 text-left">
                        <p className={cn('text-sm font-medium truncate', doneItem || task.status === 'Cancelled' ? 'text-gray-400 line-through' : 'text-gray-900')}>
                          {task.subject || t.untitled}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          <WhenLabel status={v.status} t={t} locale={locale} />
                          {isRecurring(task) && <RecurringMark t={t} />}
                          {linked.slice(0, 2).map(l => (
                            <span key={l!.id} className="text-[11px] text-gray-400 truncate max-w-[10rem]">· {l!.name}</span>
                          ))}
                          {checks > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] text-gray-400">
                              <ListChecks size={11} /> {task.checklist.filter(i => i.done).length}/{checks}
                            </span>
                          )}
                          {task.comments.length > 0 && <span className="inline-flex items-center gap-0.5 text-[11px] text-gray-400"><MessageSquare size={11} /> {task.comments.length}</span>}
                        </div>
                      </button>
                      <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
                        <PriorityBadge priority={task.priority} t={t} />
                        <StatusBadge status={task.status} t={t} />
                        <span className="w-28 hidden lg:inline-flex items-center gap-1.5 text-[11px] text-gray-500 min-w-0">
                          <Avatar name={task.assignedName || task.ownerName || '?'} />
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
