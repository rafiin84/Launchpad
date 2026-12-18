import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileText, Loader2, PencilLine, Sparkles, Upload, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';
import {
  LINES, STATEMENT_KINDS, UNITS, balanceGap, cashGap, linesOf, resolveStatements, toStatementValues,
  type StatementInput, type StatementKind, type Unit,
} from '../../lib/financeStatements';
import { importStatements, pickPeriodColumn, valuesForColumn, type ImportResult } from '../../lib/statementImport';
import { MAX_FINANCE_DOCUMENTS, type FinanceDocument, type Frequency } from '../../lib/financeReports';
import { ACCEPT_ATTR, MAX_FILE_BYTES, isAcceptedFile, readStatementFile } from '../../services/statementFileReader';
import { formatRaw, formatScaled, kindLabel, lineLabel, type StText } from './statementsFormat';

type Mode = 'upload' | 'manual';
interface Preview { name: string; result: ImportResult; column: number; unit: Unit }

/**
 * The statements part of the finance report editor. Two ways in, both always
 * available: upload a document (its figures are read in the browser, shown as
 * a table to check, and applied to the form; the file itself is attached to
 * the report on save), or type the figures line by line. Applying a document
 * lands on the manual view, so imported figures are always reviewed — and
 * correctable — in the same place hand-typed ones are.
 */
export default function StatementsEditor({
  st, currency, locale, periodText, frequency, year, number, input, onChange, errors, files, onFilesChange, existingDocs,
  onDocumentRead, onFillMetrics,
}: {
  st: StText; currency: string; locale: string; periodText: string;
  frequency: Frequency; year: number; number: number;
  input: StatementInput; onChange: (next: StatementInput) => void;
  errors: Record<string, 'number' | 'negative'>;
  files: File[]; onFilesChange: (next: File[]) => void;
  /** Documents already on the draft being edited (kept on save). */
  existingDocs: FinanceDocument[];
  /** A document's figures were applied — remember where they came from. */
  onDocumentRead: (name: string) => void;
  /** Fill empty key metrics from the statements; returns how many were filled. */
  onFillMetrics: () => number;
}) {
  const [mode, setMode] = useState<Mode>('upload');
  const [kind, setKind] = useState<StatementKind>('income');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reading, setReading] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const values = useMemo(() => toStatementValues(input), [input]);
  const resolved = useMemo(() => resolveStatements(values), [values]);
  const filled = (k: StatementKind) => linesOf(k).filter(l => (input[l.key] ?? '').trim() !== '').length;
  const room = MAX_FINANCE_DOCUMENTS - existingDocs.length - files.length;

  async function addFiles(list: FileList | File[]) {
    setMessage(null);
    const picked = [...list];
    if (picked.length > room) { setMessage({ tone: 'warn', text: st.tooMany.replace('{n}', String(MAX_FINANCE_DOCUMENTS)) }); return; }
    const ok: File[] = [];
    for (const f of picked) {
      if (!isAcceptedFile(f)) { setMessage({ tone: 'warn', text: st.unsupported.replace('{name}', f.name) }); continue; }
      if (f.size > MAX_FILE_BYTES) { setMessage({ tone: 'warn', text: st.tooBig.replace('{name}', f.name) }); continue; }
      ok.push(f);
    }
    if (!ok.length) return;
    onFilesChange([...files, ...ok]);
    // Read the figures of the last file picked (each can be previewed by picking it again).
    const f = ok[ok.length - 1];
    setReading(f.name);
    try {
      const result = importStatements(await readStatementFile(f));
      if (!Object.keys(result.matched).length) { setPreview(null); setMessage({ tone: 'warn', text: st.nothingFound.replace('{name}', f.name) }); return; }
      setPreview({ name: f.name, result, column: pickPeriodColumn(result.periods, frequency, year, number), unit: result.unit ?? 'units' });
    } catch {
      setPreview(null);
      setMessage({ tone: 'warn', text: st.readFailed.replace('{name}', f.name) });
    } finally { setReading(''); }
  }

  function apply() {
    if (!preview) return;
    const v = valuesForColumn(preview.result, preview.column, UNITS[preview.unit]);
    const next = { ...input };
    for (const l of LINES) if (typeof v[l.key] === 'number') next[l.key] = String(v[l.key]);
    onChange(next);
    onDocumentRead(preview.name);
    setMessage({ tone: 'ok', text: st.applied.replace('{name}', preview.name) });
    setPreview(null);
    setMode('manual');
    const firstKind = STATEMENT_KINDS.find(k => linesOf(k).some(l => typeof v[l.key] === 'number'));
    if (firstKind) setKind(firstKind);
  }

  function fill() {
    const n = onFillMetrics();
    setMessage({ tone: n ? 'ok' : 'warn', text: n ? st.metricsFilled.replace('{n}', String(n)) : st.noMetricsToFill });
  }

  const gap = kind === 'balance' ? balanceGap(resolved) : kind === 'cashflow' ? cashGap(resolved) : null;
  const anyFigures = Object.keys(values).length > 0;

  return (
    <fieldset className="rounded-2xl border border-gray-100 p-4">
      <legend className="px-1.5 -ml-1.5 flex items-center gap-2 text-xs font-semibold text-gray-700">
        <span className="w-2 h-2 rounded-full bg-teal-300" />{st.sectionTitle}
      </legend>
      <p className="text-[11px] text-gray-400 mb-3">{st.sectionNote}</p>

      {/* Two ways in */}
      <div className="grid grid-cols-2 gap-2 mb-4" role="radiogroup" aria-label={st.sectionTitle}>
        {([['upload', st.modeUpload, Upload], ['manual', st.modeManual, PencilLine]] as const).map(([id, text, Icon]) => (
          <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setMode(id)}
            className={cn('flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors',
              mode === id ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-600 hover:border-gray-300')}>
            <Icon size={15} />{text}
          </button>
        ))}
      </div>

      {message && (
        <p role={message.tone === 'ok' ? 'status' : 'alert'} className={cn('mb-3 flex items-start gap-1.5 text-xs rounded-xl px-3 py-2',
          message.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>
          {message.tone === 'ok' ? <CheckCircle2 size={13} className="mt-0.5 shrink-0" /> : <AlertTriangle size={13} className="mt-0.5 shrink-0" />}{message.text}
        </p>
      )}

      {mode === 'upload' && (
        <div className="space-y-3">
          <div
            onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); if (room > 0) void addFiles(e.dataTransfer.files); }}
            className={cn('rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors',
              dragOver ? 'border-teal-300 bg-teal-50/60' : 'border-gray-200 bg-gray-50/50', room <= 0 && 'opacity-60')}>
            {reading ? (
              <p className="flex items-center justify-center gap-2 text-sm text-gray-600"><Loader2 size={16} className="animate-spin" />{st.reading.replace('{name}', reading)}</p>
            ) : (
              <>
                <FileSpreadsheet size={22} className="mx-auto text-teal-400 mb-2" />
                <p className="text-sm font-medium text-gray-800">{st.dropTitle}</p>
                <p className="text-[11px] text-gray-400 mt-1">{st.dropHint.replace('{n}', String(MAX_FINANCE_DOCUMENTS))}</p>
                <Button type="button" variant="outline" size="sm" className="mt-3" disabled={room <= 0} onClick={() => inputRef.current?.click()}>
                  <Upload size={13} className="mr-1.5" />{st.browse}
                </Button>
                <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTR} className="hidden"
                  onChange={e => { if (e.target.files?.length) void addFiles(e.target.files); e.target.value = ''; }} />
              </>
            )}
          </div>

          {preview && <ImportPreview preview={preview} st={st} locale={locale} currency={currency} periodText={periodText}
            onChange={setPreview} onApply={apply} onDiscard={() => setPreview(null)} />}
        </div>
      )}

      {(files.length > 0 || existingDocs.length > 0) && (
        <div className="mt-3 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{st.attachTitle}</p>
          <ul className="flex flex-wrap gap-1.5">
            {existingDocs.map(d => (
              <li key={d.attachmentId} title={st.existingFiles} className="inline-flex items-center gap-1.5 text-xs bg-gray-100 text-gray-600 rounded-full px-2.5 py-1">
                <FileText size={12} />{d.fileName}
              </li>
            ))}
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} title={st.newFiles} className="inline-flex items-center gap-1.5 text-xs bg-teal-50 text-teal-700 rounded-full pl-2.5 pr-1 py-1">
                <FileText size={12} />{f.name}
                <button type="button" aria-label={`${st.removeFile} ${f.name}`} onClick={() => onFilesChange(files.filter((_, j) => j !== i))}
                  className="p-0.5 rounded-full hover:bg-teal-100"><X size={11} /></button>
              </li>
            ))}
          </ul>
          {files.length > 0 && <p className="text-[11px] text-gray-400">{st.newFiles}</p>}
        </div>
      )}

      {mode === 'manual' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 bg-gray-100/80 rounded-full overflow-x-auto max-w-full" role="tablist">
              {STATEMENT_KINDS.map(k => (
                <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
                  className={cn('px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all', kind === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
                  {kindLabel(st, k)}<span className="ml-1.5 text-[10px] text-gray-400">{filled(k)}/{linesOf(k).length}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {anyFigures && (
                <button type="button" onClick={fill} className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-full px-2.5 py-1">
                  <Sparkles size={11} />{st.fillMetrics}
                </button>
              )}
              {filled(kind) > 0 && (
                <button type="button" onClick={() => onChange({ ...input, ...Object.fromEntries(linesOf(kind).map(l => [l.key, ''])) })}
                  className="text-[11px] font-medium text-gray-500 hover:text-gray-800 px-2 py-1">{st.clearStatement}</button>
              )}
            </div>
          </div>

          <div className="rounded-2xl ring-1 ring-gray-100 divide-y divide-gray-50 overflow-hidden">
            {linesOf(kind).map(l => {
              const derived = l.formula && (input[l.key] ?? '').trim() === '' && resolved.derived.has(l.key) ? resolved.values[l.key] : null;
              const err = errors[l.key];
              return (
                <div key={l.key} className={cn('flex items-center gap-3 px-3 py-1.5', l.strong && !l.parent && 'bg-gray-50/70', l.parent && 'pl-7')}>
                  <label htmlFor={`st-${l.key}`} className={cn('flex-1 min-w-0 text-sm truncate', l.strong ? 'font-semibold text-gray-900' : 'text-gray-600')}>
                    {lineLabel(st, l.key)}
                  </label>
                  <div className="w-40 sm:w-48 shrink-0">
                    <input id={`st-${l.key}`} type="number" step="any" inputMode="decimal" value={input[l.key] ?? ''}
                      onChange={e => onChange({ ...input, [l.key]: e.target.value })}
                      placeholder={derived !== null ? formatScaled(derived, 'units', locale) : l.formula ? st.calculatedPlaceholder : ''}
                      aria-invalid={!!err}
                      className={cn('w-full h-8 rounded-lg border px-2.5 text-sm text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-gray-900/10',
                        err ? 'border-red-300 bg-red-50/50' : 'border-gray-200 bg-white', derived !== null && 'placeholder:text-gray-500 placeholder:italic')} />
                    {err && <p className="text-[10px] text-red-600 text-right mt-0.5">{err === 'number' ? st.errNumber : st.errNegative}</p>}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-gray-400">{currency} · {st.derivedNote}</p>
          {gap !== null && Math.abs(gap) > 0.5 && (
            <p className="flex items-center gap-1.5 text-[11px] text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
              <AlertTriangle size={12} />{(kind === 'balance' ? st.balanceGap : st.cashGap).replace('{value}', `${currency} ${formatScaled(Math.abs(gap), 'units', locale)}`)}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}

/** What was read from a document, Groww-style (lines × periods), before anything is applied. */
function ImportPreview({ preview, st, locale, currency, periodText, onChange, onApply, onDiscard }: {
  preview: Preview; st: StText; locale: string; currency: string; periodText: string;
  onChange: (p: Preview) => void; onApply: () => void; onDiscard: () => void;
}) {
  const { result, column } = preview;
  const recognised = result.rows.filter(r => r.key);
  const skipped = result.rows.length - recognised.length;
  const seen = new Set<string>();
  const rows = recognised.filter(r => (seen.has(r.key!) ? false : (seen.add(r.key!), true)));
  return (
    <div className="rounded-2xl ring-1 ring-teal-100 bg-white overflow-hidden">
      <div className="px-4 py-3 bg-gradient-to-br from-teal-50 to-white border-b border-teal-100">
        <p className="text-sm font-semibold text-gray-900 truncate">{st.previewTitle.replace('{name}', preview.name)}</p>
        <p className="text-[11px] text-gray-500 mt-0.5">
          {st.previewNote.replace('{matched}', String(rows.length)).replace('{periods}', String(result.periods.length))
            .replace('{skipped}', skipped ? st.previewSkipped.replace('{n}', String(skipped)) : '')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <label className="text-[11px] text-gray-500">{st.columnLabel.replace('{period}', periodText)}
            <select value={column} onChange={e => onChange({ ...preview, column: Number(e.target.value) })}
              className="mt-1 w-full h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800">
              {result.periods.map((p, i) => <option key={`${p}-${i}`} value={i}>{p}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-gray-500">{st.unitLabel}
            <select value={preview.unit} onChange={e => onChange({ ...preview, unit: e.target.value as Unit })}
              className="mt-1 w-full h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800">
              {(Object.keys(UNITS) as Unit[]).map(u => <option key={u} value={u}>{st.unitNames[u]}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="max-h-64 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="text-left font-semibold px-3 py-2">{st.particulars}</th>
              {result.periods.map((p, i) => (
                <th key={`${p}-${i}`} className={cn('text-right font-semibold px-3 py-2 whitespace-nowrap', i === column && 'bg-teal-50 text-teal-700')}>{p}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key} className="border-t border-gray-50">
                <td className="px-3 py-1.5">
                  <span className="font-medium text-gray-800">{lineLabel(st, r.key!)}</span>
                  {r.label.trim().toLowerCase() !== lineLabel(st, r.key!).toLowerCase() && <span className="block text-[10px] text-gray-400 truncate max-w-[14rem]">{r.label}</span>}
                </td>
                {r.values.map((v, i) => (
                  <td key={i} className={cn('px-3 py-1.5 text-right tabular-nums whitespace-nowrap', i === column ? 'bg-teal-50/60 font-semibold text-gray-900' : 'text-gray-500', typeof v === 'number' && v < 0 && 'text-rose-500')}>
                    {formatRaw(v, locale)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-gray-100">
        <p className="text-[11px] text-gray-400">{currency}{st.unitShort[preview.unit]}</p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onDiscard}>{st.discardPreview}</Button>
          <Button type="button" variant="primary" size="sm" onClick={onApply} disabled={column < 0}>{st.apply}</Button>
        </div>
      </div>
    </div>
  );
}
