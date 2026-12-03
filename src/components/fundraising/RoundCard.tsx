import { CalendarClock, ChevronRight, MessagesSquare } from 'lucide-react';
import { daysBetween, isOpen, roundFigures, type FundraisingRound } from '../../lib/fundraising';
import { formatDate } from '../../lib/portfolioFormat';
import { ConfirmationLine, RaiseBar, StatusPill } from './fundraisingUi';
import { money, type FrText } from './fundraisingFormat';

const today = () => new Date().toISOString().slice(0, 10);

/** One round at a glance: status, raise progress (confirmed vs reported), target close and conversations. */
export default function RoundCard({ round, t, locale, onOpen, action }: {
  round: FundraisingRound; t: FrText; locale: string; onOpen: () => void; action?: React.ReactNode;
}) {
  const f = roundFigures(round);
  const days = isOpen(round) ? daysBetween(today(), round.targetCloseDate) : null;
  const active = round.conversations.filter(c => c.stage !== 'Passed').length;
  return (
    <article className="bg-white border border-gray-100 rounded-3xl p-5 hover:border-gray-200 hover:shadow-sm transition-all">
      <button type="button" onClick={onOpen} className="w-full text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-bold text-gray-900 truncate">{round.name}</p>
            <p className="mt-0.5 flex flex-wrap gap-1.5 text-[11px]">
              {round.stage && <span className="font-medium text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">{round.stage}</span>}
              {round.instrument && <span className="font-medium text-gray-600 bg-gray-100 rounded-full px-2 py-0.5">{round.instrument}</span>}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0"><StatusPill status={round.status} t={t} /><ChevronRight size={16} className="text-gray-300" /></div>
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] text-gray-400">{t.legendReported}</p>
            <p className="text-xl font-bold text-gray-900 tabular-nums">{money(f.reported, round.currency, locale)}
              <span className="text-sm font-medium text-gray-400"> / {money(f.target, round.currency, locale)}</span></p>
          </div>
          {f.reportedPct !== null && <p className="text-xs font-semibold text-indigo-600">{t.ofTarget.replace('{pct}', f.reportedPct.toFixed(0))}</p>}
        </div>
        <RaiseBar round={round} t={t} className="mt-2" />
        <div className="mt-3"><ConfirmationLine round={round} t={t} locale={locale} /></div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
          {round.status === 'Closed' && round.closedOn ? <span>{t.closedOnLabel.replace('{date}', formatDate(round.closedOn, locale))}</span>
            : days !== null && <span className={days < 0 ? 'text-amber-700 inline-flex items-center gap-1' : 'inline-flex items-center gap-1'}><CalendarClock size={11} />{days >= 0 ? t.daysLeft.replace('{n}', String(days)) : t.daysOver.replace('{n}', String(-days))}</span>}
          {active > 0 && <span className="inline-flex items-center gap-1"><MessagesSquare size={11} />{t.convCount.replace('{n}', String(active))}</span>}
          {round.leadInvestor && <span>{t.fLead}: {round.leadInvestor}</span>}
        </div>
      </button>
      {action && <div className="mt-4 pt-3 border-t border-gray-50 flex justify-end">{action}</div>}
    </article>
  );
}
