import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { AuthError } from '@/lib/auth-guards';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  mutateOrderTransactionally,
} from '@/lib/estimation-new/server/order-transaction-engine';

export type DeliveryCodeActorRole =
  | 'admin'
  | 'commercial'
  | 'fournisseur'
  | 'transitaire'
  | 'client';

async function fetchOrderDoc(
  adminDb: Firestore,
  orderId: string
): Promise<Record<string, any> | null> {
  const snap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...(snap.data() || {}) };
}

export const DELIVERY_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const DELIVERY_CODE_MAX_ATTEMPTS = 3;

export function hashDeliveryCode(orderId: string, code: string): string {
  return createHash('sha256').update(`${orderId}:${code}`).digest('hex');
}

export function verifyDeliveryCodeHash(
  orderId: string,
  code: string,
  storedHash: string
): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const candidate = hashDeliveryCode(orderId, code);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export async function requestDeliveryCodeOnDb(params: {
  adminDb: Firestore;
  serverTs: FirebaseFirestore.FieldValue;
  orderId: string;
  actor: { uid: string; role: DeliveryCodeActorRole; name?: string };
}): Promise<{ order: Record<string, any>; otpCode: string }> {
  const { adminDb, serverTs, orderId, actor } = params;
  const existing = await fetchOrderDoc(adminDb, orderId);
  if (!existing) {
    throw new AuthError('Commande introuvable.', 404);
  }
  const expectedVersion = typeof existing.version === 'number' ? existing.version : 0;
  const otpCode = String(randomInt(100000, 1000000));
  const codeHash = hashDeliveryCode(orderId, otpCode);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + DELIVERY_CODE_TTL_MS).toISOString();

  const res = await mutateOrderTransactionally(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor,
      action: 'update',
      authorizeAndBuildUpdates: (current) => {
        if (current.deliveryProof?.verified || current.deliveryProof?.status === 'confirmed') {
          throw new AuthError(
            'Le code de livraison a déjà été validé pour cette commande.',
            400
          );
        }
        return {
          updates: {
            ...(current.status === 'archive' ? { status: 'livraison_client' } : {}),
            deliveryCode: null,
            deliveryCodeHash: codeHash,
            deliveryCodeCreatedAt: nowIso,
            deliveryCodeExpiresAt: expiresAtIso,
            deliveryCodeSentAt: serverTs,
            deliveryCodeAttempts: 0,
            deliveryCodeLocked: false,
            deliveryProof: {
              ...(current.deliveryProof || {}),
              hasCode: true,
              status: 'to_verify',
              verified: false,
              verifiedCode: null,
              verifiedAt: null,
              codeSentAt: nowIso,
              codeSentChannels: ['email', 'sms', 'app'],
              attempts: 0,
              maxAttempts: DELIVERY_CODE_MAX_ATTEMPTS,
              locked: false,
            },
          },
          changedFields: [
            ...(current.status === 'archive' ? ['status'] : []),
            'deliveryCodeHash',
            'deliveryCodeExpiresAt',
            'deliveryCodeSentAt',
            'deliveryProof',
          ],
        };
      },
    },
    serverTs
  );

  const order = await fetchOrderDoc(adminDb, res.orderId);
  return { order: order || { id: orderId }, otpCode };
}

export async function verifyDeliveryCodeOnDb(params: {
  adminDb: Firestore;
  serverTs: FirebaseFirestore.FieldValue;
  orderId: string;
  code: string;
  method: 'client_code' | 'offline_code';
  actor: { uid: string; role: DeliveryCodeActorRole; name?: string };
  requireCustomerId?: string;
}): Promise<{
  ok: boolean;
  status: 'confirmed' | 'wrong_code' | 'locked' | 'expired';
  attemptsRemaining: number;
  error?: string;
  order: Record<string, any>;
}> {
  const { adminDb, serverTs, orderId, code, method, actor, requireCustomerId } = params;
  const clean = String(code || '').replace(/\D/g, '').slice(0, 6);
  if (clean.length !== 6) {
    throw new AuthError('Code à 6 chiffres requis.', 400);
  }

  const existing = await fetchOrderDoc(adminDb, orderId);
  if (!existing) {
    throw new AuthError('Commande introuvable.', 404);
  }
  if (requireCustomerId && (!existing.customerId || existing.customerId !== requireCustomerId)) {
    throw new AuthError('Commande non accessible.', 403);
  }

  if (existing.deliveryProof?.verified || existing.deliveryProof?.status === 'confirmed') {
    return {
      ok: true,
      status: 'confirmed',
      attemptsRemaining: Math.max(
        0,
        DELIVERY_CODE_MAX_ATTEMPTS - (Number(existing.deliveryCodeAttempts) || 0)
      ),
      order: existing,
    };
  }

  const currentAttempts =
    typeof existing.deliveryCodeAttempts === 'number' ? existing.deliveryCodeAttempts : 0;
  if (
    existing.deliveryCodeLocked === true ||
    existing.deliveryProof?.locked === true ||
    currentAttempts >= DELIVERY_CODE_MAX_ATTEMPTS
  ) {
    return {
      ok: false,
      status: 'locked',
      attemptsRemaining: 0,
      error:
        'Nombre maximal de tentatives atteint (3/3). Demandez un nouveau code ou contactez votre conseiller.',
      order: existing,
    };
  }

  const expiresAtMs = existing.deliveryCodeExpiresAt
    ? Date.parse(String(existing.deliveryCodeExpiresAt))
    : NaN;
  if (Number.isFinite(expiresAtMs) && Date.now() > expiresAtMs) {
    return {
      ok: false,
      status: 'expired',
      attemptsRemaining: Math.max(0, DELIVERY_CODE_MAX_ATTEMPTS - currentAttempts),
      error: 'Ce code a expiré (validité 15 minutes). Veuillez demander un nouveau code.',
      order: existing,
    };
  }

  const storedHash =
    typeof existing.deliveryCodeHash === 'string' ? existing.deliveryCodeHash : '';
  const isOfflineDirect = method === 'offline_code' && !storedHash;
  const matched = isOfflineDirect
    ? false
    : verifyDeliveryCodeHash(orderId, clean, storedHash);

  const expectedVersion = typeof existing.version === 'number' ? existing.version : 0;
  const nowIso = new Date().toISOString();

  if (matched) {
    await mutateOrderTransactionally(
      adminDb,
      {
        orderId,
        expectedVersion,
        actor,
        action: 'receipt_confirmed',
        authorizeAndBuildUpdates: (current) => ({
          updates: {
            deliveryCode: null,
            deliveryCodeHash: null,
            receiptConfirmed: true,
            receiptConfirmedAt: serverTs,
            deliveryCodeVerifiedAt: serverTs,
            deliveryCodeAttempts: currentAttempts,
            deliveryCodeLocked: false,
            deliveryProof: {
              ...(current.deliveryProof || {}),
              hasCode: false,
              status: 'confirmed',
              verified: true,
              verifiedCode: clean,
              verifiedAt: nowIso,
              verifiedByClientId: requireCustomerId || current.customerId || null,
              verificationMethod: method,
              attempts: currentAttempts,
              maxAttempts: DELIVERY_CODE_MAX_ATTEMPTS,
              locked: false,
            },
          },
          changedFields: ['receiptConfirmed', 'deliveryProof'],
        }),
      },
      serverTs
    );
    const updated = await fetchOrderDoc(adminDb, orderId);
    return {
      ok: true,
      status: 'confirmed',
      attemptsRemaining: Math.max(0, DELIVERY_CODE_MAX_ATTEMPTS - currentAttempts),
      order: updated || { id: orderId },
    };
  }

  const nextAttempts = currentAttempts + 1;
  const locked = nextAttempts >= DELIVERY_CODE_MAX_ATTEMPTS;
  await mutateOrderTransactionally(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor,
      action: 'update',
      authorizeAndBuildUpdates: (current) => ({
        updates: {
          deliveryCodeAttempts: nextAttempts,
          ...(locked ? { deliveryCodeLocked: true } : {}),
          deliveryProof: {
            ...(current.deliveryProof || {}),
            status: 'to_verify',
            verified: false,
            attempts: nextAttempts,
            maxAttempts: DELIVERY_CODE_MAX_ATTEMPTS,
            locked,
          },
        },
        changedFields: ['deliveryCodeAttempts', 'deliveryProof'],
      }),
    },
    serverTs
  );
  const updated = await fetchOrderDoc(adminDb, orderId);
  return {
    ok: false,
    status: locked ? 'locked' : 'wrong_code',
    attemptsRemaining: Math.max(0, DELIVERY_CODE_MAX_ATTEMPTS - nextAttempts),
    error: locked
      ? 'Nombre maximal de tentatives atteint (3/3).'
      : `Code incorrect. Il vous reste ${Math.max(0, DELIVERY_CODE_MAX_ATTEMPTS - nextAttempts)} essai(s).`,
    order: updated || { id: orderId },
  };
}

export async function resetDeliveryCodeOnDb(params: {
  adminDb: Firestore;
  serverTs: FirebaseFirestore.FieldValue;
  orderId: string;
  actor: { uid: string; role: DeliveryCodeActorRole; name?: string };
}): Promise<{ order: Record<string, any> }> {
  const { adminDb, serverTs, orderId, actor } = params;
  if (actor.role !== 'admin' && actor.role !== 'commercial') {
    throw new AuthError('Action réservée à l’administrateur ou au commercial.', 403);
  }
  const existing = await fetchOrderDoc(adminDb, orderId);
  if (!existing) {
    throw new AuthError('Commande introuvable.', 404);
  }
  const expectedVersion = typeof existing.version === 'number' ? existing.version : 0;
  const nowIso = new Date().toISOString();
  const prevStatus = existing.deliveryProof?.verified
    ? `Code validé (${existing.deliveryProof?.verifiedCode || '******'}) le ${existing.deliveryProof?.verifiedAt || '—'}`
    : existing.deliveryProof?.locked
      ? `Bloqué après ${existing.deliveryProof?.attempts ?? 3} essais`
      : existing.deliveryProof?.status === 'to_verify'
        ? 'À vérifier'
        : 'En attente';

  await mutateOrderTransactionally(
    adminDb,
    {
      orderId,
      expectedVersion,
      actor,
      action: 'update',
      authorizeAndBuildUpdates: (current) => {
        const existingHistory = Array.isArray(current.history) ? current.history : [];
        const resetEntry = {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          date: nowIso,
          action: 'restauration',
          actionLabel: 'Réinitialisation du code de livraison',
          fromStatus: current.status,
          toStatus: current.status,
          actorName: actor.name || (actor.role === 'admin' ? 'Administrateur' : 'Commercial'),
          actorRole: actor.role,
          details: `Réinitialisé par ${actor.name || actor.role} le ${nowIso} · Ancien état : ${prevStatus}.`,
        };
        return {
          updates: {
            deliveryCode: null,
            deliveryCodeHash: null,
            deliveryCodeCreatedAt: null,
            deliveryCodeExpiresAt: null,
            deliveryCodeSentAt: null,
            deliveryCodeVerifiedAt: null,
            deliveryCodeAttempts: 0,
            deliveryCodeLocked: false,
            receiptConfirmed: false,
            deliveryProof: {
              hasCode: false,
              status: 'pending',
              verified: false,
              verifiedCode: null,
              verifiedAt: null,
              codeSentAt: null,
              attempts: 0,
              maxAttempts: DELIVERY_CODE_MAX_ATTEMPTS,
              locked: false,
            },
            history: [resetEntry, ...existingHistory].slice(0, 100),
          },
          changedFields: ['deliveryCodeHash', 'receiptConfirmed', 'deliveryProof', 'history'],
        };
      },
    },
    serverTs
  );

  const updated = await fetchOrderDoc(adminDb, orderId);
  return { order: updated || { id: orderId } };
}
