import { useCallback, useEffect, useState } from 'react';
import { SkeletonSweepRows } from './MotionPrimitives';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Smartphone,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api';
import { auth } from '../firebase';
import {
  COMPANY_LOGO_URL,
  COMPANY_PHONE,
  DEFAULT_TRANSPORT_SETTINGS,
  detectDeliveryRegion,
  getGstSlabLabel,
} from '../data/catalog';
import {
  fetchDealerOrders,
  subscribeDealerOrders,
  fetchOrderItems,
  cancelSubmittedOrder,
  dealerRespondToOrderQuote,
  fetchOrderAttachment,
  saveOrderAttachment,
  fetchDispatchPhoto,
  fetchDealerNotifications,
  markNotificationRead,
  mergeOrdersLists,
  updateDealerSelfProfile,
  adminApplyOrderDiscount,
} from '../services/firestoreData';
import { useI18n } from '../i18n/I18nContext';
import { AndroidAppDownloadCard } from './AndroidAppDownloadCard';
import type {
  DealerAccount,
  DispatchPhotoRecord,
  NotificationRecord,
  OrderArtworkFileRecord,
  OrderAttachmentRecord,
  OrderItemRecord,
  OrderRecord,
  SavedDeliveryAddress,
  TransportSettings,
} from '../types';
import { formatCurrency, formatTimestamp, formatTimestampDetailed, formatWholeCurrency, generateSafeId } from '../utils/formatters';
import { saveDealerSavedAddresses } from '../utils/dealerAddressActions';
import { downloadPrintableOrderHtml } from '../utils/printOrder';
import { compressImageFileToDataUrl } from '../utils/shadeImageLookup';
import {
  DESIGN_FILE_ACCEPT,
  MAX_ARTWORK_FILE_BYTES,
  downloadDataUrlFile,
  formatFileSizeBytes,
  getAttachmentFileMeta,
  getSafeExternalUrl,
  isCustomArtworkOrder,
  isSupportedArtworkFile,
  readDesignFileToDataUrl,
} from '../utils/artworkShare';
import {
  downloadOrderArtworkFile,
  fetchOrderArtworkFiles,
  uploadOrderArtworkFile,
} from '../services/artworkUpload';
import { type EditableBuyerDetails, getInitialBuyerDetails, ProformaInvoiceSheet } from './ProformaInvoiceSheet';
import { EditSubmittedOrderModal } from './EditSubmittedOrderModal';
import { AccountStatusText, OrderStatusText } from './StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import { showSsgToast } from './ToastBar';
import { CustomerOrderProgressCard } from './CustomerOrderProgressCard';

interface DealerOrdersAndAccountProps {
  dealer: DealerAccount;
  token: string;
  activeTab: 'orders' | 'account';
  isAdmin?: boolean;
  transportSettings?: TransportSettings;
  onGoToCatalog: () => void;
  onDealerUpdated: (dealer: DealerAccount) => void;
}

export function DealerOrdersAndAccount({
  dealer,
  token,
  activeTab,
  isAdmin = false,
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  onGoToCatalog,
  onDealerUpdated,
}: DealerOrdersAndAccountProps) {
  const { lang, t } = useI18n();
  const { preference: themePreference, setPreference: setThemePreference, isAppEnvironment } = useTheme();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [actionError, setActionError] = useState('');
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);

  const [inspectedOrder, setInspectedOrder] = useState<OrderRecord | null>(null);
  const [inspectedItems, setInspectedItems] = useState<OrderItemRecord[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [buyerDraft, setBuyerDraft] = useState<EditableBuyerDetails | null>(null);
  const [orderAttachment, setOrderAttachment] = useState<OrderAttachmentRecord | null>(null);
  const [artworkFiles, setArtworkFiles] = useState<OrderArtworkFileRecord[]>([]);
  const [loadingAttachment, setLoadingAttachment] = useState(false);
  const [dispatchPhoto, setDispatchPhoto] = useState<DispatchPhotoRecord | null>(null);
  const [loadingDispatchPhoto, setLoadingDispatchPhoto] = useState(false);
  const [zoomDispatchPhoto, setZoomDispatchPhoto] = useState<string | null>(null);
  const [respondingQuote, setRespondingQuote] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);
  const [editingOrderOpen, setEditingOrderOpen] = useState(false);
  const [revisedBanner, setRevisedBanner] = useState('');
  const [visibleOrdersCount, setVisibleOrdersCount] = useState(20);
  const [adminDiscInput, setAdminDiscInput] = useState(0);
  const [applyingAdminDisc, setApplyingAdminDisc] = useState(false);
  const [adminDiscStatus, setAdminDiscStatus] = useState<'idle' | 'applying' | 'applied' | 'error'>('idle');
  const [adminDiscError, setAdminDiscError] = useState('');

  const [companyName, setCompanyName] = useState(dealer.companyName);
  const [contactName, setContactName] = useState(dealer.contactName);
  const [phone, setPhone] = useState(dealer.phone);
  const [tradeLicenseId, setTradeLicenseId] = useState(dealer.tradeLicenseId);
  const [shippingAddress, setShippingAddress] = useState(dealer.shippingAddress);
  const [savingAccount, setSavingAccount] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const [teamPhone, setTeamPhone] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamError, setTeamError] = useState('');
  const [addingTeamMember, setAddingTeamMember] = useState(false);
  const [removingPhone, setRemovingPhone] = useState<string | null>(null);

  const [teamEmail, setTeamEmail] = useState('');
  const [teamEmailName, setTeamEmailName] = useState('');
  const [teamEmailError, setTeamEmailError] = useState('');
  const [addingTeamEmail, setAddingTeamEmail] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);

  const [newSiteLabel, setNewSiteLabel] = useState('');
  const [newSiteAddress, setNewSiteAddress] = useState('');
  const [siteAlsoPrimary, setSiteAlsoPrimary] = useState(false);
  const [siteAddrBusy, setSiteAddrBusy] = useState(false);
  const [siteAddrError, setSiteAddrError] = useState('');
  const [editingShowroom, setEditingShowroom] = useState(false);
  const [showroomDraft, setShowroomDraft] = useState(dealer.shippingAddress || '');
  const [showroomBusy, setShowroomBusy] = useState(false);
  const [showroomError, setShowroomError] = useState('');

  useEffect(() => {
    setCompanyName(dealer.companyName);
    setContactName(dealer.contactName);
    setPhone(dealer.phone);
    setTradeLicenseId(dealer.tradeLicenseId);
    setShippingAddress(dealer.shippingAddress);
  }, [dealer]);

  const refreshData = useCallback(async () => {
    if (!dealer.uid) return;
    try {
      const [fsOrders, fsNotifs, srvOrdersRes, srvNotifsRes] = await Promise.all([
        auth.currentUser ? fetchDealerOrders(dealer.uid).catch(() => []) : Promise.resolve([]),
        auth.currentUser ? fetchDealerNotifications(dealer.uid).catch(() => []) : Promise.resolve([]),
        apiRequest<{ orders: OrderRecord[] }>('/api/dealer/orders', token || null).catch(() => null),
        apiRequest<{ notifications: NotificationRecord[] }>('/api/dealer/notifications', token || null).catch(() => null),
      ]);
      setOrders(mergeOrdersLists(fsOrders || [], srvOrdersRes?.orders || []));

      const notifMap = new Map<string, NotificationRecord>();
      for (const n of fsNotifs || []) notifMap.set(n.id, n);
      for (const n of srvNotifsRes?.notifications || []) {
        if (!notifMap.has(n.id)) notifMap.set(n.id, n);
      }
      setNotifications(
        Array.from(notifMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      );
    } catch {
      // Keep existing
    } finally {
      setLoadingOrders(false);
    }
  }, [dealer.uid, token]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  useEffect(() => {
    if (!dealer.uid || !auth.currentUser) return;
    let srvCache: OrderRecord[] = [];
    const unsub = subscribeDealerOrders(
      dealer.uid,
      (fsOrders) => {
        setOrders((prev) => {
          const nonFsPrev = prev.filter((o) => !fsOrders.some((f) => f.id === o.id));
          return mergeOrdersLists(fsOrders, srvCache.length > 0 ? srvCache : nonFsPrev);
        });
        setLoadingOrders(false);
      },
      (err) => {
        console.error('Dealer live orders subscription error:', err);
        setLoadingOrders(false);
      }
    );
    void apiRequest<{ orders: OrderRecord[] }>('/api/dealer/orders', token || null)
      .then((res) => {
        if (Array.isArray(res?.orders)) {
          srvCache = res.orders;
          setOrders((prev) => mergeOrdersLists(prev, srvCache));
        }
      })
      .catch(() => null);
    return () => unsub();
  }, [dealer.uid, token]);

  const closeOrderInspector = useCallback(() => {
    setInspectedOrder(null);
    setBuyerDraft(null);
    setConfirmCancelOrderId(null);
    setOrderAttachment(null);
    setDispatchPhoto(null);
    setZoomDispatchPhoto(null);
    setActionError('');
    setAdminDiscStatus('idle');
    setAdminDiscError('');
  }, []);

  useEffect(() => {
    if (!inspectedOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeOrderInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedOrder, closeOrderInspector]);

  async function handleInspectOrder(order: OrderRecord) {
    setActionError('');
    setConfirmCancelOrderId(null);
    setBuyerDraft(getInitialBuyerDetails(order, dealer));
    setInspectedOrder(order);
    setAdminDiscInput(order.additionalDiscountPercent ?? 0);
    setAdminDiscStatus('idle');
    setAdminDiscError('');
    setOrderAttachment(null);
    setDispatchPhoto(null);
    setLoadingItems(true);
    setLoadingAttachment(Boolean(order.hasAttachmentPhoto));
    setLoadingDispatchPhoto(Boolean(order.hasDispatchPhoto));
    try {
      let items: OrderItemRecord[] = [];
      if (auth.currentUser) {
        items = await fetchOrderItems(order.id).catch(() => []);
      }
      if (items.length === 0) {
        const res = await apiRequest<{ items: OrderItemRecord[] }>(
          `/api/dealer/orders/${encodeURIComponent(order.id)}/items`,
          token || null
        ).catch(() => null);
        if (res?.items) items = res.items;
      }
      setInspectedItems(items || []);

      await Promise.all([
        order.hasAttachmentPhoto
          ? fetchOrderAttachment(order.id, token || null)
              .then((att) => setOrderAttachment(att))
              .catch(() => null)
          : Promise.resolve(),
        fetchOrderArtworkFiles(order.id, token || null)
          .then((list) => setArtworkFiles(list))
          .catch(() => setArtworkFiles([])),
        order.hasDispatchPhoto
          ? fetchDispatchPhoto(order.id, token || null)
              .then((dp) => setDispatchPhoto(dp))
              .catch(() => null)
          : Promise.resolve(),
      ]);
    } catch {
      setInspectedItems([]);
    } finally {
      setLoadingItems(false);
      setLoadingAttachment(false);
      setLoadingDispatchPhoto(false);
    }
  }

  async function handleRespondQuote(accept: boolean) {
    if (!inspectedOrder) return;
    setActionError('');
    setRespondingQuote(true);
    try {
      const updated = await dealerRespondToOrderQuote(inspectedOrder, accept, token || null);
      setInspectedOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      await refreshData();
      showSsgToast({
        message: accept ? 'Quotation accepted & sent to production!' : 'Quotation offer declined.',
        tone: accept ? 'success' : 'info',
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to submit quote response.');
    } finally {
      setRespondingQuote(false);
    }
  }

  async function handleAdminApplyOwnOrderDiscount(overridePct?: number) {
    if (!isAdmin || !inspectedOrder) return;
    const discPct = Number(
      Math.max(0, Math.min(90, Number(overridePct !== undefined ? overridePct : adminDiscInput) || 0)).toFixed(2)
    );
    setAdminDiscInput(discPct);
    setApplyingAdminDisc(true);
    setAdminDiscStatus('applying');
    setAdminDiscError('');
    setActionError('');
    try {
      let updated: OrderRecord | null = null;
      if (auth.currentUser) {
        updated = await adminApplyOrderDiscount({
          order: inspectedOrder,
          additionalDiscountPercent: discPct,
          dealerGstSlab: dealer.gstSlab,
          items: inspectedItems,
          token,
        });
      } else {
        const res = await apiRequest<{ order: OrderRecord }>(
          `/api/admin/orders/${encodeURIComponent(inspectedOrder.id)}`,
          token || null,
          {
            method: 'PATCH',
            body: JSON.stringify({
              status: inspectedOrder.status,
              additionalDiscountPercent: discPct,
              quoteAdditionalDiscountPercent: discPct,
              orderSnapshot: inspectedOrder,
            }),
          }
        );
        updated = res.order;
      }
      if (updated) {
        setInspectedOrder(updated);
        setOrders((prev) => prev.map((o) => (o.id === updated!.id ? updated! : o)));
      }
      setAdminDiscStatus('applied');
      setTimeout(() => {
        setAdminDiscStatus((cur) => (cur === 'applied' ? 'idle' : cur));
      }, 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to apply discount.';
      setAdminDiscStatus('error');
      setAdminDiscError(msg);
      setActionError(msg);
    } finally {
      setApplyingAdminDisc(false);
    }
  }

  async function handleUploadOrderPhoto(files: FileList | null) {
    if (!inspectedOrder || !files || files.length === 0) return;
    setActionError('');
    setUploadingPhoto(true);
    try {
      const file = files[0];
      const isArtwork = isCustomArtworkOrder(inspectedItems, file.name);
      if (isArtwork) {
        const check = isSupportedArtworkFile(file);
        if (!check.ok) {
          throw new Error(
            'Unsupported format. Allowed: JPG, PNG, WebP, GIF, BMP, AVIF, PDF, CDR, AI, EPS, SVG, ZIP.'
          );
        }
        if (file.size > MAX_ARTWORK_FILE_BYTES) {
          throw new Error(
            `This file is ${formatFileSizeBytes(file.size)}. Maximum allowed size is 50 MB per file.`
          );
        }
        // Always upload full-quality file (up to 50 MB) to server storage
        const uploadedRecord = await uploadOrderArtworkFile(inspectedOrder.id, file, token || null);
        setArtworkFiles((prev) => [...prev, uploadedRecord]);

        // Also keep compact compressed preview in Firestore when available
        const previewDataUrl = await readDesignFileToDataUrl(file, 960, 0.75).catch(() => '');
        if (previewDataUrl) {
          const saved = await saveOrderAttachment({
            orderId: inspectedOrder.id,
            dealerId: dealer.uid,
            imageDataUrl: previewDataUrl,
            fileName: file.name,
            token: token || null,
          }).catch(() => null);
          if (saved) setOrderAttachment(saved);
        }
        const updatedOrder: OrderRecord = {
          ...inspectedOrder,
          hasAttachmentPhoto: true,
          attachmentStatus: 'pending',
        };
        setInspectedOrder(updatedOrder);
        setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
        showSsgToast({
          message: `${uploadedRecord.ext.toUpperCase()} file (${formatFileSizeBytes(file.size)}) attached!`,
          tone: 'success',
        });
      } else {
        const imageDataUrl = await compressImageFileToDataUrl(file, 960, 0.75);
        const saved = await saveOrderAttachment({
          orderId: inspectedOrder.id,
          dealerId: dealer.uid,
          imageDataUrl,
          fileName: file.name,
          token: token || null,
        });
        setOrderAttachment(saved);
        const updatedOrder: OrderRecord = {
          ...inspectedOrder,
          hasAttachmentPhoto: true,
          attachmentStatus: 'pending',
        };
        setInspectedOrder(updatedOrder);
        setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
        showSsgToast({ message: 'Photo attached to order!', tone: 'success' });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to upload order attachment.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleCancelSubmittedOrder(order: OrderRecord) {
    if (order.status !== 'submitted') return;
    setActionError('');
    setCancellingOrder(true);
    try {
      let cancelled = false;
      if (auth.currentUser) {
        try {
          await cancelSubmittedOrder(order.id, token);
          cancelled = true;
        } catch {
          cancelled = false;
        }
      }
      if (!cancelled) {
        await apiRequest(`/api/dealer/orders/${encodeURIComponent(order.id)}/cancel`, token || null, {
          method: 'POST',
        });
      }
      setConfirmCancelOrderId(null);
      setInspectedOrder({ ...order, status: 'cancelled' });
      await refreshData();
      showSsgToast({ message: `Order ${order.orderNumber} cancelled.`, tone: 'info' });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setCancellingOrder(false);
    }
  }

  async function handleMarkNotificationRead(notifId: string) {
    try {
      if (auth.currentUser) {
        await markNotificationRead(notifId).catch(() => null);
      }
      await apiRequest(`/api/dealer/notifications/${encodeURIComponent(notifId)}/read`, token || null, {
        method: 'POST',
      }).catch(() => null);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
      );
    } catch {
      // Ignore
    }
  }

  async function handleSaveAccountProfile(e: React.FormEvent) {
    e.preventDefault();
    setActionError('');
    setSavingAccount(true);
    try {
      let updated: DealerAccount | null = null;
      if (auth.currentUser) {
        updated = await updateDealerSelfProfile(dealer.uid, {
          companyName: companyName.trim(),
          contactName: contactName.trim(),
          phone: phone.trim(),
          tradeLicenseId: tradeLicenseId.trim(),
          shippingAddress: shippingAddress.trim(),
        }).catch(() => null);
      }
      const srv = await apiRequest<{ dealer: DealerAccount }>('/api/dealer/me', token || null, {
        method: 'PATCH',
        body: JSON.stringify({
          companyName: companyName.trim(),
          contactName: contactName.trim(),
          phone: phone.trim(),
          tradeLicenseId: tradeLicenseId.trim(),
          shippingAddress: shippingAddress.trim(),
        }),
      }).catch((err) => {
        if (!updated) throw err;
        return null;
      });
      const finalDealer = updated || srv?.dealer;
      if (!finalDealer) throw new Error('Unable to save profile.');
      onDealerUpdated(finalDealer);
      setSavedBanner(true);
      showSsgToast({ message: 'Account profile saved!', tone: 'success' });
      setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleAddTeamPhone(e: React.FormEvent) {
    e.preventDefault();
    setTeamError('');
    const cleanDigits = teamPhone.trim().replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      setTeamError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setAddingTeamMember(true);
    try {
      let updated: DealerAccount | null = null;
      if (auth.currentUser) {
        const existing = dealer.authorizedPhones || [];
        if (existing.length >= 25) {
          throw new Error('Maximum 25 authorized phone numbers allowed.');
        }
        const nextPhones = [
          ...existing.filter((p) => p.phone !== cleanDigits),
          {
            phone: cleanDigits,
            name: teamName.trim() || 'Team Member',
            role: 'team' as const,
            addedAt: new Date().toISOString(),
          },
        ];
        updated = await updateDealerSelfProfile(dealer.uid, {
          authorizedPhones: nextPhones,
        }).catch(() => null);
      }
      const srv = await apiRequest<{ dealer: DealerAccount }>('/api/dealer/team', token || null, {
        method: 'POST',
        body: JSON.stringify({ phone: cleanDigits, name: teamName.trim() || 'Team Member' }),
      }).catch((err) => {
        if (!updated) throw err;
        return null;
      });
      const finalDealer = updated || srv?.dealer;
      if (!finalDealer) throw new Error('Unable to add mobile number.');
      onDealerUpdated(finalDealer);
      setTeamPhone('');
      setTeamName('');
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : 'Unable to add mobile number.');
    } finally {
      setAddingTeamMember(false);
    }
  }

  async function handleRemoveTeamPhone(phoneToRemove: string) {
    setTeamError('');
    setRemovingPhone(phoneToRemove);
    try {
      let updated: DealerAccount | null = null;
      if (auth.currentUser) {
        const nextPhones = (dealer.authorizedPhones || []).filter((p) => p.phone !== phoneToRemove);
        updated = await updateDealerSelfProfile(dealer.uid, {
          authorizedPhones: nextPhones,
        }).catch(() => null);
      }
      const srv = await apiRequest<{ dealer: DealerAccount }>(
        `/api/dealer/team/${encodeURIComponent(phoneToRemove)}`,
        token || null,
        { method: 'DELETE' }
      ).catch((err) => {
        if (!updated) throw err;
        return null;
      });
      const finalDealer = updated || srv?.dealer;
      if (!finalDealer) throw new Error('Unable to remove mobile number.');
      onDealerUpdated(finalDealer);
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : 'Unable to remove mobile number.');
    } finally {
      setRemovingPhone(null);
    }
  }

  async function handleAddTeamEmail(e: React.FormEvent) {
    e.preventDefault();
    setTeamEmailError('');
    const cleanEmail = teamEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setTeamEmailError('Please enter a valid email address.');
      return;
    }
    setAddingTeamEmail(true);
    try {
      let updated: DealerAccount | null = null;
      if (auth.currentUser) {
        const existing = dealer.authorizedEmails || [];
        if (existing.length >= 25) {
          throw new Error('Maximum 25 authorized email addresses allowed.');
        }
        const nextEmails = [
          ...existing.filter((em) => em.email !== cleanEmail),
          {
            email: cleanEmail,
            name: teamEmailName.trim() || 'Team Member',
            role: 'team' as const,
            addedAt: new Date().toISOString(),
          },
        ];
        updated = await updateDealerSelfProfile(dealer.uid, {
          authorizedEmails: nextEmails,
        }).catch(() => null);
      }
      const srv = await apiRequest<{ dealer: DealerAccount }>('/api/dealer/team-email', token || null, {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail, name: teamEmailName.trim() || 'Team Member' }),
      }).catch((err) => {
        if (!updated) throw err;
        return null;
      });
      const finalDealer = updated || srv?.dealer;
      if (!finalDealer) throw new Error('Unable to add email address.');
      onDealerUpdated(finalDealer);
      setTeamEmail('');
      setTeamEmailName('');
    } catch (err) {
      setTeamEmailError(err instanceof Error ? err.message : 'Unable to add email address.');
    } finally {
      setAddingTeamEmail(false);
    }
  }

  async function handleRemoveTeamEmail(emailToRemove: string) {
    setTeamEmailError('');
    setRemovingEmail(emailToRemove);
    try {
      let updated: DealerAccount | null = null;
      if (auth.currentUser) {
        const nextEmails = (dealer.authorizedEmails || []).filter((em) => em.email !== emailToRemove);
        updated = await updateDealerSelfProfile(dealer.uid, {
          authorizedEmails: nextEmails,
        }).catch(() => null);
      }
      const srv = await apiRequest<{ dealer: DealerAccount }>(
        `/api/dealer/team-email/${encodeURIComponent(emailToRemove)}`,
        token || null,
        { method: 'DELETE' }
      ).catch((err) => {
        if (!updated) throw err;
        return null;
      });
      const finalDealer = updated || srv?.dealer;
      if (!finalDealer) throw new Error('Unable to remove email address.');
      onDealerUpdated(finalDealer);
    } catch (err) {
      setTeamEmailError(err instanceof Error ? err.message : 'Unable to remove email address.');
    } finally {
      setRemovingEmail(null);
    }
  }

  async function handleAddSavedSiteAddress(e: React.FormEvent) {
    e.preventDefault();
    setSiteAddrError('');
    const cleanAddr = newSiteAddress.trim();
    const cleanLabel = newSiteLabel.trim() || 'Site Address';
    if (cleanAddr.length < 3) {
      setSiteAddrError('Please enter a valid delivery address (at least 3 characters).');
      return;
    }
    const existing = dealer.savedAddresses || [];
    if (existing.length >= 15) {
      setSiteAddrError('Maximum 15 saved delivery addresses allowed.');
      return;
    }
    setSiteAddrBusy(true);
    try {
      const nextAddresses: SavedDeliveryAddress[] = [
        ...existing,
        {
          id: generateSafeId('ADDR'),
          label: cleanLabel.slice(0, 60),
          address: cleanAddr.slice(0, 300),
          addedAt: new Date().toISOString(),
        },
      ];
      const updated = await saveDealerSavedAddresses({
        dealer,
        token,
        nextAddresses,
        ...(siteAlsoPrimary || !dealer.shippingAddress.trim()
          ? { alsoSetPrimaryAddress: cleanAddr }
          : {}),
      });
      onDealerUpdated(updated);
      setNewSiteLabel('');
      setNewSiteAddress('');
      setSiteAlsoPrimary(false);
      showSsgToast({ message: `Site "${cleanLabel}" saved!`, tone: 'success' });
    } catch (err) {
      setSiteAddrError(err instanceof Error ? err.message : 'Unable to save site address.');
    } finally {
      setSiteAddrBusy(false);
    }
  }

  async function handleSetPrimarySiteAddress(addr: SavedDeliveryAddress) {
    setSiteAddrError('');
    setSiteAddrBusy(true);
    try {
      const updated = await saveDealerSavedAddresses({
        dealer,
        token,
        nextAddresses: dealer.savedAddresses || [],
        alsoSetPrimaryAddress: addr.address,
      });
      onDealerUpdated(updated);
      showSsgToast({ message: 'Default showroom address updated!', tone: 'success' });
    } catch (err) {
      setSiteAddrError(err instanceof Error ? err.message : 'Unable to set default address.');
    } finally {
      setSiteAddrBusy(false);
    }
  }

  async function handleSaveShowroomAddress(e: React.FormEvent) {
    e.preventDefault();
    setShowroomError('');
    const cleanAddr = showroomDraft.trim();
    if (cleanAddr.length < 3) {
      setShowroomError('Please enter a valid showroom address (at least 3 characters).');
      return;
    }
    setShowroomBusy(true);
    try {
      const updated = await saveDealerSavedAddresses({
        dealer,
        token,
        nextAddresses: dealer.savedAddresses || [],
        alsoSetPrimaryAddress: cleanAddr,
      });
      onDealerUpdated(updated);
      setEditingShowroom(false);
      showSsgToast({ message: 'Showroom address saved!', tone: 'success' });
    } catch (err) {
      setShowroomError(err instanceof Error ? err.message : 'Unable to update showroom address.');
    } finally {
      setShowroomBusy(false);
    }
  }

  async function handleDeleteSavedSiteAddress(addrId: string) {
    setSiteAddrError('');
    setSiteAddrBusy(true);
    try {
      const nextAddresses = (dealer.savedAddresses || []).filter((a) => a.id !== addrId);
      const updated = await saveDealerSavedAddresses({
        dealer,
        token,
        nextAddresses,
      });
      onDealerUpdated(updated);
    } catch (err) {
      setSiteAddrError(err instanceof Error ? err.message : 'Unable to remove site address.');
    } finally {
      setSiteAddrBusy(false);
    }
  }

  if (activeTab === 'account') {
    return (
      <div className="space-y-4">
        {/* Compact SSG Partner Account Banner */}
        <div className="relative rounded-xl overflow-hidden border border-white/50 shadow-md bg-[#0F172A]">
          <img
            src="/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg"
            alt="SSG Window Blinds Partner Account"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/82 to-[#0F172A]/55"
          />
          <div className="relative z-10 px-3.5 py-3 sm:px-5 sm:py-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium text-blue-200 tracking-wide">
                {t.accUniqueCodeLabel(dealer.dealerCode)}
              </p>
              <h1 className="text-base sm:text-xl font-bold text-white tracking-tight truncate">
                {t.accTitle}
              </h1>
            </div>
            <div className="bg-white/95 backdrop-blur-sm px-2.5 py-1 rounded-full border border-white/80 shadow-sm shrink-0">
              <AccountStatusText status={dealer.accountStatus} />
            </div>
          </div>
        </div>

        <div className="hidden sm:flex justify-end">
          <AndroidAppDownloadCard showAlwaysWhenApkAvailable variant="inline" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
            <span className="text-xs font-semibold text-[#475569] dark:text-slate-400 block mb-1">{t.accStatusLabel}</span>
            <AccountStatusText status={dealer.accountStatus} />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-1">{t.accTierTermsLabel}</span>
            <span className="text-sm font-semibold text-[#0F172A] dark:text-white block">
              {dealer.tier}
            </span>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
              <span className="font-mono font-semibold text-[#15803D] dark:text-emerald-400">
                {t.accRrpDiscountLabel}: {dealer.discountPercent ?? 0}%
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-medium text-[#1D4ED8] dark:text-blue-400">
                {getGstSlabLabel(dealer.gstSlab)}
              </span>
            </div>
          </div>
        </div>

        {/* App-only Display Theme Setting (hidden on desktop website) */}
        {isAppEnvironment && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                App Theme
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Auto follows day/night &amp; phone settings, or pick Light/Dark.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl gap-1">
              {([
                { id: 'auto', label: 'Auto' },
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
              ] as const).map((opt) => {
                const active = themePreference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setThemePreference(opt.id);
                      showSsgToast({
                        message: `App theme set to ${opt.label}`,
                        tone: 'info',
                        durationMs: 2200,
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer active:scale-[0.98] whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-slate-950 text-[#0F172A] dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    {opt.id === 'light' && <Sun className="w-3.5 h-3.5 text-amber-500" />}
                    {opt.id === 'dark' && <Moon className="w-3.5 h-3.5 text-blue-500" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form
          onSubmit={handleSaveAccountProfile}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-white">
            {t.accProfileTitle}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] dark:text-slate-200 mb-1.5">
                {t.accCompanyName} *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] dark:text-slate-200 mb-1.5">
                {t.accPrimaryContact} *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] dark:text-slate-200 mb-1.5">
                {t.accPhone}
              </label>
              <input
                type="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold font-mono bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] dark:text-slate-200 mb-1.5">
                {t.accGstLicence}
              </label>
              <input
                type="text"
                maxLength={60}
                value={tradeLicenseId}
                onChange={(e) => setTradeLicenseId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold font-mono uppercase bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0F172A] dark:text-slate-200 mb-1.5">
              {t.accFreightAddress} (Showroom Default)
            </label>
            <input
              type="text"
              maxLength={300}
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Showroom delivery address (used as default for all POs)"
              className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="pt-3 border-t-2 border-[#CBD5E1] dark:border-slate-800 flex items-center justify-between gap-4">
            {actionError ? (
              <span className="text-xs font-bold text-[#B91C1C] dark:text-rose-400">{actionError}</span>
            ) : savedBanner ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] dark:text-emerald-400">
                <Check className="w-4 h-4" />
                {t.accSavedBanner}
              </span>
            ) : (
              <span className="text-xs font-bold text-[#475569] dark:text-slate-400">
                {t.accManagedByAdminNote}
              </span>
            )}
            <button
              type="submit"
              disabled={savingAccount}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#0F172A] hover:bg-[#1E2631] dark:bg-blue-600 dark:hover:bg-blue-500 rounded-xl transition-all cursor-pointer shadow-md active:scale-[0.98]"
            >
              {savingAccount ? t.accSaving : t.accSaveProfile}
            </button>
          </div>
        </form>

        {/* SAVED DELIVERY / SITE ADDRESSES */}
        <div className="bg-white dark:bg-slate-900 border-2 border-[#CBD5E1] dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <MapPin className="w-5 h-5 text-[#1D4ED8] dark:text-blue-400" />
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
                  Saved Delivery / Site Addresses
                </h2>
              </div>
              <p className="text-xs font-bold text-[#475569] dark:text-slate-400">
                Your Showroom address is always kept here as the default PO delivery location. Edit it anytime, or add up to 15 extra site/godown addresses.
              </p>
            </div>
            <a
              href={`https://api.whatsapp.com/send?phone=${COMPANY_PHONE.replace(/\D/g, '')}&text=${encodeURIComponent(
                `Hello SSG Plant Support, I need assistance.\nFirm: ${dealer.companyName} (${dealer.dealerCode})\nContact: ${dealer.contactName}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-300 dark:border-emerald-700 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>WhatsApp SSG Support</span>
            </a>
          </div>

          <form onSubmit={handleAddSavedSiteAddress} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={newSiteLabel}
                  onChange={(e) => setNewSiteLabel(e.target.value)}
                  placeholder="Extra Site Label (e.g. Bopal Site, Godown)"
                  className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div className="md:col-span-6">
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={300}
                  value={newSiteAddress}
                  onChange={(e) => setNewSiteAddress(e.target.value)}
                  placeholder="Full Site Delivery Address with City & Pincode"
                  className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={siteAddrBusy}
                  className="w-full h-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-sm active:scale-[0.98]"
                >
                  <Plus className="w-4 h-4" />
                  <span>{siteAddrBusy ? 'Saving...' : 'Add Site'}</span>
                </button>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155] dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={siteAlsoPrimary}
                onChange={(e) => setSiteAlsoPrimary(e.target.checked)}
                className="w-4 h-4 rounded border-[#CBD5E1] dark:border-slate-600 text-[#1D4ED8]"
              />
              <span>Also update my Default Showroom Address to this address</span>
            </label>
          </form>

          {siteAddrError && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] dark:bg-rose-950/50 border border-[#FECACA] dark:border-rose-800 text-xs font-bold text-[#B91C1C] dark:text-rose-300">
              {siteAddrError}
            </div>
          )}

          <div className="divide-y-2 divide-[#CBD5E1] dark:divide-slate-800 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl overflow-hidden">
            {/* Always-pinned Showroom Address (Default) */}
            <div className="px-4 py-3.5 bg-[#F8FAFC] dark:bg-slate-800/60">
              {editingShowroom ? (
                <form onSubmit={handleSaveShowroomAddress} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                      Edit Showroom Address (Default PO Delivery)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingShowroom(false);
                        setShowroomError('');
                      }}
                      className="text-xs font-bold text-[#475569] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={300}
                      value={showroomDraft}
                      onChange={(e) => setShowroomDraft(e.target.value)}
                      placeholder="Enter Showroom full address with City & Pincode"
                      className="flex-1 min-w-[220px] px-3.5 py-2 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="submit"
                      disabled={showroomBusy}
                      className="px-4 py-2 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-xl cursor-pointer active:scale-[0.98]"
                    >
                      {showroomBusy ? 'Saving...' : 'Save Showroom'}
                    </button>
                  </div>
                  {showroomError && (
                    <p className="text-xs font-bold text-[#B91C1C] dark:text-rose-400">{showroomError}</p>
                  )}
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0F172A] dark:text-white">Showroom Address</span>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#DCFCE7] dark:bg-emerald-950/60 text-[#166534] dark:text-emerald-300 border border-[#86EFAC] dark:border-emerald-700">
                        Default for All Orders
                      </span>
                      {dealer.shippingAddress.trim() && (() => {
                        const region = detectDeliveryRegion(dealer.shippingAddress);
                        const regionLabel =
                          region === 'ahmedabad'
                            ? 'Ahmedabad (Free Delivery)'
                            : region === 'gujarat'
                              ? 'Gujarat Freight'
                              : 'Outside Gujarat Freight';
                        return (
                          <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-300 border border-[#CBD5E1] dark:border-slate-700">
                            {regionLabel}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-xs font-semibold text-[#475569] dark:text-slate-300 break-words">
                      {dealer.shippingAddress.trim()
                        ? dealer.shippingAddress
                        : 'Showroom address not set yet. Click Edit to add your showroom address as default.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowroomDraft(dealer.shippingAddress || '');
                      setShowroomError('');
                      setEditingShowroom(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F172A] dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl cursor-pointer shrink-0 active:scale-[0.98]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{dealer.shippingAddress.trim() ? 'Edit Showroom' : 'Add Showroom'}</span>
                  </button>
                </div>
              )}
            </div>

            {(dealer.savedAddresses || []).length === 0 ? (
              <div className="p-4 text-xs font-semibold text-[#64748B] dark:text-slate-400 bg-white dark:bg-slate-900">
                No extra project site addresses saved yet. Your Showroom address above is used by default, or add extra sites above for 1-click switching.
              </div>
            ) : (
              (dealer.savedAddresses || []).map((addr) => {
                const isDefault =
                  dealer.shippingAddress.trim().toLowerCase() === addr.address.trim().toLowerCase();
                const region = detectDeliveryRegion(addr.address);
                const regionLabel =
                  region === 'ahmedabad'
                    ? 'Ahmedabad (Free Delivery)'
                    : region === 'gujarat'
                      ? 'Gujarat Freight'
                      : 'Outside Gujarat Freight';
                return (
                  <div
                    key={addr.id}
                    className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F172A] dark:text-white">{addr.label}</span>
                        <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-[#F1F5F9] dark:bg-slate-800 text-[#334155] dark:text-slate-300 border border-[#CBD5E1] dark:border-slate-700">
                          {regionLabel}
                        </span>
                        {isDefault && (
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#DCFCE7] dark:bg-emerald-950/60 text-[#166534] dark:text-emerald-300 border border-[#86EFAC] dark:border-emerald-700">
                            Matches Showroom Default
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-[#475569] dark:text-slate-300 break-words">
                        {addr.address}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isDefault && (
                        <button
                          type="button"
                          disabled={siteAddrBusy}
                          onClick={() => void handleSetPrimarySiteAddress(addr)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/60 hover:bg-[#DBEAFE] dark:hover:bg-blue-900/60 border border-[#BFDBFE] dark:border-blue-800 rounded-xl cursor-pointer disabled:opacity-50"
                        >
                          <Star className="w-3.5 h-3.5" />
                          <span>Set as Showroom Default</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={siteAddrBusy}
                        onClick={() => void handleDeleteSavedSiteAddress(addr.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#B91C1C] dark:text-rose-300 hover:bg-[#FEF2F2] dark:hover:bg-rose-950/50 border-2 border-[#FECACA] dark:border-rose-800 rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* TEAM MOBILE NUMBERS */}
        <div className="bg-white dark:bg-slate-900 border-2 border-[#CBD5E1] dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Smartphone className="w-5 h-5 text-[#1D4ED8] dark:text-blue-400" />
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
                {t.teamSectionTitle}
              </h2>
            </div>
            <p className="text-xs font-bold text-[#475569] dark:text-slate-400">{t.teamSectionDesc}</p>
            <div className="mt-2.5 p-3 rounded-xl bg-[#EFF6FF] dark:bg-blue-950/40 border border-[#BFDBFE] dark:border-blue-800 text-xs font-semibold text-[#1E3A8A] dark:text-blue-200 leading-relaxed">
              Team login AMD Code:{' '}
              <span className="font-mono font-extrabold text-[#1D4ED8] dark:text-blue-300">
                {dealer.dealerCode || '—'}
              </span>
              . Any mobile number added below can log in from the <strong>AMD + Mobile</strong> tab without OTP.
            </div>
          </div>

          <form onSubmit={handleAddTeamPhone} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 flex items-center">
              <span className="px-3 py-2.5 text-xs font-mono font-bold bg-[#F1F5F9] dark:bg-slate-800 border-2 border-r-0 border-[#CBD5E1] dark:border-slate-700 rounded-l-xl text-[#475569] dark:text-slate-300">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                required
                maxLength={14}
                value={teamPhone}
                onChange={(e) => setTeamPhone(e.target.value)}
                placeholder={t.teamPhonePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-mono font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-r-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="md:col-span-4">
              <input
                type="text"
                maxLength={80}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder={t.teamNamePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={addingTeamMember}
                className="w-full h-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-sm active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" />
                <span>{addingTeamMember ? t.teamAdding : t.teamAddBtn}</span>
              </button>
            </div>
          </form>

          {teamError && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] dark:bg-rose-950/50 border border-[#FECACA] dark:border-rose-800 text-xs font-bold text-[#B91C1C] dark:text-rose-300">
              {teamError}
            </div>
          )}

          <div className="divide-y-2 divide-[#CBD5E1] dark:divide-slate-800 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl overflow-hidden">
            {(dealer.authorizedPhones || []).length === 0 ? (
              <div className="p-4 text-xs font-bold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-slate-900">
                +91 {dealer.phone || '—'}
              </div>
            ) : (
              (dealer.authorizedPhones || []).map((member) => (
                <div
                  key={member.phone}
                  className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                      +91 {member.phone}
                    </span>
                    <span className="text-xs font-bold text-[#475569] dark:text-slate-400">{member.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        member.role === 'primary'
                          ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300'
                          : 'bg-[#F1F5F9] dark:bg-slate-800 text-[#475569] dark:text-slate-300'
                      }`}
                    >
                      {member.role === 'primary' ? t.teamPrimaryBadge : t.teamMemberBadge}
                    </span>
                  </div>

                  {((dealer.authorizedPhones || []).length > 1 ||
                    (dealer.authorizedEmails || []).length > 0) && (
                    <button
                      type="button"
                      disabled={removingPhone === member.phone}
                      onClick={() => handleRemoveTeamPhone(member.phone)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#B91C1C] dark:text-rose-300 hover:bg-[#FEF2F2] dark:hover:bg-rose-950/50 border-2 border-[#FECACA] dark:border-rose-800 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.teamRemoveBtn}</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* TEAM EMAIL ADDRESSES */}
        <div className="bg-white dark:bg-slate-900 border-2 border-[#CBD5E1] dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Mail className="w-5 h-5 text-[#1D4ED8] dark:text-blue-400" />
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
                {t.teamEmailSectionTitle}
              </h2>
            </div>
            <p className="text-xs font-bold text-[#475569] dark:text-slate-400">{t.teamEmailSectionDesc}</p>
          </div>

          <form onSubmit={handleAddTeamEmail} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <input
                type="email"
                required
                maxLength={150}
                value={teamEmail}
                onChange={(e) => setTeamEmail(e.target.value)}
                placeholder={t.teamEmailPlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="md:col-span-4">
              <input
                type="text"
                maxLength={80}
                value={teamEmailName}
                onChange={(e) => setTeamEmailName(e.target.value)}
                placeholder={t.teamNamePlaceholder}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={addingTeamEmail}
                className="w-full h-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-sm active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" />
                <span>{addingTeamEmail ? t.teamAdding : t.teamAddEmailBtn}</span>
              </button>
            </div>
          </form>

          {teamEmailError && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] dark:bg-rose-950/50 border border-[#FECACA] dark:border-rose-800 text-xs font-bold text-[#B91C1C] dark:text-rose-300">
              {teamEmailError}
            </div>
          )}

          <div className="divide-y-2 divide-[#CBD5E1] dark:divide-slate-800 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl overflow-hidden">
            {(dealer.authorizedEmails || []).length === 0 ? (
              <div className="p-4 text-xs font-bold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-slate-900">
                {dealer.email || '—'}
              </div>
            ) : (
              (dealer.authorizedEmails || []).map((member) => (
                <div
                  key={member.email}
                  className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                      {member.email}
                    </span>
                    <span className="text-xs font-bold text-[#475569] dark:text-slate-400">{member.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        member.role === 'primary'
                          ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300'
                          : 'bg-[#F1F5F9] dark:bg-slate-800 text-[#475569] dark:text-slate-300'
                      }`}
                    >
                      {member.role === 'primary' ? t.teamPrimaryBadge : t.teamMemberBadge}
                    </span>
                  </div>

                  {((dealer.authorizedEmails || []).length > 1 ||
                    (dealer.authorizedPhones || []).length > 0) && (
                    <button
                      type="button"
                      disabled={removingEmail === member.email}
                      onClick={() => handleRemoveTeamEmail(member.email)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#B91C1C] dark:text-rose-300 hover:bg-[#FEF2F2] dark:hover:bg-rose-950/50 border-2 border-[#FECACA] dark:border-rose-800 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.teamRemoveBtn}</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const latestActiveOrder =
    orders.find((o) => o.status !== 'delivered' && o.status !== 'cancelled') || orders[0] || null;

  return (
    <div className="space-y-4">
      <div className={inspectedOrder ? 'space-y-4 no-print' : 'space-y-4'}>
        {/* Compact SSG Customer Orders Banner */}
        <div className="relative rounded-xl overflow-hidden border border-white/50 dark:border-slate-700/80 shadow-md bg-[#0F172A]">
          <img
            src="/src/assets/images/portal_hero_livingroom_1797917725023.jpg"
            alt="SSG Window Blinds Customer Orders"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/82 to-[#0F172A]/55"
          />
          <div className="relative z-10 px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium text-blue-200 tracking-wide truncate">
                {dealer.dealerCode} · {dealer.companyName}
              </p>
              <h1 className="text-base sm:text-xl font-bold text-white tracking-tight truncate">
                {t.ordHistoryTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <a
                href={`https://api.whatsapp.com/send?phone=${COMPANY_PHONE.replace(/\D/g, '')}&text=${encodeURIComponent(
                  `Hello SSG Plant Support, I need assistance with my account/orders.\nFirm: ${dealer.companyName} (${dealer.dealerCode})\nContact: ${dealer.contactName}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-emerald-950 bg-emerald-50/95 hover:bg-emerald-100 border border-emerald-200 rounded-full cursor-pointer whitespace-nowrap shadow-sm active:scale-[0.98]"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                <span className="sm:hidden">Support</span>
                <span className="hidden sm:inline">WhatsApp Support</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  void refreshData().then(() => {
                    showSsgToast({ message: 'Orders refreshed!', tone: 'info', durationMs: 2000 });
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-[#0F172A] bg-white/95 hover:bg-white border border-white/80 rounded-full cursor-pointer whitespace-nowrap shadow-sm active:scale-[0.98]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.ordRefresh}</span>
              </button>
              <button
                type="button"
                onClick={onGoToCatalog}
                className="px-3 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full transition-all cursor-pointer whitespace-nowrap shadow-sm active:scale-[0.98]"
              >
                {t.ordConfigureNew}
              </button>
            </div>
          </div>
        </div>

        {/* Live Active Order Progress Card */}
        {!loadingOrders && latestActiveOrder && (
          <CustomerOrderProgressCard
            order={latestActiveOrder}
            onInspect={handleInspectOrder}
          />
        )}

        {notifications.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A] dark:text-white">
                <Bell className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400" />
                <span>{t.ordNotificationsTitle}</span>
                {unreadCount > 0 && (
                  <span className="text-xs font-mono font-bold text-[#1D4ED8] dark:text-blue-400 tabular-nums">
                    · {t.ordUnreadCount(unreadCount)}
                  </span>
                )}
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.slice(0, 5).map((notif) => (
                <div
                  key={notif.id}
                  className={`py-3.5 flex flex-wrap items-start justify-between gap-3 ${
                    notif.read ? 'opacity-70' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 text-xs font-bold">
                      <OrderStatusText status={notif.status} />
                      <span className="font-mono text-[#475569] dark:text-slate-300">{notif.orderNumber}</span>
                      <span className="text-[#475569] dark:text-slate-400">· {formatTimestampDetailed(notif.createdAt, lang)}</span>
                    </div>
                    <p className="text-sm font-bold text-[#0F172A] dark:text-white">{notif.title}</p>
                    <p className="text-xs font-bold text-[#475569] dark:text-slate-400">{notif.message}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(() => {
                      const linkedOrder = orders.find((o) => o.id === notif.orderId);
                      const hasPhotoAlert =
                        Boolean(linkedOrder?.hasDispatchPhoto) ||
                        /photo/i.test(notif.title || '');
                      if (!linkedOrder || !hasPhotoAlert) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            if (!notif.read) void handleMarkNotificationRead(notif.id);
                            void handleInspectOrder(linkedOrder);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-xl border-2 border-emerald-200 dark:border-emerald-700 cursor-pointer whitespace-nowrap shadow-sm"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>View Photo</span>
                        </button>
                      );
                    })()}
                    {!notif.read && (
                      <button
                        type="button"
                        onClick={() => handleMarkNotificationRead(notif.id)}
                        className="px-3 py-1.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 hover:bg-[#EFF6FF] dark:hover:bg-blue-950/60 rounded-xl border-2 border-[#BFDBFE] dark:border-blue-800 cursor-pointer whitespace-nowrap shadow-sm"
                      >
                        {t.ordMarkRead}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {loadingOrders ? (
          <SkeletonSweepRows variant="cards" rows={3} />
        ) : orders.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center shadow-sm">
            <PackageCheck className="w-8 h-8 text-[#94A3B8] mx-auto mb-3" />
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-white mb-1">{t.ordEmptyTitle}</h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mb-5 max-w-md mx-auto">
              {t.ordEmptyDesc}
            </p>
            <button
              type="button"
              onClick={onGoToCatalog}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F172A] dark:bg-blue-600 rounded-xl cursor-pointer shadow-sm active:scale-[0.98]"
            >
              {t.ordBrowseCatalogue}
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Mobile Order Cards */}
            <div className="md:hidden space-y-2.5">
              {orders.slice(0, visibleOrdersCount).map((order) => (
                <div
                  key={order.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-[#0F172A] dark:text-white truncate">
                        {order.orderNumber}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                        PO: {order.poNumber} · {formatTimestamp(order.createdAt, lang)}
                      </div>
                    </div>
                    <OrderStatusText status={order.status} />
                  </div>

                  <div className="text-xs text-[#475569] dark:text-slate-300 space-y-0.5">
                    <p className="font-medium text-[#0F172A] dark:text-slate-100 truncate">
                      {order.projectRef || t.ordStdSchedule}
                    </p>
                    <p className="truncate text-[#64748B] dark:text-slate-400">{order.summaryPreview}</p>
                    {(order.quoteStatus === 'pending_customer' || order.attachmentStatus === 'unclear') && (
                      <p className={`text-[11px] font-semibold ${order.quoteStatus === 'pending_customer' ? 'text-[#1D4ED8] dark:text-blue-400' : 'text-[#B91C1C] dark:text-rose-400'}`}>
                        {order.quoteStatus === 'pending_customer'
                          ? 'Quote offer ready — action required'
                          : 'Re-upload clear photo requested'}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="font-mono tabular-nums text-xs">
                      <span className="font-bold text-[#0F172A] dark:text-white text-sm">
                        {formatWholeCurrency(order.grandTotal ?? order.wholesaleTotal)}
                      </span>
                      <span className="text-[#64748B] dark:text-slate-400 ml-2">
                        {order.totalUnits} pcs
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInspectOrder(order)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0F172A] dark:text-slate-100 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer whitespace-nowrap active:scale-[0.98]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t.ordDetailsBtn}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Orders Table */}
            <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/70 text-xs font-semibold text-[#475569] dark:text-slate-400">
                    <th className="py-3 px-4">{t.ordColOrderPo}</th>
                    <th className="py-3 px-4">{t.ordColSummary}</th>
                    <th className="py-3 px-4">{t.ordColStatus}</th>
                    <th className="py-3 px-4">{t.ordColDispatch}</th>
                    <th className="py-3 px-4 text-right">{t.ordColUnits}</th>
                    <th className="py-3 px-4 text-right">{t.ordColTotal}</th>
                    <th className="py-3 px-4 text-right">{t.ordColSubmitted}</th>
                    <th className="py-3 px-4 text-right">{t.ordColInspect}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {orders.slice(0, visibleOrdersCount).map((order) => (
                    <tr key={order.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                          {order.orderNumber}
                        </div>
                        <div className="font-mono text-xs font-bold text-[#475569] dark:text-slate-400">PO: {order.poNumber}</div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="text-xs font-bold text-[#0F172A] dark:text-slate-100 truncate">
                          {order.projectRef || t.ordStdSchedule}
                        </div>
                        <div className="text-xs font-bold text-[#475569] dark:text-slate-400 truncate">{order.summaryPreview}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <OrderStatusText status={order.status} />
                        {typeof order.revisionNumber === 'number' && order.revisionNumber > 0 && (
                          <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#F5F3FF] dark:bg-purple-950/60 text-[#6D28D9] dark:text-purple-300 border border-[#DDD6FE] dark:border-purple-800">
                            Revised #{order.revisionNumber}
                          </div>
                        )}
                        {typeof order.requestedAdditionalDiscountPercent === 'number' &&
                          order.requestedAdditionalDiscountPercent > 0 &&
                          order.quoteStatus !== 'accepted' && (
                            <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#FEF3C7] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-300 border border-[#F59E0B] dark:border-amber-700">
                              Req +{order.requestedAdditionalDiscountPercent}% Disc
                            </div>
                          )}
                        {order.quoteStatus === 'pending_customer' && (
                          <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 border border-[#93C5FD] dark:border-blue-700">
                            Quote Offer Ready — Action Required
                          </div>
                        )}
                        {order.quoteStatus === 'accepted' && (
                          <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#F0FDF4] dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 border border-[#BBF7D0] dark:border-emerald-700">
                            Quote Accepted ({order.quoteAdditionalDiscountPercent ?? order.additionalDiscountPercent ?? 0}% Extra)
                          </div>
                        )}
                        {order.attachmentStatus === 'unclear' && (
                          <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-[#FEF2F2] dark:bg-rose-950/60 text-[#B91C1C] dark:text-rose-300 border border-[#FECACA] dark:border-rose-700">
                            <Camera className="w-3 h-3" />
                            <span>Re-upload Clear Photo</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-bold">
                        {order.trackingNumber ? (
                          <div>
                            <div className="text-[#0F172A] dark:text-slate-100">{order.dispatchCarrier || t.ordFreightFallback}</div>
                            <div className="font-mono text-[#475569] dark:text-slate-400">{order.trackingNumber}</div>
                          </div>
                        ) : (
                          <span className="text-[#475569] dark:text-slate-400">
                            {order.estimatedDispatchDate
                              ? `${t.ordEstPrefix} ${order.estimatedDispatchDate}`
                              : t.ordAwaitingSched}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-xs text-[#0F172A] dark:text-slate-100">
                        {order.totalUnits}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-xs text-[#0F172A] dark:text-white">
                        <div>{formatWholeCurrency(order.grandTotal ?? order.wholesaleTotal)}</div>
                        {order.gstTotal && order.gstTotal > 0 ? (
                          <div className="text-[10px] font-bold text-[#475569] dark:text-slate-400">
                            +{formatCurrency(order.gstTotal)} {t.gstTaxLabel}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs font-bold text-[#475569] dark:text-slate-400 whitespace-nowrap">
                        {formatTimestamp(order.createdAt, lang)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleInspectOrder(order)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 border-2 border-[#CBD5E1] dark:border-slate-700 rounded-xl cursor-pointer shadow-sm active:scale-[0.98]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t.ordDetailsBtn}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </div>
            {orders.length > visibleOrdersCount && (
              <div className="px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleOrdersCount((prev) => prev + 20)}
                  className="px-4 py-2 text-xs font-semibold text-[#1D4ED8] dark:text-blue-400 bg-white dark:bg-slate-800 hover:bg-[#EFF6FF] dark:hover:bg-slate-700 border border-[#BFDBFE] dark:border-blue-800 rounded-lg cursor-pointer active:scale-[0.98]"
                >
                  {lang === 'gu'
                    ? `વધુ બતાવો (${orders.length - visibleOrdersCount} બાકી)`
                    : `Show 20 More (${orders.length - visibleOrdersCount} remaining)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {inspectedOrder && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-[#11161D]/45 dark:bg-black/70 backdrop-blur-[1px] print-order-overlay">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 h-full flex flex-col border-l border-[#E2E5E9] dark:border-slate-800 shadow-2xl print-order-sheet">
            <div className="border-b border-[#CBD5E1] dark:border-slate-800 bg-white dark:bg-slate-900 no-print shrink-0">
              <div className="px-2.5 sm:px-6 py-1.5 sm:py-2 bg-[#F8FAFC] dark:bg-slate-950 border-b border-[#CBD5E1] dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={closeOrderInspector}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-[#0F172A] dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 border border-[#CBD5E1] dark:border-slate-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{lang === 'gu' ? 'પાછા જાઓ' : 'Back'}</span>
                </button>
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={loadingItems}
                    onClick={() =>
                      downloadPrintableOrderHtml({
                        order: inspectedOrder,
                        items: inspectedItems,
                        companyName: dealer.companyName,
                        dealerCode: dealer.dealerCode,
                        dealer,
                        buyerOverride: buyerDraft ?? undefined,
                        transportSettings,
                        lang,
                      })
                    }
                    title="Download Proforma Invoice (HTML/PDF)"
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/60 hover:bg-[#DBEAFE] dark:hover:bg-blue-900/60 disabled:opacity-50 border border-[#BFDBFE] dark:border-blue-800 rounded-lg transition-all cursor-pointer whitespace-nowrap active:scale-[0.98]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="sm:hidden">HTML / PDF</span>
                    <span className="hidden sm:inline">Download Proforma Invoice (HTML/PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={closeOrderInspector}
                    aria-label="Close"
                    className="hidden sm:inline-flex p-1.5 text-[#525C68] dark:text-slate-400 hover:text-[#11161D] dark:hover:text-white rounded-xl hover:bg-[#F1F5F9] dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="px-2.5 sm:px-6 py-1 sm:py-2 flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs min-w-0 truncate">
                  <span className="font-mono font-bold text-[#0F172A] dark:text-white shrink-0">
                    {inspectedOrder.orderNumber}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <OrderStatusText status={inspectedOrder.status} />
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-semibold text-[#334155] dark:text-slate-300 truncate">
                    PO: {inspectedOrder.poNumber}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 sm:p-6 print-order-scroll space-y-3 sm:space-y-4">
              {actionError && (
                <div className="p-3 bg-[#FEF2F2] dark:bg-rose-950/50 border border-[#FECACA] dark:border-rose-800 rounded-xl text-xs font-semibold text-[#B91C1C] dark:text-rose-300 no-print">
                  {actionError}
                </div>
              )}

              {/* Additional Discount Quotation Offer Banner */}
              {inspectedOrder.quoteStatus === 'pending_customer' && (
                <div className="p-4 bg-[#FFFBEB] border-2 border-[#F59E0B] rounded-xl space-y-3 no-print shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#92400E]">
                        Quotation Offer Received — Additional {inspectedOrder.quoteAdditionalDiscountPercent ?? 0}% Discount
                      </p>
                      <p className="text-xs text-[#78350F] mt-0.5">
                        SSG Window Blinds has offered an extra{' '}
                        <strong>{inspectedOrder.quoteAdditionalDiscountPercent ?? 0}%</strong> discount on this order. Accept to lock pricing and send directly to production.
                      </p>
                      {inspectedOrder.quoteMessage && (
                        <p className="text-xs font-medium text-[#92400E] bg-white/80 border border-[#FDE68A] rounded-lg px-3 py-1.5 mt-2">
                          Admin Note: {inspectedOrder.quoteMessage}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={respondingQuote}
                      onClick={() => void handleRespondQuote(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-xl cursor-pointer shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{respondingQuote ? 'Confirming...' : 'Accept Quote & Confirm Order'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={respondingQuote}
                      onClick={() => void handleRespondQuote(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#B91C1C] bg-white hover:bg-[#FEF2F2] border-2 border-[#FCA5A5] disabled:opacity-60 rounded-xl cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Decline Offer</span>
                    </button>
                    <a
                      href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                        `*SSG WINDOW BLINDS - QUOTATION OFFER*\n` +
                        `----------------------------------------\n` +
                        `Order: *#${inspectedOrder.orderNumber || inspectedOrder.id.slice(0, 8)}*\n` +
                        `Approved Extra Discount: *${inspectedOrder.quoteAdditionalDiscountPercent ?? 0}%*\n` +
                        `Grand Total: *₹${Math.round(inspectedOrder.grandTotal ?? inspectedOrder.wholesaleTotal).toLocaleString('en-IN')}*\n` +
                        (inspectedOrder.quoteMessage ? `Remark: _${inspectedOrder.quoteMessage}_\n` : '') +
                        `\nReview quote & confirm in portal.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-xl cursor-pointer transition-colors shadow-2xs"
                      title="Share quotation offer on WhatsApp"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      <span>Share Offer on WhatsApp</span>
                    </a>
                  </div>
                </div>
              )}

              {inspectedOrder.quoteStatus === 'accepted' && (
                <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl flex items-center gap-2 text-xs font-bold text-[#15803D] no-print">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Quotation Accepted (+{inspectedOrder.additionalDiscountPercent ?? inspectedOrder.quoteAdditionalDiscountPercent ?? 0}% additional discount applied) — Confirmed for Production.
                  </span>
                </div>
              )}

              {inspectedOrder.quoteStatus === 'rejected' && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex items-center gap-2 text-xs font-semibold text-[#B91C1C] no-print">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>Quotation offer declined. Standard pricing remains active.</span>
                </div>
              )}

              {/* Handwritten / Notebook Size Photo Card */}
              {(() => {
                const isArtwork = isCustomArtworkOrder(inspectedItems, orderAttachment?.fileName);
                const designLinkItems = inspectedItems.filter((i) => Boolean(getSafeExternalUrl(i.customDesignLink)));
                return (
                  <div className="p-4 bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#CBD5E1] dark:border-slate-700 rounded-xl space-y-3 no-print">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Camera className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400" />
                        <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                          {isArtwork ? 'Custom Artwork Photo & Design Links' : 'Handwritten / Notebook Size Photo'}
                        </span>
                        {inspectedOrder.attachmentStatus === 'confirmed' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-[#F0FDF4] dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 border border-[#BBF7D0] dark:border-emerald-700 rounded">
                            {isArtwork ? 'Verified OK' : 'Sizes Confirmed OK'}
                          </span>
                        )}
                        {inspectedOrder.attachmentStatus === 'unclear' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-[#FEF2F2] dark:bg-rose-950/60 text-[#B91C1C] dark:text-rose-300 border border-[#FECACA] dark:border-rose-700 rounded">
                            Clear Photo / Excel Requested
                          </span>
                        )}
                        {inspectedOrder.hasAttachmentPhoto &&
                          (!inspectedOrder.attachmentStatus || inspectedOrder.attachmentStatus === 'pending') && (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-[#FFFBEB] dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300 border border-[#FDE68A] dark:border-amber-700 rounded">
                              Pending Admin Review
                            </span>
                          )}
                      </div>

                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 bg-white dark:bg-slate-900 hover:bg-[#EFF6FF] dark:hover:bg-slate-800 border border-[#BFDBFE] dark:border-blue-800 rounded-lg cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                            {uploadingPhoto
                              ? 'Uploading...'
                              : inspectedOrder.hasAttachmentPhoto
                                ? isArtwork
                                  ? 'Replace File'
                                  : 'Upload / Replace Photo'
                                : isArtwork
                                  ? 'Attach Photo / PDF / CDR'
                                  : 'Attach Handwritten Photo'}
                        </span>
                        <input
                          type="file"
                          accept={isArtwork ? DESIGN_FILE_ACCEPT : 'image/*'}
                          disabled={uploadingPhoto}
                          onChange={(e) => {
                            void handleUploadOrderPhoto(e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {inspectedOrder.attachmentStatus === 'unclear' && inspectedOrder.attachmentAdminNote && (
                      <div className="p-2.5 bg-[#FEF2F2] dark:bg-rose-950/50 border border-[#FCA5A5] dark:border-rose-800 rounded-lg text-xs font-semibold text-[#B91C1C] dark:text-rose-300">
                        Admin Clarification: {inspectedOrder.attachmentAdminNote}
                      </div>
                    )}

                    {(loadingDispatchPhoto || dispatchPhoto?.imageDataUrl || inspectedOrder.hasDispatchPhoto) && (
                      <div className="mb-3 p-3.5 bg-emerald-50 border-2 border-emerald-200 rounded-xl space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                          <PackageCheck className="w-4 h-4 text-emerald-700" />
                          <span>Order Dispatched — Proof Photo</span>
                        </div>
                        {loadingDispatchPhoto ? (
                          <div className="h-24 bg-white border border-emerald-200 rounded-lg animate-pulse" />
                        ) : dispatchPhoto?.imageDataUrl ? (
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setZoomDispatchPhoto(dispatchPhoto.imageDataUrl)}
                              className="cursor-zoom-in"
                              title="Tap to zoom"
                            >
                              <img
                                src={dispatchPhoto.imageDataUrl}
                                alt="Dispatch proof photo"
                                className="max-h-48 rounded-lg border-2 border-white shadow bg-white object-contain"
                              />
                            </button>
                            <div className="text-xs text-emerald-900 space-y-1.5">
                              {dispatchPhoto.note && (
                                <p className="font-semibold text-emerald-950">{dispatchPhoto.note}</p>
                              )}
                              <p className="text-[11px] text-emerald-800">
                                Dispatched: {formatTimestamp(dispatchPhoto.updatedAt)}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadDataUrlFile(
                                    dispatchPhoto.imageDataUrl,
                                    `${inspectedOrder.orderNumber}-dispatch.webp`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-md cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download Dispatch Photo</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-emerald-800">
                            Dispatch photo is being synced — please refresh in a moment.
                          </p>
                        )}
                      </div>
                    )}

                    {loadingAttachment ? (
                      <div className="h-24 bg-white border border-[#E2E5E9] rounded-lg animate-pulse" />
                    ) : orderAttachment?.imageDataUrl ? (() => {
                      const attMeta = getAttachmentFileMeta(orderAttachment.imageDataUrl, orderAttachment.fileName);
                      return (
                        <div className="flex flex-wrap items-center gap-3">
                          {attMeta.isImage ? (
                            <img
                              src={orderAttachment.imageDataUrl}
                              alt={orderAttachment.fileName || 'Order attachment photo'}
                              className="max-h-48 rounded-lg border border-[#CBD5E1] bg-white object-contain"
                            />
                          ) : (
                            <div className="h-24 w-24 rounded-xl border-2 border-[#BFDBFE] bg-[#EFF6FF] flex flex-col items-center justify-center shrink-0">
                              <FileText className="w-8 h-8 text-[#1D4ED8]" />
                              <span className="text-[11px] font-extrabold text-[#1E3A8A] tracking-wider uppercase mt-1">
                                {attMeta.badgeLabel}
                              </span>
                            </div>
                          )}
                          <div className="text-xs text-[#475569] space-y-1.5">
                            <p className="font-mono font-semibold text-[#0F172A] break-all">
                              {orderAttachment.fileName} ({attMeta.sizeKb} KB)
                            </p>
                            <p>Uploaded: {formatTimestamp(orderAttachment.updatedAt)}</p>
                            <button
                              type="button"
                              onClick={() =>
                                downloadDataUrlFile(
                                  orderAttachment.imageDataUrl,
                                  orderAttachment.fileName || `${inspectedOrder.orderNumber}-artwork.${attMeta.ext}`
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-white hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded-md cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>{attMeta.isImage ? 'Download Photo' : `Download ${attMeta.badgeLabel} File`}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })() : artworkFiles.length === 0 ? (
                      <p className="text-xs text-[#64748B]">
                        {isArtwork
                          ? 'No artwork file attached yet. Upload JPG, PNG, WebP, GIF, PDF, CDR, AI, EPS, SVG, or ZIP (up to 50 MB per file; auto-compressed after 30 days).'
                          : 'No handwritten notebook photo attached yet. You can attach one if you want Admin to verify measurements.'}
                      </p>
                    ) : null}

                    {artworkFiles.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-[#CBD5E1]">
                        <span className="text-[11px] font-bold text-[#0F172A] dark:text-slate-100 block">
                          Uploaded Full-Quality Files ({artworkFiles.length}) · Auto-compressed after 30 days
                        </span>
                        <div className="space-y-1.5">
                          {artworkFiles.map((af) => (
                            <div
                              key={af.id}
                              className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-lg text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shrink-0">
                                  {af.ext}
                                </span>
                                <span className="font-mono font-semibold text-[#0F172A] dark:text-white truncate">
                                  {af.fileName}
                                </span>
                                <span className="text-[11px] font-mono text-[#64748B] shrink-0">
                                  {af.isGzipped
                                    ? `${formatFileSizeBytes(af.storedSizeBytes)} (Compressed · Orig ${formatFileSizeBytes(af.originalSizeBytes)})`
                                    : formatFileSizeBytes(af.originalSizeBytes)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadOrderArtworkFile(af, token || null).catch((err) =>
                                    setActionError(err instanceof Error ? err.message : 'Download failed.')
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-[#F8FAFC] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded-md cursor-pointer shrink-0"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {designLinkItems.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-[#CBD5E1]">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F172A]">
                          <Link2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          <span>Submitted Design Links ({designLinkItems.length})</span>
                        </div>
                        {designLinkItems.map((item, idx) => {
                          const safeUrl = getSafeExternalUrl(item.customDesignLink);
                          if (!safeUrl) return null;
                          const copyKey = `dealer-link-${item.id || idx}`;
                          return (
                            <div
                              key={item.id || idx}
                              className="flex flex-wrap items-center justify-between gap-2 p-2 bg-white border border-[#CBD5E1] rounded-lg"
                            >
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-[#0F172A]">
                                  {item.roomTag ? `${item.roomTag} · ` : ''}
                                  {item.productName || item.materialName || 'Customized Blind'} ({item.widthInches}" × {item.heightInches}")
                                </div>
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] font-mono text-[#1D4ED8] hover:underline break-all"
                                >
                                  {safeUrl}
                                </a>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] rounded"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Open</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(safeUrl).then(() => {
                                      setCopiedLinkKey(copyKey);
                                      setTimeout(() => setCopiedLinkKey((c) => (c === copyKey ? null : c)), 2000);
                                    }).catch(() => {});
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded cursor-pointer"
                                >
                                  {copiedLinkKey === copyKey ? (
                                    <>
                                      <Check className="w-3 h-3 text-[#15803D]" />
                                      <span className="text-[#15803D]">Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {loadingItems ? (
                <div className="space-y-2">
                  <div className="h-24 bg-[#F1F5F9] rounded animate-pulse" />
                  <div className="h-40 bg-[#F1F5F9] rounded animate-pulse" />
                </div>
              ) : (
                <ProformaInvoiceSheet
                  order={inspectedOrder}
                  items={inspectedItems}
                  dealer={dealer}
                  buyerOverride={buyerDraft ?? undefined}
                  onBuyerChange={setBuyerDraft}
                  transportSettings={transportSettings}
                  {...(isAdmin
                    ? {
                        discountPercentInput: adminDiscInput,
                        onDiscountPercentInputChange: setAdminDiscInput,
                        onApplyDiscount: (pct) => void handleAdminApplyOwnOrderDiscount(pct),
                        applyingDiscount: applyingAdminDisc,
                        discountApplyStatus: adminDiscStatus,
                        discountApplyError: adminDiscError,
                      }
                    : {})}
                />
              )}
            </div>

            {/* PRODUCTION LOCK CANCELLATION RULE */}
            <div className="shrink-0 px-2.5 sm:px-6 py-2 sm:py-3 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 no-print">
              {inspectedOrder.status === 'submitted' ? (
                confirmCancelOrderId === inspectedOrder.id ? (
                  <div className="w-full flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] sm:text-xs font-bold text-[#B91C1C] dark:text-rose-400">
                      Cancel {inspectedOrder.orderNumber}?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={cancellingOrder}
                        onClick={() => void handleCancelSubmittedOrder(inspectedOrder)}
                        className="px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        {cancellingOrder ? 'Cancelling...' : 'Yes, Cancel'}
                      </button>
                      <button
                        type="button"
                        disabled={cancellingOrder}
                        onClick={() => setConfirmCancelOrderId(null)}
                        className="px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#0F172A] dark:text-slate-200 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-lg cursor-pointer"
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[11px] sm:text-xs font-bold text-[#475569] dark:text-slate-400 truncate">
                        <span className="sm:hidden">Editable before production</span>
                        <span className="hidden sm:inline">
                          You can edit &amp; resubmit or cancel this order before Admin takes it into production.
                        </span>
                      </p>
                      {revisedBanner && (
                        <p className="text-[11px] font-bold text-[#15803D] dark:text-emerald-400">{revisedBanner}</p>
                      )}
                      {actionError && (
                        <p className="text-[11px] font-bold text-[#B91C1C] dark:text-rose-400">{actionError}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={loadingItems}
                        onClick={() => {
                          setActionError('');
                          setRevisedBanner('');
                          setEditingOrderOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer shadow-xs disabled:opacity-50 whitespace-nowrap active:scale-[0.98]"
                      >
                        <Pencil className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelOrderId(inspectedOrder.id)}
                        className="px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#B91C1C] dark:text-rose-300 bg-white dark:bg-slate-800 hover:bg-[#FEF2F2] dark:hover:bg-rose-950/60 border border-[#FECACA] dark:border-rose-800 rounded-lg cursor-pointer shadow-xs whitespace-nowrap active:scale-[0.98]"
                      >
                        {t.ordCancelUnscheduled}
                      </button>
                    </div>
                  </>
                )
              ) : (
                <div className="w-full flex items-center gap-2 px-2.5 py-1.5 sm:py-2 bg-[#FFFBEB] dark:bg-amber-950/40 border border-[#FDE68A] dark:border-amber-800 rounded-lg text-[#92400E] dark:text-amber-300">
                  <Lock className="w-3.5 h-3.5 shrink-0 text-[#D97706] dark:text-amber-400" />
                  <span className="text-[11px] sm:text-xs font-bold truncate">
                    Status: <span className="uppercase">{inspectedOrder.status}</span> (In Production · Locked)
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {editingOrderOpen && inspectedOrder && (
        <EditSubmittedOrderModal
          order={inspectedOrder}
          items={inspectedItems}
          dealer={dealer}
          transportSettings={transportSettings}
          token={token}
          onClose={() => setEditingOrderOpen(false)}
          onRevised={(updatedOrder, updatedItems) => {
            setInspectedOrder(updatedOrder);
            setInspectedItems(updatedItems);
            setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
            setEditingOrderOpen(false);
            setRevisedBanner(
              `Order ${updatedOrder.orderNumber} revised (#${updatedOrder.revisionNumber || 1}) and resubmitted to Admin!`
            );
            showSsgToast({ message: `Order ${updatedOrder.orderNumber} revised!`, tone: 'success' });
            setTimeout(() => setRevisedBanner(''), 5000);
          }}
        />
      )}

      {zoomDispatchPhoto && (
        <div
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 no-print"
          onClick={() => setZoomDispatchPhoto(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white dark:bg-slate-900 rounded-2xl p-3 shadow-2xl border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-bold text-slate-900 dark:text-white">Dispatch Proof Photo</span>
              <button
                type="button"
                onClick={() => setZoomDispatchPhoto(null)}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={zoomDispatchPhoto}
              alt="Dispatch proof full size"
              className="max-h-[75vh] w-full object-contain rounded-lg bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
