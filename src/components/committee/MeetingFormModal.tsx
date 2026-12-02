import { useState } from 'react';
import { Input, Select } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import { quorumRequired, votingMembers, type CommitteeMember } from '../../lib/investmentCommittee';
import type { ICOptions, MeetingInput } from '../../services/crmInvestmentCommittee';
import type { CrmUserLite } from '../../services/zohoApi';
import { label } from '../dealflow/dealHelpers';
import MembersEditor from './MembersEditor';
import type { ICText } from './icUi';


export default function MeetingFormModal({
  mode, initial, initialMembers, options, users, saving, error, t, onSave, onClose,
}: {
  mode: 'add' | 'edit';
  initial: MeetingInput;
  /** Members are edited here only when scheduling; afterwards on the Members tab, so each change is its own history entry. */
  initialMembers: CommitteeMember[] | null;
  options: ICOptions;
  users: CrmUserLite[];
  saving: boolean;
  error: string;
  t: ICText;
  onSave: (input: MeetingInput, members: CommitteeMember[] | null) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<MeetingInput>(initial);
  const [members, setMembers] = useState<CommitteeMember[] | null>(initialMembers);
  const [errors, setErrors] = useState<Partial<Record<keyof MeetingInput | 'members', string>>>({});
  const set = (key: keyof MeetingInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm(p => ({ ...p, [key]: value }));
    setErrors(p => ({ ...p, [key]: undefined }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.title.trim()) next.title = t.errRequired;
    if (!form.date) next.date = t.errRequired;
    const q = form.quorum.trim();
    if (q && (!Number.isInteger(Number(q)) || Number(q) < 1)) next.quorum = t.errNumber;
    if (members && votingMembers(members).length === 0) next.members = t.errMembers;
    setErrors(next);
    if (Object.keys(next).length === 0) onSave(form, members);
  }

  const majority = members ? quorumRequired(members, null) : null;

  return (
    <ModalFrame
      title={mode === 'add' ? t.formNewTitle : t.formEditTitle.replace('{name}', initial.title)}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
          <Button type="submit" form="ic-meeting-form" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
        </>
      }
    >
      <form id="ic-meeting-form" onSubmit={submit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <p className="col-span-full text-xs text-gray-400">{t.requiredNote}</p>
        {error && <div role="alert" className="col-span-full bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3">{error}</div>}
        <div className="col-span-full"><Input label={`${t.fTitle} *`} value={form.title} onChange={set('title')} error={errors.title} maxLength={120} /></div>
        <Input label={`${t.fDate} *`} type="datetime-local" value={form.date} onChange={set('date')} error={errors.date} />
        <Select label={t.fStatus} value={form.status} onChange={set('status')} options={options.statuses.map(s => ({ value: s, label: label(t.statuses, s) }))} />
        <Input label={t.fLocation} value={form.location} onChange={set('location')} maxLength={255} />
        <Input label={t.fLink} value={form.link} onChange={set('link')} maxLength={255} placeholder="https://" />
        <div>
          <Input label={t.fQuorum} type="number" min="1" step="1" value={form.quorum} onChange={set('quorum')} error={errors.quorum} />
          {majority !== null && <p className="mt-1 text-xs text-gray-400">{t.fQuorumHelp.replace('{n}', String(majority))}</p>}
        </div>
        <div>
          <Select label={t.fRule} value={form.rule} onChange={set('rule')} options={options.rules.map(r => ({ value: r, label: label(t.rules, r) }))} />
          <p className="mt-1 text-xs text-gray-400">{t.fRuleHelp}</p>
        </div>
        <div className="col-span-full">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700">
            <input type="checkbox" className="rounded border-gray-300" checked={form.confidential}
              onChange={e => setForm(p => ({ ...p, confidential: e.target.checked }))} />
            {t.fConfidential}
          </label>
          <p className="mt-1 text-xs text-gray-400">{t.fConfidentialHelp}</p>
        </div>
        {members && (
          <div className="col-span-full">
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{t.sectionMembers}</h3>
            <MembersEditor members={members} users={users} t={t} onChange={m => { setMembers(m); setErrors(p => ({ ...p, members: undefined })); }} />
            {errors.members && <p className="mt-1 text-xs text-red-600">{errors.members}</p>}
          </div>
        )}
      </form>
    </ModalFrame>
  );
}
