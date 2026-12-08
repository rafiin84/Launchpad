import { useState, useEffect } from 'react';
import {
  DollarSign, Building2, Inbox, Users,
  ArrowUpRight, TrendingUp, AlertCircle, Plus, BarChart2,
  Percent, Layers, PieChart, Target, Award,
  Sparkles, Lightbulb, AlertTriangle, CheckCircle, Zap, ArrowRight, Columns3, LayoutDashboard,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { generateInvestorInsights, type AIInsight } from '../services/aiEngine';
import { AIBadge } from '../components/ui/AIBadge';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import { fetchCRMPortfolio, type CRMPortfolioRecord } from '../services/crmPortfolio';
import { fetchAllCompanyProfiles } from '../services/companyProfile';
import { fetchCRMApplications, type CRMApplication } from '../services/crmApplications';
import { fetchCRMFounders, fetchAllPortalUserStatuses } from '../services/crmFounders';
import { loadToken } from '../services/oauth';
import { fetchZohoOrgName } from '../services/zohoApi';
import { cn } from '../lib/cn';
import FounderHome from './FounderHome';
import ReviewerDashboard from './ReviewerDashboard';
import DealFlowBoard from '../components/dashboard/DealFlowBoard';
import CompanyPerformanceCard from '../components/dashboard/CompanyPerformanceCard';
import { fetchInvestments, type InvestmentRecord } from '../services/crmInvestments';
import {
  PieChart as RePieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';

// ─── Chart constants ───────────────────────────────────────────────────────────

const PIPELINE_STAGES_CONFIG: { id: string; label: string; color: string }[] = [
  { id: 'New',                  label: 'New',               color: '#d1d5db' },
  { id: 'Under Review',         label: 'Under Review',      color: '#93c5fd' },
  { id: 'Meeting Scheduled',    label: 'Meeting Scheduled', color: '#c4b5fd' },
  { id: 'Due Diligence',        label: 'Due Diligence',     color: '#fcd34d' },
  { id: 'IC Review',            label: 'IC Review',         color: '#6ee7b7' },
  { id: 'Rejected',             label: 'Rejected',          color: '#fca5a5' },
];

// ─── Portfolio Growth Chart ────────────────────────────────────────────────────

function PortfolioGrowthChart({ labels }: { labels: { title: string; desc: string } }) {
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-2 min-h-[200px]">
      <TrendingUp size={28} className="text-gray-200" />
      <p className="text-sm font-medium text-gray-500">{labels.title}</p>
      <p className="text-xs text-gray-400">{labels.desc}</p>
    </div>
  );
}

// ─── MOIC Placeholder ─────────────────────────────────────────────────────────

function MoicChart({ labels }: { labels: { title: string; desc: string } }) {
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-2 min-h-[200px]">
      <BarChart2 size={28} className="text-gray-200" />
      <p className="text-sm font-medium text-gray-500">{labels.title}</p>
      <p className="text-xs text-gray-400">{labels.desc}</p>
    </div>
  );
}

// ─── Custom Tooltip ──────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-gray-900 text-white text-xs px-3 py-2 rounded-lg shadow-xl">
      {label && <p className="font-medium mb-0.5">{label}</p>}
      {payload.map((p: any, i: number) => (
        <p key={i} className="text-gray-300">{p.name}: <span className="text-white font-semibold">{p.value}</span></p>
      ))}
    </div>
  );
}

// ─── Pipeline Funnel Chart (Donut — Recharts) ───────────────────────────────

function PipelineFunnelChart({ apps, labels }: { apps: CRMApplication[]; labels: { title: string; sub: string; total: string } }) {
  const chartData = PIPELINE_STAGES_CONFIG.map(s => ({
    name: s.label,
    value: apps.filter(a => a.pipelineStage === s.id).length,
    color: s.color,
  })).filter(d => d.value > 0);

  const total = chartData.reduce((sum, d) => sum + d.value, 0) || 0;

  // If all zero, show a placeholder ring
  const displayData = chartData.length > 0 ? chartData : [{ name: 'No data', value: 1, color: '#e5e7eb' }];

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-gray-900">{labels.title}</h3>
        <p className="text-xs text-gray-400 mt-0.5">{labels.sub}</p>
      </div>

      <div className="flex items-center gap-5">
        {/* Donut chart */}
        <div className="relative flex-shrink-0" style={{ width: 160, height: 160 }}>
          <ResponsiveContainer width="100%" height="100%">
            <RePieChart>
              <Pie
                data={displayData}
                cx="50%"
                cy="50%"
                innerRadius={64}
                outerRadius={72}
                paddingAngle={4}
                cornerRadius={3}
                dataKey="value"
                strokeWidth={0}
                isAnimationActive={false}
              >
                {displayData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </RePieChart>
          </ResponsiveContainer>
          {/* Centre label */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-2xl font-bold text-gray-900">{total}</span>
            <span className="text-[10px] text-gray-400 -mt-0.5">{labels.total}</span>
          </div>
        </div>

        {/* Legend */}
        <div className="flex-1 space-y-2.5">
          {PIPELINE_STAGES_CONFIG.map(s => {
            const count = apps.filter(a => a.pipelineStage === s.id).length;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={s.id} className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                  <span className="text-xs text-gray-600">{s.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-gray-400">{pct}%</span>
                  <span className="text-xs font-bold text-gray-900 w-5 text-right">{count}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Funding Ask by Industry (Bar Chart — Recharts) ─────────────────────────

function IndustryBreakdownChart({ apps, labels }: { apps: CRMApplication[]; labels: { title: string; sub: string; total: string; noData: string } }) {
  const byIndustry: Record<string, number> = {};
  apps.forEach(a => {
    const ind = a.industry || 'Unknown';
    byIndustry[ind] = (byIndustry[ind] ?? 0) + (parseFloat(a.fundingAsk) || 0);
  });
  const sorted = Object.entries(byIndustry).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const totalFunding = sorted.reduce((sum, [, v]) => sum + v, 0);
  const colors = ['#a5b4fc', '#6ee7b7', '#fcd34d', '#c4b5fd', '#7dd3fc', '#fca5a5'];
  const fmt = (n: number) => n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(0)}K` : `$${n}`;

  const chartData = sorted.map(([name, amount], i) => ({
    name: name.length > 12 ? name.slice(0, 12) + '…' : name,
    fullName: name,
    amount,
    fill: colors[i],
  }));

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{labels.title}</h3>
          <p className="text-xs text-gray-400 mt-0.5">{labels.sub}</p>
        </div>
        {totalFunding > 0 && (
          <div className="text-right">
            <p className="text-lg font-bold text-gray-900">{fmt(totalFunding)}</p>
            <p className="text-[10px] text-gray-400">{labels.total}</p>
          </div>
        )}
      </div>
      {chartData.length === 0 ? (
        <p className="text-xs text-gray-400 py-8 text-center">{labels.noData}</p>
      ) : (
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }} barCategoryGap="30%">
              <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                axisLine={false}
                tickLine={false}
                width={90}
                tick={{ fontSize: 11, fill: '#6b7280' }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  return (
                    <div className="bg-gray-900 text-white text-xs px-3 py-2 rounded-lg shadow-xl">
                      <p className="font-medium">{d.fullName}</p>
                      <p className="text-gray-300 mt-0.5">{fmt(d.amount)}</p>
                    </div>
                  );
                }}
                cursor={{ fill: 'rgba(99,102,241,0.04)' }}
              />
              <Bar
                dataKey="amount"
                barSize={6}
                radius={[0, 4, 4, 0]}
                isAnimationActive={false}
                label={{ position: 'right', formatter: (v: unknown) => fmt(Number(v) || 0), fontSize: 10, fontWeight: 600, fill: '#6b7280' }}
              >
                {chartData.map((entry, i) => (
                  <Cell key={i} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function formatCurrency(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n}`;
}

const STAGE_STYLES: Record<string, string> = {
  'Pre-Seed': 'bg-gray-100 text-gray-600',
  'Seed':     'bg-violet-50 text-violet-700',
  'Series A': 'bg-blue-50 text-blue-700',
  'Series B': 'bg-indigo-50 text-indigo-700',
  'Series C': 'bg-sky-50 text-sky-700',
  'Growth':   'bg-emerald-50 text-emerald-700',
};

export default function Home() {
  const { currentUser, isFounder, isReviewer } = useAuth();
  const { t } = useLanguage();
  const { setPageTitle } = usePageTitle();
  const isConnected = !!loadToken();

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

  const recentPortfolio = portfolio.slice(0, 4);

  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-2 pb-6 sm:pt-3 sm:pb-8">
      {/* Welcome */}
      <div className="flex items-center gap-5 mb-6">
        <div className="w-12 h-12 rounded-full overflow-hidden ring-2 ring-white shadow flex-shrink-0 relative bg-indigo-100">
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-indigo-700 font-bold text-sm">
              {currentUser.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
            </span>
          </div>
          {currentUser.avatar && (
            <img
              src={currentUser.avatar}
              alt={currentUser.name}
              className="relative w-full h-full object-cover"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
            />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">
            {greeting}, {currentUser.name.split(' ')[0]}
          </h1>
          {orgName && (
            <div className="flex items-center gap-2 mt-1">
              <div className="w-5 h-5 rounded bg-gray-100 flex items-center justify-center flex-shrink-0">
                <Building2 size={12} className="text-gray-500" />
              </div>
              <span className="text-sm font-medium text-gray-600 truncate">{orgName}</span>
            </div>
          )}
          <p className="text-sm text-gray-500 mt-1 truncate">
            {t.investorDashboard.portfolioAtGlance} ·{' '}
            <span className="hidden sm:inline">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
            <span className="sm:hidden">{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
          </p>
        </div>
        {isConnected && (
          <div className="hidden sm:inline-flex items-center rounded-full bg-white ring-1 ring-gray-200 p-1 shadow-sm flex-shrink-0" role="group" aria-label={t.dealBoard.viewSwitch}>
            {([['board', t.dealBoard.viewBoard, Columns3], ['overview', t.dealBoard.viewOverview, LayoutDashboard]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" onClick={() => pickView(id)} aria-pressed={view === id}
                className={cn('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  view === id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900')}>
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {isConnected && (
        <div className="sm:hidden mb-4 grid grid-cols-2 rounded-full bg-white ring-1 ring-gray-200 p-1" role="group" aria-label={t.dealBoard.viewSwitch}>
          {([['board', t.dealBoard.viewBoard], ['overview', t.dealBoard.viewOverview]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => pickView(id)} aria-pressed={view === id}
              className={cn('rounded-full py-1.5 text-xs font-semibold', view === id ? 'bg-gray-900 text-white' : 'text-gray-500')}>{label}</button>
          ))}
        </div>
      )}

      {isConnected && view === 'board' && (
        <DealFlowBoard
          logoFor={name => logoMap[name.toLowerCase()]}
          websiteFor={id => portfolio.find(c => c.id === id)?.website} />
      )}

      {/* Not-connected banner */}
      {!isConnected && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl px-5 py-4 mb-6">
          <AlertCircle size={16} className="text-amber-500 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-800">{t.investorDashboard.connectCRM}</p>
            <p className="text-xs text-amber-600 mt-0.5">{t.investorDashboard.connectCRMDesc}</p>
          </div>
          <Link to="/login" className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors">
            {t.investorDashboard.connect}
          </Link>
        </div>
      )}

      {(view === 'overview' || !isConnected) && (<>
      {/* Combined KPI chips row — top-4 summary cards merged with portfolio KPIs */}
      {(() => {
        const totalDeployed = portfolio.reduce((s, c) => s + (parseFloat(c.investmentAmount) || 0), 0);
        const totalPreMoney = portfolio.reduce((s, c) => s + (parseFloat(c.preMoneyValuation) || 0), 0);
        const avgOwnership = portfolio.length ? portfolio.reduce((s, c) => s + (parseFloat(c.ownershipPct) || 0), 0) / portfolio.length : 0;
        const activeCount = portfolio.filter(c => c.status === 'active').length;
        const seedCount = portfolio.filter(c => c.stage === 'seed').length;
        const seriesACount = portfolio.filter(c => c.stage === 'series-a').length;
        const fmt = (n: number) => n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(0)}K` : `$${n}`;

        // Chips that are also navigation links
        const linkedChips = [
          { label: t.investorDashboard.totalInvested, value: fmt(totalDeployed),                path: '/portfolio',    icon: <DollarSign size={16} />, accent: true,  loading: loadingPortfolio,   sub: t.investorDashboard.acrossPortfolio },
          { label: t.investorDashboard.company,       value: String(portfolio.length),           path: '/portfolio',    icon: <PieChart size={16} />,   accent: false, loading: loadingPortfolio,   sub: `${activeCount} ${t.investorDashboard.active}` },
          { label: t.investorDashboard.applications,  value: String(applications.length),        path: '/applications', icon: <Inbox size={16} />,      accent: false, loading: loadingApps,        sub: t.investorDashboard.submitted },
          { label: t.investorDashboard.founders,      value: String(foundersCount),              path: '/founders',     icon: <Building2 size={16} />,  accent: false, loading: loadingFounders,    sub: t.investorDashboard.inPortfolio },
          { label: t.investorDashboard.applicants,    value: String(applicantsCount),            path: '/applicants',   icon: <Users size={16} />,      accent: false, loading: loadingApplicants,  sub: t.investorDashboard.portalUsers },
        ];

        // Static portfolio metric chips (no link)
        const staticChips: { label: string; value: string; sub: string; icon: React.ReactElement; color?: string }[] = [
          { label: t.investorDashboard.totalDeployed,   value: totalDeployed > 0 ? fmt(totalDeployed) : '—',                                           sub: t.investorDashboard.capitalInvested,   icon: <DollarSign size={16} /> },
          { label: t.investorDashboard.avgOwnership,    value: avgOwnership > 0 ? `${avgOwnership.toFixed(1)}%` : '—',                                 sub: t.investorDashboard.perCompany,        icon: <Percent size={16} /> },
          { label: t.investorDashboard.avgInvestment,   value: portfolio.length > 0 && totalDeployed > 0 ? fmt(totalDeployed / portfolio.length) : '—', sub: t.investorDashboard.perCompany,        icon: <DollarSign size={16} /> },
          { label: t.investorDashboard.entryValuations, value: totalPreMoney > 0 ? fmt(totalPreMoney) : '—',                                           sub: t.investorDashboard.combinedPreMoney, icon: <TrendingUp size={16} />, color: 'text-emerald-600' },
          { label: t.investorDashboard.stageMix,        value: `${seedCount}S / ${seriesACount}A`,                                                     sub: t.investorDashboard.seedSeriesA,    icon: <Layers size={16} /> },
          { label: t.investorDashboard.portfolioValue,  value: totalDeployed > 0 ? fmt(totalDeployed) : '—',                                           sub: t.investorDashboard.atCostBasis,      icon: <BarChart2 size={16} />, color: 'text-indigo-600' },
          { label: t.investorDashboard.active,          value: String(activeCount),                                                                    sub: t.investorDashboard.activeInvestments,  icon: <Award size={16} />,    color: 'text-amber-600' },
          { label: t.investorDashboard.estIRR,          value: '—',                                                                                    sub: t.investorDashboard.addMoreData,      icon: <Target size={16} />,   color: 'text-emerald-600' },
          { label: t.investorDashboard.moic,            value: '—',                                                                                    sub: t.investorDashboard.markToMarket,     icon: <PieChart size={16} /> },
        ];

        return (
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1 mb-8 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            {/* Linked navigation chips */}
            {linkedChips.map(chip => (
              <Link
                key={chip.label}
                to={chip.path}
                className={`flex-shrink-0 w-44 rounded-2xl p-5 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer ${chip.accent ? 'bg-black' : 'bg-white border border-gray-100 hover:border-gray-200'}`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${chip.accent ? 'bg-white/15' : 'bg-gray-50'}`}>
                  <span className={chip.accent ? 'text-white' : 'text-gray-500'}>{chip.icon}</span>
                </div>
                {chip.loading ? (
                  <div className="h-7 bg-gray-200/40 rounded w-16 mb-1 animate-pulse" />
                ) : (
                  <p className={`text-2xl font-bold mb-0.5 ${chip.accent ? 'text-white' : 'text-gray-900'}`}>{chip.value}</p>
                )}
                <p className={`text-xs font-semibold ${chip.accent ? 'text-gray-200' : 'text-gray-700'}`}>{chip.label}</p>
                <p className={`text-xs mt-0.5 ${chip.accent ? 'text-gray-400' : 'text-gray-400'}`}>{chip.sub}</p>
              </Link>
            ))}
            {/* Divider */}
            <div className="flex-shrink-0 w-px bg-gray-200 self-stretch my-2" />
            {/* Static portfolio metric chips */}
            {staticChips.map(chip => (
              <div key={chip.label} className="flex-shrink-0 w-44 rounded-2xl p-5 bg-white border border-gray-100">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-gray-50">
                  <span className="text-gray-500">{chip.icon}</span>
                </div>
                <p className={`text-2xl font-bold mb-0.5 ${chip.color ?? 'text-gray-900'}`}>{chip.value}</p>
                <p className="text-xs font-semibold text-gray-700">{chip.label}</p>
                <p className="text-xs mt-0.5 text-gray-400">{chip.sub}</p>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Company-wise investment performance */}
      {isConnected && (
        <CompanyPerformanceCard
          investments={investments}
          companies={portfolio}
          loading={loadingPortfolio || loadingInvestments}
          failed={investmentsFailed}
          logoFor={name => logoMap[name.toLowerCase()]}
          websiteFor={id => portfolio.find(c => c.id === id)?.website} />
      )}

      {/* Analytics section */}
      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.investorDashboard.performanceAnalytics}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <PortfolioGrowthChart labels={{ title: t.investorDashboard.portfolioValueOverTime, desc: t.investorDashboard.portfolioValueOverTimeDesc }} />
          <MoicChart labels={{ title: t.investorDashboard.moicChart, desc: t.investorDashboard.moicChartDesc }} />
        </div>

        {/* Recent Portfolio Companies — between chart rows */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-900">{t.investorDashboard.recentPortfolioCompanies}</h2>
            <Link to="/portfolio" className="text-xs text-indigo-600 hover:text-indigo-700 font-medium flex items-center gap-1">
              View all <ArrowUpRight size={12} />
            </Link>
          </div>

          {loadingPortfolio ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2].map(i => (
                <div key={i} className="bg-white border border-gray-100 rounded-2xl p-5 animate-pulse">
                  <div className="h-4 bg-gray-100 rounded w-3/4 mb-2" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : recentPortfolio.length === 0 ? (
            <div className="bg-white border border-dashed border-gray-100 rounded-2xl p-8 text-center">
              <Building2 size={24} className="text-gray-200 mx-auto mb-2" />
              <p className="text-xs text-gray-400 mb-3">{t.investorDashboard.noPortfolioCompanies}</p>
              <Link to="/portfolio/new" className="inline-flex items-center gap-1.5 text-xs font-medium bg-black text-white px-3 py-1.5 rounded-lg">
                <Plus size={12} /> {t.investorDashboard.addCompany}
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {recentPortfolio.map(company => (
                <Link key={company.id} to={`/portfolio/${company.id}`} className="bg-white border border-gray-100 rounded-2xl p-5 hover:border-gray-200 hover:shadow-sm transition-all group">
                  <div className="flex items-start gap-3 mb-3">
                    <CompanyLogo name={company.companyName || '?'} website={company.website} logoUrl={logoMap[company.founderEmail?.toLowerCase() || ''] || logoMap[company.companyName?.toLowerCase() || '']} size={10} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 group-hover:text-indigo-700 transition-colors truncate">
                        {company.companyName || '—'}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5 truncate">{company.industry || '—'}</p>
                      {company.stage && (
                        <span className={cn('inline-block mt-1.5 text-xs px-2 py-0.5 rounded-full font-medium', STAGE_STYLES[company.stage] ?? 'bg-gray-100 text-gray-600')}>
                          {company.stage}
                        </span>
                      )}
                    </div>
                    {company.investmentAmount && parseFloat(company.investmentAmount) > 0 && (
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-bold text-gray-900">{formatCurrency(parseFloat(company.investmentAmount))}</p>
                        <p className="text-xs text-gray-400">{t.investorDashboard.invested}</p>
                      </div>
                    )}
                  </div>
                  {company.shortDescription && (
                    <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">{company.shortDescription}</p>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PipelineFunnelChart apps={applications} labels={{ title: t.investorDashboard.pipelineFunnel, sub: t.investorDashboard.applicationsPerStage, total: t.investorDashboard.total }} />
          <IndustryBreakdownChart apps={applications} labels={{ title: t.investorDashboard.fundingAskByIndustry, sub: t.investorDashboard.totalRequestedPerSector, total: t.investorDashboard.total, noData: t.investorDashboard.noDataYet }} />
        </div>
      </div>

      {/* AI Insights */}
      {aiInsights.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles size={16} className="text-indigo-500" />
            <h2 className="text-sm font-semibold text-gray-900">{t.investorDashboard.aiInsights}</h2>
            <AIBadge />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {aiInsights.map(insight => {
              const iconMap: Record<string, React.ReactNode> = {
                AlertTriangle: <AlertTriangle size={14} className="text-red-500" />,
                TrendingUp: <TrendingUp size={14} className="text-emerald-500" />,
                Inbox: <Inbox size={14} className="text-blue-500" />,
                ListChecks: <CheckCircle size={14} className="text-amber-500" />,
                PieChart: <PieChart size={14} className="text-indigo-500" />,
                Star: <Zap size={14} className="text-violet-500" />,
                Trophy: <Award size={14} className="text-amber-500" />,
                DollarSign: <DollarSign size={14} className="text-emerald-500" />,
                FileWarning: <AlertTriangle size={14} className="text-amber-500" />,
                ListTodo: <CheckCircle size={14} className="text-blue-500" />,
              };
              const priorityBorder = {
                high: 'border-l-red-400',
                medium: 'border-l-amber-400',
                low: 'border-l-blue-400',
              };
              return (
                <div
                  key={insight.id}
                  className={cn(
                    'bg-white border border-gray-100 rounded-xl p-4 border-l-[3px] hover:shadow-sm transition-all',
                    priorityBorder[insight.priority]
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex-shrink-0">
                      {iconMap[insight.icon] || <Lightbulb size={14} className="text-indigo-500" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-semibold text-gray-900 mb-1">{insight.title}</h4>
                      <p className="text-xs text-gray-500 leading-relaxed">{insight.description}</p>
                      {insight.actionLabel && insight.actionPath && (
                        <Link to={insight.actionPath} className="inline-flex items-center gap-1 mt-2 text-xs font-medium text-indigo-600 hover:text-indigo-700">
                          {insight.actionLabel} <ArrowRight size={10} />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Main */}
        <div className="flex-1 min-w-0 space-y-8">

        </div>

        {/* Weekly Summary removed */}
      </div>
      </>)}
    </div>
  );
}
