import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import {
  ArrowLeft, Building2, ExternalLink, FileText, Play, StickyNote,
  CheckCircle2, Pause, XCircle, MessageSquare, FileUp, Calendar,
  Star, Send, Inbox, X, Check, Clock, Info, Download, Lock,
  ChevronRight, DollarSign, Flame, Globe, Hourglass, Layers, Lightbulb, Mail, MapPin, Phone,
  Shield, Sparkles, Target, TrendingUp, Users, Video, Wallet, Activity,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import type { TranslationKeys } from '../i18n';
import {
  getApplicationById,
  updateApplicationStatus,
  updateApplication,
  approveApplication,
  parseRequestedDocuments,
  stringifyRequestedDocuments,
  resolveApplicationDocumentUrl,
  requestedDocumentFileId,
  DOCUMENT_TYPES,
  recordLevelDecision,
  recordFinalDecision,
  getPipelineState,
  isApplicationLocked,
  applicationLockReason,
  type InvestmentApplication,
  type ApplicationStatus,
  type RequestedDocument,
  type ApprovalDetails,
  type ReviewLevel,
} from '../services/investmentApplications';
import ReviewPipeline, { type LevelDecisionPayload } from '../components/applications/ReviewPipeline';
import AiAssessmentPanel from '../components/applications/AiAssessment';
import {
  requestAiAssessment, saveAiAssessment, parseAiAssessment, hasAssessableContent,
  type AiAssessment,
} from '../services/aiScoring';
import ConfirmDecisionDialog from '../components/applications/ConfirmDecisionDialog';
import { addNotification } from '../services/notifications';
import { zohoDownloadAttachment, portalDownloadAttachment } from '../services/zohoApi';
import { resolveDocumentUrl, type CRMDocument } from '../services/crmDocuments';
import { DocumentViewerModal } from '../components/ui/DocumentViewerModal';
import { CompanyLogo } from '../components/ui/CompanyLogo';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { loadRole } from '../services/oauth';
import { cn } from '../lib/cn';
import ApplicationDealCard from '../components/dealflow/ApplicationDealCard';
import { percent } from '../lib/units';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Same card as the investor dashboard. */
const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

function formatCurrency(amount: number): string {
  if (isNaN(amount) || amount === 0) return '—';
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

function relativeTime(iso: string, t: TranslationKeys, language: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return t.activities.justNow;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t.activities.minutesAgo.replace('{n}', String(minutes));
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t.activities.hoursAgo.replace('{n}', String(hours));
  const days = Math.floor(hours / 24);
  if (days === 1) return t.activities.yesterday;
  if (days < 7) return t.activities.daysAgo.replace('{n}', String(days));
  return new Date(iso).toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', day: 'numeric' });
}

// ─── Status config ────────────────────────────────────────────────────────────

/**
 * Status colours follow the dashboard's theme: lavender while the review is
 * moving, peach when the founder owes something, emerald / rose only for the
 * outcome.
 */
const TONE = {
  neutral: 'text-gray-600 bg-gray-100 ring-gray-200',
  moving: 'text-violet-700 bg-violet-50 ring-violet-200',
  cleared: 'text-violet-800 bg-violet-100 ring-violet-200',
  waiting: 'text-orange-700 bg-orange-50 ring-orange-200',
  won: 'text-emerald-700 bg-emerald-50 ring-emerald-200',
  lost: 'text-rose-700 bg-rose-50 ring-rose-200',
};

function getStatusConfig(t: TranslationKeys): Record<ApplicationStatus, { label: string; tone: string }> {
  return {
    draft:                { label: t.applicationTracker.statusDraft,           tone: TONE.neutral },
    submitted:            { label: t.applicationTracker.statusSubmitted,       tone: TONE.moving },
    under_review:         { label: t.applicationTracker.statusUnderReview,     tone: TONE.moving },
    interested:           { label: t.applicationTracker.statusInterested,      tone: TONE.moving },
    more_info_requested:  { label: t.applicationTracker.statusMoreInfo,        tone: TONE.waiting },
    documents_requested:  { label: t.applicationTracker.statusDocsRequested,   tone: TONE.waiting },
    shortlisted:          { label: t.applicationTracker.statusShortlisted,     tone: TONE.cleared },
    meeting_scheduled:    { label: t.applicationTracker.statusMeeting,         tone: TONE.moving },
    due_diligence:        { label: t.applicationTracker.statusDueDiligence,    tone: TONE.waiting },
    on_hold:              { label: t.applicationTracker.statusOnHold,          tone: TONE.neutral },
    level1_screening:     { label: t.applicationTracker.statusLevel1Screening, tone: TONE.moving },
    level1_cleared:       { label: t.applicationTracker.statusLevel1Cleared,   tone: TONE.cleared },
    level2_cleared:       { label: t.applicationTracker.statusLevel2Cleared,   tone: TONE.cleared },
    level3_cleared:       { label: t.applicationTracker.statusLevel3Cleared,   tone: TONE.cleared },
    not_shortlisted:      { label: t.applicationTracker.statusNotShortlisted,  tone: TONE.lost },
    approved:             { label: t.applicationTracker.statusApproved,        tone: TONE.won },
    invested:             { label: t.applicationTracker.statusInvested,        tone: TONE.won },
    rejected:             { label: t.applicationTracker.statusRejected,        tone: TONE.lost },
  };
}

function getNotificationMessages(t: TranslationKeys): Record<string, (companyName: string, investorName: string) => { title: string; message: string }> {
  return {
    approved:            (c, i) => ({ title: t.notificationMessages.approvedTitle, message: t.notificationMessages.approvedMessage.replace('{c}', c).replace('{i}', i) }),
    rejected:            (c) => ({ title: t.notificationMessages.rejectedTitle, message: t.notificationMessages.rejectedMessage.replace('{c}', c) }),
    on_hold:             (c) => ({ title: t.notificationMessages.onHoldTitle, message: t.notificationMessages.onHoldMessage.replace('{c}', c) }),
    more_info_requested: (c, i) => ({ title: t.notificationMessages.moreInfoTitle, message: t.notificationMessages.moreInfoMessage.replace('{i}', i).replace('{c}', c) }),
    documents_requested: (c, i) => ({ title: t.notificationMessages.docsRequestedTitle, message: t.notificationMessages.docsRequestedMessage.replace('{i}', i).replace('{c}', c) }),
    meeting_scheduled:   (c, i) => ({ title: t.notificationMessages.meetingScheduledTitle, message: t.notificationMessages.meetingScheduledMessage.replace('{i}', i).replace('{c}', c) }),
    shortlisted:         (c, i) => ({ title: t.notificationMessages.shortlistedTitle, message: t.notificationMessages.shortlistedMessage.replace('{c}', c).replace('{i}', i) }),
    under_review:        (c) => ({ title: t.notificationMessages.underReviewTitle, message: t.notificationMessages.underReviewMessage.replace('{c}', c) }),
    interested:          (c, i) => ({ title: t.notificationMessages.interestedTitle, message: t.notificationMessages.interestedMessage.replace('{i}', i).replace('{c}', c) }),
    due_diligence:       (c) => ({ title: t.notificationMessages.dueDiligenceTitle, message: t.notificationMessages.dueDiligenceMessage.replace('{c}', c) }),
  };
}

function StatusBadge({ status, className }: { status: ApplicationStatus; className?: string }) {
  const { t } = useLanguage();
  const statusConfig = getStatusConfig(t);
  const cfg = statusConfig[status] ?? statusConfig.submitted;
  return (
    <span className={cn('inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full ring-1 whitespace-nowrap', cfg.tone, className)}>
      {cfg.label}
    </span>
  );
}

/** Pastel icon chip, as on the dashboard tiles. */
/** A founder-typed figure: plain numbers get thousands separators ("500000" → "500,000"); text is shown as typed. */
function displayFigure(value?: string): string {
  const v = (value ?? '').trim();
  if (!v) return '—';
  return /^\d+(\.\d+)?$/.test(v) ? Number(v).toLocaleString() : v;
}

function Chip({ icon: Icon, tone = 'bg-violet-50 text-violet-600', size = 'w-9 h-9' }: { icon: React.ElementType; tone?: string; size?: string }) {
  return <span className={cn('rounded-xl flex items-center justify-center flex-shrink-0', size, tone)}><Icon size={15} /></span>;
}

function CardHead({ icon, tone, title, sub, right }: { icon?: React.ElementType; tone?: string; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      {icon && <Chip icon={icon} tone={tone} />}
      <div className="mr-auto min-w-0">
        <h3 className="text-sm font-bold text-gray-900">{title}</h3>
        {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// ─── Video embed ──────────────────────────────────────────────────────────────

function VideoEmbed({ url }: { url: string }) {
  const { t } = useLanguage();
  if (!url) return null;
  const frame = (src: string, allow?: string) => (
    <div className="rounded-2xl overflow-hidden bg-black aspect-video ring-1 ring-gray-100">
      <iframe src={src} className="w-full h-full" allow={allow} allowFullScreen />
    </div>
  );
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com') || u.hostname.includes('youtu.be')) {
      const ytId = u.hostname.includes('youtu.be') ? u.pathname.slice(1) : u.searchParams.get('v');
      if (ytId) return frame(`https://www.youtube.com/embed/${ytId}`, 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
    }
    if (u.hostname.includes('vimeo.com')) {
      const vid = u.pathname.split('/').pop();
      if (vid) return frame(`https://player.vimeo.com/video/${vid}`, 'autoplay; fullscreen; picture-in-picture');
    }
    if (u.hostname.includes('loom.com')) {
      const lid = u.pathname.split('/').pop();
      if (lid) return frame(`https://www.loom.com/embed/${lid}`);
    }
  } catch { /* not a valid URL */ }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-4 py-3 hover:bg-violet-50/60 transition-colors group">
      <Chip icon={Play} />
      <span className="text-sm font-semibold text-gray-900 group-hover:text-violet-700 mr-auto">{t.applicationDetail.watchDemoVideo}</span>
      <ExternalLink size={13} className="text-gray-400" />
    </a>
  );
}

// ─── Detail section components ────────────────────────────────────────────────

/** One labelled row in the founder / company card; nothing when there is no value. */
function InfoRow({ icon: Icon, label, value, href }: { icon: React.ElementType; label: string; value?: string; href?: string }) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-3 py-2.5">
      <Icon size={14} className="text-gray-400 flex-shrink-0" />
      <span className="text-xs text-gray-500 w-20 flex-shrink-0">{label}</span>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="ml-auto min-w-0 truncate text-xs font-semibold text-violet-700 hover:text-violet-800 inline-flex items-center gap-1">
          <span className="truncate">{value}</span> <ExternalLink size={10} className="flex-shrink-0" />
        </a>
      ) : (
        <span className="ml-auto min-w-0 truncate text-xs font-semibold text-gray-900 text-right">{value}</span>
      )}
    </div>
  );
}

/** A block of the founder's own words, with its icon. */
function StoryBlock({ icon, label, text, wide }: { icon: React.ElementType; label: string; text?: string; wide?: boolean }) {
  if (!text) return null;
  return (
    <div className={cn('rounded-2xl bg-gray-50/70 ring-1 ring-gray-100 p-4', wide && 'sm:col-span-2')}>
      <div className="flex items-center gap-2 mb-2">
        <Chip icon={icon} size="w-7 h-7" tone="bg-white text-violet-600 ring-1 ring-violet-100" />
        <p className="text-xs font-bold text-gray-900">{label}</p>
      </div>
      <p className="text-[13px] text-gray-600 leading-relaxed whitespace-pre-wrap">{text}</p>
    </div>
  );
}

// ─── Request Documents Modal ──────────────────────────────────────────────────

function RequestDocsModal({
  existingDocs,
  onSubmit,
  onClose,
}: {
  existingDocs: RequestedDocument[];
  onSubmit: (docs: RequestedDocument[]) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const alreadyRequested = new Set(existingDocs.map(d => d.type));
  const [selected, setSelected] = useState<Set<string>>(new Set(alreadyRequested));
  const [customDoc, setCustomDoc] = useState('');

  const toggle = (type: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const addCustom = () => {
    const trimmed = customDoc.trim();
    if (trimmed && !selected.has(trimmed)) {
      setSelected(prev => new Set(prev).add(trimmed));
      setCustomDoc('');
    }
  };

  const handleSubmit = () => {
    const docs: RequestedDocument[] = Array.from(selected).map(type => {
      const existing = existingDocs.find(d => d.type === type);
      return existing ?? { type, status: 'pending' as const };
    });
    onSubmit(docs);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h3 className="text-sm font-bold text-gray-900">{t.applicationDetail.requestDocumentsTitle}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{t.applicationDetail.requestDocumentsDesc}</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full transition-colors">
            <X size={16} className="text-gray-400" />
          </button>
        </div>

        <div className="px-5 py-4 max-h-[400px] overflow-y-auto">
          <div className="space-y-1.5">
            {DOCUMENT_TYPES.map(type => {
              const isSelected = selected.has(type);
              const existing = existingDocs.find(d => d.type === type);
              const isUploaded = existing?.status === 'uploaded';
              return (
                <label
                  key={type}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-full cursor-pointer transition-all border',
                    isSelected
                      ? 'bg-indigo-50 border-indigo-200'
                      : 'bg-white border-gray-100 hover:bg-gray-50',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(type)}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500/20"
                  />
                  <span className="text-xs font-medium text-gray-800 flex-1">{type}</span>
                  {isUploaded && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full">
                      <Check size={10} /> {t.applicationDetail.uploadedTag}
                    </span>
                  )}
                </label>
              );
            })}

            {/* Custom doc types that aren't in the default list */}
            {Array.from(selected).filter(s => !(DOCUMENT_TYPES as readonly string[]).includes(s)).map(type => {
              const existing = existingDocs.find(d => d.type === type);
              const isUploaded = existing?.status === 'uploaded';
              return (
                <label
                  key={type}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-full cursor-pointer transition-all border bg-indigo-50 border-indigo-200"
                >
                  <input
                    type="checkbox"
                    checked
                    onChange={() => toggle(type)}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500/20"
                  />
                  <span className="text-xs font-medium text-gray-800 flex-1">{type}</span>
                  {isUploaded && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full">
                      <Check size={10} /> {t.applicationDetail.uploadedTag}
                    </span>
                  )}
                </label>
              );
            })}
          </div>

          {/* Add custom */}
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={customDoc}
              onChange={e => setCustomDoc(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addCustom()}
              placeholder={t.applicationDetail.addCustomDocPlaceholder}
              className="flex-1 text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
            <button
              onClick={addCustom}
              disabled={!customDoc.trim()}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 px-2 disabled:opacity-40"
            >
              {t.applicationDetail.add}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-gray-100 bg-gray-50/50">
          <p className="text-xs text-gray-500">{t.applicationDetail.documentsSelected.replace('{count}', String(selected.size)).replace('{s}', selected.size !== 1 ? 's' : '')}</p>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="text-xs font-medium text-gray-600 px-3 py-1.5 rounded-full hover:bg-gray-100 transition-colors"
            >
              {t.applicationDetail.cancel}
            </button>
            <button
              onClick={handleSubmit}
              disabled={selected.size === 0}
              className="text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 rounded-full transition-colors disabled:opacity-50"
            >
              {t.applicationDetail.requestDocumentsButton}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Action Confirm Modal ────────────────────────────────────────────────────

function getActionConfirmConfig(t: TranslationKeys): Record<string, {
  title: string;
  description: string;
  confirmLabel: string;
  confirmColor: string;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
}> {
  return {
    approved: {
      title: t.applicationDetail.approveTitle,
      description: t.applicationDetail.approveDesc,
      confirmLabel: t.applicationDetail.approveConfirm,
      confirmColor: 'bg-green-600 hover:bg-green-700',
      icon: CheckCircle2,
      iconColor: 'text-green-600',
      iconBg: 'bg-green-50',
    },
    on_hold: {
      title: t.applicationDetail.holdTitle,
      description: t.applicationDetail.holdDesc,
      confirmLabel: t.applicationDetail.holdConfirm,
      confirmColor: 'bg-slate-600 hover:bg-slate-700',
      icon: Pause,
      iconColor: 'text-slate-600',
      iconBg: 'bg-slate-100',
    },
    rejected: {
      title: t.applicationDetail.rejectTitle,
      description: t.applicationDetail.rejectDesc,
      confirmLabel: t.applicationDetail.rejectConfirm,
      confirmColor: 'bg-red-600 hover:bg-red-700',
      icon: XCircle,
      iconColor: 'text-red-600',
      iconBg: 'bg-red-50',
    },
    more_info_requested: {
      title: t.applicationDetail.requestInfoTitle,
      description: t.applicationDetail.requestInfoDesc,
      confirmLabel: t.applicationDetail.requestInfoConfirm,
      confirmColor: 'bg-amber-600 hover:bg-amber-700',
      icon: Info,
      iconColor: 'text-amber-600',
      iconBg: 'bg-amber-50',
    },
    meeting_scheduled: {
      title: t.applicationDetail.scheduleMeetingTitle,
      description: t.applicationDetail.scheduleMeetingDesc,
      confirmLabel: t.applicationDetail.scheduleMeetingConfirm,
      confirmColor: 'bg-violet-600 hover:bg-violet-700',
      icon: Calendar,
      iconColor: 'text-violet-600',
      iconBg: 'bg-violet-50',
    },
    shortlisted: {
      title: t.applicationDetail.shortlistTitle,
      description: t.applicationDetail.shortlistDesc,
      confirmLabel: t.applicationDetail.shortlistConfirm,
      confirmColor: 'bg-purple-600 hover:bg-purple-700',
      icon: Star,
      iconColor: 'text-purple-600',
      iconBg: 'bg-purple-50',
    },
  };
}

function ActionConfirmModal({
  status,
  companyName,
  onConfirm,
  onClose,
}: {
  status: ApplicationStatus;
  companyName: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const config = getActionConfirmConfig(t)[status];
  if (!config) return null;

  const Icon = config.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <div className={cn('w-12 h-12 rounded-2xl flex items-center justify-center mb-4', config.iconBg)}>
            <Icon size={22} className={config.iconColor} />
          </div>
          <h3 className="text-base font-bold text-gray-900 mb-1">{config.title}</h3>
          <p className="text-xs text-gray-500 mb-1 font-medium">{companyName}</p>
          <p className="text-xs text-gray-500 leading-relaxed mt-3">{config.description}</p>
        </div>
        <div className="flex gap-2 px-6 pb-6">
          <button
            onClick={onClose}
            className="flex-1 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 px-4 py-2.5 rounded-full transition-colors"
          >
            {t.applicationDetail.cancel}
          </button>
          <button
            onClick={onConfirm}
            className={cn('flex-1 text-xs font-semibold text-white px-4 py-2.5 rounded-full transition-colors', config.confirmColor)}
          >
            {config.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Approve Application Modal ───────────────────────────────────────────────

const PAYMENT_TYPES = ['Wire Transfer', 'SAFE', 'Convertible Note', 'Equity', 'SAFT', 'Check', 'Other'] as const;

function ApproveApplicationModal({
  app,
  onSubmit,
  onClose,
}: {
  app: InvestmentApplication;
  onSubmit: (data: { investmentAmount: string; paymentType: string; investmentDate: string; equityOffered: string; investmentNotes: string }) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [amount, setAmount] = useState(app.fundingAsk || '');
  const [paymentType, setPaymentType] = useState('');
  const [investDate, setInvestDate] = useState(new Date().toISOString().split('T')[0]);
  const [equity, setEquity] = useState(app.equityOffered || '');
  const [investNotes, setInvestNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Approving creates a portfolio record and moves the founder across, so the
  // investor confirms against the actual figures before it is committed.
  const [confirming, setConfirming] = useState(false);

  const cleanAmount = amount.replace(/[,$\s]/g, '');

  /** Validates the investment details, then hands over to the confirmation. */
  const requestConfirm = () => {
    const errs: Record<string, string> = {};
    if (!amount.trim()) errs.amount = t.applicationDetail.amountRequired;
    if (!paymentType) errs.paymentType = t.applicationDetail.paymentTypeRequired;
    if (!investDate) errs.investDate = t.applicationDetail.investmentDateRequired;
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setErrors({});
    setConfirming(true);
  };

  const handleSubmit = () => {
    onSubmit({
      investmentAmount: cleanAmount,
      paymentType,
      investmentDate: investDate,
      equityOffered: equity,
      investmentNotes: investNotes,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      {confirming && (
        <ConfirmDecisionDialog
          tone="approve"
          title={t.confirmDecision.approveTitle.replace(
            '{company}', app.companyName || t.applicationDetail.untitledApplication)}
          lines={[
            t.confirmDecision.approveLine1
              .replace('{amount}', formatCurrency(parseFloat(cleanAmount)))
              .replace('{paymentType}', paymentType),
            t.confirmDecision.approveLine2,
            t.confirmDecision.approveLine3,
          ]}
          confirmLabel={t.confirmDecision.approveConfirm}
          onConfirm={handleSubmit}
          onBack={() => setConfirming(false)}
        />
      )}
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden max-h-[90vh] overflow-y-auto">
        <div className="px-6 pt-6 pb-4">
          <div className="w-12 h-12 rounded-2xl bg-green-50 flex items-center justify-center mb-4">
            <CheckCircle2 size={22} className="text-green-600" />
          </div>
          <h3 className="text-base font-bold text-gray-900 mb-1">{t.applicationDetail.approveInvestTitle}</h3>
          <p className="text-xs text-gray-500 mb-1 font-medium">{app.companyName}</p>
          <p className="text-[11px] text-gray-400 mb-4 leading-relaxed">
            {t.applicationDetail.approveInvestDesc}
          </p>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  {t.applicationDetail.investmentAmount} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">$</span>
                  <input
                    type="text"
                    value={amount}
                    onChange={e => { setAmount(e.target.value); setErrors(p => ({ ...p, amount: '' })); }}
                    placeholder="500,000"
                    className={cn(
                      'w-full text-xs border rounded-xl pl-7 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-400',
                      errors.amount ? 'border-red-300 bg-red-50' : 'border-gray-200'
                    )}
                  />
                </div>
                {errors.amount && <p className="text-[10px] text-red-500 mt-0.5">{errors.amount}</p>}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  {t.applicationDetail.equityOfferedPct}
                </label>
                <input
                  type="text"
                  value={equity}
                  onChange={e => setEquity(e.target.value)}
                  placeholder={t.applicationDetail.equityOfferedPlaceholder}
                  className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                {t.applicationDetail.paymentType} <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PAYMENT_TYPES.map(pt => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => { setPaymentType(pt); setErrors(p => ({ ...p, paymentType: '' })); }}
                    className={cn(
                      'text-[11px] font-medium px-3 py-1.5 rounded-full border transition-all',
                      paymentType === pt
                        ? 'bg-green-50 border-green-300 text-green-700'
                        : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
                    )}
                  >
                    {pt}
                  </button>
                ))}
              </div>
              {errors.paymentType && <p className="text-[10px] text-red-500 mt-0.5">{errors.paymentType}</p>}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                {t.applicationDetail.investmentDate} <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={investDate}
                onChange={e => { setInvestDate(e.target.value); setErrors(p => ({ ...p, investDate: '' })); }}
                className={cn(
                  'w-full text-xs border rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-400',
                  errors.investDate ? 'border-red-300 bg-red-50' : 'border-gray-200'
                )}
              />
              {errors.investDate && <p className="text-[10px] text-red-500 mt-0.5">{errors.investDate}</p>}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">{t.applicationDetail.notes}</label>
              <textarea
                value={investNotes}
                onChange={e => setInvestNotes(e.target.value)}
                placeholder={t.applicationDetail.investmentNotesPlaceholder}
                rows={2}
                className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-400"
              />
            </div>
          </div>
        </div>

        <div className="flex gap-2 px-6 pb-6">
          <button
            onClick={onClose}
            className="flex-1 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 px-4 py-2.5 rounded-full transition-colors"
          >
            {t.applicationDetail.cancel}
          </button>
          <button
            onClick={requestConfirm}
            className="flex-1 text-xs font-semibold text-white bg-green-600 hover:bg-green-700 px-4 py-2.5 rounded-full transition-colors"
          >
            {t.applicationDetail.approveInvestButton}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Schedule Meeting Modal ──────────────────────────────────────────────────

function ScheduleMeetingModal({
  companyName,
  onSubmit,
  onClose,
}: {
  companyName: string;
  onSubmit: (data: { meetingDate: string; meetingLocation: string; meetingLink: string; meetingAgenda: string }) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [link, setLink] = useState('');
  const [agenda, setAgenda] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = () => {
    const errs: Record<string, string> = {};
    if (!date) errs.date = t.applicationDetail.dateRequired;
    if (!time) errs.time = t.applicationDetail.timeRequired;
    if (!agenda.trim()) errs.agenda = t.applicationDetail.agendaRequired;
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    const meetingDate = new Date(`${date}T${time}`).toISOString();
    onSubmit({ meetingDate, meetingLocation: location, meetingLink: link, meetingAgenda: agenda });
  };

  const today = new Date().toISOString().split('T')[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <div className="w-12 h-12 rounded-2xl bg-violet-50 flex items-center justify-center mb-4">
            <Calendar size={22} className="text-violet-600" />
          </div>
          <h3 className="text-base font-bold text-gray-900 mb-1">{t.applicationDetail.scheduleMeetingModalTitle}</h3>
          <p className="text-xs text-gray-500 mb-4">{companyName}</p>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  {t.applicationDetail.date} <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  min={today}
                  value={date}
                  onChange={e => { setDate(e.target.value); setErrors(p => ({ ...p, date: '' })); }}
                  className={cn(
                    'w-full text-xs border rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400',
                    errors.date ? 'border-red-300 bg-red-50' : 'border-gray-200'
                  )}
                />
                {errors.date && <p className="text-[10px] text-red-500 mt-0.5">{errors.date}</p>}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  {t.applicationDetail.time} <span className="text-red-500">*</span>
                </label>
                <input
                  type="time"
                  value={time}
                  onChange={e => { setTime(e.target.value); setErrors(p => ({ ...p, time: '' })); }}
                  className={cn(
                    'w-full text-xs border rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400',
                    errors.time ? 'border-red-300 bg-red-50' : 'border-gray-200'
                  )}
                />
                {errors.time && <p className="text-[10px] text-red-500 mt-0.5">{errors.time}</p>}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">{t.applicationDetail.location}</label>
              <input
                type="text"
                value={location}
                onChange={e => setLocation(e.target.value)}
                placeholder={t.applicationDetail.locationPlaceholder}
                className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">{t.applicationDetail.meetingLink}</label>
              <input
                type="url"
                value={link}
                onChange={e => setLink(e.target.value)}
                placeholder={t.applicationDetail.meetingLinkPlaceholder}
                className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                {t.applicationDetail.agendaNotes} <span className="text-red-500">*</span>
              </label>
              <textarea
                value={agenda}
                onChange={e => { setAgenda(e.target.value); setErrors(p => ({ ...p, agenda: '' })); }}
                placeholder={t.applicationDetail.agendaPlaceholder}
                rows={3}
                className={cn(
                  'w-full text-xs border rounded-xl px-3 py-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400',
                  errors.agenda ? 'border-red-300 bg-red-50' : 'border-gray-200'
                )}
              />
              {errors.agenda && <p className="text-[10px] text-red-500 mt-0.5">{errors.agenda}</p>}
            </div>
          </div>
        </div>

        <div className="flex gap-2 px-6 pb-6">
          <button
            onClick={onClose}
            className="flex-1 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 px-4 py-2.5 rounded-full transition-colors"
          >
            {t.applicationDetail.cancel}
          </button>
          <button
            onClick={handleSubmit}
            className="flex-1 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 px-4 py-2.5 rounded-full transition-colors"
          >
            {t.applicationDetail.scheduleMeetingButton}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ApplicationDetail() {
  const { id } = useParams<{ id: string }>();
  const { currentUser, isInvestor, isFounder, viewerRole, reviewerLevel, isReviewer } = useAuth();
  const { t, language } = useLanguage();
  useHeaderInPage();

  const [app, setApp] = useState<InvestmentApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [showMessage, setShowMessage] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ApplicationStatus | null>(null);

  /**
   * AI assessment. Held in its own state rather than read straight off `app`
   * so a fresh score shows immediately, and a save that fails still leaves the
   * reviewer looking at the assessment they just paid for.
   */
  const [aiScore, setAiScore] = useState<AiAssessment | null>(null);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState('');

  const [docViewer, setDocViewer] = useState<{ name: string; fileName: string } | null>(null);
  const [docViewerUrl, setDocViewerUrl] = useState<string | null>(null);
  const [docViewerLoading, setDocViewerLoading] = useState(false);
  const [docViewerError, setDocViewerError] = useState('');
  const docViewerRevokeRef = React.useRef(false);

  const loadApp = useCallback(async () => {
    if (!id) return;
    try {
      const result = await getApplicationById(id, isInvestor, viewerRole);
      if (result) {
        setApp(result);
        setNotes(result.investorNotes || '');
        setAiScore(parseAiAssessment(result.aiAssessment || ''));
      } else {
        setError(t.applicationDetail.applicationNotFound);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.applicationDetail.failedToLoad);
    }
    setLoading(false);
  }, [id, isInvestor, viewerRole, t]);

  useEffect(() => { loadApp(); }, [loadApp]);

  if (isFounder) {
    return <Navigate to="/applications/track" replace />;
  }

  const handleStatusChange = async (newStatus: ApplicationStatus) => {
    if (!app || !id) return;
    setActionLoading(newStatus);
    setActionError('');

    try {
      await updateApplicationStatus(id, newStatus, currentUser.name, isInvestor);

      const notifGen = getNotificationMessages(t)[newStatus];
      if (notifGen) {
        const { title, message } = notifGen(app.companyName, currentUser.name);
        addNotification({
          type: 'company_update',
          title,
          message,
          actor: currentUser.name,
          actorRole: 'investor',
          targetRole: 'founder',
          targetEmail: app.founderEmail,
          link: '/applications/track',
        });
      } else {
        const statusLabel = getStatusConfig(t)[newStatus]?.label ?? newStatus;
        addNotification({
          type: 'company_update',
          title: t.notificationMessages.genericStatusTitle.replace('{status}', statusLabel),
          message: t.notificationMessages.genericStatusMessage.replace('{c}', app.companyName).replace('{status}', statusLabel).replace('{i}', currentUser.name),
          actor: currentUser.name,
          actorRole: 'investor',
          targetRole: 'founder',
          targetEmail: app.founderEmail,
          link: '/applications/track',
        });
      }

      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.applicationDetail.failedToUpdateStatus;
      console.error('Failed to update status:', err);
      setActionError(msg);
    }
    setActionLoading(null);
  };

  /**
   * Runs the assessment, shows it, then persists it.
   *
   * The score is shown before the save so a CRM write failure does not throw
   * away a result the fund has already paid for; the save failing is reported
   * next to the assessment instead of replacing it. Persisting matters because
   * the alternative is every reviewer on the chain triggering their own run of
   * the same application, and three reviewers reading three different scores.
   */
  const handleAiScore = async () => {
    if (!id || !app) return;
    setAiRunning(true);
    setAiError('');
    try {
      const result = await requestAiAssessment(app, currentUser.name);
      setAiScore(result);
      try {
        await saveAiAssessment(id, result, isInvestor);
        setApp(prev => (prev ? { ...prev, aiAssessment: JSON.stringify(result) } : prev));
      } catch (saveErr) {
        setAiError(saveErr instanceof Error
          ? `Scored, but could not be saved: ${saveErr.message}`
          : 'Scored, but could not be saved.');
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI scoring failed.');
    }
    setAiRunning(false);
  };

  const handleSaveNotes = async () => {
    if (!id) return;
    setSavingNotes(true);
    await updateApplication(id, { investorNotes: notes }, isInvestor);
    setTimeout(() => setSavingNotes(false), 400);
  };

  const handleSendMessage = async () => {
    if (!app || !id || !messageText.trim()) return;
    setSendingMessage(true);
    const existing = app.investorNotes || '';
    const timestamp = new Date().toLocaleString();
    const newNotes = existing
      ? `${existing}\n\n[${timestamp}] ${currentUser.name}: ${messageText}`
      : `[${timestamp}] ${currentUser.name}: ${messageText}`;
    await updateApplication(id, {
      investorNotes: newNotes,
      reviewedBy: currentUser.name,
      reviewedAt: new Date().toISOString(),
    }, isInvestor);

    addNotification({
      type: 'company_update',
      title: t.notificationMessages.messageFromInvestorTitle,
      message: t.notificationMessages.messageFromInvestorMessage
        .replace('{i}', currentUser.name)
        .replace('{c}', app.companyName)
        .replace('{msg}', `${messageText.slice(0, 80)}${messageText.length > 80 ? '...' : ''}`),
      actor: currentUser.name,
      actorRole: 'investor',
      targetRole: 'founder',
      targetEmail: app.founderEmail,
      link: '/applications/track',
    });

    window.dispatchEvent(new Event('notifications-updated'));
    setMessageText('');
    setShowMessage(false);
    setSendingMessage(false);
    await loadApp();
  };

  const handleRequestDocs = async (docs: RequestedDocument[]) => {
    if (!app || !id) return;
    setShowDocsModal(false);
    setActionLoading('documents_requested');
    setActionError('');
    try {
      // Deliberately does NOT touch Application_Status. Requesting documents is
      // a supporting action: the application must stay in the current
      // reviewer's queue. The pending state is derived from
      // requestedDocuments, not from the stage.
      await updateApplication(id, {
        requestedDocuments: stringifyRequestedDocuments(docs),
        reviewedBy: currentUser.name,
        reviewedAt: new Date().toISOString(),
      }, isInvestor);

      const docNames = docs.map(d => d.type).join(', ');
      addNotification({
        type: 'company_update',
        title: t.notificationMessages.documentsRequestedNotifTitle,
        message: t.notificationMessages.documentsRequestedNotifMessage.replace('{i}', currentUser.name).replace('{c}', app.companyName).replace('{docs}', docNames),
        actor: currentUser.name,
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: app.founderEmail,
        link: '/applications/track',
        requestedDocs: docs.map(d => d.type),
      });
      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.applicationDetail.failedToRequestDocuments;
      setActionError(msg);
    }
    setActionLoading(null);
  };

  const handleApprove = async (details: ApprovalDetails) => {
    if (!app || !id) return;
    setShowApproveModal(false);
    setActionLoading('approved');
    setActionError('');
    try {
      // Stamp the final decision into the shortlisting ledger first, so the
      // audit trail survives even if the portfolio creation step fails.
      await recordFinalDecision(
        id, 'approved', currentUser.name,
        details.investmentNotes || t.reviewPipeline.approvedBanner,
        isInvestor, currentUser.email, viewerRole,
      );
      await approveApplication(id, currentUser.name, isInvestor, details);

      const { title, message } = getNotificationMessages(t).approved(app.companyName, currentUser.name);
      const investmentSuffix = t.notificationMessages.approvedInvestmentSuffix
        .replace('{amount}', `$${Number(details.investmentAmount).toLocaleString()}`)
        .replace('{paymentType}', details.paymentType);
      addNotification({
        type: 'company_update',
        title,
        message: `${message}${investmentSuffix}`,
        actor: currentUser.name,
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: app.founderEmail,
        link: '/applications/track',
      });
      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.applicationDetail.failedToApprove;
      setActionError(msg);
    }
    setActionLoading(null);
  };

  /**
   * Asks the founder for more information. A supporting action: it notifies
   * and records, but never moves the application between review levels.
   */
  const handleRequestInfo = async () => {
    if (!app || !id) return;
    setActionLoading('more_info_requested');
    setActionError('');
    try {
      await updateApplication(id, {
        reviewedBy: currentUser.name,
        reviewedAt: new Date().toISOString(),
      }, isInvestor);
      const notif = getNotificationMessages(t).more_info_requested;
      const { title, message } = notif
        ? notif(app.companyName, currentUser.name)
        : { title: t.applicationDetail.requestInfo, message: t.applicationDetail.requestInfoDesc };
      addNotification({
        type: 'company_update',
        title,
        message,
        actor: currentUser.name,
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: app.founderEmail,
        link: '/applications/track',
      });
      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.applicationDetail.failedToUpdateStatus;
      setActionError(msg);
    }
    setActionLoading(null);
  };

  // ── 3-level shortlisting pipeline ───────────────────────────────────────

  /** Records a decision for one shortlisting level and notifies the founder. */
  const handleLevelDecision = async (level: ReviewLevel, payload: LevelDecisionPayload) => {
    if (!app || !id) return;
    setActionLoading(`level${level}`);
    setActionError('');
    try {
      await recordLevelDecision(id, {
        level,
        outcome: payload.outcome,
        reviewer: currentUser.name,
        reviewerEmail: currentUser.email,
        comment: payload.comment,
        score: payload.score,
        viewer: viewerRole,
      }, isInvestor);

      const levelName = level === 1
        ? t.reviewPipeline.level1
        : level === 2 ? t.reviewPipeline.level2 : t.reviewPipeline.level3;
      const cleared = payload.outcome === 'shortlisted';
      addNotification({
        type: 'company_update',
        title: cleared ? t.reviewPipeline.stateCompleted : t.reviewPipeline.stateNotShortlisted,
        message: `${levelName} — ${cleared ? t.reviewPipeline.stateCompleted : t.reviewPipeline.stateNotShortlisted}: ${payload.comment}`,
        actor: currentUser.name,
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: app.founderEmail,
        link: '/applications/track',
      });
      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.reviewPipeline.failedToRecord;
      console.error('Failed to record level decision:', err);
      setActionError(msg);
    }
    setActionLoading(null);
  };

  /**
   * Final rejection — only reachable once all three levels have cleared
   * (the service re-checks this server-side of the UI).
   */
  const handleFinalReject = async (comment: string) => {
    if (!app || !id) return;
    setActionLoading('rejected');
    setActionError('');
    try {
      await recordFinalDecision(id, 'rejected', currentUser.name, comment, isInvestor, currentUser.email, viewerRole);
      const { title, message } = getNotificationMessages(t).rejected(app.companyName, currentUser.name);
      addNotification({
        type: 'company_update',
        title,
        message: `${message} — ${comment}`,
        actor: currentUser.name,
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: app.founderEmail,
        link: '/applications/track',
      });
      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.reviewPipeline.failedToRecord;
      console.error('Failed to reject application:', err);
      setActionError(msg);
    }
    setActionLoading(null);
  };

  /** Opens the Approve & Invest modal, guarding the level-3 gate. */
  const handleOpenApprove = () => {
    if (!app) return;
    if (isReviewer) {
      setActionError(t.reviewerQueue.onlyInvestorDecides);
      return;
    }
    const state = getPipelineState(app);
    if (!state.finalUnlocked) {
      setActionError(t.reviewPipeline.levelLocked);
      return;
    }
    setActionError('');
    setShowApproveModal(true);
  };

  const closeDocViewer = () => {
    if (docViewerRevokeRef.current && docViewerUrl) URL.revokeObjectURL(docViewerUrl);
    setDocViewer(null);
    setDocViewerUrl(null);
    setDocViewerError('');
  };

  // Views a requested document the founder uploaded directly. Current uploads
  // live on this Application's own Requested_Document_Files field
  // (doc.fileAttachmentId); older records point at a My_Documents record
  // instead (doc.documentId/doc.recordId + doc.attachmentId — recordId is
  // the mobile app's key name for the same documentId value), from before
  // requested-doc uploads moved off the Documents module. Both of those
  // legacy shapes need an authenticated fetch via resolveDocumentUrl — the
  // mobile app also stores a raw (auth-required) Zoho API URL in doc.link
  // for these, which must never be opened as a plain hyperlink.
  const handleViewRequestedFile = async (doc: RequestedDocument) => {
    const legacyFileId = requestedDocumentFileId(doc);
    if (!doc.fileAttachmentId && !(legacyFileId && doc.attachmentId)) return;
    setDocViewer({ name: doc.type, fileName: doc.fileName || doc.type });
    setDocViewerUrl(null);
    setDocViewerError('');
    setDocViewerLoading(true);
    try {
      const { url, revoke } = doc.fileAttachmentId
        ? await resolveApplicationDocumentUrl(app!.id, doc.fileAttachmentId)
        : await resolveDocumentUrl({
            id: legacyFileId!, fileUploadId: doc.attachmentId!, fileUrl: '', fileName: doc.fileName || '',
          } as CRMDocument);
      docViewerRevokeRef.current = revoke;
      setDocViewerUrl(url);
    } catch (err) {
      setDocViewerError(err instanceof Error ? err.message : 'Failed to open document.');
    } finally {
      setDocViewerLoading(false);
    }
  };

  const handleDocViewerDownload = () => {
    if (!docViewerUrl || !docViewer) return;
    const a = document.createElement('a');
    a.href = docViewerUrl;
    a.download = docViewer.fileName || 'document';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadAttachment = async (recordId: string, attachmentId: string, fileName: string) => {
    try {
      const isFounderRole = loadRole() === 'founder';
      const blob = isFounderRole
        ? await portalDownloadAttachment('Applications', recordId, attachmentId)
        : await zohoDownloadAttachment('Applications', recordId, attachmentId);
      if (!blob) { alert('Could not download file.'); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert('Download failed. Please try again.');
    }
  };

  const handleScheduleMeeting = async (data: { meetingDate: string; meetingLocation: string; meetingLink: string; meetingAgenda: string }) => {
    if (!app || !id) return;
    setShowMeetingModal(false);
    setActionLoading('meeting_scheduled');
    setActionError('');
    try {
      // Supporting action — stage unchanged, see handleRequestDocs. The meeting
      // state is derived from meetingDate.
      await updateApplication(id, {
        ...data,
        reviewedBy: currentUser.name,
        reviewedAt: new Date().toISOString(),
      }, isInvestor);

      const meetingTime = new Date(data.meetingDate).toLocaleString(language === 'ja' ? 'ja-JP' : 'en-US', {
        dateStyle: 'medium', timeStyle: 'short',
      });
      const details = [meetingTime];
      if (data.meetingLocation) details.push(data.meetingLocation);
      if (data.meetingLink) details.push(data.meetingLink);

      addNotification({
        type: 'company_update',
        title: t.applicationDetail.scheduleMeetingTitle,
        message: t.notificationMessages.meetingScheduledNotifMessage
          .replace('{i}', currentUser.name)
          .replace('{c}', app.companyName)
          .replace('{details}', details.join(' · '))
          .replace('{agenda}', data.meetingAgenda),
        actor: currentUser.name,
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: app.founderEmail,
        link: '/applications/track',
      });
      window.dispatchEvent(new Event('notifications-updated'));
      await loadApp();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.applicationDetail.failedToScheduleMeeting;
      setActionError(msg);
    }
    setActionLoading(null);
  };

  const locale = language === 'ja' ? 'ja-JP' : 'en-US';

  /** Soft teal / sky wash behind the top of the page. */
  const wash = (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(60%_80%_at_15%_0%,rgba(153,246,228,0.35),transparent_70%),radial-gradient(50%_70%_at_85%_10%,rgba(186,230,253,0.4),transparent_70%)]" />
  );
  const backButton = (
    <Link to="/applications" aria-label={t.applicationDetail.backToApplications} title={t.applicationDetail.backToApplications}
      className="w-10 h-10 rounded-full bg-white ring-1 ring-gray-200 shadow-sm flex items-center justify-center text-gray-500 hover:text-gray-900 hover:ring-gray-300 transition-colors flex-shrink-0">
      <ArrowLeft size={16} />
    </Link>
  );

  if (loading) return (
    <div className="relative px-4 sm:px-6 lg:px-8 py-4 sm:py-5 w-full">
      {wash}
      <div className="relative animate-pulse space-y-4">
        <div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-white" /><div className="w-11 h-11 rounded-2xl bg-white" /><div className="h-6 w-56 bg-white rounded-lg" /></div>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 h-64 rounded-3xl bg-gray-200/70" />
          <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">{[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-32 rounded-3xl bg-white ring-1 ring-gray-100" />)}</div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 h-80 rounded-3xl bg-white ring-1 ring-gray-100" />
          <div className="lg:col-span-4 h-80 rounded-3xl bg-white ring-1 ring-gray-100" />
        </div>
      </div>
    </div>
  );

  if (error || !app) return (
    <div className="relative px-4 sm:px-6 lg:px-8 py-4 sm:py-5 w-full">
      {wash}
      <div className="relative z-20 flex items-center gap-3 mb-4 px-1">
        {backButton}
        <h1 className="mr-auto text-xl font-bold tracking-tight text-gray-900">{t.applications.title}</h1>
        <div className="hidden md:flex items-center gap-2"><HeaderActions /></div>
      </div>
      <div className={cn(CARD, 'relative text-center py-16 px-6')}>
        <span className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-violet-50 text-violet-500 flex items-center justify-center"><Inbox size={24} /></span>
        <p className="text-sm font-semibold text-gray-700">{error || t.applicationDetail.applicationNotFound}</p>
        <Link to="/applications" className="inline-flex items-center gap-1.5 mt-4 h-9 px-4 rounded-full bg-gray-900 text-white text-sm font-semibold hover:bg-black">
          <ArrowLeft size={14} /> {t.applicationDetail.backToApplications}
        </Link>
      </div>
    </div>
  );

  // Once the investor has decided the record is closed: no supporting
  // actions, no notes, no messages. The service refuses these writes anyway;
  // this keeps the UI honest about it.
  const locked = isApplicationLocked(app);
  const lockReason = applicationLockReason(app);

  // Supporting actions only — Approve / Reject / Shortlist live in the
  // 3-level shortlisting pipeline and are gated by it.
  const actions: { label: string; desc: string; status: ApplicationStatus; icon: React.ElementType; tone: string; notifyOnly?: boolean }[] = [
    { label: t.applicationDetail.requestInfo,     desc: t.applicationDetail.actionInfoDesc,    status: 'more_info_requested', icon: MessageSquare, tone: 'bg-orange-50 text-orange-600', notifyOnly: true },
    { label: t.applicationDetail.requestDocs,     desc: t.applicationDetail.actionDocsDesc,    status: 'documents_requested', icon: FileUp,        tone: 'bg-orange-50 text-orange-600' },
    { label: t.applicationDetail.scheduleMeeting, desc: t.applicationDetail.actionMeetingDesc, status: 'meeting_scheduled',   icon: Calendar,      tone: 'bg-violet-50 text-violet-600' },
  ];

  let supportingDocs: { name: string; url: string }[] = [];
  try {
    if (app.supportingDocs) supportingDocs = JSON.parse(app.supportingDocs);
  } catch { /* ignore */ }

  const requestedDocs = parseRequestedDocuments(app.requestedDocuments);
  const docsReceived = requestedDocs.filter(d => d.status === 'submitted' || d.status === 'uploaded').length;

  const ask = parseFloat(app.fundingAsk);
  const valuation = parseFloat(app.currentValuation);
  const statusLabel = (getStatusConfig(t)[app.status] ?? getStatusConfig(t).submitted).label;
  /** The funding-ask card turns deep rose once the application is turned down; teal otherwise. */
  const declined = app.status === 'rejected' || app.status === 'not_shortlisted';
  const hero = declined
    ? { bg: 'from-[#2a0f1a] via-[#3a1424] to-[#5c1a33] shadow-[0_20px_40px_-24px_rgba(76,5,25,0.7)]', glowA: 'bg-rose-400/30', glowB: 'bg-pink-300/20', chip: 'bg-rose-300/15 text-rose-200', pill: 'text-rose-100 bg-rose-300/15 ring-rose-200/20' }
    : { bg: 'from-[#0b1d2a] via-[#0e2e3b] to-[#0f4d4b] shadow-[0_20px_40px_-24px_rgba(8,47,73,0.7)]', glowA: 'bg-teal-400/30', glowB: 'bg-sky-400/25', chip: 'bg-teal-300/15 text-teal-200', pill: 'text-teal-100 bg-teal-300/15 ring-teal-200/20' };

  /** The founder's headline figures, as tiles. Missing ones say so instead of showing 0. */
  const tiles: { label: string; value?: string; icon: React.ElementType; cost?: boolean }[] = [
    { label: t.applicationDetail.currentRevenue, value: app.currentRevenue, icon: DollarSign },
    { label: t.applicationDetail.mrr,            value: app.mrr,            icon: TrendingUp },
    { label: t.applicationDetail.arr,            value: app.arr,            icon: Activity },
    { label: t.applicationDetail.activeUsers,    value: app.activeUsers,    icon: Users },
    { label: t.applicationDetail.monthlyBurn,    value: app.monthlyBurn,    icon: Flame,     cost: true },
    { label: t.applicationDetail.runway,         value: app.runway,         icon: Hourglass, cost: true },
  ];
  const signals = [
    { label: t.applicationDetail.momGrowth, value: app.momGrowth },
    { label: t.applicationDetail.churnRate, value: app.churnRate },
    { label: t.applicationDetail.nps,       value: app.nps },
    { label: app.keyMetricLabel || t.applicationDetail.keyMetric, value: app.keyMetric },
  ].filter(s => s.value);

  const hasStory = !!(app.problemStatement || app.solution || app.targetMarket || app.businessModel || app.competitiveAdvantage || app.companyDescription);
  const hasMaterials = !!(app.pitchDeckUrl || app.demoVideoUrl || supportingDocs.length);
  const website = app.companyWebsite ? (app.companyWebsite.startsWith('http') ? app.companyWebsite : `https://${app.companyWebsite}`) : '';
  const founderInitials = (app.founderName || '?').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();

  const meeting = app.meetingDate ? new Date(app.meetingDate) : null;
  const meetingValid = meeting && !isNaN(meeting.getTime());

  return (
    <div className="relative px-4 sm:px-6 lg:px-8 py-4 sm:py-5 w-full">
      {wash}
      {docViewer && (
        <DocumentViewerModal
          title={docViewer.name}
          fileName={docViewer.fileName}
          url={docViewerUrl}
          loading={docViewerLoading}
          error={docViewerError}
          previewable={/\.pdf$/i.test(docViewer.fileName || '')}
          onClose={closeDocViewer}
          onDownload={handleDocViewerDownload}
        />
      )}

      {showDocsModal && (
        <RequestDocsModal
          existingDocs={requestedDocs}
          onSubmit={handleRequestDocs}
          onClose={() => setShowDocsModal(false)}
        />
      )}

      {showApproveModal && (
        <ApproveApplicationModal
          app={app}
          onSubmit={handleApprove}
          onClose={() => setShowApproveModal(false)}
        />
      )}

      {showMeetingModal && (
        <ScheduleMeetingModal
          companyName={app.companyName || t.applicationDetail.untitledApplication}
          onSubmit={handleScheduleMeeting}
          onClose={() => setShowMeetingModal(false)}
        />
      )}

      {confirmAction && (
        <ActionConfirmModal
          status={confirmAction}
          companyName={app.companyName || t.applicationDetail.untitledApplication}
          onConfirm={() => {
            const action = confirmAction;
            setConfirmAction(null);
            handleStatusChange(action);
          }}
          onClose={() => setConfirmAction(null)}
        />
      )}

      {/* ── Heading row: back, logo, company, status and the top bar's controls ── */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-4 px-1">
        {backButton}
        <CompanyLogo name={app.companyName || '?'} website={app.companyWebsite} size={11} className="rounded-2xl ring-2 ring-white shadow" />
        <div className="mr-auto min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold tracking-tight text-gray-900 truncate">{app.companyName || t.applicationDetail.untitledApplication}</h1>
            <StatusBadge status={app.status} />
          </div>
          <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5 min-w-0 flex-wrap">
            {app.companyIndustry && <span className="font-medium text-gray-600">{app.companyIndustry}</span>}
            {app.companyLocation && <><span aria-hidden>·</span><span className="inline-flex items-center gap-1"><MapPin size={11} className="text-gray-400" />{app.companyLocation}</span></>}
            {app.founderName && <><span aria-hidden>·</span><span>{app.founderName}</span></>}
            {app.submittedAt && <><span aria-hidden>·</span><span className="whitespace-nowrap">{t.applicationDetail.submittedAgo.replace('{time}', relativeTime(app.submittedAt, t, language))}</span></>}
          </p>
        </div>
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      <div className="relative space-y-4">
        {/* ── Headline: the ask + the founder's figures ───────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <section className={cn('xl:col-span-5 relative overflow-hidden rounded-3xl bg-gradient-to-br text-white p-6', hero.bg)}>
            <div className={cn('pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full blur-3xl', hero.glowA)} aria-hidden />
            <div className={cn('pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full blur-3xl', hero.glowB)} aria-hidden />
            <div className="relative">
              <div className="flex items-center gap-2">
                <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center', hero.chip)}><Wallet size={15} /></span>
                <p className="text-sm font-medium text-gray-300">{t.applicationDetail.fundingAsk}</p>
                {app.companyStage && <span className={cn('ml-auto text-[10px] font-semibold uppercase tracking-wide ring-1 rounded-full px-2.5 py-0.5', hero.pill)}>{app.companyStage}</span>}
              </div>
              <p className="mt-4 text-4xl sm:text-[2.75rem] font-bold tracking-tight tabular-nums">{formatCurrency(ask)}</p>
              <p className="mt-1 text-sm text-gray-400">
                {t.applicationDetail.heroSub.replace('{status}', statusLabel)}
              </p>

              {app.useOfFunds && (
                <div className="mt-5 rounded-2xl bg-white/[0.06] ring-1 ring-white/10 px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t.applicationDetail.useOfFunds}</p>
                  <p className="mt-1 text-xs text-gray-200 leading-relaxed line-clamp-3 whitespace-pre-wrap">{app.useOfFunds}</p>
                </div>
              )}

              <div className="mt-6 grid grid-cols-3 gap-3 pt-5 border-t border-white/10">
                {[
                  [t.applicationDetail.valuation, formatCurrency(valuation)],
                  [t.applicationDetail.equityOffered, app.equityOffered ? percent(app.equityOffered) : '—'],
                  [t.applicationDetail.aiScore, aiScore ? `${aiScore.total}/100` : '—'],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <p className="text-base font-bold tabular-nums truncate">{value}</p>
                    <p className="text-[11px] text-gray-400 truncate">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {tiles.map(tile => (
              <div key={tile.label} className={cn('rounded-3xl ring-1 p-5 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)] min-w-0',
                tile.cost ? 'bg-gradient-to-br from-sky-100/80 to-white ring-sky-100' : 'bg-gradient-to-br from-teal-100/80 to-white ring-teal-100')}>
                <Chip icon={tile.icon} tone={tile.cost ? 'bg-white text-sky-600' : 'bg-white text-teal-600'} />
                <p className={cn('mt-4 text-2xl font-bold tabular-nums tracking-tight truncate', tile.value ? 'text-gray-900' : 'text-gray-900/30')} title={tile.value}>
                  {displayFigure(tile.value)}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-gray-800 truncate">{tile.label}</p>
                <p className="text-[11px] text-gray-600/70 truncate">{tile.value ? t.applicationDetail.founderReported : t.applicationDetail.notProvided}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Body ──────────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">

          {/* LEFT — the application itself, read top to bottom */}
          <div className="lg:col-span-8 space-y-4 min-w-0">

            {/* AI assessment — advisory; reviewers and investors only. */}
            {!isFounder && (
              <AiAssessmentPanel
                assessment={aiScore}
                running={aiRunning}
                error={aiError}
                canScore={hasAssessableContent(app)}
                onScore={handleAiScore}
                scoredByLabel={aiScore?.scoredAt
                  ? (aiScore.scoredBy
                      ? t.aiScoring.scoredBy
                          .replace('{who}', aiScore.scoredBy)
                          .replace('{when}', relativeTime(aiScore.scoredAt, t, language))
                      : t.aiScoring.scoredOn
                          .replace('{when}', relativeTime(aiScore.scoredAt, t, language)))
                  : undefined}
              />
            )}

            {/* The pitch, in the founder's words */}
            {hasStory && (
              <section className={cn(CARD, 'overflow-hidden')}>
                <div className="px-5 sm:px-6 pt-5 pb-4 bg-gradient-to-r from-violet-50/80 to-transparent">
                  <CardHead icon={Lightbulb} title={t.applicationDetail.businessOverview} sub={t.applicationDetail.storySub} />
                </div>
                <div className="px-5 sm:px-6 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <StoryBlock icon={Building2} label={t.applicationDetail.aboutTheCompany} text={app.companyDescription} wide />
                  <StoryBlock icon={Target} label={t.applicationDetail.problem} text={app.problemStatement} />
                  <StoryBlock icon={Lightbulb} label={t.applicationDetail.solution} text={app.solution} />
                  <StoryBlock icon={Users} label={t.applicationDetail.targetMarket} text={app.targetMarket} />
                  <StoryBlock icon={Layers} label={t.applicationDetail.businessModel} text={app.businessModel} />
                  <StoryBlock icon={Shield} label={t.applicationDetail.competitiveAdvantage} text={app.competitiveAdvantage} wide />
                </div>
              </section>
            )}

            {/* Traction signals + funding history */}
            {(signals.length > 0 || app.previousFunding) && (
              <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-orange-50 to-white ring-1 ring-orange-100 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.3)]">
                <CardHead icon={TrendingUp} tone="bg-white text-orange-600 ring-1 ring-orange-100" title={t.applicationDetail.traction} sub={t.applicationDetail.founderReported} />
                {signals.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {signals.map(s => (
                      <div key={s.label} className="rounded-2xl bg-white/80 ring-1 ring-white px-4 py-3 shadow-sm min-w-0">
                        <p className="text-lg font-bold text-gray-900 tabular-nums truncate" title={s.value}>{s.value}</p>
                        <p className="text-[11px] text-gray-500 truncate">{s.label}</p>
                      </div>
                    ))}
                  </div>
                )}
                {app.previousFunding && (
                  <div className="mt-3 rounded-2xl bg-white/80 ring-1 ring-white px-4 py-3 shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t.applicationDetail.previousFunding}</p>
                    <p className="mt-1 text-[13px] text-gray-700 leading-relaxed whitespace-pre-wrap">{app.previousFunding}</p>
                  </div>
                )}
              </section>
            )}

            {/* Pitch deck, demo video, supporting documents */}
            {hasMaterials && (
              <section className={cn(CARD, 'p-5 sm:p-6')}>
                <CardHead icon={FileText} title={t.applicationDetail.materials} />
                <div className="mt-4 space-y-3">
                  {app.pitchDeckUrl && (app.pitchDeckUrl.startsWith('data:') ? (
                    <iframe src={app.pitchDeckUrl} className="w-full rounded-2xl ring-1 ring-gray-100" style={{ height: '500px' }} title={t.applicationDetail.pitchDeck} />
                  ) : (
                    <a href={app.pitchDeckUrl} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-3 rounded-2xl bg-gray-50 ring-1 ring-gray-100 px-4 py-3 hover:bg-violet-50/60 transition-colors group">
                      <Chip icon={FileText} />
                      <span className="min-w-0 mr-auto">
                        <span className="block text-sm font-semibold text-gray-900 group-hover:text-violet-700 truncate">{app.pitchDeckName || t.applicationDetail.viewPitchDeck}</span>
                        <span className="block text-[11px] text-gray-500">{t.applicationDetail.pitchDeck}</span>
                      </span>
                      <ExternalLink size={13} className="text-gray-400 flex-shrink-0" />
                    </a>
                  ))}
                  {app.demoVideoUrl && (
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-bold text-gray-900 mb-2"><Video size={13} className="text-violet-500" /> {t.applicationDetail.demoVideo}</p>
                      <VideoEmbed url={app.demoVideoUrl} />
                    </div>
                  )}
                  {supportingDocs.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-gray-900 mb-2">{t.applicationDetail.supportingDocuments}</p>
                      <ul className="rounded-2xl ring-1 ring-gray-100 divide-y divide-gray-100 overflow-hidden">
                        {supportingDocs.map((doc, i) => (
                          <li key={i}>
                            <a href={doc.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors group">
                              <FileText size={14} className="text-gray-400 flex-shrink-0" />
                              <span className="text-xs font-medium text-gray-700 group-hover:text-violet-700 truncate mr-auto">{doc.name}</span>
                              <ExternalLink size={11} className="text-gray-300 flex-shrink-0" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Requested documents */}
            {requestedDocs.length > 0 && (
              <section className={cn(CARD, 'p-5 sm:p-6')}>
                <CardHead icon={FileUp} tone="bg-orange-50 text-orange-600" title={t.applicationDetail.requestedDocuments}
                  sub={t.applicationDetail.docsReceived.replace('{n}', String(docsReceived)).replace('{total}', String(requestedDocs.length))}
                  right={<span className="text-right"><span className="block text-lg font-bold text-gray-900 tabular-nums leading-none">{Math.round((docsReceived / requestedDocs.length) * 100)}%</span></span>} />
                <div className="mt-3 h-2 rounded-full bg-orange-50 overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-orange-300 to-orange-400 transition-all" style={{ width: `${(docsReceived / requestedDocs.length) * 100}%` }} />
                </div>
                <ul className="mt-4 rounded-2xl ring-1 ring-gray-100 divide-y divide-gray-100 overflow-hidden">
                  {requestedDocs.map((doc, i) => {
                    // A submitted doc is one of: a file the founder uploaded directly
                    // (doc.fileAttachmentId — lives on this Application's own
                    // Requested_Document_Files field, the current path; or the legacy
                    // doc.documentId/doc.recordId + doc.attachmentId pointing at a
                    // My_Documents record, from before uploads moved off the Documents
                    // module — the mobile app writes recordId instead of documentId
                    // for this same reference), a share link (doc.link, or an older
                    // record where attachmentId holds an http URL directly — but NOT
                    // when a legacyFileId is also present, since the mobile app also
                    // stashes an auth-required Zoho API URL in link alongside recordId),
                    // or a legacy CRM Applications-module attachment (attachmentId that
                    // isn't a URL and there's no documentId/recordId — never actually
                    // populated by any current write path, kept only for old data).
                    const legacyFileId = requestedDocumentFileId(doc);
                    const uploadedFile = doc.fileAttachmentId || (legacyFileId && doc.attachmentId) ? doc : null;
                    const linkUrl = !uploadedFile && (doc.link || (doc.attachmentId && /^https?:\/\//i.test(doc.attachmentId) ? doc.attachmentId : '')) || '';
                    const crmAttachmentId = !uploadedFile && !linkUrl && doc.attachmentId && !/^https?:\/\//i.test(doc.attachmentId) ? doc.attachmentId : '';
                    const hasFile = doc.status === 'submitted' || doc.status === 'uploaded';
                    const viewCls = 'inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 transition-colors';
                    const viewButton = uploadedFile ? (
                      <button onClick={() => handleViewRequestedFile(uploadedFile)} className={viewCls}><Download size={11} /> {t.applicationDetail.view}</button>
                    ) : linkUrl ? (
                      <a href={linkUrl} target="_blank" rel="noopener noreferrer" className={viewCls}><ExternalLink size={11} /> {t.applicationDetail.view}</a>
                    ) : crmAttachmentId ? (
                      <button onClick={() => handleDownloadAttachment(id!, crmAttachmentId, doc.fileName || 'document')} className={viewCls}><Download size={11} /> {t.applicationDetail.view}</button>
                    ) : null;
                    return (
                      <li key={i} className="flex items-center gap-3 px-4 py-3">
                        <Chip icon={hasFile ? Check : Clock} size="w-8 h-8"
                          tone={hasFile ? 'bg-emerald-50 text-emerald-600' : 'bg-orange-50 text-orange-500'} />
                        <div className="min-w-0 mr-auto">
                          <p className="text-xs font-semibold text-gray-900 truncate">{doc.type}</p>
                          {doc.fileName && hasFile && doc.fileName !== doc.type
                            ? <p className="text-[11px] text-gray-400 truncate">{doc.fileName}</p>
                            : !hasFile && <p className="text-[11px] text-gray-400">{t.applicationDetail.awaitingFounder}</p>}
                        </div>
                        {hasFile && viewButton}
                        <span className={cn('inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 flex-shrink-0',
                          doc.status === 'submitted' ? TONE.won : doc.status === 'uploaded' ? TONE.moving : TONE.waiting)}>
                          {doc.status === 'submitted' ? t.applicationDetail.submittedStatus : doc.status === 'uploaded' ? t.applicationDetail.uploadedStatus : t.applicationDetail.pendingStatus}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Meeting */}
            {meetingValid && meeting && (
              <section className="rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-violet-50 to-white ring-1 ring-violet-100 shadow-[0_10px_30px_-22px_rgba(67,56,202,0.3)]">
                <CardHead icon={Calendar} tone="bg-white text-violet-600 ring-1 ring-violet-100" title={t.applicationDetail.meetingDetails} />
                <div className="mt-4 flex gap-4 flex-wrap sm:flex-nowrap">
                  <div className="w-20 flex-shrink-0 rounded-2xl bg-white ring-1 ring-violet-100 shadow-sm overflow-hidden text-center">
                    <p className="bg-violet-500 text-white text-[10px] font-bold uppercase tracking-wide py-1">{meeting.toLocaleDateString(locale, { month: 'short' })}</p>
                    <p className="text-3xl font-bold text-gray-900 tabular-nums pt-1">{meeting.getDate()}</p>
                    <p className="text-[10px] text-gray-500 pb-1.5">{meeting.toLocaleDateString(locale, { weekday: 'short' })}</p>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-sm font-bold text-gray-900">
                      {meeting.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                      <span className="ml-2 font-semibold text-violet-700">{meeting.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
                    </p>
                    {app.meetingLocation && <p className="flex items-center gap-2 text-xs text-gray-600"><MapPin size={13} className="text-gray-400" />{app.meetingLocation}</p>}
                    {app.meetingLink && (
                      <a href={app.meetingLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs font-semibold text-violet-700 hover:underline min-w-0">
                        <Video size={13} className="flex-shrink-0" /><span className="truncate">{app.meetingLink}</span>
                      </a>
                    )}
                    {app.meetingAgenda && (
                      <div className="rounded-2xl bg-white/80 ring-1 ring-white px-4 py-3 shadow-sm">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t.applicationDetail.agenda}</p>
                        <p className="mt-1 text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">{app.meetingAgenda}</p>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Investor notes */}
            <section className={cn(CARD, 'p-5 sm:p-6')}>
              <CardHead icon={StickyNote} title={t.applicationDetail.investorNotes}
                right={!locked && (
                  <button onClick={handleSaveNotes} disabled={savingNotes}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 text-white text-xs font-semibold hover:bg-black transition-colors disabled:opacity-50">
                    <Check size={13} /> {savingNotes ? t.applicationDetail.savingNotes : t.applicationDetail.saveNotes}
                  </button>
                )} />
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder={t.applicationDetail.notesPlaceholder}
                disabled={locked}
                readOnly={locked}
                className={cn(
                  'mt-4 w-full text-[13px] text-gray-700 leading-relaxed rounded-2xl bg-gray-50/70 ring-1 ring-gray-100 border-0 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-violet-300 focus:bg-white resize-y',
                  locked && 'text-gray-400 cursor-not-allowed',
                )}
                rows={5}
              />
            </section>
          </div>

          {/* RIGHT — the review and what you can do about it. First on mobile,
              where a single column would otherwise bury the reason a reviewer
              opened the page. */}
          <div className="lg:col-span-4 space-y-4 order-first lg:order-none min-w-0">
            <ReviewPipeline
              app={app}
              onLevelDecision={handleLevelDecision}
              onApprove={handleOpenApprove}
              onReject={handleFinalReject}
              actionLoading={!!actionLoading}
              error={actionError}
              actableLevel={reviewerLevel}
              canDecideFinal={!isReviewer}
              reviewerName={currentUser.name}
              dense
            />

            {isInvestor && !isReviewer && <ApplicationDealCard app={app} />}

            {/* Locked record notice — replaces every action affordance */}
            {locked && (
              <section className={cn('rounded-3xl p-5 ring-1 flex items-start gap-3',
                lockReason === 'approved' ? 'bg-gradient-to-br from-emerald-50 to-white ring-emerald-100' : 'bg-gradient-to-br from-gray-50 to-white ring-gray-200')}>
                <Chip icon={Lock} tone={lockReason === 'approved' ? 'bg-white text-emerald-600 ring-1 ring-emerald-100' : 'bg-white text-gray-500 ring-1 ring-gray-200'} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={cn('text-sm font-bold', lockReason === 'approved' ? 'text-emerald-900' : 'text-gray-800')}>
                      {lockReason === 'approved' ? t.recordLock.approvedTitle
                        : lockReason === 'rejected' ? t.recordLock.rejectedTitle
                        : t.recordLock.notShortlistedTitle}
                    </p>
                    <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-white ring-1 ring-gray-200 text-gray-500">
                      {t.recordLock.readOnly}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                    {lockReason === 'approved' ? t.recordLock.approvedDesc
                      : lockReason === 'rejected' ? t.recordLock.rejectedDesc
                      : t.recordLock.notShortlistedDesc}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1.5">{t.recordLock.noActions}</p>
                </div>
              </section>
            )}

            {/* Supporting actions (available throughout the review) */}
            {!locked && (
              <section className={cn(CARD, 'p-5')}>
                <CardHead icon={Sparkles} tone="bg-orange-50 text-orange-600" title={t.reviewPipeline.supportingActions} sub={t.reviewPipeline.supportingActionsDesc} />
                <ul className="mt-4 space-y-2">
                  {actions.map(a => {
                    const isLoading = actionLoading === a.status;
                    const onClick = a.status === 'documents_requested'
                      ? () => setShowDocsModal(true)
                      : a.status === 'meeting_scheduled'
                      ? () => setShowMeetingModal(true)
                      : a.notifyOnly
                      ? () => handleRequestInfo()
                      : () => setConfirmAction(a.status);
                    return (
                      <li key={a.status}>
                        <button onClick={onClick} disabled={!!actionLoading}
                          className={cn('w-full flex items-center gap-3 rounded-2xl ring-1 ring-gray-100 bg-white px-3 py-2.5 text-left hover:ring-violet-200 hover:bg-violet-50/40 transition-all group disabled:opacity-50',
                            isLoading && 'cursor-wait', app.status === a.status && 'ring-violet-200 bg-violet-50/50')}>
                          <Chip icon={a.icon} tone={a.tone} />
                          <span className="min-w-0 mr-auto">
                            <span className="block text-xs font-semibold text-gray-900">{isLoading ? t.applicationDetail.updating : a.label}</span>
                            <span className="block text-[11px] text-gray-500 truncate">{a.desc}</span>
                          </span>
                          <ChevronRight size={15} className="text-gray-300 group-hover:text-gray-700 flex-shrink-0" />
                        </button>
                      </li>
                    );
                  })}
                  <li>
                    <button onClick={() => setShowMessage(!showMessage)} aria-expanded={showMessage}
                      className={cn('w-full flex items-center gap-3 rounded-2xl ring-1 px-3 py-2.5 text-left transition-all group',
                        showMessage ? 'ring-violet-200 bg-violet-50/50' : 'ring-gray-100 bg-white hover:ring-violet-200 hover:bg-violet-50/40')}>
                      <Chip icon={Send} />
                      <span className="min-w-0 mr-auto">
                        <span className="block text-xs font-semibold text-gray-900">{t.applicationDetail.sendMessage}</span>
                        <span className="block text-[11px] text-gray-500 truncate">{t.applicationDetail.actionMessageDesc}</span>
                      </span>
                      <ChevronRight size={15} className={cn('text-gray-300 group-hover:text-gray-700 flex-shrink-0 transition-transform', showMessage && 'rotate-90')} />
                    </button>
                  </li>
                </ul>
                {showMessage && (
                  <div className="mt-3 rounded-2xl bg-gray-50/70 ring-1 ring-gray-100 p-3">
                    <textarea
                      value={messageText}
                      onChange={e => setMessageText(e.target.value)}
                      placeholder={t.applicationDetail.messagePlaceholder}
                      className="w-full text-xs text-gray-700 rounded-xl bg-white ring-1 ring-gray-200 border-0 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none"
                      rows={3}
                    />
                    <div className="flex justify-end mt-2">
                      <button onClick={handleSendMessage} disabled={sendingMessage || !messageText.trim()}
                        className="inline-flex items-center gap-1.5 h-8 px-4 rounded-full bg-gray-900 text-white text-xs font-semibold hover:bg-black transition-colors disabled:opacity-50">
                        <Send size={11} /> {sendingMessage ? t.applicationDetail.sending : t.applicationDetail.sendMessage}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Founder & company */}
            <section className={cn(CARD, 'overflow-hidden')}>
              <div className="px-5 pt-5 pb-4 bg-gradient-to-r from-orange-50/80 to-transparent">
                <div className="flex items-center gap-3">
                  <span className="w-12 h-12 rounded-full bg-gradient-to-br from-violet-200 to-orange-200 text-violet-800 font-bold text-sm flex items-center justify-center ring-2 ring-white shadow flex-shrink-0">{founderInitials}</span>
                  <div className="min-w-0 mr-auto">
                    <p className="text-sm font-bold text-gray-900 truncate">{app.founderName || '—'}</p>
                    <p className="text-[11px] text-gray-500 truncate">{app.founderRole || t.applicationDetail.founderDetails}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {app.founderEmail && <a href={`mailto:${app.founderEmail}`} title={app.founderEmail} aria-label={t.applicationDetail.email} className="w-8 h-8 rounded-full bg-white ring-1 ring-gray-200 flex items-center justify-center text-gray-500 hover:text-violet-700 hover:ring-violet-200"><Mail size={14} /></a>}
                    {app.founderPhone && <a href={`tel:${app.founderPhone}`} title={app.founderPhone} aria-label={t.applicationDetail.phone} className="w-8 h-8 rounded-full bg-white ring-1 ring-gray-200 flex items-center justify-center text-gray-500 hover:text-violet-700 hover:ring-violet-200"><Phone size={14} /></a>}
                    {app.founderLinkedin && <a href={app.founderLinkedin} target="_blank" rel="noopener noreferrer" title={t.applicationDetail.linkedIn} aria-label={t.applicationDetail.linkedIn} className="w-8 h-8 rounded-full bg-white ring-1 ring-gray-200 flex items-center justify-center text-[11px] font-bold text-gray-500 hover:text-violet-700 hover:ring-violet-200">in</a>}
                  </div>
                </div>
              </div>
              <div className="px-5 pb-4 divide-y divide-gray-100">
                <InfoRow icon={Mail} label={t.applicationDetail.email} value={app.founderEmail} href={app.founderEmail ? `mailto:${app.founderEmail}` : undefined} />
                <InfoRow icon={Phone} label={t.applicationDetail.phone} value={app.founderPhone} href={app.founderPhone ? `tel:${app.founderPhone}` : undefined} />
                <InfoRow icon={Users} label={t.applicationDetail.coFounders} value={app.coFounders} />
              </div>
              <div className="px-5 pt-3 pb-4 border-t border-gray-100 bg-gray-50/40">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t.applicationDetail.companyInfo}</p>
                <div className="divide-y divide-gray-100">
                  <InfoRow icon={Globe} label={t.applicationDetail.website} value={app.companyWebsite ? app.companyWebsite.replace(/^https?:\/\//, '') : undefined} href={website || undefined} />
                  <InfoRow icon={Building2} label={t.applicationDetail.industry} value={app.companyIndustry} />
                  <InfoRow icon={Layers} label={t.applicationDetail.stage} value={app.companyStage} />
                  <InfoRow icon={MapPin} label={t.applicationDetail.location} value={app.companyLocation} />
                  <InfoRow icon={Calendar} label={t.applicationDetail.founded} value={app.foundedYear} />
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
