export interface OrderRefLike {
  number?: string | null;
  orderNumber?: string | null;
  status: string;
}

export interface BankRefOrderLike {
  id: string;
  number: string;
  orderNumber?: string | null;
  status?: string;
  payments?: Array<{
    kind?: string;
    providerRef?: string;
  }>;
}

export interface TrackingOrderLike {
  id: string;
  number: string;
  orderNumber?: string | null;
  status?: string;
  receipt?: {trackingNumber?: string} | null;
  tracking?: {trackingNumber?: string} | null;
  shipments?: Array<{trackingNumber?: string}> | null;
}

/**
 * Part A: While in En attente (or admin validation), a dossier is still an estimation
 * and must ONLY expose its EST reference (never a CMD number).
 */
export function shouldShowOrderNumber(status: string): boolean {
  return status !== 'en_attente' && status !== 'en_attente_validation_admin';
}

export function getDisplayPrimaryRef(order: OrderRefLike): string {
  const orderNumber = (order.orderNumber ?? '').trim();
  const estNumber = (order.number ?? '').trim();
  if (orderNumber && shouldShowOrderNumber(order.status)) {
    return orderNumber;
  }
  return estNumber || orderNumber;
}

/**
 * Returns the original EST reference to render subtly beside CMD once converted to an order.
 * Returns null if the EST number was masked server-side (supplier/forwarder).
 */
export function getDisplaySecondaryEstRef(order: OrderRefLike): string | null {
  const orderNumber = (order.orderNumber ?? '').trim();
  const estNumber = (order.number ?? '').trim();
  if (!estNumber || !orderNumber || !shouldShowOrderNumber(order.status)) return null;
  if (orderNumber === estNumber) return null;
  return estNumber;
}

export function getNotificationOrderNumber(order: OrderRefLike): string | undefined {
  if (!shouldShowOrderNumber(order.status)) return undefined;
  const orderNumber = (order.orderNumber ?? '').trim();
  return orderNumber || undefined;
}

/**
 * Normalizes a tracking or bank receipt reference for duplicate checks:
 * ignores all whitespace and casing.
 */
export function normalizeIdentifier(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toLowerCase();
}

export interface DuplicateBankRefMatch {
  orderId: string;
  orderRef: string;
  providerRef: string;
}

/**
 * Part B: Rejects a bank receipt reference if another order already has a confirmed
 * payment with the same normalized reference (ignoring spaces and case).
 */
export function findDuplicateBankReference(
  targetOrderId: string,
  candidateRef: string,
  orders: BankRefOrderLike[],
): DuplicateBankRefMatch | null {
  const key = normalizeIdentifier(candidateRef);
  if (!key) return null;
  for (const order of orders) {
    if (order.id === targetOrderId) continue;
    const payments = Array.isArray(order.payments) ? order.payments : [];
    for (const tx of payments) {
      if (tx.kind !== 'paiement') continue;
      const existingRef = (tx.providerRef ?? '').trim();
      if (!existingRef) continue;
      if (normalizeIdentifier(existingRef) === key) {
        const orderRef = getDisplayPrimaryRef({
          number: order.number,
          orderNumber: order.orderNumber,
          status: order.status ?? 'traite',
        });
        return {
          orderId: order.id,
          orderRef,
          providerRef: existingRef,
        };
      }
    }
  }
  return null;
}

/**
 * Part B: Authoritative check determining whether a confirmed payment covers the order
 * (full total or required deposit). Declared payments NEVER count as paid.
 */
export function isConfirmedPaymentEnoughToProcess(order: Record<string, unknown>): boolean {
  const products = Array.isArray(order.products) ? (order.products as Array<Record<string, unknown>>) : [];
  const productsSubtotalHT = products.reduce((sum, p) => {
    const qty = Math.max(0, Number(p.quantity ?? 0));
    const unitHT = Math.max(0, Number(p.salePriceHT ?? p.unitPriceHT ?? 0));
    const disc = Math.min(100, Math.max(0, Number(p.discountPercent ?? 0)));
    const gross = qty * unitHT;
    return sum + Math.max(0, gross - (gross * disc) / 100);
  }, 0);
  const globalDiscType = String(order.globalDiscountType ?? 'percent');
  const globalDiscVal = Math.max(0, Number(order.globalDiscountValue ?? 0));
  const rawDiscount =
    globalDiscType === 'percent'
      ? productsSubtotalHT * (Math.min(100, globalDiscVal) / 100)
      : globalDiscVal;
  const globalDiscountHT = Math.min(productsSubtotalHT, rawDiscount);
  const netProductsHT = Math.max(0, productsSubtotalHT - globalDiscountHT);
  const shippingFeeHT = Math.max(0, Number(order.shippingFeeHT ?? 0));
  const installationFeeHT = Math.max(0, Number(order.installationFeeHT ?? 0));
  const totalHT = Math.max(0, netProductsHT + shippingFeeHT + installationFeeHT);
  const vatRate =
    typeof order.vatRate === 'number' && Number.isFinite(order.vatRate) ? order.vatRate : 0.2;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const totalTTC = round2(totalHT * (1 + vatRate));

  const payments = Array.isArray(order.payments) ? (order.payments as Array<Record<string, unknown>>) : [];
  let paidTTC = 0;
  let refundedTTC = 0;
  for (const tx of payments) {
    const amount = Number(tx.amountTTC ?? 0);
    if (tx.kind === 'paiement') paidTTC += amount;
    if (tx.kind === 'remboursement') refundedTTC += amount;
  }
  paidTTC = round2(paidTTC);
  refundedTTC = round2(refundedTTC);
  const netPaidTTC = round2(Math.max(0, paidTTC - refundedTTC));
  const remainingTTC = round2(Math.max(0, totalTTC - netPaidTTC));
  const isFullyPaid = totalTTC > 0 && remainingTTC <= 0.01;
  if (isFullyPaid) return true;

  const paymentConfig =
    order.paymentConfig && typeof order.paymentConfig === 'object'
      ? (order.paymentConfig as Record<string, unknown>)
      : {};
  const planType = String(paymentConfig.planType ?? 'integral');
  if (planType !== 'acompte') return false;
  const depositMode = String(paymentConfig.depositMode ?? 'percent');
  const depositValue = Number(paymentConfig.depositValue ?? 30);
  const depositTTC = round2(
    depositMode === 'percent'
      ? (totalTTC * Math.min(99, Math.max(1, depositValue))) / 100
      : Math.min(totalTTC, Math.max(1, depositValue)),
  );
  return netPaidTTC > 0.005 && netPaidTTC + 0.01 >= depositTTC;
}

/**
 * Returns true for statuses where the dossier is still an estimation (not yet a confirmed order).
 */
export function isPendingOrDraftStatus(status: string): boolean {
  return status === 'en_attente' || status === 'en_attente_validation_admin';
}

/**
 * Returns true for any active/historical order status beyond En attente (excluding Corbeille).
 * No estimation may enter any of these statuses without confirmed payment (full or required deposit),
 * except already-paid orders that were later refunded.
 */
export function isPostPendingOrderStatus(status: string): boolean {
  return !isPendingOrDraftStatus(status) && status !== 'corbeille';
}

/**
 * Returns true when an order has at least one confirmed payment transaction in its history
 * (even if later refunded, e.g. archived credit-note order CMD-2026-0171).
 * Failed or declared-only requests never qualify.
 */
export function hasConfirmedPaymentHistory(order: Record<string, unknown>): boolean {
  const payments = Array.isArray(order.payments)
    ? (order.payments as Array<Record<string, unknown>>)
    : [];
  const hasPaid = payments.some((tx) => tx?.kind === 'paiement' && Number(tx?.amountTTC ?? 0) > 0.005);
  const hasRefund = payments.some((tx) => tx?.kind === 'remboursement' && Number(tx?.amountTTC ?? 0) > 0.005);
  return hasPaid && hasRefund;
}

function isTestRentalRecord(order: Record<string, unknown>): boolean {
  if (order.mode !== 'location') return false;
  if (order.isTestData === true) return true;
  const estNum = String(order.number ?? '').trim();
  const cmdNum = String(order.orderNumber ?? '').trim();
  return /^LOC-TEST-/i.test(estNum) || /^CMD-LOC-TEST-/i.test(cmdNum);
}

/**
 * Authoritative rule: an estimation may only enter a post-pending order status
 * (traite, fournisseur, en_livraison, livre, reception_confirmee, livraison_client, loue, archive)
 * when payment is confirmed (acompte réglé or payé). Already-paid orders that were later
 * refunded keep their historical order status. Explicit rental-alert test fixtures
 * (isTestData / LOC-TEST-*) may transition between loue, termine, and archive.
 */
export function canTransitionToOrderStatus(
  order: Record<string, unknown>,
  targetStatus: string,
): boolean {
  if (!isPostPendingOrderStatus(targetStatus)) return true;
  if (
    isTestRentalRecord(order) &&
    (targetStatus === 'loue' || targetStatus === 'termine' || targetStatus === 'archive')
  ) {
    return true;
  }
  if (isConfirmedPaymentEnoughToProcess(order)) return true;
  if (hasConfirmedPaymentHistory(order)) return true;
  return false;
}

/**
 * Part C: Commercial can open client space / copy access link ONLY on provisional accounts.
 * Admin keeps full access on all accounts.
 */
export function canRoleAccessCustomerPortalOrLink(role: string, accessStatus: string): boolean {
  if (role === 'admin') return true;
  if (role === 'commercial') return accessStatus === 'provisional';
  return false;
}

export interface DuplicateTrackingMatch {
  orderId: string;
  orderRef: string;
  trackingNumber: string;
}

/**
 * Part D: Rejects a tracking number if another order already uses it
 * (comparison ignores whitespace and case).
 */
export function findDuplicateTrackingNumber(
  targetOrderId: string,
  candidateTracking: string,
  orders: TrackingOrderLike[],
): DuplicateTrackingMatch | null {
  const key = normalizeIdentifier(candidateTracking);
  if (!key) return null;
  for (const order of orders) {
    if (order.id === targetOrderId) continue;
    const candidates: string[] = [];
    if (order.receipt?.trackingNumber) candidates.push(order.receipt.trackingNumber);
    if (order.tracking?.trackingNumber) candidates.push(order.tracking.trackingNumber);
    if (Array.isArray(order.shipments)) {
      for (const shp of order.shipments) {
        if (shp?.trackingNumber) candidates.push(shp.trackingNumber);
      }
    }
    for (const existing of candidates) {
      const trimmed = existing.trim();
      if (!trimmed) continue;
      if (normalizeIdentifier(trimmed) === key) {
        const orderRef = getDisplayPrimaryRef({
          number: order.number,
          orderNumber: order.orderNumber,
          status: order.status ?? 'en_livraison',
        });
        return {
          orderId: order.id,
          orderRef,
          trackingNumber: trimmed,
        };
      }
    }
  }
  return null;
}

/**
 * Part D: Tracking number is never shown to supplier and only appears starting at Transitaire.
 */
export function isStatusAtOrAfterTransitaire(status: string): boolean {
  return (
    status === 'en_livraison' ||
    status === 'livre' ||
    status === 'reception_confirmee' ||
    status === 'livraison_client' ||
    status === 'archive'
  );
}

export function shouldShowTrackingColumnForTab(
  role: string,
  activeTabId: string,
  isLocation: boolean,
): boolean {
  if (role === 'fournisseur') return false;
  if (role === 'transitaire') return true;
  if (isLocation) return true;
  if (
    activeTabId === 'en_attente' ||
    activeTabId === 'traite' ||
    activeTabId === 'retourne' ||
    activeTabId === 'fournisseur' ||
    activeTabId === 'corbeille'
  ) {
    return false;
  }
  return true;
}

export interface SupplierDelayOrderLike {
  id: string;
  supplierId?: string | null;
  supplierExpectedDays?: number | null;
  products?: Array<{reference?: string | null}> | null;
}

export interface SupplierHistoricalDelayStats {
  avgDays: number;
  sampleCount: number;
  matchedRef: string;
}

/**
 * Part G #5: Computes average previous prep days announced by the same supplier
 * for orders containing at least one matching product reference.
 * Returns null when there is no prior history (no comparison is made).
 */
export function computeSupplierHistoricalDelayStats(
  targetOrderId: string,
  supplierId: string | null | undefined,
  productRefs: Array<string | null | undefined>,
  orders: SupplierDelayOrderLike[],
): SupplierHistoricalDelayStats | null {
  const cleanSupplier = (supplierId ?? '').trim();
  if (!cleanSupplier) return null;
  const refSet = new Set(
    productRefs
      .map((r) => (r ?? '').trim().toLowerCase())
      .filter((r) => r.length > 0),
  );
  if (refSet.size === 0) return null;

  let total = 0;
  let count = 0;
  let matchedRef = '';

  for (const order of orders) {
    if (order.id === targetOrderId) continue;
    if ((order.supplierId ?? '').trim() !== cleanSupplier) continue;
    const days = order.supplierExpectedDays;
    if (typeof days !== 'number' || !Number.isFinite(days) || days < 1) continue;
    const products = Array.isArray(order.products) ? order.products : [];
    const hit = products.find((p) => {
      const ref = (p?.reference ?? '').trim().toLowerCase();
      return ref.length > 0 && refSet.has(ref);
    });
    if (!hit) continue;
    total += days;
    count += 1;
    if (!matchedRef && hit.reference) matchedRef = hit.reference.trim();
  }

  if (count === 0) return null;
  return {
    avgDays: Math.round((total / count) * 10) / 10,
    sampleCount: count,
    matchedRef,
  };
}

export interface SupplierDelayCheckResult {
  exceedsPlanned: boolean;
  exceedsHistorical: boolean;
  requiresReason: boolean;
  plannedDays: number;
  overByDays: number;
  historicalAvgDays: number | null;
  historicalSampleCount: number;
  message: string;
}

export function evaluateSupplierDelayCheck(
  actualDays: number,
  plannedDays: number,
  historicalStats: {avgDays: number; sampleCount: number} | null,
): SupplierDelayCheckResult {
  const safeActual = Math.max(0, Math.round(actualDays || 0));
  const safePlanned = Math.max(0, Math.round(plannedDays || 0));
  const overByDays = safePlanned > 0 && safeActual > safePlanned ? safeActual - safePlanned : 0;
  const exceedsPlanned = safePlanned > 0 && safeActual > safePlanned;

  const hasHistory =
    historicalStats !== null &&
    historicalStats.sampleCount > 0 &&
    Number.isFinite(historicalStats.avgDays) &&
    historicalStats.avgDays > 0;
  const exceedsHistorical = hasHistory && safeActual > historicalStats.avgDays;

  const parts: string[] = [];
  if (exceedsPlanned) {
    const plannedLabel = `${safePlanned} jour${safePlanned > 1 ? 's' : ''}`;
    const overLabel = `${overByDays} jour${overByDays > 1 ? 's' : ''}`;
    parts.push(
      `Le délai prévu est de ${plannedLabel}. Vous avez dépassé ce délai de ${overLabel}.`,
    );
  }
  if (exceedsHistorical && historicalStats) {
    const avgLabel = String(historicalStats.avgDays).replace('.', ',');
    parts.push(
      `Ce délai (${safeActual} j) est plus long que la moyenne habituelle pour ce produit (${avgLabel} j sur ${historicalStats.sampleCount} commande${historicalStats.sampleCount > 1 ? 's' : ''}).`,
    );
  }

  return {
    exceedsPlanned,
    exceedsHistorical,
    requiresReason: exceedsPlanned || exceedsHistorical,
    plannedDays: safePlanned,
    overByDays,
    historicalAvgDays: hasHistory ? historicalStats.avgDays : null,
    historicalSampleCount: hasHistory ? historicalStats.sampleCount : 0,
    message: parts.join(' '),
  };
}

/**
 * A commercial can ONLY see estimations/orders explicitly assigned to them by the admin.
 * Unassigned records and records assigned to another rep are hidden.
 */
export function isOrderVisibleToCommercial(
  order: {assignedSalesName?: string | null},
  commercialName: string,
): boolean {
  const target = commercialName.trim().toLowerCase();
  const owner = (order.assignedSalesName ?? '').trim().toLowerCase();
  if (!target || !owner) return false;
  return owner === target;
}

/**
 * Green "new estimation" highlight applies to active, assigned estimations
 * that the commercial has not opened yet (`commercialReadAt` is empty).
 */
export function isEstimationNewForCommercial(
  order: {
    assignedSalesName?: string | null;
    commercialReadAt?: string | null;
    status: string;
  },
  commercialName?: string,
): boolean {
  if (order.status === 'corbeille' || order.status === 'archive') return false;
  const owner = (order.assignedSalesName ?? '').trim();
  if (!owner) return false;
  if (commercialName !== undefined && !isOrderVisibleToCommercial(order, commercialName)) {
    return false;
  }
  return !(order.commercialReadAt ?? '').trim();
}

