export type MarginTaxBase = 'HT' | 'TTC';

/**
 * Only 'none', 'orange', and 'red' are surfaced so green remains strictly
 * reserved for rows assigned to the logged-in user ("Moi").
 */
export type MarginRiskLevel = 'none' | 'orange' | 'red';

export type MarginRiskArea = 'acompte' | 'remise';

export interface MarginRiskSettings {
  taxBase: MarginTaxBase;
  /** Upper bound (%) of cost coverage triggering a RED high-risk alert (rounded by 5%). */
  redMaxPercent: number;
  /** Upper bound (%) of cost coverage triggering an ORANGE caution alert (rounded by 5%). */
  orangeMaxPercent: number;
}

export const DEFAULT_MARGIN_RISK_SETTINGS: MarginRiskSettings = {
  taxBase: 'HT',
  redMaxPercent: 60,
  orangeMaxPercent: 95,
};

export interface MarginRiskEvaluationResult {
  depositRisk: MarginRiskLevel;
  depositMessage: string;
  discountRisk: MarginRiskLevel;
  discountMessage: string;
  overallRisk: MarginRiskLevel;
}

export const RISK_MESSAGES: Record<MarginRiskArea, Record<MarginRiskLevel, string>> = {
  acompte: {
    none: '',
    orange: 'Zone limite : vérifiez le taux d’acompte avant de confirmer.',
    red: 'Acompte trop bas : une validation d’un administrateur est nécessaire.',
  },
  remise: {
    none: '',
    orange: 'Remise élevée : vérifiez avant de confirmer.',
    red: 'Remise importante : une validation d’un administrateur est nécessaire.',
  },
};

export function normalizeMarginRiskSettings(input: unknown): MarginRiskSettings {
  const raw = input && typeof input === 'object' ? (input as Partial<MarginRiskSettings>) : {};
  const taxBase: MarginTaxBase = raw.taxBase === 'TTC' ? 'TTC' : 'HT';
  const redCandidate =
    typeof raw.redMaxPercent === 'number' && Number.isFinite(raw.redMaxPercent)
      ? Math.round(raw.redMaxPercent / 5) * 5
      : DEFAULT_MARGIN_RISK_SETTINGS.redMaxPercent;
  const orangeCandidate =
    typeof raw.orangeMaxPercent === 'number' && Number.isFinite(raw.orangeMaxPercent)
      ? Math.round(raw.orangeMaxPercent / 5) * 5
      : DEFAULT_MARGIN_RISK_SETTINGS.orangeMaxPercent;

  const redMaxPercent = Math.max(5, Math.min(180, redCandidate));
  const orangeMaxPercent = Math.max(redMaxPercent + 5, Math.min(250, orangeCandidate));
  return {taxBase, redMaxPercent, orangeMaxPercent};
}

/** Round coverage ratio down to 5% buckets so exact cost thresholds are never exposed. */
function bucketizeCoveragePercent(rawPercent: number): number {
  if (!Number.isFinite(rawPercent) || rawPercent <= 0) return 0;
  return Math.floor(rawPercent / 5) * 5;
}

export function classifyCoverageRisk(
  coveragePercent: number,
  settings: MarginRiskSettings,
): MarginRiskLevel {
  const bucketed = bucketizeCoveragePercent(coveragePercent);
  if (bucketed < settings.redMaxPercent) return 'red';
  if (bucketed < settings.orangeMaxPercent) return 'orange';
  return 'none';
}

export function higherRisk(a: MarginRiskLevel, b: MarginRiskLevel): MarginRiskLevel {
  if (a === 'red' || b === 'red') return 'red';
  if (a === 'orange' || b === 'orange') return 'orange';
  return 'none';
}

export interface RiskOrderInput {
  products: Array<{
    quantity: number;
    salePriceHT: number;
    purchasePriceHT?: number;
    discountPercent?: number;
  }>;
  globalDiscountType: 'percent' | 'amount';
  globalDiscountValue: number;
  shippingFeeHT?: number;
  installationFeeHT?: number;
  vatRate?: number;
  planType?: 'integral' | 'acompte';
  depositMode?: 'percent' | 'amount';
  depositValue?: number;
}

/**
 * Pure server-side risk evaluator comparing net discounted revenue and deposit
 * against total purchase cost, rounded in 5% buckets.
 * Returns ONLY colors and safe generic messages — never numbers or thresholds.
 */
export function evaluateOrderMarginRisk(
  input: RiskOrderInput,
  settingsInput?: MarginRiskSettings,
): MarginRiskEvaluationResult {
  const settings = normalizeMarginRiskSettings(settingsInput);
  const vatRate =
    typeof input.vatRate === 'number' && Number.isFinite(input.vatRate) && input.vatRate >= 0
      ? input.vatRate
      : 0.2;
  const taxMultiplier = settings.taxBase === 'TTC' ? 1 + vatRate : 1;

  let productsSubtotalHT = 0;
  let purchaseSubtotalHT = 0;
  for (const line of input.products ?? []) {
    const qty = Math.max(0, Number(line.quantity) || 0);
    const sale = Math.max(0, Number(line.salePriceHT) || 0);
    const purchase = Math.max(0, Number(line.purchasePriceHT) || 0);
    const lineDisc = Math.min(100, Math.max(0, Number(line.discountPercent) || 0));
    productsSubtotalHT += qty * sale * (1 - lineDisc / 100);
    purchaseSubtotalHT += qty * purchase;
  }

  // If no purchase cost is configured, we cannot compute a cost-coverage risk.
  if (purchaseSubtotalHT <= 0.01) {
    return {
      depositRisk: 'none',
      depositMessage: '',
      discountRisk: 'none',
      discountMessage: '',
      overallRisk: 'none',
    };
  }

  const rawGlobalDisc = Math.max(0, Number(input.globalDiscountValue) || 0);
  const globalDiscountHT =
    input.globalDiscountType === 'percent'
      ? productsSubtotalHT * (Math.min(100, rawGlobalDisc) / 100)
      : Math.min(productsSubtotalHT, rawGlobalDisc);

  const netProductsHT = Math.max(0, productsSubtotalHT - globalDiscountHT);
  const shippingHT = Math.max(0, Number(input.shippingFeeHT) || 0);
  const installationHT = Math.max(0, Number(input.installationFeeHT) || 0);
  const totalHT = netProductsHT + shippingHT + installationHT;
  const totalTTC = totalHT * (1 + vatRate);

  const purchaseBase = purchaseSubtotalHT * taxMultiplier;
  const netProductsBase = netProductsHT * taxMultiplier;

  // Discount risk: compares net discounted product revenue to purchase cost.
  const discountCoverage = (netProductsBase / purchaseBase) * 100;
  const hasAnyDiscount =
    globalDiscountHT > 0.01 ||
    (input.products ?? []).some((l) => (Number(l.discountPercent) || 0) > 0.01);
  const discountRisk: MarginRiskLevel = hasAnyDiscount
    ? classifyCoverageRisk(discountCoverage, settings)
    : 'none';

  // Deposit risk: disabled in 'integral' (100%) mode.
  let depositRisk: MarginRiskLevel = 'none';
  if (input.planType === 'acompte') {
    const depVal = Math.max(0, Number(input.depositValue) || 0);
    const depositTTC =
      input.depositMode === 'amount'
        ? Math.min(totalTTC, depVal)
        : totalTTC * (Math.min(100, depVal) / 100);
    const depositHT = totalTTC > 0 ? depositTTC / (1 + vatRate) : 0;
    const depositBase = settings.taxBase === 'TTC' ? depositTTC : depositHT;
    const depositCoverage = (depositBase / purchaseBase) * 100;
    depositRisk = classifyCoverageRisk(depositCoverage, settings);
  }

  const overallRisk = higherRisk(depositRisk, discountRisk);
  return {
    depositRisk,
    depositMessage: RISK_MESSAGES.acompte[depositRisk],
    discountRisk,
    discountMessage: RISK_MESSAGES.remise[discountRisk],
    overallRisk,
  };
}
