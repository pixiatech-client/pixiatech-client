'use server';

import {
  AuthError,
  requireAdminOrCommercialFresh,
  requireSession,
  type AuthUser,
} from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  assignOrderToForwarder,
  isTransitaireRole,
  listTransitaireOrders,
  updateTransitaireTracking,
  type TransitaireOrderView,
} from '@/lib/estimation-new/transitaire-service';

async function requireTransitaireOrAdmin(): Promise<AuthUser> {
  const user = await requireSession();
  if (user.status !== 'approved') {
    throw new AuthError('Access denied. Account not approved.', 403);
  }
  if (user.role === 'admin') return user;
  if (await isTransitaireRole(user.role)) return user;
  throw new AuthError('Access denied. Insufficient role.', 403);
}

export async function getTransitaireOrdersAction(): Promise<{
  success: boolean;
  orders?: TransitaireOrderView[];
  error?: string;
}> {
  try {
    const user = await requireTransitaireOrAdmin();
    const orders = await listTransitaireOrders(user);
    return { success: true, orders };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Erreur lors du chargement des commandes.' };
  }
}

export async function updateTransitaireTrackingAction(
  orderId: string,
  trackingNumber: string
): Promise<{
  success: boolean;
  order?: TransitaireOrderView;
  error?: string;
}> {
  try {
    const user = await requireTransitaireOrAdmin();
    const order = await updateTransitaireTracking(user, orderId, trackingNumber);
    return { success: true, order };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Erreur lors de la mise à jour du suivi.' };
  }
}

export async function assignOrderToForwarderAction(
  orderId: string,
  forwarderId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAdminOrCommercialFresh();
    await assignOrderToForwarder(actor, orderId, forwarderId);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Erreur lors de l’attribution au transitaire.' };
  }
}

export async function listApprovedForwardersAction(): Promise<{
  success: boolean;
  forwarders?: Array<{ uid: string; displayName: string; email: string }>;
  error?: string;
}> {
  try {
    await requireAdminOrCommercialFresh();
    const { adminDb } = getFirebaseAdmin();
    if (!adminDb) return { success: false, error: 'Service unavailable.' };

    const snap = await adminDb
      .collection('users')
      .where('role', '==', 'transitaire')
      .where('status', '==', 'approved')
      .get();

    const forwarders = snap.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        uid: doc.id,
        displayName: String(d.displayName || d.email || doc.id),
        email: String(d.email || ''),
      };
    });

    return { success: true, forwarders };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Erreur lors du chargement des transitaires.' };
  }
}

export interface TransitaireChatContact {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: string;
  status: string;
  isOnline?: boolean;
}

/**
 * Action limitée pour la messagerie du transitaire :
 * ne renvoie que les contacts autorisés (admin & commercial approuvés, sans pairs transitaires,
 * sans jetons de session ni données d'administration).
 */
export async function getTransitaireChatContactsAction(): Promise<TransitaireChatContact[]> {
  try {
    const currentUser = await requireTransitaireOrAdmin();
    const { adminDb } = getFirebaseAdmin();
    if (!adminDb) return [];

    const snap = await adminDb
      .collection('users')
      .where('status', '==', 'approved')
      .where('role', 'in', ['admin', 'commercial'])
      .get();

    return snap.docs
      .filter((doc) => doc.id !== currentUser.uid)
      .map((doc) => {
        const d = doc.data() || {};
        return {
          uid: doc.id,
          displayName: String(d.displayName || d.email || 'Utilisateur'),
          email: String(d.email || ''),
          ...(d.photoURL ? { photoURL: String(d.photoURL) } : {}),
          role: String(d.role || ''),
          status: 'approved',
          isOnline: Boolean(d.isOnline),
        };
      });
  } catch {
    return [];
  }
}
