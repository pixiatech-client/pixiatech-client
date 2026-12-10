'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

export type CmsViewportMode = 'desktop' | 'tablet' | 'mobile';

/**
 * Largeurs de référence configurables (en pixels) pour la prévisualisation
 * responsive du CMS. `null` signifie pleine largeur disponible (Desktop).
 */
export const CMS_VIEWPORT_WIDTHS: Record<CmsViewportMode, number | null> = {
  desktop: null,
  tablet: 768,
  mobile: 390,
};

export const CMS_VIEWPORT_LABELS: Record<CmsViewportMode, string> = {
  desktop: 'Desktop',
  tablet: 'Tablette',
  mobile: 'Mobile',
};

const STORAGE_KEY = 'pixiatech-cms-viewport-mode';

type Listener = () => void;

function readInitialMode(): CmsViewportMode {
  if (typeof window === 'undefined') return 'desktop';
  try {
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    if (saved === 'desktop' || saved === 'tablet' || saved === 'mobile') {
      return saved;
    }
  } catch {
    // Ignore storage errors (private mode / sandbox)
  }
  return 'desktop';
}

function createViewportStore() {
  let value: CmsViewportMode = 'desktop';
  let hydrated = false;
  const listeners = new Set<Listener>();

  const ensureHydrated = () => {
    if (hydrated || typeof window === 'undefined') return;
    hydrated = true;
    value = readInitialMode();
  };

  return {
    get: (): CmsViewportMode => {
      ensureHydrated();
      return value;
    },
    set: (next: CmsViewportMode) => {
      ensureHydrated();
      if (next === value) return;
      value = next;
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Ignore storage errors
        }
      }
      listeners.forEach((l) => l());
    },
    subscribe: (listener: Listener) => {
      ensureHydrated();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const viewportModeStore = createViewportStore();

export function useCmsViewportMode(): [CmsViewportMode, (mode: CmsViewportMode) => void] {
  const mode = useSyncExternalStore(
    viewportModeStore.subscribe,
    viewportModeStore.get,
    () => 'desktop' as CmsViewportMode
  );
  return [mode, viewportModeStore.set];
}

/**
 * Détecte si la page est actuellement rendue dans l'iframe de prévisualisation
 * responsive du CMS (même origine).
 */
export function isInsideCmsPreviewIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return false;
  }
}

/**
 * Détecte le breakpoint réel du viewport courant (utile pour les visiteurs
 * publics afin d'appliquer les réglages Tablet / Mobile enregistrés).
 */
export function getWindowViewportMode(): CmsViewportMode {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w <= 767) return 'mobile';
  if (w <= 1023) return 'tablet';
  return 'desktop';
}

/**
 * Hook retournant le mode responsive effectif pour le rendu des styles :
 * - En mode éditeur (ou iframe), suit le sélecteur CMS (`desktop` / `tablet` / `mobile`).
 * - Pour les visiteurs publics, suit la largeur réelle de la fenêtre.
 */
export function useEffectiveViewportMode(isAdmin: boolean): CmsViewportMode {
  const [cmsMode] = useCmsViewportMode();
  const [windowMode, setWindowMode] = useState<CmsViewportMode>('desktop');

  useEffect(() => {
    if (isAdmin) return;
    const update = () => setWindowMode(getWindowViewportMode());
    update();
    window.addEventListener('resize', update, { passive: true });
    return () => window.removeEventListener('resize', update);
  }, [isAdmin]);

  return isAdmin ? cmsMode : windowMode;
}

/**
 * Propriétés de style de section gérées indépendamment par appareil
 * (Desktop, Tablette, Mobile).
 */
export const RESPONSIVE_SECTION_STYLE_KEYS = new Set<string>([
  'paddingTop',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'marginTop',
  'marginBottom',
  'minHeight',
  'height',
  'width',
  'maxWidth',
  'titleFontSize',
  'bgColor',
  'textColor',
  'bgImage',
  'bgParallax',
  'overlayOpacity',
  'overlayColor',
]);

/**
 * Propriétés d'élément qui restent partagées entre tous les appareils
 * (contenu éditorial, liens, médias), par opposition aux styles visuels/layout.
 */
export const SHARED_ELEMENT_CONTENT_KEYS = new Set<string>([
  'text',
  'src',
  'mediaType',
  'alt',
  'href',
  'target',
  'rel',
  'actionType',
  'cloneOf',
]);

export type ResponsiveDeviceBag = {
  tablet?: Record<string, unknown>;
  mobile?: Record<string, unknown>;
};

/**
 * Résout les styles d'une section selon l'appareil actif (cascade Elementor :
 * Desktop -> Tablette -> Mobile). Ne modifie jamais l'objet source.
 */
export function resolveSectionForDevice(
  sectionData: Record<string, unknown> | undefined,
  device: CmsViewportMode
): Record<string, unknown> {
  if (!sectionData) return {};
  if (device === 'desktop') return sectionData;
  const responsive = sectionData._responsive as ResponsiveDeviceBag | undefined;
  if (!responsive) return sectionData;

  if (device === 'tablet') {
    return responsive.tablet ? { ...sectionData, ...responsive.tablet } : sectionData;
  }

  return {
    ...sectionData,
    ...(responsive.tablet || {}),
    ...(responsive.mobile || {}),
  };
}

/**
 * Résout le style d'un élément selon l'appareil actif (cascade Elementor :
 * Desktop -> Tablette -> Mobile).
 */
export function resolveElementStyleForDevice<T extends Record<string, unknown>>(
  rawStyle: T | undefined,
  device: CmsViewportMode
): T {
  if (!rawStyle) return {} as T;
  if (device === 'desktop') return rawStyle;
  const responsive = rawStyle._responsive as ResponsiveDeviceBag | undefined;
  if (!responsive) return rawStyle;

  if (device === 'tablet') {
    return (responsive.tablet ? { ...rawStyle, ...responsive.tablet } : rawStyle) as T;
  }

  return {
    ...rawStyle,
    ...(responsive.tablet || {}),
    ...(responsive.mobile || {}),
  } as T;
}

/**
 * Noms de messages échangés entre la fenêtre parente (AdminTopBar)
 * et l'iframe de prévisualisation responsive.
 */
export const CMS_IFRAME_MSG = {
  READY: 'PIXIA_CMS_IFRAME_READY',
  SYNC_STATE: 'PIXIA_CMS_SYNC_STATE',
  REQUEST_SAVE: 'PIXIA_CMS_REQUEST_SAVE',
  SAVE_STATUS: 'PIXIA_CMS_SAVE_STATUS',
} as const;
