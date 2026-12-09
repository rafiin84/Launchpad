import { useState, useEffect } from 'react';
import {
  Users, Plus, AlertCircle, RefreshCw, Mail, Phone, Building2,
  Briefcase, Trash2, X, Search, UserPlus, MapPin, ChevronDown,
  LayoutGrid, List, CheckCircle, Clock, XCircle,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Avatar } from '../components/ui/Avatar';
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
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700 rounded-full hover:bg-gray-50 transition-colors">
            {t.common.cancel}
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave || saving}
            className="px-5 py-2 bg-black text-white text-sm font-semibold rounded-full hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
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
          <button onClick={onCancel} className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-full hover:bg-gray-200 transition-colors">
            {t.common.no}
          </button>
          <button onClick={onConfirm} className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-full hover:bg-red-700 transition-colors">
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
      <div className="inline-flex items-center gap-2" onClick={e => e.stopPropagation()}>
        <div
          className={cn(
            'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-xl transition-all',
            status === 'active' && 'bg-emerald-50 text-emerald-700 border border-emerald-200',
            status === 'invited' && 'bg-amber-50 text-amber-700 border border-amber-200',
            status === 'disabled' && 'bg-red-50 text-red-600 border border-red-200',
          )}
        >
          {status === 'active' && <CheckCircle size={11} />}
          {status === 'invited' && <Clock size={11} />}
          {status === 'disabled' && <XCircle size={11} />}
          <span>{statusLabel(status)}</span>
          {status !== 'invited' && (
            <button
              onClick={handleToggle}
              className="relative ml-1"
              aria-label={status === 'active' ? t.founders.disableUserLabel : t.founders.activateUserLabel}
            >
              <div className={`w-7 h-4 rounded-full transition-colors ${status === 'active' ? 'bg-emerald-500' : 'bg-gray-300'}`}>
                <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${status === 'active' ? 'left-[14px]' : 'left-0.5'}`} />
              </div>
            </button>
          )}
        </div>
        {status === 'invited' && (
          <button
            onClick={handleReinvite}
            disabled={reinviting}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline transition-colors disabled:opacity-50"
          >
            {reinviting ? t.founders.sending : t.founders.reinvite}
          </button>
        )}
      </div>
    </>
  );
}

// ─── Founder Card ────────────────────────────────────────────────────────────

function FounderCard({ founder, onDelete, portalStatus, onStatusChange }: { founder: CRMFounder; onDelete: (id: string) => void; portalStatus: PortalUserStatus | null; onStatusChange: (email: string, status: PortalUserStatus) => void }) {
  const { t } = useLanguage();
  const [deleting, setDeleting] = useState(false);
  const fullName = [founder.salutation, founder.firstName, founder.lastName].filter(Boolean).join(' ') || 'Unnamed';
  const displayName = [founder.firstName, founder.lastName].filter(Boolean).join(' ') || 'Unnamed';
  const location = [founder.mailingCity, founder.mailingState, founder.mailingCountry].filter(Boolean).join(', ');

  async function handleDelete() {
    if (!confirm(`Remove ${displayName}?`)) return;
    setDeleting(true);
    try {
      await deleteCRMFounder(founder.id);
      onDelete(founder.id);
    } catch {
      setDeleting(false);
    }
  }

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 hover:border-gray-200 hover:shadow-sm transition-all group">
      <div className="flex items-start gap-4">
        <Link to={`/applicants/${founder.id}`}>
          <Avatar name={displayName} size="lg" />
        </Link>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <Link to={`/applicants/${founder.id}`} className="hover:text-indigo-600 transition-colors">
              <h3 className="text-sm font-bold text-gray-900 truncate">{fullName}</h3>
            </Link>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="opacity-0 group-hover:opacity-100 p-1.5 rounded-full hover:bg-red-50 text-gray-300 hover:text-red-500 transition-all"
              title={t.founders.removeFounder}
            >
              <Trash2 size={13} />
            </button>
          </div>

          <Link to={`/applicants/${founder.id}`} className="block">
            {founder.title && (
              <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5">
                <Briefcase size={11} className="text-gray-400" />
                {founder.title}{founder.department ? ` · ${founder.department}` : ''}
              </p>
            )}

            <div className="mt-2.5 space-y-1.5">
              {founder.email && (
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <Mail size={11} className="text-gray-400 flex-shrink-0" />
                  <span className="truncate">{founder.email}</span>
                </div>
              )}
              {(founder.phone || founder.mobile) && (
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <Phone size={11} className="text-gray-400 flex-shrink-0" />
                  {founder.phone || founder.mobile}
                </div>
              )}
              {founder.company && (
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <Building2 size={11} className="text-gray-400 flex-shrink-0" />
                  {founder.company}
                </div>
              )}
              {location && (
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <MapPin size={11} className="text-gray-400 flex-shrink-0" />
                  {location}
                </div>
              )}
            </div>

            {/* Tags row + portal status */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              {founder.leadSource && founder.leadSource !== '-None-' && (
                <span className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full font-medium">
                  {founder.leadSource}
                </span>
              )}
            </div>
          </Link>

          {/* Portal status toggle */}
          {portalStatus && (
            <div className="mt-3 pt-3 border-t border-gray-50">
              <PortalStatusToggle founder={founder} status={portalStatus} onStatusChange={onStatusChange} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Founder List Row ────────────────────────────────────────────────────────

function FounderRow({ founder, onDelete, portalStatus, onStatusChange }: { founder: CRMFounder; onDelete: (id: string) => void; portalStatus: PortalUserStatus | null; onStatusChange: (email: string, status: PortalUserStatus) => void }) {
  const { t } = useLanguage();
  const [deleting, setDeleting] = useState(false);
  const fullName = [founder.salutation, founder.firstName, founder.lastName].filter(Boolean).join(' ') || 'Unnamed';
  const displayName = [founder.firstName, founder.lastName].filter(Boolean).join(' ') || 'Unnamed';
  const location = [founder.mailingCity, founder.mailingState, founder.mailingCountry].filter(Boolean).join(', ');

  async function handleDelete() {
    if (!confirm(`Remove ${displayName}?`)) return;
    setDeleting(true);
    try {
      await deleteCRMFounder(founder.id);
      onDelete(founder.id);
    } catch {
      setDeleting(false);
    }
  }

  return (
    <div className="flex items-center gap-4 px-4 py-3 bg-white border-b border-gray-50 hover:bg-gray-50/50 transition-colors group">
      <Link to={`/applicants/${founder.id}`}>
        <Avatar name={displayName} size="sm" />
      </Link>

      {/* Name + title */}
      <Link to={`/applicants/${founder.id}`} className="w-48 min-w-0 flex-shrink-0 hover:text-indigo-600 transition-colors">
        <p className="text-sm font-semibold text-gray-900 truncate">{fullName}</p>
        {founder.title && (
          <p className="text-xs text-gray-400 truncate">{founder.title}</p>
        )}
      </Link>

      {/* Company */}
      <div className="w-36 min-w-0 flex-shrink-0 hidden sm:block">
        {founder.company ? (
          <div className="flex items-center gap-1.5 text-xs text-gray-600">
            <Building2 size={11} className="text-gray-400 flex-shrink-0" />
            <span className="truncate">{founder.company}</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Email */}
      <div className="flex-1 min-w-0 hidden md:block">
        {founder.email ? (
          <div className="flex items-center gap-1.5 text-xs text-gray-600">
            <Mail size={11} className="text-gray-400 flex-shrink-0" />
            <span className="truncate">{founder.email}</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Phone */}
      <div className="w-36 min-w-0 flex-shrink-0 hidden lg:block">
        {(founder.phone || founder.mobile) ? (
          <div className="flex items-center gap-1.5 text-xs text-gray-600">
            <Phone size={11} className="text-gray-400 flex-shrink-0" />
            <span className="truncate">{founder.phone || founder.mobile}</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Location */}
      <div className="w-40 min-w-0 flex-shrink-0 hidden xl:block">
        {location ? (
          <div className="flex items-center gap-1.5 text-xs text-gray-600">
            <MapPin size={11} className="text-gray-400 flex-shrink-0" />
            <span className="truncate">{location}</span>
          </div>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Lead source tag */}
      <div className="w-28 flex-shrink-0 hidden xl:block">
        {founder.leadSource && founder.leadSource !== '-None-' ? (
          <span className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full font-medium">
            {founder.leadSource}
          </span>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Portal status */}
      <div className="w-36 flex-shrink-0 hidden sm:block">
        {portalStatus ? (
          <PortalStatusToggle founder={founder} status={portalStatus} onStatusChange={onStatusChange} />
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Delete */}
      <button
        onClick={handleDelete}
        disabled={deleting}
        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-full hover:bg-red-50 text-gray-300 hover:text-red-500 transition-all flex-shrink-0"
        title={t.founders.removeFounder}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Founders() {
  const { t } = useLanguage();
  const { setPageTitle } = usePageTitle();
  const [searchParams, setSearchParams] = useSearchParams();
  const [founders, setFounders]   = useState<CRMFounder[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [showModal, setShowModal] = useState(false);
  const [search, setSearch]       = useState('');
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

  const filtered = search.trim()
    ? founders.filter(f => {
        const q = search.toLowerCase();
        return (
          f.firstName.toLowerCase().includes(q) ||
          f.lastName.toLowerCase().includes(q) ||
          f.email.toLowerCase().includes(q) ||
          f.company.toLowerCase().includes(q) ||
          f.title.toLowerCase().includes(q) ||
          f.mailingCity.toLowerCase().includes(q)
        );
      })
    : founders;

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8">

      {/* Search + Controls */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t.founders.searchPlaceholder}
            className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
          />
        </div>
        <div className="hidden md:flex items-center gap-2 ml-auto">
          <div className="flex rounded-xl overflow-hidden border border-gray-200">
            <button
              onClick={() => setView('grid')}
              className={`p-2 transition-colors ${view === 'grid' ? 'bg-gray-900 text-white' : 'text-gray-400 hover:text-gray-600'}`}
              title={t.founders.gridView}
            >
              <LayoutGrid size={15} />
            </button>
            <button
              onClick={() => setView('list')}
              className={`p-2 transition-colors ${view === 'list' ? 'bg-gray-900 text-white' : 'text-gray-400 hover:text-gray-600'}`}
              title={t.founders.listView}
            >
              <List size={15} />
            </button>
          </div>
          <button
            onClick={() => setShowModal(true)}
            disabled={!isConnected}
            className="inline-flex items-center gap-2 text-sm font-semibold bg-black text-white px-4 py-2.5 rounded-full hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <Plus size={15} /> {t.founders.inviteApplicant}
          </button>
        </div>
      </div>

      {/* Not connected */}
      {!isConnected && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl px-5 py-4 mb-6">
          <AlertCircle size={16} className="text-amber-500 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-800">{t.founders.connectCRM}</p>
            <p className="text-xs text-amber-600 mt-0.5">{t.founders.connectCRMDesc}</p>
          </div>
          <Link to="/login" className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-full">{t.founders.connect}</Link>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="bg-white border border-gray-100 rounded-2xl p-5 animate-pulse">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 bg-gray-100 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-100 rounded w-32" />
                  <div className="h-3 bg-gray-100 rounded w-20" />
                  <div className="h-3 bg-gray-100 rounded w-40" />
                </div>
              </div>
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
        <div className="text-center py-16 border-2 border-dashed border-gray-100 rounded-2xl bg-white">
          <Users size={28} className="text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-500 mb-1">{t.founders.noApplicantsYet}</p>
          <p className="text-xs text-gray-400 mb-4">{t.founders.noApplicantsDesc}</p>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 text-sm font-semibold bg-black text-white px-4 py-2 rounded-full hover:bg-gray-800 transition-colors"
          >
            <Plus size={14} /> {t.founders.inviteFirstApplicant}
          </button>
        </div>
      )}

      {/* No search results */}
      {!loading && !error && founders.length > 0 && filtered.length === 0 && (
        <div className="text-center py-12">
          <Search size={24} className="text-gray-200 mx-auto mb-2" />
          <p className="text-sm text-gray-500">{t.founders.noMatch} "{search}"</p>
        </div>
      )}

      {/* Founder cards / list */}
      {!loading && !error && filtered.length > 0 && (
        view === 'list' ? (
          <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
            {/* Table header */}
            <div className="flex items-center gap-4 px-4 py-2.5 bg-gray-50 border-b border-gray-100 text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
              <div className="w-8" /> {/* avatar spacer */}
              <div className="w-48 flex-shrink-0">{t.founders.headerName}</div>
              <div className="w-36 flex-shrink-0 hidden sm:block">{t.founders.headerCompany}</div>
              <div className="flex-1 hidden md:block">{t.founders.headerEmail}</div>
              <div className="w-36 flex-shrink-0 hidden lg:block">{t.founders.headerPhone}</div>
              <div className="w-40 flex-shrink-0 hidden xl:block">{t.founders.headerLocation}</div>
              <div className="w-28 flex-shrink-0 hidden xl:block">{t.founders.headerSource}</div>
              <div className="w-36 flex-shrink-0 hidden sm:block">{t.founders.headerStatus}</div>
              <div className="w-8" /> {/* delete spacer */}
            </div>
            {filtered.map(f => (
              <FounderRow
                key={f.id}
                founder={f}
                onDelete={(id) => setFounders(prev => prev.filter(p => p.id !== id))}
                portalStatus={f.email ? portalStatuses[f.email.toLowerCase()] ?? null : null}
                onStatusChange={handleStatusChange}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(f => (
              <FounderCard
                key={f.id}
                founder={f}
                onDelete={(id) => setFounders(prev => prev.filter(p => p.id !== id))}
                portalStatus={f.email ? portalStatuses[f.email.toLowerCase()] ?? null : null}
                onStatusChange={handleStatusChange}
              />
            ))}
          </div>
        )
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
