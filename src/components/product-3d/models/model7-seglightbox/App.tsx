/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

'use client';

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
import {
  readProduct3DBoolean,
  readProduct3DParam,
  useProduct3DModelConfig,
} from '../../config-context';
import { SegArchitectureCard } from './components/SegArchitectureCard';
import { SegViewport3D } from './components/SegViewport3D';

export default function App() {
  const params = useProduct3DModelConfig('model7-seglightbox').params;
  const [formatId, setFormatId] = useState<LightboxFormatId>(
    readProduct3DParam(params, 'formatId', '1x2m', ['1x2m', '2x2m', '1x2.5m', '2x2.5m'])
  );
  const [poseId, setPoseId] = useState<InstallPoseId>(
    readProduct3DParam(params, 'poseId', 'standing', ['standing', 'wall', 'suspended', 'ceiling', 'floor'])
  );
  const [explodePercent, setExplodePercent] = useState<number>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('threeQuarter');
  const [cameraRequestNonce, setCameraRequestNonce] = useState<number>(0);
  const [ambianceId, setAmbianceId] = useState<AmbianceId>(
    readProduct3DParam(params, 'ambianceId', 'phase1', ['phase1', 'phase2', 'phase3'])
  );
  const [visualPreset, setVisualPreset] = useState<VisualPresetId>(
    readProduct3DParam(params, 'visualPreset', 'perfume', ['perfume', 'amber_bottle', 'azur_bottle', 'fizz_bottle'])
  );
  const [animateRgb, setAnimateRgb] = useState<boolean>(
    readProduct3DBoolean(params, 'animateRgb', true)
  );
  const [showFeet, setShowFeet] = useState<boolean>(
    readProduct3DBoolean(params, 'showFeet', true)
  );
  const [showShelf, setShowShelf] = useState<boolean>(
    readProduct3DBoolean(params, 'showShelf', false)
  );
  const [showCad, setShowCad] = useState<boolean>(
    readProduct3DBoolean(params, 'showCad', false)
  );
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
    <div className="relative overflow-x-hidden bg-[#020204] text-[#F4F5F7]">
      {/* Ambient Backdrop matching Section 02 studio lighting */}
      <div
        aria-hidden="true"
        data-testid="ambient-backdrop"
        data-phase={ambianceId}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden transition-colors duration-700"
        style={{ backgroundColor: 'rgb(2, 2, 4)' }}
      >
        <div
          className="animate-pixia-morph-a absolute -top-[18%] -left-[8%] h-[62vw] w-[62vw] max-h-[760px] max-w-[760px] blur-[60px] sm:blur-[80px] will-change-transform transition-colors duration-700"
          style={{ backgroundColor: currentAmbiance.blobA }}
        />
        <div
          className="animate-pixia-morph-b absolute top-[12%] -right-[10%] h-[58vw] w-[58vw] max-h-[740px] max-w-[740px] blur-[60px] sm:blur-[80px] will-change-transform transition-colors duration-700"
          style={{ backgroundColor: currentAmbiance.blobB }}
        />
        <div
          className="animate-pixia-morph-a absolute -bottom-[24%] left-[24%] h-[48vw] w-[68vw] max-h-[620px] max-w-[920px] blur-[60px] sm:blur-[80px] will-change-transform transition-colors duration-700"
          style={{ backgroundColor: currentAmbiance.blobC, animationDelay: '-6s' }}
        />
        <div
          className="animate-pixia-beam absolute top-[14%] left-[12%] h-[36vh] w-[76vw] blur-[56px] sm:blur-[72px] will-change-transform transition-all duration-700"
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
      <main className="relative z-10 mx-auto max-w-[1380px] px-4 pt-10 pb-12 sm:px-6 sm:pt-14 sm:pb-14 lg:px-10 lg:pt-16 lg:pb-16">
        <header id="conception" className="mb-6 sm:mb-8">
          <p className="font-mono-tech text-[10.5px] sm:text-xs font-medium uppercase tracking-[0.16em] text-[var(--accent,#F59E0B)]">
            02 / Série PXT-RGB · Boîte Lumineuse Dynamique SEG
          </p>
          <h1 className="font-display mt-2.5 max-w-4xl text-[clamp(1.6rem,3vw,2.65rem)] font-semibold leading-[1.08] tracking-tight text-white text-balance">
            Stand SEG Boîte Lumineuse Dynamique &amp; Profilé 80 mm
          </h1>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[0.95fr_1.25fr] lg:gap-7 items-stretch">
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

