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
  sanitizeCatalogProductForRole,
  sanitizeRecordForClient,
  sanitizeRecordForPartner,
  mapProductToCatalog,
} from '../src/lib/estimation-new/real-data-adapter';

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

  console.log('ALL_5B_INTEGRATION_TESTS_PASSED');
}

runIntegrationChecks();
