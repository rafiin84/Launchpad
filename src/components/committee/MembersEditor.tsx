import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { MEMBER_ROLES, sameEmail, type CommitteeMember } from '../../lib/investmentCommittee';
import type { CrmUserLite } from '../../services/zohoApi';
import { label } from '../dealflow/dealHelpers';
import type { ICText } from './icUi';

export default function MembersEditor({
  members, users, t, onChange,
}: {
  members: CommitteeMember[];
  users: CrmUserLite[];
  t: ICText;
  onChange: (members: CommitteeMember[]) => void;
}) {
  const [pick, setPick] = useState('');
  const available = users.filter(u => !members.some(m => sameEmail(m.email, u.email)));

  function add() {
    const u = users.find(x => x.id === pick);
    if (!u) return;
    onChange([...members, { email: u.email, name: u.full_name, userId: u.id, role: 'Member', voting: true, attendance: 'unknown' }]);
    setPick('');
  }
  const patch = (email: string, p: Partial<CommitteeMember>) =>
    onChange(members.map(m => (sameEmail(m.email, email) ? { ...m, ...p } : m)));

  return (
    <div className="space-y-2">
      {members.map(m => (
        <div key={m.email} className="flex flex-wrap items-center gap-2 border border-gray-100 rounded-xl px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-gray-900 truncate">{m.name}</p>
            <p className="text-[11px] text-gray-400 truncate">{m.email}</p>
          </div>
          <select value={m.role} aria-label={t.role}
            onChange={e => patch(m.email, { role: e.target.value, voting: e.target.value === 'Observer' ? false : m.voting || m.role === 'Observer' })}
            className="text-xs bg-white border border-gray-200 rounded-lg px-2 py-1.5">
            {MEMBER_ROLES.map(r => <option key={r} value={r}>{label(t.roles, r)}</option>)}
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-gray-600">
            <input type="checkbox" className="rounded border-gray-300" checked={m.voting} disabled={m.role === 'Observer'}
              onChange={e => patch(m.email, { voting: e.target.checked })} />
            {t.voting}
          </label>
          <button type="button" onClick={() => onChange(members.filter(x => !sameEmail(x.email, m.email)))}
            aria-label={`${t.removeMember} ${m.name}`} className="p-1 text-gray-300 hover:text-red-500"><X size={14} /></button>
        </div>
      ))}
      {members.length === 0 && <p className="text-sm text-gray-500">{t.noMembers}</p>}
      <div className="flex gap-2">
        <select value={pick} onChange={e => setPick(e.target.value)} aria-label={t.chooseUser}
          className="flex-1 text-sm bg-white border border-gray-200 rounded-xl px-3 py-2">
          <option value="">{t.chooseUser}</option>
          {available.map(u => <option key={u.id} value={u.id}>{u.full_name} · {u.email}</option>)}
        </select>
        <Button type="button" variant="outline" onClick={add} disabled={!pick}><Plus size={14} className="mr-1.5" /> {t.addMember}</Button>
      </div>
      <p className="text-xs text-gray-400">{t.membersHelp}</p>
    </div>
  );
}
