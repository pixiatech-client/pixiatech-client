import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { TECHNICAL_SPEC_ITEMS } from '../../data/productSpecifications';
import type {
  FanOperationalState,
  ModelConfigurationId,
  SubsystemFocusId,
  TechnicalViewTab,
} from '../../types/configurator';
import { TechnicalDiagramSvg } from './TechnicalDiagramSvg';

interface TechnicalPanelProps {
  modelId: ModelConfigurationId;
  operationalState: FanOperationalState;
  isPaused: boolean;
  technicalTab: TechnicalViewTab;
  explodedAmount: number;
  toggledFans: [boolean, boolean, boolean];
  inspectedSubsystem: SubsystemFocusId;
  ledRimEnabled: boolean;
  onSelectTab: (tab: TechnicalViewTab) => void;
  onChangeExplodedAmount: (value: number) => void;
  onToggleFanModule: (index: 0 | 1 | 2) => void;
  onInspectSubsystem: (focus: SubsystemFocusId) => void;
}

export const TechnicalPanel: React.FC<TechnicalPanelProps> = ({
  modelId,
  operationalState,
  isPaused,
  technicalTab,
  explodedAmount,
  toggledFans,
  inspectedSubsystem,
  ledRimEnabled,
  onSelectTab,
  onChangeExplodedAmount,
  onToggleFanModule,
  onInspectSubsystem,
}) => {
  const [expandedAccordion, setExpandedAccordion] = useState<string | null>(null);

  const handleAccordionClick = (focusId: '01' | '02' | '03' | '04') => {
    const willExpand = expandedAccordion !== focusId;
    setExpandedAccordion(willExpand ? focusId : null);
    onInspectSubsystem(willExpand ? focusId : null);
  };

  return (
    <section
      aria-label="Fiche technique PIXIATECH PXT-1×3"
      className="h-full min-h-[650px] bg-[#0a0c10]/45 backdrop-blur-md border border-white/[0.09] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
    >
      {/* Top card header */}
      <div className="flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <p className="text-[11px] font-mono text-[#777D85] tabular-nums tracking-wide truncate">
            730 × 1 796 × 170 mm · 3 × 615 mm · 216 W
          </p>
          <h2 className="text-base font-semibold text-[#F4F4F4] mt-0.5 font-[family-name:var(--font-display)] truncate">
            Architecture Caisson Holographique
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0" role="tablist" aria-label="Mode de fiche technique">
          <a
            href="#specs"
            onClick={(e) => {
              onSelectTab('details');
              const target = document.getElementById('specs');
              if (target) {
                e.preventDefault();
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                window.history.replaceState(null, '', '#specs');
              }
            }}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              technicalTab === 'details'
                ? 'border-[var(--accent,#FF9900)] bg-[rgba(var(--accent-rgb,255,153,0),0.12)] text-[var(--accent,#FF9900)]'
                : 'border-white/10 bg-[#151719] text-[#9ca3af] hover:text-[#F4F4F4]'
            }`}
          >
            Détails
          </a>
          <button
            type="button"
            role="tab"
            aria-selected={technicalTab === 'exploded'}
            onClick={() => onSelectTab('exploded')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              technicalTab === 'exploded'
                ? 'border-[var(--accent,#FF9900)] bg-[rgba(var(--accent-rgb,255,153,0),0.12)] text-[var(--accent,#FF9900)]'
                : 'border-white/10 bg-[#151719] text-[#9ca3af] hover:text-[#F4F4F4]'
            }`}
          >
            Vue éclatée 3D
          </button>
        </div>
      </div>

      {/* Interactive Technical SVG Diagram */}
      <div className="shrink-0">
        <TechnicalDiagramSvg
          modelId={modelId}
          operationalState={operationalState}
          isPaused={isPaused}
          explodedPercent={explodedAmount}
          toggledFans={toggledFans}
          inspectedSubsystem={inspectedSubsystem}
          ledRimEnabled={ledRimEnabled}
          onToggleFanModule={onToggleFanModule}
          onInspectSyncBox={() =>
            onInspectSubsystem(inspectedSubsystem === 'SN-SYNC' ? null : 'SN-SYNC')
          }
        />
      </div>

      {/* Exploded view slider strip when Vue éclatée 3D is active */}
      {technicalTab === 'exploded' && (
        <div className="shrink-0 bg-[#12151a] border border-white/[0.07] rounded-lg px-3 py-2 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="exploded-slider" className="font-medium text-[#F4F4F4]">
              Séparation des sous-ensembles 3D
            </label>
            <span className="font-mono text-[var(--accent,#FF9900)] tabular-nums">{explodedAmount}%</span>
          </div>
          <input
            id="exploded-slider"
            type="range"
            min={0}
            max={100}
            value={explodedAmount}
            onChange={(e) => onChangeExplodedAmount(Number(e.target.value))}
            className="pixia-slider w-full"
          />
        </div>
      )}

      {/* Accordions (01. - 04.) — sans barre de défilement */}
      <div className="divide-y divide-white/[0.06]">
        {TECHNICAL_SPEC_ITEMS.map((item) => {
          const isOpen = expandedAccordion === item.focusId;
          const isActive =
            isOpen ||
            inspectedSubsystem === item.focusId ||
            (item.focusId === '04' && inspectedSubsystem === 'SN-SYNC');

          return (
            <div
              key={item.index}
              className={`py-2 px-2 rounded-md transition-colors ${
                isActive ? 'bg-[rgba(var(--accent-rgb,255,153,0),0.07)] border border-[rgba(var(--accent-rgb,255,153,0),0.30)]' : 'border border-transparent'
              }`}
            >
              <button
                type="button"
                onClick={() => handleAccordionClick(item.focusId)}
                aria-expanded={isOpen}
                className="w-full text-left group cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span
                      className={`text-xs font-mono shrink-0 tabular-nums transition-colors ${
                        isActive ? 'text-[var(--accent,#FF9900)]' : 'text-[#777D85] group-hover:text-[#d1d5db]'
                      }`}
                    >
                      {item.index}
                    </span>
                    <h3
                      className={`text-[13px] font-semibold truncate transition-colors ${
                        isActive ? 'text-[var(--accent,#FF9900)]' : 'text-[#F4F4F4]'
                      }`}
                    >
                      {item.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-xs font-mono tabular-nums transition-colors ${
                        isActive ? 'text-[var(--accent,#FF9900)]' : 'text-[#d1d5db]'
                      }`}
                    >
                      {item.rightMetric}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#777D85] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[var(--accent,#FF9900)]' : ''
                      }`}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[#9ca3af] mt-0.5 pl-6 leading-snug truncate">
                  {item.summary}
                </p>
              </button>

              {isOpen && (
                <ul className="mt-2 pl-6 space-y-1 text-[11px] text-[#cbd5e1] leading-snug border-t border-white/[0.06] pt-1.5">
                  {item.details.map((line) => (
                    <li key={line} className="flex items-start gap-1.5">
                      <span className="text-[var(--accent,#FF9900)] mt-0.5" aria-hidden="true">•</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
