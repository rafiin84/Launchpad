import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, CalendarClock, CheckCircle2, Clock, Gavel, Hourglass, Loader2, Lock, MapPin, Plus, RefreshCw, Scale, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { cn } from '../lib/cn';
import {
  createMeeting, fetchICAccess, fetchICOptions, fetchMeetings, isICPermissionError, type ICMeeting, type ICOptions, type MeetingInput,
} from '../services/crmInvestmentCommittee';
import { fetchCrmUserDirectory, type CrmUserLite } from '../services/zohoApi';
import { APPROVAL_RULES, CommitteeFieldFullError, MEETING_STATUSES, type CommitteeMember } from '../lib/investmentCommittee';
import MeetingFormModal from '../components/committee/MeetingFormModal';
import { ConfidentialBadge, MeetingStatusBadge } from '../components/committee/icUi';
import { formatDateTime } from '../components/committee/icHelpers';
import { initials, label } from '../components/dealflow/dealHelpers';
import { CARD } from '../components/company/companyUi';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';

type Tab = 'upcoming' | 'past' | 'all';

/** Upcoming = not completed/cancelled and not in the past (a meeting with no date counts as upcoming). */
function isUpcoming(m: ICMeeting, now: number): boolean {
  if (m.status === 'Completed' || m.status === 'Cancelled') return false;
  return !m.date || new Date(m.date).getTime() >= now - 12 * 3_600_000;
}

function CommitteePage() {
  const { t: all, language } = useLanguage();
  const t = all.committee;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();

  useEffect(() => {
    setPageTitle(t.title, t.intro);
    return () => setPageTitle(null);
  }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  const [meetings, setMeetings] = useState<ICMeeting[]>([]);
  const [options, setOptions] = useState<ICOptions>({ statuses: [...MEETING_STATUSES], rules: [...APPROVAL_RULES] });
  const [access, setAccess] = useState<{ canCreate: boolean | null; canEdit: boolean | null }>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('upcoming');
  // Fixed for the page's lifetime so upcoming/past don't shift between renders.
  const [now] = useState(() => Date.now());
  const [form, setForm] = useState<{ input: MeetingInput; members: CommitteeMember[]; users: CrmUserLite[] } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const canCreate = access.canCreate !== false;

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [list, opts, acc] = await Promise.all([fetchMeetings(), fetchICOptions(), fetchICAccess()]);
      setMeetings(list); setOptions(opts); setAccess(acc);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [t.loadFailed]);

  useEffect(() => { void load(); }, [load]);

  const byDate = useMemo(() => [...meetings].sort((a, b) => (b.date || '').localeCompare(a.date || '')), [meetings]);
  // The standing committee is the most recent meeting's member list.
  const standing = byDate.find(m => m.members.length > 0)?.members ?? [];

  const summary = useMemo(() => {
    const yearAgo = now - 365 * 86_400_000;
    const items = meetings.flatMap(m => m.agenda);
    const decidedSince = items.filter(i => i.resolution && new Date(i.resolution.decidedAt).getTime() >= yearAgo);
    return {
      upcoming: meetings.filter(m => isUpcoming(m, now)).length,
      pending: meetings.filter(m => m.status !== 'Cancelled').flatMap(m => m.agenda).filter(i => !i.resolution).length,
      approved: decidedSince.filter(i => i.resolution?.outcome === 'approved' || i.resolution?.outcome === 'conditional').length,
      deferred: items.filter(i => i.resolution?.outcome === 'deferred' || i.resolution?.outcome === 'conditional').length,
    };
  }, [meetings, now]);

  const visible = useMemo(() => {
    const list = tab === 'all' ? byDate : byDate.filter(m => (tab === 'upcoming') === isUpcoming(m, now));
    // Upcoming reads soonest first.
    return tab === 'upcoming' ? [...list].reverse() : list;
  }, [byDate, tab, now]);

  async function openNew() {
    setPreparing(true); setFormError('');
    const users = await fetchCrmUserDirectory().catch(() => [] as CrmUserLite[]);
    setPreparing(false);
    setForm({
      input: { title: '', date: '', status: options.statuses[0] ?? 'Scheduled', location: '', link: '', quorum: '', rule: options.rules[0] ?? 'Simple Majority', confidential: true },
      members: standing.map(m => ({ ...m, attendance: 'unknown' as const })),
      users,
    });
  }

  async function save(input: MeetingInput, members: CommitteeMember[] | null) {
    setSaving(true); setFormError('');
    try {
      const id = await createMeeting(input, members ?? [], { name: currentUser.name, email: currentUser.email });
      setForm(null);
      navigate(`/investment-committee/${id}`);
    } catch (err) {
      setFormError(err instanceof CommitteeFieldFullError ? t.fieldFull
        : isICPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.actionFailed);
    } finally {
      setSaving(false);
    }
  }

  // The soonest upcoming meeting (one with no date sorts last).
  const next = useMemo(() => meetings.filter(m => isUpcoming(m, now))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))[0] ?? null, [meetings, now]);

  const tiles = [
    { label: t.sumUpcoming, sub: t.sumUpcomingSub, value: summary.upcoming, icon: CalendarClock },
    { label: t.sumPending, sub: t.sumPendingSub, value: summary.pending, icon: Hourglass, amber: true },
    { label: t.sumApproved, sub: t.sumApprovedSub, value: summary.approved, icon: CheckCircle2, amber: true },
    { label: t.sumDeferred, sub: t.sumDeferredSub, value: summary.deferred, icon: Gavel },
  ];

  /** "Today" / "Tomorrow" / "In 3 days" for a future meeting. */
  function relative(iso: string): string {
    const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const n = Math.round((day(d) - day(new Date(now))) / 86_400_000);
    return n <= 0 ? t.relToday : n === 1 ? t.relTomorrow : t.relInDays.replace('{n}', String(n));
  }

  const avatars = (members: CommitteeMember[], max: number, dark = false) => (
    <div className="flex -space-x-1.5">
      {members.slice(0, max).map(x => (
        <span key={x.email} title={x.name}
          className={cn('w-7 h-7 rounded-full text-[10px] font-bold flex items-center justify-center ring-2',
            dark ? 'bg-fuchsia-200/20 text-fuchsia-100 ring-[#2c1842]' : 'bg-fuchsia-50 text-fuchsia-700 ring-white')}>{initials(x.name)}</span>
      ))}
      {members.length > max && (
        <span className={cn('w-7 h-7 rounded-full text-[10px] font-bold flex items-center justify-center ring-2',
          dark ? 'bg-white/10 text-white/70 ring-[#2c1842]' : 'bg-gray-100 text-gray-500 ring-white')}>+{members.length - max}</span>
      )}
    </div>
  );

  return (
    <div className="relative w-full px-4 sm:px-6 lg:px-8 pt-4 pb-12">
      {/* Soft fuchsia / amber wash behind the top of the page. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(60%_80%_at_15%_0%,rgba(245,208,254,0.4),transparent_70%),radial-gradient(50%_70%_at_85%_10%,rgba(253,230,138,0.32),transparent_70%)]" />

      <div className="relative">
        {/* ── Heading row ─────────────────────────────────────────────────── */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-4 px-1">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-amber-400 text-white flex items-center justify-center shadow-sm flex-shrink-0">
            <Gavel size={20} />
          </span>
          <div className="min-w-0 basis-full order-last sm:order-none sm:basis-auto sm:flex-1">
            <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
            <p className="mt-0.5 text-xs text-gray-500 line-clamp-2 lg:truncate">{t.intro}</p>
          </div>
          {canCreate && (
            <button type="button" onClick={() => void openNew()} disabled={preparing || loading}
              className="ml-auto sm:ml-0 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-gray-900 px-3.5 py-1.5 rounded-full hover:bg-gray-800 transition-colors disabled:opacity-60">
              {preparing ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}{t.scheduleMeeting}
            </button>
          )}
          <div className="hidden md:flex items-center gap-2"><HeaderActions /></div>
        </div>

        {!loading && !error && access.canEdit === false && (
          <p role="status" className="flex items-center gap-2 text-xs text-gray-500 mb-4 px-1"><Lock size={12} /> {t.readOnlyNote}</p>
        )}

        {loading && (
          <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-5 h-64 rounded-3xl bg-gradient-to-br from-[#1e1230] to-[#4b2259] opacity-80 animate-pulse" />
              <div className="xl:col-span-7 grid grid-cols-2 gap-4">{[0, 1, 2, 3].map(i => <div key={i} className="h-32 rounded-3xl bg-white ring-1 ring-gray-100 animate-pulse" />)}</div>
            </div>
            <div className="grid md:grid-cols-2 gap-4">{[0, 1].map(i => <div key={i} className={cn(CARD, 'h-44 animate-pulse')} />)}</div>
          </div>
        )}

        {!loading && error && (
          <div role="alert" className={cn(CARD, 'p-8 text-center')}>
            <span className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center"><AlertCircle size={20} /></span>
            <p className="mt-3 text-sm font-semibold text-gray-900">{t.loadFailed}</p>
            <p className="text-xs text-gray-500 mt-1 break-words">{error}</p>
            <button onClick={() => void load()} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-gray-900 hover:bg-gray-800 px-4 py-2 rounded-full">
              <RefreshCw size={12} /> {t.retry}
            </button>
          </div>
        )}

        {!loading && !error && meetings.length === 0 && (
          <div className={cn(CARD, 'text-center py-16 px-6')}>
            <span className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-fuchsia-50 to-amber-50 ring-1 ring-fuchsia-100 text-fuchsia-500 flex items-center justify-center"><Gavel size={22} /></span>
            <p className="mt-4 text-sm font-semibold text-gray-900">{t.emptyTitle}</p>
            <p className="text-xs text-gray-500 mt-1 mb-5 max-w-md mx-auto">{t.emptyDesc}</p>
            {canCreate && <Button variant="primary" onClick={() => void openNew()} disabled={preparing}><Plus size={14} className="mr-1.5" /> {t.scheduleMeeting}</Button>}
          </div>
        )}

        {!loading && !error && meetings.length > 0 && (
          <div className="space-y-5">
            {/* ── Headline: the next meeting + the committee's numbers ────── */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {heroCard()}
              <div className="xl:col-span-7 grid grid-cols-2 gap-4">
                {tiles.map(tile => (
                  <div key={tile.label} className={cn('rounded-3xl ring-1 p-5 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)] min-w-0',
                    tile.amber ? 'bg-gradient-to-br from-amber-100/80 to-white ring-amber-100' : 'bg-gradient-to-br from-fuchsia-100/70 to-white ring-fuchsia-100')}>
                    <span className={cn('w-9 h-9 rounded-xl bg-white flex items-center justify-center', tile.amber ? 'text-amber-600' : 'text-fuchsia-600')}><tile.icon size={15} /></span>
                    <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight text-gray-900">{tile.value}</p>
                    <p className="mt-0.5 text-sm font-semibold text-gray-800 truncate">{tile.label}</p>
                    <p className="text-[11px] text-gray-600/70 truncate">{tile.sub}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-5">
              <section aria-labelledby="ic-meetings" className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3 px-1">
                  <h2 id="ic-meetings" className="text-sm font-bold text-gray-900">{t.meetingsTitle}</h2>
                  <div className="inline-flex items-center gap-1 p-1 bg-white rounded-full ring-1 ring-gray-100 shadow-[0_10px_30px_-24px_rgba(16,24,40,0.3)]" role="tablist">
                    {(['upcoming', 'past', 'all'] as const).map(x => (
                      <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)}
                        className={cn('px-3.5 py-1.5 rounded-full text-xs font-medium transition-all',
                          tab === x ? 'bg-gray-900 text-white shadow-sm' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50')}>
                        {x === 'upcoming' ? t.tabUpcoming : x === 'past' ? t.tabPast : t.tabAll}
                      </button>
                    ))}
                  </div>
                </div>
                {visible.length === 0 ? (
                  <p className={cn(CARD, 'text-sm text-gray-500 text-center py-10')}>{t.noMatches}</p>
                ) : (
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {visible.map(m => <li key={m.id}>{meetingCard(m)}</li>)}
                  </ul>
                )}
              </section>

              <aside className={cn(CARD, 'self-start overflow-hidden')}>
                <div className="px-5 py-4 bg-gradient-to-r from-fuchsia-50 via-white to-amber-50 border-b border-gray-100">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-white text-fuchsia-600 ring-1 ring-fuchsia-100 flex items-center justify-center"><Users size={15} /></span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-gray-900">{t.standingCommittee}</h3>
                      <p className="text-[11px] text-gray-500">{t.standingNote}</p>
                    </div>
                  </div>
                </div>
                <div className="p-4">
                  {standing.length === 0 ? <p className="text-sm text-gray-500 px-1">{t.noMembers}</p> : (
                    <ul className="space-y-1">
                      {standing.map(m => (
                        <li key={m.email} className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-gray-50">
                          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-fuchsia-100 to-amber-100 text-fuchsia-700 text-[11px] font-bold flex items-center justify-center flex-shrink-0">{initials(m.name)}</span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-gray-900 truncate">{m.name}</p>
                            <p className="text-[11px] text-gray-400 truncate">{m.email}</p>
                          </div>
                          <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 whitespace-nowrap',
                            m.role === 'Chair' ? 'bg-amber-50 text-amber-700 ring-amber-100' : m.voting ? 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-100' : 'bg-gray-50 text-gray-500 ring-gray-200')}>
                            {label(t.roles, m.role)}{m.voting ? '' : ` · ${t.nonVotingBadge}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </aside>
            </div>
          </div>
        )}
      </div>

      {form && (
        <MeetingFormModal mode="add" initial={form.input} initialMembers={form.members} options={options} users={form.users}
          saving={saving} error={formError} t={t} onSave={(i, m) => void save(i, m)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );

  /** Dark hero: the next meeting, or a prompt to schedule one. */
  function heroCard() {
    const d = next?.date ? new Date(next.date) : null;
    return (
      <section className="xl:col-span-5 relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1e1230] via-[#2c1842] to-[#4b2259] text-white p-6 shadow-[0_20px_40px_-24px_rgba(74,4,78,0.7)]">
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-fuchsia-400/25 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-amber-300/20 blur-3xl" aria-hidden />
        <div className="relative flex flex-col h-full">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-fuchsia-300/15 text-fuchsia-200 flex items-center justify-center"><CalendarClock size={15} /></span>
            <p className="text-sm font-medium text-gray-300">{t.heroNext}</p>
            {d && <span className="ml-auto text-[11px] font-semibold text-amber-100 bg-amber-300/15 ring-1 ring-amber-200/20 rounded-full px-2.5 py-0.5">{relative(next!.date)}</span>}
          </div>

          {next ? (
            <>
              <p className="mt-4 text-3xl sm:text-4xl font-bold tracking-tight">
                {d ? d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }) : t.notScheduled}
              </p>
              <p className="mt-1 text-base font-semibold text-fuchsia-100 truncate">{next.title || '—'}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-300">
                {d && <span className="inline-flex items-center gap-1.5"><Clock size={12} />{d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>}
                {next.location && <span className="inline-flex items-center gap-1.5 min-w-0"><MapPin size={12} /><span className="truncate">{next.location}</span></span>}
                <span className="inline-flex items-center gap-1.5"><Scale size={12} />{label(t.rules, next.rule)}</span>
                {next.confidential && <span className="inline-flex items-center gap-1.5"><Lock size={12} />{t.confidential}</span>}
              </div>

              <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center gap-4">
                <div className="min-w-0">
                  <p className="text-base font-bold tabular-nums">{next.agenda.length}</p>
                  <p className="text-[11px] text-gray-400">{t.colItems}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-base font-bold tabular-nums">{next.members.length}</p>
                  <p className="text-[11px] text-gray-400">{t.colMembers}</p>
                </div>
                {next.members.length > 0 && avatars(next.members, 5, true)}
                <button type="button" onClick={() => navigate(`/investment-committee/${next.id}`)}
                  className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-gray-900 bg-white hover:bg-fuchsia-50 px-4 py-2 rounded-full transition-colors">
                  {t.openMeetingFull}<ArrowUpRight size={13} />
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-4 text-2xl font-bold tracking-tight">{t.heroNoneTitle}</p>
              <p className="mt-1 text-sm text-gray-400">{t.heroNoneDesc}</p>
              {canCreate && (
                <button type="button" onClick={() => void openNew()} disabled={preparing}
                  className="mt-6 self-start inline-flex items-center gap-1.5 text-xs font-semibold text-gray-900 bg-white hover:bg-fuchsia-50 px-4 py-2 rounded-full transition-colors disabled:opacity-60">
                  {preparing ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}{t.scheduleMeeting}
                </button>
              )}
            </>
          )}
        </div>
      </section>
    );
  }

  /** One meeting as a card: date block, status, where/when, agenda progress, members. */
  function meetingCard(m: ICMeeting) {
    const decided = m.agenda.filter(i => i.resolution).length;
    const pct = m.agenda.length ? Math.round((decided / m.agenda.length) * 100) : 0;
    const d = m.date ? new Date(m.date) : null;
    return (
      <button type="button" onClick={() => navigate(`/investment-committee/${m.id}`)}
        className={cn(CARD, 'group w-full h-full text-left p-5 flex flex-col transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-22px_rgba(74,4,78,0.4)] hover:ring-fuchsia-200')}>
        <div className="flex items-start gap-3">
          <div className="w-14 flex-shrink-0 text-center rounded-2xl bg-gradient-to-br from-fuchsia-50 to-amber-50 ring-1 ring-fuchsia-100 py-1.5">
            <p className="text-[10px] font-bold uppercase text-fuchsia-600">{d ? d.toLocaleDateString(locale, { month: 'short' }) : '—'}</p>
            <p className="text-xl font-bold text-gray-900 leading-tight">{d ? d.getDate() : '·'}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-gray-900 truncate group-hover:text-fuchsia-700">{m.title || '—'}</p>
            <p className="text-[11px] text-gray-500 mt-0.5 truncate">
              {d ? formatDateTime(m.date, locale) : t.notScheduled}{m.location ? ` · ${m.location}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <MeetingStatusBadge status={m.status} t={t} />
              {m.confidential && <ConfidentialBadge t={t} />}
              {m.minutesFinalized && <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-50 text-gray-600 border border-gray-200"><Lock size={10} /> {t.finalized}</span>}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-gray-50/80 ring-1 ring-gray-100 p-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-gray-800">{t.itemsCount.replace('{n}', String(m.agenda.length))}</span>
            <span className="text-gray-500">{t.decidedCount.replace('{d}', String(decided)).replace('{n}', String(m.agenda.length))}</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-white ring-1 ring-gray-100 overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-amber-400" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="mt-auto pt-4">
          <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {m.members.length > 0 ? avatars(m.members, 4) : <span className="text-[11px] text-gray-400">{t.noMembers}</span>}
              <span className="text-[11px] text-gray-500 truncate">{label(t.rules, m.rule)}</span>
            </div>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-fuchsia-600 whitespace-nowrap">
              {t.openMeeting}<ArrowUpRight size={12} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>
        </div>
      </button>
    );
  }
}

// Investor-side only: reviewers and founders never see committee material.
export default function InvestmentCommittee() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <CommitteePage />;
}
