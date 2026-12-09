import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CalendarClock, CheckCircle2, Gavel, Hourglass, Loader2, Lock, Plus, RefreshCw, Users } from 'lucide-react';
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

  const cards = [
    { label: t.sumUpcoming, value: summary.upcoming, icon: CalendarClock, tint: 'bg-sky-50 text-sky-600' },
    { label: t.sumPending, value: summary.pending, icon: Hourglass, tint: 'bg-amber-50 text-amber-600' },
    { label: t.sumApproved, value: summary.approved, icon: CheckCircle2, tint: 'bg-emerald-50 text-emerald-600' },
    { label: t.sumDeferred, value: summary.deferred, icon: Gavel, tint: 'bg-violet-50 text-violet-600' },
  ];

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <div className="inline-flex bg-gray-100 rounded-full p-1" role="tablist">
          {(['upcoming', 'past', 'all'] as const).map(x => (
            <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)}
              className={cn('px-3 py-1.5 rounded-full text-xs font-medium transition-colors', tab === x ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
              {x === 'upcoming' ? t.tabUpcoming : x === 'past' ? t.tabPast : t.tabAll}
            </button>
          ))}
        </div>
        {canCreate && (
          <Button variant="primary" className="ml-auto" onClick={() => void openNew()} disabled={preparing || loading}>
            {preparing ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Plus size={14} className="mr-1.5" />} {t.scheduleMeeting}
          </Button>
        )}
      </div>

      {!loading && !error && access.canEdit === false && (
        <p role="status" className="flex items-center gap-2 text-xs text-gray-500 mb-4"><Lock size={12} /> {t.readOnlyNote}</p>
      )}

      {loading && (
        <div className="space-y-3" aria-busy="true" aria-label={t.loading}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map(i => <div key={i} className="h-20 bg-white border border-gray-100 rounded-2xl animate-pulse" />)}</div>
          {[0, 1, 2].map(i => <div key={i} className="h-16 bg-white border border-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-700">{t.loadFailed}</p>
          <p className="text-xs text-red-500 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full">
            <RefreshCw size={12} /> {t.retry}
          </button>
        </div>
      )}

      {!loading && !error && meetings.length === 0 && (
        <div className="text-center py-16 border-2 border-dashed border-gray-100 rounded-2xl">
          <Gavel size={28} className="text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-700 mb-1">{t.emptyTitle}</p>
          <p className="text-xs text-gray-400 mb-4 max-w-md mx-auto">{t.emptyDesc}</p>
          {canCreate && <Button variant="primary" onClick={() => void openNew()} disabled={preparing}><Plus size={14} className="mr-1.5" /> {t.scheduleMeeting}</Button>}
        </div>
      )}

      {!loading && !error && meetings.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-5">
          <div className="space-y-5 min-w-0">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {cards.map(c => (
                <div key={c.label} className="bg-white border border-gray-100 rounded-2xl px-4 py-3 flex items-start gap-3">
                  <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0', c.tint)}><c.icon size={15} /></span>
                  <div className="min-w-0">
                    <p className="text-[11px] text-gray-400">{c.label}</p>
                    <p className="text-lg font-bold text-gray-900 tabular-nums">{c.value}</p>
                  </div>
                </div>
              ))}
            </div>

            {visible.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-10 bg-white border border-gray-100 rounded-2xl">{t.noMatches}</p>
            ) : (
              <ul className="space-y-3">
                {visible.map(m => {
                  const decided = m.agenda.filter(i => i.resolution).length;
                  const d = m.date ? new Date(m.date) : null;
                  return (
                    <li key={m.id}>
                      <button onClick={() => navigate(`/investment-committee/${m.id}`)}
                        className="w-full text-left bg-white border border-gray-100 rounded-2xl p-4 hover:border-gray-200 hover:shadow-sm transition-all flex items-center gap-4">
                        <div className="w-14 flex-shrink-0 text-center rounded-xl bg-gray-50 border border-gray-100 py-1.5">
                          <p className="text-[10px] font-semibold uppercase text-gray-400">{d ? d.toLocaleDateString(locale, { month: 'short' }) : '—'}</p>
                          <p className="text-lg font-bold text-gray-900 leading-tight">{d ? d.getDate() : '·'}</p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-gray-900 truncate">{m.title || '—'}</p>
                            <MeetingStatusBadge status={m.status} t={t} />
                            {m.confidential && <ConfidentialBadge t={t} />}
                            {m.minutesFinalized && <span className="inline-flex items-center gap-1 text-[11px] text-gray-500"><Lock size={10} /> {t.finalized}</span>}
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5 truncate">
                            {d ? formatDateTime(m.date, locale) : t.notScheduled}{m.location ? ` · ${m.location}` : ''} · {label(t.rules, m.rule)}
                          </p>
                        </div>
                        <div className="hidden sm:block text-right flex-shrink-0">
                          <p className="text-xs font-medium text-gray-700">{t.itemsCount.replace('{n}', String(m.agenda.length))}</p>
                          <p className="text-[11px] text-gray-400">{t.decidedCount.replace('{d}', String(decided)).replace('{n}', String(m.agenda.length))}</p>
                        </div>
                        <div className="hidden md:flex -space-x-1.5 flex-shrink-0">
                          {m.members.slice(0, 4).map(x => (
                            <span key={x.email} title={x.name} className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-600 text-[10px] font-bold flex items-center justify-center ring-2 ring-white">{initials(x.name)}</span>
                          ))}
                          {m.members.length > 4 && <span className="w-7 h-7 rounded-full bg-gray-100 text-gray-500 text-[10px] font-bold flex items-center justify-center ring-2 ring-white">+{m.members.length - 4}</span>}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <aside className="bg-white border border-gray-100 rounded-2xl p-5 self-start">
            <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Users size={15} className="text-gray-400" /> {t.standingCommittee}</h3>
            <p className="text-[11px] text-gray-400 mt-1 mb-3">{t.standingNote}</p>
            {standing.length === 0 ? <p className="text-sm text-gray-500">{t.noMembers}</p> : (
              <ul className="space-y-2">
                {standing.map(m => (
                  <li key={m.email} className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-600 text-[10px] font-bold flex items-center justify-center flex-shrink-0">{initials(m.name)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-900 truncate">{m.name}</p>
                      <p className="text-[11px] text-gray-400">{label(t.roles, m.role)}{m.voting ? '' : ` · ${t.nonVotingBadge}`}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {form && (
        <MeetingFormModal mode="add" initial={form.input} initialMembers={form.members} options={options} users={form.users}
          saving={saving} error={formError} t={t} onSave={(i, m) => void save(i, m)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );
}

// Investor-side only: reviewers and founders never see committee material.
export default function InvestmentCommittee() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <CommitteePage />;
}
