import {getActiveSessionToken} from './permissionsApi';

export interface SendPdfEmailPayload {
  orderId?: string;
  dossierNumber?: string;
  to: string;
  subject: string;
  message: string;
  fileName: string;
  pdfBase64: string;
}

export type SendPdfEmailResult =
  | {
      ok: true;
      deliveryMode: 'email';
      sentTo: string;
      fileName: string;
      byteLength: number;
      sentAt: string;
    }
  | {
      ok: false;
      code: 'MAILER_NOT_CONFIGURED' | 'ERROR';
      error: string;
    };

export async function sendEstimationPdfByEmail(
  payload: SendPdfEmailPayload,
): Promise<SendPdfEmailResult> {
  const token = getActiveSessionToken();
  const res = await fetch('/api/estimation-new/orders/send-pdf-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? {Authorization: `Bearer ${token}`} : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    deliveryMode?: 'email';
    sentTo?: string;
    fileName?: string;
    byteLength?: number;
    sentAt?: string;
    code?: string;
    error?: string;
  };

  if (res.ok && data.ok) {
    return {
      ok: true,
      deliveryMode: 'email',
      sentTo: data.sentTo || payload.to,
      fileName: data.fileName || payload.fileName,
      byteLength: typeof data.byteLength === 'number' ? data.byteLength : 0,
      sentAt: data.sentAt || new Date().toISOString(),
    };
  }

  if (res.status === 503 && data.code === 'MAILER_NOT_CONFIGURED') {
    return {
      ok: false,
      code: 'MAILER_NOT_CONFIGURED',
      error:
        data.error ||
        'L’envoi automatique n’est pas encore configuré sur ce serveur. Téléchargez le PDF et utilisez votre messagerie.',
    };
  }

  return {
    ok: false,
    code: 'ERROR',
    error: data.error || 'Impossible d’envoyer le PDF par e-mail.',
  };
}
