import { AlertCircle, Clock } from 'lucide-react';
import type { TranslationKeys } from '../../i18n';
import { cn } from '../../lib/cn';
import { nextActionState, type ActionState } from '../../lib/dealPipeline';
import { initials, label, stageStyle } from './dealHelpers';
import { formatDate } from '../../lib/portfolioFormat';
import { avatarTone } from '../../lib/dealBoard';

export type DealText = TranslationKeys['dealFlow'];

export function StageBadge({ stage, stages }: { stage: string; stages: string[] }) {
  const st = stageStyle(stage, stages);
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap', st.tint, st.text, st.border)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', st.dot)} />
      {stage || '—'}
    </span>
  );
}

const PRIORITY_STYLES: Record<string, string> = {
  High: 'bg-rose-50 text-rose-700 ring-rose-100',
  Medium: 'bg-amber-50 text-amber-700 ring-amber-100',
  Low: 'bg-gray-50 text-gray-500 ring-gray-200',
};

export function PriorityBadge({ priority, t }: { priority: string; t: DealText }) {
  if (!priority) return null;
  return (
    <span className={cn('inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 whitespace-nowrap',
      PRIORITY_STYLES[priority] ?? 'bg-gray-50 text-gray-500 ring-gray-200')}>
      {label(t.priorities, priority)}
    </span>
  );
}

const ACTION_STYLES: Record<ActionState, string> = {
  none: 'text-gray-400',
  overdue: 'text-red-600',
  today: 'text-amber-600',
  upcoming: 'text-gray-600',
  undated: 'text-gray-600',
};

/** "Next action · due date", coloured by whether it is overdue. */
export function NextAction({
  action, date, stage, t, locale, compact = false,
}: { action: string; date: string; stage: string; t: DealText; locale: string; compact?: boolean }) {
  const state = nextActionState(action, date, stage);
  if (state === 'none') return <span className="text-xs text-gray-400">{action ? '' : t.noNextAction}</span>;
  const when = state === 'overdue' ? `${t.actionOverdue} · ${formatDate(date, locale)}`
    : state === 'today' ? t.actionToday
      : state === 'undated' ? t.actionNoDate : formatDate(date, locale);
  return (
    <div className={cn('min-w-0', compact && 'text-xs')}>
      <p className={cn('text-gray-800 truncate', compact ? 'text-xs' : 'text-sm')}>{action}</p>
      <p className={cn('flex items-center gap-1 text-[11px] font-medium', ACTION_STYLES[state])}>
        {state === 'overdue' ? <AlertCircle size={11} /> : <Clock size={11} />} {when}
      </p>
    </div>
  );
}

export function Field({ label: l, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-gray-400 mb-0.5">{l}</p>
      <div className="text-sm font-medium text-gray-900 break-words">{children}</div>
    </div>
  );
}

export function Notice({ notice }: { notice: { ok: boolean; message: string } | null }) {
  if (!notice) return null;
  return (
    <div role={notice.ok ? 'status' : 'alert'}
      className={cn('flex items-start gap-2 text-xs rounded-lg px-3 py-2', notice.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}>
      {!notice.ok && <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />}{notice.message}
    </div>
  );
}

export function OwnerChip({ name, t }: { name: string; t: DealText }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500 min-w-0" title={name || t.noOwner}>
      <span className={cn('w-6 h-6 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0', name ? avatarTone(name) : 'bg-gray-100 text-gray-500')}>
        {name ? initials(name) : '–'}
      </span>
      <span className="truncate">{name || t.noOwner}</span>
    </span>
  );
}
