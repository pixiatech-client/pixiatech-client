'use client';

import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Grid2x2,
  MapPin,
  Maximize2,
  Monitor,
  SlidersHorizontal,
  Sun,
  Truck,
  X,
  Zap,
  Eye,
  Package,
  Hash,
  Ruler,
  type LucideIcon,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import type {Estimation, LedScreenShape, ProductLine} from '@/lib/estimation-new/types/estimation';
import {computeLedTechnicalSpecs} from '@/lib/estimation-new/utils/ledSpecs';

interface ProductTechSpecsModalProps {
  open: boolean;
  onClose: () => void;
  line: ProductLine | null;
  estimation?: Pick<Estimation, 'mode' | 'rentalPeriod' | 'number'>;
}

type TileTone =
  | 'blue'
  | 'violet'
  | 'pink'
  | 'emerald'
  | 'sky'
  | 'amber'
  | 'indigo'
  | 'slate'
  | 'cyan'
  | 'rose';

const TILE_TONE_CLASSES: Record<TileTone, string> = {
  blue: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
  pink: 'bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-500/15 dark:text-fuchsia-300',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  slate: 'bg-slate-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  cyan: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300',
  rose: 'bg-rose-50 text-rose-500 dark:bg-rose-500/15 dark:text-rose-300',
};

interface SpecTileProps {
  icon: LucideIcon;
  tone: TileTone;
  label: string;
  value: string;
}

function SpecTile({icon: Icon, tone, label, value}: SpecTileProps) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TILE_TONE_CLASSES[tone]}`}
        aria-hidden="true"
      >
        <Icon className="h-[17px] w-[17px]" strokeWidth={1.85} />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.03em] text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p className="mt-0.5 text-[13px] font-bold leading-snug text-slate-900 dark:text-slate-50 tabular-nums whitespace-nowrap">
          {value}
        </p>
      </div>
    </div>
  );
}

/** Visual LED screen preview reacting to Plat, Incurvé or 360° shape with width/height rulers. */
function LedScreenPreview({
  shape,
  widthM,
  heightM,
  cols,
  rows,
}: {
  shape: LedScreenShape;
  widthM: number;
  heightM: number;
  cols: number;
  rows: number;
}) {
  const gradId = `led-art-${shape}`;
  const dotId = `led-dots-${shape}`;
  const clipId = `led-clip-${shape}`;
  const gridId = `led-grid-${shape}`;

  // Aspect clamp so tall or ultra-wide screens always read comfortably
  const ratio = Math.max(0.75, Math.min(2.1, widthM / Math.max(0.1, heightM)));
  const screenW = shape === '360' ? 210 : Math.min(370, Math.round(188 * ratio));
  const screenH = shape === '360' ? 200 : Math.min(220, Math.round(screenW / ratio));

  const screenPath = (() => {
    if (shape === 'incurve') {
      return 'M 18 16 Q 210 38 402 16 L 402 222 Q 210 202 18 222 Z';
    }
    if (shape === '360') {
      return 'M 110 34 A 100 22 0 0 1 310 34 L 310 204 A 100 22 0 0 1 110 204 Z';
    }
    // Slight editorial perspective matching reference
    return 'M 22 14 L 400 26 L 400 214 L 22 226 Z';
  })();

  return (
    <div
      className="relative mx-auto flex w-full max-w-[560px] flex-col items-center justify-center py-2"
      data-testid="led-screen-preview"
      data-shape={shape}
    >
      <div className="flex items-center justify-center gap-3 w-full">
        {/* Vertical Hauteur (m) ruler */}
        <div
          className="flex h-[200px] shrink-0 flex-col items-center justify-between gap-2 select-none"
          aria-hidden="true"
        >
          <span className="h-9 w-[2px] rounded-full bg-blue-500/90" />
          <div className="[writing-mode:vertical-rl] rotate-180 flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap">
            <span className="font-semibold text-slate-900 dark:text-slate-100">Hauteur (m)</span>
            <span className="font-semibold text-blue-500 tabular-nums">{heightM.toFixed(2)} m</span>
          </div>
          <span className="h-9 w-[2px] rounded-full bg-blue-500/90" />
        </div>

        {/* SVG LED screen artwork */}
        <div
          className="relative flex items-center justify-center"
          style={{width: `${Math.max(250, Math.min(430, screenW + 50))}px`, maxWidth: '100%'}}
        >
          <svg
            viewBox="0 0 420 240"
            className="w-full h-auto overflow-visible drop-shadow-[0_18px_36px_rgba(88,80,236,0.22)] dark:drop-shadow-[0_20px_42px_rgba(56,189,248,0.18)]"
            role="img"
            aria-label={`Aperçu écran LED ${shape === '360' ? '360°' : shape === 'incurve' ? 'incurvé' : 'plat'} ${widthM.toFixed(2)} m × ${heightM.toFixed(2)} m`}
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f6b692" />
                <stop offset="32%" stopColor="#c084fc" />
                <stop offset="68%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#3730a3" />
              </linearGradient>
              <linearGradient id={`${gradId}-wave1`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0ea5e9" />
                <stop offset="55%" stopColor="#3b82f6" />
                <stop offset="100%" stopColor="#6d28d9" />
              </linearGradient>
              <linearGradient id={`${gradId}-wave2`} x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.65" />
                <stop offset="45%" stopColor="#ec4899" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.7" />
              </linearGradient>
              <pattern id={dotId} width="5" height="5" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.05" fill="rgba(255,255,255,0.22)" />
                <circle cx="4.5" cy="4.5" r="0.6" fill="rgba(15,23,42,0.16)" />
              </pattern>
              <pattern
                id={gridId}
                width={Math.max(18, Math.round(380 / Math.max(1, Math.min(cols, 16))))}
                height={Math.max(18, Math.round(200 / Math.max(1, Math.min(rows, 10))))}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 100 0 L 0 0 0 100"
                  fill="none"
                  stroke="rgba(15,23,42,0.12)"
                  strokeWidth="0.6"
                />
              </pattern>
              <clipPath id={clipId}>
                <path d={screenPath} />
              </clipPath>
            </defs>

            {/* Screen body */}
            <g clipPath={`url(#${clipId})`}>
              <rect x="0" y="0" width="420" height="240" fill={`url(#${gradId})`} />
              <path
                d="M -10 112 Q 85 52 170 128 T 430 92 L 430 245 L -10 245 Z"
                fill={`url(#${gradId}-wave1)`}
                opacity="0.92"
              />
              <path
                d="M -10 42 Q 110 15 190 98 T 430 58 L 430 165 Q 250 112 110 142 T -10 122 Z"
                fill={`url(#${gradId}-wave2)`}
              />
              <path
                d="M -10 185 Q 150 145 270 188 T 430 148 L 430 245 L -10 245 Z"
                fill="#4c1d95"
                opacity="0.5"
              />
              {shape === '360' && (
                <>
                  <rect
                    x="110"
                    y="10"
                    width="34"
                    height="220"
                    fill="rgba(15,23,42,0.28)"
                  />
                  <rect
                    x="276"
                    y="10"
                    width="34"
                    height="220"
                    fill="rgba(15,23,42,0.28)"
                  />
                  <ellipse
                    cx="210"
                    cy="34"
                    rx="100"
                    ry="20"
                    fill="rgba(255,255,255,0.22)"
                    stroke="rgba(255,255,255,0.5)"
                    strokeWidth="1.2"
                  />
                </>
              )}
              {shape === 'incurve' && (
                <path
                  d="M 18 16 Q 210 38 402 16 L 402 222 Q 210 202 18 222 Z"
                  fill="none"
                  stroke="rgba(255,255,255,0.26)"
                  strokeWidth="8"
                />
              )}
              <rect x="0" y="0" width="420" height="240" fill={`url(#${dotId})`} />
              <rect x="0" y="0" width="420" height="240" fill={`url(#${gridId})`} />
            </g>

            {/* Thin crisp frame stroke */}
            <path
              d={screenPath}
              fill="none"
              stroke="rgba(30,27,75,0.68)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {shape === '360' && (
              <ellipse
                cx="210"
                cy="34"
                rx="100"
                ry="22"
                fill="none"
                stroke="rgba(30,27,75,0.65)"
                strokeWidth="1.8"
              />
            )}
          </svg>
          <span
            className="sr-only"
          >
            Grille {cols} × {rows} dalles
          </span>
          <span
            className="pointer-events-none hidden"
            aria-hidden="true"
            data-height-cm={screenH}
          />
        </div>
      </div>

      {/* Horizontal Largeur (m) ruler */}
      <div
        className="mt-1.5 flex w-full max-w-[390px] items-center justify-between gap-2.5 px-4 select-none"
        aria-hidden="true"
      >
        <span className="h-[2px] flex-1 rounded-full bg-blue-500/90" />
        <div className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Largeur (m)</span>
          <span className="font-semibold text-blue-500 tabular-nums">{widthM.toFixed(2)} m</span>
        </div>
        <span className="h-[2px] flex-1 rounded-full bg-blue-500/90" />
      </div>
    </div>
  );
}

export function ProductTechSpecsModal({
  open,
  onClose,
  line,
  estimation,
}: ProductTechSpecsModalProps) {
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (!open) return;
    setExpanded(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open || !line) return null;

  const specs = computeLedTechnicalSpecs(line, estimation);

  return createPortal(
    <div
      data-surface="amber"
      className="estimation-new-root dark no-print fixed inset-0 z-[130] flex items-center justify-center p-4 text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-label={`Détails techniques — ${line.name || line.reference}`}
      data-testid="product-tech-specs-modal"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[3px] dark:bg-black/75"
      />
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-[860px] flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-[#f8fafc] shadow-2xl dark:border-white/10 dark:bg-[#11131a]">
        {/* Top bar */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200/70 bg-white/80 px-6 py-4 backdrop-blur dark:border-white/10 dark:bg-[#161923]/90">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-slate-900 dark:text-slate-50">
              {line.name || line.reference}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
              <span className="font-mono">{line.reference}</span>
              {estimation?.number && (
                <>
                  <span>·</span>
                  <span className="font-mono">{estimation.number}</span>
                </>
              )}
              <span>·</span>
              <span>{specs.projectTypeLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche technique"
            title="Fermer"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 sm:px-8 sm:py-6">
          {specs.isDalle ? (
            <>
              <LedScreenPreview
                shape={specs.shape}
                widthM={specs.widthM}
                heightM={specs.heightM}
                cols={specs.cols}
                rows={specs.rows}
              />

              <div className="mt-4">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.09em] text-slate-400 dark:text-slate-500">
                  Détails techniques
                </p>

                <div className="rounded-[24px] border border-slate-200/70 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-[#171a24] dark:shadow-none sm:p-6">
                  {/* Primary 3-column metrics grid */}
                  <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-3">
                    <SpecTile
                      icon={Maximize2}
                      tone="blue"
                      label="Surface totale :"
                      value={`${specs.surfaceM2.toFixed(2)} m²`}
                    />
                    <SpecTile
                      icon={Monitor}
                      tone="violet"
                      label="Résolution :"
                      value={specs.resolutionLabel}
                    />
                    <SpecTile
                      icon={Cpu}
                      tone="pink"
                      label="Nombre de modules LED :"
                      value={`${specs.moduleCount}`}
                    />
                    <SpecTile
                      icon={Zap}
                      tone="emerald"
                      label="Puissance maximale :"
                      value={`${specs.maxPowerKw.toFixed(1)} kW`}
                    />
                    <SpecTile
                      icon={Zap}
                      tone="sky"
                      label="Puissance moyenne :"
                      value={`${specs.avgPowerKw.toFixed(1)} kW`}
                    />
                    <SpecTile
                      icon={Zap}
                      tone="amber"
                      label="Disjoncteur recommandé :"
                      value={specs.breakerLabel}
                    />
                    <SpecTile
                      icon={Monitor}
                      tone="indigo"
                      label={specs.shapeLabel}
                      value={specs.dimensionsCompactLabel}
                    />
                    <SpecTile
                      icon={SlidersHorizontal}
                      tone="slate"
                      label="Inclinaison G/D"
                      value={specs.curveAngleLabel}
                    />
                  </div>

                  {/* Amber-bordered toggle matching reference */}
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    aria-expanded={expanded}
                    className="mt-5 flex w-full items-center justify-between rounded-xl border-[1.5px] border-amber-400 bg-white px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600 transition-colors hover:bg-amber-50/60 dark:border-amber-400/80 dark:bg-transparent dark:text-slate-200 dark:hover:bg-amber-500/10"
                  >
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300" aria-hidden="true" />
                      {expanded ? 'Moins de détails' : 'Plus de détails'}
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-500 dark:text-slate-300" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-500 dark:text-slate-300" aria-hidden="true" />
                    )}
                  </button>

                  {/* Expanded secondary 3-column metrics grid */}
                  {expanded && (
                    <div className="mt-5 grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-3">
                      <SpecTile
                        icon={Truck}
                        tone="amber"
                        label="Type de projet :"
                        value={specs.projectTypeLabel}
                      />
                      <SpecTile
                        icon={Sun}
                        tone="cyan"
                        label="Environnement :"
                        value={specs.environment}
                      />
                      <SpecTile
                        icon={Eye}
                        tone="sky"
                        label="Distance de visionnage :"
                        value={specs.viewingDistanceLabel}
                      />
                      <SpecTile
                        icon={Grid2x2}
                        tone="rose"
                        label="Pixel pitch :"
                        value={specs.pixelPitchLabel}
                      />
                      {specs.isRental ? (
                        <>
                          <SpecTile
                            icon={Calendar}
                            tone="violet"
                            label="Période de location :"
                            value={specs.rentalPeriodLabel}
                          />
                          <SpecTile
                            icon={Clock}
                            tone="indigo"
                            label="Horaires :"
                            value={specs.rentalHoursLabel}
                          />
                        </>
                      ) : (
                        <>
                          <SpecTile
                            icon={Hash}
                            tone="violet"
                            label="Référence :"
                            value={line.reference || '—'}
                          />
                          <SpecTile
                            icon={Ruler}
                            tone="indigo"
                            label="Dimensions module :"
                            value={specs.moduleDimensionsLabel}
                          />
                        </>
                      )}
                    </div>
                  )}

                  {specs.isRental && specs.eventLocation && expanded && (
                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2 text-[11.5px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
                      <span className="font-medium">Lieu de l’événement :</span>
                      <span className="truncate">{specs.eventLocation}</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-slate-400 dark:text-slate-500">
                Détails techniques
              </p>
              <div className="rounded-[24px] border border-slate-200/70 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-[#171a24] dark:shadow-none sm:p-6">
                <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                  <SpecTile icon={Hash} tone="violet" label="Référence :" value={line.reference || '—'} />
                  <SpecTile icon={Package} tone="blue" label="Quantité :" value={`${line.quantity}`} />
                  <SpecTile icon={Truck} tone="amber" label="Type de projet :" value={specs.projectTypeLabel} />
                  {specs.isRental && (
                    <>
                      <SpecTile
                        icon={Calendar}
                        tone="violet"
                        label="Période de location :"
                        value={specs.rentalPeriodLabel}
                      />
                      <SpecTile
                        icon={Clock}
                        tone="indigo"
                        label="Horaires :"
                        value={specs.rentalHoursLabel}
                      />
                    </>
                  )}
                </div>
                {line.specs && (
                  <div className="mt-4 rounded-xl border border-slate-200/70 bg-slate-50/80 px-4 py-3 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                    <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-400">
                      Caractéristiques
                    </p>
                    <p>{line.specs}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
