import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canMarkRentalReturned,
  canRoleSeeRentalEndAlert,
  classifyRentalAlertUrgency,
  computeRentalAlertSummary,
  formatClockOffsetLabel,
  formatRentalAlertCountdown,
  getLocalTomorrowYmd,
  getLocalYmd,
  getRentalEndTimestampMs,
  getSimulatedNowMs,
  isTestRental,
  matchesRentalEndFilter,
  type RentalAlertOrderLike,
} from './rentalAlerts';

function makeRental(
  id: string,
  endDate: string,
  endTime: string,
  overrides: Partial<RentalAlertOrderLike> = {},
): RentalAlertOrderLike {
  return {
    id,
    number: `LOC-${id}`,
    mode: 'location',
    status: 'loue',
    assignedSalesName: 'Camille Laurent',
    rentalPeriod: {
      startDate: '2026-12-20',
      startTime: '09:00',
      endDate,
      endTime,
    },
    ...overrides,
  };
}

// Local reference time: 2026-12-23 14:30:00
const NOW = new Date(2026, 11, 23, 14, 30, 0, 0).getTime();
const TODAY = getLocalYmd(NOW);
const TOMORROW = getLocalTomorrowYmd(NOW);

test('getRentalEndTimestampMs parses local date and time safely', () => {
  const ms = getRentalEndTimestampMs({endDate: '2026-12-23', endTime: '10:15'});
  assert.equal(ms, new Date(2026, 11, 23, 10, 15, 0, 0).getTime());
  assert.equal(getRentalEndTimestampMs({endDate: 'invalid', endTime: '10:00'}), null);
  assert.equal(getRentalEndTimestampMs(undefined), null);
});

test('classifyRentalAlertUrgency handles overdue, today, tomorrow, future, and non-loue', () => {
  assert.equal(
    classifyRentalAlertUrgency(makeRental('1', '2026-12-22', '18:00'), NOW)?.urgency,
    'overdue',
  );
  assert.equal(
    classifyRentalAlertUrgency(makeRental('2', TODAY, '10:00'), NOW)?.urgency,
    'overdue',
  );
  assert.equal(
    classifyRentalAlertUrgency(makeRental('3', TODAY, '20:00'), NOW)?.urgency,
    'today',
  );
  assert.equal(
    classifyRentalAlertUrgency(makeRental('4', TOMORROW, '09:00'), NOW)?.urgency,
    'tomorrow',
  );
  assert.equal(classifyRentalAlertUrgency(makeRental('5', '2026-12-25', '09:00'), NOW), null);
  assert.equal(
    classifyRentalAlertUrgency(makeRental('6', TODAY, '16:00', {status: 'termine'}), NOW),
    null,
  );
  assert.equal(
    classifyRentalAlertUrgency(makeRental('7', TODAY, '16:00', {mode: 'vente'}), NOW),
    null,
  );
});

test('computeRentalAlertSummary keeps the oldest overdue rental first until manually closed', () => {
  const list = [
    makeRental('22h', TODAY, '22:00'),
    makeRental('10h', TODAY, '10:00'), // past NOW (14:30) -> overdue, stays #1!
    makeRental('20h', TODAY, '20:00'),
    makeRental('tomorrow', TOMORROW, '18:00'),
    makeRental('future', '2026-12-28', '18:00'),
    makeRental('done', '2026-12-21', '09:00', {status: 'termine'}),
  ];

  const summary1 = computeRentalAlertSummary(list, NOW);
  assert.equal(summary1.visible, true);
  assert.equal(summary1.primary?.estimation.id, '10h');
  assert.equal(summary1.isOverdue, true);
  assert.equal(summary1.badgeCount, 3); // 10h (overdue), 20h, 22h

  // Once 10h is marked Terminé, alert switches to 20h (not overdue, orange)
  const afterClose10h = list.map((item) =>
    item.id === '10h' ? {...item, status: 'termine'} : item,
  );
  const summary2 = computeRentalAlertSummary(afterClose10h, NOW);
  assert.equal(summary2.visible, true);
  assert.equal(summary2.primary?.estimation.id, '20h');
  assert.equal(summary2.isOverdue, false);
  assert.equal(summary2.badgeCount, 2);

  // Once 20h and 22h are closed, button stays visible starting the day before (tomorrow)
  const onlyTomorrow = afterClose10h.map((item) =>
    item.id === '20h' || item.id === '22h' ? {...item, status: 'termine'} : item,
  );
  const summary3 = computeRentalAlertSummary(onlyTomorrow, NOW);
  assert.equal(summary3.visible, true);
  assert.equal(summary3.primary?.estimation.id, 'tomorrow');
  assert.equal(summary3.isOverdue, false);
  assert.equal(summary3.badgeCount, 1);

  // Once tomorrow is also closed, button disappears completely
  const allClosed = onlyTomorrow.map((item) =>
    item.id === 'tomorrow' ? {...item, status: 'termine'} : item,
  );
  const summary4 = computeRentalAlertSummary(allClosed, NOW);
  assert.equal(summary4.visible, false);
  assert.equal(summary4.primary, null);
  assert.equal(summary4.badgeCount, 0);
});

test('formatRentalAlertCountdown formats live countdowns and overdue state', () => {
  const twoHours14 = NOW + (2 * 60 + 14) * 60 * 1000;
  assert.equal(formatRentalAlertCountdown(twoHours14, NOW).text, '2 h 14');
  assert.equal(formatRentalAlertCountdown(twoHours14, NOW).isOverdue, false);

  const fourteenMins = NOW + (14 * 60 + 8) * 1000;
  assert.equal(formatRentalAlertCountdown(fourteenMins, NOW).text, '14 min 08');

  const twentyFiveHours = NOW + 25 * 3600 * 1000;
  assert.equal(formatRentalAlertCountdown(twentyFiveHours, NOW).text, '1 j 01 h');

  const past = NOW - 10 * 60 * 1000;
  assert.equal(formatRentalAlertCountdown(past, NOW).text, 'En retard');
  assert.equal(formatRentalAlertCountdown(past, NOW).isOverdue, true);
});

test('matchesRentalEndFilter shows overdue + today, and tomorrow only when empty', () => {
  const yesterday = makeRental('y', '2026-12-22', '18:00');
  const today = makeRental('t', TODAY, '20:00');
  const tomorrow = makeRental('tm', TOMORROW, '18:00');
  const later = makeRental('l', '2026-12-27', '18:00');

  assert.equal(matchesRentalEndFilter(yesterday, NOW, false), true);
  assert.equal(matchesRentalEndFilter(today, NOW, false), true);
  assert.equal(matchesRentalEndFilter(tomorrow, NOW, false), false);
  assert.equal(matchesRentalEndFilter(tomorrow, NOW, true), true);
  assert.equal(matchesRentalEndFilter(later, NOW, true), false);
});

test('role and ownership permissions for alert visibility and Matériel récupéré', () => {
  assert.equal(canRoleSeeRentalEndAlert('admin'), true);
  assert.equal(canRoleSeeRentalEndAlert('commercial'), true);
  assert.equal(canRoleSeeRentalEndAlert('fournisseur'), false);
  assert.equal(canRoleSeeRentalEndAlert('transitaire'), false);
  assert.equal(canRoleSeeRentalEndAlert('entrepot'), false);
  assert.equal(canRoleSeeRentalEndAlert('client'), false);

  const thomasRental = makeRental('t', TODAY, '20:00', {assignedSalesName: 'Thomas Mercier'});
  assert.equal(canMarkRentalReturned(thomasRental, 'admin', 'Camille Laurent'), true);
  assert.equal(canMarkRentalReturned(thomasRental, 'commercial', 'Thomas Mercier'), true);
  assert.equal(canMarkRentalReturned(thomasRental, 'commercial', 'Inès Carpentier'), false);
  assert.equal(canMarkRentalReturned(thomasRental, 'client', 'Thomas Mercier'), false);
  assert.equal(
    canMarkRentalReturned({...thomasRental, status: 'termine'}, 'admin', 'Camille Laurent'),
    false,
  );
});

test('endAtIso, isTestRental, and clock offset helpers', () => {
  const exactIso = new Date(NOW + 120_000).toISOString();
  assert.equal(
    getRentalEndTimestampMs({endDate: TODAY, endTime: '00:00', endAtIso: exactIso}),
    Date.parse(exactIso),
  );
  assert.equal(isTestRental({orderNumber: 'CMD-LOC-TEST-001', number: 'LOC-001'}), true);
  assert.equal(isTestRental({orderNumber: 'CMD-LOC-0205', number: 'LOC-TEST-002'}), true);
  assert.equal(isTestRental({isTestData: true, orderNumber: 'CMD-LOC-999'}), true);
  assert.equal(isTestRental({orderNumber: 'CMD-LOC-0205', number: 'LOC-2026-0205'}), false);

  assert.equal(getSimulatedNowMs(NOW, 0), NOW);
  assert.equal(getSimulatedNowMs(NOW, 3_600_000), NOW + 3_600_000);
  assert.equal(formatClockOffsetLabel(0), 'Heure réelle');
  assert.equal(formatClockOffsetLabel(3_600_000), '+1 h');
  assert.equal(formatClockOffsetLabel(24 * 3_600_000), '+1 j');
  assert.equal(formatClockOffsetLabel(30 * 3_600_000), '+1 j 6 h');
});

