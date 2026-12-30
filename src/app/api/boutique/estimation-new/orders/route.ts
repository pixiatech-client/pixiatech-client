import { NextRequest, NextResponse } from 'next/server';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { getClientSessionCustomerId } from '@/lib/client-session';
import { ESTIMATION_NEW_ORDERS_COLLECTION } from '@/lib/estimation-new/transitaire-service';
import {
  deduplicateRecords,
  mapLegacyRecordToEstimation,
  sanitizeRecordForClient,
} from '@/lib/estimation-new/real-data-adapter';

/**
 * Route client dédiée (lecture seule, Phase 5A) sous `/api/boutique/estimation-new/orders`.
 * Authentifiée uniquement par `client_session`.
 */
export async function GET(req: NextRequest) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const { adminDb } = getFirebaseAdmin();
    if (!adminDb) {
      return NextResponse.json({ error: 'Base de données indisponible' }, { status: 503 });
    }

    const customerSnap = await adminDb.collection('customers').doc(customerId).get();
    const customerData = customerSnap.exists ? customerSnap.data() || {} : {};
    const customerEmail =
      typeof customerData.email === 'string' ? customerData.email.trim().toLowerCase() : '';
    const isEmailVerified = Boolean(customerData.emailVerified);

    const [newSnap, saleSnap, rentalSnap, quotesByIdSnap] = await Promise.all([
      adminDb
        .collection(ESTIMATION_NEW_ORDERS_COLLECTION)
        .where('customerId', '==', customerId)
        .limit(100)
        .get(),
      adminDb.collection('sale_orders').where('customerId', '==', customerId).limit(100).get(),
      adminDb.collection('rental_orders').where('customerId', '==', customerId).limit(100).get(),
      adminDb.collection('quotes').where('customerId', '==', customerId).limit(100).get(),
    ]);

    // Rattachement par email sur `quotes` uniquement si l'email est vérifié et que le document n'a pas de customerId
    let emailQuotesDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    if (isEmailVerified && customerEmail) {
      const [emailSnap, clientEmailSnap] = await Promise.all([
        adminDb.collection('quotes').where('email', '==', customerEmail).limit(100).get(),
        adminDb.collection('quotes').where('client.email', '==', customerEmail).limit(100).get(),
      ]);
      const seen = new Set<string>();
      for (const d of [...emailSnap.docs, ...clientEmailSnap.docs]) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        if (!d.data()?.customerId) emailQuotesDocs.push(d);
      }
    }

    const combined = deduplicateRecords([
      ...newSnap.docs.map((d) => ({
        id: d.id,
        sourceCollection: ESTIMATION_NEW_ORDERS_COLLECTION,
        ...(d.data() || {}),
      })),
      ...saleSnap.docs.map((d) => mapLegacyRecordToEstimation('sale_orders', d.id, d.data() || {})),
      ...rentalSnap.docs.map((d) =>
        mapLegacyRecordToEstimation('rental_orders', d.id, d.data() || {})
      ),
      ...quotesByIdSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
      ...emailQuotesDocs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
    ]).sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

    return NextResponse.json({
      orders: combined.map((r) =>
        sanitizeRecordForClient({
          ...r,
          customerId: r.customerId || customerId,
        })
      ),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Erreur lors du chargement des estimations.' },
      { status: 500 }
    );
  }
}
