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
  taxRatePercent?: number;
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
  vatAmount: number;
  totalTTC: number;
  depositTTC: number;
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

    const quantity = Number.isFinite(line.quantity) && line.quantity > 0 ? Math.floor(line.quantity) : 0;
    if (quantity <= 0) {
      throw new OrderValidationError(`Quantité invalide pour ${product.name}.`);
    }

    const widthM = Number.isFinite(line.widthM) && line.widthM > 0 ? line.widthM : 1;
    const heightM = Number.isFinite(line.heightM) && line.heightM > 0 ? line.heightM : 1;
    const rentalDays =
      input.mode === 'rental'
        ? Math.max(1, Number.isFinite(line.rentalDays) ? Math.floor(line.rentalDays!) : 1)
        : 1;
    const discountPercent =
      Number.isFinite(line.discountPercent) && line.discountPercent! >= 0 && line.discountPercent! <= 100
        ? line.discountPercent!
        : 0;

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

  const taxRate = Number.isFinite(input.taxRatePercent) && input.taxRatePercent! >= 0
    ? input.taxRatePercent!
    : 20;

  const quoteTotal = computeQuoteTotal(quoteProducts, {
    productDiscount: input.productDiscountPercent ?? 0,
    deliveryCost: deliveryCostHT,
    deliveryDiscount: input.deliveryDiscountPercent ?? 0,
    laborCost: laborCostHT,
    laborDiscount: input.laborDiscountPercent ?? 0,
    taxRate,
    globalDiscount: input.globalDiscountPercent ?? 0,
  });

  const totalTTC = roundMoney(quoteTotal.totalTTC);
  const depositTTC = roundMoney(computeDeposit(totalTTC, input.mode));
  const schedule = computePaymentSchedule(totalTTC);

  return {
    lines: computedLines,
    productsSubtotalHT: roundMoney(quoteTotal.productsSubtotal),
    productsTotalHT: roundMoney(quoteTotal.productsTotal),
    deliveryCostHT: roundMoney(quoteTotal.deliveryTotal),
    laborCostHT: roundMoney(quoteTotal.laborTotal),
    totalHT: roundMoney(quoteTotal.subtotalHT),
    vatAmount: roundMoney(quoteTotal.tva),
    totalTTC,
    depositTTC,
    remainingPaymentTTC: roundMoney(schedule.remainingPayment),
    totalAreaSqM: roundMoney(totalAreaSqM),
  };
}

/**
 * Loads real products from Firestore `products` collection and delegates to `computeServerOrderPricing`.
 */
export async function loadAndComputeServerOrderPricing(
  adminDb: {
    collection(name: string): {
      doc(id: string): { get(): Promise<{ exists: boolean; id: string; data(): any }> };
    };
  },
  input: ServerPricingInput
): Promise<ServerPricingResult> {
  const uniqueIds = Array.from(new Set(input.lines.map((l) => l.productId).filter(Boolean)));
  const snaps = await Promise.all(
    uniqueIds.map((id) => adminDb.collection('products').doc(id).get())
  );

  const catalogById = new Map<string, RealCatalogProduct>();
  for (const snap of snaps) {
    if (snap.exists) {
      catalogById.set(snap.id, mapProductToCatalog(snap.id, snap.data() || {}));
    }
  }
  return computeServerOrderPricing(catalogById, input);
}
