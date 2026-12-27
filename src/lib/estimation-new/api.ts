import type {
  GeneralSettings,
  HistoryEntry,
  OrderFilters,
  OrdersApiResponse,
  OrderStatus,
  PermissionMatrix,
  RedactedOrder,
  ReferenceData,
  Role,
} from './types';

export interface SessionContext {
  role: Role;
  actorId?: string;
}

function buildHeaders(session: SessionContext): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-user-role': session.role,
  };
  if (session.actorId) {
    headers['x-actor-id'] = session.actorId;
  }
  return headers;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) ?? `Erreur serveur (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function fetchReference(): Promise<ReferenceData> {
  const res = await fetch('/api/estimation-new/reference');
  return parseJsonOrThrow<ReferenceData>(res);
}

export async function fetchOrders(
  session: SessionContext,
  filters: OrderFilters,
): Promise<OrdersApiResponse> {
  const params = new URLSearchParams();
  if (filters.stage && filters.stage !== 'toutes') params.set('stage', filters.stage);
  if (filters.subStatus) params.set('subStatus', filters.subStatus);
  if (filters.payment) params.set('payment', filters.payment);
  if (filters.issue) params.set('issue', 'true');
  if (filters.balanceDue) params.set('balanceDue', 'true');
  if (filters.search) params.set('search', filters.search);
  const qs = params.toString();
  const res = await fetch(`/api/orders${qs ? `?${qs}` : ''}`, {
    headers: buildHeaders(session),
  });
  return parseJsonOrThrow<OrdersApiResponse>(res);
}

export async function fetchOrderHistory(
  session: SessionContext,
  orderId: string,
): Promise<{ reference: string; history: HistoryEntry[] }> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/history`, {
    headers: buildHeaders(session),
  });
  return parseJsonOrThrow<{ reference: string; history: HistoryEntry[] }>(res);
}

export async function fetchGlobalPermissions(
  session: SessionContext,
): Promise<PermissionMatrix> {
  const res = await fetch('/api/estimation-new/settings/permissions', {
    headers: buildHeaders(session),
  });
  const data = await parseJsonOrThrow<{ permissions: PermissionMatrix }>(res);
  return data.permissions;
}

export async function saveGlobalPermissions(
  session: SessionContext,
  permissions: PermissionMatrix,
): Promise<PermissionMatrix> {
  const res = await fetch('/api/estimation-new/settings/permissions', {
    method: 'PUT',
    headers: buildHeaders(session),
    body: JSON.stringify({ permissions }),
  });
  const data = await parseJsonOrThrow<{ permissions: PermissionMatrix }>(res);
  return data.permissions;
}

export async function fetchGeneralSettings(
  session: SessionContext,
): Promise<GeneralSettings> {
  const res = await fetch('/api/estimation-new/settings/general', {
    headers: buildHeaders(session),
  });
  const data = await parseJsonOrThrow<{ settings: GeneralSettings }>(res);
  return data.settings;
}

export async function saveGeneralSettings(
  session: SessionContext,
  payload: Pick<GeneralSettings, 'companyName' | 'warehouseLabel' | 'defaultTvaRate'>,
): Promise<GeneralSettings> {
  const res = await fetch('/api/estimation-new/settings/general', {
    method: 'PUT',
    headers: buildHeaders(session),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ settings: GeneralSettings }>(res);
  return data.settings;
}

export async function transmitOrder(
  session: SessionContext,
  orderId: string,
  payload: {
    supplierId: string;
    forwarderId: string;
    supplierInstructions: string;
    deliveryNotes: string;
    plannedPickupDate: string;
    plannedDeliveryDate: string;
    useException: boolean;
    permissionException: PermissionMatrix | null;
  },
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/transmit`, {
    method: 'POST',
    headers: buildHeaders(session),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}

export async function updateOrderStatus(
  session: SessionContext,
  orderId: string,
  status: OrderStatus,
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'POST',
    headers: buildHeaders(session),
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}

export async function confirmWarehouseReceipt(
  session: SessionContext,
  orderId: string,
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/receive`, {
    method: 'POST',
    headers: buildHeaders(session),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}

export async function updateOrderPayment(
  session: SessionContext,
  orderId: string,
  action: 'confirm_deposit' | 'confirm_balance' | 'revoke_balance' | 'refund',
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment`, {
    method: 'POST',
    headers: buildHeaders(session),
    body: JSON.stringify({ action }),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}

export async function launchClientDelivery(
  session: SessionContext,
  orderId: string,
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/launch-delivery`, {
    method: 'POST',
    headers: buildHeaders(session),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}

export async function saveOrderPermissionException(
  session: SessionContext,
  orderId: string,
  enabled: boolean,
  permissionException: PermissionMatrix | null,
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/exception`, {
    method: 'PATCH',
    headers: buildHeaders(session),
    body: JSON.stringify({ enabled, permissionException }),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}

export async function toggleOrderIssue(
  session: SessionContext,
  orderId: string,
  issueFlag: boolean,
  issueReason?: string,
): Promise<RedactedOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/issue`, {
    method: 'PATCH',
    headers: buildHeaders(session),
    body: JSON.stringify({ issueFlag, issueReason }),
  });
  const data = await parseJsonOrThrow<{ order: RedactedOrder }>(res);
  return data.order;
}
