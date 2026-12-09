import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AlertCircle, BellDot, Building2, CalendarDays, ChevronRight, ClipboardList, Hourglass, Mail, Megaphone, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { createFounderItem, fetchFounderItems, fetchTeam, type ItemInput } from '../services/crmInvestorRelations';
import { isPermissionError } from '../services/crmInvestments';
import { findCompanyRecordIdForEmail } from '../services/founderCompanyLookup';
import { RelationsFieldFullError, awaiting, isClosed, isRequest, isUnread, nextMeeting, time, type ItemType, type RelationItem, type TeamContact } from '../lib/investorRelations';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import RelationsWorkspace from '../components/relations/RelationsWorkspace';
import ComposeModal from '../components/relations/ComposeModal';
import TeamPanel from '../components/relations/TeamPanel';
import LiveBadge from '../components/relations/LiveBadge';
import { formatWhen } from '../components/relations/relationsFormat';

/**
 * Investor Relations — the founder's shared space with the investor team, over
 * the `Investor_Relations` module (see crmInvestorRelations.ts). Founders only.
 * Shows only this company's items and the team the investors chose to show.
 */
export default function InvestorRelations() {
  const { isInvestor, isFounder } = useAuth();
  if (isInvestor || !isFounder) return <Navigate to="/" replace />;
  return <InvestorRelationsPage />;
}

function InvestorRelationsPage() {
  const { t: all, language } = useLanguage();
  const t = all.relations;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser, zohoEmail, portalSession, founderCompanyName } = useAuth();
  const { setPageTitle } = usePageTitle();
  const userEmail = zohoEmail || portalSession?.email || currentUser.email || '';
  const user = useMemo(() => ({ name: currentUser.name, email: userEmail }), [currentUser.name, userEmail]);

  useEffect(() => { setPageTitle(t.title, t.intro); }, [setPageTitle, t.title, t.intro]);

  const [companyLookup, setCompanyLookup] = useState<string | null | undefined>(undefined);
  const companyId = userEmail ? companyLookup : null;
  useEffect(() => {
    if (!userEmail) return;
    let cancelled = false;
    void findCompanyRecordIdForEmail(userEmail).then(id => { if (!cancelled) setCompanyLookup(id); });
    return () => { cancelled = true; };
  }, [userEmail]);

  const [items, setItems] = useState<RelationItem[]>([]);
  const [team, setTeam] = useState<TeamContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [compose, setCompose] = useState<ItemType | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!companyId) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try {
      const [list, people] = await Promise.all([fetchFounderItems(companyId), fetchTeam(companyId).catch(() => [] as TeamContact[])]);
      setItems(list); setTeam(people); setLoadedAt(new Date());
      if (silent) setError('');
    } catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [companyId, t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => { if (!saving && !compose) void load(true); }, 60_000, !!companyId);

  // "Now" is the moment the data was read, so the figures stay consistent with what's on screen.
  const stats = useMemo(() => {
    const nowMs = loadedAt?.getTime() ?? 0;
    const now = new Date(nowMs).toISOString();
    const lastUpdate = items.filter(i => i.type === 'Update' && i.authorRole === 'Founder').sort((a, b) => time(b.createdTime) - time(a.createdTime))[0];
    return {
      awaiting: items.filter(i => awaiting(i, 'Founder')).length,
      unread: items.filter(i => isUnread(i, 'Founder')).length,
      openRequests: items.filter(i => isRequest(i) && !isClosed(i)).length,
      meeting: nextMeeting(items, now),
      lastUpdateDays: lastUpdate ? Math.max(0, Math.floor((nowMs - time(lastUpdate.createdTime)) / 86400000)) : null,
    };
  }, [items, loadedAt]);

  async function send(input: ItemInput) {
    if (!companyId) return;
    setSaving(true); setFormError('');
    try {
      await createFounderItem(input, { founderCompanyId: companyId, companyName: founderCompanyName || currentUser.name, author: user });
      setCompose(null); setNotice(t.sent);
      await load(true);
    } catch (err) {
      setFormError(isPermissionError(err) ? t.noPermission : err instanceof RelationsFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.sendFailed);
    } finally { setSaving(false); }
  }

  if (companyId === undefined || (loading && !error)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
        <div className="h-44 rounded-3xl bg-gradient-to-br from-indigo-50 to-emerald-50 animate-pulse" />
        <div className="h-96 bg-white border border-gray-100 rounded-3xl animate-pulse" />
      </div>
    );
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

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-6 sm:p-7">
        <span aria-hidden className="absolute -top-16 -right-14 w-56 h-56 rounded-full bg-indigo-100/60" />
        <span aria-hidden className="absolute bottom-[-3.5rem] right-48 w-28 h-28 rounded-full bg-emerald-100/70" />
        <svg aria-hidden viewBox="0 0 160 100" className="absolute right-8 top-6 w-44 h-28 opacity-70 hidden lg:block">
          <rect x="6" y="10" width="86" height="46" rx="14" fill="#e0e7ff" /><path d="M24 56 l-4 16 l18 -16" fill="#e0e7ff" />
          <rect x="66" y="40" width="86" height="46" rx="14" fill="#d1fae5" /><path d="M136 86 l4 12 l-18 -12" fill="#d1fae5" />
          <circle cx="30" cy="33" r="4" fill="#a5b4fc" /><circle cx="48" cy="33" r="4" fill="#a5b4fc" /><circle cx="66" cy="33" r="4" fill="#a5b4fc" />
          <path d="M84 58 h50 M84 68 h34" stroke="#6ee7b7" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-full px-2.5 py-1 bg-indigo-100 text-indigo-700"><ShieldCheck size={12} />{t.title}</span>
          <h2 className="mt-3 text-2xl font-bold text-gray-900">{founderCompanyName || t.title}</h2>
          <p className="mt-1 text-sm text-gray-600">{t.privacyNote}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => { setFormError(''); setCompose('Update'); }}><Megaphone size={14} className="mr-1.5" />{t.sendUpdate}</Button>
            <Button variant="outline" className="bg-white/70" onClick={() => { setFormError(''); setCompose('Message'); }}><Mail size={14} className="mr-1.5" />{t.newMessage}</Button>
          </div>
        </div>
        <div className="relative mt-6 grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <Stat icon={Hourglass} tone="bg-amber-100 text-amber-700" label={t.statAwaiting} value={String(stats.awaiting)} />
          <Stat icon={BellDot} tone="bg-indigo-100 text-indigo-600" label={t.statUnread} value={String(stats.unread)} />
          <Stat icon={ClipboardList} tone="bg-rose-100 text-rose-600" label={t.statOpenRequests} value={String(stats.openRequests)} />
          <Stat icon={CalendarDays} tone="bg-emerald-100 text-emerald-600" label={t.statNextMeeting} value={stats.meeting ? formatWhen(stats.meeting.meetingStart, locale) : t.none} small />
          <Stat icon={Megaphone} tone="bg-violet-100 text-violet-600" label={t.statLastUpdate} value={stats.lastUpdateDays === null ? t.notYet : stats.lastUpdateDays === 0 ? t.today : t.daysAgo.replace('{n}', String(stats.lastUpdateDays))} small />
        </div>
      </section>

      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}

      <div className="grid gap-5 xl:grid-cols-[1fr_20rem]">
        <RelationsWorkspace role="Founder" items={items} t={t} locale={locale} user={user} companyName={founderCompanyName}
          reload={() => load(true)} toolbar={<LiveBadge t={t} at={loadedAt} locale={locale} onRefresh={() => void load(true)} />} />
        <TeamPanel team={team} t={t} />
      </div>

      {compose && (
        <ComposeModal role="Founder" initialType={compose} saving={saving} error={formError} t={t}
          onSend={i => void send(i)} onClose={() => { if (!saving) setCompose(null); }} />
      )}
    </div>
  );
}

function Stat({ icon: Icon, tone, label, value, small }: { icon: typeof Mail; tone: string; label: string; value: string; small?: boolean }) {
  return (
    <div className="bg-white/80 backdrop-blur border border-white rounded-2xl px-3.5 py-3 min-w-0">
      <div className="flex items-center gap-2">
        <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${tone}`}><Icon size={13} /></span>
        <p className="text-[11px] text-gray-500 truncate">{label}</p>
      </div>
      <p className={`mt-1.5 font-bold text-gray-900 tabular-nums truncate ${small ? 'text-sm' : 'text-xl'}`}>{value}</p>
    </div>
  );
}
