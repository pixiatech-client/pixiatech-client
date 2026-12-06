'use client';

import React from 'react';
import { Language } from '../data/translations';
import { useCms } from '@/lib/site-web/cms-context';
import { normalizeLang } from '@/lib/site-web/cms-i18n';
import { resolveElementStyleForDevice, useEffectiveViewportMode } from '@/web/cms/responsive-mode';
import { resolveElementText, type ElementStyle } from '@/web/cms/useCmsElementStyles';
import type { ProductFieldwork } from '@/lib/products/types';
import { text } from '@/lib/products/display';

interface FieldworkSectionProps {
  lang?: Language;
  /** Données produit (template dynamique). Priorité : data ?? CMS. */
  data?: ProductFieldwork;
  cmsPageId?: string;
}

export const FieldworkSection: React.FC<FieldworkSectionProps> = ({
  lang = 'FR',
  data,
  cmsPageId,
}) => {
  const { pages, currentPageId, currentLang, isEditing, isAdmin } = useCms();
  const effectiveDevice = useEffectiveViewportMode(isAdmin);
  const activeLang = isEditing ? normalizeLang(currentLang) : normalizeLang(lang);
  const cmsFieldwork = (pages[cmsPageId ?? currentPageId]?.sections?.fieldwork as Record<string, unknown>) || {};
  const elements = (cmsFieldwork._elements as Record<string, ElementStyle> | undefined) || {};

  const eyebrow =
    text(data?.eyebrow) ||
    (cmsFieldwork.eyebrow as string) ||
    (lang === 'FR' ? '05 / SUR LE TERRAIN' : '05 / IN THE FIELD');
  // Accroche du PDF uniquement : « Projets réalisés avec PixiaTech Fine. » était
  // un texte figé qui mentionnait le produit de référence sur toutes les pages.
  const heading = text(data?.title) ?? (cmsFieldwork.title as string);
  const allProjectsLink = lang === 'FR' ? 'TOUS LES PROJETS →' : 'ALL PROJECTS →';

  // Un projet totalement vide est ignoré : ni titre, ni légende, ni image
  // n'apporte rien et occupe la grille. En revanche une carte SANS image mais
  // AVEC légende (projet de substitution « PENDING[…] ») reste affichée : elle
  // rend un cadre vide, et la masquer changerait le rendu attendu du template.
  //
  // La clé React ne peut PAS reposer sur l'image ou la seule légende : le
  // template livre des projets de substitution tous identiques (« PENDING[…]
  // — PENDING[…] »), donc deux cartes partagent la même clé. React ne sait plus
  // laquelle mettre à jour et duplique ou omet des enfants. La position est
  // donc partie de la clé : elle est unique par construction, et la liste étant
  // statique elle ne bouge pas entre deux rendus.
  const projects = (data?.projects ?? [])
    .filter((proj) => text(proj.title) || text(proj.caption) || text(proj.image))
    .map((proj, idx) => {
      const parts: string[] = [];
      if (text(proj.title)) parts.push(proj.title);
      if (text(proj.location)) parts.push(text(proj.location));
      if (text(proj.pitch)) parts.push(text(proj.pitch));
      if (text(proj.year)) parts.push(text(proj.year));

      const cardStyle = resolveElementStyleForDevice(elements[`fieldwork-card-${idx}`], effectiveDevice);
      const imgStyle = resolveElementStyleForDevice(elements[`fieldwork-img-${idx}`], effectiveDevice);
      const captionStyle = resolveElementStyleForDevice(elements[`fieldwork-caption-${idx}`], effectiveDevice);
      const cmsImg = imgStyle?.src && imgStyle.src !== '' ? imgStyle.src : undefined;
      const cmsCaption = resolveElementText(captionStyle, activeLang);

      const img = cmsImg ?? text(proj.image) ?? '';
      const caption = cmsCaption ?? text(proj.caption) ?? parts.join(' — ').toUpperCase();
      return {
        key: `fieldwork-card-${idx}`,
        img,
        alt: parts.join(' — '),
        caption,
        cardHidden: Boolean(cardStyle?.hidden),
        imgHidden: Boolean(imgStyle?.hidden),
        captionHidden: Boolean(captionStyle?.hidden),
      };
    });

  return (
    <section id="fieldwork" className="section theme-light">
      <div className="wrap">
        {/* Eyebrow */}
        <div
          data-element-key="fieldwork-eyebrow"
          style={{
            fontSize: '11px',
            letterSpacing: '.24em',
            color: 'var(--muted, #8a8880)',
            marginBottom: '36px',
            textTransform: 'uppercase',
          }}
        >
          {eyebrow}
        </div>

        {/* Heading & Link */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            gap: '32px',
            flexWrap: 'wrap',
            marginBottom: '64px',
          }}
        >
          {heading && (
            <h2 data-element-key="fieldwork-heading" className="h2" style={{ margin: 0 }}>
              {heading}
            </h2>
          )}
          <a data-element-key="fieldwork-link" href="/web/projects" className="link-ul">
            {allProjectsLink}
          </a>
        </div>

        {/* Projets : grille pilotée par le nombre réel de projets */}
        {projects.length > 0 && (
        <div
          className="g2"
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.min(projects.length, 2)}, minmax(0, 1fr))`,
            gap: '24px',
          }}
        >
          {projects.map((proj, idx) =>
            proj.cardHidden ? null : (
            <div data-element-key={`fieldwork-card-${idx}`} key={proj.key}>
              <div
                style={{
                  position: 'relative',
                  height: 'min(48vh, 460px)',
                  overflow: 'hidden',
                  background: '#e0ded8',
                }}
              >
                {proj.img && !proj.imgHidden ? (
                  <img
                    data-element-key={`fieldwork-img-${idx}`}
                    data-cms-react-managed="src"
                    src={proj.img}
                    alt={proj.alt}
                    className="slot-img"
                    loading="eager"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                ) : null}
              </div>
              {proj.caption && !proj.captionHidden && (
                <div
                  key={`caption-${idx}-${proj.caption}`}
                  data-element-key={`fieldwork-caption-${idx}`}
                  data-cms-react-managed="text"
                  style={{
                    fontSize: '11px',
                    letterSpacing: '.2em',
                    color: 'var(--muted, #8a8880)',
                    marginTop: '16px',
                    textTransform: 'uppercase',
                  }}
                >
                  {proj.caption}
                </div>
              )}
            </div>
            )
          )}
        </div>
        )}
      </div>
    </section>
  );
};
