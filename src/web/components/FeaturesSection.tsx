'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Language } from '../data/translations';
import { useCms } from '@/lib/site-web/cms-context';
import type { ProductFeatures, ProductFeature } from '@/lib/products/types';
import { text } from '@/lib/products/display';
import { getCmsText, normalizeLang } from '@/lib/site-web/cms-i18n';

interface FeaturesSectionProps {
  lang?: Language;
  /** Données produit (template dynamique). Priorité : data ?? CMS ?? défaut. */
  data?: ProductFeatures;
  cmsPageId?: string;
}

export const FeaturesSection: React.FC<FeaturesSectionProps> = ({ lang = 'FR', data, cmsPageId }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const stepRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fstageRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const isClickingRef = useRef(false);

  const { pages, currentPageId } = useCms();
  const cmsFeatures = (pages[cmsPageId ?? currentPageId]?.sections?.features as Record<string, unknown>) || {};
  const cmsFeaturesElements = (cmsFeatures._elements as Record<string, Record<string, unknown>> | undefined) || {};
  const activeLang = normalizeLang(lang);

  const eyebrow = getCmsText(
    cmsFeatures,
    'eyebrow',
    activeLang,
    text(data?.eyebrow) || (lang === 'FR' ? '03 / POINTS CLÉS' : '03 / KEY FEATURES')
  );
  const title = getCmsText(cmsFeatures, 'title', activeLang, text(data?.title) ?? '');

  const items = (data?.items ?? []).filter((item) => text(item.title));
  const totalFeatures = items.length;
  const featureList = items.map((item: ProductFeature, idx: number) => ({
    num: item.num || String(idx + 1).padStart(2, '0'),
    indexStr: `${String(idx + 1).padStart(2, '0')} / ${String(totalFeatures).padStart(2, '0')}`,
    title: getCmsText(cmsFeatures, `feature_${idx}_title`, activeLang, item.title),
    desc: getCmsText(cmsFeatures, `feature_${idx}_desc`, activeLang, item.description || ''),
    img:
      (typeof cmsFeaturesElements[`feature_${idx}_image`]?.src === 'string' &&
        (cmsFeaturesElements[`feature_${idx}_image`].src as string).trim()) ||
      (cmsFeatures[`feature_${idx}_image`] as string) ||
      text(item.image) ||
      '',
    contain: !!item.contain,
  }));

  // Visuel central décrit par le PDF (section 03) : affiché si l'admin l'a associé.
  const visualUrl = text(data?.visual?.url);

  // Le stage collant n'existe que s'il a une image à montrer. Sans visuel, la
  // grille passe en pleine largeur au lieu d'afficher un cadre noir vide.
  const hasStageImages = Boolean(visualUrl) || featureList.some((item) => item.img);

  /**
   * Sur mobile/tablette, le visuel est au-dessus des textes et reste épinglé.
   * On pilote alors l'étape par la progression réelle dans la zone collante :
   * 01 au début, 07 juste avant que le visuel ne se décolle, puis le scroll
   * reprend normalement. En desktop (colonnes côte à côte), on garde la
   * détection « étape la plus proche du regard » ci-dessous.
   */
  const getStickyScrollRange = () => {
    if (typeof window === 'undefined') return null;
    const fstage = fstageRef.current;
    const stage = stageRef.current;
    const firstStep = stepRefs.current.find(Boolean) as HTMLDivElement | undefined;
    if (!fstage || !stage || !firstStep) return null;

    const stageRect = stage.getBoundingClientRect();
    const stepRect = firstStep.getBoundingClientRect();
    // Même largeur = mise en page empilée (mobile/tablette). En desktop, le
    // visuel occupe une colonne nettement plus large que la colonne de textes.
    if (Math.abs(stageRect.width - stepRect.width) > 24) return null;

    const stickyTop = parseFloat(window.getComputedStyle(stage).top) || 0;
    const fRect = fstage.getBoundingClientRect();
    const start = fRect.top + window.scrollY - stickyTop;
    const end = fRect.bottom + window.scrollY - stageRect.height - stickyTop;
    return end > start ? { start, end } : null;
  };

  // Suit l'étape la plus proche du niveau des yeux pendant le défilement.
  // L'ancien IntersectionObserver (rootMargin -42%/-48%) ne déclenchait aucun
  // changement d'état au scroll dans le navigateur : les 7 visuels restaient
  // figés sur la première image. Le calcul direct reste fiable (7 étapes
  // seulement) et reste throttlé pour éviter de lire la géométrie à chaque event.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastRun = 0;

    const syncActiveFromScroll = () => {
      if (isClickingRef.current) return;
      const now = Date.now();
      if (now - lastRun < 50) return;
      lastRun = now;

      const els = stepRefs.current.filter(Boolean) as HTMLDivElement[];
      if (!els.length) return;

      const range = getStickyScrollRange();
      if (range) {
        const progress = Math.min(
          1,
          Math.max(0, (window.scrollY - range.start) / (range.end - range.start))
        );
        const index = Math.min(els.length - 1, Math.floor(progress * els.length));
        setActiveIndex((prev) => (prev === index ? prev : index));
        return;
      }

      const eyeLine = window.innerHeight * 0.47;
      let bestIndex = 0;
      let bestDistance = Infinity;
      els.forEach((el, idx) => {
        const r = el.getBoundingClientRect();
        const distance = Math.abs(r.top + r.height / 2 - eyeLine);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = idx;
        }
      });
      setActiveIndex((prev) => (prev === bestIndex ? prev : bestIndex));
    };

    syncActiveFromScroll();
    window.addEventListener('scroll', syncActiveFromScroll, { passive: true });
    window.addEventListener('resize', syncActiveFromScroll);
    return () => {
      window.removeEventListener('scroll', syncActiveFromScroll);
      window.removeEventListener('resize', syncActiveFromScroll);
    };
  }, [featureList.length]);

  const handleStepClick = (index: number) => {
    setActiveIndex(index);
    isClickingRef.current = true;
    const range = getStickyScrollRange();
    if (range && featureList.length > 0) {
      // Sur mobile/tablette, viser la position de scroll qui correspond à
      // cette étape dans la zone épinglée (et non le texte, masqué derrière).
      const top = range.start + ((index + 0.55) / featureList.length) * (range.end - range.start);
      window.scrollTo({ top, behavior: 'smooth' });
    } else {
      const target = stepRefs.current[index];
      if (target) {
        const top = target.getBoundingClientRect().top + window.scrollY - 140;
        window.scrollTo({ top, behavior: 'smooth' });
      }
    }
    setTimeout(() => {
      isClickingRef.current = false;
    }, 700);
  };

  const activeFeature = featureList[activeIndex] || featureList[0];

  return (
    <section id="features" className="section theme-dark">
      <div className="wrap">
        {/* Eyebrow */}
        <div
          data-text-key="eyebrow"
          style={{
            fontSize: '11px',
            letterSpacing: '.24em',
            color: 'var(--ui-accent, var(--ui-accent))',
            marginBottom: '36px',
            textTransform: 'uppercase',
            fontWeight: 700,
          }}
        >
          {eyebrow}
        </div>

        {/* Title — absent si le PDF n'en fournit pas */}
        {title && (
          <h2 className="h2" data-text-key="title" style={{ marginBottom: '72px' }}>
            {title}
          </h2>
        )}

        {/* Feature Stage Grid */}
        <div className="fstage" ref={fstageRef}>
          {/* Sticky Visual Stage — masqué s'il n'y a aucun visuel à afficher */}
          {hasStageImages && (
          <div
            className="fstage-stage"
            ref={stageRef}
            style={{
              top: 'calc(var(--nav-h, 88px) + var(--admin-bar-h, 0px) + var(--preview-bar-h, 0px) + var(--cms-section-bar-h, 0px) + clamp(48px, 10vh, 110px))',
            }}
          >
            <div
              className="fstage-frame"
              style={{
                maxHeight:
                  'calc(100vh - var(--nav-h, 88px) - var(--admin-bar-h, 0px) - var(--preview-bar-h, 0px) - var(--cms-section-bar-h, 0px) - 140px)',
              }}
            >
              {featureList.map((item, idx) => {
                const imgSrc = item.img || visualUrl;
                if (!imgSrc) return null;
                const isActive = idx === activeIndex;
                return (
                  <div
                    key={`fstage-img-${idx}`}
                    className={`fstage-img ${isActive ? 'on' : ''}`}
                    style={{
                      opacity: isActive ? 1 : 0,
                      transform: isActive ? 'translateX(0) scale(1)' : 'translateX(3%) scale(1.05)',
                      pointerEvents: isActive ? 'auto' : 'none',
                    }}
                    aria-hidden={!isActive}
                  >
                    <img
                      data-image-key={`feature_${idx}_image`}
                      src={imgSrc}
                      alt={item.title}
                      className={`slot-img ${item.contain ? 'slot-contain' : ''}`}
                    />
                  </div>
                );
              })}

              {/* Gradient Vignette Shade */}
              <div className="fstage-shade" aria-hidden="true" />

              {/* Footer with caption and interactive progress rail */}
              {activeFeature && (
              <div className="fstage-foot">
                <div className="fstage-caption">
                  <span style={{ color: 'var(--ui-accent, var(--ui-accent))', fontWeight: 700, letterSpacing: '.24em' }}>
                    {activeFeature.indexStr}
                  </span>
                  <span key={activeFeature.title} className="fstage-cap-in" style={{ color: '#ffffff' }}>
                    {activeFeature.title}
                  </span>
                </div>

                <div className="fstage-rail" role="tablist" aria-label="Key Features">
                  {featureList.map((item, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={item.title}
                        onClick={() => handleStepClick(idx)}
                        className={`fstage-seg ${isActive ? 'on' : ''}`}
                        style={{ flex: isActive ? 2.4 : 1 }}
                      >
                        <i style={{ background: isActive ? 'var(--ui-accent, var(--ui-accent))' : undefined }} />
                      </button>
                    );
                  })}
                </div>
              </div>
              )}
            </div>
          </div>
          )}

          {/* Scrollable Steps List */}
          <div className="fstage-steps">
            {featureList.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <div
                  key={item.title}
                  ref={(el) => {
                    stepRefs.current[idx] = el;
                  }}
                  data-i={idx}
                  onClick={() => handleStepClick(idx)}
                  className={`fstage-step ${isActive ? 'on' : ''}`}
                >
                  {/* Inline media for mobile */}
                  <div className="fstage-step-media">
                    {item.img ? (
                    <img
                      src={item.img}
                      alt={item.title}
                      className="slot-img"
                    />
                  ) : null}
                  </div>

                  <div className="fstage-step-text">
                    <div className="fstage-step-meta">
                      <span
                        style={{
                          color: 'var(--ui-accent, var(--ui-accent))',
                          fontWeight: 700,
                          fontSize: '12px',
                          letterSpacing: '.2em',
                        }}
                      >
                        {item.num}
                      </span>
                      <span
                        className="fstage-step-line"
                        style={{
                          background: isActive ? 'var(--ui-accent, var(--ui-accent))' : undefined,
                          boxShadow: isActive ? '0 0 10px rgba(var(--ui-accent-rgb),0.5)' : 'none',
                        }}
                      />
                      <span
                        style={{
                          color: isActive ? 'var(--ui-accent, var(--ui-accent))' : undefined,
                          fontWeight: isActive ? 600 : 400,
                          transition: 'color .3s',
                        }}
                      >
                        {item.indexStr}
                      </span>
                    </div>

                    <h3
                      data-text-key={`feature_${idx}_title`}
                      style={{
                        fontSize: 'clamp(26px, 2.3vw, 38px)',
                        lineHeight: 1.15,
                        letterSpacing: '-.015em',
                        margin: '10px 0 12px',
                        fontWeight: 700,
                        color: 'var(--dark-text, #f5f4f0)',
                      }}
                    >
                      {item.title}
                    </h3>

                    {text(item.desc) && (
                      <p
                        data-text-key={`feature_${idx}_desc`}
                        style={{
                          margin: 0,
                          fontSize: '16px',
                          lineHeight: 1.65,
                          color: 'var(--dark-body, #a3a3a3)',
                          maxWidth: '420px',
                        }}
                      >
                        {item.desc}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
