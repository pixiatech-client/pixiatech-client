import { NextRequest, NextResponse } from 'next/server';
import { getClientSessionCustomerId } from '@/lib/client-session';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  mutateOrderTransactionally,
} from '@/lib/estimation-new/server/order-transaction-engine';
import { handleEstimationRouteError } from '@/lib/estimation-new/server/order-service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    const { adminDb, FieldValue } = getFirebaseAdmin();
    if (!adminDb) {
      return NextResponse.json({ error: 'Base de données indisponible' }, { status: 503 });
    }

    const { id } = await context.params;
    const orderId = decodeURIComponent(id);
    const body = await req.json().catch(() => ({}));
    const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '').slice(0, 6) : '';
    if (code.length !== 6) {
      return NextResponse.json({ error: 'Code à 6 chiffres requis.' }, { status: 400 });
    }

    const snap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Commande introuvable.' }, { status: 404 });
    }
    const data = snap.data() || {};
    if (!data.customerId || data.customerId !== customerId) {
      return NextResponse.json({ error: 'Commande non accessible.' }, { status: 403 });
    }

    const expectedCode = String(data.deliveryCode || '');
    const currentAttempts = typeof data.deliveryCodeAttempts === 'number' ? data.deliveryCodeAttempts : 0;
    const expectedVersion = typeof data.version === 'number' ? data.version : 0;

    if (expectedCode && code === expectedCode) {
      await mutateOrderTransactionally(
        adminDb,
        {
          orderId,
          expectedVersion,
          actor: { uid: `client:${customerId}`, role: 'client' },
          action: 'receipt_confirmed',
          authorizeAndBuildUpdates: () => ({
            updates: {
              status: 'reception_confirmee',
              receiptConfirmed: true,
              receiptConfirmedAt: FieldValue.serverTimestamp(),
              deliveryCodeVerifiedAt: FieldValue.serverTimestamp(),
            },
            changedFields: ['status', 'receiptConfirmed'],
          }),
        },
        FieldValue.serverTimestamp()
      );
      const updated = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
      return NextResponse.json({
        ok: true,
        status: 'confirmed',
        order: { id: updated.id, ...(updated.data() || {}) },
      });
    }

    const nextAttempts = currentAttempts + 1;
    const locked = nextAttempts >= 3;
    await mutateOrderTransactionally(
      adminDb,
      {
        orderId,
        expectedVersion,
        actor: { uid: `client:${customerId}`, role: 'client' },
        action: 'update',
        authorizeAndBuildUpdates: () => ({
          updates: {
            deliveryCodeAttempts: nextAttempts,
            ...(locked ? { deliveryCodeLocked: true } : {}),
          },
          changedFields: ['deliveryCodeAttempts'],
        }),
      },
      FieldValue.serverTimestamp()
    );
    const updated = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
    return NextResponse.json({
      ok: false,
      status: locked ? 'locked' : 'wrong_code',
      attemptsRemaining: Math.max(0, 3 - nextAttempts),
      error: locked ? 'Nombre maximal de tentatives atteint.' : 'Code de livraison incorrect.',
      order: { id: updated.id, ...(updated.data() || {}) },
    });
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
