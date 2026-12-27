import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { ESTIMATION_NEW_ORDERS_COLLECTION } from '@/lib/estimation-new/transitaire-service';
import { sanitizeRecordForPartner } from '@/lib/estimation-new/real-data-adapter';
import { assertCommercialCanAccessOrder } from '@/lib/estimation-new/server/order-transaction-engine';
import {
  handleEstimationRouteError,
  resolveEstimationRole,
  updateOrderOperation,
} from '@/lib/estimation-new/server/order-service';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireSession();
    const role = await resolveEstimationRole(user);
    const { id } = await context.params;
    const orderId = decodeURIComponent(id);

    const { adminDb } = getFirebaseAdmin();
    if (!adminDb) {
      return NextResponse.json({ error: 'Base de données indisponible.' }, { status: 503 });
    }
    const snap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Dossier introuvable.' }, { status: 404 });
    }
    const raw = { id: snap.id, ...(snap.data() || {}) } as Record<string, any>;

    if (role === 'transitaire') {
      if (!raw.forwarderId || raw.forwarderId !== user.uid) {
        return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 });
      }
      return NextResponse.json({ order: sanitizeRecordForPartner(raw, 'transitaire') });
    }
    if (role === 'fournisseur') {
      if (!raw.supplierId || raw.supplierId !== user.uid) {
        return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 });
      }
      return NextResponse.json({ order: sanitizeRecordForPartner(raw, 'fournisseur') });
    }
    if (role === 'commercial') {
      assertCommercialCanAccessOrder(raw, { uid: user.uid, role: 'commercial', name: user.displayName });
    }

    return NextResponse.json({ order: raw });
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireSession();
    const role = await resolveEstimationRole(user);
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const result = await updateOrderOperation(user, role, decodeURIComponent(id), body);
    return NextResponse.json(result);
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
