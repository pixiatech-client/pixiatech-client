/**
 * Pure validation & formatting helpers for client payment proof uploads (image or PDF).
 * Shared between the AnimatedProofUpload component and server.ts declare-payment route.
 */

export const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_PAYMENT_PROOF_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

export interface PaymentProofAttachment {
  dataUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export function formatProofFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '1 Ko';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

export function isImageProofMime(mimeType: string): boolean {
  return mimeType.trim().toLowerCase().startsWith('image/');
}

export function validatePaymentProofMeta(input: {
  mimeType: string;
  sizeBytes: number;
}): {ok: true} | {ok: false; error: string} {
  const mime = input.mimeType.trim().toLowerCase();
  if (!ALLOWED_PAYMENT_PROOF_MIMES.has(mime)) {
    return {
      ok: false,
      error: 'Format non pris en charge. Utilisez une photo (PNG, JPG, WebP) ou un PDF.',
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return {ok: false, error: 'Le fichier sélectionné est vide.'};
  }
  if (input.sizeBytes > MAX_PAYMENT_PROOF_BYTES) {
    return {
      ok: false,
      error: 'Le fichier dépasse la taille maximale autorisée (5 Mo).',
    };
  }
  return {ok: true};
}

export function isValidProofDataUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  const match = /^data:([a-z0-9/+.-]+);base64,[a-z0-9+/=\s]+$/i.exec(trimmed);
  if (!match) return false;
  return ALLOWED_PAYMENT_PROOF_MIMES.has(match[1].toLowerCase());
}

export function sanitizeProofFileName(raw: unknown): string {
  if (typeof raw !== 'string') return 'justificatif-paiement';
  const clean = raw
    .replace(/[/\\:*?"<>|\x00-\x1f]/g, '_')
    .trim()
    .slice(0, 120);
  return clean || 'justificatif-paiement';
}

export function extractDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}
