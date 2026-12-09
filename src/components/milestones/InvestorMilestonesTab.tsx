import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Info, RefreshCw } from 'lucide-react';
import { fetchCompanyMilestones } from '../../services/crmMilestones';
import type { Milestone } from '../../lib/milestones';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import LiveBadge from '../relations/LiveBadge';
import MilestonesWorkspace from './MilestonesWorkspace';
import MilestoneDrawer from './MilestoneDrawer';
import type { MsText } from './milestonesFormat';
import type { RelText } from '../relations/relationsFormat';

/**
 * The investor's Milestones tab on a company: the founder's milestones (read
 * with the investor's own token, refreshed every minute), with review and
 * follow-up in the drawer. Investors never edit the milestone itself.
 */
export default function InvestorMilestonesTab({ founderCompanyId, reviewerName, t, relT, locale }: {
  founderCompanyId: string | null | undefined; reviewerName: string; t: MsText; relT: RelText; locale: string;
}) {
  const [items, setItems] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [openId, setOpenId] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!founderCompanyId) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try { setItems(await fetchCompanyMilestones(founderCompanyId)); setLoadedAt(new Date()); if (silent) setError(''); }
    catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [founderCompanyId, t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => void load(true), 60_000, !!founderCompanyId);

  if (founderCompanyId === undefined || loading) return <div className="h-64 bg-white border border-gray-100 rounded-3xl animate-pulse" aria-busy="true" aria-label={t.loading} />;
  if (founderCompanyId === null) return <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl px-4 py-3">{t.invEmpty}</p>;
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-6 text-center">
        <AlertCircle size={20} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }
  const today = (loadedAt ?? new Date(0)).toISOString().slice(0, 10);
  const opened = items.find(m => m.id === openId) ?? null;
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-xs text-gray-500"><Info size={14} className="mt-0.5 shrink-0 text-gray-400" />{t.invScope}</p>
      {items.length === 0 ? <p className="text-sm text-gray-400 text-center py-14 bg-white border border-gray-100 rounded-3xl">{t.invEmpty}</p> : (
        <MilestonesWorkspace milestones={items} role="Investor" t={t} locale={locale} today={today} onOpen={m => setOpenId(m.id)}
          toolbar={<LiveBadge t={relT} at={loadedAt} locale={locale} onRefresh={() => void load(true)} />} />
      )}
      {opened && <MilestoneDrawer m={opened} role="Investor" t={t} locale={locale} today={today} reviewer={{ name: reviewerName }} reload={() => load(true)} onClose={() => setOpenId('')} />}
    </div>
  );
}
