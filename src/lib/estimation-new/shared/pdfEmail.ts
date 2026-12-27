/**
 * Pure validation, sanitization, and mailto helpers for sending PDF documents by email.
 * Shared between server.ts and client components, and unit-tested with node:test.
 */

export const MAX_PDF_EMAIL_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_EMAIL_SUBJECT_CHARS = 180;
export const MAX_PDF_EMAIL_MESSAGE_CHARS = 4000;

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizePdfRecipientEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isValidPdfRecipientEmail(raw: unknown): boolean {
  const email = normalizePdfRecipientEmail(raw);
  if (!email || email.length > 254) return false;
  if (/[\r\n]/.test(email)) return false;
  return SIMPLE_EMAIL_RE.test(email);
}

/** Strips CRLF / control characters to prevent email header injection. */
export function sanitizeEmailSubject(raw: unknown, fallback = 'Votre document PixiaTech'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, MAX_PDF_EMAIL_SUBJECT_CHARS);
  return cleaned || fallback;
}

export function sanitizeEmailMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_PDF_EMAIL_MESSAGE_CHARS);
}

/** Produces a safe basename ending in .pdf with no path separators or control characters. */
export function sanitizePdfFileName(raw: unknown, fallback = 'PixiaTech-Document.pdf'): string {
  if (typeof raw !== 'string') return fallback;
  const base = raw
    .replace(/[\\/]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  if (!base) return fallback;
  const withoutExt = base.toLowerCase().endsWith('.pdf') ? base.slice(0, -4) : base;
  const trimmed = withoutExt.replace(/^[-.]+|[-.]+$/g, '').slice(0, 96);
  return trimmed ? `${trimmed}.pdf` : fallback;
}

export type PdfBase64Validation =
  | {ok: true; cleanBase64: string; byteLength: number}
  | {ok: false; error: string};

function decodeFirstBytes(cleanBase64: string, count: number): Uint8Array {
  const neededChars = Math.ceil(count / 3) * 4;
  const slice = cleanBase64.slice(0, neededChars);
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(slice, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(slice);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Validates that a base64 string decodes to a non-empty PDF payload ("%PDF-")
 * within the configured size cap.
 */
export function validatePdfBase64Payload(
  raw: unknown,
  maxBytes: number = MAX_PDF_EMAIL_ATTACHMENT_BYTES,
): PdfBase64Validation {
  if (typeof raw !== 'string') {
    return {ok: false, error: 'Pièce jointe PDF manquante.'};
  }
  const withoutPrefix = raw.trim().replace(/^data:application\/pdf(?:;[^,]*)?,/i, '');
  const cleanBase64 = withoutPrefix.replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length < 12) {
    return {ok: false, error: 'Le fichier PDF généré est vide.'};
  }
  if (cleanBase64.length % 4 !== 0 || !BASE64_RE.test(cleanBase64)) {
    return {ok: false, error: 'Encodage PDF invalide.'};
  }
  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((cleanBase64.length * 3) / 4) - padding;
  if (byteLength <= 0) {
    return {ok: false, error: 'Le fichier PDF généré est vide.'};
  }
  if (byteLength > maxBytes) {
    return {
      ok: false,
      error: `Le PDF dépasse la taille maximale autorisée (${formatAttachmentSize(maxBytes)}).`,
    };
  }
  const head = decodeFirstBytes(cleanBase64, 5);
  // "%PDF-" = 0x25 0x50 0x44 0x46 0x2D
  if (
    head.length < 5 ||
    head[0] !== 0x25 ||
    head[1] !== 0x50 ||
    head[2] !== 0x44 ||
    head[3] !== 0x46 ||
    head[4] !== 0x2d
  ) {
    return {ok: false, error: 'Le contenu fourni n’est pas un document PDF valide.'};
  }
  return {ok: true, cleanBase64, byteLength};
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Ko';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1).replace('.', ',')} Mo`;
}

export function buildMailtoHref(input: {to: string; subject: string; body: string}): string | null {
  const email = normalizePdfRecipientEmail(input.to);
  if (!isValidPdfRecipientEmail(email)) return null;
  const subject = sanitizeEmailSubject(input.subject, '');
  const body = sanitizeEmailMessage(input.body);
  const params: string[] = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${encodeURIComponent(email)}${params.length > 0 ? `?${params.join('&')}` : ''}`;
}
