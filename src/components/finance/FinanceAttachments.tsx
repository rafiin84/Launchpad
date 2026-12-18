import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileSpreadsheet, FileText, File as FileIcon, Loader2, Paperclip, RefreshCw } from 'lucide-react';
import { CrmOnlyAttachmentError, attachmentBlob, fetchReportAttachments } from '../../services/crmFinanceReports';
import type { FinanceAttachment, FinanceReport } from '../../lib/financeReports';
import { formatDate } from '../../lib/portfolioFormat';
import type { StText } from './statementsFormat';

const ext = (name: string) => (name.split('.').pop() ?? '').toLowerCase();

function TypeIcon({ name }: { name: string }) {
  const e = ext(name);
  if (['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv'].includes(e)) return <FileSpreadsheet size={16} className="text-emerald-500" />;
  if (e === 'pdf') return <FileText size={16} className="text-rose-500" />;
  return <FileIcon size={16} className="text-slate-400" />;
}

function sizeText(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The files attached to one Finance Update version, read fresh from CRM every
 * time (never a stored link): the report's own Finance_Documents plus, for an
 * investor, the record's Attachments related list in Zoho CRM. Each can be
 * viewed in a new tab or downloaded under its own name.
 */
export default function FinanceAttachments({ report, st, locale, compact = false }: {
  report: FinanceReport; st: StText; locale: string; compact?: boolean;
}) {
  const [items, setItems] = useState<FinanceAttachment[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const fetchNow = useCallback(() => fetchReportAttachments(report)
    .then(list => { setItems(list); setLoadError(false); })
    .catch(() => { setItems(null); setLoadError(true); }), [report]);
  useEffect(() => { void fetchNow(); }, [fetchNow]);
  const load = () => { setLoadError(false); void fetchNow(); };

  async function act(a: FinanceAttachment, mode: 'view' | 'download') {
    const key = `${mode}:${a.source}:${a.id}`;
    setBusy(key); setError('');
    // Open the tab inside the click so a popup blocker doesn't stop it.
    const tab = mode === 'view' ? window.open('', '_blank') : null;
    try {
      const url = URL.createObjectURL(await attachmentBlob(report.id, a));
      if (mode === 'view') {
        if (tab) tab.location.href = url; else window.location.assign(url);
      } else {
        const link = document.createElement('a');
        link.href = url; link.download = a.fileName || 'attachment'; link.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      setError(err instanceof CrmOnlyAttachmentError ? st.attachmentCrmOnly
        : err instanceof TypeError ? st.openFailed // "Failed to fetch": network / browser block, not a message for people
        : err instanceof Error && err.message ? err.message : st.openFailed);
    } finally { setBusy(''); }
  }

  const header = (
    <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
      <Paperclip size={13} className="text-gray-400" />{st.attachmentsTitle}{items && items.length > 0 && <span className="text-gray-400 font-normal">({items.length})</span>}
    </p>
  );

  return (
    <section aria-label={st.attachmentsTitle} className={compact ? '' : 'rounded-2xl border border-gray-100 p-3'}>
      {header}
      {items === null && !loadError && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-400"><Loader2 size={12} className="animate-spin" />{st.attachmentsLoading}</p>
      )}
      {loadError && (
        <p role="alert" className="mt-2 text-[11px] text-red-600">
          {st.attachmentsFailed}{' '}
          <button type="button" onClick={load} className="inline-flex items-center gap-1 font-medium underline"><RefreshCw size={11} />{st.retry}</button>
        </p>
      )}
      {items && items.length === 0 && <p className="mt-2 text-[11px] text-gray-400">{st.attachmentsNone}</p>}
      {items && items.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-50">
          {items.map(a => {
            const meta = [sizeText(a.size), a.addedOn ? formatDate(a.addedOn, locale) : '', a.addedBy].filter(Boolean).join(' · ');
            return (
              <li key={`${a.source}:${a.id}`} className="flex items-center gap-3 py-2">
                <span className="w-8 h-8 rounded-xl bg-gray-50 flex items-center justify-center shrink-0"><TypeIcon name={a.fileName} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900 truncate" title={a.fileName}>{a.fileName || st.documents}</p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {meta}{meta && ' · '}{a.source === 'crm' ? st.attachmentInCrm : st.attachmentOnReport}
                  </p>
                </div>
                <button type="button" onClick={() => void act(a, 'view')} disabled={!!busy} aria-label={`${st.attachmentView} ${a.fileName}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-full px-2.5 py-1 disabled:opacity-60">
                  {busy === `view:${a.source}:${a.id}` ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />}{st.attachmentView}
                </button>
                <button type="button" onClick={() => void act(a, 'download')} disabled={!!busy} aria-label={`${st.attachmentDownload} ${a.fileName}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-full px-2.5 py-1 disabled:opacity-60">
                  {busy === `download:${a.source}:${a.id}` ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}{st.attachmentDownload}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="mt-1 text-[11px] text-red-600">{error}</p>}
    </section>
  );
}
