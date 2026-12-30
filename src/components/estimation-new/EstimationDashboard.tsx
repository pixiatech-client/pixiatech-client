'use client';

import gsap from 'gsap';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Factory,
  FileText,
  HelpCircle,
  History,
  Info,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  Package,
  PackageCheck,
  PackageOpen,
  PackageSearch,
  Plus,
  Receipt,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Trash2,
  Truck,
  Undo2,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import './estimation-new.css';
import {
  ACTORS,
  SALES_REP_PROFILES,
  SUPPLIERS,
  createEmptyReceipt,
  createInitialPixiaTechData,
  getSalesRepByName,
  makeCustomerActor,
  setRealCatalogProducts,
  setRealSalesReps,
  setRealSuppliers,
} from '@/lib/estimation-new/catalog';
import { setRealForwarders } from '@/lib/estimation-new/shared/forwarders';
import {
  CUSTOMER_ACCESS_LABELS,
  DEFAULT_FILTERS,
  DEFAULT_SETTINGS,
  EXPIRED_MOTIF,
  INVOICE_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
  ROLE_SHORT_LABELS,
  SHIPMENT_STATUS_LABELS,
  STATUS_LABELS,
  getTabsForView,
  getSupplierPrepStatus,
  isOrderStatus,
  matchesForwarderTab,
  matchesStatusTab,
  matchesSupplierTab,
  type ActorProfile,
  type AppNotification,
  type AuditLogEntry,
  type Customer,
  type CustomerShipment,
  type Estimation,
  type EstimationFilters,
  type EstimationMode,
  type EstimationStatus,
  type HistoryActionType,
  type HistoryEntry,
  type HistoryFieldChange,
  type Invoice,
  type LogisticsReceipt,
  type NotificationEventType,
  type OriginChannel,
  type PaymentConfig,
  type PaymentProofAttachment,
  type PaymentRequest,
  type PaymentStatus,
  type PaymentTransaction,
  type PixiaTechSettings,
  type ReceiptSubFilter,
  type RentalPeriod,
  type ShipmentSubFilter,
  type SortOption,
  type ChatMessage,
  type StatusTabId,
  type Supplier,
  type SupplierTranslationPref,
  type ToastMessage,
  type UserRole,
  getPreviousStepTarget,
} from '@/lib/estimation-new/types/estimation';
import {
  diffEstimation,
  diffTracking,
  seedAuditLogFromEstimations,
  truncateSnippet,
} from '@/lib/estimation-new/utils/audit';
import {
  computeTotals,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  makeId,
  toYmd,
} from '@/lib/estimation-new/utils/calculations';
import {
  canMarkRentalReturned,
  canRoleSeeRentalEndAlert,
  computeRentalAlertSummary,
  getRentalEndTimestampMs,
  isTestRental,
  matchesRentalEndFilter,
} from '@/lib/estimation-new/shared/rentalAlerts';
import {RentalEndAlertButton} from './RentalEndAlertButton';
import {
  buildEstimateVersionSnapshot,
  canDeactivateProvisionalCustomer,
  canDeleteOrTrash,
  canManagePayments,
  canSeePurchasePrices,
  computePaymentSummary,
  computeResetValidityIso,
  doesEstimationBelongToCustomer,
  findOrCreateCustomer,
  isEstimationEligibleForExpiration,
  isPaidEnoughToProcess,
  makePaymentUrl,
  nextEstimationCode,
  nextInvoiceNumber,
  receiptToTrackingMirror,
  resolveCustomerForEstimation,
  roundMoney,
} from '@/lib/estimation-new/utils/commerce';
import {
  addDays,
  formatDateLongFr,
  recalculateOnActualReceipt,
  recalculateOnSupplierDelay,
} from '@/lib/estimation-new/utils/leadTime';
import {
  canRoleAccessCustomerPortalOrLink,
  canTransitionToOrderStatus,
  findDuplicateBankReference,
  findDuplicateTrackingNumber,
  getDisplayPrimaryRef,
  getNotificationOrderNumber,
  hasConfirmedPaymentHistory,
  isOrderVisibleToCommercial,
  isPendingOrDraftStatus,
  isPostPendingOrderStatus,
} from '@/lib/estimation-new/shared/orderRules';
import {fetchCustomerByAccessToken} from '@/lib/estimation-new/utils/emailVerificationApi';
import {
  DOSSIER_GROUP_META,
  PAYMENT_GROUP_META,
  deriveDossierGroupStatuses,
  derivePaymentGroupStatus,
  type DossierGroupStatus,
  type PaymentGroupStatus,
} from '@/lib/estimation-new/shared/pendingStatuses';
import {ExtendableStatusBar} from './ExtendableStatusBar';
import {WarehouseExtendableBar} from './WarehouseExtendableBar';
import {
  deriveBalanceGroupStatus,
  deriveWarehouseDeliveryGroupStatus,
  shouldAutoSendBalanceOnArrival,
  syncShipmentsWithPromisedDate,
  type BalanceGroupStatus,
  type WarehouseDeliveryGroupStatus,
} from '@/lib/estimation-new/shared/warehouseRules';
import {FORWARDERS, getForwarderById} from '@/lib/estimation-new/shared/forwarders';
import {
  DEFAULT_SUPPLIER_LANGUAGE_CODE,
  DEFAULT_SUPPLIER_LANGUAGE_CODES,
  INTERNAL_LANGUAGE_CODE,
  canonicalizeSupplierLanguageCode,
  getLanguageLabel,
  normalizeAvailableLanguageCodes,
} from '@/lib/estimation-new/shared/languages';
import {
  DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
  getPartnerDictionary,
  normalizePartnerLanguage,
  type PartnerLanguageCode,
} from '@/lib/estimation-new/shared/partnerI18n';
import {
  APP_LANGUAGES,
  APP_LANG_STORAGE_KEY,
  formatAppCurrency,
  getAppDict,
  normalizeAppLang,
  translateAppLabel,
  translateRoleLabel,
  translateTabLabel,
  type AppLang,
} from '@/lib/estimation-new/shared/appI18n';
import {AppLanguageProvider} from '@/lib/estimation-new/contexts/AppLanguageContext';
import {
  createDefaultSharePermissionsConfig,
  type DefaultSharePermissionsConfig,
  type RecipientPermissions,
  type ServerAuditRecord,
} from '@/lib/estimation-new/shared/permissions';
import {
  assignForwarderOnServer,
  assignSupplierOnServer,
  createEstimationOrderOnServer,
  declareOrderPaymentOnServer,
  decideOrderTransferOnServer,
  ensureServerSession,
  fetchCustomerLink,
  fetchCustomerPortalAccess,
  fetchDefaultSharePermissions,
  fetchGeneralSettingsFromServer,
  fetchOrderCounts,
  fetchPartnerLanguagesFromServer,
  fetchServerAuditLogs,
  fetchServerOrderById,
  fetchServerOrders,
  getExternalRecipientPrimaryLabel,
  hasVisibleSection,
  isExternalPartnerRole,
  markPaymentNotReceivedOnServer,
  markServerOrderCommercialRead,
  requestOrderTransferOnServer,
  runForwarderAction,
  runSupplierAction,
  runSupplierActionWithMeta,
  safeComputeTotals,
  saveDefaultSharePermissions,
  saveGeneralSettingsOnServer,
  savePartnerLanguageOnServer,
  serverAuditToEntry,
  switchServerSession,
  syncServerCustomers,
  updateEstimationOrderOnServer,
  updateOrderDossierStatusOnServer,
  updateOrderPaymentStatusOnServer,
  transmitServerOrder,
  updateServerOrderPermissions,
  validateOrderPaymentOnServer,
  validateOrderToTraiteOnServer,
  verifyLaunchDeliveryAllowed,
  type ServerOrderCounts,
} from '@/lib/estimation-new/utils/permissionsApi';
import {
  addServerChatLanguage,
  fetchTranslationConfig,
  requestMessageTranslation,
  resetServerTranslationConfig,
  saveSupplierTranslationPref,
} from '@/lib/estimation-new/utils/translationApi';
import {
  getCallOutcomeLabel,
  type CallLogEntry,
  type CreateCallPayload,
} from '@/lib/estimation-new/shared/calls';
import {
  addServerCallCorrection,
  createServerCall,
  fetchServerCalls,
} from '@/lib/estimation-new/utils/callsApi';
import {getChannelsForEvent, getResolvedTemplate} from '@/lib/estimation-new/utils/notificationTemplates';
import {applyCatalogPriceOverride} from '@/lib/estimation-new/utils/catalogOverrides';
import {
  decideServerRiskApproval,
  fetchServerMarginSettings,
  requestServerRiskApproval,
  saveServerMarginSettings,
} from '@/lib/estimation-new/utils/marginRiskApi';
import type {MarginRiskArea, MarginRiskLevel} from '@/lib/estimation-new/shared/margins';
import {AuditLogDrawer} from './AuditLogDrawer';
import {CallHistoryDrawer} from './CallHistoryDrawer';
import {CallOutcomeModal} from './CallOutcomeModal';
import {ClientPortalView} from './ClientPortalView';
import {ConfirmModal} from './ConfirmModal';
import {CustomersDrawer} from './CustomersDrawer';
import {ScheduleTabsBar} from './ScheduleTabsBar';
import {getSlideDirection} from '@/lib/estimation-new/utils/tabMotion';
import {EstimationChat} from './EstimationChat';
import {EstimationDrawer} from './EstimationDrawer';
import {HistoryDrawer} from './HistoryDrawer';
import {LogisticsDrawer} from './LogisticsDrawer';
import {NotificationDrawer} from './NotificationDrawer';
import {PaymentDrawer} from './PaymentDrawer';
import {RefundDrawer, type RefundActionType} from './RefundDrawer';
import {HelpGuideDrawer} from './HelpGuideDrawer';
import {HelpVisibilityProvider} from './HelpTooltip';
import {Modal} from './Modal';
import {PdfPreviewModal} from './PdfPreviewModal';
import {PhotoPreviewModal} from './PhotoPreviewModal';
import {PrintableSheet} from './PrintableSheet';
import {ReturnModal} from './ReturnModal';
import {AvatarThumb, RichSelect} from './RichSelect';
import {RollingText} from './RollingText';
import {SettingsDrawer} from './SettingsDrawer';
import {Table} from './Table';
import {TransmitModal, type TransmitConfirmData} from './TransmitModal';
import {syncCustomerAvatars} from './UserAvatar';
import {
  DEFAULT_TRACKING_PRESETS,
  TRACKING_STAGES_FOR_NOTIFY,
  computeDelayOverrun,
  hasForwarderTrackingReady,
  inferTrackingStageKey,
} from '@/lib/estimation-new/shared/logistics';
import {getEffectiveCatalog} from '@/lib/estimation-new/utils/catalogOverrides';
import {
  fetchTrackingPresets,
  saveTrackingPresets,
  sendRentalExtensionAction,
} from '@/lib/estimation-new/utils/workflowApi';

const STORAGE_KEY = 'pixiatech-estimations-v2';
const CUSTOMERS_STORAGE_KEY = 'pixiatech-customers-v2';
const AUDIT_STORAGE_KEY = 'pixiatech-audit-v2';
const NOTIFICATIONS_STORAGE_KEY = 'pixiatech-notifications-v2';
const SETTINGS_STORAGE_KEY = 'pixiatech-settings-v2';
const SUPPLIER_PREFS_STORAGE_KEY = 'pixiatech-supplier-translation-v1';
const THEME_STORAGE_KEY = 'estimation-new-theme-v1';
const GRAIN_STORAGE_KEY = 'estimation-new-grain-v1';
const SURFACE_STORAGE_KEY = 'estimation-new-surface-v1';
const MAX_AUDIT_ENTRIES = 1000;
const MAX_NOTIFICATIONS = 120;

type ThemeMode = 'light' | 'dark';
type SurfaceTheme = 'grain' | 'smooth' | 'amber';

const SURFACE_THEME_OPTIONS: Array<{
  id: SurfaceTheme;
  label: string;
  description: string;
  swatchBg: string;
  swatchAccent: string;
}> = [
  {
    id: 'grain',
    label: 'Granulé',
    description: 'Obsidienne texturée & bleu givré',
    swatchBg: '#121216',
    swatchAccent: '#84a9ff',
  },
  {
    id: 'smooth',
    label: 'Lisse',
    description: 'Fond uni épuré sans grain',
    swatchBg: '#191a22',
    swatchAccent: '#e8ebf5',
  },
  {
    id: 'amber',
    label: 'Obsidienne Ambre',
    description: 'Carbone mat & cuivre lumineux',
    swatchBg: '#0d0d10',
    swatchAccent: '#f97316',
  },
];

function loadInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'dark';
}

function loadInitialSurfaceTheme(): SurfaceTheme {
  try {
    const saved = window.localStorage.getItem(SURFACE_STORAGE_KEY);
    if (saved === 'grain' || saved === 'smooth' || saved === 'amber') return saved;
    const legacy = window.localStorage.getItem(GRAIN_STORAGE_KEY);
    if (legacy === 'off') return 'smooth';
  } catch {
    // Ignore storage read errors
  }
  return 'amber';
}

const STATUS_SUMMARY_OPEN_STORAGE_KEY = 'pixiatech:status-summary-open:v1';

function loadInitialStatusSummaryOpen(): boolean {
  try {
    return window.localStorage.getItem(STATUS_SUMMARY_OPEN_STORAGE_KEY) === 'open';
  } catch {
    return false;
  }
}

interface TranslationPrefsBundle {
  availableLanguageCodes: string[];
  suppliers: Record<string, SupplierTranslationPref>;
}

function loadInitialTranslationPrefs(): TranslationPrefsBundle {
  try {
    const raw = window.localStorage.getItem(SUPPLIER_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TranslationPrefsBundle>;
      const availableLanguageCodes = normalizeAvailableLanguageCodes(
        parsed?.availableLanguageCodes,
      );
      const suppliers: Record<string, SupplierTranslationPref> = {};
      if (parsed?.suppliers && typeof parsed.suppliers === 'object') {
        for (const [id, entry] of Object.entries(parsed.suppliers)) {
          if (!entry || typeof entry !== 'object') continue;
          const lang =
            typeof entry.languageCode === 'string'
              ? canonicalizeSupplierLanguageCode(entry.languageCode)
              : null;
          suppliers[id] = {
            languageCode: lang ?? DEFAULT_SUPPLIER_LANGUAGE_CODE,
            translationEnabled: Boolean(entry.translationEnabled),
            updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : undefined,
          };
          if (lang && !availableLanguageCodes.includes(lang)) {
            availableLanguageCodes.push(lang);
          }
        }
      }
      return {availableLanguageCodes, suppliers};
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    availableLanguageCodes: [...DEFAULT_SUPPLIER_LANGUAGE_CODES],
    suppliers: {},
  };
}

interface InitialBundle {
  customers: Customer[];
  estimations: Estimation[];
  notifications: AppNotification[];
  settings: PixiaTechSettings;
  auditLog: AuditLogEntry[];
}

function loadInitialBundle(): InitialBundle {
  let fallback: ReturnType<typeof createInitialPixiaTechData> | null = null;
  const getFallback = () => {
    if (!fallback) fallback = createInitialPixiaTechData();
    return fallback;
  };

  let estimations: Estimation[] | null = null;
  let customers: Customer[] | null = null;
  let notifications: AppNotification[] | null = null;
  let settings: PixiaTechSettings = DEFAULT_SETTINGS;
  let auditLog: AuditLogEntry[] | null = null;

  try {
    const rawEst = window.localStorage.getItem(STORAGE_KEY);
    const rawCus = window.localStorage.getItem(CUSTOMERS_STORAGE_KEY);
    if (rawEst && rawCus) {
      const parsedEst = JSON.parse(rawEst);
      const parsedCus = JSON.parse(rawCus);
      if (Array.isArray(parsedEst) && parsedEst.length > 0 && Array.isArray(parsedCus)) {
        estimations = parsedEst as Estimation[];
        customers = parsedCus as Customer[];
      }
    }
    const rawNotif = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (rawNotif) {
      const parsedNotif = JSON.parse(rawNotif);
      if (Array.isArray(parsedNotif)) notifications = parsedNotif as AppNotification[];
    }
    const rawSettings = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (rawSettings) {
      const parsedSettings = JSON.parse(rawSettings);
      if (parsedSettings && typeof parsedSettings === 'object') {
        settings = {
          ...DEFAULT_SETTINGS,
          ...parsedSettings,
          channelsByEvent: {
            ...DEFAULT_SETTINGS.channelsByEvent,
            ...(parsedSettings.channelsByEvent ?? {}),
          },
        };
      }
    }
    const rawAudit = window.localStorage.getItem(AUDIT_STORAGE_KEY);
    if (rawAudit) {
      const parsedAudit = JSON.parse(rawAudit);
      if (Array.isArray(parsedAudit)) auditLog = parsedAudit as AuditLogEntry[];
    }
  } catch {
    // Fall back to fresh seeded dataset on corrupt storage
  }

  const resolvedEstimations = (estimations ?? getFallback().estimations).map((est) => {
    let next = est;
    if (next.mode === 'vente' && next.status === 'fournisseur' && !next.supplierId) {
      next = {...next, status: 'traite' as const};
    }
    const asRecord = next as unknown as Record<string, unknown>;
    const qualifiesAsOrder =
      canTransitionToOrderStatus(asRecord, next.status) || hasConfirmedPaymentHistory(asRecord);
    if (isPostPendingOrderStatus(next.status) && !qualifiesAsOrder) {
      const {orderNumber: _o, orderCreatedAt: _oc, ...rest} = next;
      next = {...rest, status: 'en_attente' as const};
    } else if (
      isPendingOrDraftStatus(next.status) &&
      !hasConfirmedPaymentHistory(asRecord) &&
      next.orderNumber
    ) {
      const {orderNumber: _o, orderCreatedAt: _oc, ...rest} = next;
      next = {...rest};
    }
    return next;
  });
  const resolvedCustomers = customers ?? getFallback().customers;
  const resolvedNotifications = notifications ?? getFallback().notifications;
  const resolvedAudit = auditLog ?? seedAuditLogFromEstimations(resolvedEstimations);

  return {
    customers: resolvedCustomers,
    estimations: resolvedEstimations,
    notifications: resolvedNotifications,
    settings,
    auditLog: resolvedAudit,
  };
}

interface PendingConfirm {
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  variant: 'danger' | 'warning';
  onConfirm: () => void;
}

interface BulkProgress {
  label: string;
  done: number;
  total: number;
}

export interface EstimationDashboardProps {
  initialRole?: UserRole;
  initialUserId?: string;
  initialUserName?: string;
  initialOrders?: Estimation[];
}

export function EstimationDashboard({
  initialRole,
  initialUserId,
  initialUserName,
  initialOrders,
}: EstimationDashboardProps = {}) {
  const [initialBundle] = useState<InitialBundle>(loadInitialBundle);
  const firestore = useFirestore();
  const [estimations, setEstimations] = useState<Estimation[]>(() =>
    Array.isArray(initialOrders) && initialOrders.length > 0
      ? initialOrders
      : initialBundle.estimations,
  );
  const [customers, setCustomers] = useState<Customer[]>(initialBundle.customers);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>(initialBundle.notifications);
  const [settings, setSettings] = useState<PixiaTechSettings>(initialBundle.settings);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(initialBundle.auditLog);
  const [translationPrefs, setTranslationPrefs] = useState<TranslationPrefsBundle>(
    loadInitialTranslationPrefs,
  );

  const estimationsRef = useRef<Estimation[]>(estimations);
  estimationsRef.current = estimations;
  const customersRef = useRef<Customer[]>(customers);
  customersRef.current = customers;
  const settingsRef = useRef<PixiaTechSettings>(settings);
  settingsRef.current = settings;
  const translationPrefsRef = useRef<TranslationPrefsBundle>(translationPrefs);
  translationPrefsRef.current = translationPrefs;

  const resolvedSuppliers = useMemo<Supplier[]>(
    () =>
      SUPPLIERS.map((sup) => {
        const pref = translationPrefs.suppliers[sup.id];
        return {
          ...sup,
          chatLanguage: pref?.languageCode ?? sup.chatLanguage ?? DEFAULT_SUPPLIER_LANGUAGE_CODE,
          translationEnabled: pref ? pref.translationEnabled : Boolean(sup.translationEnabled),
        };
      }),
    [translationPrefs.suppliers, catalogVersion],
  );

  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [surfaceTheme, setSurfaceTheme] = useState<SurfaceTheme>(loadInitialSurfaceTheme);
  const [surfaceMenuOpen, setSurfaceMenuOpen] = useState(false);
  const surfaceMenuRef = useRef<HTMLDivElement | null>(null);
  const [defaultSharePerms, setDefaultSharePerms] = useState<DefaultSharePermissionsConfig>(
    createDefaultSharePermissionsConfig,
  );
  const [isSavingDefaults, setIsSavingDefaults] = useState(false);
  const [serverOrderCounts, setServerOrderCounts] = useState<ServerOrderCounts | null>(null);
  const [activeStatusCard, setActiveStatusCard] = useState<string | null>(null);
  const [pendingPaymentFilter, setPendingPaymentFilter] = useState<PaymentGroupStatus | null>(null);
  const [pendingDossierFilter, setPendingDossierFilter] = useState<DossierGroupStatus | null>(null);
  const [warehouseBalanceFilter, setWarehouseBalanceFilter] = useState<BalanceGroupStatus | null>(null);
  const [warehouseDeliveryFilter, setWarehouseDeliveryFilter] = useState<WarehouseDeliveryGroupStatus | null>(null);
  const [statusSummaryOpen, setStatusSummaryOpen] = useState<boolean>(loadInitialStatusSummaryOpen);
  const [role, setRole] = useState<UserRole>(initialRole || 'admin');
  const [activeSalesName, setActiveSalesName] = useState<string>(
    initialRole === 'commercial' && initialUserName
      ? initialUserName
      : (SALES_REP_PROFILES[0]?.name ?? 'Commercial')
  );
  const [activeSupplierId, setActiveSupplierId] = useState<string>(
    initialRole === 'fournisseur' && initialUserId
      ? initialUserId
      : (SUPPLIERS[0]?.id ?? '')
  );
  const [activeForwarderId, setActiveForwarderId] = useState<string>(
    initialRole === 'transitaire' && initialUserId
      ? initialUserId
      : (FORWARDERS[0]?.id ?? '')
  );
  const [partnerLanguages, setPartnerLanguages] = useState<Record<string, PartnerLanguageCode>>({
    ...DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
  });
  const [appLang, setAppLang] = useState<AppLang>(() => {
    try {
      return normalizeAppLang(window.localStorage.getItem(APP_LANG_STORAGE_KEY));
    } catch {
      return 'fr';
    }
  });
  const [trackingPresets, setTrackingPresets] = useState<string[]>([...DEFAULT_TRACKING_PRESETS]);
  const [activeCustomerId, setActiveCustomerId] = useState<string>(
    initialBundle.customers[0]?.id ?? '',
  );
  const [clientMenuOpen, setClientMenuOpen] = useState(false);
  const clientMenuRef = useRef<HTMLDivElement | null>(null);
  const [clientPortalTabRequest, setClientPortalTabRequest] = useState<{
    tab:
      | 'dashboard'
      | 'commandes'
      | 'mes_commandes'
      | 'estimations'
      | 'documents'
      | 'litiges'
      | 'parametres';
    nonce: number;
  } | null>(null);
  // Strictly populated from server-filtered GET /api/orders responses for external roles.
  const [externalOrders, setExternalOrders] = useState<Estimation[]>([]);
  const externalOrdersRef = useRef<Estimation[]>(externalOrders);
  externalOrdersRef.current = externalOrders;
  const externalOrdersCacheRef = useRef<Record<string, Estimation[]>>({});
  const hasLoadedInitialOrdersRef = useRef<boolean>(false);
  const [serverAuditEntries, setServerAuditEntries] = useState<ServerAuditRecord[]>([]);
  const [undoStack, setUndoStack] = useState<
    Array<{
      id: string;
      number: string;
      actionLabel: string;
      before: Estimation;
      after: Estimation;
    }>
  >([]);
  const [redoStack, setRedoStack] = useState<
    Array<{
      id: string;
      number: string;
      actionLabel: string;
      before: Estimation;
      after: Estimation;
    }>
  >([]);
  const suppressUndoRecordRef = useRef(false);
  const undoLoadedRef = useRef(false);

  const persistUndoHistory = useCallback(
    (
      nextUndo: Array<{
        id: string;
        number: string;
        actionLabel: string;
        before: Estimation;
        after: Estimation;
      }>,
      nextRedo: Array<{
        id: string;
        number: string;
        actionLabel: string;
        before: Estimation;
        after: Estimation;
      }>,
    ) => {
      if ((initialRole ?? 'admin') !== 'admin' && (initialRole ?? 'admin') !== 'commercial') return;
      void fetch('/api/estimation-new/settings/undo-history', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        credentials: 'same-origin',
        body: JSON.stringify({undoStack: nextUndo, redoStack: nextRedo}),
      }).catch(() => {
        // Ignore transient undo persistence error
      });
    },
    [initialRole],
  );

  useEffect(() => {
    if ((initialRole ?? 'admin') !== 'admin' && (initialRole ?? 'admin') !== 'commercial') return;
    let active = true;
    void fetch('/api/estimation-new/settings/undo-history', {credentials: 'same-origin'})
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        undoLoadedRef.current = true;
        if (Array.isArray(data.undoStack)) setUndoStack(data.undoStack);
        if (Array.isArray(data.redoStack)) setRedoStack(data.redoStack);
      })
      .catch(() => {
        // Ignore undo load error
      });
    return () => {
      active = false;
    };
  }, [initialRole]);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const hasInitialSyncRef = useRef(false);
  const suppressNextSyncRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const sessionReqSeqRef = useRef(0);
  const roleRef = useRef<UserRole>(role);
  roleRef.current = role;
  const [mode, setMode] = useState<EstimationMode>('vente');
  const [activeTab, setActiveTab] = useState<StatusTabId>('en_attente');
  const [receiptSubFilter, setReceiptSubFilter] = useState<ReceiptSubFilter>('all');
  const [shipmentSubFilter, setShipmentSubFilter] = useState<ShipmentSubFilter>('all');
  const [rentalEndFilterActive, setRentalEndFilterActive] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<EstimationFilters>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null);

  // Wave-of-light table transition trigger (kept intact for initial load, reload, role & mode switches)
  const [waveConfig, setWaveConfig] = useState({key: 1, wait: 0.72, reverseFirst: false});
  // Directional cross-slide transition trigger for tab & pagination switches (Animorio-inspired)
  const [slideConfig, setSlideConfig] = useState<{key: number; direction: 1 | -1}>({
    key: 0,
    direction: 1,
  });
  const [isWaveBusy, setIsWaveBusy] = useState(true);
  const [countRollKey, setCountRollKey] = useState(0);

  // Row transition animation states (slide out -> switch tab -> pulse counter -> blue outline)
  const [exitingRowId, setExitingRowId] = useState<string | null>(null);
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);
  const [pulsedTabId, setPulsedTabId] = useState<StatusTabId | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const supplierAutoReadInFlightRef = useRef<Set<string>>(new Set());
  const commercialAutoReadInFlightRef = useRef<Set<string>>(new Set());

  const focusOrderInTab = useCallback((orderId: string, targetTabId: StatusTabId) => {
    setActiveTab(targetTabId);
    setActiveStatusCard(null);
    setRentalEndFilterActive(false);
    setReceiptSubFilter('all');
    setShipmentSubFilter('all');
    setPendingPaymentFilter(null);
    setPendingDossierFilter(null);
    setWarehouseBalanceFilter(null);
    setWarehouseDeliveryFilter(null);
    setPage(1);
    setPulsedTabId(targetTabId);
    setHighlightedRowId(orderId);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsedTabId((prev) => (prev === targetTabId ? null : prev));
    }, 760);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedRowId((prev) => (prev === orderId ? null : prev));
    }, 2850);
  }, []);

  const animateOrderToTab = useCallback(
    (orderId: string, targetTabId: StatusTabId, runMutation: () => boolean | void) => {
      setExitingRowId(orderId);
      window.setTimeout(() => {
        setExitingRowId((prev) => (prev === orderId ? null : prev));
        const ok = runMutation();
        if (ok === false) return;
        focusOrderInTab(orderId, targetTabId);
      }, 240);
    },
    [focusOrderInTab],
  );

  // Refs for GSAP header micro-animations (sliding count, reload button, role pill, title)
  const roleIndicatorRef = useRef<HTMLSpanElement | null>(null);
  const roleBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const roleIndicatorInitRef = useRef(false);
  const loadingCountRef = useRef<HTMLSpanElement | null>(null);
  const readyCountRef = useRef<HTMLSpanElement | null>(null);
  const reloadBtnRef = useRef<HTMLButtonElement | null>(null);
  const reloadIconRef = useRef<SVGSVGElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);

  // Active drawers & modals
  const [detailsState, setDetailsState] = useState<{
    open: boolean;
    isCreating: boolean;
    id: string | null;
  }>({open: false, isCreating: false, id: null});
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [trackingState, setTrackingState] = useState<{
    id: string | null;
    leg: 'receipt' | 'shipment';
    focusTrackingKey?: number;
  }>({id: null, leg: 'receipt'});
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [refundId, setRefundId] = useState<string | null>(null);
  const [transmitModalState, setTransmitModalState] = useState<{
    id: string;
    mode: 'transmit' | 'permissions';
  } | null>(null);
  const [returnId, setReturnId] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [customersOpen, setCustomersOpen] = useState(false);
  const [highlightedCustomerId, setHighlightedCustomerId] = useState<string | null>(null);
  const [fallbackCustomerState, setFallbackCustomerState] = useState<{
    customer: Customer;
    isTest: boolean;
  } | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpGuideOpen, setHelpGuideOpen] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<{
    attachment: NonNullable<Estimation['attachment']>;
    dossierNumber: string;
    clientLabel: string;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [printTarget, setPrintTarget] = useState<{
    estimation: Estimation;
    invoice?: Invoice | null;
  } | null>(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [calls, setCalls] = useState<CallLogEntry[]>([]);
  const [callModalEstimationId, setCallModalEstimationId] = useState<string | null>(null);
  const [callHistoryEstimationId, setCallHistoryEstimationId] = useState<string | null>(null);
  const alertedReminderIdsRef = useRef<Set<string>>(new Set());

  // Keep shared UserAvatar customer photo lookup synced with the latest directory.
  useEffect(() => {
    syncCustomerAvatars(customers);
  }, [customers]);

  // Sync light/dark class on <html> before paint and persist preference
  useLayoutEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      window.dispatchEvent(
        new CustomEvent('estimation-new-theme-change', { detail: { theme } })
      );
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  // Sync surface theme (grain / smooth / amber) preference without mutating documentElement
  useLayoutEffect(() => {
    try {
      window.localStorage.setItem(SURFACE_STORAGE_KEY, surfaceTheme);
      window.localStorage.setItem(GRAIN_STORAGE_KEY, surfaceTheme === 'grain' ? 'on' : 'off');
    } catch {
      // Ignore storage write errors
    }
  }, [surfaceTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STATUS_SUMMARY_OPEN_STORAGE_KEY,
        statusSummaryOpen ? 'open' : 'closed',
      );
    } catch {
      // Ignore storage write errors
    }
  }, [statusSummaryOpen]);

  // Close theme dropdown on outside click or Escape
  useEffect(() => {
    if (!surfaceMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (surfaceMenuRef.current && !surfaceMenuRef.current.contains(e.target as Node)) {
        setSurfaceMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSurfaceMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [surfaceMenuOpen]);

  // Persist local demo state between reloads
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(estimations));
    } catch {
      // Ignore quota errors
    }
  }, [estimations]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
    } catch {
      // Ignore quota errors
    }
  }, [customers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications));
    } catch {
      // Ignore quota errors
    }
  }, [notifications]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditLog));
    } catch {
      // Ignore quota errors
    }
  }, [auditLog]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SUPPLIER_PREFS_STORAGE_KEY, JSON.stringify(translationPrefs));
    } catch {
      // Ignore quota errors
    }
  }, [translationPrefs]);

  // Hydrate per-supplier translation language & switch state from the Node.js server store.
  useEffect(() => {
    let cancelled = false;
    void fetchTranslationConfig().then((remote) => {
      if (cancelled || !remote) return;
      setTranslationPrefs((prev) => {
        const mergedCodes = normalizeAvailableLanguageCodes([
          ...prev.availableLanguageCodes,
          ...remote.availableLanguageCodes,
        ]);
        const mergedSuppliers: Record<string, SupplierTranslationPref> = {
          ...prev.suppliers,
        };
        for (const [id, remotePref] of Object.entries(remote.suppliers)) {
          const localPref = prev.suppliers[id];
          const remoteTs = remotePref.updatedAt ? Date.parse(remotePref.updatedAt) : 0;
          const localTs = localPref?.updatedAt ? Date.parse(localPref.updatedAt) : 0;
          if (!localPref || remoteTs >= localTs) {
            mergedSuppliers[id] = remotePref;
          }
        }
        return {
          availableLanguageCodes: mergedCodes,
          suppliers: mergedSuppliers,
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh rental & validity countdowns every 60s + auto-archive orders past 14-day retraction
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      const expiredDelivered = estimationsRef.current.filter(
        (e) =>
          e.status === 'livre' &&
          e.retractionEndsAt &&
          Date.parse(e.retractionEndsAt) <= now,
      );
      const expiredRefunds = estimationsRef.current.filter(
        (e) =>
          e.refund?.status === 'effectue' &&
          !e.refund.clientReportedMissing &&
          e.refund.autoCloseAt &&
          Date.parse(e.refund.autoCloseAt) <= now,
      );
      if (expiredDelivered.length > 0 || expiredRefunds.length > 0) {
        const nowIso = new Date(now).toISOString();
        setEstimations((prev) =>
          prev.map((e) => {
            let next = e;
            if (
              next.status === 'livre' &&
              next.retractionEndsAt &&
              Date.parse(next.retractionEndsAt) <= now
            ) {
              next = {
                ...next,
                status: 'archive',
                updatedAt: nowIso,
                history: [
                  {
                    id: makeId('h'),
                    timestamp: nowIso,
                    author: ACTORS.system ?? ACTORS.admin,
                    action: 'archivage',
                    actionLabel: 'Archivage automatique (délai de 14 jours écoulé)',
                    fromStatus: 'livre',
                    toStatus: 'archive',
                    details: 'Déplacé vers « Archivé » (côté client : « Mes commandes »).',
                    internalOnly: false,
                  },
                  ...(next.history ?? []),
                ],
              };
            }
            if (
              next.refund?.status === 'effectue' &&
              !next.refund.clientReportedMissing &&
              next.refund.autoCloseAt &&
              Date.parse(next.refund.autoCloseAt) <= now
            ) {
              next = {
                ...next,
                refund: {
                  ...next.refund,
                  status: 'rembourse',
                  closedAt: nowIso,
                  closedAuto: true,
                },
                updatedAt: nowIso,
                history: [
                  {
                    id: makeId('h'),
                    timestamp: nowIso,
                    author: ACTORS.system ?? ACTORS.admin,
                    action: 'modification',
                    actionLabel: 'Remboursement clos automatiquement (15 jours)',
                    fromStatus: next.status,
                    toStatus: next.status,
                    details: 'Passé à « Remboursé » sans signalement du client sous 15 jours.',
                    internalOnly: false,
                  },
                  ...(next.history ?? []),
                ],
              };
            }
            return next;
          }),
        );
      }
    };
    const timer = window.setInterval(tick, 60000);
    return () => window.clearInterval(timer);
  }, []);

  // Load shared tracking presets from server once
  useEffect(() => {
    void fetchTrackingPresets().then((remote) => {
      if (remote && remote.length > 0) setTrackingPresets(remote);
    });
  }, []);

  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const isExternal = isExternalPartnerRole(role);
  const isClient = role === 'client';
  const isAdmin = role === 'admin';
  const canTransmit = role === 'admin' || role === 'commercial';
  const isInternal = role === 'admin' || role === 'commercial' || role === 'entrepot';
  const isInternalRef = useRef<boolean>(isInternal);
  isInternalRef.current = isInternal;
  const canViewCustomers = role === 'admin' || role === 'commercial';
  const canViewAudit = role === 'admin';
  const canDelete = canDeleteOrTrash(role);
  const showPurchasePrices = canSeePurchasePrices(role, settings);

  const activeSupplier = useMemo<Supplier>(
    () =>
      SUPPLIERS.find((s) => s.id === activeSupplierId) ??
      SUPPLIERS[0] ?? {
        id: initialUserId || activeSupplierId || 'fournisseur',
        name: initialUserName || 'Fournisseur',
        city: '',
        country: '',
        contactName: initialUserName || 'Fournisseur',
        email: '',
        phone: '',
        leadTimeDays: '7-10',
        chatLanguage: DEFAULT_SUPPLIER_LANGUAGE_CODE,
        translationEnabled: false,
      },
    [activeSupplierId, initialUserId, initialUserName],
  );

  const activeForwarder = useMemo(
    () =>
      getForwarderById(activeForwarderId) ??
      FORWARDERS[0] ?? {
        id: initialUserId || activeForwarderId || 'transitaire',
        name: initialUserName || 'Transitaire',
        city: '',
        country: '',
        contactName: initialUserName || 'Transitaire',
        email: '',
        phone: '',
        avatarUrl: undefined as string | undefined,
      },
    [activeForwarderId, initialUserId, initialUserName],
  );

  const activePartnerAccountId = isSupplier
    ? activeSupplierId
    : isForwarder
      ? activeForwarderId
      : '';
  const activePartnerLang: PartnerLanguageCode = appLang;
  const appDict = useMemo(() => getAppDict(appLang), [appLang]);
  const partnerDict = useMemo(
    () => getPartnerDictionary(appLang),
    [appLang],
  );

  const activeCustomer = useMemo(
    () => customers.find((c) => c.id === activeCustomerId) ?? customers[0] ?? null,
    [customers, activeCustomerId],
  );

  // Ensure any customer who already has a confirmed order (CMD-*, incl. test rentals)
  // is marked active rather than stuck on provisional access (never overrides disabled).
  useEffect(() => {
    if (role !== 'admin' && role !== 'commercial') return;
    if (customers.length === 0 || estimations.length === 0) return;
    const approvedByCustomerId = new Map<string, Estimation>();
    const approvedByEmail = new Map<string, Estimation>();
    for (const est of estimations) {
      if (!est.orderNumber || !isPostPendingOrderStatus(est.status)) continue;
      if (est.customerId && !approvedByCustomerId.has(est.customerId)) {
        approvedByCustomerId.set(est.customerId, est);
      }
      const mail = (est.client?.email ?? '').trim().toLowerCase();
      if (mail && !approvedByEmail.has(mail)) {
        approvedByEmail.set(mail, est);
      }
    }
    let changed = false;
    const nextCustomers = customers.map((cus) => {
      if (cus.accessStatus !== 'provisional') return cus;
      const mail = cus.email.trim().toLowerCase();
      const order = approvedByCustomerId.get(cus.id) ?? (mail ? approvedByEmail.get(mail) : undefined);
      if (!order) return cus;
      changed = true;
      return {
        ...cus,
        accessStatus: 'active' as const,
        activatedAt: cus.activatedAt || order.orderCreatedAt || order.updatedAt || order.createdAt,
        provisionalExpiresAt: undefined,
        updatedAt: new Date().toISOString(),
      };
    });
    if (!changed) return;
    customersRef.current = nextCustomers;
    setCustomers(nextCustomers);
    void syncServerCustomers(nextCustomers).catch(() => {});
  }, [customers, estimations, role]);

  const resolveActor = useCallback(
    (
      targetRole: UserRole,
      supplierId: string,
      forwarderId: string,
      salesName: string,
      customer: Customer | null,
    ): ActorProfile => {
      if (targetRole === 'fournisseur') {
        const supActor = ACTORS[supplierId] ?? (SUPPLIERS[0] ? ACTORS[SUPPLIERS[0].id] : undefined);
        if (supActor) return supActor;
        const sup = SUPPLIERS.find((s) => s.id === supplierId) ?? SUPPLIERS[0];
        if (!sup) {
          return {
            id: initialUserId || supplierId || 'fournisseur',
            name: initialUserName || 'Fournisseur',
            role: 'fournisseur',
            roleLabel: 'Fournisseur',
            phone: '',
            email: '',
            initials: 'FR',
            supplierId: initialUserId || supplierId || 'fournisseur',
          };
        }
        return {
          id: sup.id,
          name: sup.contactName,
          role: 'fournisseur',
          roleLabel: `Fournisseur · ${sup.name}`,
          phone: sup.phone,
          email: sup.email,
          initials:
            sup.contactName
              .split(/\s+/)
              .map((p) => p[0] || '')
              .join('')
              .slice(0, 2)
              .toUpperCase() || 'FR',
          supplierId: sup.id,
          avatarUrl: sup.avatarUrl,
        };
      }
      if (targetRole === 'transitaire') {
        const fwdActor = ACTORS[forwarderId] ?? (FORWARDERS[0] ? ACTORS[FORWARDERS[0].id] : undefined);
        if (fwdActor) return fwdActor;
        const fwd = getForwarderById(forwarderId) ?? FORWARDERS[0];
        if (!fwd) {
          return {
            id: initialUserId || forwarderId || 'transitaire',
            name: initialUserName || 'Transitaire',
            role: 'transitaire',
            roleLabel: 'Transitaire',
            phone: '',
            email: '',
            initials: 'TR',
            forwarderId: initialUserId || forwarderId || 'transitaire',
          };
        }
        return {
          id: fwd.id,
          name: fwd.contactName,
          role: 'transitaire',
          roleLabel: fwd.name,
          phone: fwd.phone,
          email: fwd.email,
          initials:
            fwd.contactName
              .split(/\s+/)
              .map((p) => p[0] || '')
              .join('')
              .slice(0, 2)
              .toUpperCase() || 'TR',
          forwarderId: fwd.id,
          avatarUrl: fwd.avatarUrl,
        };
      }
      if (targetRole === 'commercial') {
        return (
          getSalesRepByName(salesName) ??
          ACTORS.commercial ?? {
            id: initialUserId || 'commercial',
            name: initialUserName || salesName || 'Commercial',
            role: 'commercial',
            roleLabel: 'Commercial',
            phone: '',
            email: '',
            initials: 'CM',
          }
        );
      }
      if (targetRole === 'client') {
        return (
          customer
            ? makeCustomerActor(customer)
            : ACTORS.commercial ?? {
                id: initialUserId || 'client',
                name: initialUserName || 'Client',
                role: 'client',
                roleLabel: 'Client',
                phone: '',
                email: '',
                initials: 'CL',
              }
        );
      }
      return ACTORS[targetRole] ?? ACTORS.admin;
    },
    [],
  );

  const currentActor: ActorProfile = useMemo(
    () =>
      resolveActor(role, activeSupplierId, activeForwarderId, activeSalesName, activeCustomer),
    [resolveActor, role, activeSupplierId, activeForwarderId, activeSalesName, activeCustomer],
  );
  const currentActorRef = useRef<ActorProfile>(currentActor);
  currentActorRef.current = currentActor;

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = makeId('toast');
    setToasts((prev) => [
      ...prev.filter((t) => !(t.text === text && t.tone === tone)).slice(-2),
      {id, tone, text},
    ]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  // Support direct secure provisional link (?acces=TOKEN) and email verification return (?email_verified=...)
  useEffect(() => {
    let cancelled = false;
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('acces')?.trim();
      const verifiedParam = params.get('email_verified')?.trim();

      if (verifiedParam) {
        if (verifiedParam === '1') {
          pushToast('E-mail vérifié ! Bienvenue dans votre espace client.', 'success');
        } else if (verifiedParam === 'expired') {
          pushToast(
            'Ce lien de vérification a expiré. Demandez un nouveau lien à votre conseiller.',
            'error',
          );
        } else if (verifiedParam === 'disabled') {
          pushToast('Ce compte client est désactivé.', 'error');
        } else {
          pushToast('Lien de vérification invalide.', 'error');
        }
        params.delete('email_verified');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }

      if (!token) return;
      const matched = customersRef.current.find((c) => c.provisionalToken === token);
      if (matched) {
        setActiveCustomerId(matched.id);
        setRole('client');
        return;
      }

      void fetchCustomerByAccessToken(token).then((remoteCustomer) => {
        if (cancelled || !remoteCustomer) return;
        const existingIdx = customersRef.current.findIndex(
          (c) =>
            c.id === remoteCustomer.id ||
            (c.email &&
              remoteCustomer.email &&
              c.email.toLowerCase() === remoteCustomer.email.toLowerCase()),
        );
        const nextCustomers =
          existingIdx >= 0
            ? customersRef.current.map((c, idx) =>
                idx === existingIdx ? {...c, ...remoteCustomer} : c,
              )
            : [remoteCustomer, ...customersRef.current];
        customersRef.current = nextCustomers;
        setCustomers(nextCustomers);
        setActiveCustomerId(remoteCustomer.id);
        setRole('client');
      });
    } catch {
      // Ignore URL parsing errors
    }
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  const mergeServerOrders = useCallback((serverOrders: Estimation[]) => {
    if (!Array.isArray(serverOrders)) return;
    const serverMap = new Map<string, Estimation>();
    for (const order of serverOrders) {
      if (order && typeof order.id === 'string' && !order.redacted) {
        serverMap.set(order.id, order);
      }
    }
    const current = estimationsRef.current;
    if (serverMap.size === 0) {
      if (current.length === 0) return;
      suppressNextSyncRef.current = true;
      estimationsRef.current = [];
      setEstimations([]);
      setNotifications([]);
      setAuditLog([]);
      return;
    }
    let changed = false;
    const localIds = new Set<string>();
    const nextList: Estimation[] = [];
    for (const local of current) {
      localIds.add(local.id);
      const remote = serverMap.get(local.id);
      if (!remote) {
        // Drop local cached orders that were deleted on the server.
        changed = true;
        continue;
      }
      const sameSnapshot =
        local.updatedAt === remote.updatedAt &&
        local.status === remote.status &&
        local.supplierId === remote.supplierId &&
        local.forwarderId === remote.forwarderId &&
        local.deliveryDestination === remote.deliveryDestination &&
        local.pickedUpAt === remote.pickedUpAt &&
        local.deliveredAt === remote.deliveredAt &&
        local.commercialReadAt === remote.commercialReadAt &&
        local.assignedSalesName === remote.assignedSalesName &&
        local.isTestData === remote.isTestData &&
        local.rentalPeriod?.endAtIso === remote.rentalPeriod?.endAtIso &&
        (local.messages?.length ?? 0) === (remote.messages?.length ?? 0) &&
        (local.history?.length ?? 0) === (remote.history?.length ?? 0) &&
        (local.products?.[0]?.imageUrl ?? '') === (remote.products?.[0]?.imageUrl ?? '') &&
        (local.attachment?.url ?? '') === (remote.attachment?.url ?? '') &&
        (local.paymentRequests?.length ?? 0) === (remote.paymentRequests?.length ?? 0) &&
        (local.paymentRequests?.[0]?.sendCount ?? 0) === (remote.paymentRequests?.[0]?.sendCount ?? 0) &&
        (local.paymentRequests?.[0]?.lastResentAt ?? '') === (remote.paymentRequests?.[0]?.lastResentAt ?? '') &&
        JSON.stringify(local.deliveryProof ?? null) ===
          JSON.stringify(remote.deliveryProof ?? null) &&
        JSON.stringify(local.sharePermissions ?? null) ===
          JSON.stringify(remote.sharePermissions ?? null);
      if (sameSnapshot) {
        nextList.push(local);
      } else {
        changed = true;
        nextList.push(remote);
      }
    }
    const missingFromLocal: Estimation[] = [];
    for (const remote of Array.from(serverMap.values())) {
      if (!localIds.has(remote.id)) {
        missingFromLocal.push(remote);
      }
    }
    if (missingFromLocal.length > 0) {
      changed = true;
      nextList.unshift(...missingFromLocal);
    }
    if (!changed) return;
    suppressNextSyncRef.current = true;
    estimationsRef.current = nextList;
    setEstimations(nextList);
  }, []);

  const replaceServerOrder = useCallback((updatedOrder: Estimation, optimisticId?: string) => {
    if (!updatedOrder || updatedOrder.redacted) return;
    const current = estimationsRef.current;
    const exists = current.some((item) => item.id === updatedOrder.id);
    const hasOptimistic = Boolean(optimisticId && current.some((item) => item.id === optimisticId));
    const nextList = exists
      ? current.map((item) => (item.id === updatedOrder.id ? updatedOrder : item))
      : hasOptimistic
        ? current.map((item) => (item.id === optimisticId ? updatedOrder : item))
        : [updatedOrder, ...current];
    suppressNextSyncRef.current = true;
    estimationsRef.current = nextList;
    externalOrdersCacheRef.current = {};
    setEstimations(nextList);
  }, []);

  const replaceExternalOrder = useCallback((updatedOrder: Estimation) => {
    const current = externalOrdersRef.current;
    const exists = current.some((item) => item.id === updatedOrder.id);
    const nextList = exists
      ? current.map((item) => (item.id === updatedOrder.id ? updatedOrder : item))
      : [updatedOrder, ...current];
    externalOrdersRef.current = nextList;
    const actor = currentActorRef.current;
    if (isExternalPartnerRole(actor.role)) {
      externalOrdersCacheRef.current[`${actor.role}:${actor.id}`] = nextList;
    }
    setExternalOrders(nextList);
    if (!updatedOrder.redacted && (initialRole ?? 'admin') === 'admin') {
      const internalCurrent = estimationsRef.current;
      const internalExists = internalCurrent.some((item) => item.id === updatedOrder.id);
      const nextInternal = internalExists
        ? internalCurrent.map((item) => (item.id === updatedOrder.id ? updatedOrder : item))
        : [updatedOrder, ...internalCurrent];
      suppressNextSyncRef.current = true;
      estimationsRef.current = nextInternal;
      setEstimations(nextInternal);
    }
  }, [initialRole]);

  const flushInternalSync = useCallback(async () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (!isInternalRef.current) return;
    try {
      await ensureServerSession(currentActorRef.current);
      const fresh = await fetchServerOrders();
      if (isInternalRef.current) {
        mergeServerOrders(fresh);
      }
    } catch {
      // Keep UI responsive when server refresh is temporarily unavailable
    }
  }, [mergeServerOrders]);

  const syncRoleWithServer = useCallback(
    async (nextActor: ActorProfile, _prevActor?: ActorProfile, forceFetch = false) => {
      const seq = ++sessionReqSeqRef.current;
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      try {
        if (seq !== sessionReqSeqRef.current) return;
        await switchServerSession(nextActor);
        if (seq !== sessionReqSeqRef.current) return;
        if (isExternalPartnerRole(nextActor.role)) {
          const cacheKey = `${nextActor.role}:${nextActor.id}`;
          const cached = !forceFetch ? externalOrdersCacheRef.current[cacheKey] : undefined;
          if (cached) {
            externalOrdersRef.current = cached;
            setExternalOrders(cached);
            return;
          }
          const filtered = await fetchServerOrders();
          if (seq !== sessionReqSeqRef.current) return;
          externalOrdersCacheRef.current[cacheKey] = filtered;
          externalOrdersRef.current = filtered;
          setExternalOrders(filtered);
        } else if (
          nextActor.role === 'admin' ||
          nextActor.role === 'commercial' ||
          nextActor.role === 'entrepot'
        ) {
          if (!forceFetch && hasLoadedInitialOrdersRef.current) {
            return;
          }
          const fresh = await fetchServerOrders();
          if (seq !== sessionReqSeqRef.current) return;
          hasLoadedInitialOrdersRef.current = true;
          mergeServerOrders(fresh);
        }
      } catch (err) {
        if (seq !== sessionReqSeqRef.current) return;
        if (isExternalPartnerRole(nextActor.role)) {
          externalOrdersRef.current = [];
          setExternalOrders([]);
        }
        pushToast(
          err instanceof Error ? err.message : 'Erreur de synchronisation avec le serveur.',
          'error',
        );
      }
    },
    [mergeServerOrders, pushToast],
  );

  // Establish initial signed server session & synchronize internal dataset once on mount.
  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const actor = currentActorRef.current;
        await ensureServerSession(actor);
        if (cancelled) return;
        if (
          actor.role === 'admin' ||
          actor.role === 'commercial' ||
          actor.role === 'entrepot'
        ) {
          // Warm-load cached actors (commercials/suppliers/forwarders) immediately on reload
          try {
            const rawRefCache = window.localStorage.getItem('pixiatech-ref-cache-v1');
            if (rawRefCache) {
              const cachedRef = JSON.parse(rawRefCache);
              if (Array.isArray(cachedRef?.suppliers) && cachedRef.suppliers.length > 0) {
                setRealSuppliers(cachedRef.suppliers);
              }
              if (Array.isArray(cachedRef?.forwarders) && cachedRef.forwarders.length > 0) {
                setRealForwarders(cachedRef.forwarders);
              }
              if (Array.isArray(cachedRef?.commercials) && cachedRef.commercials.length > 0) {
                setRealSalesReps(cachedRef.commercials);
                setActiveSalesName((prev) =>
                  prev && prev !== 'Commercial' && cachedRef.commercials.some((r: any) => r.name === prev)
                    ? prev
                    : cachedRef.commercials[0].name,
                );
              }
              setCatalogVersion((v) => v + 1);
            }
          } catch {
            // Ignore cache read error
          }

          // 1. Load orders independently and render immediately without waiting for reference data
          const ordersPromise = fetchServerOrders()
            .then((freshOrders) => {
              if (!cancelled) {
                hasLoadedInitialOrdersRef.current = true;
                mergeServerOrders(freshOrders);
              }
              return freshOrders;
            })
            .catch((err) => {
              if (!cancelled) {
                pushToast(
                  err instanceof Error
                    ? `Impossible de charger les dossiers serveur : ${err.message}`
                    : 'Impossible de charger les dossiers serveur.',
                );
              }
              return [] as Estimation[];
            });

          // 2. Load catalog/reference in parallel
          const refRes = await fetch('/api/estimation-new/reference', { credentials: 'same-origin' })
            .then((r) => {
              if (r.status === 401 && typeof window !== 'undefined') {
                window.location.replace('/admin/login?reason=session_expired');
                return null;
              }
              return r.ok ? r.json() : null;
            })
            .catch(() => null);

          if (refRes) {
            const specsMap: Record<string, Array<{ label: string; value: string; unit?: string }>> =
              refRes.productSpecs && typeof refRes.productSpecs === 'object' ? refRes.productSpecs : {};
            if (Array.isArray(refRes.products)) {
              const hydratedProducts = refRes.products.map((p: any) => {
                const rawSpecs = specsMap[String(p.id || '')];
                if (!rawSpecs || rawSpecs.length === 0) return p;
                const summary = rawSpecs
                  .filter((s) => s.label && s.value)
                  .slice(0, 4)
                  .map((s) => `${s.label}: ${s.value}${s.unit ? ` ${s.unit}` : ''}`)
                  .join(' · ');
                return {
                  ...p,
                  specs: p.specs && String(p.specs).trim() ? p.specs : summary,
                  productSpecs: rawSpecs,
                };
              });
              setRealCatalogProducts(hydratedProducts);
              setCatalogVersion((v) => v + 1);
            try {
              window.localStorage.setItem(
                'pixiatech-ref-cache-v1',
                JSON.stringify({
                  suppliers: SUPPLIERS,
                  forwarders: FORWARDERS,
                  commercials: SALES_REP_PROFILES,
                }),
              );
            } catch {
              // Ignore storage quota error
            }
            }
            if (Array.isArray(refRes.suppliers)) {
              setRealSuppliers(
                refRes.suppliers.map((s: any) => ({
                  id: String(s.id),
                  name: String(s.name || s.id),
                  contactName: String(s.name || s.id),
                  email: String(s.email || ''),
                  phone: '',
                  city: String(s.city || ''),
                  country: 'France',
                  leadTimeDays: 5,
                  ...(s.avatarUrl ? {avatarUrl: String(s.avatarUrl)} : {}),
                })),
              );
              setActiveSupplierId((prev) =>
                prev && refRes.suppliers.some((s: any) => String(s.id) === prev)
                  ? prev
                  : String(refRes.suppliers[0]?.id || ''),
              );
            }
            if (Array.isArray(refRes.forwarders)) {
              setRealForwarders(
                refRes.forwarders.map((f: any) => ({
                  id: String(f.id),
                  name: String(f.name || f.id),
                  city: String(f.city || ''),
                  country: 'France',
                  contactName: String(f.name || f.id),
                  email: String(f.email || ''),
                  phone: '',
                  specialties: 'Transport LED',
                  ...(f.avatarUrl ? {avatarUrl: String(f.avatarUrl)} : {}),
                })),
              );
              setActiveForwarderId((prev) =>
                prev && refRes.forwarders.some((f: any) => String(f.id) === prev)
                  ? prev
                  : String(refRes.forwarders[0]?.id || ''),
              );
            }
            if (Array.isArray(refRes.commercials)) {
              const mappedReps: ActorProfile[] = refRes.commercials.map((c: any) => {
                const name = String(c.name || c.email || c.id);
                const initials =
                  name
                    .split(/\s+/)
                    .map((p) => p[0] || '')
                    .join('')
                    .slice(0, 2)
                    .toUpperCase() || 'CO';
                return {
                  id: String(c.id),
                  name,
                  role: 'commercial',
                  roleLabel: 'Commercial',
                  phone: '',
                  email: String(c.email || ''),
                  initials,
                  ...(c.avatarUrl ? {avatarUrl: String(c.avatarUrl)} : {}),
                };
              });
              setRealSalesReps(mappedReps);
              setActiveSalesName((prev) =>
                prev && prev !== 'Commercial' && mappedReps.some((r) => r.name === prev)
                  ? prev
                  : (mappedReps[0]?.name ?? 'Commercial'),
              );
            }
            setCatalogVersion((v) => v + 1);
            try {
              window.localStorage.setItem(
                'pixiatech-ref-cache-v1',
                JSON.stringify({
                  suppliers: SUPPLIERS,
                  forwarders: FORWARDERS,
                  commercials: SALES_REP_PROFILES,
                }),
              );
            } catch {
              // Ignore storage quota error
            }
            if (Array.isArray(refRes.clients) && !cancelled) {
              const mappedClients: Customer[] = refRes.clients.map((c: any) => ({
                id: String(c.id),
                name: String(c.name || c.email || c.id),
                company: String(c.company || ''),
                email: String(c.email || ''),
                phone: String(c.phone || ''),
                billingAddress: String(c.city || ''),
                shippingAddress: String(c.city || ''),
                emailVerified: Boolean(c.emailVerified),
                accessStatus:
                  c.accessStatus === 'provisional' || c.accessStatus === 'disabled'
                    ? c.accessStatus
                    : 'active',
                provisionalToken: String(c.provisionalToken || ''),
                provisionalExpiresAt:
                  typeof c.provisionalExpiresAt === 'string' ? c.provisionalExpiresAt : undefined,
                createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
                updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : new Date().toISOString(),
              }));
              customersRef.current = mappedClients;
              setCustomers(mappedClients);

              // Refresh clients in background if an order introduced a brand-new customer
              void ordersPromise.then(async (freshOrders) => {
                if (cancelled) return;
                const knownIds = new Set(mappedClients.map((c) => c.id));
                const missingFromRef = freshOrders.some(
                  (o: any) => o.customerId && !knownIds.has(String(o.customerId)),
                );
                if (!missingFromRef) return;
                const refreshedRef = await fetch('/api/estimation-new/reference', {
                  credentials: 'same-origin',
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .catch(() => null);
                if (Array.isArray(refreshedRef?.clients) && !cancelled) {
                  const updatedClients: Customer[] = refreshedRef.clients.map((c: any) => ({
                    id: String(c.id),
                    name: String(c.name || c.email || c.id),
                    company: String(c.company || ''),
                    email: String(c.email || ''),
                    phone: String(c.phone || ''),
                    billingAddress: String(c.city || ''),
                    shippingAddress: String(c.city || ''),
                    emailVerified: Boolean(c.emailVerified),
                    accessStatus:
                      c.accessStatus === 'provisional' || c.accessStatus === 'disabled'
                        ? c.accessStatus
                        : 'active',
                    provisionalToken: String(c.provisionalToken || ''),
                    provisionalExpiresAt:
                      typeof c.provisionalExpiresAt === 'string'
                        ? c.provisionalExpiresAt
                        : undefined,
                    createdAt:
                      typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
                    updatedAt:
                      typeof c.updatedAt === 'string' ? c.updatedAt : new Date().toISOString(),
                  }));
                  customersRef.current = updatedClients;
                  setCustomers(updatedClients);
                }
              });
            }
          }
          await ordersPromise;
        } else if (isExternalPartnerRole(actor.role)) {
          const filtered = await fetchServerOrders();
          if (!cancelled) {
            externalOrdersRef.current = filtered;
            setExternalOrders(filtered);
          }
        }
      } catch (err) {
        if (!cancelled) {
          pushToast(
            err instanceof Error
              ? `Impossible de charger les dossiers serveur : ${err.message}`
              : 'Impossible de charger les dossiers serveur.',
          );
        }
      } finally {
        if (!cancelled) hasInitialSyncRef.current = true;
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [mergeServerOrders]);

  // Real-time Firestore listener (same reactivity as legacy quote-requests) across all views
  useEffect(() => {
    if (!firestore) return;
    let active = true;
    let debounceTimer: number | null = null;
    const collections = ['quotes', 'sale_orders', 'rental_orders', 'estimation_new_orders'] as const;
    const initialSeen = new Set<string>();

    const triggerRefresh = () => {
      if (!active) return;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        if (!active) return;
        externalOrdersCacheRef.current = {};
        void fetchServerOrders()
          .then((fresh) => {
            if (!active) return;
            if (isExternalPartnerRole(roleRef.current)) {
              const actor = currentActorRef.current;
              externalOrdersCacheRef.current[`${actor.role}:${actor.id}`] = fresh;
              externalOrdersRef.current = fresh;
              setExternalOrders(fresh);
            } else {
              hasLoadedInitialOrdersRef.current = true;
              mergeServerOrders(fresh);
            }
          })
          .catch(() => {
            // Ignore transient refresh failure on real-time signal
          });
      }, 300);
    };

    const unsubs = collections.map((colName) => {
      const q = query(collection(firestore, colName), limit(50));
      return onSnapshot(
        q,
        () => {
          if (!initialSeen.has(colName)) {
            initialSeen.add(colName);
            return;
          }
          triggerRefresh();
        },
        () => {
          // Ignore permission errors during role transitions / logout
        },
      );
    });

    return () => {
      active = false;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsubs.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // Ignore cleanup errors
        }
      });
    };
  }, [firestore, mergeServerOrders]);

  // Auto-sync bulk effect removed in Phase 5B-3: mutations use unitary endpoints directly.

  // Fetch persistent server access & sharing audit log strictly for admin.
  useEffect(() => {
    if (!auditOpen || role !== 'admin') return;
    let cancelled = false;
    const load = async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        const records = await fetchServerAuditLogs(400);
        if (!cancelled) setServerAuditEntries(records);
      } catch {
        // Keep local audit entries visible
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [auditOpen, role]);

  // Fetch persistent customer call history for internal roles only.
  useEffect(() => {
    if (!isInternal) {
      setCalls([]);
      setCallModalEstimationId(null);
      setCallHistoryEstimationId(null);
      return;
    }
    let cancelled = false;
    const loadCalls = async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        const list = await fetchServerCalls({limit: 500});
        if (!cancelled && list) setCalls(list);
      } catch {
        // Keep current in-memory calls on transient failure
      }
    };
    void loadCalls();
    return () => {
      cancelled = true;
    };
  }, [isInternal, role, activeSalesName]);

  // Hydrate persisted FR/EN/ZH partner language preferences from server.
  useEffect(() => {
    let cancelled = false;
    const loadPartnerLanguages = async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        const langs = await fetchPartnerLanguagesFromServer();
        if (cancelled) return;
        const next: Record<string, PartnerLanguageCode> = {
          ...DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
        };
        for (const [k, v] of Object.entries(langs)) {
          next[k] = normalizePartnerLanguage(v);
        }
        setPartnerLanguages(next);
      } catch {
        // Keep defaults on transient error
      }
    };
    void loadPartnerLanguages();
    return () => {
      cancelled = true;
    };
  }, [role, activeSupplierId, activeForwarderId]);

  const handlePartnerLanguageChange = useCallback(
    (accountId: string, nextLang: PartnerLanguageCode) => {
      const normalized = normalizePartnerLanguage(nextLang);
      setPartnerLanguages((prev) => ({...prev, [accountId]: normalized}));
      void savePartnerLanguageOnServer(accountId, normalized)
        .then((serverMap) => {
          const merged: Record<string, PartnerLanguageCode> = {
            ...DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
          };
          for (const [k, v] of Object.entries(serverMap)) {
            merged[k] = normalizePartnerLanguage(v);
          }
          setPartnerLanguages(merged);
        })
        .catch((err) => {
          pushToast(
            err instanceof Error
              ? err.message
              : 'Impossible d’enregistrer la langue du partenaire.',
            'error',
          );
        });
    },
    [pushToast],
  );

  const handleGlobalLanguageChange = useCallback(
    (nextLang: AppLang) => {
      const normalized = normalizeAppLang(nextLang);
      setAppLang(normalized);
      try {
        window.localStorage.setItem(APP_LANG_STORAGE_KEY, normalized);
      } catch {
        // ignore storage errors
      }
      if (activePartnerAccountId) {
        handlePartnerLanguageChange(activePartnerAccountId, normalized);
      }
    },
    [activePartnerAccountId, handlePartnerLanguageChange],
  );

  const triggerWave = useCallback((wait = 0.28, reverseFirst = false) => {
    setWaveConfig((prev) => ({key: prev.key + 1, wait, reverseFirst}));
  }, []);

  const triggerSlide = useCallback((direction: 1 | -1) => {
    setSlideConfig((prev) => ({key: prev.key + 1, direction}));
  }, []);

  const tabs = useMemo(() => getTabsForView(role, mode), [role, mode]);
  const currentTabDef = useMemo(
    () => tabs.find((t) => t.id === activeTab) ?? tabs[0],
    [tabs, activeTab],
  );

  // Sliding pill indicator inside top role switcher
  useLayoutEffect(() => {
    const indicator = roleIndicatorRef.current;
    const btn = roleBtnRefs.current[role];
    if (!indicator || !btn) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const update = (instant: boolean) => {
      const target = {x: btn.offsetLeft, width: btn.offsetWidth, opacity: 1};
      if (instant || reduced) gsap.set(indicator, target);
      else gsap.to(indicator, {...target, duration: 0.3, ease: 'power3.out', overwrite: true});
    };
    update(!roleIndicatorInitRef.current);
    roleIndicatorInitRef.current = true;
    const onResize = () => update(true);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [role]);

  // Subtle horizontal slide on active tab title matching the tab switch direction
  const titleInitRef = useRef(false);
  useLayoutEffect(() => {
    if (isClient) return;
    const el = titleRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!titleInitRef.current) {
      titleInitRef.current = true;
      gsap.fromTo(
        el,
        {opacity: 0.35, y: 6, filter: 'blur(3px)'},
        {opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.32, ease: 'power3.out', overwrite: true},
      );
      return;
    }
    const dir = slideConfig.direction;
    gsap.fromTo(
      el,
      {opacity: 0.25, x: dir * 16, filter: 'blur(2.5px)'},
      {
        opacity: 1,
        x: 0,
        filter: 'blur(0px)',
        duration: 0.38,
        ease: 'back.out(1.4)',
        clearProps: 'transform,filter',
        overwrite: true,
      },
    );
  }, [currentTabDef.id, mode, role, isClient, slideConfig.direction]);

  // Animated vertical slide between "Chargement..." and rolling dossier count
  useEffect(() => {
    const loadingEl = loadingCountRef.current;
    const readyEl = readyCountRef.current;
    if (!loadingEl || !readyEl) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dots = loadingEl.querySelectorAll('i');

    const ctx = gsap.context(() => {
      if (isWaveBusy) {
        if (reduced) {
          gsap.set(loadingEl, {opacity: 1, yPercent: 0});
          gsap.set(readyEl, {opacity: 0, yPercent: 0});
        } else {
          gsap.to(readyEl, {yPercent: 100, opacity: 0, duration: 0.25, ease: 'power2.in'});
          gsap.fromTo(
            loadingEl,
            {yPercent: -100, opacity: 0},
            {yPercent: 0, opacity: 1, duration: 0.32, ease: 'power3.out'},
          );
          if (dots.length) {
            gsap
              .timeline({repeat: -1})
              .to(dots, {opacity: 0.25, duration: 0.26, stagger: 0.12, ease: 'sine.inOut'})
              .to(dots, {opacity: 1, duration: 0.26, stagger: 0.12, ease: 'sine.inOut'});
          }
        }
      } else {
        setCountRollKey((k) => k + 1);
        if (reduced) {
          gsap.set(loadingEl, {opacity: 0, yPercent: 0});
          gsap.set(readyEl, {opacity: 1, yPercent: 0});
        } else {
          gsap.to(loadingEl, {yPercent: -100, opacity: 0, duration: 0.3, ease: 'power3.in'});
          gsap.fromTo(
            readyEl,
            {yPercent: 100, opacity: 0},
            {yPercent: 0, opacity: 1, duration: 0.45, delay: 0.14, ease: 'back.out(1.9)'},
          );
        }
      }
    });
    return () => ctx.revert();
  }, [isWaveBusy, isClient]);

  const handleReloadClick = () => {
    if (isWaveBusy) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      if (reloadBtnRef.current) {
        gsap
          .timeline()
          .to(reloadBtnRef.current, {scale: 0.93, duration: 0.09, ease: 'power2.out'})
          .to(reloadBtnRef.current, {scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.4)'});
      }
      if (reloadIconRef.current) {
        gsap.fromTo(
          reloadIconRef.current,
          {rotation: 0},
          {rotation: 360, duration: 0.85, ease: 'back.out(1.4)', transformOrigin: '50% 50%'},
        );
      }
    }
    if (isExternal || isInternal) {
      const seq = ++sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() => fetchServerOrders())
        .then((orders) => {
          if (seq !== sessionReqSeqRef.current) return;
          if (isExternalPartnerRole(roleRef.current)) {
            const actor = currentActorRef.current;
            externalOrdersCacheRef.current[`${actor.role}:${actor.id}`] = orders;
            externalOrdersRef.current = orders;
            setExternalOrders(orders);
          } else if (isInternalRef.current) {
            hasLoadedInitialOrdersRef.current = true;
            mergeServerOrders(orders);
          }
        })
        .catch(() => {
          // Keep current view on transient refresh error
        });
    }
    triggerWave(0.95, true);
  };

  // Switch role cleanly and keep valid tab + enforce strict role isolation
  const handleRoleChange = (nextRole: UserRole) => {
    if (nextRole === role) return;
    const prevActor = currentActorRef.current;
    const nextActor = resolveActor(
      nextRole,
      activeSupplierId,
      activeForwarderId,
      activeSalesName,
      activeCustomer,
    );
    setRole(nextRole);
    setSelectedIds(new Set());
    setPage(1);
    setReceiptSubFilter('all');
    setShipmentSubFilter('all');
    setRentalEndFilterActive(false);
    if (nextRole !== 'client') {
      const nextTabs = getTabsForView(nextRole, mode);
      if (!nextTabs.some((t) => t.id === activeTab)) {
        setActiveTab(nextTabs[0].id);
      }
    }
    if (nextRole === 'client') {
      externalOrdersRef.current = [];
      setExternalOrders([]);
      setDetailsState({open: false, isCreating: false, id: null});
      setHistoryId(null);
      setChatId(null);
      setTrackingState({id: null, leg: 'receipt'});
      setPaymentId(null);
      setTransmitModalState(null);
      setReturnId(null);
      setPhotoPreview(null);
      setAuditOpen(false);
      setCustomersOpen(false);
      setHighlightedCustomerId(null);
      setSettingsOpen(false);
      void syncRoleWithServer(nextActor, prevActor);
      return;
    }
    if (nextRole === 'fournisseur' || nextRole === 'transitaire') {
      // Restore cached partner orders if available, otherwise clear so previous-partner data is never shown.
      const cached = externalOrdersCacheRef.current[`${nextActor.role}:${nextActor.id}`] ?? [];
      externalOrdersRef.current = cached;
      setExternalOrders(cached);
      setAuditOpen(false);
      setCustomersOpen(false);
      setHighlightedCustomerId(null);
      setSettingsOpen(false);
      setPaymentId(null);
      setTransmitModalState(null);
      setDetailsState({open: false, isCreating: false, id: null});
      setHistoryId(null);
      setChatId(null);
      setTrackingState({id: null, leg: 'receipt'});
      setReturnId(null);
      setPhotoPreview(null);
      setFilters((f) => ({
        ...f,
        paymentStatus: 'all',
        emailVerified: 'all',
        supplierId: 'all',
        sortBy: f.sortBy === 'amount_desc' || f.sortBy === 'amount_asc' ? 'date_desc' : f.sortBy,
      }));
    } else if (nextRole === 'entrepot') {
      setCustomersOpen(false);
      setHighlightedCustomerId(null);
      setSettingsOpen(false);
      setPaymentId(null);
      setTransmitModalState(null);
    } else if (nextRole === 'commercial') {
      setSettingsOpen(false);
      setTransmitModalState(null);
    }
    void syncRoleWithServer(nextActor, prevActor);
  };

  const handleOpenClientPortal = async (customerId: string) => {
    const prevActor = currentActorRef.current;
    const matched = customersRef.current.find((c) => c.id === customerId) ?? null;
    if (matched && !canRoleAccessCustomerPortalOrLink(roleRef.current, matched.accessStatus)) {
      pushToast(
        'Accès refusé : un commercial ne peut ouvrir l’espace client que pour un compte provisoire.',
        'error',
      );
      return;
    }
    try {
      await ensureServerSession(prevActor);
      await syncServerCustomers(customersRef.current).catch(() => {});
      await fetchCustomerPortalAccess(customerId);
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'Accès refusé à cet espace client.',
        'error',
      );
      return;
    }
    setActiveCustomerId(customerId);
    setCustomersOpen(false);
    setHighlightedCustomerId(null);
    setNotificationsOpen(false);
    setDetailsState({open: false, isCreating: false, id: null});
    setHistoryId(null);
    setChatId(null);
    setTrackingState({id: null, leg: 'receipt'});
    setPaymentId(null);
    setTransmitModalState(null);
    setReturnId(null);
    setPhotoPreview(null);
    setAuditOpen(false);
    setSettingsOpen(false);
    externalOrdersRef.current = [];
    setExternalOrders([]);
    setRole('client');
    if (matched) {
      void syncRoleWithServer(makeCustomerActor(matched), prevActor);
    }
  };

  const clientInitials = useMemo(() => {
    const label =
      activeCustomer?.name || activeCustomer?.company || activeCustomer?.email || 'C';
    const parts = label.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
    }
    return label.slice(0, 2).toUpperCase();
  }, [activeCustomer]);

  const navigateToClientPortalTab = useCallback(
    (
      tab:
        | 'dashboard'
        | 'commandes'
        | 'mes_commandes'
        | 'estimations'
        | 'documents'
        | 'litiges'
        | 'parametres',
    ) => {
      setClientMenuOpen(false);
      setClientPortalTabRequest({tab, nonce: Date.now()});
    },
    [],
  );

  const handleUpdateCustomer = useCallback(
    (customerId: string, patch: Partial<Pick<Customer, 'phone' | 'avatarUrl'>>) => {
      const nowIso = new Date().toISOString();
      setCustomers((prev) => {
        const next = prev.map((c) =>
          c.id === customerId ? {...c, ...patch, updatedAt: nowIso} : c,
        );
        customersRef.current = next;
        void syncServerCustomers(next).catch(() => {});
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (!clientMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (clientMenuRef.current && !clientMenuRef.current.contains(event.target as Node)) {
        setClientMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setClientMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [clientMenuOpen]);

  const handleCopyCustomerLink = async (customer: Customer): Promise<boolean> => {
    if (!canRoleAccessCustomerPortalOrLink(roleRef.current, customer.accessStatus)) {
      pushToast(
        'Accès refusé : un commercial ne peut copier le lien que pour un compte provisoire.',
        'error',
      );
      return false;
    }
    try {
      await ensureServerSession(currentActorRef.current);
      await syncServerCustomers(customersRef.current).catch(() => {});
      const res = await fetchCustomerLink(customer.id);
      const hasCustomerParam =
        res.link.includes('acces=') || res.link.includes('customerId=');
      const resolvedLink = hasCustomerParam
        ? res.link
        : customer.accessStatus === 'provisional' && customer.provisionalToken
          ? `/mon-compte?acces=${encodeURIComponent(customer.provisionalToken)}`
          : `/mon-compte?customerId=${encodeURIComponent(customer.id)}`;
      const url = resolvedLink.startsWith('http')
        ? resolvedLink
        : `${window.location.origin}${resolvedLink}`;
      handleCopyLink(url, `Lien d’accès · ${customer.company || customer.name}`);
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'Accès refusé au lien de cet espace client.',
        'error',
      );
      return false;
    }
  };

  const handleModeChange = (nextMode: EstimationMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setSelectedIds(new Set());
    setPage(1);
    setReceiptSubFilter('all');
    setShipmentSubFilter('all');
    setRentalEndFilterActive(false);
    setActiveStatusCard(null);
    const nextTabs = getTabsForView(role, nextMode);
    if (!nextTabs.some((t) => t.id === activeTab)) {
      setActiveTab(nextTabs[0].id);
    }
    triggerWave(0.28, false);
  };

  const handleTabChange = (tabId: StatusTabId, explicitDirection?: 1 | -1) => {
    if (tabId === activeTab && !activeStatusCard && !rentalEndFilterActive) return;
    const prevIdx = tabs.findIndex((t) => t.id === activeTab);
    const nextIdx = tabs.findIndex((t) => t.id === tabId);
    const direction = explicitDirection ?? getSlideDirection(prevIdx, nextIdx);
    setActiveTab(tabId);
    setReceiptSubFilter('all');
    setShipmentSubFilter('all');
    setRentalEndFilterActive(false);
    setActiveStatusCard(null);
    setSelectedIds(new Set());
    setPage(1);
    triggerSlide(direction);
  };

  const rentalAlertSummary = useMemo(
    () => computeRentalAlertSummary(estimations, nowMs),
    [estimations, nowMs],
  );

  const handleOpenRentalEndAlert = useCallback(() => {
    if (!canRoleSeeRentalEndAlert(roleRef.current)) return;
    const wasDifferentMode = mode !== 'location';
    setMode('location');
    setActiveTab('loue');
    setActiveStatusCard(null);
    setReceiptSubFilter('all');
    setShipmentSubFilter('all');
    setPendingPaymentFilter(null);
    setPendingDossierFilter(null);
    setWarehouseBalanceFilter(null);
    setWarehouseDeliveryFilter(null);
    setSearchQuery('');
    setFilters(DEFAULT_FILTERS);
    setRentalEndFilterActive(true);
    setSelectedIds(new Set());
    setPage(1);
    setNowMs(Date.now());
    if (wasDifferentMode) {
      triggerWave(0.28, false);
    } else {
      triggerSlide(1);
    }
  }, [mode]);

  // Scope dossiers to active role, mode & assignment (external roles exclusively read server-filtered orders)
  const scopedEstimations = useMemo(() => {
    if (isExternal) return externalOrders;
    return estimations.filter((est) => {
      if (isClient) {
        return doesEstimationBelongToCustomer(est, activeCustomer);
      }
      return est.mode === mode;
    });
  }, [estimations, externalOrders, isExternal, isClient, activeCustomer, mode]);

  // Tab counts (single-stage rule: every order appears in exactly one tab per view)
  const tabCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tab of tabs) {
      map[tab.id] = scopedEstimations.filter((e) => {
        if (isSupplier) return matchesSupplierTab(e, tab.id);
        if (isForwarder) return matchesForwarderTab(e, tab.id);
        return matchesStatusTab(e, tab);
      }).length;
    }
    return map;
  }, [tabs, scopedEstimations, isSupplier, isForwarder]);

  // Items matching the active tab (before search/filters)
  const activeTabItems = useMemo(() => {
    return scopedEstimations.filter((e) => {
      if (isSupplier) return matchesSupplierTab(e, currentTabDef.id);
      if (isForwarder) return matchesForwarderTab(e, currentTabDef.id);
      return matchesStatusTab(e, currentTabDef);
    });
  }, [scopedEstimations, currentTabDef, isSupplier, isForwarder]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.channel !== 'all') n += 1;
    if (!isExternal && filters.emailVerified !== 'all') n += 1;
    if (!isExternal && !isClient && filters.paymentStatus !== 'all') n += 1;
    if (!isExternal && !isClient && mode === 'vente' && filters.supplierId !== 'all') n += 1;
    if (filters.dateFrom) n += 1;
    if (filters.dateTo) n += 1;
    if (filters.sortBy !== 'date_desc') n += 1;
    return n;
  }, [filters, isExternal, isClient, mode]);

  // Filtered & sorted items
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseList = activeTabItems;
    const list = baseList.filter((est) => {
      if (!isExternal && activeStatusCard) {
        const pay = computePaymentSummary(est);
        const isExpiredQuote =
          (est.status === 'en_attente' &&
            Boolean(est.expiresAt) &&
            Date.parse(est.expiresAt!) < nowMs) ||
          (est.returnReason || '').toLowerCase().includes('expir');
        if (activeStatusCard === 'en_attente_non_traitees') {
          if (est.status !== 'en_attente' || isExpiredQuote) return false;
        } else if (activeStatusCard === 'en_attente_expirees') {
          if (est.status !== 'en_attente' || !isExpiredQuote) return false;
        } else if (activeStatusCard === 'validation_admin') {
          if (est.status !== 'en_attente_validation_admin') return false;
        } else if (activeStatusCard === 'fournisseur_a_preparer') {
          if (est.status !== 'fournisseur' || Boolean(est.supplierReadyAt) || Boolean(est.pickedUpAt))
            return false;
        } else if (activeStatusCard === 'fournisseur_pretes') {
          if (est.status !== 'fournisseur' || !est.supplierReadyAt || Boolean(est.pickedUpAt))
            return false;
        } else if (activeStatusCard === 'transitaire_a_recuperer') {
          const readyForPickup =
            (est.status === 'fournisseur' &&
              !est.pickedUpAt &&
              Boolean(est.forwarderId) &&
              (Boolean(est.supplierReadyAt) || !est.supplierId)) ||
            (est.status === 'fournisseur' && Boolean(est.supplierReadyAt) && !est.pickedUpAt);
          if (!readyForPickup) return false;
        } else if (activeStatusCard === 'transitaire_en_transit') {
          if (est.status !== 'en_livraison') return false;
        } else if (activeStatusCard === 'entrepot_en_attente') {
          if (est.status !== 'livre') return false;
        } else if (activeStatusCard === 'entrepot_recues') {
          if (est.status !== 'reception_confirmee' && est.status !== 'livraison_client')
            return false;
        } else if (activeStatusCard === 'entrepot_solde_a_encaisser') {
          const isAtWarehouse =
            est.status === 'livre' ||
            est.status === 'reception_confirmee' ||
            est.status === 'livraison_client';
          if (!isAtWarehouse || est.mode !== 'vente' || pay.totalTTC <= 0 || pay.remainingTTC <= 0.01)
            return false;
        } else if (activeStatusCard === 'tab_payees') {
          if (!pay.isFullyPaid && pay.derivedStatus !== 'paye') return false;
        } else if (activeStatusCard === 'tab_a_payer') {
          if (pay.isFullyPaid || pay.derivedStatus === 'paye' || pay.totalTTC <= 0 || pay.remainingTTC <= 0.01)
            return false;
        }
      }
      if (!isExternal && mode === 'vente' && currentTabDef.id === 'en_attente') {
        if (pendingPaymentFilter || pendingDossierFilter) {
          const pay = computePaymentSummary(est);
          if (pendingPaymentFilter) {
            const pStatus = derivePaymentGroupStatus(est, pay).status;
            if (pStatus !== pendingPaymentFilter) return false;
          }
          if (pendingDossierFilter) {
            const dStatuses = deriveDossierGroupStatuses(est, nowMs, pay);
            if (!dStatuses.includes(pendingDossierFilter)) return false;
          }
        }
      }
      if (
        !isExternal &&
        currentTabDef.id === 'entrepot' &&
        (warehouseBalanceFilter || warehouseDeliveryFilter)
      ) {
        const pay = computePaymentSummary(est);
        if (warehouseBalanceFilter) {
          if (deriveBalanceGroupStatus(est, pay) !== warehouseBalanceFilter) return false;
        }
        if (warehouseDeliveryFilter) {
          if (deriveWarehouseDeliveryGroupStatus(est) !== warehouseDeliveryFilter) return false;
        }
      }
      if (
        !isExternal &&
        currentTabDef.id === 'entrepot' &&
        receiptSubFilter !== 'all' &&
        est.status !== receiptSubFilter
      ) {
        return false;
      }
      if (
        !isExternal &&
        currentTabDef.id === 'livraison_client' &&
        shipmentSubFilter !== 'all'
      ) {
        const shipStatus = est.shipments?.[0]?.status ?? 'a_preparer';
        if (shipStatus !== shipmentSubFilter) return false;
      }
      if (
        !isExternal &&
        mode === 'location' &&
        currentTabDef.id === 'loue' &&
        rentalEndFilterActive
      ) {
        const includeTomorrowWhenEmpty = rentalAlertSummary.todayAndOverdueItems.length === 0;
        if (!matchesRentalEndFilter(est, nowMs, includeTomorrowWhenEmpty)) return false;
      }
      if (filters.channel !== 'all' && est.channel !== filters.channel) return false;
      if (!isExternal) {
        if (filters.emailVerified === 'verified' && !est.client?.emailVerified) return false;
        if (filters.emailVerified === 'unverified' && est.client?.emailVerified) return false;
      }
      if (!isExternal && !isClient && filters.paymentStatus !== 'all') {
        if (computePaymentSummary(est).derivedStatus !== filters.paymentStatus) return false;
      }
      if (!isExternal && !isClient && mode === 'vente' && filters.supplierId !== 'all') {
        if (filters.supplierId === 'none' && est.supplierId) return false;
        if (filters.supplierId !== 'none' && est.supplierId !== filters.supplierId) return false;
      }
      if (filters.dateFrom) {
        const createdYmd = (est.createdAt || '').slice(0, 10);
        if (createdYmd < filters.dateFrom) return false;
      }
      if (filters.dateTo) {
        const createdYmd = (est.createdAt || '').slice(0, 10);
        if (createdYmd > filters.dateTo) return false;
      }
      if (q) {
        const haystack = [
          est.number,
          est.orderNumber ?? '',
          ...(!isExternal ? [est.assignedSalesName ?? ''] : []),
          est.client?.name ?? '',
          est.client?.company ?? '',
          est.client?.phone ?? '',
          est.client?.email ?? '',
          est.client?.address ?? '',
          est.visibleDeliveryAddress ?? '',
          ...(!isExternal ? [est.client?.billingAddress ?? ''] : []),
          est.tracking?.carrier ?? '',
          est.tracking?.trackingNumber ?? '',
          est.tracking?.destination ?? '',
          ...(!isExternal
            ? (est.shipments ?? []).map((s) => `${s.carrier} ${s.trackingNumber} ${s.destination}`)
            : []),
          ...(!isExternal ? (est.invoices ?? []).map((i) => i.number) : []),
          ...(est.products ?? []).map((p) => `${p.reference} ${p.name}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (
        !isExternal &&
        mode === 'location' &&
        currentTabDef.id === 'loue' &&
        rentalEndFilterActive
      ) {
        const aEnd = getRentalEndTimestampMs(a.rentalPeriod) ?? Number.MAX_SAFE_INTEGER;
        const bEnd = getRentalEndTimestampMs(b.rentalPeriod) ?? Number.MAX_SAFE_INTEGER;
        if (aEnd !== bEnd) return aEnd - bEnd;
        return a.number.localeCompare(b.number, undefined, {numeric: true});
      }
      if (filters.sortBy === 'date_asc') {
        const diff = (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0);
        if (diff !== 0) return diff;
        return a.number.localeCompare(b.number, undefined, {numeric: true});
      }
      if (filters.sortBy === 'amount_desc' && !isExternal) {
        return safeComputeTotals(b).totalTTC - safeComputeTotals(a).totalTTC;
      }
      if (filters.sortBy === 'amount_asc' && !isExternal) {
        return safeComputeTotals(a).totalTTC - safeComputeTotals(b).totalTTC;
      }
      const createdDiff = (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
      if (createdDiff !== 0) return createdDiff;
      const updatedDiff = (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
      if (updatedDiff !== 0) return updatedDiff;
      return b.number.localeCompare(a.number, undefined, {numeric: true});
    });

    return list;
  }, [
    activeTabItems,
    activeStatusCard,
    pendingPaymentFilter,
    pendingDossierFilter,
    warehouseBalanceFilter,
    warehouseDeliveryFilter,
    rentalEndFilterActive,
    rentalAlertSummary.todayAndOverdueItems.length,
    nowMs,
    isExternal,
    isClient,
    currentTabDef.id,
    receiptSubFilter,
    shipmentSubFilter,
    filters,
    mode,
    searchQuery,
  ]);

  // Summary card totals for active tab (omitted for external partners; excludes TEST simulation rows)
  const tabSummary = useMemo(() => {
    const isNarrowed = filteredItems.length !== activeTabItems.length;
    if (isExternal) {
      return {
        totalCount: activeTabItems.length,
        filteredCount: filteredItems.length,
        selectedCount: 0,
        excludedTestCount: 0,
        isNarrowed,
        totalHT: 0,
        totalTTC: 0,
        filteredTTC: 0,
        selectedHT: 0,
        selectedTTC: 0,
      };
    }
    const realTabItems = activeTabItems.filter((est) => !isTestRental(est));
    const realFilteredItems = filteredItems.filter((est) => !isTestRental(est));
    const excludedTestCount = activeTabItems.length - realTabItems.length;
    const sumOf = (arr: Estimation[]) =>
      arr.reduce(
        (acc, est) => {
          const t = safeComputeTotals(est);
          return {ht: acc.ht + t.totalHT, ttc: acc.ttc + t.totalTTC};
        },
        {ht: 0, ttc: 0},
      );
    const total = sumOf(realTabItems);
    const filtered = isNarrowed ? sumOf(realFilteredItems) : total;
    const selected = realTabItems.filter((est) => selectedIds.has(est.id));
    const selectedTotals = selected.length > 0 ? sumOf(selected) : {ht: 0, ttc: 0};
    return {
      totalCount: activeTabItems.length,
      filteredCount: filteredItems.length,
      selectedCount: selected.length,
      excludedTestCount,
      isNarrowed,
      totalHT: total.ht,
      totalTTC: total.ttc,
      filteredTTC: filtered.ttc,
      selectedHT: selectedTotals.ht,
      selectedTTC: selectedTotals.ttc,
    };
  }, [activeTabItems, filteredItems, selectedIds, isExternal]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safePage, pageSize]);

  // Ensure empty tabs never leave header stuck in "Chargement..."
  useEffect(() => {
    if (pagedItems.length === 0) setIsWaveBusy(false);
  }, [pagedItems.length]);

  const scopedNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (!n.targetRoles.includes(role)) return false;
      if (isSupplier) {
        return !n.targetSupplierId || n.targetSupplierId === activeSupplierId;
      }
      if (isForwarder) {
        return Boolean(n.targetForwarderId && n.targetForwarderId === activeForwarderId);
      }
      if (isClient) {
        return Boolean(activeCustomer && n.targetCustomerId === activeCustomer.id);
      }
      return true;
    });
  }, [
    notifications,
    role,
    isSupplier,
    isForwarder,
    isClient,
    activeSupplierId,
    activeForwarderId,
    activeCustomer,
  ]);

  const unreadNotificationCount = useMemo(
    () => scopedNotifications.filter((n) => !n.read).length,
    [scopedNotifications],
  );

  const eligibleExpiredCount = useMemo(
    () => estimations.filter((e) => isEstimationEligibleForExpiration(e, nowMs)).length,
    [estimations, nowMs],
  );

  const eligibleBalanceReminderCount = useMemo(
    () =>
      estimations.filter((e) => {
        if (e.status === 'corbeille' || e.status === 'archive') return false;
        if (e.paymentConfig?.planType !== 'acompte') return false;
        if (e.paymentConfig?.balanceDue !== 'avant_expedition') return false;
        if (e.balanceReminderSentAt) return false;
        const s = computePaymentSummary(e);
        return s.isDepositSettled && s.remainingTTC > 0.01;
      }).length,
    [estimations],
  );

  const toAuditEntry = (est: Estimation, entry: HistoryEntry): AuditLogEntry => ({
    ...entry,
    estimationId: est.id,
    estimationNumber: est.number,
    orderNumber: est.orderNumber,
    clientLabel: est.client.company || est.client.name || 'Client',
    mode: est.mode,
  });

  const commitAuditEntries = useCallback((entries: AuditLogEntry[]) => {
    if (entries.length === 0) return;
    setAuditLog((prev) => [...entries, ...prev].slice(0, MAX_AUDIT_ENTRIES));
  }, []);

  const pushNotification = useCallback(
    (
      event: NotificationEventType,
      payload: {
        title: string;
        body: string;
        targetRoles: UserRole[];
        targetCustomerId?: string;
        targetSupplierId?: string;
        targetForwarderId?: string;
        estimationId?: string;
        estimationNumber?: string;
        orderNumber?: string;
        createdAt?: string;
      },
    ) => {
      const channels =
        settingsRef.current.channelsByEvent[event] ??
        DEFAULT_SETTINGS.channelsByEvent[event] ??
        [];
      if (channels.length === 0) return;
      const item: AppNotification = {
        id: makeId('notif'),
        event,
        title: payload.title,
        body: payload.body,
        createdAt: payload.createdAt ?? new Date().toISOString(),
        channels: [...channels],
        read: false,
        targetRoles: payload.targetRoles,
        targetCustomerId: payload.targetCustomerId,
        targetSupplierId: payload.targetSupplierId,
        targetForwarderId: payload.targetForwarderId,
        estimationId: payload.estimationId,
        estimationNumber: payload.estimationNumber,
        orderNumber: payload.orderNumber,
      };
      setNotifications((prev) => [item, ...prev].slice(0, MAX_NOTIFICATIONS));
    },
    [],
  );

  // Check scheduled internal call reminders every 60s (never notifies the client).
  useEffect(() => {
    if (!isInternal || calls.length === 0) return;

    const checkReminders = () => {
      const now = Date.now();
      const channels = getChannelsForEvent(settingsRef.current, 'rappel_appel_client', false);
      if (channels.length === 0) return;

      for (const call of calls) {
        if (!call.reminderEnabled || !call.reminderAt) continue;
        if (alertedReminderIdsRef.current.has(call.id)) continue;
        const triggerMs = Date.parse(call.reminderAt);
        if (Number.isNaN(triggerMs) || triggerMs > now) continue;

        alertedReminderIdsRef.current.add(call.id);
        const linkedEst = estimationsRef.current.find((e) => e.id === call.orderId);
        const clientLabel =
          call.customerName || linkedEst?.client?.company || linkedEst?.client?.name || 'Client';
        const orderLabel = call.orderNumber || linkedEst?.orderNumber || linkedEst?.number || '';
        const callbackDate = call.callbackAt ? new Date(call.callbackAt) : new Date(triggerMs);
        const dateStr = formatDateShort(callbackDate.toISOString());
        const timeStr = callbackDate.toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        });

        const fillTemplate = (tpl: string) =>
          tpl
            .split('{{client}}').join(clientLabel)
            .split('{{commande}}').join(orderLabel || 'Dossier')
            .split('{{date}}').join(dateStr)
            .split('{{heure}}').join(timeStr)
            .split('{{montant}}').join('')
            .split('{{lien_paiement}}').join('');

        const appTpl = getResolvedTemplate(
          settingsRef.current,
          'rappel_appel_client',
          'Rappel d’appel client',
          'app',
        );
        const notifTitle = fillTemplate(appTpl.title || 'Rappel d’appel client');
        const notifBody = fillTemplate(appTpl.body);

        pushNotification('rappel_appel_client', {
          title: notifTitle,
          body: notifBody,
          targetRoles: ['admin', 'commercial'],
          estimationId: call.orderId || undefined,
          estimationNumber: linkedEst?.number,
          orderNumber: orderLabel || undefined,
        });

        if (channels.includes('app') && (role === 'admin' || role === 'commercial')) {
          pushToast(`Rappel d’appel : ${clientLabel} (${timeStr})`, 'info');
        }
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(timer);
  }, [calls, isInternal, role, pushNotification, pushToast]);

  const createHistoryEntry = (
    fromStatus: EstimationStatus | null,
    nowIso: string,
    payload: {
      action: HistoryActionType;
      actionLabel: string;
      toStatus: EstimationStatus;
      details?: string;
      changes?: HistoryFieldChange[];
      internalChanges?: HistoryFieldChange[];
      internalPriceDetails?: string;
      internalOnly?: boolean;
    },
    authorOverride?: ActorProfile,
  ): HistoryEntry => ({
    id: makeId('h'),
    timestamp: nowIso,
    author: authorOverride ?? currentActor,
    action: payload.action,
    actionLabel: payload.actionLabel,
    fromStatus,
    toStatus: payload.toStatus,
    details: payload.details,
    changes: payload.changes && payload.changes.length > 0 ? payload.changes : undefined,
    internalChanges:
      payload.internalChanges && payload.internalChanges.length > 0
        ? payload.internalChanges
        : undefined,
    internalPriceDetails: payload.internalPriceDetails,
    internalOnly: payload.internalOnly || undefined,
  });

  // Deterministic mutation updating estimationsRef synchronously so chained edits never drop updates
  const updateEstimationWithAudit = (
    id: string,
    build: (
      item: Estimation,
      nowIso: string,
    ) => {next: Estimation; entry?: HistoryEntry; extraEntries?: HistoryEntry[]} | null,
  ): Estimation | null => {
    const currentList = estimationsRef.current;
    const existing = currentList.find((e) => e.id === id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const result = build(existing, nowIso);
    if (!result) return existing;

    const newEntries = [
      ...(result.extraEntries ?? []),
      ...(result.entry ? [result.entry] : []),
    ];
    const updated: Estimation =
      newEntries.length > 0
        ? {...result.next, history: [...newEntries, ...existing.history]}
        : result.next;
    const nextList = currentList.map((e) => (e.id === id ? updated : e));
    estimationsRef.current = nextList;
    setEstimations(nextList);

    if (
      !suppressUndoRecordRef.current &&
      (result.next.status !== existing.status ||
        result.next.supplierReadyAt !== existing.supplierReadyAt)
    ) {
      const actionLabel =
        result.entry?.actionLabel ||
        `${STATUS_LABELS[existing.status] ?? existing.status} → ${STATUS_LABELS[result.next.status] ?? result.next.status}`;
      setUndoStack((prev) => {
        const nextUndo = [
          {
            id: existing.id,
            number: existing.orderNumber || existing.number,
            actionLabel,
            before: existing,
            after: updated,
          },
          ...prev,
        ].slice(0, 20);
        persistUndoHistory(nextUndo, []);
        return nextUndo;
      });
      setRedoStack([]);
    }

    if (newEntries.length > 0) {
      commitAuditEntries(newEntries.map((entry) => toAuditEntry(updated, entry)));
    }
    return updated;
  };

  // --- Workflow handlers ---
  const handleSaveEstimation = (draft: Estimation, isNew: boolean): Estimation => {
    if (isExternal) return draft;
    const nowIso = new Date().toISOString();
    if (isNew) {
      const cusResult = findOrCreateCustomer(
        customersRef.current,
        draft.client,
        nowIso,
        settingsRef.current.defaultValidityDays,
        draft.customerId || undefined,
      );
      customersRef.current = cusResult.customers;
      setCustomers(cusResult.customers);

      const code = nextEstimationCode(estimationsRef.current);
      const totals = computeTotals(draft);
      const resolvedAssignedSales = isAdmin
        ? draft.assignedSalesName
        : role === 'commercial'
          ? currentActor.name
          : '';
      const baseEst: Estimation = {
        ...draft,
        assignedSalesName: resolvedAssignedSales,
        commercialReadAt: role === 'commercial' ? nowIso : undefined,
        number: code,
        customerId: cusResult.customer.id,
        orderSource: draft.channel === 'boutique' ? 'boutique' : 'estimation',
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt:
          draft.expiresAt ||
          new Date(Date.now() + settingsRef.current.defaultValidityDays * 86400000).toISOString(),
        currentVersion: 1,
      };
      const v1 = buildEstimateVersionSnapshot(baseEst, 1, currentActor.name, nowIso, {
        note: 'Version initiale',
      });
      const creationEntry = createHistoryEntry(null, nowIso, {
        action: 'creation',
        actionLabel: 'Création',
        toStatus: baseEst.status,
        details: `Dossier créé (${baseEst.mode === 'vente' ? 'Vente' : 'Location'}) · ${baseEst.products.length} ligne${baseEst.products.length > 1 ? 's' : ''}.`,
        internalPriceDetails: `Total HT : ${formatCurrency(totals.totalHT)} · TTC : ${formatCurrency(totals.totalTTC)}`,
      });
      const entries: HistoryEntry[] = [creationEntry];
      if (cusResult.created) {
        entries.unshift(
          createHistoryEntry(
            null,
            nowIso,
            {
              action: 'compte',
              actionLabel: 'Compte provisoire créé',
              toStatus: baseEst.status,
              details: `Fiche client provisoire générée pour ${cusResult.customer.email} (lien sécurisé actif ${settingsRef.current.defaultValidityDays} j).`,
              internalOnly: true,
            },
            ACTORS.system,
          ),
        );
      }
      const created: Estimation = {
        ...baseEst,
        versions: [v1],
        history: entries,
      };
      const nextList = [created, ...estimationsRef.current];
      estimationsRef.current = nextList;
      setEstimations(nextList);
      commitAuditEntries(entries.map((entry) => toAuditEntry(created, entry)));
      pushNotification('estimation_creee', {
        title: `Nouvelle estimation ${created.number}`,
        body: `${created.client.company || created.client.name} · ${formatCurrency(totals.totalTTC)} TTC.`,
        targetRoles: ['admin', 'commercial'],
        estimationId: created.id,
        estimationNumber: created.number,
        createdAt: nowIso,
      });
      setMode(created.mode);
      setActiveTab('en_attente');
      setPage(1);
      pushToast(
        cusResult.created
          ? `Dossier ${created.number} créé et fiche client provisoire générée.`
          : `Dossier ${created.number} créé et rattaché à la fiche client existante.`,
      );
      void createEstimationOrderOnServer({
        idempotencyKey: `create-${created.id}-${created.createdAt}`,
        mode: created.mode === 'location' ? 'rental' : 'sale',
        client: created.client as unknown as Record<string, unknown>,
        customerId: created.customerId || undefined,
        notes: (created as any).notes || created.internalNotes || '',
        lines: created.products.map((p) => ({
          productId: (p as any).productId || p.reference || p.id,
          widthM: (p as any).widthM ?? (p.widthMm ? p.widthMm / 1000 : 1),
          heightM: (p as any).heightM ?? (p.heightMm ? p.heightMm / 1000 : 1),
          quantity: p.quantity ?? 1,
        })),
        assignedSalesName: created.assignedSalesName || undefined,
        ...(created.mode === 'location' && created.rentalPeriod
          ? {
              rentalStart: created.rentalPeriod.startDate,
              rentalEnd: created.rentalPeriod.endDate,
              rentalEventLocation: created.rentalPeriod.eventLocation || '',
            }
          : {}),
      })
        .then((res) => {
          if (res?.order) {
            replaceServerOrder(res.order, created.id);
          }
        })
        .catch((err) => {
          pushToast(
            err instanceof Error
              ? `Sauvegarde serveur impossible (${err.message}). Brouillon conservé localement.`
              : 'Sauvegarde serveur impossible. Brouillon conservé localement.',
          );
        });
      return created;
    }

    let hadChanges = false;
    let bumpedVersion: number | null = null;
    const saved = updateEstimationWithAudit(draft.id, (existing, ts) => {
      const effectiveDraft: Estimation = isAdmin
        ? draft
        : {...draft, assignedSalesName: existing.assignedSalesName};
      const diff = diffEstimation(existing, effectiveDraft, isSupplier);
      if (!diff.hasAnyChange) return null;
      hadChanges = true;

      let nextCustomerId = existing.customerId;
      if (!isSupplier && effectiveDraft.client.email.trim()) {
        const synced = findOrCreateCustomer(
          customersRef.current,
          effectiveDraft.client,
          ts,
          settingsRef.current.defaultValidityDays,
        );
        customersRef.current = synced.customers;
        setCustomers(synced.customers);
        nextCustomerId = synced.customer.id;
      }

      let nextVersion = existing.currentVersion;
      let nextVersions = existing.versions;
      const extraEntries: HistoryEntry[] = [];
      if (
        !isSupplier &&
        !(diff.checklistChanged && diff.internalOnly) &&
        existing.lastSentVersion &&
        existing.currentVersion === existing.lastSentVersion
      ) {
        nextVersion = existing.currentVersion + 1;
        bumpedVersion = nextVersion;
        const snap = buildEstimateVersionSnapshot(
          {...effectiveDraft, currentVersion: nextVersion},
          nextVersion,
          currentActor.name,
          ts,
          {note: diff.summary},
        );
        nextVersions = [...existing.versions, snap];
        extraEntries.push(
          createHistoryEntry(existing.status, ts, {
            action: 'version',
            actionLabel: `Version v${nextVersion} créée`,
            toStatus: effectiveDraft.status,
            details: `Nouvelle révision créée suite à la modification d’une estimation déjà envoyée (v${existing.lastSentVersion}).`,
            internalOnly: true,
          }),
        );
      }

      const entry = createHistoryEntry(existing.status, ts, {
        action: 'modification',
        actionLabel: 'Modification',
        toStatus: effectiveDraft.status,
        details: diff.summary,
        changes: diff.changes,
        internalChanges: diff.internalChanges,
        internalPriceDetails: diff.internalPriceDetails,
        internalOnly: diff.internalOnly,
      });
      return {
        next: {
          ...effectiveDraft,
          customerId: nextCustomerId,
          currentVersion: nextVersion,
          versions: nextVersions,
          updatedAt: ts,
        },
        entry,
        extraEntries,
      };
    });

    if (hadChanges && saved) {
      const expectedVersion = typeof (saved as any).version === 'number' ? (saved as any).version : 0;
      void updateEstimationOrderOnServer(saved.id, {
        expectedVersion,
        client: saved.client as unknown as Record<string, unknown>,
        notes: (saved as any).notes ?? saved.internalNotes ?? '',
        mode: saved.mode === 'location' ? 'rental' : 'sale',
        assignedSalesName: saved.assignedSalesName,
      })
        .then((res) => {
          if (res?.order) replaceServerOrder(res.order);
        })
        .catch(() => {
          // Keep local UI responsive; server 409/403 will be surfaced on explicit action
        });
      pushToast(
        bumpedVersion
          ? `Modifications enregistrées pour ${draft.number} (nouvelle version v${bumpedVersion}).`
          : `Modifications enregistrées pour ${draft.number}.`,
      );
    } else {
      pushToast('Aucune modification détectée.', 'info');
    }
    return saved ?? draft;
  };

  const handleSendVersionToClient = (saved: Estimation) => {
    const updated = updateEstimationWithAudit(saved.id, (item, nowIso) => {
      const versions = item.versions ?? [];
      const hasCurrent = versions.some((v) => v.version === item.currentVersion);
      const nextVersions = hasCurrent
        ? versions.map((v) =>
            v.version === item.currentVersion ? {...v, sentAt: nowIso} : v,
          )
        : [
            ...versions,
            buildEstimateVersionSnapshot(item, item.currentVersion, currentActor.name, nowIso, {
              sentAt: nowIso,
            }),
          ];
      const nextStatus: EstimationStatus = item.status;
      return {
        next: {
          ...item,
          status: nextStatus,
          versions: nextVersions,
          lastSentVersion: item.currentVersion,
          lastSentAt: nowIso,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'version',
          actionLabel: `Estimation v${item.currentVersion} envoyée`,
          toStatus: nextStatus,
          details: `Envoyée au client (${item.client.email || 'sans e-mail'}).`,
          internalOnly: true,
        }),
      };
    });
    if (updated) {
      pushNotification('estimation_envoyee', {
        title: `Estimation ${updated.number} (v${updated.currentVersion}) disponible`,
        body: `Votre proposition est prête à consulter dans votre espace client.`,
        targetRoles: ['client'],
        targetCustomerId: updated.customerId,
        estimationId: updated.id,
        estimationNumber: updated.number,
      });
      pushToast(`Estimation ${updated.number} (v${updated.currentVersion}) envoyée au client.`);
    }
  };

  const handleExtendValidity = (estimationId: string, days: number) => {
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const baseMs = Math.max(Date.now(), new Date(item.expiresAt).getTime() || Date.now());
      const nextIso = new Date(baseMs + days * 86400000).toISOString();
      const cus = customersRef.current.find((c) => c.id === item.customerId);
      if (cus && cus.accessStatus === 'provisional') {
        const nextCustomers = customersRef.current.map((c) =>
          c.id === cus.id
            ? {...c, provisionalExpiresAt: nextIso, updatedAt: nowIso}
            : c,
        );
        customersRef.current = nextCustomers;
        setCustomers(nextCustomers);
      }
      return {
        next: {...item, expiresAt: nextIso, updatedAt: nowIso},
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'modification',
          actionLabel: `Validité prolongée (+${days} j)`,
          toStatus: item.status,
          details: `Nouvelle échéance : ${formatDateLongFr(nextIso.slice(0, 10))}.`,
          internalOnly: true,
        }),
      };
    });
    if (updated) {
      pushToast(`Validité de ${updated.number} prolongée de ${days} jours.`);
    }
  };

  const handleResetValidity = (estimationId: string) => {
    let resetDateLabel = '';
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const nextIso = computeResetValidityIso(
        item.createdAt,
        settingsRef.current.defaultValidityDays,
      );
      resetDateLabel = formatDateLongFr(nextIso.slice(0, 10));
      const cus = customersRef.current.find((c) => c.id === item.customerId);
      if (cus && cus.accessStatus === 'provisional') {
        const nextCustomers = customersRef.current.map((c) =>
          c.id === cus.id
            ? {...c, provisionalExpiresAt: nextIso, updatedAt: nowIso}
            : c,
        );
        customersRef.current = nextCustomers;
        setCustomers(nextCustomers);
      }
      return {
        next: {...item, expiresAt: nextIso, updatedAt: nowIso},
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'modification',
          actionLabel: 'Validité réinitialisée',
          toStatus: item.status,
          details: `Échéance remise au ${resetDateLabel} (${settingsRef.current.defaultValidityDays} j par défaut).`,
          internalOnly: true,
        }),
      };
    });
    if (updated) {
      pushToast(`Validité de ${updated.number} réinitialisée (${resetDateLabel}).`, 'info');
    }
  };

  const handleUpdatePaymentConfig = (estimationId: string, config: PaymentConfig) => {
    updateEstimationWithAudit(estimationId, (item, nowIso) => ({
      next: {...item, paymentConfig: config, updatedAt: nowIso},
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'modification',
        actionLabel: 'Modalités de paiement',
        toStatus: item.status,
        details:
          config.planType === 'acompte'
            ? `Acompte ${config.depositValue}${config.depositMode === 'percent' ? ' %' : ' € TTC'} · solde ${config.balanceDue === 'avant_expedition' ? 'avant expédition' : 'à la livraison'}.`
            : 'Paiement intégral à la commande.',
        internalOnly: true,
      }),
    }));
    pushToast('Modalités de paiement enregistrées.', 'info');
  };

  const handleSendPaymentRequest = (
    estimationId: string,
    kind: 'integral' | 'acompte' | 'solde',
    config: PaymentConfig,
  ) => {
    const current = estimationsRef.current.find((e) => e.id === estimationId);
    if (!current) return;
    if (
      current.status === 'en_attente_validation_admin' ||
      current.adminApproval?.status === 'pending'
    ) {
      pushToast(
        'Envoi bloqué : ce dossier attend la validation d’un administrateur.',
        'warning',
      );
      return;
    }
    if (
      kind === 'acompte' &&
      current.adminApproval?.status === 'rejected' &&
      current.adminApproval.rejectedDepositMode === config.depositMode &&
      typeof current.adminApproval.rejectedDepositValue === 'number' &&
      config.depositValue <= current.adminApproval.rejectedDepositValue + 0.01
    ) {
      pushToast(
        'Envoi bloqué : l’administrateur a refusé cet acompte. Augmentez le taux ou le montant.',
        'error',
      );
      return;
    }
    if ((current.paymentRequests ?? []).some((r) => r.kind === kind && r.status === 'en_attente')) {
      pushToast('Une demande de paiement identique est déjà en attente.', 'warning');
      return;
    }
    const summary = computePaymentSummary(
      {...current, paymentConfig: config},
      settingsRef.current.requireFullPaymentBeforeShipment,
    );
    const amountTTC =
      kind === 'acompte' ? Math.min(summary.depositTTC, summary.remainingTTC) : summary.remainingTTC;
    if (amountTTC <= 0.01) {
      pushToast('Aucun montant restant à facturer sur ce dossier.', 'info');
      return;
    }
    const vatRate = current.vatRate ?? 0.2;
    const cleanAmountTTC = roundMoney(amountTTC);
    const amountHT = roundMoney(cleanAmountTTC / (1 + vatRate));
    const vatAmount = roundMoney(cleanAmountTTC - amountHT);
    const fallbackInvoiceNumber = nextInvoiceNumber(estimationsRef.current, false);
    let createdRequest: PaymentRequest | null = null;
    let usedInvoiceNumber = fallbackInvoiceNumber;
    let reusedExistingInvoice = false;

    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const expiresAt = new Date(Date.now() + 14 * 86400000).toISOString();
      const reusableInvoice = (item.invoices ?? []).find(
        (inv) =>
          inv.status === 'emise' &&
          inv.type === kind &&
          Math.abs(inv.amountTTC - cleanAmountTTC) <= 0.01 &&
          !item.paymentRequests.some((r) => r.invoiceId === inv.id && r.status === 'paye'),
      );

      let invoice: Invoice;
      let nextInvoices: Invoice[];
      if (reusableInvoice) {
        reusedExistingInvoice = true;
        usedInvoiceNumber = reusableInvoice.number;
        invoice = {...reusableInvoice, dueAt: expiresAt};
        nextInvoices = (item.invoices ?? []).map((inv) => (inv.id === reusableInvoice.id ? invoice : inv));
      } else {
        usedInvoiceNumber = fallbackInvoiceNumber;
        invoice = {
          id: makeId('inv'),
          number: fallbackInvoiceNumber,
          type: kind,
          status: 'emise',
          issuedAt: nowIso,
          dueAt: expiresAt,
          amountHT,
          vatAmount,
          amountTTC: cleanAmountTTC,
          label: `${INVOICE_TYPE_LABELS[kind]} — ${item.orderNumber || item.number}`,
          estimateVersion: item.currentVersion,
        };
        const cleanedInvoices = (item.invoices ?? []).map((inv) => {
          if (inv.status !== 'emise' || inv.type === 'avoir') return inv;
          const hasOpenOrPaid = item.paymentRequests.some(
            (r) => r.invoiceId === inv.id && (r.status === 'en_attente' || r.status === 'paye'),
          );
          const hasFailedOrExpired = item.paymentRequests.some(
            (r) => r.invoiceId === inv.id && (r.status === 'echec' || r.status === 'expire'),
          );
          return !hasOpenOrPaid && hasFailedOrExpired ? {...inv, status: 'annulee' as const} : inv;
        });
        nextInvoices = [invoice, ...cleanedInvoices];
      }

      const req: PaymentRequest = {
        id: makeId('preq'),
        kind,
        invoiceId: invoice.id,
        invoiceNumber: invoice.number,
        amountTTC: invoice.amountTTC,
        status: 'en_attente',
        paymentUrl: makePaymentUrl(invoice.number),
        sentAt: nowIso,
        sendCount: 1,
        sentByName: currentActor.name,
        lastResentByName: currentActor.name,
        sendHistory: [
          {
            sentAt: nowIso,
            sentByName: currentActor.name,
            ...(item.client?.email ? {sentTo: item.client.email} : {}),
          },
        ],
        expiresAt,
        idempotencyKey: makeId('idk'),
      };
      createdRequest = req;
      const nextStatus: EstimationStatus = item.status;
      const candidate: Estimation = {
        ...item,
        status: nextStatus,
        paymentConfig: config,
        invoices: nextInvoices,
        paymentRequests: [req, ...item.paymentRequests],
        updatedAt: nowIso,
      };
      const nextPayStatus = computePaymentSummary(
        candidate,
        settingsRef.current.requireFullPaymentBeforeShipment,
      ).derivedStatus;
      return {
        next: {...candidate, paymentStatus: nextPayStatus},
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'facture',
          actionLabel: reusedExistingInvoice
            ? 'Nouveau lien de paiement envoyé'
            : `${INVOICE_TYPE_LABELS[kind]} émise`,
          toStatus: nextStatus,
          details: `${invoice.number} · ${formatCurrency(invoice.amountTTC)} TTC ${
            reusedExistingInvoice
              ? '— nouveau lien sécurisé généré sans dupliquer la facture.'
              : 'envoyée par lien sécurisé.'
          }`,
          internalOnly: true,
        }),
      };
    });

    if (updated && createdRequest) {
      pushNotification('paiement_demande', {
        title: reusedExistingInvoice
          ? `Nouveau lien de règlement — ${usedInvoiceNumber}`
          : `${INVOICE_TYPE_LABELS[kind]} ${usedInvoiceNumber} prête`,
        body: `Montant à régler : ${formatCurrency(cleanAmountTTC)} TTC pour ${getDisplayPrimaryRef(updated)}.`,
        targetRoles: ['client'],
        targetCustomerId: updated.customerId,
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: getNotificationOrderNumber(updated),
      });
      pushToast(
        reusedExistingInvoice
          ? `Nouveau lien généré pour la facture ${usedInvoiceNumber} — envoi e-mail en cours…`
          : `Facture ${usedInvoiceNumber} générée — envoi e-mail au client en cours…`,
      );
      const clientEmail = (updated.client?.email ?? '').trim();
      const targetPortalUrl = `/mon-compte?tab=orders`;
      void fetch(`/api/estimation-new/orders/${encodeURIComponent(updated.id)}/payment-request`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: usedInvoiceNumber,
          amountTTC: cleanAmountTTC,
          clientEmail,
          paymentUrl: targetPortalUrl,
          paymentConfig: updated.paymentConfig,
          invoices: updated.invoices,
          paymentRequests: updated.paymentRequests,
          paymentStatus: updated.paymentStatus,
        }),
      })
        .then(async (r) => {
          const data = (await r.json().catch(() => ({}))) as {
            emailSent?: boolean;
            emailError?: string;
            sentTo?: string;
          };
          if (r.ok && data.emailSent) {
            pushToast(`E-mail de paiement envoyé à ${data.sentTo || clientEmail}.`, 'info');
          } else if (data.emailError) {
            pushToast(`Lien enregistré, mais e-mail non envoyé : ${data.emailError}`, 'warning');
          }
        })
        .catch(() => {
          pushToast('Lien enregistré localement, erreur réseau lors de l’envoi e-mail.', 'warning');
        });
    }
  };

  const handleRecordManualPayment = async (
    estimationId: string,
    amountTTC: number,
    reference: string,
    receiptPhoto?: {url: string; fileName: string; uploadedAt: string},
  ): Promise<boolean> => {
    if (!canManagePayments(role)) return false;
    const current = estimationsRef.current.find((e) => e.id === estimationId);
    if (!current) return false;
    if (
      current.status === 'en_attente_validation_admin' ||
      current.adminApproval?.status === 'pending'
    ) {
      pushToast(
        'Encaissement bloqué : validation administrateur requise avant d’enregistrer un virement.',
        'warning',
      );
      return false;
    }
    if (
      current.paymentConfig?.planType === 'acompte' &&
      (current.payments?.length ?? 0) === 0 &&
      current.adminApproval?.status === 'rejected' &&
      current.adminApproval.rejectedDepositMode === current.paymentConfig?.depositMode &&
      typeof current.adminApproval.rejectedDepositValue === 'number' &&
      (current.paymentConfig?.depositValue ?? 0) <= current.adminApproval.rejectedDepositValue + 0.01
    ) {
      pushToast(
        'Encaissement bloqué : l’administrateur a refusé cet acompte. Augmentez le taux ou le montant.',
        'error',
      );
      return false;
    }
    const summary = computePaymentSummary(
      current,
      settingsRef.current.requireFullPaymentBeforeShipment,
    );
    const cleanAmount = roundMoney(amountTTC);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0.01) {
      pushToast('Indiquez un montant supérieur à 0 €.', 'warning');
      return false;
    }
    if (cleanAmount > summary.remainingTTC + 0.01) {
      pushToast('Le montant dépasse le reste à payer sur ce dossier.', 'warning');
      return false;
    }

    const cleanRef = reference.trim();
    if (!cleanRef) {
      pushToast('La référence du reçu bancaire est obligatoire.', 'warning');
      return false;
    }
    const dup = findDuplicateBankReference(estimationId, cleanRef, estimationsRef.current);
    if (dup) {
      pushToast(
        `Cette référence bancaire est déjà utilisée sur la commande ${dup.orderRef}.`,
        'error',
      );
      return false;
    }

    try {
      await ensureServerSession(currentActorRef.current);
      const currentTarget = estimationsRef.current.find((e) => e.id === estimationId);
      const expectedVersion = typeof (currentTarget as any)?.version === 'number' ? (currentTarget as any).version : 0;
      const res = await validateOrderPaymentOnServer(estimationId, {
        expectedVersion,
        amountTTC: cleanAmount,
        method: 'virement',
        reference: cleanRef,
        ...(receiptPhoto
          ? {
              receiptPhoto: receiptPhoto.url,
              receiptPhotoName: receiptPhoto.fileName,
            }
          : {}),
      });
      const updatedOrder = res.order;
      const nextList = estimationsRef.current.map((e) =>
        e.id === updatedOrder.id ? updatedOrder : e,
      );
      suppressNextSyncRef.current = true;
      estimationsRef.current = nextList;
      setEstimations(nextList);

      const activatedRaw = res.activatedCustomer as unknown as Customer | null;
      if (activatedRaw && activatedRaw.id) {
        const nextCustomers = customersRef.current.map((c) =>
          c.id === activatedRaw.id ? {...c, ...activatedRaw, accessStatus: 'active' as const} : c,
        );
        customersRef.current = nextCustomers;
        setCustomers(nextCustomers);
      }

      const refLabel = getDisplayPrimaryRef(updatedOrder);
      pushNotification('paiement_confirme', {
        title: `Paiement validé — ${refLabel}`,
        body: `${formatCurrency(cleanAmount)} TTC confirmés (réf. ${cleanRef}).`,
        targetRoles: ['admin', 'commercial'],
        estimationId: updatedOrder.id,
        estimationNumber: updatedOrder.number,
        orderNumber: getNotificationOrderNumber(updatedOrder),
      });
      pushNotification('paiement_confirme', {
        title: 'Paiement confirmé',
        body: `Votre règlement de ${formatCurrency(cleanAmount)} TTC pour ${refLabel} est validé.`,
        targetRoles: ['client'],
        targetCustomerId: updatedOrder.customerId,
        estimationId: updatedOrder.id,
        estimationNumber: updatedOrder.number,
        orderNumber: getNotificationOrderNumber(updatedOrder),
      });
      if (activatedRaw && activatedRaw.id) {
        pushNotification('compte_active', {
          title: 'Votre compte client PixiaTech est activé',
          body: `Votre paiement est validé : votre compte permanent est désormais actif.`,
          targetRoles: ['client'],
          targetCustomerId: activatedRaw.id,
          estimationId: updatedOrder.id,
          estimationNumber: updatedOrder.number,
          orderNumber: getNotificationOrderNumber(updatedOrder),
        });
      }

      const statusHint =
        updatedOrder.status === 'en_attente'
          ? ' Vous pouvez maintenant passer ce dossier en Traité.'
          : '';
      pushToast(
        `Encaissement de ${formatCurrency(cleanAmount)} TTC validé${
          activatedRaw ? ' · Compte client activé' : ''
        }.${statusHint}`,
      );
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible de valider cet encaissement.',
        'error',
      );
      return false;
    }
  };

  const handleResendPaymentRequest = (estimationId: string, requestId: string) => {
    let resentReq: PaymentRequest | null = null;
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const target = item.paymentRequests.find((r) => r.id === requestId);
      if (!target) return null;
      const minExp = Date.now() + 7 * 86400000;
      const nextExp = new Date(
        Math.max(new Date(target.expiresAt).getTime() || 0, minExp),
      ).toISOString();
      const prevCount = target.sendCount ?? 1;
      const nextCount = prevCount + 1;
      const prevHistory = Array.isArray(target.sendHistory) && target.sendHistory.length > 0
        ? target.sendHistory
        : [{sentAt: target.sentAt, sentByName: target.sentByName || currentActor.name}];
      const updatedReq: PaymentRequest = {
        ...target,
        lastResentAt: nowIso,
        sendCount: nextCount,
        sentByName: target.sentByName || currentActor.name,
        lastResentByName: currentActor.name,
        sendHistory: [
          {
            sentAt: nowIso,
            sentByName: currentActor.name,
            ...(item.client?.email ? {sentTo: item.client.email} : {}),
          },
          ...prevHistory,
        ],
        expiresAt: nextExp,
      };
      resentReq = updatedReq;
      return {
        next: {
          ...item,
          paymentRequests: item.paymentRequests.map((r) =>
            r.id === requestId ? updatedReq : r,
          ),
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'facture',
          actionLabel: `Lien de paiement renvoyé (envoi #${nextCount})`,
          toStatus: item.status,
          details: `Relance #${nextCount} envoyée par ${currentActor.name} pour ${target.invoiceNumber} (${formatCurrency(target.amountTTC)} TTC).`,
          internalOnly: true,
        }),
      };
    });
    if (updated && resentReq) {
      const reqSnapshot = resentReq as PaymentRequest;
      pushNotification('paiement_demande', {
        title: `Rappel — facture ${reqSnapshot.invoiceNumber}`,
        body: `Votre lien sécurisé de règlement est disponible dans votre espace client.`,
        targetRoles: ['client'],
        targetCustomerId: updated.customerId,
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: getNotificationOrderNumber(updated),
      });
      pushToast(`Renvoi de l’e-mail en cours (${reqSnapshot.invoiceNumber})…`, 'info');
      const clientEmail = (updated.client?.email ?? '').trim();
      void fetch(`/api/estimation-new/orders/${encodeURIComponent(updated.id)}/payment-request`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: reqSnapshot.invoiceNumber,
          amountTTC: reqSnapshot.amountTTC,
          clientEmail,
          paymentUrl: '/mon-compte?tab=orders',
          paymentConfig: updated.paymentConfig,
          invoices: updated.invoices,
          paymentRequests: updated.paymentRequests,
          paymentStatus: updated.paymentStatus,
        }),
      })
        .then(async (r) => {
          const data = (await r.json().catch(() => ({}))) as {
            emailSent?: boolean;
            emailError?: string;
            sentTo?: string;
          };
          if (r.ok && data.emailSent) {
            pushToast(
              `E-mail renvoyé (#${reqSnapshot.sendCount ?? 2}) à ${data.sentTo || clientEmail}.`,
              'info',
            );
          } else if (data.emailError) {
            pushToast(`Relance enregistrée, mais e-mail non envoyé : ${data.emailError}`, 'warning');
          }
        })
        .catch(() => {
          pushToast('Relance enregistrée localement, erreur réseau lors de l’envoi e-mail.', 'warning');
        });
    }
  };

  const handleDeclarePayment = async (
    estimationId: string,
    requestId?: string,
    note?: string,
    proof?: PaymentProofAttachment,
  ): Promise<void> => {
    const previousList = estimationsRef.current;
    const nowIso = new Date().toISOString();
    // Optimistic update so Client and Admin views reflect the declaration immediately
    const optimisticList = previousList.map((e) => {
      if (e.id !== estimationId) return e;
      let matched = false;
      const nextReqs = (e.paymentRequests ?? []).map((r) => {
        const isTarget = requestId ? r.id === requestId : !matched && r.status === 'en_attente';
        if (!isTarget) return r;
        matched = true;
        return {
          ...r,
          status: 'declare' as const,
          declaredAt: nowIso,
          declaredBy: e.client?.name || e.client?.company || 'Client',
          ...(note ? {declaredNote: note} : {}),
          ...(proof ? {declaredProof: proof} : {}),
        };
      });
      return {
        ...e,
        paymentDeclared: true,
        paymentStatus: 'paiement_declare' as const,
        paymentRequests: nextReqs,
        updatedAt: nowIso,
      };
    });
    suppressNextSyncRef.current = true;
    estimationsRef.current = optimisticList;
    setEstimations(optimisticList);

    try {
      await ensureServerSession(currentActorRef.current);
      const res = await declareOrderPaymentOnServer(estimationId, {requestId, note, proof});
      const updated = res.order;
      const nextList = estimationsRef.current.map((e) =>
        e.id === updated.id ? updated : e,
      );
      suppressNextSyncRef.current = true;
      estimationsRef.current = nextList;
      setEstimations(nextList);
      const refLabel = getDisplayPrimaryRef(updated);
      pushNotification('paiement_declare', {
        title: `Paiement déclaré par le client — ${refLabel}`,
        body: `Le client a indiqué avoir effectué le virement. Vérifiez le relevé bancaire puis validez l’encaissement.${
          proof ? ' Justificatif joint.' : ''
        }${note?.trim() ? ` Note : ${note.trim()}` : ''}`,
        targetRoles: ['admin', 'commercial'],
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: getNotificationOrderNumber(updated),
      });
      pushToast(
        'Votre déclaration de paiement a été transmise. Notre équipe vérifiera le relevé bancaire avant activation.',
        'info',
      );
    } catch (err) {
      suppressNextSyncRef.current = true;
      estimationsRef.current = previousList;
      setEstimations(previousList);
      pushToast(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer la déclaration de paiement.',
        'error',
      );
    }
  };

  const applyServerOrderUpdate = (updated: Estimation) => {
    const nextList = estimationsRef.current.map((e) => (e.id === updated.id ? updated : e));
    suppressNextSyncRef.current = true;
    estimationsRef.current = nextList;
    setEstimations(nextList);
  };

  const handleChangePaymentStatus = async (
    orderId: string,
    nextStatus: PaymentGroupStatus,
    reason?: string,
  ): Promise<boolean> => {
    try {
      await ensureServerSession(currentActorRef.current);
      const res = await updateOrderPaymentStatusOnServer(orderId, {nextStatus, reason});
      applyServerOrderUpdate(res.order);
      pushToast(`Statut de paiement mis à jour : ${PAYMENT_GROUP_META[nextStatus].label}.`, 'success');
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible de modifier le statut de paiement.',
        'error',
      );
      return false;
    }
  };

  const handleChangeDossierStatus = async (
    orderId: string,
    targetStatus: DossierGroupStatus,
    enabled: boolean,
    reason?: string,
  ): Promise<boolean> => {
    try {
      await ensureServerSession(currentActorRef.current);
      const currentTarget = estimationsRef.current.find((e) => e.id === orderId);
      const expectedVersion = typeof (currentTarget as any)?.version === 'number' ? (currentTarget as any).version : 0;
      const res = await updateOrderDossierStatusOnServer(orderId, {expectedVersion, targetStatus, enabled, reason});
      applyServerOrderUpdate(res.order);
      pushToast(
        `État de dossier : ${enabled ? 'ajouté' : 'retiré'} (${DOSSIER_GROUP_META[targetStatus].label}).`,
        'success',
      );
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible de modifier l’état du dossier.',
        'error',
      );
      return false;
    }
  };

  const handleMarkPaymentNotReceived = async (
    orderId: string,
    reason: string,
    sendEmail: boolean,
  ): Promise<boolean> => {
    try {
      await ensureServerSession(currentActorRef.current);
      const res = await markPaymentNotReceivedOnServer(orderId, {reason, sendEmail});
      applyServerOrderUpdate(res.order);
      if (sendEmail) {
        const refLabel = getDisplayPrimaryRef(res.order);
        pushNotification('paiement_echec', {
          title: `Virement non reçu — ${refLabel}`,
          body: `Nous n’avons pas encore identifié votre virement (${reason}). Un nouveau lien de paiement est disponible dans votre espace client.`,
          targetRoles: ['client'],
          targetCustomerId: res.order.customerId,
          estimationId: res.order.id,
          estimationNumber: res.order.number,
          orderNumber: getNotificationOrderNumber(res.order),
        });
      }
      pushToast(
        sendEmail
          ? 'Statut remis sur Lien envoyé et relance email envoyée au client.'
          : 'Statut remis sur Lien envoyé.',
        'info',
      );
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible de signaler le paiement non reçu.',
        'error',
      );
      return false;
    }
  };

  const handleRequestTransfer = async (
    orderId: string,
    toSalesName: string,
    reason: string,
  ): Promise<boolean> => {
    try {
      await ensureServerSession(currentActorRef.current);
      const res = await requestOrderTransferOnServer(orderId, {toSalesName, reason});
      applyServerOrderUpdate(res.order);
      pushToast(`Demande de transfert envoyée vers ${toSalesName}.`, 'info');
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible d’envoyer la demande de transfert.',
        'error',
      );
      return false;
    }
  };

  const handleDecideTransfer = async (
    orderId: string,
    decision: 'approved' | 'rejected',
    comment?: string,
  ): Promise<boolean> => {
    try {
      await ensureServerSession(currentActorRef.current);
      const res = await decideOrderTransferOnServer(orderId, {decision, comment});
      applyServerOrderUpdate(res.order);
      pushToast(
        decision === 'approved'
          ? 'Transfert approuvé et dossier réassigné.'
          : 'Demande de transfert refusée.',
        'success',
      );
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la décision de transfert.',
        'error',
      );
      return false;
    }
  };

  const handleValidate = (est: Estimation): boolean => {
    if (!canManagePayments(role)) return false;
    const current = estimationsRef.current.find((e) => e.id === est.id) ?? est;
    const summary = computePaymentSummary(
      current,
      settingsRef.current.requireFullPaymentBeforeShipment,
    );
    if (current.status === 'en_attente' && !isPaidEnoughToProcess(current, summary)) {
      pushToast(
        'Paiement client validé requis avant de passer ce dossier en Traité.',
        'warning',
      );
      return false;
    }
    void (async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        const expectedVersion = typeof (current as any).version === 'number' ? (current as any).version : 0;
        const res = await validateOrderToTraiteOnServer(current.id, expectedVersion);
        const serverOrder = res.order;
        animateOrderToTab(serverOrder.id, 'traite', () => {
          const nextList = estimationsRef.current.map((e) =>
            e.id === serverOrder.id ? serverOrder : e,
          );
          suppressNextSyncRef.current = true;
          estimationsRef.current = nextList;
          setEstimations(nextList);
          pushToast(
            `${res.orderNumber || getDisplayPrimaryRef(serverOrder)} passé en Traité par ${currentActor.name}.`,
          );
          return true;
        });
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : 'Paiement client validé requis avant de passer en Traité.',
          'error',
        );
      }
    })();
    return true;
  };

  const handleSupplierAutoRead = useCallback(
    (est: Estimation) => {
      if (!isSupplier || est.supplierReadAt) return;
      if (supplierAutoReadInFlightRef.current.has(est.id)) return;
      supplierAutoReadInFlightRef.current.add(est.id);
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() =>
          runSupplierAction(est.id, 'read', {
            supplierPrepMaxDays: settingsRef.current.defaultSupplierPrepMaxDays ?? 3,
          }),
        )
        .then((updated) => {
          if (seq === sessionReqSeqRef.current) replaceExternalOrder(updated);
        })
        .catch(() => {
          supplierAutoReadInFlightRef.current.delete(est.id);
        });
    },
    [isSupplier, replaceExternalOrder],
  );

  const handleCommercialAutoRead = useCallback(
    (est: Estimation) => {
      if (roleRef.current !== 'commercial') return;
      if (est.commercialReadAt) return;
      if (!isOrderVisibleToCommercial(est, currentActorRef.current.name)) return;
      if (commercialAutoReadInFlightRef.current.has(est.id)) return;
      commercialAutoReadInFlightRef.current.add(est.id);
      const nowIso = new Date().toISOString();
      const nextList = estimationsRef.current.map((item) =>
        item.id === est.id && !item.commercialReadAt
          ? {...item, commercialReadAt: nowIso, updatedAt: nowIso}
          : item,
      );
      estimationsRef.current = nextList;
      setEstimations(nextList);
      void ensureServerSession(currentActorRef.current)
        .then(() => markServerOrderCommercialRead(est.id))
        .then((updated) => {
          replaceServerOrder(updated);
        })
        .catch(() => {
          commercialAutoReadInFlightRef.current.delete(est.id);
        });
    },
    [replaceServerOrder],
  );

  const handleSupplierMarkReady = useCallback(
    (est: Estimation) => {
      if (!isSupplier) return;
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() => runSupplierAction(est.id, 'ready'))
        .then((updated) => {
          if (seq === sessionReqSeqRef.current) replaceExternalOrder(updated);
          const ref = updated.orderNumber || updated.number;
          if (updated.forwarderId) {
            pushNotification('commande_transitaire', {
              title: `Commande prête à enlever · ${ref}`,
              body: `Le fournisseur a marqué la commande prête à être livrée. Vous pouvez désormais confirmer l’enlèvement.`,
              targetRoles: ['transitaire'],
              targetForwarderId: updated.forwarderId,
              estimationId: updated.id,
              estimationNumber: updated.number,
              orderNumber: updated.orderNumber,
            });
          }
          pushNotification('commande_fournisseur', {
            title: `Commande prête · ${ref}`,
            body: `${currentActor.name} a marqué la commande prête à être livrée.`,
            targetRoles: ['admin', 'commercial', 'entrepot'],
            estimationId: updated.id,
            estimationNumber: updated.number,
            orderNumber: updated.orderNumber,
          });
          pushToast(`${ref} marquée comme prête à être livrée.`);
          focusOrderInTab(updated.id, 'prete');
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Impossible de marquer la commande prête.',
            'error',
          );
        });
    },
    [isSupplier, replaceExternalOrder, pushNotification, pushToast, currentActor.name],
  );

  const handleSupplierSetPrepDays = useCallback(
    async (est: Estimation, days: number, delayReason?: string): Promise<void> => {
      if (!isSupplier) return;
      const seq = sessionReqSeqRef.current;
      try {
        await ensureServerSession(currentActorRef.current);
        const plannedSupplierDays =
          est.supplierPlannedLeadDays ?? settingsRef.current.defaultSupplierLeadDays ?? 10;
        const {order: updated, delayMeta} = await runSupplierActionWithMeta(
          est.id,
          'set_prep_days',
          {
            days,
            plannedSupplierDays,
            ...(delayReason?.trim() ? {delayReason: delayReason.trim()} : {}),
            forwarderLeadDays: settingsRef.current.defaultForwarderLeadDays ?? 6,
            warehouseControlDays: settingsRef.current.defaultInternalLeadDays ?? 2,
          },
        );
        if (seq === sessionReqSeqRef.current) replaceExternalOrder(updated);
        const ref = getDisplayPrimaryRef(updated);
        if (delayMeta) {
          pushToast(`${ref} : ${delayMeta.message}`, 'warning');
          pushNotification('retard_fournisseur', {
            title: delayMeta.exceedsHistorical
              ? `Délai fournisseur inhabituel · ${ref}`
              : `Délai fournisseur dépassé · ${ref}`,
            body: `${activeSupplier.name} a saisi ${days} j. ${delayMeta.message} Cause : ${delayMeta.delayReason}`,
            targetRoles: ['admin'],
            estimationId: est.id,
            orderNumber: updated.orderNumber,
          });
        } else {
          pushToast(`Délai de préparation confirmé pour ${ref} : ${days} jour(s).`);
        }
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Impossible d’enregistrer le délai de préparation.',
          'error',
        );
      }
    },
    [isSupplier, replaceExternalOrder, pushToast, pushNotification, activeSupplier.name],
  );

  const handleMarkRented = (est: Estimation) => {
    const current = estimationsRef.current.find((e) => e.id === est.id) ?? est;
    if (!canTransitionToOrderStatus(current as unknown as Record<string, unknown>, 'loue')) {
      pushToast(
        'Paiement client validé (acompte réglé ou payé) requis avant de passer en Loué.',
        'warning',
      );
      return;
    }
    animateOrderToTab(est.id, 'loue', () => {
      updateEstimationWithAudit(est.id, (item, nowIso) => ({
        next: {...item, status: 'loue', updatedAt: nowIso},
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'location_activee',
          actionLabel: 'Passé en Loué',
          toStatus: 'loue',
        }),
      }));
      pushToast(`${est.number} passé en Loué.`);
      return true;
    });
  };

  const handleMarkRentalReturned = (est: Estimation) => {
    const current = estimationsRef.current.find((e) => e.id === est.id) ?? est;
    const actor = currentActorRef.current;
    if (!canMarkRentalReturned(current, roleRef.current, actor.name)) {
      pushToast(
        'Action réservée au responsable du dossier et à l’administrateur.',
        'error',
      );
      return;
    }
    const prevStatusLabel = STATUS_LABELS[current.status];
    const nextStatusLabel = STATUS_LABELS.termine;
    animateOrderToTab(est.id, 'archive', () => {
      updateEstimationWithAudit(est.id, (item, nowIso) => ({
        next: {
          ...item,
          previousStatus: item.status,
          status: 'termine',
          updatedAt: nowIso,
          rentalInspection: {
            ...(item.rentalInspection ?? {preStatus: 'pret'}),
            postStatus: 'pret',
            postCheckedBy: actor.name,
            postCheckedAt: nowIso,
          },
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'location_terminee',
          actionLabel: 'Matériel récupéré',
          toStatus: 'termine',
          details: `Retour enregistré par ${actor.name} le ${formatDateTime(nowIso, true)}. Statut : ${prevStatusLabel} → ${nextStatusLabel}.`,
          changes: [{field: 'Statut', from: prevStatusLabel, to: nextStatusLabel}],
        }),
      }));
      void flushInternalSync();
      pushToast(`${getDisplayPrimaryRef(current)} marqué comme Terminé (matériel récupéré).`);
      return true;
    });
  };

  const handleOpenDetails = (est: Estimation) => {
    if (isSupplier) {
      // Part E #1: Supplier opens the dossier freely without any blocking modal.
      handleSupplierAutoRead(est);
    } else if (role === 'commercial') {
      handleCommercialAutoRead(est);
    }
    setDetailsState({open: true, isCreating: false, id: est.id});
    if (isExternal) {
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() => fetchServerOrderById(est.id))
        .then((fresh) => {
          if (seq === sessionReqSeqRef.current && isExternalPartnerRole(roleRef.current)) {
            replaceExternalOrder(fresh);
          }
        })
        .catch((err) => {
          if (seq === sessionReqSeqRef.current) {
            pushToast(
              err instanceof Error ? err.message : 'Impossible d’ouvrir cette fiche.',
              'error',
            );
          }
        });
    }
  };

  const refreshDefaultSharePerms = useCallback(async () => {
    if (role !== 'admin' && role !== 'commercial') return;
    try {
      await ensureServerSession(currentActorRef.current);
      const loaded = await fetchDefaultSharePermissions();
      setDefaultSharePerms(loaded);
    } catch {
      // Keep last known defaults (empty/off until first server save)
    }
  }, [role]);

  useEffect(() => {
    if (canTransmit) {
      void refreshDefaultSharePerms();
    }
  }, [canTransmit, refreshDefaultSharePerms, settingsOpen]);

  // Compact signature so server-side counts refresh whenever any order status or payment changes.
  const orderCountsSignature = useMemo(
    () =>
      estimations
        .map(
          (e) =>
            `${e.id}:${e.status}:${e.supplierReadyAt ? 1 : 0}:${e.pickedUpAt ? 1 : 0}:${e.deliveredAt ? 1 : 0}:${e.payments?.length ?? 0}`,
        )
        .join('|'),
    [estimations],
  );

  // Refresh authoritative server-side order counts (strictly scoped by role/partner on server).
  useEffect(() => {
    if (role === 'client') {
      setServerOrderCounts(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await ensureServerSession(currentActorRef.current);
          const counts = await fetchOrderCounts(mode);
          if (active) setServerOrderCounts(counts);
        } catch {
          // Keep last known server counts if offline
        }
      })();
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [role, mode, activeSupplierId, activeForwarderId, orderCountsSignature, externalOrders.length]);

  // Load authoritative settings (general + alertes + marginRisk) from Firestore on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        const [serverGeneral, serverMargin] = await Promise.all([
          fetchGeneralSettingsFromServer().catch(() => null),
          role === 'admin' ? fetchServerMarginSettings().catch(() => null) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (serverGeneral || serverMargin) {
          setSettings((prev) => {
            const sg = (serverGeneral ?? {}) as Partial<PixiaTechSettings>;
            const next: PixiaTechSettings = {
              ...DEFAULT_SETTINGS,
              ...prev,
              ...sg,
              channelsByEvent: {
                ...DEFAULT_SETTINGS.channelsByEvent,
                ...(prev.channelsByEvent ?? {}),
                ...(sg.channelsByEvent ?? {}),
              },
              ...(serverMargin ? {marginRisk: serverMargin} : {}),
            };
            settingsRef.current = next;
            return next;
          });
        }
      } catch {
        // Keep local settings when offline
      }
    })();
    return () => {
      active = false;
    };
  }, [role]);

  const generalSettingsSaveTimerRef = useRef<number | null>(null);
  const handleSettingsChange = useCallback(
    (next: PixiaTechSettings) => {
      const prevMargin = settingsRef.current.marginRisk;
      settingsRef.current = next;
      setSettings(next);
      if (roleRef.current === 'admin') {
        if (generalSettingsSaveTimerRef.current !== null) {
          window.clearTimeout(generalSettingsSaveTimerRef.current);
        }
        generalSettingsSaveTimerRef.current = window.setTimeout(() => {
          generalSettingsSaveTimerRef.current = null;
          void (async () => {
            try {
              await ensureServerSession(currentActorRef.current);
              await saveGeneralSettingsOnServer(
                settingsRef.current as unknown as Record<string, unknown>,
              );
            } catch {
              // Keep local copy; server sync will retry on next change
            }
          })();
        }, 250);

        if (
          next.marginRisk &&
          JSON.stringify(prevMargin) !== JSON.stringify(next.marginRisk)
        ) {
          void (async () => {
            try {
              if (!next.marginRisk) return;
              await ensureServerSession(currentActorRef.current);
              await saveServerMarginSettings(next.marginRisk);
            } catch {
              // Keep local copy; server sync will retry on next change
            }
          })();
        }
      }
    },
    [],
  );

  const handleSaveDefaultSharePerms = useCallback(
    async (next: {
      applyToAll: boolean;
      supplier: RecipientPermissions;
      forwarder: RecipientPermissions;
    }) => {
      if (!canTransmit) {
        throw new Error('Seuls l’administrateur et le commercial peuvent modifier ces réglages.');
      }
      setIsSavingDefaults(true);
      try {
        await ensureServerSession(currentActorRef.current);
        const saved = await saveDefaultSharePermissions(next);
        setDefaultSharePerms(saved);
        if (saved.applyToAll) {
          const nextList = estimationsRef.current.map((e) => {
            if (e.sharePermissions?.isException === true) return e;
            return {
              ...e,
              sharePermissions: {
                ...(e.sharePermissions ?? {destination: 'warehouse'}),
                supplier: saved.supplier,
                forwarder: saved.forwarder,
                isException: false,
              },
            };
          });
          suppressNextSyncRef.current = true;
          estimationsRef.current = nextList;
          setEstimations(nextList);
        }
        pushToast(
          saved.applyToAll
            ? 'Réglages par défaut activés et enregistrés pour les nouvelles commandes.'
            : 'Réglages par défaut désactivés (choix par commande).',
          'info',
        );
      } finally {
        setIsSavingDefaults(false);
      }
    },
    [canTransmit, pushToast],
  );

  const handleOpenTransmit = (est: Estimation) => {
    if (!canTransmit) {
      pushToast(
        'Seuls l’administrateur et le commercial peuvent transmettre une commande.',
        'warning',
      );
      return;
    }
    const current = estimationsRef.current.find((e) => e.id === est.id) ?? est;
    if (!canTransitionToOrderStatus(current as unknown as Record<string, unknown>, 'fournisseur')) {
      pushToast(
        'Paiement client validé (acompte réglé ou payé) requis avant de transmettre cette estimation.',
        'warning',
      );
      return;
    }
    setTransmitModalState({id: est.id, mode: 'transmit'});
    void refreshDefaultSharePerms();
    void flushInternalSync();
  };

  const handleOpenPermissions = (est: Estimation) => {
    if (!canTransmit) {
      pushToast(
        'Seuls l’administrateur et le commercial peuvent modifier les permissions de partage.',
        'warning',
      );
      return;
    }
    setTransmitModalState({id: est.id, mode: 'permissions'});
    void refreshDefaultSharePerms();
    void flushInternalSync();
  };

  const handleTransmitConfirm = async (data: TransmitConfirmData): Promise<void> => {
    if (!canTransmit) {
      throw new Error('Seuls l’administrateur et le commercial peuvent transmettre.');
    }
    const prevEst = estimationsRef.current.find((e) => e.id === data.estimationId);
    if (
      data.mode === 'transmit' &&
      prevEst &&
      !canTransitionToOrderStatus(prevEst as unknown as Record<string, unknown>, 'fournisseur')
    ) {
      throw new Error(
        'Paiement client validé (acompte réglé ou payé) requis avant de transmettre cette estimation.',
      );
    }
    const supplier = data.supplierId ? SUPPLIERS.find((s) => s.id === data.supplierId) : undefined;
    const forwarder = data.forwarderId ? getForwarderById(data.forwarderId) : undefined;

    setIsTransmitting(true);
    try {
      await ensureServerSession(currentActorRef.current);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      if (data.mode === 'transmit') {
        let updated: Estimation | null = null;
        let expectedVersion = typeof (prevEst as any)?.version === 'number' ? (prevEst as any).version : 0;
        if (data.sendToSupplier && data.supplierId) {
          const res = await assignSupplierOnServer(data.estimationId, {
            expectedVersion,
            supplierId: data.supplierId,
            note: data.note,
          });
          updated = res.order;
          expectedVersion = res.version;
        }
        if (data.sendToForwarder && data.forwarderId) {
          const res = await assignForwarderOnServer(data.estimationId, {
            expectedVersion,
            forwarderId: data.forwarderId,
          });
          updated = res.order;
        }
        if (!updated) {
          updated = await transmitServerOrder(data.estimationId, {
            sendToSupplier: data.sendToSupplier,
            supplierId: data.supplierId,
            supplierName: supplier?.name,
            sendToForwarder: data.sendToForwarder,
            forwarderId: data.forwarderId,
            destination: data.destination,
            supplierPermissions: data.supplierPermissions,
            forwarderPermissions: data.forwarderPermissions,
            isException: data.isException,
            note: data.note,
            warehouseAddress: settingsRef.current.warehouseAddress,
          });
        }
        replaceServerOrder(updated);
        setTransmitModalState(null);
        focusOrderInTab(updated.id, 'fournisseur');

        const ref = updated.orderNumber || updated.number;
        if (data.sendToSupplier && data.supplierId) {
          pushNotification('commande_fournisseur', {
            title: `Nouvelle commande ${ref}`,
            body: `Une commande vous a été transmise par PixiaTech.`,
            targetRoles: ['fournisseur'],
            targetSupplierId: data.supplierId,
            estimationId: updated.id,
            estimationNumber: updated.number,
            orderNumber: updated.orderNumber,
          });
        }
        if (data.sendToForwarder && data.forwarderId) {
          pushNotification('commande_transitaire', {
            title: `Nouvelle mission ${ref}`,
            body: `Une commande à enlever chez l’usine vous a été assignée.`,
            targetRoles: ['transitaire'],
            targetForwarderId: data.forwarderId,
            estimationId: updated.id,
            estimationNumber: updated.number,
            orderNumber: updated.orderNumber,
          });
        }
        const targets: string[] = [];
        if (data.sendToSupplier && supplier) targets.push(supplier.name);
        if (data.sendToForwarder && forwarder) targets.push(forwarder.name);
        pushToast(
          targets.length > 0
            ? `${ref} transmis à ${targets.join(' et ')}.`
            : `${ref} transmis avec les permissions sélectionnées.`,
        );
      } else {
        const updated = await updateServerOrderPermissions(data.estimationId, {
          forwarderId: data.sendToForwarder ? data.forwarderId : null,
          destination: data.destination,
          supplierPermissions: data.supplierPermissions,
          forwarderPermissions: data.forwarderPermissions,
          isException: data.isException,
          warehouseAddress: settingsRef.current.warehouseAddress,
        });
        replaceServerOrder(updated);
        setTransmitModalState(null);

        const ref = updated.orderNumber || updated.number;
        if (
          data.sendToForwarder &&
          data.forwarderId &&
          prevEst?.forwarderId !== data.forwarderId
        ) {
          pushNotification('commande_transitaire', {
            title: `Nouvelle mission ${ref}`,
            body: `Une commande à enlever chez l’usine vous a été assignée.`,
            targetRoles: ['transitaire'],
            targetForwarderId: data.forwarderId,
            estimationId: updated.id,
            estimationNumber: updated.number,
            orderNumber: updated.orderNumber,
          });
        }
        pushToast(`Permissions mises à jour pour ${ref} (effet immédiat).`);
      }
    } finally {
      setIsTransmitting(false);
    }
  };

  const handleForwarderAction = async (
    est: Estimation,
    action: 'pickup' | 'deliver',
    estimatedDeliveryDate?: string,
  ): Promise<void> => {
    if (!isForwarder) return;
    try {
      await ensureServerSession(currentActorRef.current);
      const res = await runForwarderAction(
        est.id,
        action,
        action === 'pickup' && estimatedDeliveryDate
          ? {
              estimatedDeliveryDate,
              warehouseControlDays: settingsRef.current.defaultInternalLeadDays ?? 2,
            }
          : undefined,
      );
      replaceExternalOrder(res.order);
      const ref = res.orderNumber || res.estimationNumber || est.orderNumber || est.number;
      if (action === 'pickup') {
        focusOrderInTab(est.id, 'en_cours');
        pushNotification('enlevement_usine', {
          title: `Commande ${ref} récupérée chez l’usine`,
          body: `${activeForwarder.name} a confirmé l’enlèvement chez l’usine${
            estimatedDeliveryDate ? ` (arrivée prévue entrepôt : ${estimatedDeliveryDate})` : ''
          }.`,
          targetRoles: ['admin'],
          estimationId: est.id,
          estimationNumber: res.estimationNumber || est.number,
          orderNumber: res.orderNumber || est.orderNumber,
        });
        pushToast(`${ref} marquée comme récupérée chez l’usine.`);
      } else {
        focusOrderInTab(est.id, 'livre_entrepot');
        pushNotification('livraison_transitaire', {
          title: `Commande ${ref} livrée à l’entrepôt`,
          body: `${activeForwarder.name} a confirmé la livraison (${
            res.destination === 'client' ? 'livraison client' : 'entrepôt PixiaTech'
          }).`,
          targetRoles: ['admin'],
          estimationId: est.id,
          estimationNumber: res.estimationNumber || est.number,
          orderNumber: res.orderNumber || est.orderNumber,
        });
        pushToast(`${ref} marquée comme livrée à l’entrepôt.`);
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible d’enregistrer cette étape.',
        'error',
      );
    }
  };

  const handleForwarderPickupClick = (est: Estimation): void => {
    if (!isForwarder) return;
    if (!est.supplierReadyAt) {
      pushToast('En attente de préparation chez le fournisseur.', 'warning');
      return;
    }
    const eta =
      est.forwarderExpectedArrivalDate ||
      est.receipt?.estimatedDeliveryDate ||
      est.tracking?.estimatedDeliveryDate ||
      undefined;
    void handleForwarderAction(est, 'pickup', eta);
  };

  const handleForwarderDeliverClick = (est: Estimation): void => {
    if (!isForwarder) return;
    if (!hasForwarderTrackingReady(est, {requireShippedDate: true, requireDeliveryDate: true})) {
      setTrackingState({
        id: est.id,
        leg: 'receipt',
        focusTrackingKey: Date.now(),
      });
      return;
    }
    void handleForwarderAction(est, 'deliver');
  };

  const handleForwarderSaveAndPickup = async (
    estimationId: string,
    nextReceipt: LogisticsReceipt,
    newEventLabel?: string,
    meta?: {
      stageKey?: string;
      delayConfirmation?: Estimation['forwarderDelayWarningConfirmed'];
    },
  ): Promise<void> => {
    if (!isForwarder) return;
    const seq = sessionReqSeqRef.current;
    try {
      await ensureServerSession(currentActorRef.current);
      const saveRes = await runForwarderAction(estimationId, 'save_logistics', {
        receipt: {
          carrier: nextReceipt.carrier,
          trackingNumber: nextReceipt.trackingNumber,
          destination: nextReceipt.destination,
          shippedDate: nextReceipt.shippedDate,
          estimatedDeliveryDate: nextReceipt.estimatedDeliveryDate,
        },
        ...(newEventLabel?.trim() ? {event: {label: newEventLabel.trim()}} : {}),
        ...(meta?.delayConfirmation ? {delayConfirmation: meta.delayConfirmation} : {}),
      });
      if (seq === sessionReqSeqRef.current) replaceExternalOrder(saveRes.order);

      const pickupRes = await runForwarderAction(
        estimationId,
        'pickup',
        nextReceipt.estimatedDeliveryDate
          ? {
              estimatedDeliveryDate: nextReceipt.estimatedDeliveryDate,
              warehouseControlDays: settingsRef.current.defaultInternalLeadDays ?? 2,
            }
          : undefined,
      );
      if (seq === sessionReqSeqRef.current) replaceExternalOrder(pickupRes.order);

      setTrackingState({id: null, leg: 'receipt'});
      focusOrderInTab(estimationId, 'en_cours');
      const ref =
        pickupRes.orderNumber || pickupRes.estimationNumber || saveRes.orderNumber || saveRes.estimationNumber;
      pushNotification('enlevement_usine', {
        title: `Commande ${ref} récupérée chez l’usine`,
        body: `${activeForwarder.name} a renseigné le suivi (${nextReceipt.trackingNumber.trim()}) et confirmé l’enlèvement chez l’usine${
          nextReceipt.estimatedDeliveryDate
            ? ` (arrivée prévue entrepôt : ${nextReceipt.estimatedDeliveryDate})`
            : ''
        }.`,
        targetRoles: ['admin'],
        estimationId,
        estimationNumber: pickupRes.estimationNumber || saveRes.estimationNumber,
        orderNumber: pickupRes.orderNumber || saveRes.orderNumber,
      });
      pushToast(`${ref} enregistrée et marquée comme récupérée chez l’usine.`);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Impossible d’enregistrer le suivi et l’enlèvement.',
        'error',
      );
    }
  };

  const handleReturnConfirm = (estimationId: string, reason: string) => {
    if (isForwarder) return;
    if (isSupplier) {
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() => runSupplierAction(estimationId, 'return', {reason}))
        .then((updated) => {
          if (seq !== sessionReqSeqRef.current) return;
          externalOrdersRef.current = externalOrdersRef.current.filter((e) => e.id !== estimationId);
          setExternalOrders(externalOrdersRef.current);
          setDetailsState((prev) =>
            prev.id === estimationId ? {open: false, isCreating: false, id: null} : prev,
          );
          setTrackingState((prev) =>
            prev.id === estimationId ? {id: null, leg: 'receipt'} : prev,
          );
          setChatId((prev) => (prev === estimationId ? null : prev));
          pushToast(`${updated.orderNumber || updated.number} retourné avec motif.`, 'warning');
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Impossible de retourner ce dossier.',
            'error',
          );
        });
      return;
    }
    animateOrderToTab(estimationId, 'retourne', () => {
      const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => ({
        next: {
          ...item,
          status: 'retourne',
          returnReason: reason,
          updatedAt: nowIso,
          messages: [
            ...item.messages,
            {
              id: makeId('m'),
              timestamp: nowIso,
              senderSide: 'internal',
              sender: currentActor,
              content: `Retour du dossier : ${reason}`,
            },
          ],
          unreadForSupplier: item.unreadForSupplier + 1,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'retour',
          actionLabel: 'Retour fournisseur',
          toStatus: 'retourne',
          details: `Motif : ${reason}`,
        }),
      }));
      pushToast(`${updated?.number ?? 'Dossier'} retourné avec motif.`, 'warning');
      return Boolean(updated);
    });
  };

  // --- Dual-leg logistics (Leg A: supplier receipt, Leg B: customer shipment) ---
  const handleSaveReceipt = (
    estimationId: string,
    nextReceipt: LogisticsReceipt,
    newEventLabel?: string,
    meta?: {
      stageKey?: string;
      delayConfirmation?: Estimation['forwarderDelayWarningConfirmed'];
    },
  ) => {
    // Supplier cannot modify logistics/tracking.
    if (isSupplier) return;
    if (isForwarder) {
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() =>
          runForwarderAction(estimationId, 'save_logistics', {
            receipt: {
              carrier: nextReceipt.carrier,
              trackingNumber: nextReceipt.trackingNumber,
              destination: nextReceipt.destination,
              shippedDate: nextReceipt.shippedDate,
              estimatedDeliveryDate: nextReceipt.estimatedDeliveryDate,
            },
            ...(newEventLabel?.trim() ? {event: {label: newEventLabel.trim()}} : {}),
            ...(meta?.delayConfirmation ? {delayConfirmation: meta.delayConfirmation} : {}),
          }),
        )
        .then((res) => {
          if (seq === sessionReqSeqRef.current) replaceExternalOrder(res.order);
          if (meta?.delayConfirmation) {
            const overrun = computeDelayOverrun(
              meta.delayConfirmation.actualDays,
              meta.delayConfirmation.expectedMaxDays,
            );
            const ref = res.orderNumber || res.estimationNumber || estimationId;
            if (overrun.exceeded) {
              pushToast(`${ref} : ${overrun.message}`, 'warning');
              pushNotification('livraison_transitaire', {
                title: `Délai transitaire dépassé · ${ref}`,
                body: `${activeForwarder.name} a saisi ${meta.delayConfirmation.actualDays} j. ${overrun.message}`,
                targetRoles: ['admin'],
                estimationId,
                estimationNumber: res.estimationNumber,
                orderNumber: res.orderNumber,
              });
            } else {
              pushToast('Suivi transport enregistré.');
            }
          } else {
            pushToast('Suivi transport enregistré.');
          }
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Impossible d’enregistrer le suivi.',
            'error',
          );
        });
      return;
    }
    if (nextReceipt.trackingNumber?.trim()) {
      const dup = findDuplicateTrackingNumber(
        estimationId,
        nextReceipt.trackingNumber,
        estimationsRef.current,
      );
      if (dup) {
        pushToast(
          `Ce numéro de suivi est déjà utilisé sur la commande ${dup.orderRef}.`,
          'error',
        );
        return;
      }
    }
    let saved = false;
    let arrivedAtWarehouse = false;
    let notifyPayload: {est: Estimation; stageKey: string; label: string} | null = null;
    updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const trimmedLabel = newEventLabel?.trim() || '';
      const stageKey = meta?.stageKey || (trimmedLabel ? inferTrackingStageKey(trimmedLabel) : undefined);
      const isWarehouseArrival = stageKey === 'entrepot' && item.status === 'en_livraison';
      const enriched: LogisticsReceipt = trimmedLabel
        ? {
            ...nextReceipt,
            ...(isWarehouseArrival
              ? {
                  status: 'receptionnee' as const,
                  actualReceiptDate: nextReceipt.actualReceiptDate || nowIso.slice(0, 10),
                }
              : {}),
            events: [
              {
                id: makeId('te'),
                date: nowIso,
                label: trimmedLabel,
                location: trimmedLabel,
                stageKey,
                authorName: currentActor.name,
              },
              ...nextReceipt.events,
            ],
          }
        : nextReceipt;
      const mirror = receiptToTrackingMirror(enriched);
      const changes = diffTracking(item.tracking, {
        carrier: mirror.carrier,
        trackingNumber: mirror.trackingNumber,
        destination: mirror.destination ?? '',
        shippedDate: mirror.shippedDate ?? '',
        estimatedDeliveryDate: mirror.estimatedDeliveryDate,
        receivedDate: mirror.receivedDate,
      });
      if (
        changes.length === 0 &&
        enriched.status === item.receipt.status &&
        (enriched.notes ?? '') === (item.receipt.notes ?? '') &&
        !trimmedLabel &&
        !meta?.delayConfirmation
      ) {
        return null;
      }
      saved = true;
      if (isWarehouseArrival) arrivedAtWarehouse = true;
      const nextStatus: EstimationStatus = isWarehouseArrival ? 'livre' : item.status;
      const updatedItem: Estimation = {
        ...item,
        status: nextStatus,
        ...(isWarehouseArrival ? {previousStatus: item.status, deliveredAt: nowIso} : {}),
        receipt: enriched,
        tracking: mirror,
        updatedAt: nowIso,
        ...(meta?.delayConfirmation ? {forwarderDelayWarningConfirmed: meta.delayConfirmation} : {}),
      };
      if (trimmedLabel && stageKey) {
        notifyPayload = {est: updatedItem, stageKey, label: trimmedLabel};
      }
      const delaySuffix = meta?.delayConfirmation
        ? ` · Dépassement délai confirmé (${meta.delayConfirmation.actualDays} j vs ${meta.delayConfirmation.expectedMaxDays} j max.)`
        : '';
      return {
        next: updatedItem,
        entry: createHistoryEntry(item.status, nowIso, {
          action: isWarehouseArrival ? 'reception' : 'suivi',
          actionLabel: isWarehouseArrival
            ? 'Arrivée à l’entrepôt PixiaTech (bascule auto en Réception)'
            : meta?.delayConfirmation
              ? 'Suivi mis à jour (dépassement délai confirmé)'
              : 'Suivi approvisionnement mis à jour',
          toStatus: nextStatus,
          details:
            (trimmedLabel ||
              [enriched.carrier, enriched.trackingNumber ? `N° ${enriched.trackingNumber}` : '']
                .filter(Boolean)
                .join(' · ') ||
              'Informations de suivi mises à jour.') + delaySuffix,
          changes,
        }),
      };
    });
    if (notifyPayload) {
      const {est, stageKey, label} = notifyPayload as {
        est: Estimation;
        stageKey: string;
        label: string;
      };
      const def = TRACKING_STAGES_FOR_NOTIFY.find((s) => s.key === stageKey);
      const shouldNotify =
        settingsRef.current.trackingStageNotify?.[stageKey] ?? def?.defaultNotify ?? false;
      if (shouldNotify) {
        pushNotification('etape_suivi', {
          title: `Suivi colis · ${est.orderNumber || est.number}`,
          body: `Nouvelle étape enregistrée : ${label}`,
          targetRoles: ['client'],
          targetCustomerId: est.customerId,
          estimationId: est.id,
          estimationNumber: est.number,
          orderNumber: est.orderNumber,
        });
      }
    }
    if (arrivedAtWarehouse) {
      focusOrderInTab(estimationId, 'entrepot');
      pushToast('Colis arrivé à l’entrepôt PixiaTech — déplacé automatiquement dans Entrepôt.');
    } else if (saved) {
      pushToast('Suivi fournisseur enregistré.');
    } else {
      pushToast('Aucune modification détectée.', 'info');
    }
  };

  const handleAddTrackingPreset = useCallback(
    async (label: string) => {
      const clean = label.trim();
      if (!clean) return;
      const next = Array.from(new Set([...trackingPresets, clean]));
      setTrackingPresets(next);
      try {
        const saved = await saveTrackingPresets(next);
        setTrackingPresets(saved);
        pushToast(`Raccourci « ${clean} » ajouté.`);
      } catch {
        pushToast(`Raccourci « ${clean} » ajouté localement.`);
      }
    },
    [trackingPresets, pushToast],
  );

  const handleUpdateClientAnnouncedDate = useCallback(
    (
      estimationId: string,
      newDateYmd: string,
      reason?: string,
      timeWindow?: {start?: string; end?: string},
    ) => {
      updateEstimationWithAudit(estimationId, (item, nowIso) => {
        const prevDate = item.leadTime?.recalculatedClientDate || item.leadTime?.initialPromisedDate || 'non définie';
        const syncResult = syncShipmentsWithPromisedDate(
          (item.shipments ?? []).map((s) => ({...s})),
          newDateYmd,
        );
        const cleanReason = reason?.trim() || 'Ajustement manuel';
        const nextStart = timeWindow ? timeWindow.start?.trim() || undefined : item.leadTime?.promisedTimeStart;
        const nextEnd = timeWindow ? timeWindow.end?.trim() || undefined : item.leadTime?.promisedTimeEnd;
        const slotNote =
          nextStart || nextEnd
            ? ` · Créneau : ${nextStart || '--:--'} – ${nextEnd || '--:--'}`
            : '';
        const syncSummary =
          syncResult.syncedCount > 0
            ? `${syncResult.syncedCount} expédition(s) synchronisée(s)`
            : 'Aucune expédition modifiée';
        const manualNote =
          syncResult.preservedManualIds.length > 0
            ? ` (${syncResult.preservedManualIds.length} date(s) manuelle(s) conservée(s))`
            : '';
        return {
          next: {
            ...item,
            leadTime: {
              ...item.leadTime,
              recalculatedClientDate: newDateYmd,
              promisedTimeStart: nextStart,
              promisedTimeEnd: nextEnd,
            },
            shipments: syncResult.shipments,
            updatedAt: nowIso,
          },
          entry: createHistoryEntry(item.status, nowIso, {
            action: 'modification',
            actionLabel: 'Date promise au client modifiée',
            toStatus: item.status,
            details: `Ancienne date : ${prevDate} → Nouvelle date : ${newDateYmd}${slotNote} · Motif : ${cleanReason}. ${syncSummary}${manualNote}.`,
          }),
        };
      });
      pushToast('Date promise, créneau horaire et livraisons prévues mis à jour.');
    },
    [pushToast],
  );

  const handleRentalExtensionAction = useCallback(
    async (input: {
      orderId: string;
      action:
        | 'request'
        | 'approve'
        | 'reject'
        | 'mark_paid'
        | 'validate_payment'
        | 'refuse_payment'
        | 'revalidate_manual';
      extensionId?: string;
      requestedEndDate?: string;
      requestedEndTime?: string;
      extraDays?: number;
      extraAmountHT?: number;
      extraAmountTTC?: number;
    }) => {
      await ensureServerSession(currentActorRef.current);
      const updated = await sendRentalExtensionAction(input);
      setEstimations((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setExternalOrders((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      pushToast('Prolongation de location mise à jour.');
    },
    [pushToast],
  );

  const handleClientReorder = useCallback(
    (source: Estimation, options?: {rentalPeriod?: RentalPeriod}) => {
      const catalog = getEffectiveCatalog();
      const nowIso = new Date().toISOString();
      const isLocation = source.mode === 'location';
      let priceChangedCount = 0;
      const freshProducts = source.products.map((p) => {
        const match = catalog.find((c) => c.reference === p.reference);
        const nextSaleHT = match ? match.salePriceHT : p.salePriceHT;
        if (Math.abs(nextSaleHT - p.salePriceHT) > 0.005) {
          priceChangedCount += 1;
        }
        return {
          ...p,
          id: makeId('p'),
          salePriceHT: nextSaleHT,
          purchasePriceHT: match ? match.purchasePriceHT : p.purchasePriceHT,
          discountPercent: 0,
        };
      });
      const newNumber = `EST-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;
      const nextRentalPeriod = isLocation
        ? (options?.rentalPeriod ?? source.rentalPeriod)
        : source.rentalPeriod;
      const periodDetail =
        isLocation && nextRentalPeriod?.startDate && nextRentalPeriod?.endDate
          ? ` Du ${nextRentalPeriod.startDate} (${nextRentalPeriod.startTime || '09:00'}) au ${nextRentalPeriod.endDate} (${nextRentalPeriod.endTime || '18:00'}).`
          : '';
      const priceDetail =
        priceChangedCount > 0
          ? ` ${priceChangedCount} tarif${priceChangedCount > 1 ? 's' : ''} mis à jour selon le catalogue actuel.`
          : ' Tarifs identiques au catalogue actuel.';
      const cloned: Estimation = {
        ...source,
        id: makeId('est'),
        number: newNumber,
        orderNumber: undefined,
        orderCreatedAt: undefined,
        status: 'en_attente',
        previousStatus: undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt: new Date(Date.now() + settingsRef.current.defaultValidityDays * 86_400_000).toISOString(),
        currentVersion: 1,
        versions: [],
        products: freshProducts,
        rentalPeriod: nextRentalPeriod,
        rentalInspection: undefined,
        rentalExtensions: [],
        supplierId: undefined,
        forwarderId: undefined,
        transmittedAt: undefined,
        supplierReadAt: undefined,
        supplierReadyAt: undefined,
        supplierPrepMaxDays: undefined,
        supplierExpectedDays: undefined,
        supplierExpectedReadyAt: undefined,
        pickedUpAt: undefined,
        pickedUpBy: undefined,
        deliveredAt: undefined,
        deliveredBy: undefined,
        forwarderExpectedArrivalDate: undefined,
        deliveryDestination: undefined,
        directDelivery: false,
        receipt: createEmptyReceipt(settingsRef.current.warehouseName),
        tracking: {
          carrier: '',
          trackingNumber: '',
          estimatedDeliveryDate: '',
          receivedDate: '',
          events: [],
        },
        shipments: [],
        refund: undefined,
        messages: [],
        unreadForInternal: 0,
        unreadForSupplier: 0,
        clientNotes: '',
        internalNotes: '',
        supplierNotes: '',
        returnReason: undefined,
        trashReason: undefined,
        isLocked: false,
        paymentStatus: 'non_demande',
        invoices: [],
        paymentRequests: [],
        payments: [],
        retractionEndsAt: undefined,
        history: [
          {
            id: makeId('h'),
            timestamp: nowIso,
            author: currentActorRef.current,
            action: 'creation',
            actionLabel: isLocation
              ? `Nouvelle location créée depuis ${source.orderNumber || source.number}`
              : `Recommande créée depuis ${source.orderNumber || source.number}`,
            fromStatus: null,
            toStatus: 'en_attente',
            details: `Mêmes produits et quantités aux tarifs catalogue actuels.${periodDetail}${priceDetail}`,
            internalOnly: false,
          },
        ],
      };
      setEstimations((prev) => {
        const next = [cloned, ...prev];
        estimationsRef.current = next;
        return next;
      });
      pushToast(
        isLocation
          ? `Nouvelle demande de location ${newNumber} créée en attente aux tarifs actuels !`
          : `Nouveau devis ${newNumber} créé en attente aux tarifs actuels !`,
      );
    },
    [pushToast],
  );

  const handleClientOpenDispute = useCallback(
    (est: Estimation) => {
      pushNotification('estimation_creee', {
        title: `Litige ouvert · ${est.orderNumber || est.number}`,
        body: `Le client ${est.client.company || est.client.name} a ouvert une demande de litige depuis « Mes commandes ».`,
        targetRoles: ['admin', 'commercial'],
        estimationId: est.id,
        estimationNumber: est.number,
        orderNumber: est.orderNumber,
      });
      pushToast('Votre demande de litige a été transmise à notre équipe.', 'info');
    },
    [pushNotification, pushToast],
  );

  const handleSupplierDispatch = (
    estimationId: string,
    nextReceipt: LogisticsReceipt,
  ): boolean => {
    if (isForwarder) return false;
    const trackingNo = (nextReceipt.trackingNumber || '').trim();
    if (!trackingNo) {
      pushToast(
        'Veuillez saisir un numéro de suivi avant de passer la commande en livraison.',
        'warning',
      );
      setTrackingState({id: estimationId, leg: 'receipt', focusTrackingKey: Date.now()});
      return false;
    }
    const today = toYmd(new Date());
    if (isSupplier) {
      const currentEst = externalOrdersRef.current.find((e) => e.id === estimationId);
      const shippedDate = nextReceipt.shippedDate || today;
      const canEditEta = hasVisibleSection(currentEst, role, 'leadTimes');
      const receiptPayload: Record<string, unknown> = {
        status: 'expediee',
        carrier: nextReceipt.carrier,
        trackingNumber: trackingNo,
        shippedDate,
        actualReceiptDate: nextReceipt.actualReceiptDate,
      };
      if (canEditEta) {
        receiptPayload.estimatedDeliveryDate = nextReceipt.estimatedDeliveryDate;
      }
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() =>
          runSupplierAction(estimationId, 'logistics', {
            receipt: receiptPayload,
            event: {
              label: currentEst?.directDelivery
                ? 'Expédié directement vers le client'
                : 'Expédié vers l’entrepôt PixiaTech',
            },
            status: 'en_livraison',
            historyLabel: 'Expédition fournisseur',
            historyDetails: [
              nextReceipt.carrier,
              `N° ${trackingNo}`,
              `Envoi le ${formatDateShort(shippedDate)}`,
            ]
              .filter(Boolean)
              .join(' · '),
          }),
        )
        .then((updated) => {
          if (seq === sessionReqSeqRef.current) replaceExternalOrder(updated);
          pushToast(`${updated.orderNumber || updated.number} passée en livraison.`);
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Impossible d’expédier la commande.',
            'error',
          );
        });
      return true;
    }
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const shippedDate = nextReceipt.shippedDate || today;
      const enriched: LogisticsReceipt = {
        ...nextReceipt,
        trackingNumber: trackingNo,
        status: item.directDelivery ? 'directe' : 'expediee',
        shippedDate,
        events: [
          {
            id: makeId('te'),
            date: nowIso,
            label: item.directDelivery
              ? 'Expédié directement vers le client'
              : 'Expédié vers l’entrepôt PixiaTech',
            authorName: currentActor.name,
          },
          ...nextReceipt.events,
        ],
      };
      const nextStatus: EstimationStatus = item.directDelivery ? 'livraison_client' : 'en_livraison';
      const nextShipments =
        item.directDelivery && item.shipments.length > 0
          ? item.shipments.map((s, idx) =>
              idx === 0
                ? {
                    ...s,
                    status: 'expediee' as const,
                    carrier: enriched.carrier || s.carrier,
                    trackingNumber: enriched.trackingNumber || s.trackingNumber,
                    shippedDate,
                    estimatedDeliveryDate: enriched.estimatedDeliveryDate || s.estimatedDeliveryDate,
                  }
                : s,
            )
          : item.shipments;
      return {
        next: {
          ...item,
          status: nextStatus,
          receipt: enriched,
          tracking: receiptToTrackingMirror(enriched),
          shipments: nextShipments,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'expedition',
          actionLabel: 'Expédition fournisseur',
          toStatus: nextStatus,
          details: [
            enriched.carrier,
            enriched.trackingNumber ? `N° ${enriched.trackingNumber}` : '',
            `Envoi le ${formatDateShort(shippedDate)}`,
          ]
            .filter(Boolean)
            .join(' · '),
        }),
      };
    });
    if (updated?.directDelivery) {
      pushNotification('expedition_client', {
        title: `Commande ${updated.orderNumber || updated.number} expédiée`,
        body: `Votre commande est en route vers votre adresse.`,
        targetRoles: ['client'],
        targetCustomerId: updated.customerId,
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: updated.orderNumber,
      });
    }
    if (updated) {
      focusOrderInTab(estimationId, 'transitaire');
    }
    pushToast(`${updated?.orderNumber || updated?.number || 'Commande'} passée en livraison.`);
    return true;
  };

  const handleSupplierMarkDelivered = (estimationId: string, nextReceipt: LogisticsReceipt) => {
    if (isForwarder) return;
    const today = toYmd(new Date());
    if (isSupplier) {
      const currentEst = externalOrdersRef.current.find((e) => e.id === estimationId);
      const actualReceiptDate = nextReceipt.actualReceiptDate || today;
      const canEditEta = hasVisibleSection(currentEst, role, 'leadTimes');
      const receiptPayload: Record<string, unknown> = {
        status: 'receptionnee',
        carrier: nextReceipt.carrier,
        trackingNumber: nextReceipt.trackingNumber,
        shippedDate: nextReceipt.shippedDate,
        actualReceiptDate,
      };
      if (canEditEta) {
        receiptPayload.estimatedDeliveryDate = nextReceipt.estimatedDeliveryDate;
      }
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() =>
          runSupplierAction(estimationId, 'logistics', {
            receipt: receiptPayload,
            event: {
              label: currentEst?.directDelivery
                ? 'Livré chez le client'
                : 'Arrivé à l’entrepôt PixiaTech',
            },
            status: 'livre',
            historyLabel: 'Livraison fournisseur',
            historyDetails: `Arrivée enregistrée le ${formatDateShort(actualReceiptDate)}.`,
          }),
        )
        .then((updated) => {
          if (seq === sessionReqSeqRef.current) replaceExternalOrder(updated);
          pushNotification('reception_entrepot', {
            title: `Colis arrivé — ${updated.orderNumber || updated.number}`,
            body: `Livraison enregistrée par le fournisseur.`,
            targetRoles: ['admin', 'commercial', 'entrepot'],
            estimationId: updated.id,
            estimationNumber: updated.number,
            orderNumber: updated.orderNumber,
          });
          pushToast(`${updated.orderNumber || updated.number} marquée comme livrée.`);
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Impossible de marquer la commande livrée.',
            'error',
          );
        });
      return;
    }
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const actualReceiptDate = nextReceipt.actualReceiptDate || today;
      const enriched: LogisticsReceipt = {
        ...nextReceipt,
        status: 'receptionnee',
        actualReceiptDate,
        events: [
          {
            id: makeId('te'),
            date: nowIso,
            label: item.directDelivery ? 'Livré chez le client' : 'Arrivé à l’entrepôt PixiaTech',
            authorName: currentActor.name,
          },
          ...nextReceipt.events,
        ],
      };
      const nextStatus: EstimationStatus = item.directDelivery ? 'livraison_client' : 'livre';
      const nextShipments =
        item.directDelivery && item.shipments.length > 0
          ? item.shipments.map((s, idx) =>
              idx === 0 ? {...s, status: 'livree' as const, deliveredDate: actualReceiptDate} : s,
            )
          : item.shipments;
      return {
        next: {
          ...item,
          status: nextStatus,
          receipt: enriched,
          tracking: receiptToTrackingMirror(enriched),
          shipments: nextShipments,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'livraison',
          actionLabel: 'Livraison fournisseur',
          toStatus: nextStatus,
          details: `Arrivée enregistrée le ${formatDateShort(actualReceiptDate)}.`,
        }),
      };
    });
    if (updated) {
      if (updated.directDelivery) {
        pushNotification('livraison_effectuee', {
          title: `Commande ${updated.orderNumber || updated.number} livrée`,
          body: `Vous pouvez confirmer la bonne réception depuis votre espace client.`,
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      } else {
        pushNotification('reception_entrepot', {
          title: `Colis arrivé — ${updated.orderNumber || updated.number}`,
          body: `Livré à l’entrepôt. En attente de contrôle qualité.`,
          targetRoles: ['admin', 'commercial', 'entrepot'],
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      }
      pushToast(`${updated.orderNumber || updated.number} marquée comme livrée.`);
    }
  };

  const handleSendToDelivery = (est: Estimation) => {
    if (isForwarder) return;
    const pool = isSupplier ? externalOrdersRef.current : estimationsRef.current;
    const current = pool.find((e) => e.id === est.id) ?? est;
    const baseReceipt: LogisticsReceipt = current.receipt ?? {
      status: 'creee',
      carrier: '',
      trackingNumber: '',
      destination: '',
      shippedDate: '',
      estimatedDeliveryDate: '',
      actualReceiptDate: '',
      events: [],
    };
    const trackingNumber = (
      baseReceipt.trackingNumber ||
      current.tracking?.trackingNumber ||
      ''
    ).trim();
    handleSupplierDispatch(current.id, {...baseReceipt, trackingNumber});
  };

  const handleMarkDelivered = (est: Estimation) => {
    if (isForwarder) return;
    const baseReceipt: LogisticsReceipt = est.receipt ?? {
      status: 'expediee',
      carrier: '',
      trackingNumber: '',
      destination: '',
      shippedDate: '',
      estimatedDeliveryDate: '',
      actualReceiptDate: '',
      events: [],
    };
    handleSupplierMarkDelivered(est.id, baseReceipt);
  };

  const handleDeclareSupplierDelay = (
    estimationId: string,
    newExpectedDate: string,
    reason: string,
    prepRemainingDays?: number,
  ) => {
    let dateChanged = false;
    let newClientDate: string | undefined;
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const baseLead =
        prepRemainingDays !== undefined
          ? {...item.leadTime, prepRemainingDays}
          : item.leadTime;
      const calc = recalculateOnSupplierDelay(
        baseLead,
        newExpectedDate,
        reason,
        nowIso,
        item.directDelivery,
      );
      dateChanged = calc.dateChanged;
      newClientDate = calc.next.recalculatedClientDate;
      const nextReceipt: LogisticsReceipt = {
        ...item.receipt,
        estimatedDeliveryDate: newExpectedDate.slice(0, 10),
        events: [
          {
            id: makeId('te'),
            date: nowIso,
            label: `Date d’arrivée mise à jour : ${formatDateShort(newExpectedDate)}${reason.trim() ? ` (${reason.trim()})` : ''}`,
            authorName: currentActor.name,
          },
          ...(item.receipt?.events ?? []),
        ],
      };
      const nextShipments =
        dateChanged && newClientDate
          ? (item.shipments ?? []).map((s) =>
              s.status === 'livree' ? s : {...s, estimatedDeliveryDate: newClientDate!},
            )
          : (item.shipments ?? []);
      return {
        next: {
          ...item,
          leadTime: calc.next,
          receipt: nextReceipt,
          tracking: receiptToTrackingMirror(nextReceipt),
          shipments: nextShipments,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'suivi',
          actionLabel: 'Retard fournisseur signalé',
          toStatus: item.status,
          details: `Nouvelle arrivée entrepôt : ${formatDateShort(newExpectedDate)}${
            newClientDate ? ` · Nouvelle date client : ${formatDateLongFr(newClientDate)}` : ''
          }.${reason.trim() ? ` Motif : ${reason.trim()}` : ''}`,
          internalOnly: true,
        }),
      };
    });
    if (updated) {
      pushNotification('retard_fournisseur', {
        title: `Retard signalé — ${updated.orderNumber || updated.number}`,
        body: `Arrivée prévue reportée au ${formatDateShort(newExpectedDate)}.${
          newClientDate ? ` Nouvelle date client : ${formatDateLongFr(newClientDate)}.` : ''
        }`,
        targetRoles: ['admin', 'commercial', 'entrepot'],
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: updated.orderNumber,
      });
      if (dateChanged && newClientDate) {
        pushNotification('date_modifiee', {
          title: `Mise à jour de votre livraison — ${updated.orderNumber || updated.number}`,
          body: `Votre nouvelle date de livraison estimée est le ${formatDateLongFr(newClientDate)}.`,
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      }
      pushToast(
        dateChanged && newClientDate
          ? `Délais recalculés · Nouvelle date client : ${formatDateLongFr(newClientDate)}.`
          : 'Date fournisseur mise à jour.',
        'warning',
      );
    }
  };

  const handleValidateReceiptAndCheck = (
    estimationId: string,
    actualReceiptDate: string,
    moveToClientPrep: boolean,
  ) => {
    let dateChanged = false;
    let newClientDate: string | undefined;
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const calc = recalculateOnActualReceipt(
        item.leadTime,
        actualReceiptDate,
        nowIso,
        item.directDelivery,
      );
      dateChanged = calc.dateChanged;
      newClientDate = calc.next.recalculatedClientDate;
      const nextReceipt: LogisticsReceipt = {
        ...item.receipt,
        status: 'controlee',
        actualReceiptDate: actualReceiptDate.slice(0, 10),
        checkedBy: currentActor.name,
        checkedAt: nowIso,
        events: [
          {
            id: makeId('te'),
            date: nowIso,
            label: 'Réception confirmée à l’entrepôt',
            authorName: currentActor.name,
          },
          ...item.receipt.events,
        ],
      };
      const nextShipments: CustomerShipment[] =
        item.shipments.length > 0
          ? item.shipments
          : [
              {
                id: makeId('shp'),
                label: 'Colis principal',
                method: item.directDelivery ? 'direct_fournisseur' : 'transporteur',
                status: 'a_preparer',
                carrier: '',
                trackingNumber: '',
                destination: item.client.address,
                shippedDate: '',
                estimatedDeliveryDate: newClientDate || '',
                deliveredDate: '',
                events: [],
              },
            ];
      const nextStatus: EstimationStatus = moveToClientPrep
        ? 'livraison_client'
        : 'reception_confirmee';
      return {
        next: {
          ...item,
          status: nextStatus,
          leadTime: calc.next,
          receipt: nextReceipt,
          tracking: receiptToTrackingMirror(nextReceipt),
          shipments: nextShipments,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'reception',
          actionLabel: 'Réception confirmée à l’entrepôt',
          toStatus: nextStatus,
          details: `Réception confirmée le ${formatDateShort(actualReceiptDate)}${
            moveToClientPrep ? ' · Passé en préparation client' : ''
          }.`,
        }),
      };
    });
    if (updated) {
      void (async () => {
        try {
          await ensureServerSession(currentActorRef.current);
          const res = await updateOrderDossierStatusOnServer(updated.id, {
            expectedVersion: (updated as Estimation & {version?: number}).version ?? 1,
            targetStatus: updated.status,
            enabled: true,
            reason: 'Réception confirmée à l’entrepôt',
            actualReceiptDate: actualReceiptDate.slice(0, 10),
            receipt: updated.receipt as unknown as Record<string, unknown>,
            leadTime: updated.leadTime as unknown as Record<string, unknown>,
            shipments: updated.shipments,
          });
          if (res?.order) {
            replaceServerOrder(res.order);
          }
        } catch (err) {
          pushToast(
            err instanceof Error
              ? err.message
              : 'Impossible d’enregistrer la réception à l’entrepôt sur le serveur.',
            'error',
          );
        }
      })();
      if (updated.mode === 'vente') {
        const pay = computePaymentSummary(updated, settings.requireFullPaymentBeforeShipment);
        if (shouldAutoSendBalanceOnArrival(updated, pay)) {
          void (async () => {
            try {
              const {sendBalanceRequestOnServer} = await import('@/lib/estimation-new/utils/permissionsApi');
              const res = await sendBalanceRequestOnServer(updated.id, {automatic: true});
              setEstimations((prev) =>
                prev.map((e) => (e.id === res.order.id ? res.order : e)),
              );
              pushToast('Demande de paiement du solde envoyée automatiquement à la réception.');
            } catch (err) {
              pushToast(
                err instanceof Error
                  ? err.message
                  : 'Envoi automatique du solde impossible (vérifiez les canaux client).',
              );
            }
          })();
        }
      }
      pushNotification('reception_entrepot', {
        title: `Réception confirmée — ${updated.orderNumber || updated.number}`,
        body: `La commande a bien été réceptionnée à l’entrepôt PixiaTech.`,
        targetRoles: ['admin', 'commercial', 'entrepot'],
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: updated.orderNumber,
      });
      if (dateChanged && newClientDate) {
        pushNotification('date_modifiee', {
          title: `Date de livraison actualisée — ${updated.orderNumber || updated.number}`,
          body: `Votre date de livraison estimée est désormais le ${formatDateLongFr(newClientDate)}.`,
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      }
      if (moveToClientPrep) {
        focusOrderInTab(estimationId, 'entrepot');
      }
      pushToast(
        moveToClientPrep
          ? `${updated.orderNumber || updated.number} réceptionnée et passée en préparation client.`
          : `Réception confirmée pour ${updated.orderNumber || updated.number}.`,
      );
    }
  };

  const handleConfirmReceipt = (est: Estimation) => {
    handleValidateReceiptAndCheck(
      est.id,
      est.receipt.actualReceiptDate || toYmd(new Date()),
      false,
    );
  };

  const handleSaveShipments = async (
    estimationId: string,
    shipments: CustomerShipment[],
    summaryNote?: string,
  ): Promise<boolean> => {
    const prevItem = estimationsRef.current.find((e) => e.id === estimationId);
    for (const s of shipments) {
      if (s.trackingNumber?.trim()) {
        const dup = findDuplicateTrackingNumber(
          estimationId,
          s.trackingNumber,
          estimationsRef.current,
        );
        if (dup) {
          pushToast(
            `Ce numéro de suivi est déjà utilisé sur la commande ${dup.orderRef}.`,
            'error',
          );
          return false;
        }
      }
    }
    const prevStatuses = new Set(prevItem?.shipments.map((s) => s.status) ?? []);
    if (prevItem && prevItem.mode === 'vente') {
      const launchingDelivery = shipments.some((s) => {
        const prevMatch = prevItem.shipments.find((p) => p.id === s.id);
        const targetIsLaunch =
          s.status === 'prete' ||
          s.status === 'expediee' ||
          s.status === 'en_livraison' ||
          s.status === 'livree';
        return targetIsLaunch && prevMatch?.status !== s.status;
      });
      if (launchingDelivery) {
        const pay = computePaymentSummary(prevItem);
        if (pay.totalTTC > 0 && pay.remainingTTC > 0.01) {
          pushToast(
            'Solde à encaisser : impossible de lancer la livraison client avant confirmation du paiement.',
            'error',
          );
          return false;
        }
        // Strict server-side verification BEFORE applying the delivery transition.
        try {
          await ensureServerSession(currentActorRef.current);
          await verifyLaunchDeliveryAllowed(estimationId);
        } catch (err) {
          pushToast(
            err instanceof Error
              ? err.message
              : 'Solde à encaisser avant de lancer la livraison client.',
            'error',
          );
          return false;
        }
      }
    }
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => {
      const allDelivered = shipments.length > 0 && shipments.every((s) => s.status === 'livree');
      const allToPrepare = shipments.length > 0 && shipments.every((s) => s.status === 'a_preparer');
      const nextStatus: EstimationStatus =
        item.mode === 'vente' &&
        shipments.length > 0 &&
        item.status !== 'archive' &&
        item.status !== 'corbeille'
          ? allToPrepare
            ? 'reception_confirmee'
            : 'livraison_client'
          : item.status;
      return {
        next: {
          ...item,
          status: nextStatus,
          shipments,
          leadTime: allDelivered
            ? {
                ...item.leadTime,
                actualClientDeliveryDate:
                  shipments[0]?.deliveredDate ||
                  item.leadTime?.actualClientDeliveryDate ||
                  toYmd(new Date(nowIso)),
              }
            : item.leadTime,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'suivi',
          actionLabel: 'Livraison client mise à jour',
          toStatus: nextStatus,
          details:
            summaryNote?.trim() ||
            `${shipments.length} expédition${shipments.length > 1 ? 's' : ''} client enregistrée${shipments.length > 1 ? 's' : ''}.`,
          internalOnly: true,
        }),
      };
    });
    if (updated) {
      const newlyShipped = shipments.some(
        (s) =>
          (s.status === 'expediee' || s.status === 'en_livraison') &&
          !prevStatuses.has('expediee') &&
          !prevStatuses.has('en_livraison'),
      );
      const newlyDelivered = shipments.some(
        (s) => s.status === 'livree' && !prevStatuses.has('livree'),
      );
      if (newlyDelivered) {
        pushNotification('livraison_effectuee', {
          title: `Commande ${updated.orderNumber || updated.number} livrée`,
          body: `Confirmez la bonne réception dans votre espace client.`,
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      } else if (newlyShipped) {
        const primary = shipments.find(
          (s) => s.status === 'expediee' || s.status === 'en_livraison',
        );
        pushNotification('expedition_client', {
          title: `Votre commande ${updated.orderNumber || updated.number} est en route`,
          body: primary?.trackingNumber
            ? `Transporteur : ${primary.carrier || 'confirmé'} · N° ${primary.trackingNumber}.`
            : `Votre livraison a été expédiée vers votre adresse.`,
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      }
      try {
        await ensureServerSession(currentActorRef.current);
        const res = await updateOrderDossierStatusOnServer(updated.id, {
          expectedVersion: (updated as Estimation & {version?: number}).version ?? 1,
          targetStatus: updated.status,
          enabled: true,
          reason: summaryNote?.trim() || 'Expédition client enregistrée',
          revertStep: true,
          extraUpdates: {
            shipments: updated.shipments,
            leadTime: updated.leadTime ?? null,
          },
        });
        if (res?.order) {
          replaceServerOrder(res.order);
        }
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : 'Impossible d’enregistrer l’expédition sur le serveur.',
          'error',
        );
        return false;
      }
      pushToast('Expédition client enregistrée.');
      return true;
    }
    return false;
  };

  const handleClientConfirmReceipt = (estimationId: string, note: string) => {
    const existing = estimationsRef.current.find((e) => e.id === estimationId);
    if (!existing) return;
    const cus = customersRef.current.find((c) => c.id === existing.customerId);
    const updated = updateEstimationWithAudit(estimationId, (item, nowIso) => ({
      next: {
        ...item,
        clientConfirmedReceiptAt: nowIso,
        clientConfirmedReceiptNote: note.trim() || undefined,
        leadTime: {
          ...item.leadTime,
          actualClientDeliveryDate:
            item.leadTime.actualClientDeliveryDate || toYmd(new Date(nowIso)),
        },
        updatedAt: nowIso,
      },
      entry: createHistoryEntry(
        item.status,
        nowIso,
        {
          action: 'reception',
          actionLabel: 'Réception confirmée par le client',
          toStatus: item.status,
          details: note.trim() ? `Commentaire client : « ${note.trim()} »` : 'Confirmée depuis l’espace client.',
        },
        cus ? makeCustomerActor(cus) : currentActor,
      ),
    }));
    if (updated) {
      void (async () => {
        try {
          await ensureServerSession(currentActorRef.current);
          const res = await updateOrderDossierStatusOnServer(updated.id, {
            expectedVersion: (updated as Estimation & {version?: number}).version ?? 1,
            targetStatus: updated.status,
            enabled: true,
            reason: 'Réception confirmée par le client',
            revertStep: true,
            extraUpdates: {
              clientConfirmedReceiptAt: updated.clientConfirmedReceiptAt,
              ...(updated.clientConfirmedReceiptNote
                ? {clientConfirmedReceiptNote: updated.clientConfirmedReceiptNote}
                : {}),
              leadTime: updated.leadTime,
            },
          });
          if (res?.order) {
            replaceServerOrder(res.order);
          }
        } catch {
          // Ignore transient sync error
        }
      })();
      pushNotification('reception_client_confirmee', {
        title: `Réception confirmée — ${updated.orderNumber || updated.number}`,
        body: `${updated.client.company || updated.client.name} a confirmé la réception.`,
        targetRoles: ['admin', 'commercial', 'entrepot'],
        estimationId: updated.id,
        estimationNumber: updated.number,
        orderNumber: updated.orderNumber,
      });
      pushToast('Merci ! La réception de votre commande est confirmée.');
    }
  };

  const handleRunExpirationJob = () => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const eligible = estimationsRef.current.filter((e) =>
      isEstimationEligibleForExpiration(e, now),
    );
    if (eligible.length === 0) {
      pushToast('Aucune estimation arrivée à expiration.', 'info');
      return;
    }

    const eligibleIds = new Set(eligible.map((e) => e.id));
    const affectedCustomerIds = new Set(eligible.map((e) => e.customerId));
    const auditEntries: AuditLogEntry[] = [];

    const nextEstimations = estimationsRef.current.map((item) => {
      if (!eligibleIds.has(item.id)) return item;
      const nextRequests = item.paymentRequests.map((r) =>
        r.status === 'en_attente' ? {...r, status: 'expire' as const} : r,
      );
      const nextInvoices = (item.invoices ?? []).map((i) =>
        i.status === 'emise' ? {...i, status: 'expiree' as const} : i,
      );
      const candidate: Estimation = {
        ...item,
        previousStatus: item.status,
        status: 'corbeille',
        trashReason: EXPIRED_MOTIF,
        expiredAt: nowIso,
        paymentRequests: nextRequests,
        invoices: nextInvoices,
        updatedAt: nowIso,
      };
      const entry = createHistoryEntry(
        item.status,
        nowIso,
        {
          action: 'expiration',
          actionLabel: 'Expiration automatique (30 j)',
          toStatus: 'corbeille',
          details: EXPIRED_MOTIF,
          internalOnly: true,
        },
        ACTORS.system,
      );
      const updated: Estimation = {
        ...candidate,
        paymentStatus: computePaymentSummary(candidate).derivedStatus,
        history: [entry, ...item.history],
      };
      auditEntries.push(toAuditEntry(updated, entry));
      return updated;
    });

    estimationsRef.current = nextEstimations;
    setEstimations(nextEstimations);
    commitAuditEntries(auditEntries);

    // Permanently remove eligible provisional customer records from the browser directory
    // while retaining client contact fields inside the trashed estimation snapshot.
    const removedCustomers: Customer[] = [];
    const nextCustomers = customersRef.current.filter((cus) => {
      if (!affectedCustomerIds.has(cus.id)) return true;
      if (!canDeactivateProvisionalCustomer(cus, nextEstimations)) return true;
      removedCustomers.push(cus);
      return false;
    });
    if (removedCustomers.length > 0) {
      customersRef.current = nextCustomers;
      setCustomers(nextCustomers);
    }

    for (const est of eligible) {
      pushNotification('estimation_expiree', {
        title: `Estimation expirée — ${est.number}`,
        body: `${est.client.company || est.client.name} · déplacée automatiquement en corbeille.`,
        targetRoles: ['admin', 'commercial'],
        estimationId: est.id,
        estimationNumber: est.number,
        createdAt: nowIso,
      });
    }
    for (const cus of removedCustomers) {
      pushNotification('compte_desactive', {
        title: 'Accès provisoire supprimé',
        body: `L’espace provisoire de ${cus.company || cus.name || cus.email} a été supprimé suite à expiration.`,
        targetRoles: ['admin', 'commercial'],
        createdAt: nowIso,
      });
    }

    pushToast(
      `${eligible.length} estimation${eligible.length > 1 ? 's' : ''} expirée${eligible.length > 1 ? 's' : ''}${
        removedCustomers.length > 0
          ? ` · ${removedCustomers.length} espace${removedCustomers.length > 1 ? 's' : ''} provisoire${removedCustomers.length > 1 ? 's' : ''} supprimé${removedCustomers.length > 1 ? 's' : ''}`
          : ''
      }.`,
    );
  };

  const handleRecreateCustomerSpace = (est: Estimation) => {
    const email = (est.client?.email || '').trim().toLowerCase();
    const label = est.client?.company || est.client?.name || email || 'Client';
    setPendingConfirm({
      title: 'Rétablir l’espace client',
      message: `Recréer un espace client provisoire avec un nouveau lien sécurisé pour ${label} ?`,
      detail:
        'Aucun doublon ne sera créé si cette adresse e-mail possède déjà une fiche client active ou provisoire.',
      confirmLabel: 'Rétablir l’espace client',
      variant: 'warning',
      onConfirm: () => {
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(
          Date.now() + settingsRef.current.defaultValidityDays * 86400000,
        ).toISOString();
        if (email) {
          const existing = customersRef.current.find(
            (c) => c.email.trim().toLowerCase() === email,
          );
          if (existing) {
            pushToast(
              `Un espace client existe déjà pour ${existing.email} — aucun doublon créé.`,
              'info',
            );
            return;
          }
        }
        const cusResult = findOrCreateCustomer(
          customersRef.current,
          est.client,
          nowIso,
          settingsRef.current.defaultValidityDays,
        );
        customersRef.current = cusResult.customers;
        setCustomers(cusResult.customers);
        if (est.customerId !== cusResult.customer.id) {
          updateEstimationWithAudit(est.id, (item) => ({
            next: {...item, customerId: cusResult.customer.id, updatedAt: nowIso},
            entry: createHistoryEntry(item.status, nowIso, {
              action: 'modification',
              actionLabel: 'Espace client rétabli',
              toStatus: item.status,
              details: `Nouvel accès provisoire généré pour ${cusResult.customer.email} (valable ${settingsRef.current.defaultValidityDays} j).`,
              internalOnly: true,
            }),
          }));
        }
        pushToast(
          cusResult.created
            ? `Nouvel espace provisoire créé pour ${cusResult.customer.email}.`
            : `Fiche existante rattachée pour ${cusResult.customer.email} (aucun doublon).`,
        );
      },
    });
  };

  const handleUpdateCatalogProduct = (
    reference: string,
    patch: {purchasePriceHT: number; salePriceHT: number},
    updateOpenDrafts: boolean,
  ) => {
    if (role !== 'admin') return;
    applyCatalogPriceOverride(reference, patch);
    let updatedCount = 0;
    if (updateOpenDrafts) {
      const nowIso = new Date().toISOString();
      const nextList = estimationsRef.current.map((item) => {
        if (item.status !== 'en_attente' || item.orderNumber) return item;
        if (computePaymentSummary(item).hasAnyPayment) return item;
        let touched = false;
        const nextProducts = item.products.map((line) => {
          if (line.reference !== reference) return line;
          touched = true;
          return {
            ...line,
            purchasePriceHT: patch.purchasePriceHT,
            salePriceHT: patch.salePriceHT,
          };
        });
        if (!touched) return item;
        updatedCount += 1;
        return {...item, products: nextProducts, updatedAt: nowIso};
      });
      if (updatedCount > 0) {
        estimationsRef.current = nextList;
        setEstimations(nextList);
      }
    }
    pushToast(
      updatedCount > 0
        ? `Fiche produit ${reference} mise à jour · ${updatedCount} estimation${updatedCount > 1 ? 's' : ''} en cours actualisée${updatedCount > 1 ? 's' : ''}.`
        : `Fiche produit ${reference} mise à jour.`,
    );
  };

  const handleRiskLevelObserved = useCallback(
    (estimationId: string, level: MarginRiskLevel) => {
      if (!estimationId) return;
      const current = estimationsRef.current.find((e) => e.id === estimationId);
      if (!current || current.lastRiskLevel === level) return;
      const nextList = estimationsRef.current.map((item) =>
        item.id === estimationId ? {...item, lastRiskLevel: level} : item,
      );
      estimationsRef.current = nextList;
      setEstimations(nextList);
    },
    [],
  );

  const handleRequestRiskApproval = (
    targetId: string,
    area: MarginRiskArea | 'les_deux',
    riskLevel: MarginRiskLevel,
    note?: string,
    depositMeta?: {depositMode: 'percent' | 'amount'; depositValue: number},
  ) => {
    const current = estimationsRef.current.find((e) => e.id === targetId);
    if (!current) return;
    const nowIso = new Date().toISOString();
    const cleanNote = (note || '').trim().slice(0, 600);
    const resolvedDepositMode = depositMeta?.depositMode ?? current.paymentConfig?.depositMode ?? 'percent';
    const resolvedDepositValue = depositMeta?.depositValue ?? current.paymentConfig?.depositValue ?? 30;
    const areaLabel =
      area === 'les_deux'
        ? 'acompte et remise globale'
        : area === 'remise'
          ? 'remise globale'
          : 'acompte';
    const alertEntry = createHistoryEntry(current.status, nowIso, {
      action: 'alerte_risque',
      actionLabel: `Alerte risque ${riskLevel === 'red' ? 'rouge' : 'orange'} (${areaLabel})`,
      toStatus: current.status,
      details: `Indicateur ${riskLevel === 'red' ? 'rouge' : 'orange'} affiché à ${currentActor.name} sur ${areaLabel}.`,
      internalOnly: true,
    });
    const reqEntry = createHistoryEntry(current.status, nowIso, {
      action: 'validation_admin',
      actionLabel: 'Validation administrateur demandée',
      toStatus: 'en_attente_validation_admin',
      details: cleanNote
        ? `${currentActor.name} demande la validation d’un administrateur (${areaLabel}). Justification : ${cleanNote}`
        : `${currentActor.name} demande la validation d’un administrateur (${areaLabel}).`,
      internalOnly: true,
    });
    const nextEst: Estimation = {
      ...current,
      status: 'en_attente_validation_admin',
      lastRiskLevel: 'red',
      adminApproval: {
        status: 'pending',
        reason: area,
        riskLevel: 'red',
        requestedBy: currentActor.name,
        requestedAt: nowIso,
        ...(cleanNote ? {requestNote: cleanNote} : {}),
        ...(area === 'acompte' || area === 'les_deux'
          ? {
              requestedDepositMode: resolvedDepositMode,
              requestedDepositValue: resolvedDepositValue,
            }
          : {}),
      },
      history: [reqEntry, alertEntry, ...current.history],
      updatedAt: nowIso,
    };
    const nextList = estimationsRef.current.map((item) =>
      item.id === targetId ? nextEst : item,
    );
    estimationsRef.current = nextList;
    setEstimations(nextList);
    commitAuditEntries([toAuditEntry(nextEst, alertEntry), toAuditEntry(nextEst, reqEntry)]);
    pushNotification('validation_admin', {
      title: `Validation admin requise — ${current.number}`,
      body: cleanNote
        ? `${currentActor.name} (${areaLabel}) : « ${cleanNote} »`
        : `${currentActor.name} a demandé la validation pour un risque rouge (${areaLabel}).`,
      targetRoles: ['admin'],
      estimationId: current.id,
      estimationNumber: current.number,
      createdAt: nowIso,
    });
    void (async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        await requestServerRiskApproval(current.id, {
          area,
          riskLevel,
          ...(cleanNote ? {note: cleanNote} : {}),
          ...(area === 'acompte' || area === 'les_deux'
            ? {depositMode: resolvedDepositMode, depositValue: resolvedDepositValue}
            : {}),
        });
      } catch {
        // Local pending state already captured; server audit sync retries when available
      }
    })();
    pushToast(
      `Demande envoyée à l’administrateur pour ${current.number}.`,
      'warning',
    );
  };

  const handleAdminApproveRisk = (
    est: Estimation,
    decision: 'approved' | 'rejected',
    comment: string,
    depositMeta?: {depositMode: 'percent' | 'amount'; depositValue: number},
  ) => {
    if (role !== 'admin') return;
    const nowIso = new Date().toISOString();
    const cleanComment = comment.trim();
    const label =
      decision === 'approved'
        ? 'Validation administrateur accordée'
        : 'Validation administrateur refusée';
    const updated = updateEstimationWithAudit(est.id, (item) => {
      const prev = item.adminApproval;
      const reqMode =
        depositMeta?.depositMode ??
        prev?.requestedDepositMode ??
        item.paymentConfig?.depositMode ??
        'percent';
      const reqValue =
        depositMeta?.depositValue ??
        prev?.requestedDepositValue ??
        item.paymentConfig?.depositValue ??
        30;
      return {
        next: {
          ...item,
          status:
            item.status === 'en_attente_validation_admin' ? 'en_attente' : item.status,
          adminApproval: {
            status: decision,
            reason: prev?.reason ?? 'acompte',
            riskLevel: prev?.riskLevel ?? 'red',
            requestedBy: prev?.requestedBy ?? currentActor.name,
            requestedAt: prev?.requestedAt ?? nowIso,
            ...(prev?.requestNote ? {requestNote: prev.requestNote} : {}),
            requestedDepositMode: reqMode,
            requestedDepositValue: reqValue,
            ...(decision === 'rejected'
              ? {
                  rejectedDepositMode: reqMode,
                  rejectedDepositValue: reqValue,
                }
              : {}),
            decidedBy: currentActor.name,
            decidedAt: nowIso,
            comment: cleanComment || undefined,
          },
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'validation_admin',
          actionLabel: label,
          toStatus:
            item.status === 'en_attente_validation_admin' ? 'en_attente' : item.status,
          details:
            decision === 'rejected'
              ? cleanComment
                ? `L’administrateur a refusé la demande — ${cleanComment}`
                : 'L’administrateur a refusé la demande.'
              : cleanComment
                ? `${currentActor.name} — ${cleanComment}`
                : `Validation accordée par ${currentActor.name}.`,
          internalOnly: true,
        }),
      };
    });
    if (!updated) return;
    pushNotification('validation_admin', {
      title: `${decision === 'approved' ? 'Validé' : 'Refusé'} — ${est.number}`,
      body: cleanComment
        ? `${currentActor.name} : ${cleanComment}`
        : `${label} par ${currentActor.name}.`,
      targetRoles: ['commercial'],
      estimationId: est.id,
      estimationNumber: est.number,
      createdAt: nowIso,
    });
    void (async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        await decideServerRiskApproval(est.id, {decision, comment: cleanComment || undefined});
      } catch {
        // Local decision already applied
      }
    })();
    pushToast(
      `${label} pour ${est.number}.`,
      decision === 'approved' ? 'success' : 'warning',
    );
  };

  const handleSendBalanceReminders = () => {
    const targets = estimationsRef.current.filter((e) => {
      if (e.status === 'corbeille' || e.status === 'archive') return false;
      if (e.paymentConfig?.planType !== 'acompte') return false;
      if (e.paymentConfig?.balanceDue !== 'avant_expedition') return false;
      if (e.balanceReminderSentAt) return false;
      const s = computePaymentSummary(e);
      return s.isDepositSettled && s.remainingTTC > 0.01;
    });
    if (targets.length === 0) {
      pushToast('Aucun rappel de solde à envoyer.', 'info');
      return;
    }
    for (const est of targets) {
      const remaining = computePaymentSummary(est).remainingTTC;
      updateEstimationWithAudit(est.id, (item, nowIso) => ({
        next: {...item, balanceReminderSentAt: nowIso, updatedAt: nowIso},
        entry: createHistoryEntry(
          item.status,
          nowIso,
          {
            action: 'facture',
            actionLabel: 'Rappel de solde envoyé',
            toStatus: item.status,
            details: `Rappel envoyé pour le solde restant de ${formatCurrency(remaining)} TTC avant expédition.`,
            internalOnly: true,
          },
          ACTORS.system,
        ),
      }));
      pushNotification('rappel_solde', {
        title: `Rappel — solde avant expédition (${est.orderNumber || est.number})`,
        body: `Solde restant à régler : ${formatCurrency(remaining)} TTC.`,
        targetRoles: ['client'],
        targetCustomerId: est.customerId,
        estimationId: est.id,
        estimationNumber: est.number,
        orderNumber: est.orderNumber,
      });
    }
    pushToast(
      `${targets.length} rappel${targets.length > 1 ? 's' : ''} de solde envoyé${targets.length > 1 ? 's' : ''}.`,
    );
  };

  const handleCopyLink = (url: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).catch(() => {
        // Ignore clipboard denial in restricted iframes
      });
    }
    pushToast(`${label} copié.`, 'info');
  };

  const handleMarkAllNotificationsRead = () => {
    const visibleIds = new Set(scopedNotifications.map((n) => n.id));
    setNotifications((prev) =>
      prev.map((n) => (visibleIds.has(n.id) ? {...n, read: true} : n)),
    );
  };

  const handleSelectNotification = (n: AppNotification) => {
    setNotifications((prev) => prev.map((item) => (item.id === n.id ? {...item, read: true} : item)));
    setNotificationsOpen(false);
    if (isClient || !n.estimationId) return;
    const pool = isExternal ? externalOrdersRef.current : estimationsRef.current;
    const found = pool.find((e) => e.id === n.estimationId);
    if (!found) return;
    if (!isExternal) setMode(found.mode);
    if (
      !isForwarder &&
      (n.event === 'retard_fournisseur' ||
        n.event === 'reception_entrepot' ||
        n.event === 'expedition_client' ||
        n.event === 'livraison_effectuee' ||
        n.event === 'reception_client_confirmee')
    ) {
      setTrackingState({
        id: found.id,
        leg:
          n.event === 'expedition_client' ||
          n.event === 'livraison_effectuee' ||
          n.event === 'reception_client_confirmee'
            ? 'shipment'
            : 'receipt',
      });
    } else if (
      (n.event === 'paiement_confirme' ||
        n.event === 'paiement_echec' ||
        n.event === 'paiement_demande' ||
        n.event === 'rappel_solde') &&
      canManagePayments(role)
    ) {
      setPaymentId(found.id);
    } else {
      handleOpenDetails(found);
    }
  };

  const handleArchive = (est: Estimation) => {
    const current = estimationsRef.current.find((e) => e.id === est.id) ?? est;
    if (!canTransitionToOrderStatus(current as unknown as Record<string, unknown>, 'archive')) {
      pushToast(
        'Une estimation non payée ne peut pas être archivée comme commande. Utilisez la corbeille si nécessaire.',
        'warning',
      );
      return;
    }
    animateOrderToTab(est.id, 'archive', () => {
      updateEstimationWithAudit(est.id, (item, nowIso) => ({
        next: {
          ...item,
          previousStatus: item.status,
          status: 'archive',
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'archivage',
          actionLabel: 'Archivage',
          toStatus: 'archive',
          details: 'Dossier archivé.',
        }),
      }));
      pushToast(`${est.number} archivé.`);
      return true;
    });
  };

  const handleToggleLock = (est: Estimation) => {
    const nextLocked = !est.isLocked;
    updateEstimationWithAudit(est.id, (item, nowIso) => ({
      next: {
        ...item,
        isLocked: nextLocked,
        updatedAt: nowIso,
      },
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'verrouillage',
        actionLabel: nextLocked ? 'Verrouillage' : 'Déverrouillage',
        toStatus: item.status,
        details: nextLocked
          ? 'Dossier protégé contre la suppression et la restauration.'
          : 'Protection retirée.',
        changes: [
          {
            field: 'Protection archive',
            from: item.isLocked ? 'Verrouillé' : 'Libre',
            to: nextLocked ? 'Verrouillé' : 'Libre',
          },
        ],
      }),
    }));
    pushToast(nextLocked ? `${est.number} verrouillé.` : `${est.number} déverrouillé.`, 'info');
  };

  const handleRestoreToPending = (est: Estimation) => {
    if (est.isLocked) return;
    updateEstimationWithAudit(est.id, (item, nowIso) => ({
      next: {
        ...item,
        status: 'en_attente',
        updatedAt: nowIso,
      },
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'restauration',
        actionLabel: 'Restauration',
        toStatus: 'en_attente',
        details: 'Restauré depuis les archives.',
      }),
    }));
    pushToast(`${est.number} restauré en En attente.`);
  };

  const handleRevertLastStep = (est: Estimation) => {
    if (est.isLocked) return;
    const plan = getPreviousStepTarget(est);
    if (!plan) return;
    const updated = updateEstimationWithAudit(est.id, (item, nowIso) => ({
      next: {
        ...item,
        ...(plan.extraUpdates as Partial<Estimation>),
        status: plan.targetStatus,
        updatedAt: nowIso,
      },
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'restauration',
        actionLabel: 'Retour à l’étape précédente',
        toStatus: plan.targetStatus,
        details: `${plan.actionLabel} (depuis ${STATUS_LABELS[item.status] ?? item.status}).`,
      }),
    }));
    if (updated) {
      void (async () => {
        try {
          await ensureServerSession(currentActorRef.current);
          const res = await updateOrderDossierStatusOnServer(updated.id, {
            expectedVersion: (updated as Estimation & {version?: number}).version ?? 1,
            targetStatus: plan.targetStatus,
            enabled: true,
            reason: plan.actionLabel,
            revertStep: true,
            extraUpdates: plan.extraUpdates,
          });
          if (res?.order) {
            replaceServerOrder(res.order);
          }
        } catch (err) {
          pushToast(
            err instanceof Error
              ? err.message
              : 'Impossible d’enregistrer le retour en arrière sur le serveur.',
            'error',
          );
        }
      })();
      focusOrderInTab(
        updated.id,
        plan.targetStatus === 'en_livraison'
          ? 'transitaire'
          : plan.targetStatus === 'livre' ||
              plan.targetStatus === 'reception_confirmee' ||
              plan.targetStatus === 'livraison_client'
            ? 'entrepot'
            : (plan.targetStatus as StatusTabId),
      );
      pushToast(`${updated.orderNumber || updated.number} : ${plan.actionLabel}.`);
    }
  };

  const singleSelectedRevertible = useMemo(() => {
    if (selectedIds.size === 1) {
      const onlyId = Array.from(selectedIds)[0];
      const found = estimations.find((e) => e.id === onlyId);
      if (!found) return null;
      return getPreviousStepTarget(found) ? found : null;
    }
    if (selectedIds.size === 0 && activeTabItems.length === 1) {
      const sole = activeTabItems[0];
      return getPreviousStepTarget(sole) ? sole : null;
    }
    return null;
  }, [selectedIds, estimations, activeTabItems]);

  const applySnapshotWithServerSync = (
    targetSnapshot: Estimation,
    auditLabel: string,
    auditDetails: string,
  ) => {
    suppressUndoRecordRef.current = true;
    try {
      updateEstimationWithAudit(targetSnapshot.id, (item, nowIso) => ({
        next: {
          ...targetSnapshot,
          history: item.history,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'restauration',
          actionLabel: auditLabel,
          toStatus: targetSnapshot.status,
          details: auditDetails,
        }),
      }));
    } finally {
      suppressUndoRecordRef.current = false;
    }
    void (async () => {
      try {
        await ensureServerSession(currentActorRef.current);
        const res = await updateOrderDossierStatusOnServer(targetSnapshot.id, {
          expectedVersion: (targetSnapshot as Estimation & {version?: number}).version ?? 1,
          targetStatus: targetSnapshot.status,
          enabled: true,
          reason: auditLabel,
          revertStep: true,
          extraUpdates: {
            previousStatus: targetSnapshot.previousStatus ?? null,
            deliveredAt: targetSnapshot.deliveredAt ?? null,
            pickedUpAt: targetSnapshot.pickedUpAt ?? null,
            supplierReadyAt: targetSnapshot.supplierReadyAt ?? null,
            supplierReadyForDelivery: Boolean(targetSnapshot.supplierReadyAt),
            forwarderStatus:
              targetSnapshot.status === 'livre'
                ? 'livre_entrepot'
                : targetSnapshot.status === 'en_livraison'
                  ? 'en_cours'
                  : null,
            receiptConfirmed: targetSnapshot.status === 'reception_confirmee',
            receipt: targetSnapshot.receipt,
            shipments: targetSnapshot.shipments,
            deliveryProof: targetSnapshot.deliveryProof ?? null,
            leadTime: targetSnapshot.leadTime ?? null,
          },
        });
        if (res?.order) {
          replaceServerOrder(res.order);
        }
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : 'Impossible de synchroniser cette action avec le serveur.',
          'error',
        );
      }
    })();
    focusOrderInTab(
      targetSnapshot.id,
      targetSnapshot.status === 'en_livraison'
        ? 'transitaire'
        : targetSnapshot.status === 'livre' ||
            targetSnapshot.status === 'reception_confirmee' ||
            targetSnapshot.status === 'livraison_client'
          ? 'entrepot'
          : (targetSnapshot.status as StatusTabId),
    );
  };

  const handleUndoLastAction = () => {
    if (!(isAdmin || role === 'commercial')) return;
    const top = undoStack[0];
    if (top) {
      const nextUndo = undoStack.slice(1);
      const nextRedo = [top, ...redoStack].slice(0, 20);
      setUndoStack(nextUndo);
      setRedoStack(nextRedo);
      persistUndoHistory(nextUndo, nextRedo);
      applySnapshotWithServerSync(
        top.before,
        'Annulation de la dernière action',
        `Annulé : ${top.actionLabel} (retour à ${STATUS_LABELS[top.before.status] ?? top.before.status}).`,
      );
      pushToast(`${top.number} : action « ${top.actionLabel} » annulée.`);
      return;
    }
    if (singleSelectedRevertible) {
      handleRevertLastStep(singleSelectedRevertible);
    }
  };

  const handleRedoLastAction = () => {
    if (!(isAdmin || role === 'commercial')) return;
    const top = redoStack[0];
    if (!top) return;
    const nextRedo = redoStack.slice(1);
    const nextUndo = [top, ...undoStack].slice(0, 20);
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    persistUndoHistory(nextUndo, nextRedo);
    applySnapshotWithServerSync(
      top.after,
      'Rétablissement de l’action',
      `Rétabli : ${top.actionLabel} (vers ${STATUS_LABELS[top.after.status] ?? top.after.status}).`,
    );
    pushToast(`${top.number} : action « ${top.actionLabel} » rétablie.`);
  };

  const handleRestoreFromTrash = (est: Estimation) => {
    const rawTarget: EstimationStatus =
      est.previousStatus && est.previousStatus !== 'corbeille' ? est.previousStatus : 'en_attente';
    let targetStatus: EstimationStatus =
      rawTarget === 'fournisseur' && est.mode === 'vente' && !est.supplierId
        ? 'traite'
        : rawTarget;
    if (!canTransitionToOrderStatus(est as unknown as Record<string, unknown>, targetStatus)) {
      targetStatus = 'en_attente';
    }
    updateEstimationWithAudit(est.id, (item, nowIso) => ({
      next: {
        ...item,
        status: targetStatus,
        ...(targetStatus === 'en_attente' &&
        !hasConfirmedPaymentHistory(item as unknown as Record<string, unknown>)
          ? {orderNumber: undefined, orderCreatedAt: undefined}
          : {}),
        updatedAt: nowIso,
      },
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'restauration',
        actionLabel: 'Restauration',
        toStatus: targetStatus,
        details: 'Restauré depuis la corbeille.',
      }),
    }));
    pushToast(`${est.number} restauré.`);
  };

  const handleMoveToTrashSingle = (est: Estimation) => {
    updateEstimationWithAudit(est.id, (item, nowIso) => ({
      next: {
        ...item,
        previousStatus: item.status,
        status: 'corbeille',
        updatedAt: nowIso,
      },
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'corbeille',
        actionLabel: 'Mise en corbeille',
        toStatus: 'corbeille',
        details: `Déplacé depuis ${STATUS_LABELS[item.status]}.`,
      }),
    }));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(est.id);
      return next;
    });
    pushToast(`${est.number} déplacé dans la corbeille.`, 'info');
  };

  const deletePermanentWithAudit = (id: string, isBulk: boolean) => {
    const existing = estimationsRef.current.find((item) => item.id === id);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    const totals = computeTotals(existing);
    const prevLabel = existing.previousStatus
      ? STATUS_LABELS[existing.previousStatus]
      : STATUS_LABELS[existing.status];
    const entry = createHistoryEntry(existing.status, nowIso, {
      action: 'suppression',
      actionLabel: isBulk ? 'Suppression définitive (lot)' : 'Suppression définitive',
      toStatus: 'corbeille',
      details: `${existing.products.length} ligne${existing.products.length > 1 ? 's' : ''} · Statut précédent : ${prevLabel}.`,
      internalPriceDetails: `Montant archivé avant suppression : ${formatCurrency(totals.totalHT)} HT · ${formatCurrency(totals.totalTTC)} TTC`,
      internalOnly: true,
    });
    const nextList = estimationsRef.current.filter((item) => item.id !== id);
    estimationsRef.current = nextList;
    setEstimations(nextList);
    commitAuditEntries([toAuditEntry(existing, entry)]);
  };

  const handleDeletePermanentSingle = (est: Estimation) => {
    deletePermanentWithAudit(est.id, false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(est.id);
      return next;
    });
    if (detailsState.id === est.id) setDetailsState({open: false, isCreating: false, id: null});
    pushToast(`${est.number} supprimé définitivement (trace conservée au journal).`, 'info');
  };

  const handleEmptyTrash = () => {
    if (!isAdmin) return;
    const trashed = estimationsRef.current.filter(
      (e) => e.mode === mode && e.status === 'corbeille',
    );
    if (trashed.length === 0) return;
    const count = trashed.length;
    const ids = trashed.map((e) => e.id);
    const affectedCustomerIds = new Set(trashed.map((e) => e.customerId));
    setPendingConfirm({
      title: 'Vider la corbeille',
      message: `Supprimer définitivement ${
        count === 1 ? 'le dossier' : `les ${count} dossiers`
      } de la corbeille (${mode === 'vente' ? 'Vente' : 'Location'}) ?`,
      detail:
        'Cette action est irréversible. Les traces de suppression restent conservées dans le journal global.',
      confirmLabel: 'Vider la corbeille',
      variant: 'danger',
      onConfirm: () => {
        const nowIso = new Date().toISOString();
        const auditEntries: AuditLogEntry[] = trashed.map((existing) => {
          const totals = computeTotals(existing);
          const prevLabel = existing.previousStatus
            ? STATUS_LABELS[existing.previousStatus]
            : STATUS_LABELS[existing.status];
          const entry = createHistoryEntry(existing.status, nowIso, {
            action: 'suppression',
            actionLabel: 'Vidage de la corbeille',
            toStatus: 'corbeille',
            details: `${existing.products.length} ligne${existing.products.length > 1 ? 's' : ''} · Statut précédent : ${prevLabel}.`,
            internalPriceDetails: `Montant archivé avant suppression : ${formatCurrency(totals.totalHT)} HT · ${formatCurrency(totals.totalTTC)} TTC`,
            internalOnly: true,
          });
          return toAuditEntry(existing, entry);
        });
        const idSet = new Set(ids);
        const nextList = estimationsRef.current.filter((item) => !idSet.has(item.id));
        estimationsRef.current = nextList;
        setEstimations(nextList);
        commitAuditEntries(auditEntries);

        const nextCustomers = customersRef.current.map((cus) => {
          if (!affectedCustomerIds.has(cus.id)) return cus;
          if (!canDeactivateProvisionalCustomer(cus, nextList)) return cus;
          return {
            ...cus,
            accessStatus: 'disabled' as const,
            disabledAt: nowIso,
            disabledReason: 'Suppression définitive depuis la corbeille.',
            updatedAt: nowIso,
          };
        });
        customersRef.current = nextCustomers;
        setCustomers(nextCustomers);

        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
        if (detailsState.id && idSet.has(detailsState.id)) {
          setDetailsState({open: false, isCreating: false, id: null});
        }
        setPage(1);
        pushToast(
          `Corbeille vidée (${count} dossier${count > 1 ? 's' : ''} supprimé${count > 1 ? 's' : ''} définitivement).`,
          'info',
        );
      },
    });
  };

  const handleAssignSales = (estimationId: string, nextSalesName: string) => {
    if (!isAdmin) return;
    let changed = false;
    let dossierLabel = '';
    const rep = nextSalesName ? getSalesRepByName(nextSalesName) : undefined;
    const nextSalesUid = rep?.id ?? '';
    const currentTarget = estimationsRef.current.find((e) => e.id === estimationId);
    const expectedVersion =
      typeof (currentTarget as any)?.version === 'number' ? (currentTarget as any).version : 0;

    updateEstimationWithAudit(estimationId, (item, nowIso) => {
      if (item.assignedSalesName === nextSalesName) return null;
      changed = true;
      dossierLabel = item.orderNumber || item.number;
      const fromLabel = item.assignedSalesName || 'Non assigné';
      const toLabel = nextSalesName || 'Non assigné';
      return {
        next: {
          ...item,
          assignedSalesName: nextSalesName,
          assignedSalesUid: nextSalesUid || undefined,
          // Reset read state so the newly assigned commercial sees the estimation in green as new.
          commercialReadAt: undefined,
          updatedAt: nowIso,
        },
        entry: createHistoryEntry(item.status, nowIso, {
          action: 'modification',
          actionLabel: 'Assignation commerciale',
          toStatus: item.status,
          details: `${fromLabel} → ${toLabel}`,
          changes: [{field: 'Commercial assigné', from: fromLabel, to: toLabel}],
          internalOnly: true,
        }),
      };
    });
    if (changed) {
      pushToast(
        nextSalesName
          ? `${dossierLabel} assigné à ${nextSalesName}.`
          : `${dossierLabel} passé en non assigné (visible par l’admin uniquement).`,
        'info',
      );
      void updateEstimationOrderOnServer(estimationId, {
        expectedVersion,
        assignedSalesName: nextSalesName,
        assignedSalesUid: nextSalesUid,
      })
        .then(({ order }) => {
          if (order) replaceServerOrder(order);
        })
        .catch((err) => {
          pushToast(
            err instanceof Error
              ? `Échec de sauvegarde de l’assignation : ${err.message}`
              : 'Échec de sauvegarde de l’assignation.',
            'error',
          );
        });
    }
  };

  // --- Chat ---
  const handleOpenChat = (est: Estimation) => {
    if (isForwarder) return;
    setChatId(est.id);
    if (isSupplier) {
      handleSupplierAutoRead(est);
      const nextExternal = externalOrdersRef.current.map((item) =>
        item.id === est.id ? {...item, unreadForSupplier: 0} : item,
      );
      externalOrdersRef.current = nextExternal;
      setExternalOrders(nextExternal);
      const seq = sessionReqSeqRef.current;
      void ensureServerSession(currentActorRef.current)
        .then(() => runSupplierAction(est.id, 'mark_read'))
        .then((updated) => {
          if (seq === sessionReqSeqRef.current) replaceExternalOrder(updated);
        })
        .catch(() => {
          // Ignore transient read-receipt error
        });
      return;
    }
    if (role === 'commercial') {
      handleCommercialAutoRead(est);
    }
    const nextList = estimationsRef.current.map((item) =>
      item.id === est.id
        ? {
            ...item,
            unreadForInternal: 0,
            ...(role === 'commercial' && !item.commercialReadAt
              ? {commercialReadAt: new Date().toISOString()}
              : {}),
          }
        : item,
    );
    estimationsRef.current = nextList;
    setEstimations(nextList);
  };

  const handleToggleSupplierTranslation = (supplierId: string, enabled: boolean) => {
    const nowIso = new Date().toISOString();
    setTranslationPrefs((prev) => {
      const existing = prev.suppliers[supplierId];
      return {
        ...prev,
        suppliers: {
          ...prev.suppliers,
          [supplierId]: {
            languageCode: existing?.languageCode ?? DEFAULT_SUPPLIER_LANGUAGE_CODE,
            translationEnabled: enabled,
            updatedAt: nowIso,
          },
        },
      };
    });
    void saveSupplierTranslationPref(supplierId, {translationEnabled: enabled});
  };

  const handleChangeSupplierLanguage = (supplierId: string, languageCode: string) => {
    const canonical = canonicalizeSupplierLanguageCode(languageCode);
    if (!canonical) return;
    const nowIso = new Date().toISOString();
    setTranslationPrefs((prev) => {
      const existing = prev.suppliers[supplierId];
      const nextCodes = prev.availableLanguageCodes.includes(canonical)
        ? prev.availableLanguageCodes
        : [...prev.availableLanguageCodes, canonical];
      return {
        availableLanguageCodes: nextCodes,
        suppliers: {
          ...prev.suppliers,
          [supplierId]: {
            languageCode: canonical,
            translationEnabled: existing?.translationEnabled ?? false,
            updatedAt: nowIso,
          },
        },
      };
    });
    void saveSupplierTranslationPref(supplierId, {languageCode: canonical});
  };

  const handleAddChatLanguage = (languageCode: string, supplierId?: string) => {
    const canonical = canonicalizeSupplierLanguageCode(languageCode);
    if (!canonical) return;
    const nowIso = new Date().toISOString();
    setTranslationPrefs((prev) => {
      const nextCodes = prev.availableLanguageCodes.includes(canonical)
        ? prev.availableLanguageCodes
        : [...prev.availableLanguageCodes, canonical];
      const nextSuppliers = {...prev.suppliers};
      if (supplierId) {
        const existing = nextSuppliers[supplierId];
        nextSuppliers[supplierId] = {
          languageCode: canonical,
          translationEnabled: existing?.translationEnabled ?? false,
          updatedAt: nowIso,
        };
      }
      return {availableLanguageCodes: nextCodes, suppliers: nextSuppliers};
    });
    void addServerChatLanguage(canonical).then(() => {
      if (supplierId) {
        return saveSupplierTranslationPref(supplierId, {languageCode: canonical});
      }
      return null;
    });
    pushToast(`Langue ajoutée : ${getLanguageLabel(canonical)}.`, 'info');
  };

  const handleSendMessage = async (estimationId: string, content: string): Promise<void> => {
    if (isForwarder) return;
    const senderSide: 'internal' | 'supplier' = isSupplier ? 'supplier' : 'internal';
    const senderActor = currentActorRef.current;
    const pool = isSupplier ? externalOrdersRef.current : estimationsRef.current;
    const currentEst = pool.find((e) => e.id === estimationId);
    const supplierId = currentEst?.supplierId;
    const supplierPref = supplierId ? translationPrefsRef.current.suppliers[supplierId] : undefined;
    const translationEnabled = Boolean(supplierId && supplierPref?.translationEnabled);
    const supplierLang = supplierPref?.languageCode ?? DEFAULT_SUPPLIER_LANGUAGE_CODE;

    let translationFields: Pick<
      ChatMessage,
      | 'originalText'
      | 'translatedText'
      | 'sourceLang'
      | 'targetLang'
      | 'translationStatus'
      | 'translationErrorCode'
    > = {
      originalText: content,
      translatedText: null,
      translationStatus: 'disabled',
    };

    if (translationEnabled) {
      const sourceLang = senderSide === 'internal' ? INTERNAL_LANGUAGE_CODE : null;
      const targetLang = senderSide === 'internal' ? supplierLang : INTERNAL_LANGUAGE_CODE;
      const result = await requestMessageTranslation({text: content, sourceLang, targetLang});
      translationFields = {
        originalText: content,
        translatedText: result.translated ? result.translatedText : null,
        sourceLang: result.sourceLang,
        targetLang: result.targetLang,
        translationStatus: result.status,
        translationErrorCode: result.errorCode,
      };
    }

    if (isSupplier) {
      const nowIso = new Date().toISOString();
      try {
        await ensureServerSession(senderActor);
        const updated = await runSupplierAction(estimationId, 'message', {
          message: {
            id: makeId('m'),
            timestamp: nowIso,
            senderSide: 'supplier',
            sender: senderActor,
            content,
            ...translationFields,
          },
        });
        replaceExternalOrder(updated);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Impossible d’envoyer le message.',
          'error',
        );
      }
      return;
    }

    const frenchPreview =
      senderSide === 'supplier' && translationFields.translatedText
        ? translationFields.translatedText
        : content;

    const nowIsoMsg = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: makeId('m'),
      timestamp: nowIsoMsg,
      senderSide,
      sender: senderActor,
      content,
      ...translationFields,
    };

    updateEstimationWithAudit(estimationId, (item, nowIso) => ({
      next: {
        ...item,
        updatedAt: nowIso,
        messages: [...item.messages, newMsg],
        unreadForInternal: item.unreadForInternal,
        unreadForSupplier: item.unreadForSupplier + 1,
      },
      entry: createHistoryEntry(
        item.status,
        nowIso,
        {
          action: 'message',
          actionLabel: 'Message envoyé',
          toStatus: item.status,
          details: `« ${truncateSnippet(frenchPreview, 110)} »`,
        },
        senderActor,
      ),
    }));

    try {
      await ensureServerSession(senderActor);
      const updated = await runSupplierAction(estimationId, 'message', {
        message: newMsg,
      });
      if (updated) replaceServerOrder(updated);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Message non enregistré sur le serveur.',
        'warning',
      );
    }
  };



  // --- Bulk actions with real progress bar ---
  const runBulkAction = async (
    ids: string[],
    label: string,
    applyOne: (id: string) => void,
    summaryText: string,
  ) => {
    if (ids.length === 0) return;
    setBulkProgress({label, done: 0, total: ids.length});
    for (let i = 0; i < ids.length; i += 1) {
      applyOne(ids[i]);
      setBulkProgress({label, done: i + 1, total: ids.length});
      await new Promise((resolve) => window.setTimeout(resolve, 140));
    }
    setBulkProgress(null);
    setSelectedIds(new Set());
    pushToast(summaryText);
  };

  const selectedList = useMemo(
    () => activeTabItems.filter((e) => selectedIds.has(e.id)),
    [activeTabItems, selectedIds],
  );

  const handleBulkArchive = () => {
    const eligible = selectedList.filter((e) =>
      canTransitionToOrderStatus(e as unknown as Record<string, unknown>, 'archive'),
    );
    const skipped = selectedList.length - eligible.length;
    if (eligible.length === 0) {
      pushToast(
        'Aucune estimation non payée ne peut être archivée comme commande.',
        'warning',
      );
      return;
    }
    const ids = eligible.map((e) => e.id);
    void runBulkAction(
      ids,
      'Archivage en cours',
      (id) =>
        updateEstimationWithAudit(id, (item, nowIso) => ({
          next: {
            ...item,
            previousStatus: item.status,
            status: 'archive',
            updatedAt: nowIso,
          },
          entry: createHistoryEntry(item.status, nowIso, {
            action: 'archivage',
            actionLabel: 'Archivage (lot)',
            toStatus: 'archive',
          }),
        })),
      skipped > 0
        ? `${ids.length} commande${ids.length > 1 ? 's' : ''} archivée${ids.length > 1 ? 's' : ''} (${skipped} estimation${skipped > 1 ? 's' : ''} non payée${skipped > 1 ? 's' : ''} ignorée${skipped > 1 ? 's' : ''}).`
        : `${ids.length} dossier${ids.length > 1 ? 's' : ''} archivé${ids.length > 1 ? 's' : ''}.`,
    );
  };

  const handleBulkTrash = () => {
    const eligible = selectedList.filter((e) => !(e.status === 'archive' && e.isLocked));
    const skipped = selectedList.length - eligible.length;
    if (eligible.length === 0) {
      pushToast('Tous les dossiers sélectionnés sont verrouillés.', 'warning');
      return;
    }
    setPendingConfirm({
      title: 'Mettre à la corbeille',
      message: `Déplacer ${eligible.length} dossier${eligible.length > 1 ? 's' : ''} vers la corbeille ?`,
      detail:
        skipped > 0
          ? `${skipped} dossier${skipped > 1 ? 's verrouillés seront ignorés' : ' verrouillé sera ignoré'}.`
          : 'Vous pourrez les restaurer depuis l’onglet Corbeille.',
      confirmLabel: 'Mettre à la corbeille',
      variant: 'warning',
      onConfirm: () => {
        const ids = eligible.map((e) => e.id);
        void runBulkAction(
          ids,
          'Mise en corbeille',
          (id) =>
            updateEstimationWithAudit(id, (item, nowIso) => ({
              next: {
                ...item,
                previousStatus: item.status,
                status: 'corbeille',
                updatedAt: nowIso,
              },
              entry: createHistoryEntry(item.status, nowIso, {
                action: 'corbeille',
                actionLabel: 'Mise en corbeille (lot)',
                toStatus: 'corbeille',
                details: `Déplacé depuis ${STATUS_LABELS[item.status]}.`,
              }),
            })),
          `${ids.length} dossier${ids.length > 1 ? 's' : ''} déplacé${ids.length > 1 ? 's' : ''} dans la corbeille.${skipped > 0 ? ` (${skipped} verrouillé${skipped > 1 ? 's' : ''} ignoré${skipped > 1 ? 's' : ''})` : ''}`,
        );
      },
    });
  };

  const handleBulkRestore = () => {
    const fromArchive = currentTabDef.id === 'archive';
    const eligible = fromArchive ? selectedList.filter((e) => !e.isLocked) : selectedList;
    const skipped = selectedList.length - eligible.length;
    if (eligible.length === 0) {
      pushToast('Tous les dossiers sélectionnés sont verrouillés.', 'warning');
      return;
    }
    const ids = eligible.map((e) => e.id);
    void runBulkAction(
      ids,
      'Restauration en cours',
      (id) =>
        updateEstimationWithAudit(id, (item, nowIso) => {
          const target: EstimationStatus = fromArchive
            ? 'en_attente'
            : item.previousStatus && item.previousStatus !== 'corbeille'
              ? item.previousStatus
              : 'en_attente';
          return {
            next: {
              ...item,
              status: target,
              updatedAt: nowIso,
            },
            entry: createHistoryEntry(item.status, nowIso, {
              action: 'restauration',
              actionLabel: 'Restauration (lot)',
              toStatus: target,
              details: fromArchive
                ? 'Restauré depuis les archives.'
                : 'Restauré depuis la corbeille.',
            }),
          };
        }),
      `${ids.length} dossier${ids.length > 1 ? 's' : ''} restauré${ids.length > 1 ? 's' : ''}.${skipped > 0 ? ` (${skipped} verrouillé${skipped > 1 ? 's' : ''} ignoré${skipped > 1 ? 's' : ''})` : ''}`,
    );
  };

  const handleBulkDeletePermanent = () => {
    const ids = selectedList.map((e) => e.id);
    setPendingConfirm({
      title: 'Supprimer définitivement',
      message: `Supprimer définitivement ${ids.length} dossier${ids.length > 1 ? 's' : ''} ?`,
      detail:
        'Cette action est irréversible. La trace de suppression reste conservée dans le journal global.',
      confirmLabel: 'Supprimer définitivement',
      variant: 'danger',
      onConfirm: () => {
        void runBulkAction(
          ids,
          'Suppression définitive',
          (id) => deletePermanentWithAudit(id, true),
          `${ids.length} dossier${ids.length > 1 ? 's' : ''} supprimé${ids.length > 1 ? 's' : ''} définitivement (traces conservées).`,
        );
      },
    });
  };

  const logPdfExportAudit = (snapshot: Estimation, invoice?: Invoice | null, mode: 'download' | 'print' = 'download') => {
    if (isExternal || !estimationsRef.current.some((e) => e.id === snapshot.id)) return;
    const verb = mode === 'print' ? 'imprimée' : 'téléchargée en PDF';
    updateEstimationWithAudit(snapshot.id, (item, nowIso) => ({
      next: item,
      entry: createHistoryEntry(item.status, nowIso, {
        action: 'export',
        actionLabel: invoice ? `Export ${invoice.number}` : 'Export PDF',
        toStatus: item.status,
        details: invoice
          ? `${INVOICE_TYPE_LABELS[invoice.type]} ${invoice.number} ${verb}.`
          : isOrderStatus(item.status)
            ? `Bon de commande ${mode === 'print' ? 'imprimé' : 'téléchargé en PDF'}.`
            : `Fiche estimation ${mode === 'print' ? 'imprimée' : 'téléchargée en PDF'}.`,
        internalOnly: true,
      }),
    }));
  };

  const handleExportPdf = (snapshot: Estimation, invoice?: Invoice | null) => {
    if (isForwarder) return;
    if (isTestRental(snapshot)) {
      pushToast(
        'Dossier de test exclu des exports PDF afin de ne pas se mélanger aux vrais dossiers.',
        'error',
      );
      return;
    }
    setPrintTarget({estimation: snapshot, invoice: invoice ?? null});
    setPdfPreviewOpen(true);
  };

  const allAuditEntries = useMemo(() => {
    if (serverAuditEntries.length === 0) return auditLog;
    const clientLabelLookup = new Map<string, string>();
    for (const est of estimations) {
      clientLabelLookup.set(est.id, est.client?.company || est.client?.name || 'Client');
    }
    const mapped = serverAuditEntries.map((rec) => serverAuditToEntry(rec, clientLabelLookup));
    const seen = new Set<string>();
    const combined: AuditLogEntry[] = [];
    for (const entry of [...mapped, ...auditLog]) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      combined.push(entry);
    }
    combined.sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
    return combined;
  }, [auditLog, serverAuditEntries, estimations]);

  const callsByCustomer = useMemo(() => {
    const map = new Map<string, CallLogEntry[]>();
    for (const c of calls) {
      if (!c.customerId) continue;
      const list = map.get(c.customerId);
      if (list) list.push(c);
      else map.set(c.customerId, [c]);
    }
    for (const list of Array.from(map.values())) {
      list.sort((a, b) => (Date.parse(b.calledAt) || 0) - (Date.parse(a.calledAt) || 0));
    }
    return map;
  }, [calls]);

  const handleCallCustomer = useCallback(
    (est: Estimation) => {
      if (role !== 'admin' && role !== 'commercial') return;
      const phone = est.client?.phone?.trim();
      const isMobile =
        typeof navigator !== 'undefined' &&
        /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (phone && !isMobile && navigator.clipboard?.writeText) {
        void navigator.clipboard
          .writeText(phone)
          .then(() => pushToast('Numéro copié', 'info'))
          .catch(() => {
            // Clipboard permission may be restricted in some browsers
          });
      }
      setCallModalEstimationId(est.id);
    },
    [role, pushToast],
  );

  const handleSaveCall = useCallback(
    async (payload: CreateCallPayload) => {
      const saved = await createServerCall(payload);
      setCalls((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
      if (saved.orderId) {
        const label = getCallOutcomeLabel(saved.outcome, saved.otherLabel);
        const nowIso = saved.calledAt;
        const entry = createHistoryEntry(
          estimationsRef.current.find((e) => e.id === saved.orderId)?.status ?? 'en_attente',
          nowIso,
          {
            action: 'appel',
            actionLabel: `Appel client — ${label}`,
            toStatus: estimationsRef.current.find((e) => e.id === saved.orderId)?.status ?? 'en_attente',
            details: saved.note || undefined,
            internalOnly: true,
          },
        );
        setEstimations((prev) =>
          prev.map((e) =>
            e.id === saved.orderId ? {...e, history: [entry, ...(e.history ?? [])]} : e,
          ),
        );
      }
      if (currentActorRef.current.role === 'admin') {
        void fetchServerAuditLogs(400)
          .then((records) => setServerAuditEntries(records))
          .catch(() => {
            // Ignore refresh errors
          });
      }

      // Strictly auto-send SMS & email ONLY for 'occupe' or 'pas_de_reponse'
      if (saved.outcome === 'occupe' || saved.outcome === 'pas_de_reponse') {
        const linked = estimationsRef.current.find((e) => e.id === saved.orderId);
        const callDate = new Date(saved.calledAt);
        const dateAppel = callDate.toLocaleDateString('fr-FR');
        const heureAppel = callDate.toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const tplSms = getResolvedTemplate(
          settingsRef.current,
          'appel_injoignable',
          'Client injoignable / occupé',
          'sms',
        );
        const rendered = (tplSms.body || '')
          .split('{{client}}')
          .join(saved.customerName || 'Client')
          .split('{{numero_commande}}')
          .join(saved.orderNumber || saved.estimationNumber || '—')
          .split('{{date_appel}}')
          .join(dateAppel)
          .split('{{heure_appel}}')
          .join(heureAppel);
        pushNotification('appel_injoignable', {
          title: `Nous avons tenté de vous joindre (${dateAppel} à ${heureAppel})`,
          body:
            rendered ||
            `Bonjour ${saved.customerName}, nous avons essayé de vous joindre le ${dateAppel} à ${heureAppel}.`,
          targetRoles: ['client'],
          targetCustomerId: saved.customerId,
          estimationId: linked?.id,
          estimationNumber: saved.estimationNumber,
          orderNumber: saved.orderNumber,
        });
        pushToast('Appel enregistré · SMS & e-mail envoyés automatiquement au client.');
      } else {
        pushToast('Appel enregistré.');
      }
    },
    [createHistoryEntry, pushNotification, pushToast],
  );

  const handleAddCallCorrection = useCallback(
    async (callId: string, text: string) => {
      const updated = await addServerCallCorrection(callId, text);
      setCalls((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (currentActorRef.current.role === 'admin') {
        void fetchServerAuditLogs(400)
          .then((records) => setServerAuditEntries(records))
          .catch(() => {
            // Ignore refresh errors
          });
      }
      pushToast('Note de correction ajoutée.', 'info');
    },
    [pushToast],
  );

  // Live resolved objects for drawers/modals (external roles strictly read from server-filtered pool)
  const activePool = isExternal ? externalOrders : estimations;
  const detailsEstimation = detailsState.id
    ? activePool.find((e) => e.id === detailsState.id) ?? null
    : null;
  const detailsCustomer =
    !isExternal && detailsEstimation
      ? customers.find((c) => c.id === detailsEstimation.customerId) ?? null
      : null;
  const historyEstimation = historyId
    ? activePool.find((e) => e.id === historyId) ?? null
    : null;
  const callModalEstimation =
    (role === 'admin' || role === 'commercial') && callModalEstimationId
      ? estimations.find((e) => e.id === callModalEstimationId) ?? null
      : null;
  const callHistoryEstimation =
    isInternal && callHistoryEstimationId
      ? estimations.find((e) => e.id === callHistoryEstimationId) ?? null
      : null;
  const chatEstimation =
    !isForwarder && chatId ? activePool.find((e) => e.id === chatId) ?? null : null;
  const trackingEstimation = trackingState.id
    ? activePool.find((e) => e.id === trackingState.id) ?? null
    : null;
  const paymentEstimation =
    isInternal && paymentId ? estimations.find((e) => e.id === paymentId) ?? null : null;
  const refundEstimation =
    isInternal && refundId ? estimations.find((e) => e.id === refundId) ?? null : null;
  const paymentCustomer = paymentEstimation
    ? customers.find((c) => c.id === paymentEstimation.customerId) ?? null
    : null;
  const transmitEstimation =
    canTransmit && transmitModalState
      ? estimations.find((e) => e.id === transmitModalState.id) ?? null
      : null;
  const returnEstimation =
    !isForwarder && returnId ? activePool.find((e) => e.id === returnId) ?? null : null;
  const existingIds = useMemo(() => new Set(estimations.map((e) => e.id)), [estimations]);

  const handleRefundAction = useCallback(
    (
      estimationId: string,
      action: RefundActionType,
      payload: {amountTTC?: number; reason?: string; transferReference?: string; note?: string} = {},
    ) => {
      const target = estimationsRef.current.find((e) => e.id === estimationId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      const labelMap: Record<RefundActionType, string> = {
        request: 'Remboursement demandé',
        accept: 'Remboursement accepté (délai 2 à 3 jours ouvrables)',
        mark_sent: 'Remboursement effectué (virement parti)',
        report_missing: 'Client signale ne rien avoir reçu (clôture auto bloquée)',
        close_manual: 'Remboursement clôturé (Remboursé)',
        refuse: 'Remboursement refusé',
      };

      const updated = updateEstimationWithAudit(estimationId, (item) => {
        const cur = item.refund ?? {status: 'non_demande' as const};
        let nextRefund = {...cur};
        if (payload.amountTTC !== undefined) nextRefund.amountTTC = payload.amountTTC;
        if (payload.reason !== undefined) nextRefund.reason = payload.reason;
        if (payload.transferReference !== undefined) {
          nextRefund.transferReference = payload.transferReference;
        }
        if (payload.note !== undefined) nextRefund.adminNote = payload.note;

        if (action === 'request') {
          nextRefund = {
            ...nextRefund,
            status: 'demande',
            requestedAt: nowIso,
            requestedBy: currentActor.name,
            clientReportedMissing: false,
          };
        } else if (action === 'accept') {
          nextRefund = {
            ...nextRefund,
            status: 'accepte',
            acceptedAt: nowIso,
            acceptedBy: currentActor.name,
          };
        } else if (action === 'mark_sent') {
          nextRefund = {
            ...nextRefund,
            status: 'effectue',
            sentAt: nowIso,
            sentBy: currentActor.name,
            autoCloseAt: new Date(Date.now() + 15 * 86_400_000).toISOString(),
            clientReportedMissing: false,
          };
        } else if (action === 'report_missing') {
          nextRefund = {
            ...nextRefund,
            status: 'non_recu',
            clientReportedMissing: true,
            clientReportedMissingAt: nowIso,
            clientReportedMissingNote: payload.note,
            autoCloseAt: undefined,
          };
        } else if (action === 'close_manual') {
          nextRefund = {
            ...nextRefund,
            status: 'rembourse',
            closedAt: nowIso,
            closedAuto: false,
          };
        } else if (action === 'refuse') {
          nextRefund = {
            ...nextRefund,
            status: 'refuse',
            refusedAt: nowIso,
            refusedBy: currentActor.name,
          };
        }

        return {
          next: {...item, refund: nextRefund, updatedAt: nowIso},
          entry: createHistoryEntry(item.status, nowIso, {
            action: 'modification',
            actionLabel: labelMap[action],
            toStatus: item.status,
            details:
              action === 'accept'
                ? 'Votre remboursement a été accepté et est en cours de traitement, comptez 2 à 3 jours ouvrables selon la banque et les jours fériés.'
                : payload.note || payload.reason || payload.transferReference || undefined,
            internalOnly: false,
          }),
        };
      });

      if (!updated) return;
      const orderNum = updated.orderNumber || updated.number;
      if (action === 'request') {
        pushNotification('remboursement_demande', {
          title: `Remboursement demandé — ${orderNum}`,
          body: `${updated.client.company || updated.client.name} a demandé un remboursement.`,
          targetRoles: ['admin', 'commercial'],
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      } else if (action === 'accept') {
        pushNotification('remboursement_accepte', {
          title: `Remboursement accepté — ${orderNum}`,
          body: 'Votre remboursement a été accepté et est en cours de traitement, comptez 2 à 3 jours ouvrables selon la banque et les jours fériés.',
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      } else if (action === 'mark_sent') {
        pushNotification('remboursement_effectue', {
          title: `Remboursement effectué — ${orderNum}`,
          body: `Le virement de remboursement est parti.${payload.transferReference ? ` Réf. : ${payload.transferReference}` : ''} Clôture automatique sous 15 jours sans signalement.`,
          targetRoles: ['client'],
          targetCustomerId: updated.customerId,
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      } else if (action === 'report_missing') {
        pushNotification('remboursement_non_recu', {
          title: `Alerte remboursement non reçu — ${orderNum}`,
          body: `${updated.client.company || updated.client.name} signale ne rien avoir reçu. La clôture automatique est bloquée.`,
          targetRoles: ['admin', 'commercial'],
          estimationId: updated.id,
          estimationNumber: updated.number,
          orderNumber: updated.orderNumber,
        });
      }
      pushToast(labelMap[action], action === 'report_missing' ? 'warning' : 'success');
    },
    [createHistoryEntry, currentActor.name, pushNotification, pushToast, updateEstimationWithAudit],
  );

  const handleOpenDossierFromAudit = (estimationId: string) => {
    const found = estimationsRef.current.find((e) => e.id === estimationId);
    if (!found) return;
    setAuditOpen(false);
    setMode(found.mode);
    setDetailsState({open: true, isCreating: false, id: found.id});
  };

  const hasSearchOrFilter =
    Boolean(searchQuery.trim()) ||
    activeFilterCount > 0 ||
    receiptSubFilter !== 'all' ||
    shipmentSubFilter !== 'all' ||
    rentalEndFilterActive;

  return (
    <AppLanguageProvider lang={appLang} setLang={handleGlobalLanguageChange}>
    <HelpVisibilityProvider
      visible={settings.showContextualHelp ?? true}
      onToggleVisible={(next) =>
        handleSettingsChange({...settingsRef.current, showContextualHelp: next})
      }
    >
      <div
        data-surface={surfaceTheme === 'amber' ? 'amber' : undefined}
        className={`estimation-new-root ${theme === 'dark' ? 'dark' : ''} ${surfaceTheme === 'smooth' ? 'no-grain' : ''} flex-1 flex flex-col min-h-full`}
      >
      <div className="no-print relative flex-1 w-full min-h-full bg-[var(--page)] pb-16 text-[var(--ink)]">
        {/* Soft ambient top glow */}
        <span className="obs-page-glow" aria-hidden="true" />

        {/* Top bar: strict 3-zone single row */}
        <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[#f2f3f7]/85 backdrop-blur-md dark:bg-[#050507]/85">
          <div className="mx-auto flex h-14 max-w-[1560px] items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6">
            <span className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink)] whitespace-nowrap shrink-0">
              PixiaTech
            </span>

            {(initialRole ?? 'admin') === 'admin' && (
              <nav
                aria-label={appDict.roleSwitcherAria}
                className="obs-well no-scrollbar relative flex max-w-full items-center overflow-x-auto rounded-full p-1"
              >
                <span
                  ref={roleIndicatorRef}
                  aria-hidden="true"
                  className="obs-thumb pointer-events-none absolute bottom-1 left-0 top-1 rounded-full opacity-0"
                />
                {(
                  [
                    'admin',
                    'commercial',
                    'fournisseur',
                    'transitaire',
                    'client',
                  ] as const
                ).map(
                  (r) => {
                    const active = role === r;
                    return (
                      <button
                        key={r}
                        ref={(el) => {
                          roleBtnRefs.current[r] = el;
                        }}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleRoleChange(r)}
                        className={`relative z-10 rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
                          active
                            ? 'text-[var(--ink)]'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {translateRoleLabel(r, appLang)}
                      </button>
                    );
                  },
                )}
              </nav>
            )}

            <div className="flex shrink-0 items-center gap-2">
              <div
                role="group"
                aria-label={appDict.languageLabel}
                className="obs-well inline-flex h-8.5 shrink-0 items-center gap-0.5 rounded-full p-0.5"
              >
                {APP_LANGUAGES.map((opt) => {
                  const active = appLang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleGlobalLanguageChange(opt.code)}
                      aria-pressed={active}
                      title={opt.nativeLabel}
                      className={`inline-flex h-7 items-center justify-center rounded-full px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'obs-thumb text-[var(--accent)]'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              {isInternal ? (
                <button
                  type="button"
                  onClick={() => setDetailsState({open: true, isCreating: true, id: null})}
                  className="obs-well inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-[var(--accent)]/55 px-4 text-[13.5px] font-semibold text-[var(--ink)] transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] active:scale-[0.98] whitespace-nowrap shrink-0 sm:pl-2.5 sm:pr-5"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black text-[var(--accent)] ring-1 ring-white/15">
                    <Plus className="h-4 w-4" strokeWidth={2.5} />
                  </span>
                  <span className="hidden sm:inline">{appDict.newQuote}</span>
                </button>
              ) : isSupplier ? (
                <span className="hidden items-center gap-2 text-xs font-medium text-[var(--ink-soft)] whitespace-nowrap shrink-0 sm:inline-flex">
                  <AvatarThumb
                    src={activeSupplier.avatarUrl}
                    alt={activeSupplier.name}
                    fallbackSeed={activeSupplier.name}
                    size="sm"
                  />
                  <span>{activeSupplier.name}</span>
                </span>
              ) : isForwarder ? (
                <span className="hidden items-center gap-2 text-xs font-medium text-[var(--ink-soft)] whitespace-nowrap shrink-0 sm:inline-flex">
                  <AvatarThumb
                    src={activeForwarder.avatarUrl}
                    alt={activeForwarder.name}
                    fallbackSeed={activeForwarder.name}
                    size="sm"
                  />
                  <span>{activeForwarder.name}</span>
                </span>
              ) : (
                <div ref={clientMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setClientMenuOpen((open) => !open)}
                    aria-haspopup="menu"
                    aria-expanded={clientMenuOpen}
                    aria-label="Menu de l'espace client"
                    className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--panel-top)] py-1 pl-1 pr-2.5 text-xs font-medium text-[var(--ink)] shadow-sm transition hover:border-[var(--accent)]"
                  >
                    <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--well)] text-[11px] font-semibold text-[var(--ink)]">
                      {activeCustomer?.avatarUrl ? (
                        <img
                          src={activeCustomer.avatarUrl}
                          alt={activeCustomer.name || activeCustomer.company || 'Profil client'}
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        <span>{clientInitials}</span>
                      )}
                      <span
                        aria-hidden="true"
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--panel-top)] ${
                          activeCustomer?.accessStatus === 'active'
                            ? 'bg-emerald-500'
                            : activeCustomer?.accessStatus === 'provisional'
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                      />
                    </span>
                    <span className="hidden max-w-[150px] truncate sm:inline">
                      {activeCustomer?.company || activeCustomer?.name || 'Client'}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-[var(--muted)] transition-transform ${
                        clientMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {clientMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-1.5 text-[var(--ink)] shadow-2xl"
                    >
                      <div className="border-b border-[var(--line)] px-3 py-2.5">
                        <p className="truncate text-xs font-semibold text-[var(--ink)]">
                          {activeCustomer?.name || activeCustomer?.company || 'Client'}
                        </p>
                        {activeCustomer?.company &&
                          activeCustomer?.name &&
                          activeCustomer.company !== activeCustomer.name && (
                            <p className="truncate text-[11px] text-[var(--ink-soft)]">
                              {activeCustomer.company}
                            </p>
                          )}
                        {activeCustomer?.email && (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                            {activeCustomer.email}
                          </p>
                        )}
                        <p
                          className={`mt-1 text-[10px] font-medium ${
                            activeCustomer?.accessStatus === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : activeCustomer?.accessStatus === 'provisional'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {activeCustomer?.accessStatus === 'active'
                            ? 'Compte permanent actif'
                            : activeCustomer?.accessStatus === 'provisional'
                              ? 'Accès provisoire'
                              : 'Accès expiré'}
                        </p>
                      </div>
                      <div className="py-1">
                        {activeCustomer?.accessStatus === 'active' ? (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('dashboard')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <LayoutGrid className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>Tableau de bord</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('mes_commandes')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <Package className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>Mes commandes</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('documents')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <Receipt className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>Mes factures</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('litiges')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <AlertTriangle className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>{appDict.disputesClaims}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('parametres')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <Settings className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>{appDict.accountSettings}</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('estimations')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <FileText className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>{appDict.estimates}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('commandes')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <Clock className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>{appDict.inProgress}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('mes_commandes')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <ShoppingBag className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>{appDict.myOrders}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigateToClientPortalTab('documents')}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--well)] hover:text-[var(--ink)]"
                            >
                              <Receipt className="h-3.5 w-3.5 text-[var(--muted)]" />
                              <span>{appDict.documentsInvoices}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="relative z-10 mx-auto max-w-[1560px] space-y-4 px-4 pt-5 sm:px-6 sm:pt-6">
          {/* Workspace toolbar: mode/account switcher + utility buttons */}
          <div className="relative z-20 flex flex-wrap items-center justify-between gap-3">
            {isInternal ? (
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Mode Vente ou Location"
                  className="obs-well inline-flex rounded-full p-1"
                >
                  {(['vente', 'location'] as const).map((m) => {
                    const active = mode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleModeChange(m)}
                        className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'obs-thumb text-[var(--ink)]'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {m === 'vente' ? appDict.modeSale : appDict.modeRental}
                      </button>
                    );
                  })}
                </div>
                {role === 'commercial' ? (
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <RichSelect
                      id="commercial-switch"
                      ariaLabel={appDict.accountCommercial}
                      triggerVariant="pill"
                      value={activeSalesName}
                      onChange={(nextName) => {
                        const prevActor = currentActorRef.current;
                        const nextActor = resolveActor(
                          'commercial',
                          activeSupplierId,
                          activeForwarderId,
                          nextName,
                          activeCustomer,
                        );
                        setActiveSalesName(nextName);
                        setSelectedIds(new Set());
                        void syncRoleWithServer(nextActor, prevActor);
                      }}
                      searchable
                      searchPlaceholder={appDict.searchCommercial}
                      className="w-[270px]"
                      menuClassName="w-[300px]"
                      options={SALES_REP_PROFILES.map((rep) => ({
                        value: rep.name,
                        label: rep.name,
                        sublabel: rep.email,
                        searchText: `${rep.name} ${rep.email} ${rep.roleLabel}`,
                        imageUrl: rep.avatarUrl,
                        fallbackSeed: rep.name,
                        fallbackInitials: rep.initials,
                      }))}
                    />
                    <label
                      htmlFor="commercial-switch"
                      className="font-medium text-[var(--ink-soft)] whitespace-nowrap shrink-0"
                    >
                      {appDict.accountCommercial}
                    </label>
                  </div>
                ) : (
                  <span className="hidden items-center gap-2 text-xs text-[var(--muted)] sm:inline-flex">
                    <AvatarThumb
                      src={currentActor.avatarUrl}
                      alt={currentActor.name}
                      fallbackSeed={currentActor.name}
                      fallbackInitials={currentActor.initials}
                      size="sm"
                    />
                    <span>
                      {currentActor.name} · {translateAppLabel(currentActor.roleLabel, appLang)}
                    </span>
                  </span>
                )}
              </div>
            ) : isSupplier ? (
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <label
                  htmlFor="supplier-switch"
                  className="font-medium text-[var(--ink-soft)] whitespace-nowrap shrink-0"
                >
                  {appDict.accountSupplier}
                </label>
                <RichSelect
                  id="supplier-switch"
                  ariaLabel="Compte fournisseur actif"
                  triggerVariant="pill"
                  value={activeSupplierId}
                  onChange={(nextId) => {
                    const nextActor = resolveActor(
                      'fournisseur',
                      nextId,
                      activeForwarderId,
                      activeSalesName,
                      activeCustomer,
                    );
                    const cached = externalOrdersCacheRef.current[`${nextActor.role}:${nextActor.id}`] ?? [];
                    externalOrdersRef.current = cached;
                    setExternalOrders(cached);
                    setActiveSupplierId(nextId);
                    setPage(1);
                    setDetailsState({open: false, isCreating: false, id: null});
                    setChatId(null);
                    setTrackingState({id: null, leg: 'receipt'});
                    setHistoryId(null);
                    setReturnId(null);
                    setPhotoPreview(null);
                    void syncRoleWithServer(nextActor);
                  }}
                  searchable
                  searchPlaceholder="Rechercher un fournisseur…"
                  className="w-[270px]"
                  menuClassName="w-[300px]"
                  options={SUPPLIERS.map((s) => ({
                    value: s.id,
                    label: `${s.name} (${s.city})`,
                    sublabel: `Contact : ${s.contactName}`,
                    searchText: `${s.name} ${s.contactName} ${s.city} ${s.email}`,
                    imageUrl: s.avatarUrl,
                    fallbackSeed: s.name,
                  }))}
                />
                <span className="text-[var(--muted)]">Contact : {activeSupplier.contactName}</span>
              </div>
            ) : isForwarder ? (
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <label
                  htmlFor="forwarder-switch"
                  className="font-medium text-[var(--ink-soft)] whitespace-nowrap shrink-0"
                >
                  Compte transitaire
                </label>
                <RichSelect
                  id="forwarder-switch"
                  ariaLabel="Compte transitaire actif"
                  triggerVariant="pill"
                  value={activeForwarderId}
                  onChange={(nextId) => {
                    const nextActor = resolveActor(
                      'transitaire',
                      activeSupplierId,
                      nextId,
                      activeSalesName,
                      activeCustomer,
                    );
                    const cached = externalOrdersCacheRef.current[`${nextActor.role}:${nextActor.id}`] ?? [];
                    externalOrdersRef.current = cached;
                    setExternalOrders(cached);
                    setActiveForwarderId(nextId);
                    setPage(1);
                    setDetailsState({open: false, isCreating: false, id: null});
                    setChatId(null);
                    setTrackingState({id: null, leg: 'receipt'});
                    setHistoryId(null);
                    setReturnId(null);
                    setPhotoPreview(null);
                    void syncRoleWithServer(nextActor);
                  }}
                  searchable
                  searchPlaceholder="Rechercher un transitaire…"
                  className="w-[270px]"
                  menuClassName="w-[300px]"
                  options={FORWARDERS.map((f) => ({
                    value: f.id,
                    label: `${f.name} (${f.city})`,
                    sublabel: `Contact : ${f.contactName}`,
                    searchText: `${f.name} ${f.contactName} ${f.city} ${f.specialties}`,
                    imageUrl: f.avatarUrl,
                    fallbackSeed: f.name,
                  }))}
                />
                <span className="text-[var(--muted)]">
                  {appDict.contact} : {activeForwarder.contactName}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <label
                  htmlFor="customer-switch"
                  className="font-medium text-[var(--ink-soft)] whitespace-nowrap shrink-0"
                >
                  {appDict.accountClient}
                </label>
                <RichSelect
                  id="customer-switch"
                  ariaLabel={appDict.accountClient}
                  triggerVariant="pill"
                  searchable
                  searchPlaceholder={appDict.searchClient}
                  value={activeCustomer?.id ?? ''}
                  onChange={(nextId) => setActiveCustomerId(nextId)}
                  className="w-[290px] sm:w-[320px]"
                  menuClassName="w-[340px]"
                  options={customers.map((c) => {
                    const primary = c.company || c.name;
                    const secondary = [
                      c.company ? c.name : '',
                      translateAppLabel(CUSTOMER_ACCESS_LABELS[c.accessStatus], appLang),
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return {
                      value: c.id,
                      label: primary,
                      sublabel: secondary,
                      searchText: `${c.company} ${c.name} ${c.email} ${CUSTOMER_ACCESS_LABELS[c.accessStatus]}`,
                      imageUrl: c.avatarUrl,
                      fallbackSeed: primary,
                    };
                  })}
                />
              </div>
            )}

            <div className="flex flex-wrap shrink-0 items-center gap-2">
              {canRoleSeeRentalEndAlert(role) && (
                <RentalEndAlertButton
                  estimations={estimations}
                  clockOffsetMs={0}
                  onClick={handleOpenRentalEndAlert}
                  onBoundaryTick={(tickMs) => setNowMs(tickMs)}
                />
              )}
              {canViewCustomers && (
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedCustomerId(null);
                    setFallbackCustomerState(null);
                    setCustomersOpen(true);
                  }}
                  className="obs-btn h-8 rounded-full px-3 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  <span>{appDict.customers}</span>
                  <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                    {customers.length}
                  </span>
                </button>
              )}
              {canViewAudit && (
                <button
                  type="button"
                  onClick={() => setAuditOpen(true)}
                  className="obs-btn h-8 rounded-full px-3 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <History className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  <span>{appDict.auditLog}</span>
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="obs-btn h-8 rounded-full px-3 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Settings className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  <span>{appDict.settings}</span>
                  {eligibleExpiredCount + eligibleBalanceReminderCount > 0 && (
                    <span className="font-mono text-[11px] font-medium text-amber-700 dark:text-[#f3ad66] tabular-nums">
                      {eligibleExpiredCount + eligibleBalanceReminderCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setHelpGuideOpen(true)}
                aria-label="Ouvrir le guide d’aide PixiaTech"
                title="Guide d’aide PixiaTech"
                className="obs-btn h-8 w-8 rounded-full shrink-0"
              >
                <HelpCircle className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label={`${appDict.notifications}${unreadNotificationCount > 0 ? ` (${unreadNotificationCount} ${appDict.unread})` : ''}`}
                className="obs-btn relative h-8 w-8 rounded-full shrink-0"
              >
                <Bell className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 font-mono text-[9.5px] font-semibold text-white dark:bg-[#84a9ff] dark:text-[#09090d]">
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </span>
                )}
              </button>
              <div
                role="group"
                aria-label="Apparence et texture de l’interface"
                className="obs-well inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                  aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                  title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                  aria-pressed={theme === 'dark'}
                  className="obs-thumb inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink)] transition-colors hover:opacity-90"
                >
                  {theme === 'dark' ? (
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                <div ref={surfaceMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setSurfaceMenuOpen((prev) => !prev)}
                    aria-label="Choisir le thème visuel"
                    title="Choisir le thème visuel"
                    aria-haspopup="menu"
                    aria-expanded={surfaceMenuOpen}
                    className={`inline-flex h-7 items-center gap-0.5 rounded-full px-1.5 transition-colors ${
                      surfaceMenuOpen || surfaceTheme === 'amber'
                        ? 'obs-thumb text-[var(--accent)]'
                        : surfaceTheme === 'grain'
                          ? 'obs-thumb text-[var(--ink)]'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {surfaceTheme === 'amber' ? (
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 rounded-full bg-[#f97316] ring-2 ring-[#f97316]/30"
                      />
                    ) : surfaceTheme === 'grain' ? (
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <circle cx="4" cy="4" r="1.1" />
                        <circle cx="8" cy="4" r="1.1" />
                        <circle cx="12" cy="4" r="1.1" />
                        <circle cx="4" cy="8" r="1.1" />
                        <circle cx="8" cy="8" r="1.1" />
                        <circle cx="12" cy="8" r="1.1" />
                        <circle cx="4" cy="12" r="1.1" />
                        <circle cx="8" cy="12" r="1.1" />
                        <circle cx="12" cy="12" r="1.1" />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        aria-hidden="true"
                      >
                        <rect x="3" y="3" width="10" height="10" rx="2.5" />
                      </svg>
                    )}
                    <ChevronDown
                      className={`h-3 w-3 opacity-70 transition-transform duration-150 ${
                        surfaceMenuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {surfaceMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Sélection du thème visuel"
                      className="obs-panel absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl p-1.5"
                    >
                      <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--faint)]">
                        Style de l’interface
                      </div>
                      {SURFACE_THEME_OPTIONS.map((opt) => {
                        const active = surfaceTheme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              setSurfaceTheme(opt.id);
                              if (opt.id === 'amber' && theme !== 'dark') {
                                setTheme('dark');
                              }
                              setSurfaceMenuOpen(false);
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                              active
                                ? 'bg-[var(--row-selected)] text-[var(--ink)] ring-1 ring-[var(--accent)]/40'
                                : 'text-[var(--ink-soft)] hover:bg-[var(--row-hover)] hover:text-[var(--ink)]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/15 shadow-inner"
                              style={{backgroundColor: opt.swatchBg}}
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{backgroundColor: opt.swatchAccent}}
                              />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-semibold text-[var(--ink)]">
                                {opt.label}
                              </span>
                              <span className="block truncate text-[10.5px] text-[var(--muted)]">
                                {opt.description}
                              </span>
                            </span>
                            {active && (
                              <Check
                                className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isClient ? (
            activeCustomer ? (
              <ClientPortalView
                customer={activeCustomer}
                estimations={scopedEstimations}
                notifications={notifications}
                onDeclarePaid={handleDeclarePayment}
                onConfirmReceipt={handleClientConfirmReceipt}
                onOrderUpdated={(updatedOrder) => {
                  replaceServerOrder(updatedOrder);
                  setExternalOrders((prev) =>
                    prev.map((e) => (e.id === updatedOrder.id ? updatedOrder : e)),
                  );
                }}
                onPrintEstimate={(est) => handleExportPdf(est)}
                onPrintInvoice={(est, inv) => handleExportPdf(est, inv)}
                onReorder={handleClientReorder}
                onOpenDispute={handleClientOpenDispute}
                onUpdateCustomer={handleUpdateCustomer}
                onRentalExtensionAction={handleRentalExtensionAction}
                onClientRefundAction={(estId, action, note) =>
                  handleRefundAction(estId, action, {note})
                }
                onNotifyToast={pushToast}
                requestedTab={clientPortalTabRequest}
                appLang={appLang}
              />
            ) : (
              <div className="obs-card rounded-[20px] p-12 text-center text-sm text-[var(--muted)]">
                Aucun compte client disponible.
              </div>
            )
          ) : (
          /* Main orders-table card with ambient glow & fractal grain */
          <section
            aria-labelledby="estimation-panel-title"
            aria-busy={isWaveBusy}
            className="obs-card rounded-[20px] p-4 sm:p-6"
          >
            {/* Clipped backdrop layer for glow and subtle grain texture */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[20px]"
            >
              <span className="obs-card__glow" />
              <span className="obs-card__grain" />
            </div>

            {/* Card header echoing Animorio's breadcrumb + title + sliding count + reload pill */}
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
              <div className="min-w-0">
                <p className="mb-1 flex items-center gap-1.5 text-[11px] tracking-[0.015em] text-[var(--muted)]">
                  <span>PixiaTech</span>
                  <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />
                  <span>
                    {isSupplier
                      ? translateRoleLabel('fournisseur', appLang)
                      : isForwarder
                        ? translateRoleLabel('transitaire', appLang)
                        : mode === 'vente'
                          ? appDict.modeSale
                          : appDict.modeRental}
                  </span>
                  {isSupplier && (
                    <>
                      <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />
                      <span className="truncate text-[var(--ink-soft)]">{activeSupplier.name}</span>
                    </>
                  )}
                  {isForwarder && (
                    <>
                      <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />
                      <span className="truncate text-[var(--ink-soft)]">{activeForwarder.name}</span>
                    </>
                  )}
                </p>
                <h1
                  id="estimation-panel-title"
                  ref={titleRef}
                  className="text-xl font-semibold tracking-[-0.015em] text-[var(--ink)] sm:text-[22px]"
                >
                  {translateTabLabel(currentTabDef.id, currentTabDef.label, appLang)}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-4 sm:gap-5">
                {/* Active tab total summary — two distinct glowing floating-badge cards (HT vs TTC) */}
                {!isExternal && (
                  <div
                    aria-label={
                      tabSummary.selectedCount > 0
                        ? 'Montant de la sélection par rapport au total global'
                        : 'Montant total de l’onglet actif'
                    }
                    className="flex flex-wrap items-stretch justify-end gap-3 pt-2"
                  >
                    {/* Card 1: Total HT (calm cool slate/champagne halo) */}
                    <div
                      className={`kpi-frame kpi-frame--ht ${
                        tabSummary.selectedCount > 0 ? 'kpi-frame--selected' : ''
                      }`}
                    >
                      <span className="kpi-frame__glow" aria-hidden="true" />
                      <span className="kpi-frame__badge">
                        {tabSummary.selectedCount > 0 ? appDict.selectionHT : appDict.totalHT}
                      </span>
                      <p className="font-mono text-[14.5px] font-semibold leading-tight tracking-tight text-[var(--ink-soft)] tabular-nums whitespace-nowrap">
                        {formatAppCurrency(
                          tabSummary.selectedCount > 0 ? tabSummary.selectedHT : tabSummary.totalHT,
                          appLang,
                        )}
                      </p>
                      <p className="mt-1 text-[10px] leading-none text-[var(--faint)] tabular-nums whitespace-nowrap">
                        {tabSummary.selectedCount > 0
                          ? `${appDict.onWord} ${formatAppCurrency(tabSummary.totalHT, appLang)}`
                          : appDict.exclTax}
                      </p>
                    </div>

                    {/* Card 2: Montant TTC (hero glowing rim card matching Image 1 mood) */}
                    <div
                      className={`kpi-frame kpi-frame--ttc ${
                        tabSummary.selectedCount > 0 ? 'kpi-frame--selected' : ''
                      }`}
                    >
                      <span className="kpi-frame__glow" aria-hidden="true" />
                      <span className="kpi-frame__badge">
                        {tabSummary.selectedCount > 0
                          ? `${appDict.selectionTTC} (${tabSummary.selectedCount})`
                          : appDict.amountTTC}
                      </span>
                      <div
                        className={`font-mono text-[16.5px] font-bold leading-tight tracking-tight whitespace-nowrap sm:text-[17.5px] ${
                          tabSummary.selectedCount > 0
                            ? 'text-emerald-700 dark:text-[#4fdc9f]'
                            : 'text-[var(--ink)]'
                        }`}
                      >
                        <RollingText
                          value={formatAppCurrency(
                            tabSummary.selectedCount > 0
                              ? tabSummary.selectedTTC
                              : tabSummary.totalTTC,
                            appLang,
                          )}
                          mode="auto"
                          triggerKey={`${waveConfig.key}-${tabSummary.selectedCount}-${(tabSummary.selectedCount > 0 ? tabSummary.selectedTTC : tabSummary.totalTTC).toFixed(2)}`}
                          duration={0.55}
                        />
                      </div>
                      <p className="mt-1 text-[10px] leading-none text-[var(--muted)] tabular-nums whitespace-nowrap">
                        {tabSummary.selectedCount > 0
                          ? `${appDict.onWord} ${formatAppCurrency(tabSummary.totalTTC, appLang)}`
                          : tabSummary.isNarrowed
                            ? `${appDict.filtered} ${formatAppCurrency(tabSummary.filteredTTC, appLang)}`
                            : tabSummary.excludedTestCount > 0
                              ? appDict.excludingTestOrders.replace('{n}', String(tabSummary.excludedTestCount))
                              : appDict.inclTax}
                      </p>
                    </div>
                  </div>
                )}

                {!isExternal && (
                  <span
                    aria-hidden="true"
                    className="hidden h-7 w-px bg-[var(--line)] sm:inline-block"
                  />
                )}

                {/* Animated sliding count + spring reload button */}
                <div className="flex items-center gap-3">
                  <p
                    aria-live="polite"
                    className="relative h-[19px] min-w-[132px] overflow-hidden text-right text-xs text-[var(--muted)]"
                  >
                    <span
                      ref={loadingCountRef}
                      className="absolute right-0 top-0 whitespace-nowrap leading-[19px]"
                    >
                      {appDict.loading}
                      <span className="inline-flex">
                        <i className="not-italic">.</i>
                        <i className="not-italic">.</i>
                        <i className="not-italic">.</i>
                      </span>
                    </span>
                    <span
                      ref={readyCountRef}
                      className="absolute right-0 top-0 whitespace-nowrap leading-[19px] text-[var(--ink)] opacity-0 tabular-nums"
                    >
                      {tabSummary.selectedCount > 0 ? (
                        <>
                          <span className="font-mono font-semibold text-emerald-700 dark:text-[#4fdc9f]">
                            {tabSummary.selectedCount}
                          </span>
                          <span className="mx-1 text-[var(--faint)]">/</span>
                          <span className="font-mono font-medium">
                            {tabSummary.isNarrowed
                              ? tabSummary.filteredCount
                              : tabSummary.totalCount}
                          </span>
                        </>
                      ) : (
                        <RollingText
                          value={String(
                            tabSummary.isNarrowed ? tabSummary.filteredCount : tabSummary.totalCount,
                          )}
                          mode="auto"
                          triggerKey={countRollKey}
                          duration={0.75}
                          className="font-mono font-medium"
                        />
                      )}
                      <span className="ml-1 text-[var(--muted)]">
                        {(tabSummary.isNarrowed
                          ? tabSummary.filteredCount
                          : tabSummary.totalCount) > 1
                          ? appDict.orderPlural
                          : appDict.orderSingular}
                      </span>
                    </span>
                  </p>

                  {isAdmin && currentTabDef.id === 'corbeille' && activeTabItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleEmptyTrash}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/18 dark:border-[#ff7a8a]/30 dark:bg-[#ff7a8a]/12 dark:text-[#ffb3bc] dark:hover:bg-[#ff7a8a]/20 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{appDict.emptyTrash}</span>
                    </button>
                  )}

                  <button
                    ref={reloadBtnRef}
                    type="button"
                    disabled={isWaveBusy || pagedItems.length === 0}
                    onClick={handleReloadClick}
                    aria-label={appDict.refresh}
                    className="obs-btn h-8 rounded-full px-3 text-xs font-medium disabled:cursor-default disabled:opacity-65 whitespace-nowrap shrink-0"
                  >
                    <RotateCw
                      ref={reloadIconRef}
                      className="h-3.5 w-3.5"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">{appDict.refresh}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Part G #1: Global admin red delay banner removed — alerts live inside the concerned actor's window. */}

            {/* Compact clickable status cards (counts only — never monetary amounts) */}
            {!isClient && (() => {
              const toggleCardFilter = (cardKey: string | null, targetTab?: StatusTabId) => {
                if (cardKey === null) {
                  let didSwitchTab = false;
                  if (targetTab && targetTab !== activeTab) {
                    const prevIdx = tabs.findIndex((t) => t.id === activeTab);
                    const nextIdx = tabs.findIndex((t) => t.id === targetTab);
                    setActiveTab(targetTab);
                    triggerSlide(getSlideDirection(prevIdx, nextIdx));
                    didSwitchTab = true;
                  }
                  setActiveStatusCard(null);
                  setReceiptSubFilter('all');
                  setShipmentSubFilter('all');
                  setSelectedIds(new Set());
                  setPage(1);
                  if (!didSwitchTab) triggerSlide(1);
                  return;
                }
                if (activeStatusCard === cardKey) {
                  setActiveStatusCard(null);
                  setPage(1);
                  triggerSlide(-1);
                  return;
                }
                let direction: 1 | -1 = 1;
                if (targetTab && targetTab !== activeTab) {
                  const prevIdx = tabs.findIndex((t) => t.id === activeTab);
                  const nextIdx = tabs.findIndex((t) => t.id === targetTab);
                  direction = getSlideDirection(prevIdx, nextIdx);
                  setActiveTab(targetTab);
                }
                setReceiptSubFilter('all');
                setShipmentSubFilter('all');
                setActiveStatusCard(cardKey);
                setSelectedIds(new Set());
                setPage(1);
                triggerSlide(direction);
              };

              if (isSupplier) {
                const supCounts =
                  serverOrderCounts?.role === 'fournisseur'
                    ? serverOrderCounts
                    : {
                        a_preparer: tabCounts.a_preparer ?? 0,
                        prete: tabCounts.prete ?? 0,
                        archive: tabCounts.archive ?? 0,
                      };
                const cards: Array<{key: string; label: string; count: number; tab: StatusTabId}> = [
                  {key: 'sup:a_preparer', label: 'À préparer', count: supCounts.a_preparer, tab: 'a_preparer'},
                  {key: 'sup:prete', label: 'Prêtes', count: supCounts.prete, tab: 'prete'},
                  {key: 'sup:archive', label: 'Archivées', count: supCounts.archive, tab: 'archive'},
                ];
                return (
                  <div className="mb-3 grid grid-cols-3 gap-2">
                    {cards.map((card) => {
                      const active = currentTabDef.id === card.tab && !activeStatusCard;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          onClick={() => handleTabChange(card.tab)}
                          className={`group flex items-baseline justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent)]/55 bg-[var(--accent)]/[0.08] text-[var(--ink)]'
                              : 'border-[var(--line)] bg-slate-900/[0.015] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] dark:bg-white/[0.02]'
                          }`}
                        >
                          <span className="truncate text-[11.5px] font-medium">{card.label}</span>
                          <span className="font-mono text-base font-semibold text-[var(--ink)] tabular-nums">
                            {card.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              }

              if (isForwarder) {
                const fwdCounts =
                  serverOrderCounts?.role === 'transitaire'
                    ? serverOrderCounts
                    : {
                        a_recuperer: tabCounts.a_recuperer ?? 0,
                        en_cours: tabCounts.en_cours ?? 0,
                        livre_entrepot: tabCounts.livre_entrepot ?? 0,
                        archive: tabCounts.archive ?? 0,
                      };
                const cards: Array<{key: string; label: string; count: number; tab: StatusTabId}> = [
                  {key: 'fwd:a_recuperer', label: 'À récupérer', count: fwdCounts.a_recuperer, tab: 'a_recuperer'},
                  {key: 'fwd:en_cours', label: 'En cours', count: fwdCounts.en_cours, tab: 'en_cours'},
                  {key: 'fwd:livre_entrepot', label: 'Livré à l’entrepôt', count: fwdCounts.livre_entrepot, tab: 'livre_entrepot'},
                  {key: 'fwd:archive', label: 'Archivées', count: fwdCounts.archive, tab: 'archive'},
                ];
                return (
                  <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {cards.map((card) => {
                      const active = currentTabDef.id === card.tab && !activeStatusCard;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          onClick={() => handleTabChange(card.tab)}
                          className={`group flex items-baseline justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent)]/55 bg-[var(--accent)]/[0.08] text-[var(--ink)]'
                              : 'border-[var(--line)] bg-slate-900/[0.015] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] dark:bg-white/[0.02]'
                          }`}
                        >
                          <span className="truncate text-[11.5px] font-medium">{card.label}</span>
                          <span className="font-mono text-base font-semibold text-[var(--ink)] tabular-nums">
                            {card.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              }

              // Admin, Commercial & Entrepôt summary cards (counts only — zero monetary amounts)
              // Compute exact 1:1 tab-scoped counts directly from scopedEstimations so badge count === filtered row count
              let enAttenteNonTraitees = 0;
              let enAttenteExpirees = 0;
              let enAttenteValidationAdmin = 0;
              let supAPreparer = 0;
              let supPretes = 0;
              let fwdARecuperer = 0;
              let fwdEnCours = 0;
              let entEnAttente = 0;
              let entRecues = 0;
              let entSoldeAEncaisser = 0;

              for (const est of scopedEstimations) {
                if (isTestRental(est)) continue;
                const pay = computePaymentSummary(est);
                const isExpiredQuote =
                  (est.status === 'en_attente' &&
                    Boolean(est.expiresAt) &&
                    Date.parse(est.expiresAt!) < nowMs) ||
                  (est.returnReason || '').toLowerCase().includes('expir');
                if (est.status === 'en_attente') {
                  if (isExpiredQuote) enAttenteExpirees += 1;
                  else enAttenteNonTraitees += 1;
                }
                if (est.status === 'en_attente_validation_admin') enAttenteValidationAdmin += 1;
                if (est.status === 'fournisseur' && !est.pickedUpAt && est.supplierId) {
                  if (est.supplierReadyAt) supPretes += 1;
                  else supAPreparer += 1;
                }
                const readyForFwd =
                  (est.status === 'fournisseur' &&
                    !est.pickedUpAt &&
                    Boolean(est.forwarderId) &&
                    (Boolean(est.supplierReadyAt) || !est.supplierId)) ||
                  (est.status === 'fournisseur' && Boolean(est.supplierReadyAt) && !est.pickedUpAt);
                if (readyForFwd) fwdARecuperer += 1;
                else if (est.status === 'en_livraison') fwdEnCours += 1;
                if (
                  est.status === 'livre' ||
                  est.status === 'reception_confirmee' ||
                  est.status === 'livraison_client'
                ) {
                  if (est.status === 'livre') entEnAttente += 1;
                  else entRecues += 1;
                  if (est.mode === 'vente' && pay.totalTTC > 0 && pay.remainingTTC > 0.01) {
                    entSoldeAEncaisser += 1;
                  }
                }
              }

              let tabPayees = 0;
              let tabAPayer = 0;
              for (const est of activeTabItems) {
                if (isTestRental(est)) continue;
                const pay = computePaymentSummary(est);
                if (pay.isFullyPaid || pay.derivedStatus === 'paye') {
                  tabPayees += 1;
                } else if (pay.totalTTC > 0 && pay.remainingTTC > 0.01) {
                  tabAPayer += 1;
                }
              }

              const ic = {
                en_attente: tabCounts.en_attente ?? 0,
                traite: tabCounts.traite ?? 0,
                fournisseur: tabCounts.fournisseur ?? 0,
                transitaire: tabCounts.transitaire ?? 0,
                entrepot: tabCounts.entrepot ?? 0,
                archive: tabCounts.archive ?? 0,
              };

              const stepCards: Array<{id: StatusTabId; label: string; count: number}> =
                mode === 'vente'
                  ? [
                      {id: 'en_attente', label: 'En attente', count: ic.en_attente},
                      {id: 'traite', label: 'Traitées', count: ic.traite},
                      {id: 'fournisseur', label: 'Chez le fournisseur', count: ic.fournisseur},
                      {id: 'transitaire', label: 'Chez le transitaire', count: ic.transitaire},
                      {id: 'entrepot', label: 'À l’entrepôt', count: ic.entrepot},
                      {id: 'archive', label: 'Archivées', count: ic.archive},
                    ]
                  : [
                      {id: 'en_attente', label: 'En attente', count: ic.en_attente},
                      {id: 'traite', label: 'Traitées', count: ic.traite},
                      {id: 'archive', label: 'Archivées', count: ic.archive},
                    ];

              const detailCards: Array<{
                key: string;
                label: string;
                count: number;
                targetTab?: StatusTabId;
                filterKey?: string | null;
                title?: string;
                tone?: 'warn' | 'danger';
              }> = [];

              if (currentTabDef.id === 'en_attente') {
                detailCards.push(
                  {key: 'en_attente_non_traitees', label: 'Non traitées', count: enAttenteNonTraitees, targetTab: 'en_attente', filterKey: 'en_attente_non_traitees', title: 'Estimations en attente encore valides'},
                  {key: 'en_attente_expirees', label: 'Expirées', count: enAttenteExpirees, targetTab: 'en_attente', filterKey: 'en_attente_expirees', tone: 'warn', title: 'Estimations dont la date de validité est dépassée'},
                  {key: 'validation_admin', label: 'Validation admin', count: enAttenteValidationAdmin, targetTab: 'en_attente', filterKey: 'validation_admin', tone: 'danger', title: 'Dossiers bloqués en attente de validation administrateur'},
                  {key: 'tab_payees', label: 'Payées intégralement', count: tabPayees, filterKey: 'tab_payees', title: 'Dossiers entièrement réglés dans cet onglet'},
                  {key: 'tab_a_payer', label: 'Reste à payer', count: tabAPayer, filterKey: 'tab_a_payer', tone: 'warn', title: 'Dossiers avec un solde restant dû dans cet onglet'},
                );
              } else if (currentTabDef.id === 'fournisseur') {
                // Exact 3-state mirror of the Supplier portal: À préparer, Prêtes, Archivées
                detailCards.push(
                  {key: 'fournisseur_a_preparer', label: 'À préparer', count: supAPreparer, targetTab: 'fournisseur', filterKey: 'fournisseur_a_preparer', title: 'Commandes chez le fournisseur pas encore marquées prêtes'},
                  {key: 'fournisseur_pretes', label: 'Prêtes', count: supPretes, targetTab: 'fournisseur', filterKey: 'fournisseur_pretes', title: 'Commandes prêtes à être récupérées par le transitaire'},
                  {key: 'fournisseur_archive', label: 'Archivées', count: ic.archive, targetTab: 'archive', filterKey: null, title: 'Ouvrir l’onglet Archivé'},
                );
              } else if (currentTabDef.id === 'transitaire') {
                // Exact mirror of the Forwarder workflow: À préparer, À récupérer, En cours, Livré à l’entrepôt, Archivées
                detailCards.push(
                  {key: 'fwd_a_preparer', label: 'À préparer', count: supAPreparer, targetTab: 'fournisseur', filterKey: 'fournisseur_a_preparer', title: 'Commandes encore en préparation chez le fournisseur'},
                  {key: 'transitaire_a_recuperer', label: 'À récupérer', count: fwdARecuperer, targetTab: 'transitaire', filterKey: 'transitaire_a_recuperer', title: 'Commandes prêtes à enlever chez le fournisseur'},
                  {key: 'transitaire_en_transit', label: 'En cours', count: fwdEnCours, targetTab: 'transitaire', filterKey: 'transitaire_en_transit', title: 'Commandes en cours d’acheminement'},
                  {key: 'fwd_livre_entrepot', label: 'Livré à l’entrepôt', count: entEnAttente, targetTab: 'entrepot', filterKey: 'entrepot_en_attente', title: 'Commandes déposées à l’entrepôt en attente de confirmation'},
                  {key: 'fwd_archive', label: 'Archivées', count: ic.archive, targetTab: 'archive', filterKey: null, title: 'Ouvrir l’onglet Archivé'},
                );
              } else if (currentTabDef.id === 'entrepot') {
                detailCards.push(
                  {key: 'entrepot_en_attente', label: 'En attente de réception', count: entEnAttente, targetTab: 'entrepot', filterKey: 'entrepot_en_attente', title: 'Commandes livrées à confirmer en réception'},
                  {key: 'entrepot_recues', label: 'Reçues', count: entRecues, targetTab: 'entrepot', filterKey: 'entrepot_recues', title: 'Commandes réceptionnées à l’entrepôt'},
                  {key: 'entrepot_solde_a_encaisser', label: 'Solde à encaisser', count: entSoldeAEncaisser, targetTab: 'entrepot', filterKey: 'entrepot_solde_a_encaisser', tone: 'warn', title: 'Commandes à l’entrepôt avec un reste à payer'},
                  {key: 'entrepot_archive', label: 'Archivées', count: ic.archive, targetTab: 'archive', filterKey: null, title: 'Ouvrir l’onglet Archivé'},
                );
              } else {
                detailCards.push(
                  {key: 'tab_payees', label: 'Payées intégralement', count: tabPayees, filterKey: 'tab_payees', title: 'Dossiers entièrement réglés dans cet onglet'},
                  {key: 'tab_a_payer', label: 'Reste à payer', count: tabAPayer, filterKey: 'tab_a_payer', tone: 'warn', title: 'Dossiers avec un solde restant dû dans cet onglet'},
                );
              }

              const getStatusAccent = (
                tabId: StatusTabId,
              ):
                | 'orange'
                | 'blue'
                | 'pink'
                | 'green'
                | 'yellow'
                | 'cyan'
                | 'purple'
                | 'red'
                | 'neutral' => {
                switch (tabId) {
                  case 'en_attente':
                  case 'a_preparer':
                    return 'orange';
                  case 'traite':
                  case 'en_cours':
                    return 'blue';
                  case 'retourne':
                    return 'pink';
                  case 'fournisseur':
                  case 'prete':
                    return 'green';
                  case 'transitaire':
                  case 'a_recuperer':
                    return 'yellow';
                  case 'entrepot':
                  case 'livre_entrepot':
                    return 'cyan';
                  case 'loue':
                    return 'purple';
                  case 'corbeille':
                    return 'red';
                  default:
                    return 'neutral';
                }
              };

              const activeDetailCard = activeStatusCard
                ? detailCards.find((c) => c.key === activeStatusCard || c.filterKey === activeStatusCard) ?? null
                : null;
              const currentTabAccent = getStatusAccent(currentTabDef.id);

              return (
                <div className="mb-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.015] dark:bg-white/[0.018]">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <button
                      type="button"
                      aria-expanded={statusSummaryOpen}
                      aria-controls="status-summary-accordion-panel"
                      onClick={() => setStatusSummaryOpen((prev) => !prev)}
                      className="group flex min-w-0 flex-1 items-center gap-2 text-left text-[11.5px] font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-900/[0.05] text-[var(--muted)] transition-colors group-hover:text-[var(--ink)] dark:bg-white/[0.06]">
                        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="font-semibold text-[var(--ink)]">
                        {appDict.overview}
                      </span>
                      {!statusSummaryOpen && (
                        <span className="hidden items-center gap-1.5 text-[11px] text-[var(--muted)] sm:inline-flex">
                          {detailCards.slice(0, 4).map((dc) => (
                            <span key={dc.key} className="inline-flex items-center gap-1.5">
                              <span aria-hidden="true" className="text-[var(--faint)]">·</span>
                              <span
                                className={`tabular-nums ${
                                  dc.tone === 'danger' && dc.count > 0
                                    ? 'font-medium text-rose-700 dark:text-[#ff9aa6]'
                                    : dc.tone === 'warn' && dc.count > 0
                                      ? 'text-amber-700 dark:text-[#f3ad66]'
                                      : ''
                                }`}
                              >
                                {dc.count} {translateAppLabel(dc.label, appLang).toLowerCase()}
                              </span>
                            </span>
                          ))}
                        </span>
                      )}
                      {activeDetailCard && (
                        <span
                          data-tab-accent={currentTabAccent}
                          className="status-active-badge inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold"
                        >
                          {appDict.filterLabel} : {translateAppLabel(activeDetailCard.label, appLang)} ({activeDetailCard.count})
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      {activeStatusCard && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveStatusCard(null);
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          <span>{appDict.clearFilter}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        aria-expanded={statusSummaryOpen}
                        aria-controls="status-summary-accordion-panel"
                        onClick={() => setStatusSummaryOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                      >
                        <span>{statusSummaryOpen ? appDict.hide : appDict.show}</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform duration-200 ${
                            statusSummaryOpen ? 'rotate-180 text-[var(--ink)]' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>

                  <div
                    id="status-summary-accordion-panel"
                    className="est-acc"
                    data-open={statusSummaryOpen ? 'true' : 'false'}
                    aria-hidden={!statusSummaryOpen}
                  >
                    <div className="est-acc__inner">
                      <div className="space-y-2.5 border-t border-[var(--line)] px-3 py-2.5">
                        <div className={`grid gap-2 ${mode === 'vente' ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-3'}`}>
                          {stepCards.map((card) => {
                            const active = currentTabDef.id === card.id && !activeStatusCard;
                            const cardAccent = getStatusAccent(card.id);
                            return (
                              <button
                                key={card.id}
                                type="button"
                                data-tab-accent={cardAccent}
                                data-active={active ? 'true' : 'false'}
                                tabIndex={statusSummaryOpen ? 0 : -1}
                                onClick={() => handleTabChange(card.id)}
                                className="status-step-card flex items-baseline justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors"
                              >
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span
                                    aria-hidden="true"
                                    className="status-step-card__dot h-1.5 w-1.5 shrink-0 rounded-full"
                                  />
                                  <span className="truncate text-[11px] font-medium">
                                    {translateAppLabel(card.label, appLang)}
                                  </span>
                                </span>
                                <span className="status-step-card__count font-mono text-sm font-semibold tabular-nums">
                                  {card.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {mode === 'vente' && currentTabDef.id === 'en_attente' ? (
                          (() => {
                            const paymentCounts: Record<PaymentGroupStatus, number> = {
                              a_envoyer: 0,
                              lien_envoye: 0,
                              paiement_declare: 0,
                              acompte_encaisse: 0,
                              paye_totalite: 0,
                            };
                            const dossierCounts: Record<DossierGroupStatus, number> = {
                              devis_expire: 0,
                              validation_admin_requise: 0,
                              transfert_demande: 0,
                              annule_client: 0,
                            };
                            for (const est of activeTabItems) {
                              const pay = computePaymentSummary(est);
                              const pStatus = derivePaymentGroupStatus(est, pay).status;
                              paymentCounts[pStatus] += 1;
                              for (const dStatus of deriveDossierGroupStatuses(est, nowMs, pay)) {
                                dossierCounts[dStatus] += 1;
                              }
                            }
                            return (
                              <ExtendableStatusBar
                                tabIndex={statusSummaryOpen ? 0 : -1}
                                paymentCounts={paymentCounts}
                                dossierCounts={dossierCounts}
                                activePaymentFilter={pendingPaymentFilter}
                                activeDossierFilter={pendingDossierFilter}
                                onTogglePaymentFilter={(status) => {
                                  setPendingPaymentFilter((prev) => (prev === status ? null : status));
                                  setPage(1);
                                }}
                                onToggleDossierFilter={(status) => {
                                  setPendingDossierFilter((prev) => (prev === status ? null : status));
                                  setPage(1);
                                }}
                                onClearAll={() => {
                                  setPendingPaymentFilter(null);
                                  setPendingDossierFilter(null);
                                  setActiveStatusCard(null);
                                  setPage(1);
                                }}
                              />
                            );
                          })()
                        ) : currentTabDef.id === 'entrepot' ? (
                          (() => {
                            const balanceCounts: Record<BalanceGroupStatus, number> = {
                              a_envoyer: 0,
                              lien_envoye: 0,
                              paiement_declare: 0,
                              paye_totalite: 0,
                            };
                            const deliveryCounts: Record<WarehouseDeliveryGroupStatus, number> = {
                              a_preparer: 0,
                              prete: 0,
                              livree: 0,
                            };
                            for (const est of activeTabItems) {
                              const pay = computePaymentSummary(est);
                              balanceCounts[deriveBalanceGroupStatus(est, pay)] += 1;
                              deliveryCounts[deriveWarehouseDeliveryGroupStatus(est)] += 1;
                            }
                            return (
                              <WarehouseExtendableBar
                                tabIndex={statusSummaryOpen ? 0 : -1}
                                balanceCounts={balanceCounts}
                                deliveryCounts={deliveryCounts}
                                activeBalanceFilter={warehouseBalanceFilter}
                                activeDeliveryFilter={warehouseDeliveryFilter}
                                onToggleBalanceFilter={(status) => {
                                  setWarehouseBalanceFilter((prev) =>
                                    prev === status ? null : status,
                                  );
                                  setPage(1);
                                }}
                                onToggleDeliveryFilter={(status) => {
                                  setWarehouseDeliveryFilter((prev) =>
                                    prev === status ? null : status,
                                  );
                                  setPage(1);
                                }}
                                onClearAll={() => {
                                  setWarehouseBalanceFilter(null);
                                  setWarehouseDeliveryFilter(null);
                                  setActiveStatusCard(null);
                                  setPage(1);
                                }}
                              />
                            );
                          })()
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {detailCards.map((card) => {
                              const active = Boolean(
                                activeStatusCard &&
                                  (activeStatusCard === card.key ||
                                    activeStatusCard === card.filterKey),
                              );
                              const pillAccent = card.targetTab
                                ? getStatusAccent(card.targetTab)
                                : card.key === 'tab_payees'
                                  ? 'green'
                                  : currentTabAccent;
                              const isSpecialTone =
                                (card.tone === 'danger' || card.tone === 'warn') && card.count > 0;
                              const toneClasses =
                                card.tone === 'danger' && card.count > 0
                                  ? active
                                    ? 'border-rose-500/60 bg-rose-500/[0.14] text-rose-800 dark:text-[#ffb3bc]'
                                    : 'border-rose-500/25 bg-rose-500/[0.05] text-rose-700 hover:border-rose-500/45 dark:text-[#ff9aa6]'
                                  : card.tone === 'warn' && card.count > 0
                                    ? active
                                      ? 'border-amber-500/60 bg-amber-500/[0.14] text-amber-900 dark:text-[#f7c894]'
                                      : 'border-amber-500/25 bg-amber-500/[0.05] text-amber-800 hover:border-amber-500/45 dark:text-[#f3ad66]'
                                    : 'status-detail-pill';
                              return (
                                <button
                                  key={card.key}
                                  type="button"
                                  data-tab-accent={isSpecialTone ? undefined : pillAccent}
                                  data-active={active ? 'true' : 'false'}
                                  tabIndex={statusSummaryOpen ? 0 : -1}
                                  title={card.title}
                                  onClick={() =>
                                    toggleCardFilter(
                                      card.filterKey === undefined ? card.key : card.filterKey,
                                      card.targetTab,
                                    )
                                  }
                                  className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${toneClasses}`}
                                >
                                  <span>{card.label}</span>
                                  <span className="font-mono text-[11.5px] font-semibold tabular-nums">
                                    {card.count}
                                  </span>
                                </button>
                              );
                            })}
                            {activeStatusCard && (
                              <button
                                type="button"
                                tabIndex={statusSummaryOpen ? 0 : -1}
                                onClick={() => {
                                  setActiveStatusCard(null);
                                  setPage(1);
                                }}
                                className="ml-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)] underline-offset-2 hover:text-[var(--ink)] hover:underline"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                                Effacer le filtre
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Attached v.2 folder tab bar with status icons, semantic colors & downward light spill */}
            <ScheduleTabsBar
              bleed
              tabs={tabs.map((tab) => {
                const iconClass = 'h-3.5 w-3.5';
                let icon = <Clock className={iconClass} strokeWidth={1.9} />;
                let accent:
                  | 'orange'
                  | 'blue'
                  | 'pink'
                  | 'green'
                  | 'yellow'
                  | 'cyan'
                  | 'purple'
                  | 'red'
                  | 'neutral' = 'neutral';
                switch (tab.id) {
                  case 'en_attente':
                    icon = <Clock className={iconClass} strokeWidth={1.9} />;
                    accent = 'orange';
                    break;
                  case 'traite':
                    icon = <CheckCircle2 className={iconClass} strokeWidth={1.9} />;
                    accent = 'blue';
                    break;
                  case 'retourne':
                    icon = <RotateCcw className={iconClass} strokeWidth={1.9} />;
                    accent = 'pink';
                    break;
                  case 'fournisseur':
                    icon = <Factory className={iconClass} strokeWidth={1.9} />;
                    accent = 'green';
                    break;
                  case 'transitaire':
                    icon = <Truck className={iconClass} strokeWidth={1.9} />;
                    accent = 'yellow';
                    break;
                  case 'entrepot':
                  case 'livre_entrepot':
                    icon = <Warehouse className={iconClass} strokeWidth={1.9} />;
                    accent = 'cyan';
                    break;
                  case 'loue':
                    icon = <CalendarClock className={iconClass} strokeWidth={1.9} />;
                    accent = 'purple';
                    break;
                  case 'a_preparer':
                    icon = <PackageOpen className={iconClass} strokeWidth={1.9} />;
                    accent = 'orange';
                    break;
                  case 'prete':
                    icon = <PackageCheck className={iconClass} strokeWidth={1.9} />;
                    accent = 'green';
                    break;
                  case 'a_recuperer':
                    icon = <PackageSearch className={iconClass} strokeWidth={1.9} />;
                    accent = 'yellow';
                    break;
                  case 'en_cours':
                    icon = <Truck className={iconClass} strokeWidth={1.9} />;
                    accent = 'blue';
                    break;
                  case 'archive':
                    icon = <Archive className={iconClass} strokeWidth={1.9} />;
                    accent = 'neutral';
                    break;
                  case 'corbeille':
                    icon = <Trash2 className={iconClass} strokeWidth={1.9} />;
                    accent = 'red';
                    break;
                }
                return {
                  id: tab.id,
                  label: translateTabLabel(tab.id, tab.label, appLang),
                  count: tabCounts[tab.id] ?? 0,
                  icon,
                  accent,
                  dividerBefore: tab.id === 'archive',
                };
              })}
              activeId={currentTabDef.id}
              pulsedTabId={pulsedTabId}
              ariaLabel="Statuts des estimations"
              rightSlot={
                isAdmin || role === 'commercial' ? (
                  <div
                    className="flex items-center gap-1.5"
                    data-tab-accent={(() => {
                      switch (currentTabDef.id) {
                        case 'en_attente':
                        case 'a_preparer':
                          return 'orange';
                        case 'traite':
                        case 'en_cours':
                          return 'blue';
                        case 'retourne':
                          return 'pink';
                        case 'fournisseur':
                        case 'prete':
                          return 'green';
                        case 'transitaire':
                        case 'a_recuperer':
                          return 'yellow';
                        case 'entrepot':
                        case 'livre_entrepot':
                          return 'cyan';
                        case 'loue':
                          return 'purple';
                        case 'corbeille':
                          return 'red';
                        default:
                          return 'neutral';
                      }
                    })()}
                  >
                    <button
                      type="button"
                      disabled={undoStack.length === 0 && singleSelectedRevertible === null}
                      onClick={handleUndoLastAction}
                      title={
                        undoStack[0]
                          ? `Annuler : ${undoStack[0].number} (${undoStack[0].actionLabel})`
                          : singleSelectedRevertible
                            ? `Revenir à l’étape précédente : ${singleSelectedRevertible.orderNumber || singleSelectedRevertible.number}`
                            : 'Aucune action récente à annuler'
                      }
                      aria-label="Annuler la dernière action"
                      className="cst-v2-undo-btn"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={redoStack.length === 0}
                      onClick={handleRedoLastAction}
                      title={
                        redoStack[0]
                          ? `Rétablir : ${redoStack[0].number} (${redoStack[0].actionLabel})`
                          : 'Aucune action à rétablir'
                      }
                      aria-label="Rétablir l’action annulée"
                      className="cst-v2-undo-btn"
                    >
                      <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : undefined
              }
              onSelect={(tabId, direction) => handleTabChange(tabId, direction)}
            />

            {/* Seamless lower panel matching the active v.2 folder tab fill with adaptive ambient halo */}
            <div
              data-tab-accent={(() => {
                switch (currentTabDef.id) {
                  case 'en_attente':
                  case 'a_preparer':
                    return 'orange';
                  case 'traite':
                  case 'en_cours':
                    return 'blue';
                  case 'retourne':
                    return 'pink';
                  case 'fournisseur':
                  case 'prete':
                    return 'green';
                  case 'transitaire':
                  case 'a_recuperer':
                    return 'yellow';
                  case 'entrepot':
                  case 'livre_entrepot':
                    return 'cyan';
                  case 'loue':
                    return 'purple';
                  case 'corbeille':
                    return 'red';
                  default:
                    return 'neutral';
                }
              })()}
              className="cst-v2-surface -mx-4 -mb-4 rounded-b-[20px] px-4 pb-4 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6"
            >
            {/* Search bar, delivery sub-filters & Filters button */}
            <div className="space-y-2.5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-[260px] flex-1 items-center gap-2">
                  <div className="relative max-w-md flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--faint)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setPage(1);
                      }}
                      placeholder={isExternal ? partnerDict.searchPlaceholder : appDict.searchPlaceholder}
                      aria-label={isExternal ? partnerDict.searchPlaceholder : appDict.searchAria}
                      className="obs-input h-9 w-full rounded-full pl-9 pr-8 text-xs"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setPage(1);
                        }}
                        aria-label={appDict.clearSearch}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen((prev) => !prev)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      filtersOpen || activeFilterCount > 0
                        ? 'bg-blue-600/12 text-blue-800 ring-1 ring-blue-600/30 dark:bg-[#84a9ff]/15 dark:text-[#adc5ff] dark:ring-[#84a9ff]/35'
                        : 'obs-btn'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{appDict.filters}</span>
                    {activeFilterCount > 0 && (
                      <span className="font-mono text-[11px] tabular-nums">
                        ({activeFilterCount})
                      </span>
                    )}
                  </button>

                  {!isExternal &&
                    mode === 'location' &&
                    currentTabDef.id === 'loue' &&
                    rentalEndFilterActive && (
                      <span
                        role="status"
                        aria-live="polite"
                        className={`inline-flex h-9 items-center gap-2 rounded-full px-3 text-xs font-medium whitespace-nowrap shrink-0 ring-1 ring-inset ${
                          rentalAlertSummary.overdueCount > 0
                            ? 'bg-red-600/10 text-red-700 ring-red-600/30 dark:bg-red-500/15 dark:text-[#fca5a5] dark:ring-red-400/35'
                            : 'bg-orange-500/10 text-orange-800 ring-orange-500/30 dark:bg-orange-500/15 dark:text-[#fdba74] dark:ring-orange-400/35'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full ${
                            rentalAlertSummary.overdueCount > 0
                              ? 'bg-red-600 dark:bg-red-400'
                              : 'bg-orange-500 dark:bg-orange-400'
                          }`}
                        />
                        <span>
                          {rentalAlertSummary.todayAndOverdueItems.length > 0
                            ? `Fin de location (aujourd’hui & retards : ${rentalAlertSummary.todayAndOverdueItems.length})`
                            : `Fin de location (à prévoir demain : ${rentalAlertSummary.tomorrowCount})`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRentalEndFilterActive(false);
                            setPage(1);
                          }}
                          aria-label="Retirer le filtre Fin de location"
                          title="Retirer le filtre Fin de location"
                          className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full transition-colors hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    )}
                </div>

                {/* Sub-filters for Entrepôt (réception & contrôle) */}
                {!isExternal && currentTabDef.id === 'entrepot' && (
                  <div
                    role="group"
                    aria-label="Filtrer par étape de réception"
                    className="obs-well no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1"
                  >
                    {(
                      [
                        {id: 'all', label: appDict.all},
                        {id: 'livre', label: appDict.received},
                        {id: 'reception_confirmee', label: appDict.checked},
                      ] as const
                    ).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          setReceiptSubFilter(sub.id);
                          setPage(1);
                          triggerWave(0.24, false);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          receiptSubFilter === sub.id
                            ? 'obs-thumb text-[var(--ink)]'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Sub-filters for Livraison client */}
                {!isExternal && currentTabDef.id === 'livraison_client' && (
                  <div
                    role="group"
                    aria-label="Filtrer par étape de livraison client"
                    className="obs-well no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1"
                  >
                    {(
                      [
                        'all',
                        'a_preparer',
                        'en_preparation',
                        'prete',
                        'expediee',
                        'en_livraison',
                        'livree',
                      ] as const
                    ).map((subId) => (
                      <button
                        key={subId}
                        type="button"
                        onClick={() => {
                          setShipmentSubFilter(subId);
                          setPage(1);
                          triggerWave(0.24, false);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          shipmentSubFilter === subId
                            ? 'obs-thumb text-[var(--ink)]'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {subId === 'all' ? appDict.all : translateAppLabel(SHIPMENT_STATUS_LABELS[subId], appLang)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {filtersOpen && (
                <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-3.5 text-xs dark:bg-white/[0.025]">
                  <div className="min-w-[155px]">
                    <label className="mb-1 block font-medium text-[var(--muted)]">
                      {appLang === 'zh' ? '来源渠道' : appLang === 'en' ? 'Origin channel' : 'Canal d’origine'}
                    </label>
                    <select
                      value={filters.channel}
                      onChange={(e) => {
                        setFilters((f) => ({
                          ...f,
                          channel: e.target.value as OriginChannel | 'all',
                        }));
                        setPage(1);
                      }}
                      className="obs-input h-8 w-full rounded-lg px-2 text-xs"
                    >
                      <option value="all">{appLang === 'zh' ? '全部渠道' : appLang === 'en' ? 'All channels' : 'Tous les canaux'}</option>
                      <option value="configurateur">{appLang === 'zh' ? '引导式配置器' : appLang === 'en' ? 'Guided configurator' : 'Configurateur guidé'}</option>
                      <option value="boutique">{appLang === 'zh' ? '在线商城' : appLang === 'en' ? 'Online store' : 'Boutique en ligne'}</option>
                      <option value="manuel">{translateAppLabel('Manuel', appLang)}</option>
                      <option value="robot">{translateAppLabel('Robot', appLang)}</option>
                    </select>
                  </div>

                  {!isExternal && (
                    <div className="min-w-[165px]">
                      <label className="mb-1 block font-medium text-[var(--muted)]">
                        {appDict.paymentGroup}
                      </label>
                      <select
                        value={filters.paymentStatus}
                        onChange={(e) => {
                          setFilters((f) => ({
                            ...f,
                            paymentStatus: e.target.value as PaymentStatus | 'all',
                          }));
                          setPage(1);
                        }}
                        className="obs-input h-8 w-full rounded-lg px-2 text-xs"
                      >
                        <option value="all">{appLang === 'zh' ? '全部状态' : appLang === 'en' ? 'All statuses' : 'Tous les statuts'}</option>
                        {(Object.keys(PAYMENT_STATUS_LABELS) as PaymentStatus[]).map((ps) => (
                          <option key={ps} value={ps}>
                            {translateAppLabel(PAYMENT_STATUS_LABELS[ps], appLang)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {!isExternal && (
                    <div className="min-w-[140px]">
                      <label className="mb-1 block font-medium text-[var(--muted)]">
                        {appLang === 'zh' ? '客户邮箱' : appLang === 'en' ? 'Customer email' : 'E-mail client'}
                      </label>
                      <select
                        value={filters.emailVerified}
                        onChange={(e) => {
                          setFilters((f) => ({
                            ...f,
                            emailVerified: e.target.value as EstimationFilters['emailVerified'],
                          }));
                          setPage(1);
                        }}
                        className="obs-input h-8 w-full rounded-lg px-2 text-xs"
                      >
                        <option value="all">{appDict.all}</option>
                        <option value="verified">{appLang === 'zh' ? '仅已验证' : appLang === 'en' ? 'Verified only' : 'Vérifié uniquement'}</option>
                        <option value="unverified">{appLang === 'zh' ? '仅未验证' : appLang === 'en' ? 'Unverified only' : 'Non vérifié uniquement'}</option>
                      </select>
                    </div>
                  )}

                  {!isExternal && mode === 'vente' && (
                    <div className="min-w-[200px]">
                      <label className="mb-1 block font-medium text-[var(--muted)]">
                        {translateAppLabel('Fournisseur', appLang)}
                      </label>
                      <RichSelect
                        ariaLabel={appLang === 'zh' ? '按供应商筛选' : appLang === 'en' ? 'Filter by supplier' : 'Filtrer par fournisseur'}
                        value={filters.supplierId}
                        onChange={(nextId) => {
                          setFilters((f) => ({...f, supplierId: nextId}));
                          setPage(1);
                        }}
                        searchable
                        searchPlaceholder={appDict.searchSupplier}
                        mediaShape="circle"
                        mediaSize="sm"
                        triggerClassName="min-h-[32px] h-8 rounded-lg py-0.5 pl-1.5 pr-2"
                        menuClassName="w-[240px]"
                        options={[
                          {value: 'all', label: appDict.all, mutedAvatar: true},
                          {value: 'none', label: appLang === 'zh' ? '未分配' : appLang === 'en' ? 'Unassigned' : 'Non assigné', mutedAvatar: true},
                          ...SUPPLIERS.map((s) => ({
                            value: s.id,
                            label: s.name,
                            sublabel: s.city,
                            searchText: `${s.name} ${s.contactName} ${s.city}`,
                            imageUrl: s.avatarUrl,
                            fallbackSeed: s.name,
                          })),
                        ]}
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block font-medium text-[var(--muted)]">
                      {appLang === 'zh' ? '创建自' : appLang === 'en' ? 'Created from' : 'Créé du'}
                    </label>
                    <input
                      type="date"
                      value={filters.dateFrom}
                      onChange={(e) => {
                        setFilters((f) => ({...f, dateFrom: e.target.value}));
                        setPage(1);
                      }}
                      className="obs-input h-8 rounded-lg px-2 text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-[var(--muted)]">
                      {appLang === 'zh' ? '至' : appLang === 'en' ? 'To' : 'Au'}
                    </label>
                    <input
                      type="date"
                      value={filters.dateTo}
                      onChange={(e) => {
                        setFilters((f) => ({...f, dateTo: e.target.value}));
                        setPage(1);
                      }}
                      className="obs-input h-8 rounded-lg px-2 text-xs tabular-nums"
                    />
                  </div>

                  <div className="min-w-[160px]">
                    <label className="mb-1 block font-medium text-[var(--muted)]">
                      {appLang === 'zh' ? '排序方式' : appLang === 'en' ? 'Sort by' : 'Trier par'}
                    </label>
                    <select
                      value={filters.sortBy}
                      onChange={(e) => {
                        setFilters((f) => ({...f, sortBy: e.target.value as SortOption}));
                        setPage(1);
                      }}
                      className="obs-input h-8 w-full rounded-lg px-2 text-xs"
                    >
                      <option value="date_desc">{appLang === 'zh' ? '最新优先' : appLang === 'en' ? 'Newest first' : 'Plus récent'}</option>
                      <option value="date_asc">{appLang === 'zh' ? '最早优先' : appLang === 'en' ? 'Oldest first' : 'Plus ancien'}</option>
                      {!isExternal && <option value="amount_desc">{appLang === 'zh' ? '金额降序' : appLang === 'en' ? 'Highest amount' : 'Montant décroissant'}</option>}
                      {!isExternal && <option value="amount_asc">{appLang === 'zh' ? '金额升序' : appLang === 'en' ? 'Lowest amount' : 'Montant croissant'}</option>}
                    </select>
                  </div>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilters(DEFAULT_FILTERS);
                        setPage(1);
                      }}
                      className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium text-[var(--ink-soft)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.06] whitespace-nowrap"
                    >
                      <X className="h-3.5 w-3.5" />
                      {appLang === 'zh' ? '清除筛选' : appLang === 'en' ? 'Clear filters' : 'Effacer les filtres'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Paginated wave-of-light table */}
            <Table
              items={pagedItems}
              totalFilteredCount={filteredItems.length}
              role={role}
              mode={mode}
              currentActorName={currentActor.name}
              salesReps={isExternal ? [] : SALES_REP_PROFILES}
              suppliers={SUPPLIERS}
              customers={isExternal ? [] : customers}
              showPurchasePrices={showPurchasePrices}
              selectedIds={selectedIds}
              nowMs={nowMs}
              page={safePage}
              pageSize={pageSize}
              waveConfig={waveConfig}
              slideConfig={slideConfig}
              onWaveStateChange={setIsWaveBusy}
              onAssignSales={isAdmin ? handleAssignSales : undefined}
              onPageChange={(nextPage) => {
                const direction: 1 | -1 = nextPage >= safePage ? 1 : -1;
                setPage(nextPage);
                triggerSlide(direction);
              }}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
                triggerWave(0.26, false);
              }}
              onToggleSelect={(id) =>
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onToggleSelectAllPage={(checked) =>
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  for (const item of pagedItems) {
                    if (checked) next.add(item.id);
                    else next.delete(item.id);
                  }
                  return next;
                })
              }
              onOpenDetails={handleOpenDetails}
              onOpenCustomer={
                canViewCustomers
                  ? (est) => {
                      const isApprovedOrder =
                        Boolean(est.orderNumber) && isPostPendingOrderStatus(est.status);
                      const resolved = resolveCustomerForEstimation(
                        est,
                        customersRef.current,
                        isApprovedOrder,
                      );
                      if (!resolved.isFallback) {
                        const matched = resolved.customer;
                        if (matched.accessStatus === 'provisional' && isApprovedOrder) {
                          const upgraded: Customer = {
                            ...matched,
                            accessStatus: 'active',
                            activatedAt:
                              matched.activatedAt ||
                              est.orderCreatedAt ||
                              est.updatedAt ||
                              est.createdAt,
                            provisionalExpiresAt: undefined,
                            updatedAt: new Date().toISOString(),
                          };
                          const nextCustomers = customersRef.current.map((c) =>
                            c.id === matched.id ? upgraded : c,
                          );
                          customersRef.current = nextCustomers;
                          setCustomers(nextCustomers);
                          void syncServerCustomers(nextCustomers).catch(() => {});
                        }
                        setFallbackCustomerState(null);
                        setHighlightedCustomerId(matched.id);
                      } else {
                        const fallbackCus = resolved.customer;
                        const exists = customersRef.current.some((c) => c.id === fallbackCus.id);
                        const nextCustomers = exists
                          ? customersRef.current
                          : [fallbackCus, ...customersRef.current];
                        customersRef.current = nextCustomers;
                        setCustomers(nextCustomers);
                        void syncServerCustomers(nextCustomers).catch(() => {});
                        setFallbackCustomerState({
                          customer: fallbackCus,
                          isTest: Boolean(est.isTestData || /^LOC-TEST-/i.test(est.number)),
                        });
                        setHighlightedCustomerId(fallbackCus.id);
                      }
                      setCustomersOpen(true);
                    }
                  : undefined
              }
              onOpenHistory={(est) => setHistoryId(est.id)}
              callsByCustomer={isInternal ? callsByCustomer : undefined}
              onCallCustomer={
                role === 'admin' || role === 'commercial' ? handleCallCustomer : undefined
              }
              onOpenCallHistory={isInternal ? (est) => setCallHistoryEstimationId(est.id) : undefined}
              onOpenChat={handleOpenChat}
              onOpenTracking={(est, leg) => {
                if (isSupplier) return;
                if (
                  isForwarder &&
                  !(est.supplierReadyAt || est.pickedUpAt || est.status === 'en_livraison')
                ) {
                  return;
                }
                setTrackingState({
                  id: est.id,
                  leg: isForwarder ? 'receipt' : leg ?? 'shipment',
                });
              }}
              onQuickAddTrackingStep={(est) => {
                if (isSupplier) return;
                if (
                  isForwarder &&
                  !(est.supplierReadyAt || est.pickedUpAt || est.status === 'en_livraison')
                ) {
                  return;
                }
                setTrackingState({
                  id: est.id,
                  leg: isForwarder ? 'receipt' : 'shipment',
                  focusTrackingKey: Date.now(),
                });
              }}
              onRowExpand={
                isSupplier
                  ? (est) => {
                      handleSupplierAutoRead(est);
                    }
                  : role === 'commercial'
                    ? (est) => {
                        handleCommercialAutoRead(est);
                      }
                    : undefined
              }
              onSupplierMarkReady={isSupplier ? handleSupplierMarkReady : undefined}
              onSupplierSetPrepDays={isSupplier ? handleSupplierSetPrepDays : undefined}
              supplierPrepMaxDays={settings.defaultSupplierPrepMaxDays ?? 3}
              activeTabId={currentTabDef.id}
              partnerLang={appLang}
              exitingRowId={exitingRowId}
              highlightedRowId={highlightedRowId}
              onOpenPayment={canManagePayments(role) ? (est) => setPaymentId(est.id) : undefined}
              onOpenRefund={canManagePayments(role) ? (est) => setRefundId(est.id) : undefined}
              onOpenTransmit={handleOpenTransmit}
              onOpenPermissions={canTransmit ? handleOpenPermissions : undefined}
              onForwarderPickup={isForwarder ? handleForwarderPickupClick : undefined}
              onForwarderDeliver={isForwarder ? handleForwarderDeliverClick : undefined}
              onOpenReturn={(est) => {
                if (isForwarder) return;
                setReturnId(est.id);
              }}
              onOpenPhoto={(est) => {
                if (!est.attachment || (isExternal && !hasVisibleSection(est, role, 'sitePhoto'))) {
                  return;
                }
                setPhotoPreview({
                  attachment: est.attachment,
                  dossierNumber: est.orderNumber || est.number,
                  clientLabel: getExternalRecipientPrimaryLabel(est, role),
                });
              }}
              onValidate={handleValidate}
              onMarkRented={handleMarkRented}
              onMarkRentalReturned={handleMarkRentalReturned}
              onSendToDelivery={handleSendToDelivery}
              onMarkDelivered={handleMarkDelivered}
              onConfirmReceipt={handleConfirmReceipt}
              onArchive={handleArchive}
              onToggleLock={handleToggleLock}
              onRestoreToPending={handleRestoreToPending}
              onRevertLastStep={handleRevertLastStep}
              onRestoreFromTrash={handleRestoreFromTrash}
              onRecreateCustomerSpace={handleRecreateCustomerSpace}
              onAdminApproveRisk={handleAdminApproveRisk}
              onRentalExtensionAction={handleRentalExtensionAction}
              onChangePaymentStatus={canTransmit ? handleChangePaymentStatus : undefined}
              onChangeDossierStatus={canTransmit ? handleChangeDossierStatus : undefined}
              onMarkPaymentNotReceived={canTransmit ? handleMarkPaymentNotReceived : undefined}
              onRequestTransfer={canTransmit ? handleRequestTransfer : undefined}
              onDecideTransfer={isAdmin ? handleDecideTransfer : undefined}
              onRequestTrash={(est) =>
                setPendingConfirm({
                  title: 'Mettre à la corbeille',
                  message: `Déplacer le dossier ${est.number} (${est.client?.company || est.client?.name || 'Client'}) dans la corbeille ?`,
                  detail: 'Vous pourrez le restaurer ultérieurement depuis l’onglet Corbeille.',
                  confirmLabel: 'Mettre à la corbeille',
                  variant: 'warning',
                  onConfirm: () => handleMoveToTrashSingle(est),
                })
              }
              onRequestDeletePermanent={(est) =>
                setPendingConfirm({
                  title: 'Supprimer définitivement',
                  message: `Supprimer définitivement le dossier ${est.number} (${est.client?.company || est.client?.name || 'Client'}) ?`,
                  detail:
                    'Cette action est irréversible. La trace de suppression reste conservée dans le journal global.',
                  confirmLabel: 'Supprimer définitivement',
                  variant: 'danger',
                  onConfirm: () => handleDeletePermanentSingle(est),
                })
              }
              emptyAction={
                hasSearchOrFilter
                  ? {
                      label: 'Réinitialiser la recherche et les filtres',
                      onClick: () => {
                        setSearchQuery('');
                        setFilters(DEFAULT_FILTERS);
                        setReceiptSubFilter('all');
                        setShipmentSubFilter('all');
                        setRentalEndFilterActive(false);
                        setPage(1);
                      },
                    }
                  : isInternal && currentTabDef.id === 'en_attente'
                    ? {
                        label: 'Créer un nouveau devis',
                        onClick: () => setDetailsState({open: true, isCreating: true, id: null}),
                      }
                    : undefined
              }
            />
            </div>
          </section>
          )}
        </main>

        {/* Bulk action bar with progress bar (Internal only) */}
        {isInternal && (selectedList.length > 0 || bulkProgress) && (
          <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
            <div className="obs-panel pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line-strong)] px-4 py-2.5 text-xs text-[var(--ink)]">
              {bulkProgress ? (
                <div className="flex w-full flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{bulkProgress.label}…</span>
                    <span className="font-mono text-[var(--muted)] tabular-nums">
                      {bulkProgress.done} / {bulkProgress.total}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={bulkProgress.label}
                    aria-valuemin={0}
                    aria-valuemax={bulkProgress.total}
                    aria-valuenow={bulkProgress.done}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.1]"
                  >
                    <div
                      className="h-full origin-left bg-gradient-to-r from-blue-600 to-emerald-500 transition-transform duration-150 dark:from-[#84a9ff] dark:to-[#4fdc9f]"
                      style={{
                        transform: `scaleX(${bulkProgress.total > 0 ? bulkProgress.done / bulkProgress.total : 1})`,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium tabular-nums whitespace-nowrap">
                      {selectedList.length} dossier{selectedList.length > 1 ? 's' : ''} sélectionné
                      {selectedList.length > 1 ? 's' : ''}
                    </span>
                    {!isExternal && (
                      <span className="inline-flex items-baseline gap-1.5 font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-emerald-700 dark:text-[#4fdc9f]">
                          {formatCurrency(tabSummary.selectedTTC)} TTC
                        </span>
                        <span className="hidden text-[11px] text-[var(--muted)] sm:inline">
                          / {formatCurrency(tabSummary.totalTTC)}
                        </span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-[var(--muted)] underline-offset-2 hover:text-[var(--ink)] hover:underline whitespace-nowrap"
                    >
                      Tout désélectionner
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {currentTabDef.id !== 'archive' && currentTabDef.id !== 'corbeille' && (
                      <button
                        type="button"
                        onClick={handleBulkArchive}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-amber-500/14 px-3 font-medium text-amber-900 ring-1 ring-amber-600/30 transition-colors hover:bg-amber-500/22 dark:bg-[#fde047]/15 dark:text-[#fde047] dark:ring-[#fde047]/30 dark:hover:bg-[#fde047]/25 whitespace-nowrap"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archiver
                      </button>
                    )}

                    {canDelete && (currentTabDef.id === 'archive' || currentTabDef.id === 'corbeille') && (
                      <button
                        type="button"
                        onClick={handleBulkRestore}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-blue-600/12 px-3 font-medium text-blue-800 ring-1 ring-blue-600/30 transition-colors hover:bg-blue-600/20 dark:bg-[#84a9ff]/20 dark:text-[#b8ceff] dark:ring-[#84a9ff]/35 dark:hover:bg-[#84a9ff]/30 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restaurer
                      </button>
                    )}

                    {canDelete && currentTabDef.id !== 'corbeille' && (
                      <button
                        type="button"
                        onClick={handleBulkTrash}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-600/12 px-3 font-medium text-rose-800 ring-1 ring-rose-600/30 transition-colors hover:bg-rose-600/20 dark:bg-[#fb7185]/15 dark:text-[#fda4af] dark:ring-[#fb7185]/35 dark:hover:bg-[#fb7185]/25 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Corbeille
                      </button>
                    )}

                    {canDelete && currentTabDef.id === 'corbeille' && (
                      <button
                        type="button"
                        onClick={handleBulkDeletePermanent}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-600 px-3 font-semibold text-white transition-colors hover:bg-rose-700 dark:bg-[#ff6b7d] dark:text-[#09090d] dark:hover:bg-[#ff8594] whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Supprimer définitivement
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Toast notifications (anchored bottom-right, raised when bulk bar is visible) */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className={`pointer-events-none fixed right-4 z-[60] flex max-w-sm flex-col gap-2 sm:right-6 ${
              isInternal && (selectedList.length > 0 || bulkProgress)
                ? 'bottom-20 2xl:bottom-5'
                : 'bottom-5'
            }`}
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-md ${
                  t.tone === 'warning'
                    ? 'border-amber-200 bg-amber-50/95 text-amber-950 dark:border-[#f3ad66]/35 dark:bg-[#1b1610]/95 dark:text-[#f7c894]'
                    : t.tone === 'error'
                      ? 'border-rose-200 bg-rose-50/95 text-rose-950 dark:border-[#ff7a8a]/35 dark:bg-[#1d1114]/95 dark:text-[#ffb3bc]'
                      : t.tone === 'info'
                        ? 'border-[var(--line-strong)] bg-white/95 text-[var(--ink)] dark:border-white/[0.14] dark:bg-[#16161d]/95 dark:text-[#e2e0ec]'
                        : 'border-emerald-200 bg-emerald-50/95 text-emerald-950 dark:border-[#4fdc9f]/35 dark:bg-[#0f1a15]/95 dark:text-[#7debb9]'
                }`}
              >
                {t.tone === 'warning' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : t.tone === 'error' ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : t.tone === 'info' ? (
                  <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="flex-1 leading-snug">{t.text}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  aria-label="Fermer la notification"
                  className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md opacity-60 transition-opacity hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1. Details & Edit Slide-Over Drawer */}
      <EstimationDrawer
        open={detailsState.open}
        isCreating={detailsState.isCreating}
        estimation={detailsEstimation}
        customer={detailsCustomer}
        defaultMode={mode}
        defaultAssignedSalesName={role === 'commercial' ? currentActor.name : ''}
        nextNumber={nextEstimationCode(estimations)}
        role={role}
        suppliers={SUPPLIERS}
        catalogVersion={catalogVersion}
        settings={settings}
        showPurchasePrices={showPurchasePrices}
        nowMs={nowMs}
        onClose={() => setDetailsState({open: false, isCreating: false, id: null})}
        onSave={handleSaveEstimation}
        onUpdateCatalogProduct={isAdmin ? handleUpdateCatalogProduct : undefined}
        onRequestRiskApproval={(draft, area, riskLevel) => {
          const saved = handleSaveEstimation(draft, detailsState.isCreating);
          handleRequestRiskApproval(saved.id, area, riskLevel);
          setDetailsState({open: false, isCreating: false, id: null});
        }}
        onRiskLevelObserved={handleRiskLevelObserved}
        onCustomerEnsured={(ensuredCustomer, created) => {
          const normalizedEmail = ensuredCustomer.email.trim().toLowerCase();
          const idx = customersRef.current.findIndex(
            (c) =>
              c.id === ensuredCustomer.id ||
              (normalizedEmail && c.email.trim().toLowerCase() === normalizedEmail),
          );
          const nextCustomers =
            idx >= 0
              ? customersRef.current.map((c, i) => (i === idx ? {...c, ...ensuredCustomer} : c))
              : [ensuredCustomer, ...customersRef.current];
          customersRef.current = nextCustomers;
          setCustomers(nextCustomers);
          if (created) {
            pushToast('Espace client provisoire créé.', 'info');
          }
        }}
        onCopyLink={handleCopyLink}
        onValidateAndClose={(saved) => {
          if (handleValidate(saved)) {
            setDetailsState({open: false, isCreating: false, id: null});
          }
        }}
        onMarkRentedAndClose={(saved) => {
          handleMarkRented(saved);
          setDetailsState({open: false, isCreating: false, id: null});
        }}
        onOpenTransmit={handleOpenTransmit}
        onOpenPermissions={canTransmit ? handleOpenPermissions : undefined}
        onForwarderPickup={isForwarder ? handleForwarderPickupClick : undefined}
        onForwarderDeliver={isForwarder ? handleForwarderDeliverClick : undefined}
        onSupplierSetPrepDays={isSupplier ? handleSupplierSetPrepDays : undefined}
        onSupplierMarkReady={isSupplier ? handleSupplierMarkReady : undefined}
        onOpenPayment={canManagePayments(role) ? (saved) => setPaymentId(saved.id) : undefined}
        onSendVersionToClient={handleSendVersionToClient}
        onExtendValidity={handleExtendValidity}
        onResetValidity={handleResetValidity}
        onExportPdf={(snapshot) => handleExportPdf(snapshot)}
        onPdfEmailed={(snapshot, payload) => {
          if (!isExternal && estimationsRef.current.some((e) => e.id === snapshot.id)) {
            updateEstimationWithAudit(snapshot.id, (item, nowIso) => ({
              next: item,
              entry: createHistoryEntry(item.status, nowIso, {
                action: 'export',
                actionLabel: 'PDF envoyé par e-mail',
                toStatus: item.status,
                details: `Document ${payload.fileName} envoyé à ${payload.to}.`,
                internalOnly: true,
              }),
            }));
          }
          pushToast(`PDF envoyé à ${payload.to}`, 'success');
        }}
        onPreviewPhoto={(snapshot) => {
          if (
            !snapshot.attachment ||
            (isExternal && !hasVisibleSection(snapshot, role, 'sitePhoto'))
          ) {
            return;
          }
          setPhotoPreview({
            attachment: snapshot.attachment,
            dossierNumber: snapshot.orderNumber || snapshot.number,
            clientLabel: isExternal
              ? getExternalRecipientPrimaryLabel(snapshot, role)
              : snapshot.client?.company || snapshot.client?.name || 'Nouveau client',
          });
        }}
      />

      {/* 1b. Payments & Invoices Drawer */}
      {canManagePayments(role) && (
        <PaymentDrawer
          estimation={paymentEstimation}
          allEstimations={estimations}
          customer={paymentCustomer}
          role={role}
          settings={settings}
          onClose={() => setPaymentId(null)}
          onUpdateConfig={handleUpdatePaymentConfig}
          onSendPaymentRequest={handleSendPaymentRequest}
          onResendPaymentRequest={handleResendPaymentRequest}
          onExtendValidity={handleExtendValidity}
          onResetValidity={handleResetValidity}
          onRecordManualPayment={handleRecordManualPayment}
          onPrintInvoice={(est, inv) => handleExportPdf(est, inv)}
          onCopyLink={handleCopyLink}
          onRequestRiskApproval={handleRequestRiskApproval}
          onAdminApproveRisk={handleAdminApproveRisk}
          onRiskLevelObserved={handleRiskLevelObserved}
        />
      )}

      {/* 1c. Dedicated Informative Refund Drawer (separate from PaymentDrawer) */}
      {canManagePayments(role) && (
        <RefundDrawer
          open={Boolean(refundId && refundEstimation)}
          estimation={refundEstimation}
          onClose={() => setRefundId(null)}
          onAction={handleRefundAction}
        />
      )}

      {/* 2. History & Traceability Slide-Over Drawer (Admin only) */}
      <HistoryDrawer
        estimation={isAdmin ? historyEstimation : null}
        role={role}
        onClose={() => setHistoryId(null)}
      />

      {/* 2b. Global Audit Journal (Internal only, merged with server access & sharing logs) */}
      {canViewAudit && (
        <AuditLogDrawer
          open={auditOpen}
          entries={allAuditEntries}
          existingIds={existingIds}
          onClose={() => setAuditOpen(false)}
          onOpenDossier={handleOpenDossierFromAudit}
        />
      )}

      {/* 3. Dossier Chat Slide-Over Drawer (hidden for read-only forwarder) */}
      {!isForwarder && (
        <EstimationChat
          estimation={chatEstimation}
          role={role}
          currentActor={currentActor}
          supplier={resolvedSuppliers.find((s) => s.id === chatEstimation?.supplierId)}
          availableLanguageCodes={translationPrefs.availableLanguageCodes}
          onToggleTranslation={handleToggleSupplierTranslation}
          onChangeSupplierLanguage={handleChangeSupplierLanguage}
          onAddLanguage={handleAddChatLanguage}
          onClose={() => setChatId(null)}
          onSendMessage={handleSendMessage}
        />
      )}

      {/* 4. Transmit & Section Permissions Modal (Admin & Commercial) */}
      {canTransmit && (
        <TransmitModal
          estimation={transmitEstimation}
          mode={transmitModalState?.mode ?? 'transmit'}
          suppliers={SUPPLIERS}
          forwarders={FORWARDERS}
          defaultPermissions={defaultSharePerms}
          isSavingDefaults={isSavingDefaults}
          onSaveDefaultPermissions={handleSaveDefaultSharePerms}
          warehouseName={settings.warehouseName}
          warehouseAddress={settings.warehouseAddress}
          onUpdateWarehouse={({warehouseName, warehouseAddress}) => {
            const cur = settingsRef.current;
            handleSettingsChange({
              ...cur,
              warehouseName: warehouseName.trim() || cur.warehouseName,
              warehouseAddress: warehouseAddress.trim() || cur.warehouseAddress,
            });
          }}
          isSubmitting={isTransmitting}
          onClose={() => {
            if (!isTransmitting) setTransmitModalState(null);
          }}
          onConfirm={handleTransmitConfirm}
        />
      )}

      {/* 5. Dual-Leg Logistics Drawer (hidden for supplier; Leg A unlocked for forwarder once order is ready) */}
      {!isSupplier && (
        <LogisticsDrawer
          estimation={trackingEstimation}
          allEstimations={estimations}
          customer={customers.find((c) => c.id === trackingEstimation?.customerId) ?? null}
          initialTab={trackingState.leg}
          focusTrackingKey={trackingState.focusTrackingKey ?? 0}
          role={role}
          partnerLang={appLang}
          supplier={SUPPLIERS.find((s) => s.id === trackingEstimation?.supplierId) ?? null}
          settings={settings}
          actorName={currentActor.name}
          onClose={() => setTrackingState({id: null, leg: 'receipt'})}
          onSaveReceipt={handleSaveReceipt}
          onForwarderSaveAndPickup={undefined}
          onDeclareSupplierDelay={handleDeclareSupplierDelay}
          onValidateReceiptAndCheck={handleValidateReceiptAndCheck}
          onSaveShipments={handleSaveShipments}
          trackingPresets={trackingPresets}
          onAddTrackingPreset={handleAddTrackingPreset}
          onUpdateClientAnnouncedDate={handleUpdateClientAnnouncedDate}
          onOrderUpdated={(updatedOrder) => {
            setEstimations((prev) =>
              prev.map((e) => (e.id === updatedOrder.id ? updatedOrder : e)),
            );
            setExternalOrders((prev) =>
              prev.map((e) => (e.id === updatedOrder.id ? updatedOrder : e)),
            );
          }}
          onToggleAutoSendBalance={(estimationId, enabled) => {
            updateEstimationWithAudit(estimationId, (item, nowIso) => ({
              next: {
                ...item,
                autoSendBalanceRequest: enabled,
                updatedAt: nowIso,
              },
              entry: createHistoryEntry(item.status, nowIso, {
                action: 'modification',
                actionLabel: enabled
                  ? 'Envoi automatique du solde activé'
                  : 'Envoi automatique du solde désactivé',
                toStatus: item.status,
                details: enabled
                  ? 'La demande de paiement du solde partira automatiquement à la réception à l’entrepôt.'
                  : 'La demande de paiement du solde devra être envoyée manuellement.',
              }),
            }));
            pushToast(
              enabled
                ? 'Envoi automatique de la demande de solde activé.'
                : 'Envoi manuel de la demande de solde sélectionné.',
            );
          }}
          onToast={pushToast}
          onOpenPayment={
            canManagePayments(role)
              ? (est) => {
                  setTrackingState({id: null, leg: 'receipt'});
                  setPaymentId(est.id);
                }
              : undefined
          }
          onOpenTransmit={
            isAdmin &&
            trackingEstimation &&
            (trackingEstimation.status === 'traite' || trackingEstimation.status === 'retourne')
              ? (est) => {
                  setTrackingState({id: null, leg: 'receipt'});
                  handleOpenTransmit(est);
                }
              : undefined
          }
        />
      )}

      {/* 5b. Deduplicated Customer Directory (Admin & Commercial) */}
      {canViewCustomers && (
        <CustomersDrawer
          open={customersOpen}
          role={role}
          customers={customers}
          estimations={estimations}
          highlightedCustomerId={highlightedCustomerId}
          fallbackCustomer={fallbackCustomerState?.customer ?? null}
          fallbackIsTest={Boolean(fallbackCustomerState?.isTest)}
          onClose={() => {
            setCustomersOpen(false);
            setHighlightedCustomerId(null);
            setFallbackCustomerState(null);
          }}
          onCopyLink={handleCopyLink}
          onCopyCustomerLink={handleCopyCustomerLink}
          onOpenClientPortal={(customerId) => void handleOpenClientPortal(customerId)}
        />
      )}

      {/* 5c. Role-Scoped Notification Center */}
      <NotificationDrawer
        open={notificationsOpen}
        notifications={scopedNotifications}
        scopeLabel={
          isClient
            ? activeCustomer?.company || activeCustomer?.name || 'Client'
            : isSupplier
              ? activeSupplier.name
              : isForwarder
                ? activeForwarder.name
                : currentActor.roleLabel
        }
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onSelectNotification={handleSelectNotification}
      />

      {/* 5d. Admin Rules & Automation Runners */}
      {isAdmin && (
        <SettingsDrawer
          open={settingsOpen}
          settings={settings}
          eligibleExpiredCount={eligibleExpiredCount}
          eligibleBalanceReminderCount={eligibleBalanceReminderCount}
          defaultPermissions={defaultSharePerms}
          isSavingDefaults={isSavingDefaults}
          onSaveDefaultPermissions={handleSaveDefaultSharePerms}
          onClose={() => setSettingsOpen(false)}
          onChange={handleSettingsChange}
          onRunExpirationJob={handleRunExpirationJob}
          onSendBalanceReminders={handleSendBalanceReminders}
          partnerLanguages={partnerLanguages}
          onPartnerLanguageChange={(accountId, nextLang) =>
            setPartnerLanguages((prev) => ({...prev, [accountId]: nextLang}))
          }
          onOpenHelpGuide={() => {
            setSettingsOpen(false);
            setHelpGuideOpen(true);
          }}
        />
      )}

      {/* 5e. Global Searchable Help Guide */}
      <HelpGuideDrawer
        open={helpGuideOpen}
        role={role}
        showContextualHelp={settings.showContextualHelp ?? true}
        onToggleContextualHelp={(next) =>
          handleSettingsChange({...settingsRef.current, showContextualHelp: next})
        }
        onClose={() => setHelpGuideOpen(false)}
      />

      {/* 6. Return / Refusal Modal */}
      <ReturnModal
        estimation={returnEstimation}
        role={role}
        onClose={() => setReturnId(null)}
        onConfirm={handleReturnConfirm}
      />

      {/* 6b. Call Outcome Modal (Admin & Commercial) */}
      {(role === 'admin' || role === 'commercial') && (
        <CallOutcomeModal
          open={Boolean(callModalEstimation)}
          estimation={callModalEstimation}
          customer={
            callModalEstimation
              ? customers.find((c) => c.id === callModalEstimation.customerId)
              : undefined
          }
          currentActor={currentActor}
          onClose={() => setCallModalEstimationId(null)}
          onSave={handleSaveCall}
        />
      )}

      {/* 6c. Customer Call History Drawer (Internal roles; read-only for Logistics) */}
      {isInternal && (
        <CallHistoryDrawer
          open={Boolean(callHistoryEstimation)}
          customerName={
            callHistoryEstimation?.client?.company ||
            callHistoryEstimation?.client?.name ||
            'Client'
          }
          customer={
            callHistoryEstimation
              ? customers.find((c) => c.id === callHistoryEstimation.customerId)
              : undefined
          }
          customerId={callHistoryEstimation?.customerId ?? ''}
          phone={callHistoryEstimation?.client?.phone}
          calls={
            callHistoryEstimation
              ? callsByCustomer.get(callHistoryEstimation.customerId) ?? []
              : []
          }
          role={role}
          onClose={() => setCallHistoryEstimationId(null)}
          onStartCall={
            (role === 'admin' || role === 'commercial') &&
            callHistoryEstimation?.client?.phone?.trim()
              ? () => {
                  const est = callHistoryEstimation;
                  setCallHistoryEstimationId(null);
                  handleCallCustomer(est);
                }
              : undefined
          }
          onAddCorrection={handleAddCallCorrection}
        />
      )}

      {/* 7. Confirmation Modal */}
      <ConfirmModal
        open={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm?.onConfirm()}
        title={pendingConfirm?.title ?? ''}
        message={pendingConfirm?.message ?? ''}
        detail={pendingConfirm?.detail}
        confirmLabel={pendingConfirm?.confirmLabel ?? 'Confirmer'}
        variant={pendingConfirm?.variant ?? 'danger'}
      />

      {/* 8. Site Photo Preview Lightbox */}
      <PhotoPreviewModal preview={photoPreview} onClose={() => setPhotoPreview(null)} />

      {/* Part E #1: Blocking supplier prep delay modal removed — supplier opens the dossier freely. */}

      {/* 8b. Interactive Executive PDF Preview & Vector Download Modal */}
      {!isForwarder && (
        <PdfPreviewModal
          open={pdfPreviewOpen}
          estimation={printTarget?.estimation ?? null}
          invoice={printTarget?.invoice ?? null}
          customer={
            printTarget?.estimation
              ? customers.find(
                  (c) =>
                    (printTarget.estimation.customerId &&
                      c.id === printTarget.estimation.customerId) ||
                    (printTarget.estimation.client?.email &&
                      c.email.toLowerCase() ===
                        printTarget.estimation.client.email.toLowerCase()),
                ) ?? null
              : null
          }
          role={role}
          supplier={SUPPLIERS.find((s) => s.id === printTarget?.estimation.supplierId)}
          warehouseAddress={settings.warehouseAddress}
          onClose={() => setPdfPreviewOpen(false)}
          onAfterDownload={(model) => {
            if (printTarget?.estimation) {
              logPdfExportAudit(printTarget.estimation, printTarget.invoice, 'download');
            }
            pushToast(`PDF téléchargé : ${model.fileName}`, 'success');
          }}
          onAfterPrint={() => {
            if (printTarget?.estimation) {
              logPdfExportAudit(printTarget.estimation, printTarget.invoice, 'print');
            }
          }}
        />
      )}

      {/* Printable PDF Sheet (crisp white on print; disabled for forwarder) */}
      {!isForwarder && (
        <PrintableSheet
          estimation={printTarget?.estimation ?? null}
          invoice={printTarget?.invoice ?? null}
          customer={
            printTarget?.estimation
              ? customers.find(
                  (c) =>
                    (printTarget.estimation.customerId &&
                      c.id === printTarget.estimation.customerId) ||
                    (printTarget.estimation.client?.email &&
                      c.email.toLowerCase() ===
                        printTarget.estimation.client.email.toLowerCase()),
                ) ?? null
              : null
          }
          role={role}
          supplier={SUPPLIERS.find((s) => s.id === printTarget?.estimation.supplierId)}
          warehouseAddress={settings.warehouseAddress}
        />
      )}
      </div>
    </HelpVisibilityProvider>
    </AppLanguageProvider>
  );
}
