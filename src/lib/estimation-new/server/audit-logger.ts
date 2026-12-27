/**
 * Append-only server-side audit logger for Estimation New (Phase 5B-1).
 *
 * Guarantees:
 * - Written exclusively inside server Firestore transactions alongside order mutations.
 * - Never exposes or duplicates unnecessary PII (contact/personal fields are masked
 *   with a modification marker only).
 * - Never stores tokens, passwords, raw attachments, or payment secrets.
 */

export const ESTIMATION_NEW_AUDIT_COLLECTION = 'estimation_new_audit';

export type AuditAction =
  | 'create'
  | 'update'
  | 'assign_supplier'
  | 'assign_forwarder'
  | 'supplier_status'
  | 'tracking_update'
  | 'payment_declared'
  | 'payment_validated'
  | 'receipt_confirmed'
  | 'dispute_opened'
  | 'invoice_generated';

export type AuditActorRole =
  | 'admin'
  | 'commercial'
  | 'fournisseur'
  | 'transitaire'
  | 'client';

export interface AuditActor {
  uid: string;
  role: AuditActorRole;
}

export type AuditScalar = string | number | boolean | null;

export interface AuditFieldChange {
  field: string;
  from: AuditScalar;
  to: AuditScalar;
}

export interface AuditEntryRecord {
  orderId: string;
  orderRef: string;
  action: AuditAction;
  actorUid: string;
  actorRole: AuditActorRole;
  orderVersion: number;
  changedFields: string[];
  changes: AuditFieldChange[];
  createdAt: unknown;
}

export interface TransactionLike {
  get(ref: any): Promise<any>;
  set(ref: any, data: Record<string, any>, options?: { merge?: boolean }): any;
  update(ref: any, data: Record<string, any>): any;
}

export interface FirestoreLike {
  collection(name: string): {
    doc(id?: string): any;
  };
  runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T>;
}

const PII_EXACT_FIELDS = new Set([
  'clientName',
  'clientEmail',
  'clientPhone',
  'customerName',
  'customerEmail',
  'customerPhone',
  'deliveryAddress',
  'billingAddress',
  'iban',
  'bic',
  'token',
  'password',
  'receiptPhoto',
]);

const PII_PREFIXES = ['client.', 'billing.', 'shipping.', 'paymentDetails.'];

export function isPiiOrSensitiveField(field: string): boolean {
  if (PII_EXACT_FIELDS.has(field)) return true;
  return PII_PREFIXES.some((prefix) => field.startsWith(prefix));
}

function getNestedValue(obj: Record<string, any> | undefined, path: string): unknown {
  if (!obj) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, path)) {
    return obj[path];
  }
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function toAuditScalar(val: unknown): AuditScalar {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  return '[objet]';
}

/**
 * Builds a sanitized list of field changes.
 * Personal/contact fields only record the field name and `'***modifié***'`
 * without duplicating raw PII into `estimation_new_audit`.
 */
export function buildSanitizedAuditChanges(
  before: Record<string, any> | undefined,
  after: Record<string, any>,
  changedFields: string[]
): AuditFieldChange[] {
  const uniqueFields = Array.from(new Set(changedFields.filter(Boolean)));
  return uniqueFields.map((field) => {
    if (isPiiOrSensitiveField(field)) {
      return {
        field,
        from: null,
        to: '***modifié***',
      };
    }
    return {
      field,
      from: toAuditScalar(getNestedValue(before, field)),
      to: toAuditScalar(getNestedValue(after, field)),
    };
  });
}

export interface WriteAuditParams {
  orderId: string;
  orderRef: string;
  action: AuditAction;
  actor: AuditActor;
  orderVersion: number;
  changedFields: string[];
  before?: Record<string, any>;
  after: Record<string, any>;
}

/**
 * Appends an immutable audit entry inside an active Firestore transaction.
 * Must be called after all `tx.get(...)` calls in the transaction.
 */
export function writeAuditEntryInTransaction(
  tx: TransactionLike,
  db: FirestoreLike,
  params: WriteAuditParams,
  serverTimestamp: unknown
): string {
  const auditRef = db.collection(ESTIMATION_NEW_AUDIT_COLLECTION).doc();
  const uniqueFields = Array.from(new Set(params.changedFields.filter(Boolean)));
  const entry: AuditEntryRecord = {
    orderId: params.orderId,
    orderRef: params.orderRef,
    action: params.action,
    actorUid: params.actor.uid,
    actorRole: params.actor.role,
    orderVersion: params.orderVersion,
    changedFields: uniqueFields,
    changes: buildSanitizedAuditChanges(params.before, params.after, uniqueFields),
    createdAt: serverTimestamp,
  };
  tx.set(auditRef, entry);
  return auditRef.id;
}
