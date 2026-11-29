'use client';

import React, { useEffect, useState } from 'react';
import { useCms } from '@/lib/site-web/cms-context';
import {
  CMS_VIEWPORT_WIDTHS,
  isInsideCmsPreviewIframe,
  useCmsViewportMode,
} from './responsive-mode';

/**
 * Conteneur de prévisualisation responsive (Tablette / Mobile) inspiré d'Elementor.
 * Rend un véritable <iframe> aux dimensions configurées (768px / 390px) pour
 * déclencher les véritables media queries CSS du site tout en conservant le
 * moteur d'édition CMS pleinement actif à l'intérieur.
 */
export const ResponsivePreviewStage: React.FC = () => {
  const { isAdmin } = useCms();
  const [viewportMode] = useCmsViewportMode();
  const [iframeSrc, setIframeSrc] = useState<string>('');
  const isIframe = isInsideCmsPreviewIframe();
  const isResponsivePreview = isAdmin && !isIframe && viewportMode !== 'desktop';

  useEffect(() => {
    if (!isResponsivePreview) {
      setIframeSrc('');
      return;
    }
    setIframeSrc((prev) => prev || window.location.href);
  }, [isResponsivePreview]);

  if (!isResponsivePreview || !iframeSrc) return null;

  const targetWidth = CMS_VIEWPORT_WIDTHS[viewportMode];

  return (
    <div
      data-cms-ui="true"
      aria-label="Prévisualisation responsive"
      className="fixed left-0 right-0 bottom-0 z-[250] bg-[#0B0B0A] flex justify-center items-stretch overflow-hidden pt-3 px-2 sm:px-6"
      style={{ top: 'var(--admin-bar-h, 36px)' }}
    >
      <div
        className="h-full max-w-full bg-[#080808] border border-b-0 border-[#2B2B28] rounded-t-xl shadow-2xl overflow-hidden transition-[width] duration-200 ease-out"
        style={{ width: targetWidth ? `${targetWidth}px` : '100%' }}
      >
        <iframe
          title={`Prévisualisation ${viewportMode}`}
          src={iframeSrc}
          className="w-full h-full border-0 block bg-[#080808]"
        />
      </div>
    </div>
  );
};
