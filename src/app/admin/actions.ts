
'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { getFirebaseAdmin, isFirestoreFallbackError, isFirestoreNotFoundError } from '@/lib/firebase-admin';
import { requireAdminFresh, requireAdminOrCommercialFresh, requireRole } from '@/lib/auth-guards';
import { getStorage } from 'firebase-admin/storage';
import type { DocumentReference, DocumentSnapshot, Firestore, Query } from 'firebase-admin/firestore';
import { createHash } from 'crypto';
import nodemailer from 'nodemailer';
import { buildSupplierEmailHtml, buildSupplierEmailText } from '@/lib/email-templates';
import { getReasonLabel } from '@/lib/client-status';

import type { Product, Settings, DeliverySettings, LaborSettings, PdfSettings, ProductSpec, QuoteRequest, City, Locations, UserProfile, Theme, QuoteHistoryEntry, UserRole, QuoteDetails, WizardSettings, ActivityLogEntry, Dispute, PriceSnapshot } from '@/lib/types';
import { normalizePrice, computeDeliveryCost, computeLaborCost } from '@/lib/pricing-engine';
import { normalizeSearchText } from '@/lib/utils';
import {
  type InvoiceRequestSummary,
  type InvoiceItem,
  allocateInvoiceNumber,
  buildInvoiceItems,
  computeInvoiceAmounts,
  getCompanySnapshot,
} from '@/lib/invoices';
import { generateInvoicePdf, type InvoicePdfBuyer } from '@/lib/server-invoice-pdf';
import { getProfessionalInfo } from '@/lib/professional-info';
import { clearSettingsCache, clearThemeCache } from '@/app/actions/public-actions';
import {
  buildAuditEventPayload,
  inferQuoteActionType,
  type AuditActionType,
  type AuditDocumentType,
  type AuditEventRecord,
  type AuditFieldChange,
  type AuditModule,
} from '@/lib/audit-trail';
import {
  ASSISTANCE_COOKIE_NAME,
  getActiveAssistanceSession,
  signAssistanceToken,
  type AssistanceSessionInfo,
  type AssistanceTargetType,
} from '@/lib/assistance-session';

export interface ResellerLead {
  id: string;
  email: string;
  createdAt: string;
  notified: boolean;
}

export async function getResellerLeads(): Promise<ResellerLead[]> {
  const { adminDb } = getFirebaseAdmin();
  const snap = await adminDb.collection('reseller_leads').orderBy('createdAt', 'desc').get();
  return snap.docs.map(d => ({
    id: d.id,
    email: d.data().email as string,
    createdAt: d.data().createdAt as string,
    notified: d.data().notified as boolean,
  }));
}

export async function markResellerLeadNotified(id: string): Promise<void> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  await adminDb.collection('reseller_leads').doc(id).update({ notified: true });
}

export async function deleteResellerLead(id: string): Promise<void> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  await adminDb.collection('reseller_leads').doc(id).delete();
}

export interface Member {
  id: string;
  email: string;
  displayName: string;
  phone: string;
  createdAt: string;
  lastLoginAt: string;
  status: string;
  statusReason?: string;
}

function serializeMemberDate(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    const obj = val as { toDate?: () => Date; _seconds?: number; seconds?: number };
    if (typeof obj.toDate === 'function') {
      return obj.toDate().toISOString();
    }
    const sec = typeof obj._seconds === 'number' ? obj._seconds : obj.seconds;
    if (typeof sec === 'number') {
      return new Date(sec * 1000).toISOString();
    }
  }
  return '';
}

export async function getMembers(): Promise<Member[]> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  const snap = await adminDb.collection('customers').orderBy('createdAt', 'desc').get();
  return snap.docs.map(d => ({
    id: d.id,
    email: (d.data().email as string) || '',
    displayName: (d.data().displayName as string) || '',
    phone: (d.data().phone as string) || '',
    createdAt: serializeMemberDate(d.data().createdAt),
    lastLoginAt: serializeMemberDate(d.data().lastLoginAt),
    status: (d.data().status as string) || '',
    statusReason: (d.data().statusReason as string) || '',
  }));
}

export interface MembersCursor {
  id: string;
  createdAt: string;
}

export interface MembersSlice {
  items: Member[];
  /** Total de la collection, uniquement renseigné sur la 1re page. */
  total?: number;
  /** Passe à null quand il n'y a plus rien à charger. */
  cursor: MembersCursor | null;
  done: boolean;
}

function toMember(d: { id: string; data: () => Record<string, unknown> }): Member {
  const data = d.data();
  return {
    id: d.id,
    email: (data.email as string) || '',
    displayName: (data.displayName as string) || '',
    phone: (data.phone as string) || '',
    createdAt: serializeMemberDate(data.createdAt),
    lastLoginAt: serializeMemberDate(data.lastLoginAt),
    status: (data.status as string) || '',
    statusReason: (data.statusReason as string) || '',
  };
}

function buildMembersSlice(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>,
  total: number | undefined,
  pageSize: number,
): MembersSlice {
  const items = docs.map(toMember);
  if (items.length === 0) return { items, total, cursor: null, done: true };
  const reachedKnownEnd = total !== undefined && items.length >= total;
  const done = items.length < pageSize || reachedKnownEnd;
  const last = items[items.length - 1];
  return {
    items,
    total,
    cursor: done ? null : { id: last.id, createdAt: last.createdAt || '' },
    done,
  };
}

/**
 * 1re page des membres : requête ciblée (limit + ordre chronologique), curseur
 * opaque pour la page suivante + décompte total. Ne charge jamais toute la
 * collection `customers` en mémoire.
 */
export async function getMembersFirstPage(params: { pageSize?: number } = {}): Promise<MembersSlice> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 20));
  const [pageSnap, countSnap] = await Promise.all([
    adminDb.collection('customers').orderBy('createdAt', 'desc').limit(pageSize).get(),
    adminDb.collection('customers').count().get(),
  ]);
  return buildMembersSlice(pageSnap.docs, countSnap.data().count, pageSize);
}

/**
 * Pages suivantes : le curseur référence le dernier membre chargé. On
 * re-cherche ce document pour servir d'ancre `startAfter` (snapshot exact, sans
 * index composite). Si le membre a été supprimé entre-temps, on retombe sur une
 * borne stricte `createdAt <` ; le client dé-duplique les id éventuellement
 * répétés.
 */
export async function getMembersNextPage(params: { pageSize?: number; cursor: MembersCursor }): Promise<MembersSlice> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 20));

  let query: Query = adminDb.collection('customers').orderBy('createdAt', 'desc');
  const anchor = await adminDb.collection('customers').doc(params.cursor.id).get();
  if (anchor.exists) {
    query = query.startAfter(anchor);
  } else {
    query = query.where('createdAt', '<', params.cursor.createdAt);
  }

  const pageSnap = await query.limit(pageSize).get();
  return buildMembersSlice(pageSnap.docs, undefined, pageSize);
}

/**
 * Recherche ciblée sur Firestore (préfixe email minuscule / displayName, index
 * mono-champ automatiques). N'est appelée que lorsque la liste déjà chargée ne
 * suffit pas à satisfaire la recherche (sinon on filtre localement, voir le
 * composant page).
 */
export async function searchMembers(params: { query?: string; limit?: number } = {}): Promise<{ items: Member[]; total: number }> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  const q = (params.query ?? '').trim();
  const limit = Math.min(100, Math.max(1, params.limit ?? 50));
  if (!q) return { items: [], total: 0 };

  const qEmail = q.toLowerCase();
  const end = (s: string) => s + '\uf8ff';
  const [byEmail, byName] = await Promise.all([
    adminDb.collection('customers')
      .where('email', '>=', qEmail).where('email', '<=', end(qEmail)).limit(limit).get(),
    adminDb.collection('customers')
      .where('displayName', '>=', q).where('displayName', '<=', end(q)).limit(limit).get(),
  ]);

  const map = new Map<string, Member>();
  for (const d of byEmail.docs) map.set(d.id, toMember(d));
  for (const d of byName.docs) map.set(d.id, toMember(d));
  const items = Array.from(map.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { items, total: items.length };
}

export async function getOpenDisputeEmails(): Promise<string[]> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];
  // Ne rapatrie que les champs utiles : évite de charger les messages des litiges
  // sur la page membres (gros payload auparavant).
  const snap = await adminDb
    .collection('disputes')
    .where('status', 'in', ['open', 'in_progress'])
    .select('customerEmail')
    .get();
  const emails = new Set<string>();
  for (const d of snap.docs) {
    const email = d.data().customerEmail as string | undefined;
    if (email) emails.add(email);
  }
  return Array.from(emails);
}

export type CustomerStatus = 'active' | 'blocked' | 'disabled';

async function getRequesterEmail(): Promise<string> {
  const sessionCookie = (await cookies()).get('session')?.value;
  if (!sessionCookie) return '';
  try {
    const { adminAuth } = getFirebaseAdmin();
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    return decoded.email || decoded.uid || '';
  } catch {
    return '';
  }
}

export async function updateCustomerStatus(
  customerId: string,
  status: CustomerStatus,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireRole('admin', 'super_admin');
    const { adminDb, FieldValue } = getFirebaseAdmin();

    const customerRef = adminDb.collection('customers').doc(customerId);
    const snap = await customerRef.get();
    if (!snap.exists) return { success: false, error: 'Client introuvable.' };

    const by = await getRequesterEmail();
    const now = new Date().toISOString();

    const payload: Record<string, unknown> = { status, statusUpdatedAt: now };
    if (status === 'active') {
      payload.statusReason = FieldValue.delete();
      payload.statusUpdatedByEmail = FieldValue.delete();
    } else {
      payload.statusReason = (reason || '').trim() || null;
      payload.statusUpdatedByEmail = by || null;
    }
    await customerRef.update(payload);

    await logAdminActivity({
      action: status === 'blocked' ? 'Blocage client' : status === 'disabled' ? 'Désactivation client' : 'Réactivation client',
      category: 'user',
      details: `Client ${customerId} -> ${status}${by ? ` par ${by}` : ''}`,
    });

    revalidatePath('/admin/membres');
    return { success: true };
  } catch (error: any) {
    console.error('[updateCustomerStatus]', error);
    return { success: false, error: error.message || 'Erreur serveur.' };
  }
}

async function deleteDocsWhere(collectionName: string, field: string, value: string) {
  const { adminDb } = getFirebaseAdmin();
  const snap = await adminDb.collection(collectionName).where(field, '==', value).select().get();
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 450) {
    const batch = adminDb.batch();
    for (const d of docs.slice(i, i + 450)) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
}

type AdminDb = ReturnType<typeof getFirebaseAdmin>['adminDb'];

async function deleteCustomerData(adminDb: NonNullable<AdminDb>, id: string, email: string) {
  await deleteDocsWhere('sale_orders', 'customerId', id);
  await deleteDocsWhere('rental_orders', 'customerId', id);
  await deleteDocsWhere('invoices', 'customerId', id);
  await deleteDocsWhere('invoices', 'userId', id);
  if (email) {
    await deleteDocsWhere('disputes', 'customerEmail', email);
  }
  await adminDb.collection('customers').doc(id).delete();
}

export async function deleteCustomer(customerId: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireRole('admin', 'super_admin');
    const { adminDb } = getFirebaseAdmin();

    const customerRef = adminDb.collection('customers').doc(customerId);
    const snap = await customerRef.get();
    if (!snap.exists) return { success: false, error: 'Client introuvable.' };
    const email = (snap.data()?.email as string) || '';

    await deleteCustomerData(adminDb, customerId, email);

    await logAdminActivity({
      action: 'Suppression définitive client',
      category: 'user',
      details: `Client ${customerId}${email ? ` (${email})` : ''} supprimé avec ses données liées`,
    });

    revalidatePath('/admin/membres');
    return { success: true };
  } catch (error: any) {
    console.error('[deleteCustomer]', error);
    return { success: false, error: error.message || 'Erreur serveur.' };
  }
}

export async function bulkUpdateCustomerStatus(
  customerIds: string[],
  status: CustomerStatus
): Promise<{ success: boolean; updated: number; error?: string }> {
  try {
    await requireRole('admin', 'super_admin');
    const { adminDb, FieldValue } = getFirebaseAdmin();
    const ids = Array.from(new Set(customerIds)).filter(Boolean);
    if (ids.length === 0) return { success: true, updated: 0 };

    const by = await getRequesterEmail();
    const now = new Date().toISOString();

    for (let i = 0; i < ids.length; i += 450) {
      const batch = adminDb.batch();
      for (const id of ids.slice(i, i + 450)) {
        const payload: Record<string, unknown> = { status, statusUpdatedAt: now };
        if (status === 'active') {
          payload.statusReason = FieldValue.delete();
          payload.statusUpdatedByEmail = FieldValue.delete();
        } else {
          payload.statusReason = null;
          payload.statusUpdatedByEmail = by || null;
        }
        batch.update(adminDb.collection('customers').doc(id), payload);
      }
      await batch.commit();
    }

    await logAdminActivity({
      action: status === 'blocked' ? 'Blocage groupé de clients' : status === 'disabled' ? 'Désactivation groupée de clients' : 'Réactivation groupée de clients',
      category: 'user',
      details: `${ids.length} clients -> ${status}${by ? ` par ${by}` : ''}`,
    });

    revalidatePath('/admin/membres');
    return { success: true, updated: ids.length };
  } catch (error: any) {
    console.error('[bulkUpdateCustomerStatus]', error);
    return { success: false, updated: 0, error: error.message || 'Erreur serveur.' };
  }
}

export async function bulkDeleteCustomers(customerIds: string[]): Promise<{ success: boolean; deleted: number; error?: string }> {
  try {
    await requireRole('admin', 'super_admin');
    const { adminDb } = getFirebaseAdmin();
    const ids = Array.from(new Set(customerIds)).filter(Boolean);
    if (ids.length === 0) return { success: true, deleted: 0 };

    const refs = ids.map(id => adminDb.collection('customers').doc(id));
    const snaps = await adminDb.getAll(...refs);
    const by = await getRequesterEmail();

    let deleted = 0;
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const email = (snap.data()?.email as string) || '';
      await deleteCustomerData(adminDb, snap.id, email);
      deleted++;
    }

    await logAdminActivity({
      action: 'Suppression groupée de clients',
      category: 'user',
      details: `${deleted} clients supprimés avec leurs données liées${by ? ` par ${by}` : ''}`,
    });

    revalidatePath('/admin/membres');
    return { success: true, deleted };
  } catch (error: any) {
    console.error('[bulkDeleteCustomers]', error);
    return { success: false, deleted: 0, error: error.message || 'Erreur serveur.' };
  }
}
import { DEFAULT_PALETTES } from '@/lib/color-palettes';
import { DocumentData, Timestamp, QueryDocumentSnapshot, FieldPath } from 'firebase-admin/firestore';
import fr from '@/lib/locales/fr.json';
import en from '@/lib/locales/en.json';
import { getQuoteStats, updateStatsOnStatusChange, updateStatsOnDelete, resyncStats } from '@/lib/statsService';
import { getSmtpSettings as getSmtpSettingsDb, updateSmtpSettings as updateSmtpSettingsDb, getSmtpTransport } from '@/lib/smtpService';
import { getPayPalSettings as getPayPalSettingsDb, updatePayPalSettings as updatePayPalSettingsDb } from '@/lib/paypal-settings-service';
import type { PayPalSettingsUpdate } from '@/lib/paypal-settings-service';

type Locale = 'fr' | 'en';
const translations = { fr, en };

// --- Firestore Document IDs for Settings ---
const SETTINGS_DOC_ID = 'main';
const DELIVERY_DOC_ID = 'delivery';
const LABOR_DOC_ID = 'labor';
const PDF_SETTINGS_DOC_ID = 'pdf';
const WIZARD_SETTINGS_DOC_ID = 'wizard';

// --- In-memory TTL caches (shared across calls within the same server process) ---
let _settingsCache: { data: Settings; timestamp: number } | null = null;
const SETTINGS_CACHE_TTL_MS = 60_000; // 60 seconds

let _singleSessionCache: { value: boolean; timestamp: number } | null = null;
const SINGLE_SESSION_CACHE_TTL_MS = 30_000; // 30 seconds

let _themesCache: { data: Theme[]; timestamp: number } | null = null;
const THEMES_CACHE_TTL_MS = 120_000; // 2 minutes
let _activeThemeCache: { themeId: string; timestamp: number } | null = null;
const THEME_CACHE_TTL_MS = 60_000; // 60 seconds

// --- Session Actions ---

export async function createSession(idToken: string) {
  console.log('[Session Action] Starting session creation...');

  // 1. Guard: Admin SDK must be available
  let adminAuth: ReturnType<typeof getFirebaseAdmin>['adminAuth'];
  let adminDb: ReturnType<typeof getFirebaseAdmin>['adminDb'];
  try {
    const services = getFirebaseAdmin();
    adminAuth = services.adminAuth;
    adminDb = services.adminDb;
  } catch (sdkErr: any) {
    console.error('[Session Action] Firebase Admin SDK not available:', sdkErr);
    return { success: false, error: 'Firebase Admin SDK not initialized: ' + sdkErr.message };
  }

  if (!adminAuth) {
    console.error('[Session Action] adminAuth is null — check ADMIN_CLIENT_EMAIL / ADMIN_PRIVATE_KEY env vars');
    return { success: false, error: 'Authentication service not available.' };
  }

  try {
    // 2. Verify the id token
    console.log('[Session Action] Verifying idToken...');
    const decodedToken = await adminAuth.verifyIdToken(idToken);
    const uid = decodedToken.uid;
    console.log('[Session Action] idToken verified for uid:', uid);

    // 2b. Verify user is approved in Firestore before creating session
    if (adminDb) {
      const userDoc = await adminDb.collection('users').doc(uid).get();
      const userData = userDoc.data();
      if (!userDoc.exists || userData?.status !== 'approved') {
        console.warn('[Session Action] Login refused — user not approved:', uid);
        return { success: false, error: 'Your account has not been approved yet. Please wait for administrator approval.' };
      }
    }

    // 3. Read single-session setting — isolated so a Firestore hiccup can't abort login
    let isSingleSession = false;
    try {
      const settings = await getSettings();
      isSingleSession = settings?.isSingleSessionEnabled ?? false;
    } catch (settingsErr: any) {
      console.warn('[Session Action] Could not read settings, defaulting isSingleSession=false:', settingsErr.message);
    }

    // 4. Generate unique session token
    const sessionToken =
      crypto.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    const sessionCreatedAt = Date.now();

    // 5. Persist session token on user document (best-effort)
    if (adminDb) {
      try {
        await adminDb.collection('users').doc(uid).set(
          { sessionToken, sessionCreatedAt },
          { merge: true }
        );
        console.log('[Session Action] Session token stored in Firestore.');
      } catch (dbErr: any) {
        console.warn('[Session Action] Could not store sessionToken in Firestore (non-fatal):', dbErr.message);
      }
    }

    // 6. Create Firebase session cookie
    const expiresIn = 60 * 60 * 24 * 5 * 1000; // 5 days
    console.log('[Session Action] Creating Firebase session cookie...');
    const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn });
    console.log('[Session Action] Firebase session cookie created successfully.');

    // 7. Write cookies
    const isSecure = process.env.NODE_ENV === 'production';
    const cookieStore = await cookies();

    cookieStore.set('session', sessionCookie, {
      maxAge: expiresIn / 1000,
      httpOnly: true,
      secure: isSecure,
      path: '/',
      sameSite: 'lax',
    });

    cookieStore.set('sessionToken', `${sessionToken}:${sessionCreatedAt}`, {
      maxAge: expiresIn / 1000,
      httpOnly: true,
      secure: isSecure,
      path: '/',
      sameSite: 'lax',
    });

    console.log('[Session Action] Cookies set successfully. Session creation complete.');
    return { success: true, sessionToken };
  } catch (error: any) {
    // Détail complet côté serveur uniquement (jamais renvoyé au navigateur :
    // il peut contenir des URL de diagnostic Google, voire des fragments sensibles).
    console.error('[Session Action] Error creating session:', error?.code, error?.message, error);
    const code = typeof error?.code === 'string' ? error.code : '';
    const credentialIssue = /credential|auth\/internal-error|invalid_grant|adc/i.test(
      `${code} ${error?.message ?? ''}`
    );
    return {
      success: false,
      error: credentialIssue
        ? 'Session service temporarily unavailable. Please try again in a moment.'
        : 'Unable to create your session. Please try again.',
    };
  }
}

export async function loginAndRedirect(idToken: string) {
  const result = await createSession(idToken);
  if (result.success) {
    console.log('[loginAndRedirect] Session created, returning redirect');
    return { redirect: '/admin' as const };
  }
  console.log('[loginAndRedirect] Session creation failed:', result.error);
  return { error: result.error || 'Session creation failed.' };
}

interface UserStatusCheckResult {
  success: boolean;
  /**
   * true uniquement si Firestore a réellement répondu (document trouvé ou
   * absent). false = statut NON vérifié (panne, auth, configuration).
   */
  verified: boolean;
  status?: string;
  error?: string;
  reason?: 'ok' | 'not-found' | 'unavailable' | 'unauthenticated' | 'config' | 'unknown';
  code?: string;
  /** Détail technique pour les logs client — jamais affiché brut à l'utilisateur. */
  technical?: string;
}

export async function checkUserStatus(uid: string): Promise<UserStatusCheckResult> {
  console.log('[checkUserStatus Action] Verifying status for UID:', uid);

  let adminDb;
  try {
    ({ adminDb } = getFirebaseAdmin());
  } catch (initError: any) {
    console.error(
      '[checkUserStatus Action] Admin SDK unavailable:',
      initError?.code || 'ADMIN_INIT_FAILED',
      initError?.message
    );
    return {
      success: false,
      verified: false,
      reason: 'config',
      code: initError?.code || 'ADMIN_INIT_FAILED',
      error: 'Service temporarily unavailable. Please try again later.',
      technical: initError?.message || 'Firebase Admin SDK initialisation failed.',
    };
  }

  if (!adminDb) {
    console.error('[checkUserStatus Action] adminDb is not initialized');
    return {
      success: false,
      verified: false,
      reason: 'config',
      code: 'ADMIN_DB_UNAVAILABLE',
      error: 'Service temporarily unavailable. Please try again later.',
    };
  }

  try {
    const userDoc = await adminDb.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      // Firestore a répondu : le document est réellement absent.
      console.warn('[checkUserStatus Action] User document NOT FOUND for UID:', uid);
      return {
        success: false,
        verified: true,
        reason: 'not-found',
        code: 'USER_NOT_FOUND',
        error: 'Account not found.',
      };
    }
    const userData = userDoc.data();
    console.log('[checkUserStatus Action] User status found:', userData?.status || 'pending');
    return {
      success: true,
      verified: true,
      reason: 'ok',
      status: userData?.status || 'pending',
    };
  } catch (error: any) {
    const code = error?.code != null ? String(error.code) : undefined;
    console.error('[checkUserStatus Action] Error reading user document:', error?.code, error?.message);

    if (isFirestoreNotFoundError(error)) {
      return {
        success: false,
        verified: true,
        reason: 'not-found',
        code,
        error: 'Account not found.',
        technical: error?.message,
      };
    }

    const transient = isFirestoreFallbackError(error);
    return {
      success: false,
      verified: false,
      reason: transient ? 'unavailable' : 'unknown',
      code,
      error: 'Service temporarily unavailable. Please try again later.',
      technical: error?.message || String(error),
    };
  }
}

export async function logout() {
  const { adminAuth } = getFirebaseAdmin();
  const sessionCookie = (await cookies()).get('session')?.value;
  if (sessionCookie && adminAuth) {
    try {
      const decodedClaims = await adminAuth.verifySessionCookie(sessionCookie);
      if (!decodedClaims.original_admin_uid) {
        await adminAuth.revokeRefreshTokens(decodedClaims.sub);
      }
    } catch (error) {
      // Ignore errors
    }
  }
  (await cookies()).delete('session');
  (await cookies()).delete('sessionToken');
  redirect('/admin/login');
}

/** Clear stale session cookie without revoking tokens or redirecting.
 *  Used by the layout guard to break cookie/Firebase mismatch loops. */
export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete('session');
  cookieStore.delete('sessionToken');
  cookieStore.delete('client_session');
}

export async function revertImpersonation() {
  const { adminAuth } = getFirebaseAdmin();
  const sessionCookie = (await cookies()).get('session')?.value;

  if (!sessionCookie) return { success: false, error: "No active session." };

  try {
    const decodedClaims = await adminAuth.verifySessionCookie(sessionCookie, true);
    const originalAdminUid = decodedClaims.original_admin_uid;

    if (!originalAdminUid) {
      return { success: false, error: "This is not an impersonation session." };
    }

    const idToken = await adminAuth.createCustomToken(originalAdminUid);
    return { success: true, token: idToken };

  } catch (error: any) {
    console.error("Revert impersonation error:", error);
    return { success: false, error: error.message };
  }
}

export async function connectAsClient(customerId: string, customerEmail: string) {
  try {
    await requireRole('admin', 'super_admin');
    const { encrypt } = await import('@/lib/auth');
    const sessionToken = await encrypt(
      { customerId, email: customerEmail, type: 'client' },
      '12h'
    );
    (await cookies()).set('client_session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
  } catch (err) {
    console.error('[connectAsClient] Impossible de créer la session client:', err);
    redirect('/admin/membres');
  }
  redirect('/mon-compte/tableau-de-bord');
}


// --- Auth Actions ---

// Role to default avatar mapping
const DEFAULT_ROLE_AVATAR_MAP: Record<string, string> = {
  admin: '/bot-avatars/Admin.png',
  commercial: '/bot-avatars/Commercial.png',
  fournisseur: '/bot-avatars/Fournisseur.png',
};

function getDefaultAvatarForRole(role: string): string | null {
  return DEFAULT_ROLE_AVATAR_MAP[role] || null;
}

function isDefaultAvatar(photoURL: string): boolean {
  return Object.values(DEFAULT_ROLE_AVATAR_MAP).includes(photoURL);
}

async function ensureDefaultRoles() {
  const { adminDb } = getFirebaseAdmin();
  const rolesRef = adminDb.collection('roles');
  const rolesToEnsure = [
    { id: 'admin', name: 'Administrateur', color: '#ef4444', isDefault: true },
    { id: 'commercial', name: 'Commercial', color: '#f97316', isDefault: true },
    { id: 'fournisseur', name: 'Fournisseur', color: '#22c55e', isDefault: true },
  ];

  const batch = adminDb.batch();

  rolesToEnsure.forEach(role => {
    const roleRef = rolesRef.doc(role.id);
    batch.set(roleRef, { name: role.name, color: role.color, isDefault: role.isDefault }, { merge: true });
  });

  await batch.commit();
}

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  displayName: z.string().min(2),
  phone: z.string().min(1, 'Phone is required'),
  description: z.string().optional(),
  setupToken: z.string().optional(),
});

function formatPhoneNumber(phone?: string): string | undefined {
  if (!phone) return undefined;

  const digitsOnly = phone.replace(/\s/g, '');

  // If it's a French number starting with 0, replace with +33
  if (digitsOnly.startsWith('0') && digitsOnly.length === 10) {
    return `+33${digitsOnly.substring(1)}`;
  }

  // If it already seems to be in E.164 format, return as is
  if (digitsOnly.startsWith('+')) {
    return digitsOnly;
  }

  // For other cases, you might want to return as is or handle differently
  // For now, we return it, but Firebase might reject it if not E.164
  return phone;
}

export async function registerUser(data: unknown) {
  const result = registerSchema.safeParse(data);

  if (!result.success) {
    return { success: false, error: "Invalid data." };
  }

  const { email, password, displayName, phone, setupToken } = result.data;
  const { adminAuth, adminDb, FieldValue } = getFirebaseAdmin();

  if (!adminAuth || !adminDb) {
    return { success: false, error: 'Service unavailable.' };
  }

  let userRecord;
  try {
    // Ensure default roles are present before creating a user
    await ensureDefaultRoles();

    // Check if user already exists in Auth
    try {
      await adminAuth.getUserByEmail(email);
      return { success: false, error: 'A user with this email already exists.' };
    } catch (error: any) {
      if (error.code !== 'auth/user-not-found') {
        throw error;
      }
    }

    // Check if phone number already exists in Auth
    if (phone) {
      const formattedPhone = formatPhoneNumber(phone);
      try {
        await adminAuth.getUserByPhoneNumber(formattedPhone);
        return { success: false, error: 'A user with this phone number already exists.' };
      } catch (error: any) {
        if (error.code !== 'auth/user-not-found') {
          throw error;
        }
      }
    }

    const defaultRole = await getDefaultRole();

    // First registered user becomes admin ONLY if a valid setup token is provided
    const usersSnapshot = await adminDb.collection('users').limit(1).get();
    const isFirstUser = usersSnapshot.empty;
    const validSetupToken = process.env.ADMIN_SETUP_TOKEN && setupToken === process.env.ADMIN_SETUP_TOKEN;
    const assignedRole = isFirstUser && validSetupToken ? 'admin' : defaultRole.id;
    const status = (isFirstUser && validSetupToken) || assignedRole === 'fournisseur' ? 'approved' : 'pending';

    const formattedPhone = formatPhoneNumber(phone);
    console.log('[Register Action] Formatted phone:', formattedPhone);

    console.log('[Register Action] Creating user in Auth...');
    userRecord = await adminAuth.createUser({
      email,
      password,
      displayName,
      phoneNumber: formattedPhone,
      emailVerified: false,
      disabled: false,
    });
    console.log('[Register Action] User created in Auth with UID:', userRecord.uid);

    // Set custom claim
    console.log('[Register Action] Setting custom claims (role:', assignedRole, ')...');
    await adminAuth.setCustomUserClaims(userRecord.uid, { role: assignedRole });
    console.log('[Register Action] Custom claims set.');

    const userProfile: Omit<UserProfile, 'createdAt'> & { createdAt: any } = {
      uid: userRecord.uid,
      email,
      displayName,
      phone: phone || '',
      description: result.data.description || '',
      photoURL: getDefaultAvatarForRole(assignedRole) || '',
      role: assignedRole,
      status: status as 'pending' | 'approved',
      createdAt: FieldValue.serverTimestamp(),
    };

    console.log('[Register Action] Writing user profile to Firestore...');
    await adminDb.collection('users').doc(userRecord.uid).set(userProfile);
    console.log('[Register Action] Firestore profile write SUCCESS.');

    // Notify admin users about new registration
    if (status === 'pending') {
      const adminsSnap = await adminDb.collection('users')
        .where('role', '==', 'admin')
        .where('status', '==', 'approved')
        .get();
      if (!adminsSnap.empty) {
        const notifBatch = adminDb.batch();
        adminsSnap.forEach(doc => {
          const notifRef = adminDb.collection('notifications').doc();
          notifBatch.set(notifRef, {
            userId: doc.id,
            type: 'user',
            title: 'Nouvel utilisateur inscrit',
            description: `${displayName} (${email}) a créé un compte et est en attente d'approbation.`,
            href: '/admin/users',
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          });
        });
        await notifBatch.commit();
      }
    }

    return { success: true, uid: userRecord.uid };
  } catch (error: any) {
    console.error("Error during user registration:", error);
    // Attempt to delete the auth user if the DB write fails
    if (userRecord) {
      await adminAuth.deleteUser(userRecord.uid);
    }

    if (error.code === 'auth/invalid-phone-number') {
      return { success: false, error: "The phone number format is invalid. Please use an international format (e.g., +33612345678)." };
    }

    return { success: false, error: error.message || "An error occurred during registration." };
  }
}

const googleSignInSchema = z.object({
  idToken: z.string(),
});

export async function handleGoogleSignIn(data: unknown) {
  const result = googleSignInSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: 'Invalid data' };
  }

  const { idToken } = result.data;
  const { adminDb, adminAuth, FieldValue } = getFirebaseAdmin();

  if (!adminDb || !adminAuth) {
    return { success: false, error: 'Service unavailable.' };
  }

  try {
    // Verify Google identity server-side — never trust client-provided uid/email
    const decodedToken = await adminAuth.verifyIdToken(idToken);
    const uid = decodedToken.uid;
    const email = decodedToken.email || '';
    const displayName = decodedToken.name || '';
    const photoURL = decodedToken.picture || '';

    console.log('[Google Auth Action] Checking Firestore for user UID:', uid);
    const userDoc = await adminDb.collection('users').doc(uid).get();

    // Defense-in-depth: enforce "1 email = 1 account". If Firebase Auth already has a
    // user under a DIFFERENT UID for this email and no profile exists for the Google UID,
    // we must NOT create a second Firestore profile (which would fragment role/status).
    if (!userDoc.exists && email) {
      try {
        const existingByEmail = await adminAuth.getUserByEmail(email);
        if (existingByEmail.uid !== uid) {
          console.log(
            '[Google Auth Action] Email', email,
            'already registered under UID', existingByEmail.uid,
            '- refusing to create duplicate profile for UID', uid
          );
          return { success: false, error: 'A user with this email already exists.' };
        }
      } catch (lookupError: any) {
        if (lookupError.code !== 'auth/user-not-found') {
          throw lookupError;
        }
      }
    }

    if (userDoc.exists) {
      console.log('[Google Auth Action] Existing user found.');
      const userData = userDoc.data();
      return {
        success: true,
        status: userData?.status || 'pending',
        isNew: false,
        userData: {
          uid,
          email: userData?.email || email,
          displayName: userData?.displayName || displayName,
          phone: userData?.phone || '',
          photoURL: userData?.photoURL || photoURL,
          role: userData?.role,
        }
      };
    }

    console.log('[Google Auth Action] New user detected, creating profile...');
    const defaultRole = await getDefaultRole();

    // First user via Google sign-in gets default role (admin bootstrap only via registerUser + setupToken)
    const assignedRole = defaultRole.id;
    const assignedStatus = assignedRole === 'fournisseur' ? 'approved' : 'pending';

    const userProfile = {
      uid,
      email,
      displayName: displayName || '',
      phone: '',
      photoURL: photoURL || getDefaultAvatarForRole(assignedRole) || '',
      role: assignedRole,
      status: assignedStatus,
      createdAt: new Date(),
    };

    console.log('[Google Auth Action] Writing user profile to Firestore (role:', assignedRole, ')...');
    await adminDb.collection('users').doc(uid).set(userProfile);

    // Notify admin users about new registration
    if (assignedStatus === 'pending') {
      const adminsSnap = await adminDb.collection('users')
        .where('role', '==', 'admin')
        .where('status', '==', 'approved')
        .get();
      if (!adminsSnap.empty) {
        const notifBatch = adminDb.batch();
        adminsSnap.forEach(doc => {
          const notifRef = adminDb.collection('notifications').doc();
          notifBatch.set(notifRef, {
            userId: doc.id,
            type: 'user',
            title: 'Nouvel utilisateur inscrit',
            description: `${displayName || email} (${email}) a créé un compte et est en attente d'approbation.`,
            href: '/admin/users',
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          });
        });
        await notifBatch.commit();
      }
    }

    console.log('[Google Auth Action] Setting custom claims...');
    await adminAuth.setCustomUserClaims(uid, { role: assignedRole });
    console.log('[Google Auth Action] Google Sign-in SUCCESS.');

    return {
      success: true,
      status: assignedStatus,
      isNew: true,
      userData: userProfile
    };
  } catch (error: any) {
    console.error('Google sign-in handler error:', error);
    return { success: false, error: error.message };
  }
}

export async function updateGoogleUserProfile(data: unknown) {
  const schema = z.object({
    uid: z.string(),
    idToken: z.string().optional(),
    displayName: z.string().min(1),
    phone: z.string().optional(),
  });

  const result = schema.safeParse(data);
  if (!result.success) {
    return { success: false, error: 'Invalid data' };
  }

  const { uid, idToken, displayName, phone } = result.data;
  const { adminDb, adminAuth } = getFirebaseAdmin();

  if (!adminDb) {
    return { success: false, error: 'Service unavailable.' };
  }

  // Verify identity: admin session or idToken
  try {
    try {
      await requireAdminFresh();
    } catch {
      if (!idToken || !adminAuth) {
        return { success: false, error: 'Access denied. Authentication required.' };
      }
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        if (decoded.uid !== uid) {
          return { success: false, error: 'Access denied. Cannot modify another user.' };
        }
      } catch {
        return { success: false, error: 'Access denied. Invalid authentication token.' };
      }
    }
  } catch {
    return { success: false, error: 'Access denied.' };
  }

  try {
    await adminDb.collection('users').doc(uid).update({
      displayName,
      phone: phone || '',
    });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

const updateUserSchema = z.object({
  uid: z.string(),
  idToken: z.string().optional(),
  displayName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  description: z.string().optional(),
  photoURL: z.string().optional(),
  backgroundImage: z.string().optional(),
  role: z.string().optional(),
  roleTemplate: z.string().optional(),
  status: z.enum(['pending', 'approved', 'suspended']).optional(),
});

export async function updateUser(data: unknown) {
  const result = updateUserSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: 'Invalid data' };
  }

  const { uid, idToken: clientToken, ...updateData } = result.data;
  const { adminDb, adminAuth } = getFirebaseAdmin();

  if (!adminDb || !adminAuth) {
    return { success: false, error: 'Service unavailable.' };
  }

  try {
    // --- Authz: admin session (full access) or idToken (restricted self-update) ---
    let isAdmin = false;
    let verifiedUid: string | null = null;

    try {
      await requireAdminFresh();
      isAdmin = true;
    } catch {
      // Not admin — try idToken verification for public self-update
      if (clientToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(clientToken);
          verifiedUid = decoded.uid;
        } catch {
          return { success: false, error: 'Access denied. Invalid authentication token.' };
        }
      }
    }

    if (!isAdmin && !verifiedUid) {
      return { success: false, error: 'Access denied. Authentication required.' };
    }

    // Public path: enforce uid match and restrict to safe fields
    if (!isAdmin && verifiedUid) {
      if (uid !== verifiedUid) {
        return { success: false, error: 'Access denied. Cannot modify another user.' };
      }
      const SAFE_FIELDS = ['displayName', 'phone', 'photoURL', 'description', 'backgroundImage'];
      const blockedFields = Object.keys(updateData).filter(
        k => updateData[k as keyof typeof updateData] !== undefined && !SAFE_FIELDS.includes(k)
      );
      if (blockedFields.length > 0) {
        return { success: false, error: `Access denied. Cannot modify: ${blockedFields.join(', ')}` };
      }
      // Strip admin-only fields as a safety net
      delete updateData.role;
      delete updateData.roleTemplate;
      delete updateData.status;
      delete updateData.email;
    }
    // --- End authz ---
    // Prepare payload for Firebase Auth update
    const authPayload: { [key: string]: any } = {};
    if (updateData.email) authPayload.email = updateData.email;
    if (updateData.displayName) authPayload.displayName = updateData.displayName;
    if (updateData.phone) authPayload.phone = updateData.phone;
    // Only pass photoURL to Firebase Auth if it's a valid URL (Firebase Auth requires this)
    if (updateData.photoURL) {
      try {
        new URL(updateData.photoURL);
        authPayload.photoURL = updateData.photoURL;
      } catch {
        // Not a valid URL — save to Firestore only, skip Firebase Auth
      }
    } else if (updateData.photoURL === '') {
      authPayload.photoURL = null;
    }

    // Update Firebase Auth if there are changes
    if (Object.keys(authPayload).length > 0) {
      await adminAuth.updateUser(uid, authPayload);
    }

    // If role is provided, check if it's actually changing before revoking sessions
    if (updateData.role) {
      try {
        const userRecord = await adminAuth.getUser(uid);
        const currentRole = userRecord.customClaims?.role;
        if (currentRole !== updateData.role) {
          await adminAuth.setCustomUserClaims(uid, { role: updateData.role });
          await adminAuth.revokeRefreshTokens(uid);

          // Update default avatar when role changes, unless a custom URL was explicitly provided
          const incomingPhotoURL = 'photoURL' in updateData ? updateData.photoURL : undefined;
          if (!incomingPhotoURL || isDefaultAvatar(incomingPhotoURL)) {
            const newAvatar = getDefaultAvatarForRole(updateData.role);
            if (newAvatar) {
              updateData.photoURL = newAvatar;
            }
          }
        }
      } catch {
        // If we can't fetch the user, still try to update claims
        await adminAuth.setCustomUserClaims(uid, { role: updateData.role });
        await adminAuth.revokeRefreshTokens(uid);
      }
    }

    // Update Firestore document
    await adminDb.collection('users').doc(uid).update(updateData);

    revalidatePath('/admin/users');
    revalidatePath('/admin', 'layout');

    logAdminActivity({
      action: 'Mise à jour utilisateur',
      category: 'user',
      details: `Modification de l'utilisateur ${updateData.displayName || uid}`,
      targetId: uid,
      targetName: updateData.displayName || '',
    });
    return { success: true, photoURL: updateData.photoURL };
  } catch (error: any) {
    console.error('Error updating user:', error);
    return { success: false, error: error.message };
  }
}

const customRoleSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  roleTemplate: z.enum(['admin', 'fournisseur', 'commercial', 'transitaire']),
  color: z.string().min(4),
});

export async function createCustomRole(data: unknown) {
  await requireRole('super_admin');
  const result = customRoleSchema.safeParse(data);
  if (!result.success) return { success: false, error: 'Invalid data' };

  const { name, roleTemplate, color } = result.data;
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Service unavailable.' };

  try {
    const roleId = `role_${name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;
    
    await adminDb.collection('roles').doc(roleId).set({
      name,
      roleTemplate,
      color,
      isDefault: false,
      createdAt: new Date(),
    });

    return { success: true, roleId };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateCustomRole(roleId: string, data: unknown) {
  await requireRole('super_admin');
  const result = customRoleSchema.safeParse(data);
  if (!result.success) return { success: false, error: 'Invalid data' };

  const { name, color } = result.data; // Only allow updating name and color
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Service unavailable.' };

  try {
    const roleRef = adminDb.collection('roles').doc(roleId);
    const docSnap = await roleRef.get();
    
    if (!docSnap.exists) return { success: false, error: 'Role not found' };
    if (docSnap.data()?.isDefault) return { success: false, error: 'Cannot modify a default role' };

    await roleRef.update({ name, color, updatedAt: new Date() });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteCustomRole(roleId: string) {
  await requireRole('super_admin');
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Service unavailable.' };

  try {
    const roleRef = adminDb.collection('roles').doc(roleId);
    const docSnap = await roleRef.get();

    if (!docSnap.exists) return { success: false, error: 'Role not found' };
    if (docSnap.data()?.isDefault) return { success: false, error: 'Cannot delete a default role' };

    const roleData = docSnap.data()!;
    // Fall back to the base template this role was cloned from, then 'commercial' as last resort
    const fallbackRoleId: string = roleData.roleTemplate || 'commercial';

    // Migrate all users with this role to the fallback role
    const usersWithRole = await adminDb.collection('users').where('role', '==', roleId).get();
    if (!usersWithRole.empty) {
      const batch = adminDb.batch();
      usersWithRole.docs.forEach(doc => {
        batch.update(doc.ref, { role: fallbackRoleId, roleTemplate: fallbackRoleId });
      });
      await batch.commit();
    }

    await roleRef.delete();
    return { success: true, migratedCount: usersWithRole.size };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

const passwordSchema = z.object({
  uid: z.string(),
  password: z.string().min(6),
});

export async function updatePassword(data: unknown) {
  await requireAdminFresh();
  const result = passwordSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: 'Invalid password.' };
  }

  const { adminAuth } = getFirebaseAdmin();
  if (!adminAuth) {
    return { success: false, error: 'Service unavailable.' };
  }

  try {
    await adminAuth.updateUser(result.data.uid, { password: result.data.password });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteUsers(uids: string[]) {
  await requireRole('super_admin');
  const { adminAuth, adminDb } = getFirebaseAdmin();
  if (!adminAuth || !adminDb) {
    return { success: false, error: 'Service unavailable.' };
  }

  try {
    await adminAuth.deleteUsers(uids);

    const batch = adminDb.batch();
    uids.forEach(uid => {
      const docRef = adminDb.collection('users').doc(uid);
      batch.delete(docRef);
    });
    await batch.commit();

    logAdminActivity({
      action: 'Suppression utilisateurs',
      category: 'user',
      details: `Suppression de ${uids.length} utilisateur(s)`,
    });
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting users:', error);
    return { success: false, error: error.message };
  }
}


export async function deleteAllUsersAndData() {
  await requireRole('super_admin');
  const { adminAuth, adminDb } = getFirebaseAdmin();
  if (!adminAuth || !adminDb) {
    return { success: false, error: "Admin SDK not initialized" };
  }

  try {
    // Delete all users from Auth
    const listUsersResult = await adminAuth.listUsers(1000);
    const uidsToDelete = listUsersResult.users.map(u => u.uid);
    if (uidsToDelete.length > 0) {
      await adminAuth.deleteUsers(uidsToDelete);
    }

    // Delete all documents from 'users' collection
    const usersSnapshot = await adminDb.collection('users').get();
    if (!usersSnapshot.empty) {
      const batch = adminDb.batch();
      usersSnapshot.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }

    // Delete all documents from 'roles' collection
    const rolesSnapshot = await adminDb.collection('roles').get();
    if (!rolesSnapshot.empty) {
      const batch = adminDb.batch();
      rolesSnapshot.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }

    // Delete all documents from 'quotes' collection
    const quotesSnapshot = await adminDb.collection('quotes').get();
    if (!quotesSnapshot.empty) {
      const batch = adminDb.batch();
      quotesSnapshot.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }

    // Clear session cookie
    (await cookies()).delete('session');

    return { success: true, message: "All data (users, roles, estimates) has been deleted. The page will refresh." };

  } catch (error: any) {
    console.error("Error resetting database:", error);
    return { success: false, error: error.message };
  }
}

export async function cleanupAnonymousUsers() {
  const { adminAuth, adminDb, app } = getFirebaseAdmin();
  if (!adminAuth || !adminDb) {
    return { success: false, error: "Admin SDK not initialized" };
  }

  await requireAdminFresh();

  try {
    const listResult = await adminAuth.listUsers(1000);
    const anonymousUids = listResult.users
      .filter(u => u.providerData.length === 0 || u.providerData.some(p => p.providerId === 'anonymous'))
      .map(u => u.uid);

    if (anonymousUids.length === 0) {
      return { success: true, deleted: 0, message: 'Aucun compte anonyme trouvé.' };
    }

    let firestoreDeletes = 0;
    let storageDeletes = 0;
    const bucket = getStorage(app).bucket();

    for (const uid of anonymousUids) {
      const userRef = adminDb.collection('users').doc(uid);
      const userSnap = await userRef.get();
      if (userSnap.exists) {
        await userRef.delete();
        firestoreDeletes++;
      }

      const notifsSnap = await adminDb.collection('notifications').where('userId', '==', uid).get();
      if (!notifsSnap.empty) {
        const batch = adminDb.batch();
        notifsSnap.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();
        firestoreDeletes += notifsSnap.size;
      }

      const chatsSnap = await adminDb.collection('chats').where('participants', 'array-contains', uid).get();
      for (const chatDoc of chatsSnap.docs) {
        const chatId = chatDoc.id;

        const messagesSnap = await adminDb.collection('chats').doc(chatId).collection('messages').get();
        if (!messagesSnap.empty) {
          const batch = adminDb.batch();
          messagesSnap.docs.forEach(m => batch.delete(m.ref));
          await batch.commit();
          firestoreDeletes += messagesSnap.size;
        }

        try {
          const [files] = await bucket.getFiles({ prefix: `chats/${chatId}/` });
          if (files.length > 0) {
            await Promise.all(files.map(f => f.delete()));
            storageDeletes += files.length;
          }
        } catch (e) {
          console.warn(`[cleanup] Storage error for chat ${chatId}:`, e);
        }

        await chatDoc.ref.delete();
        firestoreDeletes++;
      }
    }

    await adminAuth.deleteUsers(anonymousUids);

    return {
      success: true,
      deleted: anonymousUids.length,
      firestoreDeletes,
      storageDeletes,
      message: `${anonymousUids.length} compte(s) anonyme(s) supprimé(s).`
    };
  } catch (error: any) {
    console.error('Error cleaning up anonymous users:', error);
    return { success: false, error: error.message };
  }
}


export async function getUsers({
  limit,
  startAfterId = null,
  searchTerm = '',
  userStatus = null,
}: {
  limit?: number;
  startAfterId?: string | null;
  searchTerm?: string;
  userStatus?: 'pending' | 'approved' | null;
} = {}): Promise<{ users: UserProfile[]; lastId: string | null, totalCount: number }> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    throw new Error("Admin SDK not initialized");
  }

  try {
    let query: Query = adminDb.collection('users');

    if (userStatus) {
      query = query.where('status', '==', userStatus);
    }

    const snapshot = await query.get();

    if (snapshot.empty) {
      return { users: [], lastId: null, totalCount: 0 };
    }

    let users = snapshot.docs.map(doc => {
      const data = doc.data();
      const plainObject = JSON.parse(JSON.stringify(data, (key, value) => {
        if (key === 'createdAt' && value && typeof value === 'object' && '_seconds' in value) {
          const ts = new Timestamp(value._seconds, value._nanoseconds);
          return ts.toDate().toISOString();
        }
        return value;
      }));
      return { ...plainObject, uid: doc.id } as UserProfile;
    });

    // Sort in memory (newest first, fallback to 0 if missing)
    users.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      const validA = Number.isNaN(timeA) ? 0 : timeA;
      const validB = Number.isNaN(timeB) ? 0 : timeB;
      return validB - validA;
    });

    if (searchTerm) {
      const lowercasedTerm = normalizeSearchText(searchTerm);
      users = users.filter(user =>
        normalizeSearchText(user.displayName ?? '').includes(lowercasedTerm) ||
        normalizeSearchText(user.email).includes(lowercasedTerm)
      );
    }

    const totalCount = users.length;

    // Apply pagination slice in memory based on startAfterId
    let startIndex = 0;
    if (startAfterId && !searchTerm) {
      const idx = users.findIndex(u => u.uid === startAfterId);
      if (idx !== -1) startIndex = idx + 1;
    }

    const paginatedUsers = limit && limit > 0
      ? users.slice(startIndex, startIndex + limit)
      : (startIndex > 0 ? users.slice(startIndex) : users);

    const lastId = paginatedUsers.length > 0 ? paginatedUsers[paginatedUsers.length - 1].uid : null;

    return { users: paginatedUsers, lastId, totalCount };

  } catch (error) {
    console.error("Error fetching users:", error);
    return { users: [], lastId: null, totalCount: 0 };
  }
}

export async function getSuppliers(): Promise<UserProfile[]> {
  await requireAdminOrCommercialFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];

  try {
    const snapshot = await adminDb.collection('users')
      .where('role', '==', 'fournisseur')
      .select('email', 'displayName', 'photoURL', 'status')
      .get();

    return snapshot.docs.map(doc => {
      const data = doc.data();
      const supplier: Partial<UserProfile> = {
        uid: doc.id,
        email: data.email ?? '',
        displayName: data.displayName ?? '',
        photoURL: data.photoURL ?? '',
        role: 'fournisseur',
      };
      if (data.status) {
        supplier.status = data.status as 'pending' | 'approved';
      }
      return supplier as UserProfile;
    });
  } catch (error) {
    console.error("Error fetching suppliers:", error);
    return [];
  }
}

export async function getUser(uid: string): Promise<UserProfile | null> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return null;

  const userRef = adminDb.collection('users').doc(uid);
  const userSnap = await userRef.get();

  if (!userSnap.exists) return null;

  const data = userSnap.data() as DocumentData;

  return {
    uid: userSnap.id,
    ...data,
    createdAt: data.createdAt.toDate().toISOString(),
  } as UserProfile;
}

async function getDefaultRole(): Promise<UserRole> {
  const { adminDb } = getFirebaseAdmin();
  const rolesRef = adminDb.collection('roles');

  // Explicit default: the "commercial" role, never the first isDefault document
  // (which could be "admin").
  const commercialRef = rolesRef.doc('commercial');
  const commercialSnap = await commercialRef.get();

  if (commercialSnap.exists) {
    return { id: commercialSnap.id, ...commercialSnap.data() } as UserRole;
  }

  // Deterministic fallback: first default role by stable document-id order.
  const snapshot = await rolesRef
    .where('isDefault', '==', true)
    .orderBy(FieldPath.documentId())
    .limit(1)
    .get();

  if (!snapshot.empty) {
    const doc = snapshot.docs[0];
    return { id: doc.id, ...doc.data() } as UserRole;
  }

  // This should ideally not be reached if the database is seeded correctly.
  // If it is, we create a default "Commercial" role.
  const commercialRole: Omit<UserRole, 'id'> = { name: 'Commercial', color: '#f97316', isDefault: true };
  await commercialRef.set(commercialRole);
  return { id: 'commercial', ...commercialRole };
}

export async function resetPerformancePoints() {
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  await requireAdminFresh();

  try {
    await adminDb.collection('settings').doc(SETTINGS_DOC_ID).set({
      performanceResetAt: FieldValue.serverTimestamp()
    }, { merge: true });

    revalidatePath('/admin');
    return { success: true };
  } catch (error: any) {
    console.error('Error resetting performance:', error);
    return { success: false, error: error.message };
  }
}

export async function resetConfiguratorStats() {
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  await requireAdminFresh();

  try {
    await adminDb.collection('settings').doc(SETTINGS_DOC_ID).set({
      configuratorStatsResetAt: FieldValue.serverTimestamp()
    }, { merge: true });

    revalidatePath('/admin');
    return { success: true };
  } catch (error: any) {
    console.error('Error resetting configurator stats:', error);
    return { success: false, error: error.message };
  }
}



// --- Quote Actions ---
// --- File Sync Action ---
function isPrivateOrReservedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '[::1]' || h === '0.0.0.0') return true;
  if (h === 'metadata.google.internal' || h === 'metadata.google') return true;
  if (h.startsWith('169.254.') || h.startsWith('127.')) return true;
  if (h.startsWith('10.')) return true;
  if (h.startsWith('172.')) {
    const second = parseInt(h.split('.')[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  if (h.startsWith('192.168.')) return true;
  if (h === '[fd00::]' || h.startsWith('fd')) return true;
  if (h.endsWith('.internal') || h.endsWith('.local') || h.endsWith('.localhost')) return true;
  return false;
}

export async function syncFileFromUrl(url: string, destinationPath: string) {
  await requireAdminFresh();

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { success: false, error: 'URL invalide.' };
  }

  if (parsed.protocol !== 'https:') {
    return { success: false, error: 'Seules les URLs HTTPS sont acceptées.' };
  }
  if (isPrivateOrReservedHost(parsed.hostname)) {
    return { success: false, error: 'Les URLs vers des hôtes privés ou réservés sont bloquées.' };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(parsed.href, { signal: controller.signal, redirect: 'follow' });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Failed to fetch file: ${response.statusText}`);
    }
    const fileBuffer = Buffer.from(await response.arrayBuffer());
    if (fileBuffer.length > 50 * 1024 * 1024) {
      return { success: false, error: 'Fichier trop volumineux (max 50 Mo).' };
    }
    const contentType = response.headers.get('content-type') || 'application/octet-stream';

    const { app } = getFirebaseAdmin();
    const bucket = getStorage(app).bucket();
    const file = bucket.file(destinationPath);

    await file.save(fileBuffer, {
      metadata: { contentType },
      public: false,
    });

    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(destinationPath)}?alt=media`;

    return { success: true, url: publicUrl };
  } catch (error: any) {
    console.error('Error syncing file:', error);
    return { success: false, error: error.message };
  }
}

function translateStatus(status: 'pending' | 'processed' | 'trashed' | 'in_progress' | 'sent' | string) {
  switch (status) {
    case 'pending':
      return 'en attente';
    case 'processed':
      return 'processed';
    case 'trashed':
      return 'moved to trash';
    case 'in_progress':
      return 'in progress';
    case 'sent':
      return 'sent';
    default:
      return status;
  }
}

// --- Invoice Request Actions (Admin) ---
function normalizeInvoiceTimestamp(value: any): string {
  if (!value) return '';
  try {
    if (typeof value.toDate === 'function') return value.toDate().toISOString();
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
    }
    return String(value);
  } catch {
    return '';
  }
}

export async function getInvoiceRequests(): Promise<InvoiceRequestSummary[]> {
  await requireRole('admin', 'commercial');
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    console.error('Firestore is not initialized.');
    return [];
  }
  try {
    const snap = await adminDb
      .collection('invoices')
      .where('status', 'in', ['pending', 'in_progress', 'completed', 'archived', 'generated', 'sent', 'trash'])
      .get();

    const items: InvoiceRequestSummary[] = snap.docs.map((docSnap) => {
      const d = docSnap.data() || {};
      const billing = d.billing && typeof d.billing === 'object' ? d.billing : {};
      const requestedAt = normalizeInvoiceTimestamp(
        d.requestedAt ?? d.createdAt ?? d.requestedOn ?? d.orderDate ?? null
      );
      const rawItems = Array.isArray(d.items) ? d.items : [];
      const invoiceItems: InvoiceItem[] = rawItems.map((it: any) => ({
        productName: String(it?.productName || it?.name || 'Produit'),
        variantName: typeof it?.variantName === 'string' && it.variantName ? it.variantName : null,
        productImage: typeof it?.productImage === 'string' && it.productImage ? it.productImage : null,
        quantity: Number.isFinite(Number(it?.quantity)) ? Math.floor(Number(it.quantity)) || 1 : 1,
        unitPrice: Number.isFinite(Number(it?.unitPrice)) ? Number(it.unitPrice) : 0,
        lineTotal: Number.isFinite(Number(it?.lineTotal)) ? Number(it.lineTotal) : 0,
      }));
      const rawOrderId = typeof d.orderId === 'string' && d.orderId ? d.orderId : docSnap.id;
      return {
        id: docSnap.id,
        orderType: d.orderType === 'rental' ? 'rental' : 'sale',
        orderId: rawOrderId,
        orderNumber: String(
          d.orderNumber || d.orderReference || rawOrderId.replace(/^(sale|rental)_/, '')
        ),
        customerId: String(d.customerId || d.userId || billing.userId || ''),
        customerName: String(d.customerName || d.clientName || billing.fullName || billing.name || 'Client'),
        customerEmail: String(d.customerEmail || billing.email || ''),
        customerPhoto: '',
        requestedAt,
        status: String(d.status || 'pending'),
        isB2B: d.isB2B === true,
        hasPdf: typeof d.pdfContent === 'string' && d.pdfContent.length > 0,
        invoiceNumber: typeof d.invoiceNumber === 'string' && d.invoiceNumber ? d.invoiceNumber : '',
        issueDate: String(d.issueDate || d.invoiceDate || d.orderDate || requestedAt || ''),
        items: invoiceItems,
        subtotal: Number(d.subtotal) || 0,
        discount: Number(d.discount) || 0,
        deliveryCost: Number(d.deliveryCost) || 0,
        vat: Number(d.vat) || 0,
        vatRate: Number(d.vatRate) >= 0 ? Number(d.vatRate) : 0.2,
        totalTtc: Number(d.totalTtc) || 0,
        siret: String(d.siret || billing.siret || ''),
        billingAddress: String(d.address || d.billingAddress || billing.address || ''),
        city: String(d.city || billing.city || ''),
        postalCode: String(d.postalCode || d.postcode || billing.postcode || ''),
        country: String(d.country || billing.country || ''),
        pdfUrl:
          typeof d.pdfUrl === 'string' && d.pdfUrl
            ? d.pdfUrl
            : typeof d.pdfContent === 'string' && d.pdfContent.length > 0
              ? `/api/admin/invoices/${docSnap.id}/pdf`
              : '',
        certPdfName: String(d.certPdfName || ''),
        hasCustomCertPdf: d.hasCustomCertPdf === true,
        certifiedUploadedAt: String(d.certifiedUploadedAt || ''),
      };
    });

    // Join client profile photos so l'admin peut identifier qui a demandé la facture.
    // Vérifie d'abord la collection `customers` (avatarUrl), puis `users` (photoURL/avatarUrl),
    // par ID puis par email en fallback.
    const uniqueCustomerIds = Array.from(new Set(items.map((it) => it.customerId).filter(Boolean)));
    const photos = new Map<string, string>();
    const CHUNK = 10;

    if (uniqueCustomerIds.length > 0) {
      try {
        for (let i = 0; i < uniqueCustomerIds.length; i += CHUNK) {
          const chunk = uniqueCustomerIds.slice(i, i + CHUNK);
          // 1. Recherche dans `customers` (espace boutique)
          try {
            const custSnap = await adminDb
              .collection('customers')
              .where('__name__', 'in', chunk)
              .get();
            custSnap.forEach((cs) => {
              const c = cs.data() || {};
              const photo = String(c.avatarUrl || c.photoURL || '');
              if (photo) photos.set(cs.id, photo);
            });
          } catch {}

          // 2. Recherche dans `users`
          try {
            const userSnap = await adminDb
              .collection('users')
              .where('__name__', 'in', chunk)
              .get();
            userSnap.forEach((us) => {
              const u = us.data() || {};
              const photo = String(u.photoURL || u.avatarUrl || u.avatar || u.picture || '');
              if (photo && !photos.has(us.id)) {
                photos.set(us.id, photo);
              }
            });
          } catch {}
        }
      } catch (joinErr: any) {
        console.warn('Could not join customer photos for invoice requests:', joinErr?.message || joinErr);
      }

      if (photos.size > 0) {
        for (const it of items) {
          if (it.customerId && photos.has(it.customerId)) {
            it.customerPhoto = photos.get(it.customerId) || '';
          }
        }
      }
    }

    // 3. Fallback par email si la photo n'est pas encore trouvée
    const missingEmailItems = items.filter((it) => !it.customerPhoto && it.customerEmail);
    if (missingEmailItems.length > 0) {
      const uniqueEmails = Array.from(new Set(missingEmailItems.map((it) => it.customerEmail.toLowerCase().trim()).filter(Boolean)));
      const emailPhotos = new Map<string, string>();
      for (let i = 0; i < uniqueEmails.length; i += CHUNK) {
        const chunk = uniqueEmails.slice(i, i + CHUNK);
        try {
          const custSnap = await adminDb.collection('customers').where('email', 'in', chunk).get();
          custSnap.forEach((cs) => {
            const c = cs.data() || {};
            const photo = String(c.avatarUrl || c.photoURL || '');
            const email = String(c.email || '').toLowerCase().trim();
            if (photo && email) emailPhotos.set(email, photo);
          });
        } catch {}
        try {
          const userSnap = await adminDb.collection('users').where('email', 'in', chunk).get();
          userSnap.forEach((us) => {
            const u = us.data() || {};
            const photo = String(u.photoURL || u.avatarUrl || u.avatar || '');
            const email = String(u.email || '').toLowerCase().trim();
            if (photo && email && !emailPhotos.has(email)) emailPhotos.set(email, photo);
          });
        } catch {}
      }
      for (const it of items) {
        if (!it.customerPhoto && it.customerEmail) {
          const email = it.customerEmail.toLowerCase().trim();
          if (emailPhotos.has(email)) {
            it.customerPhoto = emailPhotos.get(email) || '';
          }
        }
      }
    }

    items.sort((a, b) => (b.requestedAt || '').localeCompare(a.requestedAt || ''));
    return items;
  } catch (error: any) {
    console.error('Error fetching invoice requests:', error);
    return [];
  }
}

/**
 * Action « Télécharger » côté admin : prend en charge la demande en passant
 * son statut à `in_progress`. L'espace client affiche alors « En cours ».
 */
export async function markInvoiceInProgress(id: string): Promise<{ success: boolean; error?: string }> {
  await requireRole('admin', 'commercial');
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: 'Service de base de données indisponible.' };
  }

  if (!id || !/^(sale|rental)_/.test(id)) {
    return { success: false, error: 'Identifiant de facture invalide.' };
  }

  try {
    const invoiceRef = adminDb.collection('invoices').doc(id);
    const snap = await invoiceRef.get();
    if (!snap.exists) {
      return { success: false, error: 'Demande de facture introuvable.' };
    }

    const currentStatus = String(snap.data()?.status || 'pending');
    if (currentStatus === 'completed' || currentStatus === 'archived') {
      return { success: false, error: 'Impossible de reprendre une demande déjà terminée ou archivée.' };
    }

    await invoiceRef.update({ status: 'in_progress' });
    revalidatePath('/admin/factures');
    return { success: true };
  } catch (error: any) {
    console.error('Error marking invoice request in progress:', error);
    return { success: false, error: error?.message || 'Une erreur est survenue.' };
  }
}

/**
 * Action « Générer » côté admin : attribue le numéro officiel (PIX-YYYY-NNNNN),
 * génère le PDF et le stocke dans le document Firestore de la demande.
 */
export async function resetInvoiceToInProgress(
  id: string
): Promise<{ success: boolean; error?: string }> {
  await requireRole('admin', 'commercial');
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: 'Service de base de données indisponible.' };
  }

  if (!id || !/^(sale|rental)_/.test(id)) {
    return { success: false, error: 'Identifiant de facture invalide.' };
  }

  try {
    const invoiceRef = adminDb.collection('invoices').doc(id);
    const snap = await invoiceRef.get();
    if (!snap.exists) {
      return { success: false, error: 'Demande de facture introuvable.' };
    }

    await invoiceRef.update({
      status: 'in_progress',
      updatedAt: new Date().toISOString(),
    });

    revalidatePath('/admin/factures');
    return { success: true };
  } catch (error: any) {
    console.error('Error resetting invoice request to in_progress:', error);
    return { success: false, error: error?.message || 'Une erreur est survenue.' };
  }
}

/**
 * Action « Bouton 3 — Publication Client » côté admin :
 * Valide et publie la facture certifiée au client :
 * 1. Vérifie qu'un PDF certifié existe et a été téléversé (Étape 2).
 * 2. Empêche les doubles envois accidentels si déjà publiée.
 * 3. Attribue le numéro officiel (PIX-YYYY-NNNNN) si non défini.
 * 4. Change le statut métier à 'completed' ("Disponible").
 * 5. Rend le PDF certifié disponible au client et lui envoie une notification.
 */
export async function adminGenerateInvoice(
  id: string
): Promise<{ success: boolean; invoiceNumber?: string; error?: string; alreadyGenerated?: boolean }> {
  await requireRole('admin', 'commercial');
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: 'Service de base de données indisponible.' };
  }

  if (!id || !/^(sale|rental)_/.test(id)) {
    return { success: false, error: 'Identifiant de facture invalide.' };
  }

  try {
    const invoiceRef = adminDb.collection('invoices').doc(id);
    const snap = await invoiceRef.get();
    if (!snap.exists) {
      return { success: false, error: 'Demande de facture introuvable.' };
    }
    const d = snap.data() || {};

    // RÈGLE MÉTIER CRITIQUE 1 : Empêcher les doubles envois accidentels
    if (d.status === 'completed') {
      return {
        success: false,
        alreadyGenerated: true,
        error: 'Cette facture officielle a déjà été publiée et envoyée au client.',
      };
    }
    if (d.status === 'archived') {
      return { success: false, error: 'Impossible de publier une facture archivée.' };
    }

    // RÈGLE MÉTIER CRITIQUE 2 : Bouton 3 bloqué si aucun PDF certifié n'a été téléversé
    if (!d.hasCustomCertPdf || !d.pdfContent) {
      return {
        success: false,
        error:
          "Impossible de publier : aucun PDF certifié n'a été téléversé. Veuillez d'abord certifier le document dans votre outil externe (Pinyline) et téléverser le PDF certifié (Étape 2).",
      };
    }

    // Attribution du numéro officiel (PIX-YYYY-NNNNN) si non déjà défini
    let invoiceNumber = typeof d.invoiceNumber === 'string' && d.invoiceNumber ? d.invoiceNumber : '';
    if (!invoiceNumber) {
      const allocated = await allocateInvoiceNumber(adminDb);
      invoiceNumber = allocated.invoiceNumber;
    }

    const nowIso = new Date().toISOString();
    await invoiceRef.update({
      status: 'completed',
      invoiceNumber,
      publishedAt: nowIso,
      generatedAt: d.generatedAt || nowIso,
      updatedAt: nowIso,
    });

    // Notifier le client dans son centre de notifications
    const customerId = String(d.customerId || d.userId || '');
    if (customerId) {
      try {
        await adminDb.collection('notifications').add({
          userId: customerId,
          type: 'invoice',
          title: 'Facture certifiée disponible',
          description: `Votre facture officielle certifiée ${invoiceNumber} est désormais disponible au téléchargement dans votre espace client.`,
          href: '/mon-compte/factures',
          read: false,
          createdAt: FieldValue ? FieldValue.serverTimestamp() : nowIso,
        });
      } catch (notifErr) {
        console.warn('[adminGenerateInvoice] Failed to notify client:', notifErr);
      }
    }

    revalidatePath('/admin/factures');
    return { success: true, invoiceNumber };
  } catch (error: any) {
    console.error('Error publishing certified invoice:', error);
    return { success: false, error: error?.message || 'Une erreur est survenue lors de la publication.' };
  }
}

/**
 * Action « Mettre à la corbeille » côté admin :
 * Soft delete — passe le statut à 'trash'. La facture disparaît de l'espace client
 * mais reste visible dans l'onglet Corbeille de l'admin.
 */
export async function moveInvoiceToTrash(
  id: string
): Promise<{ success: boolean; error?: string }> {
  await requireRole('admin', 'commercial');
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: 'Service de base de données indisponible.' };
  }

  if (!id || !/^(sale|rental)_/.test(id)) {
    return { success: false, error: 'Identifiant de facture invalide.' };
  }

  try {
    const invoiceRef = adminDb.collection('invoices').doc(id);
    const snap = await invoiceRef.get();
    if (!snap.exists) {
      return { success: false, error: 'Facture introuvable.' };
    }

    await invoiceRef.update({
      status: 'trash',
      trashedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    revalidatePath('/admin/factures');
    return { success: true };
  } catch (error: any) {
    console.error('Error moving invoice to trash:', error);
    return { success: false, error: error?.message || 'Une erreur est survenue.' };
  }
}

/**
 * Action « Supprimer définitivement » côté admin :
 * Hard delete — supprime le document Firestore. Irréversible.
 * Uniquement disponible depuis la corbeille (statut === 'trash').
 */
export async function deleteInvoicePermanently(
  id: string
): Promise<{ success: boolean; error?: string }> {
  await requireRole('admin', 'commercial');
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: 'Service de base de données indisponible.' };
  }

  if (!id || !/^(sale|rental)_/.test(id)) {
    return { success: false, error: 'Identifiant de facture invalide.' };
  }

  try {
    const invoiceRef = adminDb.collection('invoices').doc(id);
    const snap = await invoiceRef.get();
    if (!snap.exists) {
      return { success: false, error: 'Facture introuvable.' };
    }

    const currentStatus = String(snap.data()?.status || '');
    if (currentStatus !== 'trash') {
      return {
        success: false,
        error: 'Seules les factures dans la corbeille peuvent être supprimées définitivement.',
      };
    }

    await invoiceRef.delete();

    revalidatePath('/admin/factures');
    return { success: true };
  } catch (error: any) {
    console.error('Error permanently deleting invoice:', error);
    return { success: false, error: error?.message || 'Une erreur est survenue.' };
  }
}

// --- Quote Request Actions (Admin) ---
export async function getQuoteRequest(id: string): Promise<QuoteRequest | null> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    console.error("Firestore is not initialized.");
    return null;
  }
  try {
    const quoteRef = adminDb.collection('quotes').doc(id);
    const docSnap = await quoteRef.get();

    if (!docSnap.exists) {
      return null;
    }

    const currentUser = await getCurrentAdminUser();
    
    // Security check for suppliers
    if (currentUser && !('error' in currentUser) && currentUser.role === 'fournisseur') {
      const quoteData = docSnap.data();
      if (quoteData?.supplierId !== currentUser.uid) {
        throw new Error("Unauthorized: You do not have access to this quote.");
      }
    }

    // Public user check (not logged in as admin/commercial/etc.)
    if (!currentUser) {
      const generalSettings = await getSettings();
      const quoteData = docSnap.data();
      // No more blocking throw here, we'll handle verification status on the frontend
      // to allow background PDF generation.
    }

    return processQuoteSnapshot(docSnap);

  } catch (error: any) {
    console.error("Error fetching quote with admin SDK:", error);
    return null;
  }
}

async function processQuoteSnapshot(docSnap: DocumentSnapshot): Promise<QuoteRequest | null> {
  const data = docSnap.data();
  if (!data) return null;

  const productsRaw = data.products || data.quoteDetails?.products || [];

  // SNAPSHOT PRIORITAIRE : montants FIGÉS au moment du calcul (immutable), aucun
  // recalcul. Fallback legacy (devis antérieurs au snapshot) : recalcule avec les
  // settings courants — jamais de montant inventé au-delà des règles du moteur.
  const snapshot: PriceSnapshot | null = data.priceSnapshot ?? null;

  const [laborSettings, deliverySettings] = await Promise.all([
    getLaborSettings(),
    getDeliverySettings()
  ]);

  const totalArea = productsRaw.reduce((sum: number, p: any) => sum + ((p.width || 0) * (p.height || 0) * (p.quantity || 1)), 0);

  // Calcul unifié via le moteur de pricing partagé : AUCUN tarif n'est inventé.
  const laborCost = computeLaborCost(laborSettings, totalArea);

  let installationCost = snapshot ? snapshot.installation.cost : (data.includeInstallation ? (laborCost.installationCost ?? 0) : 0);
  let deliveryCost = snapshot ? snapshot.delivery.cost : 0;
  let techniciansRequired = snapshot ? snapshot.installation.techniciansRequired : (data.techniciansRequired || 0);
  let totalQuote = snapshot ? snapshot.total : data.totalQuote;

  if (!snapshot && data.includeDelivery) {
    deliveryCost = computeDeliveryCost(deliverySettings, {
      subtotal: data.productsSubtotal ?? data.subtotal ?? 0,
      zoneId: data.selectedZoneId ?? null,
      cityId: data.selectedCityId ?? null,
    });
  }

  const structuredQuote: QuoteRequest = {
    id: docSnap.id,
    number: data.number || `EST-${docSnap.id.substring(0,6).toUpperCase()}`,
    client: {
      companyName: data.client?.companyName || data.client?.name || data.companyName || '',
      email: data.client?.email || data.email || '',
      phone: data.client?.phone || data.phone || '',
      address: data.client?.address || data.address || '',
      notes: data.client?.notes || data.notes || '',
      sitePhoto: data.client?.sitePhoto || data.sitePhoto || data.installationPhoto || data.quoteDetails?.sitePhoto || '',
    },
    products: productsRaw.map((p: any) => {
      let rentalPeriod = undefined;
      if (p.rentalPeriod && p.rentalPeriod.from && p.rentalPeriod.to) {
        const fromDate = p.rentalPeriod.from.toDate ? p.rentalPeriod.from.toDate() : new Date(p.rentalPeriod.from);
        const toDate = p.rentalPeriod.to.toDate ? p.rentalPeriod.to.toDate() : new Date(p.rentalPeriod.to);
        rentalPeriod = {
          from: fromDate,
          to: toDate
        };
      }

      let rentalDate = undefined;
      if (p.rentalDate) {
        const date = p.rentalDate.toDate ? p.rentalDate.toDate() : new Date(p.rentalDate);
        rentalDate = date;
      }

      return {
        ...p,
        lineTotal: p.lineTotal || 0,
        rentalPeriod: rentalPeriod,
        rentalDate: rentalDate,
        rentalStartTime: p.rentalStartTime,
        rentalEndTime: p.rentalEndTime,
      };
    }),
    installationCost: snapshot ? snapshot.installation.cost : (data.installationCost ?? data.quoteDetails?.installationCost ?? installationCost),
    deliveryCost: snapshot ? snapshot.delivery.cost : (data.deliveryCost ?? data.quoteDetails?.deliveryCost ?? deliveryCost),
    totalQuote,
    priceSnapshot: snapshot ?? undefined,
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : new Date(),
    isRead: data.isRead,
    status: data.status || 'pending',
    includeInstallation: data.includeInstallation,
    includeDelivery: data.includeDelivery,
    transactionType: data.transactionType,
    rentalPeriod: data.rentalPeriod ? {
      from: data.rentalPeriod.from?.toDate ? data.rentalPeriod.from.toDate() : new Date(data.rentalPeriod.from),
      to: data.rentalPeriod.to?.toDate ? data.rentalPeriod.to.toDate() : new Date(data.rentalPeriod.to),
    } : undefined,
    rentalStartTime: data.rentalStartTime,
    rentalEndTime: data.rentalEndTime,
    width: data.width,
    height: data.height,
    unconfiguredCityQuery: data.unconfiguredCityQuery,
    selectedCityId: data.selectedCityId,
    isDeliveryCostFinal: data.isDeliveryCostFinal ?? false,
    emailVerified: data.emailVerified ?? false,
    screenType: data.screenType,
    productName: data.productName,
    lang: data.lang,
    techniciansRequired,
    supplierId: data.supplierId,
    trackingNumber: data.trackingNumber,
    assignedAt: data.assignedAt?.toDate ? data.assignedAt.toDate() : undefined,
    history: (data.history || []).map((h: any) => ({
      ...h,
      timestamp: h.timestamp?.toDate ? h.timestamp.toDate() : new Date(h.timestamp),
    })).sort((a: any, b: any) => b.timestamp - a.timestamp),
    supplierNotes: data.supplierNotes,
    supplierTechDetails: data.supplierTechDetails,
    returnReason: data.returnReason,
    pdfSettings: data.pdfSettings,
    pdfUrl: data.pdfUrl,
    contractUrl: data.contractUrl,
  };

  return structuredQuote;
}

// ─────────────────────────────────────────────────────────────
// Phase 4 — In-memory cache for legacy quote counts
// Legacy quotes (documents without transactionType field) are
// relatively static — caching avoids redundant full collection scans
// ─────────────────────────────────────────────────────────────
let _legacyCountsCache: { data: { counts: Record<string, number>; sums: Record<string, number> } | null; timestamp: number; supplierId: string | null } | null = null;
const LEGACY_CACHE_TTL_MS = 30_000; // 30 seconds

export async function getQuoteCounts(clientSupplierId?: string, transactionType?: 'sale' | 'rental'): Promise<{ counts: Record<string, number>, sums: Record<string, number> }> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { counts: {}, sums: {} };

  const user = await getCurrentAdminUser();
  if (!user || 'error' in user) return { counts: {}, sums: {} };

  const assistance = user.role === 'admin' ? await getActiveAssistanceSession() : null;
  const effectiveSupplierId =
    user.role === 'fournisseur'
      ? user.uid
      : assistance?.targetType === 'fournisseur'
      ? assistance.targetId
      : clientSupplierId;
  const statuses = ['pending', 'processed', 'returned', 'in_progress', 'sent', 'archived', 'trashed', 'rented'];
  const counts: Record<string, number> = {};
  const sums: Record<string, number> = {};

  statuses.forEach(s => { counts[s] = 0; sums[s] = 0; });

  // If filtering by supplier or transactionType, use count() aggregation + lightweight sum query
  if (effectiveSupplierId || transactionType) {
    try {
      // Phase 1: per-status counts via Firestore count() aggregation (index-only, no doc reads)
      const countPromises = statuses.map(async (status) => {
        let q: Query = adminDb.collection('quotes').where('status', '==', status);
        if (effectiveSupplierId) q = q.where('supplierId', '==', effectiveSupplierId);
        if (transactionType) q = q.where('transactionType', '==', transactionType);
        const snap = await q.count().get();
        counts[status] = snap.data().count || 0;
      });
      await Promise.all(countPromises);

      // Phase 2: lightweight sum query — only transfer 2 numeric fields per doc
      let sumQ: Query = adminDb.collection('quotes');
      if (effectiveSupplierId) sumQ = sumQ.where('supplierId', '==', effectiveSupplierId);
      if (transactionType) sumQ = sumQ.where('transactionType', '==', transactionType);
      const sumSnap = await sumQ.select('status', 'totalClient', 'totalQuote').get();
      sumSnap.forEach(doc => {
        const d = doc.data();
        if (statuses.includes(d.status)) {
          sums[d.status] += (d.totalClient || d.totalQuote || 0);
        }
      });

      // Phase 3: legacy quotes (no transactionType field) — cached to avoid repeated scans
      if (transactionType === 'sale') {
        const now = Date.now();
        const cacheValid = _legacyCountsCache && _legacyCountsCache.supplierId === effectiveSupplierId && (now - _legacyCountsCache.timestamp) < LEGACY_CACHE_TTL_MS;

        if (cacheValid && _legacyCountsCache!.data) {
          const cached = _legacyCountsCache!.data;
          for (const s of statuses) {
            counts[s] += cached.counts[s] || 0;
            sums[s] += cached.sums[s] || 0;
          }
        } else {
          // Use count() aggregation for legacy counts
          const legacyCountPromises = statuses.map(async (status) => {
            let q: Query = adminDb.collection('quotes')
              .where('status', '==', status)
              .where('transactionType', 'not-in', ['sale', 'rental']);
            if (effectiveSupplierId) q = q.where('supplierId', '==', effectiveSupplierId);
            const snap = await q.count().get();
            return { status, count: snap.data().count || 0 };
          });
          const legacyCountResults = await Promise.all(legacyCountPromises);
          legacyCountResults.forEach(r => { counts[r.status] += r.count; });

          // Lightweight sum query for legacy docs
          let legacySumQ: Query = adminDb.collection('quotes')
            .where('transactionType', 'not-in', ['sale', 'rental']);
          if (effectiveSupplierId) legacySumQ = legacySumQ.where('supplierId', '==', effectiveSupplierId);
          const legacySumSnap = await legacySumQ.select('status', 'totalClient', 'totalQuote').get();
          const legacyCounts: Record<string, number> = {};
          const legacySums: Record<string, number> = {};
          statuses.forEach(s => { legacyCounts[s] = 0; legacySums[s] = 0; });
          legacySumSnap.forEach(doc => {
            const d = doc.data();
            if (statuses.includes(d.status)) {
              legacySums[d.status] += (d.totalClient || d.totalQuote || 0);
            }
          });
          for (const s of statuses) {
            sums[s] += legacySums[s] || 0;
            legacyCounts[s] = legacyCountResults.find(r => r.status === s)?.count || 0;
          }

          // Update cache
          _legacyCountsCache = {
            data: { counts: legacyCounts, sums: legacySums },
            timestamp: now,
            supplierId: effectiveSupplierId,
          };
        }
      }
    } catch (e) {
      console.error(e);
    }
    return { counts, sums };
  }

  // Phase 3: No global recalculation — use pre-computed stats document
  try {
    const stats = await getQuoteStats();
    for (const [key, value] of Object.entries(stats)) {
      if (typeof value === 'object' && value !== null && 'count' in value) {
        counts[key] = value.count || 0;
        sums[key] = value.total || 0;
      }
    }
  } catch (error) {
    console.error("Error reading stats document:", error);
  }

  return { counts, sums };
}

// ─────────────────────────────────────────────────────────────
// Phase 2 — Persistent stats engine (settings/quote_stats)
// ─────────────────────────────────────────────────────────────

export async function calibrateQuoteStats() {
  await requireAdminFresh();
  const result = await resyncStats();
  if (!result) return null;

  const counts: Record<string, number> = {};
  const sums: Record<string, number> = {};

  for (const [key, value] of Object.entries(result)) {
    if (typeof value === 'object' && value !== null && 'count' in value) {
      counts[key] = (value as any).count || 0;
      sums[key] = (value as any).total || 0;
    }
  }

  return { counts, sums };
}



// ─────────────────────────────────────────────────────────────
// In-memory cache for getPaginatedQuotes legacy fallback results
// Legacy docs are static — a 30s TTL avoids redundant queries
// across tab switches without risking staleness
// ─────────────────────────────────────────────────────────────
let _legacyQuotesCache: {
  data: QueryDocumentSnapshot[];
  timestamp: number;
  supplierId: string | null;
  status: string;
} | null = null;
const LEGACY_QUOTES_CACHE_TTL_MS = 30_000;

export async function getPaginatedQuotes({
  status,
  limit = 6,
  startAfterId,
  supplierId: clientSupplierId,
  transactionType,
  startDate,
  endDate,
}: {
  status?: string;
  limit?: number;
  startAfterId?: string | null;
  supplierId?: string;
  transactionType?: 'sale' | 'rental';
  startDate?: string | null;
  endDate?: string | null;
}) {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  const user = await getCurrentAdminUser();
  if (!user || 'error' in user) return { requests: [], lastId: null, unauthorized: true };

  const safeSupplierId = (clientSupplierId === '$undefined' || clientSupplierId === 'undefined') 
    ? null 
    : clientSupplierId ?? null;

  const assistance = user.role === 'admin' ? await getActiveAssistanceSession() : null;
  // Force strict filtering for suppliers or admin in supplier assistance mode
  const effectiveSupplierId =
    user.role === 'fournisseur'
      ? user.uid
      : assistance?.targetType === 'fournisseur'
      ? assistance.targetId
      : safeSupplierId;

  // Phase 1 perf: list-only field projection — heavy fields (history, pdfSettings, verificationToken)
  // are excluded from the list query. They are loaded on-demand via getQuoteRequest().
  const LIST_FIELDS = [
    'number', 'client', 'companyName', 'status', 'createdAt', 'treatedAt',
    'totalPurchase', 'totalClient', 'totalQuote', 'supplierId', 'trackingNumber',
    'isReturned', 'isLocked', 'treatedBy', 'treatedByName', 'treatedByRole',
    'emailVerified', 'products', 'deliveryCost', 'installationCost',
    'supplierNotes', 'returnReason', 'sitePhoto', 'phone', 'email',
    'transactionType', 'rentalPeriod', 'rentalStartTime', 'rentalEndTime'
  ];

  const toIso = (val: any): string | null => {
    if (!val) return null;
    if (typeof val.toDate === 'function') return val.toDate().toISOString();
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'string') return val;
    return null;
  };

  const mapDoc = (doc: DocumentSnapshot) => {
    const data = doc.data() || {};
    return {
      id: doc.id,
      number: data.number || `EST-${doc.id.substring(0, 6).toUpperCase()}`,
      client: data.client?.companyName || (data.client as any)?.name || data.companyName || 'Unknown Client',
      email: data.client?.email || data.email || '',
      phone: data.client?.phone || data.phone || '',
      status: data.status || 'pending',
      createdAt: toIso(data.createdAt) || new Date(0).toISOString(),
      treatedAt: toIso(data.treatedAt),
      totalPurchase: data.totalPurchase || 0,
      totalClient: data.totalClient || 0,
      totalQuote: data.totalQuote
        || (data.products || []).reduce((s: number, p: any) => s + (p.lineTotal || 0), 0) + (data.deliveryCost || 0) + (data.installationCost || 0),
      supplierId: typeof data.supplierId === 'string' ? data.supplierId : (data.supplierId?.id || null),
      trackingNumber: data.trackingNumber || null,
      isReturned: data.isReturned || false,
      isLocked: data.isLocked || false,
      treatedBy: data.treatedBy || null,
      treatedByName: data.treatedByName || null,
      treatedByRole: data.treatedByRole || null,
      emailVerified: data.emailVerified || false,
      products: (data.products || []).map((p: any) => ({
        id: p.id || '',
        name: p.name || '',
        quantity: p.quantity || 0,
        purchasePrice: p.purchasePrice || 0,
        sellingPrice: p.sellingPrice || 0,
        lineTotal: p.lineTotal || 0,
      })),
      deliveryCost: data.deliveryCost || 0,
      installationCost: data.installationCost || 0,
      supplierNotes: data.supplierNotes || null,
      returnReason: data.returnReason || null,
      sitePhoto: data.client?.sitePhoto || data.sitePhoto || null,
      transactionType: data.transactionType || null,
      rentalPeriod: data.rentalPeriod ? {
        from: toIso(data.rentalPeriod.from),
        to: toIso(data.rentalPeriod.to)
      } : null,
      rentalStartTime: data.rentalStartTime || null,
      rentalEndTime: data.rentalEndTime || null,
    };
  };

  const applyProjection = (q: Query) => {
    try {
      return (q as any).select(...LIST_FIELDS);
    } catch {
      return q; // Fallback if .select() not available
    }
  };

  try {
    // ── Primary query: strictly-typed sale OR rental documents ──
    let q: Query = adminDb.collection('quotes');

    if (effectiveSupplierId) {
      q = q.where('supplierId', '==', effectiveSupplierId);
    }

    if (transactionType) {
      q = q.where('transactionType', '==', transactionType);
    }

    if (status) {
      q = q.where('status', '==', status);
    }
    const effectiveLimit = (startDate || endDate) ? Math.max(limit * 20, 200) : limit;
    q = applyProjection(q.orderBy('createdAt', 'desc').limit(effectiveLimit));

    if (startAfterId && !(startDate || endDate)) {
      const lastDoc = await adminDb.collection('quotes').doc(startAfterId).get();
      if (lastDoc.exists) {
        q = q.startAfter(lastDoc);
      }
    }

    const snapshot = await q.get();
    let allDocs = snapshot.docs;

    // ── For 'sale' mode: also include legacy quotes without the transactionType field ──
    // These are documents created before the Sale/Rental separation was implemented.
    // Firestore `not-in` catches docs where the field is absent or has a non-matching value.
    if (transactionType === 'sale' && !startAfterId) {
      // Only on first page to keep pagination simple; legacy docs backfill happens over time
      const now = Date.now();
      const cacheValid = _legacyQuotesCache
        && _legacyQuotesCache.supplierId === effectiveSupplierId
        && _legacyQuotesCache.status === status
        && (now - _legacyQuotesCache.timestamp) < LEGACY_QUOTES_CACHE_TTL_MS;
      if (cacheValid) {
        const existingIds = new Set(allDocs.map(d => d.id));
        _legacyQuotesCache!.data.forEach(d => {
          if (!existingIds.has(d.id)) allDocs.push(d);
        });
        allDocs.sort((a, b) => {
          const tA = a.data()?.createdAt?.toMillis?.() ?? 0;
          const tB = b.data()?.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        allDocs = allDocs.slice(0, limit);
      } else {
        try {
          let legacyQ: Query = adminDb.collection('quotes');
          if (effectiveSupplierId) {
            legacyQ = legacyQ.where('supplierId', '==', effectiveSupplierId);
          }
        if (status) {
          legacyQ = legacyQ.where('status', '==', status);
        }
        legacyQ = applyProjection(
          legacyQ
            .where('transactionType', 'not-in', ['sale', 'rental'])
            .orderBy('transactionType')
            .orderBy('createdAt', 'desc')
            .limit(limit)
        );
        const legacySnap = await legacyQ.get();
        _legacyQuotesCache = {
          data: legacySnap.docs,
          timestamp: now,
          supplierId: effectiveSupplierId,
          status,
        };
        const existingIds = new Set(allDocs.map(d => d.id));
        legacySnap.docs.forEach(d => { if (!existingIds.has(d.id)) allDocs.push(d); });
        allDocs.sort((a, b) => {
          const tA = a.data()?.createdAt?.toMillis?.() ?? 0;
          const tB = b.data()?.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        allDocs = allDocs.slice(0, limit);
      } catch (legacyErr) {
        console.warn('[getPaginatedQuotes] Legacy query skipped:', legacyErr);
      }
      }
    }

    if (allDocs.length === 0) return { requests: [], lastId: null };

    let requests = allDocs.map(mapDoc);
    if (startDate) {
      const toLocalYmd = (iso: string | null) => {
        if (!iso) return '';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '';
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const rangeEnd = endDate || startDate;
      requests = requests.filter((r) => {
        const refDate =
          r.status === 'processed' || r.status === 'delivered' || r.status === 'archived' || r.status === 'trashed'
            ? toLocalYmd(r.treatedAt) || toLocalYmd(r.createdAt)
            : toLocalYmd(r.createdAt);
        return refDate >= startDate && refDate <= rangeEnd;
      });
      requests = requests.slice(0, limit);
    }

    // Check real DB history existence (audit_events + legacy quote.history) for each returned quote
    const hasHistorySet = new Set<string>();
    const ids = requests.map((r) => r.id);
    try {
      for (let i = 0; i < ids.length; i += 30) {
        const chunk = ids.slice(i, i + 30);
        if (chunk.length === 0) continue;
        const auditSnap = await adminDb
          .collection('audit_events')
          .where('documentId', 'in', chunk)
          .select('documentId')
          .get();
        auditSnap.docs.forEach((d) => {
          const docId = d.data()?.documentId;
          if (docId) hasHistorySet.add(docId);
        });
      }
      const missingIds = ids.filter((id) => !hasHistorySet.has(id));
      if (missingIds.length > 0) {
        const refs = missingIds.map((id) => adminDb.collection('quotes').doc(id));
        const snaps = await adminDb.getAll(...refs, { fieldMask: ['history'] });
        snaps.forEach((s) => {
          if (s.exists && Array.isArray(s.data()?.history) && s.data()!.history.length > 0) {
            hasHistorySet.add(s.id);
          }
        });
      }
    } catch (histErr) {
      console.warn('[getPaginatedQuotes] History presence check skipped:', histErr);
    }

    requests = requests.map((r) => ({ ...r, hasHistory: hasHistorySet.has(r.id) }));
    const lastId = requests.length > 0 ? requests[requests.length - 1].id : null;
    return { requests, lastId };
  } catch (error) {
    console.error("Error in getPaginatedQuotes:", error);
    throw error;
  }
}


export async function getQuoteRequests({
  status,
  limit = 6,
  startAfterId = null,
  isLightweight = false,
}: {
  status?: string | string[];
  limit?: number;
  startAfterId?: string | null;
  isLightweight?: boolean;
}): Promise<{ requests: QuoteRequest[]; lastId: string | null; totalCount: number }> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  try {
    const user = await getCurrentAdminUser();
    if (!user || 'error' in user) throw new Error("Unauthorized");

    let query: Query = adminDb.collection('quotes');
    const assistance = user.role === 'admin' ? await getActiveAssistanceSession() : null;

    // Role-based filtering
    if (user.role === 'fournisseur') {
      query = query.where('supplierId', '==', user.uid);
    } else if (assistance?.targetType === 'fournisseur') {
      query = query.where('supplierId', '==', assistance.targetId);
    } else if (typeof status === 'string' && (status === '$undefined' || status === 'undefined')) {
      // Guard against common serialization bugs
      return { requests: [], lastId: null, totalCount: 0 };
    }

    // Status filtering (Server-side)
    if (status) {
      if (Array.isArray(status)) {
        if (status.length > 0) {
          query = query.where('status', 'in', status);
        }
      } else {
        query = query.where('status', '==', status);
      }
    }

    // Total count for the current filter
    const totalSnapshot = await query.count().get();
    const totalCount = totalSnapshot.data().count;

    // Sorting and Pagination
    query = query.orderBy('createdAt', 'desc');

    if (startAfterId) {
      const lastDoc = await adminDb.collection('quotes').doc(startAfterId).get();
      if (lastDoc.exists) {
        query = query.startAfter(lastDoc);
      }
    }

    query = query.limit(limit);

    const snapshot = await query.get();
    if (snapshot.empty) {
      return { requests: [], lastId: null, totalCount: 0 };
    }

    const requests = snapshot.docs.map((doc) => {
      const data = doc.data();

      if (isLightweight) {
        // Return only essential fields for the table
        return {
          id: doc.id,
          // Flat aliases for optimization guide compatibility
          numero: data.number || `EST-${doc.id.substring(0, 6).toUpperCase()}`,
          clientName: data.client?.companyName || data.companyName || 'Unknown',
          clientPhone: data.client?.phone || data.phone || '',
          clientEmail: data.client?.email || data.email || '',
          total: data.totalQuote || 0,
          
          // Existing structure for UI compatibility
          number: data.number || `EST-${doc.id.substring(0, 6).toUpperCase()}`,
          client: {
            companyName: data.client?.companyName || data.companyName || 'Unknown',
            phone: data.client?.phone || data.phone || '',
            email: data.client?.email || data.email || '',
          },
          status: data.status || 'pending',
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
          totalQuote: data.totalQuote || 0,
          sitePhoto: data.client?.sitePhoto || data.sitePhoto || null,
          isRead: data.isRead ?? true,
          emailVerified: data.emailVerified ?? false,
          trackingNumber: data.trackingNumber,
          supplierId: data.supplierId,
          isReturned: data.isReturned ?? false,
        } as any;
      }

      // Full data (for backward compatibility or explicit full fetch)
      const productsRaw = data.products || data.quoteDetails?.products || [];
      const products = productsRaw.map((p: any) => ({
        ...p,
        rentalPeriod: (p.rentalPeriod && p.rentalPeriod.from && p.rentalPeriod.to) ? {
          from: p.rentalPeriod.from.toDate ? p.rentalPeriod.from.toDate() : new Date(p.rentalPeriod.from),
          to: p.rentalPeriod.to.toDate ? p.rentalPeriod.to.toDate() : new Date(p.rentalPeriod.to)
        } : undefined,
        rentalDate: p.rentalDate?.toDate ? p.rentalDate.toDate() : (p.rentalDate ? new Date(p.rentalDate) : undefined)
      }));

      return {
        id: doc.id,
        client: {
          companyName: data.client?.companyName || data.client?.name || data.companyName || '',
          email: data.client?.email || data.email || '',
          phone: data.client?.phone || data.phone || '',
          address: data.client?.address || data.address || '',
          notes: data.client?.notes || data.notes || '',
          sitePhoto: data.client?.sitePhoto || data.sitePhoto || data.installationPhoto || ''
        },
        products: products,
        totalQuote: data.totalQuote,
        includeInstallation: data.includeInstallation,
        includeDelivery: data.includeDelivery,
        deliveryCost: data.deliveryCost,
        installationCost: data.installationCost,
        isDeliveryCostFinal: data.isDeliveryCostFinal ?? false,
        unconfiguredCityQuery: data.unconfiguredCityQuery,
        selectedCityId: data.selectedCityId,
        transactionType: data.transactionType,
        width: data.width,
        height: data.height,
        productName: data.productName,
        isRead: data.isRead,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
        status: data.status || 'pending',
        emailVerified: data.emailVerified ?? false,
        screenType: data.screenType,
        lang: data.lang,
        techniciansRequired: data.techniciansRequired || 0,
        supplierId: data.supplierId,
        trackingNumber: data.trackingNumber,
        assignedAt: data.assignedAt?.toDate ? data.assignedAt.toDate().toISOString() : undefined,
        history: (data.history || []).map((h: any) => ({
          ...h,
          timestamp: h.timestamp?.toDate ? h.timestamp.toDate().toISOString() : new Date(h.timestamp).toISOString(),
        })).sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
        supplierNotes: data.supplierNotes,
        returnReason: data.returnReason,
      } as any;
    });

    const lastId = snapshot.docs.length === limit ? snapshot.docs[snapshot.docs.length - 1].id : null;

    return { requests, lastId, totalCount };
  } catch (err) {
    console.error('Error fetching paginated quotes:', err);
    throw err;
  }
}


async function findQuoteRef(adminDb: Firestore, quoteId: string): Promise<DocumentReference | null> {
  const docRef = adminDb.collection('quotes').doc(quoteId);
  const docSnap = await docRef.get();
  return docSnap.exists ? docRef : null;
}

async function sendSupplierEmail(params: {
  supplierEmail: string;
  supplierName?: string;
  quoteId: string;
  quoteNumber: string;
  clientName: string;
  productOrProjectName?: string;
  message?: string;
  transmittedAt?: string;
}) {
  try {
    const { transporter, fromHeader, host, user, pass } = await getSmtpTransport();

    if (!host || !user || !pass) {
      console.warn('[SupplierEmail] SMTP credentials not configured, skipping supplier email.', {
        quoteId: params.quoteId,
      });
      return { sent: false as const, reason: 'smtp_unconfigured' };
    }

    const emailHtml = buildSupplierEmailHtml(params);
    const emailText = buildSupplierEmailText(params);

    await transporter.sendMail({
      from: fromHeader,
      to: params.supplierEmail,
      subject: `[PixiaTech] Nouvelle demande à traiter — N° ${params.quoteNumber}`,
      text: emailText,
      html: emailHtml,
    });
    return { sent: true as const };
  } catch (err) {
    console.error('[SupplierEmail] Failed to send supplier email (non-blocking):', {
      quoteId: params.quoteId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { sent: false as const, reason: 'smtp_error' };
  }
}

export async function updateQuoteStatus(quoteId: string, data: Partial<QuoteRequest>) {
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  const docRef = await findQuoteRef(adminDb, quoteId);
  if (!docRef) throw new Error("Quote not found");

  const adminUser = await requireRole('admin', 'fournisseur', 'commercial');

  const quoteSnap = await docRef.get();
  const quoteData = quoteSnap.data();

  // Security check for suppliers
  if (adminUser.role === 'fournisseur') {
    if (quoteData?.supplierId !== adminUser.uid) {
      throw new Error("Unauthorized: You cannot modify this quote.");
    }
  }

  // Prepare list of users to notify (Admins + Commercial in charge)
  const getTargetUsers = async () => {
    const targets = new Set<string>();
    // 1. Add the commercial in charge
    if (quoteData?.userId) targets.add(quoteData.userId);
    // 2. Add the person who last treated it (if different)
    if (quoteData?.treatedBy) targets.add(quoteData.treatedBy);
    // 3. Add all approved admins
    const adminsSnap = await adminDb.collection('users')
      .where('role', '==', 'admin')
      .where('status', '==', 'approved')
      .get();
    adminsSnap.forEach(doc => targets.add(doc.id));
    // 4. Remove the person who is making the change
    targets.delete(adminUser.uid);
    return Array.from(targets);
  };

  // Clean up $undefined serialization artifacts
  const updatePayload: Record<string, any> = {};
  Object.keys(data).forEach(key => {
    const val = (data as any)[key];
    if (val === '$undefined' || val === 'undefined') {
      updatePayload[key] = null;
    } else {
      updatePayload[key] = val;
    }
  });

  const notifications: any[] = [];

  if (data.status) {
    let details = `Status changed to ${translateStatus(data.status)}`;
    const now = new Date();
    const dateStr = now.toLocaleDateString('fr-FR');
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    if (data.status === 'in_progress' && data.supplierId) {
      const previousSupplierId = typeof quoteData?.supplierId === 'string' && quoteData.supplierId ? quoteData.supplierId : null;
      const previousStatus = quoteData?.status;
      const isSupplierAssignmentOrReassignment =
        previousSupplierId !== data.supplierId || previousStatus !== 'in_progress';

      const supplier = await getUser(data.supplierId);
      details = `Submitted to supplier: ${supplier?.displayName || 'Unknown'}`;
      updatePayload.assignedAt = FieldValue.serverTimestamp();
      if (data.treatedBy && !data.treatedAt) {
        updatePayload.treatedAt = FieldValue.serverTimestamp();
      }

      if (isSupplierAssignmentOrReassignment && supplier && supplier.uid !== adminUser.uid) {
        const quoteNumber = String(quoteData?.number || quoteId.substring(0, 8));
        const clientName = String(
          quoteData?.client?.companyName || quoteData?.client?.name || quoteData?.companyName || 'Client'
        );
        const firstProduct = Array.isArray(quoteData?.products) ? quoteData.products[0] : undefined;
        const productOrProjectName = String(
          quoteData?.productName ||
          quoteData?.projectName ||
          firstProduct?.name ||
          firstProduct?.title ||
          quoteData?.screenType ||
          ''
        ).trim();
        const supplierNote = typeof data.supplierNotes === 'string'
          ? data.supplierNotes
          : typeof quoteData?.supplierNotes === 'string'
          ? quoteData.supplierNotes
          : undefined;

        notifications.push({
          userId: supplier.uid,
          type: 'estimation_sent',
          title: 'Nouveau devis reçu',
          description: `Devis N°${quoteNumber} (${clientName}) vous a été soumis le ${dateStr} à ${timeStr}.`,
          href: `/admin/quotes/${quoteId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: quoteId
        });

        if (supplier.email) {
          await sendSupplierEmail({
            supplierEmail: supplier.email,
            supplierName: supplier.displayName || undefined,
            quoteId,
            quoteNumber,
            clientName,
            productOrProjectName: productOrProjectName || undefined,
            message: supplierNote,
            transmittedAt: `${dateStr} à ${timeStr}`,
          });
        }
      }
    }

    // NEW: Handle "returned" (when supplier sends back the price)
    if (data.status === 'returned') {
      const targets = await getTargetUsers();
      targets.forEach(uid => {
        notifications.push({
          userId: uid,
          type: 'estimation',
          title: 'Devis complété par le fournisseur',
          description: `Le fournisseur a retourné les prix pour le devis N°${quoteId.substring(0, 8)} (${quoteData?.client?.companyName || 'Client'}).`,
          href: `/admin/quotes/${quoteId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: quoteId
        });
      });
    }

    // NEW: Handle "sent" (Delivery in progress)
    if (data.status === 'sent') {
      const targets = await getTargetUsers();
      targets.forEach(uid => {
        notifications.push({
          userId: uid,
          type: 'delivery',
          title: 'Devis en livraison',
          description: `Le devis N°${quoteId.substring(0, 8)} (${quoteData?.client?.companyName || 'Client'}) a été marqué comme en livraison.`,
          href: `/admin/quotes/${quoteId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: quoteId
        });
      });
    }

    // When supplier rejects an estimation
    if (data.status === 'in_progress' && data.supplierNotes && data.supplierNotes.toLowerCase().includes('reject')) {
      const targets = await getTargetUsers();
      targets.forEach(uid => {
        notifications.push({
          userId: uid,
          type: 'estimation_rejected',
          title: 'Devis rejeté',
          description: `Le fournisseur a rejeté le devis N°${quoteId.substring(0, 8)} (${quoteData?.client?.companyName || 'Client'}).`,
          href: `/admin/quotes/${quoteId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: quoteId
        });
      });
    }
    
    // When supplier creates an order (delivered status in system)
    if (data.status === 'delivered') {
      const targets = await getTargetUsers();
      targets.forEach(uid => {
        notifications.push({
          userId: uid,
          type: 'order_created',
          title: 'Commande confirmée par le fournisseur',
          description: `Une commande a été créée pour le devis N°${quoteId.substring(0, 8)} (${quoteData?.client?.companyName || 'Client'}).`,
          href: `/admin/quotes/${quoteId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: quoteId
        });
      });
    }
    
    // Default notifications for other status changes (processed, etc.)
    if (['processed', 'delivered'].includes(data.status)) {
      const targets = await getTargetUsers();
      targets.forEach(uid => {
        notifications.push({
          userId: uid,
          type: 'estimation',
          title: `Devis ${data.status === 'processed' ? 'traité' : 'livré'}`,
          description: `Le devis N°${quoteId.substring(0, 8)} (${quoteData?.client?.companyName || 'Client'}) a été marqué comme ${data.status === 'processed' ? 'traité' : 'livré'}.`,
          href: `/admin/quotes/${quoteId}`,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: quoteId
        });
      });
    }

    // Record treatedBy/treatedAt on processing/validation if not already attributed to another commercial
    if (['processed', 'delivered', 'returned'].includes(data.status)) {
      if (!quoteData?.treatedBy || adminUser.role === 'commercial') {
        updatePayload.treatedBy = adminUser.uid;
        updatePayload.treatedByName = adminUser.displayName || adminUser.email || 'Utilisateur';
        updatePayload.treatedByRole = adminUser.role;
      }
      if (!quoteData?.treatedAt && !data.treatedAt) {
        updatePayload.treatedAt = FieldValue.serverTimestamp();
      }
    }

    const historyEntry: Omit<QuoteHistoryEntry, 'timestamp'> & { timestamp: Timestamp } = {
      userId: adminUser.uid,
      userName: adminUser.displayName || 'Admin',
      userPhotoUrl: adminUser.photoURL || '',
      action: 'Mise à jour du statut',
      details: details,
      timestamp: Timestamp.fromDate(new Date()),
    };
    updatePayload.history = FieldValue.arrayUnion(historyEntry);
  }

  // Detect price and field changes for complete audit traceability
  const auditChanges: AuditFieldChange[] = [];
  if (data.status && data.status !== quoteData?.status) {
    auditChanges.push({
      field: 'status',
      label: 'Statut',
      oldValue: quoteData?.status || null,
      newValue: data.status,
    });
  }
  const trackedPriceFields: Array<{ key: string; label: string }> = [
    { key: 'totalClient', label: 'Prix client (€)' },
    { key: 'totalPurchase', label: 'Prix achat (€)' },
    { key: 'totalQuote', label: 'Montant total (€)' },
    { key: 'deliveryCost', label: 'Frais de livraison (€)' },
    { key: 'installationCost', label: 'Frais d’installation (€)' },
  ];
  for (const { key, label } of trackedPriceFields) {
    const newVal = (data as any)[key];
    const oldVal = (quoteData as any)?.[key];
    if (typeof newVal === 'number' && newVal !== oldVal) {
      auditChanges.push({ field: String(key), label, oldValue: oldVal ?? 0, newValue: newVal });
    }
  }
  if (data.supplierId && data.supplierId !== quoteData?.supplierId) {
    auditChanges.push({
      field: 'supplierId',
      label: 'Fournisseur assigné',
      oldValue: quoteData?.supplierId || null,
      newValue: data.supplierId,
    });
  }

  // Create batch notifications
  if (notifications.length > 0) {
    const notifBatch = adminDb.batch();
    notifications.forEach(notifData => {
      const notifRef = adminDb.collection('notifications').doc();
      notifBatch.set(notifRef, notifData);
    });
    await notifBatch.commit();
  }

  if (Object.keys(updatePayload).length > 0) {
    updatePayload.updatedAt = FieldValue.serverTimestamp();
    updatePayload.updatedBy = adminUser.uid;

    // Atomic batch: update quote + append audit_events record in the same commit
    const writeBatch = adminDb.batch();
    const activeAssistance = adminUser.role === 'admin' ? await getActiveAssistanceSession() : null;
    const assistanceTag = activeAssistance
      ? ` [Mode Assistance sur ${activeAssistance.targetName}]`
      : '';
    const quoteNumber = String(quoteData?.number || `EST-${quoteId.substring(0, 6).toUpperCase()}`);
    const clientName = String(
      quoteData?.client?.companyName || quoteData?.client?.name || quoteData?.companyName || 'Client'
    );
    const hasPriceChange = auditChanges.some((c) => c.field !== 'status' && c.field !== 'supplierId');
    const inferred = data.status
      ? inferQuoteActionType(quoteData?.status, data.status, Boolean(data.supplierId))
      : hasPriceChange
      ? { actionType: 'price_change' as AuditActionType, actionLabel: 'Modification des prix' }
      : { actionType: 'update' as AuditActionType, actionLabel: 'Modification du dossier' };

    if (!data.status) {
      const nonStatusEntry: Omit<QuoteHistoryEntry, 'timestamp'> & { timestamp: Timestamp } = {
        userId: adminUser.uid,
        userName: adminUser.displayName || 'Admin',
        userPhotoUrl: adminUser.photoURL || '',
        action: inferred.actionLabel,
        details: auditChanges.length > 0
          ? auditChanges.map((c) => `${c.label}: ${c.oldValue ?? '—'} → ${c.newValue ?? '—'}`).join(' | ')
          : 'Mise à jour des informations du dossier',
        timestamp: Timestamp.fromDate(new Date()),
      };
      updatePayload.history = FieldValue.arrayUnion(nonStatusEntry);
    }

    writeBatch.update(docRef, updatePayload);

    const auditRef = adminDb.collection('audit_events').doc();
    writeBatch.set(
      auditRef,
      buildAuditEventPayload(
        {
          documentId: quoteId,
          documentType: 'estimation',
          documentLabel: `${quoteNumber} — ${clientName}`,
          actionType: inferred.actionType,
          actionLabel: inferred.actionLabel,
          previousStatus: quoteData?.status || null,
          newStatus: data.status || quoteData?.status || null,
          userId: adminUser.uid,
          userName: adminUser.displayName || adminUser.email || 'Utilisateur',
          userPhotoUrl: adminUser.photoURL || '',
          userRole: adminUser.role,
          details: (auditChanges.length > 0
            ? auditChanges.map((c) => `${c.label}: ${c.oldValue ?? '—'} → ${c.newValue ?? '—'}`).join(' · ')
            : inferred.actionLabel) + assistanceTag,
          changes: auditChanges,
          module: 'estimations',
        },
        Timestamp
      )
    );
    await writeBatch.commit();

    // Phase 3 hook: Update persistent stats transactionally
    if (data.status && quoteData?.status !== data.status) {
      const amount = quoteData?.totalClient || quoteData?.totalQuote || 0;
      await updateStatsOnStatusChange(quoteData.status, data.status, amount, 1);
    }
    _analyticsBaseCache = null;
  }

  logAdminActivity({
    action: 'Mise à jour du statut',
    category: 'quote',
    details: `Statut changé pour ${quoteData?.client?.companyName || quoteId} → ${data.status}`,
    targetId: quoteId,
    targetName: quoteData?.client?.companyName || '',
  });

  // Revalidate cache - ignore errors to avoid breaking optimistic UI
  try {
    revalidatePath('/admin', 'layout');
  } catch (error) {
    console.error('Failed to revalidate path after status update:', error);
  }
}

export async function updateQuotePdfUrl(quoteId: string, pdfUrl: string) {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Firestore not initialized' };

  try {
    const docRef = adminDb.collection('quotes').doc(quoteId);
    await docRef.update({ pdfUrl });
    return { success: true };
  } catch (error: any) {
    console.error('Error updating quote PDF URL:', error);
    return { success: false, error: error.message };
  }
}

export async function updateQuoteContractUrl(quoteId: string, contractUrl: string) {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Firestore not initialized' };

  try {
    const docRef = adminDb.collection('quotes').doc(quoteId);
    await docRef.update({ contractUrl });
    return { success: true };
  } catch (error: any) {
    console.error('Error updating quote contract URL:', error);
    return { success: false, error: error.message };
  }
}


export async function moveQuotesToTrash(quoteIds: string[]) {
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  const adminUser = await requireAdminFresh();

  const batch = adminDb.batch();
  const quoteNotifications: any[] = [];
  const statsUpdates: { fromStatus: string, toStatus: string, amount: number }[] = [];

  const findPromises = quoteIds.map(async (id) => {
    const docRef = await findQuoteRef(adminDb, id);
    if (docRef) {
      const quoteSnap = await docRef.get();
      const quoteData = quoteSnap.data();
      
      if (quoteData && quoteData.status !== 'trashed') {
        statsUpdates.push({
          fromStatus: quoteData.status,
          toStatus: 'trashed',
          amount: quoteData.totalClient || quoteData.totalQuote || 0
        });

        const historyEntry: Omit<QuoteHistoryEntry, 'timestamp'> & { timestamp: Timestamp } = {
          userId: adminUser.uid,
          userName: adminUser.displayName || 'Admin',
          userPhotoUrl: adminUser.photoURL || '',
          action: 'Status update',
          details: `Status changed for ${quoteData?.client?.companyName} to ${translateStatus('trashed')}`,
          timestamp: Timestamp.fromDate(new Date()),
        };
        batch.update(docRef, {
          status: 'trashed',
          history: FieldValue.arrayUnion(historyEntry),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: adminUser.uid,
        });
        const trashAuditRef = adminDb.collection('audit_events').doc();
        batch.set(
          trashAuditRef,
          buildAuditEventPayload(
            {
              documentId: id,
              documentType: 'estimation',
              documentLabel: `${quoteData?.number || `EST-${id.substring(0, 6).toUpperCase()}`} — ${quoteData?.client?.companyName || 'Client'}`,
              actionType: 'cancel',
              actionLabel: 'Annulation / Mise en corbeille',
              previousStatus: quoteData.status || null,
              newStatus: 'trashed',
              userId: adminUser.uid,
              userName: adminUser.displayName || adminUser.email || 'Admin',
              userPhotoUrl: adminUser.photoURL || '',
              userRole: adminUser.role,
              details: `Dossier déplacé vers la corbeille`,
              changes: [{ field: 'status', label: 'Statut', oldValue: quoteData.status || null, newValue: 'trashed' }],
              module: 'estimations',
            },
            Timestamp
          )
        );
        
        // Notify user
        if (quoteData?.userId) {
          const now = new Date();
          const dateStr = now.toLocaleDateString('fr-FR');
          const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

          quoteNotifications.push({
            userId: quoteData.userId,
            type: 'estimation_archived',
            title: 'Devis archivé',
            description: `Le devis N°${id.substring(0, 8)} du client ${quoteData?.client?.companyName || 'Client'} a été déplacé vers la corbeille par ${adminUser.displayName || 'un administrateur'} le ${dateStr} à ${timeStr}.`,
            href: '/admin/quote-requests',
            read: false,
            createdAt: FieldValue.serverTimestamp(),
            quoteRequestId: id
          });
        }
      }
    }
  });

  await Promise.all(findPromises);
  await batch.commit();

  // Phase 3 hook
  if (statsUpdates.length > 0) {
    const groupedUpdates: Record<string, { amount: number, count: number }> = {};
    statsUpdates.forEach(u => {
      if (!groupedUpdates[u.fromStatus]) groupedUpdates[u.fromStatus] = { amount: 0, count: 0 };
      groupedUpdates[u.fromStatus].amount += u.amount;
      groupedUpdates[u.fromStatus].count += 1;
    });
    for (const [fromStatus, data] of Object.entries(groupedUpdates)) {
      await updateStatsOnStatusChange(fromStatus, 'trashed', data.amount, data.count);
    }
  }
  
  // Create batch notifications for archiving
  if (quoteNotifications.length > 0) {
    const notifBatch = adminDb.batch();
    quoteNotifications.forEach(notifData => {
      const notifRef = adminDb.collection('notifications').doc();
      notifBatch.set(notifRef, notifData);
    });
   await notifBatch.commit();
   }
   await batch.commit();
   
   // Revalidate cache - ignore errors to avoid breaking optimistic UI
   try {
     revalidatePath('/admin', 'layout');
   } catch (error) {
     console.error('Failed to revalidate path after moving quotes to trash:', error);
   }
}


export async function restoreQuotes(quoteIds: string[]) {
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  const adminUser = await requireAdminFresh();

  const batch = adminDb.batch();
  const findPromises = quoteIds.map(id => findQuoteRef(adminDb, id));
  const docRefs = await Promise.all(findPromises);
  const quoteNotifications: any[] = [];
  const statsUpdates: { fromStatus: string, toStatus: string, amount: number }[] = [];

  for (const docRef of docRefs) {
    if (docRef) {
      const quoteSnap = await docRef.get();
      const quoteData = quoteSnap.data();

      if (quoteData && quoteData.status !== 'pending') {
        statsUpdates.push({
          fromStatus: quoteData.status,
          toStatus: 'pending',
          amount: quoteData.totalClient || quoteData.totalQuote || 0
        });
      }

      batch.update(docRef, {
        status: 'pending',
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: adminUser.uid,
        history: FieldValue.arrayUnion({
          userId: adminUser.uid,
          userName: adminUser.displayName || 'Admin',
          userPhotoUrl: adminUser.photoURL || '',
          action: 'Réactivation du dossier',
          details: `Dossier réactivé (${quoteData?.status || 'archived'} → pending)`,
          timestamp: Timestamp.fromDate(new Date()),
        }),
      });
      const restoreAuditRef = adminDb.collection('audit_events').doc();
      batch.set(
        restoreAuditRef,
        buildAuditEventPayload(
          {
            documentId: docRef.id,
            documentType: 'estimation',
            documentLabel: `${quoteData?.number || `EST-${docRef.id.substring(0, 6).toUpperCase()}`} — ${quoteData?.client?.companyName || 'Client'}`,
            actionType: 'reactivate',
            actionLabel: 'Réactivation du dossier',
            previousStatus: quoteData?.status || null,
            newStatus: 'pending',
            userId: adminUser.uid,
            userName: adminUser.displayName || adminUser.email || 'Admin',
            userPhotoUrl: adminUser.photoURL || '',
            userRole: adminUser.role,
            details: `Dossier restauré en attente`,
            changes: [{ field: 'status', label: 'Statut', oldValue: quoteData?.status || null, newValue: 'pending' }],
            module: 'estimations',
          },
          Timestamp
        )
      );
      
      if (quoteData?.userId) {
        quoteNotifications.push({
          userId: quoteData.userId,
          type: 'estimation_unarchived',
          title: 'Devis désarchivé',
          description: `Votre devis pour ${quoteData?.client?.companyName || 'Client'} a été désarchivé`,
          href: '/admin/quote-requests',
          read: false,
          createdAt: FieldValue.serverTimestamp(),
          quoteRequestId: docRef.id
        });
      }
    }
  }
  await batch.commit();

  // Phase 3 hook
  if (statsUpdates.length > 0) {
    const groupedUpdates: Record<string, Record<string, { amount: number, count: number }>> = {};
    
    statsUpdates.forEach(u => {
      if (!groupedUpdates[u.fromStatus]) groupedUpdates[u.fromStatus] = {};
      if (!groupedUpdates[u.fromStatus][u.toStatus]) {
        groupedUpdates[u.fromStatus][u.toStatus] = { amount: 0, count: 0 };
      }
      groupedUpdates[u.fromStatus][u.toStatus].amount += u.amount;
      groupedUpdates[u.fromStatus][u.toStatus].count += 1;
    });

    for (const [fromStatus, toStatusGroup] of Object.entries(groupedUpdates)) {
      for (const [toStatus, data] of Object.entries(toStatusGroup)) {
        await updateStatsOnStatusChange(fromStatus, toStatus, data.amount, data.count);
      }
    }
  }
   
   // Create batch notifications for unarchiving
   if (quoteNotifications.length > 0) {
     const notifBatch = adminDb.batch();
     quoteNotifications.forEach(notifData => {
       const notifRef = adminDb.collection('notifications').doc();
       notifBatch.set(notifRef, notifData);
     });
     await notifBatch.commit();
   }
   
   // Revalidate cache - ignore errors to avoid breaking optimistic UI
   try {
     revalidatePath('/admin', 'layout');
   } catch (error) {
     console.error('Failed to revalidate path after restoring quotes:', error);
   }
}

export async function permanentDeleteQuotes(quoteIds: string[]) {
  const { adminDb, app } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  const adminUser = await requireAdminFresh();
  const batch = adminDb.batch();
  const findPromises = quoteIds.map(id => findQuoteRef(adminDb, id));
  const docRefs = await Promise.all(findPromises);
  const statsUpdates: { fromStatus: string, toStatus: string | null, amount: number }[] = [];

  for (const docRef of docRefs) {
    if (docRef) {
      const snap = await docRef.get();
      const data = snap.data();
      if (data) {
        statsUpdates.push({
          fromStatus: data.status,
          toStatus: null,
          amount: data.totalClient || data.totalQuote || 0
        });
      }
      batch.delete(docRef);
    }
  }
  await batch.commit();

  // Delete Storage files (PDFs, contracts)
  try {
    const bucket = getStorage(app).bucket();
    const deletePromises: Promise<any>[] = [];
    for (const id of quoteIds) {
      deletePromises.push(
        bucket.file(`quotes/pdfs/${id}.pdf`).delete().catch(() => {}),
        bucket.file(`quotes/contracts/${id}.pdf`).delete().catch(() => {})
      );
    }
    await Promise.all(deletePromises);
  } catch (e) {
    console.warn('Error deleting quote storage files:', e);
  }

  // Phase 3 hook
  if (statsUpdates.length > 0) {
    const groupedUpdates: Record<string, { amount: number, count: number }> = {};
    statsUpdates.forEach(u => {
      if (!groupedUpdates[u.fromStatus]) groupedUpdates[u.fromStatus] = { amount: 0, count: 0 };
      groupedUpdates[u.fromStatus].amount += u.amount;
      groupedUpdates[u.fromStatus].count += 1;
    });
    for (const [fromStatus, data] of Object.entries(groupedUpdates)) {
      await updateStatsOnDelete(fromStatus, data.amount, data.count);
    }
  }
   
   // Revalidate cache - ignore errors to avoid breaking optimistic UI
   try {
     revalidatePath('/admin', 'layout');
   } catch (error) {
     console.error('Failed to revalidate path after permanent delete quotes:', error);
   }
}

export async function permanentDeleteAllTrashedQuotes() {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) throw new Error("Firestore not initialized");

  const adminUser = await requireAdminFresh();

  const query = adminDb.collection('quotes').where('status', '==', 'trashed');
  const snapshot = await query.get();

  if (snapshot.empty) {
    return;
  }

  // Phase 2 hook: Calculate total to decrement from stats
  const totalAmount = snapshot.docs.reduce((acc, doc) => acc + (doc.data().totalClient || doc.data().totalQuote || 0), 0);
  const totalCount = snapshot.docs.length;

  const batchPromises: Promise<any>[] = [];
  let batch = adminDb.batch();
  snapshot.docs.forEach((doc, index) => {
    batch.delete(doc.ref);
    if ((index + 1) % 500 === 0) {
      batchPromises.push(batch.commit());
      batch = adminDb.batch();
    }
  });

  if (snapshot.docs.length % 500 !== 0) {
    batchPromises.push(batch.commit());
  }

   await Promise.all(batchPromises);

   // Phase 3 hook
   await updateStatsOnDelete('trashed', totalAmount, totalCount);
   
   // Revalidate cache - ignore errors to avoid breaking optimistic UI
   try {
     revalidatePath('/admin', 'layout');
   } catch (error) {
     console.error('Failed to revalidate path after permanent delete all trashed quotes:', error);
   }
}

const clientDetailsSchema = z.object({
  companyName: z.string().min(1, 'Company name is required'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(1, 'Phone number is required'),
  address: z.string().min(1, 'Address is required'),
  notes: z.string().optional(),
});

export async function updateQuoteClientDetails(quoteId: string, clientData: unknown) {
  const result = clientDetailsSchema.safeParse(clientData);
  if (!result.success) {
    return { success: false, error: 'Invalid client data.' };
  }

  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Service unavailable.' };

  try {
    const docRef = await findQuoteRef(adminDb, quoteId);
    const adminUser = await requireAdminFresh();

    if (docRef) {
      const historyEntry: Omit<QuoteHistoryEntry, 'timestamp'> & { timestamp: Timestamp } = {
        userId: adminUser.uid,
        userName: adminUser.displayName || 'Admin',
        userPhotoUrl: adminUser.photoURL || '',
        action: 'Update',
        details: 'modified client information',
        timestamp: Timestamp.fromDate(new Date()),
      };

       await docRef.update({
         ...result.data,
         history: FieldValue.arrayUnion(historyEntry),
       });
       
       // Revalidate cache - ignore errors to avoid breaking optimistic UI
       try {
         revalidatePath(`/admin/quotes/${quoteId}`);
         revalidatePath('/admin');
       } catch (error) {
         console.error('Failed to revalidate paths after updating client details:', error);
       }
       return { success: true };
    }
      return { success: false, error: 'Estimate not found or user not authorized.' };
  } catch (error: any) {
    console.error('Error updating client details:', error);
    return { success: false, error: error.message || 'Unable to update the client.' };
  }
}

export async function verifyQuoteToken(token: string): Promise<{ success: boolean; quoteId?: string; userId?: string; error?: string }> {
  const { adminDb } = getFirebaseAdmin();
  try {
    const hashedToken = createHash('sha256').update(token).digest('hex');
    const quotesRef = adminDb.collection('quotes');
    const querySnapshot = await quotesRef.where('verificationToken', '==', hashedToken).limit(1).get();

    if (querySnapshot.empty) {
      return { success: false, error: "Invalid or expired token." };
    }

    const quoteDoc = querySnapshot.docs[0];
    const quoteData = quoteDoc.data();

    const expiresTimestamp = quoteData.verificationTokenExpires;
    if (expiresTimestamp && new Date() > expiresTimestamp.toDate()) {
      return { success: false, error: "The verification link has expired." };
    }

    if (!quoteData.emailVerified) {
      await quoteDoc.ref.update({ emailVerified: true });
    }

    if (!quoteData.userId) {
      return { success: false, error: "No user associated with this estimate." };
    }

    return { success: true, quoteId: quoteDoc.id, userId: quoteData.userId };
  } catch (error) {
    console.error("Error verifying estimate:", error);
    return { success: false, error: 'Internal server error.' };
  }
}


// --- PDF Settings Actions ---

const pdfSettingsSchema = z.object({
  logoUrl: z.string().url("Invalid logo URL").or(z.literal('')).optional(),
  logoWidth: z.coerce.number().min(20).max(300).optional(),
  backgroundUrl: z.string().url("Invalid background URL").or(z.literal('')).optional(),
  companyName: z.string().min(1, "Company name is required"),
  siret: z.string().optional(),
  capital: z.string().optional(),
  address: z.string().min(1, "Address is required"),
  phone: z.string().min(1, "Phone is required"),
  email: z.string().email("Invalid email"),
  textColor: z.string().optional(),
  titleColor: z.string().optional(),
  headerColor: z.string().optional(),
  quoteTitle: z.string().optional(),
  quoteNumberPrefix: z.string().optional(),
  termsAndConditions: z.string().optional(),
});

export async function getPdfSettings(rawUrls = false): Promise<PdfSettings> {
  const { adminDb } = getFirebaseAdmin();
  const defaultSettings: PdfSettings = {
    logoUrl: "https://firebasestorage.googleapis.com/v0/b/pixiatech-client.firebasestorage.app/o/uploads%2Flogo.png?alt=media",
    logoWidth: 190,
    backgroundUrl: "https://firebasestorage.googleapis.com/v0/b/pixiatech-client.firebasestorage.app/o/uploads%2Fbackground.jpg?alt=media",
    companyName: "PIXIATECH",
    siret: "123 456 789 00010 100",
    capital: "100000€",
    address: "123 Rue de l'Exemple, 75001 Paris, France",
    phone: "+33 1 23 45 67 89",
    email: "contact@pixiatech.com",
    textColor: "#000000",
    titleColor: "#000000",
    headerColor: "#0a5499",
    quoteTitle: "Estimation",
    quoteNumberPrefix: "EST-",
    termsAndConditions: "Merci de votre confiance. Cette estimation est valable 30 jours.",
  };

  try {
    const docRef = adminDb.collection('settings').doc(PDF_SETTINGS_DOC_ID);
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      return { ...defaultSettings, ...docSnap.data() };
    } else {
      await docRef.set(defaultSettings);
      return defaultSettings;
    }
  } catch (error) {
    console.error("Error fetching PDF settings from Firestore:", error);
    return defaultSettings;
  }
}

export async function updatePdfSettings(data: unknown) {
  await requireAdminFresh();
  const result = pdfSettingsSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: result.error.flatten().formErrors.join(', ') || 'Validation error' };
  }

  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc(PDF_SETTINGS_DOC_ID).set(result.data, { merge: true });
    revalidatePath('/admin/pdf-settings');
    return { success: true };
  } catch (error) {
    console.error('Failed to update PDF settings in Firestore:', error);
    return { success: false, error: 'Failed to save PDF settings.' };
  }
}

// --- Product Actions ---

const productSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(3, 'Name must contain at least 3 characters'),
  type: z.array(z.enum(['indoor', 'outdoor', 'showcase'])).min(1, 'At least one type must be selected'),
  availableFor: z.array(z.enum(['sale', 'rental'])).min(1, 'At least one availability option must be selected'),
  productUrl: z.string().url('Invalid URL').or(z.literal('')).optional(),
  videoUrl: z.string().url('Invalid media URL').or(z.literal('')).optional(),

  salePricePerSqM: z.coerce.number().optional().default(0),
  rentalPricePerDay: z.coerce.number().optional().default(0),
  rentalPricePerHour: z.coerce.number().optional().default(0),

  tileWidth: z.coerce.number().optional().default(0),
  tileHeight: z.coerce.number().optional().default(0),
  pricePerTile: z.coerce.number().optional().default(0),

  maxRentalArea: z.coerce.number().optional().default(0),
  minArea: z.coerce.number().min(0, "Minimum area must be positive.").optional(),
  hasDimensions: z.boolean().optional().default(true),
  isHidden: z.boolean().optional().default(false),
  upsellFor: z.array(z.string()).optional().default([]),
}).superRefine((data, ctx) => {
  if ((data.tileWidth ?? 0) > 0 || (data.tileHeight ?? 0) > 0 || (data.pricePerTile ?? 0) > 0) {
    if (data.tileWidth === undefined || data.tileWidth <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['tileWidth'], message: 'La largeur de la dalle est requise.' });
    }
    if (data.tileHeight === undefined || data.tileHeight <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['tileHeight'], message: 'La hauteur de la dalle est requise.' });
    }
    if (data.pricePerTile === undefined || data.pricePerTile <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pricePerTile'], message: 'Le prix par dalle est requis.' });
    }
  }
});


export async function getProducts(options: { page?: number; limit?: number } = {}): Promise<{ products: Product[]; hasMore: boolean }> {
  const { page = 1, limit = 5 } = options;
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    console.error("Firestore is not initialized for getProducts.");
    return { products: [], hasMore: false };
  }

  try {
    const productsCollection = adminDb.collection('products');

    let products: Product[] = [];
    let hasMore = false;

    if (limit > 0) {
      let query: Query = productsCollection.orderBy('name');

      if (page > 1) {
        const offset = (page - 1) * limit;
        const previousDocsSnapshot = await productsCollection.orderBy('name').limit(offset).get();
        if (!previousDocsSnapshot.empty) {
          const lastVisible = previousDocsSnapshot.docs[previousDocsSnapshot.docs.length - 1];
          query = query.startAfter(lastVisible);
        }
      }

      const snapshot = await query.limit(limit + 1).get();
      products = snapshot.docs.map(doc => {
        const data = doc.data();
        
        // Normalize availableFor to strictly use 'sale' or 'rental' for the UI
        const normalizedAvailableFor = (data.availableFor || data.mode || [])
          .map((m: string) => {
            const val = m.toLowerCase();
            if (val === 'vente' || val === 'sale') return 'sale';
            if (val === 'location' || val === 'rental') return 'rental';
            return val;
          })
          .filter((m: string) => m === 'sale' || m === 'rental');

        // Normalize environment types to strictly use 'indoor', 'outdoor', or 'showcase'
        const normalizedType = (Array.isArray(data.type) ? data.type : [data.type || 'indoor'])
          .map((t: string) => {
            const val = t.toLowerCase();
            if (val === 'interieur' || val === 'indoor') return 'indoor';
            if (val === 'exterieur' || val === 'outdoor') return 'outdoor';
            if (val === 'semi-exterieur' || val === 'showcase' || val === 'vitrine') return 'showcase';
            return val;
          })
          .filter((t: string) => t === 'indoor' || t === 'outdoor' || t === 'showcase');

        return { 
          id: doc.id, 
          ...data,
          availableFor: normalizedAvailableFor,
          type: normalizedType,
          tileWidth: parseFloat(data.largeurDalle || data.tileWidth || 0),
          tileHeight: parseFloat(data.hauteurDalle || data.tileHeight || 0),
          pricePerTile: parseFloat(data.prixDalle || data.pricePerTile || 0),
          hasDimensions: data.dimensionsEnabled !== undefined ? data.dimensionsEnabled : data.hasDimensions,
          minArea: parseFloat(data.surfaceMinRequise || data.minArea || 0),
          oldPrice: data.oldPrice ? parseFloat(data.oldPrice) : undefined,
          salePricePerSqM: normalizePrice(data.price ?? data.salePricePerSqM),
          rentalPricePerDay: parseFloat(data.prixLocationJour || data.rentalPricePerDay || 0),
          rentalPricePerHour: parseFloat(data.prixLocationHeure || data.rentalPricePerHour || 0),
          productUrl: data.pdfUrl || data.productUrl || '',
          isHidden: !!data.isHidden,
          upsellFor: data.upsellFor || [],
        } as Product;
      });

      hasMore = products.length > limit;
      if (hasMore) {
        products.pop();
      }
    }

    return { products, hasMore };
  } catch (error) {
    console.error("Error fetching products from Firestore:", error);
    return { products: [], hasMore: false };
  }
}


export async function addProduct(data: unknown) {
  await requireAdminFresh();
  const result = productSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: { formErrors: result.error.flatten().fieldErrors } };
  }

  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: { formErrors: { _errors: ['Database service unavailable.'] } } };
  }

  const { id, ...newProductData } = result.data;

  try {
    const docRef = await adminDb.collection('products').add(newProductData);
    revalidatePath('/admin/products');
    return { success: true, id: docRef.id };
  } catch (error) {
    console.error("Error adding product to Firestore:", error);
    return { success: false, error: { formErrors: { _errors: ["Failed to add product to database."] } } };
  }
}

export async function updateProduct(data: unknown) {
  await requireAdminFresh();
  const result = productSchema.safeParse(data);
  if (!result.success || !result.data.id) {
    return { success: false, error: result.error?.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: { formErrors: ['Database service unavailable.'] } };
  }

  const { id, ...updatedData } = result.data;

  try {
    await adminDb.collection('products').doc(id).set(updatedData, { merge: true });
    revalidatePath('/admin/products');
    return { success: true };
  } catch (error) {
    console.error("Error updating product in Firestore:", error);
    return { success: false, error: { formErrors: ["Product update failed."] } };
  }
}


export async function deleteProducts(ids: string[]) {
  await requireAdminFresh();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || !ids.every(id => typeof id === 'string' && id.length > 0)) {
    return { success: false, error: 'Invalid ids: expected a non-empty array of strings (max 100).' };
  }
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: "Database service unavailable." };
  }
  try {
    const batch = adminDb.batch();
    ids.forEach(id => {
      const docRef = adminDb.collection('products').doc(id);
      batch.delete(docRef);
    });
    await batch.commit();
    revalidatePath('/admin/products');
    return { success: true };
  } catch (error: any) {
    console.error("Error deleting products from Firestore:", error);
    return { success: false, error: error.message };
  }
}


export async function cloneProduct(id: string) {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: "Service indisponible." };
  }

  try {
    const productRef = adminDb.collection('products').doc(id);
    const productSnap = await productRef.get();
    if (!productSnap.exists) {
      return { success: false, error: 'Product not found.' };
    }

    const productToClone = productSnap.data();
    if (!productToClone) {
      return { success: false, error: 'Product data not found.' };
    }

    const clonedProductData = {
      ...productToClone,
      name: `Copie de ${productToClone.name}`,
    };

    const newDocRef = await adminDb.collection('products').add(clonedProductData);
    revalidatePath('/admin/products');
    return { success: true, newProduct: { id: newDocRef.id, ...clonedProductData } };
  } catch (error: any) {
    console.error("Error cloning product in Firestore:", error);
    return { success: false, error: error.message };
  }
}


// --- Product Specifications Actions ---

const specItemSchema = z.object({
  id: z.string(),
  key: z.string().min(1, "Feature key cannot be empty."),
  value: z.string().min(1, "Feature value cannot be empty."),
});

const productSpecSchema = z.object({
  productId: z.string(),
  specs: z.array(specItemSchema),
});


export async function getProductSpecs(): Promise<Record<string, ProductSpec[]>> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return {};

  const specs: Record<string, ProductSpec[]> = {};
  try {
    const snapshot = await adminDb.collection('product_specs').get();
    snapshot.forEach(doc => {
      specs[doc.id] = doc.data().specs as ProductSpec[];
    });
    return specs;
  } catch (error) {
    console.error("Error fetching product specs from Firestore:", error);
    return {};
  }
}

export async function updateProductSpecs(data: unknown) {
  await requireAdminFresh();
  const result = productSpecSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: result.error.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: { formErrors: ["Service indisponible."] } };

  const { productId, specs } = result.data;

  try {
    const docRef = adminDb.collection('product_specs').doc(productId);
    await docRef.set({ specs: specs });
    revalidatePath('/admin/products/specs');
    return { success: true };
  } catch (error: any) {
    console.error("Error updating product specs:", error);
    return { success: false, error: { formErrors: [error.message] } };
  }
}


// --- Settings Actions ---

const translatedStringSchema = z.object({
  fr: z.string().optional(),
  en: z.string().optional(),
});

const hintBubbleSchema = z.object({
  enabled: z.boolean(),
  text: z.string().optional(),
  desktopBottom: z.coerce.number().optional(),
  desktopRight: z.coerce.number().optional(),
  mobileBottom: z.coerce.number().optional(),
  mobileRight: z.coerce.number().optional(),
  duration: z.coerce.number().optional(),
});

const messagingSchema = z.object({
  enabled: z.boolean(),
  allowCommercialMessaging: z.boolean(),
  allowSupplierMessaging: z.boolean(),
});

const settingsSchema = z.object({
  defaultWidth: z.coerce.number().min(1, "Width must be at least 1").optional(),
  defaultHeight: z.coerce.number().min(1, "Height must be at least 1").optional(),
  maxWidth: z.coerce.number().min(1, "Max width must be at least 1").optional(),
  maxHeight: z.coerce.number().min(1, "Max height must be at least 1").optional(),
  maxRentalWidth: z.coerce.number().min(1).optional(),
  maxRentalHeight: z.coerce.number().min(1).optional(),
  maxProductsPerQuote: z.coerce.number().min(1, 'Must be at least 1').optional(),
  previewScreenImageUrl: z.string().optional(),
  previewScreenVideoUrl: z.string().optional(),
  previewScreenFallbackImageUrl: z.string().optional(),
  previewScreenHomeFallbackImageUrl: z.string().optional(),
  emergencyStopEnabled: z.boolean().optional(),
  emergencyReturnUrl: z.string().optional(),
  emergencyStopMessage: z.string().optional(),
  congratulationsTitle: translatedStringSchema.optional(),
  congratulationsMessage: translatedStringSchema.optional(),
  deliveryTitle: translatedStringSchema.optional(),
  deliveryMessage: translatedStringSchema.optional(),
  installationTitle: translatedStringSchema.optional(),
  installationMessage: translatedStringSchema.optional(),
  disclaimerMessage: translatedStringSchema.optional(),
  quoteFormNotesPlaceholder: translatedStringSchema.optional(),
  isDeliveryStepEnabled: z.boolean().optional(),
  isInstallationStepEnabled: z.boolean().optional(),
  isEmailVerificationEnabled: z.boolean().optional(),
  isPriceHidden: z.boolean().optional(),
  isSingleSessionEnabled: z.boolean().optional(),
  zoomMaxDistance: z.coerce.number().min(1, 'Must be at least 1').optional(),
  zoomMinDistance: z.coerce.number().min(0.1, 'Must be at least 0.1').optional(),
  isWizardBotEnabled: z.boolean().optional(),
  botWelcomeMessage: z.string().max(500).optional(),
  isGuidedConfigEnabled: z.boolean().optional(),
  isManualConfigEnabled: z.boolean().optional(),
  isBoutiqueEnabled: z.boolean().optional(),
  hintBubble: hintBubbleSchema.optional(),
  sidebarOrder: z.array(z.string()).optional(),
  sidebarSiteWebOrder: z.array(z.string()).optional(),
  logoConfig: z.object({
    text: z.string(),
    letter: z.string(),
    color: z.string(),
    image: z.string().nullable(),
  }).optional(),
  messaging: messagingSchema.optional(),
  seoTitle: translatedStringSchema.optional(),
  seoDescription: translatedStringSchema.optional(),
  emailVerification: z.object({
    code: z.string().optional(),
    companyName: z.string().optional(),
    companySlogan: z.string().optional(),
    documentLabel: z.string().optional(),
    messageStyle: z.string().optional(),
    validityMinutes: z.coerce.number().optional(),
    previewTheme: z.string().optional(),
  }).optional(),
  estimationFlow: z.object({
    enableRentalPeriod: z.boolean(),
    enableDigitalSignature: z.boolean(),
    enableContractEditing: z.boolean(),
    companySignatureDataUrl: z.string().optional(),
    saleContractTemplate: z.string().optional(),
    rentalContractTemplate: z.string().optional(),
    taxEnabled: z.boolean(),
    taxRate: z.number().min(0).max(100),
    taxMode: z.enum(['ht', 'ttc']),
    boutiqueB2B: z.boolean(),
    vatMessageEnabled: z.boolean().optional(),
    vatMessage: z.string().optional(),
    vatMessageColor: z.string().optional(),
    sale: z.object({
      maxProductsPerQuote: z.coerce.number().min(1).default(3),
      flatScreen: z.object({ maxWidth: z.coerce.number().min(1), maxHeight: z.coerce.number().min(1) }),
      curvedScreen: z.object({ maxWidth: z.coerce.number().min(1), maxHeight: z.coerce.number().min(1), curveMin: z.coerce.number().max(0), curveMax: z.coerce.number().min(0) }),
      screen360: z.object({ maxDiameter: z.coerce.number().min(1), maxHeight: z.coerce.number().min(1) }),
    }).optional(),
    rental: z.object({
      flatScreen: z.object({ maxWidth: z.coerce.number().min(1), maxHeight: z.coerce.number().min(1) }),
      curvedScreen: z.object({ maxWidth: z.coerce.number().min(1), maxHeight: z.coerce.number().min(1), curveMin: z.coerce.number().max(0), curveMax: z.coerce.number().min(0) }),
      screen360: z.object({ maxDiameter: z.coerce.number().min(1), maxHeight: z.coerce.number().min(1) }),
    }).optional(),
  }).optional(),
});

const wizardProjectTypeSettingSchema = z.object({
  enabled: z.boolean(),
  imageUrl: z.string().optional(),
});

const wizardEnvironmentSettingSchema = z.object({
  imageUrl: z.string().optional(),
});

const viewingDistanceOptionSchema = z.object({
  id: z.string(),
  value: z.string().min(1, "Value cannot be empty."),
  imageUrl: z.string().optional(),
  recommended: z.boolean().optional(),
});

const pixelPitchOptionSchema = z.object({
  id: z.string(),
  value: z.string().min(1, "Value cannot be empty."),
  imageUrl: z.string().optional(),
  recommended: z.boolean(),
});

const wizardSettingsSchema = z.object({
  projectTypes: z.object({
    location: wizardProjectTypeSettingSchema,
    vente: wizardProjectTypeSettingSchema,
  }),
  environments: z.object({
    interieur: wizardEnvironmentSettingSchema,
    'semi-exterieur': wizardEnvironmentSettingSchema,
    exterieur: wizardEnvironmentSettingSchema,
  }),
  viewingDistanceImageUrl: z.string().optional(),
  viewingDistances: z.array(viewingDistanceOptionSchema),
  pixelPitchImageUrl: z.string().optional(),
  pixelPitches: z.array(pixelPitchOptionSchema),
});

export async function getSettings(): Promise<Settings> {
  // Serve from in-memory cache if still fresh
  if (_settingsCache && Date.now() - _settingsCache.timestamp < SETTINGS_CACHE_TTL_MS) {
    return _settingsCache.data;
  }

  const { adminDb } = getFirebaseAdmin();
  const defaultSettings: Settings = {
    defaultWidth: 20,
    defaultHeight: 10,
    maxWidth: 20,
    maxHeight: 10,
    maxRentalWidth: 6,
    maxRentalHeight: 5,
    maxProductsPerQuote: 3,
    previewScreenImageUrl: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&q=90&w=2000',
    emergencyStopEnabled: false,
    emergencyReturnUrl: '/',
    emergencyStopMessage: "Pour des raisons de maintenance, notre outil d'estimation en ligne est actuellement suspendu. Veuillez nous excuser pour la gêne occasionnée.",
    congratulationsTitle: { fr: "🌟🌟 Félicitations ! 🌟🌟", en: "🌟🌟 Congratulations! 🌟🌟" },
    congratulationsMessage: { fr: "Votre demande d'estimation a bien été envoyée. Un commercial vous contactera dans les plus brefs délais pour discuter de votre projet.", en: "Your quote request has been sent successfully. A sales representative will contact you shortly to discuss your project." },
    deliveryTitle: { fr: "Livraison", en: "Delivery" },
    deliveryMessage: { fr: "Choisissez le lieu de livraison pour calculer les frais.", en: "Choose the delivery location to calculate fees." },
    installationTitle: { fr: "Installation", en: "Installation" },
    installationMessage: { fr: "Souhaitez-vous inclure l'installation par nos techniciens ?", en: "Would you like to include installation by our technicians?" },
    disclaimerMessage: { fr: "L'entreprise PIXIATECH décline toute responsabilité en cas de problème lié à une installation non effectuée par ses techniciens.", en: "PIXIATECH declines all responsibility for any problem related to an installation not carried out by its technicians." },
    quoteFormNotesPlaceholder: { fr: "Merci de préciser l’environnement d’installation, afin que nous vous proposions la solution la plus adaptée.", en: "Please specify the installation environment, so we can offer you the most suitable solution." },
    isDeliveryStepEnabled: true,
    isInstallationStepEnabled: true,
    isEmailVerificationEnabled: true,
    isPriceHidden: false,
    isSingleSessionEnabled: false,
    zoomMaxDistance: 50,
    zoomMinDistance: 0.5,
    isWizardBotEnabled: true,
    isBoutiqueEnabled: true,
    hintBubble: {
      enabled: true,
      text: "Pour démarrer, veuillez cliquer sur<br /> le bouton <b>+ Ajouter un produit</b>.",
      desktopBottom: 30,
      desktopRight: 24,
      mobileBottom: 41,
      mobileRight: 8,
      duration: 0
    },
    estimationFlow: {
      enableRentalPeriod: true,
      enableDigitalSignature: true,
      enableContractEditing: false,
      companySignatureDataUrl: '',
      taxEnabled: false,
      taxRate: 19,
      taxMode: 'ht',
      boutiqueB2B: false,
      vatMessageEnabled: true,
      vatMessage: 'Les prix affichés sont hors taxes. La TVA sera ajoutée au montant total lors du paiement.',
      vatMessageColor: 'orange',
      sale: {
        maxProductsPerQuote: 3,
        flatScreen: { maxWidth: 20, maxHeight: 10 },
        curvedScreen: { maxWidth: 20, maxHeight: 10, curveMin: -30, curveMax: 30 },
        screen360: { maxDiameter: 10, maxHeight: 8 },
      },
      rental: {
        flatScreen: { maxWidth: 6, maxHeight: 5 },
        curvedScreen: { maxWidth: 6, maxHeight: 5, curveMin: -30, curveMax: 30 },
        screen360: { maxDiameter: 6, maxHeight: 5 },
      },
    },
  };

  try {
    const docRef = adminDb.collection('settings').doc(SETTINGS_DOC_ID);
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      const data = docSnap.data();
      const serializedData = JSON.parse(JSON.stringify(data, (key, value) => {
        if (value && typeof value === 'object' && '_seconds' in value) {
          return new Timestamp(value._seconds, value._nanoseconds).toDate().toISOString();
        }
        return value;
      }));
      const merged = { ...defaultSettings, ...serializedData };
      _settingsCache = { data: merged, timestamp: Date.now() };
      return merged;
    } else {
      await docRef.set(defaultSettings);
      _settingsCache = { data: defaultSettings, timestamp: Date.now() };
      return defaultSettings;
    }
  } catch (error) {
    console.error("Error fetching settings from Firestore:", error);
    return defaultSettings;
  }
}

export async function updateSettings(data: unknown) {
  await requireAdminFresh();
  const result = settingsSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: result.error.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc(SETTINGS_DOC_ID).set(result.data, { merge: true });

    _settingsCache = null;
    clearSettingsCache();
    if ('isSingleSessionEnabled' in result.data) {
      _singleSessionCache = null;
    }
    logAdminActivity({
      action: 'Modification paramètres',
      category: 'settings',
      details: 'Mise à jour des paramètres généraux',
    });
    revalidatePath('/admin/settings', 'layout');
    revalidatePath('/');
    return { success: true };
  } catch (error) {
    console.error('Failed to update settings in Firestore:', error);
    return { success: false, error: { formErrors: ['Failed to save settings.'] } };
  }
}

export async function getSmtpSettings() {
  await requireAdminFresh();
  const data = await getSmtpSettingsDb();
  const { pass: _, ...safeData } = data;
  return { ...safeData, hasPassword: Boolean(data.pass || data.envConfig?.hasPass) };
}

export async function updateSmtpSettings(data: any) {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    if (!data.pass) {
      const existing = await adminDb.collection('settings').doc('smtp').get();
      if (existing.exists) {
        data.pass = existing.data()?.pass || '';
      }
    }
    const res = await updateSmtpSettingsDb(data);
    if (res.success) {
      revalidatePath('/admin/settings', 'layout');
    }
    return res;
  } catch (error: any) {
    console.error('Error updating SMTP settings:', error);
    return { success: false, error: error.message || 'Failed to update SMTP settings' };
  }
}


export async function getPayPalSettings() {
  await requireAdminFresh();
  const data = await getPayPalSettingsDb();
  // Ne jamais retourner les secrets complets au frontend
  return {
    clientId: data.clientId,
    environment: data.environment,
    enablePaypal: data.enablePaypal,
    enableCardPayments: data.enableCardPayments,
    hasClientSecret: Boolean(data.clientSecret),
    // Sous-config carte (sans les secrets)
    card: {
      clientId: data.card.clientId,
      environment: data.card.environment,
      hasClientSecret: Boolean(data.card.clientSecret),
    },
  };
}

export async function updatePayPalSettings(data: PayPalSettingsUpdate) {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    const existing = await adminDb.collection('settings').doc('paypal').get();
    const existingData = existing.exists ? (existing.data() || {}) : {};

    // Préserver le secret PayPal existant si le nouveau champ est vide
    if (!data.clientSecret) {
      data.clientSecret = existingData.clientSecret || '';
    }

    // Préserver le secret carte existant si le nouveau champ est vide
    if (data.card !== undefined) {
      if (!data.card.clientSecret) {
        data.card.clientSecret = existingData.card?.clientSecret || '';
      }
    }

    const res = await updatePayPalSettingsDb(data);
    if (res.success) {
      revalidatePath('/admin/settings', 'layout');
      return {
        ...res,
        hasClientSecret: Boolean(data.clientSecret),
        hasCardSecret: Boolean(data.card?.clientSecret),
      };
    }
    return res;
  } catch (error: any) {
    console.error('Error updating PayPal settings:', error);
    return { success: false, error: error.message || 'Failed to update PayPal settings' };
  }
}

// --- Dedicated Sidebar Config Action (for partial updates: order + logo) ---

const sidebarConfigSchema = z.object({
  sidebarOrder: z.array(z.string()).optional(),
  sidebarSiteWebOrder: z.array(z.string()).optional(),
  logoConfig: z.object({
    text: z.string(),
    letter: z.string(),
    color: z.string(),
    image: z.string().nullable(),
    compactImage: z.string().nullable().optional(),
    displayMode: z.enum(['text_image', 'image_only']).optional(),
    showRoleBadge: z.boolean().optional(),
    favicon: z.string().nullable().optional(),
  }).optional(),
});

export async function saveSidebarConfig(data: unknown) {
  try {
    await requireAdminFresh();
  } catch {
    return { success: false, error: 'Access denied. Only an administrator can modify this configuration.' };
  }

  const result = sidebarConfigSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: result.error.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc(SETTINGS_DOC_ID).set(result.data, { merge: true });
    logAdminActivity({
      action: 'Modification sidebar',
      category: 'settings',
      details: 'Configuration de la barre latérale mise à jour',
    });
    revalidatePath('/admin', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Failed to save sidebar config in Firestore:', error);
    return { success: false, error: 'Failed to save configuration.' };
  }
}

export async function getWizardSettings(): Promise<WizardSettings> {
  const { adminDb } = getFirebaseAdmin();

  const defaultSettings: WizardSettings = {
    projectTypes: {
      location: { enabled: true, imageUrl: 'https://picsum.photos/seed/led-location/800/600' },
      vente: { enabled: true, imageUrl: 'https://picsum.photos/seed/led-sale/800/600' },
    },
    environments: {
      interieur: { imageUrl: 'https://picsum.photos/seed/led-interior/800/1200' },
      'semi-exterieur': { imageUrl: 'https://picsum.photos/seed/led-semi-outdoor/800/1200' },
      exterieur: { imageUrl: 'https://picsum.photos/seed/led-outdoor/800/1200' },
    },
    viewingDistanceImageUrl: 'https://picsum.photos/seed/led-viewing-distance/800/1200',
    viewingDistances: [
      { id: 'vd0', value: '0-0.5m' },
      { id: 'vd1', value: '0.5-2m' },
      { id: 'vd2', value: '2-5m' },
      { id: 'vd3', value: '5-10m' },
      { id: 'vd4', value: '10-20m' },
      { id: 'vd5', value: '20-50m' },
      { id: 'vd6', value: '+50m' },
    ],
    pixelPitchImageUrl: 'https://picsum.photos/seed/led-pixel-pitch/800/1200',
    pixelPitches: [
      { id: 'pp1', value: 'P1.2', recommended: false },
      { id: 'pp2', value: 'P1.5', recommended: false },
      { id: 'pp3', value: 'P2', recommended: false },
      { id: 'pp4', value: 'P2.5', recommended: true },
      { id: 'pp5', value: 'P3', recommended: false },
      { id: 'pp6', value: 'P4', recommended: false },
      { id: 'pp7', value: 'P5', recommended: false },
      { id: 'pp8', value: 'P6', recommended: false },
      { id: 'pp9', value: 'P8', recommended: false },
      { id: 'pp10', value: 'P10', recommended: false },
      { id: 'pp11', value: 'P16', recommended: false },
      { id: 'pp12', value: 'P18', recommended: false },
      { id: 'pp13', value: 'P19', recommended: false },
    ],
  };

  try {
    const docRef = adminDb.collection('settings').doc(WIZARD_SETTINGS_DOC_ID);
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      const dbData = docSnap.data() as Partial<WizardSettings> | undefined;
      // Deep merge structure-level keys but use Firestore arrays AS-IS (no default injection)
      // so that deletions made by the user are respected after page refresh.
      const mergedData: WizardSettings = {
        projectTypes: {
          location: { ...defaultSettings.projectTypes.location, ...dbData?.projectTypes?.location },
          vente: { ...defaultSettings.projectTypes.vente, ...dbData?.projectTypes?.vente },
        },
        environments: {
          interieur: { ...defaultSettings.environments.interieur, ...dbData?.environments?.interieur },
          'semi-exterieur': { ...defaultSettings.environments['semi-exterieur'], ...dbData?.environments?.['semi-exterieur'] },
          exterieur: { ...defaultSettings.environments.exterieur, ...dbData?.environments?.exterieur },
        },
        viewingDistanceImageUrl: dbData?.viewingDistanceImageUrl ?? defaultSettings.viewingDistanceImageUrl,
        // Use Firestore array directly — do NOT merge with defaults to preserve user deletions
        // but drop entries with an empty value so they never break wizardSettingsSchema.
        viewingDistances: (dbData?.viewingDistances ?? defaultSettings.viewingDistances).filter(
          (v) => v && v.value && v.value.trim() !== ''
        ),
        pixelPitchImageUrl: dbData?.pixelPitchImageUrl ?? defaultSettings.pixelPitchImageUrl,
        // Use Firestore array directly — do NOT merge with defaults to preserve user deletions
        // but drop entries with an empty value so they never break wizardSettingsSchema.
        pixelPitches: (dbData?.pixelPitches ?? defaultSettings.pixelPitches).filter(
          (v) => v && v.value && v.value.trim() !== '' && v.value.trim().toUpperCase() !== 'NON APPLICABLE'
        ),
      };
      return mergedData;
    } else {
      await docRef.set(defaultSettings);
      return defaultSettings;
    }
  } catch (error) {
    console.error("Error fetching wizard settings from Firestore:", error);
    return defaultSettings;
  }
}

export async function updateWizardSettings(data: unknown) {
  await requireAdminFresh();
  const result = wizardSettingsSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: result.error.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  try {
    const sanitized = {
      ...result.data,
      viewingDistances: result.data.viewingDistances.filter((v) => v.value.trim() !== ''),
      pixelPitches: result.data.pixelPitches.filter((v) => v.value.trim() !== ''),
    };
    await adminDb.collection('settings').doc(WIZARD_SETTINGS_DOC_ID).set(sanitized, { merge: true });
    revalidatePath('/admin/settings/wizard', 'layout');
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Failed to update wizard settings in Firestore:', error);
    return { success: false, error: { formErrors: ['Failed to save wizard settings.'] } };
  }
}

// --- Theme Actions ---

const defaultThemes: Omit<Theme, 'id' | 'createdAt'>[] = DEFAULT_PALETTES;

export async function getThemes(): Promise<Theme[]> {
  // Serve from in-memory cache if still fresh
  if (_themesCache && Date.now() - _themesCache.timestamp < THEMES_CACHE_TTL_MS) {
    return _themesCache.data;
  }

  try {
    const { adminDb, FieldValue } = getFirebaseAdmin();
    const snapshot = await adminDb.collection('themes').orderBy('createdAt', 'asc').get();
    let themes: Theme[];
    if (snapshot.empty) {
      // If no themes exist, create the default ones
      const batch = adminDb.batch();
      const createdThemes: Theme[] = [];
      defaultThemes.forEach(themeData => {
        const docRef = adminDb.collection('themes').doc(); // Auto-generate ID
        const newTheme = {
          ...themeData,
          createdAt: FieldValue.serverTimestamp()
        };
        batch.set(docRef, newTheme);
        // We can't get the server timestamp client-side, so we create a placeholder date
        createdThemes.push({ ...themeData, id: docRef.id, createdAt: new Date() });
      });
      await batch.commit();
      themes = createdThemes;
    } else {
      themes = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
        } as Theme;
      });
    }
    _themesCache = { data: themes, timestamp: Date.now() };
    return themes;
  } catch (error) {
    console.error("Error fetching themes:", error);
    return []; // Return empty array on error
  }
}

export async function saveTheme(theme: Partial<Omit<Theme, 'createdAt'>> & { name: string; colors: Theme['colors']; }) {
  try {
    const { adminDb, FieldValue } = getFirebaseAdmin();
    await requireAdminFresh();
    let docRef;
    if (theme.id) {
      docRef = adminDb.collection('themes').doc(theme.id);
    } else {
      docRef = adminDb.collection('themes').doc(); // Let Firestore auto-generate the ID
    }

    const dataToSave: any = { ...theme };
    if (!dataToSave.id) {
      dataToSave.id = docRef.id;
    }
    delete dataToSave.id;

    if (!('createdAt' in theme)) {
      dataToSave.createdAt = FieldValue.serverTimestamp();
    }

    await docRef.set(dataToSave, { merge: true });
    _themesCache = null;

    const savedDoc = await docRef.get();
    const savedData = savedDoc.data();

    if (savedData && savedData.createdAt instanceof Timestamp) {
      return { success: true, theme: { ...savedData, id: savedDoc.id, createdAt: savedData.createdAt.toDate().toISOString() } };
    }

    return { success: true, theme: { ...savedData, id: savedDoc.id } as Theme };

  } catch (error) {
    console.error("Error saving theme:", error);
    return { success: false, error: (error as Error).message };
  }
}


export async function deleteTheme(themeId: string) {
  try {
    const { adminDb } = getFirebaseAdmin();
    await requireAdminFresh();
    await adminDb.collection('themes').doc(themeId).delete();
    _themesCache = null;
    return { success: true };
  } catch (error) {
    console.error("Error deleting theme:", error);
    return { success: false, error: (error as Error).message };
  }
}

const ACTIVE_THEME_DOC_ID = 'global';

export async function getActiveGlobalTheme(): Promise<{ themeId: string }> {
  const defaultName = DEFAULT_PALETTES.find(p => p.isDefault)?.name || DEFAULT_PALETTES[0].name;
  try {
    const { adminDb } = getFirebaseAdmin();
    if (_activeThemeCache && Date.now() - _activeThemeCache.timestamp < THEME_CACHE_TTL_MS) {
      return { themeId: _activeThemeCache.themeId };
    }
    const doc = await adminDb.collection('settings').doc(ACTIVE_THEME_DOC_ID).get();
    const data = doc.data();
    const themeId = data?.activeThemeId || defaultName;
    _activeThemeCache = { themeId, timestamp: Date.now() };
    return { themeId };
  } catch (error) {
    console.error("Error fetching active theme:", error);
    return { themeId: defaultName };
  }
}

export async function setActiveGlobalTheme(themeId: string) {
  try {
    const { adminDb } = getFirebaseAdmin();
    await requireAdminFresh();
    await adminDb.collection('settings').doc(ACTIVE_THEME_DOC_ID).set({ activeThemeId: themeId }, { merge: true });
    _activeThemeCache = null;
    // L'invalidation de cache / la revalidation sont non bloquantes : même si
    // elles échouent, l'écriture du thème actif reste valide.
    try {
      await clearThemeCache();
      await clearSettingsCache();
      revalidatePath('/', 'layout');
    } catch (postWriteErr) {
      console.warn('Post-write invalidation failed (non fatal):', postWriteErr);
    }
    return { success: true };
  } catch (error) {
    console.error("Error setting active theme:", error);
    return { success: false, error: (error as Error).message };
  }
}

// --- Delivery Actions ---

const deliveryRuleSchema = z.object({
  id: z.string(),
  zoneId: z.string(),
  cityId: z.string().optional(),
  fee: z.coerce.number().min(0),
});

const deliverySettingsSchema = z.object({
  defaultFee: z.coerce.number().min(0),
  isDefaultFeeEnabled: z.boolean(),
  isFreeDeliveryEnabled: z.boolean(),
  freeDeliveryThreshold: z.coerce.number().min(0),
  deliveryFeeRules: z.array(deliveryRuleSchema),
  isTotalFreeDeliveryEnabled: z.boolean().optional(),
  unconfiguredZoneMessage: z.string().optional(),
});

export const getDeliverySettings = cache(async (): Promise<DeliverySettings> => {
  const { adminDb } = getFirebaseAdmin();
  // Configuration sûre par défaut : AUCUN tarif n'est inventé. Une lecture reste
  // une lecture — aucun document Firestore n'est créé en écriture ici.
  const defaults: DeliverySettings = {
    defaultFee: 0,
    isDefaultFeeEnabled: false,
    isFreeDeliveryEnabled: false,
    freeDeliveryThreshold: 0,
    deliveryFeeRules: [],
    isTotalFreeDeliveryEnabled: false,
    unconfiguredZoneMessage: "Cette zone n’est pas encore configurée dans notre système. Un tarif personnalisé vous sera communiqué rapidement après vérification."
  };
  try {
    const docRef = adminDb.collection('settings').doc(DELIVERY_DOC_ID);
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      return { ...defaults, ...docSnap.data() };
    }
    return defaults;
  } catch (error) {
    console.error("Error fetching delivery settings from Firestore:", error);
    return defaults;
  }
});

export async function updateDeliverySettings(data: unknown) {
  await requireAdminFresh();
  const result = deliverySettingsSchema.safeParse(data);
  if (!result.success) {
    console.error("Zod validation failed:", result.error.flatten());
    return { success: false, error: result.error.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc(DELIVERY_DOC_ID).set(result.data, { merge: true });
    revalidatePath('/admin/delivery', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Failed to update delivery settings in Firestore:', error);
    return { success: false, error: { formErrors: ['Failed to save delivery settings.'] } };
  }
}

// --- Labor Actions ---

const laborRuleSchema = z.object({
  id: z.string(),
  minSqM: z.coerce.number().min(0),
  technicians: z.coerce.number().min(1),
  price: z.coerce.number().min(0),
});

const laborSettingsSchema = z.object({
  rules: z.array(laborRuleSchema),
});

export const getLaborSettings = cache(async (): Promise<LaborSettings> => {
  const { adminDb } = getFirebaseAdmin();
  // Configuration sûre par défaut : aucune règle d'installation n'est inventée.
  // Une lecture reste une lecture — aucun document Firestore n'est créé ici.
  const defaults: LaborSettings = {
    rules: [],
  };
  try {
    const docRef = adminDb.collection('settings').doc(LABOR_DOC_ID);
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      return docSnap.data() as LaborSettings;
    }
    return defaults;
  } catch (error) {
    console.error("Error fetching labor settings from Firestore:", error);
    return defaults;
  }
});

export async function updateLaborSettings(data: unknown) {
  await requireAdminFresh();
  const result = laborSettingsSchema.safeParse(data);
  if (!result.success) {
    console.error("Zod validation failed:", result.error.flatten());
    return { success: false, error: result.error.flatten() };
  }

  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc(LABOR_DOC_ID).set(result.data, { merge: true });
    revalidatePath('/admin/labor');
    return { success: true };
  } catch (error: any) {
    console.error('Failed to update labor settings in Firestore:', error);
    return { success: false, error: { formErrors: ['Failed to save labor settings.'] } };
  }
}

// --- Locations Actions ---
export async function getLocations(): Promise<Locations> {
  const { adminDb } = getFirebaseAdmin();
  const citiesSnapshot = await adminDb.collection('cities').get();
  const cities = citiesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  return Promise.resolve({ villes: cities as any });
}


export async function getSessionUid() {
  const sessionCookie = (await cookies()).get('session')?.value;
  if (!sessionCookie) return { uid: null };

  try {
    const { adminAuth } = getFirebaseAdmin();
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    return { uid: decoded.uid };
  } catch {
    return { uid: null };
  }
}

export async function verifySession() {
  const { adminAuth, adminDb } = getFirebaseAdmin();
  const sessionCookie = (await cookies()).get('session')?.value;
  const sessionTokenCookie = (await cookies()).get('sessionToken')?.value;

  if (!sessionCookie) {
    return { valid: false, reason: 'no_session' };
  }

  try {
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    const uid = decoded.uid;

    // Read settings directly from Firestore to bypass the 60s cache in getSettings(),
    // but memoize the isSingleSessionEnabled flag for 30s to avoid a slow read per request.
    let isSingleSession = false;
    if (_singleSessionCache && Date.now() - _singleSessionCache.timestamp < SINGLE_SESSION_CACHE_TTL_MS) {
      isSingleSession = _singleSessionCache.value;
    } else {
      try {
        const settingsSnap = await adminDb.collection('settings')
          .select('isSingleSessionEnabled')
          .where(FieldPath.documentId(), '==', SETTINGS_DOC_ID)
          .limit(1)
          .get();
        let settingsData;
        settingsSnap.forEach(doc => { settingsData = doc.data(); });
        isSingleSession = settingsData?.isSingleSessionEnabled === true;
        _singleSessionCache = { value: isSingleSession, timestamp: Date.now() };
      } catch {
        // Fail-safe: if we can't read settings, don't enforce single session
      }
    }
    if (!isSingleSession) {
      return { valid: true, uid };
    }

    const userDoc = await adminDb.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      return { valid: false, reason: 'user_not_found' };
    }

    const userData = userDoc.data();

    // Use timestamp-based comparison for robustness: parse sessionCreatedAt from cookie
    const cookieCreatedAt = parseSessionCreatedAt(sessionTokenCookie);
    const storedCreatedAt = userData?.sessionCreatedAt ?? null;

    if (storedCreatedAt !== null && cookieCreatedAt !== null) {
      // If Firestore has a NEWER sessionCreatedAt, the session was taken over
      if (storedCreatedAt > cookieCreatedAt) {
        return { valid: false, reason: 'session_mismatch', uid, sessionCreatedAt: storedCreatedAt };
      }
      // Timestamps match or cookie is newer → valid session
      return { valid: true, uid };
    }

    // Fallback: opaque token comparison for sessions created before the timestamp format
    const storedToken = userData?.sessionToken;
    // sessionTokenCookie is "uuid:timestamp" — extract just the UUID part for comparison
    const cookieToken = sessionTokenCookie?.includes(':')
      ? sessionTokenCookie.substring(0, sessionTokenCookie.lastIndexOf(':'))
      : sessionTokenCookie;
    if (storedToken && storedToken !== cookieToken) {
      return { valid: false, reason: 'session_mismatch', uid, sessionCreatedAt: storedCreatedAt };
    }

    return { valid: true, uid };
  } catch (error: any) {
    const code = error?.code || error?.message || 'unknown_error';
    console.error('[verifySession] Error:', code);
    return { valid: false, reason: code };
  }
}

/** Extract sessionCreatedAt from the compound cookie value "uuid:timestamp" */
function parseSessionCreatedAt(cookieValue: string | undefined): number | null {
  if (!cookieValue) return null;
  const colonIdx = cookieValue.lastIndexOf(':');
  if (colonIdx === -1) return null;
  const ts = parseInt(cookieValue.slice(colonIdx + 1), 10);
  return isNaN(ts) ? null : ts;
}

export const getCurrentAdminUser = cache(async (): Promise<UserProfile | { error: string } | null> => {
  const sessionCookie = (await cookies()).get('session')?.value;
  if (!sessionCookie) return null;

  const { adminAuth, adminDb } = getFirebaseAdmin();
  if (!adminAuth || !adminDb) {
    throw new Error("Admin SDK not initialized");
  }

  try {
    const decodedClaims = await adminAuth.verifySessionCookie(sessionCookie, false);
    const userDoc = await adminDb.collection('users').doc(decodedClaims.uid).get();
    if (!userDoc.exists) return null;

    const userData = userDoc.data() as DocumentData;

    if (userData.status === 'pending' && userData.role !== 'fournisseur') {
      return { error: 'pending' };
    }

    return {
      uid: decodedClaims.uid,
      email: userData.email,
      displayName: userData.displayName || userData.email,
      role: userData.role,
      status: userData.status,
      phone: userData.phone,
      photoURL: userData.photoURL,
      createdAt: userData.createdAt,
      originalAdminUid: decodedClaims.original_admin_uid,
    };

  } catch (error) {
    console.error("Error fetching current admin user:", error);
    return null;
  }
});
async function urlToDataUri(url: string | undefined): Promise<string> {
  if (!url) return '';
  return '';
}

export async function impersonateUser(targetUserId: string) {
  await requireAdminFresh();
  const { adminAuth } = getFirebaseAdmin();

  try {
    const sessionCookie = (await cookies()).get('session')?.value;
    const decodedClaims = await adminAuth.verifySessionCookie(sessionCookie!, false);
    const originalAdminUid = decodedClaims.original_admin_uid || decodedClaims.uid;

    const impersonationToken = await adminAuth.createCustomToken(targetUserId, {
      original_admin_uid: originalAdminUid,
    });

    return { success: true, token: impersonationToken };
  } catch (error: any) {
    console.error("Impersonation error:", error);
    return { success: false, error: error.message || 'Une erreur est survenue lors de l\'impersonation.' };
  }
}

export async function getAllUsers() {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];

  try {
    const snap = await adminDb.collection('users').get();
    return JSON.parse(JSON.stringify(snap.docs.map(d => ({ uid: d.id, ...d.data() }))));
  } catch (error) {
    console.error('[getAllUsers] Error:', error);
    return [];
  }
}

export async function logAdminActivity(params: {
  action: string;
  category: ActivityLogEntry['category'];
  details: string;
  targetId?: string;
  targetName?: string;
}): Promise<void> {
  try {
    const { adminDb, FieldValue } = getFirebaseAdmin();
    if (!adminDb) return;
    const currentUser = await getCurrentAdminUser();
    if (!currentUser || 'error' in currentUser) return;
    const entry = {
      userId: currentUser.uid,
      userName: currentUser.displayName || currentUser.email || 'Admin',
      userPhotoUrl: currentUser.photoURL || '',
      userRole: currentUser.role || 'admin',
      action: params.action,
      category: params.category,
      details: params.details,
      targetId: params.targetId || '',
      targetName: params.targetName || '',
      timestamp: FieldValue.serverTimestamp(),
    };
    await adminDb.collection('activityLogs').add(entry);
  } catch (error) {
    console.error('Failed to log activity:', error);
  }
}

export async function getActivityLogs(options?: {
  limit?: number;
  category?: string;
  userId?: string;
}): Promise<ActivityLogEntry[]> {
  try {
    await requireAdminFresh();
    const { adminDb } = getFirebaseAdmin();
    let query: FirebaseFirestore.Query = adminDb.collection('activityLogs').orderBy('timestamp', 'desc');    if (options?.category) query = query.where('category', '==', options.category);
    if (options?.userId) query = query.where('userId', '==', options.userId);
    if (options?.limit) query = query.limit(options.limit);
    const snap = await query.get();
    return snap.docs.map(doc => {
      const d = doc.data();
      return {
        id: doc.id,
        userId: d.userId || '',
        userName: d.userName || '',
        userPhotoUrl: d.userPhotoUrl || '',
        userRole: d.userRole || '',
        action: d.action || '',
        category: d.category || 'other',
        details: d.details || '',
        targetId: d.targetId || '',
        targetName: d.targetName || '',
        timestamp: d.timestamp?.toDate?.() || new Date(),
        createdAt: d.timestamp,
      } as ActivityLogEntry;
    });
  } catch (error) {
    console.error('Failed to fetch activity logs:', error);
    return [];
  }
}

async function getAuthCookie(): Promise<string> {
  const cookieStore = await cookies();
  return cookieStore.get('__session')?.value || '';
}

async function getAuth() {
  try {
    const { getAuth } = await import('firebase-admin/auth');
    return getAuth();
  } catch {
    return null;
  }
}

export async function resetEstimationCounter(newNumber: number): Promise<{ success: boolean; error?: string }> {
  await requireAdminFresh();
  if (!Number.isInteger(newNumber) || newNumber < 1) {
    return { success: false, error: 'Invalid counter value. Must be a positive integer.' };
  }
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    const counterRef = adminDb.collection('counters').doc('quoteNumber');
    await adminDb.runTransaction(async (transaction) => {
      const doc = await transaction.get(counterRef);
      const current = doc.data()?.current ?? 0;
      transaction.set(counterRef, { current: newNumber - 1 }, { merge: true });
    });
    logAdminActivity({
      action: 'Réinitialisation compteur',
      category: 'counter',
      details: `Compteur d'estimations réinitialisé à ${newNumber}`,
    });
    return { success: true };
  } catch (error) {
    console.error('Error resetting estimation counter:', error);
    return { success: false, error: 'Failed to reset counter' };
  }
}

export async function getDisputes(): Promise<Dispute[]> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];
  const snap = await adminDb.collection('disputes').orderBy('createdAt', 'desc').get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() as Omit<Dispute, 'id'> }));
}

export async function updateDisputeStatus(id: string, status: Dispute['status']): Promise<void> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) throw new Error('Database service unavailable');
  await adminDb.collection('disputes').doc(id).update({ status, updatedAt: new Date().toISOString() });
}

export async function getDisputeById(id: string): Promise<Dispute | null> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return null;
  const snap = await adminDb.collection('disputes').doc(id).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() as Omit<Dispute, 'id'> };
}

export async function deleteDispute(id: string): Promise<void> {
  await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) throw new Error('Database service unavailable');
  await adminDb.collection('disputes').doc(id).delete();
}

export async function replyToDispute(id: string, text: string): Promise<void> {
  await requireAdminFresh();
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('Reply text is required');
  }
  if (text.length > 5000) {
    throw new Error('Reply text must be under 5000 characters');
  }

  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) throw new Error('Database service unavailable');

  const disputeDoc = await adminDb.collection('disputes').doc(id).get();
  if (!disputeDoc.exists) throw new Error('Dispute not found');
  const disputeData = disputeDoc.data()!;

  await adminDb.collection('disputes').doc(id).update({
    messages: FieldValue.arrayUnion({
      sender: 'admin',
      text,
      createdAt: new Date().toISOString(),
    }),
    unreadByClient: true,
    status: 'in_progress',
    updatedAt: new Date().toISOString(),
  });

  // Notify other admins of the reply
  let currentAdminUid = '';
  try {
    const auth = await getAuth();
    if (auth) {
      const cookie = await getAuthCookie();
      const adminUser = await auth.verifyIdToken(cookie);
      currentAdminUid = adminUser.uid;
    }
  } catch {}

  const adminsSnap = await adminDb.collection('users').get();
  if (!adminsSnap.empty) {
    const notifBatch = adminDb.batch();
    const truncatedText = text.length > 100 ? `${text.slice(0, 97)}...` : text;
    const productInfo = disputeData.productName
      ? ` [${disputeData.productName}]`
      : (disputeData.orderNumber ? ` [Cmd ${disputeData.orderNumber}]` : '');

    adminsSnap.forEach(adminDoc => {
      if (adminDoc.id === currentAdminUid) return;
      const notifRef = adminDb.collection('notifications').doc();
      notifBatch.set(notifRef, {
        userId: adminDoc.id,
        type: 'message',
        title: 'Réponse admin sur un litige',
        description: `Réponse à ${disputeData.customerEmail || 'un client'}${productInfo} : "${truncatedText}"`,
        href: '/admin/litiges',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    await notifBatch.commit();
  }
}

export async function recordAuditEventAction(params: {
  documentId: string;
  documentType: AuditDocumentType;
  documentLabel?: string;
  actionType: AuditActionType;
  actionLabel: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  details: string;
  changes?: AuditFieldChange[];
  module: AuditModule;
}): Promise<{ success: boolean; id?: string }> {
  try {
    const currentUser = await getCurrentAdminUser();
    if (!currentUser || 'error' in currentUser) {
      return { success: false };
    }
    const { adminDb, Timestamp } = getFirebaseAdmin();
    if (!adminDb) return { success: false };

    const payload = buildAuditEventPayload(
      {
        documentId: params.documentId,
        documentType: params.documentType,
        documentLabel: params.documentLabel || params.documentId,
        actionType: params.actionType,
        actionLabel: params.actionLabel,
        previousStatus: params.previousStatus ?? null,
        newStatus: params.newStatus ?? null,
        userId: currentUser.uid,
        userName: currentUser.displayName || currentUser.email || 'Utilisateur',
        userPhotoUrl: currentUser.photoURL || '',
        userRole: currentUser.role || 'admin',
        details: params.details,
        changes: params.changes || [],
        module: params.module,
      },
      Timestamp
    );
    const ref = await adminDb.collection('audit_events').add(payload);
    return { success: true, id: ref.id };
  } catch (err) {
    console.error('[recordAuditEventAction] Error:', err);
    return { success: false };
  }
}

export async function getDocumentHistoryAction(
  documentId: string,
  documentType?: AuditDocumentType
): Promise<{
  createdAt: string | null;
  clientName: string | null;
  documentLabel: string | null;
  events: AuditEventRecord[];
}> {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser || 'error' in currentUser) {
    return { createdAt: null, clientName: null, documentLabel: null, events: [] };
  }

  const { adminDb } = getFirebaseAdmin();
  if (!adminDb || !documentId) {
    return { createdAt: null, clientName: null, documentLabel: null, events: [] };
  }

  const toIso = (val: any): string => {
    if (!val) return new Date(0).toISOString();
    if (typeof val.toDate === 'function') return val.toDate().toISOString();
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'string') return val;
    if (typeof val === 'object' && typeof val._seconds === 'number') {
      return new Date(val._seconds * 1000).toISOString();
    }
    return new Date(0).toISOString();
  };

  let createdAt: string | null = null;
  let clientName: string | null = null;
  let documentLabel: string | null = null;
  const events: AuditEventRecord[] = [];

  try {
    const snap = await adminDb
      .collection('audit_events')
      .where('documentId', '==', documentId)
      .limit(200)
      .get();

    snap.docs.forEach((doc) => {
      const d = doc.data();
      events.push({
        id: doc.id,
        documentId: d.documentId || documentId,
        documentType: d.documentType || documentType || 'other',
        documentLabel: d.documentLabel || documentId,
        actionType: d.actionType || 'update',
        actionLabel: d.actionLabel || 'Opération',
        previousStatus: d.previousStatus ?? null,
        newStatus: d.newStatus ?? null,
        userId: d.userId || 'system',
        userName: d.userName || 'Système',
        userPhotoUrl: d.userPhotoUrl || '',
        userPhone: d.userPhone || '',
        userRole: d.userRole || 'system',
        timestamp: toIso(d.timestamp),
        details: d.details || '',
        changes: Array.isArray(d.changes) ? d.changes : [],
        module: d.module || 'estimations',
        source: 'audit',
      });
    });

    // Fetch real document metadata (creation date, client name) + legacy quote.history if applicable
    if (!documentType || documentType === 'estimation' || documentType === 'quote') {
      const quoteSnap = await adminDb.collection('quotes').doc(documentId).get();
      if (quoteSnap.exists) {
        const qData = quoteSnap.data() || {};
        createdAt = qData.createdAt ? toIso(qData.createdAt) : null;
        clientName = qData.client?.companyName || qData.client?.name || qData.companyName || null;
        documentLabel = `${qData.number || `EST-${documentId.substring(0, 6).toUpperCase()}`} — ${clientName || 'Client'}`;
        const legacyHistory: any[] = Array.isArray(qData.history) ? qData.history : [];
        legacyHistory.forEach((h, idx) => {
          const tsIso = toIso(h.timestamp);
          const tsMs = new Date(tsIso).getTime();
          const alreadyTracked = events.some(
            (ev) =>
              ev.userId === h.userId &&
              Math.abs(new Date(ev.timestamp).getTime() - tsMs) < 5000
          );
          if (!alreadyTracked) {
            events.push({
              id: `legacy-${documentId}-${idx}`,
              documentId,
              documentType: 'estimation',
              documentLabel: documentLabel || documentId,
              actionType: 'status_change',
              actionLabel: h.action || 'Historique',
              previousStatus: null,
              newStatus: null,
              userId: h.userId || 'system',
              userName: h.userName || 'Utilisateur',
              userPhotoUrl: h.userPhotoUrl || '',
              userPhone: '',
              userRole: 'admin',
              timestamp: tsIso,
              details: h.details || '',
              changes: [],
              module: 'estimations',
              source: 'legacy',
            });
          }
        });
      }
    } else if (documentType === 'order') {
      const [saleSnap, rentalSnap] = await Promise.all([
        adminDb.collection('sale_orders').doc(documentId).get(),
        adminDb.collection('rental_orders').doc(documentId).get(),
      ]);
      const orderData = saleSnap.exists ? saleSnap.data() : rentalSnap.exists ? rentalSnap.data() : null;
      if (orderData) {
        createdAt = orderData.createdAt ? toIso(orderData.createdAt) : null;
        clientName = orderData.customerName || orderData.companyName || orderData.email || null;
      }
    } else if (documentType === 'product') {
      const prodSnap = await adminDb.collection('products').doc(documentId).get();
      if (prodSnap.exists) {
        const pData = prodSnap.data() || {};
        createdAt = pData.createdAt ? toIso(pData.createdAt) : null;
        clientName = pData.name || pData.title || null;
      }
    }

    // Enrich each event with the real author profile from `users` (photoURL, phone, role, displayName)
    const uniqueUserIds = Array.from(
      new Set(events.map((e) => e.userId).filter((uid) => uid && uid !== 'system' && uid !== 'client'))
    );
    if (uniqueUserIds.length > 0) {
      const userMap = new Map<string, { displayName?: string; photoURL?: string; phone?: string; role?: string }>();
      for (let i = 0; i < uniqueUserIds.length; i += 30) {
        const chunk = uniqueUserIds.slice(i, i + 30);
        const refs = chunk.map((uid) => adminDb.collection('users').doc(uid));
        const userSnaps = await adminDb.getAll(...refs, {
          fieldMask: ['displayName', 'photoURL', 'phone', 'phoneNumber', 'role'],
        });
        userSnaps.forEach((uSnap) => {
          if (uSnap.exists) {
            const u = uSnap.data() || {};
            userMap.set(uSnap.id, {
              displayName: u.displayName || undefined,
              photoURL: u.photoURL || undefined,
              phone: u.phone || u.phoneNumber || undefined,
              role: u.role || undefined,
            });
          }
        });
      }
      events.forEach((ev) => {
        const profile = userMap.get(ev.userId);
        if (profile) {
          if (profile.displayName) ev.userName = profile.displayName;
          if (profile.photoURL) ev.userPhotoUrl = profile.photoURL;
          if (profile.phone) ev.userPhone = profile.phone;
          if (profile.role) ev.userRole = profile.role;
        }
      });
    }
  } catch (err) {
    console.error('[getDocumentHistoryAction] Error:', err);
  }

  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return { createdAt, clientName, documentLabel, events };
}

export async function getGlobalAuditHistoryAction(): Promise<{
  events: AuditEventRecord[];
}> {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser || 'error' in currentUser || currentUser.role !== 'admin') {
    return { events: [] };
  }

  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { events: [] };

  const toIso = (val: any): string => {
    if (!val) return new Date(0).toISOString();
    if (typeof val.toDate === 'function') return val.toDate().toISOString();
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'string') return val;
    if (typeof val === 'object' && typeof val._seconds === 'number') {
      return new Date(val._seconds * 1000).toISOString();
    }
    return new Date(0).toISOString();
  };

  const events: AuditEventRecord[] = [];

  try {
    const [auditSnap, quotesSnap, activitySnap] = await Promise.all([
      adminDb.collection('audit_events').orderBy('timestamp', 'desc').limit(500).get(),
      adminDb
        .collection('quotes')
        .orderBy('createdAt', 'desc')
        .select('number', 'client', 'status', 'history')
        .limit(300)
        .get(),
      adminDb.collection('activityLogs').orderBy('timestamp', 'desc').limit(300).get().catch(() => null),
    ]);

    auditSnap.docs.forEach((doc) => {
      const d = doc.data();
      events.push({
        id: doc.id,
        documentId: d.documentId || '',
        documentType: d.documentType || 'other',
        documentLabel: d.documentLabel || d.documentId || '',
        actionType: d.actionType || 'update',
        actionLabel: d.actionLabel || 'Opération',
        previousStatus: d.previousStatus ?? null,
        newStatus: d.newStatus ?? null,
        userId: d.userId || 'system',
        userName: d.userName || 'Système',
        userPhotoUrl: d.userPhotoUrl || '',
        userRole: d.userRole || 'system',
        timestamp: toIso(d.timestamp),
        details: d.details || '',
        changes: Array.isArray(d.changes) ? d.changes : [],
        module: d.module || 'system',
        source: 'audit',
      });
    });

    quotesSnap.docs.forEach((qDoc) => {
      const qData = qDoc.data() || {};
      const docLabel = `${qData.number || `EST-${qDoc.id.substring(0, 6).toUpperCase()}`} — ${qData.client?.companyName || 'Client'}`;
      const historyArr: any[] = Array.isArray(qData.history) ? qData.history : [];
      historyArr.forEach((h, idx) => {
        const tsIso = toIso(h.timestamp);
        const tsMs = new Date(tsIso).getTime();
        const dup = events.some(
          (ev) =>
            ev.documentId === qDoc.id &&
            ev.userId === h.userId &&
            Math.abs(new Date(ev.timestamp).getTime() - tsMs) < 5000
        );
        if (!dup) {
          events.push({
            id: `legacy-quote-${qDoc.id}-${idx}`,
            documentId: qDoc.id,
            documentType: 'estimation',
            documentLabel: docLabel,
            actionType: 'status_change',
            actionLabel: h.action || 'Mise à jour du statut',
            previousStatus: null,
            newStatus: qData.status || null,
            userId: h.userId || 'system',
            userName: h.userName || 'Utilisateur',
            userPhotoUrl: h.userPhotoUrl || '',
            userRole: 'admin',
            timestamp: tsIso,
            details: h.details || '',
            changes: [],
            module: 'estimations',
            source: 'legacy',
          });
        }
      });
    });

    if (activitySnap) {
      activitySnap.docs.forEach((doc) => {
        const d = doc.data();
        const tsIso = toIso(d.timestamp);
        const tsMs = new Date(tsIso).getTime();
        const dup = events.some(
          (ev) =>
            ev.userId === d.userId &&
            Math.abs(new Date(ev.timestamp).getTime() - tsMs) < 5000 &&
            (ev.documentId === d.targetId || ev.actionLabel === d.action)
        );
        if (!dup) {
          events.push({
            id: `activity-${doc.id}`,
            documentId: d.targetId || doc.id,
            documentType: d.category === 'quote' ? 'estimation' : d.category === 'product' ? 'product' : d.category === 'user' ? 'user' : 'other',
            documentLabel: d.targetName || d.targetId || d.category || 'Système',
            actionType: 'other',
            actionLabel: d.action || 'Action système',
            previousStatus: null,
            newStatus: null,
            userId: d.userId || 'system',
            userName: d.userName || 'Admin',
            userPhotoUrl: d.userPhotoUrl || '',
            userRole: d.userRole || 'admin',
            timestamp: tsIso,
            details: d.details || '',
            changes: [],
            module: d.category === 'quote' ? 'estimations' : d.category === 'product' ? 'produits' : d.category === 'user' ? 'users' : 'system',
            source: 'legacy',
          });
        }
      });
    }
  } catch (err) {
    console.error('[getGlobalAuditHistoryAction] Error:', err);
  }

  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return { events };
}

export interface DashboardAnalyticsParams {
  startDate?: string | null; // YYYY-MM-DD local
  endDate?: string | null;   // YYYY-MM-DD local
  perfPeriod?: 'this-month' | 'last-month' | '2-months' | '3-months' | 'year' | 'custom';
  perfStartDate?: string | null;
  perfEndDate?: string | null;
}

let _analyticsBaseCache: {
  timestamp: number;
  quotesSnap: FirebaseFirestore.QuerySnapshot;
  usersSnap: FirebaseFirestore.QuerySnapshot;
  settingsDoc: FirebaseFirestore.DocumentSnapshot;
  auditSnap: FirebaseFirestore.QuerySnapshot | null;
} | null = null;
const ANALYTICS_CACHE_TTL_MS = 30_000;

export async function getDashboardAnalyticsAction(params: DashboardAnalyticsParams = {}) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser || 'error' in currentUser) {
    return null;
  }

  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return null;

  const toDateObj = (val: any): Date | null => {
    if (!val) return null;
    if (typeof val.toDate === 'function') return val.toDate();
    if (val instanceof Date) return val;
    if (typeof val === 'string') {
      const d = new Date(val);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof val === 'object' && typeof val._seconds === 'number') {
      return new Date(val._seconds * 1000);
    }
    return null;
  };

  const toLocalYmd = (d: Date | null): string => {
    if (!d) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const nowMs = Date.now();
  let quotesSnap: FirebaseFirestore.QuerySnapshot;
  let usersSnap: FirebaseFirestore.QuerySnapshot;
  let settingsDoc: FirebaseFirestore.DocumentSnapshot;
  let auditSnap: FirebaseFirestore.QuerySnapshot | null;

  if (_analyticsBaseCache && nowMs - _analyticsBaseCache.timestamp < ANALYTICS_CACHE_TTL_MS) {
    ({ quotesSnap, usersSnap, settingsDoc, auditSnap } = _analyticsBaseCache);
  } else {
    [quotesSnap, usersSnap, settingsDoc, auditSnap] = await Promise.all([
      adminDb
        .collection('quotes')
        .orderBy('createdAt', 'desc')
        .select(
          'number', 'client.companyName', 'client.representative', 'status', 'createdAt', 'treatedAt', 'updatedAt',
          'totalClient', 'totalQuote', 'transactionType', 'configuratorType',
          'userId', 'treatedBy', 'treatedByName'
        )
        .limit(300)
        .get(),
      adminDb.collection('users').select('uid', 'displayName', 'email', 'role', 'photoURL').limit(250).get(),
      adminDb.collection('settings').doc('global').get(),
      adminDb.collection('audit_events').orderBy('timestamp', 'desc').limit(100).get().catch(() => null),
    ]);
    _analyticsBaseCache = { timestamp: nowMs, quotesSnap, usersSnap, settingsDoc, auditSnap };
  }

  const usersMap = new Map<string, { uid: string; displayName: string; role: string; photoURL?: string }>();
  usersSnap.docs.forEach((uDoc) => {
    const u = uDoc.data();
    const uid = u.uid || uDoc.id;
    usersMap.set(uid, {
      uid,
      displayName: u.displayName || u.email || 'Utilisateur',
      role: u.role || 'commercial',
      photoURL: u.photoURL || '',
    });
  });

  const settingsData = settingsDoc.exists ? settingsDoc.data() || {} : {};
  const perfResetAt = settingsData.performanceResetAt ? new Date(settingsData.performanceResetAt) : new Date(0);
  const configResetAt = settingsData.configuratorStatsResetAt ? new Date(settingsData.configuratorStatsResetAt) : new Date(0);

  const quotes = quotesSnap.docs.map((doc) => {
    const d = doc.data();
    const createdDate = toDateObj(d.createdAt);
    const treatedDate = toDateObj(d.treatedAt) || toDateObj(d.updatedAt);
    const amount = Number(d.totalClient || d.totalQuote || 0);
    const clientName = d.client?.companyName || d.client?.name || 'Client';
    return {
      id: doc.id,
      number: d.number || `EST-${doc.id.substring(0, 6).toUpperCase()}`,
      clientName,
      clientRep: d.client?.representative || clientName,
      status: String(d.status || 'pending'),
      createdDate,
      createdYmd: toLocalYmd(createdDate),
      treatedDate: treatedDate || createdDate,
      treatedYmd: toLocalYmd(treatedDate || createdDate),
      amount,
      transactionType: d.transactionType === 'rental' ? 'rental' : 'sale',
      configuratorType: (d.configuratorType || 'manual') as 'manual' | 'guided' | 'lumi',
      userId: d.userId || null,
      treatedBy: d.treatedBy || null,
      treatedByName: d.treatedByName || null,
      history: Array.isArray(d.history) ? d.history : [],
    };
  });

  // ── 1. Calendar / Period Stats (real treatment date vs creation date) ──
  const rangeStart = params.startDate || null;
  const rangeEnd = params.endDate || params.startDate || null;
  const inRange = (ymd: string) => {
    if (!rangeStart) return true;
    if (!ymd) return false;
    return ymd >= rangeStart && ymd <= (rangeEnd || rangeStart);
  };

  const receivedInPeriod = quotes.filter((q) => inRange(q.createdYmd));
  const treatedStatuses = new Set(['processed', 'delivered', 'in_progress', 'sent', 'returned', 'rented']);
  const validatedStatuses = new Set(['processed', 'delivered']);

  const treatedInPeriod = quotes.filter((q) => treatedStatuses.has(q.status) && inRange(q.treatedYmd));
  const validatedInPeriod = quotes.filter((q) => validatedStatuses.has(q.status) && inRange(q.treatedYmd));
  const pendingInPeriod = quotes.filter((q) => q.status === 'pending' && inRange(q.createdYmd));
  const archivedInPeriod = quotes.filter((q) => q.status === 'archived' && inRange(q.treatedYmd));
  const cancelledInPeriod = quotes.filter((q) => (q.status === 'trashed' || q.status === 'cancelled') && inRange(q.treatedYmd));

  const revenueInPeriod = validatedInPeriod.reduce((sum, q) => sum + q.amount, 0);

  // Breakdown of operations by user/commercial in selected period
  const userOpsMap = new Map<string, { userId: string; userName: string; role: string; count: number; validatedCount: number; revenue: number }>();
  const recordUserOp = (uid: string, name: string, role: string, isValidation: boolean, amount: number) => {
    const existing = userOpsMap.get(uid) || { userId: uid, userName: name, role, count: 0, validatedCount: 0, revenue: 0 };
    existing.count += 1;
    if (isValidation) {
      existing.validatedCount += 1;
      existing.revenue += amount;
    }
    userOpsMap.set(uid, existing);
  };

  if (auditSnap && auditSnap.docs.length > 0) {
    auditSnap.docs.forEach((doc) => {
      const ev = doc.data();
      const evDate = toDateObj(ev.timestamp);
      const evYmd = toLocalYmd(evDate);
      if (!inRange(evYmd)) return;
      if (ev.userRole === 'client' || ev.userId === 'client' || ev.userId === 'system') return;
      const isVal = ev.actionType === 'validate';
      recordUserOp(ev.userId, ev.userName || 'Utilisateur', ev.userRole || 'commercial', isVal, 0);
    });
  }
  // Ensure validated quotes also reflect accurate revenue per attributed commercial
  validatedInPeriod.forEach((q) => {
    const responsibleId = q.treatedBy || q.userId;
    if (!responsibleId) return;
    const u = usersMap.get(responsibleId);
    const existing = userOpsMap.get(responsibleId) || {
      userId: responsibleId,
      userName: q.treatedByName || u?.displayName || 'Commercial',
      role: u?.role || 'commercial',
      count: 0,
      validatedCount: 0,
      revenue: 0,
    };
    if (!auditSnap || auditSnap.docs.length === 0) {
      existing.count += 1;
      existing.validatedCount += 1;
    }
    existing.revenue += q.amount;
    userOpsMap.set(responsibleId, existing);
  });

  const periodStats = {
    receivedCount: receivedInPeriod.length,
    treatedCount: treatedInPeriod.length,
    validatedCount: validatedInPeriod.length,
    pendingCount: pendingInPeriod.length,
    archivedCount: archivedInPeriod.length,
    cancelledCount: cancelledInPeriod.length,
    revenue: revenueInPeriod,
    saleCount: receivedInPeriod.filter((q) => q.transactionType !== 'rental').length,
    rentalCount: receivedInPeriod.filter((q) => q.transactionType === 'rental').length,
    userBreakdown: Array.from(userOpsMap.values()).sort((a, b) => b.revenue - a.revenue || b.count - a.count),
  };

  // ── 2. Employé du mois (Commercial Performance) ──
  const now = new Date();
  let pStart = new Date(now.getFullYear(), now.getMonth(), 1);
  let pEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const perfPeriod = params.perfPeriod || 'this-month';
  if (perfPeriod === 'last-month') {
    pStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    pEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  } else if (perfPeriod === '2-months') {
    pStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  } else if (perfPeriod === '3-months') {
    pStart = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  } else if (perfPeriod === 'year') {
    pStart = new Date(now.getFullYear(), 0, 1);
  } else if (perfPeriod === 'custom' && params.perfStartDate) {
    pStart = new Date(`${params.perfStartDate}T00:00:00`);
    pEnd = params.perfEndDate ? new Date(`${params.perfEndDate}T23:59:59`) : new Date(`${params.perfStartDate}T23:59:59`);
  }
  if (perfResetAt > pStart) pStart = perfResetAt;

  const commercials = Array.from(usersMap.values()).filter((u) => u.role === 'commercial');
  const commercialScores = commercials.map((comm) => {
    // Attribution rule: treatedBy -> assigned userId -> validation event author (never just last note editor)
    const attributedQuotes = quotes.filter((q) => {
      const refDate = q.treatedDate;
      if (!refDate || refDate < pStart || refDate > pEnd) return false;

      let ownerId: string | null = q.treatedBy || null;
      if (!ownerId && q.userId && usersMap.get(q.userId)?.role === 'commercial') {
        ownerId = q.userId;
      }
      if (!ownerId && Array.isArray(q.history)) {
        const valEntry = q.history.find(
          (h: any) =>
            h.userId === comm.uid &&
            ((h.details || '').toLowerCase().includes('traité') || (h.details || '').toLowerCase().includes('processed'))
        );
        if (valEntry) ownerId = comm.uid;
      }
      return ownerId === comm.uid;
    });

    const validatedQuotes = attributedQuotes.filter((q) => validatedStatuses.has(q.status));
    const revenue = validatedQuotes.reduce((sum, q) => sum + q.amount, 0);
    const operationsCount = auditSnap
      ? auditSnap.docs.filter((doc) => {
          const ev = doc.data();
          const d = toDateObj(ev.timestamp);
          return ev.userId === comm.uid && d && d >= pStart && d <= pEnd;
        }).length
      : attributedQuotes.length;

    return {
      id: comm.uid,
      name: comm.displayName,
      avatar: comm.photoURL || '',
      revenue,
      treatedCount: attributedQuotes.length,
      validatedCount: validatedQuotes.length,
      operationsCount: Math.max(operationsCount, attributedQuotes.length),
    };
  });

  commercialScores.sort((a, b) => b.revenue - a.revenue || b.validatedCount - a.validatedCount || b.treatedCount - a.treatedCount);
  const maxMetric = commercialScores[0]?.revenue || commercialScores[0]?.validatedCount || 1;
  const topCommercials = commercialScores.map((c) => ({
    ...c,
    score:
      maxMetric > 0
        ? Math.min(100, Math.round(((c.revenue > 0 ? c.revenue : c.validatedCount) / maxMetric) * 100))
        : 0,
  }));

  // ── 3. Suivi de Pixiatech, du Robot et du Parcours ──
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(startOfToday);
  const dayOfWeek = startOfWeek.getDay() === 0 ? 6 : startOfWeek.getDay() - 1;
  startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  type ChannelKey = 'pixiatech' | 'robot' | 'parcours';
  const mapChannel = (ct: string | undefined): ChannelKey =>
    ct === 'lumi' ? 'robot' : ct === 'guided' ? 'parcours' : 'pixiatech';

  const channelSummary: Record<ChannelKey, { total: number; day: number; week: number; month: number }> = {
    pixiatech: { total: 0, day: 0, week: 0, month: 0 },
    robot: { total: 0, day: 0, week: 0, month: 0 },
    parcours: { total: 0, day: 0, week: 0, month: 0 },
  };

  const featureUserMap = new Map<string, { userId: string; userName: string; pixiatech: number; robot: number; parcours: number; total: number; lastUsedAt: string }>();
  const featureRecentUsages: Array<{
    id: string;
    feature: ChannelKey;
    userId: string;
    userName: string;
    documentLabel: string;
    timestamp: string;
  }> = [];

  quotes
    .filter((q) => q.createdDate && q.createdDate >= configResetAt)
    .sort((a, b) => (b.createdDate?.getTime() || 0) - (a.createdDate?.getTime() || 0))
    .forEach((q) => {
      const ch = mapChannel(q.configuratorType);
      const dt = q.createdDate!;
      channelSummary[ch].total += 1;
      if (dt >= startOfToday) channelSummary[ch].day += 1;
      if (dt >= startOfWeek) channelSummary[ch].week += 1;
      if (dt >= startOfMonth) channelSummary[ch].month += 1;

      const uid = q.userId || q.clientRep || 'visiteur';
      const uInfo = q.userId ? usersMap.get(q.userId) : undefined;
      const uName = uInfo?.displayName || q.clientRep || q.clientName || 'Visiteur';
      const existing = featureUserMap.get(uid) || {
        userId: uid,
        userName: uName,
        pixiatech: 0,
        robot: 0,
        parcours: 0,
        total: 0,
        lastUsedAt: dt.toISOString(),
      };
      existing[ch] += 1;
      existing.total += 1;
      if (dt.toISOString() > existing.lastUsedAt) existing.lastUsedAt = dt.toISOString();
      featureUserMap.set(uid, existing);

      if (featureRecentUsages.length < 40) {
        featureRecentUsages.push({
          id: q.id,
          feature: ch,
          userId: uid,
          userName: uName,
          documentLabel: `${q.number} — ${q.clientName}`,
          timestamp: dt.toISOString(),
        });
      }
    });

  // Also include recent audit events for Dashboard "Activités récentes"
  const recentAuditEvents = (auditSnap?.docs || []).slice(0, 8).map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      documentId: d.documentId || '',
      documentLabel: d.documentLabel || '',
      action: d.actionLabel || 'Opération',
      details: d.details || '',
      userName: d.userName || 'Système',
      timestamp: toDateObj(d.timestamp)?.toISOString() || new Date().toISOString(),
    };
  });

  return {
    periodStats,
    topCommercials,
    featureTracking: {
      summary: channelSummary,
      byUser: Array.from(featureUserMap.values()).sort((a, b) => b.total - a.total),
      recentUsages: featureRecentUsages,
    },
    recentAuditEvents,
  };
}

export interface AssistanceTargetAccount {
  id: string;
  name: string;
  email: string;
  phone?: string;
  photoURL?: string;
  companyName?: string;
  targetType: AssistanceTargetType;
  status?: string;
  isConnected?: boolean;
  lastActiveAt?: string | null;
}

export interface AssistanceCategoryOverview {
  id: string;
  targetType: AssistanceTargetType;
  label: string;
  subtitle: string;
  count: number; // total inscrits
  connectedCount: number; // actuellement connectés
  isCustomRole?: boolean;
}

const CONNECTED_WINDOW_MS = 12 * 60 * 60 * 1000; // 12h matching session cookie

function isUserDocConnected(d: Record<string, any>, nowMs: number): boolean {
  return (
    Boolean(d.sessionToken) &&
    typeof d.sessionCreatedAt === 'number' &&
    nowMs - d.sessionCreatedAt < CONNECTED_WINDOW_MS
  );
}

function isCustomerDocConnected(d: Record<string, any>, nowMs: number): boolean {
  if (!d.lastLoginAt) return false;
  const ts =
    typeof d.lastLoginAt?.toDate === 'function'
      ? d.lastLoginAt.toDate().getTime()
      : new Date(d.lastLoginAt).getTime();
  return Number.isFinite(ts) && nowMs - ts < CONNECTED_WINDOW_MS;
}

export async function getAssistanceOverviewAction(): Promise<AssistanceCategoryOverview[]> {
  const currentAdmin = await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];

  try {
    const now = Date.now();
    const [adminsSnap, fournisseursSnap, commerciauxSnap, customersSnap, customRolesSnap] =
      await Promise.all([
        adminDb
          .collection('users')
          .where('role', '==', 'admin')
          .select('sessionToken', 'sessionCreatedAt')
          .get(),
        adminDb
          .collection('users')
          .where('role', '==', 'fournisseur')
          .select('sessionToken', 'sessionCreatedAt')
          .get(),
        adminDb
          .collection('users')
          .where('role', '==', 'commercial')
          .select('sessionToken', 'sessionCreatedAt')
          .get(),
        adminDb.collection('customers').select('lastLoginAt').get(),
        adminDb.collection('roles').select('name', 'roleTemplate').get().catch(() => null),
      ]);

    const adminsTotal = adminsSnap.size;
    const adminsConnected = adminsSnap.docs.filter(
      (doc) => doc.id === currentAdmin.uid || isUserDocConnected(doc.data() || {}, now)
    ).length;

    const fournisseursTotal = fournisseursSnap.size;
    const fournisseursConnected = fournisseursSnap.docs.filter((doc) =>
      isUserDocConnected(doc.data() || {}, now)
    ).length;

    const commerciauxTotal = commerciauxSnap.size;
    const commerciauxConnected = commerciauxSnap.docs.filter((doc) =>
      isUserDocConnected(doc.data() || {}, now)
    ).length;

    const clientsTotal = customersSnap.size;
    const clientsConnected = customersSnap.docs.filter((doc) =>
      isCustomerDocConnected(doc.data() || {}, now)
    ).length;

    const fmtSub = (connected: number, total: number) =>
      `${connected} connecté${connected > 1 ? 's' : ''} • ${total} inscrit${total > 1 ? 's' : ''}`;

    const categories: AssistanceCategoryOverview[] = [
      {
        id: 'admin',
        targetType: 'admin',
        label: 'Administrateurs',
        subtitle: fmtSub(adminsConnected, adminsTotal),
        count: adminsTotal,
        connectedCount: adminsConnected,
      },
      {
        id: 'fournisseur',
        targetType: 'fournisseur',
        label: 'Fournisseurs',
        subtitle: fmtSub(fournisseursConnected, fournisseursTotal),
        count: fournisseursTotal,
        connectedCount: fournisseursConnected,
      },
      {
        id: 'commercial',
        targetType: 'commercial',
        label: 'Commerciaux',
        subtitle: fmtSub(commerciauxConnected, commerciauxTotal),
        count: commerciauxTotal,
        connectedCount: commerciauxConnected,
      },
      {
        id: 'client',
        targetType: 'client',
        label: 'Utilisateurs / Clients',
        subtitle: fmtSub(clientsConnected, clientsTotal),
        count: clientsTotal,
        connectedCount: clientsConnected,
      },
    ];

    // Extensible: include any custom roles configured in `roles` collection (excluding built-in ids)
    if (customRolesSnap && !customRolesSnap.empty) {
      const builtIn = new Set(['admin', 'fournisseur', 'commercial', 'transitaire', 'client', 'user']);
      for (const rDoc of customRolesSnap.docs) {
        if (builtIn.has(rDoc.id)) continue;
        const rData = rDoc.data() || {};
        const roleSnap = await adminDb
          .collection('users')
          .where('role', '==', rDoc.id)
          .select('sessionToken', 'sessionCreatedAt')
          .get();
        const cnt = roleSnap.size;
        if (cnt > 0) {
          const roleConnected = roleSnap.docs.filter((doc) =>
            isUserDocConnected(doc.data() || {}, now)
          ).length;
          const mappedType: AssistanceTargetType =
            rData.roleTemplate === 'fournisseur' ? 'fournisseur' : 'commercial';
          categories.push({
            id: `role:${rDoc.id}`,
            targetType: mappedType,
            label: rData.name || rDoc.id,
            subtitle: fmtSub(roleConnected, cnt),
            count: cnt,
            connectedCount: roleConnected,
            isCustomRole: true,
          });
        }
      }
    }

    return categories;
  } catch (err) {
    console.error('[getAssistanceOverviewAction] Error:', err);
    return [];
  }
}

export async function listAssistanceTargetsAction(
  targetType: AssistanceTargetType,
  customRoleId?: string
): Promise<AssistanceTargetAccount[]> {
  const currentAdmin = await requireAdminFresh();
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];

  try {
    const now = Date.now();
    if (targetType === 'client') {
      const snap = await adminDb.collection('customers').limit(500).get();
      return snap.docs
        .map((doc) => {
          const d = doc.data() || {};
          const fullName = [d.firstName, d.lastName].filter(Boolean).join(' ').trim();
          const name = d.displayName || fullName || d.name || d.companyName || d.email || doc.id;
          return {
            id: doc.id,
            name,
            email: d.email || '',
            phone: d.phone || d.officePhone || '',
            photoURL: d.avatarUrl || '',
            companyName: d.companyName || '',
            targetType: 'client' as const,
            status: d.status || 'active',
            isConnected: isCustomerDocConnected(d, now),
            lastActiveAt: typeof d.lastLoginAt === 'string' ? d.lastLoginAt : null,
          };
        })
        .sort((a, b) => {
          if (a.isConnected !== b.isConnected) return a.isConnected ? -1 : 1;
          return a.name.localeCompare(b.name, 'fr');
        });
    }

    const roleFilter = customRoleId || targetType;
    const snap = await adminDb
      .collection('users')
      .where('role', '==', roleFilter)
      .limit(500)
      .get();

    return snap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const isConnected =
          (targetType === 'admin' && doc.id === currentAdmin.uid) ||
          isUserDocConnected(d, now);
        const lastActiveIso =
          typeof d.sessionCreatedAt === 'number'
            ? new Date(d.sessionCreatedAt).toISOString()
            : typeof d.lastLoginAt === 'string'
            ? d.lastLoginAt
            : null;

        return {
          id: doc.id,
          name: d.displayName || d.email || roleFilter,
          email: d.email || '',
          phone: d.phone || d.phoneNumber || '',
          photoURL: d.photoURL || '',
          companyName: d.companyName || '',
          targetType,
          status: d.status || 'approved',
          isConnected,
          lastActiveAt: lastActiveIso,
        };
      })
      .sort((a, b) => {
        if (a.isConnected !== b.isConnected) return a.isConnected ? -1 : 1;
        return a.name.localeCompare(b.name, 'fr');
      });
  } catch (err) {
    console.error('[listAssistanceTargetsAction] Error:', err);
    return [];
  }
}

export async function getActiveAssistanceSessionAction(): Promise<AssistanceSessionInfo | null> {
  return getActiveAssistanceSession();
}

export async function startAssistanceSessionAction(params: {
  targetId: string;
  targetType: AssistanceTargetType;
}): Promise<{ success: boolean; session?: AssistanceSessionInfo; error?: string }> {
  const adminUser = await requireAdminFresh();
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database unavailable' };

  try {
    // Close any previous active assistance session for this admin
    const existingSnap = await adminDb
      .collection('assistance_sessions')
      .where('adminUid', '==', adminUser.uid)
      .where('active', '==', true)
      .get();
    if (!existingSnap.empty) {
      const closeBatch = adminDb.batch();
      existingSnap.docs.forEach((doc) => {
        closeBatch.update(doc.ref, {
          active: false,
          endedAt: FieldValue.serverTimestamp(),
        });
      });
      await closeBatch.commit();
    }

    const collectionName = params.targetType === 'client' ? 'customers' : 'users';
    const targetSnap = await adminDb.collection(collectionName).doc(params.targetId).get();
    if (!targetSnap.exists) {
      return { success: false, error: 'Compte cible introuvable.' };
    }
    const targetData = targetSnap.data() || {};
    if (params.targetType !== 'client' && targetData.role !== params.targetType) {
      // Check if it's a custom role mapped to this template
      const customRoleDoc = targetData.role
        ? await adminDb.collection('roles').doc(String(targetData.role)).get()
        : null;
      const template = customRoleDoc?.exists ? customRoleDoc.data()?.roleTemplate : null;
      if (template !== params.targetType) {
        return { success: false, error: 'Ce compte ne correspond pas à l’espace sélectionné.' };
      }
    }

    const fullName = [targetData.firstName, targetData.lastName].filter(Boolean).join(' ').trim();
    const targetName =
      targetData.displayName ||
      fullName ||
      targetData.name ||
      targetData.companyName ||
      targetData.email ||
      params.targetId;
    const targetEmail = targetData.email || '';

    const sessionRef = adminDb.collection('assistance_sessions').doc();
    const nowIso = new Date().toISOString();

    await sessionRef.set({
      adminUid: adminUser.uid,
      adminName: adminUser.displayName || adminUser.email || 'Admin',
      targetId: params.targetId,
      targetType: params.targetType,
      targetName,
      targetEmail,
      active: true,
      startedAt: FieldValue.serverTimestamp(),
      endedAt: null,
    });

    await adminDb.collection('audit_events').add(
      buildAuditEventPayload(
        {
          documentId: params.targetId,
          documentType: 'user',
          documentLabel: `${targetName} (${params.targetType})`,
          actionType: 'auth',
          actionLabel: 'Début du mode assistance',
          previousStatus: null,
          newStatus: 'active',
          userId: adminUser.uid,
          userName: adminUser.displayName || adminUser.email || 'Admin',
          userPhotoUrl: adminUser.photoURL || '',
          userRole: 'admin',
          details: `L’administrateur intervient en mode assistance sur le compte de ${targetName} (${targetEmail || params.targetId})`,
          module: 'system',
        },
        Timestamp
      )
    );

    const sessionInfo: AssistanceSessionInfo = {
      assistanceId: sessionRef.id,
      adminUid: adminUser.uid,
      adminName: adminUser.displayName || adminUser.email || 'Admin',
      targetId: params.targetId,
      targetType: params.targetType,
      targetName,
      targetEmail,
      startedAt: nowIso,
    };

    const token = await signAssistanceToken({
      assistanceId: sessionInfo.assistanceId,
      adminUid: sessionInfo.adminUid,
      adminName: sessionInfo.adminName,
      targetId: sessionInfo.targetId,
      targetType: sessionInfo.targetType,
      targetName: sessionInfo.targetName,
      targetEmail: sessionInfo.targetEmail,
    });

    const cookieStore = await cookies();
    cookieStore.set(ASSISTANCE_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 4,
    });

    return { success: true, session: sessionInfo };
  } catch (err: any) {
    console.error('[startAssistanceSessionAction] Error:', err);
    return { success: false, error: err?.message || 'Erreur lors de l’activation du mode assistance.' };
  }
}

export async function stopAssistanceSessionAction(): Promise<{ success: boolean }> {
  const adminUser = await requireAdminFresh();
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  const active = await getActiveAssistanceSession();

  try {
    if (adminDb && active) {
      await adminDb.collection('assistance_sessions').doc(active.assistanceId).update({
        active: false,
        endedAt: FieldValue.serverTimestamp(),
      });

      await adminDb.collection('audit_events').add(
        buildAuditEventPayload(
          {
            documentId: active.targetId,
            documentType: 'user',
            documentLabel: `${active.targetName} (${active.targetType})`,
            actionType: 'auth',
            actionLabel: 'Fin du mode assistance',
            previousStatus: 'active',
            newStatus: 'ended',
            userId: adminUser.uid,
            userName: adminUser.displayName || adminUser.email || 'Admin',
            userPhotoUrl: adminUser.photoURL || '',
            userRole: 'admin',
            details: `Fin de l’intervention en mode assistance sur le compte de ${active.targetName}`,
            module: 'system',
          },
          Timestamp
        )
      );
    }
  } catch (err) {
    console.error('[stopAssistanceSessionAction] Error:', err);
  }

  const cookieStore = await cookies();
  cookieStore.delete(ASSISTANCE_COOKIE_NAME);
  return { success: true };
}
