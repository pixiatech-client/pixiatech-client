import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { encrypt, decrypt } from '@/lib/auth';
import { getFirebaseAdmin } from '@/lib/firebase-admin';

export const ASSISTANCE_COOKIE_NAME = 'pixia_assistance_session';

export type AssistanceTargetType = 'admin' | 'fournisseur' | 'commercial' | 'client';

export interface AssistanceSessionInfo {
  assistanceId: string;
  adminUid: string;
  adminName: string;
  targetId: string;
  targetType: AssistanceTargetType;
  targetName: string;
  targetEmail: string;
  startedAt: string;
}

/**
 * Verifies that the caller holds a valid, approved admin `session` cookie.
 * Never trusts the assistance cookie alone.
 */
async function verifyCallerIsApprovedAdmin(sessionCookieValue: string | undefined): Promise<{
  uid: string;
  displayName: string;
} | null> {
  if (!sessionCookieValue) return null;
  try {
    const { adminAuth, adminDb } = getFirebaseAdmin();
    if (!adminAuth || !adminDb) return null;
    const decoded = await adminAuth.verifySessionCookie(sessionCookieValue, true);
    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    if (!userDoc.exists) return null;
    const data = userDoc.data() || {};
    if (data.role !== 'admin' || data.status !== 'approved') return null;
    return {
      uid: decoded.uid,
      displayName: data.displayName || data.email || 'Admin',
    };
  } catch {
    return null;
  }
}

async function resolveVerifiedAssistance(
  assistanceCookie: string | undefined,
  adminSessionCookie: string | undefined
): Promise<AssistanceSessionInfo | null> {
  if (!assistanceCookie || !adminSessionCookie) return null;

  const admin = await verifyCallerIsApprovedAdmin(adminSessionCookie);
  if (!admin) return null;

  try {
    const payload = await decrypt(assistanceCookie);
    if (
      !payload ||
      typeof payload.assistanceId !== 'string' ||
      payload.adminUid !== admin.uid ||
      typeof payload.targetId !== 'string' ||
      !['admin', 'fournisseur', 'commercial', 'client'].includes(payload.targetType)
    ) {
      return null;
    }

    const { adminDb } = getFirebaseAdmin();
    if (!adminDb) return null;
    const snap = await adminDb.collection('assistance_sessions').doc(payload.assistanceId).get();
    if (!snap.exists) return null;
    const data = snap.data() || {};
    if (!data.active || data.adminUid !== admin.uid) return null;

    const startedAt =
      typeof data.startedAt?.toDate === 'function'
        ? data.startedAt.toDate().toISOString()
        : new Date().toISOString();

    return {
      assistanceId: payload.assistanceId,
      adminUid: admin.uid,
      adminName: admin.displayName,
      targetId: payload.targetId,
      targetType: payload.targetType as AssistanceTargetType,
      targetName: payload.targetName || data.targetName || payload.targetId,
      targetEmail: payload.targetEmail || data.targetEmail || '',
      startedAt,
    };
  } catch {
    return null;
  }
}

/** Server Action / RSC helper using `cookies()`. */
export async function getActiveAssistanceSession(): Promise<AssistanceSessionInfo | null> {
  const cookieStore = await cookies();
  return resolveVerifiedAssistance(
    cookieStore.get(ASSISTANCE_COOKIE_NAME)?.value,
    cookieStore.get('session')?.value
  );
}

/** Route Handler helper using `NextRequest`. */
export async function getActiveAssistanceFromRequest(
  req: NextRequest
): Promise<AssistanceSessionInfo | null> {
  return resolveVerifiedAssistance(
    req.cookies.get(ASSISTANCE_COOKIE_NAME)?.value,
    req.cookies.get('session')?.value
  );
}

export async function signAssistanceToken(info: Omit<AssistanceSessionInfo, 'startedAt'>): Promise<string> {
  return encrypt(info, '4h');
}
