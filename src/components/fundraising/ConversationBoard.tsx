import { useState } from 'react';
import { CalendarClock, Plus, Trash2, UserRound } from 'lucide-react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import { CONVERSATION_STAGES, newId, toNumber, type Conversation, type ConversationStage } from '../../lib/fundraising';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { STAGE_DOT, money, stageLabel, type FrText } from './fundraisingFormat';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A round's investor conversations as a small pipeline: one column per stage
 * with its count and expected total (estimates only). Founders add and edit;
 * investors see it read-only. `onChange` receives a function so the caller can
 * apply it to a freshly-read list (see mutateConversations).
 */
export default function ConversationBoard({ conversations, currency, editable, layout = 'board', t, locale, onChange }: {
  conversations: Conversation[]; currency: string; editable: boolean; layout?: 'board' | 'list'; t: FrText; locale: string;
  onChange?: (change: (list: Conversation[]) => Conversation[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Conversation | null>(null);

  const total = (cs: Conversation[]) => {
    const v = cs.map(c => c.expectedAmount).filter((x): x is number => x !== null);
    return v.length ? money(v.reduce((a, b) => a + b, 0), currency, locale) : '—';
  };
  const blank = (stage: ConversationStage = 'Intro'): Conversation => ({
    id: newId(), investor: '', firm: '', stage, expectedAmount: null, lastContact: today(), nextStep: '', nextStepDate: '', note: '', updatedAt: '',
  });

  const card = (c: Conversation) => {
    const overdue = c.nextStepDate && c.nextStepDate < today() && c.stage !== 'Passed' && c.stage !== 'Committed';
    return (
      <button key={c.id} type="button" disabled={!editable} onClick={() => setEditing(c)}
        className={cn('w-full text-left bg-white border rounded-xl p-2.5 transition-all', editable && 'hover:border-gray-300 hover:shadow-sm', overdue ? 'border-amber-200' : 'border-gray-100', c.stage === 'Passed' && 'opacity-60')}>
        <p className="text-xs font-semibold text-gray-900 truncate flex items-center gap-1.5"><UserRound size={11} className="text-gray-400 shrink-0" />{c.investor || c.firm}</p>
        {c.investor && c.firm && <p className="text-[11px] text-gray-500 truncate">{c.firm}</p>}
        {c.expectedAmount !== null && <p className="mt-1 text-xs font-semibold tabular-nums text-gray-800">{money(c.expectedAmount, currency, locale)} <span className="font-normal text-[10px] text-gray-400">{t.estimate}</span></p>}
        {c.nextStep && (
          <p className={cn('mt-1 text-[10px] flex items-center gap-1', overdue ? 'text-amber-700' : 'text-gray-400')}>
            <CalendarClock size={10} />{overdue ? t.convOverdue : t.convNext.replace('{step}', c.nextStep)}{c.nextStepDate && ` · ${formatDate(c.nextStepDate, locale)}`}
          </p>
        )}
      </button>
    );
  };

  return (
    <div>
      {conversations.length === 0 && !editable ? (
        <p className="text-xs text-gray-400 py-4 text-center">{t.convEmpty}</p>
      ) : layout === 'board' ? (
        <div className="overflow-x-auto -mx-1 px-1 pb-1">
          <div className="grid grid-cols-6 gap-2.5 min-w-[54rem]">
            {CONVERSATION_STAGES.map(stage => {
              const items = conversations.filter(c => c.stage === stage);
              return (
                <div key={stage} className="bg-gray-50/80 rounded-2xl p-2.5 flex flex-col gap-2 min-h-[8rem]">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-700"><span className={cn('w-2 h-2 rounded-full', STAGE_DOT[stage])} />{stageLabel(t, stage)}</span>
                    <span className="text-[10px] font-medium text-gray-400">{items.length}</span>
                  </div>
                  <p className="px-0.5 -mt-1 text-[10px] text-gray-400 tabular-nums">{total(items)}</p>
                  {items.map(card)}
                  {editable && (
                    <button type="button" onClick={() => setEditing(blank(stage))} aria-label={`${t.convAdd}: ${stageLabel(t, stage)}`}
                      className="mt-auto inline-flex items-center justify-center gap-1 text-[11px] text-gray-400 hover:text-indigo-600 rounded-lg border border-dashed border-gray-200 hover:border-indigo-200 py-1.5">
                      <Plus size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <ul className="space-y-2">
          {conversations.length === 0 && <li className="text-xs text-gray-400 py-3 text-center">{t.convEmpty}</li>}
          {[...conversations].sort((a, b) => CONVERSATION_STAGES.indexOf(a.stage) - CONVERSATION_STAGES.indexOf(b.stage)).map(c => (
            <li key={c.id} className="flex items-start gap-3">
              <span className={cn('mt-3 w-2 h-2 rounded-full shrink-0', STAGE_DOT[c.stage])} title={stageLabel(t, c.stage)} />
              <div className="flex-1 min-w-0">{card(c)}</div>
            </li>
          ))}
        </ul>
      )}
      {editable && layout === 'list' && (
        <button type="button" onClick={() => setEditing(blank())} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-full px-3 py-1.5">
          <Plus size={12} />{t.convAdd}
        </button>
      )}
      {editing && onChange && (
        <ConversationModal conversation={editing} isNew={!conversations.some(c => c.id === editing.id)} t={t}
          onClose={() => setEditing(null)}
          onSave={async c => { await onChange(list => list.some(x => x.id === c.id) ? list.map(x => (x.id === c.id ? c : x)) : [...list, c]); setEditing(null); }}
          onDelete={async id => { await onChange(list => list.filter(x => x.id !== id)); setEditing(null); }} />
      )}
    </div>
  );
}

function ConversationModal({ conversation, isNew, t, onClose, onSave, onDelete }: {
  conversation: Conversation; isNew: boolean; t: FrText; onClose: () => void;
  onSave: (c: Conversation) => Promise<void>; onDelete: (id: string) => Promise<void>;
}) {
  const [c, setC] = useState(conversation);
  const [amount, setAmount] = useState(conversation.expectedAmount === null ? '' : String(conversation.expectedAmount));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof Conversation>(k: K, v: Conversation[K]) => setC(p => ({ ...p, [k]: v }));

  async function run(fn: () => Promise<void>) {
    setSaving(true); setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error && e.message ? e.message : t.convFailed); } finally { setSaving(false); }
  }
  function save() {
    if (!c.investor.trim() && !c.firm.trim()) { setError(t.convNeedName); return; }
    const n = toNumber(amount);
    if (n !== null && (!Number.isFinite(n) || n < 0)) { setError(t.errNumber); return; }
    void run(() => onSave({ ...c, investor: c.investor.trim(), firm: c.firm.trim(), expectedAmount: n, updatedAt: new Date().toISOString() }));
  }

  return (
    <ModalFrame title={isNew ? t.convAdd : t.convEdit} onClose={() => { if (!saving) onClose(); }}
      footer={<>
        {!isNew && <Button variant="ghost" className="mr-auto text-rose-500" disabled={saving} onClick={() => { if (window.confirm(t.convDeleteConfirm)) void run(() => onDelete(c.id)); }}><Trash2 size={13} className="mr-1.5" />{t.convDelete}</Button>}
        <Button variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
        <Button variant="primary" onClick={save} disabled={saving}>{saving ? t.saving : t.convSave}</Button>
      </>}>
      <div className="space-y-3">
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-2.5">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label={t.convInvestor} value={c.investor} onChange={e => set('investor', e.target.value)} />
          <Input label={t.convFirm} value={c.firm} onChange={e => set('firm', e.target.value)} />
          <Select label={t.convStage} value={c.stage} onChange={e => set('stage', e.target.value as ConversationStage)}
            options={CONVERSATION_STAGES.map(s => ({ value: s, label: stageLabel(t, s) }))} />
          <div>
            <Input label={t.convExpected} type="number" step="any" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
            <p className="mt-1 text-[11px] text-gray-400">{t.convExpectedHint}</p>
          </div>
          <Input label={t.convLastContact} type="date" value={c.lastContact} onChange={e => set('lastContact', e.target.value)} />
          <Input label={t.convNextDate} type="date" value={c.nextStepDate} onChange={e => set('nextStepDate', e.target.value)} />
        </div>
        <Input label={t.convNextStep} value={c.nextStep} onChange={e => set('nextStep', e.target.value)} />
        <Textarea label={t.convNote} value={c.note} onChange={e => set('note', e.target.value)} rows={3} />
      </div>
    </ModalFrame>
  );
}
