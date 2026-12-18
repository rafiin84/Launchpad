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

/** Key metrics a document can carry as rows of their own (not statement lines). */
export type ImportMetricKey = 'customers' | 'employees' | 'burn' | 'runway' | 'mrr' | 'arr';

export interface ImportRow { label: string; key: string | null; metric?: ImportMetricKey | null; values: Array<number | null> }

export interface ImportResult {
  /** Value columns, as labelled in the document. */
  periods: string[];
  /** Every row that carried a figure, recognised or not. */
  rows: ImportRow[];
  /** Recognised lines → one value per period (first occurrence wins). */
  matched: Record<string, Array<number | null>>;
  /** Recognised key-metric rows (customers, headcount, burn …) → one value per period. */
  metrics: Partial<Record<ImportMetricKey, Array<number | null>>>;
  /** The unit the document says its figures are in, if it says. */
  unit: Unit | null;
  /** The currency the document is in, if it shows one (₹ / Rs. / INR → INR …). */
  currency: string | null;
  /** The document says it covers years ("for the year ended", "annual", "FY"): a "31 March 2025" column is a year, not a quarter. */
  annual: boolean;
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
  if (!s || s.length > 80) return false;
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
  // Word stems that survive typos in the source ("Depreciaton and amorisation expenses").
  if ((kind === 'income' || kind === null) && /\bdeprec|\bamorti[sz]|\bamoris/.test(n) && !/accumulated/.test(n)) return 'depreciation';
  const pools = kind ? [ALIASES.filter(a => a.kind === kind), ALIASES] : [ALIASES];
  for (const pool of pools) {
    const exact = pool.find(a => a.alias === n);
    if (exact) return exact.key;
    const padded = ` ${n} `;
    // A one-word name ("expenses", "cash") must be most of the label: "Revenue (net)" is revenue, "Pre-operative expenses" is not total expenses.
    const contained = pool.filter(a => a.alias.length >= 3 && padded.includes(` ${a.alias} `) && (a.alias.includes(' ') || a.alias.length >= n.length * 0.6))
      .sort((x, y) => y.alias.length - x.alias.length);
    // A loose match must cover most of the label, so "cash paid to suppliers" is not read as "cash".
    if (contained[0] && contained[0].alias.length >= n.length * 0.35) return contained[0].key;
  }
  return null;
}

/** Money metrics are in the document's unit (lakhs, millions …); counts and months are not. */
export const SCALED_METRICS: ReadonlySet<ImportMetricKey> = new Set(['burn', 'mrr', 'arr']);

const METRIC_ALIASES: Array<{ key: ImportMetricKey; aliases: string[] }> = [
  { key: 'mrr', aliases: ['mrr', 'monthly recurring revenue'] },
  { key: 'arr', aliases: ['arr', 'annual recurring revenue', 'annualised recurring revenue', 'annualized recurring revenue', 'annual run rate', 'arr run rate', 'revenue run rate'] },
  { key: 'burn', aliases: ['burn', 'burn rate', 'monthly burn', 'monthly burn rate', 'net burn', 'net burn rate', 'cash burn', 'monthly cash burn', 'average monthly burn'] },
  { key: 'runway', aliases: ['runway', 'cash runway', 'runway months', 'months of runway'] },
  { key: 'customers', aliases: ['customers', 'customer count', 'number of customers', 'no of customers', 'total customers', 'active customers', 'paying customers', 'clients', 'number of clients', 'active users', 'paying users'] },
  { key: 'employees', aliases: ['employees', 'employee count', 'number of employees', 'no of employees', 'headcount', 'head count', 'total headcount', 'team size', 'staff', 'fte', 'ftes', 'full time employees'] },
];

/** A label that names a key metric ("Monthly burn (₹ lakh)", "Headcount") — units and filler words removed first. */
export function matchMetric(label: string): ImportMetricKey | null {
  const n = normaliseLabel(label)
    .replace(/\b(in|rs|inr|usd|eur|gbp|lakhs?|lacs?|crores?|cr|mn|bn|millions?|thousands?|k|months?|mo|nos?|count|total|as of|as at|end of period|eop|average|avg)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!n) return null;
  for (const m of METRIC_ALIASES) if (m.aliases.includes(n)) return m.key;
  const padded = ` ${n} `;
  let best: { key: ImportMetricKey; len: number } | null = null;
  for (const m of METRIC_ALIASES) for (const a of m.aliases) {
    if (padded.includes(` ${a} `) && a.length >= n.length * 0.5 && (!best || a.length > best.len)) best = { key: m.key, len: a.length };
  }
  return best?.key ?? null;
}

/** The currency a document is written in, from its symbols / codes. Null when it shows none (or several). */
export function detectCurrency(text: string): string | null {
  const s = text.toLowerCase();
  const found = new Set<string>();
  if (/₹|\brs\.?\s*\d|\brs\.?\s*(in\s+)?(lakhs?|crores?|cr)\b|\binr\b|\brupees?\b|\(rs\.?\b/.test(s)) found.add('INR');
  if (/\$|\busd\b|us dollars?/.test(s)) found.add('USD');
  if (/€|\beur\b|\beuros?\b/.test(s)) found.add('EUR');
  if (/£|\bgbp\b/.test(s)) found.add('GBP');
  if (/\baed\b|\bdirhams?\b/.test(s)) found.add('AED');
  if (/\bsgd\b|s\$/.test(s)) found.add('SGD');
  // "S$" also matches "$": Singapore wins when both are only that.
  if (found.has('SGD') && found.has('USD') && !/\busd\b|(^|[^s])\$/.test(s)) found.delete('USD');
  return found.size === 1 ? [...found][0] : null;
}

const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
/** Period phrases as they appear in statement headers: "31 March 2025", "March 31, 2025", "Mar '25", "Q3 FY26", "H1 2025", "FY2024-25", "2024-25", "2025". */
const PERIOD_PHRASE = new RegExp([
  `(?:\\d{1,2}(?:st|nd|rd|th)?\\s+)?${MON},?\\s+(?:\\d{1,2}(?:st|nd|rd|th)?,?\\s+)?(?:19|20)\\d{2}`,
  `${MON}\\s*[-'’]\\s*\\d{2}(?!\\d)`,
  `\\bq[1-4]\\s*(?:fy\\s*)?['’]?\\s*(?:19|20)?\\d{2}(?:\\s*[-–/]\\s*\\d{2})?(?!\\d)`,
  `\\bh[12]\\s*(?:fy\\s*)?['’]?\\s*(?:19|20)?\\d{2}(?:\\s*[-–/]\\s*\\d{2})?(?!\\d)`,
  `\\b(?:fy|cy)\\s*['’]?\\s*(?:19|20)?\\d{2}(?:\\s*[-–/]\\s*\\d{2,4})?(?!\\d)`,
  `\\b(?:19|20)\\d{2}\\s*[-–/]\\s*\\d{2}(?!\\d)`,
  `\\b(?:19|20)\\d{2}\\b`,
].join('|'), 'gi');

const isFigure = (tok: string) => parseNumber(tok) !== null || /^[-–—]+$/.test(tok);

/**
 * One line of text (a PDF line, an OCR'd line, a Word paragraph) → cells:
 * the label, then the figures at its end. A line with no figures but period
 * phrases ("Particulars  As at 31 March 2025  As at 31 March 2024") becomes a
 * header row: [label, …periods].
 */
export function lineToCells(text: string): string[] {
  const clean = text.replace(/\u00a0/g, ' ').replace(/\s*([₹$€£¥])\s*/g, ' $1').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const toks = clean.split(' ');
  const figs: string[] = [];
  let i = toks.length - 1;
  while (i >= 0) {
    const tok = toks[i];
    const two = i > 0 ? `${toks[i - 1]}${tok}` : '';
    if (isFigure(tok)) { figs.unshift(tok); i--; continue; }
    // "₹ 1,234" / "( 1,234 )" split by OCR.
    if (two && isFigure(two)) { figs.unshift(two); i -= 2; continue; }
    if (/^(cr|crores?|lakhs?|mn|bn)$/i.test(tok) && figs.length === 0) { i--; continue; }
    break;
  }
  let label = toks.slice(0, i + 1).join(' ');
  // A year at the end of a label ("… for 2025") is a header, not a figure: put it back.
  if (figs.length && figs.every(f => /^(19|20)\d{2}$/.test(f))) { label = clean; figs.length = 0; }
  if (figs.length) return [label, ...figs];
  const phrases = [...clean.matchAll(PERIOD_PHRASE)];
  if (!phrases.length) return [clean];
  const head = clean.slice(0, phrases[0].index).replace(/\b(as at|as of|as on|for the (year|period|quarter|month)s? ended|year ended|period ended|quarter ended)\s*$/i, '').trim();
  return [head, ...phrases.map(m => m[0].trim())];
}

/** A piece of text on a page, with its position (y grows downward; h = text height). */
export interface Box { str: string; x0: number; x1: number; y: number; h: number }

/**
 * Text pieces with positions (a PDF's text items, OCR words) → table rows, the
 * way a person reads a statement: pieces on one line are joined into phrases,
 * figures are put in the column whose right edge they line up with (statement
 * figures are right-aligned), so a period with no figure stays blank instead
 * of shifting the next figure into it. Header text above the first figure row
 * (even when it wraps: "For the year ended / 31st March 2025") is joined per
 * column into one header cell.
 */
export function layoutRows(boxes: Box[]): string[][] {
  const items = boxes.filter(b => b.str.trim());
  if (!items.length) return [];
  const hs = items.map(b => b.h).filter(h => h > 0).sort((a, b) => a - b);
  const H = hs[Math.floor(hs.length / 2)] || 10;

  // 1. Lines: pieces whose vertical centres are close.
  const lines: Box[][] = [];
  for (const b of [...items].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const line = lines[lines.length - 1];
    const y = line ? line.reduce((n, x) => n + x.y, 0) / line.length : 0;
    if (line && Math.abs(y - b.y) <= H * 0.6) line.push(b); else lines.push([b]);
  }
  // 2. Phrases: pieces of a line closer than about a character gap.
  type Phrase = { str: string; x0: number; x1: number; fig: boolean };
  const phrased = lines.map(l => {
    const out: Phrase[] = [];
    for (const b of l.sort((a, b) => a.x0 - b.x0)) {
      const prev = out[out.length - 1];
      if (prev && b.x0 - prev.x1 < H * 0.9) { prev.str += (b.x0 - prev.x1 > H * 0.15 ? ' ' : '') + b.str.trim(); prev.x1 = Math.max(prev.x1, b.x1); }
      else out.push({ str: b.str.trim(), x0: b.x0, x1: b.x1, fig: false });
    }
    for (const ph of out) ph.fig = isFigure(ph.str.replace(/\s+/g, ''));
    return out;
  });
  // A figure only counts when something that isn't a figure (its label) comes before it on the line.
  const figuresOf = (l: Phrase[]) => { const first = l.findIndex(p => !p.fig); return first < 0 ? [] : l.slice(first + 1).filter(p => p.fig); };

  // 3. Columns: clusters of figure right edges (≥ 2 figures, so a stray number makes no column).
  const rights = phrased.flatMap(figuresOf).map(p => p.x1).sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const r of rights) {
    const c = clusters[clusters.length - 1];
    if (c && r - c[c.length - 1] <= H * 2.5) c.push(r); else clusters.push([r]);
  }
  const cols = clusters.filter(c => c.length >= 2).map(c => c[Math.floor(c.length / 2)]);
  if (!cols.length) return phrased.map(l => [l.map(p => p.str).join(' ')]);
  const nearest = (x: number) => cols.reduce((best, c, i) => (Math.abs(c - x) < Math.abs(cols[best] - x) ? i : best), 0);
  const labelEdge = Math.min(...phrased.flatMap(figuresOf).map(p => p.x0)) - H;

  // 4. Header: text right of the labels, above the first row with figures, joined per column by its centre.
  const firstData = phrased.findIndex(l => figuresOf(l).length > 0);
  const head: string[][] = cols.map(() => []);
  phrased.slice(0, Math.max(firstData, 0)).forEach(l => l.forEach(p => {
    if (p.x1 < labelEdge) return;
    const centre = (p.x0 + p.x1) / 2;
    // Compare the centre with each column's span: figures end at the column edge, headers sit over them.
    const i = cols.reduce((best, c, k) => (Math.abs(c - H * 2 - centre) < Math.abs(cols[best] - H * 2 - centre) ? k : best), 0);
    head[i].push(p.str);
  }));
  const rows: string[][] = [];
  // "Amount (Rs in Lakhs)" above a column is the unit, not part of its period (the unit is still read from the text).
  const cleanHead = (t: string) => t.replace(/\bamount\s*\([^)]*\)\.?/gi, ' ').replace(/[_|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (head.some(h => h.length)) rows.push(['', ...head.map(h => cleanHead(h.join(' ')))]);
  // Headings above the first figure ("ASSETS", "Non-current assets", "INCOME") are kept as rows: they set the section.
  for (const l of phrased.slice(0, Math.max(firstData, 0))) {
    const label = l.filter(p => p.x1 < labelEdge).map(p => p.str).join(' ');
    if (label) rows.push([label, ...cols.map(() => '')]);
  }
  const unitNote = phrased.slice(0, Math.max(firstData, 0)).flat().map(p => p.str).join(' ');
  if (/\b(lakhs?|lacs?|crores?|millions?|thousands?|billions?)\b/i.test(unitNote)) rows.unshift([unitNote.slice(0, 120)]);
  for (const l of phrased.slice(Math.max(firstData, 0))) {
    const figs = figuresOf(l);
    const labelParts = figs.length ? l.slice(0, l.indexOf(figs[0])).filter(p => !p.fig || p.x1 < labelEdge) : l;
    const row: string[] = [labelParts.map(p => p.str).join(' '), ...cols.map(() => '')];
    for (const f of figs) {
      if (f.x1 < labelEdge) continue;
      const i = nearest(f.x1);
      row[i + 1] = row[i + 1] ? row[i + 1] : f.str.replace(/\s+/g, '');
    }
    rows.push(row);
  }
  return rows;
}

/** Lines of cells → rows right-aligned to the widest line (a period with no figure leaves a blank, not a shift). */
export function alignRows(lines: string[][]): string[][] {
  const width = Math.max(0, ...lines.map(l => l.length - 1));
  return lines.filter(l => l.length).map(([label, ...rest]) => [label, ...Array(width - rest.length).fill(''), ...rest]);
}

export function detectUnit(text: string): Unit | null {
  const s = text.toLowerCase();
  // Short forms ("cr", "mn", "bn") count only next to a currency, "in", a bracket or a figure — on their
  // own they turn up in OCR noise (a signature read as "mn"), and a wrong unit scales every figure.
  const near = (w: string, afterFigure = false) => new RegExp(`(\\bin\\s+|\\(\\s*|rs\\.?\\s*|inr\\s*|usd\\s*|[₹$€£]\\s*${afterFigure ? '|\\d[\\d,.]*\\s*' : ''})${w}\\b`);
  // "9,408 Cr" is how Indian figures are often written, so "Cr" after a figure counts too.
  if (/\bcrores?\b/.test(s) || near('crs?\\.?', true).test(s)) return 'crores';
  if (/\b(lakhs?|lacs?)\b/.test(s)) return 'lakhs';
  if (/\bbillions?\b/.test(s) || near('bn').test(s)) return 'billions';
  // "000,000" counts only as a header unit ("(000,000)", "'000,000", "in 000,000s"): a figure such as
  // 8,000,000 or (1,000,000) contains it too, and must not turn the whole document into millions.
  if (/\bmillions?\b/.test(s) || near('mn').test(s) || /\$\s*m\b|\(\s*['’]?000,?000\s*\)|(^|[^\d,])['’]000,?000\b|\bin\s+['’]?000,?000s?\b/.test(s)) return 'millions';
  if (/\b(in\s+)?thousands?\b|['’]000s?\b|\bin 000s?\b|\(000\)/.test(s)) return 'thousands';
  return null;
}

// ─── Balance-sheet sections ──────────────────────────────────────────────────

/** Where a balance-sheet row sits: non-current / current assets, non-current / current liabilities, equity. */
export type Section = 'nca' | 'ca' | 'ncl' | 'cl' | 'eq';

/** A heading row that opens a balance-sheet section ("Non-current assets", "Current liabilities", "Equity"). */
export function sectionOfHeading(text: string): Section | null {
  const s = normaliseLabel(text);
  if (/^total\b/.test(s)) return null;
  if (/\bnon current assets\b|\blong term assets\b|\bfixed assets\b$/.test(s)) return 'nca';
  if (/\bnon current liabilities\b|\blong term liabilities\b/.test(s)) return 'ncl';
  if (/\bcurrent assets\b/.test(s)) return 'ca';
  if (/\bcurrent liabilities\b/.test(s)) return 'cl';
  if (/^(shareholders |stockholders )?equity$|^equity share capital and reserves$|^shareholders funds$/.test(s)) return 'eq';
  return null;
}

/**
 * A row whose meaning depends on the section it sits in ("Provisions", "Other
 * financial assets", "Borrowings", "Deferred tax"): the line it belongs to there.
 * Checked before the usual names, so "Bank balances other than cash" is not cash.
 */
function sectionLine(label: string, section: Section | null): string | null {
  const n = normaliseLabel(label);
  if (/outstanding dues|trade payables?|sundry creditors|accounts payable/.test(n)) return 'accountsPayable';
  if (!section || section === 'eq') return null;
  const asset = section === 'nca' || section === 'ca';
  const current = section === 'ca' || section === 'cl';
  if (/\bborrowings?\b|\bloans? from\b|\bdebt\b/.test(n) && !asset) return current ? 'shortTermDebt' : 'longTermDebt';
  if (/bank balances? other than|other bank balances|\bother financial (assets|liabilities)\b|\bprovisions?\b|\bdeferred tax\b|capital work in progress|\bsecurity deposits?\b|\bloans?\b|\badvances?\b|\bother (current |non current )?(assets|liabilities)\b|\blease liabilit|\bincome tax (assets|liabilities)\b|\bcurrent tax\b/.test(n)) {
    return asset ? (current ? 'otherCurrentAssets' : 'otherNonCurrentAssets') : (current ? 'otherCurrentLiabilities' : 'otherNonCurrentLiabilities');
  }
  if (/\binvestments?\b/.test(n)) return section === 'nca' ? 'longTermInvestments' : section === 'ca' ? 'otherCurrentAssets' : null;
  return null;
}

/** Lines several rows add up to (every "other …" row of a section, both kinds of trade payables): their rows are summed. */
const SUMMED_LINES: ReadonlySet<string> = new Set(['otherNonCurrentAssets', 'otherCurrentAssets', 'otherCurrentLiabilities', 'otherNonCurrentLiabilities', 'accountsPayable']);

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
  let section: Section | null = null;
  let heading = '';
  const out: ImportRow[] = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i];
    const labelAt = r.findIndex(c => /[a-z]/i.test(c) && parseNumber(c) === null);
    if (labelAt < 0) continue;
    const label = r.slice(labelAt, periodCols.find(j => j > labelAt) ?? r.length).filter(c => /[a-z]/i.test(c) && parseNumber(c) === null).join(' ');
    const values = periodCols.map(j => (j > labelAt ? parseNumber(r[j] ?? '') : null));
    if (values.every(v => v === null)) {
      // A heading row: it may say which statement follows, or which part of the balance sheet.
      const k = kindOfHeading(label);
      if (k) { kind = k; if (k !== 'balance') section = null; }
      section = sectionOfHeading(label) ?? section;
      heading = label;
      continue;
    }
    // A bare "Total" adds up the block under the last heading: "EXPENSES … Total" is total expenses.
    if (/^\s*(sub\s*)?total\s*$/i.test(label) && heading) {
      const k = matchLine(`total ${heading}`, kind);
      if (k) { out.push({ label: `${label} (${heading})`, key: k, metric: null, values }); continue; }
    }
    const metric = matchMetric(label);
    const inBalance = kind === 'balance' || (kind === null && section !== null);
    const key = metric ? null : (inBalance ? sectionLine(label, section) : null) ?? matchLine(label, kind);
    out.push({ label, key, metric, values });
    // "Total current assets" closes the current-assets section, and so on.
    if (/^\s*total\b/i.test(label) && section && sectionOfHeading(label.replace(/^\s*total\s*/i, '')) === section) section = null;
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
  const allRows: Array<{ label: string; key: string | null; metric: ImportMetricKey | null; byCol: Map<number, number | null> }> = [];
  for (const p of parsed) {
    const cols = p.periods.map(colOf);
    for (const r of p.rows) allRows.push({ label: r.label, key: r.key, metric: r.metric ?? null, byCol: new Map(cols.map((c, k) => [c, r.values[k]])) });
  }
  const rows: ImportRow[] = allRows.map(r => ({ label: r.label, key: r.key, metric: r.metric, values: periods.map((_, c) => r.byCol.get(c) ?? null) }));
  const matched: Record<string, Array<number | null>> = {};
  for (const r of rows) {
    if (!r.key) continue;
    if (!matched[r.key]) { matched[r.key] = [...r.values]; continue; }
    // A line several rows add up to: sum them, period by period (a blank stays blank only if every row is blank).
    if (SUMMED_LINES.has(r.key)) matched[r.key] = matched[r.key].map((v, c) => (v === null && r.values[c] === null ? null : Math.round(((v ?? 0) + (r.values[c] ?? 0)) * 100) / 100));
  }
  const metrics: ImportResult['metrics'] = {};
  for (const r of rows) if (r.metric && !metrics[r.metric]) metrics[r.metric] = r.values;
  const text = sheets.flatMap(s => [s.name, ...s.rows.slice(0, 15).flat()]).join(' ');
  const allText = sheets.flatMap(s => [s.name, ...s.rows.flat()]).join(' ');
  const annual = /\b(years? ended|for the year|financial year|annual|fiscal year|\bfy\s*['’]?\d)/i.test(allText);
  return { periods, rows, matched, metrics, unit: detectUnit(text) ?? detectUnit(allText), currency: detectCurrency(allText), annual };
}

/**
 * Which column is the report's own period: one whose label names it, else the
 * latest-dated column, else the last one. -1 when there are no columns.
 */
export function pickPeriodColumn(periods: string[], f: Frequency, year: number, number: number): number {
  if (!periods.length) return -1;
  const hit = exactPeriodColumn(periods, f, year, number);
  if (hit >= 0) return hit;
  const guesses = periods.map(parsePeriodLabel);
  const keyed = guesses.map((g, i) => ({ i, k: g ? g.year * 12 + (g.endMonth ?? (g.quarter ? g.quarter * 3 : g.half ? g.half * 6 : 12)) : -1 }));
  const dated = keyed.filter(x => x.k >= 0);
  if (dated.length) return dated.sort((a, b) => b.k - a.k)[0].i;
  return periods.length - 1;
}

/** The column whose label names exactly this report period, or -1. */
export function exactPeriodColumn(periods: string[], f: Frequency, year: number, number: number): number {
  const endMonth = f === 'Monthly' ? number : f === 'Quarterly' ? number * 3 : f === 'Half-yearly' ? number * 6 : 12;
  const guesses = periods.map(parsePeriodLabel);
  return guesses.findIndex(g => {
    if (!g || g.year !== year) return false;
    if (f === 'Yearly') return g.quarter === null && g.half === null && (g.endMonth === null || g.endMonth === 12 || g.endMonth === 3);
    if (f === 'Quarterly') return g.quarter === number || (g.quarter === null && g.endMonth === endMonth);
    if (f === 'Half-yearly') return g.half === number || (g.half === null && g.endMonth === endMonth);
    return g.endMonth === endMonth;
  });
}

/**
 * The report period a column label names, read in the frequency being
 * reported where it fits ("Mar 2025" is Q1 2025 for a quarterly report, the
 * year 2025 for a yearly one). A quarter / half / FY / bare year decides the
 * frequency itself. Null when the label names no year.
 */
export function periodFromLabel(label: string, current: Frequency, annual = false): { frequency: Frequency; year: number; number: number } | null {
  const g = parsePeriodLabel(label);
  if (!g) return null;
  if (g.quarter) return { frequency: 'Quarterly', year: g.year, number: g.quarter };
  if (g.half) return { frequency: 'Half-yearly', year: g.year, number: g.half };
  if (g.endMonth === null || annual || /\b(fy|cy)|year/i.test(label)) return { frequency: 'Yearly', year: g.year, number: 1 };
  const m = g.endMonth;
  if (current === 'Monthly') return { frequency: 'Monthly', year: g.year, number: m };
  if (current === 'Quarterly' && m % 3 === 0) return { frequency: 'Quarterly', year: g.year, number: m / 3 };
  if (current === 'Half-yearly' && m % 6 === 0) return { frequency: 'Half-yearly', year: g.year, number: m / 6 };
  if (current === 'Yearly') return { frequency: 'Yearly', year: g.year, number: 1 };
  return { frequency: 'Monthly', year: g.year, number: m };
}

/** The column for the period just before this column's (e.g. 2024 beside 2025), or -1. */
export function previousColumn(periods: string[], column: number): number {
  const key = (l: string) => { const g = parsePeriodLabel(l); return g ? g.year * 12 + (g.endMonth ?? (g.quarter ? g.quarter * 3 : g.half ? g.half * 6 : 12)) : null; };
  const here = key(periods[column] ?? '');
  if (here === null) return -1;
  let best = -1, bestKey = -Infinity;
  periods.forEach((p, i) => { const k = key(p); if (i !== column && k !== null && k < here && k > bestKey) { best = i; bestKey = k; } });
  return best;
}

/** The key metrics of one column; money metrics multiplied out to whole units, counts and months as they are. */
export function metricsForColumn(result: ImportResult, column: number, multiplier: number): Partial<Record<ImportMetricKey, number>> {
  const out: Partial<Record<ImportMetricKey, number>> = {};
  if (column < 0) return out;
  for (const [key, vals] of Object.entries(result.metrics) as Array<[ImportMetricKey, Array<number | null>]>) {
    // A metric stated once ("Employees 5,500" in a paragraph) belongs to the document's period, whichever column that is.
    const given = vals.filter((x): x is number => typeof x === 'number');
    const v = typeof vals[column] === 'number' ? vals[column] : given.length === 1 ? given[0] : null;
    if (typeof v === 'number') out[key] = SCALED_METRICS.has(key) ? Math.round(v * multiplier * 100) / 100 : v;
  }
  return out;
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
