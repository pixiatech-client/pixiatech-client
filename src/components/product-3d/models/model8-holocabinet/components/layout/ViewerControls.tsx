import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import { MODEL_CONFIGURATIONS } from '../../data/productSpecifications';
import type {
  CameraPreset,
  FanOperationalState,
  HologramSettings,
  ModelConfigurationId,
} from '../../types/configurator';

interface ViewerControlsProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  modelId: ModelConfigurationId;
  onSelectModel: (id: ModelConfigurationId) => void;
  explodedAmount: number;
  onChangeExplodedAmount: (value: number) => void;
  operationalState: FanOperationalState;
  targetRunning: boolean;
  isPaused: boolean;
  onStart: () => void;
  onStop: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  activeCameraPreset: CameraPreset;
  onSelectCamera: (preset: CameraPreset) => void;
  hologramSettings: HologramSettings;
  onChangeHologramSettings: (next: HologramSettings) => void;
}

const MODEL_KEYS: ModelConfigurationId[] = ['sn-1x3', 'single-module', 'multi-splicing'];
const CAMERA_ITEMS: { id: CameraPreset; label: string }[] = [
  { id: 'threeQuarter', label: '3/4' },
  { id: 'front', label: 'Face' },
  { id: 'profile', label: 'Profil' },
  { id: 'back', label: 'Dos' },
];

export const ViewerControls: React.FC<ViewerControlsProps> = ({
  expanded,
  onToggleExpanded,
  modelId,
  onSelectModel,
  explodedAmount,
  onChangeExplodedAmount,
  operationalState,
  targetRunning,
  isPaused,
  onStart,
  onStop,
  onTogglePause,
  onRestart,
  activeCameraPreset,
  onSelectCamera,
  hologramSettings,
  onChangeHologramSettings,
}) => {
  const isRunning = targetRunning || operationalState === 'STARTING' || operationalState === 'HOLOGRAM';

  return (
    <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col items-center pointer-events-none">
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#121418]/88 border border-white/12 text-[11px] font-medium text-[#d1d5db] hover:text-[#F4F4F4] hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        <span>{expanded ? 'Masquer les contrôles' : 'Afficher les contrôles'}</span>
      </button>

      {expanded && (
        <div className="pointer-events-auto w-full bg-[#0d0f13]/82 border border-white/[0.11] rounded-xl px-3 py-2.5 shadow-2xl flex flex-col gap-2">
          {/* ROW 1: Fan Controls + Model Switch + Exploded Slider */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            {/* Fan Operation Buttons */}
            <div className="flex items-center gap-0.5 bg-[#08090b]/85 border border-white/[0.07] rounded-lg p-0.5">
              <button
                type="button"
                onClick={onStart}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isRunning && !isPaused
                    ? 'bg-[var(--accent,#FF9900)] text-[#050607]'
                    : 'bg-[var(--accent,#FF9900)]/18 text-[var(--accent,#FF9900)] hover:bg-[var(--accent,#FF9900)] hover:text-[#050607]'
                }`}
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Démarrer</span>
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                disabled={operationalState === 'STOP' && !isPaused}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isPaused
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'text-[#d1d5db] hover:bg-white/[0.06] hover:text-[#F4F4F4]'
                }`}
              >
                <Pause className="w-3 h-3" />
                <span>Pause</span>
              </button>

              <button
                type="button"
                onClick={onStop}
                disabled={operationalState === 'STOP' && !targetRunning}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md text-[#d1d5db] hover:bg-white/[0.06] hover:text-[#F4F4F4] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Square className="w-3 h-3" />
                <span>Arrêter</span>
              </button>

              <button
                type="button"
                onClick={onRestart}
                title="Redémarrer la séquence"
                aria-label="Redémarrer"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md text-[#d1d5db] hover:bg-white/[0.06] hover:text-[#F4F4F4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Redém.</span>
              </button>
            </div>

            {/* Model configuration selector */}
            <div className="flex items-center gap-0.5 bg-[#08090b]/85 border border-white/[0.07] rounded-lg p-0.5">
              {MODEL_KEYS.map((key) => {
                const meta = MODEL_CONFIGURATIONS[key];
                const active = modelId === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onSelectModel(key)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--accent,#FF9900)] text-[#050607] font-semibold'
                        : 'text-[#9ca3af] hover:text-[#F4F4F4]'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Exploded slider */}
            <label className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#08090b]/85 border border-white/[0.07] text-[11px] text-[#9ca3af] whitespace-nowrap">
              <span>Éclaté</span>
              <input
                type="range"
                aria-label="Vue éclatée 3D"
                min={0}
                max={100}
                value={explodedAmount}
                onChange={(e) => onChangeExplodedAmount(Number(e.target.value))}
                className="pixia-slider w-12"
              />
              <span className="font-mono text-[10px] text-[#F4F4F4] w-7 text-right tabular-nums">
                {explodedAmount}%
              </span>
            </label>
          </div>

          {/* ROW 2: Camera Angles + Perimeter LED Control + Hologram Visibility / Effects / Brightness / Angle */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
            {/* Camera Presets */}
            <div className="flex items-center gap-0.5 bg-[#08090b]/85 border border-white/[0.07] rounded-lg p-0.5">
              {CAMERA_ITEMS.map((cam) => {
                const active = activeCameraPreset === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => onSelectCamera(cam.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white/15 text-[#F4F4F4]'
                        : 'text-[#9ca3af] hover:text-[#F4F4F4]'
                    }`}
                  >
                    {cam.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onSelectCamera('reset')}
                aria-label="Réinitialiser la caméra"
                title="Réinitialiser la caméra"
                className="p-1.5 text-[#9ca3af] hover:text-[var(--accent,#FF9900)] rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* LED Contour + Hologram Toggles + Sliders */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Perimeter White LED Contour Toggle (Green Arrow) */}
              <button
                type="button"
                onClick={() =>
                  onChangeHologramSettings({
                    ...hologramSettings,
                    ledRimEnabled: !hologramSettings.ledRimEnabled,
                  })
                }
                aria-pressed={hologramSettings.ledRimEnabled}
                aria-label="Allumer ou éteindre la lumière LED du cadre"
                title="Allumer / éteindre la lumière LED de contour"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  hologramSettings.ledRimEnabled
                    ? 'border-white/50 bg-white/15 text-[#F8FAFC]'
                    : 'border-white/10 bg-[#08090b]/85 text-[#777D85] hover:text-[#F4F4F4]'
                }`}
              >
                <Lightbulb className="w-3 h-3" />
                <span>LED Cadre</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeHologramSettings({
                    ...hologramSettings,
                    visible: !hologramSettings.visible,
                  })
                }
                aria-pressed={hologramSettings.visible}
                title="Afficher / masquer l'hologramme"
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  hologramSettings.visible
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                    : 'border-white/10 bg-[#08090b]/85 text-[#777D85] hover:text-[#F4F4F4]'
                }`}
              >
                {hologramSettings.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>Holo</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeHologramSettings({
                    ...hologramSettings,
                    lightEffectsEnabled: !hologramSettings.lightEffectsEnabled,
                  })
                }
                aria-pressed={hologramSettings.lightEffectsEnabled}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  hologramSettings.lightEffectsEnabled
                    ? 'border-[var(--accent,#FF9900)]/45 bg-[rgba(var(--accent-rgb,255,153,0),0.15)] text-[var(--accent,#FF9900)]'
                    : 'border-white/10 bg-[#08090b]/85 text-[#777D85] hover:text-[#F4F4F4]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Effets</span>
              </button>

              <label className="flex items-center gap-1 text-[11px] text-[#9ca3af] whitespace-nowrap">
                <span>Lum.</span>
                <input
                  type="range"
                  aria-label="Luminosité de l'hologramme"
                  min={10}
                  max={100}
                  value={hologramSettings.brightness}
                  onChange={(e) =>
                    onChangeHologramSettings({
                      ...hologramSettings,
                      brightness: Number(e.target.value),
                    })
                  }
                  className="pixia-slider w-12"
                />
                <span className="font-mono text-[10px] text-[#d1d5db] w-7 text-right tabular-nums">
                  {hologramSettings.brightness}%
                </span>
              </label>

              <label className="flex items-center gap-1 text-[11px] text-[#9ca3af] whitespace-nowrap">
                <span>Angle</span>
                <input
                  type="range"
                  aria-label="Réglage d'angle holographique"
                  min={-25}
                  max={25}
                  value={hologramSettings.angleOffsetDeg}
                  onChange={(e) =>
                    onChangeHologramSettings({
                      ...hologramSettings,
                      angleOffsetDeg: Number(e.target.value),
                    })
                  }
                  className="pixia-slider w-12"
                />
                <span className="font-mono text-[10px] text-[#d1d5db] w-8 text-right tabular-nums">
                  {hologramSettings.angleOffsetDeg > 0
                    ? `+${hologramSettings.angleOffsetDeg}°`
                    : `${hologramSettings.angleOffsetDeg}°`}
                </span>
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
