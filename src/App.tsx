import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import {
  Bell,
  BellRing,
  CheckCircle2,
  LogOut,
  RefreshCw,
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
  purgePreResetAccountsFromFirestore,
} from './services/firestoreData';
import { apiRequest, resolveApiUrl, setStoredSessionEnvelope } from './api';
import {
  COMPANY_LOGO_URL,
  DEFAULT_TRANSPORT_SETTINGS,
  SHADE_CATALOG,
  applyTradeDiscount,
  calculateLineGst,
  calculateLineWeight,
  getDefaultDiscountForDealerCode,
  getGstSlabLabel,
} from './data/catalog';
import { DEFAULT_CATALOGUE_SHADE_IMAGES } from './data/cataloguePhotos';
import { STANDARD_CATALOG_PRODUCT_IDS } from './data/customProductTemplates';
import { I18nProvider, LanguageSwitcher, useI18n } from './i18n/I18nContext';
import type {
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
import { generateSafeId } from './utils/formatters';
import {
  clearAllDraftPersistence,
  loadDraftPoItems,
  loadDraftPoPhoto,
  saveDraftPoItems,
  saveDraftPoPhoto,
} from './utils/draftStorage';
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
import { OfflineIndicator } from './components/OfflineIndicator';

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
  const [pendingOrderPhoto, setPendingOrderPhoto] = useState<{
    dataUrl: string;
    fileName: string;
  } | null>(null);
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
  const prevSavedPhotoUidRef = useRef<string>('');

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
        setPendingOrderPhoto(null);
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
          if (syncRes && syncRes.ok) {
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
                .then(async (r) => (r.ok ? r.json() : null))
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

          if (serverRes?.status === 'approved' && serverRes?.dealer) {
            if (serverRes.sessionEnvelope) {
              setStoredSessionEnvelope(serverRes.sessionEnvelope);
            }
            setSession({
              token: serverRes.token || idToken,
              role: 'dealer',
              adminEmail: email || serverRes.dealer.email,
              phone: serverRes.dealer.phone,
              dealer: serverRes.dealer,
            });
            setWorkspaceRole('dealer');
            return;
          }

          if (dealer && dealer.accountStatus === 'approved') {
            setSession({
              token: idToken,
              role: 'dealer',
              adminEmail: email,
              phone: dealer.phone,
              dealer,
            });
            setWorkspaceRole('dealer');
          } else if (!sessionRef.current) {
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
            fetchTransportSettings(),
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

    // Immediate & background refresh for Express OTP signups, requests & orders
    // (relaxed to 8s when Firestore real-time listeners are active to keep server snappy)
    void pollServerDealers();
    void pollServerOrdersAlways();
    const syncIntervalMs = auth.currentUser ? 8000 : 4000;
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

  // Hydrate saved Draft PO items & attached photo per dealer across page reloads
  useEffect(() => {
    if (!watchedDealerUid) {
      hydratedDraftUidRef.current = null;
      return;
    }
    const savedItems = loadDraftPoItems(watchedDealerUid);
    const savedPhoto = loadDraftPoPhoto(watchedDealerUid);
    hydratedDraftUidRef.current = watchedDealerUid;
    setDraftItems(savedItems);
    setPendingOrderPhoto(savedPhoto);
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

  // Auto-save Draft PO attached photo whenever changed for the hydrated dealer
  useEffect(() => {
    if (!watchedDealerUid || hydratedDraftUidRef.current !== watchedDealerUid) {
      prevSavedPhotoUidRef.current = '';
      return;
    }
    if (prevSavedPhotoUidRef.current !== watchedDealerUid) {
      prevSavedPhotoUidRef.current = watchedDealerUid;
      return;
    }
    saveDraftPoPhoto(watchedDealerUid, pendingOrderPhoto);
  }, [pendingOrderPhoto, watchedDealerUid]);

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
        const prod = SHADE_CATALOG.find((p) => p.id === item.productId);
        const motorRrp =
          prod?.motorPricePerUnit ??
          (item.shadeType.toLowerCase().includes('wooden') ? 14000 : 12000);
        const rrpUnit = item.rrpUnitPrice ?? item.unitWholesalePrice;
        const nextUnitWholesale = applyTradeDiscount(rrpUnit, watchedDiscountPercent);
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
          motorRrpPrice: motorRrp,
          discountPercent: watchedDiscountPercent,
          quantity: item.quantity,
          remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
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
      const [fsDealers, srvRes] = await Promise.all([
        auth.currentUser ? fetchAllDealers().catch(() => firestoreDealersRef.current) : Promise.resolve([]),
        session?.token
          ? apiRequest<{ dealers: DealerAccount[] }>('/api/admin/dealers', session.token).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (Array.isArray(fsDealers)) {
        firestoreDealersRef.current = fsDealers;
      }
      if (srvRes && Array.isArray(srvRes.dealers)) {
        serverDealersRef.current = srvRes.dealers;
      }
      const merged = mergeDealersLists(firestoreDealersRef.current, serverDealersRef.current);
      setAdminDealers(merged);
      setAdminLastSyncedAt(new Date().toISOString());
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
    setPendingOrderPhoto(null);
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
  }

  function handleSendQuickRowsToDraftPo(items: ConfiguredLineItem[]) {
    if (items.length === 0 && !pendingOrderPhoto) return;
    if (items.length === 0 && pendingOrderPhoto) {
      const photoItem: ConfiguredLineItem = {
        localId: generateSafeId('PHOTO-SPEC'),
        roomTag: 'Handwritten / Notebook Order Sheet',
        shadeType: 'Roller Ready (With Pelmet)',
        productId: 'roller-ready-with-pelmet',
        productName: 'Handwritten / Notebook Measurement Order',
        materialName: 'Attached Handwritten Order Sheet',
        materialCode: 'PHOTO-ORDER',
        swatchHex: '#2563EB',
        unitSystem: 'in',
        width: 48,
        height: 60,
        widthInches: 48,
        heightInches: 60,
        areaSqFt: 20,
        withPelmet: true,
        pelmetType: 'Standard Pelmet',
        mountType: 'Inside Mount',
        controlSide: 'Right',
        calculatedMoq: 1,
        moqBreakdown: {
          baseCategoryMoq: 1,
          dimensionAdjustment: 0,
          dimensionRuleLabel: '',
          pelmetAdjustment: 0,
          pelmetRuleLabel: '',
          finalMoq: 1,
        },
        quantity: 1,
        rrpUnitPrice: 0,
        discountPercent: activeDiscountPercent,
        unitWholesalePrice: 0,
        lineTotal: 0,
        blindGstRate: 5,
        blindGstAmount: 0,
        motorUnitPrice: 0,
        motorGstAmount: 0,
        gstAmount: 0,
        lineTotalWithGst: 0,
        unitWeightGrams: 500,
        lineWeightKg: 0.5,
        splitParts: 1,
        windowQuantity: 1,
        windowWidth: 48,
        windowWidthInches: 48,
        customSpecsText: 'Sizes & shades to be verified from attached photo. Admin will confirm price in quote.',
      };
      setDraftItems([photoItem]);
      setDraftDrawerOpen(true);
      return;
    }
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
        const prod = SHADE_CATALOG.find((p) => p.id === item.productId);
        const motorRrp = prod?.motorPricePerUnit ?? (item.shadeType.toLowerCase().includes('wooden') ? 14000 : 12000);
        const discountPct = session?.dealer
          ? typeof session.dealer.discountPercent === 'number'
            ? session.dealer.discountPercent
            : getDefaultDiscountForDealerCode(session.dealer.dealerCode)
          : (item.discountPercent ?? 0);
        const rrpUnit = item.rrpUnitPrice ?? item.unitWholesalePrice;
        const unitWholesale = applyTradeDiscount(rrpUnit, discountPct);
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
          motorRrpPrice: motorRrp,
          discountPercent: discountPct,
          quantity: qty,
          remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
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
    setPendingOrderPhoto(null);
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

          {/* Sleek Indeterminate Progress Track */}
          <div className="mt-7 h-[3px] w-44 sm:w-52 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#EC7211] via-[#F59E0B] to-[#EC7211] ssg-splash-bar" />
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
    <div className="relative min-h-screen w-full overflow-x-clip flex flex-col bg-[#EDF1F6] text-[#0F172A]">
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
            className="ambient-bg-layer no-print fixed inset-0 z-0 pointer-events-none overflow-hidden"
          >
            <img
              key={bgPhoto}
              src={bgPhoto}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center scale-[1.01] brightness-[0.94] contrast-[1.04]"
            />
            {/* Light architectural glass scrim keeps interior room vividly visible while framing cards */}
            <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A]/28 via-[#F8FAFC]/16 to-[#0F172A]/32" />
          </div>
        );
      })()}

      <header className="sticky top-0 z-30 bg-[#0F172A]/95 backdrop-blur-md text-white border-b border-slate-800 shadow-sm no-print pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-14 sm:min-h-16 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() => {
              if (workspaceRole === 'admin') setAdminSection('orders');
              else setDealerView('quick-order');
            }}
            className="inline-flex items-center gap-2 sm:gap-2.5 text-[13px] sm:text-base lg:text-lg font-bold tracking-tight text-white min-w-0 cursor-pointer"
          >
            <img
              src={COMPANY_LOGO_URL}
              alt="SSG Window Blinds Logo"
              referrerPolicy="no-referrer"
              className="h-7 w-7 sm:h-9 sm:w-9 rounded-lg bg-white object-contain p-0.5 border border-white/20 shrink-0"
            />
            <span className="truncate">{t.brandName}</span>
          </button>

          {workspaceRole === 'admin' && isAdmin ? (
            <nav
              aria-label="Admin sections"
              className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300"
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
                      className={`inline-flex items-center gap-1.5 py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'text-white border-[#3B82F6] font-semibold'
                          : 'text-slate-300 border-transparent hover:text-white hover:border-slate-500'
                      }`}
                    >
                      <span>{adminNavLabels[section]}</span>
                      {showBadge && (
                        <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full bg-amber-500 text-slate-950 animate-pulse">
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
              className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300"
            >
              {(['quick-order', 'catalog', 'orders', 'account'] as const).map((view) => {
                const active = dealerView === view;
                return (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setDealerView(view)}
                    className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-white border-[#3B82F6] font-semibold'
                        : 'text-slate-300 border-transparent hover:text-white hover:border-slate-500'
                    }`}
                  >
                    {dealerNavLabels[view]}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 ml-auto">
            <div className="hidden sm:inline-flex">
              <PWAInstallButton />
            </div>
            <LanguageSwitcher darkSurface />
            {workspaceRole === 'dealer' && activeDealer ? (
              <button
                type="button"
                onClick={() => setDraftDrawerOpen(true)}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer font-mono tabular-nums"
              >
                {t.draftPoBtn(draftItems.length, totalDraftUnits)}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>{t.signOut}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="relative z-20 bg-white/88 backdrop-blur-md border-b border-[#E2E6ED]/90 shadow-[0_1px_12px_rgba(15,23,42,0.04)] no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#475569]">
              <span className="font-semibold text-[#0F172A]">
                {workspaceRole === 'admin'
                  ? t.plantOperationsAdmin
                  : activeDealer?.companyName || t.dealerPortal}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#334155]">
                {workspaceRole === 'admin'
                  ? session.phone
                    ? `+91 ${session.phone}`
                    : session.adminEmail
                  : `${t.codePrefix}: ${activeDealer?.dealerCode}${
                      session.phone ? ` · +91 ${session.phone}` : ''
                    }`}
              </span>
              {activeDealer && workspaceRole === 'dealer' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono capitalize text-[#15803D] font-medium">
                    {activeDealer.accountStatus}
                  </span>
                  {activeDiscountPercent > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-[#1D4ED8]">
                        {t.discountBadgeShort(activeDiscountPercent)}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[#0F172A] bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                    {getGstSlabLabel(activeDealer.gstSlab)}
                  </span>
                </>
              )}
              {isAdmin && lastSyncLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#15803D]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                    <span>Real-Time Firestore Sync ({lastSyncLabel})</span>
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    title={soundEnabled ? 'Mute new-order ringtone' : 'Enable new-order ringtone'}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm ${
                      soundEnabled
                        ? 'bg-blue-100 text-blue-900 border-blue-400 hover:bg-blue-200'
                        : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 shrink-0 stroke-[2.5]" />
                    ) : (
                      <VolumeX className="w-4 h-4 shrink-0 stroke-[2.5]" />
                    )}
                    <span>{soundEnabled ? 'Ring: ON' : 'Ring: Muted'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestRing}
                    title="Test order alert sound on this device"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-slate-900 border-2 border-slate-300 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                  >
                    <BellRing className="w-4 h-4 text-amber-600 shrink-0 stroke-[2.5]" />
                    <span>Test Ring</span>
                  </button>

                  {browserNotifPermission === 'default' && (
                    <button
                      type="button"
                      onClick={handleEnableBrowserPopups}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-950 border-2 border-amber-300 hover:bg-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                    >
                      <Bell className="w-4 h-4 shrink-0 stroke-[2.5]" />
                      <span>Enable Alerts</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={adminSyncBusy}
                    onClick={() => void handleManualRefreshAll()}
                    title="Sync latest orders now"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-slate-900 border-2 border-slate-300 hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                  >
                    <RefreshCw className={`w-4 h-4 shrink-0 stroke-[2.5] ${adminSyncBusy ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">{t.ordRefresh}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-red-700 hover:text-red-800 bg-red-50 hover:bg-red-100 border-2 border-red-200 cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />
                    <span>{t.signOut}</span>
                  </button>

                  <div className="inline-flex items-center gap-1 p-1 bg-slate-200 border-2 border-slate-300 rounded-lg shrink-0">
                    <button
                      type="button"
                      onClick={() => setWorkspaceRole('admin')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        workspaceRole === 'admin'
                          ? 'bg-slate-900 text-white shadow'
                          : 'text-slate-800 hover:text-slate-950 hover:bg-slate-100'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0 stroke-[2.5]" />
                      <span>{t.adminPanel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceRole('dealer')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        workspaceRole === 'dealer'
                          ? 'bg-blue-600 text-white shadow'
                          : 'text-slate-800 hover:text-slate-950 hover:bg-slate-100'
                      }`}
                    >
                      <Store className="w-4 h-4 shrink-0 stroke-[2.5]" />
                      <span>{t.dealerPortal}</span>
                    </button>
                  </div>
                </>
              )}

              {workspaceRole === 'dealer' && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-900 hover:text-red-700 bg-white hover:bg-red-50 border-2 border-slate-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                >
                  <LogOut className="w-4 h-4 shrink-0 stroke-[2.5]" />
                  <span>{t.signOut}</span>
                </button>
              )}

              <AndroidAppDownloadCard showAlwaysWhenApkAvailable variant="inline" />
            </div>
          </div>

          <div className="lg:hidden pt-1 border-t border-[#F1F5F9]">
            {workspaceRole === 'admin' && isAdmin ? (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {(['orders', 'accounts', 'dispatches', 'products', 'catalogue', 'mobiles'] as const).map(
                  (s) => {
                    const pendingCount = adminDealers.filter((d) => d.accountStatus === 'review').length;
                    const showBadge = pendingCount > 0 && (s === 'mobiles' || s === 'accounts');
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setAdminSection(s)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          adminSection === s
                            ? 'bg-[#0F172A] text-white shadow-sm'
                            : 'bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0]'
                        }`}
                      >
                        <span>{adminNavLabels[s]}</span>
                        {showBadge && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full bg-amber-400 text-slate-950">
                            {pendingCount}
                          </span>
                        )}
                      </button>
                    );
                  }
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {(['quick-order', 'catalog', 'orders', 'account'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setDealerView(v)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      dealerView === v
                        ? 'bg-[#2563EB] text-white shadow-sm'
                        : 'bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0]'
                    }`}
                  >
                    {dealerNavLabels[v]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {isAdmin && newOrderAlerts.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-4 right-3 left-3 sm:left-auto sm:right-5 sm:top-20 sm:bottom-auto z-50 sm:w-[400px] space-y-2.5 no-print"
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

      <main className="relative z-10 flex-1 w-full overflow-x-hidden">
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
          <div key={`admin-${adminSection}`} className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-7 ssg-page-enter">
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
          <div key={`dealer-${dealerView}`} className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-7 ssg-page-enter">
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
                draftItemCount={draftItems.length}
                pendingPhoto={pendingOrderPhoto}
                onPendingPhotoChange={setPendingOrderPhoto}
                onAddCustomLineItem={handleAddLineItem}
                onOpenDraftPo={() => setDraftDrawerOpen(true)}
                onProceedToSubmitPo={handleSendQuickRowsToDraftPo}
              />
            )}

            {dealerView === 'catalog' && (
              <DealerCatalog
                discountPercent={activeDiscountPercent}
                customProducts={customProducts}
                onSelectProduct={handleSelectProduct}
                onSelectCustomProduct={(cp) => setConfiguringCustomProduct(cp)}
              />
            )}

            {dealerView === 'configurator' && (
              <BlindConfigurator
                initialProduct={activeProduct}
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

      <footer className="relative z-10 bg-white/90 backdrop-blur-md border-t border-[#E2E5E9]/90 mt-16 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#475569]">
          <div className="flex items-center gap-2.5">
            <img
              src={COMPANY_LOGO_URL}
              alt="SSG Window Blinds"
              referrerPolicy="no-referrer"
              className="h-6 w-6 rounded bg-white object-contain p-0.5 border border-slate-200 shrink-0"
            />
            <span className="font-semibold text-[#0F172A]">{t.footerLeft}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <AndroidAppDownloadCard showAlwaysWhenApkAvailable variant="inline" />
            <span className="font-mono text-[#334155]">SSG Window Blinds · {t.footerRight}</span>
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
          pendingPhoto={pendingOrderPhoto}
          onPendingPhotoChange={setPendingOrderPhoto}
          onOrderSubmitted={handleOrderSubmitted}
          onDealerUpdated={handleDealerUpdated}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <PlatformApp />
        <OfflineIndicator />
      </I18nProvider>
    </ErrorBoundary>
  );
}
