'use client';

import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  Check,
  Clock3,
  CreditCard,
  Download,
  FileText,
  KeyRound,
  Link2,
  Package,
  PackageCheck,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import {useRef, useState, type ChangeEvent} from 'react';
import {
  CARRIERS,
  SHIPMENT_STATUS_LABELS,
  type Customer,
  type CustomerShipment,
  type Estimation,
  type LogisticsReceipt,
  type PixiaTechSettings,
  type ShipmentStatus,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {
  BALANCE_GROUP_META,
  canLaunchWarehouseDelivery,
  deriveBalanceGroupStatus,
  formatChannelListFr,
  isDeliverAnywayApproved,
  isShipmentAfterPromisedDate,
  validateDeliverAnywayInput,
} from '@/lib/estimation-new/shared/warehouseRules';
import {findDuplicateBankReference, findDuplicateTrackingNumber} from '@/lib/estimation-new/shared/orderRules';
import {
  formatCurrency,
  formatDateShort,
  formatDateTime,
  toYmd,
} from '@/lib/estimation-new/utils/calculations';
import type {PaymentSummary} from '@/lib/estimation-new/utils/commerce';
import {diffDaysYmd, formatDateLongFr} from '@/lib/estimation-new/utils/leadTime';
import {buildPdfDocumentModel} from '@/lib/estimation-new/utils/pdfDocumentModel';
import {downloadPdfDocument} from '@/lib/estimation-new/utils/pdfGenerator';
import {
  applyDeliverAnywayOnServer,
  ensureServerSession,
  markPaymentNotReceivedOnServer,
  reportArrivalIssueOnServer,
  sendBalanceRequestOnServer,
  validateOrderPaymentOnServer,
  resetDeliveryCodeOnServer,
  verifyDeliveryCodeOnServer,
} from '@/lib/estimation-new/utils/permissionsApi';
import {PdfPreviewModal} from './PdfPreviewModal';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';

const SHIPMENT_FLOW: ShipmentStatus[] = ['a_preparer', 'prete', 'livree'];

interface WarehouseLogisticsCardsProps {
  estimation: Estimation;
  allEstimations: Estimation[];
  customer?: Customer | null;
  receipt: LogisticsReceipt;
  shipments: CustomerShipment[];
  paymentSummary: PaymentSummary;
  committedDate: string;
  role: UserRole;
  settings: PixiaTechSettings;
  actorName: string;
  canEditClientShipping: boolean;
  onPatchShipment: (id: string, patch: Partial<CustomerShipment>) => void;
  onRemoveShipment: (id: string) => void;
  onAddShipment: () => void;
  onShipmentStatusChange: (shipment: CustomerShipment, nextStatus: ShipmentStatus) => void;
  onUpdateClientAnnouncedDate?: (
    estimationId: string,
    newDateYmd: string,
    reason?: string,
    timeWindow?: {start?: string; end?: string},
  ) => void;
  onOrderUpdated?: (updatedOrder: Estimation) => void;
  onToggleAutoSendBalance?: (estimationId: string, enabled: boolean) => void;
  onSaveShipments: (
    estimationId: string,
    shipments: CustomerShipment[],
    summaryNote?: string,
  ) => void;
  onOpenPayment?: (estimation: Estimation) => void;
  onToast?: (msg: string) => void;
}

export function WarehouseLogisticsCards({
  estimation,
  allEstimations,
  customer,
  receipt,
  shipments,
  paymentSummary,
  committedDate,
  role,
  settings,
  actorName,
  canEditClientShipping,
  onPatchShipment,
  onRemoveShipment,
  onAddShipment,
  onShipmentStatusChange,
  onUpdateClientAnnouncedDate,
  onOrderUpdated,
  onToggleAutoSendBalance,
  onSaveShipments,
  onOpenPayment,
  onToast,
}: WarehouseLogisticsCardsProps) {
  const {t, tl} = useAppLang();
  const isAdmin = role === 'admin';
  const isCommercial = role === 'commercial';
  const canEditDates = (isAdmin || isCommercial) && canEditClientShipping;
  const canManageBalance = (isAdmin || isCommercial || role === 'entrepot') && !estimation.isLocked;
  const canValidateBank = isAdmin || isCommercial;

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [balanceError, setBalanceError] = useState('');
  const [balanceNotice, setBalanceNotice] = useState('');

  // Card 2: Promised date + delivery time window editing with mandatory reason
  const [editingPromised, setEditingPromised] = useState(false);
  const [promisedDraft, setPromisedDraft] = useState(committedDate);
  const [promisedTimeStartDraft, setPromisedTimeStartDraft] = useState(
    estimation.leadTime?.promisedTimeStart ?? '',
  );
  const [promisedTimeEndDraft, setPromisedTimeEndDraft] = useState(
    estimation.leadTime?.promisedTimeEnd ?? '',
  );
  const [promisedReason, setPromisedReason] = useState('');

  // Card 3: Bank validation form (exact PaymentDrawer pattern)
  const [manualOpen, setManualOpen] = useState(false);
  const [manualAmount, setManualAmount] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [manualReceipt, setManualReceipt] = useState<{url: string; fileName: string} | null>(null);
  const [manualReceiptError, setManualReceiptError] = useState('');
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  // Card 3: Paiement non reçu modal
  const [notReceivedOpen, setNotReceivedOpen] = useState(false);
  const [notReceivedReason, setNotReceivedReason] = useState('');
  const [notReceivedResend, setNotReceivedResend] = useState(true);

  // Card 3: Livrer quand même modal
  const [deliverAnywayOpen, setDeliverAnywayOpen] = useState(false);
  const [daConfirmed, setDaConfirmed] = useState(false);
  const [daReason, setDaReason] = useState('');
  const [daDeadline, setDaDeadline] = useState('');
  const [daError, setDaError] = useState('');

  // Card 4: Shipment date editing with mandatory reason + offline code + PDF preview
  const [editingShipDateId, setEditingShipDateId] = useState<string | null>(null);
  const [shipDateDraft, setShipDateDraft] = useState('');
  const [shipDateReason, setShipDateReason] = useState('');
  const [offlineCode, setOfflineCode] = useState('');
  const [offlineCodeMsg, setOfflineCodeMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [previewSlipShipmentId, setPreviewSlipShipmentId] = useState<string | null>(null);
  const signedSlipInputRef = useRef<HTMLInputElement | null>(null);
  const equipPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoTargetShipmentId, setPhotoTargetShipmentId] = useState<string | null>(null);

  // Card 5: Arrival issue report / resolve
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueReason, setIssueReason] = useState('');
  const [issueError, setIssueError] = useState('');
  const [resolveNote, setResolveNote] = useState('');

  const balanceStatus = deriveBalanceGroupStatus(estimation, paymentSummary);
  const balanceMeta = BALANCE_GROUP_META[balanceStatus];
  const isBalanceZero = paymentSummary.totalTTC <= 0 || paymentSummary.remainingTTC <= 0.01;
  const arrivalIssueActive = Boolean(estimation.arrivalIssue?.active);
  const deliverAnywayApproved = isDeliverAnywayApproved(estimation);
  const launchCheck = canLaunchWarehouseDelivery(estimation, paymentSummary);

  const declaredRequest = (estimation.paymentRequests ?? []).find(
    (r) => r.status === 'declare',
  );
  const pendingBalanceRequest = (estimation.paymentRequests ?? []).find(
    (r) => r.kind === 'solde' && r.status === 'en_attente',
  );
  const balanceLogs = estimation.balanceRequestLogs ?? [];

  const duplicateBankMatch = manualRef.trim()
    ? findDuplicateBankReference(estimation.id, manualRef, allEstimations)
    : null;
  const parsedManualAmount = Number(manualAmount.replace(',', '.'));
  const canSubmitManualPayment =
    Number.isFinite(parsedManualAmount) &&
    parsedManualAmount > 0 &&
    parsedManualAmount <= paymentSummary.remainingTTC + 0.01 &&
    Boolean(manualRef.trim()) &&
    !duplicateBankMatch &&
    busyAction !== 'validate_bank';

  const totalDeltaDays = estimation.leadTime
    ? diffDaysYmd(estimation.leadTime.initialPromisedDate, committedDate)
    : null;

  const expectedReceiptDate =
    estimation.leadTime?.expectedReceiptDate || receipt.estimatedDeliveryDate || '';
  const actualReceiptDate =
    estimation.leadTime?.actualReceiptDate || receipt.actualReceiptDate || estimation.deliveredAt || '';

  const readImageAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (file.size > 4 * 1024 * 1024) {
        reject(new Error('Image trop volumineuse (max 4 Mo).'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Lecture de l’image impossible.'));
      reader.readAsDataURL(file);
    });

  const handleReceiptPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setManualReceiptError('');
    try {
      const url = await readImageAsDataUrl(file);
      setManualReceipt({url, fileName: file.name});
    } catch (err) {
      setManualReceiptError(err instanceof Error ? err.message : 'Erreur photo.');
    }
  };

  const handleSendBalanceRequest = async () => {
    setBalanceError('');
    setBalanceNotice('');
    setBusyAction('send_balance');
    try {
      const res = await sendBalanceRequestOnServer(estimation.id, {automatic: false});
      onOrderUpdated?.(res.order);
      const label = `Demande envoyée (${formatChannelListFr(res.channels)}) · ${formatCurrency(res.amountTTC)}`;
      setBalanceNotice(label);
      onToast?.(label);
    } catch (err) {
      setBalanceError(
        err instanceof Error
          ? err.message
          : 'Impossible d’envoyer la demande de paiement du solde.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmBankReceipt = async () => {
    if (!canSubmitManualPayment) return;
    setBalanceError('');
    setBusyAction('validate_bank');
    try {
      const res = await validateOrderPaymentOnServer(estimation.id, {
        expectedVersion: typeof (estimation as any).version === 'number' ? (estimation as any).version : 0,
        amountTTC: parsedManualAmount,
        method: 'virement',
        reference: manualRef.trim(),
        ...(manualReceipt
          ? {receiptPhoto: manualReceipt.url, receiptPhotoName: manualReceipt.fileName}
          : {}),
        ...(declaredRequest?.id ? {requestId: declaredRequest.id} : {}),
      });
      onOrderUpdated?.(res.order);
      setManualOpen(false);
      setManualRef('');
      setManualReceipt(null);
      setBalanceNotice('Encaissement bancaire confirmé — livraison débloquée si solde à zéro.');
      onToast?.('Encaissement bancaire validé.');
    } catch (err) {
      setBalanceError(
        err instanceof Error ? err.message : 'Impossible de valider cet encaissement.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitNotReceived = async () => {
    if (!notReceivedReason.trim()) return;
    setBalanceError('');
    setBusyAction('not_received');
    try {
      const res = await markPaymentNotReceivedOnServer(estimation.id, {
        reason: notReceivedReason.trim(),
        sendEmail: notReceivedResend,
      });
      onOrderUpdated?.(res.order);
      setNotReceivedOpen(false);
      setNotReceivedReason('');
      setBalanceNotice('Paiement marqué non reçu — dossier replacé en attente de solde.');
      onToast?.('Paiement non reçu enregistré.');
    } catch (err) {
      setBalanceError(
        err instanceof Error ? err.message : 'Impossible d’enregistrer le paiement non reçu.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeliverAnywaySubmit = async () => {
    const check = validateDeliverAnywayInput({
      confirmed: daConfirmed,
      reason: daReason,
      deadlineDate: daDeadline,
    });
    if (!check.valid) {
      setDaError(check.error || 'Champs obligatoires manquants.');
      return;
    }
    setDaError('');
    setBusyAction('deliver_anyway');
    try {
      const res = await applyDeliverAnywayOnServer(estimation.id, {
        action: 'request',
        confirmed: daConfirmed,
        reason: daReason.trim(),
        deadlineDate: daDeadline,
      });
      onOrderUpdated?.(res.order);
      setDeliverAnywayOpen(false);
      setDaConfirmed(false);
      setDaReason('');
      setDaDeadline('');
      onToast?.(
        res.status === 'approved'
          ? 'Dérogation validée : livraison autorisée avec solde dû.'
          : 'Demande « Livrer quand même » transmise à l’administrateur.',
      );
    } catch (err) {
      setDaError(err instanceof Error ? err.message : 'Impossible d’enregistrer la dérogation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminDeliverAnywayDecision = async (action: 'approve' | 'reject') => {
    setBusyAction(`da_${action}`);
    setBalanceError('');
    try {
      const res = await applyDeliverAnywayOnServer(estimation.id, {
        action,
        confirmed: true,
        reason:
          action === 'reject'
            ? 'Demande refusée par l’administrateur'
            : estimation.deliverAnywayOverride?.reason || 'Approuvé par l’administrateur',
        deadlineDate: estimation.deliverAnywayOverride?.deadlineDate || toYmd(new Date()),
      });
      onOrderUpdated?.(res.order);
      onToast?.(
        action === 'approve'
          ? 'Livraison avec solde dû approuvée.'
          : 'Demande « Livrer quand même » refusée.',
      );
    } catch (err) {
      setBalanceError(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la décision admin.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetDeliveryCode = async () => {
    setOfflineCodeMsg(null);
    setBusyAction('reset_code');
    try {
      const res = await resetDeliveryCodeOnServer(estimation.id);
      onOrderUpdated?.(res.order);
      setOfflineCode('');
      setOfflineCodeMsg({
        ok: true,
        text: 'Statut du code réinitialisé — le client peut redemander un code.',
      });
      onToast?.('Code de livraison réinitialisé.');
    } catch (err) {
      setOfflineCodeMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Réinitialisation impossible.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyOfflineCode = async () => {
    const clean = offlineCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setOfflineCodeMsg({ok: false, text: 'Saisissez un code à 6 chiffres.'});
      return;
    }
    setOfflineCodeMsg(null);
    setBusyAction('verify_code');
    try {
      const res = await verifyDeliveryCodeOnServer(estimation.id, {
        code: clean,
        method: 'offline_code',
      });
      onOrderUpdated?.(res.order);
      if (res.ok) {
        setOfflineCode('');
        setOfflineCodeMsg({ok: true, text: 'Code vérifié — Livraison confirmée.'});
        onToast?.('Livraison confirmée par code papier.');
      } else {
        setOfflineCodeMsg({
          ok: false,
          text: res.error || 'Code invalide — dossier marqué « À vérifier ».',
        });
      }
    } catch (err) {
      setOfflineCodeMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Vérification impossible.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShipmentPhotoUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'signed_slip' | 'equipment',
  ) => {
    const file = e.target.files?.[0];
    const targetId = photoTargetShipmentId;
    e.target.value = '';
    if (!file || !targetId) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      const nowIso = new Date().toISOString();
      const nextList = shipments.map((s) => {
        if (s.id !== targetId) return s;
        const ext = s as CustomerShipment & {
          signedSlipPhoto?: {url: string; fileName: string; uploadedAt: string};
          equipmentPhoto?: {url: string; fileName: string; uploadedAt: string};
        };
        return {
          ...s,
          ...(kind === 'signed_slip'
            ? {signedSlipPhoto: {url: dataUrl, fileName: file.name, uploadedAt: nowIso}}
            : {equipmentPhoto: {url: dataUrl, fileName: file.name, uploadedAt: nowIso}}),
        };
      });
      nextList.forEach((s) => {
        if (s.id === targetId) onPatchShipment(s.id, s);
      });
      onSaveShipments(
        estimation.id,
        nextList,
        kind === 'signed_slip'
          ? `Photo du bon de livraison signé ajoutée (${formatDateTime(nowIso)})`
          : `Photo du matériel livré ajoutée (${formatDateTime(nowIso)})`,
      );
      onToast?.('Photo ajoutée avec horodatage.');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Erreur d’envoi de photo.');
    }
  };

  const handleDownloadDeliverySlip = (shp: CustomerShipment) => {
    const model = buildPdfDocumentModel({
      estimation: {...estimation, shipments},
      customer,
      role,
      warehouseAddress: settings.warehouseAddress,
      documentKind: 'bon_livraison',
      shipmentId: shp.id,
    });
    downloadPdfDocument(model);
    onToast?.(`Bon de livraison téléchargé (${model.fileName}).`);
  };

  const handleSavePromisedDate = () => {
    if (!promisedDraft || !promisedReason.trim() || !onUpdateClientAnnouncedDate) return;
    onUpdateClientAnnouncedDate(estimation.id, promisedDraft, promisedReason.trim(), {
      start: promisedTimeStartDraft.trim() || undefined,
      end: promisedTimeEndDraft.trim() || undefined,
    });
    setEditingPromised(false);
    setPromisedReason('');
  };

  const handleSaveShipmentDate = (shp: CustomerShipment) => {
    if (!shipDateDraft || !shipDateReason.trim()) return;
    const oldDate = shp.estimatedDeliveryDate || 'non définie';
    const nextList = shipments.map((s) =>
      s.id === shp.id
        ? {
            ...s,
            estimatedDeliveryDate: shipDateDraft,
            estimatedDeliveryDateManual: true,
            events: [
              {
                id: `sev-${Date.now()}`,
                date: new Date().toISOString(),
                label: `Livraison prévue modifiée (${oldDate} → ${shipDateDraft}) · Motif : ${shipDateReason.trim()}`,
                authorName: actorName,
              },
              ...(s.events ?? []),
            ],
          }
        : s,
    );
    onPatchShipment(shp.id, {
      estimatedDeliveryDate: shipDateDraft,
      estimatedDeliveryDateManual: true,
    });
    onSaveShipments(
      estimation.id,
      nextList,
      `Date interne modifiée (${oldDate} → ${shipDateDraft}) · Motif : ${shipDateReason.trim()}`,
    );
    setEditingShipDateId(null);
    setShipDateReason('');
  };

  const handleReportArrivalIssue = async () => {
    if (!issueReason.trim()) {
      setIssueError('Le motif est obligatoire.');
      return;
    }
    setIssueError('');
    setBusyAction('report_issue');
    try {
      const res = await reportArrivalIssueOnServer(estimation.id, {
        action: 'report',
        reason: issueReason.trim(),
      });
      onOrderUpdated?.(res.order);
      setIssueOpen(false);
      setIssueReason('');
      onToast?.('Problème à l’arrivée signalé — livraison et solde auto bloqués.');
    } catch (err) {
      setIssueError(
        err instanceof Error ? err.message : 'Impossible de signaler le problème.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveArrivalIssue = async () => {
    setBusyAction('resolve_issue');
    try {
      const res = await reportArrivalIssueOnServer(estimation.id, {
        action: 'resolve',
        reason: resolveNote.trim(),
      });
      onOrderUpdated?.(res.order);
      setResolveNote('');
      onToast?.('Problème à l’arrivée résolu — blocages levés.');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Impossible de résoudre le problème.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSwitchSessionAndRun = async (fn: () => Promise<void>) => {
    await ensureServerSession({
      id: role,
      name: actorName,
      role,
      roleLabel: role,
      phone: '',
      email: '',
      initials: actorName.slice(0, 2).toUpperCase(),
    }).catch(() => undefined);
    await fn();
  };

  return (
    <div className="space-y-4">
      {/* Hidden file inputs */}
      <input
        ref={receiptInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleReceiptPhotoChange(e)}
        className="hidden"
      />
      <input
        ref={signedSlipInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleShipmentPhotoUpload(e, 'signed_slip')}
        className="hidden"
      />
      <input
        ref={equipPhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleShipmentPhotoUpload(e, 'equipment')}
        className="hidden"
      />

      {/* CARTE 1 — Réception à l’entrepôt */}
      <section className="rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.025]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-semibold text-[var(--ink)]">
                {t.warehouseCard1Title}
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                {t.warehouseCard1Sub}
              </p>
            </div>
          </div>
          {actualReceiptDate ? (
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-[#4fdc9f]">
              Reçue
            </span>
          ) : (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:text-[#f3ad66]">
              En attente
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-top)] px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Réception prévue
            </p>
            <p className="mt-1 font-mono text-xs font-semibold text-[var(--ink)]">
              {expectedReceiptDate ? formatDateShort(expectedReceiptDate) : 'Non définie'}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-top)] px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Réception réelle
            </p>
            <p className="mt-1 font-mono text-xs font-semibold text-[var(--ink)]">
              {actualReceiptDate ? formatDateShort(actualReceiptDate) : 'En attente'}
            </p>
          </div>
        </div>
      </section>

      {/* CARTE 2 — Promesse au client */}
      <section className="rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.025]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-[#f3ad66]">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-semibold text-[var(--ink)]">
                {t.warehouseCard2Title}
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                {t.warehouseCard2Sub}
              </p>
            </div>
          </div>
          {canEditDates && !editingPromised && onUpdateClientAnnouncedDate && (
            <button
              type="button"
              onClick={() => {
                setPromisedDraft(committedDate);
                setPromisedTimeStartDraft(estimation.leadTime?.promisedTimeStart ?? '');
                setPromisedTimeEndDraft(estimation.leadTime?.promisedTimeEnd ?? '');
                setPromisedReason('');
                setEditingPromised(true);
              }}
              className="obs-btn rounded-full px-3 py-1 text-[11px] font-medium"
            >
              {t.editDate}
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--ink)]">
            {committedDate ? formatDateLongFr(committedDate) : 'Non définie'}
          </span>
          {(estimation.leadTime?.promisedTimeStart || estimation.leadTime?.promisedTimeEnd) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
              <Clock3 className="h-3 w-3" aria-hidden="true" />
              {estimation.leadTime?.promisedTimeStart || '--:--'} –{' '}
              {estimation.leadTime?.promisedTimeEnd || '--:--'}
            </span>
          )}
          {totalDeltaDays !== null && totalDeltaDays !== 0 && (
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${
                totalDeltaDays > 0
                  ? 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-[#f3ad66]'
                  : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-[#4fdc9f]'
              }`}
            >
              {totalDeltaDays > 0 ? `+${totalDeltaDays} j` : `${totalDeltaDays} j`}
            </span>
          )}
          <span className="text-[11px] text-[var(--muted)]">
            · Date promise au client
          </span>
        </div>

        {editingPromised && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-3 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Nouvelle date promise
                </label>
                <input
                  type="date"
                  value={promisedDraft}
                  onChange={(e) => setPromisedDraft(e.target.value)}
                  className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Motif du changement <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={promisedReason}
                  onChange={(e) => setPromisedReason(e.target.value)}
                  placeholder="Ex. Retard transporteur, accord client…"
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Créneau horaire — De
                </label>
                <input
                  type="time"
                  value={promisedTimeStartDraft}
                  onChange={(e) => setPromisedTimeStartDraft(e.target.value)}
                  className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  À (fin du créneau)
                </label>
                <input
                  type="time"
                  value={promisedTimeEndDraft}
                  onChange={(e) => setPromisedTimeEndDraft(e.target.value)}
                  className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
            <p className="text-[10.5px] text-[var(--muted)]">
              Les dates « Livraison prévue » non modifiées manuellement seront synchronisées automatiquement.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPromised(false)}
                className="obs-btn rounded-full px-3 py-1.5 text-[11px]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!promisedDraft || !promisedReason.trim()}
                onClick={handleSavePromisedDate}
                className="obs-btn-primary rounded-full px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
              >
                Enregistrer la date
              </button>
            </div>
          </div>
        )}
      </section>

      {/* CARTE 3 — Paiement du solde */}
      <section className="rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.025]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-[#4fdc9f]">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-semibold text-[var(--ink)]">
                {t.warehouseCard3Title}
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                {t.warehouseCard3Sub}
              </p>
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold"
            style={{
              backgroundColor: `rgba(${balanceMeta.rgb}, 0.16)`,
              borderColor: `rgba(${balanceMeta.rgb}, 0.45)`,
              color: balanceMeta.textDark,
            }}
          >
            {balanceStatus === 'paye_totalite' ? (
              <BadgeCheck className="h-3 w-3" />
            ) : balanceStatus === 'lien_envoye' ? (
              <Link2 className="h-3 w-3" />
            ) : balanceStatus === 'paiement_declare' ? (
              <Clock3 className="h-3 w-3" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            {balanceMeta.label}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-top)] px-3.5 py-2.5">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Solde restant TTC
            </p>
            <p
              className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                isBalanceZero
                  ? 'text-emerald-700 dark:text-[#4fdc9f]'
                  : 'text-amber-700 dark:text-[#f3ad66]'
              }`}
            >
              {formatCurrency(paymentSummary.remainingTTC)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageBalance && onOpenPayment && (
              <button
                type="button"
                onClick={() => onOpenPayment(estimation)}
                className="obs-btn rounded-full px-3 py-1.5 text-[11px] font-medium"
              >
                {t.fullBilling}
              </button>
            )}
          </div>
        </div>

        {/* Auto-send checkbox */}
        {estimation.mode === 'vente' && !isBalanceZero && (
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-soft)]">
            <input
              type="checkbox"
              disabled={!canManageBalance || arrivalIssueActive}
              checked={Boolean(estimation.autoSendBalanceRequest)}
              onChange={(e) => onToggleAutoSendBalance?.(estimation.id, e.target.checked)}
              className="h-4 w-4 rounded border-[var(--line-strong)] accent-amber-500"
            />
            <span>Envoyer automatiquement la demande de paiement du solde</span>
          </label>
        )}

        {/* Action buttons */}
        {estimation.mode === 'vente' && !isBalanceZero && canManageBalance && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={arrivalIssueActive || busyAction === 'send_balance'}
              onClick={() => void handleSwitchSessionAndRun(handleSendBalanceRequest)}
              className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[11.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {busyAction === 'send_balance'
                ? 'Envoi…'
                : 'Demander le paiement du solde'}
            </button>

            {canValidateBank && !manualOpen && (
              <button
                type="button"
                onClick={() => {
                  setManualAmount(String(paymentSummary.remainingTTC.toFixed(2)));
                  setManualOpen(true);
                }}
                className="obs-btn rounded-full px-3 py-2 text-[11.5px] font-medium"
              >
                Valider un encaissement
              </button>
            )}

            {canValidateBank && (declaredRequest || pendingBalanceRequest) && (
              <button
                type="button"
                onClick={() => setNotReceivedOpen(true)}
                className="rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11.5px] font-medium text-rose-700 hover:bg-rose-500/15 dark:text-[#ffb3bc]"
              >
                Paiement non reçu
              </button>
            )}

            {canValidateBank && !deliverAnywayApproved && (
              <button
                type="button"
                disabled={arrivalIssueActive}
                onClick={() => {
                  setDaError('');
                  setDeliverAnywayOpen(true);
                }}
                className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11.5px] font-semibold text-amber-800 hover:bg-amber-500/15 disabled:opacity-40 dark:text-[#f7c894]"
              >
                Livrer quand même
              </button>
            )}
          </div>
        )}

        {/* Deliver anyway status banner */}
        {estimation.deliverAnywayOverride?.status === 'pending_admin' && (
          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-amber-900 dark:text-[#f7c894]">
                  Validation admin requise — « Livrer quand même »
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  Demandé par {estimation.deliverAnywayOverride.requestedBy} · Échéance :{' '}
                  {formatDateShort(estimation.deliverAnywayOverride.deadlineDate)} · Motif :{' '}
                  {estimation.deliverAnywayOverride.reason}
                </p>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleAdminDeliverAnywayDecision('reject')}
                    className="obs-btn rounded-full px-3 py-1 text-[11px]"
                  >
                    Refuser
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleAdminDeliverAnywayDecision('approve')}
                    className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white dark:bg-[#4fdc9f] dark:text-[#08120d]"
                  >
                    Approuver
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {deliverAnywayApproved && !isBalanceZero && (
          <div className="mt-3 rounded-xl border border-rose-500/45 bg-rose-500/12 p-3 text-xs">
            <p className="font-semibold text-rose-800 dark:text-[#ffb3bc]">
              Livraison autorisée avec solde dû · {formatCurrency(paymentSummary.remainingTTC)}
            </p>
            <p className="mt-0.5 text-[11px] text-rose-800/85 dark:text-[#ffb3bc]/85">
              Échéance de paiement :{' '}
              {estimation.deliverAnywayOverride?.deadlineDate
                ? formatDateShort(estimation.deliverAnywayOverride.deadlineDate)
                : 'Non définie'}{' '}
              · Motif : {estimation.deliverAnywayOverride?.reason} · Autorisé par{' '}
              {estimation.deliverAnywayOverride?.authorizedBy || 'Admin'}
            </p>
          </div>
        )}

        {balanceError && (
          <p className="mt-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11.5px] font-medium text-rose-700 dark:text-[#ffb3bc]">
            {balanceError}
          </p>
        )}
        {balanceNotice && (
          <p className="mt-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11.5px] font-medium text-emerald-700 dark:text-[#4fdc9f]">
            {balanceNotice}
          </p>
        )}

        {/* Exact violet box identical to PaymentDrawer.tsx */}
        {declaredRequest && !isBalanceZero && (
          <div className="mt-3 rounded-xl border border-violet-500/35 bg-violet-500/[0.08] p-3.5 text-xs dark:border-[#c59bff]/40 dark:bg-[#c59bff]/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-violet-900 dark:text-[#e2cdff]">
                  Paiement déclaré par le client
                  {declaredRequest.amountTTC > 0
                    ? ` · ${formatCurrency(declaredRequest.amountTTC)}`
                    : ''}
                </p>
                <p className="text-[11px] text-violet-900/80 dark:text-[#d5b8ff]">
                  {declaredRequest.declaredAt
                    ? `Déclaré le ${formatDateTime(declaredRequest.declaredAt)}`
                    : 'Déclaration enregistrée'}
                  {declaredRequest.declaredBy ? ` par ${declaredRequest.declaredBy}` : ''}
                  {' — vérifiez le relevé bancaire avant de valider.'}
                </p>
                {declaredRequest.declaredNote && (
                  <p className="text-[11px] text-violet-900/90 dark:text-[#e9d9ff]">
                    « {declaredRequest.declaredNote} »
                  </p>
                )}
              </div>
              {canValidateBank && (
                <button
                  type="button"
                  onClick={() => {
                    setManualAmount(
                      String(
                        declaredRequest.amountTTC > 0
                          ? Math.min(declaredRequest.amountTTC, paymentSummary.remainingTTC)
                          : paymentSummary.remainingTTC,
                      ),
                    );
                    setManualOpen(true);
                  }}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-violet-600 px-3.5 text-[11px] font-semibold text-white transition-colors hover:bg-violet-700 dark:bg-[#c59bff] dark:text-[#180d29]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Vérifier et valider l’encaissement
                </button>
              )}
            </div>
          </div>
        )}

        {/* Exact Valider un encaissement bancaire reçu form */}
        {canValidateBank && manualOpen && !isBalanceZero && (
          <div className="mt-3 space-y-3 rounded-xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[var(--ink)]">Valider un encaissement bancaire reçu</p>
              <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                Reste : {formatCurrency(paymentSummary.remainingTTC)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Montant encaissé (€ TTC)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={manualAmount}
                  onChange={(e) => {
                    if (/^\d*[.,]?\d{0,2}$/.test(e.target.value)) setManualAmount(e.target.value);
                  }}
                  className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Référence du reçu bancaire <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="Ex. VIR-SEPA-2026-8841"
                  className={`obs-input w-full rounded-xl px-3 py-2 text-xs ${
                    duplicateBankMatch ? 'border-rose-500/80 ring-2 ring-rose-500/20' : ''
                  }`}
                />
                {duplicateBankMatch && (
                  <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-[#ff7a8a]">
                    Déjà utilisée sur le dossier{' '}
                    <span className="font-mono font-semibold">{duplicateBankMatch.orderRef}</span>.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-[var(--muted)]">
                Photo du justificatif (optionnel)
              </span>
              {manualReceipt ? (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] p-2">
                  <img
                    src={manualReceipt.url}
                    alt={manualReceipt.fileName}
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--ink)]">
                    {manualReceipt.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setManualReceipt(null)}
                    className="rounded-lg p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => receiptInputRef.current?.click()}
                  className="obs-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-medium"
                >
                  <Camera className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Ajouter une photo ou prendre un reçu
                </button>
              )}
              {manualReceiptError && (
                <p className="text-[11px] text-rose-600">{manualReceiptError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setManualOpen(false);
                  setManualReceipt(null);
                  setManualReceiptError('');
                }}
                className="obs-btn rounded-full px-3 py-1.5 text-xs"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!canSubmitManualPayment}
                onClick={() => void handleSwitchSessionAndRun(handleConfirmBankReceipt)}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[#4fdc9f] dark:text-[#08120d]"
              >
                <Check className="h-3.5 w-3.5" />
                Confirmer l’encaissement
              </button>
            </div>
          </div>
        )}

        {/* Paiement non reçu inline modal */}
        {notReceivedOpen && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-rose-500/35 bg-rose-500/[0.06] p-3.5 text-xs">
            <p className="font-semibold text-rose-800 dark:text-[#ffb3bc]">
              Signaler un paiement non reçu
            </p>
            <input
              type="text"
              value={notReceivedReason}
              onChange={(e) => setNotReceivedReason(e.target.value)}
              placeholder="Motif obligatoire (ex. Virement absent du relevé)…"
              className="obs-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <label className="flex items-center gap-2 text-[11px] text-[var(--ink-soft)]">
              <input
                type="checkbox"
                checked={notReceivedResend}
                onChange={(e) => setNotReceivedResend(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-500"
              />
              Renvoyer automatiquement le lien de paiement au client
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNotReceivedOpen(false)}
                className="obs-btn rounded-full px-3 py-1.5 text-[11px]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!notReceivedReason.trim() || busyAction === 'not_received'}
                onClick={() => void handleSwitchSessionAndRun(handleSubmitNotReceived)}
                className="rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
              >
                Confirmer (Solde demandé)
              </button>
            </div>
          </div>
        )}

        {/* Livrer quand même inline warning modal */}
        {deliverAnywayOpen && (
          <div className="mt-3 space-y-3 rounded-xl border border-amber-500/45 bg-amber-500/[0.08] p-3.5 text-xs">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-[#f3ad66]" />
              <div>
                <p className="font-semibold text-[var(--ink)]">
                  Livrer quand même — Solde dû : {formatCurrency(paymentSummary.remainingTTC)}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {isAdmin
                    ? 'En tant qu’administrateur, votre validation autorise directement le départ.'
                    : 'En tant que commercial, cette demande sera soumise à validation administrateur.'}
                </p>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-500/30 bg-[var(--panel-top)] p-2.5 text-[11.5px] font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={daConfirmed}
                onChange={(e) => setDaConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
              />
              <span>
                Je confirme que le client n’a pas payé le solde de{' '}
                {formatCurrency(paymentSummary.remainingTTC)} et que je livre quand même.
              </span>
            </label>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Motif obligatoire <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={daReason}
                  onChange={(e) => setDaReason(e.target.value)}
                  placeholder="Ex. Client grand compte, événement demain…"
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Date limite de paiement <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={daDeadline}
                  onChange={(e) => setDaDeadline(e.target.value)}
                  className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            {daError && <p className="text-[11px] font-medium text-rose-600">{daError}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliverAnywayOpen(false)}
                className="obs-btn rounded-full px-3 py-1.5 text-[11px]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busyAction === 'deliver_anyway'}
                onClick={() => void handleSwitchSessionAndRun(handleDeliverAnywaySubmit)}
                className="obs-btn-primary rounded-full px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
              >
                {isAdmin ? 'Autoriser la livraison' : 'Demander validation admin'}
              </button>
            </div>
          </div>
        )}

        {/* Recent send logs */}
        {balanceLogs.length > 0 && (
          <div className="mt-3 space-y-1 border-t border-[var(--line)] pt-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Historique des demandes de solde ({balanceLogs.length})
            </p>
            {balanceLogs.slice(0, 3).map((log) => (
              <p key={log.id} className="text-[11px] text-[var(--muted)]">
                {formatDateTime(log.sentAt)} · {formatChannelListFr(log.channels)} ·{' '}
                {formatCurrency(log.amountTTC)} ({log.authorName})
              </p>
            ))}
          </div>
        )}
      </section>

      {/* CARTE 4 — Une carte par expédition + Ajouter une expédition */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h3 className="text-xs font-semibold text-[var(--ink)]">
              {t.warehouseCard4Title} ({shipments.length})
            </h3>
          </div>
          {canEditClientShipping && (
            <button
              type="button"
              onClick={onAddShipment}
              className="obs-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.addShipment}
            </button>
          )}
        </div>

        {shipments.map((shp, idx) => {
          const lockedAddress = estimation.client?.address || shp.destination || '';
          const extShp = shp as CustomerShipment & {
            estimatedDeliveryDateManual?: boolean;
            signedSlipPhoto?: {url: string; fileName: string; uploadedAt: string};
            equipmentPhoto?: {url: string; fileName: string; uploadedAt: string};
          };
          const afterPromised = isShipmentAfterPromisedDate(
            shp.estimatedDeliveryDate,
            committedDate,
          );
          const duplicateHit = shp.trackingNumber.trim()
            ? findDuplicateTrackingNumber(estimation.id, shp.trackingNumber, allEstimations)
            : null;
          const isEditingThisDate = editingShipDateId === shp.id;

          return (
            <section
              key={shp.id}
              className="space-y-3 rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.025]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[11px] font-bold text-[var(--accent)]">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    disabled={!canEditClientShipping}
                    value={shp.label}
                    onChange={(e) => onPatchShipment(shp.id, {label: e.target.value})}
                    className="bg-transparent text-xs font-semibold text-[var(--ink)] focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadDeliverySlip(shp)}
                    className="obs-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-medium"
                  >
                    <Download className="h-3 w-3" />
                    {t.downloadPdf}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSlipShipmentId(shp.id)}
                    className="obs-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-medium"
                  >
                    <Printer className="h-3 w-3" />
                    {t.print}
                  </button>
                  {canEditClientShipping && shipments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveShipment(shp.id)}
                      className="rounded-lg p-1 text-[var(--muted)] hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 3 clickable status steps */}
              <div className="flex flex-wrap items-center gap-1.5">
                {SHIPMENT_FLOW.map((st) => {
                  const active =
                    shp.status === st ||
                    (st === 'prete' &&
                      (shp.status === 'en_preparation' ||
                        shp.status === 'expediee' ||
                        shp.status === 'en_livraison'));
                  const blocked =
                    !active &&
                    (st === 'livree' || (st === 'prete' && shp.status === 'a_preparer')) &&
                    !launchCheck.allowed;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={!canEditClientShipping || blocked}
                      title={blocked ? launchCheck.reason : undefined}
                      onClick={() => onShipmentStatusChange(shp, st)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed ${
                        active
                          ? 'obs-btn-primary'
                          : blocked
                            ? 'border border-amber-500/35 bg-amber-500/[0.06] text-amber-800/70 opacity-65 dark:text-[#f3ad66]/80'
                            : 'border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {st === 'a_preparer' ? (
                        <Package className="h-3 w-3" />
                      ) : st === 'prete' ? (
                        <PackageCheck className="h-3 w-3" />
                      ) : (
                        <Truck className="h-3 w-3" />
                      )}
                      {SHIPMENT_STATUS_LABELS[st]}
                    </button>
                  );
                })}
                {!launchCheck.allowed && launchCheck.reason && (
                  <span className="ml-1 text-[11px] font-medium text-amber-700 dark:text-[#f3ad66]">
                    {launchCheck.reason}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                    {t.carrier}
                  </label>
                  <select
                    disabled={!canEditClientShipping}
                    value={CARRIERS.includes(shp.carrier) ? shp.carrier : shp.carrier ? 'Autre' : ''}
                    onChange={(e) => onPatchShipment(shp.id, {carrier: e.target.value})}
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
                  <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                    {t.clientTrackingNo}
                  </label>
                  <input
                    type="text"
                    disabled={!canEditClientShipping}
                    value={shp.trackingNumber}
                    onChange={(e) => onPatchShipment(shp.id, {trackingNumber: e.target.value})}
                    placeholder="ex. CHR-FR-658920144"
                    className={`obs-input w-full rounded-xl px-3 py-2 font-mono text-xs ${
                      duplicateHit ? 'border-rose-500/80 ring-2 ring-rose-500/20' : ''
                    }`}
                  />
                  {duplicateHit && (
                    <p className="mt-1 text-[11px] text-rose-600">
                      Déjà utilisé sur {duplicateHit.orderRef}.
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                    {t.finalDeliveryAddress}
                  </label>
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={lockedAddress}
                    className="obs-input w-full cursor-not-allowed rounded-xl px-3 py-2 text-xs opacity-80"
                  />
                </div>

                {/* Livraison prévue / Date interne */}
                <div className="sm:col-span-2 rounded-xl border border-[var(--line)] bg-[var(--panel-top)] px-3 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                        {extShp.estimatedDeliveryDateManual
                          ? 'Date interne (modifiée manuellement)'
                          : 'Livraison prévue'}
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-xs font-semibold ${
                          afterPromised
                            ? 'text-rose-700 dark:text-[#ffb3bc]'
                            : 'text-[var(--ink)]'
                        }`}
                      >
                        {shp.estimatedDeliveryDate
                          ? formatDateShort(shp.estimatedDeliveryDate)
                          : 'Non définie'}
                      </p>
                    </div>
                    {canEditDates && !isEditingThisDate && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingShipDateId(shp.id);
                          setShipDateDraft(shp.estimatedDeliveryDate || committedDate || '');
                          setShipDateReason('');
                        }}
                        className="obs-btn rounded-full px-2.5 py-1 text-[10.5px] font-medium"
                      >
                        Modifier
                      </button>
                    )}
                  </div>
                  {afterPromised && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-rose-700 dark:text-[#ffb3bc]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Attention : la livraison prévue dépasse la date promise au client (
                      {formatDateShort(committedDate)}).
                    </p>
                  )}
                  {isEditingThisDate && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="date"
                        value={shipDateDraft}
                        onChange={(e) => setShipDateDraft(e.target.value)}
                        className="obs-input rounded-xl px-2.5 py-1.5 font-mono text-xs"
                      />
                      <input
                        type="text"
                        value={shipDateReason}
                        onChange={(e) => setShipDateReason(e.target.value)}
                        placeholder="Motif obligatoire…"
                        className="obs-input rounded-xl px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex justify-end gap-2 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() => setEditingShipDateId(null)}
                          className="obs-btn rounded-full px-2.5 py-1 text-[11px]"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={!shipDateDraft || !shipDateReason.trim()}
                          onClick={() => handleSaveShipmentDate(shp)}
                          className="obs-btn-primary rounded-full px-3 py-1 text-[11px] font-semibold disabled:opacity-40"
                        >
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Optional delivery photos (never blocks delivery) */}
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2.5 text-[11px]">
                <button
                  type="button"
                  disabled={!canEditClientShipping}
                  onClick={() => {
                    setPhotoTargetShipmentId(shp.id);
                    signedSlipInputRef.current?.click();
                  }}
                  className="obs-btn inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px]"
                >
                  <Camera className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {extShp.signedSlipPhoto ? 'Bon signé ajouté' : 'Photo du bon signé'}
                </button>
                <button
                  type="button"
                  disabled={!canEditClientShipping}
                  onClick={() => {
                    setPhotoTargetShipmentId(shp.id);
                    equipPhotoInputRef.current?.click();
                  }}
                  className="obs-btn inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px]"
                >
                  <Camera className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {extShp.equipmentPhoto ? 'Matériel photographié' : 'Photo du matériel livré'}
                </button>
                {extShp.signedSlipPhoto?.uploadedAt && (
                  <span className="text-[10px] text-[var(--muted)]">
                    Bon : {formatDateTime(extShp.signedSlipPhoto.uploadedAt)}
                  </span>
                )}
                {extShp.equipmentPhoto?.uploadedAt && (
                  <span className="text-[10px] text-[var(--muted)]">
                    Matériel : {formatDateTime(extShp.equipmentPhoto.uploadedAt)}
                  </span>
                )}
              </div>

              {/* Offline 6-digit code verification & confirmation summary inside the frame */}
              {canValidateBank && idx === 0 && (
                <div className="space-y-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-top)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {t.proofOfflineTitle}
                    </div>
                    {estimation.deliveryProof?.status === 'confirmed' ||
                    estimation.clientConfirmedReceiptAt ? (
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#4fdc9f]">
                          Code validé
                        </span>
                        {canValidateBank && (
                          <button
                            type="button"
                            disabled={busyAction === 'reset_code'}
                            onClick={() => void handleSwitchSessionAndRun(handleResetDeliveryCode)}
                            className="obs-btn rounded-full px-2.5 py-0.5 text-[10px] font-medium disabled:opacity-40"
                          >
                            Réinitialiser le code
                          </button>
                        )}
                      </div>
                    ) : estimation.deliveryProof?.status === 'to_verify' ? (
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-[#f7c894]">
                          {t.proofToVerifyBadge}
                        </span>
                        {canValidateBank && (
                          <button
                            type="button"
                            disabled={busyAction === 'reset_code'}
                            onClick={() => void handleSwitchSessionAndRun(handleResetDeliveryCode)}
                            className="obs-btn rounded-full px-2.5 py-0.5 text-[10px] font-medium disabled:opacity-40"
                          >
                            Réinitialiser le code
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <p className="text-[10.5px] text-[var(--muted)]">
                    {estimation.deliveryProof?.verified
                      ? t.proofConfirmedHint
                      : t.proofMaskedHint}
                  </p>
                  {!estimation.deliveryProof?.verified && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={offlineCode}
                        onChange={(e) => setOfflineCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="obs-input w-28 rounded-xl px-3 py-1.5 text-center font-mono text-xs tracking-widest"
                      />
                      <button
                        type="button"
                        disabled={offlineCode.length !== 6 || busyAction === 'verify_code'}
                        onClick={() => void handleSwitchSessionAndRun(handleVerifyOfflineCode)}
                        className="obs-btn-primary rounded-full px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                      >
                        {t.verifyCode}
                      </button>
                    </div>
                  )}
                  {offlineCodeMsg && (
                    <p
                      className={`text-[11px] font-medium ${
                        offlineCodeMsg.ok
                          ? 'text-emerald-700 dark:text-[#4fdc9f]'
                          : 'text-rose-700 dark:text-[#ffb3bc]'
                      }`}
                    >
                      {offlineCodeMsg.text}
                    </p>
                  )}
                  {(estimation.clientConfirmedReceiptAt ||
                    estimation.deliveryProof?.status === 'confirmed') && (
                    <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-[#4fdc9f]">
                      <div className="flex items-center gap-2 font-medium">
                        <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {estimation.deliveryProof?.verificationMethod === 'offline_code'
                            ? `${t.deliveryConfirmedOfflineOn} `
                            : `${t.deliveryConfirmedByClientOn} `}
                          {formatDateTime(
                            estimation.deliveryProof?.verifiedAt ||
                              estimation.clientConfirmedReceiptAt ||
                              estimation.updatedAt,
                          )}
                          .
                        </span>
                      </div>
                      {(estimation.deliveryProof?.verifiedCode ||
                        estimation.deliveryProof?.verified) && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-[#4fdc9f]">
                            {t.codeVerifiedMatch}
                          </span>
                          {estimation.deliveryProof?.verifiedCode && (() => {
                            const digits = estimation.deliveryProof.verifiedCode
                              .replace(/\s+/g, '')
                              .split('');
                            const leftGroup = digits.length === 6 ? digits.slice(0, 3) : digits;
                            const rightGroup = digits.length === 6 ? digits.slice(3) : [];
                            return (
                              <div
                                className="inline-flex items-center gap-1"
                                aria-label={`${t.codeSentValidated} ${estimation.deliveryProof.verifiedCode}`}
                              >
                                {leftGroup.map((digit, i) => (
                                  <span
                                    key={`l-${i}`}
                                    className="inline-flex h-7 w-6 items-center justify-center rounded-md border border-emerald-500/45 bg-emerald-500/15 font-mono text-base font-bold tabular-nums text-emerald-800 dark:text-[#4fdc9f]"
                                  >
                                    {digit}
                                  </span>
                                ))}
                                {rightGroup.length > 0 && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="mx-0.5 font-mono text-sm font-semibold text-emerald-600/80 dark:text-[#4fdc9f]/70"
                                    >
                                      –
                                    </span>
                                    {rightGroup.map((digit, i) => (
                                      <span
                                        key={`r-${i}`}
                                        className="inline-flex h-7 w-6 items-center justify-center rounded-md border border-emerald-500/45 bg-emerald-500/15 font-mono text-base font-bold tabular-nums text-emerald-800 dark:text-[#4fdc9f]"
                                      >
                                        {digit}
                                      </span>
                                    ))}
                                  </>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                  {!estimation.deliveryProof?.verified && estimation.deliveryProof?.codeSentAt && (
                    <p className="text-[10.5px] text-[var(--muted)]">
                      {formatDateTime(estimation.deliveryProof.codeSentAt)} — {t.codeMaskedUntilValidated}
                    </p>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* CARTE 5 — Problème à l’arrivée */}
      <section
        className={`rounded-2xl border p-4 ${
          arrivalIssueActive
            ? 'border-rose-500/45 bg-rose-500/[0.08]'
            : 'border-[var(--line)] bg-slate-900/[0.02] dark:bg-white/[0.025]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                arrivalIssueActive
                  ? 'bg-rose-500/20 text-rose-700 dark:text-[#ffb3bc]'
                  : 'bg-slate-500/15 text-[var(--muted)]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-semibold text-[var(--ink)]">
                {t.warehouseCard5Title}
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                {t.warehouseCard5Sub}
              </p>
            </div>
          </div>

          {!arrivalIssueActive && canManageBalance && !issueOpen && (
            <button
              type="button"
              onClick={() => {
                setIssueError('');
                setIssueOpen(true);
              }}
              className="rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-500/15 dark:text-[#ffb3bc]"
            >
              {t.reportIssue}
            </button>
          )}
        </div>

        {arrivalIssueActive && estimation.arrivalIssue && (
          <div className="mt-3 space-y-2.5 text-xs">
            <div className="rounded-xl border border-rose-500/30 bg-[var(--panel-top)] p-3">
              <p className="font-semibold text-rose-800 dark:text-[#ffb3bc]">
                Blocage actif : {estimation.arrivalIssue.reason}
              </p>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Signalé par {estimation.arrivalIssue.reportedBy}
                {estimation.arrivalIssue.reportedAt
                  ? ` le ${formatDateTime(estimation.arrivalIssue.reportedAt)}`
                  : ''}
                {estimation.arrivalIssue.offeredSolutions &&
                estimation.arrivalIssue.offeredSolutions.length > 0
                  ? ` · Options proposées au client : ${estimation.arrivalIssue.offeredSolutions
                      .map((s) => (s === 'reorder' ? 'Refaire une commande' : 'Remboursement'))
                      .join(', ')}`
                  : ''}
              </p>
            </div>

            {canManageBalance && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  placeholder="Note de résolution (optionnel)…"
                  className="obs-input flex-1 rounded-xl px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busyAction === 'resolve_issue'}
                  onClick={() => void handleSwitchSessionAndRun(handleResolveArrivalIssue)}
                  className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                >
                  Résoudre et débloquer
                </button>
              </div>
            )}
          </div>
        )}

        {issueOpen && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-rose-500/35 bg-[var(--panel-top)] p-3 text-xs">
            <label className="block text-[11px] font-medium text-[var(--muted)]">
              Motif du problème à l’arrivée <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={2}
              value={issueReason}
              onChange={(e) => setIssueReason(e.target.value)}
              placeholder="Décrivez précisément l’anomalie constatée (casse, référence incorrecte, carton manquant)…"
              className="obs-input w-full rounded-xl px-3 py-2 text-xs"
            />
            {issueError && <p className="text-[11px] text-rose-600">{issueError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIssueOpen(false)}
                className="obs-btn rounded-full px-3 py-1.5 text-[11px]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!issueReason.trim() || busyAction === 'report_issue'}
                onClick={() => void handleSwitchSessionAndRun(handleReportArrivalIssue)}
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
              >
                <FileText className="h-3.5 w-3.5" />
                Signaler et bloquer
              </button>
            </div>
          </div>
        )}
      </section>

      {/* PDF preview modal for Bon de livraison (with Imprimer enabled) */}
      <PdfPreviewModal
        open={Boolean(previewSlipShipmentId)}
        estimation={{...estimation, shipments}}
        customer={customer}
        role={role}
        warehouseAddress={settings.warehouseAddress}
        documentKind="bon_livraison"
        shipmentId={previewSlipShipmentId || undefined}
        onClose={() => setPreviewSlipShipmentId(null)}
      />
    </div>
  );
}
