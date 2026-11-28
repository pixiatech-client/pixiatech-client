'use client';

import React from 'react';

/**
 * Contour lumineux animé partagé par les schémas Architecture des modules 3D
 * lorsqu'une zone ou un module (M1–M4 / Z1–Z8) est sélectionné.
 */
export const ZoneContourTrace: React.FC = () => (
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
      stroke="rgba(var(--accent-rgb, 245, 158, 11), 0.35)"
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
      style={{ filter: 'drop-shadow(0 0 3px rgba(var(--accent-rgb, 251, 191, 36), 0.9))' }}
    />
  </svg>
);
