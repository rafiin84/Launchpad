import { useState } from 'react';
import { ArrowLeft, CalendarDays, CheckCircle2, Circle, ExternalLink, Lock, MapPin, Pencil, Send, Users } from 'lucide-react';
import { Button } from '../ui/Button';
import { Select, Textarea } from '../ui/Input';
import { Pill } from '../reports/reportUi';
import {
  MEETING_STATUSES, RelationsFieldFullError, THREAD_STATUSES, founderCanReply, isClosed, isOverdue, requestProgress,
  type ActionItem, type RelationItem, type Role,
} from '../../lib/investorRelations';
import { answerRequestedItems, editItem, investorUpdate, reply, toggleActionItem, type ItemInput } from '../../services/crmInvestorRelations';
import ComposeModal from './ComposeModal';
import { isPermissionError } from '../../services/crmInvestments';
import { cn } from '../../lib/cn';
import { STATUS_TONE, TYPE_META, formatWhen, statusLabel, typeLabel, type RelText } from './relationsFormat';

const today = () => new Date().toISOString().slice(0, 10);
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '');

/** One item in full, with the actions the signed-in side is allowed to take. */
export default function RelationDetail({ item, role, t, locale, user, companyName, onBack, reload }: {
  item: RelationItem; role: Role; t: RelText; locale: string; user: { name: string; email: string }; companyName: string;
  onBack: () => void; reload: () => Promise<void>;
}) {
  const meta = TYPE_META[item.type] ?? TYPE_META.Message;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [summary, setSummary] = useState(item.meetingSummary);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [answers, setAnswers] = useState(() => Object.fromEntries(item.requestedItems.map(r => [r.id, { provided: r.provided, response: r.response }])));

  const failText = (err: unknown) => isPermissionError(err) ? (role === 'Founder' ? t.noPermission : t.invNoPermission)
    : err instanceof RelationsFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.sendFailed;
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setMessage(null);
    try { await fn(); setMessage({ ok: true, text: ok }); await reload(); } catch (err) { setMessage({ ok: false, text: failText(err) }); } finally { setBusy(false); }
  }

  async function saveEdit(input: ItemInput) {
    setEditSaving(true); setEditError('');
    try { await editItem(item, input, role, user, companyName); setEditing(false); setMessage({ ok: true, text: t.edited }); await reload(); }
    catch (err) { setEditError(failText(err)); }
    finally { setEditSaving(false); }
  }
  const canEdit = item.authorRole === role;

  const canReply = role === 'Investor' ? !isClosed(item) : founderCanReply(item);
  const canTick = (a: ActionItem) => role === 'Investor' || a.owner === 'Founder';
  const progress = requestProgress(item);
  const link = safeUrl(item.linkUrl);
  const roleName = (r: Role) => (r === role ? t.you : r === 'Founder' ? t.roleFounder : t.roleInvestor);

  return (
    <article className="flex flex-col h-full">
      <header className={cn('px-5 pt-4 pb-4 border-b border-gray-100 bg-gradient-to-br to-white', meta.accent)}>
        <button type="button" onClick={onBack} className="lg:hidden mb-2 inline-flex items-center gap-1 text-xs text-gray-500"><ArrowLeft size={13} />{t.back}</button>
        <div className="flex items-start gap-3">
          <span className={cn('w-10 h-10 rounded-2xl flex items-center justify-center shrink-0', meta.tile)}><meta.icon size={18} /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={cn('text-[11px] font-medium rounded-full px-2 py-0.5', meta.chip)}>{typeLabel(t, item.type)}</span>
              <Pill tone={STATUS_TONE[item.status] ?? 'gray'}>{statusLabel(t, item.status)}</Pill>
              {item.dueDate && <span className={cn('text-[11px] font-medium', isOverdue(item, today()) ? 'text-rose-600' : 'text-gray-500')}>{isOverdue(item, today()) ? `${t.overdue} · ` : ''}{t.dueOn.replace('{date}', formatWhen(item.dueDate, locale, false))}</span>}
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-gray-900 break-words">{item.subject}</h2>
            <p className="text-[11px] text-gray-500">{item.authorName || roleName(item.authorRole)} · {roleName(item.authorRole)} · {formatWhen(item.createdTime, locale)}</p>
          </div>
          {canEdit && (
            <Button variant="outline" size="sm" className="shrink-0" disabled={busy} onClick={() => { setEditError(''); setEditing(true); }}><Pencil size={12} className="mr-1.5" />{t.editItem}</Button>
          )}
        </div>
        {role === 'Investor' && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="w-48">
              <Select aria-label={t.setStatus} value={item.status} disabled={busy}
                onChange={e => void run(() => investorUpdate(item, { status: e.target.value }, user), t.sent)}
                options={(item.type === 'Meeting' ? MEETING_STATUSES : THREAD_STATUSES).map(s => ({ value: s, label: statusLabel(t, s) }))} />
            </div>
            {item.type !== 'Meeting' && (
              <label className="flex items-center gap-1.5 text-xs text-gray-600 mb-2">
                <input type="checkbox" className="rounded" checked={item.repliesEnabled} disabled={busy}
                  onChange={e => void run(() => investorUpdate(item, { repliesEnabled: e.target.checked }, user), t.sent)} />{t.allowReplies}
              </label>
            )}
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 max-h-[40rem]">
        {message && <p role={message.ok ? 'status' : 'alert'} className={cn('text-xs rounded-xl px-3 py-2', message.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600')}>{message.text}</p>}

        {item.type === 'Meeting' && (
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Fact icon={CalendarDays} label={t.start} value={`${formatWhen(item.meetingStart, locale)}${item.meetingEnd ? ` – ${new Date(item.meetingEnd).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}` : ''}`} />
            <Fact icon={MapPin} label={t.location} value={item.meetingLocation || '—'} />
            <Fact icon={Users} label={t.attendees} value={item.meetingAttendees || '—'} />
          </section>
        )}

        {item.body && <p className="text-sm text-gray-800 whitespace-pre-wrap break-words leading-relaxed">{item.body}</p>}

        {item.type === 'Update' && (item.highlights || item.challenges || item.asks) && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {item.highlights && <Box tone="emerald" title={`✦ ${t.highlights}`} text={item.highlights} />}
            {item.challenges && <Box tone="amber" title={`△ ${t.challenges}`} text={item.challenges} />}
            {item.asks && <Box tone="violet" title={`? ${t.asks}`} text={item.asks} />}
          </section>
        )}

        {item.type === 'Meeting' && (
          <section>
            <h3 className="text-xs font-semibold text-gray-700 mb-1.5">{t.summary}</h3>
            {role === 'Investor' ? (
              <div className="space-y-2">
                <Textarea aria-label={t.summary} value={summary} onChange={e => setSummary(e.target.value)} rows={4} />
                <Button size="sm" variant="outline" disabled={busy || summary === item.meetingSummary} onClick={() => void run(() => investorUpdate(item, { meetingSummary: summary }, user), t.summarySaved)}>{t.saveSummary}</Button>
              </div>
            ) : <p className="text-sm text-gray-700 whitespace-pre-wrap bg-gray-50 rounded-2xl px-4 py-3">{item.meetingSummary || t.noSummary}</p>}
          </section>
        )}

        {item.actionItems.length > 0 && (
          <section>
            <h3 className="text-xs font-semibold text-gray-700 mb-1.5">{t.actionItems}</h3>
            <ul className="space-y-1.5">
              {item.actionItems.map(a => (
                <li key={a.id}>
                  <button type="button" disabled={busy || !canTick(a)} onClick={() => void run(() => toggleActionItem(item, a.id, !a.done, role), t.sent)}
                    className={cn('w-full flex items-center gap-2.5 rounded-xl border border-gray-100 px-3 py-2 text-left text-sm', canTick(a) ? 'hover:bg-gray-50' : 'cursor-default')}>
                    {a.done ? <CheckCircle2 size={16} className="text-emerald-500 shrink-0" /> : <Circle size={16} className="text-gray-300 shrink-0" />}
                    <span className={cn('flex-1', a.done && 'line-through text-gray-400')}>{a.text}</span>
                    <span className="text-[10px] text-gray-400">{a.owner === 'Founder' ? t.ownerFounder : t.ownerInvestor}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {item.type === 'Information Request' && item.requestedItems.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-xs font-semibold text-gray-700">{t.requested}</h3>
              <span className="text-[11px] text-gray-500">{t.progress.replace('{done}', String(progress.done)).replace('{total}', String(progress.total))}</span>
            </div>
            <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mb-3"><span className="block h-full bg-emerald-400 rounded-full" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
            <ul className="space-y-2">
              {item.requestedItems.map(r => {
                const a = answers[r.id] ?? { provided: r.provided, response: r.response };
                const editable = role === 'Founder' && !isClosed(item);
                return (
                  <li key={r.id} className={cn('rounded-2xl border p-3', a.provided ? 'border-emerald-100 bg-emerald-50/40' : 'border-gray-100')}>
                    <label className="flex items-start gap-2.5">
                      <input type="checkbox" className="mt-0.5 rounded" checked={a.provided} disabled={!editable}
                        onChange={e => setAnswers(p => ({ ...p, [r.id]: { ...a, provided: e.target.checked } }))} />
                      <span className="flex-1 text-sm text-gray-800">{r.label}</span>
                      <span className={cn('text-[10px] font-semibold', a.provided ? 'text-emerald-600' : 'text-gray-400')}>{a.provided ? t.provided : t.pending}</span>
                    </label>
                    {editable ? (
                      <input value={a.response} onChange={e => setAnswers(p => ({ ...p, [r.id]: { ...a, response: e.target.value } }))} placeholder={t.responsePh}
                        className="mt-2 w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5" aria-label={`${r.label} — ${t.responsePh}`} />
                    ) : r.response && <p className="mt-1.5 ml-6 text-xs text-gray-600 break-words">{r.response}</p>}
                  </li>
                );
              })}
            </ul>
            {role === 'Founder' && !isClosed(item) && (
              <Button size="sm" variant="primary" className="mt-3" disabled={busy} onClick={() => void run(() => answerRequestedItems(item, answers, user), t.answersSaved)}>{t.saveAnswers}</Button>
            )}
          </section>
        )}

        {link && <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline break-all"><ExternalLink size={13} />{t.link}</a>}

        {item.thread.length > 0 && (
          <section className="space-y-3 pt-2 border-t border-gray-50">
            {item.thread.map(m => {
              const mine = m.role === role;
              return (
                <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2.5', mine ? 'bg-indigo-500 text-white rounded-br-md' : 'bg-gray-100 text-gray-800 rounded-bl-md')}>
                    <p className={cn('text-[10px] mb-0.5', mine ? 'text-indigo-100' : 'text-gray-500')}>{m.name || roleName(m.role)} · {roleName(m.role)} · {formatWhen(m.at, locale)}</p>
                    <p className="text-sm whitespace-pre-wrap break-words">{m.body}</p>
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </div>

      <footer className="px-5 py-3 border-t border-gray-100">
        {canReply ? (
          <form onSubmit={e => { e.preventDefault(); if (draft.trim()) void run(async () => { await reply(item, draft, role, user, companyName); setDraft(''); }, t.replySent); }} className="flex items-end gap-2">
            <textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder={t.replyPh} aria-label={t.replyPh} rows={2}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement)?.requestSubmit(); }}
              className="flex-1 text-sm border border-gray-200 rounded-2xl px-3.5 py-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-200" />
            <Button type="submit" variant="primary" disabled={busy || !draft.trim()} aria-label={t.send}><Send size={14} /></Button>
          </form>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-gray-400"><Lock size={12} />{isClosed(item) ? t.closedNote : t.repliesOff}</p>
        )}
      </footer>
      {editing && (
        <ComposeModal role={role} initialType={item.type} editing={item} saving={editSaving} error={editError} t={t}
          onSend={i => void saveEdit(i)} onClose={() => { if (!editSaving) setEditing(false); }} />
      )}
    </article>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof CalendarDays; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-gray-50 px-3 py-2.5 min-w-0">
      <p className="flex items-center gap-1 text-[10px] text-gray-400"><Icon size={11} />{label}</p>
      <p className="text-xs font-semibold text-gray-800 break-words">{value}</p>
    </div>
  );
}

function Box({ tone, title, text }: { tone: 'emerald' | 'amber' | 'violet'; title: string; text: string }) {
  const c = { emerald: 'border-emerald-100 bg-emerald-50/60 text-emerald-800', amber: 'border-amber-100 bg-amber-50/60 text-amber-800', violet: 'border-violet-100 bg-violet-50/60 text-violet-800' }[tone];
  return (
    <div className={cn('rounded-2xl border p-3.5', c)}>
      <p className="text-xs font-semibold mb-1">{title}</p>
      <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{text}</p>
    </div>
  );
}
