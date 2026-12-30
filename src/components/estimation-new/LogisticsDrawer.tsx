'use client';

import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CreditCard,
  PackageCheck,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  CARRIERS,
  RECEIPT_STATUS_LABELS,
  SHIPMENT_STATUS_LABELS,
  type Customer,
  type CustomerShipment,
  type Estimation,
  type LogisticsReceipt,
  type PixiaTechSettings,
  type ReceiptStatus,
  type ShipmentStatus,
  type Supplier,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {
  DEFAULT_TRACKING_PRESETS,
  computeDelayOverrun,
  getTodayYmdLocal,
  inferTrackingStageKey,
  validateForwarderDates,
} from '@/lib/estimation-new/shared/logistics';
import {
  computeTransitDays,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  makeId,
  toYmd,
} from '@/lib/estimation-new/utils/calculations';
import {canManageLogistics, canManagePayments, computePaymentSummary} from '@/lib/estimation-new/utils/commerce';
import {diffDaysYmd, formatDateLongFr, getCommittedClientDate} from '@/lib/estimation-new/utils/leadTime';
import {
  getExternalRecipientPrimaryLabel,
  hasVisibleSection,
  isExternalPartnerRole,
} from '@/lib/estimation-new/utils/permissionsApi';
import {
  findDuplicateTrackingNumber,
  getDisplayPrimaryRef,
} from '@/lib/estimation-new/shared/orderRules';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';
import {WarehouseLogisticsCards} from './WarehouseLogisticsCards';
import {
  getPartnerDictionary,
  type PartnerLanguageCode,
} from '@/lib/estimation-new/shared/partnerI18n';

interface LogisticsDrawerProps {
  estimation: Estimation | null;
  allEstimations?: Estimation[];
  customer?: Customer | null;
  initialTab?: 'receipt' | 'shipment';
  focusTrackingKey?: number;
  role: UserRole;
  supplier: Supplier | null;
  settings: PixiaTechSettings;
  actorName: string;
  onClose: () => void;
  onSaveReceipt: (
    estimationId: string,
    nextReceipt: LogisticsReceipt,
    newEventLabel?: string,
    meta?: {
      stageKey?: string;
      delayConfirmation?: Estimation['forwarderDelayWarningConfirmed'];
    },
  ) => void;
  onForwarderSaveAndPickup?: (
    estimationId: string,
    nextReceipt: LogisticsReceipt,
    newEventLabel?: string,
    meta?: {
      stageKey?: string;
      delayConfirmation?: Estimation['forwarderDelayWarningConfirmed'];
    },
  ) => Promise<void> | void;
  onDeclareSupplierDelay?: (
    estimationId: string,
    newExpectedDate: string,
    reason: string,
    prepRemainingDays?: number,
  ) => void;
  onValidateReceiptAndCheck?: (
    estimationId: string,
    actualReceiptDate: string,
    moveToClientPrep: boolean,
  ) => void;
  onSaveShipments: (
    estimationId: string,
    shipments: CustomerShipment[],
    summaryNote?: string,
  ) => Promise<boolean | void> | boolean | void;
  onOpenPayment?: (estimation: Estimation) => void;
  onOpenTransmit?: (estimation: Estimation) => void;
  trackingPresets?: string[];
  onAddTrackingPreset?: (label: string) => void;
  onUpdateClientAnnouncedDate?: (
    estimationId: string,
    newDateYmd: string,
    reason?: string,
    timeWindow?: {start?: string; end?: string},
  ) => void;
  onOrderUpdated?: (updatedOrder: Estimation) => void;
  onToggleAutoSendBalance?: (estimationId: string, enabled: boolean) => void;
  onToast?: (msg: string) => void;
  partnerLang?: PartnerLanguageCode;
}

const RECEIPT_FLOW: ReceiptStatus[] = [
  'a_commander',
  'creee',
  'en_preparation',
  'expediee',
  'en_transit',
  'receptionnee',
  'controlee',
];

const SHIPMENT_FLOW: ShipmentStatus[] = ['a_preparer', 'prete', 'livree'];

export function LogisticsDrawer({
  estimation,
  allEstimations = [],
  customer,
  focusTrackingKey = 0,
  role,
  supplier,
  settings,
  actorName,
  onClose,
  onSaveReceipt,
  onForwarderSaveAndPickup,
  onSaveShipments,
  onOpenPayment,
  trackingPresets,
  onAddTrackingPreset,
  onUpdateClientAnnouncedDate,
  onOrderUpdated,
  onToggleAutoSendBalance,
  onToast,
  partnerLang = 'fr',
}: LogisticsDrawerProps) {
  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const pDict = getPartnerDictionary(partnerLang);
  const usePartnerI18n = partnerLang !== 'fr';
  const isExternal = isExternalPartnerRole(role);
  const isInternal = canManageLogistics(role);
  const isAdmin = role === 'admin';

  // Forwarder transport state
  const [receipt, setReceipt] = useState<LogisticsReceipt | null>(null);
  const [newReceiptEvent, setNewReceiptEvent] = useState('');
  const [trackingError, setTrackingError] = useState(false);
  const [shippedDateError, setShippedDateError] = useState(false);
  const [deliveryDateError, setDeliveryDateError] = useState(false);
  const [isPickingUp, setIsPickingUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const trackingInputRef = useRef<HTMLInputElement | null>(null);
  const shippedDateInputRef = useRef<HTMLInputElement | null>(null);
  const deliveryDateInputRef = useRef<HTMLInputElement | null>(null);
  const [delayReason, setDelayReason] = useState('');
  const [internalDelayReason, setInternalDelayReason] = useState('');

  // Client shipping state (Entrepôt / Commercial / Admin)
  const [shipments, setShipments] = useState<CustomerShipment[]>([]);
  const [adminDateDraft, setAdminDateDraft] = useState('');

  useEffect(() => {
    if (!estimation || isSupplier) return;
    const forwarderUnlocked = Boolean(
      estimation.supplierReadyAt || estimation.pickedUpAt || estimation.status === 'en_livraison',
    );
    if (isForwarder && !forwarderUnlocked) return;

    const srcReceipt = estimation.receipt;
    setReceipt({
      status: srcReceipt?.status ?? 'creee',
      carrier: srcReceipt?.carrier ?? estimation.tracking?.carrier ?? '',
      trackingNumber: srcReceipt?.trackingNumber ?? estimation.tracking?.trackingNumber ?? '',
      destination:
        srcReceipt?.destination ?? estimation.tracking?.destination ?? settings.warehouseAddress,
      shippedDate: srcReceipt?.shippedDate ?? estimation.tracking?.shippedDate ?? '',
      estimatedDeliveryDate:
        srcReceipt?.estimatedDeliveryDate ||
        estimation.tracking?.estimatedDeliveryDate ||
        estimation.forwarderExpectedArrivalDate ||
        '',
      actualReceiptDate: srcReceipt?.actualReceiptDate ?? estimation.tracking?.receivedDate ?? '',
      checkedAt: srcReceipt?.checkedAt,
      checkedBy: srcReceipt?.checkedBy,
      events: Array.isArray(srcReceipt?.events) ? [...srcReceipt.events] : [],
    });

    const committed = estimation.leadTime ? getCommittedClientDate(estimation.leadTime) : '';
    const existingShipments = Array.isArray(estimation.shipments)
      ? estimation.shipments.map((s) => ({
          ...s,
          destination: estimation.client?.address || s.destination || '',
          events: Array.isArray(s.events) ? [...s.events] : [],
        }))
      : [];

    if (!isForwarder && existingShipments.length === 0) {
      setShipments([
        {
          id: makeId('shp'),
          label: 'Expédition principale',
          method: 'transporteur',
          status:
            estimation.status === 'livraison_client'
              ? 'prete'
              : 'a_preparer',
          carrier: '',
          trackingNumber: '',
          destination: estimation.client?.address || '',
          shippedDate: '',
          estimatedDeliveryDate: committed || '',
          deliveredDate: '',
          events: [],
        },
      ]);
    } else {
      setShipments(existingShipments);
    }

    setNewReceiptEvent('');
    setTrackingError(false);
    setShippedDateError(false);
    setDeliveryDateError(false);
    setIsPickingUp(false);
    setDelayReason('');
    setInternalDelayReason(estimation.internalDelayReason ?? '');
    setAdminDateDraft(committed ?? '');
  }, [
    estimation?.id,
    isSupplier,
    isForwarder,
    estimation?.updatedAt,
    estimation?.supplierReadyAt,
    estimation?.pickedUpAt,
    settings.warehouseAddress,
  ]);

  useEffect(() => {
    if (!estimation || isSupplier || focusTrackingKey <= 0 || !isForwarder) return;
    const forwarderUnlocked = Boolean(
      estimation.supplierReadyAt || estimation.pickedUpAt || estimation.status === 'en_livraison',
    );
    if (!forwarderUnlocked) return;
    const hasTracking = Boolean(
      (estimation.receipt?.trackingNumber || estimation.tracking?.trackingNumber || '').trim(),
    );
    const hasShipped = Boolean(
      (estimation.receipt?.shippedDate || estimation.tracking?.shippedDate || '').trim(),
    );
    const eta = (
      estimation.forwarderExpectedArrivalDate ||
      estimation.receipt?.estimatedDeliveryDate ||
      estimation.tracking?.estimatedDeliveryDate ||
      ''
    ).trim();
    setTrackingError(!hasTracking);
    setShippedDateError(!hasShipped);
    setDeliveryDateError(!eta);
    const timer = window.setTimeout(() => {
      if (!hasTracking) {
        trackingInputRef.current?.focus();
      } else if (!hasShipped) {
        shippedDateInputRef.current?.focus();
      } else if (!eta) {
        deliveryDateInputRef.current?.focus();
      } else {
        trackingInputRef.current?.focus();
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusTrackingKey, estimation?.id, isSupplier, isForwarder, estimation?.supplierReadyAt, estimation?.pickedUpAt]);

  const paymentSummary = useMemo(
    () =>
      estimation && !isExternal
        ? computePaymentSummary(estimation, settings.requireFullPaymentBeforeShipment)
        : null,
    [estimation, isExternal, settings.requireFullPaymentBeforeShipment],
  );

  const forwarderUnlocked = Boolean(
    estimation &&
      (estimation.supplierReadyAt || estimation.pickedUpAt || estimation.status === 'en_livraison'),
  );

  if (
    isSupplier ||
    !estimation ||
    (isForwarder && !forwarderUnlocked) ||
    !receipt ||
    (!isExternal && !paymentSummary)
  ) {
    return null;
  }

  const canSeeAddress = hasVisibleSection(estimation, role, 'deliveryAddress');
  const canSeeLeadTimes = isForwarder || hasVisibleSection(estimation, role, 'leadTimes');

  // server/orderFilter.ts sets isLocked: true on forwarder payloads to keep order details read-only,
  // but the forwarder must still edit their own logistics/tracking until delivery is confirmed.
  const canEditForwarder =
    estimation.status !== 'corbeille' &&
    isForwarder &&
    forwarderUnlocked &&
    !estimation.deliveredAt;

  const canEditClientShipping = !estimation.isLocked && estimation.status !== 'corbeille' && isInternal;

  const committedDate = estimation.leadTime ? getCommittedClientDate(estimation.leadTime) : '';
  const totalDelta = estimation.leadTime
    ? diffDaysYmd(
        estimation.leadTime.initialPromisedDate,
        estimation.leadTime.recalculatedClientDate,
      )
    : null;
  const transitDays = computeTransitDays(
    receipt.shippedDate,
    receipt.actualReceiptDate || receipt.estimatedDeliveryDate,
  );

  const handleAddShipment = () => {
    const idx = shipments.length + 1;
    const created: CustomerShipment = {
      id: makeId('shp'),
      label: idx === 1 ? 'Expédition principale' : `Expédition partielle #${idx}`,
      method: 'transporteur',
      status: 'a_preparer',
      carrier: '',
      trackingNumber: '',
      destination: estimation.client?.address || '',
      shippedDate: '',
      estimatedDeliveryDate: committedDate || '',
      deliveredDate: '',
      events: [
        {
          id: makeId('sev'),
          date: new Date().toISOString(),
          label: 'Expédition client créée',
          authorName: actorName,
        },
      ],
    };
    setShipments((prev) => [...prev, created]);
  };

  const patchShipment = (id: string, patch: Partial<CustomerShipment>) => {
    setShipments((prev) => prev.map((s) => (s.id === id ? {...s, ...patch} : s)));
  };

  const removeShipment = (id: string) => {
    setShipments((prev) => prev.filter((s) => s.id !== id));
  };

  const handleShipmentStatusChange = (shipment: CustomerShipment, nextStatus: ShipmentStatus) => {
    const isBalanceUnpaid =
      estimation.mode === 'vente' &&
      Boolean(paymentSummary && paymentSummary.totalTTC > 0 && paymentSummary.remainingTTC > 0.01);
    const launchingDelivery =
      (nextStatus === 'livree' && shipment.status !== 'livree') ||
      (nextStatus === 'prete' && shipment.status === 'a_preparer');

    if (launchingDelivery && isBalanceUnpaid) {
      return;
    }

    const today = toYmd(new Date());
    const nowIso = new Date().toISOString();
    const updated: CustomerShipment = {
      ...shipment,
      status: nextStatus,
      destination: estimation.client?.address || shipment.destination,
      deliveredDate:
        nextStatus === 'livree' && !shipment.deliveredDate ? today : shipment.deliveredDate,
      events: [
        {
          id: makeId('sev'),
          date: nowIso,
          label: `Statut passé à « ${SHIPMENT_STATUS_LABELS[nextStatus]} »`,
          location: (estimation.client?.address || shipment.destination).split(',').pop()?.trim(),
          authorName: actorName,
        },
        ...shipment.events,
      ],
    };
    const nextList = shipments.map((s) => (s.id === shipment.id ? updated : s));
    setShipments(nextList);
    onSaveShipments(
      estimation.id,
      nextList,
      `${shipment.label} · ${SHIPMENT_STATUS_LABELS[nextStatus]}`,
    );
  };

  const receiptStepIndex = RECEIPT_FLOW.indexOf(receipt.status);
  const presetsList =
    trackingPresets && trackingPresets.length > 0
      ? trackingPresets
      : settings.trackingLocationPresets && settings.trackingLocationPresets.length > 0
        ? settings.trackingLocationPresets
        : [...DEFAULT_TRACKING_PRESETS];
  const normalizedInputPreset = newReceiptEvent.trim().toLowerCase();
  const canOfferSavePreset =
    normalizedInputPreset.length >= 2 &&
    !presetsList.some((p) => p.toLowerCase() === normalizedInputPreset);

  const todayYmd = getTodayYmdLocal();
  const forwarderDateCheck = validateForwarderDates({
    shippedDate: receipt.shippedDate,
    estimatedDeliveryDate: receipt.estimatedDeliveryDate,
    maxForwarderLeadDays: settings.defaultForwarderLeadDays ?? 6,
    alreadyPickedUp: Boolean(estimation.pickedUpAt),
  });
  const datesInvalid = !forwarderDateCheck.valid;
  const delayReasonMissing =
    isForwarder && forwarderDateCheck.delayExceeded && !delayReason.trim();
  const plannedInternalDays = settings.defaultInternalLeadDays ?? 5;
  const internalArrivedIso =
    !isExternal &&
    (estimation.status === 'livre' || estimation.status === 'reception_confirmee')
      ? estimation.deliveredAt || estimation.receipt?.actualReceiptDate || ''
      : '';
  const internalElapsedDays =
    internalArrivedIso && Number.isFinite(Date.parse(internalArrivedIso))
      ? Math.max(0, Math.floor((Date.now() - Date.parse(internalArrivedIso)) / 86_400_000))
      : 0;
  const internalOverrun =
    !isExternal && plannedInternalDays > 0 && internalArrivedIso
      ? computeDelayOverrun(internalElapsedDays, plannedInternalDays)
      : null;
  const internalDelayReasonMissing =
    !isExternal && Boolean(internalOverrun?.exceeded) && !internalDelayReason.trim();

  const forwarderMissingRequired =
    isForwarder &&
    (!receipt.trackingNumber.trim() ||
      !receipt.shippedDate.trim() ||
      (canSeeLeadTimes && !receipt.estimatedDeliveryDate.trim()));

  const duplicateTrackingMatch = receipt.trackingNumber.trim()
    ? findDuplicateTrackingNumber(estimation.id, receipt.trackingNumber, allEstimations)
    : null;
  let duplicateShipmentTrackingMatch: {shipmentId: string; orderId: string; orderRef: string; trackingNumber: string} | null = null;
  for (const s of shipments) {
    if (s.trackingNumber.trim()) {
      const hit = findDuplicateTrackingNumber(estimation.id, s.trackingNumber, allEstimations);
      if (hit) {
        duplicateShipmentTrackingMatch = {shipmentId: s.id, ...hit};
        break;
      }
    }
  }

  const canSave = isForwarder
    ? canEditForwarder && !datesInvalid && !delayReasonMissing && !isPickingUp && !duplicateTrackingMatch
    : canEditClientShipping && shipments.length > 0 && !duplicateShipmentTrackingMatch && !internalDelayReasonMissing;

  const canSaveAndPickup =
    isForwarder &&
    canEditForwarder &&
    !estimation.pickedUpAt &&
    !datesInvalid &&
    !delayReasonMissing &&
    !isPickingUp &&
    !duplicateTrackingMatch &&
    Boolean(onForwarderSaveAndPickup);

  const validateForwarderRequiredFields = (): boolean => {
    const hasTracking = Boolean(receipt.trackingNumber.trim());
    const missingShipped = !receipt.shippedDate.trim();
    const missingDate = canSeeLeadTimes && !receipt.estimatedDeliveryDate.trim();
    setTrackingError(!hasTracking || Boolean(duplicateTrackingMatch));
    setShippedDateError(missingShipped);
    setDeliveryDateError(missingDate);
    if (!hasTracking) {
      trackingInputRef.current?.focus();
      return false;
    }
    if (missingShipped) {
      shippedDateInputRef.current?.focus();
      return false;
    }
    if (missingDate) {
      deliveryDateInputRef.current?.focus();
      return false;
    }
    return true;
  };

  const buildDelayConfirmation = () =>
    forwarderDateCheck.delayExceeded
      ? {
          confirmedAt: new Date().toISOString(),
          confirmedBy: actorName,
          selectedShippedDate: receipt.shippedDate,
          selectedArrivalDate: receipt.estimatedDeliveryDate,
          expectedMaxDays: forwarderDateCheck.maxDays,
          actualDays: forwarderDateCheck.actualDays,
          reason: delayReason.trim(),
        }
      : undefined;

  const handleSave = async () => {
    if (isSaving) return;
    if (isForwarder) {
      if (!canEditForwarder || datesInvalid || delayReasonMissing || isPickingUp || duplicateTrackingMatch) return;
      if (!validateForwarderRequiredFields()) return;
      setIsSaving(true);
      try {
        await Promise.resolve(
          onSaveReceipt(estimation.id, receipt, newReceiptEvent.trim() || undefined, {
            stageKey: newReceiptEvent.trim() ? inferTrackingStageKey(newReceiptEvent) : undefined,
            delayConfirmation: buildDelayConfirmation(),
          }),
        );
        setNewReceiptEvent('');
        setDelayReason('');
      } finally {
        setIsSaving(false);
      }
    } else if (
      canEditClientShipping &&
      shipments.length > 0 &&
      !duplicateShipmentTrackingMatch &&
      !internalDelayReasonMissing
    ) {
      const lockedShipments = shipments.map((s) => ({
        ...s,
        destination: estimation.client?.address || s.destination,
      }));
      const note = internalOverrun?.exceeded
        ? `Cause dépassement délai interne : ${internalDelayReason.trim()}`
        : undefined;
      setIsSaving(true);
      try {
        const ok = await Promise.resolve(
          onSaveShipments(estimation.id, lockedShipments, note),
        );
        if (ok !== false) {
          onClose();
        }
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleSaveAndPickup = async () => {
    if (!canSaveAndPickup || !onForwarderSaveAndPickup) return;
    if (!validateForwarderRequiredFields()) return;
    setIsPickingUp(true);
    try {
      await onForwarderSaveAndPickup(
        estimation.id,
        receipt,
        newReceiptEvent.trim() || undefined,
        {
          stageKey: newReceiptEvent.trim() ? inferTrackingStageKey(newReceiptEvent) : undefined,
          delayConfirmation: buildDelayConfirmation(),
        },
      );
      setNewReceiptEvent('');
      setDelayReason('');
    } finally {
      setIsPickingUp(false);
    }
  };

  const arrivalMinYmd =
    receipt.shippedDate && receipt.shippedDate > todayYmd ? receipt.shippedDate : todayYmd;

  return (
    <SlideOver
      open={Boolean(estimation)}
      onClose={onClose}
      size="lg"
      title={`${usePartnerI18n ? pDict.logisticsTitle : 'Logistique & livraisons'} · ${getDisplayPrimaryRef(estimation)}`}
      subtitle={
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>{getExternalRecipientPrimaryLabel(estimation, role)}</span>
          {!isForwarder && supplier && (
            <>
              <span aria-hidden="true">·</span>
              <span>{supplier.name}</span>
            </>
          )}
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-xs text-[var(--muted)]">
            {isForwarder
              ? usePartnerI18n
                ? pDict.forwarderFooterHint
                : 'Chaque mise à jour de transport est enregistrée dans le suivi de commande.'
              : 'Le client ne voit que sa date annoncée et l’avancement de sa livraison.'}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="obs-btn shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium"
            >
              {usePartnerI18n ? pDict.close : 'Fermer'}
            </button>
            {canSave && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className={
                  canSaveAndPickup
                    ? 'obs-btn shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium disabled:opacity-60'
                    : 'obs-btn-primary shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-60'
                }
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {isSaving
                  ? usePartnerI18n
                    ? pDict.saving
                    : 'Enregistrement…'
                  : usePartnerI18n
                    ? pDict.save
                    : 'Enregistrer'}
              </button>
            )}
            {canSaveAndPickup && (
              <button
                type="button"
                onClick={() => void handleSaveAndPickup()}
                className="obs-btn-primary shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold"
              >
                <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {isPickingUp
                  ? usePartnerI18n
                    ? pDict.saving
                    : 'Enregistrement…'
                  : usePartnerI18n
                    ? pDict.saveAndPickup
                    : 'Enregistrer et récupérer'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Internal lead-time calculator strip intentionally hidden per Entrepôt refonte */}

        {/* Forwarder-only transport screen */}
        {isForwarder && (
          <div className="space-y-4">
            {canEditForwarder && !estimation.deliveredAt && forwarderMissingRequired && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-[11.5px] font-medium text-amber-900 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/10 dark:text-[#f7c894]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {usePartnerI18n
                    ? pDict.forwarderMissingFieldsWarning
                    : 'Renseignez le numéro de suivi, la date de récupération et la date d’arrivée prévue avant de livrer à l’entrepôt.'}
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {RECEIPT_FLOW.map((st, idx) => {
                const done = receiptStepIndex >= idx;
                const active = receipt.status === st;
                return (
                  <div key={st} className="inline-flex items-center gap-1.5">
                    <span
                      className={
                        active
                          ? 'font-semibold text-[var(--accent)]'
                          : done
                            ? 'text-[var(--ink-soft)]'
                            : 'text-[var(--faint)]'
                      }
                    >
                      {RECEIPT_STATUS_LABELS[st]}
                    </span>
                    {idx < RECEIPT_FLOW.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-[var(--faint)]" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-[var(--line)] py-3 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                  {usePartnerI18n ? pDict.shippedDateLabel : 'Envoi'}
                </p>
                <p className="mt-0.5 font-mono font-medium text-[var(--ink)]">
                  {formatDateShort(receipt.shippedDate)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                  {receipt.actualReceiptDate
                    ? usePartnerI18n
                      ? pDict.actualArrivalLabel
                      : 'Arrivée réelle'
                    : usePartnerI18n
                      ? pDict.expectedArrivalLabel
                      : 'Arrivée prévue'}
                </p>
                <p className="mt-0.5 font-mono font-medium text-[var(--ink)]">
                  {canSeeLeadTimes
                    ? formatDateShort(receipt.actualReceiptDate || receipt.estimatedDeliveryDate)
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Transit</p>
                <p className="mt-0.5 font-mono font-medium text-[var(--ink)]">
                  {canSeeLeadTimes && transitDays !== null ? `${transitDays} j` : '—'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Transporteur
                </label>
                <select
                  disabled={!canEditForwarder}
                  value={
                    CARRIERS.includes(receipt.carrier)
                      ? receipt.carrier
                      : receipt.carrier
                        ? 'Autre'
                        : ''
                  }
                  onChange={(e) => setReceipt({...receipt, carrier: e.target.value})}
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Sélectionner…</option>
                  {CARRIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="receipt-tracking-number"
                  className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                >
                  N° de suivi / bordereau
                </label>
                <input
                  id="receipt-tracking-number"
                  ref={trackingInputRef}
                  type="text"
                  aria-invalid={trackingError || Boolean(duplicateTrackingMatch) || undefined}
                  disabled={!canEditForwarder}
                  value={receipt.trackingNumber}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setReceipt({...receipt, trackingNumber: nextVal});
                    if (nextVal.trim()) setTrackingError(false);
                  }}
                  placeholder="ex. DHL-884120934"
                  className={`obs-input w-full rounded-xl px-3 py-2 font-mono text-xs ${
                    trackingError || duplicateTrackingMatch
                      ? 'border-rose-500/80 ring-2 ring-rose-500/20 dark:border-[#ff7a8a]/80 dark:ring-[#ff7a8a]/20'
                      : ''
                  }`}
                />
                {duplicateTrackingMatch ? (
                  <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-[#ff7a8a]">
                    Ce numéro de suivi est déjà utilisé sur la commande{' '}
                    <span className="font-mono font-semibold">{duplicateTrackingMatch.orderRef}</span>.
                  </p>
                ) : trackingError ? (
                  <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-[#ff7a8a]">
                    Renseignez le numéro de suivi.
                  </p>
                ) : null}
              </div>

              {canSeeAddress && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                    Destination (entrepôt PixiaTech)
                  </label>
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={receipt.destination}
                    className="obs-input w-full rounded-xl px-3 py-2 text-xs opacity-80"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="receipt-shipped-date"
                  className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                >
                  Date de récupération / d’envoi
                </label>
                <input
                  id="receipt-shipped-date"
                  ref={shippedDateInputRef}
                  type="date"
                  min={estimation.pickedUpAt ? undefined : todayYmd}
                  aria-invalid={shippedDateError || undefined}
                  disabled={!canEditForwarder}
                  value={receipt.shippedDate}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setReceipt({...receipt, shippedDate: nextVal});
                    if (nextVal.trim()) setShippedDateError(false);
                  }}
                  className={`obs-input w-full rounded-xl px-3 py-2 font-mono text-xs ${
                    datesInvalid || shippedDateError
                      ? 'border-rose-500/80 ring-2 ring-rose-500/20 dark:border-[#ff7a8a]/80 dark:ring-[#ff7a8a]/20'
                      : ''
                  }`}
                />
                {shippedDateError && (
                  <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-[#ff7a8a]">
                    Renseignez la date de récupération / d’envoi.
                  </p>
                )}
              </div>

              {canSeeLeadTimes && (
                <div>
                  <label
                    htmlFor="receipt-delivery-date"
                    className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                  >
                    Date d’arrivée prévue à l’entrepôt
                  </label>
                  <input
                    id="receipt-delivery-date"
                    ref={deliveryDateInputRef}
                    type="date"
                    min={arrivalMinYmd}
                    aria-invalid={deliveryDateError || undefined}
                    disabled={!canEditForwarder}
                    value={receipt.estimatedDeliveryDate}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setReceipt({...receipt, estimatedDeliveryDate: nextVal});
                      if (nextVal.trim()) setDeliveryDateError(false);
                    }}
                    className={`obs-input w-full rounded-xl px-3 py-2 font-mono text-xs ${
                      datesInvalid || deliveryDateError
                        ? 'border-rose-500/80 ring-2 ring-rose-500/20 dark:border-[#ff7a8a]/80 dark:ring-[#ff7a8a]/20'
                        : ''
                    }`}
                  />
                  {deliveryDateError && (
                    <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-[#ff7a8a]">
                      Renseignez la date d’arrivée prévue.
                    </p>
                  )}
                </div>
              )}

              {datesInvalid && forwarderDateCheck.error && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/[0.08] px-3 py-2 text-[11.5px] font-medium text-rose-700 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/12 dark:text-[#ffb3bc] sm:col-span-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{forwarderDateCheck.error}</span>
                </div>
              )}

              {!datesInvalid && forwarderDateCheck.delayExceeded && canEditForwarder && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/[0.08] px-3 py-2.5 text-[11.5px] text-rose-900 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/12 dark:text-[#ffc2ca] sm:col-span-2"
                >
                  <p className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {
                        computeDelayOverrun(
                          forwarderDateCheck.actualDays,
                          forwarderDateCheck.maxDays,
                        ).message
                      }
                    </span>
                  </p>
                  <div>
                    <label
                      htmlFor="forwarder-delay-reason"
                      className="mb-1 block text-[11px] font-medium"
                    >
                      Cause du dépassement (obligatoire) *
                    </label>
                    <textarea
                      id="forwarder-delay-reason"
                      rows={2}
                      value={delayReason}
                      onChange={(e) => setDelayReason(e.target.value)}
                      placeholder="Expliquez la cause du retard (ex. congestion portuaire, contrôle douane…)"
                      className="obs-input w-full rounded-lg px-2.5 py-1.5 text-xs text-[var(--ink)]"
                    />
                  </div>
                </div>
              )}

              {internalOverrun?.exceeded && !isExternal && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/[0.08] px-3 py-2.5 text-[11.5px] text-rose-900 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/12 dark:text-[#ffc2ca] sm:col-span-2"
                >
                  <p className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Délai interne PixiaTech dépassé : {internalOverrun.message}
                    </span>
                  </p>
                  <div>
                    <label
                      htmlFor="internal-delay-reason"
                      className="mb-1 block text-[11px] font-medium"
                    >
                      Cause du dépassement (obligatoire) *
                    </label>
                    <textarea
                      id="internal-delay-reason"
                      rows={2}
                      value={internalDelayReason}
                      onChange={(e) => setInternalDelayReason(e.target.value)}
                      placeholder="Expliquez la cause du retard interne avant de continuer…"
                      className="obs-input w-full rounded-lg px-2.5 py-1.5 text-xs text-[var(--ink)]"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Position actuelle du colis
                  </label>
                  {canOfferSavePreset && onAddTrackingPreset && canEditForwarder && (
                    <button
                      type="button"
                      onClick={() => onAddTrackingPreset(newReceiptEvent.trim())}
                      className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                    >
                      + Ajouter comme raccourci
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {presetsList.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canEditForwarder}
                      onClick={() => setNewReceiptEvent(preset)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                        newReceiptEvent.trim().toLowerCase() === preset.toLowerCase()
                          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                          : 'border-[var(--line)] bg-slate-900/[0.025] text-[var(--ink-soft)] hover:border-[var(--line-strong)] dark:bg-white/[0.03]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  disabled={!canEditForwarder}
                  value={newReceiptEvent}
                  onChange={(e) => setNewReceiptEvent(e.target.value)}
                  placeholder="Cliquez sur un raccourci ou saisissez une étape (ex. Port, Douane, Entrepôt…)"
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--line)] pt-4">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Étapes de suivi ({receipt.events.length})
              </h4>
              {receipt.events.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Aucune étape enregistrée.</p>
              ) : (
                <div className="divide-y divide-[var(--line)]">
                  {receipt.events.map((ev) => (
                    <div key={ev.id} className="py-2 text-xs">
                      <p className="font-medium text-[var(--ink)]">{ev.label}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                        <span>
                          {formatDateTime(ev.date)}
                          {ev.location ? ` · ${ev.location}` : ''} ·
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--ink-soft)]">
                          <UserAvatar name={ev.authorName} size="xs" />
                          {ev.authorName}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 5 chronological cards (Entrepôt / Commercial / Admin) */}
        {!isForwarder && paymentSummary && (
          <WarehouseLogisticsCards
            estimation={estimation}
            allEstimations={allEstimations}
            customer={customer}
            receipt={receipt}
            shipments={shipments}
            paymentSummary={paymentSummary}
            committedDate={committedDate ?? ''}
            role={role}
            settings={settings}
            actorName={actorName}
            canEditClientShipping={canEditClientShipping}
            onPatchShipment={patchShipment}
            onRemoveShipment={removeShipment}
            onAddShipment={handleAddShipment}
            onShipmentStatusChange={handleShipmentStatusChange}
            onUpdateClientAnnouncedDate={onUpdateClientAnnouncedDate}
            onOrderUpdated={onOrderUpdated}
            onToggleAutoSendBalance={onToggleAutoSendBalance}
            onSaveShipments={onSaveShipments}
            onOpenPayment={onOpenPayment}
            onToast={onToast}
          />
        )}
      </div>
    </SlideOver>
  );
}
