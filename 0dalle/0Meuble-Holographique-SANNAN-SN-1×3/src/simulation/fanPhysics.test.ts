import test from 'node:test';
import assert from 'node:assert/strict';
import type { FanPhysicsState } from '../types/configurator';
import {
  computeVisualFactors,
  createInitialFanPhysicsState,
  getDisplayRpm,
  getOperationalStateLabel,
  stepFanPhysics,
} from './fanPhysics';

test('initial fan state is STOP with fully visible blades and hidden hologram', () => {
  const s = createInitialFanPhysicsState();
  assert.equal(s.operationalState, 'STOP');
  assert.equal(s.normalizedSpeed, 0);
  assert.equal(s.bladeOpacity, 1);
  assert.equal(s.motionBlurOpacity, 0);
  assert.equal(s.hologramVisibility, 0);
});

test('starting fans accelerates smoothly through STARTING into HOLOGRAM', () => {
  let state: FanPhysicsState = { ...createInitialFanPhysicsState(), targetRunning: true, speedPreset: 'max' };

  // Step 0.5 seconds -> should be STARTING with blades still visible and hologram off/low
  for (let i = 0; i < 10; i++) {
    state = stepFanPhysics(state, 0.05);
  }
  assert.equal(state.operationalState, 'STARTING');
  assert.ok(state.normalizedSpeed > 0.2 && state.normalizedSpeed < 0.4);
  assert.ok(state.bladeOpacity < 1);

  // Step 2.5 more seconds -> reaches full HOLOGRAM state
  for (let i = 0; i < 50; i++) {
    state = stepFanPhysics(state, 0.05);
  }
  assert.equal(state.operationalState, 'HOLOGRAM');
  assert.ok(state.normalizedSpeed >= 0.99);
  assert.ok(state.bladeOpacity <= 0.1);
  assert.ok(state.motionBlurOpacity >= 0.99);
  assert.ok(state.hologramVisibility >= 0.99);
});

test('stopping fans decelerates smoothly through STOPPING back to STOP', () => {
  let state: FanPhysicsState = {
    ...createInitialFanPhysicsState(),
    targetRunning: true,
    normalizedSpeed: 1,
    operationalState: 'HOLOGRAM',
  };

  state = { ...state, targetRunning: false };
  state = stepFanPhysics(state, 0.05);
  assert.equal(state.operationalState, 'STOPPING');
  assert.ok(state.normalizedSpeed < 1);

  for (let i = 0; i < 80; i++) {
    state = stepFanPhysics(state, 0.05);
  }
  assert.equal(state.operationalState, 'STOP');
  assert.equal(state.normalizedSpeed, 0);
  assert.equal(state.bladeOpacity, 1);
  assert.equal(state.hologramVisibility, 0);
});

test('paused state freezes angle and velocity without resetting progress', () => {
  const active = stepFanPhysics(
    { ...createInitialFanPhysicsState(), targetRunning: true, normalizedSpeed: 0.6 },
    0.05
  );
  const paused = stepFanPhysics({ ...active, isPaused: true }, 0.1);
  assert.equal(paused.normalizedSpeed, active.normalizedSpeed);
  assert.equal(paused.rotorAngle, active.rotorAngle);
  assert.equal(getOperationalStateLabel(paused.operationalState, true), 'EN PAUSE');
});

test('visual factors remain bounded between 0 and 1 and RPM scales monotonically', () => {
  const low = computeVisualFactors(0.1);
  const mid = computeVisualFactors(0.6);
  const high = computeVisualFactors(1.0);

  assert.ok(low.bladeOpacity > mid.bladeOpacity && mid.bladeOpacity >= high.bladeOpacity);
  assert.ok(low.hologramVisibility <= mid.hologramVisibility && mid.hologramVisibility < high.hologramVisibility);
  assert.ok(getDisplayRpm(0.5) < getDisplayRpm(1.0));
});
