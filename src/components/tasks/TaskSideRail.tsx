import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/cn';
import {
  ITEM_TYPES, addDays, dateKey, isClosed, occurrencesBetween, sameDay, startOfDay,
} from '../../lib/tasksCalendar';
import { TypeIcon } from './taskUi';
import { calendarRange, fmtTime, label, typeStyle, type TaskText } from './taskFormat';
import type { TaskView } from './taskView';

const PANEL = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

/**
 * The right-hand rail of Tasks & Calendar: a mini month to jump to any day, the
 * next things coming up, and the open items by type. Read-only — every click
 * goes back to the page (open an item, show a day, filter a type).
 */
export default function TaskSideRail({
  views, month, anchor, now, t, locale, activeType, onMonth, onPickDay, onOpen, onType,
}: {
  views: TaskView[];
  month: Date;
  anchor: Date;
  now: Date;
  t: TaskText;
  locale: string;
  activeType: string;
  onMonth: (d: Date) => void;
  onPickDay: (d: Date) => void;
  onOpen: (id: string) => void;
  onType: (type: string) => void;
}) {
  const open = views.filter(v => !isClosed(v.task) && v.task.status !== 'Cancelled');

  // Mini month: which days have something on them.
  const { from, to } = calendarRange('month', month);
  const busy = new Map<string, number>();
  for (const v of open) for (const o of occurrencesBetween(v.task, from, to, 120)) {
    const k = dateKey(o.start);
    busy.set(k, (busy.get(k) ?? 0) + 1);
  }
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));

  // Up next: the next occurrences from now, two weeks ahead.
  const horizon = addDays(startOfDay(now), 15);
  const upcoming = open
    .flatMap(v => occurrencesBetween(v.task, now, horizon, 20).map(o => ({ v, o })))
    .sort((a, b) => a.o.start.getTime() - b.o.start.getTime())
    .slice(0, 6);

  const byType = ITEM_TYPES.map(type => ({ type, n: open.filter(v => v.task.type === type).length }));
  const maxType = Math.max(1, ...byType.map(x => x.n));

  return (
    <div className="space-y-4">
      {/* Mini month */}
      <section className={cn(PANEL, 'p-4')}>
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-bold text-gray-900">{month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>
          <div className="flex items-center gap-0.5">
            <button type="button" onClick={() => onMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label={t.previous}
              className="w-7 h-7 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-900"><ChevronLeft size={15} /></button>
            <button type="button" onClick={() => onMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label={t.next}
              className="w-7 h-7 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-900"><ChevronRight size={15} /></button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center">
          {days.slice(0, 7).map(d => (
            <span key={d.getDay()} className="text-[10px] font-semibold text-gray-400 uppercase pb-1.5">
              {d.toLocaleDateString(locale, { weekday: 'narrow' })}
            </span>
          ))}
          {days.map(d => {
            const k = dateKey(d);
            const n = busy.get(k) ?? 0;
            const inMonth = d.getMonth() === month.getMonth();
            const isToday = sameDay(d, now);
            const picked = sameDay(d, anchor);
            return (
              <button key={k} type="button" onClick={() => onPickDay(d)}
                aria-label={d.toLocaleDateString(locale, { dateStyle: 'full' })}
                className="relative h-9 flex flex-col items-center justify-center group">
                <span className={cn('w-7 h-7 rounded-full flex items-center justify-center text-xs tabular-nums transition-colors',
                  isToday ? 'bg-gray-900 text-white font-bold'
                    : picked ? 'ring-1 ring-gray-900 text-gray-900 font-semibold'
                      : inMonth ? 'text-gray-700 group-hover:bg-gray-100' : 'text-gray-300 group-hover:bg-gray-50')}>
                  {d.getDate()}
                </span>
                {n > 0 && (
                  <span className="absolute bottom-0.5 flex gap-0.5">
                    {Array.from({ length: Math.min(3, n) }, (_, i) => (
                      <span key={i} className={cn('w-1 h-1 rounded-full', isToday ? 'bg-gray-900' : 'bg-indigo-400')} />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Up next */}
      <section className={cn(PANEL, 'p-4')}>
        <p className="text-sm font-bold text-gray-900 mb-3">{t.upNext}</p>
        {upcoming.length === 0 ? (
          <p className="text-xs text-gray-500 py-2">{t.upNextEmpty}</p>
        ) : (
          <ol className="relative space-y-1">
            {upcoming.map(({ v, o }) => {
              const st = typeStyle(v.task.type);
              const today = sameDay(o.start, now);
              return (
                <li key={`${v.task.id}-${o.key}`}>
                  <button type="button" onClick={() => onOpen(v.task.id)}
                    className="w-full flex items-start gap-3 rounded-2xl px-2 py-2 text-left hover:bg-gray-50 transition-colors">
                    <span className="w-12 flex-shrink-0 text-right">
                      <span className={cn('block text-[11px] font-semibold', today ? 'text-amber-600' : 'text-gray-500')}>
                        {today ? t.today : o.start.toLocaleDateString(locale, { weekday: 'short', day: 'numeric' })}
                      </span>
                      <span className="block text-[10px] text-gray-400 tabular-nums">{o.allDay ? t.allDay : fmtTime(o.start, locale)}</span>
                    </span>
                    <span className={cn('mt-0.5 w-1 self-stretch rounded-full flex-shrink-0', st.dot)} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-gray-900 truncate">{v.task.subject || t.untitled}</span>
                      <span className="flex items-center gap-1 text-[11px] text-gray-500">
                        <TypeIcon type={v.task.type} size={11} /> {label(t.types, v.task.type)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Open items by type */}
      <section className={cn(PANEL, 'p-4')}>
        <p className="text-sm font-bold text-gray-900 mb-3">{t.byType}</p>
        <ul className="space-y-1">
          {byType.map(({ type, n }) => {
            const st = typeStyle(type);
            const on = activeType === type;
            return (
              <li key={type}>
                <button type="button" onClick={() => onType(on ? '' : type)} aria-pressed={on}
                  className={cn('w-full flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors', on ? 'bg-gray-900 text-white' : 'hover:bg-gray-50')}>
                  <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 border', on ? 'bg-white/10 border-white/10 text-white' : st.chip)}>
                    <TypeIcon type={type} size={13} />
                  </span>
                  <span className={cn('text-sm flex-1', on ? 'font-semibold' : 'text-gray-700')}>{label(t.types, type)}</span>
                  <span className="w-16 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                    <span className={cn('block h-full rounded-full', st.dot)} style={{ width: `${(n / maxType) * 100}%` }} />
                  </span>
                  <span className={cn('w-6 text-right text-sm font-bold tabular-nums', on ? 'text-white' : 'text-gray-900')}>{n}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
