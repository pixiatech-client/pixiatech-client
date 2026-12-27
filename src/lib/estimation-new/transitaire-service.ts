import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { AuthError, type AuthUser } from '@/lib/auth-guards';

export const ESTIMATION_NEW_ORDERS_COLLECTION = 'estimation_new_orders';

export interface TransitaireProductItem {
  name: string;
  quantity: number;
  reference?: string;
}

export interface TransitaireOrderView {
  id: string;
  reference: string;
  status: string;
  supplierReadyForDelivery: boolean;
  supplierReadyAt: string | null;
  isReadOnly: boolean;
  forwarderId: string | null;
  forwarderName: string | null;
  trackingNumber: string;
  trackingUpdatedAt: string | null;
  deliveryAddress: string | null;
  productsSummary: TransitaireProductItem[];
  createdAt: string | null;
}

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (val instanceof Date) return val.toISOString();
  return null;
}

/**
 * Filtre strictement les champs retournés au rôle transitaire :
 * aucune marge, aucun prix d'achat/vente, aucune donnée d'administration.
 */
export function sanitizeOrderForTransitaire(
  id: string,
  raw: Record<string, any>
): TransitaireOrderView {
  const supplierReadyForDelivery = Boolean(raw.supplierReadyForDelivery);
  const productsRaw = Array.isArray(raw.productsSummary)
    ? raw.productsSummary
    : Array.isArray(raw.products)
      ? raw.products
      : [];

  const productsSummary: TransitaireProductItem[] = productsRaw.map((p: any) => ({
    name: String(p?.name || p?.label || 'Produit'),
    quantity: Number(p?.quantity || 1),
    ...(p?.reference ? { reference: String(p.reference) } : {}),
  }));

  return {
    id,
    reference: String(raw.reference || raw.number || id),
    status: String(raw.status || 'en_attente'),
    supplierReadyForDelivery,
    supplierReadyAt: toIsoString(raw.supplierReadyAt),
    isReadOnly: !supplierReadyForDelivery,
    forwarderId: raw.forwarderId ? String(raw.forwarderId) : null,
    forwarderName: raw.forwarderName ? String(raw.forwarderName) : null,
    trackingNumber: raw.trackingNumber ? String(raw.trackingNumber) : '',
    trackingUpdatedAt: toIsoString(raw.trackingUpdatedAt),
    deliveryAddress: raw.deliveryAddress ? String(raw.deliveryAddress) : null,
    productsSummary,
    createdAt: toIsoString(raw.createdAt),
  };
}

export async function isTransitaireRole(roleId: string): Promise<boolean> {
  if (roleId === 'transitaire') return true;
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb || !roleId) return false;
  const roleDoc = await adminDb.collection('roles').doc(roleId).get();
  return roleDoc.exists && roleDoc.data()?.roleTemplate === 'transitaire';
}

export async function listTransitaireOrders(user: AuthUser): Promise<TransitaireOrderView[]> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    throw new AuthError('Service unavailable.', 503);
  }

  const isAdmin = user.role === 'admin';
  const isTransitaire = await isTransitaireRole(user.role);

  if (!isAdmin && !isTransitaire) {
    throw new AuthError('Access denied. Insufficient role.', 403);
  }

  const collectionRef = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION);
  const snap = isAdmin
    ? await collectionRef.limit(100).get()
    : await collectionRef.where('forwarderId', '==', user.uid).limit(100).get();

  const orders = snap.docs.map((doc) => sanitizeOrderForTransitaire(doc.id, doc.data() || {}));

  return orders.sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeB - timeA;
  });
}

export async function assignOrderToForwarder(
  actor: AuthUser,
  orderId: string,
  forwarderId: string
): Promise<void> {
  if (actor.role !== 'admin' && actor.role !== 'commercial') {
    throw new AuthError('Seul un administrateur ou un commercial peut attribuer un transitaire.', 403);
  }

  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) {
    throw new AuthError('Service unavailable.', 503);
  }

  const cleanOrderId = orderId.trim();
  const cleanForwarderId = forwarderId.trim();
  if (!cleanOrderId || !cleanForwarderId) {
    throw new AuthError('Identifiant de commande ou de transitaire manquant.', 400);
  }

  const forwarderDoc = await adminDb.collection('users').doc(cleanForwarderId).get();
  if (!forwarderDoc.exists) {
    throw new AuthError('Transitaire introuvable.', 404);
  }

  const forwarderData = forwarderDoc.data() || {};
  const validForwarderRole = await isTransitaireRole(String(forwarderData.role || ''));
  if (!validForwarderRole || forwarderData.status !== 'approved') {
    throw new AuthError('Le compte cible n’est pas un transitaire approuvé.', 400);
  }

  await adminDb
    .collection(ESTIMATION_NEW_ORDERS_COLLECTION)
    .doc(cleanOrderId)
    .set(
      {
        forwarderId: cleanForwarderId,
        forwarderName: String(forwarderData.displayName || forwarderData.email || cleanForwarderId),
        forwarderAssignedAt: FieldValue.serverTimestamp(),
        forwarderAssignedBy: actor.uid,
      },
      { merge: true }
    );
}

export async function updateTransitaireTracking(
  actor: AuthUser,
  orderId: string,
  trackingNumber: string
): Promise<TransitaireOrderView> {
  const isAdmin = actor.role === 'admin';
  const isTransitaire = await isTransitaireRole(actor.role);

  if (!isAdmin && !isTransitaire) {
    throw new AuthError('Accès refusé.', 403);
  }

  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) {
    throw new AuthError('Service unavailable.', 503);
  }

  const cleanOrderId = orderId.trim();
  const cleanTracking = trackingNumber.trim();
  if (!cleanOrderId) {
    throw new AuthError('Identifiant de commande manquant.', 400);
  }
  if (cleanTracking.length < 3) {
    throw new AuthError('Le numéro de suivi doit contenir au moins 3 caractères.', 400);
  }

  const orderRef = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(cleanOrderId);
  const orderDoc = await orderRef.get();
  if (!orderDoc.exists) {
    throw new AuthError('Commande introuvable.', 404);
  }

  const orderData = orderDoc.data() || {};

  if (!isAdmin && orderData.forwarderId !== actor.uid) {
    throw new AuthError('Accès refusé : cette commande ne vous est pas attribuée.', 403);
  }

  if (!orderData.supplierReadyForDelivery) {
    throw new AuthError(
      'Commande en lecture seule : le fournisseur doit d’abord cliquer « Prête à être livrée ».',
      403
    );
  }

  await orderRef.update({
    trackingNumber: cleanTracking,
    trackingUpdatedAt: FieldValue.serverTimestamp(),
    trackingUpdatedBy: actor.uid,
  });

  const updated = await orderRef.get();
  return sanitizeOrderForTransitaire(updated.id, updated.data() || {});
}
