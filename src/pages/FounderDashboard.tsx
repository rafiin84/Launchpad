import { useState, useEffect, useMemo, type ReactNode } from 'react';
import {
  Activity, AlertCircle, ArrowRight, ArrowUpRight, BookmarkCheck, Building2, Check, DollarSign, Edit3, FileBarChart,
  FileText, Flag, Globe, Inbox, Lightbulb, Plus, Rocket, Sparkles, Target, TrendingUp, Upload, Users, X, Zap,
} from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { loadRole } from '../services/oauth';
import { cn } from '../lib/cn';
import { generateFounderInsights, type AIInsight } from '../services/aiEngine';
import { AIBadge } from '../components/ui/AIBadge';
import { fetchCompanyProfile, type CompanyData } from '../services/companyProfile';
import { getApplications } from '../services/investmentApplications';
import { fetchReportsForFounder } from '../services/crmFinanceReports';
import { fetchFounderMilestones } from '../services/crmMilestones';
import { findCompanyRecordIdForEmail } from '../services/founderCompanyLookup';
import { STATUS, latestPerPeriod, type FinanceReport } from '../lib/financeReports';
import { growthSeries } from '../lib/companyGrowth';
import { isOverdue, shownProgress, sortMilestones, summarize, type Milestone } from '../lib/milestones';
import { dayKey } from '../lib/founderBoard';
import { formatAmount } from '../lib/investmentCalc';
import { formatDate } from '../lib/portfolioFormat';
import { catLabel, categoryMeta } from '../components/milestones/milestonesFormat';
import { CTA_GHOST, CTA_PRIMARY } from '../components/ui/cta';

const WELCOME_KEY = 'lp_founder_welcome_done';
const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';
const TILE = 'rounded-3xl ring-1 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)]';
const VIOLET = 'bg-gradient-to-br from-violet-100/80 to-white ring-violet-100';
const PEACH = 'bg-gradient-to-br from-orange-100/80 to-white ring-orange-100';
const TIP = { borderRadius: 12, border: 'none', boxShadow: '0 10px 30px -12px rgba(0,0,0,0.25)', fontSize: 12 };
/** How many periods the trend charts show. */
const TREND_POINTS = 8;

// ─── KPIs (self-reported on the dashboard) ───────────────────────────────────

interface KPI {
  key: string;
  label: string;
  value: string;
  sub: string;
  prefix?: string;
  suffix?: string;
}

const DEFAULT_KPIS: KPI[] = [
  { key: 'mrr', label: 'MRR', value: '', sub: '', prefix: '$' },
  { key: 'runway', label: 'Runway', value: '', sub: '', suffix: ' mo' },
  { key: 'raised', label: 'Total Raised', value: '', sub: '', prefix: '$' },
  { key: 'burn', label: 'Burn Rate', value: '', sub: '', prefix: '$' },
  { key: 'customers', label: 'Customers', value: '', sub: '' },
  { key: 'growth', label: 'MoM Growth', value: '', sub: '', suffix: '%' },
  { key: 'churn', label: 'Churn', value: '', sub: '', suffix: '%' },
  { key: 'team', label: 'Team Size', value: '', sub: '' },
];

const STORAGE_KPIS = 'lp_founder_kpis';

/**
 * The value without the unit the tile adds itself. Values typed (or saved by
 * the company profile) as "$500K", "12 mo" or "10%" used to render as
 * "$$500K", "12 mo mo", "10%%".
 */
function cleanValue(kpi: Pick<KPI, 'value' | 'prefix' | 'suffix'>): string {
  let v = kpi.value.trim();
  if (kpi.prefix) v = v.replace(/^\s*\$+\s*/, '');
  if (kpi.suffix?.trim() === '%') v = v.replace(/\s*%+\s*$/, '');
  if (kpi.suffix?.trim() === 'mo') v = v.replace(/(\s*(mo|mos|months?)\.?)+\s*$/i, '');
  return v.trim();
}
const shown = (kpi: KPI | undefined) => {
  if (!kpi) return '';
  const v = cleanValue(kpi);
  return v ? `${kpi.prefix ?? ''}${v}${kpi.suffix ?? ''}` : '';
};

function companyToKpiMap(c: CompanyData): Record<string, string> {
  return {
    mrr: c.mrr || '', runway: c.runway || '', raised: c.totalRaised || '',
    burn: c.monthlyBurn || '', customers: c.activeCustomers || '',
    growth: c.momGrowth || '', churn: c.churnRate || '', team: c.teamSize || '',
  };
}

function loadKPIs(): KPI[] {
  try {
    const saved = localStorage.getItem(STORAGE_KPIS);
    if (saved) {
      const parsed: KPI[] = JSON.parse(saved);
      return DEFAULT_KPIS.map(def => ({ ...def, value: parsed.find(p => p.key === def.key)?.value ?? '' }));
    }
  } catch { /* ignore */ }
  return DEFAULT_KPIS;
}

function saveKPIs(kpis: KPI[]) {
  try { localStorage.setItem(STORAGE_KPIS, JSON.stringify(kpis)); } catch { /* per-browser only */ }
}

// ─── KPI edit modal ───────────────────────────────────────────────────────────

function KPIEditor({ kpis, labels, onSave, onClose }: {
  kpis: KPI[];
  labels: Record<string, { label: string; sub: string }>;
  onSave: (kpis: KPI[]) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [local, setLocal] = useState(kpis.map(k => ({ ...k, value: cleanValue(k) })));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-bold text-gray-900">{t.dashboard.updateKPIs}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 text-gray-400" aria-label={t.common.close}><X size={16} /></button>
        </div>
        <div className="grid grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
          {local.map((kpi, i) => (
            <div key={kpi.key}>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {labels[kpi.key]?.label ?? kpi.label}{' '}
                {(kpi.prefix || kpi.suffix) && <span className="text-gray-400">({(kpi.prefix ?? kpi.suffix ?? '').trim()})</span>}
              </label>
              <input
                type="text"
                value={kpi.value}
                onChange={e => {
                  const updated = [...local];
                  updated[i] = { ...updated[i], value: e.target.value };
                  setLocal(updated);
                }}
                placeholder={kpi.key === 'mrr' ? '50,000' : kpi.key === 'runway' ? '18' : '—'}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent"
              />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-gray-100">
          <button onClick={onClose} className={CTA_GHOST}>{t.common.cancel}</button>
          <button onClick={() => { onSave(local); onClose(); }} className={CTA_PRIMARY}>
            <Check size={14} /> {t.founderOverview.saveKpis}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Small pieces ─────────────────────────────────────────────────────────────

function Chip({ icon: Icon, tone }: { icon: typeof DollarSign; tone: string }) {
  return <span className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', tone)}><Icon size={16} /></span>;
}

function CardHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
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

/** A soft banner (profile, KPIs, application) in the dashboard's pastel style. */
function Banner({ tone, icon: Icon, title, body, children }: { tone: 'violet' | 'peach'; icon: typeof DollarSign; title: string; body: string; children?: ReactNode }) {
  return (
    <div className={cn('rounded-3xl ring-1 px-5 sm:px-6 py-5 flex items-start gap-4', tone === 'violet' ? 'bg-gradient-to-r from-violet-50 to-white ring-violet-100' : 'bg-gradient-to-r from-orange-50 to-white ring-orange-100')}>
      <Chip icon={Icon} tone={tone === 'violet' ? 'bg-white text-violet-600 ring-1 ring-violet-100' : 'bg-white text-orange-600 ring-1 ring-orange-100'} />
      <div className="flex-1 min-w-0">
        <h2 className="text-sm font-bold text-gray-900">{title}</h2>
        <p className="text-xs text-gray-600 leading-relaxed mt-0.5">{body}</p>
        {children && <div className="flex flex-wrap gap-2 mt-3">{children}</div>}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

/**
 * The founder's "Overview" dashboard, in the same style as the investor's
 * Portfolio overview. Headline KPIs are self-reported here (Update KPIs) or
 * come from the company profile; the trend charts and milestones are read
 * live from the founder's own Finance Updates and Milestones records — no
 * figure is simulated, and a chart without data says so.
 */
export default function FounderDashboard() {
  const { currentUser, zohoEmail, portalSession } = useAuth();
  const { t: all, language } = useLanguage();
  const t = all.founderOverview;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const userEmail = zohoEmail || portalSession?.email || currentUser.email || '';
  const navigate = useNavigate();

  const [kpis, setKPIs] = useState<KPI[]>(loadKPIs);
  const [showKPIEditor, setShowKPIEditor] = useState(false);
  const [hasApplication, setHasApplication] = useState<boolean | null>(null);
  const [hasDraftApplication, setHasDraftApplication] = useState(false);
  const [applicationCount, setApplicationCount] = useState(0);
  const [profileComplete, setProfileComplete] = useState<boolean | null>(null);
  const [showWelcome, setShowWelcome] = useState(() => { try { return !localStorage.getItem(WELCOME_KEY); } catch { return false; } });
  const [reports, setReports] = useState<FinanceReport[]>([]);
  const [financeState, setFinanceState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [milestonesState, setMilestonesState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const isPortalFounder = loadRole() === 'founder';

  const kpiLabels: Record<string, { label: string; sub: string }> = {
    mrr: { label: all.kpi.mrr, sub: all.kpi.mrrSub },
    runway: { label: all.kpi.runway, sub: all.kpi.runwaySub },
    raised: { label: all.kpi.totalRaised, sub: all.kpi.totalRaisedSub },
    burn: { label: all.kpi.burnRate, sub: all.kpi.burnRateSub },
    customers: { label: all.kpi.customers, sub: all.kpi.customersSub },
    growth: { label: all.kpi.momGrowth, sub: all.kpi.momGrowthSub },
    churn: { label: all.kpi.churn, sub: all.kpi.churnSub },
    team: { label: all.kpi.teamSize, sub: all.kpi.teamSizeSub },
  };

  // Company profile → completeness banner and, when nothing was typed here, the KPIs.
  useEffect(() => {
    if (!userEmail) return;
    fetchCompanyProfile(userEmail).then(result => {
      const profile = result.data;
      const coreFields = [profile.name, profile.industry, profile.website, profile.description];
      setProfileComplete(coreFields.filter(Boolean).length >= 3);
      if (!localStorage.getItem(STORAGE_KPIS)) {
        const map = companyToKpiMap(profile);
        if (Object.values(map).some(v => !!v)) setKPIs(DEFAULT_KPIS.map(def => ({ ...def, value: map[def.key] || '' })));
      }
    }).catch(() => setProfileComplete(null)); // null = unknown, don't show banner on error
  }, [userEmail]);

  // Refresh KPIs when the company profile is saved from /company.
  useEffect(() => {
    function handleCompanyUpdate() {
      if (!userEmail) return;
      fetchCompanyProfile(userEmail).then(result => {
        const map = companyToKpiMap(result.data);
        if (Object.values(map).some(v => !!v)) {
          const populated = DEFAULT_KPIS.map(def => ({ ...def, value: map[def.key] || '' }));
          setKPIs(populated);
          saveKPIs(populated);
        }
      }).catch(() => {});
    }
    window.addEventListener('founder-company-updated', handleCompanyUpdate);
    return () => window.removeEventListener('founder-company-updated', handleCompanyUpdate);
  }, [userEmail]);

  useEffect(() => {
    // getApplications(false) is already scoped server-side to this founder's
    // own applications (crmGetAll searches CRM by the portal login email).
    // Never re-filter it here by userEmail — see CLAUDE.md "Portal restrictions".
    getApplications(false).then(apps => {
      const submitted = apps.filter(a => a.status !== 'draft');
      setApplicationCount(submitted.length);
      setHasApplication(submitted.length > 0);
      setHasDraftApplication(submitted.length === 0 && apps.some(a => a.status === 'draft'));
    }).catch(() => setHasApplication(null)); // null = unknown (CRM unreachable), don't show banner
  }, []);

  // Finance Updates and Milestones — the founder's own records, read with the portal token.
  useEffect(() => {
    let alive = true;
    fetchReportsForFounder()
      .then(list => { if (alive) { setReports(list); setFinanceState('ready'); } })
      .catch(() => { if (alive) setFinanceState('failed'); });
    (userEmail ? findCompanyRecordIdForEmail(userEmail) : Promise.resolve(null))
      .then(cid => (cid ? fetchFounderMilestones(cid) : [] as Milestone[]))
      .then(list => { if (alive) { setMilestones(list); setMilestonesState('ready'); } })
      .catch(() => { if (alive) setMilestonesState('failed'); });
    return () => { alive = false; };
  }, [userEmail]);

  // Portal founders are always invited users — never show the "new user" welcome modal.
  // Also auto-dismiss once CRM confirms they have an existing profile or application.
  const welcomeSettled = isPortalFounder || profileComplete === true || hasApplication === true;
  const welcomeVisible = showWelcome && !welcomeSettled;
  useEffect(() => {
    if (welcomeSettled) { try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* per-browser only */ } }
  }, [welcomeSettled]);

  const aiInsights: AIInsight[] = useMemo(() => generateFounderInsights(
    kpis.map(k => ({ key: k.key, label: k.label, value: cleanValue(k) })),
    milestones.map(m => ({ text: m.title, done: m.status === 'Completed', dueDate: m.targetDate })),
  ), [kpis, milestones]);

  const kpi = (key: string) => kpis.find(k => k.key === key);
  const runway = parseFloat(cleanValue(kpi('runway') ?? DEFAULT_KPIS[1]).replace(/[^0-9.]/g, '')) || 0;
  const runwayBand = runway === 0 ? null : runway >= 12 ? 'healthy' : runway >= 6 ? 'watch' : 'critical';
  const emptyCount = kpis.filter(k => !cleanValue(k)).length;

  const finance = useMemo(() => {
    const revenue = growthSeries(reports, 'revenue', locale);
    const burn = growthSeries(reports, 'burn', locale);
    const submitted = latestPerPeriod(reports.filter(r => r.status !== STATUS.draft));
    return {
      revenue: { ...revenue, points: revenue.points.slice(-TREND_POINTS) },
      burn: { ...burn, points: burn.points.slice(-TREND_POINTS) },
      submitted: submitted.length,
      latest: submitted[submitted.length - 1] ?? null,
    };
  }, [reports, locale]);

  const today = dayKey(new Date().toISOString());
  const ms = useMemo(() => {
    const summary = summarize(milestones, today);
    const open = sortMilestones(milestones).filter(m => m.status !== 'Completed' && m.status !== 'Cancelled');
    return { summary, open, shown: open.slice(0, 4) };
  }, [milestones, today]);

  function handleSaveKPIs(updated: KPI[]) {
    const cleaned = updated.map(k => ({ ...k, value: cleanValue(k) }));
    setKPIs(cleaned);
    saveKPIs(cleaned);
  }

  function dismissWelcome() {
    localStorage.setItem(WELCOME_KEY, '1');
    setShowWelcome(false);
  }

  const skeleton = (w = 'w-16') => <span className={cn('inline-block h-7 bg-gray-200/70 rounded-lg animate-pulse align-middle', w)} />;

  const tiles: Array<{ key: string; label: string; value: string; sub: string; icon: typeof DollarSign; tone: string; surface: string; to?: string; loading?: boolean; muted?: boolean }> = [
    { key: 'customers', label: kpiLabels.customers.label, value: shown(kpi('customers')) || '—', sub: kpiLabels.customers.sub, icon: Users, tone: 'bg-white text-violet-600', surface: VIOLET, muted: !shown(kpi('customers')) },
    { key: 'growth', label: kpiLabels.growth.label, value: shown(kpi('growth')) || '—', sub: kpiLabels.growth.sub, icon: TrendingUp, tone: 'bg-white text-violet-600', surface: VIOLET, muted: !shown(kpi('growth')) },
    { key: 'churn', label: kpiLabels.churn.label, value: shown(kpi('churn')) || '—', sub: kpiLabels.churn.sub, icon: Activity, tone: 'bg-white text-violet-600', surface: VIOLET, muted: !shown(kpi('churn')) },
    {
      key: 'finance', label: t.financeTile, value: String(finance.submitted),
      sub: finance.latest ? t.financeTileLatest.replace('{period}', finance.revenue.points.at(-1)?.label ?? finance.latest.name) : t.financeTileNone,
      icon: FileBarChart, tone: 'bg-white text-orange-600', surface: PEACH, to: '/finance-updates', loading: financeState === 'loading', muted: finance.submitted === 0,
    },
    {
      key: 'milestones', label: t.milestonesTile, value: ms.summary.total ? `${ms.summary.completed}/${ms.summary.total}` : '0',
      sub: ms.summary.total ? t.milestonesTileSub.replace('{n}', ms.summary.avgProgress !== null ? `${ms.summary.avgProgress}%` : '—') : t.milestonesTileNone,
      icon: Flag, tone: 'bg-white text-orange-600', surface: PEACH, to: '/milestones', loading: milestonesState === 'loading', muted: ms.summary.total === 0,
    },
    {
      key: 'application', label: t.applicationTile, value: String(applicationCount),
      sub: hasApplication ? t.applicationSubmitted : hasDraftApplication ? t.applicationDraft : t.applicationNone,
      icon: Inbox, tone: 'bg-white text-orange-600', surface: PEACH, to: '/applications', loading: hasApplication === null && applicationCount === 0, muted: applicationCount === 0,
    },
  ];

  const insightIcon: Record<string, { icon: typeof DollarSign; tone: string }> = {
    risk: { icon: AlertCircle, tone: 'bg-orange-50 text-orange-600' },
    action: { icon: Target, tone: 'bg-orange-50 text-orange-600' },
    trend: { icon: TrendingUp, tone: 'bg-violet-50 text-violet-600' },
    milestone: { icon: Flag, tone: 'bg-violet-50 text-violet-600' },
    opportunity: { icon: Zap, tone: 'bg-violet-50 text-violet-600' },
  };
  const priorityDot = { high: 'bg-orange-500', medium: 'bg-violet-400', low: 'bg-orange-300' } as const;

  const money = (n: number, currency: string) => formatAmount(n, currency, locale);
  const pct = (n: number | null) => (n === null ? null : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`);
  const lastRevenue = finance.revenue.points.at(-1);
  const lastBurn = finance.burn.points.at(-1);

  const emptyChart = (
    <div className="py-12 text-center">
      <p className="text-xs text-gray-500">{financeState === 'failed' ? t.financeFailed : t.noFinance}</p>
      {financeState !== 'failed' && (
        <Link to="/finance-updates" className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-violet-600 hover:text-violet-700">
          {t.submitFinance} <ArrowRight size={11} />
        </Link>
      )}
    </div>
  );

  return (
    <div className="space-y-4">

      {/* Welcome modal — first-time founders */}
      {welcomeVisible && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95">
            <div className="bg-black px-6 py-8 text-center">
              <div className="w-16 h-16 bg-white/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Rocket size={32} className="text-white" />
              </div>
              <h2 className="text-2xl font-bold text-white">{all.welcome.title}</h2>
              <p className="text-white/80 text-sm mt-2">{all.welcome.subtitle}</p>
            </div>
            <div className="px-6 py-5 space-y-4">
              {([
                [Building2, all.welcome.step1Title, all.welcome.step1Desc],
                [FileText, all.welcome.step2Title, all.welcome.step2Desc],
                [BookmarkCheck, all.welcome.step3Title, all.welcome.step3Desc],
              ] as const).map(([Icon, title, desc], i) => (
                <div key={title} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Icon size={16} className="text-gray-700" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
                    {i === 2 && (
                      <div className="mt-1.5 flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-1.5">
                        <Globe size={13} className="text-gray-400 flex-shrink-0" />
                        <code className="text-xs text-gray-700 font-medium truncate">launchpad-iota-ten.vercel.app/login</code>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="px-6 pb-6 flex flex-col gap-2">
              <button onClick={() => { dismissWelcome(); navigate('/company'); }} className={cn(CTA_PRIMARY, 'w-full')}>
                <Building2 size={16} /> {all.welcome.setupButton}
              </button>
              <button onClick={dismissWelcome} className={cn(CTA_GHOST, 'w-full')}>{all.welcome.exploreButton}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Banners ─────────────────────────────────────────────────────── */}
      {profileComplete === false && (
        <Banner tone="violet" icon={Rocket} title={all.dashboard.completeProfile} body={all.dashboard.completeProfileDesc}>
          <Link to="/company" className={CTA_PRIMARY}><Building2 size={14} /> {all.dashboard.setupCompanyProfile}</Link>
        </Banner>
      )}
      {hasApplication === false && (
        hasDraftApplication ? (
          <Banner tone="peach" icon={Edit3} title={all.dashboard.completeApplication} body={all.dashboard.completeApplicationDesc}>
            <Link to="/applications/apply" className={CTA_PRIMARY}><ArrowRight size={14} /> {all.dashboard.continueApplication}</Link>
          </Banner>
        ) : (
          <Banner tone="peach" icon={Inbox} title={all.dashboard.noApplicationYet} body={all.dashboard.noApplicationDesc}>
            <Link to="/applications/apply" className={CTA_PRIMARY}><FileText size={14} /> {all.dashboard.submitApplication}</Link>
          </Banner>
        )
      )}

      {/* ── Headline: MRR + tiles ───────────────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section className="xl:col-span-5 relative overflow-hidden rounded-3xl bg-gradient-to-br from-gray-900 via-gray-900 to-[#2a1f4d] text-white p-6 shadow-[0_20px_40px_-24px_rgba(17,24,39,0.7)]">
          <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-violet-500/35 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-orange-300/25 blur-3xl" aria-hidden />
          <div className="relative">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center"><DollarSign size={15} /></span>
              <p className="text-sm font-medium text-gray-300 truncate">{all.kpi.mrrSub}</p>
              <button type="button" onClick={() => setShowKPIEditor(true)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold transition-colors flex-shrink-0">
                <Edit3 size={12} /> {all.dashboard.updateKPIs}
              </button>
            </div>
            <p className="mt-4 text-4xl sm:text-[2.75rem] font-bold tracking-tight tabular-nums">{shown(kpi('mrr')) || '—'}</p>
            <p className="mt-1 text-sm text-gray-400">
              {emptyCount > 0
                ? all.dashboard.kpisNotSet.replace('{count}', String(emptyCount)).replace('{s}', emptyCount > 1 ? 's' : '')
                : t.heroSub}
            </p>

            {/* Runway as a band-coloured bar over 24 months */}
            <div className="mt-6">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{all.kpi.runway}</p>
                <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5',
                  runwayBand === 'healthy' ? 'bg-emerald-400/15 text-emerald-200' : runwayBand === 'watch' ? 'bg-amber-400/15 text-amber-200' : runwayBand === 'critical' ? 'bg-rose-400/15 text-rose-200' : 'bg-white/10 text-gray-300')}>
                  {runwayBand ? `${t.runwayMonths.replace('{n}', String(runway))} · ${all.dashboard[runwayBand]}` : all.dashboard.notSetStatus}
                </span>
              </div>
              <div className="mt-2 h-2.5 rounded-full overflow-hidden bg-white/10">
                <div className={cn('h-full rounded-full transition-all duration-700',
                  runwayBand === 'healthy' ? 'bg-emerald-300' : runwayBand === 'watch' ? 'bg-amber-300' : 'bg-rose-300')}
                  style={{ width: `${Math.min(runway / 24, 1) * 100}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-[10px] text-gray-500 tabular-nums"><span>0</span><span>12</span><span>{t.runwayMonths.replace('{n}', '24')}</span></div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 pt-5 border-t border-white/10">
              {(['raised', 'burn', 'team'] as const).map(key => (
                <button key={key} type="button" onClick={() => setShowKPIEditor(true)} className="min-w-0 text-left group">
                  <p className={cn('text-base font-bold tabular-nums truncate', !shown(kpi(key)) && 'text-white/30')}>{shown(kpi(key)) || '—'}</p>
                  <p className="text-[11px] text-gray-400 truncate group-hover:text-gray-200">{kpiLabels[key].label}</p>
                </button>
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
                  <span className="w-7 h-7 rounded-full bg-white/70 flex items-center justify-center text-gray-500 group-hover:text-gray-900 group-hover:bg-white transition-colors">
                    {tile.to ? <ArrowUpRight size={14} /> : <Edit3 size={12} />}
                  </span>
                </div>
                <p className={cn('mt-4 text-2xl font-bold tabular-nums tracking-tight truncate', tile.muted ? 'text-gray-900/30' : 'text-gray-900')}>
                  {tile.loading ? skeleton() : tile.value}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-gray-800 truncate">{tile.label}</p>
                <p className="text-[11px] text-gray-600/70 truncate">{tile.sub}</p>
              </>
            );
            const cls = cn(TILE, tile.surface, 'group p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-20px_rgba(16,24,40,0.4)]');
            return tile.to
              ? <Link key={tile.key} to={tile.to} className={cls}>{body}</Link>
              : <button key={tile.key} type="button" onClick={() => setShowKPIEditor(true)} className={cls}>{body}</button>;
          })}
        </div>
      </div>

      {/* ── Trends from Finance Updates ─────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 shadow-[0_10px_30px_-22px_rgba(67,56,202,0.3)]">
          <CardHead title={t.revenueTitle} sub={finance.revenue.points.length ? t.trendSub.replace('{currency}', finance.revenue.currency) : t.trendSubEmpty}
            right={lastRevenue && (
              <span className="text-right">
                <span className="block text-lg font-bold text-gray-900 tabular-nums leading-none">{money(lastRevenue.value, finance.revenue.currency)}</span>
                <span className={cn('text-[11px] font-semibold whitespace-nowrap', lastRevenue.change === null ? 'text-gray-400' : lastRevenue.change >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                  {pct(lastRevenue.change) ? t.vsPrevious.replace('{pct}', pct(lastRevenue.change)!) : lastRevenue.label}
                </span>
              </span>
            )} />
          {financeState === 'loading' ? <div className="mt-4 h-52 rounded-2xl bg-white/60 animate-pulse" /> : finance.revenue.points.length === 0 ? emptyChart : (
            <div className="mt-4 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={finance.revenue.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="founder-rev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8b7cf6" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#8b7cf6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9ca3af' }} />
                  <YAxis axisLine={false} tickLine={false} width={64} tick={{ fontSize: 11, fill: '#9ca3af' }} tickFormatter={(v: number) => money(v, finance.revenue.currency)} />
                  <Tooltip formatter={(v) => [typeof v === 'number' ? money(v, finance.revenue.currency) : '—', t.revenueTitle]} contentStyle={TIP} />
                  <Area type="monotone" dataKey="value" stroke="#8b7cf6" strokeWidth={2.5} fill="url(#founder-rev)" dot={{ r: 3, fill: '#8b7cf6', strokeWidth: 0 }} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-orange-50 to-white ring-1 ring-orange-100 shadow-[0_10px_30px_-22px_rgba(234,88,12,0.25)]">
          <CardHead title={kpiLabels.burn.label} sub={finance.burn.points.length ? t.trendSub.replace('{currency}', finance.burn.currency) : t.trendSubEmpty}
            right={lastBurn && (
              <span className="text-right">
                <span className="block text-lg font-bold text-gray-900 tabular-nums leading-none">{money(lastBurn.value, finance.burn.currency)}</span>
                <span className="text-[11px] text-gray-500">{lastBurn.label}</span>
              </span>
            )} />
          {financeState === 'loading' ? <div className="mt-4 h-52 rounded-2xl bg-white/60 animate-pulse" /> : finance.burn.points.length === 0 ? emptyChart : (
            <div className="mt-4 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={finance.burn.points} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barCategoryGap="24%">
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#9ca3af' }} />
                  <YAxis hide />
                  <Tooltip cursor={{ fill: 'rgba(244,160,126,0.08)' }} formatter={(v) => [typeof v === 'number' ? money(v, finance.burn.currency) : '—', kpiLabels.burn.label]} contentStyle={TIP} />
                  <Bar dataKey="value" radius={[6, 6, 6, 6]} isAnimationActive={false}>
                    {finance.burn.points.map((p, i) => <Cell key={p.key} fill={i === finance.burn.points.length - 1 ? '#f4a07e' : '#fde3d6'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* ── Milestones + insights ───────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className={cn(CARD, 'lg:col-span-7 overflow-hidden')}>
          <div className="px-5 sm:px-6 pt-5 pb-3 bg-gradient-to-r from-violet-50/70 to-transparent">
            <CardHead title={all.dashboard.milestones}
              sub={ms.summary.total ? t.milestonesSub.replace('{open}', String(ms.open.length)).replace('{overdue}', String(ms.summary.overdue)) : undefined}
              right={<Link to="/milestones" className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-gray-900">{all.overview.viewAll} <ArrowUpRight size={12} /></Link>} />
          </div>
          {milestonesState === 'loading' ? (
            <div className="divide-y divide-gray-100">{[1, 2, 3].map(i => <div key={i} className="px-6 py-4 flex gap-3 animate-pulse"><div className="w-10 h-10 bg-gray-100 rounded-xl" /><div className="flex-1 h-4 bg-gray-100 rounded mt-3" /></div>)}</div>
          ) : ms.shown.length === 0 ? (
            <div className="px-6 pb-8 pt-4 text-center">
              <p className="text-xs text-gray-400 mb-3">{milestonesState === 'failed' ? t.milestonesFailed : ms.summary.total ? t.milestonesAllDone : all.dashboard.noMilestones}</p>
              <Link to="/milestones" className={CTA_PRIMARY}><Plus size={14} /> {t.addMilestone}</Link>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 border-t border-gray-100">
              {ms.shown.map(m => {
                const meta = categoryMeta(m.category);
                const progress = shownProgress(m);
                const late = isOverdue(m, today);
                return (
                  <li key={m.id}>
                    <Link to="/milestones" className="group flex items-center gap-3 px-5 sm:px-6 py-3 hover:bg-gray-50/70 transition-colors">
                      <Chip icon={meta.icon} tone={meta.tile} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate group-hover:text-violet-600">{m.title}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 min-w-0 text-[11px] text-gray-500">
                          <span className="truncate">{catLabel(all.milestonesHub, m.category)}</span>
                          {m.targetDate && <span className={cn('flex-shrink-0 rounded-full px-2 py-px text-[10px] font-semibold', late ? 'bg-rose-50 text-rose-700' : 'bg-violet-50 text-violet-700')}>
                            {late ? t.overdue : t.due.replace('{date}', formatDate(m.targetDate, locale))}
                          </span>}
                        </p>
                      </div>
                      <div className="w-24 sm:w-32 flex-shrink-0">
                        <div className="flex justify-end text-[11px] font-semibold text-gray-700 tabular-nums">{progress !== null ? `${progress}%` : '—'}</div>
                        <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                          <div className={cn('h-full rounded-full', meta.bar)} style={{ width: `${progress ?? 0}%` }} />
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="lg:col-span-5 space-y-4">
          <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 shadow-[0_10px_30px_-22px_rgba(67,56,202,0.3)]">
            <CardHead title={all.dashboard.aiInsights} sub={t.insightsSub}
              right={<span className="inline-flex items-center gap-1.5"><Sparkles size={14} className="text-violet-500" /><AIBadge /></span>} />
            {aiInsights.length === 0 ? <p className="text-xs text-gray-400 text-center py-10">{t.noInsights}</p> : (
              <ul className="mt-4 space-y-2.5">
                {aiInsights.slice(0, 3).map(i => {
                  const ic = insightIcon[i.type] ?? { icon: Lightbulb, tone: 'bg-violet-50 text-violet-600' };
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

          <section className={cn(CARD, 'p-5 sm:p-6')}>
            <CardHead title={all.dashboard.quickActions} />
            <div className="mt-4 grid grid-cols-2 gap-2">
              {[
                { label: all.dashboard.postUpdate, path: '/activities', icon: Zap, tone: 'bg-violet-50 text-violet-600' },
                { label: t.submitFinance, path: '/finance-updates', icon: FileBarChart, tone: 'bg-orange-50 text-orange-600' },
                { label: all.nav.myCompany, path: '/company', icon: Building2, tone: 'bg-orange-50 text-orange-600' },
                { label: all.dashboard.uploadDocument, path: '/documents/new', icon: Upload, tone: 'bg-violet-50 text-violet-600' },
              ].map(a => (
                <Link key={a.path} to={a.path} className="group flex items-center gap-2.5 rounded-2xl ring-1 ring-gray-100 px-3 py-2.5 hover:ring-gray-200 hover:bg-gray-50/70 transition-colors min-w-0">
                  <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', a.tone)}><a.icon size={13} /></span>
                  <span className="text-xs font-semibold text-gray-700 group-hover:text-gray-900 truncate">{a.label}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      {showKPIEditor && (
        <KPIEditor kpis={kpis} labels={kpiLabels} onSave={handleSaveKPIs} onClose={() => setShowKPIEditor(false)} />
      )}
    </div>
  );
}
