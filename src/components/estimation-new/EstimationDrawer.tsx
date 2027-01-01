'use client';

import {
  AlertTriangle,
  Building2,
  Calculator,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Cpu,
  CreditCard,
  Download,
  Eye,
  FileDown,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  Minus,
  Monitor,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  User,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode} from 'react';
import {
  PRODUCT_CATALOG,
  SALES_REP_PROFILES,
  SAMPLE_PHOTOS,
  createEmptyReceipt,
} from '@/lib/estimation-new/catalog';
import {QuestionsDrawerPanel} from './checklist/QuestionsDrawerPanel';
import {
  CATALOG_KINDS,
  CATALOG_KIND_LABELS,
  EMPTY_CATALOG_FILTER,
  LED_ENVIRONMENTS,
  LED_ENVIRONMENT_LABELS,
  LED_SHAPES,
  LED_SHAPE_FILTER_LABELS,
  computeCatalogAvailability,
  filterCatalogProducts,
  formatLedEnvironmentLabel,
  isCatalogSelectionComplete,
  type CatalogFilterSelection,
} from '@/lib/estimation-new/shared/catalogFilters';
import {
  formatSharedQuestionValue,
  groupSharedQuestionsBySection,
  sanitizeSharedQuestionNotes,
} from '@/lib/estimation-new/shared/checklist';
import {SHAREABLE_SECTIONS} from '@/lib/estimation-new/shared/permissions';
import {matchDeliveryZone} from '@/lib/estimation-new/shared/deliveryZones';
import {computeDelayOverrun, hasForwarderTrackingReady} from '@/lib/estimation-new/shared/logistics';
import type {MarginRiskLevel} from '@/lib/estimation-new/shared/margins';
import {
  evaluateSupplierDelayCheck,
  getDisplayPrimaryRef,
  getDisplaySecondaryEstRef,
  shouldShowOrderNumber,
} from '@/lib/estimation-new/shared/orderRules';
import {
  getEmailVerificationFeedback,
  isPlausibleEmail,
  normalizeVerificationEmail,
  type EmailVerificationDeliveryMode,
} from '@/lib/estimation-new/shared/emailVerification';
import {
  fetchCustomerVerificationStatus,
  sendClientEmailVerificationLink,
} from '@/lib/estimation-new/utils/emailVerificationApi';
import {getEffectiveCatalog} from '@/lib/estimation-new/utils/catalogOverrides';
import {checkOrderRiskOnServer} from '@/lib/estimation-new/utils/marginRiskApi';
import {buildPdfDocumentModel, type PdfDocumentKind} from '@/lib/estimation-new/utils/pdfDocumentModel';
import {downloadPdfDocument} from '@/lib/estimation-new/utils/pdfGenerator';
import {PdfPreviewModal} from './PdfPreviewModal';
import {RentalContractModal} from './RentalContractModal';
import {SendPdfEmailModal} from './SendPdfEmailModal';
import {PhotoPreviewModal} from './PhotoPreviewModal';
import {
  CHANNEL_LABELS,
  CUSTOMER_ACCESS_LABELS,
  DEFAULT_PAYMENT_CONFIG,
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TEXT_CLASSES,
  STATUS_TEXT_CLASSES,
  getDisplayStatusLabel,
  getForwarderById,
  getForwarderEffectiveStatus,
  getSupplierEffectiveStatus,
  isOrderStatus,
  isTransmittedOrderStatus,
  type Customer,
  type Estimation,
  type EstimationMode,
  type LedScreenShape,
  type OriginChannel,
  type PixiaTechSettings,
  type ProductLine,
  type SiteAttachment,
  type Supplier,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {
  computeLinePurchaseHT,
  computeLineSaleHT,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  formatRentalCountdown,
  formatRentalDuration,
  makeId,
  toYmd,
} from '@/lib/estimation-new/utils/calculations';
import {
  canManagePayments,
  computePaymentSummary,
  computeResetValidityIso,
  isPaidEnoughToProcess,
  isValidityModified,
} from '@/lib/estimation-new/utils/commerce';
import {addDays, formatDateLongFr, formatValidityCountdown} from '@/lib/estimation-new/utils/leadTime';
import {
  countGrantedSections,
  getActiveSessionToken,
  hasVisibleSection,
  isExternalPartnerRole,
  safeComputeTotals,
} from '@/lib/estimation-new/utils/permissionsApi';
import {
  LED_SHAPE_SHORT_LABELS,
  computeGridForDimensions,
  computeLedTechnicalSpecs,
} from '@/lib/estimation-new/utils/ledSpecs';
import {ProductTechSpecsModal} from './ProductTechSpecsModal';
import {AvatarThumb, RichSelect, type RichSelectOption} from './RichSelect';
import {UserAvatar} from './UserAvatar';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';
import {SlideOver} from './SlideOver';

type CardTone = 'slate' | 'sky' | 'violet' | 'indigo' | 'emerald' | 'amber' | 'cyan';

const CARD_TONE_STYLES: Record<
  CardTone,
  {border: string; headerBg: string; iconBg: string}
> = {
  slate: {
    border: 'border-[var(--line)]',
    headerBg: 'bg-slate-900/[0.025] dark:bg-white/[0.03]',
    iconBg: 'bg-slate-900/[0.07] text-[var(--ink-soft)] dark:bg-white/10 dark:text-[var(--ink-soft)]',
  },
  sky: {
    border: 'border-sky-600/20 dark:border-sky-400/20',
    headerBg: 'bg-sky-500/[0.06] dark:bg-sky-400/[0.07]',
    iconBg: 'bg-sky-500/15 text-sky-700 dark:bg-sky-400/16 dark:text-sky-300',
  },
  violet: {
    border: 'border-violet-600/20 dark:border-violet-400/20',
    headerBg: 'bg-violet-500/[0.06] dark:bg-violet-400/[0.07]',
    iconBg: 'bg-violet-500/15 text-violet-700 dark:bg-violet-400/16 dark:text-violet-300',
  },
  indigo: {
    border: 'border-indigo-600/20 dark:border-indigo-400/20',
    headerBg: 'bg-indigo-500/[0.06] dark:bg-indigo-400/[0.07]',
    iconBg: 'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/16 dark:text-indigo-300',
  },
  emerald: {
    border: 'border-emerald-600/22 dark:border-emerald-400/22',
    headerBg: 'bg-emerald-500/[0.065] dark:bg-emerald-400/[0.075]',
    iconBg: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/16 dark:text-emerald-300',
  },
  amber: {
    border: 'border-amber-600/22 dark:border-amber-400/22',
    headerBg: 'bg-amber-500/[0.065] dark:bg-amber-400/[0.075]',
    iconBg: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/16 dark:text-amber-300',
  },
  cyan: {
    border: 'border-cyan-600/20 dark:border-cyan-400/20',
    headerBg: 'bg-cyan-500/[0.06] dark:bg-cyan-400/[0.07]',
    iconBg: 'bg-cyan-500/15 text-cyan-700 dark:bg-cyan-400/16 dark:text-cyan-300',
  },
};

function DrawerSectionCard({
  tone,
  icon: Icon,
  title,
  subtitle,
  right,
  children,
}: {
  tone: CardTone;
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  const styles = CARD_TONE_STYLES[tone];
  return (
    <section
      className={`rounded-2xl border bg-white/75 dark:bg-white/[0.018] ${styles.border}`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-t-[15px] border-b border-[var(--line)] px-4 py-3 sm:px-5 ${styles.headerBg}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${styles.iconBg}`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold leading-tight text-[var(--ink)]">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{subtitle}</p>
            )}
          </div>
        </div>
        {right && <div className="shrink-0 text-xs text-[var(--muted)]">{right}</div>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function getCategoryIcon(category: ProductLine['category']): ReactNode {
  switch (category) {
    case 'dalle':
      return <Monitor className="h-4 w-4" strokeWidth={1.8} />;
    case 'processeur':
      return <Cpu className="h-4 w-4" strokeWidth={1.8} />;
    case 'structure':
    case 'service':
      return <Wrench className="h-4 w-4" strokeWidth={1.8} />;
    default:
      return <Package className="h-4 w-4" strokeWidth={1.8} />;
  }
}

interface EstimationDrawerProps {
  open: boolean;
  isCreating: boolean;
  estimation: Estimation | null;
  customer?: Customer | null;
  defaultMode: EstimationMode;
  defaultAssignedSalesName?: string;
  nextNumber: string;
  role: UserRole;
  suppliers: Supplier[];
  settings: PixiaTechSettings;
  showPurchasePrices: boolean;
  nowMs: number;
  onClose: () => void;
  onSave: (draft: Estimation, isNew: boolean) => Estimation;
  onValidateAndClose: (saved: Estimation) => void;
  onMarkRentedAndClose: (saved: Estimation) => void;
  onOpenTransmit: (saved: Estimation) => void;
  onOpenPayment?: (saved: Estimation) => void;
  onSendVersionToClient?: (saved: Estimation) => void;
  onExtendValidity?: (estimationId: string, days: number) => void;
  onResetValidity?: (estimationId: string) => void;
  onExportPdf: (snapshot: Estimation) => void;
  onPdfEmailed?: (snapshot: Estimation, payload: {to: string; fileName: string}) => void;
  onPreviewPhoto: (snapshot: Estimation) => void;
  onOpenPermissions?: (estimation: Estimation) => void;
  onForwarderPickup?: (estimation: Estimation) => void;
  onForwarderDeliver?: (estimation: Estimation) => void;
  onSupplierSetPrepDays?: (
    estimation: Estimation,
    days: number,
    delayReason?: string,
  ) => Promise<void>;
  onSupplierMarkReady?: (estimation: Estimation) => void;
  onUpdateCatalogProduct?: (
    reference: string,
    patch: {purchasePriceHT: number; salePriceHT: number},
    updateOpenDrafts: boolean,
  ) => void;
  onRequestRiskApproval?: (
    draft: Estimation,
    area: 'acompte' | 'remise' | 'les_deux',
    riskLevel: 'red',
  ) => void;
  onRiskLevelObserved?: (estimationId: string, level: MarginRiskLevel) => void;
  onCustomerEnsured?: (customer: Customer, created: boolean) => void;
  onCopyLink?: (url: string, label: string) => void;
  catalogVersion?: number;
}

function buildBlankDraft(
  mode: EstimationMode,
  number: string,
  settings: PixiaTechSettings,
  defaultAssignedSalesName: string,
): Estimation {
  const now = new Date();
  const start = new Date(now.getTime() + 2 * 86400000);
  const end = new Date(now.getTime() + 4 * 86400000);
  const expires = new Date(now.getTime() + settings.defaultValidityDays * 86400000);
  const defaultProduct =
    PRODUCT_CATALOG.find((p) =>
      mode === 'location' ? p.reference === 'LOC-P2.6-IN-J' : p.reference === 'LED-P2.6-IN-500',
    ) ?? PRODUCT_CATALOG[0];
  const emptyReceipt = createEmptyReceipt(settings.warehouseName);

  return {
    id: makeId('est'),
    number,
    customerId: '',
    orderSource: 'estimation',
    mode,
    status: 'en_attente',
    channel: 'manuel',
    assignedSalesName: defaultAssignedSalesName,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    currentVersion: 1,
    versions: [],
    client: {
      name: '',
      company: '',
      phone: '',
      email: '',
      emailVerified: false,
      address: '',
      billingAddress: '',
      sameBillingAsShipping: true,
    },
    products: defaultProduct
      ? [
          {
            id: makeId('pl'),
            ...defaultProduct,
            quantity: 8,
            discountPercent: 0,
          },
        ]
      : [],
    globalDiscountType: 'percent',
    globalDiscountValue: 0,
    shippingFeeHT: 180,
    installationFeeHT: 650,
    taxMode: 'TTC',
    vatRate: 0.2,
    clientNotes: '',
    internalNotes: '',
    supplierNotes: '',
    attachment: null,
    rentalPeriod:
      mode === 'location'
        ? {
            startDate: toYmd(start),
            startTime: '08:00',
            endDate: toYmd(end),
            endTime: '18:00',
            eventLocation: '',
          }
        : undefined,
    isLocked: false,
    paymentConfig: {
      ...DEFAULT_PAYMENT_CONFIG,
      depositValue: settings.defaultDepositPercent,
    },
    paymentStatus: 'non_demande',
    invoices: [],
    paymentRequests: [],
    payments: [],
    leadTime: {
      supplierLeadDays: settings.defaultSupplierLeadDays,
      internalLeadDays: settings.defaultInternalLeadDays,
      calendarMode: settings.calendarMode,
    },
    receipt: emptyReceipt,
    shipments: [],
    directDelivery: false,
    tracking: {
      carrier: '',
      trackingNumber: '',
      destination: settings.warehouseName,
      shippedDate: '',
      estimatedDeliveryDate: '',
      receivedDate: '',
      events: [],
    },
    history: [],
    messages: [],
    unreadForInternal: 0,
    unreadForSupplier: 0,
  };
}

export function EstimationDrawer({
  open,
  isCreating,
  estimation,
  customer,
  defaultMode,
  defaultAssignedSalesName = '',
  nextNumber,
  role,
  suppliers,
  settings,
  showPurchasePrices,
  nowMs,
  onClose,
  onSave,
  onValidateAndClose,
  onMarkRentedAndClose,
  onOpenTransmit,
  onOpenPayment,
  onSendVersionToClient,
  onExtendValidity,
  onResetValidity,
  onExportPdf,
  onPdfEmailed,
  onPreviewPhoto,
  onOpenPermissions,
  onForwarderPickup,
  onForwarderDeliver,
  onSupplierSetPrepDays,
  onSupplierMarkReady,
  onUpdateCatalogProduct,
  onRequestRiskApproval,
  onRiskLevelObserved,
  onCustomerEnsured,
  onCopyLink,
  catalogVersion = 0,
}: EstimationDrawerProps) {
  const {lang, tl} = useAppLang();
  const [draft, setDraft] = useState<Estimation | null>(null);
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilterSelection>(EMPTY_CATALOG_FILTER);
  const [selectedCatalogRef, setSelectedCatalogRef] = useState('');
  const [validationError, setValidationError] = useState('');
  const [imgError, setImgError] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [discountRisk, setDiscountRisk] = useState<MarginRiskLevel>('none');
  const [discountRiskMessage, setDiscountRiskMessage] = useState('');
  const [depositRisk, setDepositRisk] = useState<MarginRiskLevel>('none');
  const [overallRisk, setOverallRisk] = useState<MarginRiskLevel>('none');
  const [orangeConfirmed, setOrangeConfirmed] = useState(false);
  const [detectedZoneLabel, setDetectedZoneLabel] = useState<string | null>(null);
  const lastMatchedZoneIdRef = useRef<string | null>(null);
  const [productUpdateTarget, setProductUpdateTarget] = useState<{
    reference: string;
    name: string;
    oldPurchaseHT: number;
    newPurchaseHT: number;
    oldSaleHT: number;
    newSaleHT: number;
  } | null>(null);
  const [updateOpenDraftsChecked, setUpdateOpenDraftsChecked] = useState(false);
  const [specsModalLine, setSpecsModalLine] = useState<ProductLine | null>(null);
  const [productPhotoPreview, setProductPhotoPreview] = useState<{
    attachment: SiteAttachment;
    dossierNumber: string;
    clientLabel: string;
  } | null>(null);
  const [docPreviewKind, setDocPreviewKind] = useState<PdfDocumentKind | null>(null);
  const [rentalContractModal, setRentalContractModal] = useState<{
    open: boolean;
    autoDownload: boolean;
  }>({open: false, autoDownload: false});
  const [resignRequestBusy, setResignRequestBusy] = useState(false);
  const [sendPdfOpen, setSendPdfOpen] = useState(false);
  const [supplierPrepDaysDraft, setSupplierPrepDaysDraft] = useState<string>('3');
  const [supplierDelayReason, setSupplierDelayReason] = useState<string>('');
  const [supplierPrepSaving, setSupplierPrepSaving] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [emailVerifyState, setEmailVerifyState] = useState<{
    customerId?: string;
    email?: string;
    customerCreated?: boolean;
    deliveryMode?: EmailVerificationDeliveryMode;
    verificationUrl?: string;
    portalUrl?: string;
    sending: boolean;
    error: string;
    awaiting: boolean;
    verifiedAutomatically: boolean;
    copiedKey: 'verify' | 'portal' | null;
  }>({
    sending: false,
    error: '',
    awaiting: false,
    verifiedAutomatically: false,
    copiedKey: null,
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const isExternal = isExternalPartnerRole(role);
  const isInternal = !isExternal && role !== 'client';
  const canViewChecklist = role === 'admin' || role === 'commercial';
  const isChecklistAdmin = role === 'admin';
  const readOnly = isExternal || role === 'client' || Boolean(draft?.isLocked);

  const currentAssignedName = draft?.assignedSalesName ?? '';
  const salesRepOptions = useMemo<RichSelectOption[]>(() => {
    const base: RichSelectOption[] = [
      {
        value: '',
        label: 'Non assigné',
        sublabel: 'Disponible pour toute l’équipe',
        mutedAvatar: true,
      },
      ...SALES_REP_PROFILES.map((rep) => ({
        value: rep.name,
        label: rep.name,
        sublabel: `${rep.roleLabel} · ${rep.email}`,
        imageUrl: rep.avatarUrl,
        fallbackSeed: rep.name,
        fallbackInitials: rep.initials,
      })),
    ];
    if (currentAssignedName && !SALES_REP_PROFILES.some((rep) => rep.name === currentAssignedName)) {
      base.push({
        value: currentAssignedName,
        label: currentAssignedName,
        sublabel: 'Membre de l’équipe interne',
        fallbackSeed: currentAssignedName,
      });
    }
    return base;
  }, [currentAssignedName]);

  const effectiveCatalog = useMemo(
    () => getEffectiveCatalog(),
    [open, productUpdateTarget, catalogVersion],
  );
  const catalogAvailability = useMemo(
    () => computeCatalogAvailability(effectiveCatalog, catalogFilter),
    [effectiveCatalog, catalogFilter],
  );
  const catalogPathComplete = isCatalogSelectionComplete(catalogFilter);
  const filteredCatalog = useMemo(
    () => filterCatalogProducts(effectiveCatalog, catalogFilter),
    [effectiveCatalog, catalogFilter],
  );

  useEffect(() => {
    if (!catalogPathComplete || filteredCatalog.length === 0) {
      if (selectedCatalogRef) setSelectedCatalogRef('');
      return;
    }
    if (!filteredCatalog.some((p) => p.reference === selectedCatalogRef)) {
      setSelectedCatalogRef(filteredCatalog[0].reference);
    }
  }, [catalogPathComplete, filteredCatalog, selectedCatalogRef]);

  const catalogOptions = useMemo<RichSelectOption[]>(
    () =>
      filteredCatalog.map((p) => ({
        value: p.reference,
        label: p.name,
        sublabel: `${p.reference} · ${p.specs}`,
        meta:
          typeof p.salePriceHT === 'number' && Number.isFinite(p.salePriceHT)
            ? `${formatCurrency(p.salePriceHT)} HT`
            : 'Prix non renseigné',
        searchText: `${p.reference} ${p.name} ${p.specs} ${p.category}`,
        imageUrl: p.imageUrl,
        fallbackIcon: getCategoryIcon(p.category),
      })),
    [filteredCatalog],
  );

  useEffect(() => {
    if (!open) return;
    setValidationError('');
    setImgError(false);
    setShowVersions(false);
    setQuestionsOpen(false);
    setSendPdfOpen(false);
    setCatalogFilter(EMPTY_CATALOG_FILTER);
    setSelectedCatalogRef('');
    setEmailVerifyState({
      sending: false,
      error: '',
      awaiting: false,
      verifiedAutomatically: false,
      copiedKey: null,
    });
    if (isCreating) {
      setDraft(buildBlankDraft(defaultMode, nextNumber, settings, defaultAssignedSalesName));
    } else if (estimation) {
      const cloned = structuredClone(estimation);
      if (!cloned.leadTime) {
        cloned.leadTime = {
          startDate: (cloned.createdAt || new Date().toISOString()).slice(0, 10),
          supplierLeadDays: settings.defaultSupplierLeadDays ?? 10,
          internalLeadDays: settings.defaultInternalLeadDays ?? 5,
          calendarMode: settings.calendarMode ?? 'ouvrables',
        };
      }
      if (!Array.isArray(cloned.payments)) cloned.payments = [];
      if (!Array.isArray(cloned.paymentRequests)) cloned.paymentRequests = [];
      if (!Array.isArray(cloned.invoices)) cloned.invoices = [];
      if (!Array.isArray(cloned.history)) cloned.history = [];
      if (!Array.isArray(cloned.versions)) cloned.versions = [];
      if (!Array.isArray(cloned.messages)) cloned.messages = [];
      if (!Array.isArray(cloned.shipments)) cloned.shipments = [];
      if (!cloned.paymentConfig) {
        cloned.paymentConfig = {
          planType: 'integral',
          depositMode: 'percent',
          depositValue: settings.defaultDepositPercent ?? 30,
          balanceDue: 'avant_expedition',
        };
      }
      setDraft(cloned);
    }
  }, [open, isCreating, estimation?.id, defaultMode, defaultAssignedSalesName, nextNumber]);

  // Poll verification status while waiting for the client to click the verification link live.
  useEffect(() => {
    if (!open || isExternal || !draft || !emailVerifyState.awaiting) return;
    if (draft.client.emailVerified) return;
    const customerId = emailVerifyState.customerId || draft.customerId || undefined;
    const email = normalizeVerificationEmail(emailVerifyState.email || draft.client.email);
    if (!customerId && !isPlausibleEmail(email)) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchCustomerVerificationStatus({customerId, email});
        if (cancelled || !res.found || !res.emailVerified) return;
        setDraft((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            customerId: res.customerId || prev.customerId,
            client: {...prev.client, emailVerified: true},
          };
        });
        setEmailVerifyState((prev) => ({
          ...prev,
          customerId: res.customerId || prev.customerId,
          portalUrl: res.portalUrl || prev.portalUrl,
          awaiting: false,
          verifiedAutomatically: true,
          error: '',
        }));
      } catch {
        // Ignore transient network errors during live polling
      }
    };

    const intervalId = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [
    open,
    isExternal,
    draft?.id,
    draft?.customerId,
    draft?.client.email,
    draft?.client.emailVerified,
    emailVerifyState.awaiting,
    emailVerifyState.customerId,
    emailVerifyState.email,
  ]);

  const grantedSignature = Array.isArray(estimation?.grantedSections)
    ? estimation.grantedSections.join(',')
    : '';

  // Keep read-only external drawer synced with server refreshes (e.g. pickup/deliver or fresh GET /api/orders/:id).
  useEffect(() => {
    if (!open || isCreating || !estimation || !isExternal) return;
    setDraft(structuredClone(estimation));
  }, [
    open,
    isCreating,
    isExternal,
    estimation?.id,
    estimation?.updatedAt,
    estimation?.pickedUpAt,
    estimation?.deliveredAt,
    grantedSignature,
  ]);

  useEffect(() => {
    if (!open || !estimation) return;
    setSupplierPrepDaysDraft(
      String(estimation.supplierExpectedDays ?? settings.defaultSupplierPrepMaxDays ?? 3),
    );
    setSupplierDelayReason('');
  }, [open, estimation?.id, estimation?.supplierExpectedDays, settings.defaultSupplierPrepMaxDays]);

  // Keep internal read-only sharing metadata synced after TransmitModal edits permissions without clobbering edits.
  useEffect(() => {
    if (!open || isCreating || !estimation || !isInternal) return;
    setDraft((prev) =>
      prev && prev.id === estimation.id
        ? {
            ...prev,
            forwarderId: estimation.forwarderId,
            deliveryDestination: estimation.deliveryDestination,
            directDelivery: estimation.directDelivery,
            transmittedAt: estimation.transmittedAt,
            pickedUpAt: estimation.pickedUpAt,
            pickedUpBy: estimation.pickedUpBy,
            deliveredAt: estimation.deliveredAt,
            deliveredBy: estimation.deliveredBy,
            sharePermissions: estimation.sharePermissions,
          }
        : prev,
    );
  }, [
    open,
    isCreating,
    isInternal,
    estimation?.id,
    estimation?.forwarderId,
    estimation?.deliveryDestination,
    estimation?.pickedUpAt,
    estimation?.deliveredAt,
    estimation?.sharePermissions,
  ]);

  // Reset tracked zone when opening a different estimation
  useEffect(() => {
    if (!open || !draft) {
      lastMatchedZoneIdRef.current = null;
      setDetectedZoneLabel(null);
      return;
    }
    const existingZone = matchDeliveryZone(draft.client?.address);
    lastMatchedZoneIdRef.current = existingZone?.id ?? null;
    setDetectedZoneLabel(existingZone?.label ?? null);
  }, [open, estimation?.id, isCreating]);

  // Real-time zero-leak server risk check whenever lines, discounts, fees or deposit change
  useEffect(() => {
    if (!open || !draft || (role !== 'admin' && role !== 'commercial')) {
      setDiscountRisk('none');
      setDiscountRiskMessage('');
      setDepositRisk('none');
      setOverallRisk('none');
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkOrderRiskOnServer({
        orderId: isCreating ? undefined : draft.id,
        products: draft.products.map((l) => ({
          quantity: l.quantity,
          salePriceHT: l.salePriceHT,
          purchasePriceHT: role === 'admin' ? l.purchasePriceHT : undefined,
          discountPercent: l.discountPercent,
        })),
        globalDiscountType: draft.globalDiscountType,
        globalDiscountValue: draft.globalDiscountValue,
        shippingFeeHT: draft.shippingFeeHT,
        installationFeeHT: draft.installationFeeHT,
        vatRate: draft.vatRate,
        planType: draft.paymentConfig?.planType ?? 'integral',
        depositMode: draft.paymentConfig?.depositMode ?? 'percent',
        depositValue: draft.paymentConfig?.depositValue ?? 30,
      }).then((res) => {
        if (cancelled || !res) return;
        setDiscountRisk(res.discountRisk);
        setDiscountRiskMessage(res.discountMessage);
        setDepositRisk(res.depositRisk);
        setOverallRisk(res.overallRisk);
        if (res.discountRisk !== 'orange') setOrangeConfirmed(false);
        if (!isCreating) onRiskLevelObserved?.(draft.id, res.overallRisk);
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    isCreating,
    draft?.id,
    draft?.products,
    draft?.globalDiscountType,
    draft?.globalDiscountValue,
    draft?.shippingFeeHT,
    draft?.installationFeeHT,
    draft?.vatRate,
    draft?.paymentConfig,
    role,
    onRiskLevelObserved,
  ]);

  if (!draft) return null;

  const client = draft.client ?? ({} as Estimation['client']);
  const products = Array.isArray(draft.products) ? draft.products : [];
  const versions = Array.isArray(draft.versions) ? draft.versions : [];

  const canSeeIdentity = hasVisibleSection(draft, role, 'clientIdentity');
  const canSeeAddress = hasVisibleSection(draft, role, 'deliveryAddress');
  const canSeeProducts = hasVisibleSection(draft, role, 'products');
  const canSeeProductPhotos = hasVisibleSection(draft, role, 'productPhotos');
  const canSeePurchasePrice = hasVisibleSection(draft, role, 'purchasePriceHT');
  const canSeeLeadTimes = hasVisibleSection(draft, role, 'leadTimes');
  const canSeeSitePhoto = hasVisibleSection(draft, role, 'sitePhoto');
  const canSeeInstructions = hasVisibleSection(draft, role, 'supplierInstructions');
  const grantedCount = countGrantedSections(draft, role);

  const totals = safeComputeTotals(draft);
  const assignedSupplier = suppliers.find((s) => s.id === draft.supplierId);
  const assignedForwarder = draft.forwarderId ? getForwarderById(draft.forwarderId) : undefined;
  const countdown =
    !isExternal && draft.mode === 'location' ? formatRentalCountdown(draft.rentalPeriod, nowMs) : null;
  const paymentSummary = !isExternal ? computePaymentSummary(draft) : null;
  const paidEnoughToValidate = paymentSummary
    ? isPaidEnoughToProcess(draft, paymentSummary)
    : false;
  const validity =
    !isExternal && !draft.orderNumber && !isCreating
      ? formatValidityCountdown(draft.expiresAt, nowMs)
      : null;
  const leadTime = draft.leadTime;
  const previewStartYmd = leadTime?.startDate || toYmd(new Date());
  const previewSupplierDays = typeof leadTime?.supplierLeadDays === 'number' ? leadTime.supplierLeadDays : 0;
  const previewInternalDays = typeof leadTime?.internalLeadDays === 'number' ? leadTime.internalLeadDays : 0;
  const previewTotalDays = previewSupplierDays + (draft.directDelivery ? 0 : previewInternalDays);
  const previewAnnouncedYmd = leadTime
    ? leadTime.recalculatedClientDate ||
      leadTime.initialPromisedDate ||
      leadTime.expectedReceiptDate ||
      addDays(previewStartYmd, previewTotalDays, leadTime.calendarMode || 'ouvrables')
    : '';

  const updateClient = <K extends keyof Estimation['client']>(
    key: K,
    value: Estimation['client'][K],
  ) => {
    setDraft((prev) => (prev ? {...prev, client: {...prev.client, [key]: value}} : prev));
    if (key === 'email') {
      const nextEmail = normalizeVerificationEmail(value);
      setEmailVerifyState((prev) => {
        if (!prev.email || prev.email === nextEmail) return prev;
        return {
          sending: false,
          error: '',
          awaiting: false,
          verifiedAutomatically: false,
          copiedKey: null,
        };
      });
    } else if (key === 'emailVerified' && value === true) {
      setEmailVerifyState((prev) => (prev.awaiting ? {...prev, awaiting: false} : prev));
    }
  };

  const handleSendEmailVerification = async () => {
    if (!draft || readOnly || isExternal) return;
    const normalizedEmail = normalizeVerificationEmail(draft.client.email);
    if (!isPlausibleEmail(normalizedEmail)) {
      setEmailVerifyState((prev) => ({
        ...prev,
        error: 'Saisissez une adresse e-mail valide avant d’envoyer le lien.',
      }));
      return;
    }
    setEmailVerifyState((prev) => ({
      ...prev,
      sending: true,
      error: '',
      copiedKey: null,
    }));
    try {
      const res = await sendClientEmailVerificationLink({
        email: normalizedEmail,
        name: draft.client.name,
        company: draft.client.company,
        phone: draft.client.phone,
        address: draft.client.address,
        billingAddress: draft.client.sameBillingAsShipping
          ? draft.client.address
          : draft.client.billingAddress,
        sameBillingAsShipping: draft.client.sameBillingAsShipping !== false,
        validityDays: settings.defaultValidityDays,
        estimationId: draft.id,
        estimationNumber: draft.number,
      });
      setDraft((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          customerId: res.customer.id || prev.customerId,
          client: {
            ...prev.client,
            email: normalizedEmail,
            emailVerified: res.alreadyVerified ? true : Boolean(prev.client.emailVerified),
          },
        };
      });
      onCustomerEnsured?.(res.customer, res.customerCreated);
      setEmailVerifyState({
        customerId: res.customer.id,
        email: normalizedEmail,
        customerCreated: res.customerCreated,
        deliveryMode: res.deliveryMode,
        verificationUrl: res.verificationUrl,
        portalUrl: res.portalUrl,
        sending: false,
        error: '',
        awaiting: !res.alreadyVerified && !draft.client.emailVerified,
        verifiedAutomatically: false,
        copiedKey: null,
      });
    } catch (err) {
      setEmailVerifyState((prev) => ({
        ...prev,
        sending: false,
        error:
          err instanceof Error
            ? err.message
            : 'Impossible de créer le lien de vérification e-mail.',
      }));
    }
  };

  const handleCopyVerifyUrl = (url: string, label: string, key: 'verify' | 'portal') => {
    if (onCopyLink) {
      onCopyLink(url, label);
    } else if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).catch(() => {
        // Ignore clipboard denial in restricted iframes
      });
    }
    setEmailVerifyState((prev) => ({...prev, copiedKey: key}));
    window.setTimeout(() => {
      setEmailVerifyState((prev) => (prev.copiedKey === key ? {...prev, copiedKey: null} : prev));
    }, 2000);
  };

  const updateLine = (lineId: string, patch: Partial<ProductLine>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            products: prev.products.map((l) => (l.id === lineId ? {...l, ...patch} : l)),
          }
        : prev,
    );
  };

  const addCatalogLine = () => {
    if (!catalogPathComplete || !selectedCatalogRef) return;
    const tpl = filteredCatalog.find((p) => p.reference === selectedCatalogRef);
    if (!tpl) return;
    const chosenShape =
      tpl.category === 'dalle' && catalogFilter.shape ? catalogFilter.shape : undefined;
    const chosenEnvironment =
      tpl.category === 'dalle' && catalogFilter.environment
        ? catalogFilter.environment
        : undefined;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            products: [
              ...prev.products,
              {
                id: makeId('pl'),
                reference: tpl.reference,
                name: tpl.name,
                specs: tpl.specs,
                category: tpl.category,
                widthMm: tpl.widthMm,
                heightMm: tpl.heightMm,
                purchasePriceHT: tpl.purchasePriceHT,
                salePriceHT: tpl.salePriceHT,
                imageUrl: tpl.imageUrl,
                quantity: tpl.category === 'dalle' ? 4 : 1,
                discountPercent: 0,
                ...(chosenShape ? {screenShape: chosenShape} : {}),
                ...(chosenEnvironment ? {environment: chosenEnvironment} : {}),
              },
            ],
          }
        : prev,
    );
    // Reset cascading filter completely after each addition so choices never leak onto the next line.
    setCatalogFilter(EMPTY_CATALOG_FILTER);
    setSelectedCatalogRef('');
  };

  const addCustomLine = () => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            products: [
              ...prev.products,
              {
                id: makeId('pl'),
                reference: 'REF-PERSO',
                name: 'Prestation ou accessoire personnalisé',
                specs: '',
                category: 'accessoire',
                quantity: 1,
                purchasePriceHT: 0,
                salePriceHT: 0,
                discountPercent: 0,
              },
            ],
          }
        : prev,
    );
  };

  const removeLine = (lineId: string) => {
    setDraft((prev) =>
      prev ? {...prev, products: prev.products.filter((l) => l.id !== lineId)} : prev,
    );
  };

  const handleModeChange = (nextMode: EstimationMode) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const now = new Date();
      return {
        ...prev,
        mode: nextMode,
        rentalPeriod:
          nextMode === 'location'
            ? prev.rentalPeriod ?? {
                startDate: toYmd(new Date(now.getTime() + 2 * 86400000)),
                startTime: '08:00',
                endDate: toYmd(new Date(now.getTime() + 4 * 86400000)),
                endTime: '18:00',
                eventLocation: '',
              }
            : undefined,
      };
    });
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      if (!url) return;
      setImgError(false);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              attachment: {
                url,
                fileName: file.name,
                caption: prev.attachment?.caption || 'Photo du site importée',
              },
            }
          : prev,
      );
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const validateDraft = (): boolean => {
    if (!draft.client.name.trim() && !draft.client.company.trim()) {
      setValidationError('Renseignez au moins le nom du client ou le nom de l’entreprise.');
      return false;
    }
    if (draft.products.length === 0) {
      setValidationError('Ajoutez au moins une ligne produit ou dalle LED.');
      return false;
    }
    setValidationError('');
    return true;
  };

  const handleSaveOnly = () => {
    if (!validateDraft()) return;
    onSave(draft, isCreating);
    onClose();
  };

  const handleSaveAndValidate = () => {
    if (draft.status === 'en_attente' && (isCreating || !paidEnoughToValidate)) {
      setValidationError(
        'Le client doit régler le paiement (intégral ou acompte) avant de passer ce dossier en Traité.',
      );
      window.requestAnimationFrame(() => {
        errorBannerRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      });
      return;
    }
    if (!validateDraft()) return;
    const saved = onSave(draft, isCreating);
    onValidateAndClose(saved);
  };

  const handleSaveAndMarkRented = () => {
    if (!validateDraft()) return;
    const saved = onSave(draft, isCreating);
    onMarkRentedAndClose(saved);
  };

  const handleSaveAndTransmit = () => {
    if (role !== 'admin') {
      onOpenTransmit(draft);
      return;
    }
    if (!validateDraft()) return;
    const saved = onSave(draft, isCreating);
    onClose();
    onOpenTransmit(saved);
  };

  const handleSaveAndPayment = () => {
    if (!validateDraft() || !onOpenPayment) return;
    const saved = onSave(draft, isCreating);
    onClose();
    onOpenPayment(saved);
  };

  const handleSaveAndSendVersion = () => {
    if (!validateDraft() || !onSendVersionToClient) return;
    const saved = onSave(draft, isCreating);
    onSendVersionToClient(saved);
    onClose();
  };

  const handleExtendLocal = (days: number) => {
    if (!onExtendValidity || isCreating) return;
    const baseMs = Math.max(Date.now(), new Date(draft.expiresAt).getTime() || Date.now());
    const nextIso = new Date(baseMs + days * 86400000).toISOString();
    setDraft((prev) => (prev ? {...prev, expiresAt: nextIso} : prev));
    onExtendValidity(draft.id, days);
  };

  const canResetValidity =
    !draft.orderNumber &&
    !readOnly &&
    !isCreating &&
    Boolean(onResetValidity) &&
    isValidityModified(draft.expiresAt, draft.createdAt, settings.defaultValidityDays, nowMs);

  const handleResetValidityLocal = () => {
    if (!onResetValidity || isCreating) return;
    const nextIso = computeResetValidityIso(draft.createdAt, settings.defaultValidityDays, nowMs);
    setDraft((prev) => (prev ? {...prev, expiresAt: nextIso} : prev));
    onResetValidity(draft.id);
  };

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={
        isCreating
          ? `Nouveau devis — ${draft.number}`
          : (shouldShowOrderNumber(draft.status) && draft.orderNumber) || isOrderStatus(draft.status)
            ? `Commande ${getDisplayPrimaryRef(draft)}`
            : `Dossier ${draft.number}`
      }
      subtitle={
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
          {(() => {
            const headerStatus = isSupplier
              ? (getSupplierEffectiveStatus(draft) ?? draft.status)
              : isForwarder
                ? (getForwarderEffectiveStatus(draft) ?? draft.status)
                : draft.status;
            return (
              <span className={`font-medium ${STATUS_TEXT_CLASSES[headerStatus]}`}>
                {getDisplayStatusLabel(headerStatus, role)}
              </span>
            );
          })()}
          {!isExternal && getDisplaySecondaryEstRef(draft) && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{getDisplaySecondaryEstRef(draft)}</span>
            </>
          )}
          {!isExternal && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[var(--ink-soft)]">v{draft.currentVersion}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{draft.mode === 'vente' ? 'Vente' : 'Location'}</span>
          {!isExternal && draft.channel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{CHANNEL_LABELS[draft.channel]}</span>
            </>
          )}
          {!isExternal && customer && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={
                  customer.accessStatus === 'active'
                    ? 'font-medium text-emerald-700 dark:text-[#4fdc9f]'
                    : customer.accessStatus === 'disabled'
                      ? 'text-rose-700 dark:text-[#ff7a8a]'
                      : 'text-amber-700 dark:text-[#f3ad66]'
                }
              >
                {CUSTOMER_ACCESS_LABELS[customer.accessStatus]}
              </span>
            </>
          )}
          {!isCreating && draft.createdAt && (
            <>
              <span aria-hidden="true">·</span>
              <span>Créé le {formatDateTime(draft.createdAt)}</span>
            </>
          )}
          {assignedSupplier && !isExternal && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--ink-soft)]">{assignedSupplier.name}</span>
            </>
          )}
          {assignedForwarder && isInternal && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-sky-700 dark:text-[#6ecbff]">
                {assignedForwarder.name}
              </span>
            </>
          )}
        </div>
      }
      size="xl"
      allowFullscreen
      headerExtra={
        canViewChecklist ? (
          <button
            type="button"
            onClick={() => setQuestionsOpen((v) => !v)}
            aria-pressed={questionsOpen}
            title="Ouvrir ou fermer le volet Questions à poser"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              questionsOpen
                ? 'border-orange-500/70 bg-orange-500/20 text-orange-400'
                : 'border-[var(--line)] bg-white/[0.03] text-[var(--ink-soft)] hover:border-orange-500/45 hover:bg-orange-500/10 hover:text-[var(--ink)]'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
            <span className="hidden sm:inline">Questions à poser</span>
            <span className="sm:hidden">Questions</span>
          </button>
        ) : undefined
      }
      sidePanelLabel="Questions à poser"
      sidePanelOpen={canViewChecklist && questionsOpen}
      onSidePanelClose={() => setQuestionsOpen(false)}
      sidePanel={
        canViewChecklist ? (
          <QuestionsDrawerPanel
            dossierNumber={draft.number}
            dossierMode={draft.mode}
            clientCompany={draft.client.company || draft.client.name || ''}
            clientContact={draft.client.name || undefined}
            clientEmail={draft.client.email || undefined}
            clientPhone={draft.client.phone || undefined}
            checklist={draft.checklist}
            isAdmin={isChecklistAdmin}
            readOnly={readOnly}
            onChangeChecklist={(nextChecklist) =>
              setDraft((prev) => (prev ? {...prev, checklist: nextChecklist} : prev))
            }
            onClose={() => setQuestionsOpen(false)}
          />
        ) : undefined
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isForwarder ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              {draft.deliveredAt ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-[#4fdc9f]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Livré le {formatDateTime(draft.deliveredAt)}
                </span>
              ) : draft.pickedUpAt ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-[#6ecbff]">
                  <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Récupéré le {formatDateTime(draft.pickedUpAt)}
                </span>
              ) : (
                <span>Fiche en lecture seule</span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onExportPdf(draft)}
                className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" />
                {isSupplier
                  ? lang === 'zh'
                    ? '备货单 PDF'
                    : lang === 'en'
                      ? 'Prep sheet PDF'
                      : 'Bon de préparation PDF'
                  : lang === 'zh'
                    ? '下载 PDF'
                    : lang === 'en'
                      ? 'Download PDF'
                      : 'Télécharger PDF'}
              </button>
              {!isExternal && (
                <button
                  type="button"
                  onClick={() => setSendPdfOpen(true)}
                  disabled={draft.status === 'corbeille'}
                  title={
                    draft.client?.email?.trim()
                      ? `Envoyer le PDF à ${draft.client.email.trim()}`
                      : 'Envoyer le PDF par e-mail au client'
                  }
                  className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  {lang === 'zh'
                    ? '邮件发送 PDF'
                    : lang === 'en'
                      ? 'Send by email'
                      : 'Envoyer par e-mail'}
                </button>
              )}
            </div>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="obs-btn rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap"
            >
              {readOnly ? tl('Fermer') : tl('Annuler')}
            </button>

            {isForwarder && !draft.pickedUpAt && !draft.deliveredAt && onForwarderPickup && (
              <button
                type="button"
                onClick={() => onForwarderPickup(draft)}
                className="obs-btn-primary rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Récupéré chez l’usine
              </button>
            )}

            {isForwarder && draft.pickedUpAt && !draft.deliveredAt && onForwarderDeliver && (() => {
              const trackingReady = hasForwarderTrackingReady(draft, {
                requireShippedDate: true,
                requireDeliveryDate: true,
              });
              return (
                <button
                  type="button"
                  disabled={!trackingReady}
                  title={
                    trackingReady
                      ? 'Livré à l’entrepôt'
                      : 'Ajoutez un numéro de suivi et une date de livraison avant de livrer à l’entrepôt'
                  }
                  onClick={() => {
                    if (trackingReady) onForwarderDeliver(draft);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-emerald-600 dark:bg-[#4fdc9f] dark:text-[#08120d] dark:hover:bg-[#6ae5b0] dark:disabled:hover:bg-[#4fdc9f] whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Livré
                </button>
              );
            })()}

            {isSupplier &&
              draft.status === 'fournisseur' &&
              !draft.supplierReadyAt &&
              !draft.pickedUpAt &&
              onSupplierMarkReady && (() => {
                const hasConfirmedDelay =
                  typeof draft.supplierExpectedDays === 'number' && draft.supplierExpectedDays >= 1;
                return (
                  <span
                    title={
                      hasConfirmedDelay
                        ? 'Marquer la commande prête à être livrée'
                        : 'Renseignez et confirmez d’abord le délai de préparation'
                    }
                    className="inline-flex"
                  >
                    <button
                      type="button"
                      disabled={!hasConfirmedDelay}
                      onClick={() => {
                        if (hasConfirmedDelay) onSupplierMarkReady(draft);
                      }}
                      className="obs-btn-primary rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {tl('Prête à être livrée')}
                    </button>
                  </span>
                );
              })()}

            {(role === 'admin' || role === 'commercial') &&
              !isCreating &&
              draft.mode === 'vente' &&
              isTransmittedOrderStatus(draft.status) &&
              onOpenPermissions && (
                <button
                  type="button"
                  onClick={() => onOpenPermissions(draft)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-blue-600/10 px-3.5 py-2 text-xs font-medium text-blue-800 ring-1 ring-blue-600/25 transition-colors hover:bg-blue-600/18 dark:bg-[#84a9ff]/14 dark:text-[#adc5ff] dark:ring-[#84a9ff]/30 dark:hover:bg-[#84a9ff]/22 whitespace-nowrap"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {tl('Permissions & partage')}
                </button>
              )}

            {!readOnly &&
              !isCreating &&
              canManagePayments(role) &&
              onOpenPayment &&
              draft.status !== 'corbeille' && (
                <button
                  type="button"
                  onClick={handleSaveAndPayment}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/12 px-3.5 py-2 text-xs font-medium text-emerald-800 ring-1 ring-emerald-600/30 transition-colors hover:bg-emerald-600/20 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7] dark:ring-[#4fdc9f]/35 dark:hover:bg-[#4fdc9f]/25 whitespace-nowrap"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {tl('Paiement & facture')}
                </button>
              )}

            {!readOnly && canManagePayments(role) && draft.status === 'en_attente' && (
              <span
                title={
                  isCreating || !paidEnoughToValidate
                    ? 'Paiement client validé requis avant de passer en Traité'
                    : 'Prendre en charge et passer en Traité'
                }
                className="inline-flex"
              >
                <button
                  type="button"
                  disabled={isCreating || !paidEnoughToValidate}
                  aria-disabled={isCreating || !paidEnoughToValidate}
                  onClick={handleSaveAndValidate}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/12 px-3.5 py-2 text-xs font-medium text-emerald-800 ring-1 ring-emerald-600/30 transition-colors hover:bg-emerald-600/20 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7] dark:ring-[#4fdc9f]/35 dark:hover:bg-[#4fdc9f]/25 whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  Valider (Traité)
                </button>
              </span>
            )}

            {!readOnly &&
              canManagePayments(role) &&
              draft.mode === 'vente' &&
              (draft.status === 'traite' || draft.status === 'retourne') && (
                <button
                  type="button"
                  title="Choisir les destinataires et les permissions avant envoi"
                  onClick={handleSaveAndTransmit}
                  className="inline-flex items-center gap-1.5 rounded-full bg-blue-600/12 px-3.5 py-2 text-xs font-medium text-blue-800 ring-1 ring-blue-600/30 transition-colors hover:bg-blue-600/20 dark:bg-[#84a9ff]/15 dark:text-[#adc5ff] dark:ring-[#84a9ff]/35 dark:hover:bg-[#84a9ff]/25 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  Transmettre au fournisseur
                </button>
              )}

            {!readOnly && draft.mode === 'location' && draft.status === 'traite' && (
              <button
                type="button"
                onClick={handleSaveAndMarkRented}
                className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/12 px-3.5 py-2 text-xs font-medium text-violet-800 ring-1 ring-violet-600/30 transition-colors hover:bg-violet-600/20 dark:bg-[#b99aff]/15 dark:text-[#d4c2ff] dark:ring-[#b99aff]/35 dark:hover:bg-[#b99aff]/25 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                Passer en Loué
              </button>
            )}

            {!readOnly &&
            role === 'commercial' &&
            discountRisk === 'red' &&
            draft.adminApproval?.status !== 'approved' ? (
              <button
                type="button"
                onClick={() => {
                  if (!validateDraft()) return;
                  const saved = onSave(draft, isCreating);
                  onRequestRiskApproval?.(
                    saved,
                    depositRisk === 'red' ? 'les_deux' : 'remise',
                    'red',
                  );
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-600/45 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-500/22 dark:border-[#ff7a8a]/50 dark:bg-[#ff7a8a]/18 dark:text-[#ffb3bc] whitespace-nowrap"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Demander la validation admin
              </button>
            ) : (
              <>
                {!readOnly && role === 'commercial' && discountRisk === 'orange' && (
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:border-[#f3ad66]/45 dark:bg-[#f3ad66]/12 dark:text-[#f7c894]">
                    <input
                      type="checkbox"
                      checked={orangeConfirmed}
                      onChange={(e) => setOrangeConfirmed(e.target.checked)}
                      className="accent-amber-600"
                    />
                    Je confirme cette remise
                  </label>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    disabled={role === 'commercial' && discountRisk === 'orange' && !orangeConfirmed}
                    onClick={handleSaveOnly}
                    className="obs-btn-primary rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {isCreating ? tl('Créer le dossier') : tl('Enregistrer')}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {validationError && (
          <div
            ref={errorBannerRef}
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-[#ff7a8a]/30 dark:bg-[#ff7a8a]/12 dark:text-[#ffb3bc]"
          >
            {validationError}
          </div>
        )}

        {draft.status === 'retourne' && draft.returnReason && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-[#ff7a8a]/25 dark:bg-[#ff7a8a]/10 dark:text-[#ffb3bc]">
            <p className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
              Dossier retourné par le fournisseur
            </p>
            <p className="mt-1 leading-relaxed">{draft.returnReason}</p>
          </div>
        )}

        {isExternal && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--line)] bg-slate-900/[0.03] px-4 py-2.5 text-xs text-[var(--ink-soft)] dark:bg-white/[0.03]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <p className="leading-relaxed">
              <span className="font-semibold text-[var(--ink)]">
                Vue filtrée côté serveur — {grantedCount} / {SHAREABLE_SECTIONS.length} section
                {grantedCount > 1 ? 's' : ''} autorisée{grantedCount > 1 ? 's' : ''} par
                l’administrateur.
              </span>{' '}
              {isForwarder
                ? 'Lecture seule — utilisez uniquement « Récupéré chez l’usine » puis « Livré » pour confirmer l’avancement.'
                : 'Les données non autorisées ne sont pas transmises par le serveur.'}
            </p>
          </div>
        )}

        {isSupplier && draft.status === 'fournisseur' && !draft.supplierReadyAt && !draft.pickedUpAt && onSupplierSetPrepDays && (() => {
          const parsedDays = Math.round(Number(supplierPrepDaysDraft));
          const plannedDays =
            draft.supplierPlannedLeadDays ??
            (draft.leadTime?.supplierLeadDays > 0
              ? draft.leadTime.supplierLeadDays
              : settings.defaultSupplierLeadDays ?? 10);
          const histStats =
            typeof draft.supplierHistoryAvgDays === 'number' &&
            typeof draft.supplierHistorySampleCount === 'number' &&
            draft.supplierHistorySampleCount > 0
              ? {avgDays: draft.supplierHistoryAvgDays, sampleCount: draft.supplierHistorySampleCount}
              : null;
          const delayCheck =
            Number.isFinite(parsedDays) && parsedDays >= 1
              ? evaluateSupplierDelayCheck(parsedDays, plannedDays, histStats)
              : null;
          const reasonMissing = Boolean(delayCheck?.requiresReason) && !supplierDelayReason.trim();
          const hasConfirmed =
            typeof draft.supplierExpectedDays === 'number' && draft.supplierExpectedDays >= 1;
          return (
            <div className="space-y-3 rounded-2xl border border-amber-500/35 bg-amber-500/[0.06] px-4 py-3.5 text-xs dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[var(--ink)]">
                    {lang === 'zh'
                      ? '此订单预计多少天可以备妥？'
                      : lang === 'en'
                        ? 'In how many days will this order be ready?'
                        : 'En combien de jours cette commande sera-t-elle prête ?'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                    {hasConfirmed
                      ? lang === 'zh'
                        ? `已确认备货期：${draft.supplierExpectedDays} 天${
                            draft.supplierExpectedReadyAt
                              ? `（预计 ${draft.supplierExpectedReadyAt.slice(0, 10)}）`
                              : ''
                          }。管理员可见。`
                        : lang === 'en'
                          ? `Confirmed lead time: ${draft.supplierExpectedDays} day(s)${
                              draft.supplierExpectedReadyAt
                                ? ` (due ${draft.supplierExpectedReadyAt.slice(0, 10)})`
                                : ''
                            }. Visible to admin.`
                          : `Délai confirmé : ${draft.supplierExpectedDays} jour(s)${
                              draft.supplierExpectedReadyAt
                                ? ` (échéance le ${formatDateLongFr(draft.supplierExpectedReadyAt.slice(0, 10))})`
                                : ''
                            }. Visible par l’administrateur.`
                      : lang === 'zh'
                        ? '您可以自由查阅下方订单详情，确认备货期后即可启用“待发货”。'
                        : lang === 'en'
                          ? 'You can freely review the file below, then confirm the lead time to enable “Ready for delivery”.'
                          : 'Vous pouvez consulter librement la fiche ci-dessous, puis confirmer le délai pour activer « Prête à être livrée ».'}
                  </p>
                </div>
                {!hasConfirmed && (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:bg-[#f3ad66]/20 dark:text-[#f7c894]">
                    {tl('Délai à renseigner')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="drawer-supplier-prep-days"
                    className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                  >
                    Nombre de jours
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="drawer-supplier-prep-days"
                      type="number"
                      min={1}
                      max={180}
                      value={supplierPrepDaysDraft}
                      onChange={(e) => setSupplierPrepDaysDraft(e.target.value)}
                      className="obs-input h-9 w-full rounded-xl px-3 font-mono text-xs tabular-nums"
                    />
                    <span className="shrink-0 text-[var(--muted)]">j</span>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="drawer-supplier-prep-date"
                    className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                  >
                    Ou choisir une date
                  </label>
                  <input
                    id="drawer-supplier-prep-date"
                    type="date"
                    min={toYmd(new Date())}
                    value={(() => {
                      const d = Math.max(1, Math.min(180, Number.parseInt(supplierPrepDaysDraft, 10) || 1));
                      const dt = new Date();
                      dt.setDate(dt.getDate() + d);
                      return toYmd(dt);
                    })()}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const target = new Date(`${val}T12:00:00`);
                      const today = new Date(`${toYmd(new Date())}T12:00:00`);
                      const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000);
                      setSupplierPrepDaysDraft(String(Math.max(1, Math.min(180, diff))));
                    }}
                    className="obs-input h-9 w-full rounded-xl px-3 font-mono text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={
                      supplierPrepSaving ||
                      !Number.isFinite(parsedDays) ||
                      parsedDays < 1 ||
                      parsedDays > 180 ||
                      reasonMissing
                    }
                    onClick={() => {
                      if (supplierPrepSaving || reasonMissing || !Number.isFinite(parsedDays)) return;
                      setSupplierPrepSaving(true);
                      void onSupplierSetPrepDays(
                        draft,
                        Math.max(1, Math.min(180, parsedDays)),
                        delayCheck?.requiresReason ? supplierDelayReason.trim() : undefined,
                      ).finally(() => {
                        setSupplierPrepSaving(false);
                        setSupplierDelayReason('');
                      });
                    }}
                    className="obs-btn-primary h-9 w-full rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {supplierPrepSaving ? tl('Enregistrement…') : tl('Confirmer le délai')}
                  </button>
                </div>
              </div>
              {delayCheck?.requiresReason && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/[0.08] px-3 py-2.5 text-[11.5px] text-rose-900 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/12 dark:text-[#ffc2ca]"
                >
                  <p className="font-semibold">{delayCheck.message}</p>
                  <div>
                    <label
                      htmlFor="drawer-supplier-delay-reason"
                      className="mb-1 block text-[11px] font-medium"
                    >
                      Expliquez pourquoi (obligatoire) *
                    </label>
                    <textarea
                      id="drawer-supplier-delay-reason"
                      rows={2}
                      value={supplierDelayReason}
                      onChange={(e) => setSupplierDelayReason(e.target.value)}
                      placeholder="Saisissez la cause du retard ou de l’écart par rapport au délai habituel…"
                      className="obs-input w-full rounded-lg px-2.5 py-1.5 text-xs text-[var(--ink)]"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {isExternal && grantedCount === 0 && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-[var(--line-strong)] bg-white/50 px-4 py-6 text-xs text-[var(--muted)] dark:bg-white/[0.015]">
            <Lock className="h-4 w-4 shrink-0 text-[var(--faint)]" aria-hidden="true" />
            <span>
              Aucune section de cette fiche commande n’a encore été autorisée par l’administrateur.
            </span>
          </div>
        )}

        {!isExternal && !isCreating && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs ${
              paymentSummary?.derivedStatus === 'paye'
                ? 'border-emerald-600/25 bg-emerald-500/[0.05] dark:border-emerald-400/25 dark:bg-emerald-400/[0.06]'
                : 'border-[var(--line)] bg-white/75 dark:bg-white/[0.02]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono font-medium text-[var(--ink)]">
                  Version v{draft.currentVersion}
                </span>
                {draft.lastSentVersion && (
                  <span className="text-[var(--muted)]">
                    · v{draft.lastSentVersion} envoyée
                    {draft.lastSentAt ? ` le ${formatDateTime(draft.lastSentAt)}` : ''}
                  </span>
                )}
                {paymentSummary && (
                  <>
                    <span aria-hidden="true" className="text-[var(--faint)]">
                      ·
                    </span>
                    {paymentSummary.derivedStatus === 'non_demande' ? (
                      <span
                        className={`font-medium ${PAYMENT_STATUS_TEXT_CLASSES[paymentSummary.derivedStatus]}`}
                      >
                        {PAYMENT_STATUS_LABELS[paymentSummary.derivedStatus]}
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_BADGE_CLASSES[paymentSummary.derivedStatus]}`}
                      >
                        {PAYMENT_STATUS_LABELS[paymentSummary.derivedStatus]}
                      </span>
                    )}
                  </>
                )}
                {validity && (
                  <>
                    <span aria-hidden="true" className="text-[var(--faint)]">
                      ·
                    </span>
                    <span
                      className={
                        validity.tone === 'expired'
                          ? 'font-medium text-rose-700 dark:text-[#ff7a8a]'
                          : validity.tone === 'soon'
                            ? 'font-medium text-amber-700 dark:text-[#f3ad66]'
                            : 'text-[var(--muted)]'
                      }
                    >
                      {validity.label}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {versions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowVersions((v) => !v)}
                    className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium whitespace-nowrap"
                  >
                    <History className="h-3 w-3" />
                    Versions ({versions.length})
                  </button>
                )}
                {!draft.orderNumber && !readOnly && onExtendValidity && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleExtendLocal(15)}
                      className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium whitespace-nowrap"
                    >
                      <CalendarPlus className="h-3 w-3" />
                      +15 j
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExtendLocal(30)}
                      className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium whitespace-nowrap"
                    >
                      +30 j
                    </button>
                    {canResetValidity && (
                      <button
                        type="button"
                        onClick={handleResetValidityLocal}
                        title={`Remettre la validité par défaut (${settings.defaultValidityDays} j)`}
                        className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Réinitialiser
                      </button>
                    )}
                  </>
                )}
                {!draft.orderNumber &&
                  !readOnly &&
                  onSendVersionToClient &&
                  draft.status !== 'corbeille' && (
                    <button
                      type="button"
                      onClick={handleSaveAndSendVersion}
                      className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium text-[var(--accent)] whitespace-nowrap"
                    >
                      <MailCheck className="h-3 w-3" />
                      Envoyer au client
                    </button>
                  )}
              </div>
            </div>

            {showVersions && versions.length > 0 && (
              <div className="mt-3 divide-y divide-[var(--line)] border-t border-[var(--line)] pt-2">
                {versions
                  .slice()
                  .sort((a, b) => b.version - a.version)
                  .map((v) => (
                    <div
                      key={v.version}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-[var(--ink)]">
                          v{v.version}
                        </span>
                        <span className="ml-2 inline-flex items-center gap-1 text-[var(--muted)]">
                          <span>{formatDateTime(v.createdAt)} ·</span>
                          <UserAvatar name={v.authorName} size="xs" />
                          <span className="font-medium text-[var(--ink-soft)]">{v.authorName}</span>
                        </span>
                        {v.sentAt && (
                          <span className="ml-2 font-medium text-emerald-700 dark:text-[#4fdc9f]">
                            Envoyée au client
                          </span>
                        )}
                        {v.note && <p className="mt-0.5 text-[var(--muted)]">{v.note}</p>}
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="font-medium text-[var(--ink)]">
                          {formatCurrency(v.totalTTC)} TTC
                        </div>
                        {v.announcedDeliveryDate && (
                          <div className="text-[10.5px] text-[var(--muted)]">
                            Date annoncée : {formatDateLongFr(v.announcedDeliveryDate)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Type & channel when creating */}
        {isCreating && (
          <DrawerSectionCard
            tone="slate"
            icon={SlidersHorizontal}
            title="Paramètres du dossier"
            subtitle="Mode commercial et canal d’origine"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-medium text-[var(--ink-soft)]">Type de dossier</p>
                <div className="obs-well inline-flex rounded-full p-1">
                  {(['vente', 'location'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleModeChange(m)}
                      className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        draft.mode === m
                          ? 'obs-thumb text-[var(--ink)]'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {m === 'vente' ? 'Vente' : 'Location'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="draft-channel"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-soft)]"
                >
                  Canal d’origine
                </label>
                <select
                  id="draft-channel"
                  value={draft.channel}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? {...prev, channel: e.target.value as OriginChannel} : prev,
                    )
                  }
                  className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                >
                  <option value="manuel">Manuel</option>
                  <option value="configurateur">Configurateur guidé</option>
                  <option value="robot">Robot</option>
                  <option value="boutique">Boutique en ligne</option>
                </select>
              </div>
            </div>
          </DrawerSectionCard>
        )}

        {/* Client information */}
        {(!isExternal || canSeeIdentity || canSeeAddress) && (
          <DrawerSectionCard
            tone="sky"
            icon={isExternal && !canSeeIdentity ? Building2 : User}
            title={isExternal ? 'Destinataire et livraison' : 'Informations client & assignation'}
            subtitle={
              isExternal
                ? 'Uniquement les champs autorisés par l’administrateur'
                : 'Coordonnées, adresses et commercial en charge du dossier'
            }
            right={
              !isExternal && customer ? (
                <span
                  className={
                    customer.accessStatus === 'active'
                      ? 'font-medium text-emerald-700 dark:text-[#4fdc9f]'
                      : customer.accessStatus === 'disabled'
                        ? 'font-medium text-rose-700 dark:text-[#ff7a8a]'
                        : 'font-medium text-amber-700 dark:text-[#f3ad66]'
                  }
                >
                  {CUSTOMER_ACCESS_LABELS[customer.accessStatus]}
                </span>
              ) : undefined
            }
          >
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {(!isExternal || canSeeIdentity) && (
                <>
                  <div>
                    <label
                      htmlFor="c-name"
                      className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                    >
                      Nom et prénom
                    </label>
                    <input
                      id="c-name"
                      type="text"
                      disabled={readOnly}
                      value={client.name ?? ''}
                      onChange={(e) => updateClient('name', e.target.value)}
                      placeholder="Ex. Claire Vasseur"
                      className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="c-company"
                      className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                    >
                      Entreprise / Organisation
                    </label>
                    <input
                      id="c-company"
                      type="text"
                      disabled={readOnly}
                      value={client.company ?? ''}
                      onChange={(e) => updateClient('company', e.target.value)}
                      placeholder="Ex. Maison Étoile Paris"
                      className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="c-phone"
                      className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                    >
                      Téléphone
                    </label>
                    <input
                      id="c-phone"
                      type="tel"
                      disabled={readOnly}
                      value={client.phone ?? ''}
                      onChange={(e) => updateClient('phone', e.target.value)}
                      placeholder="+33 6 00 00 00 00"
                      className="obs-input h-9 w-full rounded-xl px-3 text-sm tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="c-email" className="text-xs font-medium text-[var(--ink-soft)]">
                        E-mail
                      </label>
                      {!readOnly && (
                        <label
                          className={`inline-flex cursor-pointer items-center gap-1.5 text-[11px] transition-colors ${
                            client.emailVerified
                              ? 'font-medium text-emerald-700 dark:text-emerald-400'
                              : 'text-[var(--muted)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(client.emailVerified)}
                            onChange={(e) => updateClient('emailVerified', e.target.checked)}
                            className="obs-check obs-check--valid"
                          />
                          Vérifié
                        </label>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                      <input
                        id="c-email"
                        type="email"
                        disabled={readOnly}
                        value={client.email ?? ''}
                        onChange={(e) => updateClient('email', e.target.value)}
                        placeholder="contact@entreprise.fr"
                        className="obs-input h-9 min-w-0 flex-1 rounded-xl px-3 text-sm"
                      />
                      {!readOnly && !isExternal && (
                        <button
                          type="button"
                          onClick={() => void handleSendEmailVerification()}
                          disabled={emailVerifyState.sending || !isPlausibleEmail(client.email)}
                          title="Créer ou réutiliser l’espace client et envoyer un lien de vérification e-mail"
                          className="obs-btn inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {emailVerifyState.sending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <MailCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
                          )}
                          {emailVerifyState.deliveryMode && !client.emailVerified
                            ? 'Renvoyer'
                            : 'Vérifier par e-mail'}
                        </button>
                      )}
                    </div>
                    {!readOnly && !isExternal && emailVerifyState.error && (
                      <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                        {emailVerifyState.error}
                      </p>
                    )}
                    {!readOnly &&
                      !isExternal &&
                      (() => {
                        const feedback = getEmailVerificationFeedback({
                          emailVerified: Boolean(client.emailVerified),
                          verifiedAutomatically: emailVerifyState.verifiedAutomatically,
                          deliveryMode: emailVerifyState.deliveryMode,
                          customerCreated: emailVerifyState.customerCreated,
                          email: normalizeVerificationEmail(client.email),
                        });
                        if (
                          !feedback ||
                          (!emailVerifyState.deliveryMode && !emailVerifyState.verifiedAutomatically)
                        ) {
                          return null;
                        }
                        const toneClasses =
                          feedback.tone === 'emerald'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                            : feedback.tone === 'amber'
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                              : 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-200';
                        return (
                          <div
                            data-testid="email-verify-feedback"
                            className={`mt-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${toneClasses}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold">{feedback.title}</p>
                                <p className="mt-0.5 opacity-90">{feedback.subtitle}</p>
                              </div>
                              {emailVerifyState.awaiting && !client.emailVerified && (
                                <span className="mt-0.5 inline-flex h-2 w-2 shrink-0 rounded-full bg-current opacity-80 animate-pulse" />
                              )}
                            </div>
                            {(emailVerifyState.verificationUrl || emailVerifyState.portalUrl) && (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                {emailVerifyState.verificationUrl && !client.emailVerified && (
                                  <button
                                    type="button"
                                    data-testid="copy-verify-link-btn"
                                    onClick={() =>
                                      handleCopyVerifyUrl(
                                        emailVerifyState.verificationUrl!,
                                        'Lien de vérification e-mail',
                                        'verify',
                                      )
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-current/25 bg-[var(--surface)]/80 px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--surface)]"
                                  >
                                    {emailVerifyState.copiedKey === 'verify' ? (
                                      <Check className="h-3 w-3" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    {emailVerifyState.copiedKey === 'verify'
                                      ? 'Copié'
                                      : 'Copier le lien de vérification'}
                                  </button>
                                )}
                                {emailVerifyState.portalUrl && (
                                  <button
                                    type="button"
                                    data-testid="copy-portal-link-btn"
                                    onClick={() =>
                                      handleCopyVerifyUrl(
                                        emailVerifyState.portalUrl!,
                                        'Lien d’accès client',
                                        'portal',
                                      )
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-current/25 bg-[var(--surface)]/80 px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--surface)]"
                                  >
                                    {emailVerifyState.copiedKey === 'portal' ? (
                                      <Check className="h-3 w-3" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    {emailVerifyState.copiedKey === 'portal'
                                      ? 'Copié'
                                      : 'Copier lien d’accès'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                  </div>
                </>
              )}

              {(!isExternal || canSeeAddress) && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="c-address"
                    className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                  >
                    {isExternal
                      ? `Adresse de livraison · ${
                          draft.visibleDeliveryLabel ||
                          (draft.deliveryDestination === 'client'
                            ? 'Adresse client'
                            : 'Entrepôt PixiaTech')
                        }`
                      : 'Adresse de livraison / d’installation'}
                  </label>
                  <input
                    id="c-address"
                    type="text"
                    disabled={readOnly}
                    value={
                      isExternal
                        ? (draft.visibleDeliveryAddress ?? client.address ?? '')
                        : (client.address ?? '')
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      // Auto-fill shipping & installation fees when the address enters a matching zone
                      const matched = !isExternal && !readOnly ? matchDeliveryZone(val) : null;
                      const zoneChanged =
                        matched && matched.id !== lastMatchedZoneIdRef.current;
                      if (zoneChanged && matched) {
                        lastMatchedZoneIdRef.current = matched.id;
                        setDetectedZoneLabel(matched.label);
                      } else if (!matched && lastMatchedZoneIdRef.current) {
                        lastMatchedZoneIdRef.current = null;
                        setDetectedZoneLabel(null);
                      }
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              client: {
                                ...prev.client,
                                address: val,
                                billingAddress: prev.client.sameBillingAsShipping
                                  ? val
                                  : prev.client.billingAddress,
                              },
                              ...(zoneChanged && matched
                                ? {
                                    shippingFeeHT: matched.shippingFeeHT,
                                    installationFeeHT: matched.installationFeeHT,
                                  }
                                : {}),
                            }
                          : prev,
                      );
                    }}
                    placeholder="Numéro, rue, code postal, ville"
                    className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                  />
                  {!isExternal && detectedZoneLabel && (
                    <p className="mt-1 text-[10.5px] text-[var(--muted)]">
                      Zone détectée :{' '}
                      <span className="font-medium text-[var(--ink-soft)]">
                        {detectedZoneLabel}
                      </span>{' '}
                      (frais pré-remplis, modifiables manuellement)
                    </p>
                  )}
                </div>
              )}

              {!isExternal && (
                <>
                  <div className="sm:col-span-2">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="c-billing-address"
                        className="text-xs font-medium text-[var(--ink-soft)]"
                      >
                        Adresse de facturation
                      </label>
                      {!readOnly && (
                        <label
                          className={`inline-flex cursor-pointer items-center gap-1.5 text-[11px] transition-colors ${
                            (client.sameBillingAsShipping ?? true)
                              ? 'font-medium text-emerald-700 dark:text-emerald-400'
                              : 'text-[var(--muted)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={client.sameBillingAsShipping ?? true}
                            onChange={(e) => {
                              const same = e.target.checked;
                              setDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      client: {
                                        ...prev.client,
                                        sameBillingAsShipping: same,
                                        billingAddress: same
                                          ? prev.client.address
                                          : prev.client.billingAddress || prev.client.address,
                                      },
                                    }
                                  : prev,
                              );
                            }}
                            className="obs-check obs-check--valid"
                          />
                          Identique à l’adresse de livraison
                        </label>
                      )}
                    </div>
                    <input
                      id="c-billing-address"
                      type="text"
                      disabled={readOnly || Boolean(client.sameBillingAsShipping ?? true)}
                      value={
                        client.sameBillingAsShipping ?? true
                          ? (client.address ?? '')
                          : (client.billingAddress ?? '')
                      }
                      onChange={(e) => updateClient('billingAddress', e.target.value)}
                      placeholder="Siège social ou service comptabilité"
                      className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor="c-sales-rep"
                        className="text-xs font-medium text-[var(--ink-soft)]"
                      >
                        Commercial assigné
                      </label>
                      <span className="text-[11px] text-[var(--muted)]">
                        {role === 'admin'
                          ? draft.assignedSalesName
                            ? 'Affiché en vert sur son espace'
                            : 'Non assigné — visible et traitable par tous'
                          : 'Affectation réservée à l’administrateur'}
                      </span>
                    </div>
                    {role === 'admin' && !readOnly ? (
                      <RichSelect
                        id="c-sales-rep"
                        ariaLabel="Commercial assigné"
                        value={draft.assignedSalesName}
                        onChange={(nextVal) =>
                          setDraft((prev) => (prev ? {...prev, assignedSalesName: nextVal} : prev))
                        }
                        options={salesRepOptions}
                        searchable
                        searchPlaceholder="Rechercher un commercial…"
                        mediaShape="circle"
                        mediaSize="sm"
                        dropdownMode="inline"
                        className="max-w-md"
                      />
                    ) : (
                      <div
                        id="c-sales-rep"
                        className="flex h-10 max-w-md items-center gap-2.5 rounded-xl border border-[var(--line)] bg-slate-900/[0.025] px-3 text-sm text-[var(--ink-soft)] dark:bg-white/[0.03]"
                      >
                        <AvatarThumb
                          src={
                            SALES_REP_PROFILES.find((r) => r.name === draft.assignedSalesName)
                              ?.avatarUrl
                          }
                          alt={draft.assignedSalesName || 'Non assigné'}
                          fallbackSeed={draft.assignedSalesName || 'Libre'}
                          fallbackInitials={
                            SALES_REP_PROFILES.find((r) => r.name === draft.assignedSalesName)
                              ?.initials
                          }
                          muted={!draft.assignedSalesName}
                          size="sm"
                        />
                        <span className="truncate font-medium text-[var(--ink)]">
                          {draft.assignedSalesName || 'Non assigné'}
                        </span>
                      </div>
                    )}
                  </div>

                  {isInternal &&
                    draft.mode === 'vente' &&
                    (assignedForwarder || isTransmittedOrderStatus(draft.status)) && (
                      <div className="sm:col-span-2 grid grid-cols-1 gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3 text-xs dark:bg-white/[0.025] sm:grid-cols-2">
                        <div className="flex items-center gap-2.5">
                          <Truck className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-[10.5px] font-medium text-[var(--muted)]">
                              Transitaire assigné
                            </p>
                            <p className="truncate font-semibold text-[var(--ink)]">
                              {assignedForwarder ? assignedForwarder.name : 'Aucun transitaire'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[10.5px] font-medium text-[var(--muted)]">
                              Destination de livraison
                            </p>
                            <p className="truncate font-semibold text-[var(--ink)]">
                              {draft.deliveryDestination === 'client' || draft.directDelivery
                                ? 'Directe chez le client'
                                : settings.warehouseName || 'Entrepôt PixiaTech'}
                            </p>
                          </div>
                          {(role === 'admin' || role === 'commercial') && onOpenPermissions && (
                            <button
                              type="button"
                              onClick={() => onOpenPermissions(draft)}
                              className="shrink-0 text-[11px] font-medium text-[var(--accent)] hover:underline"
                            >
                              Permissions
                            </button>
                          )}
                        </div>
                        {(draft.pickedUpAt || draft.deliveredAt) && (
                          <div className="sm:col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--line)] pt-2 text-[11px]">
                            {draft.pickedUpAt && (
                              <span className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-[#6ecbff]">
                                <span>Récupéré chez l’usine : {formatDateTime(draft.pickedUpAt)}</span>
                                {draft.pickedUpBy && (
                                  <span className="inline-flex items-center gap-1">
                                    <UserAvatar name={draft.pickedUpBy} size="xs" />
                                    <span>{draft.pickedUpBy}</span>
                                  </span>
                                )}
                              </span>
                            )}
                            {draft.deliveredAt && (
                              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-[#4fdc9f]">
                                <span>Livré : {formatDateTime(draft.deliveredAt)}</span>
                                {draft.deliveredBy && (
                                  <span className="inline-flex items-center gap-1">
                                    <UserAvatar name={draft.deliveredBy} size="xs" />
                                    <span>{draft.deliveredBy}</span>
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                </>
              )}
            </div>
          </DrawerSectionCard>
        )}

        {/* Rental period (location mode only) */}
        {!isExternal && draft.mode === 'location' && draft.rentalPeriod && (
          <DrawerSectionCard
            tone="violet"
            icon={Calendar}
            title="Période de location"
            subtitle="Dates, horaires et lieu de l’événement"
            right={
              <span className="tabular-nums">
                Durée :{' '}
                <span className="font-medium text-[var(--ink)]">
                  {formatRentalDuration(draft.rentalPeriod)}
                </span>
                {countdown ? ` · ${countdown.label}` : ''}
              </span>
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">Date début</label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.rentalPeriod.startDate}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev?.rentalPeriod
                        ? {
                            ...prev,
                            rentalPeriod: {...prev.rentalPeriod, startDate: e.target.value},
                          }
                        : prev,
                    )
                  }
                  className="obs-input h-9 w-full rounded-xl px-2.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">Heure début</label>
                <input
                  type="time"
                  disabled={readOnly}
                  value={draft.rentalPeriod.startTime}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev?.rentalPeriod
                        ? {
                            ...prev,
                            rentalPeriod: {...prev.rentalPeriod, startTime: e.target.value},
                          }
                        : prev,
                    )
                  }
                  className="obs-input h-9 w-full rounded-xl px-2.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">Date fin</label>
                <input
                  type="date"
                  disabled={readOnly}
                  value={draft.rentalPeriod.endDate}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev?.rentalPeriod
                        ? {
                            ...prev,
                            rentalPeriod: {...prev.rentalPeriod, endDate: e.target.value},
                          }
                        : prev,
                    )
                  }
                  className="obs-input h-9 w-full rounded-xl px-2.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">Heure fin</label>
                <input
                  type="time"
                  disabled={readOnly}
                  value={draft.rentalPeriod.endTime}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev?.rentalPeriod
                        ? {
                            ...prev,
                            rentalPeriod: {...prev.rentalPeriod, endTime: e.target.value},
                          }
                        : prev,
                    )
                  }
                  className="obs-input h-9 w-full rounded-xl px-2.5 text-xs tabular-nums"
                />
              </div>
              <div className="col-span-2 sm:col-span-4">
                <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                  Lieu de l’événement
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={draft.rentalPeriod.eventLocation || ''}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev?.rentalPeriod
                        ? {
                            ...prev,
                            rentalPeriod: {...prev.rentalPeriod, eventLocation: e.target.value},
                          }
                        : prev,
                    )
                  }
                  placeholder="Hall, stand, scène, accès technique..."
                  className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                />
              </div>
            </div>
          </DrawerSectionCard>
        )}

        {/* Section 10 — Documents fiche complète location (sans bouton Imprimer) */}
        {!isExternal && draft.mode === 'location' && (() => {
          const extContract = draft as Estimation & {
            contractSigned?: boolean;
            contractSignedAt?: string;
            contractSignedBy?: string;
            contractUrl?: string;
          };
          const signedPdfUrl = extContract.contractUrl || draft.rentalContract?.pdfUrl || '';
          const signedAtIso =
            extContract.contractSignedAt ||
            draft.rentalContract?.signedAt ||
            draft.clientConfirmedReceiptAt ||
            '';
          const isContractSigned = Boolean(
            extContract.contractSigned ||
              signedAtIso ||
              signedPdfUrl,
          );
          const handleDownloadDoc = (kind: PdfDocumentKind) => {
            if (kind === 'contrat_location') {
              setRentalContractModal({open: true, autoDownload: true});
              return;
            }
            const model = buildPdfDocumentModel({
              estimation: draft,
              customer: customer ?? null,
              role,
              warehouseAddress: settings.warehouseAddress,
              documentKind: kind,
            });
            downloadPdfDocument(model);
          };
          return (
            <DrawerSectionCard
              tone="slate"
              icon={FileText}
              title="Documents de location"
              subtitle="Contrat de location signé et estimation (consultation sans impression)"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Contrat de location */}
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-top)] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[var(--ink)]">
                        Contrat de location
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                        {isContractSigned
                          ? `Signé${signedAtIso ? ` le ${formatDateShort(signedAtIso)}` : ''}`
                          : 'Contrat non signé'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        draft.contractResignRequested
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : isContractSigned
                            ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-[#4fdc9f]'
                            : 'border-slate-500/30 bg-slate-500/10 text-[var(--muted)]'
                      }`}
                    >
                      {draft.contractResignRequested
                        ? 'Re-signature demandée'
                        : isContractSigned
                          ? 'Contrat signé'
                          : 'Contrat non signé'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!isContractSigned}
                      title={
                        isContractSigned
                          ? 'Télécharger le contrat de location signé'
                          : 'Contrat non signé'
                      }
                      onClick={() => handleDownloadDoc('contrat_location')}
                      className="obs-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Télécharger le contrat de location</span>
                    </button>
                    <button
                      type="button"
                      disabled={!isContractSigned}
                      title={
                        isContractSigned
                          ? 'Consulter le contrat de location'
                          : 'Contrat non signé'
                      }
                      onClick={() => {
                        setRentalContractModal({open: true, autoDownload: false});
                      }}
                      className="obs-btn-primary inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Consulter</span>
                    </button>
                    {role === 'admin' && !isCreating && (
                      <button
                        type="button"
                        disabled={resignRequestBusy}
                        title="Demander au client de signer ou resigner le contrat de location"
                        onClick={async () => {
                          setResignRequestBusy(true);
                          try {
                            const token = getActiveSessionToken();
                            const headers: Record<string, string> = {
                              'Content-Type': 'application/json',
                            };
                            if (token) headers.Authorization = `Bearer ${token}`;
                            const res = await fetch(
                              `/api/estimation-new/orders/${encodeURIComponent(draft.id)}/request-resign`,
                              {
                                method: 'POST',
                                headers,
                                body: JSON.stringify({}),
                              }
                            );
                            if (res.ok) {
                              const data = await res.json().catch(() => ({}));
                              const nextDraft: Estimation = {
                                ...draft,
                                contractResignRequested: true,
                                contractResignRequestedAt:
                                  data.contractResignRequestedAt || new Date().toISOString(),
                              };
                              setDraft(nextDraft);
                              onSave(nextDraft, false);
                            }
                          } finally {
                            setResignRequestBusy(false);
                          }
                        }}
                        className="obs-btn inline-flex items-center justify-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-300"
                      >
                        {resignRequestBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {draft.contractResignRequested
                            ? 'Relancer signature'
                            : 'Demander de resigner'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Estimation */}
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-top)] p-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--ink)]">
                      Estimation de location
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                      Référence {draft.number} · v{draft.currentVersion}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadDoc('estimation')}
                      className="obs-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Télécharger l’estimation</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocPreviewKind('estimation')}
                      className="obs-btn-primary inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Consulter</span>
                    </button>
                  </div>
                </div>
              </div>
            </DrawerSectionCard>
          );
        })()}

        {/* LED products / cabinets */}
        {(!isExternal || canSeeProducts) && (() => {
          const showPurchaseCol = isExternal ? canSeePurchasePrice : showPurchasePrices;
          const showLineTotalCol = !isExternal || canSeePurchasePrice;
          return (
            <DrawerSectionCard
              tone="indigo"
              icon={Layers}
              title="Produits & dalles LED configurés"
              subtitle={
                isExternal
                  ? 'Références et quantités autorisées pour cette commande'
                  : 'Sélectionnez des références du catalogue ou ajoutez une ligne libre'
              }
              right={
                <span className="tabular-nums">
                  {totals.totalCabinetCount > 0 ? (
                    <>
                      <span className="font-medium text-[var(--ink)]">
                        {totals.totalCabinetCount}
                      </span>{' '}
                      dalle{totals.totalCabinetCount > 1 ? 's' : ''} · Surface{' '}
                      <span className="font-medium text-[var(--ink)]">
                        {totals.totalSurfaceM2.toFixed(2).replace('.', ',')} m²
                      </span>
                    </>
                  ) : (
                    `${products.length} ligne${products.length > 1 ? 's' : ''}`
                  )}
                </span>
              }
            >
              <div className="-mx-4 -mt-4 divide-y divide-[var(--line)] border-b border-[var(--line)] sm:-mx-5 sm:-mt-5">
                {products.map((line) => {
                  const thumbUrl = canSeeProductPhotos
                    ? (line.imageUrl ??
                      (!isExternal
                        ? effectiveCatalog.find((p) => p.reference === line.reference)?.imageUrl
                        : undefined))
                    : undefined;
                  const FallbackIcon = getCategoryIcon(line.category);
                  const lineTotal = isExternal
                    ? typeof line.purchasePriceHT === 'number'
                      ? computeLinePurchaseHT(line)
                      : 0
                    : computeLineSaleHT(line);

                  return (
                    <div
                      key={line.id}
                      className="flex flex-col gap-3.5 px-4 py-3.5 sm:flex-row sm:items-stretch sm:gap-4 sm:px-5 sm:py-4"
                    >
                      {/* Tall product photo frame matching the full height of the row */}
                      {thumbUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setProductPhotoPreview({
                              attachment: {
                                url: thumbUrl,
                                fileName: line.reference || line.name || 'produit',
                                caption: line.name || line.reference,
                              },
                              dossierNumber: line.reference || getDisplayPrimaryRef(draft),
                              clientLabel: line.name || getDisplayPrimaryRef(draft),
                            })
                          }
                          title="Agrandir la photo du produit"
                          aria-label={`Agrandir la photo de ${line.name || line.reference}`}
                          className={`group/thumb relative shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-[var(--line-strong)] bg-slate-900/[0.04] shadow-sm transition hover:border-[var(--accent)]/60 dark:bg-white/[0.04] ${
                            !isExternal && line.category === 'dalle'
                              ? 'aspect-square w-28 sm:aspect-auto sm:min-h-[136px] sm:w-[136px]'
                              : 'h-24 w-24 sm:h-auto sm:min-h-[96px] sm:w-[104px]'
                          }`}
                        >
                          <img
                            src={thumbUrl}
                            alt={line.name || line.reference}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover/thumb:scale-105"
                          />
                        </button>
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-slate-900/[0.03] text-[var(--muted)] sm:h-auto sm:min-h-[84px] sm:w-[96px] dark:bg-white/[0.035]"
                        >
                          {FallbackIcon}
                        </div>
                      )}

                      {/* Right content: reference/name, specs, LED configurator, and unclipped pricing bar */}
                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
                        <div className="space-y-1.5">
                          {readOnly ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-mono text-[11px] text-[var(--muted)]">
                                    {line.reference}
                                  </p>
                                  <p className="text-sm font-semibold text-[var(--ink)]">
                                    {line.name}
                                  </p>
                                </div>
                                {showLineTotalCol && (
                                  <span className="font-mono text-sm font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap">
                                    {formatCurrency(lineTotal)} HT
                                  </span>
                                )}
                              </div>
                              {line.specs && (
                                <p className="text-[11px] text-[var(--muted)]">
                                  {line.specs}
                                  {line.environment
                                    ? ` · ${formatLedEnvironmentLabel(line.environment)}`
                                    : ''}
                                </p>
                              )}
                              {line.category === 'dalle' &&
                                (() => {
                                  const ledInfo = computeLedTechnicalSpecs(line, draft);
                                  return (
                                    <p className="text-[10.5px] font-medium text-[var(--accent)]">
                                      {LED_SHAPE_SHORT_LABELS[ledInfo.shape]} ·{' '}
                                      {ledInfo.widthM.toFixed(2)} m × {ledInfo.heightM.toFixed(2)} m (
                                      {ledInfo.surfaceM2.toFixed(2)} m²)
                                      {ledInfo.shape === 'incurve'
                                        ? ` · Incl. ${ledInfo.curveAngleLabel}`
                                        : ''}
                                    </p>
                                  );
                                })()}
                              <button
                                type="button"
                                onClick={() => setSpecsModalLine(line)}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-slate-900/[0.02] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--accent)]/45 hover:text-[var(--accent)] dark:bg-white/[0.03]"
                              >
                                <SlidersHorizontal className="h-2.5 w-2.5" aria-hidden="true" />
                                Plus de détails
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                                <input
                                  type="text"
                                  value={line.reference}
                                  onChange={(e) =>
                                    updateLine(line.id, {reference: e.target.value})
                                  }
                                  aria-label="Référence produit"
                                  className="obs-input h-8 w-full shrink-0 rounded-md px-2.5 font-mono text-[11px] sm:w-40"
                                />
                                <input
                                  type="text"
                                  value={line.name}
                                  onChange={(e) => updateLine(line.id, {name: e.target.value})}
                                  aria-label="Désignation produit"
                                  className="obs-input h-8 min-w-0 flex-1 rounded-md px-2.5 text-xs font-medium"
                                />
                                <button
                                  type="button"
                                  onClick={() => removeLine(line.id)}
                                  title="Supprimer cette ligne"
                                  aria-label={`Supprimer ${line.name}`}
                                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-[#fb7185]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {line.specs && (
                                <p className="text-[11px] text-[var(--muted)]">{line.specs}</p>
                              )}

                              {!isExternal &&
                                line.category === 'dalle' &&
                                (() => {
                                  const ledInfo = computeLedTechnicalSpecs(line, draft);
                                  const shapes: LedScreenShape[] = ['plat', 'incurve', '360'];
                                  const applyDimensions = (nextW: number, nextH: number) => {
                                    const safeW = Math.max(0.5, Math.min(50, nextW));
                                    const safeH = Math.max(0.5, Math.min(20, nextH));
                                    const grid = computeGridForDimensions(line, safeW, safeH);
                                    updateLine(line.id, {
                                      screenWidthM: Number(safeW.toFixed(2)),
                                      screenHeightM: Number(safeH.toFixed(2)),
                                      quantity: grid.count,
                                    });
                                  };
                                  return (
                                    <div
                                      className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] bg-slate-900/[0.025] px-2.5 py-2 dark:bg-white/[0.03]"
                                      data-testid={`led-configurator-${line.id}`}
                                    >
                                      <div
                                        className="inline-flex rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5"
                                        role="group"
                                        aria-label="Forme de l’écran LED"
                                      >
                                        {shapes.map((shapeKey) => {
                                          const active = ledInfo.shape === shapeKey;
                                          return (
                                            <button
                                              key={shapeKey}
                                              type="button"
                                              aria-pressed={active}
                                              onClick={() =>
                                                updateLine(line.id, {
                                                  screenShape: shapeKey,
                                                  screenWidthM: ledInfo.widthM,
                                                  screenHeightM: ledInfo.heightM,
                                                })
                                              }
                                              className={`rounded px-2 py-0.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                                                active
                                                  ? 'bg-[var(--accent)] text-white shadow-sm'
                                                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
                                              }`}
                                            >
                                              {LED_SHAPE_SHORT_LABELS[shapeKey]}
                                            </button>
                                          );
                                        })}
                                      </div>
                                      <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--muted)]">
                                        <span>L (m)</span>
                                        <input
                                          type="number"
                                          min={0.5}
                                          max={50}
                                          step={0.5}
                                          value={ledInfo.widthM}
                                          aria-label="Largeur de l’écran en mètres"
                                          onChange={(e) => {
                                            const v = Number.parseFloat(e.target.value);
                                            if (Number.isFinite(v) && v > 0) {
                                              applyDimensions(v, ledInfo.heightM);
                                            }
                                          }}
                                          className="obs-input h-6 w-14 rounded px-1.5 text-right font-mono text-[11px] tabular-nums"
                                        />
                                      </label>
                                      <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--muted)]">
                                        <span>H (m)</span>
                                        <input
                                          type="number"
                                          min={0.5}
                                          max={20}
                                          step={0.5}
                                          value={ledInfo.heightM}
                                          aria-label="Hauteur de l’écran en mètres"
                                          onChange={(e) => {
                                            const v = Number.parseFloat(e.target.value);
                                            if (Number.isFinite(v) && v > 0) {
                                              applyDimensions(ledInfo.widthM, v);
                                            }
                                          }}
                                          className="obs-input h-6 w-14 rounded px-1.5 text-right font-mono text-[11px] tabular-nums"
                                        />
                                      </label>
                                      {ledInfo.shape === 'incurve' && (
                                        <>
                                          <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--muted)]">
                                            <span>G (°)</span>
                                            <input
                                              type="number"
                                              min={0}
                                              max={45}
                                              step={1}
                                              value={ledInfo.curveAngleLeftDeg}
                                              aria-label="Inclinaison gauche en degrés"
                                              onChange={(e) =>
                                                updateLine(line.id, {
                                                  curveAngleLeftDeg: Math.max(
                                                    0,
                                                    Math.min(45, Number(e.target.value || 0)),
                                                  ),
                                                })
                                              }
                                              className="obs-input h-6 w-12 rounded px-1.5 text-right font-mono text-[11px] tabular-nums"
                                            />
                                          </label>
                                          <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--muted)]">
                                            <span>D (°)</span>
                                            <input
                                              type="number"
                                              min={0}
                                              max={45}
                                              step={1}
                                              value={ledInfo.curveAngleRightDeg}
                                              aria-label="Inclinaison droite en degrés"
                                              onChange={(e) =>
                                                updateLine(line.id, {
                                                  curveAngleRightDeg: Math.max(
                                                    0,
                                                    Math.min(45, Number(e.target.value || 0)),
                                                  ),
                                                })
                                              }
                                              className="obs-input h-6 w-12 rounded px-1.5 text-right font-mono text-[11px] tabular-nums"
                                            />
                                          </label>
                                        </>
                                      )}
                                      <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                                        {ledInfo.cols}×{ledInfo.rows} ·{' '}
                                        {ledInfo.surfaceM2.toFixed(2)} m²
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setSpecsModalLine(line)}
                                        className="ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-soft)] transition-colors hover:border-[var(--accent)]/45 hover:text-[var(--accent)] whitespace-nowrap"
                                      >
                                        <SlidersHorizontal
                                          className="h-2.5 w-2.5"
                                          aria-hidden="true"
                                        />
                                        Plus de détails
                                      </button>
                                    </div>
                                  );
                                })()}

                              {(isExternal || line.category !== 'dalle') && (
                                <button
                                  type="button"
                                  onClick={() => setSpecsModalLine(line)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-slate-900/[0.02] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--accent)]/45 hover:text-[var(--accent)] dark:bg-white/[0.03]"
                                >
                                  <SlidersHorizontal className="h-2.5 w-2.5" aria-hidden="true" />
                                  Plus de détails
                                </button>
                              )}
                            </>
                          )}
                        </div>

                        {/* Bottom pricing row: clean horizontal rhythm with zero overlapping or clipping */}
                        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2 border-t border-[var(--line)]/70 pt-2.5 text-xs">
                          <div className="flex flex-wrap items-end gap-2.5">
                            <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                              <span>Qté</span>
                              {readOnly ? (
                                <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums">
                                  {line.quantity}
                                </span>
                              ) : (
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={line.quantity ?? 1}
                                  onChange={(e) =>
                                    updateLine(line.id, {
                                      quantity: Math.max(1, Number.parseInt(e.target.value || '1', 10)),
                                    })
                                  }
                                  aria-label="Quantité"
                                  className="obs-input h-7 w-16 rounded-md px-2 text-right font-mono text-xs tabular-nums"
                                />
                              )}
                            </label>

                            {showPurchaseCol && (
                              <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                                <span>Achat HT</span>
                                {readOnly ? (
                                  <span className="font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums">
                                    {formatCurrency(
                                      typeof line.purchasePriceHT === 'number'
                                        ? line.purchasePriceHT
                                        : 0,
                                    )}
                                  </span>
                                ) : (
                                  /*
                                    INTEGRATION PROD :
                                    Ce champ « Prix d’achat » (`line.purchasePriceHT`) reste masqué aux
                                    commerciaux tant que l’option correspondante est désactivée.
                                    Branchez-le sur la colonne `purchase_price_ht` de la table Produits.
                                  */
                                  <input
                                    type="number"
                                    min={0}
                                    step={10}
                                    value={line.purchasePriceHT ?? ''}
                                    onChange={(e) =>
                                      updateLine(line.id, {
                                        purchasePriceHT: Math.max(0, Number(e.target.value || 0)),
                                      })
                                    }
                                    aria-label="Prix achat unitaire HT"
                                    className="obs-input h-7 w-24 rounded-md px-2 text-right font-mono text-xs tabular-nums"
                                  />
                                )}
                              </label>
                            )}

                            {!isExternal && (
                              <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                                <span>Vente HT</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={10}
                                  disabled={readOnly}
                                  value={line.salePriceHT ?? ''}
                                  onChange={(e) =>
                                    updateLine(line.id, {
                                      salePriceHT: Math.max(0, Number(e.target.value || 0)),
                                    })
                                  }
                                  aria-label="Prix vente unitaire HT"
                                  className="obs-input h-7 w-24 rounded-md px-2 text-right font-mono text-xs tabular-nums"
                                />
                              </label>
                            )}

                            {!isExternal && (
                              <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                                <span>Remise %</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  disabled={readOnly}
                                  value={line.discountPercent ?? 0}
                                  onChange={(e) =>
                                    updateLine(line.id, {
                                      discountPercent: Math.min(
                                        100,
                                        Math.max(0, Number(e.target.value || 0)),
                                      ),
                                    })
                                  }
                                  aria-label="Remise ligne en pourcentage"
                                  className="obs-input h-7 w-16 rounded-md px-2 text-right font-mono text-xs tabular-nums"
                                />
                              </label>
                            )}

                            {!readOnly &&
                              showPurchaseCol &&
                              role === 'admin' &&
                              line.reference &&
                              onUpdateCatalogProduct && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cat = getEffectiveCatalog().find(
                                      (c) => c.reference === line.reference,
                                    );
                                    setUpdateOpenDraftsChecked(false);
                                    setProductUpdateTarget({
                                      reference: line.reference,
                                      name: line.name,
                                      oldPurchaseHT: cat?.purchasePriceHT ?? line.purchasePriceHT,
                                      newPurchaseHT: line.purchasePriceHT,
                                      oldSaleHT: cat?.salePriceHT ?? line.salePriceHT,
                                      newSaleHT: line.salePriceHT,
                                    });
                                  }}
                                  title="Mettre à jour la fiche produit (Achat HT et Vente HT)"
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--line)] px-2 text-[10.5px] font-medium text-[var(--muted)] transition-colors hover:border-[var(--accent)]/45 hover:text-[var(--accent)] whitespace-nowrap"
                                >
                                  <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
                                  Mettre à jour la fiche produit
                                </button>
                              )}
                          </div>

                          {showLineTotalCol && !readOnly && (
                            <div className="ml-auto text-right">
                              <span className="block text-[9.5px] font-medium uppercase tracking-wider text-[var(--muted)]">
                                {isExternal ? 'Sous-total HT' : 'Total HT'}
                              </span>
                              <span className="font-mono text-sm font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap">
                                {formatCurrency(lineTotal)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!readOnly && (
                <div className="mt-3.5 space-y-3" data-testid="catalog-cascade-picker">
                  {/* Cascading push-button flow styled like Plat / Incurvé / 360° */}
                  <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.025] p-3 space-y-2.5 dark:bg-white/[0.03]">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {/* Étape 1 : Type */}
                      <div className="flex items-center gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                          1. Type
                        </span>
                        <div
                          className="inline-flex rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5"
                          role="group"
                          aria-label="Étape 1 : Type de produit"
                        >
                          {CATALOG_KINDS.map((kindKey) => {
                            const count = catalogAvailability.kindCounts[kindKey];
                            const disabled = count === 0;
                            const active = catalogFilter.kind === kindKey;
                            return (
                              <button
                                key={kindKey}
                                type="button"
                                disabled={disabled}
                                aria-pressed={active}
                                title={disabled ? 'Aucun produit disponible' : undefined}
                                onClick={() => {
                                  setCatalogFilter({
                                    kind: kindKey,
                                    environment: null,
                                    shape: null,
                                  });
                                  setSelectedCatalogRef('');
                                }}
                                className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  disabled
                                    ? 'cursor-not-allowed text-[var(--muted)]/45 opacity-55'
                                    : active
                                      ? 'bg-[var(--accent)] text-white shadow-sm'
                                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {CATALOG_KIND_LABELS[kindKey]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Étape 2 : Environnement (Écran uniquement) */}
                      {catalogFilter.kind === 'ecran' && (
                        <div className="flex items-center gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                            2. Environnement
                          </span>
                          <div
                            className="inline-flex rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5"
                            role="group"
                            aria-label="Étape 2 : Environnement"
                          >
                            {LED_ENVIRONMENTS.map((envKey) => {
                              const count = catalogAvailability.environmentCounts[envKey];
                              const disabled = count === 0;
                              const active = catalogFilter.environment === envKey;
                              return (
                                <button
                                  key={envKey}
                                  type="button"
                                  disabled={disabled}
                                  aria-pressed={active}
                                  title={disabled ? 'Aucun produit disponible' : undefined}
                                  onClick={() => {
                                    setCatalogFilter((prev) => ({
                                      kind: 'ecran',
                                      environment: envKey,
                                      shape:
                                        prev.environment === envKey ? prev.shape : null,
                                    }));
                                    setSelectedCatalogRef('');
                                  }}
                                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                    disabled
                                      ? 'cursor-not-allowed text-[var(--muted)]/45 opacity-55'
                                      : active
                                        ? 'bg-[var(--accent)] text-white shadow-sm'
                                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                                  }`}
                                >
                                  {LED_ENVIRONMENT_LABELS[envKey]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Étape 3 : Forme (Écran + Environnement sélectionné) */}
                      {catalogFilter.kind === 'ecran' && catalogFilter.environment && (
                        <div className="flex items-center gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                            3. Forme
                          </span>
                          <div
                            className="inline-flex rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5"
                            role="group"
                            aria-label="Étape 3 : Forme de l’écran"
                          >
                            {LED_SHAPES.map((shapeKey) => {
                              const count = catalogAvailability.shapeCounts[shapeKey];
                              const disabled = count === 0;
                              const active = catalogFilter.shape === shapeKey;
                              return (
                                <button
                                  key={shapeKey}
                                  type="button"
                                  disabled={disabled}
                                  aria-pressed={active}
                                  title={disabled ? 'Aucun produit disponible' : undefined}
                                  onClick={() => {
                                    setCatalogFilter((prev) => ({
                                      ...prev,
                                      shape: shapeKey,
                                    }));
                                  }}
                                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                    disabled
                                      ? 'cursor-not-allowed text-[var(--muted)]/45 opacity-55'
                                      : active
                                        ? 'bg-[var(--accent)] text-white shadow-sm'
                                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                                  }`}
                                >
                                  {LED_SHAPE_FILTER_LABELS[shapeKey]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {(catalogFilter.kind || catalogFilter.environment || catalogFilter.shape) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCatalogFilter(EMPTY_CATALOG_FILTER);
                            setSelectedCatalogRef('');
                          }}
                          className="ml-auto text-[11px] font-medium text-[var(--muted)] underline-offset-2 hover:text-[var(--ink)] hover:underline"
                        >
                          Réinitialiser
                        </button>
                      )}
                    </div>

                    {catalogPathComplete && filteredCatalog.length === 0 && (
                      <p className="text-[11px] font-medium text-amber-600 dark:text-amber-300">
                        Aucun produit pour cette combinaison.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-start gap-2">
                    <RichSelect
                      ariaLabel="Choisir un produit du catalogue"
                      value={selectedCatalogRef}
                      onChange={setSelectedCatalogRef}
                      options={catalogOptions}
                      disabled={!catalogPathComplete || filteredCatalog.length === 0}
                      placeholder={
                        !catalogFilter.kind
                          ? 'Choisissez d’abord Écran ou Accessoire…'
                          : catalogFilter.kind === 'ecran' && !catalogFilter.environment
                            ? 'Choisissez un environnement…'
                            : catalogFilter.kind === 'ecran' && !catalogFilter.shape
                              ? 'Choisissez une forme…'
                              : filteredCatalog.length === 0
                                ? 'Aucun produit pour cette combinaison'
                                : 'Sélectionner un produit…'
                      }
                      emptyLabel="Aucun produit pour cette combinaison"
                      searchable
                      searchPlaceholder="Rechercher par nom, pitch ou référence…"
                      mediaShape="square"
                      mediaSize="lg"
                      dropdownMode="inline"
                      className="min-w-[260px] flex-1"
                    />
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={
                          !catalogPathComplete ||
                          filteredCatalog.length === 0 ||
                          !selectedCatalogRef
                        }
                        onClick={addCatalogLine}
                        title={
                          !catalogPathComplete
                            ? 'Complétez les étapes de sélection au-dessus'
                            : filteredCatalog.length === 0
                              ? 'Aucun produit pour cette combinaison'
                              : undefined
                        }
                        className="obs-btn-primary h-9 rounded-full px-3.5 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Ajouter du catalogue
                      </button>
                      <button
                        type="button"
                        onClick={addCustomLine}
                        className="obs-btn h-9 rounded-full px-3 text-xs font-medium whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Ligne libre
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </DrawerSectionCard>
          );
        })()}

        {/* Dedicated "Informations techniques du client" strictly for external partners (never mixed with admin instructions) */}
        {isExternal &&
          (() => {
            const sanitizedShared = sanitizeSharedQuestionNotes(draft.sharedQuestionNotes);
            const techGroups = groupSharedQuestionsBySection(sanitizedShared);
            if (techGroups.length === 0) return null;
            return (
              <DrawerSectionCard
                tone="amber"
                icon={ClipboardList}
                title="Informations techniques du client"
                subtitle="Réponses du questionnaire technique partagées avec vous pour cette commande"
                right={
                  <span className="text-[11px] font-medium tabular-nums text-[var(--muted)]">
                    {sanitizedShared.length} réponse{sanitizedShared.length > 1 ? 's' : ''}
                  </span>
                }
              >
                <div className="space-y-4">
                  {techGroups.map((group) => (
                    <div key={group.sectionId} className="space-y-2">
                      <h4 className="border-l-2 border-orange-500 pl-2 text-xs font-semibold text-[var(--ink)]">
                        {group.sectionTitle}
                      </h4>
                      <ul className="space-y-2">
                        {group.items.map((item) => {
                          const val = formatSharedQuestionValue(item);
                          return (
                            <li
                              key={item.questionId}
                              className="rounded-xl border border-orange-500/25 bg-orange-500/[0.06] px-3.5 py-2.5 text-xs leading-relaxed"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="font-medium text-[var(--ink)]">
                                  {item.label}
                                  {val ? (
                                    <span className="font-semibold text-orange-700 dark:text-orange-300">
                                      {' '}
                                      : {val}
                                    </span>
                                  ) : null}
                                </p>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    item.checked
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {item.checked ? 'Cochée' : 'Non cochée'}
                                </span>
                              </div>
                              {item.note && (
                                <p className="mt-1 whitespace-pre-wrap text-[11.5px] text-[var(--ink-soft)]">
                                  Note : {item.note}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </DrawerSectionCard>
            );
          })()}

        {/* Financial summary */}
        {(!isExternal || canSeePurchasePrice) && (
          <DrawerSectionCard
            tone="emerald"
            icon={Calculator}
            title={isExternal ? 'Montant d’achat HT' : 'Tarification, remises & totaux'}
            subtitle={
              isExternal
                ? 'Prix d’achat HT uniquement — prix de vente, remises, TVA et marge masqués'
                : 'Remises, frais annexes, TVA et récapitulatif financier'
            }
            right={
              <span className="font-mono text-sm font-semibold text-emerald-800 dark:text-[#6ee7b7] tabular-nums">
                {isExternal
                  ? `${formatCurrency(
                      typeof draft.purchaseTotalHT === 'number'
                        ? draft.purchaseTotalHT
                        : totals.purchaseSubtotalHT,
                    )} HT`
                  : draft.taxMode === 'HT'
                    ? `${formatCurrency(totals.totalHT)} HT`
                    : `${formatCurrency(totals.totalTTC)} TTC`}
              </span>
            }
          >
            {!isExternal && (() => {
              const plannedInternal = settings.defaultInternalLeadDays ?? 5;
              const arrivedIso =
                draft.status === 'livre' || draft.status === 'reception_confirmee'
                  ? draft.deliveredAt || draft.receipt?.actualReceiptDate || ''
                  : '';
              const elapsed =
                arrivedIso && Number.isFinite(Date.parse(arrivedIso))
                  ? Math.max(0, Math.floor((nowMs - Date.parse(arrivedIso)) / 86_400_000))
                  : 0;
              const overrun =
                plannedInternal > 0 && arrivedIso
                  ? computeDelayOverrun(elapsed, plannedInternal)
                  : null;
              if (!overrun?.exceeded) return null;
              return (
                <div
                  role="alert"
                  className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs text-rose-900 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/12 dark:text-[#ffc2ca]"
                >
                  <p className="font-semibold">Délai interne PixiaTech dépassé</p>
                  <p className="mt-0.5">{overrun.message}</p>
                </div>
              );
            })()}
            {isExternal ? (
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[var(--ink-soft)]">Total achat fournisseur HT</span>
                <span className="font-mono text-base font-semibold text-[var(--ink)] tabular-nums">
                  {formatCurrency(
                    typeof draft.purchaseTotalHT === 'number'
                      ? draft.purchaseTotalHT
                      : totals.purchaseSubtotalHT,
                  )}
                </span>
              </div>
            ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-3.5">

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                      Remise globale
                    </label>
                    <div className="flex">
                      <input
                        type="number"
                        min={0}
                        disabled={readOnly}
                        step={draft.globalDiscountType === 'percent' ? 1 : 50}
                        value={draft.globalDiscountValue}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  globalDiscountValue: Math.max(0, Number(e.target.value || 0)),
                                }
                              : prev,
                          )
                        }
                        className="obs-input h-9 w-full rounded-l-xl border-r-0 px-2.5 text-right font-mono text-sm tabular-nums"
                      />
                      <select
                        disabled={readOnly}
                        value={draft.globalDiscountType}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  globalDiscountType: e.target.value as 'percent' | 'amount',
                                }
                              : prev,
                          )
                        }
                        aria-label="Unité de remise globale"
                        className="obs-input h-9 rounded-r-xl px-2 text-xs font-medium"
                      >
                        <option value="percent">%</option>
                        <option value="amount">€ HT</option>
                      </select>
                    </div>
                    {discountRisk !== 'none' && (
                      <div
                        role="status"
                        aria-live="polite"
                        className={`mt-1.5 inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium leading-snug ${
                          discountRisk === 'red'
                            ? 'border-rose-600/45 bg-rose-500/12 text-rose-800 dark:border-[#ff7a8a]/50 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc]'
                            : 'border-amber-500/45 bg-amber-500/12 text-amber-900 dark:border-[#f3ad66]/50 dark:bg-[#f3ad66]/15 dark:text-[#f7c894]'
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{discountRiskMessage}</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="mb-1 text-xs font-medium text-[var(--ink-soft)]">
                      Affichage principal
                    </p>
                    <div className="obs-well inline-flex h-9 w-full rounded-xl p-1">
                      {(['HT', 'TTC'] as const).map((tm) => (
                        <button
                          key={tm}
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            setDraft((prev) => (prev ? {...prev, taxMode: tm} : prev))
                          }
                          className={`flex-1 rounded-lg text-xs font-medium transition-colors ${
                            draft.taxMode === tm
                              ? 'obs-thumb text-[var(--ink)]'
                              : 'text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {tm}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="fee-ship"
                      className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                    >
                      Frais de livraison (€ HT)
                    </label>
                    <input
                      id="fee-ship"
                      type="number"
                      min={0}
                      step={10}
                      disabled={readOnly}
                      value={draft.shippingFeeHT}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev
                            ? {...prev, shippingFeeHT: Math.max(0, Number(e.target.value || 0))}
                            : prev,
                        )
                      }
                      className="obs-input h-9 w-full rounded-xl px-3 text-right font-mono text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="fee-inst"
                      className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                    >
                      Frais d’installation (€ HT)
                    </label>
                    <input
                      id="fee-inst"
                      type="number"
                      min={0}
                      step={50}
                      disabled={readOnly}
                      value={draft.installationFeeHT}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                installationFeeHT: Math.max(0, Number(e.target.value || 0)),
                              }
                            : prev,
                        )
                      }
                      className="obs-input h-9 w-full rounded-xl px-3 text-right font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--line)] pt-4 text-xs md:border-l md:border-t-0 md:pl-6 md:pt-0">
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Sous-total produits HT</span>
                  <span className="font-mono text-[var(--ink-soft)] tabular-nums">
                    {formatCurrency(totals.productsSubtotalHT)}
                  </span>
                </div>
                {totals.globalDiscountHT > 0 && (
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Remise globale</span>
                    <span className="font-mono text-emerald-700 dark:text-[#4fdc9f] tabular-nums">
                      − {formatCurrency(totals.globalDiscountHT)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Livraison HT</span>
                  <span className="font-mono text-[var(--ink-soft)] tabular-nums">
                    {formatCurrency(totals.shippingFeeHT)}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Installation HT</span>
                  <span className="font-mono text-[var(--ink-soft)] tabular-nums">
                    {formatCurrency(totals.installationFeeHT)}
                  </span>
                </div>

                <div
                  className={`flex justify-between border-t border-[var(--line)] pt-2 ${
                    draft.taxMode === 'HT'
                      ? 'text-sm font-semibold text-[var(--ink)]'
                      : 'font-medium text-[var(--ink-soft)]'
                  }`}
                >
                  <span>Total HT</span>
                  <span className="font-mono tabular-nums">{formatCurrency(totals.totalHT)}</span>
                </div>
                <div className="flex justify-between text-[var(--muted)]">
                  <span>TVA ({Math.round(draft.vatRate * 100)} %)</span>
                  <span className="font-mono text-[var(--ink-soft)] tabular-nums">
                    {formatCurrency(totals.vatAmount)}
                  </span>
                </div>
                <div
                  className={`flex justify-between border-t border-[var(--line)] pt-2 ${
                    draft.taxMode === 'TTC'
                      ? 'text-sm font-semibold text-[var(--ink)]'
                      : 'font-medium text-[var(--ink-soft)]'
                  }`}
                >
                  <span>Total TTC</span>
                  <span className="font-mono tabular-nums">{formatCurrency(totals.totalTTC)}</span>
                </div>

                {showPurchasePrices && (
                  <div className="mt-2 space-y-1 border-t border-dashed border-[var(--line-strong)] pt-2.5 text-[11px] text-[var(--muted)]">
                    <div className="flex justify-between">
                      <span>Coût d’achat matériel HT</span>
                      <span className="font-mono text-[var(--ink-soft)] tabular-nums">
                        {formatCurrency(totals.purchaseSubtotalHT)}
                      </span>
                    </div>
                    <div className="flex justify-between font-medium">
                      <span>Marge brute HT</span>
                      <span
                        className={`font-mono tabular-nums ${
                          totals.grossMarginHT >= 0
                            ? 'text-emerald-700 dark:text-[#4fdc9f]'
                            : 'text-rose-700 dark:text-[#ff7a8a]'
                        }`}
                      >
                        {formatCurrency(totals.grossMarginHT)} (
                        {totals.marginRatePercent.toFixed(1).replace('.', ',')} %)
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
            )}
          </DrawerSectionCard>
        )}

        {/* Estimated lead times (internal split; filtered read-only when granted to external partner) */}
        {draft.mode === 'vente' && leadTime && (!isExternal || canSeeLeadTimes) && (
          <DrawerSectionCard
            tone="amber"
            icon={Clock}
            title="Délais prévisionnels"
            subtitle={
              isExternal
                ? 'Échéances partagées par l’administrateur'
                : 'Répartition interne — seule la date finale est partagée au client'
            }
            right={
              leadTime.calendarMode ? (
                <span>
                  Mode {leadTime.calendarMode === 'ouvrables' ? 'jours ouvrables' : 'jours calendaires'}
                </span>
              ) : undefined
            }
          >
            {isExternal ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                {typeof leadTime.supplierLeadDays === 'number' && (
                  <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-2.5 dark:bg-white/[0.025]">
                    <p className="text-[10.5px] font-medium text-[var(--muted)]">Délai fournisseur</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--ink)] tabular-nums">
                      {leadTime.supplierLeadDays} j
                    </p>
                  </div>
                )}
                {leadTime.expectedReceiptDate && (
                  <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-2.5 dark:bg-white/[0.025]">
                    <p className="text-[10.5px] font-medium text-[var(--muted)]">Réception prévue</p>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--ink)] tabular-nums">
                      {formatDateLongFr(leadTime.expectedReceiptDate)}
                    </p>
                  </div>
                )}
                {previewAnnouncedYmd && (
                  <div className="rounded-xl bg-amber-500/[0.07] px-3.5 py-2.5 dark:bg-amber-400/[0.08]">
                    <p className="text-[10.5px] text-amber-900/80 dark:text-[#f7c894]">
                      Date prévisionnelle
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--ink)] tabular-nums">
                      {formatDateLongFr(previewAnnouncedYmd)}
                    </p>
                  </div>
                )}
              </div>
            ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="lt-supplier"
                  className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                >
                  Délai fournisseur (jours)
                </label>
                <div className="obs-input flex h-9 items-center overflow-hidden rounded-xl focus-within:border-[rgba(37,99,235,0.6)] focus-within:shadow-[0_0_0_3px_rgba(37,99,235,0.14)] dark:focus-within:border-[rgba(132,169,255,0.55)] dark:focus-within:shadow-[0_0_0_3px_rgba(132,169,255,0.14)]">
                  <button
                    type="button"
                    disabled={readOnly || draft.leadTime.supplierLeadDays <= 0}
                    onClick={() =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              leadTime: {
                                ...prev.leadTime,
                                supplierLeadDays: Math.max(0, prev.leadTime.supplierLeadDays - 1),
                              },
                            }
                          : prev,
                      )
                    }
                    aria-label="Diminuer le délai fournisseur"
                    className="inline-flex h-full w-8 shrink-0 items-center justify-center border-r border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <input
                    id="lt-supplier"
                    type="number"
                    min={0}
                    max={180}
                    disabled={readOnly}
                    value={draft.leadTime.supplierLeadDays}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      const val = Number.isFinite(parsed)
                        ? Math.min(180, Math.max(0, parsed))
                        : 0;
                      setDraft((prev) =>
                        prev
                          ? {...prev, leadTime: {...prev.leadTime, supplierLeadDays: val}}
                          : prev,
                      );
                    }}
                    className="min-w-0 flex-1 bg-transparent px-2 text-center font-mono text-sm text-[var(--ink)] tabular-nums [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    disabled={readOnly || draft.leadTime.supplierLeadDays >= 180}
                    onClick={() =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              leadTime: {
                                ...prev.leadTime,
                                supplierLeadDays: Math.min(180, prev.leadTime.supplierLeadDays + 1),
                              },
                            }
                          : prev,
                      )
                    }
                    aria-label="Augmenter le délai fournisseur"
                    className="inline-flex h-full w-8 shrink-0 items-center justify-center border-l border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="lt-internal"
                  className="mb-1 block text-xs font-medium text-[var(--ink-soft)]"
                >
                  Délai interne & contrôle (jours)
                </label>
                <div className="obs-input flex h-9 items-center overflow-hidden rounded-xl focus-within:border-[rgba(37,99,235,0.6)] focus-within:shadow-[0_0_0_3px_rgba(37,99,235,0.14)] dark:focus-within:border-[rgba(132,169,255,0.55)] dark:focus-within:shadow-[0_0_0_3px_rgba(132,169,255,0.14)]">
                  <button
                    type="button"
                    disabled={
                      readOnly || draft.directDelivery || draft.leadTime.internalLeadDays <= 0
                    }
                    onClick={() =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              leadTime: {
                                ...prev.leadTime,
                                internalLeadDays: Math.max(0, prev.leadTime.internalLeadDays - 1),
                              },
                            }
                          : prev,
                      )
                    }
                    aria-label="Diminuer le délai interne"
                    className="inline-flex h-full w-8 shrink-0 items-center justify-center border-r border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <input
                    id="lt-internal"
                    type="number"
                    min={0}
                    max={120}
                    disabled={readOnly || draft.directDelivery}
                    value={draft.directDelivery ? 0 : draft.leadTime.internalLeadDays}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      const val = Number.isFinite(parsed)
                        ? Math.min(120, Math.max(0, parsed))
                        : 0;
                      setDraft((prev) =>
                        prev
                          ? {...prev, leadTime: {...prev.leadTime, internalLeadDays: val}}
                          : prev,
                      );
                    }}
                    className="min-w-0 flex-1 bg-transparent px-2 text-center font-mono text-sm text-[var(--ink)] tabular-nums [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    disabled={
                      readOnly || draft.directDelivery || draft.leadTime.internalLeadDays >= 120
                    }
                    onClick={() =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              leadTime: {
                                ...prev.leadTime,
                                internalLeadDays: Math.min(120, prev.leadTime.internalLeadDays + 1),
                              },
                            }
                          : prev,
                      )
                    }
                    aria-label="Augmenter le délai interne"
                    className="inline-flex h-full w-8 shrink-0 items-center justify-center border-l border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="flex flex-col justify-center rounded-xl bg-amber-500/[0.07] px-3.5 py-2 dark:bg-amber-400/[0.08]">
                <span className="text-[11px] text-amber-900/80 dark:text-[#f7c894]">
                  Date annoncée ({previewTotalDays} j)
                </span>
                <span className="text-sm font-semibold text-[var(--ink)] tabular-nums">
                  {formatDateLongFr(previewAnnouncedYmd)}
                </span>
              </div>
            </div>
            )}
          </DrawerSectionCard>
        )}

        {/* Site photo */}
        {(!isExternal || canSeeSitePhoto) && (
        <DrawerSectionCard
          tone="cyan"
          icon={ImageIcon}
          title="Photo du site"
          subtitle="Visuel d’implantation transmis avec la demande"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {draft.attachment ? (
              <div className="relative w-full shrink-0 sm:w-52">
                <button
                  type="button"
                  onClick={() => onPreviewPhoto(draft)}
                  className="block w-full overflow-hidden rounded-xl border border-[var(--line-strong)] bg-slate-100 dark:bg-black/40"
                >
                  {imgError ? (
                    <div className="flex aspect-[4/3] items-center justify-center text-[var(--faint)]">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                  ) : (
                    <img
                      src={draft.attachment.url}
                      alt={draft.attachment.caption || draft.number}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  )}
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => (prev ? {...prev, attachment: null} : prev))}
                    title="Retirer la photo"
                    aria-label="Retirer la photo du site"
                    className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/80 text-white ring-1 ring-white/25 hover:bg-slate-950"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex aspect-[4/3] w-full shrink-0 items-center justify-center rounded-xl border border-dashed border-[var(--line-strong)] bg-slate-900/[0.02] px-3 text-center text-xs text-[var(--faint)] dark:bg-white/[0.02] sm:w-52">
                Aucune photo d’installation ajoutée par le client
              </div>
            )}

            <div className="flex-1 space-y-2.5 text-xs">
              {draft.attachment &&
                (readOnly ? (
                  <p className="text-sm text-[var(--ink-soft)]">
                    {draft.attachment.caption || draft.attachment.fileName}
                  </p>
                ) : (
                  <div>
                    <label className="mb-1 block font-medium text-[var(--ink-soft)]">Légende</label>
                    <input
                      type="text"
                      value={draft.attachment.caption}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev?.attachment
                            ? {
                                ...prev,
                                attachment: {...prev.attachment, caption: e.target.value},
                              }
                            : prev,
                        )
                      }
                      className="obs-input h-9 w-full rounded-xl px-3 text-sm"
                    />
                  </div>
                ))}

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="obs-btn h-8 rounded-full px-3 text-xs font-medium whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importer une image
                  </button>
                  <select
                    value=""
                    onChange={(e) => {
                      const chosen = SAMPLE_PHOTOS.find((p) => p.url === e.target.value);
                      if (!chosen) return;
                      setImgError(false);
                      setDraft((prev) => (prev ? {...prev, attachment: {...chosen}} : prev));
                    }}
                    aria-label="Choisir une photo de démonstration"
                    className="obs-input h-8 rounded-xl px-2.5 text-xs"
                  >
                    <option value="">Ou choisir un exemple de site…</option>
                    {SAMPLE_PHOTOS.map((p) => (
                      <option key={p.fileName} value={p.url}>
                        {p.caption}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        </DrawerSectionCard>
        )}

        {/* Notes */}
        {(!isExternal || canSeeInstructions) && (
        <DrawerSectionCard
          tone="slate"
          icon={FileText}
          title="Notes & instructions"
          subtitle={
            isExternal
              ? 'Consignes de préparation et de conditionnement PixiaTech'
              : 'Visibilité distincte entre client, équipe interne et fournisseur'
          }
        >
          {isExternal ? (
            <div className="text-sm leading-relaxed text-[var(--ink-soft)]">
              {draft.supplierNotes || 'Aucune instruction spécifique renseignée par PixiaTech.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-sky-800 dark:text-sky-300">
                  Notes client (visibles sur le PDF)
                </label>
                <textarea
                  rows={3}
                  disabled={readOnly}
                  value={draft.clientNotes}
                  onChange={(e) =>
                    setDraft((prev) => (prev ? {...prev, clientNotes: e.target.value} : prev))
                  }
                  placeholder="Conditions de pose, contraintes d’accès, validité..."
                  className="obs-input w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-amber-800 dark:text-[#f7c894]">
                  Notes internes (masquées au client et au fournisseur)
                </label>
                <textarea
                  rows={3}
                  disabled={readOnly}
                  value={draft.internalNotes}
                  onChange={(e) =>
                    setDraft((prev) => (prev ? {...prev, internalNotes: e.target.value} : prev))
                  }
                  placeholder="Remarques commerciales, négociation, suivi interne..."
                  className="obs-input w-full rounded-xl border-amber-500/30 bg-amber-500/[0.04] px-3 py-2 text-sm dark:border-amber-400/25 dark:bg-amber-400/[0.04]"
                />
              </div>
              {draft.mode === 'vente' && (
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-violet-800 dark:text-violet-300">
                    Instructions fournisseur (visibles après transmission)
                  </label>
                  <textarea
                    rows={2}
                    disabled={readOnly}
                    value={draft.supplierNotes}
                    onChange={(e) =>
                      setDraft((prev) => (prev ? {...prev, supplierNotes: e.target.value} : prev))
                    }
                    placeholder="Batch LED identique, fichier .rcfg, conditionnement..."
                    className="obs-input w-full rounded-xl px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          )}
        </DrawerSectionCard>
        )}
      </div>

      {/* Confirmation modal for updating the product catalog card (Admin only) */}
      {productUpdateTarget && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmer la mise à jour de la fiche produit"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[3px] dark:bg-black/75"
            onClick={() => setProductUpdateTarget(null)}
          />
          <div className="obs-card relative z-10 w-full max-w-md space-y-4 rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Mettre à jour la fiche produit ?
                </h3>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  <span className="font-mono">{productUpdateTarget.reference}</span> ·{' '}
                  {productUpdateTarget.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProductUpdateTarget(null)}
                aria-label="Fermer"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 text-xs dark:bg-white/[0.02]">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[var(--muted)]">Prix d’achat HT</span>
                <span className="font-mono tabular-nums text-[var(--ink)]">
                  {formatCurrency(productUpdateTarget.oldPurchaseHT)} →{' '}
                  <strong className="text-[var(--accent)]">
                    {formatCurrency(productUpdateTarget.newPurchaseHT)}
                  </strong>
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[var(--muted)]">Prix de vente HT</span>
                <span className="font-mono tabular-nums text-[var(--ink)]">
                  {formatCurrency(productUpdateTarget.oldSaleHT)} →{' '}
                  <strong className="text-[var(--accent)]">
                    {formatCurrency(productUpdateTarget.newSaleHT)}
                  </strong>
                </span>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3 text-xs text-[var(--ink-soft)] dark:bg-white/[0.02]">
              <input
                type="checkbox"
                checked={updateOpenDraftsChecked}
                onChange={(e) => setUpdateOpenDraftsChecked(e.target.checked)}
                className="mt-0.5 accent-[var(--accent)]"
              />
              <span>
                Mettre aussi à jour les <strong>estimations en cours</strong> qui utilisent ce produit.
                <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                  Les estimations déjà payées ou validées ne sont jamais modifiées.
                </span>
              </span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setProductUpdateTarget(null)}
                className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateCatalogProduct?.(
                    productUpdateTarget.reference,
                    {
                      purchasePriceHT: productUpdateTarget.newPurchaseHT,
                      salePriceHT: productUpdateTarget.newSaleHT,
                    },
                    updateOpenDraftsChecked,
                  );
                  setProductUpdateTarget(null);
                }}
                className="obs-btn-primary rounded-full px-4 py-2 text-xs font-semibold"
              >
                Confirmer la mise à jour
              </button>
            </div>
          </div>
        </div>
      )}
      <ProductTechSpecsModal
        open={Boolean(specsModalLine)}
        onClose={() => setSpecsModalLine(null)}
        line={specsModalLine}
        estimation={draft}
      />
      <PhotoPreviewModal
        preview={productPhotoPreview}
        headingPrefix="Photo du produit"
        onClose={() => setProductPhotoPreview(null)}
      />
      <PdfPreviewModal
        open={Boolean(docPreviewKind)}
        estimation={draft}
        customer={customer ?? null}
        role={role}
        warehouseAddress={settings.warehouseAddress}
        documentKind={docPreviewKind || undefined}
        hidePrint={true}
        onClose={() => setDocPreviewKind(null)}
      />
      <RentalContractModal
        open={rentalContractModal.open}
        estimation={draft}
        autoDownload={rentalContractModal.autoDownload}
        onClose={() => setRentalContractModal({open: false, autoDownload: false})}
      />
      {!isExternal && (
        <SendPdfEmailModal
          open={sendPdfOpen}
          estimation={draft}
          customer={customer ?? null}
          role={role}
          warehouseAddress={settings.warehouseAddress}
          onClose={() => setSendPdfOpen(false)}
          onSent={(payload) => {
            onPdfEmailed?.(draft, payload);
          }}
        />
      )}
    </SlideOver>
  );
}
