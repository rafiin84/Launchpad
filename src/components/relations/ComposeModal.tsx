import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { ModalFrame } from '../portfolio/portfolioUi';
import { FOUNDER_TYPES, INVESTOR_TYPES, newId, type ItemType, type RelationItem, type Role } from '../../lib/investorRelations';
import { emptyItemInput, inputFromItem, type ItemInput } from '../../services/crmInvestorRelations';
import { cn } from '../../lib/cn';
import { TYPE_META, typeLabel, type RelText } from './relationsFormat';

/**
 * Start a new item, or (`editing`) change one this side wrote. A founder can
 * send an investor update or a message; the investor team can send a message,
 * log/schedule a meeting, or raise a follow-up or information request. Each
 * type shows only its own fields; an item's type is fixed once sent.
 */
export default function ComposeModal({ role, initialType, editing, saving, error, t, onSend, onClose }: {
  role: Role; initialType: ItemType; editing?: RelationItem; saving: boolean; error: string; t: RelText;
  onSend: (input: ItemInput) => void; onClose: () => void;
}) {
  const types = role === 'Founder' ? FOUNDER_TYPES : INVESTOR_TYPES;
  const [v, setV] = useState<ItemInput>(() => (editing ? inputFromItem(editing) : emptyItemInput(types.includes(initialType) ? initialType : types[0])));
  const [problem, setProblem] = useState('');
  const [dirty, setDirty] = useState(false);
  const set = <K extends keyof ItemInput>(k: K, value: ItemInput[K]) => { setV(p => ({ ...p, [k]: value })); setDirty(true); setProblem(''); };

  const close = () => { if (saving) return; if (dirty && !window.confirm(t.discardConfirm)) return; onClose(); };
  function send() {
    if (!v.subject.trim()) return setProblem(t.needSubject);
    if (v.type === 'Meeting') {
      if (!v.meetingStart) return setProblem(t.needStart);
      if (v.meetingEnd && v.meetingEnd <= v.meetingStart) return setProblem(t.endBeforeStart);
    } else if (v.type === 'Information Request') {
      if (!v.requestedItems.some(r => r.label.trim())) return setProblem(t.needItems);
    } else if (!v.body.trim() && !(v.type === 'Update' && (v.highlights.trim() || v.challenges.trim() || v.asks.trim()))) {
      return setProblem(t.needBody);
    }
    onSend(v);
  }

  const showReplies = role === 'Investor';
  return (
    <ModalFrame title={(editing ? t.editTitle : t.composeTitle).replace('{type}', typeLabel(t, v.type).toLowerCase())} onClose={close} wide
      footer={<><Button variant="outline" onClick={close} disabled={saving}>{t.cancel}</Button><Button variant="primary" onClick={send} disabled={saving}>{saving ? t.saving : editing ? t.saveChanges : t.sendBtn}</Button></>}>
      <div className="space-y-4">
        {(error || problem) && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-2.5">{error || problem}</div>}

        {!editing && <div role="radiogroup" aria-label={t.newItem} className={cn('grid gap-2', types.length > 2 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
          {types.map(type => {
            const meta = TYPE_META[type];
            const on = v.type === type;
            return (
              <button key={type} type="button" role="radio" aria-checked={on} onClick={() => set('type', type)}
                className={cn('flex items-center gap-2.5 rounded-2xl border p-3 text-left transition-all', on ? 'border-gray-900 bg-gray-50 shadow-sm' : 'border-gray-100 hover:border-gray-200')}>
                <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0', meta.tile)}><meta.icon size={15} /></span>
                <span className="text-sm font-medium text-gray-800">{typeLabel(t, type)}</span>
              </button>
            );
          })}
        </div>}

        <Input label={`${t.subject} *`} value={v.subject} placeholder={v.type === 'Update' ? t.subjectUpdatePh : undefined} onChange={e => set('subject', e.target.value)} />

        {v.type === 'Meeting' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label={`${t.start} *`} type="datetime-local" value={v.meetingStart} onChange={e => set('meetingStart', e.target.value)} />
            <Input label={t.end} type="datetime-local" value={v.meetingEnd} onChange={e => set('meetingEnd', e.target.value)} />
            <Input label={t.location} value={v.meetingLocation} onChange={e => set('meetingLocation', e.target.value)} />
            <Input label={t.attendees} value={v.meetingAttendees} onChange={e => set('meetingAttendees', e.target.value)} />
          </div>
        )}

        <Textarea label={v.type === 'Update' ? t.bodyUpdate : t.bodyLabel} value={v.body} onChange={e => set('body', e.target.value)} rows={v.type === 'Update' ? 3 : 5} />

        {v.type === 'Update' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Textarea label={`✦ ${t.highlights}`} value={v.highlights} onChange={e => set('highlights', e.target.value)} rows={5} />
            <Textarea label={`△ ${t.challenges}`} value={v.challenges} onChange={e => set('challenges', e.target.value)} rows={5} />
            <Textarea label={`? ${t.asks}`} value={v.asks} onChange={e => set('asks', e.target.value)} rows={5} />
          </div>
        )}

        {v.type === 'Meeting' && (
          <>
            <Textarea label={t.summary} value={v.meetingSummary} onChange={e => set('meetingSummary', e.target.value)} rows={3} />
            <ListEditor title={t.actionItems} addText={t.addAction} t={t}
              rows={v.actionItems.map(a => ({ id: a.id, text: a.text, extra: a.owner }))}
              onAdd={() => set('actionItems', [...v.actionItems, { id: newId(), text: '', owner: 'Founder', due: '', done: false }])}
              onText={(id, text) => set('actionItems', v.actionItems.map(a => (a.id === id ? { ...a, text } : a)))}
              onExtra={(id, owner) => set('actionItems', v.actionItems.map(a => (a.id === id ? { ...a, owner: owner as Role } : a)))}
              extraOptions={[{ value: 'Founder', label: t.ownerFounder }, { value: 'Investor', label: t.ownerInvestor }]}
              onRemove={id => set('actionItems', v.actionItems.filter(a => a.id !== id))} placeholder={t.actionText} />
          </>
        )}

        {v.type === 'Information Request' && (
          <ListEditor title={`${t.requested} *`} addText={t.addRequested} t={t}
            rows={v.requestedItems.map(r => ({ id: r.id, text: r.label }))}
            onAdd={() => set('requestedItems', [...v.requestedItems, { id: newId(), label: '', provided: false, response: '', providedAt: '' }])}
            onText={(id, label) => set('requestedItems', v.requestedItems.map(r => (r.id === id ? { ...r, label } : r)))}
            onRemove={id => set('requestedItems', v.requestedItems.filter(r => r.id !== id))} placeholder={t.requestedLabel} />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(v.type === 'Follow-up Request' || v.type === 'Information Request') && <Input label={t.due} type="date" value={v.dueDate} onChange={e => set('dueDate', e.target.value)} />}
          <Input label={t.linkLabel} type="url" placeholder="https://" value={v.linkUrl} onChange={e => set('linkUrl', e.target.value)} />
        </div>

        {showReplies && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" className="rounded" checked={v.repliesEnabled} onChange={e => set('repliesEnabled', e.target.checked)} />{t.allowReplies}
          </label>
        )}
      </div>
    </ModalFrame>
  );
}

function ListEditor({ title, addText, rows, onAdd, onText, onRemove, onExtra, extraOptions, placeholder, t }: {
  title: string; addText: string; rows: Array<{ id: string; text: string; extra?: string }>; placeholder: string; t: RelText;
  onAdd: () => void; onText: (id: string, text: string) => void; onRemove: (id: string) => void;
  onExtra?: (id: string, value: string) => void; extraOptions?: Array<{ value: string; label: string }>;
}) {
  return (
    <fieldset className="rounded-2xl border border-gray-100 p-3">
      <legend className="px-1 text-xs font-semibold text-gray-700">{title}</legend>
      <div className="space-y-2">
        {rows.map(r => (
          <div key={r.id} className="flex items-center gap-2">
            <div className="flex-1"><Input aria-label={placeholder} placeholder={placeholder} value={r.text} onChange={e => onText(r.id, e.target.value)} /></div>
            {onExtra && extraOptions && <div className="w-40"><Select aria-label={t.owner} value={r.extra ?? ''} onChange={e => onExtra(r.id, e.target.value)} options={extraOptions} /></div>}
            <button type="button" aria-label={t.remove} onClick={() => onRemove(r.id)} className="p-2 rounded-full text-gray-300 hover:text-rose-500 hover:bg-rose-50"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={onAdd} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-full px-3 py-1.5"><Plus size={12} />{addText}</button>
    </fieldset>
  );
}
