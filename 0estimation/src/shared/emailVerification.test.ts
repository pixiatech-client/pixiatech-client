import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmailVerificationUrl,
  buildProvisionalPortalUrl,
  getEmailVerificationFeedback,
  isPlausibleEmail,
  isValidHexToken,
  normalizeVerificationEmail,
} from './emailVerification';

test('normalizeVerificationEmail trims and lowercases', () => {
  assert.equal(normalizeVerificationEmail('  Client.Test@Gmail.COM  '), 'client.test@gmail.com');
  assert.equal(normalizeVerificationEmail(null), '');
});

test('isPlausibleEmail validates realistic addresses', () => {
  assert.equal(isPlausibleEmail('ayanhil@gmail.com'), true);
  assert.equal(isPlausibleEmail('  contact@maison-etoile.fr '), true);
  assert.equal(isPlausibleEmail('invalid'), false);
  assert.equal(isPlausibleEmail('a@b'), false);
  assert.equal(isPlausibleEmail('a@b.c'), false);
  assert.equal(isPlausibleEmail(''), false);
});

test('isValidHexToken requires 64 hex chars', () => {
  assert.equal(isValidHexToken('a'.repeat(64)), true);
  assert.equal(isValidHexToken('0123456789abcdef'.repeat(4)), true);
  assert.equal(isValidHexToken('short'), false);
  assert.equal(isValidHexToken('z'.repeat(64)), false);
});

test('buildEmailVerificationUrl and buildProvisionalPortalUrl build clean URLs', () => {
  assert.equal(
    buildEmailVerificationUrl('https://pixiatech.fr/', 'abc123'),
    'https://pixiatech.fr/api/client/verify-email?token=abc123',
  );
  assert.equal(
    buildProvisionalPortalUrl('https://pixiatech.fr/', 'pxt_999', 'EST-2026-0172'),
    'https://pixiatech.fr/?acces=pxt_999&dossier=EST-2026-0172',
  );
});

test('getEmailVerificationFeedback reports each state accurately', () => {
  const manual = getEmailVerificationFeedback({
    emailVerified: false,
    deliveryMode: 'manual_link',
    customerCreated: true,
  });
  assert.equal(manual?.tone, 'amber');
  assert.match(manual?.title ?? '', /Espace provisoire créé/);

  const sent = getEmailVerificationFeedback({
    emailVerified: false,
    deliveryMode: 'email',
    customerCreated: false,
  });
  assert.equal(sent?.tone, 'sky');
  assert.match(sent?.title ?? '', /Espace existant réutilisé/);

  const autoVerified = getEmailVerificationFeedback({
    emailVerified: true,
    verifiedAutomatically: true,
    customerCreated: true,
  });
  assert.equal(autoVerified?.tone, 'emerald');
  assert.match(autoVerified?.title ?? '', /automatiquement/);

  const already = getEmailVerificationFeedback({
    emailVerified: true,
    deliveryMode: 'already_verified',
    email: 'jean@atelier.fr',
  });
  assert.equal(already?.tone, 'emerald');
  assert.match(already?.title ?? '', /déjà vérifié/);
});
