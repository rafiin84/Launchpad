import { BadgeCheck, CircleDashed, HelpCircle } from 'lucide-react';
import { Pill } from '../reports/reportUi';
import { CONFIRMATION, isConfirmed, roundFigures, type FundraisingRound } from '../../lib/fundraising';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { CONFIRM_TONE, STATUS_TONE, confirmLabel, money, statusLabel, type FrText } from './fundraisingFormat';

export function StatusPill({ status, t }: { status: string; t: FrText }) {
  return <Pill tone={STATUS_TONE[status] ?? 'gray'}>{statusLabel(t, status)}</Pill>;
}

export function ConfirmationPill({ status, t }: { status: string; t: FrText }) {
  return <Pill tone={CONFIRM_TONE[status] ?? 'gray'}>{confirmLabel(t, status)}</Pill>;
}

/**
 * Target progress in three honest layers: investor-confirmed (solid green),
 * founder-reported but unconfirmed (striped indigo), and the rest of the
 * target. A thin mark shows the minimum raise.
 */
export function RaiseBar({ round, t, className }: { round: FundraisingRound; t: FrText; className?: string }) {
  const f = roundFigures(round);
  return (
    <div className={cn('relative h-3 rounded-full bg-gray-100 overflow-hidden', className)} role="img"
      aria-label={`${t.legendReported}: ${f.reportedPct?.toFixed(0) ?? '—'}% · ${t.legendConfirmed}: ${f.confirmedPct?.toFixed(0) ?? '—'}%`}>
      {f.reportedPct !== null && (
        <span className="absolute inset-y-0 left-0 rounded-full bg-[repeating-linear-gradient(135deg,#c7d2fe_0_6px,#e0e7ff_6px_12px)]"
          style={{ width: `${f.reportedPct}%` }} />
      )}
      {f.confirmedPct !== null && <span className="absolute inset-y-0 left-0 rounded-full bg-emerald-400" style={{ width: `${f.confirmedPct}%` }} />}
      {f.minimumPct !== null && f.minimumPct < 100 && (
        <span className="absolute inset-y-0 w-0.5 bg-gray-500/60" style={{ left: `${f.minimumPct}%` }} title={t.legendMinimum} />
      )}
    </div>
  );
}

export function RaiseLegend({ t }: { t: FrText }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
      <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />{t.legendConfirmed}</span>
      <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[repeating-linear-gradient(135deg,#a5b4fc_0_3px,#e0e7ff_3px_6px)]" />{t.legendReported}</span>
      <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gray-200" />{t.legendTarget}</span>
      <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3 bg-gray-500/60" />{t.legendMinimum}</span>
    </div>
  );
}

/** The confirmed-vs-reported line for one round, worded so an estimate can never read as a confirmation. */
export function ConfirmationLine({ round, t, locale }: { round: FundraisingRound; t: FrText; locale: string }) {
  if (isConfirmed(round)) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-emerald-700">
        <BadgeCheck size={14} />{t.investorConfirmed}: <span className="font-semibold tabular-nums">{money(round.confirmedAmount, round.currency, locale)}</span>
        <span className="text-emerald-600/70">· {t.confirmedBy.replace('{name}', round.confirmedBy || '—').replace('{date}', formatDate(round.confirmedOn, locale))}</span>
      </p>
    );
  }
  if (round.confirmationStatus === CONFIRMATION.query) {
    return <p className="flex items-center gap-1.5 text-xs text-amber-700"><HelpCircle size={14} />{t.queryBy.replace('{name}', round.confirmedBy || '—')}{round.confirmationNote && `: “${round.confirmationNote}”`}</p>;
  }
  return <p className="flex items-center gap-1.5 text-xs text-gray-400"><CircleDashed size={14} />{t.notConfirmed}</p>;
}
