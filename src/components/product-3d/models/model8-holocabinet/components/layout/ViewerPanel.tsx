import React, { useEffect, useRef, useState } from 'react';
import {
  BACKGROUND_THEMES,
  MODEL_CONFIGURATIONS,
} from '../../data/productSpecifications';
import { getDisplayRpm, getOperationalStateLabel } from '../../simulation/fanPhysics';
import { HologramSceneEngine, type SceneTelemetrySnapshot } from '../../three/HologramSceneEngine';
import type {
  BackgroundThemeId,
  CameraPreset,
  HologramSettings,
  ModelConfigurationId,
  SpeedPreset,
  SubsystemFocusId,
} from '../../types/configurator';
import { ViewerControls } from './ViewerControls';

interface ViewerPanelProps {
  modelId: ModelConfigurationId;
  onSelectModel: (id: ModelConfigurationId) => void;
  backgroundTheme: BackgroundThemeId;
  onSelectBackgroundTheme: (theme: BackgroundThemeId) => void;
  explodedAmount: number;
  onChangeExplodedAmount: (value: number) => void;
  activeCameraPreset: CameraPreset;
  cameraRequestNonce: number;
  onSelectCamera: (preset: CameraPreset) => void;
  controlsExpanded: boolean;
  onToggleControlsExpanded: () => void;
  hologramSettings: HologramSettings;
  onChangeHologramSettings: (next: HologramSettings) => void;
  speedPreset: SpeedPreset;
  toggledFans: [boolean, boolean, boolean];
  inspectedSubsystem: SubsystemFocusId;
  telemetry: SceneTelemetrySnapshot;
  onTelemetryUpdate: (snap: SceneTelemetrySnapshot) => void;
}

const THEME_KEYS: BackgroundThemeId[] = ['amber-night', 'ice-prism', 'boreal-emerald'];

export const ViewerPanel: React.FC<ViewerPanelProps> = ({
  modelId,
  onSelectModel,
  backgroundTheme,
  onSelectBackgroundTheme,
  explodedAmount,
  onChangeExplodedAmount,
  activeCameraPreset,
  cameraRequestNonce,
  onSelectCamera,
  controlsExpanded,
  onToggleControlsExpanded,
  hologramSettings,
  onChangeHologramSettings,
  speedPreset,
  toggledFans,
  inspectedSubsystem,
  telemetry,
  onTelemetryUpdate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HologramSceneEngine | null>(null);
  const telemetryCbRef = useRef(onTelemetryUpdate);
  telemetryCbRef.current = onTelemetryUpdate;

  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const engine = new HologramSceneEngine(container, (snap) => {
        telemetryCbRef.current(snap);
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Initialisation WebGL indisponible');
    }
  }, []);

  useEffect(() => {
    engineRef.current?.buildModelConfiguration(modelId, false);
  }, [modelId]);

  useEffect(() => {
    engineRef.current?.setBackgroundTheme(backgroundTheme);
  }, [backgroundTheme]);

  useEffect(() => {
    engineRef.current?.setSubsystemInspection(toggledFans, inspectedSubsystem);
  }, [toggledFans, inspectedSubsystem]);

  useEffect(() => {
    engineRef.current?.setExplodedAmount(explodedAmount);
  }, [explodedAmount]);

  useEffect(() => {
    if (cameraRequestNonce === 0) return;
    engineRef.current?.setCameraPreset(activeCameraPreset, false);
  }, [activeCameraPreset, cameraRequestNonce]);

  useEffect(() => {
    engineRef.current?.updateHologramSettings(hologramSettings);
  }, [hologramSettings]);

  useEffect(() => {
    engineRef.current?.setSpeedPreset(speedPreset);
  }, [speedPreset]);

  const modelMeta = MODEL_CONFIGURATIONS[modelId];
  const stateLabel = getOperationalStateLabel(telemetry.operationalState, telemetry.isPaused);
  const rpm = getDisplayRpm(telemetry.normalizedSpeed);

  const sourceLabel =
    modelId === 'multi-splicing'
      ? 'Poisson 3D volumétrique : Betta splendens (matrice 6×3)'
      : 'Vidéo Alpha 3D : Deux carpes Koï rotatives';

  return (
    <section
      aria-label="Visualiseur 3D interactif PIXIATECH PXT-1×3"
      data-state={telemetry.operationalState}
      data-model={modelId}
      data-theme={backgroundTheme}
      className="relative h-full min-h-[440px] sm:min-h-[540px] lg:min-h-[600px] lg:h-[650px] bg-[#0a0c10]/38 border border-white/[0.09] rounded-2xl overflow-hidden flex flex-col"
    >
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {webglError && (
        <div className="relative z-30 m-auto max-w-md rounded-lg bg-[#151719] border border-white/10 p-5 text-center">
          <p className="text-sm font-semibold text-[#F4F4F4]">Rendu WebGL indisponible</p>
          <p className="text-xs text-[#777D85] mt-1">{webglError}</p>
        </div>
      )}

      {/* Top-Left Telemetry HUD & Top-Right 1 · 2 · 3 Background Theme Switcher */}
      <div className="relative z-10 flex items-start justify-between p-4 pointer-events-none">
        <div className="pointer-events-auto bg-[#0d0f12]/78 border border-white/[0.08] rounded-lg px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-[11px] font-mono tracking-wider uppercase">
            <span className="text-[var(--accent,#FF9900)]">{modelMeta.reference}</span>
            <span className="text-[#777D85]" aria-hidden="true">·</span>
            <span
              className={
                telemetry.operationalState === 'HOLOGRAM'
                  ? 'text-sky-400'
                  : telemetry.operationalState === 'STARTING'
                    ? 'text-[var(--accent,#FF9900)]'
                    : 'text-[#9ca3af]'
              }
            >
              {stateLabel}
            </span>
          </div>
          <p className="text-[13px] font-semibold text-[#F4F4F4] mt-0.5 font-[family-name:var(--font-display)]">
            {modelMeta.title}
          </p>
          <p className="text-[11px] font-mono text-[#cbd5e1] mt-0.5 tabular-nums">
            {modelMeta.dimensionsLabel} · {rpm} tr/min
          </p>
          <p className="text-[11px] text-[#777D85] mt-0.5">{sourceLabel}</p>
        </div>

        {/* Top-Right 1 · 2 · 3 Background Atmosphere Switcher */}
        <div
          className="pointer-events-auto flex items-center gap-1.5 bg-[#0d0f12]/92 border border-white/[0.08] rounded-full p-1"
          role="group"
          aria-label="Couleurs de l’arrière-plan"
        >
          {THEME_KEYS.map((themeKey) => {
            const theme = BACKGROUND_THEMES[themeKey];
            const active = backgroundTheme === themeKey;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectBackgroundTheme(theme.id)}
                aria-label={theme.label}
                aria-pressed={active}
                title={theme.label}
                style={active ? { backgroundColor: theme.buttonBgHex, color: '#050607' } : undefined}
                className={`w-7 h-7 rounded-full text-xs font-mono font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'shadow-sm'
                    : 'bg-[#151719] text-[#9ca3af] hover:text-[#F4F4F4]'
                }`}
              >
                {theme.slotNumber}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Collapsible Control Dock */}
      <ViewerControls
        expanded={controlsExpanded}
        onToggleExpanded={onToggleControlsExpanded}
        modelId={modelId}
        onSelectModel={onSelectModel}
        explodedAmount={explodedAmount}
        onChangeExplodedAmount={onChangeExplodedAmount}
        operationalState={telemetry.operationalState}
        targetRunning={telemetry.targetRunning}
        isPaused={telemetry.isPaused}
        onStart={() => engineRef.current?.startFans()}
        onStop={() => engineRef.current?.stopFans()}
        onTogglePause={() => engineRef.current?.togglePauseFans()}
        onRestart={() => engineRef.current?.restartFans()}
        activeCameraPreset={activeCameraPreset}
        onSelectCamera={onSelectCamera}
        hologramSettings={hologramSettings}
        onChangeHologramSettings={onChangeHologramSettings}
      />
    </section>
  );
};
