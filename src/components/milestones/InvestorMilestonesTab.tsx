import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Info, Plus, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';
import { createMilestoneForCompany, fetchCompanyMilestones, updateMilestoneForCompany, type FounderContext } from '../../services/crmMilestones';
import { fetchRoundsForInvestor } from '../../services/crmFundraising';
import { isPermissionError } from '../../services/crmInvestments';
import { NoFounderContactError } from '../../services/founderLink';
import { MilestoneFieldFullError, emptyMilestoneInput, inputFromMilestone, type Milestone, type MilestoneInput } from '../../lib/milestones';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import LiveBadge from '../relations/LiveBadge';
import MilestonesWorkspace from './MilestonesWorkspace';
import MilestoneDrawer from './MilestoneDrawer';
import MilestoneFormModal from './MilestoneFormModal';
import type { MsText } from './milestonesFormat';
import type { RelText } from '../relations/relationsFormat';

/**
 * The investor's Milestones tab on a company: the company's milestones (read
 * with the investor's own token, refreshed every minute). The investor can add
 * and edit milestones, post progress and attach files — the same Milestones
 * records the founder works on, so both sides see every change — and review
 * and follow up in the drawer.
 */
export default function InvestorMilestonesTab({ founderCompanyId, companyName, user, t, relT, locale }: {
  founderCompanyId: string | null | undefined; companyName: string; user: { name: string; email: string };
  t: MsText; relT: RelText; locale: string;
}) {
  const [items, setItems] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [openId, setOpenId] = useState('');
  const [form, setForm] = useState<null | { m: Milestone | null }>(null);
  const [rounds, setRounds] = useState<Array<{ id: string; name: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!founderCompanyId) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try { setItems(await fetchCompanyMilestones(founderCompanyId)); setLoadedAt(new Date()); if (silent) setError(''); }
    catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [founderCompanyId, t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!founderCompanyId) return;
    void fetchRoundsForInvestor(founderCompanyId).then(rs => setRounds(rs.map(r => ({ id: r.id, name: r.name })))).catch(() => undefined);
  }, [founderCompanyId]);
  useLiveRefresh(() => { if (!saving && !form) void load(true); }, 60_000, !!founderCompanyId);

  const ctx: FounderContext | null = founderCompanyId ? { founderCompanyId, companyName, user } : null;

  async function save(i: MilestoneInput) {
    if (!ctx || !form) return;
    setSaving(true); setFormError('');
    try {
      if (form.m) await updateMilestoneForCompany(form.m, i, ctx); else await createMilestoneForCompany(i, ctx);
      setForm(null); setNotice(t.saved); await load(true);
    } catch (err) {
      setFormError(err instanceof NoFounderContactError ? t.invNoContact : isPermissionError(err) ? t.invNoPermission
        : err instanceof MilestoneFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.saveFailed);
    } finally { setSaving(false); }
  }
  const openForm = (m: Milestone | null) => { setFormError(''); setNotice(''); setForm({ m }); };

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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="flex items-start gap-2 text-xs text-gray-500 flex-1 min-w-0"><Info size={14} className="mt-0.5 shrink-0 text-gray-400" />{t.invScope}</p>
        <Button variant="primary" size="sm" onClick={() => openForm(null)}><Plus size={12} className="mr-1.5" />{t.newMilestone}</Button>
      </div>
      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}
      {items.length === 0 ? <p className="text-sm text-gray-400 text-center py-14 bg-white border border-gray-100 rounded-3xl">{t.invEmpty}</p> : (
        <MilestonesWorkspace milestones={items} role="Investor" t={t} locale={locale} today={today} onOpen={m => setOpenId(m.id)}
          toolbar={<LiveBadge t={relT} at={loadedAt} locale={locale} onRefresh={() => void load(true)} />} />
      )}
      {opened && (
        <MilestoneDrawer m={opened} role="Investor" t={t} locale={locale} today={today} editor={ctx ?? undefined} reviewer={{ name: user.name }}
          reload={() => load(true)} onClose={() => setOpenId('')} onEdit={() => { setOpenId(''); openForm(opened); }} />
      )}
      {form && (
        <MilestoneFormModal initial={form.m ? inputFromMilestone(form.m) : emptyMilestoneInput()} isNew={!form.m} rounds={rounds} today={today}
          saving={saving} error={formError} t={t} onSave={i => void save(i)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );
}
