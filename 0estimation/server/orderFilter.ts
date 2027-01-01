import {
  DEFAULT_WAREHOUSE_ADDRESS,
  SHAREABLE_SECTIONS,
  clonePermissions,
  isTransmittedOrderStatus,
  type DeliveryDestination,
  type OrderSharePermissions,
  type RecipientRole,
  type ShareableSectionKey,
} from '../src/shared/permissions.ts';
import {
  extractSharedQuestionNotes,
  type ChecklistTemplatesConfig,
} from '../src/shared/checklist.ts';

type AnyRecord = Record<string, unknown>;

const SUPPLIER_ALLOWED_HISTORY_ACTIONS = new Set([
  'creation',
  'transmission',
  'retour',
  'expedition',
  'enlevement',
  'livraison',
  'reception',
  'suivi',
  'message',
  'verrouillage',
]);

const FORWARDER_ALLOWED_HISTORY_ACTIONS = new Set([
  'transmission',
  'expedition',
  'enlevement',
  'livraison',
  'reception',
  'suivi',
]);

const SAFE_DETAILS_ACTIONS = new Set(['enlevement', 'livraison', 'reception', 'suivi', 'expedition']);

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asRecord(value: unknown): AnyRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as AnyRecord) : null;
}

function sanitizeTrackingEvents(rawEvents: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(rawEvents)) return [];
  const result: Array<Record<string, unknown>> = [];
  for (const item of rawEvents) {
    const rec = asRecord(item);
    if (!rec) continue;
    const entry: Record<string, unknown> = {
      id: asString(rec.id),
      date: asString(rec.date),
      label: asString(rec.label),
      authorName: asString(rec.authorName),
    };
    if (typeof rec.location === 'string' && rec.location.length > 0) {
      entry.location = rec.location;
    }
    result.push(entry);
  }
  return result;
}

function sanitizeHistory(
  rawHistory: unknown,
  recipientRole: RecipientRole,
  canSeeClientIdentity: boolean,
): Array<Record<string, unknown>> {
  if (!Array.isArray(rawHistory)) return [];
  const allowedActions =
    recipientRole === 'supplier'
      ? SUPPLIER_ALLOWED_HISTORY_ACTIONS
      : FORWARDER_ALLOWED_HISTORY_ACTIONS;

  const out: Array<Record<string, unknown>> = [];
  for (const item of rawHistory) {
    const rec = asRecord(item);
    if (!rec) continue;
    if (rec.internalOnly === true) continue;
    const action = asString(rec.action);
    if (!allowedActions.has(action)) continue;

    const rawAuthor = asRecord(rec.author);
    const authorRole = asString(rawAuthor?.role, 'system');
    const maskClientAuthor = authorRole === 'client' && !canSeeClientIdentity;
    const maskCommercialAuthor = authorRole === 'commercial';

    const author: Record<string, unknown> = {
      id: maskClientAuthor
        ? 'usr-masked'
        : maskCommercialAuthor
          ? 'usr-pixiatech'
          : asString(rawAuthor?.id, 'usr-system'),
      name: maskClientAuthor
        ? 'Client'
        : maskCommercialAuthor
          ? 'Équipe PixiaTech'
          : asString(rawAuthor?.name, 'Système PixiaTech'),
      role: maskCommercialAuthor ? 'admin' : authorRole,
      roleLabel: maskClientAuthor
        ? 'Client'
        : maskCommercialAuthor
          ? 'PixiaTech'
          : asString(rawAuthor?.roleLabel, authorRole),
      phone: '',
      email: '',
      initials: maskClientAuthor
        ? 'CL'
        : maskCommercialAuthor
          ? 'PX'
          : asString(rawAuthor?.initials, 'PX'),
    };
    if (!maskClientAuthor && !maskCommercialAuthor && typeof rawAuthor?.avatarUrl === 'string') {
      author.avatarUrl = rawAuthor.avatarUrl;
    }

    const entry: Record<string, unknown> = {
      id: asString(rec.id),
      timestamp: asString(rec.timestamp),
      author,
      action,
      actionLabel: asString(rec.actionLabel, action),
      fromStatus: typeof rec.fromStatus === 'string' ? rec.fromStatus : null,
      toStatus: asString(rec.toStatus),
    };

    // Only expose details on explicitly safe logistics milestones (never raw transmission notes, prices, or client fields).
    if (SAFE_DETAILS_ACTIONS.has(action) && typeof rec.details === 'string' && rec.details.trim()) {
      entry.details = rec.details;
    } else if (action === 'retour' && recipientRole === 'supplier' && typeof rec.details === 'string') {
      entry.details = rec.details;
    }

    out.push(entry);
  }
  return out;
}

/**
 * Strict allowlist serializer for external partners (supplier / forwarder).
 * Never spreads the raw order object: ungranted and "Jamais partagé" fields are
 * completely absent from the returned JSON structure.
 */
export function filterOrderForRecipient(
  rawOrder: AnyRecord,
  orderPerms: OrderSharePermissions,
  recipientRole: RecipientRole,
  warehouseAddress?: string,
  checklistTemplates?: ChecklistTemplatesConfig,
): Record<string, unknown> {
  const perms = clonePermissions(
    recipientRole === 'supplier' ? orderPerms.supplier : orderPerms.forwarder,
  );
  const status = asString(rawOrder.status, 'en_attente');
  const transmitted =
    isTransmittedOrderStatus(status) || typeof rawOrder.transmittedAt === 'string';

  const grantedSections: ShareableSectionKey[] = [];
  for (const section of SHAREABLE_SECTIONS) {
    if (!perms[section.key]) continue;
    if (section.key === 'supplierInstructions' && !transmitted) continue;
    grantedSections.push(section.key);
  }
  const grantedSet = new Set<ShareableSectionKey>(grantedSections);

  const destination: DeliveryDestination =
    orderPerms.destination === 'client' ? 'client' : 'warehouse';
  const rawClient = asRecord(rawOrder.client);
  const resolvedWarehouse =
    typeof warehouseAddress === 'string' && warehouseAddress.trim().length > 0
      ? warehouseAddress.trim()
      : DEFAULT_WAREHOUSE_ADDRESS;
  const resolvedDeliveryAddress =
    destination === 'client' ? asString(rawClient?.address) : resolvedWarehouse;
  const resolvedDeliveryLabel =
    destination === 'client' ? 'Adresse client' : 'Entrepôt PixiaTech';

  // Part F #3/#4: NEVER send EST number, currentVersion (v1), or creation channel
  // to supplier or forwarder. Only CMD (orderNumber) is exposed to external partners.
  const filtered: Record<string, unknown> = {
    id: asString(rawOrder.id),
    orderSource: asString(rawOrder.orderSource, 'estimation'),
    mode: asString(rawOrder.mode, 'vente'),
    status,
    createdAt: asString(rawOrder.createdAt),
    updatedAt: asString(rawOrder.updatedAt),
    expiresAt: asString(rawOrder.expiresAt),
    isLocked: recipientRole === 'forwarder' ? true : Boolean(rawOrder.isLocked),
    directDelivery: destination === 'client',
    deliveryDestination: destination,
    unreadForSupplier:
      recipientRole === 'supplier' ? asFiniteNumber(rawOrder.unreadForSupplier, 0) : 0,
    redacted: true,
    grantedSections,
  };

  const orderNumber = asOptionalString(rawOrder.orderNumber);
  if (orderNumber) filtered.orderNumber = orderNumber;
  const orderCreatedAt = asOptionalString(rawOrder.orderCreatedAt);
  if (orderCreatedAt) filtered.orderCreatedAt = orderCreatedAt;
  const supplierId = asOptionalString(rawOrder.supplierId);
  if (supplierId) filtered.supplierId = supplierId;
  const forwarderId = asOptionalString(rawOrder.forwarderId);
  if (forwarderId) filtered.forwarderId = forwarderId;
  const transmittedAt = asOptionalString(rawOrder.transmittedAt);
  if (transmittedAt) filtered.transmittedAt = transmittedAt;
  const supplierReadAt = asOptionalString(rawOrder.supplierReadAt);
  if (supplierReadAt) filtered.supplierReadAt = supplierReadAt;
  const supplierReadyAt = asOptionalString(rawOrder.supplierReadyAt);
  if (supplierReadyAt) filtered.supplierReadyAt = supplierReadyAt;
  if (typeof rawOrder.supplierPrepMaxDays === 'number' && Number.isFinite(rawOrder.supplierPrepMaxDays)) {
    filtered.supplierPrepMaxDays = rawOrder.supplierPrepMaxDays;
  }
  if (typeof rawOrder.supplierExpectedDays === 'number' && Number.isFinite(rawOrder.supplierExpectedDays)) {
    filtered.supplierExpectedDays = rawOrder.supplierExpectedDays;
  }
  const supplierExpectedReadyAt = asOptionalString(rawOrder.supplierExpectedReadyAt);
  if (supplierExpectedReadyAt) filtered.supplierExpectedReadyAt = supplierExpectedReadyAt;
  if (recipientRole === 'supplier') {
    if (
      typeof rawOrder.supplierPlannedLeadDays === 'number' &&
      Number.isFinite(rawOrder.supplierPlannedLeadDays)
    ) {
      filtered.supplierPlannedLeadDays = rawOrder.supplierPlannedLeadDays;
    }
    if (
      typeof rawOrder.supplierHistoryAvgDays === 'number' &&
      Number.isFinite(rawOrder.supplierHistoryAvgDays)
    ) {
      filtered.supplierHistoryAvgDays = rawOrder.supplierHistoryAvgDays;
    }
    if (
      typeof rawOrder.supplierHistorySampleCount === 'number' &&
      Number.isFinite(rawOrder.supplierHistorySampleCount)
    ) {
      filtered.supplierHistorySampleCount = rawOrder.supplierHistorySampleCount;
    }
  }
  const forwarderExpectedArrivalDate = asOptionalString(rawOrder.forwarderExpectedArrivalDate);
  if (forwarderExpectedArrivalDate) filtered.forwarderExpectedArrivalDate = forwarderExpectedArrivalDate;
  const pickedUpAt = asOptionalString(rawOrder.pickedUpAt);
  if (pickedUpAt) filtered.pickedUpAt = pickedUpAt;
  const pickedUpBy = asOptionalString(rawOrder.pickedUpBy);
  if (pickedUpBy) filtered.pickedUpBy = pickedUpBy;
  const deliveredAt = asOptionalString(rawOrder.deliveredAt);
  if (deliveredAt) filtered.deliveredAt = deliveredAt;
  const deliveredBy = asOptionalString(rawOrder.deliveredBy);
  if (deliveredBy) filtered.deliveredBy = deliveredBy;
  const clientConfirmedReceiptAt = asOptionalString(rawOrder.clientConfirmedReceiptAt);
  if (clientConfirmedReceiptAt) filtered.clientConfirmedReceiptAt = clientConfirmedReceiptAt;
  if (recipientRole === 'supplier' && status === 'retourne') {
    const returnReason = asOptionalString(rawOrder.returnReason);
    if (returnReason) filtered.returnReason = returnReason;
  }

  // Client object — strictly empty unless clientIdentity and/or deliveryAddress are granted.
  // billingAddress and sameBillingAsShipping are NEVER included.
  const filteredClient: Record<string, unknown> = {};
  if (grantedSet.has('clientIdentity') && rawClient) {
    filteredClient.name = asString(rawClient.name);
    filteredClient.company = asString(rawClient.company);
    filteredClient.phone = asString(rawClient.phone);
    filteredClient.email = asString(rawClient.email);
    filteredClient.emailVerified = Boolean(rawClient.emailVerified);
  }
  if (grantedSet.has('deliveryAddress')) {
    filteredClient.address = resolvedDeliveryAddress;
    filtered.visibleDeliveryAddress = resolvedDeliveryAddress;
    filtered.visibleDeliveryLabel = resolvedDeliveryLabel;
  }
  filtered.client = filteredClient;

  // Products — strictly omitted unless granted; never includes salePriceHT or discountPercent.
  const rawProducts = Array.isArray(rawOrder.products) ? rawOrder.products : [];
  let computedPurchaseTotal = 0;
  for (const item of rawProducts) {
    const rec = asRecord(item);
    if (!rec) continue;
    computedPurchaseTotal +=
      asFiniteNumber(rec.purchasePriceHT, 0) * asFiniteNumber(rec.quantity, 0);
  }
  computedPurchaseTotal = Math.round(computedPurchaseTotal * 100) / 100;

  // Non-sensitive real product catalog photo visible to both supplier and forwarder
  // even when sitePhoto or detailed productPhotos permissions are hidden.
  let productThumbnailUrl: string | undefined;
  let productThumbnailName: string | undefined;
  for (const item of rawProducts) {
    const rec = asRecord(item);
    if (!rec) continue;
    if (typeof rec.imageUrl === 'string' && rec.imageUrl.trim().length > 0) {
      productThumbnailUrl = rec.imageUrl.trim();
      productThumbnailName = asOptionalString(rec.name) ?? asOptionalString(rec.reference);
      break;
    }
  }
  if (productThumbnailUrl) {
    filtered.productThumbnailUrl = productThumbnailUrl;
    if (productThumbnailName) filtered.productThumbnailName = productThumbnailName;
  }

  if (grantedSet.has('products')) {
    const filteredProducts: Array<Record<string, unknown>> = [];
    for (const item of rawProducts) {
      const rec = asRecord(item);
      if (!rec) continue;
      const line: Record<string, unknown> = {
        id: asString(rec.id),
        reference: asString(rec.reference),
        name: asString(rec.name),
        specs: asString(rec.specs),
        category: asString(rec.category, 'dalle'),
        quantity: asFiniteNumber(rec.quantity, 0),
      };
      if (typeof rec.widthMm === 'number' && Number.isFinite(rec.widthMm)) {
        line.widthMm = rec.widthMm;
      }
      if (typeof rec.heightMm === 'number' && Number.isFinite(rec.heightMm)) {
        line.heightMm = rec.heightMm;
      }
      if (typeof rec.imageUrl === 'string' && rec.imageUrl) {
        line.imageUrl = rec.imageUrl;
      }
      if (grantedSet.has('purchasePriceHT')) {
        line.purchasePriceHT = asFiniteNumber(rec.purchasePriceHT, 0);
      }
      filteredProducts.push(line);
    }
    filtered.products = filteredProducts;
  } else {
    filtered.products = [];
  }

  if (grantedSet.has('purchasePriceHT')) {
    filtered.purchaseTotalHT = computedPurchaseTotal;
  }

  // Lead times — omitted unless granted.
  if (grantedSet.has('leadTimes')) {
    const rawLead = asRecord(rawOrder.leadTime);
    if (rawLead) {
      const leadTime: Record<string, unknown> = {
        supplierLeadDays: asFiniteNumber(rawLead.supplierLeadDays, 0),
        internalLeadDays: asFiniteNumber(rawLead.internalLeadDays, 0),
        calendarMode: rawLead.calendarMode === 'ouvrables' ? 'ouvrables' : 'calendaires',
      };
      for (const dateKey of [
        'startDate',
        'initialPromisedDate',
        'expectedReceiptDate',
        'actualReceiptDate',
        'recalculatedClientDate',
        'actualClientDeliveryDate',
      ]) {
        const val = asOptionalString(rawLead[dateKey]);
        if (val) leadTime[dateKey] = val;
      }
      if (typeof rawLead.prepRemainingDays === 'number' && Number.isFinite(rawLead.prepRemainingDays)) {
        leadTime.prepRemainingDays = rawLead.prepRemainingDays;
      }
      filtered.leadTime = leadTime;
    }
  }

  // Site photo & caption — null unless granted.
  if (grantedSet.has('sitePhoto')) {
    const rawAtt = asRecord(rawOrder.attachment);
    if (rawAtt && typeof rawAtt.url === 'string' && rawAtt.url.length > 0) {
      filtered.attachment = {
        url: rawAtt.url,
        caption: asString(rawAtt.caption),
        fileName: asString(rawAtt.fileName),
      };
    } else {
      filtered.attachment = null;
    }
  } else {
    filtered.attachment = null;
  }

  // Supplier instructions — only after transmission and only when granted.
  if (grantedSet.has('supplierInstructions') && transmitted) {
    const notes = asString(rawOrder.supplierNotes);
    if (notes) filtered.supplierNotes = notes;
  }

  // Per-question checklist notes explicitly shared with this recipient — strictly allowlisted.
  // Never exposes raw checklist, checkboxes, input values, internal notes, or section notes.
  if (transmitted && checklistTemplates) {
    const mode = rawOrder.mode === 'location' ? 'location' : 'vente';
    const sharedNotes = extractSharedQuestionNotes(
      checklistTemplates,
      rawOrder.checklist,
      recipientRole,
      mode,
    );
    if (sharedNotes.length > 0) {
      filtered.sharedQuestionNotes = sharedNotes;
    }
  }

  // Logistics receipt & tracking mirror (destination only if deliveryAddress; ETA only if leadTimes).
  // Part D: Supplier never receives trackingNumber, carrier, or shippedDate.
  const canSeeTracking = recipientRole !== 'supplier';
  const rawReceipt = asRecord(rawOrder.receipt);
  const receiptEvents = sanitizeTrackingEvents(rawReceipt?.events);
  const receipt: Record<string, unknown> = {
    status: asString(rawReceipt?.status, 'creee'),
    carrier: canSeeTracking ? asString(rawReceipt?.carrier) : '',
    trackingNumber: canSeeTracking ? asString(rawReceipt?.trackingNumber) : '',
    shippedDate: canSeeTracking ? asString(rawReceipt?.shippedDate) : '',
    actualReceiptDate: asString(rawReceipt?.actualReceiptDate),
    events: canSeeTracking ? receiptEvents : [],
  };
  if (grantedSet.has('deliveryAddress')) {
    receipt.destination = resolvedDeliveryAddress;
  }
  if (grantedSet.has('leadTimes') || recipientRole === 'forwarder') {
    receipt.estimatedDeliveryDate = asString(
      rawReceipt?.estimatedDeliveryDate ?? rawOrder.forwarderExpectedArrivalDate,
    );
  }
  filtered.receipt = receipt;

  const rawTracking = asRecord(rawOrder.tracking);
  const trackingEvents = sanitizeTrackingEvents(rawTracking?.events ?? rawReceipt?.events);
  const tracking: Record<string, unknown> = {
    carrier: canSeeTracking ? asString(rawTracking?.carrier ?? rawReceipt?.carrier) : '',
    trackingNumber: canSeeTracking
      ? asString(rawTracking?.trackingNumber ?? rawReceipt?.trackingNumber)
      : '',
    receivedDate: asString(rawTracking?.receivedDate ?? rawReceipt?.actualReceiptDate),
    events: canSeeTracking ? trackingEvents : [],
  };
  const shippedDate = canSeeTracking
    ? asOptionalString(rawTracking?.shippedDate ?? rawReceipt?.shippedDate)
    : undefined;
  if (shippedDate) tracking.shippedDate = shippedDate;
  if (grantedSet.has('deliveryAddress')) {
    tracking.destination = resolvedDeliveryAddress;
  }
  if (grantedSet.has('leadTimes') || recipientRole === 'forwarder') {
    tracking.estimatedDeliveryDate = asString(
      rawTracking?.estimatedDeliveryDate ??
        rawReceipt?.estimatedDeliveryDate ??
        rawOrder.forwarderExpectedArrivalDate,
    );
  }
  filtered.tracking = tracking;

  // Shipments — never expose internal Leg B client shipments; keep only minimal direct-delivery status when applicable.
  const rawShipments = Array.isArray(rawOrder.shipments) ? rawOrder.shipments : [];
  if (destination === 'client' && rawShipments.length > 0) {
    const first = asRecord(rawShipments[0]);
    if (first) {
      const shipment: Record<string, unknown> = {
        id: asString(first.id, 'ship-direct'),
        label: 'Livraison directe',
        method: 'direct_fournisseur',
        status: asString(first.status, 'a_preparer'),
        carrier: canSeeTracking ? asString(first.carrier) : '',
        trackingNumber: canSeeTracking ? asString(first.trackingNumber) : '',
        shippedDate: canSeeTracking ? asString(first.shippedDate) : '',
        deliveredDate: asString(first.deliveredDate),
        events: [],
      };
      if (grantedSet.has('deliveryAddress')) {
        shipment.destination = resolvedDeliveryAddress;
      }
      if (grantedSet.has('leadTimes')) {
        shipment.estimatedDeliveryDate = asString(first.estimatedDeliveryDate);
      }
      filtered.shipments = [shipment];
    } else {
      filtered.shipments = [];
    }
  } else {
    filtered.shipments = [];
  }

  // History & traceability are strictly reserved for admin (both UI and server).
  filtered.history = [];

  // Messages — preserved for supplier chat (with translation metadata); empty for read-only forwarder.
  if (recipientRole === 'supplier' && Array.isArray(rawOrder.messages)) {
    filtered.messages = rawOrder.messages;
  } else {
    filtered.messages = [];
  }

  return filtered;
}

export function getSupplierEffectiveOrderStatus(rawOrder: AnyRecord): string | null {
  if (!asOptionalString(rawOrder.supplierId)) return null;
  const status = asString(rawOrder.status);
  if (
    status === 'fournisseur' ||
    status === 'en_livraison' ||
    status === 'livre' ||
    status === 'reception_confirmee' ||
    status === 'livraison_client' ||
    status === 'archive'
  ) {
    return status;
  }
  return null;
}

export function isOrderVisibleToSupplier(rawOrder: AnyRecord, supplierId: string): boolean {
  if (asString(rawOrder.mode, 'vente') !== 'vente') return false;
  if (asString(rawOrder.supplierId) !== supplierId) return false;
  return getSupplierEffectiveOrderStatus(rawOrder) !== null;
}

export function isOrderVisibleToForwarder(rawOrder: AnyRecord, forwarderId: string): boolean {
  if (asString(rawOrder.mode, 'vente') !== 'vente') return false;
  if (asString(rawOrder.forwarderId) !== forwarderId) return false;
  const status = asString(rawOrder.status);
  return status !== 'corbeille' && status !== 'en_attente' && status !== 'traite';
}
