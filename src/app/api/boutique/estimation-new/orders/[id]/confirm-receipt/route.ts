import { NextRequest, NextResponse } from 'next/server';
import { getClientSessionCustomerId } from '@/lib/client-session';
import {
  clientConfirmReceiptOperation,
  handleEstimationRouteError,
} from '@/lib/estimation-new/server/order-service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const result = await clientConfirmReceiptOperation(customerId, decodeURIComponent(id), body);
    return NextResponse.json(result);
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
