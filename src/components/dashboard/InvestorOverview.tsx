import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, ArrowUpRight, Award, Building2, CheckCircle, ChevronRight, DollarSign, Gauge, Inbox,
  Lightbulb, PieChart as PieIcon, Plus, ShieldCheck, Sparkles, TrendingUp, Users, Zap,
} from 'lucide-react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '../../lib/cn';
import { companyPerformance, perfTotals } from '../../lib/companyPerformance';
import { reportsByCompany } from '../../lib/companyGrowth';
import type { FinanceReport } from '../../lib/financeReports';
import { formatAmount } from '../../lib/investmentCalc';
import type { AIInsight } from '../../services/aiEngine';
import type { CRMApplication } from '../../services/crmApplications';
import type { CRMPortfolioRecord } from '../../services/crmPortfolio';
import type { InvestmentRecord } from '../../services/crmInvestments';
import { useLanguage } from '../../context/LanguageContext';
import { AIBadge } from '../ui/AIBadge';
import { CompanyLogo } from '../ui/CompanyLogo';
import CompanyPerformanceCard from './CompanyPerformanceCard';

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';
/** Company records carry no currency; the dashboard shows their amounts in dollars, as it always has. */
const USD = 'USD';
/** Two-family palette (lavender, peach) shared by every chart on the overview. */
const PASTELS = ['#8b7cf6', '#f4a07e', '#c4b8fa', '#f9c6b0', '#6550d6', '#e07a5a', '#e2dcfd', '#fde3d6'];
const FUNNEL = [
  { id: 'New', color: '#e2dcfd' },
  { id: 'Under Review', color: '#c4b8fa' },
  { id: 'Meeting Scheduled', color: '#a797f8' },
  { id: 'Due Diligence', color: '#8b7cf6' },
  { id: 'IC Review', color: '#f4a07e' },
  { id: 'Rejected', color: '#d1d5db' },
];

const num = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? n : 0; };
/** "series-a" → "Series A"; CRM picklist values are already readable and stay as they are. */
const pretty = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const STAGE_TONES = ['bg-violet-50 text-violet-700 ring-1 ring-violet-100'];
/** A stable colour per stage name. */
function stageTone(stage: string) {
  let h = 0;
  for (const ch of stage.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return STAGE_TONES[h % STAGE_TONES.length];
}

/** Pastel icon chip used by every tile on the overview. */
function Chip({ icon: Icon, tone }: { icon: typeof DollarSign; tone: string }) {
  return <span className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', tone)}><Icon size={16} /></span>;
}

function CardHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mr-auto min-w-0">
        <h3 className="text-sm font-bold text-gray-900">{title}</h3>
        {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/**
 * The investor's "Portfolio overview" dashboard: headline figures, company
 * performance, portfolio / pipeline charts, recent companies and insights.
 * Every figure comes from the records passed in (read with the investor's own
 * token by Home); nothing is estimated — a figure without data shows "—".
 */
export default function InvestorOverview({
  portfolio, applications, investments, insights, foundersCount, applicantsCount, financeReports,
  loadingPortfolio, loadingApps, loadingFounders, loadingApplicants, loadingInvestments, investmentsFailed, connected,
  logoFor, websiteFor,
}: {
  portfolio: CRMPortfolioRecord[]; applications: CRMApplication[]; investments: InvestmentRecord[]; insights: AIInsight[];
  /** Founders' finance updates (all companies the investor can read) — for each company's growth. */
  financeReports: FinanceReport[];
  foundersCount: number; applicantsCount: number;
  loadingPortfolio: boolean; loadingApps: boolean; loadingFounders: boolean; loadingApplicants: boolean; loadingInvestments: boolean;
  investmentsFailed: boolean; connected: boolean;
  logoFor: (name: string) => string | undefined; websiteFor: (id: string) => string | undefined;
}) {
  const { t: all, language } = useLanguage();
  const t = all.overview;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const usd = (n: number) => formatAmount(n, USD, locale);

  const figures = useMemo(() => {
    const invested = portfolio.reduce((s, c) => s + num(c.investmentAmount), 0);
    const preMoney = portfolio.reduce((s, c) => s + num(c.preMoneyValuation), 0);
    const owned = portfolio.map(c => num(c.ownershipPct)).filter(n => n > 0);
    const withAmount = portfolio.filter(c => num(c.investmentAmount) > 0).length;
    const byStage = new Map<string, number>();
    for (const c of portfolio) {
      const amt = num(c.investmentAmount);
      if (amt <= 0) continue;
      const k = c.stage ? pretty(c.stage) : t.noStage;
      byStage.set(k, (byStage.get(k) ?? 0) + amt);
    }
    const stages = [...byStage.entries()].sort((a, b) => b[1] - a[1]).map(([name, value], i) => ({ name, value, color: PASTELS[i % PASTELS.length] }));
    return {
      invested, preMoney,
      avgOwnership: owned.length ? owned.reduce((a, b) => a + b, 0) / owned.length : null,
      avgTicket: withAmount ? invested / withAmount : null,
      active: portfolio.filter(c => (c.status || '').toLowerCase() === 'active').length,
      stages,
    };
  }, [portfolio, t.noStage]);

  // MOIC and coverage come from the same per-company maths as the performance card.
  const returns = useMemo(() => {
    const rows = companyPerformance(investments, portfolio);
    const totals = perfTotals(rows);
    const main = totals[0];
    return {
      valued: rows.filter(r => r.gain !== null).length,
      total: rows.length,
      moic: main && main.invested > 0 ? (main.value + main.returned) / main.invested : null,
      moicCurrency: main?.currency ?? '',
    };
  }, [investments, portfolio]);

  const finance = useMemo(() => reportsByCompany(financeReports, portfolio), [financeReports, portfolio]);

  const funnel = useMemo(() => {
    const rows = FUNNEL.map(s => ({ ...s, count: applications.filter(a => a.pipelineStage === s.id).length }));
    return { rows, total: rows.reduce((s, r) => s + r.count, 0), max: Math.max(1, ...rows.map(r => r.count)) };
  }, [applications]);

  const asks = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of applications) { const n = num(a.fundingAsk); if (n > 0) m.set(a.industry || t.noStage, (m.get(a.industry || t.noStage) ?? 0) + n); }
    const rows = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, amount], i) => ({ name, amount, fill: PASTELS[i % PASTELS.length] }));
    return { rows, total: rows.reduce((s, r) => s + r.amount, 0) };
  }, [applications, t.noStage]);

  const skeleton = (w = 'w-16') => <span className={cn('inline-block h-7 bg-gray-200/70 rounded-lg animate-pulse align-middle', w)} />;

  const tiles: Array<{ label: string; value: string; sub: string; icon: typeof DollarSign; tone: string; surface: string; to?: string; loading?: boolean; muted?: boolean }> = [
    { label: t.companies, value: String(portfolio.length), sub: t.companiesSub.replace('{n}', String(figures.active)), icon: Building2, tone: 'bg-white text-violet-600', surface: 'bg-gradient-to-br from-violet-100/80 to-white ring-violet-100', to: '/portfolio', loading: loadingPortfolio },
    { label: t.applications, value: String(applications.length), sub: t.applicationsSub, icon: Inbox, tone: 'bg-white text-violet-600', surface: 'bg-gradient-to-br from-violet-100/80 to-white ring-violet-100', to: '/applications', loading: loadingApps },
    { label: t.founders, value: String(foundersCount), sub: t.foundersSub, icon: Users, tone: 'bg-white text-violet-600', surface: 'bg-gradient-to-br from-violet-100/80 to-white ring-violet-100', to: '/founders', loading: loadingFounders },
    { label: t.portalUsers, value: String(applicantsCount), sub: t.portalUsersSub, icon: ShieldCheck, tone: 'bg-white text-violet-600', surface: 'bg-gradient-to-br from-violet-100/80 to-white ring-violet-100', to: '/applicants', loading: loadingApplicants },
    {
      label: t.moic, value: returns.moic !== null ? `${returns.moic.toFixed(2)}×` : '—', sub: returns.moic !== null ? t.moicSub : t.moicNone,
      icon: Gauge, tone: 'bg-white text-orange-600', surface: 'bg-gradient-to-br from-orange-100/80 to-white ring-orange-100', loading: loadingInvestments || loadingPortfolio, muted: returns.moic === null,
    },
    {
      label: t.valued, value: `${returns.valued}/${returns.total}`, sub: t.valuedSub, icon: Award, tone: 'bg-white text-orange-600', surface: 'bg-gradient-to-br from-orange-100/80 to-white ring-orange-100',
      to: '/investments', loading: loadingInvestments || loadingPortfolio, muted: returns.valued === 0,
    },
  ];

  const insightIcon: Record<string, { icon: typeof DollarSign; tone: string }> = {
    AlertTriangle: { icon: AlertTriangle, tone: 'bg-orange-50 text-orange-600' },
    TrendingUp: { icon: TrendingUp, tone: 'bg-orange-50 text-orange-600' },
    Inbox: { icon: Inbox, tone: 'bg-violet-50 text-violet-600' },
    ListChecks: { icon: CheckCircle, tone: 'bg-orange-50 text-orange-600' },
    PieChart: { icon: PieIcon, tone: 'bg-violet-50 text-violet-600' },
    Star: { icon: Zap, tone: 'bg-violet-50 text-violet-600' },
    Trophy: { icon: Award, tone: 'bg-orange-50 text-orange-600' },
    DollarSign: { icon: DollarSign, tone: 'bg-orange-50 text-orange-600' },
    FileWarning: { icon: AlertTriangle, tone: 'bg-orange-50 text-orange-600' },
    ListTodo: { icon: CheckCircle, tone: 'bg-violet-50 text-violet-600' },
  };
  const priorityDot = { high: 'bg-orange-500', medium: 'bg-violet-400', low: 'bg-orange-400' } as const;

  const recent = portfolio.slice(0, 5);

  return (
    <div className="space-y-4">
      {/* ── Headline: total invested + KPI tiles ───────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section className="xl:col-span-5 relative overflow-hidden rounded-3xl bg-gradient-to-br from-gray-900 via-gray-900 to-[#2a1f4d] text-white p-6 shadow-[0_20px_40px_-24px_rgba(17,24,39,0.7)]">
          <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-violet-500/35 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-orange-300/25 blur-3xl" aria-hidden />
          <div className="relative">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center"><DollarSign size={15} /></span>
              <p className="text-sm font-medium text-gray-300">{t.totalInvested}</p>
              <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-gray-300 bg-white/10 rounded-full px-2 py-0.5">{t.atCost}</span>
            </div>
            <p className="mt-4 text-4xl sm:text-[2.75rem] font-bold tracking-tight tabular-nums">
              {loadingPortfolio ? <span className="inline-block h-10 w-40 bg-white/10 rounded-xl animate-pulse align-middle" /> : figures.invested > 0 ? usd(figures.invested) : '—'}
            </p>
            <p className="mt-1 text-sm text-gray-400">{t.heroSub.replace('{n}', String(portfolio.length)).replace('{active}', String(figures.active))}</p>

            {/* Stage mix as one segmented bar */}
            <div className="mt-6">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t.stageMix}</p>
              <div className="mt-2 flex h-2.5 rounded-full overflow-hidden bg-white/10 gap-0.5">
                {figures.stages.map(s => <span key={s.name} title={`${s.name} · ${usd(s.value)}`} style={{ width: `${(s.value / figures.invested) * 100}%`, backgroundColor: s.color }} />)}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
                {figures.stages.slice(0, 5).map(s => (
                  <span key={s.name} className="inline-flex items-center gap-1.5 text-[11px] text-gray-300">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: s.color }} />{s.name}
                    <span className="text-gray-500 tabular-nums">{((s.value / figures.invested) * 100).toFixed(0)}%</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3 pt-5 border-t border-white/10">
              {[
                [t.avgTicket, figures.avgTicket !== null ? usd(figures.avgTicket) : '—'],
                [t.avgOwnership, figures.avgOwnership !== null ? `${figures.avgOwnership.toFixed(1)}%` : '—'],
                [t.entryValuations, figures.preMoney > 0 ? usd(figures.preMoney) : '—'],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <p className="text-base font-bold tabular-nums truncate">{loadingPortfolio ? '…' : value}</p>
                  <p className="text-[11px] text-gray-400 truncate">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
          {tiles.map(tile => {
            const body = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <Chip icon={tile.icon} tone={tile.tone} />
                  {tile.to && <span className="w-7 h-7 rounded-full bg-white/70 flex items-center justify-center text-gray-500 group-hover:text-gray-900 group-hover:bg-white transition-colors"><ArrowUpRight size={14} /></span>}
                </div>
                <p className={cn('mt-4 text-2xl font-bold tabular-nums tracking-tight', tile.muted ? 'text-gray-900/30' : 'text-gray-900')}>
                  {tile.loading ? skeleton() : tile.value}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-gray-800">{tile.label}</p>
                <p className="text-[11px] text-gray-600/70 truncate">{tile.sub}</p>
              </>
            );
            return tile.to ? (
              <Link key={tile.label} to={tile.to} className={cn('rounded-3xl ring-1 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)]', tile.surface, 'group p-5 transition-all hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-20px_rgba(16,24,40,0.4)]')}>{body}</Link>
            ) : (
              <div key={tile.label} className={cn('rounded-3xl ring-1 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)]', tile.surface, 'p-5')}>{body}</div>
            );
          })}
        </div>
      </div>

      {/* ── Company-wise performance ─────────────────────────────────── */}
      {connected && (
        <CompanyPerformanceCard investments={investments} companies={portfolio} loading={loadingPortfolio || loadingInvestments}
          failed={investmentsFailed} logoFor={logoFor} websiteFor={websiteFor} finance={finance} />
      )}

      {/* ── Analytics ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 shadow-[0_10px_30px_-22px_rgba(67,56,202,0.3)]">
          <CardHead title={t.byStage} sub={t.byStageSub} />
          {figures.stages.length === 0 ? <p className="text-xs text-gray-400 text-center py-16">{t.noData}</p> : (
            <div className="mt-4 flex items-center gap-5">
              <div className="relative w-36 h-36 flex-shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={figures.stages} dataKey="value" nameKey="name" innerRadius={46} outerRadius={66} paddingAngle={2} cornerRadius={4} strokeWidth={0} isAnimationActive={false}>
                      {figures.stages.map(s => <Cell key={s.name} fill={s.color} />)}
                    </Pie>
                    <Tooltip formatter={(v) => [typeof v === 'number' ? usd(v) : '—', t.totalInvested]}
                      contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 10px 30px -12px rgba(0,0,0,0.25)', fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-sm font-bold text-gray-900 tabular-nums">{usd(figures.invested)}</span>
                  <span className="text-[10px] text-gray-500">{t.total}</span>
                </div>
              </div>
              <ul className="flex-1 min-w-0 space-y-2">
                {figures.stages.slice(0, 6).map(s => (
                  <li key={s.name} className="flex items-center gap-2 text-xs">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                    <span className="flex-1 min-w-0 truncate text-gray-600">{s.name}</span>
                    <span className="font-semibold text-gray-900 tabular-nums">{usd(s.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-orange-50 to-white ring-1 ring-orange-100 shadow-[0_10px_30px_-22px_rgba(4,120,87,0.3)]">
          <CardHead title={t.funnel} sub={t.funnelSub}
            right={<span className="text-right"><span className="block text-lg font-bold text-gray-900 tabular-nums leading-none">{funnel.total}</span><span className="text-[10px] text-gray-500">{t.total}</span></span>} />
          <ul className="mt-5 space-y-3">
            {funnel.rows.map(r => (
              <li key={r.id}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-600">{r.id}</span>
                  <span className="font-semibold text-gray-900 tabular-nums">{r.count}<span className="ml-1.5 text-[10px] font-normal text-gray-400">{funnel.total ? `${Math.round((r.count / funnel.total) * 100)}%` : ''}</span></span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-white/80 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${(r.count / funnel.max) * 100}%`, backgroundColor: r.color }} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 shadow-[0_10px_30px_-22px_rgba(67,56,202,0.3)]">
          <CardHead title={t.askByIndustry} sub={t.askByIndustrySub}
            right={asks.total > 0 && <span className="text-right"><span className="block text-lg font-bold text-gray-900 tabular-nums leading-none">{usd(asks.total)}</span><span className="text-[10px] text-gray-500">{t.total}</span></span>} />
          {asks.rows.length === 0 ? <p className="text-xs text-gray-400 text-center py-16">{t.noData}</p> : (
            <div className="mt-4 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={asks.rows} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }} barCategoryGap="28%">
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={92} tick={{ fontSize: 11, fill: '#6b7280' }}
                    tickFormatter={(v: string) => (v.length > 13 ? `${v.slice(0, 12)}…` : v)} />
                  <Tooltip cursor={{ fill: 'rgba(99,102,241,0.05)' }} formatter={(v) => [typeof v === 'number' ? usd(v) : '—', t.total]}
                    contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 10px 30px -12px rgba(0,0,0,0.25)', fontSize: 12 }} />
                  <Bar dataKey="amount" barSize={10} radius={[0, 6, 6, 0]} isAnimationActive={false}
                    label={{ position: 'right', formatter: (v: unknown) => usd(Number(v) || 0), fontSize: 10, fontWeight: 600, fill: '#6b7280' }}>
                    {asks.rows.map(r => <Cell key={r.name} fill={r.fill} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* ── Recent companies + insights ──────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className={cn(CARD, 'lg:col-span-7 overflow-hidden')}>
          <div className="px-5 sm:px-6 pt-5 pb-3 bg-gradient-to-r from-violet-50/70 to-transparent">
            <CardHead title={t.recent}
              right={<Link to="/portfolio" className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-gray-900">{t.viewAll} <ArrowUpRight size={12} /></Link>} />
          </div>
          {loadingPortfolio ? (
            <div className="divide-y divide-gray-100">{[1, 2, 3].map(i => <div key={i} className="px-6 py-4 flex gap-3 animate-pulse"><div className="w-10 h-10 bg-gray-100 rounded-xl" /><div className="flex-1 h-4 bg-gray-100 rounded mt-3" /></div>)}</div>
          ) : recent.length === 0 ? (
            <div className="px-6 pb-8 pt-4 text-center">
              <p className="text-xs text-gray-400 mb-3">{t.noCompanies}</p>
              <Link to="/portfolio/new" className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 text-white text-sm font-semibold"><Plus size={14} /> {t.addCompany}</Link>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 border-t border-gray-100">
              {recent.map(c => (
                <li key={c.id}>
                  <Link to={`/portfolio/${c.id}`} className="group flex items-center gap-3 px-5 sm:px-6 py-3 hover:bg-gray-50/70 transition-colors">
                    <CompanyLogo name={c.companyName || '?'} website={c.website} logoUrl={logoFor(c.companyName || '')} size={10} className="rounded-xl" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate group-hover:text-violet-600">{c.companyName || '—'}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 min-w-0 text-[11px] text-gray-500">
                        <span className="truncate">{c.industry || '—'}</span>
                        {c.stage && <span className={cn('flex-shrink-0 rounded-full px-2 py-px text-[10px] font-semibold', stageTone(c.stage))}>{pretty(c.stage)}</span>}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className={cn('text-sm font-bold tabular-nums', num(c.investmentAmount) > 0 ? 'text-gray-900' : 'text-gray-300')}>{num(c.investmentAmount) > 0 ? usd(num(c.investmentAmount)) : '—'}</p>
                      {c.status && <p className={cn('text-[11px] capitalize font-medium', (c.status || '').toLowerCase() === 'active' ? 'text-violet-600' : 'text-gray-400')}>{c.status}</p>}
                    </div>
                    <ChevronRight size={15} className="text-gray-300 group-hover:text-gray-700 flex-shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 shadow-[0_10px_30px_-22px_rgba(67,56,202,0.3)]">
          <CardHead title={t.insights} sub={t.insightsSub}
            right={<span className="inline-flex items-center gap-1.5"><Sparkles size={14} className="text-violet-500" /><AIBadge /></span>} />
          {insights.length === 0 ? <p className="text-xs text-gray-400 text-center py-12">{t.noData}</p> : (
            <ul className="mt-4 space-y-2.5">
              {insights.slice(0, 5).map(i => {
                const ic = insightIcon[i.icon] ?? { icon: Lightbulb, tone: 'bg-violet-50 text-violet-600' };
                return (
                  <li key={i.id} className="flex items-start gap-3 rounded-2xl bg-white/80 backdrop-blur ring-1 ring-white p-3 shadow-sm">
                    <Chip icon={ic.icon} tone={ic.tone} />
                    <div className="flex-1 min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-900">
                        <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', priorityDot[i.priority])} />{i.title}
                      </p>
                      <p className="text-[11px] text-gray-500 leading-relaxed mt-0.5">{i.description}</p>
                      {i.actionLabel && i.actionPath && (
                        <Link to={i.actionPath} className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-violet-600 hover:text-violet-700">
                          {i.actionLabel} <ArrowRight size={10} />
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
