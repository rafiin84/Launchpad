import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Upload, Loader2, AlertCircle, CheckCircle2, Mail, UserPlus, Info } from 'lucide-react';
import { Input, Textarea, Select } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { savePortfolioCompany } from '../services/store';
import { createCRMPortfolioRecord } from '../services/crmPortfolio';
import { usePortfolioOptions } from '../lib/usePortfolioOptions';
import { loadToken } from '../services/oauth';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { ensureFounderContact, findContactByEmail, sendInviteEmail } from '../services/crmFounders';
import { seedFounderCompany, uploadCompanyLogoForRecord, type CompanyData } from '../services/companyProfile';
import { CTA_PRIMARY, CTA_SECONDARY } from '../components/ui/cta';

// ---------------------------------------------------------------------------
// LogoUpload
// ---------------------------------------------------------------------------
interface LogoUploadProps {
  label: string;
  value: string;
  onChange: (dataUrl: string, file: File) => void;
}

function LogoUpload({ label, value, onChange }: LogoUploadProps) {
  const ref = useRef<HTMLInputElement>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target?.result as string, file);
    reader.readAsDataURL(file);
  }

  return (
    <div>
      <p className="block text-sm font-medium text-gray-700 mb-1.5">{label}</p>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className={cn(
          'w-24 h-24 rounded-2xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center',
          'hover:border-gray-400 hover:bg-gray-50 transition-all overflow-hidden',
          value ? 'border-solid border-gray-200 p-0' : 'gap-1'
        )}
      >
        {value ? (
          <img src={value} alt="Logo preview" className="w-full h-full object-cover" />
        ) : (
          <>
            <Upload className="w-5 h-5 text-gray-400" />
            <span className="text-xs text-gray-400 text-center leading-tight px-1">{label}</span>
          </>
        )}
      </button>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form state
// ---------------------------------------------------------------------------
interface FormState {
  logo: string;
  companyName: string;
  website: string;
  location: string;
  industry: string;
  stage: string;
  foundedYear: string;
  teamSize: string;
  shortDescription: string;
  fullDescription: string;
  tags: string;
  investmentAmount: string;
  investmentDate: string;
  preMoneyValuation: string;
  ownershipPct: string;
  status: string;
  notes: string;
  founderName: string;
  founderEmail: string;
  founderLinkedin: string;
  founderPhone: string;
}

const empty: FormState = {
  logo: '', companyName: '', website: '', location: '', industry: '', stage: '',
  foundedYear: '', teamSize: '', shortDescription: '', fullDescription: '', tags: '',
  investmentAmount: '', investmentDate: '', preMoneyValuation: '', ownershipPct: '',
  status: '', notes: '', founderName: '', founderEmail: '', founderLinkedin: '', founderPhone: '',
};

/**
 * The company-profile fields shown on the company page's Overview. They live on
 * the founder's Founder Companies record (the one home of company details), not
 * on the Companies record, so they are saved there — keyed by the founder's email.
 */
type ProfileKey = 'tagline' | 'productDescription' | 'problemStatement' | 'solution' | 'revenueModel' | 'targetMarket'
  | 'keyCompetitors' | 'differentiator' | 'tam' | 'sam' | 'som' | 'founderNames' | 'openRoles' | 'teamInformation'
  | 'mrr' | 'arr' | 'activeCustomers' | 'momGrowth' | 'churnRate' | 'nps' | 'keyMetricLabel' | 'keyMetric'
  | 'totalRaised' | 'lastRoundStage' | 'lastRoundSize' | 'lastRoundDate' | 'monthlyBurn' | 'runway' | 'currentAsk'
  | 'useOfFunds' | 'nextMilestones' | 'keyRisks';
type Profile = Record<ProfileKey, string>;
const PROFILE_KEYS: ProfileKey[] = ['tagline', 'productDescription', 'problemStatement', 'solution', 'revenueModel', 'targetMarket',
  'keyCompetitors', 'differentiator', 'tam', 'sam', 'som', 'founderNames', 'openRoles', 'teamInformation',
  'mrr', 'arr', 'activeCustomers', 'momGrowth', 'churnRate', 'nps', 'keyMetricLabel', 'keyMetric',
  'totalRaised', 'lastRoundStage', 'lastRoundSize', 'lastRoundDate', 'monthlyBurn', 'runway', 'currentAsk',
  'useOfFunds', 'nextMilestones', 'keyRisks'];
const emptyProfile = Object.fromEntries(PROFILE_KEYS.map(k => [k, ''])) as Profile;

interface Invite { enabled: boolean; firstName: string; lastName: string; mobile: string; title: string }
const emptyInvite: Invite = { enabled: false, firstName: '', lastName: '', mobile: '', title: '' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function validate(f: FormState, profile: Profile, invite: Invite, hasLogo: boolean, t: any): Record<string, string> {
  const a = t.addPortfolio;
  const e: Record<string, string> = {};
  if (!f.companyName.trim()) e.companyName = a.nameRequired;
  if (!f.industry) e.industry = a.industryRequired;
  if (!f.stage) e.stage = a.stageRequired;
  if (!f.shortDescription.trim()) e.shortDescription = a.descriptionRequired;
  if (!f.investmentAmount.trim()) e.investmentAmount = a.amountRequired;
  if (!f.investmentDate) e.investmentDate = a.dateRequired;
  if (!f.status) e.status = a.statusRequired;
  const email = f.founderEmail.trim();
  if (email && !EMAIL_RE.test(email)) e.founderEmail = a.emailInvalid;
  else if (!email && invite.enabled) e.founderEmail = a.inviteNeedsEmail;
  else if (!email && (hasLogo || PROFILE_KEYS.some(k => profile[k].trim()))) e.founderEmail = a.profileNeedsEmail;
  if (invite.enabled && !invite.lastName.trim()) e.inviteLastName = a.lastNameRequired;
  return e;
}

interface Outcome { id: string; invitedTo: string; warnings: string[] }

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function AddPortfolioCompany() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const a = t.addPortfolio;
  const { isInvestor, isReviewer } = useAuth();
  const canInvite = isInvestor && !isReviewer;
  const [form, setForm] = useState<FormState>(empty);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [invite, setInvite] = useState<Invite>(emptyInvite);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState('');
  const [apiError, setApiError] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const isConnected = !!loadToken();

  const options = usePortfolioOptions();

  const clearError = (key: string) => { if (errors[key]) setErrors((prev) => { const n = { ...prev }; delete n[key]; return n; }); };
  function set(field: keyof FormState) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm((prev) => ({ ...prev, [field]: e.target.value }));
      clearError(field);
    };
  }
  function setP(field: ProfileKey) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setProfile((prev) => ({ ...prev, [field]: e.target.value }));
      clearError('founderEmail');
    };
  }
  function setI(field: 'firstName' | 'lastName' | 'mobile' | 'title') {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setInvite((prev) => ({ ...prev, [field]: e.target.value }));
      if (field === 'lastName') clearError('inviteLastName');
    };
  }
  function toggleInvite() {
    setInvite((prev) => {
      if (prev.enabled) return { ...prev, enabled: false };
      // Prefill from Founder Info the first time it is switched on.
      const parts = form.founderName.trim().split(/\s+/).filter(Boolean);
      return {
        enabled: true,
        firstName: prev.firstName || (parts.length > 1 ? parts.slice(0, -1).join(' ') : ''),
        lastName: prev.lastName || (parts.length ? parts[parts.length - 1] : ''),
        mobile: prev.mobile || form.founderPhone,
        title: prev.title,
      };
    });
    clearError('founderEmail'); clearError('inviteLastName');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const doInvite = canInvite && invite.enabled;
    const errs = validate(form, profile, { ...invite, enabled: doInvite }, !!logoFile, t);
    if (Object.keys(errs).length) { setErrors(errs); return; }

    setSubmitting(true);
    setApiError('');

    if (!isConnected) {
      try { savePortfolioCompany(form); navigate('/portfolio'); }
      catch (err) { setApiError(err instanceof Error ? err.message : a.saveFailed); }
      finally { setSubmitting(false); }
      return;
    }

    // 1. The Companies record. Nothing else is attempted if this fails.
    let id: string;
    try {
      setStep(a.savingToCRM);
      id = await createCRMPortfolioRecord(form);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : a.saveFailed);
      setSubmitting(false); setStep('');
      return;
    }

    // 2. The rest follows the saved company; a failure is reported, never undoes it.
    const warnings: string[] = [];
    const msg = (err: unknown) => (err instanceof Error && err.message ? err.message : String(err));
    const email = form.founderEmail.trim();
    let invitedTo = '';
    if (email) {
      let contactId: string | null = null;
      if (doInvite) {
        try {
          setStep(a.stepContact);
          contactId = (await ensureFounderContact({
            firstName: invite.firstName.trim(), lastName: invite.lastName.trim(), email,
            mobile: invite.mobile.trim(), title: invite.title.trim(), company: form.companyName.trim(), linkedIn: form.founderLinkedin.trim(),
          })).id;
        } catch (err) { warnings.push(a.warnContact.replace('{msg}', msg(err))); }
      } else {
        contactId = await findContactByEmail(email).catch(() => null);
      }

      let profileId: string | null = null;
      try {
        setStep(a.stepProfile);
        const data: Partial<CompanyData> = {
          ...profile,
          name: form.companyName, website: form.website, location: form.location, industry: form.industry, stage: form.stage,
          foundedYear: form.foundedYear, teamSize: form.teamSize, description: form.fullDescription || form.shortDescription,
          preMoneyValuation: form.preMoneyValuation, founderNames: profile.founderNames || form.founderName,
        };
        profileId = await seedFounderCompany(email, data, contactId);
      } catch (err) { warnings.push(a.warnProfile.replace('{msg}', msg(err))); }

      if (profileId && logoFile) {
        try { setStep(a.stepLogo); await uploadCompanyLogoForRecord(profileId, logoFile); }
        catch (err) { warnings.push(a.warnLogo.replace('{msg}', msg(err))); }
      }

      if (doInvite && contactId) {
        try {
          setStep(a.stepInvite);
          const name = [invite.firstName, invite.lastName].map(x => x.trim()).filter(Boolean).join(' ') || email;
          await sendInviteEmail(contactId, email, name);
          invitedTo = email;
        } catch (err) { warnings.push(a.warnInvite.replace('{msg}', msg(err))); }
      }
    }

    setSubmitting(false); setStep('');
    if (!warnings.length && !invitedTo) { navigate(`/portfolio/${id}`); return; }
    setOutcome({ id, invitedTo, warnings });
  }

  if (outcome) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-6 sm:pb-8">
        <div className="max-w-3xl mx-auto">
          <div className="bg-white border border-gray-100 rounded-2xl p-6 mt-4" role="status">
            <div className="flex items-center gap-2.5 mb-4">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              <p className="text-base font-semibold text-gray-900">{a.savedTitle.replace('{name}', form.companyName.trim())}</p>
            </div>
            {outcome.invitedTo && (
              <p className="flex items-start gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3 mb-3">
                <Mail size={15} className="mt-0.5 flex-shrink-0" />{a.savedInvite.replace('{email}', outcome.invitedTo)}
              </p>
            )}
            {outcome.warnings.map(w => (
              <p key={w} className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 mb-3">
                <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />{w}
              </p>
            ))}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <Link to="/portfolio" className={CTA_SECONDARY}>{a.backToCompanies}</Link>
              <Link to={`/portfolio/${outcome.id}`} className={CTA_PRIMARY}>{a.openCompany}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const sub = 'text-xs font-semibold uppercase tracking-wide text-gray-400 mt-6 mb-3';
  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-6 sm:pb-8">
      <div className="max-w-3xl mx-auto">
        {/* Back nav */}
        <Link to="/portfolio" className="md:hidden inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 mb-5 transition-colors">
          <ArrowLeft className="w-4 h-4" />
          {a.backToPortfolio}
        </Link>

        <PageHeader title={a.addPortfolioCompany} description={a.addDescription} />

        {/* CRM connection status */}
        <div className={`flex items-center gap-2 rounded-xl px-4 py-3 mb-4 text-xs font-medium ${isConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isConnected ? 'bg-emerald-500' : 'bg-amber-400'}`} />
          {isConnected
            ? a.crmConnected
            : a.crmNotConnected}
        </div>

        {apiError && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-xl px-4 py-3 mb-4">
            <AlertCircle size={15} className="text-red-500 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-red-600">{apiError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {/* Company Info */}
          <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-4">
            <p className="text-sm font-semibold text-gray-900 mb-4">{a.companyInfo}</p>
            <div className="mb-4">
              <LogoUpload label={a.uploadLogo} value={form.logo} onChange={(v, file) => { setForm((p) => ({ ...p, logo: v })); setLogoFile(file); clearError('founderEmail'); }} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label={`${a.companyName} *`} value={form.companyName} onChange={set('companyName')} error={errors.companyName} placeholder="Acme Inc." />
              <Input label={a.website} type="url" value={form.website} onChange={set('website')} placeholder="https://acme.com" />
              <div className="sm:col-span-2"><Input label={a.tagline} value={profile.tagline} onChange={setP('tagline')} /></div>
              <Input label={a.location} value={form.location} onChange={set('location')} placeholder="San Francisco, CA" />
              <Select label={`${a.industry} *`} value={form.industry} onChange={set('industry')} options={options.industry} placeholder={a.industry} error={errors.industry} />
              <Select label={`${a.companyStage} *`} value={form.stage} onChange={set('stage')} options={options.stage} placeholder={a.companyStage} error={errors.stage} />
              <Input label={a.foundedYear} type="number" value={form.foundedYear} onChange={set('foundedYear')} placeholder="2020" />
              <Input label={a.teamSize} type="number" value={form.teamSize} onChange={set('teamSize')} placeholder="25" />
              <div className="sm:col-span-2"><Input label={`${a.shortDescription} *`} value={form.shortDescription} onChange={set('shortDescription')} error={errors.shortDescription} placeholder="" /></div>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4">
              <Textarea label={a.fullDescription} value={form.fullDescription} onChange={set('fullDescription')} placeholder="" rows={4} />
              <Input label={a.tags} value={form.tags} onChange={set('tags')} placeholder="" />
            </div>
          </div>

          {/* Investment Details */}
          <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-4">
            <p className="text-sm font-semibold text-gray-900 mb-4">{a.investmentDetails}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label={`${a.investmentAmount} *`} type="number" value={form.investmentAmount} onChange={set('investmentAmount')} error={errors.investmentAmount} placeholder="500000" />
              <Input label={`${a.investmentDate} *`} type="date" value={form.investmentDate} onChange={set('investmentDate')} error={errors.investmentDate} />
              <Input label={a.preMoneyValuation} type="number" value={form.preMoneyValuation} onChange={set('preMoneyValuation')} placeholder="5000000" />
              <Input label={a.ownershipPct} type="number" value={form.ownershipPct} onChange={set('ownershipPct')} placeholder="10.00" step="0.01" />
              <div className="sm:col-span-2"><Select label={`${a.status} *`} value={form.status} onChange={set('status')} options={options.status} placeholder={a.status} error={errors.status} /></div>
            </div>
            <div className="mt-4">
              <Textarea label={a.notes} value={form.notes} onChange={set('notes')} placeholder="" rows={3} />
            </div>
          </div>

          {/* Company profile — saved on the founder's Founder Companies record */}
          <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-4">
            <p className="text-sm font-semibold text-gray-900">{a.profileTitle}</p>
            <p className="flex items-start gap-2 text-xs text-gray-500 mt-1.5"><Info size={13} className="mt-0.5 flex-shrink-0 text-gray-400" />{a.profileNote}</p>

            <p className={sub}>{a.businessProduct}</p>
            <div className="grid grid-cols-1 gap-4">
              <Textarea label={a.productDescription} value={profile.productDescription} onChange={setP('productDescription')} rows={3} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Textarea label={a.problemStatement} value={profile.problemStatement} onChange={setP('problemStatement')} rows={3} />
                <Textarea label={a.solution} value={profile.solution} onChange={setP('solution')} rows={3} />
              </div>
              <Textarea label={a.revenueModel} value={profile.revenueModel} onChange={setP('revenueModel')} rows={3} maxLength={2000} />
              <Textarea label={a.targetMarket} value={profile.targetMarket} onChange={setP('targetMarket')} rows={3} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input label={a.tam} value={profile.tam} onChange={setP('tam')} placeholder="100B" />
                <Input label={a.sam} value={profile.sam} onChange={setP('sam')} placeholder="10B" />
                <Input label={a.som} value={profile.som} onChange={setP('som')} placeholder="500M" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Textarea label={a.keyCompetitors} value={profile.keyCompetitors} onChange={setP('keyCompetitors')} rows={3} placeholder={a.onePerLine} />
                <Textarea label={a.differentiator} value={profile.differentiator} onChange={setP('differentiator')} rows={3} />
              </div>
            </div>

            <p className={sub}>{a.teamSection}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label={a.founderNames} value={profile.founderNames} onChange={setP('founderNames')} placeholder={form.founderName || 'Jane Doe, John Roe'} />
              <Input label={a.openRoles} value={profile.openRoles} onChange={setP('openRoles')} />
              <div className="sm:col-span-2"><Textarea label={a.teamInformation} value={profile.teamInformation} onChange={setP('teamInformation')} rows={3} /></div>
            </div>

            <p className={sub}>{a.tractionSection}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input label={a.mrr} value={profile.mrr} onChange={setP('mrr')} inputMode="decimal" />
              <Input label={a.arr} value={profile.arr} onChange={setP('arr')} inputMode="decimal" />
              <Input label={a.activeCustomers} value={profile.activeCustomers} onChange={setP('activeCustomers')} inputMode="numeric" />
              <Input label={a.momGrowth} value={profile.momGrowth} onChange={setP('momGrowth')} inputMode="decimal" />
              <Input label={a.churnRate} value={profile.churnRate} onChange={setP('churnRate')} inputMode="decimal" />
              <Input label={a.nps} value={profile.nps} onChange={setP('nps')} inputMode="numeric" />
              <Input label={a.keyMetricLabel} value={profile.keyMetricLabel} onChange={setP('keyMetricLabel')} placeholder={a.keyMetricLabelPh} />
              <Input label={a.keyMetric} value={profile.keyMetric} onChange={setP('keyMetric')} />
            </div>

            <p className={sub}>{a.fundingSection}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input label={a.totalRaised} value={profile.totalRaised} onChange={setP('totalRaised')} inputMode="decimal" />
              <Input label={a.lastRoundStage} value={profile.lastRoundStage} onChange={setP('lastRoundStage')} placeholder="Pre-Seed" />
              <Input label={a.lastRoundSize} value={profile.lastRoundSize} onChange={setP('lastRoundSize')} inputMode="decimal" />
              <Input label={a.lastRoundDate} type="month" value={profile.lastRoundDate} onChange={setP('lastRoundDate')} />
              <Input label={a.monthlyBurn} value={profile.monthlyBurn} onChange={setP('monthlyBurn')} inputMode="decimal" />
              <Input label={a.runway} value={profile.runway} onChange={setP('runway')} inputMode="numeric" />
              <Input label={a.currentAsk} value={profile.currentAsk} onChange={setP('currentAsk')} inputMode="decimal" />
            </div>
            <div className="mt-4">
              <Textarea label={a.useOfFunds} value={profile.useOfFunds} onChange={setP('useOfFunds')} rows={3} />
            </div>

            <p className={sub}>{a.outlookSection}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Textarea label={a.nextMilestones} value={profile.nextMilestones} onChange={setP('nextMilestones')} rows={3} placeholder={a.onePerLine} />
              <Textarea label={a.keyRisks} value={profile.keyRisks} onChange={setP('keyRisks')} rows={3} placeholder={a.onePerLine} />
            </div>
          </div>

          {/* Founder Info */}
          <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-4">
            <p className="text-sm font-semibold text-gray-900 mb-4">{a.founderInfo}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label={a.founderName} value={form.founderName} onChange={set('founderName')} placeholder="Jane Doe" />
              <Input label={`${a.founderEmail}${canInvite && invite.enabled ? ' *' : ''}`} type="email" value={form.founderEmail} onChange={set('founderEmail')} error={errors.founderEmail} placeholder="jane@acme.com" />
              <Input label={a.founderLinkedIn} value={form.founderLinkedin} onChange={set('founderLinkedin')} placeholder="https://linkedin.com/in/..." />
              <Input label={a.founderPhone} type="tel" value={form.founderPhone} onChange={set('founderPhone')} placeholder="+1 555 000 0000" />
            </div>
          </div>

          {/* Invite Portal User — investors only */}
          {canInvite && (
            <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 flex items-center gap-2"><UserPlus size={15} className="text-gray-400" />{a.inviteTitle}</p>
                  <p className="text-xs text-gray-500 mt-1">{a.inviteDesc}</p>
                </div>
                <button type="button" role="switch" aria-checked={invite.enabled} aria-label={a.inviteTitle} onClick={toggleInvite}
                  className={cn('relative w-11 h-6 rounded-full transition-colors flex-shrink-0 mt-0.5', invite.enabled ? 'bg-gray-900' : 'bg-gray-300')}>
                  <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-[left]', invite.enabled ? 'left-[22px]' : 'left-0.5')} />
                </button>
              </div>
              {invite.enabled && (
                <div className="mt-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input label={a.firstName} value={invite.firstName} onChange={setI('firstName')} />
                    <Input label={`${a.lastName} *`} value={invite.lastName} onChange={setI('lastName')} error={errors.inviteLastName} />
                    <Input label={a.mobile} type="tel" value={invite.mobile} onChange={setI('mobile')} placeholder="+1 555 000 0000" />
                    <Input label={a.jobTitle} value={invite.title} onChange={setI('title')} placeholder="CEO" />
                  </div>
                  <p className={cn('flex items-start gap-2 text-xs rounded-xl px-3.5 py-2.5 mt-4', form.founderEmail.trim() ? 'bg-gray-50 text-gray-600' : 'bg-amber-50 text-amber-700')}>
                    <Mail size={13} className="mt-0.5 flex-shrink-0" />
                    {form.founderEmail.trim() ? a.inviteSendTo.replace('{email}', form.founderEmail.trim()) : a.inviteNeedsEmail}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-2 pb-8">
            <Link to="/portfolio">
              <Button type="button" variant="outline" disabled={submitting}>{t.common.cancel}</Button>
            </Link>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? (
                <span className="flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" />
                  {step || a.savingToCRM}
                </span>
              ) : a.addToPortfolio}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
