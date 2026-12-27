import type {Estimation} from '@/lib/estimation-new/types/estimation';
import {getActiveSessionToken} from './permissionsApi';

function authHeaders(): Record<string, string> {
  const token = getActiveSessionToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? {Authorization: `Bearer ${token}`} : {}),
  };
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {error?: unknown};
    if (typeof data?.error === 'string' && data.error.trim()) return data.error.trim();
  } catch {
    // ignore non-JSON errors
  }
  return fallback;
}

export async function fetchTrackingPresets(): Promise<string[] | null> {
  try {
    const res = await fetch('/api/estimation-new/tracking-presets', {headers: authHeaders()});
    if (!res.ok) return null;
    const data = (await res.json()) as {presets?: unknown};
    return Array.isArray(data.presets)
      ? data.presets.filter((x): x is string => typeof x === 'string')
      : null;
  } catch {
    return null;
  }
}

export async function saveTrackingPresets(presets: string[]): Promise<string[]> {
  const res = await fetch('/api/estimation-new/tracking-presets', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({presets}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Impossible d’enregistrer les raccourcis.'));
  const data = (await res.json()) as {presets?: string[]};
  return Array.isArray(data.presets) ? data.presets : presets;
}

export async function checkRentalAvailability(input: {
  excludeOrderId: string;
  productRefs: string[];
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}): Promise<{available: boolean; conflictOrderNumber?: string; reason?: string}> {
  const res = await fetch('/api/estimation-new/rentals/check-availability', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    return {
      available: false,
      reason: await parseError(res, 'Vérification de disponibilité impossible.'),
    };
  }
  return (await res.json()) as {available: boolean; conflictOrderNumber?: string; reason?: string};
}

export async function sendRentalExtensionAction(input: {
  orderId: string;
  action:
    | 'request'
    | 'approve'
    | 'reject'
    | 'mark_paid'
    | 'validate_payment'
    | 'refuse_payment'
    | 'revalidate_manual';
  extensionId?: string;
  requestedEndDate?: string;
  requestedEndTime?: string;
  extraDays?: number;
  extraAmountHT?: number;
  extraAmountTTC?: number;
  adminNote?: string;
}): Promise<Estimation> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(input.orderId)}/rental-extension`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Impossible de traiter la prolongation.'));
  const data = (await res.json()) as {order: Estimation};
  return data.order;
}
