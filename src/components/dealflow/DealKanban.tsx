import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { daysSince } from '../../lib/dealPipeline';
import { formatAmount, sumByCurrency } from '../../lib/investmentCalc';
import { dealCompanyName, type PipelineDeal } from '../../services/crmDealPipeline';
import { NextAction, OwnerChip, PriorityBadge, type DealText } from './dealUi';
import { stageStyle } from './dealHelpers';

const DRAG_TYPE = 'application/x-deal-id';

export default function DealKanban({
  deals, columns, allStages, canEdit, t, locale, onOpen, onMove,
}: {
  deals: PipelineDeal[];
  columns: string[];
  allStages: string[];
  canEdit: boolean;
  t: DealText;
  locale: string;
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

  return (
    <div>
      {canEdit && <p className="text-[11px] text-gray-400 mb-2 hidden md:block">{t.dragHint}</p>}
      <div className="flex gap-3 overflow-x-auto pb-3 -mx-1 px-1 snap-x">
        {columns.map(stage => {
          const items = deals.filter(d => d.stage === stage);
          const st = stageStyle(stage, allStages);
          const totals = sumByCurrency(items, d => d.expectedAmount);
          const isOver = overStage === stage && dragId !== null;
          return (
            <section key={stage} aria-label={stage}
              onDragOver={canEdit ? e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverStage(stage); } : undefined}
              onDragLeave={canEdit ? () => setOverStage(prev => (prev === stage ? null : prev)) : undefined}
              onDrop={canEdit ? e => drop(stage, e) : undefined}
              className={cn('w-72 flex-shrink-0 snap-start rounded-2xl border flex flex-col max-h-[calc(100vh-15rem)] min-h-[12rem] transition-colors',
                isOver ? 'border-indigo-300 bg-indigo-50/60' : 'border-gray-100 bg-gray-100/40')}>
              <header className="px-3 pt-3 pb-2">
                <div className="flex items-center gap-2">
                  <span className={cn('w-2 h-2 rounded-full', st.dot)} />
                  <h3 className="text-sm font-semibold text-gray-800 truncate flex-1">{stage}</h3>
                  <span className={cn('text-[11px] font-semibold px-1.5 py-0.5 rounded-md', st.tint, st.text)}>{items.length}</span>
                </div>
                {totals.length > 0 && (
                  <p className="text-[11px] text-gray-400 mt-1 tabular-nums truncate">
                    {totals.map(x => formatAmount(x.amount, x.currency, locale)).join(' · ')}
                  </p>
                )}
              </header>
              <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-2">
                {items.length === 0 && (
                  <p className="text-xs text-gray-400 text-center py-6 border border-dashed border-gray-200 rounded-xl">{t.columnEmpty}</p>
                )}
                {items.map(d => {
                  const days = daysSince(d.stageChangedOn || d.createdTime);
                  return (
                    <article key={d.id}
                      draggable={canEdit}
                      onDragStart={e => { e.dataTransfer.setData(DRAG_TYPE, d.id); e.dataTransfer.effectAllowed = 'move'; setDragId(d.id); }}
                      onDragEnd={() => { setDragId(null); setOverStage(null); }}
                      onClick={() => onOpen(d.id)}
                      onKeyDown={e => { if (e.key === 'Enter') onOpen(d.id); }}
                      tabIndex={0}
                      className={cn('bg-white border border-gray-100 rounded-xl p-3 shadow-sm hover:shadow-md hover:border-gray-200 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-200',
                        canEdit && 'active:cursor-grabbing', dragId === d.id && 'opacity-50')}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{d.name || dealCompanyName(d)}</p>
                          <p className="text-[11px] text-gray-400 truncate flex items-center gap-1">
                            <Building2 size={10} className="flex-shrink-0" /> {dealCompanyName(d)}
                          </p>
                        </div>
                        <PriorityBadge priority={d.priority} t={t} />
                      </div>
                      <div className="flex items-baseline justify-between gap-2 mt-2">
                        <p className="text-sm font-bold text-gray-900 tabular-nums">{formatAmount(d.expectedAmount, d.currency, locale)}</p>
                        {d.probability !== null && <p className="text-[11px] text-gray-400 tabular-nums">{d.probability}%</p>}
                      </div>
                      <div className="mt-2 pt-2 border-t border-gray-50">
                        <NextAction action={d.nextAction} date={d.nextActionDate} stage={d.stage} t={t} locale={locale} compact />
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-2">
                        <OwnerChip name={d.ownerName} t={t} />
                        {days !== null && <span className="text-[10px] text-gray-400 whitespace-nowrap">{t.daysInStage.replace('{n}', String(days))}</span>}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
