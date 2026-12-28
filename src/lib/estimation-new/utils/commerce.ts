import type {
  ClientInfo,
  Customer,
  EstimateVersion,
  Estimation,
  EstimationStatus,
  LogisticsReceipt,
  PaymentConfig,
  PaymentStatus,
  PixiaTechSettings,
  TrackingInfo,
  UserRole,
} from '@/lib/estimation-new/types/estimation';

export function normalizePaymentConfig(
  raw?: Partial<PaymentConfig> | null,
): PaymentConfig {
  const planType: PaymentConfig['planType'] =
    raw?.planType === 'acompte' ? 'acompte' : 'integral';
  const depositMode: PaymentConfig['depositMode'] =
    raw?.depositMode === 'amount' ? 'amount' : 'percent';
  const rawVal = Number(raw?.depositValue);
  const depositValue =
    Number.isFinite(rawVal) && rawVal > 0 ? rawVal : depositMode === 'percent' ? 30 : 1;
  const balanceDue: PaymentConfig['balanceDue'] =
    raw?.balanceDue === 'a_la_livraison' ? 'a_la_livraison' : 'avant_expedition';
  return {
    planType,
    depositMode,
    depositValue,
    balanceDue,
  };
}
import {computeTotals, makeId, toYmd} from './calculations';
import {addDays} from './leadTime';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export interface PaymentSummary {
  totalHT: number;
  totalTTC: number;
  vatRate: number;
  depositTTC: number;
  balanceTargetTTC: number;
  paidTTC: number;
  refundedTTC: number;
  netPaidTTC: number;
  remainingTTC: number;
  hasAnyPayment: boolean;
  isDepositSettled: boolean;
  isFullyPaid: boolean;
  hasPendingRequest: boolean;
  hasDeclaredRequest: boolean;
  hasFailedOnly: boolean;
  derivedStatus: PaymentStatus;
  canShipWithoutWarning: boolean;
}

export function computePaymentSummary(
  est: Estimation,
  requireFullBeforeShipment = true,
): PaymentSummary {
  const paymentConfig = normalizePaymentConfig(est?.paymentConfig);
  const payments = Array.isArray(est?.payments) ? est.payments : [];
  const paymentRequests = Array.isArray(est?.paymentRequests) ? est.paymentRequests : [];

  const totals = computeTotals(est);
  const totalHT = roundMoney(totals.totalHT);
  const totalTTC = roundMoney(totals.totalTTC);

  const depositTTC =
    paymentConfig.planType === 'acompte'
      ? roundMoney(
          paymentConfig.depositMode === 'percent'
            ? (totalTTC * Math.min(99, Math.max(1, paymentConfig.depositValue))) / 100
            : Math.min(totalTTC, Math.max(1, paymentConfig.depositValue)),
        )
      : totalTTC;

  const balanceTargetTTC = roundMoney(Math.max(0, totalTTC - depositTTC));

  let paidTTC = 0;
  let refundedTTC = 0;
  for (const tx of payments) {
    if (tx.kind === 'paiement') paidTTC += Number(tx.amountTTC) || 0;
    if (tx.kind === 'remboursement') refundedTTC += Number(tx.amountTTC) || 0;
  }
  paidTTC = roundMoney(paidTTC);
  refundedTTC = roundMoney(refundedTTC);
  const netPaidTTC = roundMoney(Math.max(0, paidTTC - refundedTTC));
  const remainingTTC = roundMoney(Math.max(0, totalTTC - netPaidTTC));

  const hasAnyPayment = paidTTC > 0.005;
  const isFullyPaid = totalTTC > 0 && remainingTTC <= 0.01;
  const isDepositSettled =
    paymentConfig.planType === 'acompte' && netPaidTTC + 0.01 >= depositTTC;

  const hasDeclaredRequest = paymentRequests.some((r) => r.status === 'declare');
  const hasPendingRequest = paymentRequests.some((r) => r.status === 'en_attente');
  const hasExpiredRequest =
    !hasPendingRequest &&
    !hasDeclaredRequest &&
    paymentRequests.some((r) => r.status === 'expire');
  const hasFailedRequest =
    !hasPendingRequest &&
    !hasDeclaredRequest &&
    (paymentRequests.some((r) => r.status === 'echec') ||
      payments.some((t) => t.kind === 'echec'));
  const hasFailedOnly = !hasAnyPayment && hasFailedRequest;

  let derivedStatus: PaymentStatus = 'non_demande';
  if (paidTTC > 0.005 && netPaidTTC <= 0.01 && refundedTTC > 0.005) {
    derivedStatus = 'rembourse';
  } else if (isFullyPaid) {
    derivedStatus = 'paye';
  } else if (hasDeclaredRequest) {
    derivedStatus = 'paiement_declare';
  } else if (netPaidTTC > 0.005) {
    derivedStatus = 'partiellement_paye';
  } else if (hasPendingRequest) {
    derivedStatus = 'en_attente';
  } else if (hasFailedRequest) {
    derivedStatus = 'echec';
  } else if (hasExpiredRequest) {
    derivedStatus = 'expire';
  }

  const canShipWithoutWarning =
    !requireFullBeforeShipment ||
    isFullyPaid ||
    (paymentConfig.planType === 'acompte' &&
      paymentConfig.balanceDue === 'a_la_livraison' &&
      isDepositSettled);

  return {
    totalHT,
    totalTTC,
    vatRate: est?.vatRate ?? 0.2,
    depositTTC,
    balanceTargetTTC,
    paidTTC,
    refundedTTC,
    netPaidTTC,
    remainingTTC,
    hasAnyPayment,
    isDepositSettled,
    isFullyPaid,
    hasPendingRequest,
    hasDeclaredRequest,
    hasFailedOnly,
    derivedStatus,
    canShipWithoutWarning,
  };
}

/** True once the client has settled the full total or (in acompte mode) the required deposit */
export function isPaidEnoughToProcess(est: Estimation, summary: PaymentSummary): boolean {
  if (summary.isFullyPaid) return true;
  const paymentConfig = normalizePaymentConfig(est?.paymentConfig);
  return (
    paymentConfig.planType === 'acompte' &&
    summary.netPaidTTC > 0.005 &&
    summary.isDepositSettled
  );
}

/** Returns initial validity deadline (createdAt + defaultDays), or now + defaultDays if already past */
export function computeResetValidityIso(
  createdAtIso: string,
  defaultValidityDays: number,
  nowMs = Date.now(),
): string {
  const daysMs = Math.max(1, defaultValidityDays) * 86400000;
  const createdMs = new Date(createdAtIso).getTime();
  const originalMs = Number.isFinite(createdMs) ? createdMs + daysMs : nowMs + daysMs;
  return new Date(originalMs > nowMs ? originalMs : nowMs + daysMs).toISOString();
}

export function isValidityModified(
  expiresAtIso: string,
  createdAtIso: string,
  defaultValidityDays: number,
  nowMs = Date.now(),
): boolean {
  const expMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expMs)) return false;
  const resetIso = computeResetValidityIso(createdAtIso, defaultValidityDays, nowMs);
  const resetMs = new Date(resetIso).getTime();
  return (
    expiresAtIso.slice(0, 10) !== resetIso.slice(0, 10) &&
    Math.abs(expMs - resetMs) >= 12 * 3600_000
  );
}

export function makeProvisionalToken(): string {
  return `pxt_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 8)}`;
}

export function makeSecureClientUrl(token: string, estimationNumber?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://espace.pixiatech.fr';
  const suffix = estimationNumber ? `&dossier=${encodeURIComponent(estimationNumber)}` : '';
  return `${origin}/?acces=${encodeURIComponent(token)}${suffix}`;
}

export function makePaymentUrl(invoiceNumber: string): string {
  const ref = invoiceNumber.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `https://paiement.pixiatech.fr/reglement/${ref}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Deduplicates strictly by lowercase e-mail; never creates a second customer for the same address */
export function findOrCreateCustomer(
  customers: Customer[],
  client: ClientInfo,
  nowIso: string,
  validityDays: number,
  preferredCustomerId?: string,
): {customer: Customer; customers: Customer[]; created: boolean} {
  const normalized = normalizeEmail(client.email);
  const byId = preferredCustomerId
    ? customers.find((c) => c.id === preferredCustomerId)
    : undefined;
  const byEmail = normalized
    ? customers.find((c) => normalizeEmail(c.email) === normalized)
    : undefined;
  // Prefer an already-active record when both exist so active accounts never downgrade to provisional.
  const existing =
    byEmail?.accessStatus === 'active'
      ? byEmail
      : byId?.accessStatus === 'active'
        ? byId
        : (byEmail ?? byId);

  const expiresIso = new Date(
    new Date(nowIso).getTime() + validityDays * 86400000,
  ).toISOString();

  const shippingInput = (client?.address ?? (client as any)?.shippingAddress ?? '').trim();
  const billingInput = (
    client?.sameBillingAsShipping
      ? shippingInput
      : (client?.billingAddress ?? shippingInput)
  ).trim();
  const nameInput = (client?.name ?? '').trim();
  const companyInput = (client?.company ?? '').trim();
  const phoneInput = (client?.phone ?? '').trim();

  if (existing) {
    const keepActive = existing.accessStatus === 'active';
    const updated: Customer = {
      ...existing,
      name: nameInput || existing.name,
      company: companyInput || existing.company,
      phone: phoneInput || existing.phone,
      shippingAddress: shippingInput || existing.shippingAddress,
      billingAddress: billingInput || existing.billingAddress,
      emailVerified: keepActive ? true : (existing.emailVerified || Boolean(client?.emailVerified)),
      accessStatus: keepActive ? 'active' : existing.accessStatus,
      ...(keepActive ? {provisionalExpiresAt: undefined} : {}),
      updatedAt: nowIso,
    };
    return {
      customer: updated,
      customers: customers.map((c) => (c.id === existing.id ? updated : c)),
      created: false,
    };
  }

  const shipping = shippingInput;
  const billing = billingInput || shipping;

  const createdCustomer: Customer = {
    id: makeId('cus'),
    email: normalized || `prospect-${Date.now().toString(36)}@client.local`,
    name: nameInput || 'Client',
    company: companyInput,
    phone: phoneInput,
    billingAddress: billing,
    shippingAddress: shipping,
    emailVerified: Boolean(client?.emailVerified),
    accessStatus: 'provisional',
    provisionalToken: makeProvisionalToken(),
    provisionalExpiresAt: expiresIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    customer: createdCustomer,
    customers: [createdCustomer, ...customers],
    created: true,
  };
}

function normLabel(v?: string | null): string {
  return (v ?? '').trim().toLowerCase();
}

/**
 * Resolves the exact Customer for an estimation without collapsing distinct
 * companies/clients that happen to share an e-mail address (or lack customerId).
 */
export function resolveCustomerForEstimation(
  est: Estimation,
  customers: Customer[],
  isApprovedOrder = false,
): {customer: Customer; isFallback: boolean} {
  if (est.customerId) {
    const byId = customers.find((c) => c.id === est.customerId);
    if (byId) return {customer: byId, isFallback: false};
  }

  const email = normalizeEmail(est.client?.email ?? '');
  const estCompany = normLabel(est.client?.company);
  const estName = normLabel(est.client?.name);

  if (email) {
    const byEmailAndIdentity = customers.find((c) => {
      if (normalizeEmail(c.email) !== email) return false;
      const cCompany = normLabel(c.company);
      const cName = normLabel(c.name);
      if (estCompany && cCompany) return cCompany === estCompany;
      if (estCompany || cCompany) return false;
      if (estName && cName) return cName === estName;
      return true;
    });
    if (byEmailAndIdentity) return {customer: byEmailAndIdentity, isFallback: false};
  }

  const fallbackId = est.customerId || `cus-dossier-${est.id}`;
  const existingFallback = customers.find((c) => c.id === fallbackId);
  if (existingFallback) return {customer: existingFallback, isFallback: false};

  const fallbackCus: Customer = {
    id: fallbackId,
    name: est.client?.name || 'Client',
    company: est.client?.company || '',
    email: est.client?.email || `${fallbackId}@pixiatech.example`,
    phone: est.client?.phone || '',
    billingAddress: est.client?.billingAddress || est.client?.address || '',
    shippingAddress: est.client?.address || est.client?.billingAddress || '',
    emailVerified: Boolean(est.client?.emailVerified),
    accessStatus: isApprovedOrder ? 'active' : 'provisional',
    activatedAt: isApprovedOrder ? est.orderCreatedAt || est.updatedAt || est.createdAt : undefined,
    provisionalToken: `tok-${fallbackId}`,
    provisionalExpiresAt: isApprovedOrder
      ? undefined
      : new Date(Date.now() + 30 * 86_400_000).toISOString(),
    createdAt: est.createdAt,
    updatedAt: est.updatedAt,
  };
  return {customer: fallbackCus, isFallback: true};
}

export function doesEstimationBelongToCustomer(est: Estimation, customer: Customer | null): boolean {
  if (!customer) return false;
  if (est.customerId && est.customerId === customer.id) return true;
  if (`cus-dossier-${est.id}` === customer.id) return true;
  if (est.customerId) return false;

  const estEmail = normalizeEmail(est.client?.email ?? '');
  const cusEmail = normalizeEmail(customer.email);
  if (!estEmail || !cusEmail || estEmail !== cusEmail) return false;

  const estCompany = normLabel(est.client?.company);
  const cusCompany = normLabel(customer.company);
  if (estCompany && cusCompany) return estCompany === cusCompany;
  if (estCompany || cusCompany) return false;
  return normLabel(est.client?.name) === normLabel(customer.name);
}

export function isActiveEstimateStatus(status: EstimationStatus): boolean {
  return status !== 'corbeille' && status !== 'archive';
}

/** Paid estimates (even partially) and already-ordered/archived/trashed records never auto-expire */
export function isEstimationEligibleForExpiration(est: Estimation, nowMs: number): boolean {
  if (!est || (est.status !== 'en_attente' && est.status !== 'traite' && est.status !== 'retourne')) {
    return false;
  }
  if (est.isLocked || est.expiredAt || est.orderNumber || !est.expiresAt) return false;
  const summary = computePaymentSummary(est);
  if (summary.hasAnyPayment) return false;
  const exp = new Date(est.expiresAt).getTime();
  if (Number.isNaN(exp)) return false;
  return nowMs > exp;
}

export function canDeactivateProvisionalCustomer(
  customer: Customer,
  allEstimations: Estimation[],
): boolean {
  if (customer.accessStatus !== 'provisional') return false;
  const linked = allEstimations.filter((e) => e.customerId === customer.id);
  const hasOtherActive = linked.some((e) => isActiveEstimateStatus(e.status));
  const hasAnyPaidOrOrder = linked.some(
    (e) => Boolean(e.orderNumber) || computePaymentSummary(e).hasAnyPayment,
  );
  return !hasOtherActive && !hasAnyPaidOrOrder;
}

export function nextEstimationCode(existing: Estimation[], year = 2026): string {
  let max = 150;
  for (const item of existing) {
    const m = item.number.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return `EST-${year}-${String(max + 1).padStart(4, '0')}`;
}

export function nextOrderNumber(existing: Estimation[], year = 2026): string {
  let max = 150;
  for (const item of existing) {
    if (!item.orderNumber) continue;
    const m = item.orderNumber.match(/(\d+)$/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return `CMD-${year}-${String(max + 1).padStart(4, '0')}`;
}

export function nextInvoiceNumber(
  existing: Estimation[],
  isCreditNote = false,
  year = 2026,
): string {
  const prefix = isCreditNote ? 'FAV' : 'FAC';
  let max = isCreditNote ? 0 : 100;
  for (const est of existing) {
    for (const inv of est.invoices ?? []) {
      if (!inv.number.startsWith(prefix)) continue;
      const m = inv.number.match(/(\d+)$/);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > max) max = n;
      }
    }
  }
  return `${prefix}-${year}-${String(max + 1).padStart(4, '0')}`;
}

export function buildEstimateVersionSnapshot(
  est: Estimation,
  version: number,
  authorName: string,
  nowIso: string,
  opts?: {sentAt?: string; note?: string},
): EstimateVersion {
  const totals = computeTotals(est);
  const start = est.leadTime?.startDate || toYmd(new Date(nowIso));
  const supDays = est.leadTime?.supplierLeadDays ?? 10;
  const intDays = est.directDelivery ? 0 : (est.leadTime?.internalLeadDays ?? 5);
  const totalDays = supDays + intDays;
  const announced =
    est.leadTime?.recalculatedClientDate ||
    est.leadTime?.initialPromisedDate ||
    addDays(start, totalDays, est.leadTime?.calendarMode ?? 'ouvrables');

  return {
    version,
    createdAt: nowIso,
    sentAt: opts?.sentAt,
    authorName,
    note: opts?.note,
    totalHT: roundMoney(totals.totalHT),
    totalTTC: roundMoney(totals.totalTTC),
    supplierLeadDays: supDays,
    internalLeadDays: est.leadTime?.internalLeadDays ?? 5,
    announcedDeliveryDate: announced,
    products: (est.products ?? []).map((p) => ({...p})),
    globalDiscountType: est.globalDiscountType,
    globalDiscountValue: est.globalDiscountValue,
    shippingFeeHT: est.shippingFeeHT,
    installationFeeHT: est.installationFeeHT,
    vatRate: est.vatRate,
    clientNotes: est.clientNotes,
  };
}

export function receiptToTrackingMirror(receipt: LogisticsReceipt): TrackingInfo {
  return {
    carrier: receipt.carrier,
    trackingNumber: receipt.trackingNumber,
    destination: receipt.destination,
    shippedDate: receipt.shippedDate,
    estimatedDeliveryDate: receipt.estimatedDeliveryDate,
    receivedDate: receipt.actualReceiptDate,
    events: receipt.events,
  };
}

export function canSeePurchasePrices(role: UserRole, settings: PixiaTechSettings): boolean {
  if (role === 'admin') return true;
  if (role === 'fournisseur') return true;
  if (role === 'commercial') return settings.commercialCanSeePurchasePrices;
  return false;
}

export function canManagePayments(role: UserRole): boolean {
  return role === 'admin' || role === 'commercial';
}

export function canManageLogistics(role: UserRole): boolean {
  return role === 'admin' || role === 'commercial' || role === 'entrepot';
}

export function canDeleteOrTrash(role: UserRole): boolean {
  return role === 'admin' || role === 'commercial';
}

export interface ClientOrderStage {
  step: 1 | 2 | 3 | 4;
  label: string;
  detail: string;
  completed: boolean;
}

/** Simplified 4-step view for the customer portal — never exposes internal Leg A/B split or supplier */
export function getClientOrderStage(est: Estimation): ClientOrderStage {
  if (est.clientConfirmedReceiptAt) {
    return {
      step: 4,
      label: 'Réception confirmée',
      detail: 'Votre commande a été livrée et confirmée.',
      completed: true,
    };
  }
  const primary = est.shipments[0];
  if (est.status === 'livraison_client' || primary) {
    if (primary?.status === 'livree') {
      return {
        step: 4,
        label: 'Livrée',
        detail: 'Merci de confirmer la bonne réception de votre commande.',
        completed: false,
      };
    }
    if (primary?.status === 'expediee' || primary?.status === 'en_livraison') {
      return {
        step: 3,
        label: primary.status === 'en_livraison' ? 'En cours de livraison' : 'Expédiée vers vous',
        detail: primary.appointmentDate
          ? `Rendez-vous planifié (${primary.appointmentSlot || 'horaire confirmé'}).`
          : primary.carrier
            ? `Acheminement via ${primary.carrier}.`
            : 'Votre commande est en route vers votre adresse.',
        completed: false,
      };
    }
    if (
      primary?.status === 'a_preparer' ||
      primary?.status === 'en_preparation' ||
      primary?.status === 'prete'
    ) {
      return {
        step: 2,
        label: 'Préparation en cours',
        detail: 'Nos équipes préparent et contrôlent votre matériel avant départ.',
        completed: false,
      };
    }
  }
  if (
    est.status === 'en_livraison' ||
    est.status === 'livre' ||
    est.status === 'reception_confirmee'
  ) {
    return {
      step: 2,
      label: 'Préparation en cours',
      detail: 'Votre commande est en cours de préparation et de contrôle qualité.',
      completed: false,
    };
  }
  return {
    step: 1,
    label: 'Commande confirmée',
    detail: 'Votre paiement a été validé. Votre commande est prise en charge.',
    completed: false,
  };
}
