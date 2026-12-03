import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import type { User, UserRole } from '../types';
import { loadToken, clearToken, saveRole, loadRole, clearRole, loadUserName, clearUserName, saveUserName, loadPortalLoginEmail, loadReviewerLevel, saveReviewerLevel, clearReviewerLevel, identityFromProfile } from '../services/oauth';
import type { ViewerRole } from '../services/investmentApplications';
import { fetchCurrentZohoUser, fetchUserPhoto, fetchZohoAccountsUser, searchContactByEmail, searchContactByEmailV6, fetchPortalUserContact } from '../services/zohoApi';
import { ZOHO_HOSTS } from '../config/auth';
import {
  findAppUserByEmail, fetchAppUserPhoto,
  loadCachedRecordId, clearCachedRecordId,
  clearCachedProfile, clearModuleStatusCache,
  serverGetCoverImage, serverSaveCoverImage,
  type AppUser,
} from '../services/crmAppUsers';
import { loadPortalSession, savePortalSession, clearPortalSession, type PortalSession } from '../services/portalUsers';
import { useLanguage } from './LanguageContext';
import { apiUrl } from '../config/api';

export interface ZohoProfile {
  email: string | null;
  phone: string | null;
  mobile: string | null;
  state: string | null;
  country: string | null;
  jobTitle: string | null;
}

interface AuthContextValue {
  currentUser: User;
  role: UserRole;
  isInvestor: boolean;
  isFounder: boolean;
  /** 1-3 when the signed-in CRM user holds a "Level N Reviewer" profile. */
  reviewerLevel: 1 | 2 | 3 | null;
  /** True for a level reviewer (not the investor, not a founder). */
  isReviewer: boolean;
  /** The signed-in CRM user's Zoho profile name ("Administrator", "Investor"…); '' until loaded or for founders. */
  crmProfileName: string;
  /** Holds the CRM "Administrator" profile. */
  isCrmAdmin: boolean;
  /** Single value to pass to the application service for visibility + gating. */
  viewerRole: ViewerRole;
  isLoggedIn: boolean;
  login: (role: UserRole, reviewerLevel?: 1 | 2 | 3 | null) => void;
  logout: () => void;
  zohoEmail: string | null;
  zohoProfile: ZohoProfile;
  appUser: AppUser | null;
  appUserRecordId: string | null;
  portalSession: PortalSession | null;
  isPortalUser: boolean;
  founderCompanyName: string;
  coverImage: string;
  setCoverImage: (dataUrl: string) => void;
  /** Set avatar directly from a data URL (local fallback when CRM isn't available) */
  setProfileImage: (dataUrl: string) => void;
  refreshAvatar: () => void;
  /** Force-reload appUser data from CRM */
  refreshAppUser: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const AVATAR_CACHE_PREFIX = 'lp_avatar_data_';
const COVER_CACHE_PREFIX  = 'lp_cover_image_';
const LEGACY_AVATAR_KEY = 'lp_avatar_data';
const LEGACY_COVER_KEY  = 'lp_cover_image';
const FOUNDER_COMPANY_PREFIX = 'lp_founder_company_';

function avatarKey(email?: string | null): string {
  return email ? `${AVATAR_CACHE_PREFIX}${email.toLowerCase()}` : LEGACY_AVATAR_KEY;
}
function coverKey(email?: string | null): string {
  return email ? `${COVER_CACHE_PREFIX}${email.toLowerCase()}` : LEGACY_COVER_KEY;
}

function loadFounderCompanyName(email: string): string {
  if (!email) return '';
  try {
    const raw = localStorage.getItem(`${FOUNDER_COMPANY_PREFIX}${email.toLowerCase()}`);
    if (raw) return JSON.parse(raw)?.name || '';
  } catch { /* ok */ }
  return '';
}

function buildUser(role: UserRole, name?: string | null, email?: string | null): User {
  const displayName = name || (role === 'investor' ? 'Investor' : 'Founder');
  return {
    id: role === 'investor' ? 'investor-1' : 'founder-1',
    name: displayName,
    email: email || '',
    avatar: '',
    role,
    bio: '',
    expertise: [],
    joinedAt: new Date().toISOString(),
  };
}

function getInitialState(): { role: UserRole; isLoggedIn: boolean } {
  const token = loadToken();
  const savedRole = loadRole() as UserRole | null;
  if (token && savedRole) {
    return { role: savedRole, isLoggedIn: true };
  }
  // Check if there's a portal session with a valid token
  const session = loadPortalSession();
  if (token && session) {
    return { role: session.role, isLoggedIn: true };
  }
  return { role: 'investor', isLoggedIn: false };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { applyFromCRM } = useLanguage();
  const initial = getInitialState();
  const [role, setRole] = useState<UserRole>(initial.role);
  const [reviewerLevel, setReviewerLevel] = useState<1 | 2 | 3 | null>(() => loadReviewerLevel());
  const [isLoggedIn, setIsLoggedIn] = useState(initial.isLoggedIn);
  const [userName, setUserName] = useState<string | null>(loadUserName);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [coverImage, setCoverImageState] = useState<string>('');
  // Initialize zohoEmail from portal session immediately so it's available on first render
  const [zohoEmail, setZohoEmail] = useState<string | null>(() => {
    const session = loadPortalSession();
    return session?.email || null;
  });
  const [crmProfileName, setCrmProfileName] = useState('');
  const [zohoProfile, setZohoProfile] = useState<ZohoProfile>({
    email: null, phone: null, mobile: null, state: null, country: null, jobTitle: null,
  });
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [appUserRecordId, setAppUserRecordId] = useState<string | null>(loadCachedRecordId);
  const [portalSession, setPortalSession] = useState<PortalSession | null>(loadPortalSession);

  // Derive the current user's email for per-user lookups
  const currentEmail = zohoEmail || portalSession?.email || '';
  const [founderCompanyName, setFounderCompanyName] = useState(() => loadFounderCompanyName(currentEmail));

  // Re-read founder company name when email changes or localStorage updates
  useEffect(() => {
    setFounderCompanyName(loadFounderCompanyName(currentEmail));
    const onStorage = () => setFounderCompanyName(loadFounderCompanyName(currentEmail));
    window.addEventListener('storage', onStorage);
    window.addEventListener('founder-company-updated', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('founder-company-updated', onStorage);
    };
  }, [currentEmail]);

  // Load cached avatar/cover from per-user localStorage once email is known
  useEffect(() => {
    if (!currentEmail) return;
    try {
      localStorage.removeItem(LEGACY_AVATAR_KEY);
      localStorage.removeItem(LEGACY_COVER_KEY);
      const cachedAvatar = localStorage.getItem(avatarKey(currentEmail));
      if (cachedAvatar && !avatarUrl) {
        const isB64 = cachedAvatar.startsWith('data:image/');
        const tooSmall = isB64 && (() => { try { return atob(cachedAvatar.split(',')[1] || '').length < 200; } catch { return true; } })();
        if (!tooSmall) setAvatarUrl(cachedAvatar);
        else try { localStorage.removeItem(avatarKey(currentEmail)); } catch { /* ok */ }
      }
      const cachedCover = localStorage.getItem(coverKey(currentEmail));
      if (cachedCover && !coverImage) setCoverImageState(cachedCover);
    } catch { /* ok */ }
  }, [currentEmail]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reject tiny placeholder images (e.g. 1x1 transparent PNGs from CRM)
  const isValidAvatarData = useCallback((dataUrl: string) => {
    if (!dataUrl.startsWith('data:image/')) return true;
    const b64 = dataUrl.split(',')[1];
    if (!b64) return false;
    try { return atob(b64).length >= 200; } catch { return false; }
  }, []);

  // Fetch photo from appusers record image API
  const fetchAvatarFromAppUsers = useCallback(async (recordId: string, email?: string) => {
    try {
      const dataUrl = await fetchAppUserPhoto(recordId, email);
      if (dataUrl && isValidAvatarData(dataUrl)) {
        setAvatarUrl(dataUrl);
        try { localStorage.setItem(avatarKey(email), dataUrl); } catch { /* ok */ }
        return true;
      }
    } catch { /* fallback below */ }
    return false;
  }, [isValidAvatarData]);

  // Fetch Zoho profile data once on login
  useEffect(() => {
    const token = loadToken();
    if (!token) return;

    fetchCurrentZohoUser().then(async (user) => {
      console.log('[Auth] fetchCurrentZohoUser result:', user);

      // ── Re-derive role + reviewer level from the CRM profile on every load.
      // lp_user_role / lp_reviewer_level are only a render-time cache; Zoho is
      // the authority, so a hand-edited localStorage value is corrected here.
      if (user?.profile?.name) {
        setCrmProfileName(user.profile.name);
        const identity = identityFromProfile(user.profile.name);
        if (identity.reviewerLevel !== reviewerLevel) {
          setReviewerLevel(identity.reviewerLevel);
          saveReviewerLevel(identity.reviewerLevel);
        }
        if (identity.role !== loadRole()) {
          console.warn(`[Auth] Stored role "${loadRole()}" disagrees with CRM profile "${user.profile.name}" — using the profile.`);
          saveRole(identity.role);
          setRole(identity.role);
        }
      }
      if (!user) {
        console.log('[Auth] No CRM user returned — entering portal user flow');
        const isRealN = (n: string | undefined | null) => !!n && n !== 'Founder' && n !== 'Investor' && n !== 'User';
        let resolvedEmail = '';
        let resolvedName = '';
        let resolvedContactId = '';

        const session = loadPortalSession();

        const updateNameAndSession = (name: string, cId?: string, em?: string) => {
          resolvedName = name;
          setUserName(name);
          saveUserName(name);
          if (em) {
            resolvedEmail = em;
            setZohoEmail(em);
          }
          if (session) {
            const updated = { ...session, name, email: em || session.email, contactId: cId || session.contactId };
            savePortalSession(updated);
            setPortalSession(updated);
          }
        };

        // ── PRIMARY: Fetch portal user's own Contact record from CRM ──
        // Portal tokens have ZohoCRM.modules.ALL and can only see their own Contact.
        // This works even when Accounts API returns INVALID_OAUTHSCOPE.
        try {
          const myContact = await fetchPortalUserContact();
          console.log('[Auth] fetchPortalUserContact result:', myContact);
          if (myContact) {
            if (myContact.email) {
              resolvedEmail = myContact.email;
              setZohoEmail(myContact.email);
              setZohoProfile({ email: myContact.email, phone: null, mobile: null, state: null, country: null, jobTitle: null });
            }
            if (isRealN(myContact.name)) {
              updateNameAndSession(myContact.name, myContact.contactId, myContact.email);
              resolvedContactId = myContact.contactId;
            }
          }
        } catch (err) { console.warn('[Auth] fetchPortalUserContact error:', err); }

        // ── FALLBACK: Zoho Accounts API (may fail with INVALID_OAUTHSCOPE) ──
        if (!resolvedEmail) {
          try {
            const accountsUser = await fetchZohoAccountsUser();
            console.log('[Auth] fetchZohoAccountsUser result:', accountsUser);
            if (accountsUser?.email) {
              resolvedEmail = accountsUser.email;
              setZohoEmail(accountsUser.email);
              if (!isRealN(resolvedName)) {
                const name = accountsUser.display_name
                  || [accountsUser.first_name, accountsUser.last_name].filter(Boolean).join(' ');
                if (isRealN(name)) updateNameAndSession(name, undefined, accountsUser.email);
              }
              setZohoProfile({ email: accountsUser.email, phone: null, mobile: null, state: null, country: null, jobTitle: null });
              if (accountsUser.picture) {
                setAvatarUrl(accountsUser.picture);
                try { localStorage.setItem(avatarKey(accountsUser.email), accountsUser.picture); } catch { /* ok */ }
              } else if (accountsUser.zuid) {
                setAvatarUrl(`${ZOHO_HOSTS.profileCdn}/file?ID=${accountsUser.zuid}&fs=medium`);
              }
            }
          } catch { /* ok */ }
        }

        // Use portal session email, or the email captured on login page
        const loginEmail = loadPortalLoginEmail();
        const emailForLookup = resolvedEmail || session?.email || loginEmail || '';

        // If still no name, use name from session (may have been set by PortalCallback)
        if (!isRealN(resolvedName) && session?.name && isRealN(session.name)) {
          updateNameAndSession(session.name, session.contactId, session.email);
        }

        // ── FALLBACK 2: Search CRM Contacts directly (v6 then v2) ──
        console.log('[Auth] Portal flow — emailForLookup:', emailForLookup, 'resolvedName:', resolvedName);
        if (emailForLookup && !isRealN(resolvedName)) {
          try {
            const contact = await searchContactByEmailV6(emailForLookup);
            console.log('[Auth] searchContactByEmailV6 result:', contact);
            if (contact?.name && isRealN(contact.name)) {
              updateNameAndSession(contact.name, contact.contactId);
            }
          } catch (err) { console.warn('[Auth] searchContactByEmailV6 error:', err); }
          if (!isRealN(resolvedName)) {
            try {
              const contact = await searchContactByEmail(emailForLookup);
              console.log('[Auth] searchContactByEmail result:', contact);
              if (contact?.name && isRealN(contact.name)) {
                updateNameAndSession(contact.name, contact.contactId);
              }
            } catch (err) { console.warn('[Auth] searchContactByEmail error:', err); }
          }
        }

        // Try to look up the user in the appusers CRM module via portal session email
        let gotPortalPhoto = false;
        if (emailForLookup && !appUser) {
          try {
            const found = await findAppUserByEmail(emailForLookup);
            if (found) {
              setAppUser(found);
              setAppUserRecordId(found.id);
              if (found.name && isRealN(found.name)) {
                setUserName(found.name);
                saveUserName(found.name);
              }
              if (found.languagePreference) applyFromCRM(found.languagePreference);
              gotPortalPhoto = await fetchAvatarFromAppUsers(found.id, emailForLookup);
            }
          } catch { /* ok */ }
        }

        // Fallback: fetch photo via server API if appusers photo wasn't found
        if (!gotPortalPhoto && emailForLookup) {
          try {
            const res = await fetch(apiUrl(`/api/profile?email=${encodeURIComponent(emailForLookup)}&photo=1`));
            if (res.ok) {
              const json = await res.json() as { photo?: string | null };
              if (json.photo && isValidAvatarData(json.photo)) {
                setAvatarUrl(json.photo);
                try { localStorage.setItem(avatarKey(emailForLookup), json.photo); } catch { /* ok */ }
              }
            }
          } catch { /* ok */ }
        }

        // Load cover image from CRM for portal users
        if (emailForLookup) {
          try {
            const cover = await serverGetCoverImage(emailForLookup);
            if (cover) {
              setCoverImageState(cover);
              try { localStorage.setItem(coverKey(emailForLookup), cover); } catch { /* ok */ }
            }
          } catch { /* ok */ }
        }
        return;
      }

      const u = user as unknown as Record<string, unknown>;
      console.log('Fetched Zoho user:', u);
      const zuid = (user.Zuid ?? user.zuid ?? null) as string | null;
      if (user.email) setZohoEmail(user.email);

      // Set display name from the CRM Users full_name if it's a real name
      if (user.full_name && user.full_name !== 'Founder' && user.full_name !== 'Investor') {
        setUserName(user.full_name);
        saveUserName(user.full_name);
      }

      // Always try to resolve name from Contacts by email (v6 first, then v2)
      console.log('[Auth] CRM user flow — searching Contacts for email:', user.email);
      if (user.email) {
        let found = false;
        try {
          const contact = await searchContactByEmailV6(user.email);
          console.log('[Auth] CRM user Contact search v6 result:', contact);
          if (contact?.name && contact.name !== 'Founder' && contact.name !== 'Investor') {
            setUserName(contact.name);
            saveUserName(contact.name);
            found = true;
          }
        } catch { /* ok */ }
        if (!found) {
          try {
            const contact = await searchContactByEmail(user.email);
            console.log('[Auth] CRM user Contact search v2 result:', contact);
            if (contact?.name && contact.name !== 'Founder' && contact.name !== 'Investor') {
              setUserName(contact.name);
              saveUserName(contact.name);
            }
          } catch { /* ok */ }
        }
      }

      setZohoProfile({
        email:    user.email ?? null,
        phone:    (u['phone'] as string) ?? null,
        mobile:   (u['mobile'] as string) ?? null,
        state:    (u['state'] as string) ?? null,
        country:  (u['country'] as string) ?? null,
        jobTitle: ((u['role'] as Record<string, string>)?.name) ?? null,
      });

      // Try to load appUser profile and photo from appusers module
      if (user.email) {
        // Load cover image from CRM
        try {
          const cover = await serverGetCoverImage(user.email);
          if (cover) {
            setCoverImageState(cover);
            try { localStorage.setItem(coverKey(user.email), cover); } catch { /* ok */ }
          }
        } catch { /* ok */ }

        try {
          const found = await findAppUserByEmail(user.email);
          if (found) {
            setAppUser(found);
            setAppUserRecordId(found.id);

            // The name comes from the CRM user record (full_name, set above) — the
            // appusers copy is only a mirror and goes stale when the user is renamed
            // in CRM, so use it only when CRM gave us no real name.
            const crmNameIsReal = !!user.full_name && user.full_name !== 'Founder' && user.full_name !== 'Investor';
            const isAppUserNameReal = found.name && found.name !== 'User' && found.name !== 'Founder' && found.name !== 'Investor';
            if (!crmNameIsReal && isAppUserNameReal) setUserName(found.name);
            if (found.languagePreference) applyFromCRM(found.languagePreference);

            // Fetch photo from appusers record image API
            const gotPhoto = await fetchAvatarFromAppUsers(found.id, user.email);
            if (gotPhoto) return; // done — got photo from appusers
          }
        } catch { /* fallback below */ }
      }

      // Fallback: also try cached record ID
      const cachedId = loadCachedRecordId();
      if (cachedId) {
        setAppUserRecordId(cachedId);
        const gotPhoto = await fetchAvatarFromAppUsers(cachedId, user.email);
        if (gotPhoto) return;
      }

      // Final fallback: Zoho Accounts photo or profile URL
      try {
        const photoUrl = await fetchUserPhoto();
        if (photoUrl) {
          setAvatarUrl(photoUrl);
          try { localStorage.setItem(avatarKey(user.email), photoUrl); } catch { /* ok */ }
        } else if (zuid) {
          setAvatarUrl(`${ZOHO_HOSTS.profileCdn}/file?ID=${zuid}&fs=medium`);
        }
      } catch {
        if (zuid) setAvatarUrl(`${ZOHO_HOSTS.profileCdn}/file?ID=${zuid}&fs=medium`);
      }
    }).catch(() => {});
  }, [isLoggedIn, fetchAvatarFromAppUsers]);

  // Derive display name from live/session sources only.
  // DO NOT use cachedProfile.name here — it may belong to a different user
  // who previously logged in on the same browser. The cached profile is only
  // safe for bio/location/expertise (non-identifying fields).
  const isRealName = (n: string | null | undefined): n is string =>
    !!n && n !== 'Founder' && n !== 'Investor' && n !== 'User';
  const displayName = (isRealName(userName) ? userName : null)
    || (isRealName(appUser?.name) ? appUser!.name : null)
    || (isRealName(portalSession?.name) ? portalSession!.name : null)
    || userName || portalSession?.name;
  const realEmail = zohoEmail || portalSession?.email || appUser?.email || '';
  const currentUser: User = {
    ...buildUser(role, displayName, realEmail),
    avatar: avatarUrl,
  };

  function login(selectedRole: UserRole, level: 1 | 2 | 3 | null = null) {
    saveRole(selectedRole);
    setRole(selectedRole);
    saveReviewerLevel(level);
    setReviewerLevel(level);
    const name = loadUserName();
    setUserName(name);
    setIsLoggedIn(true);
  }

  function logout() {
    const email = zohoEmail || portalSession?.email || '';
    clearToken();
    clearRole();
    clearReviewerLevel();
    setReviewerLevel(null);
    setCrmProfileName('');
    clearUserName();
    clearCachedRecordId();
    clearModuleStatusCache();
    clearPortalSession();
    // Clear per-user avatar/cover caches so other users don't see them
    try { localStorage.removeItem(avatarKey(email)); } catch { /* ok */ }
    try { localStorage.removeItem(coverKey(email)); } catch { /* ok */ }
    try { localStorage.removeItem(LEGACY_AVATAR_KEY); } catch { /* ok */ }
    try { localStorage.removeItem(LEGACY_COVER_KEY); } catch { /* ok */ }
    try { localStorage.removeItem('lp_shared_activities'); } catch { /* ok */ }
    setAvatarUrl('');
    setCoverImageState('');
    setUserName(null);
    setAppUser(null);
    setAppUserRecordId(null);
    setPortalSession(null);
    setIsLoggedIn(false);
  }

  /** Save cover image as data URL (localStorage + CRM sync) */
  const setCoverImage = useCallback((dataUrl: string) => {
    setCoverImageState(dataUrl);
    const email = zohoEmail || portalSession?.email || '';
    try { localStorage.setItem(coverKey(email), dataUrl); } catch { /* ok */ }
    if (email) {
      serverSaveCoverImage(email, dataUrl).catch(() => {});
    }
  }, [zohoEmail, portalSession?.email]);

  /** Set avatar directly from a data URL (local fallback) */
  const setProfileImage = useCallback((dataUrl: string) => {
    setAvatarUrl(dataUrl);
    const email = zohoEmail || portalSession?.email || '';
    try { localStorage.setItem(avatarKey(email), dataUrl); } catch { /* ok */ }
  }, [zohoEmail, portalSession?.email]);

  /** Re-fetch avatar from appusers (call after uploading a new photo) */
  const refreshAvatar = useCallback(() => {
    const rid = appUserRecordId || loadCachedRecordId();
    const email = zohoEmail || portalSession?.email || '';
    if (rid) {
      fetchAvatarFromAppUsers(rid, email || undefined);
    }
  }, [appUserRecordId, fetchAvatarFromAppUsers, zohoEmail, portalSession?.email]);

  /** Force-reload appUser data from CRM */
  const refreshAppUser = useCallback(async () => {
    const email = zohoEmail || appUser?.email;
    if (!email) return;
    try {
      const found = await findAppUserByEmail(email);
      if (found) {
        setAppUser(found);
        setAppUserRecordId(found.id);
        if (found.name) setUserName(found.name);
        if (found.languagePreference) applyFromCRM(found.languagePreference);
      }
    } catch { /* ok */ }
  }, [zohoEmail, appUser?.email, applyFromCRM]);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        role,
        isInvestor: role === 'investor',
        isFounder: role === 'founder',
        reviewerLevel,
        isReviewer: role === 'investor' && reviewerLevel !== null,
        crmProfileName,
        isCrmAdmin: role === 'investor' && crmProfileName.trim().toLowerCase() === 'administrator',
        viewerRole: (role === 'founder'
          ? 'founder'
          : reviewerLevel === 1 ? 'reviewer_l1'
          : reviewerLevel === 2 ? 'reviewer_l2'
          : reviewerLevel === 3 ? 'reviewer_l3'
          : 'investor') as ViewerRole,
        isLoggedIn,
        login,
        logout,
        zohoEmail,
        zohoProfile,
        appUser,
        appUserRecordId,
        portalSession,
        isPortalUser: portalSession?.isPortalUser ?? false,
        founderCompanyName,
        coverImage,
        setCoverImage,
        setProfileImage,
        refreshAvatar,
        refreshAppUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
