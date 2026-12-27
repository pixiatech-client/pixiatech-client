import {PRODUCT_CATALOG} from '@/lib/estimation-new/catalog';

type ProductCatalogItem = (typeof PRODUCT_CATALOG)[number];

/**
 * INTEGRATION PROD :
 * Ce helper applique les mises à jour de prix (Achat HT / Vente HT) sur le catalogue
 * local (`PRODUCT_CATALOG`) avec persistance navigateur. En production, branchez
 * `applyCatalogPriceOverride` sur votre API / table `products` pour que tous les
 * postes partagent immédiatement les nouveaux tarifs.
 */
const CATALOG_OVERRIDES_STORAGE_KEY = 'pixiatech-catalog-overrides-v1';

export interface CatalogPriceOverride {
  purchasePriceHT?: number;
  salePriceHT?: number;
  updatedAt: string;
}

export function loadCatalogOverrides(): Record<string, CatalogPriceOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CATALOG_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, CatalogPriceOverride>)
      : {};
  } catch {
    return {};
  }
}

export function saveCatalogOverrides(overrides: Record<string, CatalogPriceOverride>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CATALOG_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota errors
  }
}

export function getEffectiveCatalog(): ProductCatalogItem[] {
  const overrides = loadCatalogOverrides();
  return PRODUCT_CATALOG.map((item) => {
    const ov = overrides[item.reference];
    if (!ov) return item;
    return {
      ...item,
      purchasePriceHT:
        typeof ov.purchasePriceHT === 'number' ? ov.purchasePriceHT : item.purchasePriceHT,
      salePriceHT: typeof ov.salePriceHT === 'number' ? ov.salePriceHT : item.salePriceHT,
    };
  });
}

export function applyCatalogPriceOverride(
  reference: string,
  patch: {purchasePriceHT?: number; salePriceHT?: number},
): Record<string, CatalogPriceOverride> {
  const current = loadCatalogOverrides();
  const prev = current[reference] ?? {updatedAt: new Date().toISOString()};
  const next: Record<string, CatalogPriceOverride> = {
    ...current,
    [reference]: {
      ...prev,
      ...(typeof patch.purchasePriceHT === 'number'
        ? {purchasePriceHT: Math.max(0, patch.purchasePriceHT)}
        : {}),
      ...(typeof patch.salePriceHT === 'number'
        ? {salePriceHT: Math.max(0, patch.salePriceHT)}
        : {}),
      updatedAt: new Date().toISOString(),
    },
  };
  saveCatalogOverrides(next);
  return next;
}
