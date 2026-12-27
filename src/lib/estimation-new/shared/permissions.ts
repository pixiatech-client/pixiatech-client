export type ShareableSectionKey =
  | 'clientIdentity'
  | 'deliveryAddress'
  | 'products'
  | 'productPhotos'
  | 'purchasePriceHT'
  | 'leadTimes'
  | 'sitePhoto'
  | 'supplierInstructions';

export type ForbiddenSectionKey =
  | 'billingAddress'
  | 'assignedSales'
  | 'commercialPricing'
  | 'internalAndClientNotes';

export type DeliveryDestination = 'warehouse' | 'client';
export type RecipientRole = 'supplier' | 'forwarder';

export type RecipientPermissions = Record<ShareableSectionKey, boolean>;

export interface OrderSharePermissions {
  supplier: RecipientPermissions;
  forwarder: RecipientPermissions;
  destination: DeliveryDestination;
  isException?: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DefaultSharePermissionsConfig {
  applyToAll: boolean;
  supplier: RecipientPermissions;
  forwarder: RecipientPermissions;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ShareableSectionMeta {
  key: ShareableSectionKey;
  label: string;
  shortLabel: string;
  note?: string;
}

export interface ForbiddenSectionMeta {
  key: ForbiddenSectionKey;
  label: string;
}

export const DEFAULT_WAREHOUSE_ADDRESS = '18 rue Denis Papin, 93500 Pantin';

export const SHAREABLE_SECTIONS: readonly ShareableSectionMeta[] = [
  {
    key: 'clientIdentity',
    label: 'Client : nom, entreprise, téléphone, e-mail',
    shortLabel: 'Identité client (nom, entreprise, téléphone, e-mail)',
    note: 'Désactivé par défaut',
  },
  {
    key: 'deliveryAddress',
    label: 'Adresse de livraison',
    shortLabel: 'Adresse de livraison',
    note: 'Le transitaire en a besoin',
  },
  {
    key: 'products',
    label: 'Produits : référence, désignation, spécifications, quantité',
    shortLabel: 'Produits (référence, désignation, spécifications, quantité)',
    note: 'Sans aucun prix',
  },
  {
    key: 'productPhotos',
    label: 'Photos des produits',
    shortLabel: 'Photos des produits',
  },
  {
    key: 'purchasePriceHT',
    label: 'Prix d’achat HT',
    shortLabel: 'Prix d’achat HT',
    note: 'Désactivé par défaut',
  },
  {
    key: 'leadTimes',
    label: 'Délais (fournisseur, interne, date annoncée)',
    shortLabel: 'Délais prévisionnels',
  },
  {
    key: 'sitePhoto',
    label: 'Photo du site et sa légende',
    shortLabel: 'Photo du site et sa légende',
  },
  {
    key: 'supplierInstructions',
    label: 'Instructions fournisseur',
    shortLabel: 'Instructions fournisseur',
    note: 'Visibles seulement après transmission',
  },
] as const;

export const FORBIDDEN_SECTIONS: readonly ForbiddenSectionMeta[] = [
  {
    key: 'billingAddress',
    label: 'Adresse de facturation',
  },
  {
    key: 'assignedSales',
    label: 'Commercial assigné',
  },
  {
    key: 'commercialPricing',
    label: 'Prix de vente, remises, TVA, totaux, marge brute',
  },
  {
    key: 'internalAndClientNotes',
    label: 'Notes client et notes internes',
  },
] as const;

export const SHAREABLE_KEY_SET: ReadonlySet<string> = new Set(
  SHAREABLE_SECTIONS.map((section) => section.key),
);

export const FORBIDDEN_KEY_SET: ReadonlySet<string> = new Set(
  FORBIDDEN_SECTIONS.map((section) => section.key),
);

export const FORBIDDEN_WIRE_KEYS: ReadonlySet<string> = new Set([
  'billingAddress',
  'sameBillingAsShipping',
  'assignedSalesName',
  'salePriceHT',
  'discountPercent',
  'globalDiscountType',
  'globalDiscountValue',
  'shippingFeeHT',
  'installationFeeHT',
  'vatRate',
  'taxMode',
  'totalHT',
  'totalTTC',
  'grossMarginHT',
  'invoices',
  'payments',
  'paymentRequests',
  'paymentConfig',
  'paymentStatus',
  'internalNotes',
  'clientNotes',
  'versions',
  'sharePermissions',
  'customerId',
  'trashReason',
  'clientConfirmedReceiptNote',
  'unreadForInternal',
  'internalOnly',
  'internalChanges',
  'internalPriceDetails',
]);

export function createEmptyPermissions(): RecipientPermissions {
  return {
    clientIdentity: false,
    deliveryAddress: false,
    products: false,
    productPhotos: false,
    purchasePriceHT: false,
    leadTimes: false,
    sitePhoto: false,
    supplierInstructions: false,
  };
}

export function createFullPermissions(): RecipientPermissions {
  return {
    clientIdentity: true,
    deliveryAddress: true,
    products: true,
    productPhotos: true,
    purchasePriceHT: true,
    leadTimes: true,
    sitePhoto: true,
    supplierInstructions: true,
  };
}

export function createDefaultOrderSharePermissions(
  destination: DeliveryDestination = 'warehouse',
): OrderSharePermissions {
  return {
    supplier: createEmptyPermissions(),
    forwarder: createEmptyPermissions(),
    destination,
  };
}

export function createDefaultSharePermissionsConfig(): DefaultSharePermissionsConfig {
  return {
    applyToAll: false,
    supplier: createEmptyPermissions(),
    forwarder: createEmptyPermissions(),
  };
}

export function clonePermissions(
  source?: Partial<RecipientPermissions> | null,
): RecipientPermissions {
  const base = createEmptyPermissions();
  if (!source || typeof source !== 'object') return base;
  for (const section of SHAREABLE_SECTIONS) {
    if (Object.prototype.hasOwnProperty.call(source, section.key)) {
      base[section.key] = Boolean(source[section.key]);
    }
  }
  return base;
}

export function normalizeOrderSharePermissions(
  raw?: Partial<OrderSharePermissions> | null,
  fallbackDestination: DeliveryDestination = 'warehouse',
): OrderSharePermissions {
  const destination: DeliveryDestination =
    raw?.destination === 'client'
      ? 'client'
      : raw?.destination === 'warehouse'
        ? 'warehouse'
        : fallbackDestination;
  return {
    supplier: clonePermissions(raw?.supplier),
    forwarder: clonePermissions(raw?.forwarder),
    destination,
    ...(raw?.isException === true ? {isException: true} : {}),
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export type PermissionsValidationResult =
  | {ok: true; value: RecipientPermissions}
  | {ok: false; error: string; forbiddenKeys: string[]};

export function validatePermissionsPatch(raw: unknown): PermissionsValidationResult {
  if (raw === undefined || raw === null) {
    return {ok: true, value: createEmptyPermissions()};
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: 'Format de permissions invalide.',
      forbiddenKeys: [],
    };
  }

  const record = raw as Record<string, unknown>;
  const forbiddenKeys: string[] = [];
  const unknownKeys: string[] = [];
  const sanitized = createEmptyPermissions();

  for (const key of Object.keys(record)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      forbiddenKeys.push(key);
      continue;
    }
    if (FORBIDDEN_KEY_SET.has(key) || FORBIDDEN_WIRE_KEYS.has(key)) {
      forbiddenKeys.push(key);
      continue;
    }
    if (!SHAREABLE_KEY_SET.has(key)) {
      unknownKeys.push(key);
      continue;
    }
    const val = record[key];
    if (typeof val !== 'boolean') {
      return {
        ok: false,
        error: `La permission « ${key} » doit être un booléen.`,
        forbiddenKeys: [],
      };
    }
    sanitized[key as ShareableSectionKey] = val;
  }

  if (forbiddenKeys.length > 0) {
    return {
      ok: false,
      error: `Ces champs sont marqués « Jamais partagé » et ne peuvent pas être activés : ${forbiddenKeys.join(', ')}.`,
      forbiddenKeys,
    };
  }

  if (unknownKeys.length > 0) {
    return {
      ok: false,
      error: `Permissions inconnues rejetées : ${unknownKeys.join(', ')}.`,
      forbiddenKeys: unknownKeys,
    };
  }

  return {ok: true, value: sanitized};
}

export function getEnabledSectionKeys(
  perms?: Partial<RecipientPermissions> | null,
): ShareableSectionKey[] {
  if (!perms) return [];
  return SHAREABLE_SECTIONS.filter((s) => Boolean(perms[s.key])).map((s) => s.key);
}

export function getEnabledSectionLabels(
  perms?: Partial<RecipientPermissions> | null,
): string[] {
  if (!perms) return [];
  return SHAREABLE_SECTIONS.filter((s) => Boolean(perms[s.key])).map((s) => s.shortLabel);
}

export function countEnabledSections(perms?: Partial<RecipientPermissions> | null): number {
  return getEnabledSectionKeys(perms).length;
}

export type ServerAuditAction =
  | 'view_list'
  | 'view_order'
  | 'transmit'
  | 'update_permissions'
  | 'update_destination'
  | 'forwarder_pickup'
  | 'forwarder_delivered'
  | 'forwarder_logistics'
  | 'supplier_read'
  | 'supplier_expected_days'
  | 'supplier_ready'
  | 'customer_call'
  | 'customer_call_correction'
  | 'risk_alert_shown'
  | 'risk_approval_requested'
  | 'risk_approval_decided'
  | 'pdf_email_sent'
  | 'denied';

export interface ServerAuditChange {
  field: string;
  before?: string;
  after?: string;
}

export interface ServerAuditRecord {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole:
    | 'admin'
    | 'commercial'
    | 'entrepot'
    | 'fournisseur'
    | 'transitaire'
    | 'client';
  actorRoleLabel: string;
  action: ServerAuditAction;
  actionLabel: string;
  orderId: string;
  orderNumber: string;
  estimationNumber: string;
  recipientRole?: RecipientRole | null;
  recipientId?: string | null;
  details?: string;
  changes?: ServerAuditChange[];
}

export const TRANSMITTED_STATUSES: ReadonlySet<string> = new Set([
  'fournisseur',
  'retourne',
  'en_livraison',
  'livre',
  'reception_confirmee',
  'livraison_client',
]);

export function isTransmittedOrderStatus(status?: string | null): boolean {
  return typeof status === 'string' && TRANSMITTED_STATUSES.has(status);
}
