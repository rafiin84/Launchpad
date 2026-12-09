import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, ClipboardList, EyeOff, FileQuestion, Mail, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';
import { createInvestorItem, fetchCompanyItems, fetchTeam, saveTeam, NoFounderContactError, type ItemInput } from '../../services/crmInvestorRelations';
import { isPermissionError } from '../../services/crmInvestments';
import { RelationsFieldFullError, type ItemType, type RelationItem, type TeamContact } from '../../lib/investorRelations';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import RelationsWorkspace from './RelationsWorkspace';
import ComposeModal from './ComposeModal';
import TeamPanel from './TeamPanel';
import LiveBadge from './LiveBadge';
import type { RelText } from './relationsFormat';

/**
 * The investor's side of Investor Relations, on a company's page: the same
 * items the founder sees, plus starting messages, meetings and requests, and
 * choosing which team contacts the founder is shown. Everything here is
 * founder-visible — the banner says so, and private notes belong elsewhere.
 */
export default function InvestorRelationsTab({ founderCompanyId, companyName, user, t, locale }: {
  founderCompanyId: string | null | undefined; companyName: string; user: { name: string; email: string }; t: RelText; locale: string;
}) {
  const [items, setItems] = useState<RelationItem[]>([]);
  const [team, setTeam] = useState<TeamContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [compose, setCompose] = useState<ItemType | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!founderCompanyId) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try {
      const [list, people] = await Promise.all([fetchCompanyItems(founderCompanyId), fetchTeam(founderCompanyId).catch(() => [] as TeamContact[])]);
      setItems(list); setTeam(people); setLoadedAt(new Date());
      if (silent) setError('');
    } catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [founderCompanyId, t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => { if (!saving && !compose) void load(true); }, 60_000, !!founderCompanyId);

  const failText = useCallback((err: unknown) => err instanceof NoFounderContactError ? t.noContact : isPermissionError(err) ? t.invNoPermission
    : err instanceof RelationsFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.sendFailed, [t]);

  async function send(input: ItemInput) {
    if (!founderCompanyId) return;
    setSaving(true); setFormError('');
    try { await createInvestorItem(input, founderCompanyId, user); setCompose(null); setNotice(t.sent); await load(true); }
    catch (err) { setFormError(failText(err)); }
    finally { setSaving(false); }
  }

  const newButtons = useMemo(() => ([
    ['Message', t.composeMessage, Mail], ['Meeting', t.composeMeeting, CalendarDays],
    ['Follow-up Request', t.composeFollowUp, ClipboardList], ['Information Request', t.composeInfo, FileQuestion],
  ] as const), [t]);

  if (founderCompanyId === undefined || loading) return <div className="h-64 bg-white border border-gray-100 rounded-3xl animate-pulse" aria-busy="true" aria-label={t.loading} />;
  if (founderCompanyId === null) return <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl px-4 py-3">{t.noContact}</p>;
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-6 text-center">
        <AlertCircle size={20} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-2xl px-4 py-2.5"><EyeOff size={14} className="mt-0.5 shrink-0" />{t.invPrivacyNote}</p>
      <div className="flex flex-wrap gap-2">
        {newButtons.map(([type, label, Icon]) => (
          <Button key={type} variant={type === 'Message' ? 'primary' : 'outline'} size="sm" onClick={() => { setFormError(''); setCompose(type); }}><Icon size={12} className="mr-1.5" />{label}</Button>
        ))}
      </div>
      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}
      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        {items.length === 0 ? (
          <div className="text-center py-16 bg-white border border-gray-100 rounded-3xl text-sm text-gray-400">{t.invEmpty}</div>
        ) : (
          <RelationsWorkspace role="Investor" items={items} t={t} locale={locale} user={user} companyName={companyName}
            reload={() => load(true)} toolbar={<LiveBadge t={t} at={loadedAt} locale={locale} onRefresh={() => void load(true)} />} />
        )}
        <TeamPanel team={team} t={t} editable onSave={async next => {
          try { await saveTeam(founderCompanyId, next); setTeam(next.filter(c => c.name.trim())); setNotice(t.teamSaved); }
          catch (err) { throw new Error(failText(err), { cause: err }); }
        }} />
      </div>
      {compose && (
        <ComposeModal role="Investor" initialType={compose} saving={saving} error={formError} t={t}
          onSend={i => void send(i)} onClose={() => { if (!saving) setCompose(null); }} />
      )}
    </div>
  );
}
