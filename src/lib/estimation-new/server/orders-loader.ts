import { FieldValue } from 'firebase-admin/firestore';
import type { AuthUser } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  deduplicateRecords,
  mapLegacyRecordToEstimation,
  normalizeOrderMode,
  sanitizeRecordForPartner,
} from '@/lib/estimation-new/real-data-adapter';
import { isOrderVisibleToCommercial } from '@/lib/estimation-new/shared/orderRules';
import { ESTIMATION_NEW_ORDERS_COLLECTION } from '@/lib/estimation-new/transitaire-service';
import { ensureCustomersForOrders } from '@/lib/estimation-new/server/customer-attachment-service';

const PRODUCT_IMG_CACHE_TTL_MS = 60_000;
let _productImgCache: { map: Map<string, string>; ts: number } | null = null;

// List-only projection for legacy `quotes`: excludes heavy `signatureDataUrl` (~700KB/doc)
// and `priceSnapshot` so list loading matches the legacy `/admin/quote-requests` speed.
const LEGACY_QUOTES_LIST_FIELDS = [
  'number',
  'orderNumber',
  'quoteId',
  'client',
  'companyName',
  'clientName',
  'customerName',
  'email',
  'customerEmail',
  'phone',
  'customerPhone',
  'address',
  'shippingAddress',
  'status',
  'createdAt',
  'updatedAt',
  'treatedAt',
  'totalPurchase',
  'totalClient',
  'totalQuote',
  'totalAmount',
  'amountPaid',
  'subtotal',
  'totalHT',
  'deliveryCost',
  'installationCost',
  'supplierId',
  'supplierName',
  'supplierReadyForDelivery',
  'supplierStatus',
  'forwarderId',
  'forwarderName',
  'assignedSalesUid',
  'assignedSalesName',
  'commercialId',
  'commercialName',
  'trackingNumber',
  'paymentStatus',
  'paymentConfirmed',
  'emailVerified',
  'products',
  'productName',
  'productId',
  'quantity',
  'productPrice',
  'transactionType',
  'type',
  'configuratorType',
  'channel',
  'source',
  'origin',
  'history',
  'rentalStart',
  'rentalStartDate',
  'rentalEnd',
  'rentalEndDate',
  'rentalPeriod',
  'rentalStartTime',
  'rentalEndTime',
  'eventLocation',
  'installationCity',
  'customerId',
  'sitePhoto',
  'installationPhoto',
  'signedAt',
  'contractUrl',
  'rentalContract',
  'contractSigned',
  'contractResignRequested',
  'contractResignRequestedAt',
];

function serializeValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(serializeValue);
  if (typeof val === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

function normalizeNewDoc(id: string, raw: Record<string, any>): Record<string, any> {
  const { deliveryCode: _dc, deliveryCodeHash: _dch, ...rest } = raw;
  return {
    id,
    sourceCollection: ESTIMATION_NEW_ORDERS_COLLECTION,
    ...rest,
    status: rest.status === 'transitaire' ? 'en_livraison' : rest.status,
    mode: normalizeOrderMode(rest.mode),
  };
}

async function loadDefaultSharePermissions(
  adminDb: FirebaseFirestore.Firestore
): Promise<{ applyToAll: boolean; supplier?: Record<string, any>; forwarder?: Record<string, any> } | null> {
  try {
    const snap = await adminDb.collection('estimation_new_settings').doc('permissions_defaults').get();
    if (!snap.exists) return null;
    const d = snap.data() || {};
    if (d.applyToAll !== true) return null;
    return {
      applyToAll: true,
      ...(d.supplier && typeof d.supplier === 'object' ? { supplier: d.supplier } : {}),
      ...(d.forwarder && typeof d.forwarder === 'object' ? { forwarder: d.forwarder } : {}),
    };
  } catch {
    return null;
  }
}

function applyDefaultPermissionsToRecord(
  record: Record<string, any>,
  defaults: { applyToAll: boolean; supplier?: Record<string, any>; forwarder?: Record<string, any> } | null
): Record<string, any> {
  if (!defaults || !defaults.applyToAll) return record;
  if (record.sharePermissions?.isException === true) return record;
  return {
    ...record,
    sharePermissions: {
      ...(record.sharePermissions || { destination: 'warehouse' }),
      ...(defaults.supplier ? { supplier: defaults.supplier } : {}),
      ...(defaults.forwarder ? { forwarder: defaults.forwarder } : {}),
      isException: false,
    },
  };
}

export async function loadDashboardOrders(
  user: Pick<AuthUser, 'uid' | 'displayName'>,
  role: 'admin' | 'commercial' | 'fournisseur' | 'transitaire'
): Promise<Record<string, any>[]> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];
  const newCol = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION);

  if (role === 'transitaire') {
    const [newSnap, saleSnap, rentalSnap, quotesSnap, defaultPerms] = await Promise.all([
      newCol.where('forwarderId', '==', user.uid).limit(100).get(),
      adminDb.collection('sale_orders').where('forwarderId', '==', user.uid).limit(100).get(),
      adminDb.collection('rental_orders').where('forwarderId', '==', user.uid).limit(100).get(),
      adminDb.collection('quotes').where('forwarderId', '==', user.uid).limit(100).get(),
      loadDefaultSharePermissions(adminDb),
    ]);
    const combined = deduplicateRecords([
      ...newSnap.docs.map((d) => normalizeNewDoc(d.id, d.data() || {})),
      ...saleSnap.docs.map((d) => mapLegacyRecordToEstimation('sale_orders', d.id, d.data() || {})),
      ...rentalSnap.docs.map((d) => mapLegacyRecordToEstimation('rental_orders', d.id, d.data() || {})),
      ...quotesSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
    ])
      .filter((r) => Boolean(r.forwarderId) && r.forwarderId === user.uid)
      .map((r) => applyDefaultPermissionsToRecord(r, defaultPerms));
    return combined.map((r) => serializeValue(sanitizeRecordForPartner(r, 'transitaire')));
  }

  if (role === 'fournisseur') {
    const [newSnap, saleSnap, rentalSnap, quotesSnap, defaultPerms] = await Promise.all([
      newCol.where('supplierId', '==', user.uid).limit(100).get(),
      adminDb.collection('sale_orders').where('supplierId', '==', user.uid).limit(100).get(),
      adminDb.collection('rental_orders').where('supplierId', '==', user.uid).limit(100).get(),
      adminDb.collection('quotes').where('supplierId', '==', user.uid).limit(100).get(),
      loadDefaultSharePermissions(adminDb),
    ]);
    const combined = deduplicateRecords([
      ...newSnap.docs.map((d) => normalizeNewDoc(d.id, d.data() || {})),
      ...saleSnap.docs.map((d) => mapLegacyRecordToEstimation('sale_orders', d.id, d.data() || {})),
      ...rentalSnap.docs.map((d) => mapLegacyRecordToEstimation('rental_orders', d.id, d.data() || {})),
      ...quotesSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
    ])
      .filter((r) => Boolean(r.supplierId) && r.supplierId === user.uid)
      .map((r) => applyDefaultPermissionsToRecord(r, defaultPerms));
    return combined.map((r) => serializeValue(sanitizeRecordForPartner(r, 'fournisseur')));
  }

  const needProducts =
    !_productImgCache || Date.now() - _productImgCache.ts > PRODUCT_IMG_CACHE_TTL_MS;
  const [newSnap, quotesSnap, saleSnap, rentalSnap, productsSnap, defaultPerms] = await Promise.all([
    newCol.limit(200).get(),
    adminDb
      .collection('quotes')
      .select(...LEGACY_QUOTES_LIST_FIELDS)
      .limit(200)
      .get(),
    adminDb.collection('sale_orders').limit(200).get(),
    adminDb.collection('rental_orders').limit(200).get(),
    needProducts ? adminDb.collection('products').limit(200).get() : Promise.resolve(null),
    loadDefaultSharePermissions(adminDb),
  ]);

  let productImageLookup: Map<string, string>;
  if (productsSnap) {
    productImageLookup = new Map<string, string>();
    for (const pDoc of productsSnap.docs) {
      const pd = pDoc.data() || {};
      const img =
        (typeof pd.imageUrl === 'string' && pd.imageUrl.trim()) ||
        (Array.isArray(pd.images) && typeof pd.images[0] === 'string' && pd.images[0].trim()) ||
        (typeof pd.image === 'string' && pd.image.trim()) ||
        '';
      if (!img) continue;
      productImageLookup.set(pDoc.id, img);
      if (typeof pd.reference === 'string' && pd.reference.trim()) {
        productImageLookup.set(pd.reference.trim(), img);
      }
      if (typeof pd.name === 'string' && pd.name.trim()) {
        productImageLookup.set(pd.name.trim().toLowerCase(), img);
      }
    }
    _productImgCache = { map: productImageLookup, ts: Date.now() };
  } else {
    productImageLookup = _productImgCache!.map;
  }

  const combined = deduplicateRecords([
    ...newSnap.docs.map((d) => normalizeNewDoc(d.id, d.data() || {})),
    ...saleSnap.docs.map((d) => mapLegacyRecordToEstimation('sale_orders', d.id, d.data() || {})),
    ...rentalSnap.docs.map((d) => mapLegacyRecordToEstimation('rental_orders', d.id, d.data() || {})),
    ...quotesSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
  ])
    .map((r) => applyDefaultPermissionsToRecord(r, defaultPerms))
    .map((r) => {
      if (!Array.isArray(r.products)) return r;
      const enrichedProducts = r.products.map((p: any) => {
        if (typeof p?.imageUrl === 'string' && p.imageUrl.trim()) return p;
        const img =
          productImageLookup.get(String(p?.reference || '').trim()) ||
          productImageLookup.get(String(p?.id || '').trim()) ||
          productImageLookup.get(String(p?.name || '').trim().toLowerCase()) ||
          '';
        return img ? { ...p, imageUrl: img } : p;
      });
      return { ...r, products: enrichedProducts };
    })
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

  const attachedOrders = await ensureCustomersForOrders(
    adminDb,
    combined,
    FieldValue.serverTimestamp()
  );
  return attachedOrders.map(serializeValue);
}
