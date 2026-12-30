import { NextRequest, NextResponse } from 'next/server';
import { getClientSessionCustomerId } from '@/lib/client-session';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { handleEstimationRouteError } from '@/lib/estimation-new/server/order-service';
import { verifyDeliveryCodeOnDb } from '@/lib/estimation-new/server/delivery-code-service';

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
    const method = body?.method === 'offline_code' ? 'offline_code' : 'client_code';

    const result = await verifyDeliveryCodeOnDb({
      adminDb,
      serverTs: FieldValue.serverTimestamp(),
      orderId,
      code,
      method,
      actor: { uid: `client:${customerId}`, role: 'client' },
      requireCustomerId: customerId,
    });

    const sanitizedOrder = { ...result.order };
    delete sanitizedOrder.deliveryCode;
    delete sanitizedOrder.deliveryCodeHash;

    return NextResponse.json({
      ok: result.ok,
      status: result.status,
      attemptsRemaining: result.attemptsRemaining,
      ...(result.error ? { error: result.error } : {}),
      order: sanitizedOrder,
    });
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
