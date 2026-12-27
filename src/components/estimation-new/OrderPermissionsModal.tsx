'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { PermissionMatrix, RedactedOrder } from '@/lib/estimation-new/types';
import { clonePermissionMatrix } from '@/lib/estimation-new/utils/orderRules';
import { PermissionMatrixTable } from './PermissionMatrix';

interface OrderPermissionsModalProps {
  order: RedactedOrder | null;
  globalPermissions: PermissionMatrix;
  saving: boolean;
  onClose: () => void;
  onSave: (enabled: boolean, matrix: PermissionMatrix | null) => Promise<void>;
}

export function OrderPermissionsModal({
  order,
  globalPermissions,
  saving,
  onClose,
  onSave,
}: OrderPermissionsModalProps) {
  const [useException, setUseException] = useState(false);
  const [matrix, setMatrix] = useState<PermissionMatrix>(() =>
    clonePermissionMatrix(globalPermissions),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    const hasExc = Boolean(order.permissionException);
    setUseException(hasExc);
    setMatrix(
      order.permissionException
        ? clonePermissionMatrix(order.permissionException)
        : clonePermissionMatrix(globalPermissions),
    );
    setError(null);
  }, [order, globalPermissions]);

  if (!order) return null;

  const handleSave = async () => {
    setError(null);
    try {
      await onSave(useException, useException ? clonePermissionMatrix(matrix) : null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-perm-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-6 py-4">
          <div>
            <h2 id="order-perm-title" className="font-display text-base font-bold text-[#0F172A]">
              Permissions — {order.reference}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              {useException
                ? 'Exception active : les modifications ne concernent que cette commande.'
                : 'Utilise actuellement les réglages généraux enregistrés dans Paramètres.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-4 py-3">
            <div>
              <div className="text-xs font-semibold text-[#0F172A]">Exception pour cette commande</div>
              <div className="text-xs text-[#64748B]">
                Ne modifie jamais les réglages généraux des autres commandes.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={useException}
              aria-label="Activer l’exception de permissions"
              onClick={() => {
                const next = !useException;
                setUseException(next);
                if (next && !order.permissionException) {
                  setMatrix(clonePermissionMatrix(globalPermissions));
                }
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                useException ? 'bg-[#1D4ED8]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  useException ? 'translate-x-[19px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          <PermissionMatrixTable
            value={useException ? matrix : globalPermissions}
            onChange={setMatrix}
            disabled={!useException}
            idPrefix="order-perm"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E6EC] bg-[#F8FAFC] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#D4DAE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
          >
            Fermer
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}
