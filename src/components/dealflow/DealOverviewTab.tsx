import { Link } from 'react-router-dom';
import { Building2, ExternalLink, Inbox, Link2 } from 'lucide-react';
import type { PipelineDeal } from '../../services/crmDealPipeline';
import type { CRMPortfolioRecord } from '../../services/crmPortfolio';
import { getPipelineState, type InvestmentApplication } from '../../services/investmentApplications';
import { ddProgress, evaluationScore, weightedAmount } from '../../lib/dealPipeline';
import { formatAmount } from '../../lib/investmentCalc';
import { formatDate } from '../../lib/portfolioFormat';
import DealCommitteeCard from '../committee/DealCommitteeCard';
import { Field, NextAction, type DealText } from './dealUi';
import { label } from './dealHelpers';

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="bg-white border border-gray-100 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function DealOverviewTab({
  deal, application, applicationError, company, t, locale,
}: {
  deal: PipelineDeal;
  application: InvestmentApplication | null;
  applicationError: boolean;
  company: CRMPortfolioRecord | null;
  t: DealText;
  locale: string;
}) {
  const evalScore = evaluationScore(deal.evaluation);
  const dd = ddProgress(deal.dueDiligence);
  const weighted = weightedAmount(deal.expectedAmount, deal.probability);
  const levels = application ? getPipelineState(application).ledger.levels.filter(l => !l.synthesized || l.comment) : [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <div className="xl:col-span-2 space-y-5">
        <Card title={t.dealSummary}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-4 mb-4">
            <Field label={t.colAmount}>
              {formatAmount(deal.expectedAmount, deal.currency, locale)}
              {weighted !== null && <span className="block text-[11px] font-normal text-gray-400">{t.weighted}: {formatAmount(weighted, deal.currency, locale)}</span>}
            </Field>
            <Field label={t.colProbability}>{deal.probability === null ? '—' : `${deal.probability}%`}</Field>
            <Field label={t.colClose}>{formatDate(deal.expectedCloseDate, locale)}</Field>
            <Field label={t.colSource}>{deal.source || '—'}</Field>
            <Field label={t.tabEvaluation}>{evalScore.average === null ? t.evalNoScore : `${evalScore.average.toFixed(1)} / 5`}</Field>
            <Field label={t.tabDiligence}>{dd.pct === null ? '—' : `${dd.pct}%`}{dd.issues > 0 && <span className="block text-[11px] font-normal text-red-500">{t.ddIssues.replace('{n}', String(dd.issues))}</span>}</Field>
            <Field label={t.fRound}>{deal.round || '—'}</Field>
            <Field label={t.fInstrument}>{deal.instrument || '—'}</Field>
          </div>
          <div className="border-t border-gray-50 pt-4">
            <p className="text-[11px] text-gray-400 mb-1">{t.colNextAction}</p>
            <NextAction action={deal.nextAction} date={deal.nextActionDate} stage={deal.stage} t={t} locale={locale} />
          </div>
          {deal.passReason && <p className="text-xs text-gray-500 mt-4">{t.passReason}: <span className="font-medium text-gray-700">{deal.passReason}</span></p>}
        </Card>

        <Card title={t.fThesis}>
          {deal.thesis
            ? <p className="text-sm text-gray-700 whitespace-pre-line break-words">{deal.thesis}</p>
            : <p className="text-sm text-gray-400">{t.thesisEmpty}</p>}
        </Card>

        {application && (
          <Card title={t.fromApplication}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4">
              <Field label={t.founder}>{application.founderName || '—'}{application.founderEmail && <span className="block text-[11px] font-normal text-gray-400 truncate">{application.founderEmail}</span>}</Field>
              <Field label={t.industry}>{application.companyIndustry || '—'}</Field>
              <Field label={t.companyStage}>{application.companyStage || '—'}</Field>
              <Field label={t.location}>{application.companyLocation || '—'}</Field>
              <Field label={t.fundingAsk}>{application.fundingAsk || '—'}</Field>
              <Field label={t.currentValuation}>{application.currentValuation || '—'}</Field>
              <Field label={t.equityOffered}>{application.equityOffered || '—'}</Field>
              {application.companyWebsite && (
                <Field label={t.website}>
                  <a href={/^https?:\/\//.test(application.companyWebsite) ? application.companyWebsite : `https://${application.companyWebsite}`}
                    target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline break-all">{application.companyWebsite}</a>
                </Field>
              )}
            </div>
            {([[t.problem, application.problemStatement], [t.solution, application.solution], [t.businessModel, application.businessModel]] as const)
              .filter(([, v]) => v).map(([l, v]) => (
                <div key={l} className="mt-4">
                  <p className="text-[11px] text-gray-400 mb-0.5">{l}</p>
                  <p className="text-sm text-gray-700 whitespace-pre-line break-words line-clamp-6">{v}</p>
                </div>
              ))}
          </Card>
        )}
      </div>

      <div className="space-y-5">
        <Card title={t.sectionOrigin}>
          <p className="text-[11px] text-gray-400 mb-3 flex items-start gap-1.5"><Link2 size={12} className="mt-0.5 flex-shrink-0" /> {t.linkedNote}</p>
          <div className="space-y-3">
            <div className="flex items-center gap-3 border border-gray-100 rounded-xl px-3 py-2.5">
              <span className="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0"><Inbox size={15} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-gray-400">{t.colApplication}</p>
                <p className="text-sm font-medium text-gray-900 truncate">{deal.applicationId ? (application?.companyName || deal.applicationName || '—') : t.noApplication}</p>
                {applicationError && <p className="text-[11px] text-red-500">{t.applicationUnavailable}</p>}
              </div>
              {deal.applicationId && (
                <Link to={`/applications/${deal.applicationId}`} aria-label={t.openApplication} className="text-gray-400 hover:text-indigo-600"><ExternalLink size={14} /></Link>
              )}
            </div>
            <div className="flex items-center gap-3 border border-gray-100 rounded-xl px-3 py-2.5">
              <span className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center flex-shrink-0"><Building2 size={15} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-gray-400">{t.colCompany}</p>
                <p className="text-sm font-medium text-gray-900 truncate">{deal.companyId ? (company?.companyName || deal.companyName || '—') : t.noCompany}</p>
                {company && <p className="text-[11px] text-gray-400 truncate">{[company.industry, company.stage, company.location].filter(Boolean).join(' · ')}</p>}
              </div>
              {deal.companyId && (
                <Link to={`/portfolio/${deal.companyId}`} aria-label={t.openCompany} className="text-gray-400 hover:text-indigo-600"><ExternalLink size={14} /></Link>
              )}
            </div>
          </div>
        </Card>

        <DealCommitteeCard dealId={deal.id} />

        {levels.length > 0 && (
          <Card title={t.screening}>
            <ol className="space-y-3">
              {levels.map(l => (
                <li key={l.level} className="text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-gray-800">{t.screeningLevel.replace('{n}', String(l.level))}</span>
                    {typeof l.score === 'number' && <span className="text-gray-500">{t.screeningScore.replace('{n}', String(l.score))}</span>}
                  </div>
                  <p className="text-gray-400">{[l.reviewer, formatDate(l.reviewedAt, locale)].filter(v => v && v !== '—').join(' · ')}</p>
                  {l.comment && <p className="text-gray-600 mt-0.5 whitespace-pre-line break-words">{l.comment}</p>}
                </li>
              ))}
            </ol>
          </Card>
        )}

        <Card title={t.sectionTerms}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Field label={t.fPreMoney}>{formatAmount(deal.preMoney, deal.currency, locale)}</Field>
            <Field label={t.fTargetOwnership}>{deal.targetOwnership === null ? '—' : `${deal.targetOwnership}%`}</Field>
            <Field label={t.fLeadInvestor}>{deal.leadInvestor || '—'}</Field>
            <Field label={t.colPriority}>{label(t.priorities, deal.priority)}</Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
