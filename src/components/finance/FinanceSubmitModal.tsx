import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, MessageSquareQuote, Sparkles } from 'lucide-react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import {
  METRIC_GROUPS, activeMetrics, bigChanges, compareReports, emptyMetricInput, groupByPeriod, latestPerPeriod, metricInputFrom,
  nextVersion, periodBounds, periodKey, periodLabel, periodsPerYear, previousPeriod, suggestArr, suggestGrowth,
  suggestNetProfit, suggestRunway, toMetrics, validateMetrics, STATUS,
  type FinanceReport, type Frequency, type Metrics, type MetricErrors, type MetricInput, type MetricKey,
} from '../../lib/financeReports';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { formatMetric, metricHint, metricLabel, type FinText } from './financeText';
import {
  emptyStatements, hasStatements, metricsFromStatements, statementInputFrom, toStatementValues, validateStatementInput,
  type FinancialStatements, type StatementInput,
} from '../../lib/financeStatements';
import StatementsEditor from './StatementsEditor';
import FinancialStatementsTable from './FinancialStatementsTable';
import type { StText } from './statementsFormat';

export interface SubmitValues {
  frequency: Frequency; year: number; number: number; currency: string; metrics: Metrics; notes: string;
  /** The period's statements (null = none given). */
  statements: FinancialStatements | null;
  /** Documents to attach to the version. */
  files: File[];
}

const GROUP_LABEL: Record<(typeof METRIC_GROUPS)[number]['id'], keyof FinText> = {
  revenue: 'groupRevenue', profit: 'groupProfit', cash: 'groupCash', growth: 'groupGrowth', team: 'groupTeam',
};
const GROUP_TINT: Record<(typeof METRIC_GROUPS)[number]['id'], string> = {
  revenue: 'bg-emerald-300', profit: 'bg-amber-300', cash: 'bg-sky-300', growth: 'bg-violet-300', team: 'bg-rose-300',
};

/**
 * The founder's report editor. Two steps: fill in the agreed metrics (grouped,
 * with one-click values worked out from what they already typed or reported),
 * then check a summary before submitting — a submitted version is locked, so
 * the check step is where a typo gets caught. Saving a draft skips the check.
 */
export default function FinanceSubmitModal({
  frequencies, currencies, existing, initial, agreed, today, locale, saving, error, t, st, onSave, onClose, allowDraft = true,
}: {
  frequencies: Frequency[];
  currencies: string[];
  /** Every report this founder has, all versions — used to prefill and to number the new version. */
  existing: FinanceReport[];
  initial: { frequency: Frequency; year: number; number: number };
  /** The metrics this company agreed to report (null = the standard set). Only these are captured. */
  agreed: MetricKey[] | null;
  today: string;
  locale: string;
  saving: boolean;
  error: string;
  t: FinText;
  st: StText;
  onSave: (values: SubmitValues, asDraft: boolean) => void;
  onClose: () => void;
  /** false for an investor: what they enter is always a submitted version. */
  allowDraft?: boolean;
}) {
  const [frequency, setFrequency] = useState<Frequency>(initial.frequency);
  const [year, setYear] = useState(initial.year);
  const [number, setNumber] = useState(initial.number);
  const [currency, setCurrency] = useState(() => existing[0]?.currency || currencies[0] || '');
  const [metrics, setMetrics] = useState<MetricInput>(() => prefill(existing, initial.frequency, initial.year, initial.number));
  const [notes, setNotes] = useState(() => draftOf(existing, initial.frequency, initial.year, initial.number)?.founderNotes ?? '');
  const [errors, setErrors] = useState<MetricErrors>({});
  const [periodError, setPeriodError] = useState(false);
  const [stInput, setStInput] = useState<StatementInput>(() => statementInputFrom(versionOf(existing, initial.frequency, initial.year, initial.number)?.statements));
  const [docNames, setDocNames] = useState<string[]>(() => draftOf(existing, initial.frequency, initial.year, initial.number)?.statements?.documentNames ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [stErrors, setStErrors] = useState<Record<string, 'number' | 'negative'>>({});
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [dirty, setDirty] = useState(false);

  const thisYear = Number(today.slice(0, 4));
  const years = useMemo(() => Array.from({ length: 6 }, (_, i) => thisYear - i), [thisYear]);
  const versions = useMemo(() => groupByPeriod(existing).get(periodKey({ frequency, year, number })) ?? [], [existing, frequency, year, number]);
  const sent = versions.filter(v => v.status !== STATUS.draft);
  const latest = useMemo(() => latestPerPeriod(existing.filter(r => r.status !== STATUS.draft)), [existing]);
  const version = versions.find(v => v.status === STATUS.draft)?.version ?? nextVersion(versions);
  const feedback = sent[0]?.status === STATUS.needsChanges ? sent[0] : null;

  const prior = previousPeriod(frequency, year, number);
  const previousReport = latest.find(r => r.frequency === frequency && r.year === prior.year && r.number === prior.number);

  function repick(f: Frequency, y: number, n: number) {
    setFrequency(f); setYear(y); setNumber(n); setPeriodError(false);
    setMetrics(prefill(existing, f, y, n)); setNotes(draftOf(existing, f, y, n)?.founderNotes ?? ''); setErrors({});
    setStInput(statementInputFrom(versionOf(existing, f, y, n)?.statements)); setStErrors({}); setFiles([]);
    setDocNames(draftOf(existing, f, y, n)?.statements?.documentNames ?? []);
  }
  const setValue = (key: MetricKey, value: string) => {
    setMetrics(m => ({ ...m, [key]: value }));
    setDirty(true);
    if (errors[key]) setErrors(er => ({ ...er, [key]: undefined }));
  };

  const active = activeMetrics(agreed);
  const defOf = (k: MetricKey) => active.find(m => m.key === k)!;
  const groups = METRIC_GROUPS.map(g => ({ ...g, keys: g.keys.filter(k => active.some(m => m.key === k)) })).filter(g => g.keys.length > 0);
  const parsed = toMetrics(metrics, agreed);
  const growth = suggestGrowth(latest, frequency, year, number, parsed.revenue);
  const suggestions: Partial<Record<MetricKey, { value: number; text: keyof FinText }>> = {};
  const add = (k: MetricKey, v: number | null, text: keyof FinText) => { if (v !== null && metrics[k].trim() === '') suggestions[k] = { value: v, text }; };
  add('netProfit', suggestNetProfit(parsed.revenue, parsed.expenses), 'calcNet');
  add('runway', suggestRunway(parsed.cash, parsed.burn), 'calcRunway');
  add('arr', suggestArr(parsed.mrr), 'calcArr');
  add('mom', growth.mom === null ? null : Math.round(growth.mom * 100) / 100, 'calcGrowth');
  add('yoy', growth.yoy === null ? null : Math.round(growth.yoy * 100) / 100, 'calcGrowth');

  const flagged = new Set(bigChanges(parsed, previousReport));
  const changeOf = (k: MetricKey) => (previousReport ? compareReports(previousReport, parsed).find(d => d.key === k)?.pct ?? null : null);

  function check(asDraft: boolean): boolean {
    const se = validateStatementInput(stInput);
    setStErrors(se);
    if (Object.keys(se).length) return false;
    if (!asDraft) {
      const next = validateMetrics(metrics, agreed);
      setErrors(next);
      if (periodBounds(frequency, year, number).start > today) { setPeriodError(true); return false; }
      return Object.keys(next).length === 0;
    }
    // A draft may be incomplete, but whatever is entered must still be a number.
    const next = Object.fromEntries(Object.entries(validateMetrics(metrics, agreed)).filter(([, v]) => v !== 'required')) as MetricErrors;
    setErrors(next);
    return Object.keys(next).length === 0;
  }
  const statements: FinancialStatements = { ...emptyStatements(), source: docNames.length ? 'document' : 'manual', documentNames: docNames, values: toStatementValues(stInput) };
  const save = (asDraft: boolean) => onSave({
    frequency, year, number, currency, metrics: toMetrics(metrics, agreed), notes,
    statements: hasStatements(statements) ? statements : null, files,
  }, asDraft);
  /** Key metrics still empty that the statements answer (revenue, expenses, net profit, cash). */
  function fillFromStatements(): number {
    const from = metricsFromStatements(statements.values);
    let n = 0;
    const next = { ...metrics };
    for (const k of ['revenue', 'expenses', 'netProfit', 'cash'] as const) {
      const v = from[k];
      if (v !== null && next[k].trim() === '' && active.some(m => m.key === k)) { next[k] = String(v); n++; }
    }
    if (n) { setMetrics(next); setDirty(true); setErrors(er => ({ ...er, revenue: undefined, expenses: undefined, netProfit: undefined, cash: undefined })); }
    return n;
  }
  const existingDocs = draftOf(existing, frequency, year, number)?.documents ?? [];
  const close = () => { if (saving) return; if (dirty && !window.confirm(t.discardConfirm)) return; onClose(); };

  const errText = (e?: string) => (e === 'required' ? t.errRequired : e === 'number' ? t.errNumber : e === 'negative' ? t.errNegative : undefined);
  const periodChoices = Array.from({ length: periodsPerYear(frequency) }, (_, i) => i + 1);
  const period = periodLabel(frequency, year, number, locale);
  const prevLabel = previousReport ? periodLabel(frequency, previousReport.year, previousReport.number, locale) : '';
  const pctText = (p: number) => `${p >= 0 ? '+' : ''}${p.toFixed(0)}%`;

  const footer = step === 'edit' ? (
    <>
      <Button type="button" variant="outline" onClick={close} disabled={saving}>{t.cancel}</Button>
      {allowDraft && <Button type="button" variant="outline" onClick={() => { if (check(true)) save(true); }} disabled={saving}>{saving ? t.saving : t.saveDraft}</Button>}
      <Button type="button" variant="primary" onClick={() => { if (check(false)) setStep('review'); }} disabled={saving}>{t.continueToReview}</Button>
    </>
  ) : (
    <>
      <Button type="button" variant="outline" onClick={() => setStep('edit')} disabled={saving}><ArrowLeft size={14} className="mr-1.5" />{t.backToEdit}</Button>
      <Button type="button" variant="primary" onClick={() => save(false)} disabled={saving}>{saving ? t.saving : t.confirmSubmit}</Button>
    </>
  );

  return (
    <ModalFrame title={`${t.formTitle} · ${period}`} onClose={close} wide footer={footer}>
      {error && <div role="alert" className="mb-4 bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}

      <ol className="flex items-center gap-2 mb-5 text-xs font-medium" aria-label={t.formTitle}>
        {[t.metricsTitle, t.reviewStepTitle].map((s, i) => {
          const active = (i === 0 && step === 'edit') || (i === 1 && step === 'review');
          const done = i === 0 && step === 'review';
          return (
            <li key={s} className="flex items-center gap-2">
              {i > 0 && <span className="w-8 h-px bg-gray-200" />}
              <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[11px]',
                active ? 'bg-gray-900 text-white' : done ? 'bg-emerald-100 text-emerald-600' : 'bg-gray-100 text-gray-400')}>
                {done ? <CheckCircle2 size={13} /> : i + 1}
              </span>
              <span className={active ? 'text-gray-900' : 'text-gray-400'}>{s}</span>
            </li>
          );
        })}
      </ol>

      {step === 'edit' ? (
        <form onSubmit={e => { e.preventDefault(); if (check(false)) setStep('review'); }} noValidate className="space-y-5">
          {feedback && (
            <div className="rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50 to-white p-4 flex gap-3">
              <MessageSquareQuote size={18} className="text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-rose-600">{t.revisingNote.replace('{name}', feedback.reviewedBy || '—')}</p>
                <p className="text-sm text-gray-700 mt-1 whitespace-pre-wrap break-words">{feedback.reviewNotes || t.noFeedbackNotes}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Select label={`${t.formFrequency} *`} value={frequency} onChange={e => repick(e.target.value as Frequency, year, 1)}
              options={frequencies.map(f => ({ value: f, label: f }))} />
            <Select label={`${t.formYear} *`} value={String(year)} onChange={e => repick(frequency, Number(e.target.value), number)}
              options={years.map(y => ({ value: String(y), label: String(y) }))} />
            {frequency !== 'Yearly' && (
              <Select label={`${t.formPeriod} *`} value={String(number)} onChange={e => repick(frequency, year, Number(e.target.value))}
                options={periodChoices.map(n => ({ value: String(n), label: periodLabel(frequency, year, n, locale) }))} />
            )}
            <Select label={`${t.formCurrency} *`} value={currency} onChange={e => { setCurrency(e.target.value); setDirty(true); }}
              options={currencies.map(c => ({ value: c, label: c }))} />
          </div>
          {periodError && <p className="text-xs text-red-600">{t.errFuturePeriod}</p>}
          {sent.length > 0 && <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">{t.willBeVersion.replace('{n}', String(version))}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] text-gray-400">{t.requiredNote}</p>
            {agreed && <span className="text-[11px] font-medium text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">{t.agreedInForm.replace('{n}', String(agreed.length))}</span>}
          </div>

          {groups.map(g => (
            <fieldset key={g.id} className="rounded-2xl border border-gray-100 p-4">
              <legend className="px-1.5 -ml-1.5 flex items-center gap-2 text-xs font-semibold text-gray-700">
                <span className={cn('w-2 h-2 rounded-full', GROUP_TINT[g.id])} />{t[GROUP_LABEL[g.id]] as string}
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-1">
                {g.keys.map(k => {
                  const def = defOf(k);
                  const sug = suggestions[k];
                  const pct = flagged.has(k) ? changeOf(k) : null;
                  return (
                    <div key={k}>
                      <Input label={`${metricLabel(t, k)}${def.required ? ' *' : ''}`} type="number" step="any" inputMode="decimal"
                        value={metrics[k]} onChange={e => setValue(k, e.target.value)} error={errText(errors[k])} />
                      <p className="mt-1 text-[11px] text-gray-400">{metricHint(t, k)}</p>
                      {sug && (
                        <button type="button" onClick={() => setValue(k, String(sug.value))}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-full px-2 py-0.5">
                          <Sparkles size={11} />{(t[sug.text] as string).replace('{value}', formatMetric(t, def, sug.value, currency, locale))} · {t.useValue}
                        </button>
                      )}
                      {pct !== null && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700"><AlertTriangle size={11} />{t.bigChange.replace('{pct}', pctText(pct)).replace('{period}', prevLabel)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}

          <StatementsEditor st={st} currency={currency} locale={locale} periodText={period} frequency={frequency} year={year} number={number}
            input={stInput} onChange={next => { setStInput(next); setDirty(true); if (Object.keys(stErrors).length) setStErrors(validateStatementInput(next)); }}
            errors={stErrors} files={files} onFilesChange={next => { setFiles(next); setDirty(true); }} existingDocs={existingDocs}
            onDocumentRead={name => setDocNames(d => (d.includes(name) ? d : [...d, name]))} onFillMetrics={fillFromStatements} />
          {Object.keys(stErrors).length > 0 && <p role="alert" className="text-xs text-red-600">{st.errStatements}</p>}
          {sent.length > 0 && files.length === 0 && existingDocs.length === 0 && sent[0].documents?.length ? <p className="text-[11px] text-gray-400">{st.keptNote}</p> : null}

          <Textarea label={t.formNotes} value={notes} onChange={e => { setNotes(e.target.value); setDirty(true); }} rows={3} />
        </form>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-violet-50 border border-indigo-100 p-4">
            <p className="text-sm font-semibold text-gray-900">{period} · {t.drawerVersion.replace('{n}', String(version))} · {currency}</p>
            <p className="text-xs text-gray-500 mt-1">{t.reviewStepNote.replace('{n}', String(version)).replace('{m}', String(version + 1))}</p>
            {flagged.size > 0 && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 rounded-full px-2.5 py-1">
                <AlertTriangle size={12} />{t.reviewStepWarnings.replace('{n}', String(flagged.size))}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {groups.map(g => (
              <div key={g.id} className="rounded-2xl border border-gray-100 p-4">
                <p className="flex items-center gap-2 text-xs font-semibold text-gray-700 mb-2">
                  <span className={cn('w-2 h-2 rounded-full', GROUP_TINT[g.id])} />{t[GROUP_LABEL[g.id]] as string}
                </p>
                <dl className="space-y-1.5">
                  {g.keys.map(k => {
                    const def = defOf(k);
                    const pct = flagged.has(k) ? changeOf(k) : null;
                    return (
                      <div key={k} className="flex items-baseline justify-between gap-3 text-sm">
                        <dt className="text-gray-500">{metricLabel(t, k)}</dt>
                        <dd className={cn('font-semibold tabular-nums text-right', parsed[k] === null ? 'text-gray-300' : 'text-gray-900')}>
                          {formatMetric(t, def, parsed[k], currency, locale)}
                          {pct !== null && <span className="ml-1.5 text-[11px] font-medium text-amber-600">{pctText(pct)}</span>}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ))}
          </div>
          {hasStatements(statements) && (
            <div className="rounded-2xl border border-gray-100 p-4">
              <p className="text-xs font-semibold text-gray-700 mb-3">{st.sectionTitle}</p>
              <FinancialStatementsTable compact st={st} locale={locale} emptyText=""
                reports={[{ id: 'preview', frequency, year, number, currency, statements } as unknown as FinanceReport]} />
            </div>
          )}
          {(files.length > 0 || existingDocs.length > 0) && (
            <p className="text-xs text-gray-600 bg-gray-50 rounded-xl px-3 py-2"><span className="font-medium">{st.attachTitle}:</span> {[...existingDocs.map(d => d.fileName), ...files.map(f => f.name)].join(', ')}</p>
          )}
          {notes.trim() && <p className="text-xs text-gray-600 bg-gray-50 rounded-xl px-3 py-2 whitespace-pre-wrap"><span className="font-medium">{t.founderNotes}:</span> {notes.trim()}</p>}
          {feedback && <p className="text-[11px] text-gray-400">{t.feedbackTitle}: {feedback.reviewedBy || '—'} · {formatDate(feedback.reviewedOn, locale)}</p>}
        </div>
      )}
    </ModalFrame>
  );
}

const draftOf = (existing: FinanceReport[], f: Frequency, year: number, number: number) =>
  groupByPeriod(existing).get(periodKey({ frequency: f, year, number }))?.find(v => v.status === STATUS.draft);

/** The newest version of a period (draft or sent), if any. */
const versionOf = (existing: FinanceReport[], f: Frequency, year: number, number: number) =>
  groupByPeriod(existing).get(periodKey({ frequency: f, year, number }))?.[0];

/** Start a correction from the newest version of that period (or a draft), else blank. */
function prefill(existing: FinanceReport[], f: Frequency, year: number, number: number): MetricInput {
  const v = groupByPeriod(existing).get(periodKey({ frequency: f, year, number }))?.[0];
  return v ? metricInputFrom(v) : emptyMetricInput();
}
