import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guards';
import {
  createOrderOperation,
  handleEstimationRouteError,
  resolveEstimationRole,
} from '@/lib/estimation-new/server/order-service';

export async function POST(req: NextRequest) {
  try {
    const user = await requireSession();
    const role = await resolveEstimationRole(user);
    const body = await req.json().catch(() => ({}));
    const result = await createOrderOperation(user, role, body);
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    return handleEstimationRouteError(error);
  }
}
