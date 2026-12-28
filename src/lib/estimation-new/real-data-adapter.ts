import {
  calculateSaleLineTotal,
  calculateRentalLineTotal,
} from '@/lib/pricing-engine';
import type {
  Estimation,
  EstimationStatus,
  LedEnvironment,
  LedScreenShape,
  ProductLine,
} from '@/lib/estimation-new/types/estimation';

export interface RealCatalogProduct {
  id: string;
  reference: string;
  name: string;
  specs: string;
  category: ProductLine['category'];
  environments: LedEnvironment[];
  compatibleShapes: LedScreenShape[];
  availableFor: ('sale' | 'rental')[];
  dimensionsEnabled: boolean;
  widthMm?: number;
  heightMm?: number;
  pixelPitch?: string;
  pricingMode: 'per_tile' | 'per_sqm' | 'unconfigured';
  pricePerTile: number | null;
  salePricePerSqM: number | null;
  rentalPricePerDay: number | null;
  rentalPricePerHour: number | null;
  purchasePriceHT: number | null;
  salePriceHT: number | null;
  imageUrl?: string;
}

function toNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toIso(val: unknown): string {
  if (!val) return new Date(0).toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (val instanceof Date) return val.toISOString();
  return new Date(0).toISOString();
}

/**
 * Adapte un document Firestore `products` vers le catalogue du nouveau module
 * en réutilisant exactement les mêmes champs que `getProducts()` (`actions.ts`),
 * sans mélanger `pricePerTile` et `salePricePerSqM`, et sans remplacer un prix absent par 0.
 */
export function mapProductToCatalog(id: string, raw: Record<string, any>): RealCatalogProduct {
  const tileWidthCm = toNumberOrNull(raw.largeurDalle ?? raw.tileWidth);
  const tileHeightCm = toNumberOrNull(raw.hauteurDalle ?? raw.tileHeight);
  const dimensionsEnabled =
    raw.dimensionsEnabled !== undefined ? Boolean(raw.dimensionsEnabled) : Boolean(raw.hasDimensions);

  const pricePerTile = toNumberOrNull(raw.prixDalle ?? raw.pricePerTile);
  const salePricePerSqM = toNumberOrNull(raw.price ?? raw.salePricePerSqM);
  const rentalPricePerDay = toNumberOrNull(raw.prixLocationJour ?? raw.rentalPricePerDay);
  const rentalPricePerHour = toNumberOrNull(raw.prixLocationHeure ?? raw.rentalPricePerHour);
  const purchasePriceHT = toNumberOrNull(raw.purchasePriceHT ?? raw.purchasePrice ?? raw.costPrice);

  let pricingMode: RealCatalogProduct['pricingMode'] = 'unconfigured';
  let salePriceHT: number | null = null;

  if (dimensionsEnabled && tileWidthCm && tileHeightCm && pricePerTile !== null) {
    pricingMode = 'per_tile';
    salePriceHT = pricePerTile;
  } else if (salePricePerSqM !== null) {
    pricingMode = 'per_sqm';
    salePriceHT = salePricePerSqM;
  } else if (pricePerTile !== null) {
    pricingMode = 'per_tile';
    salePriceHT = pricePerTile;
  }

  // Category detection: screens ('dalle') vs accessories ('accessoire', 'processeur', 'structure', 'cable', 'flightcase')
  const rawCat = String(raw.category || raw.productType || raw.kind || '').toLowerCase();
  const rawName = String(raw.name || '').toLowerCase();
  let category: ProductLine['category'] = 'dalle';
  if (rawCat.includes('processeur') || rawCat.includes('processor') || rawName.includes('novastar') || rawName.includes('processeur')) {
    category = 'processeur';
  } else if (rawCat.includes('structure') || rawCat.includes('totem') || rawCat.includes('bridge')) {
    category = 'structure';
  } else if (
    raw.isAccessory === true ||
    rawCat.includes('accessoire') ||
    rawCat.includes('accessory') ||
    rawCat.includes('cable') ||
    rawCat.includes('câble') ||
    rawCat.includes('flight') ||
    rawCat.includes('case')
  ) {
    category = 'accessoire';
  }

  // Environments: aligned with getProducts() ('indoor', 'showcase', 'outdoor')
  const rawTypeSource = Array.isArray(raw.type)
    ? raw.type
    : typeof raw.type === 'string' && raw.type
      ? [raw.type]
      : raw.environment
        ? [raw.environment]
        : Array.isArray(raw.environments)
          ? raw.environments
          : [];
  const environments: LedEnvironment[] = [];
  for (const entry of rawTypeSource) {
    const val = String(entry || '').toLowerCase();
    if (val === 'indoor' || val === 'interieur' || val === 'intérieur') {
      if (!environments.includes('interieur')) environments.push('interieur');
    } else if (val === 'showcase' || val === 'vitrine' || val === 'semi-exterieur' || val === 'semi_exterieur') {
      if (!environments.includes('semi_exterieur')) environments.push('semi_exterieur');
    } else if (val === 'outdoor' || val === 'exterieur' || val === 'extérieur') {
      if (!environments.includes('exterieur')) environments.push('exterieur');
    }
  }
  if (category === 'dalle' && environments.length === 0) {
    environments.push('interieur');
  }

  // Compatible shapes: if not restricted by screenType/compatibleShapes, allow all 3 shapes like resolveProductShapes()
  const compatibleShapes: LedScreenShape[] = [];
  const rawShapes = Array.isArray(raw.compatibleShapes)
    ? raw.compatibleShapes
    : Array.isArray(raw.shapes)
      ? raw.shapes
      : [];
  for (const s of rawShapes) {
    const val = String(s || '').toLowerCase();
    if ((val === 'plat' || val === 'flat') && !compatibleShapes.includes('plat')) compatibleShapes.push('plat');
    if ((val === 'incurve' || val === 'incurvé' || val === 'curved') && !compatibleShapes.includes('incurve')) compatibleShapes.push('incurve');
    if (val === '360' && !compatibleShapes.includes('360')) compatibleShapes.push('360');
  }
  if (compatibleShapes.length === 0) {
    const st = String(raw.screenType || '').toLowerCase();
    if (st === 'curved' || st === 'incurve' || st === 'incurvé') compatibleShapes.push('incurve');
    else if (st === '360') compatibleShapes.push('360');
    else if (st === 'plat' || st === 'flat') compatibleShapes.push('plat');
    else if (category === 'dalle') compatibleShapes.push('plat', 'incurve', '360');
  }

  const rawAvailableFor = Array.isArray(raw.availableFor) ? raw.availableFor : Array.isArray(raw.mode) ? raw.mode : [];
  const availableFor = rawAvailableFor
    .map((m: unknown) => {
      const val = String(m || '').toLowerCase();
      if (val === 'vente' || val === 'sale') return 'sale';
      if (val === 'location' || val === 'rental') return 'rental';
      return null;
    })
    .filter((m): m is 'sale' | 'rental' => m === 'sale' || m === 'rental');

  const resolvedImage =
    raw.imageUrl ||
    raw.image ||
    (Array.isArray(raw.images) && raw.images.length > 0 ? raw.images[0] : undefined) ||
    raw.thumbnail;

  return {
    id,
    reference: String(raw.reference || raw.sku || id),
    name: String(raw.name || 'Produit sans nom'),
    specs: [raw.pitch ? `Pitch ${raw.pitch}` : null, raw.environment || null]
      .filter(Boolean)
      .join(' · '),
    category,
    environments,
    compatibleShapes,
    availableFor: availableFor.length > 0 ? availableFor : ['sale'],
    dimensionsEnabled,
    ...(tileWidthCm ? { widthMm: Math.round(tileWidthCm * 10) } : {}),
    ...(tileHeightCm ? { heightMm: Math.round(tileHeightCm * 10) } : {}),
    ...(raw.pitch ? { pixelPitch: String(raw.pitch) } : {}),
    pricingMode,
    pricePerTile,
    salePricePerSqM,
    rentalPricePerDay,
    rentalPricePerHour,
    purchasePriceHT,
    salePriceHT,
    ...(resolvedImage ? { imageUrl: String(resolvedImage) } : {}),
  };
}

/**
 * Réutilise directement `pricing-engine.ts` du configurateur actuel pour calculer
 * le prix de vente ou de location d'un produit réel (retourne `null` si le prix manque).
 */
export function computeRealProductLinePrice(
  product: RealCatalogProduct,
  mode: 'sale' | 'rental',
  widthM: number,
  heightM: number,
  quantity = 1,
  rentalDays = 1
): number | null {
  if (mode === 'sale') {
    if (product.pricingMode === 'per_tile') {
      if (product.pricePerTile === null || !product.widthMm || !product.heightMm) return null;
      return calculateSaleLineTotal(widthM, heightM, 0, quantity, {
        dimensionsEnabled: true,
        tileWidthCM: product.widthMm / 10,
        tileHeightCM: product.heightMm / 10,
        pricePerTile: product.pricePerTile,
      });
    }
    if (product.pricingMode === 'per_sqm' && product.salePricePerSqM !== null) {
      return calculateSaleLineTotal(widthM, heightM, product.salePricePerSqM, quantity, {
        dimensionsEnabled: false,
      });
    }
    return null;
  }

  // Location
  if (product.dimensionsEnabled && product.widthMm && product.heightMm && product.pricePerTile !== null) {
    return calculateRentalLineTotal(widthM, heightM, 0, 'day', rentalDays, quantity, {
      dimensionsEnabled: true,
      tileWidthCM: product.widthMm / 10,
      tileHeightCM: product.heightMm / 10,
      pricePerTile: product.pricePerTile,
    });
  }
  if (product.rentalPricePerDay !== null) {
    return calculateRentalLineTotal(widthM, heightM, product.rentalPricePerDay, 'day', rentalDays, quantity, {
      dimensionsEnabled: false,
    });
  }
  return null;
}

const QUOTE_STATUS_MAP: Record<string, EstimationStatus | string> = {
  pending: 'en_attente',
  processed: 'traite',
  in_progress: 'fournisseur', // Sens métier actuel : attribué / en cours côté fournisseur
  sent: 'sent', // Conservé tel quel : ne devient pas automatiquement « En livraison »
  delivered: 'livre',
  confirmed: 'reception_confirmee',
  archived: 'archive',
  trashed: 'corbeille',
  returned: 'retourne',
  rented: 'loue', // Distingué d'une commande classique (location)
};

const SALE_ORDER_STATUS_MAP: Record<string, EstimationStatus> = {
  commande: 'traite',
  archive: 'archive',
  corbeille: 'corbeille',
};

const RENTAL_ORDER_STATUS_MAP: Record<string, EstimationStatus> = {
  pending_validation: 'en_attente',
  validated: 'traite',
  shipped: 'en_livraison',
  completed: 'termine',
  cancelled: 'corbeille',
  corbeille: 'corbeille',
};

export function mapSourceStatus(
  source: 'quotes' | 'sale_orders' | 'rental_orders',
  rawStatus: unknown
): EstimationStatus | string {
  const s = String(rawStatus || '').trim();
  if (!s) return 'en_attente';
  if (source === 'quotes' && s in QUOTE_STATUS_MAP) return QUOTE_STATUS_MAP[s];
  if (source === 'sale_orders' && s in SALE_ORDER_STATUS_MAP) return SALE_ORDER_STATUS_MAP[s];
  if (source === 'rental_orders' && s in RENTAL_ORDER_STATUS_MAP) return RENTAL_ORDER_STATUS_MAP[s];
  return s;
}

export function mapLegacyRecordToEstimation(
  source: 'quotes' | 'sale_orders' | 'rental_orders',
  id: string,
  raw: Record<string, any>
): Record<string, any> {
  const createdAt = toIso(raw.createdAt);
  const updatedAt = toIso(raw.updatedAt || raw.createdAt);
  const mode =
    source === 'rental_orders' ||
    raw.transactionType === 'rental' ||
    raw.type === 'rental' ||
    String(raw.status || '').trim() === 'rented'
      ? 'location'
      : 'vente';

  const rawProducts = Array.isArray(raw.products)
    ? raw.products
    : raw.productName
      ? [
          {
            productId: raw.productId || id,
            name: raw.productName,
            quantity: raw.quantity || 1,
            price: raw.productPrice ?? null,
          },
        ]
      : [];

  const products = rawProducts.map((p: any, idx: number) => {
    const qty = Number(p?.quantity || 1);
    const widthM = toNumberOrNull(p?.widthM ?? p?.width);
    const heightM = toNumberOrNull(p?.heightM ?? p?.height);
    const lineTotal = toNumberOrNull(p?.lineTotal);
    const unitSale = toNumberOrNull(p?.salePriceHT ?? p?.price ?? p?.unitPrice);
    const resolvedSalePriceHT = unitSale ?? (lineTotal !== null && qty > 0 ? Math.round((lineTotal / qty) * 100) / 100 : null);
    return {
      id: String(p?.id || p?.productId || `${id}-line-${idx}`),
      reference: String(p?.reference || p?.productId || ''),
      name: String(p?.name || p?.productName || 'Produit'),
      category: 'dalle' as const,
      specs: '',
      quantity: qty,
      ...(widthM !== null ? { widthMm: Math.round(widthM * 1000), widthM } : {}),
      ...(heightM !== null ? { heightMm: Math.round(heightM * 1000), heightM } : {}),
      purchasePriceHT: toNumberOrNull(p?.purchasePriceHT ?? p?.purchasePrice),
      salePriceHT: resolvedSalePriceHT,
    };
  });

  const rawClient = raw.client && typeof raw.client === 'object' ? raw.client : {};
  const clientName = String(
    rawClient.representative ||
      rawClient.name ||
      raw.clientName ||
      raw.customerName ||
      raw.renterRepresentative ||
      [raw.firstName, raw.lastName].filter(Boolean).join(' ') ||
      rawClient.companyName ||
      raw.companyName ||
      'Client'
  );
  const clientCompany = String(
    rawClient.companyName || rawClient.company || raw.companyName || raw.customerCompany || raw.renterCompany || ''
  );
  const clientEmail = String(
    rawClient.email || raw.email || raw.customerEmail || raw.renterEmail || ''
  );
  const clientPhone = String(
    rawClient.phone || raw.phone || raw.customerPhone || raw.renterPhone || ''
  );
  const clientBillingAddress = String(
    rawClient.address || rawClient.billingAddress || raw.address || raw.customerAddress || raw.renterAddress || ''
  );
  const clientShippingAddress = String(
    rawClient.shippingAddress || raw.shippingAddress || clientBillingAddress
  );

  return {
    id: `${source}:${id}`,
    sourceCollection: source,
    sourceId: id,
    number: String(raw.number || raw.orderNumber || id),
    orderNumber: raw.orderNumber ? String(raw.orderNumber) : undefined,
    quoteId: raw.quoteId ? String(raw.quoteId) : undefined,
    mode,
    status: mapSourceStatus(source, raw.status),
    rawStatus: String(raw.status || ''),
    createdAt,
    updatedAt,
    customerId: raw.customerId ? String(raw.customerId) : undefined,
    assignedSalesUid:
      raw.assignedSalesUid || raw.commercialId || raw.salesUid
        ? String(raw.assignedSalesUid || raw.commercialId || raw.salesUid)
        : undefined,
    assignedSalesName:
      raw.assignedSalesName || raw.commercialName || raw.salesName
        ? String(raw.assignedSalesName || raw.commercialName || raw.salesName)
        : undefined,
    supplierId: raw.supplierId ? String(raw.supplierId) : undefined,
    supplierName: raw.supplierName ? String(raw.supplierName) : undefined,
    supplierReadyForDelivery: Boolean(raw.supplierReadyForDelivery),
    supplierStatus: raw.supplierStatus ? String(raw.supplierStatus) : undefined,
    forwarderId: raw.forwarderId ? String(raw.forwarderId) : undefined,
    forwarderName: raw.forwarderName ? String(raw.forwarderName) : undefined,
    trackingNumber: raw.trackingNumber ? String(raw.trackingNumber) : undefined,
    paymentStatus: raw.paymentStatus ? String(raw.paymentStatus) : undefined,
    paymentConfirmed: Boolean(raw.paymentConfirmed || raw.paymentStatus === 'paye'),
    rentalStart: raw.rentalStartDate || raw.rentalStart || undefined,
    rentalEnd: raw.rentalEndDate || raw.rentalEnd || undefined,
    totalHT: toNumberOrNull(raw.subtotal ?? raw.totalHT),
    totalTTC: toNumberOrNull(raw.totalClient ?? raw.totalQuote ?? raw.totalAmount ?? raw.amountPaid),
    totalClient: toNumberOrNull(raw.totalClient ?? raw.totalQuote ?? raw.totalAmount ?? raw.amountPaid),
    totalPurchase: toNumberOrNull(raw.totalPurchase),
    ...(toNumberOrNull(raw.deliveryCost) !== null ? { deliveryCost: toNumberOrNull(raw.deliveryCost) } : {}),
    ...(toNumberOrNull(raw.installationCost) !== null ? { installationCost: toNumberOrNull(raw.installationCost) } : {}),
    globalDiscountType: 'percent',
    globalDiscountValue: 0,
    shippingFeeHT: toNumberOrNull(raw.deliveryCost) ?? 0,
    installationFeeHT: toNumberOrNull(raw.installationCost) ?? 0,
    vatRate: 0.2,
    paymentConfig: {
      planType: 'integral',
      depositMode: 'percent',
      depositValue: 30,
      balanceDue: 'avant_expedition',
    },
    currentVersion: 1,
    payments: [],
    paymentRequests: [],
    invoices: [],
    history: [],
    versions: [],
    messages: [],
    shipments: [],
    sitePhotos: [],
    leadTime: {
      startDate: createdAt.slice(0, 10),
      supplierLeadDays: 10,
      internalLeadDays: 5,
      calendarMode: 'ouvrables',
    },
    receipt: {
      status: 'a_commander',
      carrier: '',
      trackingNumber: '',
      destination: 'Entrepôt',
      shippedDate: '',
      estimatedDeliveryDate: '',
      actualReceiptDate: '',
      events: [],
    },
    sharePermissions: {
      supplier: {
        clientIdentity: false,
        deliveryAddress: false,
        products: false,
        productPhotos: false,
        purchasePriceHT: false,
        leadTimes: false,
        sitePhoto: false,
        supplierInstructions: false,
      },
      forwarder: {
        clientIdentity: false,
        deliveryAddress: false,
        products: false,
        productPhotos: false,
        purchasePriceHT: false,
        leadTimes: false,
        sitePhoto: false,
        supplierInstructions: false,
      },
      destination: 'warehouse',
    },
    client: {
      name: clientName,
      company: clientCompany,
      email: clientEmail,
      phone: clientPhone,
      address: clientShippingAddress,
      billingAddress: clientBillingAddress,
      shippingAddress: clientShippingAddress,
    },
    products,
    readOnlyLegacy: true,
  };
}

/**
 * Déduplique les dossiers : si un devis (`quotes`) est déjà devenu une commande
 * (`sale_orders`, `rental_orders` ou `estimation_new_orders`), il n'apparaît qu'une seule fois.
 */
export function deduplicateRecords(records: Record<string, any>[]): Record<string, any>[] {
  const orderQuoteIds = new Set<string>();
  const orderNumbers = new Set<string>();

  for (const r of records) {
    if (r.sourceCollection !== 'quotes') {
      if (r.quoteId) orderQuoteIds.add(String(r.quoteId));
      if (r.orderNumber) orderNumbers.add(String(r.orderNumber));
    }
  }

  return records.filter((r) => {
    if (r.sourceCollection === 'quotes') {
      if (orderQuoteIds.has(String(r.sourceId))) return false;
      if (r.number && orderNumbers.has(String(r.number))) return false;
    }
    return true;
  });
}

/**
 * Liste blanche stricte des champs autorisés pour fournisseur et transitaire.
 * Aucune coordonnée client, aucun prix de vente ni marge.
 */
export function sanitizeRecordForPartner(
  record: Record<string, any>,
  partnerRole: 'fournisseur' | 'transitaire'
): Record<string, any> {
  const safeProducts = Array.isArray(record.products)
    ? record.products.map((p: any) => ({
        id: p.id,
        reference: p.reference,
        name: p.name,
        category: p.category,
        specs: p.specs,
        quantity: p.quantity,
        ...(partnerRole === 'fournisseur'
          ? { purchasePriceHT: p.purchasePriceHT ?? null }
          : {}),
      }))
    : [];

  if (partnerRole === 'fournisseur') {
    return {
      id: record.id,
      sourceCollection: record.sourceCollection,
      number: record.number,
      orderNumber: record.orderNumber,
      mode: record.mode,
      status: record.status,
      rawStatus: record.rawStatus,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      supplierId: record.supplierId,
      supplierReadyForDelivery: Boolean(record.supplierReadyForDelivery),
      totalPurchase: record.totalPurchase ?? null,
      products: safeProducts,
      client: {
        name: 'Confidentiel',
        company: '',
        email: '',
        phone: '',
        billingAddress: '',
        shippingAddress: '',
      },
      readOnlyLegacy: Boolean(record.readOnlyLegacy),
    };
  }

  return {
    id: record.id,
    sourceCollection: record.sourceCollection,
    number: record.orderNumber || record.number,
    orderNumber: record.orderNumber,
    mode: record.mode,
    status: record.status,
    rawStatus: record.rawStatus,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    forwarderId: record.forwarderId,
    supplierReadyForDelivery: Boolean(record.supplierReadyForDelivery),
    isReadOnly: !Boolean(record.supplierReadyForDelivery),
    trackingNumber: record.trackingNumber || '',
    products: safeProducts,
    client: {
      name: 'Confidentiel',
      company: '',
      email: '',
      phone: '',
      billingAddress: '',
      shippingAddress: record.client?.shippingAddress || record.deliveryAddress || '',
    },
    readOnlyLegacy: Boolean(record.readOnlyLegacy),
  };
}

/**
 * Liste explicite de champs autorisés pour le portail client (`/api/boutique/estimation-new/*`).
 */
export function sanitizeRecordForClient(record: Record<string, any>): Record<string, any> {
  const safeProducts = Array.isArray(record.products)
    ? record.products.map((p: any) => ({
        id: p.id,
        reference: p.reference,
        name: p.name,
        quantity: p.quantity,
        salePriceHT: p.salePriceHT ?? null,
      }))
    : [];

  return {
    id: record.id,
    sourceCollection: record.sourceCollection,
    number: record.number,
    orderNumber: record.orderNumber,
    mode: record.mode,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    totalClient: record.totalClient ?? null,
    trackingNumber: record.trackingNumber || '',
    products: safeProducts,
    readOnlyLegacy: Boolean(record.readOnlyLegacy),
  };
}

/**
 * Liste blanche explicite des champs catalogue par rôle pour `/api/estimation-new/reference`.
 */
export function sanitizeCatalogProductForRole(
  product: RealCatalogProduct,
  role: 'admin' | 'commercial' | 'fournisseur' | 'transitaire'
): Record<string, any> {
  if (role === 'admin' || role === 'commercial') {
    return product;
  }
  if (role === 'fournisseur') {
    return {
      reference: product.reference,
      name: product.name,
      specs: product.specs,
      category: product.category,
      environments: product.environments,
      compatibleShapes: product.compatibleShapes,
      availableFor: product.availableFor,
      dimensionsEnabled: product.dimensionsEnabled,
      ...(product.widthMm !== undefined ? { widthMm: product.widthMm } : {}),
      ...(product.heightMm !== undefined ? { heightMm: product.heightMm } : {}),
      ...(product.pixelPitch !== undefined ? { pixelPitch: product.pixelPitch } : {}),
      purchasePriceHT: product.purchasePriceHT,
      ...(product.imageUrl !== undefined ? { imageUrl: product.imageUrl } : {}),
    };
  }
  // Transitaire : aucun prix d'achat, aucun prix de vente, aucune marge
  return {
    reference: product.reference,
    name: product.name,
    specs: product.specs,
    category: product.category,
    environments: product.environments,
    compatibleShapes: product.compatibleShapes,
    dimensionsEnabled: product.dimensionsEnabled,
    ...(product.widthMm !== undefined ? { widthMm: product.widthMm } : {}),
    ...(product.heightMm !== undefined ? { heightMm: product.heightMm } : {}),
    ...(product.pixelPitch !== undefined ? { pixelPitch: product.pixelPitch } : {}),
    ...(product.imageUrl !== undefined ? { imageUrl: product.imageUrl } : {}),
  };
}
