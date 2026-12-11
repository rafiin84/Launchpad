import React, { useState, useEffect, useRef } from 'react';
import {
  FileText, Lock, File, FileSpreadsheet, Scale, Plus, Trash2, AlertCircle, RefreshCw,
  Download, Eye, Folder, FolderOpen, ChevronLeft, ChevronDown, Search, X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { DocumentViewerModal } from '../components/ui/DocumentViewerModal';
import { usePageTitle } from '../context/PageTitleContext';
import {
  fetchCRMDocuments, deleteCRMDocument, resolveDocumentUrl, type CRMDocument,
} from '../services/crmDocuments';
import { useAuth } from '../context/AuthContext';
import { fetchCRMPortfolio } from '../services/crmPortfolio';
import { cn } from '../lib/cn';
import { useLanguage } from '../context/LanguageContext';
import { loadUserName } from '../services/oauth';
import { fetchCompanyProfile } from '../services/companyProfile';
import { CTA_DANGER, CTA_PRIMARY } from '../components/ui/cta';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { avatarTone } from '../lib/dealBoard';
import { initials } from '../components/dealflow/dealHelpers';
import { TABLE_HEAD, tileTone } from '../components/ui/tones';

const TYPE_META: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  'pitch-deck':       { icon: File,           color: 'text-indigo-500 bg-indigo-50',   label: 'Pitch Deck' },
  'financial-model':  { icon: FileSpreadsheet, color: 'text-emerald-500 bg-emerald-50', label: 'Financial Model' },
  'legal-document':   { icon: Scale,           color: 'text-amber-500 bg-amber-50',    label: 'Legal Document' },
  'due-diligence':    { icon: FileText,        color: 'text-sky-500 bg-sky-50',        label: 'Due Diligence' },
  'other':            { icon: FileText,        color: 'text-gray-500 bg-gray-100',     label: 'Other' },
};

function normalizeType(t: string): string {
  if (!t) return 'other';
  const lower = t.toLowerCase().replace(/\s+/g, '-');
  if (lower in TYPE_META) return lower;
  return 'other';
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function formatDate(iso: string, language: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch { return ''; }
}

/** A company folder in the investor's document library. */
interface CompanyFolder {
  /** Display name; '' is the catch-all for documents with no company set. */
  name: string;
  docs: CRMDocument[];
  /** True when the company is in the portfolio but has no documents yet. */
  empty: boolean;
}

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';
const ICON_BTN = 'flex items-center justify-center w-7 h-7 rounded-full text-gray-400 transition-colors disabled:opacity-50';

export default function Documents() {
  const { isFounder, isInvestor, founderCompanyName, currentUser } = useAuth();
  const { t, language } = useLanguage();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();
  const [docs, setDocs] = useState<CRMDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  // Investors browse by company folder; null = the folder list itself.
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [typeF, setTypeF] = useState('');
  // Portfolio companies, so a company with no documents still gets a folder
  // rather than silently disappearing from the library.
  const [portfolioNames, setPortfolioNames] = useState<string[]>([]);
  const [viewerDoc, setViewerDoc] = useState<CRMDocument | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState('');
  const viewerRevokeRef = useRef(false);
  // founderCompanyName from localStorage can be empty; resolve it reliably from
  // the company profile so the founder actually matches investor-uploaded docs.
  const [resolvedCompany, setResolvedCompany] = useState((founderCompanyName || '').trim().toLowerCase());

  const typeLabels: Record<string, string> = {
    'pitch-deck': t.addDocument.pitchDeck,
    'financial-model': t.addDocument.financialModel,
    'legal-document': t.addDocument.legalDocument,
    'due-diligence': t.addDocument.dueDiligence,
    'other': t.addDocument.other,
  };

  const load = () => {
    setLoading(true);
    setError('');
    fetchCRMDocuments()
      .then(setDocs)
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { setPageTitle(t.documentsPage.title, t.documentsPage.description); return () => setPageTitle(null); }, [t]);
  useEffect(() => { load(); }, []);

  // Resolve the founder's company name from their profile (localStorage may be empty).
  useEffect(() => {
    if (!isFounder) return;
    const email = currentUser?.email;
    if (!email) return;
    fetchCompanyProfile(email)
      .then(res => {
        const name = (res?.data?.name || '').trim().toLowerCase();
        if (name) setResolvedCompany(name);
      })
      .catch(() => {});
  }, [isFounder, currentUser?.email]);

  const myName = (loadUserName() || '').trim().toLowerCase();
  const myCompany = resolvedCompany || (founderCompanyName || '').trim().toLowerCase();
  // Visibility rules:
  //  - Investors see every document.
  //  - A founder sees only documents tied to THEIR OWN company: documents the
  //    investor uploaded for them (relatedCompany = their company) plus their own
  //    uploads. They never see other founders' documents or investor documents
  //    meant for a different company.
  const visibleDocs = isInvestor
    ? docs
    : docs.filter(d => {
        const isMine = !!myName && d.authorName?.trim().toLowerCase() === myName;
        const isForMyCompany = !!myCompany && d.relatedCompany?.trim().toLowerCase() === myCompany;
        return isMine || isForMyCompany;
      });

  // The search box and type filter narrow the documents everywhere on the page.
  const q = query.trim().toLowerCase();
  const matchesDoc = (d: CRMDocument) =>
    (!typeF || normalizeType(d.documentType) === typeF) &&
    (!q || [d.documentName, d.fileName, d.relatedCompany, d.authorName].some(v => v?.toLowerCase().includes(q)));
  const filtersActive = !!(q || typeF);

  // Company folders. Built from the documents themselves, then topped up with
  // every portfolio company so the library mirrors the portfolio rather than
  // only the companies that happen to have uploaded something.
  const folders: CompanyFolder[] = React.useMemo(() => {
    const byCompany = new Map<string, CRMDocument[]>();
    for (const d of visibleDocs) {
      const key = (d.relatedCompany || '').trim();
      byCompany.set(key, [...(byCompany.get(key) ?? []), d]);
    }
    // Match portfolio names case-insensitively so "R Company" and "R company"
    // do not become two folders.
    const seen = new Map<string, string>();
    for (const key of byCompany.keys()) {
      if (key) seen.set(key.toLowerCase(), key);
    }
    for (const name of portfolioNames) {
      const lower = name.trim().toLowerCase();
      if (lower && !seen.has(lower)) {
        seen.set(lower, name);
        byCompany.set(name, []);
      }
    }
    const named = [...byCompany.entries()]
      .filter(([name]) => name !== '')
      .map(([name, docs]) => ({ name, docs, empty: docs.length === 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const unfiled = byCompany.get('') ?? [];
    return unfiled.length
      ? [...named, { name: '', docs: unfiled, empty: false }]
      : named;
  }, [visibleDocs, portfolioNames]);

  // With a filter set, a folder stays when its name matches the search or it
  // holds a matching document.
  const filteredFolders = filtersActive
    ? folders.filter(f =>
        f.docs.some(matchesDoc) ||
        (!typeF && !!q && (f.name || t.documentsPage.unfiled).toLowerCase().includes(q)))
    : folders;

  // Documents shown in the row list: everything for founders, or the open
  // folder's contents for investors.
  const scopeDocs = isInvestor && openFolder !== null
    ? (folders.find(f => f.name === openFolder)?.docs ?? [])
    : visibleDocs;
  const listDocs = scopeDocs.filter(matchesDoc);

  const handleDelete = async () => {
    if (!pendingDeleteId) return;
    setDeleting(true);
    try {
      await deleteCRMDocument(pendingDeleteId);
      setDocs(prev => prev.filter(d => d.id !== pendingDeleteId));
      setPendingDeleteId(null);
    } catch (err) {
      setPendingDeleteId(null);
      setActionError(err instanceof Error ? err.message : 'Failed to delete. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    if (!isInvestor) return;
    let cancelled = false;
    void fetchCRMPortfolio()
      .then(recs => {
        if (!cancelled) setPortfolioNames(recs.map(r => r.companyName).filter(Boolean));
      })
      .catch(() => { /* folders still work from the documents alone */ });
    return () => { cancelled = true; };
  }, [isInvestor]);

  const handleClearAll = async () => {
    // Scoped to what is actually on screen. Inside a company folder this must
    // delete that company's documents only (and only those the filters show) —
    // deleting the whole library from there would be a nasty surprise.
    const targets = listDocs.map(d => d.id);
    setClearingAll(true);
    try {
      const results = await Promise.allSettled(targets.map(id => deleteCRMDocument(id)));
      const deletedIds = new Set(targets.filter((_, i) => results[i]?.status === 'fulfilled'));
      setDocs(prev => prev.filter(d => !deletedIds.has(d.id)));
      const failed = targets.length - deletedIds.size;
      if (failed > 0) setActionError(t.documentsPage.clearAllFailed.replace('{failed}', String(failed)).replace('{total}', String(targets.length)));
    } finally {
      setClearingAll(false);
      setConfirmClearAll(false);
    }
  };

  const closeViewer = () => {
    if (viewerRevokeRef.current && viewerUrl) URL.revokeObjectURL(viewerUrl);
    setViewerDoc(null);
    setViewerUrl(null);
    setViewerError('');
  };

  const handleView = async (doc: CRMDocument) => {
    setViewerDoc(doc);
    setViewerUrl(null);
    setViewerError('');
    setViewerLoading(true);
    try {
      const { url, revoke } = await resolveDocumentUrl(doc);
      viewerRevokeRef.current = revoke;
      setViewerUrl(url);
    } catch (err) {
      setViewerError(err instanceof Error ? err.message : 'Failed to open document. Please try again.');
    } finally {
      setViewerLoading(false);
    }
  };

  const handleDownload = async (doc: CRMDocument) => {
    setDownloading(doc.id);
    try {
      const { url, revoke } = await resolveDocumentUrl(doc);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName || 'document';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (revoke) setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to download. Please try again.');
    } finally {
      setDownloading(null);
    }
  };

  const handleViewerDownload = () => {
    if (!viewerDoc) return;
    handleDownload(viewerDoc);
  };

  const typeCounts = visibleDocs.reduce<Record<string, number>>((acc, d) => {
    const dt = normalizeType(d.documentType);
    acc[dt] = (acc[dt] ?? 0) + 1;
    return acc;
  }, {});

  const docCount = (n: number) => `${n} ${n === 1 ? t.addPortfolio.documentSingular : t.addPortfolio.documentCount}`;
  const latest = (list: CRMDocument[]) =>
    list.reduce<string>((max, d) => (d.createdTime && d.createdTime > max ? d.createdTime : max), '');
  const showList = !isInvestor || openFolder !== null;
  const folderLabel = (name: string) => name || t.documentsPage.unfiled;

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {pendingDeleteId !== null && (
        <DeleteConfirmModal
          title={t.documentsPage.deleteDocument}
          message={t.documentsPage.deleteConfirm}
          onConfirm={handleDelete}
          onCancel={() => setPendingDeleteId(null)}
          deleting={deleting}
        />
      )}
      {confirmClearAll && (
        <DeleteConfirmModal
          title={t.documentsPage.clearAllTitle}
          message={(isInvestor && openFolder !== null ? t.documentsPage.clearAllInFolder : t.documentsPage.clearAllConfirm)
            .replace('{count}', String(listDocs.length)).replace('{folder}', folderLabel(openFolder ?? ''))}
          onConfirm={handleClearAll}
          onCancel={() => setConfirmClearAll(false)}
          deleting={clearingAll}
        />
      )}

      {viewerDoc && (
        <DocumentViewerModal
          title={viewerDoc.documentName || 'Document'}
          fileName={viewerDoc.fileName}
          url={viewerUrl}
          loading={viewerLoading}
          error={viewerError}
          previewable={/\.pdf$/i.test(viewerDoc.fileName || '')}
          onClose={closeViewer}
          onDownload={handleViewerDownload}
        />
      )}

      {/* ── Heading row ───────────────────────────────────────────────────── */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.documentsPage.title}</h1>
          <p className="text-xs text-gray-500 mt-0.5">{t.documentsPage.description}</p>
        </div>
        <Link to="/documents/new" className={CTA_PRIMARY}>
          <Plus size={15} /> {t.documentsPage.uploadDocument}
        </Link>
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      {/* ── Filters + headline figures ────────────────────────────────────── */}
      <section className={cn(CARD, 'px-5 py-4 sm:px-6 mb-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-[1.3] min-w-[12rem]">
            <span className="sr-only">{t.documentsPage.searchPlaceholder}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.documentsPage.searchPlaceholder}
              className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          <label className="relative flex-1 min-w-[9.5rem]">
            <span className="sr-only">{t.documentsPage.typeFilter}</span>
            <select value={typeF} onChange={e => setTypeF(e.target.value)}
              className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
                typeF ? 'text-gray-900 font-medium' : 'text-gray-500')}>
              <option value="">{t.documentsPage.typeFilter}</option>
              {Object.keys(TYPE_META).map(k => <option key={k} value={k}>{typeLabels[k]}</option>)}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
          </label>
          <button type="button" onClick={load} disabled={loading} title={t.documentsPage.refresh} aria-label={t.documentsPage.refresh}
            className="w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
        {filtersActive && (
          <button type="button" onClick={() => { setQuery(''); setTypeF(''); }}
            className="mt-3 text-xs font-medium text-indigo-600 hover:underline">{t.documentsPage.clearFilters}</button>
        )}
        <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-2">
          {Object.entries(TYPE_META).map(([type, meta], i) => {
            const Icon = meta.icon;
            const count = typeCounts[type] ?? 0;
            const on = typeF === type;
            return (
              <button key={type} type="button" onClick={() => setTypeF(on ? '' : type)} aria-pressed={on}
                className={cn('flex-[1_1_10rem] rounded-xl px-3.5 py-2 flex items-center gap-2.5 min-w-0 text-left transition-colors',
                  on ? 'bg-white ring-2 ring-gray-900' : cn(tileTone(i), 'hover:brightness-[0.98]'))}>
                <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', meta.color)}><Icon size={14} /></span>
                <span className={cn('text-lg font-bold tabular-nums tracking-tight', count ? 'text-gray-900' : 'text-gray-300')}>{count}</span>
                <span className="text-xs text-gray-500 truncate">{typeLabels[type]}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[11px] text-gray-500 leading-relaxed">
          <Lock size={11} className="text-gray-400 flex-shrink-0 mt-0.5" />
          {isFounder ? t.documentsPage.founderSecurityNote : t.documentsPage.investorSecurityNote}
        </p>
      </section>

      {actionError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-2xl px-5 py-3 mb-4">
          <AlertCircle size={15} className="text-red-500 mt-0.5 flex-shrink-0" />
          <p className="flex-1 text-sm text-red-700">{actionError}</p>
          <button type="button" onClick={() => setActionError('')} aria-label={t.common.close} className="p-1 rounded-full text-red-400 hover:bg-red-100"><X size={13} /></button>
        </div>
      )}

      {loading && docs.length === 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white ring-1 ring-gray-100 rounded-2xl p-5 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-gray-100 rounded w-3/4" />
                  <div className="h-2.5 bg-gray-100 rounded w-1/2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button onClick={load} className="inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full transition-colors">
            <RefreshCw size={12} /> {t.documentsPage.retry}
          </button>
        </div>
      )}

      {!loading && !error && visibleDocs.length === 0 && !(isInvestor && folders.length > 0) && (
        <div className="bg-white border border-dashed border-gray-200 rounded-2xl p-10 text-center">
          <FileText size={28} className="text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-500 mb-1">{t.documentsPage.noDocuments}</p>
          <p className="text-xs text-gray-400 mb-4">
            {isFounder ? t.documentsPage.founderNoDocsDesc : t.documentsPage.investorNoDocsDesc}
          </p>
          <Link to="/documents/new" className={CTA_PRIMARY}>
            <Plus size={14} /> {t.documentsPage.uploadDocument}
          </Link>
        </div>
      )}

      {/* ── Company folders (investor, top level) ── */}
      {!error && isInvestor && openFolder === null && folders.length > 0 && (
        <section className={cn(CARD, 'overflow-hidden')}>
          <header className="px-5 sm:px-7 py-4 border-b border-gray-100 flex items-center gap-3">
            <h2 className="text-sm font-bold text-gray-900">{t.documentsPage.companies}</h2>
            <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{filteredFolders.length}</span>
          </header>
          {filteredFolders.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-12">{t.documentsPage.noMatches}</p>
          ) : (
            <div className="p-5 sm:p-7 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 bg-gray-50/50">
              {filteredFolders.map(folder => {
                const shown = filtersActive ? folder.docs.filter(matchesDoc) : folder.docs;
                const last = latest(folder.docs);
                return (
                  <button key={folder.name || '__unfiled__'} type="button" onClick={() => setOpenFolder(folder.name)}
                    className="group text-left bg-white rounded-2xl p-5 ring-1 ring-gray-100 transition-all shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_16px_-8px_rgba(16,24,40,0.10)] hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-12px_rgba(16,24,40,0.18)] hover:-translate-y-px">
                    <div className="flex items-center gap-3">
                      <span className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors',
                        folder.empty || !folder.name ? 'bg-gray-100 text-gray-400' : 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100')}>
                        <Folder size={18} className="group-hover:hidden" />
                        <FolderOpen size={18} className="hidden group-hover:block" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className={cn('text-[15px] font-semibold truncate group-hover:text-indigo-600', folder.name ? 'text-gray-900' : 'text-gray-500 italic')}>{folderLabel(folder.name)}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">{folder.empty ? t.documentsPage.noDocumentsShort : docCount(shown.length)}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center gap-1.5 text-[11px] text-gray-400">
                      <span className="flex -space-x-1">
                        {Object.keys(TYPE_META).filter(k => folder.docs.some(d => normalizeType(d.documentType) === k)).map(k => {
                          const M = TYPE_META[k];
                          return <span key={k} className={cn('w-5 h-5 rounded-md ring-2 ring-white flex items-center justify-center', M.color)}><M.icon size={10} /></span>;
                        })}
                      </span>
                      {last && <span className="ml-auto whitespace-nowrap">{t.documentsPage.lastUpload}: {formatDate(last, language)}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ── Document list: a founder's own list, or an opened company folder ── */}
      {!error && showList && scopeDocs.length > 0 && (
        <section className={cn(CARD, 'overflow-hidden')}>
          <header className="px-5 sm:px-7 py-4 border-b border-gray-100 flex flex-wrap items-center gap-3">
            {isInvestor && openFolder !== null && (
              <button type="button" onClick={() => setOpenFolder(null)} title={t.documentsPage.allCompanies} aria-label={t.documentsPage.allCompanies}
                className="w-8 h-8 -ml-1 rounded-full ring-1 ring-gray-200 hover:ring-gray-300 flex items-center justify-center text-gray-600">
                <ChevronLeft size={15} />
              </button>
            )}
            {isInvestor && openFolder !== null && (
              <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0', openFolder ? 'bg-indigo-50 text-indigo-600' : 'bg-gray-100 text-gray-400')}>
                <FolderOpen size={16} />
              </span>
            )}
            <h2 className="text-sm font-bold text-gray-900 truncate">
              {isInvestor && openFolder !== null ? folderLabel(openFolder) : t.documentsPage.allDocuments}
            </h2>
            <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{listDocs.length}</span>
            {isInvestor && listDocs.length > 0 && (
              <button type="button" onClick={() => setConfirmClearAll(true)} disabled={clearingAll} className={cn(CTA_DANGER, 'ml-auto')}>
                <Trash2 size={13} /> {t.documentsPage.clearAll} ({listDocs.length})
              </button>
            )}
          </header>
          {listDocs.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-12">{t.documentsPage.noMatches}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className={TABLE_HEAD}>
                    {[t.documentsPage.colDocument, t.documentsPage.colType, t.documentsPage.colCompany, t.documentsPage.colUploadedBy, t.documentsPage.colDate].map((h, i) => (
                      <th key={h} className={cn('text-left text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-3 whitespace-nowrap', i === 0 && 'pl-5 sm:pl-7')}>{h}</th>
                    ))}
                    <th className="text-right text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-3 whitespace-nowrap">{t.documentsPage.colSize}</th>
                    <th className="px-3 py-3 pr-5 sm:pr-7 w-28" />
                  </tr>
                </thead>
                <tbody>
                  {listDocs.map(doc => {
                    const typeKey = normalizeType(doc.documentType);
                    const meta = TYPE_META[typeKey] ?? TYPE_META['other'];
                    const Icon = meta.icon;
                    const size = parseInt(doc.fileSize) || 0;
                    const opening = viewerLoading && viewerDoc?.id === doc.id;
                    return (
                      <tr key={doc.id} onClick={() => handleView(doc)} className="group border-t border-gray-100 hover:bg-gray-50/70 transition-colors cursor-pointer">
                        <td className="pl-5 sm:pl-7 px-3 py-3.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0', meta.color)}><Icon size={15} /></span>
                            <span className="min-w-0">
                              <span className="block font-semibold text-gray-900 truncate max-w-[18rem] group-hover:text-indigo-600">{doc.documentName || '—'}</span>
                              {doc.fileName && <span className="block text-xs text-gray-500 truncate max-w-[18rem]">{doc.fileName}</span>}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 rounded-md px-2 py-0.5 whitespace-nowrap">{typeLabels[typeKey]}</span>
                        </td>
                        <td className="px-3 py-3.5 text-gray-700">{doc.relatedCompany || <span className="text-gray-400">—</span>}</td>
                        <td className="px-3 py-3.5">
                          {doc.authorName ? (
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <span className={cn('w-6 h-6 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0', avatarTone(doc.authorName))}>{initials(doc.authorName)}</span>
                              <span className="text-gray-700 truncate">{doc.authorName}</span>
                              {doc.authorRole && (
                                <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap',
                                  doc.authorRole === 'investor' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600')}>
                                  {doc.authorRole === 'investor' ? t.login.investor : t.login.founder}
                                </span>
                              )}
                            </span>
                          ) : <span className="text-gray-400">—</span>}
                        </td>
                        <td className="px-3 py-3.5 text-gray-600 whitespace-nowrap">{doc.createdTime ? formatDate(doc.createdTime, language) : '—'}</td>
                        <td className="px-3 py-3.5 text-right text-gray-600 tabular-nums whitespace-nowrap">{size > 0 ? formatBytes(size) : '—'}</td>
                        <td className="px-3 py-3.5 pr-5 sm:pr-7" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center gap-1 justify-end opacity-60 group-hover:opacity-100 transition-opacity">
                            <button type="button" onClick={() => handleView(doc)} disabled={opening} title={t.documentsPage.view} aria-label={t.documentsPage.view}
                              className={cn(ICON_BTN, 'hover:text-gray-900 hover:bg-gray-100')}>
                              <Eye size={14} className={opening ? 'animate-pulse' : ''} />
                            </button>
                            <button type="button" onClick={() => handleDownload(doc)} disabled={downloading === doc.id} title={t.documentsPage.download} aria-label={t.documentsPage.download}
                              className={cn(ICON_BTN, 'hover:text-gray-900 hover:bg-gray-100')}>
                              <Download size={14} className={downloading === doc.id ? 'animate-pulse' : ''} />
                            </button>
                            <button type="button" onClick={() => setPendingDeleteId(doc.id)} title={t.common.delete} aria-label={t.common.delete}
                              className={cn(ICON_BTN, 'hover:text-red-500 hover:bg-red-50')}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* An investor's opened folder with nothing in it */}
      {!loading && !error && isInvestor && openFolder !== null && scopeDocs.length === 0 && (
        <section className={cn(CARD, 'px-5 sm:px-7 py-4')}>
          <button type="button" onClick={() => setOpenFolder(null)} className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-gray-800">
            <ChevronLeft size={14} /> {t.documentsPage.allCompanies}
          </button>
          <p className="text-sm text-gray-500 text-center py-10">{t.documentsPage.noDocumentsShort}</p>
        </section>
      )}
    </div>
  );
}
