'use client';

import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Mail,
  Paperclip,
  X,
  XCircle,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  DOSSIER_GROUP_META,
  DOSSIER_GROUP_ORDER,
  PAYMENT_GROUP_META,
  PAYMENT_GROUP_ORDER,
  canEditPendingOrderStatuses,
  deriveDossierGroupStatuses,
  derivePaymentGroupStatus,
  formatPaymentGroupLabel,
  hasEncaisseDeposit,
  isPaymentRollback,
  type DossierGroupStatus,
  type PaymentGroupStatus,
} from '@/lib/estimation-new/shared/pendingStatuses';
import type {ActorProfile, Estimation, UserRole} from '@/lib/estimation-new/types/estimation';
import {computePaymentSummary} from '@/lib/estimation-new/utils/commerce';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';
import {
  DossierStatusIcon,
  PaymentStatusIcon,
  getSubduedPillVars,
} from './ExtendableStatusBar';

interface PendingStatusHeaderControlsProps {
  estimation: Estimation;
  role: UserRole;
  currentActorName?: string;
  salesReps: ActorProfile[];
  tabIndex?: number;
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
  onOpenPayment?: (estimation: Estimation) => void;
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

export function PendingStatusHeaderBadges({
  estimation,
  role,
  currentActorName,
  tabIndex = 0,
  onChangePaymentStatus,
  onChangeDossierStatus,
}: Pick<
  PendingStatusHeaderControlsProps,
  | 'estimation'
  | 'role'
  | 'currentActorName'
  | 'tabIndex'
  | 'onChangePaymentStatus'
  | 'onChangeDossierStatus'
>) {
  const {lang, tl} = useAppLang();
  const [openMenu, setOpenMenu] = useState<'paiement' | 'dossier' | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | {kind: 'payment'; nextStatus: PaymentGroupStatus; label: string}
    | {kind: 'dossier'; targetStatus: DossierGroupStatus; enabled: boolean; label: string}
    | null
  >(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const summary = useMemo(() => computePaymentSummary(estimation), [estimation]);
  const paymentInfo = useMemo(
    () => derivePaymentGroupStatus(estimation, summary),
    [estimation, summary],
  );
  const dossierStatuses = useMemo(
    () => deriveDossierGroupStatuses(estimation, Date.now(), summary),
    [estimation, summary],
  );
  const hasDeposit = useMemo(
    () => hasEncaisseDeposit(estimation, summary),
    [estimation, summary],
  );

  const canEdit =
    canEditPendingOrderStatuses(role, estimation.assignedSalesName, currentActorName) &&
    Boolean(onChangePaymentStatus || onChangeDossierStatus);

  useEffect(() => {
    if (!openMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const submitReasonAction = async () => {
    if (!pendingAction) return;
    const clean = reason.trim();
    if (!clean) return;
    setBusy(true);
    try {
      if (pendingAction.kind === 'payment' && onChangePaymentStatus) {
        const ok = await onChangePaymentStatus(estimation.id, pendingAction.nextStatus, clean);
        if (ok) {
          setPendingAction(null);
          setReason('');
        }
      } else if (pendingAction.kind === 'dossier' && onChangeDossierStatus) {
        const ok = await onChangeDossierStatus(
          estimation.id,
          pendingAction.targetStatus,
          pendingAction.enabled,
          clean,
        );
        if (ok) {
          setPendingAction(null);
          setReason('');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectPayment = async (next: PaymentGroupStatus) => {
    setOpenMenu(null);
    if (!onChangePaymentStatus || next === paymentInfo.status) return;
    if (isPaymentRollback(paymentInfo.status, next)) {
      setPendingAction({
        kind: 'payment',
        nextStatus: next,
        label:
          lang === 'zh'
            ? `回退：${tl(PAYMENT_GROUP_META[paymentInfo.status].label)} → ${tl(PAYMENT_GROUP_META[next].label)}`
            : lang === 'en'
              ? `Rollback: ${tl(PAYMENT_GROUP_META[paymentInfo.status].label)} → ${tl(PAYMENT_GROUP_META[next].label)}`
              : `Retour arrière : ${PAYMENT_GROUP_META[paymentInfo.status].label} → ${PAYMENT_GROUP_META[next].label}`,
      });
      setReason('');
      return;
    }
    setBusy(true);
    try {
      await onChangePaymentStatus(estimation.id, next);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDossier = async (target: DossierGroupStatus) => {
    if (!onChangeDossierStatus) return;
    if (target === 'transfert_demande') return;
    const currentlyActive = dossierStatuses.includes(target);
    const nextEnabled = !currentlyActive;
    if (target === 'devis_expire' && nextEnabled && hasDeposit) return;

    setOpenMenu(null);
    if (target === 'annule_client' && nextEnabled) {
      setPendingAction({
        kind: 'dossier',
        targetStatus: target,
        enabled: true,
        label:
          lang === 'zh'
            ? '按客户要求取消订单'
            : lang === 'en'
              ? 'Cancel file at client request'
              : 'Annuler le dossier à la demande du client',
      });
      setReason('');
      return;
    }
    setBusy(true);
    try {
      await onChangeDossierStatus(estimation.id, target, nextEnabled);
    } finally {
      setBusy(false);
    }
  };

  const paymentMeta = PAYMENT_GROUP_META[paymentInfo.status];
  const paymentDisplay = tl(formatPaymentGroupLabel(paymentInfo));

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-1.5">
      {/* 1. Payment status badge / dropdown */}
      <div className="relative">
        {canEdit && onChangePaymentStatus ? (
          <button
            type="button"
            tabIndex={tabIndex}
            disabled={busy}
            aria-haspopup="listbox"
            aria-expanded={openMenu === 'paiement'}
            onClick={() => setOpenMenu((prev) => (prev === 'paiement' ? null : 'paiement'))}
            style={getSubduedPillVars(paymentMeta, false)}
            className="subdued-status-pill inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[10.5px] font-medium whitespace-nowrap transition-opacity hover:opacity-90 disabled:opacity-60"
            title={
              lang === 'zh'
                ? '修改付款状态'
                : lang === 'en'
                  ? 'Change payment status'
                  : 'Modifier le statut de paiement'
            }
          >
            <PaymentStatusIcon status={paymentInfo.status} className="h-3 w-3" />
            <span>{paymentDisplay}</span>
            <ChevronDown
              className={`h-3 w-3 opacity-75 transition-transform ${openMenu === 'paiement' ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span
            style={getSubduedPillVars(paymentMeta, false)}
            className="subdued-status-pill inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[10.5px] font-medium whitespace-nowrap"
            title={paymentMeta.description}
          >
            <PaymentStatusIcon status={paymentInfo.status} className="h-3 w-3" />
            <span>{paymentDisplay}</span>
          </span>
        )}

        {openMenu === 'paiement' && (
          <div
            role="listbox"
            aria-label={
              lang === 'zh' ? '付款状态' : lang === 'en' ? 'Payment status' : 'Statut de paiement'
            }
            className="absolute left-0 top-[calc(100%+6px)] z-50 min-w-[235px] rounded-xl border border-[var(--line-strong)] bg-white/[0.97] p-1.5 shadow-[0_18px_48px_-14px_rgba(15,23,42,0.28)] backdrop-blur-xl dark:bg-[#14151c]/[0.97] dark:shadow-[0_22px_56px_-14px_rgba(0,0,0,0.88)]"
          >
            <p className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">
              {lang === 'zh' ? '付款状态' : lang === 'en' ? 'Payment status' : 'Statut de paiement'}
            </p>
            {PAYMENT_GROUP_ORDER.map((status) => {
              const meta = PAYMENT_GROUP_META[status];
              const selected = status === paymentInfo.status;
              const rollback = isPaymentRollback(paymentInfo.status, status);
              return (
                <button
                  key={status}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => void handleSelectPayment(status)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                    selected
                      ? 'bg-slate-900/[0.06] font-semibold text-[var(--ink)] dark:bg-white/[0.08]'
                      : 'text-[var(--ink-soft)] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span
                      style={getSubduedPillVars(meta, selected)}
                      className="subdued-status-pill inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border"
                    >
                      <PaymentStatusIcon status={status} className="h-3 w-3" />
                    </span>
                    <span className="truncate">
                      {tl(meta.label)}
                      {rollback && (
                        <span className="ml-1 text-[9.5px] font-normal text-[var(--muted)]">
                          {lang === 'zh'
                            ? '（需填写原因）'
                            : lang === 'en'
                              ? '(reason required)'
                              : '(motif requis)'}
                        </span>
                      )}
                    </span>
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink)]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Dossier status badges (cumulable) + dropdown */}
      <div className="relative flex flex-wrap items-center gap-1">
        {dossierStatuses.map((status) => {
          const meta = DOSSIER_GROUP_META[status];
          return (
            <span
              key={status}
              style={getSubduedPillVars(meta, false)}
              className="subdued-status-pill inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[10.5px] font-medium whitespace-nowrap"
              title={meta.description}
            >
              <DossierStatusIcon status={status} className="h-3 w-3" />
              <span>{tl(meta.label)}</span>
            </span>
          );
        })}

        {canEdit && onChangeDossierStatus && (
          <button
            type="button"
            tabIndex={tabIndex}
            disabled={busy}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'dossier'}
            onClick={() => setOpenMenu((prev) => (prev === 'dossier' ? null : 'dossier'))}
            className="inline-flex h-6 items-center gap-1 rounded-full border border-[var(--line)] bg-slate-900/[0.03] px-2 text-[10px] font-medium text-[var(--muted)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--ink)] dark:bg-white/[0.04]"
            title={
              lang === 'zh'
                ? '管理订单状态'
                : lang === 'en'
                  ? 'Manage file statuses'
                  : 'Gérer les états du dossier'
            }
          >
            <span>{tl('Dossier')}</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform ${openMenu === 'dossier' ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}

        {openMenu === 'dossier' && (
          <div
            role="menu"
            aria-label={
              lang === 'zh' ? '订单状态' : lang === 'en' ? 'File statuses' : 'États de dossier'
            }
            className="absolute left-0 top-[calc(100%+6px)] z-50 min-w-[250px] rounded-xl border border-[var(--line-strong)] bg-white/[0.97] p-1.5 shadow-[0_18px_48px_-14px_rgba(15,23,42,0.28)] backdrop-blur-xl dark:bg-[#14151c]/[0.97] dark:shadow-[0_22px_56px_-14px_rgba(0,0,0,0.88)]"
          >
            <p className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">
              {lang === 'zh'
                ? '订单状态（可多选）'
                : lang === 'en'
                  ? 'File statuses (stackable)'
                  : 'États de dossier (cumulables)'}
            </p>
            {DOSSIER_GROUP_ORDER.map((status) => {
              const meta = DOSSIER_GROUP_META[status];
              const active = dossierStatuses.includes(status);
              const blockedExpire = status === 'devis_expire' && !active && hasDeposit;
              const isTransfer = status === 'transfert_demande';
              return (
                <button
                  key={status}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={active}
                  disabled={blockedExpire || isTransfer}
                  onClick={() => void handleToggleDossier(status)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[var(--ink-soft)] transition-colors hover:bg-slate-900/[0.05] disabled:cursor-not-allowed disabled:opacity-45 dark:hover:bg-white/[0.06]"
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span
                      style={getSubduedPillVars(meta, active)}
                      className="subdued-status-pill inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border"
                    >
                      <DossierStatusIcon status={status} className="h-3 w-3" />
                    </span>
                    <span className="truncate">
                      {tl(meta.label)}
                      {blockedExpire && (
                        <span className="ml-1 text-[9.5px] text-[var(--muted)]">
                          {lang === 'zh'
                            ? '（已收定金）'
                            : lang === 'en'
                              ? '(deposit received)'
                              : '(acompte encaissé)'}
                        </span>
                      )}
                      {isTransfer && (
                        <span className="ml-1 text-[9.5px] text-[var(--muted)]">
                          {lang === 'zh'
                            ? '（通过转单按钮）'
                            : lang === 'en'
                              ? '(via Transfer button)'
                              : '(via bouton Transfert)'}
                        </span>
                      )}
                    </span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink)]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline mandatory reason prompt (cancellation or payment rollback) */}
      {pendingAction && (
        <div
          role="dialog"
          aria-label={
            lang === 'zh' ? '必填原因' : lang === 'en' ? 'Reason required' : 'Motif obligatoire'
          }
          className="absolute left-0 top-[calc(100%+8px)] z-50 w-[min(360px,90vw)] rounded-xl border border-[var(--line-strong)] bg-white/[0.97] p-3 shadow-[0_20px_54px_-14px_rgba(15,23,42,0.32)] backdrop-blur-xl dark:bg-[#14151c]/[0.97] dark:shadow-[0_24px_64px_-14px_rgba(0,0,0,0.9)]"
        >
          <p className="text-[11.5px] font-semibold text-[var(--ink)]">{pendingAction.label}</p>
          <p className="mt-0.5 text-[10.5px] text-[var(--muted)]">
            {lang === 'zh'
              ? '原因必填，并将记录在历史记录中。'
              : lang === 'en'
                ? 'A reason is required and will be logged in history.'
                : 'Un motif est obligatoire et sera enregistré dans l’historique.'}
          </p>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              lang === 'zh'
                ? '请输入原因…'
                : lang === 'en'
                  ? 'Enter reason…'
                  : 'Saisissez le motif…'
            }
            className="obs-input mt-2 w-full rounded-lg px-2.5 py-1.5 text-[11.5px]"
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPendingAction(null);
                setReason('');
              }}
              className="obs-btn h-7 rounded-lg px-2.5 text-[11px] font-medium"
            >
              {tl('Annuler')}
            </button>
            <button
              type="button"
              disabled={busy || !reason.trim()}
              onClick={() => void submitReasonAction()}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-orange-500 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-50"
            >
              {tl('Confirmer')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Action banners inside the expanded row card for:
 * 1) Bank verification when payment is declared ("Confirmer l'encaissement" / "Paiement non reçu")
 * 2) Transfer request creation (internal collaborators) & Admin approval/rejection
 */
export function PendingStatusActionBanners({
  estimation,
  role,
  currentActorName,
  salesReps,
  tabIndex = 0,
  onOpenPayment,
  onMarkPaymentNotReceived,
  onRequestTransfer,
  onDecideTransfer,
}: PendingStatusHeaderControlsProps) {
  const {lang, tl} = useAppLang();
  const [notReceivedOpen, setNotReceivedOpen] = useState(false);
  const [notReceivedReason, setNotReceivedReason] = useState('');
  const [sendEmail, setSendEmail] = useState(true);

  const [transferFormOpen, setTransferFormOpen] = useState(false);
  const [targetColleague, setTargetColleague] = useState('');
  const [transferReason, setTransferReason] = useState('');

  const [decisionComment, setDecisionComment] = useState('');
  const [busy, setBusy] = useState(false);

  const isInternal = role === 'admin' || role === 'commercial';
  const isAdmin = role === 'admin';
  const canEdit = canEditPendingOrderStatuses(role, estimation.assignedSalesName, currentActorName);

  const summary = useMemo(() => computePaymentSummary(estimation), [estimation]);
  const paymentInfo = useMemo(
    () => derivePaymentGroupStatus(estimation, summary),
    [estimation, summary],
  );

  const eligibleColleagues = useMemo(
    () =>
      salesReps.filter(
        (rep) =>
          (rep.role === 'commercial' || rep.role === 'admin') &&
          rep.name.trim().toLowerCase() !== (estimation.assignedSalesName || '').trim().toLowerCase(),
      ),
    [salesReps, estimation.assignedSalesName],
  );

  const pendingTransfer =
    estimation.transferRequest?.status === 'pending' ? estimation.transferRequest : null;

  if (!isInternal) return null;

  const showDeclaredBankCheck = paymentInfo.status === 'paiement_declare' && canEdit;

  const handleSubmitNotReceived = async () => {
    if (!onMarkPaymentNotReceived || !notReceivedReason.trim()) return;
    setBusy(true);
    try {
      const ok = await onMarkPaymentNotReceived(
        estimation.id,
        notReceivedReason.trim(),
        sendEmail,
      );
      if (ok) {
        setNotReceivedOpen(false);
        setNotReceivedReason('');
        setSendEmail(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTransfer = async () => {
    if (!onRequestTransfer || !targetColleague || !transferReason.trim()) return;
    setBusy(true);
    try {
      const ok = await onRequestTransfer(
        estimation.id,
        targetColleague,
        transferReason.trim(),
      );
      if (ok) {
        setTransferFormOpen(false);
        setTargetColleague('');
        setTransferReason('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!onDecideTransfer) return;
    setBusy(true);
    try {
      const ok = await onDecideTransfer(
        estimation.id,
        decision,
        decisionComment.trim() || undefined,
      );
      if (ok) {
        setDecisionComment('');
      }
    } finally {
      setBusy(false);
    }
  };

  const declaredMeta = PAYMENT_GROUP_META.paiement_declare;
  const transferMeta = DOSSIER_GROUP_META.transfert_demande;

  return (
    <div className="mb-3 space-y-2">
      {/* Bank verification panel when client clicked "J'ai payé" */}
      {showDeclaredBankCheck && (
        <div
          style={getSubduedPillVars(declaredMeta, false)}
          className="subdued-status-pill rounded-xl border p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                <PaymentStatusIcon status="paiement_declare" className="h-3.5 w-3.5" />
                <span>
                  {lang === 'zh'
                    ? '客户已申报付款 — 需要银行核验'
                    : lang === 'en'
                      ? 'Payment declared by client — bank check required'
                      : 'Paiement déclaré par le client — vérification bancaire requise'}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] opacity-85">
                {lang === 'zh'
                  ? '请先核对银行流水，再激活订单或催款。'
                  : lang === 'en'
                    ? 'Check your bank statement before activating the order or reminding the client.'
                    : 'Vérifiez votre relevé bancaire avant d’activer la commande ou de relancer le client.'}
              </p>
              {estimation.paymentRequests?.some((r) => r.status === 'declare' && r.declaredProof) && (
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold">
                  <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {lang === 'zh'
                      ? '已附付款凭证'
                      : lang === 'en'
                        ? 'Payment proof attached'
                        : 'Justificatif joint'}
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenPayment && (
                <button
                  type="button"
                  tabIndex={tabIndex}
                  onClick={() => onOpenPayment(estimation)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#4a6f57] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#3f604a]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {lang === 'zh'
                      ? '确认收款'
                      : lang === 'en'
                        ? 'Confirm receipt'
                        : 'Confirmer l’encaissement'}
                  </span>
                </button>
              )}
              {onMarkPaymentNotReceived && (
                <button
                  type="button"
                  tabIndex={tabIndex}
                  onClick={() => setNotReceivedOpen((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-current/35 bg-black/15 px-3 text-[11.5px] font-medium transition-colors hover:bg-black/25"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {lang === 'zh'
                      ? '未收到付款'
                      : lang === 'en'
                        ? 'Payment not received'
                        : 'Paiement non reçu'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {notReceivedOpen && (
            <div className="mt-2.5 space-y-2 border-t border-current/20 pt-2.5">
              <label className="block text-[11px] font-medium">
                {lang === 'zh'
                  ? '必填原因（回退至已发链接）'
                  : lang === 'en'
                    ? 'Required reason (revert to Link sent)'
                    : 'Motif obligatoire (retour sur Lien envoyé)'}
                <textarea
                  rows={2}
                  value={notReceivedReason}
                  onChange={(e) => setNotReceivedReason(e.target.value)}
                  placeholder={
                    lang === 'zh'
                      ? '例如：今日银行流水未见转账…'
                      : lang === 'en'
                        ? 'E.g.: No transfer found on today’s statement…'
                        : 'Ex. : Aucun virement trouvé sur le relevé du jour…'
                  }
                  className="obs-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-[11.5px] text-[var(--ink)]"
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="rounded border-[var(--line-strong)]"
                />
                <Mail className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                <span>
                  {lang === 'zh'
                    ? '向客户重新发送付款邮件'
                    : lang === 'en'
                      ? 'Send a new payment email to client'
                      : 'Envoyer un nouvel email de paiement au client'}
                </span>
              </label>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNotReceivedOpen(false)}
                  className="obs-btn h-7 rounded-lg px-2.5 text-[11px]"
                >
                  {tl('Annuler')}
                </button>
                <button
                  type="button"
                  disabled={busy || !notReceivedReason.trim()}
                  onClick={() => void handleSubmitNotReceived()}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#8f4c42] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#7c4138] disabled:opacity-50"
                >
                  {lang === 'zh'
                    ? '设为已发链接'
                    : lang === 'en'
                      ? 'Set back to Link sent'
                      : 'Remettre en Lien envoyé'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pending transfer request banner */}
      {pendingTransfer && (
        <div
          style={getSubduedPillVars(transferMeta, false)}
          className="subdued-status-pill rounded-xl border p-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {lang === 'zh'
                    ? `申请转单：${pendingTransfer.fromSalesName} → ${pendingTransfer.toSalesName}`
                    : lang === 'en'
                      ? `Transfer requested: ${pendingTransfer.fromSalesName} → ${pendingTransfer.toSalesName}`
                      : `Transfert demandé : ${pendingTransfer.fromSalesName} → ${pendingTransfer.toSalesName}`}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] opacity-90">
                {lang === 'zh' ? '申请人' : lang === 'en' ? 'By' : 'Par'}{' '}
                <span className="font-medium">{pendingTransfer.requestedBy}</span> ·{' '}
                {lang === 'zh' ? '原因' : lang === 'en' ? 'Reason' : 'Motif'} :{' '}
                {pendingTransfer.reason}
              </p>
            </div>
            {isAdmin && onDecideTransfer && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  tabIndex={tabIndex}
                  value={decisionComment}
                  onChange={(e) => setDecisionComment(e.target.value)}
                  placeholder={
                    lang === 'zh'
                      ? '备注（可选）'
                      : lang === 'en'
                        ? 'Comment (optional)'
                        : 'Commentaire (optionnel)'
                  }
                  className="obs-input h-8 w-44 rounded-lg px-2.5 text-[11px] text-[var(--ink)]"
                />
                <button
                  type="button"
                  tabIndex={tabIndex}
                  disabled={busy}
                  onClick={() => void handleDecision('approved')}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#4a6f57] px-3 text-[11px] font-semibold text-white hover:bg-[#3f604a] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tl('Approuver')}</span>
                </button>
                <button
                  type="button"
                  tabIndex={tabIndex}
                  disabled={busy}
                  onClick={() => void handleDecision('rejected')}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-current/35 bg-black/15 px-3 text-[11px] font-medium hover:bg-black/25 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tl('Refuser')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collaborator button to request a transfer (one pending request allowed per dossier) */}
      {!pendingTransfer && onRequestTransfer && eligibleColleagues.length > 0 && (
        <div className="flex flex-col gap-2">
          {!transferFormOpen ? (
            <div className="flex justify-end">
              <button
                type="button"
                tabIndex={tabIndex}
                onClick={() => {
                  setTargetColleague(eligibleColleagues[0]?.name ?? '');
                  setTransferFormOpen(true);
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-transparent px-2.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>
                  {lang === 'zh'
                    ? '申请转单'
                    : lang === 'en'
                      ? 'Request transfer'
                      : 'Demander un transfert'}
                </span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3 dark:bg-white/[0.025]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--ink)]">
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  <span>
                    {lang === 'zh'
                      ? '申请转移此订单'
                      : lang === 'en'
                        ? 'Request transfer for this file'
                        : 'Demander le transfert de ce dossier'}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setTransferFormOpen(false)}
                  aria-label={tl('Fermer')}
                  className="text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[200px_1fr]">
                <select
                  value={targetColleague}
                  onChange={(e) => setTargetColleague(e.target.value)}
                  className="obs-input h-8 rounded-lg px-2 text-[11.5px]"
                >
                  {eligibleColleagues.map((rep) => (
                    <option key={rep.id} value={rep.name}>
                      {rep.name} ({rep.roleLabel})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder={
                    lang === 'zh'
                      ? '必填原因（例如：休假、历史客户…）'
                      : lang === 'en'
                        ? 'Required reason (e.g.: leave, existing client…)'
                        : 'Motif obligatoire (ex. : congés, client historique…)'
                  }
                  className="obs-input h-8 rounded-lg px-2.5 text-[11.5px]"
                />
              </div>
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferFormOpen(false)}
                  className="obs-btn h-7 rounded-lg px-2.5 text-[11px]"
                >
                  {tl('Annuler')}
                </button>
                <button
                  type="button"
                  disabled={busy || !targetColleague || !transferReason.trim()}
                  onClick={() => void handleSubmitTransfer()}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-orange-500 px-3 text-[11px] font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  {lang === 'zh'
                    ? '提交申请'
                    : lang === 'en'
                      ? 'Send request'
                      : 'Envoyer la demande'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
