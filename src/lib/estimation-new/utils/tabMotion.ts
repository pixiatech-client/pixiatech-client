export interface SpringAxisState {
  x: number;
  w: number;
  vx: number;
  vw: number;
  tx: number;
  tw: number;
}

export interface SpringPhysicsConfig {
  stiffness: number;
  damping: number;
  stretch: number;
  maxStretchPx: number;
  maxDt: number;
}

export const DEFAULT_SPRING_CONFIG: SpringPhysicsConfig = {
  stiffness: 260,
  damping: 22,
  stretch: 0.045,
  maxStretchPx: 28,
  maxDt: 1 / 30,
};

export const SLIDE_MOTION_CONFIG = {
  distancePx: 26,
  staggerSec: 0.055,
  exitDurationSec: 0.2,
  enterDurationSec: 0.62,
  enterDelaySec: 0.14,
  heightDurationSec: 0.48,
} as const;

export function getSlideDirection(fromIndex: number, toIndex: number): 1 | -1 {
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return 1;
  return toIndex > fromIndex ? 1 : -1;
}

export function stepSpring(
  state: SpringAxisState,
  dtRaw: number,
  config: SpringPhysicsConfig = DEFAULT_SPRING_CONFIG,
): {next: SpringAxisState; settled: boolean} {
  const dt = Math.min(config.maxDt, dtRaw > 0 ? dtRaw : 1 / 60);
  const ax = config.stiffness * (state.tx - state.x) - config.damping * state.vx;
  const aw = config.stiffness * (state.tw - state.w) - config.damping * state.vw;

  const vx = state.vx + ax * dt;
  const x = state.x + vx * dt;
  const vw = state.vw + aw * dt;
  const w = state.w + vw * dt;

  const settled =
    Math.abs(state.tx - x) < 0.05 &&
    Math.abs(vx) < 0.5 &&
    Math.abs(state.tw - w) < 0.05 &&
    Math.abs(vw) < 0.5;

  if (settled) {
    return {
      next: {
        x: state.tx,
        w: state.tw,
        vx: 0,
        vw: 0,
        tx: state.tx,
        tw: state.tw,
      },
      settled: true,
    };
  }

  return {
    next: {x, w, vx, vw, tx: state.tx, tw: state.tw},
    settled: false,
  };
}

export function computePillDrawRect(
  state: Pick<SpringAxisState, 'x' | 'w' | 'vx'>,
  config: Pick<SpringPhysicsConfig, 'stretch' | 'maxStretchPx'> = DEFAULT_SPRING_CONFIG,
): {left: number; width: number; shineOpacity: number; shineTranslatePct: number} {
  const extra = Math.min(config.maxStretchPx, Math.abs(state.vx) * config.stretch);
  const width = Math.max(10, state.w + extra);
  const left = state.x - (state.vx > 0 ? extra * 0.75 : extra * 0.25);
  const shineOpacity = Math.min(1, Math.abs(state.vx) / 900);
  const shineTranslatePct = state.vx > 0 ? 140 : -140;
  return {left, width, shineOpacity, shineTranslatePct};
}
