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

function toIsoDateYmd(value: any): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
    return '';
  }
  const iso = toIso(value);
  return iso && iso !== new Date(0).toISOString() ? iso.slice(0, 10) : '';
}

function normalizeLegacyRentalPeriod(
  raw: Record<string, any>,
  rawProducts: any[],
  mode: string,
  fallbackLocation: string
): {
  rentalStart?: string;
  rentalEnd?: string;
  rentalPeriod?: {
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    eventLocation?: string;
  };
} {
  const firstProd = rawProducts[0] && typeof rawProducts[0] === 'object' ? rawProducts[0] : {};
  const rawRp =
    (raw.rentalPeriod && typeof raw.rentalPeriod === 'object' ? raw.rentalPeriod : null) ||
    (firstProd.rentalPeriod && typeof firstProd.rentalPeriod === 'object' ? firstProd.rentalPeriod : null);

  const startDate =
    toIsoDateYmd(rawRp?.startDate ?? rawRp?.from) ||
    toIsoDateYmd(raw.rentalStartDate ?? raw.rentalStart ?? firstProd.rentalDate);
  const endDate =
    toIsoDateYmd(rawRp?.endDate ?? rawRp?.to) ||
    toIsoDateYmd(raw.rentalEndDate ?? raw.rentalEnd);

  const finalStart = startDate || endDate;
  const finalEnd = endDate || startDate;

  if (mode !== 'location' && !finalStart && !finalEnd) {
    return {};
  }
  if (!finalStart || !finalEnd) {
    return {
      ...(finalStart ? { rentalStart: finalStart } : {}),
      ...(finalEnd ? { rentalEnd: finalEnd } : {}),
    };
  }

  const startTime =
    String(rawRp?.startTime || raw.rentalStartTime || firstProd.rentalStartTime || '08:00').trim() || '08:00';
  const endTime =
    String(rawRp?.endTime || raw.rentalEndTime || firstProd.rentalEndTime || '20:00').trim() || '20:00';
  const eventLocation = String(
    rawRp?.eventLocation || raw.eventLocation || raw.installationCity || fallbackLocation || ''
  ).trim();

  return {
    rentalStart: finalStart,
    rentalEnd: finalEnd,
    rentalPeriod: {
      startDate: finalStart,
      startTime,
      endDate: finalEnd,
      endTime,
      ...(eventLocation ? { eventLocation } : {}),
    },
  };
}

function isUsablePhotoUrl(url: string): boolean {
  return Boolean(url) && !url.startsWith('blob:');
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
  const emailVerified = Boolean(raw.emailVerified ?? rawClient.emailVerified);
  const rawHistoryText = Array.isArray(raw.history)
    ? raw.history.map((h: any) => `${h?.action || ''} ${h?.details || ''}`).join(' ').toLowerCase()
    : '';
  const rawSourceLower = String(raw.channel || raw.source || raw.origin || '').toLowerCase();
  const inferredChannel: 'robot' | 'configurateur' | 'boutique' | 'manuel' =
    rawSourceLower.includes('robot') || rawSourceLower.includes('pixiabot') || rawHistoryText.includes('robot') || rawHistoryText.includes('pixiabot')
      ? 'robot'
      : rawSourceLower.includes('boutique')
        ? 'boutique'
        : raw.configuratorType || rawSourceLower.includes('config') || rawSourceLower.includes('guided')
          ? 'configurateur'
          : 'manuel';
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
  const sitePhotoCandidates = [
    rawClient.sitePhoto,
    raw.sitePhoto,
    raw.installationPhoto,
    raw.quoteDetails?.sitePhoto,
    rawProducts[0]?.installationPhoto,
  ];
  const rawSitePhoto =
    sitePhotoCandidates
      .map((v) => String(v || '').trim())
      .find((v) => isUsablePhotoUrl(v)) || '';
  const rentalFields = normalizeLegacyRentalPeriod(raw, rawProducts, mode, clientShippingAddress);

  const rawSignedAt = raw.signedAt ? toIso(raw.signedAt) : (raw.contractSignedAt ? toIso(raw.contractSignedAt) : '');
  const rawContractUrl = typeof raw.contractUrl === 'string' && raw.contractUrl.trim() ? raw.contractUrl.trim() : '';
  const hasSignedContract = Boolean(
    raw.contractSigned ||
      (rawSignedAt && rawSignedAt !== new Date(0).toISOString()) ||
      rawContractUrl ||
      raw.signatureDataUrl ||
      raw.rentalContract?.signedAt
  );
  const resolvedSignedAt =
    rawSignedAt && rawSignedAt !== new Date(0).toISOString()
      ? rawSignedAt
      : raw.rentalContract?.signedAt || (hasSignedContract ? createdAt : undefined);

  return {
    id: `${source}:${id}`,
    sourceCollection: source,
    sourceId: id,
    number: String(raw.number || raw.orderNumber || id),
    orderNumber: raw.orderNumber ? String(raw.orderNumber) : undefined,
    quoteId: raw.quoteId ? String(raw.quoteId) : undefined,
    mode,
    channel: inferredChannel,
    emailVerified,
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
    contractSigned: hasSignedContract,
    ...(raw.contractResignRequested ? { contractResignRequested: true } : {}),
    ...(raw.contractResignRequestedAt ? { contractResignRequestedAt: toIso(raw.contractResignRequestedAt) } : {}),
    ...(resolvedSignedAt ? { contractSignedAt: resolvedSignedAt } : {}),
    ...(rawContractUrl ? { contractUrl: rawContractUrl } : {}),
    ...(hasSignedContract
      ? {
          rentalContract: raw.rentalContract || {
            signedAt: resolvedSignedAt || createdAt,
            signedBy: clientName,
            ...(rawContractUrl ? { pdfUrl: rawContractUrl } : {}),
          },
        }
      : {}),
    ...rentalFields,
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
    ...(rawSitePhoto
      ? {
          attachment: {
            url: rawSitePhoto,
            caption: 'Photo du site',
            fileName: 'photo-site.jpg',
            uploadedAt: createdAt,
          },
          sitePhotos: [
            {
              id: `${id}-site-photo`,
              url: rawSitePhoto,
              fileName: 'photo-site.jpg',
              uploadedAt: createdAt,
            },
          ],
        }
      : { sitePhotos: [] }),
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
      emailVerified,
    },
    products,
    readOnlyLegacy: true,
  };
}

export function normalizeOrderMode(rawMode: unknown): 'vente' | 'location' {
  const s = String(rawMode ?? '').trim().toLowerCase();
  return s === 'location' || s === 'rental' ? 'location' : 'vente';
}

/**
 * Déduplique les dossiers : si un devis (`quotes`) est déjà devenu une commande
 * (`sale_orders`, `rental_orders` ou `estimation_new_orders`), il n'apparaît qu'une seule fois.
 */
export function deduplicateRecords(records: Record<string, any>[]): Record<string, any>[] {
  const byId = new Map<string, Record<string, any>>();
  for (const raw of records) {
    const r: Record<string, any> = { ...raw, mode: normalizeOrderMode(raw.mode) };
    const key = String(r.id || '');
    if (!key) continue;
    const prev = byId.get(key);
    if (!prev) {
      byId.set(key, r);
      continue;
    }
    const prevScore =
      (prev.materializedFromLegacy ? 4 : 0) +
      (Array.isArray(prev.paymentRequests) && prev.paymentRequests.length > 0 ? 2 : 0) +
      (Array.isArray(prev.invoices) && prev.invoices.length > 0 ? 1 : 0);
    const nextScore =
      (r.materializedFromLegacy ? 4 : 0) +
      (Array.isArray(r.paymentRequests) && r.paymentRequests.length > 0 ? 2 : 0) +
      (Array.isArray(r.invoices) && r.invoices.length > 0 ? 1 : 0);
    if (nextScore >= prevScore && (r.materializedFromLegacy || !prev.readOnlyLegacy)) {
      byId.set(key, r);
    } else if (nextScore > prevScore) {
      byId.set(key, r);
    }
  }

  const deduped = Array.from(byId.values());
  const orderQuoteIds = new Set<string>();
  const orderNumbers = new Set<string>();

  for (const r of deduped) {
    if (r.sourceCollection !== 'quotes') {
      if (r.quoteId) orderQuoteIds.add(String(r.quoteId));
      if (r.orderNumber) orderNumbers.add(String(r.orderNumber));
    }
  }

  return deduped.filter((r) => {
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
  const perms =
    partnerRole === 'fournisseur'
      ? record.sharePermissions?.supplier || {}
      : record.sharePermissions?.forwarder || {};
  const canSeePhotos = Boolean(perms.productPhotos);
  const canSeeClient = Boolean(perms.clientIdentity);
  const canSeeAddress = Boolean(perms.deliveryAddress);
  const canSeeLeadTimes = Boolean(perms.leadTimes);
  const canSeeSitePhoto = Boolean(perms.sitePhoto);
  const canSeeInstructions = Boolean(perms.supplierInstructions);

  const safeProducts = Array.isArray(record.products)
    ? record.products.map((p: any) => ({
        id: p.id,
        reference: p.reference,
        name: p.name,
        category: p.category,
        specs: p.specs,
        quantity: p.quantity,
        ...(p.widthMm !== undefined ? { widthMm: p.widthMm } : {}),
        ...(p.heightMm !== undefined ? { heightMm: p.heightMm } : {}),
        ...(p.widthM !== undefined ? { widthM: p.widthM } : {}),
        ...(p.heightM !== undefined ? { heightM: p.heightM } : {}),
        ...(canSeePhotos && p.imageUrl ? { imageUrl: p.imageUrl } : {}),
        ...(partnerRole === 'fournisseur' && perms.purchasePriceHT
          ? { purchasePriceHT: p.purchasePriceHT ?? null }
          : {}),
      }))
    : [];

  const safeClient = {
    name: canSeeClient ? String(record.client?.name || 'Client') : 'Confidentiel',
    company: canSeeClient ? String(record.client?.company || '') : '',
    email: canSeeClient ? String(record.client?.email || '') : '',
    phone: canSeeClient ? String(record.client?.phone || '') : '',
    billingAddress: canSeeAddress ? String(record.client?.billingAddress || '') : '',
    shippingAddress: canSeeAddress
      ? String(record.client?.shippingAddress || record.deliveryAddress || '')
      : '',
  };

  if (partnerRole === 'fournisseur') {
    const safeSupplierMessages = Array.isArray(record.messages)
      ? record.messages.filter((m: any) => {
          const text = String(m?.content || m?.originalText || m?.body || '');
          return !text.startsWith('Paiement non confirmé :');
        })
      : [];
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
      supplierName: record.supplierName,
      forwarderId: record.forwarderId,
      forwarderName: record.forwarderName,
      supplierStatus: record.supplierStatus,
      supplierPrepDays: record.supplierPrepDays,
      supplierExpectedDays: record.supplierExpectedDays ?? record.supplierPrepDays,
      supplierExpectedReadyDate: record.supplierExpectedReadyDate,
      supplierReadAt: record.supplierReadAt,
      supplierDelayReason: record.supplierDelayReason,
      supplierReadyAt: record.supplierReadyAt,
      supplierReadyForDelivery: Boolean(record.supplierReadyForDelivery),
      ...(canSeeInstructions && record.supplierInstructions
        ? { supplierInstructions: record.supplierInstructions }
        : {}),
      supplierNote: record.supplierNote,
      sharePermissions: record.sharePermissions,
      ...(canSeeLeadTimes && record.leadTime ? { leadTime: record.leadTime } : {}),
      ...(canSeeSitePhoto && record.attachment ? { attachment: record.attachment } : {}),
      ...(canSeeSitePhoto && Array.isArray(record.sitePhotos) ? { sitePhotos: record.sitePhotos } : {}),
      unreadForSupplier: record.unreadForSupplier ?? 0,
      unreadForInternal: record.unreadForInternal ?? 0,
      messages: safeSupplierMessages,
      totalPurchase: perms.purchasePriceHT ? (record.totalPurchase ?? null) : null,
      products: safeProducts,
      client: safeClient,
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
    forwarderName: record.forwarderName,
    deliveryDestination: record.deliveryDestination,
    sharePermissions: record.sharePermissions,
    ...(canSeeLeadTimes && record.leadTime ? { leadTime: record.leadTime } : {}),
    ...(canSeeSitePhoto && record.attachment ? { attachment: record.attachment } : {}),
    ...(canSeeSitePhoto && Array.isArray(record.sitePhotos) ? { sitePhotos: record.sitePhotos } : {}),
    ...(canSeeInstructions && record.supplierInstructions
      ? { supplierInstructions: record.supplierInstructions }
      : {}),
    supplierReadyForDelivery: Boolean(record.supplierReadyForDelivery),
    supplierReadyAt: record.supplierReadyAt,
    pickedUpAt: record.pickedUpAt,
    deliveredAt: record.deliveredAt,
    forwarderExpectedArrivalDate: record.forwarderExpectedArrivalDate,
    receipt: record.receipt,
    tracking: record.tracking,
    isReadOnly: !Boolean(record.supplierReadyForDelivery || record.supplierReadyAt),
    trackingNumber: record.trackingNumber || '',
    products: safeProducts,
    client: safeClient,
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
        category: p.category || 'dalle',
        specs: p.specs || '',
        quantity: p.quantity,
        ...(p.widthMm !== undefined ? { widthMm: p.widthMm } : {}),
        ...(p.heightMm !== undefined ? { heightMm: p.heightMm } : {}),
        ...(p.widthM !== undefined ? { widthM: p.widthM } : {}),
        ...(p.heightM !== undefined ? { heightM: p.heightM } : {}),
        ...(p.imageUrl ? { imageUrl: p.imageUrl } : {}),
        salePriceHT: p.salePriceHT ?? null,
      }))
    : [];

  const rawClient = record.client && typeof record.client === 'object' ? record.client : {};
  const safeClient = {
    name: String(rawClient.name || ''),
    company: String(rawClient.company || ''),
    email: String(rawClient.email || ''),
    phone: String(rawClient.phone || ''),
    address: String(rawClient.address || rawClient.billingAddress || ''),
    billingAddress: String(rawClient.billingAddress || rawClient.address || ''),
    shippingAddress: String(rawClient.shippingAddress || rawClient.address || ''),
    emailVerified: Boolean(rawClient.emailVerified ?? record.emailVerified),
  };

  const safeMessages = Array.isArray(record.messages)
    ? record.messages.filter((m: any) => !m?.internalOnly)
    : [];

  return {
    id: record.id,
    sourceCollection: record.sourceCollection,
    customerId: record.customerId,
    customerAccessStatus: record.customerAccessStatus,
    number: record.number,
    orderNumber: record.orderNumber,
    mode: record.mode,
    channel: record.channel,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    expiresAt: record.expiresAt,
    currentVersion: record.currentVersion ?? 1,
    version: record.version ?? 0,
    totalClient: record.totalClient ?? null,
    totalHT: record.totalHT ?? null,
    totalTTC: record.totalTTC ?? record.totalClient ?? null,
    vatRate: record.vatRate ?? 0.2,
    shippingFeeHT: record.shippingFeeHT ?? 0,
    installationFeeHT: record.installationFeeHT ?? 0,
    globalDiscountType: record.globalDiscountType ?? 'percent',
    globalDiscountValue: record.globalDiscountValue ?? 0,
    ...(record.deliveryCost !== undefined ? { deliveryCost: record.deliveryCost } : {}),
    ...(record.installationCost !== undefined ? { installationCost: record.installationCost } : {}),
    paymentConfig: record.paymentConfig ?? {
      planType: 'integral',
      depositMode: 'percent',
      depositValue: 30,
      balanceDue: 'avant_expedition',
    },
    ...(record.paymentStatus ? { paymentStatus: record.paymentStatus } : {}),
    paymentConfirmed: Boolean(record.paymentConfirmed),
    payments: Array.isArray(record.payments) ? record.payments : [],
    paymentRequests: Array.isArray(record.paymentRequests) ? record.paymentRequests : [],
    invoices: Array.isArray(record.invoices) ? record.invoices : [],
    ...(record.leadTime ? { leadTime: record.leadTime } : {}),
    ...(record.receipt ? { receipt: record.receipt } : {}),
    ...(record.tracking ? { tracking: record.tracking } : {}),
    ...(record.forwarderExpectedArrivalDate
      ? { forwarderExpectedArrivalDate: record.forwarderExpectedArrivalDate }
      : {}),
    ...(record.pickedUpAt ? { pickedUpAt: record.pickedUpAt } : {}),
    ...(record.deliveredAt ? { deliveredAt: record.deliveredAt } : {}),
    ...(record.clientConfirmedReceiptAt
      ? { clientConfirmedReceiptAt: record.clientConfirmedReceiptAt }
      : {}),
    ...(record.supplierStatus ? { supplierStatus: record.supplierStatus } : {}),
    ...(record.supplierReadyForDelivery !== undefined
      ? { supplierReadyForDelivery: Boolean(record.supplierReadyForDelivery) }
      : {}),
    ...(record.rentalStart ? { rentalStart: record.rentalStart } : {}),
    ...(record.rentalEnd ? { rentalEnd: record.rentalEnd } : {}),
    ...(record.rentalPeriod ? { rentalPeriod: record.rentalPeriod } : {}),
    ...(record.attachment ? { attachment: record.attachment } : {}),
    sitePhotos: Array.isArray(record.sitePhotos) ? record.sitePhotos : [],
    trackingNumber: record.trackingNumber || '',
    client: safeClient,
    products: safeProducts,
    ...(record.clientPaymentNotice ? { clientPaymentNotice: record.clientPaymentNotice } : {}),
    ...(record.lastPaymentRejectionReason
      ? { lastPaymentRejectionReason: record.lastPaymentRejectionReason }
      : {}),
    messages: safeMessages,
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
