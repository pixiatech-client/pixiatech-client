'use client';
import { useState } from 'react';
import {
  type AssemblyLayerId,
  type BackgroundPhaseId,
  type CameraPresetId,
  type ChassisFinishId,
  type DisplayPatternId,
  type HorizontalPanelCount,
  type InstallationModeId,
} from './data/panelSpecs';
import {
  readProduct3DBoolean,
  readProduct3DNumber,
  readProduct3DParam,
  useProduct3DModelConfig,
} from '../../config-context';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { PhotonicsCanvas3D } from './components/PhotonicsCanvas3D';
import {
  ArchitectureBlueprint,
  ArchitectureLayers,
} from './components/ArchitectureBlueprint';

export default function App() {
  const modelConfig = useProduct3DModelConfig('model1-transparent');
  const params = modelConfig.params;
  const [installationMode, setInstallationMode] = useState<InstallationModeId>(
    readProduct3DParam(params, 'installationMode', 'standing', ['standing', 'wall', 'suspended'])
  );
  const [panelCount, setPanelCount] = useState<HorizontalPanelCount>(
    readProduct3DNumber(params, 'panelCount', 1, 1, 4) as HorizontalPanelCount
  );
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [finishId, setFinishId] = useState<ChassisFinishId>(
    readProduct3DParam(params, 'finishId', 'obsidian', ['obsidian', 'titanium', 'raw'])
  );
  const [patternId, setPatternId] = useState<DisplayPatternId>(
    readProduct3DParam(params, 'patternId', 'fluid', ['fluid', 'ambient', 'calibration', 'off'])
  );
  const [activeLayer, setActiveLayer] = useState<AssemblyLayerId | null>(null);
  const [selectedModuleIdx, setSelectedModuleIdx] = useState<number | null>(null);
  const [showWireframe, setShowWireframe] = useState<boolean>(
    readProduct3DBoolean(params, 'showWireframe', false)
  );
  const [showStand, setShowStand] = useState<boolean>(
    readProduct3DBoolean(params, 'showStand', true)
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>(
    readProduct3DParam(params, 'cameraPreset', 'perspective', ['perspective', 'front', 'profile', 'rear'])
  );
  const [backgroundPhase, setBackgroundPhase] = useState<BackgroundPhaseId>(
    readProduct3DParam(params, 'backgroundPhase', 'phase1', ['phase1', 'phase2', 'phase3'])
  );

  const handleSelectModule = (idx: number | null) => {
    setSelectedModuleIdx(idx);
    if (idx !== null) {
      setPanelCount(1);
      if (cameraPreset === 'rear') {
        setCameraPreset('perspective');
      }
      setActiveLayer('module');
    } else if (activeLayer === 'module') {
      setActiveLayer(null);
    }
  };

  const handleSelectLayer = (layer: AssemblyLayerId | null) => {
    setActiveLayer(layer);
    if (!layer) {
      return;
    }
    if (layer !== 'module') {
      setSelectedModuleIdx(null);
    }
    if (layer === 'mount' && installationMode === 'standing') {
      setShowStand(true);
    }
    if (layer === 'chassis' || layer === 'mount') {
      setCameraPreset('rear');
    }
    if (explodeFactor < 0.35 && layer !== 'module') {
      setExplodeFactor(0.58);
    }
  };

  const handleTriggerExplode = () => {
    setPanelCount(1);
    setSelectedModuleIdx(null);
    setExplodeFactor((prev) => (prev > 0.25 ? 0 : 0.72));
    setCameraPreset('perspective');
  };

  const handlePanelCountChange = (nextCount: HorizontalPanelCount) => {
    setPanelCount(nextCount);
    if (nextCount > 1) {
      setSelectedModuleIdx(null);
    }
  };

  // Exclusive installation mode change: preserves client horizontal count, pattern, explode, camera & theme
  const handleInstallationModeChange = (nextMode: InstallationModeId) => {
    setInstallationMode(nextMode);
    if (nextMode === 'standing') {
      setShowStand(true);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden text-[#F4F5F7]">
      {/* Animated Code-Driven Morphing Background (Phase 1 / Phase 2 / Phase 3) */}
      <AmbientBackdrop phase={backgroundPhase} />

      <main className="relative z-10 mx-auto max-w-[1380px] px-4 py-4 sm:px-6 sm:py-5 lg:px-10 lg:py-7">
        {/* Exact Section 02 Header */}
        <header id="conception" className="mb-4 sm:mb-5">
          <p className="font-mono-tech text-xs font-medium uppercase tracking-[0.16em] text-[var(--accent,#F59E0B)]">
            02 / Série O-Raster · Poster Holographique &gt; 92 %
          </p>
          <h1 className="font-display mt-2 max-w-4xl text-[clamp(1.6rem,3.3vw,2.85rem)] font-semibold leading-[1.08] tracking-tight text-white">
            Poster LED Invisible Holographique &amp; Film 1,8 mm
          </h1>
        </header>

        {/* Responsive Grid */}
        <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-[0.95fr_1.25fr] lg:grid-rows-[auto_1fr] lg:gap-x-7 lg:gap-y-0">
          {/* Desktop unified flat glass surface for left column */}
          <div
            aria-hidden="true"
            className="pointer-events-none hidden lg:block glass-mirror rounded-2xl border border-white/[0.14] lg:col-start-1 lg:row-start-1 lg:row-span-2"
          />

          {/* Top Left: Blueprint Header + FRONT|SIDE */}
          <div className="glass-mirror-mobile rounded-2xl border border-white/[0.14] p-4 sm:p-5 lg:col-start-1 lg:row-start-1 lg:z-10 lg:rounded-none lg:border-0 lg:p-6 lg:pb-4">
            <ArchitectureBlueprint
              installationMode={installationMode}
              panelCount={panelCount}
              selectedModuleIdx={selectedModuleIdx}
              onSelectModule={handleSelectModule}
              onTriggerExplode={handleTriggerExplode}
            />
          </div>

          {/* Right Column: 3D Simulator */}
          <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2">
            <PhotonicsCanvas3D
              installationMode={installationMode}
              onInstallationModeChange={handleInstallationModeChange}
              panelCount={panelCount}
              onPanelCountChange={handlePanelCountChange}
              explodeFactor={explodeFactor}
              onExplodeChange={setExplodeFactor}
              finishId={finishId}
              onFinishChange={setFinishId}
              patternId={patternId}
              onPatternChange={setPatternId}
              pitchId="p12"
              activeLayer={activeLayer}
              onActiveLayerChange={setActiveLayer}
              selectedModuleIdx={selectedModuleIdx}
              onSelectModule={handleSelectModule}
              showWireframe={showWireframe}
              onToggleWireframe={() => setShowWireframe((v) => !v)}
              showStand={showStand}
              onToggleStand={() => setShowStand((v) => !v)}
              cameraPreset={cameraPreset}
              onCameraPresetChange={setCameraPreset}
              backgroundPhase={backgroundPhase}
              onBackgroundPhaseChange={setBackgroundPhase}
            />
          </div>

          {/* Bottom Left: Accordion Layer Options */}
          <div className="glass-mirror-mobile rounded-2xl border border-white/[0.14] p-3 sm:p-4 lg:col-start-1 lg:row-start-2 lg:z-10 lg:flex lg:flex-col lg:justify-end lg:rounded-none lg:border-0 lg:p-6 lg:pt-0">
            <ArchitectureLayers
              activeLayer={activeLayer}
              onSelectLayer={handleSelectLayer}
              installationMode={installationMode}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
