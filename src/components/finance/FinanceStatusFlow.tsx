import { CheckCircle2, Eye, FilePen, MessageSquareWarning, Send, type LucideIcon } from 'lucide-react';
import { STATUS, STATUS_ORDER } from '../../lib/financeReports';
import { cn } from '../../lib/cn';
import { statusDesc, statusText, type FinText } from './financeText';

const ICON: Record<string, LucideIcon> = {
  [STATUS.draft]: FilePen, [STATUS.submitted]: Send, [STATUS.underReview]: Eye,
  [STATUS.approved]: CheckCircle2, [STATUS.needsChanges]: MessageSquareWarning,
};
const CHIP: Record<string, { on: string; icon: string }> = {
  [STATUS.draft]: { on: 'border-gray-300 bg-gray-50', icon: 'bg-gray-100 text-gray-500' },
  [STATUS.submitted]: { on: 'border-indigo-200 bg-indigo-50/60', icon: 'bg-indigo-100 text-indigo-500' },
  [STATUS.underReview]: { on: 'border-sky-200 bg-sky-50/60', icon: 'bg-sky-100 text-sky-600' },
  [STATUS.approved]: { on: 'border-emerald-200 bg-emerald-50/60', icon: 'bg-emerald-100 text-emerald-600' },
  [STATUS.needsChanges]: { on: 'border-rose-200 bg-rose-50/60', icon: 'bg-rose-100 text-rose-500' },
};

/**
 * The five review states as a row of cards, each with how many periods sit in
 * it now. Clicking one filters the report list (clicking it again clears).
 */
export function StatusFlow({ t, counts, active, onPick }: {
  t: FinText; counts: Record<string, number>; active: string; onPick: (status: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5" role="group" aria-label={t.flowTitle}>
      {STATUS_ORDER.map((s, i) => {
        const Icon = ICON[s];
        const on = active === s;
        return (
          <button key={s} type="button" onClick={() => onPick(on ? '' : s)} aria-pressed={on}
            className={cn('relative text-left rounded-2xl border p-3.5 transition-all hover:shadow-sm', on ? CHIP[s].on : 'border-gray-100 bg-white hover:border-gray-200')}>
            {i < 3 && <span aria-hidden className="hidden lg:block absolute top-1/2 -right-2 w-1.5 h-px bg-gray-200" />}
            <div className="flex items-center justify-between gap-2">
              <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center', CHIP[s].icon)}><Icon size={15} /></span>
              <span className="text-xl font-bold text-gray-900 tabular-nums">{counts[s] ?? 0}</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-gray-900">{statusText(t, s)}</p>
            <p className="text-[11px] text-gray-400 leading-snug mt-0.5">{statusDesc(t, s)}</p>
          </button>
        );
      })}
    </div>
  );
}

/** Where one version stands: Draft → Submitted → Under Review → Accepted / Changes Requested. */
export function ReportProgress({ t, status }: { t: FinText; status: string }) {
  const last = status === STATUS.needsChanges ? STATUS.needsChanges : STATUS.approved;
  const steps = [STATUS.draft, STATUS.submitted, STATUS.underReview, last];
  const at = steps.indexOf(status as (typeof steps)[number]);
  return (
    <ol className="flex items-start" aria-label={t.flowTitle}>
      {steps.map((s, i) => {
        const Icon = ICON[s];
        const reached = i <= at;
        const current = i === at;
        return (
          <li key={s} className="flex-1 flex flex-col items-center text-center relative">
            {i > 0 && <span aria-hidden className={cn('absolute top-4 right-1/2 w-full h-0.5', reached ? 'bg-gradient-to-r from-indigo-200 to-violet-200' : 'bg-gray-100')} />}
            <span className={cn('relative w-8 h-8 rounded-full flex items-center justify-center ring-4 ring-white',
              reached ? CHIP[s].icon : 'bg-gray-50 text-gray-300', current && 'shadow-sm')}>
              <Icon size={14} />
            </span>
            <span className={cn('mt-1.5 text-[11px] leading-tight', current ? 'font-semibold text-gray-900' : reached ? 'text-gray-600' : 'text-gray-300')}>{statusText(t, s)}</span>
          </li>
        );
      })}
    </ol>
  );
}
