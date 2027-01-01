import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Globe,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { auth } from './firebase';
import {
  checkIsAdminUser,
  fetchDealerProfile,
  subscribeDealerProfile,
  subscribeAdminOrders,
  subscribeAllDealers,
  fetchAllDealers,
  mergeDealersLists,
  mergeOrdersLists,
  fetchTransportSettings,
  fetchCustomShadeImages,
  fetchCustomProducts,
  subscribeCustomProducts,
  ensureAdminPreviewDealer,
  adminMirrorDealerToFirestore,
  adminMirrorOrderToFirestore,
  fetchDealerInviteByEmail,
  claimDealerFromInvite,
  isBootstrappedAdminEmail,
  fetchAllowedAdminEmails,
  purgePreResetAccountsFromFirestore,
  reconcileServerAndFirestoreDealer,
} from './services/firestoreData';
import { apiRequest, resolveApiUrl, setStoredSessionEnvelope } from './api';
import {
  COMPANY_LOGO_URL,
  COMPANY_WEBSITE_URL,
  DEFAULT_TRANSPORT_SETTINGS,
  SHADE_CATALOG,
  applyTradeDiscount,
  calculateLineGst,
  calculateLineWeight,
  getDefaultDiscountForDealerCode,
  getMotorGrossRrpForDiscount,
  parseMotorTypeFromSpecs,
  resolveMotorDpFromItem,
} from './data/catalog';
import { DEFAULT_CATALOGUE_SHADE_IMAGES } from './data/cataloguePhotos';
import { STANDARD_CATALOG_PRODUCT_IDS } from './data/customProductTemplates';
import { I18nProvider, LanguageSwitcher, useI18n } from './i18n/I18nContext';
import type {
  AdminEmailEntry,
  AdminPhoneEntry,
  ConfiguredLineItem,
  CustomProductDefinition,
  DealerAccount,
  GstSlab,
  OrderRecord,
  ShadeProduct,
  TransportSettings,
} from './types';
import {
  getAdminSoundEnabled,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  setAdminSoundEnabled,
  showBrowserOrderNotification,
  stopAdminOrderRing,
  triggerAdminOrderRing,
  unlockAdminAudioOnGesture,
} from './utils/adminOrderAlerts';
import {
  clearAllDraftPersistence,
  loadDraftPoItems,
  saveDraftPoItems,
} from './utils/draftStorage';
import { isCatalogAllowed } from './utils/catalogAccess';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DealerCatalog } from './components/DealerCatalog';
import { BlindConfigurator } from './components/BlindConfigurator';
import { QuickOrderSheet } from './components/QuickOrderSheet';
import { DraftPoDrawer } from './components/DraftPoDrawer';
import { DealerOrdersAndAccount } from './components/DealerOrdersAndAccount';
import { CustomProductConfiguratorModal } from './components/CustomProductConfiguratorModal';
import { AdminPanel, type AdminSection } from './components/AdminPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AndroidAppDownloadCard } from './components/AndroidAppDownloadCard';
import { InAppUpdatePrompt } from './components/InAppUpdatePrompt';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  MobileSlidingTabBar,
  buildAdminMobileTabs,
  buildDealerMobileTabs,
} from './components/MobileSlidingTabBar';
import { AdminCommandPalette } from './components/AdminCommandPalette';
import { TiltedOrbitLoader } from './components/MotionPrimitives';
import { ThemeProvider } from './context/ThemeContext';
import { ToastHost, showSsgToast } from './components/ToastBar';
import { LiveClock } from './components/LiveClock';

type DealerView = 'quick-order' | 'catalog' | 'configurator' | 'orders' | 'account';
type WorkspaceRole = 'dealer' | 'admin';

interface ActiveSession {
  token: string;
  role: WorkspaceRole;
  adminEmail?: string;
  phone?: string;
  dealer: DealerAccount | null;
}

const ADMIN_SEEN_ORDERS_STORAGE_KEY = 'ssg_admin_seen_orders_v1';

function readSeenOrderIds(): { ids: Set<string>; hadStoredHistory: boolean } {
  try {
    const raw = window.localStorage.getItem(ADMIN_SEEN_ORDERS_STORAGE_KEY);
    if (!raw) return { ids: new Set<string>(), hadStoredHistory: false };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { ids: new Set<string>(), hadStoredHistory: false };
    return {
      ids: new Set(parsed.filter((v): v is string => typeof v === 'string')),
      hadStoredHistory: true,
    };
  } catch {
    return { ids: new Set<string>(), hadStoredHistory: false };
  }
}

function writeSeenOrderIds(ids: Set<string>) {
  try {
    const trimmed = Array.from(ids).slice(-350);
    window.localStorage.setItem(ADMIN_SEEN_ORDERS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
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
}

function PlatformApp() {
  const { t } = useI18n();
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [showSkipToLogin, setShowSkipToLogin] = useState(false);
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole>('dealer');

  const [dealerView, setDealerView] = useState<DealerView>('quick-order');
  const [adminSection, setAdminSection] = useState<AdminSection>('orders');
  const [activeProduct, setActiveProduct] = useState<ShadeProduct>(SHADE_CATALOG[0]);

  const [draftItems, setDraftItems] = useState<ConfiguredLineItem[]>([]);
  const [draftDrawerOpen, setDraftDrawerOpen] = useState(false);
  const [submittedOrderBanner, setSubmittedOrderBanner] = useState<string | null>(null);
  const [transportSettings, setTransportSettings] = useState<TransportSettings>(
    DEFAULT_TRANSPORT_SETTINGS
  );
  const [shadeImages, setShadeImages] = useState<Record<string, string>>(
    DEFAULT_CATALOGUE_SHADE_IMAGES
  );
  const [customProducts, setCustomProducts] = useState<CustomProductDefinition[]>([]);
  const [configuringCustomProduct, setConfiguringCustomProduct] =
    useState<CustomProductDefinition | null>(null);
  const [quickOrderResetSignal, setQuickOrderResetSignal] = useState(0);

  // Live Admin Orders & Multi-Device Ring Alerts
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [adminDealers, setAdminDealers] = useState<DealerAccount[]>([]);
  const [adminLoadingOrders, setAdminLoadingOrders] = useState(true);
  const [adminLoadingDealers, setAdminLoadingDealers] = useState(true);
  const [adminLastSyncedAt, setAdminLastSyncedAt] = useState<string | null>(null);
  const [adminSyncBusy, setAdminSyncBusy] = useState(false);
  const [newOrderAlerts, setNewOrderAlerts] = useState<OrderRecord[]>([]);
  const [externalOrderToOpen, setExternalOrderToOpen] = useState<OrderRecord | null>(null);
  const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false);
  const [adminPositionLabel, setAdminPositionLabel] = useState<string>('');

  useEffect(() => {
    if (session?.role !== 'admin') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session?.role]);

  useEffect(() => {
    if (!session || session.role !== 'admin') {
      setAdminPositionLabel('');
      return;
    }
    let active = true;
    const cleanPosition = (rawLabel?: string, isBootstrap = false): string => {
      const trimmed = (rawLabel || '').trim();
      if (!trimmed) return isBootstrap ? 'Owner / Primary Admin' : '';
      if (isBootstrap) {
        return trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim() || 'Owner / Primary Admin';
      }
      return trimmed;
    };

    const resolveLabel = async () => {
      const loginEmail = (session.adminEmail || '').trim().toLowerCase();
      const loginPhone = (session.phone || '').replace(/\D/g, '').slice(-10);

      if (loginPhone) {
        try {
          const res = await apiRequest<{ phones: AdminPhoneEntry[] }>(
            '/api/admin/allowed-phones',
            session.token
          );
          const match = (res?.phones || []).find(
            (p) => (p.phone || '').replace(/\D/g, '').slice(-10) === loginPhone
          );
          if (active && match?.label) {
            setAdminPositionLabel(cleanPosition(match.label, false));
            return;
          }
        } catch {
          // Fall through to default label
        }
      }

      if (loginEmail) {
        try {
          const fsEmails = await fetchAllowedAdminEmails();
          const match = fsEmails.find(
            (e) => (e.email || '').trim().toLowerCase() === loginEmail
          );
          if (active && match) {
            setAdminPositionLabel(cleanPosition(match.label, match.source === 'bootstrap'));
            return;
          }
        } catch {
          // Fallback to Express allowlist
        }
        try {
          const res = await apiRequest<{ emails: AdminEmailEntry[] }>(
            '/api/admin/allowed-emails',
            session.token
          );
          const match = (res?.emails || []).find(
            (e) => (e.email || '').trim().toLowerCase() === loginEmail
          );
          if (active && match) {
            setAdminPositionLabel(cleanPosition(match.label, match.source === 'bootstrap'));
            return;
          }
        } catch {
          // Fall through to bootstrap check
        }
        if (active && isBootstrappedAdminEmail(loginEmail)) {
          setAdminPositionLabel('Owner / Primary Admin');
          return;
        }
      }

      if (active) setAdminPositionLabel('');
    };

    void resolveLabel();
    return () => {
      active = false;
    };
  }, [session?.role, session?.adminEmail, session?.phone, session?.token]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getAdminSoundEnabled());
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const hasSeededOrdersRef = useRef(false);
  const firestoreDealersRef = useRef<DealerAccount[]>([]);
  const serverDealersRef = useRef<DealerAccount[]>([]);
  const firestoreOrdersRef = useRef<OrderRecord[]>([]);
  const serverOrdersRef = useRef<OrderRecord[]>([]);
  const lastDealersSigRef = useRef<string>('');
  const lastSyncedFsDealersSigRef = useRef<string>('');
  const mirroredDealerKeysRef = useRef<Set<string>>(new Set());
  const lastSyncedFsOrdersSigRef = useRef<string>('');
  const mirroredOrderIdsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef<ActiveSession | null>(null);
  sessionRef.current = session;
  const hydratedDraftUidRef = useRef<string | null>(null);
  const prevSavedItemsUidRef = useRef<string>('');

  // Track manual logins completed via AuthGate to prevent redundant duplicate hydration
  const manualLoginRef = useRef<{ uid: string; at: number } | null>(null);

  // Hydrate Firebase / Express session smoothly on startup without premature timeouts or stale logouts
  useEffect(() => {
    let cancelled = false;

    const skipTimer = window.setTimeout(() => {
      if (!cancelled) {
        setShowSkipToLogin(true);
      }
    }, 4000);

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) {
        setCheckingSession(false);
      }
    }, 9000);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        // Preserve active Express OTP session if already signed in during this browser session
        if (sessionRef.current?.token) {
          window.clearTimeout(safetyTimer);
          window.clearTimeout(skipTimer);
          if (!cancelled) setCheckingSession(false);
          return;
        }

        // Try restoring Express cookie / envelope session (for Email/Mobile OTP customers)
        try {
          const restored = await withTimeout(
            apiRequest<{
              token: string;
              role: WorkspaceRole;
              email?: string;
              phone?: string;
              dealer: DealerAccount | null;
              sessionEnvelope?: string;
            }>('/api/auth/session', null, { timeoutMs: 7000 }).catch(() => null),
            7500,
            null
          );

          if (cancelled) return;
          if (restored?.token && restored.role === 'dealer' && restored.dealer) {
            if (restored.sessionEnvelope) {
              setStoredSessionEnvelope(restored.sessionEnvelope);
            }
            setSession({
              token: restored.token,
              role: 'dealer',
              adminEmail: restored.email || restored.dealer.email,
              phone: restored.phone || restored.dealer.phone,
              dealer: restored.dealer,
            });
            setWorkspaceRole('dealer');
            window.clearTimeout(safetyTimer);
            window.clearTimeout(skipTimer);
            setCheckingSession(false);
            return;
          }
        } catch {
          // No active Express session
        }

        if (cancelled) return;
        stopAdminOrderRing();
        setSession(null);
        setDraftItems([]);
        setDraftDrawerOpen(false);
        setConfiguringCustomProduct(null);
        setCustomProducts([]);
        setShadeImages(DEFAULT_CATALOGUE_SHADE_IMAGES);
        setAdminOrders([]);
        setAdminDealers([]);
        setNewOrderAlerts([]);
        hasSeededOrdersRef.current = false;
        window.clearTimeout(safetyTimer);
        window.clearTimeout(skipTimer);
        setCheckingSession(false);
        return;
      }

      // Skip redundant re-hydration if AuthGate just completed login for this exact user
      if (
        manualLoginRef.current &&
        manualLoginRef.current.uid === user.uid &&
        Date.now() - manualLoginRef.current.at < 8000 &&
        sessionRef.current
      ) {
        window.clearTimeout(safetyTimer);
        window.clearTimeout(skipTimer);
        if (!cancelled) setCheckingSession(false);
        return;
      }

      try {
        // Retry getIdToken once on transient slow mobile connections
        let idToken = await withTimeout(user.getIdToken(false).catch(() => ''), 8000, '');
        if (!idToken && !cancelled) {
          idToken = await withTimeout(user.getIdToken(false).catch(() => ''), 8000, '');
        }
        if (cancelled) return;
        if (!idToken) {
          // Do not kick out an already-authenticated session due to a transient token hiccup
          if (!sessionRef.current) {
            setSession(null);
          }
          return;
        }

        const email = user.email ? user.email.toLowerCase().trim() : '';
        const uid = user.uid;

        // Instant synchronous check for owner/bootstrapped admin email
        const isAdmin =
          isBootstrappedAdminEmail(email) ||
          (await withTimeout(checkIsAdminUser(uid, email), 7000, false));
        if (cancelled) return;

        if (isAdmin) {
          if (isBootstrappedAdminEmail(email)) {
            void purgePreResetAccountsFromFirestore();
          }
          // Run Express admin sync and Firestore preview dealer lookup in parallel for speed
          const [syncRes, previewDealer] = await Promise.all([
            withTimeout(
              fetch(resolveApiUrl('/api/auth/admin-google'), {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Requested-With': 'XMLHttpRequest',
                },
                credentials: 'include',
                body: JSON.stringify({ idToken }),
              }).catch(() => null),
              8000,
              null
            ),
            withTimeout(
              ensureAdminPreviewDealer(uid, email),
              8000,
              {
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
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              } as DealerAccount
            ),
          ]);
          if (cancelled) return;

          let expressAdminToken = idToken;
          if (
            syncRes &&
            syncRes.ok &&
            (syncRes.headers.get('content-type') || '').toLowerCase().includes('application/json')
          ) {
            const syncData = await syncRes.json().catch(() => null);
            if (syncData?.token) expressAdminToken = syncData.token;
          }

          setSession({
            token: expressAdminToken,
            role: 'admin',
            adminEmail: email,
            phone: previewDealer.phone,
            dealer: previewDealer,
          });
          setWorkspaceRole('admin');
        } else {
          let [dealer, serverRes] = await Promise.all([
            withTimeout(fetchDealerProfile(uid).catch(() => null), 8000, null),
            withTimeout(
              fetch(resolveApiUrl('/api/auth/dealer/google-login'), {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Requested-With': 'XMLHttpRequest',
                },
                credentials: 'include',
                body: JSON.stringify({ idToken }),
              })
                .then(async (r) =>
                  r.ok &&
                  (r.headers.get('content-type') || '').toLowerCase().includes('application/json')
                    ? r.json()
                    : null
                )
                .catch(() => null),
              8000,
              null
            ),
          ]);
          if (cancelled) return;

          if (!dealer && email) {
            const invite = await withTimeout(
              fetchDealerInviteByEmail(email).catch(() => null),
              6000,
              null
            );
            if (invite) {
              dealer = await withTimeout(
                claimDealerFromInvite(
                  uid,
                  email,
                  user.displayName || invite.companyName,
                  invite
                ).catch(() => null),
                6000,
                null
              );
            }
          }
          if (cancelled) return;

          const reconciled = reconcileServerAndFirestoreDealer(dealer, serverRes?.dealer || null);
          if (reconciled && reconciled.accountStatus === 'approved') {
            if (serverRes?.sessionEnvelope) {
              setStoredSessionEnvelope(serverRes.sessionEnvelope);
            }
            setSession({
              token:
                serverRes?.status === 'approved' && serverRes?.token
                  ? serverRes.token
                  : idToken,
              role: 'dealer',
              adminEmail: email || reconciled.email,
              phone: reconciled.phone,
              dealer: reconciled,
            });
            setWorkspaceRole('dealer');
            return;
          }
          if (!sessionRef.current) {
            // Only drop to AuthGate if not already holding an active session
            setSession(null);
          }
        }
      } catch {
        if (!sessionRef.current) {
          setSession(null);
        }
      } finally {
        window.clearTimeout(safetyTimer);
        window.clearTimeout(skipTimer);
        if (!cancelled) setCheckingSession(false);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      window.clearTimeout(skipTimer);
      unsubscribe();
    };
  }, []);

  // Load transport settings and shade images
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      try {
        if (auth.currentUser) {
          const [tSettings, customImages] = await Promise.all([
            fetchTransportSettings(session.token),
            fetchCustomShadeImages().catch(() => ({})),
          ]);
          if (!cancelled && tSettings) {
            setTransportSettings(tSettings);
          }
          if (!cancelled && customImages && Object.keys(customImages).length > 0) {
            setShadeImages({ ...DEFAULT_CATALOGUE_SHADE_IMAGES, ...customImages });
          }
        } else {
          const [tRes, imgRes] = await Promise.all([
            apiRequest<{ transportSettings: TransportSettings }>('/api/transport-settings', session.token).catch(() => null),
            apiRequest<{ images: Record<string, string> }>('/api/shade-images', session.token).catch(() => null),
          ]);
          if (!cancelled && tRes?.transportSettings) {
            setTransportSettings(tRes.transportSettings);
          }
          if (!cancelled && imgRes?.images && Object.keys(imgRes.images).length > 0) {
            setShadeImages({ ...DEFAULT_CATALOGUE_SHADE_IMAGES, ...imgRes.images });
          }
        }
      } catch {
        // Keep defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  // Load and subscribe to Admin-configured custom products
  useEffect(() => {
    if (!session) {
      setCustomProducts([]);
      return;
    }
    let active = true;
    const expressMap = new Map<string, CustomProductDefinition>();
    const fsMap = new Map<string, CustomProductDefinition>();

    const emitMerged = () => {
      if (!active) return;
      const merged = new Map<string, CustomProductDefinition>();
      for (const p of fsMap.values()) merged.set(p.id, p);
      for (const p of expressMap.values()) {
        const cur = merged.get(p.id);
        if (!cur || Date.parse(p.updatedAt || '') > Date.parse(cur.updatedAt || '')) {
          merged.set(p.id, p);
        }
      }
      setCustomProducts(Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name)));
    };

    const loadInitial = async () => {
      try {
        const list = await fetchCustomProducts(session.token);
        for (const p of list) expressMap.set(p.id, p);
        emitMerged();
      } catch {
        // Ignore transient failures
      }
    };
    void loadInitial();

    let unsub: (() => void) | undefined;
    if (auth.currentUser) {
      unsub = subscribeCustomProducts(
        (fsList) => {
          fsMap.clear();
          for (const p of fsList) fsMap.set(p.id, p);
          emitMerged();
        },
        () => {
          // Ignore snapshot permission hiccups
        }
      );
    }

    const pollExpress = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await apiRequest<{ products: CustomProductDefinition[] }>(
          '/api/custom-products',
          session.token
        );
        if (active && Array.isArray(res?.products)) {
          expressMap.clear();
          for (const p of res.products) expressMap.set(p.id, p);
          emitMerged();
        }
      } catch {
        // Ignore transient poll errors
      }
    };

    const timer = setInterval(() => void pollExpress(), 15000);
    const onWake = () => {
      if (!document.hidden) void pollExpress();
    };
    window.addEventListener('focus', onWake);

    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', onWake);
      if (unsub) unsub();
    };
  }, [session?.role, session?.token]);

  // Unlock Web Audio API on gesture for Admin
  useEffect(() => {
    if (!session || session.role !== 'admin') return;
    const onGesture = () => unlockAdminAudioOnGesture();
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    window.addEventListener('touchstart', onGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      window.removeEventListener('touchstart', onGesture);
    };
  }, [session]);

  // Real-time Firestore + Sub-Second Express Sync for Admin orders & dealers/requests
  useEffect(() => {
    if (!session || session.role !== 'admin') return;
    let active = true;
    hasSeededOrdersRef.current = false;
    knownOrderIdsRef.current = new Set();

    const applyMergedDealers = () => {
      if (!active) return;
      const merged = mergeDealersLists(firestoreDealersRef.current, serverDealersRef.current);
      const sig = merged
        .map(
          (d) =>
            `${d.uid}:${d.dealerCode}:${d.accountStatus}:${d.discountPercent}:${d.gstSlab || 'auto'}:${d.updatedAt}`
        )
        .join('|');
      if (sig !== lastDealersSigRef.current) {
        lastDealersSigRef.current = sig;
        setAdminDealers(merged);
      }
      setAdminLoadingDealers(false);
    };

    const handleIncomingOrders = (incomingOrders: OrderRecord[]) => {
      if (!active) return;
      setAdminOrders(incomingOrders);
      setAdminLoadingOrders(false);
      setAdminLastSyncedAt(new Date().toISOString());

      const freshAlerts: OrderRecord[] = [];
      if (!hasSeededOrdersRef.current) {
        const { ids: storedSeen, hadStoredHistory } = readSeenOrderIds();
        const nowMs = Date.now();
        for (const ord of incomingOrders) {
          const createdMs = Date.parse(ord.createdAt);
          const isRecentUnseen =
            hadStoredHistory &&
            !storedSeen.has(ord.id) &&
            ord.status === 'submitted' &&
            Number.isFinite(createdMs) &&
            nowMs - createdMs <= 10 * 60 * 1000;
          if (isRecentUnseen) {
            freshAlerts.push(ord);
          }
          knownOrderIdsRef.current.add(ord.id);
          storedSeen.add(ord.id);
        }
        writeSeenOrderIds(knownOrderIdsRef.current);
        hasSeededOrdersRef.current = true;
      } else {
        for (const ord of incomingOrders) {
          if (!knownOrderIdsRef.current.has(ord.id)) {
            knownOrderIdsRef.current.add(ord.id);
            if (ord.status === 'submitted') {
              freshAlerts.push(ord);
            }
          }
        }
        if (freshAlerts.length > 0) {
          writeSeenOrderIds(knownOrderIdsRef.current);
        }
      }

      if (freshAlerts.length > 0) {
        setNewOrderAlerts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = freshAlerts.filter((a) => !existingIds.has(a.id));
          return uniqueNew.length > 0 ? [...uniqueNew, ...prev].slice(0, 8) : prev;
        });
        triggerAdminOrderRing();
        for (const ord of freshAlerts.slice(0, 3)) {
          showBrowserOrderNotification({
            orderNumber: ord.orderNumber,
            dealerCompany: ord.dealerCompany,
            dealerCode: ord.dealerCode,
            shadeSummary: ord.shadeSummary || ord.summaryPreview,
            totalSqFt: ord.totalSqFt,
            totalUnits: ord.totalUnits,
            onFocusOrder: () => {
              stopAdminOrderRing();
              setWorkspaceRole('admin');
              setAdminSection('orders');
              setExternalOrderToOpen(ord);
            },
          });
        }
      }
    };

    const pollServerDealers = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await apiRequest<{ dealers: DealerAccount[] }>(
          '/api/admin/dealers',
          session.token
        );
        if (active && Array.isArray(res?.dealers)) {
          serverDealersRef.current = res.dealers;
          applyMergedDealers();
          setAdminLastSyncedAt(new Date().toISOString());
        }
      } catch {
        // Ignore transient network poll failures
      }
    };

    const pollServerOrdersAlways = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await apiRequest<{ orders: OrderRecord[] }>(
          '/api/admin/orders',
          session.token
        );
        if (active && Array.isArray(res?.orders)) {
          serverOrdersRef.current = res.orders;
          handleIncomingOrders(mergeOrdersLists(firestoreOrdersRef.current, serverOrdersRef.current));
        }
      } catch {
        // Ignore transient poll errors
      }
    };

    let dealerUnsub: (() => void) | undefined;
    let ordersUnsub: (() => void) | undefined;

    const syncDealersTwoWay = async (fsDealers: DealerAccount[]) => {
      if (!active || !auth.currentUser) return;
      const fsSig = fsDealers
        .map((d) => `${d.uid}:${d.dealerCode}:${d.accountStatus}:${d.discountPercent}:${d.updatedAt}`)
        .join('|');
      if (fsSig === lastSyncedFsDealersSigRef.current) return;
      lastSyncedFsDealersSigRef.current = fsSig;
      try {
        const res = await apiRequest<{ dealers: DealerAccount[] }>(
          '/api/admin/dealers/sync',
          session.token,
          {
            method: 'POST',
            body: JSON.stringify({ dealers: fsDealers }),
          }
        );
        if (!active || !Array.isArray(res?.dealers)) return;
        serverDealersRef.current = res.dealers;
        applyMergedDealers();

        // Mirror any Express-only OTP/phone dealers permanently into Firestore once per session
        const fsUids = new Set(fsDealers.map((d) => d.uid));
        const fsCodes = new Set(fsDealers.map((d) => (d.dealerCode || '').trim().toUpperCase()).filter(Boolean));
        const fsEmails = new Set(fsDealers.map((d) => (d.email || '').trim().toLowerCase()).filter(Boolean));
        for (const d of res.dealers) {
          const codeKey = (d.dealerCode || '').trim().toUpperCase();
          const emailKey = (d.email || '').trim().toLowerCase();
          const alreadyInFs =
            fsUids.has(d.uid) ||
            (codeKey && fsCodes.has(codeKey)) ||
            (emailKey && fsEmails.has(emailKey));
          const guardKey = `${d.uid}:${codeKey}:${emailKey}`;
          if (!alreadyInFs && !mirroredDealerKeysRef.current.has(guardKey)) {
            mirroredDealerKeysRef.current.add(guardKey);
            void adminMirrorDealerToFirestore(d);
          }
        }
      } catch {
        lastSyncedFsDealersSigRef.current = '';
      }
    };

    const syncOrdersTwoWay = async (fsOrders: OrderRecord[]) => {
      if (!active || !auth.currentUser) return;
      const fsSig = fsOrders
        .map((o) => `${o.id}:${o.status}:${o.additionalDiscountPercent ?? 0}:${o.grandTotal}:${o.updatedAt}`)
        .join('|');
      if (fsSig === lastSyncedFsOrdersSigRef.current) return;
      lastSyncedFsOrdersSigRef.current = fsSig;
      try {
        const res = await apiRequest<{ orders: OrderRecord[] }>(
          '/api/admin/orders/sync',
          session.token,
          {
            method: 'POST',
            body: JSON.stringify({ orders: fsOrders }),
          }
        );
        if (!active || !Array.isArray(res?.orders)) return;
        serverOrdersRef.current = res.orders;
        handleIncomingOrders(mergeOrdersLists(firestoreOrdersRef.current, serverOrdersRef.current));

        // Mirror any Express-only OTP/phone orders permanently into Firestore once per session
        const fsOrderIds = new Set(fsOrders.map((o) => o.id));
        for (const srvOrder of res.orders) {
          if (!fsOrderIds.has(srvOrder.id) && !mirroredOrderIdsRef.current.has(srvOrder.id)) {
            mirroredOrderIdsRef.current.add(srvOrder.id);
            void apiRequest<{ items: import('./types').OrderItemRecord[] }>(
              `/api/admin/orders/${encodeURIComponent(srvOrder.id)}/items`,
              session.token
            )
              .then((itemsRes) => adminMirrorOrderToFirestore(srvOrder, itemsRes?.items || []))
              .catch(() => adminMirrorOrderToFirestore(srvOrder, []));
          }
        }
      } catch {
        lastSyncedFsOrdersSigRef.current = '';
      }
    };

    let retriedOrdersAfterTokenRefresh = false;

    const attachAdminOrdersListener = () => {
      if (!active || !auth.currentUser) return;
      if (ordersUnsub) {
        ordersUnsub();
        ordersUnsub = undefined;
      }
      ordersUnsub = subscribeAdminOrders(
        (fsOrders) => {
          if (!active) return;
          firestoreOrdersRef.current = fsOrders;
          handleIncomingOrders(mergeOrdersLists(firestoreOrdersRef.current, serverOrdersRef.current));
          void syncOrdersTwoWay(fsOrders);
        },
        (err) => {
          setAdminLoadingOrders(false);
          if (!active || !auth.currentUser) return;
          const errCode =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          const isPermDenied =
            errCode === 'permission-denied' ||
            String(err?.message || '').toLowerCase().includes('insufficient permissions');
          if (isPermDenied && !retriedOrdersAfterTokenRefresh) {
            retriedOrdersAfterTokenRefresh = true;
            void auth.currentUser
              .getIdToken(true)
              .then(() => {
                if (!active || !auth.currentUser) return;
                attachAdminOrdersListener();
              })
              .catch(() => {
                // Keep live Express admin polling active as fallback
              });
            return;
          }
          if (isPermDenied) {
            console.warn('Admin orders live Firestore listener unavailable; using Express sync fallback.');
            return;
          }
          console.warn('Admin orders listener warning:', err?.message || err);
        }
      );
    };

    const startFirestoreAdminListeners = async () => {
      const fbUser = auth.currentUser;
      if (!fbUser || !fbUser.emailVerified) return;
      const fbEmail = (fbUser.email || '').trim().toLowerCase();
      if (!fbEmail) return;
      const authorizedAdmin =
        isBootstrappedAdminEmail(fbEmail) ||
        (await checkIsAdminUser(fbUser.uid, fbEmail).catch(() => false));
      if (!active || !authorizedAdmin || !auth.currentUser || auth.currentUser.uid !== fbUser.uid) {
        return;
      }

      dealerUnsub = subscribeAllDealers(
        (fsDealers) => {
          if (!active) return;
          firestoreDealersRef.current = fsDealers;
          applyMergedDealers();
          void syncDealersTwoWay(fsDealers);
        },
        () => {
          setAdminLoadingDealers(false);
        }
      );

      attachAdminOrdersListener();
    };

    void startFirestoreAdminListeners();

    // Continuous background refresh every 5s so orders & dealers always stay up to date
    void pollServerDealers();
    void pollServerOrdersAlways();
    const syncIntervalMs = 5000;
    const fastSyncTimer = setInterval(() => {
      void pollServerDealers();
      void pollServerOrdersAlways();
    }, syncIntervalMs);

    const onWake = () => {
      if (!document.hidden) {
        void pollServerDealers();
        void pollServerOrdersAlways();
      }
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);

    return () => {
      active = false;
      clearInterval(fastSyncTimer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
      if (ordersUnsub) ordersUnsub();
      if (dealerUnsub) dealerUnsub();
      stopAdminOrderRing();
    };
  }, [session?.role, session?.token]);

  // Real-time listener for dealer profile status updates (and Admin's own Customer View preview profile)
  useEffect(() => {
    if (!session || !session.dealer?.uid) return;
    if (session.role !== 'dealer' && session.role !== 'admin') return;
    if (!auth.currentUser || auth.currentUser.uid !== session.dealer.uid) return;
    const unsub = subscribeDealerProfile(session.dealer.uid, (updatedDealer) => {
      if (updatedDealer) {
        setSession((prev) => (prev ? { ...prev, dealer: updatedDealer } : prev));
      }
    });
    return () => unsub();
  }, [session?.role, session?.dealer?.uid]);

  // 5-second + focus live profile poller for Express/OTP customers so discount & GST slab changes propagate live
  useEffect(() => {
    if (!session || session.role !== 'dealer' || !session.token) return;
    if (auth.currentUser && auth.currentUser.uid === session.dealer?.uid) return;

    let active = true;
    const syncProfile = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await apiRequest<{ dealer: DealerAccount }>('/api/dealer/me', session.token);
        const latest = res?.dealer;
        if (!active || !latest) return;
        setSession((prev) => {
          if (!prev || !prev.dealer) return prev;
          const cur = prev.dealer;
          if (
            cur.discountPercent === latest.discountPercent &&
            (cur.gstSlab || 'auto') === (latest.gstSlab || 'auto') &&
            JSON.stringify(cur.allowedCatalogs ?? null) ===
              JSON.stringify(latest.allowedCatalogs ?? null) &&
            cur.accountStatus === latest.accountStatus &&
            cur.tier === latest.tier &&
            cur.paymentTerms === latest.paymentTerms &&
            cur.shippingAddress === latest.shippingAddress &&
            cur.companyName === latest.companyName &&
            cur.tradeLicenseId === latest.tradeLicenseId &&
            cur.updatedAt === latest.updatedAt
          ) {
            return prev;
          }
          return { ...prev, dealer: latest };
        });
      } catch {
        // Ignore transient poll errors
      }
    };

    void syncProfile();
    const timer = setInterval(() => void syncProfile(), 5000);
    const onWake = () => {
      if (!document.hidden) void syncProfile();
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [session?.role, session?.token, session?.dealer?.uid]);

  const watchedDealerUid = session?.dealer?.uid || '';
  const watchedDiscountPercent = session?.dealer
    ? typeof session.dealer.discountPercent === 'number'
      ? session.dealer.discountPercent
      : getDefaultDiscountForDealerCode(session.dealer.dealerCode)
    : 0;
  const watchedGstSlab: GstSlab = session?.dealer?.gstSlab || 'auto';
  const watchedAllowedCatalogs =
    session?.role === 'admin' ? undefined : session?.dealer?.allowedCatalogs;

  // Keep active product & custom modal inside customer's permitted catalogs
  useEffect(() => {
    if (session?.role === 'admin' || !Array.isArray(watchedAllowedCatalogs)) return;
    if (!isCatalogAllowed(activeProduct.id, watchedAllowedCatalogs)) {
      const firstAllowed = SHADE_CATALOG.find((p) =>
        isCatalogAllowed(p.id, watchedAllowedCatalogs)
      );
      if (firstAllowed) {
        setActiveProduct(firstAllowed);
      } else if (dealerView === 'configurator') {
        setDealerView('quick-order');
      }
    }
    if (
      configuringCustomProduct &&
      !isCatalogAllowed(configuringCustomProduct.id, watchedAllowedCatalogs)
    ) {
      setConfiguringCustomProduct(null);
    }
  }, [
    session?.role,
    watchedAllowedCatalogs,
    activeProduct.id,
    configuringCustomProduct,
    dealerView,
  ]);

  // Hydrate saved Draft PO items per dealer across page reloads
  useEffect(() => {
    if (!watchedDealerUid) {
      hydratedDraftUidRef.current = null;
      return;
    }
    const savedItems = loadDraftPoItems(watchedDealerUid);
    hydratedDraftUidRef.current = watchedDealerUid;
    setDraftItems(savedItems);
  }, [watchedDealerUid]);

  // Auto-save Draft PO items whenever edited for the hydrated dealer
  useEffect(() => {
    if (!watchedDealerUid || hydratedDraftUidRef.current !== watchedDealerUid) {
      prevSavedItemsUidRef.current = '';
      return;
    }
    if (prevSavedItemsUidRef.current !== watchedDealerUid) {
      prevSavedItemsUidRef.current = watchedDealerUid;
      return;
    }
    saveDraftPoItems(watchedDealerUid, draftItems);
  }, [draftItems, watchedDealerUid]);

  // Live recalculation of Draft PO items when Admin updates dealer's discount or GST slab
  useEffect(() => {
    if (!watchedDealerUid) return;
    setDraftItems((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((item) => {
        const isStdProduct = [
          'roller-ready-with-pelmet',
          'roller-ready-without-pelmet',
          'zebra-blind',
          'wooden-blind',
          'roman-blind',
        ].includes(item.productId);
        const motorType = item.motorType || parseMotorTypeFromSpecs(item.customSpecsText);
        const motorDp = item.controlSide === 'Motorized' ? resolveMotorDpFromItem(item) : 0;
        const rawRrpUnit = item.rrpUnitPrice ?? item.unitWholesalePrice;
        const prevDiscount = typeof item.discountPercent === 'number' ? item.discountPercent : watchedDiscountPercent;
        const blindAndRemoteRrp = item.controlSide === 'Motorized' && motorDp > 0
          ? Math.max(0, rawRrpUnit - getMotorGrossRrpForDiscount(motorDp, prevDiscount))
          : rawRrpUnit;
        const rrpUnit = item.controlSide === 'Motorized' && motorDp > 0
          ? Number((blindAndRemoteRrp + getMotorGrossRrpForDiscount(motorDp, watchedDiscountPercent)).toFixed(2))
          : rawRrpUnit;
        const nextUnitWholesale = item.controlSide === 'Motorized' && motorDp > 0
          ? Number((applyTradeDiscount(blindAndRemoteRrp, watchedDiscountPercent) + motorDp).toFixed(2))
          : applyTradeDiscount(rawRrpUnit, watchedDiscountPercent);
        const nextLineTotal = Number((nextUnitWholesale * item.quantity).toFixed(2));
        const isCustomBlind =
          item.productId === 'customized-printed-blind' ||
          (item.materialCode || '').toUpperCase() === 'CUSTOMBLIND';
        const effectiveItemSlab: GstSlab =
          watchedGstSlab !== 'auto'
            ? watchedGstSlab
            : !isStdProduct &&
                !isCustomBlind &&
                (item.blindGstRate === 5 || item.blindGstRate === 9 || item.blindGstRate === 18)
              ? (String(item.blindGstRate) as GstSlab)
              : 'auto';
        const gst = calculateLineGst({
          shadeType: item.shadeType,
          controlSide: item.controlSide,
          unitWholesalePrice: nextUnitWholesale,
          motorRrpPrice: motorDp,
          motorDpPrice: motorDp,
          discountPercent: watchedDiscountPercent,
          quantity: item.quantity,
          remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
          motorType,
          gstSlab: effectiveItemSlab,
        });

        if (
          item.discountPercent !== watchedDiscountPercent ||
          item.unitWholesalePrice !== nextUnitWholesale ||
          item.lineTotal !== nextLineTotal ||
          item.blindGstRate !== gst.blindGstRate ||
          item.gstAmount !== gst.gstAmount ||
          item.lineTotalWithGst !== gst.lineTotalWithGst
        ) {
          changed = true;
          return {
            ...item,
            rrpUnitPrice: rrpUnit,
            discountPercent: watchedDiscountPercent,
            unitWholesalePrice: nextUnitWholesale,
            lineTotal: nextLineTotal,
            blindGstRate: gst.blindGstRate,
            blindGstAmount: gst.blindGstAmount,
            motorUnitPrice: gst.motorUnitPrice,
            motorGstAmount: gst.motorGstAmount,
            gstAmount: gst.gstAmount,
            lineTotalWithGst: gst.lineTotalWithGst,
          };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [watchedDealerUid, watchedDiscountPercent, watchedGstSlab]);

  function handleToggleSound() {
    unlockAdminAudioOnGesture();
    const next = !soundEnabled;
    setSoundEnabled(next);
    setAdminSoundEnabled(next);
    if (next) {
      triggerAdminOrderRing(true);
    }
  }

  function handleTestRing() {
    unlockAdminAudioOnGesture();
    triggerAdminOrderRing(true);
  }

  async function handleEnableBrowserPopups() {
    const result = await requestBrowserNotificationPermission();
    setBrowserNotifPermission(result);
  }

  function handleOpenAlertOrder(alertOrder: OrderRecord) {
    stopAdminOrderRing();
    setNewOrderAlerts((prev) => prev.filter((o) => o.id !== alertOrder.id));
    setWorkspaceRole('admin');
    setAdminSection('orders');
    setExternalOrderToOpen(alertOrder);
  }

  function handleDismissAlertOrder(orderId: string) {
    stopAdminOrderRing();
    setNewOrderAlerts((prev) => prev.filter((o) => o.id !== orderId));
  }

  const handleManualRefreshAll = useCallback(async () => {
    setAdminSyncBusy(true);
    try {
      const [fsDealers, srvDealersRes, srvOrdersRes] = await Promise.all([
        auth.currentUser ? fetchAllDealers().catch(() => firestoreDealersRef.current) : Promise.resolve([]),
        session?.token
          ? apiRequest<{ dealers: DealerAccount[] }>('/api/admin/dealers', session.token).catch(() => null)
          : Promise.resolve(null),
        session?.token
          ? apiRequest<{ orders: OrderRecord[] }>('/api/admin/orders', session.token).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (Array.isArray(fsDealers)) {
        firestoreDealersRef.current = fsDealers;
      }
      if (srvDealersRes && Array.isArray(srvDealersRes.dealers)) {
        serverDealersRef.current = srvDealersRes.dealers;
      }
      if (srvOrdersRes && Array.isArray(srvOrdersRes.orders)) {
        serverOrdersRef.current = srvOrdersRes.orders;
        setAdminOrders(mergeOrdersLists(firestoreOrdersRef.current, serverOrdersRef.current));
      }
      const merged = mergeDealersLists(firestoreDealersRef.current, serverDealersRef.current);
      setAdminDealers(merged);
      setAdminLastSyncedAt(new Date().toISOString());
      showSsgToast({ message: 'Orders & partners synced', tone: 'success' });
    } finally {
      setAdminSyncBusy(false);
    }
  }, [session?.token]);

  const handleExternalOrderOpened = useCallback(() => {
    setExternalOrderToOpen(null);
  }, []);

  function handleDealerLogin(
    token: string,
    dealer: DealerAccount,
    phone?: string,
    email?: string,
    sessionEnvelope?: string
  ) {
    if (auth.currentUser?.uid) {
      manualLoginRef.current = { uid: auth.currentUser.uid, at: Date.now() };
    }
    if (sessionEnvelope) {
      setStoredSessionEnvelope(sessionEnvelope);
    }
    setSession({
      token,
      role: 'dealer',
      phone: phone || dealer.phone,
      adminEmail: email || dealer.email,
      dealer,
    });
    setWorkspaceRole('dealer');
    setDealerView('quick-order');
    setCheckingSession(false);
  }

  function handleAdminLogin(
    token: string,
    previewDealer: DealerAccount | null,
    identity?: { email?: string; phone?: string }
  ) {
    if (auth.currentUser?.uid) {
      manualLoginRef.current = { uid: auth.currentUser.uid, at: Date.now() };
    }
    if (identity?.email && isBootstrappedAdminEmail(identity.email)) {
      void purgePreResetAccountsFromFirestore();
    }
    setSession({
      token,
      role: 'admin',
      adminEmail: identity?.email,
      phone: identity?.phone || previewDealer?.phone,
      dealer: previewDealer,
    });
    setWorkspaceRole('admin');
    setAdminSection('orders');
    setCheckingSession(false);
  }

  async function handleLogout() {
    stopAdminOrderRing();
    setStoredSessionEnvelope(null);
    try {
      window.localStorage.removeItem('ssg_pending_dealer_status_token_v1');
    } catch {
      // Ignore
    }
    // Clear session first so active Firestore listeners unsubscribe before credentials are revoked
    setSession(null);
    setDraftItems([]);
    setDraftDrawerOpen(false);
    setConfiguringCustomProduct(null);
    setCustomProducts([]);
    setShadeImages(DEFAULT_CATALOGUE_SHADE_IMAGES);
    setAdminOrders([]);
    setAdminDealers([]);
    setNewOrderAlerts([]);
    hasSeededOrdersRef.current = false;
    try {
      await fetch(resolveApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
      });
    } catch {
      // Ignore
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore
    }
    if (Capacitor.isNativePlatform()) {
      try {
        await SocialLogin.logout({ provider: 'google' });
      } catch {
        // Ignore if native Google provider was not initialized in this session
      }
    }
  }

  function handleSelectProduct(product: ShadeProduct) {
    setActiveProduct(product);
    setDealerView('configurator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleAddLineItem(item: ConfiguredLineItem) {
    setDraftItems((prev) => [...prev, item]);
    showSsgToast({
      message: `${item.productName || item.materialName || item.shadeType} added to Draft PO`,
      tone: 'success',
      actionLabel: 'Open PO',
      onAction: () => setDraftDrawerOpen(true),
    });
  }

  function handleSendQuickRowsToDraftPo(items: ConfiguredLineItem[]) {
    if (items.length === 0) return;
    setDraftItems((prev) => {
      const preservedCustomItems = prev.filter(
        (existing) => !STANDARD_CATALOG_PRODUCT_IDS.has(existing.productId)
      );
      return [...preservedCustomItems, ...items];
    });
    setDraftDrawerOpen(true);
  }

  function handleRemoveLineItem(localId: string) {
    setDraftItems((prev) => prev.filter((i) => i.localId !== localId));
  }

  function handleUpdateLineItemQty(localId: string, nextQty: number) {
    setDraftItems((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) return item;
        const minQty = Math.max(1, item.calculatedMoq || 1);
        const qty = Math.max(minQty, Math.min(5000, Math.floor(nextQty) || minQty));
        const isStdProduct = [
          'roller-ready-with-pelmet',
          'roller-ready-without-pelmet',
          'zebra-blind',
          'wooden-blind',
          'roman-blind',
        ].includes(item.productId);
        const motorType = item.motorType || parseMotorTypeFromSpecs(item.customSpecsText);
        const motorDp = item.controlSide === 'Motorized' ? resolveMotorDpFromItem(item) : 0;
        const discountPct = session?.dealer
          ? typeof session.dealer.discountPercent === 'number'
            ? session.dealer.discountPercent
            : getDefaultDiscountForDealerCode(session.dealer.dealerCode)
          : (item.discountPercent ?? 0);
        const rawRrpUnit = item.rrpUnitPrice ?? item.unitWholesalePrice;
        const prevDiscount = typeof item.discountPercent === 'number' ? item.discountPercent : discountPct;
        const blindAndRemoteRrp = item.controlSide === 'Motorized' && motorDp > 0
          ? Math.max(0, rawRrpUnit - getMotorGrossRrpForDiscount(motorDp, prevDiscount))
          : rawRrpUnit;
        const rrpUnit = item.controlSide === 'Motorized' && motorDp > 0
          ? Number((blindAndRemoteRrp + getMotorGrossRrpForDiscount(motorDp, discountPct)).toFixed(2))
          : rawRrpUnit;
        const unitWholesale = item.controlSide === 'Motorized' && motorDp > 0
          ? Number((applyTradeDiscount(blindAndRemoteRrp, discountPct) + motorDp).toFixed(2))
          : applyTradeDiscount(rawRrpUnit, discountPct);
        const lineTotal = Number((unitWholesale * qty).toFixed(2));
        const dealerSlab: GstSlab = session?.dealer?.gstSlab || 'auto';
        const isCustomBlind =
          item.productId === 'customized-printed-blind' ||
          (item.materialCode || '').toUpperCase() === 'CUSTOMBLIND';
        const effectiveItemSlab: GstSlab =
          dealerSlab !== 'auto'
            ? dealerSlab
            : !isStdProduct &&
                !isCustomBlind &&
                (item.blindGstRate === 5 || item.blindGstRate === 9 || item.blindGstRate === 18)
              ? (String(item.blindGstRate) as GstSlab)
              : 'auto';
        const gst = calculateLineGst({
          shadeType: item.shadeType,
          controlSide: item.controlSide,
          unitWholesalePrice: unitWholesale,
          motorRrpPrice: motorDp,
          motorDpPrice: motorDp,
          discountPercent: discountPct,
          quantity: qty,
          remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
          motorType,
          gstSlab: effectiveItemSlab,
        });
        const wt = calculateLineWeight(
          item.shadeType,
          item.areaSqFt,
          qty,
          transportSettings,
          item.controlSide
        );
        const parts = Math.max(1, item.splitParts || 1);
        return {
          ...item,
          quantity: qty,
          windowQuantity: Math.max(1, Math.round(qty / parts)),
          rrpUnitPrice: rrpUnit,
          discountPercent: discountPct,
          unitWholesalePrice: unitWholesale,
          lineTotal,
          blindGstRate: gst.blindGstRate,
          blindGstAmount: gst.blindGstAmount,
          motorUnitPrice: gst.motorUnitPrice,
          motorGstAmount: gst.motorGstAmount,
          gstAmount: gst.gstAmount,
          lineTotalWithGst: gst.lineTotalWithGst,
          unitWeightGrams: wt.unitWeightGrams,
          lineWeightKg: wt.lineWeightKg,
        };
      })
    );
  }

  function handleOrderSubmitted(orderNumber: string, updatedDealer: DealerAccount) {
    clearAllDraftPersistence(updatedDealer.uid || sessionRef.current?.dealer?.uid);
    setDraftItems([]);
    setDraftDrawerOpen(false);
    setQuickOrderResetSignal((prev) => prev + 1);
    setSubmittedOrderBanner(orderNumber);
    setSession((prev) => (prev ? { ...prev, dealer: updatedDealer } : prev));
    setDealerView('orders');
    setTimeout(() => setSubmittedOrderBanner(null), 8000);
  }

  function handleDealerUpdated(updatedDealer: DealerAccount) {
    setSession((prev) => (prev ? { ...prev, dealer: updatedDealer } : prev));
  }

  if (checkingSession) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#070B12] via-[#0F172A] to-[#080E18] flex flex-col items-center justify-center p-6 text-center select-none">
        {/* Subtle architectural window-blind slat texture */}
        <div className="pointer-events-none absolute inset-0 ssg-blinds-texture opacity-80" />
        {/* Warm SSG orange ambient glow */}
        <div className="pointer-events-none absolute h-72 w-72 sm:h-96 sm:w-96 rounded-full bg-[#EC7211]/15 blur-3xl ssg-splash-glow" />

        <div className="relative z-10 flex flex-col items-center ssg-splash-reveal">
          {/* Brand Emblem Plate */}
          <div className="relative flex items-center justify-center">
            <div className="absolute -inset-2 rounded-[26px] bg-gradient-to-tr from-[#EC7211]/35 via-white/10 to-[#F59E0B]/25 blur-md opacity-70" />
            <div className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-[22px] bg-white shadow-2xl shadow-black/50 ring-1 ring-white/40 p-3 flex items-center justify-center">
              <img
                src={COMPANY_LOGO_URL}
                alt="SSG Window Blinds"
                className="h-full w-full object-contain"
                loading="eager"
                decoding="async"
              />
            </div>
          </div>

          {/* Brand Name & Tagline */}
          <h1 className="mt-6 text-2xl sm:text-[28px] font-extrabold tracking-tight text-white leading-tight">
            {t.brandName}
          </h1>
          <p className="mt-1.5 text-[11px] sm:text-xs font-bold tracking-[0.26em] uppercase text-[#F59E0B]">
            Satisfies Your Taste
          </p>
          <p className="mt-1 text-[10px] sm:text-[11px] font-medium text-slate-300/85">
            {t.partnerTag}
          </p>

          {/* 07 — Tilted Orbit loading indicator */}
          <div className="mt-7">
            <TiltedOrbitLoader size={66} tone="light" />
          </div>

          {/* Only shown if loading takes longer than 3 seconds */}
          {showSkipToLogin && (
            <button
              type="button"
              onClick={() => setCheckingSession(false)}
              className="mt-6 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold tracking-wide text-slate-200 hover:text-white bg-white/5 hover:bg-white/10 border border-white/15 rounded-full transition-colors cursor-pointer"
            >
              <span>Continue to Login</span>
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>

        {/* Subtle bottom footer mark */}
        <p className="pointer-events-none absolute bottom-6 inset-x-0 text-[10px] font-semibold tracking-[0.22em] uppercase text-slate-500">
          Premium Window Blinds
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthGate
        onDealerLogin={handleDealerLogin}
        onAdminLogin={handleAdminLogin}
      />
    );
  }

  const isAdmin = session.role === 'admin';
  const activeDealer = session.dealer;
  const activeDiscountPercent = activeDealer
    ? typeof activeDealer.discountPercent === 'number'
      ? activeDealer.discountPercent
      : getDefaultDiscountForDealerCode(activeDealer.dealerCode)
    : 0;
  const totalDraftUnits = draftItems.reduce((sum, i) => sum + i.quantity, 0);

  const dealerNavLabels: Record<DealerView, string> = {
    'quick-order': t.navQuickOrder,
    catalog: t.navCatalogue,
    configurator: t.navConfigurator,
    orders: t.navOrders,
    account: t.navAccount,
  };

  const adminNavLabels: Record<AdminSection, string> = {
    orders: t.navIncomingOrders,
    accounts: t.navCustomerAccounts,
    dispatches: t.navActiveDispatches,
    products: 'Products & Builder',
    catalogue: 'Shade Photos',
    mobiles: t.navAdminMobiles,
  };

  const lastSyncLabel = adminLastSyncedAt
    ? new Date(adminLastSyncedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  return (
    <div className="relative isolate min-h-screen w-full overflow-x-clip flex flex-col bg-[#EDF1F6] text-[#0F172A]">
      {/* Rich architectural interior backdrop with SSG branding (hidden during printing) */}
      {(() => {
        const bgPhoto =
          workspaceRole === 'admin'
            ? adminSection === 'accounts'
              ? '/src/assets/images/shade_venetian_basswood_1796669424367.jpg'
              : adminSection === 'catalogue' || adminSection === 'products'
                ? '/src/assets/images/interior_room_blinds_backdrop_1796841611585.jpg'
                : adminSection === 'dispatches'
                  ? '/src/assets/images/curtain_track_arabian_wave_1797917724224.jpg'
                  : adminSection === 'mobiles'
                    ? '/src/assets/images/shade_roman_linen_1796669424851.jpg'
                    : '/src/assets/images/portal_hero_livingroom_1797917725023.jpg'
            : dealerView === 'catalog'
              ? '/src/assets/images/portal_hero_livingroom_1797917725023.jpg'
              : dealerView === 'orders'
                ? '/src/assets/images/curtain_track_arabian_wave_1797917724224.jpg'
                : dealerView === 'account'
                  ? '/src/assets/images/shade_roman_linen_1796669424851.jpg'
                  : dealerView === 'configurator'
                    ? '/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg'
                    : '/src/assets/images/interior_room_blinds_backdrop_1796841611585.jpg';

        return (
          <div
            aria-hidden="true"
            className="ambient-bg-layer no-print fixed inset-0 -z-10 pointer-events-none overflow-hidden"
          >
            <img
              key={bgPhoto}
              src={bgPhoto}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center scale-[1.01] brightness-[0.94] contrast-[1.04]"
            />
            {/* Light / Dark architectural glass scrim */}
            <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A]/28 via-[#F8FAFC]/16 to-[#0F172A]/32 dark:from-[#040711]/86 dark:via-[#090E1A]/82 dark:to-[#040711]/90 transition-colors duration-300" />
          </div>
        );
      })()}

      <header className="sticky top-0 z-30 ssg-liquid-header text-white no-print pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-[52px] sm:h-16 flex items-center justify-between gap-2 sm:gap-5">
          <button
            type="button"
            onClick={() => {
              if (workspaceRole === 'admin') setAdminSection('orders');
              else setDealerView('quick-order');
            }}
            className="inline-flex items-center gap-2 text-white min-w-0 shrink cursor-pointer hover:opacity-95 transition-opacity"
          >
            <img
              src={COMPANY_LOGO_URL}
              alt="SSG Window Blinds Logo"
              referrerPolicy="no-referrer"
              className="h-7 w-7 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl bg-white object-contain p-0.5 ring-1 ring-white/30 shadow-sm shrink-0"
            />
            <span className="flex flex-col items-start min-w-0 leading-tight">
              <span className="text-[15px] sm:text-[17px] lg:text-[18px] font-extrabold tracking-tight text-white truncate whitespace-nowrap">
                {t.brandName}
              </span>
              <span className="text-[9.5px] sm:text-[11px] font-medium text-slate-300/90 truncate whitespace-nowrap">
                {t.partnerTag}
              </span>
            </span>
          </button>

          {workspaceRole === 'admin' && isAdmin ? (
            <nav
              aria-label="Admin sections"
              className="hidden lg:flex items-center p-1 rounded-full bg-white/[0.06] border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] min-w-0 max-w-full overflow-x-auto ssg-no-scrollbar"
            >
              {(['orders', 'accounts', 'dispatches', 'products', 'catalogue', 'mobiles'] as const).map(
                (section) => {
                  const active = adminSection === section;
                  const pendingCount = adminDealers.filter((d) => d.accountStatus === 'review').length;
                  const showBadge = pendingCount > 0 && (section === 'mobiles' || section === 'accounts');
                  return (
                    <button
                      key={section}
                      type="button"
                      onClick={() => setAdminSection(section)}
                      className={`relative inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-full text-[12px] xl:text-[13px] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'text-white font-semibold ssg-liquid-glass-pill'
                          : 'text-slate-300/85 font-medium hover:text-white border border-transparent'
                      }`}
                    >
                      <span>{adminNavLabels[section]}</span>
                      {showBadge && (
                        <span className="min-w-[17px] h-[17px] px-1 inline-flex items-center justify-center text-[10px] font-mono font-bold tabular-nums rounded-full bg-amber-400 text-[#0F172A] leading-none">
                          {pendingCount}
                        </span>
                      )}
                    </button>
                  );
                }
              )}
            </nav>
          ) : (
            <nav
              aria-label="Dealer sections"
              className="hidden lg:flex items-center p-1 rounded-full bg-white/[0.06] border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
            >
              {(['quick-order', 'catalog', 'orders', 'account'] as const).map((view) => {
                const active =
                  dealerView === view || (dealerView === 'configurator' && view === 'catalog');
                return (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setDealerView(view)}
                    className={`px-4 py-1.5 rounded-full text-[13px] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white font-semibold ssg-liquid-glass-pill-blue'
                        : 'text-slate-300/85 font-medium hover:text-white border border-transparent'
                    }`}
                  >
                    {dealerNavLabels[view]}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden sm:inline-flex">
              <PWAInstallButton />
            </div>
            <LanguageSwitcher darkSurface />
            {workspaceRole === 'dealer' && activeDealer && (
              <button
                type="button"
                onClick={() => setDraftDrawerOpen(true)}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full shadow-[0_4px_16px_rgba(37,99,235,0.38)] ring-1 ring-white/20 transition-all active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer font-mono tabular-nums"
              >
                <span className="sm:hidden">PO ({draftItems.length})</span>
                <span className="hidden sm:inline">{t.draftPoBtn(draftItems.length, totalDraftUnits)}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="relative z-20 bg-white/86 dark:bg-slate-900/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800 shadow-[0_2px_12px_rgba(15,23,42,0.05)] no-print transition-colors">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 py-1.5 sm:py-2">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 sm:gap-3 text-xs">
            {/* Clean identity label: Admin position only OR Dealer AMD Code + Business Name only */}
            <div className="hidden sm:flex items-center gap-x-2 text-[#475569] dark:text-slate-300 min-w-0 whitespace-nowrap shrink">
              {workspaceRole === 'admin' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-white truncate max-w-[260px]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-blue-400 shrink-0" />
                  <span className="truncate">{adminPositionLabel || t.plantOperationsAdmin}</span>
                </span>
              ) : (
                <>
                  {activeDealer?.dealerCode && (
                    <span className="font-mono text-[11px] font-bold text-[#1D4ED8] dark:text-blue-400 tabular-nums shrink-0">
                      {activeDealer.dealerCode}
                    </span>
                  )}
                  {activeDealer?.dealerCode && activeDealer?.companyName && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 shrink-0">·</span>
                  )}
                  <span className="font-semibold text-[#0F172A] dark:text-white truncate max-w-[240px] lg:max-w-[300px]">
                    {activeDealer?.companyName || t.dealerPortal}
                  </span>
                </>
              )}
            </div>

            {/* Action toolbar (never overlaps left identity label on desktop; scrolls cleanly only on narrow phone) */}
            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto sm:overflow-visible sm:flex-wrap xl:flex-nowrap ssg-no-scrollbar w-full sm:w-auto sm:justify-end shrink-0">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setCmdPaletteOpen(true)}
                    title="Quick search orders, dealers, or jump anywhere (Ctrl+K)"
                    aria-label="Quick search"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-3 rounded-full text-xs font-semibold bg-white/95 dark:bg-slate-800/95 text-[#0F172A] dark:text-slate-100 border border-slate-200/90 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
                    <span className="hidden sm:inline">Quick Find</span>
                    <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 rounded">
                      ⌘K
                    </kbd>
                  </button>

                  <div className="inline-flex items-center h-8 rounded-full bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleSound}
                      title={soundEnabled ? 'Mute new-order ringtone' : 'Enable new-order ringtone'}
                      aria-label={soundEnabled ? 'Mute ringtone' : 'Enable ringtone'}
                      className={`inline-flex items-center gap-1.5 h-full px-2 sm:px-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        soundEnabled
                          ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 hover:bg-[#DBEAFE] dark:hover:bg-blue-900/60'
                          : 'text-[#475569] dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      {soundEnabled ? (
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="hidden sm:inline">{soundEnabled ? 'Ring ON' : 'Muted'}</span>
                    </button>
                    <span aria-hidden="true" className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
                    <button
                      type="button"
                      onClick={handleTestRing}
                      title="Test order alert sound on this device"
                      aria-label="Test alert sound"
                      className="inline-flex items-center gap-1 h-full px-2 sm:px-2.5 text-xs font-semibold text-[#334155] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-[#0F172A] dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <BellRing className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="hidden md:inline">Test</span>
                    </button>
                  </div>

                  {browserNotifPermission === 'default' && (
                    <button
                      type="button"
                      onClick={handleEnableBrowserPopups}
                      title="Enable browser alerts"
                      aria-label="Enable alerts"
                      className="inline-flex items-center gap-1 h-8 px-2 sm:px-2.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Bell className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Alerts</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={adminSyncBusy}
                    onClick={() => void handleManualRefreshAll()}
                    title="Sync latest orders now"
                    aria-label="Refresh"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-full text-xs font-semibold bg-white/95 dark:bg-slate-800/95 text-[#334155] dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 hover:border-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-[#0F172A] dark:hover:text-white disabled:opacity-60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${adminSyncBusy ? 'animate-spin text-[#2563EB] dark:text-blue-400' : ''}`} />
                    <span className="hidden sm:inline">{t.ordRefresh}</span>
                  </button>

                  <div className="inline-flex items-center h-8 p-0.5 bg-slate-200/80 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-full shrink-0 ml-auto sm:ml-0">
                    <button
                      type="button"
                      onClick={() => setWorkspaceRole('admin')}
                      className={`inline-flex items-center gap-1 h-full px-2.5 sm:px-3 rounded-full text-[11px] sm:text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                        workspaceRole === 'admin'
                          ? 'bg-[#0F172A] dark:bg-white text-white dark:text-slate-950 shadow-sm'
                          : 'text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span className="sm:hidden">Admin</span>
                      <span className="hidden sm:inline">{t.adminPanel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceRole('dealer')}
                      className={`inline-flex items-center gap-1 h-full px-2.5 sm:px-3 rounded-full text-[11px] sm:text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                        workspaceRole === 'dealer'
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : 'text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      <Store className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span className="sm:hidden">Partner</span>
                      <span className="hidden sm:inline">{t.dealerPortal}</span>
                    </button>
                  </div>
                </>
              )}

              {!isAdmin && workspaceRole === 'dealer' && (
                <>
                  <span className="sm:hidden text-[11px] font-mono font-semibold text-[#0F172A] dark:text-slate-100 truncate mr-auto">
                    {activeDealer?.dealerCode}
                    {activeDealer?.companyName ? ` · ${activeDealer.companyName}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-full text-xs font-semibold text-[#334155] dark:text-slate-200 hover:text-red-700 dark:hover:text-red-400 bg-white/95 dark:bg-slate-800/95 hover:bg-red-50 dark:hover:bg-red-950/40 border border-slate-200/90 dark:border-slate-700 hover:border-red-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.signOut}</span>
                  </button>
                </>
              )}

              <div className="inline-flex shrink-0">
                <AndroidAppDownloadCard showAlwaysWhenApkAvailable variant="inline" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {isAdmin && newOrderAlerts.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-24 right-3 left-3 sm:left-auto sm:right-5 sm:top-20 sm:bottom-auto z-50 sm:w-[400px] space-y-2.5 no-print"
        >
          {newOrderAlerts.slice(0, 3).map((alertOrder) => (
            <div
              key={alertOrder.id}
              className="bg-[#0F172A] text-white border border-[#3B82F6] rounded-xl p-4 shadow-2xl space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-[#2563EB]/25 text-[#60A5FA] shrink-0">
                    <BellRing className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-[11px] font-semibold text-[#93C5FD]">
                      New Customer Order Received
                    </div>
                    <div className="font-mono text-sm font-bold text-white">
                      {alertOrder.orderNumber}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissAlertOrder(alertOrder.id)}
                  aria-label="Dismiss order notification"
                  className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-800/80 border border-slate-700 rounded-lg px-3 py-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white truncate">
                    {alertOrder.dealerCompany}
                  </span>
                  <span className="font-mono font-bold text-[#93C5FD] shrink-0">
                    {alertOrder.dealerCode || '—'}
                  </span>
                </div>
                <div className="text-slate-300 leading-snug">
                  <span className="text-slate-400">Shade: </span>
                  <span className="text-white font-medium">
                    {alertOrder.shadeSummary || alertOrder.summaryPreview}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-700/80 font-mono text-[11px]">
                  <span className="text-[#86EFAC] font-semibold">
                    {typeof alertOrder.totalSqFt === 'number' && alertOrder.totalSqFt > 0
                      ? `${alertOrder.totalSqFt.toFixed(2)} sq ft`
                      : 'Sq. Ft. —'}
                  </span>
                  <span className="text-slate-300">
                    {alertOrder.totalUnits} pcs · PO {alertOrder.poNumber}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleDismissAlertOrder(alertOrder.id)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white rounded-lg cursor-pointer"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenAlertOrder(alertOrder)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  Open Order
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <main className="relative flex-1 w-full overflow-x-hidden">
        {submittedOrderBanner && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 no-print">
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-4 flex items-center justify-between gap-4 text-sm text-[#166534]">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>
                  {t.submittedBannerPrefix}{' '}
                  <strong className="font-mono">{submittedOrderBanner}</strong>{' '}
                  {t.submittedBannerSuffix}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedOrderBanner(null)}
                className="text-xs font-medium underline cursor-pointer"
              >
                {t.dismiss}
              </button>
            </div>
          </div>
        )}

        {workspaceRole === 'admin' && isAdmin ? (
          <div key={`admin-${adminSection}`} className="max-w-7xl mx-auto px-2.5 sm:px-5 py-3 sm:py-4 ssg-page-enter">
            <AdminPanel
              token={session.token}
              activeSection={adminSection}
              onSectionChange={setAdminSection}
              transportSettings={transportSettings}
              onTransportSettingsChange={setTransportSettings}
              shadeImages={shadeImages}
              onShadeImagesChange={setShadeImages}
              customProducts={customProducts}
              onCustomProductsChange={setCustomProducts}
              ordersOverride={adminOrders}
              onOrdersChange={setAdminOrders}
              dealersOverride={adminDealers}
              onDealersChange={setAdminDealers}
              loadingOrdersOverride={adminLoadingOrders}
              loadingDealersOverride={adminLoadingDealers}
              lastSyncedAt={adminLastSyncedAt}
              onManualRefreshAll={handleManualRefreshAll}
              externalOrderToOpen={externalOrderToOpen}
              onExternalOrderOpened={handleExternalOrderOpened}
            />
          </div>
        ) : activeDealer ? (
          <div key={`dealer-${dealerView}`} className="max-w-7xl mx-auto px-2.5 sm:px-5 py-3 sm:py-4 ssg-page-enter">
            {dealerView === 'quick-order' && (
              <QuickOrderSheet
                dealerUid={activeDealer.uid}
                resetSignal={quickOrderResetSignal}
                token={session.token}
                discountPercent={activeDiscountPercent}
                gstSlab={activeDealer.gstSlab}
                transportSettings={transportSettings}
                shippingAddress={activeDealer.shippingAddress}
                shadeImages={shadeImages}
                customProducts={customProducts}
                allowedCatalogs={isAdmin ? undefined : activeDealer.allowedCatalogs}
                draftItemCount={draftItems.length}
                onAddCustomLineItem={handleAddLineItem}
                onOpenDraftPo={() => setDraftDrawerOpen(true)}
                onProceedToSubmitPo={handleSendQuickRowsToDraftPo}
              />
            )}

            {dealerView === 'catalog' && (
              <DealerCatalog
                discountPercent={activeDiscountPercent}
                customProducts={customProducts}
                allowedCatalogs={isAdmin ? undefined : activeDealer.allowedCatalogs}
                onSelectProduct={handleSelectProduct}
                onSelectCustomProduct={(cp) => setConfiguringCustomProduct(cp)}
              />
            )}

            {dealerView === 'configurator' && (
              <BlindConfigurator
                initialProduct={activeProduct}
                allowedCatalogs={isAdmin ? undefined : activeDealer.allowedCatalogs}
                discountPercent={activeDiscountPercent}
                gstSlab={activeDealer.gstSlab}
                transportSettings={transportSettings}
                shadeImages={shadeImages}
                onAddLineItem={handleAddLineItem}
                onBackToCatalog={() => setDealerView('catalog')}
                onOpenDraftPo={() => setDraftDrawerOpen(true)}
                draftItemCount={draftItems.length}
              />
            )}

            {(dealerView === 'orders' || dealerView === 'account') && (
              <DealerOrdersAndAccount
                dealer={activeDealer}
                token={session.token}
                activeTab={dealerView}
                isAdmin={isAdmin}
                transportSettings={transportSettings}
                onGoToCatalog={() => setDealerView('quick-order')}
                onDealerUpdated={handleDealerUpdated}
              />
            )}
          </div>
        ) : null}
      </main>

      <footer className="relative bg-white/90 dark:bg-slate-900/95 backdrop-blur-md border-t border-[#E2E5E9]/90 dark:border-slate-800 mt-16 pb-24 lg:pb-0 no-print transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#475569] dark:text-slate-300">
          <div className="flex items-center gap-2.5">
            <img
              src={COMPANY_LOGO_URL}
              alt="SSG Window Blinds"
              referrerPolicy="no-referrer"
              className="h-6 w-6 rounded bg-white object-contain p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="flex flex-col leading-snug">
              <span className="text-[13px] sm:text-sm font-bold text-[#0F172A] dark:text-white">
                {t.footerLeft}
              </span>
              <span className="text-[11px] font-medium text-[#475569] dark:text-slate-400">
                {t.partnerTag}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isAdmin && (
              <span
                title={lastSyncLabel ? `Last server sync: ${lastSyncLabel}` : 'Auto-sync active'}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#15803D] dark:text-emerald-400 tabular-nums shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
                <span>
                  Live <LiveClock />
                </span>
              </span>
            )}
            <a
              href={COMPANY_WEBSITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] dark:text-blue-400 hover:text-[#1E40AF] underline whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>ssgblindkraft.com</span>
            </a>
            <span className="font-mono text-[#334155] dark:text-slate-400">{t.footerRight}</span>
            {isAdmin && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/50 border border-red-200 dark:border-red-900/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>{t.signOut}</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {activeDealer && configuringCustomProduct && (
        <CustomProductConfiguratorModal
          product={configuringCustomProduct}
          discountPercent={activeDiscountPercent}
          gstSlab={activeDealer.gstSlab}
          transportSettings={transportSettings}
          onClose={() => setConfiguringCustomProduct(null)}
          onAddLineItem={(item) => {
            handleAddLineItem(item);
            setDraftDrawerOpen(true);
          }}
        />
      )}

      {activeDealer && (
        <DraftPoDrawer
          open={draftDrawerOpen}
          onClose={() => setDraftDrawerOpen(false)}
          items={draftItems}
          onRemoveItem={handleRemoveLineItem}
          onUpdateItemQty={handleUpdateLineItemQty}
          onClearItems={() => setDraftItems([])}
          dealer={activeDealer}
          token={session.token}
          transportSettings={transportSettings}
          onOrderSubmitted={handleOrderSubmitted}
          onDealerUpdated={handleDealerUpdated}
        />
      )}

      {isAdmin && (
        <AdminCommandPalette
          open={cmdPaletteOpen}
          onClose={() => setCmdPaletteOpen(false)}
          orders={adminOrders}
          dealers={adminDealers}
          sectionLabels={adminNavLabels}
          onNavigateSection={(section) => {
            setWorkspaceRole('admin');
            setAdminSection(section);
          }}
          onOpenOrder={(order) => {
            setWorkspaceRole('admin');
            setAdminSection('orders');
            setExternalOrderToOpen(order);
          }}
          onSwitchToDealer={() => setWorkspaceRole('dealer')}
          onRefreshAll={() => void handleManualRefreshAll()}
        />
      )}

      {workspaceRole === 'admin' && isAdmin ? (
        <MobileSlidingTabBar
          ariaLabel="Admin sections"
          accent="slate"
          items={buildAdminMobileTabs(
            adminNavLabels,
            adminDealers.filter((d) => d.accountStatus === 'review').length
          )}
          activeId={adminSection}
          onSelect={(section) => setAdminSection(section)}
        />
      ) : (
        <MobileSlidingTabBar
          ariaLabel="Dealer sections"
          accent="blue"
          items={buildDealerMobileTabs(dealerNavLabels)}
          activeId={dealerView === 'configurator' ? 'catalog' : dealerView}
          onSelect={(view) => setDealerView(view)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <PlatformApp />
          <ToastHost />
          <InAppUpdatePrompt />
          <OfflineIndicator />
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
