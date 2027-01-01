import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BALANCE_GROUP_ORDER,
  DELIVERY_CODE_MAX_ATTEMPTS,
  buildArrivalIssueClientMessage,
  canLaunchWarehouseDelivery,
  deriveBalanceGroupStatus,
  deriveWarehouseDeliveryGroupStatus,
  getEnabledArrivalIssueSolutions,
  isDeliveredWithBalanceDue,
  isDeliveryProofLocked,
  isShipmentAfterPromisedDate,
  resolveCustomerActiveChannels,
  shouldAutoSendBalanceOnArrival,
  syncShipmentsWithPromisedDate,
  validateDeliverAnywayInput,
} from './warehouseRules';

test('balance group statuses exclude acompte_encaisse', () => {
  assert.deepEqual(BALANCE_GROUP_ORDER, [
    'a_envoyer',
    'lien_envoye',
    'paiement_declare',
    'paye_totalite',
  ]);
  assert.equal(BALANCE_GROUP_ORDER.includes('acompte_encaisse' as never), false);
});

test('deriveBalanceGroupStatus follows declared, sent, paid, and to-send states', () => {
  assert.equal(
    deriveBalanceGroupStatus({}, {totalTTC: 1000, remainingTTC: 500, isFullyPaid: false}),
    'a_envoyer',
  );
  assert.equal(
    deriveBalanceGroupStatus(
      {paymentRequests: [{kind: 'solde', status: 'en_attente'}]},
      {totalTTC: 1000, remainingTTC: 500, isFullyPaid: false},
    ),
    'lien_envoye',
  );
  assert.equal(
    deriveBalanceGroupStatus(
      {paymentRequests: [{kind: 'solde', status: 'declare'}]},
      {totalTTC: 1000, remainingTTC: 500, isFullyPaid: false},
    ),
    'paiement_declare',
  );
  assert.equal(
    deriveBalanceGroupStatus(
      {paymentRequests: [{kind: 'solde', status: 'declare'}]},
      {totalTTC: 1000, remainingTTC: 0, isFullyPaid: true},
    ),
    'paye_totalite',
  );
});

test('delivery gate blocks unpaid balance, allows zero balance, approved override, and blocks on arrival issue', () => {
  assert.equal(
    canLaunchWarehouseDelivery({mode: 'vente'}, {totalTTC: 1000, remainingTTC: 0}).allowed,
    true,
  );
  const blocked = canLaunchWarehouseDelivery({mode: 'vente'}, {totalTTC: 1000, remainingTTC: 500});
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.blockedByArrivalIssue, false);

  const override = canLaunchWarehouseDelivery(
    {mode: 'vente', deliverAnywayOverride: {status: 'approved', remainingTTC: 500}},
    {totalTTC: 1000, remainingTTC: 500},
  );
  assert.equal(override.allowed, true);
  assert.equal(override.isDeliverAnyway, true);
  assert.equal(
    isDeliveredWithBalanceDue(
      {mode: 'vente', deliverAnywayOverride: {status: 'approved', remainingTTC: 500}},
      {totalTTC: 1000, remainingTTC: 500},
    ),
    true,
  );

  const issueBlocked = canLaunchWarehouseDelivery(
    {mode: 'vente', arrivalIssue: {active: true, reason: 'Dalle cassée'}},
    {totalTTC: 1000, remainingTTC: 0},
  );
  assert.equal(issueBlocked.allowed, false);
  assert.equal(issueBlocked.blockedByArrivalIssue, true);
});

test('auto-send balance request respects checkbox and arrival issue block', () => {
  assert.equal(
    shouldAutoSendBalanceOnArrival(
      {mode: 'vente', autoSendBalanceRequest: true},
      {totalTTC: 1000, remainingTTC: 500},
    ),
    true,
  );
  assert.equal(
    shouldAutoSendBalanceOnArrival(
      {mode: 'vente', autoSendBalanceRequest: false},
      {totalTTC: 1000, remainingTTC: 500},
    ),
    false,
  );
  assert.equal(
    shouldAutoSendBalanceOnArrival(
      {mode: 'vente', autoSendBalanceRequest: true, arrivalIssue: {active: true}},
      {totalTTC: 1000, remainingTTC: 500},
    ),
    false,
  );
  assert.equal(
    shouldAutoSendBalanceOnArrival(
      {mode: 'vente', autoSendBalanceRequest: true},
      {totalTTC: 1000, remainingTTC: 0},
    ),
    false,
  );
});

test('resolveCustomerActiveChannels returns only enabled channels', () => {
  assert.deepEqual(resolveCustomerActiveChannels({email: true, sms: true, app: false}), [
    'email',
    'sms',
  ]);
  assert.deepEqual(resolveCustomerActiveChannels({email: false, sms: false, app: false}), []);
  assert.deepEqual(resolveCustomerActiveChannels(undefined), ['email']);
});

test('validateDeliverAnywayInput enforces checkbox, reason, and deadline', () => {
  assert.equal(
    validateDeliverAnywayInput({confirmed: false, reason: 'OK', deadlineDate: '2026-12-30'}).valid,
    false,
  );
  assert.equal(
    validateDeliverAnywayInput({confirmed: true, reason: '   ', deadlineDate: '2026-12-30'}).valid,
    false,
  );
  assert.equal(
    validateDeliverAnywayInput({confirmed: true, reason: 'Client VIP', deadlineDate: ''}).valid,
    false,
  );
  assert.equal(
    validateDeliverAnywayInput({confirmed: true, reason: 'Client VIP', deadlineDate: '2026-12-30'})
      .valid,
    true,
  );
});

test('syncShipmentsWithPromisedDate updates auto dates and preserves manually edited dates', () => {
  const result = syncShipmentsWithPromisedDate(
    [
      {id: 'auto-1', estimatedDeliveryDate: '2026-12-24', estimatedDeliveryDateManual: false},
      {id: 'manual-1', estimatedDeliveryDate: '2026-12-28', estimatedDeliveryDateManual: true},
    ],
    '2026-12-26',
  );
  assert.equal(result.shipments[0].estimatedDeliveryDate, '2026-12-26');
  assert.equal(result.shipments[1].estimatedDeliveryDate, '2026-12-28');
  assert.equal(result.syncedCount, 1);
  assert.deepEqual(result.preservedManualIds, ['manual-1']);
  assert.deepEqual(result.delayedShipmentIds, ['manual-1']);
  assert.equal(isShipmentAfterPromisedDate('2026-12-28', '2026-12-26'), true);
  assert.equal(isShipmentAfterPromisedDate('2026-12-26', '2026-12-26'), false);
});

test('delivery group status & 5-attempt lockout', () => {
  assert.equal(
    deriveWarehouseDeliveryGroupStatus({shipments: [{id: '1', status: 'a_preparer'}]}),
    'a_preparer',
  );
  assert.equal(
    deriveWarehouseDeliveryGroupStatus({shipments: [{id: '1', status: 'prete'}]}),
    'prete',
  );
  assert.equal(
    deriveWarehouseDeliveryGroupStatus({shipments: [{id: '1', status: 'livree'}]}),
    'livree',
  );
  assert.equal(isDeliveryProofLocked({attempts: DELIVERY_CODE_MAX_ATTEMPTS - 1}), false);
  assert.equal(isDeliveryProofLocked({attempts: DELIVERY_CODE_MAX_ATTEMPTS}), true);
  assert.equal(isDeliveryProofLocked({attempts: DELIVERY_CODE_MAX_ATTEMPTS, verified: true}), false);
});

test('arrival issue solutions respect admin toggles', () => {
  const onlyRefund = getEnabledArrivalIssueSolutions({reorderEnabled: false, refundEnabled: true});
  assert.deepEqual(onlyRefund, ['refund']);
  const msg = buildArrivalIssueClientMessage({
    orderRef: 'CMD-2026-0157',
    reason: 'Écran fissuré',
    solutions: onlyRefund,
  });
  assert.match(msg, /CMD-2026-0157/);
  assert.match(msg, /Remboursement/);
  assert.doesNotMatch(msg, /Refaire une commande/);
});
