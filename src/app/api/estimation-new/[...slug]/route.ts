import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireSession, type AuthUser } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  isTransitaireRole,
} from '@/lib/estimation-new/transitaire-service';
import { createDefaultChecklistTemplates } from '@/lib/estimation-new/shared/checklist';
import {
  deduplicateRecords,
  mapLegacyRecordToEstimation,
  mapProductToCatalog,
  sanitizeCatalogProductForRole,
  sanitizeRecordForPartner,
} from '@/lib/estimation-new/real-data-adapter';
import { isOrderVisibleToCommercial } from '@/lib/estimation-new/shared/orderRules';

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

    // 1. Reference data (strictly read-only from users, products, and customers collections)
    if (path === 'reference' && method === 'GET') {
      const [usersSnap, productsSnap, customersSnap] = await Promise.all([
        adminDb.collection('users').where('status', '==', 'approved').get(),
        adminDb.collection('products').limit(200).get(),
        role === 'admin' || role === 'commercial'
          ? adminDb.collection('customers').limit(300).get()
          : Promise.resolve(null),
      ]);

      const suppliers: Array<{ id: string; name: string; city: string; email?: string }> = [];
      const forwarders: Array<{ id: string; name: string; city: string; email?: string }> = [];

      usersSnap.docs.forEach((d) => {
        const u = d.data() || {};
        if (u.role === 'fournisseur') {
          suppliers.push({
            id: d.id,
            name: String(u.displayName || u.email || d.id),
            city: String(u.city || ''),
            ...(role === 'admin' || role === 'commercial' ? { email: String(u.email || '') } : {}),
          });
        } else if (u.role === 'transitaire') {
          forwarders.push({
            id: d.id,
            name: String(u.displayName || u.email || d.id),
            city: String(u.city || ''),
            ...(role === 'admin' || role === 'commercial' ? { email: String(u.email || '') } : {}),
          });
        }
      });

      const products = productsSnap.docs
        .filter((d) => !d.data()?.isHidden)
        .map((d) => sanitizeCatalogProductForRole(mapProductToCatalog(d.id, d.data() || {}), role));

      const isInternalCommercialOrAdmin = role === 'admin' || role === 'commercial';

      const clients =
        customersSnap && isInternalCommercialOrAdmin
          ? customersSnap.docs.map((d) => {
              const c = d.data() || {};
              return {
                id: d.id,
                name: String(c.displayName || c.name || c.companyName || c.email || d.id),
                email: String(c.email || ''),
                company: String(c.companyName || ''),
                phone: String(c.phone || ''),
                city: String(c.city || ''),
              };
            })
          : [];

      return NextResponse.json({
        suppliers: isInternalCommercialOrAdmin ? suppliers : [],
        forwarders: isInternalCommercialOrAdmin ? forwarders : [],
        products,
        clients,
      });
    }

    // 2. Orders list (read-only across estimation_new_orders + quotes + sale_orders + rental_orders)
    if (path === 'orders' && method === 'GET') {
      const newCol = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION);

      if (role === 'transitaire') {
        const snap = await newCol.where('forwarderId', '==', user.uid).limit(100).get();
        const records = snap.docs
          .filter((d) => Boolean(d.data()?.forwarderId) && d.data()?.forwarderId === user.uid)
          .map((d) =>
            sanitizeRecordForPartner(
              { id: d.id, sourceCollection: ESTIMATION_NEW_ORDERS_COLLECTION, ...(d.data() || {}) },
              'transitaire'
            )
          );
        return NextResponse.json({ orders: records });
      }

      if (role === 'fournisseur') {
        const [newSnap, quotesSnap] = await Promise.all([
          newCol.where('supplierId', '==', user.uid).limit(100).get(),
          adminDb.collection('quotes').where('supplierId', '==', user.uid).limit(100).get(),
        ]);
        const combined = deduplicateRecords([
          ...newSnap.docs.map((d) => ({
            id: d.id,
            sourceCollection: ESTIMATION_NEW_ORDERS_COLLECTION,
            ...(d.data() || {}),
          })),
          ...quotesSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
        ]).filter((r) => Boolean(r.supplierId) && r.supplierId === user.uid);
        return NextResponse.json({
          orders: combined.map((r) => sanitizeRecordForPartner(r, 'fournisseur')),
        });
      }

      // Admin & Commercial: read all real collections in read-only mode
      const [newSnap, quotesSnap, saleSnap, rentalSnap] = await Promise.all([
        newCol.limit(200).get(),
        adminDb.collection('quotes').limit(200).get(),
        adminDb.collection('sale_orders').limit(200).get(),
        adminDb.collection('rental_orders').limit(200).get(),
      ]);

      const combined = deduplicateRecords([
        ...newSnap.docs.map((d) => ({
          id: d.id,
          sourceCollection: ESTIMATION_NEW_ORDERS_COLLECTION,
          ...(d.data() || {}),
        })),
        ...saleSnap.docs.map((d) => mapLegacyRecordToEstimation('sale_orders', d.id, d.data() || {})),
        ...rentalSnap.docs.map((d) => mapLegacyRecordToEstimation('rental_orders', d.id, d.data() || {})),
        ...quotesSnap.docs.map((d) => mapLegacyRecordToEstimation('quotes', d.id, d.data() || {})),
      ])
        .filter((r) => {
          if (role !== 'commercial') return true;
          return (
            (typeof r.assignedSalesUid === 'string' && r.assignedSalesUid === user.uid) ||
            isOrderVisibleToCommercial(r, user.displayName)
          );
        })
        .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

      return NextResponse.json({ orders: combined });
    }

    if (path === 'orders/sync' && (method === 'POST' || method === 'PUT')) {
      return NextResponse.json(
        {
          error:
            'Endpoint /orders/sync désactivé : utilisez les opérations unitaires /api/estimation-new/orders/*.',
          code: 'SYNC_DEPRECATED',
        },
        { status: 410 }
      );
    }

    // 3. Global audit log (admin only) & Order history
    if (path === 'audit' && method === 'GET') {
      if (role !== 'admin') {
        return jsonError('Accès refusé : journal d’audit réservé à l’administrateur.', 403);
      }
      const limitParam = Number(req.nextUrl.searchParams.get('limit') || 200);
      const safeLimit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(500, Math.floor(limitParam)) : 200;
      const auditSnap = await adminDb.collection(AUDIT_COLLECTION).limit(safeLimit).get();
      return NextResponse.json({
        logs: auditSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    }

    if (path === 'orders/counts' && method === 'GET') {
      const newCol = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION);
      if (role === 'transitaire') {
        const snap = await newCol.where('forwarderId', '==', user.uid).limit(100).get();
        const docs = snap.docs.map((d) => d.data() || {});
        return NextResponse.json({
          role: 'transitaire',
          a_recuperer: docs.filter((d) => d.supplierReadyForDelivery === true && !d.forwarderStatus).length,
          en_cours: docs.filter((d) => d.forwarderStatus === 'en_cours').length,
          livre_entrepot: docs.filter((d) => d.forwarderStatus === 'livre_entrepot').length,
          archive: docs.filter((d) => d.status === 'archive').length,
          total: docs.length,
        });
      }
      if (role === 'fournisseur') {
        const snap = await newCol.where('supplierId', '==', user.uid).limit(100).get();
        const docs = snap.docs.map((d) => d.data() || {});
        return NextResponse.json({
          role: 'fournisseur',
          a_preparer: docs.filter((d) => !d.supplierReadyForDelivery && d.status !== 'archive').length,
          prete: docs.filter((d) => d.supplierReadyForDelivery === true && d.status !== 'archive').length,
          archive: docs.filter((d) => d.status === 'archive').length,
          total: docs.length,
        });
      }
      const snap = await newCol.limit(200).get();
      return NextResponse.json({ role, total: snap.size });
    }

    const historyMatch = path.match(/^orders\/([^/]+)\/history$/);
    if (historyMatch && method === 'GET') {
      const orderId = decodeURIComponent(historyMatch[1]);
      const orderSnap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
      if (!orderSnap.exists) return NextResponse.json({ reference: orderId, history: [] });
      const data = orderSnap.data() || {};
      if (role === 'transitaire' && (!data.forwarderId || data.forwarderId !== user.uid)) {
        return jsonError('Accès refusé.', 403);
      }
      if (role === 'fournisseur' && (!data.supplierId || data.supplierId !== user.uid)) {
        return jsonError('Accès refusé.', 403);
      }
      if (
        role === 'commercial' &&
        data.assignedSalesUid !== user.uid &&
        !isOrderVisibleToCommercial(data, user.displayName)
      ) {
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
