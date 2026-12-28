import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { encrypt } from '@/lib/auth';
import { AuthError, requireSession, type AuthUser } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  isTransitaireRole,
} from '@/lib/estimation-new/transitaire-service';
import { createDefaultChecklistTemplates } from '@/lib/estimation-new/shared/checklist';
import {
  EMAIL_TEMPLATE_MAP,
  normalizeEmailTemplatesConfig,
  renderEmailTemplateText,
  resolveEmailTemplate,
} from '@/lib/estimation-new/shared/emailTemplates';
import {
  deduplicateRecords,
  mapLegacyRecordToEstimation,
  mapProductToCatalog,
  sanitizeCatalogProductForRole,
  sanitizeRecordForPartner,
} from '@/lib/estimation-new/real-data-adapter';
import { isOrderVisibleToCommercial } from '@/lib/estimation-new/shared/orderRules';
import { assertServerPaymentAllowsTransition } from '@/lib/estimation-new/server/order-service';
import {
  assertCommercialCanAccessOrder,
  mutateOrderTransactionally,
} from '@/lib/estimation-new/server/order-transaction-engine';
import {
  ensureCustomersForOrders,
  ensureOrderMaterializedForMutation,
  resolveCustomerAccessStatus,
} from '@/lib/estimation-new/server/customer-attachment-service';
import { getSmtpConfig } from '@/lib/site-web/firestore';
import { getTransporter } from '@/lib/site-web/transport';

const SETTINGS_COLLECTION = 'estimation_new_settings';
const CALLS_COLLECTION = 'estimation_new_calls';
const AUDIT_COLLECTION = 'estimation_new_audit';
const DEVICES_COLLECTION = 'estimation_new_devices';

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function resolvePublicOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = fwdHost || req.headers.get('host') || '';
  if (host) {
    const cleanHost = host.startsWith('0.0.0.0') ? host.replace('0.0.0.0', 'localhost') : host;
    const isLocal = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1');
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || (isLocal ? 'http' : 'https');
    return `${proto}://${cleanHost}`;
  }
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl && !envUrl.includes('0.0.0.0')) return envUrl.replace(/\/+$/, '');
  return 'http://localhost:3000';
}

function buildEmailHtmlFromTemplate(bodyText: string, ctaUrl: string, ctaLabel: string): string {
  const escaped = bodyText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br />');
  return `<div style="font-family:Arial,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:12px;border:1px solid #1e293b;">
    <div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#f59e0b;margin-bottom:14px;">PIXIATECH</div>
    <div style="font-size:14px;line-height:1.6;color:#e2e8f0;margin-bottom:20px;">${escaped}</div>
    <a href="${ctaUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;">${ctaLabel}</a>
  </div>`;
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
    const { slug } = await context.params;
    const path = (slug || []).join('/');
    const method = req.method.toUpperCase();
    const { adminDb, FieldValue } = getFirebaseAdmin();
    if (!adminDb) return jsonError('Service unavailable.', 503);

    // Public client email verification & temporary portal entry
    if (path === 'client/verify-email' && method === 'GET') {
      const token = req.nextUrl.searchParams.get('token')?.trim() || '';
      const origin = resolvePublicOrigin(req);
      if (!token) {
        return NextResponse.redirect(`${origin}/mon-compte?error=missing_token`);
      }

      let custSnap = await adminDb
        .collection('customers')
        .where('verificationToken', '==', token)
        .limit(1)
        .get();
      if (custSnap.empty) {
        custSnap = await adminDb
          .collection('customers')
          .where('provisionalToken', '==', token)
          .limit(1)
          .get();
      }

      if (custSnap.empty) {
        return NextResponse.redirect(`${origin}/mon-compte?error=invalid_token`);
      }

      const custDoc = custSnap.docs[0];
      const custData = custDoc.data() || {};
      const nowIso = new Date().toISOString();
      const provisionalToken =
        typeof custData.provisionalToken === 'string' && custData.provisionalToken
          ? custData.provisionalToken
          : `tok-${randomBytes(12).toString('hex')}`;
      const currentAccess = resolveCustomerAccessStatus(custData);
      const nextAccess = currentAccess === 'active' ? 'active' : 'provisional';

      await custDoc.ref.set(
        {
          emailVerified: true,
          emailVerifiedAt: nowIso,
          provisionalToken,
          accessStatus: nextAccess,
          updatedAtIso: nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      // Sync emailVerified on already-materialized estimation_new_orders for this customer
      const ordersSnap = await adminDb
        .collection(ESTIMATION_NEW_ORDERS_COLLECTION)
        .where('customerId', '==', custDoc.id)
        .limit(50)
        .get();
      if (!ordersSnap.empty) {
        const batch = adminDb.batch();
        ordersSnap.docs.forEach((d) => {
          batch.set(
            d.ref,
            {
              emailVerified: true,
              client: { emailVerified: true },
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });
        await batch.commit();
      }

      const custEmail = String(custData.email || '').trim().toLowerCase();
      const sessionToken = await encrypt(
        { customerId: custDoc.id, email: custEmail, type: 'client' },
        '12h'
      );
      const redirectPath = `/mon-compte?acces=${encodeURIComponent(provisionalToken)}&verified=1`;
      const response = NextResponse.redirect(`${origin}${redirectPath}`);
      response.cookies.set('client_session', sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 12,
      });
      return response;
    }

    // Public passwordless temporary / activation link login -> sets client_session and redirects
    if (path === 'client/access' && method === 'GET') {
      const token = req.nextUrl.searchParams.get('token')?.trim() || '';
      const nextParam = req.nextUrl.searchParams.get('next')?.trim() || '';
      const safeNext = nextParam.startsWith('/mon-compte') ? nextParam : '/mon-compte';
      const origin = resolvePublicOrigin(req);
      if (!token) {
        return NextResponse.redirect(`${origin}/mon-compte/connexion`);
      }
      const snap = await adminDb
        .collection('customers')
        .where('provisionalToken', '==', token)
        .limit(1)
        .get();
      if (snap.empty) {
        return NextResponse.redirect(`${origin}/mon-compte/connexion?error=invalid_token`);
      }
      const custDoc = snap.docs[0];
      const custData = custDoc.data() || {};
      if (custData.deleted || custData.deletedAt || custData.accessStatus === 'disabled') {
        return NextResponse.redirect(`${origin}/mon-compte/connexion?error=disabled`);
      }
      const custEmail = String(custData.email || '').trim().toLowerCase();
      const sessionToken = await encrypt(
        { customerId: custDoc.id, email: custEmail, type: 'client' },
        '12h'
      );
      const sep = safeNext.includes('?') ? '&' : '?';
      const response = NextResponse.redirect(
        `${origin}${safeNext}${sep}acces=${encodeURIComponent(token)}`
      );
      response.cookies.set('client_session', sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 12,
      });
      return response;
    }

    if (path === 'client/by-access-token' && method === 'GET') {
      const token = req.nextUrl.searchParams.get('token')?.trim() || '';
      if (!token) return NextResponse.json({ customer: null }, { status: 400 });
      const snap = await adminDb
        .collection('customers')
        .where('provisionalToken', '==', token)
        .limit(1)
        .get();
      if (snap.empty) return NextResponse.json({ customer: null }, { status: 404 });
      const d = snap.docs[0];
      const c = d.data() || {};
      return NextResponse.json({
        customer: {
          id: d.id,
          name: String(c.displayName || c.name || c.companyName || c.email || d.id),
          company: String(c.companyName || ''),
          email: String(c.email || ''),
          phone: String(c.phone || ''),
          billingAddress: String(c.city || ''),
          shippingAddress: String(c.city || ''),
          emailVerified: Boolean(c.emailVerified),
          accessStatus:
            c.accessStatus === 'provisional' || c.accessStatus === 'disabled'
              ? c.accessStatus
              : 'active',
          provisionalToken: String(c.provisionalToken || ''),
        },
      });
    }

    const user = await requireSession();
    if (user.status !== 'approved') {
      return jsonError('Account not approved.', 403);
    }

    const role = await resolveEffectiveRole(user);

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

    // 1. Reference data (strictly read-only from users, products, product_specs, settings/main, and customers collections)
    if (path === 'reference' && method === 'GET') {
      const isInternalCommercialOrAdmin = role === 'admin' || role === 'commercial';
      const [usersSnap, productsSnap, customersSnap, specsSnap, settingsMainSnap] = await Promise.all([
        adminDb.collection('users').where('status', '==', 'approved').get(),
        adminDb.collection('products').limit(200).get(),
        isInternalCommercialOrAdmin
          ? adminDb.collection('customers').limit(300).get()
          : Promise.resolve(null),
        adminDb.collection('product_specs').limit(300).get(),
        isInternalCommercialOrAdmin
          ? adminDb.collection('settings').doc('main').get()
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

      const productSpecs: Record<string, Array<{ label: string; value: string; unit?: string }>> = {};
      specsSnap.docs.forEach((d) => {
        const data = d.data() || {};
        if (Array.isArray(data.specs)) {
          productSpecs[d.id] = data.specs.map((s: any) => ({
            label: String(s?.label || ''),
            value: String(s?.value || ''),
            ...(s?.unit ? { unit: String(s.unit) } : {}),
          }));
        }
      });

      const settingsMain = settingsMainSnap?.exists ? settingsMainSnap.data() || {} : {};
      const pricingSettings = isInternalCommercialOrAdmin
        ? {
            taxRate:
              typeof settingsMain?.estimationFlow?.taxRate === 'number' &&
              Number.isFinite(settingsMain.estimationFlow.taxRate)
                ? settingsMain.estimationFlow.taxRate
                : 20,
            delivery: settingsMain?.delivery ?? null,
            labor: settingsMain?.labor ?? null,
          }
        : null;

      const clients =
        customersSnap && isInternalCommercialOrAdmin
          ? customersSnap.docs
              .filter((d) => {
                const c = d.data() || {};
                return !c.deleted && !c.deletedAt && c.status !== 'deleted';
              })
              .map((d) => {
                const c = d.data() || {};
                const accessStatus = resolveCustomerAccessStatus(c);
                return {
                  id: d.id,
                  name: String(c.displayName || c.name || c.companyName || c.email || d.id),
                  email: String(c.email || ''),
                  company: String(c.companyName || ''),
                  phone: String(c.phone || ''),
                  city: String(c.city || ''),
                  accessStatus,
                  provisionalToken: String(c.provisionalToken || ''),
                  provisionalExpiresAt:
                    typeof c.provisionalExpiresAt === 'string' ? c.provisionalExpiresAt : undefined,
                  emailVerified: Boolean(c.emailVerified),
                  createdAt: typeof c.createdAtIso === 'string' ? c.createdAtIso : undefined,
                  updatedAt: typeof c.updatedAtIso === 'string' ? c.updatedAtIso : undefined,
                };
              })
          : [];

      return NextResponse.json({
        suppliers: isInternalCommercialOrAdmin ? suppliers : [],
        forwarders: isInternalCommercialOrAdmin ? forwarders : [],
        products,
        productSpecs,
        pricingSettings,
        clients,
      });
    }

    // 2. Orders list (read-only across estimation_new_orders + quotes + sale_orders + rental_orders)
    if (path === 'orders' && method === 'GET') {
      const newCol = adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION);

      if (role === 'transitaire') {
        const [newSnap, saleSnap, rentalSnap, quotesSnap] = await Promise.all([
          newCol.where('forwarderId', '==', user.uid).limit(100).get(),
          adminDb.collection('sale_orders').where('forwarderId', '==', user.uid).limit(100).get(),
          adminDb.collection('rental_orders').where('forwarderId', '==', user.uid).limit(100).get(),
          adminDb.collection('quotes').where('forwarderId', '==', user.uid).limit(100).get(),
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
        ]).filter((r) => Boolean(r.forwarderId) && r.forwarderId === user.uid);
        return NextResponse.json({
          orders: combined.map((r) => sanitizeRecordForPartner(r, 'transitaire')),
        });
      }

      if (role === 'fournisseur') {
        const [newSnap, saleSnap, rentalSnap, quotesSnap] = await Promise.all([
          newCol.where('supplierId', '==', user.uid).limit(100).get(),
          adminDb.collection('sale_orders').where('supplierId', '==', user.uid).limit(100).get(),
          adminDb.collection('rental_orders').where('supplierId', '==', user.uid).limit(100).get(),
          adminDb.collection('quotes').where('supplierId', '==', user.uid).limit(100).get(),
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

      const attachedOrders = await ensureCustomersForOrders(
        adminDb,
        combined,
        FieldValue.serverTimestamp()
      );
      return NextResponse.json({ orders: attachedOrders });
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

    // 3b. Send PDF by email (SMTP)
    if (path === 'orders/send-pdf-email' && method === 'POST') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const body = await req.json().catch(() => ({}));
      const to = typeof body?.to === 'string' ? body.to.trim() : '';
      const subject = typeof body?.subject === 'string' ? body.subject.trim() : '';
      const message = typeof body?.message === 'string' ? body.message.trim() : '';
      const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : 'estimation.pdf';
      const pdfBase64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';

      if (!to || !subject || !pdfBase64) {
        return jsonError('Destinataire, objet et PDF requis.', 400);
      }

      const smtpConfig = await getSmtpConfig();
      if (!smtpConfig.enabled || !smtpConfig.host || !smtpConfig.user) {
        return NextResponse.json(
          {
            ok: false,
            code: 'MAILER_NOT_CONFIGURED',
            error: 'Le serveur SMTP n’est pas configuré ou est désactivé.',
          },
          { status: 503 }
        );
      }

      const transporter = getTransporter(smtpConfig);
      if (!transporter) {
        return NextResponse.json(
          {
            ok: false,
            code: 'MAILER_NOT_CONFIGURED',
            error: 'Impossible d’initialiser le transporteur SMTP.',
          },
          { status: 503 }
        );
      }

      const pdfBuffer = Buffer.from(pdfBase64.replace(/^data:application\/pdf;base64,/, ''), 'base64');
      await transporter.sendMail({
        from: smtpConfig.fromEmail || smtpConfig.user,
        to,
        subject,
        text: message || 'Veuillez trouver votre estimation en pièce jointe.',
        attachments: [
          {
            filename: fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
      });

      return NextResponse.json({
        ok: true,
        deliveryMode: 'email',
        sentTo: to,
        fileName,
        byteLength: pdfBuffer.length,
        sentAt: new Date().toISOString(),
      });
    }

    // 3b-2. Send payment request + invoice + real SMTP email
    const payReqMatch = path.match(/^orders\/([^/]+)\/payment-request$/);
    if (payReqMatch && method === 'POST') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const orderId = decodeURIComponent(payReqMatch[1]);
      const body = await req.json().catch(() => ({}));
      const materialized = await ensureOrderMaterializedForMutation(
        adminDb,
        orderId,
        FieldValue.serverTimestamp()
      );
      if (!materialized.exists || !materialized.data) {
        return jsonError('Dossier introuvable.', 404);
      }
      const existingData = materialized.data;
      if (role === 'commercial') {
        assertCommercialCanAccessOrder(existingData, {
          uid: user.uid,
          role: 'commercial',
          name: user.displayName,
        });
      }
      const expectedVersion = typeof existingData.version === 'number' ? existingData.version : 0;

      const invoiceNumber =
        typeof body?.invoiceNumber === 'string' && body.invoiceNumber.trim()
          ? body.invoiceNumber.trim()
          : '';
      const amountTTC = Number(body?.amountTTC ?? 0);
      const clientEmail =
        typeof body?.clientEmail === 'string' && body.clientEmail.trim()
          ? body.clientEmail.trim()
          : String(existingData?.client?.email || existingData?.email || '').trim();
      const paymentUrl =
        typeof body?.paymentUrl === 'string' && body.paymentUrl.trim()
          ? body.paymentUrl.trim()
          : '/mon-compte?tab=orders';

      await mutateOrderTransactionally(
        adminDb,
        {
          orderId,
          expectedVersion,
          actor: { uid: user.uid, role, name: user.displayName },
          action: 'update',
          authorizeAndBuildUpdates: (current) => {
            const updates: Record<string, any> = {
              lastPaymentRequestAt: FieldValue.serverTimestamp(),
              lastPaymentRequestAmountTTC: Number.isFinite(amountTTC) ? amountTTC : 0,
              ...(body?.paymentConfig ? { paymentConfig: body.paymentConfig } : {}),
              ...(Array.isArray(body?.invoices) ? { invoices: body.invoices } : {}),
              ...(Array.isArray(body?.paymentRequests) ? { paymentRequests: body.paymentRequests } : {}),
              ...(typeof body?.paymentStatus === 'string' ? { paymentStatus: body.paymentStatus } : {}),
            };
            return { updates, changedFields: Object.keys(updates) };
          },
        },
        FieldValue.serverTimestamp()
      );

      let emailSent = false;
      let emailError: string | null = null;
      if (clientEmail && clientEmail.includes('@')) {
        const smtpConfig = await getSmtpConfig();
        if (smtpConfig.enabled && smtpConfig.host && smtpConfig.user) {
          const transporter = getTransporter(smtpConfig);
          if (transporter) {
            try {
              const refLabel = String(existingData.orderNumber || existingData.number || orderId);
              const origin = resolvePublicOrigin(req);
              const fullLink = paymentUrl.startsWith('http')
                ? paymentUrl
                : `${origin}${paymentUrl.startsWith('/') ? '' : '/'}${paymentUrl}`;
              const formattedAmount = Number.isFinite(amountTTC)
                ? `${amountTTC.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € TTC`
                : '0,00 € TTC';
              const clientName = String(
                existingData?.client?.name || existingData?.client?.company || 'Client'
              );
              const dueDate = new Date(Date.now() + 14 * 86_400_000).toLocaleDateString('fr-FR', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              });

              const rawTemplates = await getSettingsDoc('settings_email-templates', {});
              const templatesConfig = normalizeEmailTemplatesConfig(rawTemplates?.templates ?? rawTemplates);
              const tpl = resolveEmailTemplate(templatesConfig, 'payment_link');
              const vars = {
                nom_client: clientName,
                numero_dossier: refLabel,
                numero_facture: invoiceNumber || refLabel,
                montant: formattedAmount,
                echeance: dueDate,
                lien: fullLink,
                nom_entreprise: 'PixiaTech',
              };
              const renderedSubject = renderEmailTemplateText(tpl.subject, vars);
              const renderedBody = renderEmailTemplateText(tpl.body, vars);

              await transporter.sendMail({
                from: smtpConfig.fromEmail || smtpConfig.user,
                to: clientEmail,
                subject: renderedSubject,
                text: renderedBody,
                html: buildEmailHtmlFromTemplate(
                  renderedBody,
                  fullLink,
                  EMAIL_TEMPLATE_MAP.payment_link.ctaLabel
                ),
              });
              emailSent = true;
            } catch (mailErr: any) {
              emailError = mailErr?.message || 'Erreur SMTP lors de l’envoi.';
            }
          } else {
            emailError = 'Transporteur SMTP indisponible.';
          }
        } else {
          emailError = 'Serveur SMTP non configuré ou désactivé.';
        }
      } else {
        emailError = 'Adresse e-mail client manquante.';
      }

      const updatedSnap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
      return NextResponse.json({
        ok: true,
        order: updatedSnap.exists ? { id: updatedSnap.id, ...(updatedSnap.data() || {}) } : null,
        emailSent,
        emailError,
        sentTo: clientEmail,
      });
    }

    // 3c. Secondary unitary order actions (transactional + audit)
    const orderActionMatch = path.match(
      /^orders\/([^/]+)\/(balance-request|deliver-anyway|delivery-code\/request|delivery-code\/verify|arrival-issue|commercial-read|transmit|permissions|launch-delivery|declare-payment|payment-status|payment-not-received|transfer-request|transfer-decision|rental-extension|risk-approval\/request|risk-approval\/decide)$/
    );
    if (orderActionMatch && (method === 'POST' || method === 'PATCH')) {
      const orderId = decodeURIComponent(orderActionMatch[1]);
      const subAction = orderActionMatch[2];
      const body = await req.json().catch(() => ({}));

      if (role === 'transitaire' || role === 'fournisseur') {
        return jsonError('Accès refusé pour cette action.', 403);
      }

      const materialized = await ensureOrderMaterializedForMutation(
        adminDb,
        orderId,
        FieldValue.serverTimestamp()
      );
      if (!materialized.exists || !materialized.data) {
        return jsonError('Dossier introuvable.', 404);
      }
      const existingData = materialized.data;
      const expectedVersion = typeof existingData.version === 'number' ? existingData.version : 0;

      if (subAction === 'launch-delivery') {
        if (role === 'commercial') {
          assertCommercialCanAccessOrder(existingData, { uid: user.uid, role: 'commercial', name: user.displayName });
        }
        if (!existingData.paymentConfirmed && existingData.paymentStatus !== 'paye' && !existingData.deliverAnywayApproved) {
          return jsonError('Solde à encaisser avant de lancer la livraison au client.', 400);
        }
        return NextResponse.json({ ok: true });
      }

      const result = await mutateOrderTransactionally(
        adminDb,
        {
          orderId,
          expectedVersion,
          actor: { uid: user.uid, role, name: user.displayName },
          action: 'update',
          authorizeAndBuildUpdates: (current) => {
            if (role === 'commercial') {
              assertCommercialCanAccessOrder(current, { uid: user.uid, role: 'commercial', name: user.displayName });
            }
            if (subAction === 'commercial-read') {
              return { updates: { commercialReadAt: FieldValue.serverTimestamp() }, changedFields: ['commercialReadAt'] };
            }
            if (subAction === 'balance-request') {
              return {
                updates: { balanceRequestedAt: FieldValue.serverTimestamp(), balanceRequestChannels: body?.channels ?? ['email'] },
                changedFields: ['balanceRequestedAt'],
              };
            }
            if (subAction === 'deliver-anyway') {
              if (body?.action === 'approve' && role !== 'admin') {
                throw new AuthError('Seul l’administrateur peut approuver une dérogation.', 403);
              }
              const status = body?.action === 'approve' ? 'approved' : body?.action === 'reject' ? 'rejected' : 'pending_admin';
              return {
                updates: {
                  deliverAnywayStatus: status,
                  deliverAnywayApproved: status === 'approved',
                  deliverAnywayReason: typeof body?.reason === 'string' ? body.reason.trim() : '',
                },
                changedFields: ['deliverAnywayStatus', 'deliverAnywayApproved'],
              };
            }
            if (subAction === 'delivery-code/request') {
              const code = String(Math.floor(100000 + Math.random() * 900000));
              return {
                updates: { deliveryCode: code, deliveryCodeSentAt: FieldValue.serverTimestamp(), deliveryCodeAttempts: 0 },
                changedFields: ['deliveryCodeSentAt'],
              };
            }
            if (subAction === 'delivery-code/verify') {
              const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '').slice(0, 6) : '';
              if (code.length !== 6) throw new AuthError('Code à 6 chiffres requis.', 400);
              const matched = Boolean(current.deliveryCode && code === String(current.deliveryCode));
              return {
                updates: matched
                  ? { status: 'reception_confirmee', receiptConfirmed: true, deliveryCodeVerifiedAt: FieldValue.serverTimestamp() }
                  : { deliveryCodeAttempts: (Number(current.deliveryCodeAttempts) || 0) + 1 },
                changedFields: matched ? ['status', 'receiptConfirmed'] : ['deliveryCodeAttempts'],
              };
            }
            if (subAction === 'arrival-issue') {
              const reported = body?.action !== 'resolve';
              return {
                updates: {
                  arrivalIssueActive: reported,
                  arrivalIssueReason: typeof body?.reason === 'string' ? body.reason.trim() : '',
                  arrivalIssueUpdatedAt: FieldValue.serverTimestamp(),
                },
                changedFields: ['arrivalIssueActive'],
              };
            }
            if (subAction === 'transmit') {
              assertServerPaymentAllowsTransition(current, 'fournisseur');
            }
            if (subAction === 'payment-status' || subAction === 'payment-not-received' || subAction === 'transfer-decision' || subAction === 'risk-approval/decide') {
              if (role !== 'admin') {
                throw new AuthError('Action réservée à l’administrateur.', 403);
              }
            }
            if (subAction === 'risk-approval/request') {
              return {
                updates: {
                  riskApprovalStatus: 'pending_admin',
                  riskApprovalRequest: {
                    area: body?.area ?? 'les_deux',
                    riskLevel: body?.riskLevel ?? 'eleve',
                    note: typeof body?.note === 'string' ? body.note.trim() : '',
                    requestedBy: user.uid,
                    requestedAt: new Date().toISOString(),
                  },
                },
                changedFields: ['riskApprovalStatus', 'riskApprovalRequest'],
              };
            }
            if (subAction === 'risk-approval/decide') {
              const decision = body?.decision === 'approved' ? 'approved' : 'rejected';
              return {
                updates: {
                  riskApprovalStatus: decision,
                  riskApprovalDecision: {
                    decision,
                    comment: typeof body?.comment === 'string' ? body.comment.trim() : '',
                    decidedBy: user.uid,
                    decidedAt: new Date().toISOString(),
                  },
                },
                changedFields: ['riskApprovalStatus', 'riskApprovalDecision'],
              };
            }
            if (subAction === 'rental-extension') {
              const extAction = typeof body?.action === 'string' ? body.action : 'request';
              const adminOnlyExt = ['approve', 'reject', 'validate_payment', 'refuse_payment', 'revalidate_manual'];
              if (adminOnlyExt.includes(extAction) && role !== 'admin') {
                throw new AuthError('Action de prolongation réservée à l’administrateur.', 403);
              }
              const existingExts = Array.isArray(current.rentalExtensions) ? [...current.rentalExtensions] : [];
              const nowStr = new Date().toISOString();
              if (extAction === 'request') {
                existingExts.push({
                  id: `ext-${Date.now().toString(36)}`,
                  status: 'pending_admin',
                  requestedEndDate: typeof body?.requestedEndDate === 'string' ? body.requestedEndDate : '',
                  requestedEndTime: typeof body?.requestedEndTime === 'string' ? body.requestedEndTime : '',
                  extraDays: Number(body?.extraDays) || 1,
                  extraAmountHT: Number(body?.extraAmountHT) || 0,
                  extraAmountTTC: Number(body?.extraAmountTTC) || 0,
                  requestedBy: user.uid,
                  requestedAt: nowStr,
                });
              } else if (typeof body?.extensionId === 'string') {
                const idx = existingExts.findIndex((x: any) => x?.id === body.extensionId);
                if (idx >= 0) {
                  existingExts[idx] = {
                    ...existingExts[idx],
                    status: extAction,
                    adminNote: typeof body?.adminNote === 'string' ? body.adminNote : existingExts[idx]?.adminNote,
                    updatedAt: nowStr,
                  };
                }
              }
              return {
                updates: { rentalExtensions: existingExts },
                changedFields: ['rentalExtensions'],
              };
            }
            return {
              updates: { lastAction: subAction, lastActionAt: FieldValue.serverTimestamp() },
              changedFields: ['lastAction'],
            };
          },
        },
        FieldValue.serverTimestamp()
      );
      const updated = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(orderId).get();
      const order = { id: updated.id, ...(updated.data() || {}) } as Record<string, any>;
      if (subAction === 'balance-request') {
        return NextResponse.json({
          order,
          channels: body?.channels ?? ['email'],
          paymentUrl: `/mon-compte?tab=orders`,
          amountTTC: Number(order.remainingPaymentTTC ?? order.totalTTC ?? 0),
        });
      }
      if (subAction === 'deliver-anyway') {
        return NextResponse.json({ order, status: order.deliverAnywayStatus || 'pending_admin' });
      }
      if (subAction === 'delivery-code/request') {
        return NextResponse.json({
          order,
          sentChannels: ['email', 'app'],
          sentAt: new Date().toISOString(),
          clientCode: String(order.deliveryCode || ''),
        });
      }
      if (subAction === 'delivery-code/verify') {
        const confirmed = Boolean(order.receiptConfirmed);
        return NextResponse.json({
          ok: confirmed,
          order,
          status: confirmed ? 'confirmed' : 'wrong_code',
          attemptsRemaining: Math.max(0, 3 - (Number(order.deliveryCodeAttempts) || 0)),
        });
      }
      if (subAction === 'arrival-issue') {
        return NextResponse.json({
          order,
          clientMessage: order.arrivalIssueActive ? 'Incident enregistré.' : 'Incident résolu.',
          offeredSolutions: [],
          channels: ['email', 'app'],
        });
      }
      return NextResponse.json({ ok: true, ...result, order });
    }

    // 3c. Customer portal link helper
    const customerRouteMatch = path.match(/^customers\/([^/]+)\/(portal|link)$/);
    if (customerRouteMatch && method === 'GET') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const customerId = decodeURIComponent(customerRouteMatch[1]);
      let accessStatus: 'active' | 'provisional' | 'disabled' = 'active';
      let token = '';
      if (!customerId.startsWith('cus-dossier-')) {
        const custSnap = await adminDb.collection('customers').doc(customerId).get();
        if (custSnap.exists) {
          const cData = custSnap.data() || {};
          if (cData.accessStatus === 'provisional' || cData.accessStatus === 'disabled') {
            accessStatus = cData.accessStatus;
          }
          token = typeof cData.provisionalToken === 'string' ? cData.provisionalToken : '';
        } else {
          accessStatus = 'provisional';
        }
      } else {
        accessStatus = 'provisional';
      }
      if (role === 'commercial' && accessStatus !== 'provisional') {
        return jsonError('Accès refusé : un commercial ne peut ouvrir ou copier le lien que pour un compte provisoire.', 403);
      }
      const link =
        accessStatus === 'provisional' && token
          ? `/api/estimation-new/client/access?token=${encodeURIComponent(token)}`
          : `/mon-compte?customerId=${encodeURIComponent(customerId)}`;
      return NextResponse.json({
        customerId,
        accessStatus,
        link,
        token,
      });
    }

    if (path === 'customers/send-verification-link' && method === 'POST') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const body = await req.json().catch(() => ({}));
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email) {
        return jsonError('Adresse e-mail requise.', 400);
      }
      const nowIso = new Date().toISOString();
      const existingSnap = await adminDb
        .collection('customers')
        .where('email', '==', email)
        .limit(1)
        .get();
      let customerId = '';
      let existingData: Record<string, any> = {};
      if (!existingSnap.empty) {
        customerId = existingSnap.docs[0].id;
        existingData = existingSnap.docs[0].data() || {};
      } else {
        const createdRef = await adminDb.collection('customers').add({
          email,
          displayName: typeof body?.name === 'string' ? body.name.trim() : '',
          companyName: typeof body?.company === 'string' ? body.company.trim() : '',
          phone: typeof body?.phone === 'string' ? body.phone.trim() : '',
          city: typeof body?.address === 'string' ? body.address.trim() : '',
          emailVerified: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        customerId = createdRef.id;
      }

      const origin = resolvePublicOrigin(req);
      const provisionalToken =
        typeof existingData.provisionalToken === 'string' && existingData.provisionalToken
          ? existingData.provisionalToken
          : `tok-${randomBytes(12).toString('hex')}`;
      const verificationToken =
        typeof existingData.verificationToken === 'string' && existingData.verificationToken
          ? existingData.verificationToken
          : `ver-${randomBytes(16).toString('hex')}`;

      await adminDb.collection('customers').doc(customerId).set(
        {
          provisionalToken,
          verificationToken,
          verificationSentAt: nowIso,
          accessStatus: resolveCustomerAccessStatus(existingData) === 'active' ? 'active' : 'provisional',
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const verifyUrl = `${origin}/api/estimation-new/client/verify-email?token=${encodeURIComponent(verificationToken)}`;
      const portalUrl = `${origin}/mon-compte?acces=${encodeURIComponent(provisionalToken)}`;
      const smtpConfig = await getSmtpConfig();
      let emailSent = false;
      if (smtpConfig.enabled && smtpConfig.host && smtpConfig.user) {
        const transporter = getTransporter(smtpConfig);
        if (transporter) {
          try {
            const rawTemplates = await getSettingsDoc('settings_email-templates', {});
            const templatesConfig = normalizeEmailTemplatesConfig(rawTemplates?.templates ?? rawTemplates);
            const tpl = resolveEmailTemplate(templatesConfig, 'email_verification');
            const vars = {
              nom_client: String(existingData.displayName || body?.name || email),
              numero_dossier: String(body?.estimationNumber || 'EST-2026'),
              lien: verifyUrl,
              nom_entreprise: 'PixiaTech',
            };
            const renderedSubject = renderEmailTemplateText(tpl.subject, vars);
            const renderedBody = renderEmailTemplateText(tpl.body, vars);

            await transporter.sendMail({
              from: smtpConfig.fromEmail || smtpConfig.user,
              to: email,
              subject: renderedSubject,
              text: renderedBody,
              html: buildEmailHtmlFromTemplate(
                renderedBody,
                verifyUrl,
                EMAIL_TEMPLATE_MAP.email_verification.ctaLabel
              ),
            });
            emailSent = true;
          } catch {
            emailSent = false;
          }
        }
      }

      return NextResponse.json({
        ok: true,
        customer: {
          id: customerId,
          name: String(existingData.displayName || body?.name || email),
          company: String(existingData.companyName || body?.company || ''),
          email,
          phone: String(existingData.phone || body?.phone || ''),
          billingAddress: String(existingData.city || body?.billingAddress || ''),
          shippingAddress: String(existingData.city || body?.address || ''),
          emailVerified: Boolean(existingData.emailVerified),
          accessStatus: 'active',
          provisionalToken: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        customerCreated: existingSnap.empty,
        alreadyVerified: Boolean(existingData.emailVerified),
        emailSent,
        deliveryMode: emailSent ? 'smtp' : 'manual_link',
        verificationUrl: portalUrl,
        portalUrl,
      });
    }

    if (path === 'customers/verification-status' && method === 'GET') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const customerId = req.nextUrl.searchParams.get('customerId')?.trim() || '';
      const email = req.nextUrl.searchParams.get('email')?.trim().toLowerCase() || '';
      let docSnap: FirebaseFirestore.DocumentSnapshot | null = null;
      if (customerId) {
        const s = await adminDb.collection('customers').doc(customerId).get();
        if (s.exists) docSnap = s;
      } else if (email) {
        const q = await adminDb.collection('customers').where('email', '==', email).limit(1).get();
        if (!q.empty) docSnap = q.docs[0];
      }
      if (!docSnap) {
        return NextResponse.json({ found: false, emailVerified: false });
      }
      const c = docSnap.data() || {};
      return NextResponse.json({
        found: true,
        customerId: docSnap.id,
        emailVerified: Boolean(c.emailVerified),
        accessStatus: 'active',
        portalUrl: '/mon-compte',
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

    // 5. Calls & Corrections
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
        const nowIso = new Date().toISOString();
        const docPayload = {
          ...body,
          createdBy: user.uid,
          createdAtIso: nowIso,
          createdAt: FieldValue.serverTimestamp(),
        };
        const docRef = await adminDb.collection(CALLS_COLLECTION).add(docPayload);
        return NextResponse.json({
          ok: true,
          id: docRef.id,
          call: { id: docRef.id, ...body, createdBy: user.uid, createdAt: nowIso },
        });
      }
    }

    const callCorrectionMatch = path.match(/^calls\/([^/]+)\/corrections$/);
    if (callCorrectionMatch && method === 'POST') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const callId = decodeURIComponent(callCorrectionMatch[1]);
      const body = await req.json().catch(() => ({}));
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!text) return jsonError('Texte de correction requis.', 400);
      const callRef = adminDb.collection(CALLS_COLLECTION).doc(callId);
      const snap = await callRef.get();
      if (!snap.exists) return jsonError('Appel introuvable.', 404);
      const existing = snap.data() || {};
      const corrections = Array.isArray(existing.corrections) ? [...existing.corrections] : [];
      corrections.push({
        id: `corr-${Date.now().toString(36)}`,
        text,
        authorId: user.uid,
        authorName: user.displayName || user.email || user.uid,
        createdAt: new Date().toISOString(),
      });
      await callRef.update({ corrections, updatedAt: FieldValue.serverTimestamp() });
      return NextResponse.json({
        ok: true,
        call: { id: snap.id, ...existing, corrections },
      });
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
