import { randomBytes } from 'node:crypto';
import { ESTIMATION_NEW_ORDERS_COLLECTION } from '@/lib/estimation-new/transitaire-service';
import { mapLegacyRecordToEstimation } from '@/lib/estimation-new/real-data-adapter';
import { hashDeterministic } from './order-transaction-engine';
import type { FirestoreLike, TransactionLike } from './audit-logger';

export const CUSTOMERS_COLLECTION = 'customers';
export const CUSTOMER_KEYS_COLLECTION = 'estimation_new_customer_keys';

export interface CustomerAttachmentResult {
  customerId: string;
  accessStatus: 'active' | 'provisional' | 'disabled' | 'deleted';
  created: boolean;
  deleted: boolean;
  provisionalToken?: string;
  customer: Record<string, any>;
}

function normStr(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function normLower(val: unknown): string {
  return normStr(val).toLowerCase();
}

function normPhone(val: unknown): string {
  return normStr(val).replace(/[\s.\-()]/g, '');
}

function isSyntheticEmail(email: string): boolean {
  return (
    !email ||
    email.endsWith('@pixiatech.example') ||
    email.endsWith('@client.local')
  );
}

function isCustomerDeleted(data: Record<string, any> | undefined): boolean {
  if (!data) return false;
  return Boolean(data.deleted === true || data.deletedAt || data.status === 'deleted');
}

export function resolveCustomerAccessStatus(
  data: Record<string, any> | undefined
): CustomerAttachmentResult['accessStatus'] {
  if (!data) return 'provisional';
  if (isCustomerDeleted(data)) return 'deleted';
  if (data.accessStatus === 'disabled' || data.status === 'disabled') return 'disabled';
  if (data.accessStatus === 'provisional') return 'provisional';
  if (data.accessStatus === 'active') return 'active';
  // Legacy customer docs without `accessStatus` are only active if they have a password/login/activation timestamp
  if (data.passwordHash || data.activatedAt || data.lastLoginAt) return 'active';
  return 'provisional';
}

export function extractOrderClientIdentity(order: Record<string, any>) {
  const rawClient =
    order.client && typeof order.client === 'object'
      ? (order.client as Record<string, any>)
      : {};
  const email = normLower(rawClient.email ?? order.email ?? order.customerEmail);
  const company = normStr(
    rawClient.company ?? rawClient.companyName ?? order.companyName ?? order.customerCompany
  );
  const name = normStr(
    rawClient.name ?? rawClient.representative ?? order.clientName ?? order.customerName
  );
  const phone = normStr(rawClient.phone ?? order.phone ?? order.customerPhone);
  const address = normStr(
    rawClient.shippingAddress ??
      rawClient.address ??
      rawClient.billingAddress ??
      order.address ??
      order.city
  );
  return {
    email: isSyntheticEmail(email) ? '' : email,
    company,
    name: name || company || 'Client',
    phone,
    address,
    emailVerified: Boolean(rawClient.emailVerified ?? order.emailVerified),
  };
}

export function buildCustomerLookupKey(order: Record<string, any>): string {
  const id = extractOrderClientIdentity(order);
  if (id.email) return `email:${id.email}`;
  const p = normPhone(id.phone);
  const c = normLower(id.company);
  const n = normLower(id.name);
  if (p && (c || n)) return `phone_id:${p}::${c || n}`;
  if (p) return `phone:${p}`;
  if (c && n && c !== n) return `company_name:${c}::${n}`;
  if (c) return `company:${c}`;
  if (n && n !== 'client') return `name:${n}`;
  return `dossier:${String(order.id || order.number || 'unknown')}`;
}

function pickBestCustomerDoc(
  docs: Array<{ id: string; data: Record<string, any> }>,
  company: string
): { id: string; data: Record<string, any>; deleted: boolean } | null {
  if (docs.length === 0) return null;
  const nonDeleted = docs.filter((d) => !isCustomerDeleted(d.data));
  if (nonDeleted.length === 0) {
    return { id: docs[0].id, data: docs[0].data, deleted: true };
  }
  const normComp = normLower(company);
  if (normComp) {
    const exactCompany = nonDeleted.find(
      (d) => normLower(d.data.companyName ?? d.data.company) === normComp
    );
    if (exactCompany) return { ...exactCompany, deleted: false };
  }
  const active = nonDeleted.find((d) => d.data.accessStatus === 'active');
  if (active) return { ...active, deleted: false };
  return { ...nonDeleted[0], deleted: false };
}

function makeProvisionalToken(): string {
  return `tok-${randomBytes(12).toString('hex')}`;
}

/**
 * Centralized, idempotent, transaction-safe customer attachment service.
 * Ensures every order/estimation is linked to a unique existing or provisional
 * customer document without creating duplicates or reactivating deleted accounts.
 */
export async function ensureCustomerAttachedToOrder(
  db: FirestoreLike,
  order: Record<string, any>,
  serverTimestamp: unknown,
  existingCustomersCache?: Array<{ id: string; data: Record<string, any> }>
): Promise<CustomerAttachmentResult> {
  const identity = extractOrderClientIdentity(order);
  const explicitCustomerId = normStr(order.customerId);

  // 1. Check explicit customerId first
  if (explicitCustomerId) {
    const cached = existingCustomersCache?.find((c) => c.id === explicitCustomerId);
    let docData: Record<string, any> | undefined = cached?.data;
    let exists = Boolean(cached);

    if (!cached) {
      const snap = await db.collection(CUSTOMERS_COLLECTION).doc(explicitCustomerId).get();
      exists = snap.exists;
      docData = snap.exists ? (snap.data() || {}) : undefined;
    }

    if (exists && docData) {
      const deleted = isCustomerDeleted(docData);
      const accessStatus = resolveCustomerAccessStatus(docData);
      return {
        customerId: explicitCustomerId,
        accessStatus,
        created: false,
        deleted,
        provisionalToken:
          typeof docData.provisionalToken === 'string' ? docData.provisionalToken : undefined,
        customer: { id: explicitCustomerId, ...docData },
      };
    }
  }

  // 2. Match existing customers by reliable identifiers (email, or phone+company)
  if (existingCustomersCache) {
    if (identity.email) {
      const emailMatches = existingCustomersCache.filter(
        (c) => normLower(c.data.email) === identity.email
      );
      const picked = pickBestCustomerDoc(emailMatches, identity.company);
      if (picked) {
        return {
          customerId: picked.id,
          accessStatus: picked.deleted ? 'deleted' : resolveCustomerAccessStatus(picked.data),
          created: false,
          deleted: picked.deleted,
          provisionalToken:
            typeof picked.data.provisionalToken === 'string'
              ? picked.data.provisionalToken
              : undefined,
          customer: { id: picked.id, ...picked.data },
        };
      }
    }

    const phoneNorm = normPhone(identity.phone);
    const compNorm = normLower(identity.company);
    if (!identity.email && phoneNorm && compNorm) {
      const phoneMatches = existingCustomersCache.filter(
        (c) =>
          normPhone(c.data.phone) === phoneNorm &&
          normLower(c.data.companyName ?? c.data.company) === compNorm
      );
      const picked = pickBestCustomerDoc(phoneMatches, identity.company);
      if (picked) {
        return {
          customerId: picked.id,
          accessStatus: picked.deleted ? 'deleted' : resolveCustomerAccessStatus(picked.data),
          created: false,
          deleted: picked.deleted,
          provisionalToken:
            typeof picked.data.provisionalToken === 'string'
              ? picked.data.provisionalToken
              : undefined,
          customer: { id: picked.id, ...picked.data },
        };
      }
    }
  } else if (identity.email) {
    const emailSnap = await (db.collection(CUSTOMERS_COLLECTION) as any)
      .where('email', '==', identity.email)
      .limit(10)
      .get();
    const picked = pickBestCustomerDoc(
      emailSnap.docs.map((d: any) => ({ id: d.id, data: d.data() || {} })),
      identity.company
    );
    if (picked) {
      if (identity.emailVerified && !picked.data.emailVerified && !picked.deleted) {
        const nowIso = new Date().toISOString();
        await db.collection(CUSTOMERS_COLLECTION).doc(picked.id).update({
          emailVerified: true,
          emailVerifiedAt: picked.data.emailVerifiedAt || nowIso,
          updatedAtIso: nowIso,
          updatedAt: serverTimestamp,
        });
        picked.data.emailVerified = true;
      }
      return {
        customerId: picked.id,
        accessStatus: picked.deleted ? 'deleted' : resolveCustomerAccessStatus(picked.data),
        created: false,
        deleted: picked.deleted,
        provisionalToken:
          typeof picked.data.provisionalToken === 'string'
            ? picked.data.provisionalToken
            : undefined,
        customer: { id: picked.id, ...picked.data },
      };
    }
  }

  // 3. No existing customer found -> transactional idempotent provisional creation
  const lookupKey = buildCustomerLookupKey(order);
  const keyHash = hashDeterministic(lookupKey);
  const keyRef = db.collection(CUSTOMER_KEYS_COLLECTION).doc(keyHash);

  return db.runTransaction(async (tx: TransactionLike) => {
    const keySnap = await tx.get(keyRef);
    if (keySnap.exists) {
      const existingId = String(keySnap.data()?.customerId || '');
      if (existingId) {
        const custSnap = await tx.get(db.collection(CUSTOMERS_COLLECTION).doc(existingId));
        if (custSnap.exists) {
          const cData = custSnap.data() || {};
          const deleted = isCustomerDeleted(cData);
          const accessStatus = resolveCustomerAccessStatus(cData);
          if (identity.emailVerified && !cData.emailVerified) {
            const nowIso = new Date().toISOString();
            tx.update(custSnap.ref, {
              emailVerified: true,
              emailVerifiedAt: cData.emailVerifiedAt || nowIso,
              updatedAtIso: nowIso,
              updatedAt: serverTimestamp,
            });
            cData.emailVerified = true;
          }
          return {
            customerId: custSnap.id,
            accessStatus,
            created: false,
            deleted,
            provisionalToken:
              typeof cData.provisionalToken === 'string' ? cData.provisionalToken : undefined,
            customer: { id: custSnap.id, ...cData },
          };
        }
        // Customer document was manually deleted from `customers` after key creation.
        // Do NOT auto-reactivate deleted accounts; preserve deleted state.
        return {
          customerId: existingId,
          accessStatus: 'deleted',
          created: false,
          deleted: true,
          customer: {
            id: existingId,
            displayName: identity.name,
            companyName: identity.company,
            email: identity.email,
            phone: identity.phone,
            accessStatus: 'disabled',
            deleted: true,
          },
        };
      }
    }

    const newCustRef = db.collection(CUSTOMERS_COLLECTION).doc();
    const token = makeProvisionalToken();
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const custDoc: Record<string, any> = {
      displayName: identity.name,
      companyName: identity.company,
      email: identity.email,
      phone: identity.phone,
      city: identity.address,
      emailVerified: identity.emailVerified,
      accessStatus: 'provisional',
      provisionalToken: token,
      provisionalExpiresAt: expiresIso,
      source: 'estimation_new_auto',
      lookupKey,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      createdAt: serverTimestamp,
      updatedAt: serverTimestamp,
    };

    tx.set(newCustRef, custDoc);
    tx.set(keyRef, {
      customerId: newCustRef.id,
      lookupKey,
      createdAt: serverTimestamp,
    });

    if (existingCustomersCache) {
      existingCustomersCache.push({ id: newCustRef.id, data: custDoc });
    }

    return {
      customerId: newCustRef.id,
      accessStatus: 'provisional',
      created: true,
      deleted: false,
      provisionalToken: token,
      customer: { id: newCustRef.id, ...custDoc },
    };
  });
}

/**
 * Batch-attaches customers to a list of orders/estimations (idempotent, deduplicated
 * per lookup key within the batch to prevent concurrent duplicate creations).
 */
export async function ensureCustomersForOrders(
  db: FirestoreLike,
  orders: Record<string, any>[],
  serverTimestamp: unknown
): Promise<Record<string, any>[]> {
  if (orders.length === 0) return orders;

  const custSnap = await (db.collection(CUSTOMERS_COLLECTION) as any).limit(500).get();
  const cache: Array<{ id: string; data: Record<string, any> }> = custSnap.docs.map((d: any) => ({
    id: d.id,
    data: d.data() || {},
  }));
  const cacheById = new Map<string, { id: string; data: Record<string, any> }>();
  for (const entry of cache) cacheById.set(entry.id, entry);

  const inflightByKey = new Map<string, Promise<CustomerAttachmentResult>>();

  const results = await Promise.all(
    orders.map(async (order) => {
      const explicitId = typeof order.customerId === 'string' ? order.customerId.trim() : '';
      const orderVerified = Boolean(order.client?.emailVerified ?? order.emailVerified);
      // Fast path: customer already exists in cache and email verification matches -> skip transaction
      if (explicitId) {
        const cached = cacheById.get(explicitId);
        if (cached && !isCustomerDeleted(cached.data) && !(orderVerified && !cached.data.emailVerified)) {
          const verified = Boolean(cached.data.emailVerified);
          const nextClient =
            order.client && typeof order.client === 'object'
              ? {
                  ...order.client,
                  emailVerified: Boolean(order.client.emailVerified || verified),
                }
              : order.client;
          return {
            ...order,
            ...(nextClient ? { client: nextClient } : {}),
            customerId: cached.id,
            customerAccessStatus: resolveCustomerAccessStatus(cached.data),
            ...(typeof cached.data.provisionalToken === 'string' && cached.data.provisionalToken
              ? { customerProvisionalToken: cached.data.provisionalToken }
              : {}),
          };
        }
      }

      const key = explicitId ? `id:${explicitId}` : buildCustomerLookupKey(order);
      let promise = inflightByKey.get(key);
      if (!promise) {
        promise = ensureCustomerAttachedToOrder(db, order, serverTimestamp, cache);
        inflightByKey.set(key, promise);
      }
      const attached = await promise;
      const verified = Boolean(attached.customer?.emailVerified);
      const nextClient =
        order.client && typeof order.client === 'object'
          ? {
              ...order.client,
              emailVerified: Boolean(order.client.emailVerified || verified),
            }
          : order.client;
      return {
        ...order,
        ...(nextClient ? { client: nextClient } : {}),
        customerId: attached.customerId,
        customerAccessStatus: attached.accessStatus,
        ...(attached.deleted ? { customerDeleted: true } : {}),
        ...(attached.provisionalToken ? { customerProvisionalToken: attached.provisionalToken } : {}),
      };
    })
  );

  return results;
}

const LEGACY_SOURCE_COLLECTIONS = new Set(['quotes', 'sale_orders', 'rental_orders']);

/**
 * Ensures a legacy estimation (`quotes:*`, `sale_orders:*`, `rental_orders:*`)
 * is materialized in `estimation_new_orders` with an attached customer before
 * any transactional mutation, without ever modifying the legacy source document.
 */
export async function ensureOrderMaterializedForMutation(
  db: FirestoreLike,
  orderId: string,
  serverTimestamp: unknown
): Promise<{ exists: boolean; data?: Record<string, any> }> {
  const newRef = db.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId);
  const existingSnap = await newRef.get();
  if (existingSnap.exists) {
    return { exists: true, data: { id: existingSnap.id, ...(existingSnap.data() || {}) } };
  }

  const colonIdx = orderId.indexOf(':');
  if (colonIdx <= 0) {
    return { exists: false };
  }
  const source = orderId.slice(0, colonIdx);
  const rawId = orderId.slice(colonIdx + 1);
  if (!LEGACY_SOURCE_COLLECTIONS.has(source) || !rawId) {
    return { exists: false };
  }

  const sourceSnap = await db.collection(source).doc(rawId).get();
  if (!sourceSnap.exists) {
    return { exists: false };
  }

  const normalized = mapLegacyRecordToEstimation(
    source as 'quotes' | 'sale_orders' | 'rental_orders',
    rawId,
    sourceSnap.data() || {}
  );
  const attached = await ensureCustomerAttachedToOrder(db, normalized, serverTimestamp);
  const materializedPayload: Record<string, any> = {
    ...normalized,
    customerId: attached.customerId,
    customerAccessStatus: attached.accessStatus,
    version: 0,
    materializedFromLegacy: true,
    materializedAt: serverTimestamp,
    updatedAt: serverTimestamp,
  };
  delete materializedPayload.id;

  await db.runTransaction(async (tx: TransactionLike) => {
    const snap = await tx.get(newRef);
    if (!snap.exists) {
      tx.set(newRef, materializedPayload);
    }
  });

  const finalSnap = await newRef.get();
  return {
    exists: finalSnap.exists,
    data: finalSnap.exists ? { id: finalSnap.id, ...(finalSnap.data() || {}) } : undefined,
  };
}
