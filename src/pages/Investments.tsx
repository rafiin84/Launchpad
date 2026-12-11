import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Search, Plus, Download, AlertCircle, Loader2, Landmark, RefreshCw, Lock, Handshake, Banknote, Undo2, Gem,
  ChevronRight, Building2, Rows3, Info, ListFilter, X,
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
import { formatAmount, ownership, ROUND_ORDER, roundRank, sumByCurrency } from '../lib/investmentCalc';
import { formatDate, toCsv } from '../lib/portfolioFormat';
import InvestmentFormModal from '../components/investments/InvestmentFormModal';
import InvestmentPanel from '../components/investments/InvestmentPanel';
import { statusLabel } from '../components/investments/investmentText';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { CTA_PRIMARY, CTA_SECONDARY } from '../components/ui/cta';
import { tileTone } from '../components/ui/tones';

type StatusFilter = 'all' | (typeof TX_STATUSES)[number];
type View = 'companies' | 'records';

/** One colour per status — the status bar, timeline dots and table dots all use it. */
const STATUS_COLOR: Record<string, string> = {
  Proposed: 'bg-slate-300', Approved: 'bg-sky-400', Committed: 'bg-indigo-400', 'Partially Funded': 'bg-amber-400',
  Funded: 'bg-emerald-500', Closed: 'bg-slate-500', Cancelled: 'bg-rose-400',
};
const VIEW_KEY = 'lp_investments_view';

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
  const [statusOpen, setStatusOpen] = useState(false);
  const statusRef = useRef<HTMLDivElement>(null);
  // The status filter is a pop-over: close it on a click outside or Escape.
  useEffect(() => {
    if (!statusOpen) return;
    const onDown = (e: MouseEvent) => { if (!statusRef.current?.contains(e.target as Node)) setStatusOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setStatusOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [statusOpen]);
  const [panelId, setPanelId] = useState<string | null>(null);
  const [view, setViewState] = useState<View>(() => {
    try { return localStorage.getItem(VIEW_KEY) === 'records' ? 'records' : 'companies'; } catch { return 'companies'; }
  });
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-browser nicety only */ } };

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
    holding: sumByCurrency(visible, r => r.holdingValue),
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

  // The flow strip leads with the most-used currency; others are listed under it, never added in.
  const mainCurrency = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of visible) if (r.currency) n.set(r.currency, (n.get(r.currency) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  }, [visible]);
  const pick = (items: Array<{ currency: string; amount: number }>) => {
    const main = items.find(i => i.currency === mainCurrency) ?? items[0] ?? null;
    const rest = items.filter(i => i !== main).map(i => formatAmount(i.amount, i.currency, locale));
    return { main: main ? formatAmount(main.amount, main.currency, locale) : null, mainAmount: main?.amount ?? null, rest };
  };

  // Each company's rounds in order, earliest first.
  const companyGroups = useMemo(() => {
    const m = new Map<string, { key: string; name: string; rounds: InvestmentRecord[] }>();
    for (const r of visible) {
      const key = r.companyId || r.companyName || r.id;
      const g = m.get(key) ?? { key, name: r.companyName || '—', rounds: [] };
      g.rounds.push(r); m.set(key, g);
    }
    for (const g of m.values()) g.rounds.sort((a, b) => roundRank(a.round) - roundRank(b.round) || a.investmentDate.localeCompare(b.investmentDate));
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [visible]);

  const flow = (() => {
    const committed = pick(summary.committed), funded = pick(summary.funded);
    const pct = committed.mainAmount && funded.mainAmount !== null && summary.funded.some(i => i.currency === mainCurrency) && summary.committed.some(i => i.currency === mainCurrency)
      ? Math.round((funded.mainAmount / committed.mainAmount) * 100) : null;
    return [
      { icon: Handshake, label: t.summaryCommitted, sub: t.flowCommittedSub, ...committed, tone: 'text-violet-600' },
      { icon: Banknote, label: t.summaryFunded, sub: pct !== null ? t.flowFundedPct.replace('{p}', String(pct)) : t.notRecorded, ...funded, tone: 'text-sky-600' },
      { icon: Undo2, label: t.summaryRealized, sub: t.flowRealizedSub, ...pick(summary.realized), tone: 'text-emerald-600' },
      { icon: Gem, label: t.flowHolding, sub: t.flowHoldingSub, ...pick(summary.holding), tone: 'text-orange-600' },
    ];
  })();

  const PANEL = 'bg-white rounded-[28px] ring-1 ring-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-24px_rgba(15,23,42,0.35)]';

  return (
    <div className="relative w-full px-4 sm:px-6 lg:px-8 pt-4 pb-12">

      <div className="relative">
        {/* ── Heading row ─────────────────────────────────────────────────── */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-5 px-1">
          <div className="mr-auto min-w-0 flex-1 basis-72">
            <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
            <p className="text-xs text-gray-500 mt-0.5">{t.intro}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportTransactions} disabled={visible.length === 0}
              className={CTA_SECONDARY}>
              <Download size={13} /><span className="hidden sm:inline">{t.exportTransactions}</span>
            </button>
            {canCreate && (
              <button type="button" onClick={() => void openAdd()} disabled={preparingAdd}
                className={CTA_PRIMARY}>
                {preparingAdd ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}{t.addInvestmentRecord}
              </button>
            )}
          </div>
          <div className="hidden md:flex items-center gap-2 pl-1">
            <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
            <HeaderActions />
          </div>
        </div>

        {!loading && !error && access.canEdit === false && (
          <p role="status" className="flex items-center gap-2 text-xs text-slate-500 mb-4 px-1"><Lock size={12} /> {t.readOnlyNote}</p>
        )}

        {loading && (
          <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
            <div className={cn(PANEL, 'h-44 animate-pulse')} />
            <div className={cn(PANEL, 'h-24 animate-pulse')} />
            {[0, 1, 2].map(i => <div key={i} className={cn(PANEL, 'h-32 animate-pulse')} />)}
          </div>
        )}

        {!loading && error && (
          <div role="alert" className={cn(PANEL, 'p-8 text-center')}>
            <span className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center"><AlertCircle size={20} /></span>
            <p className="mt-3 text-sm font-semibold text-slate-900">{t.loadFailed}</p>
            <p className="text-xs text-slate-500 mt-1 break-words">{error}</p>
            <button onClick={() => void load()} className={cn(CTA_PRIMARY, 'mt-4')}>
              <RefreshCw size={12} /> {t.retry}
            </button>
          </div>
        )}

        {!loading && !error && records.length === 0 && (
          <div className={cn(PANEL, 'text-center py-16 px-6')}>
            <span className="w-14 h-14 mx-auto rounded-2xl bg-slate-900 text-emerald-300 flex items-center justify-center"><Landmark size={22} /></span>
            <p className="mt-4 text-sm font-semibold text-slate-900">{t.emptyTitle}</p>
            <p className="text-xs text-slate-500 mt-1 mb-5">{t.emptyDesc}</p>
            {canCreate && (
              <Button variant="primary" onClick={() => void openAdd()} disabled={preparingAdd}><Plus size={14} className="mr-1.5" /> {t.addInvestmentRecord}</Button>
            )}
          </div>
        )}

        {!loading && !error && records.length > 0 && (
          <div className="space-y-4">
            {/* ── Capital flow: committed → funded → realized → holding ───── */}
            <section aria-labelledby="inv-flow" className={cn(PANEL, 'px-5 py-4 sm:px-6')}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 id="inv-flow" className="text-sm font-bold text-slate-900">{t.flowTitle}</h2>
                <p className="text-[11px] text-slate-500 min-w-0">{t.flowSub}</p>
                <span title={t.summaryNote} aria-label={t.summaryNote} className="ml-auto text-slate-300 hover:text-slate-500 cursor-help"><Info size={14} /></span>
              </div>
              <ol className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                {flow.map((step, i) => (
                  <li key={step.label} className={cn('relative rounded-2xl px-3.5 py-2.5 flex items-center gap-3 min-w-0', tileTone(i))}>
                    {i > 0 && (
                      <span aria-hidden className="hidden xl:flex absolute -left-2.5 top-1/2 -translate-y-1/2 z-10 w-5 h-5 rounded-full bg-white ring-1 ring-slate-200 items-center justify-center text-slate-400">
                        <ChevronRight size={11} />
                      </span>
                    )}
                    <span className={cn('w-9 h-9 rounded-xl bg-white shadow-sm flex items-center justify-center flex-shrink-0', step.tone)}><step.icon size={16} /></span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">{step.label}</p>
                      <p className={cn('text-xl font-bold tracking-tight tabular-nums truncate leading-tight', step.main ? 'text-slate-900' : 'text-slate-300')}>
                        {step.main ?? '—'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate" title={step.rest.length > 0 ? t.flowAlso.replace('{list}', step.rest.join(' · ')) : undefined}>
                        {step.rest.length > 0 ? t.flowAlso.replace('{list}', step.rest.join(' · ')) : step.sub}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* ── Toolbar: view switch, round, search ─────────────────────── */}
            <div className="flex flex-col md:flex-row md:items-center gap-3 px-1 pt-2">
              <div className="inline-flex self-start items-center gap-1 p-1 bg-slate-100 rounded-full" role="tablist">
                {([['companies', t.viewCompanies, Building2], ['records', t.viewRecords, Rows3]] as const).map(([v, text, Icon]) => (
                  <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
                    className={cn('inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all',
                      view === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>
                    <Icon size={13} className={view === v ? 'text-emerald-600' : ''} />{text}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div ref={statusRef} className="relative">
                  <button type="button" onClick={() => setStatusOpen(o => !o)} aria-expanded={statusOpen} aria-haspopup="dialog"
                    className={cn('inline-flex items-center gap-1.5 h-8 pl-3 pr-3.5 rounded-full text-xs font-semibold ring-1 transition-colors',
                      statusOpen || status !== 'all' ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-700 ring-slate-200 hover:ring-slate-300')}>
                    <ListFilter size={13} className={statusOpen || status !== 'all' ? 'text-emerald-300' : 'text-slate-500'} />
                    {t.pipelineTitle}
                    {status !== 'all' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />}
                  </button>
                  {statusOpen && (
                    <div role="dialog" aria-label={t.pipelineTitle}
                      className="absolute left-0 top-full mt-2 z-40 w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-white ring-1 ring-slate-200 shadow-[0_20px_40px_-20px_rgba(15,23,42,0.35)] p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900">{t.pipelineTitle}</p>
                        <p className="text-[11px] text-slate-500">{t.pipelineHint}</p>
                      </div>
                      <div className="mt-3 flex h-2.5 rounded-full overflow-hidden bg-slate-100 gap-0.5" aria-hidden>
                        {TX_STATUSES.filter(st => counts[st]).map(st => (
                          <span key={st} className={cn('h-full transition-opacity', STATUS_COLOR[st] ?? 'bg-slate-300', status !== 'all' && status !== st && 'opacity-25')}
                            style={{ width: `${(counts[st] / records.length) * 100}%` }} title={`${statusLabel(t, st)}: ${counts[st]}`} />
                        ))}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t.colStatus}>
                        {(['all', ...TX_STATUSES] as StatusFilter[]).map(f => (
                          <button key={f} type="button" onClick={() => { setStatus(f); setStatusOpen(false); }} aria-pressed={status === f}
                            className={cn('inline-flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full text-xs font-medium ring-1 transition-colors',
                              status === f ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-600 ring-slate-200 hover:ring-slate-300')}>
                            {f === 'all'
                              ? <Rows3 size={12} className={status === f ? 'text-emerald-300' : 'text-slate-400'} />
                              : <span className={cn('w-2 h-2 rounded-full', STATUS_COLOR[f] ?? 'bg-slate-300')} />}
                            {f === 'all' ? t.filterAll : statusLabel(t, f)}
                            <span className={cn('tabular-nums font-semibold', status === f ? 'text-emerald-300' : 'text-slate-400')}>{f === 'all' ? records.length : counts[f] ?? 0}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                {status !== 'all' && (
                  <span className="inline-flex items-center gap-1.5 h-8 pl-2.5 pr-1 rounded-full bg-white ring-1 ring-slate-200 text-xs font-medium text-slate-700">
                    <span className={cn('w-2 h-2 rounded-full', STATUS_COLOR[status] ?? 'bg-slate-300')} />
                    {statusLabel(t, status)}
                    <button type="button" onClick={() => setStatus('all')} aria-label={t.filterAll}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={12} /></button>
                  </span>
                )}
                <span className="text-[11px] text-slate-500">{t.recordCount.replace('{n}', String(visible.length))}</span>
              </div>
              <div className="md:ml-auto flex flex-col sm:flex-row gap-2 md:w-[28rem]">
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

            {visible.length === 0 ? (
              <p className={cn(PANEL, 'text-sm text-slate-500 text-center py-10')}>{t.noMatches}</p>
            ) : view === 'companies' ? (
              <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{companyGroups.map(g => <li key={g.key}>{companyLedger(g)}</li>)}</ul>
            ) : recordsTable()}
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

  /** A company as a card: its totals, then its rounds down a short timeline, earliest first; a round opens its record. */
  function companyLedger(g: { key: string; name: string; rounds: InvestmentRecord[] }) {
    const funded = sumByCurrency(g.rounds, r => amountsOf(r).funded);
    const latestPost = [...g.rounds].reverse().find(r => r.postMoney !== null);
    const first = g.rounds.map(r => r.investmentDate).filter(Boolean).sort()[0] ?? '';
    return (
      <div className={cn(PANEL, 'h-full p-5 flex flex-col')}>
        <div className="flex items-center gap-3 min-w-0">
          <CompanyLogo name={g.name} size={10} className="rounded-xl flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 truncate">{g.name}</p>
            <p className="text-[11px] text-slate-500 truncate">
              {(g.rounds.length === 1 ? t.companyMetaOne : t.companyMeta).replace('{n}', String(g.rounds.length)).replace('{d}', first ? formatDate(first, locale) : '—')}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-emerald-50/70 ring-1 ring-emerald-100 px-3 py-2.5 min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700/70 truncate">{t.companyFunded}</p>
            <p className={cn('text-lg font-bold tabular-nums truncate', funded.length ? 'text-emerald-800' : 'text-slate-300')} title={money(funded)}>{funded.length ? money(funded) : '—'}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 ring-1 ring-slate-100 px-3 py-2.5 min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate" title={t.companyLatestPost}>{t.companyLatestPost}</p>
            <p className={cn('text-lg font-bold tabular-nums truncate', latestPost ? 'text-slate-900' : 'text-slate-300')}>
              {latestPost ? formatAmount(latestPost.postMoney, latestPost.currency, locale) : '—'}
            </p>
          </div>
        </div>

        <ol className="mt-4 pt-3 border-t border-dashed border-slate-200 space-y-0.5">
          {g.rounds.map((r, i) => {
            const f = amountsOf(r).funded;
            return (
              <li key={r.id} className="relative">
                {/* the rail down to the next round */}
                {i < g.rounds.length - 1 && <span aria-hidden className="absolute left-[1.15rem] top-7 -bottom-2 w-0.5 bg-slate-200" />}
                <button type="button" onClick={() => setPanelId(r.id)} aria-label={`${t.viewInvestment}: ${g.name} ${r.round || t.roundNone}`}
                  className={cn('group relative w-full flex items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-emerald-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400',
                    panelId === r.id && 'bg-emerald-50/70')}>
                  <span className={cn('w-5 h-5 ml-1 rounded-full ring-4 ring-white flex-shrink-0 transition-transform group-hover:scale-110', STATUS_COLOR[r.status] ?? 'bg-slate-300')} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate group-hover:text-emerald-700">{r.round || t.roundNone}</p>
                    <p className="text-[11px] text-slate-500 truncate">{statusLabel(t, r.status)}{r.instrument ? ` · ${r.instrument}` : ''}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={cn('text-xs font-semibold tabular-nums', f ? 'text-slate-800' : 'text-slate-300')}>{formatAmount(f, r.currency, locale)}</p>
                    <p className="text-[10px] text-slate-400 whitespace-nowrap">{r.investmentDate ? formatDate(r.investmentDate, locale) : t.notRecorded}</p>
                  </div>
                  <ChevronRight size={14} className="text-slate-300 group-hover:text-emerald-600 flex-shrink-0" />
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  /** Every visible record in one table; a row opens its record. */
  function recordsTable() {
    const head = [t.colCompany, t.colRound, t.colStatus, t.colInvestmentDate, t.colCommitted, t.colFunded, t.colValuation];
    return (
      <div className={cn(PANEL, 'overflow-x-auto')}>
        <table className="w-full text-sm min-w-[56rem]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50/80">
              {head.map((h, i) => <th key={h} scope="col" className={cn('px-4 py-3 font-semibold whitespace-nowrap first:pl-6', i >= 4 && 'text-right last:pr-6')}>{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map(r => (
              <tr key={r.id} onClick={() => setPanelId(r.id)} title={t.viewInvestment}
                className={cn('cursor-pointer hover:bg-emerald-50/40 transition-colors', panelId === r.id && 'bg-emerald-50/60')}>
                <td className="pl-6 px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyLogo name={r.companyName || '?'} size={8} className="rounded-lg flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{r.companyName || '—'}</p>
                      <p className="text-[11px] text-slate-400 truncate">{r.reference}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="font-medium text-slate-800">{r.round || '—'}</span>
                  {r.instrument && <span className="block text-[11px] text-slate-400">{r.instrument}</span>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <span className={cn('w-2 h-2 rounded-full', STATUS_COLOR[r.status] ?? 'bg-slate-300')} />{statusLabel(t, r.status)}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDate(r.investmentDate, locale)}</td>
                <td className="px-4 py-3 text-right text-slate-900 tabular-nums whitespace-nowrap">{formatAmount(r.committedAmount, r.currency, locale)}</td>
                <td className="px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">{formatAmount(amountsOf(r).funded, r.currency, locale)}</td>
                <td className="pr-6 px-4 py-3 text-right tabular-nums whitespace-nowrap">
                  <span className="text-slate-900">{formatAmount(r.postMoney, r.currency, locale)}</span>
                  {r.valuationDate && <span className="block text-[11px] text-slate-400">{formatDate(r.valuationDate, locale)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
