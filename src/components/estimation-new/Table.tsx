'use client';

import gsap from 'gsap';
import {findCatalogProductImage, getProductImageVariants} from '@/lib/estimation-new/catalog';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CreditCard,
  Eye,
  History,
  Image as ImageIcon,
  KeyRound,
  Lock,
  MessageSquare,
  MoreHorizontal,
  PackageCheck,
  Pencil,
  RotateCcw,
  Send,
  SendHorizontal,
  ShieldCheck,
  Trash2,
  Truck,
  Undo2,
  Unlock,
  User,
  UserPlus,
  X,
  XOctagon,
  type LucideIcon,
} from 'lucide-react';
import {useEffect, useLayoutEffect, useRef, useState, type CSSProperties} from 'react';
import {
  CHANNEL_LABELS,
  EXPIRED_MOTIF,
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
  SHIPMENT_STATUS_LABELS,
  STATUS_TINTS,
  getCoherentOrderStatusLabel,
  getForwarderEffectiveStatus,
  getPreviousStepTarget,
  getSupplierEffectiveStatus,
  getSupplierPrepStatus,
  type ActorProfile,
  type Customer,
  type Estimation,
  type EstimationMode,
  type EstimationStatus,
  type StatusTabId,
  type Supplier,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import type {DossierGroupStatus, PaymentGroupStatus} from '@/lib/estimation-new/shared/pendingStatuses';
import {isDeliveredWithBalanceDue} from '@/lib/estimation-new/shared/warehouseRules';
import {
  formatCurrency,
  formatDateCompact,
  formatDateShort,
  formatDateTime,
  formatRentalCountdown,
} from '@/lib/estimation-new/utils/calculations';
import {
  canTransitionToOrderStatus,
  getDisplayPrimaryRef,
  getDisplaySecondaryEstRef,
  isEstimationNewForCommercial,
  shouldShowTrackingColumnForTab,
} from '@/lib/estimation-new/shared/orderRules';
import {
  canDeleteOrTrash,
  canManagePayments,
  computePaymentSummary,
  isPaidEnoughToProcess,
  type PaymentSummary,
} from '@/lib/estimation-new/utils/commerce';
import {formatValidityCountdown, getCommittedClientDate} from '@/lib/estimation-new/utils/leadTime';
import {
  getExternalRecipientPrimaryLabel,
  getExternalRecipientSecondaryLabel,
  hasVisibleSection,
  isExternalPartnerRole,
  safeComputeTotals,
} from '@/lib/estimation-new/utils/permissionsApi';
import {
  AvatarThumb,
  RichSelect,
  getAvatarGradient,
  getInitials,
  type RichSelectOption,
} from './RichSelect';
import {RollingText} from './RollingText';
import {TableRowAccordion} from './TableRowAccordion';
import {getActiveCallbackForCalls, type CallLogEntry} from '@/lib/estimation-new/shared/calls';
import {hasForwarderTrackingReady} from '@/lib/estimation-new/shared/logistics';
import {canMarkRentalReturned, isRentalOverdue, isTestRental} from '@/lib/estimation-new/shared/rentalAlerts';
import {UserAvatar} from './UserAvatar';
import {SLIDE_MOTION_CONFIG} from '@/lib/estimation-new/utils/tabMotion';
import {
  formatPartnerDate,
  getPartnerDictionary,
  translatePartnerStatusLabel,
  type PartnerLanguageCode,
} from '@/lib/estimation-new/shared/partnerI18n';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';

interface TableProps {
  items: Estimation[];
  totalFilteredCount: number;
  role: UserRole;
  mode: EstimationMode;
  currentActorName?: string;
  salesReps?: ActorProfile[];
  suppliers: Supplier[];
  customers: Customer[];
  showPurchasePrices: boolean;
  selectedIds: Set<string>;
  nowMs: number;
  page: number;
  pageSize: number;
  waveConfig: {
    key: number;
    wait: number;
    reverseFirst: boolean;
  };
  slideConfig?: {
    key: number;
    direction: 1 | -1;
  };
  onWaveStateChange?: (busy: boolean) => void;
  onAssignSales?: (estimationId: string, salesName: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllPage: (checked: boolean) => void;
  onOpenDetails: (estimation: Estimation) => void;
  onOpenCustomer?: (estimation: Estimation) => void;
  onOpenHistory: (estimation: Estimation) => void;
  onOpenChat: (estimation: Estimation) => void;
  onOpenTracking: (estimation: Estimation, leg?: 'receipt' | 'shipment') => void;
  onOpenPayment?: (estimation: Estimation) => void;
  onOpenRefund?: (estimation: Estimation) => void;
  onOpenTransmit: (estimation: Estimation) => void;
  onOpenPermissions?: (estimation: Estimation) => void;
  onForwarderPickup?: (estimation: Estimation) => void;
  onForwarderDeliver?: (estimation: Estimation) => void;
  onSupplierMarkReady?: (estimation: Estimation) => void;
  onSupplierSetPrepDays?: (
    estimation: Estimation,
    days: number,
    delayReason?: string,
  ) => Promise<void>;
  onRowExpand?: (estimation: Estimation) => void;
  supplierPrepMaxDays?: number;
  activeTabId?: StatusTabId;
  partnerLang?: PartnerLanguageCode;
  exitingRowId?: string | null;
  highlightedRowId?: string | null;
  onQuickAddTrackingStep?: (estimation: Estimation) => void;
  onOpenReturn: (estimation: Estimation) => void;
  onOpenPhoto: (estimation: Estimation) => void;
  onValidate: (estimation: Estimation) => void;
  onMarkRented: (estimation: Estimation) => void;
  onMarkRentalReturned?: (estimation: Estimation) => void;
  onSendToDelivery: (estimation: Estimation) => void;
  onMarkDelivered: (estimation: Estimation) => void;
  onConfirmReceipt: (estimation: Estimation) => void;
  onArchive: (estimation: Estimation) => void;
  onToggleLock: (estimation: Estimation) => void;
  onRestoreToPending: (estimation: Estimation) => void;
  onRevertLastStep?: (estimation: Estimation) => void;
  onRestoreFromTrash: (estimation: Estimation) => void;
  onRequestTrash: (estimation: Estimation) => void;
  onRequestDeletePermanent: (estimation: Estimation) => void;
  emptyAction?: {label: string; onClick: () => void};
  callsByCustomer?: Map<string, CallLogEntry[]>;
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
}

const WIDTH_FACTORS = [
  {a: 0.92, b: 0.84, c: 0.78, d: 0.74},
  {a: 0.78, b: 0.68, c: 0.9, d: 0.88},
  {a: 0.86, b: 0.95, c: 0.66, d: 0.64},
  {a: 0.8, b: 0.72, c: 0.84, d: 0.8},
  {a: 0.9, b: 0.82, c: 0.72, d: 0.7},
];

// Distinct theme-aware hover hue for each action icon
const ACTION_COLORS = {
  customer: 'var(--act-customer)',
  history: 'var(--act-history)',
  edit: 'var(--act-edit)',
  payment: 'var(--act-payment)',
  validate: 'var(--act-validate)',
  transmit: 'var(--act-transmit)',
  permissions: 'var(--act-transmit)',
  rent: 'var(--act-rent)',
  messages: 'var(--act-messages)',
  tracking: 'var(--act-tracking)',
  ship: 'var(--act-ship)',
  delivered: 'var(--act-delivered)',
  confirmReceipt: 'var(--act-confirmReceipt)',
  return: 'var(--act-return)',
  archive: 'var(--act-archive)',
  lock: 'var(--act-lock)',
  unlock: 'var(--act-unlock)',
  restore: 'var(--act-restore)',
  recreateSpace: 'var(--act-tracking)',
  trash: 'var(--act-trash)',
  deletePermanent: 'var(--act-deletePermanent)',
} as const;

const STATUS_ICONS: Record<EstimationStatus, LucideIcon> = {
  en_attente: Clock,
  en_attente_validation_admin: AlertTriangle,
  traite: Check,
  loue: KeyRound,
  termine: CheckCircle2,
  retourne: Undo2,
  fournisseur: ClipboardCheck,
  en_livraison: Truck,
  livre: PackageCheck,
  reception_confirmee: BadgeCheck,
  livraison_client: Truck,
  archive: Archive,
  corbeille: Trash2,
};

interface ActionSpec {
  key: string;
  label: string;
  icon: LucideIcon;
  color: string;
  onClick: () => void;
  disabled?: boolean;
  muted?: boolean;
  unreadDot?: boolean;
}

function ActionIconButton({
  spec,
  alignRight,
  placeBottom,
}: {
  spec: ActionSpec;
  alignRight: boolean;
  placeBottom: boolean;
}) {
  const Icon = spec.icon;
  return (
    <span title={spec.disabled ? spec.label : undefined} className="inline-flex">
      <button
        type="button"
        disabled={spec.disabled}
        aria-disabled={spec.muted || spec.disabled || undefined}
        onClick={spec.onClick}
        aria-label={spec.label}
        style={{'--act-color': spec.color} as CSSProperties}
        className={`act-btn ${spec.muted || spec.disabled ? 'act-btn--muted' : ''}`}
      >
        <Icon className="h-[15px] w-[15px]" strokeWidth={1.85} aria-hidden="true" />
        {spec.unreadDot && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[var(--card-top)] dark:bg-[#4fdc9f]"
          />
        )}
        <span
          role="tooltip"
          className={`act-tip ${alignRight ? 'act-tip--right' : ''} ${
            placeBottom ? 'act-tip--bottom' : ''
          }`}
        >
          {spec.label}
        </span>
      </button>
    </span>
  );
}

const OVERFLOW_PRIORITY = [
  'deletePermanent',
  'trash',
  'history',
  'permissions',
  'return',
  'payment',
  'edit',
  'tracking',
  'archive',
  'lock',
  'restore',
  'recreateSpace',
  'view',
];

const DESTRUCTIVE_ACTION_KEYS = new Set(['trash', 'deletePermanent']);

function splitActions(
  actions: ActionSpec[],
  maxSlots: number,
): {primary: ActionSpec[]; overflow: ActionSpec[]} {
  if (actions.length <= maxSlots) {
    return {primary: actions, overflow: []};
  }
  const keepCount = Math.max(1, maxSlots - 1);
  const toMove = actions.length - keepCount;
  const moveKeys = new Set<string>();

  for (const key of OVERFLOW_PRIORITY) {
    if (moveKeys.size >= toMove) break;
    const candidate = actions.find((a) => a.key === key && !moveKeys.has(a.key) && !a.unreadDot);
    if (candidate) moveKeys.add(candidate.key);
  }
  for (const act of actions) {
    if (moveKeys.size >= toMove) break;
    if (!moveKeys.has(act.key) && !act.unreadDot) moveKeys.add(act.key);
  }
  for (const act of actions) {
    if (moveKeys.size >= toMove) break;
    if (!moveKeys.has(act.key)) moveKeys.add(act.key);
  }

  const primary = actions.filter((a) => !moveKeys.has(a.key));
  const rawOverflow = actions.filter((a) => moveKeys.has(a.key));
  const overflow = [
    ...rawOverflow.filter((a) => !DESTRUCTIVE_ACTION_KEYS.has(a.key)),
    ...rawOverflow.filter((a) => DESTRUCTIVE_ACTION_KEYS.has(a.key)),
  ];
  return {primary, overflow};
}

function ActionOverflowMenu({
  items,
  isOpen,
  openUp,
  onToggle,
  onClose,
}: {
  items: ActionSpec[];
  isOpen: boolean;
  openUp: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const hasUnread = items.some((a) => a.unreadDot);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (menuRef.current && target && !menuRef.current.contains(target)) {
        onCloseRef.current();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const firstDestructiveIdx = items.findIndex((a) => DESTRUCTIVE_ACTION_KEYS.has(a.key));

  return (
    <div ref={menuRef} className="relative flex-shrink-0">
      <button
        type="button"
        aria-label="Plus d’actions"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={`act-btn ${isOpen ? 'act-btn--open' : ''}`}
      >
        <MoreHorizontal className="h-[15px] w-[15px]" strokeWidth={1.9} aria-hidden="true" />
        {hasUnread && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[var(--card-top)] dark:bg-[#4fdc9f]"
          />
        )}
        {!isOpen && (
          <span role="tooltip" className="act-tip act-tip--right">
            Plus d’actions
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          className={`obs-panel est-actions-menu min-w-[218px] rounded-xl p-1.5 ${
            openUp ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]'
          }`}
        >
          {items.map((spec, idx) => {
            const Icon = spec.icon;
            const isDestructive = DESTRUCTIVE_ACTION_KEYS.has(spec.key);
            return (
              <div key={spec.key}>
                {firstDestructiveIdx > 0 && idx === firstDestructiveIdx && (
                  <div className="my-1 h-px bg-[var(--line)]" role="separator" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={spec.disabled}
                  aria-disabled={spec.muted || undefined}
                  onClick={() => {
                    onClose();
                    spec.onClick();
                  }}
                  style={{'--act-color': spec.color} as CSSProperties}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                    spec.disabled
                      ? 'cursor-not-allowed text-[var(--faint)] opacity-45'
                      : spec.muted
                        ? 'text-[var(--muted)] opacity-60 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
                        : isDestructive
                          ? 'text-rose-600 hover:bg-rose-500/10 dark:text-[#fb7185] dark:hover:bg-rose-500/12'
                          : 'text-[var(--ink-soft)] hover:bg-slate-900/[0.05] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon
                    className="h-3.5 w-3.5 shrink-0"
                    style={
                      spec.disabled || spec.muted || isDestructive
                        ? undefined
                        : {color: spec.color}
                    }
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <span className="truncate">{spec.label}</span>
                  {spec.unreadDot && (
                    <span
                      aria-hidden="true"
                      className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 dark:bg-[#4fdc9f]"
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function getPrimaryProductPhoto(
  estimation: Estimation,
): {url: string; thumbUrl: string; name: string} | null {
  const products = Array.isArray(estimation.products) ? estimation.products : [];
  for (const p of products) {
    const resolved =
      (typeof p.imageUrl === 'string' && p.imageUrl.trim().length > 0 ? p.imageUrl.trim() : '') ||
      findCatalogProductImage(p) ||
      '';
    const variants = getProductImageVariants(resolved);
    if (variants) {
      return {
        url: variants.fullUrl,
        thumbUrl: variants.thumbUrl,
        name: p.name || p.reference || estimation.number,
      };
    }
  }
  const thumbVariants = getProductImageVariants(estimation.productThumbnailUrl);
  if (thumbVariants) {
    return {
      url: thumbVariants.fullUrl,
      thumbUrl: thumbVariants.thumbUrl,
      name: estimation.productThumbnailName || estimation.number,
    };
  }
  return null;
}

function AttachmentThumb({
  estimation,
  onClick,
  compact = false,
}: {
  estimation: Estimation;
  onClick: () => void;
  compact?: boolean;
}) {
  const [errored, setErrored] = useState(false);

  if (!estimation.attachment) {
    return (
      <span
        className={`inline-flex h-8 ${compact ? 'w-[38px]' : 'w-[42px]'} items-center justify-center rounded-[7px] border border-dashed border-[var(--line-strong)] text-[11px] text-[var(--faint)]`}
      >
        —
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`Photo du site : ${estimation.attachment.caption || estimation.attachment.fileName}`}
      aria-label={`Ouvrir la photo du site pour ${estimation.number}`}
      className={`inline-flex h-8 ${compact ? 'w-[38px]' : 'w-[42px]'} shrink-0 items-center justify-center overflow-hidden rounded-[7px] bg-slate-100 ring-1 ring-slate-900/10 transition-transform duration-150 hover:scale-105 hover:ring-slate-900/25 dark:bg-[#1a1a22] dark:ring-white/10 dark:hover:ring-white/25`}
    >
      {errored ? (
        <ImageIcon className="h-3.5 w-3.5 text-[var(--muted)]" />
      ) : (
        <img
          src={estimation.attachment.url}
          alt={estimation.attachment.caption || estimation.number}
          referrerPolicy="no-referrer"
          onError={() => setErrored(true)}
          className="h-full w-full object-cover"
        />
      )}
    </button>
  );
}

function ProductPhotoThumb({
  url,
  thumbUrl,
  name,
  compact = false,
  onPreview,
}: {
  url: string;
  thumbUrl?: string;
  name: string;
  compact?: boolean;
  onPreview: (photo: {url: string; name: string}) => void;
}) {
  const [errored, setErrored] = useState(false);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onPreview({url, name});
      }}
      title={`Photo du produit : ${name}`}
      aria-label={`Voir la photo du produit ${name}`}
      className={`inline-flex h-8 ${compact ? 'w-[38px]' : 'w-[42px]'} shrink-0 items-center justify-center overflow-hidden rounded-[7px] bg-slate-100 ring-1 ring-[var(--accent)]/25 transition-transform duration-150 hover:scale-105 hover:ring-[var(--accent)]/60 dark:bg-[#1a1a22] dark:ring-white/14 dark:hover:ring-[var(--accent)]/70`}
    >
      {errored ? (
        <ImageIcon className="h-3.5 w-3.5 text-[var(--muted)]" />
      ) : (
        <img
          src={thumbUrl || url}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setErrored(true)}
          className="h-full w-full object-cover"
        />
      )}
    </button>
  );
}

export function Table({
  items,
  totalFilteredCount,
  role,
  mode,
  currentActorName,
  salesReps = [],
  suppliers,
  customers,
  showPurchasePrices,
  selectedIds,
  nowMs,
  page,
  pageSize,
  waveConfig,
  slideConfig,
  onWaveStateChange,
  onAssignSales,
  onPageChange,
  onPageSizeChange,
  onToggleSelect,
  onToggleSelectAllPage,
  onOpenDetails,
  onOpenCustomer,
  onOpenHistory,
  onOpenChat,
  onOpenTracking,
  onOpenPayment,
  onOpenRefund,
  onOpenTransmit,
  onOpenPermissions,
  onForwarderPickup,
  onForwarderDeliver,
  onOpenReturn,
  onOpenPhoto,
  onValidate,
  onMarkRented,
  onMarkRentalReturned,
  onSendToDelivery,
  onMarkDelivered,
  onConfirmReceipt,
  onArchive,
  onToggleLock,
  onRestoreToPending,
  onRevertLastStep,
  onRestoreFromTrash,
  onRequestTrash,
  onRequestDeletePermanent,
  emptyAction,
  callsByCustomer,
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
  onSupplierMarkReady,
  onSupplierSetPrepDays,
  onRowExpand,
  supplierPrepMaxDays,
  activeTabId,
  partnerLang = 'fr',
  exitingRowId,
  highlightedRowId,
  onQuickAddTrackingStep,
}: TableProps) {
  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const isExternal = isExternalPartnerRole(role);
  const {t: appT, tl, lang: appLang} = useAppLang();
  const pDict = getPartnerDictionary(partnerLang);
  const trStatus = (label: string) =>
    isExternal && partnerLang !== 'fr' ? translatePartnerStatusLabel(label, partnerLang) : tl(label);
  const localizeStatus = trStatus;
  const showSelection = !isExternal && role !== 'client';
  const isLocation = !isExternal && mode === 'location';

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const ghostHostRef = useRef<HTMLDivElement | null>(null);
  const emptyRef = useRef<HTMLDivElement | null>(null);
  const lastWaveKeyRef = useRef<number>(-1);
  const lastSlideKeyRef = useRef<number>(slideConfig?.key ?? 0);
  const prevMarkupRef = useRef<string>('');
  const prevHeightRef = useRef<number>(0);
  const onWaveStateRef = useRef(onWaveStateChange);
  onWaveStateRef.current = onWaveStateChange;

  const isEmpty = totalFilteredCount === 0;
  const [maxActionSlots, setMaxActionSlots] = useState<number>(5);
  const [openMenuRowId, setOpenMenuRowId] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (isEmpty) return;
    const el = wrapRef.current;
    if (!el) return;
    const updateSlots = (width: number) => {
      if (!width) return;
      const next = width < 440 ? 3 : width < 560 ? 4 : width < 1140 ? 5 : 6;
      setMaxActionSlots((prev) => (prev === next ? prev : next));
    };
    updateSlots(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSlots(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isEmpty]);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setExpandedIds(new Set());
    setOpenMenuRowId(null);
  }, [waveConfig.key, slideConfig?.key]);

  const toggleExpand = (id: string) => {
    const willOpen = !expandedIds.has(id);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (willOpen && onRowExpand) {
      const found = items.find((item) => item.id === id);
      if (found) onRowExpand(found);
    }
  };

  const [previewProductPhoto, setPreviewProductPhoto] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const showClientCol = !isSupplier;
  const showTrackingCol = shouldShowTrackingColumnForTab(role, activeTabId ?? '', isLocation);

  const gridClass = isSupplier
    ? 'est-grid--supplier'
    : isForwarder
      ? 'est-grid--forwarder'
      : showTrackingCol
        ? 'est-grid'
        : 'est-grid--no-tracking';

  const itemSignature = items.map((e) => `${e.id}:${e.updatedAt}:${e.status}`).join('|');

  // Keep unified diagonal light-wave gradient geometry synced across all skeleton bars
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      const br = body.getBoundingClientRect();
      if (!br.width || !br.height) return;
      const k = body.offsetWidth ? br.width / body.offsetWidth : 1;
      body.style.setProperty('--bw', `${body.offsetWidth}px`);
      body.style.setProperty('--bh', `${body.offsetHeight}px`);
      body.querySelectorAll<HTMLElement>('.wave-sk').forEach((bar) => {
        const r = bar.getBoundingClientRect();
        bar.style.setProperty('--bx', `${(r.left - br.left) / k}px`);
        bar.style.setProperty('--by', `${(r.top - br.top) / k}px`);
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    if (document.fonts) {
      void document.fonts.ready.then(measure);
    }
    return () => ro.disconnect();
  }, [itemSignature, gridClass, waveConfig.key]);

  // Unified GSAP wave-of-light choreography + staggered row/cell reveal + rolling digits
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) {
      onWaveStateRef.current?.(false);
      return;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rows = Array.from(body.querySelectorAll<HTMLElement>('[data-wave-row]'));
    const allBars = Array.from(body.querySelectorAll<HTMLElement>('.wave-sk'));
    const plainBars = allBars.filter((b) => !b.classList.contains('wave-pill__fill'));
    const pillFills = Array.from(body.querySelectorAll<HTMLElement>('.wave-pill__fill'));
    const allVals = Array.from(body.querySelectorAll<HTMLElement>('.wave-val, .wave-pill__in'));
    const lines = Array.from(body.querySelectorAll<HTMLElement>('.wave-row__line'));
    const amtBars = Array.from(body.querySelectorAll<HTMLElement>('[data-anchor="right"]'));

    const snapDigits = (root: ParentNode, atZero: boolean) => {
      root.querySelectorAll<HTMLElement>('.roll-dg').forEach((dg) => {
        const strip = dg.querySelector<HTMLElement>('.roll-dg__strip');
        if (!strip) return;
        const d = Number(dg.dataset.d ?? 0);
        gsap.set(strip, {yPercent: atZero ? 0 : -((10 + d) / 20) * 100});
      });
    };

    const measureBars = () => {
      const br = body.getBoundingClientRect();
      if (!br.width || !br.height) return;
      const k = body.offsetWidth ? br.width / body.offsetWidth : 1;
      body.style.setProperty('--bw', `${body.offsetWidth}px`);
      body.style.setProperty('--bh', `${body.offsetHeight}px`);
      allBars.forEach((bar) => {
        const r = bar.getBoundingClientRect();
        bar.style.setProperty('--bx', `${(r.left - br.left) / k}px`);
        bar.style.setProperty('--by', `${(r.top - br.top) / k}px`);
      });
    };

    const isWaveTrigger = lastWaveKeyRef.current !== waveConfig.key;
    lastWaveKeyRef.current = waveConfig.key;

    const slideKey = slideConfig?.key ?? 0;
    const isSlideTrigger = !isWaveTrigger && slideKey !== lastSlideKeyRef.current;
    lastSlideKeyRef.current = slideKey;

    if (rows.length === 0) {
      onWaveStateRef.current?.(false);
      return;
    }

    const ctx = gsap.context(() => {
      const showSettled = () => {
        gsap.set(plainBars, {opacity: 0, scaleX: 0.35, filter: 'blur(0px)'});
        gsap.set(pillFills, {scaleX: 0});
        gsap.set(allVals, {opacity: 1, y: 0, filter: 'blur(0px)'});
        gsap.set(lines, {scaleX: 1, opacity: 1});
        snapDigits(body, false);
        onWaveStateRef.current?.(false);
      };

      // Directional cross-slide transition on tab/page switches (Animorio-inspired)
      if (isSlideTrigger) {
        showSettled();
        const dir = slideConfig?.direction ?? 1;
        const ghostHost = ghostHostRef.current;

        // Clean any leftover ghost layer from rapid consecutive tab clicks
        if (ghostHost) {
          ghostHost.querySelectorAll('.cst-ghost-layer').forEach((el) => {
            gsap.killTweensOf(el.querySelectorAll('*'));
            el.remove();
          });
        }

        if (reduced) {
          gsap.fromTo(body, {opacity: 0}, {opacity: 1, duration: 0.25, clearProps: 'opacity'});
          return;
        }

        const oldHeight = prevHeightRef.current;
        const newHeight = body.offsetHeight;

        if (ghostHost && prevMarkupRef.current) {
          const ghost = document.createElement('div');
          ghost.className = 'cst-ghost-layer';
          ghost.setAttribute('aria-hidden', 'true');
          ghost.setAttribute('inert', '');
          ghost.innerHTML = prevMarkupRef.current;
          ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
          ghostHost.appendChild(ghost);
          const ghostRows = Array.from(ghost.querySelectorAll<HTMLElement>('[data-wave-row]'));
          if (ghostRows.length > 0) {
            gsap.to(ghostRows, {
              x: -dir * SLIDE_MOTION_CONFIG.distancePx,
              opacity: 0,
              filter: 'blur(2px)',
              duration: SLIDE_MOTION_CONFIG.exitDurationSec,
              ease: 'power1.in',
              stagger: SLIDE_MOTION_CONFIG.staggerSec * 0.4,
              onComplete: () => ghost.remove(),
            });
          } else {
            gsap.to(ghost, {
              x: -dir * SLIDE_MOTION_CONFIG.distancePx,
              opacity: 0,
              duration: SLIDE_MOTION_CONFIG.exitDurationSec,
              ease: 'power1.in',
              onComplete: () => ghost.remove(),
            });
          }
        }

        gsap.fromTo(
          rows,
          {
            x: dir * SLIDE_MOTION_CONFIG.distancePx,
            opacity: 0,
            filter: 'blur(2px)',
          },
          {
            x: 0,
            opacity: 1,
            filter: 'blur(0px)',
            duration: SLIDE_MOTION_CONFIG.enterDurationSec,
            ease: 'back.out(1.35)',
            stagger: SLIDE_MOTION_CONFIG.staggerSec,
            delay: SLIDE_MOTION_CONFIG.enterDelaySec,
            clearProps: 'transform,filter,opacity',
          },
        );

        if (oldHeight > 0 && Math.abs(oldHeight - newHeight) > 4) {
          gsap.fromTo(
            body,
            {height: oldHeight, overflow: 'hidden'},
            {
              height: newHeight,
              duration: SLIDE_MOTION_CONFIG.heightDurationSec,
              ease: 'power3.inOut',
              onComplete: () => {
                gsap.set(body, {clearProps: 'height,overflow'});
              },
            },
          );
        }
        return;
      }

      // Instant render on search/filter/data edits without replaying skeleton wave
      if (!isWaveTrigger || reduced) {
        showSettled();
        return;
      }

      if (ghostHostRef.current) {
        ghostHostRef.current.querySelectorAll('.cst-ghost-layer').forEach((el) => {
          gsap.killTweensOf(el.querySelectorAll('*'));
          el.remove();
        });
      }

      onWaveStateRef.current?.(true);
      measureBars();

      const wave = {p: -30};
      const paintWave = () => body.style.setProperty('--wave', `${wave.p}%`);
      const waveTw = gsap.fromTo(
        wave,
        {p: -30},
        {
          p: 130,
          duration: 1.35,
          ease: 'sine.inOut',
          repeat: -1,
          repeatDelay: 0.2,
          onUpdate: paintWave,
          paused: true,
        },
      );

      const tl = gsap.timeline();
      const setSkeletonImmediate = () => {
        gsap.set(plainBars, {
          opacity: 1,
          scaleX: 1,
          filter: 'blur(0px)',
          transformOrigin: 'left center',
        });
        gsap.set(amtBars, {transformOrigin: 'right center'});
        gsap.set(pillFills, {scaleX: 1, transformOrigin: 'right center'});
        gsap.set(allVals, {opacity: 0, y: 0, filter: 'blur(0px)'});
        gsap.set(lines, {scaleX: 1, opacity: 0.65});
        snapDigits(body, true);
      };

      let loadStart = 0;

      if (waveConfig.reverseFirst) {
        // Restore visible settled state synchronously after ctx.revert(), then dissolve bottom-to-top
        gsap.set(plainBars, {opacity: 0, scaleX: 0.35, filter: 'blur(0px)', transformOrigin: 'left center'});
        gsap.set(amtBars, {transformOrigin: 'right center'});
        gsap.set(pillFills, {scaleX: 0, transformOrigin: 'right center'});
        gsap.set(allVals, {opacity: 1, y: 0, filter: 'blur(0px)'});
        gsap.set(lines, {scaleX: 1, opacity: 1});
        snapDigits(body, false);
        const rev = [...rows].reverse();
        rev.forEach((row, i) => {
          const t = i * 0.045;
          tl.to(
            row.querySelectorAll('.wave-val, .wave-pill__in'),
            {opacity: 0, y: 2, filter: 'blur(4px)', duration: 0.24, ease: 'power2.in'},
            t,
          )
            .to(
              row.querySelectorAll('.wave-sk:not(.wave-pill__fill)'),
              {scaleX: 1, opacity: 1, filter: 'blur(0px)', duration: 0.3, ease: 'power3.out'},
              t + 0.08,
            )
            .to(
              row.querySelectorAll('.wave-pill__fill'),
              {scaleX: 1, duration: 0.3, ease: 'power3.out'},
              t + 0.07,
            );
        });
        loadStart = (rev.length - 1) * 0.045 + 0.38;
        tl.call(
          () => {
            snapDigits(body, true);
            measureBars();
            waveTw.play(0);
          },
          undefined,
          loadStart,
        );
      } else {
        setSkeletonImmediate();
        waveTw.play(0);
      }

      const wait = waveConfig.wait;
      const rowGap = rows.length > 6 ? 0.065 : 0.11;
      const cellGap = 0.032;
      const rollDur = 0.72;

      rows.forEach((row, i) => {
        const t = loadStart + wait + i * rowGap;
        const cells = Array.from(row.querySelectorAll<HTMLElement>('[data-wave-cell]'));
        cells.forEach((cell, j) => {
          const c = t + j * cellGap;
          const cellPlain = cell.querySelectorAll('.wave-sk:not(.wave-pill__fill)');
          const cellVals = cell.querySelectorAll('.wave-val, .wave-pill__in');
          if (cellPlain.length) {
            tl.to(
              cellPlain,
              {scaleX: 0.32, opacity: 0, filter: 'blur(2px)', duration: 0.34, ease: 'power3.in'},
              c,
            );
          }
          if (cellVals.length) {
            tl.fromTo(
              cellVals,
              {opacity: 0, y: 4, filter: 'blur(5px)'},
              {
                immediateRender: false,
                opacity: 1,
                y: -1,
                filter: 'blur(0px)',
                duration: 0.36,
                ease: 'power3.out',
              },
              c + 0.13,
            ).to(cellVals, {y: 0, duration: 0.42, ease: 'elastic.out(1, 0.55)'}, c + 0.49);
          }

          if (cell.hasAttribute('data-amt-cell')) {
            cell.querySelectorAll<HTMLElement>('.roll-dg').forEach((dg, n) => {
              const strip = dg.querySelector<HTMLElement>('.roll-dg__strip');
              if (!strip) return;
              const d = Number(dg.dataset.d ?? 0);
              tl.fromTo(
                strip,
                {yPercent: 0},
                {
                  immediateRender: false,
                  yPercent: -((10 + d) / 20) * 100,
                  duration: rollDur + n * 0.04,
                  ease: 'expo.out',
                },
                c + 0.1,
              );
            });
          }

          if (cell.hasAttribute('data-status-cell')) {
            const fill = cell.querySelector('.wave-pill__fill');
            const pill = cell.querySelector('.wave-pill');
            if (fill) {
              tl.to(fill, {scaleX: 0, duration: 0.42, ease: 'power3.inOut'}, c);
            }
            if (pill) {
              tl.fromTo(
                pill,
                {scale: 1},
                {
                  immediateRender: false,
                  keyframes: [
                    {scale: 1.06, duration: 0.12, ease: 'power2.out'},
                    {scale: 1, duration: 0.42, ease: 'elastic.out(1, 0.48)'},
                  ],
                },
                c + 0.25,
              );
            }
          }
        });

        const line = row.querySelector('.wave-row__line');
        if (line) {
          tl.fromTo(
            line,
            {scaleX: 0.16, opacity: 0.25},
            {immediateRender: false, scaleX: 1, opacity: 1, duration: 0.5, ease: 'power2.out'},
            t + 0.08,
          );
        }
      });

      const lastRowStart = loadStart + wait + (rows.length - 1) * rowGap;
      const countRevealAt = lastRowStart + 0.46;
      tl.call(
        () => {
          onWaveStateRef.current?.(false);
        },
        undefined,
        countRevealAt,
      );
      tl.call(() => {
        waveTw.pause();
      }, undefined, lastRowStart + 0.85);
      tl.set(allVals, {clearProps: 'transform,filter'}, lastRowStart + 1.25);
      tl.call(
        () => {
          prevMarkupRef.current = body.innerHTML;
          prevHeightRef.current = body.offsetHeight;
        },
        undefined,
        lastRowStart + 1.28,
      );
    }, bodyRef);

    return () => {
      ctx.revert();
    };
  }, [waveConfig.key, waveConfig.wait, waveConfig.reverseFirst, slideConfig?.key, slideConfig?.direction, itemSignature]);

  // Snapshot rendered row markup & height after commit so the next directional tab/page slide can animate outgoing rows
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) {
      prevMarkupRef.current = '';
      prevHeightRef.current = 0;
      return;
    }
    prevMarkupRef.current = body.innerHTML;
    prevHeightRef.current = body.offsetHeight;
  }, [itemSignature, gridClass, isEmpty, slideConfig?.key, waveConfig.key]);

  // Directional entrance when switching onto an empty tab or page
  useLayoutEffect(() => {
    if (!isEmpty) return;
    const el = emptyRef.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dir = slideConfig?.direction ?? 1;
    if (reduced) {
      gsap.fromTo(el, {opacity: 0}, {opacity: 1, duration: 0.22, clearProps: 'opacity'});
      return;
    }
    gsap.fromTo(
      el,
      {x: dir * SLIDE_MOTION_CONFIG.distancePx, opacity: 0, filter: 'blur(2px)'},
      {
        x: 0,
        opacity: 1,
        filter: 'blur(0px)',
        duration: 0.48,
        ease: 'back.out(1.3)',
        clearProps: 'transform,filter,opacity',
      },
    );
  }, [isEmpty, slideConfig?.key, slideConfig?.direction]);

  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalFilteredCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalFilteredCount, safePage * pageSize);

  const allOnPageSelected =
    items.length > 0 && items.every((item) => selectedIds.has(item.id));
  const someOnPageSelected =
    items.some((item) => selectedIds.has(item.id)) && !allOnPageSelected;

  const supplierNameById = (id?: string) =>
    suppliers.find((s) => s.id === id)?.name ?? '';

  const isAdmin = role === 'admin';
  const canViewOrderHistory = isAdmin;
  const canOpenCustomerShortcut = (role === 'admin' || role === 'commercial') && Boolean(onOpenCustomer);

  const buildActions = (est: Estimation, paymentSummary: PaymentSummary | null): ActionSpec[] => {
    const historyArr = Array.isArray(est.history) ? est.history : [];
    const visibleHistoryCount = isExternal
      ? historyArr.filter((h) => !h.internalOnly).length
      : historyArr.length;
    const hasHistory = visibleHistoryCount > 0;
    const list: ActionSpec[] = [];
    if (canOpenCustomerShortcut && onOpenCustomer) {
      const clientLabel = est.client?.company || est.client?.name;
      list.push({
        key: 'customer',
        label: clientLabel ? `Voir la fiche client · ${clientLabel}` : 'Voir la fiche client',
        icon: User,
        color: ACTION_COLORS.customer,
        onClick: () => onOpenCustomer(est),
      });
    }
    if (canViewOrderHistory) {
      list.push({
        key: 'history',
        label: hasHistory
          ? isAdmin
            ? 'Historique & Traçabilité'
            : 'Historique du dossier'
          : 'Aucun événement enregistré',
        icon: History,
        color: ACTION_COLORS.history,
        onClick: () => onOpenHistory(est),
        disabled: !hasHistory,
      });
    }

    // Forwarder (transitaire): À récupérer shows only view + Récupérer; once picked up (En cours),
    // Logistique et livraisons opens the tracking drawer and Livré à l’entrepôt unlocks once filled.
    if (isForwarder) {
      const ready = Boolean(est.supplierReadyAt);
      const pickedUp = Boolean(est.pickedUpAt);
      const canOpenLogistics = pickedUp || est.status === 'en_livraison';
      const completed = Boolean(est.deliveredAt) || est.status === 'archive';
      const trackingReady = hasForwarderTrackingReady(est, {
        requireShippedDate: true,
        requireDeliveryDate: true,
      });
      list.push({
        key: 'view',
        label: 'Consulter la fiche',
        icon: Eye,
        color: ACTION_COLORS.edit,
        onClick: () => onOpenDetails(est),
      });
      if (!completed && pickedUp) {
        list.push({
          key: 'tracking',
          label: isExternal && partnerLang !== 'fr' ? pDict.logisticsTitle : 'Logistique et livraisons',
          icon: Truck,
          color: ACTION_COLORS.tracking,
          disabled: !canOpenLogistics,
          muted: !canOpenLogistics,
          onClick: () => {
            if (canOpenLogistics) onOpenTracking(est, 'receipt');
          },
        });
      }
      if (!pickedUp && !est.deliveredAt && onForwarderPickup) {
        list.push({
          key: 'pickup',
          label: ready
            ? isExternal && partnerLang !== 'fr'
              ? pDict.pickup
              : 'Récupérer'
            : isExternal && partnerLang !== 'fr'
              ? pDict.inPrepAtSupplier
              : 'En préparation chez le fournisseur',
          icon: PackageCheck,
          color: ACTION_COLORS.ship,
          disabled: !ready,
          muted: !ready,
          onClick: () => {
            if (ready) onForwarderPickup(est);
          },
        });
      }
      if (pickedUp && !est.deliveredAt && onForwarderDeliver) {
        const canDeliver = canOpenLogistics && trackingReady;
        list.push({
          key: 'deliver',
          label: canDeliver
            ? isExternal && partnerLang !== 'fr'
              ? pDict.markDeliveredWarehouse
              : 'Livré à l’entrepôt'
            : isExternal && partnerLang !== 'fr'
              ? pDict.forwarderMissingFieldsWarning
              : 'Ajoutez le numéro de suivi, la date de récupération et la date d’arrivée avant de livrer à l’entrepôt',
          icon: CheckCircle2,
          color: ACTION_COLORS.delivered,
          disabled: !canDeliver,
          muted: !canDeliver,
          onClick: () => {
            if (canDeliver) onForwarderDeliver(est);
          },
        });
      }
      return list;
    }

    const unread = isSupplier ? est.unreadForSupplier : est.unreadForInternal;
    const messageAction: ActionSpec = {
      key: 'messages',
      label:
        isExternal && partnerLang !== 'fr'
          ? unread > 0
            ? `${pDict.openChat} (${unread})`
            : pDict.openChat
          : unread > 0
            ? `Messages (${unread} non lu${unread > 1 ? 's' : ''})`
            : 'Messagerie du dossier',
      icon: MessageSquare,
      color: ACTION_COLORS.messages,
      onClick: () => onOpenChat(est),
      unreadDot: unread > 0,
    };

    if (isSupplier) {
      const supStatus = getSupplierEffectiveStatus(est) ?? est.status;
      const isReadOnly =
        Boolean(est.pickedUpAt) ||
        Boolean(est.deliveredAt) ||
        supStatus === 'archive' ||
        supStatus === 'en_livraison' ||
        supStatus === 'livre' ||
        supStatus === 'reception_confirmee';

      list.push(messageAction, {
        key: 'view',
        label: isExternal && partnerLang !== 'fr' ? pDict.viewSheet : 'Consulter les détails',
        icon: Eye,
        color: ACTION_COLORS.edit,
        onClick: () => onOpenDetails(est),
      });

      if (!isReadOnly && supStatus === 'fournisseur') {
        if (!est.supplierReadyAt) {
          const hasConfirmedDelay =
            typeof est.supplierExpectedDays === 'number' && est.supplierExpectedDays >= 1;
          list.push({
            key: 'ready',
            label: hasConfirmedDelay
              ? isExternal && partnerLang !== 'fr'
                ? pDict.markReady
                : 'Prête à être livrée'
              : 'Renseignez et confirmez d’abord le délai de préparation',
            icon: PackageCheck,
            color: ACTION_COLORS.ship,
            disabled: !hasConfirmedDelay,
            onClick: () => {
              if (!hasConfirmedDelay) return;
              if (onSupplierMarkReady) onSupplierMarkReady(est);
              else onSendToDelivery(est);
            },
          });
          list.push({
            key: 'return',
            label: 'Retourner au commercial',
            icon: Undo2,
            color: ACTION_COLORS.return,
            onClick: () => onOpenReturn(est),
          });
        }
      }
      return list;
    }

    const allowPayment = canManagePayments(role) && Boolean(onOpenPayment);
    const allowTransmit = role === 'admin' || role === 'commercial';
    const allowTrash = canDeleteOrTrash(role);
    const isTransitOrWarehouseStage =
      est.status === 'en_livraison' ||
      est.status === 'livre' ||
      est.status === 'reception_confirmee' ||
      est.status === 'livraison_client';
    const allowTrashOnOrder = allowTrash && (!isTransitOrWarehouseStage || isAdmin);
    const canTransmitPaid = canTransitionToOrderStatus(
      est as unknown as Record<string, unknown>,
      'fournisseur',
    );
    const canRentPaid = canTransitionToOrderStatus(
      est as unknown as Record<string, unknown>,
      'loue',
    );
    const canArchivePaid = canTransitionToOrderStatus(
      est as unknown as Record<string, unknown>,
      'archive',
    );
    const permissionsAction: ActionSpec | null =
      allowTransmit && onOpenPermissions && est.mode === 'vente'
        ? {
            key: 'permissions',
            label: 'Permissions & partage',
            icon: ShieldCheck,
            color: ACTION_COLORS.permissions,
            onClick: () => onOpenPermissions(est),
          }
        : null;

    const paymentAction: ActionSpec = {
      key: 'payment',
      label: 'Paiement & facturation',
      icon: CreditCard,
      color: ACTION_COLORS.payment,
      onClick: () => onOpenPayment?.(est),
    };

    const trashAction: ActionSpec = {
      key: 'trash',
      label: 'Mettre à la corbeille',
      icon: Trash2,
      color: ACTION_COLORS.trash,
      onClick: () => onRequestTrash(est),
    };

    if (est.status === 'en_attente') {
      const paidEnough = paymentSummary ? isPaidEnoughToProcess(est, paymentSummary) : false;
      list.push({
        key: 'edit',
        label: 'Éditer / Consulter',
        icon: Pencil,
        color: ACTION_COLORS.edit,
        onClick: () => onOpenDetails(est),
      });
      if (allowPayment) list.push(paymentAction);
      if (canManagePayments(role)) {
        list.push({
          key: 'validate',
          label: paidEnough
            ? 'Traiter / Valider'
            : 'Paiement client validé requis avant de passer en Traité',
          icon: Check,
          color: ACTION_COLORS.validate,
          disabled: !paidEnough,
          muted: !paidEnough,
          onClick: () => {
            if (paidEnough) onValidate(est);
          },
        });
      }
      if (allowTrash) list.push(trashAction);
    } else if (est.status === 'traite') {
      list.push({
        key: 'edit',
        label: 'Éditer / Consulter',
        icon: Pencil,
        color: ACTION_COLORS.edit,
        onClick: () => onOpenDetails(est),
      });
      if (allowPayment) list.push(paymentAction);
      if (est.mode === 'vente') {
        if (allowTransmit) {
          list.push({
            key: 'transmit',
            label: canTransmitPaid
              ? 'Transmettre au fournisseur'
              : 'Paiement client validé requis avant transmission',
            icon: Send,
            color: ACTION_COLORS.transmit,
            disabled: !canTransmitPaid,
            muted: !canTransmitPaid,
            onClick: () => {
              if (canTransmitPaid) onOpenTransmit(est);
            },
          });
        } else if (canManagePayments(role)) {
          list.push({
            key: 'transmit',
            label: 'Transmission réservée à l’administrateur',
            icon: Send,
            color: ACTION_COLORS.transmit,
            disabled: true,
            muted: true,
            onClick: () => {},
          });
        }
      } else {
        list.push({
          key: 'rent',
          label: canRentPaid
            ? 'Passer en Loué / Traiter'
            : 'Paiement client validé requis avant passage en Loué',
          icon: KeyRound,
          color: ACTION_COLORS.rent,
          disabled: !canRentPaid,
          muted: !canRentPaid,
          onClick: () => {
            if (canRentPaid) onMarkRented(est);
          },
        });
      }
      if (allowTrash) list.push(trashAction);
    } else if (est.status === 'loue') {
      if (onMarkRentalReturned && canMarkRentalReturned(est, role, currentActorName)) {
        list.push({
          key: 'markRentalReturned',
          label: 'Matériel récupéré',
          icon: PackageCheck,
          color: ACTION_COLORS.confirmReceipt,
          onClick: () => onMarkRentalReturned(est),
        });
      }
      list.push({
        key: 'edit',
        label: 'Éditer / Consulter',
        icon: Pencil,
        color: ACTION_COLORS.edit,
        onClick: () => onOpenDetails(est),
      });
      if (allowPayment) list.push(paymentAction);
      list.push({
        key: 'archive',
        label: canArchivePaid
          ? 'Archiver'
          : 'Paiement client validé requis avant archivage',
        icon: Archive,
        color: ACTION_COLORS.archive,
        disabled: !canArchivePaid,
        muted: !canArchivePaid,
        onClick: () => {
          if (canArchivePaid) onArchive(est);
        },
      });
      if (allowTrash) list.push(trashAction);
    } else if (est.status === 'retourne') {
      list.push(messageAction, {
        key: 'edit',
        label: 'Éditer le dossier',
        icon: Pencil,
        color: ACTION_COLORS.edit,
        onClick: () => onOpenDetails(est),
      });
      if (allowTransmit) {
        list.push({
          key: 'transmit',
          label: canTransmitPaid
            ? 'Transférer à nouveau au fournisseur'
            : 'Paiement client validé requis avant transmission',
          icon: Send,
          color: ACTION_COLORS.transmit,
          disabled: !canTransmitPaid,
          muted: !canTransmitPaid,
          onClick: () => {
            if (canTransmitPaid) onOpenTransmit(est);
          },
        });
      } else if (canManagePayments(role)) {
        list.push({
          key: 'transmit',
          label: 'Transmission réservée à l’administrateur',
          icon: Send,
          color: ACTION_COLORS.transmit,
          disabled: true,
          muted: true,
          onClick: () => {},
        });
      }
      if (allowTrash) list.push(trashAction);
    } else if (role === 'entrepot' && est.status !== 'archive' && est.status !== 'corbeille') {
      // Warehouse flow: single confirmation button first; client tracking & archive appear only after confirmation.
      if (est.status === 'livre' || est.status === 'en_livraison' || est.status === 'fournisseur') {
        list.push({
          key: 'confirmReceipt',
          label: 'J’ai bien reçu la commande',
          icon: PackageCheck,
          color: ACTION_COLORS.confirmReceipt,
          onClick: () => onConfirmReceipt(est),
        });
      } else {
        list.push(
          {
            key: 'tracking',
            label: 'Suivi livraison client',
            icon: Truck,
            color: ACTION_COLORS.tracking,
            onClick: () => onOpenTracking(est, 'shipment'),
          },
          {
            key: 'archive',
            label: canArchivePaid
              ? 'Archiver'
              : 'Paiement client validé requis avant archivage',
            icon: Archive,
            color: ACTION_COLORS.archive,
            disabled: !canArchivePaid,
            muted: !canArchivePaid,
            onClick: () => {
              if (canArchivePaid) onArchive(est);
            },
          },
        );
      }
    } else if (est.status === 'fournisseur') {
      const hasTracking = Boolean(
        (est.receipt?.trackingNumber || est.tracking?.trackingNumber || '').trim(),
      );
      list.push(messageAction);
      if (permissionsAction) list.push(permissionsAction);
      if (allowPayment) list.push(paymentAction);
      list.push(
        {
          key: 'tracking',
          label: 'Entrepôt & réception',
          icon: Truck,
          color: ACTION_COLORS.tracking,
          onClick: () => onOpenTracking(est, 'receipt'),
        },
        {
          key: 'ship',
          label: hasTracking
            ? 'Marquer expédié par le fournisseur'
            : 'Numéro de suivi requis pour expédier',
          icon: SendHorizontal,
          color: ACTION_COLORS.ship,
          disabled: !hasTracking,
          muted: !hasTracking,
          onClick: () => {
            if (hasTracking) onSendToDelivery(est);
          },
        },
      );
      if (allowTrash) {
        list.push(trashAction);
      } else {
        list.push({
          key: 'return',
          label: 'Retourner / Refuser',
          icon: Undo2,
          color: ACTION_COLORS.return,
          onClick: () => onOpenReturn(est),
        });
      }
    } else if (
      est.status === 'en_livraison' ||
      est.status === 'livre' ||
      est.status === 'reception_confirmee'
    ) {
      if (est.status === 'en_livraison' && permissionsAction) list.push(permissionsAction);
      if (allowPayment) list.push(paymentAction);
      if (est.status === 'livre' && (allowTransmit || role === 'entrepot')) {
        list.push({
          key: 'confirmReceipt',
          label: 'Récupérer à l’entrepôt (Confirmer réception)',
          icon: PackageCheck,
          color: ACTION_COLORS.confirmReceipt,
          onClick: () => onConfirmReceipt(est),
        });
      } else {
        list.push({
          key: 'tracking',
          label: 'Suivi livraison client',
          icon: Truck,
          color: ACTION_COLORS.tracking,
          onClick: () => onOpenTracking(est, 'shipment'),
        });
      }
      if (est.status === 'reception_confirmee') {
        list.push({
          key: 'archive',
          label: canArchivePaid
            ? 'Archiver'
            : 'Paiement client validé requis avant archivage',
          icon: Archive,
          color: ACTION_COLORS.archive,
          disabled: !canArchivePaid,
          muted: !canArchivePaid,
          onClick: () => {
            if (canArchivePaid) onArchive(est);
          },
        });
      }
      if (allowTrashOnOrder) list.push(trashAction);
    } else if (est.status === 'livraison_client') {
      if (allowPayment) list.push(paymentAction);
      list.push(
        {
          key: 'tracking',
          label: 'Suivi livraison client',
          icon: Truck,
          color: ACTION_COLORS.tracking,
          onClick: () => onOpenTracking(est, 'shipment'),
        },
        {
          key: 'archive',
          label: canArchivePaid
            ? 'Archiver'
            : 'Paiement client validé requis avant archivage',
          icon: Archive,
          color: ACTION_COLORS.archive,
          disabled: !canArchivePaid,
          muted: !canArchivePaid,
          onClick: () => {
            if (canArchivePaid) onArchive(est);
          },
        },
      );
      if (allowTrashOnOrder) list.push(trashAction);
    } else if (est.status === 'archive') {
      const revertPlan = getPreviousStepTarget(est);
      if (allowTrash) {
        list.push(
          {
            key: 'lock',
            label: est.isLocked
              ? 'Déverrouiller le dossier'
              : 'Verrouiller contre la suppression',
            icon: est.isLocked ? Unlock : Lock,
            color: est.isLocked ? ACTION_COLORS.unlock : ACTION_COLORS.lock,
            onClick: () => onToggleLock(est),
          },
          ...(revertPlan && onRevertLastStep
            ? []
            : []),
          {
            key: 'restore',
            label: est.isLocked
              ? 'Déverrouillez pour restaurer'
              : 'Restaurer en En attente',
            icon: RotateCcw,
            color: ACTION_COLORS.restore,
            onClick: () => onRestoreToPending(est),
            disabled: est.isLocked,
          },
        );
      }
    } else if (est.status === 'corbeille') {
      const isExpired = Boolean(est.expiredAt || est.trashReason === EXPIRED_MOTIF);
      if (isExpired && onRecreateCustomerSpace && (role === 'admin' || role === 'commercial')) {
        list.push({
          key: 'recreateSpace',
          label: 'Rétablir l’espace client',
          icon: UserPlus,
          color: ACTION_COLORS.recreateSpace,
          onClick: () => onRecreateCustomerSpace(est),
        });
      }
      if (allowTrash) {
        list.push(
          {
            key: 'restore',
            label: 'Restaurer le dossier',
            icon: RotateCcw,
            color: ACTION_COLORS.restore,
            onClick: () => onRestoreFromTrash(est),
          },
          ...(isAdmin
            ? [
                {
                  key: 'deletePermanent',
                  label: 'Supprimer définitivement',
                  icon: XOctagon,
                  color: ACTION_COLORS.deletePermanent,
                  onClick: () => onRequestDeletePermanent(est),
                },
              ]
            : []),
        );
      }
    }

    return list;
  };

  if (isEmpty) {
    return (
      <div ref={emptyRef} className="overflow-x-clip py-16 text-center">
        <p className="text-sm font-medium text-[var(--ink)]">
          {isExternal && partnerLang !== 'fr' ? pDict.noOrdersFound : appT.noOrdersFound}
        </p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {isExternal && partnerLang !== 'fr' ? pDict.noOrdersSubtitle : appT.noOrdersSubtitle}
        </p>
        {emptyAction && (
          <button
            type="button"
            onClick={emptyAction.onClick}
            className="obs-btn mt-4 rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap"
          >
            {emptyAction.label}
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div ref={wrapRef} className="est-table-wrap pb-1 pt-2">
        <div role="table" aria-label="Liste des estimations">
          {/* Column header row */}
          <div
            role="row"
            className={`${gridClass} relative pb-3 pt-1.5 text-[11px] font-medium tracking-[0.015em] text-[var(--muted)]`}
          >
            <span role="columnheader" aria-label="Déplier" />
            {showSelection && (
              <span role="columnheader" className="flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={allOnPageSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someOnPageSelected;
                  }}
                  onChange={(e) => onToggleSelectAllPage(e.target.checked)}
                  aria-label={
                    appLang === 'zh'
                      ? '全选本页'
                      : appLang === 'en'
                        ? 'Select all on this page'
                        : 'Tout sélectionner sur cette page'
                  }
                  className="obs-check"
                />
              </span>
            )}
            <span role="columnheader" className="est-col--photo items-center">
              {isExternal ? pDict.photoCol : appT.photoCol}
            </span>
            <span role="columnheader" className="est-col--dossier items-center">
              {isExternal ? pDict.dossierCol : appT.dossierCol}
            </span>
            {showClientCol && (
              <span role="columnheader">
                {isExternal ? pDict.recipientCol : appT.clientCol}
              </span>
            )}
            {showTrackingCol && (
              <span role="columnheader" className="est-col--tracking items-center">
                {isLocation
                  ? isExternal
                    ? pDict.rentalPeriodCol
                    : appT.rentalPeriodCol
                  : isExternal
                    ? pDict.trackingCol
                    : appT.trackingCol}
              </span>
            )}
            <span role="columnheader" className="est-col--status items-center">
              {isExternal ? pDict.statusCol : appT.statusCol}
            </span>
            <span role="columnheader" className="est-col--created items-center">
              {isExternal ? pDict.createdCol : appT.createdCol}
            </span>
            {!isExternal && (
              <span role="columnheader" className="est-col--total items-center justify-end text-right">
                {appT.totalClientCol}
              </span>
            )}
            <span role="columnheader" className="est-col--actions pr-1 text-right">
              {isExternal ? pDict.actionsCol : appT.actionsCol}
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-2.5 right-2.5 h-px bg-[var(--line)]"
            />
          </div>

          {/* Animated body with unified diagonal wave gradient & directional cross-slide ghost host */}
          <div ref={ghostHostRef} className="relative overflow-x-clip">
            <div ref={bodyRef} role="rowgroup" className="wave-body pt-0.5">
            {items.map((est, rowIdx) => {
              const totals = safeComputeTotals(est);
              const canSeeIdentity = hasVisibleSection(est, role, 'clientIdentity');
              const canSeeAddress = hasVisibleSection(est, role, 'deliveryAddress');
              const canSeeSitePhoto = hasVisibleSection(est, role, 'sitePhoto');
              const canSeeLeadTimes = hasVisibleSection(est, role, 'leadTimes');
              const isSelected = selectedIds.has(est.id);
              const isExpanded = expandedIds.has(est.id);
              const countdown = isLocation
                ? formatRentalCountdown(est.rentalPeriod, nowMs)
                : null;
              const supName = supplierNameById(est.supplierId);
              const wf = WIDTH_FACTORS[rowIdx % WIDTH_FACTORS.length];
              const client = est.client ?? ({} as Estimation['client']);
              const displayClient = getExternalRecipientPrimaryLabel(est, role);
              const externalSecondary = getExternalRecipientSecondaryLabel(est, role);
              const [a1, a2] = getAvatarGradient(
                (canSeeIdentity ? displayClient : est.number) || est.id || 'CL',
              );
              const effectiveStatus = isSupplier
                ? (getSupplierEffectiveStatus(est) ?? est.status)
                : isForwarder
                  ? (getForwarderEffectiveStatus(est) ?? est.status)
                  : est.status;
              const StatusIcon =
                STATUS_ICONS[effectiveStatus] ??
                (String(effectiveStatus) === 'rented'
                  ? KeyRound
                  : String(effectiveStatus) === 'sent'
                    ? Clock
                    : Clock);
              const paymentSummary = !isExternal ? computePaymentSummary(est) : null;
              const validity =
                !isExternal &&
                !est.orderNumber &&
                (est.status === 'en_attente' ||
                  est.status === 'traite' ||
                  est.status === 'retourne')
                  ? formatValidityCountdown(est.expiresAt, nowMs)
                  : null;
              const customer = !isExternal ? customers.find((c) => c.id === est.customerId) : undefined;
              const primaryShipment = est.shipments?.[0];
              const committedDate =
                !isExternal && est.leadTime ? getCommittedClientDate(est.leadTime) : undefined;
              const actions = buildActions(est, paymentSummary);
              const primaryAmount =
                est.taxMode === 'HT'
                  ? `${formatCurrency(totals.totalHT)} HT`
                  : `${formatCurrency(totals.totalTTC)} TTC`;
              const secondaryAmount =
                est.taxMode === 'HT'
                  ? `${formatCurrency(totals.totalTTC)} TTC`
                  : `${formatCurrency(totals.totalHT)} HT`;
              const placeTooltipBottom = false;

              const tracking = est.tracking ?? {
                carrier: '',
                trackingNumber: '',
                estimatedDeliveryDate: '',
                receivedDate: '',
                events: [],
              };
              const receipt = est.receipt ?? {
                status: 'creee',
                carrier: '',
                trackingNumber: '',
                destination: '',
                shippedDate: '',
                estimatedDeliveryDate: '',
                actualReceiptDate: '',
                events: [],
              };

              const arrivalYmd =
                tracking.receivedDate || (canSeeLeadTimes ? tracking.estimatedDeliveryDate : '') || '';
              const trackingDateSpan =
                tracking.shippedDate && arrivalYmd
                  ? `${formatDateCompact(tracking.shippedDate)} → ${formatDateCompact(arrivalYmd)}`
                  : tracking.shippedDate
                    ? `Envoi ${formatDateCompact(tracking.shippedDate)}`
                    : arrivalYmd
                      ? `${tracking.receivedDate ? 'Reçu' : 'Prévu'} ${formatDateCompact(arrivalYmd)}`
                      : '';
              const trackingTitle = [
                tracking.carrier,
                tracking.trackingNumber,
                tracking.shippedDate
                  ? `Envoi : ${formatDateShort(tracking.shippedDate)}`
                  : '',
                tracking.receivedDate
                  ? `Arrivée effective : ${formatDateShort(tracking.receivedDate)}`
                  : canSeeLeadTimes && tracking.estimatedDeliveryDate
                    ? `Arrivée prévue : ${formatDateShort(tracking.estimatedDeliveryDate)}`
                    : '',
                canSeeAddress && tracking.destination ? `Destination : ${tracking.destination}` : '',
              ]
                .filter(Boolean)
                .join(' · ');

              const isActiveWorkflow = est.status !== 'corbeille' && est.status !== 'archive';
              const isAssignedToMe =
                !isExternal &&
                role !== 'client' &&
                isActiveWorkflow &&
                Boolean(currentActorName) &&
                Boolean(est.assignedSalesName) &&
                est.assignedSalesName === currentActorName;
              const isNewForCommercial =
                role === 'commercial' &&
                isEstimationNewForCommercial(est, currentActorName);
              const showGreenRow =
                role === 'commercial'
                  ? isNewForCommercial
                  : isAssignedToMe && !est.commercialReadAt;
              const assignedRep =
                !isExternal && est.assignedSalesName
                  ? salesReps.find((r) => r.name === est.assignedSalesName)
                  : undefined;
              const assignedFirstName =
                !isExternal && est.assignedSalesName
                  ? est.assignedSalesName.split(/\s+/)[0]
                  : '';
              const showAssigneeTag = !isExternal && role !== 'client' && isActiveWorkflow;
              const canQuickAssign =
                showAssigneeTag &&
                !est.isLocked &&
                Boolean(onAssignSales) &&
                role === 'admin';
              const assignOptions: RichSelectOption[] = canQuickAssign
                ? [
                    {
                      value: '',
                      label: 'Non assigné',
                      sublabel: 'Visible par l’admin uniquement',
                      mutedAvatar: true,
                    },
                    ...salesReps.map((rep) => ({
                      value: rep.name,
                      label: rep.name === currentActorName ? `${rep.name} (moi)` : rep.name,
                      sublabel: rep.roleLabel,
                      imageUrl: rep.avatarUrl,
                      fallbackSeed: rep.name,
                      fallbackInitials: rep.initials,
                    })),
                  ]
                : [];
              const openAssignUp = rowIdx >= items.length - 2 && items.length >= 3;
              const isMenuOpen = openMenuRowId === est.id;
              const {primary: primaryActions, overflow: overflowActions} = splitActions(
                actions,
                maxActionSlots,
              );
              const createdFormatted = formatDateTime(est.createdAt);
              const [createdDatePart, createdTimePart] = createdFormatted.split(' · ');

              const effectiveRiskClass =
                !isExternal && role !== 'client' && isActiveWorkflow
                  ? est.status === 'en_attente_validation_admin' ||
                    est.adminApproval?.status === 'pending' ||
                    est.lastRiskLevel === 'red'
                    ? 'wave-row--risk-red'
                    : est.lastRiskLevel === 'orange'
                      ? 'wave-row--risk-orange'
                      : ''
                  : '';

              const isExiting = exitingRowId === est.id;
              const isHighlighted = highlightedRowId === est.id;
              const isUnreadyForwarderRow = isForwarder && !est.supplierReadyAt;
              const isOverdueRentalRow = isLocation && isRentalOverdue(est, nowMs);
              const canReturnThisRental =
                isLocation &&
                Boolean(onMarkRentalReturned) &&
                canMarkRentalReturned(est, role, currentActorName);

              return (
                <div
                  key={est.id}
                  data-wave-row
                  className={`wave-row ${isOverdueRentalRow ? 'wave-row--rental-overdue' : ''} ${
                    showGreenRow && !isOverdueRentalRow ? 'wave-row--mine' : ''
                  } ${effectiveRiskClass} ${
                    isExpanded ? 'wave-row--expanded' : ''
                  } ${isSelected ? 'wave-row--selected' : ''} ${
                    isMenuOpen ? 'wave-row--menu-open' : ''
                  } ${isExiting ? 'row-slide-out' : ''} ${
                    isHighlighted ? 'row-highlight-blue' : ''
                  } ${isUnreadyForwarderRow ? 'opacity-60' : ''}`}
                >
                  <div
                    role="row"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(est.id)}
                    className={`${gridClass} min-h-[68px] cursor-pointer py-2.5`}
                  >
                    {/* Accordion chevron */}
                    <div
                      role="cell"
                      data-wave-cell
                      className="relative flex h-full items-center justify-center"
                    >
                      <span
                        className="wave-sk"
                        style={{width: '12px', height: '12px', marginTop: '-6px', borderRadius: '4px'}}
                      />
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={
                          isExpanded
                            ? `Replier les détails de ${est.number}`
                            : `Déplier les détails de ${est.number}`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(est.id);
                        }}
                        className="wave-val inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                      >
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180 text-[var(--ink)]' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    {/* Checkbox */}
                    {showSelection && (
                      <div
                        role="cell"
                        data-wave-cell
                        onClick={(e) => e.stopPropagation()}
                        className="relative flex h-full items-center justify-center"
                      >
                        <span
                          className="wave-sk"
                          style={{width: '14px', height: '14px', marginTop: '-7px', borderRadius: '4px'}}
                        />
                        <div className="wave-val flex items-center justify-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleSelect(est.id)}
                            aria-label={`Sélectionner ${est.number}`}
                            className="obs-check"
                          />
                        </div>
                      </div>
                    )}

                    {/* Site photo + real product photo thumbnails */}
                    <div
                      role="cell"
                      data-wave-cell
                      className="est-col--photo relative h-full items-center"
                    >
                      <span className="wave-sk wave-sk--thumb" />
                      <div className="wave-val flex items-center gap-1.5">
                        {(() => {
                          const productPhoto = getPrimaryProductPhoto(est);
                          const hasSiteThumb = canSeeSitePhoto && Boolean(est.attachment);
                          const showBoth = hasSiteThumb && Boolean(productPhoto);

                          if (showBoth && productPhoto) {
                            return (
                              <>
                                <AttachmentThumb
                                  estimation={est}
                                  compact
                                  onClick={() => onOpenPhoto(est)}
                                />
                                <ProductPhotoThumb
                                  url={productPhoto.url}
                                  thumbUrl={productPhoto.thumbUrl}
                                  name={productPhoto.name}
                                  compact
                                  onPreview={setPreviewProductPhoto}
                                />
                              </>
                            );
                          }
                          if (hasSiteThumb) {
                            return (
                              <AttachmentThumb
                                estimation={est}
                                onClick={() => onOpenPhoto(est)}
                              />
                            );
                          }
                          if (productPhoto) {
                            return (
                              <ProductPhotoThumb
                                url={productPhoto.url}
                                thumbUrl={productPhoto.thumbUrl}
                                name={productPhoto.name}
                                onPreview={setPreviewProductPhoto}
                              />
                            );
                          }
                          if (!canSeeSitePhoto) {
                            return (
                              <span
                                title="Photo du site non partagée"
                                className="inline-flex h-8 w-[42px] items-center justify-center rounded-[7px] border border-dashed border-[var(--line-strong)] text-[var(--faint)]"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex h-8 w-[42px] items-center justify-center rounded-[7px] border border-dashed border-[var(--line-strong)] text-[11px] text-[var(--faint)]">
                              —
                            </span>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Dossier number + origin channel */}
                    <div
                      role="cell"
                      data-wave-cell
                      className="est-col--dossier relative h-full min-w-0 items-center"
                    >
                      <span
                        className="wave-sk wave-sk--top"
                        style={{left: 0, width: `${Math.round(78 * wf.a)}%`}}
                      />
                      <span
                        className="wave-sk wave-sk--sub"
                        style={{left: 0, width: `${Math.round(62 * wf.b)}%`}}
                      />
                      <div className="wave-val min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDetails(est);
                            }}
                            title="Ouvrir la fiche complète"
                            className="block font-mono text-xs font-medium text-[var(--ink)] underline-offset-2 hover:text-[var(--accent)] hover:underline tabular-nums whitespace-nowrap"
                          >
                            {getDisplayPrimaryRef(est)}
                          </button>
                          {isNewForCommercial && (
                            <span
                              title="Nouvelle estimation assignée — non ouverte"
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600/15 px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-wide text-emerald-800 ring-1 ring-inset ring-emerald-600/30 dark:bg-[#4fdc9f]/18 dark:text-[#6ee7b7] dark:ring-[#4fdc9f]/40"
                            >
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-[#4fdc9f]"
                              />
                              Nouvelle
                            </span>
                          )}
                          {!isExternal && isTestRental(est) && (
                            <span
                              title="Donnée de test — exclue des totaux, statistiques et exports"
                              className="inline-flex shrink-0 items-center rounded-full border border-dashed border-amber-500/60 bg-amber-500/12 px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-wide text-amber-800 dark:border-amber-400/50 dark:bg-amber-400/15 dark:text-amber-200"
                            >
                              Test
                            </span>
                          )}
                        </div>
                        {!isExternal && (
                          <div className="mt-1 truncate text-[11px] text-[var(--muted)]">
                            {getDisplaySecondaryEstRef(est) ? `${getDisplaySecondaryEstRef(est)} · ` : ''}
                            {tl(CHANNEL_LABELS[est.channel])}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Client + avatar + phone + email verification (omitted for supplier) */}
                    {showClientCol && (
                    <div
                      role="cell"
                      data-wave-cell
                      className="relative flex h-full min-w-0 items-center"
                    >
                      <span className="wave-sk wave-sk--av" />
                      <span
                        className="wave-sk wave-sk--top"
                        style={{left: '34px', width: `${Math.round(62 * wf.b)}%`}}
                      />
                      <span
                        className="wave-sk wave-sk--sub"
                        style={{left: '34px', width: `${Math.round(48 * wf.c)}%`}}
                      />
                      <div className="wave-val flex min-w-0 items-center gap-2.5">
                        {isExternal && !canSeeIdentity ? (
                          <span
                            aria-hidden="true"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--line-strong)] bg-slate-900/[0.04] text-[var(--muted)] dark:bg-white/[0.05]"
                          >
                            <Lock className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <UserAvatar
                            name={displayClient}
                            src={customer?.avatarUrl}
                            customerId={est.customerId}
                            size="md"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-[var(--ink)]">
                              {displayClient}
                            </span>
                            {!isExternal && role !== 'client' && (() => {
                              const cusCalls = callsByCustomer?.get(est.customerId) ?? [];
                              const activeCb = getActiveCallbackForCalls(cusCalls, nowMs);
                              if (!activeCb || (activeCb.urgency !== 'today' && activeCb.urgency !== 'overdue')) {
                                return null;
                              }
                              const isOverdue = activeCb.urgency === 'overdue';
                              return (
                                <span
                                  title={
                                    isOverdue
                                      ? `Rappel client en retard (${formatDateShort(activeCb.call.callbackAt || '')})`
                                      : `Rappel client prévu aujourd’hui (${formatDateShort(activeCb.call.callbackAt || '')})`
                                  }
                                  className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                                    isOverdue
                                      ? 'bg-rose-500/18 text-rose-700 dark:bg-[#ff7a8a]/22 dark:text-[#ffb3bc]'
                                      : 'bg-amber-500/20 text-amber-700 dark:bg-[#f3ad66]/22 dark:text-[#f7c894]'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      isOverdue ? 'bg-rose-600 dark:bg-[#ff7a8a]' : 'bg-amber-600 dark:bg-[#f3ad66]'
                                    }`}
                                  />
                                </span>
                              );
                            })()}
                            {showAssigneeTag &&
                              (canQuickAssign ? (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="shrink-0"
                                >
                                  <RichSelect
                                    ariaLabel={`Assigner ${est.number}`}
                                    value={est.assignedSalesName}
                                    onChange={(nextName) => onAssignSales?.(est.id, nextName)}
                                    options={assignOptions}
                                    searchable
                                    searchPlaceholder="Rechercher un commercial…"
                                    mediaShape="circle"
                                    mediaSize="sm"
                                    dropdownMode="popover"
                                    menuPlacement={openAssignUp ? 'top' : 'bottom'}
                                    menuClassName="w-60"
                                    renderTriggerContent={() => (
                                      <span
                                        title={
                                          isAssignedToMe
                                            ? `Assigné à vous (${est.assignedSalesName}) — cliquer pour réassigner`
                                            : est.assignedSalesName
                                              ? `Assigné à ${est.assignedSalesName} — cliquer pour réassigner`
                                              : 'Non assigné (visible par l’admin uniquement) — cliquer pour assigner'
                                        }
                                        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium transition-colors whitespace-nowrap ${
                                          showGreenRow
                                            ? 'text-emerald-800 hover:bg-emerald-600/15 dark:text-[#6ee7b7] dark:hover:bg-[#4fdc9f]/15'
                                            : est.assignedSalesName
                                              ? 'text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]'
                                              : 'text-[var(--faint)] hover:bg-slate-900/[0.06] hover:text-[var(--ink-soft)] dark:hover:bg-white/[0.08]'
                                        }`}
                                      >
                                        <AvatarThumb
                                          src={assignedRep?.avatarUrl}
                                          alt={est.assignedSalesName || 'Non assigné'}
                                          fallbackSeed={est.assignedSalesName || 'Libre'}
                                          fallbackInitials={assignedRep?.initials}
                                          muted={!est.assignedSalesName}
                                          size="xs"
                                        />
                                        <span>
                                          {isAssignedToMe
                                            ? 'Moi'
                                            : assignedFirstName || 'Non assigné'}
                                        </span>
                                      </span>
                                    )}
                                  />
                                </div>
                              ) : (
                                <span
                                  title={
                                    isAssignedToMe
                                      ? `Assigné à vous (${est.assignedSalesName}) · affectation réservée à l’administrateur`
                                      : est.assignedSalesName
                                        ? `Assigné à ${est.assignedSalesName} · affectation réservée à l’administrateur`
                                        : 'Non assigné — visible par l’admin uniquement'
                                  }
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] whitespace-nowrap ${
                                    showGreenRow
                                      ? 'font-semibold text-emerald-800 dark:text-[#6ee7b7]'
                                      : 'text-[var(--muted)]'
                                  }`}
                                >
                                  <AvatarThumb
                                    src={assignedRep?.avatarUrl}
                                    alt={est.assignedSalesName || 'Non assigné'}
                                    fallbackSeed={est.assignedSalesName || 'Libre'}
                                    fallbackInitials={assignedRep?.initials}
                                    muted={!est.assignedSalesName}
                                    size="xs"
                                  />
                                  <span>
                                    {isAssignedToMe
                                      ? 'Moi'
                                      : assignedFirstName || 'Non assigné'}
                                  </span>
                                </span>
                              ))}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden text-[11px] text-[var(--muted)]">
                            <span className="est-mobile-ref shrink-0 items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
                              <span>{getDisplayPrimaryRef(est)}</span>
                              <span
                                aria-hidden="true"
                                className="text-slate-900/20 dark:text-white/20"
                              >
                                ·
                              </span>
                            </span>
                            {isExternal && !canSeeIdentity ? (
                              <span className="truncate text-[var(--faint)]">
                                {externalSecondary || 'Non partagé'}
                              </span>
                            ) : (
                              <>
                                {client.company && client.name && (
                                  <span className="est-col--contact min-w-0 items-center gap-1.5">
                                    <span className="truncate">{client.name}</span>
                                    <span
                                      aria-hidden="true"
                                      className="shrink-0 text-slate-900/20 dark:text-white/20"
                                    >
                                      ·
                                    </span>
                                  </span>
                                )}
                                <span className="shrink-0 tabular-nums">
                                  {client.phone || '—'}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="shrink-0 text-slate-900/20 dark:text-white/20"
                                >
                                  ·
                                </span>
                                <span
                                  title={`${client.email || (appLang === 'zh' ? '无邮箱' : appLang === 'en' ? 'No email' : 'Aucun e-mail')} — ${
                                    tl(client.emailVerified ? 'E-mail vérifié' : 'E-mail non vérifié')
                                  }`}
                                  className={`inline-flex shrink-0 items-center gap-0.5 ${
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
                                  <span className="est-col--verified-text">
                                    {trStatus(client.emailVerified ? 'Vérifié' : 'Non vérifié')}
                                  </span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    )}

                    {/* Tracking number & compact dates OR rental period (hidden on early internal tabs & supplier) */}
                    {showTrackingCol && (
                    <div
                      role="cell"
                      data-wave-cell
                      className="est-col--tracking relative h-full min-w-0 items-center"
                    >
                      <span
                        className="wave-sk wave-sk--top"
                        style={{left: 0, width: `${Math.round(74 * wf.c)}%`}}
                      />
                      <span
                        className="wave-sk wave-sk--sub"
                        style={{left: 0, width: `${Math.round(54 * wf.a)}%`}}
                      />
                      <div className="wave-val min-w-0">
                        {isLocation ? (
                          est.rentalPeriod ? (
                            <div className="text-[11.5px] leading-snug text-[var(--ink-soft)] tabular-nums">
                              <div className="whitespace-nowrap">
                                {formatDateShort(est.rentalPeriod.startDate)}{' '}
                                <span className="text-[var(--muted)]">
                                  {est.rentalPeriod.startTime}
                                </span>
                              </div>
                              <div className="whitespace-nowrap text-[var(--ink-soft)]">
                                → {formatDateShort(est.rentalPeriod.endDate)}{' '}
                                <span className="text-[var(--muted)]">
                                  {est.rentalPeriod.endTime}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--faint)]">Non définie</span>
                          )
                        ) : isForwarder ? (
                          <div onClick={(e) => e.stopPropagation()} className="min-w-0">
                            {!est.supplierReadyAt ? (
                              <>
                                <div className="truncate text-xs font-medium text-[var(--muted)]">
                                  En préparation chez le fournisseur
                                </div>
                                <div className="mt-0.5 truncate text-[11px] text-[var(--faint)]">
                                  {canSeeAddress
                                    ? est.visibleDeliveryLabel ||
                                      (est.deliveryDestination === 'client'
                                        ? 'Adresse client'
                                        : 'Entrepôt PixiaTech')
                                    : 'En attente de préparation'}
                                </div>
                              </>
                            ) : !est.pickedUpAt ? (
                              <>
                                <div className="truncate text-xs font-medium text-[var(--ink-soft)]">
                                  En attente d’enlèvement
                                </div>
                                <div className="mt-0.5 truncate text-[11px] text-[var(--muted)] tabular-nums">
                                  {canSeeAddress && (est.visibleDeliveryAddress || client.address)
                                    ? est.visibleDeliveryAddress || client.address
                                    : 'Prête à récupérer'}
                                </div>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onOpenTracking(est, 'receipt')}
                                  className="block max-w-full truncate font-mono text-xs font-medium text-[var(--accent)] underline-offset-2 hover:text-[var(--accent-soft)] hover:underline tabular-nums"
                                >
                                  {receipt.trackingNumber ||
                                    tracking.trackingNumber ||
                                    'Ajouter un suivi'}
                                </button>
                                <div className="mt-0.5 truncate text-[11px] text-[var(--muted)] tabular-nums">
                                  {est.deliveredAt
                                    ? `Livré le ${formatDateCompact(est.deliveredAt)}`
                                    : `Récupéré le ${formatDateCompact(est.pickedUpAt)}`}
                                </div>
                              </>
                            )}
                          </div>
                        ) : !isExternal && est.status === 'livraison_client' ? (
                          <div onClick={(e) => e.stopPropagation()} className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenTracking(est, 'shipment')}
                              className="block max-w-full truncate text-xs font-medium text-[var(--accent)] underline-offset-2 hover:text-[var(--accent-soft)] hover:underline"
                            >
                              {primaryShipment
                                ? `${SHIPMENT_STATUS_LABELS[primaryShipment.status]}${
                                    (est.shipments?.length ?? 0) > 1
                                      ? ` (${est.shipments.length} colis)`
                                      : ''
                                  }`
                                : 'À préparer'}
                            </button>
                            <div className="mt-0.5 truncate text-[11px] text-[var(--muted)] tabular-nums">
                              {primaryShipment?.trackingNumber ||
                                primaryShipment?.carrier ||
                                (committedDate
                                  ? `Prévu ${formatDateCompact(committedDate)}`
                                  : 'Expédition client')}
                            </div>
                          </div>
                        ) : !isExternal &&
                          est.status === 'traite' &&
                          est.mode === 'vente' &&
                          !est.supplierId ? (
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-amber-700 dark:text-[#f3ad66]">
                              À commander
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-[var(--muted)] tabular-nums">
                              {committedDate
                                ? `Prévu ${formatDateCompact(committedDate)}`
                                : 'Fournisseur à choisir'}
                            </div>
                          </div>
                        ) : receipt.trackingNumber ||
                          tracking.trackingNumber ||
                          tracking.shippedDate ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            title={trackingTitle}
                            className="min-w-0"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenTracking(est, 'receipt')}
                              className="block max-w-full truncate font-mono text-xs font-medium text-[var(--accent)] underline-offset-2 hover:text-[var(--accent-soft)] hover:underline tabular-nums"
                            >
                              {receipt.trackingNumber ||
                                tracking.trackingNumber ||
                                tracking.carrier ||
                                'Suivi'}
                            </button>
                            <div className="mt-0.5 truncate text-[11px] text-[var(--muted)] tabular-nums">
                              {trackingDateSpan
                                ? [trackingDateSpan, tracking.carrier].filter(Boolean).join(' · ')
                                : [tracking.carrier, !isExternal ? supName : '']
                                    .filter(Boolean)
                                    .join(' · ')}
                            </div>
                          </div>
                        ) : (
                          <div className="truncate text-xs text-[var(--muted)]">
                            {!isExternal && supName ? supName : '—'}
                          </div>
                        )}
                      </div>
                    </div>
                    )}

                    {/* Status capsule with wipe reveal + countdown/return/lock note */}
                    <div
                      role="cell"
                      data-wave-cell
                      data-status-cell
                      className="est-col--status relative h-full min-w-0 flex-col justify-center"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="wave-pill"
                          style={{'--tint': STATUS_TINTS[effectiveStatus] ?? STATUS_TINTS.en_attente} as CSSProperties}
                        >
                          <span className="wave-sk wave-pill__fill" aria-hidden="true" />
                          <span className="wave-pill__in">
                            <StatusIcon className="h-[11px] w-[11px] shrink-0" strokeWidth={2} />
                            <span>
                              {localizeStatus(
                                getCoherentOrderStatusLabel(est, effectiveStatus, role),
                              )}
                            </span>
                          </span>
                        </span>
                        {est.status === 'archive' && est.isLocked && (
                          <Lock
                            className="wave-val h-3 w-3 shrink-0 text-[var(--act-lock)]"
                            aria-label="Dossier verrouillé"
                          />
                        )}
                      </div>
                      {!isSupplier &&
                        paymentSummary &&
                        paymentSummary.derivedStatus !== 'non_demande' &&
                        est.status !== 'corbeille' && (
                          <span
                            className={`wave-val mt-1.5 inline-flex w-fit max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold leading-tight ${PAYMENT_STATUS_BADGE_CLASSES[paymentSummary.derivedStatus]}`}
                          >
                            {paymentSummary.derivedStatus === 'paye' ||
                            paymentSummary.derivedStatus === 'partiellement_paye' ? (
                              <CheckCircle2 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            ) : paymentSummary.derivedStatus === 'echec' ? (
                              <AlertCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            ) : paymentSummary.derivedStatus === 'rembourse' ? (
                              <RotateCcw className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">
                              {trStatus(PAYMENT_STATUS_LABELS[paymentSummary.derivedStatus])}
                            </span>
                          </span>
                        )}
                      {!isExternal &&
                        paymentSummary &&
                        isDeliveredWithBalanceDue(est, paymentSummary) && (
                          <div
                            title={
                              est.deliverAnywayOverride?.reason
                                ? `Motif : ${est.deliverAnywayOverride.reason}`
                                : 'Livré avec solde restant dû'
                            }
                            className="wave-val mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:border-[#ff7a8a]/50 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc] whitespace-nowrap"
                          >
                            <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {trStatus('Livré, solde dû')} · {formatCurrency(paymentSummary.remainingTTC)}
                              {est.deliverAnywayOverride?.deadlineDate
                                ? ` (${appLang === 'zh' ? '到期' : appLang === 'en' ? 'due' : 'éch.'} ${formatDateCompact(est.deliverAnywayOverride.deadlineDate)})`
                                : ''}
                            </span>
                          </div>
                        )}
                      {!isExternal && est.deliveryProof?.status === 'to_verify' && (
                        <div className="wave-val mt-1 inline-flex w-fit items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:border-[#f3ad66]/50 dark:bg-[#f3ad66]/15 dark:text-[#f7c894] whitespace-nowrap">
                          <AlertCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>{trStatus('À vérifier')}</span>
                        </div>
                      )}
                      {!isExternal && est.arrivalIssue?.active && (
                        <div
                          title={est.arrivalIssue.reason}
                          className="wave-val mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-800 dark:border-[#ff7a8a]/45 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc] whitespace-nowrap"
                        >
                          <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{trStatus('Problème à l’arrivée')}</span>
                        </div>
                      )}
                      {countdown && (
                        <div
                          title={countdown.label}
                          className={`wave-val mt-1 truncate text-[11px] tabular-nums ${
                            isOverdueRentalRow
                              ? 'font-semibold text-red-700 dark:text-[#f87171]'
                              : countdown.tone === 'active'
                                ? 'text-[var(--st-loue)]'
                                : countdown.tone === 'upcoming'
                                  ? 'text-[var(--ink-soft)]'
                                  : 'text-[var(--faint)]'
                          }`}
                        >
                          {isOverdueRentalRow
                            ? countdown.label.replace(/^Terminée\s*\((.+)\)$/, 'En retard · $1')
                            : countdown.label.replace(/^En cours\s*·\s*reste\s+/i, 'Reste ')}
                        </div>
                      )}
                      {canReturnThisRental && onMarkRentalReturned && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMarkRentalReturned(est);
                          }}
                          className="wave-val mt-1.5 inline-flex w-fit items-center gap-1 rounded-full bg-emerald-600/12 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/30 transition-colors hover:bg-emerald-600/20 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7] dark:ring-[#4fdc9f]/35 dark:hover:bg-[#4fdc9f]/25 cursor-pointer whitespace-nowrap"
                        >
                          <PackageCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Matériel récupéré</span>
                        </button>
                      )}
                      {est.status === 'retourne' && est.returnReason && (
                        <div
                          title={est.returnReason}
                          className="wave-val mt-1 truncate text-[11px] text-[var(--muted)]"
                        >
                          {est.returnReason}
                        </div>
                      )}
                      {est.status === 'corbeille' && est.trashReason && (
                        <div
                          title={est.trashReason}
                          className="wave-val mt-1 truncate text-[11px] text-[var(--muted)]"
                        >
                          {est.trashReason}
                        </div>
                      )}
                      {(() => {
                        if (
                          isSupplier &&
                          est.status === 'fournisseur' &&
                          !est.supplierReadyAt &&
                          !(typeof est.supplierExpectedDays === 'number' && est.supplierExpectedDays >= 1)
                        ) {
                          return (
                            <div className="wave-val mt-1 truncate text-[11px] font-medium text-amber-700 dark:text-[#f3ad66]">
                              Délai à renseigner
                            </div>
                          );
                        }
                        const prep =
                          est.status === 'fournisseur' && !est.supplierReadyAt
                            ? getSupplierPrepStatus(est, supplierPrepMaxDays ?? 3, nowMs)
                            : null;
                        if (prep) {
                          return (
                            <div
                              title={`Ouverte par le fournisseur le ${formatDateTime(prep.readAt)}`}
                              className={`wave-val mt-1 truncate text-[11px] font-medium tabular-nums ${
                                prep.overdue
                                  ? 'text-rose-700 dark:text-[#ff7a8a]'
                                  : 'text-amber-700 dark:text-[#f3ad66]'
                              }`}
                            >
                              {prep.label}
                            </div>
                          );
                        }
                        if (est.status === 'fournisseur' && est.supplierReadyAt) {
                          return (
                            <div className="wave-val mt-1 truncate text-[11px] font-medium text-sky-700 dark:text-[#6ecbff] tabular-nums">
                              Prête · {formatDateCompact(est.supplierReadyAt)}
                              {!isExternal && supName ? ` · ${supName}` : ''}
                            </div>
                          );
                        }
                        if (!isExternal && est.status === 'fournisseur' && est.supplierReadAt) {
                          return (
                            <div className="wave-val mt-1 truncate text-[11px] text-[var(--muted)] tabular-nums">
                              Reçue {formatDateTime(est.supplierReadAt)}
                              {supName ? ` · ${supName}` : ''}
                            </div>
                          );
                        }
                        if (!isExternal && est.status === 'fournisseur' && supName) {
                          return (
                            <div className="wave-val mt-1 truncate text-[11px] text-[var(--muted)]">
                              À préparer · {supName}
                            </div>
                          );
                        }
                        return null;
                      })()}
                      {validity &&
                        !countdown &&
                        est.status !== 'fournisseur' &&
                        est.status !== 'retourne' &&
                        est.status !== 'corbeille' && (
                          <div
                            className={`wave-val mt-1 truncate text-[11px] tabular-nums ${
                              validity.tone === 'expired'
                                ? 'font-medium text-rose-700 dark:text-[#ff7a8a]'
                                : validity.tone === 'soon'
                                  ? 'font-medium text-amber-700 dark:text-[#f3ad66]'
                                  : 'text-[var(--muted)]'
                            }`}
                          >
                            {validity.label}
                          </div>
                        )}
                    </div>

                    {/* Created at (stacked date + time for crisp 2-line rhythm) */}
                    <div
                      role="cell"
                      data-wave-cell
                      className="est-col--created relative h-full min-w-0 items-center"
                    >
                      <span
                        className="wave-sk wave-sk--top"
                        style={{left: 0, width: `${Math.round(78 * wf.d)}%`}}
                      />
                      <span
                        className="wave-sk wave-sk--sub"
                        style={{left: 0, width: `${Math.round(46 * wf.b)}%`}}
                      />
                      <div
                        title={createdFormatted}
                        className="wave-val flex flex-col font-mono tabular-nums whitespace-nowrap"
                      >
                        <span className="text-[11.5px] leading-snug text-[var(--muted)]">
                          {isExternal && partnerLang !== 'fr'
                            ? formatPartnerDate(est.createdAt, partnerLang)
                            : createdDatePart}
                        </span>
                        {createdTimePart && (
                          <span className="mt-1 text-[10.5px] leading-tight text-[var(--faint)]">
                            {createdTimePart}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Client total (rolling odometer digits, hidden for external partners) */}
                    {!isExternal && (
                      <div
                        role="cell"
                        data-wave-cell
                        data-amt-cell
                        className="est-col--total relative h-full min-w-0 items-center justify-end text-right"
                      >
                        <span
                          className="wave-sk wave-sk--top"
                          data-anchor="right"
                          style={{right: 0, width: `${Math.round(76 * wf.d)}%`}}
                        />
                        <span
                          className="wave-sk wave-sk--sub"
                          data-anchor="right"
                          style={{right: 0, width: `${Math.round(58 * wf.c)}%`}}
                        />
                        <div
                          title={secondaryAmount}
                          className="wave-val flex flex-col items-end whitespace-nowrap"
                        >
                          <RollingText
                            value={primaryAmount}
                            mode="controlled"
                            className="font-mono text-xs font-medium text-[var(--ink)]"
                          />
                          <span className="mt-1 font-mono text-[10.5px] leading-tight text-[var(--faint)] tabular-nums">
                            {secondaryAmount}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Icon-only actions with overflow menu & per-icon hover colors */}
                    <div
                      role="cell"
                      data-wave-cell
                      onClick={(e) => e.stopPropagation()}
                      className="est-col--actions relative flex h-full items-center justify-end"
                    >
                      <span
                        className="wave-sk wave-sk--dot"
                        data-anchor="right"
                        style={{right: '72px'}}
                      />
                      <span
                        className="wave-sk wave-sk--dot"
                        data-anchor="right"
                        style={{right: '38px'}}
                      />
                      <span
                        className="wave-sk wave-sk--dot"
                        data-anchor="right"
                        style={{right: '4px'}}
                      />
                      <div className="wave-val est-actions-row">
                        {primaryActions.map((spec, idx) => (
                          <ActionIconButton
                            key={spec.key}
                            spec={spec}
                            alignRight={
                              overflowActions.length === 0 && idx === primaryActions.length - 1
                            }
                            placeBottom={placeTooltipBottom}
                          />
                        ))}
                        {overflowActions.length > 0 && (
                          <ActionOverflowMenu
                            items={overflowActions}
                            isOpen={isMenuOpen}
                            openUp={openAssignUp}
                            onToggle={() =>
                              setOpenMenuRowId((prev) => (prev === est.id ? null : est.id))
                            }
                            onClose={() =>
                              setOpenMenuRowId((prev) => (prev === est.id ? null : prev))
                            }
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expandable accordion panel */}
                  <TableRowAccordion
                    estimation={est}
                    customer={customer}
                    role={role}
                    currentActorName={currentActorName}
                    salesReps={salesReps}
                    showPurchasePrices={showPurchasePrices}
                    supplierName={supName}
                    totals={totals}
                    countdown={countdown}
                    isOpen={isExpanded}
                    onAssignSales={onAssignSales}
                    onOpenDetails={onOpenDetails}
                    onOpenTracking={onOpenTracking}
                    onConfirmReceipt={onConfirmReceipt}
                    onRevertLastStep={onRevertLastStep}
                    onOpenPayment={onOpenPayment}
                    onOpenRefund={onOpenRefund}
                    onOpenHistory={onOpenHistory}
                    onOpenChat={onOpenChat}
                    onOpenPhoto={onOpenPhoto}
                    onOpenPermissions={onOpenPermissions}
                    onForwarderPickup={onForwarderPickup}
                    onForwarderDeliver={onForwarderDeliver}
                    onSupplierMarkReady={onSupplierMarkReady}
                    onSupplierSetPrepDays={onSupplierSetPrepDays}
                    supplierPrepMaxDays={supplierPrepMaxDays}
                    customerCalls={callsByCustomer?.get(est.customerId) ?? []}
                    onCallCustomer={onCallCustomer}
                    onOpenCallHistory={onOpenCallHistory}
                    onRecreateCustomerSpace={onRecreateCustomerSpace}
                    onAdminApproveRisk={onAdminApproveRisk}
                    onRentalExtensionAction={onRentalExtensionAction}
                    onChangePaymentStatus={onChangePaymentStatus}
                    onChangeDossierStatus={onChangeDossierStatus}
                    onMarkPaymentNotReceived={onMarkPaymentNotReceived}
                    onRequestTransfer={onRequestTransfer}
                    onDecideTransfer={onDecideTransfer}
                    onMarkRentalReturned={onMarkRentalReturned}
                    partnerLang={partnerLang}
                  />

                  {/* Animated bottom hairline */}
                  <span className="wave-row__line" aria-hidden="true" />
                </div>
              );
            })}
            </div>
          </div>
        </div>
      </div>

      {/* Pagination footer */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] px-2 pt-3 text-xs text-[var(--muted)]">
        <div className="tabular-nums">
          {isExternal && partnerLang !== 'fr' ? (
            <>
              {pDict.showingLabel} <span className="font-medium text-[var(--ink)]">{startIdx}</span>{' '}
              {pDict.toLabel} <span className="font-medium text-[var(--ink)]">{endIdx}</span>{' '}
              {pDict.onLabel}{' '}
              <span className="font-medium text-[var(--ink)]">{totalFilteredCount}</span>{' '}
              {pDict.ordersCountLabel}
            </>
          ) : (
            <>
              {appT.showing} <span className="font-medium text-[var(--ink)]">{startIdx}</span>{' '}
              {appT.toWord} <span className="font-medium text-[var(--ink)]">{endIdx}</span>{' '}
              {appT.ofWord}{' '}
              <span className="font-medium text-[var(--ink)]">{totalFilteredCount}</span>{' '}
              {totalFilteredCount > 1 ? appT.orderPlural : appT.orderSingular}
            </>
          )}
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 whitespace-nowrap">
            <span>{isExternal ? pDict.perPageLabel : appT.perPage}</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="obs-input h-8 rounded-lg px-2 text-xs"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
            </select>
          </label>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              aria-label={isExternal ? pDict.prevPageLabel : appT.prevPage}
              className="obs-btn h-8 w-8 rounded-full disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[82px] text-center font-medium text-[var(--ink-soft)] tabular-nums whitespace-nowrap">
              {isExternal && partnerLang !== 'fr'
                ? `${pDict.pageLabel} ${safePage} ${pDict.ofLabel} ${totalPages}`
                : `${appT.pageLabel} ${safePage} / ${totalPages}`}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              aria-label={isExternal ? pDict.nextPageLabel : appT.nextPage}
              className="obs-btn h-8 w-8 rounded-full disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {previewProductPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photo du produit ${previewProductPhoto.name}`}
          onClick={() => setPreviewProductPhoto(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPreviewProductPhoto(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#0f1016] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-white/55">
                  Photo du produit
                </p>
                <p className="truncate text-xs font-medium text-white">
                  {previewProductPhoto.name}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setPreviewProductPhoto(null)}
                aria-label="Fermer l’aperçu photo produit"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex max-h-[70vh] items-center justify-center bg-black/40 p-3">
              <img
                src={previewProductPhoto.url}
                alt={previewProductPhoto.name}
                referrerPolicy="no-referrer"
                className="max-h-[64vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

