'use client';

import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { useCms } from '@/lib/site-web/cms-context';
import {
  Image as ImageIcon,
  Film,
  Upload,
  Check,
  X,
  Sparkles,
  Link as LinkIcon,
  Loader2,
  Trash2,
  Play,
  Lock,
  AlertTriangle,
  Layers,
  Sliders,
  Palette,
  ArrowDown,
  ArrowUp,
  ArrowRight,
  ArrowLeft,
  ArrowDownRight,
  Eye,
  Move,
  RotateCcw,
} from 'lucide-react';
import {
  findMediaViewport,
  findSectionKey,
  findViewportMedia,
  getElementLinkKey,
  getRegisteredSections,
  getSectionNode,
  resolveElementKey,
  setSelectedElement,
} from './section-registry';

import { FloatingElementToolbar } from './FloatingElementToolbar';
import {
  applyElementStyle,
  elementTextKey,
  computeOverlayBackground,
  hexToRgba,
  makeElementStyledId,
  type ElementStyle,
  type ImageOverlayConfig,
} from './useCmsElementStyles';
import { normalizeLang } from '@/lib/site-web/cms-i18n';
import { closestExplicitKeyElement, isInsideCmsUi, isMediaElement, isSimpleTextElement } from './section-registry';
import { saveContactField } from './contact-edit';
import { isMediaVideo, looksLikeMediaUrl } from './media-utils';

type MediaKind = 'image' | 'video';

interface ImageEditState {
  element: HTMLElement;
  kind: MediaKind;
  currentSrc: string;
  alt: string;
  /** Mode arrière-plan de section (via SectionBackgroundControl). */
  bgSectionKey?: string;
}

/** Entrée de la bibliothèque d'images réelle (API /api/site-web/media-library). */
interface MediaLibraryItem {
  url: string;
  name: string;
  source: 'static' | 'storage';
  type?: 'image' | 'video';
}

/**
 * Repli hors-ligne : la bibliothèque réelle est fournie par
 * `/api/site-web/media-library` (démo statiques + uploads Firebase). Si l'API
 * est indisponible, on conserve au minimum les images de démonstration
 * historiques pour que le sélecteur reste utilisable.
 */
const FALLBACK_LIBRARY_IMAGES: MediaLibraryItem[] = [
  { name: 'Showreel PixiaTech (Vidéo Démo)', url: '/youtube-video.mp4', source: 'static', type: 'video' },
  { name: 'Cabinet LED WP (Vidéo)', url: '/uploads/products/wp/wp-cabinet.webm', source: 'static', type: 'video' },
  { name: 'Hero 1 — Hall Architectural', url: '/uploads/site/hero-1.jpg', source: 'static' },
  { name: 'Hero 2 — Atrium Immersif', url: '/uploads/site/hero-2.jpg', source: 'static' },
  { name: 'Hero 3 — Mur Courbé Panoramique', url: '/uploads/site/hero-3.jpg', source: 'static' },
  { name: 'Tech — ColdLED', url: '/uploads/site/tech-coldled.jpg', source: 'static' },
  { name: 'Tech — SolidSkin', url: '/uploads/site/tech-solidskin.jpg', source: 'static' },
  { name: 'Tech — ArmorLED', url: '/uploads/site/tech-armorled.jpg', source: 'static' },
  { name: 'Tech — CBSF', url: '/uploads/site/tech-cbsf.jpg', source: 'static' },
  { name: 'Tech — Infinite Colors', url: '/uploads/site/tech-infinite.jpg', source: 'static' },
  { name: 'Marché — Corporate', url: '/uploads/site/market-corporate.jpg', source: 'static' },
  { name: 'Marché — Retail', url: '/uploads/site/market-retail.jpg', source: 'static' },
  { name: 'Marché — DOOH', url: '/uploads/site/market-dooh.jpg', source: 'static' },
  { name: 'Marché — Rental & Events', url: '/uploads/site/market-rental.jpg', source: 'static' },
  { name: 'Marché — XR / VP', url: '/uploads/site/market-xr.jpg', source: 'static' },
  { name: 'Experience Center', url: '/uploads/site/xc-bg.jpg', source: 'static' },
  { name: 'Projet — Auckland Centre', url: '/uploads/projects/university-of-aucklands-hiwa-recreation-and-wellbeing-centre.jpg', source: 'static' },
  { name: 'Projet — Poor Things Stage', url: '/uploads/projects/led-wall-evokes-early-cinema-effects-for-poor-things.jpg', source: 'static' },
];

/** Une valeur texte ressemble-t-elle à une URL d'image (pour le filtre « utilisées ») ? */
function looksLikeImageUrl(value: string): boolean {
  return looksLikeMediaUrl(value);
}

export const VisualInPlaceEditor: React.FC = () => {
  const {
    isEditing,
    isAdmin,
    currentLang,
    pages,
    currentPageData,
    uploadMedia,
    updateSectionField,
    updateElementStyle,
    saveCurrentPage,
    setSelectedBlockId,
  } = useCms();

  // State pour la modal d'édition d'image
  const [activeImageTarget, setActiveImageTarget] = useState<ImageEditState | null>(null);
  const [newImageSrc, setNewImageSrc] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'pending' | 'error' } | null>(null);

  // Configuration de l'overlay personnalisable (Fonctionnalité 1)
  const [overlayConfig, setOverlayConfig] = useState<ImageOverlayConfig>({
    enabled: false,
    color: '#000000',
    opacity: 45,
    gradientEnabled: false,
    gradientStartColor: '#000000',
    gradientStartOpacity: 45,
    gradientEndColor: '#000000',
    gradientEndOpacity: 85,
    gradientDirection: 'to bottom',
  });

  // Bibliothèque d'images réelle (démo statiques + uploads Firebase), chargée
  // depuis /api/site-web/media-library, avec recherche + filtre « utilisées ».
  const [libraryItems, setLibraryItems] = useState<MediaLibraryItem[] | null>(null);
  const [libraryLoading, setLibraryLoading] = useState<boolean>(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryQuery, setLibraryQuery] = useState<string>('');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'image' | 'video' | 'used'>('all');

  // Sélection multiple par rectangle (lasso) + déplacement de groupe
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [groupItems, setGroupItems] = useState<
    { el: HTMLElement; sectionKey: string; elementKey: string; baseOffsetX: number; baseOffsetY: number }[]
  >([]);
  const [groupBox, setGroupBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const currentPageDataRef = useRef(currentPageData);
  currentPageDataRef.current = currentPageData;

  // Éléments de survol pour l'inspection
  const hoveredElementRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, tone: 'ok' | 'pending' | 'error' = 'ok') => {
    setToast({ message: msg, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), tone === 'error' ? 6000 : 3500);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  /**
   * Persistance réelle : on n'affiche « sauvegardé » qu'après le retour positif
   * de l'API. Avant cette correction, seul l'état React + localStorage étaient
   * modifiés, d'où un message « sauvegardé » mensonger.
   */
  const persist = useCallback(
    async (label: string) => {
      showToast(`Sauvegarde de « ${label} »…`, 'pending');
      const ok = await saveCurrentPage();
      showToast(
        ok ? `✓ ${label} — sauvegardé` : `✕ ${label} — échec de la sauvegarde (serveur)`,
        ok ? 'ok' : 'error'
      );
      return ok;
    },
    [saveCurrentPage, showToast]
  );

  const openImageModalForElement = useCallback((el: HTMLElement) => {
    const kind: MediaKind = el.tagName === 'VIDEO' ? 'video' : 'image';
    const sectionKey = findSectionKey(el);
    const sectionRoot = sectionKey ? getSectionNode(sectionKey) : null;
    const elementKey = sectionKey ? resolveElementKey(el, sectionRoot) : '';
    const sectionData = sectionKey ? ((currentPageData?.sections?.[sectionKey] as Record<string, unknown>) || {}) : {};
    const bag = (sectionData?._elements as Record<string, ElementStyle>) || {};
    const existingStyle = bag[elementKey] || {};
    const existingOverlay = existingStyle.overlay;

    if (existingOverlay) {
      setOverlayConfig({
        enabled: Boolean(existingOverlay.enabled),
        color: existingOverlay.color || '#000000',
        opacity: existingOverlay.opacity ?? 45,
        gradientEnabled: Boolean(existingOverlay.gradientEnabled),
        gradientStartColor: existingOverlay.gradientStartColor || '#000000',
        gradientStartOpacity: existingOverlay.gradientStartOpacity ?? 45,
        gradientEndColor: existingOverlay.gradientEndColor || '#000000',
        gradientEndOpacity: existingOverlay.gradientEndOpacity ?? 85,
        gradientDirection: existingOverlay.gradientDirection || 'to bottom',
      });
    } else {
      setOverlayConfig({
        enabled: false,
        color: '#000000',
        opacity: 45,
        gradientEnabled: false,
        gradientStartColor: '#000000',
        gradientStartOpacity: 45,
        gradientEndColor: '#000000',
        gradientEndOpacity: 85,
        gradientDirection: 'to bottom',
      });
    }

    setActiveImageTarget({
      element: el,
      kind,
      currentSrc: el.getAttribute('src') || '',
      alt: (el as HTMLImageElement).alt || '',
    });
    setNewImageSrc(el.getAttribute('src') || '');
  }, [currentPageData]);

  // Écoute le bouton « Remplacer l'arrière-plan » du panneau SectionBackgroundControl
  useEffect(() => {
    if (!isEditing) return;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sectionKey?: string }>).detail;
      const sectionKey = detail?.sectionKey;
      if (!sectionKey) return;

      const secNode = getSectionNode(sectionKey);
      if (sectionKey === 'hero' && secNode) {
        const mediaEls = Array.from(
          secNode.querySelectorAll<HTMLElement>('img[data-image-key], video[data-image-key]')
        );
        const activeSlideEl =
          mediaEls.find((el) => {
            const p = el.parentElement;
            return p && (p.style.opacity === '1' || p.style.pointerEvents === 'auto');
          }) || mediaEls[0];
        if (activeSlideEl) {
          openImageModalForElement(activeSlideEl);
          return;
        }
      }

      const secData = (currentPageData?.sections?.[sectionKey] as Record<string, unknown> | undefined) || {};
      const layout = (secData.layout as Record<string, unknown> | undefined) || {};
      const existingBg = String(secData.bgImage ?? layout.bgImage ?? '');
      setOverlayConfig({
        enabled: false,
        color: '#000000',
        opacity: 45,
        gradientEnabled: false,
        gradientStartColor: '#000000',
        gradientStartOpacity: 45,
        gradientEndColor: '#000000',
        gradientEndOpacity: 85,
        gradientDirection: 'to bottom',
      });
      setActiveImageTarget({
        element: secNode || document.body,
        kind: isMediaVideo(existingBg) ? 'video' : 'image',
        currentSrc: existingBg,
        alt: sectionKey,
        bgSectionKey: sectionKey,
      });
      setNewImageSrc(existingBg);
    };
    window.addEventListener('pixia-open-bg-media-modal', handler);
    return () => window.removeEventListener('pixia-open-bg-media-modal', handler);
  }, [isEditing, currentPageData, openImageModalForElement]);

  // Charge la bibliothèque réelle depuis l'API admin (lecture seule). En cas
  // d'échec, on retombe sur les images de démonstration historiques.
  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true);
    setLibraryError(null);
    try {
      const res = await fetch('/api/site-web/media-library', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { success?: boolean; items?: MediaLibraryItem[] };
      if (data?.success && Array.isArray(data.items)) {
        setLibraryItems(data.items);
      } else {
        throw new Error('Réponse invalide');
      }
    } catch (err) {
      setLibraryItems(FALLBACK_LIBRARY_IMAGES);
      setLibraryError((err as Error).message || 'Bibliothèque indisponible');
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  // Recharge la bibliothèque à chaque ouverture de la modal (une nouvelle image
  // importée depuis l'admin doit apparaître sans recharger la page).
  useEffect(() => {
    if (activeImageTarget) void loadLibrary();
  }, [activeImageTarget, loadLibrary]);

  // Suppression de média
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [confirmDeleteModal, setConfirmDeleteModal] = useState<{ url: string; name: string } | null>(null);

  // Ensemble normalisé des URLs de médias déjà utilisées dans les pages CMS (images & vidéos)
  const usedMediaUrls = useMemo(() => {
    const rawSet = new Set<string>();
    const normSet = new Set<string>();

    const normalizeUrl = (u: string) => u.split('?')[0].split('#')[0].trim().toLowerCase();

    const visit = (value: unknown): void => {
      if (typeof value === 'string') {
        if (looksLikeImageUrl(value)) {
          rawSet.add(value);
          normSet.add(normalizeUrl(value));
        }
        return;
      }
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      if (value && typeof value === 'object') {
        Object.values(value as Record<string, unknown>).forEach(visit);
      }
    };
    visit(pages);
    return { rawSet, normSet };
  }, [pages]);

  const isMediaUsed = useCallback((url: string): boolean => {
    if (!url) return false;
    if (usedMediaUrls.rawSet.has(url)) return true;
    const norm = url.split('?')[0].split('#')[0].trim().toLowerCase();
    return usedMediaUrls.normSet.has(norm);
  }, [usedMediaUrls]);

  // Liste affichée : recherche par nom/URL + filtre strict « TOUS / IMAGES / VIDÉOS / UTILISÉS ».
  const filteredLibrary = useMemo(() => {
    const items = libraryItems || [];
    const q = libraryQuery.trim().toLowerCase();
    return items.filter((item) => {
      const isVid = isMediaVideo(item.url) || item.type === 'video';
      if (libraryFilter === 'video' && !isVid) return false;
      if (libraryFilter === 'image' && isVid) return false;
      if (libraryFilter === 'used' && !isMediaUsed(item.url)) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.url.toLowerCase().includes(q);
    });
  }, [libraryItems, libraryQuery, libraryFilter, isMediaUsed]);

  const handleDeleteMedia = async (url: string) => {
    if (isMediaUsed(url)) {
      showToast('Ce média est actuellement utilisé sur le site et ne peut pas être supprimé.', 'error');
      return;
    }
    setDeletingUrl(url);
    try {
      const res = await fetch('/api/site-web/media-library', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de la suppression');
      }
      showToast('Média supprimé avec succès');
      setConfirmDeleteModal(null);
      if (newImageSrc === url) {
        setNewImageSrc('');
      }
      await loadLibrary();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Échec de la suppression', 'error');
    } finally {
      setDeletingUrl(null);
    }
  };

  useEffect(() => {
    if (!isEditing || !isAdmin) {
      document.body.classList.remove('cms-editing');
      (window as unknown as Record<string, unknown>).__CMS_IS_EDITING__ = false;
      return;
    }

    document.body.classList.add('cms-editing');
    (window as unknown as Record<string, unknown>).__CMS_IS_EDITING__ = true;

    // La clé de section vient du registre alimenté par EditableWrapper,
    // ou détection sémantique header / footer / data-cms-section, ou fallback page 'main'.
    const getSectionKey = (el: HTMLElement): string | null => {
      const registered = findSectionKey(el);
      if (registered) return registered;
      if (el.closest('header, nav, #site-header')) return 'header';
      if (el.closest('footer, #site-footer')) return 'footer';
      return 'main';
    };

    // Style injecté pour le mode inspecteur
    const styleEl = document.createElement('style');
    styleEl.id = 'pixia-visual-editor-styles';
    styleEl.innerHTML = `
      .pixia-editable-text-hover {
        outline: 2px dashed var(--ui-accent, #C3F910) !important;
        outline-offset: 3px !important;
        cursor: text !important;
      }
      .pixia-el-selected {
        outline: 2px solid var(--ui-accent, #C3F910) !important;
        outline-offset: 3px !important;
        /* Forcer la visibilité du texte : désactive tout gradient "clip" qui rendrait le texte transparent */
        -webkit-text-fill-color: currentColor !important;
        background-clip: unset !important;
        -webkit-background-clip: unset !important;
        background-image: none !important;
        color: inherit !important;
      }
      .pixia-el-selected:not([data-cms-preview-state="hover"]):not([data-cms-preview-state="active"]) {
        box-shadow: 0 0 0 4px rgba(var(--ui-accent-rgb), 0.15) !important;
      }
      /* Média sélectionné : ORANGE. Le cadre extérieur reste CYAN (voir ci-dessous). */
      .pixia-el-selected.pixia-el-media {
        outline-color: #FF9900 !important;
        box-shadow: 0 0 0 4px rgba(255, 153, 0, 0.2) !important;
      }
      .pixia-el-selected.pixia-el-anchor {
        cursor: pointer !important;
      }
      .pixia-editable-img-hover {
        outline: 3px dashed #FF9900 !important;
        outline-offset: 3px !important;
        cursor: pointer !important;
        filter: brightness(1.08) !important;
      }
      /* Viewport (cadre extérieur) : CYAN, distinct de l'image à tous les niveaux. */
      .pixia-cms-viewport-hover {
        outline: 2px dashed #00E5FF !important;
        outline-offset: 2px !important;
        cursor: pointer !important;
      }
      .pixia-cms-viewport-selected {
        outline: 2px solid #00E5FF !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 0 4px rgba(0, 229, 255, 0.16) !important;
        cursor: pointer !important;
      }
      [contenteditable="true"] {
        -webkit-text-fill-color: currentColor !important;
        background-clip: unset !important;
        -webkit-background-clip: unset !important;
        background-image: none !important;
        color: inherit !important;
      }
      [contenteditable="true"]:focus {
        outline: 2px solid var(--ui-accent, #C3F910) !important;
        outline-offset: 3px !important;
        background-color: rgba(var(--ui-accent-rgb), 0.08) !important;
        box-shadow: 0 0 15px rgba(var(--ui-accent-rgb), 0.3) !important;
        -webkit-text-fill-color: currentColor !important;
        background-clip: unset !important;
        -webkit-background-clip: unset !important;
        background-image: none !important;
      }
      /* En mode édition CMS : tous les éléments de contenu data-reveal doivent être visibles et éditables immédiatement */
      #pixia-web [data-reveal="true"]:not([data-cms-offset]) {
        opacity: 1 !important;
        transform: none !important;
      }
      #pixia-web [data-reveal="true"][data-cms-offset] {
        opacity: 1 !important;
      }
      /* Mode édition CMS : déverrouiller tous les conteneurs et textes du footer pour inspection et édition */
      body.cms-editing #site-footer,
      body.cms-editing #site-footer .wrap,
      body.cms-editing #site-footer .foot-grid,
      body.cms-editing #site-footer [data-element-key],
      body.cms-editing #site-footer div,
      body.cms-editing #site-footer span,
      body.cms-editing #site-footer a,
      body.cms-editing #site-footer button {
        pointer-events: auto !important;
      }
    `;
    document.head.appendChild(styleEl);

    // Helper: Identifier si l'élément fait partie de l'interface d'administration
    // (Supporte HTMLElement et SVGElement : <svg>, <path>, boutons, inputs, etc.)
    const isCmsTarget = (el: Element | EventTarget | null | undefined): boolean => {
      if (!el || !(el instanceof Element)) return false;
      return isInsideCmsUi(el);
    };

    type PickedTarget = {
      el: HTMLElement;
      sectionKey: string;
      media: boolean;
      /** 'viewport' = cadre extérieur clippé, 'element' = image / texte historique. */
      level: 'viewport' | 'element';
      viewportEl?: HTMLElement;
      imageEl?: HTMLElement;
    };

    // Mise en cache locale : findMediaViewport() lit getComputedStyle, inutile de
    // le refaire à chaque mousemove sur la même image ou le même conteneur.
    const mediaViewportCache = new WeakMap<HTMLElement, HTMLElement | null>();
    const containerMediaCache = new WeakMap<HTMLElement, HTMLElement | null>();
    const viewportForMedia = (media: HTMLElement, root: HTMLElement | null): HTMLElement | null => {
      if (mediaViewportCache.has(media)) return mediaViewportCache.get(media) ?? null;
      const vp = findMediaViewport(media, root);
      mediaViewportCache.set(media, vp);
      return vp;
    };
    const mediaForContainer = (container: HTMLElement, root: HTMLElement | null): HTMLElement | null => {
      if (containerMediaCache.has(container)) return containerMediaCache.get(container) ?? null;
      const media = findViewportMedia(container, root);
      containerMediaCache.set(container, media);
      return media;
    };

    /**
     * Cible réellement sous le curseur, indépendamment des overlays
     * `pointer-events:none` (textes posés sur les visuels) et de la liste
     * blanche de balises (les `<div>/<td>…` étaient invisibles pour l'éditeur).
     * `document.elementsFromPoint` renvoie TOUS les éléments au point — y
     * compris ceux en `pointer-events:none` — dans l'ordre de peinture : on
     * prend le premier porteur de texte (ou média) appartenant à une section CMS.
     */
    const pickAtPoint = (x: number, y: number): PickedTarget | null => {
      const stack = (document.elementsFromPoint ? document.elementsFromPoint(x, y) : []) as Element[];
      // Si le point est couvert par l'interface d'administration (barre d'outils
      // flottante, modales, icônes SVG, boutons…), on ne va pas chercher le contenu situé dessous :
      // l'UI reste opaque et ses boutons gardent leur comportement.
      for (const el of stack) {
        if (isCmsTarget(el)) return null;
        if (el instanceof HTMLElement && (getSectionKey(el) || el.getAttribute('data-contact-key'))) {
          break;
        }
      }
      for (const raw of stack) {
        if (!(raw instanceof HTMLElement) || isCmsTarget(raw)) continue;
        const contactKey = raw.getAttribute('data-contact-key');
        const sectionKey = getSectionKey(raw);
        if (!sectionKey && !contactKey) continue;
        const root = sectionKey ? getSectionNode(sectionKey) : null;

        // Zone VIDE du cadre : on teste le nœud SOUS le curseur AVANT de
        // remonter vers une clé CMS explicite (ex. `project-card-N`). Sans cet
        // ordre, la carte englobante volait la sélection du viewport intérieur.
        // `mediaForContainer()` vérifie que le média a bien CE nœud pour cadre,
        // donc un simple wrapper de texte ne peut pas être pris pour un viewport.
        if (sectionKey && !contactKey && !isMediaElement(raw)) {
          const frameMedia = mediaForContainer(raw, root);
          if (frameMedia) {
            const mr = frameMedia.getBoundingClientRect();
            // La photo reste prioritaire sur son cadre quand le curseur est
            // dessus (même si un overlay de texte est au-dessus dans la pile).
            // La zone VIDE du cadre, elle, sélectionne bien le conteneur.
            if (x >= mr.left && x <= mr.right && y >= mr.top && y <= mr.bottom) {
              return {
                el: frameMedia,
                sectionKey,
                media: true,
                level: 'element',
                viewportEl: raw,
                imageEl: frameMedia,
              };
            }
            return { el: raw, sectionKey, media: false, level: 'viewport', viewportEl: raw, imageEl: frameMedia };
          }
        }

        if (isMediaElement(raw)) {
          if (sectionKey) {
            // Dans le Hero, l'image/vidéo d'arrière-plan est gérée par le panneau de réglage
            // (icône engrenage à droite) : ne pas ouvrir la modale au clic sur le fond.
            if (sectionKey === 'hero') {
              const secNode = getSectionNode(sectionKey);
              const secRect = secNode?.getBoundingClientRect();
              const cs = window.getComputedStyle(raw);
              const parentCs = raw.parentElement ? window.getComputedStyle(raw.parentElement) : null;
              const isAbs = cs.position === 'absolute' || parentCs?.position === 'absolute';
              const r = raw.getBoundingClientRect();
              const coversHero = Boolean(
                secRect && secRect.width > 0 && secRect.height > 0 &&
                r.width >= secRect.width * 0.7 && r.height >= secRect.height * 0.7
              );
              if (raw.closest('.pointer-events-none') || (isAbs && coversHero)) {
                continue;
              }
            }
            return {
              el: raw,
              sectionKey,
              media: true,
              level: 'element',
              viewportEl: viewportForMedia(raw, root) ?? undefined,
              imageEl: raw,
            };
          }
          continue;
        }

        const keyed = closestExplicitKeyElement(raw, root);
        if (keyed) {
          // Le conteneur porte parfois une clé CMS explicite : c'est toujours
          // le viewport qu'on veut sélectionner, pas un texte parasite.
          const keyedMedia = mediaForContainer(keyed, root);
          if (keyedMedia) {
            return { el: keyed, sectionKey: sectionKey || '', media: false, level: 'viewport', viewportEl: keyed, imageEl: keyedMedia };
          }
          return { el: keyed, sectionKey: sectionKey || '', media: false, level: 'element' };
        }

        if (sectionKey && isSimpleTextElement(raw)) {
          return { el: raw, sectionKey, media: false, level: 'element' };
        }

        const clickable = (raw.closest('button, a, [role="button"]') as HTMLElement | null) ||
          (raw.tagName === 'BUTTON' || raw.tagName === 'A' ? raw : null);
        if (sectionKey && clickable) {
          return { el: raw.innerText ? raw : clickable, sectionKey, media: false, level: 'element' };
        }

      }
      return null;
    };

    // 1. Mouse Over / Out
    const clearHover = () => {
      const prev = hoveredElementRef.current;
      if (prev) {
        prev.classList.remove(
          'pixia-editable-img-hover',
          'pixia-editable-text-hover',
          'pixia-cms-viewport-hover'
        );
        hoveredElementRef.current = null;
      }
    };

    const handleMouseOver = (e: MouseEvent) => {
      clearHover();
      if (e.target && isCmsTarget(e.target)) return;
      const picked = pickAtPoint(e.clientX, e.clientY);
      if (!picked) return;
      hoveredElementRef.current = picked.el;
      if (picked.level === 'viewport') {
        picked.el.classList.add('pixia-cms-viewport-hover');
      } else {
        picked.el.classList.add(
          picked.media ? 'pixia-editable-img-hover' : 'pixia-editable-text-hover'
        );
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const prev = hoveredElementRef.current;
      const rel = e.relatedTarget as HTMLElement | null;
      if (prev && (!rel || !prev.contains(rel))) {
        prev.classList.remove(
          'pixia-editable-img-hover',
          'pixia-editable-text-hover',
          'pixia-cms-viewport-hover'
        );
        hoveredElementRef.current = null;
      }
    };

    /** Nettoie les deux niveaux de sélection (image ET viewport) en un seul geste. */
    const clearSelectionClasses = () => {
      document.querySelectorAll('.pixia-el-selected, .pixia-cms-viewport-selected').forEach((el) => {
        el.classList.remove(
          'pixia-el-selected',
          'pixia-el-anchor',
          'pixia-el-media',
          'pixia-cms-viewport-selected'
        );
      });
    };

    // 2. Click Handler Universel avec interception de navigation
    const handleClick = (e: MouseEvent) => {
      if (suppressNextClickRef.current) {
        e.preventDefault();
        e.stopPropagation();
        suppressNextClickRef.current = false;
        return;
      }
      // Origine réelle de l'événement : si le clic provient directement
      // de l'interface CMS (barre d'outils, bouton, icône SVG, input, etc.),
      // on ne doit ni intercepter, ni sélectionner d'élément sous-jacent.
      if (e.target && isCmsTarget(e.target)) {
        return;
      }
      setGroupItems([]);
      setGroupBox(null);

      const picked = pickAtPoint(e.clientX, e.clientY);
      if (!picked) {
        // Aucune cible texte/média : on conserve au minimum la sélection de section.
        const fallback = e.target as HTMLElement;
        if (fallback && !isCmsTarget(fallback)) {
          const sk = getSectionKey(fallback);
          if (sk) setSelectedBlockId(sk);
        }
        return;
      }

      const target = picked.el;
      const sectionKey = picked.sectionKey;

      // Cas 0: Édition d'un champ Contact (source Firestore, via l'API
      // existante). Le texte est éditable, la sauvegarde passe par
      // `saveContactField` — aucune écriture dans le JSON du CMS.
      const contactKey = target.getAttribute('data-contact-key');
      if (contactKey) {
        if (target.isContentEditable) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();

        // Les champs Contact doivent afficher la barre flottante comme tout
        // autre texte : l'édition inline seule ne donnait aucun feedback
        // visible et l'administrateur croyait le mode édition inactif.
        for (const prev of Array.from(document.querySelectorAll('.pixia-el-selected'))) {
          prev.classList.remove('pixia-el-selected', 'pixia-el-anchor', 'pixia-el-media');
        }
        target.classList.add('pixia-el-selected');
        const contactRoot = sectionKey ? getSectionNode(sectionKey) : null;
        if (sectionKey) setSelectedBlockId(sectionKey);
        setSelectedElement({
          el: target,
          clickableEl: null,
          sectionKey: sectionKey || '',
          elementKey: resolveElementKey(target, contactRoot),
          linkKey: null,
          clickableLinkKey: null,
          kind: 'text',
        });

        target.contentEditable = 'true';
        target.focus({ preventScroll: true });

        const originalText = target.innerText;

        const onBlur = () => {
          target.contentEditable = 'false';
          target.removeEventListener('blur', onBlur);
          target.classList.remove('pixia-el-selected');
          if (!target.isConnected) return;
          const newText = target.innerText.replace(/[\n\r]+$/, '');
          if (newText.trim() === originalText.trim()) return;

          showToast('Sauvegarde…', 'pending');
          saveContactField(contactKey, newText)
            .then(() => showToast(`✓ ${contactKey} — sauvegardé`, 'ok'))
            .catch(() => showToast('✕ Échec de la sauvegarde (serveur)', 'error'));
        };

        target.addEventListener('blur', onBlur);
        return;
      }

      if (!sectionKey) return;
      // Déjà en cours d'édition : laisser passer le clic (placement du curseur),
      // mais empêcher impérativement toute navigation si l'élément se trouve dans un <a>.
      if (target.isContentEditable) {
        if (target.closest('a') || (e.target as HTMLElement)?.closest('a')) {
          e.preventDefault();
        }
        return;
      }

      // En mode édition : intercepter TOUT clic dans une section éditable
      // pour éviter l'exécution d'actions interactives ou de navigations
      // et se consacrer uniquement à la sélection et l'édition CMS.
      e.preventDefault();
      e.stopPropagation();

      const clickableParent =
        (target.closest('a, button, [role="button"]') as HTMLElement | null) ||
        (target.tagName === 'A' || target.tagName === 'BUTTON' ? target : null);

      if (clickableParent && clickableParent.tagName === 'A') {
        e.preventDefault();
      }

      const sectionRoot = getSectionNode(sectionKey);
      const elementKey = resolveElementKey(target, sectionRoot);
      const clickableElementKey = clickableParent ? resolveElementKey(clickableParent, sectionRoot) : undefined;
      const isMediaTarget = picked.media;

      // Mode A — Cadre extérieur sélectionné. Clic dans la zone VIDE du viewport :
      // on ne touche ni à l'image ni à ses dimensions. Les poignées de la barre
      // flottante porteront alors sur CE conteneur (clé DOM propre, stockage
      // `_elements[clé].width/height`) et jamais sur le média intérieur.
      if (picked.level === 'viewport') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedBlockId(sectionKey);
        clearSelectionClasses();
        target.classList.add('pixia-cms-viewport-selected');
        setSelectedElement({
          el: target,
          clickableEl: null,
          sectionKey,
          elementKey,
          clickableElementKey: undefined,
          linkKey: null,
          clickableLinkKey: null,
          kind: 'text',
          level: 'viewport',
          viewportEl: target,
          imageEl: picked.imageEl ?? null,
        });
        return;
      }

      // Sélection de la section
      setSelectedBlockId(sectionKey);

      // Ancrage visuel : la barre flottante doit pointer sur un élément
      // identifiable. On nettoie l'ancienne sélection puis on marque la nouvelle.
      clearSelectionClasses();
      target.classList.add('pixia-el-selected');
      if (clickableParent) target.classList.add('pixia-el-anchor');
      if (isMediaTarget) target.classList.add('pixia-el-media');

      const resolvedKind: 'text' | 'media' | 'button' | 'link' = isMediaTarget
        ? 'media'
        : clickableParent?.tagName === 'A'
        ? 'link'
        : clickableParent
        ? 'button'
        : 'text';

      // Sélection de l'élément pour la toolbar flottante.
      // Pour un média, le lien/bouton englobant n'est PAS une cible de style :
      // sinon redimensionner la photo étirait aussi la carte et son cadre.
      setSelectedElement({
        el: target,
        clickableEl: isMediaTarget ? null : clickableParent,
        sectionKey,
        elementKey,
        clickableElementKey: isMediaTarget ? undefined : clickableElementKey,
        // Seul `data-cms-link-key` désigne une destination. `data-slide-field`
        // sert uniquement à distinguer la sélection d'un slide à l'autre.
        linkKey: getElementLinkKey(target),
        clickableLinkKey: clickableParent ? getElementLinkKey(clickableParent) : null,
        kind: resolvedKind,
        level: 'element',
        viewportEl: picked.viewportEl ?? null,
        imageEl: picked.imageEl ?? (isMediaTarget ? target : null),
      });

      // Cas 1: Clic sur une image ou vidéo — on GARDE la sélection et ses
      // poignées de redimensionnement. Le remplacement du média reste une action
      // explicite via le bouton « Remplacer l'image » de la barre flottante :
      // l'ouverture automatique de la modale empêchait d'atteindre les poignées.
      if (isMediaTarget) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Cas 2: Clic sur un texte — feuille de texte ou élément à clé explicite, bouton ou lien.
      const isButtonOrLink = Boolean(clickableParent) || target.tagName === 'BUTTON' || target.tagName === 'A';
      if (
        target.hasAttribute('data-cms-group') ||
        (!target.hasAttribute('data-text-key') &&
          !target.hasAttribute('data-element-key') &&
          !target.hasAttribute('data-editable') &&
          !isSimpleTextElement(target) &&
          !isButtonOrLink)
      ) {
        // Sélection seule (barre d'outils), pas d'édition.
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      // Si c'est un bouton/lien contenant des sous-éléments (ex. icône SVG), cibler le span/noeud de texte
      let editableTarget = target;
      if (isButtonOrLink && target.childElementCount > 0) {
        const textChild = Array.from(target.childNodes).find(
          (n) => (n instanceof HTMLElement && (n.tagName === 'SPAN' || isSimpleTextElement(n))) || (n instanceof Text && Boolean(n.textContent?.trim()))
        );
        if (textChild instanceof HTMLElement) {
          editableTarget = textChild;
        }
      }

      // Rendre le pointeur actif même si un overlay `pointer-events:none`
      // rendait ce texte non sélectionnable (sélection souris pendant l'édition).
      const originalPointerEvents = editableTarget.style.pointerEvents;
      editableTarget.style.pointerEvents = 'auto';
      editableTarget.contentEditable = 'true';
      editableTarget.focus({ preventScroll: true });
      editableTarget.classList.remove('pixia-editable-text-hover');

      const originalText = editableTarget.innerText;
      const editLang = normalizeLang(currentLang);

      const handleEditKey = (ev: KeyboardEvent) => {
        ev.stopPropagation();
        if (ev.key === ' ' || ev.code === 'Space') {
          ev.stopPropagation();
        }
        if (ev.key === 'Enter') {
          const computedWs = typeof window !== 'undefined' ? window.getComputedStyle(editableTarget).whiteSpace : '';
          const isMultiLine =
            editableTarget.tagName === 'P' ||
            editableTarget.tagName === 'TEXTAREA' ||
            computedWs === 'pre-line' ||
            computedWs === 'pre-wrap' ||
            editableTarget.hasAttribute('data-multiline') ||
            // Titres sur deux lignes (`<br>` dans le JSX) : Entrée doit créer
            // une vraie ligne, pas valider l'édition prématurément.
            editableTarget.querySelector('br, wbr') !== null ||
            (editableTarget.textContent || '').includes('\n');
          if (!isMultiLine && !ev.shiftKey) {
            ev.preventDefault();
            editableTarget.blur();
          }
        }
      };

      const handleEditKeyUp = (ev: KeyboardEvent) => {
        ev.stopPropagation();
        if (ev.key === ' ' || ev.code === 'Space') {
          ev.stopPropagation();
        }
      };

      const onBlur = () => {
        editableTarget.contentEditable = 'false';
        editableTarget.style.pointerEvents = originalPointerEvents;
        editableTarget.removeEventListener('blur', onBlur);
        editableTarget.removeEventListener('keydown', handleEditKey, true);
        editableTarget.removeEventListener('keyup', handleEditKeyUp, true);
        if (!editableTarget.isConnected) return;

        const newText = editableTarget.innerText.replace(/[\n\r]+$/, '');
        if (newText.trim() === originalText.trim()) return;

        // Cible d'écriture : `data-slide-field` (textes par slide, ex.
        // `slider2.title`) prime sur la clé de style `data-text-key`. Sans
        // `data-slide-field`, on garde le comportement historique.
        const slideField = editableTarget.getAttribute('data-slide-field') || target.getAttribute('data-slide-field');
        const structuredKey = slideField || editableTarget.getAttribute('data-text-key') || target.getAttribute('data-text-key');
        if (structuredKey) {
          // Clé réelle : le champ existe dans la section, on l'édite
          // directement (donc traduit par le flux FR/EN existant).
          updateSectionField(sectionKey, structuredKey, newText);
          // Nettoie tout résidu de texte du sac pour ne pas masquer la valeur.
          updateElementStyle(sectionKey, elementKey, {
            text: undefined,
            [elementTextKey('fr')]: undefined,
            [elementTextKey('en')]: undefined,
          });
          void persist(`${sectionKey}.${structuredKey}`);
          return;
        }

        // Pas de clé déclarée : le texte part dans le sac d'éléments,
        // affecté à la langue active (FR et EN restent indépendants).
        const next = updateElementStyle(sectionKey, elementKey, {
          [elementTextKey(editLang)]: newText,
        });
        applyElementStyle(editableTarget, next as ElementStyle, editLang);
        if (editableTarget !== target) {
          applyElementStyle(target, next as ElementStyle, editLang);
        }
        void persist(`${sectionKey}._elements.${elementKey}.${elementTextKey(editLang)}`);
      };

      editableTarget.addEventListener('keydown', handleEditKey, true);
      editableTarget.addEventListener('keyup', handleEditKeyUp, true);
      editableTarget.addEventListener('blur', onBlur);
    };

    // 3. Désélection : Échap ou clic sur une zone neutre.
    const handleDeselectKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearSelectionClasses();
        clearHover();
        setSelectedElement(null);
        setGroupItems([]);
        setGroupBox(null);
      }
    };

    const handleDeselectClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target && isCmsTarget(target)) return;
      if (!target || target === document.body) {
        clearSelectionClasses();
        clearHover();
        setSelectedElement(null);
        setGroupItems([]);
        setGroupBox(null);
      }
    };

    // 4. Sélection multiple par rectangle (cliquer-glisser)
    let dragStart: { x: number; y: number } | null = null;
    let isMarqueeActive = false;

    const handleMarqueeDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target || isCmsTarget(target)) return;
      if (target.isContentEditable || target.closest('[contenteditable="true"]')) return;
      dragStart = { x: e.clientX, y: e.clientY };
      isMarqueeActive = false;
    };

    const handleMarqueeMove = (e: MouseEvent) => {
      if (!dragStart) return;
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (!isMarqueeActive && Math.hypot(dx, dy) > 8) {
        isMarqueeActive = true;
        document.body.style.userSelect = 'none';
        clearHover();
      }
      if (!isMarqueeActive) return;
      setMarqueeRect({
        x: Math.min(dragStart.x, e.clientX),
        y: Math.min(dragStart.y, e.clientY),
        w: Math.abs(dx),
        h: Math.abs(dy),
      });
    };

    const handleMarqueeUp = (e: MouseEvent) => {
      if (!dragStart) return;
      const start = dragStart;
      dragStart = null;
      if (!isMarqueeActive) return;
      isMarqueeActive = false;
      document.body.style.userSelect = '';
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 50);

      const rx = Math.min(start.x, e.clientX);
      const ry = Math.min(start.y, e.clientY);
      const rw = Math.abs(e.clientX - start.x);
      const rh = Math.abs(e.clientY - start.y);
      setMarqueeRect(null);

      if (rw < 10 || rh < 10) return;

      const rRight = rx + rw;
      const rBottom = ry + rh;
      const rawMatches: { el: HTMLElement; sectionKey: string }[] = [];

      for (const { node: secNode, sectionKey } of getRegisteredSections()) {
        const secRect = secNode.getBoundingClientRect();
        const candidates = secNode.querySelectorAll<HTMLElement>(
          '[data-element-key], [data-text-key], button, a, h1, h2, h3, h4, p, span, li, img, video'
        );
        for (const el of Array.from(candidates)) {
          if (isCmsTarget(el)) continue;
          if (el.closest('svg')) continue;
          // Ne jamais sélectionner les images/vidéos d'arrière-plan (elles doivent rester figées)
          if (isMediaElement(el)) {
            if (el.closest('.pointer-events-none')) continue;
            const cs = window.getComputedStyle(el);
            const parentCs = el.parentElement ? window.getComputedStyle(el.parentElement) : null;
            if (cs.position === 'absolute' || parentCs?.position === 'absolute') {
              const r = el.getBoundingClientRect();
              if (secRect.width > 0 && secRect.height > 0 && r.width >= secRect.width * 0.7 && r.height >= secRect.height * 0.7) {
                continue;
              }
            }
          }
          const isExplicit = el.hasAttribute('data-element-key') || el.hasAttribute('data-text-key');
          const isAction = el.tagName === 'BUTTON' || el.tagName === 'A';
          if (!isExplicit && !isAction && !isMediaElement(el) && !isSimpleTextElement(el)) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          const intersects =
            rect.left < rRight &&
            rect.right > rx &&
            rect.top < rBottom &&
            rect.bottom > ry;
          if (intersects) {
            // Si le texte est dans un badge/pilule ou item avec icône/point (inline-flex avec svg/dot),
            // promouvoir la sélection vers ce conteneur pour déplacer icône, bordure et texte ensemble.
            let chosen: HTMLElement = el;
            const parent = el.parentElement;
            // Promotion vers le conteneur parent (badge/pilule/item avec icône ou point) :
            // on remonte si le parent est un inline-flex compact, qu'il contient un SVG,
            // un élément arrondi, ou un point Unicode/texte court (● ○ •) servant d'icône.
            const isInlineCompact = (el: HTMLElement) => {
              const d = window.getComputedStyle(el).display;
              return d === 'inline-flex' || d === 'inline-grid' || d === 'flex' || d === 'grid';
            };
            const hasIconContent = (el: HTMLElement) =>
              el.querySelector('svg') !== null ||
              el.className.includes('rounded') ||
              // Repère un "point" : premier enfant de type texte dont le contenu est ≤4 chars
              Array.from(el.childNodes).some(
                (n) =>
                  (n instanceof Text && n.textContent && n.textContent.trim().length <= 4) ||
                  (n instanceof HTMLElement &&
                    n.children.length === 0 &&
                    (n.textContent || '').trim().length <= 4)
              );
            if (
              parent &&
              parent !== secNode &&
              !isCmsTarget(parent) &&
              parent.children.length <= 5 &&
              isInlineCompact(parent) &&
              hasIconContent(parent)
            ) {
              chosen = parent;
            }
            if (!rawMatches.some((m) => m.el === chosen)) {
              rawMatches.push({ el: chosen, sectionKey });
            }
          }
        }
      }

      // Éviter de sélectionner à la fois un parent et ses enfants (ex: bouton + span)
      const deduped = rawMatches.filter(
        (m) => !rawMatches.some((other) => other.el !== m.el && other.el.contains(m.el))
      );

      for (const prev of Array.from(document.querySelectorAll('.pixia-el-selected'))) {
        prev.classList.remove('pixia-el-selected', 'pixia-el-anchor', 'pixia-el-media');
      }

      if (deduped.length === 0) {
        setGroupItems([]);
        setGroupBox(null);
        return;
      }

      setSelectedElement(null);
      const sectionsData = (currentPageDataRef.current?.sections || {}) as Record<string, Record<string, unknown>>;
      const items = deduped.map(({ el, sectionKey }) => {
        el.classList.add('pixia-el-selected');
        const root = getSectionNode(sectionKey);
        const elementKey = resolveElementKey(el, root);
        const bag = (sectionsData[sectionKey]?._elements as Record<string, ElementStyle> | undefined) || {};
        const st = bag[elementKey] || {};
        return {
          el,
          sectionKey,
          elementKey,
          baseOffsetX: st.offsetX ?? 0,
          baseOffsetY: st.offsetY ?? 0,
        };
      });

      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      for (const item of items) {
        const rect = item.el.getBoundingClientRect();
        minL = Math.min(minL, rect.left);
        minT = Math.min(minT, rect.top);
        maxR = Math.max(maxR, rect.right);
        maxB = Math.max(maxB, rect.bottom);
      }

      setGroupItems(items);
      setGroupBox({
        top: minT,
        left: minL,
        width: Math.max(0, maxR - minL),
        height: Math.max(0, maxB - minT),
      });
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleDeselectKey);
    document.addEventListener('click', handleDeselectClick);
    document.addEventListener('mousedown', handleMarqueeDown, true);
    window.addEventListener('mousemove', handleMarqueeMove);
    window.addEventListener('mouseup', handleMarqueeUp);

    return () => {
      document.body.style.userSelect = '';
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleDeselectKey);
      document.removeEventListener('click', handleDeselectClick);
      document.removeEventListener('mousedown', handleMarqueeDown, true);
      window.removeEventListener('mousemove', handleMarqueeMove);
      window.removeEventListener('mouseup', handleMarqueeUp);
      const el = document.getElementById('pixia-visual-editor-styles');
      if (el) el.remove();
    };
  }, [isEditing, isAdmin, currentLang, uploadMedia, updateSectionField, updateElementStyle, setSelectedBlockId, persist, openImageModalForElement, showToast]);

  // Appliquer le remplacement de l'image ou de la vidéo et/ou son overlay
  const handleApplyImage = async (srcToApply?: string) => {
    const finalSrc = srcToApply || newImageSrc;
    if (!activeImageTarget) return;

    if (activeImageTarget.bgSectionKey) {
      const bgKey = activeImageTarget.bgSectionKey;
      if (finalSrc) {
        updateSectionField(bgKey, 'bgImage', finalSrc);
      }
      setSelectedBlockId(bgKey);
      setIsApplying(true);
      const ok = await persist(`${bgKey}.bgImage`);
      setIsApplying(false);
      if (ok) {
        setActiveImageTarget(null);
      }
      return;
    }

    const targetEl = activeImageTarget.element;
    const effectiveSrc = finalSrc || activeImageTarget.currentSrc;
    const isTargetVideo = isMediaVideo(effectiveSrc);
    const effectiveEl = targetEl;

    // Mise à jour de l'attribut src si le type de balise correspond déjà (sinon React re-rendra déclarativement)
    if (finalSrc && ((isTargetVideo && targetEl.tagName === 'VIDEO') || (!isTargetVideo && targetEl.tagName === 'IMG'))) {
      effectiveEl.setAttribute('src', finalSrc);
      if (effectiveEl.tagName === 'IMG') {
        (effectiveEl as HTMLImageElement).src = finalSrc;
      } else if (effectiveEl.tagName === 'VIDEO') {
        (effectiveEl as HTMLVideoElement).src = finalSrc;
        try { (effectiveEl as HTMLVideoElement).play().catch(() => {}); } catch {}
      }
    }

    const sectionKey = findSectionKey(effectiveEl);
    if (!sectionKey) {
      showToast('✕ Section non reconnue — modification non sauvegardée', 'error');
      return;
    }

    const sectionRoot = getSectionNode(sectionKey);
    const elementKey = resolveElementKey(effectiveEl, sectionRoot);
    const explicitKey = effectiveEl.getAttribute('data-image-key') || effectiveEl.getAttribute('data-media-key');

    const nextPatch: Partial<ElementStyle> = {
      ...(finalSrc ? { src: finalSrc, mediaType: isTargetVideo ? 'video' : 'image' } : {}),
      overlay: overlayConfig,
    };

    if (explicitKey && finalSrc) {
      // Clé déclarée par le composant : le champ existe réellement, on l'écrit.
      updateSectionField(sectionKey, explicitKey, finalSrc);
    }
    const next = updateElementStyle(sectionKey, elementKey, nextPatch as Record<string, unknown>);
    applyElementStyle(effectiveEl, next as ElementStyle, normalizeLang(currentLang), makeElementStyledId(sectionKey, elementKey));

    setSelectedBlockId(sectionKey);

    setIsApplying(true);
    const ok = await persist(explicitKey ? `${sectionKey}.${explicitKey}` : `${sectionKey}._elements.${elementKey}`);
    setIsApplying(false);
    if (ok) {
      setActiveImageTarget(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVid = file.type.startsWith('video/') || /\.(mp4|webm|mov|avi)$/i.test(file.name);
    try {
      setIsUploading(true);
      showToast(isVid ? 'Téléversement de la vidéo en cours…' : 'Téléversement de l\’image en cours…', 'pending');
      const url = await uploadMedia(file);
      setNewImageSrc(url);
      await handleApplyImage(url);
      void loadLibrary();
      showToast(isVid ? '✓ Vidéo insérée et sauvegardée' : '✓ Image insérée et sauvegardée', 'ok');
    } catch (err) {
      console.error('Upload failed:', err);
      showToast('✕ Erreur lors du téléversement', 'error');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!isEditing || !isAdmin) return null;

  return (
    <>
      {/* Barre contextuelle flottante dynamique liée à l'élément sélectionné */}
      <FloatingElementToolbar onOpenImageModal={openImageModalForElement} />
      {/* Toast Notification — l'état "sauvegardé" n'apparaît qu'après le
          retour positif de l'API. */}
      {toast && (
        <div
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-[400] px-5 py-2.5 rounded-full font-mono text-xs font-bold shadow-2xl flex items-center gap-2 animate-in fade-in duration-200 ${
            toast.tone === 'error'
              ? 'bg-[#ff4444] text-white'
              : toast.tone === 'pending'
              ? 'bg-[#0e0e0d] text-[color:var(--ui-accent)] border border-[color:var(--ui-accent)]'
              : 'bg-[color:var(--ui-accent)] text-[#080808]'
          }`}
        >
          {toast.tone === 'pending' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Floating Mode Indicator Badge */}
      <div className="fixed bottom-6 right-6 z-[250] bg-[#0E0E0D]/95 backdrop-blur-md border border-[color:var(--ui-accent)] text-[#F5F4F0] px-4 py-2.5 rounded-full font-mono text-xs font-semibold shadow-2xl flex items-center gap-3 select-none pointer-events-auto">
        <span className="w-2.5 h-2.5 rounded-full bg-[color:var(--ui-accent)] animate-pulse" />
        <span>ÉDITEUR DIRECT : CLIQUEZ SUR UN TEXTE OU UNE IMAGE</span>
      </div>

      {/* Modal Remplacer Image */}
      {activeImageTarget && (
        <div
          id="image-edit-modal"
          className="fixed inset-0 z-[400] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-150"
        >
          <div className="relative w-[94vw] max-w-[1280px] max-h-[90vh] flex flex-col bg-[#0e0e0d] border border-[#2b2b28] text-[#f5f4f0] rounded-2xl shadow-2xl font-sans overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-7 py-4 border-b border-[#222220] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[rgba(var(--ui-accent-rgb),0.15)] text-[color:var(--ui-accent)] flex items-center justify-center">
                  {isMediaVideo(newImageSrc || activeImageTarget.currentSrc) ? (
                    <Film className="w-4 h-4" />
                  ) : (
                    <ImageIcon className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                    <span>Modifier / Remplacer ce média</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[rgba(var(--ui-accent-rgb),0.2)] text-[color:var(--ui-accent)]">
                      {isMediaVideo(newImageSrc || activeImageTarget.currentSrc) ? 'VIDÉO' : 'IMAGE'}
                    </span>
                  </h3>
                  <p className="text-[11px] font-mono text-[#7a7a76] m-0">
                    Sélectionnez un média dans la bibliothèque ou téléversez un nouveau fichier.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveImageTarget(null)}
                className="text-[#8a8880] hover:text-white p-2 rounded-xl hover:bg-[#1a1a18] border border-transparent hover:border-[#2b2b28] transition-colors cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Corps 2 colonnes sans barre de défilement globale */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-6 px-7 py-5 overflow-y-auto lg:overflow-hidden">
              {/* Colonne gauche : aperçus, overlay, URL / upload */}
              <div className="lg:col-span-5 flex flex-col gap-4 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
                {/* Current & Preview Side by Side avec couche d'overlay en temps réel */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-mono text-[#8a8880] uppercase mb-2 flex items-center justify-between">
                  <span>Média actuel</span>
                  <span className="text-[10px] font-mono text-[#666]">
                    {isMediaVideo(activeImageTarget.currentSrc) ? 'Vidéo' : 'Image'}
                  </span>
                </label>
                <div className="relative h-44 rounded-xl overflow-hidden border border-[#222] bg-[#141414] flex items-center justify-center">
                  {!activeImageTarget.currentSrc ? (
                    <span className="text-[11px] font-mono text-[#666]">Aucun média actuel</span>
                  ) : isMediaVideo(activeImageTarget.currentSrc) ? (
                    <video
                      src={activeImageTarget.currentSrc}
                      controls
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeImageTarget.currentSrc}
                      alt="Actuelle"
                      className="w-full h-full object-contain"
                    />
                  )}
                  {/* Couche d'aperçu d'overlay en direct sur le média actuel */}
                  {overlayConfig.enabled && (
                    <div
                      className="absolute inset-0 pointer-events-none transition-all duration-150"
                      style={{ background: computeOverlayBackground(overlayConfig), zIndex: 10 }}
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-[#8a8880] uppercase mb-2 flex items-center justify-between">
                  <span>Nouvelle sélection</span>
                  {newImageSrc && (
                    <span className="text-[10px] font-mono text-[color:var(--ui-accent)]">
                      {isMediaVideo(newImageSrc) ? 'Vidéo détectée' : 'Image détectée'}
                    </span>
                  )}
                </label>
                <div className="relative h-44 rounded-xl overflow-hidden border border-[rgba(var(--ui-accent-rgb),0.4)] bg-[#141414] flex items-center justify-center">
                  {newImageSrc ? (
                    isMediaVideo(newImageSrc) ? (
                      <video
                        src={newImageSrc}
                        controls
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={newImageSrc}
                        alt="Nouvelle"
                        className="w-full h-full object-contain"
                      />
                    )
                  ) : (
                    <span className="text-xs text-[#555] font-mono">Aucun aperçu</span>
                  )}
                  {/* Couche d'aperçu d'overlay en direct sur la nouvelle sélection */}
                  {overlayConfig.enabled && newImageSrc && (
                    <div
                      className="absolute inset-0 pointer-events-none transition-all duration-150"
                      style={{ background: computeOverlayBackground(overlayConfig), zIndex: 10 }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* ── NOUVELLE SECTION : OVERLAY / SUPERPOSITION (FONCTIONNALITÉ 1) ── */}
            <div className="bg-[#141412] border border-[#262624] rounded-2xl p-4 shadow-sm">
              {/* En-tête de section avec Interrupteur ON/OFF */}
              <div className="flex items-center justify-between pb-3 border-b border-[#222220] mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md bg-[rgba(var(--ui-accent-rgb),0.15)] text-[color:var(--ui-accent)] flex items-center justify-center">
                    <Layers className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-mono text-xs font-bold text-white uppercase tracking-wider block">
                      Overlay / Superposition
                    </span>
                    <span className="text-[10px] font-mono text-[#7a7a76]">
                      Superposition colorée ou dégradé non-destructif sur ce média
                    </span>
                  </div>
                </div>

                {/* Interrupteur ON/OFF */}
                <label className="relative inline-flex items-center cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={overlayConfig.enabled}
                    onChange={(e) => setOverlayConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#222220] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#333] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[color:var(--ui-accent)]" />
                  <span className="ml-2.5 font-mono text-xs font-bold text-[#f5f4f0]">
                    {overlayConfig.enabled ? (
                      <span className="text-[color:var(--ui-accent)]">ACTIVÉ</span>
                    ) : (
                      <span className="text-[#666]">DÉSACTIVÉ</span>
                    )}
                  </span>
                </label>
              </div>

              {overlayConfig.enabled ? (
                <div className="flex flex-col gap-4 animate-in fade-in duration-200">
                  {/* Switch Dégradé ON/OFF */}
                  <div className="flex items-center justify-between bg-[#191917] p-2.5 rounded-xl border border-[#2b2b28]">
                    <span className="font-mono text-xs text-[#ddd] flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-[color:var(--ui-accent)]" />
                      <span>Mode Dégradé (Gradient)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setOverlayConfig((prev) => ({ ...prev, gradientEnabled: !prev.gradientEnabled }))
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                        overlayConfig.gradientEnabled
                          ? 'bg-[color:var(--ui-accent)] text-[#080808] shadow-sm'
                          : 'bg-[#222220] text-[#888] hover:text-white'
                      }`}
                    >
                      {overlayConfig.gradientEnabled ? 'DÉGRADÉ ACTIF' : 'COULEUR UNIE'}
                    </button>
                  </div>

                  {!overlayConfig.gradientEnabled ? (
                    /* CAS 1 : COULEUR UNIE */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#191917] p-3.5 rounded-xl border border-[#2b2b28]">
                      {/* Couleur unie */}
                      <div>
                        <label className="block text-[11px] font-mono text-[#8a8880] uppercase mb-2">
                          Couleur de superposition
                        </label>
                        <div className="flex items-center gap-2">
                          <label
                            className="relative w-8 h-8 rounded-lg overflow-hidden border border-[#444] cursor-pointer shrink-0 shadow-inner flex items-center justify-center"
                            style={{ background: overlayConfig.color || '#000000' }}
                          >
                            <input
                              type="color"
                              value={overlayConfig.color || '#000000'}
                              onChange={(e) =>
                                setOverlayConfig((prev) => ({ ...prev, color: e.target.value }))
                              }
                              className="absolute inset-0 opacity-0 cursor-pointer"
                            />
                          </label>
                          <input
                            type="text"
                            value={overlayConfig.color || '#000000'}
                            onChange={(e) =>
                              setOverlayConfig((prev) => ({ ...prev, color: e.target.value }))
                            }
                            placeholder="#000000"
                            className="flex-1 bg-[#141412] border border-[#333] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono uppercase focus:border-[color:var(--ui-accent)] focus:outline-none"
                          />
                        </div>

                        {/* Presets rapides de couleur */}
                        <div className="flex items-center gap-1.5 mt-2.5">
                          <span className="text-[10px] font-mono text-[#666]">Presets :</span>
                          {[
                            { hex: '#000000', label: 'Noir' },
                            { hex: '#080808', label: 'Dark' },
                            { hex: '#111110', label: 'Anthracite' },
                            { hex: '#ffffff', label: 'Blanc' },
                            { hex: '#C3F910', label: 'Lime' },
                          ].map((p) => (
                            <button
                              key={p.hex}
                              type="button"
                              onClick={() => setOverlayConfig((prev) => ({ ...prev, color: p.hex }))}
                              className="w-4 h-4 rounded border border-[#444] hover:scale-110 transition-transform cursor-pointer"
                              style={{ background: p.hex }}
                              title={`${p.label} (${p.hex})`}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Opacité unie */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-[11px] font-mono text-[#8a8880] uppercase">
                            Opacité
                          </label>
                          <span className="font-mono text-xs font-bold text-[color:var(--ui-accent)]">
                            {overlayConfig.opacity ?? 45} %
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          value={overlayConfig.opacity ?? 45}
                          onChange={(e) =>
                            setOverlayConfig((prev) => ({ ...prev, opacity: Number(e.target.value) }))
                          }
                          className="w-full h-1.5 bg-[#262624] rounded-lg appearance-none cursor-pointer accent-[color:var(--ui-accent)]"
                        />
                        {/* Paliers rapides d'opacité */}
                        <div className="flex items-center justify-between mt-2.5 text-[10px] font-mono text-[#777]">
                          {[0, 25, 45, 65, 100].map((step) => (
                            <button
                              key={step}
                              type="button"
                              onClick={() => setOverlayConfig((prev) => ({ ...prev, opacity: step }))}
                              className={`px-1.5 py-0.5 rounded hover:text-white transition-colors cursor-pointer ${
                                overlayConfig.opacity === step ? 'text-[color:var(--ui-accent)] font-bold bg-[rgba(var(--ui-accent-rgb),0.15)]' : ''
                              }`}
                            >
                              {step}%
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* CAS 2 : SYSTÈME DE DÉGRADÉ (GRADIENT) */
                    <div className="flex flex-col gap-3.5 bg-[#191917] p-3.5 rounded-xl border border-[#2b2b28]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Couleur & Opacité de départ */}
                        <div className="bg-[#141412] p-2.5 rounded-lg border border-[#262624]">
                          <span className="block text-[10.5px] font-mono text-[#8a8880] uppercase mb-2">
                            1. Couleur de Départ
                          </span>
                          <div className="flex items-center gap-2 mb-2">
                            <label
                              className="relative w-7 h-7 rounded-lg overflow-hidden border border-[#444] cursor-pointer shrink-0"
                              style={{ background: overlayConfig.gradientStartColor || '#000000' }}
                            >
                              <input
                                type="color"
                                value={overlayConfig.gradientStartColor || '#000000'}
                                onChange={(e) =>
                                  setOverlayConfig((prev) => ({ ...prev, gradientStartColor: e.target.value }))
                                }
                                className="absolute inset-0 opacity-0 cursor-pointer"
                              />
                            </label>
                            <input
                              type="text"
                              value={overlayConfig.gradientStartColor || '#000000'}
                              onChange={(e) =>
                                setOverlayConfig((prev) => ({ ...prev, gradientStartColor: e.target.value }))
                              }
                              className="flex-1 bg-[#1a1a18] border border-[#333] rounded px-2 py-1 text-xs text-white font-mono uppercase focus:border-[color:var(--ui-accent)] focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10.5px] font-mono text-[#aaa] mb-1">
                            <span>Opacité départ</span>
                            <span className="text-[color:var(--ui-accent)] font-bold">{overlayConfig.gradientStartOpacity ?? 45} %</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={overlayConfig.gradientStartOpacity ?? 45}
                            onChange={(e) =>
                              setOverlayConfig((prev) => ({
                                ...prev,
                                gradientStartOpacity: Number(e.target.value),
                              }))
                            }
                            className="w-full h-1.5 bg-[#262624] rounded-lg appearance-none cursor-pointer accent-[color:var(--ui-accent)]"
                          />
                        </div>

                        {/* Couleur & Opacité d'arrivée */}
                        <div className="bg-[#141412] p-2.5 rounded-lg border border-[#262624]">
                          <span className="block text-[10.5px] font-mono text-[#8a8880] uppercase mb-2">
                            2. Couleur d&apos;Arrivée
                          </span>
                          <div className="flex items-center gap-2 mb-2">
                            <label
                              className="relative w-7 h-7 rounded-lg overflow-hidden border border-[#444] cursor-pointer shrink-0"
                              style={{ background: overlayConfig.gradientEndColor || '#000000' }}
                            >
                              <input
                                type="color"
                                value={overlayConfig.gradientEndColor || '#000000'}
                                onChange={(e) =>
                                  setOverlayConfig((prev) => ({ ...prev, gradientEndColor: e.target.value }))
                                }
                                className="absolute inset-0 opacity-0 cursor-pointer"
                              />
                            </label>
                            <input
                              type="text"
                              value={overlayConfig.gradientEndColor || '#000000'}
                              onChange={(e) =>
                                setOverlayConfig((prev) => ({ ...prev, gradientEndColor: e.target.value }))
                              }
                              className="flex-1 bg-[#1a1a18] border border-[#333] rounded px-2 py-1 text-xs text-white font-mono uppercase focus:border-[color:var(--ui-accent)] focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10.5px] font-mono text-[#aaa] mb-1">
                            <span>Opacité arrivée</span>
                            <span className="text-[color:var(--ui-accent)] font-bold">{overlayConfig.gradientEndOpacity ?? 85} %</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={overlayConfig.gradientEndOpacity ?? 85}
                            onChange={(e) =>
                              setOverlayConfig((prev) => ({
                                ...prev,
                                gradientEndOpacity: Number(e.target.value),
                              }))
                            }
                            className="w-full h-1.5 bg-[#262624] rounded-lg appearance-none cursor-pointer accent-[color:var(--ui-accent)]"
                          />
                        </div>
                      </div>

                      {/* Direction du dégradé */}
                      <div>
                        <label className="block text-[11px] font-mono text-[#8a8880] uppercase mb-2">
                          Direction du dégradé
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {[
                            { dir: 'to bottom', label: 'Haut → Bas', icon: ArrowDown },
                            { dir: 'to top', label: 'Bas → Haut', icon: ArrowUp },
                            { dir: 'to right', label: 'Gauche → Droite', icon: ArrowRight },
                            { dir: 'to left', label: 'Droite → Gauche', icon: ArrowLeft },
                            { dir: 'to bottom right', label: 'Diagonal', icon: ArrowDownRight },
                          ].map(({ dir, label, icon: Icon }) => (
                            <button
                              key={dir}
                              type="button"
                              onClick={() =>
                                setOverlayConfig((prev) => ({
                                  ...prev,
                                  gradientDirection: dir as ImageOverlayConfig['gradientDirection'],
                                }))
                              }
                              className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-[10.5px] font-mono transition-all cursor-pointer border ${
                                (overlayConfig.gradientDirection || 'to bottom') === dir
                                  ? 'bg-[color:var(--ui-accent)] text-[#080808] font-bold border-[color:var(--ui-accent)] shadow-sm'
                                  : 'bg-[#141412] text-[#8a8880] hover:text-white border-[#262624]'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs font-mono text-[#666] py-1">
                  <span>Aucun filtre appliqué — L&apos;image est affichée à l&apos;état original.</span>
                  <button
                    type="button"
                    onClick={() => setOverlayConfig((prev) => ({ ...prev, enabled: true }))}
                    className="text-[color:var(--ui-accent)] hover:underline cursor-pointer font-bold text-[11px]"
                  >
                    + Activer l&apos;overlay
                  </button>
                </div>
              )}
            </div>

            {/* Input URL Directe */}
            <div>
              <label className="block text-[11px] font-mono text-[#8a8880] uppercase mb-2 flex items-center gap-1.5">
                <LinkIcon className="w-3.5 h-3.5 text-[color:var(--ui-accent)]" />
                <span>URL ou chemin du média (Image ou Vidéo)</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newImageSrc}
                  onChange={(e) => setNewImageSrc(e.target.value)}
                  placeholder="/uploads/... ou /youtube-video.mp4 ou https://..."
                  className="flex-1 bg-[#171715] border border-[#2b2b28] rounded-xl px-3.5 py-2.5 text-xs text-white font-mono focus:border-[color:var(--ui-accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="flex items-center gap-1.5 bg-[#20201d] hover:bg-[#2b2b28] text-white px-4 py-2.5 rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer border border-[#333] shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-[color:var(--ui-accent)]" />
                  <span>{isUploading ? 'Chargement...' : 'Uploader'}</span>
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,video/mp4,video/webm,video/quicktime"
                  className="hidden"
                />
              </div>
              <p className="text-[10.5px] font-mono text-[#666] mt-1.5 mb-0">
                Formats acceptés : Images (PNG, JPG, WebP, SVG) ou Vidéos (MP4, WebM, MOV jusqu’à 512 Mo).
              </p>
            </div>
              </div>

              {/* Colonne droite : bibliothèque de médias aérée */}
              <div className="lg:col-span-7 flex flex-col min-h-0">
              <label className="block text-[11px] font-mono text-[#8a8880] uppercase mb-2.5 flex items-center gap-1.5 shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-[color:var(--ui-accent)]" />
                <span>Bibliothèque de médias du site</span>
                {libraryItems && (
                  <span className="text-[#555] normal-case">
                    ({filteredLibrary.length}
                    {libraryItems.length !== filteredLibrary.length ? `/${libraryItems.length}` : ''})
                  </span>
                )}
              </label>

              {/* Recherche + filtres (Toutes / Images / Vidéos / Utilisées) */}
              <div className="flex items-center gap-2 mb-2.5 flex-wrap">
                <input
                  type="text"
                  value={libraryQuery}
                  onChange={(e) => setLibraryQuery(e.target.value)}
                  placeholder="Rechercher par nom ou extension…"
                  className="flex-1 min-w-[200px] bg-[#171715] border border-[#2b2b28] rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-[color:var(--ui-accent)] focus:outline-none"
                />
                <div className="flex rounded-lg overflow-hidden border border-[#2b2b28]">
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('all')}
                    className={`px-2.5 py-2 text-[10.5px] font-mono cursor-pointer transition-colors ${
                      libraryFilter === 'all'
                        ? 'bg-[color:var(--ui-accent)] text-[#080808] font-bold'
                        : 'bg-[#171715] text-[#8a8880] hover:text-white'
                    }`}
                  >
                    TOUS
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('image')}
                    className={`px-2.5 py-2 text-[10.5px] font-mono cursor-pointer transition-colors ${
                      libraryFilter === 'image'
                        ? 'bg-[color:var(--ui-accent)] text-[#080808] font-bold'
                        : 'bg-[#171715] text-[#8a8880] hover:text-white'
                    }`}
                  >
                    IMAGES
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('video')}
                    className={`px-2.5 py-2 text-[10.5px] font-mono cursor-pointer transition-colors ${
                      libraryFilter === 'video'
                        ? 'bg-[color:var(--ui-accent)] text-[#080808] font-bold'
                        : 'bg-[#171715] text-[#8a8880] hover:text-white'
                    }`}
                  >
                    VIDÉOS
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('used')}
                    className={`px-2.5 py-2 text-[10.5px] font-mono cursor-pointer transition-colors ${
                      libraryFilter === 'used'
                        ? 'bg-[color:var(--ui-accent)] text-[#080808] font-bold'
                        : 'bg-[#171715] text-[#8a8880] hover:text-white'
                    }`}
                  >
                    UTILISÉS
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-[260px] grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-5 gap-2.5 overflow-y-auto p-2 bg-[#141413] rounded-xl border border-[#222] [scrollbar-width:thin] content-start">
                {libraryLoading && (
                  <div className="col-span-3 sm:col-span-6 flex items-center justify-center gap-2 py-8 text-xs text-[#555] font-mono">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>CHARGEMENT DE LA BIBLIOTHÈQUE…</span>
                  </div>
                )}

                {!libraryLoading && filteredLibrary.length === 0 && (
                  <div className="col-span-3 sm:col-span-6 flex items-center justify-center py-8 text-xs text-[#555] font-mono text-center px-4">
                    {libraryFilter === 'used'
                      ? 'Aucun média utilisé ne correspond à la recherche.'
                      : libraryFilter === 'video'
                      ? 'Aucune vidéo ne correspond au filtre.'
                      : 'Aucun média dans la bibliothèque.'}
                  </div>
                )}

                {!libraryLoading &&
                  filteredLibrary.map((img) => {
                    const isVid = isMediaVideo(img.url) || img.type === 'video';
                    const used = isMediaUsed(img.url);
                    return (
                      <div
                        key={img.url}
                        onClick={() => setNewImageSrc(img.url)}
                        className={`relative rounded-xl overflow-hidden h-24 border transition-all cursor-pointer group bg-[#111] select-none ${
                          newImageSrc === img.url
                            ? 'border-[color:var(--ui-accent)] ring-2 ring-[rgba(var(--ui-accent-rgb),0.5)]'
                            : 'border-[#222] hover:border-[#444]'
                        }`}
                        title={used ? 'Média actuellement utilisé sur le site' : 'Média disponible (non utilisé)'}
                      >
                        {isVid ? (
                          <div className="relative w-full h-full bg-[#0a0a09] overflow-hidden flex items-center justify-center">
                            <video
                              src={`${img.url}#t=0.5`}
                              preload="metadata"
                              muted
                              playsInline
                              className="w-full h-full object-cover pointer-events-none group-hover:scale-105 transition-transform duration-300"
                            />
                            {/* Overlay sombre discret + icône play */}
                            <div className="absolute inset-0 bg-black/25 group-hover:bg-black/10 transition-colors flex items-center justify-center pointer-events-none">
                              <div className="w-5 h-5 rounded-full bg-black/60 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white/90 shadow">
                                <Play className="w-2.5 h-2.5 fill-current ml-0.5 text-[color:var(--ui-accent)]" />
                              </div>
                            </div>
                            {/* Badge VIDÉO discret en haut à droite */}
                            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-sm border border-[rgba(var(--ui-accent-rgb),0.4)] text-[color:var(--ui-accent)] text-[7.5px] font-mono font-bold tracking-wider">
                              VIDÉO
                            </span>
                          </div>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={img.url}
                            alt=""
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}

                        {/* Indicateur de statut : UTILISÉ ou NON UTILISÉ */}
                        {used ? (
                          <div
                            className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/80 backdrop-blur-sm border border-emerald-500/50 text-emerald-400 text-[8px] font-mono font-bold shadow z-10"
                            title="Ce média est utilisé sur le site (suppression protégée)"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>UTILISÉ</span>
                          </div>
                        ) : (
                          <div
                            className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm border border-white/10 text-zinc-400 text-[8px] font-mono opacity-0 group-hover:opacity-100 transition-opacity z-10"
                            title="Média non référencé sur le site"
                          >
                            <span>LIBRE</span>
                          </div>
                        )}

                        {/* Corbeille pour supprimer le fichier (avec protection si utilisé) */}
                        {used ? (
                          <div
                            className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-black/80 backdrop-blur-sm text-zinc-500 border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity z-10 cursor-not-allowed"
                            title="Média actuellement utilisé sur le site : suppression protégée"
                            onClick={(e) => {
                              e.stopPropagation();
                              showToast('Ce média est utilisé dans une section. Remplacez-le avant de pouvoir le supprimer.', 'error');
                            }}
                          >
                            <Lock className="w-3 h-3 text-zinc-400" />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteModal({ url: img.url, name: img.name });
                            }}
                            className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-black/80 hover:bg-red-950/80 text-zinc-400 hover:text-red-400 border border-white/10 hover:border-red-500/50 opacity-0 group-hover:opacity-100 transition-all z-10 cursor-pointer shadow"
                            title="Supprimer définitivement ce fichier"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>

              {libraryError && (
                <p className="mt-2 text-[10.5px] font-mono text-[#ff8a8a] shrink-0">
                  Bibliothèque serveur indisponible ({libraryError}) — médias de démonstration affichés.
                </p>
              )}
              </div>
            </div>

            {/* Dialogue de confirmation de suppression */}
            {confirmDeleteModal && (
              <div
                className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="bg-[#141413] border border-[#2b2b28] rounded-xl p-5 max-w-sm w-full text-white shadow-2xl font-mono text-xs">
                  <div className="flex items-center gap-2 text-red-400 font-bold mb-2">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Confirmer la suppression</span>
                  </div>
                  <p className="text-[#a0a09a] mb-4 leading-relaxed">
                    Voulez-vous supprimer définitivement ce média du stockage ? Cette action est irréversible.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteModal(null)}
                      className="px-3 py-1.5 rounded-lg border border-[#333] hover:bg-[#222] text-[#888] hover:text-white transition-colors cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMedia(confirmDeleteModal.url)}
                      disabled={deletingUrl === confirmDeleteModal.url}
                      className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {deletingUrl === confirmDeleteModal.url ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      <span>Supprimer</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

      {/* Actions */}
            <div className="flex items-center justify-end gap-3 px-7 py-4 border-t border-[#222220] bg-[#111110] shrink-0">
              <button
                type="button"
                onClick={() => setActiveImageTarget(null)}
                className="px-5 py-2.5 rounded-xl border border-[#2b2b28] bg-[#171715] hover:bg-[#222220] text-xs font-mono font-semibold text-[#c7c5be] hover:text-white transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleApplyImage()}
                disabled={isApplying}
                className="flex items-center gap-2 bg-[color:var(--ui-accent)] hover:bg-[color:var(--ui-accent-hover)] disabled:opacity-60 text-[#080808] font-mono font-bold text-xs px-6 py-2.5 rounded-xl transition-all cursor-pointer shadow-[0_0_15px_rgba(var(--ui-accent-rgb),0.25)]"
              >
                {isApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>
                  {isApplying
                    ? 'SAUVEGARDE…'
                    : isMediaVideo(newImageSrc)
                    ? 'APPLIQUER CETTE VIDÉO'
                    : 'APPLIQUER CE MÉDIA'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rectangle de sélection multiple (lasso) */}
      {marqueeRect && (
        <div
          data-cms-ui="true"
          className="fixed z-[290] pointer-events-none border-2 border-emerald-400 bg-emerald-400/15 rounded-sm"
          style={{
            left: marqueeRect.x,
            top: marqueeRect.y,
            width: marqueeRect.w,
            height: marqueeRect.h,
          }}
        />
      )}

      {/* Cadre vert de sélection de groupe avec poignée flèche 4 directions directement sur le cadre */}
      {isEditing && groupItems.length > 0 && groupBox && (
        <div
          data-cms-ui="true"
          className="fixed z-[270] pointer-events-none border-2 border-emerald-400/90 rounded"
          style={{
            left: groupBox.left - 6,
            top: groupBox.top - 6,
            width: groupBox.width + 12,
            height: groupBox.height + 12,
          }}
        >
          {/* Poignée de déplacement 4 directions sur le bord supérieur du carré vert */}
          <button
            type="button"
            data-cms-ui="true"
            onMouseDown={(downEv) => {
              downEv.preventDefault();
              downEv.stopPropagation();
              const startX = downEv.clientX;
              const startY = downEv.clientY;
              const startBox = { ...groupBox };
              let lastDx = 0;
              let lastDy = 0;

              const onMove = (moveEv: MouseEvent) => {
                lastDx = Math.round(moveEv.clientX - startX);
                lastDy = Math.round(moveEv.clientY - startY);
                for (const item of groupItems) {
                  const nx = item.baseOffsetX + lastDx;
                  const ny = item.baseOffsetY + lastDy;
                  if (window.getComputedStyle(item.el).display === 'inline') {
                    item.el.style.setProperty('display', 'inline-block', 'important');
                  }
                  item.el.style.setProperty('transform', `translate(${nx}px, ${ny}px)`, 'important');
                  item.el.setAttribute('data-cms-offset', '1');
                }
                setGroupBox({
                  ...startBox,
                  left: startBox.left + lastDx,
                  top: startBox.top + lastDy,
                });
              };

              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                if (lastDx === 0 && lastDy === 0) return;
                const updatedItems = groupItems.map((item) => {
                  const nx = item.baseOffsetX + lastDx;
                  const ny = item.baseOffsetY + lastDy;
                  updateElementStyle(item.sectionKey, item.elementKey, { offsetX: nx, offsetY: ny });
                  return { ...item, baseOffsetX: nx, baseOffsetY: ny };
                });
                setGroupItems(updatedItems);
                void persist(`Groupe (${updatedItems.length} éléments)`);
              };

              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
            title={`Déplacer le groupe (${groupItems.length} éléments)`}
            aria-label="Déplacer le groupe"
            className="pointer-events-auto absolute -top-3.5 left-1/2 -translate-x-1/2 w-7 h-7 rounded-md bg-emerald-500 text-black border border-emerald-300 shadow-lg flex items-center justify-center cursor-move hover:bg-emerald-400 transition-colors"
          >
            <Move className="w-4 h-4" />
          </button>

          {/* Bouton discret pour fermer la sélection */}
          <button
            type="button"
            data-cms-ui="true"
            onClick={(e) => {
              e.stopPropagation();
              for (const item of groupItems) {
                item.el.classList.remove('pixia-el-selected');
              }
              setGroupItems([]);
              setGroupBox(null);
            }}
            title="Fermer la sélection (Échap)"
            aria-label="Fermer la sélection"
            className="pointer-events-auto absolute -top-3 -right-3 w-6 h-6 rounded-full bg-[#111110] text-emerald-400 border border-emerald-400/80 shadow flex items-center justify-center cursor-pointer hover:bg-emerald-500 hover:text-black transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
