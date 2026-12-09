import { useState } from 'react';
import { Info, Plus, Trash2 } from 'lucide-react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import {
  FUND_CATEGORIES, newId, toNumber, allocatedPercent, validateRound,
  type RoundErrors, type RoundInput, type UseOfFundsItem,
} from '../../lib/fundraising';
import { cn } from '../../lib/cn';
import { money, type FrText, type FundraisingOptions } from './fundraisingFormat';

const FUND_TINTS = ['bg-indigo-300', 'bg-emerald-300', 'bg-amber-300', 'bg-sky-300', 'bg-violet-300', 'bg-rose-300', 'bg-teal-300', 'bg-orange-300'];

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-100 p-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold text-gray-700 mb-3">
        <span className="w-5 h-5 rounded-full bg-gray-900 text-white text-[10px] flex items-center justify-center">{n}</span>{title}
      </h3>
      {children}
    </section>
  );
}

/** Add or edit one round (founder only). Confirmation fields are not part of this form — only an investor sets them. */
export default function RoundFormModal({ initial, isNew, options, saving, error, t, locale, onSave, onClose }: {
  initial: RoundInput; isNew: boolean; options: FundraisingOptions; saving: boolean; error: string; t: FrText; locale: string;
  onSave: (input: RoundInput) => void; onClose: () => void;
}) {
  const [v, setV] = useState<RoundInput>(initial);
  const [errors, setErrors] = useState<RoundErrors>({});
  const [dirty, setDirty] = useState(false);

  const set = <K extends keyof RoundInput>(k: K, value: RoundInput[K]) => {
    setV(p => ({ ...p, [k]: value })); setDirty(true);
    if (errors[k as keyof RoundErrors]) setErrors(e => ({ ...e, [k]: undefined }));
  };
  const setFund = (id: string, patch: Partial<UseOfFundsItem>) =>
    set('useOfFunds', v.useOfFunds.map(x => (x.id === id ? { ...x, ...patch } : x)));
  const addFund = () => set('useOfFunds', [...v.useOfFunds, { id: newId(), category: '', percent: null, amount: null, note: '' }]);

  const close = () => { if (saving) return; if (dirty && !window.confirm(t.discardConfirm)) return; onClose(); };
  const submit = () => { const e = validateRound(v); setErrors(e); if (Object.keys(e).length === 0) onSave(v); };

  const err = (k: keyof RoundErrors) => {
    const e = errors[k];
    return e === 'required' ? t.errRequired : e === 'number' ? t.errNumber : e === 'negative' ? t.errNegative
      : e === 'aboveTarget' ? t.errAboveTarget : e === 'beforeOpen' ? t.errBeforeOpen : e === 'over100' ? t.errOver100
        : e === 'percentRange' ? t.errPercent : undefined;
  };
  const opts = (list: FundraisingOptions['stages']) => [{ value: '', label: t.select }, ...list.map(o => ({ value: o.actual, label: o.display }))];
  const target = toNumber(v.targetRaise);
  const allocated = allocatedPercent(v.useOfFunds);
  const isConvertible = ['SAFE', 'Convertible Note', 'CCD'].includes(v.instrument);

  return (
    <ModalFrame title={isNew ? t.newRound : t.editRound} onClose={close} wide
      footer={<>
        <Button variant="outline" onClick={close} disabled={saving}>{t.cancel}</Button>
        <Button variant="primary" onClick={submit} disabled={saving}>{saving ? t.saving : t.save}</Button>
      </>}>
      <form onSubmit={e => { e.preventDefault(); submit(); }} noValidate className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}
        <p className="flex items-start gap-2 text-xs text-indigo-700 bg-indigo-50 rounded-xl px-3 py-2"><Info size={14} className="mt-0.5 shrink-0" />{t.visibilityNote}</p>
        <p className="text-[11px] text-gray-400">{t.requiredNote}</p>

        <Section n={1} title={t.sectionBasics}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2"><Input label={`${t.fName} *`} placeholder={t.fNamePh} value={v.name} onChange={e => set('name', e.target.value)} error={err('name')} /></div>
            <Select label={`${t.fStage} *`} value={v.stage} onChange={e => set('stage', e.target.value)} options={opts(options.stages)} error={err('stage')} />
            <Select label={`${t.fInstrument} *`} value={v.instrument} onChange={e => set('instrument', e.target.value)} options={opts(options.instruments)} error={err('instrument')} />
            <Select label={`${t.fStatus} *`} value={v.status} onChange={e => set('status', e.target.value)} options={opts(options.statuses)} error={err('status')} />
          </div>
        </Section>

        <Section n={2} title={t.sectionAmounts}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Select label={`${t.fCurrency} *`} value={v.currency} onChange={e => set('currency', e.target.value)} options={opts(options.currencies)} error={err('currency')} />
            <Input label={`${t.fTarget} *`} type="number" step="any" inputMode="decimal" value={v.targetRaise} onChange={e => set('targetRaise', e.target.value)} error={err('targetRaise')} />
            <Input label={t.fMinimum} type="number" step="any" inputMode="decimal" value={v.minimumRaise} onChange={e => set('minimumRaise', e.target.value)} error={err('minimumRaise')} />
            <div>
              <Input label={t.fRaised} type="number" step="any" inputMode="decimal" value={v.amountRaised} onChange={e => set('amountRaised', e.target.value)} error={err('amountRaised')} />
              <p className="mt-1 text-[11px] text-gray-400">{t.fRaisedHint}</p>
            </div>
            <Input label={t.fPreMoney} type="number" step="any" inputMode="decimal" value={v.preMoney} onChange={e => set('preMoney', e.target.value)} error={err('preMoney')} />
            {isConvertible && <>
              <Input label={t.fCap} type="number" step="any" inputMode="decimal" value={v.valuationCap} onChange={e => set('valuationCap', e.target.value)} error={err('valuationCap')} />
              <Input label={t.fDiscount} type="number" step="any" inputMode="decimal" value={v.discountRate} onChange={e => set('discountRate', e.target.value)} error={err('discountRate')} />
            </>}
            <Input label={t.fLead} value={v.leadInvestor} onChange={e => set('leadInvestor', e.target.value)} />
          </div>
        </Section>

        <Section n={3} title={t.sectionTimeline}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label={t.fOpened} type="date" value={v.openedOn} onChange={e => set('openedOn', e.target.value)} />
            <Input label={t.fTargetClose} type="date" value={v.targetCloseDate} onChange={e => set('targetCloseDate', e.target.value)} error={err('targetCloseDate')} />
            <Input label={t.fClosed} type="date" value={v.closedOn} onChange={e => set('closedOn', e.target.value)} error={err('closedOn')} />
          </div>
        </Section>

        <Section n={4} title={t.sectionFunds}>
          {v.useOfFunds.length > 0 && (
            <div className="mb-3">
              <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100">
                {v.useOfFunds.map((x, i) => x.percent ? <span key={x.id} className={FUND_TINTS[i % FUND_TINTS.length]} style={{ width: `${Math.min(100, x.percent)}%` }} /> : null)}
              </div>
              <p className={cn('mt-1 text-[11px]', allocated > 100 ? 'text-red-600' : 'text-gray-400')}>{t.fUseTotal.replace('{pct}', String(allocated))}</p>
            </div>
          )}
          <datalist id="fund-categories">{FUND_CATEGORIES.map(c => <option key={c} value={c} />)}</datalist>
          <div className="space-y-2">
            {v.useOfFunds.map((x, i) => (
              <div key={x.id} className="grid grid-cols-12 gap-2 items-end">
                <span className={cn('col-span-12 sm:col-span-1 hidden sm:block w-2.5 h-2.5 rounded-full mb-3.5', FUND_TINTS[i % FUND_TINTS.length])} />
                <div className="col-span-12 sm:col-span-4"><Input label={i === 0 ? t.fCategory : undefined} list="fund-categories" value={x.category} onChange={e => setFund(x.id, { category: e.target.value })} /></div>
                <div className="col-span-4 sm:col-span-2">
                  <Input label={i === 0 ? t.fPercent : undefined} type="number" step="any" value={x.percent ?? ''}
                    onChange={e => {
                      const p = toNumber(e.target.value);
                      setFund(x.id, { percent: p, amount: p !== null && target !== null ? Math.round((target * p) / 100) : x.amount });
                    }} />
                </div>
                <div className="col-span-8 sm:col-span-2">
                  <Input label={i === 0 ? t.fAmount : undefined} type="number" step="any" value={x.amount ?? ''} onChange={e => setFund(x.id, { amount: toNumber(e.target.value) })} />
                </div>
                <div className="col-span-10 sm:col-span-2"><Input label={i === 0 ? t.fNote : undefined} value={x.note} onChange={e => setFund(x.id, { note: e.target.value })} /></div>
                <button type="button" onClick={() => set('useOfFunds', v.useOfFunds.filter(y => y.id !== x.id))} aria-label={t.fRemove}
                  className="col-span-2 sm:col-span-1 mb-1 p-2 rounded-full text-gray-400 hover:text-rose-500 hover:bg-rose-50 justify-self-end"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          {err('useOfFunds') && <p className="mt-2 text-xs text-red-600">{err('useOfFunds')}</p>}
          <button type="button" onClick={addFund} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-full px-3 py-1.5">
            <Plus size={12} />{t.fAddFund}
          </button>
          {target !== null && v.useOfFunds.some(x => x.amount) && (
            <p className="mt-2 text-[11px] text-gray-400">{t.fTarget}: {money(target, v.currency, locale)}</p>
          )}
        </Section>

        <Section n={5} title={t.sectionDetails}>
          <Textarea label={t.fSupporting} value={v.supportingDetails} onChange={e => set('supportingDetails', e.target.value)} rows={4} />
          <p className="mt-1 text-[11px] text-gray-400">{t.fSupportingHint}</p>
        </Section>
      </form>
    </ModalFrame>
  );
}
