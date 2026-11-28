export type FanOperationalState = 'STOP' | 'STARTING' | 'HOLOGRAM' | 'STOPPING';

export type SpeedPreset = 'slow' | 'medium' | 'fast' | 'max';

export type CameraPreset = 'threeQuarter' | 'front' | 'profile' | 'back' | 'reset';

export type ModelConfigurationId = 'sn-1x3' | 'single-module' | 'multi-splicing';

export type TechnicalViewTab = 'details' | 'exploded';

export type BackgroundThemeId = 'amber-night' | 'ice-prism' | 'boreal-emerald';

export type SubsystemFocusId = null | 'M1' | 'M2' | 'M3' | 'SN-SYNC' | '01' | '02' | '03' | '04';

export type HologramSourceMode = 'video-alpha' | 'volumetric-3d' | 'custom-video';

export interface FanPhysicsState {
  targetRunning: boolean;
  isPaused: boolean;
  speedPreset: SpeedPreset;
  /** Normalized angular velocity in [0, 1] where 1.0 = max rated RPM */
  normalizedSpeed: number;
  /** Operational state derived from velocity & target */
  operationalState: FanOperationalState;
  /** Accumulated angle in radians for rotor blades */
  rotorAngle: number;
  /** Solid blade visibility [0.06, 1.0] - decreases as persistence of vision kicks in */
  bladeOpacity: number;
  /** Motion-blur disc intensity [0.0, 1.0] */
  motionBlurOpacity: number;
  /** Hologram emergence factor [0.0, 1.0] - ramps up as fans reach operating speed */
  hologramVisibility: number;
}

export interface HologramSettings {
  visible: boolean;
  sourceMode: HologramSourceMode;
  brightness: number; // 0..100
  glowIntensity: number; // 0..100
  lightEffectsEnabled: boolean;
  ledRimEnabled: boolean;
  angleOffsetDeg: number; // -25..+25
  customVideoUrl: string | null;
  customVideoName: string | null;
}

export interface ConfiguratorState {
  modelId: ModelConfigurationId;
  backgroundTheme: BackgroundThemeId;
  technicalTab: TechnicalViewTab;
  explodedAmount: number; // 0..100
  activeCameraPreset: CameraPreset;
  cameraRequestNonce: number;
  controlsExpanded: boolean;
  toggledFans: [boolean, boolean, boolean];
  inspectedSubsystem: SubsystemFocusId;
}
