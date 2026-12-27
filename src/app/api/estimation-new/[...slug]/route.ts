import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireSession, type AuthUser } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  isTransitaireRole,
  sanitizeOrderForTransitaire,
} from '@/lib/estimation-new/transitaire-service';
import { createDefaultChecklistTemplates } from '@/lib/estimation-new/shared/checklist';

const SETTINGS_COLLECTION = 'estimation_new_settings';
const CALLS_COLLECTION = 'estimation_new_calls';
const AUDIT_COLLECTION = 'estimation_new_audit';
const DEVICES_COLLECTION = 'estimation_new_devices';

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function resolveEffectiveRole(user: AuthUser): Promise<'admin' | 'commercial' | 'fournisseur' | 'transitaire'> {
  if (user.role === 'admin') return 'admin';
  if (user.role === 'commercial') return 'commercial';
  if (user.role === 'fournisseur') return 'fournisseur';
  if (await isTransitaireRole(user.role)) return 'transitaire';

  const { adminDb } = getFirebaseAdmin();
  if (adminDb && user.role) {
    const roleDoc = await adminDb.collection('roles').doc(user.role).get();
    const tmpl = roleDoc.data()?.roleTemplate;
    if (tmpl === 'admin' || tmpl === 'commercial' || tmpl === 'fournisseur' || tmpl === 'transitaire') {
      return tmpl;
    }
  }
  throw new AuthError('Access denied. Insufficient role.', 403);
}

async function getSettingsDoc(docId: string, fallback: any = {}) {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return fallback;
  const snap = await adminDb.collection(SETTINGS_COLLECTION).doc(docId).get();
  return snap.exists ? snap.data() : fallback;
}

async function saveSettingsDoc(docId: string, data: Record<string, any>) {
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) throw new AuthError('Service unavailable.', 503);
  await adminDb
    .collection(SETTINGS_COLLECTION)
    .doc(docId)
    .set({ ...data, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

function sanitizeOrderForSupplier(id: string, raw: Record<string, any>) {
  const copy: Record<string, any> = { ...raw, id };
  delete copy.margin;
  delete copy.marginPercent;
  delete copy.salePriceHT;
  delete copy.totalClient;
  delete copy.totalQuote;
  return copy;
}

async function handleRequest(
  req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  try {
    const user = await requireSession();
    if (user.status !== 'approved') {
      return jsonError('Account not approved.', 403);
    }

    const role = await resolveEffectiveRole(user);
    const { slug } = await context.params;
    const path = (slug || []).join('/');
    const method = req.method.toUpperCase();
    const { adminDb, FieldValue } = getFirebaseAdmin();
    if (!adminDb) return jsonError('Service unavailable.', 503);

    // Block all destructive test/reset endpoints
    if (
      path === 'orders/reset' ||
      path.startsWith('orders/test-rentals/') ||
      path === 'translation/reset'
    ) {
      return jsonError('Opération désactivée sur la base connectée.', 403);
    }

    // 0. Session switch (uses existing Next.js session cookie; only admin can simulate another view)
    if (path === 'session/switch' && method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const requestedRole = typeof body?.role === 'string' ? body.role : role;
      if (role !== 'admin' && requestedRole !== role) {
        return jsonError('Accès refusé : vous ne pouvez pas changer de rôle.', 403);
      }
      return NextResponse.json({
        ok: true,
        token: 'cookie-session',
        actualRole: role,
        simulatedRole: role === 'admin' ? requestedRole : role,
        uid: user.uid,
      });
    }

    // 0b. Checklist templates (Questions à poser)
    if (path === 'settings/checklist-templates') {
      if (method === 'GET') {
        const data = await getSettingsDoc('checklist_templates', {});
        return NextResponse.json({
          templates: data?.templates ?? createDefaultChecklistTemplates(),
          canEdit: role === 'admin',
        });
      }
      if (method === 'POST') {
        if (role !== 'admin') {
          return jsonError('Seul l’administrateur peut modifier les questions.', 403);
        }
        const body = await req.json().catch(() => ({}));
        await saveSettingsDoc('checklist_templates', { templates: body?.templates ?? null });
        return NextResponse.json({
          templates: body?.templates ?? null,
          canEdit: true,
        });
      }
    }

    // 1. Reference data (read-only from users collection)
    if (path === 'reference' && method === 'GET') {
      const usersSnap = await adminDb
        .collection('users')
        .where('status', '==', 'approved')
        .get();
      const suppliers: Array<{ id: string; name: string; city: string }> = [];
      const forwarders: Array<{ id: string; name: string; city: string }> = [];
      usersSnap.docs.forEach((d) => {
        const u = d.data() || {};
        if (u.role === 'fournisseur') {
          suppliers.push({
            id: d.id,
            name: String(u.displayName || u.email || d.id),
            city: String(u.city || ''),
          });
        } else if (u.role === 'transitaire') {
          forwarders.push({
            id: d.id,
            name: String(u.displayName || u.email || d.id),
            city: String(u.city || ''),
          });
        }
      });
      return NextResponse.json({ suppliers, forwarders, clients: [] });
    }

    // 2. Orders list & sync
    if (path === 'orders' && method === 'GET') {
      const col = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION);
      let snap;
      if (role === 'transitaire') {
        snap = await col.where('forwarderId', '==', user.uid).limit(100).get();
        return NextResponse.json({
          orders: snap.docs.map((d) => sanitizeOrderForTransitaire(d.id, d.data() || {})),
        });
      }
      if (role === 'fournisseur') {
        snap = await col.where('supplierId', '==', user.uid).limit(100).get();
        return NextResponse.json({
          orders: snap.docs.map((d) => sanitizeOrderForSupplier(d.id, d.data() || {})),
        });
      }
      snap = await col.limit(200).get();
      return NextResponse.json({
        orders: snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })),
      });
    }

    if (path === 'orders/sync' && (method === 'POST' || method === 'PUT')) {
      if (role === 'transitaire') {
        return jsonError('Accès refusé : le transitaire ne peut pas synchroniser les commandes.', 403);
      }
      const body = await req.json().catch(() => ({}));
      const orders = Array.isArray(body?.orders) ? body.orders : [];
      const batch = adminDb.batch();
      for (const order of orders) {
        if (!order?.id) continue;
        const ref = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(String(order.id));
        if (role === 'fournisseur') {
          // Fournisseur can only update its own assigned orders & supplier fields
          const existing = await ref.get();
          if (!existing.exists || existing.data()?.supplierId !== user.uid) continue;
          batch.set(
            ref,
            {
              supplierReadyForDelivery: Boolean(order.supplierReadyForDelivery),
              supplierStatus: order.supplierStatus ?? null,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        } else {
          batch.set(
            ref,
            { ...order, updatedAt: FieldValue.serverTimestamp() },
            { merge: true }
          );
        }
      }
      await batch.commit();
      return NextResponse.json({ ok: true });
    }

    // 3. Order history
    const historyMatch = path.match(/^orders\/([^/]+)\/history$/);
    if (historyMatch && method === 'GET') {
      const orderId = decodeURIComponent(historyMatch[1]);
      const orderSnap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
      if (!orderSnap.exists) return NextResponse.json({ reference: orderId, history: [] });
      const data = orderSnap.data() || {};
      if (role === 'transitaire' && data.forwarderId !== user.uid) {
        return jsonError('Accès refusé.', 403);
      }
      if (role === 'fournisseur' && data.supplierId !== user.uid) {
        return jsonError('Accès refusé.', 403);
      }
      const auditSnap = await adminDb
        .collection(AUDIT_COLLECTION)
        .where('orderId', '==', orderId)
        .limit(50)
        .get();
      return NextResponse.json({
        reference: data.reference || orderId,
        history: auditSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    }

    // 4. Settings (permissions, general, arrival-issue, email-templates, margin-settings, tracking-presets)
    if (
      path === 'settings/permissions' ||
      path === 'permissions/defaults' ||
      path === 'settings/general' ||
      path === 'settings/arrival-issue' ||
      path === 'settings/email-templates' ||
      path === 'margin-settings' ||
      path === 'tracking-presets' ||
      path === 'partners/languages'
    ) {
      const docKey = path.replace(/\//g, '_');
      if (method === 'GET') {
        if (role === 'transitaire' && (path === 'margin-settings' || path === 'settings/arrival-issue')) {
          return jsonError('Accès refusé.', 403);
        }
        const data = await getSettingsDoc(docKey, {});
        return NextResponse.json(data);
      }
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        if (role !== 'admin') {
          return jsonError('Seul l’administrateur peut modifier ces paramètres.', 403);
        }
        const body = await req.json().catch(() => ({}));
        await saveSettingsDoc(docKey, body);
        return NextResponse.json({ ok: true, ...body });
      }
    }

    // 5. Calls
    if (path === 'calls') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      if (method === 'GET') {
        const snap = await adminDb.collection(CALLS_COLLECTION).limit(100).get();
        return NextResponse.json({ calls: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
      }
      if (method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const docRef = await adminDb.collection(CALLS_COLLECTION).add({
          ...body,
          createdBy: user.uid,
          createdAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ ok: true, id: docRef.id });
      }
    }

    // 6. Devices / Notifications
    if (path === 'devices') {
      if (method === 'GET') {
        const snap = await adminDb
          .collection(DEVICES_COLLECTION)
          .where('userId', '==', user.uid)
          .get();
        return NextResponse.json({ devices: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
      }
      if (method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const docRef = await adminDb.collection(DEVICES_COLLECTION).add({
          ...body,
          userId: user.uid,
          createdAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ ok: true, id: docRef.id });
      }
    }

    // 7. Translation config (disabled)
    if (path.startsWith('translation/')) {
      return NextResponse.json({ configured: false, availableLanguages: [], supplierPreferences: {} });
    }

    // 8. Risk check / availability / customers sync (non-destructive)
    if (path === 'risk-check' && method === 'POST') {
      return NextResponse.json({ level: 'ok', warnings: [] });
    }
    if (path === 'rentals/check-availability' && method === 'POST') {
      return NextResponse.json({ available: true, conflicts: [] });
    }
    if (path === 'customers/sync' && method === 'POST') {
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return jsonError(error.message, error.status);
    }
    return jsonError(error?.message || 'Erreur serveur.', 500);
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  return handleRequest(req, context);
}
export async function POST(req: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  return handleRequest(req, context);
}
export async function PUT(req: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  return handleRequest(req, context);
}
export async function PATCH(req: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  return handleRequest(req, context);
}
export async function DELETE(req: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  return handleRequest(req, context);
}
