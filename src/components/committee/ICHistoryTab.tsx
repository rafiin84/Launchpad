import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/cn';
import { verifyHistory, type HistoryEntry } from '../../lib/investmentCommittee';
import { label } from '../dealflow/dealHelpers';
import { Section, type ICText } from './icUi';
import { formatDateTime } from './icHelpers';

export default function ICHistoryTab({
  history, restrictedItemIds, t, locale,
}: {
  history: HistoryEntry[];
  /** Items whose details the viewer may not see — their entries show the type only. */
  restrictedItemIds: Set<string>;
  t: ICText;
  locale: string;
}) {
  const [check, setCheck] = useState<{ ok: boolean; brokenAt: number | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    verifyHistory(history).then(r => { if (!cancelled) setCheck(r); }).catch(() => { if (!cancelled) setCheck({ ok: false, brokenAt: null }); });
    return () => { cancelled = true; };
  }, [history]);

  return (
    <Section title={t.tabHistory}>
      <p className="text-xs text-gray-500 mb-3">{t.historyIntro}</p>
      {check === null ? <p className="text-xs text-gray-400 mb-3">{t.verifying}</p> : check.ok ? (
        <p className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2 mb-4">
          <ShieldCheck size={14} /> {t.verified.replace('{n}', String(history.length))}
        </p>
      ) : (
        <p role="alert" className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2 mb-4">
          <ShieldAlert size={14} /> {t.broken.replace('{n}', String(check.brokenAt ?? '?'))}
        </p>
      )}
      {history.length === 0 ? <p className="text-sm text-gray-500">{t.historyEmpty}</p> : (
        <ol className="space-y-0">
          {[...history].reverse().map(h => {
            const hidden = !!h.itemId && restrictedItemIds.has(h.itemId);
            const broken = check && !check.ok && check.brokenAt !== null && h.seq >= check.brokenAt;
            return (
              <li key={`${h.seq}-${h.hash}`} className={cn('flex gap-3 py-2.5 border-b border-gray-50 last:border-0', broken && 'bg-red-50/50')}>
                <span className="text-[10px] font-mono text-gray-400 w-8 flex-shrink-0 pt-0.5">#{h.seq}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-900">
                    <span className="font-medium">{label(t.historyTypes, h.type)}</span>
                    {!hidden && h.summary && <span className="text-gray-600"> — {h.summary}</span>}
                  </p>
                  {!hidden && h.type === 'amendment' && typeof h.data.text === 'string' && <p className="text-xs text-gray-600 whitespace-pre-line break-words">{h.data.text}</p>}
                  {!hidden && h.type === 'vote' && typeof h.data.rationale === 'string' && h.data.rationale && <p className="text-xs text-gray-500 break-words">{h.data.rationale}</p>}
                  <p className="text-[11px] text-gray-400">{formatDateTime(h.at, locale)} · {h.by}</p>
                </div>
                <span className="hidden sm:block text-[10px] font-mono text-gray-300 flex-shrink-0 pt-0.5" title={h.hash}>{h.hash.slice(0, 8)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}
