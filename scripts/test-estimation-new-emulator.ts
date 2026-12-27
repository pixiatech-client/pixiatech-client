import assert from 'node:assert/strict';
import { initializeApp, getApps } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import {
  ESTIMATION_NEW_AUDIT_COLLECTION,
} from '../src/lib/estimation-new/server/audit-logger';
import {
  ESTIMATION_NEW_COUNTERS_COLLECTION,
  ESTIMATION_NEW_IDEMPOTENCY_COLLECTION,
  ESTIMATION_NEW_ORDERS_COLLECTION,
  IdempotencyConflictError,
  OrderForbiddenError,
  VersionConflictError,
  assertCommercialCanAccessOrder,
  createOrderTransactionally,
  mutateOrderTransactionally,
} from '../src/lib/estimation-new/server/order-transaction-engine';
import { loadAndComputeServerOrderPricing } from '../src/lib/estimation-new/server/server-pricing';
import {
  deduplicateRecords,
  mapLegacyRecordToEstimation,
  sanitizeRecordForClient,
  sanitizeRecordForPartner,
} from '../src/lib/estimation-new/real-data-adapter';

async function runEmulatorTests() {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  assert.ok(emulatorHost, 'FIRESTORE_EMULATOR_HOST must be set by firebase emulators:exec');

  if (getApps().length === 0) {
    initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-pixiatech-test' });
  }
  const db = getFirestore();
  const ts = FieldValue.serverTimestamp();

  // 1. Seed real products & settings/main in Firestore Emulator
  await db.collection('settings').doc('main').set({
    estimationFlow: { taxRate: 19 },
    delivery: {
      isTotalFreeDeliveryEnabled: false,
      isFreeDeliveryEnabled: false,
      isDefaultFeeEnabled: true,
      defaultFee: 75,
      freeDeliveryThreshold: 0,
      unconfiguredZoneMessage: '',
      deliveryFeeRules: [],
    },
    labor: {
      rules: [{ id: 'r1', minSqM: 0, price: 120, technicians: 1 }],
    },
  });

  await db.collection('products').doc('emu_led_p26').set({
    name: 'Dalle LED P2.6 Emulator',
    reference: 'EMU-P26',
    dimensionsEnabled: true,
    tileWidth: 50,
    tileHeight: 50,
    pricePerTile: 100,
    purchasePrice: 55,
  });

  // 2. Real Firestore pricing calculation from Emulator documents
  const pricing = await loadAndComputeServerOrderPricing(db, {
    mode: 'sale',
    lines: [{ productId: 'emu_led_p26', widthM: 1, heightM: 1, quantity: 2 }],
    includeDelivery: true,
    includeLabor: true,
  });
  // 2 * 4 tiles * 100€ = 800€ products + 75€ delivery + 120€ labor = 995€ HT (+19% = 1184.05€ TTC)
  assert.equal(pricing.totalHT, 995);
  assert.equal(pricing.vatRatePercent, 19);
  assert.equal(pricing.vatAmount, 189.05);
  assert.equal(pricing.finalTotalTTC, 1184.05);

  // 3. Real Firestore transactional order creation + idempotency
  const c1 = await createOrderTransactionally(
    db,
    {
      idempotencyKey: 'emu-create-key-001',
      actor: { uid: 'admin_emu', role: 'admin' },
      orderPayload: {
        mode: 'sale',
        status: 'en_attente',
        customerId: 'cust_emu_1',
        assignedSalesUid: 'comm_emu_1',
        assignedSalesName: 'Alice Emu',
        client: { name: 'Jean Test', email: 'jean@emu.test' },
        totalHT: pricing.totalHT,
        totalTTC: pricing.finalTotalTTC,
      },
      year: 2026,
    },
    ts
  );
  assert.equal(c1.created, true);
  assert.equal(c1.reference, 'EST-2026-0001');
  assert.equal(c1.version, 1);

  // Idempotent replay
  const c1Replay = await createOrderTransactionally(
    db,
    {
      idempotencyKey: 'emu-create-key-001',
      actor: { uid: 'admin_emu', role: 'admin' },
      orderPayload: {
        mode: 'sale',
        status: 'en_attente',
        customerId: 'cust_emu_1',
        assignedSalesUid: 'comm_emu_1',
        assignedSalesName: 'Alice Emu',
        client: { name: 'Jean Test', email: 'jean@emu.test' },
        totalHT: pricing.totalHT,
        totalTTC: pricing.finalTotalTTC,
      },
      year: 2026,
    },
    ts
  );
  assert.equal(c1Replay.created, false);
  assert.equal(c1Replay.idempotentReplay, true);
  assert.equal(c1Replay.orderId, c1.orderId);

  // Same key + different payload -> 409
  await assert.rejects(
    () =>
      createOrderTransactionally(
        db,
        {
          idempotencyKey: 'emu-create-key-001',
          actor: { uid: 'admin_emu', role: 'admin' },
          orderPayload: { mode: 'rental', status: 'en_attente' },
          year: 2026,
        },
        ts
      ),
    IdempotencyConflictError
  );

  // 4. Real parallel concurrent creations with DIFFERENT keys -> sequential EST-2026-0002 & EST-2026-0003
  const [pA, pB] = await Promise.all([
    createOrderTransactionally(
      db,
      {
        idempotencyKey: 'emu-parallel-key-A',
        actor: { uid: 'comm_emu_1', role: 'commercial' },
        orderPayload: { mode: 'sale', status: 'en_attente', assignedSalesUid: 'comm_emu_1' },
        year: 2026,
      },
      ts
    ),
    createOrderTransactionally(
      db,
      {
        idempotencyKey: 'emu-parallel-key-B',
        actor: { uid: 'comm_emu_1', role: 'commercial' },
        orderPayload: { mode: 'sale', status: 'en_attente', assignedSalesUid: 'comm_emu_1' },
        year: 2026,
      },
      ts
    ),
  ]);
  const refs = [pA.reference, pB.reference].sort();
  assert.deepEqual(refs, ['EST-2026-0002', 'EST-2026-0003']);

  // 5. Real parallel concurrent mutations on SAME order -> 1 wins, 1 gets VersionConflictError (409)
  const [mA, mB] = await Promise.allSettled([
    mutateOrderTransactionally(
      db,
      {
        orderId: c1.orderId,
        expectedVersion: 1,
        actor: { uid: 'comm_emu_1', role: 'commercial', name: 'Alice Emu' },
        action: 'update',
        authorizeAndBuildUpdates: (curr) => {
          assertCommercialCanAccessOrder(curr, { uid: 'comm_emu_1', role: 'commercial', name: 'Alice Emu' });
          return { updates: { notes: 'Note A', customerId: 'hijack_attempt' }, changedFields: ['notes'] };
        },
      },
      ts
    ),
    mutateOrderTransactionally(
      db,
      {
        orderId: c1.orderId,
        expectedVersion: 1,
        actor: { uid: 'admin_emu', role: 'admin' },
        action: 'update',
        authorizeAndBuildUpdates: () => ({ updates: { notes: 'Note B' }, changedFields: ['notes'] }),
      },
      ts
    ),
  ]);
  assert.equal([mA, mB].filter((r) => r.status === 'fulfilled').length, 1);
  const failedMut = [mA, mB].find((r) => r.status === 'rejected') as PromiseRejectedResult;
  assert.ok(failedMut.reason instanceof VersionConflictError);

  // Verify customerId was NOT hijacked
  const savedOrder = (await db.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(c1.orderId).get()).data()!;
  assert.equal(savedOrder.customerId, 'cust_emu_1');
  assert.equal(savedOrder.version, 2);

  // Verify unauthorized commercial gets 403 and no extra audit written
  const auditBefore = (await db.collection(ESTIMATION_NEW_AUDIT_COLLECTION).where('orderId', '==', c1.orderId).get()).size;
  await assert.rejects(
    () =>
      mutateOrderTransactionally(
        db,
        {
          orderId: c1.orderId,
          expectedVersion: 2,
          actor: { uid: 'comm_emu_other', role: 'commercial', name: 'Other Rep' },
          action: 'update',
          authorizeAndBuildUpdates: (curr) => {
            assertCommercialCanAccessOrder(curr, { uid: 'comm_emu_other', role: 'commercial', name: 'Other Rep' });
            return { updates: { notes: 'Illegal' }, changedFields: ['notes'] };
          },
        },
        ts
      ),
    OrderForbiddenError
  );
  const auditAfter = (await db.collection(ESTIMATION_NEW_AUDIT_COLLECTION).where('orderId', '==', c1.orderId).get()).size;
  assert.equal(auditAfter, auditBefore);

  // Verify PII masked in real Firestore audit document
  const createAuditSnap = await db
    .collection(ESTIMATION_NEW_AUDIT_COLLECTION)
    .where('orderId', '==', c1.orderId)
    .where('action', '==', 'create')
    .get();
  assert.equal(createAuditSnap.size, 1);
  const clientChange = createAuditSnap.docs[0].data().changes.find((c: any) => c.field === 'client');
  assert.equal(clientChange.to, '***modifié***');

  const counterSnap = await db.collection(ESTIMATION_NEW_COUNTERS_COLLECTION).doc('orders_2026').get();
  assert.equal(counterSnap.data()?.lastSeq, 3);
  const idemSnap = await db.collection(ESTIMATION_NEW_IDEMPOTENCY_COLLECTION).get();
  assert.equal(idemSnap.size, 3);

  // 6. Legacy historical recovery in real Firestore Emulator (quotes, sale_orders, rental_orders + estimation_new_orders)
  await Promise.all([
    db.collection('quotes').doc('q_emu_legacy_1').set({
      number: 'QUO-EMU-01',
      status: 'sent',
      customerId: 'cust_emu_1',
      assignedSalesUid: 'comm_emu_1',
      assignedSalesName: 'Alice Emu',
      supplierId: 'sup_emu_1',
      productName: 'Dalle P2.6',
      quantity: 2,
      productPrice: 300,
      totalAmount: 600,
      createdAt: '2025-10-01T10:00:00.000Z',
    }),
    db.collection('sale_orders').doc('so_emu_legacy_1').set({
      orderNumber: 'CMD-EMU-01',
      quoteId: 'q_emu_legacy_1',
      status: 'commande',
      customerId: 'cust_emu_1',
      assignedSalesUid: 'comm_emu_1',
      assignedSalesName: 'Alice Emu',
      forwarderId: 'fwd_emu_1',
      totalAmount: 600,
      createdAt: '2025-10-02T10:00:00.000Z',
    }),
    db.collection('rental_orders').doc('ro_emu_legacy_1').set({
      orderNumber: 'LOC-EMU-01',
      status: 'rented',
      customerId: 'cust_emu_2',
      assignedSalesUid: 'comm_emu_2',
      assignedSalesName: 'Bob Emu',
      supplierId: 'sup_emu_2',
      totalAmount: 900,
      createdAt: '2025-10-03T10:00:00.000Z',
    }),
  ]);

  const [newSnap, qSnap, sSnap, rSnap] = await Promise.all([
    db.collection(ESTIMATION_NEW_ORDERS_COLLECTION).get(),
    db.collection('quotes').get(),
    db.collection('sale_orders').get(),
    db.collection('rental_orders').get(),
  ]);

  const allCombined = deduplicateRecords([
    ...newSnap.docs.map((d) => ({
      id: d.id,
      sourceCollection: ESTIMATION_NEW_ORDERS_COLLECTION,
      ...(d.data() || {}),
    })),
    ...sSnap.docs.map((d) => mapLegacyRecordToEstimation('sale_orders', d.id, d.data() || {})),
    ...rSnap.docs.map((d) => mapLegacyRecordToEstimation('rental_orders', d.id, d.data() || {})),
    ...qSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
  ]);

  // Quote q_emu_legacy_1 converted into so_emu_legacy_1 must appear ONLY ONCE
  assert.equal(allCombined.filter((r) => r.id === 'quotes:q_emu_legacy_1').length, 0);
  assert.equal(allCombined.filter((r) => r.id === 'sale_orders:so_emu_legacy_1').length, 1);
  // New + legacy coexist (3 new + 2 legacy = 5)
  assert.equal(allCombined.length, 5);

  // Commercial Alice Emu sees only her assigned records (including legacy so_emu_legacy_1), not Bob's ro_emu_legacy_1
  const aliceVisible = allCombined.filter(
    (r) => r.assignedSalesUid === 'comm_emu_1' || r.assignedSalesName === 'Alice Emu'
  );
  assert.ok(aliceVisible.some((r) => r.id === 'sale_orders:so_emu_legacy_1'));
  assert.ok(!aliceVisible.some((r) => r.id === 'rental_orders:ro_emu_legacy_1'));

  // Client cust_emu_1 sees only cust_emu_1 records, sanitized
  const cust1Visible = allCombined
    .filter((r) => r.customerId === 'cust_emu_1')
    .map(sanitizeRecordForClient);
  assert.equal(cust1Visible.length, 2);
  assert.ok(cust1Visible.every((r) => r.totalPurchase === undefined && r.margin === undefined));

  // Forwarder fwd_emu_1 sees so_emu_legacy_1 without prices/margins
  const fwdVisible = allCombined
    .filter((r) => r.forwarderId === 'fwd_emu_1')
    .map((r) => sanitizeRecordForPartner(r, 'transitaire'));
  assert.equal(fwdVisible.length, 1);
  assert.equal(fwdVisible[0].totalClient, undefined);

  console.log(`ALL_FIRESTORE_EMULATOR_TESTS_PASSED (host=${emulatorHost})`);
}

runEmulatorTests().catch((err) => {
  console.error('FIRESTORE_EMULATOR_TESTS_FAILED:', err);
  process.exit(1);
});
