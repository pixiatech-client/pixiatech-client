import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCabinetCountForDimensions,
  computeLedTechnicalSpecs,
  computeRecommendedBreaker,
  parseEnvironment,
  parsePixelPitchMm,
} from './ledSpecs';
import type {ProductLine} from '../types/estimation';

const sampleIndoorLine: ProductLine = {
  id: 'pl-test-1',
  reference: 'LED-P1.953-IN-500',
  name: 'Dalle LED Indoor P1.953',
  specs: 'P1.953 · 500×500 mm · 1 000 nits · 3 840 Hz',
  category: 'dalle',
  widthMm: 500,
  heightMm: 500,
  quantity: 120,
  purchasePriceHT: 490,
  salePriceHT: 760,
  discountPercent: 0,
  screenShape: 'incurve',
  screenWidthM: 6,
  screenHeightM: 5,
  curveAngleLeftDeg: 0,
  curveAngleRightDeg: 0,
};

test('parses pixel pitch accurately including 3-decimal pitches', () => {
  assert.deepEqual(parsePixelPitchMm(sampleIndoorLine), {mm: 1.953, label: 'P1.953'});
  assert.deepEqual(
    parsePixelPitchMm({specs: 'P3.9 · 500×1000 mm · IP65', name: '', reference: ''}),
    {mm: 3.9, label: 'P3.9'},
  );
});

test('detects indoor vs outdoor environment from specs', () => {
  assert.equal(parseEnvironment(sampleIndoorLine), 'Intérieur');
  assert.equal(
    parseEnvironment({specs: 'P3.9 · 500×1000 mm · 5 000 nits · IP65', name: '', reference: ''}),
    'Extérieur',
  );
});

test('computes exact cabinet count for edited dimensions', () => {
  assert.equal(computeCabinetCountForDimensions(sampleIndoorLine, 6, 5), 120);
  assert.equal(computeCabinetCountForDimensions(sampleIndoorLine, 3, 2), 24);
  const outdoorLine: ProductLine = {
    ...sampleIndoorLine,
    widthMm: 500,
    heightMm: 1000,
    specs: 'P3.9 · 500×1000 mm · IP65',
  };
  assert.equal(computeCabinetCountForDimensions(outdoorLine, 4, 3), 24);
});

test('computes 6x5m P1.953 indoor technical sheet matching reference values', () => {
  const specs = computeLedTechnicalSpecs(sampleIndoorLine, {
    mode: 'location',
    rentalPeriod: {
      startDate: '2026-12-24',
      startTime: '08:00',
      endDate: '2026-12-27',
      endTime: '18:00',
    },
  });
  assert.equal(specs.surfaceM2, 30);
  assert.equal(specs.moduleCount, 120);
  assert.equal(specs.resolutionLabel, '3072 × 2560 pixels');
  assert.equal(specs.maxPowerKw, 18);
  assert.equal(specs.avgPowerKw, 6.3);
  assert.equal(specs.breakerLabel, '27A Tripolaire');
  assert.equal(specs.shapeLabel, 'Écran incurvé');
  assert.equal(specs.curveAngleLabel, '0° / 0°');
  assert.equal(specs.projectTypeLabel, 'Location');
  assert.equal(specs.rentalPeriodLabel, '24/12/2026 - 27/12/2026');
  assert.equal(specs.rentalHoursLabel, '08:00 à 18:00');
});

test('handles single-phase small screens cleanly', () => {
  assert.equal(computeRecommendedBreaker(2.4), '16A Monophasé');
  assert.equal(computeRecommendedBreaker(1.2), '10A Monophasé');
});
