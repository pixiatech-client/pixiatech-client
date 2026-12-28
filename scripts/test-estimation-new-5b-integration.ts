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
import { filterCatalogProducts } from '../src/lib/estimation-new/shared/catalogFilters';
import { matchesStatusTab, getTabsForView } from '../src/lib/estimation-new/types/estimation';
import {
  buildEstimateVersionSnapshot,
  computePaymentSummary,
  doesEstimationBelongToCustomer,
  findOrCreateCustomer,
  isEstimationEligibleForExpiration,
  isPaidEnoughToProcess,
  resolveCustomerForEstimation,
} from '../src/lib/estimation-new/utils/commerce';
import { getCommittedClientDate } from '../src/lib/estimation-new/utils/leadTime';
import {
  assertCommercialCanAccessOrder,
  OrderForbiddenError,
  OrderValidationError,
} from '../src/lib/estimation-new/server/order-transaction-engine';
import { assertServerPaymentAllowsTransition } from '../src/lib/estimation-new/server/order-service';
import { canTransitionToOrderStatus } from '../src/lib/estimation-new/shared/orderRules';
import { canDeleteOrTrash, canManagePayments } from '../src/lib/estimation-new/utils/commerce';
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

  // 6. Legacy products field compatibility (prixDalle, price, largeurDalle, type, accessory) & configurator 4-way filters
  const prodIndoor = mapProductToCatalog('p_in', {
    name: 'Dalle P2.6 Indoor',
    type: ['indoor'],
    dimensionsEnabled: true,
    largeurDalle: 50,
    hauteurDalle: 50,
    prixDalle: 180,
    prixLocationJour: 35,
    images: ['https://cdn.example/p26.jpg'],
  });
  const prodOutdoor = mapProductToCatalog('p_out', {
    name: 'Dalle P3.9 Outdoor',
    type: 'outdoor',
    dimensionsEnabled: true,
    tileWidth: 50,
    tileHeight: 100,
    price: 1650,
    screenType: 'curved',
  });
  const prodAccessory = mapProductToCatalog('p_acc', {
    name: 'Processeur Novastar VX1000',
    category: 'processeur',
    isAccessory: true,
    price: 890,
  });

  assert.equal(prodIndoor.salePriceHT, 180);
  assert.equal(prodIndoor.rentalPricePerDay, 35);
  assert.equal(prodIndoor.widthMm, 500);
  assert.equal(prodIndoor.imageUrl, 'https://cdn.example/p26.jpg');
  assert.deepEqual(prodIndoor.environments, ['interieur']);
  assert.deepEqual(prodIndoor.compatibleShapes, ['plat', 'incurve', '360']);

  assert.equal(prodOutdoor.salePriceHT, 1650);
  assert.deepEqual(prodOutdoor.environments, ['exterieur']);
  assert.deepEqual(prodOutdoor.compatibleShapes, ['incurve']);

  assert.equal(prodAccessory.category, 'processeur');

  const fullCatalog = [prodIndoor, prodOutdoor, prodAccessory];
  assert.equal(
    filterCatalogProducts(fullCatalog, { kind: 'ecran', environment: 'interieur', shape: 'plat' }).length,
    1
  );
  assert.equal(
    filterCatalogProducts(fullCatalog, { kind: 'ecran', environment: 'interieur', shape: 'incurve' }).length,
    1
  );
  assert.equal(
    filterCatalogProducts(fullCatalog, { kind: 'ecran', environment: 'exterieur', shape: 'incurve' }).length,
    1
  );
  assert.equal(
    filterCatalogProducts(fullCatalog, { kind: 'ecran', environment: 'exterieur', shape: 'plat' }).length,
    0
  );
  assert.equal(
    filterCatalogProducts(fullCatalog, { kind: 'accessoire', environment: null, shape: null }).length,
    1
  );

  // Legacy 'sent' appears in 'en_attente' tab; legacy 'rented' appears in 'loue' tab
  const venteTabs = getTabsForView('admin', 'vente');
  const enAttenteTab = venteTabs.find((t) => t.id === 'en_attente')!;
  assert.equal(matchesStatusTab({ ...legacyQuote, status: 'sent' } as any, enAttenteTab), true);

  const locTabs = getTabsForView('admin', 'location');
  const loueTab = locTabs.find((t) => t.id === 'loue')!;
  assert.equal(matchesStatusTab({ ...legacyQuote, mode: 'location', status: 'rented' } as any, loueTab), true);

  // 8. computePaymentSummary & isEstimationEligibleForExpiration robustness
  const legacyNoPaymentConfig = {
    id: 'quotes:legacy1',
    number: 'EST-00000036',
    mode: 'vente',
    status: 'en_attente',
    createdAt: '2026-12-01T10:00:00.000Z',
    expiresAt: '2026-12-10T10:00:00.000Z',
    products: [{ id: 'p1', reference: 'P1', name: 'Dalle', category: 'dalle', specs: '', quantity: 1, purchasePriceHT: 500, salePriceHT: 1000 }],
    vatRate: 0.2,
  } as any;
  const legacySummary = computePaymentSummary(legacyNoPaymentConfig);
  assert.equal(legacySummary.totalHT, 1000);
  assert.equal(legacySummary.totalTTC, 1200);
  assert.equal(legacySummary.depositTTC, 1200);
  assert.equal(legacySummary.derivedStatus, 'non_demande');
  assert.equal(isEstimationEligibleForExpiration(legacyNoPaymentConfig, Date.parse('2026-12-27T12:00:00.000Z')), true);

  const fullIntegral = {
    ...legacyNoPaymentConfig,
    paymentConfig: { planType: 'integral', depositMode: 'percent', depositValue: 30, balanceDue: 'avant_expedition' },
    payments: [],
    paymentRequests: [],
  } as any;
  assert.equal(computePaymentSummary(fullIntegral).depositTTC, 1200);

  const partialAcompte = {
    ...legacyNoPaymentConfig,
    paymentConfig: { planType: 'acompte' },
  } as any;
  assert.equal(computePaymentSummary(partialAcompte).depositTTC, 360);

  const withDepositPaid = {
    ...legacyNoPaymentConfig,
    paymentConfig: { planType: 'acompte', depositMode: 'percent', depositValue: 30, balanceDue: 'a_la_livraison' },
    payments: [{ id: 'tx1', kind: 'paiement', amountTTC: 360 }],
    paymentRequests: [],
  } as any;
  const depositSummary = computePaymentSummary(withDepositPaid);
  assert.equal(depositSummary.depositTTC, 360);
  assert.equal(depositSummary.isDepositSettled, true);
  assert.equal(depositSummary.derivedStatus, 'partiellement_paye');
  assert.equal(depositSummary.canShipWithoutWarning, true);
  assert.equal(isPaidEnoughToProcess(withDepositPaid, depositSummary), true);

  const legacyRental = {
    ...legacyNoPaymentConfig,
    mode: 'location',
    status: 'loue',
  } as any;
  assert.equal(computePaymentSummary(legacyRental).totalTTC, 1200);
  assert.equal(isEstimationEligibleForExpiration(legacyRental, Date.parse('2026-12-27T12:00:00.000Z')), false);

  // 9. Functional fidelity: payment gates on UI transitions & server API guards
  // 9a. Unpaid sale/rental dossiers cannot transition to fournisseur, loue, or archive
  const unpaidTraiteSale = { ...legacyNoPaymentConfig, status: 'traite', mode: 'vente' };
  const unpaidTraiteRental = { ...legacyNoPaymentConfig, status: 'traite', mode: 'location' };
  assert.equal(canTransitionToOrderStatus(unpaidTraiteSale, 'fournisseur'), false);
  assert.equal(canTransitionToOrderStatus(unpaidTraiteSale, 'archive'), false);
  assert.equal(canTransitionToOrderStatus(unpaidTraiteRental, 'loue'), false);
  assert.equal(canTransitionToOrderStatus(unpaidTraiteSale, 'corbeille'), true);

  // 9b. Insufficient partial payment (< required 30% deposit = 360€) still blocks transition
  const insufficientPartial = {
    ...unpaidTraiteSale,
    paymentConfig: { planType: 'acompte', depositMode: 'percent', depositValue: 30, balanceDue: 'avant_expedition' },
    payments: [{ id: 'tx_low', kind: 'paiement', amountTTC: 100 }],
  };
  assert.equal(canTransitionToOrderStatus(insufficientPartial, 'fournisseur'), false);
  assert.throws(
    () => assertServerPaymentAllowsTransition(insufficientPartial, 'fournisseur'),
    OrderValidationError
  );

  // 9c. Confirmed deposit (>= 360€) or full payment unlocks fournisseur, loue, and archive
  assert.equal(canTransitionToOrderStatus(withDepositPaid, 'fournisseur'), true);
  assert.equal(canTransitionToOrderStatus({ ...withDepositPaid, mode: 'location' }, 'loue'), true);
  assert.equal(canTransitionToOrderStatus(withDepositPaid, 'archive'), true);
  assert.doesNotThrow(() => assertServerPaymentAllowsTransition(withDepositPaid, 'fournisseur'));
  assert.doesNotThrow(() => assertServerPaymentAllowsTransition({ ...withDepositPaid, mode: 'location' }, 'loue'));

  // 9d. Direct server bypass attempts without payment throw OrderValidationError
  assert.throws(
    () => assertServerPaymentAllowsTransition(unpaidTraiteSale, 'fournisseur'),
    OrderValidationError
  );
  assert.throws(
    () => assertServerPaymentAllowsTransition(unpaidTraiteRental, 'loue'),
    OrderValidationError
  );
  assert.throws(
    () => assertServerPaymentAllowsTransition(unpaidTraiteSale, 'archive'),
    OrderValidationError
  );
  assert.doesNotThrow(() => assertServerPaymentAllowsTransition(unpaidTraiteSale, 'corbeille'));
  assert.doesNotThrow(() => assertServerPaymentAllowsTransition(unpaidTraiteSale, 'en_attente'));

  // 9e. Server paymentConfirmed flag also unlocks transition
  assert.doesNotThrow(() =>
    assertServerPaymentAllowsTransition({ ...unpaidTraiteSale, paymentConfirmed: true, paymentStatus: 'paye' }, 'fournisseur')
  );

  // 9f. Role permission matrix checks
  assert.equal(canManagePayments('admin'), true);
  assert.equal(canManagePayments('commercial'), true);
  assert.equal(canManagePayments('fournisseur'), false);
  assert.equal(canManagePayments('transitaire'), false);
  assert.equal(canDeleteOrTrash('admin'), true);
  assert.equal(canDeleteOrTrash('commercial'), true);
  assert.equal(canDeleteOrTrash('fournisseur'), false);

  // 10. Historical/partial estimation resilience (undefined leadTime, invoices, messages, shipments)
  assert.equal(getCommittedClientDate(undefined), undefined);
  assert.equal(getCommittedClientDate(null), undefined);
  const snapshotFromPartial = buildEstimateVersionSnapshot(
    legacyNoPaymentConfig,
    1,
    'Admin',
    '2026-12-28T10:00:00.000Z'
  );
  assert.equal(snapshotFromPartial.version, 1);
  assert.equal(snapshotFromPartial.totalTTC, 1200);

  // 11. Customer resolution per estimation (no email-collision lock onto a single client)
  const cusMemberA = {
    id: 'cus_member_a',
    name: 'Alice A',
    company: 'Client Alpha',
    email: 'shared@test.fr',
    phone: '+33600000001',
    billingAddress: 'Paris',
    shippingAddress: 'Paris',
    emailVerified: true,
    accessStatus: 'active' as const,
    provisionalToken: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
  const cusProvisionalB = {
    id: 'cus_prov_b',
    name: 'Bob B',
    company: 'Client Beta',
    email: 'beta@test.fr',
    phone: '+33600000002',
    billingAddress: 'Lyon',
    shippingAddress: 'Lyon',
    emailVerified: false,
    accessStatus: 'provisional' as const,
    provisionalToken: 'tok-beta',
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
  };
  const pool = [cusMemberA, cusProvisionalB];

  // 11a. Two estimations with different clients (even sharing same email!) resolve to distinct customers
  const estAlpha = {
    ...legacyNoPaymentConfig,
    id: 'quotes:q_alpha',
    client: { name: 'Alice A', company: 'Client Alpha', email: 'shared@test.fr', phone: '', address: '', sameBillingAsShipping: true, emailVerified: true },
  };
  const estOtherSharedEmail = {
    ...legacyNoPaymentConfig,
    id: 'quotes:q_gamma',
    client: { name: 'Charles C', company: 'Client Gamma', email: 'shared@test.fr', phone: '', address: '', sameBillingAsShipping: true, emailVerified: false },
  };
  const resAlpha = resolveCustomerForEstimation(estAlpha, pool);
  const resGamma = resolveCustomerForEstimation(estOtherSharedEmail, pool);
  assert.equal(resAlpha.isFallback, false);
  assert.equal(resAlpha.customer.id, 'cus_member_a');
  assert.equal(resGamma.isFallback, true);
  assert.equal(resGamma.customer.company, 'Client Gamma');
  assert.notEqual(resGamma.customer.id, resAlpha.customer.id);

  // 11b. Multiple estimations for the same client both belong to that customer
  const estAlpha2 = { ...estAlpha, id: 'quotes:q_alpha_2' };
  assert.equal(doesEstimationBelongToCustomer(estAlpha, resAlpha.customer), true);
  assert.equal(doesEstimationBelongToCustomer(estAlpha2, resAlpha.customer), true);
  assert.equal(doesEstimationBelongToCustomer(estOtherSharedEmail, resAlpha.customer), false);
  assert.equal(doesEstimationBelongToCustomer(estOtherSharedEmail, resGamma.customer), true);

  // 11c. Provisional customer match
  const estBeta = {
    ...legacyNoPaymentConfig,
    id: 'quotes:q_beta',
    customerId: 'cus_prov_b',
    client: { name: 'Bob B', company: 'Client Beta', email: 'beta@test.fr', phone: '', address: '', sameBillingAsShipping: true, emailVerified: false },
  };
  const resBeta = resolveCustomerForEstimation(estBeta, pool);
  assert.equal(resBeta.isFallback, false);
  assert.equal(resBeta.customer.id, 'cus_prov_b');
  assert.equal(resBeta.customer.accessStatus, 'provisional');

  // 11d. Deleted member account (customerId not in pool) falls back to estimation's own client info
  const estDeletedMember = {
    ...legacyNoPaymentConfig,
    id: 'quotes:q_deleted',
    customerId: 'cus_deleted_999',
    client: { name: 'Deleted User', company: 'Deleted Co', email: 'deleted@test.fr', phone: '+33699999999', address: 'Nice', sameBillingAsShipping: true, emailVerified: true },
  };
  const resDeleted = resolveCustomerForEstimation(estDeletedMember, pool);
  assert.equal(resDeleted.isFallback, true);
  assert.equal(resDeleted.customer.id, 'cus_deleted_999');
  assert.equal(resDeleted.customer.company, 'Deleted Co');
  assert.equal(doesEstimationBelongToCustomer(estDeletedMember, resDeleted.customer), true);

  // 12. findOrCreateCustomer handles legacy client objects with undefined address/company/phone
  const focExisting = findOrCreateCustomer(
    [cusMemberA],
    { name: 'Alice A', company: 'Client Alpha', email: 'shared@test.fr', phone: undefined as any, address: undefined as any, sameBillingAsShipping: true, emailVerified: true },
    '2026-12-28T10:00:00.000Z',
    30
  );
  assert.equal(focExisting.created, false);
  assert.equal(focExisting.customer.shippingAddress, 'Paris');

  const focNew = findOrCreateCustomer(
    [],
    { name: 'Legacy NoAddr', company: undefined as any, email: 'noaddr@test.fr', phone: undefined as any, address: undefined as any, sameBillingAsShipping: true, emailVerified: false },
    '2026-12-28T10:00:00.000Z',
    30
  );
  assert.equal(focNew.created, true);
  assert.equal(focNew.customer.shippingAddress, '');

  console.log('ALL_5B_INTEGRATION_TESTS_PASSED');
}

runIntegrationChecks();
