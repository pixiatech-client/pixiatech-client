import assert from 'node:assert/strict';
import test from 'node:test';
import {computeDelayOverrun, hasForwarderTrackingReady} from './logistics.ts';

test('hasForwarderTrackingReady rejects missing tracking number', () => {
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {trackingNumber: '', shippedDate: '2026-12-22', estimatedDeliveryDate: '2026-12-25'},
    }),
    false,
  );
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {trackingNumber: '   ', shippedDate: '2026-12-22', estimatedDeliveryDate: '2026-12-25'},
    }),
    false,
  );
});

test('hasForwarderTrackingReady rejects missing or invalid pickup/shipping date by default', () => {
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {trackingNumber: 'BL-2026-100', shippedDate: '', estimatedDeliveryDate: '2026-12-25'},
    }),
    false,
  );
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {trackingNumber: 'BL-2026-100', shippedDate: '22/12/2026', estimatedDeliveryDate: '2026-12-25'},
    }),
    false,
  );
});

test('hasForwarderTrackingReady rejects missing or invalid delivery date by default', () => {
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {trackingNumber: 'BL-2026-100', shippedDate: '2026-12-22', estimatedDeliveryDate: ''},
    }),
    false,
  );
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {trackingNumber: 'BL-2026-100', shippedDate: '2026-12-22', estimatedDeliveryDate: '25/12/2026'},
    }),
    false,
  );
});

test('hasForwarderTrackingReady accepts valid tracking, pickup date, and ISO delivery date', () => {
  assert.equal(
    hasForwarderTrackingReady({
      receipt: {
        trackingNumber: 'BL-2026-55219',
        shippedDate: '2026-12-19',
        estimatedDeliveryDate: '2026-12-23',
      },
    }),
    true,
  );
});

test('hasForwarderTrackingReady falls back to tracking and forwarderExpectedArrivalDate', () => {
  assert.equal(
    hasForwarderTrackingReady({
      tracking: {
        trackingNumber: 'DHL-9910',
        shippedDate: '2026-12-22',
        estimatedDeliveryDate: '',
      },
      forwarderExpectedArrivalDate: '2026-12-28',
    }),
    true,
  );
  assert.equal(
    hasForwarderTrackingReady({
      tracking: {
        trackingNumber: 'DHL-9910',
        shippedDate: '2026-12-22T09:00:00.000Z',
        estimatedDeliveryDate: '2026-12-29T10:00:00.000Z',
      },
    }),
    true,
  );
});

test('hasForwarderTrackingReady respects optional date flags', () => {
  assert.equal(
    hasForwarderTrackingReady(
      {receipt: {trackingNumber: 'DHL-9910', shippedDate: '', estimatedDeliveryDate: ''}},
      {requireShippedDate: false, requireDeliveryDate: false},
    ),
    true,
  );
});

test('computeDelayOverrun formats exact French warning when actual exceeds planned', () => {
  const ok = computeDelayOverrun(10, 10);
  assert.equal(ok.exceeded, false);
  assert.equal(ok.overByDays, 0);
  assert.equal(ok.message, '');

  const over1 = computeDelayOverrun(11, 10);
  assert.equal(over1.exceeded, true);
  assert.equal(over1.overByDays, 1);
  assert.equal(
    over1.message,
    'Attention : le délai prévu est de 10 jours. Vous avez dépassé ce délai de 1 jour.',
  );

  const over3 = computeDelayOverrun(9, 6);
  assert.equal(over3.exceeded, true);
  assert.equal(over3.overByDays, 3);
  assert.equal(
    over3.message,
    'Attention : le délai prévu est de 6 jours. Vous avez dépassé ce délai de 3 jours.',
  );

  const zeroPlanned = computeDelayOverrun(5, 0);
  assert.equal(zeroPlanned.exceeded, false);
});
