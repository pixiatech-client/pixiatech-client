import React from 'react';
import type {
  FanOperationalState,
  ModelConfigurationId,
  SubsystemFocusId,
} from '../../types/configurator';

interface TechnicalDiagramSvgProps {
  modelId: ModelConfigurationId;
  operationalState: FanOperationalState;
  isPaused: boolean;
  explodedPercent: number;
  toggledFans: [boolean, boolean, boolean];
  inspectedSubsystem: SubsystemFocusId;
  ledRimEnabled?: boolean;
  onToggleFanModule: (index: 0 | 1 | 2) => void;
  onInspectSyncBox: () => void;
}

export const TechnicalDiagramSvg: React.FC<TechnicalDiagramSvgProps> = ({
  modelId,
  operationalState,
  isPaused,
  explodedPercent,
  toggledFans,
  inspectedSubsystem,
  ledRimEnabled = true,
  onToggleFanModule,
  onInspectSyncBox,
}) => {
  const isSpinning = operationalState === 'STARTING' || operationalState === 'HOLOGRAM';
  const isHologram = operationalState === 'HOLOGRAM';
  const activeStroke = isHologram ? 'var(--accent, #38bdf8)' : isSpinning ? 'var(--accent, #ff9900)' : '#4b5563';
  const statusText = isPaused
    ? 'PAUSE'
    : operationalState === 'STOP'
      ? 'ARRÊT'
      : operationalState === 'STARTING'
        ? 'DÉMARRAGE'
        : operationalState === 'STOPPING'
          ? 'RALENTI'
          : 'HOLOGRAMME';

  const renderFanCircle = (cx: number, cy: number, r: number, index: 0 | 1 | 2, label: string) => {
    const enabled = toggledFans[index] ?? true;
    const strokeCol = !enabled ? 'var(--accent, #ff9900)' : activeStroke;
    return (
      <g key={label}>
        {modelId === 'sn-1x3' && (
          <rect
            x="90"
            y={cy - 21}
            width="60"
            height="42"
            rx="1.5"
            fill={!enabled ? 'rgba(var(--accent-rgb, 255, 153, 0), 0.08)' : 'rgba(255,255,255,0.01)'}
            stroke={!enabled ? 'var(--accent, #ff9900)' : 'rgba(255,255,255,0.08)'}
            strokeWidth={!enabled ? 1.1 : 0.6}
            strokeDasharray={!enabled ? 'none' : '2 2'}
          />
        )}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill={
            !enabled
              ? 'rgba(var(--accent-rgb, 255, 153, 0), 0.08)'
              : isHologram
                ? 'rgba(var(--accent-rgb, 56, 189, 248), 0.08)'
                : 'rgba(255,255,255,0.015)'
          }
          stroke={strokeCol}
          strokeWidth={!enabled ? 1.3 : isHologram ? 1.2 : 0.9}
          strokeDasharray={enabled && isSpinning ? '3 2' : 'none'}
        />
        <line
          x1={cx - r + 4}
          y1={cy}
          x2={cx + r - 4}
          y2={cy}
          stroke={!enabled ? 'var(--accent, #ff9900)' : '#777d85'}
          strokeWidth={1.6}
          opacity={enabled && isHologram ? 0.3 : 0.85}
        />
        <line
          x1={cx}
          y1={cy - r + 4}
          x2={cx}
          y2={cy + r - 4}
          stroke={!enabled ? 'var(--accent, #ff9900)' : '#777d85'}
          strokeWidth={1.6}
          opacity={enabled && isHologram ? 0.3 : 0.85}
        />
        <circle cx={cx} cy={cy} r={4.2} fill="#151719" stroke="var(--accent, #FF9900)" strokeWidth={1} />
        <text
          x={modelId === 'sn-1x3' ? 162 : cx + r + 11}
          y={cy - 2}
          fill={!enabled ? 'var(--accent, #ff9900)' : '#e5e7eb'}
          fontSize="7.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {label}
        </text>
        <text
          x={modelId === 'sn-1x3' ? 162 : cx + r + 11}
          y={cy + 8}
          fill={!enabled ? 'var(--accent, #ff9900)' : isHologram ? 'var(--accent, #38bdf8)' : '#777d85'}
          fontSize="6.8"
          fontFamily="JetBrains Mono, monospace"
        >
          {enabled ? 'LED' : 'OFF'}
        </text>
      </g>
    );
  };

  const syncActive = inspectedSubsystem === 'SN-SYNC';
  const fanCentersY = [44, 86, 128] as const;

  return (
    <div className="bg-[#060709]/50 border border-white/[0.06] rounded-lg p-3">
      <div className="flex items-center justify-between text-[11px] font-mono tracking-wider text-[#777D85] mb-1.5">
        <span>
          FACE ·{' '}
          {modelId === 'single-module'
            ? 'MODULE 615'
            : modelId === 'multi-splicing'
              ? 'GRAND BOX 6×3 (18 ROTORS)'
              : 'PXT-1×3 (3 MODULES)'}{' '}
          ·{' '}
          <span className={isHologram ? 'text-sky-400' : isSpinning ? 'text-[var(--accent,#FF9900)]' : 'text-[#9ca3af]'}>
            {statusText}
          </span>
        </span>
        <span>PROFIL · {modelId === 'multi-splicing' ? '240 MM' : '170 MM'}</span>
      </div>

      <div className="relative w-full aspect-[2/1]">
        <svg
          viewBox="0 0 420 210"
          className="w-full h-full block"
          role="img"
          aria-label="Schéma technique interactif de face et de profil du meuble PIXIATECH PXT-1x3"
        >
          <defs>
            <pattern id="techGrid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.025)" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="420" height="210" fill="url(#techGrid)" rx="4" />

          {/* FRONT VIEW */}
          {modelId === 'single-module' ? (
            <g>
              <rect
                x="78"
                y="34"
                width="96"
                height="96"
                fill="none"
                stroke={toggledFans[0] ? '#374151' : 'var(--accent, #ff9900)'}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              {renderFanCircle(126, 82, 42, 0, 'M1 · 615')}
              <line x1="126" y1="124" x2="126" y2="176" stroke="#4b5563" strokeWidth="2.5" />
              <rect x="96" y="176" width="60" height="7" rx="1.5" fill="#1f242b" stroke="#6b7280" strokeWidth="0.9" />
              <text x="126" y="197" textAnchor="middle" fill="#777d85" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                615 × 615 mm · Unitaire
              </text>
            </g>
          ) : modelId === 'multi-splicing' ? (
            <g>
              {/* Single unified rounded-corner Grand Box enclosure matching reference capture */}
              <rect x="18" y="34" width="174" height="106" rx="12" fill="#0d1014" stroke="#64748b" strokeWidth="1.6" />
              <rect
                x="24"
                y="40"
                width="162"
                height="94"
                rx="8"
                fill="none"
                stroke={ledRimEnabled ? '#f8fafc' : '#334155'}
                strokeOpacity={ledRimEnabled ? 0.72 : 0.4}
                strokeWidth={ledRimEnabled ? 1.15 : 0.8}
              />
              {/* 6 vertical masts & 6x3 interlocking rotors */}
              {[0, 1, 2, 3, 4, 5].map((c) => {
                const cx = 39 + c * 26.5;
                return (
                  <g key={c}>
                    <line x1={cx} y1="42" x2={cx} y2="132" stroke="#334155" strokeWidth="0.9" />
                    {[0, 1, 2].map((r) => {
                      const cy = 57 + r * 30;
                      const on = toggledFans[r] ?? true;
                      return (
                        <g key={r}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={14}
                            fill={!on ? 'rgba(var(--accent-rgb, 255, 153, 0), 0.08)' : isHologram ? 'rgba(var(--accent-rgb, 56, 189, 248), 0.08)' : 'none'}
                            stroke={!on ? 'var(--accent, #ff9900)' : activeStroke}
                            strokeWidth={0.85}
                          />
                          <circle cx={cx} cy={cy} r={2} fill="var(--accent, #FF9900)" />
                        </g>
                      );
                    })}
                  </g>
                );
              })}
              <rect x="30" y="140" width="150" height="5" rx="1.5" fill="#1e232a" stroke="#6b7280" strokeWidth="0.8" />
              <text x="105" y="193" textAnchor="middle" fill="#777d85" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                Grand Box Ouvert · Matrice 6×3
              </text>
            </g>
          ) : (
            <g>
              {/* Rounded-corner SN-1x3 cabinet + controllable white LED contour + Pixiatech chin + casters */}
              <rect x="85" y="12" width="70" height="156" rx="10" fill="#101317" stroke="#64748b" strokeWidth="1.4" />
              <rect
                x="88.5"
                y="15.5"
                width="63"
                height="149"
                rx="7.5"
                fill="none"
                stroke={ledRimEnabled ? '#f8fafc' : '#334155'}
                strokeOpacity={ledRimEnabled ? 0.78 : 0.45}
                strokeWidth={ledRimEnabled ? 1.15 : 0.7}
              />
              <rect x="92" y="20" width="56" height="128" rx="4.5" fill="rgba(255,255,255,0.015)" stroke="#334155" strokeWidth="0.7" />
              {renderFanCircle(120, 44, 19, 0, 'M1')}
              {renderFanCircle(120, 86, 19, 1, 'M2')}
              {renderFanCircle(120, 128, 19, 2, 'M3')}
              <text x="120" y="159" textAnchor="middle" fill="#e2e8f0" fontSize="5.4" letterSpacing="1.2" fontFamily="Outfit, sans-serif">
                PIXIATECH
              </text>
              <rect x="78" y="168" width="84" height="6" rx="2.5" fill="#1b1f26" stroke="#777d85" strokeWidth="1" />
              <circle cx="88" cy="176" r="2" fill="#4b5563" />
              <circle cx="152" cy="176" r="2" fill="#4b5563" />

              <line x1="64" y1="12" x2="64" y2="168" stroke="#4b5563" strokeWidth="0.8" />
              <line x1="60" y1="12" x2="68" y2="12" stroke="#4b5563" strokeWidth="0.8" />
              <line x1="60" y1="168" x2="68" y2="168" stroke="#4b5563" strokeWidth="0.8" />
              <text x="58" y="94" textAnchor="end" fill="#777d85" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
                1796
              </text>

              <line x1="85" y1="184" x2="155" y2="184" stroke="#4b5563" strokeWidth="0.8" />
              <line x1="85" y1="181" x2="85" y2="187" stroke="#4b5563" strokeWidth="0.8" />
              <line x1="155" y1="181" x2="155" y2="187" stroke="#4b5563" strokeWidth="0.8" />
              <text x="120" y="198" textAnchor="middle" fill="#777d85" fontSize="8" fontFamily="JetBrains Mono, monospace">
                PXT-1×3 — 730 × 1796 × 170 mm
              </text>
            </g>
          )}

          {/* Sync / Power Control Box schematic */}
          <g transform="translate(204, 126)">
            <rect
              x="0"
              y="0"
              width="68"
              height="38"
              rx="4"
              fill={syncActive ? 'rgba(var(--accent-rgb, 255, 153, 0), 0.12)' : '#121519'}
              stroke={syncActive ? 'var(--accent, #ff9900)' : '#3f4652'}
              strokeWidth={syncActive ? 1.3 : 1}
            />
            <text
              x="34"
              y="14"
              textAnchor="middle"
              fill={syncActive ? 'var(--accent, #ff9900)' : '#e5e7eb'}
              fontSize="7.5"
              fontFamily="JetBrains Mono, monospace"
            >
              PXT-SYNC
            </text>
            <text x="34" y="25" textAnchor="middle" fill="#777d85" fontSize="7" fontFamily="JetBrains Mono, monospace">
              216W · BT
            </text>
            <circle cx="22" cy="32" r="1.8" fill="var(--accent, #FF9900)" />
            <circle cx="34" cy="32" r="1.8" fill="#38bdf8" />
            <circle cx="46" cy="32" r="1.8" fill="#f4f4f4" />
          </g>

          {/* SIDE PROFILE VIEW */}
          <g transform="translate(324, 0)">
            <rect
              x={10 - explodedPercent * 0.08}
              y="108"
              width="5"
              height="42"
              fill="#1f242c"
              stroke={syncActive ? 'var(--accent, #ff9900)' : '#6b7280'}
              strokeWidth="0.8"
            />
            <rect x="15" y="14" width="14" height="154" rx="1.5" fill="#101317" stroke="#5a616d" strokeWidth="1.2" />
            <line
              x1={23 + explodedPercent * 0.08}
              y1="26"
              x2={23 + explodedPercent * 0.08}
              y2="156"
              stroke={isHologram ? 'var(--accent, #38bdf8)' : 'var(--accent, #ff9900)'}
              strokeWidth="2"
            />
            <line
              x1={30 + explodedPercent * 0.16}
              y1="16"
              x2={30 + explodedPercent * 0.16}
              y2="166"
              stroke="#93c5fd"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            <rect x="6" y="168" width="32" height="6.5" rx="1" fill="#1b1f26" stroke="#777d85" strokeWidth="1" />
            <text x="22" y="197" textAnchor="middle" fill="#777d85" fontSize="8" fontFamily="JetBrains Mono, monospace">
              {modelId === 'multi-splicing' ? '240 mm · Socle' : '170 mm · Socle 320 mm'}
            </text>
          </g>
        </svg>

        {modelId === 'single-module' ? (
          <button
            type="button"
            onClick={() => onToggleFanModule(0)}
            aria-label={toggledFans[0] ? 'Sortir et couper le module M1' : 'Réactiver le module M1'}
            aria-pressed={!toggledFans[0]}
            className="absolute cursor-pointer rounded focus-visible:outline focus-visible:outline-[var(--accent,#FF9900)] hover:bg-white/[0.04] transition-colors"
            style={{ left: '18.5%', top: '16%', width: '24%', height: '46%' }}
          />
        ) : modelId === 'multi-splicing' ? (
          ([0, 1, 2] as const).map((rIdx) => (
            <button
              key={rIdx}
              type="button"
              onClick={() => onToggleFanModule(rIdx)}
              aria-label={
                toggledFans[rIdx]
                  ? `Sortir et couper la rangée M${rIdx + 1}`
                  : `Réactiver la rangée M${rIdx + 1}`
              }
              aria-pressed={!toggledFans[rIdx]}
              className="absolute cursor-pointer rounded focus-visible:outline focus-visible:outline-[var(--accent,#FF9900)] hover:bg-white/[0.04] transition-colors"
              style={{ left: '6%', top: `${20 + rIdx * 14}%`, width: '38%', height: '14%' }}
            />
          ))
        ) : (
          (['M1', 'M2', 'M3'] as const).map((label, idx) => {
            const topPct = ((fanCentersY[idx] - 21) / 210) * 100;
            return (
              <button
                key={label}
                type="button"
                onClick={() => onToggleFanModule(idx as 0 | 1 | 2)}
                aria-label={
                  toggledFans[idx]
                    ? `Sortir et couper le module ${label}`
                    : `Réactiver le module ${label}`
                }
                aria-pressed={!toggledFans[idx]}
                className="absolute cursor-pointer rounded focus-visible:outline focus-visible:outline-[var(--accent,#FF9900)] hover:bg-white/[0.04] transition-colors"
                style={{ left: '21.4%', top: `${topPct}%`, width: '19.5%', height: '20%' }}
              />
            );
          })
        )}

        <button
          type="button"
          onClick={onInspectSyncBox}
          aria-label="Inspecter le boîtier contrôleur PXT-SYNC"
          aria-pressed={syncActive}
          className="absolute cursor-pointer rounded focus-visible:outline focus-visible:outline-[var(--accent,#FF9900)] hover:bg-white/[0.04] transition-colors"
          style={{ left: '48.5%', top: '60%', width: '16.5%', height: '18.5%' }}
        />
      </div>
    </div>
  );
};
