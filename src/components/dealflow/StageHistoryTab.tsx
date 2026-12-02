import { ArrowRight } from 'lucide-react';
import { cn } from '../../lib/cn';
import { stageSpans, type StageChange } from '../../lib/dealPipeline';
import { formatDate } from '../../lib/portfolioFormat';
import { useNameFix } from '../../lib/useNameRenames';
import { StageBadge, type DealText } from './dealUi';
import { stageStyle } from './dealHelpers';

export default function StageHistoryTab({
  history, stages, t, locale,
}: {
  history: StageChange[];
  stages: string[];
  t: DealText;
  locale: string;
}) {
  const fixName = useNameFix();
  const spans = stageSpans(history);
  if (spans.length === 0) return <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl p-5">{t.historyEmpty}</p>;

  // Total days per stage, for the bar — a deal can visit a stage more than once.
  const totals = new Map<string, number>();
  for (const s of spans) totals.set(s.to, (totals.get(s.to) ?? 0) + s.days);
  const totalDays = [...totals.values()].reduce((a, b) => a + b, 0);
  const when = (iso: string) => `${formatDate(iso, locale)} ${new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <section className="xl:col-span-2 bg-white border border-gray-100 rounded-2xl p-5">
        <p className="text-xs text-gray-500 mb-4">{t.historyIntro}</p>
        <ol>
          {[...spans].reverse().map((s, i, arr) => (
            <li key={s.id} className="flex gap-3 pb-5 relative">
              {i < arr.length - 1 && <span aria-hidden className="absolute left-[7px] top-5 bottom-0 w-px bg-gray-100" />}
              <span className={cn('w-[15px] h-[15px] rounded-full border-[3px] border-white ring-1 ring-gray-200 mt-1 flex-shrink-0', stageStyle(s.to, stages).dot)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {s.from === null
                    ? <span className="text-sm font-medium text-gray-900">{t.historyOpened.replace('{stage}', s.to)}</span>
                    : <><StageBadge stage={s.from} stages={stages} /><ArrowRight size={12} className="text-gray-400" /><StageBadge stage={s.to} stages={stages} /></>}
                  <span className={cn('text-[11px] font-medium', s.until ? 'text-gray-500' : 'text-indigo-600')}>
                    {s.until ? t.historyDays.replace('{n}', String(s.days)) : `${t.historyCurrent} · ${t.historyDays.replace('{n}', String(s.days))}`}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1">{when(s.at)}{s.by ? ` · ${fixName(s.by)}` : ''}</p>
                {s.passReason && <p className="text-xs text-gray-600 mt-1">{t.passReason}: <span className="font-medium">{s.passReason}</span></p>}
                {s.note && <p className="text-xs text-gray-600 mt-1 whitespace-pre-line break-words">{s.note}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-white border border-gray-100 rounded-2xl p-5 self-start">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">{t.colDaysInStage}</h3>
        {totalDays > 0 && (
          <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100 mb-4">
            {[...totals.entries()].map(([stage, days]) => (
              <div key={stage} className={stageStyle(stage, stages).dot} style={{ width: `${(days / totalDays) * 100}%` }} title={`${stage}: ${days}`} />
            ))}
          </div>
        )}
        <ul className="space-y-2">
          {stages.filter(s => totals.has(s)).map(stage => (
            <li key={stage} className="flex items-center justify-between gap-2 text-xs">
              <StageBadge stage={stage} stages={stages} />
              <span className="text-gray-600 tabular-nums">{t.historyDays.replace('{n}', String(totals.get(stage) ?? 0))}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
