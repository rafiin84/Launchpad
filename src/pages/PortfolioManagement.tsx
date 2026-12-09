import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Search, Plus, Download, GitCompare, AlertCircle, Loader2, Briefcase, RefreshCw, Clock, ChevronDown, Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { Button } from '../components/ui/Button';
import { cn } from '../lib/cn';
import {
  createPortfolioEntry, emptyInput, fetchPortfolioEntries,
  inputFromEntry, updatePortfolioEntry, type PortfolioEntry, type PortfolioEntryInput,
} from '../services/crmPortfolioManagement';
import { fetchCRMPortfolio, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { fetchInvestments, type InvestmentRecord } from '../services/crmInvestments';
import PortfolioValueOverview from '../components/portfolio/PortfolioValueOverview';
import {
  evaluateHealth, hasNotReportedRecently, staleThresholdDays, type HealthStatus,
} from '../lib/portfolioHealth';
import { HEALTH_RULES as rules } from '../config/portfolioHealthRules';
import type { TimelineEvent } from '../lib/portfolioTimeline';
import { formatDate, formatMoney, formatPercent, toCsv } from '../lib/portfolioFormat';
import AllocationCards from '../components/portfolio/AllocationCards';
import CompanyPanel from '../components/portfolio/CompanyPanel';
import CompareModal from '../components/portfolio/CompareModal';
import EntryFormModal from '../components/portfolio/EntryFormModal';
import { HealthBadge } from '../components/portfolio/portfolioUi';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import { healthLabel } from '../components/portfolio/portfolioText';

const MAX_COMPARE = 4;
// Rules are a config constant, so the stale threshold is too.
const staleDays = staleThresholdDays(rules);
type Filter = 'all' | HealthStatus;
const HEALTH_FILTERS: HealthStatus[] = ['on_track', 'needs_attention', 'at_risk', 'data_unavailable'];

function PortfolioManagementPage() {
  const { t: all, language } = useLanguage();
  const t = all.portfolioManagement;
  const navigate = useNavigate();
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();

  useEffect(() => {
    setPageTitle(t.title, t.intro);
    return () => setPageTitle(null);
  }, [t]);

  const [entries, setEntries] = useState<PortfolioEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [investments, setInvestments] = useState<InvestmentRecord[]>([]);
  const [invLoading, setInvLoading] = useState(true);
  const [invFailed, setInvFailed] = useState(false);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sector, setSector] = useState('');
  const [stage, setStage] = useState('');
  const [fund, setFund] = useState('');
  const [geography, setGeography] = useState('');
  const [status, setStatus] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareNotice, setCompareNotice] = useState(false);
  const [panelId, setPanelId] = useState<string | null>(null);

  const [form, setForm] = useState<null | { mode: 'add' | 'edit'; entryId?: string; initial: PortfolioEntryInput }>(null);
  const [formCompanies, setFormCompanies] = useState<CRMPortfolioRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [preparingAdd, setPreparingAdd] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      setEntries(await fetchPortfolioEntries());
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [t.loadFailed]);

  useEffect(() => { void load(); }, [load]);

  // Investments feed the value overview; a failure there never blocks the company list.
  const loadInvestments = useCallback(async () => {
    try { setInvestments(await fetchInvestments()); setInvFailed(false); }
    catch { setInvFailed(true); }
    finally { setInvLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void loadInvestments(); }, [loadInvestments]);


  const rows = useMemo(() => entries.map(entry => ({
    entry,
    health: evaluateHealth({
      runwayMonths: entry.runwayMonths,
      revenueGrowthPct: entry.revenueGrowthPct,
      monthlyBurn: entry.monthlyBurn,
      lastCompanyUpdate: entry.lastCompanyUpdate,
      recordedStatus: entry.recordedHealth,
      recordedReason: entry.recordedHealthReason,
    }, rules),
    stale: hasNotReportedRecently(entry.lastCompanyUpdate, staleDays),
  })), [entries]);

  const counts = useMemo(() => {
    const c: Record<HealthStatus, number> = { on_track: 0, needs_attention: 0, at_risk: 0, data_unavailable: 0 };
    for (const r of rows) c[r.health.status]++;
    return c;
  }, [rows]);

  // Companies each fund (Investor Entity on Investments) has invested in — the Fund filter.
  const fundCompanies = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const i of investments) {
      if (!i.investorEntity || !i.companyId) continue;
      const set = m.get(i.investorEntity) ?? new Set<string>();
      set.add(i.companyId); m.set(i.investorEntity, set);
    }
    return m;
  }, [investments]);
  const distinct = (vals: string[]) => [...new Set(vals.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map(v => ({ value: v, label: v }));
  const sectorOptions = useMemo(() => distinct(entries.map(e => e.sector)), [entries]);
  const stageOptions = useMemo(() => distinct(entries.map(e => e.currentStage)), [entries]);
  const geoOptions = useMemo(() => distinct(entries.map(e => e.geography)), [entries]);
  const statusOptions = useMemo(() => distinct(entries.map(e => e.status)), [entries]);
  const fundOptions = useMemo(() => distinct([...fundCompanies.keys()]), [fundCompanies]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inFund = fund ? fundCompanies.get(fund) ?? new Set<string>() : null;
    return rows.filter(r =>
      (filter === 'all' || r.health.status === filter) &&
      (!sector || r.entry.sector === sector) && (!stage || r.entry.currentStage === stage) &&
      (!geography || r.entry.geography === geography) && (!status || r.entry.status === status) &&
      (!inFund || inFund.has(r.entry.companyId)) &&
      (!q || [r.entry.companyName, r.entry.sector, r.entry.geography, r.entry.currentStage].some(v => v.toLowerCase().includes(q))));
  }, [rows, query, filter, sector, stage, geography, status, fund, fundCompanies]);

  const filtersActive = !!(query || sector || stage || fund || geography || status || filter !== 'all');
  const moreActive = !!(geography || status || filter !== 'all');
  // The overview follows the filters: with none set it covers every investment; otherwise the visible companies' (and the fund's).
  const overviewInvestments = useMemo(() => {
    if (!filtersActive) return investments;
    const ids = new Set(visible.map(r => r.entry.companyId).filter(Boolean));
    return investments.filter(i => ids.has(i.companyId) && (!fund || i.investorEntity === fund));
  }, [filtersActive, investments, visible, fund]);
  const clearFilters = () => { setQuery(''); setSector(''); setStage(''); setFund(''); setGeography(''); setStatus(''); setFilter('all'); };

  const staleCount = rows.filter(r => r.stale).length;
  const panelRow = panelId ? rows.find(r => r.entry.id === panelId) ?? null : null;
  const compareRows = compareIds.map(id => rows.find(r => r.entry.id === id)).filter((r): r is NonNullable<typeof r> => !!r);

  function toggleCompare(id: string) {
    setCompareNotice(false);
    setCompareIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= MAX_COMPARE) { setCompareNotice(true); return prev; }
      return [...prev, id];
    });
  }

  async function openAdd() {
    setPreparingAdd(true); setFormError('');
    try {
      const companies = await fetchCRMPortfolio();
      const taken = new Set(entries.map(e => e.companyId).filter(Boolean));
      setFormCompanies(companies.filter(c => !taken.has(c.id)));
    } catch {
      setFormCompanies([]);
      setFormError(t.loadFailed);
    } finally {
      setPreparingAdd(false);
    }
    setForm({ mode: 'add', initial: { ...emptyInput(), confirmedOn: new Date().toISOString().slice(0, 10) } });
  }

  function openEdit(entry: PortfolioEntry) {
    setFormError(''); setFormCompanies([]);
    setForm({ mode: 'edit', entryId: entry.id, initial: inputFromEntry(entry) });
  }

  async function save(input: PortfolioEntryInput) {
    if (!form) return;
    setSaving(true); setFormError('');
    try {
      if (form.mode === 'add') {
        // The investment goes on the company's timeline in the same create call.
        const amount = input.totalInvested.trim() === '' ? null : Number(input.totalInvested);
        const id = await createPortfolioEntry(input, {
          type: 'Initial Investment', title: input.companyName.trim(),
          date: input.initialInvestmentDate || new Date().toISOString().slice(0, 10),
          amount: amount !== null && Number.isFinite(amount) ? amount : null,
        });
        setPanelId(id);
      } else if (form.entryId) {
        await updatePortfolioEntry(form.entryId, input);
      }
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error && err.message ? err.message : t.actionFailed);
    } finally {
      setSaving(false);
    }
  }

  /** The panel just saved an event — mirror it here so the page and panel agree without a refetch. */
  function applyTimeline(entryId: string, timeline: TimelineEvent[]) {
    setEntries(prev => prev.map(e => (e.id === entryId ? { ...e, timeline } : e)));
  }

  function exportCsv() {
    if (visible.length === 0) return;
    const header = [
      t.colCompany, t.colSector, t.colGeography, t.colStage, t.colInitialInvestment, t.colTotalInvested,
      t.colLatestValuation, t.colValuationAsOf, t.colOwnership, t.colStatus, t.colHealth,
      t.reportingPeriod, t.colMetricsAsOf, t.metricRevenue, t.metricRevenueGrowth,
      t.metricBurn, t.metricRunway, t.metricHeadcount, t.metricOpenRoles, t.colLastUpdate,
    ];
    const body = visible.map(({ entry: e, health }) => [
      e.companyName, e.sector, e.geography, e.currentStage, e.initialInvestmentDate, e.totalInvested,
      e.latestValuation, e.valuationAsOf, e.ownershipPct, e.status, healthLabel(t, health.status),
      e.reportingPeriod, e.metricsAsOf, e.latestRevenue, e.revenueGrowthPct, e.monthlyBurn,
      e.runwayMonths, e.headcount, e.openRoles, e.lastCompanyUpdate,
    ]);
    // A BOM so Excel reads the UTF-8 (company names, Japanese labels) correctly.
    const blob = new Blob(['﻿' + toCsv(header, body)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t.exportFilename}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const actions = (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => setCompareOpen(true)} disabled={compareIds.length < 2}
        title={compareIds.length < 2 ? t.compareHint : undefined}>
        <GitCompare size={14} className="mr-1.5" /> {t.compareCompanies}{compareIds.length > 0 && ` (${compareIds.length})`}
      </Button>
      <Button variant="outline" size="sm" onClick={exportCsv} disabled={visible.length === 0}>
        <Download size={14} className="mr-1.5" /> {t.exportPortfolio}
      </Button>
      <Button variant="primary" size="sm" onClick={openAdd} disabled={preparingAdd}>
        {preparingAdd ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Plus size={14} className="mr-1.5" />}
        {t.addInvestment}
      </Button>
    </div>
  );

  const filterSelect = (label: string, value: string, set: (v: string) => void, options: Array<{ value: string; label: string }>) => (
    <label className="relative flex-1 min-w-[9.5rem]">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={e => set(e.target.value)}
        className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
          value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
        <option value="">{label}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
    </label>
  );

  const requestable = visible.filter(r => r.entry.companyId);
  const header = (
    <>
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
        <h1 className="text-xl font-bold tracking-tight text-gray-900 mr-auto">{t.pvTitle}</h1>
        {actions}
        <div className="relative">
          <button type="button" onClick={() => setRequestOpen(o => !o)} aria-expanded={requestOpen} title={t.pvRequestUpdateHint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-900 text-xs font-medium text-gray-900 hover:bg-gray-900 hover:text-white transition-colors">
            <Send size={13} /> {t.pvRequestUpdate}
          </button>
          {requestOpen && (
            <>
              <button type="button" aria-label={t.cancel} className="fixed inset-0 z-10 cursor-default" onClick={() => setRequestOpen(false)} />
              <div className="absolute right-0 mt-2 z-20 w-72 max-h-80 overflow-y-auto bg-white rounded-2xl ring-1 ring-gray-100 shadow-xl p-2">
                <p className="px-2.5 py-2 text-[11px] text-gray-500">{t.pvRequestUpdateHint}</p>
                {requestable.length === 0 && <p className="px-2.5 py-3 text-xs text-gray-400">{t.pvNoCompanies}</p>}
                {requestable.map(r => (
                  <button key={r.entry.id} type="button" onClick={() => { setRequestOpen(false); navigate(`/portfolio/${r.entry.companyId}?tab=relations`); }}
                    className="w-full text-left px-2.5 py-2 rounded-xl text-sm text-gray-800 hover:bg-gray-50 truncate">{r.entry.companyName}</button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>
    <section className="relative z-10 bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_18px_40px_-24px_rgba(16,24,40,0.3)] px-5 py-4 sm:px-6 mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-[1.3] min-w-[12rem]">
          <span className="sr-only">{t.pvKeywords}</span>
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.pvKeywords}
            className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
        </label>
        {filterSelect(t.pvSector, sector, setSector, sectorOptions)}
        {filterSelect(t.pvStage, stage, setStage, stageOptions)}
        {filterSelect(t.pvFund, fund, setFund, fundOptions)}
        <button type="button" onClick={() => setMoreOpen(o => !o)} aria-expanded={moreOpen} title={t.pvMoreFilters}
          className="relative w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700">
          <ChevronDown size={16} className={cn('transition-transform', moreOpen && 'rotate-180')} />
          {moreActive && !moreOpen && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-indigo-500 ring-2 ring-white" />}
        </button>
      </div>
      {moreOpen && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {filterSelect(t.pvGeography, geography, setGeography, geoOptions)}
          {filterSelect(t.pvStatus, status, setStatus, statusOptions)}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.colHealth}>
            {(['all', ...HEALTH_FILTERS] as Filter[]).map(f => (
              <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
                className={cn('px-3 py-1.5 rounded-full text-xs font-medium transition-colors',
                  filter === f ? 'bg-black text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200')}>
                {f === 'all' ? t.filterAll : healthLabel(t, f)}
                <span className="ml-1.5 opacity-60 tabular-nums">{f === 'all' ? rows.length : counts[f]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {filtersActive && <button type="button" onClick={clearFilters} className="mt-3 text-xs font-medium text-indigo-600 hover:underline">{t.pvClear}</button>}
    </section>
    </>
  );

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {header}

      {!error && (
        <div className="mb-6">
          <PortfolioValueOverview investments={overviewInvestments} companies={loading ? 0 : visible.length} loading={invLoading || loading}
            failed={invFailed} t={t} locale={locale} />
        </div>
      )}

      {loading && (
        <div className="space-y-3" aria-busy="true" aria-label={t.loading}>
          {[0, 1, 2, 3].map(i => <div key={i} className="h-14 bg-white border border-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-700">{t.loadFailed}</p>
          <p className="text-xs text-red-500 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full">
            <RefreshCw size={12} /> {t.retry}
          </button>
        </div>
      )}

      {!loading && !error && entries.length === 0 && (
        <div className="text-center py-16 border-2 border-dashed border-gray-100 rounded-2xl">
          <Briefcase size={28} className="text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-700 mb-1">{t.emptyTitle}</p>
          <p className="text-xs text-gray-400 mb-4">{t.emptyDesc}</p>
          <Button variant="primary" onClick={openAdd} disabled={preparingAdd}><Plus size={14} className="mr-1.5" /> {t.addInvestment}</Button>
        </div>
      )}

      {!loading && !error && entries.length > 0 && (
        <div className="space-y-6">
          <section className="bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] overflow-hidden">
            <header className="px-5 sm:px-7 py-4 border-b border-gray-100 flex flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className="text-sm font-bold text-gray-900">{t.pvCompanies}</h2>
              <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{visible.length}</span>
              {staleCount > 0 && (
                <span role="status" title={t.staleBanner}
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 ring-1 ring-amber-100 px-3 py-1 text-[11px] font-medium text-amber-800">
                  <Clock size={12} className="text-amber-500" />
                  {t.staleDetail.replace('{n}', String(staleCount)).replace('{total}', String(rows.length)).replace('{days}', String(staleDays))}
                </span>
              )}
              <span className={cn('ml-auto text-[11px]', compareNotice ? 'text-amber-700 font-medium' : 'text-gray-400')}>{compareNotice ? t.compareMax : t.pvCompareHint}</span>
            </header>

          {visible.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-12">{t.noMatches}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[64rem]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500 bg-gray-50/80">
                    <th className="pl-5 sm:pl-7 py-3 w-8"><span className="sr-only">{t.compareCompanies}</span></th>
                    {[t.colCompany, t.colSector, t.colStage, t.colInitialInvestment, t.colTotalInvested, t.colLatestValuation, t.colOwnership, t.colStatus, t.colHealth, t.colLastUpdate]
                      .map((h, i, arr) => <th key={h} scope="col" className={cn('px-3 py-3 font-semibold whitespace-nowrap', i === arr.length - 1 && 'pr-5 sm:pr-7')}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(({ entry: e, health, stale }) => (
                    <tr key={e.id} onClick={() => setPanelId(e.id)}
                      className={cn('border-t border-gray-100 cursor-pointer transition-colors hover:bg-gray-50/70', panelId === e.id && 'bg-indigo-50/50')}>
                      <td className="pl-5 sm:pl-7 py-3.5" onClick={ev => ev.stopPropagation()}>
                        <input type="checkbox" checked={compareIds.includes(e.id)} onChange={() => toggleCompare(e.id)}
                          aria-label={`${t.compareCompanies}: ${e.companyName}`} className="w-4 h-4 rounded border-gray-300 accent-gray-900" />
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <button className="flex items-center gap-2.5 text-left group" onClick={ev => { ev.stopPropagation(); setPanelId(e.id); }}>
                          <CompanyLogo name={e.companyName || '?'} size={8} className="rounded-lg" />
                          <span className="font-semibold text-gray-900 group-hover:text-indigo-600">{e.companyName}</span>
                        </button>
                      </td>
                      <td className="px-3 py-3.5 text-gray-600">{e.sector || '—'}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        {e.currentStage ? <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 rounded-md px-2 py-0.5">{e.currentStage}</span> : <span className="text-gray-400">—</span>}
                      </td>
                      <td className="px-3 py-3.5 text-gray-600 whitespace-nowrap">{formatDate(e.initialInvestmentDate, locale)}</td>
                      <td className="px-3 py-3.5 text-gray-900 font-bold tabular-nums whitespace-nowrap">{formatMoney(e.totalInvested)}</td>
                      <td className="px-3 py-3.5 tabular-nums whitespace-nowrap">
                        <span className={e.latestValuation === null ? 'text-gray-300' : 'text-gray-900 font-semibold'}>{formatMoney(e.latestValuation)}</span>
                        {e.valuationAsOf && <span className="block text-[11px] text-gray-400">{t.asOf.replace('{date}', formatDate(e.valuationAsOf, locale))}</span>}
                      </td>
                      <td className="px-3 py-3.5 text-gray-700 tabular-nums">{formatPercent(e.ownershipPct)}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        {e.status ? (
                          <span className="inline-flex items-center gap-1.5 text-gray-700"><span className={cn('w-1.5 h-1.5 rounded-full', e.status === 'Active' ? 'bg-emerald-500' : 'bg-gray-300')} />{e.status}</span>
                        ) : <span className="text-gray-400">—</span>}
                      </td>
                      <td className="px-3 py-3.5"><HealthBadge status={health.status} t={t} /></td>
                      <td className={cn('px-3 py-3.5 pr-5 sm:pr-7 whitespace-nowrap', stale ? 'text-amber-600 font-medium' : 'text-gray-600')}>
                        {e.lastCompanyUpdate ? formatDate(e.lastCompanyUpdate, locale) : t.notReported}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </section>

          <AllocationCards entries={entries} t={t} />
        </div>
      )}

      {panelRow && (
        <CompanyPanel
          key={panelRow.entry.id}
          entry={panelRow.entry} health={panelRow.health} language={language} t={t}
          onClose={() => setPanelId(null)}
          onEdit={() => openEdit(panelRow.entry)}
          onOpenCompany={() => navigate(`/portfolio/${panelRow.entry.companyId}`)}
          onTimelineChange={timeline => applyTimeline(panelRow.entry.id, timeline)}
        />
      )}

      {compareOpen && compareRows.length >= 2 && (
        <CompareModal rows={compareRows} language={language} t={t} onClose={() => setCompareOpen(false)} />
      )}

      {form && (
        <EntryFormModal
          key={form.entryId ?? 'new'}
          mode={form.mode} initial={form.initial} companies={formCompanies}
          saving={saving} error={formError} t={t}
          onSave={save} onClose={() => { if (!saving) setForm(null); }}
        />
      )}
    </div>
  );
}

// Only the investor sees this page. Reviewers are investor-side users but have no
// access to this module in CRM, and founders are never shown it.
export default function PortfolioManagement() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <PortfolioManagementPage />;
}

