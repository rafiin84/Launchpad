import { useMemo, useState } from 'react';
import { Link2, Plus, X } from 'lucide-react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import { cn } from '../../lib/cn';
import { ASSIGNEE, ITEM_TYPES, PRIORITIES, REMINDER_CHOICES, REPEATS, STATUSES, TIMED_TYPES, parseTime, type Person } from '../../lib/tasksCalendar';
import { LINK_KINDS, type LinkKind, type TaskInput } from '../../services/crmTasksCalendar';
import type { CrmUserLite } from '../../services/zohoApi';
import { label, reminderLabel, typeStyle, type TaskText } from './taskFormat';
import { safeUrl } from './taskView';

export interface Choice { id: string; label: string }
/** Link choices per kind, plus (investors) the founder companies an item can be shared with. */
export type LinkChoices = Partial<Record<LinkKind, Choice[]>> & { shareCompanies?: Choice[] };

type Errors = Partial<Record<keyof TaskInput, string>>;

/** Monday-first, as the calendar shows them. */
const WEEK_ORDER = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

export default function TaskFormModal({
  mode, initial, users, linkChoices, linksLoading, saving, error, t, onSave, onClose, role = 'Investor', investorContacts = [],
}: {
  /** Founder: the investor team shown on Investor Relations — people a founder can assign to. */
  investorContacts?: Array<{ name: string; email: string; title: string }>;
  mode: 'add' | 'edit';
  /** Founder: no CRM-user assignee or investor links; a text assignee and "share with investors" instead. */
  role?: 'Investor' | 'Founder';
  initial: TaskInput;
  users: CrmUserLite[];
  linkChoices: LinkChoices;
  linksLoading: boolean;
  saving: boolean;
  error: React.ReactNode;
  t: TaskText;
  onSave: (input: TaskInput) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<TaskInput>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [guest, setGuest] = useState('');
  const [showLinks, setShowLinks] = useState(() => Object.values(initial.links).some(Boolean));
  const timed = TIMED_TYPES.has(form.type);
  const recurring = form.repeats !== 'None';

  const update = <K extends keyof TaskInput>(key: K, value: TaskInput[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: undefined }));
  };
  const set = (key: keyof TaskInput) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => update(key, e.target.value as never);

  const userOptions = useMemo(() => [
    { value: '', label: t.fUnassigned },
    ...users.map(u => ({ value: u.id, label: u.full_name })),
    ...(linkChoices.shareCompanies ? [{ value: '__founder', label: t.fAssignFounder }] : []),
  ], [users, t.fUnassigned, t.fAssignFounder, linkChoices.shareCompanies]);

  // Founder: their own team (a typed name) or someone on the investor team (by email).
  const founderOptions = useMemo(() => [
    { value: '', label: t.fUnassigned },
    { value: '__team', label: t.fAssignMyTeam },
    ...investorContacts.filter(c => c.email).map(c => ({ value: `inv:${c.email}`, label: `${c.name}${c.title ? ` · ${c.title}` : ''} — ${t.fInvestorTeam}` })),
  ], [investorContacts, t.fUnassigned, t.fAssignMyTeam, t.fInvestorTeam]);
  const founderChoice = form.assigneeKind === ASSIGNEE.investorContact && form.assigneeEmail ? `inv:${form.assigneeEmail}`
    : form.assigneeKind === ASSIGNEE.founderTeam || (!form.assigneeKind && form.founderAssignee) ? '__team' : '';
  function pickFounderAssignee(v: string) {
    if (v.startsWith('inv:')) {
      const c = investorContacts.find(x => `inv:${x.email}` === v);
      setForm(prev => ({ ...prev, assigneeKind: ASSIGNEE.investorContact, assigneeEmail: c?.email ?? '', founderAssignee: c?.name ?? '' }));
    } else if (v === '__team') {
      setForm(prev => ({ ...prev, assigneeKind: ASSIGNEE.founderTeam, assigneeEmail: '', founderAssignee: prev.assigneeKind === ASSIGNEE.investorContact ? '' : prev.founderAssignee }));
    } else {
      setForm(prev => ({ ...prev, assigneeKind: '', assigneeEmail: '', founderAssignee: '' }));
    }
  }
  function pickInvestorAssignee(v: string) {
    if (v === '__founder') setForm(prev => ({ ...prev, assignedId: '', assigneeKind: ASSIGNEE.founder, shareWithFounder: true }));
    else setForm(prev => ({ ...prev, assignedId: v, assigneeKind: v ? ASSIGNEE.crmUser : '' }));
  }
  const toFounder = form.assigneeKind === ASSIGNEE.founder;
  const toInvestor = form.assigneeKind === ASSIGNEE.investorContact;

  function pickType(type: string) {
    setForm(prev => {
      const next = { ...prev, type };
      // Carry the date across when switching between a due item and a timed one.
      if (TIMED_TYPES.has(type) && !prev.startDate && prev.dueDate) {
        next.startDate = prev.dueDate; next.startTime = prev.dueTime || '10:00';
      } else if (!TIMED_TYPES.has(type) && !prev.dueDate && prev.startDate) {
        next.dueDate = prev.startDate; next.dueTime = prev.startTime;
      }
      return next;
    });
    setErrors({});
  }

  function addAttendee(p: Person) {
    if (!p.email || form.attendees.some(a => a.email.toLowerCase() === p.email.toLowerCase())) return;
    update('attendees', [...form.attendees, p]);
  }

  function addGuest() {
    const email = guest.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setErrors(prev => ({ ...prev, attendees: t.errEmail })); return; }
    addAttendee({ id: '', name: email, email });
    setGuest('');
  }

  function toggleDay(code: string) {
    update('repeatOn', form.repeatOn.includes(code) ? form.repeatOn.filter(d => d !== code) : [...form.repeatOn, code]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!form.subject.trim()) next.subject = t.errRequired;
    if (role === 'Investor' && (form.shareWithFounder || form.assigneeKind === ASSIGNEE.founder) && !form.founderCompanyId) next.founderCompanyId = t.errRequired;
    if (role === 'Founder' && founderChoice === '__team' && !form.founderAssignee.trim()) next.founderAssignee = t.errRequired;
    if (timed) {
      if (!form.startDate) next.startDate = t.errRequired;
      if (!parseTime(form.startTime)) next.startTime = t.errTime;
      if (form.endTime && !parseTime(form.endTime)) next.endTime = t.errTime;
      if (form.startDate && parseTime(form.startTime) && form.endTime && parseTime(form.endTime)) {
        const start = `${form.startDate}T${form.startTime.padStart(5, '0')}`;
        const end = `${form.endDate || form.startDate}T${form.endTime.padStart(5, '0')}`;
        if (end <= start) next.endTime = t.errEndBeforeStart;
      }
      if (form.meetingLink.trim() && !safeUrl(form.meetingLink)) next.meetingLink = t.errUrl;
    } else if (form.dueTime && !parseTime(form.dueTime)) {
      next.dueTime = t.errTime;
    } else if (form.dueTime && !form.dueDate) {
      next.dueDate = t.errDateForTime;
    }
    if (recurring) {
      const first = timed ? form.startDate : form.dueDate;
      if (!first) next.repeats = t.errRepeatNeedsDate;
      const every = Number(form.repeatEvery);
      if (!Number.isInteger(every) || every < 1 || every > 99) next.repeatEvery = t.errEvery;
      if (form.repeatUntil && first && form.repeatUntil < first) next.repeatUntil = t.errUntil;
    }
    if (form.reminderMinutes && !(timed ? form.startDate : form.dueDate)) next.reminderMinutes = t.errReminderNeedsDate;
    setErrors(next);
    if (Object.keys(next).length === 0) onSave(form);
  }

  const section = (text: string) => <h3 className="col-span-full text-xs font-semibold text-gray-400 uppercase tracking-wider mt-2">{text}</h3>;
  const opts = (values: readonly string[], map: Record<string, string>) => values.map(v => ({ value: v, label: label(map, v) }));
  const linkCount = Object.values(form.links).filter(Boolean).length;

  return (
    <ModalFrame
      title={mode === 'add' ? t.formAddTitle : t.formEditTitle}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
          <Button type="submit" form="task-form" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {error && <div role="alert" className="col-span-full bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3">{error}</div>}

        <div className="col-span-full">
          <p className="block text-sm font-medium text-gray-700 mb-1.5">{t.fType}</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.fType}>
            {ITEM_TYPES.map(type => {
              const st = typeStyle(type);
              const on = form.type === type;
              return (
                <button key={type} type="button" role="radio" aria-checked={on} onClick={() => pickType(type)}
                  className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                    on ? cn(st.chip, 'ring-2 ring-offset-1 ring-gray-900/10') : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50')}>
                  <st.icon size={13} /> {label(t.types, type)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="col-span-full">
          <Input label={`${t.fSubject} *`} value={form.subject} onChange={set('subject')} error={errors.subject} maxLength={120}
            placeholder={timed ? t.fSubjectMeetingPh : t.fSubjectTaskPh} autoFocus />
        </div>

        {section(t.sectionWhen)}
        {timed ? (
          <>
            <Input label={`${t.fStartDate} *`} type="date" value={form.startDate} onChange={set('startDate')} error={errors.startDate} />
            <Input label={`${t.fStartTime} *`} type="time" value={form.startTime} onChange={set('startTime')} error={errors.startTime} />
            <Input label={t.fEndDate} type="date" value={form.endDate} onChange={set('endDate')} min={form.startDate || undefined} />
            <Input label={t.fEndTime} type="time" value={form.endTime} onChange={set('endTime')} error={errors.endTime} />
          </>
        ) : (
          <>
            <Input label={t.fDueDate} type="date" value={form.dueDate} onChange={set('dueDate')} error={errors.dueDate} />
            <div>
              <Input label={t.fDueTime} type="time" value={form.dueTime} onChange={set('dueTime')} error={errors.dueTime} />
              <p className="mt-1 text-xs text-gray-400">{t.fDueTimeHelp}</p>
            </div>
          </>
        )}
        <Select label={t.fReminder} value={form.reminderMinutes} onChange={set('reminderMinutes')} error={errors.reminderMinutes}
          options={[{ value: '', label: t.remNone }, ...REMINDER_CHOICES.map(m => ({ value: String(m), label: reminderLabel(m, t) }))]} />
        <Select label={t.fRepeats} value={form.repeats} onChange={set('repeats')} error={errors.repeats}
          options={opts(REPEATS, t.repeats)} />

        {recurring && (
          <div className="col-span-full bg-gray-50 border border-gray-100 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {form.repeats !== 'Weekdays' && (
              <Input label={t.fRepeatEvery.replace('{unit}', label(t.repeatUnits, form.repeats))} type="number" min="1" max="99" step="1"
                value={form.repeatEvery} onChange={set('repeatEvery')} error={errors.repeatEvery} />
            )}
            <Input label={t.fRepeatUntil} type="date" value={form.repeatUntil} onChange={set('repeatUntil')} error={errors.repeatUntil} />
            {form.repeats === 'Weekly' && (
              <div className="col-span-full">
                <p className="text-sm font-medium text-gray-700 mb-1.5">{t.fRepeatOn}</p>
                <div className="flex flex-wrap gap-1.5">
                  {WEEK_ORDER.map(code => (
                    <button key={code} type="button" onClick={() => toggleDay(code)} aria-pressed={form.repeatOn.includes(code)}
                      className={cn('w-10 h-8 rounded-full text-xs font-medium border transition-colors',
                        form.repeatOn.includes(code) ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100')}>
                      {t.weekdaysShort[code]}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-gray-400">{t.fRepeatOnHelp}</p>
              </div>
            )}
            <p className="col-span-full text-xs text-gray-500">{t.fRecurringHelp}</p>
          </div>
        )}

        {section(t.sectionPeople)}
        <Select label={t.fPriority} value={form.priority} onChange={set('priority')} options={opts(PRIORITIES, t.priorities)} />
        <Select label={t.fStatus} value={form.status} onChange={set('status')} options={opts(STATUSES, t.statuses)} />
        {role === 'Founder' ? (
          <div className="col-span-full grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Select label={t.fAssignee} value={founderChoice} onChange={e => pickFounderAssignee(e.target.value)} options={founderOptions} />
              <p className="mt-1 text-xs text-gray-400">{investorContacts.length ? t.fAssignFounderHelp : t.fNoInvestorTeam}</p>
            </div>
            {founderChoice === '__team' && <Input label={t.fFounderAssignee} placeholder={t.fFounderAssigneePh} value={form.founderAssignee} onChange={set('founderAssignee')} maxLength={150} error={errors.founderAssignee} />}
          </div>
        ) : (
          <div className="col-span-full">
            <Select label={t.fAssignee} value={toFounder ? '__founder' : form.assignedId} onChange={e => pickInvestorAssignee(e.target.value)} options={userOptions} />
            <p className="mt-1 text-xs text-gray-400">{toFounder ? t.fAssignFounderNote : t.fAssigneeHelp}</p>
          </div>
        )}

        {role === 'Founder' ? (
          <label className="col-span-full flex items-start gap-2.5 rounded-full border border-gray-100 bg-gray-50/60 px-3 py-2.5 cursor-pointer">
            <input type="checkbox" className="mt-0.5 rounded border-gray-300" checked={form.shareWithInvestors || toInvestor} disabled={toInvestor} onChange={e => update('shareWithInvestors', e.target.checked)} />
            <span><span className="block text-sm font-medium text-gray-800">{t.fShareWithInvestors}</span><span className="block text-xs text-gray-500">{t.fShareInvestorsHelp}</span></span>
          </label>
        ) : linkChoices.shareCompanies && (
          <div className="col-span-full rounded-xl border border-indigo-100 bg-indigo-50/40 px-3 py-2.5 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" className="mt-0.5 rounded border-gray-300" checked={form.shareWithFounder || toFounder} disabled={toFounder} onChange={e => update('shareWithFounder', e.target.checked)} />
              <span><span className="block text-sm font-medium text-gray-800">{t.fShareWithFounder}</span><span className="block text-xs text-gray-500">{t.fShareHelp}</span></span>
            </label>
            {(form.shareWithFounder || toFounder) && (
              <Select label={t.fShareCompany} value={form.founderCompanyId} onChange={set('founderCompanyId')} error={errors.founderCompanyId}
                options={[{ value: '', label: '—' }, ...linkChoices.shareCompanies.map(c => ({ value: c.id, label: c.label }))]} />
            )}
          </div>
        )}

        {timed && (
          <div className="col-span-full">
            <p className="text-sm font-medium text-gray-700 mb-1.5">{t.fAttendees}</p>
            {form.attendees.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {form.attendees.map(a => (
                  <span key={a.email} className="inline-flex items-center gap-1 text-xs bg-sky-50 text-sky-800 border border-sky-100 rounded-full pl-2.5 pr-1 py-0.5">
                    {a.name || a.email}{!a.id && <span className="text-sky-500">· {t.guest}</span>}
                    <button type="button" onClick={() => update('attendees', form.attendees.filter(x => x.email !== a.email))}
                      aria-label={t.removeAttendee.replace('{name}', a.name || a.email)} className="p-0.5 rounded-full hover:bg-sky-100"><X size={11} /></button>
                  </span>
                ))}
              </div>
            )}
            <div className={cn('grid grid-cols-1 gap-2', role === 'Investor' && 'sm:grid-cols-2')}>
              {role === 'Investor' && <Select aria-label={t.fAddAttendee} value="" onChange={e => {
                const u = users.find(x => x.id === e.target.value);
                if (u) addAttendee({ id: u.id, name: u.full_name, email: u.email });
              }} options={[{ value: '', label: t.fAddAttendee }, ...users.filter(u => !form.attendees.some(a => a.email.toLowerCase() === u.email.toLowerCase())).map(u => ({ value: u.id, label: u.full_name }))]} />}
              <div className="flex gap-2">
                <Input aria-label={t.fGuestEmail} placeholder={t.fGuestEmail} value={guest} onChange={e => setGuest(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addGuest(); } }} />
                <Button type="button" variant="outline" onClick={addGuest} aria-label={t.addGuest}><Plus size={14} /></Button>
              </div>
            </div>
            {errors.attendees && <p className="mt-1 text-xs text-red-600">{errors.attendees}</p>}
          </div>
        )}
        {timed && (
          <>
            <Input label={t.fLocation} value={form.location} onChange={set('location')} maxLength={255} />
            <Input label={t.fMeetingLink} value={form.meetingLink} onChange={set('meetingLink')} error={errors.meetingLink} maxLength={255} placeholder="https://" />
          </>
        )}

        {role === 'Investor' && <div className="col-span-full">
          <button type="button" onClick={() => setShowLinks(v => !v)} aria-expanded={showLinks}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:text-gray-800 mt-2">
            <Link2 size={13} /> {t.sectionLinks}{linkCount > 0 ? ` (${linkCount})` : ''}
          </button>
        </div>}
        {role === 'Investor' && showLinks && (
          <div className="col-span-full grid grid-cols-1 sm:grid-cols-2 gap-3">
            {linksLoading && <p className="col-span-full text-xs text-gray-400">{t.loadingLinks}</p>}
            {LINK_KINDS.map(kind => {
              const choices = linkChoices[kind];
              const current = form.links[kind] ?? '';
              if (!choices && !current) return null;
              const list = choices ?? [];
              const options = [{ value: '', label: '—' }, ...list.map(c => ({ value: c.id, label: c.label }))];
              if (current && !list.some(c => c.id === current)) options.push({ value: current, label: t.linkedRecord });
              return (
                <Select key={kind} label={t.linkKinds[kind]} value={current} options={options}
                  onChange={e => update('links', { ...form.links, [kind]: e.target.value })} />
              );
            })}
            <p className="col-span-full text-xs text-gray-400">{t.linksHelp}</p>
          </div>
        )}

        <div className="col-span-full"><Textarea label={t.fDescription} value={form.description} onChange={set('description')} rows={3} maxLength={5000} /></div>
      </form>
    </ModalFrame>
  );
}
