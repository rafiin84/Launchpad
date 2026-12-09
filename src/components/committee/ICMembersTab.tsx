import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';
import type { Attendance, CommitteeMember } from '../../lib/investmentCommittee';
import type { CrmUserLite } from '../../services/zohoApi';
import { Notice } from '../dealflow/dealUi';
import { initials, label } from '../dealflow/dealHelpers';
import MembersEditor from './MembersEditor';
import { Section, type ICText } from './icUi';

const ATTENDANCE: Attendance[] = ['present', 'absent', 'unknown'];

export default function ICMembersTab({
  members, canEdit, t, loadUsers, onSaveMembers, onAttendance,
}: {
  members: CommitteeMember[];
  canEdit: boolean;
  t: ICText;
  loadUsers: () => Promise<CrmUserLite[]>;
  onSaveMembers: (m: CommitteeMember[]) => Promise<string | null>;
  onAttendance: (email: string, a: Attendance) => Promise<string | null>;
}) {
  const [editing, setEditing] = useState<{ draft: CommitteeMember[]; users: CrmUserLite[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  async function startEdit() {
    setBusy('load');
    const users = await loadUsers();
    setBusy('');
    setEditing({ draft: members, users });
  }
  async function save() {
    if (!editing) return;
    setBusy('save'); setNotice(null);
    const err = await onSaveMembers(editing.draft);
    setBusy('');
    setNotice(err ? { ok: false, message: err } : { ok: true, message: t.membersSaved });
    if (!err) setEditing(null);
  }
  async function mark(email: string, a: Attendance) {
    setBusy(email); setNotice(null);
    const err = await onAttendance(email, a);
    setBusy('');
    if (err) setNotice({ ok: false, message: err });
  }

  const label3 = (a: Attendance) => (a === 'present' ? t.present : a === 'absent' ? t.absent : t.unknownAttendance);

  return (
    <Section title={t.tabMembers} action={canEdit && !editing ? (
      <Button variant="outline" size="sm" onClick={() => void startEdit()} disabled={busy === 'load'}><Pencil size={12} className="mr-1" /> {t.editMembers}</Button>
    ) : undefined}>
      {editing ? (
        <div className="space-y-3">
          <MembersEditor members={editing.draft} users={editing.users} t={t} onChange={draft => setEditing(p => (p ? { ...p, draft } : p))} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)} disabled={busy === 'save'}>{t.cancel}</Button>
            <Button variant="primary" onClick={() => void save()} disabled={busy === 'save' || !editing.draft.some(m => m.voting)}>{busy === 'save' ? t.saving : t.save}</Button>
          </div>
          {!editing.draft.some(m => m.voting) && <p className="text-xs text-red-600">{t.errMembers}</p>}
        </div>
      ) : members.length === 0 ? <p className="text-sm text-gray-500">{t.noMembers}</p> : (
        <ul className="divide-y divide-gray-50">
          {members.map(m => (
            <li key={m.email} className="py-3 flex flex-wrap items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 text-[11px] font-bold flex items-center justify-center flex-shrink-0">{initials(m.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-gray-900 truncate">{m.name}</p>
                <p className="text-[11px] text-gray-400 truncate">{label(t.roles, m.role)} · {m.voting ? t.votingBadge : t.nonVotingBadge} · {m.email}</p>
              </div>
              <div className="inline-flex bg-gray-100 rounded-full p-0.5" role="radiogroup" aria-label={`${t.attendance} — ${m.name}`}>
                {ATTENDANCE.map(a => (
                  <button key={a} role="radio" aria-checked={m.attendance === a} disabled={!canEdit || busy === m.email}
                    onClick={() => { if (m.attendance !== a) void mark(m.email, a); }}
                    className={cn('px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors disabled:cursor-default',
                      m.attendance === a ? (a === 'present' ? 'bg-emerald-600 text-white' : a === 'absent' ? 'bg-gray-700 text-white' : 'bg-white text-gray-700 shadow-sm') : 'text-gray-500')}>
                    {label3(a)}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2"><Notice notice={notice} /></div>
    </Section>
  );
}
