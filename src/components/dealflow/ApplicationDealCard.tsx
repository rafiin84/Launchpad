import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, GitPullRequestArrow, Loader2, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/Button';
import {
  DuplicateDealError, createDeal, emptyDealInput, fetchDealAccess, fetchDealOptions, fetchDealsForApplication,
  isDealPermissionError, type PipelineDeal,
} from '../../services/crmDealPipeline';
import { fetchCRMPortfolio } from '../../services/crmPortfolio';
import type { InvestmentApplication } from '../../services/investmentApplications';
import { FALLBACK_STAGES } from '../../lib/dealPipeline';
import { StageBadge } from './dealUi';

const SCREENED = new Set(['level3_cleared', 'approved', 'invested']);

/**
 * On an application the investor can see: the deal it became, or — once it has
 * cleared screening — a one-click way to open one. The deal links back to the
 * application; nothing is copied across.
 */
export default function ApplicationDealCard({ app }: { app: InvestmentApplication }) {
  const { t: all } = useLanguage();
  const t = all.dealFlow;
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [deal, setDeal] = useState<PipelineDeal | null | undefined>(undefined);
  const [stages, setStages] = useState<string[]>([...FALLBACK_STAGES]);
  const [canCreate, setCanCreate] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchDealsForApplication(app.id), fetchDealOptions(), fetchDealAccess()])
      .then(([deals, opts, acc]) => {
        if (cancelled) return;
        setDeal(deals[0] ?? null); setStages(opts.stages); setCanCreate(acc.canCreate !== false);
      })
      // No access to the module (or it is unreachable): show nothing rather than a broken card.
      .catch(() => { if (!cancelled) setDeal(undefined); });
    return () => { cancelled = true; };
  }, [app.id]);

  async function add() {
    setAdding(true); setError('');
    try {
      const companies = await fetchCRMPortfolio().catch(() => []);
      const match = companies.find(c => c.companyName.trim().toLowerCase() === app.companyName.trim().toLowerCase());
      const input = { ...emptyDealInput(stages[0] ?? FALLBACK_STAGES[0]), name: app.companyName, applicationId: app.id, companyId: match?.id ?? '' };
      const id = await createDeal(input, { name: currentUser.name, email: currentUser.email });
      navigate(`/deal-flow/${id}`);
    } catch (err) {
      if (err instanceof DuplicateDealError) { navigate(`/deal-flow/${err.dealId}`); return; }
      setError(isDealPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.actionFailed);
      setAdding(false);
    }
  }

  if (deal === undefined) return null;
  if (!deal && (!SCREENED.has(app.status) || !canCreate)) return null;

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center"><GitPullRequestArrow size={14} /></span>
        <h3 className="text-sm font-semibold text-gray-900">{t.appCardTitle}</h3>
      </div>
      {deal ? (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-gray-500 min-w-0 flex-wrap">
            {t.appCardInPipeline}
            <StageBadge stage={deal.stage} stages={stages} />
          </div>
          <Link to={`/deal-flow/${deal.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline whitespace-nowrap">
            {t.appCardView} <ArrowRight size={12} />
          </Link>
        </div>
      ) : (
        <>
          <p className="text-xs text-gray-500 mb-3">{t.appCardNotYet}</p>
          {error && <p role="alert" className="text-xs text-red-600 mb-2">{error}</p>}
          <Button variant="primary" size="sm" onClick={() => void add()} disabled={adding}>
            {adding ? <Loader2 size={13} className="mr-1.5 animate-spin" /> : <Plus size={13} className="mr-1.5" />}
            {adding ? t.appCardAdding : t.appCardAdd}
          </Button>
        </>
      )}
    </div>
  );
}
