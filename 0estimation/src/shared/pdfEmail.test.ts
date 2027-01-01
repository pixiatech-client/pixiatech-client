import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMailtoHref,
  formatAttachmentSize,
  isValidPdfRecipientEmail,
  sanitizeEmailMessage,
  sanitizeEmailSubject,
  sanitizePdfFileName,
  validatePdfBase64Payload,
} from './pdfEmail';

const SAMPLE_PDF_BASE64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'utf8').toString(
  'base64',
);

test('sanitizePdfFileName strips traversal, accents, and enforces .pdf extension', () => {
  assert.equal(sanitizePdfFileName('../../secret/Devis été 2026.PDF'), 'secret-Devis-ete-2026.pdf');
  assert.equal(sanitizePdfFileName('PixiaTech_EST-2026-0172'), 'PixiaTech_EST-2026-0172.pdf');
  assert.equal(sanitizePdfFileName('   '), 'PixiaTech-Document.pdf');
});

test('sanitizeEmailSubject prevents CRLF header injection', () => {
  assert.equal(
    sanitizeEmailSubject('Devis EST-2026-0172\r\nBcc: evil@example.com'),
    'Devis EST-2026-0172 Bcc: evil@example.com',
  );
  assert.equal(sanitizeEmailSubject(''), 'Votre document PixiaTech');
});

test('sanitizeEmailMessage normalizes newlines and removes control chars', () => {
  assert.equal(sanitizeEmailMessage('Bonjour\r\n\u0000Test\rLigne 3'), 'Bonjour\nTest\nLigne 3');
});

test('validatePdfBase64Payload accepts valid PDF bytes and rejects spoofed or oversized payloads', () => {
  const valid = validatePdfBase64Payload(`data:application/pdf;base64,${SAMPLE_PDF_BASE64}`);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.ok(valid.byteLength > 10);
  }

  const fake = validatePdfBase64Payload(Buffer.from('not a pdf at all', 'utf8').toString('base64'));
  assert.equal(fake.ok, false);

  const badB64 = validatePdfBase64Payload('***invalid***');
  assert.equal(badB64.ok, false);

  const tooBig = validatePdfBase64Payload(SAMPLE_PDF_BASE64, 8);
  assert.equal(tooBig.ok, false);
});

test('isValidPdfRecipientEmail rejects malformed and CRLF addresses', () => {
  assert.equal(isValidPdfRecipientEmail('client@entreprise.fr'), true);
  assert.equal(isValidPdfRecipientEmail('bad-email'), false);
  assert.equal(isValidPdfRecipientEmail('a@b.fr\r\nBcc:x@y.fr'), false);
});

test('buildMailtoHref returns encoded mailto URI only for valid recipients', () => {
  const href = buildMailtoHref({
    to: 'Jean.Dupont@Atelier.fr',
    subject: 'Devis EST-2026-0172',
    body: 'Bonjour,\nVoici votre devis.',
  });
  assert.ok(href && href.startsWith('mailto:jean.dupont%40atelier.fr?'));
  assert.ok(href!.includes('subject=Devis%20EST-2026-0172'));
  assert.ok(href!.includes('body=Bonjour%2C%0AVoici%20votre%20devis.'));
  assert.equal(buildMailtoHref({to: 'invalid', subject: 'Hi', body: 'Hello'}), null);
});

test('formatAttachmentSize formats French units cleanly', () => {
  assert.equal(formatAttachmentSize(512), '512 o');
  assert.equal(formatAttachmentSize(42 * 1024), '42 Ko');
  assert.equal(formatAttachmentSize(1.5 * 1024 * 1024), '1,5 Mo');
});
