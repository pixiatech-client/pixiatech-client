'use client';

import { AlertTriangle, CheckCircle2, ImageOff, Lock, Truck, X } from 'lucide-react';
import type { RedactedOrder, Role } from '@/lib/estimation-new/types';

interface OrderDetailModalProps {
  order: RedactedOrder | null;
  role: Role;
  busy: boolean;
  onClose: () => void;
  onPaymentAction: (action: 'confirm_deposit' | 'confirm_balance' | 'revoke_balance' | 'refund') => Promise<void>;
  onConfirmReceipt: () => Promise<void>;
  onLaunchDelivery: () => Promise<void>;
  onToggleIssue: (flag: boolean) => Promise<void>;
}

function formatEur(value?: number): string {
  if (typeof value !== 'number') return 'Masqué';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(value);
}

const PROGRESS_STEPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'en_preparation', label: 'En préparation' },
  { key: 'prete', label: 'Prête' },
  { key: 'recuperee', label: 'Récupérée' },
  { key: 'livree_entrepot', label: 'Livrée à l’entrepôt' },
  { key: 'livree_client', label: 'Livrée au client' },
];

export function OrderDetailModal({
  order,
  role,
  busy,
  onClose,
  onPaymentAction,
  onConfirmReceipt,
  onLaunchDelivery,
  onToggleIssue,
}: OrderDetailModalProps) {
  if (!order) return null;

  const isStaff = role === 'administrateur' || role === 'commercial';
  const currentStepIdx = PROGRESS_STEPS.findIndex((s) => s.key === order.status);
  const balanceBlocked =
    order.status === 'livree_entrepot' && order.receivedAtWarehouse && !order.canLaunchDelivery;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-detail-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-6 py-4">
          <div>
            <h2 id="order-detail-title" className="font-display text-base font-bold text-[#0F172A]">
              Commande {order.reference}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Statut : <span className="font-semibold text-[#0F172A]">{order.statusLabel}</span>
              {order.supplierName ? ` · ${order.supplierName}` : ''}
              {order.forwarderName ? ` · ${order.forwarderName}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le détail de la commande"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Canonical status progression bar (Part C.5) */}
          <div className="border-b border-[#EEF1F5] pb-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {PROGRESS_STEPS.map((s, idx) => {
                const reached = currentStepIdx >= idx;
                const current = currentStepIdx === idx;
                return (
                  <div
                    key={s.key}
                    className={`rounded-md border px-2.5 py-2 text-xs ${
                      current
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] font-semibold text-[#1D4ED8]'
                        : reached
                          ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                          : 'border-[#E2E6EC] bg-[#F8FAFC] text-[#94A3B8]'
                    }`}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Client & delivery info */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#0F172A]">Informations client & livraison</h3>
              <dl className="divide-y divide-[#EEF1F5] text-xs">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#64748B]">Client</dt>
                  <dd className="text-right font-medium text-[#0F172A]">
                    {order.clientName ?? <HiddenField />}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#64748B]">Adresse</dt>
                  <dd className="text-right font-medium text-[#0F172A]">
                    {order.clientAddress ?? <HiddenField />}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#64748B]">Enlèvement prévu</dt>
                  <dd className="font-mono text-[#0F172A] tabular-nums">
                    {order.redactedFields.includes('delais') ? (
                      <HiddenField />
                    ) : (
                      order.plannedPickupDate ?? '—'
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#64748B]">Livraison prévue</dt>
                  <dd className="font-mono text-[#0F172A] tabular-nums">
                    {order.redactedFields.includes('delais') ? (
                      <HiddenField />
                    ) : (
                      order.plannedDeliveryDate ?? '—'
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#64748B]">Instructions fournisseur</dt>
                  <dd className="max-w-[220px] text-right text-[#0F172A]">
                    {order.redactedFields.includes('instructions_fournisseur') ? (
                      <HiddenField />
                    ) : (
                      order.supplierInstructions || '—'
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Financials & 50% rule */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#0F172A]">
                {role === 'fournisseur' || role === 'transitaire'
                  ? 'Tarification partagée'
                  : 'Paiements & montants'}
              </h3>
              <dl className="divide-y divide-[#EEF1F5] text-xs">
                {(isStaff || role === 'client') && (
                  <>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#64748B]">Total HT</dt>
                      <dd className="font-mono font-medium text-[#0F172A] tabular-nums">
                        {formatEur(order.totalHT)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#64748B]">Montant TTC</dt>
                      <dd className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        {formatEur(order.totalTTC)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#64748B]">Acompte (50 %)</dt>
                      <dd className={order.depositPaid ? 'font-medium text-[#15803D]' : 'text-[#B91C1C]'}>
                        {order.depositPaid ? 'Confirmé' : 'En attente'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2">
                      <dt className="text-[#64748B]">Solde (50 %)</dt>
                      <dd className={order.balancePaid ? 'font-medium text-[#15803D]' : 'font-medium text-[#B45309]'}>
                        {order.refunded ? 'Remboursée' : order.balancePaid ? 'Confirmé' : 'À encaisser'}
                      </dd>
                    </div>
                  </>
                )}
                {(isStaff || role === 'fournisseur' || role === 'transitaire') && (
                  <div className="flex justify-between py-2">
                    <dt className="text-[#64748B]">Prix d’achat</dt>
                    <dd className="font-mono font-medium text-[#0F172A] tabular-nums">
                      {typeof order.purchasePrice === 'number' ? (
                        formatEur(order.purchasePrice)
                      ) : (
                        <HiddenField />
                      )}
                    </dd>
                  </div>
                )}
                {(role === 'fournisseur' || role === 'transitaire') && (
                  <div className="py-2 text-[11px] text-[#64748B]">
                    Le prix de vente client n’est jamais transmis à votre rôle.
                  </div>
                )}
              </dl>

              {isStaff && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {!order.depositPaid && !order.refunded && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onPaymentAction('confirm_deposit')}
                      className="rounded-md border border-[#D4DAE3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      Confirmer acompte 50 %
                    </button>
                  )}
                  {!order.balancePaid && !order.refunded && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onPaymentAction('confirm_balance')}
                      className="rounded-md bg-[#15803D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
                    >
                      Confirmer solde 50 %
                    </button>
                  )}
                  {order.balancePaid && !order.refunded && order.status !== 'livree_client' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onPaymentAction('revoke_balance')}
                      className="rounded-md border border-[#D4DAE3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      Remettre solde à payer
                    </button>
                  )}
                  {!order.refunded && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onPaymentAction('refund')}
                      className="rounded-md border border-[#FECACA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      Marquer remboursée
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Products */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#0F172A]">Produits</h3>
            {order.products ? (
              <div className="overflow-hidden rounded-md border border-[#E2E6EC]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-left font-semibold text-[#475569]">
                      <th className="px-3.5 py-2">Réf.</th>
                      <th className="px-3.5 py-2">Désignation</th>
                      <th className="px-3.5 py-2 text-right">Qté</th>
                      {(isStaff || role === 'client') && (
                        <th className="px-3.5 py-2 text-right">PU HT</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1F5]">
                    {order.products.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3.5 py-2 font-mono text-[#64748B]">{p.sku}</td>
                        <td className="px-3.5 py-2 font-medium text-[#0F172A]">{p.name}</td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums">{p.quantity}</td>
                        {(isStaff || role === 'client') && (
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums">
                            {formatEur(p.unitPriceHT)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
                <HiddenField /> — Détail des produits masqué par les permissions serveur.
              </div>
            )}
          </div>

          {/* Photos & Site Photo respecting server redaction */}
          {(order.photos || order.sitePhoto || order.redactedFields.includes('photos') || order.redactedFields.includes('photo_site')) && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[#0F172A]">Photos produits</h3>
                {order.photos && order.photos.length > 0 ? (
                  <div className="aspect-[4/3] overflow-hidden rounded-md border border-[#E2E6EC] bg-[#F1F5F9]">
                    <img
                      src={order.photos[0]}
                      alt={`Produits de la commande ${order.reference}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] text-xs text-[#94A3B8]">
                    <ImageOff className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Masqué par permission
                  </div>
                )}
              </div>

              {role !== 'client' && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#0F172A]">Photo du site</h3>
                  {order.sitePhoto ? (
                    <div className="aspect-[4/3] overflow-hidden rounded-md border border-[#E2E6EC] bg-[#F1F5F9]">
                      <img
                        src={order.sitePhoto}
                        alt={`Accès site pour ${order.reference}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-[#E2E6EC] bg-[#F8FAFC] text-xs text-[#94A3B8]">
                      <ImageOff className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      Masqué par permission
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6EC] bg-[#F8FAFC] px-6 py-3.5">
          <div>
            {isStaff && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onToggleIssue(!order.issueFlag)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D4DAE3] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                {order.issueFlag ? 'Retirer À traiter' : 'Signaler À traiter'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStaff && order.status === 'livree_entrepot' && !order.receivedAtWarehouse && (
              <button
                type="button"
                disabled={busy}
                onClick={onConfirmReceipt}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                J’ai bien reçu la commande
              </button>
            )}

            {isStaff && order.status === 'livree_entrepot' && order.receivedAtWarehouse && (
              <span
                title={balanceBlocked ? 'Solde à encaisser' : 'Lancer la livraison au client'}
                className="inline-flex"
              >
                <button
                  type="button"
                  disabled={busy || balanceBlocked}
                  onClick={onLaunchDelivery}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold ${
                    balanceBlocked
                      ? 'cursor-not-allowed bg-[#E2E8F0] text-[#64748B]'
                      : 'cursor-pointer bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                  }`}
                >
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  Lancer la livraison
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#D4DAE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function HiddenField() {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-normal text-[#94A3B8]">
      <Lock className="h-3 w-3" aria-hidden="true" />
      Masqué
    </span>
  );
}
