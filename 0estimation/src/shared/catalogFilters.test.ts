import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_CATALOG_FILTER,
  computeCatalogAvailability,
  filterCatalogProducts,
  isCatalogSelectionComplete,
  resolveProductEnvironments,
  resolveProductShapes,
  type CatalogFilterableProduct,
} from './catalogFilters';

const SAMPLE_CATALOG: CatalogFilterableProduct[] = [
  {
    reference: 'LED-P1.9-IN',
    name: 'P1.9 Indoor',
    specs: 'P1.9 · 500×500 mm',
    category: 'dalle',
    environments: ['interieur'],
    compatibleShapes: ['plat', 'incurve'],
  },
  {
    reference: 'LED-P2.6-HYB',
    name: 'P2.6 Hybrid',
    specs: 'P2.6 · 500×500 mm',
    category: 'dalle',
    environments: ['interieur', 'semi_exterieur'],
    compatibleShapes: ['plat', 'incurve', '360'],
  },
  {
    reference: 'LED-P3.9-OUT',
    name: 'P3.9 Outdoor IP65',
    specs: 'P3.9 · 500×1000 mm',
    category: 'dalle',
    environments: ['semi_exterieur', 'exterieur'],
    compatibleShapes: ['plat', 'incurve'],
  },
  {
    reference: 'PROC-VX1000',
    name: 'NovaStar VX1000',
    specs: 'Processeur vidéo',
    category: 'processeur',
  },
  {
    reference: 'ACC-CABLE',
    name: 'Câbles',
    specs: 'PowerCON + RJ45',
    category: 'accessoire',
  },
];

test('fallback migration infers environment and shapes for legacy catalog products', () => {
  const legacyOutdoor: CatalogFilterableProduct = {
    reference: 'OLD-OUT-1',
    name: 'Ancienne dalle Outdoor',
    specs: 'IP65',
    category: 'dalle',
  };
  const legacySemi: CatalogFilterableProduct = {
    reference: 'OLD-SEMI-1',
    name: 'Dalle semi-extérieur',
    specs: 'P3.0',
    category: 'dalle',
  };
  const legacyIndoor: CatalogFilterableProduct = {
    reference: 'OLD-IN-1',
    name: 'Dalle classique',
    specs: 'P2.6',
    category: 'dalle',
  };
  assert.deepEqual(resolveProductEnvironments(legacyOutdoor), ['exterieur']);
  assert.deepEqual(resolveProductEnvironments(legacySemi), ['semi_exterieur']);
  assert.deepEqual(resolveProductEnvironments(legacyIndoor), ['interieur']);
  assert.deepEqual(resolveProductShapes(legacyIndoor), ['plat', 'incurve', '360']);
});

test('accessoire skips environment and shape and activates immediately', () => {
  const selection = {kind: 'accessoire' as const, environment: null, shape: null};
  assert.equal(isCatalogSelectionComplete(selection), true);
  assert.deepEqual(
    filterCatalogProducts(SAMPLE_CATALOG, selection).map((p) => p.reference),
    ['PROC-VX1000', 'ACC-CABLE'],
  );
});

test('ecran requires both environment and shape and filters multi-value products accurately', () => {
  assert.equal(isCatalogSelectionComplete(EMPTY_CATALOG_FILTER), false);
  assert.equal(
    isCatalogSelectionComplete({kind: 'ecran', environment: 'interieur', shape: null}),
    false,
  );
  assert.equal(
    isCatalogSelectionComplete({kind: 'ecran', environment: 'interieur', shape: '360'}),
    true,
  );

  assert.deepEqual(
    filterCatalogProducts(SAMPLE_CATALOG, {
      kind: 'ecran',
      environment: 'interieur',
      shape: '360',
    }).map((p) => p.reference),
    ['LED-P2.6-HYB'],
  );

  assert.deepEqual(
    filterCatalogProducts(SAMPLE_CATALOG, {
      kind: 'ecran',
      environment: 'semi_exterieur',
      shape: 'plat',
    }).map((p) => p.reference),
    ['LED-P2.6-HYB', 'LED-P3.9-OUT'],
  );

  // Availability reflects 0 matching products for exterior + 360°
  const availExt = computeCatalogAvailability(SAMPLE_CATALOG, {
    kind: 'ecran',
    environment: 'exterieur',
    shape: null,
  });
  assert.equal(availExt.kindCounts.ecran, 3);
  assert.equal(availExt.kindCounts.accessoire, 2);
  assert.equal(availExt.environmentCounts.interieur, 2);
  assert.equal(availExt.environmentCounts.semi_exterieur, 2);
  assert.equal(availExt.environmentCounts.exterieur, 1);
  assert.equal(availExt.shapeCounts.plat, 1);
  assert.equal(availExt.shapeCounts.incurve, 1);
  assert.equal(availExt.shapeCounts['360'], 0);
});
