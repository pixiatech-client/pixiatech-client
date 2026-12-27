'use client';

import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Estimation, RefundInfo, RefundStatus} from '@/lib/estimation-new/types/estimation';
import {formatCurrency} from '@/lib/estimation-new/utils/calculations';
import {formatDateLongFr} from '@/lib/estimation-new/utils/leadTime';
import {OptionHelpTip, SectionHelpButton} from './HelpTooltip';
import {getDisplayPrimaryRef} from '@/lib/estimation-new/shared/orderRules';
import {SlideOver} from './SlideOver';

export type RefundActionType =
  | 'request'
  | 'accept'
  | 'mark_sent'
  | 'report_missing'
  | 'close_manual'
  | 'refuse';

export const REFUND_STATUS_META: Record<
  RefundStatus,
  {label: string; toneClass: string}
> = {
  non_demande: {
    label: 'Aucun remboursement',
    toneClass: 'border-[var(--line)] bg-slate-900/[0.04] text-[var(--muted)] dark:bg-white/[0.05]',
  },
  demande: {
    label: 'Demandé',
    toneClass:
      'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:border-[#f3ad66]/40 dark:bg-[#f3ad66]/14 dark:text-[#f7c894]',
  },
  accepte: {
    label: 'Accepté (2 à 3 j ouvrables)',
    toneClass:
      'border-sky-500/35 bg-sky-500/12 text-sky-800 dark:border-[#6ecbff]/35 dark:bg-[#6ecbff]/14 dark:text-[#9be0ff]',
  },
  effectue: {
    label: 'Effectué (virement parti)',
    toneClass:
      'border-violet-500/35 bg-violet-500/12 text-violet-800 dark:border-violet-400/35 dark:bg-violet-400/14 dark:text-violet-200',
  },
  non_recu: {
    label: 'Non reçu — Clôture bloquée',
    toneClass:
      'border-rose-500/45 bg-rose-500/14 text-rose-800 dark:border-[#ff7a8a]/45 dark:bg-[#ff7a8a]/16 dark:text-[#ffb3bc]',
  },
  rembourse: {
    label: 'Remboursé (clos)',
    toneClass:
      'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-400/14 dark:text-emerald-200',
  },
  refuse: {
    label: 'Refusé',
    toneClass:
      'border-slate-500/35 bg-slate-500/12 text-slate-700 dark:border-white/20 dark:bg-white/[0.08] dark:text-[var(--muted)]',
  },
};

export function getRefundAutoCloseRemainingDays(refund?: RefundInfo): number | null {
  if (!refund || refund.status !== 'effectue' || refund.clientReportedMissing || !refund.autoCloseAt) {
    return null;
  }
  const diffMs = Date.parse(refund.autoCloseAt) - Date.now();
  if (!Number.isFinite(diffMs)) return null;
  return Math.max(0, Math.ceil(diffMs / 86_400_000));
}

interface RefundDrawerProps {
  open: boolean;
  estimation: Estimation | null;
  onClose: () => void;
  onAction: (
    estimationId: string,
    action: RefundActionType,
    payload: {amountTTC?: number; reason?: string; transferReference?: string; note?: string},
  ) => void;
}

export function RefundDrawer({open, estimation, onClose, onAction}: RefundDrawerProps) {
  const [amountInput, setAmountInput] = useState('');
  const [reason, setReason] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [adminNote, setAdminNote] = useState('');

  useEffect(() => {
    if (!estimation) return;
    const paidSum = estimation.payments
      .filter((p) => p.kind === 'paiement')
      .reduce((s, p) => s + p.amountTTC, 0);
    setAmountInput(
      estimation.refund?.amountTTC !== undefined
        ? String(estimation.refund.amountTTC)
        : paidSum > 0
          ? String(paidSum)
          : '',
    );
    setReason(estimation.refund?.reason ?? '');
    setTransferRef(estimation.refund?.transferReference ?? '');
    setAdminNote(estimation.refund?.adminNote ?? '');
  }, [estimation?.id, estimation?.refund?.status, open]);

  if (!estimation) {
    return (
      <SlideOver
        open={open}
        title="Suivi du remboursement"
        onClose={onClose}
        size="lg"
      >
        <div className="p-6 text-xs text-[var(--muted)]">Aucun dossier sélectionné.</div>
      </SlideOver>
    );
  }

  const refund = estimation.refund;
  const status: RefundStatus = refund?.status ?? 'non_demande';
  const meta = REFUND_STATUS_META[status];
  const remainingDays = getRefundAutoCloseRemainingDays(refund);
  const parsedAmount = Number.parseFloat(amountInput.replace(',', '.'));
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : undefined;

  return (
    <SlideOver
      open={open}
      title={`Remboursement · ${getDisplayPrimaryRef(estimation)}`}
      subtitle={`${estimation.client.company || estimation.client.name} · Suivi informatif séparé de la facturation`}
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex w-full items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
          <span>Aucun virement automatique n’est déclenché par l’application.</span>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn rounded-full px-4 py-1.5 text-xs font-medium"
          >
            Fermer
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Informative banner */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-sky-500/30 bg-sky-500/[0.08] p-3.5 text-[12px] leading-relaxed text-[var(--ink-soft)] dark:border-[#6ecbff]/30 dark:bg-[#6ecbff]/[0.09]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-[#6ecbff]" />
          <div className="flex-1">
            <div className="flex items-center gap-1.5">
              <p className="font-semibold text-[var(--ink)]">Remboursement informatif uniquement</p>
              <SectionHelpButton helpKey="remboursement.main" />
              <OptionHelpTip helpKey="remboursement.manual_notice" />
            </div>
            <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
              Le virement bancaire réel est effectué manuellement depuis votre banque, puis vous mettez à jour l’état ici pour informer le client et garder une trace complète.
            </p>
          </div>
        </div>

        {/* Current state summary */}
        <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-white/50 p-4 dark:bg-white/[0.025]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              État actuel
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.toneClass}`}
            >
              {meta.label}
            </span>
          </div>

          {refund?.amountTTC !== undefined && (
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-[var(--muted)]">Montant concerné</span>
              <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                {formatCurrency(refund.amountTTC)} TTC
              </span>
            </div>
          )}

          {refund?.transferReference && (
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[var(--muted)]">Référence virement</span>
              <span className="font-mono text-[var(--ink-soft)]">{refund.transferReference}</span>
            </div>
          )}

          {remainingDays !== null && (
            <div className="flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/[0.08] px-3 py-2 text-[11.5px] text-violet-800 dark:text-violet-200">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>
                Clôture automatique dans <strong>{remainingDays} jour{remainingDays > 1 ? 's' : ''}</strong>{' '}
                (le {formatDateLongFr(refund!.autoCloseAt!)}) sans signalement du client.
              </span>
              <OptionHelpTip helpKey="remboursement.auto_close" />
            </div>
          )}

          {refund?.clientReportedMissing && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/45 bg-rose-500/[0.12] px-3 py-2.5 text-[11.5px] text-rose-800 dark:text-[#ffb3bc]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  Le client a signalé ne rien avoir reçu — clôture automatique bloquée.
                </p>
                {refund.clientReportedMissingNote && (
                  <p className="mt-0.5 opacity-90">{refund.clientReportedMissingNote}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Form inputs */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="refund-amount"
                className="mb-1 block text-[11.5px] font-medium text-[var(--ink-soft)]"
              >
                Montant TTC (€)
              </label>
              <input
                id="refund-amount"
                type="text"
                inputMode="decimal"
                placeholder="ex. 1250.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="refund-ref"
                className="mb-1 block text-[11.5px] font-medium text-[var(--ink-soft)]"
              >
                Référence de virement (optionnel)
              </label>
              <input
                id="refund-ref"
                type="text"
                maxLength={80}
                placeholder="ex. VIR-2026-0412"
                value={transferRef}
                onChange={(e) => setTransferRef(e.target.value)}
                className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="refund-reason"
              className="mb-1 block text-[11.5px] font-medium text-[var(--ink-soft)]"
            >
              Motif de la demande
            </label>
            <textarea
              id="refund-reason"
              rows={2}
              maxLength={400}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Annulation commande, rétractation 14 j, geste commercial..."
              className="obs-input w-full resize-none rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="refund-note"
              className="mb-1 block text-[11.5px] font-medium text-[var(--ink-soft)]"
            >
              Note interne / commentaire
            </label>
            <textarea
              id="refund-note"
              rows={2}
              maxLength={400}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Ex. : virement validé auprès du service comptable."
              className="obs-input w-full resize-none rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        {/* Workflow action buttons */}
        <div className="space-y-2.5 border-t border-[var(--line)] pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Actions disponibles
          </p>
          <div className="flex flex-wrap gap-2">
            {(status === 'non_demande' || status === 'refuse') && (
              <button
                type="button"
                onClick={() =>
                  onAction(estimation.id, 'request', {
                    amountTTC: validAmount,
                    reason: reason.trim() || undefined,
                    note: adminNote.trim() || undefined,
                  })
                }
                className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Enregistrer une demande
              </button>
            )}

            {status === 'demande' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onAction(estimation.id, 'accept', {
                      amountTTC: validAmount,
                      reason: reason.trim() || undefined,
                      note: adminNote.trim() || undefined,
                    })
                  }
                  className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Accepter (prévenir le client : 2–3 j ouvrables)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAction(estimation.id, 'refuse', {
                      note: adminNote.trim() || reason.trim() || undefined,
                    })
                  }
                  className="obs-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-[#ffb3bc]"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Refuser
                </button>
              </>
            )}

            {(status === 'accepte' || status === 'non_recu') && (
              <button
                type="button"
                onClick={() =>
                  onAction(estimation.id, 'mark_sent', {
                    amountTTC: validAmount,
                    transferReference: transferRef.trim() || undefined,
                    note: adminNote.trim() || undefined,
                  })
                }
                className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Marquer « Virement effectué » (lance 15 j)
              </button>
            )}

            {(status === 'effectue' || status === 'non_recu') && (
              <button
                type="button"
                onClick={() =>
                  onAction(estimation.id, 'close_manual', {
                    transferReference: transferRef.trim() || undefined,
                    note: adminNote.trim() || undefined,
                  })
                }
                className="obs-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium"
              >
                <Banknote className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />
                Clôturer comme « Remboursé »
              </button>
            )}

            {status === 'effectue' && !refund?.clientReportedMissing && (
              <button
                type="button"
                onClick={() =>
                  onAction(estimation.id, 'report_missing', {
                    note: adminNote.trim() || 'Signalement enregistré côté interne.',
                  })
                }
                className="obs-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-[#ffb3bc]"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Signaler non reçu (bloque les 15 j)
              </button>
            )}
          </div>
          {status === 'demande' && (
            <p className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3 py-2 text-[11px] italic text-[var(--muted)] dark:bg-white/[0.02]">
              Message client à l’acceptation : « Votre remboursement a été accepté et est en cours de traitement, comptez 2 à 3 jours ouvrables selon la banque et les jours fériés. »
            </p>
          )}
        </div>

        {/* Timeline timestamps */}
        {refund && (
          <div className="space-y-1.5 border-t border-[var(--line)] pt-3 text-[11px] text-[var(--muted)]">
            {refund.requestedAt && (
              <p>
                Demandé le {formatDateLongFr(refund.requestedAt)}
                {refund.requestedBy ? ` par ${refund.requestedBy}` : ''}.
              </p>
            )}
            {refund.acceptedAt && (
              <p>
                Accepté le {formatDateLongFr(refund.acceptedAt)}
                {refund.acceptedBy ? ` par ${refund.acceptedBy}` : ''}.
              </p>
            )}
            {refund.sentAt && (
              <p>
                Virement marqué effectué le {formatDateLongFr(refund.sentAt)}
                {refund.sentBy ? ` par ${refund.sentBy}` : ''}.
              </p>
            )}
            {refund.clientReportedMissingAt && (
              <p className="text-rose-700 dark:text-[#ffb3bc]">
                Non-réception signalée le {formatDateLongFr(refund.clientReportedMissingAt)}.
              </p>
            )}
            {refund.closedAt && (
              <p className="text-emerald-700 dark:text-emerald-300">
                Clôturé ({refund.closedAuto ? 'automatiquement après 15 j' : 'manuellement'}) le{' '}
                {formatDateLongFr(refund.closedAt)}.
              </p>
            )}
          </div>
        )}
      </div>
    </SlideOver>
  );
}
