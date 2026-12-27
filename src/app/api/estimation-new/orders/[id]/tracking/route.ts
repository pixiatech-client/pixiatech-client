import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guards';
import {
  handleEstimationRouteError,
  resolveEstimationRole,
  updateForwarderTrackingOperation,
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
    const result = await updateForwarderTrackingOperation(user, role, decodeURIComponent(id), body);
    return NextResponse.json(result);
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
