import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PAYMENT_PROOF_BYTES,
  extractDataUrlByteSize,
  formatProofFileSize,
  isImageProofMime,
  isValidProofDataUrl,
  sanitizeProofFileName,
  validatePaymentProofMeta,
} from './paymentProof';

test('formatProofFileSize formats KB and MB in French', () => {
  assert.equal(formatProofFileSize(1536), '2 Ko');
  assert.equal(formatProofFileSize(1.8 * 1024 * 1024), '1,8 Mo');
});

test('validatePaymentProofMeta accepts valid image/pdf and rejects oversized or invalid MIME', () => {
  assert.deepEqual(
    validatePaymentProofMeta({mimeType: 'image/jpeg', sizeBytes: 120_000}),
    {ok: true},
  );
  assert.deepEqual(
    validatePaymentProofMeta({mimeType: 'application/pdf', sizeBytes: 500_000}),
    {ok: true},
  );
  const badMime = validatePaymentProofMeta({mimeType: 'text/html', sizeBytes: 100});
  assert.equal(badMime.ok, false);
  const tooBig = validatePaymentProofMeta({
    mimeType: 'image/png',
    sizeBytes: MAX_PAYMENT_PROOF_BYTES + 1,
  });
  assert.equal(tooBig.ok, false);
});

test('isValidProofDataUrl, isImageProofMime, sanitizeProofFileName and extractDataUrlByteSize', () => {
  const sample = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(isValidProofDataUrl(sample), true);
  assert.equal(isValidProofDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isImageProofMime('image/webp'), true);
  assert.equal(isImageProofMime('application/pdf'), false);
  assert.equal(sanitizeProofFileName('../../bon/paiement:1.jpg'), '.._.._bon_paiement_1.jpg');
  assert.ok(extractDataUrlByteSize(sample) >= 7);
});
