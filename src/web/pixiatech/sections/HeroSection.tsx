'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Language } from '../../pixiatech-translations';
import { useCms } from '@/lib/site-web/cms-context';
import { getCmsText, normalizeLang } from '@/lib/site-web/cms-i18n';
import { useSectionStyle } from '../../cms/useSectionStyle';
import { heroSlideStore, useStoreValue } from '../../cms/editor-ui-store';
import { isMediaVideo } from '../../cms/media-utils';
import { makeElementStyledId } from '../../cms/cms-style-utils';
import { useEffectiveViewportMode } from '../../cms/responsive-mode';
import {
  resolveFramerHeroConfig,
  type HeroFramerSlide,
  type HeroSlideButton,
} from './hero-framer-types';

interface HeroSectionProps {
  lang?: Language;
  onOpenConsultation?: () => void;
}

interface TransitionState {
  dir: 1 | -1;
  progress: number; // 0 -> 1 (unique source of truth)
}

function FramerAsteriskIcon({ size = 34, rotation = 0 }: { size?: number; rotation?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      style={{
        transform: `rotate(${rotation}deg)`,
        flexShrink: 0,
      }}
    >
      <g stroke="currentColor" strokeWidth="3.4" strokeLinecap="round">
        <line x1="18" y1="3" x2="18" y2="33" />
        <line x1="3" y1="18" x2="33" y2="18" />
        <line x1="7.4" y1="7.4" x2="28.6" y2="28.6" />
        <line x1="28.6" y1="7.4" x2="7.4" y2="28.6" />
      </g>
    </svg>
  );
}

function parseColorLum(colorStr?: string): number | null {
  if (!colorStr) return null;
  const c = colorStr.trim().toLowerCase();
  if (c === '#000' || c === '#000000' || c === 'black') return 0;
  if (c === '#fff' || c === '#ffffff' || c === 'white') return 255;
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const n = parseInt(hex[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }
  const rgb = c.match(/\d+/g);
  if (rgb && rgb.length >= 3) {
    return 0.299 * Number(rgb[0]) + 0.587 * Number(rgb[1]) + 0.114 * Number(rgb[2]);
  }
  return null;
}

function hexToRgba(hex: string, opacityPct: number): string {
  const clean = (hex || '#000000').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = /^[0-9a-f]{6}$/i.test(full) ? parseInt(full, 16) : 0;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const a = Math.max(0, Math.min(1, opacityPct / 100));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

function buildOverlayStyle(
  overlay: Record<string, unknown> | undefined,
  fallbackPct = 0
): React.CSSProperties | null {
  if (overlay && typeof overlay === 'object') {
    if (overlay.enabled === false) {
      return fallbackPct > 0
        ? { backgroundColor: `rgba(8,8,8,${(fallbackPct / 100).toFixed(2)})` }
        : null;
    }
    if (overlay.enabled === true) {
      if (overlay.gradientEnabled) {
        const dir = typeof overlay.gradientDirection === 'string' ? overlay.gradientDirection : 'to bottom';
        const c1 = hexToRgba(
          typeof overlay.gradientStartColor === 'string' ? overlay.gradientStartColor : '#000000',
          typeof overlay.gradientStartOpacity === 'number' ? overlay.gradientStartOpacity : 45
        );
        const c2 = hexToRgba(
          typeof overlay.gradientEndColor === 'string' ? overlay.gradientEndColor : '#000000',
          typeof overlay.gradientEndOpacity === 'number' ? overlay.gradientEndOpacity : 85
        );
        return { backgroundImage: `linear-gradient(${dir}, ${c1}, ${c2})` };
      }
      const color = typeof overlay.color === 'string' ? overlay.color : '#000000';
      const opacity = typeof overlay.opacity === 'number' ? overlay.opacity : 45;
      return { backgroundColor: hexToRgba(color, opacity) };
    }
  }
  return fallbackPct > 0
    ? { backgroundColor: `rgba(8,8,8,${(fallbackPct / 100).toFixed(2)})` }
    : null;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ lang = 'FR', onOpenConsultation }) => {
  const router = useRouter();
  const { pages, currentLang, isEditing, isAdmin } = useCms();
  const effectiveDevice = useEffectiveViewportMode(isAdmin);
  const cmsHero = (pages['home']?.sections?.hero || {}) as Record<string, unknown>;
  const cmsElements = (cmsHero._elements as Record<string, Record<string, unknown>> | undefined) || {};
  const cms = useSectionStyle(cmsHero);
  const activeLang = isEditing ? currentLang : normalizeLang(lang);
  const isEn = activeLang === 'en';

  const config = useMemo(() => resolveFramerHeroConfig(cmsHero), [cmsHero]);

  const visibleSlides = useMemo(() => {
    const filtered = config.slides.filter((s) => isEditing || !s.hidden);
    return filtered.length > 0 ? filtered : config.slides;
  }, [config.slides, isEditing]);

  const storedSlide = useStoreValue(heroSlideStore);
  const total = visibleSlides.length;

  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;

  const [transition, setTransition] = useState<TransitionState | null>(null);
  const transitionRef = useRef<TransitionState | null>(null);
  transitionRef.current = transition;

  const animRafRef = useRef<number>(0);
  const lastSyncedStoreRef = useRef<number>(storedSlide);

  const [reduceMotion, setReduceMotion] = useState(false);
  const [viewportW, setViewportW] = useState(1440);
  const [heroSize, setHeroSize] = useState<{ w: number; h: number }>({ w: 1440, h: 900 });
  const [headerTheme, setHeaderTheme] = useState<'light' | 'dark'>('light');
  const [interactionTick, setInteractionTick] = useState(0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ startX: number; startTime: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const activeSlide = visibleSlides[total > 0 ? activeIndex % total : 0];

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduceMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const updateW = () => setViewportW(window.innerWidth || 1440);
    updateW();
    window.addEventListener('resize', updateW, { passive: true });
    return () => window.removeEventListener('resize', updateW);
  }, []);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const syncSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setHeroSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (animRafRef.current) window.cancelAnimationFrame(animRafRef.current);
    };
  }, []);

  useEffect(() => {
    if (total <= 0) return;
    const targetMod = ((storedSlide % total) + total) % total;
    if (targetMod === lastSyncedStoreRef.current) return;
    lastSyncedStoreRef.current = targetMod;
    if (animRafRef.current) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = 0;
    }
    setTransition(null);
    setActiveIndex(targetMod);
  }, [storedSlide, total]);

  const runProgressAnimation = useCallback(
    (dir: 1 | -1, fromProgress: number, toProgress: 0 | 1, isManual: boolean) => {
      if (animRafRef.current) {
        window.cancelAnimationFrame(animRafRef.current);
        animRafRef.current = 0;
      }

      if (reduceMotion) {
        if (toProgress === 1) {
          const nextIdx = (activeIndexRef.current + dir + total) % total;
          activeIndexRef.current = nextIdx;
          lastSyncedStoreRef.current = nextIdx;
          setActiveIndex(nextIdx);
          heroSlideStore.set(nextIdx);
        }
        setTransition(null);
        if (isManual) setInteractionTick((t) => t + 1);
        return;
      }

      const distance = Math.abs(toProgress - fromProgress);
      const baseDuration = toProgress === 1 ? Math.max(220, config.transitionDuration) : 260;
      const duration = Math.max(120, Math.round(baseDuration * Math.max(0.35, distance)));
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const currentProgress = fromProgress + (toProgress - fromProgress) * eased;

        if (t < 1) {
          setTransition({ dir, progress: currentProgress });
          animRafRef.current = window.requestAnimationFrame(tick);
        } else {
          animRafRef.current = 0;
          if (toProgress === 1) {
            const nextIdx = (activeIndexRef.current + dir + total) % total;
            activeIndexRef.current = nextIdx;
            lastSyncedStoreRef.current = nextIdx;
            setActiveIndex(nextIdx);
            heroSlideStore.set(nextIdx);
          }
          setTransition(null);
          if (isManual) setInteractionTick((c) => c + 1);
        }
      };

      animRafRef.current = window.requestAnimationFrame(tick);
    },
    [config.transitionDuration, reduceMotion, total]
  );

  const triggerStep = useCallback(
    (dir: 1 | -1, isManual = true) => {
      if (total <= 1) return;
      if (animRafRef.current !== 0 || dragRef.current !== null) return;
      runProgressAnimation(dir, 0, 1, isManual);
    },
    [total, runProgressAnimation]
  );

  const goPrev = useCallback(() => triggerStep(-1, true), [triggerStep]);
  const goNext = useCallback(() => triggerStep(1, true), [triggerStep]);

  useEffect(() => {
    if (isEditing || !config.autoplay || total <= 1) return;
    const timer = window.setInterval(() => {
      if (animRafRef.current === 0 && dragRef.current === null && transitionRef.current === null) {
        triggerStep(1, false);
      }
    }, config.autoplayDelay);
    return () => window.clearInterval(timer);
  }, [isEditing, config.autoplay, config.autoplayDelay, total, triggerStep, interactionTick]);

  const resolveSlideMedia = useCallback(
    (slide: HeroFramerSlide | undefined, kind: 'bg' | 'card'): string => {
      if (!slide) return '';
      const key = `slide_${slide.id}_${kind}Image`;
      const elEntry = cmsElements[key];
      const overrideSrc = typeof elEntry?.src === 'string' && elEntry.src.trim() ? elEntry.src : '';
      if (overrideSrc) return overrideSrc;
      const topSrc = typeof cmsHero[key] === 'string' && (cmsHero[key] as string).trim() ? (cmsHero[key] as string) : '';
      if (topSrc) return topSrc;
      const desktopUrl = kind === 'bg' ? slide.bgImage : slide.cardImage;
      const mobileUrl = kind === 'bg' ? slide.bgImageMobile : slide.cardImageMobile;
      if (effectiveDevice === 'mobile' && mobileUrl && mobileUrl.trim()) return mobileUrl;
      return desktopUrl || '';
    },
    [cmsElements, effectiveDevice]
  );

  // Detect background luminance behind the header at startup and when activeSlide changes
  useEffect(() => {
    let cancelled = false;
    const overlayPct = typeof activeSlide?.overlayOpacity === 'number' ? activeSlide.overlayOpacity : 0;
    const bgSrc = resolveSlideMedia(activeSlide, 'bg');

    const applyTheme = (t: 'light' | 'dark') => {
      if (cancelled) return;
      setHeaderTheme(t);
    };

    if (overlayPct >= 45) {
      applyTheme('dark');
      return;
    }
    if (!bgSrc) {
      const lum = parseColorLum(typeof cmsHero.bgColor === 'string' ? cmsHero.bgColor : undefined);
      applyTheme(lum !== null && lum <= 140 ? 'dark' : 'light');
      return;
    }
    if (isMediaVideo(bgSrc)) {
      applyTheme('dark');
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 6;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no ctx');
        const srcH = Math.max(1, Math.round(img.naturalHeight * 0.12));
        ctx.drawImage(img, 0, 0, img.naturalWidth, srcH, 0, 0, 24, 6);
        const data = ctx.getImageData(0, 0, 24, 6).data;
        let lumSum = 0;
        const count = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        const avgLum = (lumSum / count) * (1 - overlayPct / 100);
        applyTheme(avgLum > 140 ? 'light' : 'dark');
      } catch {
        applyTheme('light');
      }
    };
    img.onerror = () => applyTheme('light');
    img.src = bgSrc;

    return () => {
      cancelled = true;
    };
  }, [activeSlide, resolveSlideMedia, cmsHero.bgColor]);

  // Notify PixiaHeader AFTER React commits data-header-theme to the DOM
  useEffect(() => {
    window.dispatchEvent(new Event('pixia-header-recheck'));
  }, [headerTheme]);

  const navigateHref = useCallback(
    (href: string, target?: string) => {
      if (isEditing || suppressClickRef.current) return;
      if (!href || href === '#consultation' || href === 'action:consultation') {
        onOpenConsultation?.();
        return;
      }
      if (href.startsWith('#')) {
        const el = document.querySelector(href);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      if (target === '_blank' || /^https?:\/\//i.test(href)) {
        window.open(href, target || '_blank', 'noopener,noreferrer');
        return;
      }
      router.push(href);
    },
    [isEditing, onOpenConsultation, router]
  );

  const pickSlideText = (slide: HeroFramerSlide, field: 'eyebrow' | 'title' | 'subtitle' | 'description'): string => {
    const fallback =
      isEn && typeof slide[`${field}_en`] === 'string' && slide[`${field}_en`]!.trim()
        ? (slide[`${field}_en`] as string)
        : typeof slide[field] === 'string'
          ? (slide[field] as string)
          : '';
    return getCmsText(cmsHero, `slide_${slide.id}_${field}`, activeLang, fallback);
  };

  const pickSlideTextStyle = (
    slide: HeroFramerSlide,
    field: 'eyebrow' | 'title' | 'subtitle' | 'description'
  ): React.CSSProperties => {
    const entry = cmsElements[`slide_${slide.id}_${field}`];
    if (!entry) return {};
    const out: React.CSSProperties = {};
    if (typeof entry.color === 'string' && entry.color.trim()) out.color = entry.color;
    if (typeof entry.fontWeight === 'string' && entry.fontWeight.trim()) out.fontWeight = entry.fontWeight;
    if (typeof entry.fontStyle === 'string' && entry.fontStyle.trim()) out.fontStyle = entry.fontStyle;
    if (typeof entry.textDecoration === 'string' && entry.textDecoration.trim()) out.textDecoration = entry.textDecoration;
    if (typeof entry.textAlign === 'string' && entry.textAlign.trim()) {
      out.textAlign = entry.textAlign as React.CSSProperties['textAlign'];
    }
    if (typeof entry.fontSize === 'string' && entry.fontSize.trim()) out.fontSize = entry.fontSize;
    if (typeof entry.letterSpacing === 'string' && entry.letterSpacing.trim()) out.letterSpacing = entry.letterSpacing;
    if (typeof entry.lineHeight === 'string' && entry.lineHeight.trim()) out.lineHeight = entry.lineHeight;
    if (typeof entry.fontFamily === 'string' && entry.fontFamily.trim()) out.fontFamily = entry.fontFamily;
    if (typeof entry.textTransform === 'string' && entry.textTransform.trim()) {
      out.textTransform = entry.textTransform as React.CSSProperties['textTransform'];
    }
    return out;
  };

  const pickButtonLabel = (slide: HeroFramerSlide, btn: HeroSlideButton): string => {
    const fallback =
      isEn && typeof btn.label_en === 'string' && btn.label_en.trim()
        ? btn.label_en
        : btn.label || 'View project';
    return getCmsText(cmsHero, `slide_${slide.id}_btn_${btn.id}`, activeLang, fallback);
  };

  const heroBgGradient =
    typeof cmsHero.bgGradient === 'string' && cmsHero.bgGradient.trim() ? cmsHero.bgGradient : undefined;

  const isMobileView = effectiveDevice === 'mobile' || viewportW <= 767;
  const cardWidth = isMobileView ? Math.min(304, Math.max(264, viewportW - 64)) : 320;
  const cardSpacing = isMobileView ? Math.round(viewportW * 0.9) : Math.max(540, Math.round(viewportW * 0.55));
  const dragDistance = Math.max(320, Math.min(cardSpacing, Math.round(viewportW * 0.52)));

  const renderSlideButtons = (slide: HeroFramerSlide, isInteractive: boolean) => {
    const btns = (slide.buttons || []).filter((b) => isEditing || !b.hidden);
    if (btns.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {btns.map((btn) => {
          const btnKey = `slide_${slide.id}_btn_${btn.id}`;
          const label = pickButtonLabel(slide, btn);
          return (
            <a
              key={btn.id}
              href={btn.href || '#'}
              target={btn.target || undefined}
              rel={btn.target === '_blank' ? 'noopener noreferrer' : undefined}
              data-element-key={isInteractive ? btnKey : undefined}
              data-text-key={isInteractive ? btnKey : undefined}
              data-cms-link-key={isInteractive ? btnKey : undefined}
              data-cms-styled-id={isInteractive ? makeElementStyledId('hero', btnKey) : undefined}
              data-cms-react-managed="layout"
              onClick={(e) => {
                if (isEditing || suppressClickRef.current) {
                  e.preventDefault();
                  return;
                }
                if (!isInteractive) return;
                e.preventDefault();
                e.stopPropagation();
                navigateHref(btn.href, btn.target);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                height: 34,
                minHeight: 34,
                padding: '0 14px',
                borderRadius: 30,
                backgroundColor: '#111111',
                color: '#ffffff',
                fontSize: 11,
                lineHeight: '1',
                fontWeight: 500,
                fontFamily: 'Inter, var(--font), sans-serif',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                width: 'auto',
                minWidth: 'max-content',
                textDecoration: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              <span>{label}</span>
              {!label.trim().endsWith('→') && <span aria-hidden="true">→</span>}
            </a>
          );
        })}
      </div>
    );
  };

  const renderCardContent = (slide: HeroFramerSlide, slideIdx: number, isCmsOwner: boolean) => {
    const HeadingTag = isCmsOwner ? 'h1' : 'h2';
    const variant = slide.variant || 'split-card';
    const cardRadius = typeof slide.cardRadius === 'number' ? slide.cardRadius : 28;
    const cardBg = slide.cardBg || '#ffffff';
    const cardTextColor = slide.cardTextColor || '#111111';
    const cardImg = resolveSlideMedia(slide, 'card');
    const title = pickSlideText(slide, 'title');
    const subtitle = pickSlideText(slide, 'subtitle');
    const description = pickSlideText(slide, 'description');
    const eyebrow = pickSlideText(slide, 'eyebrow');

    if (variant === 'editorial') {
      const cardHeight = isMobileView ? 410 : 450;
      const svgPath = slide.largeTitle
        ? 'M38,28H156C186,28 186,0 216,0H282Q320,0 320,38V412Q320,450 282,450H38Q0,450 0,412V66Q0,28 38,28Z'
        : 'M38,28H156C186,28 186,0 216,0H282Q320,0 320,38V412Q320,450 282,450H38Q0,450 0,412V66Q0,28 38,28ZM38,220.5H282Q315,220.5 315,253.5V412Q315,445 282,445H38Q5,445 5,412V253.5Q5,220.5 38,220.5Z';

      return (
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: cardHeight,
            color: cardTextColor,
            filter: 'drop-shadow(0 20px 44px rgba(0, 0, 0, 0.14))',
          }}
        >
          {/* Exact Framer irregular card silhouette (with transparent lower window when !largeTitle) */}
          <svg
            viewBox="0 0 320 450"
            preserveAspectRatio="none"
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          >
            <path fill={cardBg} fillRule="evenodd" d={svgPath} />
          </svg>

          {/* Top-right button embedded inside the raised white tab */}
          <div
            style={{
              position: 'absolute',
              top: 4,
              right: 6,
              zIndex: 2,
            }}
          >
            {renderSlideButtons(slide, isCmsOwner)}
          </div>

          {/* Card text content */}
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              height: '100%',
              padding: slide.largeTitle ? '54px 26px 32px' : '50px 26px 24px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: slide.largeTitle ? 'space-between' : 'flex-start',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ color: cardTextColor }}>
              <FramerAsteriskIcon size={36} rotation={slideIdx * 45} />
            </div>

            {eyebrow && (
              <span
                data-text-key={isCmsOwner ? `slide_${slide.id}_eyebrow` : undefined}
                data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_eyebrow`) : undefined}
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  opacity: 0.55,
                  marginTop: 10,
                  ...pickSlideTextStyle(slide, 'eyebrow'),
                }}
              >
                {eyebrow}
              </span>
            )}

            <div style={{ marginTop: slide.largeTitle ? 'auto' : 14 }}>
              <HeadingTag
                data-text-key={isCmsOwner ? `slide_${slide.id}_title` : undefined}
                data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_title`) : undefined}
                style={{
                  margin: 0,
                  fontSize: slide.largeTitle ? (isMobileView ? 38 : 44) : 25,
                  lineHeight: 1.06,
                  fontWeight: 400,
                  fontFamily: 'Inter, var(--font), sans-serif',
                  letterSpacing: '-0.03em',
                  whiteSpace: 'pre-line',
                  ...pickSlideTextStyle(slide, 'title'),
                }}
              >
                {title}
              </HeadingTag>
              {subtitle && (
                <p
                  data-text-key={isCmsOwner ? `slide_${slide.id}_subtitle` : undefined}
                  data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_subtitle`) : undefined}
                  style={{
                    margin: '8px 0 0',
                    fontSize: 12,
                    lineHeight: 1.4,
                    color: '#555555',
                    fontFamily: 'Inter, var(--font), sans-serif',
                    ...pickSlideTextStyle(slide, 'subtitle'),
                  }}
                >
                  {subtitle}
                </p>
              )}
              {description && (
                <p
                  data-text-key={isCmsOwner ? `slide_${slide.id}_description` : undefined}
                  data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_description`) : undefined}
                  style={{
                    margin: '6px 0 0',
                    fontSize: 12,
                    lineHeight: 1.4,
                    color: '#555555',
                    ...pickSlideTextStyle(slide, 'description'),
                  }}
                >
                  {description}
                </p>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: isMobileView ? 304 : 338,
            clipPath: 'url(#pxt-hero-portrait-clip)',
            WebkitClipPath: 'url(#pxt-hero-portrait-clip)',
            backgroundColor: '#e5e5e5',
            filter: 'drop-shadow(0 20px 44px rgba(0, 0, 0, 0.16))',
          }}
        >
          {cardImg ? (
            isMediaVideo(cardImg) ? (
              <video
                src={cardImg}
                autoPlay
                loop
                muted
                playsInline
                data-image-key={isCmsOwner ? `slide_${slide.id}_cardImage` : undefined}
                data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_cardImage`) : undefined}
                data-cms-react-managed="src,layout"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: slide.cardImageFit || 'cover',
                  objectPosition: slide.cardImagePosition || '50% 50%',
                  display: 'block',
                  pointerEvents: isEditing ? 'auto' : 'none',
                  cursor: isEditing ? 'pointer' : undefined,
                }}
              />
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={cardImg}
                alt={title}
                draggable={false}
                data-image-key={isCmsOwner ? `slide_${slide.id}_cardImage` : undefined}
                data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_cardImage`) : undefined}
                data-cms-react-managed="src,layout"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: slide.cardImageFit || 'cover',
                  objectPosition: slide.cardImagePosition || '50% 50%',
                  display: 'block',
                  pointerEvents: isEditing ? 'auto' : 'none',
                  cursor: isEditing ? 'pointer' : undefined,
                }}
              />
            )
          ) : null}

          <div
            style={{
              position: 'absolute',
              left: 16,
              bottom: 16,
              zIndex: 2,
            }}
          >
            {renderSlideButtons(slide, isCmsOwner)}
          </div>
        </div>

        <div
          style={{
            backgroundColor: cardBg,
            color: cardTextColor,
            borderRadius: cardRadius,
            padding: '20px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.12)',
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            {eyebrow && (
              <div
                data-text-key={isCmsOwner ? `slide_${slide.id}_eyebrow` : undefined}
                data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_eyebrow`) : undefined}
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  opacity: 0.55,
                  marginBottom: 4,
                  ...pickSlideTextStyle(slide, 'eyebrow'),
                }}
              >
                {eyebrow}
              </div>
            )}
            <HeadingTag
              data-text-key={isCmsOwner ? `slide_${slide.id}_title` : undefined}
              data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_title`) : undefined}
              style={{
                margin: 0,
                fontSize: 25,
                lineHeight: 1.1,
                fontWeight: 400,
                fontFamily: 'Inter, var(--font), sans-serif',
                letterSpacing: '-0.025em',
                whiteSpace: 'pre-line',
                ...pickSlideTextStyle(slide, 'title'),
              }}
            >
              {title}
            </HeadingTag>
            {subtitle && (
              <p
                data-text-key={isCmsOwner ? `slide_${slide.id}_subtitle` : undefined}
                data-cms-styled-id={isCmsOwner ? makeElementStyledId('hero', `slide_${slide.id}_subtitle`) : undefined}
                style={{
                  margin: '6px 0 0',
                  fontSize: 12,
                  lineHeight: 1.4,
                  color: '#555555',
                  fontFamily: 'Inter, var(--font), sans-serif',
                  ...pickSlideTextStyle(slide, 'subtitle'),
                }}
              >
                {subtitle}
              </p>
            )}
          </div>
          <div style={{ color: cardTextColor }}>
            <FramerAsteriskIcon size={34} rotation={slideIdx * 45} />
          </div>
        </div>
      </div>
    );
  };

  /**
   * Renders a full-bleed background layer with horizontal parallax and (when incoming)
   * Framer's quadratic Bezier curved wipe clip-path. Completely decoupled from the cards track.
   */
  const renderBackgroundLayer = (slide: HeroFramerSlide, isIncoming: boolean) => {
    const bgSrc = resolveSlideMedia(slide, 'bg');
    const overlayPct = typeof slide.overlayOpacity === 'number' ? slide.overlayOpacity : 0;
    const p = transition ? transition.progress : 0;
    const dir = transition ? transition.dir : 1;
    const w = heroSize.w || viewportW || 1440;
    const h = heroSize.h || 900;
    const parallaxPx = isMobileView ? 70 : 210;
    const bgOffsetX = isIncoming ? dir * (1 - p) * parallaxPx : -dir * p * parallaxPx;

    let wipeClipPath: string | undefined;
    if (isIncoming) {
      const bulge = Math.sin(Math.PI * p) * (isMobileView ? 150 : 420);
      if (dir === 1) {
        const edgeX = w * (1 - p);
        const apexX = edgeX - bulge;
        wipeClipPath = `path("M ${w} 0 H ${edgeX.toFixed(1)} Q ${apexX.toFixed(1)} ${(h / 2).toFixed(1)} ${edgeX.toFixed(1)} ${h} H ${w} Z")`;
      } else {
        const edgeX = w * p;
        const apexX = edgeX + bulge;
        wipeClipPath = `path("M 0 0 H ${edgeX.toFixed(1)} Q ${apexX.toFixed(1)} ${(h / 2).toFixed(1)} ${edgeX.toFixed(1)} ${h} H 0 Z")`;
      }
    }

    const elBg = cmsElements[`slide_${slide.id}_bgImage`];
    const overrideWidth = typeof elBg?.width === 'string' && elBg.width.trim() ? elBg.width : undefined;
    const baseOffsetX = typeof elBg?.offsetX === 'number' ? elBg.offsetX : 0;
    const baseOffsetY = typeof elBg?.offsetY === 'number' ? elBg.offsetY : 0;
    const bgFit = (typeof elBg?.objectFit === 'string' && elBg.objectFit) || slide.bgFit || 'cover';
    const bgPos = (typeof elBg?.objectPosition === 'string' && elBg.objectPosition) || slide.bgPosition || '50% 50%';
    const bgOverlayStyle = buildOverlayStyle(
      elBg?.overlay as Record<string, unknown> | undefined,
      overlayPct
    );

    const mediaStyle: React.CSSProperties = {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: -parallaxPx,
      width: overrideWidth || `calc(100% + ${parallaxPx * 2}px)`,
      maxWidth: 'none',
      height: '100%',
      objectFit: bgFit as React.CSSProperties['objectFit'],
      objectPosition: bgPos,
      display: 'block',
      pointerEvents: isEditing && !isIncoming ? 'auto' : 'none',
      cursor: isEditing && !isIncoming ? 'pointer' : undefined,
      transform: `translate3d(${(baseOffsetX + bgOffsetX).toFixed(1)}px, ${baseOffsetY}px, 0)`,
      willChange: transition ? 'transform' : undefined,
    };

    return (
      <div
        key={isIncoming ? `bg-in-${slide.id}` : `bg-out-${slide.id}`}
        data-hero-layer={isIncoming ? 'incoming' : 'outgoing'}
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          clipPath: wipeClipPath,
          WebkitClipPath: wipeClipPath,
          zIndex: isIncoming ? 2 : 1,
          pointerEvents: isEditing && !isIncoming ? 'auto' : 'none',
          willChange: isIncoming ? 'clip-path' : undefined,
        }}
      >
        {bgSrc &&
          (isMediaVideo(bgSrc) ? (
            <video
              src={bgSrc}
              autoPlay
              loop
              muted
              playsInline
              data-image-key={!isIncoming ? `slide_${slide.id}_bgImage` : undefined}
              data-cms-react-managed="src,layout,overlay"
              style={mediaStyle}
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={bgSrc}
              alt=""
              draggable={false}
              data-image-key={!isIncoming ? `slide_${slide.id}_bgImage` : undefined}
              data-cms-react-managed="src,layout,overlay"
              style={mediaStyle}
            />
          ))}
        {bgOverlayStyle && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              ...bgOverlayStyle,
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
    );
  };

  if (!activeSlide) return null;

  const incomingIndex =
    transition && total > 1 ? (activeIndex + transition.dir + total) % total : -1;
  const incomingSlide = incomingIndex >= 0 ? visibleSlides[incomingIndex] : null;
  const trackOffsets =
    total >= 5 ? [-2, -1, 0, 1, 2] : total >= 2 ? [-1, 0, 1] : [0];
  const trackTranslateX = transition ? -transition.dir * transition.progress * cardSpacing : 0;

  return (
    <section
      ref={sectionRef}
      id="top"
      data-cms-section="hero"
      data-header-theme={headerTheme}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') goPrev();
        else if (e.key === 'ArrowRight') goNext();
      }}
      onDragStart={(e) => {
        if (!isEditing) e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (isEditing || total <= 1) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('a, button')) return;
        if (animRafRef.current !== 0) {
          window.cancelAnimationFrame(animRafRef.current);
          animRafRef.current = 0;
        }
        dragRef.current = { startX: e.clientX, startTime: performance.now(), moved: false };
        const activePointerId = e.pointerId;

        const cleanup = () => {
          window.removeEventListener('pointermove', onWinMove);
          window.removeEventListener('pointerup', onWinUp);
          window.removeEventListener('pointercancel', onWinCancel);
        };

        const onWinMove = (ev: PointerEvent) => {
          if (ev.pointerId !== activePointerId || !dragRef.current) return;
          const dx = ev.clientX - dragRef.current.startX;
          if (!dragRef.current.moved && Math.abs(dx) < 6) return;
          dragRef.current.moved = true;
          const dragDir: 1 | -1 = dx < 0 ? 1 : -1;
          const nextProgress = Math.min(1, Math.abs(dx) / dragDistance);
          setTransition({ dir: dragDir, progress: nextProgress });
        };

        const onWinUp = (ev: PointerEvent) => {
          if (ev.pointerId !== activePointerId) return;
          cleanup();
          if (!dragRef.current) return;
          const dx = ev.clientX - dragRef.current.startX;
          const elapsed = Math.max(1, performance.now() - dragRef.current.startTime);
          const velocity = Math.abs(dx) / elapsed;
          const wasMoved = dragRef.current.moved;
          dragRef.current = null;

          if (wasMoved) {
            suppressClickRef.current = true;
            window.setTimeout(() => {
              suppressClickRef.current = false;
            }, 80);
          }

          const cur = transitionRef.current;
          if (!cur) return;
          const shouldCommit = cur.progress >= 0.2 || (Math.abs(dx) > 40 && velocity > 0.35);
          runProgressAnimation(cur.dir, cur.progress, shouldCommit ? 1 : 0, true);
        };

        const onWinCancel = (ev: PointerEvent) => {
          if (ev.pointerId !== activePointerId) return;
          cleanup();
          dragRef.current = null;
          const cur = transitionRef.current;
          if (cur) runProgressAnimation(cur.dir, cur.progress, 0, false);
        };

        window.addEventListener('pointermove', onWinMove);
        window.addEventListener('pointerup', onWinUp);
        window.addEventListener('pointercancel', onWinCancel);
      }}
      style={{
        position: 'relative',
        height: '100vh',
        minHeight: isMobileView ? 700 : 780,
        maxHeight: 1020,
        width: '100%',
        overflow: 'hidden',
        backgroundColor: '#d4d4d4',
        backgroundImage: heroBgGradient,
        cursor: isEditing ? 'default' : transition ? 'grabbing' : 'grab',
        touchAction: 'pan-y',
        outline: 'none',
        ...cms.section,
      }}
    >
      {/* Shared SVG clipPath for Framer notched portrait card */}
      <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
        <defs>
          <clipPath id="pxt-hero-portrait-clip" clipPathUnits="objectBoundingBox">
            <path d="M 0.11875 0 H 0.88125 Q 1 0 1 0.11243 V 0.8284 Q 1 0.94083 0.88125 0.94083 H 0.55 C 0.44 0.94083 0.45 1 0.34 1 H 0.11875 Q 0 1 0 0.88757 V 0.11243 Q 0 0 0.11875 0 Z" />
          </clipPath>
        </defs>
      </svg>

      {/* Layer 1 (Back): active slide background with horizontal parallax */}
      {renderBackgroundLayer(activeSlide, false)}

      {/* Layer 2 (Mid): incoming slide background with curved Bezier wipe + parallax */}
      {incomingSlide && transition && transition.progress > 0 && renderBackgroundLayer(incomingSlide, true)}

      {/* Layer 3 (Front): independent cards carousel track, decoupled from background wipe */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 3,
          pointerEvents: 'none',
          paddingTop: isMobileView ? 'calc(68px + 2vh)' : 'calc(var(--nav-h, 88px) + 2vh)',
          paddingBottom: isMobileView ? 88 : 96,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transform: `translate3d(${trackTranslateX.toFixed(1)}px, 0, 0)`,
            willChange: transition ? 'transform' : undefined,
          }}
        >
          {trackOffsets.map((offset) => {
            const idx = (activeIndex + offset + total * 2) % total;
            const slide = visibleSlides[idx];
            const isCenter = offset === 0;
            const canClickPeek = !isCenter && !isEditing && !suppressClickRef.current && Math.abs(offset) === 1;
            return (
              <div
                key={`card-slot-${offset}-${slide.id}`}
                data-element-key={isCenter ? `slide_${slide.id}_card` : undefined}
                data-cms-styled-id={isCenter ? makeElementStyledId('hero', `slide_${slide.id}_card`) : undefined}
                onClick={() => {
                  if (!canClickPeek) return;
                  if (offset === -1) goPrev();
                  else if (offset === 1) goNext();
                }}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: cardWidth,
                  transform: `translate3d(calc(-50% + ${offset * cardSpacing}px), -50%, 0)`,
                  userSelect: isEditing ? 'auto' : 'none',
                  pointerEvents: 'auto',
                  cursor: canClickPeek ? 'pointer' : undefined,
                }}
              >
                {renderCardContent(slide, idx, isCenter)}
              </div>
            );
          })}
        </div>
      </div>

      {/* Stationary bottom-centered controls (1 / 6 ← →) */}
      {total > 1 && (
        <div
          data-cms-ui="true"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: isMobileView ? 'max(22px, 3.5vh)' : 'max(28px, 4.5vh)',
            transform: 'translateX(-50%)',
            zIndex: 5,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 52,
              height: 30,
              padding: '0 12px',
              borderRadius: 50,
              backgroundColor: 'rgba(17, 17, 17, 0.52)',
              backdropFilter: 'blur(8px)',
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 400,
              fontFamily: 'Inter, var(--font), sans-serif',
            }}
          >
            {activeIndex + 1} / {total}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label={isEn ? 'Previous slide' : 'Slide précédent'}
            style={{
              width: 44,
              minWidth: 44,
              height: 44,
              minHeight: 44,
              padding: 0,
              lineHeight: '1',
              flexShrink: 0,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: '#ffffff',
              color: '#171717',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 18,
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
            }}
          >
            ←
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label={isEn ? 'Next slide' : 'Slide suivant'}
            style={{
              width: 44,
              minWidth: 44,
              height: 44,
              minHeight: 44,
              padding: 0,
              lineHeight: '1',
              flexShrink: 0,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: '#ffffff',
              color: '#171717',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 18,
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
            }}
          >
            →
          </button>
        </div>
      )}
    </section>
  );
};
