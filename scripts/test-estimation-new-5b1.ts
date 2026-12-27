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
import { computeServerOrderPricing } from '../src/lib/estimation-new/server/server-pricing';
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

  // 8. Immutable fields stripped (customerId cannot be reassigned)
  const stripped = stripImmutableOrderFields({
    customerId: 'evil-cust',
    version: 999,
    reference: 'FAKE',
    notes: 'OK',
  });
  assert.deepEqual(stripped, { notes: 'OK' });

  // 9. PII masking in audit logs
  assert.equal(isPiiOrSensitiveField('clientEmail'), true);
  assert.equal(isPiiOrSensitiveField('client.phone'), true);
  assert.equal(isPiiOrSensitiveField('status'), false);
  const maskedChanges = buildSanitizedAuditChanges(
    { clientEmail: 'secret@old.fr', status: 'en_attente' },
    { clientEmail: 'secret@new.fr', status: 'traite' },
    ['clientEmail', 'status']
  );
  assert.deepEqual(maskedChanges, [
    { field: 'clientEmail', from: null, to: '***modifié***' },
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

  // 1m x 1m with 500x500mm tiles = 4 tiles * 100€ = 400€ HT * qty 2 = 800€ HT (+20% TVA = 960€ TTC)
  const pricingSale = computeServerOrderPricing(mockCatalog, {
    mode: 'sale',
    lines: [{ productId: 'prod_1', widthM: 1, heightM: 1, quantity: 2 }],
    taxRatePercent: 20,
  });
  assert.equal(pricingSale.totalHT, 800);
  assert.equal(pricingSale.vatAmount, 160);
  assert.equal(pricingSale.totalTTC, 960);

  // Missing product -> 400 OrderValidationError
  assert.throws(
    () =>
      computeServerOrderPricing(mockCatalog, {
        mode: 'sale',
        lines: [{ productId: 'unknown', widthM: 1, heightM: 1, quantity: 1 }],
      }),
    (err: unknown) => err instanceof OrderValidationError && err.statusCode === 400
  );

  console.log('ALL_5B1_TESTS_PASSED (10/10)');
}

runTests().catch((err) => {
  console.error('5B1_TESTS_FAILED:', err);
  process.exit(1);
});
