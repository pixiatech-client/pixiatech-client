import { getStorage } from 'firebase-admin/storage';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  sanitizeProofFileName,
  type PaymentProofAttachment,
} from '@/lib/estimation-new/shared/paymentProof';

export async function normalizeAndPersistPaymentProof(
  orderId: string,
  rawProof: unknown
): Promise<PaymentProofAttachment | undefined> {
  if (!rawProof || typeof rawProof !== 'object') return undefined;
  const p = rawProof as Record<string, unknown>;
  const rawUrl = String(p.dataUrl || p.url || '').trim();
  if (!rawUrl) return undefined;

  const nowIso = new Date().toISOString();
  const fileName = sanitizeProofFileName(p.fileName);
  const mimeType = String(p.mimeType || 'image/jpeg').trim().toLowerCase();
  const uploadedAt = typeof p.uploadedAt === 'string' && p.uploadedAt ? p.uploadedAt : nowIso;
  let sizeBytes = typeof p.sizeBytes === 'number' && Number.isFinite(p.sizeBytes) ? p.sizeBytes : 0;

  if (rawUrl.startsWith('https://')) {
    return { dataUrl: rawUrl, fileName, mimeType, sizeBytes, uploadedAt };
  }

  const match = /^data:([^;]+);base64,(.+)$/i.exec(rawUrl);
  if (!match) return undefined;

  const detectedMime = match[1].toLowerCase();
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length === 0) return undefined;
  sizeBytes = sizeBytes || buf.length;

  try {
    const { app } = getFirebaseAdmin();
    const safeOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const objectPath = `estimation-new/payment-proofs/${safeOrderId}/${Date.now()}-${fileName}`;
    const file = getStorage(app).bucket().file(objectPath);
    await file.save(buf, {
      contentType: detectedMime || mimeType,
      resumable: false,
    });
    await file.makePublic();
    return {
      dataUrl: file.publicUrl(),
      fileName,
      mimeType: detectedMime || mimeType,
      sizeBytes,
      uploadedAt,
    };
  } catch (err) {
    // Fallback to inline dataUrl only if small enough for Firestore array element
    if (rawUrl.length <= 220_000) {
      return {
        dataUrl: rawUrl,
        fileName,
        mimeType: detectedMime || mimeType,
        sizeBytes,
        uploadedAt,
      };
    }
    throw new Error(
      err instanceof Error
        ? `Téléversement du justificatif impossible : ${err.message}`
        : 'Téléversement du justificatif impossible.'
    );
  }
}

export function collectOrderProofUrls(order: Record<string, any> | null | undefined): Set<string> {
  const urls = new Set<string>();
  if (!order || typeof order !== 'object') return urls;
  const topUrl = String(
    order?.paymentDeclarationProof?.dataUrl || order?.paymentDeclarationProof?.url || ''
  ).trim();
  if (topUrl.startsWith('https://')) urls.add(topUrl);
  if (Array.isArray(order.paymentRequests)) {
    for (const r of order.paymentRequests) {
      const u = String(r?.declaredProof?.dataUrl || r?.declaredProof?.url || '').trim();
      if (u.startsWith('https://')) urls.add(u);
    }
  }
  return urls;
}

export function extractStorageObjectPathFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'storage.googleapis.com') {
      // Format: https://storage.googleapis.com/<bucket>/<objectPath>
      const parts = parsed.pathname.replace(/^\/+/, '').split('/');
      if (parts.length >= 2) {
        const objectPath = decodeURIComponent(parts.slice(1).join('/'));
        if (objectPath.startsWith('estimation-new/payment-proofs/')) {
          return objectPath;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function deletePaymentProofsFromStorage(urls: string[]): Promise<number> {
  const paths = new Set<string>();
  for (const url of urls) {
    const p = extractStorageObjectPathFromUrl(url);
    if (p) paths.add(p);
  }
  if (paths.size === 0) return 0;

  let deleted = 0;
  try {
    const { app } = getFirebaseAdmin();
    const bucket = getStorage(app).bucket();
    await Promise.all(
      Array.from(paths).map(async (objectPath) => {
        try {
          await bucket.file(objectPath).delete({ ignoreNotFound: true });
          deleted += 1;
        } catch {
          // Non-blocking cleanup
        }
      })
    );
  } catch {
    // Non-blocking cleanup
  }
  return deleted;
}
