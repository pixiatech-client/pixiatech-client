'use client';

import { useState } from 'react';
import { TechnicalPanel } from './components/layout/TechnicalPanel';
import { ViewerPanel } from './components/layout/ViewerPanel';
import {
  BACKGROUND_THEMES,
  PRODUCT_HEADER_META,
} from './data/productSpecifications';
import {
  readProduct3DParam,
  useProduct3DModelConfig,
} from '../../config-context';
import type { SceneTelemetrySnapshot } from './three/HologramSceneEngine';
import type {
  BackgroundThemeId,
  CameraPreset,
  HologramSettings,
  ModelConfigurationId,
  SpeedPreset,
  SubsystemFocusId,
  TechnicalViewTab,
} from './types/configurator';

export default function App() {
  const params = useProduct3DModelConfig('model8-holocabinet').params;
  const [modelId, setModelId] = useState<ModelConfigurationId>(
    readProduct3DParam(params, 'modelId', 'sn-1x3', ['sn-1x3', 'single-module', 'multi-splicing'])
  );
  const [backgroundTheme, setBackgroundTheme] = useState<BackgroundThemeId>(
    readProduct3DParam(params, 'backgroundTheme', 'amber-night', ['amber-night', 'ice-prism', 'boreal-emerald'])
  );
  const [technicalTab, setTechnicalTab] = useState<TechnicalViewTab>('details');
  const [explodedAmount, setExplodedAmount] = useState<number>(0);
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset>('threeQuarter');
  const [cameraRequestNonce, setCameraRequestNonce] = useState<number>(0);
  const [controlsExpanded, setControlsExpanded] = useState<boolean>(true);
  const [speedPreset] = useState<SpeedPreset>('max');
  const [toggledFans, setToggledFans] = useState<[boolean, boolean, boolean]>([true, true, true]);
  const [inspectedSubsystem, setInspectedSubsystem] = useState<SubsystemFocusId>(null);

  const [hologramSettings, setHologramSettings] = useState<HologramSettings>({
    visible: true,
    sourceMode: 'video-alpha',
    brightness: 88,
    glowIntensity: 82,
    lightEffectsEnabled: true,
    ledRimEnabled: true,
    angleOffsetDeg: 0,
    customVideoUrl: null,
    customVideoName: null,
  });

  const handleSelectModel = (nextModelId: ModelConfigurationId) => {
    setModelId(nextModelId);
    setHologramSettings((prev) => ({
      ...prev,
      sourceMode: nextModelId === 'multi-splicing' ? 'volumetric-3d' : 'video-alpha',
    }));
  };

  const [telemetry, setTelemetry] = useState<SceneTelemetrySnapshot>({
    operationalState: 'STOP',
    normalizedSpeed: 0,
    isPaused: false,
    targetRunning: false,
  });

  const handleSelectTechnicalTab = (tab: TechnicalViewTab) => {
    setTechnicalTab(tab);
    if (tab === 'exploded' && explodedAmount === 0) {
      setExplodedAmount(65);
    } else if (tab === 'details' && explodedAmount > 0) {
      setExplodedAmount(0);
    }
  };

  const handleChangeExplodedAmount = (value: number) => {
    setExplodedAmount(value);
    if (value > 0 && technicalTab !== 'exploded') {
      setTechnicalTab('exploded');
    } else if (value === 0 && technicalTab === 'exploded') {
      setTechnicalTab('details');
    }
  };

  const handleToggleFanModule = (index: 0 | 1 | 2) => {
    setToggledFans((prev) => {
      const next: [boolean, boolean, boolean] = [...prev];
      next[index] = !next[index];
      const labels: ('M1' | 'M2' | 'M3')[] = ['M1', 'M2', 'M3'];
      setInspectedSubsystem(!next[index] ? labels[index] : null);
      return next;
    });
  };

  const handleSelectCamera = (preset: CameraPreset) => {
    setActiveCameraPreset(preset === 'reset' ? 'threeQuarter' : preset);
    setCameraRequestNonce((n) => n + 1);
  };

  const themeMeta = BACKGROUND_THEMES[backgroundTheme];

  return (
    <div className="relative bg-[#050607] text-[#F4F4F4] overflow-x-hidden">
      {/* Dynamic Studio Ambient Radial Wash (Fond 1 / 2 / 3 matching pixiatech.com) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 transition-all duration-500"
        style={{ background: themeMeta.pageWashGradient }}
      />

      <main className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-12 sm:pt-14 sm:pb-14 lg:pt-16 lg:pb-16">
        {/* Top Product Header */}
        <header id="conception" className="mb-6 sm:mb-8">
          <p className="text-[11px] font-mono tracking-[0.2em] uppercase text-[var(--accent,#FF9900)]">
            {PRODUCT_HEADER_META.kicker}
          </p>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl lg:text-[32px] font-semibold tracking-tight leading-tight text-[#F4F4F4] font-[family-name:var(--font-display)] [text-wrap:balance]">
                {PRODUCT_HEADER_META.title}
              </h1>
              <p className="mt-0.5 text-xs sm:text-sm text-[#777D85] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{PRODUCT_HEADER_META.manufacturer}</span>
                <span aria-hidden="true">·</span>
                <span>Réf. {PRODUCT_HEADER_META.reference}</span>
                <span aria-hidden="true">·</span>
                <span>{PRODUCT_HEADER_META.serialCode}</span>
                <span aria-hidden="true">·</span>
                <span>{PRODUCT_HEADER_META.subtitle}</span>
              </p>
            </div>
          </div>
        </header>

        {/* Two-Column Configurator Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-5 flex flex-col">
            <TechnicalPanel
              modelId={modelId}
              operationalState={telemetry.operationalState}
              isPaused={telemetry.isPaused}
              technicalTab={technicalTab}
              explodedAmount={explodedAmount}
              toggledFans={toggledFans}
              inspectedSubsystem={inspectedSubsystem}
              ledRimEnabled={hologramSettings.ledRimEnabled}
              onSelectTab={handleSelectTechnicalTab}
              onChangeExplodedAmount={handleChangeExplodedAmount}
              onToggleFanModule={handleToggleFanModule}
              onInspectSubsystem={setInspectedSubsystem}
            />
          </div>

          <div className="order-first lg:order-none lg:col-span-7 flex flex-col">
            <ViewerPanel
              modelId={modelId}
              onSelectModel={handleSelectModel}
              backgroundTheme={backgroundTheme}
              onSelectBackgroundTheme={setBackgroundTheme}
              explodedAmount={explodedAmount}
              onChangeExplodedAmount={handleChangeExplodedAmount}
              activeCameraPreset={activeCameraPreset}
              cameraRequestNonce={cameraRequestNonce}
              onSelectCamera={handleSelectCamera}
              controlsExpanded={controlsExpanded}
              onToggleControlsExpanded={() => setControlsExpanded((prev) => !prev)}
              hologramSettings={hologramSettings}
              onChangeHologramSettings={setHologramSettings}
              speedPreset={speedPreset}
              toggledFans={toggledFans}
              inspectedSubsystem={inspectedSubsystem}
              telemetry={telemetry}
              onTelemetryUpdate={setTelemetry}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
