import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {
  DEFAULT_WAREHOUSE_ADDRESS,
  SHAREABLE_SECTIONS,
  clonePermissions,
  createDefaultSharePermissionsConfig,
  createEmptyPermissions,
  getEnabledSectionLabels,
  isTransmittedOrderStatus,
  type DefaultSharePermissionsConfig,
  type DeliveryDestination,
  type OrderSharePermissions,
  type RecipientPermissions,
  type RecipientRole,
  type ServerAuditAction,
  type ServerAuditChange,
  type ServerAuditRecord,
} from '../src/shared/permissions.ts';
import {getForwarderById} from '../src/shared/forwarders.ts';
import {
  DOSSIER_GROUP_META,
  PAYMENT_GROUP_META,
  canEditPendingOrderStatuses,
  deriveDossierGroupStatuses,
  derivePaymentGroupStatus,
  hasEncaisseDeposit,
  isPaymentRollback,
  isValidDossierGroupStatus,
  isValidPaymentGroupStatus,
  type DossierGroupStatus,
  type PaymentGroupStatus,
  type TransferRequestInfo,
} from '../src/shared/pendingStatuses.ts';
import {
  computeReminderAtIso,
  getCallOutcomeLabel,
  type CallCorrectionNote,
  type CallLogEntry,
  type CallOutcome,
} from '../src/shared/calls.ts';
import {
  DEFAULT_MARGIN_RISK_SETTINGS,
  normalizeMarginRiskSettings,
  type MarginRiskArea,
  type MarginRiskLevel,
  type MarginRiskSettings,
} from '../src/shared/margins.ts';
import {
  DEFAULT_TRACKING_PRESETS,
  HOLD_DURATION_HOURS,
  findRentalConflict,
  parseRentalDateTimeMs,
  type RentalOverlapCandidate,
} from '../src/shared/logistics.ts';
import {
  canTransitionToOrderStatus,
  computeSupplierHistoricalDelayStats,
  evaluateSupplierDelayCheck,
  findDuplicateBankReference,
  findDuplicateTrackingNumber,
  hasConfirmedPaymentHistory,
  isConfirmedPaymentEnoughToProcess,
  isOrderVisibleToCommercial,
  isPendingOrDraftStatus,
  isPostPendingOrderStatus,
  type BankRefOrderLike,
  type SupplierDelayOrderLike,
  type TrackingOrderLike,
} from '../src/shared/orderRules.ts';
import {
  DEFAULT_ARRIVAL_ISSUE_SOLUTIONS,
  DELIVERY_CODE_MAX_ATTEMPTS,
  buildArrivalIssueClientMessage,
  formatChannelListFr,
  getEnabledArrivalIssueSolutions,
  normalizeDeliveryCodeInput,
  resolveCustomerActiveChannels,
  validateDeliverAnywayInput,
  type ActiveNotificationChannel,
  type ArrivalIssueSolutionSettings,
} from '../src/shared/warehouseRules.ts';
import {
  DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
  normalizePartnerLanguage,
  type PartnerLanguageCode,
} from '../src/shared/partnerI18n.ts';
import {
  createDefaultEmailTemplates,
  normalizeEmailTemplatesConfig,
  type EmailTemplatesConfig,
} from '../src/shared/emailTemplates.ts';
import {
  createDefaultChecklistTemplates,
  normalizeChecklistTemplates,
  type ChecklistTemplatesConfig,
} from '../src/shared/checklist.ts';
import {
  MAX_PAYMENT_PROOF_BYTES,
  extractDataUrlByteSize,
  isValidProofDataUrl,
  sanitizeProofFileName,
  type PaymentProofAttachment,
} from '../src/shared/paymentProof.ts';
import type {SessionPayload} from './sessionAuth.ts';

type AnyRecord = Record<string, unknown>;

interface OrderRow {
  id: string;
  order_number: string | null;
  estimation_number: string | null;
  status: string;
  mode: string;
  supplier_id: string | null;
  forwarder_id: string | null;
  customer_id: string | null;
  delivery_destination: string;
  transmitted_at: string | null;
  picked_up_at: string | null;
  picked_up_by: string | null;
  delivered_at: string | null;
  delivered_by: string | null;
  data_json: string;
  updated_at: string;
}

interface PermissionRow {
  order_id: string;
  recipient_role: string;
  recipient_id: string;
  permissions_json: string;
  updated_at: string;
  updated_by: string;
}

interface AuditRow {
  id: string;
  timestamp: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  actor_role_label: string;
  action: string;
  action_label: string;
  order_id: string;
  order_number: string;
  estimation_number: string;
  recipient_role: string | null;
  recipient_id: string | null;
  details: string | null;
  changes_json: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'pixiatech.db');
if (!DB_PATH.startsWith(`${DATA_DIR}${path.sep}`)) {
  throw new Error('Chemin de base de données invalide.');
}

let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DATA_DIR, {recursive: true});
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT,
      estimation_number TEXT,
      status TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'vente',
      supplier_id TEXT,
      forwarder_id TEXT,
      customer_id TEXT,
      delivery_destination TEXT NOT NULL DEFAULT 'warehouse',
      transmitted_at TEXT,
      picked_up_at TEXT,
      picked_up_by TEXT,
      delivered_at TEXT,
      delivered_by TEXT,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_permissions (
      order_id TEXT NOT NULL,
      recipient_role TEXT NOT NULL CHECK(recipient_role IN ('supplier', 'forwarder')),
      recipient_id TEXT NOT NULL DEFAULT '',
      permissions_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      PRIMARY KEY (order_id, recipient_role),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS access_audit_log (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_role_label TEXT NOT NULL,
      action TEXT NOT NULL,
      action_label TEXT NOT NULL,
      order_id TEXT NOT NULL DEFAULT '',
      order_number TEXT NOT NULL DEFAULT '',
      estimation_number TEXT NOT NULL DEFAULT '',
      recipient_role TEXT,
      recipient_id TEXT,
      details TEXT,
      changes_json TEXT
    );

    CREATE TABLE IF NOT EXISTS customer_calls (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      order_number TEXT,
      estimation_number TEXT NOT NULL DEFAULT '',
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL,
      other_label TEXT,
      callback_at TEXT,
      reminder_enabled INTEGER NOT NULL DEFAULT 0,
      reminder_minutes_before INTEGER,
      reminder_at TEXT,
      note TEXT,
      caller_id TEXT NOT NULL,
      caller_name TEXT NOT NULL,
      caller_role TEXT NOT NULL,
      caller_role_label TEXT NOT NULL,
      caller_initials TEXT NOT NULL,
      caller_avatar_url TEXT,
      called_at TEXT NOT NULL,
      corrections_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS user_devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      token TEXT NOT NULL,
      platform TEXT NOT NULL,
      browser TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      email TEXT,
      name TEXT,
      company TEXT,
      access_status TEXT NOT NULL DEFAULT 'provisional',
      provisional_token TEXT,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_supplier ON orders(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_orders_forwarder ON orders(forwarder_id);
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON access_audit_log(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_order ON access_audit_log(order_id);
    CREATE INDEX IF NOT EXISTS idx_calls_customer ON customer_calls(customer_id, called_at DESC);
    CREATE INDEX IF NOT EXISTS idx_calls_order ON customer_calls(order_id, called_at DESC);
    CREATE INDEX IF NOT EXISTS idx_calls_called_at ON customer_calls(called_at DESC);
    CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);

    CREATE TABLE IF NOT EXISTS client_auth_credentials (
      customer_id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS client_magic_links (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_client_magic_links_email ON client_magic_links(email);
    CREATE INDEX IF NOT EXISTS idx_client_magic_links_expires ON client_magic_links(expires_at);

    CREATE TABLE IF NOT EXISTS delivery_confirmation_codes (
      order_id TEXT PRIMARY KEY,
      code_salt TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      locked INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      verification_method TEXT,
      sent_at TEXT NOT NULL,
      sent_channels_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  repairUnpaidConvertedOrders(db);
  seedRentalAlertDemoOrders(db);
  dbInstance = db;
  return db;
}

function localOffsetYmd(offsetDays: number): string {
  const now = new Date();
  const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, 12, 0, 0, 0);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function seedRentalAlertDemoOrders(db: DatabaseSync): void {
  const flag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'rental_alert_demo_v1'")
    .get() as {value: string} | undefined;
  if (flag?.value === '1') return;

  const templateRow = db
    .prepare("SELECT * FROM orders WHERE id = 'est-loc-202'")
    .get() as OrderRow | undefined;
  if (!templateRow) {
    db.prepare(
      "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('rental_alert_demo_v1', '1')",
    ).run();
    return;
  }

  const template = parseJsonSafe<AnyRecord>(templateRow.data_json, {id: 'est-loc-202'});
  const nowIso = new Date().toISOString();

  const specs = [
    {
      id: 'est-loc-205',
      number: 'LOC-2026-0205',
      orderNumber: 'CMD-LOC-0205',
      customerId: 'cus-brasserie',
      assignedSalesName: 'Camille Laurent',
      startDate: localOffsetYmd(-4),
      startTime: '09:00',
      endDate: localOffsetYmd(-1),
      endTime: '18:00',
      eventLocation: 'Place Graslin, Nantes',
      clientNotes: 'Terrasse événementielle — reprise matériel à confirmer.',
      internalNotes: 'Fin de location dépassée : contacter le site pour organiser le retour.',
      clientFallback: {
        name: 'Julien Faure',
        company: 'Brasserie Centrale',
        phone: '+33 2 40 71 63 28',
        email: 'direction@brasserie-centrale.fr',
        emailVerified: true,
        address: '12 place Graslin, 44000 Nantes',
      },
    },
    {
      id: 'est-loc-206',
      number: 'LOC-2026-0206',
      orderNumber: 'CMD-LOC-0206',
      customerId: 'cus-lumiere',
      assignedSalesName: 'Thomas Mercier',
      startDate: localOffsetYmd(-2),
      startTime: '08:30',
      endDate: localOffsetYmd(0),
      endTime: '22:00',
      eventLocation: 'Palais Brongniart, Paris',
      clientNotes: 'Conférence presse — démontage prévu en soirée.',
      internalNotes: 'Suivi assuré par Thomas Mercier.',
      clientFallback: {
        name: 'Jean Dupont',
        company: 'Atelier Lumière',
        phone: '+33 6 42 18 75 90',
        email: 'j.dupont@atelier-lumiere.fr',
        emailVerified: true,
        address: '28 rue de Rivoli, 75004 Paris',
      },
    },
  ];

  const existsStmt = db.prepare('SELECT id FROM orders WHERE id = ?');
  const insertStmt = db.prepare(`
    INSERT INTO orders (
      id, order_number, estimation_number, status, mode,
      supplier_id, forwarder_id, customer_id, delivery_destination,
      transmitted_at, picked_up_at, picked_up_by, delivered_at, delivered_by,
      data_json, updated_at
    ) VALUES (?, ?, ?, 'loue', 'location', NULL, NULL, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?)
  `);

  for (const spec of specs) {
    if (existsStmt.get(spec.id)) continue;
    const customerRow = db
      .prepare('SELECT data_json FROM customers WHERE id = ?')
      .get(spec.customerId) as {data_json: string} | undefined;

    const parsedCustomer = customerRow
      ? parseJsonSafe<AnyRecord>(customerRow.data_json, {})
      : null;

    const client = parsedCustomer
      ? {
          name: String(parsedCustomer.name || spec.clientFallback.name),
          company: String(parsedCustomer.company || spec.clientFallback.company),
          phone: String(parsedCustomer.phone || spec.clientFallback.phone),
          email: String(parsedCustomer.email || spec.clientFallback.email),
          emailVerified:
            typeof parsedCustomer.emailVerified === 'boolean'
              ? parsedCustomer.emailVerified
              : spec.clientFallback.emailVerified,
          address: String(
            parsedCustomer.shippingAddress ||
              parsedCustomer.address ||
              spec.clientFallback.address,
          ),
        }
      : spec.clientFallback;

    const nextPayload: AnyRecord = {
      ...template,
      id: spec.id,
      number: spec.number,
      orderNumber: spec.orderNumber,
      customerId: spec.customerId,
      mode: 'location',
      status: 'loue',
      assignedSalesName: spec.assignedSalesName,
      client,
      clientNotes: spec.clientNotes,
      internalNotes: spec.internalNotes,
      rentalExtensions: [],
      rentalPeriod: {
        startDate: spec.startDate,
        startTime: spec.startTime,
        endDate: spec.endDate,
        endTime: spec.endTime,
        eventLocation: spec.eventLocation,
      },
      rentalInspection: {
        preStatus: 'pret',
        preCheckedBy: spec.assignedSalesName,
        preReadyAt: nowIso,
        postStatus: 'en_attente',
      },
      history: [
        {
          id: `h-${spec.id}-1`,
          timestamp: nowIso,
          author: {
            id: spec.assignedSalesName === 'Thomas Mercier' ? 'sales-thomas' : 'admin-camille',
            name: spec.assignedSalesName,
            role: spec.assignedSalesName === 'Thomas Mercier' ? 'commercial' : 'admin',
            roleLabel: spec.assignedSalesName === 'Thomas Mercier' ? 'Commercial' : 'Administrateur',
            phone: '',
            email: '',
            initials: spec.assignedSalesName === 'Thomas Mercier' ? 'TM' : 'CL',
          },
          action: 'location_activee',
          actionLabel: 'Location activée (matériel sorti)',
          fromStatus: 'traite',
          toStatus: 'loue',
        },
      ],
      updatedAt: nowIso,
    };

    insertStmt.run(
      spec.id,
      spec.orderNumber,
      spec.number,
      spec.customerId,
      templateRow.delivery_destination || 'warehouse',
      JSON.stringify(nextPayload),
      nowIso,
    );
  }

  db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('rental_alert_demo_v1', '1')",
  ).run();
}

/**
 * Idempotent startup repair: any non-trash record sitting in a post-pending order status
 * without confirmed payment (full or required deposit, and no historical confirmed payment)
 * is reverted to `en_attente` with its CMD orderNumber stripped.
 * Historically paid orders that were later refunded (e.g. CMD-2026-0171) are preserved.
 */
function repairUnpaidConvertedOrders(db: DatabaseSync): void {
  const rows = db
    .prepare('SELECT id, order_number, status, data_json FROM orders')
    .all() as unknown as Array<{
    id: string;
    order_number: string | null;
    status: string;
    data_json: string;
  }>;

  const updateStmt = db.prepare(
    'UPDATE orders SET order_number = ?, status = ?, data_json = ? WHERE id = ?',
  );

  for (const row of rows) {
    if (row.status === 'corbeille') continue;
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const qualifiesAsOrder =
      canTransitionToOrderStatus(parsed, row.status) ||
      isConfirmedPaymentEnoughToProcess(parsed) ||
      hasConfirmedPaymentHistory(parsed);

    const needsRevertStatus = isPostPendingOrderStatus(row.status) && !qualifiesAsOrder;
    const hasPrematureOrderNumber =
      (row.order_number !== null || Boolean(strOrNull(parsed.orderNumber))) &&
      (needsRevertStatus || (isPendingOrDraftStatus(row.status) && !qualifiesAsOrder));

    if (!needsRevertStatus && !hasPrematureOrderNumber) continue;

    const nextStatus = needsRevertStatus ? 'en_attente' : row.status;
    parsed.status = nextStatus;
    delete parsed.orderNumber;
    delete parsed.orderCreatedAt;

    if (needsRevertStatus && Array.isArray(parsed.history)) {
      parsed.history = (parsed.history as AnyRecord[])
        .filter((entry) => {
          if (!entry || typeof entry !== 'object') return false;
          if (entry.action === 'validation' && entry.toStatus === 'traite') return false;
          return true;
        })
        .map((entry) => {
          const nextEntry = {...entry};
          if (typeof nextEntry.fromStatus === 'string' && isPostPendingOrderStatus(nextEntry.fromStatus)) {
            nextEntry.fromStatus = 'en_attente';
          }
          if (typeof nextEntry.toStatus === 'string' && isPostPendingOrderStatus(nextEntry.toStatus)) {
            nextEntry.toStatus = 'en_attente';
          }
          return nextEntry;
        });
    }

    updateStmt.run(null, nextStatus, JSON.stringify(parsed), row.id);
  }
}

function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted.
    }
    throw err;
  }
}

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toDestination(value: unknown, directDelivery?: unknown): DeliveryDestination {
  if (value === 'client') return 'client';
  if (value === 'warehouse') return 'warehouse';
  return directDelivery === true ? 'client' : 'warehouse';
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function parseIsoMs(value: unknown): number {
  if (typeof value !== 'string' || !value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function buildOrderPermissions(
  db: DatabaseSync,
  orderId: string,
  destination: DeliveryDestination,
  isException = false,
): OrderSharePermissions {
  const rows = db
    .prepare(
      'SELECT order_id, recipient_role, recipient_id, permissions_json, updated_at, updated_by FROM order_permissions WHERE order_id = ?',
    )
    .all(orderId) as unknown as PermissionRow[];

  let supplier = createEmptyPermissions();
  let forwarder = createEmptyPermissions();
  let hasSupplierRow = false;
  let hasForwarderRow = false;
  let latestUpdatedAt: string | undefined;
  let latestUpdatedBy: string | undefined;

  for (const row of rows) {
    const parsed = clonePermissions(
      parseJsonSafe<Partial<RecipientPermissions>>(row.permissions_json, {}),
    );
    if (row.recipient_role === 'supplier') {
      supplier = parsed;
      hasSupplierRow = true;
    }
    if (row.recipient_role === 'forwarder') {
      forwarder = parsed;
      hasForwarderRow = true;
    }
    if (!latestUpdatedAt || row.updated_at > latestUpdatedAt) {
      latestUpdatedAt = row.updated_at;
      latestUpdatedBy = row.updated_by;
    }
  }

  // Part F #1: When applyToAll is enabled globally in Settings -> Permissions,
  // all non-exception orders inherit the saved global permissions instead of
  // stale per-order rows or defaulting to all-false.
  if (!isException) {
    const metaRow = db
      .prepare('SELECT value FROM app_meta WHERE key = ?')
      .get('defaultSharePermissions') as {value?: string} | undefined;
    if (metaRow?.value) {
      const defaults = parseJsonSafe<Partial<DefaultSharePermissionsConfig>>(metaRow.value, {});
      if (defaults.applyToAll === true) {
        supplier = clonePermissions(defaults.supplier);
        forwarder = clonePermissions(defaults.forwarder);
        if (typeof defaults.updatedAt === 'string') {
          latestUpdatedAt = defaults.updatedAt;
          latestUpdatedBy = typeof defaults.updatedBy === 'string' ? defaults.updatedBy : undefined;
        }
      }
    }
  }

  return {
    supplier,
    forwarder,
    destination,
    updatedAt: latestUpdatedAt,
    updatedBy: latestUpdatedBy,
  };
}

export function computeSupplierDelayStatsFromDb(
  db: DatabaseSync,
  orderId: string,
  supplierId: string | null | undefined,
  orderData: AnyRecord,
): {avgDays: number; sampleCount: number; matchedRef: string} | null {
  if (!supplierId) return null;
  const products = Array.isArray(orderData.products)
    ? (orderData.products as Array<{reference?: string}>)
    : [];
  const refs = products.map((p) => p?.reference).filter((r): r is string => typeof r === 'string');
  if (refs.length === 0) return null;
  const rows = db
    .prepare('SELECT id, supplier_id, data_json FROM orders WHERE supplier_id = ? AND id != ?')
    .all(supplierId, orderId) as unknown as Array<{
    id: string;
    supplier_id: string | null;
    data_json: string;
  }>;
  const candidates: SupplierDelayOrderLike[] = rows.map((r) => {
    const d = parseJsonSafe<AnyRecord>(r.data_json, {});
    return {
      id: r.id,
      supplierId: r.supplier_id,
      supplierExpectedDays:
        typeof d.supplierExpectedDays === 'number' ? d.supplierExpectedDays : null,
      products: Array.isArray(d.products)
        ? (d.products as Array<{reference?: string}>)
        : [],
    };
  });
  return computeSupplierHistoricalDelayStats(orderId, supplierId, refs, candidates);
}

export function enrichSupplierDelayMetadata(order: AnyRecord): AnyRecord {
  const db = getDb();
  const orderId = strOrNull(order.id);
  const supplierId = strOrNull(order.supplierId);
  const leadTime =
    order.leadTime && typeof order.leadTime === 'object' ? (order.leadTime as AnyRecord) : null;
  const plannedDays =
    typeof leadTime?.supplierLeadDays === 'number' &&
    Number.isFinite(leadTime.supplierLeadDays) &&
    leadTime.supplierLeadDays > 0
      ? Math.round(leadTime.supplierLeadDays)
      : 10;
  const stats =
    orderId && supplierId
      ? computeSupplierDelayStatsFromDb(db, orderId, supplierId, order)
      : null;
  return {
    ...order,
    supplierPlannedLeadDays: plannedDays,
    ...(stats
      ? {
          supplierHistoryAvgDays: stats.avgDays,
          supplierHistorySampleCount: stats.sampleCount,
        }
      : {}),
  };
}

function hydrateFullOrder(db: DatabaseSync, row: OrderRow): {
  order: AnyRecord;
  permissions: OrderSharePermissions;
} {
  const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
  const destination = toDestination(row.delivery_destination, parsed.directDelivery);
  const isException = parsed.sharePermissionsException === true;
  const permissions = buildOrderPermissions(db, row.id, destination, isException);
  if (isException) {
    permissions.isException = true;
  }

  const hydrated: AnyRecord = {
    ...parsed,
    id: row.id,
    status: row.status,
    mode: row.mode,
    deliveryDestination: destination,
    directDelivery: destination === 'client',
    sharePermissions: permissions,
    ...(row.order_number ? {orderNumber: row.order_number} : {}),
    ...(row.supplier_id ? {supplierId: row.supplier_id} : {}),
    ...(row.forwarder_id ? {forwarderId: row.forwarder_id} : {}),
    ...(row.transmitted_at ? {transmittedAt: row.transmitted_at} : {}),
    ...(row.picked_up_at ? {pickedUpAt: row.picked_up_at} : {}),
    ...(row.picked_up_by ? {pickedUpBy: row.picked_up_by} : {}),
    ...(row.delivered_at ? {deliveredAt: row.delivered_at} : {}),
    ...(row.delivered_by ? {deliveredBy: row.delivered_by} : {}),
  };

  if (!row.forwarder_id) delete hydrated.forwarderId;
  if (!row.supplier_id) delete hydrated.supplierId;
  delete hydrated.redacted;
  delete hydrated.grantedSections;
  delete hydrated.visibleDeliveryAddress;
  delete hydrated.visibleDeliveryLabel;
  delete hydrated.purchaseTotalHT;

  return {order: hydrated, permissions};
}

export function getWarehouseAddress(): string {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get('warehouseAddress') as {value?: string} | undefined;
  return row?.value && row.value.trim().length > 0 ? row.value.trim() : DEFAULT_WAREHOUSE_ADDRESS;
}

export function setWarehouseAddress(address: string): void {
  const trimmed = address.trim();
  if (!trimmed) return;
  const db = getDb();
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run('warehouseAddress', trimmed.slice(0, 300));
}

const DEFAULT_SHARE_PERMS_META_KEY = 'defaultSharePermissions';

export function getDefaultSharePermissions(): DefaultSharePermissionsConfig {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(DEFAULT_SHARE_PERMS_META_KEY) as {value?: string} | undefined;
  if (!row?.value) {
    return createDefaultSharePermissionsConfig();
  }
  const parsed = parseJsonSafe<Partial<DefaultSharePermissionsConfig>>(row.value, {});
  return {
    applyToAll: parsed.applyToAll === true,
    supplier: clonePermissions(parsed.supplier),
    forwarder: clonePermissions(parsed.forwarder),
    ...(typeof parsed.updatedAt === 'string' ? {updatedAt: parsed.updatedAt} : {}),
    ...(typeof parsed.updatedBy === 'string' ? {updatedBy: parsed.updatedBy} : {}),
  };
}

export function setDefaultSharePermissions(
  config: {
    applyToAll: boolean;
    supplier: RecipientPermissions;
    forwarder: RecipientPermissions;
  },
  session: SessionPayload,
  nowIso: string,
): DefaultSharePermissionsConfig {
  const db = getDb();
  const prev = getDefaultSharePermissions();
  const saved: DefaultSharePermissionsConfig = {
    applyToAll: config.applyToAll === true,
    supplier: clonePermissions(config.supplier),
    forwarder: clonePermissions(config.forwarder),
    updatedAt: nowIso,
    updatedBy: session.actorName,
  };
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(DEFAULT_SHARE_PERMS_META_KEY, JSON.stringify(saved));

  // Keep non-exception per-order rows synchronized when global defaults are applied to all orders.
  if (saved.applyToAll) {
    const orderRows = db
      .prepare('SELECT id, data_json FROM orders')
      .all() as unknown as Array<{id: string; data_json: string}>;
    const delStmt = db.prepare('DELETE FROM order_permissions WHERE order_id = ?');
    for (const oRow of orderRows) {
      const data = parseJsonSafe<AnyRecord>(oRow.data_json, {});
      if (data.sharePermissionsException !== true) {
        delStmt.run(oRow.id);
      }
    }
  }

  const changes: ServerAuditChange[] = [
    ...(prev.applyToAll !== saved.applyToAll
      ? [
          {
            field: 'Appliquer à toutes les commandes',
            before: prev.applyToAll ? 'Activé' : 'Désactivé',
            after: saved.applyToAll ? 'Activé' : 'Désactivé',
          },
        ]
      : []),
    ...diffPermissions('Défaut Fournisseur', prev.supplier, saved.supplier),
    ...diffPermissions('Défaut Transitaire', prev.forwarder, saved.forwarder),
  ];

  const supLabels = getEnabledSectionLabels(saved.supplier);
  const fwdLabels = getEnabledSectionLabels(saved.forwarder);
  appendAuditLog({
    timestamp: nowIso,
    actorId: session.actorId,
    actorName: session.actorName,
    actorRole: session.role,
    actorRoleLabel: session.actorRoleLabel,
    action: 'update_permissions',
    actionLabel: 'Réglages par défaut des permissions mis à jour',
    orderId: '',
    orderNumber: '',
    estimationNumber: 'Global',
    details: `${saved.applyToAll ? 'Appliqué à toutes les nouvelles commandes' : 'Désactivé (choix par commande)'} · Fournisseur : ${supLabels.length > 0 ? supLabels.join(', ') : 'aucune'} · Transitaire : ${fwdLabels.length > 0 ? fwdLabels.join(', ') : 'aucune'}`,
    changes,
  });

  return saved;
}

export function appendAuditLog(input: {
  timestamp?: string;
  actorId: string;
  actorName: string;
  actorRole: SessionPayload['role'];
  actorRoleLabel: string;
  action: ServerAuditAction;
  actionLabel: string;
  orderId?: string;
  orderNumber?: string;
  estimationNumber?: string;
  recipientRole?: RecipientRole | null;
  recipientId?: string | null;
  details?: string;
  changes?: ServerAuditChange[];
}): ServerAuditRecord {
  const db = getDb();
  const id = `aud-srv-${crypto.randomUUID()}`;
  const timestamp = input.timestamp || new Date().toISOString();
  const changesJson =
    input.changes && input.changes.length > 0 ? JSON.stringify(input.changes) : null;

  db.prepare(`
    INSERT INTO access_audit_log (
      id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
      action, action_label, order_id, order_number, estimation_number,
      recipient_role, recipient_id, details, changes_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    timestamp,
    input.actorId,
    input.actorName,
    input.actorRole,
    input.actorRoleLabel,
    input.action,
    input.actionLabel,
    input.orderId || '',
    input.orderNumber || '',
    input.estimationNumber || '',
    input.recipientRole ?? null,
    input.recipientId ?? null,
    input.details ?? null,
    changesJson,
  );

  return {
    id,
    timestamp,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    actorRoleLabel: input.actorRoleLabel,
    action: input.action,
    actionLabel: input.actionLabel,
    orderId: input.orderId || '',
    orderNumber: input.orderNumber || '',
    estimationNumber: input.estimationNumber || '',
    recipientRole: input.recipientRole ?? null,
    recipientId: input.recipientId ?? null,
    details: input.details,
    changes: input.changes,
  };
}

export function listAuditLogs(limit = 300): ServerAuditRecord[] {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  const rows = db
    .prepare(
      `SELECT id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
              action, action_label, order_id, order_number, estimation_number,
              recipient_role, recipient_id, details, changes_json
       FROM access_audit_log
       ORDER BY timestamp DESC
       LIMIT ?`,
    )
    .all(safeLimit) as unknown as AuditRow[];

  return rows.map((row) => ({
    id: row.id,
    timestamp: row.timestamp,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorRole: row.actor_role as ServerAuditRecord['actorRole'],
    actorRoleLabel: row.actor_role_label,
    action: row.action as ServerAuditAction,
    actionLabel: row.action_label,
    orderId: row.order_id,
    orderNumber: row.order_number,
    estimationNumber: row.estimation_number,
    recipientRole: (row.recipient_role as RecipientRole | null) ?? null,
    recipientId: row.recipient_id ?? null,
    details: row.details ?? undefined,
    changes: row.changes_json
      ? parseJsonSafe<ServerAuditChange[]>(row.changes_json, [])
      : undefined,
  }));
}

export function listFullOrders(): Array<{order: AnyRecord; permissions: OrderSharePermissions}> {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM orders ORDER BY updated_at DESC')
    .all() as unknown as OrderRow[];
  return rows.map((row) => hydrateFullOrder(db, row));
}

export function getFullOrder(
  orderId: string,
): {order: AnyRecord; permissions: OrderSharePermissions} | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .get(orderId) as unknown as OrderRow | undefined;
  if (!row) return null;
  return hydrateFullOrder(db, row);
}

export function syncOrdersFromInternal(
  incomingOrders: AnyRecord[],
  options: {
    warehouseAddress?: string;
    fullReplace?: boolean;
    sessionRole?: string;
    sessionActorName?: string;
  },
): AnyRecord[] {
  if (typeof options.warehouseAddress === 'string' && options.warehouseAddress.trim()) {
    setWarehouseAddress(options.warehouseAddress);
  }
  const isCommercialSync = options.sessionRole === 'commercial';
  const commercialName = (options.sessionActorName ?? '').trim();

  return runInTransaction((db) => {
    const existingRows = db.prepare('SELECT * FROM orders').all() as unknown as OrderRow[];
    const existingById = new Map<string, OrderRow>(existingRows.map((r) => [r.id, r]));

    const upsertStmt = db.prepare(`
      INSERT INTO orders (
        id, order_number, estimation_number, status, mode,
        supplier_id, forwarder_id, customer_id, delivery_destination,
        transmitted_at, picked_up_at, picked_up_by, delivered_at, delivered_by,
        data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        order_number = excluded.order_number,
        estimation_number = excluded.estimation_number,
        status = excluded.status,
        mode = excluded.mode,
        supplier_id = excluded.supplier_id,
        forwarder_id = excluded.forwarder_id,
        customer_id = excluded.customer_id,
        delivery_destination = excluded.delivery_destination,
        transmitted_at = excluded.transmitted_at,
        picked_up_at = excluded.picked_up_at,
        picked_up_by = excluded.picked_up_by,
        delivered_at = excluded.delivered_at,
        delivered_by = excluded.delivered_by,
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `);

    const hasPermStmt = db.prepare(
      'SELECT COUNT(1) AS cnt FROM order_permissions WHERE order_id = ?',
    );
    const seenIds = new Set<string>();

    for (const raw of incomingOrders) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const id = strOrNull(raw.id);
      if (!id || id.length > 80) continue;
      if (raw.redacted === true) continue; // Never ingest a filtered external payload.
      seenIds.add(id);

      const existing = existingById.get(id);
      const existingData = existing ? parseJsonSafe<AnyRecord>(existing.data_json, {}) : null;

      // Security: a commercial can ONLY sync orders assigned to them (never overwrite others' or unassigned orders).
      if (isCommercialSync && existingData) {
        if (!isOrderVisibleToCommercial(existingData, commercialName)) {
          continue;
        }
      }

      const incomingUpdated =
        typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString();
      const existingUpdatedMs = existing ? parseIsoMs(existing.updated_at) : 0;
      const incomingUpdatedMs = parseIsoMs(incomingUpdated);

      // If the server copy was modified more recently (e.g. forwarder pickup/delivery or transmit),
      // keep server-authoritative order JSON so a stale client sync never clobbers it.
      if (existing && existingData && existingUpdatedMs > incomingUpdatedMs + 500) {
        continue;
      }

      const permCountRow = existing
        ? (hasPermStmt.get(id) as {cnt?: number} | undefined)
        : undefined;
      const hasServerPerms = (permCountRow?.cnt ?? 0) > 0;

      const cleanedCopy: AnyRecord = {...raw};
      delete cleanedCopy.sharePermissions;
      delete cleanedCopy.redacted;
      delete cleanedCopy.grantedSections;
      delete cleanedCopy.visibleDeliveryAddress;
      delete cleanedCopy.visibleDeliveryLabel;
      delete cleanedCopy.purchaseTotalHT;

      if (isCommercialSync) {
        cleanedCopy.assignedSalesName = existingData
          ? String(existingData.assignedSalesName ?? commercialName)
          : commercialName;
      }

      const status = strOrNull(cleanedCopy.status) || 'en_attente';
      const mode = strOrNull(cleanedCopy.mode) || 'vente';
      const destination = hasServerPerms
        ? toDestination(existing?.delivery_destination, cleanedCopy.directDelivery)
        : toDestination(cleanedCopy.deliveryDestination, cleanedCopy.directDelivery);

      const transmittedAt =
        strOrNull(cleanedCopy.transmittedAt) ??
        existing?.transmitted_at ??
        (isTransmittedOrderStatus(status)
          ? strOrNull(cleanedCopy.orderCreatedAt) ?? incomingUpdated
          : null);

      const supplierReadAt =
        strOrNull(existingData?.supplierReadAt) ?? strOrNull(cleanedCopy.supplierReadAt);
      const prevAssignedNorm = String(existingData?.assignedSalesName ?? '').trim().toLowerCase();
      const nextAssignedNorm = String(cleanedCopy.assignedSalesName ?? '').trim().toLowerCase();
      const assignedChanged = Boolean(existingData) && prevAssignedNorm !== nextAssignedNorm;
      const commercialReadAt = assignedChanged
        ? null
        : (strOrNull(existingData?.commercialReadAt) ?? strOrNull(cleanedCopy.commercialReadAt));
      const supplierReadyAt =
        strOrNull(existingData?.supplierReadyAt) ?? strOrNull(cleanedCopy.supplierReadyAt);
      const pickedUpAt = existing?.picked_up_at ?? strOrNull(cleanedCopy.pickedUpAt);
      const pickedUpBy = existing?.picked_up_by ?? strOrNull(cleanedCopy.pickedUpBy);
      const deliveredAt = existing?.delivered_at ?? strOrNull(cleanedCopy.deliveredAt);
      const deliveredBy = existing?.delivered_by ?? strOrNull(cleanedCopy.deliveredBy);
      const forwarderId =
        strOrNull(cleanedCopy.forwarderId) ??
        (hasServerPerms ? existing?.forwarder_id ?? null : null);

      // Preserve forwarder delivery/pickup status if already recorded on server.
      let effectiveStatus = status;
      if (deliveredAt && (status === 'fournisseur' || status === 'en_livraison')) {
        effectiveStatus = existing?.status || (destination === 'client' ? 'livraison_client' : 'livre');
      } else if (pickedUpAt && status === 'fournisseur') {
        effectiveStatus = existing?.status || 'en_livraison';
      }

      // Preserve server-side history so non-admin roles (who receive stripped history) never wipe it.
      const existingHistory = Array.isArray(existingData?.history) ? (existingData.history as AnyRecord[]) : [];
      const incomingHistory = Array.isArray(cleanedCopy.history) ? (cleanedCopy.history as AnyRecord[]) : [];
      if (existingHistory.length > 0) {
        const seenHistIds = new Set<string>();
        const mergedHistory: AnyRecord[] = [];
        for (const item of [...incomingHistory, ...existingHistory]) {
          if (!item || typeof item !== 'object') continue;
          const hid = strOrNull(item.id);
          if (hid) {
            if (seenHistIds.has(hid)) continue;
            seenHistIds.add(hid);
          }
          mergedHistory.push(item);
        }
        mergedHistory.sort((a, b) => parseIsoMs(b.timestamp) - parseIsoMs(a.timestamp));
        cleanedCopy.history = mergedHistory;
      }

      // Enforce server-side payment gate: never allow unpaid estimations to enter any post-pending order status.
      const qualifiesAsOrder = canTransitionToOrderStatus(cleanedCopy, effectiveStatus);
      if (isPostPendingOrderStatus(effectiveStatus) && !qualifiesAsOrder) {
        effectiveStatus =
          existing && isPendingOrDraftStatus(existing.status) ? existing.status : 'en_attente';
      }

      // Only preserve/expose a CMD orderNumber once payment is confirmed (or historically confirmed / test rental).
      const hasOrderHistory =
        qualifiesAsOrder ||
        isConfirmedPaymentEnoughToProcess(cleanedCopy) ||
        hasConfirmedPaymentHistory(cleanedCopy);
      let preservedOrderNumber = existing?.order_number || strOrNull(cleanedCopy.orderNumber);
      if (!hasOrderHistory && isPendingOrDraftStatus(effectiveStatus)) {
        preservedOrderNumber = null;
        delete cleanedCopy.orderNumber;
        delete cleanedCopy.orderCreatedAt;
      } else if (preservedOrderNumber) {
        cleanedCopy.orderNumber = preservedOrderNumber;
      }

      cleanedCopy.status = effectiveStatus;
      cleanedCopy.deliveryDestination = destination;
      cleanedCopy.directDelivery = destination === 'client';
      if (forwarderId) cleanedCopy.forwarderId = forwarderId;
      else delete cleanedCopy.forwarderId;
      if (transmittedAt) cleanedCopy.transmittedAt = transmittedAt;
      if (supplierReadAt) cleanedCopy.supplierReadAt = supplierReadAt;
      if (commercialReadAt) cleanedCopy.commercialReadAt = commercialReadAt;
      else delete cleanedCopy.commercialReadAt;
      if (supplierReadyAt) cleanedCopy.supplierReadyAt = supplierReadyAt;
      if (pickedUpAt) cleanedCopy.pickedUpAt = pickedUpAt;
      if (pickedUpBy) cleanedCopy.pickedUpBy = pickedUpBy;
      if (deliveredAt) cleanedCopy.deliveredAt = deliveredAt;
      if (deliveredBy) cleanedCopy.deliveredBy = deliveredBy;

      upsertStmt.run(
        id,
        preservedOrderNumber,
        strOrNull(cleanedCopy.number),
        effectiveStatus,
        mode,
        strOrNull(cleanedCopy.supplierId),
        forwarderId,
        strOrNull(cleanedCopy.customerId),
        destination,
        transmittedAt,
        pickedUpAt,
        pickedUpBy,
        deliveredAt,
        deliveredBy,
        JSON.stringify(cleanedCopy),
        incomingUpdated,
      );
    }

    if (options.fullReplace && !isCommercialSync) {
      const delStmt = db.prepare('DELETE FROM orders WHERE id = ?');
      for (const existing of existingRows) {
        if (!seenIds.has(existing.id)) {
          delStmt.run(existing.id);
        }
      }
    }

    const updatedRows = db
      .prepare('SELECT * FROM orders ORDER BY updated_at DESC')
      .all() as unknown as OrderRow[];
    const hydrated = updatedRows.map((row) => hydrateFullOrder(db, row).order);
    if (isCommercialSync) {
      return hydrated
        .filter((order) => isOrderVisibleToCommercial(order, commercialName))
        .map((order) => ({...order, history: []}));
    }
    return hydrated;
  });
}

export function markCommercialOrderRead(
  orderId: string,
  commercialName: string,
  nowIso: string = new Date().toISOString(),
): {order: AnyRecord | null; error?: string; statusCode?: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(orderId) as unknown as OrderRow | undefined;
    if (!row) {
      return {order: null, error: 'Commande introuvable.', statusCode: 404};
    }
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    if (!isOrderVisibleToCommercial(parsed, commercialName)) {
      return {order: null, error: 'Accès refusé à cette estimation.', statusCode: 403};
    }
    if (!strOrNull(parsed.commercialReadAt)) {
      const nextData: AnyRecord = {
        ...parsed,
        commercialReadAt: nowIso,
        updatedAt: nowIso,
      };
      db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(nextData),
        nowIso,
        row.id,
      );
      const updated = db
        .prepare('SELECT * FROM orders WHERE id = ?')
        .get(row.id) as unknown as OrderRow;
      return {order: {...hydrateFullOrder(db, updated).order, history: []}};
    }
    return {order: {...hydrateFullOrder(db, row).order, history: []}};
  });
}

function upsertRecipientPermissions(
  db: DatabaseSync,
  orderId: string,
  recipientRole: RecipientRole,
  recipientId: string,
  perms: RecipientPermissions,
  nowIso: string,
  actorName: string,
): void {
  db.prepare(`
    INSERT INTO order_permissions (
      order_id, recipient_role, recipient_id, permissions_json, updated_at, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(order_id, recipient_role) DO UPDATE SET
      recipient_id = excluded.recipient_id,
      permissions_json = excluded.permissions_json,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `).run(orderId, recipientRole, recipientId, JSON.stringify(clonePermissions(perms)), nowIso, actorName);
}

function diffPermissions(
  labelPrefix: string,
  before: RecipientPermissions,
  after: RecipientPermissions,
): ServerAuditChange[] {
  const changes: ServerAuditChange[] = [];
  for (const section of SHAREABLE_SECTIONS) {
    const prev = Boolean(before[section.key]);
    const next = Boolean(after[section.key]);
    if (prev !== next) {
      changes.push({
        field: `${labelPrefix} · ${section.shortLabel}`,
        before: prev ? 'Autorisé' : 'Masqué',
        after: next ? 'Autorisé' : 'Masqué',
      });
    }
  }
  return changes;
}

function generateOrderNumber(estimationNumber: string, existingOrderNumber?: string | null): string {
  if (existingOrderNumber && existingOrderNumber.trim()) return existingOrderNumber.trim();
  const suffix = estimationNumber.replace(/^EST-?/i, '').trim() || String(Date.now()).slice(-6);
  return `CMD-${suffix}`;
}

export function transmitOrderInDb(input: {
  orderId: string;
  sendToSupplier: boolean;
  supplierId: string | null;
  supplierName?: string;
  sendToForwarder: boolean;
  forwarderId: string | null;
  destination: DeliveryDestination;
  supplierPermissions: RecipientPermissions;
  forwarderPermissions: RecipientPermissions;
  isException?: boolean;
  note: string;
  warehouseAddress: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord} | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) {
      return {error: 'Commande introuvable.', status: 404};
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    if (!canTransitionToOrderStatus(parsed, 'fournisseur')) {
      return {
        error:
          'Paiement client validé (acompte réglé ou payé) requis avant de convertir et transmettre cette estimation.',
        status: 409,
      };
    }
    const prevDestination = toDestination(row.delivery_destination, parsed.directDelivery);
    const prevPerms = buildOrderPermissions(db, row.id, prevDestination);

    const effectiveSupplierId = input.sendToSupplier ? input.supplierId : row.supplier_id;
    const effectiveForwarderId = input.sendToForwarder ? input.forwarderId : null;

    const estimationNumber = strOrNull(parsed.number) || row.estimation_number || row.id;
    const orderNumber = generateOrderNumber(estimationNumber, row.order_number ?? strOrNull(parsed.orderNumber));
    const transmittedAt = row.transmitted_at || input.nowIso;
    const prevStatus = row.status;
    const nextStatus = 'fournisseur';

    const rawClient =
      parsed.client && typeof parsed.client === 'object' ? (parsed.client as AnyRecord) : {};
    const destAddress =
      input.destination === 'client'
        ? String(rawClient.address || '')
        : input.warehouseAddress || DEFAULT_WAREHOUSE_ADDRESS;

    const prevReceipt =
      parsed.receipt && typeof parsed.receipt === 'object' ? (parsed.receipt as AnyRecord) : {};
    const nextReceipt: AnyRecord = {
      ...prevReceipt,
      status: input.destination === 'client' ? 'directe' : prevReceipt.status === 'a_commander' ? 'creee' : prevReceipt.status || 'creee',
      destination: destAddress,
      events: Array.isArray(prevReceipt.events) ? prevReceipt.events : [],
    };

    const prevTracking =
      parsed.tracking && typeof parsed.tracking === 'object' ? (parsed.tracking as AnyRecord) : {};
    const nextTracking: AnyRecord = {
      ...prevTracking,
      destination: destAddress,
      events: Array.isArray(prevTracking.events) ? prevTracking.events : [],
    };

    const supplierLabels = getEnabledSectionLabels(input.supplierPermissions);
    const forwarderLabels = getEnabledSectionLabels(input.forwarderPermissions);
    const forwarder = effectiveForwarderId ? getForwarderById(effectiveForwarderId) : undefined;
    const supplierLabel = input.supplierName || effectiveSupplierId || 'Fournisseur';

    const prevSupplierLabel = row.supplier_id
      ? strOrNull(parsed.supplierName) || row.supplier_id
      : 'Aucun';
    const nextSupplierLabel = effectiveSupplierId ? supplierLabel : 'Aucun';
    const prevForwarderLabel = row.forwarder_id
      ? getForwarderById(row.forwarder_id)?.name || row.forwarder_id
      : 'Aucun';
    const nextForwarderLabel = effectiveForwarderId
      ? forwarder?.name || effectiveForwarderId
      : 'Aucun';

    const changes: ServerAuditChange[] = [
      ...(row.supplier_id !== effectiveSupplierId || (input.sendToSupplier && effectiveSupplierId)
        ? [
            {
              field: 'Fournisseur assigné',
              before: prevSupplierLabel,
              after: nextSupplierLabel,
            },
          ]
        : []),
      ...(row.forwarder_id !== effectiveForwarderId || (input.sendToForwarder && effectiveForwarderId)
        ? [
            {
              field: 'Transitaire assigné',
              before: prevForwarderLabel,
              after: nextForwarderLabel,
            },
          ]
        : []),
      ...diffPermissions('Fournisseur', prevPerms.supplier, input.supplierPermissions),
      ...(input.sendToForwarder
        ? diffPermissions('Transitaire', prevPerms.forwarder, input.forwarderPermissions)
        : []),
      {
        field: 'Destination de livraison',
        before: prevDestination === 'client' ? 'Client' : 'Entrepôt PixiaTech',
        after: input.destination === 'client' ? 'Client' : 'Entrepôt PixiaTech',
      },
    ];

    const summaryParts: string[] = [];
    if (input.sendToSupplier && effectiveSupplierId) {
      summaryParts.push(
        `Fournisseur (${supplierLabel}) : ${supplierLabels.length > 0 ? supplierLabels.join(', ') : 'aucune section'}`,
      );
    }
    if (input.sendToForwarder && effectiveForwarderId) {
      summaryParts.push(
        `Transitaire (${forwarder?.name || effectiveForwarderId}) : ${forwarderLabels.length > 0 ? forwarderLabels.join(', ') : 'aucune section'}`,
      );
    }
    summaryParts.push(
      `Destination : ${input.destination === 'client' ? 'Client' : 'Entrepôt PixiaTech'}`,
    );

    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: input.session.actorName
          .split(/\s+/)
          .map((p) => p[0] || '')
          .join('')
          .slice(0, 2)
          .toUpperCase() || 'AD',
      },
      action: 'transmission',
      actionLabel:
        prevStatus === 'retourne'
          ? 'Commande retransmise avec permissions'
          : 'Commande transmise avec permissions',
      fromStatus: prevStatus,
      toStatus: nextStatus,
      details: summaryParts.join(' · '),
      changes: changes.map((c) => ({field: c.field, from: c.before || '—', to: c.after || '—'})),
      internalOnly: false,
    };

    const existingHistory = Array.isArray(parsed.history) ? parsed.history : [];
    const existingMessages = Array.isArray(parsed.messages) ? parsed.messages : [];
    const destLabelForChat = input.supplierPermissions.deliveryAddress
      ? ` (${input.destination === 'client' ? 'livraison client' : 'entrepôt PixiaTech'})`
      : '';
    const noteForChat =
      input.supplierPermissions.supplierInstructions && input.note.trim()
        ? ` Instructions : ${input.note.trim()}`
        : '';
    const chatMessageContent = `Commande ${orderNumber} transmise${destLabelForChat}.${noteForChat}`;

    const nextMessages =
      input.sendToSupplier && effectiveSupplierId
        ? [
            ...existingMessages,
            {
              id: `msg-${crypto.randomUUID()}`,
              timestamp: input.nowIso,
              senderSide: 'internal',
              sender: historyEntry.author,
              content: chatMessageContent,
              originalText: chatMessageContent,
            },
          ]
        : existingMessages;

    const updatedOrder: AnyRecord = {
      ...parsed,
      orderNumber,
      orderCreatedAt: strOrNull(parsed.orderCreatedAt) || transmittedAt,
      status: nextStatus,
      previousStatus: prevStatus,
      updatedAt: input.nowIso,
      supplierNotes: input.note.trim(),
      deliveryDestination: input.destination,
      directDelivery: input.destination === 'client',
      transmittedAt,
      receipt: nextReceipt,
      tracking: nextTracking,
      history: [historyEntry, ...existingHistory],
      messages: nextMessages,
      unreadForSupplier:
        (typeof parsed.unreadForSupplier === 'number' ? parsed.unreadForSupplier : 0) +
        (input.sendToSupplier ? 1 : 0),
    };
    if (effectiveSupplierId) updatedOrder.supplierId = effectiveSupplierId;
    else delete updatedOrder.supplierId;
    if (effectiveForwarderId) updatedOrder.forwarderId = effectiveForwarderId;
    else delete updatedOrder.forwarderId;
    if (input.isException === true) updatedOrder.sharePermissionsException = true;
    else delete updatedOrder.sharePermissionsException;
    delete updatedOrder.returnReason;
    delete updatedOrder.sharePermissions;

    db.prepare(`
      UPDATE orders SET
        order_number = ?,
        status = ?,
        supplier_id = ?,
        forwarder_id = ?,
        delivery_destination = ?,
        transmitted_at = ?,
        data_json = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      orderNumber,
      nextStatus,
      effectiveSupplierId,
      effectiveForwarderId,
      input.destination,
      transmittedAt,
      JSON.stringify(updatedOrder),
      input.nowIso,
      row.id,
    );

    upsertRecipientPermissions(
      db,
      row.id,
      'supplier',
      effectiveSupplierId || '',
      input.supplierPermissions,
      input.nowIso,
      input.session.actorName,
    );
    upsertRecipientPermissions(
      db,
      row.id,
      'forwarder',
      effectiveForwarderId || '',
      input.forwarderPermissions,
      input.nowIso,
      input.session.actorName,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'transmit',
      actionLabel: 'Transmission & permissions enregistrées',
      orderId: row.id,
      orderNumber,
      estimationNumber,
      recipientRole: input.sendToSupplier ? 'supplier' : 'forwarder',
      recipientId: input.sendToSupplier ? effectiveSupplierId : effectiveForwarderId,
      details: summaryParts.join(' · '),
      changes,
    });

    const refreshed = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order};
  });
}

export function updateOrderPermissionsInDb(input: {
  orderId: string;
  forwarderId?: string | null;
  updateForwarder?: boolean;
  destination: DeliveryDestination;
  supplierPermissions: RecipientPermissions;
  forwarderPermissions: RecipientPermissions;
  isException?: boolean;
  warehouseAddress: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord} | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) {
      return {error: 'Commande introuvable.', status: 404};
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const prevDestination = toDestination(row.delivery_destination, parsed.directDelivery);
    const prevPerms = buildOrderPermissions(db, row.id, prevDestination);
    const nextForwarderId = input.updateForwarder ? (input.forwarderId ?? null) : row.forwarder_id;

    const changes: ServerAuditChange[] = [
      ...diffPermissions('Fournisseur', prevPerms.supplier, input.supplierPermissions),
      ...diffPermissions('Transitaire', prevPerms.forwarder, input.forwarderPermissions),
    ];
    if (prevDestination !== input.destination) {
      changes.push({
        field: 'Destination de livraison',
        before: prevDestination === 'client' ? 'Client' : 'Entrepôt PixiaTech',
        after: input.destination === 'client' ? 'Client' : 'Entrepôt PixiaTech',
      });
    }
    if (row.forwarder_id !== nextForwarderId) {
      const prevFwd = row.forwarder_id ? getForwarderById(row.forwarder_id)?.name || row.forwarder_id : 'Aucun';
      const nextFwd = nextForwarderId ? getForwarderById(nextForwarderId)?.name || nextForwarderId : 'Aucun';
      changes.push({
        field: 'Transitaire assigné',
        before: prevFwd,
        after: nextFwd,
      });
    }

    const rawClient =
      parsed.client && typeof parsed.client === 'object' ? (parsed.client as AnyRecord) : {};
    const destAddress =
      input.destination === 'client'
        ? String(rawClient.address || '')
        : input.warehouseAddress || DEFAULT_WAREHOUSE_ADDRESS;

    const prevReceipt =
      parsed.receipt && typeof parsed.receipt === 'object' ? (parsed.receipt as AnyRecord) : {};
    const nextReceipt: AnyRecord = {
      ...prevReceipt,
      destination: destAddress,
    };
    const prevTracking =
      parsed.tracking && typeof parsed.tracking === 'object' ? (parsed.tracking as AnyRecord) : {};
    const nextTracking: AnyRecord = {
      ...prevTracking,
      destination: destAddress,
    };

    const existingHistory = Array.isArray(parsed.history) ? parsed.history : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: input.session.actorName
          .split(/\s+/)
          .map((p) => p[0] || '')
          .join('')
          .slice(0, 2)
          .toUpperCase() || 'AD',
      },
      action: 'permissions',
      actionLabel: 'Permissions de partage mises à jour',
      fromStatus: row.status,
      toStatus: row.status,
      details:
        changes.length > 0
          ? `${changes.length} réglage${changes.length > 1 ? 's' : ''} modifié${changes.length > 1 ? 's' : ''}`
          : 'Permissions confirmées sans modification',
      changes: changes.map((c) => ({field: c.field, from: c.before || '—', to: c.after || '—'})),
      internalOnly: true,
    };

    const updatedOrder: AnyRecord = {
      ...parsed,
      deliveryDestination: input.destination,
      directDelivery: input.destination === 'client',
      receipt: nextReceipt,
      tracking: nextTracking,
      updatedAt: input.nowIso,
      history: [historyEntry, ...existingHistory],
    };
    if (nextForwarderId) updatedOrder.forwarderId = nextForwarderId;
    else delete updatedOrder.forwarderId;
    if (typeof input.isException === 'boolean') {
      if (input.isException) updatedOrder.sharePermissionsException = true;
      else delete updatedOrder.sharePermissionsException;
    }
    delete updatedOrder.sharePermissions;

    db.prepare(`
      UPDATE orders SET
        forwarder_id = ?,
        delivery_destination = ?,
        data_json = ?,
        updated_at = ?
      WHERE id = ?
    `).run(nextForwarderId, input.destination, JSON.stringify(updatedOrder), input.nowIso, row.id);

    upsertRecipientPermissions(
      db,
      row.id,
      'supplier',
      row.supplier_id || '',
      input.supplierPermissions,
      input.nowIso,
      input.session.actorName,
    );
    upsertRecipientPermissions(
      db,
      row.id,
      'forwarder',
      nextForwarderId || '',
      input.forwarderPermissions,
      input.nowIso,
      input.session.actorName,
    );

    const estimationNumber = strOrNull(parsed.number) || row.estimation_number || row.id;
    const orderNumber = row.order_number || strOrNull(parsed.orderNumber) || '';
    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action:
        prevDestination !== input.destination && changes.length === 1
          ? 'update_destination'
          : 'update_permissions',
      actionLabel: 'Permissions de partage modifiées',
      orderId: row.id,
      orderNumber,
      estimationNumber,
      details:
        changes.length > 0
          ? `${changes.length} modification${changes.length > 1 ? 's' : ''} appliquée${changes.length > 1 ? 's' : ''} immédiatement`
          : 'Aucun changement',
      changes,
    });

    const refreshed = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order};
  });
}

export function applyForwarderActionInDb(input: {
  orderId: string;
  action: 'pickup' | 'deliver' | 'save_logistics';
  payload?: AnyRecord;
  session: SessionPayload;
  nowIso: string;
}):
  | {
      order: AnyRecord;
      permissions: OrderSharePermissions;
      destination: DeliveryDestination;
      orderNumber: string;
      estimationNumber: string;
    }
  | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) {
      return {error: 'Commande introuvable.', status: 404};
    }
    if (!input.session.forwarderId || row.forwarder_id !== input.session.forwarderId) {
      appendAuditLog({
        timestamp: input.nowIso,
        actorId: input.session.actorId,
        actorName: input.session.actorName,
        actorRole: input.session.role,
        actorRoleLabel: input.session.actorRoleLabel,
        action: 'denied',
        actionLabel: 'Accès transitaire refusé',
        orderId: row.id,
        orderNumber: row.order_number || '',
        estimationNumber: row.estimation_number || '',
        recipientRole: 'forwarder',
        recipientId: input.session.forwarderId ?? null,
        details: 'Tentative d’action sur une commande non assignée.',
      });
      return {error: 'Cette commande ne vous est pas assignée.', status: 403};
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const destination = toDestination(row.delivery_destination, parsed.directDelivery);
    const estimationNumber = strOrNull(parsed.number) || row.estimation_number || row.id;
    const orderNumber = row.order_number || strOrNull(parsed.orderNumber) || estimationNumber;
    const ymd = input.nowIso.slice(0, 10);
    const forwarder = getForwarderById(input.session.forwarderId);
    const forwarderLabel = forwarder?.name || input.session.actorName;

    if (input.action === 'save_logistics') {
      if (
        !strOrNull(parsed.supplierReadyAt) &&
        !row.picked_up_at &&
        !strOrNull(parsed.pickedUpAt) &&
        row.status !== 'en_livraison'
      ) {
        return {
          error:
            'En préparation chez le fournisseur : vous pourrez renseigner le suivi une fois la commande marquée prête.',
          status: 409,
        };
      }
      const patch =
        input.payload && input.payload.receipt && typeof input.payload.receipt === 'object'
          ? (input.payload.receipt as AnyRecord)
          : input.payload ?? {};
      const prevReceipt =
        parsed.receipt && typeof parsed.receipt === 'object' ? ({...(parsed.receipt as AnyRecord)}) : {};
      const prevTracking =
        parsed.tracking && typeof parsed.tracking === 'object' ? ({...(parsed.tracking as AnyRecord)}) : {};

      const carrier =
        typeof patch.carrier === 'string'
          ? patch.carrier.trim().slice(0, 120)
          : String(prevReceipt.carrier || forwarderLabel);
      const trackingNumber =
        typeof patch.trackingNumber === 'string'
          ? patch.trackingNumber.trim().slice(0, 120)
          : String(prevReceipt.trackingNumber || '');
      if (trackingNumber) {
        const allRows = db.prepare('SELECT id, order_number, estimation_number, status, data_json FROM orders').all() as unknown as Array<{
          id: string;
          order_number: string | null;
          estimation_number: string | null;
          status: string;
          data_json: string;
        }>;
        const trackingOrders: TrackingOrderLike[] = allRows.map((r) => {
          const data = parseJsonSafe<AnyRecord>(r.data_json, {});
          return {
            id: r.id,
            number: strOrNull(data.number) || r.estimation_number || r.id,
            orderNumber: r.order_number ?? strOrNull(data.orderNumber),
            status: r.status,
            receipt: (data.receipt as {trackingNumber?: string} | null) ?? null,
            tracking: (data.tracking as {trackingNumber?: string} | null) ?? null,
            shipments: Array.isArray(data.shipments)
              ? (data.shipments as Array<{trackingNumber?: string}>)
              : null,
          };
        });
        const dup = findDuplicateTrackingNumber(row.id, trackingNumber, trackingOrders);
        if (dup) {
          return {
            error: `Ce numéro de suivi est déjà utilisé sur la commande ${dup.orderRef}.`,
            status: 409,
          };
        }
      }
      const shippedDate =
        typeof patch.shippedDate === 'string'
          ? patch.shippedDate.trim().slice(0, 30)
          : String(prevReceipt.shippedDate || '');
      const estimatedDeliveryDate =
        typeof patch.estimatedDeliveryDate === 'string'
          ? patch.estimatedDeliveryDate.trim().slice(0, 30)
          : String(prevReceipt.estimatedDeliveryDate || '');
      const destText =
        typeof patch.destination === 'string' && patch.destination.trim()
          ? patch.destination.trim().slice(0, 240)
          : String(prevReceipt.destination || getWarehouseAddress() || DEFAULT_WAREHOUSE_ADDRESS);
      const prevEvents = Array.isArray(prevReceipt.events) ? prevReceipt.events : [];
      const eventInput =
        input.payload && input.payload.event && typeof input.payload.event === 'object'
          ? (input.payload.event as AnyRecord)
          : null;
      const logLabel =
        eventInput && typeof eventInput.label === 'string' && eventInput.label.trim()
          ? eventInput.label.trim().slice(0, 300)
          : trackingNumber
            ? `Suivi mis à jour par ${forwarderLabel} (${carrier || 'Transporteur'} · ${trackingNumber})`
            : `Informations de transport mises à jour par ${forwarderLabel}`;
      const newEvent: AnyRecord = {
        id: `trk-${crypto.randomUUID()}`,
        date: input.nowIso,
        label: logLabel,
        authorName: input.session.actorName,
      };
      const nextEvents = [newEvent, ...prevEvents];

      const nextReceipt: AnyRecord = {
        ...prevReceipt,
        carrier,
        trackingNumber,
        shippedDate,
        estimatedDeliveryDate,
        destination: destText,
        events: nextEvents,
      };
      const nextTracking: AnyRecord = {
        ...prevTracking,
        carrier,
        trackingNumber,
        shippedDate,
        estimatedDeliveryDate,
        destination: destText,
        events: nextEvents,
      };
      const existingHistory = Array.isArray(parsed.history) ? parsed.history : [];
      const historyLabel =
        input.payload && typeof input.payload.historyLabel === 'string' && input.payload.historyLabel.trim()
          ? input.payload.historyLabel.trim().slice(0, 140)
          : 'Logistique & suivi mis à jour (transitaire)';
      const historyDetails =
        input.payload && typeof input.payload.historyDetails === 'string' && input.payload.historyDetails.trim()
          ? input.payload.historyDetails.trim().slice(0, 300)
          : logLabel;

      const prevLeadTime =
        parsed.leadTime && typeof parsed.leadTime === 'object'
          ? ({...(parsed.leadTime as AnyRecord)})
          : null;
      let nextLeadTime = prevLeadTime;
      let nextForwarderArrival = strOrNull(parsed.forwarderExpectedArrivalDate);
      if (estimatedDeliveryDate && /^\d{4}-\d{2}-\d{2}$/.test(estimatedDeliveryDate)) {
        nextForwarderArrival = estimatedDeliveryDate;
        if (prevLeadTime) {
          const internalDays =
            destination === 'client'
              ? 0
              : typeof prevLeadTime.internalLeadDays === 'number' && Number.isFinite(prevLeadTime.internalLeadDays)
                ? Math.max(0, Math.round(prevLeadTime.internalLeadDays))
                : 2;
          const baseDate = new Date(`${estimatedDeliveryDate}T12:00:00Z`);
          if (!Number.isNaN(baseDate.getTime())) {
            baseDate.setUTCDate(baseDate.getUTCDate() + internalDays);
            nextLeadTime = {
              ...prevLeadTime,
              expectedReceiptDate: estimatedDeliveryDate,
              recalculatedClientDate: baseDate.toISOString().slice(0, 10),
              lastRecalculatedAt: input.nowIso,
            };
          }
        }
      }

      // Part G #3/#4: Require mandatory free-text cause when forwarder exceeds planned delay.
      const rawDelayConf =
        input.payload && input.payload.delayConfirmation && typeof input.payload.delayConfirmation === 'object'
          ? (input.payload.delayConfirmation as AnyRecord)
          : null;
      let savedDelayConfirmation: AnyRecord | null = null;
      let forwarderDelayReason = '';
      if (rawDelayConf) {
        const expectedMax = Math.max(0, Math.round(Number(rawDelayConf.expectedMaxDays ?? 0)));
        const actualDays = Math.max(0, Math.round(Number(rawDelayConf.actualDays ?? 0)));
        if (expectedMax > 0 && actualDays > expectedMax) {
          forwarderDelayReason =
            typeof rawDelayConf.reason === 'string'
              ? rawDelayConf.reason.trim().slice(0, 1000)
              : '';
          if (!forwarderDelayReason) {
            return {
              error:
                'Veuillez saisir la cause du dépassement de délai avant de confirmer.',
              status: 400,
            };
          }
          savedDelayConfirmation = {
            confirmedAt: input.nowIso,
            confirmedBy: input.session.actorName,
            selectedShippedDate: String(rawDelayConf.selectedShippedDate || shippedDate),
            selectedArrivalDate: String(rawDelayConf.selectedArrivalDate || estimatedDeliveryDate),
            expectedMaxDays: expectedMax,
            actualDays,
            reason: forwarderDelayReason,
          };
        }
      }

      const delayHistoryEntries: AnyRecord[] = [];
      if (savedDelayConfirmation && forwarderDelayReason) {
        delayHistoryEntries.push({
          id: `his-${crypto.randomUUID()}`,
          timestamp: input.nowIso,
          author: {
            id: input.session.actorId,
            name: input.session.actorName,
            role: 'transitaire',
            roleLabel: input.session.actorRoleLabel,
            phone: '',
            email: '',
            initials: computeInitialsServer(input.session.actorName),
          },
          action: 'suivi',
          actionLabel: 'Dépassement délai transitaire (cause)',
          fromStatus: row.status,
          toStatus: row.status,
          details: `Délai annoncé : ${String(savedDelayConfirmation.actualDays)} j (prévu : ${String(savedDelayConfirmation.expectedMaxDays)} j). Cause : ${forwarderDelayReason}`,
          internalOnly: true,
        });
      }

      const updatedOrder: AnyRecord = {
        ...parsed,
        ...(nextForwarderArrival ? {forwarderExpectedArrivalDate: nextForwarderArrival} : {}),
        ...(nextLeadTime ? {leadTime: nextLeadTime} : {}),
        ...(savedDelayConfirmation ? {forwarderDelayWarningConfirmed: savedDelayConfirmation} : {}),
        receipt: nextReceipt,
        tracking: nextTracking,
        updatedAt: input.nowIso,
        history: [
          ...delayHistoryEntries,
          {
            id: `his-${crypto.randomUUID()}`,
            timestamp: input.nowIso,
            author: {
              id: input.session.actorId,
              name: input.session.actorName,
              role: 'transitaire',
              roleLabel: input.session.actorRoleLabel,
              phone: '',
              email: '',
              initials: computeInitialsServer(input.session.actorName),
            },
            action: 'suivi',
            actionLabel: historyLabel,
            fromStatus: row.status,
            toStatus: row.status,
            details: historyDetails,
            internalOnly: false,
          },
          ...existingHistory,
        ],
      };
      delete updatedOrder.sharePermissions;

      db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(updatedOrder),
        input.nowIso,
        row.id,
      );

      appendAuditLog({
        timestamp: input.nowIso,
        actorId: input.session.actorId,
        actorName: input.session.actorName,
        actorRole: 'transitaire',
        actorRoleLabel: input.session.actorRoleLabel,
        action: 'forwarder_logistics',
        actionLabel: savedDelayConfirmation
          ? 'Dépassement délai transitaire confirmé'
          : historyLabel,
        orderId: row.id,
        orderNumber,
        estimationNumber,
        recipientRole: 'forwarder',
        recipientId: input.session.forwarderId,
        details: savedDelayConfirmation
          ? `${historyDetails} · Cause retard : ${forwarderDelayReason}`
          : historyDetails,
      });

      const refreshed = db
        .prepare('SELECT * FROM orders WHERE id = ?')
        .get(row.id) as unknown as OrderRow;
      const hydrated = hydrateFullOrder(db, refreshed);
      return {
        order: hydrated.order,
        permissions: hydrated.permissions,
        destination,
        orderNumber,
        estimationNumber,
      };
    }

    const existingReceipt =
      parsed.receipt && typeof parsed.receipt === 'object' ? (parsed.receipt as AnyRecord) : {};
    const existingTracking =
      parsed.tracking && typeof parsed.tracking === 'object' ? (parsed.tracking as AnyRecord) : {};
    const currentTrackingNumber = String(
      existingReceipt.trackingNumber || existingTracking.trackingNumber || '',
    ).trim();
    const currentEtaDate = String(
      parsed.forwarderExpectedArrivalDate ||
        existingReceipt.estimatedDeliveryDate ||
        existingTracking.estimatedDeliveryDate ||
        '',
    )
      .trim()
      .slice(0, 10);
    const hasEtaDate = /^\d{4}-\d{2}-\d{2}$/.test(currentEtaDate);

    const currentShippedDate = String(
      existingReceipt.shippedDate || existingTracking.shippedDate || '',
    )
      .trim()
      .slice(0, 10);
    const hasShippedDate = /^\d{4}-\d{2}-\d{2}$/.test(currentShippedDate);

    if (input.action === 'pickup') {
      if (!strOrNull(parsed.supplierReadyAt)) {
        return {
          error:
            'En attente du fournisseur : la commande doit être marquée « Prête à être livrée » avant l’enlèvement.',
          status: 409,
        };
      }
      if (row.picked_up_at) {
        return {error: 'L’enlèvement chez l’usine est déjà enregistré.', status: 409};
      }
      if (row.delivered_at) {
        return {error: 'Cette commande est déjà livrée.', status: 409};
      }
    } else {
      if (!row.picked_up_at) {
        return {
          error: 'Confirmez d’abord « Récupéré chez l’usine » avant de marquer la commande livrée.',
          status: 409,
        };
      }
      if (row.delivered_at) {
        return {error: 'La livraison est déjà enregistrée.', status: 409};
      }
      if (!currentTrackingNumber || !hasShippedDate || !hasEtaDate) {
        return {
          error:
            'Ajoutez le numéro de suivi, la date de récupération et la date d’arrivée prévue avant de livrer la commande à l’entrepôt.',
          status: 409,
        };
      }
    }

    const prevStatus = row.status;
    const nextStatus =
      input.action === 'pickup'
        ? 'en_livraison'
        : destination === 'client'
          ? 'livraison_client'
          : 'livre';

    const pickedUpAt = input.action === 'pickup' ? input.nowIso : row.picked_up_at;
    const pickedUpBy = input.action === 'pickup' ? forwarderLabel : row.picked_up_by;
    const deliveredAt = input.action === 'deliver' ? input.nowIso : row.delivered_at;
    const deliveredBy = input.action === 'deliver' ? forwarderLabel : row.delivered_by;

    const trackingEvent: AnyRecord = {
      id: `trk-${crypto.randomUUID()}`,
      date: input.nowIso,
      label:
        input.action === 'pickup'
          ? `Commande récupérée chez l’usine par ${forwarderLabel}`
          : destination === 'client'
            ? `Commande livrée au client par ${forwarderLabel}`
            : `Commande livrée à l’entrepôt PixiaTech par ${forwarderLabel}`,
      authorName: input.session.actorName,
    };

    const prevReceipt =
      parsed.receipt && typeof parsed.receipt === 'object' ? (parsed.receipt as AnyRecord) : {};
    const nextReceiptEvents = [
      trackingEvent,
      ...(Array.isArray(prevReceipt.events) ? prevReceipt.events : []),
    ];
    const nextReceipt: AnyRecord = {
      ...prevReceipt,
      status: input.action === 'pickup' ? 'en_transit' : 'receptionnee',
      carrier: strOrNull(prevReceipt.carrier) || forwarderLabel,
      shippedDate:
        input.action === 'pickup'
          ? String(prevReceipt.shippedDate || '')
          : prevReceipt.shippedDate || ymd,
      actualReceiptDate:
        input.action === 'deliver' ? ymd : prevReceipt.actualReceiptDate || '',
      events: nextReceiptEvents,
    };

    const prevTracking =
      parsed.tracking && typeof parsed.tracking === 'object' ? (parsed.tracking as AnyRecord) : {};
    const nextTracking: AnyRecord = {
      ...prevTracking,
      carrier: strOrNull(prevTracking.carrier) || forwarderLabel,
      shippedDate: nextReceipt.shippedDate,
      receivedDate: input.action === 'deliver' ? ymd : prevTracking.receivedDate || '',
      events: [trackingEvent, ...(Array.isArray(prevTracking.events) ? prevTracking.events : [])],
    };

    let nextShipments = Array.isArray(parsed.shipments) ? [...parsed.shipments] : [];
    if (destination === 'client') {
      const first =
        nextShipments[0] && typeof nextShipments[0] === 'object'
          ? ({...(nextShipments[0] as AnyRecord)} as AnyRecord)
          : {
              id: `shp-${crypto.randomUUID()}`,
              label: 'Livraison directe',
              method: 'direct_fournisseur',
              carrier: forwarderLabel,
              trackingNumber: strOrNull(nextReceipt.trackingNumber) || '',
              destination: String(nextReceipt.destination || ''),
              shippedDate: ymd,
              estimatedDeliveryDate: '',
              deliveredDate: '',
              events: [],
            };
      first.status = input.action === 'pickup' ? 'en_livraison' : 'livree';
      first.carrier = strOrNull(first.carrier) || forwarderLabel;
      if (input.action === 'pickup' && !first.shippedDate) first.shippedDate = ymd;
      if (input.action === 'deliver') first.deliveredDate = ymd;
      first.events = [trackingEvent, ...(Array.isArray(first.events) ? first.events : [])];
      nextShipments = [first, ...nextShipments.slice(1)];
    }

    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: 'transitaire',
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: input.session.actorName
          .split(/\s+/)
          .map((p) => p[0] || '')
          .join('')
          .slice(0, 2)
          .toUpperCase() || 'TR',
      },
      action: input.action === 'pickup' ? 'enlevement' : 'livraison',
      actionLabel:
        input.action === 'pickup'
          ? 'Récupéré chez l’usine (transitaire)'
          : 'Livré par le transitaire',
      fromStatus: prevStatus,
      toStatus: nextStatus,
      details: String(trackingEvent.label),
      internalOnly: false,
    };

    const pickupArrivalRaw =
      input.action === 'pickup' &&
      input.payload &&
      typeof input.payload.estimatedDeliveryDate === 'string'
        ? input.payload.estimatedDeliveryDate.trim().slice(0, 10)
        : '';
    const validPickupArrival =
      /^\d{4}-\d{2}-\d{2}$/.test(pickupArrivalRaw) ? pickupArrivalRaw : '';
    const effectiveArrivalDate =
      validPickupArrival || strOrNull(prevReceipt.estimatedDeliveryDate) || '';
    if (effectiveArrivalDate) {
      nextReceipt.estimatedDeliveryDate = effectiveArrivalDate;
      nextTracking.estimatedDeliveryDate = effectiveArrivalDate;
    }

    const prevLeadTimePickup =
      parsed.leadTime && typeof parsed.leadTime === 'object'
        ? ({...(parsed.leadTime as AnyRecord)})
        : null;
    let nextLeadTimePickup = prevLeadTimePickup;
    if (input.action === 'pickup' && effectiveArrivalDate && prevLeadTimePickup) {
      const payloadCtrl =
        input.payload && typeof input.payload.warehouseControlDays === 'number'
          ? input.payload.warehouseControlDays
          : undefined;
      const internalDays =
        destination === 'client'
          ? 0
          : typeof payloadCtrl === 'number' && Number.isFinite(payloadCtrl)
            ? Math.max(0, Math.round(payloadCtrl))
            : typeof prevLeadTimePickup.internalLeadDays === 'number' &&
                Number.isFinite(prevLeadTimePickup.internalLeadDays)
              ? Math.max(0, Math.round(prevLeadTimePickup.internalLeadDays))
              : 2;
      const baseDt = new Date(`${effectiveArrivalDate}T12:00:00Z`);
      if (!Number.isNaN(baseDt.getTime())) {
        baseDt.setUTCDate(baseDt.getUTCDate() + internalDays);
        nextLeadTimePickup = {
          ...prevLeadTimePickup,
          internalLeadDays: destination === 'client' ? 0 : internalDays,
          expectedReceiptDate: effectiveArrivalDate,
          recalculatedClientDate: baseDt.toISOString().slice(0, 10),
          lastRecalculatedAt: input.nowIso,
        };
      }
    }

    const existingHistory = Array.isArray(parsed.history) ? parsed.history : [];
    const updatedOrder: AnyRecord = {
      ...parsed,
      status: nextStatus,
      previousStatus: prevStatus,
      updatedAt: input.nowIso,
      pickedUpAt,
      pickedUpBy,
      ...(effectiveArrivalDate ? {forwarderExpectedArrivalDate: effectiveArrivalDate} : {}),
      ...(nextLeadTimePickup ? {leadTime: nextLeadTimePickup} : {}),
      ...(deliveredAt ? {deliveredAt, deliveredBy} : {}),
      receipt: nextReceipt,
      tracking: nextTracking,
      shipments: nextShipments,
      history: [historyEntry, ...existingHistory],
    };
    delete updatedOrder.sharePermissions;

    db.prepare(`
      UPDATE orders SET
        status = ?,
        picked_up_at = ?,
        picked_up_by = ?,
        delivered_at = ?,
        delivered_by = ?,
        data_json = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      pickedUpAt,
      pickedUpBy,
      deliveredAt,
      deliveredBy,
      JSON.stringify(updatedOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: 'transitaire',
      actorRoleLabel: input.session.actorRoleLabel,
      action: input.action === 'pickup' ? 'forwarder_pickup' : 'forwarder_delivered',
      actionLabel:
        input.action === 'pickup'
          ? 'Enlèvement chez l’usine confirmé'
          : 'Livraison confirmée par le transitaire',
      orderId: row.id,
      orderNumber,
      estimationNumber,
      recipientRole: 'forwarder',
      recipientId: input.session.forwarderId,
      details: String(trackingEvent.label),
    });

    const refreshed = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(row.id) as unknown as OrderRow;
    const hydrated = hydrateFullOrder(db, refreshed);
    return {
      order: hydrated.order,
      permissions: hydrated.permissions,
      destination,
      orderNumber,
      estimationNumber,
    };
  });
}

export function applySupplierActionInDb(input: {
  orderId: string;
  action: 'message' | 'mark_read' | 'read' | 'set_prep_days' | 'ready' | 'logistics' | 'return';
  payload: AnyRecord;
  session: SessionPayload;
  nowIso: string;
}):
  | {
      order: AnyRecord;
      permissions: OrderSharePermissions;
      delayMeta?: {
        exceedsPlanned: boolean;
        exceedsHistorical: boolean;
        plannedDays: number;
        historicalAvgDays: number | null;
        historicalSampleCount: number;
        delayReason: string;
        message: string;
      };
    }
  | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Commande introuvable.', status: 404};
    if (!input.session.supplierId || row.supplier_id !== input.session.supplierId) {
      appendAuditLog({
        timestamp: input.nowIso,
        actorId: input.session.actorId,
        actorName: input.session.actorName,
        actorRole: input.session.role,
        actorRoleLabel: input.session.actorRoleLabel,
        action: 'denied',
        actionLabel: 'Accès fournisseur refusé',
        orderId: row.id,
        orderNumber: row.order_number || '',
        estimationNumber: row.estimation_number || '',
        recipientRole: 'supplier',
        recipientId: input.session.supplierId ?? null,
        details: 'Tentative de modification sur une commande non assignée.',
      });
      return {error: 'Cette commande ne vous est pas assignée.', status: 403};
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const destination = toDestination(row.delivery_destination, parsed.directDelivery);
    let nextStatus = row.status;
    const updated: AnyRecord = {...parsed, updatedAt: input.nowIso};
    delete updated.sharePermissions;

    const existingMessages = Array.isArray(parsed.messages) ? [...parsed.messages] : [];
    const existingHistory = Array.isArray(parsed.history) ? [...parsed.history] : [];

    if (input.action === 'mark_read') {
      updated.unreadForSupplier = 0;
    } else if (input.action === 'read') {
      // Idempotent auto-read: record exact timestamp once and start prep countdown.
      if (!strOrNull(parsed.supplierReadAt)) {
        updated.supplierReadAt = input.nowIso;
        const maxDaysRaw = input.payload.supplierPrepMaxDays;
        if (
          typeof maxDaysRaw === 'number' &&
          Number.isFinite(maxDaysRaw) &&
          maxDaysRaw >= 1 &&
          maxDaysRaw <= 90 &&
          typeof parsed.supplierPrepMaxDays !== 'number'
        ) {
          updated.supplierPrepMaxDays = Math.round(maxDaysRaw);
        }
        updated.history = [
          {
            id: `his-${crypto.randomUUID()}`,
            timestamp: input.nowIso,
            author: {
              id: input.session.actorId,
              name: input.session.actorName,
              role: 'fournisseur',
              roleLabel: input.session.actorRoleLabel,
              phone: '',
              email: '',
              initials:
                input.session.actorName
                  .split(/\s+/)
                  .map((p) => p[0] || '')
                  .join('')
                  .slice(0, 2)
                  .toUpperCase() || 'FR',
              supplierId: input.session.supplierId,
            },
            action: 'consultation',
            actionLabel: 'Commande ouverte (Reçue par le fournisseur)',
            fromStatus: row.status,
            toStatus: row.status,
            details: `Ouverture automatique enregistrée pour ${input.session.actorName}. Le compte à rebours de préparation démarre.`,
            internalOnly: false,
          },
          ...existingHistory,
        ];
        appendAuditLog({
          timestamp: input.nowIso,
          actorId: input.session.actorId,
          actorName: input.session.actorName,
          actorRole: 'fournisseur',
          actorRoleLabel: input.session.actorRoleLabel,
          action: 'supplier_read',
          actionLabel: 'Commande reçue (lecture auto fournisseur)',
          orderId: row.id,
          orderNumber: row.order_number || '',
          estimationNumber: row.estimation_number || '',
          recipientRole: 'supplier',
          recipientId: input.session.supplierId,
          details: 'Date et heure d’ouverture enregistrées automatiquement.',
        });
      }
    } else if (input.action === 'set_prep_days') {
      const daysRaw = input.payload.days;
      if (typeof daysRaw !== 'number' || !Number.isFinite(daysRaw) || daysRaw < 1 || daysRaw > 180) {
        return {error: 'Veuillez saisir un nombre de jours entre 1 et 180.', status: 400};
      }
      const days = Math.round(daysRaw);
      const prevLeadTimeSup =
        parsed.leadTime && typeof parsed.leadTime === 'object'
          ? ({...(parsed.leadTime as AnyRecord)})
          : null;
      const plannedSupplierDays =
        typeof input.payload.plannedSupplierDays === 'number' &&
        Number.isFinite(input.payload.plannedSupplierDays) &&
        input.payload.plannedSupplierDays > 0
          ? Math.round(input.payload.plannedSupplierDays)
          : typeof prevLeadTimeSup?.supplierLeadDays === 'number' &&
              Number.isFinite(prevLeadTimeSup.supplierLeadDays) &&
              prevLeadTimeSup.supplierLeadDays > 0
            ? Math.round(prevLeadTimeSup.supplierLeadDays)
            : 10;
      const histStats = computeSupplierDelayStatsFromDb(
        db,
        row.id,
        input.session.supplierId,
        parsed,
      );
      const delayCheck = evaluateSupplierDelayCheck(days, plannedSupplierDays, histStats);
      const delayReason =
        typeof input.payload.delayReason === 'string'
          ? input.payload.delayReason.trim().slice(0, 1000)
          : '';
      if (delayCheck.requiresReason && !delayReason) {
        return {
          error: `${delayCheck.message} Veuillez expliquer pourquoi dans le champ obligatoire.`,
          status: 400,
        };
      }

      const baseIso = strOrNull(parsed.supplierReadAt) || input.nowIso;
      const baseMs = Date.parse(baseIso);
      const readyMs = (Number.isFinite(baseMs) ? baseMs : Date.parse(input.nowIso)) + days * 86_400_000;
      const expectedReadyIso = new Date(readyMs).toISOString();
      if (!strOrNull(parsed.supplierReadAt)) {
        updated.supplierReadAt = input.nowIso;
      }
      updated.supplierExpectedDays = days;
      updated.supplierPrepMaxDays = days;
      updated.supplierExpectedReadyAt = expectedReadyIso;
      if (delayReason) {
        updated.supplierDelayReason = delayReason;
      }

      if (prevLeadTimeSup) {
        const fwdDefault =
          typeof input.payload.forwarderLeadDays === 'number' &&
          Number.isFinite(input.payload.forwarderLeadDays)
            ? Math.max(0, Math.round(input.payload.forwarderLeadDays))
            : typeof prevLeadTimeSup.forwarderLeadDays === 'number' &&
                Number.isFinite(prevLeadTimeSup.forwarderLeadDays)
              ? Math.max(0, Math.round(prevLeadTimeSup.forwarderLeadDays))
              : 6;
        const ctrlDefault =
          destination === 'client'
            ? 0
            : typeof input.payload.warehouseControlDays === 'number' &&
                Number.isFinite(input.payload.warehouseControlDays)
              ? Math.max(0, Math.round(input.payload.warehouseControlDays))
              : typeof prevLeadTimeSup.internalLeadDays === 'number' &&
                  Number.isFinite(prevLeadTimeSup.internalLeadDays)
                ? Math.max(0, Math.round(prevLeadTimeSup.internalLeadDays))
                : 2;
        const expectedReceiptDt = new Date(readyMs + fwdDefault * 86_400_000);
        const clientDt = new Date(readyMs + (fwdDefault + ctrlDefault) * 86_400_000);
        updated.leadTime = {
          ...prevLeadTimeSup,
          supplierLeadDays: days,
          forwarderLeadDays: fwdDefault,
          internalLeadDays: destination === 'client' ? 0 : ctrlDefault,
          expectedReceiptDate: expectedReceiptDt.toISOString().slice(0, 10),
          recalculatedClientDate: clientDt.toISOString().slice(0, 10),
          lastRecalculatedAt: input.nowIso,
        };
      }

      const supplierAuthor = {
        id: input.session.actorId,
        name: input.session.actorName,
        role: 'fournisseur',
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials:
          input.session.actorName
            .split(/\s+/)
            .map((p) => p[0] || '')
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'FR',
        supplierId: input.session.supplierId,
      };
      const delayAdminEntries: AnyRecord[] = [];
      if (delayCheck.requiresReason && delayReason) {
        delayAdminEntries.push({
          id: `his-${crypto.randomUUID()}`,
          timestamp: input.nowIso,
          author: supplierAuthor,
          action: 'suivi',
          actionLabel: delayCheck.exceedsHistorical
            ? 'Délai fournisseur inhabituel (cause)'
            : 'Dépassement délai fournisseur (cause)',
          fromStatus: row.status,
          toStatus: row.status,
          details: `${delayCheck.message} Cause : ${delayReason}`,
          internalOnly: true,
        });
      }

      updated.history = [
        ...delayAdminEntries,
        {
          id: `his-${crypto.randomUUID()}`,
          timestamp: input.nowIso,
          author: supplierAuthor,
          action: 'suivi',
          actionLabel: 'Délai de préparation annoncé',
          fromStatus: row.status,
          toStatus: row.status,
          details: `Prête annoncée sous ${days} j (le ${expectedReadyIso.slice(0, 10)}).`,
          internalOnly: false,
        },
        ...existingHistory,
      ];
      appendAuditLog({
        timestamp: input.nowIso,
        actorId: input.session.actorId,
        actorName: input.session.actorName,
        actorRole: 'fournisseur',
        actorRoleLabel: input.session.actorRoleLabel,
        action: 'supplier_expected_days',
        actionLabel: delayCheck.requiresReason
          ? delayCheck.exceedsHistorical
            ? 'Délai fournisseur inhabituel annoncé'
            : 'Dépassement délai fournisseur annoncé'
          : 'Délai fournisseur annoncé',
        orderId: row.id,
        orderNumber: row.order_number || '',
        estimationNumber: row.estimation_number || '',
        recipientRole: 'supplier',
        recipientId: input.session.supplierId,
        details: `${days} j annoncés (échéance ${expectedReadyIso.slice(0, 10)})${
          delayReason ? ` · Cause : ${delayReason}` : ''
        }.`,
      });
      if (delayCheck.requiresReason) {
        db.prepare(
          'UPDATE orders SET status = ?, data_json = ?, updated_at = ? WHERE id = ?',
        ).run(nextStatus, JSON.stringify(updated), input.nowIso, row.id);
        const refreshedEarly = db
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(row.id) as unknown as OrderRow;
        const hydratedEarly = hydrateFullOrder(db, refreshedEarly);
        return {
          order: enrichSupplierDelayMetadata(hydratedEarly.order),
          permissions: hydratedEarly.permissions,
          delayMeta: {
            exceedsPlanned: delayCheck.exceedsPlanned,
            exceedsHistorical: delayCheck.exceedsHistorical,
            plannedDays: delayCheck.plannedDays,
            historicalAvgDays: delayCheck.historicalAvgDays,
            historicalSampleCount: delayCheck.historicalSampleCount,
            delayReason,
            message: delayCheck.message,
          },
        };
      }
    } else if (input.action === 'ready') {
      // Part E #3: Server-side gate — supplier must confirm prep delay before marking ready.
      if (
        typeof parsed.supplierExpectedDays !== 'number' ||
        !Number.isFinite(parsed.supplierExpectedDays) ||
        parsed.supplierExpectedDays < 1
      ) {
        return {
          error:
            'Veuillez d’abord renseigner et confirmer le délai de préparation avant de marquer la commande « Prête à être livrée ».',
          status: 409,
        };
      }
      if (!strOrNull(parsed.supplierReadyAt)) {
        if (!strOrNull(parsed.supplierReadAt)) {
          updated.supplierReadAt = input.nowIso;
        }
        updated.supplierReadyAt = input.nowIso;
        const prevReceipt =
          parsed.receipt && typeof parsed.receipt === 'object'
            ? ({...(parsed.receipt as AnyRecord)})
            : {};
        const prevEvents = Array.isArray(prevReceipt.events) ? prevReceipt.events : [];
        const readyEvent = {
          id: `trk-${crypto.randomUUID()}`,
          date: input.nowIso,
          label: `Prête à être livrée (confirmée par ${input.session.actorName})`,
          authorName: input.session.actorName,
        };
        updated.receipt = {
          ...prevReceipt,
          status: prevReceipt.status === 'creee' ? 'en_preparation' : prevReceipt.status || 'en_preparation',
          events: [readyEvent, ...prevEvents],
        };
        updated.history = [
          {
            id: `his-${crypto.randomUUID()}`,
            timestamp: input.nowIso,
            author: {
              id: input.session.actorId,
              name: input.session.actorName,
              role: 'fournisseur',
              roleLabel: input.session.actorRoleLabel,
              phone: '',
              email: '',
              initials:
                input.session.actorName
                  .split(/\s+/)
                  .map((p) => p[0] || '')
                  .join('')
                  .slice(0, 2)
                  .toUpperCase() || 'FR',
              supplierId: input.session.supplierId,
            },
            action: 'expedition',
            actionLabel: 'Prête à être livrée (fournisseur)',
            fromStatus: row.status,
            toStatus: row.status,
            details: `Mise à disposition confirmée par ${input.session.actorName}. Le transitaire peut désormais enlever la commande.`,
            internalOnly: false,
          },
          ...existingHistory,
        ];
        appendAuditLog({
          timestamp: input.nowIso,
          actorId: input.session.actorId,
          actorName: input.session.actorName,
          actorRole: 'fournisseur',
          actorRoleLabel: input.session.actorRoleLabel,
          action: 'supplier_ready',
          actionLabel: 'Commande prête à être livrée',
          orderId: row.id,
          orderNumber: row.order_number || '',
          estimationNumber: row.estimation_number || '',
          recipientRole: 'supplier',
          recipientId: input.session.supplierId,
          details: 'Transférée au transitaire (À récupérer activé).',
        });
      }
    } else if (input.action === 'message') {
      const msg = input.payload.message;
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        return {error: 'Message invalide.', status: 400};
      }
      const m = msg as AnyRecord;
      const content = typeof m.content === 'string' ? m.content.trim().slice(0, 5000) : '';
      if (!content) return {error: 'Le message est vide.', status: 400};
      const safeMsg: AnyRecord = {
        id: typeof m.id === 'string' && m.id.length <= 80 ? m.id : `msg-${crypto.randomUUID()}`,
        timestamp: typeof m.timestamp === 'string' ? m.timestamp : input.nowIso,
        senderSide: 'supplier',
        sender: {
          id: input.session.actorId,
          name: input.session.actorName,
          role: 'fournisseur',
          roleLabel: input.session.actorRoleLabel,
          phone: '',
          email: '',
          initials:
            input.session.actorName
              .split(/\s+/)
              .map((p) => p[0] || '')
              .join('')
              .slice(0, 2)
              .toUpperCase() || 'FR',
          supplierId: input.session.supplierId,
          ...(m.sender && typeof m.sender === 'object' && typeof (m.sender as AnyRecord).avatarUrl === 'string'
            ? {avatarUrl: (m.sender as AnyRecord).avatarUrl}
            : {}),
        },
        content,
        originalText: typeof m.originalText === 'string' ? m.originalText.slice(0, 5000) : content,
        ...(typeof m.translatedText === 'string' ? {translatedText: m.translatedText.slice(0, 5000)} : {translatedText: null}),
        ...(typeof m.sourceLang === 'string' ? {sourceLang: m.sourceLang.slice(0, 20)} : {}),
        ...(typeof m.targetLang === 'string' ? {targetLang: m.targetLang.slice(0, 20)} : {}),
        ...(typeof m.translationStatus === 'string' ? {translationStatus: m.translationStatus.slice(0, 30)} : {}),
        ...(typeof m.translationErrorCode === 'string' ? {translationErrorCode: m.translationErrorCode.slice(0, 30)} : {}),
      };
      updated.messages = [...existingMessages, safeMsg];
      updated.unreadForInternal =
        (typeof parsed.unreadForInternal === 'number' ? parsed.unreadForInternal : 0) + 1;
      updated.unreadForSupplier = 0;
    } else if (input.action === 'logistics') {
      return {
        error: 'Le suivi transport et la logistique sont gérés exclusivement par le transitaire.',
        status: 403,
      };
    } else if (input.action === 'return') {
      const reason =
        typeof input.payload.reason === 'string' ? input.payload.reason.trim().slice(0, 1000) : '';
      if (!reason) return {error: 'Le motif de retour est requis.', status: 400};
      nextStatus = 'retourne';
      updated.previousStatus = row.status;
      updated.status = nextStatus;
      updated.returnReason = reason;
      const returnAuthor = {
        id: input.session.actorId,
        name: input.session.actorName,
        role: 'fournisseur',
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials:
          input.session.actorName
            .split(/\s+/)
            .map((p) => p[0] || '')
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'FR',
        supplierId: input.session.supplierId,
      };
      updated.messages = [
        ...existingMessages,
        {
          id: `msg-${crypto.randomUUID()}`,
          timestamp: input.nowIso,
          senderSide: 'supplier',
          sender: returnAuthor,
          content: `Retour du dossier : ${reason}`,
        },
      ];
      updated.unreadForInternal =
        (typeof parsed.unreadForInternal === 'number' ? parsed.unreadForInternal : 0) + 1;
      updated.history = [
        {
          id: `his-${crypto.randomUUID()}`,
          timestamp: input.nowIso,
          author: returnAuthor,
          action: 'retour',
          actionLabel: 'Commande retournée par le fournisseur',
          fromStatus: row.status,
          toStatus: 'retourne',
          details: reason,
        },
        ...existingHistory,
      ];
    }

    db.prepare(
      'UPDATE orders SET status = ?, data_json = ?, updated_at = ? WHERE id = ?',
    ).run(nextStatus, JSON.stringify(updated), input.nowIso, row.id);

    const refreshed = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(row.id) as unknown as OrderRow;
    return hydrateFullOrder(db, refreshed);
  });
}

interface CustomerCallRow {
  id: string;
  order_id: string;
  order_number: string | null;
  estimation_number: string;
  customer_id: string;
  customer_name: string;
  phone: string;
  outcome: string;
  other_label: string | null;
  callback_at: string | null;
  reminder_enabled: number;
  reminder_minutes_before: number | null;
  reminder_at: string | null;
  note: string | null;
  caller_id: string;
  caller_name: string;
  caller_role: string;
  caller_role_label: string;
  caller_initials: string;
  caller_avatar_url: string | null;
  called_at: string;
  corrections_json: string;
}

function rowToCallEntry(row: CustomerCallRow): CallLogEntry {
  const corrections = parseJsonSafe<CallCorrectionNote[]>(row.corrections_json, []);
  return {
    id: row.id,
    orderId: row.order_id,
    ...(row.order_number ? {orderNumber: row.order_number} : {}),
    estimationNumber: row.estimation_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    phone: row.phone,
    outcome: row.outcome as CallOutcome,
    ...(row.other_label ? {otherLabel: row.other_label} : {}),
    ...(row.callback_at ? {callbackAt: row.callback_at} : {}),
    reminderEnabled: Boolean(row.reminder_enabled),
    ...(row.reminder_minutes_before != null
      ? {reminderMinutesBefore: row.reminder_minutes_before}
      : {}),
    ...(row.reminder_at ? {reminderAt: row.reminder_at} : {}),
    ...(row.note ? {note: row.note} : {}),
    callerId: row.caller_id,
    callerName: row.caller_name,
    callerRole: row.caller_role,
    callerRoleLabel: row.caller_role_label,
    callerInitials: row.caller_initials,
    ...(row.caller_avatar_url ? {callerAvatarUrl: row.caller_avatar_url} : {}),
    calledAt: row.called_at,
    corrections: Array.isArray(corrections) ? corrections : [],
  };
}

function computeInitialsServer(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function listCustomerCalls(options?: {
  customerId?: string;
  orderId?: string;
  limit?: number;
}): CallLogEntry[] {
  const db = getDb();
  const limit = Math.max(1, Math.min(options?.limit ?? 500, 2000));
  if (options?.customerId) {
    const rows = db
      .prepare('SELECT * FROM customer_calls WHERE customer_id = ? ORDER BY called_at DESC LIMIT ?')
      .all(options.customerId, limit) as unknown as CustomerCallRow[];
    return rows.map(rowToCallEntry);
  }
  if (options?.orderId) {
    const rows = db
      .prepare('SELECT * FROM customer_calls WHERE order_id = ? ORDER BY called_at DESC LIMIT ?')
      .all(options.orderId, limit) as unknown as CustomerCallRow[];
    return rows.map(rowToCallEntry);
  }
  const rows = db
    .prepare('SELECT * FROM customer_calls ORDER BY called_at DESC LIMIT ?')
    .all(limit) as unknown as CustomerCallRow[];
  return rows.map(rowToCallEntry);
}

export function createCustomerCallInDb(input: {
  orderId: string;
  orderNumber?: string;
  estimationNumber: string;
  customerId: string;
  customerName: string;
  phone: string;
  outcome: CallOutcome;
  otherLabel?: string;
  callbackAt?: string;
  reminderEnabled: boolean;
  reminderMinutesBefore?: number;
  note?: string;
  callerInitials?: string;
  callerAvatarUrl?: string;
  session: SessionPayload;
  nowIso: string;
}): CallLogEntry {
  const id = `call-${crypto.randomUUID()}`;
  const initials = input.callerInitials?.trim().slice(0, 3) || computeInitialsServer(input.session.actorName);
  const avatarUrl =
    input.callerAvatarUrl &&
    (input.callerAvatarUrl.startsWith('/') || input.callerAvatarUrl.startsWith('https://'))
      ? input.callerAvatarUrl.slice(0, 300)
      : null;
  const reminderAt =
    input.reminderEnabled && input.callbackAt
      ? computeReminderAtIso(input.callbackAt, input.reminderMinutesBefore) ?? null
      : null;

  return runInTransaction((db) => {
    db.prepare(`
      INSERT INTO customer_calls (
        id, order_id, order_number, estimation_number, customer_id, customer_name, phone,
        outcome, other_label, callback_at, reminder_enabled, reminder_minutes_before, reminder_at,
        note, caller_id, caller_name, caller_role, caller_role_label, caller_initials,
        caller_avatar_url, called_at, corrections_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')
    `).run(
      id,
      input.orderId,
      strOrNull(input.orderNumber),
      input.estimationNumber,
      input.customerId,
      input.customerName,
      input.phone,
      input.outcome,
      strOrNull(input.otherLabel),
      strOrNull(input.callbackAt),
      input.reminderEnabled ? 1 : 0,
      input.reminderMinutesBefore ?? null,
      reminderAt,
      strOrNull(input.note),
      input.session.actorId,
      input.session.actorName,
      input.session.role,
      input.session.actorRoleLabel,
      initials,
      avatarUrl,
      input.nowIso,
    );

    const outcomeLabel = getCallOutcomeLabel(input.outcome, input.otherLabel);
    const detailsParts = [
      `Client : ${input.customerName || '—'}`,
      input.phone ? `Tél. ${input.phone}` : 'Sans numéro',
      `Résultat : ${outcomeLabel}`,
    ];
    if (input.callbackAt) {
      detailsParts.push(`Rappel prévu : ${input.callbackAt}`);
    }
    if (input.note?.trim()) {
      detailsParts.push(`Note : ${input.note.trim()}`);
    }

    db.prepare(`
      INSERT INTO access_audit_log (
        id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
        action, action_label, order_id, order_number, estimation_number,
        recipient_role, recipient_id, details, changes_json
      ) VALUES (?, ?, ?, ?, ?, ?, 'customer_call', 'Appel client enregistré', ?, ?, ?, NULL, NULL, ?, NULL)
    `).run(
      `aud-${crypto.randomUUID()}`,
      input.nowIso,
      input.session.actorId,
      input.session.actorName,
      input.session.role,
      input.session.actorRoleLabel,
      input.orderId,
      input.orderNumber || '',
      input.estimationNumber || '',
      detailsParts.join(' · ').slice(0, 1000),
    );

    // Append to order history if order still exists (without failing if archived/deleted).
    const orderRow = db
      .prepare('SELECT id, status, data_json FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as {id: string; status: string; data_json: string} | undefined;
    if (orderRow) {
      const parsed = parseJsonSafe<AnyRecord>(orderRow.data_json, {id: orderRow.id});
      const existingHistory = Array.isArray(parsed.history) ? parsed.history : [];
      parsed.history = [
        {
          id: `his-${crypto.randomUUID()}`,
          timestamp: input.nowIso,
          author: {
            id: input.session.actorId,
            name: input.session.actorName,
            role: input.session.role,
            roleLabel: input.session.actorRoleLabel,
            phone: '',
            email: '',
            initials,
            ...(avatarUrl ? {avatarUrl} : {}),
          },
          action: 'appel',
          actionLabel: `Appel client · ${outcomeLabel}`,
          fromStatus: orderRow.status,
          toStatus: orderRow.status,
          details: detailsParts.join(' · ').slice(0, 500),
          internalOnly: true,
        },
        ...existingHistory,
      ];
      db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(parsed),
        input.nowIso,
        orderRow.id,
      );
    }

    const row = db
      .prepare('SELECT * FROM customer_calls WHERE id = ?')
      .get(id) as unknown as CustomerCallRow;
    return rowToCallEntry(row);
  });
}

export function addCallCorrectionInDb(input: {
  callId: string;
  text: string;
  callerInitials?: string;
  callerAvatarUrl?: string;
  session: SessionPayload;
  nowIso: string;
}): CallLogEntry | null {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM customer_calls WHERE id = ?')
      .get(input.callId) as unknown as CustomerCallRow | undefined;
    if (!row) return null;

    const existing = parseJsonSafe<CallCorrectionNote[]>(row.corrections_json, []);
    const initials =
      input.callerInitials?.trim().slice(0, 3) || computeInitialsServer(input.session.actorName);
    const avatarUrl =
      input.callerAvatarUrl &&
      (input.callerAvatarUrl.startsWith('/') || input.callerAvatarUrl.startsWith('https://'))
        ? input.callerAvatarUrl.slice(0, 300)
        : undefined;

    const note: CallCorrectionNote = {
      id: `cor-${crypto.randomUUID()}`,
      text: input.text,
      authorId: input.session.actorId,
      authorName: input.session.actorName,
      authorRole: input.session.role,
      authorRoleLabel: input.session.actorRoleLabel,
      authorInitials: initials,
      ...(avatarUrl ? {authorAvatarUrl: avatarUrl} : {}),
      createdAt: input.nowIso,
    };

    const nextCorrections = [...(Array.isArray(existing) ? existing : []), note];
    db.prepare('UPDATE customer_calls SET corrections_json = ? WHERE id = ?').run(
      JSON.stringify(nextCorrections),
      row.id,
    );

    db.prepare(`
      INSERT INTO access_audit_log (
        id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
        action, action_label, order_id, order_number, estimation_number,
        recipient_role, recipient_id, details, changes_json
      ) VALUES (?, ?, ?, ?, ?, ?, 'customer_call_correction', 'Note de correction d’appel', ?, ?, ?, NULL, NULL, ?, NULL)
    `).run(
      `aud-${crypto.randomUUID()}`,
      input.nowIso,
      input.session.actorId,
      input.session.actorName,
      input.session.role,
      input.session.actorRoleLabel,
      row.order_id,
      row.order_number || '',
      row.estimation_number || '',
      `Client : ${row.customer_name || '—'} · Correction : ${input.text}`.slice(0, 1000),
    );

    const updated = db
      .prepare('SELECT * FROM customer_calls WHERE id = ?')
      .get(row.id) as unknown as CustomerCallRow;
    return rowToCallEntry(updated);
  });
}

const MARGIN_SETTINGS_META_KEY = 'margin_risk_settings';

export function getMarginRiskSettingsFromDb(): MarginRiskSettings {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(MARGIN_SETTINGS_META_KEY) as {value: string} | undefined;
  if (!row) return {...DEFAULT_MARGIN_RISK_SETTINGS};
  return normalizeMarginRiskSettings(parseJsonSafe<unknown>(row.value, DEFAULT_MARGIN_RISK_SETTINGS));
}

export function saveMarginRiskSettingsInDb(
  next: MarginRiskSettings,
): MarginRiskSettings {
  const normalized = normalizeMarginRiskSettings(next);
  const db = getDb();
  db.prepare(`
    INSERT INTO app_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(MARGIN_SETTINGS_META_KEY, JSON.stringify(normalized));
  return normalized;
}

export function getRawOrderForRiskCheck(orderId: string): AnyRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT data_json FROM orders WHERE id = ?')
    .get(orderId) as {data_json: string} | undefined;
  if (!row) return null;
  return parseJsonSafe<AnyRecord>(row.data_json, {});
}

export function recordRiskAlertInDb(input: {
  orderId: string;
  area: MarginRiskArea;
  riskLevel: MarginRiskLevel;
  session: SessionPayload;
  nowIso: string;
}): void {
  const db = getDb();
  const row = db
    .prepare('SELECT order_number, estimation_number FROM orders WHERE id = ?')
    .get(input.orderId) as {order_number: string | null; estimation_number: string | null} | undefined;
  const areaLabel = input.area === 'acompte' ? 'Acompte' : 'Remise';
  const colorLabel = input.riskLevel === 'red' ? 'rouge' : 'orange';
  db.prepare(`
    INSERT INTO access_audit_log (
      id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
      action, action_label, order_id, order_number, estimation_number,
      recipient_role, recipient_id, details, changes_json
    ) VALUES (?, ?, ?, ?, ?, ?, 'risk_alert_shown', ?, ?, ?, ?, NULL, NULL, ?, NULL)
  `).run(
    `aud-${crypto.randomUUID()}`,
    input.nowIso,
    input.session.actorId,
    input.session.actorName,
    input.session.role,
    input.session.actorRoleLabel,
    `Alerte ${colorLabel} affichée (${areaLabel})`,
    input.orderId,
    row?.order_number || '',
    row?.estimation_number || '',
    `Avertissement de risque ${colorLabel} affiché à ${input.session.actorName} sur la zone « ${areaLabel} ».`,
  );
}

export function recordRiskApprovalRequestInDb(input: {
  orderId: string;
  area: MarginRiskArea | 'les_deux';
  note?: string;
  depositMode?: 'percent' | 'amount';
  depositValue?: number;
  session: SessionPayload;
  nowIso: string;
}): boolean {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return false;
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const prevHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const areaText =
      input.area === 'les_deux'
        ? 'Acompte et remise'
        : input.area === 'acompte'
          ? 'Acompte'
          : 'Remise';

    const alertEntry: AnyRecord = {
      id: `h-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        initials: input.session.actorName.slice(0, 2).toUpperCase(),
      },
      action: 'alerte_risque',
      actionLabel: `Alerte rouge affichée — ${areaText}`,
      fromStatus: row.status,
      toStatus: 'en_attente_validation_admin',
      details: `${input.session.actorName} a été averti d’un risque élevé (badge rouge) sur : ${areaText}.`,
      internalOnly: true,
    };

    const cleanNote = (input.note || '').trim().slice(0, 600);
    const reqEntry: AnyRecord = {
      id: `h-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date(Date.parse(input.nowIso) + 100).toISOString(),
      author: alertEntry.author,
      action: 'validation_admin',
      actionLabel: 'Validation administrateur demandée',
      fromStatus: row.status,
      toStatus: 'en_attente_validation_admin',
      details: cleanNote
        ? `Dossier bloqué en attente de validation d’un administrateur (${areaText}). Justification : ${cleanNote}`
        : `Dossier bloqué en attente de validation d’un administrateur (${areaText}).`,
      internalOnly: true,
    };

    const nextData: AnyRecord = {
      ...parsed,
      status: 'en_attente_validation_admin',
      lastRiskLevel: 'red',
      adminApproval: {
        status: 'pending',
        reason: input.area,
        requestedBy: input.session.actorName,
        requestedAt: input.nowIso,
        riskLevel: 'red',
        ...(cleanNote ? {requestNote: cleanNote} : {}),
        ...(input.depositMode ? {requestedDepositMode: input.depositMode} : {}),
        ...(input.depositValue ? {requestedDepositValue: input.depositValue} : {}),
      },
      history: [reqEntry, alertEntry, ...prevHistory],
      updatedAt: input.nowIso,
    };

    db.prepare('UPDATE orders SET status = ?, data_json = ?, updated_at = ? WHERE id = ?').run(
      'en_attente_validation_admin',
      JSON.stringify(nextData),
      input.nowIso,
      row.id,
    );

    db.prepare(`
      INSERT INTO access_audit_log (
        id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
        action, action_label, order_id, order_number, estimation_number,
        recipient_role, recipient_id, details, changes_json
      ) VALUES (?, ?, ?, ?, ?, ?, 'risk_approval_requested', 'Validation administrateur demandée', ?, ?, ?, NULL, NULL, ?, NULL)
    `).run(
      `aud-${crypto.randomUUID()}`,
      input.nowIso,
      input.session.actorId,
      input.session.actorName,
      input.session.role,
      input.session.actorRoleLabel,
      row.id,
      row.order_number || '',
      row.estimation_number || '',
      `Zone : ${areaText} · badge rouge affiché à ${input.session.actorName}.`,
    );
    return true;
  });
}

export function recordRiskApprovalDecisionInDb(input: {
  orderId: string;
  decision: 'approved' | 'rejected';
  comment?: string;
  session: SessionPayload;
  nowIso: string;
}): boolean {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return false;
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const prevHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const prevApproval =
      parsed.adminApproval && typeof parsed.adminApproval === 'object'
        ? (parsed.adminApproval as AnyRecord)
        : {};
    const nextStatus = 'en_attente';
    const label =
      input.decision === 'approved'
        ? 'Validation administrateur accordée'
        : 'Validation administrateur refusée';
    const cleanComment = (input.comment || '').trim();

    const defaultDecisionDetails =
      input.decision === 'rejected'
        ? 'L’administrateur a refusé la demande.'
        : `Validation accordée par ${input.session.actorName}.`;
    const entry: AnyRecord = {
      id: `h-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        initials: input.session.actorName.slice(0, 2).toUpperCase(),
      },
      action: 'validation_admin',
      actionLabel: label,
      fromStatus: row.status,
      toStatus: nextStatus,
      details: cleanComment
        ? input.decision === 'rejected'
          ? `L’administrateur a refusé la demande — ${cleanComment}`
          : `${input.session.actorName} — ${cleanComment}`
        : defaultDecisionDetails,
      internalOnly: true,
    };

    const paymentCfg =
      parsed.paymentConfig && typeof parsed.paymentConfig === 'object'
        ? (parsed.paymentConfig as AnyRecord)
        : {};
    const rejMode =
      input.decision === 'rejected'
        ? (prevApproval.requestedDepositMode as string | undefined) ||
          (paymentCfg.depositMode as string | undefined)
        : undefined;
    const rejValRaw =
      input.decision === 'rejected'
        ? Number(prevApproval.requestedDepositValue ?? paymentCfg.depositValue ?? 0)
        : 0;

    const nextData: AnyRecord = {
      ...parsed,
      status: nextStatus,
      adminApproval: {
        ...prevApproval,
        status: input.decision,
        decidedBy: input.session.actorName,
        decidedAt: input.nowIso,
        ...(cleanComment ? {comment: cleanComment} : {}),
        ...(input.decision === 'rejected' && rejMode && rejValRaw > 0
          ? {rejectedDepositMode: rejMode, rejectedDepositValue: rejValRaw}
          : {}),
      },
      history: [entry, ...prevHistory],
      updatedAt: input.nowIso,
    };

    db.prepare('UPDATE orders SET status = ?, data_json = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      JSON.stringify(nextData),
      input.nowIso,
      row.id,
    );

    db.prepare(`
      INSERT INTO access_audit_log (
        id, timestamp, actor_id, actor_name, actor_role, actor_role_label,
        action, action_label, order_id, order_number, estimation_number,
        recipient_role, recipient_id, details, changes_json
      ) VALUES (?, ?, ?, ?, ?, ?, 'risk_approval_decided', ?, ?, ?, ?, NULL, NULL, ?, NULL)
    `).run(
      `aud-${crypto.randomUUID()}`,
      input.nowIso,
      input.session.actorId,
      input.session.actorName,
      input.session.role,
      input.session.actorRoleLabel,
      label,
      row.id,
      row.order_number || '',
      row.estimation_number || '',
      cleanComment || label,
    );
    return true;
  });
}

const TRACKING_PRESETS_META_KEY = 'tracking_presets';

export function getTrackingPresetsFromDb(): string[] {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(TRACKING_PRESETS_META_KEY) as {value: string} | undefined;
  if (!row) return [...DEFAULT_TRACKING_PRESETS];
  const parsed = parseJsonSafe<unknown>(row.value, null);
  if (!Array.isArray(parsed)) return [...DEFAULT_TRACKING_PRESETS];
  const cleaned = parsed
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 60));
  return cleaned.length > 0 ? Array.from(new Set(cleaned)).slice(0, 30) : [...DEFAULT_TRACKING_PRESETS];
}

export function saveTrackingPresetsInDb(presets: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      presets
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 60)),
    ),
  ).slice(0, 30);
  const next = cleaned.length > 0 ? cleaned : [...DEFAULT_TRACKING_PRESETS];
  const db = getDb();
  db.prepare(`
    INSERT INTO app_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(TRACKING_PRESETS_META_KEY, JSON.stringify(next));
  return next;
}

function buildRentalCandidates(db: DatabaseSync): RentalOverlapCandidate[] {
  const rows = db
    .prepare("SELECT * FROM orders WHERE mode = 'location'")
    .all() as unknown as OrderRow[];
  const candidates: RentalOverlapCandidate[] = [];
  for (const r of rows) {
    const data = parseJsonSafe<AnyRecord>(r.data_json, {id: r.id});
    const period = data.rentalPeriod as AnyRecord | undefined;
    if (!period || typeof period.startDate !== 'string' || typeof period.endDate !== 'string') continue;
    const startMs = parseRentalDateTimeMs(period.startDate, String(period.startTime || '09:00'));
    let endMs = parseRentalDateTimeMs(period.endDate, String(period.endTime || '18:00'));
    const exts = Array.isArray(data.rentalExtensions) ? (data.rentalExtensions as AnyRecord[]) : [];
    const activeExt = exts.find(
      (e) => e.status === 'approved_hold' || e.status === 'awaiting_bank_check',
    );
    if (activeExt && typeof activeExt.requestedEndDate === 'string') {
      const extEndMs = parseRentalDateTimeMs(
        activeExt.requestedEndDate,
        String(activeExt.requestedEndTime || '18:00'),
      );
      if (Number.isFinite(extEndMs) && extEndMs > endMs) endMs = extEndMs;
    }
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    const products = Array.isArray(data.products) ? (data.products as AnyRecord[]) : [];
    const productRefs = products
      .map((p) => String(p.reference || p.id || '').trim())
      .filter(Boolean);
    candidates.push({
      id: r.id,
      number: String(r.order_number || data.number || r.id),
      status: r.status,
      mode: r.mode,
      productRefs,
      startMs,
      endMs,
      holdExpiresAt: activeExt && typeof activeExt.holdExpiresAt === 'string' ? activeExt.holdExpiresAt : undefined,
      extensionStatus: activeExt && typeof activeExt.status === 'string' ? activeExt.status : undefined,
    });
  }
  return candidates;
}

export function checkRentalAvailabilityInDb(input: {
  excludeOrderId: string;
  productRefs: string[];
  windowStartMs: number;
  windowEndMs: number;
}): {available: boolean; conflictOrderNumber?: string; reason?: string} {
  const db = getDb();
  const candidates = buildRentalCandidates(db);
  return findRentalConflict(input, candidates, Date.now());
}

export function applyRentalExtensionActionInDb(input: {
  orderId: string;
  action:
    | 'request'
    | 'approve'
    | 'reject'
    | 'mark_paid'
    | 'validate_payment'
    | 'refuse_payment'
    | 'revalidate_manual';
  extensionId?: string;
  requestedEndDate?: string;
  requestedEndTime?: string;
  extraDays?: number;
  extraAmountHT?: number;
  extraAmountTTC?: number;
  adminNote?: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord} | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Commande introuvable.', status: 404};
    if (row.mode !== 'location') {
      return {error: 'La prolongation est réservée aux commandes de location.', status: 400};
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const isClientOwner =
      input.session.role === 'client' &&
      Boolean(input.session.customerId) &&
      String(parsed.customerId || row.customer_id || '') === input.session.customerId;
    const isAdmin = input.session.role === 'admin';
    const isCommercial = input.session.role === 'commercial';

    if (input.action === 'request' || input.action === 'mark_paid') {
      if (!isClientOwner && !isAdmin && !isCommercial) {
        return {error: 'Accès non autorisé.', status: 403};
      }
    } else if (!isAdmin) {
      return {error: 'Action réservée à l’administrateur.', status: 403};
    }

    const period = (parsed.rentalPeriod || {}) as AnyRecord;
    const products = Array.isArray(parsed.products) ? (parsed.products as AnyRecord[]) : [];
    const productRefs = products
      .map((p) => String(p.reference || p.id || '').trim())
      .filter(Boolean);
    const oldStartMs = parseRentalDateTimeMs(
      String(period.startDate || ''),
      String(period.startTime || '09:00'),
    );
    const oldEndMs = parseRentalDateTimeMs(
      String(period.endDate || ''),
      String(period.endTime || '18:00'),
    );
    const candidates = buildRentalCandidates(db);
    const nowMs = Date.parse(input.nowIso);

    const exts: AnyRecord[] = Array.isArray(parsed.rentalExtensions)
      ? (parsed.rentalExtensions as AnyRecord[]).map((e) => ({...e}))
      : [];

    let historyLabel = '';
    let historyDetails = '';
    let nextPeriod: AnyRecord = {...period};

    if (input.action === 'request') {
      const reqEndDate = String(input.requestedEndDate || '').slice(0, 10);
      const reqEndTime = /^\d{2}:\d{2}$/.test(String(input.requestedEndTime || ''))
        ? String(input.requestedEndTime)
        : String(period.endTime || '18:00');
      const newEndMs = parseRentalDateTimeMs(reqEndDate, reqEndTime);
      if (!Number.isFinite(newEndMs) || newEndMs <= oldEndMs) {
        return {error: 'La nouvelle date de fin doit être postérieure à la fin actuelle.', status: 400};
      }
      const conflict = findRentalConflict(
        {excludeOrderId: row.id, productRefs, windowStartMs: oldEndMs, windowEndMs: newEndMs},
        candidates,
        nowMs,
      );
      if (!conflict.available) {
        return {error: conflict.reason || 'Indisponible, déjà loué sur ce créneau.', status: 409};
      }
      const extEntry: AnyRecord = {
        id: `ext-${crypto.randomUUID().slice(0, 8)}`,
        requestedEndDate: reqEndDate,
        requestedEndTime: reqEndTime,
        previousEndDate: String(period.endDate || ''),
        previousEndTime: String(period.endTime || '18:00'),
        extraDays: Math.max(1, Number(input.extraDays || 1)),
        extraAmountHT: Math.max(0, Number(input.extraAmountHT || 0)),
        extraAmountTTC: Math.max(0, Number(input.extraAmountTTC || 0)),
        status: 'pending',
        requestedAt: input.nowIso,
      };
      exts.unshift(extEntry);
      historyLabel = 'Demande de prolongation de location';
      historyDetails = `Prolongation demandée jusqu’au ${reqEndDate} à ${reqEndTime} (+${extEntry.extraDays} j · ${extEntry.extraAmountTTC} € TTC).`;
    } else {
      const target = exts.find((e) => e.id === input.extensionId) ?? exts[0];
      if (!target) return {error: 'Demande de prolongation introuvable.', status: 404};
      const reqEndMs = parseRentalDateTimeMs(
        String(target.requestedEndDate || ''),
        String(target.requestedEndTime || '18:00'),
      );

      if (input.action === 'approve') {
        const conflict = findRentalConflict(
          {excludeOrderId: row.id, productRefs, windowStartMs: oldEndMs, windowEndMs: reqEndMs},
          candidates,
          nowMs,
        );
        if (!conflict.available) {
          return {error: conflict.reason || 'Indisponible, déjà loué sur ce créneau.', status: 409};
        }
        const holdExpiresAt = new Date(nowMs + HOLD_DURATION_HOURS * 3_600_000).toISOString();
        target.status = 'approved_hold';
        target.decidedAt = input.nowIso;
        target.decidedBy = input.session.actorName;
        target.holdExpiresAt = holdExpiresAt;
        target.paymentUrl = `https://pay.pixiatech.fr/ext/${encodeURIComponent(String(target.id))}`;
        if (input.adminNote?.trim()) target.adminNote = input.adminNote.trim().slice(0, 400);
        historyLabel = 'Prolongation approuvée — Blocage 24 h activé';
        historyDetails = `Lien de paiement généré. Créneau bloqué 24 h jusqu’au ${holdExpiresAt}.`;
      } else if (input.action === 'reject') {
        target.status = 'rejected';
        target.decidedAt = input.nowIso;
        target.decidedBy = input.session.actorName;
        delete target.holdExpiresAt;
        if (input.adminNote?.trim()) target.adminNote = input.adminNote.trim().slice(0, 400);
        historyLabel = 'Prolongation refusée';
        historyDetails =
          typeof target.adminNote === 'string' && target.adminNote
            ? target.adminNote
            : 'Demande refusée par l’administrateur.';
      } else if (input.action === 'mark_paid') {
        const holdExpired =
          Boolean(target.holdExpiresAt) && Date.parse(String(target.holdExpiresAt)) < nowMs;
        if (holdExpired) {
          const conflict = findRentalConflict(
            {excludeOrderId: row.id, productRefs, windowStartMs: oldEndMs, windowEndMs: reqEndMs},
            candidates,
            nowMs,
          );
          if (!conflict.available) {
            target.status = 'expired';
            return {error: 'Indisponible, déjà loué sur ce créneau.', status: 409};
          }
        }
        target.status = 'awaiting_bank_check';
        target.clientMarkedPaidAt = input.nowIso;
        historyLabel = 'Client a déclaré « J’ai payé » (prolongation)';
        historyDetails = 'Créneau maintenu en attente de vérification bancaire administrateur.';
      } else if (input.action === 'validate_payment' || input.action === 'revalidate_manual') {
        const conflict = findRentalConflict(
          {
            excludeOrderId: row.id,
            productRefs,
            windowStartMs: Number.isFinite(oldStartMs) ? oldEndMs : oldEndMs,
            windowEndMs: reqEndMs,
          },
          candidates,
          nowMs,
        );
        if (!conflict.available) {
          return {error: conflict.reason || 'Indisponible, déjà loué sur ce créneau.', status: 409};
        }
        target.status = 'confirmed';
        target.bankValidatedAt = input.nowIso;
        target.bankValidatedBy = input.session.actorName;
        if (input.action === 'revalidate_manual') target.isManualRevalidation = true;
        delete target.holdExpiresAt;
        if (input.adminNote?.trim()) target.adminNote = input.adminNote.trim().slice(0, 400);
        nextPeriod = {
          ...nextPeriod,
          endDate: target.requestedEndDate,
          endTime: target.requestedEndTime,
        };
        historyLabel =
          input.action === 'revalidate_manual'
            ? 'Paiement tardif revalidé — Location prolongée'
            : 'Paiement prolongation validé — Durée mise à jour';
        historyDetails = `Nouvelle fin de location : ${target.requestedEndDate} à ${target.requestedEndTime}.`;
      } else if (input.action === 'refuse_payment') {
        target.status = 'rejected';
        target.bankValidatedAt = input.nowIso;
        target.bankValidatedBy = input.session.actorName;
        delete target.holdExpiresAt;
        if (input.adminNote?.trim()) target.adminNote = input.adminNote.trim().slice(0, 400);
        historyLabel = 'Paiement prolongation non confirmé — Créneau libéré';
        historyDetails =
          typeof target.adminNote === 'string' && target.adminNote
            ? target.adminNote
            : 'Refusé après vérification bancaire.';
      }
    }

    const existingHistory = Array.isArray(parsed.history) ? parsed.history : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: computeInitialsServer(input.session.actorName),
      },
      action: 'modification',
      actionLabel: historyLabel,
      fromStatus: row.status,
      toStatus: row.status,
      details: historyDetails,
      internalOnly: false,
    };

    const updatedOrder: AnyRecord = {
      ...parsed,
      rentalPeriod: nextPeriod,
      rentalExtensions: exts,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(updatedOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: historyLabel,
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: row.estimation_number || '',
      details: historyDetails,
    });

    const refreshed = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order};
  });
}

export function upsertUserDeviceInDb(input: {
  userId: string;
  role: string;
  token: string;
  platform: string;
  browser: string;
  enabled: boolean;
  nowIso: string;
}): {id: string; userId: string; role: string; platform: string; browser: string; enabled: boolean; lastSeenAt: string} {
  const db = getDb();
  const id = `dev_${crypto.createHash('sha256').update(`${input.userId}:${input.token}`).digest('hex').slice(0, 16)}`;
  db.prepare(`
    INSERT INTO user_devices (id, user_id, role, token, platform, browser, enabled, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      role = excluded.role,
      platform = excluded.platform,
      browser = excluded.browser,
      enabled = excluded.enabled,
      last_seen_at = excluded.last_seen_at
  `).run(
    id,
    input.userId,
    input.role,
    input.token.slice(0, 512),
    input.platform.slice(0, 32),
    input.browser.slice(0, 64),
    input.enabled ? 1 : 0,
    input.nowIso,
    input.nowIso,
  );
  return {
    id,
    userId: input.userId,
    role: input.role,
    platform: input.platform,
    browser: input.browser,
    enabled: input.enabled,
    lastSeenAt: input.nowIso,
  };
}

export function listUserDevicesInDb(userId: string): Array<{
  id: string;
  userId: string;
  role: string;
  platform: string;
  browser: string;
  enabled: boolean;
  createdAt: string;
  lastSeenAt: string;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, user_id, role, platform, browser, enabled, created_at, last_seen_at FROM user_devices WHERE user_id = ? ORDER BY last_seen_at DESC',
    )
    .all(userId) as unknown as Array<{
    id: string;
    user_id: string;
    role: string;
    platform: string;
    browser: string;
    enabled: number;
    created_at: string;
    last_seen_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    role: r.role,
    platform: r.platform,
    browser: r.browser,
    enabled: r.enabled === 1,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
  }));
}

function mapCustomerRow(row: {
  id: string;
  email: string | null;
  name: string | null;
  company: string | null;
  access_status: string;
  provisional_token: string | null;
  data_json: string;
  updated_at: string;
}): AnyRecord {
  const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
  return {
    ...parsed,
    id: row.id,
    email: row.email ?? String(parsed.email || ''),
    name: row.name ?? String(parsed.name || ''),
    company: row.company ?? (parsed.company ? String(parsed.company) : ''),
    accessStatus: row.access_status || String(parsed.accessStatus || 'provisional'),
    ...(row.provisional_token ? {provisionalToken: row.provisional_token} : {}),
  };
}

export function syncCustomersInDb(incomingCustomers: AnyRecord[]): AnyRecord[] {
  return runInTransaction((db) => {
    const existingRows = db
      .prepare('SELECT id, email, access_status FROM customers')
      .all() as unknown as Array<{id: string; email: string | null; access_status: string}>;
    const existingById = new Map<string, string>(
      existingRows.map((r) => [r.id, r.access_status]),
    );
    const activeEmails = new Set<string>(
      existingRows
        .filter((r) => r.access_status === 'active' && r.email)
        .map((r) => r.email!.trim().toLowerCase()),
    );
    const stmt = db.prepare(`
      INSERT INTO customers (
        id, email, name, company, access_status, provisional_token, data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        email = excluded.email,
        name = excluded.name,
        company = excluded.company,
        access_status = excluded.access_status,
        provisional_token = excluded.provisional_token,
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `);
    const nowIso = new Date().toISOString();
    for (const raw of incomingCustomers) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const id = strOrNull(raw.id);
      if (!id || id.length > 80) continue;
      const normalizedEmail = strOrNull(raw.email)?.trim().toLowerCase() ?? null;
      const prevStatus = existingById.get(id);
      const rawStatus =
        raw.accessStatus === 'active' || raw.accessStatus === 'disabled' || raw.accessStatus === 'provisional'
          ? raw.accessStatus
          : 'provisional';
      // Never revert an already server-activated account (matched by id or email) back to provisional.
      const isAlreadyActive =
        prevStatus === 'active' || (normalizedEmail ? activeEmails.has(normalizedEmail) : false);
      const effectiveStatus = isAlreadyActive && rawStatus !== 'active' ? 'active' : rawStatus;
      if (effectiveStatus === 'active' && normalizedEmail) {
        activeEmails.add(normalizedEmail);
      }
      const cleaned: AnyRecord = {
        ...raw,
        id,
        accessStatus: effectiveStatus,
        ...(effectiveStatus === 'active' ? {emailVerified: true, provisionalExpiresAt: undefined} : {}),
      };
      stmt.run(
        id,
        normalizedEmail,
        strOrNull(raw.name),
        strOrNull(raw.company),
        effectiveStatus,
        strOrNull(raw.provisionalToken),
        JSON.stringify(cleaned),
        nowIso,
      );
    }
    const rows = db.prepare('SELECT * FROM customers ORDER BY updated_at DESC').all() as unknown as Array<{
      id: string;
      email: string | null;
      name: string | null;
      company: string | null;
      access_status: string;
      provisional_token: string | null;
      data_json: string;
      updated_at: string;
    }>;
    return rows.map(mapCustomerRow);
  });
}

export function listCustomersInDb(): AnyRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM customers ORDER BY updated_at DESC').all() as unknown as Array<{
    id: string;
    email: string | null;
    name: string | null;
    company: string | null;
    access_status: string;
    provisional_token: string | null;
    data_json: string;
    updated_at: string;
  }>;
  return rows.map(mapCustomerRow);
}

export function getCustomerInDb(customerId: string): AnyRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as unknown as
    | {
        id: string;
        email: string | null;
        name: string | null;
        company: string | null;
        access_status: string;
        provisional_token: string | null;
        data_json: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapCustomerRow(row) : null;
}

export interface ClientAuthRecord {
  customerId: string;
  email: string;
  displayName: string;
  companyName?: string;
  avatarUrl?: string;
  accessStatus: string;
  passwordHash?: string;
}

function toClientAuthRecord(
  row: {
    id: string;
    email: string | null;
    name: string | null;
    company: string | null;
    access_status: string;
    data_json: string;
    password_hash?: string | null;
  },
): ClientAuthRecord {
  const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
  const email = (row.email ?? String(parsed.email || '')).trim().toLowerCase();
  const displayName =
    (row.name && row.name.trim()) ||
    strOrNull(parsed.name) ||
    (row.company && row.company.trim()) ||
    email ||
    'Client';
  const companyName = (row.company && row.company.trim()) || strOrNull(parsed.company) || undefined;
  const avatarUrl = strOrNull(parsed.avatarUrl) || undefined;
  return {
    customerId: row.id,
    email,
    displayName,
    ...(companyName ? {companyName} : {}),
    ...(avatarUrl ? {avatarUrl} : {}),
    accessStatus: row.access_status || String(parsed.accessStatus || 'provisional'),
    ...(row.password_hash ? {passwordHash: row.password_hash} : {}),
  };
}

export function findCustomerByEmailInDb(email: string): ClientAuthRecord | null {
  const db = getDb();
  const normalized = email.trim().toLowerCase();
  const row = db
    .prepare(
      'SELECT id, email, name, company, access_status, data_json FROM customers WHERE lower(email) = ? LIMIT 1',
    )
    .get(normalized) as unknown as
    | {
        id: string;
        email: string | null;
        name: string | null;
        company: string | null;
        access_status: string;
        data_json: string;
      }
    | undefined;
  return row ? toClientAuthRecord(row) : null;
}

export function getClientAuthByEmailInDb(email: string): ClientAuthRecord | null {
  const db = getDb();
  const normalized = email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT c.id, c.email, c.name, c.company, c.access_status, c.data_json, a.password_hash
       FROM client_auth_credentials a
       JOIN customers c ON c.id = a.customer_id
       WHERE lower(a.email) = ?
       LIMIT 1`,
    )
    .get(normalized) as unknown as
    | {
        id: string;
        email: string | null;
        name: string | null;
        company: string | null;
        access_status: string;
        data_json: string;
        password_hash: string;
      }
    | undefined;
  return row ? toClientAuthRecord(row) : null;
}

export function upsertClientPasswordInDb(
  customerId: string,
  email: string,
  passwordHash: string,
): boolean {
  return runInTransaction((db) => {
    const existing = db
      .prepare('SELECT id FROM customers WHERE id = ? LIMIT 1')
      .get(customerId) as unknown as {id: string} | undefined;
    if (!existing) return false;
    const nowIso = new Date().toISOString();
    const normalized = email.trim().toLowerCase();
    db.prepare(
      `INSERT INTO client_auth_credentials (customer_id, email, password_hash, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(customer_id) DO UPDATE SET
         email = excluded.email,
         password_hash = excluded.password_hash,
         updated_at = excluded.updated_at`,
    ).run(customerId, normalized, passwordHash, nowIso);
    return true;
  });
}

export function createClientMagicLinkInDb(
  id: string,
  customerId: string,
  email: string,
  tokenHash: string,
  expiresAtIso: string,
): void {
  const nowIso = new Date().toISOString();
  const normalized = email.trim().toLowerCase();
  runInTransaction((db) => {
    db.prepare('DELETE FROM client_magic_links WHERE expires_at <= ?').run(nowIso);
    db.prepare(
      `INSERT INTO client_magic_links (id, customer_id, email, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    ).run(id, customerId, normalized, tokenHash, expiresAtIso, nowIso);
  });
}

export function consumeClientMagicLinkInDb(
  tokenHash: string,
  nowIso: string,
): ClientAuthRecord | null {
  return runInTransaction((db) => {
    const link = db
      .prepare(
        `SELECT id, customer_id, expires_at, used_at
         FROM client_magic_links
         WHERE token_hash = ?
         LIMIT 1`,
      )
      .get(tokenHash) as unknown as
      | {id: string; customer_id: string; expires_at: string; used_at: string | null}
      | undefined;
    if (!link || link.used_at || link.expires_at <= nowIso) {
      return null;
    }
    const updated = db
      .prepare('UPDATE client_magic_links SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(nowIso, link.id);
    if (updated.changes !== 1) {
      return null;
    }
    const row = db
      .prepare(
        'SELECT id, email, name, company, access_status, data_json FROM customers WHERE id = ? LIMIT 1',
      )
      .get(link.customer_id) as unknown as
      | {
          id: string;
          email: string | null;
          name: string | null;
          company: string | null;
          access_status: string;
          data_json: string;
        }
      | undefined;
    return row ? toClientAuthRecord(row) : null;
  });
}

export function getCustomerByEmailFullInDb(email: string): AnyRecord | null {
  const db = getDb();
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const rows = db
    .prepare(
      'SELECT * FROM customers WHERE lower(email) = ? ORDER BY CASE WHEN access_status = \'active\' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1',
    )
    .all(normalized) as unknown as Array<{
    id: string;
    email: string | null;
    name: string | null;
    company: string | null;
    access_status: string;
    provisional_token: string | null;
    data_json: string;
    updated_at: string;
  }>;
  return rows[0] ? mapCustomerRow(rows[0]) : null;
}

export function getCustomerByProvisionalTokenInDb(token: string): AnyRecord | null {
  const db = getDb();
  const clean = token.trim();
  if (!clean || clean.length > 160) return null;
  const row = db
    .prepare('SELECT * FROM customers WHERE provisional_token = ? LIMIT 1')
    .get(clean) as unknown as
    | {
        id: string;
        email: string | null;
        name: string | null;
        company: string | null;
        access_status: string;
        provisional_token: string | null;
        data_json: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapCustomerRow(row) : null;
}

export function createOrReuseProvisionalCustomerInDb(input: {
  email: string;
  name?: string;
  company?: string;
  phone?: string;
  address?: string;
  billingAddress?: string;
  sameBillingAsShipping?: boolean;
  validityDays?: number;
  provisionalToken: string;
  customerIdCandidate: string;
}): {customer: AnyRecord; created: boolean} {
  const normalized = input.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const validityDays = Math.min(365, Math.max(1, Math.round(input.validityDays ?? 30)));
  const expiresIso = new Date(Date.now() + validityDays * 86400000).toISOString();

  return runInTransaction((db) => {
    const existingRows = db
      .prepare(
        `SELECT * FROM customers
         WHERE lower(email) = ?
         ORDER BY CASE WHEN access_status = 'active' THEN 0 ELSE 1 END, updated_at DESC
         LIMIT 1`,
      )
      .all(normalized) as unknown as Array<{
      id: string;
      email: string | null;
      name: string | null;
      company: string | null;
      access_status: string;
      provisional_token: string | null;
      data_json: string;
      updated_at: string;
    }>;

    const existingRow = existingRows[0];
    if (existingRow) {
      const existing = mapCustomerRow(existingRow);
      const keepActive = existing.accessStatus === 'active';
      const nextToken =
        typeof existing.provisionalToken === 'string' && existing.provisionalToken.trim()
          ? existing.provisionalToken.trim()
          : input.provisionalToken;
      const shipping = input.address?.trim() || String(existing.shippingAddress || '');
      const billing =
        (input.sameBillingAsShipping ? input.address : input.billingAddress)?.trim() ||
        String(existing.billingAddress || shipping);
      const updated: AnyRecord = {
        ...existing,
        email: normalized,
        name: input.name?.trim() || String(existing.name || 'Client'),
        company: input.company?.trim() || String(existing.company || ''),
        phone: input.phone?.trim() || String(existing.phone || ''),
        shippingAddress: shipping,
        billingAddress: billing,
        accessStatus: keepActive ? 'active' : String(existing.accessStatus || 'provisional'),
        provisionalToken: nextToken,
        emailVerified: keepActive ? true : Boolean(existing.emailVerified),
        ...(keepActive
          ? {provisionalExpiresAt: undefined}
          : existing.provisionalExpiresAt
            ? {}
            : {provisionalExpiresAt: expiresIso}),
        updatedAt: nowIso,
      };
      db.prepare(
        `UPDATE customers
         SET email = ?, name = ?, company = ?, access_status = ?, provisional_token = ?, data_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        normalized,
        strOrNull(updated.name),
        strOrNull(updated.company),
        String(updated.accessStatus),
        nextToken,
        JSON.stringify(updated),
        nowIso,
        existingRow.id,
      );
      return {customer: updated, created: false};
    }

    const shipping = input.address?.trim() || '';
    const billing = input.sameBillingAsShipping
      ? shipping
      : input.billingAddress?.trim() || shipping;
    const created: AnyRecord = {
      id: input.customerIdCandidate,
      email: normalized,
      name: input.name?.trim() || 'Client',
      company: input.company?.trim() || '',
      phone: input.phone?.trim() || '',
      billingAddress: billing,
      shippingAddress: shipping,
      emailVerified: false,
      accessStatus: 'provisional',
      provisionalToken: input.provisionalToken,
      provisionalExpiresAt: expiresIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.prepare(
      `INSERT INTO customers (id, email, name, company, access_status, provisional_token, data_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      input.customerIdCandidate,
      normalized,
      strOrNull(created.name),
      strOrNull(created.company),
      'provisional',
      input.provisionalToken,
      JSON.stringify(created),
      nowIso,
    );
    return {customer: created, created: true};
  });
}

function markCustomerAndOrdersEmailVerified(
  db: DatabaseSync,
  customerId: string,
  nowIso: string,
): AnyRecord | null {
  const row = db.prepare('SELECT * FROM customers WHERE id = ? LIMIT 1').get(customerId) as unknown as
    | {
        id: string;
        email: string | null;
        name: string | null;
        company: string | null;
        access_status: string;
        provisional_token: string | null;
        data_json: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;

  const existing = mapCustomerRow(row);
  const updatedCustomer: AnyRecord = {
    ...existing,
    emailVerified: true,
    emailVerifiedAt: String(existing.emailVerifiedAt || nowIso),
    updatedAt: nowIso,
  };
  db.prepare('UPDATE customers SET data_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(updatedCustomer),
    nowIso,
    row.id,
  );

  // Propagate emailVerified=true to any orders linked to this customer or email.
  const normalizedEmail = (row.email || String(existing.email || '')).trim().toLowerCase();
  const orderRows = db
    .prepare('SELECT id, customer_id, data_json FROM orders')
    .all() as unknown as Array<{id: string; customer_id: string | null; data_json: string}>;
  const updateOrderStmt = db.prepare(
    'UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?',
  );
  for (const orderRow of orderRows) {
    const parsed = parseJsonSafe<AnyRecord>(orderRow.data_json, {});
    const clientObj =
      parsed.client && typeof parsed.client === 'object' && !Array.isArray(parsed.client)
        ? (parsed.client as AnyRecord)
        : null;
    const orderEmail = clientObj ? String(clientObj.email || '').trim().toLowerCase() : '';
    const matches =
      orderRow.customer_id === row.id ||
      (normalizedEmail.length > 0 && orderEmail === normalizedEmail);
    if (!matches || !clientObj || clientObj.emailVerified === true) continue;
    const nextOrder: AnyRecord = {
      ...parsed,
      client: {
        ...clientObj,
        emailVerified: true,
      },
      updatedAt: nowIso,
    };
    updateOrderStmt.run(JSON.stringify(nextOrder), nowIso, orderRow.id);
  }

  return updatedCustomer;
}

export function consumeEmailVerificationLinkInDb(
  tokenHash: string,
  nowIso: string,
): {status: 'ok'; customer: AnyRecord} | {status: 'invalid' | 'expired' | 'disabled'} {
  return runInTransaction((db) => {
    const link = db
      .prepare(
        `SELECT id, customer_id, expires_at, used_at
         FROM client_magic_links
         WHERE token_hash = ?
         LIMIT 1`,
      )
      .get(tokenHash) as unknown as
      | {id: string; customer_id: string; expires_at: string; used_at: string | null}
      | undefined;
    if (!link) return {status: 'invalid'};
    if (link.expires_at <= nowIso) return {status: 'expired'};

    const row = db
      .prepare('SELECT id, access_status FROM customers WHERE id = ? LIMIT 1')
      .get(link.customer_id) as unknown as {id: string; access_status: string} | undefined;
    if (!row) return {status: 'invalid'};
    if (row.access_status === 'disabled') return {status: 'disabled'};

    // Consume atomically on first valid click. Even if clicked a second time,
    // allow graceful redirect to the already-verified customer space.
    if (!link.used_at) {
      db.prepare('UPDATE client_magic_links SET used_at = ? WHERE id = ? AND used_at IS NULL').run(
        nowIso,
        link.id,
      );
    }

    const updatedCustomer = markCustomerAndOrdersEmailVerified(db, link.customer_id, nowIso);
    if (!updatedCustomer) return {status: 'invalid'};
    return {status: 'ok', customer: updatedCustomer};
  });
}

function activateCustomerWithDb(
  db: DatabaseSync,
  customerId: string | null,
  customerEmail: string | null,
  nowIso: string,
): AnyRecord | null {
  let row:
    | {
        id: string;
        email: string | null;
        name: string | null;
        company: string | null;
        access_status: string;
        provisional_token: string | null;
        data_json: string;
        updated_at: string;
      }
    | undefined;
  if (customerId) {
    row = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as unknown as typeof row;
  }
  if (!row && customerEmail) {
    row = db
      .prepare('SELECT * FROM customers WHERE lower(email) = ?')
      .get(customerEmail.trim().toLowerCase()) as unknown as typeof row;
  }
  if (!row || row.access_status === 'active') return row ? mapCustomerRow(row) : null;
  const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
  const nextData: AnyRecord = {
    ...parsed,
    accessStatus: 'active',
    activatedAt: strOrNull(parsed.activatedAt) || nowIso,
  };
  db.prepare(
    'UPDATE customers SET access_status = ?, data_json = ?, updated_at = ? WHERE id = ?',
  ).run('active', JSON.stringify(nextData), nowIso, row.id);
  return {
    ...nextData,
    id: row.id,
    email: row.email ?? String(nextData.email || ''),
    name: row.name ?? String(nextData.name || ''),
    company: row.company ?? String(nextData.company || ''),
    accessStatus: 'active',
  };
}

function computeOrderTotalsServer(order: AnyRecord): {
  totalHT: number;
  totalTTC: number;
  paidTTC: number;
  refundedTTC: number;
  netPaidTTC: number;
  remainingTTC: number;
  isFullyPaid: boolean;
} {
  const products = Array.isArray(order.products) ? (order.products as AnyRecord[]) : [];
  const productsSubtotalHT = products.reduce((sum, p) => {
    const qty = Math.max(0, Number(p.quantity ?? 0));
    const unitHT = Math.max(0, Number(p.salePriceHT ?? p.unitPriceHT ?? 0));
    const disc = Math.min(100, Math.max(0, Number(p.discountPercent ?? 0)));
    const gross = qty * unitHT;
    return sum + Math.max(0, gross - (gross * disc) / 100);
  }, 0);
  const globalDiscType = String(order.globalDiscountType ?? 'percent');
  const globalDiscVal = Math.max(0, Number(order.globalDiscountValue ?? 0));
  const rawDiscount =
    globalDiscType === 'percent'
      ? productsSubtotalHT * (Math.min(100, globalDiscVal) / 100)
      : globalDiscVal;
  const globalDiscountHT = Math.min(productsSubtotalHT, rawDiscount);
  const netProductsHT = Math.max(0, productsSubtotalHT - globalDiscountHT);
  const shippingFeeHT = Math.max(0, Number(order.shippingFeeHT ?? 0));
  const installationFeeHT = Math.max(0, Number(order.installationFeeHT ?? 0));
  const totalHT = Math.round(Math.max(0, netProductsHT + shippingFeeHT + installationFeeHT) * 100) / 100;
  const vatRate =
    typeof order.vatRate === 'number' && Number.isFinite(order.vatRate) ? order.vatRate : 0.2;
  const totalTTC = Math.round(totalHT * (1 + vatRate) * 100) / 100;
  const payments = Array.isArray(order.payments) ? (order.payments as AnyRecord[]) : [];
  let paidTTC = 0;
  let refundedTTC = 0;
  for (const tx of payments) {
    const amount = Number(tx.amountTTC ?? 0);
    if (tx.kind === 'paiement') paidTTC += amount;
    if (tx.kind === 'remboursement') refundedTTC += amount;
  }
  paidTTC = Math.round(paidTTC * 100) / 100;
  refundedTTC = Math.round(refundedTTC * 100) / 100;
  const netPaidTTC = Math.round(Math.max(0, paidTTC - refundedTTC) * 100) / 100;
  const remainingTTC = Math.round(Math.max(0, totalTTC - netPaidTTC) * 100) / 100;
  return {
    totalHT,
    totalTTC,
    paidTTC,
    refundedTTC,
    netPaidTTC,
    remainingTTC,
    isFullyPaid: totalTTC > 0 && remainingTTC <= 0.01,
  };
}

export function declareOrderPaymentInDb(input: {
  orderId: string;
  requestId?: string;
  note?: string;
  proof?: unknown;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; requestId: string} | {error: string; status: number} {
  let validatedProof: PaymentProofAttachment | undefined;
  if (input.proof !== undefined && input.proof !== null) {
    if (typeof input.proof !== 'object' || Array.isArray(input.proof)) {
      return {error: 'Justificatif de paiement invalide.', status: 400};
    }
    const rawProof = input.proof as Record<string, unknown>;
    if (!isValidProofDataUrl(rawProof.dataUrl)) {
      return {
        error: 'Format de justificatif non pris en charge (utilisez PNG, JPG, WebP ou PDF).',
        status: 400,
      };
    }
    const trimmedDataUrl = rawProof.dataUrl.trim();
    const byteSize = extractDataUrlByteSize(trimmedDataUrl);
    if (byteSize <= 0) {
      return {error: 'Le fichier justificatif est vide.', status: 400};
    }
    if (byteSize > MAX_PAYMENT_PROOF_BYTES) {
      return {error: 'Le justificatif dépasse la taille maximale autorisée (5 Mo).', status: 400};
    }
    const mimeMatch = /^data:([a-z0-9/+.-]+);base64,/i.exec(trimmedDataUrl);
    const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg';
    validatedProof = {
      dataUrl: trimmedDataUrl,
      fileName: sanitizeProofFileName(rawProof.fileName),
      mimeType,
      sizeBytes: byteSize,
      uploadedAt: input.nowIso,
    };
  }

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    if (input.session.role === 'client') {
      const ownerId = strOrNull(parsed.customerId) || row.customer_id;
      if (input.session.customerId && ownerId !== input.session.customerId) {
        return {error: 'Accès refusé à ce dossier.', status: 403};
      }
    }

    const totals = computeOrderTotalsServer(parsed);
    const prevRequests = Array.isArray(parsed.paymentRequests)
      ? ([...(parsed.paymentRequests as AnyRecord[])])
      : [];
    let targetIdx = -1;
    if (input.requestId) {
      targetIdx = prevRequests.findIndex((r) => String(r.id) === input.requestId);
    }
    if (targetIdx < 0) {
      targetIdx = prevRequests.findIndex((r) => r.status === 'en_attente');
    }
    let resolvedRequestId = input.requestId || `payreq-${crypto.randomUUID()}`;
    const noteText = typeof input.note === 'string' ? input.note.trim().slice(0, 500) : '';

    if (targetIdx >= 0) {
      const existingReq = prevRequests[targetIdx];
      resolvedRequestId = String(existingReq.id || resolvedRequestId);
      prevRequests[targetIdx] = {
        ...existingReq,
        status: 'declare',
        declaredAt: input.nowIso,
        declaredBy: input.session.actorName,
        ...(noteText ? {declaredNote: noteText} : {}),
        ...(validatedProof ? {declaredProof: validatedProof} : {}),
      };
    } else {
      const amountTTC = Math.max(0, totals.remainingTTC > 0 ? totals.remainingTTC : totals.totalTTC);
      prevRequests.unshift({
        id: resolvedRequestId,
        type: totals.netPaidTTC > 0.01 ? 'solde' : 'integral',
        label: 'Paiement déclaré par le client',
        amountTTC,
        amountHT: Math.round((amountTTC / (1 + (typeof parsed.vatRate === 'number' ? parsed.vatRate : 0.2))) * 100) / 100,
        status: 'declare',
        createdAt: input.nowIso,
        sentAt: input.nowIso,
        expiresAt: new Date(Date.parse(input.nowIso) + 7 * 24 * 60 * 60 * 1000).toISOString(),
        paymentUrl: `/paiement/${row.id}/${resolvedRequestId}`,
        declaredAt: input.nowIso,
        declaredBy: input.session.actorName,
        ...(noteText ? {declaredNote: noteText} : {}),
        ...(validatedProof ? {declaredProof: validatedProof} : {}),
      });
    }

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyDetailsParts = ['Le client déclare avoir effectué le virement.'];
    if (noteText) historyDetailsParts.push(`Note : ${noteText}`);
    if (validatedProof) historyDetailsParts.push(`Justificatif joint : ${validatedProof.fileName}`);
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: computeInitialsServer(input.session.actorName),
      },
      action: 'paiement',
      actionLabel: 'Paiement déclaré par le client',
      fromStatus: row.status,
      toStatus: row.status,
      details: historyDetailsParts.join(' '),
      internalOnly: true,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      paymentStatus: totals.isFullyPaid ? 'paye' : 'paiement_declare',
      paymentGroupOverride: null,
      paymentRequests: prevRequests,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Paiement déclaré par le client',
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: 'Déclaration enregistrée sans activation de compte ni validation de commande.',
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, requestId: resolvedRequestId};
  });
}

export function validateOrderPaymentInDb(input: {
  orderId: string;
  amountTTC: number;
  method: string;
  reference: string;
  receiptPhoto?: string;
  receiptPhotoName?: string;
  requestId?: string;
  note?: string;
  session: SessionPayload;
  nowIso: string;
}):
  | {order: AnyRecord; activatedCustomer: AnyRecord | null; paymentStatus: string}
  | {error: string; status: number} {
  return runInTransaction((db) => {
    const cleanRef = input.reference.trim();
    if (!cleanRef) {
      return {error: 'La référence du reçu bancaire est obligatoire.', status: 400};
    }
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};

    // Check duplicate bank receipt reference across ALL orders in SQLite (ignoring spaces & case).
    const allRows = db
      .prepare('SELECT id, order_number, estimation_number, status, data_json FROM orders')
      .all() as unknown as Array<{
      id: string;
      order_number: string | null;
      estimation_number: string | null;
      status: string;
      data_json: string;
    }>;
    const bankRefOrders: BankRefOrderLike[] = allRows.map((r) => {
      const data = parseJsonSafe<AnyRecord>(r.data_json, {});
      return {
        id: r.id,
        number: strOrNull(data.number) || r.estimation_number || r.id,
        orderNumber: r.order_number ?? strOrNull(data.orderNumber),
        status: r.status,
        payments: Array.isArray(data.payments)
          ? (data.payments as Array<{kind?: string; providerRef?: string}>)
          : [],
      };
    });
    const dup = findDuplicateBankReference(row.id, cleanRef, bankRefOrders);
    if (dup) {
      return {
        error: `Cette référence bancaire (${dup.providerRef}) est déjà utilisée sur le dossier ${dup.orderRef}.`,
        status: 409,
      };
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const prevTotals = computeOrderTotalsServer(parsed);
    const amountTTC =
      Number.isFinite(input.amountTTC) && input.amountTTC > 0
        ? Math.round(input.amountTTC * 100) / 100
        : prevTotals.remainingTTC;
    if (amountTTC <= 0) {
      return {error: 'Le montant encaissé doit être supérieur à 0 €.', status: 400};
    }

    const allowedMethods = new Set(['virement', 'carte', 'cheque', 'especes', 'avoir']);
    const method = allowedMethods.has(input.method) ? input.method : 'virement';
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 500) : '';
    const photoName =
      typeof input.receiptPhotoName === 'string' ? input.receiptPhotoName.trim().slice(0, 180) : '';
    const photoData =
      typeof input.receiptPhoto === 'string' && input.receiptPhoto.startsWith('data:image/')
        ? input.receiptPhoto
        : '';

    const tx: AnyRecord = {
      id: `tx-${crypto.randomUUID()}`,
      kind: 'paiement',
      method,
      amountTTC,
      providerRef: cleanRef.slice(0, 120),
      createdAt: input.nowIso,
      recordedAt: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: computeInitialsServer(input.session.actorName),
      },
      ...(note ? {note} : {}),
      ...(photoData
        ? {
            receiptPhoto: {
              url: photoData,
              fileName: photoName || 'recu-bancaire.jpg',
              uploadedAt: input.nowIso,
            },
          }
        : {}),
      ...(photoName ? {receiptPhotoName: photoName} : {}),
    };

    const nextPayments = [tx, ...(Array.isArray(parsed.payments) ? (parsed.payments as AnyRecord[]) : [])];
    const prevRequests = Array.isArray(parsed.paymentRequests)
      ? ([...(parsed.paymentRequests as AnyRecord[])])
      : [];
    let markedOne = false;
    const nextRequests = prevRequests.map((r) => {
      const matchId = input.requestId && String(r.id) === input.requestId;
      const isOpen = r.status === 'declare' || r.status === 'en_attente';
      if (!markedOne && (matchId || (!input.requestId && isOpen))) {
        markedOne = true;
        return {...r, status: 'paye', paidAt: input.nowIso};
      }
      return r;
    });

    const nextTotals = computeOrderTotalsServer({...parsed, payments: nextPayments});
    const paymentStatus = nextTotals.isFullyPaid ? 'paye' : 'partiellement_paye';

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const detailsParts = [
      `Montant : ${amountTTC.toFixed(2)} € TTC (${method})`,
      `Référence bancaire : ${cleanRef}`,
      photoName ? `Justificatif : ${photoName}` : photoData ? 'Justificatif : photo jointe' : '',
      note ? `Note : ${note}` : '',
    ].filter(Boolean);

    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: tx.author,
      action: 'paiement',
      actionLabel: 'Encaissement validé',
      fromStatus: row.status,
      toStatus: row.status,
      details: detailsParts.join(' · '),
      internalOnly: true,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      paymentStatus,
      payments: nextPayments,
      paymentRequests: nextRequests,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    // Part A: DO NOT generate CMD while still in En attente!
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    const rawClient =
      parsed.client && typeof parsed.client === 'object' ? (parsed.client as AnyRecord) : {};
    const activatedCustomer = activateCustomerWithDb(
      db,
      strOrNull(parsed.customerId) || row.customer_id,
      strOrNull(rawClient.email),
      input.nowIso,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Encaissement validé',
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: detailsParts.join(' · '),
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {
      order: hydrateFullOrder(db, refreshed).order,
      activatedCustomer,
      paymentStatus,
    };
  });
}

export function validateOrderToTraiteInDb(input: {
  orderId: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; orderNumber: string} | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    if (!isConfirmedPaymentEnoughToProcess(parsed)) {
      return {
        error:
          'Paiement client validé requis avant de passer ce dossier en Traité.',
        status: 409,
      };
    }

    const estimationNumber = strOrNull(parsed.number) || row.estimation_number || row.id;
    // Part A: generate CMD once on transition to Traité (never overwrite if already set).
    const orderNumber = generateOrderNumber(
      estimationNumber,
      row.order_number ?? strOrNull(parsed.orderNumber),
    );
    const orderCreatedAt = strOrNull(parsed.orderCreatedAt) || input.nowIso;
    const prevStatus = row.status;
    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: {
        id: input.session.actorId,
        name: input.session.actorName,
        role: input.session.role,
        roleLabel: input.session.actorRoleLabel,
        phone: '',
        email: '',
        initials: computeInitialsServer(input.session.actorName),
      },
      action: 'validation',
      actionLabel: 'Dossier validé — passé en commande (Traité)',
      fromStatus: prevStatus,
      toStatus: 'traite',
      details: `Référence commande attribuée : ${orderNumber} (estimation d’origine : ${estimationNumber}).`,
      internalOnly: true,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      orderNumber,
      orderCreatedAt,
      status: 'traite',
      previousStatus: prevStatus,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare(
      'UPDATE orders SET order_number = ?, status = ?, data_json = ?, updated_at = ? WHERE id = ?',
    ).run(orderNumber, 'traite', JSON.stringify(nextOrder), input.nowIso, row.id);

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Validation en Traité',
      orderId: row.id,
      orderNumber,
      estimationNumber,
      details: `Estimation ${estimationNumber} convertie en commande ${orderNumber}.`,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, orderNumber};
  });
}

function buildServerHistoryAuthor(session: SessionPayload): AnyRecord {
  return {
    id: session.actorId,
    name: session.actorName,
    role: session.role,
    roleLabel: session.actorRoleLabel,
    phone: '',
    email: '',
    initials: computeInitialsServer(session.actorName),
  };
}

export function updateOrderPaymentStatusInDb(input: {
  orderId: string;
  nextStatus: string;
  reason?: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; previousStatus: PaymentGroupStatus; nextStatus: PaymentGroupStatus} | {error: string; status: number} {
  if (!isValidPaymentGroupStatus(input.nextStatus)) {
    return {error: 'Statut de paiement invalide.', status: 400};
  }
  const targetStatus: PaymentGroupStatus = input.nextStatus;
  const cleanReason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const assignedSales = typeof parsed.assignedSalesName === 'string' ? parsed.assignedSalesName : '';
    if (!canEditPendingOrderStatuses(input.session.role, assignedSales, input.session.actorName)) {
      return {
        error: 'Seuls le responsable du dossier et l’administrateur peuvent modifier ce statut.',
        status: 403,
      };
    }

    const totals = computeOrderTotalsServer(parsed);
    const prevDerived = derivePaymentGroupStatus(parsed, totals);
    if (prevDerived.status === targetStatus) {
      return {
        order: hydrateFullOrder(db, row).order,
        previousStatus: prevDerived.status,
        nextStatus: targetStatus,
      };
    }

    if (isPaymentRollback(prevDerived.status, targetStatus) && !cleanReason) {
      return {
        error: 'Un motif est obligatoire pour un retour en arrière après encaissement.',
        status: 400,
      };
    }

    const prevPaymentStatusMap: Record<PaymentGroupStatus, string> = {
      a_envoyer: 'non_demande',
      lien_envoye: 'en_attente',
      paiement_declare: 'paiement_declare',
      acompte_encaisse: 'partiellement_paye',
      paye_totalite: 'paye',
    };

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const oldLabel = PAYMENT_GROUP_META[prevDerived.status].label;
    const newLabel = PAYMENT_GROUP_META[targetStatus].label;
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'paiement',
      actionLabel: `Paiement : ${oldLabel} → ${newLabel}`,
      fromStatus: row.status,
      toStatus: row.status,
      details: `${input.session.actorName} a changé le statut de paiement de « ${oldLabel} » à « ${newLabel} ».${cleanReason ? ` Motif : ${cleanReason}` : ''}`,
      internalOnly: true,
    };

    // Keep dossier expiration consistent if deposit/full payment is marked encaissé
    let nextDossierStatuses: DossierGroupStatus[] | undefined = Array.isArray(parsed.dossierStatuses)
      ? ([...(parsed.dossierStatuses as DossierGroupStatus[])])
      : undefined;
    if (targetStatus === 'acompte_encaisse' || targetStatus === 'paye_totalite') {
      nextDossierStatuses = (nextDossierStatuses ?? []).filter((s) => s !== 'devis_expire');
    }

    const nextOrder: AnyRecord = {
      ...parsed,
      paymentStatus: prevPaymentStatusMap[targetStatus],
      paymentGroupOverride: targetStatus,
      ...(nextDossierStatuses !== undefined ? {dossierStatuses: nextDossierStatuses} : {}),
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: `Paiement : ${oldLabel} → ${newLabel}`,
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: cleanReason ? `Motif : ${cleanReason}` : `Statut mis à jour vers ${newLabel}.`,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {
      order: hydrateFullOrder(db, refreshed).order,
      previousStatus: prevDerived.status,
      nextStatus: targetStatus,
    };
  });
}

export function markPaymentNotReceivedInDb(input: {
  orderId: string;
  reason: string;
  sendEmail: boolean;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; emailQueued: boolean} | {error: string; status: number} {
  const cleanReason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';
  if (!cleanReason) {
    return {error: 'Un motif est obligatoire pour signaler un paiement non reçu.', status: 400};
  }

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const assignedSales = typeof parsed.assignedSalesName === 'string' ? parsed.assignedSalesName : '';
    if (!canEditPendingOrderStatuses(input.session.role, assignedSales, input.session.actorName)) {
      return {
        error: 'Seuls le responsable du dossier et l’administrateur peuvent effectuer cette vérification.',
        status: 403,
      };
    }

    const prevRequests = Array.isArray(parsed.paymentRequests)
      ? ([...(parsed.paymentRequests as AnyRecord[])])
      : [];
    const nextRequests = prevRequests.map((r) =>
      r.status === 'declare'
        ? {
            ...r,
            status: 'en_attente',
            ...(input.sendEmail ? {lastResentAt: input.nowIso} : {}),
            notReceivedAt: input.nowIso,
            notReceivedReason: cleanReason,
          }
        : r,
    );

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'paiement',
      actionLabel: 'Paiement non reçu (retour Lien envoyé)',
      fromStatus: row.status,
      toStatus: row.status,
      details: `Vérification bancaire négative : statut remis sur « Lien envoyé ». Motif : ${cleanReason}.${input.sendEmail ? ' Nouvel email de relance envoyé au client.' : ''}`,
      internalOnly: true,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      paymentStatus: 'en_attente',
      paymentGroupOverride: 'lien_envoye',
      paymentRequests: nextRequests,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Paiement non reçu',
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: `Motif : ${cleanReason}. Email client : ${input.sendEmail ? 'oui' : 'non'}.`,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, emailQueued: Boolean(input.sendEmail)};
  });
}

export function updateOrderDossierStatusInDb(input: {
  orderId: string;
  targetStatus: string;
  enabled: boolean;
  reason?: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; activeStatuses: DossierGroupStatus[]} | {error: string; status: number} {
  if (!isValidDossierGroupStatus(input.targetStatus)) {
    return {error: 'État de dossier invalide.', status: 400};
  }
  const target: DossierGroupStatus = input.targetStatus;
  if (target === 'transfert_demande') {
    return {
      error: 'Utilisez le bouton Demander un transfert pour créer une demande de transfert.',
      status: 400,
    };
  }
  const cleanReason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';
  if (target === 'annule_client' && input.enabled && !cleanReason) {
    return {error: 'Un motif est obligatoire pour une annulation par le client.', status: 400};
  }

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const assignedSales = typeof parsed.assignedSalesName === 'string' ? parsed.assignedSalesName : '';
    if (!canEditPendingOrderStatuses(input.session.role, assignedSales, input.session.actorName)) {
      return {
        error: 'Seuls le responsable du dossier et l’administrateur peuvent modifier l’état du dossier.',
        status: 403,
      };
    }

    const totals = computeOrderTotalsServer(parsed);
    if (target === 'devis_expire' && input.enabled && hasEncaisseDeposit(parsed, totals)) {
      return {
        error: 'Un devis ne peut plus expirer dès qu’un acompte est encaissé.',
        status: 409,
      };
    }

    const prevDerived = deriveDossierGroupStatuses(parsed, Date.parse(input.nowIso), totals);
    const nextSet = new Set<DossierGroupStatus>(prevDerived);
    if (input.enabled) nextSet.add(target);
    else nextSet.delete(target);

    const oldLabel =
      prevDerived.length > 0
        ? prevDerived.map((s) => DOSSIER_GROUP_META[s].shortLabel).join(', ')
        : 'Aucun';
    const nextActive = Array.from(nextSet);
    const newLabel =
      nextActive.length > 0
        ? nextActive.map((s) => DOSSIER_GROUP_META[s].shortLabel).join(', ')
        : 'Aucun';

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const targetLabel = DOSSIER_GROUP_META[target].label;
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'statut',
      actionLabel: `Dossier : ${input.enabled ? '+' : '−'} ${targetLabel}`,
      fromStatus: row.status,
      toStatus: row.status,
      details: `${input.session.actorName} a modifié l’état du dossier (${oldLabel} → ${newLabel}).${cleanReason ? ` Motif : ${cleanReason}` : ''}`,
      internalOnly: true,
    };

    const nextAdminApproval =
      target === 'validation_admin_requise'
        ? input.enabled
          ? {
              ...(parsed.adminApproval && typeof parsed.adminApproval === 'object'
                ? (parsed.adminApproval as AnyRecord)
                : {reason: 'acompte', riskLevel: 'red'}),
              status: 'pending',
              requestedBy: input.session.actorName,
              requestedAt: input.nowIso,
              ...(cleanReason ? {requestNote: cleanReason} : {}),
            }
          : parsed.adminApproval && typeof parsed.adminApproval === 'object'
            ? {...(parsed.adminApproval as AnyRecord), status: 'approved', decidedBy: input.session.actorName, decidedAt: input.nowIso}
            : parsed.adminApproval
        : parsed.adminApproval;

    const nextOrder: AnyRecord = {
      ...parsed,
      dossierStatuses: nextActive,
      ...(target === 'annule_client'
        ? {
            cancelledByClient: input.enabled,
            ...(input.enabled ? {cancelledReason: cleanReason} : {cancelledReason: undefined}),
          }
        : {}),
      ...(target === 'validation_admin_requise'
        ? {
            status: input.enabled ? 'en_attente_validation_admin' : 'en_attente',
            adminApproval: nextAdminApproval,
          }
        : {}),
      ...(target === 'devis_expire' && !input.enabled
        ? {returnReason: ''}
        : {}),
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    const nextSqlStatus =
      target === 'validation_admin_requise'
        ? input.enabled
          ? 'en_attente_validation_admin'
          : 'en_attente'
        : row.status;

    db.prepare('UPDATE orders SET status = ?, data_json = ?, updated_at = ? WHERE id = ?').run(
      nextSqlStatus,
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: `Dossier : ${oldLabel} → ${newLabel}`,
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: cleanReason ? `Motif : ${cleanReason}` : `${targetLabel} (${input.enabled ? 'activé' : 'retiré'}).`,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, activeStatuses: nextActive};
  });
}

export function requestOrderTransferInDb(input: {
  orderId: string;
  toSalesName: string;
  reason: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; transferRequest: TransferRequestInfo} | {error: string; status: number} {
  const cleanTarget = typeof input.toSalesName === 'string' ? input.toSalesName.trim().slice(0, 120) : '';
  const cleanReason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';
  if (!cleanTarget) {
    return {error: 'Veuillez sélectionner un collègue destinataire.', status: 400};
  }
  if (!cleanReason) {
    return {error: 'Un motif est obligatoire pour demander un transfert.', status: 400};
  }

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const existingReq = parsed.transferRequest as TransferRequestInfo | undefined | null;
    if (existingReq && existingReq.status === 'pending') {
      return {
        error: 'Une demande de transfert est déjà en attente pour ce dossier.',
        status: 409,
      };
    }

    const fromSalesName =
      typeof parsed.assignedSalesName === 'string' && parsed.assignedSalesName.trim()
        ? parsed.assignedSalesName.trim()
        : 'Non assigné';
    if (fromSalesName.toLowerCase() === cleanTarget.toLowerCase()) {
      return {
        error: 'Ce collègue est déjà responsable du dossier.',
        status: 400,
      };
    }

    const transferRequest: TransferRequestInfo = {
      id: `trf-${crypto.randomUUID()}`,
      status: 'pending',
      fromSalesName,
      toSalesName: cleanTarget,
      reason: cleanReason,
      requestedBy: input.session.actorName,
      requestedById: input.session.actorId,
      requestedAt: input.nowIso,
    };

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'statut',
      actionLabel: 'Demande de transfert de dossier',
      fromStatus: row.status,
      toStatus: row.status,
      details: `${input.session.actorName} demande le transfert de ${fromSalesName} vers ${cleanTarget}. Motif : ${cleanReason}`,
      internalOnly: true,
    };

    const prevDossier = Array.isArray(parsed.dossierStatuses)
      ? (parsed.dossierStatuses as DossierGroupStatus[])
      : [];
    const nextDossier = Array.from(new Set<DossierGroupStatus>([...prevDossier, 'transfert_demande']));

    const nextOrder: AnyRecord = {
      ...parsed,
      transferRequest,
      dossierStatuses: nextDossier,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Demande de transfert',
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: `De ${fromSalesName} vers ${cleanTarget}. Motif : ${cleanReason}`,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, transferRequest};
  });
}

export function decideOrderTransferInDb(input: {
  orderId: string;
  decision: 'approved' | 'rejected';
  comment?: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; transferRequest: TransferRequestInfo} | {error: string; status: number} {
  if (input.session.role !== 'admin') {
    return {
      error: 'Seul l’administrateur peut approuver ou refuser une demande de transfert.',
      status: 403,
    };
  }
  const cleanComment = typeof input.comment === 'string' ? input.comment.trim().slice(0, 500) : '';

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const existingReq = parsed.transferRequest as TransferRequestInfo | undefined | null;
    if (!existingReq || existingReq.status !== 'pending') {
      return {error: 'Aucune demande de transfert en attente pour ce dossier.', status: 404};
    }

    const updatedReq: TransferRequestInfo = {
      ...existingReq,
      status: input.decision,
      decidedBy: input.session.actorName,
      decidedAt: input.nowIso,
      ...(cleanComment ? {decisionComment: cleanComment} : {}),
    };

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const decisionLabel = input.decision === 'approved' ? 'Approuvé' : 'Refusé';
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'statut',
      actionLabel: `Transfert ${decisionLabel.toLowerCase()} par l’administrateur`,
      fromStatus: row.status,
      toStatus: row.status,
      details: `Décision : ${decisionLabel} (${existingReq.fromSalesName} → ${existingReq.toSalesName}). Demandeur : ${existingReq.requestedBy}. Motif initial : ${existingReq.reason}.${cleanComment ? ` Commentaire : ${cleanComment}` : ''}`,
      internalOnly: true,
    };

    const prevDossier = Array.isArray(parsed.dossierStatuses)
      ? (parsed.dossierStatuses as DossierGroupStatus[])
      : [];
    const nextDossier = prevDossier.filter((s) => s !== 'transfert_demande');

    const nextOrder: AnyRecord = {
      ...parsed,
      ...(input.decision === 'approved' ? {assignedSalesName: existingReq.toSalesName} : {}),
      transferRequest: updatedReq,
      dossierStatuses: nextDossier,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: `Transfert ${decisionLabel.toLowerCase()}`,
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: `Décision : ${decisionLabel}. Demandeur : ${existingReq.requestedBy}. Vers : ${existingReq.toSalesName}. Motif : ${existingReq.reason}.${cleanComment ? ` Commentaire : ${cleanComment}` : ''}`,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, transferRequest: updatedReq};
  });
}

export function resetOrderDb(): void {
  runInTransaction((db) => {
    db.exec('DELETE FROM order_permissions;');
    db.exec('DELETE FROM customer_calls;');
    db.exec('DELETE FROM user_devices;');
    db.exec('DELETE FROM orders;');
    db.exec('DELETE FROM access_audit_log;');
    db.exec('DELETE FROM customers;');
    db.exec('DELETE FROM app_meta;');
  });
}

function isOrderRecordTest(order: {orderNumber?: string | null; number?: string | null}): boolean {
  const orderNum = String(order.orderNumber ?? '').toUpperCase();
  const estNum = String(order.number ?? '').toUpperCase();
  return orderNum.includes('TEST') || estNum.includes('TEST');
}

/**
 * Deletes ONLY synthetic orders whose order_number or estimation_number contains `TEST`.
 * Never touches real orders.
 */
export function deleteTestOrdersInDb(): number {
  return runInTransaction((db) => {
    const matched = db
      .prepare(
        `SELECT id FROM orders
         WHERE UPPER(COALESCE(order_number, '')) LIKE '%TEST%'
            OR UPPER(COALESCE(estimation_number, '')) LIKE '%TEST%'`,
      )
      .all() as unknown as Array<{id: string}>;

    const delPerm = db.prepare('DELETE FROM order_permissions WHERE order_id = ?');
    const delOrder = db.prepare('DELETE FROM orders WHERE id = ?');
    for (const row of matched) {
      delPerm.run(row.id);
      delOrder.run(row.id);
    }
    return matched.length;
  });
}

/**
 * Atomically replaces all TEST orders with the supplied validated TEST rental records.
 * Throws if any supplied record does not contain `TEST` in its orderNumber or number.
 */
export function regenerateTestOrdersInDb(incomingOrders: AnyRecord[]): AnyRecord[] {
  const validated = incomingOrders.filter((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    return isOrderRecordTest({
      orderNumber: strOrNull(raw.orderNumber),
      number: strOrNull(raw.number),
    });
  });

  if (validated.length !== incomingOrders.length || validated.length === 0) {
    throw new Error('Seuls des dossiers contenant TEST peuvent être régénérés.');
  }

  return runInTransaction((db) => {
    const matched = db
      .prepare(
        `SELECT id FROM orders
         WHERE UPPER(COALESCE(order_number, '')) LIKE '%TEST%'
            OR UPPER(COALESCE(estimation_number, '')) LIKE '%TEST%'`,
      )
      .all() as unknown as Array<{id: string}>;

    const delPerm = db.prepare('DELETE FROM order_permissions WHERE order_id = ?');
    const delOrder = db.prepare('DELETE FROM orders WHERE id = ?');
    for (const row of matched) {
      delPerm.run(row.id);
      delOrder.run(row.id);
    }

    const upsertStmt = db.prepare(`
      INSERT INTO orders (
        id, order_number, estimation_number, status, mode,
        supplier_id, forwarder_id, customer_id, delivery_destination,
        transmitted_at, picked_up_at, picked_up_by, delivered_at, delivered_by,
        data_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, 'warehouse', NULL, NULL, NULL, NULL, NULL, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        order_number = excluded.order_number,
        estimation_number = excluded.estimation_number,
        status = excluded.status,
        mode = excluded.mode,
        customer_id = excluded.customer_id,
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `);

    const saved: AnyRecord[] = [];
    for (const raw of validated) {
      const id = strOrNull(raw.id);
      if (!id || id.length > 80) continue;
      const orderNumber = strOrNull(raw.orderNumber);
      const estNumber = strOrNull(raw.number);
      const status = strOrNull(raw.status) || 'loue';
      const mode = strOrNull(raw.mode) || 'location';
      const customerId = strOrNull(raw.customerId);
      const updatedAt = strOrNull(raw.updatedAt) || new Date().toISOString();
      const cleaned: AnyRecord = {
        ...raw,
        id,
        isTestData: true,
        status,
        mode,
        updatedAt,
      };
      upsertStmt.run(
        id,
        orderNumber,
        estNumber,
        status,
        mode,
        customerId,
        JSON.stringify(cleaned),
        updatedAt,
      );
      saved.push(cleaned);
    }
    return saved;
  });
}

// =============================================================================
// Entrepôt, solde, livraison, preuve par code haché, problème à l’arrivée & langues
// =============================================================================

export function getArrivalIssueSettingsFromDb(): ArrivalIssueSolutionSettings {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'arrival_issue_solutions'")
    .get() as {value: string} | undefined;
  if (!row) return {...DEFAULT_ARRIVAL_ISSUE_SOLUTIONS};
  const parsed = parseJsonSafe<Partial<ArrivalIssueSolutionSettings>>(row.value, {});
  return {
    reorderEnabled:
      typeof parsed.reorderEnabled === 'boolean'
        ? parsed.reorderEnabled
        : DEFAULT_ARRIVAL_ISSUE_SOLUTIONS.reorderEnabled,
    refundEnabled:
      typeof parsed.refundEnabled === 'boolean'
        ? parsed.refundEnabled
        : DEFAULT_ARRIVAL_ISSUE_SOLUTIONS.refundEnabled,
  };
}

export function saveArrivalIssueSettingsInDb(
  next: Partial<ArrivalIssueSolutionSettings>,
  session: SessionPayload,
  nowIso: string,
): ArrivalIssueSolutionSettings {
  const current = getArrivalIssueSettingsFromDb();
  const merged: ArrivalIssueSolutionSettings = {
    reorderEnabled:
      typeof next.reorderEnabled === 'boolean' ? next.reorderEnabled : current.reorderEnabled,
    refundEnabled:
      typeof next.refundEnabled === 'boolean' ? next.refundEnabled : current.refundEnabled,
  };
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('arrival_issue_solutions', ?)",
  ).run(JSON.stringify(merged));
  appendAuditLog({
    timestamp: nowIso,
    actorId: session.actorId,
    actorName: session.actorName,
    actorRole: session.role,
    actorRoleLabel: session.actorRoleLabel,
    action: 'update_permissions',
    actionLabel: 'Réglages Problème à l’arrivée modifiés',
    orderId: 'settings',
    orderNumber: '',
    estimationNumber: '',
    details: `Refaire une commande : ${merged.reorderEnabled ? 'activé' : 'désactivé'} · Remboursement : ${merged.refundEnabled ? 'activé' : 'désactivé'}.`,
  });
  return merged;
}

export function getEmailTemplatesFromDb(): EmailTemplatesConfig {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'email_templates'")
    .get() as {value: string} | undefined;
  if (!row) return createDefaultEmailTemplates();
  const parsed = parseJsonSafe<unknown>(row.value, null);
  return normalizeEmailTemplatesConfig(parsed);
}

export function saveEmailTemplatesInDb(
  next: unknown,
  nowIso: string,
  session?: SessionPayload,
): EmailTemplatesConfig {
  const normalized = normalizeEmailTemplatesConfig(next);
  const current = getEmailTemplatesFromDb();
  const stamped = {} as EmailTemplatesConfig;
  for (const key of Object.keys(normalized) as Array<keyof EmailTemplatesConfig>) {
    const prev = current[key];
    const entry = normalized[key];
    const changed = !prev || prev.subject !== entry.subject || prev.body !== entry.body;
    stamped[key] = {
      subject: entry.subject,
      body: entry.body,
      ...(changed
        ? {updatedAt: nowIso}
        : prev?.updatedAt
          ? {updatedAt: prev.updatedAt}
          : {}),
    };
  }
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('email_templates', ?)",
  ).run(JSON.stringify(stamped));
  if (session) {
    appendAuditLog({
      timestamp: nowIso,
      actorId: session.actorId,
      actorName: session.actorName,
      actorRole: session.role,
      actorRoleLabel: session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Modèles d’e-mails clients modifiés',
      orderId: 'settings',
      orderNumber: '',
      estimationNumber: '',
      details: 'Mise à jour des modèles d’e-mails envoyés aux clients.',
    });
  }
  return stamped;
}

export function getChecklistTemplatesFromDb(): ChecklistTemplatesConfig {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'technical_checklist_templates'")
    .get() as {value: string} | undefined;
  if (!row) return createDefaultChecklistTemplates();
  const parsed = parseJsonSafe<unknown>(row.value, null);
  return normalizeChecklistTemplates(parsed);
}

export function saveChecklistTemplatesInDb(
  next: unknown,
  nowIso: string,
  session?: SessionPayload,
): ChecklistTemplatesConfig {
  const normalized = normalizeChecklistTemplates(next);
  const stamped: ChecklistTemplatesConfig = {
    vente: normalized.vente,
    location: normalized.location,
    updatedAt: nowIso,
  };
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('technical_checklist_templates', ?)",
  ).run(JSON.stringify(stamped));
  if (session) {
    appendAuditLog({
      timestamp: nowIso,
      actorId: session.actorId,
      actorName: session.actorName,
      actorRole: session.role,
      actorRoleLabel: session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: 'Modèles « Questions à poser » modifiés',
      orderId: 'settings',
      orderNumber: '',
      estimationNumber: '',
      details: `Mise à jour des questionnaires techniques (${stamped.vente.length} sections Vente · ${stamped.location.length} sections Location).`,
    });
  }
  return stamped;
}

export function getPartnerLanguagesFromDb(): Record<string, PartnerLanguageCode> {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'partner_languages'")
    .get() as {value: string} | undefined;
  const base: Record<string, PartnerLanguageCode> = {...DEFAULT_PARTNER_ACCOUNT_LANGUAGES};
  if (!row) return base;
  const parsed = parseJsonSafe<Record<string, unknown>>(row.value, {});
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string') {
      base[k] = normalizePartnerLanguage(v);
    }
  }
  return base;
}

export function setPartnerLanguageInDb(
  accountId: string,
  language: string,
  session: SessionPayload,
  nowIso: string,
): Record<string, PartnerLanguageCode> {
  const cleanId = accountId.trim().slice(0, 80);
  const lang = normalizePartnerLanguage(language);
  const current = getPartnerLanguagesFromDb();
  const next = {...current, [cleanId]: lang};
  const db = getDb();
  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('partner_languages', ?)").run(
    JSON.stringify(next),
  );
  const langLabelFr = lang === 'zh' ? 'Chinois simplifié' : lang === 'en' ? 'Anglais' : 'Français';
  appendAuditLog({
    timestamp: nowIso,
    actorId: session.actorId,
    actorName: session.actorName,
    actorRole: session.role,
    actorRoleLabel: session.actorRoleLabel,
    action: 'update_permissions',
    actionLabel: 'Langue du compte partenaire modifiée',
    orderId: cleanId,
    orderNumber: '',
    estimationNumber: '',
    details: `Compte ${cleanId} : langue définie sur ${langLabelFr}.`,
  });
  return next;
}

export function sendBalanceRequestInDb(input: {
  orderId: string;
  channels?: ActiveNotificationChannel[];
  automatic?: boolean;
  session: SessionPayload;
  nowIso: string;
}):
  | {order: AnyRecord; channels: ActiveNotificationChannel[]; paymentUrl: string; amountTTC: number}
  | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const arrivalIssue = parsed.arrivalIssue as {active?: boolean} | undefined;
    if (arrivalIssue?.active) {
      return {
        error: 'Envoi bloqué : un problème à l’arrivée est actif sur ce dossier.',
        status: 409,
      };
    }

    const totals = computeOrderTotalsServer(parsed);
    if (totals.remainingTTC <= 0.01) {
      return {error: 'Le solde est déjà réglé en totalité.', status: 400};
    }

    let channels: ActiveNotificationChannel[] = [];
    if (Array.isArray(input.channels)) {
      const allowed = new Set<ActiveNotificationChannel>(['email', 'sms', 'app']);
      channels = input.channels.filter((c): c is ActiveNotificationChannel => allowed.has(c));
    } else {
      const cusRow = row.customer_id
        ? (db
            .prepare('SELECT data_json FROM customers WHERE id = ?')
            .get(row.customer_id) as {data_json: string} | undefined)
        : undefined;
      const cusData = cusRow ? parseJsonSafe<AnyRecord>(cusRow.data_json, {}) : {};
      const prefs = cusData.notificationChannels as
        | {email?: boolean; sms?: boolean; app?: boolean}
        | undefined;
      channels = resolveCustomerActiveChannels(prefs);
    }

    if (channels.length === 0) {
      return {
        error:
          'Aucun canal n’est activé pour ce client (e-mail, SMS ou notification téléphone). Activez au moins un canal dans la fiche client.',
        status: 400,
      };
    }

    const ref = row.order_number || strOrNull(parsed.number) || row.id;
    const prevRequests = Array.isArray(parsed.paymentRequests)
      ? ([...(parsed.paymentRequests as AnyRecord[])])
      : [];
    const existingPending = prevRequests.find((r) => r.kind === 'solde' && r.status === 'en_attente');
    const paymentUrl =
      (existingPending && typeof existingPending.paymentUrl === 'string'
        ? existingPending.paymentUrl
        : `https://paiement.pixiatech.fr/solde/${ref.toLowerCase().replace(/[^a-z0-9-]/g, '')}-${crypto.randomBytes(2).toString('hex')}`);

    const expiresAt = new Date(Date.parse(input.nowIso) + 14 * 86400000).toISOString();
    let nextRequests: AnyRecord[];
    if (existingPending) {
      nextRequests = prevRequests.map((r) =>
        r === existingPending ? {...r, lastResentAt: input.nowIso, expiresAt} : r,
      );
    } else {
      const newReq: AnyRecord = {
        id: `preq-${crypto.randomUUID()}`,
        kind: 'solde',
        invoiceId: `inv-solde-${crypto.randomBytes(4).toString('hex')}`,
        invoiceNumber: `FAC-SOLDE-${ref.replace(/[^A-Z0-9-]/gi, '').slice(-8)}`,
        amountTTC: Math.round(totals.remainingTTC * 100) / 100,
        status: 'en_attente',
        paymentUrl,
        sentAt: input.nowIso,
        expiresAt,
        idempotencyKey: `idk-${crypto.randomUUID()}`,
      };
      nextRequests = [newReq, ...prevRequests];
    }

    const prevLogs = Array.isArray(parsed.balanceRequestLogs)
      ? (parsed.balanceRequestLogs as AnyRecord[])
      : [];
    const logEntry: AnyRecord = {
      id: `blog-${crypto.randomUUID()}`,
      sentAt: input.nowIso,
      channels,
      amountTTC: Math.round(totals.remainingTTC * 100) / 100,
      authorName: input.session.actorName,
      paymentUrl,
      automatic: Boolean(input.automatic),
    };

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'paiement',
      actionLabel: input.automatic
        ? 'Demande de solde envoyée automatiquement'
        : 'Demande de paiement du solde envoyée',
      fromStatus: row.status,
      toStatus: row.status,
      details: `Montant : ${totals.remainingTTC.toFixed(2)} € TTC · Canaux utilisés : ${formatChannelListFr(channels)}.`,
      internalOnly: true,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      paymentStatus: 'en_attente',
      paymentRequests: nextRequests,
      balanceRequestLogs: [logEntry, ...prevLogs],
      balanceReminderSentAt: input.nowIso,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {
      order: hydrateFullOrder(db, refreshed).order,
      channels,
      paymentUrl,
      amountTTC: totals.remainingTTC,
    };
  });
}

export function applyDeliverAnywayInDb(input: {
  orderId: string;
  action: 'request' | 'approve' | 'reject';
  confirmed: boolean;
  reason: string;
  deadlineDate: string;
  session: SessionPayload;
  nowIso: string;
}): {order: AnyRecord; status: 'approved' | 'pending_admin' | 'rejected'} | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const totals = computeOrderTotalsServer(parsed);
    const existingOverride = (parsed.deliverAnywayOverride ?? null) as AnyRecord | null;
    const isAdmin = input.session.role === 'admin';
    const isCommercial = input.session.role === 'commercial';

    if (!isAdmin && !isCommercial) {
      return {
        error: 'Seuls l’administrateur et le commercial peuvent utiliser « Livrer quand même ».',
        status: 403,
      };
    }

    if (input.action === 'reject') {
      if (!isAdmin) return {error: 'Validation réservée à l’administrateur.', status: 403};
      const cleanReason = input.reason.trim().slice(0, 500) || 'Refusé par l’administrateur';
      const nextOverride: AnyRecord = {
        ...(existingOverride ?? {}),
        status: 'rejected',
        rejectedReason: cleanReason,
        authorizedBy: input.session.actorName,
        authorizedAt: input.nowIso,
      };
      const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
      const historyEntry: AnyRecord = {
        id: `his-${crypto.randomUUID()}`,
        timestamp: input.nowIso,
        author: buildServerHistoryAuthor(input.session),
        action: 'validation_admin',
        actionLabel: 'Livraison sans solde refusée',
        fromStatus: row.status,
        toStatus: row.status,
        details: `Demande refusée par ${input.session.actorName}. Motif : ${cleanReason}.`,
        internalOnly: true,
      };
      const nextOrder: AnyRecord = {
        ...parsed,
        deliverAnywayOverride: nextOverride,
        history: [historyEntry, ...existingHistory],
        updatedAt: input.nowIso,
      };
      delete nextOrder.sharePermissions;
      db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(nextOrder),
        input.nowIso,
        row.id,
      );
      const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
      return {order: hydrateFullOrder(db, refreshed).order, status: 'rejected'};
    }

    const effectiveReason = input.reason.trim() || String(existingOverride?.reason || '');
    const effectiveDeadline =
      input.deadlineDate.trim() || String(existingOverride?.deadlineDate || '');
    const effectiveConfirmed =
      input.action === 'approve' && existingOverride?.confirmedCheckbox === true
        ? true
        : input.confirmed;

    const check = validateDeliverAnywayInput({
      confirmed: effectiveConfirmed,
      reason: effectiveReason,
      deadlineDate: effectiveDeadline,
    });
    if (!check.valid) {
      return {error: check.error || 'Informations obligatoires manquantes.', status: 400};
    }

    const targetStatus: 'approved' | 'pending_admin' = isAdmin ? 'approved' : 'pending_admin';
    const nextOverride: AnyRecord = {
      status: targetStatus,
      remainingTTC: Math.round(totals.remainingTTC * 100) / 100,
      deadlineDate: effectiveDeadline.slice(0, 10),
      reason: effectiveReason.slice(0, 500),
      confirmedCheckbox: true,
      requestedBy:
        input.action === 'approve' && existingOverride?.requestedBy
          ? String(existingOverride.requestedBy)
          : input.session.actorName,
      requestedByRole:
        input.action === 'approve' && existingOverride?.requestedByRole
          ? String(existingOverride.requestedByRole)
          : input.session.role,
      requestedAt:
        input.action === 'approve' && existingOverride?.requestedAt
          ? String(existingOverride.requestedAt)
          : input.nowIso,
      ...(targetStatus === 'approved'
        ? {authorizedBy: input.session.actorName, authorizedAt: input.nowIso}
        : {}),
    };

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: targetStatus === 'approved' ? 'validation_admin' : 'livraison',
      actionLabel:
        targetStatus === 'approved'
          ? 'Livraison autorisée avec solde dû'
          : 'Demande « Livrer quand même » envoyée à l’admin',
      fromStatus: row.status,
      toStatus: row.status,
      details: `Solde restant : ${totals.remainingTTC.toFixed(2)} € TTC · Échéance de paiement : ${effectiveDeadline.slice(0, 10)} · Motif : ${effectiveReason.slice(0, 300)} · Demandé par : ${nextOverride.requestedBy}${targetStatus === 'approved' ? ` · Autorisé par : ${input.session.actorName}` : ''}.`,
      internalOnly: true,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      deliverAnywayOverride: nextOverride,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;
    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    appendAuditLog({
      timestamp: input.nowIso,
      actorId: input.session.actorId,
      actorName: input.session.actorName,
      actorRole: input.session.role,
      actorRoleLabel: input.session.actorRoleLabel,
      action: 'update_permissions',
      actionLabel: historyEntry.actionLabel as string,
      orderId: row.id,
      orderNumber: row.order_number || '',
      estimationNumber: strOrNull(parsed.number) || row.estimation_number || row.id,
      details: historyEntry.details as string,
    });

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {order: hydrateFullOrder(db, refreshed).order, status: targetStatus};
  });
}

function hashDeliveryCode(saltHex: string, code: string): string {
  return crypto.createHash('sha256').update(`${saltHex}:${code}`).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates a 6-digit delivery code for the client.
 * Stores ONLY the salted SHA-256 hash in SQLite — NEVER plaintext anywhere on the order or logs.
 */
export function generateClientDeliveryCodeInDb(input: {
  orderId: string;
  session: SessionPayload;
  nowIso: string;
}):
  | {order: AnyRecord; sentChannels: ActiveNotificationChannel[]; sentAt: string; clientCode: string}
  | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Commande introuvable.', status: 404};
    if (input.session.role !== 'client') {
      return {
        error: 'Seul le client peut demander son code de confirmation de livraison.',
        status: 403,
      };
    }

    const cusRow = row.customer_id
      ? (db
          .prepare('SELECT data_json FROM customers WHERE id = ?')
          .get(row.customer_id) as {data_json: string} | undefined)
      : undefined;
    const cusData = cusRow ? parseJsonSafe<AnyRecord>(cusRow.data_json, {}) : {};
    const prefs = cusData.notificationChannels as
      | {email?: boolean; sms?: boolean; app?: boolean}
      | undefined;
    const activeChannels = resolveCustomerActiveChannels(prefs).filter(
      (c) => c === 'sms' || c === 'email',
    );
    const channels: ActiveNotificationChannel[] = activeChannels.length > 0 ? activeChannels : ['email'];

    const code = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashDeliveryCode(salt, code);

    db.prepare(
      `INSERT INTO delivery_confirmation_codes (
         order_id, code_salt, code_hash, attempts, max_attempts, locked, verified,
         verified_at, verification_method, sent_at, sent_channels_json, updated_at
       ) VALUES (?, ?, ?, 0, ?, 0, 0, NULL, NULL, ?, ?, ?)
       ON CONFLICT(order_id) DO UPDATE SET
         code_salt = excluded.code_salt,
         code_hash = excluded.code_hash,
         attempts = 0,
         max_attempts = excluded.max_attempts,
         locked = 0,
         verified = 0,
         verified_at = NULL,
         verification_method = NULL,
         sent_at = excluded.sent_at,
         sent_channels_json = excluded.sent_channels_json,
         updated_at = excluded.updated_at`,
    ).run(
      row.id,
      salt,
      hash,
      DELIVERY_CODE_MAX_ATTEMPTS,
      input.nowIso,
      JSON.stringify(channels),
      input.nowIso,
    );

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const prevProof = (parsed.deliveryProof ?? {}) as AnyRecord;
    const nextProof: AnyRecord = {
      ...prevProof,
      hasCode: true,
      codeSentAt: input.nowIso,
      codeSentChannels: channels,
      attempts: 0,
      maxAttempts: DELIVERY_CODE_MAX_ATTEMPTS,
      locked: false,
      verified: false,
      verifiedAt: null,
      verificationMethod: null,
      verifiedCode: null,
      status: 'pending',
    };

    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];
    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'livraison',
      actionLabel: 'Code de livraison demandé par le client',
      fromStatus: row.status,
      toStatus: row.status,
      details: `Code à 6 chiffres envoyé au client (${formatChannelListFr(channels)}). Identifiant client : ${row.customer_id || input.session.actorId}. Code non visible par l’équipe.`,
      internalOnly: false,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      deliveryProof: nextProof,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {
      order: hydrateFullOrder(db, refreshed).order,
      sentChannels: channels,
      sentAt: input.nowIso,
      clientCode: code,
    };
  });
}

export function verifyDeliveryCodeInDb(input: {
  orderId: string;
  code: string;
  method: 'client_code' | 'offline_code';
  session: SessionPayload;
  nowIso: string;
}):
  | {ok: true; order: AnyRecord; status: 'confirmed'}
  | {ok: false; order: AnyRecord; status: 'wrong_code' | 'locked'; attemptsRemaining: number; error: string}
  | {error: string; status: number} {
  const cleanCode = normalizeDeliveryCodeInput(input.code);
  if (cleanCode.length !== 6) {
    return {error: 'Le code de confirmation doit comporter exactement 6 chiffres.', status: 400};
  }

  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Commande introuvable.', status: 404};
    const codeRow = db
      .prepare('SELECT * FROM delivery_confirmation_codes WHERE order_id = ?')
      .get(row.id) as
      | {
          code_salt: string;
          code_hash: string;
          attempts: number;
          max_attempts: number;
          locked: number;
          verified: number;
        }
      | undefined;
    if (!codeRow) {
      return {
        error: 'Aucun code de confirmation n’a encore été généré par le client pour ce dossier.',
        status: 404,
      };
    }

    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const prevProof = (parsed.deliveryProof ?? {}) as AnyRecord;

    if (codeRow.verified === 1) {
      const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
      return {ok: true, order: hydrateFullOrder(db, refreshed).order, status: 'confirmed'};
    }

    if (codeRow.locked === 1 || codeRow.attempts >= codeRow.max_attempts) {
      const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
      return {
        ok: false,
        order: hydrateFullOrder(db, refreshed).order,
        status: 'locked',
        attemptsRemaining: 0,
        error: 'Code bloqué après 5 essais infructueux. Dossier marqué « À vérifier ».',
      };
    }

    const candidateHash = hashDeliveryCode(codeRow.code_salt, cleanCode);
    const matched = timingSafeHexEqual(codeRow.code_hash, candidateHash);
    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];

    if (matched) {
      db.prepare(
        `UPDATE delivery_confirmation_codes
         SET verified = 1, verified_at = ?, verification_method = ?, updated_at = ?
         WHERE order_id = ?`,
      ).run(input.nowIso, input.method, input.nowIso, row.id);

      const nextProof: AnyRecord = {
        ...prevProof,
        hasCode: true,
        attempts: codeRow.attempts,
        maxAttempts: codeRow.max_attempts,
        locked: false,
        verified: true,
        verifiedAt: input.nowIso,
        verifiedByClientId: row.customer_id || input.session.actorId,
        verificationMethod: input.method,
        verifiedCode: cleanCode,
        status: 'confirmed',
      };

      const prevShipments = Array.isArray(parsed.shipments) ? (parsed.shipments as AnyRecord[]) : [];
      const deliveredYmd = input.nowIso.slice(0, 10);
      const nextShipments = prevShipments.map((s) => ({
        ...s,
        status: 'livree',
        deliveredDate: s.deliveredDate || deliveredYmd,
      }));

      const historyEntry: AnyRecord = {
        id: `his-${crypto.randomUUID()}`,
        timestamp: input.nowIso,
        author: buildServerHistoryAuthor(input.session),
        action: 'livraison',
        actionLabel:
          input.method === 'offline_code'
            ? 'Code papier vérifié — Livraison confirmée'
            : 'Livraison confirmée par code',
        fromStatus: row.status,
        toStatus: 'livraison_client',
        details:
          input.method === 'offline_code'
            ? `Code hors ligne saisi au bureau vérifié avec succès par ${input.session.actorName}.`
            : `Code à 6 chiffres validé par le client (${row.customer_id || input.session.actorId}).`,
        internalOnly: false,
      };

      const nextOrder: AnyRecord = {
        ...parsed,
        status: row.status === 'archive' ? 'archive' : 'livraison_client',
        deliveryProof: nextProof,
        shipments: nextShipments,
        clientConfirmedReceiptAt: input.nowIso,
        history: [historyEntry, ...existingHistory],
        updatedAt: input.nowIso,
      };
      delete nextOrder.sharePermissions;

      db.prepare('UPDATE orders SET status = ?, data_json = ?, updated_at = ? WHERE id = ?').run(
        String(nextOrder.status),
        JSON.stringify(nextOrder),
        input.nowIso,
        row.id,
      );

      const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
      return {ok: true, order: hydrateFullOrder(db, refreshed).order, status: 'confirmed'};
    }

    const nextAttempts = codeRow.attempts + 1;
    const isNowLocked = nextAttempts >= codeRow.max_attempts;
    // Offline mismatch immediately flags dossier À vérifier as requested by spec.
    const nextProofStatus = isNowLocked || input.method === 'offline_code' ? 'to_verify' : 'pending';

    db.prepare(
      `UPDATE delivery_confirmation_codes
       SET attempts = ?, locked = ?, updated_at = ?
       WHERE order_id = ?`,
    ).run(nextAttempts, isNowLocked ? 1 : 0, input.nowIso, row.id);

    const nextProof: AnyRecord = {
      ...prevProof,
      hasCode: true,
      attempts: nextAttempts,
      maxAttempts: codeRow.max_attempts,
      locked: isNowLocked,
      verified: false,
      status: nextProofStatus,
    };

    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'livraison',
      actionLabel: isNowLocked
        ? 'Code bloqué (5 essais) — À vérifier'
        : input.method === 'offline_code'
          ? 'Code papier invalide — À vérifier'
          : 'Tentative de code de livraison échouée',
      fromStatus: row.status,
      toStatus: row.status,
      details: `Essai ${nextAttempts}/${codeRow.max_attempts}${nextProofStatus === 'to_verify' ? ' · Dossier marqué « À vérifier ».' : '.'}`,
      internalOnly: false,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      deliveryProof: nextProof,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    const remaining = Math.max(0, codeRow.max_attempts - nextAttempts);
    return {
      ok: false,
      order: hydrateFullOrder(db, refreshed).order,
      status: isNowLocked ? 'locked' : 'wrong_code',
      attemptsRemaining: remaining,
      error: isNowLocked
        ? 'Code bloqué après 5 essais infructueux. Dossier marqué « À vérifier ».'
        : input.method === 'offline_code'
          ? `Code ne correspondant pas. Dossier marqué « À vérifier » (${remaining} essai(s) restant(s)).`
          : `Code incorrect. Il vous reste ${remaining} essai(s).`,
    };
  });
}

export function reportArrivalIssueInDb(input: {
  orderId: string;
  action: 'report' | 'resolve';
  reason: string;
  session: SessionPayload;
  nowIso: string;
}):
  | {order: AnyRecord; clientMessage: string; offeredSolutions: string[]; channels: ActiveNotificationChannel[]}
  | {error: string; status: number} {
  return runInTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as unknown as OrderRow | undefined;
    if (!row) return {error: 'Dossier introuvable.', status: 404};
    const parsed = parseJsonSafe<AnyRecord>(row.data_json, {id: row.id});
    const existingHistory = Array.isArray(parsed.history) ? (parsed.history as AnyRecord[]) : [];

    if (input.action === 'resolve') {
      const prevIssue = (parsed.arrivalIssue ?? {}) as AnyRecord;
      const nextIssue: AnyRecord = {
        ...prevIssue,
        active: false,
        resolvedAt: input.nowIso,
        resolvedBy: input.session.actorName,
      };
      const historyEntry: AnyRecord = {
        id: `his-${crypto.randomUUID()}`,
        timestamp: input.nowIso,
        author: buildServerHistoryAuthor(input.session),
        action: 'modification',
        actionLabel: 'Problème à l’arrivée résolu',
        fromStatus: row.status,
        toStatus: row.status,
        details: input.reason.trim()
          ? `Résolu par ${input.session.actorName} : ${input.reason.trim()}`
          : `Résolu par ${input.session.actorName}. Les blocages sont levés.`,
        internalOnly: false,
      };
      const nextOrder: AnyRecord = {
        ...parsed,
        arrivalIssue: nextIssue,
        history: [historyEntry, ...existingHistory],
        updatedAt: input.nowIso,
      };
      delete nextOrder.sharePermissions;
      db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(nextOrder),
        input.nowIso,
        row.id,
      );
      const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
      return {
        order: hydrateFullOrder(db, refreshed).order,
        clientMessage: '',
        offeredSolutions: [],
        channels: [],
      };
    }

    const cleanReason = input.reason.trim().slice(0, 800);
    if (!cleanReason) {
      return {error: 'Le motif est obligatoire pour signaler un problème à l’arrivée.', status: 400};
    }

    const solutionsCfg = getArrivalIssueSettingsFromDb();
    const offeredSolutions = getEnabledArrivalIssueSolutions(solutionsCfg);
    const cusRow = row.customer_id
      ? (db
          .prepare('SELECT data_json FROM customers WHERE id = ?')
          .get(row.customer_id) as {data_json: string} | undefined)
      : undefined;
    const cusData = cusRow ? parseJsonSafe<AnyRecord>(cusRow.data_json, {}) : {};
    const channels = resolveCustomerActiveChannels(
      cusData.notificationChannels as {email?: boolean; sms?: boolean; app?: boolean} | undefined,
    );
    const ref = row.order_number || strOrNull(parsed.number) || row.id;
    const clientMessage = buildArrivalIssueClientMessage({
      orderRef: ref,
      reason: cleanReason,
      solutions: offeredSolutions,
    });

    const nextIssue: AnyRecord = {
      active: true,
      reason: cleanReason,
      reportedAt: input.nowIso,
      reportedBy: input.session.actorName,
      offeredSolutions,
      notifiedChannels: channels,
    };

    const historyEntry: AnyRecord = {
      id: `his-${crypto.randomUUID()}`,
      timestamp: input.nowIso,
      author: buildServerHistoryAuthor(input.session),
      action: 'modification',
      actionLabel: 'Problème à l’arrivée signalé',
      fromStatus: row.status,
      toStatus: row.status,
      details: `Motif : ${cleanReason}. Demande de solde auto et livraison bloquées. Client notifié (${channels.length > 0 ? formatChannelListFr(channels) : 'aucun canal actif'}).`,
      internalOnly: false,
    };

    const nextOrder: AnyRecord = {
      ...parsed,
      arrivalIssue: nextIssue,
      autoSendBalanceRequest: false,
      history: [historyEntry, ...existingHistory],
      updatedAt: input.nowIso,
    };
    delete nextOrder.sharePermissions;

    db.prepare('UPDATE orders SET data_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextOrder),
      input.nowIso,
      row.id,
    );

    const refreshed = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id) as unknown as OrderRow;
    return {
      order: hydrateFullOrder(db, refreshed).order,
      clientMessage,
      offeredSolutions,
      channels,
    };
  });
}
