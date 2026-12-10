import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '../../lib/cn';
import {
  COMPLETED, addDays, dateKey, isRecurring, isTimed, markFor, occurrencesBetween, sameDay, startOfDay,
  type Occurrence,
} from '../../lib/tasksCalendar';
import { TypeIcon } from './taskUi';
import { PRIORITY_DOT, calendarRange, fmtTime, typeStyle, type CalendarMode, type TaskText } from './taskFormat';
import type { TaskView } from './taskView';

interface Placed { view: TaskView; occ: Occurrence }

const HOUR_PX = 48;
const DRAG_TYPE = 'application/x-task-id';

function place(views: TaskView[], from: Date, to: Date): Placed[] {
  const out: Placed[] = [];
  for (const v of views) for (const occ of occurrencesBetween(v.task, from, to, 200)) out.push({ view: v, occ });
  return out.sort((a, b) => a.occ.start.getTime() - b.occ.start.getTime());
}

/** done / overdue for a single occurrence (recurring items track each occurrence on its own). */
function occState(p: Placed, now: Date): 'done' | 'overdue' | 'cancelled' | null {
  const { task } = p.view;
  if (task.status === 'Cancelled') return 'cancelled';
  if (task.status === COMPLETED || markFor(task, p.occ.key)) return 'done';
  if (!isTimed(task) && p.occ.dueAt < now) return 'overdue';
  return null;
}

function Chip({ p, t, locale, now, onOpen, compact = false }: { p: Placed; t: TaskText; locale: string; now: Date; onOpen: (id: string) => void; compact?: boolean }) {
  const { task, perms } = p.view;
  const st = typeStyle(task.type);
  const state = occState(p, now);
  const draggable = perms.edit && !isRecurring(task);
  return (
    <button
      draggable={draggable}
      onDragStart={e => { e.dataTransfer.setData(DRAG_TYPE, task.id); e.dataTransfer.effectAllowed = 'move'; }}
      onClick={e => { e.stopPropagation(); onOpen(task.id); }}
      title={`${task.subject}${draggable ? ` — ${t.dragHint}` : ''}`}
      className={cn('w-full flex items-center gap-1 rounded-lg border-l-[3px] border-y-0 border-r-0 px-1.5 py-1 text-left text-[11px] leading-tight transition-colors',
        st.block, st.text, st.accent,
        state === 'overdue' && 'ring-1 ring-red-200 bg-red-50 border-red-400 text-red-700',
        (state === 'done' || state === 'cancelled') && 'opacity-50 line-through',
        draggable && 'cursor-grab active:cursor-grabbing')}>
      {!compact && <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', PRIORITY_DOT[task.priority] ?? 'bg-gray-300')} />}
      {!p.occ.allDay && <span className="font-semibold tabular-nums flex-shrink-0">{fmtTime(p.occ.start, locale).replace(/\s?([AP]M)$/i, m => m.trim()[0].toLowerCase())}</span>}
      <span className="truncate">{task.subject || t.untitled}</span>
    </button>
  );
}

function useDrop(onMove: (id: string, day: string) => void, day: string) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setOver(true); } },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (id) { e.preventDefault(); onMove(id, day); }
      },
    },
  };
}

function MonthCell({
  day, inMonth, items, t, locale, now, canCreate, onOpen, onCreate, onMove, onShowDay,
}: {
  day: Date; inMonth: boolean; items: Placed[]; t: TaskText; locale: string; now: Date; canCreate: boolean;
  onOpen: (id: string) => void; onCreate: (day: string) => void; onMove: (id: string, day: string) => void; onShowDay: (d: Date) => void;
}) {
  const key = dateKey(day);
  const drop = useDrop(onMove, key);
  const isToday = sameDay(day, now);
  const max = 3;
  const weekend = day.getDay() === 0 || day.getDay() === 6;
  return (
    <div {...drop.props}
      className={cn('group relative min-h-[7rem] border-r border-b border-gray-100 p-2 flex flex-col gap-1 transition-colors',
        !inMonth && 'bg-gray-50/70', inMonth && weekend && 'bg-gray-50/30', isToday && 'bg-indigo-50/40', drop.over && 'bg-indigo-50 ring-2 ring-inset ring-indigo-200')}>
      <div className="flex items-center justify-between">
        <button onClick={() => onShowDay(day)} aria-label={day.toLocaleDateString(locale, { dateStyle: 'full' })}
          className={cn('w-7 h-7 rounded-full text-xs font-semibold flex items-center justify-center hover:bg-gray-200',
            isToday ? 'bg-gray-900 text-white hover:bg-gray-800' : inMonth ? 'text-gray-700' : 'text-gray-300')}>
          {day.getDate()}
        </button>
        {canCreate && (
          <button onClick={() => onCreate(key)} aria-label={t.addOn.replace('{date}', day.toLocaleDateString(locale, { month: 'short', day: 'numeric' }))}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded-full text-gray-400 hover:bg-gray-200 hover:text-gray-700 transition-opacity">
            <Plus size={12} />
          </button>
        )}
      </div>
      {items.slice(0, max).map(p => <Chip key={`${p.view.task.id}-${p.occ.key}`} p={p} t={t} locale={locale} now={now} onOpen={onOpen} />)}
      {items.length > max && (
        <button onClick={() => onShowDay(day)} className="text-[11px] font-medium text-gray-500 hover:text-gray-900 text-left px-1">
          {t.moreCount.replace('{n}', String(items.length - max))}
        </button>
      )}
    </div>
  );
}

function Month({ anchor, placed, ...rest }: {
  anchor: Date; placed: Placed[]; t: TaskText; locale: string; now: Date; canCreate: boolean;
  onOpen: (id: string) => void; onCreate: (day: string) => void; onMove: (id: string, day: string) => void; onShowDay: (d: Date) => void;
}) {
  const { from } = calendarRange('month', anchor);
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  const byDay = useMemo(() => {
    const m = new Map<string, Placed[]>();
    for (const p of placed) {
      // A multi-day meeting shows on each day it spans.
      const last = p.occ.end ? startOfDay(p.occ.end) : startOfDay(p.occ.start);
      for (let d = startOfDay(p.occ.start); d <= last; d = addDays(d, 1)) {
        const k = dateKey(d);
        m.set(k, [...(m.get(k) ?? []), p]);
      }
    }
    return m;
  }, [placed]);
  return (
    <div className="bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] overflow-hidden">
      <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50/80">
        {days.slice(0, 7).map(d => (
          <div key={d.getDay()} className="px-3 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
            {d.toLocaleDateString(rest.locale, { weekday: 'short' })}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 [&>*:nth-child(7n)]:border-r-0">
        {days.map(d => (
          <MonthCell key={dateKey(d)} day={d} inMonth={d.getMonth() === anchor.getMonth()} items={byDay.get(dateKey(d)) ?? []} {...rest} />
        ))}
      </div>
    </div>
  );
}

/** Greedy lanes so overlapping blocks sit side by side. */
function lanes(items: Placed[]): Array<{ p: Placed; lane: number; of: number }> {
  const end = (p: Placed) => (p.occ.end ?? new Date(p.occ.start.getTime() + 30 * 60000)).getTime();
  const sorted = [...items].sort((a, b) => a.occ.start.getTime() - b.occ.start.getTime());
  const out: Array<{ p: Placed; lane: number; of: number }> = [];
  let cluster: typeof out = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => { for (const c of cluster) c.of = laneEnds.length; out.push(...cluster); cluster = []; laneEnds = []; };
  for (const p of sorted) {
    const s = p.occ.start.getTime();
    if (s >= clusterEnd) { flush(); clusterEnd = -Infinity; }
    let lane = laneEnds.findIndex(e => e <= s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(end(p)); } else laneEnds[lane] = end(p);
    cluster.push({ p, lane, of: 0 });
    clusterEnd = Math.max(clusterEnd, end(p));
  }
  flush();
  return out;
}

function DayColumn({ day, items, t, locale, now, canCreate, onOpen, onCreate, onMove }: {
  day: Date; items: Placed[]; t: TaskText; locale: string; now: Date; canCreate: boolean;
  onOpen: (id: string) => void; onCreate: (day: string, hour?: number) => void; onMove: (id: string, day: string) => void;
}) {
  const key = dateKey(day);
  const drop = useDrop(onMove, key);
  const dayStart = startOfDay(day).getTime();
  const isToday = sameDay(day, now);
  return (
    <div {...drop.props} className={cn('relative border-r border-gray-100 last:border-r-0', drop.over && 'bg-indigo-50/60')}
      style={{ height: HOUR_PX * 24 }}>
      {Array.from({ length: 24 }, (_, h) => (
        <button key={h} disabled={!canCreate} onClick={() => onCreate(key, h)} tabIndex={-1}
          aria-label={canCreate ? t.addAt.replace('{time}', `${String(h).padStart(2, '0')}:00`) : undefined}
          className={cn('absolute inset-x-0 border-t border-gray-50 block w-full', canCreate && 'hover:bg-gray-50 cursor-pointer')}
          style={{ top: h * HOUR_PX, height: HOUR_PX }} />
      ))}
      {lanes(items).map(({ p, lane, of }) => {
        const { task } = p.view;
        const st = typeStyle(task.type);
        const startMin = Math.max(0, (p.occ.start.getTime() - dayStart) / 60000);
        const endMs = (p.occ.end ?? new Date(p.occ.start.getTime() + 30 * 60000)).getTime();
        const endMin = Math.min(24 * 60, (endMs - dayStart) / 60000);
        const height = Math.max(22, ((endMin - startMin) / 60) * HOUR_PX - 2);
        const state = occState(p, now);
        const draggable = p.view.perms.edit && !isRecurring(task);
        return (
          <button key={`${task.id}-${p.occ.key}`} draggable={draggable}
            onDragStart={e => { e.dataTransfer.setData(DRAG_TYPE, task.id); e.dataTransfer.effectAllowed = 'move'; }}
            onClick={() => onOpen(task.id)}
            className={cn('absolute rounded-xl border-l-[3px] border-y-0 border-r-0 px-2 py-1 text-left overflow-hidden shadow-sm transition-colors', st.block, st.text, st.accent,
              state === 'overdue' && 'ring-1 ring-red-200 bg-red-50 border-red-400 text-red-700',
              (state === 'done' || state === 'cancelled') && 'opacity-50',
              draggable && 'cursor-grab active:cursor-grabbing')}
            style={{ top: (startMin / 60) * HOUR_PX + 1, height, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}
            title={task.subject}>
            <p className={cn('text-[11px] font-semibold leading-tight truncate flex items-center gap-1', state === 'done' && 'line-through')}>
              <TypeIcon type={task.type} size={11} className="flex-shrink-0" /> {task.subject || t.untitled}
            </p>
            {height > 30 && <p className="text-[10px] opacity-80 tabular-nums">{fmtTime(p.occ.start, locale)}{p.occ.end ? ` – ${fmtTime(p.occ.end, locale)}` : ''}</p>}
            {height > 46 && task.location && <p className="text-[10px] opacity-70 truncate">{task.location}</p>}
          </button>
        );
      })}
      {isToday && (
        <div className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: ((now.getTime() - dayStart) / 3600000) * HOUR_PX }}>
          <div className="relative h-px bg-red-500"><span className="absolute -left-1 -top-1 w-2 h-2 rounded-full bg-red-500" /></div>
        </div>
      )}
    </div>
  );
}

function TimeGrid({ days, placed, t, locale, now, canCreate, onOpen, onCreate, onMove, onShowDay }: {
  days: Date[]; placed: Placed[]; t: TaskText; locale: string; now: Date; canCreate: boolean;
  onOpen: (id: string) => void; onCreate: (day: string, hour?: number) => void; onMove: (id: string, day: string) => void; onShowDay: (d: Date) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = HOUR_PX * 7.5; }, []);
  const allDay = (d: Date) => placed.filter(p => p.occ.allDay && sameDay(p.occ.start, d));
  const timed = (d: Date) => placed.filter(p => !p.occ.allDay && (sameDay(p.occ.start, d) || (p.occ.end && p.occ.start < d && p.occ.end > d)));
  const cols = `3.5rem repeat(${days.length}, minmax(0, 1fr))`;
  return (
    <div className="bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] overflow-hidden">
      <div className="grid border-b border-gray-100 bg-gray-50/80" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map(d => (
          <button key={dateKey(d)} onClick={() => onShowDay(d)} className="px-2 py-2 text-left border-l border-gray-100 hover:bg-gray-100/60">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">{d.toLocaleDateString(locale, { weekday: 'short' })}</p>
            <p className={cn('text-lg font-bold leading-none mt-0.5', sameDay(d, now) ? 'text-white bg-gray-900 rounded-full w-8 h-8 flex items-center justify-center text-sm' : 'text-gray-900')}>{d.getDate()}</p>
          </button>
        ))}
      </div>
      <div className="grid border-b border-gray-100" style={{ gridTemplateColumns: cols }}>
        <div className="text-[10px] text-gray-400 px-1.5 py-1.5 text-right">{t.allDay}</div>
        {days.map(d => (
          <div key={dateKey(d)} className="border-l border-gray-100 p-1 space-y-1 min-h-[2.25rem]">
            {allDay(d).map(p => <Chip key={`${p.view.task.id}-${p.occ.key}`} p={p} t={t} locale={locale} now={now} onOpen={onOpen} compact />)}
          </div>
        ))}
      </div>
      <div ref={scroller} className="overflow-y-auto max-h-[36rem]">
        <div className="grid" style={{ gridTemplateColumns: cols }}>
          <div className="relative" style={{ height: HOUR_PX * 24 }}>
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-gray-400 tabular-nums" style={{ top: h * HOUR_PX }}>
                {h === 0 ? '' : new Date(2000, 0, 1, h).toLocaleTimeString(locale, { hour: 'numeric' })}
              </span>
            ))}
          </div>
          {days.map(d => (
            <div key={dateKey(d)} className="border-l border-gray-100">
              <DayColumn day={d} items={timed(d)} t={t} locale={locale} now={now} canCreate={canCreate} onOpen={onOpen} onCreate={onCreate} onMove={onMove} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function TaskCalendar({
  mode, anchor, views, t, locale, now, canCreate, onOpen, onCreate, onMove, onShowDay,
}: {
  mode: CalendarMode;
  anchor: Date;
  views: TaskView[];
  t: TaskText;
  locale: string;
  now: Date;
  canCreate: boolean;
  onOpen: (id: string) => void;
  onCreate: (day: string, hour?: number) => void;
  onMove: (id: string, day: string) => void;
  onShowDay: (d: Date) => void;
}) {
  const { from, to } = calendarRange(mode, anchor);
  const placed = place(views, from, to);
  const props = { t, locale, now, canCreate, onOpen, onCreate, onMove, onShowDay };
  if (mode === 'month') return <Month anchor={anchor} placed={placed} {...props} />;
  const days = mode === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(from, i)) : [startOfDay(anchor)];
  return <TimeGrid days={days} placed={placed} {...props} />;
}
