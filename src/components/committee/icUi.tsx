import { Lock } from 'lucide-react';
import type { TranslationKeys } from '../../i18n';
import { cn } from '../../lib/cn';
import type { Outcome, VoteOption } from '../../lib/investmentCommittee';
import { label } from '../dealflow/dealHelpers';
import { VOTE_STYLE } from './icHelpers';

export type ICText = TranslationKeys['committee'];

const STATUS: Record<string, string> = {
  Scheduled: 'bg-sky-50 text-sky-700 border-sky-100',
  'In Progress': 'bg-amber-50 text-amber-700 border-amber-100',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  Cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
};
const OUTCOME: Record<Outcome, string> = {
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  conditional: 'bg-teal-50 text-teal-700 border-teal-100',
  rejected: 'bg-rose-50 text-rose-700 border-rose-100',
  deferred: 'bg-amber-50 text-amber-700 border-amber-100',
  abstained: 'bg-gray-100 text-gray-600 border-gray-200',
};

const pill = 'inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap';

export function MeetingStatusBadge({ status, t }: { status: string; t: ICText }) {
  return <span className={cn(pill, STATUS[status] ?? 'bg-gray-50 text-gray-500 border-gray-200')}>{label(t.statuses, status)}</span>;
}

export function OutcomeBadge({ outcome, t }: { outcome: Outcome | null; t: ICText }) {
  if (!outcome) return <span className={cn(pill, 'bg-white text-gray-500 border-gray-200')}>{t.pending}</span>;
  return <span className={cn(pill, OUTCOME[outcome])}>{label(t.outcomes, outcome)}</span>;
}

export function VoteBadge({ vote, t }: { vote: VoteOption; t: ICText }) {
  return (
    <span className={cn(pill, 'bg-white text-gray-700 border-gray-200')}>
      <span className={cn('w-1.5 h-1.5 rounded-full', VOTE_STYLE[vote].dot)} />{label(t.voteOptions, vote)}
    </span>
  );
}

export function ConfidentialBadge({ t }: { t: ICText }) {
  return <span className={cn(pill, 'bg-violet-50 text-violet-700 border-violet-100')}><Lock size={10} /> {t.confidential}</span>;
}

export function Restricted({ t }: { t: ICText }) {
  return (
    <p className="flex items-center gap-2 text-xs text-violet-700 bg-violet-50 border border-violet-100 rounded-xl px-3 py-2.5">
      <Lock size={13} /> {t.restricted}
    </p>
  );
}

export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-gray-100 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
