import {
  type CallLogEntry,
  type CreateCallPayload,
} from '@/lib/estimation-new/shared/calls';
import {getActiveSessionToken} from './permissionsApi';

async function getAuthHeaders(includeJson = false): Promise<Record<string, string>> {
  const token = getActiveSessionToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (includeJson) headers['Content-Type'] = 'application/json';
  return headers;
}

export async function fetchServerCalls(params?: {
  customerId?: string;
  orderId?: string;
  limit?: number;
}): Promise<CallLogEntry[] | null> {
  const search = new URLSearchParams();
  if (params?.customerId) search.set('customerId', params.customerId);
  if (params?.orderId) search.set('orderId', params.orderId);
  if (params?.limit) search.set('limit', String(params.limit));
  const qs = search.toString();
  const res = await fetch(`/api/estimation-new/calls${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    headers: await getAuthHeaders(false),
  });
  if (res.status === 403 || res.status === 401) return null;
  if (!res.ok) {
    throw new Error('Impossible de charger l’historique des appels.');
  }
  const data = (await res.json()) as {calls?: CallLogEntry[]};
  return Array.isArray(data.calls) ? data.calls : [];
}

export async function createServerCall(payload: CreateCallPayload): Promise<CallLogEntry> {
  const res = await fetch('/api/estimation-new/calls', {
    method: 'POST',
    headers: await getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {call?: CallLogEntry; error?: string};
  if (!res.ok || !data.call) {
    throw new Error(data.error || 'Impossible d’enregistrer cet appel.');
  }
  return data.call;
}

export async function addServerCallCorrection(
  callId: string,
  text: string,
): Promise<CallLogEntry> {
  const res = await fetch(`/api/estimation-new/calls/${encodeURIComponent(callId)}/corrections`, {
    method: 'POST',
    headers: await getAuthHeaders(true),
    body: JSON.stringify({text}),
  });
  const data = (await res.json().catch(() => ({}))) as {call?: CallLogEntry; error?: string};
  if (!res.ok || !data.call) {
    throw new Error(data.error || 'Impossible d’ajouter la note de correction.');
  }
  return data.call;
}

export async function deleteServerOrderPermanent(orderId: string): Promise<void> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(false),
  });
  if (!res.ok && res.status !== 404) {
    const data = (await res.json().catch(() => ({}))) as {error?: string};
    throw new Error(data.error || 'Impossible de supprimer définitivement ce dossier.');
  }
}

export async function deleteServerOrdersPermanentBulk(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const res = await fetch('/api/estimation-new/orders/delete-permanent-bulk', {
    method: 'POST',
    headers: await getAuthHeaders(true),
    body: JSON.stringify({ids}),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {error?: string};
    throw new Error(data.error || 'Impossible de supprimer définitivement ces dossiers.');
  }
}
