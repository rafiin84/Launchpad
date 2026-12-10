import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Search, Plus, Download, AlertCircle, Loader2, Landmark, RefreshCw, Lock, Wallet, FileStack, Building2,
  Hourglass, CircleDollarSign, CheckCircle2, CalendarDays, ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { cn } from '../lib/cn';
import {
  amountsOf, createInvestment, emptyInvestmentInput, fetchInvestmentAccess, fetchInvestments,
  inputFromInvestment, isPermissionError, TX_STATUSES, updateInvestment,
  type InvestmentAccess, type InvestmentInput, type InvestmentRecord,
} from '../services/crmInvestments';
import { fetchCRMPortfolio, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { fetchPortfolioEntries } from '../services/crmPortfolioManagement';
import { formatAmount, ownership, ROUND_ORDER, sumByCurrency } from '../lib/investmentCalc';
import { formatDate, toCsv } from '../lib/portfolioFormat';
import InvestmentFormModal from '../components/investments/InvestmentFormModal';
import InvestmentPanel from '../components/investments/InvestmentPanel';
import RoundHistory from '../components/investments/RoundHistory';
import { StatusBadge } from '../components/investments/investmentUi';
import { statusLabel } from '../components/investments/investmentText';
import { CARD } from '../components/company/companyUi';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';

type StatusFilter = 'all' | (typeof TX_STATUSES)[number];

function InvestmentsPage() {
  const { t: all, language } = useLanguage();
  const t = all.investments;
  const navigate = useNavigate();
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();

  useEffect(() => {
    setPageTitle(t.title, t.intro);
    return () => setPageTitle(null);
  }, [t]);

  const [records, setRecords] = useState<InvestmentRecord[]>([]);
  const [access, setAccess] = useState<InvestmentAccess>({ canCreate: null, canEdit: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [round, setRound] = useState('');
  const [panelId, setPanelId] = useState<string | null>(null);

  const [form, setForm] = useState<null | { mode: 'add' | 'edit'; id?: string; initial: InvestmentInput }>(null);
  const [companies, setCompanies] = useState<CRMPortfolioRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [preparingAdd, setPreparingAdd] = useState(false);

  // Hide controls CRM says this user can't use. Unknown (null) keeps them visible —
  // CRM still enforces, and a refused write is reported plainly.
  const canCreate = access.canCreate !== false;
  const canEdit = access.canEdit !== false;

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [recs, acc] = await Promise.all([fetchInvestments(), fetchInvestmentAccess()]);
      setRecords(recs); setAccess(acc);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [t.loadFailed]);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of records) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [records]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter(r =>
      (status === 'all' || r.status === status) &&
      (!round || r.round === round) &&
      (!q || [r.companyName, r.reference, r.round, r.investorEntity].some(v => v.toLowerCase().includes(q))));
  }, [records, query, status, round]);

  // Summary cards — per currency, never across currencies.
  const summary = useMemo(() => ({
    committed: sumByCurrency(visible, r => r.committedAmount),
    funded: sumByCurrency(visible, r => amountsOf(r).funded),
    realized: sumByCurrency(visible, r => amountsOf(r).realized),
  }), [visible]);

  const panelRecord = panelId ? records.find(r => r.id === panelId) ?? null : null;

  async function openAdd() {
    setPreparingAdd(true); setFormError('');
    try {
      setCompanies(await fetchCRMPortfolio());
    } catch {
      setCompanies([]);
      setFormError(t.loadFailed);
    } finally {
      setPreparingAdd(false);
    }
    setForm({ mode: 'add', initial: emptyInvestmentInput() });
  }

  function openEdit(r: InvestmentRecord) {
    setFormError(''); setCompanies([]);
    setForm({ mode: 'edit', id: r.id, initial: inputFromInvestment(r) });
  }

  async function save(input: InvestmentInput) {
    if (!form) return;
    setSaving(true); setFormError('');
    try {
      if (form.mode === 'add') {
        // Link the record to the company's Portfolio Management entry when it has one.
        const entries = await fetchPortfolioEntries().catch(() => []);
        const entryId = entries.find(e => e.companyId && e.companyId === input.companyId)?.id;
        const id = await createInvestment(input, entryId);
        setPanelId(id);
      } else if (form.id) {
        await updateInvestment(form.id, input);
      }
      setForm(null);
      await load();
    } catch (err) {
      setFormError(isPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.actionFailed);
    } finally {
      setSaving(false);
    }
  }

  function exportTransactions() {
    if (visible.length === 0) return;
    const header = [
      t.colReference, t.colCompany, t.colRound, t.colInstrument, t.colInvestorEntity, t.colStatus, t.colCurrency,
      t.colInvestmentDate, t.colProposed, t.colProposedDate, t.colApprovalDate, t.colCommitted, t.colCommitmentDate,
      t.colFunded, t.colLastFundingDate, t.colRefunded, t.colRealized, t.colPreMoney, t.colValuation,
      t.colValuationDate, t.colHoldingValue, t.colHoldingAsOf, `${t.colOwnership} %`, t.colTermsReference,
    ];
    const body = visible.map(r => {
      const a = amountsOf(r);
      const own = ownership({
        sharesAcquired: r.sharesAcquired, fullyDilutedShares: r.fullyDilutedShares,
        capTableApproved: r.capTableApproved, recordedPct: r.recordedOwnershipPct,
      });
      return [
        r.reference, r.companyName, r.round, r.instrument, r.investorEntity, r.status, r.currency,
        r.investmentDate, r.proposedAmount, r.proposedDate, r.approvalDate, r.committedAmount, r.commitmentDate,
        a.funded, r.lastFundingDate, a.refunded, a.realized, r.preMoney, r.postMoney,
        r.valuationDate, r.holdingValue, r.holdingValueAsOf, own.pct, r.termsReference,
      ];
    });
    // A BOM so Excel reads the UTF-8 (company names, Japanese labels) correctly.
    const blob = new Blob(['﻿' + toCsv(header, body)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t.exportFilename}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const money = (items: Array<{ currency: string; amount: number }>) =>
    items.length === 0 ? t.notRecorded : items.map(i => formatAmount(i.amount, i.currency, locale)).join(' · ');

  // Headline tiles — counts over the records the filters leave visible.
  const tiles = useMemo(() => {
    const count = (...st: string[]) => visible.filter(r => st.includes(r.status)).length;
    const latest = visible.reduce((d, r) => (r.investmentDate > d ? r.investmentDate : d), '');
    return [
      { icon: FileStack, label: t.tileRecords, sub: t.tileRecordsSub, value: String(visible.length) },
      { icon: Building2, label: t.tileCompanies, sub: t.tileCompaniesSub, value: String(new Set(visible.map(r => r.companyId || r.companyName)).size) },
      { icon: Hourglass, label: t.tileInApproval, sub: t.tileInApprovalSub, value: String(count('Proposed', 'Approved')), sky: true },
      { icon: CircleDollarSign, label: t.tileAwaiting, sub: t.tileAwaitingSub, value: String(count('Committed', 'Partially Funded')), sky: true },
      { icon: CheckCircle2, label: t.tileFunded, sub: t.tileFundedSub, value: String(count('Funded', 'Closed')) },
      { icon: CalendarDays, label: t.tileLatest, sub: t.tileLatestSub, value: latest ? formatDate(latest, locale) : '—', sky: true },
    ];
  }, [visible, t, locale]);

  const fundedList = summary.funded.map(i => formatAmount(i.amount, i.currency, locale));
  const companyCount = new Set(visible.map(r => r.companyId || r.companyName)).size;

  return (
    <div className="relative w-full px-4 sm:px-6 lg:px-8 pt-4 pb-12">
      {/* Soft indigo / sky wash behind the top of the page. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(60%_80%_at_15%_0%,rgba(199,210,254,0.45),transparent_70%),radial-gradient(50%_70%_at_85%_10%,rgba(186,230,253,0.4),transparent_70%)]" />

      <div className="relative">
        {/* ── Heading row ─────────────────────────────────────────────────── */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-4 px-1">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white flex items-center justify-center shadow-sm flex-shrink-0">
            <Landmark size={20} />
          </span>
          <div className="min-w-0 basis-full order-last sm:order-none sm:basis-auto sm:flex-1">
            <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
            <p className="mt-0.5 text-xs text-gray-500 line-clamp-2 lg:truncate">{t.intro}</p>
          </div>
          <div className="flex items-center gap-2 ml-auto sm:ml-0">
            <button type="button" onClick={exportTransactions} disabled={visible.length === 0}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-800 bg-white ring-1 ring-gray-200 px-3 py-1.5 rounded-full hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              <Download size={13} /><span className="hidden sm:inline">{t.exportTransactions}</span>
            </button>
            {canCreate && (
              <button type="button" onClick={() => void openAdd()} disabled={preparingAdd}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-gray-900 px-3.5 py-1.5 rounded-full hover:bg-gray-800 transition-colors disabled:opacity-60">
                {preparingAdd ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}{t.addInvestmentRecord}
              </button>
            )}
          </div>
          <div className="hidden md:flex items-center gap-2"><HeaderActions /></div>
        </div>

        {!loading && !error && access.canEdit === false && (
          <p role="status" className="flex items-center gap-2 text-xs text-gray-500 mb-4 px-1"><Lock size={12} /> {t.readOnlyNote}</p>
        )}

        {loading && (
          <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-5 h-64 rounded-3xl bg-gradient-to-br from-[#0f1535] to-[#272a6e] opacity-80 animate-pulse" />
              <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
                {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-32 rounded-3xl bg-white ring-1 ring-gray-100 animate-pulse" />)}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {[0, 1, 2].map(i => <div key={i} className={cn(CARD, 'h-52 animate-pulse')} />)}
            </div>
          </div>
        )}

        {!loading && error && (
          <div role="alert" className={cn(CARD, 'p-8 text-center')}>
            <span className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center"><AlertCircle size={20} /></span>
            <p className="mt-3 text-sm font-semibold text-gray-900">{t.loadFailed}</p>
            <p className="text-xs text-gray-500 mt-1 break-words">{error}</p>
            <button onClick={() => void load()} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-gray-900 hover:bg-gray-800 px-4 py-2 rounded-full">
              <RefreshCw size={12} /> {t.retry}
            </button>
          </div>
        )}

        {!loading && !error && records.length === 0 && (
          <div className={cn(CARD, 'text-center py-16 px-6')}>
            <span className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 ring-1 ring-indigo-100 text-indigo-500 flex items-center justify-center"><Landmark size={22} /></span>
            <p className="mt-4 text-sm font-semibold text-gray-900">{t.emptyTitle}</p>
            <p className="text-xs text-gray-500 mt-1 mb-5">{t.emptyDesc}</p>
            {canCreate && (
              <Button variant="primary" onClick={() => void openAdd()} disabled={preparingAdd}><Plus size={14} className="mr-1.5" /> {t.addInvestmentRecord}</Button>
            )}
          </div>
        )}

        {!loading && !error && records.length > 0 && (
          <div className="space-y-5">
            {/* ── Headline: what has been funded + counts ─────────────────── */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <section className="xl:col-span-5 relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0f1535] via-[#1a1f4d] to-[#272a6e] text-white p-6 shadow-[0_20px_40px_-24px_rgba(30,27,75,0.75)]">
                <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-indigo-400/30 blur-3xl" aria-hidden />
                <div className="pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-sky-400/25 blur-3xl" aria-hidden />
                <div className="relative">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-indigo-300/15 text-indigo-200 flex items-center justify-center"><Wallet size={15} /></span>
                    <p className="text-sm font-medium text-gray-300">{t.heroTitle}</p>
                  </div>
                  <p className={cn('mt-4 font-bold tracking-tight tabular-nums truncate', fundedList.length ? 'text-4xl sm:text-[2.75rem]' : 'text-2xl text-white/50')}>
                    {fundedList[0] ?? t.heroNone}
                  </p>
                  {fundedList.length > 1 && <p className="mt-1 text-sm font-semibold text-indigo-100 tabular-nums">+ {fundedList.slice(1).join(' · ')}</p>}
                  <p className="mt-1 text-sm text-gray-400">
                    {t.heroSub.replace('{n}', String(visible.length)).replace('{c}', String(companyCount))}
                  </p>

                  <div className="mt-6 grid grid-cols-2 gap-3 pt-5 border-t border-white/10">
                    {([[t.summaryCommitted, summary.committed], [t.summaryRealized, summary.realized]] as const).map(([label, items]) => (
                      <div key={label} className="min-w-0">
                        <p className={cn('text-base font-bold tabular-nums truncate', items.length === 0 && 'text-white/40')} title={money(items)}>{money(items)}</p>
                        <p className="text-[11px] text-gray-400 truncate">{label}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-[11px] text-gray-400/80 leading-relaxed">{t.summaryNote}</p>
                </div>
              </section>

              <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
                {tiles.map(tile => (
                  <div key={tile.label} className={cn('rounded-3xl ring-1 p-5 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)] min-w-0',
                    tile.sky ? 'bg-gradient-to-br from-sky-100/80 to-white ring-sky-100' : 'bg-gradient-to-br from-indigo-100/80 to-white ring-indigo-100')}>
                    <span className={cn('w-9 h-9 rounded-xl bg-white flex items-center justify-center', tile.sky ? 'text-sky-600' : 'text-indigo-600')}><tile.icon size={15} /></span>
                    <p className="mt-4 text-2xl font-bold tabular-nums tracking-tight truncate text-gray-900" title={tile.value}>{tile.value}</p>
                    <p className="mt-0.5 text-sm font-semibold text-gray-800 truncate">{tile.label}</p>
                    <p className="text-[11px] text-gray-600/70 truncate">{tile.sub}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* ── Filters ─────────────────────────────────────────────────── */}
            <div className={cn(CARD, 'p-3 flex flex-col lg:flex-row lg:items-center gap-3')}>
              <div className="flex gap-1 overflow-x-auto -mx-1 px-1" role="group" aria-label={t.colStatus}>
                {(['all', ...TX_STATUSES] as StatusFilter[]).map(f => (
                  <button key={f} onClick={() => setStatus(f)} aria-pressed={status === f}
                    className={cn('px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors',
                      status === f ? 'bg-gray-900 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-100')}>
                    {f === 'all' ? t.filterAll : statusLabel(t, f)}
                    <span className={cn('ml-1.5 tabular-nums', status === f ? 'text-indigo-200' : 'text-gray-400')}>{f === 'all' ? records.length : counts[f] ?? 0}</span>
                  </button>
                ))}
              </div>
              <div className="lg:ml-auto flex flex-col sm:flex-row gap-2 lg:w-[28rem]">
                <div className="sm:w-40">
                  <Select value={round} onChange={e => setRound(e.target.value)} aria-label={t.colRound}
                    options={ROUND_ORDER.map(v => ({ value: v, label: v }))} placeholder={t.allRounds} />
                </div>
                <div className="flex-1">
                  <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.searchPlaceholder}
                    aria-label={t.searchPlaceholder} icon={<Search size={15} />} />
                </div>
              </div>
            </div>

            {/* ── Records as cards ────────────────────────────────────────── */}
            <section aria-labelledby="inv-records">
              <div className="flex items-baseline justify-between gap-3 mb-3 px-1">
                <h2 id="inv-records" className="text-sm font-bold text-gray-900">{t.recordsTitle}</h2>
                <p className="text-[11px] text-gray-500">{t.recordsSub.replace('{n}', String(visible.length))}</p>
              </div>
              {visible.length === 0 ? (
                <p className={cn(CARD, 'text-sm text-gray-500 text-center py-10')}>{t.noMatches}</p>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {visible.map(r => <li key={r.id}>{recordCard(r)}</li>)}
                </ul>
              )}
            </section>

            <RoundHistory investments={visible} language={language} t={t} onSelect={setPanelId} />
          </div>
        )}
      </div>

      {panelRecord && (
        <InvestmentPanel
          key={panelRecord.id}
          inv={panelRecord} canEdit={canEdit} language={language} t={t}
          onClose={() => setPanelId(null)}
          onEdit={() => openEdit(panelRecord)}
          onOpenCompany={() => navigate(`/portfolio/${panelRecord.companyId}`)}
          onChanged={updated => setRecords(prev => prev.map(r => (r.id === updated.id ? updated : r)))}
        />
      )}

      {form && (
        <InvestmentFormModal
          key={form.id ?? 'new'}
          mode={form.mode} initial={form.initial} companies={companies}
          saving={saving} error={formError} t={t}
          onSave={save} onClose={() => { if (!saving) setForm(null); }}
        />
      )}
    </div>
  );

  /** One investment round as a card: company, status, round, the money and its dates. */
  function recordCard(r: InvestmentRecord) {
    const funded = amountsOf(r).funded;
    const share = funded !== null && r.committedAmount ? Math.min(100, Math.round((funded / r.committedAmount) * 100)) : null;
    const stats: Array<[string, string]> = [
      [t.colCommitted, formatAmount(r.committedAmount, r.currency, locale)],
      [t.colFunded, formatAmount(funded, r.currency, locale)],
      [t.colValuation, formatAmount(r.postMoney, r.currency, locale)],
    ];
    return (
      <button type="button" onClick={() => setPanelId(r.id)} aria-label={`${t.viewInvestment}: ${r.companyName || r.reference}`}
        className={cn(CARD, 'group w-full h-full text-left p-5 flex flex-col transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-22px_rgba(30,27,75,0.45)] hover:ring-indigo-200',
          panelId === r.id && 'ring-2 ring-indigo-300')}>
        <div className="flex items-start gap-3">
          <CompanyLogo name={r.companyName || '?'} size={10} className="rounded-xl flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-gray-900 truncate group-hover:text-indigo-700">{r.companyName || '—'}</p>
            <p className="text-[11px] text-gray-400 truncate">{r.reference}</p>
          </div>
          <StatusBadge status={r.status} t={t} />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100">{r.round || t.roundNone}</span>
          {r.instrument && <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-gray-50 text-gray-600 ring-1 ring-gray-100">{r.instrument}</span>}
          {r.currency && <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 ring-1 ring-sky-100">{r.currency}</span>}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-gray-50/80 ring-1 ring-gray-100 p-3">
          {stats.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <p className={cn('text-sm font-bold tabular-nums truncate', value === '—' ? 'text-gray-300' : 'text-gray-900')} title={value}>{value}</p>
              <p className="text-[10px] text-gray-500 truncate" title={label}>{label}</p>
            </div>
          ))}
        </div>

        {share !== null && (
          <div className="mt-3">
            <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-sky-400" style={{ width: `${share}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-gray-500">{t.fundedShare.replace('{p}', String(share))}</p>
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-gray-500 min-w-0">
              <CalendarDays size={12} className="flex-shrink-0" />
              <span className="truncate">{r.investmentDate ? formatDate(r.investmentDate, locale) : t.notRecorded}</span>
            </span>
            <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 whitespace-nowrap">
              {t.viewInvestment}<ArrowUpRight size={12} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>
        </div>
      </button>
    );
  }
}

// Investor-side only. Reviewers are investor-side users but have no access to this
// module, and founders are never shown it.
export default function Investments() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <InvestmentsPage />;
}
