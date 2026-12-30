import { createHash } from 'node:crypto';
import { ESTIMATION_NEW_ORDERS_COLLECTION } from '@/lib/estimation-new/transitaire-service';
import { isOrderVisibleToCommercial } from '@/lib/estimation-new/shared/orderRules';
import {
  type AuditAction,
  type AuditActor,
  type FirestoreLike,
  type TransactionLike,
  writeAuditEntryInTransaction,
} from './audit-logger';

export { ESTIMATION_NEW_ORDERS_COLLECTION };
export const ESTIMATION_NEW_COUNTERS_COLLECTION = 'estimation_new_counters';
export const ESTIMATION_NEW_IDEMPOTENCY_COLLECTION = 'estimation_new_idempotency';

/**
 * Firestore transaction write limit is 500 operations.
 * Our transactional order operations perform at most 4 writes per call.
 */
export const MAX_FIRESTORE_TX_WRITES = 500;

export class OrderTransactionError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'OrderTransactionError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class VersionConflictError extends OrderTransactionError {
  constructor(expectedVersion: number, currentVersion: number) {
    super(
      `Conflit de version : version attendue ${expectedVersion}, version actuelle ${currentVersion}.`,
      409,
      'VERSION_CONFLICT',
      { expectedVersion, currentVersion }
    );
    this.name = 'VersionConflictError';
  }
}

export class IdempotencyConflictError extends OrderTransactionError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 409, 'IDEMPOTENCY_CONFLICT', details);
    this.name = 'IdempotencyConflictError';
  }
}

export class OrderNotFoundError extends OrderTransactionError {
  constructor(orderId: string) {
    super(`Dossier introuvable (${orderId}).`, 404, 'ORDER_NOT_FOUND', { orderId });
    this.name = 'OrderNotFoundError';
  }
}

export class OrderForbiddenError extends OrderTransactionError {
  constructor(message = 'Accès refusé à ce dossier.') {
    super(message, 403, 'ORDER_FORBIDDEN');
    this.name = 'OrderForbiddenError';
  }
}

export class OrderValidationError extends OrderTransactionError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 400, 'ORDER_VALIDATION_ERROR', details);
    this.name = 'OrderValidationError';
  }
}

export function hashDeterministic(input: unknown): string {
  const canonical = stableStringify(input);
  return createHash('sha256').update(canonical).digest('hex');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}

export function formatEstimationReference(year: number, seq: number): string {
  return `EST-${year}-${String(seq).padStart(4, '0')}`;
}

/**
 * Ensures a commercial user can only operate on dossiers explicitly assigned to them.
 */
export function assertCommercialCanAccessOrder(
  orderData: Record<string, any>,
  actor: AuditActor & { name?: string }
): void {
  if (actor.role !== 'commercial') return;
  const uidMatch =
    typeof orderData.assignedSalesUid === 'string' &&
    orderData.assignedSalesUid.trim() !== '' &&
    orderData.assignedSalesUid === actor.uid;
  const nameMatch =
    typeof actor.name === 'string' &&
    actor.name.trim() !== '' &&
    isOrderVisibleToCommercial(orderData, actor.name);

  if (!uidMatch && !nameMatch) {
    throw new OrderForbiddenError(
      'Ce dossier n’est pas attribué à votre compte commercial.'
    );
  }
}

export function assertValidActor(actor: AuditActor | undefined): asserts actor is AuditActor {
  if (!actor || typeof actor.uid !== 'string' || actor.uid.trim() === '') {
    throw new OrderValidationError('Identifiant acteur (actor.uid) valide requis.');
  }
}

/**
 * Removes immutable ownership & identity fields from generic updates
 * so editing coordinates or order details can never reassign ownership, author, or version.
 */
export function sanitizeFirestoreValue(val: any): any {
  if (val === undefined) return undefined;
  if (val === null || typeof val !== 'object') return val;
  if (val instanceof Date) return val;
  if (Array.isArray(val)) {
    return val.map(sanitizeFirestoreValue).filter((item) => item !== undefined);
  }
  const proto = Object.getPrototypeOf(val);
  // Preserve Firestore FieldValue sentinels (serverTimestamp, delete, etc.) and class instances
  if (proto !== Object.prototype && proto !== null) {
    return val;
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    if (v === undefined) continue;
    const cleaned = sanitizeFirestoreValue(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

function stripImmutableOrderFields(
  updates: Record<string, any>,
  forbiddenKeys: string[] = [
    'customerId',
    'id',
    'version',
    'reference',
    'number',
    'createdAt',
    'createdByUid',
    'createdByRole',
  ]
): Record<string, any> {
  const clean: Record<string, any> = {};
  const blocked = new Set(forbiddenKeys);
  for (const [k, v] of Object.entries(updates)) {
    if (!blocked.has(k) && v !== undefined) {
      const sanitized = sanitizeFirestoreValue(v);
      if (sanitized !== undefined) {
        clean[k] = sanitized;
      }
    }
  }
  return clean;
}

export interface CreateOrderTxParams {
  idempotencyKey: string;
  actor: AuditActor;
  orderPayload: Record<string, any>;
  changedFields?: string[];
  year?: number;
}

export interface CreateOrderTxResult {
  created: boolean;
  idempotentReplay: boolean;
  orderId: string;
  reference: string;
  version: number;
}

/**
 * Atomically creates an order with:
 * - Idempotency key deduplication (safe under concurrent requests & transaction retries)
 * - Transactional sequential reference allocation (`EST-YYYY-XXXX`)
 * - Initial `version: 1`
 * - Append-only audit entry in `estimation_new_audit`
 *
 * Read-before-write order is strictly enforced for Firestore transactions.
 */
export async function createOrderTransactionally(
  db: FirestoreLike,
  params: CreateOrderTxParams,
  serverTimestamp: unknown
): Promise<CreateOrderTxResult> {
  assertValidActor(params.actor);
  const rawKey = (params.idempotencyKey ?? '').trim();
  if (rawKey.length < 8) {
    throw new OrderValidationError(
      'Une clé d’idempotence valide (min. 8 caractères) est requise.'
    );
  }

  const sanitizedCreatePayload = stripImmutableOrderFields(params.orderPayload, [
    'id',
    'version',
    'reference',
    'number',
    'createdAt',
    'updatedAt',
    'createdByUid',
    'createdByRole',
  ]);
  const keyHash = hashDeterministic(`${params.actor.uid.trim()}:${rawKey}`);
  const payloadHash = hashDeterministic(sanitizedCreatePayload);
  const year = params.year ?? new Date().getFullYear();

  const idemRef = db.collection(ESTIMATION_NEW_IDEMPOTENCY_COLLECTION).doc(keyHash);
  const counterRef = db.collection(ESTIMATION_NEW_COUNTERS_COLLECTION).doc(`orders_${year}`);

  return db.runTransaction(async (tx: TransactionLike) => {
    // 1. ALL READS FIRST
    const [idemSnap, counterSnap] = await Promise.all([
      tx.get(idemRef),
      tx.get(counterRef),
    ]);

    if (idemSnap.exists) {
      const idemData = idemSnap.data() || {};
      if (idemData.payloadHash !== payloadHash) {
        throw new IdempotencyConflictError(
          'Clé d’idempotence déjà utilisée avec un contenu différent.',
          { keyHash }
        );
      }
      return {
        created: false,
        idempotentReplay: true,
        orderId: String(idemData.orderId),
        reference: String(idemData.reference),
        version: typeof idemData.version === 'number' ? idemData.version : 1,
      };
    }

    const counterData = counterSnap.exists ? counterSnap.data() || {} : {};
    const prevSeq =
      counterSnap.exists && counterData.year === year && typeof counterData.lastSeq === 'number'
        ? counterData.lastSeq
        : 0;
    const nextSeq = prevSeq + 1;
    const reference = formatEstimationReference(year, nextSeq);

    const orderRef = db.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc();
    const orderDoc: Record<string, any> = {
      ...sanitizedCreatePayload,
      reference,
      number: reference,
      version: 1,
      createdByUid: params.actor.uid.trim(),
      createdByRole: params.actor.role,
      createdAt: serverTimestamp,
      updatedAt: serverTimestamp,
    };

    // 2. ALL WRITES AFTER READS (4 writes total << 500 limit)
    tx.set(counterRef, { year, lastSeq: nextSeq, updatedAt: serverTimestamp }, { merge: true });
    tx.set(orderRef, orderDoc);
    tx.set(idemRef, {
      keyHash,
      payloadHash,
      orderId: orderRef.id,
      reference,
      version: 1,
      actorUid: params.actor.uid.trim(),
      createdAt: serverTimestamp,
    });
    const createChangedFields = Array.from(
      new Set([...(params.changedFields ?? []), ...Object.keys(sanitizedCreatePayload)])
    );
    writeAuditEntryInTransaction(
      tx,
      db,
      {
        orderId: orderRef.id,
        orderRef: reference,
        action: 'create',
        actor: { uid: params.actor.uid.trim(), role: params.actor.role },
        orderVersion: 1,
        changedFields: createChangedFields,
        before: undefined,
        after: orderDoc,
      },
      serverTimestamp
    );

    return {
      created: true,
      idempotentReplay: false,
      orderId: orderRef.id,
      reference,
      version: 1,
    };
  });
}

export interface MutateOrderTxParams {
  orderId: string;
  expectedVersion: number;
  actor: AuditActor & { name?: string };
  action: AuditAction;
  authorizeAndBuildUpdates: (currentData: Record<string, any>) => {
    updates: Record<string, any>;
    changedFields: string[];
  };
}

export interface MutateOrderTxResult {
  orderId: string;
  reference: string;
  previousVersion: number;
  version: number;
  auditId: string;
}

/**
 * Atomically mutates an order with:
 * - Optimistic concurrency check (`expectedVersion` -> HTTP 409 on mismatch)
 * - Role/ownership authorization callback inside the transaction
 * - `version` increment (`currentVersion + 1`)
 * - Append-only audit entry in `estimation_new_audit`
 */
export async function mutateOrderTransactionally(
  db: FirestoreLike,
  params: MutateOrderTxParams,
  serverTimestamp: unknown
): Promise<MutateOrderTxResult> {
  assertValidActor(params.actor);
  if (!params.orderId) {
    throw new OrderValidationError('Identifiant de dossier requis.');
  }
  if (!Number.isInteger(params.expectedVersion) || params.expectedVersion < 0) {
    throw new OrderValidationError('expectedVersion invalide (entier >= 0 requis).');
  }

  const orderRef = db.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(params.orderId);

  return db.runTransaction(async (tx: TransactionLike) => {
    // 1. READ FIRST
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      throw new OrderNotFoundError(params.orderId);
    }

    const currentData = snap.data() || {};
    const currentVersion = typeof currentData.version === 'number' ? currentData.version : 0;
    if (currentVersion !== params.expectedVersion) {
      throw new VersionConflictError(params.expectedVersion, currentVersion);
    }

    const { updates, changedFields } = params.authorizeAndBuildUpdates(currentData);
    const cleanUpdates = stripImmutableOrderFields(updates);
    const mergedChangedFields = Array.from(
      new Set([...(changedFields ?? []), ...Object.keys(cleanUpdates)])
    );
    const nextVersion = currentVersion + 1;
    const reference = String(currentData.reference || currentData.number || params.orderId);

    const nextPayload: Record<string, any> = {
      ...cleanUpdates,
      version: nextVersion,
      updatedAt: serverTimestamp,
    };

    // 2. WRITES AFTER READS (2 writes total << 500 limit)
    tx.update(orderRef, nextPayload);
    const auditId = writeAuditEntryInTransaction(
      tx,
      db,
      {
        orderId: params.orderId,
        orderRef: reference,
        action: params.action,
        actor: { uid: params.actor.uid.trim(), role: params.actor.role },
        orderVersion: nextVersion,
        changedFields: mergedChangedFields,
        before: currentData,
        after: { ...currentData, ...nextPayload },
      },
      serverTimestamp
    );

    return {
      orderId: params.orderId,
      reference,
      previousVersion: currentVersion,
      version: nextVersion,
      auditId,
    };
  });
}
