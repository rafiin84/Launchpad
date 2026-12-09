import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AlertCircle, Building2, ChevronRight, Flag, Plus, RefreshCw, Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { createMilestone, fetchFounderMilestones, updateMilestone, type FounderContext } from '../services/crmMilestones';
import { fetchMyRounds } from '../services/crmFundraising';
import { isPermissionError } from '../services/crmInvestments';
import { findCompanyRecordIdForEmail } from '../services/founderCompanyLookup';
import { MilestoneFieldFullError, daysUntil, emptyMilestoneInput, inputFromMilestone, summarize, type Milestone, type MilestoneInput } from '../lib/milestones';
import { formatDate } from '../lib/portfolioFormat';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import MilestonesWorkspace from '../components/milestones/MilestonesWorkspace';
import MilestoneDrawer from '../components/milestones/MilestoneDrawer';
import MilestoneFormModal from '../components/milestones/MilestoneFormModal';
import { ProgressRing } from '../components/milestones/milestonesUi';
import { catLabel, categoryMeta } from '../components/milestones/milestonesFormat';
import LiveBadge from '../components/relations/LiveBadge';
import { cn } from '../lib/cn';

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Milestones — the founder's goals page over the `Milestones` module (see
 * crmMilestones.ts). Founders only; investors see the same records on a
 * company's Milestones tab, where they review and follow up.
 */
export default function Milestones() {
  const { isInvestor, isFounder } = useAuth();
  if (isInvestor || !isFounder) return <Navigate to="/" replace />;
  return <MilestonesPage />;
}

function MilestonesPage() {
  const { t: all, language } = useLanguage();
  const t = all.milestonesHub;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser, zohoEmail, portalSession, founderCompanyName } = useAuth();
  const { setPageTitle } = usePageTitle();
  const userEmail = zohoEmail || portalSession?.email || currentUser.email || '';
  useEffect(() => { setPageTitle(t.title, t.intro); }, [setPageTitle, t.title, t.intro]);

  const [companyLookup, setCompanyLookup] = useState<string | null | undefined>(undefined);
  const companyId = userEmail ? companyLookup : null;
  useEffect(() => {
    if (!userEmail) return;
    let cancelled = false;
    void findCompanyRecordIdForEmail(userEmail).then(id => { if (!cancelled) setCompanyLookup(id); });
    return () => { cancelled = true; };
  }, [userEmail]);

  const [items, setItems] = useState<Milestone[]>([]);
  const [rounds, setRounds] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [form, setForm] = useState<null | { m: Milestone | null }>(null);
  const [openId, setOpenId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!companyId) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try { setItems(await fetchFounderMilestones(companyId)); setLoadedAt(new Date()); if (silent) setError(''); }
    catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [companyId, t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void fetchMyRounds().then(rs => setRounds(rs.map(r => ({ id: r.id, name: r.name })))).catch(() => undefined); }, []);
  useLiveRefresh(() => { if (!saving && !form) void load(true); }, 60_000, !!companyId);

  const today = loadedAt ? loadedAt.toISOString().slice(0, 10) : todayIso();
  const s = useMemo(() => summarize(items, today), [items, today]);
  const ctx: FounderContext | null = companyId ? { founderCompanyId: companyId, companyName: founderCompanyName || currentUser.name, user: { name: currentUser.name, email: userEmail } } : null;
  const opened = items.find(m => m.id === openId) ?? null;

  async function save(i: MilestoneInput) {
    if (!ctx || !form) return;
    setSaving(true); setFormError('');
    try {
      if (form.m) await updateMilestone(form.m, i, ctx); else await createMilestone(i, ctx);
      setForm(null); setNotice(t.saved); await load(true);
    } catch (err) {
      setFormError(isPermissionError(err) ? t.noPermission : err instanceof MilestoneFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.saveFailed);
    } finally { setSaving(false); }
  }

  if (companyId === undefined || (loading && !error)) {
    return <div className="space-y-4" aria-busy="true" aria-label={t.loading}><div className="h-48 rounded-3xl bg-gradient-to-br from-indigo-50 to-emerald-50 animate-pulse" /><div className="h-80 bg-white border border-gray-100 rounded-3xl animate-pulse" /></div>;
  }
  if (companyId === null) {
    return (
      <div className="max-w-lg mx-auto text-center py-16">
        <span className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-400 inline-flex items-center justify-center mb-4"><Building2 size={24} /></span>
        <p className="text-base font-semibold text-gray-900">{t.noProfileTitle}</p>
        <p className="text-sm text-gray-500 mt-1">{t.noProfile}</p>
        <Link to="/company" className="inline-flex items-center gap-1.5 mt-5 text-sm font-medium bg-gray-900 text-white px-4 py-2 rounded-full hover:bg-gray-800">{t.openCompany}<ChevronRight size={14} /></Link>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-8 text-center">
        <AlertCircle size={22} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }

  const openNew = () => { setFormError(''); setNotice(''); setForm({ m: null }); };
  const next = s.next;
  const nextDays = next ? daysUntil(next.targetDate, today) : null;
  const nextMeta = next ? categoryMeta(next.category) : null;

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-6 sm:p-7">
        <span aria-hidden className="absolute -top-16 -right-14 w-56 h-56 rounded-full bg-indigo-100/50" />
        <svg aria-hidden viewBox="0 0 220 90" className="absolute right-6 bottom-3 w-64 h-24 opacity-60 hidden lg:block" fill="none">
          <path d="M6 80 C50 78 60 50 100 48 S150 20 214 10" stroke="#c7d2fe" strokeWidth="3" strokeDasharray="6 6" strokeLinecap="round" />
          <circle cx="40" cy="74" r="6" fill="#a7f3d0" /><circle cx="100" cy="48" r="6" fill="#a5b4fc" /><circle cx="160" cy="24" r="6" fill="#fde68a" />
          <path d="M206 2 v18 M206 2 l12 5 l-12 5" stroke="#34d399" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {items.length === 0 ? (
          <div className="relative max-w-xl">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-full px-2.5 py-1 bg-indigo-100 text-indigo-700"><Flag size={12} />{t.title}</span>
            <h2 className="mt-3 text-2xl font-bold text-gray-900">{t.heroEmpty}</h2>
            <p className="mt-1.5 text-sm text-gray-600">{t.heroEmptySub}</p>
            <Button variant="primary" className="mt-5" onClick={openNew}><Plus size={14} className="mr-1.5" />{t.newMilestone}</Button>
          </div>
        ) : (
          <div className="relative grid gap-6 lg:grid-cols-[auto_1fr_20rem] lg:items-center">
            <ProgressRing value={s.avgProgress} size={112} stroke={10} label={t.overall} />
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-full px-2.5 py-1 bg-indigo-100 text-indigo-700"><Flag size={12} />{t.overall}</span>
              <h2 className="mt-2 text-2xl font-bold text-gray-900">{t.heroTitle.replace('{done}', String(s.completed)).replace('{total}', String(s.total))}</h2>
              <Button variant="primary" className="mt-4" onClick={openNew}><Plus size={14} className="mr-1.5" />{t.newMilestone}</Button>
            </div>
            {next && nextMeta && (
              <button type="button" onClick={() => setOpenId(next.id)} className="text-left bg-white/85 backdrop-blur border border-white rounded-2xl p-4 shadow-sm hover:shadow">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500"><Target size={12} />{t.nextUp}</p>
                <div className="mt-2 flex items-start gap-2.5">
                  <span className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', nextMeta.tile)}><nextMeta.icon size={16} /></span>
                  <div className="min-w-0"><p className="text-sm font-bold text-gray-900 break-words">{next.title}</p><p className="text-[11px] text-gray-500">{catLabel(t, next.category)} · {formatDate(next.targetDate, locale)}</p></div>
                </div>
                <p className={cn('mt-2 text-xs font-semibold', nextDays !== null && nextDays <= 14 ? 'text-amber-700' : 'text-indigo-600')}>{nextDays === 0 ? t.nextToday : t.nextIn.replace('{n}', String(nextDays ?? '—'))}</p>
              </button>
            )}
          </div>
        )}
      </section>

      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}

      {items.length > 0 && (
        <MilestonesWorkspace milestones={items} role="Founder" t={t} locale={locale} today={today} onOpen={m => setOpenId(m.id)}
          toolbar={<LiveBadge t={all.relations} at={loadedAt} locale={locale} onRefresh={() => void load(true)} />} />
      )}

      {opened && ctx && (
        <MilestoneDrawer m={opened} role="Founder" t={t} locale={locale} today={today} founder={ctx} reload={() => load(true)}
          onClose={() => setOpenId('')} onEdit={() => { setOpenId(''); setFormError(''); setForm({ m: opened }); }} />
      )}
      {form && (
        <MilestoneFormModal initial={form.m ? inputFromMilestone(form.m) : emptyMilestoneInput()} isNew={!form.m} rounds={rounds} today={today}
          saving={saving} error={formError} t={t} onSave={i => void save(i)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );
}
