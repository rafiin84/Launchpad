import { useState, useEffect } from 'react';
import {
  Users, Plus, AlertCircle, RefreshCw, Mail, Phone, Building2,
  Trash2, X, Search, UserPlus, MapPin, ChevronDown, LayoutGrid, List,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  fetchCRMFounders, createCRMFounder, deleteCRMFounder, findContactByEmail,
  fetchAllPortalUserStatuses, sendInviteEmail,
  LEAD_SOURCE_OPTIONS, SALUTATION_OPTIONS,
  type CRMFounder, type CRMFounderFields, type PortalUserAPIStatus,
} from '../services/crmFounders';
import { loadToken } from '../services/oauth';
import { cn } from '../lib/cn';
import { registerPortalUser, setPortalUserStatus, type PortalUserStatus } from '../services/portalUsers';
import { addNotification } from '../services/notifications';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { CTA_DANGER_SOLID, CTA_GHOST, CTA_PRIMARY, CTA_SOFT } from '../components/ui/cta';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { avatarTone } from '../lib/dealBoard';
import { initials } from '../components/dealflow/dealHelpers';
import { TABLE_HEAD, tileTone } from '../components/ui/tones';

// ─── Form Field Component ────────────────────────────────────────────────────

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-gray-500 mb-1 block">
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

const inputCls = "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent";
const selectCls = "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent appearance-none bg-white";

// ─── Invite Portal User Modal ─────────────────────────────────────────────────

function AddFounderModal({ onClose, onAdded }: { onClose: () => void; onAdded: (f: CRMFounder) => void }) {
  const { t } = useLanguage();
  const [form, setForm] = useState<CRMFounderFields>({
    salutation: '', firstName: '', lastName: '', email: '',
    secondaryEmail: '', phone: '', mobile: '', title: '',
    department: '', company: '', leadSource: '',
    mailingCity: '', mailingState: '', mailingCountry: '',
    mailingStreet: '', mailingZip: '', description: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');
  const [inviteStatus, setInviteStatus] = useState('');

  const set = (key: keyof CRMFounderFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  const canSave = form.lastName.trim();

  async function handleSave() {
    if (!canSave || saving) return;
    setSaving(true); setError(''); setInviteStatus('');
    try {
      const displayName = [form.firstName, form.lastName].filter(Boolean).join(' ') || 'User';

      // Step 1: Create contact (or find existing if duplicate)
      let id: string | null = null;
      setInviteStatus(t.founders.creatingContact);
      try {
        id = await createCRMFounder(form);
      } catch (createErr) {
        const msg = createErr instanceof Error ? createErr.message : String(createErr);
        console.warn('[Invite] Create failed, checking for existing contact:', msg);
        if (form.email) {
          setInviteStatus(t.founders.contactMayExist);
          id = await findContactByEmail(form.email);
        }
        if (!id) {
          setError(`Failed to create contact: ${msg}`);
          setSaving(false);
          return;
        }
      }

      // Step 2: Send invitation email
      let inviteFailed = false;
      if (form.email) {
        setInviteStatus(t.founders.sendingInvitation);
        try {
          const result = await sendInviteEmail(id, form.email, displayName);
          setInviteStatus(result.message);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn('[Invite] Email send failed:', msg);
          setError(`Contact created but invitation failed: ${msg}`);
          setInviteStatus('');
          inviteFailed = true;
        }
      }

      onAdded({
        id,
        salutation:     form.salutation || '',
        firstName:      form.firstName,
        lastName:       form.lastName,
        email:          form.email,
        secondaryEmail: form.secondaryEmail || '',
        phone:          form.phone || '',
        mobile:         form.mobile || '',
        title:          form.title || '',
        department:     form.department || '',
        company:        form.company || '',
        leadSource:     form.leadSource || '',
        mailingCity:    form.mailingCity || '',
        mailingState:   form.mailingState || '',
        mailingCountry: form.mailingCountry || '',
        description:    form.description || '',
        bio:            '',
        location:       '',
        linkedIn:       '',
        twitter:        '',
        skills:         [],
        createdTime:    new Date().toISOString(),
      });

      if (!inviteFailed) {
        await new Promise(r => setTimeout(r, 1000));
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.founders.failedToAddFounder);
      setInviteStatus('');
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 flex items-center justify-center">
              <UserPlus size={16} className="text-indigo-600" />
            </div>
            <h2 className="text-base font-bold text-gray-900">{t.founders.inviteApplicant}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 transition-colors">
            <X size={16} className="text-gray-400" />
          </button>
        </div>

        {/* Form */}
        <div className="space-y-4">

          {/* Section: Basic Info */}
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{t.founders.basicInformation}</p>

          <div className="grid grid-cols-3 gap-3">
            <Field label={t.founders.salutation}>
              <div className="relative">
                <select value={form.salutation} onChange={set('salutation')} className={selectCls}>
                  <option value="">—</option>
                  {SALUTATION_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </Field>
            <Field label={t.founders.firstName}>
              <input type="text" value={form.firstName} onChange={set('firstName')} placeholder="John" className={inputCls} autoFocus />
            </Field>
            <Field label={t.founders.lastName} required>
              <input type="text" value={form.lastName} onChange={set('lastName')} placeholder="Doe" className={inputCls} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t.profile.email}>
              <input type="email" value={form.email} onChange={set('email')} placeholder="john@company.com" className={inputCls} />
            </Field>
            <Field label={t.founders.secondaryEmail}>
              <input type="email" value={form.secondaryEmail} onChange={set('secondaryEmail')} placeholder="john.personal@email.com" className={inputCls} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t.profile.phone}>
              <input type="tel" value={form.phone} onChange={set('phone')} placeholder="+91 98400 00000" className={inputCls} />
            </Field>
            <Field label={t.founders.mobile}>
              <input type="tel" value={form.mobile} onChange={set('mobile')} placeholder="+91 98400 00000" className={inputCls} />
            </Field>
          </div>

          {/* Section: Company Info */}
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">{t.founders.companyDetails}</p>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t.founders.company}>
              <input type="text" value={form.company} onChange={set('company')} placeholder="Startup Inc." className={inputCls} />
            </Field>
            <Field label={t.founders.titleDesignation}>
              <input type="text" value={form.title} onChange={set('title')} placeholder="CEO & Co-founder" className={inputCls} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t.founders.department}>
              <input type="text" value={form.department} onChange={set('department')} placeholder="Engineering" className={inputCls} />
            </Field>
            <Field label={t.founders.leadSource}>
              <div className="relative">
                <select value={form.leadSource} onChange={set('leadSource')} className={selectCls}>
                  <option value="">{t.common.select}</option>
                  {LEAD_SOURCE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              </div>
            </Field>
          </div>

          {/* Section: Address */}
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">{t.founders.mailingAddress}</p>

          <Field label={t.founders.street}>
            <input type="text" value={form.mailingStreet} onChange={set('mailingStreet')} placeholder="123 Main Street" className={inputCls} />
          </Field>

          <div className="grid grid-cols-3 gap-3">
            <Field label={t.founders.city}>
              <input type="text" value={form.mailingCity} onChange={set('mailingCity')} placeholder="Chennai" className={inputCls} />
            </Field>
            <Field label={t.founders.state}>
              <input type="text" value={form.mailingState} onChange={set('mailingState')} placeholder="Tamil Nadu" className={inputCls} />
            </Field>
            <Field label={t.founders.zipCode}>
              <input type="text" value={form.mailingZip} onChange={set('mailingZip')} placeholder="600001" className={inputCls} />
            </Field>
          </div>

          <Field label={t.founders.country}>
            <input type="text" value={form.mailingCountry} onChange={set('mailingCountry')} placeholder="India" className={inputCls} />
          </Field>

          {/* Section: Description */}
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">{t.founders.additional}</p>

          <Field label={t.founders.descriptionLabel}>
            <textarea value={form.description} onChange={set('description')} placeholder="Notes about this founder…" rows={3}
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent resize-none"
            />
          </Field>
        </div>

        {/* Status */}
        {inviteStatus && !error && (
          <div className="flex items-center gap-2 mt-3 text-sm text-indigo-600 bg-indigo-50 rounded-xl px-3 py-2">
            <RefreshCw size={14} className={saving ? 'animate-spin' : ''} /> {inviteStatus}
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 mt-3 text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 mt-5 pt-4 border-t border-gray-100 sticky bottom-0 bg-white">
          <button onClick={onClose} className={CTA_GHOST}>
            {t.common.cancel}
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave || saving}
            className={CTA_PRIMARY}
          >
            <UserPlus size={14} /> {saving ? t.founders.adding : t.founders.inviteApplicant}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Disable Confirmation Modal ─────────────────────────────────────────────

function DisableModal({ name, onConfirm, onCancel }: { name: string; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center flex-shrink-0">
            <AlertCircle size={20} className="text-red-500" />
          </div>
          <h3 className="text-base font-bold text-gray-900">{t.founders.disableUser}</h3>
        </div>
        <p className="text-sm text-gray-600 mb-6 leading-relaxed">
          {t.founders.disableConfirm}
        </p>
        <div className="flex items-center gap-3 justify-end">
          <button onClick={onCancel} className={CTA_SOFT}>
            {t.common.no}
          </button>
          <button onClick={onConfirm} className={CTA_DANGER_SOLID}>
            {t.common.yes}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Portal Status Badge + Toggle ───────────────────────────────────────────

function PortalStatusToggle({
  founder, status, onStatusChange,
}: {
  founder: CRMFounder;
  status: PortalUserStatus | null;
  onStatusChange: (email: string, newStatus: PortalUserStatus) => void;
}) {
  const { t } = useLanguage();
  const [showDisable, setShowDisable] = useState(false);
  const [reinviting, setReinviting] = useState(false);

  /** Status display label matching Zoho CRM terminology */
  const statusLabel = (s: PortalUserStatus): string => {
    if (s === 'active') return t.founders.statusActive;
    if (s === 'disabled') return t.founders.statusDisabled;
    return t.founders.statusPendingInvitation;
  };

  if (!status || !founder.email) return null;

  const displayName = [founder.firstName, founder.lastName].filter(Boolean).join(' ') || 'User';

  const handleToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (status === 'active') {
      setShowDisable(true);
    } else if (status === 'disabled') {
      setPortalUserStatus(founder.email, 'active');
      onStatusChange(founder.email, 'active');
      addNotification({
        type: 'user_activated',
        title: 'User Activated',
        message: `${displayName}'s portal access has been activated.`,
        actor: 'Admin',
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: founder.email,
        link: `/applicants/${founder.id}`,
      });
      window.dispatchEvent(new Event('notifications-updated'));
    }
  };

  const handleReinvite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (reinviting || !founder.email) return;
    setReinviting(true);
    try {
      await sendInviteEmail(founder.id, founder.email, displayName);
      addNotification({
        type: 'invitation_sent',
        title: 'Invitation Sent',
        message: `Invitation email sent to ${displayName} (${founder.email}).`,
        actor: 'Admin',
        actorRole: 'investor',
        targetRole: 'founder',
        targetEmail: founder.email,
        link: `/applicants/${founder.id}`,
      });
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      alert(`Failed to send invitation: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setReinviting(false);
    }
  };

  const handleDisable = () => {
    setPortalUserStatus(founder.email, 'disabled');
    onStatusChange(founder.email, 'disabled');
    setShowDisable(false);
    addNotification({
      type: 'user_deactivated',
      title: 'User Disabled',
      message: `${displayName}'s portal access has been disabled.`,
      actor: 'Admin',
      actorRole: 'investor',
      targetRole: 'founder',
      targetEmail: founder.email,
      link: `/applicants/${founder.id}`,
    });
    window.dispatchEvent(new Event('notifications-updated'));
  };
  return (
    <>
      {showDisable && (
        <DisableModal
          name={displayName}
          onConfirm={handleDisable}
          onCancel={() => setShowDisable(false)}
        />
      )}
      <div className="inline-flex items-center gap-2.5 whitespace-nowrap" onClick={e => e.stopPropagation()}>
        <span className="inline-flex items-center gap-1.5 text-sm text-gray-700">
          <span className={cn('w-1.5 h-1.5 rounded-full', STATUS_DOT[status])} />{statusLabel(status)}
        </span>
        {status === 'invited' ? (
          <button type="button" onClick={handleReinvite} disabled={reinviting}
            className="text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-50">
            {reinviting ? t.founders.sending : t.founders.reinvite}
          </button>
        ) : (
          <button type="button" role="switch" aria-checked={status === 'active'} onClick={handleToggle}
            aria-label={status === 'active' ? t.founders.disableUserLabel : t.founders.activateUserLabel}
            title={status === 'active' ? t.founders.disableUserLabel : t.founders.activateUserLabel}
            className={cn('relative w-8 h-[18px] rounded-full transition-colors flex-shrink-0', status === 'active' ? 'bg-emerald-500' : 'bg-gray-300')}>
            <span className={cn('absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-[left]', status === 'active' ? 'left-[16px]' : 'left-0.5')} />
          </button>
        )}
      </div>
    </>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const STATUS_DOT: Record<PortalUserStatus, string> = {
  active: 'bg-emerald-500', invited: 'bg-amber-500', disabled: 'bg-rose-500',
};

const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

const nameOf = (f: CRMFounder) => [f.firstName, f.lastName].filter(Boolean).join(' ') || 'Unnamed';
const fullNameOf = (f: CRMFounder) => [f.salutation, f.firstName, f.lastName].filter(Boolean).join(' ') || 'Unnamed';
const locationOf = (f: CRMFounder) => [f.mailingCity, f.mailingState, f.mailingCountry].filter(Boolean).join(', ');
const sourceOf = (f: CRMFounder) => (f.leadSource && f.leadSource !== '-None-' ? f.leadSource : '');

function PersonAvatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('rounded-full font-bold flex items-center justify-center flex-shrink-0', avatarTone(name),
      size === 'lg' ? 'w-10 h-10 text-xs' : 'w-8 h-8 text-[10px]')}>
      {initials(name)}
    </span>
  );
}

type RowProps = {
  founder: CRMFounder;
  onDelete: (f: CRMFounder) => void;
  portalStatus: PortalUserStatus | null;
  onStatusChange: (email: string, status: PortalUserStatus) => void;
};

// ─── Founder Card (grid view) ────────────────────────────────────────────────

function FounderCard({ founder, onDelete, portalStatus, onStatusChange }: RowProps) {
  const { t } = useLanguage();
  const location = locationOf(founder);
  const source = sourceOf(founder);
  const lines: Array<[typeof Mail, string]> = [
    [Mail, founder.email],
    [Phone, founder.phone || founder.mobile],
    [Building2, founder.company],
    [MapPin, location],
  ];

  return (
    <div className="group bg-white rounded-2xl p-5 ring-1 ring-gray-100 transition-all shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_16px_-8px_rgba(16,24,40,0.10)] hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-12px_rgba(16,24,40,0.18)] hover:-translate-y-px">
      <div className="flex items-start gap-3">
        <Link to={`/applicants/${founder.id}`} className="flex items-center gap-3 flex-1 min-w-0">
          <PersonAvatar name={nameOf(founder)} size="lg" />
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-semibold text-gray-900 truncate">{fullNameOf(founder)}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {founder.title && <span className="text-[11px] text-gray-500 truncate">{founder.title}{founder.department ? ` · ${founder.department}` : ''}</span>}
              {source && <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 rounded-md px-2 py-0.5">{source}</span>}
            </div>
          </div>
        </Link>
        <button type="button" onClick={() => onDelete(founder)} title={t.founders.removeFounder} aria-label={t.founders.removeFounder}
          className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 flex-shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
          <Trash2 size={13} />
        </button>
      </div>
      <Link to={`/applicants/${founder.id}`} className="mt-4 block space-y-1.5">
        {lines.filter(([, v]) => v).map(([Icon, v]) => (
          <p key={v} className="flex items-center gap-2 text-xs text-gray-600 min-w-0">
            <Icon size={12} className="text-gray-400 flex-shrink-0" /><span className="truncate">{v}</span>
          </p>
        ))}
      </Link>
      {portalStatus && (
        <div className="mt-4 pt-3 border-t border-gray-100">
          <PortalStatusToggle founder={founder} status={portalStatus} onStatusChange={onStatusChange} />
        </div>
      )}
    </div>
  );
}

// ─── Founder Table (list view) ───────────────────────────────────────────────

function FounderTable({ founders, onDelete, statusOf, onStatusChange }: {
  founders: CRMFounder[];
  onDelete: (f: CRMFounder) => void;
  statusOf: (f: CRMFounder) => PortalUserStatus | null;
  onStatusChange: (email: string, status: PortalUserStatus) => void;
}) {
  const { t } = useLanguage();
  const th = 'text-left text-[11px] uppercase tracking-wide font-semibold text-gray-500 px-3 py-3 whitespace-nowrap';
  const dash = <span className="text-gray-400">—</span>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-sm">
        <thead>
          <tr className={TABLE_HEAD}>
            <th className={cn(th, 'pl-5 sm:pl-7')}>{t.founders.headerName}</th>
            <th className={th}>{t.founders.headerCompany}</th>
            <th className={th}>{t.founders.headerEmail}</th>
            <th className={th}>{t.founders.headerPhone}</th>
            <th className={th}>{t.founders.headerLocation}</th>
            <th className={th}>{t.founders.headerSource}</th>
            <th className={th}>{t.founders.headerStatus}</th>
            <th className="px-3 py-3 pr-5 sm:pr-7 w-14" />
          </tr>
        </thead>
        <tbody>
          {founders.map(f => {
            const status = statusOf(f);
            const source = sourceOf(f);
            return (
              <tr key={f.id} className="group border-t border-gray-100 hover:bg-gray-50/70 transition-colors">
                <td className="pl-5 sm:pl-7 px-3 py-3.5">
                  <Link to={`/applicants/${f.id}`} className="flex items-center gap-2.5 min-w-0">
                    <PersonAvatar name={nameOf(f)} />
                    <span className="min-w-0">
                      <span className="block font-semibold text-gray-900 truncate group-hover:text-indigo-600">{fullNameOf(f)}</span>
                      {f.title && <span className="block text-xs text-gray-500 truncate">{f.title}</span>}
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-3.5 text-gray-700">{f.company || dash}</td>
                <td className="px-3 py-3.5 text-gray-600">{f.email || dash}</td>
                <td className="px-3 py-3.5 text-gray-600 whitespace-nowrap">{f.phone || f.mobile || dash}</td>
                <td className="px-3 py-3.5 text-gray-600">{locationOf(f) || dash}</td>
                <td className="px-3 py-3.5">
                  {source ? <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 rounded-md px-2 py-0.5 whitespace-nowrap">{source}</span> : dash}
                </td>
                <td className="px-3 py-3.5">
                  {status ? <PortalStatusToggle founder={f} status={status} onStatusChange={onStatusChange} /> : dash}
                </td>
                <td className="px-3 py-3.5 pr-5 sm:pr-7">
                  <div className="flex justify-end opacity-60 group-hover:opacity-100 transition-opacity">
                    <button type="button" onClick={() => onDelete(f)} title={t.founders.removeFounder} aria-label={t.founders.removeFounder}
                      className="flex items-center justify-center w-7 h-7 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50">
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
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Founders() {
  const { t } = useLanguage();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [founders, setFounders]   = useState<CRMFounder[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [showModal, setShowModal] = useState(false);
  const [search, setSearch]       = useState('');
  const [statusF, setStatusF]     = useState('');
  const [companyF, setCompanyF]   = useState('');
  const [sourceF, setSourceF]     = useState('');
  const [pendingDelete, setPendingDelete] = useState<CRMFounder | null>(null);
  const [deleting, setDeleting]   = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [portalStatuses, setPortalStatuses] = useState<Record<string, PortalUserStatus>>({});
  const view = (searchParams.get('view') as 'grid' | 'list') || 'list';
  const setView = (v: 'grid' | 'list') =>
    setSearchParams(prev => { const p = new URLSearchParams(prev); p.set('view', v); return p; });
  const isConnected = !!loadToken();

  useEffect(() => { setPageTitle(t.founders.title, t.founders.description); return () => setPageTitle(null); }, [t]);

  // Listen for mobile header "+" button
  useEffect(() => {
    const handler = () => setShowModal(true);
    window.addEventListener('open-add-founder', handler);
    return () => window.removeEventListener('open-add-founder', handler);
  }, []);

  const handleStatusChange = (email: string, newStatus: PortalUserStatus) => {
    setPortalStatuses(prev => ({ ...prev, [email.toLowerCase()]: newStatus }));
  };
  const statusOf = (f: CRMFounder): PortalUserStatus | null =>
    f.email ? portalStatuses[f.email.toLowerCase()] ?? null : null;

  function load() {
    if (!isConnected) { setLoading(false); return; }
    setLoading(true); setError('');

    Promise.all([
      fetchCRMFounders(),
      fetchAllPortalUserStatuses(),
    ])
      .then(([list, apiMap]) => {
        // Only show contacts that exist as portal users
        const portalEmails = new Set(apiMap.keys());
        const portalFounders = list.filter(f => f.email && portalEmails.has(f.email.toLowerCase()));
        setFounders(portalFounders);

        // Build status map from API (authoritative)
        const statuses: Record<string, PortalUserStatus> = {};
        for (const f of portalFounders) {
          if (!f.email) continue;
          const apiStatus = apiMap.get(f.email.toLowerCase());
          if (apiStatus) {
            statuses[f.email.toLowerCase()] = apiStatus;
            const displayName = [f.firstName, f.lastName].filter(Boolean).join(' ') || 'User';
            registerPortalUser({
              email: f.email,
              role: 'founder',
              name: displayName,
              contactId: f.id,
              invitedAt: new Date().toISOString(),
              active: apiStatus === 'active',
              status: apiStatus,
            });
          }
        }
        setPortalStatuses(statuses);
      })
      .catch(err => setError(err instanceof Error ? err.message : t.common.error))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  async function confirmRemove() {
    if (!pendingDelete) return;
    setDeleting(true); setRemoveError('');
    try {
      await deleteCRMFounder(pendingDelete.id);
      const id = pendingDelete.id;
      setFounders(prev => prev.filter(p => p.id !== id));
    } catch (err) {
      setRemoveError(`${t.founders.removeFailed}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  }

  const q = search.toLowerCase().trim();
  const filtered = founders.filter(f =>
    (!statusF || statusOf(f) === statusF) &&
    (!companyF || f.company === companyF) &&
    (!sourceF || sourceOf(f) === sourceF) &&
    (!q || [f.firstName, f.lastName, f.email, f.company, f.title, f.mailingCity].some(v => v?.toLowerCase().includes(q))));

  const distinct = (vals: string[]) => [...new Set(vals.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const statusOptions: Array<{ value: PortalUserStatus; label: string }> = [
    { value: 'active', label: t.founders.statusActive },
    { value: 'invited', label: t.founders.statusPendingInvitation },
    { value: 'disabled', label: t.founders.statusDisabled },
  ];
  const count = (s: PortalUserStatus) => filtered.filter(f => statusOf(f) === s).length;
  const tiles = [
    { label: t.founders.kpiUsers, value: filtered.length },
    { label: t.founders.statusActive, value: count('active') },
    { label: t.founders.statusPendingInvitation, value: count('invited') },
    { label: t.founders.statusDisabled, value: count('disabled') },
  ];
  const filtersActive = !!(search || statusF || companyF || sourceF);

  const select = (label: string, value: string, set: (v: string) => void, opts: Array<{ value: string; label: string }>) => (
    <label className="relative flex-1 min-w-[9.5rem]">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={e => set(e.target.value)}
        className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
          value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
        <option value="">{label}</option>
        {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
    </label>
  );
  const asOpts = (vals: string[]) => vals.map(v => ({ value: v, label: v }));

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {pendingDelete && (
        <DeleteConfirmModal
          title={t.founders.removeTitle}
          message={t.founders.removeMessage.replace('{name}', nameOf(pendingDelete))}
          onConfirm={confirmRemove}
          onCancel={() => setPendingDelete(null)}
          deleting={deleting}
        />
      )}

      {/* ── Heading row ───────────────────────────────────────────────────── */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.founders.title}</h1>
          <p className="text-xs text-gray-500 mt-0.5">{t.founders.description}</p>
        </div>
        <div className="hidden sm:inline-flex items-center rounded-full ring-1 ring-gray-300 p-0.5" role="group">
          {([['grid', t.founders.gridView, LayoutGrid], ['list', t.founders.listView, List]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id} title={label}
              className={cn('w-9 h-7 rounded-full flex items-center justify-center transition-colors', view === id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900')}>
              <Icon size={14} />
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setShowModal(true)} disabled={!isConnected} className={CTA_PRIMARY}>
          <Plus size={15} /> {t.founders.inviteApplicant}
        </button>
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      {/* ── Filters + headline figures ────────────────────────────────────── */}
      <section className={cn(CARD, 'px-5 py-4 sm:px-6 mb-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-[1.3] min-w-[12rem]">
            <span className="sr-only">{t.founders.searchPlaceholder}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t.founders.searchPlaceholder}
              className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          {select(t.founders.headerStatus, statusF, setStatusF, statusOptions)}
          {select(t.founders.headerCompany, companyF, setCompanyF, asOpts(distinct(founders.map(f => f.company))))}
          {select(t.founders.headerSource, sourceF, setSourceF, asOpts(distinct(founders.map(sourceOf))))}
          {isConnected && (
            <button type="button" onClick={load} disabled={loading} title={t.founders.refresh} aria-label={t.founders.refresh}
              className="w-9 h-9 rounded-full ring-1 ring-gray-300 hover:ring-gray-400 flex items-center justify-center text-gray-700 disabled:opacity-50">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          )}
        </div>
        {filtersActive && (
          <button type="button" onClick={() => { setSearch(''); setStatusF(''); setCompanyF(''); setSourceF(''); }}
            className="mt-3 text-xs font-medium text-indigo-600 hover:underline">{t.founders.clearFilters}</button>
        )}
        {isConnected && founders.length > 0 && (
          <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-2">
            {tiles.map((tile, i) => (
              <div key={tile.label} className={cn('flex-[1_1_10rem] rounded-xl px-3.5 py-2 flex items-baseline gap-2 min-w-0', tileTone(i))}>
                <p className="text-lg font-bold tabular-nums tracking-tight text-gray-900">{tile.value}</p>
                <p className="text-xs text-gray-500 truncate">{tile.label}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Not connected */}
      {!isConnected && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl px-5 py-4 mb-4">
          <AlertCircle size={16} className="text-amber-500 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-amber-800">{t.founders.connectCRM}</p>
            <p className="text-xs text-amber-600 mt-0.5">{t.founders.connectCRMDesc}</p>
          </div>
          <Link to="/login" className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-full flex-shrink-0">{t.founders.connect}</Link>
        </div>
      )}

      {/* Remove failed */}
      {removeError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-2xl px-5 py-3 mb-4">
          <AlertCircle size={15} className="text-red-500 mt-0.5 flex-shrink-0" />
          <p className="flex-1 text-sm text-red-700">{removeError}</p>
          <button type="button" onClick={() => setRemoveError('')} aria-label={t.common.close} className="p-1 rounded-full text-red-400 hover:bg-red-100"><X size={13} /></button>
        </div>
      )}

      {/* Loading */}
      {loading && founders.length === 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white ring-1 ring-gray-100 rounded-2xl p-5 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-100 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-gray-100 rounded w-3/4" />
                  <div className="h-2.5 bg-gray-100 rounded w-1/2" />
                </div>
              </div>
              <div className="h-2.5 bg-gray-100 rounded w-full mt-4" />
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-100 rounded-2xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm text-red-600 mb-3">{error}</p>
          <button onClick={load} className="inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full">
            <RefreshCw size={12} /> {t.activities.retry}
          </button>
        </div>
      )}

      {/* Empty */}
      {!loading && !error && founders.length === 0 && isConnected && (
        <div className="bg-white border border-dashed border-gray-200 rounded-2xl p-10 text-center">
          <Users size={28} className="text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-500 mb-1">{t.founders.noApplicantsYet}</p>
          <p className="text-xs text-gray-400 mb-4">{t.founders.noApplicantsDesc}</p>
          <button onClick={() => setShowModal(true)} className={CTA_PRIMARY}>
            <Plus size={14} /> {t.founders.inviteFirstApplicant}
          </button>
        </div>
      )}

      {/* Portal users */}
      {!error && founders.length > 0 && (
        <section className={cn(CARD, 'overflow-hidden')}>
          <header className="px-5 sm:px-7 py-4 border-b border-gray-100 flex items-center gap-3">
            <h2 className="text-sm font-bold text-gray-900">{t.founders.title}</h2>
            <span className="min-w-6 h-6 px-1.5 rounded-full ring-1 ring-gray-900 text-[10px] font-semibold text-gray-900 flex items-center justify-center tabular-nums">{filtered.length}</span>
          </header>
          {filtered.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-12">{t.founders.noMatchFilters}</p>
          ) : view === 'grid' ? (
            <div className="p-5 sm:p-7 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-gray-50/50">
              {filtered.map(f => (
                <FounderCard key={f.id} founder={f} onDelete={setPendingDelete} portalStatus={statusOf(f)} onStatusChange={handleStatusChange} />
              ))}
            </div>
          ) : (
            <FounderTable founders={filtered} onDelete={setPendingDelete} statusOf={statusOf} onStatusChange={handleStatusChange} />
          )}
        </section>
      )}

      {/* Add Modal */}
      {showModal && (
        <AddFounderModal
          onClose={() => setShowModal(false)}
          onAdded={(f) => setFounders(prev => [f, ...prev])}
        />
      )}
    </div>
  );
}
