import { useState } from 'react';
import { Mail, Pencil, Phone, Plus, Star, Trash2, UsersRound } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { ModalFrame } from '../portfolio/portfolioUi';
import { initials, newId, type TeamContact } from '../../lib/investorRelations';
import { cn } from '../../lib/cn';
import type { RelText } from './relationsFormat';

const AVATAR = ['bg-indigo-100 text-indigo-600', 'bg-emerald-100 text-emerald-600', 'bg-amber-100 text-amber-700', 'bg-sky-100 text-sky-600', 'bg-violet-100 text-violet-600', 'bg-rose-100 text-rose-600'];

/**
 * The investor-team contacts this founder can reach. Shown read-only to the
 * founder; the investor edits it (`onSave`) on the company's Relations tab.
 */
export default function TeamPanel({ team, t, editable, onSave }: {
  team: TeamContact[]; t: RelText; editable?: boolean; onSave?: (team: TeamContact[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const sorted = [...team].sort((a, b) => Number(b.primary) - Number(a.primary));
  return (
    <section className="bg-white border border-gray-100 rounded-3xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><UsersRound size={15} className="text-indigo-400" />{editable ? t.teamTitleInvestor : t.teamTitle}</h3>
        {editable && <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil size={12} className="mr-1.5" />{t.teamEdit}</Button>}
      </div>
      {sorted.length === 0 ? <p className="text-xs text-gray-400">{editable ? t.teamEmptyInvestor : t.teamEmpty}</p> : (
        <ul className="space-y-3">
          {sorted.map((c, i) => (
            <li key={c.id} className="flex items-start gap-3">
              <span className={cn('w-10 h-10 rounded-2xl flex items-center justify-center text-sm font-bold shrink-0', AVATAR[i % AVATAR.length])}>{initials(c.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900 truncate flex items-center gap-1.5">{c.name}{c.primary && <Star size={11} className="text-amber-400 fill-amber-300" aria-label={t.primary} />}</p>
                {c.title && <p className="text-[11px] text-gray-500 truncate">{c.title}</p>}
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                  {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 text-indigo-600 hover:underline min-w-0"><Mail size={11} /><span className="truncate">{c.email}</span></a>}
                  {c.phone && <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-800"><Phone size={11} />{c.phone}</a>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && onSave && <TeamEditor team={team} t={t} onClose={() => setEditing(false)} onSave={async next => { await onSave(next); setEditing(false); }} />}
    </section>
  );
}

function TeamEditor({ team, t, onClose, onSave }: { team: TeamContact[]; t: RelText; onClose: () => void; onSave: (team: TeamContact[]) => Promise<void> }) {
  const [list, setList] = useState<TeamContact[]>(team.length ? team : [{ id: newId(), name: '', title: '', email: '', phone: '', primary: true }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (id: string, patch: Partial<TeamContact>) => setList(l => l.map(c => (c.id === id ? { ...c, ...patch } : patch.primary ? { ...c, primary: false } : c)));
  async function save() {
    setSaving(true); setError('');
    try { await onSave(list); } catch (e) { setError(e instanceof Error && e.message ? e.message : t.teamFailed); } finally { setSaving(false); }
  }
  return (
    <ModalFrame title={t.teamEdit} onClose={() => { if (!saving) onClose(); }} wide
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button><Button variant="primary" onClick={() => void save()} disabled={saving}>{saving ? t.saving : t.teamSave}</Button></>}>
      <div className="space-y-3">
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-2.5">{error}</div>}
        {list.map(c => (
          <div key={c.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-2xl border border-gray-100 p-3">
            <div className="sm:col-span-3"><Input label={t.teamName} value={c.name} onChange={e => set(c.id, { name: e.target.value })} /></div>
            <div className="sm:col-span-3"><Input label={t.teamRole} value={c.title} onChange={e => set(c.id, { title: e.target.value })} /></div>
            <div className="sm:col-span-3"><Input label={t.teamEmail} type="email" value={c.email} onChange={e => set(c.id, { email: e.target.value })} /></div>
            <div className="sm:col-span-2"><Input label={t.teamPhone} value={c.phone} onChange={e => set(c.id, { phone: e.target.value })} /></div>
            <div className="sm:col-span-1 flex sm:flex-col items-center gap-2 pb-1">
              <button type="button" title={t.teamPrimary} aria-pressed={c.primary} onClick={() => set(c.id, { primary: true })} className={cn('p-1.5 rounded-full', c.primary ? 'text-amber-500 bg-amber-50' : 'text-gray-300 hover:text-amber-400')}><Star size={14} className={c.primary ? 'fill-amber-300' : ''} /></button>
              <button type="button" aria-label={t.remove} onClick={() => setList(l => l.filter(x => x.id !== c.id))} className="p-1.5 rounded-full text-gray-300 hover:text-rose-500 hover:bg-rose-50"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setList(l => [...l, { id: newId(), name: '', title: '', email: '', phone: '', primary: l.length === 0 }])}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-full px-3 py-1.5"><Plus size={12} />{t.teamAdd}</button>
      </div>
    </ModalFrame>
  );
}
