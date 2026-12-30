import type {
  ActorProfile,
  ActorRole,
  AuditLogEntry,
  DeliveryDestination,
  Estimation,
  HistoryActionType,
  PaymentProofAttachment,
  RecipientPermissions,
  ShareableSectionKey,
  UserRole,
} from '@/lib/estimation-new/types/estimation';
import type {EmailTemplatesConfig} from '@/lib/estimation-new/shared/emailTemplates';
import type {ChecklistTemplatesConfig} from '@/lib/estimation-new/shared/checklist';
import {
  SHAREABLE_SECTIONS,
  isTransmittedOrderStatus,
  type DefaultSharePermissionsConfig,
  type ServerAuditRecord,
} from '@/lib/estimation-new/shared/permissions';
import {computeTotals, type FinancialTotals} from './calculations';

// Strictly held in JS module memory — never persisted to localStorage or sessionStorage.
let activeSessionToken: string | null = null;
let activeSessionKey: string | null = null;
let activeSessionActor: ActorProfile | null = null;
let inflightSessionRefresh: Promise<boolean> | null = null;

function buildSessionKey(actor: ActorProfile): string {
  return [
    actor.role,
    actor.id,
    actor.supplierId || '',
    actor.forwarderId || '',
    actor.customerId || '',
  ].join('::');
}

export function getActiveSessionToken(): string | null {
  return activeSessionToken;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (activeSessionToken) {
    headers.Authorization = `Bearer ${activeSessionToken}`;
  }
  return headers;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {error?: unknown};
    if (typeof data?.error === 'string' && data.error.trim()) return data.error.trim();
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

export async function switchServerSession(actor: ActorProfile): Promise<boolean> {
  if (actor.role === 'system') return false;
  activeSessionKey = buildSessionKey(actor);
  activeSessionActor = actor;
  activeSessionToken = 'cookie-session';
  return true;
}

export async function ensureServerSession(actor: ActorProfile): Promise<void> {
  activeSessionActor = actor;
  activeSessionKey = buildSessionKey(actor);
  activeSessionToken = 'cookie-session';
}

async function refreshActiveSessionOnce(): Promise<boolean> {
  return true;
}

async function fetchWithSessionRetry(
  url: string,
  options: {method: 'GET' | 'POST'; body?: string; jsonContentType?: boolean},
): Promise<Response> {
  const normalizedUrl = url.startsWith('/api/') && !url.startsWith('/api/estimation-new/') && !url.startsWith('/api/boutique/')
    ? `/api/estimation-new/${url.slice('/api/'.length)}`
    : url;
  const headers: Record<string, string> = {};
  if (options.jsonContentType) headers['Content-Type'] = 'application/json';
  return fetch(normalizedUrl, {
    method: options.method,
    credentials: 'same-origin',
    headers,
    ...(options.body !== undefined ? {body: options.body} : {}),
  });
}

export async function createEstimationOrderOnServer(payload: {
  idempotencyKey: string;
  mode: 'sale' | 'rental';
  client?: Record<string, unknown>;
  customerId?: string;
  notes?: string;
  lines?: Array<Record<string, unknown>>;
  assignedSalesUid?: string;
  assignedSalesName?: string;
  rentalStart?: string;
  rentalEnd?: string;
  rentalEventLocation?: string;
}): Promise<{ created: boolean; idempotentReplay: boolean; order: Estimation }> {
  const res = await fetch('/api/estimation-new/orders/create', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de créer le dossier sur le serveur.'));
  }
  return (await res.json()) as { created: boolean; idempotentReplay: boolean; order: Estimation };
}

export async function updateEstimationOrderOnServer(
  orderId: string,
  payload: {
    expectedVersion: number;
    client?: Record<string, unknown>;
    notes?: string;
    mode?: 'sale' | 'rental';
    lines?: Array<Record<string, unknown>>;
    rentalStart?: string;
    rentalEnd?: string;
    rentalEventLocation?: string;
    checklistResponses?: Record<string, unknown>;
    assignedSalesUid?: string;
    assignedSalesName?: string;
  },
): Promise<{ order: Estimation; version: number }> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de mettre à jour le dossier.'));
  }
  return (await res.json()) as { order: Estimation; version: number };
}

export async function assignSupplierOnServer(
  orderId: string,
  payload: { expectedVersion: number; supplierId: string; note?: string },
): Promise<{ order: Estimation; version: number }> {
  const res = await fetch(
    `/api/estimation-new/orders/${encodeURIComponent(orderId)}/assign-supplier`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible d’attribuer ce fournisseur.'));
  }
  return (await res.json()) as { order: Estimation; version: number };
}

export async function assignForwarderOnServer(
  orderId: string,
  payload: { expectedVersion: number; forwarderId: string },
): Promise<{ order: Estimation; version: number }> {
  const res = await fetch(
    `/api/estimation-new/orders/${encodeURIComponent(orderId)}/assign-forwarder`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible d’attribuer ce transitaire.'));
  }
  return (await res.json()) as { order: Estimation; version: number };
}

export async function fetchServerOrders(): Promise<Estimation[]> {
  const res = await fetch('/api/estimation-new/orders', {
    method: 'GET',
    credentials: 'same-origin',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (res.status === 401) {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      window.location.replace('/admin/login?reason=session_expired');
    }
    throw new Error('Session expirée. Redirection vers la connexion…');
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de charger les commandes.'));
  }
  const data = (await res.json()) as {orders?: Estimation[]};
  return Array.isArray(data.orders) ? data.orders : [];
}

export async function fetchServerOrderById(orderId: string): Promise<Estimation> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de charger cette fiche commande.'));
  }
  const data = (await res.json()) as {order?: Estimation};
  if (!data.order) throw new Error('Réponse commande vide.');
  return data.order;
}

export interface TransmitOrderPayload {
  sendToSupplier: boolean;
  supplierId: string | null;
  supplierName?: string;
  sendToForwarder: boolean;
  forwarderId: string | null;
  destination: DeliveryDestination;
  supplierPermissions: RecipientPermissions;
  forwarderPermissions: RecipientPermissions;
  isException?: boolean;
  note: string;
  warehouseAddress: string;
}

export async function transmitServerOrder(
  orderId: string,
  payload: TransmitOrderPayload,
): Promise<Estimation> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/transmit`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de transmettre la commande.'));
  }
  const data = (await res.json()) as {order?: Estimation};
  if (!data.order) throw new Error('Réponse transmission invalide.');
  return data.order;
}

export interface UpdatePermissionsPayload {
  forwarderId?: string | null;
  destination: DeliveryDestination;
  supplierPermissions: RecipientPermissions;
  forwarderPermissions: RecipientPermissions;
  isException?: boolean;
  warehouseAddress: string;
}

export async function updateServerOrderPermissions(
  orderId: string,
  payload: UpdatePermissionsPayload,
): Promise<Estimation> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/permissions`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de mettre à jour les permissions.'),
    );
  }
  const data = (await res.json()) as {order?: Estimation};
  if (!data.order) throw new Error('Réponse permissions invalide.');
  return data.order;
}

export async function fetchDefaultSharePermissions(): Promise<DefaultSharePermissionsConfig> {
  const res = await fetch('/api/estimation-new/permissions/defaults', {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de charger les permissions par défaut.'),
    );
  }
  const data = (await res.json()) as {defaults?: DefaultSharePermissionsConfig};
  if (!data.defaults) throw new Error('Réponse permissions par défaut invalide.');
  return data.defaults;
}

export async function saveDefaultSharePermissions(payload: {
  applyToAll: boolean;
  supplier: RecipientPermissions;
  forwarder: RecipientPermissions;
}): Promise<DefaultSharePermissionsConfig> {
  const res = await fetch('/api/estimation-new/permissions/defaults', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer les permissions par défaut.'),
    );
  }
  const data = (await res.json()) as {defaults?: DefaultSharePermissionsConfig};
  if (!data.defaults) throw new Error('Réponse permissions par défaut invalide.');
  return data.defaults;
}

export interface SupplierOrderCounts {
  role: 'fournisseur';
  a_preparer: number;
  prete: number;
  archive: number;
  total: number;
}

export interface ForwarderOrderCounts {
  role: 'transitaire';
  a_recuperer: number;
  en_cours: number;
  livre_entrepot: number;
  archive: number;
  total: number;
}

export interface InternalOrderCounts {
  role: 'admin' | 'commercial' | 'entrepot';
  mode: 'vente' | 'location';
  en_attente: number;
  en_attente_non_traitees: number;
  en_attente_expirees: number;
  validation_admin: number;
  traite: number;
  retourne: number;
  fournisseur: number;
  fournisseur_a_preparer: number;
  fournisseur_pretes: number;
  transitaire: number;
  transitaire_a_recuperer: number;
  transitaire_en_transit: number;
  entrepot: number;
  entrepot_en_attente: number;
  entrepot_recues: number;
  entrepot_solde_a_encaisser: number;
  archive: number;
  corbeille: number;
  payees: number;
  a_payer: number;
  remboursees: number;
  a_traiter: number;
}

export type ServerOrderCounts =
  | SupplierOrderCounts
  | ForwarderOrderCounts
  | InternalOrderCounts;

export async function fetchOrderCounts(
  mode: 'vente' | 'location' = 'vente',
): Promise<ServerOrderCounts> {
  const res = await fetch(`/api/estimation-new/orders/counts?mode=${encodeURIComponent(mode)}`, {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de charger les compteurs.'));
  }
  return (await res.json()) as ServerOrderCounts;
}

export async function verifyLaunchDeliveryAllowed(orderId: string): Promise<void> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/launch-delivery`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(
        res,
        'Solde à encaisser avant de lancer la livraison au client.',
      ),
    );
  }
}

export async function runForwarderAction(
  orderId: string,
  action: 'pickup' | 'deliver' | 'save_logistics',
  payload?: Record<string, unknown>,
): Promise<{
  order: Estimation;
  action: 'pickup' | 'deliver' | 'save_logistics';
  destination: DeliveryDestination;
  orderNumber: string;
  estimationNumber?: string;
}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/tracking`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload ? {action, payload} : {action}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible d’enregistrer cette étape.'));
  }
  return (await res.json()) as {
    order: Estimation;
    action: 'pickup' | 'deliver' | 'save_logistics';
    destination: DeliveryDestination;
    orderNumber: string;
    estimationNumber?: string;
  };
}

export interface SupplierDelayMeta {
  exceedsPlanned: boolean;
  exceedsHistorical: boolean;
  plannedDays: number;
  historicalAvgDays: number | null;
  historicalSampleCount: number;
  delayReason: string;
  message: string;
}

export async function runSupplierActionWithMeta(
  orderId: string,
  action: 'message' | 'mark_read' | 'read' | 'set_prep_days' | 'ready' | 'logistics' | 'return',
  payload: Record<string, unknown> = {},
): Promise<{order: Estimation; delayMeta?: SupplierDelayMeta}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/supplier-status`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({action, payload}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de mettre à jour la commande.'));
  }
  const data = (await res.json()) as {order?: Estimation; delayMeta?: SupplierDelayMeta};
  if (!data.order) throw new Error('Réponse serveur invalide.');
  return {order: data.order, ...(data.delayMeta ? {delayMeta: data.delayMeta} : {})};
}

export async function runSupplierAction(
  orderId: string,
  action: 'message' | 'mark_read' | 'read' | 'set_prep_days' | 'ready' | 'logistics' | 'return',
  payload: Record<string, unknown> = {},
): Promise<Estimation> {
  const result = await runSupplierActionWithMeta(orderId, action, payload);
  return result.order;
}

export async function fetchServerAuditLogs(limit = 300): Promise<ServerAuditRecord[]> {
  const res = await fetch(`/api/estimation-new/audit?limit=${encodeURIComponent(String(limit))}`, {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de charger le journal d’audit.'));
  }
  const data = (await res.json()) as {entries?: ServerAuditRecord[]};
  return Array.isArray(data.entries) ? data.entries : [];
}

export async function resetServerOrders(): Promise<void> {
  const res = await fetch('/api/estimation-new/orders/reset', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de réinitialiser les commandes.'));
  }
}

export async function deleteServerTestRentals(): Promise<number> {
  const res = await fetch('/api/estimation-new/orders/test-rentals/delete', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de supprimer les données de test.'));
  }
  const data = (await res.json()) as {deletedCount?: number};
  return typeof data.deletedCount === 'number' ? data.deletedCount : 0;
}

export async function regenerateServerTestRentals(orders: unknown[]): Promise<void> {
  const res = await fetch('/api/estimation-new/orders/test-rentals/regenerate', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({orders}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de régénérer les données de test.'));
  }
}

export async function markServerOrderCommercialRead(orderId: string): Promise<Estimation> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/commercial-read`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de marquer cette estimation comme lue.'),
    );
  }
  const data = (await res.json()) as {order: Estimation};
  return data.order;
}

export async function syncServerCustomers(customers: unknown[]): Promise<void> {
  const res = await fetch('/api/estimation-new/customers/sync', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({customers}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de synchroniser les clients.'));
  }
}

export async function fetchCustomerPortalAccess(
  customerId: string,
): Promise<{ok: true; customerId: string; accessStatus: string}> {
  const res = await fetch(`/api/estimation-new/customers/${encodeURIComponent(customerId)}/portal`, {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Accès refusé à cet espace client.'),
    );
  }
  return (await res.json()) as {ok: true; customerId: string; accessStatus: string};
}

export async function fetchCustomerLink(
  customerId: string,
): Promise<{customerId: string; accessStatus: string; link: string; token: string}> {
  const res = await fetch(`/api/estimation-new/customers/${encodeURIComponent(customerId)}/link`, {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Accès refusé au lien de cet espace client.'),
    );
  }
  return (await res.json()) as {customerId: string; accessStatus: string; link: string; token: string};
}

export async function declareOrderPaymentOnServer(
  orderId: string,
  payload: {requestId?: string; note?: string; proof?: PaymentProofAttachment} = {},
): Promise<{order: Estimation; requestId: string}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/declare-payment`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer la déclaration de paiement.'),
    );
  }
  return (await res.json()) as {order: Estimation; requestId: string};
}

export async function validateOrderPaymentOnServer(
  orderId: string,
  payload: {
    expectedVersion?: number;
    amountTTC: number;
    method: string;
    reference: string;
    receiptPhoto?: string;
    receiptPhotoName?: string;
    requestId?: string;
    note?: string;
  },
): Promise<{order: Estimation; activatedCustomer: Record<string, unknown> | null; paymentStatus: string}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/validate-payment`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de valider cet encaissement.'),
    );
  }
  return (await res.json()) as {
    order: Estimation;
    activatedCustomer: Record<string, unknown> | null;
    paymentStatus: string;
  };
}

export async function validateOrderToTraiteOnServer(
  orderId: string,
  expectedVersion = 0,
): Promise<{order: Estimation; orderNumber: string}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/validate`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ expectedVersion }),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(
        res,
        'Paiement client validé requis avant de passer en Traité.',
      ),
    );
  }
  return (await res.json()) as {order: Estimation; orderNumber: string};
}

export async function updateOrderPaymentStatusOnServer(
  orderId: string,
  payload: {nextStatus: string; reason?: string},
): Promise<{order: Estimation; previousStatus: string; nextStatus: string}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/payment-status`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de modifier le statut de paiement.'),
    );
  }
  return (await res.json()) as {order: Estimation; previousStatus: string; nextStatus: string};
}

export async function markPaymentNotReceivedOnServer(
  orderId: string,
  payload: {reason: string; sendEmail: boolean},
): Promise<{order: Estimation; emailQueued: boolean}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/payment-not-received`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de signaler le paiement non reçu.'),
    );
  }
  return (await res.json()) as {order: Estimation; emailQueued: boolean};
}

export async function updateOrderDossierStatusOnServer(
  orderId: string,
  payload: {
    expectedVersion?: number;
    targetStatus: string;
    enabled: boolean;
    reason?: string;
    actualReceiptDate?: string;
    receipt?: Record<string, unknown>;
    leadTime?: Record<string, unknown>;
    shipments?: unknown[];
    revertStep?: boolean;
    extraUpdates?: Record<string, unknown>;
  },
): Promise<{order: Estimation; activeStatuses: string[]}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/dossier-status`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de modifier l’état du dossier.'),
    );
  }
  return (await res.json()) as {order: Estimation; activeStatuses: string[]};
}

export async function requestOrderTransferOnServer(
  orderId: string,
  payload: {toSalesName: string; reason: string},
): Promise<{order: Estimation; transferRequest: Record<string, unknown>}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/transfer-request`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’envoyer la demande de transfert.'),
    );
  }
  return (await res.json()) as {order: Estimation; transferRequest: Record<string, unknown>};
}

export async function decideOrderTransferOnServer(
  orderId: string,
  payload: {decision: 'approved' | 'rejected'; comment?: string},
): Promise<{order: Estimation; transferRequest: Record<string, unknown>}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/transfer-decision`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer la décision de transfert.'),
    );
  }
  return (await res.json()) as {order: Estimation; transferRequest: Record<string, unknown>};
}

export async function fetchArrivalIssueSettingsFromServer(): Promise<{
  reorderEnabled: boolean;
  refundEnabled: boolean;
}> {
  const res = await fetch('/api/estimation-new/settings/arrival-issue', {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de charger les options de problème à l’arrivée.'),
    );
  }
  const data = (await res.json()) as {
    settings?: {reorderEnabled: boolean; refundEnabled: boolean};
  };
  return data.settings ?? {reorderEnabled: true, refundEnabled: true};
}

export async function saveArrivalIssueSettingsOnServer(payload: {
  reorderEnabled?: boolean;
  refundEnabled?: boolean;
}): Promise<{reorderEnabled: boolean; refundEnabled: boolean}> {
  const res = await fetch('/api/estimation-new/settings/arrival-issue', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer les options de problème à l’arrivée.'),
    );
  }
  const data = (await res.json()) as {
    settings?: {reorderEnabled: boolean; refundEnabled: boolean};
  };
  return data.settings ?? {reorderEnabled: true, refundEnabled: true};
}

export async function fetchGeneralSettingsFromServer(): Promise<Record<string, unknown> | null> {
  const res = await fetch('/api/estimation-new/settings/general', {
    method: 'GET',
    credentials: 'same-origin',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return null;
  const keys = Object.keys(data).filter((k) => k !== 'updatedAt');
  return keys.length > 0 ? data : null;
}

export async function saveGeneralSettingsOnServer(
  settings: Record<string, unknown>,
): Promise<boolean> {
  const res = await fetch('/api/estimation-new/settings/general', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(),
    body: JSON.stringify(settings),
  });
  return res.ok;
}

export async function fetchEmailTemplatesFromServer(): Promise<{
  templates: EmailTemplatesConfig;
  mailerConfigured: boolean;
}> {
  const res = await fetch('/api/estimation-new/settings/email-templates', {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de charger les modèles d’e-mails.'));
  }
  const data = (await res.json()) as {
    templates: EmailTemplatesConfig;
    mailerConfigured?: boolean;
  };
  return {
    templates: data.templates,
    mailerConfigured: Boolean(data.mailerConfigured),
  };
}

export async function saveEmailTemplatesOnServer(
  templates: EmailTemplatesConfig,
): Promise<{templates: EmailTemplatesConfig; mailerConfigured: boolean}> {
  const res = await fetch('/api/estimation-new/settings/email-templates', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({templates}),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer les modèles d’e-mails.'),
    );
  }
  const data = (await res.json()) as {
    templates: EmailTemplatesConfig;
    mailerConfigured?: boolean;
  };
  return {
    templates: data.templates,
    mailerConfigured: Boolean(data.mailerConfigured),
  };
}

export async function fetchChecklistTemplatesFromServer(): Promise<{
  templates: ChecklistTemplatesConfig;
  canEdit: boolean;
}> {
  const res = await fetchWithSessionRetry('/api/estimation-new/settings/checklist-templates', {
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de charger les questionnaires techniques.'),
    );
  }
  const data = (await res.json()) as {
    templates: ChecklistTemplatesConfig;
    canEdit?: boolean;
  };
  return {
    templates: data.templates,
    canEdit: Boolean(data.canEdit),
  };
}

export async function saveChecklistTemplatesOnServer(
  templates: ChecklistTemplatesConfig,
): Promise<{templates: ChecklistTemplatesConfig; canEdit: boolean}> {
  const res = await fetchWithSessionRetry('/api/estimation-new/settings/checklist-templates', {
    method: 'POST',
    jsonContentType: true,
    body: JSON.stringify({templates}),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer les questionnaires techniques.'),
    );
  }
  const data = (await res.json()) as {
    templates: ChecklistTemplatesConfig;
    canEdit?: boolean;
  };
  return {
    templates: data.templates,
    canEdit: Boolean(data.canEdit),
  };
}

export async function fetchPartnerLanguagesFromServer(): Promise<Record<string, 'fr' | 'en' | 'zh'>> {
  const res = await fetch('/api/estimation-new/partners/languages', {
    method: 'GET',
    headers: activeSessionToken ? {Authorization: `Bearer ${activeSessionToken}`} : {},
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de charger les langues partenaires.'));
  }
  const data = (await res.json()) as {languages?: Record<string, 'fr' | 'en' | 'zh'>};
  return data.languages ?? {};
}

export async function savePartnerLanguageOnServer(
  accountId: string,
  language: 'fr' | 'en' | 'zh',
): Promise<Record<string, 'fr' | 'en' | 'zh'>> {
  const res = await fetch('/api/estimation-new/partners/languages', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({accountId, language}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible d’enregistrer la langue du compte.'));
  }
  const data = (await res.json()) as {languages?: Record<string, 'fr' | 'en' | 'zh'>};
  return data.languages ?? {};
}

export async function sendBalanceRequestOnServer(
  orderId: string,
  payload: {channels?: ('email' | 'sms' | 'app')[]; automatic?: boolean} = {},
): Promise<{
  order: Estimation;
  channels: ('email' | 'sms' | 'app')[];
  paymentUrl: string;
  amountTTC: number;
}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/balance-request`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’envoyer la demande de paiement du solde.'),
    );
  }
  return (await res.json()) as {
    order: Estimation;
    channels: ('email' | 'sms' | 'app')[];
    paymentUrl: string;
    amountTTC: number;
  };
}

export async function applyDeliverAnywayOnServer(
  orderId: string,
  payload: {
    action: 'request' | 'approve' | 'reject';
    confirmed: boolean;
    reason: string;
    deadlineDate: string;
  },
): Promise<{order: Estimation; status: 'approved' | 'pending_admin' | 'rejected'}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/deliver-anyway`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer la dérogation de livraison.'),
    );
  }
  return (await res.json()) as {
    order: Estimation;
    status: 'approved' | 'pending_admin' | 'rejected';
  };
}

export async function requestClientDeliveryCodeOnServer(
  orderId: string,
): Promise<{
  order: Estimation;
  sentChannels: ('email' | 'sms' | 'app')[];
  sentAt: string;
  clientCode: string;
}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/delivery-code/request`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible de générer le code de livraison.'),
    );
  }
  return (await res.json()) as {
    order: Estimation;
    sentChannels: ('email' | 'sms' | 'app')[];
    sentAt: string;
    clientCode: string;
  };
}

export async function verifyDeliveryCodeOnServer(
  orderId: string,
  payload: {code: string; method: 'client_code' | 'offline_code'},
): Promise<{
  ok: boolean;
  order: Estimation;
  status: 'confirmed' | 'wrong_code' | 'locked';
  attemptsRemaining?: number;
  error?: string;
}> {
  const endpoint =
    payload.method === 'client_code'
      ? `/api/boutique/estimation-new/orders/${encodeURIComponent(orderId)}/delivery-code/verify`
      : `/api/estimation-new/orders/${encodeURIComponent(orderId)}/delivery-code/verify`;
  let res = await fetch(endpoint, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (res.status === 401 && payload.method === 'client_code') {
    res = await fetch(
      `/api/estimation-new/orders/${encodeURIComponent(orderId)}/delivery-code/verify`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      },
    );
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de vérifier le code.'));
  }
  return (await res.json()) as {
    ok: boolean;
    order: Estimation;
    status: 'confirmed' | 'wrong_code' | 'locked';
    attemptsRemaining?: number;
    error?: string;
  };
}

export async function resetDeliveryCodeOnServer(
  orderId: string,
): Promise<{order: Estimation}> {
  const res = await fetch(
    `/api/estimation-new/orders/${encodeURIComponent(orderId)}/delivery-code/reset`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({}),
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Impossible de réinitialiser le code.'));
  }
  return (await res.json()) as {order: Estimation};
}

export async function reportArrivalIssueOnServer(
  orderId: string,
  payload: {action: 'report' | 'resolve'; reason: string},
): Promise<{
  order: Estimation;
  clientMessage: string;
  offeredSolutions: string[];
  channels: ('email' | 'sms' | 'app')[];
}> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/arrival-issue`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Impossible d’enregistrer le problème à l’arrivée.'),
    );
  }
  return (await res.json()) as {
    order: Estimation;
    clientMessage: string;
    offeredSolutions: string[];
    channels: ('email' | 'sms' | 'app')[];
  };
}

export function isExternalPartnerRole(role: ActorRole): boolean {
  return role === 'fournisseur' || role === 'transitaire';
}

export function hasVisibleSection(
  est: Estimation | null | undefined,
  role: UserRole,
  key: ShareableSectionKey,
): boolean {
  if (!est) return false;
  if (!isExternalPartnerRole(role)) return true;

  if (Array.isArray(est.grantedSections)) {
    if (key === 'supplierInstructions') {
      return (
        est.grantedSections.includes(key) &&
        (isTransmittedOrderStatus(est.status) || Boolean(est.transmittedAt))
      );
    }
    return est.grantedSections.includes(key);
  }

  // Fallback for unredacted objects (e.g. direct preview tests): default-deny (false).
  if (est.sharePermissions) {
    const perms =
      role === 'fournisseur' ? est.sharePermissions?.supplier : est.sharePermissions?.forwarder;
    if (key === 'supplierInstructions') {
      return (
        Boolean(perms?.[key]) &&
        (isTransmittedOrderStatus(est.status) || Boolean(est.transmittedAt))
      );
    }
    return Boolean(perms?.[key]);
  }

  return false;
}

export function countGrantedSections(est: Estimation | null | undefined, role: UserRole): number {
  if (!est) return 0;
  if (!isExternalPartnerRole(role)) return SHAREABLE_SECTIONS.length;
  return SHAREABLE_SECTIONS.filter((s) => hasVisibleSection(est, role, s.key)).length;
}

/**
 * Safely invokes computeTotals on a transient normalized copy so server-filtered
 * partner orders (where omitted prices are absent from JSON) never produce NaN,
 * while keeping src/utils/calculations.ts completely untouched.
 */
export function safeComputeTotals(est: Estimation): FinancialTotals {
  const products = Array.isArray(est.products)
    ? est.products.map((line) => ({
        ...line,
        quantity: typeof line.quantity === 'number' && Number.isFinite(line.quantity) ? line.quantity : 0,
        purchasePriceHT:
          typeof line.purchasePriceHT === 'number' && Number.isFinite(line.purchasePriceHT)
            ? line.purchasePriceHT
            : 0,
        salePriceHT:
          typeof line.salePriceHT === 'number' && Number.isFinite(line.salePriceHT)
            ? line.salePriceHT
            : 0,
        discountPercent:
          typeof line.discountPercent === 'number' && Number.isFinite(line.discountPercent)
            ? line.discountPercent
            : 0,
      }))
    : [];

  return computeTotals({
    products,
    globalDiscountType: est.globalDiscountType === 'amount' ? 'amount' : 'percent',
    globalDiscountValue:
      typeof est.globalDiscountValue === 'number' && Number.isFinite(est.globalDiscountValue)
        ? est.globalDiscountValue
        : 0,
    shippingFeeHT:
      typeof est.shippingFeeHT === 'number' && Number.isFinite(est.shippingFeeHT)
        ? est.shippingFeeHT
        : 0,
    installationFeeHT:
      typeof est.installationFeeHT === 'number' && Number.isFinite(est.installationFeeHT)
        ? est.installationFeeHT
        : 0,
    vatRate: typeof est.vatRate === 'number' && Number.isFinite(est.vatRate) ? est.vatRate : 0,
  });
}

function mapServerAuditAction(action: ServerAuditRecord['action']): HistoryActionType {
  switch (action) {
    case 'transmit':
      return 'transmission';
    case 'update_permissions':
    case 'update_destination':
      return 'permissions';
    case 'view_order':
    case 'view_list':
    case 'denied':
      return 'consultation';
    case 'forwarder_pickup':
      return 'enlevement';
    case 'forwarder_delivered':
      return 'livraison';
    case 'forwarder_logistics':
      return 'suivi';
    case 'supplier_read':
      return 'consultation';
    case 'supplier_expected_days':
      return 'suivi';
    case 'supplier_ready':
      return 'expedition';
    case 'customer_call':
    case 'customer_call_correction':
      return 'appel';
    case 'risk_alert_shown':
      return 'alerte_risque';
    case 'risk_approval_requested':
    case 'risk_approval_decided':
      return 'validation_admin';
    case 'pdf_email_sent':
      return 'export';
  }
}

export function serverAuditToEntry(
  record: ServerAuditRecord,
  clientLabelLookup: Map<string, string>,
): AuditLogEntry {
  const initials =
    record.actorName
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'PX';

  return {
    id: record.id,
    timestamp: record.timestamp,
    author: {
      id: record.actorId,
      name: record.actorName,
      role: record.actorRole,
      roleLabel: record.actorRoleLabel,
      phone: '',
      email: '',
      initials,
    },
    action: mapServerAuditAction(record.action),
    actionLabel: record.actionLabel,
    fromStatus: null,
    toStatus: 'fournisseur',
    details: record.details,
    changes: record.changes?.map((c) => ({
      field: c.field,
      from: c.before ?? '—',
      to: c.after ?? '—',
    })),
    internalOnly:
      record.action !== 'forwarder_pickup' &&
      record.action !== 'forwarder_delivered' &&
      record.action !== 'forwarder_logistics',
    estimationId: record.orderId,
    estimationNumber: record.estimationNumber || record.orderId || 'Système',
    orderNumber: record.orderNumber || undefined,
    clientLabel:
      clientLabelLookup.get(record.orderId) ||
      (record.recipientRole === 'forwarder'
        ? 'Accès transitaire'
        : record.recipientRole === 'supplier'
          ? 'Accès fournisseur'
          : 'Contrôle d’accès'),
    mode: 'vente',
  };
}

export function getExternalRecipientPrimaryLabel(est: Estimation, role: UserRole): string {
  if (!isExternalPartnerRole(role)) {
    return est.client?.company || est.client?.name || '—';
  }
  if (hasVisibleSection(est, role, 'clientIdentity')) {
    return est.client?.company || est.client?.name || 'Client';
  }
  return 'Client masqué';
}

export function getExternalRecipientSecondaryLabel(est: Estimation, role: UserRole): string {
  if (!isExternalPartnerRole(role)) {
    return est.client?.name || '';
  }
  if (hasVisibleSection(est, role, 'clientIdentity')) {
    return est.client?.company ? est.client?.name || '' : '';
  }
  if (hasVisibleSection(est, role, 'deliveryAddress')) {
    return est.visibleDeliveryLabel || (est.deliveryDestination === 'client' ? 'Adresse client' : 'Entrepôt PixiaTech');
  }
  return 'Non partagé';
}
