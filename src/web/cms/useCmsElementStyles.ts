'use client';

import { useEffect } from 'react';
import { useCms } from '@/lib/site-web/cms-context';
import { resolveElementStyleForDevice, useEffectiveViewportMode } from './responsive-mode';
import { CMS_SOURCE_LANG, normalizeLang } from '@/lib/site-web/cms-i18n';
import {
  CMS_LINK_KEY_ATTRIBUTE,
  forEachElementInSection,
  getRegisteredSections,
  subscribeSections,
} from './section-registry';
import { fluidFontSize } from './fluid-font-size';
import { isMediaVideo } from './media-utils';
import {
  computeOverlayBackground,
  hexToRgba,
  makeElementStyledId,
  resolveThemeColor,
  highSpecSelector,
  type ImageOverlayConfig,
} from './cms-style-utils';

export {
  computeOverlayBackground,
  hexToRgba,
  makeElementStyledId,
} from './cms-style-utils';
export type { ImageOverlayConfig } from './cms-style-utils';

/**
 * Styles d'élément persistés par la barre contextuelle.
 *
 * Stockage : `pages[pageId].sections[sectionKey]._elements[elementKey]`
 *   {
 *     fontSize, color, fontWeight, fontStyle, textDecoration, textAlign,
 *     backgroundColor, href,
 *     offsetX, offsetY
 *   }
 *
 * `offsetX` / `offsetY` sont appliqués en `transform: translate(...)` :
 * le flux responsive de la page n'est pas touché, rien ne devient absolu.
 *
 * Cet effet est monté dans `WebCmsBridge`, donc actif en édition ET en mode
 * public : sans cela, un style validé disparaîtrait pour les visiteurs et au
 * refresh. C'est le pendant DOM du travail de `updateSectionField`.
 */

export type ElementVisualState = {
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: string;
  borderStyle?: string;
  borderRadius?: string;
};

/**
 * Configuration de la bibliothèque d'effets et d'animations des boutons (Fonctionnalité 2)
 */
export type ButtonEffectType =
  | 'none'
  | 'signature'
  | 'lift'
  | 'glow'
  | 'shine'
  | 'fill'
  | 'scale'
  | 'border-glow'
  | 'slide'
  | 'pulse'
  | 'magnetic'
  | 'underline';

export type ButtonEffectConfig = {
  type: ButtonEffectType;
  intensity?: number; // 0 à 100, défaut: 60
  duration?: number; // ms, ex: 300
  color?: string; // Hex, ex: #C3F910
  amplitude?: number; // px, ex: 4
};

export type ElementStyle = {
  fontSize?: string;
  color?: string;
  fontWeight?: string;
  fontStyle?: string;
  textDecoration?: string;
  textTransform?: string;
  textAlign?: string;
  backgroundColor?: string;
  borderRadius?: string;
  borderColor?: string;
  borderWidth?: string;
  borderStyle?: string;
  padding?: string;
  text?: string;
  src?: string;
  mediaType?: 'image' | 'video';
  alt?: string;
  href?: string;
  target?: string;
  rel?: string;
  actionType?: string;
  width?: string;
  height?: string;
  minHeight?: string;
  /** Cadrage du viewport d'un média : `hidden` quand la fenêtre doit couper l'image. */
  overflow?: string;
  offsetX?: number;
  offsetY?: number;
  cloneOf?: string;
  hidden?: boolean;
  hover?: ElementVisualState;
  active?: ElementVisualState;
  overlay?: ImageOverlayConfig;
  buttonEffect?: ButtonEffectConfig;
};

/** Marque les transform posés par l'éditeur, pour ne toucher qu'aux nôtres. */
const OFFSET_MARK = 'data-cms-offset';

/**
 * Les deux spans du titre Hero Contact sont les seuls éléments du site où une
 * valeur CMS de largeur/hauteur enregistrée sur desktop (1280px) déborde du
 * conteneur et fait couper le texte par l'`overflow:hidden` du Hero.
 *
 * On ne touche PAS à la donnée enregistrée : en dessous de la largeur de
 * référence, on ignore uniquement les propriétés de BOÎTE (width, max-width,
 * height, min-height, display, box-sizing, transform). La couleur, la taille,
 * le poids, l'alignement, la casse et le texte restent ceux du CMS.
 */
const CONTACT_HERO_TITLE_CLASSES = ['ct-hero-title-main', 'ct-hero-title-accent'];
const CONTACT_HERO_LAYOUT_QUERY = '(max-width: 1279px)';

function isContactHeroTitle(el: HTMLElement): boolean {
  return CONTACT_HERO_TITLE_CLASSES.some((name) => el.classList.contains(name));
}

function shouldNeutralizeCmsLayout(el: HTMLElement): boolean {
  return (
    typeof window !== 'undefined' &&
    isContactHeroTitle(el) &&
    window.matchMedia(CONTACT_HERO_LAYOUT_QUERY).matches
  );
}

export const EMPTY_ELEMENT_STYLE: ElementStyle = {};

/**
 * Clé de texte par langue dans le sac `_elements`.
 */
export function elementTextKey(lang: string): string {
  return `text_${normalizeLang(lang)}`;
}

/** Résout le texte applicable pour une langue (langue active → legacy, jamais croisée). */
export function resolveElementText(style: ElementStyle | undefined, lang: string): string | undefined {
  if (!style) return undefined;
  const bag = style as Record<string, unknown>;
  const direct = bag[elementTextKey(lang)];
  if (typeof direct === 'string') return direct;
  return typeof bag.text === 'string' ? (bag.text as string) : undefined;
}

export function readElementStyle(
  sectionData: Record<string, unknown> | undefined,
  elementKey: string
): ElementStyle {
  const bag = sectionData?._elements as Record<string, ElementStyle> | undefined;
  return (bag && bag[elementKey]) || EMPTY_ELEMENT_STYLE;
}

/** Clé de destination propre à ce bouton, quand la section en déclare une. */
export function getElementLinkKey(el: HTMLElement | null | undefined): string | null {
  return el?.getAttribute?.(CMS_LINK_KEY_ATTRIBUTE) || null;
}

/** Ne garde que les propriétés de destination (href / target / rel). */
export function linkStyleFrom(style: Partial<ElementStyle> | undefined): ElementStyle {
  const link: ElementStyle = {};
  if (style?.href !== undefined) link.href = style.href;
  if (style?.target !== undefined) link.target = style.target;
  if (style?.rel !== undefined) link.rel = style.rel;
  return link;
}

/** Retire les propriétés de destination d'un style visuel. */
export function withoutLinkStyle(style: Partial<ElementStyle>): ElementStyle {
  const visual: ElementStyle = { ...style };
  delete visual.href;
  delete visual.target;
  delete visual.rel;
  return visual;
}


function isLightHexColor(colorStr?: string): boolean {
  if (!colorStr) return true;
  const c = colorStr.trim().toLowerCase();
  if (c === 'white' || c === '#fff' || c === '#ffffff') return true;
  if (c === 'black' || c === '#000' || c === '#000000' || c === 'transparent') return false;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const raw = hex[1].length === 3 ? hex[1].split('').map((x) => x + x).join('') : hex[1];
    const n = parseInt(raw, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 145;
  }
  const rgb = c.match(/\d+/g);
  if (rgb && rgb.length >= 3) {
    return 0.299 * Number(rgb[0]) + 0.587 * Number(rgb[1]) + 0.114 * Number(rgb[2]) > 145;
  }
  return true;
}

/**
 * Gère l'application de la couche visuelle d'overlay par-dessus un média
 */
function applyImageOverlay(el: HTMLElement, overlay: ImageOverlayConfig | undefined, styledId: string): void {
  if (typeof document === 'undefined') return;
  const overlayAttr = `[data-cms-overlay-for="${styledId}"]`;
  const isDirectMedia = el.tagName === 'IMG' || el.tagName === 'VIDEO';

  // Recherche d'un élément d'overlay existant
  let overlayEl: HTMLElement | null = isDirectMedia && el.parentElement
    ? (el.parentElement.querySelector(overlayAttr) as HTMLElement | null)
    : (el.querySelector(overlayAttr) as HTMLElement | null);

  if (overlay && overlay.enabled) {
    const bg = computeOverlayBackground(overlay);
    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.setAttribute('data-cms-overlay-for', styledId);
      overlayEl.setAttribute('data-cms-ignore', 'true');
      overlayEl.setAttribute('data-cms-ui', 'true');

      if (isDirectMedia && el.parentElement) {
        if (el.nextSibling) {
          el.parentElement.insertBefore(overlayEl, el.nextSibling);
        } else {
          el.parentElement.appendChild(overlayEl);
        }
      } else {
        el.appendChild(overlayEl);
      }
    }

    if (overlayEl) {
      overlayEl.style.position = 'absolute';
      overlayEl.style.inset = '0';
      overlayEl.style.pointerEvents = 'none';
      overlayEl.style.zIndex = '2';
      overlayEl.style.background = bg;
      overlayEl.style.transition = 'background 0.2s ease-in-out';

      // S'assurer que le conteneur englobant a un positionnement relatif pour caler l'overlay
      const hostEl = isDirectMedia ? el.parentElement : el;
      if (hostEl) {
        const computedPos = window.getComputedStyle(hostEl).position;
        if (computedPos === 'static') {
          hostEl.style.position = 'relative';
        }
      }
    }
  } else {
    // Désactivé : supprimer immédiatement la couche
    if (overlayEl) {
      overlayEl.remove();
    }
  }
}

const dynamicRulesMap = new Map<string, string>();

function updateDynamicStylesheet(): void {
  if (typeof document === 'undefined') return;
  let styleTag = document.getElementById('cms-element-dynamic-styles') as HTMLStyleElement | null;
  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'cms-element-dynamic-styles';
    document.head.appendChild(styleTag);
  }
  let css = '';
  dynamicRulesMap.forEach((rule) => {
    css += rule + '\n';
  });
  styleTag.textContent = css;
}

export function registerElementDynamicStyles(styledId: string, style: ElementStyle): void {
  if (typeof document === 'undefined') return;

  const hasHover = Boolean(style.hover && Object.keys(style.hover).length > 0);
  const hasActive = Boolean(style.active && Object.keys(style.active).length > 0);
  const hasButtonEffect = Boolean(style.buttonEffect && style.buttonEffect.type && style.buttonEffect.type !== 'none');
  const hasExplicitNoEffect = style.buttonEffect?.type === 'none';

  // Propriétés de l'état Normal qui doivent passer par le stylesheet (pas inline)
  // afin que hover/active puissent les écraser via CSS.
  // RÈGLE CRITIQUE : les styles inline ont une spécificité supérieure à toute
  // règle stylesheet même avec !important, donc on déplace ces 4 propriétés
  // dans le stylesheet dès qu'un styledId existe.
  const hasNormalColor = Boolean(style.color);
  const hasNormalBg = Boolean(style.backgroundColor);
  const hasNormalBorderColor = Boolean(style.borderColor);
  const hasNormalBorderRadius = Boolean(style.borderRadius);
  const hasNormalBorderWidth = Boolean(style.borderWidth);

  const hasNormalOverridable = hasNormalColor || hasNormalBg || hasNormalBorderColor || hasNormalBorderRadius || hasNormalBorderWidth;

  if (!hasHover && !hasActive && !hasNormalOverridable && !hasButtonEffect && !hasExplicitNoEffect) {
    if (dynamicRulesMap.has(styledId)) {
      dynamicRulesMap.delete(styledId);
      updateDynamicStylesheet();
    }
    return;
  }

  let rules = '';

  // Sélecteurs à haute spécificité pour surclasser les règles !important
  // globales du site public (ex: a:hover !important).
  const base = highSpecSelector(styledId);
  const baseHover = highSpecSelector(styledId, ':hover');
  const baseActive = highSpecSelector(styledId, ':active');
  const baseHoverStar = highSpecSelector(styledId, ':hover *');
  const baseActiveStar = highSpecSelector(styledId, ':active *');
  const previewHover = highSpecSelector(styledId, '[data-cms-preview-state="hover"]');
  const previewActive = highSpecSelector(styledId, '[data-cms-preview-state="active"]');
  const previewHoverStar = highSpecSelector(styledId, '[data-cms-preview-state="hover"] *');
  const previewActiveStar = highSpecSelector(styledId, '[data-cms-preview-state="active"] *');

  // ── État Normal : injecté dans le stylesheet pour permettre l'override hover/active ──
  if (hasNormalOverridable || hasHover || hasActive || hasButtonEffect) {
    rules += `${base} {\n`;
    if (hasNormalColor) {
      const c = resolveThemeColor(style.color);
      rules += `  color: ${c} !important;\n`;
    }
    if (hasNormalBg) {
      const bg = resolveThemeColor(style.backgroundColor);
      rules += `  background-color: ${bg} !important;\n`;
    }
    if (hasNormalBorderColor) {
      const bc = resolveThemeColor(style.borderColor);
      rules += `  border-color: ${bc} !important;\n`;
    }
    if (hasNormalBorderWidth) {
      rules += `  border-width: ${style.borderWidth} !important;\n`;
      rules += `  border-style: ${style.borderStyle || 'solid'} !important;\n`;
    }
    if (hasNormalBorderRadius) rules += `  border-radius: ${style.borderRadius} !important;\n`;
    if (hasHover || hasActive || hasButtonEffect) {
      rules += `  transition: color 0.2s ease-in-out, background-color 0.2s ease-in-out, border-color 0.2s ease-in-out, border-radius 0.2s ease-in-out, transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease-in-out, gap 0.2s ease-in-out !important;\n`;
    }
    rules += `}\n`;
  }

  // ── Neutralisation explicite si l'utilisateur a choisi « Aucun effet » ──
  if (hasExplicitNoEffect) {
    rules += `${base}::before, ${base}::after {\n`;
    rules += `  content: none !important;\n`;
    rules += `  display: none !important;\n`;
    rules += `}\n`;
    rules += `${baseHover}, ${previewHover}, ${baseActive}, ${previewActive} {\n`;
    rules += `  transform: none !important;\n`;
    rules += `  box-shadow: none !important;\n`;
    rules += `  animation: none !important;\n`;
    rules += `}\n`;
  }

  // ── Bibliothèque d'effets de boutons (Fonctionnalité 2) ──
  if (hasButtonEffect && style.buttonEffect) {
    const eff = style.buttonEffect;
    const intensity = eff.intensity ?? 60; // 0 à 100
    const duration = eff.duration ?? 300; // ms
    const effectColor = (eff.color?.toUpperCase() === '#C3F910' ? 'var(--accent, var(--ui-accent))' : eff.color) || 'var(--accent, var(--ui-accent))';
    const amp = eff.amplitude ?? 4; // px
    const needsClip = eff.type === 'shine' || eff.type === 'fill' || eff.type === 'magnetic';

    rules += `${base} {\n`;
    rules += `  position: relative !important;\n`;
    rules += `  isolation: isolate !important;\n`;
    if (needsClip) rules += `  overflow: hidden !important;\n`;
    rules += `  transition-duration: ${duration}ms !important;\n`;
    rules += `}\n`;
    rules += `${base}::before, ${base}::after {\n`;
    rules += `  content: none !important;\n`;
    rules += `  display: none !important;\n`;
    rules += `}\n`;
    rules += `${base} > * {\n`;
    rules += `  position: relative !important;\n`;
    rules += `  z-index: 2 !important;\n`;
    rules += `}\n`;

    // Priorité à la couleur de texte personnalisée de l'utilisateur en mode hover,
    // sinon contraste automatique (texte foncé sur fond clair, texte clair sur fond foncé).
    const userHoverColor = style.hover?.color;
    const autoFillContrast = userHoverColor || (isLightHexColor(eff.color || '#C3F910') ? '#080808' : '#ffffff');

    switch (eff.type) {
      case 'signature': {
        // PIXIATECH Experience — Signature Effect (Section 10)
        // Expansion du gap / poussée de la flèche, halo lime, élévation subtile et retour élastique
        rules += `${base} {\n`;
        rules += `  display: inline-flex !important;\n`;
        rules += `  align-items: center !important;\n`;
        rules += `  gap: 12px !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  gap: ${12 + amp}px !important;\n`;
        rules += `  transform: translateY(-2px) !important;\n`;
        rules += `  box-shadow: 0 0 ${Math.round(intensity * 0.3 + 8)}px ${hexToRgba(eff.color || '#C3F910', Math.min(100, intensity * 0.8 + 20))} !important;\n`;
        if (userHoverColor) rules += `  color: ${userHoverColor} !important;\n`;
        rules += `}\n`;
        if (userHoverColor) {
          rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor} !important; }\n`;
        }
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: translateY(0) scale(0.97) !important;\n`;
        rules += `  box-shadow: 0 0 6px ${hexToRgba(eff.color || '#C3F910', 40)} !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'lift': {
        // Soulèvement au survol avec ombre portée
        const shadowY = Math.round(amp * 1.5 + 3);
        const shadowBlur = Math.round(amp * 2.5 + 8);
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  transform: translateY(-${amp}px) !important;\n`;
        rules += `  box-shadow: 0 ${shadowY}px ${shadowBlur}px rgba(0, 0, 0, ${(intensity * 0.005 + 0.2).toFixed(2)}) !important;\n`;
        if (userHoverColor) rules += `  color: ${userHoverColor} !important;\n`;
        rules += `}\n`;
        if (userHoverColor) {
          rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor} !important; }\n`;
        }
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: translateY(-1px) scale(0.98) !important;\n`;
        rules += `  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'glow': {
        // Halo lumineux
        const blur = Math.round((intensity / 100) * 26 + 8);
        const spread = Math.round((intensity / 100) * 4 + 1);
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  box-shadow: 0 0 ${blur}px ${spread}px ${hexToRgba(eff.color || '#C3F910', Math.min(100, intensity * 0.8 + 25))} !important;\n`;
        if (userHoverColor) rules += `  color: ${userHoverColor} !important;\n`;
        rules += `}\n`;
        if (userHoverColor) {
          rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor} !important; }\n`;
        }
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  box-shadow: 0 0 ${Math.round(blur * 0.5)}px ${hexToRgba(eff.color || '#C3F910', 50)} !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'shine': {
        // Effet "Curtain closing" (dev.to / shubhamtiwari909) :
        // Deux demi-rideaux se referment derrière le texte depuis la gauche et la droite
        rules += `${base}::before {\n`;
        rules += `  content: '' !important;\n`;
        rules += `  display: block !important;\n`;
        rules += `  position: absolute !important;\n`;
        rules += `  top: 0 !important;\n`;
        rules += `  bottom: 0 !important;\n`;
        rules += `  left: 0 !important;\n`;
        rules += `  width: 0 !important;\n`;
        rules += `  background-color: ${effectColor} !important;\n`;
        rules += `  transition: width ${duration}ms cubic-bezier(0.16, 1, 0.3, 1) !important;\n`;
        rules += `  z-index: -1 !important;\n`;
        rules += `  pointer-events: none !important;\n`;
        rules += `}\n`;
        rules += `${base}::after {\n`;
        rules += `  content: '' !important;\n`;
        rules += `  display: block !important;\n`;
        rules += `  position: absolute !important;\n`;
        rules += `  top: 0 !important;\n`;
        rules += `  bottom: 0 !important;\n`;
        rules += `  right: 0 !important;\n`;
        rules += `  width: 0 !important;\n`;
        rules += `  background-color: ${effectColor} !important;\n`;
        rules += `  transition: width ${duration}ms cubic-bezier(0.16, 1, 0.3, 1) !important;\n`;
        rules += `  z-index: -1 !important;\n`;
        rules += `  pointer-events: none !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}::before, ${previewHover}::before {\n`;
        rules += `  width: 51% !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}::after, ${previewHover}::after {\n`;
        rules += `  width: 51% !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  color: ${autoFillContrast} !important;\n`;
        rules += `  box-shadow: 0 0 ${Math.round(intensity * 0.2 + 8)}px ${hexToRgba(eff.color || '#C3F910', 45)} !important;\n`;
        rules += `}\n`;
        rules += `${baseHoverStar}, ${previewHoverStar} {\n`;
        rules += `  color: ${autoFillContrast} !important;\n`;
        rules += `}\n`;
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.97) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'fill': {
        // Effet "Slide transition" montant (dev.to / shubhamtiwari909) :
        // Le fond monte du bas vers le haut derrière le texte
        rules += `${base}::before {\n`;
        rules += `  content: '' !important;\n`;
        rules += `  display: block !important;\n`;
        rules += `  position: absolute !important;\n`;
        rules += `  left: 0 !important;\n`;
        rules += `  right: 0 !important;\n`;
        rules += `  bottom: 0 !important;\n`;
        rules += `  height: 0 !important;\n`;
        rules += `  background-color: ${effectColor} !important;\n`;
        rules += `  transition: height ${duration}ms cubic-bezier(0.16, 1, 0.3, 1) !important;\n`;
        rules += `  z-index: -1 !important;\n`;
        rules += `  pointer-events: none !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}::before, ${previewHover}::before {\n`;
        rules += `  height: 100% !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  color: ${autoFillContrast} !important;\n`;
        rules += `  border-color: ${effectColor} !important;\n`;
        rules += `  box-shadow: 0 0 ${Math.round(intensity * 0.25 + 6)}px ${hexToRgba(eff.color || '#C3F910', 40)} !important;\n`;
        rules += `}\n`;
        rules += `${baseHoverStar}, ${previewHoverStar} {\n`;
        rules += `  color: ${autoFillContrast} !important;\n`;
        rules += `}\n`;
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.97) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'scale': {
        // Effet "Multicolor transition" (dev.to / shubhamtiwari909) :
        // Dégradé arc-en-ciel vibrant + agrandissement dynamique
        const sc = (1 + (amp / 100) * (intensity / 50)).toFixed(3);
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  background: linear-gradient(90deg, ${effectColor}, #00e5ff, #ff6ec7) !important;\n`;
        rules += `  color: ${autoFillContrast} !important;\n`;
        rules += `  border-color: transparent !important;\n`;
        rules += `  transform: scale(${sc}) !important;\n`;
        rules += `  box-shadow: 0 0 ${Math.round(intensity * 0.3 + 10)}px rgba(var(--ui-accent-rgb), 0.5) !important;\n`;
        rules += `}\n`;
        rules += `${baseHoverStar}, ${previewHoverStar} {\n`;
        rules += `  color: ${autoFillContrast} !important;\n`;
        rules += `}\n`;
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.98) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'border-glow': {
        // Effet "Multi-color border hover" (dev.to / shubhamtiwari909) :
        // Bordure multicolore vibrante tournante avec halo néon
        const glowB = Math.round((intensity / 100) * 16 + 6);
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  border: 2px solid transparent !important;\n`;
        rules += `  background: linear-gradient(#0e0e0d, #0e0e0d) padding-box, linear-gradient(90deg, ${effectColor}, #00e5ff, #ff6ec7, ${effectColor}) border-box !important;\n`;
        rules += `  box-shadow: 0 0 ${glowB}px ${hexToRgba(eff.color || '#C3F910', 60)}, inset 0 0 8px ${hexToRgba(eff.color || '#C3F910', 25)} !important;\n`;
        rules += `  color: ${userHoverColor || '#ffffff'} !important;\n`;
        rules += `}\n`;
        rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor || '#ffffff'} !important; }\n`;
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.98) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'slide': {
        // Effet "Slide transition & Star accent" (dev.to / shubhamtiwari909) :
        // Déplacement latéral fluide avec sur-accentuation du tracking
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  transform: translateX(${amp * 1.5}px) !important;\n`;
        rules += `  letter-spacing: 0.12em !important;\n`;
        rules += `  box-shadow: -4px 0 12px ${hexToRgba(eff.color || '#C3F910', 35)} !important;\n`;
        if (userHoverColor) rules += `  color: ${userHoverColor} !important;\n`;
        rules += `}\n`;
        if (userHoverColor) {
          rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor} !important; }\n`;
        }
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: translateX(${Math.max(1, Math.round(amp / 2))}px) scale(0.98) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'pulse': {
        // Effet "Pulse Ring" :
        // Pulsation continue avec double ring lumineux expansif
        const pulseSc = (1 + (amp / 100) * (intensity / 100)).toFixed(3);
        const animName = `pxt_pulse_${styledId}`;
        rules += `@keyframes ${animName} {\n`;
        rules += `  0%, 100% { transform: scale(1); box-shadow: 0 0 0 0px ${hexToRgba(eff.color || '#C3F910', 50)}; }\n`;
        rules += `  50% { transform: scale(${pulseSc}); box-shadow: 0 0 0 6px ${hexToRgba(eff.color || '#C3F910', 30)}, 0 0 0 12px ${hexToRgba(eff.color || '#C3F910', 10)}; }\n`;
        rules += `}\n`;
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  animation: ${animName} ${Math.max(500, duration * 3)}ms ease-in-out infinite !important;\n`;
        if (userHoverColor) rules += `  color: ${userHoverColor} !important;\n`;
        rules += `}\n`;
        if (userHoverColor) {
          rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor} !important; }\n`;
        }
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.97) !important;\n`;
        rules += `  animation: none !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'magnetic': {
        // Déplacement subtil vers le curseur et shimmer latéral
        rules += `${base}::after {\n`;
        rules += `  content: '' !important;\n`;
        rules += `  display: block !important;\n`;
        rules += `  position: absolute !important;\n`;
        rules += `  top: 0 !important;\n`;
        rules += `  left: -100% !important;\n`;
        rules += `  width: 50% !important;\n`;
        rules += `  height: 100% !important;\n`;
        rules += `  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.35), transparent) !important;\n`;
        rules += `  transform: skewX(-20deg) !important;\n`;
        rules += `  transition: left ${Math.round(duration * 1.5)}ms ease !important;\n`;
        rules += `  pointer-events: none !important;\n`;
        rules += `  z-index: 1 !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}::after, ${previewHover}::after {\n`;
        rules += `  left: 150% !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  transform: translateY(-${amp}px) scale(1.02) !important;\n`;
        rules += `  box-shadow: 2px -2px 14px ${hexToRgba(eff.color || '#C3F910', 40)} !important;\n`;
        if (userHoverColor) rules += `  color: ${userHoverColor} !important;\n`;
        rules += `}\n`;
        if (userHoverColor) {
          rules += `${baseHoverStar}, ${previewHoverStar} { color: ${userHoverColor} !important; }\n`;
        }
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.98) !important;\n`;
        rules += `}\n`;
        break;
      }

      case 'underline': {
        // Double soulignement animé (première barre franche + seconde barre fine décalée)
        const lineH = Math.max(2, Math.round(amp / 2));
        rules += `${base}::after {\n`;
        rules += `  content: '' !important;\n`;
        rules += `  display: block !important;\n`;
        rules += `  position: absolute !important;\n`;
        rules += `  bottom: 3px !important;\n`;
        rules += `  left: 0 !important;\n`;
        rules += `  width: 0 !important;\n`;
        rules += `  height: ${lineH}px !important;\n`;
        rules += `  background-color: ${effectColor} !important;\n`;
        rules += `  transition: width ${duration}ms cubic-bezier(0.16, 1, 0.3, 1) !important;\n`;
        rules += `  pointer-events: none !important;\n`;
        rules += `  z-index: 2 !important;\n`;
        rules += `}\n`;
        rules += `${base}::before {\n`;
        rules += `  content: '' !important;\n`;
        rules += `  display: block !important;\n`;
        rules += `  position: absolute !important;\n`;
        rules += `  bottom: 0px !important;\n`;
        rules += `  right: 0 !important;\n`;
        rules += `  width: 0 !important;\n`;
        rules += `  height: 1px !important;\n`;
        rules += `  background-color: ${hexToRgba(eff.color || '#C3F910', 55)} !important;\n`;
        rules += `  transition: width ${Math.round(duration * 1.3)}ms cubic-bezier(0.16, 1, 0.3, 1) !important;\n`;
        rules += `  pointer-events: none !important;\n`;
        rules += `  z-index: 2 !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}::after, ${previewHover}::after {\n`;
        rules += `  width: 100% !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}::before, ${previewHover}::before {\n`;
        rules += `  width: 75% !important;\n`;
        rules += `}\n`;
        rules += `${baseHover}, ${previewHover} {\n`;
        rules += `  color: ${userHoverColor || effectColor} !important;\n`;
        rules += `}\n`;
        rules += `${baseHoverStar}, ${previewHoverStar} {\n`;
        rules += `  color: ${userHoverColor || effectColor} !important;\n`;
        rules += `}\n`;
        rules += `${baseActive}, ${previewActive} {\n`;
        rules += `  transform: scale(0.98) !important;\n`;
        rules += `}\n`;
        break;
      }
    }

    // Préférence système de réduction de mouvement
    rules += `@media (prefers-reduced-motion: reduce) {\n`;
    rules += `  ${base}, ${base}::after, ${base}::before, ${baseHover}, ${previewHover} {\n`;
    rules += `    transition: none !important;\n`;
    rules += `    animation: none !important;\n`;
    rules += `    transform: none !important;\n`;
    rules += `  }\n`;
    rules += `}\n`;
  }

  // ── État Hover ──
  if (hasHover && style.hover) {
    const h = style.hover;
    const resolvedHoverBg = h.backgroundColor ? resolveThemeColor(h.backgroundColor) : undefined;
    const autoHoverText = h.color
      ? resolveThemeColor(h.color)
      : resolvedHoverBg
        ? (isLightHexColor(resolvedHoverBg) ? '#080808' : '#ffffff')
        : undefined;
    rules += `${baseHover}, ${previewHover} {\n`;
    if (autoHoverText) rules += `  color: ${autoHoverText} !important;\n`;
    if (resolvedHoverBg) rules += `  background-color: ${resolvedHoverBg} !important;\n`;
    if (h.borderColor) rules += `  border-color: ${resolveThemeColor(h.borderColor)} !important;\n`;
    if (h.borderWidth) {
      rules += `  border-width: ${h.borderWidth} !important;\n`;
      rules += `  border-style: ${h.borderStyle || 'solid'} !important;\n`;
    }
    if (h.borderRadius) rules += `  border-radius: ${h.borderRadius} !important;\n`;
    rules += `}\n`;
    // Propagation aux enfants textuels (span, strong, em, a, p, etc.)
    if (autoHoverText) {
      rules += `${baseHoverStar}, ${previewHoverStar} { color: inherit !important; }\n`;
    }
  }

  // ── État Active (Clic) ──
  if (hasActive && style.active) {
    const a = style.active;
    rules += `${baseActive}, ${previewActive} {\n`;
    if (a.color) rules += `  color: ${a.color} !important;\n`;
    if (a.backgroundColor) rules += `  background-color: ${a.backgroundColor} !important;\n`;
    if (a.borderColor) rules += `  border-color: ${a.borderColor} !important;\n`;
    if (a.borderWidth) {
      rules += `  border-width: ${a.borderWidth} !important;\n`;
      rules += `  border-style: ${a.borderStyle || 'solid'} !important;\n`;
    }
    if (a.borderRadius) rules += `  border-radius: ${a.borderRadius} !important;\n`;
    rules += `}\n`;
    // Propagation aux enfants textuels
    if (a.color) {
      rules += `${baseActiveStar}, ${previewActiveStar} { color: inherit !important; }\n`;
    }
  }

  dynamicRulesMap.set(styledId, rules);
  updateDynamicStylesheet();
}

export function removeElementDynamicStyles(styledId: string): void {
  if (dynamicRulesMap.has(styledId)) {
    dynamicRulesMap.delete(styledId);
    updateDynamicStylesheet();
  }
}

/** Applique un style d'élément sur le nœud DOM correspondant. */
export function applyElementStyle(el: HTMLElement, style: ElementStyle, lang?: string, elementStyledId?: string): void {
  if (style.hidden) {
    el.style.display = 'none';
    el.setAttribute('data-cms-hidden', 'true');
    return;
  }
  if (el.getAttribute('data-cms-hidden') === 'true') {
    el.removeAttribute('data-cms-hidden');
    if (el.style.display === 'none') el.style.removeProperty('display');
  }
  const neutralizeLayout = shouldNeutralizeCmsLayout(el);
  const reactManaged = (el.getAttribute('data-cms-react-managed') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const skipLayout = reactManaged.includes('layout');
  const resolvedText = resolveElementText(style, lang || CMS_SOURCE_LANG);
  // Ne jamais écraser un conteneur qui possède des enfants structurels (img, div, etc.) :
  // seuls les nœuds feuilles (ou ne contenant que des <br>) peuvent recevoir textContent.
  // Si l'élément est déjà piloté par React (data-cms-react-managed="text"), ne pas patcher textContent.
  const hasStructuralChildren = Array.from(el.children).some((child) => child.tagName !== 'BR');
  if (
    resolvedText !== undefined &&
    !hasStructuralChildren &&
    !reactManaged.includes('text') &&
    !el.isContentEditable &&
    el.textContent !== resolvedText
  ) {
    el.textContent = resolvedText;
  }
  // Un texte CMS issu d'un titre coupé par un `<br>` est enregistré avec un
  // saut de ligne (`\n`). Sans `white-space: pre-line`, `textContent` écraserait
  // les deux lignes en une seule à l'affichage public.
  if (resolvedText !== undefined && /[\r\n]/.test(resolvedText)) {
    el.style.setProperty('white-space', 'pre-line');
    el.setAttribute('data-cms-multiline', '1');
  } else if (el.getAttribute('data-cms-multiline') === '1') {
    el.style.removeProperty('white-space');
    el.removeAttribute('data-cms-multiline');
  }
  if (!reactManaged.includes('src')) {
    if (style.src !== undefined && style.src !== '') {
      if (!el.hasAttribute('data-cms-orig-src')) {
        el.setAttribute('data-cms-orig-src', el.getAttribute('src') ?? '');
      }
      if (el.getAttribute('src') !== style.src) {
        el.setAttribute('src', style.src);
        if (el.tagName === 'IMG') {
          (el as HTMLImageElement).src = style.src;
        } else if (el.tagName === 'VIDEO') {
          (el as HTMLVideoElement).src = style.src;
          try {
            (el as HTMLVideoElement).play().catch(() => {});
          } catch {}
        }
      }
    } else if (el.hasAttribute('data-cms-orig-src')) {
      const origSrc = el.getAttribute('data-cms-orig-src') || '';
      el.removeAttribute('data-cms-orig-src');
      if (origSrc && el.getAttribute('src') !== origSrc) {
        el.setAttribute('src', origSrc);
        if (el.tagName === 'IMG') (el as HTMLImageElement).src = origSrc;
        else if (el.tagName === 'VIDEO') (el as HTMLVideoElement).src = origSrc;
      }
    }
  }
  if (style.alt !== undefined) el.setAttribute('alt', style.alt);
  // La donnée enregistrée (px) reste la référence desktop ; on la rend fluide
  // à l'affichage via `--cms-text-scale` (1 en desktop, réduite en mobile).
  if (style.fontSize !== undefined) el.style.fontSize = fluidFontSize(style.fontSize);
  if (style.fontWeight !== undefined) el.style.fontWeight = style.fontWeight;
  if (style.fontStyle !== undefined) el.style.fontStyle = style.fontStyle;
  if (style.textDecoration !== undefined) el.style.textDecoration = style.textDecoration;
  if (style.textTransform !== undefined) el.style.textTransform = style.textTransform;
  if (style.textAlign !== undefined) {
    el.style.textAlign = style.textAlign;
    // Alignement horizontal de l'objet/bloc dans son conteneur (blocs, flex, grid, médias, groupes)
    if (style.textAlign === 'left') {
      el.style.marginLeft = '0px';
      el.style.marginRight = 'auto';
      el.style.alignSelf = 'flex-start';
      el.style.justifySelf = 'start';
    } else if (style.textAlign === 'center') {
      el.style.marginLeft = 'auto';
      el.style.marginRight = 'auto';
      el.style.alignSelf = 'center';
      el.style.justifySelf = 'center';
    } else if (style.textAlign === 'right') {
      el.style.marginLeft = 'auto';
      el.style.marginRight = '0px';
      el.style.alignSelf = 'flex-end';
      el.style.justifySelf = 'end';
    } else {
      el.style.removeProperty('margin-left');
      el.style.removeProperty('margin-right');
      el.style.removeProperty('align-self');
      el.style.removeProperty('justify-self');
    }
  }
  if (style.padding !== undefined) el.style.padding = style.padding;
  if (skipLayout) {
    // Propriétés de boîte et de décalage pilotées par React : ne ni poser ni supprimer.
  } else if (neutralizeLayout) {
    // Titre Hero Contact sur écran étroit : on rend la main au CSS du composant
    // (`display:inline`, hauteur naturelle) pour que le texte se répartisse sur
    // plusieurs lignes au lieu d'être coupé. Les autres propriétés CMS posées
    // plus haut (police, couleur, alignement, casse…) restent inchangées.
    el.style.removeProperty('height');
    el.style.removeProperty('min-height');
    el.style.removeProperty('width');
    el.style.removeProperty('max-width');
    el.style.removeProperty('box-sizing');
    el.style.removeProperty('display');
  } else if (style.height !== undefined && style.height !== '' && style.height !== 'auto') {
    if (typeof window !== 'undefined' && window.getComputedStyle(el).display === 'inline') {
      el.style.setProperty('display', 'inline-block', 'important');
    }
    el.style.setProperty('height', style.height, 'important');
    el.style.setProperty('min-height', style.height, 'important');
    el.style.boxSizing = 'border-box';
  } else {
    el.style.removeProperty('height');
    el.style.removeProperty('min-height');
    if (!style.width && !style.padding && el.style.display === 'inline-block') {
      el.style.removeProperty('display');
    }
  }
  if (!skipLayout && !neutralizeLayout && style.width !== undefined && style.width !== '') {
    if (typeof window !== 'undefined' && window.getComputedStyle(el).display === 'inline') {
      el.style.setProperty('display', 'inline-block', 'important');
    }
    el.style.setProperty('width', style.width, 'important');
    el.style.setProperty('max-width', style.width, 'important');
    el.style.boxSizing = 'border-box';
    if (el.parentElement && (el.parentElement.tagName === 'P' || el.parentElement.classList.contains('ct-hero-lede'))) {
      el.parentElement.style.setProperty('max-width', style.width, 'important');
    }
  } else if (!skipLayout && !neutralizeLayout && (style.width === '' || style.width === undefined)) {
    el.style.removeProperty('width');
    el.style.removeProperty('max-width');
    el.style.removeProperty('box-sizing');
    if (el.parentElement && (el.parentElement.tagName === 'P' || el.parentElement.classList.contains('ct-hero-lede'))) {
      el.parentElement.style.removeProperty('max-width');
    }
  }

  // Viewport d'un média : le contenu doit être coupé aux limites du cadre quand
  // on le réduit. On ne touche à `overflow` que si c'est bien le CMS qui l'a posé.
  if (style.overflow !== undefined) {
    el.style.setProperty('overflow', style.overflow, 'important');
    el.setAttribute('data-cms-overflow', '1');
  } else if (el.getAttribute('data-cms-overflow') === '1') {
    el.style.removeProperty('overflow');
    el.removeAttribute('data-cms-overflow');
  }

  // Propriétés qui peuvent être surchargées par hover/active :
  // on les applique en inline SEULEMENT s'il n'y a pas de hover ni de active
  // (pas de conflit de spécificité). Sinon, elles passent dans le stylesheet
  // via registerElementDynamicStyles() plus bas dans cette fonction.
  const hasStateOverrides = Boolean(style.hover || style.active);
  const resolvedStyledId = elementStyledId || el.getAttribute('data-cms-styled-id') || '';
  const useStylesheet = hasStateOverrides || Boolean(resolvedStyledId);

  if (!useStylesheet) {
    // Pas de hover/active → inline direct (comportement historique préservé)
    if (style.color !== undefined) {
      el.style.color = resolveThemeColor(style.color) || style.color;
    }
    if (style.backgroundColor !== undefined) {
      el.style.backgroundColor = resolveThemeColor(style.backgroundColor) || style.backgroundColor;
    }
    if (style.borderRadius !== undefined) el.style.borderRadius = style.borderRadius;
    if (style.borderColor !== undefined) {
      el.style.borderColor = resolveThemeColor(style.borderColor) || style.borderColor;
    }
    if (style.borderWidth !== undefined) {
      el.style.borderWidth = style.borderWidth;
      el.style.borderStyle = style.borderStyle || 'solid';
    }
  } else {
    // Hover/active présents → on RETIRE les styles inline conflictuels
    // uniquement si le CMS gère la propriété (sinon on préserve le style React du composant).
    if (style.color !== undefined || style.hover?.color || style.active?.color) {
      el.style.removeProperty('color');
    }
    if (style.backgroundColor !== undefined || style.hover?.backgroundColor || style.active?.backgroundColor) {
      el.style.removeProperty('background-color');
    }
    if (style.borderColor !== undefined || style.hover?.borderColor || style.active?.borderColor) {
      el.style.removeProperty('border-color');
    }
    if (style.borderRadius !== undefined || style.hover?.borderRadius || style.active?.borderRadius) {
      el.style.removeProperty('border-radius');
    }
    // NB: borderWidth/borderStyle ne sont pas override-ables par pseudo-class
    // dans le même sélecteur, donc on les laisse inline si aucun hover override.
    const hoverHasBorder = Boolean(style.hover?.borderWidth);
    const activeHasBorder = Boolean(style.active?.borderWidth);
    if (!hoverHasBorder && !activeHasBorder) {
      if (style.borderWidth !== undefined) {
        el.style.borderWidth = style.borderWidth;
        el.style.borderStyle = style.borderStyle || 'solid';
      }
    } else {
      el.style.removeProperty('border-width');
      el.style.removeProperty('border-style');
    }
  }

  // Gestion universelle des liens & boutons
  const anchor = el.tagName === 'A' ? (el as HTMLAnchorElement) : (el.closest('a') as HTMLAnchorElement | null);
  if (style.href !== undefined) {
    if (anchor) {
      anchor.setAttribute('href', style.href);
      if (style.target !== undefined) anchor.setAttribute('target', style.target);
      if (style.rel !== undefined) anchor.setAttribute('rel', style.rel);
      if (anchor.getAttribute('target') === '_blank' && !anchor.getAttribute('rel')) {
        anchor.setAttribute('rel', 'noopener noreferrer');
      }
    } else {
      // Pour les éléments boutons ou conteneurs cliquables sans balise <a>
      el.setAttribute('data-href', style.href);
      if (style.target) el.setAttribute('data-target', style.target);
      const btnObj = el as unknown as Record<string, unknown>;
      btnObj.__cmsHref = style.href;
      btnObj.__cmsTarget = style.target || '_self';

      if (!btnObj.__cmsNavAttached && !style.href.startsWith('action:')) {
        btnObj.__cmsNavAttached = true;
        el.addEventListener('click', (e) => {
          // Si on est en mode édition CMS, on n'exécute pas la navigation au clic
          if (document.body.classList.contains('cms-editing') || (window as unknown as Record<string, unknown>).__CMS_IS_EDITING__) {
            return;
          }
          const destination = btnObj.__cmsHref as string;
          if (destination && !destination.startsWith('action:')) {
            e.preventDefault();
            e.stopPropagation();
            const targetAttr = (btnObj.__cmsTarget as string) || '_self';
            if (targetAttr === '_blank') {
              window.open(destination, '_blank', 'noopener,noreferrer');
            } else if (destination.startsWith('#')) {
              const targetNode = document.querySelector(destination);
              if (targetNode) targetNode.scrollIntoView({ behavior: 'smooth' });
              else window.location.hash = destination;
            } else {
              window.location.href = destination;
            }
          }
        });
      }
    }
  }

  const x = style.offsetX ?? 0;
  const y = style.offsetY ?? 0;
  if (skipLayout) {
    // Transform géré directement par React (ex: parallaxe du Hero).
  } else if (neutralizeLayout) {
    // Le décalage desktop ferait sortir le titre du viewport sur petit écran.
    el.style.removeProperty('transform');
    el.removeAttribute(OFFSET_MARK);
  } else if (x !== 0 || y !== 0) {
    if (typeof window !== 'undefined' && window.getComputedStyle(el).display === 'inline') {
      el.style.setProperty('display', 'inline-block', 'important');
    }
    el.style.setProperty('transform', `translate(${x}px, ${y}px)`, 'important');
    el.setAttribute(OFFSET_MARK, '1');
  } else if (el.hasAttribute(OFFSET_MARK)) {
    el.style.removeProperty('transform');
    el.removeAttribute(OFFSET_MARK);
    if (!style.width && !style.padding && el.style.display === 'inline-block') {
      el.style.removeProperty('display');
    }
  }

  // Gestion des styles dynamiques (états Normal/Hover/Active dans le stylesheet)
  const styledId = elementStyledId || el.getAttribute('data-cms-styled-id');
  const hasOverridableNormal = Boolean(style.color || style.backgroundColor || style.borderColor || style.borderRadius || style.borderWidth);
  const hasButtonEffect = Boolean(style.buttonEffect && style.buttonEffect.type && style.buttonEffect.type !== 'none');
  const hasExplicitNoEffect = style.buttonEffect?.type === 'none';
  const shouldRegister = Boolean(style.hover || style.active) || hasOverridableNormal || hasButtonEffect || hasExplicitNoEffect;

  if (hasExplicitNoEffect) {
    el.setAttribute('data-cms-no-effect', '1');
  } else {
    el.removeAttribute('data-cms-no-effect');
  }

  const effectiveStyledId = styledId || `cms_el_${Math.random().toString(36).slice(2, 9)}`;

  // Application de l'overlay personnalisé pour les images et médias (Fonctionnalité 1)
  if (!reactManaged.includes('overlay')) {
    applyImageOverlay(el, style.overlay, effectiveStyledId);
  }

  // Gestion de l'effet magnétique interactif (Fonctionnalité 2)
  if (style.buttonEffect?.type === 'magnetic') {
    if (!el.hasAttribute('data-cms-magnetic-attached')) {
      el.setAttribute('data-cms-magnetic-attached', 'true');
      const maxDist = style.buttonEffect.amplitude ?? 6;
      const onMove = (e: MouseEvent) => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const rect = el.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const deltaX = (e.clientX - centerX) * 0.22;
        const deltaY = (e.clientY - centerY) * 0.22;
        const clampedX = Math.max(-maxDist, Math.min(maxDist, deltaX));
        const clampedY = Math.max(-maxDist, Math.min(maxDist, deltaY));
        el.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
      };
      const onLeave = () => {
        el.style.transform = '';
      };
      el.addEventListener('mousemove', onMove);
      el.addEventListener('mouseleave', onLeave);
    }
  } else if (el.hasAttribute('data-cms-magnetic-attached')) {
    el.removeAttribute('data-cms-magnetic-attached');
  }

  // Ne pas appeler registerElementDynamicStyles quand le style passé ne contient
  // aucune propriété à enregistrer (pas de hover/active, pas de propriété
  // overridable). Cela éviterait d'effacer par erreur des règles hover/active
  // déjà présentes.
  if (styledId && shouldRegister) {
    el.setAttribute('data-cms-styled-id', styledId);
    registerElementDynamicStyles(styledId, style);
  } else if (shouldRegister && !styledId) {
    el.setAttribute('data-cms-styled-id', effectiveStyledId);
    registerElementDynamicStyles(effectiveStyledId, style);
  }
}

/**
 * Balaye les sections montées et réapplique les styles d'élément persistés.
 * Exécuté au montage, au changement de page, de langue, de données CMS, de mode
 * édition (public ↔ édition) et à chaque (re)montage de section.
 */
export function useCmsElementStyles(): void {
  const { isAdmin, isEditing, currentPageId, currentPageData, currentLang, pages } = useCms();
  const effectiveDevice = useEffectiveViewportMode(isAdmin);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let raf3 = 0;

    function apply() {
      const sections = (currentPageData?.sections || {}) as
        | Record<string, Record<string, unknown>>;
      const homeSections = (pages?.['home']?.sections || {}) as
        | Record<string, Record<string, unknown>>;

      for (const { node, sectionKey, cmsPageId } of getRegisteredSections()) {
        const isGlobal = sectionKey === 'footer' || sectionKey === 'header';
        const pageSections = cmsPageId
          ? ((pages?.[cmsPageId]?.sections || {}) as Record<string, Record<string, unknown>>)
          : sections;
        const sectionData = pageSections[sectionKey] || (isGlobal ? homeSections[sectionKey] : undefined);
        const bag = sectionData?._elements as Record<string, ElementStyle> | undefined;
        if (!bag || Object.keys(bag).length === 0) {
          // Nettoyer d'éventuelles mutations DOM héritées d'une page précédente
          // (navigation client sans rechargement) lorsque la section cible n'a
          // aucune surcharge CMS.
          forEachElementInSection(node, (el, key) => {
            if (el.getAttribute('data-cms-hidden') === 'true') {
              el.removeAttribute('data-cms-hidden');
              if (el.style.display === 'none') el.style.removeProperty('display');
            }
            if (el.hasAttribute('data-cms-orig-src')) {
              const origSrc = el.getAttribute('data-cms-orig-src') || '';
              el.removeAttribute('data-cms-orig-src');
              if (origSrc && el.getAttribute('src') !== origSrc) {
                el.setAttribute('src', origSrc);
                if (el.tagName === 'IMG') (el as HTMLImageElement).src = origSrc;
                else if (el.tagName === 'VIDEO') (el as HTMLVideoElement).src = origSrc;
              }
            }
            const styledId = el.getAttribute('data-cms-styled-id') || makeElementStyledId(sectionKey, key);
            removeElementDynamicStyles(styledId);
            el.removeAttribute('data-cms-styled-id');
          });
          continue;
        }

        // 1. Synchronisation des éléments dupliqués (`cloneOf`) dans le DOM
        const existingClones = Array.from(
          node.querySelectorAll<HTMLElement>('[data-cms-clone-key]')
        );
        for (const cloneEl of existingClones) {
          const cKey = cloneEl.getAttribute('data-cms-clone-key');
          const resolvedClone = cKey ? resolveElementStyleForDevice(bag[cKey], effectiveDevice) : undefined;
          if (!cKey || !bag[cKey] || resolvedClone?.hidden) {
            cloneEl.remove();
          }
        }

        const cloneEntries = Object.entries(bag)
          .map(([k, st]) => [k, resolveElementStyleForDevice(st, effectiveDevice)] as const)
          .filter(([, st]) => Boolean(st && st.cloneOf && !st.hidden));
        if (cloneEntries.length > 0) {
          const sourceMap = new Map<string, HTMLElement>();
          forEachElementInSection(node, (el, key) => {
            if (!el.hasAttribute('data-cms-clone-key') && !sourceMap.has(key)) {
              sourceMap.set(key, el);
            }
          });
          for (const [cloneKey, st] of cloneEntries) {
            if (!st.cloneOf) continue;
            const existing = node.querySelector<HTMLElement>(
              `[data-cms-clone-key="${CSS.escape(cloneKey)}"]`
            );
            if (existing) continue;
            const sourceEl = sourceMap.get(st.cloneOf);
            if (!sourceEl || !sourceEl.parentElement) continue;
            // Cellule déjà pilotée par React (valeur finale rendue au SSR, clone
            // inclus) : ne pas insérer un second nœud qui dupliquerait le texte.
            if ((sourceEl.getAttribute('data-cms-react-managed') || '').split(',').map((s) => s.trim()).includes('text')) continue;
            const cloneEl = sourceEl.cloneNode(true) as HTMLElement;
            cloneEl.removeAttribute('id');
            cloneEl.removeAttribute('data-cms-styled-id');
            cloneEl.removeAttribute('data-cms-hidden');
            cloneEl.removeAttribute('contenteditable');
            cloneEl.setAttribute('data-element-key', cloneKey);
            cloneEl.setAttribute('data-cms-clone-key', cloneKey);
            // Insérer juste après le dernier clone déjà posé pour ce sourceEl (ordre préservé)
            let anchor: HTMLElement = sourceEl;
            while (
              anchor.nextElementSibling instanceof HTMLElement &&
              anchor.nextElementSibling.getAttribute('data-cms-clone-of') === st.cloneOf
            ) {
              anchor = anchor.nextElementSibling;
            }
            cloneEl.setAttribute('data-cms-clone-of', st.cloneOf);
            anchor.insertAdjacentElement('afterend', cloneEl);
          }
        }

        forEachElementInSection(node, (el, key) => {
          const rawStyle = bag[key];
          const style = rawStyle ? resolveElementStyleForDevice(rawStyle, effectiveDevice) : undefined;
          const styledId = makeElementStyledId(sectionKey, key);
          const linkKey = getElementLinkKey(el);

          if (linkKey) {
            // Styles visuels : clé historique partagée (primaryCta /
            // secondaryCta). On retire volontairement href/target/rel pour
            // qu'un lien de slide ne puisse pas écraser ceux des autres.
            applyElementStyle(el, style ? withoutLinkStyle(style) : {}, currentLang, styledId);

            // Destination : clé dédiée du bouton (sliderN.primaryCta, ...).
            // L'ancien href global reste un repli tant qu'aucune URL propre
            // n'a été enregistrée pour ce bouton.
            const scoped = linkStyleFrom(bag[linkKey]);
            const legacy = linkStyleFrom(style);
            applyElementStyle(
              el,
              {
                href: scoped.href ?? legacy.href,
                target: scoped.target ?? legacy.target,
                rel: scoped.rel ?? legacy.rel,
              },
              currentLang,
              styledId
            );
            return;
          }

          if (style) {
            applyElementStyle(el, style, currentLang, styledId);
          } else {
            if (el.getAttribute('data-cms-hidden') === 'true') {
              el.removeAttribute('data-cms-hidden');
              if (el.style.display === 'none') el.style.removeProperty('display');
            }
            if (el.hasAttribute('data-cms-orig-src')) {
              const origSrc = el.getAttribute('data-cms-orig-src') || '';
              el.removeAttribute('data-cms-orig-src');
              if (origSrc && el.getAttribute('src') !== origSrc) {
                el.setAttribute('src', origSrc);
                if (el.tagName === 'IMG') (el as HTMLImageElement).src = origSrc;
                else if (el.tagName === 'VIDEO') (el as HTMLVideoElement).src = origSrc;
              }
            }
            removeElementDynamicStyles(styledId);
            el.removeAttribute('data-cms-styled-id');
          }
        });


      }
    }

    // Passage synchrone : les sections sont déjà dans le DOM quand l'effet
    // s'exécute. Les rAF suivants couvrent les rendus qui s'insèrent plus tard
    // (changement de langue), sans faire dépendre le premier paint d'un rAF :
    // dans un onglet en arrière-plan / une iframe, rAF peut ne jamais tirer.
    apply();
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(apply);
    });

    // Le basculement public/édition fait remonter le sous-arbre de chaque
    // section (`EditableWrapper` rend une arborescence différente — div
    // d'enrobage + poignées), ce qui détruit les styles inline posés une seule
    // fois. Sans resynchronisation, un titre Hero reprend alors la taille du CSS
    // `.hero-h1` au lieu de sa taille CMS. On resynchronise donc dès qu'une
    // section se (re)monte ou que le mode édition change. `apply()` ne lit et
    // n'écrit que le DOM : il ne déclenche aucun `setState`, donc aucune boucle.
    const unsubscribe = subscribeSections(() => {
      apply();
      cancelAnimationFrame(raf3);
      raf3 = requestAnimationFrame(apply);
      attachObservers();
    });

    // Réappliquer les styles CMS lorsqu'un sous-arbre dynamique se monte à l'intérieur
    // d'une section déjà montée (ex. basculement d'onglet Scène 3D -> Châssis & Rail).
    let rafMut = 0;
    const observers: MutationObserver[] = [];
    const attachObservers = () => {
      for (const obs of observers) obs.disconnect();
      observers.length = 0;
      for (const { node } of getRegisteredSections()) {
        const mo = new MutationObserver((mutations) => {
          const hasContentAddition = mutations.some((m) =>
            Array.from(m.addedNodes).some(
              (n) => n instanceof HTMLElement && !n.hasAttribute('data-cms-ui') && !n.closest('[data-cms-ui]')
            )
          );
          if (!hasContentAddition) return;
          cancelAnimationFrame(rafMut);
          rafMut = requestAnimationFrame(() => {
            requestAnimationFrame(apply);
          });
        });
        mo.observe(node, { childList: true, subtree: true });
        observers.push(mo);
      }
    };
    attachObservers();

    // Le titre Hero Contact neutralise certaines propriétés CMS sous un seuil
    // de largeur (voir `shouldNeutralizeCmsLayout`). Il faut donc rejouer
    // `apply()` quand on franchit le breakpoint, dans les deux sens, sinon un
    // redimensionnement laisserait des styles inline incohérents.
    let raf4 = 0;
    const reapplyOnViewportChange = () => {
      cancelAnimationFrame(raf4);
      raf4 = requestAnimationFrame(apply);
    };
    const layoutQuery = window.matchMedia(CONTACT_HERO_LAYOUT_QUERY);
    if (typeof layoutQuery.addEventListener === 'function') {
      layoutQuery.addEventListener('change', reapplyOnViewportChange);
    } else {
      layoutQuery.addListener(reapplyOnViewportChange);
    }
    window.addEventListener('resize', reapplyOnViewportChange);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      cancelAnimationFrame(raf3);
      cancelAnimationFrame(raf4);
      cancelAnimationFrame(rafMut);
      for (const obs of observers) obs.disconnect();
      unsubscribe();
      if (typeof layoutQuery.removeEventListener === 'function') {
        layoutQuery.removeEventListener('change', reapplyOnViewportChange);
      } else {
        layoutQuery.removeListener(reapplyOnViewportChange);
      }
      window.removeEventListener('resize', reapplyOnViewportChange);
      dynamicRulesMap.clear();
      updateDynamicStylesheet();
    };
  }, [isAdmin, isEditing, currentPageId, currentPageData, currentLang, pages, effectiveDevice]);
}
