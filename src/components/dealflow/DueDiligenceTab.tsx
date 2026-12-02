import { useMemo, useState } from 'react';
import { ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';
import {
  DD_AREAS, DD_STATUSES, ddProgress, defaultChecklist, newId, type DDItem, type DDStatus,
} from '../../lib/dealPipeline';
import { Notice, type DealText } from './dealUi';
import { label } from './dealHelpers';

const STATUS_STYLES: Record<DDStatus, string> = {
  not_started: 'bg-gray-50 text-gray-600 border-gray-200',
  in_progress: 'bg-sky-50 text-sky-700 border-sky-100',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  issue: 'bg-red-50 text-red-700 border-red-100',
  na: 'bg-gray-50 text-gray-400 border-gray-100',
};

const cell = 'w-full text-xs bg-gray-50 border border-transparent focus:bg-white focus:border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none disabled:text-gray-600';

export default function DueDiligenceTab({
  items, canEdit, t, onSave,
}: {
  items: DDItem[];
  canEdit: boolean;
  t: DealText;
  onSave: (items: DDItem[]) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState<DDItem[]>(items);
  const [newArea, setNewArea] = useState<string>(DD_AREAS[0]);
  const [newTitle, setNewTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const progress = ddProgress(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(items);

  const grouped = useMemo(() => {
    const areas = [...DD_AREAS, ...draft.map(i => i.area).filter(a => !(DD_AREAS as readonly string[]).includes(a))];
    return [...new Set(areas)].map(area => ({ area, items: draft.filter(i => i.area === area) })).filter(g => g.items.length);
  }, [draft]);

  const patch = (id: string, p: Partial<DDItem>) =>
    setDraft(prev => prev.map(i => (i.id === id ? { ...i, ...p, updatedAt: new Date().toISOString() } : i)));

  function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setDraft(prev => [...prev, {
      id: newId('dd'), area: newArea, title: newTitle.trim(), status: 'not_started', owner: '', dueDate: '', notes: '', updatedAt: new Date().toISOString(),
    }]);
    setNewTitle('');
  }

  async function save() {
    setSaving(true); setNotice(null);
    const err = await onSave(draft);
    setSaving(false);
    setNotice(err ? { ok: false, message: err } : { ok: true, message: t.ddSaved });
  }

  if (draft.length === 0) {
    return (
      <div className="text-center py-14 bg-white border border-gray-100 rounded-2xl">
        <ClipboardCheck size={28} className="text-gray-200 mx-auto mb-3" />
        <p className="text-sm font-medium text-gray-700 mb-1">{t.ddEmpty}</p>
        <p className="text-xs text-gray-400 mb-4 max-w-md mx-auto">{t.ddIntro}</p>
        {canEdit && <Button variant="primary" onClick={() => setDraft(defaultChecklist())}>{t.ddStart}</Button>}
        {dirty && canEdit && (
          <div className="mt-3 space-y-2"><p className="text-xs text-amber-600">{t.ddUnsaved}</p><Button variant="outline" size="sm" onClick={() => void save()} disabled={saving}>{saving ? t.saving : t.saveChecklist}</Button></div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="bg-white border border-gray-100 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-500">{t.ddIntro}</p>
          <div className="h-2 bg-gray-100 rounded-full mt-3 overflow-hidden">
            <div className="h-full bg-emerald-300 rounded-full transition-all" style={{ width: `${progress.pct ?? 0}%` }} />
          </div>
          <p className="text-xs text-gray-600 mt-1.5">
            <span className="font-semibold">{progress.pct ?? 0}%</span> · {t.ddProgress.replace('{done}', String(progress.done)).replace('{total}', String(progress.total))}
            {progress.issues > 0 && <span className="text-red-600 font-medium"> · {t.ddIssues.replace('{n}', String(progress.issues))}</span>}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-3">
            {dirty && <span className="text-xs text-amber-600">{t.ddUnsaved}</span>}
            <Button variant="primary" onClick={() => void save()} disabled={saving || !dirty}>{saving ? t.saving : t.saveChecklist}</Button>
          </div>
        )}
      </section>
      <Notice notice={notice} />

      {grouped.map(g => (
        <section key={g.area} className="bg-white border border-gray-100 rounded-2xl overflow-x-auto">
          <h3 className="px-4 pt-4 pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">{label(t.ddAreas, g.area)}</h3>
          <table className="w-full text-sm min-w-[52rem]">
            <thead>
              <tr className="text-left text-[11px] text-gray-400 border-b border-gray-50">
                <th scope="col" className="px-4 py-2 font-medium">{t.ddItem}</th>
                <th scope="col" className="px-2 py-2 font-medium w-40">{t.ddStatus}</th>
                <th scope="col" className="px-2 py-2 font-medium w-36">{t.ddOwner}</th>
                <th scope="col" className="px-2 py-2 font-medium w-36">{t.ddDue}</th>
                <th scope="col" className="px-2 py-2 font-medium">{t.ddNotes}</th>
                {canEdit && <th scope="col" className="px-2 py-2 w-10"><span className="sr-only">{t.ddRemove}</span></th>}
              </tr>
            </thead>
            <tbody>
              {g.items.map(i => (
                <tr key={i.id} className="border-b border-gray-50 last:border-0 align-top">
                  <td className="px-4 py-2">
                    <input value={i.title} onChange={e => patch(i.id, { title: e.target.value })} disabled={!canEdit} aria-label={t.ddItem}
                      className={cn(cell, 'text-sm font-medium text-gray-800', i.status === 'na' && 'line-through text-gray-400')} />
                  </td>
                  <td className="px-2 py-2">
                    <select value={i.status} onChange={e => patch(i.id, { status: e.target.value as DDStatus })} disabled={!canEdit} aria-label={t.ddStatus}
                      className={cn('w-full text-xs font-medium border rounded-lg px-2 py-1.5 focus:outline-none', STATUS_STYLES[i.status])}>
                      {DD_STATUSES.map(s => <option key={s} value={s}>{label(t.ddStatuses, s)}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2"><input value={i.owner} onChange={e => patch(i.id, { owner: e.target.value })} disabled={!canEdit} aria-label={t.ddOwner} className={cell} /></td>
                  <td className="px-2 py-2"><input type="date" value={i.dueDate} onChange={e => patch(i.id, { dueDate: e.target.value })} disabled={!canEdit} aria-label={t.ddDue} className={cell} /></td>
                  <td className="px-2 py-2"><input value={i.notes} onChange={e => patch(i.id, { notes: e.target.value })} disabled={!canEdit} aria-label={t.ddNotes} className={cell} /></td>
                  {canEdit && (
                    <td className="px-2 py-2">
                      <button onClick={() => setDraft(prev => prev.filter(x => x.id !== i.id))} aria-label={t.ddRemove}
                        className="p-1.5 text-gray-300 hover:text-red-500"><Trash2 size={14} /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {canEdit && (
        <form onSubmit={addItem} className="flex flex-col sm:flex-row gap-2 bg-white border border-dashed border-gray-200 rounded-2xl p-3">
          <select value={newArea} onChange={e => setNewArea(e.target.value)} aria-label={t.ddArea}
            className="text-sm bg-white border border-gray-200 rounded-xl px-3 py-2 sm:w-44">
            {DD_AREAS.map(a => <option key={a} value={a}>{label(t.ddAreas, a)}</option>)}
          </select>
          <input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder={t.ddNewItemPlaceholder} aria-label={t.ddItem}
            className="flex-1 text-sm bg-white border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-black/10" />
          <Button type="submit" variant="outline" disabled={!newTitle.trim()}><Plus size={14} className="mr-1.5" /> {t.ddAddItem}</Button>
        </form>
      )}
    </div>
  );
}
