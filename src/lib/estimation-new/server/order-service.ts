import { NextResponse } from 'next/server';
import { AuthError, type AuthUser } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { isTransitaireRole } from '@/lib/estimation-new/transitaire-service';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  OrderForbiddenError,
  OrderTransactionError,
  OrderValidationError,
  assertCommercialCanAccessOrder,
  createOrderTransactionally,
  mutateOrderTransactionally,
} from './order-transaction-engine';
import { loadAndComputeServerOrderPricing, type ServerProductLineInput } from './server-pricing';
import { canTransitionToOrderStatus, isPostPendingOrderStatus } from '@/lib/estimation-new/shared/orderRules';
import {
  ensureCustomerAttachedToOrder,
  ensureOrderMaterializedForMutation,
  resolveCustomerAccessStatus,
} from './customer-attachment-service';
import { normalizeOrderMode } from '@/lib/estimation-new/real-data-adapter';
import {
  collectOrderProofUrls,
  deletePaymentProofsFromStorage,
  normalizeAndPersistPaymentProof,
} from './payment-proof-storage';
import {
  EMAIL_TEMPLATE_MAP,
  normalizeEmailTemplatesConfig,
  renderEmailTemplateText,
  resolveEmailTemplate,
} from '@/lib/estimation-new/shared/emailTemplates';
import { getSmtpConfig } from '@/lib/site-web/firestore';
import { getTransporter } from '@/lib/site-web/transport';
import type { AuditActorRole } from './audit-logger';

export function assertServerPaymentAllowsTransition(
  current: Record<string, any>,
  targetStatus: string,
): void {
  if (!isPostPendingOrderStatus(targetStatus)) return;
  const hasServerConfirmedPayment =
    current?.paymentConfirmed === true ||
    current?.paymentStatus === 'paye' ||
    current?.paymentStatus === 'acompte_paye';
  if (hasServerConfirmedPayment || canTransitionToOrderStatus(current, targetStatus)) {
    return;
  }
  throw new OrderValidationError(
    `Paiement client validé (acompte réglé ou payé) requis avant le passage au statut « ${targetStatus} ».`
  );
}

export type InternalOrPartnerRole = 'admin' | 'commercial' | 'fournisseur' | 'transitaire';

export async function resolveEstimationRole(user: AuthUser): Promise<InternalOrPartnerRole> {
  if (user.role === 'admin') return 'admin';
  if (user.role === 'commercial') return 'commercial';
  if (user.role === 'fournisseur') return 'fournisseur';
  if (await isTransitaireRole(user.role)) return 'transitaire';

  const { adminDb } = getFirebaseAdmin();
  if (adminDb && user.role) {
    const roleDoc = await adminDb.collection('roles').doc(user.role).get();
    const tmpl = roleDoc.data()?.roleTemplate;
    if (
      tmpl === 'admin' ||
      tmpl === 'commercial' ||
      tmpl === 'fournisseur' ||
      tmpl === 'transitaire'
    ) {
      return tmpl;
    }
  }
  throw new AuthError('Access denied. Insufficient role.', 403);
}

export function handleEstimationRouteError(error: unknown) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof OrderTransactionError) {
    return NextResponse.json(
      { error: error.message, code: error.code, ...(error.details ? { details: error.details } : {}) },
      { status: error.statusCode }
    );
  }
  const message = error instanceof Error ? error.message : 'Erreur serveur.';
  return NextResponse.json({ error: message }, { status: 500 });
}

function getDbAndTs() {
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) {
    throw new AuthError('Service indisponible.', 503);
  }
  return { adminDb, serverTs: FieldValue.serverTimestamp() };
}

function requireExpectedVersion(body: Record<string, any>): number {
  if (typeof body?.expectedVersion !== 'number' || !Number.isInteger(body.expectedVersion) || body.expectedVersion < 0) {
    throw new OrderValidationError('expectedVersion requis (entier >= 0).');
  }
  return body.expectedVersion;
}

function sanitizeClientContactObject(raw: unknown): Record<string, any> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: Record<string, any> = {};
  const allowed = ['name', 'company', 'email', 'phone', 'billingAddress', 'shippingAddress', 'city', 'postalCode', 'country'];
  for (const key of allowed) {
    const val = r[key];
    if (typeof val === 'string') {
      out[key] = val.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function extractPricingLines(rawLines: unknown): ServerProductLineInput[] {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return [];
  return rawLines
    .filter((l): l is Record<string, any> => Boolean(l && typeof l === 'object' && typeof l.productId === 'string' && l.productId.trim()))
    .map((l) => ({
      productId: String(l.productId).trim(),
      widthM: typeof l.widthM === 'number' ? l.widthM : Number(l.width ?? 1),
      heightM: typeof l.heightM === 'number' ? l.heightM : Number(l.height ?? 1),
      quantity: typeof l.quantity === 'number' ? l.quantity : Number(l.quantity ?? 1),
      ...(l.rentalDays !== undefined ? { rentalDays: Number(l.rentalDays) } : {}),
      ...(l.discountPercent !== undefined ? { discountPercent: Number(l.discountPercent) } : {}),
    }));
}

async function fetchOrderDoc(
  adminDb: FirebaseFirestore.Firestore,
  orderId: string
): Promise<Record<string, any> | null> {
  const snap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
  if (!snap.exists) return null;
  const data = snap.data() || {};
  return { id: snap.id, ...data, mode: normalizeOrderMode(data.mode) };
}

async function mutateOrderWithLegacySupport(
  adminDb: FirebaseFirestore.Firestore,
  params: Parameters<typeof mutateOrderTransactionally>[1],
  serverTs: unknown
) {
  await ensureOrderMaterializedForMutation(adminDb, params.orderId, serverTs);
  return mutateOrderTransactionally(adminDb, params, serverTs);
}

export async function createOrderOperation(user: AuthUser, role: InternalOrPartnerRole, body: Record<string, any>) {
  if (role !== 'admin' && role !== 'commercial') {
    throw new OrderForbiddenError('Seuls l’administrateur et le commercial peuvent créer un dossier.');
  }
  const { adminDb, serverTs } = getDbAndTs();

  const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : '';
  const mode: 'sale' | 'rental' = body?.mode === 'rental' ? 'rental' : 'sale';
  const client = sanitizeClientContactObject(body?.client) ?? {
    name: typeof body?.clientName === 'string' ? body.clientName.trim() : '',
    company: typeof body?.clientCompany === 'string' ? body.clientCompany.trim() : '',
    email: typeof body?.clientEmail === 'string' ? body.clientEmail.trim() : '',
    phone: typeof body?.clientPhone === 'string' ? body.clientPhone.trim() : '',
    billingAddress: typeof body?.billingAddress === 'string' ? body.billingAddress.trim() : '',
    shippingAddress: typeof body?.deliveryAddress === 'string' ? body.deliveryAddress.trim() : '',
  };

  const pricingLines = extractPricingLines(body?.lines);
  let pricingData: Record<string, any> = {};
  if (pricingLines.length > 0) {
    const computed = await loadAndComputeServerOrderPricing(adminDb, {
      mode,
      lines: pricingLines,
      productDiscountPercent: typeof body?.productDiscountPercent === 'number' ? body.productDiscountPercent : 0,
      deliveryDiscountPercent: typeof body?.deliveryDiscountPercent === 'number' ? body.deliveryDiscountPercent : 0,
      laborDiscountPercent: typeof body?.laborDiscountPercent === 'number' ? body.laborDiscountPercent : 0,
      globalDiscountPercent: typeof body?.globalDiscountPercent === 'number' ? body.globalDiscountPercent : 0,
      includeDelivery: Boolean(body?.includeDelivery),
      includeLabor: Boolean(body?.includeLabor),
      deliveryZoneId: typeof body?.deliveryZoneId === 'string' ? body.deliveryZoneId : null,
      deliveryCityId: typeof body?.deliveryCityId === 'string' ? body.deliveryCityId : null,
    });
    pricingData = {
      lines: computed.lines,
      totalHT: computed.totalHT,
      vatRate: computed.vatRatePercent / 100,
      vatAmount: computed.vatAmount,
      totalTTC: computed.finalTotalTTC,
      totalClient: computed.finalTotalTTC,
      depositTTC: computed.depositTTC,
      firstPaymentTTC: computed.firstPaymentTTC,
      remainingPaymentTTC: computed.remainingPaymentTTC,
      deliveryCostHT: computed.deliveryCostHT,
      laborCostHT: computed.laborCostHT,
      totalAreaSqM: computed.totalAreaSqM,
    };
  }

  const assignedSalesUid =
    role === 'commercial'
      ? user.uid
      : typeof body?.assignedSalesUid === 'string'
        ? body.assignedSalesUid.trim()
        : '';
  const assignedSalesName =
    role === 'commercial'
      ? user.displayName
      : typeof body?.assignedSalesName === 'string'
        ? body.assignedSalesName.trim()
        : '';

  const attachedCustomer = await ensureCustomerAttachedToOrder(
    adminDb,
    {
      client,
      customerId: typeof body?.customerId === 'string' ? body.customerId.trim() : undefined,
    },
    serverTs
  );

  const orderPayload: Record<string, any> = {
    mode,
    status: 'en_attente',
    paymentStatus: 'en_attente',
    client,
    notes: typeof body?.notes === 'string' ? body.notes.trim() : '',
    customerId: attachedCustomer.customerId,
    customerAccessStatus: attachedCustomer.accessStatus,
    ...(assignedSalesUid ? { assignedSalesUid } : {}),
    ...(assignedSalesName ? { assignedSalesName } : {}),
    ...(typeof body?.rentalStart === 'string' ? { rentalStart: body.rentalStart } : {}),
    ...(typeof body?.rentalEnd === 'string' ? { rentalEnd: body.rentalEnd } : {}),
    ...(typeof body?.rentalEventLocation === 'string' ? { rentalEventLocation: body.rentalEventLocation.trim() } : {}),
    ...pricingData,
  };

  const result = await createOrderTransactionally(
    adminDb,
    {
      idempotencyKey,
      actor: { uid: user.uid, role },
      orderPayload,
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, result.orderId);
  return { ...result, order };
}

export async function updateOrderOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'admin' && role !== 'commercial') {
    throw new OrderForbiddenError('Accès refusé pour modifier ce dossier.');
  }
  const expectedVersion = requireExpectedVersion(body);
  const { adminDb, serverTs } = getDbAndTs();

  const pricingLines = extractPricingLines(body?.lines);
  const modeInput: 'sale' | 'rental' | undefined =
    body?.mode === 'rental' ? 'rental' : body?.mode === 'sale' ? 'sale' : undefined;

  let recomputedPricing: Record<string, any> | null = null;
  if (pricingLines.length > 0) {
    const existingSnap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
    const effectiveMode: 'sale' | 'rental' =
      modeInput ?? (existingSnap.data()?.mode === 'rental' ? 'rental' : 'sale');
    const computed = await loadAndComputeServerOrderPricing(adminDb, {
      mode: effectiveMode,
      lines: pricingLines,
      productDiscountPercent: typeof body?.productDiscountPercent === 'number' ? body.productDiscountPercent : 0,
      deliveryDiscountPercent: typeof body?.deliveryDiscountPercent === 'number' ? body.deliveryDiscountPercent : 0,
      laborDiscountPercent: typeof body?.laborDiscountPercent === 'number' ? body.laborDiscountPercent : 0,
      globalDiscountPercent: typeof body?.globalDiscountPercent === 'number' ? body.globalDiscountPercent : 0,
      includeDelivery: Boolean(body?.includeDelivery),
      includeLabor: Boolean(body?.includeLabor),
      deliveryZoneId: typeof body?.deliveryZoneId === 'string' ? body.deliveryZoneId : null,
      deliveryCityId: typeof body?.deliveryCityId === 'string' ? body.deliveryCityId : null,
    });
    recomputedPricing = {
      lines: computed.lines,
      totalHT: computed.totalHT,
      vatRate: computed.vatRatePercent / 100,
      vatAmount: computed.vatAmount,
      totalTTC: computed.finalTotalTTC,
      totalClient: computed.finalTotalTTC,
      depositTTC: computed.depositTTC,
      firstPaymentTTC: computed.firstPaymentTTC,
      remainingPaymentTTC: computed.remainingPaymentTTC,
      deliveryCostHT: computed.deliveryCostHT,
      laborCostHT: computed.laborCostHT,
      totalAreaSqM: computed.totalAreaSqM,
    };
  }

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role, name: user.displayName },
      action: 'update',
      authorizeAndBuildUpdates: (current) => {
        if (role === 'commercial') {
          assertCommercialCanAccessOrder(current, { uid: user.uid, role: 'commercial', name: user.displayName });
        }
        const updates: Record<string, any> = {};
        const clientPatch = sanitizeClientContactObject(body?.client);
        if (clientPatch) {
          updates.client = { ...(current.client || {}), ...clientPatch };
        }
        if (typeof body?.notes === 'string') updates.notes = body.notes.trim();
        if (modeInput) updates.mode = modeInput;
        if (typeof body?.rentalStart === 'string') updates.rentalStart = body.rentalStart;
        if (typeof body?.rentalEnd === 'string') updates.rentalEnd = body.rentalEnd;
        if (typeof body?.rentalEventLocation === 'string') {
          updates.rentalEventLocation = body.rentalEventLocation.trim();
        }
        if (body?.checklistResponses && typeof body.checklistResponses === 'object') {
          updates.checklistResponses = body.checklistResponses;
        }
        if (recomputedPricing) {
          Object.assign(updates, recomputedPricing);
        }
        // Admin-only commercial reassignment
        if (role === 'admin') {
          if (typeof body?.assignedSalesUid === 'string') updates.assignedSalesUid = body.assignedSalesUid.trim();
          if (typeof body?.assignedSalesName === 'string') updates.assignedSalesName = body.assignedSalesName.trim();
        }
        return {
          updates,
          changedFields: Object.keys(updates),
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order };
}

export async function assignSupplierOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'admin') {
    throw new OrderForbiddenError('Seul l’administrateur peut attribuer un fournisseur.');
  }
  const expectedVersion = requireExpectedVersion(body);
  const supplierId = typeof body?.supplierId === 'string' ? body.supplierId.trim() : '';
  if (!supplierId) {
    throw new OrderValidationError('supplierId requis.');
  }

  const { adminDb, serverTs } = getDbAndTs();
  const supSnap = await adminDb.collection('users').doc(supplierId).get();
  if (!supSnap.exists || supSnap.data()?.role !== 'fournisseur' || supSnap.data()?.status !== 'approved') {
    throw new OrderValidationError('Le fournisseur cible doit être un compte fournisseur approuvé.');
  }
  const supplierName = String(supSnap.data()?.displayName || supSnap.data()?.companyName || supSnap.data()?.email || supplierId);

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role },
      action: 'assign_supplier',
      authorizeAndBuildUpdates: (current) => {
        assertServerPaymentAllowsTransition(current, 'fournisseur');
        const currentStatus = String(current.status || '').toLowerCase();
        const shouldAdvanceToSupplier =
          currentStatus === 'en_attente' || currentStatus === 'traite' || !currentStatus;
        const nowIso = new Date().toISOString();
        const existingOrderNum = typeof current.orderNumber === 'string' ? current.orderNumber.trim() : '';
        const derivedOrderNumber = existingOrderNum
          ? existingOrderNum
          : `CMD-${String(current.number || orderId).replace(/^EST-/i, '')}`;
        return {
          updates: {
            ...(shouldAdvanceToSupplier ? { status: 'fournisseur' } : {}),
            supplierStatus: current.supplierStatus || 'a_preparer',
            orderNumber: derivedOrderNumber,
            orderCreatedAt: current.orderCreatedAt || nowIso,
            supplierId,
            supplierName,
            supplierAssignedAt: serverTs,
            ...(typeof body?.note === 'string' && body.note.trim()
              ? {
                  supplierAssignmentNote: body.note.trim(),
                  supplierInstructions: body.note.trim(),
                }
              : {}),
          },
          changedFields: ['status', 'supplierStatus', 'supplierId', 'supplierName'],
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order };
}

export async function assignForwarderOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'admin' && role !== 'commercial') {
    throw new OrderForbiddenError('Seuls l’administrateur et le commercial peuvent attribuer un transitaire.');
  }
  const expectedVersion = requireExpectedVersion(body);
  const forwarderId = typeof body?.forwarderId === 'string' ? body.forwarderId.trim() : '';
  if (!forwarderId) {
    throw new OrderValidationError('forwarderId requis.');
  }

  const { adminDb, serverTs } = getDbAndTs();
  const fwdSnap = await adminDb.collection('users').doc(forwarderId).get();
  const fwdData = fwdSnap.data();
  if (!fwdSnap.exists || !(await isTransitaireRole(fwdData?.role)) || fwdData?.status !== 'approved') {
    throw new OrderValidationError('Le transitaire cible doit être un compte transitaire approuvé.');
  }
  const forwarderName = String(fwdData?.displayName || fwdData?.companyName || fwdData?.email || forwarderId);

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role, name: user.displayName },
      action: 'assign_forwarder',
      authorizeAndBuildUpdates: (current) => {
        assertServerPaymentAllowsTransition(current, 'fournisseur');
        if (role === 'commercial') {
          assertCommercialCanAccessOrder(current, { uid: user.uid, role: 'commercial', name: user.displayName });
        }
        return {
          updates: {
            forwarderId,
            forwarderName,
            forwarderAssignedAt: serverTs,
          },
          changedFields: ['forwarderId', 'forwarderName'],
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order };
}

export async function updateSupplierStatusOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'fournisseur' && role !== 'admin' && role !== 'commercial') {
    throw new OrderForbiddenError('Seul le fournisseur attribué ou l’équipe interne peut mettre à jour ce statut.');
  }
  const { adminDb, serverTs } = getDbAndTs();
  const action = typeof body?.action === 'string' ? body.action : undefined;
  const payload = body?.payload && typeof body.payload === 'object' ? body.payload : body;

  // Support both explicit expectedVersion and UI action calls (read current version when omitted for idempotent supplier actions)
  let expectedVersion: number;
  if (typeof body?.expectedVersion === 'number' && Number.isInteger(body.expectedVersion) && body.expectedVersion >= 0) {
    expectedVersion = body.expectedVersion;
  } else {
    const snap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
    if (!snap.exists) {
      return { order: null, delayMeta: undefined };
    }
    expectedVersion = typeof snap.data()?.version === 'number' ? snap.data()!.version : 0;
  }

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role },
      action: 'supplier_status',
      authorizeAndBuildUpdates: (current) => {
        if (role === 'fournisseur' && current.supplierId !== user.uid) {
          throw new OrderForbiddenError('Ce dossier ne vous est pas attribué.');
        }
        const nowIso = new Date().toISOString();
        const updates: Record<string, any> = {};
        if (action === 'message' && payload?.message && typeof payload.message === 'object') {
          const existingMsgs = Array.isArray(current.messages) ? [...current.messages] : [];
          updates.messages = [...existingMsgs, payload.message];
          if (role === 'fournisseur') {
            updates.unreadForInternal = (Number(current.unreadForInternal) || 0) + 1;
          } else {
            updates.unreadForSupplier = (Number(current.unreadForSupplier) || 0) + 1;
          }
        }
        if (action === 'ready' || typeof payload?.supplierReadyForDelivery === 'boolean') {
          const isReady = action === 'ready' ? true : Boolean(payload.supplierReadyForDelivery);
          updates.supplierReadyForDelivery = isReady;
          if (isReady) {
            updates.supplierReadyAt = nowIso;
            updates.supplierStatus = 'prete';
          }
        }
        if (action === 'mark_read' || action === 'read') {
          updates.supplierReadAt = current.supplierReadAt || nowIso;
        }
        if (action === 'return') {
          updates.status = 'retourne';
          if (typeof payload?.reason === 'string' && payload.reason.trim()) {
            updates.supplierReturnReason = payload.reason.trim();
          }
        }
        if (typeof payload?.supplierStatus === 'string') {
          updates.supplierStatus = payload.supplierStatus.trim();
        }
        const rawDays =
          payload?.days ?? payload?.supplierExpectedDays ?? payload?.supplierPrepDays ?? payload?.prepDays;
        if (typeof rawDays === 'number' && Number.isFinite(rawDays) && rawDays >= 1) {
          const safeDays = Math.max(1, Math.min(180, Math.floor(rawDays)));
          const expectedReadyIso = new Date(Date.now() + safeDays * 86_400_000).toISOString();
          updates.supplierExpectedDays = safeDays;
          updates.supplierPrepDays = safeDays;
          updates.supplierExpectedReadyDate = expectedReadyIso;
          updates.supplierReadAt = current.supplierReadAt || nowIso;
          if (typeof payload?.delayReason === 'string' && payload.delayReason.trim()) {
            updates.supplierDelayReason = payload.delayReason.trim();
          }
        }
        if (typeof payload?.supplierNote === 'string') {
          updates.supplierNote = payload.supplierNote.trim();
        }
        if (Object.keys(updates).length === 0) {
          throw new OrderValidationError('Aucun champ fournisseur valide fourni.');
        }
        return { updates, changedFields: Object.keys(updates) };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order };
}

export async function updateForwarderTrackingOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'transitaire' && role !== 'admin') {
    throw new OrderForbiddenError('Seul le transitaire attribué ou l’administrateur peut saisir le suivi.');
  }
  const { adminDb, serverTs } = getDbAndTs();
  const action = typeof body?.action === 'string' ? body.action : undefined;
  const payload = body?.payload && typeof body.payload === 'object' ? body.payload : body;

  const trackingNumber =
    typeof payload?.trackingNumber === 'string'
      ? payload.trackingNumber.trim()
      : typeof payload?.receipt?.trackingNumber === 'string'
        ? payload.receipt.trackingNumber.trim()
        : typeof body?.trackingNumber === 'string'
          ? body.trackingNumber.trim()
          : '';

  if (!action && (!trackingNumber || trackingNumber.length > 120)) {
    throw new OrderValidationError('Numéro de suivi invalide (1 à 120 caractères).');
  }

  let expectedVersion: number;
  if (typeof body?.expectedVersion === 'number' && Number.isInteger(body.expectedVersion) && body.expectedVersion >= 0) {
    expectedVersion = body.expectedVersion;
  } else {
    const snap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
    if (!snap.exists) {
      throw new OrderValidationError('Dossier introuvable.');
    }
    expectedVersion = typeof snap.data()?.version === 'number' ? snap.data()!.version : 0;
  }

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role },
      action: 'tracking_update',
      authorizeAndBuildUpdates: (current) => {
        if (role === 'transitaire') {
          if (current.forwarderId !== user.uid) {
            throw new OrderForbiddenError('Cette commande ne vous est pas attribuée.');
          }
          if (current.supplierReadyForDelivery !== true) {
            throw new OrderForbiddenError(
              'Commande en lecture seule tant que le fournisseur n’a pas cliqué « Prête à être livrée ».'
            );
          }
        }
        const nowIso = new Date().toISOString();
        const receiptInput =
          payload?.receipt && typeof payload.receipt === 'object' ? payload.receipt : null;
        const resolvedCarrier =
          typeof payload?.carrier === 'string' && payload.carrier.trim()
            ? payload.carrier.trim()
            : typeof receiptInput?.carrier === 'string' && receiptInput.carrier.trim()
              ? receiptInput.carrier.trim()
              : '';
        const resolvedEta =
          typeof payload?.estimatedDeliveryDate === 'string' && payload.estimatedDeliveryDate.trim()
            ? payload.estimatedDeliveryDate.trim()
            : typeof receiptInput?.estimatedDeliveryDate === 'string' &&
                receiptInput.estimatedDeliveryDate.trim()
              ? receiptInput.estimatedDeliveryDate.trim()
              : '';

        const updates: Record<string, any> = {
          trackingUpdatedAt: serverTs,
          trackingUpdatedByUid: user.uid,
          ...(trackingNumber ? { trackingNumber } : {}),
          ...(resolvedCarrier ? { carrier: resolvedCarrier } : {}),
          ...(resolvedEta ? { forwarderExpectedArrivalDate: resolvedEta } : {}),
          ...(receiptInput
            ? {
                receipt: {
                  ...(current.receipt || {}),
                  ...(resolvedCarrier ? { carrier: resolvedCarrier } : {}),
                  ...(trackingNumber ? { trackingNumber } : {}),
                  ...(typeof receiptInput.destination === 'string'
                    ? { destination: receiptInput.destination }
                    : {}),
                  ...(typeof receiptInput.shippedDate === 'string'
                    ? { shippedDate: receiptInput.shippedDate }
                    : {}),
                  ...(resolvedEta ? { estimatedDeliveryDate: resolvedEta } : {}),
                },
              }
            : {}),
          ...(typeof payload?.forwarderStatus === 'string' && payload.forwarderStatus.trim()
            ? { forwarderStatus: payload.forwarderStatus.trim() }
            : {}),
          ...(action === 'pickup'
            ? {
                forwarderStatus: 'en_cours',
                status: 'en_livraison',
                pickedUpAt: current.pickedUpAt || nowIso,
              }
            : {}),
          ...(action === 'deliver'
            ? {
                forwarderStatus: 'livre_entrepot',
                status: 'livre',
                deliveredAt: nowIso,
              }
            : {}),
        };
        return { updates, changedFields: Object.keys(updates) };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return {
    ...res,
    order,
    action: action || 'save_logistics',
    destination: order?.destination || 'client',
    orderNumber: order?.reference || order?.number || orderId,
  };
}

export async function validateOrderPaymentOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>,
  publicOrigin?: string
) {
  if (role !== 'admin' && role !== 'commercial') {
    throw new OrderForbiddenError('Seuls l’administrateur et le commercial peuvent valider un paiement.');
  }
  const expectedVersion = requireExpectedVersion(body);
  const amountTTC = Number(body?.amountTTC);
  const reference = typeof body?.reference === 'string' ? body.reference.trim() : '';
  const method = typeof body?.method === 'string' ? body.method.trim() : 'virement';
  if (!Number.isFinite(amountTTC) || amountTTC <= 0 || !reference) {
    throw new OrderValidationError('Montant TTC (> 0) et référence bancaire requis.');
  }

  const { adminDb, serverTs } = getDbAndTs();
  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role, name: user.displayName },
      action: 'payment_validated',
      authorizeAndBuildUpdates: (current) => {
        if (role === 'commercial') {
          assertCommercialCanAccessOrder(current, {
            uid: user.uid,
            role: 'commercial',
            name: user.displayName,
          });
        }
        const nowIso = new Date().toISOString();
        const currentPaid = typeof current.amountPaid === 'number' ? current.amountPaid : 0;
        const nextPaid = Number((currentPaid + amountTTC).toFixed(2));
        const totalDue = typeof current.totalTTC === 'number' ? current.totalTTC : Number(current.totalClient || 0);
        const paymentStatus = totalDue > 0 && nextPaid >= totalDue ? 'paye' : 'partiellement_paye';

        const existingPayments = Array.isArray(current.payments) ? [...current.payments] : [];
        const existingReqs = Array.isArray(current.paymentRequests) ? [...current.paymentRequests] : [];
        const existingInvoices = Array.isArray(current.invoices) ? [...current.invoices] : [];

        const targetReqId = typeof body?.requestId === 'string' ? body.requestId.trim() : '';
        let matchedReq: Record<string, any> | undefined;
        const nextReqs = existingReqs.map((r: any) => {
          const isTarget = targetReqId
            ? r?.id === targetReqId
            : !matchedReq && (r?.status === 'declare' || r?.status === 'en_attente');
          if (!isTarget) return r;
          matchedReq = r;
          return {
            ...r,
            status: 'paye',
            paidAt: nowIso,
          };
        });

        const nextInvoices = existingInvoices.map((inv: any) => {
          if (
            (matchedReq?.invoiceId && inv?.id === matchedReq.invoiceId) ||
            (paymentStatus === 'paye' && inv?.status === 'emise')
          ) {
            return {
              ...inv,
              status: 'payee',
              paidAt: inv?.paidAt || nowIso,
            };
          }
          return inv;
        });

        const proofUrl =
          typeof body?.receiptPhoto === 'string' && body.receiptPhoto.trim()
            ? body.receiptPhoto.trim()
            : typeof matchedReq?.declaredProof?.dataUrl === 'string'
              ? matchedReq.declaredProof.dataUrl
              : '';
        const proofName =
          typeof body?.receiptPhotoName === 'string' && body.receiptPhotoName.trim()
            ? body.receiptPhotoName.trim()
            : typeof matchedReq?.declaredProof?.fileName === 'string'
              ? matchedReq.declaredProof.fileName
              : '';

        const txEntry: Record<string, any> = {
          id: `pay-${Date.now().toString(36)}`,
          webhookEventId: `manual-${Date.now().toString(36)}`,
          ...(matchedReq?.id ? { paymentRequestId: matchedReq.id } : {}),
          ...(matchedReq?.invoiceId ? { invoiceId: matchedReq.invoiceId } : {}),
          ...(matchedReq?.invoiceNumber ? { invoiceNumber: matchedReq.invoiceNumber } : {}),
          kind: 'paiement',
          amountTTC: Number(amountTTC.toFixed(2)),
          method: method === 'carte' || method === 'lien_securise' ? method : 'virement',
          status: 'succes',
          reference,
          payerName: String(current?.client?.name || current?.client?.company || 'Client'),
          validatedByName: user.displayName || 'Administrateur',
          ...(proofUrl
            ? {
                receiptPhoto: {
                  url: proofUrl,
                  fileName: proofName || 'justificatif',
                  uploadedAt: nowIso,
                },
              }
            : {}),
          createdAt: nowIso,
        };

        const updates: Record<string, any> = {
          amountPaid: nextPaid,
          paymentStatus,
          paymentConfirmed: true,
          paymentDeclared: false,
          paymentValidatedAt: nowIso,
          paymentValidatedByUid: user.uid,
          lastPaymentReference: reference,
          lastPaymentMethod: method,
          payments: [txEntry, ...existingPayments],
          paymentRequests: nextReqs,
          invoices: nextInvoices,
        };
        return { updates, changedFields: Object.keys(updates) };
      },
    },
    serverTs
  );

  let order = await fetchOrderDoc(adminDb, res.orderId);
  let accountActivated = false;
  let activationEmailSent = false;
  let activatedCustomer: Record<string, any> | null = null;

  if (order?.customerId) {
    const custRef = adminDb.collection('customers').doc(String(order.customerId));
    const custSnap = await custRef.get();
    if (custSnap.exists) {
      const custData = custSnap.data() || {};
      if (resolveCustomerAccessStatus(custData) === 'provisional') {
        const nowIso = new Date().toISOString();
        const token =
          typeof custData.provisionalToken === 'string' && custData.provisionalToken
            ? custData.provisionalToken
            : `tok-${custSnap.id}`;
        await custRef.set(
          {
            accessStatus: 'active',
            activatedAt: nowIso,
            provisionalToken: token,
            provisionalExpiresAt: null,
            updatedAtIso: nowIso,
            updatedAt: serverTs,
          },
          { merge: true }
        );
        await adminDb
          .collection(ESTIMATION_NEW_ORDERS_COLLECTION)
          .doc(res.orderId)
          .set({ customerAccessStatus: 'active' }, { merge: true });
        order = { ...order, customerAccessStatus: 'active' };
        accountActivated = true;
        activatedCustomer = {
          id: custSnap.id,
          name: String(custData.displayName || custData.name || custData.email || custSnap.id),
          company: String(custData.companyName || ''),
          email: String(custData.email || ''),
          phone: String(custData.phone || ''),
          accessStatus: 'active',
          provisionalToken: token,
        };

        const custEmail = String(custData.email || order?.client?.email || '').trim();
        if (custEmail && custEmail.includes('@')) {
          try {
            const smtpConfig = await getSmtpConfig();
            if (smtpConfig.enabled && smtpConfig.host && smtpConfig.user) {
              const transporter = getTransporter(smtpConfig);
              if (transporter) {
                const origin =
                  publicOrigin ||
                  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') ||
                  'http://localhost:3000';
                const activateLink = `${origin}/api/estimation-new/client/access?token=${encodeURIComponent(token)}&next=${encodeURIComponent('/mon-compte')}`;
                const tplSnap = await adminDb
                  .collection('estimation_new_settings')
                  .doc('settings_email-templates')
                  .get();
                const rawTemplates = tplSnap.exists ? tplSnap.data() || {} : {};
                const templatesConfig = normalizeEmailTemplatesConfig(
                  rawTemplates?.templates ?? rawTemplates
                );
                const tpl = resolveEmailTemplate(templatesConfig, 'account_activated');
                const vars = {
                  nom_client: String(
                    custData.displayName || order?.client?.name || custData.companyName || 'Client'
                  ),
                  numero_dossier: String(order?.orderNumber || order?.number || res.orderId),
                  lien: activateLink,
                  nom_entreprise: 'PixiaTech',
                };
                const renderedSubject = renderEmailTemplateText(tpl.subject, vars);
                const renderedBody = renderEmailTemplateText(tpl.body, vars);
                const escapedHtml = renderedBody
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;')
                  .replace(/\n/g, '<br />');
                await transporter.sendMail({
                  from: smtpConfig.fromEmail || smtpConfig.user,
                  to: custEmail,
                  subject: renderedSubject,
                  text: renderedBody,
                  html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:12px;border:1px solid #1e293b;">
                    <div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#10b981;margin-bottom:14px;">PIXIATECH</div>
                    <div style="font-size:14px;line-height:1.6;color:#e2e8f0;margin-bottom:20px;">${escapedHtml}</div>
                    <a href="${activateLink}" style="display:inline-block;padding:12px 20px;background:#10b981;color:#052e16;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;">${EMAIL_TEMPLATE_MAP.account_activated.ctaLabel}</a>
                  </div>`,
                });
                activationEmailSent = true;
              }
            }
          } catch {
            activationEmailSent = false;
          }
        }
      }
    }
  }

  return {
    ...res,
    order,
    paymentStatus: order?.paymentStatus,
    accountActivated,
    activatedCustomer,
    activationEmailSent,
  };
}

export async function validateOrderToTraiteOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'admin') {
    throw new OrderForbiddenError('Seul l’administrateur peut valider un dossier en Traité.');
  }
  const expectedVersion = requireExpectedVersion(body);
  const { adminDb, serverTs } = getDbAndTs();

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role },
      action: 'update',
      authorizeAndBuildUpdates: (current) => {
        if (!current.paymentConfirmed && current.paymentStatus !== 'paye' && current.paymentStatus !== 'partiellement_paye' && current.paymentStatus !== 'acompte_paye') {
          throw new OrderValidationError('Paiement client validé requis avant de passer en Traité.');
        }
        const nowIso = new Date().toISOString();
        const existingOrderNum = typeof current.orderNumber === 'string' ? current.orderNumber.trim() : '';
        const derivedOrderNumber = existingOrderNum
          ? existingOrderNum
          : `CMD-${String(current.number || orderId).replace(/^EST-/i, '')}`;
        return {
          updates: {
            status: 'traite',
            orderNumber: derivedOrderNumber,
            orderCreatedAt: current.orderCreatedAt || nowIso,
            adminValidated: true,
            adminValidatedAt: serverTs,
            adminValidatedByUid: user.uid,
          },
          changedFields: ['status', 'orderNumber', 'adminValidated'],
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order, orderNumber: order?.reference || order?.number || orderId };
}

const ALLOWED_COMMERCIAL_STATUSES = new Set([
  'en_attente',
  'retourne',
  'reception_confirmee',
  'livraison_client',
  'archive',
  'corbeille',
]);
const ALLOWED_ADMIN_STATUSES = new Set([
  'en_attente',
  'traite',
  'fournisseur',
  'transitaire',
  'en_livraison',
  'livre',
  'reception_confirmee',
  'livraison_client',
  'retourne',
  'loue',
  'termine',
  'archive',
  'corbeille',
]);

export async function updateDossierStatusOperation(
  user: AuthUser,
  role: InternalOrPartnerRole,
  orderId: string,
  body: Record<string, any>
) {
  if (role !== 'admin' && role !== 'commercial') {
    throw new OrderForbiddenError('Accès refusé.');
  }
  const expectedVersion = requireExpectedVersion(body);
  const targetStatus = typeof body?.targetStatus === 'string' ? body.targetStatus.trim() : '';

  const allowedSet = role === 'admin' ? ALLOWED_ADMIN_STATUSES : ALLOWED_COMMERCIAL_STATUSES;
  if (!allowedSet.has(targetStatus)) {
    throw new OrderForbiddenError(
      `Transition vers le statut « ${targetStatus || 'inconnu'} » non autorisée pour votre rôle.`
    );
  }

  const { adminDb, serverTs } = getDbAndTs();
  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: user.uid, role, name: user.displayName },
      action: 'update',
      authorizeAndBuildUpdates: (current) => {
        if (role === 'commercial') {
          assertCommercialCanAccessOrder(current, { uid: user.uid, role: 'commercial', name: user.displayName });
        }
        assertServerPaymentAllowsTransition(current, targetStatus);
        const extra =
          body?.extraUpdates && typeof body.extraUpdates === 'object'
            ? (body.extraUpdates as Record<string, unknown>)
            : {};
        const updates: Record<string, any> = {
          status: targetStatus,
          ...(typeof body?.reason === 'string' && body.reason.trim()
            ? { statusChangeReason: body.reason.trim() }
            : {}),
          ...(typeof body?.actualReceiptDate === 'string' && body.actualReceiptDate.trim()
            ? { deliveredAt: current.deliveredAt || body.actualReceiptDate.trim() }
            : {}),
          ...(body?.receipt && typeof body.receipt === 'object' ? { receipt: body.receipt } : {}),
          ...(body?.leadTime && typeof body.leadTime === 'object' ? { leadTime: body.leadTime } : {}),
          ...(Array.isArray(body?.shipments) ? { shipments: body.shipments } : {}),
          ...(targetStatus === 'reception_confirmee' ? { receiptConfirmed: true } : {}),
          ...extra,
        };
        return {
          updates,
          changedFields: Object.keys(updates),
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order };
}

export async function clientDeclarePaidOperation(
  customerId: string,
  orderId: string,
  body: Record<string, any>
) {
  const expectedVersion = requireExpectedVersion(body);
  const { adminDb, serverTs } = getDbAndTs();
  const prevOrder = await fetchOrderDoc(adminDb, orderId);
  const previousProofUrls = collectOrderProofUrls(prevOrder);
  const persistedProof = await normalizeAndPersistPaymentProof(orderId, body?.proof);

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: `client:${customerId}`, role: 'client' as AuditActorRole },
      action: 'payment_declared',
      authorizeAndBuildUpdates: (current) => {
        if (!current.customerId || current.customerId !== customerId) {
          throw new OrderForbiddenError('Ce dossier ne vous appartient pas.');
        }
        if (current.paymentConfirmed || current.paymentStatus === 'paye') {
          throw new OrderValidationError('Ce dossier est déjà marqué comme payé.');
        }
        const nowIso = new Date().toISOString();
        const reqId = typeof body?.requestId === 'string' ? body.requestId.trim() : '';
        const note = typeof body?.note === 'string' ? body.note.trim() : '';
        const proof = persistedProof;
        const existingReqs = Array.isArray(current.paymentRequests)
          ? [...current.paymentRequests]
          : [];
        let matched = false;
        const nextReqs = existingReqs.map((r: any) => {
          const isTarget = reqId
            ? r?.id === reqId
            : !matched && r?.status === 'en_attente';
          if (!isTarget) return r;
          matched = true;
          return {
            ...r,
            status: 'declare',
            declaredAt: nowIso,
            declaredBy: String(
              current?.client?.name || current?.client?.company || 'Client'
            ),
            ...(note ? { declaredNote: note } : {}),
            ...(proof ? { declaredProof: proof } : {}),
          };
        });
        return {
          updates: {
            paymentDeclared: true,
            paymentDeclaredAt: nowIso,
            paymentStatus: 'paiement_declare',
            paymentRequests: nextReqs,
            paymentDeclarationMethod:
              typeof body?.method === 'string' && body.method.trim() ? body.method.trim() : 'virement',
            ...(note ? { paymentDeclarationNote: note } : {}),
            ...(typeof body?.reference === 'string' && body.reference.trim()
              ? { paymentDeclarationReference: body.reference.trim() }
              : {}),
            ...(proof ? { paymentDeclarationProof: proof } : {}),
          },
          changedFields: ['paymentDeclared', 'paymentStatus', 'paymentRequests', 'paymentDeclarationMethod'],
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  const currentProofUrls = collectOrderProofUrls(order);
  const orphaned = Array.from(previousProofUrls).filter((u) => !currentProofUrls.has(u));
  if (orphaned.length > 0) {
    void deletePaymentProofsFromStorage(orphaned);
  }
  return { ...res, order };
}

const DELIVERED_STATUSES = new Set(['livre', 'livree', 'en_livraison', 'shipped', 'delivered']);

export async function clientConfirmReceiptOperation(
  customerId: string,
  orderId: string,
  body: Record<string, any>
) {
  const expectedVersion = requireExpectedVersion(body);
  const { adminDb, serverTs } = getDbAndTs();

  const res = await mutateOrderWithLegacySupport(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor: { uid: `client:${customerId}`, role: 'client' as AuditActorRole },
      action: 'receipt_confirmed',
      authorizeAndBuildUpdates: (current) => {
        if (!current.customerId || current.customerId !== customerId) {
          throw new OrderForbiddenError('Ce dossier ne vous appartient pas.');
        }
        const status = String(current.status || '').toLowerCase();
        if (!DELIVERED_STATUSES.has(status) && !current.trackingNumber) {
          throw new OrderValidationError(
            'La réception ne peut être confirmée que lorsque la commande est en cours de livraison ou livrée.'
          );
        }
        if (current.receiptConfirmedAt) {
          throw new OrderValidationError('La réception est déjà confirmée pour cette commande.');
        }
        return {
          updates: {
            status: 'reception_confirmee',
            receiptConfirmed: true,
            receiptConfirmedAt: serverTs,
            ...(typeof body?.note === 'string' && body.note.trim()
              ? { receiptNote: body.note.trim() }
              : {}),
          },
          changedFields: ['status', 'receiptConfirmed'],
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { ...res, order };
}
