export type Role =
  | 'administrateur'
  | 'commercial'
  | 'fournisseur'
  | 'transitaire'
  | 'entrepot'
  | 'client';

/** Roles visible in the main top navigation (entrepot is intentionally excluded per Part C.1). */
export const TOP_MENU_ROLES: ReadonlyArray<{ id: Exclude<Role, 'entrepot'>; label: string }> = [
  { id: 'administrateur', label: 'Administrateur' },
  { id: 'commercial', label: 'Commercial' },
  { id: 'fournisseur', label: 'Fournisseur' },
  { id: 'transitaire', label: 'Transitaire' },
  { id: 'client', label: 'Client' },
];

export const ALL_ROLES: ReadonlyArray<Role> = [
  'administrateur',
  'commercial',
  'fournisseur',
  'transitaire',
  'entrepot',
  'client',
];

export type OrderStatus =
  | 'en_attente'
  | 'traitee'
  | 'en_preparation'
  | 'prete'
  | 'recuperee'
  | 'livree_entrepot'
  | 'livree_client';

export type OrderStage =
  | 'en_attente'
  | 'traitee'
  | 'fournisseur'
  | 'transitaire'
  | 'entrepot'
  | 'archivees';

export type PaymentStatus = 'payee' | 'a_payer' | 'remboursee';

export type PermissionKey =
  | 'client'
  | 'adresse'
  | 'produits'
  | 'photos'
  | 'prix_achat'
  | 'delais'
  | 'photo_site'
  | 'instructions_fournisseur';

export interface PermissionRowMeta {
  key: PermissionKey;
  label: string;
  description: string;
}

export const PERMISSION_ROWS: ReadonlyArray<PermissionRowMeta> = [
  { key: 'client', label: 'Client', description: 'Nom du client' },
  { key: 'adresse', label: 'Adresse', description: 'Adresse de livraison' },
  { key: 'produits', label: 'Produits', description: 'Désignations et quantités' },
  { key: 'photos', label: 'Photos', description: 'Photos des produits' },
  { key: 'prix_achat', label: 'Prix d’achat', description: 'Tarif d’achat fournisseur' },
  { key: 'delais', label: 'Délais', description: 'Dates et délais prévus' },
  { key: 'photo_site', label: 'Photo du site', description: 'Photo d’accès au chantier' },
  {
    key: 'instructions_fournisseur',
    label: 'Instructions fournisseur',
    description: 'Consignes particulières de préparation',
  },
];

export interface RolePermissionSet {
  client: boolean;
  adresse: boolean;
  produits: boolean;
  photos: boolean;
  prix_achat: boolean;
  delais: boolean;
  photo_site: boolean;
  instructions_fournisseur: boolean;
}

export interface PermissionMatrix {
  fournisseur: RolePermissionSet;
  transitaire: RolePermissionSet;
}

export interface HistoryEntry {
  id: string;
  at: string;
  actorRole: Role;
  actorLabel: string;
  action: string;
  details: string;
}

export interface OrderProduct {
  id: string;
  name: string;
  sku: string;
  quantity: number;
  unitPriceHT: number;
}

export interface Order {
  id: string;
  reference: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  receivedAtWarehouse: boolean;
  receivedAtWarehouseAt?: string | null;
  deliveredToClientAt?: string | null;
  clientId: string;
  clientName: string;
  clientAddress: string;
  supplierId: string | null;
  supplierName: string | null;
  forwarderId: string | null;
  forwarderName: string | null;
  deliveryNotes: string;
  plannedPickupDate: string | null;
  plannedDeliveryDate: string | null;
  products: OrderProduct[];
  photos: string[];
  sitePhoto: string | null;
  supplierInstructions: string;
  totalHT: number;
  tvaRate: number;
  totalTTC: number;
  purchasePrice: number;
  depositPaid: boolean;
  balancePaid: boolean;
  refunded: boolean;
  paymentStatus: PaymentStatus;
  issueFlag: boolean;
  issueReason?: string | null;
  permissionException: PermissionMatrix | null;
  history: HistoryEntry[];
}

/** Order payload after strict server-side permission and role redaction. */
export interface RedactedOrder {
  id: string;
  reference: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  statusLabel: string;
  stage: OrderStage;
  receivedAtWarehouse: boolean;
  receivedAtWarehouseAt?: string | null;
  deliveredToClientAt?: string | null;
  clientId?: string;
  clientName?: string;
  clientAddress?: string;
  supplierId: string | null;
  supplierName: string | null;
  forwarderId: string | null;
  forwarderName: string | null;
  deliveryNotes?: string;
  plannedPickupDate?: string | null;
  plannedDeliveryDate?: string | null;
  products?: OrderProduct[];
  photos?: string[];
  sitePhoto?: string | null;
  supplierInstructions?: string;
  totalHT?: number;
  tvaRate?: number;
  totalTTC?: number;
  purchasePrice?: number;
  depositPaid?: boolean;
  balancePaid?: boolean;
  refunded?: boolean;
  paymentStatus?: PaymentStatus;
  canLaunchDelivery?: boolean;
  issueFlag: boolean;
  issueReason?: string | null;
  hasPermissionException?: boolean;
  effectivePermissions?: PermissionMatrix;
  permissionException?: PermissionMatrix | null;
  showPermissionShield: boolean;
  history?: HistoryEntry[];
  redactedFields: PermissionKey[];
}

export interface OrderFilters {
  stage?: OrderStage | 'toutes';
  subStatus?:
    | 'non_traitee'
    | 'a_transmettre'
    | 'a_preparer'
    | 'prete'
    | 'recuperee'
    | 'en_attente_reception'
    | 'recue'
    | 'livree_entrepot'
    | 'livree_client';
  payment?: PaymentStatus;
  issue?: boolean;
  balanceDue?: boolean;
  search?: string;
}

export interface OrderCounts {
  total: number;
  stages: {
    en_attente: number;
    traitee: number;
    fournisseur: number;
    transitaire: number;
    entrepot: number;
    archivees: number;
  };
  details: {
    non_traitee: number;
    a_transmettre: number;
    a_preparer: number;
    prete: number;
    recuperee: number;
    en_attente_reception: number;
    recue: number;
    livree_entrepot: number;
    livree_client: number;
    solde_a_encaisser: number;
  };
  payments: {
    payee: number;
    a_payer: number;
    remboursee: number;
  };
  a_traiter: number;
}

export interface OrdersApiResponse {
  orders: RedactedOrder[];
  counts: OrderCounts;
  totals: {
    totalHT: number;
    totalTTC: number;
  } | null;
}

export interface DelayRuleItem {
  id: string;
  label: string;
  days: number;
}

export interface GeneralSettings {
  companyName: string;
  defaultTvaRate: number;
  warehouseLabel: string;
  enforceBalanceRule: boolean;
  /** Out of scope: preserved as-is, do not sort or remove duplicate 3-day entry or safety margin. */
  delaySettings: {
    items: DelayRuleItem[];
    safetyMarginDays: number;
  };
}

export interface ReferenceActor {
  id: string;
  name: string;
  city: string;
}

export interface ReferenceData {
  suppliers: ReferenceActor[];
  forwarders: ReferenceActor[];
  clients: ReferenceActor[];
}
