/**
 * Turns an uploaded financial document into sheets of text cells for
 * `lib/statementImport.ts`. Everything runs in the browser — the file is not
 * sent anywhere to be read (it is attached to the Finance_Updates record
 * separately, on save).
 *
 *  - Excel (.xlsx, .xlsm, .xls), OpenDocument (.ods), Numbers-exported CSV:
 *    SheetJS, every sheet. Date cells become "Mar 2026" so they read as periods.
 *  - CSV / TSV / TXT: parsed directly.
 *  - PDF: pdf.js text extraction. Text items are grouped into lines by their
 *    position; on each line the leading words are the label and the figures
 *    after it are right-aligned to the widest line, because statement PDFs
 *    leave a blank where a period has no figure. A scanned PDF has no text
 *    layer, so nothing can be read from it — the caller says so.
 * Both libraries are loaded only when a file of that kind is picked.
 */
import { parseDelimited, parseNumber, type Sheet } from '../lib/statementImport';

export const ACCEPTED_EXTENSIONS = ['.xlsx', '.xlsm', '.xls', '.ods', '.csv', '.tsv', '.txt', '.pdf'];
export const ACCEPT_ATTR = [...ACCEPTED_EXTENSIONS, 'application/pdf', 'text/csv',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.oasis.opendocument.spreadsheet'].join(',');
/** Zoho's File Upload limit is 20 MB per file; anything bigger is refused before reading. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class UnsupportedFileError extends Error { constructor() { super('UNSUPPORTED_FILE'); this.name = 'UnsupportedFileError'; } }

const ext = (name: string) => (name.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase();
export const isAcceptedFile = (f: File) => ACCEPTED_EXTENSIONS.includes(ext(f.name));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function readStatementFile(file: File): Promise<Sheet[]> {
  const e = ext(file.name);
  if (e === '.pdf') return readPdf(file);
  if (e === '.csv' || e === '.tsv' || e === '.txt') return [{ name: file.name, rows: parseDelimited(await file.text()) }];
  if (['.xlsx', '.xlsm', '.xls', '.ods'].includes(e)) return readWorkbook(file);
  throw new UnsupportedFileError();
}

async function readWorkbook(file: File): Promise<Sheet[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  return wb.SheetNames.map(name => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false });
    return {
      name,
      rows: rows.map(r => r.map(c => {
        if (c instanceof Date) return `${MONTHS[c.getMonth()]} ${c.getFullYear()}`;
        if (typeof c === 'number') return String(c);
        return c === null || c === undefined ? '' : String(c);
      })),
    };
  });
}

interface TextItem { str: string; x: number; y: number; w: number }

async function readPdf(file: File): Promise<Sheet[]> {
  const pdfjs = await import('pdfjs-dist');
  // Bundled by Vite as a plain .js worker (a static host may not serve .mjs with a JavaScript type).
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    const PdfWorker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker')).default;
    pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const sheets: Sheet[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 40); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      items.push({ str: it.str.trim(), x: it.transform[4], y: it.transform[5], w: it.width });
    }
    sheets.push({ name: `Page ${p}`, rows: pdfLines(items) });
  }
  return sheets;
}

/** Text items → rows of [label, …figures], figures right-aligned to the widest row. */
function pdfLines(items: TextItem[]): string[][] {
  const lines: TextItem[][] = [];
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find(l => Math.abs(l[0].y - it.y) <= 3);
    if (line) line.push(it); else lines.push([it]);
  }
  const split = lines.map(l => {
    const sorted = l.sort((a, b) => a.x - b.x);
    // A figure may be split into pieces ("1,234" "." "5"); join items that touch.
    const merged: TextItem[] = [];
    for (const it of sorted) {
      const prev = merged[merged.length - 1];
      if (prev && it.x - (prev.x + prev.w) < 1.5) { prev.str += it.str; prev.w = it.x + it.w - prev.x; } else merged.push({ ...it });
    }
    const tokens = merged.flatMap(m => m.str.split(/\s{2,}/));
    const firstFigure = tokens.findIndex(tok => parseNumber(tok) !== null || /^(19|20)\d{2}$/.test(tok) || /^[-–—]$/.test(tok));
    const label = (firstFigure < 0 ? tokens : tokens.slice(0, firstFigure)).join(' ');
    const figures = firstFigure < 0 ? [] : tokens.slice(firstFigure);
    return { label, figures };
  });
  const width = Math.max(0, ...split.map(s => s.figures.length));
  return split.map(s => [s.label, ...Array(width - s.figures.length).fill(''), ...s.figures]);
}
