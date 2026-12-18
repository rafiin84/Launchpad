import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, FileCheck2, MessageSquareQuote, PencilLine, Sparkles } from 'lucide-react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import {
  FREQUENCY_MONTHS, METRIC_GROUPS, activeMetrics, bigChanges, compareReports, emptyMetricInput, groupByPeriod, latestPerPeriod, metricInputFrom,
  nextVersion, periodBounds, periodKey, periodLabel, periodsPerYear, previousPeriod, suggestArr, suggestGrowth,
  suggestNetProfit, suggestRunway, toMetrics, validateMetrics, currencyLabel, STATUS,
  type FinanceReport, type Frequency, type Metrics, type MetricErrors, type MetricInput, type MetricKey,
} from '../../lib/financeReports';
import { formatDate } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { formatMetric, metricHint, metricLabel, type FinText } from './financeText';
import { kindLabel } from './statementsFormat';
import {
  emptyStatements, hasStatements, metricsFromStatements, resolveStatements, statementInputFrom, toStatementValues, validateStatementInput,
  LINES, STATEMENT_KINDS, UNITS, linesOf, type FinancialStatements, type StatementInput, type StatementValues, type Unit,
} from '../../lib/financeStatements';
import {
  exactPeriodColumn, metricsForColumn, periodFromLabel, pickPeriodColumn, previousColumn, valuesForColumn, type ImportResult,
} from '../../lib/statementImport';
import { DocumentImporter, ImportPreview, StatementsManualEntry, type DocImport } from './StatementsEditor';
import EntryMethodChooser, { type EntryMethod } from './EntryMethodChooser';
import FinancialStatementsTable from './FinancialStatementsTable';
import type { StText } from './statementsFormat';

export interface SubmitValues {
  frequency: Frequency; year: number; number: number; currency: string; metrics: Metrics; notes: string;
  /** The period's statements (null = none given). */
  statements: FinancialStatements | null;
  /** Documents to attach to the version. */
  files: File[];
}

type Step = 'choose' | 'upload' | 'edit' | 'review';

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
  // A draft is picked up where it was left; anything new starts by choosing how the figures get in.
  const startDraft = draftOf(existing, initial.frequency, initial.year, initial.number);
  const [method, setMethod] = useState<EntryMethod | null>(() => (startDraft ? (startDraft.statements?.source === 'document' ? 'upload' : 'manual') : null));
  const [step, setStep] = useState<Step>(() => (startDraft ? 'edit' : 'choose'));
  const [importedFrom, setImportedFrom] = useState('');
  // The document the form was last filled from, the form as it was just before
  // (so choosing another column / unit re-fills from scratch, not on top), and
  // which fields came from it.
  const [docImport, setDocImport] = useState<DocImport | null>(null);
  const [preImport, setPreImport] = useState<{ key: string; st: StatementInput; metrics: MetricInput } | null>(null);
  const [docFilled, setDocFilled] = useState<{ lines: Set<string>; metrics: Set<MetricKey>; computed: Set<MetricKey>; estimated: Set<MetricKey> }>(() => ({ lines: new Set(), metrics: new Set(), computed: new Set(), estimated: new Set() }));
  const [docNotes, setDocNotes] = useState<{ period: string; currency: string }>({ period: '', currency: '' });
  const [showRead, setShowRead] = useState(false);
  // Each step starts at its top (the modal body keeps its scroll position otherwise).
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => { topRef.current?.closest('.overflow-y-auto')?.scrollTo({ top: 0 }); }, [step]);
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
    setDocFilled({ lines: new Set(), metrics: new Set(), computed: new Set(), estimated: new Set() }); setPreImport(null); setDocNotes({ period: '', currency: '' });
    setMetrics(prefill(existing, f, y, n)); setNotes(draftOf(existing, f, y, n)?.founderNotes ?? ''); setErrors({});
    setStInput(statementInputFrom(versionOf(existing, f, y, n)?.statements)); setStErrors({}); setImportedFrom('');
    setDocNames(draftOf(existing, f, y, n)?.statements?.documentNames ?? []);
  }
  const setValue = (key: MetricKey, value: string) => {
    setMetrics(m => ({ ...m, [key]: value }));
    if (docFilled.metrics.has(key)) setDocFilled(d => ({ ...d, metrics: new Set([...d.metrics].filter(k => k !== key)), computed: new Set([...d.computed].filter(k => k !== key)), estimated: new Set([...d.estimated].filter(k => k !== key)) }));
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
  /** Required metrics a document-filled form still lacks (named in the import banner). */
  const missing = docImport ? active.filter(m => m.required && metrics[m.key].trim() === '').map(m => m.key) : [];
  /** Which statements the form holds lines for (what the uploaded documents contained). */
  const foundKinds = docImport ? STATEMENT_KINDS.filter(k => linesOf(k).some(l => (stInput[l.key] ?? '').trim() !== '')) : [];
  /** Why the missing ones aren't there: P&L figures need a P&L; customers / headcount aren't in financial statements. */
  const missingHint = [
    missing.some(k => k === 'revenue' || k === 'expenses' || k === 'netProfit') && !foundKinds.includes('income') ? st.missingNeedsPl : '',
    missing.some(k => k === 'customers' || k === 'employees') ? st.missingNotInStatements : '',
    st.missingAddDoc,
  ].filter(Boolean).join(' ');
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
  function fillFromStatements(values: StatementValues = statements.values, base: MetricInput = metrics): number {
    const from = metricsFromStatements(values);
    let n = 0;
    const next = { ...base };
    for (const k of ['revenue', 'expenses', 'netProfit', 'cash'] as const) {
      const v = from[k];
      if (v !== null && next[k].trim() === '' && active.some(m => m.key === k)) { next[k] = String(v); n++; }
    }
    if (n) { setMetrics(next); setDirty(true); setErrors(er => ({ ...er, revenue: undefined, expenses: undefined, netProfit: undefined, cash: undefined })); }
    return n;
  }
  const existingDocs = draftOf(existing, frequency, year, number)?.documents ?? [];
  const setStatementInput = (next: StatementInput) => {
    const edited = [...docFilled.lines].filter(k => (next[k] ?? '') !== (stInput[k] ?? ''));
    if (edited.length) setDocFilled(d => ({ ...d, lines: new Set([...d.lines].filter(k => !edited.includes(k))) }));
    setStInput(next); setDirty(true); if (Object.keys(stErrors).length) setStErrors(validateStatementInput(next));
  };
  /**
   * Fill the form from what was read from a document — no extra step: the
   * statement lines, the key metrics the statements answer (revenue, expenses,
   * net profit, cash), the key-metric rows the document has (customers,
   * headcount, burn, runway, MRR, ARR), and burn / runway worked out from the
   * statements when the document doesn't state them. The column is the one
   * naming this report's period; when no column does, the report period is
   * moved to the document's latest period (figures are never put under a
   * period they don't belong to). The currency follows the document when it
   * shows one. Everything stays editable, and fields from the document are
   * marked until changed.
   *
   * `onlyEmpty` (a supporting document added on the form) never overwrites a
   * value already there.
   */
  function applyImport(name: string, result: ImportResult, opts: { column?: number; unit?: Unit; onlyEmpty?: boolean } = {}) {
    const exact = exactPeriodColumn(result.periods, frequency, year, number);
    const column = opts.column ?? (exact >= 0 ? exact : pickPeriodColumn(result.periods, frequency, year, number));
    let f = frequency, y = year, n = number;
    if (column >= 0 && (opts.column !== undefined || exact < 0)) {
      const p = periodFromLabel(result.periods[column] ?? '', frequency, result.annual);
      if (p && frequencies.includes(p.frequency) && years.includes(p.year) && periodBounds(p.frequency, p.year, p.number).start <= today) {
        f = p.frequency; y = p.year; n = p.number;
      }
    }
    const moved = f !== frequency || y !== year || n !== number;
    const key = periodKey({ frequency: f, year: y, number: n });
    // The form before this document: kept across re-fills of the same document and period.
    const before = preImport && preImport.key === key && docImport?.name === name ? preImport
      : moved ? { key, st: statementInputFrom(versionOf(existing, f, y, n)?.statements), metrics: prefill(existing, f, y, n) }
      : { key, st: stInput, metrics };
    const another = !!docImport && docImport.name !== name;
    // A document that doesn't state its unit is read in the unit of the one before it (a P&L added to a balance sheet in lakhs is in lakhs too).
    const unit = opts.unit ?? result.unit ?? (another ? docImport!.unit : 'units');
    const values = valuesForColumn(result, column, UNITS[unit]);

    const nextSt: StatementInput = { ...before.st };
    const lines = new Set<string>();
    for (const l of LINES) {
      const v = values[l.key];
      if (typeof v !== 'number' || (opts.onlyEmpty && (nextSt[l.key] ?? '').trim() !== '')) continue;
      nextSt[l.key] = String(v); lines.add(l.key);
    }
    const nextM: MetricInput = { ...before.metrics };
    const filled = new Set<MetricKey>();
    const computed = new Set<MetricKey>();
    const estimated = new Set<MetricKey>();
    const put = (k: MetricKey, v: number | null | undefined, how: 'read' | 'computed' | 'estimated') => {
      if (v === null || v === undefined || !Number.isFinite(v) || !active.some(m => m.key === k)) return;
      if ((opts.onlyEmpty || how !== 'read') && nextM[k].trim() !== '' && !docFilled.metrics.has(k)) return;
      nextM[k] = String(v); filled.add(k);
      if (how === 'computed') computed.add(k);
      if (how === 'estimated') estimated.add(k);
    };
    const fromSt = metricsFromStatements(toStatementValues(nextSt));
    for (const k of ['revenue', 'expenses', 'netProfit', 'cash'] as const) put(k, fromSt[k], 'read');
    const kpis = metricsForColumn(result, column, UNITS[unit]);
    for (const [k, v] of Object.entries(kpis) as Array<[MetricKey, number]>) put(k, v, 'read');
    const r = resolveStatements(toStatementValues(nextSt)).values;
    // A balance sheet with no P&L: the year's profit / loss is estimated from the change in retained
    // earnings (Other equity) since the previous column. Marked as an estimate — share issue costs,
    // ESOP or OCI movements also change that reserve.
    let netProfit = typeof r.netProfit === 'number' ? r.netProfit : null;
    if (netProfit === null) {
      const prev = previousColumn(result.periods, column);
      const now = result.matched.reserves?.[column], before = prev >= 0 ? result.matched.reserves?.[prev] : null;
      if (typeof now === 'number' && typeof before === 'number') {
        netProfit = Math.round((now - before) * UNITS[unit] * 100) / 100;
        put('netProfit', netProfit, 'estimated');
      }
    }
    // Monthly burn: the operating cash outflow (else the loss) spread over the period's months.
    if (kpis.burn === undefined) {
      const months = FREQUENCY_MONTHS[f];
      const out = typeof r.operatingCashFlow === 'number' && r.operatingCashFlow < 0 ? -r.operatingCashFlow
        : netProfit !== null && netProfit < 0 ? -netProfit : null;
      put('burn', out === null ? null : Math.round((out / months) * 100) / 100, typeof r.operatingCashFlow === 'number' || typeof r.netProfit === 'number' ? 'computed' : 'estimated');
    }
    const cash = Number(nextM.cash), burn = Number(nextM.burn);
    if (kpis.runway === undefined && nextM.cash.trim() && nextM.burn.trim() && burn > 0) put('runway', Math.round((cash / burn) * 10) / 10, estimated.has('burn') ? 'estimated' : 'computed');

    if (moved) { setFrequency(f); setYear(y); setNumber(n); setNotes(draftOf(existing, f, y, n)?.founderNotes ?? ''); setDocNames(draftOf(existing, f, y, n)?.statements?.documentNames ?? []); }
    setPeriodError(false);
    setStInput(nextSt); setStErrors({});
    setMetrics(nextM); setErrors({});
    setDocNames(d => (d.includes(name) ? d : [...d, name]));
    const cur = result.currency && currencies.includes(result.currency) && result.currency !== currency ? result.currency : '';
    if (cur) setCurrency(cur);
    setPreImport(before);
    setDocImport({ name, result, column, unit });
    // Another document adds to what earlier ones filled; re-reading the same one replaces its own marks.
    if (another && !moved) {
      const keep = <T,>(old: Set<T>, now: Set<T>) => new Set([...old, ...now]);
      setDocFilled(d => ({ lines: keep(d.lines, lines), metrics: keep(d.metrics, filled), computed: keep(new Set([...d.computed].filter(k => !filled.has(k))), computed), estimated: keep(new Set([...d.estimated].filter(k => !filled.has(k))), estimated) }));
    } else setDocFilled({ lines, metrics: filled, computed, estimated });
    setDocNotes({ period: moved ? periodLabel(f, y, n, locale) : (opts.column !== undefined ? docNotes.period : ''), currency: cur || (opts.column !== undefined || opts.unit !== undefined ? docNotes.currency : '') });
    setImportedFrom(name);
    setDirty(true);
    setStep('edit');
  }
  const pick = (m: EntryMethod) => { setMethod(m); setStep(m === 'upload' ? 'upload' : 'edit'); };
  const close = () => { if (saving) return; if (dirty && !window.confirm(t.discardConfirm)) return; onClose(); };

  const errText = (e?: string) => (e === 'required' ? t.errRequired : e === 'number' ? t.errNumber : e === 'negative' ? t.errNegative : undefined);
  const periodChoices = Array.from({ length: periodsPerYear(frequency) }, (_, i) => i + 1);
  const period = periodLabel(frequency, year, number, locale);
  const prevLabel = previousReport ? periodLabel(frequency, previousReport.year, previousReport.number, locale) : '';
  const pctText = (p: number) => `${p >= 0 ? '+' : ''}${p.toFixed(0)}%`;

  const footer = step === 'choose' ? (
    <Button type="button" variant="outline" onClick={close}>{t.cancel}</Button>
  ) : step === 'upload' ? (
    <>
      <Button type="button" variant="outline" onClick={() => setStep('choose')}><ArrowLeft size={14} className="mr-1.5" />{st.backToMethod}</Button>
      <Button type="button" variant="outline" onClick={() => pick('manual')}><PencilLine size={14} className="mr-1.5" />{st.enterManuallyInstead}</Button>
      <Button type="button" variant="primary" onClick={() => setStep('edit')} disabled={files.length === 0 && existingDocs.length === 0}>{st.continueToCheck}</Button>
    </>
  ) : step === 'edit' ? (
    <>
      <Button type="button" variant="outline" onClick={() => setStep(method === 'upload' ? 'upload' : 'choose')} disabled={saving}><ArrowLeft size={14} className="mr-1.5" />{st.back}</Button>
      {allowDraft && <Button type="button" variant="outline" onClick={() => { if (check(true)) save(true); }} disabled={saving}>{saving ? t.saving : t.saveDraft}</Button>}
      <Button type="button" variant="primary" onClick={() => { if (check(false)) setStep('review'); }} disabled={saving}>{t.continueToReview}</Button>
    </>
  ) : (
    <>
      <Button type="button" variant="outline" onClick={() => setStep('edit')} disabled={saving}><ArrowLeft size={14} className="mr-1.5" />{t.backToEdit}</Button>
      <Button type="button" variant="primary" onClick={() => save(false)} disabled={saving}>{saving ? t.saving : t.confirmSubmit}</Button>
    </>
  );

  const stepList: Array<{ id: Step; label: string }> = method === 'upload'
    ? [{ id: 'choose', label: st.stepMethod }, { id: 'upload', label: st.stepUpload }, { id: 'edit', label: st.stepCheck }, { id: 'review', label: t.reviewStepTitle }]
    : [{ id: 'choose', label: st.stepMethod }, { id: 'edit', label: st.stepEnter }, { id: 'review', label: t.reviewStepTitle }];
  const at = stepList.findIndex(x => x.id === step);

  const periodFields = (
    <>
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
          options={currencies.map(c => ({ value: c, label: currencyLabel(c, locale) }))} />
      </div>
      {periodError && <p className="text-xs text-red-600">{t.errFuturePeriod}</p>}
      {sent.length > 0 && <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">{t.willBeVersion.replace('{n}', String(version))}</p>}
    </>
  );

  return (
    <ModalFrame title={`${t.formTitle} · ${period}`} onClose={close} wide footer={footer}>
      <div ref={topRef} />
      {error && <div role="alert" className="mb-4 bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-3">{error}</div>}

      {step !== 'choose' && (
        <ol className="flex flex-wrap items-center gap-2 mb-5 text-xs font-medium" aria-label={t.formTitle}>
          {stepList.map((x, i) => {
            const active = i === at;
            const done = i < at;
            return (
              <li key={x.id} className="flex items-center gap-2">
                {i > 0 && <span className="w-6 sm:w-8 h-px bg-gray-200" />}
                <button type="button" disabled={!done || saving} onClick={() => setStep(x.id)}
                  className={cn('flex items-center gap-2 rounded-full', done && 'hover:opacity-80')}>
                  <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[11px]',
                    active ? 'bg-gray-900 text-white' : done ? 'bg-emerald-100 text-emerald-600' : 'bg-gray-100 text-gray-400')}>
                    {done ? <CheckCircle2 size={13} /> : i + 1}
                  </span>
                  <span className={active ? 'text-gray-900' : done ? 'text-gray-600' : 'text-gray-400'}>{x.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {step === 'choose' ? (
        <EntryMethodChooser st={st} periodText={period} onPick={pick} />
      ) : step === 'upload' ? (
        <div className="space-y-5">
          <div>
            <h3 className="text-base font-bold text-gray-900">{st.uploadStepTitle}</h3>
            <p className="text-sm text-gray-500 mt-0.5">{st.uploadStepNote}</p>
          </div>
          {periodFields}
          <DocumentImporter variant="large" st={st}
            files={files} onFilesChange={next => { setFiles(next); setDirty(true); }} existingDocs={existingDocs} onImported={(name, result) => applyImport(name, result)} />
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[st.tip1, st.tip2, st.tip3].map((tip, i) => (
              <li key={i} className="flex items-start gap-2 rounded-2xl bg-gray-50 px-3 py-2.5 text-[12px] text-gray-600">
                <span className="w-5 h-5 rounded-full bg-white ring-1 ring-gray-200 text-[10px] font-bold text-gray-500 flex items-center justify-center shrink-0">{i + 1}</span>{tip}
              </li>
            ))}
          </ul>
        </div>
      ) : step === 'edit' ? (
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

          {importedFrom && docImport && (
            <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4 space-y-3">
              <div className="flex gap-3">
                <FileCheck2 size={18} className="text-emerald-500 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-gray-900">{st.importedTitle.replace('{n}', String(docFilled.lines.size + docFilled.metrics.size)).replace('{name}', docNames.length ? docNames.join(', ') : importedFrom)}</p>
                  <p className="text-xs text-gray-600">{st.importedNote.replace('{column}', docImport.result.periods[docImport.column] ?? '—').replace('{unit}', st.unitNames[docImport.unit])}</p>
                  {docNotes.period && <p className="text-xs text-amber-700">{st.periodSwitched.replace('{period}', docNotes.period)}</p>}
                  {docNotes.currency && <p className="text-xs text-gray-600">{st.currencySet.replace('{currency}', currencyLabel(docNotes.currency, locale))}</p>}
                  {foundKinds.length > 0 && <p className="text-xs text-gray-600">{st.docHas.replace('{kinds}', foundKinds.map(k => kindLabel(st, k)).join(', '))}</p>}
                  {docFilled.estimated.size > 0 && <p className="text-xs text-amber-700">{st.estimatedNote.replace('{list}', [...docFilled.estimated].map(k => metricLabel(t, k)).join(', '))}</p>}
                  {!docImport.result.unit && docImport.unit === 'units' && <p className="text-xs text-amber-700">{st.unitNotStated}</p>}
                  {missing.length > 0 && <p className="text-xs text-amber-700">{st.stillMissing.replace('{list}', missing.map(k => metricLabel(t, k)).join(', '))} {missingHint}</p>}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="text-[11px] text-gray-500">{st.readFrom}
                  <select value={docImport.column} onChange={e => applyImport(docImport.name, docImport.result, { column: Number(e.target.value), unit: docImport.unit })}
                    className="mt-1 w-full h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800">
                    {docImport.result.periods.map((p, i) => <option key={`${p}-${i}`} value={i}>{p}</option>)}
                  </select>
                </label>
                <label className="text-[11px] text-gray-500">{st.docUnit}
                  <select value={docImport.unit} onChange={e => applyImport(docImport.name, docImport.result, { column: docImport.column, unit: e.target.value as Unit })}
                    className="mt-1 w-full h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800">
                    {(Object.keys(UNITS) as Unit[]).map(u => <option key={u} value={u}>{st.unitNames[u]}</option>)}
                  </select>
                </label>
              </div>
              <button type="button" onClick={() => setShowRead(v => !v)} aria-expanded={showRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline">
                {st.showRead}<ChevronDown size={12} className={showRead ? 'rotate-180' : ''} />
              </button>
              {showRead && <ImportPreview imp={docImport} st={st} locale={locale} />}
              {method === 'upload' && (
                <div className="pt-3 border-t border-emerald-100">
                  <p className="text-xs font-semibold text-gray-700 mb-2">{st.addAnotherTitle}</p>
                  <DocumentImporter variant="compact" st={st}
                    files={files} onFilesChange={next => { setFiles(next); setDirty(true); }} existingDocs={existingDocs}
                    onImported={(name, result) => applyImport(name, result)} />
                </div>
              )}
            </div>
          )}
          {periodFields}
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
                        value={metrics[k]} onChange={e => setValue(k, e.target.value)} error={errText(errors[k])}
                        className={docFilled.estimated.has(k) ? 'border-amber-200 bg-amber-50/60' : docFilled.metrics.has(k) ? 'border-emerald-200 bg-emerald-50/60' : undefined} />
                      {docFilled.metrics.has(k) && (
                        <p className={cn('mt-1 inline-flex items-center gap-1 text-[11px] font-medium', docFilled.estimated.has(k) ? 'text-amber-700' : 'text-emerald-700')}>
                          <FileCheck2 size={11} />{docFilled.estimated.has(k) ? st.estimatedFromDocument : docFilled.computed.has(k) ? st.calculatedFromDocument : st.fromDocument}
                        </p>
                      )}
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

          <fieldset className="rounded-2xl border border-gray-100 p-4">
            <legend className="px-1.5 -ml-1.5 flex items-center gap-2 text-xs font-semibold text-gray-700">
              <span className="w-2 h-2 rounded-full bg-teal-300" />{st.sectionTitle}
            </legend>
            <p className="text-[11px] text-gray-400 mb-3">{method === 'upload' ? st.sectionNoteUpload : st.sectionNoteManual}</p>
            <StatementsManualEntry key={docImport?.name ?? 'manual'} initialKind={foundKinds[0] ?? 'income'} st={st} locale={locale} currency={currency} input={stInput} onChange={setStatementInput}
              errors={stErrors} onFillMetrics={() => fillFromStatements()} fromDocument={docFilled.lines} />
            {!(method === 'upload' && docImport) && <div className="mt-4 pt-4 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-700 mb-2">{method === 'upload' ? st.attachTitle : st.attachSupporting}</p>
              <DocumentImporter variant="compact" st={st}
                files={files} onFilesChange={next => { setFiles(next); setDirty(true); }} existingDocs={existingDocs}
                onImported={(name, result) => { applyImport(name, result, { onlyEmpty: method !== 'upload' }); setMethod(m => m ?? 'upload'); }} />
            </div>}
          </fieldset>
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
