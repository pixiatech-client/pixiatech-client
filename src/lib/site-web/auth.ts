import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getFirebaseAdmin } from '@/lib/firebase-admin';

export async function requireAdmin(
  request: NextRequest
): Promise<{ uid: string } | NextResponse> {
  const sessionCookie =
    request.cookies.get('session')?.value || request.cookies.get('__session')?.value;

  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  // Toujours exiger un cookie de session ou un Bearer token valide (aucun bypass en dev)
  if (!sessionCookie && !bearerToken) {
    return NextResponse.json(
      { success: false, message: 'Non authentifié', error: 'Non authentifié' },
      { status: 401 }
    );
  }

  try {
    const { adminAuth, adminDb } = getFirebaseAdmin();
    let uid = '';

    if (bearerToken) {
      try {
        const decodedToken = await adminAuth.verifyIdToken(bearerToken);
        uid = decodedToken.uid;
      } catch {
        // Fallback vers sessionCookie si le bearer token a expiré
      }
    }

    if (!uid && sessionCookie) {
      const decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
      uid = decoded.uid;
    }

    if (!uid) {
      return NextResponse.json(
        { success: false, message: 'Session invalide ou expirée', error: 'Session invalide' },
        { status: 401 }
      );
    }

    const userDoc = await adminDb.collection('users').doc(uid).get();
    const role = userDoc.exists ? userDoc.data()?.role : null;
    const isAllowed = userDoc.exists && (role === 'admin' || role === 'super_admin');

    if (!isAllowed) {
      return NextResponse.json(
        { success: false, message: 'Non autorisé', error: 'Non autorisé' },
        { status: 403 }
      );
    }
    return { uid };
  } catch (err: unknown) {
    console.error('[siteWeb requireAdmin] Error:', err);
    return NextResponse.json(
      {
        success: false,
        message: "Erreur d'authentification",
        error: (err as Error).message,
      },
      { status: 401 }
    );
  }
}
