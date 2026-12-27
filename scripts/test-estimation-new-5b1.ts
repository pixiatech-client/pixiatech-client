import assert from 'node:assert/strict';
import {
  ESTIMATION_NEW_AUDIT_COLLECTION,
  buildSanitizedAuditChanges,
  isPiiOrSensitiveField,
  type FirestoreLike,
  type TransactionLike,
} from '../src/lib/estimation-new/server/audit-logger';
import {
  ESTIMATION_NEW_COUNTERS_COLLECTION,
  ESTIMATION_NEW_IDEMPOTENCY_COLLECTION,
  ESTIMATION_NEW_ORDERS_COLLECTION,
  IdempotencyConflictError,
  OrderForbiddenError,
  OrderNotFoundError,
  OrderValidationError,
  VersionConflictError,
  assertCommercialCanAccessOrder,
  createOrderTransactionally,
  mutateOrderTransactionally,
  stripImmutableOrderFields,
} from '../src/lib/estimation-new/server/order-transaction-engine';
import { computeServerOrderPricing, loadAndComputeServerOrderPricing } from '../src/lib/estimation-new/server/server-pricing';
import type { RealCatalogProduct } from '../src/lib/estimation-new/real-data-adapter';

interface MockStore {
  collections: Map<string, Map<string, Record<string, any>>>;
  autoId: number;
  txLock: Promise<void>;
  simulateRetryOnce?: boolean;
  retryTriggered?: boolean;
}

function cloneValue<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => cloneValue(item)) as unknown as T;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = cloneValue(v);
  }
  return out as T;
}

function createMockFirestore(): { db: FirestoreLike; store: MockStore } {
  const store: MockStore = {
    collections: new Map(),
    autoId: 1,
    txLock: Promise.resolve(),
  };

  function ensureCollection(name: string): Map<string, Record<string, any>> {
    let col = store.collections.get(name);
    if (!col) {
      col = new Map();
      store.collections.set(name, col);
    }
    return col;
  }

  function makeRef(collectionName: string, id?: string) {
    const docId = id ?? `doc_${store.autoId++}`;
    return {
      collectionName,
      id: docId,
      path: `${collectionName}/${docId}`,
    };
  }

  const db: FirestoreLike = {
    collection(name: string) {
      return {
        doc(id?: string) {
          return makeRef(name, id);
        },
      };
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      // Serialize transactions like optimistic Firestore retry semantics
      const prev = store.txLock;
      let release!: () => void;
      store.txLock = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;

      try {
        const executeOnce = async (): Promise<T> => {
          const pendingWrites: Array<() => void> = [];
          let hasWritten = false;

          const tx: TransactionLike = {
            async get(ref: { collectionName: string; id: string }) {
              if (hasWritten) {
                throw new Error('Firestore transactions require all reads before all writes.');
              }
              const col = ensureCollection(ref.collectionName);
              const data = col.get(ref.id);
              return {
                exists: data !== undefined,
                id: ref.id,
                data: () => (data !== undefined ? cloneValue(data) : undefined),
              };
            },
            set(ref: { collectionName: string; id: string }, data: Record<string, any>, options?: { merge?: boolean }) {
              hasWritten = true;
              const copy = cloneValue(data);
              pendingWrites.push(() => {
                const col = ensureCollection(ref.collectionName);
                if (options?.merge && col.has(ref.id)) {
                  col.set(ref.id, { ...col.get(ref.id)!, ...copy });
                } else {
                  col.set(ref.id, copy);
                }
              });
              return tx;
            },
            update(ref: { collectionName: string; id: string }, data: Record<string, any>) {
              hasWritten = true;
              const copy = cloneValue(data);
              pendingWrites.push(() => {
                const col = ensureCollection(ref.collectionName);
                const existing = col.get(ref.id);
                if (!existing) {
                  throw new Error(`Cannot update missing document ${ref.collectionName}/${ref.id}`);
                }
                col.set(ref.id, { ...existing, ...copy });
              });
              return tx;
            },
          };

          const result = await fn(tx);

          if (store.simulateRetryOnce && !store.retryTriggered) {
            store.retryTriggered = true;
            // Discard pendingWrites and retry callback just like Firestore ABORTED retry
            return executeOnce();
          }

          for (const write of pendingWrites) {
            write();
          }
          return result;
        };

        return await executeOnce();
      } finally {
        release();
      }
    },
  };

  return { db, store };
}

async function runTests() {
  const { db, store } = createMockFirestore();
  const ts = '2026-12-27T12:00:00.000Z';

  // 1. Sequential reference allocation & idempotency
  const created1 = await createOrderTransactionally(
    db,
    {
      idempotencyKey: 'idem-key-alpha-001',
      actor: { uid: 'admin_1', role: 'admin' },
      orderPayload: { status: 'en_attente', mode: 'sale', clientEmail: 'a@example.com' },
      year: 2026,
    },
    ts
  );
  assert.equal(created1.created, true);
  assert.equal(created1.idempotentReplay, false);
  assert.equal(created1.reference, 'EST-2026-0001');
  assert.equal(created1.version, 1);

  // Replay with same key & same payload
  const replay1 = await createOrderTransactionally(
    db,
    {
      idempotencyKey: 'idem-key-alpha-001',
      actor: { uid: 'admin_1', role: 'admin' },
      orderPayload: { clientEmail: 'a@example.com', mode: 'sale', status: 'en_attente' },
      year: 2026,
    },
    ts
  );
  assert.equal(replay1.created, false);
  assert.equal(replay1.idempotentReplay, true);
  assert.equal(replay1.orderId, created1.orderId);
  assert.equal(replay1.reference, created1.reference);

  // Same key & different payload -> 409 IdempotencyConflictError
  await assert.rejects(
    () =>
      createOrderTransactionally(
        db,
        {
          idempotencyKey: 'idem-key-alpha-001',
          actor: { uid: 'admin_1', role: 'admin' },
          orderPayload: { status: 'traite', mode: 'sale', clientEmail: 'a@example.com' },
          year: 2026,
        },
        ts
      ),
    (err: unknown) => err instanceof IdempotencyConflictError && err.statusCode === 409
  );

  // 2. Concurrent creations with SAME key -> exactly 1 order & 1 audit
  const [raceA, raceB] = await Promise.all([
    createOrderTransactionally(
      db,
      {
        idempotencyKey: 'idem-key-race-002',
        actor: { uid: 'comm_1', role: 'commercial' },
        orderPayload: { status: 'en_attente', mode: 'rental', assignedSalesUid: 'comm_1' },
        year: 2026,
      },
      ts
    ),
    createOrderTransactionally(
      db,
      {
        idempotencyKey: 'idem-key-race-002',
        actor: { uid: 'comm_1', role: 'commercial' },
        orderPayload: { status: 'en_attente', mode: 'rental', assignedSalesUid: 'comm_1' },
        year: 2026,
      },
      ts
    ),
  ]);
  assert.equal(raceA.orderId, raceB.orderId);
  assert.equal(raceA.reference, 'EST-2026-0002');
  assert.equal([raceA.created, raceB.created].filter(Boolean).length, 1);

  // 3. Transaction retry simulation -> no duplicate order, counter, or audit
  store.simulateRetryOnce = true;
  store.retryTriggered = false;
  const retried = await createOrderTransactionally(
    db,
    {
      idempotencyKey: 'idem-key-retry-003',
      actor: { uid: 'admin_1', role: 'admin' },
      orderPayload: { status: 'en_attente', mode: 'sale' },
      year: 2026,
    },
    ts
  );
  assert.equal(store.retryTriggered, true);
  assert.equal(retried.reference, 'EST-2026-0003');
  assert.equal(store.collections.get(ESTIMATION_NEW_ORDERS_COLLECTION)?.size, 3);
  assert.equal(store.collections.get(ESTIMATION_NEW_IDEMPOTENCY_COLLECTION)?.size, 3);
  assert.equal(store.collections.get(ESTIMATION_NEW_AUDIT_COLLECTION)?.size, 3);
  assert.equal(
    store.collections.get(ESTIMATION_NEW_COUNTERS_COLLECTION)?.get('orders_2026')?.lastSeq,
    3
  );

  // 4. Optimistic concurrency (expectedVersion) & 409 conflict
  const [mut1, mut2] = await Promise.allSettled([
    mutateOrderTransactionally(
      db,
      {
        orderId: created1.orderId,
        expectedVersion: 1,
        actor: { uid: 'admin_1', role: 'admin' },
        action: 'update',
        authorizeAndBuildUpdates: () => ({
          updates: { notes: 'Mise à jour A', clientEmail: 'new@example.com' },
          changedFields: ['notes', 'clientEmail'],
        }),
      },
      ts
    ),
    mutateOrderTransactionally(
      db,
      {
        orderId: created1.orderId,
        expectedVersion: 1,
        actor: { uid: 'admin_2', role: 'admin' },
        action: 'update',
        authorizeAndBuildUpdates: () => ({
          updates: { notes: 'Mise à jour B' },
          changedFields: ['notes'],
        }),
      },
      ts
    ),
  ]);
  assert.equal([mut1, mut2].filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = [mut1, mut2].find((r) => r.status === 'rejected') as PromiseRejectedResult;
  assert.ok(rejected.reason instanceof VersionConflictError);
  assert.equal(rejected.reason.statusCode, 409);

  // 5. Missing order -> 404
  await assert.rejects(
    () =>
      mutateOrderTransactionally(
        db,
        {
          orderId: 'missing-order-id',
          expectedVersion: 1,
          actor: { uid: 'admin_1', role: 'admin' },
          action: 'update',
          authorizeAndBuildUpdates: () => ({ updates: {}, changedFields: [] }),
        },
        ts
      ),
    (err: unknown) => err instanceof OrderNotFoundError && err.statusCode === 404
  );

  // 6. Atomicity: audit NOT written when authorization fails
  const auditCountBefore = store.collections.get(ESTIMATION_NEW_AUDIT_COLLECTION)!.size;
  await assert.rejects(
    () =>
      mutateOrderTransactionally(
        db,
        {
          orderId: created1.orderId,
          expectedVersion: 2,
          actor: { uid: 'comm_other', role: 'commercial', name: 'Other Rep' },
          action: 'update',
          authorizeAndBuildUpdates: (current) => {
            assertCommercialCanAccessOrder(current, {
              uid: 'comm_other',
              role: 'commercial',
              name: 'Other Rep',
            });
            return { updates: { notes: 'forbidden' }, changedFields: ['notes'] };
          },
        },
        ts
      ),
    (err: unknown) => err instanceof OrderForbiddenError && err.statusCode === 403
  );
  assert.equal(store.collections.get(ESTIMATION_NEW_AUDIT_COLLECTION)!.size, auditCountBefore);

  // 7. Commercial assigned vs unassigned
  assert.doesNotThrow(() =>
    assertCommercialCanAccessOrder(
      { assignedSalesUid: 'comm_1' },
      { uid: 'comm_1', role: 'commercial' }
    )
  );
  assert.throws(
    () =>
      assertCommercialCanAccessOrder(
        { assignedSalesName: '' },
        { uid: 'comm_1', role: 'commercial', name: 'Alice' }
      ),
    OrderForbiddenError
  );

  // 8. Immutable fields stripped (customerId, createdByUid, createdByRole cannot be reassigned)
  const stripped = stripImmutableOrderFields({
    customerId: 'evil-cust',
    createdByUid: 'evil-uid',
    createdByRole: 'admin',
    version: 999,
    reference: 'FAKE',
    number: 'FAKE-NUM',
    notes: 'OK',
  });
  assert.deepEqual(stripped, { notes: 'OK' });

  // 8b. Empty actor.uid rejected in create & mutate
  await assert.rejects(
    () =>
      createOrderTransactionally(
        db,
        {
          idempotencyKey: 'idem-empty-actor-001',
          actor: { uid: '   ', role: 'admin' },
          orderPayload: { status: 'en_attente' },
        },
        ts
      ),
    (err: unknown) => err instanceof OrderValidationError && err.statusCode === 400
  );
  await assert.rejects(
    () =>
      mutateOrderTransactionally(
        db,
        {
          orderId: created1.orderId,
          expectedVersion: 2,
          actor: { uid: '', role: 'admin' },
          action: 'update',
          authorizeAndBuildUpdates: () => ({ updates: { notes: 'x' }, changedFields: ['notes'] }),
        },
        ts
      ),
    (err: unknown) => err instanceof OrderValidationError && err.statusCode === 400
  );

  // 8c. Auto-derivation of changedFields in mutateOrderTransactionally
  const mutAutoAudit = await mutateOrderTransactionally(
    db,
    {
      orderId: created1.orderId,
      expectedVersion: 2,
      actor: { uid: 'admin_1', role: 'admin' },
      action: 'update',
      authorizeAndBuildUpdates: () => ({
        updates: { notes: 'Updated notes', status: 'traite', createdByUid: 'spoofed' },
        changedFields: ['businessMarker'],
      }),
    },
    ts
  );
  const autoAuditDoc = store.collections.get(ESTIMATION_NEW_AUDIT_COLLECTION)!.get(mutAutoAudit.auditId);
  assert.ok(autoAuditDoc);
  assert.ok(autoAuditDoc.changedFields.includes('notes'));
  assert.ok(autoAuditDoc.changedFields.includes('status'));
  assert.ok(autoAuditDoc.changedFields.includes('businessMarker'));
  assert.ok(!autoAuditDoc.changedFields.includes('createdByUid'));

  // 9. PII masking in audit logs (prefixes, exact, substrings, case-insensitive, recursive nested objects)
  for (const sensitiveKey of [
    'clientEmail',
    'client.phone',
    'customer.email',
    'CUSTOMER.Address',
    'email',
    'PHONE',
    'telephone',
    'address',
    'company',
    'SIRET',
    'vatNumber',
    'RIB',
    'iban',
    'BIC',
    'contactName',
    'recipientEmail',
    'billing.siret',
    'shipping.city',
    'paymentDetails.iban',
  ]) {
    assert.equal(isPiiOrSensitiveField(sensitiveKey), true, `Expected sensitive: ${sensitiveKey}`);
  }
  assert.equal(isPiiOrSensitiveField('status'), false);
  assert.equal(isPiiOrSensitiveField('totalHT'), false);

  const maskedChanges = buildSanitizedAuditChanges(
    {
      clientEmail: 'secret@old.fr',
      'customer.email': 'c@old.fr',
      metaPayload: { nested: { contactEmail: 'hidden@x.fr' } },
      status: 'en_attente',
    },
    {
      clientEmail: 'secret@new.fr',
      'customer.email': 'c@new.fr',
      metaPayload: { nested: { contactEmail: 'hidden2@x.fr' } },
      status: 'traite',
    },
    ['clientEmail', 'customer.email', 'metaPayload', 'status']
  );
  assert.deepEqual(maskedChanges, [
    { field: 'clientEmail', from: null, to: '***modifié***' },
    { field: 'customer.email', from: null, to: '***modifié***' },
    { field: 'metaPayload', from: null, to: '***modifié***' },
    { field: 'status', from: 'en_attente', to: 'traite' },
  ]);

  // Verify stored audit entry for created1 masked clientEmail
  const audits = Array.from(store.collections.get(ESTIMATION_NEW_AUDIT_COLLECTION)!.values());
  const createAudit = audits.find((a) => a.orderId === created1.orderId && a.action === 'create');
  assert.ok(createAudit);
  const emailChange = createAudit.changes.find((c: any) => c.field === 'clientEmail');
  assert.equal(emailChange.to, '***modifié***');

  // 10. Server pricing engine helper
  const mockCatalog = new Map<string, RealCatalogProduct>([
    [
      'prod_1',
      {
        reference: 'LED-P26',
        name: 'Dalle LED P2.6',
        specs: 'P2.6 · 500×500 mm',
        category: 'dalle',
        environments: ['indoor'],
        compatibleShapes: ['flat'],
        availableFor: ['sale', 'rental'],
        dimensionsEnabled: true,
        widthMm: 500,
        heightMm: 500,
        pricingMode: 'per_tile',
        pricePerTile: 100,
        salePricePerSqM: null,
        rentalPricePerDay: 25,
        rentalPricePerHour: null,
        purchasePriceHT: 50,
        salePriceHT: 100,
      },
    ],
  ]);

  // 10a. Sale mode HT, TVA, TTC (0% discount)
  const pricingSale = computeServerOrderPricing(mockCatalog, {
    mode: 'sale',
    lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 2, discountPercent: 0 }],
    serverTaxRatePercent: 20,
  });
  assert.equal(pricingSale.totalHT, 800);
  assert.equal(pricingSale.vatAmount, 160);
  assert.equal(pricingSale.totalTTC, 960);
  assert.equal(pricingSale.finalTotalTTC, 960);

  // 10b. 100% discount -> 0€
  const pricingFree = computeServerOrderPricing(mockCatalog, {
    mode: 'sale',
    lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 1, discountPercent: 100 }],
    serverTaxRatePercent: 20,
  });
  assert.equal(pricingFree.totalHT, 0);
  assert.equal(pricingFree.finalTotalTTC, 0);
  assert.equal(pricingFree.depositTTC, 0);

  // 10c. Negative & >100% discount rejected
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 1, discountPercent: -5 }],
        serverTaxRatePercent: 20,
      }),
    OrderValidationError
  );
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 1 }],
        serverTaxRatePercent: 20,
        globalDiscountPercent: 101,
      }),
    OrderValidationError
  );

  // 10d. Invalid VAT rate & invalid dimensions rejected
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 1 }],
        serverTaxRatePercent: -1,
      }),
    OrderValidationError
  );
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'prod_1', widthM: 0, heightM: 1, quantity: 1 }],
        serverTaxRatePercent: 20,
      }),
    OrderValidationError
  );
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'prod_1', widthM: 1, heightM: -2, quantity: 1 }],
        serverTaxRatePercent: 20,
      }),
    OrderValidationError
  );

  // 10e. Global discount consistency: totalTTC === finalTotalTTC, deposit+remaining === finalTotalTTC
  const pricingGlobalDisc = computeServerOrderPricing(mockCatalog, {
    mode: 'sale',
    lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 2 }],
    serverTaxRatePercent: 20,
    globalDiscountPercent: 10,
  });
  assert.equal(pricingGlobalDisc.totalTTCBeforeGlobalDiscount, 960);
  assert.equal(pricingGlobalDisc.finalTotalTTC, 864);
  assert.equal(pricingGlobalDisc.totalTTC, 864);
  assert.equal(pricingGlobalDisc.depositTTC, 0);
  assert.equal(
    Number((pricingGlobalDisc.firstPaymentTTC + pricingGlobalDisc.remainingPaymentTTC).toFixed(2)),
    864
  );

  // 10f. Rental mode + delivery + installation
  const pricingRental = computeServerOrderPricing(mockCatalog, {
    mode: 'rental',
    lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 1, rentalDays: 3 }],
    serverTaxRatePercent: 19,
    includeDelivery: true,
    deliverySettings: {
      isTotalFreeDeliveryEnabled: false,
      isFreeDeliveryEnabled: false,
      isDefaultFeeEnabled: true,
      defaultFee: 50,
      freeDeliveryThreshold: 0,
      unconfiguredZoneMessage: '',
      deliveryFeeRules: [],
    },
    includeLabor: true,
    laborSettings: {
      rules: [{ id: 'r1', minSqM: 0, price: 100, technicians: 1 }],
    },
  });
  assert.equal(pricingRental.deliveryCostHT, 50);
  assert.equal(pricingRental.laborCostHT, 100);
  assert.ok(pricingRental.totalHT > 150);
  assert.equal(pricingRental.vatRatePercent, 19);

  // 10g. Authoritative VAT loaded from settings/main via loadAndComputeServerOrderPricing
  const fakeAdminDb = {
    collection(name: string) {
      return {
        doc(id: string) {
          return {
            async get() {
              if (name === 'settings' && id === 'main') {
                return { exists: true, id, data: () => ({ estimationFlow: { taxRate: 19 } }) };
              }
              if (name === 'products' && id === 'prod_1') {
                return {
                  exists: true,
                  id,
                  data: () => ({
                    name: 'Dalle LED P2.6',
                    dimensionsEnabled: true,
                    tileWidth: 50,
                    tileHeight: 50,
                    pricePerTile: 100,
                  }),
                };
              }
              return { exists: false, id, data: () => undefined };
            },
          };
        },
      };
    },
  };
  const loadedPricing = await loadAndComputeServerOrderPricing(fakeAdminDb, {
    mode: 'sale',
    lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 1 }],
  });
  assert.equal(loadedPricing.vatRatePercent, 19);
  assert.equal(loadedPricing.totalHT, 400);
  assert.equal(loadedPricing.vatAmount, 76);
  assert.equal(loadedPricing.finalTotalTTC, 476);

  // Missing product -> 400 OrderValidationError
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'unknown', widthM: 1, heightM: 1, quantity: 1 }],
        serverTaxRatePercent: 20,
      }),
    (err: unknown) => err instanceof OrderValidationError && err.statusCode === 400
  );

  console.log('ALL_5B1_1_TESTS_PASSED');
}

runTests().catch((err) => {
  console.error('5B1_TESTS_FAILED:', err);
  process.exit(1);
});
