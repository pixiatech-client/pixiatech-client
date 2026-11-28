import React from 'react';
import {
  ARCHITECTURAL_LAYERS,
  InstallPoseSpec,
  LayerId,
  LightboxFormatSpec,
  formatDimensionsSpaced,
} from '../config/lightboxConfig';

interface SegArchitectureCardProps {
  format: LightboxFormatSpec;
  pose: InstallPoseSpec;
  explodePercent: number;
  animateRgb: boolean;
  activeLayer: LayerId | null;
  selectedZone: string | null;
  onSelectMode: (mode: 'details' | 'exploded') => void;
  onSelectLayer: (layerId: LayerId) => void;
  onToggleZone: (zoneKey: string) => void;
}

export const SegArchitectureCard: React.FC<SegArchitectureCardProps> = ({
  format,
  pose,
  explodePercent,
  animateRgb,
  activeLayer,
  selectedZone,
  onSelectMode,
  onSelectLayer,
  onToggleZone,
}) => {
  const isExplodedMode = explodePercent > 0;
  const zones =
    format.unitCount === 1
      ? ['Z1', 'Z2', 'Z3', 'Z4']
      : ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8'];

  return (
    <div className="glass-mirror rounded-2xl border border-white/[0.14] p-4 sm:p-6 flex flex-col justify-between">
      {/* Top Architecture Header & Schematic */}
      <section id="architecture" className="flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="min-w-0">
            <p className="font-mono-tech text-[10.5px] sm:text-[11px] text-[#9CA3AF] truncate">
              {formatDimensionsSpaced(format)} · {pose.label} · Profilé {format.depthMm} mm
            </p>
            <h2 className="font-display mt-0.5 text-base sm:text-lg font-semibold tracking-tight text-[#F4F5F7]">
              Architecture SEG Lightbox
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="#specs"
              onClick={(e) => {
                onSelectMode('details');
                const target = document.getElementById('specs');
                if (target) {
                  e.preventDefault();
                  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  window.history.replaceState(null, '', '#specs');
                }
              }}
              className="rounded-md border border-[var(--accent,#F59E0B)]/50 bg-[var(--accent,#F59E0B)]/10 px-2.5 py-1 text-xs font-medium text-[var(--accent,#FCD34D)] hover:border-[var(--accent,#F59E0B)] hover:bg-[var(--accent,#F59E0B)]/20 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Détails
            </a>
            <button
              type="button"
              onClick={() => onSelectMode('exploded')}
              aria-pressed={isExplodedMode}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                isExplodedMode
                  ? 'border border-[var(--accent,#F59E0B)]/50 bg-[var(--accent,#F59E0B)]/10 text-[var(--accent,#FCD34D)] hover:border-[var(--accent,#F59E0B)] hover:bg-[var(--accent,#F59E0B)]/20'
                  : 'border border-white/[0.14] bg-white/[0.04] text-[#E5E7EB] hover:border-[var(--accent,#F59E0B)]/70 hover:text-white'
              }`}
            >
              Vue éclatée 3D
            </button>
          </div>
        </div>

        {/* Centered & Aligned Interactive Schematic Container (Image 3) */}
        <div className="mt-2.5 rounded-xl border border-white/[0.1] bg-black/35 px-4 py-2.5 sm:px-5 sm:py-3">
          <div className="flex items-start justify-center gap-12 sm:gap-16">
            {/* Front Schematic centered directly over its dimension bar */}
            <div className="flex flex-col items-center">
              <div className="mb-2 flex items-center justify-center gap-2.5 font-mono-tech text-[10px] tracking-[0.08em] text-[#71717A]">
                <span className="whitespace-nowrap">
                  {pose.isColorOnlySurface ? pose.label : 'FRONT'} · {format.label} ({format.unitCount} CAISSON{format.unitCount > 1 ? 'S' : ''})
                </span>
                <span className="whitespace-nowrap text-[#9CA3AF]">
                  {pose.isColorOnlySurface ? 'FLUX RGB' : 'RGB'} · {animateRgb ? 'ON' : 'PAUSE'}
                </span>
              </div>

              {/* Relative wrapper keeps stand box dead-center under FRONT & above caliper while CTRL K1 sits cleanly to the right */}
              <div className="relative flex items-end justify-center">
                <div
                  className={`relative flex flex-col border border-white/25 bg-[#050608] transition-all duration-200 ${
                    format.unitCount === 2 ? 'w-[140px] sm:w-[152px]' : 'w-[84px] sm:w-[92px]'
                  }`}
                >
                  <div className="h-1.5 w-full border-b border-white/25 bg-[#12151C]" aria-hidden="true" />
                  <div
                    className={`relative grid ${
                      format.unitCount === 2
                        ? 'grid-cols-2 grid-flow-col grid-rows-4 aspect-[1/0.92]'
                        : 'grid-cols-1 grid-rows-4 aspect-[1/1.75]'
                    } w-full`}
                  >
                    {zones.map((zoneKey, index) => {
                      const isSelected = selectedZone === zoneKey;
                      const isLeftCol = format.unitCount === 2 && index < 4;
                      const isLastRow = (index + 1) % 4 === 0;
                      return (
                        <button
                          key={zoneKey}
                          type="button"
                          onClick={() => onToggleZone(zoneKey)}
                          aria-pressed={isSelected}
                          aria-label={`Sortir et couper le panneau LED ${zoneKey}`}
                          className={`relative overflow-hidden flex items-center justify-between px-1.5 py-0.5 text-left transition-colors duration-150 cursor-pointer hover:bg-white/[0.06] ${
                            isLeftCol ? 'border-r border-dashed border-white/15' : ''
                          } ${!isLastRow ? 'border-b border-dashed border-white/15' : ''} ${
                            isSelected
                              ? 'bg-[var(--accent,#F59E0B)]/20 z-10'
                              : 'bg-[var(--accent,#F59E0B)]/[0.03]'
                          }`}
                        >
                          {isSelected && (
                            <svg
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 h-full w-full"
                            >
                              <rect
                                x="1"
                                y="1"
                                width="98"
                                height="98"
                                fill="none"
                                stroke="rgba(245, 158, 11, 0.35)"
                                strokeWidth="1.5"
                                vectorEffect="non-scaling-stroke"
                              />
                              <rect
                                x="1"
                                y="1"
                                width="98"
                                height="98"
                                pathLength={100}
                                fill="none"
                                stroke="var(--accent, #FBBF24)"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                vectorEffect="non-scaling-stroke"
                                className="pixia-zone-contour-trace"
                                style={{ filter: 'drop-shadow(0 0 3px rgba(251, 191, 36, 0.9))' }}
                              />
                            </svg>
                          )}
                          <span
                            className={`relative z-10 font-mono-tech text-[9px] sm:text-[9.5px] font-medium ${
                              isSelected ? 'text-[#FEF3C7]' : 'text-[#D4D4D8]'
                            }`}
                          >
                            {zoneKey}
                          </span>
                          <span
                            className={`relative z-10 font-mono-tech text-[7px] sm:text-[7.5px] tracking-[0.04em] ${
                              isSelected ? 'text-[#FCA5A5] font-semibold' : 'text-[var(--accent,#F59E0B)]/80'
                            }`}
                          >
                            {isSelected ? 'OFF' : 'LED'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="h-1.5 w-full border-t border-white/25 bg-[#12151C]" aria-hidden="true" />
                </div>

                {/* Mini 5M-RGB controller schematic icon anchored to the right without offsetting the stand box */}
                <button
                  type="button"
                  onClick={() => onSelectLayer('04')}
                  aria-label="Inspecter le boîtier contrôleur 5M-RGB"
                  className={`absolute left-full ml-3 bottom-0 flex flex-col items-start gap-1 rounded border px-2 py-1 text-left transition-colors cursor-pointer whitespace-nowrap ${
                    activeLayer === '04'
                      ? 'border-[var(--accent,#F59E0B)]/60 bg-[var(--accent,#F59E0B)]/10'
                      : 'border-white/15 bg-white/[0.02] hover:border-white/30'
                  }`}
                >
                  <span className="font-mono-tech text-[7.5px] uppercase tracking-[0.08em] text-[#9CA3AF]">
                    5M-RGB
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent,#FBBF24)]" />
                  </div>
                </button>
              </div>

              {/* Centered Bottom Dimension Scale Line aligned to stand diagram */}
              <div className="mt-2.5 flex flex-col items-center">
                <div
                  className={`relative flex items-center ${
                    format.unitCount === 2 ? 'w-[140px] sm:w-[152px]' : 'w-[84px] sm:w-[92px]'
                  }`}
                >
                  <span className="h-1.5 w-[1px] bg-white/35" aria-hidden="true" />
                  <span className="h-[1px] flex-1 bg-white/30" aria-hidden="true" />
                  <span className="h-1.5 w-[1px] bg-white/35" aria-hidden="true" />
                </div>
                <p className="mt-1 font-mono-tech text-[9.5px] tracking-[0.08em] text-[#71717A] whitespace-nowrap">
                  {format.modelCode} — {format.widthMm} × {format.heightMm} × {format.depthMm} mm
                </p>
              </div>
            </div>

            {/* Side Profile Cross-Section */}
            <div className="flex flex-col items-center shrink-0">
              <span className="mb-2 font-mono-tech text-[10px] tracking-[0.12em] text-[#71717A]">
                SIDE
              </span>
              <div className="flex h-[132px] sm:h-[144px] items-center justify-center px-2">
                <div className="relative flex h-full w-[13px] items-center justify-center rounded-[2px] border border-white/30 bg-[#11141C]">
                  <div className="h-[92%] w-[3px] bg-[var(--accent,#F59E0B)]" aria-hidden="true" />
                </div>
              </div>
              <span className="mt-2.5 font-mono-tech text-[9.5px] text-[#71717A] whitespace-nowrap">
                {format.depthMm} mm · 5 PCB
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Numbered Architectural Layers List (01..04) */}
      <div className="mt-2.5 divide-y divide-white/[0.08] border-t border-white/[0.08]">
        {ARCHITECTURAL_LAYERS.map((layer) => {
          const isSelected = activeLayer === layer.id;
          const displayTitle =
            pose.id === 'ceiling' && layer.ceilingTitle
              ? layer.ceilingTitle
              : pose.id === 'floor' && layer.floorTitle
                ? layer.floorTitle
                : layer.title;
          const displaySubtitle =
            layer.id === '04'
              ? pose.description
              : pose.id === 'ceiling' && layer.ceilingSubtitle
                ? layer.ceilingSubtitle
                : pose.id === 'floor' && layer.floorSubtitle
                  ? layer.floorSubtitle
                  : layer.subtitle;
          return (
            <div key={layer.id} className="py-0.5">
              <button
                type="button"
                onClick={() => onSelectLayer(layer.id)}
                aria-expanded={isSelected}
                className={`w-full py-1.5 text-left transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3 px-2 rounded-sm ${
                  isSelected ? 'bg-[var(--accent,#F59E0B)]/[0.08]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`font-mono-tech text-[11px] ${
                        isSelected ? 'text-[var(--accent,#F59E0B)]' : 'text-[#71717A]'
                      }`}
                    >
                      {layer.id}.
                    </span>
                    <span className="text-[13px] font-medium text-[#F4F5F7]">
                      {displayTitle}
                    </span>
                  </div>
                  <p className="mt-0.5 pl-5 text-[11px] leading-snug text-[#9CA3AF]">
                    {displaySubtitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-mono-tech text-[11px] whitespace-nowrap ${
                      isSelected ? 'text-[var(--accent,#FCD34D)]' : 'text-[#D4D4D8]'
                    }`}
                  >
                    {layer.rightMetric(pose, format)}
                  </span>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
