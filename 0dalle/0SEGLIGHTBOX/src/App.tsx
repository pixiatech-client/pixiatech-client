/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  AMBIANCE_PRESETS,
  AmbianceId,
  CameraPresetId,
  INSTALL_POSES,
  InstallPoseId,
  LIGHTBOX_FORMATS,
  LayerId,
  LightboxFormatId,
  VisualPresetId,
  clampExplodePercent,
} from './config/lightboxConfig';
import { SegArchitectureCard } from './components/SegArchitectureCard';
import { SegViewport3D } from './components/SegViewport3D';

export default function App() {
  const [formatId, setFormatId] = useState<LightboxFormatId>('1x2m');
  const [poseId, setPoseId] = useState<InstallPoseId>('standing');
  const [explodePercent, setExplodePercent] = useState<number>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('threeQuarter');
  const [cameraRequestNonce, setCameraRequestNonce] = useState<number>(0);
  const [ambianceId, setAmbianceId] = useState<AmbianceId>('phase1');
  const [visualPreset, setVisualPreset] = useState<VisualPresetId>('perfume');
  const [animateRgb, setAnimateRgb] = useState<boolean>(true);
  const [showFeet, setShowFeet] = useState<boolean>(true);
  const [showShelf, setShowShelf] = useState<boolean>(false);
  const [showCad, setShowCad] = useState<boolean>(false);
  const [activeLayer, setActiveLayer] = useState<LayerId | null>(null);
  const [selectedZone, setSelectedZone] = useState<string | null>(null);

  const currentAmbiance = AMBIANCE_PRESETS[ambianceId];
  const currentFormat = LIGHTBOX_FORMATS[formatId];
  const currentPose = INSTALL_POSES[poseId];

  const handleSelectMode = (mode: 'details' | 'exploded') => {
    if (mode === 'exploded') {
      setExplodePercent(explodePercent > 0 ? explodePercent : 75);
    } else {
      setExplodePercent(0);
      setActiveLayer(null);
      setSelectedZone(null);
    }
  };

  const handleSelectLayer = (layerId: LayerId) => {
    const nextLayer = activeLayer === layerId ? null : layerId;
    setActiveLayer(nextLayer);
    if (nextLayer === '01' || nextLayer === '02' || nextLayer === '03') {
      if (explodePercent < 35) setExplodePercent(55);
    }
    if (nextLayer === '04') {
      setCameraRequestNonce((n) => n + 1);
    }
  };

  const handleToggleZone = (zoneKey: string) => {
    setSelectedZone((prev) => (prev === zoneKey ? null : zoneKey));
  };

  const handleSelectCamera = (preset: CameraPresetId) => {
    setActiveLayer(null);
    setCameraPreset(preset);
    setCameraRequestNonce((n) => n + 1);
  };

  const handleResetCamera = () => {
    setActiveLayer(null);
    setExplodePercent(0);
    setCameraPreset('threeQuarter');
    setCameraRequestNonce((n) => n + 1);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#020204] text-[#F4F5F7]">
      {/* Ambient Backdrop matching Section 02 studio lighting */}
      <div
        aria-hidden="true"
        data-testid="ambient-backdrop"
        data-phase={ambianceId}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden transition-colors duration-700"
        style={{ backgroundColor: 'rgb(2, 2, 4)' }}
      >
        <div
          className="animate-pixia-morph-a absolute -top-[18%] -left-[8%] h-[62vw] w-[62vw] max-h-[760px] max-w-[760px] blur-[110px] transition-colors duration-700"
          style={{ backgroundColor: currentAmbiance.blobA }}
        />
        <div
          className="animate-pixia-morph-b absolute top-[12%] -right-[10%] h-[58vw] w-[58vw] max-h-[740px] max-w-[740px] blur-[120px] transition-colors duration-700"
          style={{ backgroundColor: currentAmbiance.blobB }}
        />
        <div
          className="animate-pixia-morph-a absolute -bottom-[24%] left-[24%] h-[48vw] w-[68vw] max-h-[620px] max-w-[920px] blur-[130px] transition-colors duration-700"
          style={{ backgroundColor: currentAmbiance.blobC, animationDelay: '-6s' }}
        />
        <div
          className="animate-pixia-beam absolute top-[14%] left-[12%] h-[36vh] w-[76vw] blur-[90px] transition-all duration-700"
          style={{ background: currentAmbiance.beam }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(85% 75% at 50% 42%, transparent 28%, rgba(0, 0, 0, 0.58) 100%)',
          }}
        />
      </div>

      {/* Section 02 Main Content */}
      <main className="relative z-10 mx-auto max-w-[1380px] px-4 py-2.5 sm:px-6 sm:py-3 lg:px-10 lg:py-3.5">
        <header id="conception" className="mb-2.5 sm:mb-3">
          <p className="font-mono-tech text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.16em] text-[#F59E0B]">
            02 / Série PXT-RGB · Boîte Lumineuse Dynamique SEG
          </p>
          <h1 className="font-display mt-1 max-w-4xl text-[clamp(1.35rem,2.45vw,2.15rem)] font-semibold leading-[1.08] tracking-tight text-white text-balance">
            Stand SEG Boîte Lumineuse Dynamique &amp; Profilé 80 mm
          </h1>
        </header>

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[0.95fr_1.25fr] lg:gap-5 items-stretch">
          <SegArchitectureCard
            format={currentFormat}
            pose={currentPose}
            explodePercent={explodePercent}
            animateRgb={animateRgb}
            activeLayer={activeLayer}
            selectedZone={selectedZone}
            onSelectMode={handleSelectMode}
            onSelectLayer={handleSelectLayer}
            onToggleZone={handleToggleZone}
          />

          <SegViewport3D
            formatId={formatId}
            poseId={poseId}
            explodePercent={explodePercent}
            cameraPreset={cameraPreset}
            cameraRequestNonce={cameraRequestNonce}
            ambianceId={ambianceId}
            visualPreset={visualPreset}
            animateRgb={animateRgb}
            showFeet={showFeet}
            showShelf={showShelf}
            showCad={showCad}
            activeLayer={activeLayer}
            selectedZone={selectedZone}
            onChangeFormat={setFormatId}
            onChangePose={setPoseId}
            onChangeExplode={(v) => setExplodePercent(clampExplodePercent(v))}
            onSelectCameraPreset={handleSelectCamera}
            onChangeAmbiance={setAmbianceId}
            onChangeVisualPreset={setVisualPreset}
            onToggleAnimateRgb={() => setAnimateRgb((v) => !v)}
            onToggleFeet={() => {
              if (poseId !== 'standing') {
                setPoseId('standing');
                setShowFeet(true);
              } else {
                setShowFeet((v) => !v);
              }
            }}
            onToggleShelf={() => setShowShelf((v) => !v)}
            onToggleCad={() => setShowCad((v) => !v)}
            onResetCamera={handleResetCamera}
          />
        </div>
      </main>
    </div>
  );
}

