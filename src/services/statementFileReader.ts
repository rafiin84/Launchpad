/**
 * Turns an uploaded financial document into sheets of text cells for
 * `lib/statementImport.ts`. Everything runs in the browser — the file is not
 * sent anywhere to be read (it is attached to the Finance_Updates record
 * separately, on save).
 *
 *  - Excel (.xlsx, .xlsm, .xls), OpenDocument (.ods), Numbers-exported CSV:
 *    SheetJS, every sheet. Date cells become "Mar 2026" so they read as periods.
 *  - CSV / TSV / TXT: parsed directly.
 *    Also Apple Numbers (.numbers), web pages / HTML tables (.html, .htm) and
 *    Excel 2003 XML (.xml).
 *  - Word (.docx): JSZip + the document XML — every table becomes a sheet
 *    (named after the paragraph above it, which usually says which statement
 *    it is), and the remaining paragraphs another, line by line.
 *  - PDF: pdf.js text extraction. Text items are grouped into lines by their
 *    position; on each line the leading words are the label and the figures
 *    after it are right-aligned to the widest line, because statement PDFs
 *    leave a blank where a period has no figure. A scanned PDF (no text
 *    layer) is rendered page by page and read with OCR instead.
 *  - Images (.png, .jpg, .webp, .bmp, .gif) — a photo or screenshot of a
 *    statement: OCR (tesseract.js, in the browser; only the engine and English
 *    language data are downloaded from its CDN, never the document).
 * Every library is loaded only when a file of that kind is picked.
 */
import { alignRows, layoutRows, lineToCells, parseDelimited, parseNumber, type Box, type Sheet } from '../lib/statementImport';

const SHEET_EXT = ['.xlsx', '.xlsm', '.xls', '.ods', '.numbers', '.html', '.htm', '.xml'];
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'];
export const ACCEPTED_EXTENSIONS = [...SHEET_EXT, '.csv', '.tsv', '.txt', '.pdf', '.docx', ...IMAGE_EXT];
export const ACCEPT_ATTR = [...ACCEPTED_EXTENSIONS, 'application/pdf', 'text/csv', 'image/*',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].join(',');

/** What a slow read (OCR) reports while it runs: a stage and 0–1. */
export type ReadProgress = (p: { stage: 'ocr' | 'reading'; progress: number; page?: number; pages?: number }) => void;
/** Zoho's File Upload limit is 20 MB per file; anything bigger is refused before reading. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class UnsupportedFileError extends Error { constructor() { super('UNSUPPORTED_FILE'); this.name = 'UnsupportedFileError'; } }

const ext = (name: string) => (name.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase();
export const isAcceptedFile = (f: File) => ACCEPTED_EXTENSIONS.includes(ext(f.name));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function readStatementFile(file: File, onProgress?: ReadProgress): Promise<Sheet[]> {
  const e = ext(file.name);
  if (e === '.pdf') return readPdf(file, onProgress);
  if (e === '.csv' || e === '.tsv') return [{ name: file.name, rows: parseDelimited(await file.text()) }];
  if (e === '.txt') return readText(file);
  if (e === '.docx') return readDocx(file);
  if (SHEET_EXT.includes(e)) return readWorkbook(file);
  if (IMAGE_EXT.includes(e)) return [{ name: file.name, rows: layoutRows(await ocr([file], onProgress)) }];
  throw new UnsupportedFileError();
}

/** A .txt export: delimited if it looks delimited, else line by line like a PDF. */
async function readText(file: File): Promise<Sheet[]> {
  const text = await file.text();
  const head = text.split(/\r?\n/).slice(0, 20);
  const delimited = head.filter(l => /[\t;,]/.test(l) && l.split(/[\t;,]/).length >= 3).length >= Math.min(3, head.length);
  return [{ name: file.name, rows: delimited ? parseDelimited(text) : alignRows(text.split(/\r?\n/).map(l => lineToCells(l.replace(/\t/g, '  ')))) }];
}

/** .docx: tables → a sheet each (named after the paragraph above), other paragraphs → one sheet, line by line. */
async function readDocx(file: File): Promise<Sheet[]> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('Not a Word document');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const paraText = (p: Element) => [...p.getElementsByTagNameNS(W, '*')]
    .map(n => (n.localName === 't' ? n.textContent ?? '' : n.localName === 'tab' ? '  ' : '')).join('');
  // A paragraph's own text, or (for a table cell) the text of the paragraphs inside it.
  const textOf = (el: Element) => (el.localName === 'p' ? paraText(el) : [...el.getElementsByTagNameNS(W, 'p')].map(paraText).join(' ')).trim();
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  if (!body) return [];
  const sheets: Sheet[] = [];
  const lines: string[][] = [];
  let lastHeading = '';
  for (const node of [...body.children]) {
    if (node.localName === 'tbl') {
      const rows = [...node.getElementsByTagNameNS(W, 'tr')].map(tr => [...tr.getElementsByTagNameNS(W, 'tc')].map(textOf));
      sheets.push({ name: lastHeading || `Table ${sheets.length + 1}`, rows });
    } else if (node.localName === 'p') {
      const t = textOf(node);
      if (!t) continue;
      const cells = lineToCells(t);
      lines.push(cells);
      // A line with no figures is a heading ("Balance Sheet as at 31 March 2025 (₹ in crores)"): it names the next table.
      if (!cells.slice(1).some(c => parseNumber(c) !== null)) lastHeading = t.slice(0, 160);
    }
  }
  if (lines.some(l => l.length > 1)) sheets.push({ name: file.name, rows: alignRows(lines) });
  return sheets;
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

async function readPdf(file: File, onProgress?: ReadProgress): Promise<Sheet[]> {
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
    const boxes: Box[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const h = it.height || Math.abs(it.transform[3]) || 10;
      // PDF y grows upward from the baseline: flip it and use the text's middle.
      boxes.push({ str: it.str, x0: it.transform[4], x1: it.transform[4] + it.width, y: -(it.transform[5] + h / 2), h });
    }
    sheets.push({ name: `Page ${p}`, rows: layoutRows(boxes) });
  }
  // A scanned PDF has (almost) no text layer: render the pages and read them with OCR.
  const textCount = sheets.reduce((n, sh) => n + sh.rows.flat().join('').length, 0);
  if (textCount >= 40) return sheets;
  const pages = Math.min(doc.numPages, 10);
  const canvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= pages; p++) {
    onProgress?.({ stage: 'reading', progress: (p - 1) / pages, page: p, pages });
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
    canvases.push(canvas);
  }
  // Each page laid out on its own (positions restart per page).
  const pageBoxes = await ocrPages(canvases, onProgress);
  return pageBoxes.map((b, i) => ({ name: `${file.name} · page ${i + 1}`, rows: layoutRows(b) }));
}

/**
 * OCR, in the browser (tesseract.js). Returns the text lines of every image in
 * order. The engine and English language data are fetched from the
 * tesseract.js CDN the first time; the images never leave the browser.
 */
async function ocr(images: Array<File | HTMLCanvasElement>, onProgress?: ReadProgress): Promise<Box[]> {
  return (await ocrPages(images, onProgress)).flat();
}

/** OCR every image; each image's words with their positions. */
async function ocrPages(images: Array<File | HTMLCanvasElement>, onProgress?: ReadProgress): Promise<Box[][]> {
  const { createWorker } = await import('tesseract.js');
  let index = 0;
  const worker = await createWorker('eng', 1, {
    logger: m => { if (m.status === 'recognizing text') onProgress?.({ stage: 'ocr', progress: (index + m.progress) / images.length, page: index + 1, pages: images.length }); },
  });
  try {
    const pages: Box[][] = [];
    for (; index < images.length; index++) {
      const { data } = await worker.recognize(images[index], {}, { blocks: true });
      const boxes: Box[] = [];
      for (const block of data.blocks ?? []) for (const para of block.paragraphs) for (const line of para.lines) for (const w of line.words) {
        if (!w.text.trim()) continue;
        boxes.push({ str: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: (w.bbox.y0 + w.bbox.y1) / 2, h: w.bbox.y1 - w.bbox.y0 });
      }
      pages.push(boxes);
    }
    return pages;
  } finally {
    await worker.terminate();
  }
}
