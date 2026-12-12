import type { CmsPageData } from '@/lib/site-web/cms-types';
import { fluidFontSize } from './fluid-font-size';
import { resolveThemeColor } from './cms-style-utils';
import {
  resolveElementStyleForDevice,
  resolveSectionForDevice,
  type CmsViewportMode,
} from './responsive-mode';

type StyleBag = Record<string, Record<string, unknown>>;

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function num(value: unknown): number | undefined {
  const n = Number(value);
  return value !== undefined && value !== null && value !== '' && Number.isFinite(n) ? n : undefined;
}

function color(value: unknown): string | undefined {
  return resolveThemeColor(str(value));
}

function escapeAttr(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function hasMultilineText(style: Record<string, unknown>, lang: string): boolean {
  const candidates = [
    style[`text_${lang}`],
    style.text_fr,
    style.text_en,
    style.text,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.length > 0) {
      return /[\r\n]/.test(c);
    }
  }
  return false;
}

function buildElementDeclarations(
  style: Record<string, unknown>,
  lang: string
): { declarations: string[]; needsInlineBlock: boolean } {
  if (style.hidden === true) {
    return { declarations: ['display:none!important;'], needsInlineBlock: false };
  }

  const declarations: string[] = [];
  let needsInlineBlock = false;

  if (hasMultilineText(style, lang)) {
    declarations.push('white-space:pre-line;');
  }

  const fontSize = str(style.fontSize);
  if (fontSize) declarations.push(`font-size:${fluidFontSize(fontSize)}!important;`);

  const fontWeight = str(style.fontWeight);
  if (fontWeight) declarations.push(`font-weight:${fontWeight}!important;`);

  const fontStyle = str(style.fontStyle);
  if (fontStyle) declarations.push(`font-style:${fontStyle}!important;`);

  const textDecoration = str(style.textDecoration);
  if (textDecoration) declarations.push(`text-decoration:${textDecoration}!important;`);

  const textTransform = str(style.textTransform);
  if (textTransform) declarations.push(`text-transform:${textTransform}!important;`);

  const textAlign = str(style.textAlign);
  if (textAlign) {
    declarations.push(`text-align:${textAlign}!important;`);
    if (textAlign === 'left') {
      declarations.push('margin-left:0px!important;margin-right:auto!important;align-self:flex-start!important;justify-self:start!important;');
    } else if (textAlign === 'center') {
      declarations.push('margin-left:auto!important;margin-right:auto!important;align-self:center!important;justify-self:center!important;');
    } else if (textAlign === 'right') {
      declarations.push('margin-left:auto!important;margin-right:0px!important;align-self:flex-end!important;justify-self:end!important;');
    }
  }

  const padding = str(style.padding);
  if (padding) declarations.push(`padding:${padding}!important;`);

  const height = str(style.height);
  if (height && height !== 'auto') {
    declarations.push(`height:${height}!important;min-height:${height}!important;box-sizing:border-box!important;`);
    needsInlineBlock = true;
  }

  const width = str(style.width);
  if (width) {
    declarations.push(`width:${width}!important;max-width:${width}!important;box-sizing:border-box!important;`);
    needsInlineBlock = true;
  }

  const overflow = str(style.overflow);
  if (overflow) declarations.push(`overflow:${overflow}!important;`);

  const fg = color(style.color);
  if (fg) declarations.push(`color:${fg}!important;`);

  const bg = color(style.backgroundColor);
  if (bg) declarations.push(`background-color:${bg}!important;`);

  const borderColor = color(style.borderColor);
  if (borderColor) declarations.push(`border-color:${borderColor}!important;`);

  const borderWidth = str(style.borderWidth);
  if (borderWidth) {
    declarations.push(`border-width:${borderWidth}!important;border-style:${str(style.borderStyle) || 'solid'}!important;`);
  }

  const borderRadius = str(style.borderRadius);
  if (borderRadius) declarations.push(`border-radius:${borderRadius}!important;`);

  const offsetX = num(style.offsetX) ?? 0;
  const offsetY = num(style.offsetY) ?? 0;
  if (offsetX !== 0 || offsetY !== 0) {
    declarations.push(`transform:translate(${offsetX}px,${offsetY}px)!important;`);
    needsInlineBlock = true;
  }

  const effect = style.buttonEffect;
  if (effect && typeof effect === 'object') {
    const eff = effect as Record<string, unknown>;
    if (str(eff.type) === 'signature') {
      const amplitude = num(eff.amplitude) ?? 4;
      const duration = num(eff.duration) ?? 300;
      declarations.push(
        `position:relative!important;isolation:isolate!important;overflow:hidden!important;transition-duration:${duration}ms!important;display:inline-flex!important;align-items:center!important;gap:${12 + amplitude}px!important;`
      );
      needsInlineBlock = false;
    }
  }

  return { declarations, needsInlineBlock };
}

function buildSectionDeclarations(sec: Record<string, unknown>): string[] {
  const decls: string[] = [];
  const pTop = num(sec.paddingTop);
  const pBottom = num(sec.paddingBottom);
  const pLeft = num(sec.paddingLeft);
  const pRight = num(sec.paddingRight);
  if (pTop !== undefined) decls.push(`padding-top:${pTop}px;`);
  if (pBottom !== undefined) decls.push(`padding-bottom:${pBottom}px;`);
  if (pLeft !== undefined) decls.push(`padding-left:${pLeft}px;`);
  if (pRight !== undefined) decls.push(`padding-right:${pRight}px;`);

  const minH = num(sec.minHeight);
  if (minH !== undefined && minH > 0) decls.push(`min-height:${minH}px;`);

  const height = num(sec.height);
  if (height !== undefined && height > 0) decls.push(`height:${height}px;overflow:clip;`);

  const bgColor = str(sec.bgColor);
  if (bgColor) decls.push(`background-color:${bgColor};`);

  const bgImage = str(sec.bgImage);
  if (bgImage) {
    const safeUrl = bgImage.replace(/"/g, '\\"');
    decls.push(
      `background-image:url("${safeUrl}");background-size:cover;background-position:center;background-repeat:no-repeat;background-attachment:${sec.bgParallax ? 'fixed' : 'scroll'};`
    );
  }

  return decls;
}

function buildRulesForDevice(
  sections: Record<string, Record<string, unknown>>,
  device: CmsViewportMode,
  lang: string
): string[] {
  const rules: string[] = [];

  for (const [sectionKey, rawSec] of Object.entries(sections)) {
    if (!rawSec || typeof rawSec !== 'object') continue;
    const s = escapeAttr(sectionKey);

    if (device === 'desktop' || (rawSec._responsive as Record<string, unknown> | undefined)?.[device]) {
      const resolvedSec = resolveSectionForDevice(rawSec, device);
      const secDecls = buildSectionDeclarations(resolvedSec);
      if (secDecls.length > 0) {
        rules.push(`[data-cms-section="${s}"]>section{${secDecls.join('')}}`);
      }
    }

    const bag = rawSec._elements as StyleBag | undefined;
    if (!bag || typeof bag !== 'object') continue;

    for (const [elKey, rawStyle] of Object.entries(bag)) {
      if (!rawStyle || typeof rawStyle !== 'object') continue;
      // Les clés DOM-path historiques (`section:1/div:2...`) ne correspondent pas
      // à des attributs SSR stables et restent gérées par `useCmsElementStyles`.
      if (elKey.includes('/') || elKey.includes(':')) continue;
      if (device !== 'desktop' && !(rawStyle._responsive as Record<string, unknown> | undefined)?.[device]) {
        continue;
      }

      const style = resolveElementStyleForDevice(rawStyle, device);
      const { declarations, needsInlineBlock } = buildElementDeclarations(style, lang);
      if (declarations.length === 0) continue;

      const k = escapeAttr(elKey);
      const scope = `:is(#pixia-web, body) [data-cms-section="${s}"]`;
      const notReactLayout = ':not([data-cms-react-managed*="layout"])';
      const targets = [
        `${scope} [data-text-key="${k}"]${notReactLayout}`,
        `${scope} [data-element-key="${k}"]${notReactLayout}`,
        `${scope} [data-image-key="${k}"]${notReactLayout}`,
        `${scope} [data-cms-link-key="${k}"]${notReactLayout}`,
      ].join(',');

      rules.push(`${targets}{${declarations.join('')}}`);

      if (needsInlineBlock) {
        const spanTargets = [
          `${scope} span[data-text-key="${k}"]:not([style*="display:"])`,
          `${scope} span[data-element-key="${k}"]:not([style*="display:"])`,
        ].join(',');
        rules.push(`${spanTargets}{display:inline-block!important;}`);
      }
    }
  }

  return rules;
}

/**
 * Génère le CSS critique SSR pour l'ensemble des sections et éléments d'une page
 * afin que le premier rendu serveur soit visuellement identique au rendu hydraté
 * (aucun flash de taille, couleur, alignement, décalage ou masquage).
 */
export function buildPageCriticalCss(
  pageData: CmsPageData | undefined | null,
  homeData: CmsPageData | undefined | null,
  lang = 'fr'
): string {
  const mergedSections: Record<string, Record<string, unknown>> = {};
  const homeSections = (homeData?.sections || {}) as Record<string, Record<string, unknown>>;
  if (homeSections.header) mergedSections.header = homeSections.header;
  if (homeSections.footer) mergedSections.footer = homeSections.footer;

  const pageSections = (pageData?.sections || {}) as Record<string, Record<string, unknown>>;
  for (const [k, v] of Object.entries(pageSections)) {
    if (v && typeof v === 'object') mergedSections[k] = v;
  }

  if (Object.keys(mergedSections).length === 0) return '';

  const parts: string[] = [];
  const desktopRules = buildRulesForDevice(mergedSections, 'desktop', lang);
  if (desktopRules.length > 0) parts.push(desktopRules.join('\n'));

  const tabletRules = buildRulesForDevice(mergedSections, 'tablet', lang);
  if (tabletRules.length > 0) parts.push(`@media (max-width:1023px){\n${tabletRules.join('\n')}\n}`);

  const mobileRules = buildRulesForDevice(mergedSections, 'mobile', lang);
  if (mobileRules.length > 0) parts.push(`@media (max-width:767px){\n${mobileRules.join('\n')}\n}`);

  return parts.join('\n');
}
