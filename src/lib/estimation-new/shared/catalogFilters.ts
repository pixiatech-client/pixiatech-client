import type {LedScreenShape, ProductLine} from '@/lib/estimation-new/types/estimation';

export type LedEnvironment = 'interieur' | 'semi_exterieur' | 'exterieur';
export type CatalogProductKind = 'ecran' | 'accessoire';

export interface CatalogFilterableProduct {
  reference: string;
  name: string;
  specs: string;
  category: ProductLine['category'];
  environments?: LedEnvironment[];
  compatibleShapes?: LedScreenShape[];
}

export interface CatalogFilterSelection {
  kind: CatalogProductKind | null;
  environment: LedEnvironment | null;
  shape: LedScreenShape | null;
}

export const EMPTY_CATALOG_FILTER: CatalogFilterSelection = {
  kind: null,
  environment: null,
  shape: null,
};

export const CATALOG_KINDS: CatalogProductKind[] = ['ecran', 'accessoire'];
export const LED_ENVIRONMENTS: LedEnvironment[] = ['interieur', 'semi_exterieur', 'exterieur'];
export const LED_SHAPES: LedScreenShape[] = ['plat', 'incurve', '360'];

export const CATALOG_KIND_LABELS: Record<CatalogProductKind, string> = {
  ecran: 'Écran',
  accessoire: 'Accessoire',
};

export const LED_ENVIRONMENT_LABELS: Record<LedEnvironment, string> = {
  interieur: 'Intérieur',
  semi_exterieur: 'Semi-extérieur',
  exterieur: 'Extérieur',
};

export const LED_SHAPE_FILTER_LABELS: Record<LedScreenShape, string> = {
  plat: 'Plat',
  incurve: 'Incurvé',
  '360': '360°',
};

const VALID_ENVIRONMENTS = new Set<LedEnvironment>(LED_ENVIRONMENTS);
const VALID_SHAPES = new Set<LedScreenShape>(LED_SHAPES);

export function getCatalogProductKind(
  product: Pick<CatalogFilterableProduct, 'category'>,
): CatalogProductKind {
  return product.category === 'dalle' ? 'ecran' : 'accessoire';
}

/**
 * Resolves supported environments for a catalog product.
 * Falls back cleanly from text metadata for legacy catalog records without explicit `environments`.
 */
export function resolveProductEnvironments(
  product: Pick<CatalogFilterableProduct, 'category' | 'environments' | 'specs' | 'name' | 'reference'>,
): LedEnvironment[] {
  if (getCatalogProductKind(product) !== 'ecran') return [];
  if (Array.isArray(product.environments) && product.environments.length > 0) {
    const cleaned = Array.from(
      new Set(product.environments.filter((env): env is LedEnvironment => VALID_ENVIRONMENTS.has(env))),
    );
    if (cleaned.length > 0) return cleaned;
  }
  const haystack = `${product.specs ?? ''} ${product.name ?? ''} ${product.reference ?? ''}`.toLowerCase();
  if (haystack.includes('semi-extérieur') || haystack.includes('semi-exterieur') || haystack.includes('semi ext')) {
    return ['semi_exterieur'];
  }
  if (
    haystack.includes('outdoor') ||
    haystack.includes('extérieur') ||
    haystack.includes('exterieur') ||
    haystack.includes('ip65') ||
    haystack.includes('-out-')
  ) {
    return ['exterieur'];
  }
  return ['interieur'];
}

/**
 * Resolves compatible LED wall shapes for a catalog product.
 * Falls back to all 3 shapes for legacy screen records without explicit `compatibleShapes`.
 */
export function resolveProductShapes(
  product: Pick<CatalogFilterableProduct, 'category' | 'compatibleShapes'>,
): LedScreenShape[] {
  if (getCatalogProductKind(product) !== 'ecran') return [];
  if (Array.isArray(product.compatibleShapes) && product.compatibleShapes.length > 0) {
    const cleaned = Array.from(
      new Set(product.compatibleShapes.filter((s): s is LedScreenShape => VALID_SHAPES.has(s))),
    );
    if (cleaned.length > 0) return cleaned;
  }
  return ['plat', 'incurve', '360'];
}

export function isCatalogSelectionComplete(selection: CatalogFilterSelection): boolean {
  if (selection.kind === 'accessoire') return true;
  if (selection.kind === 'ecran') {
    return Boolean(selection.environment && selection.shape);
  }
  return false;
}

export function filterCatalogProducts<T extends CatalogFilterableProduct>(
  catalog: T[],
  selection: CatalogFilterSelection,
): T[] {
  if (!isCatalogSelectionComplete(selection)) return [];
  if (selection.kind === 'accessoire') {
    return catalog.filter((p) => getCatalogProductKind(p) === 'accessoire');
  }
  return catalog.filter((p) => {
    if (getCatalogProductKind(p) !== 'ecran') return false;
    const envs = resolveProductEnvironments(p);
    const shapes = resolveProductShapes(p);
    return (
      selection.environment !== null &&
      selection.shape !== null &&
      envs.includes(selection.environment) &&
      shapes.includes(selection.shape)
    );
  });
}

export interface CatalogAvailability {
  kindCounts: Record<CatalogProductKind, number>;
  environmentCounts: Record<LedEnvironment, number>;
  shapeCounts: Record<LedScreenShape, number>;
}

/**
 * Computes real availability from the catalog for each step so buttons leading to 0 products
 * are disabled and greyed out with a tooltip.
 */
export function computeCatalogAvailability<T extends CatalogFilterableProduct>(
  catalog: T[],
  selection: CatalogFilterSelection,
): CatalogAvailability {
  const kindCounts: Record<CatalogProductKind, number> = {
    ecran: 0,
    accessoire: 0,
  };
  const environmentCounts: Record<LedEnvironment, number> = {
    interieur: 0,
    semi_exterieur: 0,
    exterieur: 0,
  };
  const shapeCounts: Record<LedScreenShape, number> = {
    plat: 0,
    incurve: 0,
    '360': 0,
  };

  for (const product of catalog) {
    const kind = getCatalogProductKind(product);
    kindCounts[kind] += 1;
    if (kind !== 'ecran') continue;
    const envs = resolveProductEnvironments(product);
    const shapes = resolveProductShapes(product);
    for (const env of envs) {
      environmentCounts[env] += 1;
    }
    if (!selection.environment || envs.includes(selection.environment)) {
      for (const shape of shapes) {
        shapeCounts[shape] += 1;
      }
    }
  }

  return {kindCounts, environmentCounts, shapeCounts};
}

export function formatLedEnvironmentLabel(env?: LedEnvironment | null): string {
  if (!env) return '';
  return LED_ENVIRONMENT_LABELS[env] ?? '';
}
