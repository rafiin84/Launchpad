import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, Loader2, Upload } from 'lucide-react';
import { Button } from '../ui/Button';
import type { DealDocument } from '../../services/crmDealPipeline';
import { parseRequestedDocuments, type InvestmentApplication } from '../../services/investmentApplications';
import { Notice, type DealText } from './dealUi';

export default function DealDocumentsTab({
  documents, application, applicationId, canEdit, t, onUpload, onDownload,
}: {
  documents: DealDocument[];
  application: InvestmentApplication | null;
  applicationId: string;
  canEdit: boolean;
  t: DealText;
  onUpload: (file: File) => Promise<string | null>;
  onDownload: (doc: DealDocument) => Promise<string | null>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [openingId, setOpeningId] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true); setNotice(null);
    const err = await onUpload(file);
    setUploading(false);
    setNotice(err ? { ok: false, message: err } : { ok: true, message: t.docUploaded });
  }

  async function open(doc: DealDocument) {
    setOpeningId(doc.attachmentId); setNotice(null);
    const err = await onDownload(doc);
    setOpeningId('');
    if (err) setNotice({ ok: false, message: err });
  }

  // The founder's documents stay on the application; this only lists them.
  const requested = application ? parseRequestedDocuments(application.requestedDocuments) : [];
  const hasPitchDeck = !!application?.pitchDeckUrl;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <section className="bg-white border border-gray-100 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
          <h3 className="text-sm font-semibold text-gray-900">{t.dealDocs}</h3>
          {canEdit && (
            <>
              <input ref={fileInput} type="file" className="hidden" onChange={e => void picked(e)} />
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 size={13} className="mr-1.5 animate-spin" /> : <Upload size={13} className="mr-1.5" />}
                {uploading ? t.uploading : t.uploadDocument}
              </Button>
            </>
          )}
        </div>
        <p className="text-xs text-gray-400 mb-4">{t.docsIntro}</p>
        <Notice notice={notice} />
        {documents.length === 0 ? (
          <p className="text-sm text-gray-500 mt-2">{t.docsEmpty}</p>
        ) : (
          <ul className="space-y-2 mt-2">
            {documents.map(d => (
              <li key={d.attachmentId} className="flex items-center gap-3 border border-gray-100 rounded-xl px-3 py-2">
                <FileText size={15} className="text-gray-400 flex-shrink-0" />
                <span className="text-sm text-gray-800 truncate flex-1">{d.fileName || '—'}</span>
                <button onClick={() => void open(d)} disabled={openingId === d.attachmentId}
                  className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50">
                  {openingId === d.attachmentId ? '…' : t.download}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-white border border-gray-100 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-gray-900">{t.appDocs}</h3>
          {applicationId && (
            <Link to={`/applications/${applicationId}`} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
              {t.viewOnApplication} <ExternalLink size={11} />
            </Link>
          )}
        </div>
        {!hasPitchDeck && requested.length === 0 ? (
          <p className="text-sm text-gray-500">{applicationId ? t.noAppDocs : t.noApplication}</p>
        ) : (
          <ul className="space-y-2">
            {hasPitchDeck && (
              <li className="flex items-center gap-3 border border-gray-100 rounded-xl px-3 py-2">
                <FileText size={15} className="text-violet-400 flex-shrink-0" />
                <span className="text-sm text-gray-800 truncate flex-1">{application?.pitchDeckName || t.pitchDeck}</span>
                <span className="text-[11px] text-gray-400">{t.pitchDeck}</span>
              </li>
            )}
            {requested.map((r, i) => (
              <li key={`${r.type}-${i}`} className="flex items-center gap-3 border border-gray-100 rounded-xl px-3 py-2">
                <FileText size={15} className="text-gray-400 flex-shrink-0" />
                <span className="text-sm text-gray-800 truncate flex-1">{r.type}{r.fileName ? ` · ${r.fileName}` : ''}</span>
                <span className={r.status === 'pending' ? 'text-[11px] text-amber-600' : 'text-[11px] text-emerald-600'}>
                  {r.status === 'pending' ? t.docStatusPending : t.docStatusSubmitted}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
