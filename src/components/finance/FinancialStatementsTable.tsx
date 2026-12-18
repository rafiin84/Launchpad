import { useMemo, useRef, useState } from 'react';
import { Bar, BarChart, Cell, LabelList, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { cn } from '../../lib/cn';
import { TABLE_HEAD } from '../ui/tones';
import {
  STATEMENT_KINDS, UNITS, bestUnit, hasKind, hasStatements, linesOf, ratios, resolveStatements,
  type ResolvedStatements, type StatementKind, type Unit,
} from '../../lib/financeStatements';
import { periodLabel, type FinanceReport, type Frequency } from '../../lib/financeReports';
import { formatRatio, formatScaled, kindLabel, lineLabel, type StText } from './statementsFormat';
import { downloadStatementCsv, downloadStatementsXlsx, type ExportInput } from './statementExport';

const MAX_COLUMNS = 8;

/**
 * Income Statement / Balance Sheet / Cash Flow across periods — one column per
 * period (the newest version of each), one row per line, the way a published
 * company's financials read. Totals left blank by the founder are worked out
 * from their parts and shown in italics; sub-lines fold under their total.
 * Clicking a row charts it. Only periods in the newest report's currency are
 * shown — figures in different currencies are never put side by side.
 */
export default function FinancialStatementsTable({ reports, st, locale, emptyText, compact = false }: {
  /** Newest version of each period, oldest first, one frequency. */
  reports: FinanceReport[];
  st: StText;
  locale: string;
  /** Shown when no period has statements. */
  emptyText: string;
  /** A single version (the report drawer): no chart, no card chrome. */
  compact?: boolean;
}) {
  const withStatements = reports.filter(r => hasStatements(r.statements));
  const currency = withStatements[withStatements.length - 1]?.currency ?? '';
  const cols = withStatements.filter(r => r.currency === currency).slice(-MAX_COLUMNS);
  const otherCurrency = withStatements.length - withStatements.filter(r => r.currency === currency).length;

  const resolved = useMemo(() => cols.map(r => resolveStatements(r.statements!.values)), [cols]);
  const kinds = STATEMENT_KINDS.filter(k => cols.some(r => hasKind(r.statements, k)));
  const [kindPick, setKind] = useState<StatementKind | ''>('');
  const kind: StatementKind = kindPick && kinds.includes(kindPick) ? kindPick : kinds[0] ?? 'income';
  const autoUnit = useMemo(() => bestUnit(resolved.flatMap(r => Object.values(r.values).filter((v): v is number => typeof v === 'number')), currency), [resolved, currency]);
  const [unitPick, setUnit] = useState<Unit | ''>('');
  const unit = unitPick || autoUnit;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState('');
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [exportError, setExportError] = useState('');

  if (!cols.length) {
    return compact ? null : (
      <section className="bg-white rounded-3xl p-8 text-center ring-1 ring-gray-100">
        <span className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-300 inline-flex items-center justify-center mb-3"><FileSpreadsheet size={22} /></span>
        <p className="text-sm font-medium text-gray-700">{st.noStatements}</p>
        <p className="text-xs text-gray-400 mt-1 max-w-md mx-auto">{emptyText}</p>
      </section>
    );
  }

  const label = (r: FinanceReport) => periodLabel(r.frequency as Frequency, r.year, r.number, locale);
  const has = (key: string) => resolved.some(r => typeof r.values[key] === 'number');
  const lines = linesOf(kind).filter(l => has(l.key));
  const parents = new Set(lines.filter(l => l.parent).map(l => l.parent!));
  const visible = lines.filter(l => !l.parent || (open.has(l.parent) && isVisible(l.parent)));
  function isVisible(key: string): boolean {
    const l = lines.find(x => x.key === key);
    return !l?.parent || (open.has(l.parent) && isVisible(l.parent));
  }
  const toggle = (key: string) => setOpen(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const chartKey = selected && lines.some(l => l.key === selected) ? selected : lines[0]?.key ?? '';
  const ratioRows = (r: ResolvedStatements) => ratios(r).filter(x => x.kind === kind);
  const ratioKeys = ratioRows(resolved[0] ?? resolveStatements({})).map(x => x.key).filter(k => resolved.some(r => ratioRows(r).find(x => x.key === k)?.value !== null));
  const allOpen = parents.size > 0 && [...parents].every(p => open.has(p));
  const exportInput: ExportInput = {
    st, kinds, periods: cols.map(label), resolved, unit, currency,
    companyName: cols[0].founderCompanyName ?? '', frequency: cols[0].frequency,
  };
  const runExport = async (fn: () => void | Promise<void>) => {
    menuRef.current?.removeAttribute('open');
    setExportError('');
    try { await fn(); } catch { setExportError(st.downloadFailed); }
  };

  const table = (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="inline-flex p-1 bg-gray-100/80 rounded-full overflow-x-auto max-w-full" role="tablist" aria-label={st.viewTitle}>
          {kinds.map(k => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setSelected(''); }}
              className={cn('px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all', kind === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
              {kindLabel(st, k)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <details ref={menuRef} className="relative">
            <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer inline-flex items-center gap-1.5 h-8 rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 hover:border-gray-300">
              <Download size={13} /> {st.download}
            </summary>
            <div className="absolute right-0 z-20 mt-1.5 w-64 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-gray-100">
              <button type="button" onClick={() => void runExport(() => downloadStatementsXlsx(exportInput))}
                className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-gray-50">
                <FileSpreadsheet size={16} className="text-emerald-500 mt-0.5 shrink-0" />
                <span><span className="block text-sm font-medium text-gray-900">{st.downloadExcel}</span><span className="block text-[11px] text-gray-400">{st.downloadExcelHint.replace('{n}', String(kinds.length))}</span></span>
              </button>
              <button type="button" onClick={() => void runExport(() => downloadStatementCsv(exportInput, kind))}
                className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-gray-50">
                <FileText size={16} className="text-sky-500 mt-0.5 shrink-0" />
                <span><span className="block text-sm font-medium text-gray-900">{st.downloadCsv}</span><span className="block text-[11px] text-gray-400">{kindLabel(st, kind)}</span></span>
              </button>
            </div>
          </details>
          {parents.size > 0 && (
            <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(parents))} className="text-[11px] font-medium text-gray-500 hover:text-gray-800 px-2 py-1">
              {allOpen ? st.collapseAll : st.expandAll}
            </button>
          )}
          <label className="sr-only" htmlFor={`unit-${compact ? 'c' : 'f'}`}>{st.displayUnit}</label>
          <select id={`unit-${compact ? 'c' : 'f'}`} value={unit} onChange={e => setUnit(e.target.value as Unit)}
            className="h-8 rounded-full border border-gray-200 bg-white px-3 text-xs text-gray-700">
            {(Object.keys(UNITS) as Unit[]).map(u => <option key={u} value={u}>{st.unitNames[u]}</option>)}
          </select>
        </div>
      </div>

      <div className="rounded-2xl ring-1 ring-gray-100 overflow-x-auto bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className={cn('text-[11px] uppercase tracking-wide text-gray-500', TABLE_HEAD)}>
              <th scope="col" className="text-left font-semibold px-4 py-3 sticky left-0 bg-inherit min-w-[12rem]">{st.particulars}</th>
              {cols.map(r => <th key={r.id} scope="col" className="text-right font-semibold px-4 py-3 whitespace-nowrap">{label(r)}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.map(l => {
              const isParent = parents.has(l.key);
              const depth = l.parent ? (lines.find(x => x.key === l.parent)?.parent ? 2 : 1) : 0;
              return (
                <tr key={l.key} onClick={() => setSelected(l.key)}
                  className={cn('border-t border-gray-50 cursor-pointer transition-colors', chartKey === l.key && !compact ? 'bg-emerald-50/70' : 'hover:bg-gray-50/70')}>
                  <th scope="row" className={cn('text-left px-4 py-2.5 sticky left-0 bg-inherit', l.strong ? 'font-semibold text-gray-900' : 'font-normal text-gray-500')}
                    style={{ paddingLeft: 16 + depth * 18 }}>
                    <span className="inline-flex items-center gap-1.5">
                      {isParent ? (
                        <button type="button" onClick={e => { e.stopPropagation(); toggle(l.key); }} aria-expanded={open.has(l.key)}
                          aria-label={st.expandRow.replace('{line}', lineLabel(st, l.key))} className="w-4 h-4 inline-flex items-center justify-center rounded text-emerald-600 hover:bg-emerald-100">
                          <ChevronDown size={13} className={cn('transition-transform', !open.has(l.key) && '-rotate-90')} />
                        </button>
                      ) : depth === 0 && <span className="w-4" />}
                      {lineLabel(st, l.key)}
                    </span>
                  </th>
                  {resolved.map((r, i) => {
                    const v = r.values[l.key];
                    return (
                      <td key={cols[i].id} className={cn('text-right px-4 py-2.5 tabular-nums whitespace-nowrap', l.strong ? 'font-semibold text-gray-900' : 'text-gray-600',
                        r.derived.has(l.key) && 'italic', typeof v === 'number' && v < 0 && 'text-rose-500')}>
                        {formatScaled(v, unit, locale)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {ratioKeys.length > 0 && (
              <>
                <tr className="border-t border-gray-100"><th colSpan={cols.length + 1} scope="colgroup" className="text-left px-4 pt-4 pb-2 text-xs font-bold text-gray-900">{st.ratiosTitle}</th></tr>
                {ratioKeys.map(k => (
                  <tr key={k} className="border-t border-gray-50">
                    <th scope="row" className="text-left px-4 py-2.5 pl-[38px] font-normal text-gray-500 sticky left-0 bg-white">{st.ratios[k]}</th>
                    {resolved.map((r, i) => {
                      const x = ratioRows(r).find(y => y.key === k);
                      return <td key={cols[i].id} className={cn('text-right px-4 py-2.5 tabular-nums text-gray-600 whitespace-nowrap', x?.value !== null && (x?.value ?? 0) < 0 && 'text-rose-500')}>{formatRatio(x, locale)}</td>;
                    })}
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>
      </div>
      {exportError && <p role="alert" className="mt-2 text-xs text-red-600">{exportError}</p>}
      <p className="mt-2 text-[11px] text-gray-400">
        {st.valuesIn.replace('{currency}', currency).replace('{unit}', st.unitShort[unit])} · {st.derivedNote}
        {otherCurrency > 0 && ` · ${st.otherCurrency.replace('{n}', String(otherCurrency))}`}
      </p>
    </div>
  );

  if (compact) return table;

  // Short year ("Q1 ’25") once the columns get crowded in the narrow chart.
  const chartLabel = (r: FinanceReport) => (cols.length > 4 ? label(r).replace(/(?:19|20)(\d{2})\b/, '’$1') : label(r));
  const chartData = cols.map((r, i) => ({ name: chartLabel(r), value: resolved[i].values[chartKey] ?? null }))
    .map(d => ({ ...d, scaled: typeof d.value === 'number' ? d.value / UNITS[unit] : null }));
  // The scale always includes zero, so a series that is all losses still hangs from the zero line.
  const vals = chartData.map(d => d.scaled).filter((v): v is number => typeof v === 'number');
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const pad = (hi - lo || 1) * 0.12;
  const domain: [number, number] = [lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0];
  return (
    <section className="bg-white rounded-3xl p-5 ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-gray-900">{st.viewTitle}</h3>
        <p className="text-[11px] text-gray-400 mt-0.5">{st.viewSubtitle.replace('{freq}', cols[0].frequency.toLowerCase())} · {st.chartHint}</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5">
        {table}
        {chartKey && (
          // The chart of the selected row, beside the table (below it on narrow screens), and kept in view while the table scrolls.
          <aside className="rounded-2xl ring-1 ring-gray-200 bg-white overflow-hidden self-start lg:mt-11 lg:sticky lg:top-4">
            <p className="px-5 py-4 bg-gray-50 text-base font-semibold text-gray-900">{lineLabel(st, chartKey)}</p>
            <p className="px-5 pt-3 text-right text-xs text-gray-500">({st.chartUnits.replace('{currency}', currency).replace('{unit}', st.unitShort[unit])})</p>
            <div className="h-72 px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 26, right: 8, left: 8, bottom: 4 }}>
                  <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: '#e5e7eb' }} tick={{ fontSize: 11, fill: '#6b7280' }} interval={0} tickMargin={10} />
                  <YAxis hide domain={domain} />
                  <ReferenceLine y={0} stroke="#e5e7eb" />
                  <Bar dataKey="scaled" maxBarSize={36} isAnimationActive={false}>
                    {chartData.map((d, i) => <Cell key={i} fill={(d.scaled ?? 0) < 0 ? '#fb7185' : '#10b981'} />)}
                    <LabelList dataKey="scaled" position="top" style={{ fontSize: cols.length > 5 ? 9 : 11, fill: '#374151' }}
                      formatter={(v: unknown) => (typeof v === 'number' ? v.toLocaleString(locale, { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 }) : '')} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
