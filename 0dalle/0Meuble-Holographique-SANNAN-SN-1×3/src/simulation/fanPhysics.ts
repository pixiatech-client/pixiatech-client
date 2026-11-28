import { SPEED_PRESET_CONFIG } from '../data/productSpecifications';
import type { FanOperationalState, FanPhysicsState, SpeedPreset } from '../types/configurator';

export function createInitialFanPhysicsState(): FanPhysicsState {
  return {
    targetRunning: false,
    isPaused: false,
    speedPreset: 'max',
    normalizedSpeed: 0,
    operationalState: 'STOP',
    rotorAngle: 0,
    bladeOpacity: 1,
    motionBlurOpacity: 0,
    hologramVisibility: 0,
  };
}

/**
 * Maps normalized rotor speed [0..1] to persistence-of-vision visual parameters:
 * - At rest (0): blades solid (opacity 1), blur 0, hologram 0.
 * - During spin-up (0.15..0.72): blades fade, motion-blur disc emerges, hologram begins fading in (>0.45).
 * - At operating speed (>= 0.72): blades nearly invisible (0.07), full motion-blur ring, full hologram.
 */
export function computeVisualFactors(normalizedSpeed: number): {
  bladeOpacity: number;
  motionBlurOpacity: number;
  hologramVisibility: number;
} {
  const s = Math.max(0, Math.min(1, normalizedSpeed));

  // Smoothstep helper
  const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  // Blades stay crisp up to 0.12, then fade down to subtle ghost 0.07 at speed >= 0.72
  const bladeFade = smoothstep(0.1, 0.74, s);
  const bladeOpacity = 1 - bladeFade * 0.93;

  // Motion blur disc fades in smoothly between 0.14 and 0.65
  const motionBlurOpacity = smoothstep(0.14, 0.68, s);

  // Hologram only begins appearing once persistence of vision threshold (0.42) is crossed
  const hologramVisibility = smoothstep(0.42, 0.85, s);

  return { bladeOpacity, motionBlurOpacity, hologramVisibility };
}

export function deriveOperationalState(
  normalizedSpeed: number,
  targetRunning: boolean,
  targetSpeed: number
): FanOperationalState {
  if (normalizedSpeed <= 0.015 && !targetRunning) {
    return 'STOP';
  }
  if (!targetRunning && normalizedSpeed > 0.015) {
    return 'STOPPING';
  }
  if (targetRunning && normalizedSpeed >= Math.min(0.68, targetSpeed * 0.88)) {
    return 'HOLOGRAM';
  }
  return 'STARTING';
}

/**
 * Pure simulation step for fan angular velocity, rotor angle, and optical persistence factors.
 * Frame-rate independent using delta seconds `dt`.
 */
export function stepFanPhysics(state: FanPhysicsState, dtSeconds: number): FanPhysicsState {
  const dt = Math.max(0, Math.min(0.25, dtSeconds));
  if (state.isPaused) {
    return state;
  }

  const preset = SPEED_PRESET_CONFIG[state.speedPreset];
  const targetSpeed = state.targetRunning ? preset.targetNormalized : 0;

  // Acceleration is slightly quicker than natural aerodynamic coast-down deceleration
  const accelRate = state.targetRunning ? 0.72 : 0.52;
  let nextSpeed = state.normalizedSpeed;

  if (nextSpeed < targetSpeed) {
    nextSpeed = Math.min(targetSpeed, nextSpeed + accelRate * dt);
  } else if (nextSpeed > targetSpeed) {
    nextSpeed = Math.max(targetSpeed, nextSpeed - accelRate * dt);
  }

  if (nextSpeed < 0.002 && !state.targetRunning) {
    nextSpeed = 0;
  }

  const maxOmega = SPEED_PRESET_CONFIG.max.maxRadPerSec;
  const omega = nextSpeed * maxOmega;
  const nextAngle = (state.rotorAngle + omega * dt) % (Math.PI * 2000);

  const { bladeOpacity, motionBlurOpacity, hologramVisibility } = computeVisualFactors(nextSpeed);
  const operationalState = deriveOperationalState(nextSpeed, state.targetRunning, targetSpeed);

  return {
    ...state,
    normalizedSpeed: nextSpeed,
    rotorAngle: nextAngle,
    operationalState,
    bladeOpacity,
    motionBlurOpacity,
    hologramVisibility,
  };
}

export function getDisplayRpm(normalizedSpeed: number): number {
  return Math.round(normalizedSpeed * SPEED_PRESET_CONFIG.max.approxRpm);
}

export function getOperationalStateLabel(state: FanOperationalState, isPaused: boolean): string {
  if (isPaused) return 'EN PAUSE';
  switch (state) {
    case 'STOP':
      return 'ARRÊTÉ';
    case 'STARTING':
      return 'DÉMARRAGE';
    case 'HOLOGRAM':
      return 'HOLOGRAMME';
    case 'STOPPING':
      return 'RALENTISSEMENT';
  }
}

export function getPresetTargetNormalized(preset: SpeedPreset): number {
  return SPEED_PRESET_CONFIG[preset].targetNormalized;
}
