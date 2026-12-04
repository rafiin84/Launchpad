import { useState } from 'react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import { CATEGORIES, PRIORITIES, STATUSES, metricProgress, toNumber, validateMilestone, type MilestoneErrors, type MilestoneInput } from '../../lib/milestones';
import { cn } from '../../lib/cn';
import { catLabel, categoryMeta, priorityLabel, statusLabel, type MsText } from './milestonesFormat';

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-100 p-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold text-gray-700"><span className="w-5 h-5 rounded-full bg-gray-900 text-white text-[10px] flex items-center justify-center">{n}</span>{title}</h3>
      {hint && <p className="mt-1 text-[11px] text-gray-400">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Add or edit a milestone (founder). Picking a category is visual; a measurable target can fill progress for you. */
export default function MilestoneFormModal({ initial, isNew, rounds, today, saving, error, t, onSave, onClose }: {
  initial: MilestoneInput; isNew: boolean; rounds: Array<{ id: string; name: string }>; today: string;
  saving: boolean; error: string; t: MsText; onSave: (i: MilestoneInput) => void; onClose: () => void;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<MilestoneErrors>({});
  const [dirty, setDirty] = useState(false);
  const set = <K extends keyof MilestoneInput>(k: K, value: MilestoneInput[K]) => {
    setV(p => ({ ...p, [k]: value })); setDirty(true);
    if (errors[k]) setErrors(e => ({ ...e, [k]: undefined }));
  };
  const close = () => { if (saving) return; if (dirty && !window.confirm(t.discardConfirm)) return; onClose(); };
  const submit = () => { const e = validateMilestone(v, today); setErrors(e); if (!Object.keys(e).length) onSave(v); };
  const err = (k: keyof MilestoneInput) => {
    const e = errors[k];
    return e === 'required' ? t.errRequired : e === 'number' ? t.errNumber : e === 'range' ? t.errRange : e === 'beforeStart' ? t.errBeforeStart : e === 'future' ? t.errFuture : undefined;
  };
  const implied = metricProgress({ baselineValue: toNumber(v.baselineValue), targetValue: toNumber(v.targetValue), currentValue: toNumber(v.currentValue) });

  return (
    <ModalFrame title={isNew ? t.newMilestone : t.editMilestone} onClose={close} wide
      footer={<><Button variant="outline" onClick={close} disabled={saving}>{t.cancel}</Button><Button variant="primary" onClick={submit} disabled={saving}>{saving ? t.saving : t.save}</Button></>}>
      <form onSubmit={e => { e.preventDefault(); submit(); }} noValidate className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}
        <p className="text-[11px] text-gray-400">{t.requiredNote}</p>

        <Section n={1} title={t.sectionWhat}>
          <p className="text-xs font-medium text-gray-700 mb-2">{t.fCategory} *</p>
          <div role="radiogroup" aria-label={t.fCategory} className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
            {CATEGORIES.map(c => {
              const meta = categoryMeta(c);
              const on = v.category === c;
              return (
                <button key={c} type="button" role="radio" aria-checked={on} onClick={() => set('category', c)}
                  className={cn('flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center transition-all', on ? 'border-gray-900 bg-gray-50 shadow-sm' : 'border-gray-100 hover:border-gray-200')}>
                  <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center', meta.tile)}><meta.icon size={15} /></span>
                  <span className="text-[10px] font-medium text-gray-700 leading-tight">{catLabel(t, c)}</span>
                </button>
              );
            })}
          </div>
          {err('category') && <p className="mt-1 text-xs text-red-600">{err('category')}</p>}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2"><Input label={`${t.fTitle} *`} placeholder={t.fTitlePh} value={v.title} onChange={e => set('title', e.target.value)} error={err('title')} /></div>
            <Input label={t.fOwner} value={v.owner} onChange={e => set('owner', e.target.value)} />
          </div>
          <div className="mt-3"><Textarea label={t.fDescription} value={v.description} onChange={e => set('description', e.target.value)} rows={3} /></div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select label={t.fPriority} value={v.priority} onChange={e => set('priority', e.target.value)} options={PRIORITIES.map(p => ({ value: p, label: priorityLabel(t, p) }))} />
            <Select label={t.fStatus} value={v.status} onChange={e => set('status', e.target.value)} options={STATUSES.map(s => ({ value: s, label: statusLabel(t, s) }))} />
            <div>
              <Input label={t.fProgress} type="number" min={0} max={100} value={v.status === 'Completed' ? '100' : v.progress} disabled={v.status === 'Completed'}
                onChange={e => set('progress', e.target.value)} error={err('progress')} />
              {implied !== null && v.status !== 'Completed' && String(implied) !== v.progress && (
                <button type="button" onClick={() => set('progress', String(implied))} className="mt-1 text-[11px] text-indigo-600 hover:underline">{t.metricProgress.replace('{pct}', String(implied))} · ✓</button>
              )}
            </div>
          </div>
        </Section>

        <Section n={2} title={t.sectionWhen}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label={t.fStart} type="date" value={v.startDate} onChange={e => set('startDate', e.target.value)} />
            <Input label={`${t.fTarget} *`} type="date" value={v.targetDate} onChange={e => set('targetDate', e.target.value)} error={err('targetDate')} />
            {v.status === 'Completed' && <Input label={t.fCompleted} type="date" max={today} value={v.completedDate || today} onChange={e => set('completedDate', e.target.value)} error={err('completedDate')} />}
          </div>
        </Section>

        <Section n={3} title={t.fMeasure} hint={t.fMeasureHint}>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="col-span-2"><Input label={t.fMetricName} placeholder={t.fMetricNamePh} value={v.metricName} onChange={e => set('metricName', e.target.value)} /></div>
            <Input label={t.fUnit} placeholder={t.fUnitPh} value={v.metricUnit} onChange={e => set('metricUnit', e.target.value)} />
            <Input label={t.fBaseline} type="number" step="any" value={v.baselineValue} onChange={e => set('baselineValue', e.target.value)} error={err('baselineValue')} />
            <Input label={t.fTargetValue} type="number" step="any" value={v.targetValue} onChange={e => set('targetValue', e.target.value)} error={err('targetValue')} />
            <Input label={t.fCurrent} type="number" step="any" value={v.currentValue} onChange={e => set('currentValue', e.target.value)} error={err('currentValue')} />
          </div>
          {(v.category === 'Fundraising' || v.roundId) && rounds.length > 0 && (
            <div className="mt-3 max-w-sm">
              <Select label={t.fRound} value={v.roundId} onChange={e => set('roundId', e.target.value)} options={[{ value: '', label: t.fNone }, ...rounds.map(r => ({ value: r.id, label: r.name }))]} />
            </div>
          )}
        </Section>
      </form>
    </ModalFrame>
  );
}
