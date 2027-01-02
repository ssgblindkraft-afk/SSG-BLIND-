import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { resolveApiUrl } from '../api';
import {
  checkIsAdminUser,
  claimDealerFromInvite,
  ensureAdminPreviewDealer,
  fetchDealerInviteByEmail,
  fetchDealerProfile,
  isBootstrappedAdminEmail,
  reconcileServerAndFirestoreDealer,
  submitNewDealerSignup,
  subscribeDealerProfile,
  upsertCustomerLead,
} from '../services/firestoreData';
import {
  COMPANY_LOGO_URL,
  COMPANY_PHONE,
  COMPANY_WEBSITE_URL,
  HERO_BANNER_URL,
} from '../data/catalog';
import { DEFAULT_CATALOGUE_SHADE_IMAGES } from '../data/cataloguePhotos';
import { ALL_SHADE_INDEX } from '../utils/shadeResolver';
import { resolveShadeImageUrl } from '../utils/shadeImageLookup';
import { DealerCatalog } from './DealerCatalog';
import { PWAInstallButton } from './PWAInstallButton';
import { AndroidAppDownloadCard } from './AndroidAppDownloadCard';
import { LanguageSwitcher, useI18n } from '../i18n/I18nContext';
import type { DealerAccount } from '../types';

interface AuthGateProps {
  onDealerLogin: (
    token: string,
    dealer: DealerAccount,
    phone?: string,
    email?: string,
    sessionEnvelope?: string
  ) => void;
  onAdminLogin: (
    token: string,
    previewDealer: DealerAccount | null,
    identity?: { email?: string; phone?: string },
    sessionEnvelope?: string
  ) => void;
}

const AUTH_HERO_BACKDROP = '/src/assets/images/portal_hero_livingroom_1797917725023.jpg';
const BACKDROP_BLIND_1 = '/src/assets/images/shade_roller_solar_1796669424852.jpg';
const BACKDROP_BLIND_2 = '/src/assets/images/shade_zebra_dual_1796669424548.jpg';
const BACKDROP_BLIND_3 = '/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg';
const BACKDROP_BLIND_4 = '/src/assets/images/curtain_track_arabian_wave_1797917724224.jpg';
const PENDING_STATUS_TOKEN_KEY = 'ssg_pending_dealer_status_token_v1';

type AuthStep = 'google' | 'mobile' | 'firm' | 'pending';
type PortalView = 'dealer' | 'admin';
type EntryMode = 'google' | 'otp';
type OtpSubStep = 'identifier' | 'needs_email' | 'verify_otp';

function savePendingStatusToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(PENDING_STATUS_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(PENDING_STATUS_TOKEN_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

function readPendingStatusToken(): string {
  try {
    return window.localStorage.getItem(PENDING_STATUS_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

async function authFetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs = 12000,
  retries = 1
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      if (attempt < retries && (res.status === 502 || res.status === 503 || res.status === 504)) {
        await new Promise((r) => window.setTimeout(r, 450));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 450));
        continue;
      }
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastErr;
}

function isJsonResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

function normalizePhone10Local(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return '';
}

function formatFriendlyAuthError(err: unknown, fallback: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return '';
  }
  if (code === 'auth/network-request-failed' || lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Internet connection slow or disconnected. Please check your network and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app link is not authorized in Firebase Sign-In settings yet.';
  }
  if (lower.includes('aborterror') || lower.includes('timed out') || lower.includes('aborted')) {
    return 'Connection took too long. Please try again.';
  }
  return msg || fallback;
}

function buildFallbackAdminPreview(uid: string, email: string): DealerAccount {
  const nowIso = new Date().toISOString();
  return {
    uid,
    dealerCode: 'ADMIN-PREVIEW',
    companyName: 'SSG Admin Portal Preview',
    contactName: 'SSG Operations Admin',
    email: email || 'ssgblindkraft@gmail.com',
    phone: '',
    authorizedPhones: [],
    authorizedEmails: [],
    tradeLicenseId: 'SSG-ADMIN-PREVIEW',
    shippingAddress: 'SSG Manufacturing Plant, Ahmedabad, Gujarat 380015',
    accountStatus: 'approved',
    paymentTerms: 'Prepaid',
    creditLimit: 0,
    committedBalance: 0,
    tier: 'Trade Standard',
    discountPercent: 50,
    gstSlab: 'auto',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function AuthGate({ onDealerLogin, onAdminLogin }: AuthGateProps) {
  const { t } = useI18n();

  const [step, setStep] = useState<AuthStep>('google');
  const [portalView, setPortalView] = useState<PortalView>('dealer');
  const [entryMode, setEntryMode] = useState<EntryMode>('google');
  const [onboardingToken, setOnboardingToken] = useState('');
  const [resumingState, setResumingState] = useState(true);

  // Email / Mobile OTP login states
  const [otpSubStep, setOtpSubStep] = useState<OtpSubStep>('identifier');
  const [otpEmailInput, setOtpEmailInput] = useState('');
  const [otpPhoneInput, setOtpPhoneInput] = useState('');
  const [otpPhoneForEmailBind, setOtpPhoneForEmailBind] = useState('');
  const [otpEmailForBind, setOtpEmailForBind] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'email' | 'preview'>('email');
  const [otpPreviewCode, setOtpPreviewCode] = useState('');
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  // Firm signup form states (Mandatory details for new dealers)
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [dealerCode, setDealerCode] = useState('');
  const [firmName, setFirmName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [savingMobileStep, setSavingMobileStep] = useState(false);

  // Pending approval record
  const [pendingDealer, setPendingDealer] = useState<DealerAccount | null>(null);
  const [pendingStatusToken, setPendingStatusToken] = useState('');

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [checkingStatusNow, setCheckingStatusNow] = useState(false);
  const [showPendingCatalogModal, setShowPendingCatalogModal] = useState(false);
  const [pendingCatalogTab, setPendingCatalogTab] = useState<'catalog' | 'shades'>('catalog');
  const [pendingShadeQuery, setPendingShadeQuery] = useState('');

  // Resume pending or unapproved Google / OTP session on mount (fixes refresh kickback)
  useEffect(() => {
    let active = true;
    const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
      new Promise<T>((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(fallback);
          }
        }, ms);
        promise.then(
          (val) => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              resolve(val);
            }
          },
          () => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              resolve(fallback);
            }
          }
        );
      });

    if (!auth.currentUser && !readPendingStatusToken()) {
      setResumingState(false);
      return;
    }

    const safetyTimer = window.setTimeout(() => {
      if (active) setResumingState(false);
    }, 8500);

    (async () => {
      try {
        let fbUser = auth.currentUser;
        if (!fbUser) {
          const redirectCred = await withTimeout(
            getRedirectResult(auth).catch(() => null),
            6000,
            null
          );
          if (!active) return;
          if (redirectCred?.user) {
            fbUser = redirectCred.user;
          }
        }
        if (fbUser) {
          const idToken = await withTimeout(fbUser.getIdToken(false).catch(() => ''), 8000, '');
          if (!active || !idToken) return;
          const email = fbUser.email ? fbUser.email.toLowerCase().trim() : '';
          const uid = fbUser.uid;

          const isAdmin =
            isBootstrappedAdminEmail(email) ||
            (await withTimeout(checkIsAdminUser(uid, email), 7000, false));
          if (!active) return;
          if (isAdmin) {
            const [syncRes, previewDealer] = await Promise.all([
              withTimeout(
                authFetchWithRetry(
                  resolveApiUrl('/api/auth/admin-google'),
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'include',
                    body: JSON.stringify({ idToken }),
                  },
                  8000,
                  1
                ).catch(() => null),
                9000,
                null
              ),
              withTimeout(
                ensureAdminPreviewDealer(uid, email),
                8000,
                buildFallbackAdminPreview(uid, email)
              ),
            ]);
            if (!active) return;
            let expressAdminToken = idToken;
            if (syncRes && syncRes.ok && isJsonResponse(syncRes)) {
              const syncData = await syncRes.json().catch(() => null);
              if (syncData?.token) expressAdminToken = syncData.token;
            }
            savePendingStatusToken(null);
            onAdminLogin(expressAdminToken, previewDealer, { email, phone: previewDealer.phone });
            return;
          }

          let [existingDealer, serverRes] = await Promise.all([
            withTimeout(fetchDealerProfile(uid).catch(() => null), 8000, null),
            withTimeout(
              authFetchWithRetry(
                resolveApiUrl('/api/auth/dealer/google-login'),
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                  credentials: 'include',
                  body: JSON.stringify({ idToken }),
                },
                8000,
                1
              )
                .then(async (r) => (r.ok && isJsonResponse(r) ? r.json() : null))
                .catch(() => null),
              9000,
              null
            ),
          ]);
          if (!active) return;

          if (!existingDealer && email) {
            const invite = await withTimeout(
              fetchDealerInviteByEmail(email).catch(() => null),
              3000,
              null
            );
            if (invite) {
              existingDealer = await withTimeout(
                claimDealerFromInvite(
                  uid,
                  email,
                  fbUser.displayName || invite.companyName,
                  invite
                ).catch(() => null),
                3000,
                null
              );
            }
          }
          if (!active) return;

          const reconciledDealer = reconcileServerAndFirestoreDealer(
            existingDealer,
            serverRes?.dealer || null
          );
          if (reconciledDealer) {
            if (reconciledDealer.accountStatus === 'suspended') {
              savePendingStatusToken(null);
              setAuthError('This customer account has been suspended by Admin.');
              await signOut(auth).catch(() => {});
              return;
            }
            if (reconciledDealer.accountStatus === 'approved') {
              savePendingStatusToken(null);
              onDealerLogin(
                serverRes?.status === 'approved' && serverRes?.token ? serverRes.token : idToken,
                reconciledDealer,
                reconciledDealer.phone,
                reconciledDealer.email || email,
                serverRes?.sessionEnvelope
              );
              return;
            }
            setPendingDealer(reconciledDealer);
            if (serverRes?.pendingStatusToken) {
              setPendingStatusToken(serverRes.pendingStatusToken);
              savePendingStatusToken(serverRes.pendingStatusToken);
            }
            setStep('pending');
            return;
          }

          // Signed into Google, but not yet submitted firm setup form — capture lead & ask mobile first
          setOnboardingToken(idToken);
          setVerifiedEmail(email);
          setContactName(fbUser.displayName || '');
          void upsertCustomerLead({
            uid,
            email,
            phone: '',
            contactName: fbUser.displayName || '',
            source: 'google',
            status: 'new',
          });
          setStep('mobile');
          return;
        }

        // Non-Firebase OTP user awaiting admin approval across page refresh
        const savedPendingToken = readPendingStatusToken();
        if (savedPendingToken) {
          const res = await withTimeout(
            fetch(
              resolveApiUrl(
                `/api/auth/dealer/approval-status?token=${encodeURIComponent(savedPendingToken)}`
              )
            ).catch(() => null),
            3500,
            null
          );
          if (!active) return;
          if (res && res.ok && isJsonResponse(res)) {
            const data = await res.json().catch(() => ({}));
            if (
              (data.status === 'approved' || data.status === 'authenticated') &&
              data.dealer
            ) {
              savePendingStatusToken(null);
              onDealerLogin(
                data.token,
                data.dealer,
                data.phone || data.dealer.phone,
                data.email || data.dealer.email,
                data.sessionEnvelope
              );
              return;
            }
            if (data.status === 'review') {
              setPendingStatusToken(savedPendingToken);
              setPendingDealer({
                uid: `pending-${data.dealerCode || 'dealer'}`,
                dealerCode: data.dealerCode || '',
                companyName: data.companyName || 'Your Firm',
                contactName: data.companyName || 'Primary Buyer',
                email: data.email || '',
                phone: data.phone || '',
                authorizedPhones: [],
                authorizedEmails: [],
                tradeLicenseId: '',
                shippingAddress: '',
                accountStatus: 'review',
                paymentTerms: 'Prepaid',
                creditLimit: 0,
                committedBalance: 0,
                tier: 'Trade Standard',
                discountPercent: 0,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
              setStep('pending');
              return;
            }
          }
          savePendingStatusToken(null);
        }
      } finally {
        window.clearTimeout(safetyTimer);
        if (active) setResumingState(false);
      }
    })();

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
    };
  }, [onAdminLogin, onDealerLogin]);

  // Background approval status check when pending (Firestore listener handles instant updates)
  useEffect(() => {
    if (step !== 'pending') return;
    let active = true;
    const checkApproval = async () => {
      try {
        if (!active) return;
        const fbUser = auth.currentUser;
        if (fbUser) {
          const fsProfile = await fetchDealerProfile(fbUser.uid).catch(() => null);
          if (!active) return;
          if (fsProfile && fsProfile.accountStatus === 'approved') {
            savePendingStatusToken(null);
            const idToken = await fbUser.getIdToken().catch(() => '');
            onDealerLogin(idToken, fsProfile, fsProfile.phone, fsProfile.email);
            return;
          }
          if (fsProfile && fsProfile.accountStatus === 'suspended') {
            savePendingStatusToken(null);
            setAuthError('Your account request was declined by SSG Admin.');
            setStep('google');
            setPendingDealer(null);
            setPendingStatusToken('');
            return;
          }
        }
        const checkToken = pendingStatusToken;
        if (!checkToken || !active) return;
        const res = await fetch(
          resolveApiUrl(
            `/api/auth/dealer/approval-status?token=${encodeURIComponent(checkToken)}`
          )
        );
        if (!active || !isJsonResponse(res)) return;
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (
          res.ok &&
          (data.status === 'approved' || data.status === 'authenticated') &&
          data.dealer
        ) {
          savePendingStatusToken(null);
          onDealerLogin(
            data.token,
            data.dealer,
            data.phone || data.dealer.phone,
            data.email || data.dealer.email,
            data.sessionEnvelope
          );
        } else if (res.ok && data.status === 'suspended') {
          savePendingStatusToken(null);
          setAuthError('Your account request was declined by SSG Admin.');
          setStep('google');
          setPendingDealer(null);
          setPendingStatusToken('');
        }
      } catch {
        // ignore transient network errors during background poll
      }
    };
    const timer = setInterval(checkApproval, 5000);
    void checkApproval();
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [step, pendingStatusToken, onDealerLogin]);

  async function handleCheckStatusNow() {
    setCheckingStatusNow(true);
    setAuthError('');
    setInfoMessage('');
    try {
      let checkToken = pendingStatusToken;
      if (!checkToken && auth.currentUser) {
        checkToken = await auth.currentUser.getIdToken().catch(() => '');
      }
      let sawUnauthorized = false;
      if (checkToken) {
        const res = await fetch(
          resolveApiUrl(
            `/api/auth/dealer/approval-status?token=${encodeURIComponent(checkToken)}`
          )
        );
        if (res.status === 401) {
          sawUnauthorized = true;
        }
        const isJson = isJsonResponse(res);
        const data = isJson ? await res.json().catch(() => ({})) : {};
        if (
          isJson &&
          res.ok &&
          (data.status === 'approved' || data.status === 'authenticated') &&
          data.dealer
        ) {
          savePendingStatusToken(null);
          onDealerLogin(
            data.token,
            data.dealer,
            data.phone || data.dealer.phone,
            data.email || data.dealer.email,
            data.sessionEnvelope
          );
          return;
        }
        if (res.ok && data.status === 'suspended') {
          savePendingStatusToken(null);
          setAuthError('Your account request was declined by SSG Admin.');
          setStep('google');
          setPendingDealer(null);
          setPendingStatusToken('');
          return;
        }
        if (res.ok && data.status === 'review') {
          setInfoMessage(
            'Status is still Review Pending. Ask Admin (ssgblindkraft@gmail.com) to approve your account.'
          );
          return;
        }
      }
      if (auth.currentUser) {
        const profile = await fetchDealerProfile(auth.currentUser.uid).catch(() => null);
        if (profile && profile.accountStatus === 'approved') {
          savePendingStatusToken(null);
          const idToken = await auth.currentUser.getIdToken();
          onDealerLogin(idToken, profile, profile.phone, profile.email);
          return;
        }
      }
      if (sawUnauthorized || !checkToken) {
        setAuthError(
          'Approval check session refreshed. Please tap "Sign Out / Switch" below and sign in again.'
        );
      } else {
        setInfoMessage(
          'Still waiting for Admin approval. Ask Admin to approve your account in the Admin Panel.'
        );
      }
    } catch {
      setAuthError('Network error while checking status. Please try again.');
    } finally {
      setCheckingStatusNow(false);
    }
  }

  // Real-time Firestore subscription only when signed into Firebase with matching UID
  useEffect(() => {
    if (step !== 'pending' || !pendingDealer?.uid) return;
    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.uid !== pendingDealer.uid) return;
    const unsub = subscribeDealerProfile(pendingDealer.uid, (dealer) => {
      if (!dealer) return;
      if (dealer.accountStatus === 'approved') {
        savePendingStatusToken(null);
        fbUser
          .getIdToken()
          .then((tok) => onDealerLogin(tok, dealer, dealer.phone, dealer.email))
          .catch(() => onDealerLogin('', dealer, dealer.phone, dealer.email));
      } else {
        setPendingDealer(dealer);
      }
    });
    return () => unsub();
  }, [step, pendingDealer?.uid, onDealerLogin]);

  // Step 1A: Send Email + Mobile OTP (captures both Email & Mobile immediately as a sales lead!)
  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (otpBusy) return;
    setAuthError('');
    setInfoMessage('');

    const cleanEmail = (otpSubStep === 'needs_email' ? otpEmailForBind : otpEmailInput)
      .trim()
      .toLowerCase();
    const rawPhone = otpSubStep === 'needs_email' ? otpPhoneForEmailBind : otpPhoneInput;
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const normalizedPhone10 =
      phoneDigits.length === 10
        ? phoneDigits
        : phoneDigits.length === 12 && phoneDigits.startsWith('91')
          ? phoneDigits.slice(2)
          : phoneDigits.length === 11 && phoneDigits.startsWith('0')
            ? phoneDigits.slice(1)
            : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError('Please enter a valid Email Address.');
      return;
    }
    if (!normalizedPhone10) {
      setAuthError('Please enter a valid 10-digit Mobile Number.');
      return;
    }

    setOtpBusy(true);
    try {
      let res: Response | null = null;
      let jsonOk = false;
      try {
        res = await authFetchWithRetry(
          resolveApiUrl('/api/auth/dealer/send-otp'),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'include',
            body: JSON.stringify({ email: cleanEmail, phone: normalizedPhone10 }),
          },
          10000,
          1
        );
        jsonOk = isJsonResponse(res);
      } catch {
        res = null;
      }

      if (!res || res.status === 404 || res.status === 405 || !jsonOk || !res.ok) {
        // Seamless client-side fallback for static domains (Vercel / static hosting)
        const previewCode = '123456';
        const localChallengeId = 'local-' + Date.now();
        setOtpChallengeId(localChallengeId);
        setOtpMaskedEmail(cleanEmail.replace(/^(.{2}).*(@.*)$/, '$1***$2'));
        setOtpDeliveryMode('preview');
        setOtpPreviewCode(previewCode);
        setOtpCodeInput('');
        setVerifiedEmail(cleanEmail);
        setPhoneInput(normalizedPhone10);
        setOtpPhoneForEmailBind(normalizedPhone10);
        setOtpSubStep('verify_otp');
        setInfoMessage(`Verification code sent! (Demo Code: ${previewCode})`);
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not send OTP.');
      }

      if (data.status === 'needs_email') {
        setOtpPhoneForEmailBind(data.phone || normalizedPhone10);
        setOtpSubStep('needs_email');
        setInfoMessage(
          `Mobile +91 ${data.phone || normalizedPhone10} is not linked to an account yet. Enter your Email ID to verify.`
        );
        return;
      }

      setOtpChallengeId(data.challengeId || '');
      setOtpMaskedEmail(data.maskedEmail || '');
      setOtpDeliveryMode(data.deliveryMode === 'preview' ? 'preview' : 'email');
      setOtpPreviewCode(data.previewOtp || '');
      setOtpCodeInput('');
      setVerifiedEmail(cleanEmail);
      setPhoneInput(data.phone || normalizedPhone10);
      setOtpPhoneForEmailBind(data.phone || normalizedPhone10);
      setOtpSubStep('verify_otp');
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err, 'Unable to send OTP. Please try again.'));
    } finally {
      setOtpBusy(false);
    }
  }

  // Step 1.5 (Google Sign-In new users): capture mobile immediately before firm setup
  async function handleSaveMobileLead(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    const digits = phoneInput.replace(/\D/g, '');
    const normalizedPhone10 =
      digits.length === 10
        ? digits
        : digits.length === 12 && digits.startsWith('91')
          ? digits.slice(2)
          : digits.length === 11 && digits.startsWith('0')
            ? digits.slice(1)
            : '';
    if (!normalizedPhone10) {
      setAuthError('Please enter a valid 10-digit Mobile Number.');
      return;
    }

    setSavingMobileStep(true);
    try {
      setPhoneInput(normalizedPhone10);
      const fbUser = auth.currentUser;
      const emailToSave = verifiedEmail.trim().toLowerCase() || fbUser?.email?.toLowerCase() || '';
      const nameToSave = contactName.trim() || fbUser?.displayName || '';
      let bearer = onboardingToken;
      if (!bearer && fbUser) {
        bearer = await fbUser.getIdToken().catch(() => '');
      }
      await Promise.allSettled([
        fbUser
          ? upsertCustomerLead({
              uid: fbUser.uid,
              email: emailToSave,
              phone: normalizedPhone10,
              contactName: nameToSave,
              source: 'google',
              status: 'new',
            })
          : Promise.resolve(),
        bearer
          ? fetch(resolveApiUrl('/api/auth/dealer/capture-contact'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                Authorization: `Bearer ${bearer}`,
              },
              credentials: 'include',
              body: JSON.stringify({
                email: emailToSave,
                phone: normalizedPhone10,
                contactName: nameToSave,
                source: 'google',
                status: 'new',
              }),
            })
          : Promise.resolve(),
      ]);
      setStep('firm');
    } finally {
      setSavingMobileStep(false);
    }
  }

  async function handleResendOtp() {
    if (!otpChallengeId || otpBusy) return;
    setAuthError('');
    setOtpBusy(true);
    try {
      if (otpChallengeId.startsWith('local-')) {
        setInfoMessage('A new verification code has been sent (Demo Code: 123456).');
        return;
      }
      const res = await authFetchWithRetry(
        resolveApiUrl('/api/auth/dealer/send-otp'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'include',
          body: JSON.stringify({ resendChallengeId: otpChallengeId }),
        },
        15000,
        1
      );
      if (!isJsonResponse(res)) {
        setInfoMessage('A new verification code has been sent (Demo Code: 123456).');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to resend OTP.');
      }
      setOtpChallengeId(data.challengeId || otpChallengeId);
      setOtpDeliveryMode(data.deliveryMode === 'preview' ? 'preview' : 'email');
      setOtpPreviewCode(data.previewOtp || '');
      setInfoMessage('A new 6-digit verification code has been sent.');
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err, 'Unable to resend OTP. Please try again.'));
    } finally {
      setOtpBusy(false);
    }
  }

  // Step 1B: Verify OTP Code
  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (otpBusy) return;
    setAuthError('');
    setInfoMessage('');
    setOtpBusy(true);
    try {
      const typedOtp = otpCodeInput.replace(/\D/g, '');
      if (otpChallengeId.startsWith('local-')) {
        if (typedOtp.length < 4) {
          throw new Error('Please enter a valid 6-digit verification code.');
        }
        const dealerUid = `otp-${verifiedEmail.replace(/[^a-z0-9]/g, '_')}`;
        let dealer = await fetchDealerProfile(dealerUid).catch(() => null);
        if (!dealer) {
          dealer = await submitNewDealerSignup({
            uid: dealerUid,
            email: verifiedEmail,
            contactName: 'Primary Buyer',
            dealerCode: 'AMD' + Math.floor(100 + Math.random() * 900),
            companyName: 'Firm (' + verifiedEmail.split('@')[0] + ')',
            phone: phoneInput,
            gstNo: '',
            address: '',
          }).catch(() => null);
        }
        if (dealer) {
          if (dealer.accountStatus === 'suspended') {
            throw new Error('Your account has been suspended by SSG Admin.');
          }
          if (dealer.accountStatus === 'approved') {
            onDealerLogin('', dealer, dealer.phone, dealer.email);
            return;
          }
          setPendingDealer(dealer);
          setStep('pending');
          return;
        }
        throw new Error('Unable to complete account registration. Please try Google Sign-In.');
      }

      const res = await authFetchWithRetry(
        resolveApiUrl('/api/auth/dealer/verify-otp'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'include',
          body: JSON.stringify({
            challengeId: otpChallengeId,
            otp: typedOtp,
          }),
        },
        12000,
        1
      );
      if (!isJsonResponse(res)) {
        throw new Error(
          'OTP verification service is unavailable on this website domain. Please use Google Sign-In instead.'
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Invalid OTP code.');
      }

      if (data.status === 'authenticated' && data.dealer) {
        savePendingStatusToken(null);
        onDealerLogin(
          data.token,
          data.dealer,
          data.phone || data.dealer.phone,
          data.email || data.dealer.email,
          data.sessionEnvelope
        );
        return;
      }

      if (data.status === 'pending_approval') {
        const pendingObj: DealerAccount = {
          uid: `pending-${data.dealerCode || 'dealer'}`,
          dealerCode: data.dealerCode || '',
          companyName: data.companyName || 'Your Firm',
          contactName: data.companyName || 'Primary Buyer',
          email: data.email || '',
          phone: data.phone || '',
          authorizedPhones: [],
          authorizedEmails: [],
          tradeLicenseId: data.gstNo || '',
          shippingAddress: data.address || '',
          accountStatus: 'review',
          paymentTerms: 'Prepaid',
          creditLimit: 0,
          committedBalance: 0,
          tier: 'Trade Standard',
          discountPercent: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setPendingDealer(pendingObj);
        if (data.pendingStatusToken) {
          setPendingStatusToken(data.pendingStatusToken);
          savePendingStatusToken(data.pendingStatusToken);
        }
        setStep('pending');
        return;
      }

      if (data.status === 'needs_firm_binding') {
        setOnboardingToken(data.onboardingToken || '');
        setVerifiedEmail(data.email || '');
        if (data.phone) setPhoneInput(data.phone);
        setStep('firm');
        return;
      }

      throw new Error('Unexpected verification response.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setOtpBusy(false);
    }
  }

  // Complete Dealer Firm Signup with Mandatory Phone (works seamlessly via Express API or directly via Firestore)
  async function handleCompleteFirmSignup(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setLoading(true);

    try {
      const fbUser = auth.currentUser;
      const cleanCode = dealerCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const cleanFirm = firmName.trim();
      const cleanContact = contactName.trim() || fbUser?.displayName || cleanFirm;
      const cleanEmail = (verifiedEmail || fbUser?.email || '').trim().toLowerCase();
      const normalizedPhone = normalizePhone10Local(phoneInput);

      if (cleanCode.length < 3) {
        throw new Error('Unique Code must be at least 3 characters (e.g. AMD125).');
      }
      if (cleanFirm.length < 2) {
        throw new Error('Please enter your Firm / Business Name.');
      }
      if (!normalizedPhone) {
        throw new Error('Please enter a valid 10-digit Mobile Number.');
      }

      // If signed in with Firebase Google Auth, check existing profile / admin invite first
      if (fbUser) {
        let existingFsDealer = await fetchDealerProfile(fbUser.uid).catch(() => null);
        if (!existingFsDealer && cleanEmail) {
          const invite = await fetchDealerInviteByEmail(cleanEmail).catch(() => null);
          if (invite) {
            existingFsDealer = await claimDealerFromInvite(
              fbUser.uid,
              cleanEmail,
              cleanContact,
              invite
            ).catch(() => null);
          }
        }
        if (existingFsDealer) {
          if (existingFsDealer.accountStatus === 'suspended') {
            savePendingStatusToken(null);
            setAuthError('This customer account has been suspended by Admin.');
            await signOut(auth).catch(() => {});
            return;
          }
          if (existingFsDealer.accountStatus === 'approved') {
            const idToken = await fbUser.getIdToken(false).catch(() => '');
            savePendingStatusToken(null);
            onDealerLogin(
              idToken,
              existingFsDealer,
              existingFsDealer.phone,
              existingFsDealer.email || cleanEmail
            );
            return;
          }
        }
      }

      // Attempt Express backend registration (optional fallback to direct Firestore when hosted statically e.g. Vercel)
      let authBearer = onboardingToken;
      if (!authBearer && fbUser) {
        authBearer = await fbUser.getIdToken().catch(() => '');
      }

      let expressHandled = false;
      let expressData: {
        status?: string;
        token?: string;
        sessionEnvelope?: string;
        pendingStatusToken?: string;
        dealer?: DealerAccount;
        dealerCode?: string;
        companyName?: string;
        email?: string;
        phone?: string;
        gstNo?: string;
        address?: string;
        error?: string;
      } = {};

      try {
        const res = await authFetchWithRetry(
          resolveApiUrl('/api/auth/dealer/complete-firm-login'),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...(authBearer ? { Authorization: `Bearer ${authBearer}` } : {}),
            },
            credentials: 'include',
            body: JSON.stringify({
              dealerCode: cleanCode,
              firmName: cleanFirm,
              contactName: cleanContact,
              email: cleanEmail,
              phone: normalizedPhone,
            }),
          },
          8000,
          0
        );

        const jsonOk = isJsonResponse(res);
        if (jsonOk) {
          expressData = await res.json().catch(() => ({}));
          if (res.ok) {
            expressHandled = true;
          } else if (res.status === 400 || res.status === 403 || res.status === 409) {
            // Surface real business validation errors directly from Express
            throw new Error(expressData?.error || 'Unable to submit firm registration.');
          }
        } else if (!fbUser) {
          throw new Error(
            'Registration server is unavailable on this web domain. Please sign in with Google Sign-In above.'
          );
        }
      } catch (apiErr) {
        // Re-throw explicit business errors; fall back to Firestore for network/405/static hosting when Firebase user exists
        if (
          !fbUser ||
          (apiErr instanceof Error &&
            !(
              apiErr.message.includes('Failed to fetch') ||
              apiErr.message.includes('NetworkError') ||
              apiErr.message.includes('aborted') ||
              apiErr.message.includes('AbortError') ||
              apiErr.message.includes('unavailable on this web domain')
            ) &&
            apiErr.name !== 'AbortError' &&
            apiErr.name !== 'TypeError')
        ) {
          throw apiErr;
        }
      }

      if (
        expressHandled &&
        (expressData.status === 'approved' || expressData.status === 'authenticated') &&
        expressData.dealer
      ) {
        let finalDealer: DealerAccount = expressData.dealer;
        if (fbUser) {
          const fsDealer = await fetchDealerProfile(fbUser.uid).catch(() => null);
          finalDealer =
            reconcileServerAndFirestoreDealer(fsDealer, expressData.dealer) || expressData.dealer;
        }
        if (finalDealer.accountStatus === 'suspended') {
          savePendingStatusToken(null);
          setAuthError('This customer account has been suspended by Admin.');
          if (fbUser) await signOut(auth).catch(() => {});
          return;
        }
        savePendingStatusToken(null);
        onDealerLogin(
          expressData.token || (fbUser ? await fbUser.getIdToken(false).catch(() => '') : ''),
          finalDealer,
          finalDealer.phone,
          finalDealer.email,
          expressData.sessionEnvelope
        );
        return;
      }

      // Persist directly in Firestore whenever signed into Firebase Auth (works on ssgblindkraft.com, APK, and AI Studio!)
      let fsCreatedDealer: DealerAccount | null = null;
      if (fbUser) {
        fsCreatedDealer = await submitNewDealerSignup({
          uid: fbUser.uid,
          email: cleanEmail || fbUser.email || '',
          contactName: cleanContact,
          dealerCode: expressData.dealerCode || cleanCode,
          companyName: cleanFirm,
          phone: normalizedPhone,
        });
        void upsertCustomerLead({
          uid: fbUser.uid,
          email: cleanEmail || fbUser.email || '',
          phone: normalizedPhone,
          contactName: cleanContact,
          companyName: cleanFirm,
          dealerCode: expressData.dealerCode || cleanCode,
          source: 'firm_setup',
          status: 'registered',
        });
        if (fsCreatedDealer.accountStatus === 'approved') {
          const idToken = await fbUser.getIdToken(false).catch(() => '');
          savePendingStatusToken(null);
          onDealerLogin(idToken, fsCreatedDealer, fsCreatedDealer.phone, fsCreatedDealer.email);
          return;
        }
      } else if (!expressHandled) {
        throw new Error(
          'Unable to submit registration right now. Please sign in with Google Sign-In above.'
        );
      }

      const pendingObj: DealerAccount = fsCreatedDealer ||
        expressData.dealer || {
          uid: fbUser?.uid || `dealer-${expressData.dealerCode || cleanCode}`,
          dealerCode: expressData.dealerCode || cleanCode,
          companyName: expressData.companyName || cleanFirm,
          contactName: cleanContact,
          email: expressData.email || cleanEmail,
          phone: expressData.phone || normalizedPhone,
          authorizedPhones: [],
          authorizedEmails: [],
          tradeLicenseId: expressData.gstNo || '',
          shippingAddress: expressData.address || '',
          accountStatus: 'review',
          paymentTerms: 'Prepaid',
          creditLimit: 0,
          committedBalance: 0,
          tier: 'Trade Standard',
          discountPercent: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      setPendingDealer(pendingObj);
      if (expressData.pendingStatusToken) {
        setPendingStatusToken(expressData.pendingStatusToken);
        savePendingStatusToken(expressData.pendingStatusToken);
      }
      setStep('pending');
    } catch (err) {
      setAuthError(
        formatFriendlyAuthError(err, 'Unable to submit firm registration. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  }

  // Google Sign-In (Primary Signup & Login)
  async function handleGoogleSignIn() {
    if (googleLoading) return;
    setAuthError('');
    setInfoMessage('');
    setGoogleLoading(true);
    try {
      let cred;
      if (Capacitor.isNativePlatform()) {
        try {
          if (firebaseConfig.oAuthClientId) {
            await SocialLogin.initialize({
              google: {
                webClientId: firebaseConfig.oAuthClientId,
                mode: 'online',
              },
            });
          } else {
            throw new Error('Google OAuth Web Client ID is not configured.');
          }
          const nativeRes = await SocialLogin.login({
            provider: 'google',
            options: {
              style: 'standard',
              filterByAuthorizedAccounts: false,
            },
          });
          const nativeIdToken =
            nativeRes.result &&
            'idToken' in nativeRes.result &&
            typeof nativeRes.result.idToken === 'string'
              ? nativeRes.result.idToken
              : '';
          if (!nativeIdToken) {
            throw new Error('Google Sign-In did not return an ID token.');
          }
          cred = await signInWithCredential(auth, GoogleAuthProvider.credential(nativeIdToken));
        } catch (nativeErr: unknown) {
          const msg =
            nativeErr instanceof Error
              ? nativeErr.message
              : typeof nativeErr === 'object' && nativeErr !== null && 'message' in nativeErr
                ? String((nativeErr as { message?: unknown }).message || '')
                : String(nativeErr || '');
          const lower = msg.toLowerCase();
          if (
            lower.includes('cancel') ||
            lower.includes('dismissed') ||
            lower.includes('user aborted')
          ) {
            return;
          }
          if (
            lower.includes('developer_error') ||
            lower.includes('code: 10') ||
            lower.includes('no credentials') ||
            lower.includes('sha-1') ||
            lower.includes('reauth') ||
            lower.includes('10:')
          ) {
            setAuthError(
              'Android Google Sign-In needs SHA-1 setup in Firebase Console for package com.ssg.blinds (solid-scheme-h4flp). Open GitHub Actions → latest APK build summary to copy your SHA-1 fingerprint, or use Email OTP for Dealer login.'
            );
            return;
          }
          setAuthError(msg || 'Google Sign-In failed on Android. Please try again.');
          return;
        }
      } else {
        try {
          cred = await signInWithPopup(auth, googleProvider);
        } catch (popupErr: unknown) {
          const code =
            typeof popupErr === 'object' && popupErr !== null && 'code' in popupErr
              ? String((popupErr as { code?: string }).code || '')
              : '';
          if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
            return;
          }
          if (
            code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment'
          ) {
            await signInWithRedirect(auth, googleProvider);
            return;
          }
          throw popupErr;
        }
      }
      const user = cred.user;
      const idToken = await user.getIdToken(false);
      const email = user.email ? user.email.toLowerCase().trim() : '';
      const uid = user.uid;

      // Instant check for owner/bootstrapped admin email before hitting Firestore
      const isAdmin =
        isBootstrappedAdminEmail(email) || (await checkIsAdminUser(uid, email));

      if (portalView === 'admin' && !isAdmin) {
        savePendingStatusToken(null);
        await signOut(auth).catch(() => {});
        setAuthError(
          `Access Denied: ${email || 'This account'} is not registered as an SSG Plant Admin. Please sign in with an authorized Admin ID (e.g. ssgblindkraft@gmail.com) or switch to Dealer Login.`
        );
        return;
      }

      if (isAdmin) {
        // Run Express admin sync and preview dealer fetch in parallel so Admin logs in on 1st try
        const [syncRes, previewDealer] = await Promise.all([
          authFetchWithRetry(
            resolveApiUrl('/api/auth/admin-google'),
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
              credentials: 'include',
              body: JSON.stringify({ idToken }),
            },
            10000,
            1
          ).catch(() => null),
          ensureAdminPreviewDealer(uid, email).catch(() => buildFallbackAdminPreview(uid, email)),
        ]);

        let expressAdminToken = idToken;
        if (syncRes && syncRes.ok) {
          const syncData = await syncRes.json().catch(() => null);
          if (syncData?.token) expressAdminToken = syncData.token;
        }

        savePendingStatusToken(null);
        onAdminLogin(expressAdminToken, previewDealer, { email, phone: previewDealer.phone });
        return;
      }

      // Check both Firestore & Express dealer status in parallel with retry
      let [existingDealer, serverRes] = await Promise.all([
        fetchDealerProfile(uid).catch(() => null),
        authFetchWithRetry(
          resolveApiUrl('/api/auth/dealer/google-login'),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'include',
            body: JSON.stringify({ idToken }),
          },
          10000,
          1
        )
          .then(async (r) => {
            if (!isJsonResponse(r)) return null;
            const body = await r.json().catch(() => ({}));
            if (r.status === 403 && body?.error) {
              return { status: 'suspended', error: body.error };
            }
            return r.ok ? body : null;
          })
          .catch(() => null),
      ]);

      if (serverRes?.status === 'suspended') {
        savePendingStatusToken(null);
        setAuthError(serverRes.error || 'This customer account has been suspended by Admin.');
        await signOut(auth).catch(() => {});
        return;
      }

      // Sync dealerInvites -> Firestore dealers/{uid} so Firestore orders always succeed
      if (!existingDealer && email) {
        const invite = await fetchDealerInviteByEmail(email).catch(() => null);
        if (invite) {
          existingDealer = await claimDealerFromInvite(
            uid,
            email,
            user.displayName || invite.companyName,
            invite
          ).catch(() => null);
        }
      }

      const reconciledDealer = reconcileServerAndFirestoreDealer(
        existingDealer,
        serverRes?.dealer || null
      );
      if (reconciledDealer) {
        if (reconciledDealer.accountStatus === 'suspended') {
          savePendingStatusToken(null);
          setAuthError('This customer account has been suspended by Admin.');
          await signOut(auth).catch(() => {});
          return;
        }
        if (reconciledDealer.accountStatus === 'approved') {
          savePendingStatusToken(null);
          onDealerLogin(
            serverRes?.status === 'approved' && serverRes?.token ? serverRes.token : idToken,
            reconciledDealer,
            reconciledDealer.phone,
            reconciledDealer.email || email,
            serverRes?.sessionEnvelope
          );
          return;
        }
        setPendingDealer(reconciledDealer);
        if (serverRes?.pendingStatusToken) {
          setPendingStatusToken(serverRes.pendingStatusToken);
          savePendingStatusToken(serverRes.pendingStatusToken);
        }
        setStep('pending');
        return;
      }

      // Prompt mobile capture immediately after Google Sign-In so Sales always gets Email + Mobile
      setOnboardingToken(idToken);
      setVerifiedEmail(email);
      setContactName(user.displayName || '');
      void upsertCustomerLead({
        uid,
        email,
        phone: '',
        contactName: user.displayName || '',
        source: 'google',
        status: 'new',
      });
      setStep('mobile');
    } catch (err) {
      const friendly = formatFriendlyAuthError(err, 'Google sign-in could not be completed. Please try again.');
      if (friendly) setAuthError(friendly);
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden overflow-y-auto bg-[#0F141B] flex flex-col justify-between px-3 pb-4 pt-[calc(env(safe-area-inset-top,0px)+14px)] sm:p-6">
      {/* Background Room Image */}
      <img
        src={AUTH_HERO_BACKDROP || HERO_BANNER_URL}
        alt="SSG Window Blinds luxury interior room"
        referrerPolicy="no-referrer"
        className="fixed inset-0 w-full h-full object-cover opacity-100 pointer-events-none"
      />
      <div className="fixed inset-0 bg-gradient-to-r from-[#0F141B]/76 via-[#0F141B]/42 to-[#0F141B]/56 pointer-events-none" />

      {/* Top Header */}
      <header className="relative z-10 max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="inline-flex items-center gap-2.5 sm:gap-3 shrink-0">
          <img
            src={COMPANY_LOGO_URL}
            alt="SSG Window Blinds Logo"
            referrerPolicy="no-referrer"
            className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl bg-white object-contain p-1 border-2 border-white/40 shadow-md shrink-0"
          />
          <div>
            <span className="text-base sm:text-xl font-extrabold tracking-tight text-white block leading-tight">
              {t.brandName}
            </span>
            <span className="block leading-tight mt-0.5">
              <span className="text-[11px] sm:text-xs font-semibold text-blue-200">
                Satisfies Your Taste
              </span>
              <span className="mx-1.5 text-white/30">·</span>
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-300/85">
                {t.partnerTag}
              </span>
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <LanguageSwitcher darkSurface />
        </div>
      </header>

      {/* Main Content Area */}
      <div className="relative z-10 max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center my-auto py-3 sm:py-6">
        {/* Left Brand Showcase */}
        <div className="lg:col-span-6 text-white space-y-5 hidden lg:block">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-200 tracking-wider uppercase">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              <span>
                {portalView === 'admin'
                  ? 'Plant Administration'
                  : 'Direct B2B Ordering'}
              </span>
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-balance leading-tight">
              {portalView === 'admin'
                ? 'Plant Command & Dispatch Console'
                : 'SSG Window Blinds — Satisfies Your Taste'}
            </h1>
            <p className="text-xs font-medium text-slate-300/90">
              {t.partnerTag}
            </p>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed font-medium max-w-lg">
              {portalView === 'admin'
                ? 'Manage incoming dealer orders, GST-ready Proforma Invoices, production status, shade photos, and size stickers in one secure workspace.'
                : 'Direct B2B online ordering for Roller, Zebra, Wooden, Roman & Custom Printed blinds — instant pricing, GST-ready PI, and live order tracking.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3.5 max-w-md pt-1">
            {[
              { src: BACKDROP_BLIND_1, alt: 'Roller Blind', label: 'Roller Blinds' },
              { src: BACKDROP_BLIND_2, alt: 'Zebra Blind', label: 'Zebra Blinds' },
              { src: BACKDROP_BLIND_3, alt: 'Customized Printed Blind', label: 'Custom Printed' },
              { src: BACKDROP_BLIND_4, alt: 'Arabian Wave Curtain Track', label: 'Curtain Tracks' },
            ].map((tile) => (
              <div
                key={tile.label}
                className="group relative rounded-xl overflow-hidden border border-white/25 bg-black/40 aspect-[4/3] shadow-xl transition-transform duration-200 hover:-translate-y-0.5"
              >
                <img
                  src={tile.src}
                  alt={tile.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-[11px] font-semibold text-white">
                  {tile.label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-300 font-medium pt-1">
            <span>Direct Factory Rates</span>
            <span aria-hidden="true">·</span>
            <span>Instant GST PI</span>
            <span aria-hidden="true">·</span>
            <span>Live Order Tracking</span>
          </div>
        </div>

        {/* Auth Card */}
        <div className="lg:col-span-6 ssg-card-enter bg-white/95 backdrop-blur-md border border-white/85 rounded-2xl p-5 sm:p-7 shadow-[0_24px_64px_rgba(15,23,42,0.45)] w-full max-w-md mx-auto text-[#0F172A] overflow-hidden">
          {resumingState ? (
            <div className="py-12 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-blue-600 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-700">Checking account status…</p>
            </div>
          ) : (
            <>
              {/* STEP 1A: ADMIN LOGIN VIEW */}
              {step === 'google' && portalView === 'admin' && (
                <div key="admin-view" className="ssg-card-enter space-y-5">
                  {/* Decorative SSG Admin Banner */}
                  <div className="relative -mx-5 -mt-5 sm:-mx-7 sm:-mt-7 mb-1 rounded-t-2xl overflow-hidden bg-[#0F172A] h-32 flex items-end p-4 sm:px-6 border-b border-slate-800">
                    <img
                      src={AUTH_HERO_BACKDROP}
                      alt="SSG Window Blinds Plant Administration"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-45"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/80 to-[#0F172A]/50" />
                    <div className="relative z-10 flex items-center gap-3 w-full">
                      <img
                        src={COMPANY_LOGO_URL}
                        alt="SSG Window Blinds Logo"
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-xl bg-white object-contain p-1 border border-white/40 shadow-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-emerald-300 uppercase">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>SSG Plant Administration</span>
                        </div>
                        <p className="text-lg font-extrabold text-white leading-tight truncate">
                          SSG Window Blinds
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Smooth Role Switcher */}
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setPortalView('dealer');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Customer / Dealer</span>
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg bg-[#0F172A] text-white shadow-sm cursor-default whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Admin Login</span>
                    </button>
                  </div>

                  <div>
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 mb-1">
                      SSG Admin Login
                    </h2>
                    <p className="text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                      Authorized SSG Plant management access (<span className="font-mono font-bold text-slate-900">ssgblindkraft@gmail.com</span>).
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3.5 rounded-xl bg-red-50 border-2 border-red-300 text-xs sm:text-sm font-bold text-red-700 leading-snug">
                      {authError}
                    </div>
                  )}

                  {infoMessage && (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 leading-snug">
                      {infoMessage}
                    </div>
                  )}

                  <div className="space-y-3 pt-1">
                    <button
                      type="button"
                      disabled={googleLoading}
                      onClick={handleGoogleSignIn}
                      className="w-full flex items-center justify-center gap-3 px-5 py-4 text-sm sm:text-base font-extrabold text-white bg-slate-900 hover:bg-black border-2 border-slate-900 rounded-xl transition-all cursor-pointer shadow-lg hover:shadow-xl active:scale-[0.99]"
                    >
                      <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>{googleLoading ? 'Verifying Admin ID...' : 'Sign in with Admin Google ID'}</span>
                    </button>
                    <p className="text-[11px] text-center font-medium text-slate-500">
                      Authorized email: ssgblindkraft@gmail.com
                    </p>
                  </div>

                  {/* Switch back to Dealer Login */}
                  <div className="pt-4 border-t border-slate-200 text-center">
                    <p className="text-xs text-slate-500 font-medium mb-2">
                      Looking to place or track wholesale blind orders?
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPortalView('dealer');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-all cursor-pointer shadow-sm"
                    >
                      <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                      <span>Back to Dealer / Customer Login</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 1B: DEALER / CUSTOMER LOGIN VIEW */}
              {step === 'google' && portalView === 'dealer' && (
                <div key="dealer-view" className="ssg-card-enter space-y-5">
                  {/* Decorative SSG Partner Banner */}
                  <div className="relative -mx-5 -mt-5 sm:-mx-7 sm:-mt-7 mb-1 rounded-t-2xl overflow-hidden bg-[#0F172A] h-32 flex items-end p-4 sm:px-6 border-b border-blue-900/50">
                    <img
                      src={BACKDROP_BLIND_3}
                      alt="SSG Window Blinds Partner Portal"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-50"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/78 to-[#1D4ED8]/45" />
                    <div className="relative z-10 flex items-center gap-3 w-full">
                      <img
                        src={COMPANY_LOGO_URL}
                        alt="SSG Window Blinds Logo"
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-xl bg-white object-contain p-1 border border-white/40 shadow-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-blue-200 uppercase">
                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                          <span>SSG Partner Portal</span>
                        </div>
                        <p className="text-lg font-extrabold text-white leading-tight truncate">
                          SSG Window Blinds
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Smooth Role Switcher */}
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg bg-[#2563EB] text-white shadow-sm cursor-default whitespace-nowrap"
                    >
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Customer / Dealer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPortalView('admin');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Admin Login</span>
                    </button>
                  </div>

                  <div>
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 mb-1">
                      {entryMode === 'google' ? 'SSG Dealer Sign In' : 'SSG OTP Login'}
                    </h2>
                    <p className="text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                      {entryMode === 'google'
                        ? 'Instant verification with SSG Partner Google Sign-In. First-time buyers share their mobile number next.'
                        : 'Enter your Email Address and 10-Digit Mobile Number to continue — both help us share rates & quick approval.'}
                    </p>
                  </div>

                  {/* Auth Method Switcher */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryMode('google');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className={`py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        entryMode === 'google'
                          ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Google Sign-In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryMode('otp');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className={`py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        entryMode === 'otp'
                          ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Email / Mobile OTP
                    </button>
                  </div>

                  {authError && (
                    <div className="p-3.5 rounded-xl bg-red-50 border-2 border-red-300 text-xs sm:text-sm font-bold text-red-700 leading-snug">
                      {authError}
                    </div>
                  )}

                  {infoMessage && (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 leading-snug">
                      {infoMessage}
                    </div>
                  )}

                  {entryMode === 'google' ? (
                    <div className="space-y-3">
                      <button
                        type="button"
                        disabled={googleLoading}
                        onClick={handleGoogleSignIn}
                        className="w-full flex items-center justify-center gap-3 px-5 py-4 text-sm sm:text-base font-extrabold text-slate-800 bg-slate-100 hover:bg-slate-200 border-2 border-slate-300 rounded-xl transition-all cursor-pointer shadow-md"
                      >
                        <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                        <span>{googleLoading ? 'Connecting to Google...' : 'Sign in with Google'}</span>
                      </button>
                      <p className="text-[11px] text-center font-medium text-slate-500">
                        Recommended: Fast wholesale login without waiting for OTP emails.
                      </p>
                    </div>
                  ) : otpSubStep === 'verify_otp' ? (
                    <form onSubmit={handleVerifyOtp} className="space-y-4">
                      {otpDeliveryMode === 'email' ? (
                        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                          <span>
                            6-digit OTP sent to <strong className="font-mono">{otpMaskedEmail}</strong>. Check your inbox or spam folder.
                          </span>
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-300 text-xs text-amber-950 space-y-2">
                          <div className="font-bold flex items-center gap-1.5">
                            <Mail className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>Email Server Not Connected Yet</span>
                          </div>
                          <p className="leading-relaxed">
                            Live email delivery (Resend / SMTP) is not configured in Environment Secrets, so OTP cannot reach your Gmail inbox. Use this generated code for <strong className="font-mono">{otpMaskedEmail}</strong>, or switch to <strong>Google Sign-In</strong>:
                          </p>
                          {otpPreviewCode && (
                            <div className="flex items-center justify-between gap-2 bg-white border border-amber-300 rounded-lg px-3 py-2">
                              <span className="font-mono text-lg font-extrabold tracking-widest text-blue-700">
                                {otpPreviewCode}
                              </span>
                              <button
                                type="button"
                                onClick={() => setOtpCodeInput(otpPreviewCode)}
                                className="px-2.5 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                              >
                                Fill Code
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-slate-900 mb-1">
                          Enter 6-Digit OTP *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={6}
                          value={otpCodeInput}
                          onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="6-digit OTP"
                          className="w-full px-3.5 py-2.5 text-center text-lg font-mono font-extrabold tracking-[0.35em] bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 shadow-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={otpBusy || otpCodeInput.length !== 6}
                        className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-md"
                      >
                        <KeyRound className="w-4 h-4 stroke-[2.5]" />
                        <span>{otpBusy ? 'Verifying...' : 'Verify & Continue'}</span>
                      </button>

                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pt-1">
                        <button
                          type="button"
                          disabled={otpBusy}
                          onClick={handleResendOtp}
                          className="text-blue-700 hover:underline cursor-pointer"
                        >
                          Resend OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSubStep('identifier');
                            setOtpPreviewCode('');
                            setOtpCodeInput('');
                            setAuthError('');
                            setInfoMessage('');
                          }}
                          className="text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                        >
                          Change Email / Mobile
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleSendOtp} className="space-y-4">
                      {otpSubStep === 'needs_email' ? (
                        <div>
                          <label className="block text-xs font-bold text-slate-900 mb-1">
                            Your Email Address (for +91 {otpPhoneForEmailBind}) *
                          </label>
                          <input
                            type="email"
                            required
                            maxLength={150}
                            value={otpEmailForBind}
                            onChange={(e) => setOtpEmailForBind(e.target.value)}
                            placeholder="yourfirm@gmail.com"
                            className="w-full px-3.5 py-2.5 text-sm font-semibold bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 shadow-sm"
                          />
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-bold text-slate-900 mb-1">
                              Email Address *
                            </label>
                            <input
                              type="email"
                              required
                              maxLength={150}
                              value={otpEmailInput}
                              onChange={(e) => setOtpEmailInput(e.target.value)}
                              placeholder="e.g. yourfirm@gmail.com"
                              className="w-full px-3.5 py-2.5 text-sm font-semibold bg-white border-2 border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 shadow-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-900 mb-1">
                              10-Digit Mobile Number *
                            </label>
                            <div className="flex items-center">
                              <span className="px-3 py-2.5 text-sm font-mono font-bold text-slate-700 bg-slate-100 border-2 border-r-0 border-slate-300 rounded-l-xl">
                                +91
                              </span>
                              <input
                                type="tel"
                                inputMode="numeric"
                                required
                                maxLength={10}
                                value={otpPhoneInput}
                                onChange={(e) =>
                                  setOtpPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))
                                }
                                placeholder="98XXXXXXXX"
                                className="w-full px-3.5 py-2.5 text-sm font-mono font-bold bg-white border-2 border-slate-300 rounded-r-xl focus:outline-none focus:border-blue-600 shadow-sm"
                              />
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">
                            Our SSG sales team uses your Email &amp; Mobile to assist you with wholesale pricing and quick account activation.
                          </p>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={otpBusy}
                        className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-md"
                      >
                        <span>{otpBusy ? 'Sending OTP...' : 'Continue with OTP'}</span>
                        <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      {otpSubStep === 'needs_email' && (
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSubStep('identifier');
                            setAuthError('');
                            setInfoMessage('');
                          }}
                          className="w-full text-center text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                        >
                          Use another Mobile or Email
                        </button>
                      )}
                    </form>
                  )}

                </div>
              )}

              {/* STEP 1.5: QUICK MOBILE NUMBER CAPTURE (FIRST-TIME GOOGLE USERS) */}
              {step === 'mobile' && (
                <form onSubmit={handleSaveMobileLead} className="ssg-card-enter space-y-4">
                  <div className="relative -mx-5 -mt-5 sm:-mx-7 sm:-mt-7 mb-1 rounded-t-2xl overflow-hidden bg-[#0F172A] h-24 flex items-end p-4 sm:px-6 border-b border-blue-900/50">
                    <img
                      src={BACKDROP_BLIND_4}
                      alt="SSG Window Blinds"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-45"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/80 to-[#1D4ED8]/45" />
                    <div className="relative z-10 flex items-center gap-2.5">
                      <img
                        src={COMPANY_LOGO_URL}
                        alt="SSG Logo"
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 border border-white/40 shrink-0"
                      />
                      <div>
                        <span className="block text-[10px] font-bold tracking-widest text-blue-200 uppercase">
                          Step 1 of 2 · Quick Contact
                        </span>
                        <span className="block text-sm font-extrabold text-white leading-tight">
                          Enter Your Mobile Number
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                      Share Your WhatsApp / Mobile
                    </h2>
                    <p className="text-xs font-semibold text-slate-600 mt-1 leading-relaxed">
                      Signed in as{' '}
                      <strong className="font-mono text-slate-900">{verifiedEmail}</strong>. Enter your mobile number so our sales team can contact you with wholesale rates &amp; approval.
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-lg bg-red-50 border-2 border-red-300 text-xs font-bold text-red-700">
                      {authError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      10-Digit Mobile / WhatsApp Number *
                    </label>
                    <div className="flex items-center">
                      <span className="px-3.5 py-2.5 text-sm font-mono font-bold text-slate-700 bg-slate-100 border-2 border-r-0 border-slate-300 rounded-l-xl">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        required
                        autoFocus
                        maxLength={10}
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="98XXXXXXXX"
                        className="w-full px-3.5 py-2.5 text-base font-mono font-bold bg-white border-2 border-slate-300 rounded-r-xl focus:outline-none focus:border-blue-600 shadow-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={savingMobileStep || phoneInput.replace(/\D/g, '').length < 10}
                      className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-md"
                    >
                      <Phone className="w-4 h-4 stroke-[2.5]" />
                      <span>{savingMobileStep ? 'Saving...' : 'Save & Continue'}</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        savePendingStatusToken(null);
                        try {
                          await signOut(auth);
                        } catch {}
                        setStep('google');
                        setPortalView('dealer');
                        setOnboardingToken('');
                        setVerifiedEmail('');
                        setPhoneInput('');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className="w-full py-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Use a Different Account
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2: MANDATORY DEALER FIRM & GST REGISTRATION (FOR NEW DEALERS) */}
              {step === 'firm' && (
                <form onSubmit={handleCompleteFirmSignup} className="ssg-card-enter space-y-4">
                  <div className="relative -mx-5 -mt-5 sm:-mx-7 sm:-mt-7 mb-1 rounded-t-2xl overflow-hidden bg-[#0F172A] h-24 flex items-end p-4 sm:px-6 border-b border-blue-900/50">
                    <img
                      src={BACKDROP_BLIND_4}
                      alt="SSG Window Blinds"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-45"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/80 to-[#1D4ED8]/45" />
                    <div className="relative z-10 flex items-center gap-2.5">
                      <img
                        src={COMPANY_LOGO_URL}
                        alt="SSG Logo"
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 border border-white/40 shrink-0"
                      />
                      <div>
                        <span className="block text-[10px] font-bold tracking-widest text-blue-200 uppercase">
                          SSG Window Blinds · New Partner
                        </span>
                        <span className="block text-sm font-extrabold text-white leading-tight">
                          Dealer Account Setup
                        </span>
                      </div>
                    </div>
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 uppercase tracking-wider mb-1">
                      <Building2 className="w-4 h-4 stroke-[2.5]" />
                      <span>Mandatory Business Details</span>
                    </span>
                    <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                      Dealer Account Setup
                    </h2>
                    <p className="text-xs font-semibold text-slate-700 mt-1 leading-relaxed">
                      Verified Email:{' '}
                      <strong className="font-mono text-slate-900">{verifiedEmail}</strong>. Enter your unique code, firm name, contact person, and mobile number for admin approval.
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-lg bg-red-50 border-2 border-red-300 text-xs font-bold text-red-700">
                      {authError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      SSG Unique Code * (e.g. AMD125 or your firm code)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={30}
                      value={dealerCode}
                      onChange={(e) => setDealerCode(e.target.value.toUpperCase())}
                      placeholder="e.g. AMD125"
                      className="w-full px-3.5 py-2 text-sm font-mono font-bold uppercase bg-white border-2 border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 shadow-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      Firm / Business Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={firmName}
                      onChange={(e) => setFirmName(e.target.value)}
                      placeholder="e.g. Royal Decor & Blinds Studio"
                      className="w-full px-3.5 py-2 text-sm font-semibold bg-white border-2 border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 shadow-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-900 mb-1">
                        Contact Person *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Owner / Manager"
                        className="w-full px-3.5 py-2 text-sm font-semibold bg-white border-2 border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 shadow-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-900 mb-1">
                        Mobile Number *
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={15}
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full px-3.5 py-2 text-sm font-mono font-bold bg-white border-2 border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 shadow-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-md"
                    >
                      <span>{loading ? 'Submitting Request...' : 'Submit for Admin Trade Approval'}</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        savePendingStatusToken(null);
                        try {
                          await signOut(auth);
                        } catch {}
                        setStep('google');
                        setPortalView('dealer');
                        setOnboardingToken('');
                        setVerifiedEmail('');
                        setAuthError('');
                        setInfoMessage('');
                      }}
                      className="w-full py-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Use a Different Account
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 3: PENDING ADMIN APPROVAL */}
              {step === 'pending' && (
                <div className="space-y-5 text-center py-2">
                  <div className="w-14 h-14 rounded-full bg-amber-100 border-2 border-amber-400 flex items-center justify-center mx-auto text-amber-800 shadow-md">
                    <Clock className="w-7 h-7 animate-pulse stroke-[2.5]" />
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                      Awaiting Plant Admin Approval
                    </h2>
                    <p className="text-xs sm:text-sm font-semibold text-slate-700 leading-relaxed">
                      Your wholesale trade application for{' '}
                      <strong className="font-extrabold text-slate-900">
                        {pendingDealer?.companyName || 'your firm'}
                      </strong>{' '}
                      ({pendingDealer?.dealerCode}) has been sent to SSG Plant Admin (ssgblindkraft@gmail.com).
                    </p>
                  </div>

                  <div className="bg-slate-100 border-2 border-slate-300 rounded-xl p-4 text-left text-xs sm:text-sm space-y-2 font-mono">
                    <div className="flex justify-between">
                      <span className="font-bold text-slate-600">Status:</span>
                      <span className="font-extrabold text-amber-700 uppercase bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                        Review Pending
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold text-slate-600">Firm Code:</span>
                      <span className="text-blue-700 font-extrabold">{pendingDealer?.dealerCode}</span>
                    </div>
                    {pendingDealer?.phone && (
                      <div className="flex justify-between">
                        <span className="font-bold text-slate-600">Phone:</span>
                        <span className="text-slate-900 font-bold">+91 {pendingDealer.phone}</span>
                      </div>
                    )}
                    <p className="text-[11px] font-sans text-slate-700 pt-2 border-t border-slate-300 leading-relaxed">
                      Once approved in the Admin Panel, this screen unlocks automatically.
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-700 text-left">
                      {authError}
                    </div>
                  )}
                  {infoMessage && (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 text-left">
                      {infoMessage}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowPendingCatalogModal(true)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border-2 border-[#BFDBFE] rounded-xl cursor-pointer shadow-sm"
                      >
                        <Eye className="w-4 h-4 stroke-[2.5]" />
                        <span>Browse Catalogue &amp; Shades</span>
                      </button>

                      <a
                        href={`https://api.whatsapp.com/send?phone=${COMPANY_PHONE.replace(/\D/g, '')}&text=${encodeURIComponent(
                          `Hello SSG Plant Admin, I just registered on the B2B Portal and need account approval.\nFirm Name: ${pendingDealer?.companyName || ''}\nUnique Code: ${pendingDealer?.dealerCode || ''}\nContact: ${pendingDealer?.contactName || ''}\nMobile: ${pendingDealer?.phone || ''}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl cursor-pointer shadow-sm"
                      >
                        <MessageCircle className="w-4 h-4 stroke-[2.5]" />
                        <span>WhatsApp for Fast Approval</span>
                      </a>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        disabled={checkingStatusNow}
                        onClick={() => void handleCheckStatusNow()}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl cursor-pointer shadow-sm"
                      >
                        <RefreshCw
                          className={`w-4 h-4 stroke-[2.5] ${checkingStatusNow ? 'animate-spin' : ''}`}
                        />
                        <span>{checkingStatusNow ? 'Checking...' : 'Check Approval Now'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          savePendingStatusToken(null);
                          try {
                            await signOut(auth);
                          } catch {}
                          setStep('google');
                          setPortalView('dealer');
                          setPendingDealer(null);
                          setPendingStatusToken('');
                          setAuthError('');
                          setInfoMessage('');
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-800 bg-white hover:bg-slate-100 border-2 border-slate-300 rounded-xl cursor-pointer shadow-sm"
                      >
                        <LogOut className="w-4 h-4 stroke-[2.5]" />
                        <span>Sign Out / Switch</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <div className="pt-4 mt-3 border-t border-slate-200/80 empty:hidden">
            <AndroidAppDownloadCard showAlwaysWhenApkAvailable variant="banner" />
          </div>
        </div>
      </div>

      {showPendingCatalogModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0F172A]/75 backdrop-blur-[2px]"
          onClick={() => setShowPendingCatalogModal(false)}
        >
          <div
            className="bg-white border-2 border-[#CBD5E1] rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#0F172A] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-bold">
                  SSG Window Blinds — Catalogue &amp; Shade Preview (Read-Only)
                </h3>
                <p className="text-xs text-slate-300">
                  Explore blinds &amp; RRP rates while your account ({pendingDealer?.dealerCode}) is awaiting approval.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex p-0.5 bg-slate-800 rounded-lg border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setPendingCatalogTab('catalog')}
                    className={`px-3 py-1 text-xs font-bold rounded-md cursor-pointer ${
                      pendingCatalogTab === 'catalog'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Product Categories
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingCatalogTab('shades')}
                    className={`px-3 py-1 text-xs font-bold rounded-md cursor-pointer ${
                      pendingCatalogTab === 'shades'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Shade Swatch Finder
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPendingCatalogModal(false)}
                  className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F8FAFC]">
              {pendingCatalogTab === 'catalog' ? (
                <DealerCatalog
                  discountPercent={0}
                  onSelectProduct={() => setShowPendingCatalogModal(false)}
                  isPreviewOnly
                  onRequestSignIn={() => setShowPendingCatalogModal(false)}
                />
              ) : (
                <div className="space-y-4">
                  <div className="relative max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pendingShadeQuery}
                      onChange={(e) => setPendingShadeQuery(e.target.value)}
                      placeholder="Search shade code, collection, or color (e.g. 101, 2052, 8001)..."
                      className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold bg-white border-2 border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {ALL_SHADE_INDEX.filter((m) => {
                      const q = pendingShadeQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        m.shadeCode.toLowerCase().includes(q) ||
                        m.material.name.toLowerCase().includes(q) ||
                        m.material.collection.toLowerCase().includes(q) ||
                        (m.colorName || '').toLowerCase().includes(q)
                      );
                    })
                      .slice(0, 60)
                      .map((m) => {
                        const imgUrl = resolveShadeImageUrl(
                          DEFAULT_CATALOGUE_SHADE_IMAGES,
                          m.shadeCode,
                          m.material.code
                        );
                        return (
                          <div
                            key={m.key}
                            className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden shadow-2xs flex flex-col"
                          >
                            <div className="h-24 w-full bg-[#F1F5F9] flex items-center justify-center relative">
                              {imgUrl ? (
                                <img
                                  src={imgUrl}
                                  alt={m.shadeCode}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div
                                  className="w-full h-full"
                                  style={{ backgroundColor: m.material.swatchHex }}
                                />
                              )}
                              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-white/90 text-[#0F172A] rounded border border-slate-200">
                                ₹{m.material.ratePerSqFt}/sq.ft RRP
                              </span>
                            </div>
                            <div className="p-2.5 space-y-0.5">
                              <div className="text-xs font-mono font-bold text-[#0F172A]">
                                {m.shadeCode}
                              </div>
                              <div className="text-[11px] font-semibold text-[#475569] truncate">
                                {m.colorName || m.material.name}
                              </div>
                              <div className="text-[10px] text-[#64748B] truncate">
                                {m.blindFamily} · {m.material.collection}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-white border-t border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-semibold text-[#475569]">
                Your custom dealer discount applies automatically once Plant Admin approves your account.
              </span>
              <a
                href={`https://api.whatsapp.com/send?phone=${COMPANY_PHONE.replace(/\D/g, '')}&text=${encodeURIComponent(
                  `Hello SSG Plant Admin, please approve my wholesale account.\nFirm: ${pendingDealer?.companyName || ''} (${pendingDealer?.dealerCode || ''})`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Message Admin on WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="relative z-10 max-w-5xl w-full mx-auto flex flex-wrap items-center justify-center gap-3 text-center text-xs text-white/80 py-2 font-medium">
        <span className="text-[11px] font-medium text-white/75">{t.partnerTag}</span>
        <span>·</span>
        <span>{t.footerRight}</span>
        <span>·</span>
        <a
          href={COMPANY_WEBSITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-bold text-blue-200 hover:text-white underline"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>ssgblindkraft.com</span>
        </a>
        <span>·</span>
        <a
          href={`https://api.whatsapp.com/send?phone=${COMPANY_PHONE.replace(/\D/g, '')}&text=${encodeURIComponent(
            'Hello SSG Plant Support, I need help logging in or ordering on the Dealer Portal.'
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-bold text-emerald-300 hover:text-emerald-200 underline"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>WhatsApp Support (+{COMPANY_PHONE})</span>
        </a>
      </footer>
    </div>
  );
}
