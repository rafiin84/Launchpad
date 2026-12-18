/**
 * Reading financial statements out of an uploaded document — pure (no I/O).
 *
 * `services/statementFileReader.ts` turns a file (Excel, CSV, PDF …) into
 * sheets of text cells; this turns those cells into statement lines × periods:
 *  1. a header row of period labels (2024, FY25, Q3 2026, Mar 2026 …) decides
 *     the value columns — otherwise every column that mostly holds numbers;
 *  2. each row's label is matched to a statement line by its usual names
 *     (`LINES[].aliases`), preferring the statement the sheet / heading is about;
 *  3. numbers are read the way statements print them: thousands separators,
 *     currency symbols, "(1,234)" for a negative, "-" / "—" for nothing.
 * Ratio rows (margins, per-share figures, growth %) are skipped — the app
 * works those out itself. Nothing here guesses a figure: an unreadable cell is
 * empty, and the user checks the result before it is used.
 */
import { LINES, type StatementKind, type StatementValues, type Unit } from './financeStatements';
import type { Frequency } from './financeReports';

export interface Sheet { name: string; rows: string[][] }

export interface ImportRow { label: string; key: string | null; values: Array<number | null> }

export interface ImportResult {
  /** Value columns, as labelled in the document. */
  periods: string[];
  /** Every row that carried a figure, recognised or not. */
  rows: ImportRow[];
  /** Recognised lines → one value per period (first occurrence wins). */
  matched: Record<string, Array<number | null>>;
  /** The unit the document says its figures are in, if it says. */
  unit: Unit | null;
}

// ─── Cells ───────────────────────────────────────────────────────────────────

/** A printed figure → number. "(1,234.5)" → -1234.5; "₹ 12,000" → 12000; "-" → null; "12%" → null. */
export function parseNumber(cell: string): number | null {
  let s = cell.trim();
  if (!s || /%$/.test(s)) return null;
  if (/^[-–—]+$/.test(s) || /^(n\/?a|nil|none)$/i.test(s)) return null;
  s = s.replace(/^(rs\.?|inr|usd|eur|gbp|aed|sgd|jpy)\s*/i, '')
    // A unit printed after the figure ("12,800 Cr", "4.2 Mn") — the unit itself is picked up from the text by detectUnit.
    .replace(/\s*(crores?|cr\.?|lakhs?|lacs?|mn|bn|million|billion|thousand)$/i, '')
    .replace(/[₹$€£¥\s]/g, '');
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (/^[-–—]/.test(s)) { negative = !negative; s = s.slice(1); }
  if (/[-–—]$/.test(s)) { negative = !negative; s = s.slice(0, -1); }
  if (!/^\d[\d,]*(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export interface PeriodGuess { year: number; endMonth: number | null; quarter: number | null; half: number | null }

/** "Q3 2026", "FY26", "Mar 2026", "2026-03", "H1 FY2025", "2024" → what it names. Null when it names no year. */
export function parsePeriodLabel(label: string): PeriodGuess | null {
  const s = label.toLowerCase().replace(/[’']/g, '');
  let year: number | null = null;
  const four = s.match(/(19|20)\d{2}(?!\d)/g);
  if (four) year = Number(four[four.length - 1]);
  // "FY2025-26" / "2025-26" name the year ending in 26.
  const span = s.match(/(19|20)(\d{2})\s*[-–/]\s*(\d{2})(?!\d)/);
  if (span) year = Number(`${span[1]}${span[3]}`);
  if (year === null) {
    const fy = s.match(/(?:fy|cy|q[1-4]|h[12]|[a-z]{3})\s*[-' ]?\s*(\d{2})(?!\d)/);
    if (fy) year = 2000 + Number(fy[1]);
  }
  if (year === null) return null;
  const q = s.match(/q\s*([1-4])/);
  const h = s.match(/h\s*([12])(?!\d)/);
  let endMonth: number | null = null;
  const monthHits = MONTHS.map((m, i) => ({ i, at: s.indexOf(m) })).filter(m => m.at >= 0).sort((a, b) => a.at - b.at);
  if (monthHits.length) endMonth = monthHits[monthHits.length - 1].i + 1;
  const numeric = s.match(/(19|20)\d{2}\s*[-/.]\s*(\d{1,2})(?!\d)/) ?? s.match(/(?<!\d)(\d{1,2})\s*[-/.]\s*(?:19|20)\d{2}/);
  if (endMonth === null && numeric && !span) {
    const m = Number(numeric[2] ?? numeric[1]);
    if (m >= 1 && m <= 12) endMonth = m;
  }
  return { year, endMonth, quarter: q ? Number(q[1]) : null, half: h ? Number(h[1]) : null };
}

const looksLikePeriod = (cell: string) => {
  const s = cell.trim();
  if (!s || s.length > 30) return false;
  if (/^(19|20)\d{2}$/.test(s)) return true;
  return /(fy|cy|q[1-4]|h[12]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|(19|20)\d{2})/i.test(s) && parsePeriodLabel(s) !== null;
};

/** Normalised label: lower-case words, "&" → "and", numbering and "Less:" / "Add:" dropped. */
export function normaliseLabel(label: string): string {
  return label.toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^\s*(\(?[0-9ivx]+[.)]|\(?[a-h][.)])\s+/, '')
    .replace(/\b(less|add|of which)\s*:/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const RATIO_WORDS = /\b(margin|ratio|per share|eps|growth|yield|days|percentage|percent|turnover ratio)\b/;

/** The statement a heading, sheet name or note is about. */
export function kindOfHeading(text: string): StatementKind | null {
  const s = text.toLowerCase();
  if (/balance\s*sheet|financial position|assets and liabilities/.test(s)) return 'balance';
  if (/cash\s*flow/.test(s)) return 'cashflow';
  if (/income statement|profit\s*(and|&)?\s*loss|p\s*&\s*l|\bp\s*l\b|statement of operations|operations statement|earnings/.test(s)) return 'income';
  return null;
}

const ALIASES = LINES.flatMap(l => l.aliases.map(a => ({ key: l.key, kind: l.kind, alias: a })));

/**
 * The statement line a row label names, or null. An exact name wins; then the
 * longest name the label contains as whole words. When the sheet is known to
 * be one statement, lines of that statement are preferred.
 */
export function matchLine(label: string, kind: StatementKind | null): string | null {
  const n = normaliseLabel(label);
  if (!n || RATIO_WORDS.test(n)) return null;
  const pools = kind ? [ALIASES.filter(a => a.kind === kind), ALIASES] : [ALIASES];
  for (const pool of pools) {
    const exact = pool.find(a => a.alias === n);
    if (exact) return exact.key;
    const padded = ` ${n} `;
    const contained = pool.filter(a => a.alias.length >= 3 && padded.includes(` ${a.alias} `)).sort((x, y) => y.alias.length - x.alias.length);
    // A loose match must cover most of the label, so "cash paid to suppliers" is not read as "cash".
    if (contained[0] && contained[0].alias.length >= n.length * 0.35) return contained[0].key;
  }
  return null;
}

export function detectUnit(text: string): Unit | null {
  const s = text.toLowerCase();
  if (/\b(in\s+)?(crores?|crs?\.?)\b|rs\.?\s*cr\b|₹\s*cr\b/.test(s)) return 'crores';
  if (/\b(lakhs?|lacs?)\b/.test(s)) return 'lakhs';
  if (/\b(in\s+)?billions?\b|\bbn\b/.test(s)) return 'billions';
  if (/\b(in\s+)?millions?\b|\bmn\b|\$\s*m\b|000,000/.test(s)) return 'millions';
  if (/\b(in\s+)?thousands?\b|['’]000s?\b|\bin 000s?\b|\(000\)/.test(s)) return 'thousands';
  return null;
}

// ─── Sheets → statements ─────────────────────────────────────────────────────

interface Parsed { periods: string[]; rows: ImportRow[] }

function parseSheet(sheet: Sheet): Parsed {
  const rows = sheet.rows.map(r => r.map(c => (c ?? '').toString().trim()));
  const width = Math.max(0, ...rows.map(r => r.length));

  // Header: the first row with ≥1 period-looking cells and no other figures.
  let headerAt = -1;
  let periodCols: number[] = [];
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cols = rows[i].map((c, j) => (looksLikePeriod(c) ? j : -1)).filter(j => j >= 0);
    const others = rows[i].filter((c, j) => !cols.includes(j) && parseNumber(c) !== null);
    if (cols.length >= 1 && others.length === 0 && cols.some(j => j > 0)) { headerAt = i; periodCols = cols.filter(j => j > 0); break; }
  }
  if (headerAt < 0) {
    // No period header: every column (after the first) that holds a figure in ≥ 30% of the rows with a label.
    const labelled = rows.filter(r => r.some(c => /[a-z]/i.test(c) && parseNumber(c) === null));
    for (let j = 1; j < width; j++) {
      const hits = labelled.filter(r => parseNumber(r[j] ?? '') !== null).length;
      if (labelled.length && hits / labelled.length >= 0.3) periodCols.push(j);
    }
  }
  const periods = periodCols.map((j, k) => (headerAt >= 0 ? rows[headerAt][j] : `#${k + 1}`));

  let kind = kindOfHeading(sheet.name);
  const out: ImportRow[] = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i];
    const labelAt = r.findIndex(c => /[a-z]/i.test(c) && parseNumber(c) === null);
    if (labelAt < 0) continue;
    const label = r.slice(labelAt, periodCols.find(j => j > labelAt) ?? r.length).filter(c => /[a-z]/i.test(c) && parseNumber(c) === null).join(' ');
    const values = periodCols.map(j => (j > labelAt ? parseNumber(r[j] ?? '') : null));
    if (values.every(v => v === null)) {
      // A heading row: it may say which statement follows.
      kind = kindOfHeading(label) ?? kind;
      continue;
    }
    out.push({ label, key: matchLine(label, kind), values });
  }
  return { periods, rows: out };
}

/** Every sheet → one result, merged by period label (a period found on two sheets is one column). */
export function importStatements(sheets: Sheet[]): ImportResult {
  const periods: string[] = [];
  const colOf = (label: string) => {
    const norm = label.trim().toLowerCase();
    let i = periods.findIndex(p => p.trim().toLowerCase() === norm);
    if (i < 0) { periods.push(label.trim()); i = periods.length - 1; }
    return i;
  };
  const parsed = sheets.map(parseSheet);
  const allRows: Array<{ label: string; key: string | null; byCol: Map<number, number | null> }> = [];
  for (const p of parsed) {
    const cols = p.periods.map(colOf);
    for (const r of p.rows) allRows.push({ label: r.label, key: r.key, byCol: new Map(cols.map((c, k) => [c, r.values[k]])) });
  }
  const rows: ImportRow[] = allRows.map(r => ({ label: r.label, key: r.key, values: periods.map((_, c) => r.byCol.get(c) ?? null) }));
  const matched: Record<string, Array<number | null>> = {};
  for (const r of rows) if (r.key && !matched[r.key]) matched[r.key] = r.values;
  const text = sheets.flatMap(s => [s.name, ...s.rows.slice(0, 15).flat()]).join(' ');
  return { periods, rows, matched, unit: detectUnit(text) };
}

/**
 * Which column is the report's own period: one whose label names it, else the
 * latest-dated column, else the last one. -1 when there are no columns.
 */
export function pickPeriodColumn(periods: string[], f: Frequency, year: number, number: number): number {
  if (!periods.length) return -1;
  const endMonth = f === 'Monthly' ? number : f === 'Quarterly' ? number * 3 : f === 'Half-yearly' ? number * 6 : 12;
  const guesses = periods.map(parsePeriodLabel);
  const hit = guesses.findIndex(g => {
    if (!g || g.year !== year) return false;
    if (f === 'Yearly') return g.quarter === null && g.half === null && (g.endMonth === null || g.endMonth === 12 || g.endMonth === 3);
    if (f === 'Quarterly') return g.quarter === number || (g.quarter === null && g.endMonth === endMonth);
    if (f === 'Half-yearly') return g.half === number || (g.half === null && g.endMonth === endMonth);
    return g.endMonth === endMonth;
  });
  if (hit >= 0) return hit;
  const keyed = guesses.map((g, i) => ({ i, k: g ? g.year * 12 + (g.endMonth ?? (g.quarter ? g.quarter * 3 : g.half ? g.half * 6 : 12)) : -1 }));
  const dated = keyed.filter(x => x.k >= 0);
  if (dated.length) return dated.sort((a, b) => b.k - a.k)[0].i;
  return periods.length - 1;
}

/** The figures of one column, multiplied out to whole units. */
export function valuesForColumn(result: ImportResult, column: number, multiplier: number): StatementValues {
  const out: StatementValues = {};
  if (column < 0) return out;
  for (const [key, vals] of Object.entries(result.matched)) {
    const v = vals[column];
    if (typeof v === 'number') out[key] = Math.round(v * multiplier * 100) / 100;
  }
  return out;
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

/** RFC-4180-ish CSV/TSV → rows. The delimiter (comma, semicolon or tab) is the one most used in the first lines. */
export function parseDelimited(text: string): string[][] {
  const head = text.split(/\r?\n/).slice(0, 20).join('\n');
  const delim = ([',', '\t', ';'] as const).map(d => ({ d, n: head.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}
