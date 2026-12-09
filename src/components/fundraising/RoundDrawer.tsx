import { useEffect, useState } from 'react';
import { BadgeCheck, Link2, Pencil, ShieldCheck, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { roundFigures, allocatedPercent, type Conversation, type FundraisingRound } from '../../lib/fundraising';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import ConversationBoard from './ConversationBoard';
import { ConfirmationLine, ConfirmationPill, RaiseBar, RaiseLegend, StatusPill } from './fundraisingUi';
import { money, type FrText } from './fundraisingFormat';

type Tab = 'overview' | 'funds' | 'conversations';
const FUND_TINTS = ['bg-indigo-300', 'bg-emerald-300', 'bg-amber-300', 'bg-sky-300', 'bg-violet-300', 'bg-rose-300', 'bg-teal-300', 'bg-orange-300'];

/**
 * One round in full. Founder: edit the round, manage conversations.
 * Investor: read everything, review/confirm the investment. Every amount is
 * labelled founder-reported or investor-confirmed.
 */
export default function RoundDrawer({ round, t, locale, onClose, onEdit, onReview, onConversations }: {
  round: FundraisingRound; t: FrText; locale: string; onClose: () => void;
  onEdit?: () => void; onReview?: () => void;
  onConversations?: (change: (list: Conversation[]) => Conversation[]) => Promise<void>;
}) {
  const [tab, setTab] = useState<Tab>('overview');
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const f = roundFigures(round);
  const m = (n: number | null) => money(n, round.currency, locale);
  const allocated = allocatedPercent(round.useOfFunds);
  const row = (label: string, value: React.ReactNode, tag?: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-3 py-2 border-b border-gray-50 last:border-0">
      <dt className="text-xs text-gray-500">{label}{tag}</dt>
      <dd className="text-sm font-semibold text-gray-900 tabular-nums text-right">{value}</dd>
    </div>
  );
  const reportedTag = <span className="ml-1.5 text-[10px] font-medium text-indigo-500 bg-indigo-50 rounded-full px-1.5 py-0.5">{t.founderReported}</span>;
  const estimateTag = <span className="ml-1.5 text-[10px] font-medium text-gray-500 bg-gray-100 rounded-full px-1.5 py-0.5">{t.estimate}</span>;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={round.name} className="relative w-full max-w-xl h-full bg-white shadow-2xl flex flex-col animate-[slideIn_.18s_ease-out]">
        <header className="relative overflow-hidden px-5 pt-5 pb-4 border-b border-gray-100 bg-gradient-to-br from-emerald-50 via-white to-sky-50">
          <span aria-hidden className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-emerald-100/60" />
          <div className="relative flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-600">{[round.stage, round.instrument].filter(Boolean).join(' · ')}</p>
              <h2 className="text-xl font-bold text-gray-900 break-words">{round.name}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><StatusPill status={round.status} t={t} /><ConfirmationPill status={round.confirmationStatus} t={t} /></div>
            </div>
            <button onClick={onClose} aria-label={t.close} className="p-1.5 rounded-full text-gray-400 hover:bg-white hover:text-gray-700"><X size={18} /></button>
          </div>
          <div className="relative mt-4">
            <div className="flex items-end justify-between text-sm mb-1.5">
              <span className="font-bold text-gray-900 tabular-nums">{m(f.reported)} <span className="font-medium text-gray-400">/ {m(f.target)}</span></span>
              {f.reportedPct !== null && <span className="text-xs font-semibold text-indigo-600">{t.ofTarget.replace('{pct}', f.reportedPct.toFixed(0))}</span>}
            </div>
            <RaiseBar round={round} t={t} />
            <div className="mt-2"><RaiseLegend t={t} /></div>
          </div>
          <div className="relative mt-4 inline-flex p-1 bg-white/80 rounded-full border border-gray-100" role="tablist">
            {([['overview', t.tabOverview], ['funds', t.tabFunds], ['conversations', `${t.tabConversations} (${round.conversations.length})`]] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn('px-3 py-1.5 rounded-full text-xs font-medium', tab === id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-800')}>{label}</button>
            ))}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {tab === 'overview' && <>
            <section className={cn('rounded-2xl border p-4', round.confirmationStatus === 'Confirmed' ? 'border-emerald-100 bg-emerald-50/50' : 'border-gray-100')}>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-2"><ShieldCheck size={14} />{t.confirmTitle}</p>
              <ConfirmationLine round={round} t={t} locale={locale} />
              {round.confirmationStatus !== 'Confirmed' && round.confirmationStatus !== 'Query Raised' && <p className="mt-1 text-[11px] text-gray-400">{t.awaitingConfirm}</p>}
              {round.confirmationNote && round.confirmationStatus === 'Confirmed' && <p className="mt-2 text-xs text-gray-600">“{round.confirmationNote}”</p>}
              {round.investmentName && <p className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-500"><Link2 size={11} />{t.linkedInvestment.replace('{name}', round.investmentName)}</p>}
            </section>

            <section>
              <h3 className="text-sm font-semibold text-gray-900 mb-1">{t.terms}</h3>
              <dl>
                {row(t.fTarget, m(round.targetRaise), estimateTag)}
                {round.minimumRaise !== null && row(t.fMinimum, m(round.minimumRaise), estimateTag)}
                {row(t.fRaised, m(round.amountRaised), reportedTag)}
                {row(t.investorConfirmed, f.confirmed !== null ? <span className="inline-flex items-center gap-1 text-emerald-700"><BadgeCheck size={13} />{m(f.confirmed)}</span> : '—')}
                {f.softCommitted !== null && row(t.kpiSoft, m(f.softCommitted), estimateTag)}
                {f.pipeline !== null && row(t.kpiPipeline, m(f.pipeline), estimateTag)}
                {round.preMoney !== null && row(t.fPreMoney, m(round.preMoney), reportedTag)}
                {round.valuationCap !== null && row(t.fCap, m(round.valuationCap), reportedTag)}
                {round.discountRate !== null && row(t.fDiscount, `${round.discountRate}%`)}
                {round.leadInvestor && row(t.fLead, round.leadInvestor)}
                {row(t.fCurrency, round.currency || '—')}
              </dl>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-gray-900 mb-1">{t.timeline}</h3>
              <dl>
                {row(t.fOpened, round.openedOn ? formatDate(round.openedOn, locale) : '—')}
                {row(t.fTargetClose, round.targetCloseDate ? formatDate(round.targetCloseDate, locale) : '—')}
                {row(t.fClosed, round.closedOn ? formatDate(round.closedOn, locale) : '—')}
              </dl>
            </section>

            {round.supportingDetails && (
              <section>
                <h3 className="text-sm font-semibold text-gray-900 mb-1.5">{t.fSupporting}</h3>
                <p className="text-sm text-gray-700 whitespace-pre-wrap break-words bg-gray-50 rounded-2xl px-4 py-3">{round.supportingDetails}</p>
              </section>
            )}
          </>}

          {tab === 'funds' && (round.useOfFunds.length === 0 ? <p className="text-sm text-gray-400 text-center py-8">{t.noFunds}</p> : (
            <section>
              <div className="flex h-4 rounded-full overflow-hidden bg-gray-100">
                {round.useOfFunds.map((x, i) => x.percent ? <span key={x.id} className={FUND_TINTS[i % FUND_TINTS.length]} style={{ width: `${Math.min(100, x.percent)}%` }} title={`${x.category} ${x.percent}%`} /> : null)}
              </div>
              <p className="mt-1.5 text-[11px] text-gray-400">{t.fUseTotal.replace('{pct}', String(allocated))}{allocated < 100 && ` · ${t.unallocated}: ${Math.round((100 - allocated) * 10) / 10}%`}</p>
              <ul className="mt-4 space-y-2">
                {round.useOfFunds.map((x, i) => (
                  <li key={x.id} className="flex items-start gap-3 rounded-2xl border border-gray-100 p-3">
                    <span className={cn('mt-1 w-3 h-3 rounded-full shrink-0', FUND_TINTS[i % FUND_TINTS.length])} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900">{x.category}</p>
                      {x.note && <p className="text-xs text-gray-500 mt-0.5">{x.note}</p>}
                    </div>
                    <div className="text-right">
                      {x.percent !== null && <p className="text-sm font-bold text-gray-900 tabular-nums">{x.percent}%</p>}
                      {x.amount !== null && <p className="text-[11px] text-gray-400 tabular-nums">{m(x.amount)}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {tab === 'conversations' && (
            <ConversationBoard conversations={round.conversations} currency={round.currency} editable={!!onConversations} layout="list"
              t={t} locale={locale} onChange={onConversations} />
          )}
        </div>

        <footer className="px-5 py-3.5 border-t border-gray-100 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{t.close}</Button>
          {onEdit && <Button variant="primary" onClick={onEdit}><Pencil size={13} className="mr-1.5" />{t.editRound}</Button>}
          {onReview && <Button variant="primary" onClick={onReview}><ShieldCheck size={13} className="mr-1.5" />{t.invConfirm}</Button>}
        </footer>
      </aside>
    </div>
  );
}
