import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { getClientSessionCustomerId } from '@/lib/client-session';

export async function POST(req: NextRequest) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const rawPassword = typeof body?.password === 'string' ? body.password : body?.newPassword;
    if (typeof rawPassword !== 'string' || rawPassword.length < 8) {
      return NextResponse.json(
        { error: 'Le mot de passe doit contenir au moins 8 caractères.' },
        { status: 400 }
      );
    }

    const { adminDb } = getFirebaseAdmin();
    const customerRef = adminDb.collection('customers').doc(customerId);
    const customerSnap = await customerRef.get();
    if (!customerSnap.exists) {
      return NextResponse.json({ error: 'Compte introuvable.' }, { status: 404 });
    }

    const data = customerSnap.data() || {};
    if (data.passwordHash) {
      return NextResponse.json(
        { error: 'Un mot de passe est déjà défini. Utilisez la modification de mot de passe.' },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const nowIso = new Date().toISOString();
    await customerRef.set(
      {
        passwordHash,
        updatedAtIso: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[SetPassword] Error:', err);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
