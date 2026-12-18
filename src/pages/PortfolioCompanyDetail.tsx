import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Edit2, Trash2, Globe, Wallet, Handshake, Layers, TrendingUp, BarChart3, Users, CalendarDays,
  LayoutGrid, LineChart, Rocket, MessagesSquare, Activity, FileText, Flag, Inbox, Radar } from 'lucide-react';
import { getCRMPortfolioRecord, deleteCRMPortfolioRecord, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { fetchCompanyProfileByName, fetchCompanyProfileFromCrm, type CompanyData } from '../services/companyProfile';
import { amountsOf, fetchInvestments, type InvestmentRecord } from '../services/crmInvestments';
import { formatAmount, sumByCurrency } from '../lib/investmentCalc';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { CARD } from '../components/company/companyUi';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import OverviewTab from '../components/company/OverviewTab';
import ActivitiesTab from '../components/company/ActivitiesTab';
import DocumentsTab from '../components/company/DocumentsTab';
import InvestorMilestonesTab from '../components/milestones/InvestorMilestonesTab';
import FinanceReportsPanel from '../components/finance/FinanceReportsPanel';
import LatestFinanceCard from '../components/finance/LatestFinanceCard';
import InvestorFundraisingTab from '../components/fundraising/InvestorFundraisingTab';
import InvestorRelationsTab from '../components/relations/InvestorRelationsTab';
import CompanySocialRadar from '../components/radar/CompanySocialRadar';
import { loadToken } from '../services/oauth';
import { apiUrl } from '../config/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePortfolioOptions, optionLabel } from '../lib/usePortfolioOptions';
import { formatDate } from '../lib/portfolioFormat';
import { cn } from '../lib/cn';
import { CTA_DANGER, CTA_SECONDARY } from '../components/ui/cta';

type Tab = 'overview' | 'finance' | 'fundraising' | 'relations' | 'activities' | 'documents' | 'milestones' | 'social';

/** CRM-defined picklist values get a soft colour by value; anything else is neutral. */
const TONE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-200', exited: 'bg-sky-50 text-sky-700 ring-sky-200',
  'written-off': 'bg-rose-50 text-rose-600 ring-rose-200', 'follow-on': 'bg-teal-50 text-teal-700 ring-teal-200',
};

export default function PortfolioCompanyDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { t: all, language } = useLanguage();
  const t = all.companyDetail;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const options = usePortfolioOptions();
  useHeaderInPage();

  const [record, setRecord] = useState<CRMPortfolioRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // ?tab=relations (etc.) opens that tab — used by "Request update" on Portfolio Management.
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const want = searchParams.get('tab');
    return want && ['overview', 'finance', 'fundraising', 'relations', 'activities', 'documents', 'milestones', 'social'].includes(want) ? want as Tab : 'overview';
  });
  const [founderPhotoUrl, setFounderPhotoUrl] = useState('');
  const [investments, setInvestments] = useState<InvestmentRecord[]>([]);
  /** The founder's own profile record: undefined = still looking, null = they have none. */
  const [profile, setProfile] = useState<{ data: CompanyData; recordId: string; logo: string | null } | null | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    getCRMPortfolioRecord(id)
      .then(r => {
        setRecord(r);
        if (r?.founderEmail) {
          const token = loadToken();
          fetch(apiUrl('/api/profile?contactPhotos=1'), { headers: token ? { Authorization: `Zoho-oauthtoken ${token}` } : {} })
            .then(res => res.json())
            .then((json: { photos?: Record<string, string> }) => {
              const photo = json.photos?.[r.founderEmail.toLowerCase()];
              if (photo) setFounderPhotoUrl(photo);
            })
            .catch(() => undefined);
        }
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load record'))
      .finally(() => setLoading(false));
  }, [id]);

  const founderEmail = record?.founderEmail || '';
  useEffect(() => {
    if (!record) return;
    let cancelled = false;
    // Funding history comes from this company's Investments records.
    void fetchInvestments().then(all => { if (!cancelled) setInvestments(all.filter(i => i.companyId === record.id)); }).catch(() => undefined);
    // The founder's profile — and with it their finance reports and milestones — is found by the
    // founder email on this record, else by an exact, unambiguous company-name match.
    const byName = () => fetchCompanyProfileByName(record.companyName).catch(() => null);
    void (founderEmail ? fetchCompanyProfileFromCrm(founderEmail).catch(() => null) : Promise.resolve(null))
      .then(p => p ?? byName())
      .then(p => { if (!cancelled) setProfile(p); });
    return () => { cancelled = true; };
  }, [record, founderEmail]);

  // A company can be named differently on the investor record and on the founder's own profile; match on both.
  const companyNames = useMemo(() => [...new Set([record?.companyName, profile?.data?.name].map(n => (n ?? '').trim()).filter(Boolean))], [record?.companyName, profile]);

  const tabs: Array<{ key: Tab; label: string; icon: React.ElementType }> = useMemo(() => [
    { key: 'overview', label: t.tabOverview, icon: LayoutGrid }, { key: 'finance', label: t.tabFinance, icon: LineChart },
    { key: 'fundraising', label: t.tabFundraising, icon: Rocket }, { key: 'relations', label: t.tabRelations, icon: MessagesSquare },
    { key: 'activities', label: t.tabActivities, icon: Activity }, { key: 'documents', label: t.tabDocuments, icon: FileText },
    { key: 'milestones', label: t.tabMilestones, icon: Flag }, { key: 'social', label: t.tabSocial, icon: Radar },
  ], [t]);

  const handleDelete = async () => {
    if (!id) return;
    setDeleting(true);
    try { await deleteCRMPortfolioRecord(id); navigate('/portfolio'); }
    catch (err) { setDeleting(false); setShowDeleteModal(false); alert(err instanceof Error ? err.message : 'Delete failed'); }
  };

  if (loading) {
    return (
      <div className="w-full px-4 sm:px-6 lg:px-8 pt-4 pb-6 space-y-4">
        <div className="h-12 w-72 max-w-full bg-white/70 rounded-full animate-pulse" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 h-72 rounded-3xl bg-gray-200/70 animate-pulse" />
          <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-32 rounded-3xl bg-white ring-1 ring-gray-100 animate-pulse" />)}
          </div>
        </div>
        <div className="h-64 rounded-3xl bg-white ring-1 ring-gray-100 animate-pulse" />
      </div>
    );
  }
  if (error || !record) {
    return (
      <div className="w-full px-4 sm:px-6 lg:px-8 pt-4 pb-8">
        <Link to="/portfolio" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 mb-6"><ArrowLeft size={15} /> {all.nav.company}</Link>
        <div className={cn(CARD, 'p-10 text-center')}>
          <span className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center"><Inbox size={24} /></span>
          <p className="text-sm font-semibold text-gray-900">{error || 'Record not found'}</p>
        </div>
      </div>
    );
  }

  const statusTone = record.status ? TONE[record.status.toLowerCase()] : undefined;

  // ── Investment figures (this company's Investments records; else the one on the company record) ──
  const funded = sumByCurrency(investments.map(i => ({ ...i, f: amountsOf(i).funded })), i => i.f);
  const committed = sumByCurrency(investments, i => i.committedAmount);
  const latestPost = [...investments].filter(i => i.postMoney !== null).sort((a, b) => b.valuationDate.localeCompare(a.valuationDate))[0];
  // The company record's own amounts carry no currency — shown in $, as on the dashboard.
  const plain = (n: string) => (n && Number(n) ? `$${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(Number(n))}` : '');
  const money = (items: Array<{ currency: string; amount: number }>) => items.map(i => formatAmount(i.amount, i.currency, locale));
  const investedList = investments.length ? money(funded) : [plain(record.investmentAmount)].filter(Boolean);
  const roundCount = investments.length || (Number(record.investmentAmount) > 0 ? 1 : 0);
  const heroSub = investments.length
    ? t.heroRounds.replace('{n}', String(investments.length))
    : investedList.length ? t.heroFromRecord : t.heroNone;
  const teamSize = profile?.data?.teamSize || record.teamSize;
  const foundedYear = record.foundedYear || profile?.data?.foundedYear;

  const tiles: { label: string; value: string; icon: React.ElementType; sky?: boolean }[] = [
    { label: t.sumCommitted, value: money(committed).join(' · '), icon: Handshake },
    { label: t.sumRounds, value: roundCount ? String(roundCount) : '', icon: Layers },
    { label: t.sumPreMoney, value: plain(record.preMoneyValuation), icon: TrendingUp },
    { label: t.sumPostMoney, value: latestPost ? formatAmount(latestPost.postMoney, latestPost.currency, locale) : '', icon: BarChart3 },
    { label: t.ovTeamSize, value: teamSize ? String(teamSize) : '', icon: Users, sky: true },
    { label: t.ovFounded, value: foundedYear ? String(foundedYear) : '', icon: CalendarDays, sky: true },
  ];

  const subtitle = [
    record.industry && optionLabel(options.industry, record.industry),
    record.location,
    record.founderName,
    record.modifiedTime && `${t.colLastUpdated} ${formatDate(record.modifiedTime, locale)}`,
  ].filter(Boolean) as string[];

  return (
    <div className="relative w-full px-4 sm:px-6 lg:px-8 pt-4 pb-12">
      {showDeleteModal && (
        <DeleteConfirmModal title="Delete Company" message={`Are you sure you want to delete "${record.companyName || 'this company'}"? This action cannot be undone.`}
          onConfirm={handleDelete} onCancel={() => setShowDeleteModal(false)} deleting={deleting} />
      )}

      <div className="relative">
        {/* ── Heading row ─────────────────────────────────────────────────── */}
        <div className="relative z-20 flex flex-wrap items-center gap-3 mb-4 px-1">
          <Link to="/portfolio" aria-label={all.nav.company} title={all.nav.company}
            className="w-10 h-10 rounded-full bg-white ring-1 ring-gray-200 shadow-sm flex items-center justify-center text-gray-500 hover:text-gray-900 flex-shrink-0">
            <ArrowLeft size={16} />
          </Link>
          <CompanyLogo name={record.companyName || '?'} website={record.website} logoUrl={profile?.logo} size={12} className="flex-shrink-0 rounded-2xl shadow-sm" />
          <div className="min-w-0 basis-full order-last sm:order-none sm:basis-0 sm:flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-gray-900 break-words">{record.companyName}</h1>
              {record.status && (
                <span className={cn('text-[11px] font-semibold px-2.5 py-1 rounded-full ring-1 whitespace-nowrap', statusTone ?? 'bg-gray-50 text-gray-600 ring-gray-200')}>
                  {optionLabel(options.status, record.status)}
                </span>
              )}
              {record.stage && <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-100 whitespace-nowrap">{optionLabel(options.stage, record.stage)}</span>}
            </div>
            {subtitle.length > 0 && <p className="mt-0.5 text-xs text-gray-500 truncate">{subtitle.join(' · ')}</p>}
          </div>
          <div className="flex items-center gap-2 ml-auto sm:ml-0">
            <Link to={`/portfolio/${id}/edit`} className={CTA_SECONDARY}>
              <Edit2 size={13} /><span className="hidden sm:inline">{all.common.edit}</span>
            </Link>
            <button onClick={() => setShowDeleteModal(true)} className={CTA_DANGER}>
              <Trash2 size={13} /><span className="hidden sm:inline">{all.common.delete}</span>
            </button>
          </div>
          <div className="hidden md:flex items-center gap-2"><HeaderActions /></div>
        </div>

        {/* ── Headline: what the fund has in it + the company's key figures ── */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 mb-5">
          <section className="xl:col-span-5 relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1d2a] via-[#0e2e3b] to-[#0f4d4b] text-white p-6 shadow-[0_20px_40px_-24px_rgba(8,47,73,0.7)]">
            <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-teal-400/30 blur-3xl" aria-hidden />
            <div className="pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-sky-400/25 blur-3xl" aria-hidden />
            <div className="relative">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-teal-300/15 text-teal-200 flex items-center justify-center"><Wallet size={15} /></span>
                <p className="text-sm font-medium text-gray-300">{t.heroTitle}</p>
                {record.website && (
                  <a href={record.website.startsWith('http') ? record.website : `https://${record.website}`} target="_blank" rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 min-w-0 max-w-[50%] text-[11px] font-semibold text-teal-100 bg-teal-300/15 ring-1 ring-teal-200/20 rounded-full px-2.5 py-0.5 hover:bg-teal-300/25">
                    <Globe size={11} className="flex-shrink-0" /><span className="truncate">{record.website.replace(/^https?:\/\/(www\.)?/, '')}</span>
                  </a>
                )}
              </div>
              <p className="mt-4 text-4xl sm:text-[2.75rem] font-bold tracking-tight tabular-nums truncate">{investedList[0] || '—'}</p>
              {investedList.length > 1 && <p className="mt-1 text-sm font-semibold text-teal-100 tabular-nums">+ {investedList.slice(1).join(' · ')}</p>}
              <p className="mt-1 text-sm text-gray-400">{heroSub}</p>

              {(record.shortDescription || profile?.data?.tagline) && (
                <div className="mt-5 rounded-2xl bg-white/[0.06] ring-1 ring-white/10 px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t.ovAbout}</p>
                  <p className="mt-1 text-xs text-gray-200 leading-relaxed line-clamp-3">{record.shortDescription || profile?.data?.tagline}</p>
                </div>
              )}

              <div className="mt-6 grid grid-cols-3 gap-3 pt-5 border-t border-white/10">
                {[
                  [t.sumOwnership, record.ownershipPct ? `${record.ownershipPct}%` : '—'],
                  [t.sumInvestmentDate, record.investmentDate ? formatDate(record.investmentDate, locale) : '—'],
                  [t.ovStage, record.stage ? optionLabel(options.stage, record.stage) : '—'],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <p className="text-base font-bold tabular-nums truncate">{value}</p>
                    <p className="text-[11px] text-gray-400 truncate">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {tiles.map(tile => (
              <div key={tile.label} className={cn('rounded-3xl ring-1 p-5 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)] min-w-0',
                tile.sky ? 'bg-gradient-to-br from-sky-100/80 to-white ring-sky-100' : 'bg-gradient-to-br from-teal-100/80 to-white ring-teal-100')}>
                <span className={cn('w-9 h-9 rounded-xl bg-white flex items-center justify-center', tile.sky ? 'text-sky-600' : 'text-teal-600')}><tile.icon size={15} /></span>
                <p className={cn('mt-4 text-2xl font-bold tabular-nums tracking-tight truncate', tile.value ? 'text-gray-900' : 'text-gray-900/30')} title={tile.value}>
                  {tile.value || '—'}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-gray-800 truncate">{tile.label}</p>
                <p className="text-[11px] text-gray-600/70 truncate">{tile.value ? (tile.sky ? t.tileCompany : t.tileInvestment) : t.notRecorded}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tabs ────────────────────────────────────────────────────────── */}
        <div className="mb-5 overflow-x-auto -mx-1 px-1">
          <div className="inline-flex items-center gap-1 p-1 bg-white rounded-full ring-1 ring-gray-100 shadow-[0_10px_30px_-24px_rgba(16,24,40,0.3)]" role="tablist">
            {tabs.map(tab => (
              <button key={tab.key} role="tab" aria-selected={activeTab === tab.key} onClick={() => setActiveTab(tab.key)}
                className={cn('inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all',
                  activeTab === tab.key ? 'bg-gray-900 text-white shadow-sm' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50')}>
                <tab.icon size={14} className={activeTab === tab.key ? 'text-teal-300' : 'text-gray-400'} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>

      {activeTab === 'overview' && profile?.recordId && (
        <LatestFinanceCard founderCompanyId={profile.recordId} t={all.finance} locale={locale} onOpen={() => setActiveTab('finance')} />
      )}
      {activeTab === 'overview' && (
        <OverviewTab record={record} founderData={profile?.data ?? null} investments={investments} options={options}
          founderPhotoUrl={founderPhotoUrl} locale={locale} t={t} />
      )}
      {activeTab === 'finance' && (
        <FinanceReportsPanel founderCompanyId={profile === undefined ? undefined : profile?.recordId ?? null}
          user={{ name: currentUser?.name ?? '', email: currentUser?.email ?? '' }} t={all.finance} locale={locale} />
      )}
      {activeTab === 'fundraising' && (
        <InvestorFundraisingTab founderCompanyId={profile === undefined ? undefined : profile?.recordId ?? null} portfolioId={record.id}
          user={{ name: currentUser?.name ?? '', email: currentUser?.email ?? '' }} t={all.fundraising} locale={locale} />
      )}
      {activeTab === 'relations' && (
        <InvestorRelationsTab founderCompanyId={profile === undefined ? undefined : profile?.recordId ?? null} companyName={record.companyName}
          user={{ name: currentUser?.name ?? '', email: currentUser?.email ?? '' }} t={all.relations} locale={locale} />
      )}
      {activeTab === 'activities' && (
        <ActivitiesTab companyId={record.id} companyNames={companyNames} postCompanyName={(profile?.data?.name || record.companyName || '').trim()}
          authorName={currentUser?.name ?? ''} locale={locale} t={t} />
      )}
      {activeTab === 'documents' && (
        <DocumentsTab companyNames={companyNames} mode="investor" authorName={currentUser?.name ?? ''} tagName={(profile?.data?.name || record.companyName || '').trim()}
          founderCompanyId={profile === undefined ? null : profile?.recordId ?? null} locale={locale} t={t} />
      )}
      {activeTab === 'milestones' && (
        <InvestorMilestonesTab founderCompanyId={profile === undefined ? undefined : profile?.recordId ?? null} companyName={record.companyName}
          user={{ name: currentUser?.name ?? '', email: currentUser?.email ?? '' }} t={all.milestonesHub} relT={all.relations} locale={locale} />
      )}
      {activeTab === 'social' && (
        <CompanySocialRadar key={record.id} companyId={record.id} companyName={record.companyName} userName={currentUser?.name ?? ''} t={all.radar} locale={locale} />
      )}
      </div>
    </div>
  );
}
