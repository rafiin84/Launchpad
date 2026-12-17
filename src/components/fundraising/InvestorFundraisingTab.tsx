import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Info, Pencil, Plus, RefreshCw, Rocket, ShieldCheck } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { ModalFrame } from '../portfolio/portfolioUi';
import { confirmRound, createRoundForCompany, fetchRoundsForInvestor, mutateConversations, updateRoundForCompany } from '../../services/crmFundraising';
import { NoFounderContactError } from '../../services/founderLink';
import { fetchInvestments, isPermissionError, type InvestmentRecord } from '../../services/crmInvestments';
import {
  CONFIRMATION, FundraisingFieldFullError, emptyRoundInput, inputFromRound, isOpen, totalsByCurrency, toNumber,
  type Conversation, type FundraisingRound, type RoundInput,
} from '../../lib/fundraising';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import RoundCard from './RoundCard';
import RoundDrawer from './RoundDrawer';
import RoundFormModal from './RoundFormModal';
import { confirmLabel, money, useFundraisingOptions, type FrText } from './fundraisingFormat';

/**
 * The investor's Fundraising tab on a company: the company's rounds (read with
 * the investor's own token), live-refreshed. The investor can add or edit a
 * round and its conversations — same Fundraising_Funding records the founder
 * works on, so both sides see every change — and Review whether the
 * investment is confirmed (the confirmation fields only an investor writes).
 */
export default function InvestorFundraisingTab({ founderCompanyId, portfolioId, user, t, locale }: {
  /** The founder's Founder_Companies id. undefined = still resolving, null = no founder profile. */
  founderCompanyId: string | null | undefined;
  /** The investor's Companies (Portfolios) record id — used to offer this company's Investments records. */
  portfolioId: string;
  user: { name: string; email: string }; t: FrText; locale: string;
}) {
  const reviewerName = user.name;
  const options = useFundraisingOptions(false);
  const [form, setForm] = useState<null | { round: FundraisingRound | null }>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [rounds, setRounds] = useState<FundraisingRound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState('');
  const [reviewing, setReviewing] = useState<FundraisingRound | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!founderCompanyId) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try { setRounds(await fetchRoundsForInvestor(founderCompanyId)); }
    catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [founderCompanyId, t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => { if (!reviewing && !form) void load(true); }, 60_000, !!founderCompanyId);

  const failText = (err: unknown) => err instanceof NoFounderContactError ? t.invNoContact : isPermissionError(err) ? t.invNoPermission
    : err instanceof FundraisingFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.saveFailed;

  async function save(input: RoundInput) {
    if (!founderCompanyId || !form) return;
    setSaving(true); setFormError('');
    try {
      if (form.round) await updateRoundForCompany(form.round, input, user); else await createRoundForCompany(input, founderCompanyId, user);
      setForm(null); setNotice(t.saved);
      await load(true);
    } catch (err) { setFormError(failText(err)); }
    finally { setSaving(false); }
  }

  const conversationsFor = (round: FundraisingRound) => async (change: (list: Conversation[]) => Conversation[]) => {
    try {
      const next = await mutateConversations(round.id, change, user.name);
      setRounds(rs => rs.map(r => (r.id === round.id ? { ...r, conversations: next } : r)));
      setNotice(t.convSaved);
    } catch (err) {
      setNotice('');
      throw new Error(failText(err), { cause: err });
    }
  };
  const openForm = (round: FundraisingRound | null) => { setFormError(''); setNotice(''); setForm({ round }); };

  if (founderCompanyId === undefined || loading) return <div className="h-40 bg-white border border-gray-100 rounded-3xl animate-pulse" aria-busy="true" aria-label={t.loading} />;
  if (founderCompanyId === null) return <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl px-4 py-3">{t.invEmpty}</p>;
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

  const sorted = [...rounds].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (b.openedOn || b.createdTime).localeCompare(a.openedOn || a.createdTime));
  const totals = totalsByCurrency(rounds);
  const opened = rounds.find(r => r.id === openId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="flex items-start gap-2 text-xs text-gray-500 flex-1 min-w-0"><Info size={14} className="mt-0.5 shrink-0 text-gray-400" />{t.invScope}</p>
        <Button variant="primary" size="sm" onClick={() => openForm(null)}><Plus size={12} className="mr-1.5" />{t.newRound}</Button>
      </div>
      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}
      {totals.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {totals.map(x => (
            <span key={x.currency} className="text-[11px] text-gray-600 bg-white border border-gray-100 rounded-full px-3 py-1">
              <span className="font-semibold">{x.currency}</span> · {t.colReported}: {money(x.reported, x.currency, locale)} · {t.colConfirmed}: {money(x.confirmed, x.currency, locale)}
            </span>
          ))}
        </div>
      )}
      {rounds.length === 0 ? (
        <div className="text-center py-14 bg-white border border-gray-100 rounded-3xl">
          <span className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-300 inline-flex items-center justify-center mb-3"><Rocket size={22} /></span>
          <p className="text-sm text-gray-500">{t.invEmpty}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {sorted.map(r => (
            <RoundCard key={r.id} round={r} t={t} locale={locale} onOpen={() => setOpenId(r.id)}
              action={<span className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => openForm(r)}><Pencil size={12} className="mr-1.5" />{t.editRound}</Button>
                <Button variant="outline" size="sm" onClick={() => setReviewing(r)}><ShieldCheck size={12} className="mr-1.5" />{t.invConfirm}</Button>
              </span>} />
          ))}
        </div>
      )}

      {opened && (
        <RoundDrawer round={opened} t={t} locale={locale} onClose={() => setOpenId('')} onReview={() => { setOpenId(''); setReviewing(opened); }}
          onEdit={() => { setOpenId(''); openForm(opened); }} onConversations={conversationsFor(opened)} />
      )}
      {form && (
        <RoundFormModal initial={form.round ? inputFromRound(form.round) : emptyRoundInput(rounds[0]?.currency || 'INR')} isNew={!form.round}
          options={options} saving={saving} error={formError} t={t} locale={locale} onSave={i => void save(i)} onClose={() => { if (!saving) setForm(null); }} />
      )}
      {reviewing && (
        <ConfirmModal round={reviewing} portfolioId={portfolioId} reviewerName={reviewerName} t={t} locale={locale}
          onClose={() => setReviewing(null)} onSaved={() => { setReviewing(null); setNotice(t.confirmSaved); void load(true); }} />
      )}
    </div>
  );
}

function ConfirmModal({ round, portfolioId, reviewerName, t, locale, onClose, onSaved }: {
  round: FundraisingRound; portfolioId: string; reviewerName: string; t: FrText; locale: string; onClose: () => void; onSaved: () => void;
}) {
  const [status, setStatus] = useState(round.confirmationStatus || CONFIRMATION.unconfirmed);
  const [amount, setAmount] = useState(round.confirmedAmount === null ? (round.amountRaised === null ? '' : String(round.amountRaised)) : String(round.confirmedAmount));
  const [date, setDate] = useState(round.confirmedOn || new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState(round.confirmationNote);
  const [investmentId, setInvestmentId] = useState(round.investmentId);
  const [investments, setInvestments] = useState<InvestmentRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void fetchInvestments().then(all => { if (!cancelled) setInvestments(all.filter(i => i.companyId === portfolioId)); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [portfolioId]);

  async function save() {
    const n = toNumber(amount);
    if (status === CONFIRMATION.confirmed && (n === null || !Number.isFinite(n) || n <= 0)) { setError(t.confirmAmountRequired); return; }
    setSaving(true); setError('');
    try {
      await confirmRound(round, { status, amount: n, date, note, investmentId }, reviewerName);
      onSaved();
    } catch (err) {
      setError(isPermissionError(err) ? t.confirmNoPermission : err instanceof Error && err.message ? err.message : t.confirmFailed);
    } finally { setSaving(false); }
  }

  return (
    <ModalFrame title={t.confirmModalTitle.replace('{name}', round.name)} onClose={() => { if (!saving) onClose(); }}
      footer={<>
        <Button variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
        <Button variant="primary" onClick={() => void save()} disabled={saving}>{saving ? t.saving : t.confirmSave}</Button>
      </>}>
      <div className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-2.5">{error}</div>}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 p-3"><p className="text-[11px] text-gray-400">{t.colTarget}</p><p className="text-sm font-bold tabular-nums">{money(round.targetRaise, round.currency, locale)}</p></div>
          <div className="rounded-2xl bg-indigo-50 p-3"><p className="text-[11px] text-indigo-400">{t.colReported}</p><p className="text-sm font-bold tabular-nums text-indigo-700">{money(round.amountRaised, round.currency, locale)}</p></div>
          <div className="rounded-2xl bg-emerald-50 p-3"><p className="text-[11px] text-emerald-500">{t.colConfirmed}</p><p className="text-sm font-bold tabular-nums text-emerald-700">{round.confirmationStatus === CONFIRMATION.confirmed ? money(round.confirmedAmount, round.currency, locale) : '—'}</p></div>
        </div>
        <div role="radiogroup" aria-label={t.confirmStatusLabel} className="grid grid-cols-3 gap-2">
          {Object.values(CONFIRMATION).map(s => (
            <button key={s} type="button" role="radio" aria-checked={status === s} onClick={() => setStatus(s)}
              className={`rounded-full border px-3 py-2 text-sm font-medium transition-colors ${status === s ? (s === CONFIRMATION.confirmed ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : s === CONFIRMATION.query ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-gray-300 bg-gray-50 text-gray-800') : 'border-gray-200 text-gray-500 hover:border-gray-300'}`}>
              {confirmLabel(t, s)}
            </button>
          ))}
        </div>
        {status === CONFIRMATION.confirmed && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label={`${t.confirmAmount} (${round.currency}) *`} type="number" step="any" value={amount} onChange={e => setAmount(e.target.value)} />
            <Input label={t.confirmDate} type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        )}
        <Select label={t.confirmInvestment} value={investmentId} onChange={e => setInvestmentId(e.target.value)}
          options={[{ value: '', label: t.confirmNone }, ...investments.map(i => ({ value: i.id, label: [i.reference, i.round, i.currency].filter(Boolean).join(' · ') }))]} />
        <Textarea label={t.confirmNote} value={note} onChange={e => setNote(e.target.value)} rows={3} />
      </div>
    </ModalFrame>
  );
}
