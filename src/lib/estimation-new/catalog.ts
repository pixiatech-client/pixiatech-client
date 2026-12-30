import type {
  ActorProfile,
  AppNotification,
  AuditLogEntry,
  Customer,
  Estimation,
  LedEnvironment,
  LedScreenShape,
  LogisticsReceipt,
  ProductLine,
  SiteAttachment,
  Supplier,
} from '@/lib/estimation-new/types/estimation';

export interface CatalogProduct {
  reference: string;
  name: string;
  specs: string;
  category: ProductLine['category'];
  environments?: LedEnvironment[];
  compatibleShapes?: LedScreenShape[];
  widthMm?: number;
  heightMm?: number;
  pixelPitch?: string;
  purchasePriceHT: number;
  salePriceHT: number;
  imageUrl?: string;
}

export const SAMPLE_PHOTOS: SiteAttachment[] = [];
export const CATALOG_PRODUCTS: CatalogProduct[] = [];
export const PRODUCT_CATALOG: CatalogProduct[] = CATALOG_PRODUCTS;
export const SUPPLIERS: Supplier[] = [];

export function setRealCatalogProducts(products: CatalogProduct[]): void {
  CATALOG_PRODUCTS.splice(0, CATALOG_PRODUCTS.length, ...products);
}

export function setRealSuppliers(suppliers: Supplier[]): void {
  SUPPLIERS.splice(0, SUPPLIERS.length, ...suppliers);
}

/**
 * Resolves a product image dynamically from the live `PRODUCT_CATALOG`
 * (populated asynchronously after mount via `setRealCatalogProducts`).
 */
export function findCatalogProductImage(line: {
  id?: string;
  reference?: string;
  name?: string;
}): string | undefined {
  const ref = String(line.reference || '').trim();
  const id = String(line.id || '').trim();
  const name = String(line.name || '').trim().toLowerCase();
  const match = PRODUCT_CATALOG.find(
    (item) =>
      (ref && item.reference === ref) ||
      (id && item.reference === id) ||
      (name && item.name.trim().toLowerCase() === name),
  );
  return match?.imageUrl;
}

const NEXT_IMAGE_ALLOWED_HOSTS = new Set([
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'pixiatech.com',
  'i.postimg.cc',
  'images.unsplash.com',
]);

/**
 * Returns lightweight thumbnail and full-size preview URLs using Next.js image optimization
 * for supported local/remote hosts, falling back to the raw URL otherwise.
 */
export function getProductImageVariants(rawUrl?: string | null): {
  thumbUrl: string;
  fullUrl: string;
} | null {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!clean) return null;
  if (clean.startsWith('data:') || clean.startsWith('blob:') || clean.startsWith('/_next/image')) {
    return { thumbUrl: clean, fullUrl: clean };
  }
  let optimizable = clean.startsWith('/') && !clean.startsWith('//');
  if (!optimizable && clean.startsWith('https://')) {
    try {
      const host = new URL(clean).hostname.toLowerCase();
      optimizable = NEXT_IMAGE_ALLOWED_HOSTS.has(host);
    } catch {
      optimizable = false;
    }
  }
  if (!optimizable) return { thumbUrl: clean, fullUrl: clean };
  return {
    thumbUrl: `/_next/image?url=${encodeURIComponent(clean)}&w=128&q=75`,
    fullUrl: `/_next/image?url=${encodeURIComponent(clean)}&w=1200&q=75`,
  };
}
export const ACTORS: Record<string, ActorProfile> = {
  admin: {
    id: 'admin',
    name: 'Administrateur',
    role: 'admin',
    roleLabel: 'Administrateur',
    phone: '',
    email: '',
    initials: 'AD',
  },
};
export const SALES_REP_PROFILES: ActorProfile[] = [];

export function setRealSalesReps(reps: ActorProfile[]): void {
  SALES_REP_PROFILES.splice(0, SALES_REP_PROFILES.length, ...reps);
}

export function getSalesRepByName(name?: string | null): ActorProfile | undefined {
  const clean = typeof name === 'string' ? name.trim().toLowerCase() : '';
  if (!clean) return undefined;
  return SALES_REP_PROFILES.find(
    (rep) =>
      rep.name.trim().toLowerCase() === clean ||
      rep.email.trim().toLowerCase() === clean ||
      rep.id === name,
  );
}

export function makeCustomerActor(customer: Customer): ActorProfile {
  const fullName = customer.name || customer.company || 'Client';
  const initials =
    fullName
      .split(/\s+/)
      .map((p) => p[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'CL';

  return {
    id: customer.id,
    name: fullName,
    role: 'client',
    roleLabel: 'Client',
    phone: customer.phone,
    email: customer.email,
    initials,
  };
}

export function createEmptyReceipt(destination = 'Entrepôt'): LogisticsReceipt {
  return {
    status: 'a_commander',
    carrier: '',
    trackingNumber: '',
    destination,
    shippedDate: '',
    estimatedDeliveryDate: '',
    actualReceiptDate: '',
    events: [],
  };
}

export interface InitialPixiaTechData {
  estimations: Estimation[];
  customers: Customer[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
}

/**
 * État initial vide (aucune donnée factice ni estimation de test).
 * Les vraies données sont chargées depuis Firestore.
 */
export function createInitialPixiaTechData(): InitialPixiaTechData {
  return {
    estimations: [],
    customers: [],
    notifications: [],
    auditLogs: [],
  };
}

export function buildRentalAlertTestOrders(
  _baseNowMs?: number,
  _opts?: { warehouseName?: string }
): Estimation[] {
  return [];
}
