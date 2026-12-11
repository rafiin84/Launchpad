import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '../../lib/cn';
import { daysSince, priorityRank } from '../../lib/dealPipeline';
import { formatAmount } from '../../lib/investmentCalc';
import { formatDate } from '../../lib/portfolioFormat';
import { dealCompanyName, type PipelineDeal } from '../../services/crmDealPipeline';
import { CompanyLogo } from '../ui/CompanyLogo';
import { NextAction, OwnerChip, PriorityBadge, StageBadge, type DealText } from './dealUi';
import { TABLE_HEAD } from '../ui/tones';

type SortKey = 'deal' | 'stage' | 'priority' | 'owner' | 'amount' | 'close' | 'next' | 'days' | 'updated';

export default function DealList({
  deals, stages, t, locale, heading, websiteFor, onOpen,
}: {
  deals: PipelineDeal[];
  stages: string[];
  t: DealText;
  locale: string;
  /** Card title with the row count; omitted = just the table. */
  heading?: string;
  websiteFor?: (companyId: string) => string | undefined;
  onOpen: (id: string) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'updated', dir: -1 });

  const sorted = useMemo(() => {
    // Blanks always sink to the bottom, whichever way the column is sorted.
    const blankLast = (a: string | number | null, b: string | number | null, dir: number) => {
      const ea = a === null || a === '', eb = b === null || b === '';
      if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
      return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))) * dir;
    };
    const value = (d: PipelineDeal): string | number | null => {
      switch (sort.key) {
        case 'deal': return (d.name || dealCompanyName(d)).toLowerCase();
        case 'stage': return stages.indexOf(d.stage);
        case 'priority': return priorityRank(d.priority);
        case 'owner': return d.ownerName.toLowerCase();
        case 'amount': return d.expectedAmount;
        case 'close': return d.expectedCloseDate;
        case 'next': return d.nextAction ? d.nextActionDate || '9999' : null;
        case 'days': return daysSince(d.stageChangedOn || d.createdTime);
        case 'updated': return d.modifiedTime;
      }
    };
    return [...deals].sort((a, b) => blankLast(value(a), value(b), sort.dir));
  }, [deals, sort, stages]);

  const header = (key: SortKey, text: string, className = '') => (
    <th scope="col" className={cn('px-3 py-3 font-semibold whitespace-nowrap', className)}
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort(prev => ({ key, dir: prev.key === key ? (prev.dir === 1 ? -1 : 1) : 1 }))}
        className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-gray-700">
        {text}
        {sort.key === key && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </button>
    </th>
  );

  return (
    <section className="bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] overflow-hidden">
      {heading && (
        <header className="px-5 sm:px-6 py-3.5 border-b border-gray-100 flex items-center gap-3">
          <h2 className="text-base font-bold text-gray-900">{heading}</h2>
          <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{deals.length}</span>
        </header>
      )}
      <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[68rem]">
        <thead>
          <tr className={'text-left text-[11px] text-gray-500 ' + TABLE_HEAD}>
            {header('deal', t.colDeal, 'pl-5 sm:pl-6')}
            {header('stage', t.colStage)}
            {header('priority', t.colPriority)}
            {header('owner', t.colOwner)}
            {header('amount', t.colAmount)}
            {header('close', t.colClose)}
            {header('next', t.colNextAction)}
            {header('days', t.colDaysInStage)}
            <th scope="col" className="px-3 py-3 pr-5 sm:pr-6 font-semibold uppercase tracking-wide whitespace-nowrap">{t.colSource}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(d => {
            const days = daysSince(d.stageChangedOn || d.createdTime);
            return (
              <tr key={d.id} onClick={() => onOpen(d.id)} className="group border-t border-gray-100 cursor-pointer hover:bg-gray-50/70 transition-colors">
                <td className="pl-5 sm:pl-6 px-3 py-3 max-w-[18rem]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CompanyLogo name={dealCompanyName(d) || d.name || '?'} website={websiteFor?.(d.companyId)} size={8} className="rounded-lg" />
                    <div className="min-w-0">
                      <button onClick={e => { e.stopPropagation(); onOpen(d.id); }} className="text-left font-semibold text-gray-900 group-hover:text-indigo-600 truncate block max-w-full">
                        {d.name || dealCompanyName(d)}
                      </button>
                      <span className="block text-[11px] text-gray-400 truncate">{dealCompanyName(d)}</span>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3"><StageBadge stage={d.stage} stages={stages} /></td>
                <td className="px-3 py-3"><PriorityBadge priority={d.priority} t={t} /></td>
                <td className="px-3 py-3 max-w-[10rem]"><OwnerChip name={d.ownerName} t={t} /></td>
                <td className="px-3 py-3 tabular-nums whitespace-nowrap">
                  <span className="text-gray-900 font-bold">{formatAmount(d.expectedAmount, d.currency, locale)}</span>
                  {d.probability !== null && <span className="block text-[11px] text-gray-400">{d.probability}%</span>}
                </td>
                <td className="px-3 py-3 text-gray-600 whitespace-nowrap">{formatDate(d.expectedCloseDate, locale)}</td>
                <td className="px-3 py-3 max-w-[16rem]"><NextAction action={d.nextAction} date={d.nextActionDate} stage={d.stage} t={t} locale={locale} /></td>
                <td className="px-3 py-3 text-gray-600 tabular-nums">{days ?? '—'}</td>
                <td className="px-3 py-3 pr-5 sm:pr-6 text-gray-500 whitespace-nowrap">{d.source || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </section>
  );
}
