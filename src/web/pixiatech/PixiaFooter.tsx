'use client';

import React, { useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useRegisterCmsSection } from '@/web/cms/useRegisterCmsSection';
import { Language } from '../pixiatech-translations';
import { useCms } from '@/lib/site-web/cms-context';
import { getCmsText, getCmsElementText, normalizeLang } from '@/lib/site-web/cms-i18n';
import { OrbCanvas } from '../components/OrbCanvas';
import { PixiaFooterCredit } from '@/components/PixiaFooterCredit';

interface PixiaFooterProps {
  companyName?: string;
  lang?: Language;
  onOpenConsultation?: () => void;
}

const FOOTER_CSS = `
  #site-footer,
  #site-footer .wrap,
  #site-footer .foot-grid,
  #site-footer [data-element-key] {
    pointer-events: auto;
  }
  #site-footer a, #site-footer button, #site-footer input {
    pointer-events: auto !important;
  }
  #site-footer a:hover, #site-footer button:hover {
    color: var(--accent, #C3F910) !important;
    transform: translateX(3px);
  }
  #site-footer .footer-legal-link:hover {
    color: #000000 !important;
    transform: none !important;
  }
`;

export const PixiaFooter: React.FC<PixiaFooterProps> = ({
  companyName = 'PIXIATECH',
  lang = 'FR',
  onOpenConsultation,
}) => {
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const isHistorical = pathname.startsWith('/web');
  const webLink = (path: string) => (isHistorical ? (path === '/' ? '/web' : `/web${path}`) : path);

  // Footer global : ses textes éditoriaux vivent dans les surcroquis
  // `_elements` (clés explicites footer_col*) de la page identifiée par la
  // ROUTE (stable SSR/client), avec repli par clé sur la page d'accueil —
  // exactement la résolution du moteur CMS après hydratation. En les lisant
  // ici, le SSR affiche déjà la valeur finale, sur toutes les pages.
  const { pages } = useCms();
  const footerSlug = pathname.match(/\/(?:web\/)?product\/([^/]+)/)?.[1];
  const footerPageId = footerSlug
    ? `product__${footerSlug}`
    : pathname.startsWith('/web/contact') || pathname.startsWith('/contact')
      ? 'contact'
      : pathname.startsWith('/web/insights') || pathname.startsWith('/web/nos-conseils') || pathname.startsWith('/insights') || pathname.startsWith('/nos-conseils')
        ? 'insights'
        : 'home';
  const routeFooter = (pages[footerPageId]?.sections?.footer || {}) as Record<string, unknown>;
  const homeFooter = (pages['home']?.sections?.footer || {}) as Record<string, unknown>;
  const activeLang = normalizeLang(lang);
  const footerLink = (key: string, fallback: string) =>
    getCmsElementText(routeFooter, key, activeLang) ||
    getCmsElementText(homeFooter, key, activeLang) ||
    getCmsText(routeFooter, key, activeLang, fallback);

  const footerRootRef = useRef<HTMLElement>(null);
  const scrollTo = (hash: string) => {
    const el = document.querySelector(hash);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.location.href = isHistorical ? `/web${hash}` : `/${hash}`;
    }
  };

  const handleStartProject = (e: React.MouseEvent) => {
    e.preventDefault();
    window.location.href = 'https://app.pixiatech.com/';
  };

  const t = {
    products: lang === 'FR' ? 'PRODUITS' : 'PRODUCTS',
    company: lang === 'FR' ? 'ENTREPRISE' : 'COMPANY',
    support: lang === 'FR' ? 'SUPPORT' : 'SUPPORT',
    hq: lang === 'FR' ? 'SIÈGE SOCIAL' : 'HEADQUARTERS',
    allSeries: lang === 'FR' ? 'Toutes les séries →' : 'All Series →',
    about: lang === 'FR' ? 'À propos' : 'About',
    projects: lang === 'FR' ? 'Projets' : 'Projects',
    technology: lang === 'FR' ? 'Technologie' : 'Technology',
    experienceCenter: lang === 'FR' ? "Centre d'expérience" : 'Experience Center',
    contact: 'Contact',
    techSupport: lang === 'FR' ? 'Support technique' : 'Technical Support',
    resources: lang === 'FR' ? 'Ressources & Guides' : 'Resources',
    startProject: lang === 'FR' ? 'Démarrer un projet →' : 'Start a Project →',
    location: 'PARIS / FRANCE',
    privacy: lang === 'FR' ? 'CONFIDENTIALITÉ' : 'PRIVACY',
    cookies: 'COOKIES',
    legal: lang === 'FR' ? 'MENTIONS LÉGALES' : 'LEGAL',
  };

  // Racine CMS du footer : le <footer> reste tel quel, on enregistre seulement
  // le nœud pour que les styles d'élément soient calculés et réappliqués.
  useRegisterCmsSection(footerRootRef, 'footer');

  return (
    <footer
      id="site-footer"
      data-cms-section="footer"
      ref={footerRootRef}
      style={{
        position: 'relative',
        background: 'var(--black-4, #050505)',
        color: 'var(--dark-text, #f5f4f0)',
        overflow: 'hidden',
        borderTop: '1px solid #1A1A1A',
      }}
    >
      {/* ── Scoped rule: allow clicking links/buttons while letting canvas catch background mousemove ──
          CSS statique injecté via dangerouslySetInnerHTML : écrit comme enfant
          texte, le rendu serveur peut émettre un <style/> vide, et l'hydratation
          échoue ensuite sur ce nœud texte. En innerHTML, il n'y a plus d'enfant
          texte à comparer entre le HTML serveur et l'arbre client. */}
      <style dangerouslySetInnerHTML={{ __html: FOOTER_CSS }} />

      <div className="wrap" style={{ position: 'relative', zIndex: 1, padding: '80px var(--gutter) 0', pointerEvents: 'auto' }}>

        {/* Foot Grid: 4 columns */}
        <div
          className="foot-grid"
          style={{
            display: 'grid',
            gap: 40,
            paddingBottom: 72,
            borderBottom: '1px solid #1A1A1A',
          }}
        >
          {/* Column 1: PRODUCTS */}
          <div>
            <div
              data-element-key="footer_col1_title"
              style={{
                fontSize: 11,
                letterSpacing: '.24em',
                color: 'var(--accent, var(--ui-accent))',
                marginBottom: 20,
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              {t.products}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
              <a href={webLink('/product/pxt-fine')} data-element-key="footer_col1_link_1" data-cms-react-managed="text" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {footerLink('footer_col1_link_1', 'XR Fine (WP Series)')}
              </a>
              <a href={webLink('/products')} data-element-key="footer_col1_link_2" data-cms-react-managed="text" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {footerLink('footer_col1_link_2', 'XR Vision (MV Series)')}
              </a>
              <a href={webLink('/products')} data-element-key="footer_col1_link_3" data-cms-react-managed="text" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {footerLink('footer_col1_link_3', 'XR Flex (AR MKII)')}
              </a>
              <a href={webLink('/products')} data-element-key="footer_col1_link_4" data-cms-react-managed="text" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {footerLink('footer_col1_link_4', 'XR Studio (VP Series)')}
              </a>
              <a
                href={webLink('/products')}
                data-element-key="footer_col1_all_series"
                style={{
                  color: 'var(--accent, var(--ui-accent))',
                  fontWeight: 700,
                  marginTop: 6,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  transition: 'all .2s ease',
                  textDecoration: 'none',
                }}
              >
                {t.allSeries}
              </a>
            </div>
          </div>

          {/* Column 2: COMPANY */}
          <div>
            <div
              data-element-key="footer_col2_title"
              style={{
                fontSize: 11,
                letterSpacing: '.24em',
                color: 'var(--accent, var(--ui-accent))',
                marginBottom: 20,
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              {t.company}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
              <a
                href={webLink('/#manifesto')}
                data-element-key="footer_col2_link_1"
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo('#manifesto');
                }}
                style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}
              >
                {t.about}
              </a>
              <a
                href={webLink('/#projects')}
                data-element-key="footer_col2_link_2"
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo('#projects');
                }}
                style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}
              >
                {t.projects}
              </a>
              <a
                href={webLink('/#technology')}
                data-element-key="footer_col2_link_3"
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo('#technology');
                }}
                style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}
              >
                {t.technology}
              </a>
              <a
                href={webLink('/#experience')}
                data-element-key="footer_col2_link_4"
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo('#experience');
                }}
                style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}
              >
                {t.experienceCenter}
              </a>
            </div>
          </div>

          {/* Column 3: SUPPORT */}
          <div>
            <div
              data-element-key="footer_col3_title"
              style={{
                fontSize: 11,
                letterSpacing: '.24em',
                color: 'var(--accent, var(--ui-accent))',
                marginBottom: 20,
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              {t.support}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
              <a href={webLink('/contact')} data-element-key="footer_col3_link_1" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {t.contact}
              </a>
              <a href={webLink('/contact')} data-element-key="footer_col3_link_2" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {t.techSupport}
              </a>
              <a href={webLink('/insights')} data-element-key="footer_col3_link_3" style={{ color: 'var(--dark-text-2, #c9c7c1)', transition: 'all .2s ease', textDecoration: 'none' }}>
                {t.resources}
              </a>
              <button
                type="button"
                data-element-key="footer_col3_start_project"
                onClick={handleStartProject}
                style={{
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  textAlign: 'left',
                  color: 'var(--accent, var(--ui-accent))',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 700,
                  fontFamily: 'inherit',
                  marginTop: 6,
                  transition: 'all .2s ease',
                }}
              >
                {t.startProject}
              </button>
            </div>
          </div>

          {/* Column 4: HEADQUARTERS */}
          <div>
            <div
              data-element-key="footer_col4_title"
              style={{
                fontSize: 11,
                letterSpacing: '.24em',
                color: 'var(--accent, var(--ui-accent))',
                marginBottom: 20,
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              {t.hq}
            </div>
            <div
              data-element-key="footer_col4_address"
              data-cms-react-managed="text"
              data-multiline="true"
              style={{
                fontSize: 14,
                lineHeight: 1.7,
                color: 'var(--dark-text-2, #c9c7c1)',
                whiteSpace: 'pre-line',
              }}
            >
              {footerLink('footer_col4_address', `PixiaTech International\n14 Avenue des Champs-Élysées\n75008 Paris / France`)}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 12,
                marginTop: 22,
                fontSize: 11,
                letterSpacing: '.12em',
              }}
            >
              <a
                href="https://www.linkedin.com"
                data-element-key="footer_col4_linkedin"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: 'var(--dark-text-2, #c9c7c1)',
                  textDecoration: 'none',
                  border: '1px solid var(--accent-border, rgba(var(--ui-accent-rgb), 0.25))',
                  padding: '6px 12px',
                  borderRadius: 2,
                  transition: 'all .2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent, var(--ui-accent))';
                  e.currentTarget.style.color = 'var(--accent, var(--ui-accent))';
                  e.currentTarget.style.background = 'var(--accent-muted, rgba(var(--ui-accent-rgb), 0.08))';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent-border, rgba(var(--ui-accent-rgb), 0.25))';
                  e.currentTarget.style.color = 'var(--dark-text-2, #c9c7c1)';
                  e.currentTarget.style.background = 'transparent';
                }}
              >
                LINKEDIN
              </a>
              <a
                href="https://www.instagram.com"
                data-element-key="footer_col4_instagram"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: 'var(--dark-text-2, #c9c7c1)',
                  textDecoration: 'none',
                  border: '1px solid var(--accent-border, rgba(var(--ui-accent-rgb), 0.25))',
                  padding: '6px 12px',
                  borderRadius: 2,
                  transition: 'all .2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent, var(--ui-accent))';
                  e.currentTarget.style.color = 'var(--accent, var(--ui-accent))';
                  e.currentTarget.style.background = 'var(--accent-muted, rgba(var(--ui-accent-rgb), 0.08))';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent-border, rgba(var(--ui-accent-rgb), 0.25))';
                  e.currentTarget.style.color = 'var(--dark-text-2, #c9c7c1)';
                  e.currentTarget.style.background = 'transparent';
                }}
              >
                INSTAGRAM
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* ── Zone Inférieure : Animation Fluid WebGL (OrbCanvas) contenue strictement ici ──
          Le fluide ne doit PAS remonter dans la grille du dessus (PRODUITS /
          ENTREPRISE / SUPPORT / SIEGE SOCIAL) : le canvas est donc un enfant de
          cette zone, pas du <footer>. Il n'est pas visible tant que la zone
          basse n'est pas atteinte, et le curseur n'y réagit qu'une fois dedans. */}
      <div
        className="footer-bottom-zone"
        style={{
          position: 'relative',
          overflow: 'hidden',
          background: 'transparent',
        }}
      >
        {/* ── Animated WebGL Fluid background (helloshivam.com) ── */}
        <OrbCanvas />

        {/* Bottom Sub-bar */}
        <div className="wrap" style={{ position: 'relative', zIndex: 1, pointerEvents: 'none' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 24,
              padding: '26px 0',
              fontSize: 11.5,
              letterSpacing: '.14em',
              color: 'var(--dark-muted, #7a7a76)',
              flexWrap: 'wrap',
              fontFamily: 'var(--font-mono)',
            }}
          >
            <span data-element-key="footer_bottom_location" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--accent, var(--ui-accent))',
                  boxShadow: '0 0 8px var(--accent-glow, var(--ui-accent))',
                  display: 'inline-block',
                }}
              />
              {t.location}
            </span>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <a
                href="/politique-confidentialite"
                data-element-key="footer_legal_privacy"
                className="footer-legal-link"
                style={{ color: 'inherit', transition: 'color .2s', textDecoration: 'none' }}
              >
                {t.privacy}
              </a>
              <a
                href="/gestion-cookies"
                data-element-key="footer_legal_cookies"
                className="footer-legal-link"
                style={{ color: 'inherit', transition: 'color .2s', textDecoration: 'none' }}
              >
                {t.cookies}
              </a>
              <a
                href="/mentions-legales"
                data-element-key="footer_legal_mentions"
                className="footer-legal-link"
                style={{ color: 'inherit', transition: 'color .2s', textDecoration: 'none' }}
              >
                {t.legal}
              </a>
            </div>
            <span style={{ color: 'var(--accent, var(--ui-accent))', fontWeight: 700 }}>{lang === 'FR' ? 'FR' : 'EN'}</span>
          </div>
        </div>

        {/* Footer Giant Text Logo spanning the footer width */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            padding: '8px 0 30px',
            overflow: 'hidden',
            userSelect: 'none',
            lineHeight: 0,
            pointerEvents: 'none',
          }}
        >
          <a
            href="https://pixiatech.com/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'center',
              whiteSpace: 'nowrap',
              fontSize: 'clamp(64px, 12.5vw, 230px)',
              lineHeight: 1,
              letterSpacing: '0.08em',
              color: '#FFFFFF',
              opacity: 0.03,
              textDecoration: 'none',
              transition: 'all .4s ease',
              pointerEvents: 'auto',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.opacity = '0.08';
              e.currentTarget.style.textShadow = '0 0 50px rgba(255, 255, 255, 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = '0.03';
              e.currentTarget.style.textShadow = 'none';
            }}
          >
            PIXIATECH
          </a>
        </div>
      </div>

      {/* ── Sub-footer Crédits Promedia Audiovisuelle & Copyright ── */}
      <PixiaFooterCredit background="transparent" />
    </footer>
  );
};
