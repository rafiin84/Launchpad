import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { openFinanceDocument } from '../../services/crmFinanceReports';
import type { FinanceReport } from '../../lib/financeReports';
import type { StText } from './statementsFormat';

/** The documents attached to one version; each opens with a fresh read of the record (never a stored link). */
export default function FinanceDocumentLinks({ report, st }: { report: FinanceReport; st: StText }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const docs = report.documents ?? [];
  if (!docs.length) return null;

  async function open(attachmentId: string) {
    setBusy(attachmentId); setError('');
    // Open the tab first (inside the click) so a popup blocker doesn't stop it.
    const tab = window.open('', '_blank');
    try {
      const url = await openFinanceDocument(report, attachmentId);
      if (tab) tab.location.href = url; else window.location.assign(url);
    } catch (err) {
      tab?.close();
      setError(err instanceof Error && err.message ? err.message : st.openFailed);
    } finally { setBusy(''); }
  }

  return (
    <div>
      <ul className="flex flex-wrap gap-1.5" aria-label={st.documents}>
        {docs.map(d => (
          <li key={d.attachmentId}>
            <button type="button" onClick={() => void open(d.attachmentId)} disabled={!!busy}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-full px-2.5 py-1 disabled:opacity-60">
              {busy === d.attachmentId ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
              {busy === d.attachmentId ? st.opening : d.fileName || st.documents}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
