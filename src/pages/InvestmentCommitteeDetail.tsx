import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CalendarClock, ExternalLink, Gavel, Loader2, Lock, MapPin, Pencil, Plus, RefreshCw, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { cn } from '../lib/cn';
import {
  ICLockedError, ICValidationError, SingleFileICFieldError, addAgendaItem, castVote, declareConflict, downloadICDocument,
  fetchICAccess, fetchICOptions, fetchMeeting, finalizeMinutes, isICPermissionError, recordAmendment, recordResolution,
  saveMembers, saveMemo, saveMinutes, setAttendance, updateAgendaItem, updateMeeting, uploadICDocument,
  type AgendaInput, type ICMeeting, type ICOptions, type MeetingInput,
} from '../services/crmInvestmentCommittee';
import { fetchPipelineDeals, type PipelineDeal } from '../services/crmDealPipeline';
import { CURRENCIES } from '../services/crmInvestments';
import { fetchCrmUserDirectory } from '../services/zohoApi';
import {
  APPROVAL_RULES, CommitteeFieldFullError, MEETING_STATUSES, canSeeConfidential, emptyMemo, quorum,
} from '../lib/investmentCommittee';
import AgendaItemDetail from '../components/committee/AgendaItemDetail';
import AgendaItemModal from '../components/committee/AgendaItemModal';
import ICMembersTab from '../components/committee/ICMembersTab';
import ICDocumentsTab from '../components/committee/ICDocumentsTab';
import ICMinutesTab from '../components/committee/ICMinutesTab';
import ICHistoryTab from '../components/committee/ICHistoryTab';
import MeetingFormModal from '../components/committee/MeetingFormModal';
import { ConfidentialBadge, MeetingStatusBadge, OutcomeBadge } from '../components/committee/icUi';
import { formatDateTime, toLocalInput } from '../components/committee/icHelpers';
import { download, label } from '../components/dealflow/dealHelpers';

type Tab = 'agenda' | 'members' | 'documents' | 'minutes' | 'history';

function MeetingPage({ id }: { id: string }) {
  const { t: all, language } = useLanguage();
  const t = all.committee;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser } = useAuth();
  const { setPageTitle } = usePageTitle();
  const actor = { name: currentUser.name, email: currentUser.email };

  const [meeting, setMeeting] = useState<ICMeeting | null>(null);
  const [options, setOptions] = useState<ICOptions>({ statuses: [...MEETING_STATUSES], rules: [...APPROVAL_RULES] });
  const [access, setAccess] = useState<{ canCreate: boolean | null; canEdit: boolean | null }>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('agenda');
  const [selected, setSelected] = useState<string | null>(null);

  const [itemForm, setItemForm] = useState<{ itemId: string | null; input: AgendaInput; deals: PipelineDeal[] } | null>(null);
  const [meetingForm, setMeetingForm] = useState<MeetingInput | null>(null);
  const [preparing, setPreparing] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setPageTitle(meeting?.title || t.title, meeting ? t.title : undefined);
    return () => setPageTitle(null);
  }, [meeting?.title, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [m, opts, acc] = await Promise.all([fetchMeeting(id), fetchICOptions(), fetchICAccess()]);
      setMeeting(m); setOptions(opts); setAccess(acc);
      if (!m) setError(t.notFound);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [id, t.notFound, t.loadFailed]);

  useEffect(() => { void load(); }, [load]);

  function failMessage(err: unknown): string {
    if (err instanceof ICLockedError) return err.reason === 'finalized' ? t.errFinalized : t.errDecided;
    if (err instanceof ICValidationError) {
      return err.problems.map(p => ({ rationale: t.errRationale, conditions: t.errConditions, quorum: t.errQuorum, decided: t.errDecided, recused: t.errRecused, ineligible: t.errIneligible }[p] ?? p)).join(' ');
    }
    if (err instanceof CommitteeFieldFullError) return t.fieldFull;
    if (err instanceof SingleFileICFieldError) return t.docSingleFile;
    if (isICPermissionError(err)) return t.noPermission;
    return err instanceof Error && err.message ? err.message : t.actionFailed;
  }
  /** Runs a write; returns an error message, or null after showing the refreshed meeting. */
  const run = (write: () => Promise<ICMeeting>) => async (): Promise<string | null> => {
    try { setMeeting(await write()); return null; } catch (err) { return failMessage(err); }
  };

  const canEditAccess = access.canEdit !== false;
  const seeConfidential = meeting ? canSeeConfidential(meeting.members, meeting.ownerEmail, currentUser.email) : false;
  const restrictedIds = useMemo(() => new Set(
    (meeting?.agenda ?? []).filter(i => (meeting?.confidential || i.confidential) && !seeConfidential).map(i => i.id),
  ), [meeting, seeConfidential]);

  if (loading) return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 space-y-4 animate-pulse" aria-busy="true" aria-label={t.loading}>
      <div className="h-32 bg-white border border-gray-100 rounded-2xl" />
      <div className="h-80 bg-white border border-gray-100 rounded-2xl" />
    </div>
  );
  if (error || !meeting) return (
    <div className="px-4 sm:px-6 lg:px-8 py-6">
      <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
        <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-700">{error || t.notFound}</p>
        <div className="mt-3 flex justify-center gap-2">
          <button onClick={() => void load()} className="inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
          <Link to="/investment-committee" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 bg-white border border-gray-200 px-3 py-1.5 rounded-full">{t.backToCommittee}</Link>
        </div>
      </div>
    </div>
  );

  const finalized = meeting.minutesFinalized;
  const canEdit = canEditAccess && !finalized;
  const q = quorum(meeting.members, meeting.quorumRecorded);
  const item = meeting.agenda.find(i => i.id === selected) ?? meeting.agenda[0] ?? null;

  async function openItemForm(itemId: string | null) {
    if (!meeting) return;
    setPreparing('item'); setFormError('');
    const deals = await fetchPipelineDeals().catch(() => [] as PipelineDeal[]);
    setPreparing('');
    const existing = itemId ? meeting.agenda.find(i => i.id === itemId) : null;
    setItemForm({
      itemId,
      input: existing
        ? { title: existing.title, dealId: existing.dealId, dealName: existing.dealName, presenter: existing.presenter, durationMins: existing.durationMins === null ? '' : String(existing.durationMins), confidential: existing.confidential }
        : { title: '', dealId: '', dealName: '', presenter: '', durationMins: '', confidential: meeting.confidential },
      deals,
    });
  }

  async function saveItem(input: AgendaInput) {
    if (!itemForm || !meeting) return;
    setSaving(true); setFormError('');
    const err = await run(() => (itemForm.itemId ? updateAgendaItem(meeting.id, itemForm.itemId, input, actor) : addAgendaItem(meeting.id, input, actor)))();
    setSaving(false);
    if (err) { setFormError(err); return; }
    setItemForm(null);
  }

  async function saveMeeting(input: MeetingInput) {
    if (!meeting) return;
    setSaving(true); setFormError('');
    const err = await run(() => updateMeeting(meeting.id, input, actor))();
    setSaving(false);
    if (err) { setFormError(err); return; }
    setMeetingForm(null);
  }

  async function downloadDoc(d: { attachmentId: string; fileName: string }) {
    try { download(await downloadICDocument(meeting!.id, d.attachmentId), d.fileName || 'document'); return null; } catch { return t.docFailed; }
  }

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'agenda', label: t.tabAgenda, count: meeting.agenda.length },
    { id: 'members', label: t.tabMembers, count: meeting.members.length },
    { id: 'documents', label: t.tabDocuments, count: meeting.documents.length },
    { id: 'minutes', label: t.tabMinutes },
    { id: 'history', label: t.tabHistory, count: meeting.history.length },
  ];

  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-8">
      <Link to="/investment-committee" className="md:hidden inline-flex items-center gap-1.5 mb-3 text-sm font-medium text-gray-500 hover:text-indigo-600">
        <ArrowLeft size={15} /> {t.backToCommittee}
      </Link>

      <header className="bg-white border border-gray-100 rounded-2xl p-5 mb-5">
        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
          <div className="flex items-start gap-4 flex-1 min-w-0">
            <span className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0"><Gavel size={22} /></span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-gray-900 truncate">{meeting.title || '—'}</h1>
                <MeetingStatusBadge status={meeting.status} t={t} />
                {meeting.confidential && <ConfidentialBadge t={t} />}
              </div>
              <div className="flex items-center gap-x-4 gap-y-1 text-sm text-gray-500 mt-1 flex-wrap">
                <span className="inline-flex items-center gap-1"><CalendarClock size={13} /> {meeting.date ? formatDateTime(meeting.date, locale) : t.notScheduled}</span>
                {meeting.location && <span className="inline-flex items-center gap-1"><MapPin size={13} /> {meeting.location}</span>}
                {meeting.link && /^https?:\/\//.test(meeting.link) && (
                  <a href={meeting.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">{t.fLink} <ExternalLink size={11} /></a>
                )}
                <span className="inline-flex items-center gap-1"><Users size={13} /> {label(t.rules, meeting.rule)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className={cn('text-xs font-medium px-3 py-1.5 rounded-xl border', q.met ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-amber-50 text-amber-700 border-amber-100')}>
              {(q.met ? t.quorumMet : t.quorumNotMet).replace('{present}', String(q.present)).replace('{required}', String(q.required))}
            </span>
            {canEditAccess && (
              <Button variant="outline" onClick={() => {
                setFormError('');
                setMeetingForm({ title: meeting.title, date: toLocalInput(meeting.date), status: meeting.status, location: meeting.location, link: meeting.link, quorum: meeting.quorumRecorded === null ? '' : String(meeting.quorumRecorded), rule: meeting.rule, confidential: meeting.confidential });
              }}><Pencil size={14} className="mr-1.5" /> {t.edit}</Button>
            )}
          </div>
        </div>
        {finalized && <p className="flex items-center gap-2 text-xs text-gray-600 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 mt-4"><Lock size={12} /> {t.lockedNote}</p>}
        {meeting.confidential && <p className="flex items-center gap-2 text-xs text-violet-700 mt-3"><Lock size={12} /> {t.confidentialBanner}</p>}
        {!canEditAccess && <p className="flex items-center gap-2 text-xs text-gray-500 mt-3"><Lock size={12} /> {t.readOnlyNote}</p>}
      </header>

      <div className="flex gap-1 overflow-x-auto mb-5 bg-gray-100/70 rounded-full p-1 w-fit max-w-full" role="tablist">
        {tabs.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
            className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors',
              tab === x.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
            {x.label}
            {!!x.count && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">{x.count}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'agenda' && (
          <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-5">
            <aside className="space-y-2 self-start">
              {meeting.agenda.length === 0 && <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl p-4">{t.agendaEmpty}</p>}
              {meeting.agenda.map((i, n) => (
                <button key={i.id} onClick={() => setSelected(i.id)}
                  className={cn('w-full text-left bg-white border rounded-xl px-3 py-2.5 transition-colors',
                    item?.id === i.id ? 'border-indigo-300 ring-2 ring-indigo-100' : 'border-gray-100 hover:border-gray-200')}>
                  <div className="flex items-start gap-2">
                    <span className="text-[11px] font-mono text-gray-400 pt-0.5">{n + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-900 truncate">{i.title}</p>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <OutcomeBadge outcome={i.resolution?.outcome ?? null} t={t} />
                        {i.confidential && !meeting.confidential && <Lock size={11} className="text-violet-500" />}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
              {canEdit && (
                <Button variant="outline" className="w-full" onClick={() => void openItemForm(null)} disabled={preparing === 'item'}>
                  {preparing === 'item' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Plus size={14} className="mr-1.5" />} {t.addItem}
                </Button>
              )}
            </aside>
            {item ? (
              <AgendaItemDetail
                key={item.id}
                item={item}
                memo={meeting.memos.find(m => m.itemId === item.id) ?? emptyMemo(item.id)}
                members={meeting.members}
                quorumMet={q.met}
                rule={meeting.rule}
                history={meeting.history}
                canEdit={canEdit}
                canAmend={canEditAccess}
                restricted={restrictedIds.has(item.id)}
                viewerEmail={currentUser.email}
                currencies={[...CURRENCIES]}
                t={t}
                locale={locale}
                onEdit={() => void openItemForm(item.id)}
                onSaveMemo={memo => run(() => saveMemo(meeting.id, memo, actor))()}
                onConflict={c => run(() => declareConflict(meeting.id, item.id, c, actor))()}
                onVote={v => run(() => castVote(meeting.id, item.id, v, actor))()}
                onResolve={r => run(() => recordResolution(meeting.id, item.id, r, actor))()}
                onAmend={text => run(() => recordAmendment(meeting.id, item.id, text, actor))()}
              />
            ) : <div />}
          </div>
        )}
        {tab === 'members' && (
          <ICMembersTab members={meeting.members} canEdit={canEdit} t={t}
            loadUsers={() => fetchCrmUserDirectory().catch(() => [])}
            onSaveMembers={m => run(() => saveMembers(meeting.id, m, actor))()}
            onAttendance={(email, a) => run(() => setAttendance(meeting.id, email, a, actor))()} />
        )}
        {tab === 'documents' && (
          <ICDocumentsTab documents={meeting.documents} docIndex={meeting.docIndex} agenda={meeting.agenda} canEdit={canEdit}
            canSeeConfidential={seeConfidential} meetingConfidential={meeting.confidential} t={t} locale={locale}
            onUpload={(file, opts) => run(() => uploadICDocument(meeting.id, file, opts, actor))()} onDownload={downloadDoc} />
        )}
        {tab === 'minutes' && (
          <ICMinutesTab key={String(finalized)} minutes={meeting.minutes} finalized={finalized} canEdit={canEditAccess}
            restricted={meeting.confidential && !seeConfidential} t={t}
            onSave={text => run(() => saveMinutes(meeting.id, text, actor))()}
            onFinalize={text => run(() => finalizeMinutes(meeting.id, text, actor))()} />
        )}
        {tab === 'history' && <ICHistoryTab history={meeting.history} restrictedItemIds={restrictedIds} t={t} locale={locale} />}
      </div>

      {itemForm && (
        <AgendaItemModal initial={itemForm.input} deals={itemForm.deals} saving={saving} error={formError} t={t}
          onSave={input => void saveItem(input)} onClose={() => { if (!saving) setItemForm(null); }} />
      )}
      {meetingForm && (
        <MeetingFormModal mode="edit" initial={meetingForm} initialMembers={null} options={options} users={[]} saving={saving} error={formError} t={t}
          onSave={input => void saveMeeting(input)} onClose={() => { if (!saving) setMeetingForm(null); }} />
      )}
    </div>
  );
}

// Investor-side only, like the meeting list.
export default function InvestmentCommitteeDetail() {
  const { id } = useParams<{ id: string }>();
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  if (!id) return <Navigate to="/investment-committee" replace />;
  return <MeetingPage key={id} id={id} />;
}
