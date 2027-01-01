import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
  buildFrenchAdminHistoryNote,
  formatPartnerCurrency,
  formatPartnerDate,
  getPartnerDictionary,
  getPartnerNotificationPayload,
  normalizePartnerLanguage,
  translatePartnerStatusLabel,
  translatePartnerTabLabel,
} from './partnerI18n';

test('normalizePartnerLanguage maps zh-HANS / zh-CN and en-GB cleanly', () => {
  assert.equal(normalizePartnerLanguage('zh-HANS'), 'zh');
  assert.equal(normalizePartnerLanguage('zh-CN'), 'zh');
  assert.equal(normalizePartnerLanguage('en-GB'), 'en');
  assert.equal(normalizePartnerLanguage('en-US'), 'en');
  assert.equal(normalizePartnerLanguage('fr'), 'fr');
  assert.equal(normalizePartnerLanguage(undefined), 'fr');
});

test('per-account defaults match NovaLED -> Chinese and US/EU English partner accounts', () => {
  assert.equal(DEFAULT_PARTNER_ACCOUNT_LANGUAGES['sup-novaled'], 'zh');
  assert.equal(DEFAULT_PARTNER_ACCOUNT_LANGUAGES['sup-euroscreen'], 'en');
  assert.equal(DEFAULT_PARTNER_ACCOUNT_LANGUAGES['sup-lumipro'], 'fr');
});

test('tabs, statuses, notifications, emails, and SMS preserve order references verbatim', () => {
  assert.equal(translatePartnerTabLabel('a_preparer', 'en'), 'To prepare');
  assert.equal(translatePartnerTabLabel('a_preparer', 'zh'), '待备货');
  assert.equal(translatePartnerStatusLabel('Livrée à l’entrepôt', 'en'), 'Delivered to warehouse');
  assert.equal(translatePartnerStatusLabel('Livrée à l’entrepôt', 'zh'), '已送达仓库');

  const zhPayload = getPartnerNotificationPayload('assigned', 'zh', {ref: 'CMD-2026-0165'});
  assert.match(zhPayload.title, /CMD-2026-0165/);
  assert.match(zhPayload.sms, /CMD-2026-0165/);
  assert.match(zhPayload.emailBody, /CMD-2026-0165/);
  assert.match(zhPayload.title, /新订单已分配/);

  const enPayload = getPartnerNotificationPayload('pickup', 'en', {ref: 'CMD-2026-0165'});
  assert.match(enPayload.title, /CMD-2026-0165/);
  assert.match(enPayload.title, /Pickup confirmed/);
});

test('locale formatting adapts dates and currency per language while dictionary is complete', () => {
  const frDate = formatPartnerDate('2026-12-24', 'fr');
  const enDate = formatPartnerDate('2026-12-24', 'en');
  const zhDate = formatPartnerDate('2026-12-24', 'zh');
  assert.notEqual(frDate, zhDate);
  assert.ok(enDate.includes('2026'));

  assert.ok(formatPartnerCurrency(1234.5, 'fr').includes('€'));
  assert.ok(formatPartnerCurrency(1234.5, 'en').includes('€'));
  assert.ok(formatPartnerCurrency(1234.5, 'zh').includes('€'));

  assert.equal(getPartnerDictionary('zh').save, '保存');
  assert.equal(getPartnerDictionary('en').save, 'Save');
});

test('admin history entries always stay in French', () => {
  const note = buildFrenchAdminHistoryNote('delivered_warehouse', {
    actor: 'NovaLED Factory',
    ref: 'CMD-2026-0165',
  });
  assert.equal(
    note,
    'Livraison confirmée à l’entrepôt PixiaTech par NovaLED Factory (CMD-2026-0165).',
  );
});
