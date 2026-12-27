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

export function getSalesRepByName(_name?: string | null): ActorProfile | undefined {
  return undefined;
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
