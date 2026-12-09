import React, { useState, useEffect } from 'react';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import {
  Building2,
  Plus,
  MapPin,
  Calendar,
  Trash2,
  Pencil,
  Loader2,
  AlertCircle,
  RefreshCw,
  LayoutGrid,
  List,
  Search,
  ChevronDown,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { usePageTitle } from '../context/PageTitleContext';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { fetchCRMPortfolio, deleteCRMPortfolioRecord, setPortfolioModuleOverride, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { fetchZohoModules, type ZohoModule } from '../services/zohoApi';
import { fetchAllCompanyProfiles } from '../services/companyProfile';
import { loadToken } from '../services/oauth';
import { cn } from '../lib/cn';
import { useLanguage } from '../context/LanguageContext';
import { usePortfolioOptions, optionLabel } from '../lib/usePortfolioOptions';
import { formatDate } from '../lib/portfolioFormat';
import { avatarTone } from '../lib/dealBoard';
import { initials } from '../components/dealflow/dealHelpers';

const STATUS_DOT: Record<string, string> = {
  active: 'bg-emerald-500', exited: 'bg-indigo-500', 'written-off': 'bg-rose-500', 'follow-on': 'bg-amber-500',
};
const statusKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-');

function fmtAmount(val: string | number) {
  const amount = typeof val === 'number' ? val : parseFloat(val) || 0;
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(1)}M`;
  if (amount >= 1000) return `$${(amount / 1000).toFixed(0)}K`;
  return amount ? `$${amount}` : '—';
}

function StatusDot({ status, label }: { status: string; label: string }) {
  if (!status) return <span className="text-xs text-gray-400">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-gray-700 whitespace-nowrap">
      <span className={cn('w-1.5 h-1.5 rounded-full', STATUS_DOT[statusKey(status)] ?? 'bg-gray-300')} />{label}
    </span>
  );
}

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

// ─── CRM Company Card ────────────────────────────────────────────────────────

function CRMCompanyCard({ c, onDelete, logoUrl }: { c: CRMPortfolioRecord; onDelete: (id: string) => void; logoUrl?: string }) {
  const { t, language } = useLanguage();
  const options = usePortfolioOptions();
  const amount = parseFloat(c.investmentAmount) || 0;

  return (
    <div className="group bg-white rounded-2xl p-5 ring-1 ring-gray-100 transition-all shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_16px_-8px_rgba(16,24,40,0.10)] hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-12px_rgba(16,24,40,0.18)] hover:-translate-y-px">
      <div className="flex items-start gap-3">
        <Link to={`/portfolio/${c.id}`} className="flex items-center gap-3 flex-1 min-w-0">
          <CompanyLogo name={c.companyName || '?'} website={c.website} logoUrl={logoUrl} size={10} className="rounded-xl" />
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-semibold text-gray-900 truncate">{c.companyName}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {c.industry && <span className="text-[11px] text-gray-500">{optionLabel(options.industry, c.industry)}</span>}
              {c.stage && <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 rounded-md px-2 py-0.5">{optionLabel(options.stage, c.stage)}</span>}
            </div>
          </div>
        </Link>
        <div className="flex items-center gap-0.5 flex-shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
          <Link to={`/portfolio/${c.id}/edit`} className="p-1.5 rounded-full text-gray-400 hover:text-gray-900 hover:bg-gray-100" title={t.common.edit}><Pencil size={13} /></Link>
          <button onClick={() => onDelete(c.id)} className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50" title={t.common.delete}><Trash2 size={13} /></button>
        </div>
      </div>
      <Link to={`/portfolio/${c.id}`} className="block">
        {c.shortDescription && <p className="mt-3 text-xs text-gray-600 leading-relaxed line-clamp-2">{c.shortDescription}</p>}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-gray-50 ring-1 ring-gray-100 px-3 py-2">
            <p className="text-base font-bold text-gray-900 tabular-nums">{fmtAmount(amount)}</p>
            <p className="text-[11px] text-gray-500">{t.portfolioPage.invested}</p>
          </div>
          <div className="rounded-xl bg-gray-50 ring-1 ring-gray-100 px-3 py-2">
            <p className="text-base font-bold text-gray-900 tabular-nums">{c.ownershipPct ? `${c.ownershipPct}%` : '—'}</p>
            <p className="text-[11px] text-gray-500">{t.portfolioPage.ownership}</p>
          </div>
          <div className="rounded-xl bg-gray-50 ring-1 ring-gray-100 px-3 py-2 flex flex-col justify-center">
            <StatusDot status={c.status} label={optionLabel(options.status, c.status)} />
            <p className="text-[11px] text-gray-500">{t.portfolioPage.status}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
          {c.founderName && <span className="truncate">{t.companyDetail.colFounder}: {c.founderName}</span>}
          {c.location && <span className="flex items-center gap-1"><MapPin size={10} />{c.location}</span>}
          {c.investmentDate && <span className="flex items-center gap-1"><Calendar size={10} />{new Date(c.investmentDate).toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', year: 'numeric' })}</span>}
          {c.modifiedTime && <span className="ml-auto whitespace-nowrap">{t.companyDetail.colLastUpdated}: {formatDate(c.modifiedTime, language === 'ja' ? 'ja-JP' : 'en-US')}</span>}
        </div>
      </Link>
    </div>
  );
}

// ─── Portfolio List Table ─────────────────────────────────────────────────────

function PortfolioTable({ companies, onDelete, logoMap }: { companies: CRMPortfolioRecord[]; onDelete: (id: string) => void; logoMap: Record<string, string> }) {
  const { t, language } = useLanguage();
  const options = usePortfolioOptions();
  const th = 'text-left text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-3 whitespace-nowrap';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-sm">
        <thead>
          <tr className="bg-gray-50/80">
            <th className={cn(th, 'pl-5 sm:pl-7')}>{t.portfolioPage.company}</th>
            <th className={th}>{t.portfolioPage.industryStage}</th>
            <th className={th}>{t.portfolioPage.status}</th>
            <th className={cn(th, 'text-right')}>{t.portfolioPage.invested}</th>
            <th className={cn(th, 'text-right')}>{t.portfolioPage.ownershipPct}</th>
            <th className={th}>{t.portfolioPage.location}</th>
            <th className={th}>{t.companyDetail.colFounder}</th>
            <th className={th}>{t.companyDetail.colLastUpdated}</th>
            <th className="px-3 py-3 pr-5 sm:pr-7 w-20" />
          </tr>
        </thead>
        <tbody>
          {companies.map(c => (
            <tr key={c.id} className="group border-t border-gray-100 hover:bg-gray-50/70 transition-colors">
              <td className="pl-5 sm:pl-7 px-3 py-3.5">
                <Link to={`/portfolio/${c.id}`} className="flex items-center gap-2.5">
                  <CompanyLogo name={c.companyName || '?'} website={c.website} logoUrl={logoMap[c.founderEmail?.toLowerCase() || ''] || logoMap[c.companyName?.toLowerCase() || '']} size={8} className="rounded-lg" />
                  <span className="font-semibold text-gray-900 truncate group-hover:text-indigo-600">{c.companyName}</span>
                </Link>
              </td>
              <td className="px-3 py-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-gray-600">{c.industry ? optionLabel(options.industry, c.industry) : '—'}</span>
                  {c.stage && <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 rounded-md px-2 py-0.5 whitespace-nowrap">{optionLabel(options.stage, c.stage)}</span>}
                </div>
              </td>
              <td className="px-3 py-3.5"><StatusDot status={c.status} label={optionLabel(options.status, c.status)} /></td>
              <td className="px-3 py-3.5 text-right font-bold text-gray-900 tabular-nums">{fmtAmount(c.investmentAmount)}</td>
              <td className="px-3 py-3.5 text-right text-gray-700 tabular-nums">{c.ownershipPct ? `${c.ownershipPct}%` : '—'}</td>
              <td className="px-3 py-3.5 text-gray-600">{c.location || '—'}</td>
              <td className="px-3 py-3.5">
                {c.founderName ? (
                  <span className="inline-flex items-center gap-2 text-gray-700 min-w-0">
                    <span className={cn('w-6 h-6 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0', avatarTone(c.founderName))}>{initials(c.founderName)}</span>
                    <span className="truncate">{c.founderName}</span>
                  </span>
                ) : <span className="text-gray-400">—</span>}
              </td>
              <td className="px-3 py-3.5 text-gray-600 whitespace-nowrap">{c.modifiedTime ? formatDate(c.modifiedTime, language === 'ja' ? 'ja-JP' : 'en-US') : '—'}</td>
              <td className="px-3 py-3.5 pr-5 sm:pr-7">
                <div className="flex items-center gap-1 justify-end opacity-60 group-hover:opacity-100 transition-opacity">
                  <Link to={`/portfolio/${c.id}/edit`} className="flex items-center justify-center w-7 h-7 rounded-full text-gray-400 hover:text-gray-900 hover:bg-gray-100" title={t.common.edit}><Pencil size={13} /></Link>
                  <button onClick={() => onDelete(c.id)} className="flex items-center justify-center w-7 h-7 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50" title={t.common.delete}><Trash2 size={13} /></button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function filterCompanies(list: CRMPortfolioRecord[], search: string, industry: string, stage: string, status: string): CRMPortfolioRecord[] {
  const q = search.toLowerCase().trim();
  return list.filter(c =>
    (!industry || c.industry === industry) && (!stage || c.stage === stage) && (!status || c.status === status) &&
    (!q || [c.companyName, c.industry, c.stage, c.location, c.founderName, c.tags].some(f => f?.toLowerCase().includes(q))));
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Portfolio() {
  const { t } = useLanguage();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = (searchParams.get('view') as 'grid' | 'list') || 'list';
  const setView = (v: 'grid' | 'list') =>
    setSearchParams(prev => { const p = new URLSearchParams(prev); p.set('view', v); return p; });
  const [crmCompanies, setCrmCompanies] = useState<CRMPortfolioRecord[]>([]);
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmError, setCrmError] = useState('');
  const [availableModules, setAvailableModules] = useState<ZohoModule[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [logoMap, setLogoMap] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('');
  const [stageF, setStageF] = useState('');
  const [statusF, setStatusF] = useState('');
  const options = usePortfolioOptions();
  const isConnected = !!loadToken();

  const loadCRMData = () => {
    if (!isConnected) { setCrmLoading(false); return; }
    setCrmLoading(true);
    setCrmError('');
    fetchCRMPortfolio()
      .then(data => { setCrmCompanies(data); setAvailableModules([]); })
      .catch(err => setCrmError(err instanceof Error ? err.message : 'Failed to load CRM data'))
      .finally(() => setCrmLoading(false));
  };

  const handleFetchModules = () => {
    setModulesLoading(true);
    fetchZohoModules()
      .then(setAvailableModules)
      .catch(err => setCrmError(err instanceof Error ? err.message : 'Could not load module list'))
      .finally(() => setModulesLoading(false));
  };

  const handleSelectModule = (apiName: string) => {
    setPortfolioModuleOverride(apiName);
    setAvailableModules([]);
    setCrmError('');
    loadCRMData();
  };

  useEffect(() => { setPageTitle(t.nav.company, t.portfolioPage.description); return () => setPageTitle(null); }, [t]);

  useEffect(() => {
    loadCRMData();
    fetchAllCompanyProfiles().then(profiles => {
      const map: Record<string, string> = {};
      for (const p of profiles) {
        if (p.logo && p.email) map[p.email.toLowerCase()] = p.logo;
        if (p.logo && p.data.name) map[p.data.name.toLowerCase()] = p.logo;
      }
      setLogoMap(map);
    }).catch(() => {});
  }, []);

  const handleDeleteCRM = async () => {
    if (!pendingDeleteId) return;
    setDeleting(true);
    try {
      await deleteCRMPortfolioRecord(pendingDeleteId);
      setCrmCompanies(prev => prev.filter(c => c.id !== pendingDeleteId));
    } catch (err) {
      setCrmError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
      setPendingDeleteId(null);
    }
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {pendingDeleteId !== null && (
        <DeleteConfirmModal
          title={t.portfolioPage.deleteTitle}
          message={t.portfolioPage.deleteMessage}
          onConfirm={handleDeleteCRM}
          onCancel={() => setPendingDeleteId(null)}
          deleting={deleting}
        />
      )}
      {/* Header card: title, actions, filters and headline figures */}
      {(() => {
        const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
        const used = (key: 'industry' | 'stage' | 'status', opts: Array<{ value: string; label: string }>) => {
          const vals = [...new Set(crmCompanies.map(c => c[key]).filter(Boolean))];
          return vals.map(v => ({ value: v, label: optionLabel(opts, v) })).sort((a, b) => a.label.localeCompare(b.label));
        };
        const select = (label: string, value: string, set: (v: string) => void, opts: Array<{ value: string; label: string }>) => (
          <label className="relative flex-1 min-w-[9.5rem]">
            <span className="sr-only">{label}</span>
            <select value={value} onChange={e => set(e.target.value)}
              className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
                value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
              <option value="">{label}</option>
              {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
          </label>
        );
        const filtered = filterCompanies(crmCompanies, search, industry, stageF, statusF);
        const invested = filtered.reduce((sum, c) => sum + (parseFloat(c.investmentAmount) || 0), 0);
        const owned = filtered.map(c => parseFloat(c.ownershipPct)).filter(n => Number.isFinite(n) && n > 0);
        const tiles = [
          { label: t.portfolioPage.pfKpiCompanies, value: String(filtered.length) },
          { label: t.portfolioPage.pfKpiInvested, value: invested > 0 ? fmtAmount(invested) : '—' },
          { label: t.portfolioPage.pfKpiActive, value: String(filtered.filter(c => same(c.status, 'active')).length) },
          { label: t.portfolioPage.pfKpiOwnership, value: owned.length ? `${(owned.reduce((a, b) => a + b, 0) / owned.length).toFixed(1)}%` : '—' },
        ];
        const active = !!(search || industry || stageF || statusF);
        return (
          <>
            <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
              <h1 className="text-xl font-bold tracking-tight text-gray-900 mr-auto">{t.nav.company}</h1>
              <div className="hidden sm:inline-flex items-center rounded-full ring-1 ring-gray-300 p-0.5" role="group">
                {([['grid', t.portfolioPage.gridView, LayoutGrid], ['list', t.portfolioPage.listView, List]] as const).map(([id, label, Icon]) => (
                  <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id} title={label}
                    className={cn('w-9 h-7 rounded-full flex items-center justify-center transition-colors', view === id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900')}>
                    <Icon size={14} />
                  </button>
                ))}
              </div>
              <Link to="/portfolio/new" className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold transition-colors">
                <Plus size={15} /> {t.investorDashboard.addCompany}
              </Link>
              <div className="hidden md:flex items-center gap-2 pl-1">
            <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
            <HeaderActions />
          </div>
            </div>
          <section className={cn(CARD, 'px-5 py-4 sm:px-6 mb-4')}>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex-[1.3] min-w-[12rem]">
                <span className="sr-only">{t.portfolioPage.pfKeywords}</span>
                <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t.portfolioPage.pfKeywords}
                  className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
              </label>
              {select(t.portfolioPage.pfIndustry, industry, setIndustry, used('industry', options.industry))}
              {select(t.portfolioPage.pfStage, stageF, setStageF, used('stage', options.stage))}
              {select(t.portfolioPage.pfStatus, statusF, setStatusF, used('status', options.status))}
              {isConnected && (
                <button type="button" onClick={loadCRMData} disabled={crmLoading} title={t.portfolioPage.refresh} aria-label={t.portfolioPage.refresh}
                  className="w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700 disabled:opacity-50">
                  <RefreshCw size={14} className={crmLoading ? 'animate-spin' : ''} />
                </button>
              )}
            </div>
            {active && (
              <button type="button" onClick={() => { setSearch(''); setIndustry(''); setStageF(''); setStatusF(''); }}
                className="mt-3 text-xs font-medium text-indigo-600 hover:underline">{t.portfolioPage.pfClear}</button>
            )}
            {isConnected && crmCompanies.length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-2">
                {tiles.map(tile => (
                  <div key={tile.label} className="flex-[1_1_10rem] rounded-xl bg-gray-50 ring-1 ring-gray-100 px-3.5 py-2 flex items-baseline gap-2 min-w-0">
                    <p className={cn('text-lg font-bold tabular-nums tracking-tight', tile.value === '—' ? 'text-gray-300' : 'text-gray-900')}>{tile.value}</p>
                    <p className="text-xs text-gray-500 truncate">{tile.label}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
          </>
        );
      })()}

      <div className="w-full">
        {/* Not connected notice */}
        {!isConnected && (
          <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl px-5 py-4 mb-4">
            <AlertCircle size={16} className="text-amber-500 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-amber-800">{t.portfolioPage.connectCRM}</p>
              <p className="text-xs text-amber-600 mt-0.5">{t.portfolioPage.connectCRMDesc}</p>
            </div>
            <Link to="/login" className="text-xs font-semibold text-amber-700 hover:text-amber-900 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-full transition-colors flex-shrink-0">
              {t.portfolioPage.connect}
            </Link>
          </div>
        )}

        {/* CRM error + module picker */}
        {crmError && (
          <div className="bg-red-50 border border-red-100 rounded-2xl px-5 py-4 mb-4">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-start gap-2">
                <AlertCircle size={15} className="text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm font-medium text-red-700">{crmError}</p>
              </div>
              {availableModules.length === 0 && (
                <button
                  onClick={handleFetchModules}
                  disabled={modulesLoading}
                  className="flex-shrink-0 flex items-center gap-1.5 text-xs font-semibold bg-white border border-red-200 text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-full transition-colors"
                >
                  {modulesLoading
                    ? <><Loader2 size={12} className="animate-spin" /> {t.common.loading}…</>
                    : <><RefreshCw size={12} /> {t.portfolioPage.showMyModules}</>}
                </button>
              )}
            </div>

            {availableModules.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-red-700 mb-3">
                  {t.portfolioPage.selectModule}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {availableModules.map(m => (
                    <button
                      key={m.api_name}
                      onClick={() => handleSelectModule(m.api_name)}
                      className="text-left bg-white border border-red-100 hover:border-indigo-400 hover:bg-indigo-50 rounded-xl px-3 py-2.5 transition-all group"
                    >
                      <p className="text-xs font-semibold text-gray-900 truncate group-hover:text-indigo-700">
                        {m.plural_label || m.module_name}
                      </p>
                      <p className="text-[10px] text-gray-400 font-mono truncate mt-0.5">{m.api_name}</p>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-red-400 mt-3">
                  {t.portfolioPage.selectionSaved}
                </p>
              </div>
            )}
          </div>
        )}

        {/* CRM loading skeleton */}
        {crmLoading && crmCompanies.length === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="bg-white border border-gray-100 rounded-2xl p-5 animate-pulse">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 bg-gray-100 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 bg-gray-100 rounded w-3/4" />
                    <div className="h-2.5 bg-gray-100 rounded w-1/2" />
                  </div>
                </div>
                <div className="h-2.5 bg-gray-100 rounded w-full mb-2" />
                <div className="h-2.5 bg-gray-100 rounded w-4/5" />
              </div>
            ))}
          </div>
        )}

        {crmCompanies.length > 0 && (() => {
          const filtered = filterCompanies(crmCompanies, search, industry, stageF, statusF);
          return (
            <section className={cn(CARD, 'overflow-hidden')}>
              <header className="px-5 sm:px-7 py-4 border-b border-gray-100 flex items-center gap-3">
                <h2 className="text-sm font-bold text-gray-900">{t.portfolioPage.portfolioCompanies}</h2>
                <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{filtered.length}</span>
              </header>
              {filtered.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-12">{t.portfolioPage.pfNoMatches}</p>
              ) : view === 'grid' ? (
                <div className="p-5 sm:p-7 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-gray-50/50">
                  {filtered.map(c => (
                    <CRMCompanyCard key={c.id} c={c} onDelete={setPendingDeleteId} logoUrl={logoMap[c.founderEmail?.toLowerCase() || ''] || logoMap[c.companyName?.toLowerCase() || '']} />
                  ))}
                </div>
              ) : (
                <PortfolioTable companies={filtered} onDelete={setPendingDeleteId} logoMap={logoMap} />
              )}
            </section>
          );
        })()}

        {isConnected && !crmLoading && crmCompanies.length === 0 && !crmError && (
          <div className="bg-white border border-dashed border-gray-200 rounded-2xl p-10 text-center mt-4">
            <Building2 size={28} className="text-gray-200 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-500 mb-1">{t.investorDashboard.noPortfolioCompanies}</p>
            <p className="text-xs text-gray-400 mb-4">{t.portfolioPage.noCompaniesDesc}</p>
            <Link to="/portfolio/new" className="inline-flex items-center gap-2 bg-black text-white text-sm font-medium px-4 py-2 rounded-full hover:bg-gray-800 transition-colors">
              <Plus size={14} /> {t.investorDashboard.addCompany}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
