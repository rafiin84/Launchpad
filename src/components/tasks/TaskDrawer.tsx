import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlarmClock, CalendarDays, Check, CheckCircle2, ExternalLink, History, Link2, ListChecks, Loader2, Lock, MapPin,
  MessageSquare, Pencil, Plus, Repeat, RotateCcw, SkipForward, Trash2, UserRound, Users, Video, X,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Select, Textarea } from '../ui/Input';
import { cn } from '../../lib/cn';
import {
  ASSIGNEE, AUDIENCE, COMPLETED, STATUSES, addDays, isFounderAuthored, isRecurring, isTimed, markFor, newId, occurrencesBetween, startOfDay,
  type ChecklistItem, type OccurrenceMark, type TaskRole,
} from '../../lib/tasksCalendar';
import { LINK_KINDS } from '../../services/crmTasksCalendar';
import { Avatar, PriorityBadge, StatusBadge, TypeBadge, WhenLabel } from './taskUi';
import { fmtDate, fmtTime, label, reminderLabel, type TaskText } from './taskFormat';
import { linkPath, recurrenceText, safeUrl, type TaskView } from './taskView';

type Tab = 'details' | 'checklist' | 'comments' | 'history';

export interface DrawerActions {
  onEdit: () => void;
  onDelete: () => void;
  onStatus: (status: string) => void;
  onOccurrence: (key: string, status: OccurrenceMark['status'] | null) => void;
  onChecklist: (items: ChecklistItem[]) => void;
  onComment: (text: string) => void;
  onClose: () => void;
}

export default function TaskDrawer({
  view, detailLoading, busy, notice, isReviewer, t, locale, actions, isFounder = false,
}: {
  /** The viewer is a founder — changes how the item's audience is described. */
  isFounder?: boolean;
  view: TaskView;
  detailLoading: boolean;
  busy: boolean;
  notice: { ok: boolean; message: string } | null;
  isReviewer: boolean;
  t: TaskText;
  locale: string;
  actions: DrawerActions;
}) {
  const { task, status, perms } = view;
  const [tab, setTab] = useState<Tab>('details');
  // The checklist being edited; null = showing the saved one. Compared on id/text/tick only,
  // so once a save lands (and CRM adds who ticked it) the draft is no longer "dirty".
  const [draft, setDraft] = useState<ChecklistItem[] | null>(null);
  const [newItem, setNewItem] = useState('');
  const [comment, setComment] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sig = (list: ChecklistItem[]) => JSON.stringify(list.map(i => [i.id, i.text, i.done]));
  const checklistDirty = draft !== null && sig(draft) !== sig(task.checklist);
  const items = checklistDirty ? draft! : task.checklist;
  const setItems = (fn: (prev: ChecklistItem[]) => ChecklistItem[]) => setDraft(fn(items));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') actions.onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions]);

  const doneCount = task.checklist.filter(i => i.done).length;
  const timed = isTimed(task);
  const recurring = isRecurring(task);
  const meetingUrl = safeUrl(task.meetingLink);

  const occurrences = useMemo(() => {
    if (!recurring) return [];
    const now = new Date();
    const past = occurrencesBetween(task, addDays(startOfDay(now), -30), now).filter(o => o.dueAt < now).slice(-5);
    const next = occurrencesBetween(task, now, addDays(now, 400), 6).filter(o => o.dueAt >= now);
    return [...past, ...next];
  }, [task, recurring]);

  const roleText: Record<TaskRole, string> = { owner: t.roleOwner, assignee: t.roleAssignee, attendee: t.roleAttendee, admin: t.roleAdmin };
  const permissionLine = perms.edit ? t.permFull
    : perms.progress ? t.permProgress
      : perms.comment ? t.permComment
        : t.permView;

  const tabs: Array<{ id: Tab; text: string; icon: typeof ListChecks; count?: string }> = [
    { id: 'details', text: t.tabDetails, icon: CalendarDays },
    { id: 'checklist', text: t.tabChecklist, icon: ListChecks, count: task.checklist.length ? `${doneCount}/${task.checklist.length}` : undefined },
    { id: 'comments', text: t.tabComments, icon: MessageSquare, count: task.comments.length ? String(task.comments.length) : undefined },
    { id: 'history', text: t.tabHistory, icon: History },
  ];

  function when(): React.ReactNode {
    if (timed) {
      const start = task.startsAt ? new Date(task.startsAt) : null;
      const end = task.endsAt ? new Date(task.endsAt) : null;
      if (!start) return t.stateNoDate;
      const day = fmtDate(start, locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      const span = end ? `${fmtTime(start, locale)} – ${end.toDateString() === start.toDateString() ? fmtTime(end, locale) : `${fmtDate(end, locale)} ${fmtTime(end, locale)}`}` : fmtTime(start, locale);
      return <>{day}<br /><span className="text-gray-500 font-normal">{span}</span></>;
    }
    if (!task.dueDate) return t.stateNoDate;
    const d = new Date(`${task.dueDate}T00:00:00`);
    return <>{fmtDate(d, locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}{task.dueTime && <span className="text-gray-500 font-normal"> · {task.dueTime}</span>}</>;
  }

  const row = (icon: React.ReactNode, title: string, body: React.ReactNode) => (
    <div className="flex gap-3 py-2.5">
      <span className="w-7 h-7 rounded-lg bg-gray-50 text-gray-400 flex items-center justify-center flex-shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-gray-400">{title}</p>
        <div className="text-sm font-medium text-gray-900 break-words">{body}</div>
      </div>
    </div>
  );

  const linked = LINK_KINDS.filter(k => task.links[k]);
  // Who the item belongs to, worded from the viewer's side.
  const company = task.founderCompanyName ? ` · ${task.founderCompanyName}` : '';
  const [audienceText, audienceTone] = isFounder
    ? task.audience === AUDIENCE.founderOnly ? [t.audFounderOnly, 'bg-gray-100 text-gray-600']
      : task.audience === AUDIENCE.sharedByFounder ? [t.audSharedByFounder, 'bg-emerald-50 text-emerald-700']
        : task.audience === AUDIENCE.sharedWithFounder ? [t.audFromInvestors, 'bg-indigo-50 text-indigo-700'] : ['', '']
    : task.audience === AUDIENCE.sharedWithFounder ? [t.audSharedWithFounder + company, 'bg-indigo-50 text-indigo-700']
      : task.audience === AUDIENCE.sharedByFounder ? [t.audFromFounder + company, 'bg-emerald-50 text-emerald-700'] : ['', ''];
  // A founder's item is "owned" by whoever wrote it (CRM's Owner there is just the portal's default owner).
  const ownerShown = isFounderAuthored(task) ? task.authorName : task.ownerName;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-black/20" onClick={actions.onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={task.subject}
        className="relative w-full max-w-xl h-full bg-white shadow-2xl flex flex-col animate-[slideIn_.18s_ease-out]">
        <header className="px-5 pt-4 pb-3 border-b border-gray-100">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                <TypeBadge type={task.type} t={t} />
                <PriorityBadge priority={task.priority} t={t} />
                {recurring && <span className="inline-flex items-center gap-1 text-[11px] text-gray-500"><Repeat size={11} /> {t.recurring}</span>}
                {audienceText && <span className={cn('inline-flex items-center gap-1 text-[11px] font-medium rounded-full px-2 py-0.5', audienceTone)}><Lock size={10} />{audienceText}</span>}
              </div>
              <h2 className={cn('text-lg font-bold text-gray-900 break-words leading-snug', task.status === 'Cancelled' && 'line-through text-gray-400')}>
                {task.subject || t.untitled}
              </h2>
              <WhenLabel status={status} t={t} locale={locale} className="mt-1" />
            </div>
            <button onClick={actions.onClose} aria-label={t.close} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X size={18} /></button>
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            {perms.progress ? (
              <div className="w-44">
                <Select aria-label={t.fStatus} value={task.status} disabled={busy}
                  onChange={e => actions.onStatus(e.target.value)} options={STATUSES.map(s => ({ value: s, label: label(t.statuses, s) }))} />
              </div>
            ) : <StatusBadge status={task.status} t={t} />}
            {perms.progress && !recurring && task.status !== COMPLETED && (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => actions.onStatus(COMPLETED)}>
                <CheckCircle2 size={13} className="mr-1" /> {t.markComplete}
              </Button>
            )}
            <div className="ml-auto flex gap-1.5">
              {perms.edit && <Button variant="outline" size="sm" disabled={busy} onClick={actions.onEdit}><Pencil size={13} className="mr-1" /> {t.edit}</Button>}
              {perms.delete && (
                confirmDelete ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Button variant="danger" size="sm" disabled={busy} onClick={actions.onDelete}>{t.confirmDelete}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>{t.cancel}</Button>
                  </span>
                ) : (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDelete(true)} aria-label={t.delete}>
                    <Trash2 size={13} className="text-red-500" />
                  </Button>
                )
              )}
            </div>
          </div>
          {confirmDelete && <p className="text-xs text-red-600 mt-2">{t.deleteWarning}</p>}

          <p className="flex items-start gap-1.5 text-[11px] text-gray-500 mt-3 bg-gray-50 rounded-lg px-2.5 py-1.5">
            {!perms.edit && <Lock size={11} className="mt-0.5 flex-shrink-0" />}
            <span>
              {perms.roles.length > 0 && <span className="font-semibold text-gray-700">{perms.roles.map(r => roleText[r]).join(' · ')} — </span>}
              {permissionLine}
            </span>
          </p>
          {notice && (
            <p role={notice.ok ? 'status' : 'alert'} className={cn('text-xs rounded-lg px-3 py-2 mt-2', notice.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}>
              {notice.message}
            </p>
          )}
        </header>

        <nav className="flex gap-1 px-4 pt-2 border-b border-gray-100" role="tablist">
          {tabs.map(x => (
            <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
              className={cn('inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors',
                tab === x.id ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-800')}>
              <x.icon size={13} /> {x.text}
              {x.count && <span className="text-[10px] bg-gray-100 text-gray-600 rounded-full px-1.5">{x.count}</span>}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {detailLoading && <p className="flex items-center gap-2 text-xs text-gray-400 mb-3"><Loader2 size={12} className="animate-spin" /> {t.loadingDetail}</p>}

          {tab === 'details' && (
            <div className="divide-y divide-gray-50">
              {row(<CalendarDays size={14} />, timed ? t.dWhen : t.dDue, when())}
              {recurring && row(<Repeat size={14} />, t.dRepeats, recurrenceText(task, t, locale))}
              {task.reminderMinutes !== null && row(<AlarmClock size={14} />, t.fReminder, reminderLabel(task.reminderMinutes, t))}
              {row(<UserRound size={14} />, t.dAssignee, (task.assignedName || task.founderAssignee)
                ? <span className="inline-flex items-center gap-2"><Avatar name={task.assignedName || task.founderAssignee} /> {task.assignedName || task.founderAssignee}
                    {task.assigneeKind === ASSIGNEE.investorContact && <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 rounded-full px-1.5">{t.fInvestorTeam}</span>}
                    {task.assigneeKind === ASSIGNEE.founder && <span className="text-[11px] font-normal text-indigo-700 bg-indigo-50 rounded-full px-1.5">{task.founderCompanyName || t.audSharedWithFounder}</span>}</span>
                : <span className="text-gray-400 font-normal">{t.fUnassigned}</span>)}
              {row(<UserRound size={14} />, t.dOwner, <span className="inline-flex items-center gap-2"><Avatar name={ownerShown || '?'} /> {ownerShown || '—'}</span>)}
              {timed && task.attendees.length > 0 && row(<Users size={14} />, t.fAttendees, (
                <div className="flex flex-wrap gap-1.5 mt-0.5">
                  {task.attendees.map(a => (
                    <span key={a.email} className="inline-flex items-center gap-1.5 text-xs font-normal bg-gray-50 border border-gray-100 rounded-full pl-1 pr-2 py-0.5">
                      <Avatar name={a.name || a.email} /> {a.name || a.email}{!a.id && <span className="text-gray-400">· {t.guest}</span>}
                    </span>
                  ))}
                </div>
              ))}
              {task.location && row(<MapPin size={14} />, t.fLocation, task.location)}
              {task.meetingLink && row(<Video size={14} />, t.fMeetingLink, meetingUrl
                ? <a href={meetingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline break-all">{task.meetingLink} <ExternalLink size={11} /></a>
                : task.meetingLink)}
              {linked.length > 0 && row(<Link2 size={14} />, t.dLinks, (
                <div className="flex flex-col gap-1 mt-0.5">
                  {linked.map(k => {
                    const l = task.links[k]!;
                    const path = linkPath(k, l.id, isReviewer);
                    return (
                      <span key={k} className="text-sm">
                        <span className="text-[11px] text-gray-400 mr-1.5">{t.linkKinds[k]}</span>
                        {path ? <Link to={path} className="text-indigo-600 hover:underline">{l.name || t.linkedRecord}</Link> : <span>{l.name || t.linkedRecord}</span>}
                      </span>
                    );
                  })}
                </div>
              ))}
              {task.description && (
                <div className="py-3">
                  <p className="text-[11px] text-gray-400 mb-1">{t.fDescription}</p>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{task.description}</p>
                </div>
              )}
              {task.completedOn && (
                <p className="text-xs text-emerald-700 py-3">
                  {t.completedBy.replace('{name}', task.completedBy || '—').replace('{date}', fmtDate(new Date(task.completedOn), locale, { month: 'short', day: 'numeric', year: 'numeric' }))}
                </p>
              )}

              {recurring && (
                <div className="pt-4">
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{t.occurrencesTitle}</h3>
                  {occurrences.length === 0 ? <p className="text-xs text-gray-400">{t.noOccurrences}</p> : (
                    <ul className="space-y-1.5">
                      {occurrences.map(o => {
                        const mark = markFor(task, o.key);
                        const late = !mark && !timed && o.dueAt < new Date();
                        return (
                          <li key={o.key} className={cn('flex items-center gap-2 text-sm rounded-xl border px-3 py-2',
                            late ? 'border-red-100 bg-red-50/50' : 'border-gray-100')}>
                            <span className={cn('flex-1 min-w-0', mark && 'text-gray-400 line-through')}>
                              {fmtDate(o.start, locale, { weekday: 'short', month: 'short', day: 'numeric' })}
                              {!o.allDay && <span className="text-gray-400"> · {fmtTime(o.start, locale)}</span>}
                              {late && <span className="ml-2 text-[11px] font-semibold text-red-600 no-underline">{t.stateOverdue}</span>}
                            </span>
                            {mark && <span className="text-[11px] text-gray-500">{mark.status === 'done' ? t.occDone : t.occSkipped}</span>}
                            {perms.progress && (mark ? (
                              <button disabled={busy} onClick={() => actions.onOccurrence(o.key, null)} title={t.occReopen}
                                className="p-1 rounded-full text-gray-400 hover:bg-gray-100"><RotateCcw size={13} /></button>
                            ) : (
                              <>
                                <button disabled={busy} onClick={() => actions.onOccurrence(o.key, 'done')} title={t.occMarkDone}
                                  className="p-1 rounded-full text-emerald-600 hover:bg-emerald-50"><Check size={14} /></button>
                                <button disabled={busy} onClick={() => actions.onOccurrence(o.key, 'skipped')} title={t.occSkip}
                                  className="p-1 rounded-full text-gray-400 hover:bg-gray-100"><SkipForward size={13} /></button>
                              </>
                            ))}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'checklist' && (
            <div>
              {items.length === 0 && <p className="text-sm text-gray-400 mb-3">{t.checklistEmpty}</p>}
              <ul className="space-y-1.5">
                {items.map(item => (
                  <li key={item.id} className="flex items-start gap-2.5 group rounded-xl border border-gray-100 px-3 py-2">
                    <input type="checkbox" className="mt-0.5 rounded border-gray-300" checked={item.done} disabled={!perms.progress || busy}
                      aria-label={item.text}
                      onChange={e => setItems(prev => prev.map(i => (i.id === item.id ? { ...i, done: e.target.checked } : i)))} />
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-sm break-words', item.done ? 'text-gray-400 line-through' : 'text-gray-800')}>{item.text}</p>
                      {item.done && item.doneBy && <p className="text-[10px] text-gray-400">{t.checkedBy.replace('{name}', item.doneBy)}</p>}
                    </div>
                    {perms.edit && (
                      <button onClick={() => setItems(prev => prev.filter(i => i.id !== item.id))} aria-label={t.removeItem}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-gray-400 hover:text-red-500"><X size={13} /></button>
                    )}
                  </li>
                ))}
              </ul>
              {perms.edit && (
                <form className="flex gap-2 mt-3" onSubmit={e => {
                  e.preventDefault();
                  if (!newItem.trim()) return;
                  setItems(prev => [...prev, { id: newId(), text: newItem.trim().slice(0, 300), done: false }]);
                  setNewItem('');
                }}>
                  <input value={newItem} onChange={e => setNewItem(e.target.value)} placeholder={t.checklistAdd} aria-label={t.checklistAdd}
                    className="flex-1 bg-white border border-gray-200 rounded-xl text-sm px-3 py-2 focus:outline-none focus:ring-2 focus:ring-black/10" />
                  <Button type="submit" variant="outline" aria-label={t.checklistAdd}><Plus size={14} /></Button>
                </form>
              )}
              {!perms.edit && perms.progress && <p className="text-[11px] text-gray-400 mt-3">{t.checklistAssigneeNote}</p>}
              {checklistDirty && (
                <div className="flex justify-end gap-2 mt-4">
                  <Button variant="ghost" size="sm" onClick={() => setDraft(null)} disabled={busy}>{t.discard}</Button>
                  <Button variant="primary" size="sm" onClick={() => actions.onChecklist(items)} disabled={busy}>{busy ? t.saving : t.saveChecklist}</Button>
                </div>
              )}
            </div>
          )}

          {tab === 'comments' && (
            <div>
              {task.comments.length === 0 && <p className="text-sm text-gray-400 mb-3">{t.commentsEmpty}</p>}
              <ul className="space-y-3 mb-4">
                {task.comments.map(c => (
                  <li key={c.id} className="flex gap-2.5">
                    <Avatar name={c.by || c.byEmail} size="md" />
                    <div className="min-w-0 flex-1 bg-gray-50 rounded-xl px-3 py-2">
                      <p className="text-[11px] text-gray-500"><span className="font-semibold text-gray-800">{c.by || c.byEmail}</span> · {fmtDate(new Date(c.at), locale)} {fmtTime(new Date(c.at), locale)}</p>
                      <p className="text-sm text-gray-800 whitespace-pre-wrap break-words mt-0.5">{c.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {perms.comment ? (
                <form onSubmit={e => { e.preventDefault(); if (comment.trim()) { actions.onComment(comment); setComment(''); } }}>
                  <Textarea aria-label={t.commentPlaceholder} placeholder={t.commentPlaceholder} value={comment}
                    onChange={e => setComment(e.target.value)} rows={3} maxLength={2000} />
                  <div className="flex justify-end mt-2">
                    <Button type="submit" variant="primary" size="sm" disabled={busy || !comment.trim()}>{t.postComment}</Button>
                  </div>
                </form>
              ) : <p className="text-[11px] text-gray-400 flex items-center gap-1"><Lock size={11} /> {t.commentNotAllowed}</p>}
            </div>
          )}

          {tab === 'history' && (
            task.history.length === 0 ? <p className="text-sm text-gray-400">{t.historyEmpty}</p> : (
              <ol className="relative border-l border-gray-100 ml-2 space-y-3">
                {[...task.history].reverse().map((h, i) => (
                  <li key={`${h.at}-${i}`} className="ml-4">
                    <span className="absolute -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-gray-200" />
                    <p className="text-sm text-gray-800">
                      <span className="font-semibold">{h.by || h.byEmail || t.someone}</span>{' '}
                      {label(t.historyActions, h.action)}
                      {h.detail && <span className="text-gray-500"> · {h.action === 'changed' ? h.detail.replace(/^(\w+)/, m => label(t.fieldNames, m)) : h.action === 'trimmed' ? t.trimmedDetail.replace('{n}', h.detail) : label(t.types, label(t.statuses, h.detail))}</span>}
                    </p>
                    <p className="text-[11px] text-gray-400">{fmtDate(new Date(h.at), locale, { month: 'short', day: 'numeric', year: 'numeric' })} {fmtTime(new Date(h.at), locale)}</p>
                  </li>
                ))}
              </ol>
            )
          )}
        </div>
      </aside>
    </div>
  );
}
