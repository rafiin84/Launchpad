import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle, BadgeCheck, Building2, ChevronRight, CircleDashed, Download, Eye, HandCoins, Info, MessagesSquare,
  Pencil, Plus, RefreshCw, Rocket, Target, TrendingUp, Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { Kpi } from '../components/reports/reportUi';
import { createRound, fetchMyRounds, mutateConversations, updateRound, type FounderContext } from '../services/crmFundraising';
import { isPermissionError } from '../services/crmInvestments';
import { findCompanyRecordIdForEmail } from '../services/founderCompanyLookup';
import {
  FundraisingFieldFullError, currentRound, daysBetween, emptyRoundInput, inputFromRound, isConfirmed, isOpen, roundFigures,
  totalsByCurrency, type Conversation, type FundraisingRound, type RoundInput,
} from '../lib/fundraising';
import { formatDate, toCsv } from '../lib/portfolioFormat';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import { cn } from '../lib/cn';
import RoundCard from '../components/fundraising/RoundCard';
import RoundDrawer from '../components/fundraising/RoundDrawer';
import RoundFormModal from '../components/fundraising/RoundFormModal';
import ConversationBoard from '../components/fundraising/ConversationBoard';
import { ConfirmationLine, RaiseBar, RaiseLegend, StatusPill } from '../components/fundraising/fundraisingUi';
import { confirmLabel, money, statusLabel, useFundraisingOptions, type FrText } from '../components/fundraising/fundraisingFormat';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Fundraising & Funding — the founder's own page over the `Fundraising_Funding`
 * module (one record per round; see crmFundraising.ts). Founders only; investors
 * see the same records on a company's Fundraising tab and confirm investments there.
 */
export default function Fundraising() {
  const { isInvestor, isFounder } = useAuth();
  if (isInvestor || !isFounder) return <Navigate to="/" replace />;
  return <FundraisingPage />;
}

function FundraisingPage() {
  const { t: all, language } = useLanguage();
  const t = all.fundraising;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser, zohoEmail, portalSession, founderCompanyName } = useAuth();
  const { setPageTitle } = usePageTitle();
  const userEmail = zohoEmail || portalSession?.email || currentUser.email || '';
  const options = useFundraisingOptions(true);

  useEffect(() => { setPageTitle(t.title, t.intro); }, [setPageTitle, t.title, t.intro]);

  const [companyLookup, setCompanyLookup] = useState<string | null | undefined>(undefined);
  const companyId = userEmail ? companyLookup : null;
  useEffect(() => {
    if (!userEmail) return;
    let cancelled = false;
    void findCompanyRecordIdForEmail(userEmail).then(id => { if (!cancelled) setCompanyLookup(id); });
    return () => { cancelled = true; };
  }, [userEmail]);

  const [rounds, setRounds] = useState<FundraisingRound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [form, setForm] = useState<null | { round: FundraisingRound | null }>(null);
  const [openId, setOpenId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(''); }
    try { setRounds(await fetchMyRounds()); setLoadedAt(new Date()); if (silent) setError(''); }
    catch (err) { if (!silent) setError(err instanceof Error && err.message ? err.message : t.loadFailed); }
    finally { if (!silent) setLoading(false); }
  }, [t.loadFailed]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  // An investor's confirmation shows up without a reload.
  useLiveRefresh(() => { if (!saving && !form) void load(true); }, 60_000);

  const current = useMemo(() => currentRound(rounds), [rounds]);
  const sorted = useMemo(() => [...rounds].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (b.openedOn || b.createdTime).localeCompare(a.openedOn || a.createdTime)), [rounds]);
  const totals = useMemo(() => totalsByCurrency(rounds), [rounds]);
  const opened = rounds.find(r => r.id === openId) ?? null;

  const ctx: FounderContext | null = companyId ? { founderCompanyId: companyId, companyName: founderCompanyName || currentUser.name, user: { name: currentUser.name, email: userEmail } } : null;
  const failText = (err: unknown) => isPermissionError(err) ? t.noPermission : err instanceof FundraisingFieldFullError ? t.fieldFull : err instanceof Error && err.message ? err.message : t.saveFailed;

  async function save(input: RoundInput) {
    if (!ctx || !form) return;
    setSaving(true); setFormError('');
    try {
      if (form.round) await updateRound(form.round, input, ctx); else await createRound(input, ctx);
      setForm(null); setNotice(t.saved);
      await load(true);
    } catch (err) { setFormError(failText(err)); }
    finally { setSaving(false); }
  }

  const conversationsFor = (round: FundraisingRound) => async (change: (list: Conversation[]) => Conversation[]) => {
    try {
      const next = await mutateConversations(round.id, change, currentUser.name);
      setRounds(rs => rs.map(r => (r.id === round.id ? { ...r, conversations: next } : r)));
      setNotice(t.convSaved);
    } catch (err) {
      setNotice('');
      throw new Error(failText(err), { cause: err });
    }
  };

  function exportCsv() {
    const header = [t.colRound, t.colStage, t.colInstrument, t.colStatus, t.fCurrency, t.colTarget, t.fMinimum, t.colReported, t.colConfirmation, t.colConfirmed, t.fPreMoney, t.fOpened, t.colTargetClose, t.fClosed, t.fLead];
    const rows = sorted.map(r => [r.name, r.stage, r.instrument, statusLabel(t, r.status), r.currency, r.targetRaise, r.minimumRaise, r.amountRaised,
      confirmLabel(t, r.confirmationStatus), isConfirmed(r) ? r.confirmedAmount : '', r.preMoney, r.openedOn, r.targetCloseDate, r.closedOn, r.leadInvestor]);
    const blob = new Blob(['﻿' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${t.csvFile}-${today()}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  if (companyId === undefined || (loading && !error)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
        <div className="h-52 rounded-3xl bg-gradient-to-br from-emerald-50 to-sky-50 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-28 bg-white border border-gray-100 rounded-3xl animate-pulse" />)}</div>
      </div>
    );
  }
  if (companyId === null) {
    return (
      <div className="max-w-lg mx-auto text-center py-16">
        <span className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-400 inline-flex items-center justify-center mb-4"><Building2 size={24} /></span>
        <p className="text-base font-semibold text-gray-900">{t.noProfileTitle}</p>
        <p className="text-sm text-gray-500 mt-1">{t.noProfile}</p>
        <Link to="/company" className="inline-flex items-center gap-1.5 mt-5 text-sm font-medium bg-gray-900 text-white px-4 py-2 rounded-full hover:bg-gray-800">{t.openCompany}<ChevronRight size={14} /></Link>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-8 text-center">
        <AlertCircle size={22} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }

  const openNew = () => { setFormError(''); setNotice(''); setForm({ round: null }); };
  const openEdit = (r: FundraisingRound) => { setFormError(''); setNotice(''); setForm({ round: r }); };

  return (
    <div className="space-y-6">
      <Hero round={current} t={t} locale={locale} onNew={openNew} onEdit={() => current && openEdit(current)} onOpen={() => current && setOpenId(current.id)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-start gap-2 text-xs text-gray-500 max-w-2xl"><Eye size={14} className="mt-0.5 shrink-0 text-gray-400" />{t.visibilityNote}</p>
        {loadedAt && (
          <button type="button" onClick={() => void load(true)} title={t.liveNote} className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-700">
            <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-300 animate-ping opacity-60" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
            {t.updatedAt.replace('{time}', loadedAt.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }))}<RefreshCw size={11} />
          </button>
        )}
      </div>
      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}

      {current && <CurrentKpis round={current} t={t} locale={locale} />}

      {current && isOpen(current) && (
        <section className="bg-white border border-gray-100 rounded-3xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><MessagesSquare size={15} className="text-sky-400" />{t.tabConversations} · {current.name}</h3>
              <p className="text-[11px] text-gray-400 mt-0.5">{t.kpiPipelineSub}</p>
            </div>
          </div>
          <ConversationBoard conversations={current.conversations} currency={current.currency} editable t={t} locale={locale} onChange={conversationsFor(current)} />
        </section>
      )}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{t.roundsTitle}</h3>
            {totals.length > 1 && <p className="text-[11px] text-gray-400">{t.perCurrency}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={rounds.length === 0}><Download size={12} className="mr-1.5" />{t.exportCsv}</Button>
            <Button variant="primary" size="sm" onClick={openNew}><Plus size={12} className="mr-1.5" />{t.newRound}</Button>
          </div>
        </div>
        {totals.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {totals.map(x => (
              <span key={x.currency} className="text-[11px] text-gray-600 bg-white border border-gray-100 rounded-full px-3 py-1">
                <span className="font-semibold">{x.currency}</span> · {t.colReported}: {money(x.reported, x.currency, locale)} · {t.colConfirmed}: {money(x.confirmed, x.currency, locale)}
              </span>
            ))}
          </div>
        )}
        {rounds.length === 0 ? <EmptyRounds t={t} onNew={openNew} /> : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sorted.map(r => <RoundCard key={r.id} round={r} t={t} locale={locale} onOpen={() => setOpenId(r.id)} />)}
          </div>
        )}
      </section>

      {opened && (
        <RoundDrawer round={opened} t={t} locale={locale} onClose={() => setOpenId('')}
          onEdit={() => { setOpenId(''); openEdit(opened); }} onConversations={conversationsFor(opened)} />
      )}
      {form && (
        <RoundFormModal initial={form.round ? inputFromRound(form.round) : emptyRoundInput(current?.currency || 'INR')} isNew={!form.round}
          options={options} saving={saving} error={formError} t={t} locale={locale} onSave={i => void save(i)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function Hero({ round, t, locale, onNew, onEdit, onOpen }: {
  round: FundraisingRound | null; t: FrText; locale: string; onNew: () => void; onEdit: () => void; onOpen: () => void;
}) {
  const decor = (
    <>
      <span aria-hidden className="absolute -top-20 -right-16 w-64 h-64 rounded-full bg-emerald-100/60" />
      <span aria-hidden className="absolute bottom-[-4rem] right-52 w-32 h-32 rounded-full bg-sky-100/70" />
      <svg aria-hidden viewBox="0 0 200 120" className="absolute right-8 top-6 w-52 h-32 opacity-60 hidden lg:block" fill="none">
        <rect x="10" y="70" width="22" height="40" rx="6" fill="#bbf7d0" /><rect x="44" y="52" width="22" height="58" rx="6" fill="#a5f3fc" />
        <rect x="78" y="36" width="22" height="74" rx="6" fill="#c7d2fe" /><rect x="112" y="20" width="22" height="90" rx="6" fill="#ddd6fe" />
        <path d="M14 58 L52 42 L88 26 L124 8" stroke="#34d399" strokeWidth="3" strokeLinecap="round" />
        <circle cx="124" cy="8" r="5" fill="#10b981" /><path d="M150 30 l10 -10 l10 10 M160 20 v30" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </>
  );
  if (!round) {
    return (
      <section className="relative overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-7">
        {decor}
        <div className="relative max-w-xl">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-full px-2.5 py-1 bg-emerald-100 text-emerald-700"><Rocket size={12} />{t.title}</span>
          <h2 className="mt-3 text-2xl font-bold text-gray-900">{t.heroNone}</h2>
          <p className="mt-1.5 text-sm text-gray-600">{t.heroNoneSub}</p>
          <Button variant="primary" className="mt-5" onClick={onNew}><Plus size={14} className="mr-1.5" />{t.newRound}</Button>
        </div>
      </section>
    );
  }
  const f = roundFigures(round);
  const days = isOpen(round) ? daysBetween(today(), round.targetCloseDate) : null;
  return (
    <section className="relative overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-6 sm:p-7">
      {decor}
      <div className="relative grid gap-6 lg:grid-cols-[1fr_18rem] lg:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-full px-2.5 py-1 bg-emerald-100 text-emerald-700"><Rocket size={12} />{t.currentLabel}</span>
            <StatusPill status={round.status} t={t} />
            {round.stage && <span className="text-[11px] font-medium text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">{round.stage}</span>}
            {round.instrument && <span className="text-[11px] font-medium text-gray-600 bg-white/80 rounded-full px-2 py-0.5">{round.instrument}</span>}
          </div>
          <button type="button" onClick={onOpen} className="mt-3 text-left text-2xl sm:text-[1.7rem] font-bold text-gray-900 tracking-tight hover:underline decoration-emerald-300">{round.name}</button>
          <div className="mt-4 max-w-2xl">
            <div className="flex flex-wrap items-end justify-between gap-2 mb-2">
              <p className="text-3xl font-bold text-gray-900 tabular-nums">{money(f.reported, round.currency, locale)}
                <span className="text-base font-medium text-gray-400"> / {money(f.target, round.currency, locale)}</span></p>
              {f.reportedPct !== null && <p className="text-sm font-semibold text-emerald-700">{t.ofTarget.replace('{pct}', f.reportedPct.toFixed(0))}</p>}
            </div>
            <RaiseBar round={round} t={t} className="h-4" />
            <div className="mt-2.5"><RaiseLegend t={t} /></div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={onEdit}><Pencil size={14} className="mr-1.5" />{t.editRound}</Button>
            <Button variant="outline" className="bg-white/70" onClick={onNew}><Plus size={14} className="mr-1.5" />{t.newRound}</Button>
            {days !== null && <span className={cn('text-xs ml-1', days < 0 ? 'text-amber-700' : 'text-gray-500')}>{days >= 0 ? t.daysLeft.replace('{n}', String(days)) : t.daysOver.replace('{n}', String(-days))}</span>}
            {round.status === 'Closed' && round.closedOn && <span className="text-xs text-gray-500 ml-1">{t.closedOnLabel.replace('{date}', formatDate(round.closedOn, locale))}</span>}
          </div>
        </div>
        <div className={cn('rounded-2xl p-4 border backdrop-blur', isConfirmed(round) ? 'bg-emerald-50/90 border-emerald-100' : 'bg-white/80 border-white')}>
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500">{isConfirmed(round) ? <BadgeCheck size={13} className="text-emerald-500" /> : <CircleDashed size={13} />}{t.confirmTitle}</p>
          <p className={cn('mt-1 text-2xl font-bold tabular-nums', isConfirmed(round) ? 'text-emerald-700' : 'text-gray-300')}>{isConfirmed(round) ? money(round.confirmedAmount, round.currency, locale) : '—'}</p>
          <div className="mt-2"><ConfirmationLine round={round} t={t} locale={locale} /></div>
        </div>
      </div>
    </section>
  );
}

function CurrentKpis({ round, t, locale }: { round: FundraisingRound; t: FrText; locale: string }) {
  const f = roundFigures(round);
  const m = (n: number | null) => money(n, round.currency, locale);
  const active = round.conversations.filter(c => c.stage !== 'Passed' && c.stage !== 'Committed').length;
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <Kpi icon={Target} tone="violet" label={t.kpiTarget} value={m(f.target)} sub={t.estimate} />
      <Kpi icon={TrendingUp} tone="indigo" label={t.kpiReported} value={m(f.reported)} sub={t.founderReported} />
      <Kpi icon={BadgeCheck} tone="emerald" label={t.kpiConfirmed} value={m(f.confirmed)} sub={f.confirmed === null ? t.notConfirmed : t.investorConfirmed} />
      <Kpi icon={HandCoins} tone="amber" label={t.kpiSoft} value={m(f.softCommitted)} sub={t.kpiSoftSub} />
      <Kpi icon={Info} tone="sky" label={t.kpiPipeline} value={m(f.pipeline)} sub={t.kpiPipelineSub} />
      <Kpi icon={Users} tone="rose" label={t.kpiConversations} value={String(active)} />
    </div>
  );
}

function EmptyRounds({ t, onNew }: { t: FrText; onNew: () => void }) {
  return (
    <div className="text-center py-14 px-6 bg-white border border-gray-100 rounded-3xl">
      <span className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-400 inline-flex items-center justify-center mb-3"><Rocket size={22} /></span>
      <p className="text-sm font-semibold text-gray-800 mb-1">{t.heroNone}</p>
      <p className="text-xs text-gray-400 mb-4 max-w-sm mx-auto">{t.heroNoneSub}</p>
      <Button variant="primary" onClick={onNew}><Plus size={14} className="mr-1.5" />{t.newRound}</Button>
    </div>
  );
}
