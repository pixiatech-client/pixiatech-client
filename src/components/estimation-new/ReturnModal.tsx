'use client';

import {Undo2} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Estimation, UserRole} from '@/lib/estimation-new/types/estimation';
import {getExternalRecipientPrimaryLabel} from '@/lib/estimation-new/utils/permissionsApi';
import {Modal} from './Modal';

interface ReturnModalProps {
  estimation: Estimation | null;
  role: UserRole;
  onClose: () => void;
  onConfirm: (estimationId: string, reason: string) => void;
}

const QUICK_REASONS = [
  'Rupture de stock temporaire',
  'Délai de livraison trop court',
  'Dimensions ou structure à préciser',
  'Référence produit indisponible',
];

export function ReturnModal({estimation, role, onClose, onConfirm}: ReturnModalProps) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (estimation) setReason('');
  }, [estimation]);

  if (!estimation) return null;

  const isSupplier = role === 'fournisseur';

  const handleSubmit = () => {
    const trimmed = reason.trim();
    if (!trimmed) return;
    onConfirm(estimation.id, trimmed);
    onClose();
  };

  return (
    <Modal
      open={Boolean(estimation)}
      onClose={onClose}
      title={isSupplier ? 'Retourner le dossier au commercial' : 'Retourner / Refuser le dossier'}
      subtitle={`${estimation.number} · ${getExternalRecipientPrimaryLabel(estimation, role)}`}
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!reason.trim()}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#fb923c] dark:text-[#09090d] dark:hover:bg-[#fdba74] whitespace-nowrap shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Confirmer le retour
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div>
          <p className="mb-2 text-xs font-medium text-[var(--ink-soft)]">Motifs fréquents</p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setReason((prev) => (prev ? `${prev}\n${tpl}` : `${tpl}.`))}
                className="rounded-lg border border-[var(--line)] bg-slate-900/[0.03] px-2.5 py-1 text-xs text-[var(--ink-soft)] transition-colors hover:border-[var(--line-strong)] hover:bg-slate-900/[0.06] dark:bg-white/[0.03] dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                {tpl}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="return-reason" className="mb-1.5 block text-xs font-medium text-[var(--ink-soft)]">
            Motif détaillé du retour <span className="text-rose-600 dark:text-[#ff7a8a]">*</span>
          </label>
          <textarea
            id="return-reason"
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Expliquez la raison du retour et, si possible, une alternative (autre pitch, nouveau délai, accessoire manquant)..."
            className="obs-input w-full rounded-xl px-3 py-2 text-sm"
          />
          <p className="mt-1.5 text-xs text-[var(--muted)]">
            Ce message sera enregistré dans l’historique et envoyé automatiquement dans la
            messagerie du dossier.
          </p>
        </div>
      </div>
    </Modal>
  );
}
