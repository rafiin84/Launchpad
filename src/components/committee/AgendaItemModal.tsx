import { useState } from 'react';
import { Input, Select } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import type { AgendaInput } from '../../services/crmInvestmentCommittee';
import type { PipelineDeal } from '../../services/crmDealPipeline';
import type { ICText } from './icUi';

export default function AgendaItemModal({
  initial, deals, saving, error, t, onSave, onClose,
}: {
  initial: AgendaInput;
  deals: PipelineDeal[];
  saving: boolean;
  error: string;
  t: ICText;
  onSave: (input: AgendaInput) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<AgendaInput>(initial);
  const [titleError, setTitleError] = useState('');

  function pickDeal(id: string) {
    const d = deals.find(x => x.id === id);
    setForm(p => ({ ...p, dealId: id, dealName: d?.name ?? '', title: p.title.trim() ? p.title : d?.name ?? '' }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) { setTitleError(t.errRequired); return; }
    onSave(form);
  }

  return (
    <ModalFrame title={t.itemFormTitle} onClose={onClose}
      footer={<>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
        <Button type="submit" form="ic-item-form" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
      </>}>
      <form id="ic-item-form" onSubmit={submit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {error && <div role="alert" className="col-span-full bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3">{error}</div>}
        <div className="col-span-full">
          <Select label={t.fDeal} value={form.dealId} onChange={e => pickDeal(e.target.value)}
            options={[{ value: '', label: t.fDealNone }, ...deals.map(d => ({ value: d.id, label: `${d.name}${d.stage ? ` · ${d.stage}` : ''}` }))]} />
        </div>
        <div className="col-span-full">
          <Input label={`${t.fItemTitle} *`} value={form.title} onChange={e => { setForm(p => ({ ...p, title: e.target.value })); setTitleError(''); }} error={titleError} />
        </div>
        <Input label={t.fPresenter} value={form.presenter} onChange={e => setForm(p => ({ ...p, presenter: e.target.value }))} />
        <Input label={t.fDuration} type="number" min="0" step="5" value={form.durationMins} onChange={e => setForm(p => ({ ...p, durationMins: e.target.value }))} />
        <label className="col-span-full inline-flex items-center gap-2 text-sm font-medium text-gray-700">
          <input type="checkbox" className="rounded border-gray-300" checked={form.confidential} onChange={e => setForm(p => ({ ...p, confidential: e.target.checked }))} />
          {t.fItemConfidential}
        </label>
      </form>
    </ModalFrame>
  );
}
