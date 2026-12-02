import { useState } from 'react';
import { Calendar, Mail, MessageSquare, Phone, Plus, StickyNote, Users } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { ACTIVITY_TYPES, type DealActivity } from '../../lib/dealPipeline';
import { formatDate } from '../../lib/portfolioFormat';
import { useNameFix } from '../../lib/useNameRenames';
import { Notice, type DealText } from './dealUi';
import { label } from './dealHelpers';

const ICONS: Record<string, typeof Phone> = {
  Call: Phone, Meeting: Users, Email: Mail, Note: StickyNote, 'Follow-up': Calendar, Other: MessageSquare,
};
const today = () => new Date().toISOString().slice(0, 10);

export default function DealActivitiesTab({
  activities, canEdit, t, locale, onAdd,
}: {
  activities: DealActivity[];
  canEdit: boolean;
  t: DealText;
  locale: string;
  onAdd: (input: { type: string; title: string; date: string; details: string }) => Promise<string | null>;
}) {
  const fixName = useNameFix();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: 'Call', title: '', date: today(), details: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.date) { setError(t.errRequired); return; }
    setSaving(true); setError('');
    const err = await onAdd(form);
    setSaving(false);
    if (err) { setError(err); return; }
    setForm({ type: 'Call', title: '', date: today(), details: '' });
    setOpen(false);
    setNotice({ ok: true, message: t.actSaved });
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <section className="xl:col-span-2 bg-white border border-gray-100 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
          <p className="text-xs text-gray-500">{t.actIntro}</p>
          {canEdit && !open && <Button variant="outline" size="sm" onClick={() => { setOpen(true); setNotice(null); }}><Plus size={13} className="mr-1.5" /> {t.logActivity}</Button>}
        </div>
        <Notice notice={notice} />
        {activities.length === 0 ? (
          <p className="text-sm text-gray-500 mt-2">{t.actEmpty}</p>
        ) : (
          <ol className="relative mt-2">
            {activities.map((a, i) => {
              const Icon = ICONS[a.type] ?? MessageSquare;
              return (
                <li key={a.id} className="flex gap-3 pb-5 relative">
                  {i < activities.length - 1 && <span aria-hidden className="absolute left-[15px] top-8 bottom-0 w-px bg-gray-100" />}
                  <span className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-500 flex items-center justify-center flex-shrink-0"><Icon size={14} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-medium text-gray-900 break-words">{a.title}</p>
                      <p className="text-[11px] text-gray-400 whitespace-nowrap">{formatDate(a.date, locale)}</p>
                    </div>
                    <p className="text-[11px] text-gray-400">{label(t.actTypes, a.type)}{a.by ? ` · ${t.actBy.replace('{name}', fixName(a.by))}` : ''}</p>
                    {a.details && <p className="text-xs text-gray-600 mt-1 whitespace-pre-line break-words">{a.details}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {canEdit && open && (
        <form onSubmit={e => void submit(e)} className="bg-white border border-gray-100 rounded-2xl p-5 space-y-3 self-start">
          <h3 className="text-sm font-semibold text-gray-900">{t.logActivity}</h3>
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <Select label={t.actType} value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}
            options={ACTIVITY_TYPES.map(v => ({ value: v, label: label(t.actTypes, v) }))} />
          <Input label={`${t.actTitle} *`} value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} />
          <Input label={`${t.actDate} *`} type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} />
          <Textarea label={t.actDetails} value={form.details} rows={4} onChange={e => setForm(p => ({ ...p, details: e.target.value }))} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>{t.cancel}</Button>
            <Button type="submit" variant="primary" disabled={saving}>{saving ? t.saving : t.save}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
