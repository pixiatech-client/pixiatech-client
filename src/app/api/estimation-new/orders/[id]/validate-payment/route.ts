import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guards';
import {
  handleEstimationRouteError,
  resolveEstimationRole,
  validateOrderPaymentOperation,
} from '@/lib/estimation-new/server/order-service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireSession();
    const role = await resolveEstimationRole(user);
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const rawHost = fwdHost || req.headers.get('host') || '';
    const cleanHost = rawHost.startsWith('0.0.0.0') ? rawHost.replace('0.0.0.0', 'localhost') : rawHost;
    const proto =
      req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
      (cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1') ? 'http' : 'https');
    const origin = cleanHost ? `${proto}://${cleanHost}` : undefined;
    const result = await validateOrderPaymentOperation(user, role, decodeURIComponent(id), body, origin);
    return NextResponse.json(result);
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
