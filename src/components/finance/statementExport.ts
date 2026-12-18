/**
 * Download the financial statements exactly as the table shows them: one row
 * per line (every line with a figure, sub-lines indented — not only the ones
 * expanded on screen), one column per period, in the display unit picked on
 * the table, followed by the statement's ratios. Totals left blank in a report
 * appear worked out, as on screen.
 *
 * Excel = all statements, one sheet each (SheetJS, loaded only on click).
 * CSV = the statement being viewed. Both open with what the figures are
 * (company, frequency, currency, unit) so a file never travels without it.
 */
import { UNITS, linesOf, ratios, type ResolvedStatements, type StatementKind, type Unit } from '../../lib/financeStatements';
import { toCsv } from '../../lib/portfolioFormat';
import { kindLabel, lineLabel, type StText } from './statementsFormat';

export interface ExportInput {
  st: StText;
  kinds: StatementKind[];
  periods: string[];
  resolved: ResolvedStatements[];
  unit: Unit;
  currency: string;
  companyName: string;
  frequency: string;
}

type Cell = string | number | null;

const round2 = (n: number) => Math.round(n * 100) / 100;

function sheetRows(i: ExportInput, kind: StatementKind): Cell[][] {
  const { st, periods, resolved, unit } = i;
  const has = (key: string) => resolved.some(r => typeof r.values[key] === 'number');
  const lines = linesOf(kind).filter(l => has(l.key));
  const depth = (key: string): number => { const l = lines.find(x => x.key === key); return l?.parent ? 1 + depth(l.parent) : 0; };
  const meta: Cell[][] = [
    [`${kindLabel(st, kind)}${i.companyName ? ` · ${i.companyName}` : ''}`],
    [`${i.frequency} · ${st.valuesIn.replace('{currency}', i.currency).replace('{unit}', st.unitShort[unit])}`],
    [st.exportNote],
    [],
    [st.particulars, ...periods],
  ];
  const body: Cell[][] = lines.map(l => [
    `${'  '.repeat(depth(l.key))}${lineLabel(st, l.key)}`,
    ...resolved.map(r => (typeof r.values[l.key] === 'number' ? round2((r.values[l.key] as number) / UNITS[unit]) : null)),
  ]);
  const ratioKeys = ratios(resolved[0]).filter(x => x.kind === kind).map(x => x.key)
    .filter(k => resolved.some(r => ratios(r).find(x => x.key === k)?.value !== null));
  const ratioRows: Cell[][] = ratioKeys.map(k => {
    const unitMark = ratios(resolved[0]).find(x => x.key === k)?.unit === '%' ? ' (%)' : ' (x)';
    return [`${st.ratios[k]}${unitMark}`, ...resolved.map(r => { const v = ratios(r).find(x => x.key === k)?.value; return v === null || v === undefined ? null : round2(v); })];
  });
  return [...meta, ...body, ...(ratioRows.length ? [[], [st.ratiosTitle], ...ratioRows] : [])];
}

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company';
const fileBase = (i: ExportInput) => `${slug(i.companyName)}-financial-statements-${i.frequency.toLowerCase()}-${new Date().toISOString().slice(0, 10)}`;

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The statement being viewed, as CSV (formula-injection safe via toCsv). */
export function downloadStatementCsv(i: ExportInput, kind: StatementKind): void {
  const [first, ...rest] = sheetRows(i, kind);
  save(new Blob(['﻿' + toCsv(first.map(c => (c === null ? '' : String(c))), rest)], { type: 'text/csv;charset=utf-8' }),
    `${fileBase(i)}-${slug(kindLabel(i.st, kind))}.csv`);
}

/** Every statement in one workbook, a sheet each. */
export async function downloadStatementsXlsx(i: ExportInput): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const kind of i.kinds) {
    const ws = XLSX.utils.aoa_to_sheet(sheetRows(i, kind));
    ws['!cols'] = [{ wch: 42 }, ...i.periods.map(() => ({ wch: 14 }))];
    // Sheet names: max 31 chars, no []:*?/\ .
    XLSX.utils.book_append_sheet(wb, ws, kindLabel(i.st, kind).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31));
  }
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  save(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fileBase(i)}.xlsx`);
}
