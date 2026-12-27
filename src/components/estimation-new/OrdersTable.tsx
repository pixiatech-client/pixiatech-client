'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  Send,
  Shield,
  Truck,
} from 'lucide-react';
import type { OrderStatus, RedactedOrder, Role } from '@/lib/estimation-new/types';

interface OrdersTableProps {
  role: Role;
  orders: RedactedOrder[];
  loading: boolean;
  busyOrderId: string | null;
  onViewOrder: (order: RedactedOrder) => void;
  onOpenTransmit: (order: RedactedOrder) => void;
  onOpenPermissions: (order: RedactedOrder) => void;
  onOpenHistory: (order: RedactedOrder) => void;
  onConfirmReceipt: (order: RedactedOrder) => void;
  onLaunchDelivery: (order: RedactedOrder) => void;
  onUpdateStatus: (order: RedactedOrder, status: OrderStatus) => void;
}

function formatEur(value?: number): string {
  if (typeof value !== 'number') return '—';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' }).format(d);
}

function getStatusTextClass(order: RedactedOrder): string {
  if (order.status === 'livree_client' || order.status === 'prete') {
    return 'text-[#15803D]';
  }
  if (order.status === 'livree_entrepot') {
    return order.receivedAtWarehouse ? 'text-[#0F766E]' : 'text-[#B45309]';
  }
  if (order.status === 'recuperee') {
    return 'text-[#1D4ED8]';
  }
  if (order.status === 'en_preparation') {
    return 'text-[#B45309]';
  }
  return 'text-[#475569]';
}

function getPaymentLabel(order: RedactedOrder): { label: string; className: string } {
  if (order.paymentStatus === 'remboursee') {
    return { label: 'Remboursée', className: 'text-[#64748B]' };
  }
  if (order.paymentStatus === 'payee') {
    return { label: 'Payée (100 %)', className: 'text-[#15803D]' };
  }
  if (order.depositPaid && !order.balancePaid) {
    return { label: 'Acompte 50 % · Solde dû', className: 'text-[#B45309]' };
  }
  return { label: 'À payer', className: 'text-[#B91C1C]' };
}

export function OrdersTable({
  role,
  orders,
  loading,
  busyOrderId,
  onViewOrder,
  onOpenTransmit,
  onOpenPermissions,
  onOpenHistory,
  onConfirmReceipt,
  onLaunchDelivery,
  onUpdateStatus,
}: OrdersTableProps) {
  const isStaff = role === 'administrateur' || role === 'commercial';
  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const isClient = role === 'client';

  if (loading) {
    return (
      <div className="overflow-hidden rounded-md border border-[#E2E6EC] bg-white">
        <div className="divide-y divide-[#EEF1F5]">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex h-12 items-center gap-4 px-4">
              <div className="h-3.5 w-28 animate-pulse rounded bg-[#E2E8F0]" />
              <div className="h-3.5 w-40 animate-pulse rounded bg-[#EEF2F6]" />
              <div className="h-3.5 w-24 animate-pulse rounded bg-[#EEF2F6]" />
              <div className="ml-auto h-3.5 w-20 animate-pulse rounded bg-[#E2E8F0]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-md border border-[#E2E6EC] bg-white px-6 py-12 text-center">
        <p className="text-sm font-medium text-[#0F172A]">
          Aucune commande ne correspond à ces filtres.
        </p>
        <p className="mt-1 text-xs text-[#64748B]">
          Cliquez sur la carte active pour retirer le filtre ou modifiez votre recherche.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-[#E2E6EC] bg-white">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-left text-xs font-semibold text-[#475569]">
            <th className="px-3 py-3 whitespace-nowrap">Référence</th>
            <th className="px-3 py-3 whitespace-nowrap">Client / Destination</th>
            <th className="px-3 py-3 whitespace-nowrap">Statut</th>
            {(isStaff || isSupplier || isForwarder) && (
              <th className="px-3 py-3 whitespace-nowrap">Produits / Délai</th>
            )}
            {isStaff && <th className="px-3 py-3 whitespace-nowrap">Paiement</th>}
            {isClient && <th className="px-3 py-3 whitespace-nowrap">Paiement</th>}
            {isStaff && <th className="px-3 py-3 text-right whitespace-nowrap">Montant HT</th>}
            {isSupplier && <th className="px-3 py-3 text-right whitespace-nowrap">Prix d’achat</th>}
            {isClient && <th className="px-3 py-3 text-right whitespace-nowrap">Total TTC</th>}
            <th className="px-3 py-3 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF1F5]">
          {orders.map((order) => {
            const busy = busyOrderId === order.id;
            const payment = getPaymentLabel(order);
            const balanceBlocked =
              order.status === 'livree_entrepot' &&
              order.receivedAtWarehouse &&
              !order.canLaunchDelivery;

            return (
              <tr
                key={order.id}
                data-testid={`order-row-${order.reference}`}
                className="transition-colors hover:bg-[#F8FAFC]"
              >
                <td className="px-3 py-3 align-middle">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                      {order.reference}
                    </span>
                    {order.issueFlag && isStaff && (
                      <span
                        title={order.issueReason ?? 'À traiter'}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only">À traiter</span>
                      </span>
                    )}
                  </div>
                  <div
                    className="mt-0.5 max-w-[170px] truncate text-xs text-[#64748B]"
                    title={`${order.supplierName ?? 'Fournisseur à assigner'}${order.forwarderName ? ` · ${order.forwarderName}` : ''}`}
                  >
                    {order.supplierName ?? 'Fournisseur à assigner'}
                    {order.forwarderName ? ` · ${order.forwarderName}` : ''}
                  </div>
                </td>

                <td className="px-3 py-3 align-middle">
                  <div className="max-w-[175px] truncate font-medium text-[#0F172A]">
                    {order.clientName ?? (
                      <span className="text-xs font-normal text-[#94A3B8]">Masqué</span>
                    )}
                  </div>
                  <div className="mt-0.5 max-w-[175px] truncate text-xs text-[#64748B]">
                    {order.clientAddress ?? 'Adresse masquée'}
                  </div>
                </td>

                <td className="px-3 py-3 align-middle">
                  <div className={`text-xs font-semibold whitespace-nowrap ${getStatusTextClass(order)}`}>
                    {order.statusLabel}
                  </div>
                  {order.status === 'livree_entrepot' && order.receivedAtWarehouse && (
                    <div className="mt-0.5 text-xs text-[#64748B] whitespace-nowrap">
                      Reçue à l’entrepôt
                    </div>
                  )}
                  {order.hasPermissionException && isStaff && (
                    <div className="mt-0.5 text-xs text-[#1D4ED8] whitespace-nowrap">Exception active</div>
                  )}
                </td>

                {(isStaff || isSupplier || isForwarder) && (
                  <td className="px-3 py-3 align-middle">
                    <div className="max-w-[165px] truncate text-xs text-[#0F172A]">
                      {order.products
                        ? `${order.products.reduce((s, p) => s + p.quantity, 0)} art. · ${order.products[0]?.name ?? ''}`
                        : 'Produits masqués'}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                      {order.plannedDeliveryDate
                        ? `Prévu ${formatDate(order.plannedDeliveryDate)}`
                        : 'Délai masqué'}
                    </div>
                  </td>
                )}

                {(isStaff || isClient) && (
                  <td className="px-3 py-3 align-middle">
                    <span className={`text-xs font-medium whitespace-nowrap ${payment.className}`}>
                      {payment.label}
                    </span>
                  </td>
                )}

                {isStaff && (
                  <td className="px-3 py-3 text-right align-middle font-mono text-xs font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                    {formatEur(order.totalHT)}
                  </td>
                )}

                {isSupplier && (
                  <td className="px-3 py-3 text-right align-middle font-mono text-xs font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                    {typeof order.purchasePrice === 'number' ? (
                      formatEur(order.purchasePrice)
                    ) : (
                      <span className="font-sans font-normal text-[#94A3B8]">Masqué</span>
                    )}
                  </td>
                )}

                {isClient && (
                  <td className="px-3 py-3 text-right align-middle font-mono text-xs font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                    {formatEur(order.totalTTC)}
                  </td>
                )}

                <td className="px-3 py-3 text-right align-middle whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {/* Transmit button for pending/treated orders */}
                    {isStaff && (order.status === 'en_attente' || order.status === 'traitee') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onOpenTransmit(order)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Transmettre
                      </button>
                    )}

                    {/* Part C.4: Prominent "J'ai bien reçu la commande" button in Entrepôt tab for Admin & Commercial */}
                    {isStaff &&
                      order.status === 'livree_entrepot' &&
                      !order.receivedAtWarehouse && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onConfirmReceipt(order)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          J’ai bien reçu la commande
                        </button>
                      )}

                    {/* Part B.2: Launch client delivery disabled with hover tooltip "Solde à encaisser" */}
                    {isStaff &&
                      order.status === 'livree_entrepot' &&
                      order.receivedAtWarehouse && (
                        <span
                          className="group/tip relative inline-flex"
                          title={balanceBlocked ? 'Solde à encaisser' : 'Lancer la livraison au client'}
                        >
                          <button
                            type="button"
                            disabled={busy || balanceBlocked}
                            onClick={() => onLaunchDelivery(order)}
                            aria-describedby={balanceBlocked ? `tip-${order.id}` : undefined}
                            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                              balanceBlocked
                                ? 'cursor-not-allowed bg-[#E2E8F0] text-[#64748B]'
                                : 'cursor-pointer bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                            }`}
                          >
                            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                            Lancer la livraison
                          </button>
                          {balanceBlocked && (
                            <span
                              id={`tip-${order.id}`}
                              role="tooltip"
                              className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded bg-[#0F172A] px-2 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover/tip:opacity-100"
                            >
                              Solde à encaisser
                            </span>
                          )}
                        </span>
                      )}

                    {/* Supplier action */}
                    {isSupplier && order.status === 'en_preparation' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateStatus(order, 'prete')}
                        className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Marquer prête
                      </button>
                    )}

                    {/* Forwarder actions */}
                    {isForwarder && order.status === 'prete' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateStatus(order, 'recuperee')}
                        className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Marquer récupérée
                      </button>
                    )}
                    {isForwarder && order.status === 'recuperee' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateStatus(order, 'livree_entrepot')}
                        className="inline-flex items-center gap-1 rounded-md bg-[#0F766E] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Livrée à l’entrepôt
                      </button>
                    )}

                    {/* Part C.3: Shield icon strictly ONLY before warehouse reception */}
                    {order.showPermissionShield && (
                      <button
                        type="button"
                        onClick={() => onOpenPermissions(order)}
                        aria-label={`Permissions de ${order.reference}`}
                        title="Permissions de la commande"
                        data-testid={`shield-${order.reference}`}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                          order.hasPermissionException
                            ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                            : 'border-[#E2E6EC] bg-white text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}

                    {/* Traceability / History strictly Admin only */}
                    {role === 'administrateur' && (
                      <button
                        type="button"
                        onClick={() => onOpenHistory(order)}
                        aria-label={`Historique de ${order.reference}`}
                        title="Historique et traçabilité"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E6EC] bg-white text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors cursor-pointer"
                      >
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onViewOrder(order)}
                      aria-label={`Voir la commande ${order.reference}`}
                      title="Voir le détail"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2E6EC] bg-white text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
