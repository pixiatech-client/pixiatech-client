import { getFirebaseAdmin } from '@/lib/firebase-admin';

export type AuditDocumentType =
  | 'quote'
  | 'estimation'
  | 'order'
  | 'product'
  | 'user'
  | 'settings'
  | 'other';

export type AuditActionType =
  | 'create'
  | 'update'
  | 'status_change'
  | 'price_change'
  | 'validate'
  | 'cancel'
  | 'archive'
  | 'reactivate'
  | 'transmit_supplier'
  | 'delete'
  | 'restore'
  | 'auth'
  | 'other';

export type AuditModule =
  | 'quotes'
  | 'estimations'
  | 'boutique'
  | 'produits'
  | 'dashboard'
  | 'users'
  | 'settings'
  | 'system';

export interface AuditFieldChange {
  field: string;
  label: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface AuditEventRecord {
  id: string;
  documentId: string;
  documentType: AuditDocumentType;
  documentLabel: string;
  actionType: AuditActionType;
  actionLabel: string;
  previousStatus: string | null;
  newStatus: string | null;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  userPhone?: string;
  userRole: string;
  timestamp: string;
  details: string;
  changes?: AuditFieldChange[];
  module: AuditModule;
  source?: 'audit' | 'legacy';
}

export interface RecordAuditEventInput {
  documentId: string;
  documentType: AuditDocumentType;
  documentLabel?: string;
  actionType: AuditActionType;
  actionLabel: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  userPhone?: string;
  userRole: string;
  details: string;
  changes?: AuditFieldChange[];
  module: AuditModule;
  timestamp?: Date;
}

/**
 * Builds a Firestore-safe payload for an append-only audit_events document.
 */
export function buildAuditEventPayload(
  input: RecordAuditEventInput,
  TimestampClass: typeof import('firebase-admin/firestore').Timestamp
) {
  const ts = input.timestamp
    ? TimestampClass.fromDate(input.timestamp)
    : TimestampClass.fromDate(new Date());

  return {
    documentId: input.documentId,
    documentType: input.documentType,
    documentLabel: input.documentLabel || input.documentId,
    actionType: input.actionType,
    actionLabel: input.actionLabel,
    previousStatus: input.previousStatus ?? null,
    newStatus: input.newStatus ?? null,
    userId: input.userId || 'system',
    userName: input.userName || 'Système',
    userPhotoUrl: input.userPhotoUrl || '',
    userRole: input.userRole || 'system',
    timestamp: ts,
    details: input.details || '',
    changes: Array.isArray(input.changes) ? input.changes : [],
    module: input.module,
  };
}

/**
 * Writes an append-only audit event to Firestore `audit_events` using Admin SDK.
 * Never throws so callers can decide whether to run inside a batch or non-blocking.
 */
export async function recordAuditEvent(input: RecordAuditEventInput): Promise<string | null> {
  try {
    const { adminDb, Timestamp } = getFirebaseAdmin();
    if (!adminDb) return null;
    const payload = buildAuditEventPayload(input, Timestamp);
    const ref = await adminDb.collection('audit_events').add(payload);
    return ref.id;
  } catch (err) {
    console.error('[recordAuditEvent] Failed:', err);
    return null;
  }
}

/**
 * Infers the semantic AuditActionType from a status transition.
 */
export function inferQuoteActionType(
  previousStatus: string | null | undefined,
  newStatus: string | null | undefined,
  hasSupplierAssignment?: boolean
): { actionType: AuditActionType; actionLabel: string } {
  if (!newStatus || newStatus === previousStatus) {
    return { actionType: 'update', actionLabel: 'Modification du dossier' };
  }
  if (newStatus === 'in_progress' && hasSupplierAssignment) {
    return { actionType: 'transmit_supplier', actionLabel: 'Transmission au fournisseur' };
  }
  if (newStatus === 'processed' || newStatus === 'delivered') {
    return { actionType: 'validate', actionLabel: newStatus === 'delivered' ? 'Commande livrée / validée' : 'Validation du dossier' };
  }
  if (newStatus === 'archived') {
    return { actionType: 'archive', actionLabel: 'Archivage du dossier' };
  }
  if (newStatus === 'trashed' || newStatus === 'cancelled') {
    return { actionType: 'cancel', actionLabel: 'Annulation / Mise en corbeille' };
  }
  if (
    (previousStatus === 'trashed' || previousStatus === 'archived' || previousStatus === 'cancelled') &&
    (newStatus === 'pending' || newStatus === 'in_progress')
  ) {
    return { actionType: 'reactivate', actionLabel: 'Réactivation du dossier' };
  }
  return { actionType: 'status_change', actionLabel: 'Changement de statut' };
}
