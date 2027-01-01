import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const require = createRequire(resolve(process.cwd(), 'package.json'));
require('dotenv').config({ path: resolve(process.cwd(), '.env.local'), override: true });

import { getFirebaseAdmin } from '../src/lib/firebase-admin';

const TARGET_COLLECTIONS = [
  'customers',
  'quotes',
  'sale_orders',
  'rental_orders',
  'estimation_new_orders',
  'estimation_new_customer_keys',
  'estimation_new_audit',
  'chats',
  'magic_links',
  'pendingVerifications',
] as const;

const CONDITIONAL_COLLECTIONS = [
  'user_professional_info',
  'accounting_events',
] as const;

function serializeFirestoreValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === 'function') return { __type: 'Timestamp', iso: val.toDate().toISOString() };
  if (val instanceof Date) return { __type: 'Date', iso: val.toISOString() };
  if (Array.isArray(val)) return val.map(serializeFirestoreValue);
  if (typeof val === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

function isCommercialNotification(
  data: Record<string, any>,
  targetIds: Set<string>
): boolean {
  const quoteId = typeof data.quoteId === 'string' ? data.quoteId : '';
  const orderId = typeof data.orderId === 'string' ? data.orderId : '';
  const estId = typeof data.estimationId === 'string' ? data.estimationId : '';
  const custId = typeof data.customerId === 'string' ? data.customerId : '';
  const type = String(data.type || data.event || '').toLowerCase();

  if (
    (quoteId && targetIds.has(quoteId)) ||
    (orderId && targetIds.has(orderId)) ||
    (estId && targetIds.has(estId)) ||
    (custId && targetIds.has(custId))
  ) {
    return true;
  }
  if (
    type.includes('quote') ||
    type.includes('order') ||
    type.includes('estimation') ||
    type.includes('payment') ||
    type.includes('paiement') ||
    type.includes('chat') ||
    type.includes('message') ||
    type.includes('rental') ||
    type.includes('delivery')
  ) {
    return true;
  }
  return false;
}

async function main() {
  const isExecute = process.argv.includes('--execute');
  const isConfirmed = process.argv.includes('--confirm-delete');
  const isPurgeAnon = process.argv.includes('--purge-anonymous-auth');

  if (isExecute && !isConfirmed) {
    console.error('Refus d’exécution : --execute requiert --confirm-delete.');
    process.exit(1);
  }

  const { adminDb, adminAuth } = getFirebaseAdmin();
  if (!adminDb || !adminAuth) {
    console.error('Firebase Admin SDK indisponible.');
    process.exit(1);
  }

  const backup: {
    createdAt: string;
    mode: 'dry-run' | 'execute';
    collections: Record<string, Array<{ id: string; data: Record<string, any>; subcollections?: Record<string, Array<{ id: string; data: Record<string, any> }>> }>>;
    conditionalDelete: Record<string, Array<{ id: string; reason: string; data: Record<string, any> }>>;
    conditionalPreservedOrAmbiguous: Record<string, Array<{ id: string; reason: string }>>;
    notifications: Array<{ id: string; data: Record<string, any> }>;
    authInventory: {
      total: number;
      protectedStaffUids: string[];
      anonymousCount: number;
      customerEmailMatchCount: number;
      otherNonStaffCount: number;
      protectedDetails: Array<{ uid: string; email?: string; reason: string }>;
      anonymousSample: Array<{ uid: string; creationTime: string }>;
      anonymousUids: string[];
      customerAuthCandidates: Array<{ uid: string; email?: string; disabled: boolean; providers: string[] }>;
      unclassifiedNonStaff: Array<{ uid: string; email?: string; providers: string[] }>;
    };
  } = {
    createdAt: new Date().toISOString(),
    mode: isExecute ? 'execute' : 'dry-run',
    collections: {},
    conditionalDelete: {},
    conditionalPreservedOrAmbiguous: {},
    notifications: [],
    authInventory: {
      total: 0,
      protectedStaffUids: [],
      anonymousCount: 0,
      customerEmailMatchCount: 0,
      otherNonStaffCount: 0,
      protectedDetails: [],
      anonymousSample: [],
      anonymousUids: [],
      customerAuthCandidates: [],
      unclassifiedNonStaff: [],
    },
  };

  const targetIds = new Set<string>();
  const customerEmails = new Set<string>();

  for (const colName of TARGET_COLLECTIONS) {
    const t0 = Date.now();
    console.log(`[dry-run] Reading ${colName}...`);
    const snap = await adminDb.collection(colName).get();
    console.log(`[dry-run] Read ${colName}: ${snap.size} docs in ${Date.now() - t0}ms`);
    const docs = snap.docs.map((d) => {
      targetIds.add(d.id);
      const rawData = d.data() || {};
      if (colName === 'customers' && typeof rawData.email === 'string' && rawData.email.trim()) {
        customerEmails.add(rawData.email.trim().toLowerCase());
      }
      return {
        id: d.id,
        data: serializeFirestoreValue(rawData),
      };
    });
    backup.collections[colName] = docs;
  }

  console.log('[dry-run] Reading chat messages subcollections...');
  for (const chatDoc of backup.collections['chats'] || []) {
    const subSnap = await adminDb.collection('chats').doc(chatDoc.id).collection('messages').get();
    if (!subSnap.empty) {
      chatDoc.subcollections = {
        messages: subSnap.docs.map((sd) => ({
          id: sd.id,
          data: serializeFirestoreValue(sd.data() || {}),
        })),
      };
    }
  }

  // Staff protection: users collection + custom claims
  const staffSnap = await adminDb.collection('users').get();
  const staffUidSet = new Set<string>();
  const staffEmailSet = new Set<string>();
  for (const d of staffSnap.docs) {
    staffUidSet.add(d.id);
    const email = typeof d.data()?.email === 'string' ? d.data().email.trim().toLowerCase() : '';
    if (email) staffEmailSet.add(email);
  }

  // Conditional collections: check ownership before marking for deletion
  const customerIdSet = new Set((backup.collections['customers'] || []).map((d) => d.id));
  for (const colName of CONDITIONAL_COLLECTIONS) {
    console.log(`[dry-run] Checking ownership in ${colName}...`);
    const snap = await adminDb.collection(colName).get();
    const toDelete: Array<{ id: string; reason: string; data: Record<string, any> }> = [];
    const isolated: Array<{ id: string; reason: string }> = [];

    for (const d of snap.docs) {
      const data = d.data() || {};
      const ownerUid = String(data.userId || data.uid || d.id || '');
      const ownerCustomerId = String(data.customerId || '');
      const refOrderId = String(data.orderId || data.quoteId || data.estimationId || '');

      if (staffUidSet.has(ownerUid) || staffUidSet.has(d.id)) {
        isolated.push({ id: d.id, reason: 'protected_staff_uid' });
        continue;
      }
      if (
        (ownerCustomerId && customerIdSet.has(ownerCustomerId)) ||
        customerIdSet.has(d.id) ||
        (refOrderId && targetIds.has(refOrderId))
      ) {
        toDelete.push({
          id: d.id,
          reason: ownerCustomerId || customerIdSet.has(d.id) ? 'linked_customer' : 'linked_order_or_quote',
          data: serializeFirestoreValue(data),
        });
      } else {
        isolated.push({ id: d.id, reason: 'ambiguous_owner_or_unlinked' });
      }
    }
    backup.conditionalDelete[colName] = toDelete;
    backup.conditionalPreservedOrAmbiguous[colName] = isolated;
  }

  // Notifications: filter strictly commercial/estimation ones
  const notifSnap = await adminDb.collection('notifications').get();
  for (const d of notifSnap.docs) {
    const data = d.data() || {};
    if (isCommercialNotification(data, targetIds)) {
      backup.notifications.push({
        id: d.id,
        data: serializeFirestoreValue(data),
      });
    }
  }

  // List all Firebase Auth users
  let nextPageToken: string | undefined;
  const allAuthUsers: any[] = [];
  do {
    const res = await adminAuth.listUsers(1000, nextPageToken);
    allAuthUsers.push(...res.users);
    nextPageToken = res.pageToken;
  } while (nextPageToken);

  backup.authInventory.total = allAuthUsers.length;
  for (const u of allAuthUsers) {
    const email = (u.email || '').trim().toLowerCase();
    const providers = (u.providerData || []).map((p: any) => String(p.providerId || ''));
    const hasStaffClaim = Boolean(
      u.customClaims &&
        (u.customClaims.admin ||
          u.customClaims.role === 'admin' ||
          u.customClaims.role === 'commercial' ||
          u.customClaims.role === 'fournisseur' ||
          u.customClaims.role === 'transitaire')
    );

    if (staffUidSet.has(u.uid) || (email && staffEmailSet.has(email)) || hasStaffClaim) {
      backup.authInventory.protectedStaffUids.push(u.uid);
      backup.authInventory.protectedDetails.push({
        uid: u.uid,
        email: u.email,
        reason: staffUidSet.has(u.uid)
          ? 'users_collection_uid'
          : hasStaffClaim
            ? 'custom_claims'
            : 'staff_email_match',
      });
      continue;
    }

    if (providers.length === 0 && !u.email) {
      backup.authInventory.anonymousCount += 1;
      backup.authInventory.anonymousUids.push(u.uid);
      if (backup.authInventory.anonymousSample.length < 10) {
        backup.authInventory.anonymousSample.push({
          uid: u.uid,
          creationTime: u.metadata?.creationTime || '',
        });
      }
      continue;
    }

    if (email && customerEmails.has(email)) {
      backup.authInventory.customerEmailMatchCount += 1;
      backup.authInventory.customerAuthCandidates.push({
        uid: u.uid,
        email: u.email,
        disabled: Boolean(u.disabled),
        providers,
      });
      continue;
    }

    backup.authInventory.otherNonStaffCount += 1;
    backup.authInventory.unclassifiedNonStaff.push({
      uid: u.uid,
      email: u.email,
      providers,
    });
  }

  const backupDir = resolve(process.cwd(), 'backups');
  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = resolve(backupDir, `cleanup-backup-${stamp}.json`);
  writeFileSync(backupPath, JSON.stringify(backup, null, 2), 'utf8');

  console.log('=== DRY-RUN CLEANUP INVENTORY & BACKUP ===');
  console.log('BACKUP_FILE:', backupPath);
  for (const [col, list] of Object.entries(backup.collections)) {
    const subCount = list.reduce(
      (sum, item) =>
        sum +
        Object.values(item.subcollections || {}).reduce((s, arr) => s + arr.length, 0),
      0
    );
    console.log(
      `  ${col}: ${list.length} docs${subCount > 0 ? ` (+ ${subCount} subcollection docs)` : ''}`
    );
  }
  console.log(`  notifications (commercial/estimation only): ${backup.notifications.length} / ${notifSnap.size} total`);
  for (const colName of CONDITIONAL_COLLECTIONS) {
    const del = backup.conditionalDelete[colName] || [];
    const iso = backup.conditionalPreservedOrAmbiguous[colName] || [];
    console.log(
      `  ${colName}: ${del.length} to_delete, ${iso.length} preserved_or_ambiguous (${iso.map((x) => `${x.id}:${x.reason}`).join(', ')})`
    );
  }
  console.log('AUTH_SUMMARY:', {
    total: backup.authInventory.total,
    protectedStaff: backup.authInventory.protectedDetails.length,
    anonymous: backup.authInventory.anonymousCount,
    customerEmailMatch: backup.authInventory.customerEmailMatchCount,
    otherNonStaff: backup.authInventory.otherNonStaffCount,
    unclassifiedNonStaff: backup.authInventory.unclassifiedNonStaff,
  });

  if (!isExecute) {
    console.log('DRY_RUN_COMPLETE — aucune suppression effectuée.');
    process.exit(0);
  }

  console.log('\n=== EXECUTING TARGETED CLEANUP ===');
  const deleteRefs = async (refs: FirebaseFirestore.DocumentReference[]) => {
    for (let i = 0; i < refs.length; i += 400) {
      const batch = adminDb.batch();
      const slice = refs.slice(i, i + 400);
      slice.forEach((r) => batch.delete(r));
      await batch.commit();
    }
  };

  // 1. Delete chat messages subcollections first
  const chatMsgRefs: FirebaseFirestore.DocumentReference[] = [];
  for (const chatDoc of backup.collections['chats'] || []) {
    const msgs = chatDoc.subcollections?.messages || [];
    for (const m of msgs) {
      chatMsgRefs.push(adminDb.collection('chats').doc(chatDoc.id).collection('messages').doc(m.id));
    }
  }
  if (chatMsgRefs.length > 0) {
    await deleteRefs(chatMsgRefs);
    console.log(`Deleted ${chatMsgRefs.length} chat message docs.`);
  }

  // 2. Delete target collections
  for (const colName of TARGET_COLLECTIONS) {
    const docs = backup.collections[colName] || [];
    if (docs.length === 0) continue;
    const refs = docs.map((d) => adminDb.collection(colName).doc(d.id));
    await deleteRefs(refs);
    console.log(`Deleted ${refs.length} docs from ${colName}.`);
  }

  // 3. Delete strictly linked conditional docs (user_professional_info: 3, accounting_events: 0)
  for (const colName of CONDITIONAL_COLLECTIONS) {
    const docs = backup.conditionalDelete[colName] || [];
    if (docs.length === 0) continue;
    const refs = docs.map((d) => adminDb.collection(colName).doc(d.id));
    await deleteRefs(refs);
    console.log(`Deleted ${refs.length} linked docs from ${colName}.`);
  }

  // 4. Delete commercial/estimation notifications only
  if (backup.notifications.length > 0) {
    const notifRefs = backup.notifications.map((n) => adminDb.collection('notifications').doc(n.id));
    await deleteRefs(notifRefs);
    console.log(`Deleted ${notifRefs.length} commercial/estimation notifications.`);
  }

  // 4b. Purge anonymous Firebase Auth sessions ONLY when explicitly requested
  if (isPurgeAnon && backup.authInventory.anonymousUids.length > 0) {
    const protectedSet = new Set(backup.authInventory.protectedStaffUids);
    const anonToDelete = backup.authInventory.anonymousUids.filter((uid) => !protectedSet.has(uid));
    let deletedAuth = 0;
    for (let i = 0; i < anonToDelete.length; i += 100) {
      const slice = anonToDelete.slice(i, i + 100);
      const res = await adminAuth.deleteUsers(slice);
      deletedAuth += res.successCount;
      if (res.failureCount > 0) {
        console.warn('Auth delete failures:', res.errors);
      }
    }
    console.log(`Deleted ${deletedAuth} anonymous Firebase Auth sessions.`);
  }

  // 5. Post-cleanup verification inventory
  console.log('\n=== POST-CLEANUP VERIFICATION ===');
  for (const colName of [...TARGET_COLLECTIONS, ...CONDITIONAL_COLLECTIONS, 'notifications', 'users', 'roles', 'products', 'settings']) {
    const cSnap = await adminDb.collection(colName).count().get();
    console.log(`  ${colName}: ${cSnap.data().count} docs remaining`);
  }
  let postAuthTotal = 0;
  let postStaffPresent = 0;
  const protectedSetAfter = new Set(backup.authInventory.protectedStaffUids);
  let postPageToken: string | undefined;
  do {
    const res = await adminAuth.listUsers(1000, postPageToken);
    postAuthTotal += res.users.length;
    for (const u of res.users) {
      if (protectedSetAfter.has(u.uid)) postStaffPresent += 1;
    }
    postPageToken = res.pageToken;
  } while (postPageToken);
  console.log(`  Firebase Auth total remaining: ${postAuthTotal} (protected staff verified: ${postStaffPresent}/${protectedSetAfter.size})`);
  console.log('TARGETED_CLEANUP_COMPLETE');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
