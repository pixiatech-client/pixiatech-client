import {
  computeDeliveryCost,
  computeDeposit,
  computeLaborCost,
  computePaymentSchedule,
  computeQuoteTotal,
  roundMoney,
} from '@/lib/pricing-engine';
import type { DeliverySettings, LaborSettings } from '@/lib/types';
import {
  computeRealProductLinePrice,
  mapProductToCatalog,
  type RealCatalogProduct,
} from '@/lib/estimation-new/real-data-adapter';
import { OrderValidationError } from './order-transaction-engine';

export interface ServerProductLineInput {
  productId: string;
  widthM: number;
  heightM: number;
  quantity: number;
  rentalDays?: number;
  discountPercent?: number;
}

export interface ServerPricingLineResult {
  productId: string;
  name: string;
  sku: string;
  widthM: number;
  heightM: number;
  quantity: number;
  rentalDays: number;
  unitPriceHT: number;
  lineTotalHT: number;
  discountPercent: number;
}

export interface ServerPricingInput {
  mode: 'sale' | 'rental';
  lines: ServerProductLineInput[];
  /** Authoritative VAT rate (%) loaded from server settings (never from browser). */
  serverTaxRatePercent: number;
  productDiscountPercent?: number;
  deliveryDiscountPercent?: number;
  laborDiscountPercent?: number;
  globalDiscountPercent?: number;
  deliverySettings?: DeliverySettings;
  deliveryZoneId?: string | null;
  deliveryCityId?: string | null;
  laborSettings?: LaborSettings;
  includeDelivery?: boolean;
  includeLabor?: boolean;
}

export interface ServerPricingResult {
  lines: ServerPricingLineResult[];
  productsSubtotalHT: number;
  productsTotalHT: number;
  deliveryCostHT: number;
  laborCostHT: number;
  totalHT: number;
  vatRatePercent: number;
  vatAmount: number;
  totalTTCBeforeGlobalDiscount: number;
  totalTTC: number;
  finalTotalTTC: number;
  depositTTC: number;
  firstPaymentTTC: number;
  remainingPaymentTTC: number;
  totalAreaSqM: number;
}

const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  isTotalFreeDeliveryEnabled: false,
  isFreeDeliveryEnabled: false,
  isDefaultFeeEnabled: false,
  defaultFee: 0,
  freeDeliveryThreshold: 0,
  unconfiguredZoneMessage: '',
  deliveryFeeRules: [],
};

const DEFAULT_LABOR_SETTINGS: LaborSettings = {
  rules: [],
};

function validateDiscountPercent(value: number | undefined, label: string): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new OrderValidationError(`${label} invalide (doit être compris entre 0 et 100).`);
  }
  return value;
}

function validatePositiveDimension(value: number | undefined, required: boolean, label: string): number {
  if (value === undefined && !required) return 1;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new OrderValidationError(`${label} invalide (doit être strictement positive).`);
  }
  return value;
}

function validateTaxRatePercent(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new OrderValidationError('Taux de TVA serveur invalide (attendu entre 0 et 100).');
  }
  return value;
}

/**
 * Computes all financial totals strictly server-side from authoritative
 * Firestore `products` records and `src/lib/pricing-engine.ts`.
 * Any price, margin, or total sent by the browser is ignored.
 */
export function computeServerOrderPricing(
  catalogById: Map<string, RealCatalogProduct>,
  input: ServerPricingInput
): ServerPricingResult {
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new OrderValidationError('Au moins une ligne produit valide est requise.');
  }

  const taxRate = validateTaxRatePercent(input.serverTaxRatePercent);
  const productDiscountPercent = validateDiscountPercent(input.productDiscountPercent, 'Remise produit');
  const deliveryDiscountPercent = validateDiscountPercent(input.deliveryDiscountPercent, 'Remise livraison');
  const laborDiscountPercent = validateDiscountPercent(input.laborDiscountPercent, 'Remise installation');
  const globalDiscountPercent = validateDiscountPercent(input.globalDiscountPercent, 'Remise globale');

  const computedLines: ServerPricingLineResult[] = [];
  const quoteProducts: Array<{
    unitPrice: number;
    quantity: number;
    discount: number;
    transactionType: 'sale' | 'rental';
    rentalDuration: number;
    dimensionsEnabled: boolean;
    width: number;
    height: number;
  }> = [];

  for (const line of input.lines) {
    if (!line.productId || typeof line.productId !== 'string') {
      throw new OrderValidationError('productId manquant sur une ligne.');
    }
    const product = catalogById.get(line.productId);
    if (!product) {
      throw new OrderValidationError(`Produit introuvable dans le catalogue (${line.productId}).`);
    }

    const quantity =
      typeof line.quantity === 'number' && Number.isFinite(line.quantity) && line.quantity > 0
        ? Math.floor(line.quantity)
        : 0;
    if (quantity <= 0) {
      throw new OrderValidationError(`Quantité invalide pour ${product.name}.`);
    }

    const widthM = validatePositiveDimension(line.widthM, product.dimensionsEnabled, `Largeur (${product.name})`);
    const heightM = validatePositiveDimension(line.heightM, product.dimensionsEnabled, `Hauteur (${product.name})`);
    const rentalDays =
      input.mode === 'rental'
        ? (() => {
            if (line.rentalDays === undefined) return 1;
            if (typeof line.rentalDays !== 'number' || !Number.isFinite(line.rentalDays) || line.rentalDays < 1) {
              throw new OrderValidationError(`Durée de location invalide pour ${product.name}.`);
            }
            return Math.floor(line.rentalDays);
          })()
        : 1;
    const discountPercent = validateDiscountPercent(line.discountPercent, `Remise ligne (${product.name})`);

    // Compute unit price (quantity=1) strictly via real-data-adapter + pricing-engine
    const unitPriceHT = computeRealProductLinePrice(
      product,
      input.mode,
      widthM,
      heightM,
      1,
      rentalDays
    );
    if (unitPriceHT === null) {
      throw new OrderValidationError(
        `Tarif non renseigné dans le catalogue pour ${product.name} (${input.mode}).`
      );
    }

    const lineTotalHT = roundMoney(unitPriceHT * quantity * (1 - discountPercent / 100));
    computedLines.push({
      productId: line.productId,
      name: product.name,
      sku: product.reference,
      widthM,
      heightM,
      quantity,
      rentalDays,
      unitPriceHT: roundMoney(unitPriceHT),
      lineTotalHT,
      discountPercent,
    });

    // Note: computeRealProductLinePrice already includes rentalDays when mode === 'rental'
    quoteProducts.push({
      unitPrice: unitPriceHT,
      quantity,
      discount: discountPercent,
      transactionType: 'sale',
      rentalDuration: 1,
      dimensionsEnabled: product.dimensionsEnabled,
      width: widthM,
      height: heightM,
    });
  }

  const totalAreaSqM = computedLines.reduce(
    (sum, l) => sum + l.widthM * l.heightM * l.quantity,
    0
  );

  const productsSubtotalHT = roundMoney(
    computedLines.reduce((sum, l) => sum + l.unitPriceHT * l.quantity, 0)
  );

  const deliveryCostHT = input.includeDelivery
    ? roundMoney(
        computeDeliveryCost(input.deliverySettings ?? DEFAULT_DELIVERY_SETTINGS, {
          subtotal: productsSubtotalHT,
          zoneId: input.deliveryZoneId ?? null,
          cityId: input.deliveryCityId ?? null,
        })
      )
    : 0;

  const laborCostHT = input.includeLabor
    ? roundMoney(
        computeLaborCost(input.laborSettings ?? DEFAULT_LABOR_SETTINGS, totalAreaSqM).installationCost
      )
    : 0;

  const quoteTotal = computeQuoteTotal(quoteProducts, {
    productDiscount: productDiscountPercent,
    deliveryCost: deliveryCostHT,
    deliveryDiscount: deliveryDiscountPercent,
    laborCost: laborCostHT,
    laborDiscount: laborDiscountPercent,
    taxRate,
    globalDiscount: globalDiscountPercent,
  });

  const totalTTCBeforeGlobalDiscount = roundMoney(quoteTotal.totalTTC);
  const finalTotalTTC = roundMoney(quoteTotal.finalTotal);
  const depositTTC = roundMoney(computeDeposit(finalTotalTTC, input.mode));
  const schedule = computePaymentSchedule(finalTotalTTC);

  return {
    lines: computedLines,
    productsSubtotalHT: roundMoney(quoteTotal.productsSubtotal),
    productsTotalHT: roundMoney(quoteTotal.productsTotal),
    deliveryCostHT: roundMoney(quoteTotal.deliveryTotal),
    laborCostHT: roundMoney(quoteTotal.laborTotal),
    totalHT: roundMoney(quoteTotal.subtotalHT),
    vatRatePercent: taxRate,
    vatAmount: roundMoney(quoteTotal.tva),
    totalTTCBeforeGlobalDiscount,
    totalTTC: finalTotalTTC,
    finalTotalTTC,
    depositTTC,
    firstPaymentTTC: roundMoney(schedule.firstPayment),
    remainingPaymentTTC: roundMoney(schedule.remainingPayment),
    totalAreaSqM: roundMoney(totalAreaSqM),
  };
}

/**
 * Loads real products from Firestore `products` collection and authoritative server VAT rate
 * from `settings/main.estimationFlow.taxRate` (same source as checkout/invoices).
 */
export async function loadAndComputeServerOrderPricing(
  adminDb: {
    collection(name: string): {
      doc(id: string): { get(): Promise<{ exists: boolean; id: string; data(): any }> };
    };
  },
  input: Omit<ServerPricingInput, 'serverTaxRatePercent'> & { vatExemptAutoliquidation?: boolean }
): Promise<ServerPricingResult> {
  const uniqueIds = Array.from(new Set(input.lines.map((l) => l.productId).filter(Boolean)));
  const [settingsSnap, ...productSnaps] = await Promise.all([
    adminDb.collection('settings').doc('main').get(),
    ...uniqueIds.map((id) => adminDb.collection('products').doc(id).get()),
  ]);

  const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};
  const adminTaxRate =
    typeof settingsData?.estimationFlow?.taxRate === 'number' &&
    Number.isFinite(settingsData.estimationFlow.taxRate) &&
    settingsData.estimationFlow.taxRate >= 0
      ? settingsData.estimationFlow.taxRate
      : 19;
  const serverTaxRatePercent = input.vatExemptAutoliquidation ? 0 : adminTaxRate;

  const catalogById = new Map<string, RealCatalogProduct>();
  for (const snap of productSnaps) {
    if (snap.exists) {
      catalogById.set(snap.id, mapProductToCatalog(snap.id, snap.data() || {}));
    }
  }
  return computeServerOrderPricing(catalogById, {
    ...input,
    serverTaxRatePercent,
    deliverySettings: input.deliverySettings ?? settingsData?.delivery,
    laborSettings: input.laborSettings ?? settingsData?.labor,
  });
}
