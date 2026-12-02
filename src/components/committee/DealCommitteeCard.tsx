import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Gavel } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { fetchDecisionsForDeal, type ICMeeting } from '../../services/crmInvestmentCommittee';
import type { AgendaItem } from '../../lib/investmentCommittee';
import { OutcomeBadge } from './icUi';
import { formatDateTime } from './icHelpers';

/** On a Deal Flow deal: every time it went before the committee, read from the meetings' agendas. */
export default function DealCommitteeCard({ dealId }: { dealId: string }) {
  const { t: all, language } = useLanguage();
  const t = all.committee;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const [rows, setRows] = useState<Array<{ meeting: ICMeeting; item: AgendaItem }> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchDecisionsForDeal(dealId).then(r => { if (!cancelled) setRows(r); }).catch(() => { if (!cancelled) setRows(null); });
    return () => { cancelled = true; };
  }, [dealId]);

  // No access to the committee module (or it can't be read): show nothing rather than a broken card.
  if (rows === null) return null;

  return (
    <section className="bg-white border border-gray-100 rounded-2xl p-5">
      <h3 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2"><Gavel size={15} className="text-gray-400" /> {t.dealCardTitle}</h3>
      {rows.length === 0 ? <p className="text-sm text-gray-500">{t.dealCardEmpty}</p> : (
        <ul className="space-y-3">
          {rows.map(({ meeting, item }) => (
            <li key={`${meeting.id}-${item.id}`} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <OutcomeBadge outcome={item.resolution?.outcome ?? null} t={t} />
                <p className="text-xs text-gray-700 mt-1 truncate">{meeting.title}</p>
                <p className="text-[11px] text-gray-400">{meeting.date ? formatDateTime(meeting.date, locale) : t.notScheduled}</p>
              </div>
              <Link to={`/investment-committee/${meeting.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline whitespace-nowrap">
                {t.dealCardOpen} <ArrowRight size={11} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
