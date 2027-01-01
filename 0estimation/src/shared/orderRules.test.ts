import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRoleAccessCustomerPortalOrLink,
  canTransitionToOrderStatus,
  computeSupplierHistoricalDelayStats,
  evaluateSupplierDelayCheck,
  findDuplicateBankReference,
  findDuplicateTrackingNumber,
  getDisplayPrimaryRef,
  getDisplaySecondaryEstRef,
  getNotificationOrderNumber,
  hasConfirmedPaymentHistory,
  isConfirmedPaymentEnoughToProcess,
  isEstimationNewForCommercial,
  isOrderVisibleToCommercial,
  isPostPendingOrderStatus,
  isStatusAtOrAfterTransitaire,
  normalizeIdentifier,
  shouldShowOrderNumber,
  shouldShowTrackingColumnForTab,
} from './orderRules';
import {createInitialPixiaTechData} from '../data/mockEstimations';

test('Part A: En attente exposes only EST reference, never CMD', () => {
  const est = {number: 'EST-2026-0159', orderNumber: 'CMD-2026-0204', status: 'en_attente'};
  assert.equal(shouldShowOrderNumber(est.status), false);
  assert.equal(getDisplayPrimaryRef(est), 'EST-2026-0159');
  assert.equal(getDisplaySecondaryEstRef(est), null);
  assert.equal(getNotificationOrderNumber(est), undefined);

  const pendingAdmin = {...est, status: 'en_attente_validation_admin'};
  assert.equal(getDisplayPrimaryRef(pendingAdmin), 'EST-2026-0159');
  assert.equal(getDisplaySecondaryEstRef(pendingAdmin), null);
});

test('Part A: Converted order exposes CMD with original EST alongside', () => {
  const ord = {number: 'EST-2026-0159', orderNumber: 'CMD-2026-0204', status: 'traite'};
  assert.equal(shouldShowOrderNumber(ord.status), true);
  assert.equal(getDisplayPrimaryRef(ord), 'CMD-2026-0204');
  assert.equal(getDisplaySecondaryEstRef(ord), 'EST-2026-0159');
  assert.equal(getNotificationOrderNumber(ord), 'CMD-2026-0204');
});

test('Part B: duplicate bank receipt detection ignores spaces and case', () => {
  const orders = [
    {
      id: 'ord-1',
      number: 'EST-2026-0160',
      orderNumber: 'CMD-2026-0205',
      status: 'fournisseur',
      payments: [{kind: 'paiement', providerRef: 'VIR-SEPA 2026-8841'}],
    },
    {
      id: 'ord-2',
      number: 'EST-2026-0161',
      status: 'en_attente',
      payments: [{kind: 'echec', providerRef: 'ERR-FAIL-1'}],
    },
  ];
  const hit = findDuplicateBankReference('ord-3', ' vir-sepa2026-8841 ', orders);
  assert.ok(hit);
  assert.equal(hit.orderRef, 'CMD-2026-0205');
  assert.equal(findDuplicateBankReference('ord-1', 'vir-sepa2026-8841', orders), null);
  assert.equal(findDuplicateBankReference('ord-3', 'err-fail-1', orders), null);
});

test('Part B: declared payment never qualifies for Traité processing', () => {
  const baseOrder = {
    products: [{quantity: 2, salePriceHT: 500, discountPercent: 0}],
    globalDiscountType: 'percent',
    globalDiscountValue: 0,
    shippingFeeHT: 0,
    installationFeeHT: 0,
    vatRate: 0.2,
    paymentConfig: {planType: 'integral', depositMode: 'percent', depositValue: 30},
    paymentRequests: [{status: 'declare', amountTTC: 1200}],
    payments: [],
  };
  assert.equal(isConfirmedPaymentEnoughToProcess(baseOrder), false);
  assert.equal(
    isConfirmedPaymentEnoughToProcess({
      ...baseOrder,
      payments: [{kind: 'paiement', amountTTC: 1200}],
    }),
    true,
  );
  assert.equal(
    isConfirmedPaymentEnoughToProcess({
      ...baseOrder,
      paymentConfig: {planType: 'acompte', depositMode: 'percent', depositValue: 30},
      payments: [{kind: 'paiement', amountTTC: 360}],
    }),
    true,
  );
  assert.equal(
    isConfirmedPaymentEnoughToProcess({
      ...baseOrder,
      paymentConfig: {planType: 'acompte', depositMode: 'percent', depositValue: 30},
      payments: [{kind: 'paiement', amountTTC: 200}],
    }),
    false,
  );
});

test('Part C: commercial can access portal/link only for provisional accounts', () => {
  assert.equal(canRoleAccessCustomerPortalOrLink('admin', 'active'), true);
  assert.equal(canRoleAccessCustomerPortalOrLink('admin', 'provisional'), true);
  assert.equal(canRoleAccessCustomerPortalOrLink('admin', 'disabled'), true);
  assert.equal(canRoleAccessCustomerPortalOrLink('commercial', 'provisional'), true);
  assert.equal(canRoleAccessCustomerPortalOrLink('commercial', 'active'), false);
  assert.equal(canRoleAccessCustomerPortalOrLink('commercial', 'disabled'), false);
  assert.equal(canRoleAccessCustomerPortalOrLink('entrepot', 'provisional'), false);
});

test('Part D: tracking uniqueness ignores spaces and case across receipt/tracking/shipments', () => {
  assert.equal(normalizeIdentifier(' DHL - 2026 90841 '), 'dhl-202690841');
  const orders = [
    {
      id: 'ord-158',
      number: 'EST-2026-0158',
      orderNumber: 'CMD-2026-0158',
      status: 'en_livraison',
      receipt: {trackingNumber: 'DHL-2026-90841'},
    },
    {
      id: 'ord-157',
      number: 'EST-2026-0157',
      orderNumber: 'CMD-2026-0157',
      status: 'livraison_client',
      shipments: [{trackingNumber: 'GEO 2026 44110'}],
    },
  ];
  const hit1 = findDuplicateTrackingNumber('ord-999', ' dhl-2026- 90841 ', orders);
  assert.ok(hit1);
  assert.equal(hit1.orderRef, 'CMD-2026-0158');
  const hit2 = findDuplicateTrackingNumber('ord-999', 'geo202644110', orders);
  assert.ok(hit2);
  assert.equal(hit2.orderRef, 'CMD-2026-0157');
  assert.equal(findDuplicateTrackingNumber('ord-158', 'DHL-2026-90841', orders), null);
});

test('Part D: tracking visibility starts at Transitaire and is never shown to supplier', () => {
  assert.equal(shouldShowTrackingColumnForTab('fournisseur', 'a_preparer', false), false);
  assert.equal(shouldShowTrackingColumnForTab('transitaire', 'en_cours', false), true);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'en_attente', false), false);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'traite', false), false);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'retourne', false), false);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'fournisseur', false), false);
  assert.equal(shouldShowTrackingColumnForTab('commercial', 'fournisseur', false), false);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'transitaire', false), true);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'entrepot', false), true);
  assert.equal(shouldShowTrackingColumnForTab('admin', 'archive', false), true);
  assert.equal(isStatusAtOrAfterTransitaire('fournisseur'), false);
  assert.equal(isStatusAtOrAfterTransitaire('en_livraison'), true);
});

test('Part F: display ref helpers safely handle omitted EST number on partner views', () => {
  const partnerOrder = {orderNumber: 'CMD-2026-0205', status: 'fournisseur'};
  assert.equal(getDisplayPrimaryRef(partnerOrder), 'CMD-2026-0205');
  assert.equal(getDisplaySecondaryEstRef(partnerOrder), null);
});

test('Part G: supplier historical delay stats averages only matching supplier and product refs', () => {
  const orders = [
    {
      id: 'ord-1',
      supplierId: 'sup-novaled',
      supplierExpectedDays: 6,
      products: [{reference: 'P2.5-INDOOR'}],
    },
    {
      id: 'ord-2',
      supplierId: 'sup-novaled',
      supplierExpectedDays: 8,
      products: [{reference: ' p2.5-indoor '}],
    },
    {
      id: 'ord-3',
      supplierId: 'sup-euroscreen',
      supplierExpectedDays: 20,
      products: [{reference: 'P2.5-INDOOR'}],
    },
    {
      id: 'ord-4',
      supplierId: 'sup-novaled',
      supplierExpectedDays: 30,
      products: [{reference: 'P4.0-OUTDOOR'}],
    },
    {
      id: 'target',
      supplierId: 'sup-novaled',
      supplierExpectedDays: 12,
      products: [{reference: 'P2.5-INDOOR'}],
    },
  ];
  const stats = computeSupplierHistoricalDelayStats('target', 'sup-novaled', ['P2.5-INDOOR'], orders);
  assert.ok(stats);
  assert.equal(stats.avgDays, 7);
  assert.equal(stats.sampleCount, 2);

  // Without prior history for this product/supplier, returns null
  assert.equal(
    computeSupplierHistoricalDelayStats('target', 'sup-novaled', ['UNKNOWN-REF'], orders),
    null,
  );
});

test('Part G: evaluateSupplierDelayCheck requires reason on planned or historical overrun', () => {
  const ok = evaluateSupplierDelayCheck(8, 10, {avgDays: 9, sampleCount: 3});
  assert.equal(ok.requiresReason, false);
  assert.equal(ok.exceedsPlanned, false);
  assert.equal(ok.exceedsHistorical, false);

  const histOnly = evaluateSupplierDelayCheck(9, 10, {avgDays: 7.5, sampleCount: 2});
  assert.equal(histOnly.exceedsPlanned, false);
  assert.equal(histOnly.exceedsHistorical, true);
  assert.equal(histOnly.requiresReason, true);
  assert.match(histOnly.message, /7,5 j/);

  const plannedAndHist = evaluateSupplierDelayCheck(14, 10, {avgDays: 7, sampleCount: 2});
  assert.equal(plannedAndHist.exceedsPlanned, true);
  assert.equal(plannedAndHist.overByDays, 4);
  assert.equal(plannedAndHist.requiresReason, true);
});

test('Payment gate: unpaid/pending/failed/declared estimations cannot enter any order status', () => {
  const baseOrder = {
    products: [{quantity: 2, salePriceHT: 500, discountPercent: 0}],
    globalDiscountType: 'percent',
    globalDiscountValue: 0,
    shippingFeeHT: 0,
    installationFeeHT: 0,
    vatRate: 0.2,
    paymentConfig: {planType: 'acompte', depositMode: 'percent', depositValue: 50},
  };
  const unpaidCases = [
    {...baseOrder, paymentRequests: [], payments: []},
    {...baseOrder, paymentRequests: [{status: 'en_attente', amountTTC: 600}], payments: []},
    {...baseOrder, paymentRequests: [{status: 'declare', amountTTC: 600}], payments: []},
    {
      ...baseOrder,
      paymentRequests: [{status: 'echec', amountTTC: 600}],
      payments: [{kind: 'echec', amountTTC: 600}],
    },
  ];
  const blockedTargets = [
    'traite',
    'fournisseur',
    'en_livraison',
    'livre',
    'reception_confirmee',
    'livraison_client',
    'loue',
    'archive',
  ];
  for (const order of unpaidCases) {
    assert.equal(canTransitionToOrderStatus(order, 'en_attente'), true);
    assert.equal(canTransitionToOrderStatus(order, 'corbeille'), true);
    for (const target of blockedTargets) {
      assert.equal(
        canTransitionToOrderStatus(order, target),
        false,
        `expected ${target} to be blocked for unpaid order`,
      );
    }
  }

  // Deposit settled qualifies
  const withDeposit = {...baseOrder, payments: [{kind: 'paiement', amountTTC: 600}]};
  assert.equal(canTransitionToOrderStatus(withDeposit, 'traite'), true);
  assert.equal(canTransitionToOrderStatus(withDeposit, 'fournisseur'), true);

  // Fully paid then refunded preserves historical order status
  const paidThenRefunded = {
    ...baseOrder,
    payments: [
      {kind: 'paiement', amountTTC: 1200},
      {kind: 'remboursement', amountTTC: 1200},
    ],
  };
  assert.equal(hasConfirmedPaymentHistory(paidThenRefunded), true);
  assert.equal(canTransitionToOrderStatus(paidThenRefunded, 'archive'), true);
});

test('Seed data: est-161 and est-163 stay in en_attente without CMD, and all orders respect payment rule', () => {
  const seed = createInitialPixiaTechData();
  const est161 = seed.estimations.find((e) => e.id === 'est-161');
  const est163 = seed.estimations.find((e) => e.id === 'est-163');
  assert.ok(est161 && est163);
  assert.equal(est161.status, 'en_attente');
  assert.equal(est161.orderNumber, undefined);
  assert.equal(est163.status, 'en_attente');
  assert.equal(est163.orderNumber, undefined);

  const est171 = seed.estimations.find((e) => e.id === 'est-171');
  assert.ok(est171);
  assert.equal(est171.status, 'archive');
  assert.equal(hasConfirmedPaymentHistory(est171 as unknown as Record<string, unknown>), true);

  for (const est of seed.estimations) {
    if (isPostPendingOrderStatus(est.status)) {
      assert.equal(
        canTransitionToOrderStatus(est as unknown as Record<string, unknown>, est.status),
        true,
        `seed record ${est.id} (${est.status}) must have confirmed or historical payment`,
      );
    }
  }
});

test('Test rental fixtures can transition loue -> termine -> archive while real unpaid rentals remain blocked', () => {
  const testRental = {
    mode: 'location',
    isTestData: true,
    number: 'LOC-TEST-001',
    orderNumber: 'CMD-LOC-TEST-001',
    products: [{quantity: 2, salePriceHT: 500}],
    payments: [],
  };
  assert.equal(canTransitionToOrderStatus(testRental, 'loue'), true);
  assert.equal(canTransitionToOrderStatus(testRental, 'termine'), true);
  assert.equal(canTransitionToOrderStatus(testRental, 'archive'), true);
  assert.equal(canTransitionToOrderStatus(testRental, 'fournisseur'), false);

  const realUnpaidRental = {
    mode: 'location',
    isTestData: false,
    number: 'LOC-2026-0999',
    products: [{quantity: 2, salePriceHT: 500}],
    payments: [],
  };
  assert.equal(canTransitionToOrderStatus(realUnpaidRental, 'termine'), false);
  assert.equal(canTransitionToOrderStatus(realUnpaidRental, 'archive'), false);
});

test('Commercial sees only assigned estimations and green new flag clears once opened', () => {
  const assignedUnread = {
    assignedSalesName: 'Thomas Mercier',
    commercialReadAt: undefined,
    status: 'en_attente',
  };
  const assignedRead = {
    assignedSalesName: 'Thomas Mercier',
    commercialReadAt: '2026-12-24T10:00:00.000Z',
    status: 'en_attente',
  };
  const otherRep = {
    assignedSalesName: 'Camille Laurent',
    commercialReadAt: undefined,
    status: 'en_attente',
  };
  const unassigned = {
    assignedSalesName: '',
    commercialReadAt: undefined,
    status: 'en_attente',
  };
  const archivedUnread = {
    assignedSalesName: 'Thomas Mercier',
    commercialReadAt: undefined,
    status: 'archive',
  };

  assert.equal(isOrderVisibleToCommercial(assignedUnread, 'Thomas Mercier'), true);
  assert.equal(isOrderVisibleToCommercial(assignedUnread, '  thomas mercier '), true);
  assert.equal(isOrderVisibleToCommercial(otherRep, 'Thomas Mercier'), false);
  assert.equal(isOrderVisibleToCommercial(unassigned, 'Thomas Mercier'), false);
  assert.equal(isOrderVisibleToCommercial(assignedUnread, ''), false);

  assert.equal(isEstimationNewForCommercial(assignedUnread, 'Thomas Mercier'), true);
  assert.equal(isEstimationNewForCommercial(assignedRead, 'Thomas Mercier'), false);
  assert.equal(isEstimationNewForCommercial(otherRep, 'Thomas Mercier'), false);
  assert.equal(isEstimationNewForCommercial(unassigned, 'Thomas Mercier'), false);
  assert.equal(isEstimationNewForCommercial(archivedUnread, 'Thomas Mercier'), false);
});

