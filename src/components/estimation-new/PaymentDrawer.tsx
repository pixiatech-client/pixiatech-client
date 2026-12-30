'use client';

import {
  AlertTriangle,
  CalendarPlus,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileText,
  Landmark,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import {
  CUSTOMER_ACCESS_LABELS,
  INVOICE_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TEXT_CLASSES,
  type Customer,
  type Estimation,
  type Invoice,
  type PaymentConfig,
  type PaymentReceiptPhoto,
  type PixiaTechSettings,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {computeTotals, formatCurrency, formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {
  canManagePayments,
  computePaymentSummary,
  isValidityModified,
  roundMoney,
} from '@/lib/estimation-new/utils/commerce';
import {formatDateLongFr, formatValidityCountdown} from '@/lib/estimation-new/utils/leadTime';
import {checkOrderRiskOnServer} from '@/lib/estimation-new/utils/marginRiskApi';
import type {MarginRiskLevel} from '@/lib/estimation-new/shared/margins';
import {
  findDuplicateBankReference,
  getDisplayPrimaryRef,
  shouldShowOrderNumber,
} from '@/lib/estimation-new/shared/orderRules';
import {formatProofFileSize, isImageProofMime} from '@/lib/estimation-new/shared/paymentProof';
import {Modal} from './Modal';
import {SendEmailButton} from './SendEmailButton';
import {SectionHelpButton} from './HelpTooltip';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';

interface PaymentDrawerProps {
  estimation: Estimation | null;
  allEstimations?: Estimation[];
  customer: Customer | null;
  role: UserRole;
  settings: PixiaTechSettings;
  onClose: () => void;
  onUpdateConfig: (estimationId: string, config: PaymentConfig) => void;
  onSendPaymentRequest: (
    estimationId: string,
    kind: 'integral' | 'acompte' | 'solde',
    config: PaymentConfig,
  ) => void;
  onResendPaymentRequest: (estimationId: string, requestId: string) => void;
  onExtendValidity: (estimationId: string, days: number) => void;
  onResetValidity?: (estimationId: string) => void;
  onRecordManualPayment?: (
    estimationId: string,
    amountTTC: number,
    reference: string,
    receiptPhoto?: PaymentReceiptPhoto,
  ) => Promise<boolean | void> | boolean | void;
  onPrintInvoice: (estimation: Estimation, invoice: Invoice) => void;
  onCopyLink: (url: string, label: string) => void;
  onRequestRiskApproval?: (
    estimationId: string,
    area: 'acompte' | 'remise' | 'les_deux',
    riskLevel: 'orange' | 'red',
    note?: string,
    depositMeta?: {depositMode: 'percent' | 'amount'; depositValue: number},
  ) => void;
  onAdminApproveRisk?: (
    estimation: Estimation,
    decision: 'approved' | 'rejected',
    comment: string,
    depositMeta?: {depositMode: 'percent' | 'amount'; depositValue: number},
  ) => void;
  onRiskLevelObserved?: (estimationId: string, level: MarginRiskLevel) => void;
}

export function PaymentDrawer({
  estimation,
  allEstimations = [],
  customer,
  role,
  settings,
  onClose,
  onUpdateConfig,
  onSendPaymentRequest,
  onResendPaymentRequest,
  onExtendValidity,
  onResetValidity,
  onRecordManualPayment,
  onPrintInvoice,
  onCopyLink,
  onRequestRiskApproval,
  onAdminApproveRisk,
  onRiskLevelObserved,
}: PaymentDrawerProps) {
  const [config, setConfig] = useState<PaymentConfig>(() =>
    estimation
      ? {...estimation.paymentConfig}
      : {
          planType: 'integral',
          depositMode: 'percent',
          depositValue: 30,
          balanceDue: 'avant_expedition',
        },
  );
  const [depositDraft, setDepositDraft] = useState(() =>
    String(estimation?.paymentConfig?.depositValue ?? 30),
  );
  const [manualOpen, setManualOpen] = useState(false);
  const [manualAmount, setManualAmount] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [manualReceipt, setManualReceipt] = useState<PaymentReceiptPhoto | null>(null);
  const [manualReceiptError, setManualReceiptError] = useState('');
  const [receiptPreview, setReceiptPreview] = useState<PaymentReceiptPhoto | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [depositRisk, setDepositRisk] = useState<MarginRiskLevel>('none');
  const [depositRiskMessage, setDepositRiskMessage] = useState('');
  const [orangeConfirmed, setOrangeConfirmed] = useState(false);
  const [approvalRequestNote, setApprovalRequestNote] = useState('');
  const [adminDecisionNote, setAdminDecisionNote] = useState('');

  const savedPlanType = estimation?.paymentConfig?.planType;
  const savedDepositMode = estimation?.paymentConfig?.depositMode;
  const savedDepositValue = estimation?.paymentConfig?.depositValue;
  const savedBalanceDue = estimation?.paymentConfig?.balanceDue;

  useEffect(() => {
    if (
      !estimation ||
      !savedPlanType ||
      !savedDepositMode ||
      savedDepositValue === undefined ||
      !savedBalanceDue
    ) {
      return;
    }
    setConfig({
      planType: savedPlanType,
      depositMode: savedDepositMode,
      depositValue: savedDepositValue,
      balanceDue: savedBalanceDue,
    });
    setDepositDraft(String(savedDepositValue));
    setManualOpen(false);
    setManualAmount('');
    setManualRef('');
    setManualReceipt(null);
    setManualReceiptError('');
    setApprovalRequestNote('');
    setAdminDecisionNote('');
    // Sync strictly when the estimation or one of its saved payment fields changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimation?.id, savedPlanType, savedDepositMode, savedDepositValue, savedBalanceDue]);

  const baseTotalTTC = useMemo(() => {
    if (!estimation) return 0;
    return roundMoney(computeTotals(estimation).totalTTC);
  }, [estimation]);

  const maxDeposit =
    config.depositMode === 'percent' ? 99 : Math.max(1, roundMoney(baseTotalTTC));
  const depositStep = config.depositMode === 'percent' ? 1 : 10;

  const parseDraftNumber = (raw: string): number | null => {
    const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned || cleaned === '.') return null;
    const parsed = Number.parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const approval = estimation?.adminApproval;
  const rejectedFloorForMode =
    role === 'commercial' &&
    approval?.status === 'rejected' &&
    approval.rejectedDepositMode === config.depositMode &&
    typeof approval.rejectedDepositValue === 'number' &&
    approval.rejectedDepositValue > 0
      ? approval.rejectedDepositValue
      : null;

  const minDepositForRole = (mode: 'percent' | 'amount'): number => {
    if (
      role === 'commercial' &&
      approval?.status === 'rejected' &&
      approval.rejectedDepositMode === mode &&
      typeof approval.rejectedDepositValue === 'number' &&
      approval.rejectedDepositValue > 0
    ) {
      return Math.max(1, approval.rejectedDepositValue);
    }
    return 1;
  };

  const clampDeposit = (raw: number, mode: 'percent' | 'amount'): number => {
    const upper = mode === 'percent' ? 99 : Math.max(1, roundMoney(baseTotalTTC));
    const lower = Math.min(upper, minDepositForRole(mode));
    const clamped = Math.min(upper, Math.max(lower, raw));
    return mode === 'percent' ? Math.round(clamped) : roundMoney(clamped);
  };

  const parsedDraft = parseDraftNumber(depositDraft);
  const liveDepositValue =
    parsedDraft !== null && parsedDraft > 0
      ? clampDeposit(parsedDraft, config.depositMode)
      : config.depositValue;

  const previewSummary = useMemo(() => {
    if (!estimation) return null;
    return computePaymentSummary(
      {...estimation, paymentConfig: {...config, depositValue: liveDepositValue}},
      settings.requireFullPaymentBeforeShipment,
    );
  }, [estimation, config, liveDepositValue, settings.requireFullPaymentBeforeShipment]);

  // Real-time zero-leak server risk check (works in both percent and fixed amount modes).
  useEffect(() => {
    if (!estimation || (role !== 'admin' && role !== 'commercial')) {
      setDepositRisk('none');
      setDepositRiskMessage('');
      return;
    }
    if (config.planType !== 'acompte') {
      setDepositRisk('none');
      setDepositRiskMessage('');
      setOrangeConfirmed(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkOrderRiskOnServer({
        orderId: estimation.id,
        products: estimation.products.map((l) => ({
          quantity: l.quantity,
          salePriceHT: l.salePriceHT,
          purchasePriceHT: role === 'admin' ? l.purchasePriceHT : undefined,
          discountPercent: l.discountPercent,
        })),
        globalDiscountType: estimation.globalDiscountType,
        globalDiscountValue: estimation.globalDiscountValue,
        shippingFeeHT: estimation.shippingFeeHT,
        installationFeeHT: estimation.installationFeeHT,
        vatRate: estimation.vatRate,
        planType: config.planType,
        depositMode: config.depositMode,
        depositValue: liveDepositValue,
      }).then((res) => {
        if (cancelled || !res) return;
        setDepositRisk(res.depositRisk);
        setDepositRiskMessage(res.depositMessage);
        if (res.depositRisk !== 'orange') setOrangeConfirmed(false);
        onRiskLevelObserved?.(estimation.id, res.overallRisk);
      });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    estimation,
    role,
    config.planType,
    config.depositMode,
    liveDepositValue,
    onRiskLevelObserved,
  ]);

  if (!estimation || !previewSummary) return null;

  const invoicesList = Array.isArray(estimation.invoices) ? estimation.invoices : [];
  const paymentsList = Array.isArray(estimation.payments) ? estimation.payments : [];
  const paymentRequestsList = Array.isArray(estimation.paymentRequests)
    ? estimation.paymentRequests
    : [];

  const editable = canManagePayments(role) && !estimation.isLocked && estimation.status !== 'corbeille';
  const isConfigLocked = previewSummary.hasAnyPayment || !editable;
  const declaredRequest = paymentRequestsList.find((r) => r.status === 'declare');
  const pendingRequest = paymentRequestsList.find((r) => r.status === 'en_attente');
  const latestFailedRequest = paymentRequestsList.find((r) => r.status === 'echec');
  const latestFailedTx = paymentsList.find((t) => t.kind === 'echec');
  const nowMs = Date.now();
  const validity = formatValidityCountdown(estimation.expiresAt, nowMs);
  const canResetValidity =
    Boolean(onResetValidity) &&
    isValidityModified(
      estimation.expiresAt,
      estimation.createdAt,
      settings.defaultValidityDays,
      nowMs,
    );
  const paidPercent =
    previewSummary.totalTTC > 0
      ? Math.min(100, Math.round((previewSummary.netPaidTTC / previewSummary.totalTTC) * 100))
      : 0;

  const nextRequestKind: 'integral' | 'acompte' | 'solde' | null = previewSummary.isFullyPaid
    ? null
    : config.planType === 'acompte'
      ? previewSummary.isDepositSettled || previewSummary.netPaidTTC > 0.01
        ? 'solde'
        : 'acompte'
      : 'integral';

  const nextRequestAmount =
    nextRequestKind === 'acompte'
      ? previewSummary.depositTTC
      : nextRequestKind === 'solde'
        ? previewSummary.remainingTTC
        : previewSummary.totalTTC;

  const canReuseFailedInvoice = Boolean(
    latestFailedRequest &&
      nextRequestKind &&
      latestFailedRequest.kind === nextRequestKind &&
      Math.abs(latestFailedRequest.amountTTC - nextRequestAmount) <= 0.01,
  );

  const depositRefToTTC = (mode?: 'percent' | 'amount', value?: number): number | null => {
    if (!mode || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
    return mode === 'percent'
      ? roundMoney(previewSummary.totalTTC * (value / 100))
      : roundMoney(value);
  };
  const isAcompteStep = config.planType === 'acompte' && nextRequestKind === 'acompte';
  const approvedRefTTC = depositRefToTTC(
    approval?.requestedDepositMode,
    approval?.requestedDepositValue,
  );
  const rejectedRefTTC = depositRefToTTC(
    approval?.rejectedDepositMode ?? approval?.requestedDepositMode,
    approval?.rejectedDepositValue ?? approval?.requestedDepositValue,
  );
  const isDepositApproved =
    approval?.status === 'approved' &&
    (approvedRefTTC === null || previewSummary.depositTTC >= approvedRefTTC - 0.05);
  const isDepositRejectedFloor =
    approval?.status === 'rejected' &&
    (rejectedRefTTC === null || previewSummary.depositTTC <= rejectedRefTTC + 0.05);
  const requiresDepositAdminApproval =
    isAcompteStep && depositRisk === 'red' && !isDepositApproved;
  const formatDepositSpec = (mode?: 'percent' | 'amount', value?: number): string | null => {
    if (!mode || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
    return mode === 'percent' ? `${value} %` : `${formatCurrency(value)} TTC`;
  };

  const handleCopy = (id: string, url: string, label: string) => {
    onCopyLink(url, label);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const isSameConfig = (a: PaymentConfig, b: PaymentConfig) =>
    a.planType === b.planType &&
    a.depositMode === b.depositMode &&
    a.depositValue === b.depositValue &&
    a.balanceDue === b.balanceDue;

  const commitConfig = (next: PaymentConfig) => {
    const normalized: PaymentConfig = {
      ...next,
      depositValue: clampDeposit(next.depositValue, next.depositMode),
    };
    setConfig(normalized);
    setDepositDraft(String(normalized.depositValue));
    if (!isConfigLocked && !isSameConfig(normalized, estimation.paymentConfig)) {
      onUpdateConfig(estimation.id, normalized);
    }
  };

  const handleConfigPatch = (patch: Partial<PaymentConfig>) => {
    commitConfig({...config, ...patch});
  };

  const stepDeposit = (delta: number) => {
    if (isConfigLocked) return;
    const base = parsedDraft !== null ? parsedDraft : config.depositValue;
    const nextValue = clampDeposit(base + delta, config.depositMode);
    commitConfig({...config, depositValue: nextValue});
  };

  const commitDepositDraft = (): PaymentConfig => {
    if (parsedDraft === null) {
      setDepositDraft(String(config.depositValue));
      return config;
    }
    const nextValue = clampDeposit(parsedDraft, config.depositMode);
    const next: PaymentConfig = {...config, depositValue: nextValue};
    commitConfig(next);
    return next;
  };

  const handleDrawerClose = () => {
    if (!isConfigLocked && config.planType === 'acompte') {
      commitDepositDraft();
    }
    onClose();
  };

  const parsedManualAmount = roundMoney(
    Number.parseFloat(manualAmount.replace(/\s+/g, '').replace(',', '.')),
  );
  const isManualAmountValid =
    Number.isFinite(parsedManualAmount) &&
    parsedManualAmount > 0.01 &&
    parsedManualAmount <= previewSummary.remainingTTC + 0.01;
  const isManualRefValid = manualRef.trim().length > 0;
  const duplicateBankMatch = manualRef.trim()
    ? findDuplicateBankReference(estimation.id, manualRef, allEstimations)
    : null;
  const canSubmitManualPayment =
    isManualAmountValid && isManualRefValid && !duplicateBankMatch;

  const handleReceiptFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setManualReceiptError('Veuillez sélectionner une image (JPG, PNG, WebP…).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setManualReceiptError('Image trop volumineuse (max 4 Mo).');
      return;
    }
    setManualReceiptError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setManualReceipt({
          url: reader.result,
          fileName: file.name || 'justificatif-virement.jpg',
          uploadedAt: new Date().toISOString(),
        });
      }
    };
    reader.onerror = () => {
      setManualReceiptError('Impossible de lire ce fichier.');
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmManualPayment = async () => {
    if (!onRecordManualPayment || !canSubmitManualPayment) return;
    const result = await onRecordManualPayment(
      estimation.id,
      Math.min(parsedManualAmount, previewSummary.remainingTTC),
      manualRef.trim(),
      manualReceipt ?? undefined,
    );
    if (result === false) return;
    setManualOpen(false);
    setManualAmount('');
    setManualRef('');
    setManualReceipt(null);
    setManualReceiptError('');
  };

  const showCmdRef = shouldShowOrderNumber(estimation.status) && Boolean(estimation.orderNumber);
  const displayRef = getDisplayPrimaryRef(estimation);

  return (
    <SlideOver
      open={Boolean(estimation)}
      onClose={handleDrawerClose}
      size="lg"
      title={`Facturation & paiement · ${displayRef}`}
      headerExtra={<SectionHelpButton helpKey="payment.main" />}
      subtitle={
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className={`font-medium ${PAYMENT_STATUS_TEXT_CLASSES[previewSummary.derivedStatus]}`}>
            {PAYMENT_STATUS_LABELS[previewSummary.derivedStatus]}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <UserAvatar
              name={estimation.client.company || estimation.client.name}
              src={customer?.avatarUrl}
              customerId={estimation.customerId}
              size="xs"
            />
            <span>{estimation.client.company || estimation.client.name}</span>
          </span>
          {customer && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={
                  customer.accessStatus === 'active'
                    ? 'text-emerald-700 dark:text-[#4fdc9f]'
                    : customer.accessStatus === 'disabled'
                      ? 'text-rose-700 dark:text-[#ff7a8a]'
                      : 'text-amber-700 dark:text-[#f3ad66]'
                }
              >
                {CUSTOMER_ACCESS_LABELS[customer.accessStatus]}
              </span>
            </>
          )}
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--muted)]">
            {settings.activateAccountOnDeposit
              ? 'Le compte client s’active dès le premier paiement confirmé.'
              : 'Le compte client s’active après règlement intégral.'}
          </span>
          <button
            type="button"
            onClick={handleDrawerClose}
            className="obs-btn rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0"
          >
            Fermer
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Financial summary (single elevation, hairline dividers) */}
        <section className="space-y-3">
          <div className="grid grid-cols-3 gap-4 border-b border-[var(--line)] pb-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Total TTC
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--ink)]">
                {formatCurrency(previewSummary.totalTTC)}
              </p>
              <p className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                {formatCurrency(previewSummary.totalHT)} HT
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Encaissé net
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-[#4fdc9f]">
                {formatCurrency(previewSummary.netPaidTTC)}
              </p>
              <p className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                {paidPercent} % réglé
                {previewSummary.refundedTTC > 0 && ` · ${formatCurrency(previewSummary.refundedTTC)} remb.`}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Reste à payer
              </p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  previewSummary.remainingTTC > 0.01
                    ? 'text-[var(--ink)]'
                    : 'text-emerald-700 dark:text-[#4fdc9f]'
                }`}
              >
                {formatCurrency(previewSummary.remainingTTC)}
              </p>
              {showCmdRef && (
                <p className="font-mono text-[11px] text-[var(--muted)]">{estimation.orderNumber}</p>
              )}
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-[#4fdc9f]"
              style={{width: `${paidPercent}%`}}
            />
          </div>

          {!showCmdRef && validity && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span
                className={
                  validity.tone === 'expired'
                    ? 'font-medium text-rose-700 dark:text-[#ff7a8a]'
                    : validity.tone === 'soon'
                      ? 'font-medium text-amber-700 dark:text-[#f3ad66]'
                      : 'text-[var(--muted)]'
                }
              >
                Validité de l’estimation : {validity.label} (échéance le{' '}
                {formatDateLongFr(estimation.expiresAt.slice(0, 10))})
              </span>
              {editable && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onExtendValidity(estimation.id, 15)}
                    className="obs-btn rounded-full px-2.5 py-1 text-[11px] font-medium"
                  >
                    <CalendarPlus className="h-3 w-3" />
                    +15 j
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtendValidity(estimation.id, 30)}
                    className="obs-btn rounded-full px-2.5 py-1 text-[11px] font-medium"
                  >
                    +30 j
                  </button>
                  {canResetValidity && onResetValidity && (
                    <button
                      type="button"
                      onClick={() => onResetValidity(estimation.id)}
                      title={`Remettre la validité par défaut (${settings.defaultValidityDays} j)`}
                      className="obs-btn rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Réinitialiser
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Payment configuration */}
        <section className="space-y-3 border-t border-[var(--line)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
              Modalités de règlement
            </h3>
            {isConfigLocked && previewSummary.hasAnyPayment && (
              <span className="text-[11px] text-[var(--muted)]">
                Verrouillé après premier encaissement
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="obs-well inline-flex shrink-0 rounded-full p-1">
              <button
                type="button"
                disabled={isConfigLocked}
                onClick={() => handleConfigPatch({planType: 'integral'})}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                  config.planType === 'integral'
                    ? 'obs-thumb text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Paiement intégral (100 %)
              </button>
              <button
                type="button"
                disabled={isConfigLocked}
                onClick={() => handleConfigPatch({planType: 'acompte'})}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                  config.planType === 'acompte'
                    ? 'obs-thumb text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Acompte + solde
              </button>
            </div>

            {config.planType === 'acompte' && (depositRisk !== 'none' || isDepositRejectedFloor) && (
              <div
                role="status"
                aria-live="polite"
                className={`inline-flex min-w-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
                  isDepositApproved
                    ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-800 dark:border-[#4fdc9f]/45 dark:bg-[#4fdc9f]/15 dark:text-[#4fdc9f]'
                    : depositRisk === 'red' || isDepositRejectedFloor
                      ? 'border-rose-600/45 bg-rose-500/12 text-rose-800 dark:border-[#ff7a8a]/50 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc]'
                      : 'border-amber-500/45 bg-amber-500/12 text-amber-900 dark:border-[#f3ad66]/50 dark:bg-[#f3ad66]/15 dark:text-[#f7c894]'
                }`}
              >
                {isDepositApproved ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isDepositApproved
                    ? 'Acompte validé par l’administrateur.'
                    : isDepositRejectedFloor
                      ? 'Acompte refusé par l’administrateur : il faut augmenter le taux ou le montant.'
                      : depositRiskMessage}
                </span>
              </div>
            )}
          </div>

          {config.planType === 'acompte' && (
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Type d’acompte
                </label>
                <select
                  disabled={isConfigLocked}
                  value={config.depositMode}
                  onChange={(e) =>
                    handleConfigPatch({
                      depositMode: e.target.value as 'percent' | 'amount',
                      depositValue:
                        e.target.value === 'percent'
                          ? settings.defaultDepositPercent
                          : roundMoney(previewSummary.totalTTC * 0.3),
                    })
                  }
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="percent">Pourcentage (%)</option>
                  <option value="amount">Montant fixe (€ TTC)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="payment-deposit-value"
                  className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                >
                  {config.depositMode === 'percent' ? 'Taux (%)' : 'Montant (€ TTC)'}
                </label>
                <div className="obs-input flex items-center overflow-hidden rounded-xl focus-within:border-[rgba(37,99,235,0.6)] focus-within:shadow-[0_0_0_3px_rgba(37,99,235,0.14)] dark:focus-within:border-[rgba(132,169,255,0.55)] dark:focus-within:shadow-[0_0_0_3px_rgba(132,169,255,0.14)]">
                  <button
                    type="button"
                    disabled={
                      isConfigLocked ||
                      liveDepositValue <= (rejectedFloorForMode !== null ? rejectedFloorForMode : 1)
                    }
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => stepDeposit(-depositStep)}
                    aria-label={
                      config.depositMode === 'percent'
                        ? 'Diminuer le taux d’acompte'
                        : 'Diminuer le montant d’acompte'
                    }
                    className="inline-flex h-[34px] w-8 shrink-0 items-center justify-center border-r border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <input
                    id="payment-deposit-value"
                    type="text"
                    inputMode={config.depositMode === 'percent' ? 'numeric' : 'decimal'}
                    disabled={isConfigLocked}
                    value={depositDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const pattern =
                        config.depositMode === 'percent' ? /^\d*$/ : /^\d*[.,]?\d{0,2}$/;
                      if (pattern.test(raw)) {
                        setDepositDraft(raw);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        stepDeposit(depositStep);
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        stepDeposit(-depositStep);
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        commitDepositDraft();
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={commitDepositDraft}
                    aria-valuemin={1}
                    aria-valuemax={maxDeposit}
                    aria-valuenow={liveDepositValue}
                    className="min-w-0 flex-1 bg-transparent px-2 py-2 text-center font-mono text-xs text-[var(--ink)] tabular-nums focus:outline-none disabled:cursor-default"
                  />
                  <button
                    type="button"
                    disabled={isConfigLocked || liveDepositValue >= maxDeposit}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => stepDeposit(depositStep)}
                    aria-label={
                      config.depositMode === 'percent'
                        ? 'Augmenter le taux d’acompte'
                        : 'Augmenter le montant d’acompte'
                    }
                    className="inline-flex h-[34px] w-8 shrink-0 items-center justify-center border-l border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Échéance du solde
                </label>
                <select
                  disabled={isConfigLocked}
                  value={config.balanceDue}
                  onChange={(e) =>
                    handleConfigPatch({
                      balanceDue: e.target.value as 'avant_expedition' | 'a_la_livraison',
                    })
                  }
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="avant_expedition">Avant expédition client</option>
                  <option value="a_la_livraison">À la livraison</option>
                </select>
              </div>
            </div>
          )}

          {config.planType === 'acompte' && (
            <p className="text-xs text-[var(--muted)]">
              Acompte :{' '}
              <span className="font-mono font-medium text-[var(--ink)]">
                {formatCurrency(previewSummary.depositTTC)}
              </span>{' '}
              · Solde :{' '}
              <span className="font-mono font-medium text-[var(--ink)]">
                {formatCurrency(previewSummary.balanceTargetTTC)}
              </span>{' '}
              (factures d’acompte et de solde émises séparément, sans double facturation).
            </p>
          )}
        </section>

        {/* Send / Resend primary action */}
        <section className="space-y-3 border-t border-[var(--line)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                Envoi de la facture et du lien sécurisé
              </h3>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Destinataire : <span className="text-[var(--ink-soft)]">{estimation.client.email}</span>
              </p>
            </div>
            {editable &&
              nextRequestKind &&
              !pendingRequest &&
              !requiresDepositAdminApproval && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {role === 'commercial' &&
                    isAcompteStep &&
                    depositRisk === 'orange' && (
                      <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:border-[#f3ad66]/45 dark:bg-[#f3ad66]/12 dark:text-[#f7c894]">
                        <input
                          type="checkbox"
                          checked={orangeConfirmed}
                          onChange={(e) => setOrangeConfirmed(e.target.checked)}
                          className="accent-amber-600"
                        />
                        Je confirme ce taux
                      </label>
                    )}
                  {onRecordManualPayment && previewSummary.derivedStatus !== 'echec' && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualAmount(String(nextRequestAmount));
                        setManualOpen((prev) => !prev);
                      }}
                      className="obs-btn h-10 rounded-full px-3.5 text-xs font-medium whitespace-nowrap"
                    >
                      <Landmark className="h-3.5 w-3.5" />
                      Virement reçu
                    </button>
                  )}
                  <SendEmailButton
                    size="md"
                    tone="emerald"
                    disabled={
                      nextRequestAmount <= 0.01 ||
                      (role === 'commercial' &&
                        isAcompteStep &&
                        depositRisk === 'orange' &&
                        !orangeConfirmed)
                    }
                    label={
                      nextRequestKind === 'acompte'
                        ? `Envoyer l’acompte (${formatCurrency(nextRequestAmount)})`
                        : nextRequestKind === 'solde'
                          ? `Demander le solde (${formatCurrency(nextRequestAmount)})`
                          : `Envoyer le paiement (${formatCurrency(nextRequestAmount)})`
                    }
                    doneLabel="E-mail envoyé !"
                    email={estimation.client.email}
                    doneHint="Facture et lien transmis"
                    triggerDelayMs={2200}
                    onSend={() => {
                      const resolved =
                        config.planType === 'acompte' ? commitDepositDraft() : config;
                      onSendPaymentRequest(estimation.id, nextRequestKind, resolved);
                    }}
                  />
                </div>
              )}
          </div>

          {/* Green banner showing admin approval message when approved */}
          {isAcompteStep && isDepositApproved && approval && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:border-[#4fdc9f]/40 dark:bg-[#4fdc9f]/10 dark:text-[#4fdc9f]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-semibold">
                    Validation administrateur accordée
                    {approval.decidedBy ? ` · par ${approval.decidedBy}` : ''}
                    {approval.decidedAt ? ` le ${formatDateTime(approval.decidedAt)}` : ''}
                  </p>
                  {approval.comment && (
                    <p className="leading-relaxed text-emerald-900 dark:text-emerald-100">
                      « {approval.comment} »
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Blocked low-deposit slot: replaces Virement reçu & Envoyer l’acompte until validated */}
          {editable && nextRequestKind && !pendingRequest && requiresDepositAdminApproval && (
            <div className="space-y-3 rounded-xl border border-rose-600/45 bg-rose-500/[0.08] p-3.5 text-xs dark:border-[#ff7a8a]/45 dark:bg-[#ff7a8a]/[0.09]">
              {approval?.status === 'pending' ? (
                <>
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-[#ffb3bc]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                        {role === 'admin'
                          ? 'Validation administrateur requise'
                          : 'Demande en attente de validation administrateur'}
                      </p>
                      <p className="text-[11.5px] leading-relaxed text-rose-900/90 dark:text-[#ffb3bc]">
                        {approval.requestedBy ? `Demandé par ${approval.requestedBy}` : 'Demande transmise'}
                        {approval.requestedAt ? ` le ${formatDateTime(approval.requestedAt)}` : ''}
                        {formatDepositSpec(
                          approval.requestedDepositMode,
                          approval.requestedDepositValue,
                        )
                          ? ` · Acompte demandé : ${formatDepositSpec(
                              approval.requestedDepositMode,
                              approval.requestedDepositValue,
                            )}`
                          : ''}
                        . L’envoi au client et le virement reçu restent bloqués jusqu’à décision.
                      </p>
                      {approval.requestNote && (
                        <p className="rounded-lg border border-rose-500/25 bg-white/50 px-2.5 py-1.5 text-[11.5px] text-rose-950 dark:bg-black/25 dark:text-rose-100">
                          Justification du commercial : « {approval.requestNote} »
                        </p>
                      )}
                    </div>
                  </div>
                  {role === 'admin' && onAdminApproveRisk && (
                    <div className="space-y-2 border-t border-rose-500/25 pt-2.5">
                      <textarea
                        rows={2}
                        value={adminDecisionNote}
                        onChange={(e) => setAdminDecisionNote(e.target.value)}
                        placeholder="Message pour le commercial (optionnel) : motif d’acceptation ou de refus…"
                        className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = commitDepositDraft();
                            onUpdateConfig(estimation.id, resolved);
                            onAdminApproveRisk(
                              estimation,
                              'rejected',
                              adminDecisionNote.trim(),
                              {depositMode: resolved.depositMode, depositValue: resolved.depositValue},
                            );
                            setAdminDecisionNote('');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-600/50 bg-rose-500/15 px-4 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-500/25 dark:border-[#ff7a8a]/50 dark:text-[#ffd1d7]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Refuser
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = commitDepositDraft();
                            onUpdateConfig(estimation.id, resolved);
                            onAdminApproveRisk(
                              estimation,
                              'approved',
                              adminDecisionNote.trim(),
                              {depositMode: resolved.depositMode, depositValue: resolved.depositValue},
                            );
                            setAdminDecisionNote('');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Valider
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : approval?.status === 'rejected' && isDepositRejectedFloor ? (
                <>
                  <div className="flex items-start gap-2.5">
                    <XCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-[#ff7a8a]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                        Demande refusée par l’administrateur
                        {approval.decidedBy ? ` · ${approval.decidedBy}` : ''}
                        {approval.decidedAt ? ` le ${formatDateTime(approval.decidedAt)}` : ''}
                      </p>
                      <p className="rounded-lg border border-rose-600/35 bg-rose-500/12 px-2.5 py-2 text-[12px] font-medium text-rose-950 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/15 dark:text-[#ffe4e8]">
                        {approval.comment
                          ? `Message de l’administrateur : « ${approval.comment} »`
                          : 'L’administrateur a refusé cet acompte.'}
                      </p>
                      <p className="text-[11px] leading-relaxed text-rose-900/90 dark:text-[#ffb3bc]">
                        {role === 'admin'
                          ? 'L’envoi et le virement reçu restent bloqués tant que vous n’avez pas validé cet acompte ou qu’il n’a pas été augmenté.'
                          : 'Vous ne pouvez pas descendre plus bas. Augmentez l’acompte (ou passez en paiement intégral) pour pouvoir envoyer le devis et enregistrer un paiement.'}
                      </p>
                    </div>
                  </div>
                  {role === 'admin' && onAdminApproveRisk && (
                    <div className="space-y-2 border-t border-rose-500/25 pt-2.5">
                      <textarea
                        rows={2}
                        value={adminDecisionNote}
                        onChange={(e) => setAdminDecisionNote(e.target.value)}
                        placeholder="Nouveau message pour le commercial (optionnel)…"
                        className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = commitDepositDraft();
                            onUpdateConfig(estimation.id, resolved);
                            onAdminApproveRisk(
                              estimation,
                              'approved',
                              adminDecisionNote.trim(),
                              {depositMode: resolved.depositMode, depositValue: resolved.depositValue},
                            );
                            setAdminDecisionNote('');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Valider finalement cet acompte
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {approval?.status === 'rejected' && approval.comment && (
                    <div className="rounded-lg border border-rose-600/35 bg-rose-500/12 px-2.5 py-2 text-[11.5px] font-medium text-rose-950 dark:border-[#ff7a8a]/40 dark:bg-[#ff7a8a]/15 dark:text-[#ffe4e8]">
                      Refus précédent ({approval.decidedBy || 'Admin'}) : « {approval.comment} »
                    </div>
                  )}
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-[#ffb3bc]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                        Validation administrateur obligatoire
                      </p>
                      <p className="text-[11.5px] leading-relaxed text-rose-900/90 dark:text-[#ffb3bc]">
                        Impossible d’envoyer la facture au client ou d’enregistrer un virement tant que cet acompte trop bas n’est pas validé par un administrateur.
                      </p>
                    </div>
                  </div>
                  {role === 'admin' && onAdminApproveRisk ? (
                    <div className="space-y-2 border-t border-rose-500/25 pt-2.5">
                      <textarea
                        rows={2}
                        value={adminDecisionNote}
                        onChange={(e) => setAdminDecisionNote(e.target.value)}
                        placeholder="Message pour le commercial (optionnel) : pourquoi vous acceptez ou refusez…"
                        className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = commitDepositDraft();
                            onUpdateConfig(estimation.id, resolved);
                            onAdminApproveRisk(
                              estimation,
                              'rejected',
                              adminDecisionNote.trim(),
                              {depositMode: resolved.depositMode, depositValue: resolved.depositValue},
                            );
                            setAdminDecisionNote('');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-600/50 bg-rose-500/15 px-4 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-500/25 dark:border-[#ff7a8a]/50 dark:text-[#ffd1d7]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Refuser
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = commitDepositDraft();
                            onUpdateConfig(estimation.id, resolved);
                            onAdminApproveRisk(
                              estimation,
                              'approved',
                              adminDecisionNote.trim(),
                              {depositMode: resolved.depositMode, depositValue: resolved.depositValue},
                            );
                            setAdminDecisionNote('');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Valider cet acompte
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 border-t border-rose-500/25 pt-2.5">
                      <textarea
                        rows={2}
                        value={approvalRequestNote}
                        onChange={(e) => setApprovalRequestNote(e.target.value)}
                        placeholder="Justification pour l’administrateur (optionnel) : ex. le client s’engage sur 1 an…"
                        className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            const resolved = commitDepositDraft();
                            onUpdateConfig(estimation.id, resolved);
                            onRequestRiskApproval?.(
                              estimation.id,
                              'acompte',
                              'red',
                              approvalRequestNote.trim() || undefined,
                              {depositMode: resolved.depositMode, depositValue: resolved.depositValue},
                            );
                            setApprovalRequestNote('');
                          }}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-rose-600/45 bg-rose-500/18 px-4 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-500/28 dark:border-[#ff7a8a]/50 dark:bg-[#ff7a8a]/20 dark:text-[#ffd1d7] whitespace-nowrap"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          Demander la validation d’un administrateur
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {!pendingRequest && previewSummary.derivedStatus === 'echec' && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-3.5 text-xs dark:border-[#ff7a8a]/30 dark:bg-[#ff7a8a]/[0.07]">
              <div className="flex items-start gap-2.5">
                <XCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-[#ff7a8a]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <p className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                      Échec du paiement
                      {latestFailedRequest ? ` · ${latestFailedRequest.invoiceNumber}` : ''}
                    </p>
                    <p className="mt-0.5 leading-relaxed text-rose-900/85 dark:text-[#ffb3bc]/90">
                      {latestFailedTx?.note ||
                        'La tentative n’a pas abouti (plafond carte, 3D Secure annulé ou fonds insuffisants).'}{' '}
                      {customer?.accessStatus === 'active'
                        ? 'Aucun encaissement n’a été validé.'
                        : 'Le compte client reste provisoire.'}
                    </p>
                  </div>
                  {editable && !requiresDepositAdminApproval && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {nextRequestKind && (
                        <SendEmailButton
                          size="sm"
                          tone="amber"
                          disabled={nextRequestAmount <= 0.01}
                          label={
                            canReuseFailedInvoice
                              ? 'Renvoyer un lien (même facture)'
                              : 'Envoyer le nouveau lien'
                          }
                          doneLabel="Lien renvoyé !"
                          email={estimation.client.email}
                          doneHint="Nouveau message transmis"
                          triggerDelayMs={2200}
                          onSend={() => {
                            const resolved =
                              config.planType === 'acompte' ? commitDepositDraft() : config;
                            onSendPaymentRequest(estimation.id, nextRequestKind, resolved);
                          }}
                        />
                      )}
                      {!isConfigLocked && config.planType === 'integral' && (
                        <button
                          type="button"
                          onClick={() => handleConfigPatch({planType: 'acompte'})}
                          className="obs-btn rounded-full px-3 py-1.5 text-[11px] font-medium"
                        >
                          <CreditCard className="h-3 w-3" />
                          Proposer un acompte
                        </button>
                      )}
                      {onRecordManualPayment && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualAmount(String(nextRequestAmount));
                            setManualOpen(true);
                          }}
                          className="obs-btn rounded-full px-3 py-1.5 text-[11px] font-medium"
                        >
                          <Landmark className="h-3 w-3" />
                          Enregistrer un virement
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {declaredRequest && !previewSummary.isFullyPaid && (
            <div className="rounded-xl border border-violet-500/35 bg-violet-500/[0.08] p-3.5 text-xs dark:border-[#c59bff]/40 dark:bg-[#c59bff]/10">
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
                {editable && onRecordManualPayment && !requiresDepositAdminApproval && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualAmount(
                        String(
                          declaredRequest.amountTTC > 0
                            ? Math.min(declaredRequest.amountTTC, previewSummary.remainingTTC)
                            : previewSummary.remainingTTC,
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

              {declaredRequest.declaredProof && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-violet-500/25 bg-white/60 p-2.5 dark:border-[#c59bff]/25 dark:bg-black/25">
                  <button
                    type="button"
                    onClick={() =>
                      setReceiptPreview({
                        url: declaredRequest.declaredProof!.dataUrl,
                        fileName: declaredRequest.declaredProof!.fileName,
                        uploadedAt: declaredRequest.declaredProof!.uploadedAt,
                      })
                    }
                    className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-violet-500/30 bg-black/5 transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    title="Agrandir le justificatif"
                  >
                    {isImageProofMime(declaredRequest.declaredProof.mimeType) ? (
                      <img
                        src={declaredRequest.declaredProof.dataUrl}
                        alt={declaredRequest.declaredProof.fileName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-violet-500/15 text-violet-700 dark:text-[#e2cdff]">
                        <FileText className="h-5 w-5" aria-hidden="true" />
                        <span className="text-[9px] font-bold uppercase">PDF</span>
                      </span>
                    )}
                  </button>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate text-[11.5px] font-semibold text-violet-950 dark:text-[#f0e5ff]">
                      Justificatif joint · {declaredRequest.declaredProof.fileName}
                    </p>
                    <p className="text-[10.5px] text-violet-900/75 dark:text-[#d5b8ff]">
                      {formatProofFileSize(declaredRequest.declaredProof.sizeBytes)}
                      {declaredRequest.declaredProof.uploadedAt
                        ? ` · déposé le ${formatDateTime(declaredRequest.declaredProof.uploadedAt)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setReceiptPreview({
                          url: declaredRequest.declaredProof!.dataUrl,
                          fileName: declaredRequest.declaredProof!.fileName,
                          uploadedAt: declaredRequest.declaredProof!.uploadedAt,
                        })
                      }
                      className="obs-btn inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-medium"
                    >
                      Voir
                    </button>
                    <a
                      href={declaredRequest.declaredProof.dataUrl}
                      download={declaredRequest.declaredProof.fileName}
                      className="obs-btn inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-medium"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Télécharger
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {editable && manualOpen && onRecordManualPayment && !previewSummary.isFullyPaid && (
            <div className="space-y-3 rounded-xl border border-[var(--line-strong)] bg-slate-900/[0.02] p-3.5 text-xs dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[var(--ink)]">Valider un encaissement bancaire reçu</p>
                <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                  Reste : {formatCurrency(previewSummary.remainingTTC)}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="manual-wire-amount"
                    className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                  >
                    Montant encaissé (€ TTC)
                  </label>
                  <input
                    id="manual-wire-amount"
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
                  <label
                    htmlFor="manual-wire-ref"
                    className="mb-1 block text-[11px] font-medium text-[var(--muted)]"
                  >
                    Référence du reçu bancaire <span className="text-rose-500" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="manual-wire-ref"
                    type="text"
                    required
                    aria-invalid={Boolean(duplicateBankMatch) || undefined}
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    placeholder="Ex. VIR-SEPA-2026-8841"
                    className={`obs-input w-full rounded-xl px-3 py-2 text-xs ${
                      duplicateBankMatch
                        ? 'border-rose-500/80 ring-2 ring-rose-500/20 dark:border-[#ff7a8a]/80'
                        : ''
                    }`}
                  />
                  {duplicateBankMatch && (
                    <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-[#ff7a8a]">
                      Cette référence bancaire est déjà utilisée sur le dossier{' '}
                      <span className="font-mono font-semibold">{duplicateBankMatch.orderRef}</span>.
                    </p>
                  )}
                </div>
              </div>

              {/* Justificatif photo (optionnel — galerie ou appareil photo) */}
              <div className="space-y-2">
                <span className="block text-[11px] font-medium text-[var(--muted)]">
                  Photo du justificatif (optionnel)
                </span>
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleReceiptFileChange}
                  className="hidden"
                />
                {manualReceipt ? (
                  <div className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-2 dark:bg-white/[0.025]">
                    <button
                      type="button"
                      onClick={() => setReceiptPreview(manualReceipt)}
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--line)] bg-black/5 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      aria-label="Agrandir le justificatif"
                    >
                      <img
                        src={manualReceipt.url}
                        alt={manualReceipt.fileName}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] font-medium text-[var(--ink)]">
                        {manualReceipt.fileName}
                      </p>
                      <button
                        type="button"
                        onClick={() => receiptInputRef.current?.click()}
                        className="mt-0.5 text-[11px] text-[var(--accent)] hover:underline"
                      >
                        Remplacer la photo
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setManualReceipt(null)}
                      aria-label="Retirer le justificatif"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => receiptInputRef.current?.click()}
                    className="obs-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11.5px] font-medium"
                  >
                    <Camera className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    Ajouter une photo ou prendre un reçu
                  </button>
                )}
                {manualReceiptError && (
                  <p className="text-[11px] text-rose-600 dark:text-[#ff7a8a]">
                    {manualReceiptError}
                  </p>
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
                  onClick={() => void handleConfirmManualPayment()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirmer l’encaissement
                </button>
              </div>
            </div>
          )}

          {pendingRequest && (() => {
            const sendCount =
              pendingRequest.sendCount ??
              (pendingRequest.sendHistory?.length || (pendingRequest.lastResentAt ? 2 : 1));
            const lastAt = pendingRequest.lastResentAt || pendingRequest.sentAt;
            const lastBy =
              pendingRequest.lastResentByName ||
              pendingRequest.sentByName ||
              pendingRequest.sendHistory?.[0]?.sentByName;
            const sendHistory = Array.isArray(pendingRequest.sendHistory)
              ? pendingRequest.sendHistory
              : [];
            return (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5 text-xs dark:border-[#f3ad66]/25 dark:bg-[#f3ad66]/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[var(--ink)]">
                      Lien en attente · {pendingRequest.invoiceNumber} (
                      {formatCurrency(pendingRequest.amountTTC)})
                    </p>
                    <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/15 dark:text-[#f3ad66]">
                      {sendCount} {sendCount > 1 ? 'envois' : 'envoi'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[var(--muted)]">
                    Dernier envoi le {formatDateTime(lastAt)}
                    {lastBy ? ` par ${lastBy}` : ''} · valide jusqu’au{' '}
                    {formatDateLongFr(pendingRequest.expiresAt.slice(0, 10))}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(pendingRequest.id, pendingRequest.paymentUrl, 'Lien de paiement')
                    }
                    className="obs-btn h-10 rounded-full px-3.5 text-[11px] font-medium whitespace-nowrap"
                  >
                    {copiedId === pendingRequest.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-[#4fdc9f]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copier le lien
                  </button>
                  {editable && (
                    <SendEmailButton
                      size="sm"
                      tone="amber"
                      label="Renvoyer l’e-mail"
                      doneLabel="E-mail renvoyé !"
                      email={estimation.client.email}
                      doneHint={`Lien ${pendingRequest.invoiceNumber} transmis`}
                      triggerDelayMs={1650}
                      onSend={() => onResendPaymentRequest(estimation.id, pendingRequest.id)}
                    />
                  )}
                </div>
              </div>
              <p className="mt-2 truncate font-mono text-[11px] text-[var(--muted)]">
                {pendingRequest.paymentUrl}
              </p>
              {sendHistory.length > 0 && (
                <div className="mt-2.5 border-t border-amber-500/15 pt-2 dark:border-[#f3ad66]/15">
                  <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Historique des envois ({sendHistory.length})
                  </p>
                  <ul className="space-y-1 text-[11px] text-[var(--ink-soft)]">
                    {sendHistory.slice(0, 5).map((entry, idx) => (
                      <li key={`${entry.sentAt}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          #{sendHistory.length - idx} · Envoyé par{' '}
                          <strong className="font-semibold text-[var(--ink)]">{entry.sentByName}</strong>
                          {entry.sentTo ? ` (${entry.sentTo})` : ''}
                        </span>
                        <span className="font-mono text-[10.5px] text-[var(--muted)]">
                          {formatDateTime(entry.sentAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            );
          })()}

          {previewSummary.isFullyPaid && (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-[#4fdc9f]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Commande intégralement réglée ({formatCurrency(previewSummary.netPaidTTC)}).
            </div>
          )}
        </section>

        {/* Invoices ledger */}
        <section className="space-y-2.5 border-t border-[var(--line)] pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
            Factures & avoirs ({invoicesList.length})
          </h3>
          {invoicesList.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Aucune facture émise pour ce dossier.</p>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {invoicesList.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      <span className="font-mono font-semibold text-[var(--ink)]">{inv.number}</span>
                      <span className="text-[var(--muted)]">{INVOICE_TYPE_LABELS[inv.type]}</span>
                      <span
                        className={
                          inv.status === 'payee'
                            ? 'text-emerald-700 dark:text-[#4fdc9f]'
                            : inv.status === 'annulee' || inv.status === 'expiree'
                              ? 'text-[var(--muted)]'
                              : 'text-amber-700 dark:text-[#f3ad66]'
                        }
                      >
                        ·{' '}
                        {inv.status === 'payee'
                          ? 'Payée'
                          : inv.status === 'annulee'
                            ? 'Annulée'
                            : inv.status === 'expiree'
                              ? 'Expirée'
                              : 'Émise'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate pl-5 text-[11px] text-[var(--muted)]">
                      {inv.label} · {formatDateTime(inv.issuedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        inv.type === 'avoir'
                          ? 'text-violet-700 dark:text-[#c59bff]'
                          : 'text-[var(--ink)]'
                      }`}
                    >
                      {inv.type === 'avoir' ? '−' : ''}
                      {formatCurrency(inv.amountTTC)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPrintInvoice(estimation, inv)}
                      title="Imprimer / PDF"
                      aria-label={`Imprimer ${inv.number}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Transactions ledger */}
        <section className="space-y-2.5 border-t border-[var(--line)] pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
            Journal des transactions ({paymentsList.length})
          </h3>
          {paymentsList.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Aucune transaction enregistrée.</p>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {paymentsList.map((tx) => (
                <div key={tx.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--ink)]">
                      {tx.kind === 'paiement'
                        ? 'Paiement confirmé'
                        : tx.kind === 'remboursement'
                          ? 'Remboursement'
                          : 'Tentative refusée'}
                      {tx.invoiceNumber && (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--muted)]">
                          · {tx.invoiceNumber}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                      {formatDateTime(
                        tx.createdAt || (tx as {recordedAt?: string}).recordedAt || '',
                        true,
                      )}{' '}
                      · réf.{' '}
                      <span className="font-mono">{tx.providerRef || tx.webhookEventId || '—'}</span>
                    </p>
                    {tx.note && <p className="mt-0.5 text-[11px] text-[var(--ink-soft)]">{tx.note}</p>}
                    {tx.receiptPhoto && (() => {
                      const photoObj: PaymentReceiptPhoto | null =
                        typeof tx.receiptPhoto === 'string'
                          ? {
                              url: tx.receiptPhoto,
                              fileName:
                                (tx as {receiptPhotoName?: string}).receiptPhotoName ||
                                'recu-bancaire.jpg',
                              uploadedAt:
                                tx.createdAt || (tx as {recordedAt?: string}).recordedAt || '',
                            }
                          : tx.receiptPhoto;
                      if (!photoObj?.url) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => setReceiptPreview(photoObj)}
                          className="mt-1.5 inline-flex items-center gap-2 rounded-lg border border-[var(--line)] bg-slate-900/[0.02] p-1 pr-2.5 text-[11px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--ink)] dark:bg-white/[0.03]"
                        >
                          <img
                            src={photoObj.url}
                            alt={photoObj.fileName}
                            className="h-7 w-7 rounded object-cover"
                          />
                          <span className="max-w-[180px] truncate">{photoObj.fileName}</span>
                        </button>
                      );
                    })()}
                  </div>
                  <span
                    className={`shrink-0 font-mono font-semibold tabular-nums ${
                      tx.kind === 'paiement'
                        ? 'text-emerald-700 dark:text-[#4fdc9f]'
                        : tx.kind === 'remboursement'
                          ? 'text-violet-700 dark:text-[#c59bff]'
                          : 'text-rose-700 dark:text-[#ff7a8a]'
                    }`}
                  >
                    {tx.kind === 'paiement' ? '+' : tx.kind === 'remboursement' ? '−' : ''}
                    {formatCurrency(tx.amountTTC)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(receiptPreview)}
        onClose={() => setReceiptPreview(null)}
        title="Justificatif de virement"
        subtitle={receiptPreview?.fileName}
        size="md"
        footer={
          receiptPreview && (
            <>
              <a
                href={receiptPreview.url}
                download={receiptPreview.fileName}
                className="obs-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Télécharger
              </a>
              <button
                type="button"
                onClick={() => setReceiptPreview(null)}
                className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
              >
                Fermer
              </button>
            </>
          )
        }
      >
        {receiptPreview && (
          <div className="flex justify-center overflow-hidden rounded-xl border border-[var(--line)] bg-black/5">
            {receiptPreview.url.startsWith('data:application/pdf') ? (
              <iframe
                src={receiptPreview.url}
                title={receiptPreview.fileName}
                className="h-[65vh] w-full border-0 bg-white"
              />
            ) : (
              <img
                src={receiptPreview.url}
                alt={receiptPreview.fileName}
                className="max-h-[65vh] w-auto object-contain"
              />
            )}
          </div>
        )}
      </Modal>
    </SlideOver>
  );
}
