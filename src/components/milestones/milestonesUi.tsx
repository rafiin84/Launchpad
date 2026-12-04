import { CalendarClock, ChevronRight, MessageCircleQuestion, Paperclip } from 'lucide-react';
import { Pill } from '../reports/reportUi';
import { metricProgress, openFollowUps, shownProgress, type Milestone } from '../../lib/milestones';
import { cn } from '../../lib/cn';
import { REVIEW_TONE, STATUS_TONE, catLabel, categoryMeta, dueText, fmtValue, reviewLabel, statusLabel, type MsText } from './milestonesFormat';

/** A circular progress gauge. */
export function ProgressRing({ value, size = 56, stroke = 6, className, label }: { value: number | null; size?: number; stroke?: number; className?: string; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={label ?? `${v}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef2ff" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#msring)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} style={{ transition: 'stroke-dashoffset .5s' }} />
        <defs><linearGradient id="msring" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#818cf8" /><stop offset="1" stopColor="#34d399" /></linearGradient></defs>
      </svg>
      <span className="absolute text-xs font-bold text-gray-900 tabular-nums">{value === null ? '—' : `${v}%`}</span>
    </div>
  );
}

export function StatusPill({ status, t }: { status: string; t: MsText }) { return <Pill tone={STATUS_TONE[status] ?? 'gray'}>{statusLabel(t, status)}</Pill>; }
export function ReviewPill({ status, t }: { status: string; t: MsText }) { return <Pill tone={REVIEW_TONE[status] ?? 'gray'}>{reviewLabel(t, status)}</Pill>; }

/** One milestone at a glance. `compact` for the roadmap lanes. */
export function MilestoneCard({ m, t, locale, today, onOpen, compact }: { m: Milestone; t: MsText; locale: string; today: string; onOpen: () => void; compact?: boolean }) {
  const meta = categoryMeta(m.category);
  const p = shownProgress(m);
  const due = dueText(m, t, today, locale);
  const metric = metricProgress(m);
  const fu = openFollowUps(m);
  return (
    <button type="button" onClick={onOpen}
      className={cn('group w-full text-left bg-white border rounded-2xl transition-all hover:shadow-sm hover:-translate-y-0.5', compact ? 'p-3' : 'p-4',
        m.status === 'Cancelled' ? 'border-gray-100 opacity-60' : due.tone === 'rose' ? 'border-rose-100' : 'border-gray-100 hover:border-gray-200')}>
      <div className="flex items-start gap-3">
        <span className={cn('rounded-xl flex items-center justify-center shrink-0', compact ? 'w-8 h-8' : 'w-10 h-10', meta.tile)}><meta.icon size={compact ? 14 : 17} /></span>
        <div className="min-w-0 flex-1">
          <p className={cn('font-semibold text-gray-900 break-words', compact ? 'text-xs' : 'text-sm', m.status === 'Cancelled' && 'line-through')}>{m.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className={cn('font-medium rounded-full px-1.5 py-0.5', meta.chip)}>{catLabel(t, m.category)}</span>
            {m.priority === 'High' && <span className="font-semibold text-rose-600">● {m.priority}</span>}
          </p>
        </div>
        {!compact && <ChevronRight size={15} className="text-gray-300 group-hover:text-gray-500 shrink-0" />}
      </div>
      <div className="mt-3">
        <div className="flex items-center justify-between text-[10px] text-gray-500 mb-1">
          <span className={cn('inline-flex items-center gap-1', due.tone === 'rose' ? 'text-rose-600 font-semibold' : due.tone === 'amber' ? 'text-amber-700' : due.tone === 'emerald' ? 'text-emerald-600' : '')}><CalendarClock size={10} />{due.text}</span>
          <span className="font-semibold text-gray-700 tabular-nums">{p === null ? '—' : `${p}%`}</span>
        </div>
        <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><span className={cn('block h-full rounded-full', m.status === 'Completed' ? 'bg-emerald-400' : meta.bar)} style={{ width: `${p ?? 0}%` }} /></div>
      </div>
      {!compact && m.targetValue !== null && (
        <p className="mt-2 text-[11px] text-gray-500 tabular-nums">{m.metricName || '—'}: <span className="font-semibold text-gray-800">{fmtValue(m.currentValue, m.metricUnit, locale)}</span> / {fmtValue(m.targetValue, m.metricUnit, locale)}{metric !== null && <span className="text-gray-400"> · {metric}%</span>}</p>
      )}
      <div className={cn('flex flex-wrap items-center gap-1.5', compact ? 'mt-2' : 'mt-3')}>
        <StatusPill status={m.status} t={t} />
        {m.reviewStatus !== 'Not Reviewed' && <ReviewPill status={m.reviewStatus} t={t} />}
        {fu > 0 && <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700"><MessageCircleQuestion size={10} />{fu}</span>}
        {m.files.length > 0 && <span className="inline-flex items-center gap-0.5 text-[10px] text-gray-400"><Paperclip size={10} />{m.files.length}</span>}
      </div>
    </button>
  );
}
