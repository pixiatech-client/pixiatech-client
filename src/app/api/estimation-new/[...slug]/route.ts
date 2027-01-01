import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, randomInt } from 'node:crypto';
import { encrypt } from '@/lib/auth';
import { AuthError, requireSession, type AuthUser } from '@/lib/auth-guards';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import {
  ESTIMATION_NEW_ORDERS_COLLECTION,
  isTransitaireRole,
} from '@/lib/estimation-new/transitaire-service';
import { createDefaultChecklistTemplates } from '@/lib/estimation-new/shared/checklist';
import { createDefaultSharePermissionsConfig } from '@/lib/estimation-new/shared/permissions';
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
  normalizeOrderMode,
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
  requestDeliveryCodeOnDb,
  resetDeliveryCodeOnDb,
  verifyDeliveryCodeOnDb,
} from '@/lib/estimation-new/server/delivery-code-service';
import {
  ensureCustomersForOrders,
  ensureOrderMaterializedForMutation,
  resolveCustomerAccessStatus,
} from '@/lib/estimation-new/server/customer-attachment-service';
import { loadDashboardOrders } from '@/lib/estimation-new/server/orders-loader';
import {
  collectOrderProofUrls,
  deletePaymentProofsFromStorage,
  normalizeAndPersistPaymentProof,
} from '@/lib/estimation-new/server/payment-proof-storage';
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

const PRODUCT_IMG_CACHE_TTL_MS = 60_000;
let _productImgCache: { map: Map<string, string>; ts: number } | null = null;
const REF_CACHE_TTL_MS = 20_000;
let _refStaticCache: {
  suppliers: Array<{ id: string; name: string; city: string; email?: string; avatarUrl?: string }>;
  forwarders: Array<{ id: string; name: string; city: string; email?: string; avatarUrl?: string }>;
  commercials: Array<{ id: string; name: string; email?: string; avatarUrl?: string }>;
  products: any[];
  productSpecs: Record<string, Array<{ label: string; value: string; unit?: string }>>;
  pricingSettings: any;
  ts: number;
} | null = null;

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
      const hasFreshStatic =
        isInternalCommercialOrAdmin &&
        _refStaticCache &&
        Date.now() - _refStaticCache.ts < REF_CACHE_TTL_MS;

      const [usersSnap, productsSnap, customersSnap, specsSnap, settingsMainSnap] = await Promise.all([
        hasFreshStatic
          ? Promise.resolve(null)
          : adminDb.collection('users').where('status', '==', 'approved').get(),
        hasFreshStatic ? Promise.resolve(null) : adminDb.collection('products').limit(200).get(),
        isInternalCommercialOrAdmin
          ? adminDb.collection('customers').limit(300).get()
          : Promise.resolve(null),
        hasFreshStatic
          ? Promise.resolve(null)
          : adminDb.collection('product_specs').limit(300).get(),
        hasFreshStatic || !isInternalCommercialOrAdmin
          ? Promise.resolve(null)
          : adminDb.collection('settings').doc('main').get(),
      ]);

      let suppliers = hasFreshStatic ? _refStaticCache!.suppliers : [];
      let forwarders = hasFreshStatic ? _refStaticCache!.forwarders : [];
      let commercials = hasFreshStatic ? _refStaticCache!.commercials : [];
      let products = hasFreshStatic ? _refStaticCache!.products : [];
      let productSpecs = hasFreshStatic ? _refStaticCache!.productSpecs : {};
      let pricingSettings = hasFreshStatic ? _refStaticCache!.pricingSettings : null;

      if (!hasFreshStatic && usersSnap && productsSnap && specsSnap) {
        suppliers = [];
        forwarders = [];
        commercials = [];

        usersSnap.docs.forEach((d) => {
          const u = d.data() || {};
          const avatarUrl = typeof u.photoURL === 'string' ? u.photoURL : '';
          if (u.role === 'fournisseur') {
            suppliers.push({
              id: d.id,
              name: String(u.displayName || u.email || d.id),
              city: String(u.city || ''),
              ...(avatarUrl ? { avatarUrl } : {}),
              ...(role === 'admin' || role === 'commercial' ? { email: String(u.email || '') } : {}),
            });
          } else if (u.role === 'transitaire') {
            forwarders.push({
              id: d.id,
              name: String(u.displayName || u.email || d.id),
              city: String(u.city || ''),
              ...(avatarUrl ? { avatarUrl } : {}),
              ...(role === 'admin' || role === 'commercial' ? { email: String(u.email || '') } : {}),
            });
          } else if (u.role === 'commercial') {
            commercials.push({
              id: d.id,
              name: String(u.displayName || u.email || d.id),
              ...(avatarUrl ? { avatarUrl } : {}),
              ...(role === 'admin' || role === 'commercial' ? { email: String(u.email || '') } : {}),
            });
          }
        });

        products = productsSnap.docs
          .filter((d) => !d.data()?.isHidden)
          .map((d) => sanitizeCatalogProductForRole(mapProductToCatalog(d.id, d.data() || {}), role));

        productSpecs = {};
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
        pricingSettings = isInternalCommercialOrAdmin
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

        if (isInternalCommercialOrAdmin) {
          _refStaticCache = {
            suppliers,
            forwarders,
            commercials,
            products,
            productSpecs,
            pricingSettings,
            ts: Date.now(),
          };
        }
      }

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
        commercials: isInternalCommercialOrAdmin ? commercials : [],
        products,
        productSpecs,
        pricingSettings,
        clients,
      });
    }

    // 2. Orders list (read-only across estimation_new_orders + quotes + sale_orders + rental_orders)
    if (path === 'orders' && method === 'GET') {
      const orders = await loadDashboardOrders(user, role);
      return NextResponse.json({ orders });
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

    if (path === 'settings/undo-history') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const docRef = adminDb.collection('estimation_new_settings').doc('undo_history');
      if (method === 'GET') {
        const snap = await docRef.get();
        const data = snap.exists ? snap.data() || {} : {};
        return NextResponse.json({
          undoStack: Array.isArray(data.undoStack) ? data.undoStack : [],
          redoStack: Array.isArray(data.redoStack) ? data.redoStack : [],
        });
      }
      if (method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const undoStack = Array.isArray(body?.undoStack) ? body.undoStack.slice(0, 20) : [];
        const redoStack = Array.isArray(body?.redoStack) ? body.redoStack.slice(0, 20) : [];
        await docRef.set(
          {
            undoStack,
            redoStack,
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: user.uid,
          },
          { merge: true }
        );
        return NextResponse.json({ ok: true });
      }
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
              let customerToken =
                typeof existingData.customerProvisionalToken === 'string'
                  ? existingData.customerProvisionalToken.trim()
                  : '';
              if (!customerToken && existingData.customerId) {
                const custRef = adminDb.collection('customers').doc(String(existingData.customerId));
                const custSnap = await custRef.get();
                if (custSnap.exists) {
                  const cData = custSnap.data() || {};
                  customerToken =
                    typeof cData.provisionalToken === 'string' ? cData.provisionalToken.trim() : '';
                  if (!customerToken) {
                    customerToken = `tok-${randomBytes(12).toString('hex')}`;
                    await custRef.set(
                      {
                        provisionalToken: customerToken,
                        updatedAtIso: new Date().toISOString(),
                        updatedAt: FieldValue.serverTimestamp(),
                      },
                      { merge: true }
                    );
                  }
                }
              }
              const nextTarget = paymentUrl.startsWith('/mon-compte')
                ? paymentUrl
                : '/mon-compte?tab=orders';
              const fullLink = customerToken
                ? `${origin}/api/estimation-new/client/access?token=${encodeURIComponent(customerToken)}&next=${encodeURIComponent(nextTarget)}`
                : paymentUrl.startsWith('http')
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
      /^orders\/([^/]+)\/(balance-request|deliver-anyway|delivery-code\/request|delivery-code\/verify|delivery-code\/reset|arrival-issue|commercial-read|transmit|permissions|launch-delivery|declare-payment|payment-status|payment-not-received|transfer-request|transfer-decision|rental-extension|risk-approval\/request|risk-approval\/decide)$/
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

      if (subAction === 'delivery-code/request') {
        const { order, otpCode } = await requestDeliveryCodeOnDb({
          adminDb,
          serverTs: FieldValue.serverTimestamp(),
          orderId,
          actor: { uid: user.uid, role, name: user.displayName },
        });

        let recipientEmail = String(order.client?.email || order.customerEmail || '').trim();
        let clientName = String(order.client?.name || order.client?.company || 'Client').trim();
        let provisionalToken = '';
        if (order.customerId) {
          try {
            const custSnap = await adminDb.collection('customers').doc(String(order.customerId)).get();
            if (custSnap.exists) {
              const cd = custSnap.data() || {};
              if (!recipientEmail && typeof cd.email === 'string') recipientEmail = cd.email.trim();
              if ((!clientName || clientName === 'Client') && typeof cd.displayName === 'string') {
                clientName = cd.displayName.trim();
              }
              if (typeof cd.provisionalToken === 'string') provisionalToken = cd.provisionalToken;
            }
          } catch {
            // Ignore customer lookup fallback failure
          }
        }
        let emailSent = false;
        if (recipientEmail && otpCode) {
          try {
            const smtpConfig = await getSmtpConfig();
            if (smtpConfig.enabled && smtpConfig.host && smtpConfig.user) {
              const transporter = getTransporter(smtpConfig);
              if (transporter) {
                const orderRef = String(order.orderNumber || order.number || order.id);
                const origin = resolvePublicOrigin(req);
                const portalUrl = provisionalToken
                  ? `${origin}/mon-compte?acces=${encodeURIComponent(provisionalToken)}`
                  : `${origin}/mon-compte`;
                const textBody = [
                  `Bonjour ${clientName},`,
                  '',
                  `Voici votre code personnel à 6 chiffres pour confirmer la livraison de votre commande ${orderRef} (valable 15 minutes) :`,
                  '',
                  `Code de confirmation : ${otpCode}`,
                  '',
                  `Ce code est strictement personnel et invalide tout code précédent. Saisissez-le dans votre espace client pour valider la réception de votre commande.`,
                  '',
                  `Accéder à mon espace client : ${portalUrl}`,
                ].join('\n');
                const otpHtml = `
                  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#09090b; color:#f4f4f5; padding:32px 20px;">
                    <div style="max-width:520px; margin:0 auto; background:#111216; border:1px solid rgba(255,255,255,0.1); border-radius:18px; padding:28px;">
                      <p style="margin:0 0 8px; font-size:12px; letter-spacing:0.08em; text-transform:uppercase; color:#fb923c; font-weight:700;">PixiaTech · Confirmation de livraison</p>
                      <h2 style="margin:0 0 14px; font-size:20px; color:#ffffff;">Bonjour ${clientName},</h2>
                      <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#d4d4d8;">
                        Voici votre code personnel à 6 chiffres pour confirmer la livraison de votre commande <strong>${orderRef}</strong> (valable <strong>15 minutes</strong>) :
                      </p>
                      <div style="text-align:center; margin:24px 0;">
                        <div style="display:inline-block; padding:18px 30px; border-radius:14px; border:2px solid #f59e0b; background:#18181b; font-family:'Courier New', Courier, monospace; font-size:32px; font-weight:700; letter-spacing:10px; color:#ffffff; user-select:all; -webkit-user-select:all;">
                          ${otpCode}
                        </div>
                        <p style="margin:10px 0 0; font-size:12px; color:#a1a1aa;">Sélectionnez ou double-cliquez sur le code ci-dessus pour le copier. Tout code précédent est immédiatement annulé.</p>
                      </div>
                      <p style="margin:0 0 22px; font-size:13px; line-height:1.5; color:#a1a1aa;">
                        Ce code est strictement personnel et n’est jamais visible par nos équipes avant validation.
                      </p>
                      <div style="text-align:center;">
                        <a href="${portalUrl}" style="display:inline-block; padding:12px 24px; border-radius:9999px; background:#f59e0b; color:#09090b; font-weight:700; font-size:13px; text-decoration:none;">Confirmer ma livraison</a>
                      </div>
                    </div>
                  </div>
                `;
                await transporter.sendMail({
                  from: smtpConfig.fromEmail || smtpConfig.user,
                  to: recipientEmail,
                  subject: `Code de confirmation de livraison (${otpCode}) — ${orderRef}`,
                  text: textBody,
                  html: otpHtml,
                });
                emailSent = true;
              }
            }
          } catch {
            emailSent = false;
          }
        }
        const safeOrder = { ...order };
        delete safeOrder.deliveryCode;
        delete safeOrder.deliveryCodeHash;
        return NextResponse.json({
          order: safeOrder,
          sentChannels: emailSent ? ['email', 'sms', 'app'] : ['sms', 'app'],
          emailSent,
          sentAt: new Date().toISOString(),
        });
      }

      if (subAction === 'delivery-code/verify') {
        const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '').slice(0, 6) : '';
        const method = body?.method === 'offline_code' ? 'offline_code' : 'client_code';
        const result = await verifyDeliveryCodeOnDb({
          adminDb,
          serverTs: FieldValue.serverTimestamp(),
          orderId,
          code,
          method,
          actor: { uid: user.uid, role, name: user.displayName },
        });
        const safeOrder = { ...result.order };
        delete safeOrder.deliveryCode;
        delete safeOrder.deliveryCodeHash;
        return NextResponse.json({
          ok: result.ok,
          order: safeOrder,
          status: result.status,
          attemptsRemaining: result.attemptsRemaining,
          ...(result.error ? { error: result.error } : {}),
        });
      }

      if (subAction === 'delivery-code/reset') {
        const { order } = await resetDeliveryCodeOnDb({
          adminDb,
          serverTs: FieldValue.serverTimestamp(),
          orderId,
          actor: { uid: user.uid, role, name: user.displayName },
        });
        const safeOrder = { ...order };
        delete safeOrder.deliveryCode;
        delete safeOrder.deliveryCodeHash;
        return NextResponse.json({ ok: true, order: safeOrder });
      }

      const persistedProof =
        subAction === 'declare-payment'
          ? await normalizeAndPersistPaymentProof(orderId, body?.proof)
          : undefined;
      const previousProofUrls = collectOrderProofUrls(existingData);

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
              if (current.deliveryProof?.verified || current.deliveryProof?.status === 'confirmed') {
                throw new AuthError('Le code de livraison a déjà été validé pour cette commande.', 400);
              }
              const code = String(randomInt(100000, 1000000));
              const nowIso = new Date().toISOString();
              return {
                updates: {
                  ...(current.status === 'archive' ? { status: 'livraison_client' } : {}),
                  deliveryCode: code,
                  deliveryCodeSentAt: FieldValue.serverTimestamp(),
                  deliveryCodeAttempts: 0,
                  deliveryProof: {
                    ...(current.deliveryProof || {}),
                    status: 'to_verify',
                    verified: false,
                    codeSentAt: nowIso,
                    sentChannels: ['email', 'app'],
                    attempts: 0,
                    maxAttempts: 3,
                    locked: false,
                  },
                },
                changedFields: [
                  ...(current.status === 'archive' ? ['status'] : []),
                  'deliveryCodeSentAt',
                  'deliveryProof',
                ],
              };
            }
            if (subAction === 'delivery-code/verify') {
              const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '').slice(0, 6) : '';
              if (code.length !== 6) throw new AuthError('Code à 6 chiffres requis.', 400);
              const matched = Boolean(current.deliveryCode && code === String(current.deliveryCode));
              const nowIso = new Date().toISOString();
              const nextAttempts = (Number(current.deliveryCodeAttempts) || 0) + 1;
              return {
                updates: matched
                  ? {
                      receiptConfirmed: true,
                      deliveryCodeVerifiedAt: FieldValue.serverTimestamp(),
                      deliveryProof: {
                        ...(current.deliveryProof || {}),
                        status: 'confirmed',
                        verified: true,
                        verifiedCode: code,
                        verifiedAt: nowIso,
                        verificationMethod: 'client_code',
                        locked: false,
                      },
                    }
                  : {
                      deliveryCodeAttempts: nextAttempts,
                      deliveryProof: {
                        ...(current.deliveryProof || {}),
                        status: 'to_verify',
                        verified: false,
                        attempts: nextAttempts,
                        maxAttempts: 3,
                        locked: nextAttempts >= 3,
                      },
                    },
                changedFields: matched
                  ? ['receiptConfirmed', 'deliveryProof']
                  : ['deliveryCodeAttempts', 'deliveryProof'],
              };
            }
            if (subAction === 'delivery-code/reset') {
              if (role !== 'admin' && role !== 'commercial') {
                throw new AuthError('Action réservée à l’administrateur ou au commercial.', 403);
              }
              return {
                updates: {
                  deliveryCode: null,
                  deliveryCodeSentAt: null,
                  deliveryCodeVerifiedAt: null,
                  deliveryCodeAttempts: 0,
                  deliveryCodeLocked: false,
                  receiptConfirmed: false,
                  deliveryProof: null,
                },
                changedFields: [
                  'deliveryCode',
                  'deliveryCodeSentAt',
                  'deliveryCodeVerifiedAt',
                  'deliveryCodeAttempts',
                  'deliveryCodeLocked',
                  'receiptConfirmed',
                  'deliveryProof',
                ],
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
              const nowIso = new Date().toISOString();
              const existingOrderNum =
                typeof current.orderNumber === 'string' ? current.orderNumber.trim() : '';
              const derivedOrderNumber = existingOrderNum
                ? existingOrderNum
                : `CMD-${String(current.number || orderId).replace(/^EST-/i, '')}`;
              const nextPerms = {
                ...(current.sharePermissions || {}),
                ...(body?.supplierPermissions ? { supplier: body.supplierPermissions } : {}),
                ...(body?.forwarderPermissions ? { forwarder: body.forwarderPermissions } : {}),
                ...(body?.destination ? { destination: body.destination } : {}),
              };
              const updates: Record<string, any> = {
                status: 'fournisseur',
                supplierStatus: current.supplierStatus || 'a_preparer',
                orderNumber: derivedOrderNumber,
                orderCreatedAt: current.orderCreatedAt || nowIso,
                sharePermissions: nextPerms,
                ...(body?.destination ? { deliveryDestination: body.destination } : {}),
                ...(body?.sendToSupplier && body?.supplierId
                  ? {
                      supplierId: String(body.supplierId),
                      ...(body?.supplierName ? { supplierName: String(body.supplierName) } : {}),
                    }
                  : {}),
                ...(body?.sendToForwarder && body?.forwarderId
                  ? { forwarderId: String(body.forwarderId) }
                  : {}),
                ...(typeof body?.note === 'string' && body.note.trim()
                  ? { supplierInstructions: body.note.trim() }
                  : {}),
              };
              return {
                updates,
                changedFields: Object.keys(updates),
              };
            }
            if (subAction === 'payment-status' || subAction === 'transfer-decision' || subAction === 'risk-approval/decide') {
              if (role !== 'admin') {
                throw new AuthError('Action réservée à l’administrateur.', 403);
              }
            }
            if (subAction === 'payment-not-received' && role !== 'admin' && role !== 'commercial') {
              throw new AuthError('Action réservée à l’administrateur ou au commercial.', 403);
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
            if (subAction === 'declare-payment') {
              const nowIso = new Date().toISOString();
              const reqId = typeof body?.requestId === 'string' ? body.requestId.trim() : '';
              const note = typeof body?.note === 'string' ? body.note.trim() : '';
              const proof = persistedProof;

              const existingReqs = Array.isArray(current.paymentRequests)
                ? [...current.paymentRequests]
                : [];
              let matched = false;
              const nextReqs = existingReqs.map((r: any) => {
                const isTarget = reqId
                  ? r?.id === reqId
                  : !matched && r?.status === 'en_attente';
                if (!isTarget) return r;
                matched = true;
                return {
                  ...r,
                  status: 'declare',
                  declaredAt: nowIso,
                  declaredBy:
                    String(
                      current?.client?.name ||
                        current?.client?.company ||
                        user.displayName ||
                        'Client'
                    ),
                  ...(note ? { declaredNote: note } : {}),
                  ...(proof ? { declaredProof: proof } : {}),
                };
              });

              return {
                updates: {
                  paymentDeclared: true,
                  paymentDeclaredAt: nowIso,
                  paymentStatus: 'paiement_declare',
                  paymentRequests: nextReqs,
                  ...(note ? { paymentDeclarationNote: note } : {}),
                  ...(proof ? { paymentDeclarationProof: proof } : {}),
                },
                changedFields: [
                  'paymentDeclared',
                  'paymentStatus',
                  'paymentRequests',
                ],
              };
            }
            if (subAction === 'payment-status') {
              const nowIso = new Date().toISOString();
              const nextGroupStatus = typeof body?.nextStatus === 'string' ? body.nextStatus : 'en_attente';
              const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
              const mappedStatus =
                nextGroupStatus === 'paye'
                  ? 'paye'
                  : nextGroupStatus === 'paiement_declare'
                    ? 'paiement_declare'
                    : nextGroupStatus === 'acompte_verse'
                      ? 'partiellement_paye'
                      : 'en_attente';
              const existingReqs = Array.isArray(current.paymentRequests)
                ? [...current.paymentRequests]
                : [];
              const nextReqs =
                mappedStatus === 'en_attente'
                  ? existingReqs.map((r: any) => {
                      if (r?.status !== 'declare') return r;
                      const { declaredAt: _da, declaredBy: _db, declaredNote: _dn, declaredProof: _dp, ...rest } = r;
                      return {
                        ...rest,
                        status: 'en_attente',
                        ...(reason ? { lastRejectionReason: reason, lastRejectedAt: nowIso } : {}),
                      };
                    })
                  : existingReqs;
              return {
                updates: {
                  paymentStatus: mappedStatus,
                  paymentConfirmed: mappedStatus === 'paye',
                  paymentDeclared: mappedStatus === 'paiement_declare',
                  paymentRequests: nextReqs,
                  ...(reason ? { lastPaymentRejectionReason: reason, lastPaymentRejectedAt: nowIso } : {}),
                },
                changedFields: ['paymentStatus', 'paymentRequests'],
              };
            }
            if (subAction === 'payment-not-received') {
              const nowIso = new Date().toISOString();
              const reason =
                typeof body?.reason === 'string' && body.reason.trim()
                  ? body.reason.trim()
                  : 'Paiement non reçu ou justificatif illisible';
              const existingReqs = Array.isArray(current.paymentRequests)
                ? [...current.paymentRequests]
                : [];
              const nextReqs = existingReqs.map((r: any) => {
                if (r?.status !== 'declare') return r;
                const { declaredAt: _da, declaredBy: _db, declaredNote: _dn, declaredProof: _dp, ...rest } = r;
                return {
                  ...rest,
                  status: 'en_attente',
                  lastRejectionReason: reason,
                  lastRejectedAt: nowIso,
                };
              });
              return {
                updates: {
                  paymentDeclared: false,
                  paymentStatus: 'en_attente',
                  paymentRequests: nextReqs,
                  paymentDeclarationNote: '',
                  paymentDeclarationProof: FieldValue.delete(),
                  lastPaymentRejectionReason: reason,
                  lastPaymentRejectedAt: nowIso,
                  clientPaymentNotice: {
                    body: `Paiement non confirmé : ${reason}. Merci de vérifier votre virement ou de déposer un justificatif plus lisible depuis votre espace client.`,
                    senderName: user.displayName || 'Équipe PixiaTech',
                    createdAt: nowIso,
                  },
                },
                changedFields: ['paymentDeclared', 'paymentStatus', 'paymentRequests', 'lastPaymentRejectionReason'],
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
      const rawUpdated = updated.data() || {};
      const order = {
        id: updated.id,
        ...rawUpdated,
        mode: normalizeOrderMode(rawUpdated.mode),
      } as Record<string, any>;
      if (
        subAction === 'payment-not-received' ||
        subAction === 'payment-status' ||
        subAction === 'declare-payment'
      ) {
        const currentProofUrls = collectOrderProofUrls(order);
        const orphaned = Array.from(previousProofUrls).filter((u) => !currentProofUrls.has(u));
        if (orphaned.length > 0) {
          void deletePaymentProofsFromStorage(orphaned);
        }
      }
      if (subAction === 'payment-not-received' && body?.sendEmail) {
        const clientEmail = String(order?.client?.email || order?.email || '').trim();
        if (clientEmail && clientEmail.includes('@')) {
          try {
            const smtpConfig = await getSmtpConfig();
            if (smtpConfig.enabled && smtpConfig.host && smtpConfig.user) {
              const transporter = getTransporter(smtpConfig);
              if (transporter) {
                const origin = resolvePublicOrigin(req);
                let token =
                  typeof order.customerProvisionalToken === 'string'
                    ? order.customerProvisionalToken.trim()
                    : '';
                if (!token && order.customerId) {
                  const custSnap = await adminDb
                    .collection('customers')
                    .doc(String(order.customerId))
                    .get();
                  if (custSnap.exists) {
                    token = String(custSnap.data()?.provisionalToken || '').trim();
                  }
                }
                const accessLink = token
                  ? `${origin}/api/estimation-new/client/access?token=${encodeURIComponent(token)}&next=${encodeURIComponent('/mon-compte?tab=orders')}`
                  : `${origin}/mon-compte?tab=orders`;
                const refLabel = String(order.orderNumber || order.number || orderId);
                const reasonText =
                  typeof body?.reason === 'string' && body.reason.trim()
                    ? body.reason.trim()
                    : 'Paiement non reçu ou justificatif illisible';
                const clientName = String(
                  order?.client?.name || order?.client?.company || 'Client'
                );
                await transporter.sendMail({
                  from: smtpConfig.fromEmail || smtpConfig.user,
                  to: clientEmail,
                  subject: `Action requise : paiement non confirmé — Dossier ${refLabel} · PixiaTech`,
                  text: `Bonjour ${clientName},\n\nNous n'avons pas pu confirmer votre règlement pour le dossier ${refLabel}.\nMotif : ${reasonText}\n\nAccédez à votre espace client pour renvoyer votre justificatif ou effectuer le paiement :\n${accessLink}\n\nCordialement,\nPixiaTech`,
                  html: buildEmailHtmlFromTemplate(
                    `Bonjour ${clientName},\n\nNous n'avons pas pu confirmer votre règlement pour le dossier ${refLabel}.\n\nMotif indiqué : ${reasonText}\n\nCliquez ci-dessous pour accéder à votre espace client et renvoyer un justificatif plus net ou effectuer le règlement :`,
                    accessLink,
                    'Accéder à mon espace client'
                  ),
                });
              }
            }
          } catch {
            // Non-blocking email notification
          }
        }
      }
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
        const otpCode = String(order.deliveryCode || '');
        let recipientEmail = String(order.client?.email || order.customerEmail || '').trim();
        let clientName = String(order.client?.name || order.client?.company || 'Client').trim();
        let provisionalToken = '';
        if (order.customerId) {
          try {
            const custSnap = await adminDb.collection('customers').doc(String(order.customerId)).get();
            if (custSnap.exists) {
              const cd = custSnap.data() || {};
              if (!recipientEmail && typeof cd.email === 'string') recipientEmail = cd.email.trim();
              if ((!clientName || clientName === 'Client') && typeof cd.displayName === 'string') {
                clientName = cd.displayName.trim();
              }
              if (typeof cd.provisionalToken === 'string') provisionalToken = cd.provisionalToken;
            }
          } catch {
            // Ignore customer lookup fallback failure
          }
        }
        let emailSent = false;
        if (recipientEmail && otpCode) {
          try {
            const smtpConfig = await getSmtpConfig();
            if (smtpConfig.enabled && smtpConfig.host && smtpConfig.user) {
              const transporter = getTransporter(smtpConfig);
              if (transporter) {
                const orderRef = String(order.orderNumber || order.number || order.id);
                const origin = resolvePublicOrigin(req);
                const portalUrl = provisionalToken
                  ? `${origin}/mon-compte?acces=${encodeURIComponent(provisionalToken)}`
                  : `${origin}/mon-compte`;
                const textBody = [
                  `Bonjour ${clientName},`,
                  '',
                  `Voici votre code personnel à 6 chiffres pour confirmer la livraison de votre commande ${orderRef} :`,
                  '',
                  `Code de confirmation : ${otpCode}`,
                  '',
                  `Ce code est strictement personnel. Saisissez-le dans votre espace client pour valider la réception de votre commande.`,
                  '',
                  `Accéder à mon espace client : ${portalUrl}`,
                ].join('\n');
                const otpHtml = `
                  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#09090b; color:#f4f4f5; padding:32px 20px;">
                    <div style="max-width:520px; margin:0 auto; background:#111216; border:1px solid rgba(255,255,255,0.1); border-radius:18px; padding:28px;">
                      <p style="margin:0 0 8px; font-size:12px; letter-spacing:0.08em; text-transform:uppercase; color:#fb923c; font-weight:700;">PixiaTech · Confirmation de livraison</p>
                      <h2 style="margin:0 0 14px; font-size:20px; color:#ffffff;">Bonjour ${clientName},</h2>
                      <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#d4d4d8;">
                        Voici votre code personnel à 6 chiffres pour confirmer la livraison de votre commande <strong>${orderRef}</strong> :
                      </p>
                      <div style="text-align:center; margin:24px 0;">
                        <div style="display:inline-block; padding:18px 30px; border-radius:14px; border:2px solid #f59e0b; background:#18181b; font-family:'Courier New', Courier, monospace; font-size:32px; font-weight:700; letter-spacing:10px; color:#ffffff; user-select:all; -webkit-user-select:all;">
                          ${otpCode}
                        </div>
                        <p style="margin:10px 0 0; font-size:12px; color:#a1a1aa;">Sélectionnez ou double-cliquez sur le code ci-dessus pour le copier.</p>
                      </div>
                      <p style="margin:0 0 22px; font-size:13px; line-height:1.5; color:#a1a1aa;">
                        Ce code est strictement personnel et n’est jamais visible par nos équipes.
                      </p>
                      <div style="text-align:center;">
                        <a href="${portalUrl}" style="display:inline-block; padding:12px 24px; border-radius:9999px; background:#f59e0b; color:#09090b; font-weight:700; font-size:13px; text-decoration:none;">Confirmer ma livraison</a>
                      </div>
                    </div>
                  </div>
                `;
                await transporter.sendMail({
                  from: smtpConfig.fromEmail || smtpConfig.user,
                  to: recipientEmail,
                  subject: `Code de confirmation de livraison (${otpCode}) — ${orderRef}`,
                  text: textBody,
                  html: otpHtml,
                });
                emailSent = true;
              }
            }
          } catch {
            emailSent = false;
          }
        }
        return NextResponse.json({
          order,
          sentChannels: emailSent ? ['email', 'app'] : ['app'],
          emailSent,
          sentAt: new Date().toISOString(),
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
      if (subAction === 'delivery-code/reset') {
        return NextResponse.json({ ok: true, order });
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

    if (path === 'permissions/defaults') {
      const baseDefaults = createDefaultSharePermissionsConfig();
      if (method === 'GET') {
        const data = (await getSettingsDoc('permissions_defaults', {})) as Record<string, any>;
        const defaults = {
          applyToAll: Boolean(data?.applyToAll ?? baseDefaults.applyToAll),
          supplier: { ...baseDefaults.supplier, ...(data?.supplier || {}) },
          forwarder: { ...baseDefaults.forwarder, ...(data?.forwarder || {}) },
        };
        return NextResponse.json({ defaults });
      }
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        if (role !== 'admin') {
          return jsonError('Seul l’administrateur peut modifier ces permissions.', 403);
        }
        const body = await req.json().catch(() => ({}));
        const rawDefaults = body?.defaults && typeof body.defaults === 'object' ? body.defaults : body;
        const defaults = {
          applyToAll: Boolean(rawDefaults?.applyToAll),
          supplier: { ...baseDefaults.supplier, ...(rawDefaults?.supplier || {}) },
          forwarder: { ...baseDefaults.forwarder, ...(rawDefaults?.forwarder || {}) },
        };
        await saveSettingsDoc('permissions_defaults', defaults);
        if (defaults.applyToAll) {
          const ordersSnap = await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).limit(300).get();
          const batch = adminDb.batch();
          let updatedCount = 0;
          for (const d of ordersSnap.docs) {
            const data = d.data() || {};
            if (data.sharePermissions?.isException === true) continue;
            batch.set(
              d.ref,
              {
                sharePermissions: {
                  ...(data.sharePermissions || {}),
                  supplier: defaults.supplier,
                  forwarder: defaults.forwarder,
                  isException: false,
                },
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
            updatedCount += 1;
          }
          if (updatedCount > 0) {
            await batch.commit();
          }
        }
        return NextResponse.json({ ok: true, defaults });
      }
    }

    // Live contract data endpoint (never serves pre-generated contractUrl)
    const contractDataMatch = path.match(/^orders\/([^/]+)\/contract-data$/);
    if (contractDataMatch && method === 'GET') {
      const rawOrderId = decodeURIComponent(contractDataMatch[1]);
      const colonIdx = rawOrderId.indexOf(':');
      const colName = colonIdx > 0 ? rawOrderId.slice(0, colonIdx) : ESTIMATION_NEW_ORDERS_COLLECTION;
      const docId = colonIdx > 0 ? rawOrderId.slice(colonIdx + 1) : rawOrderId;

      const [primarySnap, fallbackSnap, settingsSnap] = await Promise.all([
        adminDb.collection(colName).doc(docId).get().catch(() => null),
        colName !== 'quotes' ? adminDb.collection('quotes').doc(docId).get().catch(() => null) : Promise.resolve(null),
        adminDb.collection('settings').doc('main').get().catch(() => null),
      ]);

      const primary = primarySnap?.exists ? primarySnap.data() || {} : {};
      const fallback = fallbackSnap?.exists ? fallbackSnap.data() || {} : {};
      const settingsData = settingsSnap?.exists ? settingsSnap.data() || {} : {};

      const toIsoSafe = (v: any): string | null => {
        if (!v) return null;
        if (typeof v === 'string') return v;
        if (typeof v?.toDate === 'function') return v.toDate().toISOString();
        return null;
      };

      const signatureDataUrl =
        (typeof primary.signatureDataUrl === 'string' && primary.signatureDataUrl.trim()) ||
        (typeof fallback.signatureDataUrl === 'string' && fallback.signatureDataUrl.trim()) ||
        (typeof primary.rentalContract?.signatureDataUrl === 'string' && primary.rentalContract.signatureDataUrl.trim()) ||
        null;

      const signedAt =
        toIsoSafe(primary.signedAt) ||
        toIsoSafe(fallback.signedAt) ||
        toIsoSafe(primary.contractSignedAt) ||
        toIsoSafe(primary.rentalContract?.signedAt) ||
        toIsoSafe(primary.createdAt) ||
        toIsoSafe(fallback.createdAt) ||
        null;

      const rawCompanySig =
        (typeof settingsData.estimationFlow?.companySignatureDataUrl === 'string' &&
          settingsData.estimationFlow.companySignatureDataUrl.trim()) ||
        (typeof settingsData.companySignatureDataUrl === 'string' &&
          settingsData.companySignatureDataUrl.trim()) ||
        null;

      return NextResponse.json({
        signatureDataUrl,
        signedAt,
        companySignatureDataUrl: rawCompanySig,
        rentalContractTemplate:
          typeof settingsData.rentalContractTemplate === 'string' && settingsData.rentalContractTemplate.trim()
            ? settingsData.rentalContractTemplate
            : null,
      });
    }

    // Admin/commercial requests client to sign or re-sign rental contract
    const requestResignMatch = path.match(/^orders\/([^/]+)\/request-resign$/);
    if (requestResignMatch && method === 'POST') {
      if (role !== 'admin' && role !== 'commercial') {
        return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
      }
      const rawOrderId = decodeURIComponent(requestResignMatch[1]);
      const colonIdx = rawOrderId.indexOf(':');
      const colName = colonIdx > 0 ? rawOrderId.slice(0, colonIdx) : ESTIMATION_NEW_ORDERS_COLLECTION;
      const docId = colonIdx > 0 ? rawOrderId.slice(colonIdx + 1) : rawOrderId;
      const nowIso = new Date().toISOString();

      const updatePayload = {
        contractResignRequested: true,
        contractResignRequestedAt: nowIso,
        contractResignRequestedBy: user.email || user.uid || 'admin',
        updatedAt: nowIso,
      };

      const targets = [adminDb.collection(colName).doc(docId)];
      if (colName !== 'quotes') {
        targets.push(adminDb.collection('quotes').doc(docId));
      }
      if (colName !== ESTIMATION_NEW_ORDERS_COLLECTION) {
        targets.push(adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(docId));
      }

      await Promise.all(
        targets.map(async (ref) => {
          const snap = await ref.get().catch(() => null);
          if (snap?.exists) {
            await ref.set(updatePayload, { merge: true });
          }
        })
      );

      return NextResponse.json({
        ok: true,
        contractResignRequested: true,
        contractResignRequestedAt: nowIso,
      });
    }

    // Client (or admin) submits/re-submits digital signature for rental contract
    const signContractMatch = path.match(/^orders\/([^/]+)\/sign-contract$/);
    if (signContractMatch && method === 'POST') {
      const rawOrderId = decodeURIComponent(signContractMatch[1]);
      const colonIdx = rawOrderId.indexOf(':');
      const colName = colonIdx > 0 ? rawOrderId.slice(0, colonIdx) : ESTIMATION_NEW_ORDERS_COLLECTION;
      const docId = colonIdx > 0 ? rawOrderId.slice(colonIdx + 1) : rawOrderId;

      const body = await req.json().catch(() => ({}));
      const signatureDataUrl = typeof body?.signatureDataUrl === 'string' ? body.signatureDataUrl.trim() : '';
      const signedBy = typeof body?.signedBy === 'string' ? body.signedBy.trim() : '';

      if (!signatureDataUrl || !signatureDataUrl.startsWith('data:image/')) {
        return NextResponse.json({ error: 'Signature numérique invalide ou vide.' }, { status: 400 });
      }

      const primaryRef = adminDb.collection(colName).doc(docId);
      const primarySnap = await primaryRef.get().catch(() => null);
      const primaryData = primarySnap?.exists ? primarySnap.data() || {} : {};
      const orderEmail = String(
        primaryData.client?.email || primaryData.email || primaryData.customerEmail || ''
      )
        .trim()
        .toLowerCase();

      if (
        role !== 'admin' &&
        role !== 'commercial' &&
        user.email &&
        orderEmail &&
        user.email.trim().toLowerCase() !== orderEmail
      ) {
        return NextResponse.json({ error: 'Accès refusé pour ce dossier.' }, { status: 403 });
      }

      const nowIso = new Date().toISOString();
      const rentalContract = {
        ...(primaryData.rentalContract && typeof primaryData.rentalContract === 'object'
          ? primaryData.rentalContract
          : {}),
        signedAt: nowIso,
        signedBy:
          signedBy ||
          primaryData.client?.name ||
          primaryData.clientName ||
          primaryData.customerName ||
          user.email ||
          'Client',
        signatureDataUrl,
      };

      const updatePayload = {
        signatureDataUrl,
        signedAt: nowIso,
        contractSignedAt: nowIso,
        contractSigned: true,
        contractResignRequested: false,
        rentalContract,
        updatedAt: nowIso,
      };

      const targets = [primaryRef];
      if (colName !== 'quotes') {
        targets.push(adminDb.collection('quotes').doc(docId));
      }
      if (colName !== ESTIMATION_NEW_ORDERS_COLLECTION) {
        targets.push(adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(docId));
      }

      await Promise.all(
        targets.map(async (ref) => {
          const snap = await ref.get().catch(() => null);
          if (snap?.exists) {
            await ref.set(updatePayload, { merge: true });
          }
        })
      );

      return NextResponse.json({
        ok: true,
        signedAt: nowIso,
        contractSigned: true,
        contractResignRequested: false,
        rentalContract,
      });
    }

    // Invoice PDF config (separate from Estimation PDF settings)
    if (path === 'invoice-pdf-config') {
      const { DEFAULT_INVOICE_PDF_CONFIG } = await import('@/lib/estimation-new/shared/invoicePdfSettings');
      const docRef = adminDb.collection('settings').doc('pdf_invoice');
      if (method === 'GET') {
        const snap = await docRef.get();
        const raw = snap.exists ? snap.data() || {} : {};
        const config = {
          ...DEFAULT_INVOICE_PDF_CONFIG,
          ...(raw.newInvoiceConfig && typeof raw.newInvoiceConfig === 'object' ? raw.newInvoiceConfig : {}),
        };
        return NextResponse.json({ config });
      }
      if (method === 'POST' || method === 'PUT') {
        if (role !== 'admin') {
          return jsonError('Accès réservé à l’administrateur.', 403);
        }
        const body = await req.json().catch(() => ({}));
        const nextConfig =
          body?.config && typeof body.config === 'object'
            ? { ...DEFAULT_INVOICE_PDF_CONFIG, ...body.config }
            : DEFAULT_INVOICE_PDF_CONFIG;
        await docRef.set({ newInvoiceConfig: nextConfig }, { merge: true });
        return NextResponse.json({ ok: true, config: nextConfig });
      }
    }

    // 4. Settings (permissions, general, arrival-issue, email-templates, margin-settings, tracking-presets)
    if (
      path === 'settings/permissions' ||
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

    // 5. Calls & Corrections (strictly scoped by orderId, never by customerId)
    if (path === 'calls') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      if (method === 'GET') {
        const orderIdParam = req.nextUrl.searchParams.get('orderId')?.trim();
        const limitParam = Math.min(Math.max(Number(req.nextUrl.searchParams.get('limit') || 200) || 200, 1), 500);
        const colRef = adminDb.collection(CALLS_COLLECTION);
        const snap = orderIdParam
          ? await colRef.where('orderId', '==', orderIdParam).limit(limitParam).get()
          : await colRef.limit(limitParam).get();
        return NextResponse.json({ calls: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
      }
      if (method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
        if (!orderId) {
          return jsonError('Identifiant d’estimation (orderId) requis pour enregistrer un appel.', 400);
        }
        const nowIso = new Date().toISOString();
        const docPayload = {
          ...body,
          orderId,
          createdBy: user.uid,
          createdAtIso: nowIso,
          createdAt: FieldValue.serverTimestamp(),
        };
        const docRef = await adminDb.collection(CALLS_COLLECTION).add(docPayload);
        return NextResponse.json({
          ok: true,
          id: docRef.id,
          call: { id: docRef.id, ...body, orderId, createdBy: user.uid, createdAt: nowIso },
        });
      }
    }

    // Permanent deletion of a single order or bulk orders + all linked calls, reminders, audit, notifications
    const deleteSingleOrderWithLinkedData = async (rawOrderId: string) => {
      const idCandidates = new Set<string>([rawOrderId]);
      const colonIdx = rawOrderId.indexOf(':');
      let targetCol = ESTIMATION_NEW_ORDERS_COLLECTION;
      let docId = rawOrderId;
      if (colonIdx > 0) {
        const prefix = rawOrderId.slice(0, colonIdx);
        const suffix = rawOrderId.slice(colonIdx + 1);
        if (['quotes', 'sale_orders', 'rental_orders', ESTIMATION_NEW_ORDERS_COLLECTION].includes(prefix)) {
          targetCol = prefix;
          docId = suffix;
          idCandidates.add(suffix);
        }
      }

      const idList = Array.from(idCandidates).filter(Boolean).slice(0, 10);

      // Delete primary order doc (and materialized copy in estimation_new_orders if legacy)
      await adminDb.collection(targetCol).doc(docId).delete().catch(() => {});
      if (targetCol !== ESTIMATION_NEW_ORDERS_COLLECTION) {
        await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(rawOrderId).delete().catch(() => {});
        await adminDb.collection(ESTIMATION_NEW_ORDERS_COLLECTION).doc(docId).delete().catch(() => {});
      }

      // Delete all linked calls & reminders
      let deletedCalls = 0;
      for (const candidateId of idList) {
        const callsSnap = await adminDb
          .collection(CALLS_COLLECTION)
          .where('orderId', '==', candidateId)
          .get();
        if (!callsSnap.empty) {
          const batch = adminDb.batch();
          callsSnap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
          deletedCalls += callsSnap.size;
        }
      }

      // Delete all linked audit entries (estimation_new_audit & audit_events)
      for (const candidateId of idList) {
        const [auditSnap1, auditSnap2, globalAuditSnap] = await Promise.all([
          adminDb.collection(AUDIT_COLLECTION).where('orderId', '==', candidateId).get(),
          adminDb.collection(AUDIT_COLLECTION).where('estimationId', '==', candidateId).get(),
          adminDb.collection('audit_events').where('documentId', '==', candidateId).get(),
        ]);
        const refs = [...auditSnap1.docs, ...auditSnap2.docs, ...globalAuditSnap.docs];
        if (refs.length > 0) {
          const batch = adminDb.batch();
          refs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }

      // Delete all linked notifications
      for (const candidateId of idList) {
        const [notifSnap1, notifSnap2] = await Promise.all([
          adminDb.collection('notifications').where('estimationId', '==', candidateId).get(),
          adminDb.collection('notifications').where('orderId', '==', candidateId).get(),
        ]);
        const refs = [...notifSnap1.docs, ...notifSnap2.docs];
        if (refs.length > 0) {
          const batch = adminDb.batch();
          refs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }

      return { ok: true, deletedOrderId: rawOrderId, deletedCalls };
    };

    if (path === 'orders/delete-permanent-bulk' && method === 'POST') {
      if (role !== 'admin') {
        return jsonError('Seul l’administrateur peut supprimer définitivement des dossiers.', 403);
      }
      const body = await req.json().catch(() => ({}));
      const ids: string[] = Array.isArray(body?.ids)
        ? body.ids.filter((v: unknown): v is string => typeof v === 'string' && v.trim().length > 0)
        : [];
      const results = [];
      for (const id of ids) {
        results.push(await deleteSingleOrderWithLinkedData(id.trim()));
      }
      return NextResponse.json({ ok: true, count: results.length, results });
    }

    const deleteOrderMatch = path.match(/^orders\/([^/]+)$/);
    if (deleteOrderMatch && method === 'DELETE') {
      if (role !== 'admin' && role !== 'commercial') {
        return jsonError('Accès refusé.', 403);
      }
      const orderId = decodeURIComponent(deleteOrderMatch[1]);
      const result = await deleteSingleOrderWithLinkedData(orderId);
      return NextResponse.json(result);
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

    // 7. Real-time DeepL translation & supplier language preferences
    if (path === 'translate' && method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const text = typeof body?.text === 'string' ? body.text : '';
      const rawTarget = typeof body?.targetLang === 'string' ? body.targetLang.trim().toLowerCase() : 'fr';
      const rawSource = typeof body?.sourceLang === 'string' ? body.sourceLang.trim().toLowerCase() : null;
      if (!text.trim()) {
        return NextResponse.json({
          translated: false,
          originalText: text,
          translatedText: null,
          sourceLang: rawSource,
          targetLang: rawTarget,
          status: 'unavailable',
          errorCode: 'error',
        });
      }
      const apiKey = (process.env.DEEPL_API_KEY || '').trim();
      if (!apiKey) {
        return NextResponse.json({
          translated: false,
          originalText: text,
          translatedText: null,
          sourceLang: rawSource,
          targetLang: rawTarget,
          status: 'unavailable',
          errorCode: 'missing_key',
        });
      }
      const mapToDeepLTarget = (code: string): string => {
        if (code === 'zh' || code === 'zh-cn' || code === 'zh-hans') return 'ZH-HANS';
        if (code === 'zh-tw' || code === 'zh-hant') return 'ZH-HANT';
        if (code === 'en' || code === 'en-us' || code === 'en-gb') return code === 'en-gb' ? 'EN-GB' : 'EN-US';
        return code.toUpperCase();
      };
      const endpoint = apiKey.endsWith(':fx')
        ? 'https://api-free.deepl.com/v2/translate'
        : 'https://api.deepl.com/v2/translate';
      try {
        const params = new URLSearchParams();
        params.append('text', text);
        params.append('target_lang', mapToDeepLTarget(rawTarget));
        if (rawSource === 'fr') params.append('source_lang', 'FR');
        const dlRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `DeepL-Auth-Key ${apiKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        });
        if (!dlRes.ok) {
          const errorCode =
            dlRes.status === 403 || dlRes.status === 401
              ? 'auth'
              : dlRes.status === 456
                ? 'quota'
                : dlRes.status === 429
                  ? 'rate_limit'
                  : 'error';
          return NextResponse.json({
            translated: false,
            originalText: text,
            translatedText: null,
            sourceLang: rawSource,
            targetLang: rawTarget,
            status: 'unavailable',
            errorCode,
          });
        }
        const dlJson = (await dlRes.json()) as {
          translations?: Array<{ text?: string; detected_source_language?: string }>;
        };
        const first = dlJson?.translations?.[0];
        const translatedText = typeof first?.text === 'string' ? first.text : '';
        if (!translatedText) {
          return NextResponse.json({
            translated: false,
            originalText: text,
            translatedText: null,
            sourceLang: rawSource,
            targetLang: rawTarget,
            status: 'unavailable',
            errorCode: 'error',
          });
        }
        return NextResponse.json({
          translated: true,
          originalText: text,
          translatedText,
          sourceLang: first?.detected_source_language?.toLowerCase() ?? rawSource,
          targetLang: rawTarget,
          status: 'translated',
        });
      } catch {
        return NextResponse.json({
          translated: false,
          originalText: text,
          translatedText: null,
          sourceLang: rawSource,
          targetLang: rawTarget,
          status: 'unavailable',
          errorCode: 'network',
        });
      }
    }

    if (path.startsWith('translation/')) {
      const apiKeyConfigured = Boolean((process.env.DEEPL_API_KEY || '').trim());
      const doc = (await getSettingsDoc('translation_config', {})) as Record<string, any>;
      const availableLanguageCodes: string[] = Array.isArray(doc?.availableLanguageCodes)
        ? doc.availableLanguageCodes
        : ['zh', 'en', 'fr'];
      const suppliers: Record<string, any> =
        doc?.suppliers && typeof doc.suppliers === 'object' ? doc.suppliers : {};

      if (path === 'translation/config' && method === 'GET') {
        return NextResponse.json({
          configured: apiKeyConfigured,
          availableLanguageCodes,
          suppliers,
        });
      }
      if (path === 'translation/supplier' && method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const supplierId = typeof body?.supplierId === 'string' ? body.supplierId.trim() : '';
        if (!supplierId) return jsonError('supplierId requis.', 400);
        const prev = suppliers[supplierId] || {};
        const nextPref = {
          languageCode:
            typeof body?.languageCode === 'string' && body.languageCode.trim()
              ? body.languageCode.trim().toLowerCase()
              : prev.languageCode || 'zh',
          translationEnabled:
            typeof body?.translationEnabled === 'boolean'
              ? body.translationEnabled
              : Boolean(prev.translationEnabled),
          updatedAt: new Date().toISOString(),
        };
        const nextSuppliers = { ...suppliers, [supplierId]: nextPref };
        await saveSettingsDoc('translation_config', {
          availableLanguageCodes,
          suppliers: nextSuppliers,
        });
        return NextResponse.json({ pref: nextPref, availableLanguageCodes });
      }
      if (path === 'translation/languages' && method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const code = typeof body?.code === 'string' ? body.code.trim().toLowerCase() : '';
        const nextLangs =
          code && !availableLanguageCodes.includes(code)
            ? [...availableLanguageCodes, code]
            : availableLanguageCodes;
        await saveSettingsDoc('translation_config', {
          availableLanguageCodes: nextLangs,
          suppliers,
        });
        return NextResponse.json({ availableLanguageCodes: nextLangs });
      }
      return NextResponse.json({
        configured: apiKeyConfigured,
        availableLanguageCodes,
        suppliers,
      });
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
