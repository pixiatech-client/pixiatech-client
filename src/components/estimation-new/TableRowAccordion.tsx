'use client';

import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  CreditCard,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Monitor,
  Package,
  PackageCheck,
  Phone,
  PhoneCall,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
  Truck,
  Undo2,
  User,
  UserPlus,
  Users,
  Wrench,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {ACTORS, SUPPLIERS, findCatalogProductImage, getProductImageVariants} from '@/lib/estimation-new/catalog';
import {sanitizeSharedQuestionNotes} from '@/lib/estimation-new/shared/checklist';
import {
  CHANNEL_LABELS,
  CUSTOMER_ACCESS_LABELS,
  EXPIRED_MOTIF,
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TEXT_CLASSES,
  SHIPMENT_STATUS_LABELS,
  STATUS_TEXT_CLASSES,
  getCoherentOrderStatusLabel,
  getForwarderById,
  getForwarderEffectiveStatus,
  getPreviousStepTarget,
  getSupplierEffectiveStatus,
  getSupplierPrepStatus,
  isOrderDeliveredToClient,
  isOrderStatus,
  type ActorProfile,
  type ActorRole,
  type Customer,
  type Estimation,
  type ProductLine,
  type SiteAttachment,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {LED_SHAPE_SHORT_LABELS, computeLedTechnicalSpecs} from '@/lib/estimation-new/utils/ledSpecs';
import {PhotoPreviewModal} from './PhotoPreviewModal';
import {ProductTechSpecsModal} from './ProductTechSpecsModal';
import {
  formatPartnerDate,
  getPartnerDictionary,
  translatePartnerStatusLabel,
  type PartnerLanguageCode,
} from '@/lib/estimation-new/shared/partnerI18n';
import {
  computeLinePurchaseHT,
  computeLineSaleHT,
  computeTransitDays,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  formatRentalDuration,
  toYmd,
  type FinancialTotals,
} from '@/lib/estimation-new/utils/calculations';
import {canManagePayments, computePaymentSummary} from '@/lib/estimation-new/utils/commerce';
import {formatDateLongFr, getCommittedClientDate} from '@/lib/estimation-new/utils/leadTime';
import {
  evaluateSupplierDelayCheck,
  getDisplayPrimaryRef,
  getDisplaySecondaryEstRef,
  isStatusAtOrAfterTransitaire,
  shouldShowOrderNumber,
} from '@/lib/estimation-new/shared/orderRules';
import {canMarkRentalReturned, isTestRental} from '@/lib/estimation-new/shared/rentalAlerts';
import {hasVisibleSection, isExternalPartnerRole} from '@/lib/estimation-new/utils/permissionsApi';
import {
  AvatarThumb,
  RichSelect,
  getAvatarGradient,
  getInitials,
  type RichSelectOption,
} from './RichSelect';
import {
  formatPhoneForTelHref,
  getCallbackUrgency,
  getCallOutcomeLabel,
  type CallLogEntry,
  type CallOutcome,
} from '@/lib/estimation-new/shared/calls';
import {UserAvatar} from './UserAvatar';
import {SlidingGlassTabs, type SlidingGlassTabItem} from './SlidingGlassTabs';
import {
  computeHoldCountdown,
  computeRetractionCountdown,
  hasForwarderTrackingReady,
} from '@/lib/estimation-new/shared/logistics';
import type {DossierGroupStatus, PaymentGroupStatus} from '@/lib/estimation-new/shared/pendingStatuses';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';
import {
  PendingStatusActionBanners,
  PendingStatusHeaderBadges,
} from './PendingStatusControls';

const CALL_OUTCOME_BADGE_CLASSES: Record<CallOutcome, string> = {
  client_joint:
    'border-emerald-600/45 bg-emerald-500/12 text-emerald-900 dark:border-[#4fdc9f]/45 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7]',
  pas_de_reponse:
    'border-amber-600/45 bg-amber-500/12 text-amber-900 dark:border-[#f3ad66]/45 dark:bg-[#f3ad66]/15 dark:text-[#f7c894]',
  occupe:
    'border-orange-600/45 bg-orange-500/12 text-orange-900 dark:border-orange-400/45 dark:bg-orange-400/15 dark:text-orange-200',
  rappelez_moi:
    'border-sky-600/45 bg-sky-500/12 text-sky-900 dark:border-[#6ecbff]/45 dark:bg-[#6ecbff]/15 dark:text-[#98dbff]',
  faux_numero:
    'border-rose-600/45 bg-rose-500/12 text-rose-900 dark:border-[#ff7a8a]/45 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc]',
  non_interesse:
    'border-slate-500/45 bg-slate-500/12 text-slate-900 dark:border-white/25 dark:bg-white/10 dark:text-[#e2e1eb]',
  autre:
    'border-violet-600/45 bg-violet-500/12 text-violet-900 dark:border-[#c59bff]/45 dark:bg-[#c59bff]/15 dark:text-[#dbc2ff]',
};

interface TableRowAccordionProps {
  estimation: Estimation;
  customer?: Customer;
  role: UserRole;
  currentActorName?: string;
  salesReps?: ActorProfile[];
  showPurchasePrices: boolean;
  supplierName: string;
  totals: FinancialTotals;
  countdown: {label: string; tone: 'upcoming' | 'active' | 'ended'} | null;
  isOpen: boolean;
  onAssignSales?: (estimationId: string, salesName: string) => void;
  onOpenDetails: (estimation: Estimation) => void;
  onOpenTracking: (estimation: Estimation, leg?: 'receipt' | 'shipment') => void;
  onConfirmReceipt?: (estimation: Estimation) => void;
  onRevertLastStep?: (estimation: Estimation) => void;
  onOpenPayment?: (estimation: Estimation) => void;
  onOpenRefund?: (estimation: Estimation) => void;
  onOpenHistory: (estimation: Estimation) => void;
  onOpenChat: (estimation: Estimation) => void;
  onOpenPhoto: (estimation: Estimation) => void;
  onOpenPermissions?: (estimation: Estimation) => void;
  onForwarderPickup?: (estimation: Estimation) => void;
  onForwarderDeliver?: (estimation: Estimation) => void;
  onSupplierMarkReady?: (estimation: Estimation) => void;
  onSupplierSetPrepDays?: (
    estimation: Estimation,
    days: number,
    delayReason?: string,
  ) => Promise<void>;
  supplierPrepMaxDays?: number;
  orderCalls?: CallLogEntry[];
  onCallCustomer?: (estimation: Estimation) => void;
  onOpenCallHistory?: (estimation: Estimation) => void;
  onRecreateCustomerSpace?: (estimation: Estimation) => void;
  onAdminApproveRisk?: (
    estimation: Estimation,
    decision: 'approved' | 'rejected',
    comment: string,
  ) => void;
  onRentalExtensionAction?: (input: {
    orderId: string;
    action: 'approve' | 'reject' | 'validate_payment' | 'refuse_payment' | 'revalidate_manual';
    extensionId: string;
  }) => Promise<void>;
  onMarkRentalReturned?: (estimation: Estimation) => void;
  onChangePaymentStatus?: (
    orderId: string,
    nextStatus: PaymentGroupStatus,
    reason?: string,
  ) => Promise<boolean>;
  onChangeDossierStatus?: (
    orderId: string,
    targetStatus: DossierGroupStatus,
    enabled: boolean,
    reason?: string,
  ) => Promise<boolean>;
  onMarkPaymentNotReceived?: (
    orderId: string,
    reason: string,
    sendEmail: boolean,
  ) => Promise<boolean>;
  onRequestTransfer?: (
    orderId: string,
    toSalesName: string,
    reason: string,
  ) => Promise<boolean>;
  onDecideTransfer?: (
    orderId: string,
    decision: 'approved' | 'rejected',
    comment?: string,
  ) => Promise<boolean>;
  partnerLang?: PartnerLanguageCode;
}

const MAX_PREVIEW_PRODUCTS = 4;
const MAX_VISIBLE_AVATARS = 5;

const ACTOR_BY_NAME: Record<string, ActorProfile> = Object.values(ACTORS).reduce<
  Record<string, ActorProfile>
>((acc, actor) => {
  if (!acc[actor.name] || (actor.avatarUrl && !acc[actor.name].avatarUrl)) {
    acc[actor.name] = actor;
  }
  return acc;
}, {});

const SUPPLIER_AVATAR_BY_ID: Record<string, string> = SUPPLIERS.reduce<Record<string, string>>(
  (acc, sup) => {
    if (sup.avatarUrl) acc[sup.id] = sup.avatarUrl;
    return acc;
  },
  {},
);

type PanelTone = 'sky' | 'cyan' | 'violet' | 'indigo' | 'slate';

const PANEL_TONE: Record<PanelTone, {border: string; headerBg: string; iconBg: string}> = {
  sky: {
    border: 'border-sky-600/18 dark:border-sky-400/18',
    headerBg: 'bg-sky-500/[0.05] dark:bg-sky-400/[0.06]',
    iconBg: 'bg-sky-500/14 text-sky-700 dark:bg-sky-400/16 dark:text-sky-300',
  },
  cyan: {
    border: 'border-cyan-600/18 dark:border-cyan-400/18',
    headerBg: 'bg-cyan-500/[0.05] dark:bg-cyan-400/[0.06]',
    iconBg: 'bg-cyan-500/14 text-cyan-700 dark:bg-cyan-400/16 dark:text-cyan-300',
  },
  violet: {
    border: 'border-violet-600/18 dark:border-violet-400/18',
    headerBg: 'bg-violet-500/[0.05] dark:bg-violet-400/[0.06]',
    iconBg: 'bg-violet-500/14 text-violet-700 dark:bg-violet-400/16 dark:text-violet-300',
  },
  indigo: {
    border: 'border-indigo-600/18 dark:border-indigo-400/18',
    headerBg: 'bg-indigo-500/[0.05] dark:bg-indigo-400/[0.06]',
    iconBg: 'bg-indigo-500/14 text-indigo-700 dark:bg-indigo-400/16 dark:text-indigo-300',
  },
  slate: {
    border: 'border-[var(--line)]',
    headerBg: 'bg-slate-900/[0.025] dark:bg-white/[0.03]',
    iconBg: 'bg-slate-900/[0.07] text-[var(--ink-soft)] dark:bg-white/10 dark:text-[var(--ink-soft)]',
  },
};

function AccordionCard({
  tone,
  icon: Icon,
  title,
  right,
  footer,
  className = '',
  children,
}: {
  tone: PanelTone;
  icon: LucideIcon;
  title: string;
  right?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const styles = PANEL_TONE[tone];
  return (
    <section
      className={`flex min-w-0 flex-col rounded-xl border bg-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:bg-[#11131a]/85 ${styles.border} ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-2 rounded-t-[11px] border-b border-[var(--line)] px-4 py-2.5 ${styles.headerBg}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${styles.iconBg}`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
          <h4 className="truncate text-[11.5px] font-semibold text-[var(--ink)]">{title}</h4>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      <div className="flex-1 px-4 py-3">{children}</div>
      {footer && (
        <div className="rounded-b-[11px] border-t border-[var(--line)] bg-slate-900/[0.02] px-4 py-2.5 dark:bg-white/[0.025]">
          {footer}
        </div>
      )}
    </section>
  );
}

function getCategoryFallbackIcon(category: ProductLine['category']): ReactNode {
  switch (category) {
    case 'dalle':
      return <Monitor className="h-3.5 w-3.5" strokeWidth={1.8} />;
    case 'processeur':
      return <Cpu className="h-3.5 w-3.5" strokeWidth={1.8} />;
    case 'structure':
      return <Layers className="h-3.5 w-3.5" strokeWidth={1.8} />;
    case 'service':
      return <Wrench className="h-3.5 w-3.5" strokeWidth={1.8} />;
    default:
      return <Package className="h-3.5 w-3.5" strokeWidth={1.8} />;
  }
}

interface ContributorTouch {
  id: string;
  timestamp: string;
  label: string;
  details?: string;
  kind: 'action' | 'assigned';
}

interface ContributorRecord {
  name: string;
  role: ActorRole;
  roleLabel: string;
  initials: string;
  avatarUrl?: string;
  firstAt: string;
  lastAt: string;
  touches: ContributorTouch[];
  isCurrent: boolean;
  stepIndex: number;
  stepTag: string;
}

function StackAvatar({
  contributor,
  sizeClass = 'h-8 w-8 text-[10px]',
}: {
  contributor: ContributorRecord;
  sizeClass?: string;
}) {
  const [errored, setErrored] = useState(false);
  useEffect(() => {
    setErrored(false);
  }, [contributor.avatarUrl]);

  if (contributor.avatarUrl && !errored) {
    return (
      <img
        src={contributor.avatarUrl}
        alt={contributor.name}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`h-full w-full rounded-full object-cover ${sizeClass}`}
      />
    );
  }

  const [a1, a2] = getAvatarGradient(contributor.name);
  return (
    <span
      aria-hidden="true"
      style={{background: `linear-gradient(135deg, ${a1}, ${a2})`}}
      className={`inline-flex h-full w-full items-center justify-center rounded-full font-semibold tracking-tight text-[#12131a] ${sizeClass}`}
    >
      {contributor.initials || getInitials(contributor.name)}
    </span>
  );
}

function firstNameOf(fullName?: string | null): string {
  const clean = typeof fullName === 'string' ? fullName.trim() : '';
  return clean ? clean.split(/\s+/)[0] || clean : 'Conseiller';
}

export function TableRowAccordion({
  estimation,
  customer,
  role,
  currentActorName,
  salesReps = [],
  showPurchasePrices,
  supplierName,
  totals,
  countdown,
  isOpen,
  onAssignSales,
  onOpenDetails,
  onOpenTracking,
  onConfirmReceipt,
  onRevertLastStep,
  onOpenPayment,
  onOpenRefund,
  onOpenHistory,
  onOpenChat,
  onOpenPhoto,
  onOpenPermissions,
  onForwarderPickup,
  onForwarderDeliver,
  onSupplierMarkReady,
  onSupplierSetPrepDays,
  supplierPrepMaxDays,
  orderCalls = [],
  onCallCustomer,
  onOpenCallHistory,
  onRecreateCustomerSpace,
  onAdminApproveRisk,
  onRentalExtensionAction,
  onChangePaymentStatus,
  onChangeDossierStatus,
  onMarkPaymentNotReceived,
  onRequestTransfer,
  onDecideTransfer,
  onMarkRentalReturned,
  partnerLang = 'fr',
}: TableRowAccordionProps) {
  const {lang: appLang, tl} = useAppLang();
  const effectiveLang: PartnerLanguageCode = partnerLang !== 'fr' ? partnerLang : appLang;
  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const isExternal = isExternalPartnerRole(role);
  const pDict = getPartnerDictionary(effectiveLang);
  const trStatus = (label: string) =>
    isExternal && effectiveLang !== 'fr'
      ? translatePartnerStatusLabel(label, effectiveLang)
      : tl(label);
  const isClient = role === 'client';
  const isInternal = !isExternal && !isClient;
  const isAdmin = role === 'admin';
  const canCall = isAdmin || role === 'commercial';
  const [prepDaysDraft, setPrepDaysDraft] = useState<string>(() =>
    String(estimation.supplierExpectedDays ?? supplierPrepMaxDays ?? 3),
  );
  const [prepDelayReason, setPrepDelayReason] = useState<string>('');
  const [prepDaysSaving, setPrepDaysSaving] = useState(false);

  useEffect(() => {
    setPrepDaysDraft(String(estimation.supplierExpectedDays ?? supplierPrepMaxDays ?? 3));
    setPrepDelayReason('');
  }, [estimation.supplierExpectedDays, supplierPrepMaxDays, estimation.id]);

  const parsedPrepDays = Math.round(Number(prepDaysDraft));
  const plannedSupplierDaysForCheck =
    estimation.supplierPlannedLeadDays ??
    (estimation.leadTime?.supplierLeadDays > 0 ? estimation.leadTime.supplierLeadDays : 10);
  const supplierHistoricalStats =
    typeof estimation.supplierHistoryAvgDays === 'number' &&
    typeof estimation.supplierHistorySampleCount === 'number' &&
    estimation.supplierHistorySampleCount > 0
      ? {
          avgDays: estimation.supplierHistoryAvgDays,
          sampleCount: estimation.supplierHistorySampleCount,
        }
      : null;
  const supplierDelayCheck = Number.isFinite(parsedPrepDays) && parsedPrepDays >= 1
    ? evaluateSupplierDelayCheck(parsedPrepDays, plannedSupplierDaysForCheck, supplierHistoricalStats)
    : null;
  const supplierDelayReasonMissing =
    Boolean(supplierDelayCheck?.requiresReason) && !prepDelayReason.trim();

  const handleSavePrepDays = async () => {
    if (!onSupplierSetPrepDays || prepDaysSaving) return;
    if (!Number.isFinite(parsedPrepDays) || parsedPrepDays < 1 || parsedPrepDays > 180) return;
    if (supplierDelayReasonMissing) return;
    setPrepDaysSaving(true);
    try {
      await onSupplierSetPrepDays(
        estimation,
        parsedPrepDays,
        supplierDelayCheck?.requiresReason ? prepDelayReason.trim() : undefined,
      );
      setPrepDelayReason('');
    } finally {
      setPrepDaysSaving(false);
    }
  };

  const client = estimation.client ?? ({} as Estimation['client']);
  const latestCall = isInternal && orderCalls.length > 0 ? orderCalls[0] : null;
  const latestCallUrgency = latestCall ? getCallbackUrgency(latestCall.callbackAt) : null;
  const hasPhone = Boolean(client.phone && client.phone.trim());
  const telHref = hasPhone ? formatPhoneForTelHref(client.phone) : '';

  const canSeeIdentity = hasVisibleSection(estimation, role, 'clientIdentity');
  const canSeeAddress = hasVisibleSection(estimation, role, 'deliveryAddress');
  const canSeeProducts = hasVisibleSection(estimation, role, 'products');
  const canSeeProductPhotos = hasVisibleSection(estimation, role, 'productPhotos');
  const canSeePurchasePrice = hasVisibleSection(estimation, role, 'purchasePriceHT');
  const canSeeLeadTimes = hasVisibleSection(estimation, role, 'leadTimes');
  const canSeeSitePhoto = hasVisibleSection(estimation, role, 'sitePhoto');
  const canSeeInstructions = hasVisibleSection(estimation, role, 'supplierInstructions');

  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [trailOpen, setTrailOpen] = useState(false);
  const [focusedName, setFocusedName] = useState<string | null>(null);
  const [adminDecisionComment, setAdminDecisionComment] = useState('');
  const [specsModalLine, setSpecsModalLine] = useState<ProductLine | null>(null);
  const [failedProductImgUrls, setFailedProductImgUrls] = useState<Record<string, boolean>>({});
  const [productPhotoPreview, setProductPhotoPreview] = useState<{
    attachment: SiteAttachment;
    dossierNumber: string;
    clientLabel: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setHoveredName(null);
      setTrailOpen(false);
      setFocusedName(null);
    }
  }, [isOpen]);

  const effectiveStatus = isSupplier
    ? (getSupplierEffectiveStatus(estimation) ?? estimation.status)
    : isForwarder
      ? (getForwarderEffectiveStatus(estimation) ?? estimation.status)
      : estimation.status;
  const isLocation = !isExternal && estimation.mode === 'location';
  const showCmd = shouldShowOrderNumber(effectiveStatus) && Boolean(estimation.orderNumber);
  const isOrder = showCmd || isOrderStatus(effectiveStatus);
  const tabIndex = isOpen ? 0 : -1;
  const paymentSummary = isExternal ? null : computePaymentSummary(estimation);
  const committedDate =
    !isExternal && estimation.leadTime ? getCommittedClientDate(estimation.leadTime) : undefined;
  const products = Array.isArray(estimation.products) ? estimation.products : [];
  const shipments = Array.isArray(estimation.shipments) ? estimation.shipments : [];
  const history = Array.isArray(estimation.history) ? estimation.history : [];
  const tracking = estimation.tracking;
  const trackingEvents = Array.isArray(tracking?.events) ? tracking.events : [];
  const primaryShipment = shipments[0];
  const supplierAvatarUrl = estimation.supplierId
    ? SUPPLIER_AVATAR_BY_ID[estimation.supplierId]
    : undefined;
  const assignedForwarder = estimation.forwarderId
    ? getForwarderById(estimation.forwarderId)
    : undefined;

  const visibleHistoryCount = isExternal
    ? history.filter((h) => !h.internalOnly).length
    : history.length;

  const latestEvent =
    trackingEvents.length > 0
      ? [...trackingEvents].sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
        )[0]
      : null;

  const actualTransit = computeTransitDays(tracking?.shippedDate || '', tracking?.receivedDate || '');
  const plannedTransit =
    !isExternal || canSeeLeadTimes
      ? computeTransitDays(tracking?.shippedDate || '', tracking?.estimatedDeliveryDate || '')
      : null;
  const transitLabel =
    actualTransit !== null && actualTransit >= 0
      ? `${actualTransit} j de transit`
      : plannedTransit !== null && plannedTransit >= 0
        ? `~${plannedTransit} j estimés`
        : null;

  const previewProducts = products.slice(0, MAX_PREVIEW_PRODUCTS);
  const remainingProducts = Math.max(0, products.length - MAX_PREVIEW_PRODUCTS);

  const canViewOrderHistory = isAdmin;

  const canForwarderOpenLogistics =
    Boolean(estimation.pickedUpAt) || estimation.status === 'en_livraison';

  const showTrackingButton =
    !isSupplier &&
    !isLocation &&
    (isForwarder
      ? Boolean(estimation.pickedUpAt) && !estimation.deliveredAt
      : role === 'entrepot'
        ? estimation.status === 'reception_confirmee' || estimation.status === 'livraison_client'
        : isStatusAtOrAfterTransitaire(effectiveStatus));

  const showChatButton =
    !isForwarder && Boolean(estimation.supplierId || estimation.status === 'retourne');
  const unread = isSupplier
    ? (estimation.unreadForSupplier ?? 0)
    : isInternal
      ? (estimation.unreadForInternal ?? 0)
      : 0;

  const visibleNotes = useMemo(() => {
    const list: Array<{
      key: string;
      title: string;
      body: string;
      tone: 'client' | 'supplier' | 'internal';
    }> = [];
    if (!isExternal && estimation.clientNotes) {
      list.push({
        key: 'client',
        title: 'Note client',
        body: estimation.clientNotes,
        tone: 'client',
      });
    }
    if (!isClient && estimation.supplierNotes && (!isExternal || canSeeInstructions)) {
      list.push({
        key: 'supplier',
        title: isExternal ? 'Instructions de préparation' : 'Note fournisseur',
        body: estimation.supplierNotes,
        tone: 'supplier',
      });
    }
    if (isInternal && estimation.internalNotes) {
      list.push({
        key: 'internal',
        title: 'Note interne',
        body: estimation.internalNotes,
        tone: 'internal',
      });
    }
    return list;
  }, [
    isExternal,
    isClient,
    isInternal,
    canSeeInstructions,
    estimation.clientNotes,
    estimation.supplierNotes,
    estimation.internalNotes,
  ]);

  const sharedTechInfoCount = useMemo(() => {
    if (!isExternal || !Array.isArray(estimation.sharedQuestionNotes)) return 0;
    return sanitizeSharedQuestionNotes(estimation.sharedQuestionNotes).length;
  }, [isExternal, estimation.sharedQuestionNotes]);

  // Build chronological contributor sequence strictly for internal views.
  const contributors = useMemo<ContributorRecord[]>(() => {
    if (!isInternal) return [];
    const map = new Map<
      string,
      Omit<ContributorRecord, 'isCurrent' | 'stepIndex' | 'stepTag'>
    >();

    const repByName = new Map<string, ActorProfile>();
    for (const rep of salesReps) repByName.set(rep.name, rep);

    const upsertPerson = (
      name: string,
      timestamp: string,
      seed?: Partial<ActorProfile>,
    ) => {
      const cleanName = name.trim();
      if (!cleanName) return null;
      const known = repByName.get(cleanName) || ACTOR_BY_NAME[cleanName];
      const existing = map.get(cleanName);
      if (existing) {
        if (new Date(timestamp).getTime() < new Date(existing.firstAt).getTime()) {
          existing.firstAt = timestamp;
        }
        if (new Date(timestamp).getTime() > new Date(existing.lastAt).getTime()) {
          existing.lastAt = timestamp;
        }
        if (!existing.avatarUrl) {
          existing.avatarUrl = seed?.avatarUrl || known?.avatarUrl;
        }
        return existing;
      }
      const created: Omit<ContributorRecord, 'isCurrent' | 'stepIndex' | 'stepTag'> = {
        name: cleanName,
        role: seed?.role || known?.role || 'commercial',
        roleLabel: seed?.roleLabel || known?.roleLabel || 'Collaborateur',
        initials: seed?.initials || known?.initials || getInitials(cleanName),
        avatarUrl: seed?.avatarUrl || known?.avatarUrl,
        firstAt: timestamp,
        lastAt: timestamp,
        touches: [],
      };
      map.set(cleanName, created);
      return created;
    };

    const sortedHistory = [...history].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    for (const entry of sortedHistory) {
      if (entry.author.role !== 'system') {
        const rec = upsertPerson(entry.author.name, entry.timestamp, entry.author);
        rec?.touches.push({
          id: entry.id,
          timestamp: entry.timestamp,
          label: entry.actionLabel,
          details: entry.details,
          kind: 'action',
        });
      }

      if (entry.actionLabel === 'Assignation commerciale' && entry.changes?.length) {
        for (const ch of entry.changes) {
          const target = ch.to?.trim();
          if (target && target !== 'Non assigné' && target !== 'Vide') {
            const rec = upsertPerson(target, entry.timestamp);
            rec?.touches.push({
              id: `${entry.id}-assign-${target}`,
              timestamp: entry.timestamp,
              label: 'Assigné au dossier',
              details: `Affecté par ${entry.author.name}`,
              kind: 'assigned',
            });
          }
        }
      }
    }

    if (estimation.assignedSalesName && !map.has(estimation.assignedSalesName.trim())) {
      const ts = estimation.updatedAt || estimation.createdAt;
      const rec = upsertPerson(estimation.assignedSalesName, ts);
      rec?.touches.push({
        id: `current-assign-${estimation.id}`,
        timestamp: ts,
        label: 'Assigné au dossier',
        details: 'Responsable commercial actuel',
        kind: 'assigned',
      });
    }

    // Fallback to system events only when no human has touched the dossier yet.
    if (map.size === 0) {
      for (const entry of sortedHistory) {
        const rec = upsertPerson(entry.author.name, entry.timestamp, entry.author);
        rec?.touches.push({
          id: entry.id,
          timestamp: entry.timestamp,
          label: entry.actionLabel,
          details: entry.details,
          kind: 'action',
        });
      }
    }

    const ordered = Array.from(map.values()).sort(
      (a, b) => new Date(a.firstAt).getTime() - new Date(b.firstAt).getTime(),
    );

    return ordered.map((item, idx) => {
      const touchesDesc = [...item.touches].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
      const hasDirectAction = item.touches.some((t) => t.kind === 'action');
      const stepTag =
        idx === 0 ? 'Initial' : hasDirectAction ? 'Reprise' : 'Assigné';
      return {
        ...item,
        touches: touchesDesc,
        isCurrent: Boolean(
          estimation.assignedSalesName && item.name === estimation.assignedSalesName,
        ),
        stepIndex: idx + 1,
        stepTag,
      };
    });
  }, [
    isInternal,
    estimation.history,
    estimation.assignedSalesName,
    estimation.updatedAt,
    estimation.createdAt,
    estimation.id,
    salesReps,
  ]);

  const visibleContributors = contributors.slice(0, MAX_VISIBLE_AVATARS);
  const overflowContributors = Math.max(0, contributors.length - MAX_VISIBLE_AVATARS);
  const hoveredContributor = hoveredName
    ? contributors.find((c) => c.name === hoveredName) ?? null
    : null;

  const assignedProfile = estimation.assignedSalesName
    ? salesReps.find((r) => r.name === estimation.assignedSalesName) ||
      ACTOR_BY_NAME[estimation.assignedSalesName]
    : undefined;

  const isAssignedToCurrentUser = Boolean(
    currentActorName &&
      estimation.assignedSalesName &&
      estimation.assignedSalesName === currentActorName,
  );

  const canAdminAssign =
    isAdmin &&
    Boolean(onAssignSales) &&
    !estimation.isLocked &&
    estimation.status !== 'corbeille';

  const assignSelectOptions = useMemo<RichSelectOption[]>(() => {
    if (!canAdminAssign) return [];
    const base: RichSelectOption[] = [
      {
        value: '',
        label: 'Non assigné',
        sublabel: 'Disponible pour toute l’équipe',
        mutedAvatar: true,
      },
      ...salesReps.map(
        (rep): RichSelectOption => ({
          value: rep.name,
          label: rep.name === currentActorName ? `${rep.name} (moi)` : rep.name,
          sublabel: rep.email,
          searchText: `${rep.name} ${rep.email} ${rep.roleLabel}`,
          imageUrl: rep.avatarUrl,
          fallbackSeed: rep.name,
          fallbackInitials: rep.initials,
        }),
      ),
    ];
    if (
      estimation.assignedSalesName &&
      !salesReps.some((rep) => rep.name === estimation.assignedSalesName)
    ) {
      const known = ACTOR_BY_NAME[estimation.assignedSalesName];
      base.push({
        value: estimation.assignedSalesName,
        label: estimation.assignedSalesName,
        sublabel: known?.email || known?.roleLabel || 'Ancien responsable',
        imageUrl: known?.avatarUrl,
        fallbackSeed: estimation.assignedSalesName,
        fallbackInitials: known?.initials,
      });
    }
    return base;
  }, [canAdminAssign, salesReps, currentActorName, estimation.assignedSalesName]);

  const showBottomRow = visibleNotes.length > 0 || isInternal || sharedTechInfoCount > 0;
  const showClientCard = !isSupplier || canSeeIdentity || canSeeAddress;

  const accessBadge =
    !isExternal && customer ? (
      <span
        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          customer.accessStatus === 'active'
            ? 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/14 dark:text-[#4fdc9f]'
            : customer.accessStatus === 'disabled'
              ? 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/14 dark:text-[#ff7a8a]'
              : 'bg-amber-500/12 text-amber-800 dark:bg-amber-400/14 dark:text-[#f3ad66]'
        }`}
      >
        Accès : {CUSTOMER_ACCESS_LABELS[customer.accessStatus]}
      </span>
    ) : null;

  const assigneeFooter = isInternal ? (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
          Commercial assigné
        </span>
        {!canAdminAssign && (
          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--faint)]">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            Admin uniquement
          </span>
        )}
      </div>
      {canAdminAssign ? (
        <RichSelect
          ariaLabel={`Commercial assigné pour ${estimation.number}`}
          value={estimation.assignedSalesName}
          onChange={(nextName) => onAssignSales?.(estimation.id, nextName)}
          searchable
          searchPlaceholder="Rechercher un commercial…"
          dropdownMode="inline"
          mediaShape="circle"
          mediaSize="sm"
          options={assignSelectOptions}
        />
      ) : (
        <div
          title={
            estimation.assignedSalesName
              ? `Assigné à ${estimation.assignedSalesName} — affectation réservée à l’administrateur`
              : 'Non assigné — affectation réservée à l’administrateur'
          }
          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
            isAssignedToCurrentUser
              ? 'border-emerald-600/25 bg-emerald-500/[0.08] dark:border-emerald-400/25 dark:bg-emerald-400/[0.08]'
              : 'border-[var(--line)] bg-white/60 dark:bg-white/[0.025]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <AvatarThumb
              src={assignedProfile?.avatarUrl}
              alt={estimation.assignedSalesName || 'Non assigné'}
              fallbackSeed={estimation.assignedSalesName || 'Libre'}
              fallbackInitials={assignedProfile?.initials}
              muted={!estimation.assignedSalesName}
              size="sm"
            />
            <div className="min-w-0">
              <p className="truncate text-[11.5px] font-medium text-[var(--ink)]">
                {estimation.assignedSalesName || 'Non assigné'}
              </p>
              <p className="truncate text-[10px] text-[var(--muted)]">
                Affectation réservée à l’administrateur
              </p>
            </div>
          </div>
          {isAssignedToCurrentUser && (
            <span className="shrink-0 rounded-full bg-emerald-600/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-[#4fdc9f]/16 dark:text-[#6ee7b7]">
              Moi
            </span>
          )}
        </div>
      )}
    </div>
  ) : undefined;

  const totalsFooter = isExternal ? (
    canSeePurchasePrice ? (
      <dl className="space-y-1 tabular-nums">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[11.5px] font-semibold text-[var(--ink)]">Total achat HT</dt>
          <dd className="font-mono text-[13px] font-semibold text-[var(--ink)]">
            {formatCurrency(
              typeof estimation.purchaseTotalHT === 'number'
                ? estimation.purchaseTotalHT
                : totals.purchaseSubtotalHT,
            )}
          </dd>
        </div>
      </dl>
    ) : undefined
  ) : (
    <dl className="space-y-1 tabular-nums">
      <div className="flex items-baseline justify-between gap-3 text-[11px] text-[var(--muted)]">
        <dt>Total HT</dt>
        <dd className="font-mono text-[var(--ink-soft)]">{formatCurrency(totals.totalHT)}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-[12px] font-semibold text-[var(--ink)]">Total TTC</dt>
        <dd className="font-mono text-[13.5px] font-bold tracking-tight text-[var(--ink)]">
          {formatCurrency(totals.totalTTC)}
        </dd>
      </div>
      {paymentSummary && paymentSummary.netPaidTTC > 0.01 && (
        <div className="flex items-baseline justify-between gap-3 text-[10.5px] text-[var(--muted)]">
          <dt>Réglé / Reste</dt>
          <dd className="font-mono text-[var(--ink-soft)]">
            {formatCurrency(paymentSummary.netPaidTTC)} /{' '}
            {formatCurrency(paymentSummary.remainingTTC)}
          </dd>
        </div>
      )}
      {showPurchasePrices && (
        <div className="flex items-baseline justify-between gap-3 text-[10.5px] text-[var(--muted)]">
          <dt>Marge brute HT</dt>
          <dd
            className={`font-mono font-medium ${
              totals.grossMarginHT >= 0
                ? 'text-emerald-700 dark:text-[#4fdc9f]'
                : 'text-rose-700 dark:text-[#ff7a8a]'
            }`}
          >
            {formatCurrency(totals.grossMarginHT)} (
            {totals.marginRatePercent.toFixed(1).replace('.', ',')} %)
          </dd>
        </div>
      )}
    </dl>
  );

  return (
    <div
      className="est-acc"
      data-open={isOpen ? 'true' : 'false'}
      aria-hidden={!isOpen}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="est-acc__inner">
        <div className="mx-2.5 border-t border-[var(--line)] bg-slate-900/[0.02] px-3 py-4 text-xs dark:bg-white/[0.016] sm:px-5">
          {/* Compact header summary line */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 pb-3.5 text-[11px] text-[var(--muted)] tabular-nums">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`font-semibold ${STATUS_TEXT_CLASSES[effectiveStatus]}`}>
                {trStatus(getCoherentOrderStatusLabel(estimation, effectiveStatus, role))}
              </span>
              <span aria-hidden="true" className="text-[var(--faint)]">
                ·
              </span>
              <span className="font-medium text-[var(--ink-soft)]">
                {isExternal && effectiveLang !== 'fr'
                  ? pDict.statusOrder
                  : `${tl(isOrder ? 'Commande' : 'Estimation')} (${tl(estimation.mode === 'vente' ? 'Vente' : 'Location')})`}
              </span>
              <span aria-hidden="true" className="text-[var(--faint)]">
                ·
              </span>
              <span className="font-mono font-medium text-[var(--ink)]">
                {!isExternal && getDisplaySecondaryEstRef(estimation)
                  ? `${getDisplayPrimaryRef(estimation)} / ${getDisplaySecondaryEstRef(estimation)}`
                  : getDisplayPrimaryRef(estimation)}
              </span>
              {!isExternal && isTestRental(estimation) && (
                <span className="inline-flex shrink-0 items-center rounded-full border border-dashed border-amber-500/60 bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-bold uppercase leading-none tracking-wide text-amber-800 dark:border-amber-400/50 dark:bg-amber-400/15 dark:text-amber-200">
                  {tl('Mode test')}
                </span>
              )}
              {!isExternal && (
                <span className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-soft)] dark:bg-white/[0.07]">
                  v{estimation.currentVersion}
                </span>
              )}
              {!isExternal && estimation.channel && <span>{tl(CHANNEL_LABELS[estimation.channel])}</span>}
              {!isExternal && paymentSummary && (
                <>
                  <span aria-hidden="true" className="text-[var(--faint)]">
                    ·
                  </span>
                  <PendingStatusHeaderBadges
                    estimation={estimation}
                    role={role}
                    currentActorName={currentActorName}
                    tabIndex={tabIndex}
                    onChangePaymentStatus={onChangePaymentStatus}
                    onChangeDossierStatus={onChangeDossierStatus}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-[var(--muted)]">
              <span>
                {effectiveLang !== 'fr'
                  ? `${pDict.createdCol} ${formatPartnerDate(estimation.createdAt, effectiveLang)}`
                  : `Créé le ${formatDateTime(estimation.createdAt)}`}
              </span>
              <span aria-hidden="true" className="text-[var(--faint)]">
                ·
              </span>
              <span>
                {effectiveLang !== 'fr'
                  ? `${pDict.updatedLabel} ${formatPartnerDate(estimation.updatedAt, effectiveLang)}`
                  : `Maj ${formatDateTime(estimation.updatedAt)}`}
              </span>
              {isLocation &&
                onMarkRentalReturned &&
                canMarkRentalReturned(estimation, role, currentActorName) && (
                  <button
                    type="button"
                    onClick={() => onMarkRentalReturned(estimation)}
                    className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/35 transition-colors hover:bg-emerald-600/20 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7] dark:ring-[#4fdc9f]/40 dark:hover:bg-[#4fdc9f]/25 cursor-pointer whitespace-nowrap"
                  >
                    <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{tl('Matériel récupéré')}</span>
                  </button>
                )}
            </div>
          </div>

          {isInternal && (
            <PendingStatusActionBanners
              estimation={estimation}
              role={role}
              currentActorName={currentActorName}
              salesReps={salesReps}
              tabIndex={tabIndex}
              onOpenPayment={onOpenPayment}
              onMarkPaymentNotReceived={onMarkPaymentNotReceived}
              onRequestTransfer={onRequestTransfer}
              onDecideTransfer={onDecideTransfer}
            />
          )}

          {/* Pending admin validation banner (red risk level) */}
          {isInternal &&
            (estimation.status === 'en_attente_validation_admin' ||
              estimation.adminApproval?.status === 'pending') && (
              <div className="mb-3.5 rounded-xl border border-rose-600/40 bg-rose-500/10 p-3 dark:border-rose-400/40 dark:bg-rose-500/12">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-600/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[12px] font-semibold text-rose-900 dark:text-rose-100">
                        Validation administrateur requise
                      </p>
                      <p className="mt-0.5 text-[11px] text-rose-800/90 dark:text-rose-200/85">
                        {estimation.adminApproval?.reason === 'remise'
                          ? 'Niveau de risque rouge détecté sur la remise globale.'
                          : estimation.adminApproval?.reason === 'les_deux'
                            ? 'Niveau de risque rouge détecté sur l’acompte et la remise globale.'
                            : 'Niveau de risque rouge détecté sur l’acompte.'}{' '}
                        {estimation.adminApproval?.requestedBy
                          ? `Demandé par ${estimation.adminApproval.requestedBy}`
                          : 'En attente de décision.'}
                        {estimation.adminApproval?.requestedAt
                          ? ` · ${formatDateTime(estimation.adminApproval.requestedAt)}`
                          : ''}
                        {estimation.adminApproval?.requestedDepositMode &&
                        estimation.adminApproval?.requestedDepositValue
                          ? ` · Acompte demandé : ${
                              estimation.adminApproval.requestedDepositMode === 'percent'
                                ? `${estimation.adminApproval.requestedDepositValue} %`
                                : formatCurrency(estimation.adminApproval.requestedDepositValue)
                            }`
                          : ''}
                      </p>
                      {estimation.adminApproval?.requestNote && (
                        <p className="mt-1.5 rounded-lg border border-rose-500/25 bg-white/50 px-2.5 py-1 text-[11px] text-rose-950 dark:bg-black/25 dark:text-rose-100">
                          Justification : « {estimation.adminApproval.requestNote} »
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                {isAdmin && onAdminApproveRisk && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-rose-600/20 pt-2.5 dark:border-rose-400/20">
                    <input
                      type="text"
                      tabIndex={tabIndex}
                      value={adminDecisionComment}
                      onChange={(e) => setAdminDecisionComment(e.target.value)}
                      placeholder="Commentaire facultatif pour l’équipe…"
                      className="obs-input h-8 min-w-[200px] flex-1 rounded-lg px-2.5 text-[11.5px]"
                    />
                    <button
                      type="button"
                      tabIndex={tabIndex}
                      onClick={() => {
                        onAdminApproveRisk(estimation, 'approved', adminDecisionComment.trim());
                        setAdminDecisionComment('');
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-rose-800 dark:bg-rose-500 dark:hover:bg-rose-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Valider</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={tabIndex}
                      onClick={() => {
                        onAdminApproveRisk(estimation, 'rejected', adminDecisionComment.trim());
                        setAdminDecisionComment('');
                      }}
                      className="obs-btn h-8 rounded-full px-3.5 text-xs font-medium text-rose-800 dark:text-rose-200"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Refuser</span>
                    </button>
                  </div>
                )}
              </div>
            )}

          {isInternal &&
            estimation.status !== 'en_attente_validation_admin' &&
            estimation.adminApproval?.status === 'rejected' && (
              <div className="mb-3.5 rounded-xl border border-rose-600/45 bg-rose-500/10 p-3 dark:border-[#ff7a8a]/45 dark:bg-[#ff7a8a]/12">
                <div className="flex items-start gap-2.5">
                  <XCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-[#ff7a8a]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-rose-950 dark:text-[#ffd1d7]">
                      Validation refusée par l’administrateur
                      {estimation.adminApproval.decidedBy
                        ? ` · ${estimation.adminApproval.decidedBy}`
                        : ''}
                      {estimation.adminApproval.decidedAt
                        ? ` · ${formatDateTime(estimation.adminApproval.decidedAt)}`
                        : ''}
                    </p>
                    <p className="mt-0.5 text-[11.5px] font-medium text-rose-900 dark:text-[#ffb3bc]">
                      {estimation.adminApproval.comment
                        ? `« ${estimation.adminApproval.comment} »`
                        : 'L’administrateur a refusé cet acompte.'}{' '}
                      <span className="font-normal opacity-90">
                        Augmentez l’acompte (ou passez en paiement intégral) dans Paiement & facture.
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}

          {/* All-visible elevated cards shell — zero clicking needed, weighted columns for easy scanning */}
          <div className="rounded-2xl border border-[var(--line)] bg-slate-900/[0.018] p-3 dark:bg-black/25 sm:p-3.5">
            <div
              className={`grid grid-cols-1 items-stretch gap-3 ${
                showClientCard
                  ? 'md:grid-cols-2 xl:grid-cols-[minmax(250px,0.9fr)_minmax(290px,1.05fr)_minmax(360px,1.3fr)]'
                  : 'lg:grid-cols-[minmax(300px,0.95fr)_minmax(360px,1.25fr)]'
              }`}
            >
              {/* Card 1: Client & contact (hidden for Supplier when unshared so no "Client masqué" card appears) */}
              {showClientCard && (
                <AccordionCard
                  tone="sky"
                  icon={isExternal && !canSeeIdentity ? Building2 : User}
                  title={tl(isExternal ? 'Destinataire & livraison' : 'Client & contact')}
                  right={accessBadge}
                  footer={assigneeFooter}
                >
              {isExternal ? (
                !canSeeIdentity && !canSeeAddress ? (
                  <p className="flex items-center gap-2 text-[11.5px] text-[var(--muted)]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]" aria-hidden="true" />
                    <span>Informations masquées par l’administrateur</span>
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {canSeeIdentity ? (
                      <>
                        <div>
                          <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                            {client.company || client.name || 'Client non renseigné'}
                          </p>
                          {client.company && client.name && (
                            <p className="mt-0.5 text-[11.5px] text-[var(--ink-soft)]">
                              {client.name}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1.5 text-[11.5px] text-[var(--ink-soft)]">
                          {client.phone && (
                            <p className="flex items-center gap-2 tabular-nums">
                              <Phone
                                className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]"
                                aria-hidden="true"
                              />
                              <span>{client.phone}</span>
                            </p>
                          )}
                          {client.email && (
                            <p className="flex items-center gap-2 break-all">
                              <Mail
                                className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]"
                                aria-hidden="true"
                              />
                              <span>{client.email}</span>
                            </p>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="flex items-center gap-1.5 text-[11.5px] text-[var(--muted)]">
                        <Lock className="h-3 w-3 shrink-0 text-[var(--faint)]" aria-hidden="true" />
                        <span>Identité client masquée</span>
                      </p>
                    )}

                    {canSeeAddress && (
                      <div className="space-y-0.5 text-[11.5px] text-[var(--ink-soft)]">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                          {estimation.visibleDeliveryLabel ||
                            (estimation.deliveryDestination === 'client'
                              ? 'Adresse client'
                              : 'Entrepôt PixiaTech')}
                        </p>
                        <p className="flex items-start gap-2">
                          <MapPin
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--faint)]"
                            aria-hidden="true"
                          />
                          <span>
                            {estimation.visibleDeliveryAddress ||
                              client.address ||
                              'Adresse non renseignée'}
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                      {client.company || client.name || 'Client non renseigné'}
                    </p>
                    {client.company && client.name && (
                      <p className="mt-0.5 text-[11.5px] text-[var(--ink-soft)]">{client.name}</p>
                    )}
                  </div>
                  <div className="space-y-1.5 text-[11.5px] text-[var(--ink-soft)]">
                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                      <Phone
                        className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]"
                        aria-hidden="true"
                      />
                      <span className="select-text">{client.phone || 'Non renseigné'}</span>
                      {canCall && onCallCustomer && (
                        hasPhone ? (
                          <a
                            href={telHref || undefined}
                            tabIndex={tabIndex}
                            title={`Appeler ${client.phone}`}
                            aria-label={`Appeler ${client.name || client.company || 'le client'} au ${client.phone}`}
                            onClick={(e) => {
                              const isMobile =
                                typeof navigator !== 'undefined' &&
                                /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
                              if (!isMobile) {
                                // On desktop let the OS attempt tel:, and also trigger modal + fallback copy.
                                window.setTimeout(() => onCallCustomer(estimation), 0);
                              } else {
                                onCallCustomer(estimation);
                              }
                              e.stopPropagation();
                            }}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-600/25 bg-emerald-500/12 text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:border-[#4fdc9f]/30 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7] dark:hover:bg-[#4fdc9f]/25"
                          >
                            <PhoneCall className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled
                            tabIndex={-1}
                            title="Aucun numéro de téléphone renseigné"
                            aria-label="Aucun numéro de téléphone renseigné"
                            className="inline-flex h-6 w-6 shrink-0 cursor-not-allowed items-center justify-center rounded-full border border-[var(--line)] bg-slate-900/[0.04] text-[var(--faint)] opacity-50 dark:bg-white/[0.04]"
                          >
                            <PhoneCall className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )
                      )}
                    </div>
                    {isInternal && latestCall && (
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg border border-[var(--line)] bg-slate-900/[0.025] px-2.5 py-1.5 text-[10.5px] text-[var(--muted)] dark:bg-white/[0.03]">
                        <span className="font-semibold text-[var(--ink-soft)]">
                          Dernier appel
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-semibold leading-none ${CALL_OUTCOME_BADGE_CLASSES[latestCall.outcome]}`}
                        >
                          {getCallOutcomeLabel(latestCall.outcome, latestCall.otherLabel)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDateShort(latestCall.calledAt)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--ink-soft)]">
                          <UserAvatar
                            name={latestCall.callerName || 'Conseiller'}
                            src={latestCall.callerAvatarUrl}
                            initials={latestCall.callerInitials}
                            size="xs"
                          />
                          {firstNameOf(latestCall.callerName)}
                        </span>
                        {latestCall.callbackAt && (
                          <span
                            className={`ml-auto font-mono font-semibold tabular-nums ${
                              latestCallUrgency === 'overdue'
                                ? 'text-rose-700 dark:text-[#ff7a8a]'
                                : latestCallUrgency === 'today'
                                  ? 'text-amber-700 dark:text-[#f3ad66]'
                                  : 'text-sky-700 dark:text-[#6ecbff]'
                            }`}
                          >
                            {latestCallUrgency === 'overdue' ? 'Rappel en retard ' : 'Rappel '}
                            {formatDateShort(latestCall.callbackAt)}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-all">
                      <Mail
                        className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]"
                        aria-hidden="true"
                      />
                      <span>{client.email || 'Aucun e-mail'}</span>
                      <span
                        className={`inline-flex items-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap ${
                          client.emailVerified
                            ? 'text-emerald-700 dark:text-[#4fdc9f]'
                            : 'text-amber-700 dark:text-[#f3ad66]'
                        }`}
                      >
                        {client.emailVerified ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {client.emailVerified ? 'Vérifié' : 'Non vérifié'}
                      </span>
                    </p>
                    <p className="flex items-start gap-2">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--faint)]"
                        aria-hidden="true"
                      />
                      <span>{client.address || 'Adresse non renseignée'}</span>
                    </p>
                    {!client.sameBillingAsShipping &&
                      client.billingAddress &&
                      client.billingAddress !== client.address && (
                        <p className="pl-5 text-[10.5px] text-[var(--muted)]">
                          Facturation : {client.billingAddress}
                        </p>
                      )}
                  </div>
                </div>
              )}
                </AccordionCard>
              )}

              {/* Card 2: Logistics & dates OR rental period */}
            <AccordionCard
              tone={isLocation ? 'violet' : 'cyan'}
              icon={isLocation ? Calendar : Truck}
              title={
                isLocation
                  ? effectiveLang !== 'fr'
                    ? pDict.rentalPeriodCol
                    : 'Période de location'
                  : effectiveLang !== 'fr'
                    ? pDict.logisticsCardTitle
                    : 'Logistique & livraison'
              }
              right={
                !isLocation && transitLabel ? (
                  <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                    {transitLabel}
                  </span>
                ) : isLocation && countdown ? (
                  <span
                    className={`text-[10.5px] font-semibold ${
                      countdown.tone === 'active'
                        ? 'text-[var(--st-loue)]'
                        : countdown.tone === 'upcoming'
                          ? 'text-[var(--ink)]'
                          : 'text-[var(--faint)]'
                    }`}
                  >
                    {countdown.label}
                  </span>
                ) : undefined
              }
            >
              {isLocation ? (
                estimation.rentalPeriod ? (
                  <dl className="space-y-2 text-[11.5px] text-[var(--ink-soft)] tabular-nums">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg border border-[var(--line)] bg-slate-900/[0.02] px-2.5 py-1.5 dark:bg-white/[0.025]">
                        <dt className="text-[10px] font-medium text-[var(--muted)]">Début</dt>
                        <dd className="mt-0.5 font-mono text-[11px] font-semibold text-[var(--ink)]">
                          {formatDateShort(estimation.rentalPeriod.startDate)} ·{' '}
                          {estimation.rentalPeriod.startTime}
                        </dd>
                      </div>
                      <div className="rounded-lg border border-[var(--line)] bg-slate-900/[0.02] px-2.5 py-1.5 dark:bg-white/[0.025]">
                        <dt className="text-[10px] font-medium text-[var(--muted)]">Fin</dt>
                        <dd className="mt-0.5 font-mono text-[11px] font-semibold text-[var(--ink)]">
                          {formatDateShort(estimation.rentalPeriod.endDate)} ·{' '}
                          {estimation.rentalPeriod.endTime}
                        </dd>
                      </div>
                    </div>
                    <div className="flex justify-between gap-3 pt-0.5">
                      <dt className="text-[var(--muted)]">Durée</dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {formatRentalDuration(estimation.rentalPeriod)}
                      </dd>
                    </div>
                    {estimation.rentalPeriod.eventLocation && (
                      <div className="flex justify-between gap-3">
                        <dt className="shrink-0 text-[var(--muted)]">Lieu</dt>
                        <dd className="text-right">{estimation.rentalPeriod.eventLocation}</dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="text-[var(--faint)]">Aucune période définie.</p>
                )
              ) : (
                <div className="space-y-3 text-[11.5px] text-[var(--ink-soft)] tabular-nums">
                  <dl className="space-y-1.5">
                    {!isExternal && (
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[var(--muted)]">Fournisseur</dt>
                        <dd className="flex min-w-0 items-center justify-end gap-1.5 font-medium text-[var(--ink)]">
                          {supplierName ? (
                            <>
                              <AvatarThumb
                                src={supplierAvatarUrl}
                                alt={supplierName}
                                fallbackSeed={supplierName}
                                size="xs"
                              />
                              <span className="truncate">{supplierName}</span>
                            </>
                          ) : (
                            <span className="font-normal text-[var(--faint)]">Non assigné</span>
                          )}
                        </dd>
                      </div>
                    )}
                    {isInternal && assignedForwarder && (
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-[var(--muted)]">Transitaire</dt>
                        <dd className="flex min-w-0 items-center justify-end gap-1.5 font-medium text-[var(--ink)]">
                          <AvatarThumb
                            src={assignedForwarder.avatarUrl}
                            alt={assignedForwarder.name}
                            fallbackSeed={assignedForwarder.name}
                            size="xs"
                          />
                          <span className="truncate">{assignedForwarder.name}</span>
                        </dd>
                      </div>
                    )}
                    {!isSupplier && (isStatusAtOrAfterTransitaire(effectiveStatus) || isForwarder) && (
                      <>
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-[var(--muted)]">
                            {partnerLang !== 'fr' ? pDict.carrierLabel : 'Transporteur'}
                          </dt>
                          <dd className="text-right">
                            {tracking?.carrier || <span className="text-[var(--faint)]">—</span>}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-[var(--muted)]">
                            {partnerLang !== 'fr'
                              ? pDict.trackingNumberLabel
                              : 'N° de suivi'}
                          </dt>
                          <dd className="text-right font-mono text-[11px]">
                            {isForwarder && !estimation.supplierReadyAt ? (
                              <span className="font-sans text-[var(--muted)]">
                                {partnerLang !== 'fr'
                                  ? pDict.inPrepAtSupplier
                                  : 'En préparation chez le fournisseur'}
                              </span>
                            ) : tracking?.trackingNumber ? (
                              <button
                                type="button"
                                tabIndex={tabIndex}
                                onClick={() => onOpenTracking(estimation)}
                                className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                              >
                                {tracking.trackingNumber}
                              </button>
                            ) : isForwarder ? (
                              <button
                                type="button"
                                tabIndex={tabIndex}
                                onClick={() => onOpenTracking(estimation)}
                                className="font-sans font-medium text-[var(--accent)] underline-offset-2 hover:underline"
                              >
                                {partnerLang !== 'fr' ? pDict.trackingNumberLabel : 'Ajouter un suivi'}
                              </button>
                            ) : (
                              <span className="font-sans text-[var(--faint)]">—</span>
                            )}
                          </dd>
                        </div>
                      </>
                    )}
                    {(!isExternal || canSeeAddress) && (
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="shrink-0 text-[var(--muted)]">
                          {partnerLang !== 'fr'
                            ? pDict.destinationLabel
                            : 'Destination'}
                        </dt>
                        <dd
                          className="truncate text-right"
                          title={
                            isExternal
                              ? estimation.visibleDeliveryAddress || tracking?.destination
                              : tracking?.destination
                          }
                        >
                          {(isExternal
                            ? estimation.visibleDeliveryAddress || tracking?.destination
                            : tracking?.destination) || (
                            <span className="text-[var(--faint)]">
                              {partnerLang !== 'fr'
                                ? pDict.unspecified
                                : 'Non précisée'}
                            </span>
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {/* Key milestone date strip */}
                  <dl className="grid grid-cols-3 gap-1.5">
                    <div className="rounded-lg border border-[var(--line)] bg-slate-900/[0.02] px-2 py-1.5 dark:bg-white/[0.025]">
                      <dt className="text-[9.5px] font-medium text-[var(--muted)]">
                        {partnerLang !== 'fr' ? pDict.shippedDateLabel : 'Envoi'}
                      </dt>
                      <dd className="mt-0.5 truncate font-mono text-[10.5px] font-medium text-[var(--ink)]">
                        {tracking?.shippedDate ? (
                          partnerLang !== 'fr'
                            ? formatPartnerDate(tracking.shippedDate, partnerLang)
                            : formatDateShort(tracking.shippedDate)
                        ) : (
                          <span className="font-sans font-normal text-[var(--faint)]">
                            {partnerLang !== 'fr'
                              ? pDict.notShipped
                              : 'Non expédié'}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-slate-900/[0.02] px-2 py-1.5 dark:bg-white/[0.025]">
                      <dt className="text-[9.5px] font-medium text-[var(--muted)]">
                        {partnerLang !== 'fr' ? pDict.expectedLabel : 'Prévue'}
                      </dt>
                      <dd className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--ink-soft)]">
                        {(!isExternal || canSeeLeadTimes) && tracking?.estimatedDeliveryDate ? (
                          partnerLang !== 'fr'
                            ? formatPartnerDate(tracking.estimatedDeliveryDate, partnerLang)
                            : formatDateShort(tracking.estimatedDeliveryDate)
                        ) : (
                          <span className="font-sans text-[var(--faint)]">—</span>
                        )}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-slate-900/[0.02] px-2 py-1.5 dark:bg-white/[0.025]">
                      <dt className="text-[9.5px] font-medium text-[var(--muted)]">
                        {partnerLang !== 'fr' ? pDict.actualLabel : 'Effective'}
                      </dt>
                      <dd
                        className={`mt-0.5 truncate font-mono text-[10.5px] ${
                          tracking?.receivedDate || estimation.deliveredAt
                            ? 'font-semibold text-emerald-700 dark:text-[#4fdc9f]'
                            : 'font-sans text-[var(--faint)]'
                        }`}
                      >
                        {tracking?.receivedDate
                          ? partnerLang !== 'fr'
                            ? formatPartnerDate(tracking.receivedDate, partnerLang)
                            : formatDateShort(tracking.receivedDate)
                          : estimation.deliveredAt
                            ? partnerLang !== 'fr'
                              ? formatPartnerDate(estimation.deliveredAt.slice(0, 10), partnerLang)
                              : formatDateShort(estimation.deliveredAt.slice(0, 10))
                            : partnerLang !== 'fr'
                              ? pDict.pending
                              : 'En attente'}
                      </dd>
                    </div>
                  </dl>

                  {(isSupplier || estimation.supplierReadAt || estimation.supplierReadyAt || estimation.pickedUpAt || estimation.deliveredAt) && (
                    <div className="space-y-1 border-t border-[var(--line)] pt-2 text-[10.5px]">
                      {estimation.supplierReadAt && (
                        <p className="flex items-center justify-between gap-2 text-[var(--ink-soft)]">
                          <span className="font-medium">Reçue par le fournisseur</span>
                          <span className="font-mono tabular-nums">
                            {formatDateTime(estimation.supplierReadAt)}
                          </span>
                        </p>
                      )}
                      {(() => {
                        const prep = getSupplierPrepStatus(
                          estimation,
                          supplierPrepMaxDays ?? 3,
                        );
                        if (!prep) return null;
                        return (
                          <p
                            className={`rounded-lg px-2 py-1 text-[10.5px] font-medium ${
                              prep.overdue
                                ? 'bg-rose-500/12 text-rose-700 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc]'
                                : 'bg-amber-500/10 text-amber-800 dark:bg-[#f3ad66]/14 dark:text-[#f7c894]'
                            }`}
                          >
                            {prep.label}
                          </p>
                        );
                      })()}
                      {isSupplier &&
                        !estimation.supplierReadyAt &&
                        !estimation.pickedUpAt &&
                        onSupplierSetPrepDays && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 rounded-lg border border-[var(--line-strong)] bg-slate-900/[0.025] p-2.5 dark:bg-white/[0.03]"
                          >
                            <label
                              htmlFor={`prep-days-${estimation.id}`}
                              className="block text-[10.5px] font-medium text-[var(--ink-soft)]"
                            >
                              En combien de jours cette commande sera-t-elle prête ?
                            </label>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                id={`prep-days-${estimation.id}`}
                                type="number"
                                min={1}
                                max={180}
                                tabIndex={tabIndex}
                                value={prepDaysDraft}
                                onChange={(e) => setPrepDaysDraft(e.target.value)}
                                className="obs-input h-7 w-16 rounded-md px-2 font-mono text-[11px] tabular-nums"
                              />
                              <span className="text-[10.5px] text-[var(--muted)]">jour(s)</span>
                              <input
                                type="date"
                                aria-label="Date prévue de mise à disposition"
                                min={toYmd(new Date())}
                                tabIndex={tabIndex}
                                value={(() => {
                                  const d = Math.max(1, Math.min(180, Number.parseInt(prepDaysDraft, 10) || 1));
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
                                  setPrepDaysDraft(String(Math.max(1, Math.min(180, diff))));
                                }}
                                className="obs-input h-7 rounded-md px-2 font-mono text-[10.5px]"
                              />
                              <button
                                type="button"
                                tabIndex={tabIndex}
                                disabled={
                                  prepDaysSaving ||
                                  !Number.isFinite(parsedPrepDays) ||
                                  parsedPrepDays < 1 ||
                                  supplierDelayReasonMissing
                                }
                                onClick={() => void handleSavePrepDays()}
                                className="obs-btn-primary ml-auto h-7 rounded-md px-2.5 text-[10.5px] font-semibold disabled:opacity-50"
                              >
                                {prepDaysSaving ? '…' : 'Confirmer le délai'}
                              </button>
                            </div>
                            {supplierDelayCheck?.requiresReason && (
                              <div
                                role="alert"
                                className="space-y-1.5 rounded-lg border border-rose-500/35 bg-rose-500/[0.08] p-2 text-[10.5px] text-rose-900 dark:border-[#ff7a8a]/35 dark:bg-[#ff7a8a]/12 dark:text-[#ffc2ca]"
                              >
                                <p className="font-semibold">{supplierDelayCheck.message}</p>
                                <textarea
                                  rows={2}
                                  tabIndex={tabIndex}
                                  value={prepDelayReason}
                                  onChange={(e) => setPrepDelayReason(e.target.value)}
                                  placeholder="Expliquez la cause de ce délai (obligatoire)…"
                                  className="obs-input w-full rounded-md px-2 py-1 text-[11px] text-[var(--ink)]"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      {estimation.supplierReadyAt && (
                        <p className="flex items-center justify-between gap-2 text-sky-700 dark:text-[#6ecbff]">
                          <span className="font-medium">Prête à être livrée</span>
                          <span className="font-mono tabular-nums">
                            {formatDateTime(estimation.supplierReadyAt)}
                          </span>
                        </p>
                      )}
                      {estimation.pickedUpAt && (
                        <p className="flex items-center justify-between gap-2 text-sky-700 dark:text-[#6ecbff]">
                          <span className="font-medium">Récupéré chez l’usine</span>
                          <span className="font-mono tabular-nums">
                            {formatDateTime(estimation.pickedUpAt)}
                          </span>
                        </p>
                      )}
                      {estimation.deliveredAt && (
                        <p className="flex items-center justify-between gap-2 text-emerald-700 dark:text-[#4fdc9f]">
                          <span className="font-medium">Livré</span>
                          <span className="font-mono tabular-nums">
                            {formatDateTime(estimation.deliveredAt)}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {((!isExternal && (committedDate || primaryShipment)) || latestEvent) && (
                    <div className="space-y-1 border-t border-[var(--line)] pt-2 text-[11px]">
                      {!isExternal && committedDate && (() => {
                        const initialYmd = estimation.leadTime?.initialPromisedDate?.slice(0, 10);
                        const committedYmd = committedDate.slice(0, 10);
                        const deltaDays =
                          initialYmd && committedYmd && initialYmd !== committedYmd
                            ? Math.round(
                                (Date.parse(`${committedYmd}T12:00:00Z`) -
                                  Date.parse(`${initialYmd}T12:00:00Z`)) /
                                  86_400_000,
                              )
                            : 0;
                        return (
                          <div className="flex justify-between gap-3">
                            <span className="text-[var(--muted)]">Date client engagée</span>
                            <span className="text-right font-medium text-[var(--ink)]">
                              {formatDateLongFr(committedDate)}
                              {deltaDays !== 0 && (
                                <span
                                  title={`Initialement promise : ${formatDateLongFr(initialYmd)}`}
                                  className={`ml-1.5 font-mono text-[10.5px] font-semibold ${
                                    deltaDays > 0
                                      ? 'text-rose-700 dark:text-[#ff7a8a]'
                                      : 'text-emerald-700 dark:text-[#4fdc9f]'
                                  }`}
                                >
                                  ({deltaDays > 0 ? `+${deltaDays}` : deltaDays} j)
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })()}
                      {!isExternal && primaryShipment && (
                        <div className="flex justify-between gap-3">
                          <span className="text-[var(--muted)]">
                            {isOrderDeliveredToClient(estimation)
                              ? 'Livrée au client'
                              : 'Livraison client'}
                          </span>
                          <button
                            type="button"
                            tabIndex={tabIndex}
                            onClick={() => onOpenTracking(estimation, 'shipment')}
                            className="text-right font-medium text-[var(--accent)] hover:underline"
                          >
                            {SHIPMENT_STATUS_LABELS[primaryShipment.status]}
                            {shipments.length > 1 ? ` (${shipments.length})` : ''}
                          </button>
                        </div>
                      )}
                      {latestEvent && (
                        <p className="pt-0.5 text-[10.5px] leading-snug text-[var(--muted)]">
                          <span className="font-medium text-[var(--ink-soft)]">
                            Dernière étape :
                          </span>{' '}
                          {latestEvent.label} ({formatDateTime(latestEvent.date)}
                          {latestEvent.authorName ? ` · par ${latestEvent.authorName}` : ''})
                        </p>
                      )}
                    </div>
                  )}

                  {/* 14-day retraction countdown when delivered */}
                  {estimation.status === 'livre' && (() => {
                    const ret = computeRetractionCountdown(estimation.retractionEndsAt);
                    if (!ret) return null;
                    return (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:border-[#f3ad66]/30 dark:bg-[#f3ad66]/[0.08] dark:text-[#f7c894]">
                        <span className="font-medium">Rétractation 14 j</span>
                        <span className="font-mono font-semibold tabular-nums">{ret.label}</span>
                      </div>
                    );
                  })()}

                </div>
              )}

              {/* Rental quality inspection + admin extension approval controls */}
              {isLocation && (
                <div className="mt-2.5 space-y-2 border-t border-[var(--line)] pt-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted)]">Contrôle qualité</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        estimation.rentalInspection?.preStatus === 'pret'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#6ee7b7]'
                          : estimation.rentalInspection?.preStatus === 'defaut'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-[#ffb3bc]'
                            : 'bg-amber-500/15 text-amber-800 dark:text-[#f7c894]'
                      }`}
                    >
                      {estimation.rentalInspection?.preStatus === 'pret'
                        ? 'Prêt à l’usage'
                        : estimation.rentalInspection?.preStatus === 'defaut'
                          ? 'Défaut signalé'
                          : 'À contrôler'}
                    </span>
                  </div>
                  {estimation.rentalExtensions &&
                    estimation.rentalExtensions.slice(0, 1).map((ext) => {
                      const hold = computeHoldCountdown(ext.holdExpiresAt);
                      return (
                        <div
                          key={ext.id}
                          className="space-y-1.5 rounded-lg border border-[var(--line)] bg-slate-900/[0.025] p-2 dark:bg-white/[0.03]"
                        >
                          <p className="text-[10.5px] font-medium text-[var(--ink)]">
                            Prolongation → {formatDateShort(ext.requestedEndDate)}{' '}
                            {ext.requestedEndTime} ({formatCurrency(ext.extraAmountTTC)} TTC)
                          </p>
                          <p className="text-[10px] text-[var(--muted)]">
                            {ext.status === 'pending' && 'Demande en attente'}
                            {ext.status === 'approved_hold' && (hold?.label || 'Bloqué 24 h')}
                            {ext.status === 'awaiting_bank_check' &&
                              'Client a payé — vérification banque requise'}
                            {ext.status === 'confirmed' && 'Prolongation confirmée'}
                            {ext.status === 'rejected' && 'Refusée / indisponible'}
                            {ext.status === 'expired' && 'Expirée'}
                          </p>
                          {isAdmin && onRentalExtensionAction && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {ext.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onRentalExtensionAction({
                                        orderId: estimation.id,
                                        action: 'approve',
                                        extensionId: ext.id,
                                      })
                                    }
                                    className="obs-btn-primary rounded-full px-2.5 py-1 text-[10px] font-semibold"
                                  >
                                    Valider (bloc 24 h)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onRentalExtensionAction({
                                        orderId: estimation.id,
                                        action: 'reject',
                                        extensionId: ext.id,
                                      })
                                    }
                                    className="obs-btn rounded-full px-2.5 py-1 text-[10px] font-medium text-rose-700 dark:text-[#ffb3bc]"
                                  >
                                    Refuser
                                  </button>
                                </>
                              )}
                              {ext.status === 'awaiting_bank_check' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onRentalExtensionAction({
                                        orderId: estimation.id,
                                        action: 'validate_payment',
                                        extensionId: ext.id,
                                      })
                                    }
                                    className="obs-btn-primary rounded-full px-2.5 py-1 text-[10px] font-semibold"
                                  >
                                    Valider le paiement
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onRentalExtensionAction({
                                        orderId: estimation.id,
                                        action: 'refuse_payment',
                                        extensionId: ext.id,
                                      })
                                    }
                                    className="obs-btn rounded-full px-2.5 py-1 text-[10px] font-medium text-rose-700 dark:text-[#ffb3bc]"
                                  >
                                    Refuser
                                  </button>
                                </>
                              )}
                              {(ext.status === 'expired' || ext.status === 'approved_hold') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onRentalExtensionAction({
                                      orderId: estimation.id,
                                      action: 'revalidate_manual',
                                      extensionId: ext.id,
                                    })
                                  }
                                  className="obs-btn rounded-full px-2.5 py-1 text-[10px] font-medium"
                                >
                                  Revalider manuellement
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </AccordionCard>

            {/* Card 3: Products & bottom-anchored totals */}
            <AccordionCard
              tone="indigo"
              icon={Package}
              title={
                isExternal && !canSeeProducts
                  ? effectiveLang !== 'fr'
                    ? pDict.productsCardTitle
                    : 'Produits'
                  : `${effectiveLang !== 'fr' ? pDict.productsCardTitle : 'Produits'} (${products.length})`
              }
              className={showClientCard ? 'md:col-span-2 xl:col-span-1' : ''}
              right={
                (!isExternal || canSeeProducts) && totals.totalCabinetCount > 0 ? (
                  <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                    {totals.totalCabinetCount} dalle{totals.totalCabinetCount > 1 ? 's' : ''}
                    {totals.totalSurfaceM2 > 0
                      ? ` · ${totals.totalSurfaceM2.toFixed(2).replace('.', ',')} m²`
                      : ''}
                  </span>
                ) : undefined
              }
              footer={totalsFooter}
            >
              {isExternal && !canSeeProducts ? (
                <div className="flex items-center gap-3">
                  {estimation.productThumbnailUrl && (
                    <button
                      type="button"
                      tabIndex={tabIndex}
                      onClick={(e) => {
                        e.stopPropagation();
                        setProductPhotoPreview({
                          attachment: {
                            url: estimation.productThumbnailUrl!,
                            fileName: estimation.productThumbnailName || estimation.number,
                            caption: estimation.productThumbnailName || '',
                          },
                          dossierNumber: getDisplayPrimaryRef(estimation),
                          clientLabel: estimation.productThumbnailName || 'Produit',
                        });
                      }}
                      title="Agrandir la photo du produit"
                      aria-label={`Agrandir la photo de ${estimation.productThumbnailName || estimation.number}`}
                      className="group/thumb h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[var(--line-strong)] bg-slate-900/[0.04] transition hover:border-[var(--accent)]/60 dark:bg-white/[0.04]"
                    >
                      <img
                        src={estimation.productThumbnailUrl}
                        alt={estimation.productThumbnailName || estimation.number}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover/thumb:scale-105"
                      />
                    </button>
                  )}
                  <p className="flex items-center gap-2 text-[11.5px] text-[var(--muted)]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]" aria-hidden="true" />
                    <span>
                      {partnerLang !== 'fr'
                        ? pDict.productDetailsNotShared
                        : 'Détail produits non partagé'}
                    </span>
                  </p>
                </div>
              ) : previewProducts.length === 0 ? (
                <p className="text-[var(--faint)]">
                  {partnerLang !== 'fr'
                    ? pDict.noProductLines
                    : 'Aucune ligne produit.'}
                </p>
              ) : (
                <ul className="space-y-3">
                  {previewProducts.map((line) => {
                    const ledInfo =
                      line.category === 'dalle'
                        ? computeLedTechnicalSpecs(line, estimation)
                        : null;
                    const rawPhotoUrl =
                      line.imageUrl ||
                      findCatalogProductImage(line) ||
                      estimation.productThumbnailUrl ||
                      undefined;
                    const photoVariants = getProductImageVariants(rawPhotoUrl);
                    const imgFailed = Boolean(
                      photoVariants?.thumbUrl && failedProductImgUrls[photoVariants.thumbUrl],
                    );
                    return (
                      <li key={line.id} className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-start gap-3">
                          {photoVariants && !imgFailed ? (
                            <button
                              type="button"
                              tabIndex={tabIndex}
                              onClick={(e) => {
                                e.stopPropagation();
                                setProductPhotoPreview({
                                  attachment: {
                                    url: photoVariants.fullUrl,
                                    fileName: line.reference || line.name || 'produit',
                                    caption: line.name || line.reference,
                                  },
                                  dossierNumber: line.reference || getDisplayPrimaryRef(estimation),
                                  clientLabel: line.name || getDisplayPrimaryRef(estimation),
                                });
                              }}
                              title="Agrandir la photo du produit"
                              aria-label={`Agrandir la photo de ${line.name || line.reference}`}
                              className="group/thumb h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[var(--line-strong)] bg-slate-900/[0.04] shadow-sm transition hover:border-[var(--accent)]/60 sm:h-[52px] sm:w-[52px] dark:bg-white/[0.04]"
                            >
                              <img
                                src={photoVariants.thumbUrl}
                                alt={line.name || line.reference}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedProductImgUrls((prev) => ({
                                    ...prev,
                                    [photoVariants.thumbUrl]: true,
                                  }))
                                }
                                className="h-full w-full object-cover transition-transform duration-200 group-hover/thumb:scale-105"
                              />
                            </button>
                          ) : (
                            <div
                              aria-hidden="true"
                              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-slate-900/[0.03] text-[var(--muted)] sm:h-[52px] sm:w-[52px] dark:bg-white/[0.035]"
                            >
                              {getCategoryFallbackIcon(line.category)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <button
                              type="button"
                              tabIndex={tabIndex}
                              onClick={() => setSpecsModalLine(line)}
                              className="block max-w-full truncate text-left text-[12px] text-[var(--ink-soft)] transition-colors hover:text-[var(--accent)]"
                              title={`Voir la fiche technique de ${line.name || line.reference}`}
                            >
                              <span className="mr-1.5 font-mono text-[10.5px] font-semibold text-[var(--ink)] tabular-nums">
                                {line.quantity}×
                              </span>
                              {line.name || line.reference}
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {ledInfo && (
                                <span className="text-[10px] text-[var(--muted)] tabular-nums">
                                  {LED_SHAPE_SHORT_LABELS[ledInfo.shape]} · {ledInfo.widthM.toFixed(1)}×
                                  {ledInfo.heightM.toFixed(1)} m · {ledInfo.pixelPitchLabel}
                                </span>
                              )}
                              <button
                                type="button"
                                tabIndex={tabIndex}
                                onClick={() => setSpecsModalLine(line)}
                                className="inline-flex items-center gap-1 rounded border border-[var(--line)] bg-slate-900/[0.02] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--muted)] transition-colors hover:border-[var(--accent)]/45 hover:text-[var(--accent)] dark:bg-white/[0.03]"
                              >
                                <SlidersHorizontal className="h-2.5 w-2.5" aria-hidden="true" />
                                {partnerLang !== 'fr'
                                  ? pDict.moreDetails
                                  : 'Plus de détails'}
                              </button>
                            </div>
                          </div>
                        </div>
                        {(!isExternal || canSeePurchasePrice) && (
                          <span className="shrink-0 font-mono text-[11px] font-medium text-[var(--ink)] tabular-nums">
                            {formatCurrency(
                              isExternal
                                ? typeof line.purchasePriceHT === 'number'
                                  ? computeLinePurchaseHT(line)
                                  : 0
                                : computeLineSaleHT(line),
                            )}
                          </span>
                        )}
                      </li>
                    );
                  })}
                  {remainingProducts > 0 && (
                    <li className="pl-8 text-[10.5px] text-[var(--muted)]">
                      + {remainingProducts} autre{remainingProducts > 1 ? 's' : ''} ligne
                      {remainingProducts > 1 ? 's' : ''}
                    </li>
                  )}
                </ul>
              )}
            </AccordionCard>
          </div>

          {/* Full return reason or expiration trash motif */}
          {estimation.status === 'retourne' && estimation.returnReason && (
            <div className="mt-3.5 rounded-xl border border-rose-200/80 bg-rose-50/75 px-3.5 py-2 text-rose-900 dark:border-[#ff7a8a]/25 dark:bg-[#ff7a8a]/10 dark:text-[#ffb3bc]">
              <span className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                Motif du retour :
              </span>{' '}
              {estimation.returnReason}
            </div>
          )}
          {!isExternal && estimation.status === 'corbeille' && estimation.trashReason && (
            <div className="mt-3.5 rounded-xl border border-slate-300/80 bg-slate-100/70 px-3.5 py-2 text-slate-800 dark:border-white/10 dark:bg-white/[0.04] dark:text-[#c7c5d3]">
              <span className="font-semibold">Motif :</span> {estimation.trashReason}
            </div>
          )}

          {/* Installation / site photo preview (visible in expanded estimation card) */}
          {(!isExternal || canSeeSitePhoto) && (
            <div className="mt-3 rounded-xl border border-[var(--line)] bg-white/55 p-3 dark:bg-white/[0.02]">
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                  <span>{tl('Photo de l’installation')}</span>
                </span>
              </div>
              {estimation.attachment?.url ? (
                <button
                  type="button"
                  tabIndex={tabIndex}
                  onClick={() => onOpenPhoto(estimation)}
                  className="group flex w-full items-center gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-2 text-left transition-colors hover:border-[var(--accent)]/50 dark:bg-white/[0.025]"
                >
                  <img
                    src={estimation.attachment.url}
                    alt={estimation.attachment.caption || estimation.number}
                    referrerPolicy="no-referrer"
                    className="h-16 w-24 shrink-0 rounded-lg border border-[var(--line)] object-cover transition-transform group-hover:scale-[1.02]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-[var(--ink)]">
                      {estimation.attachment.caption || estimation.attachment.fileName || tl('Photo du site')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--accent)]">
                      {tl('Cliquer pour agrandir')}
                    </p>
                  </div>
                </button>
              ) : (
                <p className="text-[11.5px] text-[var(--faint)]">
                  {tl('Aucune photo d’installation ajoutée par le client.')}
                </p>
              )}
            </div>
          )}

          {/* Balanced bottom row: Notes (cols 1-2) + Intervenants & suivi aligned directly beneath Produits (col 3) */}
          {showBottomRow && (
            <div
              className={`mt-3 grid grid-cols-1 items-stretch gap-3 ${
                isInternal
                  ? 'xl:grid-cols-[minmax(250px,0.9fr)_minmax(290px,1.05fr)_minmax(360px,1.3fr)]'
                  : ''
              }`}
            >
              {/* Notes column(s) */}
              <div className={isInternal ? 'min-w-0 xl:col-span-2' : 'min-w-0'}>
                {visibleNotes.length > 0 ? (
                  <div
                    className={`grid h-full grid-cols-1 gap-3 ${
                      visibleNotes.length >= 3
                        ? 'sm:grid-cols-3'
                        : visibleNotes.length === 2
                          ? 'sm:grid-cols-2'
                          : ''
                    }`}
                  >
                    {visibleNotes.map((note) => {
                      const toneClasses =
                        note.tone === 'internal'
                          ? 'border-amber-600/20 bg-amber-500/[0.045] dark:border-amber-400/20 dark:bg-amber-400/[0.05]'
                          : note.tone === 'supplier'
                            ? 'border-cyan-600/18 bg-cyan-500/[0.04] dark:border-cyan-400/18 dark:bg-cyan-400/[0.045]'
                            : 'border-[var(--line)] bg-white/75 dark:bg-white/[0.02]';
                      const labelClasses =
                        note.tone === 'internal'
                          ? 'text-amber-800 dark:text-[#f3ad66]'
                          : note.tone === 'supplier'
                            ? 'text-cyan-800 dark:text-cyan-300'
                            : 'text-[var(--muted)]';
                      return (
                        <div
                          key={note.key}
                          className={`flex min-w-0 flex-col justify-start rounded-xl border px-3.5 py-2.5 ${toneClasses}`}
                        >
                          <p
                            className={`flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide ${labelClasses}`}
                          >
                            {note.tone === 'internal' ? (
                              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span>{note.title}</span>
                          </p>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                            {note.body}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : sharedTechInfoCount === 0 ? (
                  <div className="flex h-full min-h-[68px] items-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-white/40 px-3.5 py-2.5 text-[11.5px] text-[var(--faint)] dark:bg-white/[0.01]">
                    <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Aucune note enregistrée pour ce dossier.</span>
                  </div>
                ) : null}

                {sharedTechInfoCount > 0 && (
                  <div className={visibleNotes.length > 0 ? 'mt-2.5' : ''}>
                    <button
                      type="button"
                      tabIndex={tabIndex}
                      onClick={() => onOpenDetails(estimation)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/35 bg-orange-500/10 px-3 py-1 text-[11px] font-semibold text-orange-700 transition-colors hover:border-orange-500/60 hover:bg-orange-500/15 dark:text-orange-300"
                    >
                      <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {sharedTechInfoCount} information
                        {sharedTechInfoCount > 1 ? 's' : ''} technique
                        {sharedTechInfoCount > 1 ? 's' : ''}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Intervenants & suivi (directly under Total TTC, internal roles only) */}
              {isInternal && (
                <div className="relative flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-[var(--line)] bg-white/80 px-3.5 py-2.5 dark:bg-white/[0.02]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                      <Users className="h-3 w-3 text-[var(--ink-soft)]" aria-hidden="true" />
                      <span>Intervenants & suivi</span>
                    </span>
                    <span className="text-[10.5px] text-[var(--muted)] tabular-nums">
                      {contributors.length === 0
                        ? 'Aucun'
                        : `${contributors.length} profil${contributors.length > 1 ? 's' : ''}`}
                    </span>
                  </div>

                  {contributors.length === 0 ? (
                    <p className="text-[11px] text-[var(--faint)]">Aucune intervention tracée.</p>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {/* Dark rounded overlapping-avatar pill + chevron + upward hover popover */}
                      <div
                        className="relative inline-flex"
                        onMouseLeave={() => setHoveredName(null)}
                      >
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0c0d12] p-1 pr-1.5 shadow-[0_8px_20px_-10px_rgba(9,11,16,0.65),inset_0_1px_0_rgba(255,255,255,0.14)] ring-1 ring-slate-900/20 dark:bg-[#07080c] dark:ring-white/14">
                          <div className="flex items-center">
                            {visibleContributors.map((person, idx) => {
                              const isHovered = hoveredName === person.name;
                              const isFocused = trailOpen && focusedName === person.name;
                              return (
                                <button
                                  key={person.name}
                                  type="button"
                                  tabIndex={tabIndex}
                                  aria-label={`${person.name} (${person.stepTag}) — ${person.touches.length} action${person.touches.length > 1 ? 's' : ''}`}
                                  onMouseEnter={() => setHoveredName(person.name)}
                                  onFocus={() => setHoveredName(person.name)}
                                  onBlur={(e) => {
                                    if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) {
                                      setHoveredName(null);
                                    }
                                  }}
                                  onClick={() => {
                                    if (trailOpen && focusedName === person.name) {
                                      setFocusedName(null);
                                    } else {
                                      setTrailOpen(true);
                                      setFocusedName(person.name);
                                    }
                                    setHoveredName(null);
                                  }}
                                  style={{
                                    zIndex:
                                      isHovered || isFocused
                                        ? 20
                                        : visibleContributors.length - idx,
                                  }}
                                  className={`relative h-8 w-8 shrink-0 cursor-pointer rounded-full p-0 ring-2 transition-transform duration-150 focus:outline-none ${
                                    idx > 0 ? '-ml-2' : ''
                                  } ${
                                    isHovered || isFocused
                                      ? 'scale-110 ring-white dark:ring-[#4fdc9f]'
                                      : 'ring-[#0c0d12] hover:scale-105 dark:ring-[#07080c]'
                                  }`}
                                >
                                  <StackAvatar contributor={person} />
                                  {person.isCurrent && (
                                    <span
                                      aria-hidden="true"
                                      title="Actuellement en charge"
                                      className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0c0d12] dark:ring-[#07080c]"
                                    />
                                  )}
                                </button>
                              );
                            })}
                            {overflowContributors > 0 && (
                              <button
                                type="button"
                                tabIndex={tabIndex}
                                aria-label={`Afficher ${overflowContributors} autre${overflowContributors > 1 ? 's' : ''} intervenant${overflowContributors > 1 ? 's' : ''}`}
                                onClick={() => {
                                  setTrailOpen((prev) => !prev);
                                  setFocusedName(null);
                                }}
                                className="relative -ml-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#242632] text-[10px] font-semibold text-white/90 ring-2 ring-[#0c0d12] transition-colors hover:bg-[#313445] dark:ring-[#07080c]"
                              >
                                +{overflowContributors}
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            tabIndex={tabIndex}
                            aria-expanded={trailOpen}
                            aria-label={
                              trailOpen
                                ? 'Masquer la traçabilité des intervenants'
                                : 'Afficher la traçabilité des intervenants'
                            }
                            onClick={() => {
                              setTrailOpen((prev) => !prev);
                              if (trailOpen) setFocusedName(null);
                              setHoveredName(null);
                            }}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                          >
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                                trailOpen ? 'rotate-180 text-white' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        {/* Upward traceability hover popover (opens upward to stay clear of .est-acc__inner overflow) */}
                        {hoveredContributor && !trailOpen && (
                          <div
                            role="tooltip"
                            className="absolute bottom-full left-0 z-30 w-[285px] max-w-[calc(100vw-3rem)] pb-2 lg:left-auto lg:right-0"
                          >
                            <div className="rounded-xl border border-slate-900/12 bg-white p-3 text-left shadow-[0_14px_34px_-12px_rgba(9,11,16,0.35)] dark:border-white/14 dark:bg-[#14151d] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.8)]">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full ring-1 ring-slate-900/10 dark:ring-white/15">
                                    <StackAvatar contributor={hoveredContributor} />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-[var(--ink)]">
                                      {hoveredContributor.name}
                                    </p>
                                    <p className="truncate text-[10.5px] text-[var(--muted)]">
                                      {hoveredContributor.roleLabel}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                  <span className="rounded-full bg-slate-900/[0.06] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--ink-soft)] dark:bg-white/10">
                                    #{hoveredContributor.stepIndex} · {hoveredContributor.stepTag}
                                  </span>
                                  {hoveredContributor.isCurrent && (
                                    <span className="rounded-full bg-emerald-500/14 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:bg-emerald-400/16 dark:text-[#6ee7b7]">
                                      En charge
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-900/[0.03] px-2.5 py-1.5 text-[10px] tabular-nums dark:bg-white/[0.04]">
                                <div>
                                  <span className="block text-[var(--muted)]">Première action</span>
                                  <span className="font-mono text-[var(--ink)]">
                                    {formatDateTime(hoveredContributor.firstAt)}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[var(--muted)]">Dernière action</span>
                                  <span className="font-mono text-[var(--ink)]">
                                    {formatDateTime(hoveredContributor.lastAt)}
                                  </span>
                                </div>
                              </div>

                              <ul className="mt-2 space-y-1">
                                {hoveredContributor.touches.slice(0, 3).map((t) => (
                                  <li
                                    key={t.id}
                                    className="flex items-baseline justify-between gap-2 text-[10.5px]"
                                  >
                                    <span className="truncate font-medium text-[var(--ink-soft)]">
                                      {t.label}
                                    </span>
                                    <span className="shrink-0 font-mono text-[9.5px] text-[var(--faint)] tabular-nums">
                                      {formatDateTime(t.timestamp)}
                                    </span>
                                  </li>
                                ))}
                                {hoveredContributor.touches.length > 3 && (
                                  <li className="text-[10px] text-[var(--muted)]">
                                    + {hoveredContributor.touches.length - 3} autre
                                    {hoveredContributor.touches.length - 3 > 1 ? 's' : ''} action
                                    {hoveredContributor.touches.length - 3 > 1 ? 's' : ''}
                                  </li>
                                )}
                              </ul>

                              <p className="mt-2 border-t border-[var(--line)] pt-1.5 text-[9.5px] text-[var(--faint)]">
                                Cliquer sur un profil pour dérouler son détail
                              </p>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 text-right text-[10.5px] leading-snug text-[var(--muted)]">
                        {contributors.length === 1 ? (
                          <span className="truncate">
                            Démarré par{' '}
                            <span className="font-medium text-[var(--ink-soft)]">
                              {firstNameOf(contributors[0].name)}
                            </span>
                          </span>
                        ) : (
                          <span className="truncate">
                            Responsable :{' '}
                            <span className="font-medium text-[var(--ink-soft)]">
                              {firstNameOf(contributors[contributors.length - 1].name)}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {!['en_attente', 'en_attente_validation_admin', 'traite'].includes(
                    estimation.status,
                  ) &&
                    (Boolean(supplierName && estimation.supplierId) || Boolean(assignedForwarder)) && (
                      <div
                        className={`mt-1 grid gap-2 border-t border-[var(--line)] pt-2 ${
                          supplierName && estimation.supplierId && assignedForwarder
                            ? 'grid-cols-2'
                            : 'grid-cols-1'
                        }`}
                      >
                        {supplierName && estimation.supplierId && (
                          <div
                            title={`Fournisseur responsable : ${supplierName}`}
                            className="flex min-w-0 items-center gap-1.5 rounded-lg border border-cyan-600/18 bg-cyan-500/[0.05] px-2 py-1.5 dark:border-cyan-400/20 dark:bg-cyan-400/[0.06]"
                          >
                            <AvatarThumb
                              src={supplierAvatarUrl}
                              alt={supplierName}
                              fallbackSeed={supplierName}
                              size="xs"
                            />
                            <div className="min-w-0 leading-tight">
                              <p className="text-[9.5px] font-semibold uppercase tracking-wide text-cyan-800 dark:text-cyan-300">
                                Fournisseur
                              </p>
                              <p className="truncate text-[11px] font-medium text-[var(--ink)]">
                                {supplierName}
                              </p>
                            </div>
                          </div>
                        )}
                        {assignedForwarder && (
                          <div
                            title={`Transitaire responsable : ${assignedForwarder.name}`}
                            className="flex min-w-0 items-center gap-1.5 rounded-lg border border-indigo-600/18 bg-indigo-500/[0.05] px-2 py-1.5 dark:border-indigo-400/20 dark:bg-indigo-400/[0.06]"
                          >
                            <AvatarThumb
                              src={assignedForwarder.avatarUrl}
                              alt={assignedForwarder.name}
                              fallbackSeed={assignedForwarder.name}
                              size="xs"
                            />
                            <div className="min-w-0 leading-tight">
                              <p className="text-[9.5px] font-semibold uppercase tracking-wide text-indigo-800 dark:text-indigo-300">
                                Transitaire
                              </p>
                              <p className="truncate text-[11px] font-medium text-[var(--ink)]">
                                {assignedForwarder.name}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                </div>
              )}
            </div>
          )}

          {/* Expandable inline chronological traceability panel */}
          {isInternal && trailOpen && contributors.length > 0 && (
            <div className="mt-3 rounded-xl border border-slate-900/12 bg-white/95 p-3.5 dark:border-white/12 dark:bg-[#111219]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#0c0d12] text-white dark:bg-white/12">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <h5 className="text-[11.5px] font-semibold text-[var(--ink)]">
                    Parcours chronologique des intervenants ({contributors.length})
                  </h5>
                  {focusedName && (
                    <button
                      type="button"
                      tabIndex={tabIndex}
                      onClick={() => setFocusedName(null)}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-900/[0.06] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-soft)] hover:bg-slate-900/[0.1] dark:bg-white/10 dark:hover:bg-white/16"
                    >
                      <span>Filtre : {focusedName}</span>
                      <X className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {canViewOrderHistory && (
                    <button
                      type="button"
                      tabIndex={tabIndex}
                      onClick={() => onOpenHistory(estimation)}
                      className="obs-btn h-7 rounded-full px-2.5 text-[10.5px] font-medium whitespace-nowrap"
                    >
                      <History className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
                      <span>
                        {isAdmin
                          ? `Historique complet (${visibleHistoryCount})`
                          : `Historique (${visibleHistoryCount})`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    tabIndex={tabIndex}
                    aria-label="Fermer le détail des intervenants"
                    onClick={() => {
                      setTrailOpen(false);
                      setFocusedName(null);
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <ol className="mt-3 space-y-2.5">
                {contributors
                  .filter((c) => !focusedName || c.name === focusedName)
                  .map((person) => {
                    const isHighlighted = focusedName === person.name || person.isCurrent;
                    return (
                      <li
                        key={person.name}
                        className={`rounded-lg border px-3 py-2.5 ${
                          isHighlighted
                            ? 'border-emerald-600/22 bg-emerald-500/[0.04] dark:border-emerald-400/22 dark:bg-emerald-400/[0.045]'
                            : 'border-[var(--line)] bg-slate-900/[0.015] dark:bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900/[0.08] px-1 font-mono text-[10px] font-semibold text-[var(--ink-soft)] dark:bg-white/12">
                              {person.stepIndex}
                            </span>
                            <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full ring-1 ring-slate-900/12 dark:ring-white/16">
                              <StackAvatar contributor={person} sizeClass="h-7 w-7 text-[9.5px]" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11.5px] font-semibold text-[var(--ink)]">
                                  {person.name}
                                </span>
                                <span className="text-[10.5px] text-[var(--muted)]">
                                  · {person.roleLabel}
                                </span>
                                <span className="rounded-full bg-slate-900/[0.06] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--ink-soft)] dark:bg-white/10">
                                  {person.stepTag}
                                </span>
                                {person.isCurrent && (
                                  <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800 dark:bg-emerald-400/16 dark:text-[#6ee7b7]">
                                    En charge
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
                            {person.stepIndex === 1 ? 'Début' : 'Première intervention'} :{' '}
                            {formatDateTime(person.firstAt)}
                            {person.lastAt !== person.firstAt
                              ? ` · Dernière : ${formatDateTime(person.lastAt)}`
                              : ''}
                          </span>
                        </div>

                        <ul className="mt-2 space-y-1 border-t border-[var(--line)] pt-2 pl-7">
                          {person.touches.slice(0, focusedName ? 8 : 3).map((t) => (
                            <li
                              key={t.id}
                              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-[var(--ink-soft)]">
                                  {t.label}
                                </span>
                                {t.details && (
                                  <span className="text-[var(--muted)]"> — {t.details}</span>
                                )}
                              </div>
                              <span className="shrink-0 font-mono text-[10px] text-[var(--faint)] tabular-nums">
                                {formatDateTime(t.timestamp)}
                              </span>
                            </li>
                          ))}
                          {!focusedName && person.touches.length > 3 && (
                            <li>
                              <button
                                type="button"
                                tabIndex={tabIndex}
                                onClick={() => setFocusedName(person.name)}
                                className="text-[10.5px] font-medium text-[var(--accent)] hover:underline"
                              >
                                Voir les {person.touches.length - 3} autre
                                {person.touches.length - 3 > 1 ? 's' : ''} action
                                {person.touches.length - 3 > 1 ? 's' : ''}
                              </button>
                            </li>
                          )}
                        </ul>
                      </li>
                    );
                  })}
              </ol>
            </div>
          )}
          </div>

          {/* Quick action bar — Sliding glass lens tabs */}
          {(() => {
            const actionTabs: SlidingGlassTabItem[] = [
              {
                id: 'details',
                label: isForwarder
                  ? effectiveLang !== 'fr'
                    ? pDict.viewSheet
                    : 'Consulter la fiche'
                  : effectiveLang !== 'fr'
                    ? pDict.openFullSheet
                    : 'Ouvrir la fiche complète',
                icon: <FileText className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />,
                onClick: () => onOpenDetails(estimation),
              },
            ];
            const forwarderTrackingReady = isForwarder
              ? hasForwarderTrackingReady(estimation, {
                  requireShippedDate: true,
                  requireDeliveryDate: true,
                })
              : false;
            if (isForwarder && !estimation.pickedUpAt && !estimation.deliveredAt && onForwarderPickup) {
              const ready = Boolean(estimation.supplierReadyAt);
              actionTabs.push({
                id: 'pickup',
                label: ready
                  ? partnerLang !== 'fr'
                    ? pDict.pickup
                    : 'Récupérer'
                  : partnerLang !== 'fr'
                    ? pDict.inPrepAtSupplier
                    : 'En préparation chez le fournisseur',
                icon: <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />,
                tone: 'accent',
                disabled: !ready,
                onClick: () => {
                  if (ready) onForwarderPickup(estimation);
                },
              });
            }
            if (isForwarder && estimation.pickedUpAt && !estimation.deliveredAt && onForwarderDeliver) {
              const canDeliver = canForwarderOpenLogistics && forwarderTrackingReady;
              actionTabs.push({
                id: 'deliver',
                label:
                  partnerLang !== 'fr' ? pDict.markDeliveredWarehouse : 'Livré à l’entrepôt',
                icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
                tone: 'emerald',
                disabled: !canDeliver,
                onClick: () => {
                  if (canDeliver) onForwarderDeliver(estimation);
                },
              });
            }
            if (
              isSupplier &&
              estimation.status === 'fournisseur' &&
              !estimation.supplierReadyAt &&
              !estimation.pickedUpAt &&
              !estimation.deliveredAt &&
              onSupplierMarkReady
            ) {
              const hasConfirmedDelay =
                typeof estimation.supplierExpectedDays === 'number' &&
                estimation.supplierExpectedDays >= 1;
              actionTabs.push({
                id: 'supplier-ready',
                label: hasConfirmedDelay
                  ? partnerLang !== 'fr'
                    ? pDict.markReady
                    : 'Prête à être livrée'
                  : partnerLang !== 'fr'
                    ? pDict.delayReasonRequired
                    : 'Délai à renseigner',
                icon: <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />,
                tone: 'accent',
                disabled: !hasConfirmedDelay,
                onClick: () => {
                  if (hasConfirmedDelay) onSupplierMarkReady(estimation);
                },
              });
            }
            if (
              (isAdmin || role === 'commercial') &&
              estimation.mode === 'vente' &&
              (estimation.status === 'fournisseur' || estimation.status === 'en_livraison') &&
              onOpenPermissions
            ) {
              actionTabs.push({
                id: 'permissions',
                label: tl('Permissions & partage'),
                icon: <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />,
                tone: 'accent',
                onClick: () => onOpenPermissions(estimation),
              });
            }
            if (canManagePayments(role) && onOpenPayment && estimation.status !== 'corbeille') {
              actionTabs.push({
                id: 'payment',
                label: tl('Paiement & facture'),
                icon: <CreditCard className="h-3.5 w-3.5 opacity-90" aria-hidden="true" />,
                onClick: () => onOpenPayment(estimation),
              });
            }
            if (canManagePayments(role) && onOpenRefund && estimation.status !== 'corbeille') {
              actionTabs.push({
                id: 'refund',
                label: tl('Remboursement'),
                icon: <RotateCcw className="h-3.5 w-3.5 opacity-90" aria-hidden="true" />,
                onClick: () => onOpenRefund(estimation),
              });
            }
            if (
              isInternal &&
              estimation.status === 'livre' &&
              onConfirmReceipt
            ) {
              actionTabs.push({
                id: 'confirm-receipt',
                label: tl('Récupérer à l’entrepôt'),
                icon: <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />,
                tone: 'accent',
                onClick: () => onConfirmReceipt(estimation),
              });
            }
            if (showTrackingButton) {
              actionTabs.push({
                id: 'tracking',
                label:
                  effectiveLang !== 'fr'
                    ? pDict.logisticsTitle
                    : isForwarder
                      ? 'Logistique et livraisons'
                      : 'Logistique & livraisons',
                icon: <Truck className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />,
                onClick: () =>
                  onOpenTracking(
                    estimation,
                    !isExternal && estimation.status === 'livraison_client'
                      ? 'shipment'
                      : 'receipt',
                  ),
              });
            }
            if (canViewOrderHistory) {
              actionTabs.push({
                id: 'history',
                label: tl('Historique'),
                badge: visibleHistoryCount,
                disabled: visibleHistoryCount === 0,
                icon: <History className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />,
                onClick: () => onOpenHistory(estimation),
              });
            }
            if (isInternal && onOpenCallHistory) {
              actionTabs.push({
                id: 'calls',
                label: tl('Historique des appels'),
                badge: orderCalls.length,
                icon: <Phone className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />,
                onClick: () => onOpenCallHistory(estimation),
              });
            }
            if (showChatButton) {
              actionTabs.push({
                id: 'chat',
                label: tl('Messagerie'),
                badge: unread > 0 ? unread : undefined,
                icon: <MessageSquare className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />,
                onClick: () => onOpenChat(estimation),
              });
            }
            if (
              isInternal &&
              (isAdmin || role === 'commercial') &&
              onRevertLastStep
            ) {
              const revertPlan = getPreviousStepTarget(estimation);
              if (revertPlan) {
                actionTabs.push({
                  id: 'revert-step',
                  label: tl(`Retour : ${revertPlan.shortLabel}`),
                  icon: <Undo2 className="h-3.5 w-3.5 opacity-85" aria-hidden="true" />,
                  onClick: () => onRevertLastStep(estimation),
                });
              }
            }
            if (estimation.attachment && (!isExternal || canSeeSitePhoto)) {
              actionTabs.push({
                id: 'photo',
                label: tl('Photo du site'),
                icon: <ImageIcon className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />,
                onClick: () => onOpenPhoto(estimation),
              });
            }

            const isExpiredInTrash =
              isInternal &&
              (isAdmin || role === 'commercial') &&
              estimation.status === 'corbeille' &&
              Boolean(estimation.expiredAt || estimation.trashReason === EXPIRED_MOTIF);

            return (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--line)] pt-3">
                <SlidingGlassTabs
                  items={actionTabs}
                  ariaLabel="Actions rapides du dossier"
                  tabIndex={tabIndex}
                  size="sm"
                />
                {isExpiredInTrash && onRecreateCustomerSpace && (
                  <button
                    type="button"
                    tabIndex={tabIndex}
                    onClick={() => onRecreateCustomerSpace(estimation)}
                    className="obs-btn h-8 rounded-full border border-amber-600/35 px-3 text-xs font-medium text-amber-800 whitespace-nowrap dark:border-amber-400/35 dark:text-amber-200"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Rétablir l’espace client</span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      </div>
      <ProductTechSpecsModal
        open={Boolean(specsModalLine)}
        onClose={() => setSpecsModalLine(null)}
        line={specsModalLine}
        estimation={estimation}
      />
      <PhotoPreviewModal
        preview={productPhotoPreview}
        headingPrefix={
          effectiveLang === 'zh'
            ? '产品图片'
            : effectiveLang === 'en'
              ? 'Product photo'
              : 'Photo du produit'
        }
        onClose={() => setProductPhotoPreview(null)}
      />
    </div>
  );
}
