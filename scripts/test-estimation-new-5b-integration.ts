import assert from 'node:assert/strict';
import {
  buildInvoiceItems,
  computeInvoiceAmounts,
  invoiceDocId,
  ESTIMATION_NEW_BILLABLE_STATUSES,
  SALE_BILLABLE_STATUSES,
  RENTAL_BILLABLE_STATUSES,
} from '../src/lib/invoices';
import {
  deduplicateRecords,
  mapLegacyRecordToEstimation,
  mapProductToCatalog,
  mapSourceStatus,
  sanitizeCatalogProductForRole,
  sanitizeRecordForClient,
  sanitizeRecordForPartner,
} from '../src/lib/estimation-new/real-data-adapter';
import {
  assertCommercialCanAccessOrder,
  OrderForbiddenError,
  OrderValidationError,
} from '../src/lib/estimation-new/server/order-transaction-engine';
import { computeServerOrderPricing } from '../src/lib/estimation-new/server/server-pricing';

function runIntegrationChecks() {
  // 1. Invoice compatibility for estimation_new, sale, and rental
  assert.equal(invoiceDocId('estimation_new', 'ord_1'), 'estimation_new_ord_1');
  assert.equal(invoiceDocId('sale', 'ord_1'), 'sale_ord_1');
  assert.equal(invoiceDocId('rental', 'ord_1'), 'rental_ord_1');

  assert.ok(ESTIMATION_NEW_BILLABLE_STATUSES.includes('traite'));
  assert.ok(SALE_BILLABLE_STATUSES.includes('commande'));
  assert.ok(RENTAL_BILLABLE_STATUSES.includes('validated'));

  const estNewOrder = {
    id: 'est_1',
    reference: 'EST-2026-0001',
    status: 'traite',
    paymentConfirmed: true,
    totalHT: 800,
    deliveryCostHT: 50,
    vatAmount: 152,
    vatRate: 0.19,
    lines: [
      {
        productId: 'prod_1',
        name: 'Dalle LED P2.6',
        sku: 'LED-P26',
        quantity: 2,
        unitPriceHT: 400,
        lineTotalHT: 800,
      },
    ],
  };

  const items = buildInvoiceItems(estNewOrder);
  assert.equal(items.length, 1);
  assert.equal(items[0].productName, 'Dalle LED P2.6');
  assert.equal(items[0].quantity, 2);
  assert.equal(items[0].unitPrice, 400);
  assert.equal(items[0].lineTotal, 800);

  const amounts = computeInvoiceAmounts(estNewOrder, {
    vatValidated: false,
    vatRate: 0.19,
  });
  assert.equal(amounts.subtotal, 800);
  assert.equal(amounts.deliveryCost, 50);
  assert.equal(amounts.vat, 152);
  assert.equal(amounts.vatRate, 0.19);
  assert.equal(amounts.totalTtc, 1002);

  // Legacy sale_order unchanged
  const saleOrder = {
    productName: 'Écran Vitrine',
    quantity: 1,
    productPrice: 1000,
    subtotal: 1000,
    discount: 0,
    deliveryCost: 0,
    vat: 200,
    vatRate: 0.2,
  };
  const saleItems = buildInvoiceItems(saleOrder);
  assert.equal(saleItems[0].lineTotal, 1000);
  const saleAmounts = computeInvoiceAmounts(saleOrder, { vatValidated: false, vatRate: 0.2 });
  assert.equal(saleAmounts.totalTtc, 1200);

  // 2. Role allowlists (transitaire, fournisseur, client)
  const rawOrder = {
    id: 'ord_sec',
    reference: 'EST-2026-0099',
    status: 'fournisseur',
    supplierId: 'sup_1',
    forwarderId: 'fwd_1',
    customerId: 'cust_1',
    totalClient: 5000,
    salePriceHT: 4200,
    totalPurchase: 2100,
    margin: 2100,
    marginPercent: 50,
    client: { name: 'Client Secret', email: 'secret@client.fr', phone: '+33600000000' },
  };

  const fwdView = sanitizeRecordForPartner(rawOrder, 'transitaire');
  assert.equal(fwdView.totalClient, undefined);
  assert.equal(fwdView.totalPurchase, undefined);
  assert.equal(fwdView.margin, undefined);
  assert.equal(fwdView.salePriceHT, undefined);

  const supView = sanitizeRecordForPartner(rawOrder, 'fournisseur');
  assert.equal(supView.totalClient, undefined);
  assert.equal(supView.margin, undefined);
  assert.equal(supView.salePriceHT, undefined);

  const clientView = sanitizeRecordForClient(rawOrder);
  assert.equal(clientView.totalPurchase, undefined);
  assert.equal(clientView.margin, undefined);
  assert.equal(clientView.marginPercent, undefined);

  // 3. Catalog pricing isolation for transitaire vs fournisseur
  const catalogProd = mapProductToCatalog('p1', {
    name: 'Dalle Test',
    purchasePrice: 120,
    salePricePerSqM: 1800,
    pricePerTile: 300,
    rentalPricePerDay: 45,
  });
  const fwdCatalog = sanitizeCatalogProductForRole(catalogProd, 'transitaire');
  assert.equal(fwdCatalog.purchasePriceHT, undefined);
  assert.equal(fwdCatalog.salePriceHT, undefined);
  assert.equal(fwdCatalog.pricePerTile, undefined);
  assert.equal(fwdCatalog.salePricePerSqM, undefined);
  assert.equal(fwdCatalog.rentalPricePerDay, undefined);

  const supCatalog = sanitizeCatalogProductForRole(catalogProd, 'fournisseur');
  assert.equal(supCatalog.purchasePriceHT, 120);
  assert.equal(supCatalog.salePriceHT, undefined);

  // 4. Role isolation & server-side deposit/schedule invariants
  assert.throws(
    () =>
      assertCommercialCanAccessOrder(
        { assignedSalesUid: 'comm_A', assignedSalesName: 'Alice' },
        { uid: 'comm_B', role: 'commercial', name: 'Bob' }
      ),
    OrderForbiddenError
  );
  assert.doesNotThrow(() =>
    assertCommercialCanAccessOrder(
      { assignedSalesUid: 'comm_A', assignedSalesName: 'Alice' },
      { uid: 'comm_A', role: 'commercial', name: 'Alice' }
    )
  );

  // Deposit for rental is 50% of finalTotalTTC; sale is 0
  const rentalCatalog = new Map([['p1', catalogProd]]);
  const rentalPricing = computeServerOrderPricing(rentalCatalog, {
    mode: 'rental',
    lines: [{ productId: 'p1', widthM: 1, heightM: 1, quantity: 1, rentalDays: 4 }],
    serverTaxRatePercent: 20,
  });
  assert.equal(rentalPricing.depositTTC, Number((rentalPricing.finalTotalTTC * 0.5).toFixed(2)));
  assert.equal(
    Number((rentalPricing.firstPaymentTTC + rentalPricing.remainingPaymentTTC).toFixed(2)),
    rentalPricing.finalTotalTTC
  );

  // Unconfigured product price rejected with 400
  const unconfigured = mapProductToCatalog('p_empty', { name: 'Sans Prix' });
  assert.throws(
    () =>
      computeServerOrderPricing(new Map([['p_empty', unconfigured]]), {
        mode: 'sale',
        lines: [{ productId: 'p_empty', widthM: 1, heightM: 1, quantity: 1 }],
        serverTaxRatePercent: 20,
      }),
    OrderValidationError
  );

  // 5. Legacy historical recovery, deduplication, and coexistence
  const legacyQuote = mapLegacyRecordToEstimation('quotes', 'q_hist_1', {
    number: 'QUO-2025-0010',
    status: 'sent',
    customerId: 'cust_A',
    assignedSalesUid: 'comm_A',
    assignedSalesName: 'Alice',
    supplierId: 'sup_A',
    productName: 'Dalle P3.9',
    quantity: 4,
    productPrice: 250,
    totalAmount: 1000,
    createdAt: '2025-11-10T10:00:00.000Z',
  });
  assert.equal(legacyQuote.id, 'quotes:q_hist_1');
  assert.equal(legacyQuote.status, 'sent');
  assert.equal(legacyQuote.assignedSalesUid, 'comm_A');
  assert.equal(legacyQuote.readOnlyLegacy, true);

  // Same quote converted into a sale_order -> deduplicated so quote appears only once
  const convertedSaleOrder = mapLegacyRecordToEstimation('sale_orders', 'so_hist_1', {
    orderNumber: 'CMD-2025-0010',
    quoteId: 'q_hist_1',
    status: 'commande',
    customerId: 'cust_A',
    assignedSalesUid: 'comm_A',
    assignedSalesName: 'Alice',
    forwarderId: 'fwd_A',
    totalAmount: 1000,
    createdAt: '2025-11-12T10:00:00.000Z',
  });
  assert.equal(convertedSaleOrder.status, 'traite');
  assert.equal(convertedSaleOrder.forwarderId, 'fwd_A');

  const newEstOrder = {
    id: 'est_new_1',
    sourceCollection: 'estimation_new_orders',
    reference: 'EST-2026-0001',
    status: 'en_attente',
    customerId: 'cust_B',
    assignedSalesUid: 'comm_B',
    assignedSalesName: 'Bob',
    createdAt: '2026-12-20T10:00:00.000Z',
  };

  const mergedAll = deduplicateRecords([legacyQuote, convertedSaleOrder, newEstOrder]);
  assert.equal(mergedAll.length, 2);
  assert.ok(mergedAll.some((r) => r.id === 'sale_orders:so_hist_1'));
  assert.ok(mergedAll.some((r) => r.id === 'est_new_1'));
  assert.ok(!mergedAll.some((r) => r.id === 'quotes:q_hist_1'));

  // Commercial isolation across legacy + new
  assert.doesNotThrow(() =>
    assertCommercialCanAccessOrder(convertedSaleOrder, { uid: 'comm_A', role: 'commercial', name: 'Alice' })
  );
  assert.throws(
    () =>
      assertCommercialCanAccessOrder(convertedSaleOrder, { uid: 'comm_B', role: 'commercial', name: 'Bob' }),
    OrderForbiddenError
  );

  // Rental status distinction (preserved as 'rented', distinct from regular orders)
  assert.equal(mapSourceStatus('rental_orders', 'rented'), 'rented');
  assert.equal(mapSourceStatus('quotes', 'sent'), 'sent');

  console.log('ALL_5B_INTEGRATION_TESTS_PASSED');
}

runIntegrationChecks();
