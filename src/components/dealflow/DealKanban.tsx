import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { cn } from '../../lib/cn';
import { daysSince, nextActionState } from '../../lib/dealPipeline';
import { compactTotal } from '../../lib/dealBoard';
import { formatAmount, sumByCurrency } from '../../lib/investmentCalc';
import { dealCompanyName, type PipelineDeal } from '../../services/crmDealPipeline';
import { CompanyLogo } from '../ui/CompanyLogo';
import { NextAction, OwnerChip, PriorityBadge, type DealText } from './dealUi';
import { stageStyle } from './dealHelpers';

const DRAG_TYPE = 'application/x-deal-id';

/**
 * The pipeline as columns, one per stage (CRM picklist order): each column shows
 * its total per currency, deal count and overdue next actions; each card the
 * company, amount, probability, next action, owner and days in stage. Dropping a
 * card on another column asks for the stage change (onMove) — it never moves the
 * deal by itself.
 */
export default function DealKanban({
  deals, columns, allStages, canEdit, t, locale, filtersActive = false, websiteFor, onOpen, onMove,
}: {
  deals: PipelineDeal[];
  columns: string[];
  allStages: string[];
  canEdit: boolean;
  t: DealText;
  locale: string;
  filtersActive?: boolean;
  websiteFor?: (companyId: string) => string | undefined;
  onOpen: (id: string) => void;
  onMove: (deal: PipelineDeal, to: string) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);

  function drop(stage: string, e: React.DragEvent) {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_TYPE) || dragId;
    setOverStage(null); setDragId(null);
    const deal = deals.find(d => d.id === id);
    if (deal && deal.stage !== stage) onMove(deal, stage);
  }

  function card(d: PipelineDeal) {
    const company = dealCompanyName(d);
    const title = d.name && d.name !== company ? d.name : '';
    const days = daysSince(d.stageChangedOn || d.createdTime);
    return (
      <article key={d.id}
        draggable={canEdit}
        onDragStart={e => { e.dataTransfer.setData(DRAG_TYPE, d.id); e.dataTransfer.effectAllowed = 'move'; setDragId(d.id); }}
        onDragEnd={() => { setDragId(null); setOverStage(null); }}
        onClick={() => onOpen(d.id)}
        onKeyDown={e => { if (e.key === 'Enter') onOpen(d.id); }}
        tabIndex={0}
        aria-label={d.name || company}
        className={cn('group bg-white rounded-2xl p-4 cursor-pointer transition-all ring-1 ring-gray-100',
          'shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_16px_-8px_rgba(16,24,40,0.10)] hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-12px_rgba(16,24,40,0.18)] hover:-translate-y-px',
          'focus:outline-none focus:ring-2 focus:ring-indigo-200', canEdit && 'active:cursor-grabbing', dragId === d.id && 'opacity-40')}>
        <div className="flex items-center gap-2.5">
          <CompanyLogo name={company || '?'} website={websiteFor?.(d.companyId)} size={8} className="rounded-lg" />
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-semibold text-gray-900 truncate group-hover:text-indigo-600">{company || d.name || '—'}</p>
            {title && <p className="text-[11px] text-gray-400 truncate" title={title}>{title}</p>}
          </div>
          <PriorityBadge priority={d.priority} t={t} />
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <p className={cn('text-lg font-bold tabular-nums tracking-tight', d.expectedAmount === null ? 'text-gray-300' : 'text-gray-900')}>
            {formatAmount(d.expectedAmount, d.currency, locale)}
          </p>
          {d.probability !== null && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-600 tabular-nums">
              <span className="w-10 h-1 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full bg-indigo-300 rounded-full" style={{ width: `${Math.min(100, Math.max(0, d.probability))}%` }} /></span>
              {d.probability}%
            </span>
          )}
        </div>

        <div className="mt-3 rounded-xl bg-gray-50 px-3 py-2">
          <NextAction action={d.nextAction} date={d.nextActionDate} stage={d.stage} t={t} locale={locale} compact />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <OwnerChip name={d.ownerName} t={t} />
          {days !== null && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-500 bg-gray-50 ring-1 ring-gray-100 rounded-full px-2 py-0.5 whitespace-nowrap">
              <CalendarClock size={10} /> {t.daysInStage.replace('{n}', String(days))}
            </span>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="no-scrollbar overflow-x-auto pb-3 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="flex gap-4 min-w-max items-start">
        {columns.map(stage => {
          const items = deals.filter(d => d.stage === stage);
          const st = stageStyle(stage, allStages);
          const totals = sumByCurrency(items, d => d.expectedAmount);
          const overdue = items.filter(d => nextActionState(d.nextAction, d.nextActionDate, d.stage) === 'overdue').length;
          const isOver = overStage === stage && dragId !== null;
          return (
            <section key={stage} aria-label={stage}
              onDragOver={canEdit ? e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverStage(stage); } : undefined}
              onDragLeave={canEdit ? () => setOverStage(prev => (prev === stage ? null : prev)) : undefined}
              onDrop={canEdit ? e => drop(stage, e) : undefined}
              className={cn('w-[18.5rem] shrink-0 rounded-3xl ring-1 flex flex-col max-h-[calc(100vh-17rem)] min-h-[20rem] transition-colors',
                'shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_12px_30px_-22px_rgba(16,24,40,0.25)]',
                isOver ? 'bg-indigo-50/70 ring-indigo-200' : 'bg-gray-50/90 ring-gray-100')}>
              <header className="px-4 pt-4 pb-3 text-center border-b border-gray-200/70">
                <h3 className="flex items-center justify-center gap-2 text-base font-bold tracking-tight text-gray-900 min-w-0" title={stage}>
                  <span className={cn('w-2 h-2 rounded-full flex-shrink-0', st.dot)} /><span className="truncate">{stage}</span>
                </h3>
                <p className="mt-1 flex items-baseline justify-center gap-1.5 min-w-0">
                  <span className="text-xs font-medium text-gray-500">{t.dfTotal}</span>
                  <span className={cn('text-sm font-bold tabular-nums truncate', totals.length ? 'text-gray-900' : 'text-gray-300')}>
                    {totals.length ? compactTotal(totals, locale) : '—'}
                  </span>
                </p>
                <div className="mt-2 flex items-center justify-center gap-1.5">
                  <span title={`${items.length}`} className="min-w-6 h-6 px-1 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{items.length}</span>
                  <span title={t.sumOverdue}
                    className={cn('min-w-6 h-6 px-1 rounded-full text-[10px] font-semibold text-white flex items-center justify-center tabular-nums', overdue ? 'bg-rose-500' : 'bg-gray-900')}>{overdue}</span>
                </div>
              </header>
              <div className="no-scrollbar flex-1 overflow-y-auto p-3 space-y-3">
                {items.length === 0 && (
                  <p className="text-xs text-gray-400 text-center py-10 rounded-2xl border border-dashed border-gray-200">{filtersActive ? t.noMatches : t.columnEmpty}</p>
                )}
                {items.map(card)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
