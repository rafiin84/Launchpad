import { useRef, useState } from 'react';
import { FileText, Loader2, Lock, Upload } from 'lucide-react';
import { Button } from '../ui/Button';
import type { AgendaItem, DocIndexEntry } from '../../lib/investmentCommittee';
import type { ICDocument } from '../../services/crmInvestmentCommittee';
import { Notice } from '../dealflow/dealUi';
import { Section, type ICText } from './icUi';
import { formatDateTime } from './icHelpers';

export default function ICDocumentsTab({
  documents, docIndex, agenda, canEdit, canSeeConfidential, meetingConfidential, t, locale, onUpload, onDownload,
}: {
  documents: ICDocument[];
  docIndex: DocIndexEntry[];
  agenda: AgendaItem[];
  canEdit: boolean;
  canSeeConfidential: boolean;
  meetingConfidential: boolean;
  t: ICText;
  locale: string;
  onUpload: (file: File, opts: { itemId: string; confidential: boolean }) => Promise<string | null>;
  onDownload: (doc: ICDocument) => Promise<string | null>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [itemId, setItemId] = useState('');
  const [confidential, setConfidential] = useState(meetingConfidential);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('upload'); setNotice(null);
    const err = await onUpload(file, { itemId, confidential });
    setBusy('');
    setNotice(err ? { ok: false, message: err } : { ok: true, message: t.docUploaded });
  }
  async function open(d: ICDocument) {
    setBusy(d.attachmentId); setNotice(null);
    const err = await onDownload(d);
    setBusy('');
    if (err) setNotice({ ok: false, message: err });
  }

  const meta = (d: ICDocument) => docIndex.find(x => x.attachmentId === d.attachmentId);
  const itemTitle = (id: string) => agenda.find(i => i.id === id)?.title ?? t.docGeneral;
  const isConfidential = (d: ICDocument) => {
    const m = meta(d);
    return meetingConfidential || !!m?.confidential || (!!m?.itemId && !!agenda.find(i => i.id === m.itemId)?.confidential);
  };

  return (
    <Section title={t.tabDocuments}>
      <p className="text-xs text-gray-500 mb-4">{t.docsIntro}</p>
      {canEdit && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-4 border border-dashed border-gray-200 rounded-xl p-3">
          <select value={itemId} onChange={e => setItemId(e.target.value)} aria-label={t.docItem}
            className="text-sm bg-white border border-gray-200 rounded-xl px-3 py-2 sm:w-64">
            <option value="">{t.docGeneral}</option>
            {agenda.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-gray-600">
            <input type="checkbox" className="rounded border-gray-300" checked={confidential || meetingConfidential} disabled={meetingConfidential}
              onChange={e => setConfidential(e.target.checked)} /> {t.docConfidential}
          </label>
          <input ref={input} type="file" className="hidden" onChange={e => void picked(e)} />
          <Button variant="outline" size="sm" className="sm:ml-auto" onClick={() => input.current?.click()} disabled={busy === 'upload'}>
            {busy === 'upload' ? <Loader2 size={13} className="mr-1.5 animate-spin" /> : <Upload size={13} className="mr-1.5" />}
            {busy === 'upload' ? t.uploading : t.uploadDocument}
          </Button>
        </div>
      )}
      <Notice notice={notice} />
      {documents.length === 0 ? <p className="text-sm text-gray-500 mt-2">{t.docsEmpty}</p> : (
        <ul className="space-y-2 mt-2">
          {documents.map(d => {
            const hidden = isConfidential(d) && !canSeeConfidential;
            const m = meta(d);
            return (
              <li key={d.attachmentId} className="flex items-center gap-3 border border-gray-100 rounded-xl px-3 py-2">
                {isConfidential(d) ? <Lock size={14} className="text-violet-500 flex-shrink-0" /> : <FileText size={15} className="text-gray-400 flex-shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-800 truncate">{hidden ? t.docRestricted : d.fileName || '—'}</p>
                  <p className="text-[11px] text-gray-400 truncate">{itemTitle(m?.itemId ?? '')}{m?.uploadedAt ? ` · ${formatDateTime(m.uploadedAt, locale)} · ${m.uploadedBy}` : ''}</p>
                </div>
                {!hidden && (
                  <button onClick={() => void open(d)} disabled={busy === d.attachmentId} className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50">
                    {busy === d.attachmentId ? '…' : t.download}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
