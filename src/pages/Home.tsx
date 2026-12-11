import { useState, useEffect } from 'react';
import { AlertCircle, Building2, Columns3, LayoutDashboard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { generateInvestorInsights, type AIInsight } from '../services/aiEngine';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { fetchCRMPortfolio, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { fetchAllCompanyProfiles } from '../services/companyProfile';
import { fetchCRMApplications, type CRMApplication } from '../services/crmApplications';
import { fetchCRMFounders, fetchAllPortalUserStatuses } from '../services/crmFounders';
import { loadToken } from '../services/oauth';
import { fetchZohoOrgName } from '../services/zohoApi';
import { cn } from '../lib/cn';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import FounderHome from './FounderHome';
import ReviewerDashboard from './ReviewerDashboard';
import DealFlowBoard from '../components/dashboard/DealFlowBoard';
import InvestorOverview from '../components/dashboard/InvestorOverview';
import { fetchInvestments, type InvestmentRecord } from '../services/crmInvestments';
import { fetchAllFinanceReports } from '../services/crmFinanceReports';
import type { FinanceReport } from '../lib/financeReports';

export default function Home() {
  const { currentUser, isFounder, isReviewer } = useAuth();
  const { t, language } = useLanguage();
  const { setPageTitle } = usePageTitle();
  const isConnected = !!loadToken();
  // The investor's heading row below carries the title and the top bar's controls.
  useHeaderInPage(!isFounder && !isReviewer);

  useEffect(() => {
    if (isFounder || isReviewer) return;
    setPageTitle(t.nav.dashboard);
    return () => setPageTitle(null);
  }, [t, isFounder, isReviewer]);

  const [portfolio, setPortfolio] = useState<CRMPortfolioRecord[]>([]);
  const [applications, setApplications] = useState<CRMApplication[]>([]);
  const [foundersCount, setFoundersCount] = useState(0);
  const [applicantsCount, setApplicantsCount] = useState(0);
  const [loadingPortfolio, setLoadingPortfolio] = useState(true);
  const [loadingApps, setLoadingApps] = useState(true);
  const [loadingFounders, setLoadingFounders] = useState(true);
  const [loadingApplicants, setLoadingApplicants] = useState(true);
  const [aiInsights, setAiInsights] = useState<AIInsight[]>([]);
  const [logoMap, setLogoMap] = useState<Record<string, string>>({});
  const [investments, setInvestments] = useState<InvestmentRecord[]>([]);
  const [loadingInvestments, setLoadingInvestments] = useState(true);
  const [investmentsFailed, setInvestmentsFailed] = useState(false);
  const [financeReports, setFinanceReports] = useState<FinanceReport[]>([]);

  const [orgName, setOrgName] = useState<string | null>(null);
  // Investor dashboard view: the deal-flow board (default) or the portfolio overview. Remembered per browser.
  const [view, setView] = useState<'board' | 'overview'>(() => {
    try { return localStorage.getItem('lp_home_view') === 'overview' ? 'overview' : 'board'; } catch { return 'board'; }
  });
  const pickView = (v: 'board' | 'overview') => { setView(v); try { localStorage.setItem('lp_home_view', v); } catch { /* per-browser only */ } };
  useEffect(() => {
    if (isFounder || !isConnected) {
      setLoadingPortfolio(false);
      setLoadingApps(false);
      setLoadingFounders(false);
      setLoadingApplicants(false);
      setLoadingInvestments(false);
      return;
    }
    // Company-wise performance: the investor's own Investments records.
    fetchInvestments()
      .then(list => { setInvestments(list); setInvestmentsFailed(false); })
      .catch(() => setInvestmentsFailed(true))
      .finally(() => setLoadingInvestments(false));
    // Founders' finance updates — each company's growth. A failure just leaves the trends empty.
    fetchAllFinanceReports().then(setFinanceReports).catch(() => {});
    fetchCRMPortfolio()
      .then(list => {
        setPortfolio(list);
        setFoundersCount(list.filter(c => c.founderName).length);
      })
      .catch(() => {})
      .finally(() => { setLoadingPortfolio(false); setLoadingFounders(false); });
    fetchCRMApplications()
      .then(setApplications)
      .catch(() => {})
      .finally(() => setLoadingApps(false));
    Promise.all([fetchCRMFounders(), fetchAllPortalUserStatuses()])
      .then(([contacts, statusMap]) => {
        const portalEmails = new Set(statusMap.keys());
        setApplicantsCount(contacts.filter(c => c.email && portalEmails.has(c.email.toLowerCase())).length);
      })
      .catch(() => {})
      .finally(() => setLoadingApplicants(false));
    fetchZohoOrgName().then(setOrgName).catch(() => {});
    fetchAllCompanyProfiles().then(profiles => {
      const map: Record<string, string> = {};
      for (const p of profiles) {
        if (p.logo) {
          map[p.email.toLowerCase()] = p.logo;
          if (p.data.name) map[p.data.name.toLowerCase()] = p.logo;
        }
      }
      setLogoMap(map);
    }).catch(() => {});
  }, [isFounder, isConnected]);

  useEffect(() => {
    if (isFounder || loadingPortfolio || loadingApps) return;
    const insights = generateInvestorInsights(portfolio, [], applications);
    setAiInsights(insights);
  }, [isFounder, loadingPortfolio, loadingApps, portfolio, applications]);

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return t.dashboard.goodMorning;
    if (h < 17) return t.dashboard.goodAfternoon;
    return t.dashboard.goodEvening;
  })();

  // Founders get their own dedicated dashboard
  if (isFounder) return <FounderHome />;
  // Reviewers (Level 1/2/3) get their own review-stats dashboard, never the
  // CEO's portfolio/financial data.
  if (isReviewer) return <ReviewerDashboard />;

  const logoFor = (name: string) => logoMap[name.toLowerCase()];
  const websiteFor = (id: string) => portfolio.find(c => c.id === id)?.website;
  const today = new Date().toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="relative px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {/* Soft colour wash behind the top of the dashboard */}
      <div aria-hidden className="pointer-events-none absolute right-0 left-[calc(-1*var(--sidebar-w,0px))] top-0 h-96 bg-[radial-gradient(60%_80%_at_15%_0%,rgba(196,184,250,0.35),transparent_70%),radial-gradient(50%_70%_at_85%_10%,rgba(249,198,176,0.35),transparent_70%)]" />
      {/* Heading row: greeting, organisation, view switch and the top bar's controls */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-4 px-1">
        <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-white shadow flex-shrink-0 relative bg-indigo-100">
          <span className="absolute inset-0 flex items-center justify-center text-indigo-700 font-bold text-sm">
            {currentUser.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
          </span>
          {currentUser.avatar && (
            <img src={currentUser.avatar} alt={currentUser.name} className="relative w-full h-full object-cover"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          )}
        </div>
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-gray-900 truncate">{greeting}, {currentUser.name.split(' ')[0]}</h1>
          <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5 min-w-0">
            {orgName && <><Building2 size={12} className="flex-shrink-0 text-gray-400" /><span className="font-medium text-gray-600 truncate">{orgName}</span><span aria-hidden>·</span></>}
            <span className="truncate">{t.investorDashboard.portfolioAtGlance}</span>
            <span aria-hidden className="hidden sm:inline">·</span>
            <span className="hidden sm:inline whitespace-nowrap">{today}</span>
          </p>
        </div>
        {isConnected && (
          <div className="inline-flex items-center rounded-full bg-white ring-1 ring-gray-200 p-1 shadow-sm" role="group" aria-label={t.dealBoard.viewSwitch}>
            {([['board', t.dealBoard.viewBoard, Columns3], ['overview', t.dealBoard.viewOverview, LayoutDashboard]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" onClick={() => pickView(id)} aria-pressed={view === id}
                className={cn('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  view === id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900')}>
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
        )}
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      {!isConnected && (
        <div className="flex items-center gap-3 bg-amber-50 ring-1 ring-amber-100 rounded-2xl px-5 py-4 mb-4">
          <AlertCircle size={16} className="text-amber-500 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-800">{t.investorDashboard.connectCRM}</p>
            <p className="text-xs text-amber-600 mt-0.5">{t.investorDashboard.connectCRMDesc}</p>
          </div>
          <Link to="/login" className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-full transition-colors">
            {t.investorDashboard.connect}
          </Link>
        </div>
      )}

      <div className="relative">
      {isConnected && view === 'board' ? (
        <DealFlowBoard logoFor={logoFor} websiteFor={websiteFor} />
      ) : (
        <InvestorOverview
          portfolio={portfolio} applications={applications} investments={investments} insights={aiInsights} financeReports={financeReports}
          foundersCount={foundersCount} applicantsCount={applicantsCount}
          loadingPortfolio={loadingPortfolio} loadingApps={loadingApps} loadingFounders={loadingFounders}
          loadingApplicants={loadingApplicants} loadingInvestments={loadingInvestments} investmentsFailed={investmentsFailed}
          connected={isConnected} logoFor={logoFor} websiteFor={websiteFor} />
      )}
      </div>
    </div>
  );
}
