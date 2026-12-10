import { useMemo } from 'react';
import { ChevronRight, History } from 'lucide-react';
import { cn } from '../../lib/cn';
import { CARD, CardHead } from '../company/companyUi';
import { CompanyLogo } from '../ui/CompanyLogo';
import { formatAmount, roundRank } from '../../lib/investmentCalc';
import { amountsOf, type InvestmentRecord } from '../../services/crmInvestments';
import { StatusBadge } from './investmentUi';
import type { InvText } from './investmentText';

/** Each company's rounds in order, earliest first — a quick read of how a company has been funded. */
export default function RoundHistory({
  investments, language, t, onSelect,
}: {
  investments: InvestmentRecord[];
  language: string;
  t: InvText;
  onSelect: (id: string) => void;
}) {
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; rounds: InvestmentRecord[] }>();
    for (const inv of investments) {
      const key = inv.companyId || inv.companyName || inv.id;
      const g = m.get(key) ?? { name: inv.companyName || '—', rounds: [] };
      g.rounds.push(inv);
      m.set(key, g);
    }
    for (const g of m.values()) {
      g.rounds.sort((a, b) => roundRank(a.round) - roundRank(b.round) || a.investmentDate.localeCompare(b.investmentDate));
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [investments]);

  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="inv-round-history" className={cn(CARD, 'overflow-hidden')}>
      <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-indigo-50 via-white to-sky-50 border-b border-gray-100">
        <CardHead icon={History} tone="bg-white text-indigo-600 ring-1 ring-indigo-100"
          title={t.roundHistoryTitle} sub={t.roundHistoryNote} />
      </div>
      <div className="divide-y divide-gray-100">
        {groups.map(g => (
          <div key={g.name} className="px-5 sm:px-6 py-4 flex flex-col md:flex-row md:items-center gap-3 md:gap-5">
            <div className="flex items-center gap-3 md:w-56 flex-shrink-0 min-w-0">
              <CompanyLogo name={g.name} size={9} className="rounded-xl flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">{g.name}</p>
                <p className="text-[11px] text-gray-400">{t.roundsCount.replace('{n}', String(g.rounds.length))}</p>
              </div>
            </div>
            <ol className="flex flex-wrap items-center gap-y-2">
              {g.rounds.map((r, i) => {
                const funded = amountsOf(r).funded;
                return (
                  <li key={r.id} className="flex items-center">
                    {i > 0 && <ChevronRight size={14} className="mx-1 text-gray-300 flex-shrink-0" aria-hidden />}
                    <button onClick={() => onSelect(r.id)}
                      className="flex items-center gap-2 text-left bg-white ring-1 ring-gray-200 hover:ring-indigo-300 hover:bg-indigo-50/40 rounded-full pl-3 pr-1.5 py-1 transition-colors">
                      <span className="text-xs font-semibold text-gray-800">{r.round || t.roundNone}</span>
                      {funded !== null && funded > 0 && (
                        <span className="text-xs text-gray-500 tabular-nums">{formatAmount(funded, r.currency, locale)}</span>
                      )}
                      <StatusBadge status={r.status} t={t} />
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
