import type {EmailVerificationDeliveryMode} from '@/lib/estimation-new/shared/emailVerification';
import type {Customer} from '@/lib/estimation-new/types/estimation';
import {getActiveSessionToken} from './permissionsApi';

function buildHeaders(includeJson = false): HeadersInit {
  const token = getActiveSessionToken();
  return {
    ...(includeJson ? {'Content-Type': 'application/json'} : {}),
    ...(token ? {Authorization: `Bearer ${token}`} : {}),
  };
}

export interface SendVerificationLinkPayload {
  email: string;
  name?: string;
  company?: string;
  phone?: string;
  address?: string;
  billingAddress?: string;
  sameBillingAsShipping?: boolean;
  validityDays?: number;
  estimationId?: string;
  estimationNumber?: string;
}

export interface SendVerificationLinkResponse {
  ok: true;
  customer: Customer;
  customerCreated: boolean;
  alreadyVerified: boolean;
  emailSent: boolean;
  deliveryMode: EmailVerificationDeliveryMode;
  verificationUrl?: string;
  portalUrl?: string;
  expiresAt?: string;
}

export async function sendClientEmailVerificationLink(
  payload: SendVerificationLinkPayload,
): Promise<SendVerificationLinkResponse> {
  const res = await fetch('/api/estimation-new/customers/send-verification-link', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<SendVerificationLinkResponse> & {
    error?: string;
  };
  if (!res.ok || !data.ok || !data.customer) {
    throw new Error(data.error || 'Impossible de générer le lien de vérification.');
  }
  return data as SendVerificationLinkResponse;
}

export interface CustomerVerificationStatusResponse {
  found: boolean;
  customerId?: string;
  emailVerified: boolean;
  emailVerifiedAt?: string;
  accessStatus?: Customer['accessStatus'];
  provisionalToken?: string;
  portalUrl?: string;
}

export async function fetchCustomerVerificationStatus(params: {
  customerId?: string;
  email?: string;
}): Promise<CustomerVerificationStatusResponse> {
  const search = new URLSearchParams();
  if (params.customerId) search.set('customerId', params.customerId);
  if (params.email) search.set('email', params.email);
  const res = await fetch(`/api/estimation-new/customers/verification-status?${search.toString()}`, {
    method: 'GET',
    headers: buildHeaders(false),
  });
  if (!res.ok) {
    throw new Error('Impossible de vérifier le statut e-mail.');
  }
  return (await res.json()) as CustomerVerificationStatusResponse;
}

export async function fetchCustomerByAccessToken(
  accessToken: string,
): Promise<Customer | null> {
  const clean = accessToken.trim();
  if (!clean) return null;
  const res = await fetch(`/api/estimation-new/client/by-access-token?token=${encodeURIComponent(clean)}`, {
    method: 'GET',
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as {customer?: Customer};
  return data.customer ?? null;
}
