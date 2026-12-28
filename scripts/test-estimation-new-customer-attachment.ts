import assert from 'node:assert/strict';
import {
  CUSTOMER_KEYS_COLLECTION,
  CUSTOMERS_COLLECTION,
  ensureCustomerAttachedToOrder,
  ensureCustomersForOrders,
  ensureOrderMaterializedForMutation,
} from '../src/lib/estimation-new/server/customer-attachment-service';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  mutateOrderTransactionally,
} from '../src/lib/estimation-new/server/order-transaction-engine';
import type { FirestoreLike, TransactionLike } from '../src/lib/estimation-new/server/audit-logger';

/**
 * Isolated in-memory FirestoreLike test harness (zero production Firestore writes).
 */
class InMemoryFirestore implements FirestoreLike {
  collections = new Map<string, Map<string, Record<string, any>>>();
  private autoIdSeq = 0;
  private txChain: Promise<unknown> = Promise.resolve();

  private colMap(name: string) {
    let m = this.collections.get(name);
    if (!m) {
      m = new Map();
      this.collections.set(name, m);
    }
    return m;
  }

  seed(col: string, id: string, data: Record<string, any>) {
    this.colMap(col).set(id, { ...data });
  }

  getDocData(col: string, id: string) {
    return this.colMap(col).get(id);
  }

  countDocs(col: string) {
    return this.colMap(col).size;
  }

  collection(name: string) {
    const self = this;
    const map = this.colMap(name);

    const makeDocRef = (id: string) => ({
      id,
      path: `${name}/${id}`,
      async get() {
        const d = map.get(id);
        return { exists: Boolean(d), id, data: () => (d ? { ...d } : undefined) };
      },
      async set(data: Record<string, any>, opts?: { merge?: boolean }) {
        const prev = map.get(id) || {};
        map.set(id, opts?.merge ? { ...prev, ...data } : { ...data });
      },
    });

    const makeQuery = (filters: Array<{ field: string; val: any }> = [], max = 500) => ({
      where(field: string, _op: string, val: any) {
        return makeQuery([...filters, { field, val }], max);
      },
      limit(n: number) {
        return makeQuery(filters, n);
      },
      async get() {
        const docs: any[] = [];
        for (const [id, data] of map.entries()) {
          if (filters.every((f) => data[f.field] === f.val)) {
            docs.push({ id, exists: true, data: () => ({ ...data }) });
          }
          if (docs.length >= max) break;
        }
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    });

    return {
      doc(id?: string) {
        const resolvedId = id || `auto_${++self.autoIdSeq}`;
        return makeDocRef(resolvedId);
      },
      where(field: string, _op: string, val: any) {
        return makeQuery([{ field, val }]);
      },
      limit(n: number) {
        return makeQuery([], n);
      },
      async get() {
        return makeQuery().get();
      },
    } as any;
  }

  async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
    const self = this;
    const run = async (): Promise<T> => {
      const tx: TransactionLike = {
        async get(ref: any) {
          return ref.get();
        },
        set(ref: any, data: Record<string, any>, opts?: { merge?: boolean }) {
          const [col, id] = String(ref.path).split('/');
          const m = self.colMap(col);
          const prev = m.get(id) || {};
          m.set(id, opts?.merge ? { ...prev, ...data } : { ...data });
        },
        update(ref: any, data: Record<string, any>) {
          const [col, id] = String(ref.path).split('/');
          const m = self.colMap(col);
          const prev = m.get(id) || {};
          m.set(id, { ...prev, ...data });
        },
        delete(ref: any) {
          const [col, id] = String(ref.path).split('/');
          self.colMap(col).delete(id);
        },
      };
      return fn(tx);
    };
    const next = this.txChain.then(run, run);
    this.txChain = next.catch(() => undefined);
    return next;
  }
}

async function runTests() {
  const db = new InMemoryFirestore();
  const ts = new Date('2026-12-28T10:00:00.000Z').toISOString();

  // Seed existing active account, provisional account, and deleted account
  db.seed(CUSTOMERS_COLLECTION, 'cus_active_best', {
    displayName: 'Khaled Best',
    companyName: 'BEST',
    email: 'best@pixiatech.test',
    phone: '0771593166',
    accessStatus: 'active',
    emailVerified: true,
  });

  db.seed(CUSTOMERS_COLLECTION, 'cus_prov_existing', {
    displayName: 'Claire Prov',
    companyName: 'PROV CO',
    email: 'prov@pixiatech.test',
    phone: '+33611111111',
    accessStatus: 'provisional',
    provisionalToken: 'tok-existing-prov',
    emailVerified: false,
  });

  db.seed(CUSTOMERS_COLLECTION, 'cus_deleted_user', {
    displayName: 'Deleted User',
    companyName: 'DELETED SARL',
    email: 'deleted@pixiatech.test',
    accessStatus: 'disabled',
    deleted: true,
  });

  // Seed legacy quotes (no customerId!) including two estimations for Newstar
  db.seed('quotes', 'q_newstar_1', {
    number: 'EST-00000023',
    status: 'processed',
    transactionType: 'sale',
    client: { companyName: 'new star', representative: 'Newstar Rep', phone: '+33777657080', email: '' },
    products: [{ productId: 'p1', productName: 'LED P2.6', quantity: 1, lineTotal: 1247.99 }],
    totalQuote: 1247.99,
    createdAt: ts,
  });
  db.seed('quotes', 'q_newstar_2', {
    number: 'EST-00000024',
    status: 'processed',
    transactionType: 'sale',
    client: { companyName: 'new star', representative: 'Newstar Rep', phone: '+33777657080', email: '' },
    products: [{ productId: 'p1', productName: 'LED P2.6', quantity: 2, lineTotal: 7761.6 }],
    totalQuote: 7761.6,
    createdAt: ts,
  });
  db.seed('quotes', 'q_best_legacy', {
    number: 'EST-00000033',
    status: 'processed',
    transactionType: 'sale',
    client: { companyName: 'BEST', representative: 'Khaled Best', email: 'best@pixiatech.test', phone: '0771593166' },
    products: [{ productId: 'p1', productName: 'LED P2.6', quantity: 1, lineTotal: 755.99 }],
    totalQuote: 755.99,
    createdAt: ts,
  });

  // Test 1: New estimation with existing client -> reuses existing active account, no duplicate
  const t1 = await ensureCustomerAttachedToOrder(
    db,
    { id: 'ord_new_1', client: { name: 'Khaled Best', company: 'BEST', email: 'BEST@pixiatech.test' } },
    ts
  );
  assert.equal(t1.customerId, 'cus_active_best');
  assert.equal(t1.created, false);
  assert.equal(t1.accessStatus, 'active');

  // Test 2: New estimation without account -> creates provisional account
  const t2 = await ensureCustomerAttachedToOrder(
    db,
    { id: 'ord_new_2', client: { name: 'Marc Fresh', company: 'FRESH LED', email: 'fresh@pixiatech.test', phone: '+33622222222' } },
    ts
  );
  assert.equal(t2.created, true);
  assert.equal(t2.accessStatus, 'provisional');
  assert.ok(t2.provisionalToken && t2.provisionalToken.startsWith('tok-'));

  // Test 3: Legacy estimation with existing client (BEST) -> attaches to existing active account
  const t3 = await ensureCustomerAttachedToOrder(
    db,
    { id: 'quotes:q_best_legacy', client: { name: 'Khaled Best', company: 'BEST', email: 'best@pixiatech.test' } },
    ts
  );
  assert.equal(t3.customerId, 'cus_active_best');
  assert.equal(t3.created, false);

  // Test 4 & 5: Legacy estimation without account (Newstar) + multiple estimations for same client -> 1 single provisional account shared
  const batchAttached = await ensureCustomersForOrders(
    db,
    [
      { id: 'quotes:q_newstar_1', client: { name: 'Newstar Rep', company: 'new star', phone: '+33777657080', email: '' } },
      { id: 'quotes:q_newstar_2', client: { name: 'Newstar Rep', company: 'new star', phone: '+33777657080', email: '' } },
      { id: 'quotes:q_best_legacy', client: { name: 'Khaled Best', company: 'BEST', email: 'best@pixiatech.test' } },
    ],
    ts
  );
  assert.equal(batchAttached[0].customerId, batchAttached[1].customerId);
  assert.equal(batchAttached[0].customerAccessStatus, 'provisional');
  assert.equal(batchAttached[2].customerId, 'cus_active_best');

  // Test 6: Two different clients -> distinct customerIds
  const t6 = await ensureCustomerAttachedToOrder(
    db,
    { id: 'ord_other', client: { name: 'Other Co', company: 'OTHER', email: 'other@pixiatech.test' } },
    ts
  );
  assert.notEqual(t6.customerId, t2.customerId);
  assert.notEqual(t6.customerId, batchAttached[0].customerId);

  // Test 7: Existing provisional account -> reuses same provisional account
  const t7 = await ensureCustomerAttachedToOrder(
    db,
    { id: 'ord_prov_2', client: { name: 'Claire Prov', company: 'PROV CO', email: 'prov@pixiatech.test' } },
    ts
  );
  assert.equal(t7.customerId, 'cus_prov_existing');
  assert.equal(t7.created, false);
  assert.equal(t7.accessStatus, 'provisional');
  assert.equal(t7.provisionalToken, 'tok-existing-prov');

  // Test 8: Deleted account -> never reactivated automatically
  const t8 = await ensureCustomerAttachedToOrder(
    db,
    { id: 'ord_del_1', customerId: 'cus_deleted_user', client: { name: 'Deleted User', company: 'DELETED SARL', email: 'deleted@pixiatech.test' } },
    ts
  );
  assert.equal(t8.customerId, 'cus_deleted_user');
  assert.equal(t8.deleted, true);
  assert.equal(t8.accessStatus, 'deleted');
  assert.equal(t8.created, false);

  // Test 9: Two simultaneous requests for the same new client -> single customer created, zero duplicates
  const countBeforeConcurrent = db.countDocs(CUSTOMERS_COLLECTION);
  const [cA, cB] = await Promise.all([
    ensureCustomerAttachedToOrder(
      db,
      { id: 'ord_conc_1', client: { name: 'Simul Client', company: 'SIMUL SAS', email: 'simul@pixiatech.test' } },
      ts
    ),
    ensureCustomerAttachedToOrder(
      db,
      { id: 'ord_conc_2', client: { name: 'Simul Client', company: 'SIMUL SAS', email: 'simul@pixiatech.test' } },
      ts
    ),
  ]);
  assert.equal(cA.customerId, cB.customerId);
  assert.equal(db.countDocs(CUSTOMERS_COLLECTION), countBeforeConcurrent + 1);
  assert.ok(db.countDocs(CUSTOMER_KEYS_COLLECTION) >= 1);

  // Test 10: Legacy dossier materialization + payment validation (fixes "Dossier introuvable (quotes:...)")
  const mat = await ensureOrderMaterializedForMutation(db, 'quotes:q_best_legacy', ts);
  assert.equal(mat.exists, true);
  assert.equal(mat.data?.customerId, 'cus_active_best');
  assert.ok(db.getDocData(ESTIMATION_NEW_ORDERS_COLLECTION, 'quotes:q_best_legacy'));
  // Legacy source doc in `quotes` was NEVER modified
  assert.equal(db.getDocData('quotes', 'q_best_legacy')?.customerId, undefined);

  const payTx = await mutateOrderTransactionally(
    db,
    {
      orderId: 'quotes:q_best_legacy',
      expectedVersion: 0,
      actor: { uid: 'admin_1', role: 'admin' },
      action: 'payment_validated',
      authorizeAndBuildUpdates: () => ({
        updates: { amountPaid: 755.99, paymentStatus: 'paye', paymentConfirmed: true },
        changedFields: ['amountPaid', 'paymentStatus', 'paymentConfirmed'],
      }),
    },
    ts
  );
  assert.equal(payTx.version, 1);
  assert.equal(db.getDocData(ESTIMATION_NEW_ORDERS_COLLECTION, 'quotes:q_best_legacy')?.paymentConfirmed, true);

  console.log('ALL_CUSTOMER_ATTACHMENT_TESTS_PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
