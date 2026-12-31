import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ElasticDots, SkeletonSweepRows, TiltedOrbitLoader } from './MotionPrimitives';
import {
  ArrowLeft,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Crop,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  IndianRupee,
  Layers,
  Link2,
  Mail,
  MessageCircle,
  Moon,
  PackageCheck,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Search,
  Send,
  Smartphone,
  Sun,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { apiRequest, ApiError, getStoredSessionEnvelope, resolveApiUrl } from '../api';
import { auth } from '../firebase';
import {
  fetchAllowedAdminEmails,
  addAllowedAdminEmail,
  removeAllowedAdminEmail,
  fetchAllDealers,
  fetchAllDealerInvites,
  adminUpdateDealer,
  adminCreateDealerInvite,
  fetchOrderItems,
  adminUpdateOrder,
  adminApplyOrderDiscount,
  adminSendOrderQuote,
  fetchOrderAttachment,
  adminReviewOrderAttachment,
  saveDispatchPhoto,
  fetchDispatchPhoto,
  deleteDispatchPhoto,
  saveTransportSettings,
  fetchCustomShadeImages,
  fetchPublicAndroidAppConfig,
  saveAdminAndroidAppConfig,
  subscribeCustomerLeads,
  fetchCustomerLeads,
  updateCustomerLeadAdmin,
  deleteCustomerLeadAdmin,
} from '../services/firestoreData';
import {
  DEFAULT_ANDROID_APK_URL,
  DEFAULT_ANDROID_APK_VERSION,
  getCustomerPortalShareUrl,
  normalizeDirectApkUrl,
  resolveCustomerDownloadHref,
} from '../utils/androidAppDistribution';
import {
  COMPANY_LOGO_URL,
  DEFAULT_TRANSPORT_SETTINGS,
  SHADE_CATALOG,
  aggregateOrderGst,
  getDefaultDiscountForDealerCode,
  getGstSlabLabel,
  isAhmedabadAddress,
} from '../data/catalog';
import { useI18n } from '../i18n/I18nContext';
import type {
  AccountStatus,
  AdminEmailEntry,
  CustomProductDefinition,
  DealerAccount,
  DealerTier,
  CustomerLead,
  CustomerLeadStatus,
  DispatchPhotoRecord,
  GstSlab,
  OrderArtworkFileRecord,
  OrderAttachmentRecord,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  TransportSettings,
} from '../types';
import { ACCOUNT_STATUS_META, ORDER_STATUS_META, formatCurrency, formatTimestamp, formatWholeCurrency } from '../utils/formatters';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { LiveClock } from './LiveClock';
import {
  exportAdminBackupJson,
  exportDealersCsv,
  exportOrdersCsv,
} from '../utils/backupExport';
import { buildPrintableOrderHtml, downloadPrintableOrderHtml, triggerOrderPrint } from '../utils/printOrder';
import { downloadProformaExcel, downloadProformaPdf } from '../utils/exportProforma';
import {
  buildDesignDeptItemShareText,
  buildDesignDeptShareText,
  buildWhatsAppShareHref,
  copyImageDataUrlToClipboard,
  dataUrlToFile,
  downloadDataUrlFile,
  getAttachmentFileMeta,
  getSafeExternalUrl,
  isCustomArtworkOrder,
  loadDesignDeptWhatsApp,
  openExternalLinkSafe,
  parseDesignDeptWhatsAppTarget,
  saveDesignDeptWhatsApp,
  formatFileSizeBytes,
} from '../utils/artworkShare';
import {
  compressOrderArtworkFileNow,
  downloadOrderArtworkFile,
  fetchOrderArtworkFiles,
} from '../services/artworkUpload';
import {
  compressImageFileToDataUrl,
  matchFilenameToShadeCode,
  resolveShadeImageUrl,
} from '../utils/shadeImageLookup';
import {
  cropDataUrlToJpeg,
  extractPdfCataloguePages,
  type ExtractedPdfPage,
} from '../utils/pdfCatalogueExtractor';
import { getShadeAliasInfo, matchesShadeAliasSearch } from '../data/shadeAliases';
import { ALL_SHADE_INDEX } from '../utils/shadeResolver';
import {
  formatAllowedCatalogsSummary,
  getAllCatalogOptions,
  sanitizeAllowedCatalogs,
} from '../utils/catalogAccess';
import { AdminAnalyticsStrip } from './AdminAnalyticsStrip';
import { AdminProductBuilder } from './AdminProductBuilder';
import { type EditableBuyerDetails, getInitialBuyerDetails, ProformaInvoiceSheet } from './ProformaInvoiceSheet';
import { SizeStickersModal } from './SizeStickersModal';
import { AccountStatusText, OrderStatusText } from './StatusIndicator';
import { showSsgToast } from './ToastBar';
import { useTheme } from '../context/ThemeContext';

function CatalogAccessSelector({
  useAllCatalogs,
  selectedIds,
  customProducts,
  onChangeMode,
  onChangeSelectedIds,
  compact = false,
}: {
  useAllCatalogs: boolean;
  selectedIds: string[];
  customProducts: CustomProductDefinition[];
  onChangeMode: (useAll: boolean) => void;
  onChangeSelectedIds: (nextIds: string[]) => void;
  compact?: boolean;
}) {
  const options = useMemo(() => getAllCatalogOptions(customProducts), [customProducts]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const standardOpts = options.filter((o) => o.group === 'standard');
  const specialtyOpts = options.filter((o) => o.group !== 'standard');

  function toggleId(id: string) {
    if (selectedSet.has(id)) {
      onChangeSelectedIds(selectedIds.filter((item) => item !== id));
    } else {
      onChangeSelectedIds([...selectedIds, id]);
    }
  }

  return (
    <div className={`bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg ${compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#11161D]">
          Catalog Access Permission
        </span>
        <div className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5">
          <button
            type="button"
            onClick={() => onChangeMode(true)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              useAllCatalogs
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#475569] hover:text-[#11161D]'
            }`}
          >
            All Catalogs
          </button>
          <button
            type="button"
            onClick={() => onChangeMode(false)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              !useAllCatalogs
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#475569] hover:text-[#11161D]'
            }`}
          >
            Selected Only
          </button>
        </div>
      </div>

      {useAllCatalogs ? (
        <p className="text-[11px] text-[#525C68]">
          Customer can browse, configure shades, search, and order across all standard and active specialty catalogs.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#475569] font-medium tabular-nums">
              {selectedIds.length} of {options.length} catalogs enabled
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeSelectedIds(options.map((o) => o.id))}
                className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Select All
              </button>
              <span className="text-[#CBD5E1]">|</span>
              <button
                type="button"
                onClick={() => onChangeSelectedIds([])}
                className="font-semibold text-[#64748B] hover:text-[#11161D] hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#64748B] mb-1">
                Standard Blind Catalogs
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {standardOpts.map((opt) => {
                  const checked = selectedSet.has(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-start gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#11161D] font-semibold'
                          : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleId(opt.id)}
                        className="mt-0.5 rounded border-[#CBD5E1] text-[#1D4ED8]"
                      />
                      <span className="leading-snug">{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {specialtyOpts.length > 0 && (
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#64748B] mb-1">
                  Specialty &amp; Custom Catalogs
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {specialtyOpts.map((opt) => {
                    const checked = selectedSet.has(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#11161D] font-semibold'
                            : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleId(opt.id)}
                          className="mt-0.5 rounded border-[#CBD5E1] text-[#1D4ED8]"
                        />
                        <span className="leading-snug">
                          {opt.label}
                          {!opt.active ? ' (Inactive)' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {selectedIds.length === 0 && (
            <p className="text-[11px] font-medium text-[#B91C1C]">
              Select at least 1 catalog above, or switch to All Catalogs.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export type AdminSection = 'orders' | 'accounts' | 'dispatches' | 'mobiles' | 'catalogue' | 'products';

interface AdminPanelProps {
  token: string;
  activeSection: AdminSection;
  onSectionChange: (sec: AdminSection) => void;
  transportSettings?: TransportSettings;
  onTransportSettingsChange?: (cfg: TransportSettings) => void;
  shadeImages?: Record<string, string>;
  onShadeImagesChange?: (imgs: Record<string, string>) => void;
  customProducts?: CustomProductDefinition[];
  onCustomProductsChange?: (next: CustomProductDefinition[]) => void;
  ordersOverride?: OrderRecord[];
  onOrdersChange?: (nextOrders: OrderRecord[]) => void;
  dealersOverride?: DealerAccount[];
  onDealersChange?: (nextDealers: DealerAccount[]) => void;
  loadingOrdersOverride?: boolean;
  loadingDealersOverride?: boolean;
  lastSyncedAt?: string | null;
  onManualRefreshAll?: () => Promise<void>;
  externalOrderToOpen?: OrderRecord | null;
  onExternalOrderOpened?: () => void;
}

interface QueuedShadeUpload {
  id: string;
  fileName: string;
  code: string;
  matchLabel: string;
  isCatalogMatch: boolean;
  dataUrl: string;
}

export function AdminPanel({
  token,
  activeSection,
  onSectionChange,
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  onTransportSettingsChange,
  shadeImages = {},
  onShadeImagesChange,
  customProducts = [],
  onCustomProductsChange,
  ordersOverride,
  onOrdersChange,
  dealersOverride,
  onDealersChange,
  loadingOrdersOverride,
  loadingDealersOverride,
  lastSyncedAt,
  onManualRefreshAll,
  externalOrderToOpen,
  onExternalOrderOpened,
}: AdminPanelProps) {
  const { lang, t } = useI18n();
  const { resolvedTheme, preference, setPreference, isAppEnvironment } = useTheme();
  const [internalOrders, setInternalOrders] = useState<OrderRecord[]>([]);
  const [internalDealers, setInternalDealers] = useState<DealerAccount[]>([]);
  const [internalLoadingOrders, setInternalLoadingOrders] = useState(true);
  const [internalLoadingDealers, setInternalLoadingDealers] = useState(true);
  const [loadError, setLoadError] = useState('');

  const orders = ordersOverride ?? internalOrders;
  const dealers = dealersOverride ?? internalDealers;
  const loadingOrders = loadingOrdersOverride ?? internalLoadingOrders;
  const loadingDealers = loadingDealersOverride ?? internalLoadingDealers;
  const hasExternalSync = ordersOverride !== undefined && Boolean(onManualRefreshAll);

  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const dealersRef = useRef(dealers);
  dealersRef.current = dealers;

  const setOrders = useCallback(
    (updater: OrderRecord[] | ((prev: OrderRecord[]) => OrderRecord[])) => {
      if (ordersOverride !== undefined && onOrdersChange) {
        const next = typeof updater === 'function' ? updater(ordersRef.current) : updater;
        onOrdersChange(next);
      } else {
        setInternalOrders(updater);
      }
    },
    [ordersOverride, onOrdersChange]
  );

  const setDealers = useCallback(
    (updater: DealerAccount[] | ((prev: DealerAccount[]) => DealerAccount[])) => {
      if (dealersOverride !== undefined && onDealersChange) {
        const next = typeof updater === 'function' ? updater(dealersRef.current) : updater;
        onDealersChange(next);
      } else {
        setInternalDealers(updater);
      }
    },
    [dealersOverride, onDealersChange]
  );

  const [orderSearch, setOrderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [visibleOrdersCount, setVisibleOrdersCount] = useState(25);
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItemRecord[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [printBlockedNotice, setPrintBlockedNotice] = useState(false);
  const [buyerDraft, setBuyerDraft] = useState<EditableBuyerDetails | null>(null);
  const [stickerModalOpen, setStickerModalOpen] = useState(false);
  const [piDownloadMenuOpen, setPiDownloadMenuOpen] = useState(false);
  const [downloadingPiFormat, setDownloadingPiFormat] = useState<'pdf' | 'excel' | 'html' | null>(null);

  const [nextStatus, setNextStatus] = useState<OrderStatus>('in_production');
  const [dispatchCarrier, setDispatchCarrier] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [estimatedDispatchDate, setEstimatedDispatchDate] = useState('');
  const [crateCount, setCrateCount] = useState<number>(0);
  const [orderCourierChargeInput, setOrderCourierChargeInput] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [notifyClient, setNotifyClient] = useState(true);
  const [notificationMessage, setNotificationMessage] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderSavedFlash, setOrderSavedFlash] = useState(false);
  const [quoteDiscountPercent, setQuoteDiscountPercent] = useState<number>(0);
  const [quoteMessage, setQuoteMessage] = useState('');
  const [sendingQuote, setSendingQuote] = useState(false);
  const [quoteSentFlash, setQuoteSentFlash] = useState(false);
  const [discountApplyStatus, setDiscountApplyStatus] = useState<
    'idle' | 'applying' | 'applied' | 'error'
  >('idle');
  const [discountApplyError, setDiscountApplyError] = useState('');
  const [orderAttachment, setOrderAttachment] = useState<OrderAttachmentRecord | null>(null);
  const [artworkFiles, setArtworkFiles] = useState<OrderArtworkFileRecord[]>([]);
  const [compressingFileId, setCompressingFileId] = useState<string | null>(null);
  const [loadingAttachment, setLoadingAttachment] = useState(false);
  const [attachmentNote, setAttachmentNote] = useState('');
  const [reviewingAttachment, setReviewingAttachment] = useState(false);
  const [dispatchPhoto, setDispatchPhoto] = useState<DispatchPhotoRecord | null>(null);
  const [loadingDispatchPhoto, setLoadingDispatchPhoto] = useState(false);
  const [uploadingDispatchPhoto, setUploadingDispatchPhoto] = useState(false);
  const [dispatchPhotoNote, setDispatchPhotoNote] = useState('');
  const [dispatchPhotoError, setDispatchPhotoError] = useState('');
  const [dispatchPhotoFlash, setDispatchPhotoFlash] = useState(false);
  const [copiedArtworkKey, setCopiedArtworkKey] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState('');
  const [designDeptWaRaw, setDesignDeptWaRaw] = useState<string>(() => loadDesignDeptWhatsApp());
  const [designDeptWaDraft, setDesignDeptWaDraft] = useState<string>(() => loadDesignDeptWhatsApp());
  const [showDesignDeptConfig, setShowDesignDeptConfig] = useState(false);
  const [designDeptConfigError, setDesignDeptConfigError] = useState('');
  const [designDeptSavedFlash, setDesignDeptSavedFlash] = useState(false);

  const [adminEmails, setAdminEmails] = useState<AdminEmailEntry[]>([]);
  const [loadingAdminEmails, setLoadingAdminEmails] = useState(true);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminEmailLabel, setNewAdminEmailLabel] = useState('');
  const [adminEmailError, setAdminEmailError] = useState('');
  const [addingAdminEmail, setAddingAdminEmail] = useState(false);
  const [adminAccessTab, setAdminAccessTab] = useState<'leads' | 'requests' | 'admins' | 'androidApp'>('leads');
  const [emailAlertsConfigured, setEmailAlertsConfigured] = useState<boolean | null>(null);

  // Sales Leads (early login contact capture: Email + Mobile from OTP & Google logins)
  const [firestoreLeads, setFirestoreLeads] = useState<CustomerLead[]>([]);
  const [serverLeads, setServerLeads] = useState<CustomerLead[]>([]);
  const [leadStatusFilter, setLeadStatusFilter] = useState<'all' | CustomerLeadStatus>('all');
  const [leadViewMode, setLeadViewMode] = useState<'board' | 'list'>('board');
  const [leadSearch, setLeadSearch] = useState('');
  const [leadNoteDrafts, setLeadNoteDrafts] = useState<Record<string, string>>({});
  const [busyLeadId, setBusyLeadId] = useState('');
  const [copiedLeadId, setCopiedLeadId] = useState('');

  // Android App (.apk) Customer Distribution state
  const [apkUrlDraft, setApkUrlDraft] = useState(DEFAULT_ANDROID_APK_URL);
  const [apkVersionDraft, setApkVersionDraft] = useState(DEFAULT_ANDROID_APK_VERSION);
  const [apkNotesDraft, setApkNotesDraft] = useState('');
  const [hasUploadedApk, setHasUploadedApk] = useState(false);
  const [uploadedApkBytes, setUploadedApkBytes] = useState(0);
  const [savingApkConfig, setSavingApkConfig] = useState(false);
  const [uploadingApkFile, setUploadingApkFile] = useState(false);
  const [apkStatusMsg, setApkStatusMsg] = useState('');
  const [apkErrorMsg, setApkErrorMsg] = useState('');
  const [copiedCustomerLink, setCopiedCustomerLink] = useState(false);

  // Edit Dealer Terms Modal
  const [editingDealer, setEditingDealer] = useState<DealerAccount | null>(null);
  const [dealerStatus, setDealerStatus] = useState<AccountStatus>('approved');
  const [dealerTier, setDealerTier] = useState<DealerTier>('Trade Standard');
  const [dealerDiscountPercent, setDealerDiscountPercent] = useState<number>(0);
  const [dealerGstSlab, setDealerGstSlab] = useState<GstSlab>('auto');
  const [dealerCourierChargeInput, setDealerCourierChargeInput] = useState<string>('');
  const [dealerGstNo, setDealerGstNo] = useState<string>('');
  const [dealerAddress, setDealerAddress] = useState<string>('');
  const [dealerUseAllCatalogs, setDealerUseAllCatalogs] = useState<boolean>(true);
  const [dealerAllowedCatalogs, setDealerAllowedCatalogs] = useState<string[]>([]);
  const [dealerFormError, setDealerFormError] = useState<string>('');
  const [savingDealer, setSavingDealer] = useState(false);
  const [reviewingDealerId, setReviewingDealerId] = useState<string | null>(null);
  const [pendingDiscounts, setPendingDiscounts] = useState<Record<string, number>>({});
  const [pendingGstSlabs, setPendingGstSlabs] = useState<Record<string, GstSlab>>({});
  const [pendingCatalogModes, setPendingCatalogModes] = useState<Record<string, 'all' | 'selected'>>({});
  const [pendingAllowedCatalogsMap, setPendingAllowedCatalogsMap] = useState<Record<string, string[]>>({});

  // Create New Customer Unique Code Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newContact, setNewContact] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newGstNo, setNewGstNo] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newDiscountPercent, setNewDiscountPercent] = useState<number>(0);
  const [newGstSlab, setNewGstSlab] = useState<GstSlab>('auto');
  const [newCourierChargeInput, setNewCourierChargeInput] = useState<string>('');
  const [newUseAllCatalogs, setNewUseAllCatalogs] = useState<boolean>(true);
  const [newAllowedCatalogs, setNewAllowedCatalogs] = useState<string[]>([]);
  const [discountManuallyEdited, setDiscountManuallyEdited] = useState(false);
  const [createError, setCreateError] = useState('');
  const [creatingDealer, setCreatingDealer] = useState(false);

  const [freightDraft, setFreightDraft] = useState<TransportSettings>(transportSettings);
  const [savingFreight, setSavingFreight] = useState(false);
  const [freightSavedFlash, setFreightSavedFlash] = useState(false);

  // Shade Catalogue Photo Uploader states
  const [catFamilyFilter, setCatFamilyFilter] = useState<'ALL' | 'Roller' | 'Zebra' | 'Wooden' | 'Roman'>('ALL');
  const [catPhotoSearch, setCatPhotoSearch] = useState('');
  const [catPhotoStatusFilter, setCatPhotoStatusFilter] = useState<'all' | 'uploaded' | 'missing'>('all');
  const [queuedUploads, setQueuedUploads] = useState<QueuedShadeUpload[]>([]);
  const [preparingUploads, setPreparingUploads] = useState(false);
  const [pdfProgressText, setPdfProgressText] = useState('');
  const [pdfPages, setPdfPages] = useState<ExtractedPdfPage[]>([]);
  const [pdfPageCodeDrafts, setPdfPageCodeDrafts] = useState<Record<string, string>>({});
  const [croppingPage, setCroppingPage] = useState<ExtractedPdfPage | null>(null);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [cropShadeCode, setCropShadeCode] = useState('');
  const [cropAddedCount, setCropAddedCount] = useState(0);
  const cropDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const cropContainerRef = useRef<HTMLDivElement | null>(null);
  const [uploadingQueue, setUploadingQueue] = useState(false);
  const [catalogueNotice, setCatalogueNotice] = useState('');
  const [catalogueError, setCatalogueError] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState<{ code: string; url: string; label?: string } | null>(null);

  useEffect(() => {
    setFreightDraft(transportSettings);
  }, [transportSettings]);

  const refreshAdminData = useCallback(async () => {
    setLoadError('');
    try {
      const hasFirebaseAuth = Boolean(auth.currentUser);
      const [emailsRes, images, emailStat] = await Promise.all([
        hasFirebaseAuth
          ? fetchAllowedAdminEmails().catch(async () => {
              const r = await apiRequest<{ emails: AdminEmailEntry[] }>('/api/admin/allowed-emails', token);
              return r.emails;
            })
          : apiRequest<{ emails: AdminEmailEntry[] }>('/api/admin/allowed-emails', token).then((r) => r.emails),
        hasFirebaseAuth
          ? fetchCustomShadeImages().catch(() => ({}))
          : apiRequest<{ images: Record<string, string> }>('/api/shade-images', token)
              .then((r) => r.images || {})
              .catch(() => ({})),
        apiRequest<{ configured: boolean }>('/api/admin/email-status', token).catch(() => null),
        hasExternalSync && onManualRefreshAll
          ? onManualRefreshAll()
          : apiRequest<{ dealers: DealerAccount[] }>('/api/admin/dealers', token)
              .then((r) => setInternalDealers(r.dealers || []))
              .catch(() => {
                if (hasFirebaseAuth) {
                  return fetchAllDealers().then((dealersList) => setInternalDealers(dealersList));
                }
              }),
      ]);

      setAdminEmails(emailsRes);
      if (hasFirebaseAuth && emailsRes.length > 0) {
        apiRequest('/api/admin/sync-allowed-emails', token, {
          method: 'POST',
          body: JSON.stringify({ emails: emailsRes }),
        }).catch(() => {});
      }
      if (emailStat && typeof emailStat.configured === 'boolean') {
        setEmailAlertsConfigured(emailStat.configured);
      }
      if (images && Object.keys(images).length > 0 && onShadeImagesChange) {
        onShadeImagesChange(images);
      }

      // Load Android App (.apk) customer distribution settings
      const [srvApk, fsApk] = await Promise.all([
        fetch(resolveApiUrl('/api/public/android-app'))
          .then(async (r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetchPublicAndroidAppConfig().catch(() => null),
      ]);
      const srvApkUrl = (srvApk?.apkUrl || '').trim();
      const fsApkUrl = (fsApk?.apkUrl || '').trim();
      const chosenUrl =
        srvApk?.hasUploadedApk && srvApkUrl
          ? srvApkUrl
          : fsApkUrl || srvApkUrl || DEFAULT_ANDROID_APK_URL;
      setApkUrlDraft(chosenUrl);
      setApkVersionDraft(
        (fsApk?.versionLabel || srvApk?.versionLabel || DEFAULT_ANDROID_APK_VERSION).trim()
      );
      setApkNotesDraft((fsApk?.notes || srvApk?.notes || '').trim());
      setHasUploadedApk(Boolean(srvApk?.hasUploadedApk));
      setUploadedApkBytes(Number(srvApk?.uploadedFileSizeBytes || 0));

      // Load Sales Leads from Express & Firestore (merged cleanly so zero leads are missed)
      const [srvLeadsRes, fsLeadsRes] = await Promise.all([
        apiRequest<{ leads: CustomerLead[] }>('/api/admin/leads', token).catch(() => null),
        hasFirebaseAuth ? fetchCustomerLeads().catch(() => []) : Promise.resolve([]),
      ]);
      if (srvLeadsRes?.leads && Array.isArray(srvLeadsRes.leads)) {
        setServerLeads(srvLeadsRes.leads);
      }
      if (Array.isArray(fsLeadsRes)) {
        setFirestoreLeads(fsLeadsRes);
      }
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load Admin data.');
      }
    } finally {
      setInternalLoadingOrders(false);
      setInternalLoadingDealers(false);
      setLoadingAdminEmails(false);
    }
  }, [onShadeImagesChange, hasExternalSync, onManualRefreshAll, token]);

  // Live Firestore subscription for Sales Leads
  useEffect(() => {
    if (!auth.currentUser) return;
    const unsub = subscribeCustomerLeads((list) => {
      setFirestoreLeads(list);
    });
    return () => unsub();
  }, []);

  // Merge Firestore + Express leads deduplicating by uid/email so salesperson sees every contact once
  const mergedLeads = useMemo<Array<CustomerLead & { _sources: { fsId?: string; srvId?: string } }>>(() => {
    const map = new Map<string, CustomerLead & { _sources: { fsId?: string; srvId?: string } }>();
    const addOrMerge = (lead: CustomerLead, origin: 'fs' | 'srv') => {
      const emailKey = (lead.email || '').trim().toLowerCase();
      const key = lead.uid ? `uid:${lead.uid}` : emailKey ? `email:${emailKey}` : `id:${lead.id}`;
      let existingKey = map.has(key) ? key : '';
      if (!existingKey && emailKey) {
        for (const [k, v] of map.entries()) {
          if ((v.email || '').trim().toLowerCase() === emailKey) {
            existingKey = k;
            break;
          }
        }
      }
      if (!existingKey) {
        map.set(key, {
          ...lead,
          _sources: origin === 'fs' ? { fsId: lead.id } : { srvId: lead.id },
        });
        return;
      }
      const ex = map.get(existingKey)!;
      const newer = (lead.updatedAt || '') > (ex.updatedAt || '');
      const statusRank: Record<CustomerLeadStatus, number> = {
        new: 1,
        contacted: 2,
        registered: 3,
      };
      map.set(existingKey, {
        ...ex,
        phone: (newer ? lead.phone || ex.phone : ex.phone || lead.phone) || '',
        contactName: (newer ? lead.contactName || ex.contactName : ex.contactName || lead.contactName) || '',
        companyName: (newer ? lead.companyName || ex.companyName : ex.companyName || lead.companyName) || '',
        dealerCode: (newer ? lead.dealerCode || ex.dealerCode : ex.dealerCode || lead.dealerCode) || '',
        notes: (newer ? lead.notes || ex.notes : ex.notes || lead.notes) || '',
        status: statusRank[lead.status] >= statusRank[ex.status] ? lead.status : ex.status,
        source: ex.source === 'firm_setup' || lead.source === 'firm_setup' ? 'firm_setup' : newer ? lead.source : ex.source,
        updatedAt: (lead.updatedAt || '') > (ex.updatedAt || '') ? lead.updatedAt : ex.updatedAt,
        createdAt: ex.createdAt && lead.createdAt ? (lead.createdAt < ex.createdAt ? lead.createdAt : ex.createdAt) : ex.createdAt || lead.createdAt,
        _sources: {
          fsId: origin === 'fs' ? lead.id : ex._sources.fsId,
          srvId: origin === 'srv' ? lead.id : ex._sources.srvId,
        },
      });
    };

    for (const l of firestoreLeads) addOrMerge(l, 'fs');
    for (const l of serverLeads) addOrMerge(l, 'srv');
    return Array.from(map.values()).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }, [firestoreLeads, serverLeads]);

  const newLeadsCount = useMemo(
    () => mergedLeads.filter((l) => l.status === 'new').length,
    [mergedLeads]
  );

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return mergedLeads.filter((l) => {
      if (leadStatusFilter !== 'all' && l.status !== leadStatusFilter) return false;
      if (!q) return true;
      return (
        (l.email || '').toLowerCase().includes(q) ||
        (l.phone || '').toLowerCase().includes(q) ||
        (l.contactName || '').toLowerCase().includes(q) ||
        (l.companyName || '').toLowerCase().includes(q) ||
        (l.dealerCode || '').toLowerCase().includes(q) ||
        (l.notes || '').toLowerCase().includes(q)
      );
    });
  }, [mergedLeads, leadStatusFilter, leadSearch]);

  const handleUpdateLead = async (
    lead: CustomerLead & { _sources: { fsId?: string; srvId?: string } },
    patch: Partial<Pick<CustomerLead, 'status' | 'notes'>>
  ) => {
    setBusyLeadId(lead.id);
    try {
      await Promise.allSettled([
        lead._sources.fsId ? updateCustomerLeadAdmin(lead._sources.fsId, patch) : Promise.resolve(),
        lead._sources.srvId
          ? apiRequest(`/api/admin/leads/${encodeURIComponent(lead._sources.srvId)}`, token, {
              method: 'PATCH',
              body: JSON.stringify(patch),
            })
          : Promise.resolve(),
      ]);
      setFirestoreLeads((prev) =>
        prev.map((l) =>
          l.id === lead._sources.fsId ? { ...l, ...patch, updatedAt: new Date().toISOString() } : l
        )
      );
      setServerLeads((prev) =>
        prev.map((l) =>
          l.id === lead._sources.srvId ? { ...l, ...patch, updatedAt: new Date().toISOString() } : l
        )
      );
    } finally {
      setBusyLeadId('');
    }
  };

  const handleDeleteLead = async (
    lead: CustomerLead & { _sources: { fsId?: string; srvId?: string } }
  ) => {
    setBusyLeadId(lead.id);
    try {
      await Promise.allSettled([
        lead._sources.fsId ? deleteCustomerLeadAdmin(lead._sources.fsId) : Promise.resolve(),
        lead._sources.srvId
          ? apiRequest(`/api/admin/leads/${encodeURIComponent(lead._sources.srvId)}`, token, {
              method: 'DELETE',
            })
          : Promise.resolve(),
      ]);
      setFirestoreLeads((prev) => prev.filter((l) => l.id !== lead._sources.fsId));
      setServerLeads((prev) => prev.filter((l) => l.id !== lead._sources.srvId));
    } finally {
      setBusyLeadId('');
    }
  };

  const handleExportLeadsCsv = () => {
    const headers = ['Date', 'Status', 'Source', 'Name', 'Mobile', 'Email', 'Firm', 'Code', 'Notes'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [headers.map(esc).join(',')];
    for (const l of filteredLeads) {
      rows.push(
        [
          formatTimestamp(l.updatedAt || l.createdAt),
          l.status,
          l.source,
          l.contactName || '',
          l.phone ? `+91 ${l.phone}` : '',
          l.email || '',
          l.companyName || '',
          l.dealerCode || '',
          l.notes || '',
        ]
          .map(esc)
          .join(',')
      );
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ssg-sales-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    void refreshAdminData();
  }, [refreshAdminData]);

  const closeOrderInspector = useCallback(() => {
    setPrintBlockedNotice(false);
    setSelectedOrder(null);
    setBuyerDraft(null);
    setOrderAttachment(null);
    setQuoteSentFlash(false);
  }, []);

  useEffect(() => {
    if (!selectedOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeOrderInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder, closeOrderInspector]);

  const openOrderInspector = useCallback(
    async (order: OrderRecord) => {
      setPrintBlockedNotice(false);
      const matchedDealer = dealers.find((d) => d.uid === order.dealerId) || null;
      setBuyerDraft(getInitialBuyerDetails(order, matchedDealer));
      setSelectedOrder(order);
      setNextStatus(order.status);
      setDispatchCarrier(order.dispatchCarrier || '');
      setTrackingNumber(order.trackingNumber || '');
      setEstimatedDispatchDate(order.estimatedDispatchDate || '');
      setCrateCount(order.crateCount || 0);
      setOrderCourierChargeInput(
        typeof order.manualCourierCharge === 'number' && Number.isFinite(order.manualCourierCharge)
          ? String(order.manualCourierCharge)
          : ''
      );
      setOrderNotes(order.notes || '');
      setNotifyClient(true);
      setNotificationMessage(t.admStatusNotifyTemplates[order.status]);
      setOrderSavedFlash(false);
      setQuoteDiscountPercent(
        order.quoteAdditionalDiscountPercent ??
          order.additionalDiscountPercent ??
          order.requestedAdditionalDiscountPercent ??
          0
      );
      setQuoteMessage(order.quoteMessage || order.requestedAdditionalDiscountNote || '');
      setQuoteSentFlash(false);
      setDiscountApplyStatus('idle');
      setDiscountApplyError('');
      setOrderAttachment(null);
      setAttachmentNote(order.attachmentAdminNote || '');
      setDispatchPhoto(null);
      setDispatchPhotoNote('');
      setDispatchPhotoError('');
      setDispatchPhotoFlash(false);
      setCopiedArtworkKey(null);
      setShareFeedback('');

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
            token
          ).catch(() => null);
          if (res?.items) items = res.items;
        }
        setOrderItems(items || []);

        await Promise.all([
          order.hasAttachmentPhoto
            ? fetchOrderAttachment(order.id, token)
                .then((att) => setOrderAttachment(att))
                .catch(() => null)
            : Promise.resolve(),
          fetchOrderArtworkFiles(order.id, token)
            .then((list) => setArtworkFiles(list))
            .catch(() => setArtworkFiles([])),
          order.hasDispatchPhoto
            ? fetchDispatchPhoto(order.id, token)
                .then((dp) => {
                  setDispatchPhoto(dp);
                  if (dp?.note) setDispatchPhotoNote(dp.note);
                })
                .catch(() => null)
            : Promise.resolve(),
        ]);
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 401)) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load order items.');
        }
      } finally {
        setLoadingItems(false);
        setLoadingAttachment(false);
        setLoadingDispatchPhoto(false);
      }
    },
    [dealers, t, token]
  );

  useEffect(() => {
    if (!externalOrderToOpen) return;
    void openOrderInspector(externalOrderToOpen);
    onExternalOrderOpened?.();
  }, [externalOrderToOpen, openOrderInspector, onExternalOrderOpened]);

  function handleNextStatusSelect(status: OrderStatus) {
    setNextStatus(status);
    setNotificationMessage(t.admStatusNotifyTemplates[status]);
  }

  async function handleSendOrderQuote() {
    if (!selectedOrder) return;
    setSendingQuote(true);
    setLoadError('');
    try {
      const updated = await adminSendOrderQuote({
        order: selectedOrder,
        additionalDiscountPercent: Math.max(0, Math.min(90, Number(quoteDiscountPercent) || 0)),
        quoteMessage: quoteMessage.trim(),
        items: orderItems,
        token,
      });
      setSelectedOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setQuoteSentFlash(true);
      showSsgToast({ message: `Quotation offer sent (${updated.orderNumber})`, tone: 'success' });
      setTimeout(() => setQuoteSentFlash(false), 3200);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to send quotation offer.');
    } finally {
      setSendingQuote(false);
    }
  }

  async function handleApplyDiscountToPi(overridePct?: number) {
    if (!selectedOrder) return;
    const previousOrder = selectedOrder;
    setSendingQuote(true);
    setDiscountApplyStatus('applying');
    setDiscountApplyError('');
    setLoadError('');
    const discPct = Number(
      Math.max(
        0,
        Math.min(90, Number(overridePct !== undefined ? overridePct : quoteDiscountPercent) || 0)
      ).toFixed(2)
    );
    setQuoteDiscountPercent(discPct);

    // Compute exact discounted financials immediately so the PI updates right away
    const wholesale = previousOrder.wholesaleTotal || 0;
    const discAmt = Number(((wholesale * discPct) / 100).toFixed(2));
    const orderDealer = dealers.find((d) => d.uid === previousOrder.dealerId);
    const localSummary =
      orderItems.length > 0
        ? aggregateOrderGst(
            orderItems.map((i) => ({
              shadeType: i.shadeType,
              controlSide: i.controlSide as 'Left' | 'Right' | 'Motorized',
              unitWholesalePrice: i.unitWholesalePrice,
              quantity: i.quantity,
              lineTotal: i.lineTotal,
              blindGstRate: i.blindGstRate,
              motorUnitPrice: i.motorUnitPrice,
            })),
            {
              gstSlab: previousOrder.gstSlab ?? orderDealer?.gstSlab,
              additionalDiscountPercent: discPct,
              additionalDiscountAmount: discAmt,
            }
          )
        : null;

    let optimisticOrder: OrderRecord;
    if (localSummary) {
      optimisticOrder = {
        ...previousOrder,
        additionalDiscountPercent: discPct,
        additionalDiscountAmount: localSummary.additionalDiscountAmount,
        quoteAdditionalDiscountPercent: discPct,
        gst5Taxable: localSummary.gst5Taxable,
        gst5Amount: localSummary.gst5Amount,
        gst9Taxable: localSummary.gst9Taxable,
        gst9Amount: localSummary.gst9Amount,
        gst18Taxable: localSummary.gst18Taxable,
        gst18Amount: localSummary.gst18Amount,
        gstTotal: localSummary.gstTotal,
        grandTotal: localSummary.grandTotal,
      };
    } else {
      const prevAmt = previousOrder.additionalDiscountAmount || 0;
      const prevSumTaxable =
        (previousOrder.gst5Taxable || 0) +
        (previousOrder.gst9Taxable || 0) +
        (previousOrder.gst18Taxable || 0);
      const alreadyDiscounted =
        prevAmt > 0 && wholesale > 0 && Math.abs(prevSumTaxable - (wholesale - prevAmt)) <= 2;
      const prevScale =
        alreadyDiscounted && wholesale > 0
          ? Math.max(0.001, (wholesale - prevAmt) / wholesale)
          : 1;
      const nextScale =
        wholesale > 0 ? Math.max(0, wholesale - discAmt) / wholesale : 1;
      const ratio = nextScale / prevScale;
      const gst5Taxable = Number(((previousOrder.gst5Taxable || 0) * ratio).toFixed(2));
      const gst5Amount = Number(((gst5Taxable * 5) / 100).toFixed(2));
      const gst9Taxable = Number(((previousOrder.gst9Taxable || 0) * ratio).toFixed(2));
      const gst9Amount = Number(((gst9Taxable * 9) / 100).toFixed(2));
      const gst18Taxable = Number(((previousOrder.gst18Taxable || 0) * ratio).toFixed(2));
      const gst18Amount = Number(((gst18Taxable * 18) / 100).toFixed(2));
      const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
      const grandTotal = Math.round(
        Number((Math.max(0, wholesale - discAmt) + gstTotal).toFixed(2))
      );
      optimisticOrder = {
        ...previousOrder,
        additionalDiscountPercent: discPct,
        additionalDiscountAmount: discAmt,
        quoteAdditionalDiscountPercent: discPct,
        gst5Taxable,
        gst5Amount,
        gst9Taxable,
        gst9Amount,
        gst18Taxable,
        gst18Amount,
        gstTotal,
        grandTotal,
      };
    }

    // Apply immediately in UI so totals, GST, and discount update instantaneously
    setSelectedOrder(optimisticOrder);
    setOrders((prev) => prev.map((o) => (o.id === optimisticOrder.id ? optimisticOrder : o)));

    try {
      let updated: OrderRecord | null = null;
      let fsErrorMsg = '';
      if (auth.currentUser) {
        try {
          updated = await adminApplyOrderDiscount({
            order: previousOrder,
            additionalDiscountPercent: discPct,
            dealerGstSlab: orderDealer?.gstSlab,
            items: orderItems,
            token,
          });
        } catch (fsErr) {
          console.error('Firestore apply discount error:', fsErr);
          fsErrorMsg = fsErr instanceof Error ? fsErr.message : String(fsErr);
        }
      }
      if (!updated) {
        try {
          const res = await apiRequest<{ order: OrderRecord }>(
            `/api/admin/orders/${encodeURIComponent(previousOrder.id)}`,
            token,
            {
              method: 'PATCH',
              body: JSON.stringify({
                status: previousOrder.status,
                additionalDiscountPercent: discPct,
                quoteAdditionalDiscountPercent: discPct,
                orderSnapshot: previousOrder,
              }),
            }
          );
          updated = res.order;
        } catch (srvErr) {
          console.error('Express apply discount error:', srvErr);
          if (fsErrorMsg) {
            throw new Error(fsErrorMsg);
          }
          throw srvErr;
        }
      }
      const merged: OrderRecord = {
        ...updated,
        ...optimisticOrder,
        updatedAt: updated.updatedAt || new Date().toISOString(),
      };
      setSelectedOrder(merged);
      setOrders((prev) => prev.map((o) => (o.id === merged.id ? merged : o)));
      setDiscountApplyStatus('applied');
      setQuoteSentFlash(true);
      showSsgToast({ message: `Applied +${discPct}% discount to PI`, tone: 'success' });
      setTimeout(() => {
        setQuoteSentFlash(false);
        setDiscountApplyStatus((cur) => (cur === 'applied' ? 'idle' : cur));
      }, 3500);
    } catch (err) {
      // Revert optimistic update if saving failed so displayed PI always matches saved data
      setSelectedOrder(previousOrder);
      setOrders((prev) => prev.map((o) => (o.id === previousOrder.id ? previousOrder : o)));
      const msg = err instanceof Error ? err.message : 'Unable to save discount to PI.';
      setDiscountApplyStatus('error');
      setDiscountApplyError(msg);
      setLoadError(`Discount save failed: ${msg}`);
    } finally {
      setSendingQuote(false);
    }
  }

  async function handleReviewOrderAttachment(status: 'confirmed' | 'unclear') {
    if (!selectedOrder) return;
    setReviewingAttachment(true);
    setLoadError('');
    const noteToUse =
      attachmentNote.trim() ||
      (status === 'unclear'
        ? 'Photo clear nahi hai — kripya Excel template me sizes dalein ya saaf photo dobara bhejein.'
        : 'Handwritten sizes verified.');
    try {
      const updated = await adminReviewOrderAttachment({
        order: selectedOrder,
        status,
        adminNote: noteToUse,
        token,
      });
      setSelectedOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setAttachmentNote(noteToUse);
      setOrderAttachment((prev) => (prev ? { ...prev, status, adminNote: noteToUse } : prev));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to review handwritten photo.');
    } finally {
      setReviewingAttachment(false);
    }
  }

  async function handleCopyArtworkText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedArtworkKey(key);
      setTimeout(() => setCopiedArtworkKey((curr) => (curr === key ? null : curr)), 2200);
    } catch {
      setShareFeedback('Could not copy automatically — please copy the link manually.');
    }
  }

  async function handleSendOnWhatsApp(whatsAppHref: string) {
    if (!selectedOrder || !orderAttachment?.imageDataUrl) {
      openExternalLinkSafe(whatsAppHref);
      return;
    }
    setShareFeedback('');
    const shareText = buildDesignDeptShareText(selectedOrder, orderItems);
    const file = dataUrlToFile(orderAttachment.imageDataUrl, orderAttachment.fileName || 'custom-artwork.jpg');

    // On mobile/supported browsers, native share sends BOTH photo + caption directly to WhatsApp
    if (
      file &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: `PI ${selectedOrder.orderNumber}`,
          text: shareText,
        });
        setShareFeedback('Photo + details shared!');
        setTimeout(() => setShareFeedback(''), 3000);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }

    // On desktop browsers (WhatsApp wa.me links cannot attach files directly):
    // Copy images to clipboard; for PDF/CDR/AI/EPS/SVG/ZIP files, download the file cleanly so Admin can attach it.
    const attMeta = getAttachmentFileMeta(orderAttachment.imageDataUrl, orderAttachment.fileName);
    const copiedImage = attMeta.isImage
      ? await copyImageDataUrlToClipboard(orderAttachment.imageDataUrl)
      : false;
    if (!copiedImage) {
      downloadDataUrlFile(
        orderAttachment.imageDataUrl,
        orderAttachment.fileName || `${selectedOrder.orderNumber}-artwork.${attMeta.ext}`
      );
    }
    const waTarget = parseDesignDeptWhatsAppTarget(designDeptWaRaw);
    openExternalLinkSafe(whatsAppHref);
    if (waTarget?.kind === 'group') {
      setShareFeedback(
        copiedImage
          ? 'Design Group khul raha hai — photo copied hai! Group me Ctrl+V se photo paste karein, phir "Copy Text" dabake details paste karein.'
          : `Design Group khul raha hai — ${attMeta.badgeLabel} file download ho gayi hai! Group me file attach karein aur "Copy Text" paste karein.`
      );
    } else if (waTarget?.kind === 'phone') {
      setShareFeedback(
        copiedImage
          ? `${waTarget.label} chat khul rahi hai — bas Ctrl+V press karein, photo + details saath me send ho jayengi.`
          : `${waTarget.label} chat khul rahi hai — ${attMeta.badgeLabel} file download ho gayi hai, attach karke send karein.`
      );
    } else {
      setShareFeedback(
        copiedImage
          ? 'Photo copied! WhatsApp khul raha hai — bas Ctrl+V press karein, photo + details saath me send ho jayengi.'
          : 'Photo download ho gaya hai! WhatsApp me photo attach karke details ke saath send karein.'
      );
    }
  }

  function handleSaveDesignDeptWa() {
    const trimmed = designDeptWaDraft.trim();
    if (trimmed && !parseDesignDeptWhatsAppTarget(trimmed)) {
      setDesignDeptConfigError(
        'Valid WhatsApp group link (https://chat.whatsapp.com/...) ya 10-digit mobile number dalein.'
      );
      return;
    }
    setDesignDeptConfigError('');
    saveDesignDeptWhatsApp(trimmed);
    setDesignDeptWaRaw(trimmed);
    setDesignDeptSavedFlash(true);
    setShowDesignDeptConfig(false);
    setTimeout(() => setDesignDeptSavedFlash(false), 2500);
  }

  async function handleAcceptOrderIntoProduction() {
    if (!selectedOrder) return;
    setSavingOrder(true);
    try {
      const payload = {
        status: 'in_production' as OrderStatus,
        notifyClient: true,
        notificationTitle: `Order ${selectedOrder.orderNumber} accepted into production`,
        notificationMessage: `Your order ${selectedOrder.orderNumber} has been taken into production. Customer cancellation is now locked.`,
      };
      let updated: OrderRecord | null = null;
      if (auth.currentUser) {
        updated = await adminUpdateOrder({ order: selectedOrder, ...payload, token }).catch(() => null);
      }
      if (!updated) {
        const res = await apiRequest<{ order: OrderRecord }>(
          `/api/admin/orders/${encodeURIComponent(selectedOrder.id)}`,
          token,
          { method: 'PATCH', body: JSON.stringify(payload) }
        );
        updated = res.order;
      }
      setSelectedOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated!.id ? updated! : o)));
      setNextStatus('in_production');
      setOrderSavedFlash(true);
      showSsgToast({
        message: `${updated.orderNumber} accepted into production`,
        tone: 'success',
      });
      setTimeout(() => setOrderSavedFlash(false), 2600);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to accept order.');
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleSaveOrderUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingOrder(true);
    try {
      const statusMeta = ORDER_STATUS_META[nextStatus];
      const statusLabel = lang === 'gu' ? statusMeta.labelGu : statusMeta.label;
      const trackingSuffix =
        trackingNumber.trim() && nextStatus === 'dispatched'
          ? ` LR: ${dispatchCarrier.trim() || t.ordFreightFallback} #${trackingNumber.trim()}.`
          : '';

      const trimmedCourier = orderCourierChargeInput.trim();
      let manualCourierCharge: number | null | undefined = undefined;
      if (trimmedCourier === '') {
        manualCourierCharge =
          typeof selectedOrder.manualCourierCharge === 'number' ? null : undefined;
      } else {
        const parsedCourier = Number(trimmedCourier);
        if (Number.isFinite(parsedCourier) && parsedCourier >= 0) {
          manualCourierCharge = Math.min(100000, Number(parsedCourier.toFixed(2)));
        }
      }

      const parsedQuotePct = Math.max(0, Math.min(90, Number(quoteDiscountPercent) || 0));
      const existingDiscPct = selectedOrder.additionalDiscountPercent ?? 0;
      const shouldUpdateDiscount = Math.abs(parsedQuotePct - existingDiscPct) > 0.001;

      const payload = {
        status: nextStatus,
        dispatchCarrier: dispatchCarrier.trim(),
        trackingNumber: trackingNumber.trim(),
        estimatedDispatchDate: estimatedDispatchDate.trim(),
        crateCount: Math.max(0, Math.min(1000, Number(crateCount) || 0)),
        ...(manualCourierCharge !== undefined ? { manualCourierCharge } : {}),
        ...(shouldUpdateDiscount ? { additionalDiscountPercent: parsedQuotePct } : {}),
        notes: orderNotes.trim(),
        notifyClient,
        notificationTitle:
          lang === 'gu'
            ? `ઓર્ડર ${selectedOrder.orderNumber} નું સ્ટેટસ: ${statusLabel}`
            : `Order ${selectedOrder.orderNumber} updated to ${statusLabel}`,
        notificationMessage: `${
          notificationMessage.trim() || t.admStatusNotifyTemplates[nextStatus]
        }${trackingSuffix}`,
      };

      let updated: OrderRecord | null = null;
      if (auth.currentUser) {
        updated = await adminUpdateOrder({
          order: selectedOrder,
          ...payload,
          ...(shouldUpdateDiscount ? { items: orderItems } : {}),
          token,
        }).catch(() => null);
      }
      if (!updated) {
        const res = await apiRequest<{ order: OrderRecord }>(
          `/api/admin/orders/${encodeURIComponent(selectedOrder.id)}`,
          token,
          { method: 'PATCH', body: JSON.stringify({ ...payload, orderSnapshot: selectedOrder }) }
        );
        updated = res.order;
      }

      setSelectedOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated!.id ? updated! : o)));
      setOrderSavedFlash(true);
      showSsgToast({
        message: `${updated.orderNumber} updated (${statusLabel})`,
        tone: 'success',
      });
      setTimeout(() => setOrderSavedFlash(false), 2600);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setLoadError(err instanceof Error ? err.message : 'Unable to save order update.');
      }
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleUploadDispatchPhoto(files: FileList | null) {
    if (!selectedOrder || !files || files.length === 0) return;
    setDispatchPhotoError('');
    setDispatchPhotoFlash(false);
    setUploadingDispatchPhoto(true);
    try {
      const file = files[0];
      // Ultra-compact WebP (~35–55 KB max) so storage stays minimal while proof photo stays clear
      const imageDataUrl = await compressImageFileToDataUrl(file, 720, 0.62, 58000);
      const saved = await saveDispatchPhoto({
        order: selectedOrder,
        imageDataUrl,
        fileName: file.name,
        note: dispatchPhotoNote.trim(),
        notifyCustomer: true,
        token,
      });
      setDispatchPhoto(saved);
      const updatedOrder: OrderRecord = { ...selectedOrder, hasDispatchPhoto: true };
      setSelectedOrder(updatedOrder);
      setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
      setDispatchPhotoFlash(true);
      window.setTimeout(() => setDispatchPhotoFlash(false), 3500);
    } catch (err) {
      setDispatchPhotoError(
        err instanceof Error ? err.message : 'Unable to upload dispatch photo.'
      );
    } finally {
      setUploadingDispatchPhoto(false);
    }
  }

  async function handleRemoveDispatchPhoto() {
    if (!selectedOrder) return;
    setDispatchPhotoError('');
    setUploadingDispatchPhoto(true);
    try {
      await deleteDispatchPhoto(selectedOrder.id, token);
      setDispatchPhoto(null);
      setDispatchPhotoNote('');
      const updatedOrder: OrderRecord = { ...selectedOrder, hasDispatchPhoto: false };
      setSelectedOrder(updatedOrder);
      setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    } catch (err) {
      setDispatchPhotoError(
        err instanceof Error ? err.message : 'Unable to remove dispatch photo.'
      );
    } finally {
      setUploadingDispatchPhoto(false);
    }
  }

  async function handleQuickDispatchAdvance(order: OrderRecord, targetStatus: OrderStatus) {
    try {
      const statusMeta = ORDER_STATUS_META[targetStatus];
      const statusLabel = lang === 'gu' ? statusMeta.labelGu : statusMeta.label;
      const payload = {
        status: targetStatus,
        notifyClient: true,
        notificationTitle:
          lang === 'gu'
            ? `ડિસ્પેચ અપડેટ: ${order.orderNumber} — ${statusLabel}`
            : `Dispatch update: ${order.orderNumber} is ${statusLabel}`,
        notificationMessage: `${t.admStatusNotifyTemplates[targetStatus]}${
          order.trackingNumber
            ? ` LR: ${order.dispatchCarrier || t.ordFreightFallback} #${order.trackingNumber}.`
            : ''
        }`,
      };
      let updated: OrderRecord | null = null;
      if (auth.currentUser) {
        updated = await adminUpdateOrder({ order, ...payload }).catch(() => null);
      }
      if (!updated) {
        const res = await apiRequest<{ order: OrderRecord }>(
          `/api/admin/orders/${encodeURIComponent(order.id)}`,
          token,
          { method: 'PATCH', body: JSON.stringify({ ...payload, orderSnapshot: order }) }
        );
        updated = res.order;
      }
      setOrders((prev) => prev.map((o) => (o.id === updated!.id ? updated! : o)));
      showSsgToast({
        message: `${updated.orderNumber} marked ${statusLabel}`,
        tone: 'success',
      });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setLoadError(err instanceof Error ? err.message : 'Unable to update dispatch status.');
      }
    }
  }

  function openDealerEditor(d: DealerAccount) {
    setEditingDealer(d);
    setDealerStatus(d.accountStatus);
    setDealerTier(d.tier);
    setDealerDiscountPercent(
      typeof d.discountPercent === 'number'
        ? d.discountPercent
        : getDefaultDiscountForDealerCode(d.dealerCode)
    );
    setDealerGstSlab(d.gstSlab || 'auto');
    setDealerCourierChargeInput(
      typeof d.defaultCourierCharge === 'number' && Number.isFinite(d.defaultCourierCharge)
        ? String(d.defaultCourierCharge)
        : ''
    );
    setDealerGstNo(d.tradeLicenseId || '');
    setDealerAddress(d.shippingAddress || '');
    const restrictedList = sanitizeAllowedCatalogs(d.allowedCatalogs);
    setDealerUseAllCatalogs(restrictedList === undefined);
    setDealerAllowedCatalogs(restrictedList || []);
    setDealerFormError('');
  }

  async function handleQuickReviewDealer(d: DealerAccount, nextAccountStatus: 'approved' | 'suspended') {
    const mode = pendingCatalogModes[d.uid] || (Array.isArray(d.allowedCatalogs) ? 'selected' : 'all');
    const draftCatalogs = sanitizeAllowedCatalogs(
      pendingAllowedCatalogsMap[d.uid] ?? d.allowedCatalogs ?? []
    ) || [];
    if (nextAccountStatus === 'approved' && mode === 'selected' && draftCatalogs.length === 0) {
      setLoadError(`Please select at least 1 catalog for ${d.companyName} or switch to All Catalogs.`);
      return;
    }

    setReviewingDealerId(d.uid);
    setLoadError('');
    const chosenDiscount =
      pendingDiscounts[d.uid] ??
      (typeof d.discountPercent === 'number'
        ? d.discountPercent
        : getDefaultDiscountForDealerCode(d.dealerCode));
    const finalDiscount =
      nextAccountStatus === 'approved'
        ? Math.max(0, Math.min(90, Number(chosenDiscount) || 0))
        : d.discountPercent ?? 0;
    const finalGstSlab: GstSlab = pendingGstSlabs[d.uid] ?? d.gstSlab ?? 'auto';
    const nextAllowedCatalogs: string[] | null = mode === 'all' ? null : draftCatalogs;
    try {
      const updated = await adminUpdateDealer(
        d.uid,
        {
          accountStatus: nextAccountStatus,
          ...(nextAccountStatus === 'approved'
            ? {
                discountPercent: finalDiscount,
                gstSlab: finalGstSlab,
                allowedCatalogs: nextAllowedCatalogs,
              }
            : {}),
        },
        token,
        d
      );
      if (auth.currentUser && nextAccountStatus === 'approved' && updated.email) {
        await adminCreateDealerInvite({
          dealerCode: updated.dealerCode,
          companyName: updated.companyName,
          contactName: updated.contactName,
          email: updated.email,
          initialPhone: updated.phone,
          tradeLicenseId: updated.tradeLicenseId,
          shippingAddress: updated.shippingAddress,
          discountPercent: finalDiscount,
          gstSlab: finalGstSlab,
          allowedCatalogs: nextAllowedCatalogs,
        }).catch(() => null);
      }
      setDealers((prev) => prev.map((row) => (row.uid === updated.uid || row.dealerCode === updated.dealerCode ? updated : row)));
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setLoadError(err instanceof Error ? err.message : 'Unable to update approval status.');
      }
    } finally {
      setReviewingDealerId(null);
    }
  }

  async function handleSaveDealerTerms(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDealer) return;
    setDealerFormError('');
    const cleanedCatalogs = sanitizeAllowedCatalogs(dealerAllowedCatalogs) || [];
    if (!dealerUseAllCatalogs && cleanedCatalogs.length === 0) {
      setDealerFormError('Select at least 1 catalog or switch Catalog Access to All Catalogs.');
      return;
    }

    setSavingDealer(true);
    const finalDiscount = Math.max(0, Math.min(90, Number(dealerDiscountPercent) || 0));
    const trimmedDefaultCourier = dealerCourierChargeInput.trim();
    const parsedDefaultCourier =
      trimmedDefaultCourier === ''
        ? null
        : Number.isFinite(Number(trimmedDefaultCourier)) && Number(trimmedDefaultCourier) >= 0
          ? Math.min(100000, Number(Number(trimmedDefaultCourier).toFixed(2)))
          : null;
    const nextAllowedCatalogs: string[] | null = dealerUseAllCatalogs ? null : cleanedCatalogs;
    try {
      const updated = await adminUpdateDealer(
        editingDealer.uid,
        {
          accountStatus: dealerStatus,
          tier: dealerTier,
          discountPercent: finalDiscount,
          gstSlab: dealerGstSlab,
          defaultCourierCharge: parsedDefaultCourier,
          allowedCatalogs: nextAllowedCatalogs,
          ...(dealerGstNo.trim().length >= 3 ? { tradeLicenseId: dealerGstNo.trim().toUpperCase() } : {}),
          ...(dealerAddress.trim().length >= 4 ? { shippingAddress: dealerAddress.trim() } : {}),
        },
        token,
        editingDealer
      );
      if (auth.currentUser && dealerStatus === 'approved' && updated.email) {
        await adminCreateDealerInvite({
          dealerCode: updated.dealerCode,
          companyName: updated.companyName,
          contactName: updated.contactName,
          email: updated.email,
          initialPhone: updated.phone,
          tradeLicenseId: updated.tradeLicenseId,
          shippingAddress: updated.shippingAddress,
          discountPercent: finalDiscount,
          gstSlab: dealerGstSlab,
          defaultCourierCharge: parsedDefaultCourier,
          allowedCatalogs: nextAllowedCatalogs,
        }).catch(() => null);
      }
      setDealers((prev) => prev.map((d) => (d.uid === updated.uid || d.dealerCode === updated.dealerCode ? updated : d)));
      setEditingDealer(null);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setDealerFormError(err instanceof Error ? err.message : 'Unable to update dealer account.');
      }
    } finally {
      setSavingDealer(false);
    }
  }

  async function handleCreateDealerAccount(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    const cleanedNewCatalogs = sanitizeAllowedCatalogs(newAllowedCatalogs) || [];
    if (!newUseAllCatalogs && cleanedNewCatalogs.length === 0) {
      setCreateError('Please select at least 1 catalog or switch to All Catalogs.');
      return;
    }

    setCreatingDealer(true);
    const trimmedNewCourier = newCourierChargeInput.trim();
    const parsedNewCourier =
      trimmedNewCourier !== '' &&
      Number.isFinite(Number(trimmedNewCourier)) &&
      Number(trimmedNewCourier) >= 0
        ? Math.min(100000, Number(Number(trimmedNewCourier).toFixed(2)))
        : null;
    const payload = {
      dealerCode: newCode.trim().toUpperCase(),
      companyName: newCompany.trim(),
      contactName: newContact.trim(),
      email: newEmail.trim(),
      initialPhone: newPhone.trim(),
      tradeLicenseId: newGstNo.trim().toUpperCase(),
      shippingAddress: newAddress.trim(),
      discountPercent: Math.max(0, Math.min(90, Number(newDiscountPercent) || 0)),
      gstSlab: newGstSlab,
      ...(parsedNewCourier !== null ? { defaultCourierCharge: parsedNewCourier } : {}),
      ...(!newUseAllCatalogs ? { allowedCatalogs: cleanedNewCatalogs } : {}),
    };
    try {
      let createdDealer: DealerAccount | null = null;
      const srv = await apiRequest<{ dealer: DealerAccount }>('/api/admin/dealers', token, {
        method: 'POST',
        body: JSON.stringify(payload),
      }).catch((err) => {
        if (!auth.currentUser) throw err;
        return null;
      });
      if (srv?.dealer) {
        createdDealer = srv.dealer;
      }

      if (auth.currentUser) {
        const invite = await adminCreateDealerInvite(payload);
        if (!createdDealer) {
          createdDealer = {
            uid: `invite-${invite.email}`,
            dealerCode: invite.dealerCode,
            companyName: invite.companyName,
            contactName: invite.contactName,
            email: invite.email,
            phone: invite.phone,
            authorizedPhones: [],
            authorizedEmails: [],
            tradeLicenseId: invite.tradeLicenseId,
            shippingAddress: invite.shippingAddress,
            accountStatus: invite.accountStatus,
            paymentTerms: invite.paymentTerms,
            creditLimit: 0,
            committedBalance: 0,
            tier: invite.tier,
            discountPercent: invite.discountPercent,
            gstSlab: invite.gstSlab,
            defaultCourierCharge: invite.defaultCourierCharge,
            ...(invite.allowedCatalogs !== undefined ? { allowedCatalogs: invite.allowedCatalogs } : {}),
            createdAt: invite.createdAt,
            updatedAt: invite.updatedAt,
          };
        }
      }

      if (createdDealer) {
        setDealers((prev) => [createdDealer!, ...prev]);
      }
      setCreateOpen(false);
      setNewCode('');
      setNewCompany('');
      setNewContact('');
      setNewPhone('');
      setNewEmail('');
      setNewGstNo('');
      setNewAddress('');
      setNewDiscountPercent(0);
      setNewGstSlab('auto');
      setNewCourierChargeInput('');
      setNewUseAllCatalogs(true);
      setNewAllowedCatalogs([]);
      setDiscountManuallyEdited(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create customer account.');
    } finally {
      setCreatingDealer(false);
    }
  }

  async function handleAddAllowedAdminEmail(e: React.FormEvent) {
    e.preventDefault();
    setAdminEmailError('');
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    const cleanLabel = newAdminEmailLabel.trim();
    if (adminEmails.some((eObj) => eObj.email.toLowerCase() === cleanEmail)) {
      setAdminEmailError('This email is already in the allowed admin list.');
      return;
    }
    setAddingAdminEmail(true);
    try {
      let nextEmails: AdminEmailEntry[] = [];
      if (auth.currentUser) {
        nextEmails = await addAllowedAdminEmail(cleanEmail, cleanLabel);
      }
      const srv = await apiRequest<{ emails: AdminEmailEntry[] }>('/api/admin/allowed-emails', token, {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail, label: cleanLabel }),
      }).catch(() => null);
      if (srv?.emails && nextEmails.length === 0) {
        nextEmails = srv.emails;
      }
      if (nextEmails.length > 0) {
        setAdminEmails(nextEmails);
      }
      setNewAdminEmail('');
      setNewAdminEmailLabel('');
    } catch (err) {
      setAdminEmailError(err instanceof Error ? err.message : 'Unable to add Admin email address.');
    } finally {
      setAddingAdminEmail(false);
    }
  }

  async function handleRemoveAllowedAdminEmail(email: string) {
    setAdminEmailError('');
    try {
      let nextEmails: AdminEmailEntry[] = [];
      if (auth.currentUser) {
        nextEmails = await removeAllowedAdminEmail(email);
      }
      const srv = await apiRequest<{ emails: AdminEmailEntry[] }>(
        `/api/admin/allowed-emails/${encodeURIComponent(email)}`,
        token,
        { method: 'DELETE' }
      ).catch(() => null);
      if (srv?.emails && nextEmails.length === 0) {
        nextEmails = srv.emails;
      }
      setAdminEmails(nextEmails);
    } catch (err) {
      setAdminEmailError(err instanceof Error ? err.message : 'Unable to remove Admin email address.');
    }
  }

  async function handleSaveFreightRules(e: React.FormEvent) {
    e.preventDefault();
    setSavingFreight(true);
    try {
      let updated: TransportSettings | null = null;
      if (auth.currentUser) {
        updated = await saveTransportSettings(freightDraft);
      }
      const srv = await apiRequest<{ transportSettings: TransportSettings }>(
        '/api/admin/transport-settings',
        token,
        { method: 'PATCH', body: JSON.stringify(freightDraft) }
      ).catch((err) => {
        if (!updated) throw err;
        return null;
      });
      const finalCfg = updated || srv?.transportSettings || freightDraft;
      setFreightDraft(finalCfg);
      onTransportSettingsChange?.(finalCfg);
      setFreightSavedFlash(true);
      showSsgToast({ message: 'Freight & weight rules saved', tone: 'success' });
      setTimeout(() => setFreightSavedFlash(false), 2600);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setLoadError(err instanceof Error ? err.message : 'Unable to save freight rules.');
      }
    } finally {
      setSavingFreight(false);
    }
  }

  async function handleStageBulkShadeFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setCatalogueError('');
    setCatalogueNotice('');
    setPdfProgressText('');
    setPreparingUploads(true);
    try {
      const items: QueuedShadeUpload[] = [];
      const extractedPages: ExtractedPdfPage[] = [];
      let autoMatchedFromPdf = 0;

      for (const file of Array.from(files).slice(0, 80)) {
        const isPdf =
          file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (isPdf) {
          setPdfProgressText(`Reading ${file.name}…`);
          const { pages, totalPdfPages } = await extractPdfCataloguePages(file, (done, total) => {
            setPdfProgressText(`Extracting PDF page ${done} of ${total} (${file.name})…`);
          });
          extractedPages.push(...pages);

          for (const p of pages) {
            if (p.detectedShades.length === 1) {
              const matched = p.detectedShades[0];
              items.push({
                id: `${p.id}-auto`,
                fileName: `${file.name} · Page ${p.pageNumber}`,
                code: matched.code,
                matchLabel: `${matched.label} (PDF p.${p.pageNumber})`,
                isCatalogMatch: matched.isCatalogMatch,
                dataUrl: p.dataUrl,
              });
              autoMatchedFromPdf += 1;
            }
          }

          if (totalPdfPages > pages.length) {
            setCatalogueNotice(
              `Processed first ${pages.length} of ${totalPdfPages} PDF pages.`
            );
          }
          continue;
        }

        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await compressImageFileToDataUrl(file);
        const match = matchFilenameToShadeCode(file.name);
        items.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          code: match.matchedCode,
          matchLabel: match.label,
          isCatalogMatch: match.isCatalogMatch,
          dataUrl,
        });
      }

      if (extractedPages.length > 0) {
        setPdfPages((prev) => [...prev, ...extractedPages]);
        setPdfPageCodeDrafts((prev) => {
          const next = { ...prev };
          for (const p of extractedPages) {
            if (!next[p.id] && p.detectedShades.length > 0) {
              next[p.id] = p.detectedShades[0].code;
            }
          }
          return next;
        });
        setCatalogueNotice(
          autoMatchedFromPdf > 0
            ? `Extracted ${extractedPages.length} PDF page${extractedPages.length === 1 ? '' : 's'} — ${autoMatchedFromPdf} auto-matched & queued! For multi-shade pages, click "Crop Swatch" below.`
            : `Extracted ${extractedPages.length} PDF page${extractedPages.length === 1 ? '' : 's'}. Click "Crop Swatch" or assign a shade code below to add photos.`
        );
      }

      if (items.length === 0 && extractedPages.length === 0) {
        setCatalogueError('Please select JPG, PNG, WebP images or a PDF catalogue file.');
        return;
      }
      if (items.length > 0) {
        setQueuedUploads((prev) => [...prev, ...items]);
      }
    } catch (err) {
      setCatalogueError(err instanceof Error ? err.message : 'Could not process selected files.');
    } finally {
      setPreparingUploads(false);
      setPdfProgressText('');
    }
  }

  function handleQueuePdfPageFull(page: ExtractedPdfPage) {
    const rawCode = (pdfPageCodeDrafts[page.id] || page.detectedShades[0]?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!rawCode) {
      setCatalogueError(`Enter a shade code for PDF Page ${page.pageNumber} before queueing.`);
      return;
    }
    setCatalogueError('');
    const matchedMeta = page.detectedShades.find((s) => s.code === rawCode);
    const filenameMatch = matchFilenameToShadeCode(rawCode);
    setQueuedUploads((prev) => [
      ...prev,
      {
        id: `${page.id}-full-${Date.now()}`,
        fileName: `PDF Page ${page.pageNumber}`,
        code: rawCode,
        matchLabel: matchedMeta?.label || filenameMatch.label,
        isCatalogMatch: matchedMeta?.isCatalogMatch ?? filenameMatch.isCatalogMatch,
        dataUrl: page.dataUrl,
      },
    ]);
    setCatalogueNotice(`Added PDF Page ${page.pageNumber} as shade ${rawCode} to upload queue.`);
  }

  function openPdfPageCropper(page: ExtractedPdfPage) {
    setCroppingPage(page);
    setCropRect(null);
    setCropAddedCount(0);
    setCropShadeCode(pdfPageCodeDrafts[page.id] || page.detectedShades[0]?.code || '');
  }

  function getRelativeCropCoords(clientX: number, clientY: number): { x: number; y: number } | null {
    const el = cropContainerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  }

  async function handleConfirmCropToQueue() {
    if (!croppingPage) return;
    const rawCode = cropShadeCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!rawCode) {
      setCatalogueError('Enter or tap a shade code before adding the swatch.');
      return;
    }
    const activeRect =
      cropRect && cropRect.w >= 0.02 && cropRect.h >= 0.02
        ? cropRect
        : { x: 0, y: 0, w: 1, h: 1 };
    try {
      const croppedUrl = await cropDataUrlToJpeg(croppingPage.dataUrl, activeRect);
      const match = matchFilenameToShadeCode(rawCode);
      setQueuedUploads((prev) => [
        ...prev,
        {
          id: `${croppingPage.id}-crop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: `PDF p.${croppingPage.pageNumber} crop`,
          code: rawCode,
          matchLabel: match.label,
          isCatalogMatch: match.isCatalogMatch,
          dataUrl: croppedUrl,
        },
      ]);
      setCropAddedCount((c) => c + 1);
      setCropRect(null);
      const currentIdx = croppingPage.detectedShades.findIndex((s) => s.code === rawCode);
      if (currentIdx >= 0 && currentIdx + 1 < croppingPage.detectedShades.length) {
        setCropShadeCode(croppingPage.detectedShades[currentIdx + 1].code);
      } else {
        setCropShadeCode('');
      }
      setCatalogueError('');
    } catch (err) {
      setCatalogueError(err instanceof Error ? err.message : 'Unable to crop swatch.');
    }
  }

  async function handleUploadQueuedPhotos() {
    if (queuedUploads.length === 0) return;
    setUploadingQueue(true);
    setCatalogueError('');
    setCatalogueNotice('');
    try {
      let latestImages = { ...shadeImages };
      let totalSaved = 0;
      for (let i = 0; i < queuedUploads.length; i += 20) {
        const chunk = queuedUploads.slice(i, i + 20);
        const res = await apiRequest<{ savedCount: number; images: Record<string, string> }>(
          '/api/admin/shade-images',
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              items: chunk.map((q) => ({
                code: q.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                dataUrl: q.dataUrl,
              })),
            }),
          }
        );
        latestImages = res.images;
        totalSaved += res.savedCount;
      }
      onShadeImagesChange?.(latestImages);
      setQueuedUploads([]);
      setCatalogueNotice(`${totalSaved} shade catalogue photo${totalSaved === 1 ? '' : 's'} uploaded & live for customers.`);
    } catch (err) {
      setCatalogueError(err instanceof Error ? err.message : 'Failed to upload shade photos.');
    } finally {
      setUploadingQueue(false);
    }
  }

  async function handleUploadSingleShadePhoto(code: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0];
    setCatalogueError('');
    setCatalogueNotice('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      const res = await apiRequest<{ savedCount: number; images: Record<string, string> }>(
        '/api/admin/shade-images',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            items: [{ code, dataUrl }],
          }),
        }
      );
      onShadeImagesChange?.(res.images);
      setCatalogueNotice(`Photo uploaded for ${code}.`);
    } catch (err) {
      setCatalogueError(err instanceof Error ? err.message : `Failed to upload photo for ${code}.`);
    }
  }

  async function handleDeleteShadePhoto(code: string) {
    setCatalogueError('');
    setCatalogueNotice('');
    try {
      const res = await apiRequest<{ images: Record<string, string> }>(
        `/api/admin/shade-images/${encodeURIComponent(code)}`,
        token,
        { method: 'DELETE' }
      );
      onShadeImagesChange?.(res.images);
      setCatalogueNotice(`Removed photo for ${code}.`);
    } catch (err) {
      setCatalogueError(err instanceof Error ? err.message : `Failed to remove photo for ${code}.`);
    }
  }

  const pendingDealers = useMemo(
    () => dealers.filter((d) => d.accountStatus === 'review'),
    [dealers]
  );

  const kpis = useMemo(() => {
    const submitted = orders.filter((o) => o.status === 'submitted').length;
    const inProd = orders.filter((o) => o.status === 'in_production' || o.status === 'quality_check').length;
    const dispatched = orders.filter((o) => o.status === 'dispatched').length;
    const pipeline = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((acc, o) => acc + (o.grandTotal ?? o.wholesaleTotal ?? 0), 0);
    return { submitted, inProd, dispatched, pipeline };
  }, [orders]);

  const debouncedOrderSearch = useDebouncedValue(orderSearch, 300);
  const debouncedCatPhotoSearch = useDebouncedValue(catPhotoSearch, 300);

  useEffect(() => {
    setVisibleOrdersCount(25);
  }, [debouncedOrderSearch, statusFilter]);

  const filteredOrders = useMemo(() => {
    const q = debouncedOrderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
      if (!q) return matchesStatus;
      return (
        matchesStatus &&
        (o.orderNumber.toLowerCase().includes(q) ||
          o.poNumber.toLowerCase().includes(q) ||
          o.dealerCompany.toLowerCase().includes(q) ||
          (o.dealerCode || '').toLowerCase().includes(q) ||
          o.projectRef.toLowerCase().includes(q))
      );
    });
  }, [orders, debouncedOrderSearch, statusFilter]);

  const visibleFilteredOrders = useMemo(
    () => filteredOrders.slice(0, visibleOrdersCount),
    [filteredOrders, visibleOrdersCount]
  );

  const dispatchOrders = useMemo(
    () => orders.filter((o) => ['quality_check', 'dispatched', 'delivered'].includes(o.status)),
    [orders]
  );

  const filteredCatalogueShades = useMemo(() => {
    const q = debouncedCatPhotoSearch.trim().toLowerCase();
    return ALL_SHADE_INDEX.filter((item) => {
      if (catFamilyFilter !== 'ALL' && item.blindFamily !== catFamilyFilter) return false;
      const imgUrl = resolveShadeImageUrl(shadeImages, item.shadeCode, item.material.code);
      if (catPhotoStatusFilter === 'uploaded' && !imgUrl) return false;
      if (catPhotoStatusFilter === 'missing' && imgUrl) return false;
      if (!q) return true;
      return (
        item.shadeCode.toLowerCase().includes(q) ||
        matchesShadeAliasSearch(item.shadeCode, q) ||
        item.material.name.toLowerCase().includes(q) ||
        item.material.collection.toLowerCase().includes(q) ||
        item.material.code.toLowerCase().includes(q)
      );
    });
  }, [catFamilyFilter, debouncedCatPhotoSearch, catPhotoStatusFilter, shadeImages]);

  const uploadedPhotoCount = Object.keys(shadeImages).length;

  return (
    <div className="space-y-3.5 sm:space-y-4">
      <div className={selectedOrder ? 'space-y-3.5 sm:space-y-4 no-print' : 'space-y-3.5 sm:space-y-4'}>
      {loadError && (
        <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-between gap-3 text-xs font-medium text-[#B91C1C]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={refreshAdminData}
            className="px-2.5 py-1 bg-white border border-[#FCA5A5] rounded hover:bg-[#FEE2E2] cursor-pointer shrink-0"
          >
            {t.ordRefresh}
          </button>
        </div>
      )}
      {/* Compact Operations Header */}
      <div className="relative rounded-xl overflow-hidden border border-white/50 shadow-md bg-[#0F172A]">
        <img
          src="/src/assets/images/portal_hero_livingroom_1797917725023.jpg"
          alt="SSG Window Blinds Plant Operations"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/95 via-[#0F172A]/84 to-[#0F172A]/55"
        />
        <div className="relative z-10 px-3.5 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold text-white tracking-tight truncate">
              SSG Operations Console
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-300 tabular-nums mt-0.5">
              {orders.length} Orders · {dealers.length} Dealers
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isAppEnvironment && (
              <button
                type="button"
                onClick={() =>
                  setPreference(
                    preference === 'auto'
                      ? resolvedTheme === 'dark'
                        ? 'light'
                        : 'dark'
                      : preference === 'dark'
                        ? 'light'
                        : 'auto'
                  )
                }
                aria-label="Toggle app theme"
                title={
                  preference === 'auto'
                    ? 'App Theme: Auto (Day/Night)'
                    : preference === 'dark'
                      ? 'App Theme: Dark'
                      : 'App Theme: Light'
                }
                className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white cursor-pointer active:scale-95 transition-all"
              >
                {resolvedTheme === 'dark' ? (
                  <Moon className="w-4 h-4 text-blue-300" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-300" />
                )}
              </button>
            )}
            <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            {[
              { label: 'Roller', src: '/src/assets/images/shade_roller_solar_1796669424852.jpg' },
              { label: 'Zebra', src: '/src/assets/images/shade_zebra_dual_1796669424548.jpg' },
              { label: 'Custom', src: '/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg' },
            ].map((thumb) => (
              <div
                key={thumb.label}
                className="relative w-16 h-10 rounded-md overflow-hidden border border-white/25 bg-slate-900"
              >
                <img
                  src={thumb.src}
                  alt={`${thumb.label} Blind`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 px-1 py-0.5 bg-gradient-to-t from-black/85 to-transparent text-[8px] font-semibold text-white">
                  {thumb.label}
                </span>
              </div>
            ))}
            </div>
          </div>
        </div>
      </div>

      {/* Compact 4-up KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-sm flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium text-[#475569] dark:text-slate-400 block truncate">
              {t.admKpiSubmitted}
            </span>
            <span className="text-lg sm:text-2xl font-mono font-bold text-[#0F172A] dark:text-white tabular-nums block leading-tight mt-0.5">
              {kpis.submitted}
            </span>
          </div>
          <span className="p-1.5 sm:p-2 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 shrink-0">
            <BellRing className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </span>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-sm flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium text-[#475569] dark:text-slate-400 block truncate">
              {t.admKpiManufacturing}
            </span>
            <span className="text-lg sm:text-2xl font-mono font-bold text-[#0F172A] dark:text-white tabular-nums block leading-tight mt-0.5">
              {kpis.inProd}
            </span>
          </div>
          <span className="p-1.5 sm:p-2 rounded-lg bg-[#FFFBEB] dark:bg-amber-950/50 text-[#D97706] dark:text-amber-400 shrink-0">
            <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </span>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-sm flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium text-[#475569] dark:text-slate-400 block truncate">
              {t.admKpiDispatches}
            </span>
            <span className="text-lg sm:text-2xl font-mono font-bold text-[#0F172A] dark:text-white tabular-nums block leading-tight mt-0.5">
              {kpis.dispatched}
            </span>
          </div>
          <span className="p-1.5 sm:p-2 rounded-lg bg-[#ECFDF5] dark:bg-emerald-950/50 text-[#15803D] dark:text-emerald-400 shrink-0">
            <PackageCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </span>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-sm flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-medium text-[#475569] dark:text-slate-400 block truncate">
              {t.admKpiPipeline}
            </span>
            <span
              className={`${
                formatCurrency(kpis.pipeline).length > 10
                  ? 'text-[13px] sm:text-lg lg:text-xl'
                  : 'text-[15px] sm:text-xl'
              } font-mono font-bold text-[#0F172A] dark:text-white tabular-nums block leading-tight mt-0.5 truncate`}
            >
              {formatCurrency(kpis.pipeline)}
            </span>
          </div>
          <span className="p-1.5 sm:p-2 rounded-lg bg-[#F1F5F9] dark:bg-slate-800 text-[#0F172A] dark:text-slate-200 shrink-0">
            <IndianRupee className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </span>
        </div>
      </div>

      {activeSection === 'orders' && (
        <AdminAnalyticsStrip
          orders={orders}
          activeStatusFilter={statusFilter}
          onSelectStatusFilter={(st) => setStatusFilter(st)}
        />
      )}

      {newLeadsCount > 0 && activeSection !== 'mobiles' && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
            <Phone className="w-3.5 h-3.5 shrink-0 text-[#2563EB]" />
            <span>
              <strong className="font-bold">{newLeadsCount}</strong> new login lead{newLeadsCount === 1 ? '' : 's'} waiting for follow-up.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAdminAccessTab('leads');
              onSectionChange('mobiles');
            }}
            className="px-3 py-1 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full cursor-pointer whitespace-nowrap"
          >
            View Leads ({newLeadsCount})
          </button>
        </div>
      )}

      {pendingDealers.length > 0 && activeSection !== 'accounts' && activeSection !== 'mobiles' && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-[#92400E]">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>
              <strong className="font-bold">{pendingDealers.length}</strong> dealer signup request{pendingDealers.length === 1 ? '' : 's'} awaiting approval.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAdminAccessTab('requests');
              onSectionChange('mobiles');
            }}
            className="px-3 py-1 text-xs font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-full cursor-pointer whitespace-nowrap"
          >
            Review ({pendingDealers.length})
          </button>
        </div>
      )}

      {/* SECTION 1: INCOMING ORDERS */}
      {activeSection === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-[#0F172A] dark:text-white tracking-tight">
                {t.admOrdersTitle}
              </h1>
              <p className="text-xs text-[#475569] dark:text-slate-400 mt-0.5">
                {t.admOrdersDesc}
                <span
                  title={
                    lastSyncedAt
                      ? `Last server sync: ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}`
                      : 'Auto-sync active'
                  }
                >
                  {' '}· Live <LiveClock className="font-mono tabular-nums" />
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative w-full lg:w-72">
                <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder={t.admOrdersSearchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <button
                type="button"
                onClick={refreshAdminData}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.ordRefresh}</span>
              </button>
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setBackupMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 rounded-lg cursor-pointer whitespace-nowrap active:scale-[0.98]"
                  title={lang === 'gu' ? 'ડેટા બેકઅપ ડાઉનલોડ કરો' : 'Download data backup'}
                >
                  <Download className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-blue-400" />
                  <span>{lang === 'gu' ? 'બેકઅપ' : 'Backup'}</span>
                </button>
                {backupMenuOpen && (
                  <div
                    className="absolute right-0 mt-1.5 w-48 bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-xl shadow-lg py-1.5 z-30"
                    onMouseLeave={() => setBackupMenuOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        exportAdminBackupJson({
                          orders,
                          dealers,
                          customProducts,
                          transportSettings,
                        });
                        setBackupMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-semibold text-[#0F172A] dark:text-slate-100 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {lang === 'gu' ? 'ફુલ બેકઅપ (JSON)' : 'Full Backup (JSON)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportOrdersCsv(orders);
                        setBackupMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#334155] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {lang === 'gu' ? 'ઓર્ડર્સ (CSV)' : 'Orders Sheet (CSV)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportDealersCsv(dealers);
                        setBackupMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#334155] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {lang === 'gu' ? 'કસ્ટમર્સ (CSV)' : 'Customers Sheet (CSV)'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#E2E8F0]/70 dark:bg-slate-900/90 dark:border dark:border-slate-800 rounded-xl overflow-x-auto max-w-full scrollbar-none">
            {(['all', 'submitted', 'in_production', 'quality_check', 'dispatched', 'delivered', 'cancelled'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white shadow-sm font-semibold'
                      : 'text-[#475569] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-200'
                  }`}
                >
                  {st === 'all'
                    ? t.admAllOrders
                    : lang === 'gu'
                      ? ORDER_STATUS_META[st].labelGu
                      : ORDER_STATUS_META[st].label}
                </button>
              )
            )}
          </div>

          {loadingOrders ? (
            <SkeletonSweepRows variant="orders" rows={4} />
          ) : filteredOrders.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-[#E2E6ED] dark:border-slate-800 rounded-xl p-10 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <p className="text-sm font-semibold text-[#0F172A] dark:text-white mb-1">{t.admNoOrdersMatch}</p>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                {t.admNoOrdersDesc}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Order Cards */}
              <div className="md:hidden space-y-3">
                {visibleFilteredOrders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white dark:bg-slate-900 border border-[#E2E6ED] dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                          {order.orderNumber}
                        </div>
                        <div className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">
                          PO: {order.poNumber}
                        </div>
                      </div>
                      <OrderStatusText status={order.status} />
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                          {order.dealerCompany}
                        </span>
                        <span className="font-mono font-semibold text-[#1D4ED8] dark:text-blue-400 shrink-0">
                          {order.dealerCode || '—'}
                        </span>
                      </div>
                      <div className="text-[#475569] dark:text-slate-400 line-clamp-2">
                        {order.shadeSummary || order.summaryPreview}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#E2E6ED] dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <div className="font-mono tabular-nums">
                        <span className="font-semibold text-[#0F172A] dark:text-white">
                          {formatWholeCurrency(order.grandTotal ?? order.wholesaleTotal)}
                        </span>
                        <span className="text-[#64748B] dark:text-slate-400 ml-2">
                          {order.totalUnits} pcs
                          {typeof order.totalSqFt === 'number' && order.totalSqFt > 0
                            ? ` · ${order.totalSqFt.toFixed(2)} sq ft`
                            : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openOrderInspector(order)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t.admUpdateBtn}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop High-Density Orders Table */}
              <div className="hidden md:block bg-white dark:bg-slate-900 border border-[#E2E6ED] dark:border-slate-800 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E6ED] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/70 text-xs font-semibold text-[#475569] dark:text-slate-300">
                        <th className="py-3 px-4">{t.ordColOrderPo}</th>
                        <th className="py-3 px-4">{t.admColDealerAccount}</th>
                        <th className="py-3 px-4">{t.admColSpecSummary}</th>
                        <th className="py-3 px-4">{t.ordColStatus}</th>
                        <th className="py-3 px-4 text-right">{t.ordColUnits} / Sq.Ft</th>
                        <th className="py-3 px-4 text-right">{t.ordColTotal}</th>
                        <th className="py-3 px-4 text-right">{t.admColDate}</th>
                        <th className="py-3 px-4 text-right">{t.admColManage}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E6ED] dark:divide-slate-800 text-sm">
                      {visibleFilteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                              {order.orderNumber}
                            </div>
                            <div className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">
                              PO: {order.poNumber}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                              {order.dealerCompany}
                            </div>
                            <div className="text-xs font-mono font-medium text-[#1D4ED8] dark:text-blue-400">
                              {order.dealerCode || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <div
                              className="text-xs font-medium text-[#0F172A] dark:text-slate-100 truncate"
                              title={order.shadeSummary || order.summaryPreview}
                            >
                              {order.shadeSummary || order.summaryPreview}
                            </div>
                            <div className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                              {order.summaryPreview}
                              {order.projectRef ? ` · ${order.projectRef}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <OrderStatusText status={order.status} />
                            {typeof order.revisionNumber === 'number' && order.revisionNumber > 0 && (
                              <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#F5F3FF] text-[#6D28D9] border border-[#C4B5FD]">
                                Revised #{order.revisionNumber}
                              </div>
                            )}
                            {typeof order.requestedAdditionalDiscountPercent === 'number' &&
                              order.requestedAdditionalDiscountPercent > 0 &&
                              order.quoteStatus !== 'accepted' && (
                                <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]">
                                  <span>Req +{order.requestedAdditionalDiscountPercent}% Disc</span>
                                </div>
                              )}
                            {order.quoteStatus === 'pending_customer' && (
                              <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                                Quote Pending Customer
                              </div>
                            )}
                            {order.quoteStatus === 'accepted' && (
                              <div className="mt-1 inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                                Quote Accepted ({order.quoteAdditionalDiscountPercent ?? order.additionalDiscountPercent ?? 0}% Extra)
                              </div>
                            )}
                            {order.hasAttachmentPhoto && (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                                <Camera className="w-3 h-3" />
                                <span>
                                  {order.attachmentStatus === 'confirmed'
                                    ? 'Photo OK'
                                    : order.attachmentStatus === 'unclear'
                                      ? 'Photo Unclear'
                                      : 'Artwork / Photo'}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                            <div className="font-semibold text-[#0F172A] dark:text-slate-100">{order.totalUnits} pcs</div>
                            {typeof order.totalSqFt === 'number' && order.totalSqFt > 0 && (
                              <div className="text-[11px] text-[#475569] dark:text-slate-400">
                                {order.totalSqFt.toFixed(2)} sq ft
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-xs text-[#0F172A] dark:text-white">
                            <div>{formatWholeCurrency(order.grandTotal ?? order.wholesaleTotal)}</div>
                            {order.gstTotal && order.gstTotal > 0 ? (
                              <div className="text-[10px] font-normal text-[#64748B] dark:text-slate-400">
                                +{formatCurrency(order.gstTotal)} {t.gstTaxLabel}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                            {formatTimestamp(order.createdAt, lang)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openOrderInspector(order)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap active:scale-[0.98]"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t.admUpdateBtn}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {filteredOrders.length > visibleOrdersCount && (
                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setVisibleOrdersCount((prev) => prev + 25)}
                    className="px-4 py-2 text-xs font-semibold text-[#1D4ED8] bg-white hover:bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg cursor-pointer shadow-2xs"
                  >
                    {lang === 'gu'
                      ? `વધુ બતાવો (${filteredOrders.length - visibleOrdersCount} બાકી)`
                      : `Show 25 More (${filteredOrders.length - visibleOrdersCount} remaining)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SECTION 2: CUSTOMER ACCOUNTS & PENDING APPROVALS */}
      {activeSection === 'accounts' && (
        <div className="space-y-6">
          {pendingDealers.length > 0 && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#B45309]" />
                  <h2 className="text-sm font-semibold text-[#92400E]">
                    Pending Customer Signup Approvals ({pendingDealers.length})
                  </h2>
                </div>
                <span className="text-[11px] text-[#B45309]">
                  Customer cannot log in until approved here or via ssgblindkraft@gmail.com email link
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingDealers.map((d) => {
                  const busy = reviewingDealerId === d.uid;
                  const draftDiscount =
                    pendingDiscounts[d.uid] ??
                    (typeof d.discountPercent === 'number'
                      ? d.discountPercent
                      : getDefaultDiscountForDealerCode(d.dealerCode));
                  return (
                    <div
                      key={d.uid}
                      className="bg-white border border-[#FDE68A] rounded-lg p-4 space-y-2.5 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-bold text-[#1D4ED8]">
                            {d.dealerCode}
                          </span>
                          <h3 className="text-sm font-semibold text-[#11161D]">
                            {d.companyName}
                          </h3>
                        </div>
                        <span className="px-2 py-0.5 text-[11px] font-medium bg-[#FEF3C7] text-[#92400E] rounded">
                          Pending Review
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#525C68]">
                        <div>
                          Email: <strong className="text-[#11161D]">{d.email || '—'}</strong>
                        </div>
                        <div>
                          Mobile:{' '}
                          <strong className="font-mono text-[#11161D]">
                            {d.phone ? `+91 ${d.phone}` : '—'}
                          </strong>
                        </div>
                        <div className="sm:col-span-2">
                          GST Details:{' '}
                          <strong className="font-mono text-[#11161D]">
                            {d.tradeLicenseId || '—'}
                          </strong>
                        </div>
                        <div className="sm:col-span-2">
                          Address: <span className="text-[#11161D]">{d.shippingAddress || '—'}</span>
                        </div>
                      </div>

                      {(d.phone || d.email) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {d.phone && (
                            <a
                              href={`tel:+91${d.phone.replace(/\D/g, '').slice(-10)}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Call</span>
                            </a>
                          )}
                          {d.phone && (
                            <a
                              href={`https://api.whatsapp.com/send?phone=91${d.phone.replace(/\D/g, '').slice(-10)}&text=${encodeURIComponent(
                                `Hello ${d.contactName || d.companyName}, thank you for registering with SSG Window Blinds. How can we assist you with wholesale rates & account activation?`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-md"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {d.email && (
                            <a
                              href={`mailto:${d.email}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-md"
                            >
                              <Mail className="w-3 h-3" />
                              <span>Email</span>
                            </a>
                          )}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#E2E5E9] flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[#11161D]">
                          Discount % (off RRP)
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[50, 45, 40, 0].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                setPendingDiscounts((prev) => ({ ...prev, [d.uid]: pct }))
                              }
                              className={`px-2 py-0.5 text-[11px] font-mono rounded border cursor-pointer ${
                                draftDiscount === pct
                                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                  : 'bg-[#F6F7F8] text-[#11161D] border-[#D4D8DF]'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                          <input
                            type="number"
                            min={0}
                            max={90}
                            step={0.5}
                            value={draftDiscount}
                            onChange={(e) =>
                              setPendingDiscounts((prev) => ({
                                ...prev,
                                [d.uid]: Math.max(0, Math.min(90, parseFloat(e.target.value) || 0)),
                              }))
                            }
                            className="w-16 px-2 py-1 text-xs font-mono font-bold text-right bg-white border border-[#D4D8DF] rounded"
                          />
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#E2E5E9] flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[#11161D]">
                          GST Slab (Billing Mode)
                        </label>
                        <select
                          value={pendingGstSlabs[d.uid] ?? d.gstSlab ?? 'auto'}
                          onChange={(e) =>
                            setPendingGstSlabs((prev) => ({
                              ...prev,
                              [d.uid]: e.target.value as GstSlab,
                            }))
                          }
                          className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4D8DF] rounded"
                        >
                          <option value="9">9% Cash Billing</option>
                          <option value="18">18% GST Billing</option>
                          <option value="auto">Auto GST (5% / 18%)</option>
                          <option value="5">5% Fixed GST</option>
                        </select>
                      </div>

                      <CatalogAccessSelector
                        compact
                        useAllCatalogs={(pendingCatalogModes[d.uid] || (Array.isArray(d.allowedCatalogs) ? 'selected' : 'all')) === 'all'}
                        selectedIds={pendingAllowedCatalogsMap[d.uid] ?? d.allowedCatalogs ?? []}
                        customProducts={customProducts}
                        onChangeMode={(useAll) =>
                          setPendingCatalogModes((prev) => ({
                            ...prev,
                            [d.uid]: useAll ? 'all' : 'selected',
                          }))
                        }
                        onChangeSelectedIds={(nextIds) =>
                          setPendingAllowedCatalogsMap((prev) => ({
                            ...prev,
                            [d.uid]: nextIds,
                          }))
                        }
                      />

                      <div className="pt-2 border-t border-[#E2E5E9] flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickReviewDealer(d, 'suspended')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#B91C1C] bg-white hover:bg-[#FEF2F2] border border-[#FECACA] disabled:opacity-50 rounded-md cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Decline</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickReviewDealer(d, 'approved')}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-md cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{busy ? 'Approving...' : 'Approve & Notify Customer'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold text-[#11161D] dark:text-white">
                {t.admAccountsTitle}
              </h1>
              <p className="text-xs text-[#525C68] dark:text-slate-400">
                {t.admAccountsDesc}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer whitespace-nowrap active:scale-[0.98]"
            >
              <Plus className="w-4 h-4" />
              <span>{t.admCreateCustomerCode}</span>
            </button>
          </div>

          {loadingDealers ? (
            <SkeletonSweepRows variant="table" rows={5} />
          ) : dealers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-10 text-center">
              <Users className="w-7 h-7 text-[#94A3B8] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#11161D] dark:text-white">{t.admNoDealers}</p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E5E9] dark:border-slate-800 bg-[#F6F7F8] dark:bg-slate-800/70 text-xs font-medium text-[#525C68] dark:text-slate-300">
                      <th className="py-3 px-4">{t.admColUniqueCode}</th>
                      <th className="py-3 px-4">{t.admColCompanyContact}</th>
                      <th className="py-3 px-4">GST &amp; Address</th>
                      <th className="py-3 px-4">{t.admColAccountStatus}</th>
                      <th className="py-3 px-4">{t.admTradeTier}</th>
                      <th className="py-3 px-4 text-right">{t.admColDiscount}</th>
                      <th className="py-3 px-4 text-right">{t.admColActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5E9] dark:divide-slate-800 text-sm">
                    {dealers.map((d) => {
                      const activeDiscount =
                        typeof d.discountPercent === 'number'
                          ? d.discountPercent
                          : getDefaultDiscountForDealerCode(d.dealerCode);
                      return (
                        <tr key={d.uid} className="hover:bg-[#F9FAFB] dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
                            {d.dealerCode}
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-xs font-semibold text-[#11161D] dark:text-white">{d.companyName}</div>
                            <div className="text-xs text-[#525C68] dark:text-slate-400">
                              {d.contactName} ·{' '}
                              {(d.authorizedPhones || []).length > 0
                                ? `+91 ${d.authorizedPhones[0].phone}${
                                    d.authorizedPhones.length > 1
                                      ? ` (+${d.authorizedPhones.length - 1})`
                                      : ''
                                  }`
                                : d.phone || d.email || 'Unclaimed'}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-[220px]">
                            <div className="font-mono text-[11px] font-semibold text-[#11161D] dark:text-slate-200">
                              {d.tradeLicenseId || '—'}
                            </div>
                            <div className="text-[11px] text-[#525C68] dark:text-slate-400 truncate" title={d.shippingAddress}>
                              {d.shippingAddress || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <AccountStatusText status={d.accountStatus} />
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span className="text-[#11161D] dark:text-slate-200 font-medium">{d.tier}</span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#15803D] dark:text-emerald-400 tabular-nums">
                            <div>{activeDiscount}% off RRP</div>
                            <div className="text-[10px] font-sans font-semibold text-[#475569] dark:text-slate-400">
                              {getGstSlabLabel(d.gstSlab)}
                            </div>
                            {typeof d.defaultCourierCharge === 'number' && (
                              <div className="text-[10px] font-sans font-semibold text-[#1D4ED8] dark:text-blue-400">
                                Courier: {d.defaultCourierCharge > 0 ? formatCurrency(d.defaultCourierCharge) : 'Free'}
                              </div>
                            )}
                            <div
                              className={`text-[10px] font-sans font-semibold ${
                                Array.isArray(d.allowedCatalogs) ? 'text-[#B45309] dark:text-amber-400' : 'text-[#64748B] dark:text-slate-400'
                              }`}
                            >
                              {formatAllowedCatalogsSummary(d.allowedCatalogs, customProducts)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openDealerEditor(d)}
                              className="px-3 py-1.5 text-xs font-medium text-[#11161D] dark:text-slate-100 bg-[#F6F7F8] dark:bg-slate-800 hover:bg-[#ECEEF1] dark:hover:bg-slate-700 border border-[#E2E5E9] dark:border-slate-700 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              {t.admManageTermsPwd}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: ACTIVE DISPATCHES */}
      {activeSection === 'dispatches' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold text-[#11161D] dark:text-white">
              {t.admDispatchesTitle}
            </h1>
            <p className="text-xs text-[#525C68] dark:text-slate-400">
              {t.admDispatchesDesc}
            </p>
          </div>

          {/* Blind Weight & Transport Charge Rules Card */}
          <form
            onSubmit={handleSaveFreightRules}
            className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Scale className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400" />
                  <h2 className="text-base font-semibold text-[#11161D] dark:text-white">
                    {t.admFreightRulesTitle}
                  </h2>
                </div>
                <p className="text-xs text-[#525C68] dark:text-slate-400">{t.admFreightRulesDesc}</p>
              </div>
              {freightSavedFlash && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <Check className="w-4 h-4" />
                  {t.admFreightSavedFlash}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  {t.admWtWoodenLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={freightDraft.woodenGramsPerSqFt}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      woodenGramsPerSqFt: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  {t.admWtRomanLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={freightDraft.romanGramsPerSqFt}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      romanGramsPerSqFt: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  {t.admWtRollerLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={freightDraft.rollerGramsPerSqFt}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      rollerGramsPerSqFt: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  {t.admWtZebraLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={freightDraft.zebraGramsPerSqFt}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      zebraGramsPerSqFt: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  All Gujarat Rate (₹/kg)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={0.5}
                  value={freightDraft.ratePerKg}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      ratePerKg: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  Out of Gujarat (₹/kg)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={0.5}
                  value={freightDraft.outOfGujaratRatePerKg ?? 65}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      outOfGujaratRatePerKg: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  {t.admTransportMinChargeLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step={50}
                  value={freightDraft.minimumCharge}
                  onChange={(e) =>
                    setFreightDraft((p) => ({
                      ...p,
                      minimumCharge: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#E2E5E9] dark:border-slate-800">
              <button
                type="submit"
                disabled={savingFreight}
                className="px-4 py-2 text-xs font-medium text-white bg-[#11161D] dark:bg-blue-600 hover:bg-[#1E2631] dark:hover:bg-blue-500 rounded-lg cursor-pointer active:scale-[0.98]"
              >
                {savingFreight ? t.admSaving : t.admSaveFreightRulesBtn}
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-semibold text-[#11161D] dark:text-white">{t.admGstRulesTitle}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs text-[#525C68] dark:text-slate-400">
              <div className="px-3 py-2 bg-[#F6F7F8] dark:bg-slate-800 border border-[#E2E5E9] dark:border-slate-700 rounded-lg font-medium text-[#11161D] dark:text-slate-200">
                {t.admGstRuleWooden}
              </div>
              <div className="px-3 py-2 bg-[#F6F7F8] dark:bg-slate-800 border border-[#E2E5E9] dark:border-slate-700 rounded-lg font-medium text-[#11161D] dark:text-slate-200">
                {t.admGstRuleStandard}
              </div>
              <div className="px-3 py-2 bg-[#F6F7F8] dark:bg-slate-800 border border-[#E2E5E9] dark:border-slate-700 rounded-lg font-medium text-[#11161D] dark:text-slate-200">
                {t.admGstRuleMotor}
              </div>
            </div>
          </div>

          {dispatchOrders.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-10 text-center">
              <Truck className="w-7 h-7 text-[#94A3B8] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#11161D] dark:text-white mb-1">{t.admNoDispatchesTitle}</p>
              <p className="text-xs text-[#525C68] dark:text-slate-400">
                {t.admNoDispatchesDesc}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {dispatchOrders.map((order) => (
                <div
                  key={order.id}
                  className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono text-xs font-semibold text-[#11161D] dark:text-white">
                        {order.orderNumber} · PO {order.poNumber}
                      </span>
                      <div className="flex items-center gap-2">
                        {order.hasDispatchPhoto && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
                            <Camera className="w-3 h-3" />
                            Photo
                          </span>
                        )}
                        <OrderStatusText status={order.status} />
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-[#11161D] dark:text-slate-100 mb-1">
                      {order.dealerCompany} ({order.dealerCode})
                    </h3>
                    <p className="text-xs text-[#525C68] dark:text-slate-400 mb-3">{order.shippingAddress}</p>

                    <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#E2E5E9] dark:border-slate-800 text-xs">
                      <div>
                        <span className="text-[#525C68] dark:text-slate-400 block">{t.admCarrier}</span>
                        <span className="font-medium text-[#11161D] dark:text-slate-200">
                          {order.dispatchCarrier || t.admUnassigned}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#525C68] dark:text-slate-400 block">{t.admTrackingNo}</span>
                        <span className="font-mono text-[#11161D] dark:text-slate-200">
                          {order.trackingNumber || t.admPending}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#525C68] dark:text-slate-400 block">{t.admCratesUnits}</span>
                        <span className="font-mono tabular-nums text-[#11161D] dark:text-slate-200">
                          {order.crateCount || 0} / {order.totalUnits}
                          {order.totalWeightKg && order.totalWeightKg > 0
                            ? ` · ${order.totalWeightKg.toFixed(2)} ${t.wtUnitKg} (${t.wtBilledKgShort(
                                order.chargeableWeightKg ||
                                  Math.ceil(Number(order.totalWeightKg.toFixed(3)))
                              )})`
                            : ''}
                          {isAhmedabadAddress(order.shippingAddress)
                            ? ' · Porter (At Actual)'
                            : order.transportCharge && order.transportCharge > 0
                              ? ` · ${formatCurrency(order.transportCharge > 1000 ? 300 : order.transportCharge)}`
                              : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#E2E5E9] dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openOrderInspector(order)}
                      className="px-3 py-1.5 text-xs font-medium text-[#11161D] dark:text-slate-100 bg-[#F6F7F8] dark:bg-slate-800 hover:bg-[#ECEEF1] dark:hover:bg-slate-700 border border-[#E2E5E9] dark:border-slate-700 rounded-md cursor-pointer"
                    >
                      {t.admEditTracking}
                    </button>

                    <div className="flex items-center gap-2">
                      {order.status === 'quality_check' && (
                        <button
                          type="button"
                          onClick={() => handleQuickDispatchAdvance(order, 'dispatched')}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                        >
                          {t.admMarkDispatched}
                        </button>
                      )}
                      {order.status === 'dispatched' && (
                        <button
                          type="button"
                          onClick={() => handleQuickDispatchAdvance(order, 'delivered')}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer"
                        >
                          {t.admMarkDelivered}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: ADMIN ACCESS & LIVE CUSTOMER SIGNUP REQUESTS */}
      {activeSection === 'mobiles' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-[#11161D] dark:text-white">
                Admin Access &amp; Customer Requests
              </h1>
              <p className="text-xs text-[#525C68] dark:text-slate-400 mt-0.5">
                All new customer signup requests appear live here for every Admin to authorize, alongside Admin login permissions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono font-semibold text-[#15803D] dark:text-emerald-300 bg-[#F0FDF4] dark:bg-emerald-950/50 border border-[#BBF7D0] dark:border-emerald-800 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse" />
                <span>Live Sync (&lt;0.5s)</span>
              </span>
              <button
                type="button"
                onClick={refreshAdminData}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#11161D] dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-[#F6F7F8] dark:hover:bg-slate-700 border border-[#E2E5E9] dark:border-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.ordRefresh}</span>
              </button>
            </div>
          </div>

          {/* Sub-navigation: Sales Leads vs Requests vs Authorized Admins */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E5E9] dark:border-slate-800 pb-3">
            <button
              type="button"
              onClick={() => setAdminAccessTab('leads')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                adminAccessTab === 'leads'
                  ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-200 border-[#CBD5E1] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Sales Leads</span>
              <span
                className={`px-1.5 py-0.5 text-[11px] font-mono rounded-full ${
                  newLeadsCount > 0
                    ? 'bg-amber-400 text-slate-950 font-extrabold'
                    : adminAccessTab === 'leads'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {mergedLeads.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAdminAccessTab('requests')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                adminAccessTab === 'requests'
                  ? 'bg-[#0F172A] dark:bg-blue-600 text-white border-[#0F172A] dark:border-blue-600 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-200 border-[#CBD5E1] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Requests</span>
              <span
                className={`px-1.5 py-0.5 text-[11px] font-mono rounded-full ${
                  pendingDealers.length > 0
                    ? 'bg-amber-400 text-slate-950 font-extrabold'
                    : adminAccessTab === 'requests'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {pendingDealers.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAdminAccessTab('admins')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                adminAccessTab === 'admins'
                  ? 'bg-[#0F172A] dark:bg-blue-600 text-white border-[#0F172A] dark:border-blue-600 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-200 border-[#CBD5E1] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Authorized Admins ({adminEmails.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminAccessTab('androidApp')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                adminAccessTab === 'androidApp'
                  ? 'bg-[#0F172A] dark:bg-blue-600 text-white border-[#0F172A] dark:border-blue-600 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-200 border-[#CBD5E1] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android App (.apk)</span>
              {Boolean(apkUrlDraft || hasUploadedApk) && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500 text-white">
                  Active
                </span>
              )}
            </button>
          </div>

          {adminAccessTab === 'leads' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-4">
                <div className="space-y-0.5">
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                    Customer Login Leads ({filteredLeads.length})
                  </h2>
                  <p className="text-xs text-[#525C68] dark:text-slate-400">
                    Every new customer who starts Google or OTP login is auto-captured here — even if they leave before completing firm setup.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportLeadsCsv}
                    disabled={filteredLeads.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F172A] dark:text-slate-100 bg-[#F1F5F9] dark:bg-slate-800 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 disabled:opacity-50 border border-[#CBD5E1] dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV / Excel</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLeadViewMode('board')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                        leadViewMode === 'board'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Board
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeadViewMode('list')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                        leadViewMode === 'list'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      List
                    </button>
                  </div>
                  {leadViewMode === 'list' && (
                    <div className="flex flex-wrap items-center gap-1">
                      {(['all', 'new', 'contacted', 'registered'] as const).map((st) => {
                        const count =
                          st === 'all'
                            ? mergedLeads.length
                            : mergedLeads.filter((l) => l.status === st).length;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setLeadStatusFilter(st)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer capitalize transition-colors ${
                              leadStatusFilter === st
                                ? 'bg-[#0F172A] dark:bg-blue-600 text-white border-[#0F172A] dark:border-blue-600'
                                : 'bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {st} · {count}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Search email, mobile, name..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {filteredLeads.length === 0 && leadViewMode === 'list' ? (
                <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <Phone className="w-8 h-8 text-slate-400 mx-auto" />
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">No Login Leads Found</h3>
                  <p className="text-xs text-[#525C68] dark:text-slate-400 max-w-md mx-auto">
                    As soon as any new customer enters their Email and Mobile Number on the login page (or signs in with Google), their contact card will appear here live for instant sales follow-up.
                  </p>
                </div>
              ) : leadViewMode === 'board' ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
                  {([
                    { status: 'new' as const, title: 'New', textClass: 'text-blue-700 dark:text-blue-400', empty: 'No new leads waiting.' },
                    { status: 'contacted' as const, title: 'Contacted', textClass: 'text-amber-700 dark:text-amber-400', empty: 'No leads in follow-up.' },
                    { status: 'registered' as const, title: 'Registered', textClass: 'text-emerald-700 dark:text-emerald-400', empty: 'No converted leads yet.' },
                  ]).map((col) => {
                    const q = leadSearch.trim().toLowerCase();
                    const colLeads = mergedLeads.filter((l) => {
                      if (l.status !== col.status) return false;
                      if (!q) return true;
                      return (
                        (l.email || '').toLowerCase().includes(q) ||
                        (l.phone || '').toLowerCase().includes(q) ||
                        (l.contactName || '').toLowerCase().includes(q) ||
                        (l.companyName || '').toLowerCase().includes(q) ||
                        (l.dealerCode || '').toLowerCase().includes(q)
                      );
                    });
                    return (
                      <div key={col.status} className="bg-slate-50/85 dark:bg-slate-900/70 border border-slate-200/85 dark:border-slate-800 rounded-xl p-2.5 space-y-2.5 min-h-[120px]">
                        <div className="flex items-center justify-between px-1">
                          <span className={`text-xs font-semibold ${col.textClass}`}>
                            {col.title}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            {colLeads.length}
                          </span>
                        </div>
                        {colLeads.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-950/40 px-3 py-5 text-center text-[11px] text-slate-400">
                            {col.empty}
                          </div>
                        ) : (
                          colLeads.map((lead) => {
                            const isBusy = busyLeadId === lead.id;
                            const digits = (lead.phone || '').replace(/\D/g, '').slice(-10);
                            const noteVal = leadNoteDrafts[lead.id] ?? lead.notes ?? '';
                            const waText = `Hello ${lead.contactName || "Sir/Ma'am"}, this is SSG Window Blinds sales team. We saw you started logging in to our B2B portal — how can we assist you with wholesale blind rates, catalogues, or account activation?`;
                            return (
                              <div key={lead.id} className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 rounded-xl p-3 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                      {lead.companyName || lead.contactName || lead.email}
                                    </h4>
                                    <p className="text-[10.5px] text-slate-500 truncate">
                                      {lead.source === 'firm_setup' ? 'Full signup' : lead.source === 'otp' ? 'OTP login' : 'Google login'}
                                      {' · '}
                                      {formatTimestamp(lead.updatedAt || lead.createdAt)}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteLead(lead)}
                                    title="Delete lead"
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="text-[11px] space-y-0.5 text-slate-600 dark:text-slate-300">
                                  <p className="font-mono font-medium text-slate-900 dark:text-white">
                                    {digits ? `+91 ${digits}` : 'No mobile'}
                                  </p>
                                  <p className="truncate">{lead.email || '—'}</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                  {digits && (
                                    <a
                                      href={`tel:+91${digits}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-white bg-[#0F172A] dark:bg-blue-600 rounded-md"
                                    >
                                      <Phone className="w-3 h-3" />
                                      <span>Call</span>
                                    </a>
                                  )}
                                  {digits && (
                                    <a
                                      href={`https://api.whatsapp.com/send?phone=91${digits}&text=${encodeURIComponent(waText)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-white bg-emerald-700 rounded-md"
                                    >
                                      <MessageCircle className="w-3 h-3" />
                                      <span>WA</span>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const text = `${lead.contactName || lead.companyName || 'Lead'} | ${digits ? `+91 ${digits}` : 'No mobile'} | ${lead.email}`;
                                      navigator.clipboard?.writeText(text).catch(() => {});
                                      setCopiedLeadId(lead.id);
                                      setTimeout(() => setCopiedLeadId(''), 1500);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                                  >
                                    {copiedLeadId === lead.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                    <span>{copiedLeadId === lead.id ? 'Copied' : 'Copy'}</span>
                                  </button>
                                </div>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    maxLength={300}
                                    value={noteVal}
                                    onChange={(e) =>
                                      setLeadNoteDrafts((prev) => ({ ...prev, [lead.id]: e.target.value }))
                                    }
                                    placeholder="Quick note..."
                                    className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-950 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-500"
                                  />
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleUpdateLead(lead, { notes: noteVal })}
                                    className="px-2 py-1 text-[10.5px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 rounded-md cursor-pointer disabled:opacity-60"
                                  >
                                    Save
                                  </button>
                                </div>
                                <div className="flex items-center gap-1 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                                  {(['new', 'contacted', 'registered'] as const).map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={isBusy || lead.status === st}
                                      onClick={() => void handleUpdateLead(lead, { status: st })}
                                      className={`flex-1 py-1 text-[10px] font-semibold rounded-md capitalize cursor-pointer disabled:cursor-default transition-colors ${
                                        lead.status === st
                                          ? 'bg-[#0F172A] dark:bg-blue-600 text-white'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                      }`}
                                    >
                                      {st}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredLeads.map((lead) => {
                    const isBusy = busyLeadId === lead.id;
                    const digits = (lead.phone || '').replace(/\D/g, '').slice(-10);
                    const noteVal = leadNoteDrafts[lead.id] ?? lead.notes ?? '';
                    const waText = `Hello ${lead.contactName || 'Sir/Ma\'am'}, this is SSG Window Blinds sales team. We saw you started logging in to our B2B portal — how can we assist you with wholesale blind rates, catalogues, or account activation?`;
                    return (
                      <div
                        key={lead.id}
                        className="bg-white dark:bg-slate-900 rounded-xl p-4 space-y-3 border border-slate-200 dark:border-slate-800 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                                  lead.status === 'new'
                                    ? 'bg-[#DBEAFE] text-[#1E40AF]'
                                    : lead.status === 'contacted'
                                      ? 'bg-[#FEF3C7] text-[#92400E]'
                                      : 'bg-[#DCFCE7] text-[#166534]'
                                }`}
                              >
                                {lead.status}
                              </span>
                              <span className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {lead.source === 'firm_setup'
                                  ? 'Full Signup'
                                  : lead.source === 'otp'
                                    ? 'OTP Login'
                                    : 'Google Login'}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white mt-1.5 truncate">
                              {lead.companyName || lead.contactName || lead.email}
                            </h3>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                              {formatTimestamp(lead.updatedAt || lead.createdAt)}
                              {lead.dealerCode ? ` · Code: ${lead.dealerCode}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteLead(lead)}
                            title="Delete lead"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="bg-[#F8FAFC] dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-lg p-3 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#64748B] dark:text-slate-400 font-semibold">Mobile:</span>
                            <span className="font-mono font-extrabold text-[#0F172A] dark:text-white">
                              {digits ? `+91 ${digits}` : 'Not entered yet'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#64748B] dark:text-slate-400 font-semibold">Email:</span>
                            <span className="font-semibold text-[#0F172A] dark:text-slate-200 break-all text-right">
                              {lead.email || '—'}
                            </span>
                          </div>
                          {lead.contactName && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#64748B] dark:text-slate-400 font-semibold">Name:</span>
                              <span className="font-semibold text-[#0F172A] dark:text-slate-200">{lead.contactName}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {digits && (
                            <a
                              href={`tel:+91${digits}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0F172A] dark:bg-blue-600 hover:bg-black rounded-lg"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              <span>Call</span>
                            </a>
                          )}
                          {digits && (
                            <a
                              href={`https://api.whatsapp.com/send?phone=91${digits}&text=${encodeURIComponent(waText)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {lead.email && (
                            <a
                              href={`mailto:${lead.email}?subject=${encodeURIComponent('SSG Window Blinds — Wholesale Portal Assistance')}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/60 hover:bg-[#DBEAFE] border border-[#BFDBFE] dark:border-blue-800 rounded-lg"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>Email</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const text = `${lead.contactName || lead.companyName || 'Lead'} | ${digits ? `+91 ${digits}` : 'No mobile'} | ${lead.email}`;
                              navigator.clipboard?.writeText(text).catch(() => {});
                              setCopiedLeadId(lead.id);
                              setTimeout(() => setCopiedLeadId(''), 1500);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#334155] dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                          >
                            {copiedLeadId === lead.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedLeadId === lead.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="text"
                            maxLength={300}
                            value={noteVal}
                            onChange={(e) =>
                              setLeadNoteDrafts((prev) => ({ ...prev, [lead.id]: e.target.value }))
                            }
                            placeholder="Follow-up note (e.g. Call tomorrow, asked Zebra rate)..."
                            className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUpdateLead(lead, { notes: noteVal })}
                            className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg cursor-pointer"
                          >
                            Save
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E5E9] dark:border-slate-800">
                          <span className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">Mark Status:</span>
                          <div className="flex items-center gap-1">
                            {(['new', 'contacted', 'registered'] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={isBusy || lead.status === st}
                                onClick={() => void handleUpdateLead(lead, { status: st })}
                                className={`px-2 py-1 text-[10px] font-bold uppercase rounded border cursor-pointer disabled:cursor-default ${
                                  lead.status === st
                                    ? 'bg-[#0F172A] dark:bg-blue-600 text-white border-[#0F172A] dark:border-blue-600'
                                    : 'bg-white dark:bg-slate-800 text-[#475569] dark:text-slate-300 border-[#CBD5E1] dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminAccessTab === 'requests' && (
            <div className="space-y-4">
              {emailAlertsConfigured === false && (
                <div className="p-3.5 rounded-xl bg-[#EFF6FF] dark:bg-blue-950/50 border border-[#BFDBFE] dark:border-blue-900 text-xs text-[#1E3A8A] dark:text-blue-200 leading-relaxed">
                  <strong>In-App Approval Mode Active:</strong> Every signup request appears live right here for all Admins immediately. (Note: Inbox email alerts are currently off because SMTP/Resend keys are not configured in Environment Secrets, so approving directly here is instant and reliable for your entire Admin team.)
                </div>
              )}

              {pendingDealers.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto" />
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">No Pending Signup Requests</h3>
                  <p className="text-xs text-[#525C68] dark:text-slate-400 max-w-md mx-auto">
                    Whenever any customer completes first-time OTP or Google signup with their GST and business details, their request will appear here automatically within 0.5 seconds for any Admin to authorize.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {pendingDealers.map((d) => {
                    const busy = reviewingDealerId === d.uid;
                    const draftDiscount =
                      pendingDiscounts[d.uid] ??
                      (typeof d.discountPercent === 'number'
                        ? d.discountPercent
                        : getDefaultDiscountForDealerCode(d.dealerCode));
                    return (
                      <div
                        key={d.uid}
                        className="bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-700/60 rounded-xl p-4 sm:p-5 space-y-3 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/60 px-2 py-0.5 rounded border border-[#BFDBFE] dark:border-blue-800">
                              {d.dealerCode}
                            </span>
                            <h3 className="text-base font-bold text-[#0F172A] dark:text-white mt-1.5">
                              {d.companyName}
                            </h3>
                            <p className="text-xs text-[#475569] dark:text-slate-400">Contact: {d.contactName}</p>
                          </div>
                          <span className="px-2.5 py-1 text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] rounded-full">
                            Awaiting Authorization
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#475569] dark:text-slate-400 bg-[#F8FAFC] dark:bg-slate-950 p-3 rounded-lg border border-[#E2E8F0] dark:border-slate-800">
                          <div>
                            Email: <strong className="text-[#0F172A] dark:text-slate-200 break-all">{d.email || '—'}</strong>
                          </div>
                          <div>
                            Mobile:{' '}
                            <strong className="font-mono text-[#0F172A] dark:text-slate-200">
                              {d.phone ? `+91 ${d.phone}` : '—'}
                            </strong>
                          </div>
                          <div className="sm:col-span-2">
                            GST Details:{' '}
                            <strong className="font-mono text-[#0F172A] dark:text-slate-200">
                              {d.tradeLicenseId || '—'}
                            </strong>
                          </div>
                          <div className="sm:col-span-2">
                            Address: <span className="text-[#0F172A] dark:text-slate-200 font-medium">{d.shippingAddress || '—'}</span>
                          </div>
                        </div>

                        {(d.phone || d.email) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {d.phone && (
                              <a
                                href={`tel:+91${d.phone.replace(/\D/g, '').slice(-10)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-md"
                              >
                                <Phone className="w-3 h-3" />
                                <span>Call</span>
                              </a>
                            )}
                            {d.phone && (
                              <a
                                href={`https://api.whatsapp.com/send?phone=91${d.phone.replace(/\D/g, '').slice(-10)}&text=${encodeURIComponent(
                                  `Hello ${d.contactName || d.companyName}, thank you for registering with SSG Window Blinds. How can we assist you with wholesale rates & account activation?`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-md"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                            {d.email && (
                              <a
                                href={`mailto:${d.email}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/60 hover:bg-[#DBEAFE] border border-[#BFDBFE] dark:border-blue-800 rounded-md"
                              >
                                <Mail className="w-3 h-3" />
                                <span>Email</span>
                              </a>
                            )}
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#E2E5E9] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-bold text-[#0F172A] dark:text-slate-200">
                            Discount % (off RRP)
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[50, 45, 40, 0].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                onClick={() =>
                                  setPendingDiscounts((prev) => ({ ...prev, [d.uid]: pct }))
                                }
                                className={`px-2.5 py-1 text-xs font-mono font-bold rounded border cursor-pointer ${
                                  draftDiscount === pct
                                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                    : 'bg-[#F6F7F8] dark:bg-slate-800 text-[#11161D] dark:text-slate-200 border-[#D4D8DF] dark:border-slate-700'
                                }`}
                              >
                                {pct}%
                              </button>
                            ))}
                            <input
                              type="number"
                              min={0}
                              max={90}
                              step={0.5}
                              value={draftDiscount}
                              onChange={(e) =>
                                setPendingDiscounts((prev) => ({
                                  ...prev,
                                  [d.uid]: Math.max(0, Math.min(90, parseFloat(e.target.value) || 0)),
                                }))
                              }
                              className="w-16 px-2 py-1 text-xs font-mono font-bold text-right bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded"
                            />
                          </div>
                        </div>

                        <div className="pt-2 border-t border-[#E2E5E9] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-bold text-[#0F172A] dark:text-slate-200">
                            GST Slab (Cash / Billing)
                          </label>
                          <select
                            value={pendingGstSlabs[d.uid] ?? d.gstSlab ?? 'auto'}
                            onChange={(e) =>
                              setPendingGstSlabs((prev) => ({
                                ...prev,
                                [d.uid]: e.target.value as GstSlab,
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 rounded-lg"
                          >
                            <option value="9">9% Cash Billing</option>
                            <option value="18">18% GST Billing</option>
                            <option value="auto">Auto GST (5% / 18%)</option>
                            <option value="5">5% Fixed GST</option>
                          </select>
                        </div>

                        <CatalogAccessSelector
                          compact
                          useAllCatalogs={(pendingCatalogModes[d.uid] || (Array.isArray(d.allowedCatalogs) ? 'selected' : 'all')) === 'all'}
                          selectedIds={pendingAllowedCatalogsMap[d.uid] ?? d.allowedCatalogs ?? []}
                          customProducts={customProducts}
                          onChangeMode={(useAll) =>
                            setPendingCatalogModes((prev) => ({
                              ...prev,
                              [d.uid]: useAll ? 'all' : 'selected',
                            }))
                          }
                          onChangeSelectedIds={(nextIds) =>
                            setPendingAllowedCatalogsMap((prev) => ({
                              ...prev,
                              [d.uid]: nextIds,
                            }))
                          }
                        />

                        <div className="pt-2 border-t border-[#E2E5E9] dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleQuickReviewDealer(d, 'suspended')}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#B91C1C] bg-white dark:bg-slate-800 hover:bg-[#FEF2F2] dark:hover:bg-rose-950/40 border border-[#FECACA] dark:border-rose-900 disabled:opacity-50 rounded-lg cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Decline</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleQuickReviewDealer(d, 'approved')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer shadow-sm"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{busy ? 'Authorizing...' : 'Approve & Authorize'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminAccessTab === 'admins' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddAllowedAdminEmail}
                className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-5">
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admEmailFieldLabel}
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={150}
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder={t.authEmailPlaceholder}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admMobileLabelField}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={newAdminEmailLabel}
                      onChange={(e) => setNewAdminEmailLabel(e.target.value)}
                      placeholder="Director / Accountant"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={addingAdminEmail}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#11161D] dark:bg-blue-600 hover:bg-[#1E2631] dark:hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t.admAddAllowedEmailBtn}</span>
                    </button>
                  </div>
                </div>

                {adminEmailError && (
                  <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
                    {adminEmailError}
                  </div>
                )}
              </form>

              {loadingAdminEmails ? (
                <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-6">
                  <div className="h-9 bg-[#F1F3F5] dark:bg-slate-800 rounded animate-pulse" />
                </div>
              ) : adminEmails.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-10 text-center">
                  <Mail className="w-7 h-7 text-[#94A3B8] mx-auto mb-2" />
                  <p className="text-sm text-[#525C68] dark:text-slate-400">{t.admNoAllowedEmails}</p>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl divide-y divide-[#E2E5E9] dark:divide-slate-800">
                  {adminEmails.map((entry) => (
                    <div
                      key={entry.email}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <Mail className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400" />
                        <span className="font-mono text-sm font-semibold text-[#11161D] dark:text-white">
                          {entry.email}
                        </span>
                        <span className="text-xs text-[#525C68] dark:text-slate-400">{entry.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            entry.source === 'bootstrap'
                              ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                              : entry.source === 'env'
                                ? 'bg-[#EEF2FF] text-[#3730A3]'
                                : 'bg-[#F0FDF4] text-[#15803D]'
                          }`}
                        >
                          {entry.source === 'bootstrap'
                            ? t.admPrimaryOwnerBadge
                            : entry.source === 'env'
                              ? t.admEnvProtectedBadge
                              : t.admPanelAddedBadge}
                        </span>
                      </div>

                      {entry.source === 'panel' && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAllowedAdminEmail(entry.email)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t.teamRemoveBtn}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminAccessTab === 'androidApp' && (
            <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E5E9] dark:border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-emerald-600" />
                    <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
                      Customer Android App (.apk) Distribution
                    </h2>
                  </div>
                  <p className="text-xs text-[#525C68] dark:text-slate-400 mt-1 max-w-2xl">
                    यहाँ अपनी Android APK फ़ाइल अपलोड करें या Google Drive / डायरेक्ट डाउनलोड लिंक सेव करें। जब भी कोई कस्टमर Android फ़ोन से वेबसाइट का लिंक खोलेगा, उसे ऊपर ही <strong>Download App (APK)</strong> बटन दिख जाएगा।
                  </p>
                </div>
                {Boolean(apkUrlDraft || hasUploadedApk) && (
                  <a
                    href={resolveCustomerDownloadHref(
                      apkUrlDraft || '/api/public/android-app/download'
                    )}
                    download="SSG-BLINDS.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Test APK Download</span>
                  </a>
                )}
              </div>

              {apkErrorMsg && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
                  {apkErrorMsg}
                </div>
              )}
              {apkStatusMsg && (
                <div className="p-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-medium text-[#15803D]">
                  {apkStatusMsg}
                </div>
              )}

              {/* Shareable Customer Website Link */}
              <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                  1. कस्टमर को भेजने वाला वेबसाइट लिंक (Android यूज़र्स को यहाँ अपने आप App Download ऑप्शन दिखेगा)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getCustomerPortalShareUrl()}
                    className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-lg text-[#0F172A] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url = getCustomerPortalShareUrl();
                      navigator.clipboard?.writeText(url).catch(() => {});
                      setCopiedCustomerLink(true);
                      setTimeout(() => setCopiedCustomerLink(false), 2200);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0F172A] dark:bg-blue-600 hover:bg-[#1E293B] rounded-lg cursor-pointer"
                  >
                    {copiedCustomerLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `SSG Window Blinds App डाउनलोड और ऑर्डर करने के लिए नीचे लिंक खोलें:\n${getCustomerPortalShareUrl()}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Share</span>
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Option A: Google Drive / Direct HTTPS APK Link (Permanent across restarts) */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setApkErrorMsg('');
                    setApkStatusMsg('');
                    const cleanedUrl = apkUrlDraft.trim();
                    const normalized = normalizeDirectApkUrl(cleanedUrl);
                    if (cleanedUrl && !normalized) {
                      setApkErrorMsg(
                        'कृपया सही https:// लिंक डालें (जैसे Google Drive शेयर लिंक या डायरेक्ट .apk URL)।'
                      );
                      return;
                    }
                    setSavingApkConfig(true);
                    try {
                      const finalUrl = normalized || '';
                      let savedToFirestore = false;
                      let firestoreError: unknown = null;
                      if (auth.currentUser) {
                        try {
                          await saveAdminAndroidAppConfig({
                            apkUrl: finalUrl,
                            versionLabel: apkVersionDraft.trim() || 'v1.0',
                            notes: apkNotesDraft.trim(),
                          });
                          savedToFirestore = true;
                        } catch (fsErr) {
                          firestoreError = fsErr;
                        }
                      }
                      const srvSaved = await apiRequest('/api/admin/android-app', token, {
                        method: 'POST',
                        body: JSON.stringify({
                          apkUrl: finalUrl,
                          versionLabel: apkVersionDraft.trim() || 'v1.0',
                          notes: apkNotesDraft.trim(),
                        }),
                      }).catch((srvErr) => {
                        if (!savedToFirestore) {
                          throw firestoreError || srvErr;
                        }
                        return null;
                      });
                      if (!savedToFirestore && !srvSaved) {
                        throw firestoreError || new Error('APK लिंक सेव करने में समस्या आई।');
                      }
                      setApkUrlDraft(finalUrl);
                      setApkStatusMsg(
                        finalUrl
                          ? 'Android APK लिंक सेव हो गया है! अब Android कस्टमर्स को वेबसाइट पर Download App बटन दिखेगा।'
                          : 'Android APK लिंक हटा दिया गया है।'
                      );
                    } catch (err) {
                      setApkErrorMsg(
                        err instanceof Error ? err.message : 'APK लिंक सेव करने में समस्या आई।'
                      );
                    } finally {
                      setSavingApkConfig(false);
                    }
                  }}
                  className="p-4 rounded-xl border border-[#E2E5E9] dark:border-slate-800 space-y-3 bg-[#FCFCFD] dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                      तरीका 1 (Recommended): Google Drive / डायरेक्ट APK लिंक जोड़ें
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                      हमेशा सेव रहेगा
                    </span>
                  </div>
                  <p className="text-[11px] text-[#525C68] dark:text-slate-400 leading-relaxed">
                    अपनी बनी हुई <strong>.apk</strong> फ़ाइल Google Drive में अपलोड करें → Access को{' '}
                    <strong>Anyone with the link</strong> करें → लिंक कॉपी करके यहाँ पेस्ट करें (यह ऑटोमैटिक डायरेक्ट डाउनलोड में बदल जाएगा)।
                  </p>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-300 mb-1">
                      APK Download Link (Google Drive / Direct URL)
                    </label>
                    <input
                      type="text"
                      value={apkUrlDraft}
                      onChange={(e) => setApkUrlDraft(e.target.value)}
                      placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-300 mb-1">
                        App Version
                      </label>
                      <input
                        type="text"
                        value={apkVersionDraft}
                        onChange={(e) => setApkVersionDraft(e.target.value)}
                        placeholder="v1.0"
                        maxLength={40}
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#334155] dark:text-slate-300 mb-1">
                        Short Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={apkNotesDraft}
                        onChange={(e) => setApkNotesDraft(e.target.value)}
                        placeholder="Official SSG Blinds App"
                        maxLength={240}
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingApkConfig}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{savingApkConfig ? 'Saving…' : 'Save APK Link'}</span>
                  </button>
                </form>

                {/* Option B: Direct .apk File Upload */}
                <div className="p-4 rounded-xl border border-[#E2E5E9] dark:border-slate-800 space-y-3 bg-[#FCFCFD] dark:bg-slate-950">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                      तरीका 2: सीधे .apk फ़ाइल अपलोड करें
                    </span>
                    {hasUploadedApk && (
                      <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                        Uploaded ({(uploadedApkBytes / (1024 * 1024)).toFixed(1)} MB)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#525C68] dark:text-slate-400 leading-relaxed">
                    अपने कंप्यूटर या फ़ोन से बनी हुई <strong>app-release.apk</strong> या{' '}
                    <strong>app-debug.apk</strong> चुनें। वेबसाइट सीधे फ़ाइल डाउनलोड करा देगी। (नोट: ऐप दोबारा पब्लिश करने पर Google Drive लिंक ज़्यादा स्थायी रहता है।)
                  </p>
                  <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#CBD5E1] dark:border-slate-700 hover:border-[#1D4ED8] rounded-xl p-5 bg-white dark:bg-slate-900 cursor-pointer transition-colors">
                    <Upload className="w-6 h-6 text-[#1D4ED8]" />
                    <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                      {uploadingApkFile ? 'APK अपलोड हो रही है…' : 'यहाँ क्लिक करके .apk फ़ाइल चुनें'}
                    </span>
                    <span className="text-[11px] text-[#64748B] dark:text-slate-400">Max 30 MB direct · बड़ी फ़ाइल के लिए तरीका 1 (Google Drive)</span>
                    <input
                      type="file"
                      accept=".apk,application/vnd.android.package-archive,application/octet-stream"
                      disabled={uploadingApkFile}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        if (!file.name.toLowerCase().endsWith('.apk')) {
                          setApkErrorMsg('कृपया सिर्फ़ .apk फ़ाइल ही चुनें।');
                          return;
                        }
                        if (file.size > 30 * 1024 * 1024) {
                          setApkErrorMsg('सीधे अपलोड के लिए APK फ़ाइल 30 MB से कम होनी चाहिए। बड़ी APK के लिए तरीका 1 (Google Drive लिंक) इस्तेमाल करें।');
                          return;
                        }
                        setApkErrorMsg('');
                        setApkStatusMsg('');
                        setUploadingApkFile(true);
                        try {
                          const buf = await file.arrayBuffer();
                          const storedEnv = getStoredSessionEnvelope();
                          const res = await fetch(resolveApiUrl('/api/admin/android-app/upload'), {
                            method: 'POST',
                            credentials: 'include',
                            headers: {
                              'Content-Type': 'application/vnd.android.package-archive',
                              'X-Requested-With': 'XMLHttpRequest',
                              'X-Apk-Version': apkVersionDraft.trim() || 'v1.0',
                              'X-Apk-Notes': apkNotesDraft.trim(),
                              ...(token ? { Authorization: `Bearer ${token}` } : {}),
                              ...(storedEnv ? { 'X-SSG-Session-Envelope': storedEnv } : {}),
                            },
                            body: buf,
                          });
                          if (res.status === 413) {
                            throw new Error('यह APK फ़ाइल सीधी अपलोड लिमिट से बड़ी है। कृपया इसे Google Drive में डालकर तरीका 1 में लिंक पेस्ट करें।');
                          }
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok) {
                            throw new Error(data?.error || `Upload failed (${res.status})`);
                          }
                          setHasUploadedApk(true);
                          setUploadedApkBytes(Number(data?.uploadedFileSizeBytes || file.size));
                          setApkUrlDraft('/api/public/android-app/download');
                          if (auth.currentUser) {
                            await saveAdminAndroidAppConfig({
                              apkUrl: '/api/public/android-app/download',
                              versionLabel: apkVersionDraft.trim() || 'v1.0',
                              notes: apkNotesDraft.trim(),
                            }).catch(() => {});
                          }
                          setApkStatusMsg(
                            `${file.name} सफलतापूर्वक अपलोड हो गई! अब Android कस्टमर्स सीधे वेबसाइट से APK डाउनलोड कर सकते हैं।`
                          );
                        } catch (err) {
                          setApkErrorMsg(
                            err instanceof Error ? err.message : 'APK अपलोड नहीं हो पाई।'
                          );
                        } finally {
                          setUploadingApkFile(false);
                        }
                      }}
                    />
                  </label>
                  {hasUploadedApk && (
                    <button
                      type="button"
                      onClick={async () => {
                        setApkErrorMsg('');
                        setApkStatusMsg('');
                        try {
                          await apiRequest('/api/admin/android-app/upload', token, {
                            method: 'DELETE',
                          });
                          setHasUploadedApk(false);
                          setUploadedApkBytes(0);
                          if (apkUrlDraft === '/api/public/android-app/download') {
                            setApkUrlDraft('');
                            if (auth.currentUser) {
                              await saveAdminAndroidAppConfig({
                                apkUrl: '',
                                versionLabel: apkVersionDraft.trim(),
                                notes: apkNotesDraft.trim(),
                              }).catch(() => {});
                            }
                          }
                          setApkStatusMsg('अपलोड की गई APK हटा दी गई।');
                        } catch (err) {
                          setApkErrorMsg(
                            err instanceof Error ? err.message : 'APK हटाने में समस्या आई।'
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Uploaded APK</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: SHADE CATALOGUE PHOTO UPLOADER & PREVIEW MANAGER */}
      {activeSection === 'catalogue' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold text-[#11161D] dark:text-white">
                Shade Catalogue Photos
              </h1>
              <p className="text-xs text-[#525C68] dark:text-slate-400">
                Upload real fabric &amp; shade photos (e.g. TM5001.jpg, DM501.png, 2052.jpg) so customers see the exact shade image while selecting shades.
              </p>
            </div>
            <div className="text-xs font-mono font-semibold text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/60 border border-[#BFDBFE] dark:border-blue-800 px-3 py-1.5 rounded-lg">
              {uploadedPhotoCount} Photos Uploaded
            </div>
          </div>

          {catalogueNotice && (
            <div className="p-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-medium text-[#166534] flex items-center justify-between gap-2">
              <span>{catalogueNotice}</span>
              <button
                type="button"
                onClick={() => setCatalogueNotice('')}
                className="text-xs underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {catalogueError && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
              {catalogueError}
            </div>
          )}

          {/* Bulk Multi-File Photo & PDF Catalogue Uploader */}
          <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#11161D] dark:text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Upload Shade Photos or Catalogue PDF (50+ Shades Supported)</span>
                </h2>
                <p className="text-xs text-[#525C68] dark:text-slate-400 mt-0.5">
                  Upload a <strong>Catalogue PDF</strong> (auto-extracts pages &amp; lets you crop multiple swatches per page) OR multiple images named after shade codes (<span className="font-mono">TM5001.jpg</span>, <span className="font-mono">SSG8001.png</span>).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer whitespace-nowrap">
                  <FileText className="w-4 h-4" />
                  <span>{preparingUploads ? 'Processing...' : 'Upload PDF / Photos'}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,application/pdf"
                    multiple
                    className="hidden"
                    disabled={preparingUploads || uploadingQueue}
                    onChange={(e) => {
                      handleStageBulkShadeFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {pdfProgressText && (
              <div className="p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-medium text-[#1E40AF] flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>{pdfProgressText}</span>
              </div>
            )}

            {queuedUploads.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-[#E2E5E9] dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#11161D] dark:text-white">
                    Ready to Upload ({queuedUploads.length} photos)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingQueue}
                      onClick={() => setQueuedUploads([])}
                      className="px-3 py-1.5 text-xs font-medium text-[#525C68] dark:text-slate-300 hover:text-[#11161D] border border-[#D4D8DF] dark:border-slate-700 rounded-lg cursor-pointer"
                    >
                      Clear Queue
                    </button>
                    <button
                      type="button"
                      disabled={uploadingQueue}
                      onClick={handleUploadQueuedPhotos}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{uploadingQueue ? 'Uploading...' : `Upload All ${queuedUploads.length} Photos`}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto pr-1">
                  {queuedUploads.map((q) => (
                    <div
                      key={q.id}
                      className="flex items-center gap-3 p-2.5 bg-[#F6F7F8] dark:bg-slate-950 border border-[#E2E5E9] dark:border-slate-800 rounded-lg"
                    >
                      <img
                        src={q.dataUrl}
                        alt={q.code}
                        className="w-14 h-14 rounded object-cover border border-[#CBD5E1] shrink-0 bg-white"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <input
                          type="text"
                          value={q.code}
                          onChange={(e) =>
                            setQueuedUploads((prev) =>
                              prev.map((row) =>
                                row.id === q.id ? { ...row, code: e.target.value.toUpperCase() } : row
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-xs font-mono font-semibold bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded"
                          placeholder="SHADE CODE"
                        />
                        <div className="text-[11px] truncate text-[#525C68] dark:text-slate-400" title={q.fileName}>
                          {q.isCatalogMatch ? 'Matched: ' : ''}
                          {q.matchLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setQueuedUploads((prev) => prev.filter((row) => row.id !== q.id))
                        }
                        className="p-1 text-[#525C68] hover:text-[#B91C1C] cursor-pointer"
                        title="Remove from queue"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pdfPages.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-[#E2E5E9] dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#11161D] dark:text-white flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>Extracted PDF Catalogue Pages ({pdfPages.length})</span>
                    </h3>
                    <p className="text-[11px] text-[#525C68] dark:text-slate-400">
                      Pages with multiple swatches? Click <strong>Crop Swatch</strong> on any page to extract each shade separately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPdfPages([])}
                    className="px-2.5 py-1 text-[11px] font-medium text-[#525C68] dark:text-slate-300 hover:text-[#11161D] border border-[#D4D8DF] dark:border-slate-700 rounded-md cursor-pointer"
                  >
                    Clear PDF Pages
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
                  {pdfPages.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 bg-[#FAFBFD] dark:bg-slate-950 border border-[#E2E5E9] dark:border-slate-800 rounded-lg space-y-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => openPdfPageCropper(p)}
                          className="relative group w-20 h-24 rounded border border-[#CBD5E1] overflow-hidden shrink-0 bg-white cursor-pointer"
                          title="Open Swatch Cropper"
                        >
                          <img
                            src={p.dataUrl}
                            alt={`PDF Page ${p.pageNumber}`}
                            className="w-full h-full object-contain"
                          />
                          <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            <Crop className="w-4 h-4 text-white" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="text-xs font-semibold text-[#11161D] dark:text-white">
                            Page {p.pageNumber}
                          </div>
                          {p.detectedShades.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                              {p.detectedShades.map((s) => (
                                <button
                                  key={s.code}
                                  type="button"
                                  onClick={() =>
                                    setPdfPageCodeDrafts((prev) => ({
                                      ...prev,
                                      [p.id]: s.code,
                                    }))
                                  }
                                  className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border cursor-pointer ${
                                    (pdfPageCodeDrafts[p.id] || '') === s.code
                                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                      : 'bg-white dark:bg-slate-800 text-[#11161D] dark:text-slate-200 border-[#D4D8DF] dark:border-slate-700'
                                  }`}
                                >
                                  {s.code}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                              No text code auto-detected — click Crop Swatch or type code.
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={pdfPageCodeDrafts[p.id] || ''}
                          onChange={(e) =>
                            setPdfPageCodeDrafts((prev) => ({
                              ...prev,
                              [p.id]: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="Shade code"
                          className="min-w-0 flex-1 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => handleQueuePdfPageFull(p)}
                          className="px-2 py-1 text-[11px] font-medium text-[#11161D] dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-[#ECEEF1] border border-[#D4D8DF] dark:border-slate-700 rounded cursor-pointer whitespace-nowrap"
                        >
                          Use Full
                        </button>
                        <button
                          type="button"
                          onClick={() => openPdfPageCropper(p)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded cursor-pointer whitespace-nowrap"
                        >
                          <Crop className="w-3 h-3" />
                          <span>Crop</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Browse & Upload Individually per Shade Code */}
          <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#ECEEF1] dark:bg-slate-800 rounded-lg w-fit">
                {(['ALL', 'Roller', 'Zebra', 'Wooden', 'Roman'] as const).map((fam) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => setCatFamilyFilter(fam)}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      catFamilyFilter === fam
                        ? 'bg-white dark:bg-slate-900 text-[#11161D] dark:text-white shadow-sm'
                        : 'text-[#525C68] dark:text-slate-300 hover:text-[#11161D]'
                    }`}
                  >
                    {fam === 'ALL' ? 'All Systems' : fam}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-[#ECEEF1] dark:bg-slate-800 rounded-lg text-xs">
                  {(['all', 'uploaded', 'missing'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCatPhotoStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        catPhotoStatusFilter === st
                          ? 'bg-white dark:bg-slate-900 text-[#11161D] dark:text-white shadow-sm font-medium'
                          : 'text-[#525C68] dark:text-slate-300'
                      }`}
                    >
                      {st === 'all' ? 'All' : st === 'uploaded' ? 'With Photo' : 'Missing'}
                    </button>
                  ))}
                </div>

                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-[#525C68] dark:text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catPhotoSearch}
                    onChange={(e) => setCatPhotoSearch(e.target.value)}
                    placeholder="Search shade code or design..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
            </div>

            <div className="text-xs text-[#525C68] dark:text-slate-400 font-mono">
              Showing {Math.min(filteredCatalogueShades.length, 120)} of {filteredCatalogueShades.length} matching shades
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredCatalogueShades.slice(0, 120).map((item) => {
                const imgUrl = resolveShadeImageUrl(shadeImages, item.shadeCode, item.material.code);
                const exactKey = item.shadeCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                const hasExactUpload = Boolean(shadeImages[exactKey]);
                return (
                  <div
                    key={item.key}
                    className="flex items-center gap-3 p-3 border border-[#E2E5E9] dark:border-slate-800 rounded-lg bg-[#FAFBFD] dark:bg-slate-950"
                  >
                    {imgUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomPhoto({
                            code: item.shadeCode,
                            url: imgUrl,
                            label: `${item.blindFamily} · ${item.material.name}`,
                          })
                        }
                        className="relative group w-14 h-14 rounded-md overflow-hidden border border-[#CBD5E1] shrink-0 bg-white cursor-pointer"
                        title="Click to zoom"
                      >
                        <img
                          src={imgUrl}
                          alt={item.shadeCode}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <ZoomIn className="w-4 h-4 text-white" />
                        </span>
                      </button>
                    ) : (
                      <div
                        className="w-14 h-14 rounded-md border border-[#CBD5E1] shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: item.material.swatchHex }}
                        title="Swatch colour (no photo uploaded yet)"
                      >
                        <ImageIcon className="w-4 h-4 text-white/80 drop-shadow" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs font-bold text-[#11161D] dark:text-white truncate">
                        {item.shadeCode}
                        {(() => {
                          const alias = getShadeAliasInfo(item.shadeCode);
                          if (!alias) return null;
                          const label = [
                            alias.colorName,
                            alias.catalogueCode && alias.catalogueCode !== item.shadeCode
                              ? alias.catalogueCode
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ');
                          return label ? (
                            <span className="ml-1 font-sans font-normal text-[11px] text-[#1D4ED8] dark:text-blue-400">
                              ({label})
                            </span>
                          ) : null;
                        })()}
                      </div>
                      <div className="text-[11px] text-[#525C68] dark:text-slate-400 truncate">
                        {item.blindFamily} · {item.material.name}
                      </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        <label className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>{hasExactUpload ? 'Replace' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              handleUploadSingleShadePhoto(exactKey, e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {hasExactUpload && (
                          <button
                            type="button"
                            onClick={() => handleDeleteShadePhoto(exactKey)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded cursor-pointer"
                            title="Delete photo"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* SECTION 6: DYNAMIC PRODUCTS & COMPONENT BUILDER */}
      {activeSection === 'products' && (
        <AdminProductBuilder
          token={token}
          products={customProducts}
          onProductsChange={(next) => onCustomProductsChange?.(next)}
        />
      )}
      </div>

      {/* ORDER FULFILLMENT DRAWER */}
      {selectedOrder && (() => {
        const matchedDealer = dealers.find((d) => d.uid === selectedOrder.dealerId) || null;
        const dispatchText = trackingNumber
          ? `${dispatchCarrier || t.ordFreightFallback} · ${trackingNumber}`
          : estimatedDispatchDate
            ? `${t.ordEstPrefix} ${estimatedDispatchDate}`
            : undefined;
        return (
        <div className="fixed inset-0 z-[60] flex justify-end bg-[#11161D]/55 backdrop-blur-[1px] print-order-overlay">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-950 h-full flex flex-col border-l border-[#E2E5E9] dark:border-slate-800 shadow-2xl print-order-sheet">
            <div className="border-b border-[#E2E5E9] dark:border-slate-800 bg-white dark:bg-slate-950 no-print shrink-0">
              <div className="px-2 sm:px-6 py-1.5 sm:py-2 bg-[#F8FAFC] dark:bg-slate-900 border-b border-[#E2E5E9] dark:border-slate-800 flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={closeOrderInspector}
                  className="inline-flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-[#11161D] dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-[#ECEEF1] dark:hover:bg-slate-700 border border-[#D4D8DF] dark:border-slate-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{lang === 'gu' ? 'પાછા જાઓ' : 'Back'}</span>
                </button>
                <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto">
                  <button
                    type="button"
                    disabled={loadingItems}
                    onClick={() => {
                      setPrintBlockedNotice(false);
                      triggerOrderPrint(() => setPrintBlockedNotice(true), {
                        jobName: `Proforma ${selectedOrder.orderNumber}`,
                        buildHtml: () =>
                          buildPrintableOrderHtml({
                            order: selectedOrder,
                            items: orderItems,
                            companyName: selectedOrder.dealerCompany,
                            dealerCode: selectedOrder.dealerCode || '',
                            dealer: matchedDealer,
                            buyerOverride: buyerDraft ?? undefined,
                            transportSettings,
                            lang,
                            dispatchLabel: dispatchText,
                            notes: orderNotes,
                          }),
                      });
                    }}
                    title={t.ordPrintBtn}
                    aria-label={t.ordPrintBtn}
                    className="inline-flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium text-[#11161D] bg-white hover:bg-[#ECEEF1] disabled:opacity-50 border border-[#D4D8DF] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t.ordPrintBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={loadingItems}
                    onClick={() => setStickerModalOpen(true)}
                    title="Print Size Stickers (2×12 Pre-Printed Sheet)"
                    className="inline-flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-[#B45309] bg-[#FFFBEB] hover:bg-[#FEF3C7] disabled:opacity-50 border border-[#FDE68A] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Tag className="w-3.5 h-3.5 text-[#D97706]" />
                    <span className="sm:hidden">Stickers</span>
                    <span className="hidden sm:inline">{t.ordPrintStickersBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={loadingItems || downloadingPiFormat !== null}
                    onClick={() => setPiDownloadMenuOpen(true)}
                    title="Download Proforma Invoice (PDF or Excel)"
                    className="inline-flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-50 border border-[#BFDBFE] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="sm:hidden">Download</span>
                    <span className="hidden sm:inline">Download PI</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={closeOrderInspector}
                    aria-label="Close"
                    className="hidden sm:inline-flex p-1.5 text-[#525C68] hover:text-[#11161D] rounded-lg hover:bg-[#ECEEF1] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="px-2.5 sm:px-6 py-1 sm:py-2 flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs min-w-0 truncate">
                  <span className="font-mono font-bold text-[#11161D] dark:text-white shrink-0">
                    {selectedOrder.orderNumber}
                  </span>
                  {typeof selectedOrder.revisionNumber === 'number' &&
                    selectedOrder.revisionNumber > 0 && (
                      <span className="px-1.5 py-0.5 text-[9.5px] font-bold rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#C4B5FD] shrink-0">
                        Rev #{selectedOrder.revisionNumber}
                      </span>
                    )}
                  <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                  <span className="font-medium text-[#334155] dark:text-slate-300 truncate">{selectedOrder.dealerCompany}</span>
                </div>
                <span className="hidden sm:inline text-xs font-semibold text-[#525C68] dark:text-slate-400 shrink-0">
                  {t.admFulfillmentTitle}
                </span>
              </div>
            </div>

            {printBlockedNotice && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2 no-print">
                <span>
                  Preview iframe blocks direct <code>window.print()</code>. Download directly as <strong>PDF</strong> or editable <strong>Excel</strong> below.
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDownloadingPiFormat('pdf');
                      void downloadProformaPdf({
                        order: selectedOrder,
                        items: orderItems,
                        companyName: selectedOrder.dealerCompany,
                        dealerCode: selectedOrder.dealerCode || '',
                        dealer: matchedDealer,
                        buyerOverride: buyerDraft ?? undefined,
                        transportSettings,
                        lang,
                        dispatchLabel: dispatchText,
                        notes: orderNotes,
                      }).finally(() => setDownloadingPiFormat(null));
                    }}
                    className="px-2.5 py-1 font-semibold bg-[#1D4ED8] text-white rounded hover:bg-[#1E40AF] cursor-pointer"
                  >
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDownloadingPiFormat('excel');
                      void downloadProformaExcel({
                        order: selectedOrder,
                        items: orderItems,
                        companyName: selectedOrder.dealerCompany,
                        dealerCode: selectedOrder.dealerCode || '',
                        dealer: matchedDealer,
                        buyerOverride: buyerDraft ?? undefined,
                        transportSettings,
                        lang,
                        dispatchLabel: dispatchText,
                        notes: orderNotes,
                      }).finally(() => setDownloadingPiFormat(null));
                    }}
                    className="px-2.5 py-1 font-semibold bg-[#15803D] text-white rounded hover:bg-[#166534] cursor-pointer"
                  >
                    Download Excel
                  </button>
                </div>
              </div>
            )}

            {piDownloadMenuOpen && (
              <div
                className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
                onClick={() => {
                  if (!downloadingPiFormat) setPiDownloadMenuOpen(false);
                }}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Download Proforma Invoice"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
                >
                  <div className="px-5 py-3.5 bg-[#0F172A] text-white flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold">Download Proforma Invoice (PI)</div>
                      <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                        {selectedOrder.orderNumber} · {selectedOrder.dealerCompany}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPiDownloadMenuOpen(false)}
                      disabled={downloadingPiFormat !== null}
                      aria-label="Close"
                      className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-2.5">
                    <button
                      type="button"
                      disabled={downloadingPiFormat !== null}
                      onClick={() => {
                        setDownloadingPiFormat('pdf');
                        void downloadProformaPdf({
                          order: selectedOrder,
                          items: orderItems,
                          companyName: selectedOrder.dealerCompany,
                          dealerCode: selectedOrder.dealerCode || '',
                          dealer: matchedDealer,
                          buyerOverride: buyerDraft ?? undefined,
                          transportSettings,
                          lang,
                          dispatchLabel: dispatchText,
                          notes: orderNotes,
                        })
                          .then(() => {
                            setPiDownloadMenuOpen(false);
                            showSsgToast({ message: 'PI PDF downloaded', tone: 'success' });
                          })
                          .catch((err) => {
                            showSsgToast({
                              message: err instanceof Error ? err.message : 'PDF download failed',
                              tone: 'warning',
                            });
                          })
                          .finally(() => setDownloadingPiFormat(null));
                      }}
                      className="w-full p-3.5 rounded-xl border-2 border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-60 flex items-center gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[#0F172A]">
                          {downloadingPiFormat === 'pdf' ? 'Generating PDF…' : 'Download as PDF (.pdf)'}
                        </div>
                        <div className="text-[11px] text-[#334155]">
                          Ready-to-send A4 PDF for direct customer PI confirmation
                        </div>
                      </div>
                      <Download className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={downloadingPiFormat !== null}
                      onClick={() => {
                        setDownloadingPiFormat('excel');
                        void downloadProformaExcel({
                          order: selectedOrder,
                          items: orderItems,
                          companyName: selectedOrder.dealerCompany,
                          dealerCode: selectedOrder.dealerCode || '',
                          dealer: matchedDealer,
                          buyerOverride: buyerDraft ?? undefined,
                          transportSettings,
                          lang,
                          dispatchLabel: dispatchText,
                          notes: orderNotes,
                        })
                          .then(() => {
                            setPiDownloadMenuOpen(false);
                            showSsgToast({ message: 'PI Excel (.xlsx) downloaded', tone: 'success' });
                          })
                          .catch((err) => {
                            showSsgToast({
                              message: err instanceof Error ? err.message : 'Excel download failed',
                              tone: 'warning',
                            });
                          })
                          .finally(() => setDownloadingPiFormat(null));
                      }}
                      className="w-full p-3.5 rounded-xl border-2 border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] disabled:opacity-60 flex items-center gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-lg bg-[#15803D] text-white flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[#0F172A]">
                          {downloadingPiFormat === 'excel' ? 'Generating Excel…' : 'Download as Excel (.xlsx)'}
                        </div>
                        <div className="text-[11px] text-[#334155]">
                          Editable sheet with auto-calculating formulas for corrections
                        </div>
                      </div>
                      <Download className="w-4 h-4 text-[#15803D] shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={downloadingPiFormat !== null}
                      onClick={() => {
                        setDownloadingPiFormat('html');
                        void downloadPrintableOrderHtml({
                          order: selectedOrder,
                          items: orderItems,
                          companyName: selectedOrder.dealerCompany,
                          dealerCode: selectedOrder.dealerCode || '',
                          dealer: matchedDealer,
                          buyerOverride: buyerDraft ?? undefined,
                          transportSettings,
                          lang,
                          dispatchLabel: dispatchText,
                          notes: orderNotes,
                        })
                          .then(() => {
                            setPiDownloadMenuOpen(false);
                          })
                          .finally(() => setDownloadingPiFormat(null));
                      }}
                      className="w-full px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-[#475569] dark:text-slate-200 flex items-center justify-between cursor-pointer"
                    >
                      <span>Browser Print File (.html)</span>
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2 sm:p-6 space-y-4 sm:space-y-6 print-order-scroll">
              {loadError && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C] no-print flex items-center justify-between gap-2">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={() => setLoadError('')}
                    className="text-[#991B1B] underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {loadingItems ? (
                <div className="bg-[#F8FAFC] border border-[#E2E6ED] rounded-xl py-10 px-4 flex flex-col items-center justify-center gap-3">
                  <TiltedOrbitLoader size={56} tone="dark" label="Loading order sheet..." />
                </div>
              ) : (
                <ProformaInvoiceSheet
                  order={selectedOrder}
                  items={orderItems}
                  dealer={matchedDealer}
                  buyerOverride={buyerDraft ?? undefined}
                  onBuyerChange={setBuyerDraft}
                  transportSettings={transportSettings}
                  dispatchLabel={dispatchText}
                  notes={orderNotes}
                  discountPercentInput={quoteDiscountPercent}
                  onDiscountPercentInputChange={(v) => {
                    setQuoteDiscountPercent(v);
                    if (discountApplyStatus !== 'applying') {
                      setDiscountApplyStatus('idle');
                      setDiscountApplyError('');
                    }
                  }}
                  onApplyDiscount={(pct) => void handleApplyDiscountToPi(pct)}
                  applyingDiscount={sendingQuote}
                  discountApplyStatus={discountApplyStatus}
                  discountApplyError={discountApplyError}
                />
              )}

              {/* CUSTOM ARTWORK, DESIGN LINKS & HANDWRITTEN PHOTO ATTACHMENT */}
              {(() => {
                const designLinkItems = orderItems.filter((i) => Boolean(getSafeExternalUrl(i.customDesignLink)));
                const hasPhotoSection = Boolean(selectedOrder.hasAttachmentPhoto || orderAttachment);
                if (!hasPhotoSection && designLinkItems.length === 0) return null;

                const isArtwork = isCustomArtworkOrder(orderItems, orderAttachment?.fileName);
                const shareText = buildDesignDeptShareText(selectedOrder, orderItems);
                const waTarget = parseDesignDeptWhatsAppTarget(designDeptWaRaw);
                const whatsAppHref = buildWhatsAppShareHref(shareText, waTarget);

                return (
                  <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 space-y-4 no-print">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isArtwork ? (
                          <ImageIcon className="w-4 h-4 text-[#B45309]" />
                        ) : (
                          <Camera className="w-4 h-4 text-[#B45309]" />
                        )}
                        <h3 className="text-sm font-bold text-[#92400E]">
                          {isArtwork
                            ? 'Custom Artwork Photo & Design Links'
                            : 'Customer Handwritten Order Photo'}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isArtwork && (
                          <button
                            type="button"
                            onClick={() => {
                              setDesignDeptWaDraft(designDeptWaRaw);
                              setDesignDeptConfigError('');
                              setShowDesignDeptConfig((v) => !v);
                            }}
                            className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full border cursor-pointer ${
                              waTarget
                                ? 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]'
                                : 'bg-white text-[#1D4ED8] border-[#93C5FD] hover:bg-[#EFF6FF]'
                            }`}
                          >
                            {waTarget
                              ? `${waTarget.label} ✓ (Change)`
                              : '+ Set Design Group / No.'}
                          </button>
                        )}
                        {hasPhotoSection && (
                          <span
                            className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full border ${
                              selectedOrder.attachmentStatus === 'confirmed'
                                ? 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                                : selectedOrder.attachmentStatus === 'unclear'
                                  ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                                  : 'bg-white text-[#92400E] border-[#FDE68A]'
                            }`}
                          >
                            {selectedOrder.attachmentStatus === 'confirmed'
                              ? 'Verified OK'
                              : selectedOrder.attachmentStatus === 'unclear'
                                ? 'Clarification Requested'
                                : 'Pending Review'}
                          </span>
                        )}
                      </div>
                    </div>

                    {showDesignDeptConfig && (
                      <div className="p-3 bg-white border border-[#93C5FD] rounded-lg space-y-2">
                        <div className="text-xs font-bold text-[#1E3A8A]">
                          Design Department WhatsApp Group Link ya Number save karein
                        </div>
                        <p className="text-[11px] text-[#475569]">
                          Group ke liye WhatsApp Group Invite Link (<span className="font-mono">https://chat.whatsapp.com/...</span>) dalein, ya direct designer ka 10-digit WhatsApp number dalein. Number save karne par <span className="font-semibold">PI No / Size / Pelmet</span> text chat me apne-aap type hokar khulega.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={designDeptWaDraft}
                            onChange={(e) => {
                              setDesignDeptWaDraft(e.target.value);
                              setDesignDeptConfigError('');
                            }}
                            placeholder="https://chat.whatsapp.com/... ya 9876543210"
                            className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleSaveDesignDeptWa}
                              className="px-3 py-1.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                            >
                              Save
                            </button>
                            {designDeptWaRaw && (
                              <button
                                type="button"
                                onClick={() => {
                                  saveDesignDeptWhatsApp('');
                                  setDesignDeptWaRaw('');
                                  setDesignDeptWaDraft('');
                                  setDesignDeptConfigError('');
                                  setShowDesignDeptConfig(false);
                                }}
                                className="px-2.5 py-1.5 text-xs font-bold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowDesignDeptConfig(false)}
                              className="px-2.5 py-1.5 text-xs font-bold text-[#475569] bg-[#F1F5F9] rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                        {designDeptConfigError && (
                          <p className="text-[11px] font-semibold text-[#B91C1C]">
                            {designDeptConfigError}
                          </p>
                        )}
                      </div>
                    )}

                    {designDeptSavedFlash && (
                      <div className="p-2 text-[11px] font-semibold bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] rounded-lg">
                        Design Department WhatsApp saved!
                      </div>
                    )}

                    {/* Photo preview + Download / Share to Design Dept */}
                    {hasPhotoSection && (
                      loadingAttachment ? (
                        <div className="h-24 bg-white/80 border border-[#E2E6ED] rounded-lg flex items-center justify-center">
                          <ElasticDots tone="blue" label="Loading photo..." />
                        </div>
                      ) : orderAttachment?.imageDataUrl ? (() => {
                        const attMeta = getAttachmentFileMeta(orderAttachment.imageDataUrl, orderAttachment.fileName);
                        return (
                          <div className="flex flex-col sm:flex-row items-start gap-4">
                            {attMeta.isImage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomPhoto({
                                    code: `${selectedOrder.orderNumber} · ${isArtwork ? 'Custom Artwork' : 'Handwritten Sheet'}`,
                                    url: orderAttachment.imageDataUrl,
                                    label: orderAttachment.fileName,
                                  })
                                }
                                className="relative group w-36 h-36 rounded-lg overflow-hidden border-2 border-[#CBD5E1] bg-white shrink-0 cursor-pointer"
                              >
                                <img
                                  src={orderAttachment.imageDataUrl}
                                  alt={isArtwork ? 'Custom blind artwork preview' : 'Customer handwritten measurement sheet'}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <ZoomIn className="w-5 h-5 text-white" />
                                </span>
                              </button>
                            ) : (
                              <div className="w-36 h-36 rounded-lg border-2 border-[#BFDBFE] bg-[#EFF6FF] flex flex-col items-center justify-center p-2 text-center shrink-0">
                                <FileText className="w-10 h-10 text-[#1D4ED8]" />
                                <span className="mt-1.5 text-sm font-extrabold text-[#1E3A8A] tracking-wider uppercase">
                                  {attMeta.badgeLabel}
                                </span>
                                <span className="mt-0.5 text-[10px] font-mono text-[#334155]">
                                  {attMeta.sizeKb} KB
                                </span>
                              </div>
                            )}

                            <div className="flex-1 w-full space-y-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadDataUrlFile(
                                      orderAttachment.imageDataUrl,
                                      orderAttachment.fileName || `${selectedOrder.orderNumber}-artwork.${attMeta.ext}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{attMeta.isImage ? 'Download Photo' : `Download ${attMeta.badgeLabel} File`}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSendOnWhatsApp(whatsAppHref)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>
                                    {waTarget?.kind === 'group'
                                      ? 'Share to Design Group'
                                      : 'Share to Design Dept'}
                                  </span>
                                </button>
                              </div>

                            {isArtwork && (
                              <div className="p-2.5 bg-white border border-[#FCD34D] rounded-lg flex items-start justify-between gap-2">
                                <pre className="text-[11px] font-mono text-[#0F172A] whitespace-pre-wrap leading-relaxed m-0">
                                  {shareText}
                                </pre>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyArtworkText('caption-preview', shareText)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-[#F8FAFC] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded-md shrink-0 cursor-pointer"
                                >
                                  {copiedArtworkKey === 'caption-preview' ? (
                                    <>
                                      <Check className="w-3 h-3 text-[#15803D]" />
                                      <span className="text-[#15803D]">Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy Text</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {orderAttachment.fileName && (
                              <p className="text-[11px] font-mono text-[#78350F] break-all">
                                File: {orderAttachment.fileName}
                              </p>
                            )}

                            {shareFeedback && (
                              <div className="p-2.5 text-[11px] font-semibold bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] rounded-lg flex flex-wrap items-center justify-between gap-2">
                                <span>{shareFeedback}</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyArtworkText('caption-copy', shareText)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-md cursor-pointer"
                                  >
                                    {copiedArtworkKey === 'caption-copy' ? (
                                      <>
                                        <Check className="w-3 h-3 text-[#15803D]" />
                                        <span className="text-[#15803D]">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>Copy Text</span>
                                      </>
                                    )}
                                  </button>
                                  <a
                                    href={whatsAppHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-md"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    <span>Open WhatsApp</span>
                                  </a>
                                </div>
                              </div>
                            )}

                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                <label className="text-xs font-bold text-[#0F172A]">
                                  Note to Customer (if photo is unclear)
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAttachmentNote(
                                      'Photo clear nahi hai — kripya Excel template me sizes dalein ya saaf photo dobara bhejein.'
                                    )
                                  }
                                  className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                                >
                                  Use Unclear Photo Preset
                                </button>
                              </div>
                              <input
                                type="text"
                                maxLength={300}
                                value={attachmentNote}
                                onChange={(e) => setAttachmentNote(e.target.value)}
                                placeholder="Optional verification or clarification message..."
                                className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8DF] rounded-lg"
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={reviewingAttachment}
                                onClick={() => void handleReviewOrderAttachment('confirmed')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Confirm Sizes OK</span>
                              </button>
                              <button
                                type="button"
                                disabled={reviewingAttachment}
                                onClick={() => void handleReviewOrderAttachment('unclear')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#B91C1C] bg-white hover:bg-[#FEF2F2] border border-[#FECACA] disabled:opacity-50 rounded-lg cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Ask for Clear Photo / Excel</span>
                              </button>
                            </div>
                            </div>
                          </div>
                        );
                      })() : artworkFiles.length === 0 ? (
                        <p className="text-xs text-[#92400E]">
                          Photo attachment metadata present, unable to load image preview.
                        </p>
                      ) : null
                    )}

                    {/* Full-Resolution Uploaded Artwork Files (up to 50 MB/file, auto-compressed after 30 days) */}
                    {artworkFiles.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-[#FDE68A]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#92400E]">
                            <FileText className="w-3.5 h-3.5" />
                            <span>Full-Quality Uploaded Files ({artworkFiles.length})</span>
                          </span>
                          <span className="text-[10px] font-medium text-[#78350F]">
                            Max 50 MB/file · Auto-compressed after 30 days
                          </span>
                        </div>
                        <div className="space-y-2">
                          {artworkFiles.map((af) => (
                            <div
                              key={af.id}
                              className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-white border border-[#FDE68A] rounded-lg text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shrink-0">
                                  {af.ext}
                                </span>
                                <span className="font-mono font-semibold text-[#0F172A] truncate max-w-[260px]">
                                  {af.fileName}
                                </span>
                                {af.isGzipped ? (
                                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] rounded shrink-0">
                                    Compressed {formatFileSizeBytes(af.storedSizeBytes)} (Orig {formatFileSizeBytes(af.originalSizeBytes)})
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-mono text-[#475569] shrink-0">
                                    {formatFileSizeBytes(af.originalSizeBytes)} · Original
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void downloadOrderArtworkFile(af, token).catch((err) =>
                                      setShareFeedback(err instanceof Error ? err.message : 'Download failed.')
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-[#F8FAFC] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded-md cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Download</span>
                                </button>
                                {!af.isGzipped && (
                                  <button
                                    type="button"
                                    disabled={compressingFileId === af.id}
                                    onClick={() => {
                                      setCompressingFileId(af.id);
                                      void compressOrderArtworkFileNow(selectedOrder.id, af.id, token)
                                        .then((updated) => {
                                          setArtworkFiles((prev) =>
                                            prev.map((x) => (x.id === updated.id ? updated : x))
                                          );
                                          setShareFeedback(
                                            `Compressed ${updated.fileName}: ${formatFileSizeBytes(updated.originalSizeBytes)} → ${formatFileSizeBytes(updated.storedSizeBytes)}`
                                          );
                                        })
                                        .catch((err) =>
                                          setShareFeedback(err instanceof Error ? err.message : 'Compression failed.')
                                        )
                                        .finally(() => setCompressingFileId(null));
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-md cursor-pointer disabled:opacity-50"
                                  >
                                    <span>{compressingFileId === af.id ? 'Compressing...' : 'Compress'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* High-res Artwork Links per line item */}
                    {designLinkItems.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-[#FDE68A]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#92400E]">
                            <Link2 className="w-3.5 h-3.5" />
                            <span>High-Res Design Links ({designLinkItems.length})</span>
                          </span>
                          {!hasPhotoSection && (
                            <a
                              href={whatsAppHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Share All on WhatsApp</span>
                            </a>
                          )}
                        </div>
                        <div className="space-y-2">
                          {designLinkItems.map((item, idx) => {
                            const safeUrl = getSafeExternalUrl(item.customDesignLink);
                            if (!safeUrl) return null;
                            const copyKey = `link-${item.id || idx}`;
                            const itemWaText = buildDesignDeptItemShareText(
                              selectedOrder,
                              item,
                              safeUrl
                            );
                            return (
                              <div
                                key={item.id || idx}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-white border border-[#FCD34D] rounded-lg"
                              >
                                <div className="min-w-0">
                                  <div className="text-[11px] font-bold text-[#0F172A]">
                                    {item.roomTag ? `${item.roomTag} · ` : ''}
                                    {item.productName || item.materialName || 'Customized Blind'} ({item.widthInches}" × {item.heightInches}" · Qty {item.quantity})
                                  </div>
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs font-mono text-[#1D4ED8] hover:underline break-all"
                                  >
                                    {safeUrl}
                                  </a>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-md"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>Open</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyArtworkText(copyKey, safeUrl)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0F172A] bg-[#F8FAFC] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded-md cursor-pointer"
                                  >
                                    {copiedArtworkKey === copyKey ? (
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
                                  <a
                                    href={buildWhatsAppShareHref(itemWaText, waTarget)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-md"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    <span>WhatsApp</span>
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ADDITIONAL DISCOUNT & CUSTOMER QUOTATION OFFER */}
              {(() => {
                const quoteSummary = aggregateOrderGst(
                  orderItems.map((i) => ({
                    shadeType: i.shadeType,
                    controlSide: i.controlSide as 'Left' | 'Right' | 'Motorized',
                    unitWholesalePrice: i.unitWholesalePrice,
                    quantity: i.quantity,
                    lineTotal: i.lineTotal,
                    blindGstRate: i.blindGstRate,
                    motorUnitPrice: i.motorUnitPrice,
                  })),
                  {
                    gstSlab: selectedOrder.gstSlab ?? matchedDealer?.gstSlab,
                    additionalDiscountPercent: quoteDiscountPercent,
                  }
                );
                const effectiveSqFt =
                  typeof selectedOrder.totalSqFt === 'number' && selectedOrder.totalSqFt > 0
                    ? selectedOrder.totalSqFt
                    : orderItems.reduce(
                        (sum, i) => sum + (i.areaSqFt || 0) * (i.quantity || 1),
                        0
                      );
                const isSqFtEligible = effectiveSqFt >= 500;
                return (
                  <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-4 space-y-3 no-print">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#1E3A8A]">
                            Additional Discount &amp; Quotation Confirmation
                          </h3>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded-full border ${
                              isSqFtEligible
                                ? 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]'
                                : 'bg-white text-[#475569] border-[#CBD5E1]'
                            }`}
                          >
                            {effectiveSqFt.toFixed(2)} sq.ft{isSqFtEligible ? ' · 500+ Eligible' : ' (< 500 sq.ft)'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#1D4ED8] mt-0.5">
                          Offer extra discount on large orders (500+ sq.ft.) and send final quote for customer acceptance before production.
                        </p>
                      </div>
                      {selectedOrder.quoteStatus && selectedOrder.quoteStatus !== 'none' && (
                        <span
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-full border ${
                            selectedOrder.quoteStatus === 'accepted'
                              ? 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                              : selectedOrder.quoteStatus === 'rejected'
                                ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                                : 'bg-white text-[#1D4ED8] border-[#93C5FD]'
                          }`}
                        >
                          {selectedOrder.quoteStatus === 'pending_customer'
                            ? 'Awaiting Customer Acceptance'
                            : selectedOrder.quoteStatus === 'accepted'
                              ? 'Customer Accepted — Ready'
                              : 'Customer Declined Quote'}
                        </span>
                      )}
                    </div>

                    {typeof selectedOrder.requestedAdditionalDiscountPercent === 'number' &&
                      selectedOrder.requestedAdditionalDiscountPercent > 0 && (
                        <div className="p-3 rounded-lg bg-[#FFFBEB] border-2 border-[#F59E0B] text-xs text-[#78350F] flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold uppercase tracking-wide text-[10px] text-[#B45309] block">
                              Customer Requested Extra Discount
                            </span>
                            <span className="text-sm font-mono font-extrabold text-[#92400E]">
                              +{selectedOrder.requestedAdditionalDiscountPercent}% Additional Discount
                            </span>
                            {selectedOrder.requestedAdditionalDiscountNote ? (
                              <span className="block mt-0.5 italic text-[#78350F]">
                                &ldquo;{selectedOrder.requestedAdditionalDiscountNote}&rdquo;
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setQuoteDiscountPercent(selectedOrder.requestedAdditionalDiscountPercent || 0)
                            }
                            className="px-2.5 py-1 text-[11px] font-bold bg-[#F59E0B] hover:bg-[#D97706] text-white rounded-md cursor-pointer"
                          >
                            Apply {selectedOrder.requestedAdditionalDiscountPercent}%
                          </button>
                        </div>
                      )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-bold text-[#0F172A] mb-1">
                          Additional Discount % (0–90)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={90}
                            step={0.5}
                            value={quoteDiscountPercent}
                            onChange={(e) =>
                              setQuoteDiscountPercent(
                                Math.max(0, Math.min(90, parseFloat(e.target.value) || 0))
                              )
                            }
                            className="w-24 px-2.5 py-2 text-sm font-mono font-bold bg-white border border-[#93C5FD] rounded-lg"
                          />
                          {[0, 2, 3, 5].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setQuoteDiscountPercent(pct)}
                              className={`px-2 py-1.5 text-[11px] font-mono font-bold rounded border cursor-pointer ${
                                quoteDiscountPercent === pct
                                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                  : 'bg-white text-[#0F172A] border-[#CBD5E1]'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="sm:col-span-5">
                        <label className="block text-xs font-bold text-[#0F172A] mb-1">
                          Quotation Note to Customer
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={quoteMessage}
                          onChange={(e) => setQuoteMessage(e.target.value)}
                          placeholder="e.g. Special 3% extra discount approved for this bulk order."
                          className="w-full px-3 py-2 text-xs bg-white border border-[#93C5FD] rounded-lg"
                        />
                      </div>

                      <div className="sm:col-span-3 flex flex-col gap-1.5">
                        <button
                          type="button"
                          disabled={sendingQuote || loadingItems}
                          onClick={() => void handleApplyDiscountToPi()}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer shadow-sm"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{sendingQuote ? 'Applying...' : 'Apply Discount to PI'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={sendingQuote || loadingItems}
                          onClick={() => void handleSendOrderQuote()}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg cursor-pointer shadow-sm"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingQuote ? 'Sending...' : 'Send Quote to Portal'}</span>
                        </button>
                        {(() => {
                          const rawPhone = matchedDealer?.phone || (matchedDealer?.authorizedPhones && matchedDealer.authorizedPhones[0]?.phone) || '';
                          const cleanDigits = rawPhone.replace(/\D/g, '');
                          const waPhone = cleanDigits ? (cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits) : '';
                          const revisedTotal = orderItems.length > 0
                            ? quoteSummary.grandTotal
                            : Math.max(0, (selectedOrder.grandTotal ?? selectedOrder.wholesaleTotal) * (1 - quoteDiscountPercent / 100));
                          const waText =
                            `*SSG WINDOW BLINDS - QUOTATION UPDATE*\n` +
                            `----------------------------------------\n` +
                            `Dear *${matchedDealer?.companyName || selectedOrder.dealerCompany || 'Valued Partner'}*,\n\n` +
                            `We have reviewed your Order *#${selectedOrder.orderNumber || selectedOrder.id.slice(0, 8)}* and approved an additional *${quoteDiscountPercent}% Special Discount*.\n\n` +
                            `📦 Order: #${selectedOrder.orderNumber || selectedOrder.id.slice(0, 8)}\n` +
                            `🏷️ Extra Discount: *${quoteDiscountPercent}%*\n` +
                            `💰 Revised Grand Total: *₹${Math.round(revisedTotal).toLocaleString('en-IN')}*\n` +
                            (quoteMessage.trim() ? `📝 Note: _${quoteMessage.trim()}_\n` : '') +
                            `\nPlease check your SSG Dealer Portal to *Accept Quote & Confirm Order* for instant manufacturing.\n\n` +
                            `Best regards,\n*SSG Window Blinds*`;
                          return (
                            <div className="flex flex-col gap-1 w-full">
                              {waPhone ? (
                                <>
                                  <a
                                    href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg cursor-pointer transition-colors shadow-2xs"
                                    title={`Direct chat with customer (+91 ${cleanDigits.slice(-10)})`}
                                  >
                                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>WhatsApp to Customer (+91 {cleanDigits.slice(-10)})</span>
                                  </a>
                                  <a
                                    href={`https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full text-center text-[10px] font-semibold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                                    title="Open WhatsApp contact picker to choose any contact or group"
                                  >
                                    or choose any other contact / group
                                  </a>
                                </>
                              ) : (
                                <a
                                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg cursor-pointer transition-colors shadow-2xs"
                                  title="Open WhatsApp contact picker to choose any contact or group"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Share on WhatsApp (Choose Contact)</span>
                                </a>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#BFDBFE] text-xs">
                      <div className="flex flex-wrap items-center gap-4 text-[#1E3A8A]">
                        <span>
                          Base Subtotal: <strong className="font-mono">{formatCurrency(selectedOrder.wholesaleTotal)}</strong>
                        </span>
                        {quoteSummary.additionalDiscountAmount > 0 && (
                          <span className="text-[#15803D]">
                            Extra Discount (-{quoteDiscountPercent}%):{' '}
                            <strong className="font-mono">-{formatCurrency(quoteSummary.additionalDiscountAmount)}</strong>
                          </span>
                        )}
                        {orderItems.length > 0 && quoteSummary.shortAndExcess !== 0 && (
                          <span>
                            Short &amp; Excess:{' '}
                            <strong className="font-mono">
                              {quoteSummary.shortAndExcess > 0
                                ? `+${formatCurrency(quoteSummary.shortAndExcess)}`
                                : `-${formatCurrency(Math.abs(quoteSummary.shortAndExcess))}`}
                            </strong>
                          </span>
                        )}
                        <span>
                          Revised Grand Total (incl. GST):{' '}
                          <strong className="font-mono text-sm text-[#0F172A]">
                            {formatWholeCurrency(
                              orderItems.length > 0
                                ? quoteSummary.grandTotal
                                : Math.round(Math.max(0, (selectedOrder.grandTotal ?? selectedOrder.wholesaleTotal) * (1 - quoteDiscountPercent / 100)))
                            )}
                          </strong>
                        </span>
                      </div>
                      {quoteSentFlash && (
                        <span className="inline-flex items-center gap-1 font-bold text-[#15803D]">
                          <Check className="w-3.5 h-3.5" />
                          Updated on PI &amp; synced!
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              <form
                id="admin-order-update-form"
                onSubmit={handleSaveOrderUpdate}
                className="space-y-4 pt-5 border-t border-[#E2E5E9] dark:border-slate-800 no-print"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admStatusLabel}
                    </label>
                    <select
                      value={nextStatus}
                      onChange={(e) => handleNextStatusSelect(e.target.value as OrderStatus)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    >
                      {(['submitted', 'in_production', 'quality_check', 'dispatched', 'delivered', 'cancelled'] as const).map(
                        (st) => (
                          <option key={st} value={st}>
                            {lang === 'gu' ? ORDER_STATUS_META[st].labelGu : ORDER_STATUS_META[st].label}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admEstDispatchDate}
                    </label>
                    <input
                      type="date"
                      value={estimatedDispatchDate}
                      onChange={(e) => setEstimatedDispatchDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admFreightCarrier}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={dispatchCarrier}
                      onChange={(e) => setDispatchCarrier(e.target.value)}
                      placeholder={t.admFreightCarrierPlaceholder}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admTrackingLrLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder={t.admTrackingLrPlaceholder}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admCrateCount}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={crateCount}
                      onChange={(e) => setCrateCount(parseInt(e.target.value, 10) || 0)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                {/* Per-PI Courier Charge Override */}
                <div className="rounded-lg border border-[#CBD5E1] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-[#11161D] dark:text-slate-200">
                      Courier Charge for this PI (₹)
                    </label>
                    {orderCourierChargeInput.trim() !== '' && (
                      <button
                        type="button"
                        onClick={() => setOrderCourierChargeInput('')}
                        className="text-[11px] font-semibold text-[#1D4ED8] dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Reset to Auto
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step="1"
                      value={orderCourierChargeInput}
                      onChange={(e) => setOrderCourierChargeInput(e.target.value)}
                      placeholder="Auto (leave blank)"
                      className="w-44 px-3 py-2 text-sm font-mono font-bold tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <span className="text-[11px] font-medium text-[#475569] dark:text-slate-400">
                      {orderCourierChargeInput.trim() !== ''
                        ? `₹${orderCourierChargeInput.trim()} will be added to this PI's Total Payment on Save.`
                        : typeof matchedDealer?.defaultCourierCharge === 'number'
                          ? `Using customer default: ${
                              matchedDealer.defaultCourierCharge > 0
                                ? formatCurrency(matchedDealer.defaultCourierCharge)
                                : 'Free (₹0)'
                            }`
                          : 'Using automatic weight/region calculation. Enter 0 for Free.'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admInternalNotes}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                {/* Ultra-Compact Dispatch Proof Photo (Auto-notifies Customer) */}
                <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-lg space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Camera className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <div>
                        <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                          Dispatch Proof Photo (Auto-Compressed ~50 KB)
                        </p>
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-400">
                          Photo upload karte hi customer ko notification + photo chala jayega.
                        </p>
                      </div>
                    </div>
                    <label
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer ${
                        uploadingDispatchPhoto ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {uploadingDispatchPhoto
                          ? 'Compressing…'
                          : dispatchPhoto?.imageDataUrl
                            ? 'Replace Photo'
                            : 'Upload Dispatch Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          void handleUploadDispatchPhoto(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <input
                    type="text"
                    maxLength={240}
                    value={dispatchPhotoNote}
                    onChange={(e) => setDispatchPhotoNote(e.target.value)}
                    placeholder="Optional short note (e.g. 2 boxes packed via Porter)"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 dark:text-slate-100 border border-emerald-200 dark:border-emerald-800 rounded-lg focus:outline-none focus:border-emerald-500"
                  />

                  {dispatchPhotoError && (
                    <p className="text-xs font-semibold text-red-700 dark:text-red-400">{dispatchPhotoError}</p>
                  )}
                  {dispatchPhotoFlash && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      <Check className="w-3.5 h-3.5" />
                      Dispatch photo saved &amp; customer notified!
                    </p>
                  )}

                  {loadingDispatchPhoto ? (
                    <div className="h-20 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-lg flex items-center justify-center">
                      <ElasticDots tone="emerald" label="Loading dispatch photo..." />
                    </div>
                  ) : dispatchPhoto?.imageDataUrl ? (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setZoomPhoto({
                            code: `${selectedOrder.orderNumber} · DISPATCH`,
                            url: dispatchPhoto.imageDataUrl,
                            label: dispatchPhoto.note || dispatchPhoto.fileName,
                          })
                        }
                        className="relative group cursor-zoom-in"
                        title="Tap to zoom"
                      >
                        <img
                          src={dispatchPhoto.imageDataUrl}
                          alt="Dispatch proof"
                          className="h-24 w-24 rounded-lg border-2 border-white shadow object-cover bg-white"
                        />
                        <span className="absolute inset-0 rounded-lg bg-black/0 group-hover:bg-black/25 flex items-center justify-center transition-colors">
                          <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" />
                        </span>
                      </button>
                      <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                        <p className="font-mono font-bold">
                          {Math.max(1, Math.round((dispatchPhoto.imageDataUrl.length * 3) / 4 / 1024))} KB
                          <span className="font-sans font-medium text-emerald-700 dark:text-emerald-400 ml-1.5">
                            (Ultra-compact WebP)
                          </span>
                        </p>
                        {dispatchPhoto.note && (
                          <p className="text-emerald-800 dark:text-emerald-300">{dispatchPhoto.note}</p>
                        )}
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          Updated: {formatTimestamp(dispatchPhoto.updatedAt)}
                        </p>
                        <button
                          type="button"
                          disabled={uploadingDispatchPhoto}
                          onClick={() => void handleRemoveDispatchPhoto()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="p-4 bg-[#F6F7F8] dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-lg space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#11161D] dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyClient}
                      onChange={(e) => setNotifyClient(e.target.checked)}
                      className="rounded border-[#D4D8DF]"
                    />
                    <BellRing className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400" />
                    <span>{t.admNotifyClient(selectedOrder.dealerCompany)}</span>
                  </label>
                  {notifyClient && (
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={notificationMessage}
                      onChange={(e) => setNotificationMessage(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  )}
                </div>
              </form>
            </div>

            <div className="shrink-0 px-2.5 sm:px-6 py-2 sm:py-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 flex items-center justify-between gap-2 no-print">
              {orderSavedFlash ? (
                <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-[#15803D] dark:text-emerald-400 truncate">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.admSavedNotified}</span>
                </span>
              ) : (
                <span className="text-[11px] sm:text-xs font-medium text-[#475569] dark:text-slate-400 shrink-0">
                  Total:{' '}
                  <strong className="font-mono font-bold text-[#0F172A] dark:text-white tabular-nums">
                    {formatWholeCurrency(selectedOrder.grandTotal ?? selectedOrder.wholesaleTotal)}
                  </strong>
                </span>
              )}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {selectedOrder.status === 'submitted' && (
                  <button
                    type="button"
                    disabled={savingOrder}
                    onClick={handleAcceptOrderIntoProduction}
                    className="px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl transition-all cursor-pointer shadow-sm whitespace-nowrap active:scale-[0.98]"
                  >
                    ✓ Accept
                  </button>
                )}
                <button
                  type="submit"
                  form="admin-order-update-form"
                  disabled={savingOrder}
                  className="px-3 sm:px-5 py-2 text-[11px] sm:text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-all cursor-pointer shadow-sm whitespace-nowrap active:scale-[0.98]"
                >
                  <span className="sm:hidden">{savingOrder ? t.admSaving : 'Save & Notify'}</span>
                  <span className="hidden sm:inline">{savingOrder ? t.admSaving : t.admSaveNotifyBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* DEALER TERMS & PASSWORD RESET MODAL */}
      {editingDealer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#11161D]/45 backdrop-blur-[1px]">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs font-mono text-[#1D4ED8] dark:text-blue-400 font-semibold">
                  {t.codePrefix}: {editingDealer.dealerCode}
                </p>
                <h2 className="text-base font-semibold text-[#11161D] dark:text-white">
                  {editingDealer.companyName}
                </h2>
                <p className="text-xs text-[#525C68] dark:text-slate-400">{t.admEditTermsTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDealer(null)}
                className="p-1.5 text-[#525C68] dark:text-slate-400 hover:text-[#11161D] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDealerTerms} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                  {t.admColAccountStatus}
                </label>
                <select
                  value={dealerStatus}
                  onChange={(e) => setDealerStatus(e.target.value as AccountStatus)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                >
                  {(['approved', 'review', 'suspended'] as const).map((st) => (
                    <option key={st} value={st}>
                      {lang === 'gu' ? ACCOUNT_STATUS_META[st].labelGu : ACCOUNT_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admTradeTier}
                  </label>
                  <select
                    value={dealerTier}
                    onChange={(e) => setDealerTier(e.target.value as DealerTier)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  >
                    <option value="Trade Standard">Trade Standard</option>
                    <option value="Trade Preferred">Trade Preferred</option>
                    <option value="Commercial Partner">Commercial Partner</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admDiscountFieldLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    step={0.5}
                    value={dealerDiscountPercent}
                    onChange={(e) => setDealerDiscountPercent(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    GST Slab (Cash 9% / Billing 18% / Auto)
                  </label>
                  <select
                    value={dealerGstSlab}
                    onChange={(e) => setDealerGstSlab(e.target.value as GstSlab)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  >
                    <option value="9">9% Cash Billing</option>
                    <option value="18">18% GST Billing</option>
                    <option value="auto">Auto GST (5% / 18%)</option>
                    <option value="5">5% Fixed GST</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    Default Courier Charge (₹)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step="1"
                      value={dealerCourierChargeInput}
                      onChange={(e) => setDealerCourierChargeInput(e.target.value)}
                      placeholder="Auto (blank)"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                    />
                    {dealerCourierChargeInput.trim() !== '' && (
                      <button
                        type="button"
                        onClick={() => setDealerCourierChargeInput('')}
                        className="px-2 py-2 text-[11px] font-semibold text-[#1D4ED8] dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-[#525C68] dark:text-slate-400 mt-0.5">
                    Added on all PIs for this customer (0 = Free, blank = Auto).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    GST Number / Details
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={dealerGstNo}
                    onChange={(e) => setDealerGstNo(e.target.value.toUpperCase())}
                    placeholder="24AABCU9603R1ZM"
                    className="w-full px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    Delivery Address
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={dealerAddress}
                    onChange={(e) => setDealerAddress(e.target.value)}
                    placeholder="Business / warehouse address"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[50, 45, 40].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setDealerDiscountPercent(pct)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded border cursor-pointer ${
                      dealerDiscountPercent === pct
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#F6F7F8] dark:bg-slate-800 text-[#11161D] dark:text-slate-200 border-[#D4D8DF] dark:border-slate-700 hover:border-[#1D4ED8]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <span className="text-[11px] text-[#525C68] dark:text-slate-400 ml-1">{t.admDiscountRuleHint}</span>
              </div>

              <CatalogAccessSelector
                useAllCatalogs={dealerUseAllCatalogs}
                selectedIds={dealerAllowedCatalogs}
                customProducts={customProducts}
                onChangeMode={setDealerUseAllCatalogs}
                onChangeSelectedIds={setDealerAllowedCatalogs}
              />

              {dealerFormError && (
                <p className="text-xs font-medium text-[#B91C1C]">{dealerFormError}</p>
              )}

              <div className="pt-3 border-t border-[#E2E5E9] dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingDealer(null)}
                  className="px-4 py-2 text-xs font-medium text-[#525C68] dark:text-slate-400 hover:text-[#11161D] dark:hover:text-white cursor-pointer"
                >
                  {t.admCancel}
                </button>
                <button
                  type="submit"
                  disabled={savingDealer}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#11161D] dark:bg-blue-600 hover:bg-[#1E2631] dark:hover:bg-blue-500 rounded-lg cursor-pointer"
                >
                  {savingDealer ? t.admSaving : t.admSaveTermsBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE NEW CUSTOMER UNIQUE CODE MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#11161D]/45 backdrop-blur-[1px]">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#11161D] dark:text-white">
                  {t.admCreateTitle}
                </h2>
                <p className="text-xs text-[#525C68] dark:text-slate-400">
                  {t.admCreateDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 text-[#525C68] dark:text-slate-400 hover:text-[#11161D] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDealerAccount} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admCreateCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={40}
                    value={newCode}
                    onChange={(e) => {
                      const upper = e.target.value.toUpperCase();
                      setNewCode(upper);
                      if (!discountManuallyEdited) {
                        setNewDiscountPercent(getDefaultDiscountForDealerCode(upper));
                      }
                    }}
                    placeholder="AMD801"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admInitialPhoneLabel}
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={14}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="98250 00000"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admInitialEmailLabel}
                  </label>
                  <input
                    type="email"
                    maxLength={150}
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={t.authEmailPlaceholder}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.accCompanyName}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder={t.admCreateCompanyPlaceholder}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.accPrimaryContact}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={newContact}
                    onChange={(e) => setNewContact(e.target.value)}
                    placeholder={t.admCreateContactPlaceholder}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>


              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                    {t.admDiscountFieldLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={90}
                      step={0.5}
                      value={newDiscountPercent}
                      onChange={(e) => {
                        setDiscountManuallyEdited(true);
                        setNewDiscountPercent(parseFloat(e.target.value) || 0);
                      }}
                      className="w-24 px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                    />
                    <div className="flex items-center gap-1">
                      {[50, 45, 40].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            setDiscountManuallyEdited(true);
                            setNewDiscountPercent(pct);
                          }}
                          className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer ${
                            newDiscountPercent === pct
                              ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                              : 'bg-[#F6F7F8] dark:bg-slate-800 text-[#11161D] dark:text-slate-200 border-[#D4D8DF] dark:border-slate-700'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-[#525C68] dark:text-slate-400 mt-1">{t.admDiscountRuleHint}</p>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                        GST Slab (Billing Mode)
                      </label>
                      <select
                        value={newGstSlab}
                        onChange={(e) => setNewGstSlab(e.target.value as GstSlab)}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                      >
                        <option value="9">9% Cash Billing</option>
                        <option value="18">18% GST Billing</option>
                        <option value="auto">Auto GST (5% / 18%)</option>
                        <option value="5">5% Fixed GST</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                        Default Courier Charge (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        step="1"
                        value={newCourierChargeInput}
                        onChange={(e) => setNewCourierChargeInput(e.target.value)}
                        placeholder="Auto (optional)"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      GST Number / Details (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={newGstNo}
                      onChange={(e) => setNewGstNo(e.target.value.toUpperCase())}
                      placeholder="24AABCU9603R1ZM"
                      className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#11161D] dark:text-slate-200 mb-1">
                      {t.admCreateAddressLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={newAddress}
                      onChange={(e) => setNewAddress(e.target.value)}
                      placeholder={t.admCreateAddressPlaceholder}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 dark:text-slate-100 border border-[#D4D8DF] dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <CatalogAccessSelector
                useAllCatalogs={newUseAllCatalogs}
                selectedIds={newAllowedCatalogs}
                customProducts={customProducts}
                onChangeMode={setNewUseAllCatalogs}
                onChangeSelectedIds={setNewAllowedCatalogs}
              />

              {createError && (
                <p className="text-xs font-medium text-[#B91C1C]">{createError}</p>
              )}

              <div className="pt-3 border-t border-[#E2E5E9] dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#525C68] dark:text-slate-400 hover:text-[#11161D] dark:hover:text-white cursor-pointer"
                >
                  {t.admCancel}
                </button>
                <button
                  type="submit"
                  disabled={creatingDealer}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                >
                  {creatingDealer ? t.admCreating : t.admCreateSubmitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {stickerModalOpen && selectedOrder && (
        <SizeStickersModal
          order={selectedOrder}
          items={orderItems}
          onClose={() => setStickerModalOpen(false)}
        />
      )}

      {zoomPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#11161D]/75 backdrop-blur-[2px]"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-xl border border-[#E2E5E9] dark:border-slate-800 shadow-2xl max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E2E5E9] dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-sm font-bold text-[#11161D] dark:text-white">{zoomPhoto.code}</span>
                {zoomPhoto.label && (
                  <p className="text-xs text-[#525C68] dark:text-slate-400">{zoomPhoto.label}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="p-1 text-[#525C68] dark:text-slate-400 hover:text-[#11161D] dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#F6F7F8] dark:bg-slate-950 flex items-center justify-center">
              <img
                src={zoomPhoto.url}
                alt={zoomPhoto.code}
                className="max-h-[70vh] w-auto rounded-lg object-contain border border-[#E2E5E9] bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {croppingPage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#11161D]/80 backdrop-blur-[2px]"
          onClick={() => setCroppingPage(null)}
        >
          <div
            className="bg-white rounded-xl border border-[#E2E5E9] shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#E2E5E9] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#11161D] flex items-center gap-2">
                  <Crop className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Crop Shade Swatch — PDF Page {croppingPage.pageNumber}</span>
                  {cropAddedCount > 0 && (
                    <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] rounded">
                      {cropAddedCount} Added
                    </span>
                  )}
                </h3>
                <p className="text-xs text-[#525C68]">
                  Drag a box around any swatch on this page, pick/enter its shade code, and click Add to Queue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCroppingPage(null)}
                className="p-1 text-[#525C68] hover:text-[#11161D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-[#F1F5F9] flex-1 overflow-auto flex items-center justify-center">
              <div
                ref={cropContainerRef}
                onPointerDown={(e) => {
                  const pt = getRelativeCropCoords(e.clientX, e.clientY);
                  if (!pt) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  cropDragStartRef.current = pt;
                  setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
                }}
                onPointerMove={(e) => {
                  if (!cropDragStartRef.current) return;
                  const pt = getRelativeCropCoords(e.clientX, e.clientY);
                  if (!pt) return;
                  const start = cropDragStartRef.current;
                  setCropRect({
                    x: Math.min(start.x, pt.x),
                    y: Math.min(start.y, pt.y),
                    w: Math.abs(pt.x - start.x),
                    h: Math.abs(pt.y - start.y),
                  });
                }}
                onPointerUp={() => {
                  cropDragStartRef.current = null;
                }}
                className="relative inline-block select-none touch-none border border-[#CBD5E1] bg-white shadow-sm cursor-crosshair"
              >
                <img
                  src={croppingPage.dataUrl}
                  alt={`PDF Page ${croppingPage.pageNumber}`}
                  draggable={false}
                  className="max-h-[58vh] w-auto block pointer-events-none"
                />
                {cropRect && cropRect.w > 0.01 && cropRect.h > 0.01 && (
                  <div
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.w * 100}%`,
                      height: `${cropRect.h * 100}%`,
                    }}
                    className="absolute border-2 border-[#1D4ED8] bg-[#1D4ED8]/15 pointer-events-none"
                  />
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E5E9] bg-white space-y-3">
              {croppingPage.detectedShades.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#525C68] mr-1">
                    Codes on page:
                  </span>
                  {croppingPage.detectedShades.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => setCropShadeCode(s.code)}
                      className={`px-2 py-0.5 text-xs font-mono font-semibold rounded border cursor-pointer ${
                        cropShadeCode.trim().toUpperCase() === s.code
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-[#F6F7F8] text-[#11161D] border-[#D4D8DF] hover:border-[#1D4ED8]'
                      }`}
                    >
                      {s.code}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                  <input
                    type="text"
                    value={cropShadeCode}
                    onChange={(e) => setCropShadeCode(e.target.value.toUpperCase())}
                    placeholder="Enter shade code (e.g. TM5001)"
                    className="flex-1 px-3 py-2 text-xs font-mono font-semibold uppercase bg-white border border-[#D4D8DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmCropToQueue}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{cropRect && cropRect.w > 0.02 ? 'Add Cropped Swatch' : 'Add Full Page'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {pdfPages.findIndex((p) => p.id === croppingPage.id) < pdfPages.length - 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const idx = pdfPages.findIndex((p) => p.id === croppingPage.id);
                        if (idx >= 0 && idx + 1 < pdfPages.length) {
                          openPdfPageCropper(pdfPages[idx + 1]);
                        }
                      }}
                      className="px-3 py-2 text-xs font-medium text-[#11161D] bg-[#F6F7F8] hover:bg-[#ECEEF1] border border-[#D4D8DF] rounded-lg cursor-pointer"
                    >
                      Next Page →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCroppingPage(null)}
                    className="px-3.5 py-2 text-xs font-medium text-[#525C68] hover:text-[#11161D] border border-[#E2E5E9] rounded-lg cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
