import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AMBIANCE_PRESETS,
  ARCHITECTURAL_LAYERS,
  INSTALL_POSES,
  LIGHTBOX_FORMATS,
  VISUAL_PRESETS,
  clampExplodePercent,
  formatTopBadgeSpecs,
  getCameraPresetForScene,
} from './lightboxConfig';

test('PDF technical dimensions and weights match SN-RGB-K1 and SN-RGB-K2 specs', () => {
  assert.equal(LIGHTBOX_FORMATS['1x2m'].widthMm, 1000);
  assert.equal(LIGHTBOX_FORMATS['1x2m'].heightMm, 2000);
  assert.equal(LIGHTBOX_FORMATS['1x2m'].depthMm, 80);
  assert.equal(LIGHTBOX_FORMATS['1x2m'].weightKg, 20);
  assert.equal(LIGHTBOX_FORMATS['2x2m'].unitCount, 2);
  assert.equal(LIGHTBOX_FORMATS['2x2m'].weightKg, 40);
  assert.equal(LIGHTBOX_FORMATS['1x2.5m'].heightMm, 2500);
  assert.equal(LIGHTBOX_FORMATS['1x2.5m'].weightKg, 23);
  assert.equal(LIGHTBOX_FORMATS['2x2.5m'].weightKg, 46);
});

test('clampExplodePercent constrains values cleanly between 0 and 100', () => {
  assert.equal(clampExplodePercent(-20), 0);
  assert.equal(clampExplodePercent(42.6), 43);
  assert.equal(clampExplodePercent(150), 100);
  assert.equal(clampExplodePercent(Number.NaN), 0);
});

test('formatTopBadgeSpecs formats hardware dimensions and pose label', () => {
  const badge = formatTopBadgeSpecs(LIGHTBOX_FORMATS['1x2m'], INSTALL_POSES.standing);
  assert.equal(badge.kicker, 'PXT-RGB-K1 · SUR PIED');
  assert.equal(badge.details, '1000 × 2000 × 80 mm · 20.0 kg · CRI 95 %');

  const skyBadge = formatTopBadgeSpecs(LIGHTBOX_FORMATS['1x2m'], INSTALL_POSES.ceiling);
  assert.equal(skyBadge.kicker, 'PXT-SKY-RGB · PLAFOND');
});

test('getCameraPresetForScene adapts distance to format size, poses, and layer 04 focus', () => {
  const smallCam = getCameraPresetForScene('threeQuarter', LIGHTBOX_FORMATS['1x2m'], null);
  const largeCam = getCameraPresetForScene('threeQuarter', LIGHTBOX_FORMATS['2x2.5m'], null);
  assert.ok(largeCam.position[2] > smallCam.position[2]);

  const ctrlCam = getCameraPresetForScene('threeQuarter', LIGHTBOX_FORMATS['1x2m'], '04');
  assert.ok(ctrlCam.position[0] > 0.5);

  const ceilingCam = getCameraPresetForScene('threeQuarter', LIGHTBOX_FORMATS['1x2m'], null, 'ceiling');
  assert.ok(ceilingCam.position[1] < ceilingCam.target[1]);

  const ceilingCtrlCam = getCameraPresetForScene('threeQuarter', LIGHTBOX_FORMATS['1x2m'], '04', 'ceiling');
  assert.ok(ceilingCtrlCam.position[1] > 2.0);
  assert.ok(ceilingCtrlCam.target[1] > 1.9);

  const floorCam = getCameraPresetForScene('threeQuarter', LIGHTBOX_FORMATS['1x2m'], null, 'floor');
  assert.ok(floorCam.position[1] > floorCam.target[1]);
});

test('architectural layers exclude transport bag and include 5M-RGB controller', () => {
  assert.equal(ARCHITECTURAL_LAYERS.length, 4);
  const combined = ARCHITECTURAL_LAYERS.map((l) => `${l.title} ${l.subtitle}`).join(' ').toLowerCase();
  assert.equal(combined.includes('sac de transport'), false);
  assert.equal(combined.includes('5m-rgb'), true);
});

test('visual, pose, and ambiance presets are complete with ceiling & floor systems', () => {
  assert.equal(VISUAL_PRESETS.length, 4);
  assert.equal(VISUAL_PRESETS.some((v) => v.id === ('aurora' as string)), false);
  assert.equal(INSTALL_POSES.ceiling.isColorOnlySurface, true);
  assert.equal(INSTALL_POSES.floor.isColorOnlySurface, true);
  assert.equal(INSTALL_POSES.standing.isColorOnlySurface, false);
  assert.equal(Object.keys(AMBIANCE_PRESETS).length, 3);
  assert.equal(LIGHTBOX_FORMATS['1x2m'].ledPanelCount, 5);
  assert.equal(LIGHTBOX_FORMATS['1x2m'].ledBarsPerPanel, 5);
});
