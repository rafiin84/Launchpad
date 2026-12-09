import { useState } from 'react';
import { Star } from 'lucide-react';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';
import { cn } from '../../lib/cn';
import { RECOMMENDATIONS, evaluationScore, type Evaluation, type Recommendation } from '../../lib/dealPipeline';
import { formatDate } from '../../lib/portfolioFormat';
import { Notice, type DealText } from './dealUi';
import { label } from './dealHelpers';

const REC_STYLES: Record<string, string> = {
  strong_yes: 'bg-emerald-600 text-white border-emerald-600',
  yes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  neutral: 'bg-gray-100 text-gray-700 border-gray-200',
  no: 'bg-rose-50 text-rose-700 border-rose-200',
  strong_no: 'bg-rose-600 text-white border-rose-600',
};

export default function EvaluationTab({
  evaluation, canEdit, t, locale, onSave,
}: {
  evaluation: Evaluation;
  canEdit: boolean;
  t: DealText;
  locale: string;
  onSave: (e: Evaluation) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState<Evaluation>(evaluation);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const score = evaluationScore(draft);
  // Who/when are stamped on save, so they don't count as an edit.
  const content = (e: Evaluation) => JSON.stringify([e.criteria, e.recommendation, e.strengths, e.risks, e.summary]);
  const dirty = content(draft) !== content(evaluation);

  const setCriterion = (key: string, patch: { score?: number | null; notes?: string }) =>
    setDraft(prev => ({ ...prev, criteria: prev.criteria.map(c => (c.key === key ? { ...c, ...patch } : c)) }));

  async function save() {
    setSaving(true); setNotice(null);
    const err = await onSave(draft);
    setSaving(false);
    setNotice(err ? { ok: false, message: err } : { ok: true, message: t.evalSaved });
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <section className="xl:col-span-2 bg-white border border-gray-100 rounded-2xl p-5">
        <p className="text-xs text-gray-500 mb-4">{t.evalIntro}</p>
        <ul className="divide-y divide-gray-50">
          {draft.criteria.map(c => (
            <li key={c.key} className="py-3 grid grid-cols-1 sm:grid-cols-[10rem_auto_1fr] gap-2 sm:gap-4 sm:items-center">
              <p className="text-sm font-medium text-gray-800">{label(t.criteria, c.key)}</p>
              <div className="flex items-center gap-0.5" role="radiogroup" aria-label={label(t.criteria, c.key)}>
                {[1, 2, 3, 4, 5].map(n => (
                  <button key={n} type="button" role="radio" aria-checked={c.score === n} aria-label={`${n}`} disabled={!canEdit}
                    onClick={() => setCriterion(c.key, { score: c.score === n ? null : n })}
                    className="p-0.5 disabled:cursor-default">
                    <Star size={18} className={cn(c.score !== null && n <= c.score ? 'fill-amber-400 text-amber-400' : 'text-gray-200')} />
                  </button>
                ))}
              </div>
              <input value={c.notes} onChange={e => setCriterion(c.key, { notes: e.target.value })} disabled={!canEdit}
                placeholder={t.evalNotes} aria-label={`${label(t.criteria, c.key)} — ${t.evalNotes}`}
                className="w-full text-sm bg-gray-50 border border-transparent focus:bg-white focus:border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none disabled:text-gray-600" />
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <Textarea label={t.strengths} value={draft.strengths} rows={3} disabled={!canEdit} onChange={e => setDraft(p => ({ ...p, strengths: e.target.value }))} />
          <Textarea label={t.risks} value={draft.risks} rows={3} disabled={!canEdit} onChange={e => setDraft(p => ({ ...p, risks: e.target.value }))} />
        </div>
        <div className="mt-4">
          <Textarea label={t.evalSummary} value={draft.summary} rows={3} disabled={!canEdit} onChange={e => setDraft(p => ({ ...p, summary: e.target.value }))} />
        </div>
      </section>

      <div className="space-y-5">
        <section className="bg-white border border-gray-100 rounded-2xl p-5">
          <p className="text-[11px] text-gray-400">{t.evalAverage}</p>
          <p className="text-3xl font-bold text-gray-900 tabular-nums mt-1">
            {score.average === null ? '—' : score.average.toFixed(1)}<span className="text-base font-medium text-gray-400"> / 5</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {score.scored === 0 ? t.evalNoScore : t.evalScored.replace('{n}', String(score.scored)).replace('{total}', String(draft.criteria.length))}
          </p>
          {score.average !== null && (
            <div className="h-2 bg-gray-100 rounded-full mt-3 overflow-hidden">
              <div className="h-full bg-amber-300 rounded-full" style={{ width: `${(score.average / 5) * 100}%` }} />
            </div>
          )}
        </section>

        <section className="bg-white border border-gray-100 rounded-2xl p-5">
          <p className="text-sm font-semibold text-gray-900 mb-3">{t.recommendation}</p>
          <div className="flex flex-wrap gap-2">
            {RECOMMENDATIONS.map(r => (
              <button key={r} type="button" disabled={!canEdit} aria-pressed={draft.recommendation === r}
                onClick={() => setDraft(p => ({ ...p, recommendation: (p.recommendation === r ? '' : r) as Recommendation }))}
                className={cn('px-3 py-1.5 rounded-full border text-xs font-medium transition-colors disabled:cursor-default',
                  draft.recommendation === r ? REC_STYLES[r] : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50')}>
                {label(t.recommendations, r)}
              </button>
            ))}
          </div>
          {!draft.recommendation && <p className="text-xs text-gray-400 mt-2">{t.noRecommendation}</p>}
        </section>

        {evaluation.updatedAt && (
          <p className="text-[11px] text-gray-400 px-1">
            {t.lastUpdatedBy.replace('{name}', evaluation.updatedBy || '—').replace('{date}', formatDate(evaluation.updatedAt, locale))}
          </p>
        )}
        <Notice notice={notice} />
        {canEdit && (
          <Button variant="primary" onClick={() => void save()} disabled={saving || !dirty} className="w-full">
            {saving ? t.saving : t.saveEvaluation}
          </Button>
        )}
      </div>
    </div>
  );
}
