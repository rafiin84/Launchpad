import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import { LOST_STAGE, isClosedStage } from '../../lib/dealPipeline';
import type { StageMove } from '../../services/crmDealPipeline';
import { StageBadge, type DealText } from './dealUi';

const today = () => new Date().toISOString().slice(0, 10);

export default function StageChangeModal({
  dealName, from, initialTo, stages, passReasons, saving, error, t, onConfirm, onClose,
}: {
  dealName: string;
  from: string;
  /** Pre-selected target (a Kanban drop); blank lets the user choose. */
  initialTo: string;
  stages: string[];
  passReasons: string[];
  saving: boolean;
  error: string;
  t: DealText;
  onConfirm: (to: string, move: StageMove) => void;
  onClose: () => void;
}) {
  const [to, setTo] = useState(initialTo && initialTo !== from ? initialTo : '');
  const [note, setNote] = useState('');
  const [passReason, setPassReason] = useState('');
  const [closedOn, setClosedOn] = useState(today());
  const [errors, setErrors] = useState<{ to?: string; passReason?: string }>({});

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!to || to === from) next.to = t.errRequired;
    if (to === LOST_STAGE && !passReason) next.passReason = t.errRequired;
    setErrors(next);
    if (Object.keys(next).length === 0) onConfirm(to, { note, passReason, closedOn });
  }

  return (
    <ModalFrame
      title={t.moveTitle.replace('{name}', dealName)}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
          <Button type="submit" form="stage-form" variant="primary" disabled={saving}>{saving ? t.moving : t.moveConfirm}</Button>
        </>
      }
    >
      <form id="stage-form" onSubmit={submit} noValidate className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3">{error}</div>}
        <div className="flex items-center gap-2 flex-wrap">
          <StageBadge stage={from} stages={stages} />
          <ArrowRight size={14} className="text-gray-400" />
          {to ? <StageBadge stage={to} stages={stages} /> : <span className="text-xs text-gray-400">—</span>}
        </div>
        <Select label={`${t.moveTo} *`} value={to} onChange={e => { setTo(e.target.value); setErrors({}); }}
          options={stages.filter(s => s !== from).map(s => ({ value: s, label: s }))} placeholder="—" error={errors.to} />
        {to === LOST_STAGE && (
          <Select label={`${t.movePassReason} *`} value={passReason} onChange={e => { setPassReason(e.target.value); setErrors({}); }}
            options={passReasons.map(r => ({ value: r, label: r }))} placeholder="—" error={errors.passReason} />
        )}
        {isClosedStage(to) && (
          <Input label={t.moveClosedOn} type="date" value={closedOn} max={today()} onChange={e => setClosedOn(e.target.value)} />
        )}
        <Textarea label={t.moveNote} value={note} onChange={e => setNote(e.target.value)} rows={3} placeholder={t.moveNotePlaceholder} />
      </form>
    </ModalFrame>
  );
}
