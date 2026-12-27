import type {
  MarginRiskEvaluationResult,
  MarginRiskLevel,
  MarginRiskSettings,
  RiskOrderInput,
} from '@/lib/estimation-new/shared/margins';
import {getActiveSessionToken} from './permissionsApi';

function authHeaders(includeJson = false): Record<string, string> {
  const token = getActiveSessionToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (includeJson) headers['Content-Type'] = 'application/json';
  return headers;
}

export async function checkOrderRiskOnServer(
  payload: RiskOrderInput & {orderId?: string},
): Promise<MarginRiskEvaluationResult | null> {
  const token = getActiveSessionToken();
  if (!token) return null;
  const res = await fetch('/api/estimation-new/risk-check', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as MarginRiskEvaluationResult | null;
  if (!data || !data.overallRisk) return null;
  return data;
}

export async function fetchServerMarginSettings(): Promise<MarginRiskSettings | null> {
  const token = getActiveSessionToken();
  if (!token) return null;
  const res = await fetch('/api/estimation-new/margin-settings', {
    method: 'GET',
    headers: authHeaders(false),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as {settings?: MarginRiskSettings};
  return data.settings ?? null;
}

export async function saveServerMarginSettings(
  settings: MarginRiskSettings,
): Promise<MarginRiskSettings> {
  const res = await fetch('/api/estimation-new/margin-settings', {
    method: 'PUT',
    headers: authHeaders(true),
    body: JSON.stringify(settings),
  });
  const data = (await res.json().catch(() => ({}))) as {
    settings?: MarginRiskSettings;
    error?: string;
  };
  if (!res.ok || !data.settings) {
    throw new Error(data.error || 'Impossible d’enregistrer les seuils de marge.');
  }
  return data.settings;
}

export async function requestServerRiskApproval(
  orderId: string,
  payload: {
    area: 'acompte' | 'remise' | 'les_deux';
    riskLevel: MarginRiskLevel;
    note?: string;
    depositMode?: 'percent' | 'amount';
    depositValue?: number;
  },
): Promise<boolean> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/risk-approval/request`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(payload),
  });
  return res.ok;
}

export async function decideServerRiskApproval(
  orderId: string,
  payload: {decision: 'approved' | 'rejected'; comment?: string},
): Promise<boolean> {
  const res = await fetch(`/api/estimation-new/orders/${encodeURIComponent(orderId)}/risk-approval/decide`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(payload),
  });
  return res.ok;
}
