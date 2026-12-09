import { useMemo } from 'react';
import { Globe, MapPin, Building2, Calendar, Users, Tag, ExternalLink, Layers, Sparkles, Wallet, Package, Target, Lightbulb, Shield, Info } from 'lucide-react';
import FounderProfile from './FounderProfile';
import FounderReportedProfile from './FounderReportedProfile';
import { CARD, CardHead, InfoRow, StoryBlock } from './companyUi';
import { cn } from '../../lib/cn';
import type { CRMPortfolioRecord } from '../../services/crmPortfolio';
import type { CompanyData } from '../../services/companyProfile';
import { amountsOf, type InvestmentRecord } from '../../services/crmInvestments';
import { formatAmount, roundRank } from '../../lib/investmentCalc';
import { formatDate } from '../../lib/portfolioFormat';
import { optionLabel, type PortfolioOptions } from '../../lib/usePortfolioOptions';
import type { TranslationKeys } from '../../i18n';

type T = TranslationKeys['companyDetail'];

export default function OverviewTab({
  record, founderData, investments, options, founderPhotoUrl, locale, t,
}: {
  record: CRMPortfolioRecord;
  /** The founder's own profile (read from CRM), if they have one. */
  founderData: CompanyData | null;
  /** This company's investment records (already limited to the company). */
  investments: InvestmentRecord[];
  options: PortfolioOptions;
  founderPhotoUrl: string;
  locale: string;
  t: T;
}) {
  const tags = record.tags ? record.tags.split(',').map(x => x.trim()).filter(Boolean) : [];
  const rounds = useMemo(() => [...investments].sort((a, b) => roundRank(a.round) - roundRank(b.round) || a.investmentDate.localeCompare(b.investmentDate)), [investments]);
  // The company record holds one investment, with no currency of its own — shown in $, as on the dashboard.
  const plain = (n: string) => (n && Number(n) ? `$${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(Number(n))}` : '—');
  const th = 'px-4 py-3 font-medium whitespace-nowrap';
  const td = 'px-4 py-3 whitespace-nowrap';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <div className="lg:col-span-8 space-y-4 min-w-0">
        <section className={cn(CARD, 'p-5 sm:p-6')}>
          <CardHead icon={Building2} title={t.ovAbout} sub={record.shortDescription || undefined} />
          <div className="mt-4">
            {record.fullDescription
              ? <p className="text-[13px] text-gray-700 leading-relaxed whitespace-pre-line">{record.fullDescription}</p>
              : <p className="text-[13px] text-gray-400">{record.shortDescription ? '' : t.notProvided}</p>}
          </div>
        </section>

        {/* Company details are kept on the founder's Founder Companies record — one place, no copy on the investor record. */}
        <section className={cn(CARD, 'overflow-hidden')}>
          <div className="px-5 sm:px-6 pt-5 pb-4 bg-gradient-to-r from-teal-50/80 to-transparent">
            <CardHead icon={Sparkles} tone="bg-white text-teal-600 ring-1 ring-teal-100" title={t.sectionProfile}
              sub={founderData ? t.reportedByFounder : undefined} />
          </div>
          <div className="px-5 sm:px-6 pb-6 pt-2">
            {!founderData ? (
              <p className="text-sm text-gray-500 rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-4 py-3">{t.noFounderProfile}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <StoryBlock icon={Wallet} label={t.ovBusinessModel} text={founderData.revenueModel} empty={t.notProvided} />
                <StoryBlock icon={Package} label={t.ovProducts} text={founderData.productDescription} empty={t.notProvided} />
                <StoryBlock icon={Target} label={t.ovProblem} text={founderData.problemStatement} empty={t.notProvided} />
                <StoryBlock icon={Lightbulb} label={t.ovSolution} text={founderData.solution} empty={t.notProvided} />
                <StoryBlock icon={Globe} label={t.ovTargetMarket} text={founderData.targetMarket} empty={t.notProvided} />
                <StoryBlock icon={Shield} label={t.ovCompetitive} empty={t.notProvided}
                  text={[founderData.keyCompetitors, founderData.differentiator].filter(Boolean).join('\n')} />
                <StoryBlock wide icon={Users} label={t.ovTeamInfo} empty={t.notProvided}
                  text={[founderData.teamInformation, founderData.founderNames, founderData.openRoles && `${founderData.openRoles} open roles`,
                    (founderData.teamSize || record.teamSize) && `${t.ovTeamSize}: ${founderData.teamSize || record.teamSize}`].filter(Boolean).join('\n')} />
              </div>
            )}
          </div>
        </section>

        <section className={cn(CARD, 'p-5 sm:p-6')}>
          <CardHead icon={Layers} tone="bg-sky-50 text-sky-600" title={t.ovFunding}
            sub={rounds.length ? undefined : Number(record.investmentAmount) > 0 ? t.fhRecorded : undefined} />
          <div className="mt-4">
            {rounds.length > 0 || Number(record.investmentAmount) > 0 ? (
              <div className="overflow-x-auto rounded-2xl ring-1 ring-gray-100">
                <table className="w-full text-sm min-w-[36rem]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-gray-400 bg-gray-50/70">
                      {(rounds.length ? [t.fhRound, t.fhDate, t.fhInstrument, t.fhAmount, t.fhValuation, t.fhStatus] : [t.fhRound, t.fhDate, t.fhAmount, t.sumPreMoney])
                        .map(h => <th key={h} scope="col" className={th}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rounds.length > 0 ? rounds.map(r => (
                      <tr key={r.id} className="border-t border-gray-50">
                        <td className={cn(td, 'font-semibold text-gray-900')}>{r.round || '—'}</td>
                        <td className={cn(td, 'text-gray-600')}>{formatDate(r.investmentDate, locale)}</td>
                        <td className={cn(td, 'text-gray-600')}>{r.instrument || '—'}</td>
                        <td className={cn(td, 'tabular-nums font-semibold text-gray-900')}>{formatAmount(amountsOf(r).funded, r.currency, locale)}</td>
                        <td className={cn(td, 'tabular-nums text-gray-700')}>{formatAmount(r.postMoney, r.currency, locale)}</td>
                        <td className={td}>{r.status ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-100">{r.status}</span> : '—'}</td>
                      </tr>
                    )) : (
                      <tr className="border-t border-gray-50">
                        <td className={cn(td, 'font-semibold text-gray-900')}>{record.stage ? optionLabel(options.stage, record.stage) : '—'}</td>
                        <td className={cn(td, 'text-gray-600')}>{formatDate(record.investmentDate, locale)}</td>
                        <td className={cn(td, 'tabular-nums font-semibold text-gray-900')}>{plain(record.investmentAmount)}</td>
                        <td className={cn(td, 'tabular-nums text-gray-700')}>{plain(record.preMoneyValuation)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm text-gray-500 rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-4 py-3">{t.fhEmpty}</p>}
          </div>
        </section>

        <FounderReportedProfile founderEmail={record.founderEmail || ''} />
      </div>

      <div className="lg:col-span-4 space-y-4 min-w-0 order-first lg:order-none">
        <FounderProfile founderEmail={record.founderEmail || ''} photoUrl={founderPhotoUrl} title={t.ovFounderInfo}
          fallback={{ name: record.founderName || '', email: record.founderEmail || '', phone: record.founderPhone || '', linkedin: record.founderLinkedin || '' }} />

        <section className={cn(CARD, 'p-5')}>
          <CardHead icon={Info} tone="bg-sky-50 text-sky-600" title={t.ovCompanyInfo} />
          <div className="mt-3">
            {record.website && (
              <InfoRow icon={Globe} label={t.ovWebsite}>
                <a href={record.website.startsWith('http') ? record.website : `https://${record.website}`} target="_blank" rel="noopener noreferrer"
                  className="text-teal-700 font-medium hover:underline inline-flex items-center gap-1 break-all">{record.website.replace(/^https?:\/\/(www\.)?/, '')}<ExternalLink size={10} /></a>
              </InfoRow>
            )}
            {record.location && <InfoRow icon={MapPin} label={t.ovLocation}>{record.location}</InfoRow>}
            {record.industry && <InfoRow icon={Building2} label={t.ovIndustry}>{optionLabel(options.industry, record.industry)}</InfoRow>}
            {record.stage && <InfoRow icon={Layers} label={t.ovStage}>{optionLabel(options.stage, record.stage)}</InfoRow>}
            {record.foundedYear && <InfoRow icon={Calendar} label={t.ovFounded}>{record.foundedYear}</InfoRow>}
            {record.teamSize && <InfoRow icon={Users} label={t.ovTeamSize}>{record.teamSize}</InfoRow>}
            {tags.length > 0 && (
              <InfoRow icon={Tag} label={t.ovTags}>
                <div className="flex flex-wrap gap-1.5 mt-1">{tags.map(x => <span key={x} className="text-[11px] font-medium bg-teal-50 text-teal-700 ring-1 ring-teal-100 px-2.5 py-0.5 rounded-full">{x}</span>)}</div>
              </InfoRow>
            )}
            {!record.website && !record.location && !record.industry && !record.stage && !record.foundedYear && !record.teamSize && tags.length === 0 && (
              <p className="text-sm text-gray-400">{t.notProvided}</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
