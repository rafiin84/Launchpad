import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, Landmark } from 'lucide-react';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import type { PipelineDeal } from '../../services/crmDealPipeline';
import { fetchInvestments, type InvestmentRecord } from '../../services/crmInvestments';
import { WON_STAGE, impliedTerms, weightedAmount } from '../../lib/dealPipeline';
import { formatAmount, formatAmountFull } from '../../lib/investmentCalc';
import { formatDate } from '../../lib/portfolioFormat';
import { Field, Notice, type DealText } from './dealUi';

export default function InvestmentTab({
  deal, canEdit, t, locale, onLink,
}: {
  deal: PipelineDeal;
  canEdit: boolean;
  t: DealText;
  locale: string;
  onLink: (investmentId: string | null) => Promise<string | null>;
}) {
  const [investments, setInvestments] = useState<InvestmentRecord[] | null>(null);
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchInvestments().then(list => { if (!cancelled) setInvestments(list); }).catch(() => { if (!cancelled) setInvestments([]); });
    return () => { cancelled = true; };
  }, []);

  const money = (n: number | null) => formatAmountFull(n, deal.currency, locale);
  const implied = impliedTerms(deal.expectedAmount, deal.preMoney);
  const weighted = weightedAmount(deal.expectedAmount, deal.probability);
  const linked = investments?.find(i => i.id === deal.investmentId) ?? null;
  // Offer this company's investment records; with no company linked, offer them all.
  const candidates = useMemo(
    () => (investments ?? []).filter(i => !deal.companyId || i.companyId === deal.companyId),
    [investments, deal.companyId],
  );

  async function link(id: string | null) {
    setSaving(true); setNotice(null);
    const err = await onLink(id);
    setSaving(false);
    setNotice(err ? { ok: false, message: err } : { ok: true, message: t.linkSaved });
    if (!err) setChoice('');
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <section className="xl:col-span-2 bg-white border border-gray-100 rounded-2xl p-5">
        <p className="text-xs text-gray-500 mb-4">{t.invIntro}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4">
          <Field label={t.fRound}>{deal.round || '—'}</Field>
          <Field label={t.fInstrument}>{deal.instrument || '—'}</Field>
          <Field label={t.fCurrency}>{deal.currency || '—'}</Field>
          <Field label={t.fAmount}>{money(deal.expectedAmount)}</Field>
          <Field label={t.fProbability}>{deal.probability === null ? '—' : `${deal.probability}%`}</Field>
          <Field label={t.weighted}>{weighted === null ? '—' : money(weighted)}</Field>
          <Field label={t.fPreMoney}>{money(deal.preMoney)}</Field>
          <Field label={t.fTargetOwnership}>{deal.targetOwnership === null ? '—' : `${deal.targetOwnership}%`}</Field>
          <Field label={t.fTermSheetDate}>{formatDate(deal.termSheetDate, locale)}</Field>
          <Field label={t.fClose}>{formatDate(deal.expectedCloseDate, locale)}</Field>
          <Field label={t.fLeadInvestor}>{deal.leadInvestor || '—'}</Field>
          <Field label={t.fCoInvestors}>{deal.coInvestors || '—'}</Field>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 px-4 py-3">
            <p className="text-[11px] text-indigo-500">{t.impliedPost}</p>
            <p className="text-lg font-bold text-gray-900 tabular-nums">{implied.postMoney === null ? '—' : formatAmount(implied.postMoney, deal.currency, locale)}</p>
          </div>
          <div className="rounded-xl bg-violet-50/60 border border-violet-100 px-4 py-3">
            <p className="text-[11px] text-violet-500">{t.impliedOwnership}</p>
            <p className="text-lg font-bold text-gray-900 tabular-nums">{implied.ownershipPct === null ? '—' : `${implied.ownershipPct.toFixed(2)}%`}</p>
          </div>
        </div>
        <p className="text-[11px] text-gray-400 mt-2">{t.impliedNote}</p>
      </section>

      <section className="bg-white border border-gray-100 rounded-2xl p-5 space-y-3 self-start">
        <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Landmark size={15} className="text-gray-400" /> {t.investmentRecord}</h3>
        {deal.stage === WON_STAGE && !deal.investmentId && (
          <p className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
            <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" /> {t.investedNoRecord}
          </p>
        )}
        {deal.investmentId ? (
          <div className="border border-gray-100 rounded-xl px-3 py-2.5">
            <p className="text-sm font-medium text-gray-900">{linked?.reference || deal.investmentName || '—'}</p>
            {linked && <p className="text-[11px] text-gray-400">{[linked.companyName, linked.round, linked.status].filter(Boolean).join(' · ')}</p>}
            <div className="flex gap-3 mt-2">
              <Link to="/investments" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">{t.openInvestments} <ExternalLink size={11} /></Link>
              {canEdit && <button onClick={() => void link(null)} disabled={saving} className="text-xs text-gray-500 hover:text-red-600">{t.unlink}</button>}
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500">{t.noInvestmentRecord}</p>
        )}
        {canEdit && investments !== null && (
          candidates.length === 0 ? (
            <p className="text-xs text-gray-400">{t.noInvestmentsForCompany}</p>
          ) : (
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <Select value={choice} onChange={e => setChoice(e.target.value)} aria-label={t.chooseInvestment} placeholder={t.chooseInvestment}
                  options={candidates.filter(i => i.id !== deal.investmentId).map(i => ({ value: i.id, label: `${i.companyName || '—'} · ${i.reference}${i.round ? ` · ${i.round}` : ''}` }))} />
              </div>
              <Button variant="outline" onClick={() => void link(choice)} disabled={!choice || saving}>{t.linkInvestment}</Button>
            </div>
          )
        )}
        <Notice notice={notice} />
      </section>
    </div>
  );
}
