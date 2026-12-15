import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, CalendarClock, CheckCircle2, Clock, Gavel, Hourglass, Loader2, Lock, MapPin, Plus, RefreshCw, Scale, Users, Video } from 'lucide-react';
import type { AgendaItem, Outcome } from '../lib/investmentCommittee';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { cn } from '../lib/cn';
import {
  createMeeting, fetchICAccess, fetchICOptions, fetchMeetings, isICPermissionError, type ICMeeting, type ICOptions, type MeetingInput,
} from '../services/crmInvestmentCommittee';
import { fetchCrmUserDirectory, type CrmUserLite } from '../services/zohoApi';
import { APPROVAL_RULES, CommitteeFieldFullError, MEETING_STATUSES, OUTCOMES, eligibleVoters, quorum, votingMembers, type CommitteeMember } from '../lib/investmentCommittee';
import MeetingFormModal from '../components/committee/MeetingFormModal';
import { initials, label } from '../components/dealflow/dealHelpers';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { CTA_PRIMARY, CTA_SECONDARY } from '../components/ui/cta';
import { tileTone } from '../components/ui/tones';

type Tab = 'upcoming' | 'past' | 'all';

/** Outcome colours: the decisions bar, the docket's agenda chips and their dots. */
const OUTCOME_TONE: Record<Outcome, { bar: string; chip: string }> = {
  approved: { bar: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
  conditional: { bar: 'bg-teal-400', chip: 'bg-teal-50 text-teal-700 ring-teal-100' },
  rejected: { bar: 'bg-rose-400', chip: 'bg-rose-50 text-rose-700 ring-rose-100' },
  deferred: { bar: 'bg-amber-400', chip: 'bg-amber-50 text-amber-800 ring-amber-100' },
  abstained: { bar: 'bg-stone-400', chip: 'bg-stone-100 text-stone-600 ring-stone-200' },
};
/** Meeting status → the dot on the docket rail. */
const STATUS_DOT: Record<string, string> = {
  Scheduled: 'bg-amber-400 ring-amber-100', 'In Progress': 'bg-orange-500 ring-orange-100',
  Completed: 'bg-emerald-500 ring-emerald-100', Cancelled: 'bg-stone-300 ring-stone-100',
};
/** Member avatars: the theme's pastel tones in turn. */
const AVATAR_TONES = ['bg-violet-100 text-violet-700', 'bg-sky-100 text-sky-700', 'bg-emerald-100 text-emerald-700', 'bg-orange-100 text-orange-700', 'bg-rose-100 text-rose-700'];
const PANEL = 'bg-white rounded-[28px] ring-1 ring-stone-200/80 shadow-[0_1px_2px_rgba(41,37,36,0.04),0_14px_34px_-26px_rgba(41,37,36,0.45)]';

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

  // Every recorded outcome, for the decisions bar.
  const outcomes = useMemo(() => {
    const c = Object.fromEntries(OUTCOMES.map(o => [o, 0])) as Record<Outcome, number>;
    for (const i of meetings.flatMap(m => m.agenda)) if (i.resolution) c[i.resolution.outcome] += 1;
    return c;
  }, [meetings]);
  const decidedTotal = OUTCOMES.reduce((n, o) => n + outcomes[o], 0);

  // The docket: visible meetings grouped by month, in the tab's order.
  const months = useMemo(() => {
    const groups: Array<{ key: string; label: string; meetings: ICMeeting[] }> = [];
    for (const m of visible) {
      const d = m.date ? new Date(m.date) : null;
      const key = d ? `${d.getFullYear()}-${d.getMonth()}` : 'none';
      const last = groups[groups.length - 1];
      if (last?.key === key) last.meetings.push(m);
      else groups.push({ key, label: d ? d.toLocaleDateString(locale, { month: 'long', year: 'numeric' }) : t.notScheduled, meetings: [m] });
    }
    return groups;
  }, [visible, locale, t.notScheduled]);

  const score = [
    { label: t.sumUpcoming, sub: t.sumUpcomingSub, value: summary.upcoming, icon: CalendarClock, tone: 'bg-amber-50 text-amber-600' },
    { label: t.sumPending, sub: t.sumPendingSub, value: summary.pending, icon: Hourglass, tone: 'bg-orange-50 text-orange-600' },
    { label: t.sumApproved, sub: t.sumApprovedSub, value: summary.approved, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-600' },
    { label: t.sumDeferred, sub: t.sumDeferredSub, value: summary.deferred, icon: Gavel, tone: 'bg-stone-100 text-stone-600' },
  ];

  /** "Today" / "Tomorrow" / "In 3 days" for a future meeting. */
  function relative(iso: string): string {
    const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const n = Math.round((day(d) - day(new Date(now))) / 86_400_000);
    return n <= 0 ? t.relToday : n === 1 ? t.relTomorrow : t.relInDays.replace('{n}', String(n));
  }

  const avatars = (members: CommitteeMember[], max: number) => (
    <div className="flex -space-x-1.5">
      {members.slice(0, max).map((x, i) => (
        <span key={x.email} title={x.name} className={cn('w-7 h-7 rounded-full text-[10px] font-bold flex items-center justify-center ring-2 ring-white', AVATAR_TONES[i % AVATAR_TONES.length])}>{initials(x.name)}</span>
      ))}
      {members.length > max && <span className="w-7 h-7 rounded-full bg-stone-100 text-stone-500 text-[10px] font-bold flex items-center justify-center ring-2 ring-white">+{members.length - max}</span>}
    </div>
  );

  const pill = 'inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ring-1 whitespace-nowrap';
  const statusPill = (status: string) => (
    <span className={cn(pill, status === 'Completed' ? 'bg-emerald-50 text-emerald-700 ring-emerald-100' : status === 'Cancelled' ? 'bg-stone-100 text-stone-500 ring-stone-200'
      : status === 'In Progress' ? 'bg-orange-50 text-orange-700 ring-orange-100' : 'bg-amber-50 text-amber-800 ring-amber-100')}>{label(t.statuses, status)}</span>
  );
  const agendaChip = (i: AgendaItem) => (
    <span key={i.id} className={cn('inline-flex items-center gap-1.5 max-w-full text-[11px] font-medium px-2.5 py-1 rounded-full ring-1',
      i.resolution ? OUTCOME_TONE[i.resolution.outcome].chip : 'bg-white text-stone-600 ring-stone-200')}>
      <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', i.resolution ? OUTCOME_TONE[i.resolution.outcome].bar : 'bg-stone-300')} />
      <span className="truncate min-w-0" title={i.resolution ? label(t.outcomes, i.resolution.outcome) : t.pending}>{i.title || i.dealName || '—'}</span>
      <span className="hidden sm:inline opacity-70 whitespace-nowrap">· {i.resolution ? label(t.outcomes, i.resolution.outcome) : t.pending}</span>
    </span>
  );

  return (
    <div className="relative w-full px-4 sm:px-6 lg:px-8 pt-4 pb-12">

      <div className="relative">
        {/* ── Heading row ─────────────────────────────────────────────────── */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-5 px-1">
          <div className="mr-auto min-w-0 flex-1 basis-72">
            <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
            <p className="text-xs text-gray-500 mt-0.5">{t.intro}</p>
          </div>
          {canCreate && (
            <button type="button" onClick={() => void openNew()} disabled={preparing || loading}
              className={CTA_PRIMARY}>
              {preparing ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}{t.scheduleMeeting}
            </button>
          )}
          <div className="hidden md:flex items-center gap-2 pl-1">
            <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
            <HeaderActions />
          </div>
        </div>

        {!loading && !error && access.canEdit === false && (
          <p role="status" className="flex items-center gap-2 text-xs text-stone-500 mb-4 px-1"><Lock size={12} /> {t.readOnlyNote}</p>
        )}

        {loading && (
          <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
            <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4">
              <div className={cn(PANEL, 'h-56 animate-pulse')} /><div className={cn(PANEL, 'h-56 animate-pulse')} />
            </div>
            {[0, 1].map(i => <div key={i} className={cn(PANEL, 'h-36 animate-pulse')} />)}
          </div>
        )}

        {!loading && error && (
          <div role="alert" className={cn(PANEL, 'p-8 text-center')}>
            <span className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center"><AlertCircle size={20} /></span>
            <p className="mt-3 text-sm font-semibold text-stone-900">{t.loadFailed}</p>
            <p className="text-xs text-stone-500 mt-1 break-words">{error}</p>
            <button onClick={() => void load()} className={cn(CTA_PRIMARY, 'mt-4')}>
              <RefreshCw size={12} /> {t.retry}
            </button>
          </div>
        )}

        {!loading && !error && meetings.length === 0 && (
          <div className={cn(PANEL, 'text-center py-16 px-6')}>
            <span className="w-14 h-14 mx-auto rounded-2xl bg-amber-400 text-stone-900 flex items-center justify-center"><Gavel size={22} /></span>
            <p className="mt-4 text-sm font-semibold text-stone-900">{t.emptyTitle}</p>
            <p className="text-xs text-stone-500 mt-1 mb-5 max-w-md mx-auto">{t.emptyDesc}</p>
            {canCreate && <Button variant="primary" onClick={() => void openNew()} disabled={preparing}><Plus size={14} className="mr-1.5" /> {t.scheduleMeeting}</Button>}
          </div>
        )}

        {!loading && !error && meetings.length > 0 && (
          <div className="space-y-6">
            {/* ── Next meeting ticket + decisions scoreboard ───────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4">
              {ticket()}
              {scoreboard()}
            </div>

            {/* ── Docket: meetings by month, standing committee beside ────── */}
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-5">
              <section aria-labelledby="ic-meetings" className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4 px-1">
                  <h2 id="ic-meetings" className="text-sm font-bold text-stone-900">{t.meetingsTitle}</h2>
                  <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-full" role="tablist">
                    {(['upcoming', 'past', 'all'] as const).map(x => (
                      <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)}
                        className={cn('px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all',
                          tab === x ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800')}>
                        {x === 'upcoming' ? t.tabUpcoming : x === 'past' ? t.tabPast : t.tabAll}
                      </button>
                    ))}
                  </div>
                </div>
                {visible.length === 0 ? (
                  <p className={cn(PANEL, 'text-sm text-stone-500 text-center py-10')}>{t.noMatches}</p>
                ) : (
                  <div className="space-y-6">
                    {months.map(g => (
                      <div key={g.key}>
                        <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700/80 mb-3 px-1">{g.label}</p>
                        <ol className="relative space-y-3 before:absolute before:left-[4.1rem] sm:before:left-[5.35rem] before:top-2 before:bottom-2 before:w-px before:bg-stone-200">
                          {g.meetings.map(m => <li key={m.id}>{docketEntry(m)}</li>)}
                        </ol>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <aside className={cn(PANEL, 'self-start p-5')}>
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center"><Users size={15} /></span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-stone-900">{t.standingCommittee}</h3>
                    <p className="text-[11px] text-stone-500">{t.standingNote}</p>
                  </div>
                </div>
                {standing.length === 0 ? <p className="mt-4 text-sm text-stone-500">{t.noMembers}</p> : (
                  <ul className="mt-4 divide-y divide-stone-100">
                    {standing.map(m => (
                      <li key={m.email} className="flex items-center gap-3 py-2.5">
                        <span className={cn('w-9 h-9 rounded-full text-[11px] font-bold flex items-center justify-center flex-shrink-0',
                          m.role === 'Chair' ? 'bg-amber-400 text-stone-900' : 'bg-stone-100 text-stone-700')}>{initials(m.name)}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-stone-900 truncate">{m.name}</p>
                          <p className="text-[11px] text-stone-500 truncate">{label(t.roles, m.role)}{m.voting ? '' : ` · ${t.nonVotingBadge}`}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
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

  /** The next meeting as a ticket: a date stub, then what and where, and the start of its agenda. */
  function ticket() {
    if (!next) {
      return (
        <section className={cn(PANEL, 'p-6 flex flex-col justify-center')}>
          <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center"><CalendarClock size={17} /></span>
          <p className="mt-4 text-lg font-bold text-stone-900">{t.heroNoneTitle}</p>
          <p className="mt-1 text-sm text-stone-500">{t.heroNoneDesc}</p>
          {canCreate && (
            <button type="button" onClick={() => void openNew()} disabled={preparing}
              className={cn(CTA_PRIMARY, 'mt-5 self-start')}>
              {preparing ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}{t.scheduleMeeting}
            </button>
          )}
        </section>
      );
    }
    const d = next.date ? new Date(next.date) : null;
    const shown = next.agenda.slice(0, 3);
    const live = next.status === 'In Progress';
    const voters = votingMembers(next.members);
    const anyAttendance = next.members.some(m => m.attendance !== 'unknown');
    const q = quorum(next.members, next.quorumRecorded);
    const totalMins = next.agenda.reduce((sum, i) => sum + (i.durationMins ?? 0), 0);
    const chip = 'inline-flex items-center gap-1.5 min-w-0 rounded-full bg-white/80 ring-1 ring-violet-100 px-2.5 py-1 text-[11px] font-medium text-stone-600';
    return (
      <section aria-label={t.heroNext} className={cn(PANEL, 'relative flex flex-col sm:flex-row overflow-hidden')}>
        {/* Stub — the soft violet + peach of the page wash and figure tiles */}
        <div className="relative sm:w-48 flex-shrink-0 overflow-hidden bg-gradient-to-br from-violet-100 via-violet-50 to-orange-50 text-stone-900 px-6 py-5 flex sm:flex-col items-center sm:items-start justify-between sm:justify-center gap-3">
          <span aria-hidden className="pointer-events-none absolute -left-10 -top-12 w-40 h-40 rounded-full bg-white/70 blur-2xl" />
          <span aria-hidden className="pointer-events-none absolute -right-8 -bottom-10 w-32 h-32 rounded-full bg-orange-100/80 blur-2xl" />
          <div className="relative">
            <p className="text-[11px] font-bold uppercase tracking-widest text-violet-500">{t.heroNext}</p>
            <p className="mt-1 text-6xl font-black leading-none tabular-nums text-stone-900">{d ? d.getDate() : '—'}</p>
            <p className="mt-1.5 text-sm font-bold">{d ? d.toLocaleDateString(locale, { weekday: 'long' }) : t.notScheduled}</p>
            {d && <p className="text-xs font-semibold text-stone-500">{d.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>}
          </div>
          <div className="relative text-right sm:text-left">
            {d && <p className="inline-flex items-center gap-1.5 rounded-full bg-white/80 ring-1 ring-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-700"><Clock size={12} />{d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</p>}
            {d && <p className="mt-2"><span className="text-[11px] font-bold bg-gray-900 text-white rounded-full px-2.5 py-0.5">{relative(next.date)}</span></p>}
          </div>
          {/* perforation notches */}
          <span aria-hidden className="hidden md:block absolute -right-3 -top-3 w-6 h-6 rounded-full bg-gray-50" />
          <span aria-hidden className="hidden md:block absolute -right-3 -bottom-3 w-6 h-6 rounded-full bg-gray-50" />
        </div>

        {/* Body */}
        <div className="relative flex-1 min-w-0 p-5 sm:p-6 sm:border-l-2 sm:border-dashed sm:border-violet-200/70 flex flex-col">
          <span aria-hidden className="pointer-events-none absolute right-0 top-0 w-72 h-40 bg-[radial-gradient(60%_70%_at_80%_0%,rgba(196,184,250,0.28),transparent_70%)]" />
          <div className="relative flex flex-wrap items-center gap-2">
            {live ? (
              <span className={cn(pill, 'bg-rose-50 text-rose-600 ring-rose-100')}>
                <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-rose-400 animate-ping opacity-70" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-rose-500" /></span>
                {label(t.statuses, next.status)}
              </span>
            ) : statusPill(next.status)}
            {next.confidential && <span className={cn(pill, 'bg-violet-600 text-white ring-violet-600')}><Lock size={10} /> {t.confidential}</span>}
          </div>
          <p className="relative mt-2 text-xl font-bold tracking-tight text-stone-900 truncate">{next.title || '—'}</p>
          <div className="relative mt-2 flex flex-wrap gap-1.5">
            {next.location && <span className={chip}><MapPin size={12} className="text-violet-500 flex-shrink-0" /><span className="truncate">{next.location}</span></span>}
            <span className={chip}><Scale size={12} className="text-sky-500" />{label(t.rules, next.rule)}</span>
            {anyAttendance && (
              <span className={cn(chip, q.met ? 'ring-emerald-100 text-emerald-700' : 'ring-amber-100 text-amber-700')}>
                <Users size={12} />{(q.met ? t.quorumMet : t.quorumNotMet).replace('{present}', String(q.present)).replace('{required}', String(q.required))}
              </span>
            )}
            {totalMins > 0 && <span className={chip}><Hourglass size={12} className="text-orange-400" />{t.heroTotalTime.replace('{n}', String(totalMins))}</span>}
          </div>

          <p className="relative mt-4 text-[10px] font-bold uppercase tracking-widest text-stone-400">{t.agendaPreview}</p>
          {shown.length === 0 ? <p className="mt-1 text-xs text-stone-400">{t.agendaEmpty}</p> : (
            <ol className="relative mt-2 space-y-1.5">
              {shown.map((i, n) => {
                const eligible = eligibleVoters(i, next.members).length || voters.length;
                const cast = i.votes.length;
                const sub = [i.presenter, i.durationMins ? t.heroMins.replace('{n}', String(i.durationMins)) : ''].filter(Boolean).join(' · ');
                return (
                  <li key={i.id} className="group flex items-center gap-3 min-w-0 rounded-2xl px-2.5 py-2 ring-1 ring-transparent hover:ring-violet-100 hover:bg-violet-50/40 transition-colors">
                    <span className={cn('w-7 h-7 rounded-xl text-xs font-bold flex items-center justify-center flex-shrink-0 text-stone-700', tileTone(n))}>{n + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-stone-800 truncate">{i.title || i.dealName || '—'}</p>
                      {sub && <p className="text-[11px] text-stone-500 truncate">{sub}</p>}
                    </div>
                    {i.resolution ? (
                      <span className={cn(pill, OUTCOME_TONE[i.resolution.outcome].chip)}>{label(t.outcomes, i.resolution.outcome)}</span>
                    ) : cast > 0 ? (
                      <span className="hidden sm:flex flex-col items-end gap-1 flex-shrink-0" title={t.heroVotes.replace('{v}', String(cast)).replace('{n}', String(eligible))}>
                        <span className="text-[11px] font-semibold text-violet-700 tabular-nums">{t.heroVotes.replace('{v}', String(cast)).replace('{n}', String(eligible))}</span>
                        <span className="w-20 h-1.5 rounded-full bg-violet-100 overflow-hidden"><span className="block h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400" style={{ width: `${Math.min(100, (cast / Math.max(1, eligible)) * 100)}%` }} /></span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-stone-400 flex-shrink-0">{t.pending}</span>
                    )}
                  </li>
                );
              })}
              {next.agenda.length > shown.length && <li className="text-[11px] text-stone-400 pl-12">{t.moreItems.replace('{n}', String(next.agenda.length - shown.length))}</li>}
            </ol>
          )}

          <div className="relative mt-auto pt-4 flex flex-wrap items-center gap-3">
            {next.members.length > 0 && (
              <div className="flex items-center gap-2 min-w-0">
                {avatars(next.members, 5)}
                <span className="text-[11px] text-stone-500 whitespace-nowrap">{t.heroMembers.replace('{n}', String(next.members.length)).replace('{v}', String(voters.length))}</span>
              </div>
            )}
            <div className="ml-auto flex items-center gap-2">
              {next.link && (
                <a href={next.link} target="_blank" rel="noopener noreferrer" className={CTA_SECONDARY}>
                  <Video size={14} />{t.heroJoin}
                </a>
              )}
              <button type="button" onClick={() => navigate(`/investment-committee/${next.id}`)} className={CTA_PRIMARY}>
                {t.openMeetingFull}<ArrowUpRight size={13} />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  /** Recorded outcomes as one bar, then the committee's counts as a list. */
  function scoreboard() {
    return (
      <section aria-labelledby="ic-decisions" className={cn(PANEL, 'p-5 sm:p-6')}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="ic-decisions" className="text-sm font-bold text-stone-900">{t.decisionsTitle}</h2>
          <span className="text-[11px] font-semibold text-stone-500">{t.decidedTotal.replace('{n}', String(decidedTotal))}</span>
        </div>
        <p className="text-[11px] text-stone-500">{t.decisionsSub}</p>
        {decidedTotal === 0 ? (
          <p className="mt-3 text-xs text-stone-400">{t.noDecisionsYet}</p>
        ) : (
          <>
            <div className="mt-3 flex h-2.5 rounded-full overflow-hidden bg-stone-100 gap-0.5" aria-hidden>
              {OUTCOMES.filter(o => outcomes[o]).map(o => (
                <span key={o} className={OUTCOME_TONE[o].bar} style={{ width: `${(outcomes[o] / decidedTotal) * 100}%` }} title={`${label(t.outcomes, o)}: ${outcomes[o]}`} />
              ))}
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
              {OUTCOMES.filter(o => outcomes[o]).map(o => (
                <li key={o} className="inline-flex items-center gap-1.5 text-[11px] text-stone-600">
                  <span className={cn('w-2 h-2 rounded-full', OUTCOME_TONE[o].bar)} />{label(t.outcomes, o)} <span className="font-semibold tabular-nums">{outcomes[o]}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
          {score.map(r => (
            <li key={r.label} className="flex items-center gap-3 py-2.5">
              <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0', r.tone)}><r.icon size={14} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-stone-800 truncate">{r.label}</p>
                <p className="text-[11px] text-stone-500 truncate">{r.sub}</p>
              </div>
              <span className="text-xl font-bold tabular-nums text-stone-900">{r.value}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  /** One meeting on the docket: date on the left, a dot on the rail, then the meeting and its agenda. */
  function docketEntry(m: ICMeeting) {
    const d = m.date ? new Date(m.date) : null;
    const decided = m.agenda.filter(i => i.resolution).length;
    const chips = m.agenda.slice(0, 4);
    return (
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="w-12 sm:w-16 flex-shrink-0 text-right pt-4">
          <p className="text-xl font-black text-stone-900 leading-none tabular-nums">{d ? d.getDate() : '—'}</p>
          <p className="text-[10px] font-semibold uppercase text-stone-400 mt-1">{d ? d.toLocaleDateString(locale, { weekday: 'short' }) : ''}</p>
        </div>
        <span aria-hidden className={cn('relative z-10 mt-5 w-3 h-3 rounded-full ring-4 flex-shrink-0', STATUS_DOT[m.status] ?? 'bg-stone-300 ring-stone-100')} />
        <button type="button" onClick={() => navigate(`/investment-committee/${m.id}`)}
          className={cn(PANEL, 'group flex-1 min-w-0 text-left p-4 sm:p-5 transition-all hover:ring-amber-300 hover:shadow-[0_18px_40px_-24px_rgba(120,53,15,0.35)]')}>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-stone-900 truncate group-hover:text-amber-800">{m.title || '—'}</p>
            {statusPill(m.status)}
            {m.confidential && <span className={cn(pill, 'bg-stone-900 text-amber-200 ring-stone-900')}><Lock size={10} /> {t.confidential}</span>}
            {m.minutesFinalized && <span className={cn(pill, 'bg-white text-stone-500 ring-stone-200')}><Lock size={10} /> {t.finalized}</span>}
            <ArrowUpRight size={14} className="ml-auto text-stone-300 group-hover:text-amber-700 transition-colors" />
          </div>
          <p className="mt-1 text-[11px] text-stone-500 truncate">
            {d ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : t.notScheduled}{m.location ? ` · ${m.location}` : ''} · {label(t.rules, m.rule)}
          </p>
          {chips.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {chips.map(agendaChip)}
              {m.agenda.length > chips.length && <span className="text-[11px] text-stone-400 self-center">{t.moreItems.replace('{n}', String(m.agenda.length - chips.length))}</span>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            {m.members.length > 0 && avatars(m.members, 4)}
            <span className="ml-auto text-[11px] font-semibold text-stone-500 whitespace-nowrap">{t.decidedCount.replace('{d}', String(decided)).replace('{n}', String(m.agenda.length))}</span>
          </div>
        </button>
      </div>
    );
  }
}

// Investor-side only: reviewers and founders never see committee material.
export default function InvestmentCommittee() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <CommitteePage />;
}
