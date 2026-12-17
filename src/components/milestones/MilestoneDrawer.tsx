import { useEffect, useRef, useState } from 'react';
import { CalendarDays, CheckCheck, Download, FileText, Flag, HandCoins, Paperclip, Pencil, RotateCcw, Send, Trash2, Upload, User, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Select, Textarea } from '../ui/Input';
import {
  MAX_FILES, MilestoneFieldFullError, REVIEW_STATUSES, STATUSES, metricProgress, openFollowUps, shownProgress, toNumber,
  type Milestone, type Role,
} from '../../lib/milestones';
import {
  TooManyFilesError, addFollowUp, openMilestoneFile, postProgress, removeMilestoneFile, reviewMilestone, setFollowUpsResolved, uploadMilestoneFile,
  type FounderContext,
} from '../../services/crmMilestones';
import { isPermissionError } from '../../services/crmInvestments';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { ProgressRing, ReviewPill, StatusPill } from './milestonesUi';
import { catLabel, categoryMeta, dueText, fmtValue, priorityLabel, reviewLabel, statusLabel, type MsText } from './milestonesFormat';

type Tab = 'overview' | 'progress' | 'files' | 'followups';

/**
 * One milestone in full. Both sides (given an `editor` context): edit, post
 * progress, manage files, follow up. Investor only: review.
 */
export default function MilestoneDrawer({ m, role, t, locale, today, editor, reviewer, onEdit, onClose, reload }: {
  m: Milestone; role: Role; t: MsText; locale: string; today: string;
  /** The signed-in user and company — enables progress and files. */
  editor?: FounderContext; reviewer?: { name: string };
  onEdit?: () => void; onClose: () => void; reload: () => Promise<void>;
}) {
  const [tab, setTab] = useState<Tab>(role === 'Founder' && openFollowUps(m) > 0 ? 'followups' : 'overview');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const meta = categoryMeta(m.category);
  const p = shownProgress(m);
  const due = dueText(m, t, today, locale);
  const fail = (err: unknown) => err instanceof TooManyFilesError ? t.tooMany.replace('{n}', String(MAX_FILES)) : err instanceof MilestoneFieldFullError ? t.fieldFull
    : isPermissionError(err) ? (role === 'Founder' ? t.noPermission : t.invNoPermission) : err instanceof Error && err.message ? err.message : t.saveFailed;
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); await reload(); } catch (err) { setMsg({ ok: false, text: fail(err) }); } finally { setBusy(false); }
  }

  const tabs: Array<[Tab, string]> = [['overview', t.tabOverview], ['progress', `${t.tabProgress} (${m.updates.length})`], ['files', `${t.tabFiles} (${m.files.length})`], ['followups', `${t.tabFollowUps} (${m.followUps.length})`]];

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={m.title} className="relative w-full max-w-xl h-full bg-white shadow-2xl flex flex-col animate-[slideIn_.18s_ease-out]">
        <header className="relative overflow-hidden px-5 pt-5 pb-4 border-b border-gray-100 bg-gradient-to-br from-indigo-50 via-white to-emerald-50">
          <span aria-hidden className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-indigo-100/50" />
          <div className="relative flex items-start gap-3">
            <span className={cn('w-11 h-11 rounded-2xl flex items-center justify-center shrink-0', meta.tile)}><meta.icon size={19} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-500">{catLabel(t, m.category)}</p>
              <h2 className="text-lg font-bold text-gray-900 break-words">{m.title}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><StatusPill status={m.status} t={t} /><ReviewPill status={m.reviewStatus} t={t} />
                <span className={cn('text-[11px] font-medium', due.tone === 'rose' ? 'text-rose-600' : due.tone === 'amber' ? 'text-amber-700' : due.tone === 'emerald' ? 'text-emerald-600' : 'text-gray-500')}>{due.text}</span></div>
            </div>
            <ProgressRing value={p} size={60} />
            <button onClick={onClose} aria-label={t.close} className="p-1.5 rounded-full text-gray-400 hover:bg-white hover:text-gray-700"><X size={18} /></button>
          </div>
          <div className="relative mt-4 inline-flex flex-wrap p-1 bg-white/80 rounded-xl border border-gray-100" role="tablist">
            {tabs.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn('px-3 py-1.5 rounded-full text-xs font-medium', tab === id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-800')}>{label}</button>
            ))}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {msg && <p role={msg.ok ? 'status' : 'alert'} className={cn('text-xs rounded-xl px-3 py-2', msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600')}>{msg.text}</p>}

          {tab === 'overview' && <Overview m={m} t={t} locale={locale} />}
          {tab === 'progress' && <ProgressTab m={m} t={t} locale={locale} editable={!!editor && m.status !== 'Cancelled'} busy={busy}
            onPost={u => editor && void run(() => postProgress(m, u, editor), t.posted)} />}
          {tab === 'files' && (
            <section>
              {m.files.length === 0 ? <p className="text-sm text-gray-400 text-center py-6">{t.filesEmpty}</p> : (
                <ul className="space-y-2">
                  {m.files.map(f => (
                    <li key={f.attachmentId} className="flex items-center gap-3 rounded-2xl border border-gray-100 px-3 py-2.5">
                      <span className="w-8 h-8 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center"><FileText size={14} /></span>
                      <span className="flex-1 min-w-0 text-sm text-gray-800 truncate">{f.fileName || f.attachmentId}</span>
                      <button type="button" aria-label={f.fileName} disabled={busy} className="p-1.5 rounded-full text-gray-400 hover:text-indigo-600 hover:bg-indigo-50"
                        onClick={() => void openMilestoneFile(m, f.attachmentId).then(url => { window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000); }).catch(() => setMsg({ ok: false, text: t.fileFailed }))}><Download size={14} /></button>
                      {editor && <button type="button" aria-label={t.remove} disabled={busy} className="p-1.5 rounded-full text-gray-300 hover:text-rose-500 hover:bg-rose-50"
                        onClick={() => { if (window.confirm(t.removeConfirm)) void run(() => removeMilestoneFile(m, f.attachmentId), t.saved); }}><Trash2 size={14} /></button>}
                    </li>
                  ))}
                </ul>
              )}
              {editor && (
                <>
                  <input ref={fileInput} type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(() => uploadMilestoneFile(m, f), t.saved); }} />
                  <Button variant="outline" size="sm" className="mt-3" disabled={busy || m.files.length >= MAX_FILES} onClick={() => fileInput.current?.click()}>
                    <Upload size={12} className="mr-1.5" />{busy ? t.uploading : t.upload}
                  </Button>
                  <p className="mt-1 text-[11px] text-gray-400">{m.files.length}/{MAX_FILES}</p>
                </>
              )}
            </section>
          )}
          {tab === 'followups' && <FollowUpsTab m={m} role={role} t={t} locale={locale} busy={busy}
            onSend={body => void run(() => addFollowUp(m, body, role, role === 'Founder' ? { name: editor?.user.name ?? '' } : reviewer ?? { name: '' }, editor?.companyName), t.sent)}
            onResolve={resolved => void run(() => setFollowUpsResolved(m, resolved), t.saved)}
            onReview={(status, note) => reviewer && void run(() => reviewMilestone(m, status, note, reviewer), t.reviewSaved)} />}
        </div>

        <footer className="px-5 py-3.5 border-t border-gray-100 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{t.close}</Button>
          {onEdit && <Button variant="primary" onClick={onEdit}><Pencil size={13} className="mr-1.5" />{t.editMilestone}</Button>}
        </footer>
      </aside>
    </div>
  );
}

function Overview({ m, t, locale }: { m: Milestone; t: MsText; locale: string }) {
  const metric = metricProgress(m);
  const row = (icon: typeof Flag, label: string, value: React.ReactNode) => {
    const Icon = icon;
    return <div className="flex items-center gap-3 py-2 border-b border-gray-50 last:border-0"><Icon size={14} className="text-gray-400" /><span className="text-xs text-gray-500 w-28">{label}</span><span className="text-sm text-gray-900 flex-1 min-w-0 break-words">{value}</span></div>;
  };
  return (
    <>
      <p className={cn('text-sm whitespace-pre-wrap break-words', m.description ? 'text-gray-800' : 'text-gray-400')}>{m.description || t.noDescription}</p>
      {m.targetValue !== null && (
        <section className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 to-white p-4">
          <p className="text-xs font-semibold text-gray-700">{m.metricName || t.fMeasure}</p>
          <div className="mt-2 flex items-end justify-between gap-3">
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{fmtValue(m.currentValue, m.metricUnit, locale)}<span className="text-sm font-medium text-gray-400"> / {fmtValue(m.targetValue, m.metricUnit, locale)}</span></p>
            {m.baselineValue !== null && <p className="text-[11px] text-gray-400">{t.metricFrom.replace('{value}', fmtValue(m.baselineValue, m.metricUnit, locale))}</p>}
          </div>
          {metric !== null && <><div className="mt-2 h-2 rounded-full bg-white overflow-hidden"><span className="block h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400" style={{ width: `${metric}%` }} /></div>
            <p className="mt-1 text-[11px] text-gray-500">{t.metricProgress.replace('{pct}', String(metric))}</p></>}
        </section>
      )}
      <section>
        {row(CalendarDays, t.dates, `${m.startDate ? `${formatDate(m.startDate, locale)} → ` : ''}${m.targetDate ? formatDate(m.targetDate, locale) : t.noDate}${m.completedDate ? ` · ✓ ${formatDate(m.completedDate, locale)}` : ''}`)}
        {row(Flag, t.priority, m.priority ? priorityLabel(t, m.priority) : '—')}
        {row(User, t.owner, m.owner || '—')}
        {m.roundName && row(HandCoins, t.linkedRound, m.roundName)}
        {row(Paperclip, t.tabFiles, t.files.replace('{n}', String(m.files.length)))}
      </section>
      {m.reviewedBy && <p className="text-[11px] text-gray-400">{reviewLabel(t, m.reviewStatus)} · {t.reviewedBy.replace('{name}', m.reviewedBy).replace('{date}', formatDate(m.reviewedOn, locale))}</p>}
    </>
  );
}

function ProgressTab({ m, t, locale, editable, busy, onPost }: {
  m: Milestone; t: MsText; locale: string; editable: boolean; busy: boolean;
  onPost: (u: { progress: number; status: string; currentValue: number | null; note: string }) => void;
}) {
  const [progress, setProgress] = useState(shownProgress(m) ?? 0);
  const [status, setStatus] = useState(m.status === 'Not Started' ? 'On Track' : m.status);
  const [current, setCurrent] = useState(m.currentValue === null ? '' : String(m.currentValue));
  const [note, setNote] = useState('');
  const implied = metricProgress({ baselineValue: m.baselineValue, targetValue: m.targetValue, currentValue: toNumber(current) });
  return (
    <>
      {editable && (
        <section className="rounded-2xl border border-gray-100 p-4 space-y-3">
          <h3 className="text-xs font-semibold text-gray-700">{t.postUpdate}</h3>
          <div>
            <div className="flex items-center justify-between text-xs text-gray-500"><span>{t.fProgress}</span><span className="font-bold text-gray-900 tabular-nums">{status === 'Completed' ? 100 : progress}%</span></div>
            <input type="range" min={0} max={100} step={5} value={status === 'Completed' ? 100 : progress} disabled={status === 'Completed'} onChange={e => setProgress(Number(e.target.value))} className="w-full accent-indigo-500" aria-label={t.fProgress} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select label={t.fStatus} value={status} onChange={e => setStatus(e.target.value)} options={STATUSES.filter(s => s !== 'Not Started').map(s => ({ value: s, label: statusLabel(t, s) }))} />
            {m.targetValue !== null && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t.fCurrent}{m.metricUnit ? ` (${m.metricUnit})` : ''}</label>
                <input type="number" step="any" value={current} onChange={e => setCurrent(e.target.value)} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
                {implied !== null && implied !== progress && status !== 'Completed' && <button type="button" onClick={() => setProgress(implied)} className="mt-1 text-[11px] text-indigo-600 hover:underline">{t.metricProgress.replace('{pct}', String(implied))} · ✓</button>}
              </div>
            )}
          </div>
          <Textarea label={t.updateNote} placeholder={t.updateNotePh} value={note} onChange={e => setNote(e.target.value)} rows={3} />
          <Button variant="primary" size="sm" disabled={busy} onClick={() => onPost({ progress, status, currentValue: toNumber(current), note })}><Send size={12} className="mr-1.5" />{t.postBtn}</Button>
        </section>
      )}
      {m.updates.length === 0 ? <p className="text-sm text-gray-400 text-center py-6">{t.historyEmpty}</p> : (
        <ol className="relative space-y-4 before:absolute before:left-[17px] before:top-2 before:bottom-2 before:w-px before:bg-gray-100">
          {[...m.updates].reverse().map(u => (
            <li key={u.id} className="relative flex gap-3">
              <span className="relative z-10 w-9 h-9 rounded-full bg-white ring-4 ring-white"><ProgressRing value={u.progress} size={36} stroke={4} /></span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-1.5"><StatusPill status={u.status} t={t} />{u.currentValue !== null && <span className="text-[11px] text-gray-500 tabular-nums">{fmtValue(u.currentValue, m.metricUnit, locale)}</span>}</div>
                {u.note && <p className="mt-1 text-sm text-gray-800 whitespace-pre-wrap break-words">{u.note}</p>}
                <p className="mt-0.5 text-[10px] text-gray-400">{t.by.replace('{name}', u.by || '—').replace('{date}', formatDate(u.at, locale))}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function FollowUpsTab({ m, role, t, locale, busy, onSend, onResolve, onReview }: {
  m: Milestone; role: Role; t: MsText; locale: string; busy: boolean;
  onSend: (body: string) => void; onResolve: (resolved: boolean) => void; onReview: (status: string, note: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [review, setReview] = useState(m.reviewStatus);
  const [note, setNote] = useState('');
  const allResolved = m.followUps.length > 0 && m.followUps.every(f => f.resolved);
  return (
    <>
      {role === 'Investor' && (
        <section className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
          <h3 className="text-xs font-semibold text-gray-700">{t.reviewTitle}</h3>
          <div role="radiogroup" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {REVIEW_STATUSES.map(s => (
              <button key={s} type="button" role="radio" aria-checked={review === s} onClick={() => setReview(s)}
                className={cn('rounded-full border px-2 py-1.5 text-xs font-medium', review === s ? 'border-gray-900 bg-white text-gray-900' : 'border-gray-200 text-gray-500 hover:border-gray-300')}>{reviewLabel(t, s)}</button>
            ))}
          </div>
          <Textarea label={t.reviewNote} value={note} onChange={e => setNote(e.target.value)} rows={2} />
          <Button variant="primary" size="sm" disabled={busy} onClick={() => { onReview(review, note); setNote(''); }}>{t.reviewSave}</Button>
        </section>
      )}
      {m.followUps.length === 0 ? <p className="text-sm text-gray-400 text-center py-4">{t.followEmpty}</p> : (
        <section className="space-y-3">
          {m.followUps.map(f => {
            const mine = f.role === role;
            return (
              <div key={f.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2.5', mine ? 'bg-indigo-500 text-white rounded-br-md' : 'bg-gray-100 text-gray-800 rounded-bl-md', f.resolved && 'opacity-60')}>
                  <p className={cn('text-[10px] mb-0.5', mine ? 'text-indigo-100' : 'text-gray-500')}>{f.by || '—'} · {f.role === 'Investor' ? t.roleInvestor : t.roleFounder} · {formatDate(f.at, locale)}{f.resolved ? ` · ${t.resolved}` : ''}</p>
                  <p className="text-sm whitespace-pre-wrap break-words">{f.body}</p>
                </div>
              </div>
            );
          })}
          {role === 'Investor' && (
            <button type="button" disabled={busy} onClick={() => onResolve(!allResolved)} className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-gray-900">
              {allResolved ? <><RotateCcw size={12} />{t.reopen}</> : <><CheckCheck size={12} />{t.resolveAll}</>}
            </button>
          )}
        </section>
      )}
      <form onSubmit={e => { e.preventDefault(); if (draft.trim()) { onSend(draft); setDraft(''); } }} className="flex items-end gap-2 pt-2 border-t border-gray-50">
        <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={2} placeholder={role === 'Founder' ? t.followReplyPh : t.followPh} aria-label={t.followPh}
          className="flex-1 text-sm border border-gray-200 rounded-2xl px-3.5 py-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        <Button type="submit" variant="primary" disabled={busy || !draft.trim()} aria-label={t.send}><Send size={14} /></Button>
      </form>
    </>
  );
}
