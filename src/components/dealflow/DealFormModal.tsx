import { useMemo, useState } from 'react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import type { DealInput, DealOptions } from '../../services/crmDealPipeline';
import type { CRMPortfolioRecord } from '../../services/crmPortfolio';
import type { CrmUserLite } from '../../services/zohoApi';
import { type DealText } from './dealUi';
import { label } from './dealHelpers';

export interface ApplicationChoice { id: string; companyName: string; founderName: string; taken: boolean }

type Errors = Partial<Record<keyof DealInput | 'link', string>>;

export default function DealFormModal({
  mode, initial, options, applications, companies, users, saving, error, t, onSave, onClose,
}: {
  mode: 'add' | 'edit';
  initial: DealInput;
  options: DealOptions;
  applications: ApplicationChoice[];
  companies: CRMPortfolioRecord[];
  users: CrmUserLite[];
  saving: boolean;
  error: React.ReactNode;
  t: DealText;
  onSave: (input: DealInput) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<DealInput>(initial);
  const [errors, setErrors] = useState<Errors>({});

  const set = (key: keyof DealInput) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      setForm(prev => ({ ...prev, [key]: value }));
      if (errors[key]) setErrors(prev => ({ ...prev, [key]: undefined }));
    };

  const appOptions = useMemo(() => applications.map(a => ({
    value: a.id,
    label: `${a.companyName || '—'}${a.founderName ? ` · ${a.founderName}` : ''}${a.taken ? ` (${t.fApplicationTaken})` : ''}`,
  })), [applications, t.fApplicationTaken]);
  const companyOptions = useMemo(() => [
    { value: '', label: '—' },
    ...companies.map(c => ({ value: c.id, label: c.companyName || '—' })),
  ], [companies]);
  const userOptions = useMemo(() => [
    { value: '', label: mode === 'add' ? t.fOwnerDefault : '—' },
    ...users.map(u => ({ value: u.id, label: u.full_name })),
  ], [users, mode, t.fOwnerDefault]);

  function pickApplication(id: string) {
    const app = applications.find(a => a.id === id);
    setErrors(prev => ({ ...prev, applicationId: undefined, link: undefined }));
    setForm(prev => {
      const match = app ? companies.find(c => c.companyName.trim().toLowerCase() === app.companyName.trim().toLowerCase()) : undefined;
      return {
        ...prev,
        applicationId: id,
        name: prev.name.trim() ? prev.name : app?.companyName ?? '',
        companyId: prev.companyId || match?.id || '',
        source: 'Application',
      };
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!form.name.trim()) next.name = t.errRequired;
    if (!form.stage) next.stage = t.errRequired;
    if (!form.applicationId && !form.companyId) next.link = t.errLink;
    const taken = applications.find(a => a.id === form.applicationId)?.taken;
    if (mode === 'add' && taken) next.applicationId = t.duplicate;
    for (const k of ['expectedAmount', 'preMoney'] as const) {
      const v = form[k].trim();
      if (v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)) next[k] = t.errNumber;
    }
    for (const k of ['probability', 'targetOwnership'] as const) {
      const v = form[k].trim();
      if (v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 100)) next[k] = t.errPercent;
    }
    if (form.nextAction.trim() && !form.nextActionDate) next.nextActionDate = t.errDateNeeded;
    setErrors(next);
    if (Object.keys(next).length === 0) onSave(form);
  }

  const section = (text: string) => <h3 className="col-span-full text-xs font-semibold text-gray-400 uppercase tracking-wider mt-2">{text}</h3>;
  const cur = form.currency && form.currency !== 'Other' ? ` (${form.currency})` : '';
  const opts = (values: string[]) => values.map(v => ({ value: v, label: v }));

  return (
    <ModalFrame
      title={mode === 'add' ? t.formAddTitle : t.formEditTitle.replace('{name}', initial.name)}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
          <Button type="submit" form="deal-form" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
        </>
      }
    >
      <form id="deal-form" onSubmit={submit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <p className="col-span-full text-xs text-gray-400">{t.requiredNote}</p>
        {error && <div role="alert" className="col-span-full bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3">{error}</div>}

        {section(t.sectionOrigin)}
        <div className="col-span-full">
          {appOptions.length === 0 ? (
            <p className="text-sm text-gray-500">{t.fNoApplications}</p>
          ) : (
            <>
              <Select label={t.fApplication} value={form.applicationId} onChange={e => pickApplication(e.target.value)}
                options={appOptions} placeholder={t.fApplicationPlaceholder} error={errors.applicationId}
                disabled={mode === 'edit' && !!initial.applicationId} />
              <p className="mt-1 text-xs text-gray-400">{t.fApplicationHelp}</p>
            </>
          )}
        </div>
        <div className="col-span-full">
          <Select label={t.fCompany} value={form.companyId} onChange={set('companyId')} options={companyOptions} />
          <p className="mt-1 text-xs text-gray-400">{t.fCompanyHelp}</p>
          {errors.link && <p className="mt-1 text-xs text-red-600">{errors.link}</p>}
        </div>

        {section(t.sectionDeal)}
        <div className="col-span-full"><Input label={`${t.fName} *`} value={form.name} onChange={set('name')} error={errors.name} /></div>
        <div>
          <Select label={`${t.fStage} *`} value={form.stage} onChange={set('stage')} options={opts(options.stages)}
            error={errors.stage} disabled={mode === 'edit'} />
          {mode === 'edit' && <p className="mt-1 text-xs text-gray-400">{t.fStageHelp}</p>}
        </div>
        <Select label={t.fPriority} value={form.priority} onChange={set('priority')}
          options={options.priorities.map(p => ({ value: p, label: label(t.priorities, p) }))} />
        <Select label={t.fOwner} value={form.ownerId} onChange={set('ownerId')} options={userOptions} />
        <Select label={t.fSource} value={form.source} onChange={set('source')} options={opts(options.sources)} />
        <Input label={`${t.fAmount}${cur}`} type="number" step="any" min="0" value={form.expectedAmount} onChange={set('expectedAmount')} error={errors.expectedAmount} />
        <Select label={t.fCurrency} value={form.currency} onChange={set('currency')} options={opts(options.currencies)} />
        <Input label={t.fProbability} type="number" step="1" min="0" max="100" value={form.probability} onChange={set('probability')} error={errors.probability} />
        <Input label={t.fClose} type="date" value={form.expectedCloseDate} onChange={set('expectedCloseDate')} />

        {section(t.sectionNext)}
        <Input label={t.fNextAction} value={form.nextAction} onChange={set('nextAction')} placeholder={t.fNextActionPlaceholder} maxLength={255} />
        <Input label={t.fNextActionDate} type="date" value={form.nextActionDate} onChange={set('nextActionDate')} error={errors.nextActionDate} />

        {section(t.sectionTerms)}
        <Select label={t.fRound} value={form.round} onChange={set('round')} options={opts(options.rounds)} placeholder="—" />
        <Select label={t.fInstrument} value={form.instrument} onChange={set('instrument')} options={opts(options.instruments)} placeholder="—" />
        <Input label={`${t.fPreMoney}${cur}`} type="number" step="any" min="0" value={form.preMoney} onChange={set('preMoney')} error={errors.preMoney} />
        <Input label={t.fTargetOwnership} type="number" step="any" min="0" max="100" value={form.targetOwnership} onChange={set('targetOwnership')} error={errors.targetOwnership} />
        <Input label={t.fLeadInvestor} value={form.leadInvestor} onChange={set('leadInvestor')} maxLength={255} />
        <Input label={t.fCoInvestors} value={form.coInvestors} onChange={set('coInvestors')} maxLength={255} />
        <Input label={t.fTermSheetDate} type="date" value={form.termSheetDate} onChange={set('termSheetDate')} />
        <div className="col-span-full"><Textarea label={t.fThesis} value={form.thesis} onChange={set('thesis')} rows={3} /></div>
      </form>
    </ModalFrame>
  );
}
