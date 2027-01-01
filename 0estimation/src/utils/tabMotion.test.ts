import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SPRING_CONFIG,
  computePillDrawRect,
  getSlideDirection,
  stepSpring,
  type SpringAxisState,
} from './tabMotion';

test('getSlideDirection returns 1 when moving right and -1 when moving left', () => {
  assert.equal(getSlideDirection(0, 2), 1);
  assert.equal(getSlideDirection(4, 1), -1);
  assert.equal(getSlideDirection(2, 2), 1);
  assert.equal(getSlideDirection(-1, 3), 1);
});

test('stepSpring converges cleanly to target x and width', () => {
  let state: SpringAxisState = {x: 0, w: 90, vx: 0, vw: 0, tx: 220, tw: 120};
  let settled = false;
  for (let i = 0; i < 180; i++) {
    const res = stepSpring(state, 1 / 60, DEFAULT_SPRING_CONFIG);
    state = res.next;
    settled = res.settled;
    if (settled) break;
  }
  assert.equal(settled, true);
  assert.equal(state.x, 220);
  assert.equal(state.w, 120);
  assert.equal(state.vx, 0);
  assert.equal(state.vw, 0);
});

test('stepSpring clamps oversized frame delta to avoid instability', () => {
  const initial: SpringAxisState = {x: 0, w: 100, vx: 0, vw: 0, tx: 200, tw: 100};
  const clamped = stepSpring(initial, 5, DEFAULT_SPRING_CONFIG);
  const atMax = stepSpring(initial, DEFAULT_SPRING_CONFIG.maxDt, DEFAULT_SPRING_CONFIG);
  assert.deepEqual(clamped, atMax);
});

test('computePillDrawRect stretches pill proportionally to velocity and trails behind motion', () => {
  const idle = computePillDrawRect({x: 100, w: 90, vx: 0});
  assert.equal(idle.left, 100);
  assert.equal(idle.width, 90);
  assert.equal(idle.shineOpacity, 0);

  const movingRight = computePillDrawRect({x: 100, w: 90, vx: 400});
  assert.ok(movingRight.width > 90);
  assert.ok(movingRight.left < 100);
  assert.ok(movingRight.shineOpacity > 0 && movingRight.shineOpacity <= 1);

  const movingLeft = computePillDrawRect({x: 100, w: 90, vx: -400});
  assert.ok(movingLeft.width > 90);
  assert.ok(movingLeft.left < 100);
  assert.ok(movingLeft.left > movingRight.left);

  const capped = computePillDrawRect({x: 100, w: 90, vx: 5000});
  assert.equal(capped.width, 90 + DEFAULT_SPRING_CONFIG.maxStretchPx);
  assert.equal(capped.shineOpacity, 1);
});
