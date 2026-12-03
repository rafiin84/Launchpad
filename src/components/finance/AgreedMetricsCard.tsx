import { useCallback, useEffect, useState } from 'react';
import { Check, ListChecks, Pencil } from 'lucide-react';
import { Button } from '../ui/Button';
import { fetchAgreedMetrics, saveAgreedMetrics } from '../../services/crmFinanceReports';
import { isPermissionError } from '../../services/crmInvestments';
import { METRICS, METRIC_GROUPS, type MetricKey } from '../../lib/financeReports';
import { cn } from '../../lib/cn';
import { metricLabel, type FinText } from './financeText';

const GROUP_LABEL = { revenue: 'groupRevenue', profit: 'groupProfit', cash: 'groupCash', growth: 'groupGrowth', team: 'groupTeam' } as const;

/**
 * Which finance metrics this company has agreed to report. Stored on the
 * company's Founder_Companies record (`Agreed_Finance_Metrics`); the founder's
 * Finance Updates form then captures only these, each one required. No
 * agreement = the standard set. Investor-only (edits with the investor's token).
 */
export default function AgreedMetricsCard({ founderCompanyId, t }: { founderCompanyId: string; t: FinText }) {
  const [agreed, setAgreed] = useState<MetricKey[] | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<MetricKey>>(new Set());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { setAgreed(await fetchAgreedMetrics(founderCompanyId)); } catch { setAgreed(null); }
  }, [founderCompanyId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);

  if (agreed === undefined) return <div className="h-20 rounded-3xl bg-white border border-gray-100 animate-pulse" aria-busy="true" />;

  const start = () => { setPicked(new Set(agreed ?? METRICS.map(m => m.key))); setMessage(null); setEditing(true); };
  const toggle = (k: MetricKey) => setPicked(p => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  async function save(keys: MetricKey[] | null) {
    if (keys && keys.length === 0) { setMessage({ ok: false, text: t.agreedPickOne }); return; }
    setSaving(true); setMessage(null);
    try {
      await saveAgreedMetrics(founderCompanyId, keys);
      setAgreed(keys && keys.length ? METRICS.map(m => m.key).filter(k => keys.includes(k)) : null);
      setEditing(false);
      setMessage({ ok: true, text: t.agreedSaved });
    } catch (err) {
      setMessage({ ok: false, text: isPermissionError(err) ? t.agreedNoPermission : t.agreedFailed });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="bg-white border border-gray-100 rounded-3xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-2xl bg-violet-50 text-violet-500 flex items-center justify-center shrink-0"><ListChecks size={17} /></span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900">{t.agreedTitle}</h3>
            <p className="text-[11px] text-gray-400 mt-0.5">{t.agreedNoteInvestor}</p>
          </div>
        </div>
        {!editing && <Button variant="outline" size="sm" onClick={start}><Pencil size={12} className="mr-1.5" />{t.agreedEdit}</Button>}
      </div>

      {!editing ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {agreed ? agreed.map(k => (
            <span key={k} className="text-xs font-medium text-violet-700 bg-violet-50 rounded-full px-2.5 py-1">{metricLabel(t, k)}</span>
          )) : <span className="text-xs text-gray-500 bg-gray-50 rounded-full px-2.5 py-1">{t.agreedStandard}</span>}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {METRIC_GROUPS.map(g => (
              <fieldset key={g.id} className="rounded-2xl border border-gray-100 p-3">
                <legend className="px-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t[GROUP_LABEL[g.id]]}</legend>
                <div className="space-y-1">
                  {g.keys.map(k => {
                    const on = picked.has(k);
                    return (
                      <button key={k} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(k)}
                        className={cn('w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm transition-colors', on ? 'bg-violet-50 text-violet-800' : 'text-gray-500 hover:bg-gray-50')}>
                        <span className={cn('w-4 h-4 rounded-md border flex items-center justify-center shrink-0', on ? 'bg-violet-500 border-violet-500 text-white' : 'border-gray-300')}>
                          {on && <Check size={11} strokeWidth={3} />}
                        </span>
                        {metricLabel(t, k)}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => void save(null)} disabled={saving}>{t.agreedReset}</Button>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={saving}>{t.cancel}</Button>
            <Button variant="primary" size="sm" onClick={() => void save([...picked])} disabled={saving}>{saving ? t.saving : t.agreedSave}</Button>
          </div>
        </div>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className={cn('mt-3 text-xs', message.ok ? 'text-emerald-600' : 'text-red-600')}>{message.text}</p>}
    </section>
  );
}
