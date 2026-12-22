'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRegisterCmsSection } from '@/web/cms/useRegisterCmsSection';
import { useRouter, usePathname } from 'next/navigation';
import { CATALOG_PRODUCTS, type CatalogProduct } from './pixiatech-catalog';
import { Language } from '../pixiatech-translations';
import { useI18n } from '@/lib/i18n';
import { SearchModal } from './SearchModal';
import { ClientSpaceModal, type ClientSessionStatus } from './ClientSpaceModal';
import { Shield, Globe, User, LayoutDashboard, ShoppingBag, LogOut } from 'lucide-react';
import { useCms } from '@/lib/site-web/cms-context';
import { getCmsElementText } from '@/lib/site-web/cms-i18n';
import { megaMenuLockedStore, useStoreValue } from '@/web/cms/editor-ui-store';
import { ProductsProvider, useProducts } from '@/lib/products/products-context';
import type { ProductRecord, MegaMenu, MegaMenuItem } from '@/lib/products/types';
import { trackProductClick } from '@/lib/analytics/tracker';

interface PixiaHeaderProps {
  companyName?: string;
  onOpenConsultation?: () => void;
  forceSolidDark?: boolean;
  /**
   * Navigation interne de la fiche produit (ancres de sections).
   *
   * Rendue UNIQUEMENT sur une fiche produit (`/web/product/*`) : c'est ce qui
   * rend le comportement contextuel. Toutes les autres pages ne passent pas
   * cette prop, et leur header reste donc identique — même ordre de liens,
   * mêmes libellés, mêmes breakpoints.
   */
  productSections?: { id: string; label: string }[];
}

export const PixiaHeader: React.FC<PixiaHeaderProps> = (props) => (
  <ProductsProvider>
    <PixiaHeaderContent {...props} />
  </ProductsProvider>
);

/**
 * Destination de l'assistant de projet : le domaine application.
 *
 * Le CTA "Démarrer un projet" faisait un `router.push('/')`. En production,
 * `src/middleware.ts` réécrit `/` → `/web` sur le domaine vitrine, donc le
 * bouton rechargeait l'accueil (aucun effet). L'assistant vit sur le domaine
 * application — même cible que le footer (`PixiaFooter.tsx`).
 */
const START_PROJECT_URL = 'https://app.pixiatech.com/';

interface MenuItemModel {
  id: string;
  label: string;
  tag: string;
  clickable: boolean;
  productSlug: string | null;
  catalogSlug: string | null;
  customUrl: string | null;
  customImg: string | null;
  product: ProductRecord | null;
  legacy: CatalogProduct | null;
  img: string | null;
  descEn: string;
  descFr: string;
  /** Titre affiché dans le panneau de prévisualisation (override item > label) */
  previewTitle: string;
  /** Tag d'environnement : 'indoor' | 'outdoor' | 'both' | '' */
  environment: 'indoor' | 'outdoor' | 'both' | '';
  /** Gamme de produits (ex. PXT FLEX) */
  rangeName: string | null;
}

interface MenuColumnModel {
  id: string;
  titleEn: string;
  titleFr: string;
  /** Description commune à tous les items de la colonne (fallback si item n'a pas de desc individuelle) */
  descFr: string;
  descEn: string;
  items: MenuItemModel[];
}

function productImg(p: ProductRecord | null): string | null {
  return p?.media?.photos?.find((ph) => ph.url)?.url ?? p?.hero?.image ?? null;
}

function makeModel(
  item: MegaMenuItem,
  productBySlug: Map<string, ProductRecord>,
  legacyBySlug: Map<string, CatalogProduct>,
  columnDescFr: string,
  columnDescEn: string,
): MenuItemModel {
  const product = item.productSlug ? productBySlug.get(item.productSlug) ?? null : null;
  const legacy = item.catalogSlug ? legacyBySlug.get(item.catalogSlug) ?? null : null;
  const clickable = Boolean((product && product.status === 'published') || (item.customUrl && item.customUrl.trim()));
  // Description : priorité item > colonne commune > produit Firestore
  const descFr =
    (item.descFr && item.descFr.trim()) ||
    columnDescFr ||
    product?.description?.shortFr ||
    legacy?.shortDescFr ||
    '';
  const descEn =
    (item.descEn && item.descEn.trim()) ||
    columnDescEn ||
    product?.description?.shortEn ||
    legacy?.shortDescEn ||
    '';
  // Titre de prévisualisation : override item > label
  const activeLangGuard = typeof window !== 'undefined' ? undefined : undefined; // SSR-safe, calculé à l'usage
  void activeLangGuard;
  const previewTitle =
    item.previewTitleFr?.trim() ||
    item.label ||
    product?.name ||
    legacy?.name ||
    '';
  // Environnement affiché à côté du nom
  const environment: 'indoor' | 'outdoor' | 'both' | '' =
    item.environment === 'indoor' || item.environment === 'outdoor' || item.environment === 'both'
      ? item.environment
      : '';
  return {
    id: item.id,
    label: item.label || product?.name || legacy?.name || '',
    tag: legacy?.menuTag ?? product?.hero?.tags?.[0] ?? '',
    clickable,
    productSlug: item.productSlug ?? null,
    catalogSlug: item.catalogSlug ?? null,
    product,
    legacy,
    img: (item.customImg && item.customImg.trim()) || productImg(product) || legacy?.img || null,
    customUrl: item.customUrl?.trim() || null,
    customImg: item.customImg?.trim() || null,
    descEn,
    descFr,
    previewTitle,
    environment,
    rangeName: product?.rangeName ?? null,
  };
}

function buildMenuModel(
  menu: MegaMenu | null,
  products: ProductRecord[]
): { columns: MenuColumnModel[]; flat: MenuItemModel[] } {
  const productBySlug = new Map(products.map((p) => [p.slug, p]));
  const legacyBySlug = new Map(CATALOG_PRODUCTS.map((p) => [p.slug, p]));
  const configured =
    menu && Array.isArray(menu.columns) && menu.columns.length > 0 ? menu.columns : null;
  let columns: MenuColumnModel[];
  if (configured) {
    columns = configured
      .filter((c) => c && typeof c === 'object' && Array.isArray(c.items))
      .map((c) => ({
        id: c.id || 'col',
        titleEn: c.titleEn ?? '',
        titleFr: c.titleFr ?? '',
        descFr: c.descFr ?? '',
        descEn: c.descEn ?? '',
        items: c.items
          .filter((i) => i && typeof i === 'object')
          .filter((i) => i.visible !== false)
          .map((i) => makeModel(i, productBySlug, legacyBySlug, c.descFr ?? '', c.descEn ?? ''))
          .filter((m) => m.label),
      }));
  } else {
    // Pas de menu Firestore configuré → méga-menu vide.
    // On ne tombe plus sur MEGA_COLUMNS (fallback legacy codé en dur) pour
    // éviter d'afficher des produits "fantômes" quand l'admin a vidé le menu.
    columns = [];
  }
  const flat = columns.flatMap((c) => c.items);
  return { columns, flat };
}

const PixiaHeaderContent: React.FC<PixiaHeaderProps> = ({
  companyName = 'PIXIATECH',
  onOpenConsultation,
  forceSolidDark = false,
  productSections,
}) => {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const { products, menu } = useProducts();

  // ── Source de vérité unique ────────────────────────────────────────────
  // La locale vit dans I18nProvider (déjà monté au layout racine) : elle est
  // persistée en localStorage + cookie, donc elle survit au refresh et à la
  // navigation. Le header ne détient aucun état de langue : il ne fait que
  // dériver l'affichage de cette locale. Impossible d'avoir FR et EN actifs
  // en même temps, il n'existe qu'une seule valeur.
  const { locale, setLocale } = useI18n();
  const activeLang: Language = locale === 'en' ? 'EN' : 'FR';
  const pickLang = (target: Language) => {
    const next = target === 'EN' ? 'en' : 'fr';
    if (locale === next) return;
    setLocale(next);
  };

  // ── Onglet actif dérivé de la route ─────────────────────────────────────
  // La route courante est l'unique source de vérité du menu. Les quatre liens
  // de section (Marché / Projet / Technologie / À propos) n'existent que sur
  // l'accueil : ailleurs ils ne sont pas rendus, donc ils ne peuvent pas être
  // « actifs ». La surbrillance de section, elle, dérive du scroll sur
  // l'accueil uniquement (voir plus bas `activeSection`).
  const isHome = pathname === '/web' || pathname === '/web/' || pathname === '/';
  const routeKey: 'home' | 'products' | 'insights' | 'contact' | 'none' = isHome
    ? 'home'
    : pathname.startsWith('/web/products') ||
      pathname.startsWith('/web/product/') ||
      pathname.startsWith('/products') ||
      pathname.startsWith('/product/')
      ? 'products'
      : pathname.startsWith('/web/insights') || pathname.startsWith('/insights') ||
        pathname.startsWith('/web/nos-conseils') || pathname.startsWith('/nos-conseils')
        ? 'insights'
        : pathname.startsWith('/web/contact') || pathname.startsWith('/contact')
          ? 'contact'
          : 'none';
  const [activeSection, setActiveSection] = useState<string | null>(null);

  // ── Navigation interne de la fiche produit ──────────────────────────────
  // Contexte = route de fiche produit. Elle est rendue entre PRODUITS et
  // RESSOURCES : Accueil | Produits | [sections] | Ressources | Contact.
  // Hors fiche produit, `productNav` est vide et le header est inchangé.
  const isProductDetail =
    pathname.startsWith('/web/product/') || pathname.startsWith('/product/');
  const productNav = isProductDetail ? (productSections ?? []) : [];

  const webLink = (path: string) => {
    // Si l'URL courante commence par /web (historique sur app.pixiatech.com), on préserve /web.
    // Sinon sur pixiatech.com, on produit l'URL propre sans /web.
    if (pathname.startsWith('/web')) {
      return path === '/' ? '/web' : `/web${path}`;
    }
    return path;
  };

  const { isEditing, pages } = useCms();

  // Libellés du menu bureau : surcroquis `_elements` de la page identifiée par la
  // ROUTE (stable entre SSR et hydratation), avec repli sur la page d'accueil —
  // exactement la résolution du moteur CMS après hydratation. Lus au rendu, le
  // premier affichage porte déjà le libellé enregistré, sans bascule.
  const headerSlug = pathname.match(/\/(?:web\/)?product\/([^/]+)/)?.[1];
  const headerPageId = headerSlug
    ? `product__${headerSlug}`
    : routeKey === 'contact'
      ? 'contact'
      : routeKey === 'insights'
        ? 'insights'
        : 'home';
  const headerCms = (pages[headerPageId]?.sections?.header || pages['home']?.sections?.header || {}) as Record<string, unknown>;
  const navLabel = (pathKey: string, fallback: string) =>
    getCmsElementText(headerCms, pathKey, activeLang) || fallback;
  const megaMenuLocked = useStoreValue(megaMenuLockedStore);
  const isMegaLocked = isEditing && megaMenuLocked;

  const [scrolled, setScrolled] = useState(false);
  const [megaOpenState, setMegaOpenState] = useState(false);
  const megaOpen = isMegaLocked || megaOpenState;
  const setMegaOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setMegaOpenState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (isMegaLocked && !resolved) return true;
      return resolved;
    });
  };

  useEffect(() => {
    if (!isMegaLocked) {
      setMegaOpenState(false);
    }
  }, [isMegaLocked]);
  const [hoveredItemId, setHoveredItemId] = useState<string>('wp');
  const [previewImgFailed, setPreviewImgFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSubMenu, setMobileSubMenu] = useState<'main' | 'products'>('main');
  const [searchOpen, setSearchOpen] = useState(false);
  const [clientSession, setClientSession] = useState<ClientSessionStatus | null>(null);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientMenuOpen, setClientMenuOpen] = useState(false);
  const clientMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/boutique/session-status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.loggedIn === 'boolean') {
          setClientSession(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!clientMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (clientMenuRef.current && !clientMenuRef.current.contains(e.target as Node)) {
        setClientMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [clientMenuOpen]);

  const handleClientLogout = async () => {
    setClientMenuOpen(false);
    try {
      await fetch('/api/boutique/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setClientSession({ loggedIn: false });
  };

  const clientInitials = (() => {
    const label = clientSession?.displayName || clientSession?.email || '';
    if (!label) return 'C';
    const parts = label.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return label.slice(0, 2).toUpperCase();
  })();

  // Couleur d'accent courante — se met à jour quand ThemePanel dispatch l'événement
  const [accentColor, setAccentColor] = useState<string>('var(--accent, #C3F910)');

  // Écouter les changements de thème pour forcer un re-render des couleurs inline
  useEffect(() => {
    const onThemeChange = (e: Event) => {
      const detail = (e as CustomEvent<{ accent: string }>).detail;
      if (detail?.accent) setAccentColor(detail.accent);
    };
    window.addEventListener('pixiatech-theme-change', onThemeChange);
    // Lire la valeur courante immédiatement
    const current = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    if (current) setAccentColor(current);
    return () => window.removeEventListener('pixiatech-theme-change', onThemeChange);
  }, []);

  const prevScrollRef = useRef(0);
  const headerRootRef = useRef<HTMLDivElement>(null);

  // Scroll listener
  useEffect(() => {
    let anim = 0;
    const handleScroll = () => {
      if (!anim) {
        anim = requestAnimationFrame(() => {
          anim = 0;
          const y = window.scrollY;
          setScrolled(y > 12);
          if (megaOpen && Math.abs(y - prevScrollRef.current) > 30) {
            setMegaOpen(false);
          }
          prevScrollRef.current = y;
        });
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, [megaOpen]);

  // Keyboard shortcut Cmd+K or Ctrl+K for search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ── Section active de l'accueil (uniquement) ───────────────────────────
  // Mécanisme distinct de la page active, qui vient de la route. On mesure
  // lequel des quatre ancres est le plus proche du haut de la fenêtre ; hors
  // accueil le listener est retiré, donc aucune section ne peut être active.
  useEffect(() => {
    if (!isHome) {
      setActiveSection(null);
      return;
    }
    // L'ordre du DOM n'est PAS l'ordre du menu : sur l'accueil le manifeste
    // (#manifesto) est rendu bien avant #markets. On ne peut donc pas
    // "prendre le dernier qui matche" - il faut le plus proche du haut, c'est
    // a-dire le `top` le plus grand qui reste sous la ligne de flottaison.
    const IDS = ['#markets', '#projects', '#technology', '#manifesto'];
    let anim = 0;
    const measure = () => {
      anim = 0;
      let found: string | null = null;
      let bestTop = -Infinity;
      for (const id of IDS) {
        const el = document.querySelector(id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= 120 && top > bestTop) {
          bestTop = top;
          found = id;
        }
      }
      setActiveSection(found);
    };
    const handleScroll = () => {
      if (!anim) anim = requestAnimationFrame(measure);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    // Un redimensionnement change la position des ancres : sans cela l'onglet
    // resterait fige sur la section mesuree a l'ancienne largeur.
    window.addEventListener('resize', handleScroll);
    handleScroll();
    return () => {
      cancelAnimationFrame(anim);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [isHome]);

  const productBySlug = useMemo(() => new Map(products.map((p) => [p.slug, p])), [products]);

  const model = useMemo(() => buildMenuModel(menu, products), [menu, products]);

  // Grille de la zone gauche. Le nombre de colonnes vient du CMS et peut
  // changer a tout moment : on borne donc la largeur d'une colonne plutot que
  // de fixer un nombre de pistes. `minmax(0, ...)` empeche un libelle long
  // d'imposer sa largeur minimale et de franchir le separateur vers la carte.
  const leftColumnsTemplate = useMemo(() => {
    const n = model.columns.length;
    if (n === 0) return 'minmax(0, 1fr)';
    if (n <= 3) return `repeat(${n}, minmax(0, 1fr))`;
    return 'repeat(auto-fit, minmax(180px, 1fr))';
  }, [model.columns.length]);

  const hoveredItem =
    model.flat.find((m) => m.id === hoveredItemId) ?? model.flat.find((m) => m.clickable) ?? null;

  const preview = hoveredItem;
  // Titre grand : on préfère le vrai nom du produit Firestore pour éviter
  // d'afficher le même texte que le label de rangeName (doublon).
  const previewName =
    preview?.product?.name ||
    preview?.legacy?.name ||
    preview?.previewTitle ||
    preview?.label ||
    '';
  const previewRangeName = preview?.rangeName ?? preview?.product?.rangeName ?? null;
  const previewImgRaw = preview?.img ?? null;
  useEffect(() => setPreviewImgFailed(false), [previewImgRaw]);
  const previewImg = previewImgRaw && !previewImgFailed ? previewImgRaw : null;
  const previewPitch = preview?.legacy?.pitch ?? '';
  const isGlobalDesc = menu?.descriptionMode === 'global';
  const globalDesc = activeLang === 'FR' ? menu?.globalMessageFr : menu?.globalMessageEn;
  const previewDesc = (isGlobalDesc && globalDesc?.trim())
    ? globalDesc.trim()
    : (activeLang === 'FR' ? preview?.descFr ?? '' : preview?.descEn ?? '');
  const isClassicMenu = menu?.headerMenuType === 'classic';
  const insightsSlug = menu?.insightsSlug?.trim() || 'nos-conseils';

  const navigateTo = (target: { clickable: boolean; productSlug: string | null; customUrl?: string | null }) => {
    if (!target.clickable) return;
    setMegaOpen(false);
    setMobileMenuOpen(false);
    setSearchOpen(false);
    if (target.customUrl) {
      if (target.customUrl.startsWith('http://') || target.customUrl.startsWith('https://')) {
        window.open(target.customUrl, '_blank', 'noopener,noreferrer');
      } else {
        router.push(webLink(target.customUrl));
      }
      return;
    }
    if (target.productSlug) {
      trackProductClick(target.productSlug);
      router.push(webLink(`/product/${target.productSlug}`));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navigateBySlug = (slug: string) => {
    const p = productBySlug.get(slug);
    if (p && p.status === 'published') {
      navigateTo({ clickable: true, productSlug: p.slug });
    }
  };

  const handleNavAnchor = (hash: string) => {
    setMegaOpen(false);
    setMobileMenuOpen(false);
    const el = document.querySelector(hash);
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const searchProducts = useMemo(
    () =>
      products
        .filter((p) => p.status === 'published')
        .map((p) => ({
          slug: p.slug,
          name: p.name,
          tag: p.hero?.tags?.[0] ?? '',
          shortEn: p.description?.shortEn ?? '',
          shortFr: p.description?.shortFr ?? '',
          img: productImg(p) ?? '',
        })),
    [products]
  );

  const clickableCount = model.flat.filter((m) => m.clickable).length;

  const [isLightMode, setIsLightMode] = useState(false);

  // Dynamic theme detection on scroll (Upflow Studio style)
  // Inspects the section directly underneath the header to toggle between light & dark contrast
  useEffect(() => {
    let animId = 0;

    const detectTheme = () => {
      animId = 0;
      if (forceSolidDark || megaOpen || mobileMenuOpen) {
        setIsLightMode(false);
        return;
      }

      // Midpoint of the header in viewport coordinates
      const headerH = headerRootRef.current?.offsetHeight || (scrolled ? 64 : 88);
      const probeY = headerH / 2;

      // Find all sections or major containers in the DOM
      const sections = Array.from(
        document.querySelectorAll<HTMLElement>(
          'section, [data-cms-section]'
        )
      );

      let activeSection: HTMLElement | null = null;
      for (const sec of sections) {
        if (headerRootRef.current && headerRootRef.current.contains(sec)) continue;
        if (sec.closest('[data-cms-ignore]') || sec.id === 'cms-editor-root') continue;
        if (sec.getAttribute('aria-hidden') === 'true' || sec.offsetParent === null) continue;

        const rect = sec.getBoundingClientRect();
        // Check if the section encompasses the header's vertical center
        if (rect.top <= probeY && rect.bottom > probeY) {
          activeSection = sec;
          break;
        }
      }

      let light = false;

      if (activeSection) {
        const explicitHeaderTheme =
          activeSection.getAttribute('data-header-theme') ||
          activeSection.querySelector('[data-header-theme]')?.getAttribute('data-header-theme');
        const id = (activeSection.id || activeSection.getAttribute('data-cms-section') || '').toLowerCase();
        const className = (activeSection.className || '').toLowerCase();

        if (explicitHeaderTheme === 'light') {
          light = true;
        } else if (explicitHeaderTheme === 'dark') {
          light = false;
        } else if (['products', 'manifesto', 'pitch', 'insights', 'fieldwork'].includes(id)) {
          light = true;
        } else if (['top', 'hero', 'markets', 'technology', 'projects', 'process', 'experience', 'next', 'contact'].includes(id)) {
          light = false;
        } else if (className.includes('theme-light') || className.includes('bg-[#f5f4f0]') || className.includes('bg-white')) {
          light = true;
        } else if (className.includes('theme-dark') || className.includes('bg-[#080808]') || className.includes('bg-[#0d0d0c]') || className.includes('bg-black')) {
          light = false;
        } else {
          // Check inline style or computed background color
          const style = (activeSection.getAttribute('style') || '').toLowerCase();
          if (style.includes('#f5f4f0') || style.includes('#ffffff') || style.includes('white') || style.includes('rgb(245, 244, 240)')) {
            light = true;
          } else if (style.includes('#080808') || style.includes('#0d0d0c') || style.includes('#000') || style.includes('black')) {
            light = false;
          } else {
            // Traverse up computed background color
            let cur: HTMLElement | null = activeSection;
            while (cur && cur !== document.documentElement && cur !== document.body) {
              const bg = window.getComputedStyle(cur).backgroundColor;
              if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
                const m = bg.match(/\d+/g);
                if (m && m.length >= 3) {
                  const r = parseInt(m[0], 10);
                  const g = parseInt(m[1], 10);
                  const b = parseInt(m[2], 10);
                  const a = m[3] !== undefined ? parseFloat(m[3]) : 1;
                  if (a > 0.4) {
                    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                    light = lum > 140;
                    break;
                  }
                }
              }
              cur = cur.parentElement;
            }
          }
        }
      } else {
        // Aucune <section> détectée : scan DOM réel sous le centre du header
        // pour détecter la couleur de fond de la page (pages intérieures, main, div…)
        const probeX = typeof window !== 'undefined' ? window.innerWidth / 2 : 0;
        const isKnownLightPage =
          pathname.includes('nos-conseils') ||
          pathname.includes('insights') ||
          pathname.includes('products') ||
          pathname.includes('contact');

        // Récupérer la pile complète d'éléments à ces coordonnées (évite d'être bloqué par le header fixed zIndex 200)
        let stack: Element[] = [];
        try {
          if (typeof document !== 'undefined' && document.elementsFromPoint) {
            stack = document.elementsFromPoint(probeX, probeY);
          }
        } catch {
          stack = [];
        }

        // Trouver le premier élément réel SOUS le header
        const underElement = (stack.find(
          (el) => el !== headerRootRef.current && !headerRootRef.current?.contains(el)
        ) || null) as HTMLElement | null;

        let cur: HTMLElement | null = underElement;
        let found = false;

        while (cur && cur !== document.documentElement && cur !== document.body) {
          const bg = window.getComputedStyle(cur).backgroundColor;
          if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
            const m = bg.match(/\d+/g);
            if (m && m.length >= 3) {
              const r = parseInt(m[0], 10);
              const g = parseInt(m[1], 10);
              const b = parseInt(m[2], 10);
              const a = m[3] !== undefined ? parseFloat(m[3]) : 1;
              if (a > 0.4) {
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                light = lum > 140;
                found = true;
                break;
              }
            }
          }
          cur = cur.parentElement;
        }

        // Si la couleur n'a pas pu être résolue par la pile (ex: tout en haut de page),
        // utiliser la nature de la page : les pages intérieures (Nos conseils, Produits) ont un fond clair !
        if (!found) {
          light = isKnownLightPage;
        }
      }

      setIsLightMode(light);
    };

    const handleScroll = () => {
      if (!animId) {
        animId = requestAnimationFrame(detectTheme);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    window.addEventListener('pixia-header-recheck', handleScroll);
    detectTheme();

    return () => {
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      window.removeEventListener('pixia-header-recheck', handleScroll);
    };
  }, [scrolled, megaOpen, forceSolidDark, mobileMenuOpen, pathname]);

  const isLight = isLightMode && !forceSolidDark && !megaOpen;

  // True translucent frosted glass (effet verre dépoli)
  // Always visible at the top and while scrolling, adapting to light/dark background
  const navBackground = isLight
    ? 'rgba(245, 244, 240, 0.72)'
    : 'rgba(8, 8, 8, 0.62)';

  const navBorderColor = isLight
    ? 'rgba(17, 17, 16, 0.08)'
    : 'rgba(255, 255, 255, 0.1)';

  const navBoxShadow = isLight
    ? '0 8px 32px 0 rgba(0, 0, 0, 0.05), inset 0 -1px 0 0 rgba(255, 255, 255, 0.6)'
    : '0 8px 32px 0 rgba(0, 0, 0, 0.5), inset 0 -1px 0 0 rgba(255, 255, 255, 0.08)';

  // Racine CMS du header : aucun wrapper ajouté, le `fixed` est intact.
  useRegisterCmsSection(headerRootRef, 'header');

  return (
    <>
      <div
        ref={headerRootRef}
        data-cms-section="header"
        onMouseLeave={() => setMegaOpen(false)}
        style={{
          position: 'fixed',
          top: 'calc(var(--admin-bar-h, 0px) + var(--preview-bar-h, 0px) + var(--cms-section-bar-h, 0px))',
          left: 0,
          right: 0,
          zIndex: 200,
          ...(isLight ? { '--accent': '#111110' } : {}),
        } as React.CSSProperties}
      >
        <style>{`
          .pxt-nav-link {
            font-size: 11.5px;
            letter-spacing: .16em;
            text-transform: uppercase;
            font-weight: 700;
            color: var(--pxt-nav-color, #FFFFFF);
            padding: 10px 0;
            border-bottom: 2px solid transparent;
            white-space: nowrap;
            transition: color .25s ease, border-color .25s ease;
            text-decoration: none;
            cursor: pointer;
          }
          .pxt-nav-link:hover {
            color: var(--accent, #C3F910);
            border-bottom-color: var(--accent, #C3F910);
          }
          .pxt-nav-link.active {
            color: var(--accent, #C3F910);
            border-bottom-color: var(--accent, #C3F910);
          }
          .mega-card-item:hover .mega-title {
            color: var(--accent, #C3F910);
          }
          .nav-desktop-cta { display: none !important; }
          .nav-desktop-action { display: inline-flex !important; }
          @media (min-width: 1560px) {
            .nav-desktop-cta { display: inline-flex !important; }
          }
          @media (max-width: 1240px) {
            .nav-desktop-links { display: none !important; }
            .nav-burger-btn { display: inline-flex !important; }
          }
          /* Sur mobile (<= 900px) : masquer les actions secondaires de la navbar.
             Seuls le Logo PIXIATECH à gauche et le Burger à droite restent affichés. */
          @media (max-width: 900px) {
            .nav-desktop-action { display: none !important; }
            .nav-desktop-cta { display: none !important; }
          }
          @keyframes pxtSlideDown {
            0% {
              opacity: 0;
              transform: translateY(-20px);
            }
            100% {
              opacity: 1;
              transform: translateY(0);
            }
          }
          .nav-mobile {
            animation: pxtSlideDown 0.32s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            will-change: transform, opacity;
          }
        `}</style>

        {/* Top Navbar */}
        <nav
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'clamp(12px, 1.4vw, 28px)',
            padding: '0 clamp(16px, 2.1vw, 52px)',
            height: scrolled ? 64 : 88,
            background: navBackground,
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            borderBottom: '1px solid ' + navBorderColor,
            boxShadow: navBoxShadow,
            transition:
              'background .35s ease, border-color .35s ease, box-shadow .35s ease, height .45s cubic-bezier(.2,.8,.2,1)',
            '--pxt-nav-color': isLight ? '#111110' : '#FFFFFF',
            ...(isLight ? { '--pxt-nav-hover': '#000000', '--pxt-nav-active': '#000000' } : {}),
          } as React.CSSProperties}
        >
          {/* Logo / Brand Name */}
          <a
            href="https://pixiatech.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="no-acc font-tech text-2xl lg:text-3xl tracking-widest hover:opacity-75"
            style={{
              color: isLight ? '#111110' : '#FFFFFF',
              fontWeight: 800,
              transition: 'color .3s ease, opacity .2s ease',
              textDecoration: 'none',
            }}
          >
            PIXIATECH
          </a>

          {/* Desktop Navigation Links */}
          <div
            className="nav-desktop-links"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'clamp(12px, 1.3vw, 30px)',
              // `flex: 0 0 auto` : le conteneur ne se comprime JAMAIS sous sa
              // largeur intrinsèque. Les libelles sont en white-space: nowrap,
              // donc avant ce correctif un `0 1 auto` laissait deborder le
              // texte HORS de la boite : il passait sous le cluster FR/EN, qui
              // rendait CONTACT incliquable. La largeur qui manque se regle
              // maintenant sur les breakpoints CSS ci-dessus, pas en
              // compressant les liens.
              flex: '0 0 auto',
            }}
          >
            {/* Home */}
            <a
              href={webLink('/')}
              onClick={(e) => {
                e.preventDefault();
                setMegaOpen(false);
                setMobileMenuOpen(false);
                router.push(webLink('/'));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`pxt-nav-link ${routeKey === 'home' && !activeSection ? 'active' : ''}`}
              data-cms-react-managed="text"
            >
              {navLabel('nav:1/div:1/a:1', activeLang === 'FR' ? 'ACCUEIL' : 'HOME')}
            </a>

            {/* Products trigger: hover opens Mega Menu if mode is 'mega', or direct link if 'classic' */}
            {isClassicMenu ? (
              <a
                href={webLink('/products')}
                onClick={(e) => {
                  e.preventDefault();
                  setMegaOpen(false);
                  setMobileMenuOpen(false);
                  router.push(webLink('/products'));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`pxt-nav-link ${routeKey === 'products' ? 'active' : ''}`}
              >
                {activeLang === 'FR' ? 'PRODUITS' : 'PRODUCTS'}
              </a>
            ) : (
              <span
                onMouseEnter={() => setMegaOpen(true)}
                onClick={() => setMegaOpen((prev) => !prev)}
                className={`pxt-nav-link ${routeKey === 'products' ? 'active' : ''}`}
                data-cms-react-managed="text"
              >
                {navLabel('nav:1/div:1/span:1', activeLang === 'FR' ? 'PRODUITS' : 'PRODUCTS').replace(/\s*▾$/, '')} ▾
              </span>
            )}

            {/* Navigation interne de la FICHE produit — ancre de section de la
                page courante. Rendue seulement sur /web/product/*, et seulement
                pour les sections réellement présentes sur cette fiche. */}
            {productNav.map((s, navIdx) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavAnchor(`#${s.id}`);
                }}
                className="pxt-nav-link"
                data-cms-react-managed="text"
              >
                {navLabel(`nav:1/div:1/a:${navIdx + 2}`, s.label)}
              </a>
            ))}

            {/*
              In-page anchors with smooth scroll.
              Rendus sur l'accueil seulement : ce sont des sections de la page
              d'accueil, pas des routes. Sur /web/contact, /web/insights ou
              /web/products, elles disparaissent du menu.
            */}
            {isHome && (
              <>
                <a
                  href="#markets"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavAnchor('#markets');
                  }}
                  className={`pxt-nav-link ${activeSection === '#markets' ? 'active' : ''}`}
                  data-cms-react-managed="text"
                >
                  {navLabel('nav:1/div:1/a:2', activeLang === 'FR' ? 'MARCHÉS' : 'MARKETS')}
                </a>

                <a
                  href="#projects"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavAnchor('#projects');
                  }}
                  className={`pxt-nav-link ${activeSection === '#projects' ? 'active' : ''}`}
                  data-cms-react-managed="text"
                >
                  {navLabel('nav:1/div:1/a:3', activeLang === 'FR' ? 'PROJETS' : 'PROJECTS')}
                </a>

                <a
                  href="#technology"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavAnchor('#technology');
                  }}
                  className={`pxt-nav-link ${activeSection === '#technology' ? 'active' : ''}`}
                  data-cms-react-managed="text"
                >
                  {navLabel('nav:1/div:1/a:4', activeLang === 'FR' ? 'TECHNOLOGIE' : 'TECHNOLOGY')}
                </a>

                <a
                  href="#manifesto"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavAnchor('#manifesto');
                  }}
                  className={`pxt-nav-link ${activeSection === '#manifesto' ? 'active' : ''}`}
                  data-cms-react-managed="text"
                >
                  {navLabel('nav:1/div:1/a:5', activeLang === 'FR' ? 'À PROPOS' : 'ABOUT')}
                </a>
              </>
            )}

            <a
              href={webLink('/' + insightsSlug)}
              onClick={(e) => {
                e.preventDefault();
                setMegaOpen(false);
                setMobileMenuOpen(false);
                router.push(webLink('/' + insightsSlug));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`pxt-nav-link ${routeKey === 'insights' ? 'active' : ''}`}
              data-cms-react-managed="text"
            >
              {navLabel(
                `nav:1/div:1/a:${isHome ? 6 : isProductDetail ? productNav.length + 2 : 2}`,
                activeLang === 'FR' ? 'NOS CONSEILS' : 'INSIGHTS'
              )}
            </a>

            <a
              href={webLink('/contact')}
              onClick={(e) => {
                e.preventDefault();
                setMegaOpen(false);
                setMobileMenuOpen(false);
                router.push(webLink('/contact'));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`pxt-nav-link ${routeKey === 'contact' ? 'active' : ''}`}
              data-cms-react-managed="text"
            >
              {navLabel(
                `nav:1/div:1/a:${isHome ? 7 : isProductDetail ? productNav.length + 3 : 3}`,
                'CONTACT'
              )}
            </a>
          </div>

          {/* Right Action Icons & CTA */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'clamp(12px, 1.6vw, 24px)',
              flex: 'none',
            }}
          >
            {/* Administration (accès à l'espace admin) — même icône Shield que l'app */}
            <button
              type="button"
              aria-label="Administration"
              title="Administration"
              className="nav-desktop-action no-acc"
              onClick={() => {
                setMegaOpen(false);
                setMobileMenuOpen(false);
                router.push('/admin');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                background: 'transparent',
                border: 0,
                padding: 4,
                cursor: 'pointer',
                color: isLight ? '#111110' : '#FFFFFF',
                transition: 'color .25s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = isLight ? '#000000' : accentColor;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = isLight ? '#111110' : '#FFFFFF';
              }}
            >
              <Shield size={18} strokeWidth={2.2} />
            </button>

            {/* Bouton bascule de langue (pilote par la locale, design pilule Upflow) */}
            <button
              data-cms-ignore
              type="button"
              className="nav-desktop-action no-acc"
              onClick={() => pickLang(activeLang === 'FR' ? 'EN' : 'FR')}
              title={activeLang === 'FR' ? 'Passer en anglais' : 'Switch to French'}
              aria-label={activeLang === 'FR' ? 'Passer en anglais' : 'Switch to French'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 9999,
                background: isLight ? 'rgba(17, 17, 16, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                border: '1px solid ' + (isLight ? 'rgba(17, 17, 16, 0.2)' : 'rgba(255, 255, 255, 0.2)'),
                color: isLight ? '#111110' : '#FFFFFF',
                fontSize: 11.5,
                fontWeight: 700,
                letterSpacing: '.06em',
                cursor: 'pointer',
                transition: 'all .25s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = isLight ? '#111110' : accentColor;
                e.currentTarget.style.color = isLight ? '#000000' : accentColor;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = isLight ? 'rgba(17, 17, 16, 0.2)' : 'rgba(255, 255, 255, 0.2)';
                e.currentTarget.style.color = isLight ? '#111110' : '#FFFFFF';
              }}
            >
              <Globe size={13} strokeWidth={2} style={{ color: 'currentColor' }} />
              <span>{activeLang}</span>
            </button>

            {/* Espace client (session directe ou connexion directe sans quitter le site) */}
            <div ref={clientMenuRef} style={{ position: 'relative' }} className="nav-desktop-action">
              {clientSession?.loggedIn ? (
                <>
                  <button
                    type="button"
                    aria-label={activeLang === 'EN' ? 'Client Space' : 'Espace client'}
                    title={clientSession.displayName || clientSession.email || (activeLang === 'EN' ? 'Client Space' : 'Espace client')}
                    className="no-acc"
                    onClick={() => {
                      setMegaOpen(false);
                      setMobileMenuOpen(false);
                      setClientMenuOpen((v) => !v);
                    }}
                    style={{
                      position: 'relative',
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      border: `1.5px solid ${isLight ? 'rgba(17,17,16,0.2)' : 'rgba(255,255,255,0.28)'}`,
                      background: isLight ? '#111110' : '#FFFFFF',
                      color: isLight ? '#FFFFFF' : '#111110',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      padding: 0,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.02em',
                      overflow: 'visible',
                    }}
                  >
                    {clientSession.avatarUrl ? (
                      <img
                        src={clientSession.avatarUrl}
                        alt={clientSession.displayName || 'Client'}
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: '50%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <span>{clientInitials}</span>
                    )}
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        bottom: -1,
                        right: -1,
                        width: 9,
                        height: 9,
                        borderRadius: '50%',
                        backgroundColor: '#22C55E',
                        border: `1.5px solid ${isLight ? '#FFFFFF' : '#111110'}`,
                      }}
                    />
                  </button>

                  {clientMenuOpen && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 10px)',
                        right: 0,
                        width: 240,
                        borderRadius: 14,
                        backgroundColor: '#FFFFFF',
                        color: '#111110',
                        boxShadow: '0 18px 45px rgba(0, 0, 0, 0.22)',
                        border: '1px solid rgba(17, 17, 16, 0.08)',
                        padding: 8,
                        zIndex: 1000,
                      }}
                    >
                      <div
                        style={{
                          padding: '8px 10px 10px',
                          borderBottom: '1px solid rgba(17, 17, 16, 0.08)',
                          marginBottom: 6,
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#111110', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {clientSession.displayName || clientSession.companyName || (activeLang === 'EN' ? 'Client Account' : 'Compte client')}
                        </div>
                        {clientSession.email && (
                          <div style={{ fontSize: 11.5, color: '#6B7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {clientSession.email}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setClientMenuOpen(false);
                          window.location.href = '/mon-compte/tableau-de-bord';
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '9px 10px',
                          borderRadius: 9,
                          border: 'none',
                          background: 'transparent',
                          color: '#111110',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <LayoutDashboard size={15} />
                        <span>{activeLang === 'EN' ? 'Dashboard' : 'Tableau de bord'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setClientMenuOpen(false);
                          window.location.href = '/mon-compte/commandes';
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '9px 10px',
                          borderRadius: 9,
                          border: 'none',
                          background: 'transparent',
                          color: '#111110',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <ShoppingBag size={15} />
                        <span>{activeLang === 'EN' ? 'My orders' : 'Mes commandes'}</span>
                      </button>

                      <div style={{ height: 1, backgroundColor: 'rgba(17, 17, 16, 0.08)', margin: '6px 0' }} />

                      <button
                        type="button"
                        onClick={handleClientLogout}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '9px 10px',
                          borderRadius: 9,
                          border: 'none',
                          background: 'transparent',
                          color: '#DC2626',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <LogOut size={15} />
                        <span>{activeLang === 'EN' ? 'Sign out' : 'Déconnexion'}</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  aria-label={activeLang === 'EN' ? 'Client Space' : 'Espace client'}
                  title={activeLang === 'EN' ? 'Client Space' : 'Espace client'}
                  className="no-acc"
                  onClick={() => {
                    setMegaOpen(false);
                    setMobileMenuOpen(false);
                    setClientModalOpen(true);
                  }}
                  style={{
                    background: isLight ? 'rgba(17, 17, 16, 0.06)' : 'rgba(255, 255, 255, 0.1)',
                    border: `1px solid ${isLight ? 'rgba(17, 17, 16, 0.16)' : 'rgba(255, 255, 255, 0.22)'}`,
                    borderRadius: 9999,
                    cursor: 'pointer',
                    padding: '6px 13px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    color: isLight ? '#111110' : '#FFFFFF',
                    fontSize: 12.5,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    transition: 'background-color 0.2s ease, border-color 0.2s ease, color 0.25s ease',
                  }}
                >
                  <User size={15} strokeWidth={2} />
                  <span>{activeLang === 'EN' ? 'Client Space' : 'Espace client'}</span>
                </button>
              )}
            </div>

            <div
              className="nav-desktop-action"
              style={{
                width: 1,
                height: 18,
                background: isLight ? 'rgba(17, 17, 16, 0.2)' : 'rgba(255, 255, 255, 0.2)',
                transition: 'background .35s ease',
              }}
            />

            {/* Search Button (⌘K) */}
            <button
              type="button"
              aria-label={activeLang === 'FR' ? 'Recherche' : 'Search'}
              title={activeLang === 'FR' ? 'Recherche (⌘K)' : 'Search (⌘K)'}
              className="nav-desktop-action no-acc"
              onClick={() => {
                setMegaOpen(false);
                setSearchOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                background: 'transparent',
                border: 0,
                padding: 4,
                cursor: 'pointer',
                color: isLight ? '#111110' : '#FFFFFF',
                transition: 'color .25s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = isLight ? '#000000' : accentColor;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = isLight ? '#111110' : '#FFFFFF';
              }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.5" y2="16.5" />
              </svg>
            </button>

            {/* Start a Project CTA Button — Upflow Studio Pill Style */}
            <button
              type="button"
              onClick={() => {
                setMegaOpen(false);
                window.location.href = START_PROJECT_URL;
              }}
              className="nav-desktop-cta no-acc"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '9px clamp(18px, 1.4vw, 24px)',
                borderRadius: 9999,
                border: '1.5px solid ' + (isLight ? '#111110' : 'rgba(255, 255, 255, 0.7)'),
                background: 'transparent',
                color: isLight ? '#111110' : '#FFFFFF',
                fontSize: 11.5,
                letterSpacing: 'clamp(.08em, .1vw, .12em)',
                fontWeight: 700,
                textTransform: 'uppercase',
                cursor: 'pointer',
                transition: 'all .25s ease',
              }}
              onMouseEnter={(e) => {
                if (isLight) {
                  e.currentTarget.style.backgroundColor = '#111110';
                  e.currentTarget.style.color = '#FFFFFF';
                  e.currentTarget.style.borderColor = '#111110';
                } else {
                  e.currentTarget.style.backgroundColor = '#FFFFFF';
                  e.currentTarget.style.color = '#080808';
                  e.currentTarget.style.borderColor = '#FFFFFF';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = isLight ? '#111110' : '#FFFFFF';
                e.currentTarget.style.borderColor = isLight ? '#111110' : 'rgba(255, 255, 255, 0.7)';
              }}
            >
              {activeLang === 'FR' ? 'Démarrer un projet' : 'Start a Project'}
            </button>

            {/* Mobile Hamburger Toggle Button (Upflow Studio minimal style) */}
            <button
              type="button"
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => {
                setMobileMenuOpen((prev) => !prev);
                setMobileSubMenu('main');
              }}
              className="nav-burger-btn no-acc"
              style={{
                display: 'none',
                width: 40,
                height: 40,
                borderRadius: 9999,
                border: '1.5px solid ' + (isLight ? '#111110' : 'rgba(255, 255, 255, 0.7)'),
                background: isLight ? 'rgba(17, 17, 16, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                color: isLight ? '#111110' : '#FFFFFF',
                cursor: 'pointer',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                gap: 5,
                padding: 0,
                transition: 'all .25s ease',
              }}
            >
              {mobileMenuOpen ? (
                <span style={{ fontSize: 22, lineHeight: 1, color: isLight ? '#111110' : '#FFFFFF' }}>×</span>
              ) : (
                <>
                  <span style={{ width: 18, height: 2, background: isLight ? '#111110' : '#FFFFFF', borderRadius: 1 }} />
                  <span style={{ width: 18, height: 2, background: isLight ? '#111110' : '#FFFFFF', borderRadius: 1 }} />
                </>
              )}
            </button>
          </div>
        </nav>

        {/* Mega Menu Dropdown */}
        {megaOpen && (
          <div
            className="mega"
            style={{
              background: 'rgba(10,10,10,.98)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              borderBottom: '1px solid #1F1F1F',
              maxHeight: 'calc(100vh - 90px)',
              overflow: 'hidden',
              color: '#EDEBE6',
            }}
          >
            <div
              style={{
                maxWidth: 1520,
                margin: '0 auto',
                padding: '44px clamp(24px, 3.4vw, 56px) 52px',
                display: 'grid',
                // Deux zones seulement : la piste de gauche contient toutes les
                // colonnes, celle de droite la carte. Le nombre de colonnes ne
                // peut donc plus deplacer la carte.
                gridTemplateColumns: 'minmax(0, 3fr) 1.3fr',
                gap: 48,
                alignItems: 'stretch',
              }}
            >
              {/* ZONE GAUCHE : categories + produits, scroll vertical independant. */}
              <div
                style={{
                  minWidth: 0,
                  maxHeight: 'calc(100vh - 186px)',
                  overflowY: 'auto',
                  overflowX: 'hidden',
                  display: 'grid',
                  gridTemplateColumns: leftColumnsTemplate,
                  gap: 48,
                  alignContent: 'start',
                }}
              >
                {model.columns.map((col) => (
                  <div key={col.id} style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 10.5,
                        letterSpacing: '.22em',
                        color: '#7A7A76',
                        marginBottom: 20,
                        fontFamily: 'var(--font-mono)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {activeLang === 'FR' ? col.titleFr : col.titleEn}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
                      {col.items.map((m) => {
                        const isHovered = hoveredItem?.id === m.id;
                        return (
                          <div
                            key={m.id}
                            className="mega-card-item"
                            onMouseEnter={() => setHoveredItemId(m.id)}
                            onClick={() => navigateTo(m)}
                            style={{
                              cursor: m.clickable ? 'pointer' : 'default',
                              opacity: m.clickable ? 1 : 0.45,
                              display: 'flex',
                              alignItems: 'baseline',
                              justifyContent: 'space-between',
                              gap: 12,
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                              <span
                                className="mega-title"
                                style={{
                                  fontSize: 15,
                                  fontWeight: 600,
                                  color: isHovered ? accentColor : '#EDEBE6',
                                  transition: 'color .2s ease',
                                }}
                              >
                                {m.label}
                              </span>
                            </div>
                            <span
                              style={{
                                fontSize: 10,
                                fontFamily: 'var(--font-mono)',
                                color: isHovered ? '#fff' : '#7A7A76',
                                letterSpacing: '.1em',
                                textTransform: 'uppercase',
                              }}
                            >
                              {m.environment === 'indoor'
                                ? activeLang === 'FR' ? 'INTÉRIEUR' : 'INDOOR'
                                : m.environment === 'outdoor'
                                  ? activeLang === 'FR' ? 'EXTÉRIEUR' : 'OUTDOOR'
                                  : m.environment === 'both'
                                    ? activeLang === 'FR' ? 'INT. & EXT.' : 'IN & OUT'
                                    : m.tag || (m.clickable ? '' : activeLang === 'FR' ? 'INDISPONIBLE' : 'UNAVAILABLE')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* ZONE DROITE : carte fixe. Elle ne depend que de son propre
                  contenu, jamais du nombre de colonnes a gauche. */}
              <div
                style={{
                  borderLeft: '1px solid #1F1F1F',
                  paddingLeft: 44,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minWidth: 0,
                  position: 'sticky',
                  top: 0,
                }}
              >
                <div>
                  <div
                    style={{
                      width: '100%',
                      height: 230,
                      position: 'relative',
                      overflow: 'hidden',
                      background: '#050505',
                      border: '1px solid #1c1c1b',
                      marginBottom: 18,
                    }}
                  >
                    {previewImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewImg}
                        alt={previewName}
                        onError={() => setPreviewImgFailed(true)}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          transition: 'transform .4s ease',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontFamily: 'var(--font-mono)',
                          letterSpacing: '.22em',
                          textTransform: 'uppercase',
                          color: '#3F3F3F',
                          padding: 20,
                          textAlign: 'center',
                        }}
                      >
                        {previewName || '—'}
                      </div>
                    )}
                    {previewPitch && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 10,
                          right: 10,
                          background: 'rgba(0,0,0,0.75)',
                          padding: '4px 8px',
                          fontSize: 10,
                          fontFamily: 'var(--font-mono)',
                          color: accentColor,
                          letterSpacing: '.1em',
                        }}
                      >
                        {previewPitch}
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      fontSize: 10.5,
                      letterSpacing: '.22em',
                      color: '#7A7A76',
                      marginBottom: 6,
                      fontFamily: 'var(--font-mono)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>
                      {previewRangeName
                        ? (activeLang === 'FR' ? 'GAMME' : 'RANGE')
                        : (activeLang === 'FR' ? 'SÉRIE SÉLECTIONNÉE' : 'FEATURED SERIES')}
                    </span>
                    {previewRangeName && (
                      <span
                        style={{
                          color: accentColor,
                          fontWeight: 700,
                          fontSize: 10.5,
                          letterSpacing: '.14em',
                        }}
                      >
                        {previewRangeName}
                      </span>
                    )}
                    {preview?.environment && (
                      <span
                        style={{
                          color: accentColor,
                          background: 'rgba(255,255,255,0.06)',
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: 9.5,
                          letterSpacing: '.12em',
                          textTransform: 'uppercase',
                        }}
                      >
                        {preview.environment === 'indoor'
                          ? activeLang === 'FR' ? 'INTÉRIEUR' : 'INDOOR'
                          : preview.environment === 'outdoor'
                            ? activeLang === 'FR' ? 'EXTÉRIEUR' : 'OUTDOOR'
                            : activeLang === 'FR' ? 'INT. & EXT.' : 'IN & OUT'}
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: 20, fontWeight: 800, color: '#F5F4F0', marginBottom: 6 }}>
                    {previewName || '—'}
                  </div>

                  <p
                    style={{
                      fontSize: 13,
                      lineHeight: 1.55,
                      color: '#A3A3A3',
                      margin: '0 0 16px',
                      minHeight: 48,
                    }}
                  >
                    {previewDesc}
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14 }}>
                  <button
                    type="button"
                    onClick={() => preview && navigateTo(preview)}
                    disabled={!preview?.clickable}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      background: 'transparent',
                      border: 0,
                      padding: '6px 0',
                      fontSize: 12.5,
                      letterSpacing: '.1em',
                      fontWeight: 700,
                      color: accentColor,
                      cursor: preview?.clickable ? 'pointer' : 'default',
                      opacity: preview?.clickable ? 1 : 0.4,
                      borderBottom: preview?.clickable ? `1px solid ${accentColor}` : '1px solid #3b4526',
                    }}
                  >
                    {preview?.clickable
                      ? activeLang === 'FR'
                        ? `Explorer la série ${preview.label} →`
                        : `Explore ${preview.label} Series →`
                      : activeLang === 'FR'
                        ? 'Série indisponible pour le moment'
                        : 'Series currently unavailable'}
                  </button>

                  {/* ALL PRODUCTS → sur une ligne dédiée */}
                  <a
                    href={webLink('/products')}
                    onClick={() => setMegaOpen(false)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11.5,
                      letterSpacing: '.12em',
                      fontWeight: 700,
                      color: accentColor,
                      textDecoration: 'none',
                      textTransform: 'uppercase',
                      borderBottom: '1px solid transparent',
                      transition: 'border-color .2s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderBottomColor = accentColor;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderBottomColor = 'transparent';
                    }}
                  >
                    {activeLang === 'FR' ? 'TOUS LES PRODUITS →' : 'ALL PRODUCTS →'}
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Menu with Drill-down & Back behavior */}
        {mobileMenuOpen && (
          <div
            className="nav-mobile"
            style={{
              background: 'rgba(8,8,8,.98)',
              backdropFilter: 'blur(20px)',
              borderBottom: '1px solid #1F1F1F',
              padding: '20px clamp(16px, 2.8vw, 60px) 32px',
              maxHeight: 'calc(100vh - 88px)',
              overflowY: 'auto',
              color: '#f5f4f0',
            }}
          >
            {/* Langue & Espace Admin (en tête de menu mobile) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 14,
                marginBottom: 14,
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Globe size={14} color={accentColor} />
                <span
                  style={{
                    fontSize: 11,
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '.16em',
                    color: '#8A8880',
                    textTransform: 'uppercase',
                    fontWeight: 700,
                  }}
                >
                  {activeLang === 'FR' ? 'LANGUE' : 'LANGUAGE'}
                </span>
              </div>
              <div
                style={{
                  display: 'inline-flex',
                  background: 'rgba(255, 255, 255, 0.07)',
                  borderRadius: 9999,
                  padding: 3,
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }}
              >
                <button
                  type="button"
                  onClick={() => pickLang('FR')}
                  style={{
                    padding: '5px 14px',
                    borderRadius: 9999,
                    border: 0,
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '.06em',
                    background: activeLang === 'FR' ? accentColor : 'transparent',
                    color: activeLang === 'FR' ? '#080808' : '#A3A3A3',
                    transition: 'all .2s ease',
                  }}
                >
                  FR
                </button>
                <button
                  type="button"
                  onClick={() => pickLang('EN')}
                  style={{
                    padding: '5px 14px',
                    borderRadius: 9999,
                    border: 0,
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '.06em',
                    background: activeLang === 'EN' ? accentColor : 'transparent',
                    color: activeLang === 'EN' ? '#080808' : '#A3A3A3',
                    transition: 'all .2s ease',
                  }}
                >
                  EN
                </button>
              </div>
            </div>

            {/* Redirection Application / Espace Client */}
            <a
              href="https://app.pixiatech.com/"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '13px 16px',
                borderRadius: 10,
                background: 'linear-gradient(135deg, rgba(195, 249, 16, 0.12) 0%, rgba(255, 255, 255, 0.03) 100%)',
                border: '1px solid rgba(195, 249, 16, 0.32)',
                color: '#FFFFFF',
                textDecoration: 'none',
                marginBottom: 12,
                transition: 'all .25s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: 'rgba(195, 249, 16, 0.18)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: accentColor,
                    flexShrink: 0,
                  }}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#FFFFFF', letterSpacing: '.04em' }}>
                    {activeLang === 'FR' ? 'ACCÉDER À L’APPLICATION' : 'ACCESS CLIENT APP'}
                  </div>
                  <div style={{ fontSize: 11, color: '#A0A09C' }}>
                    app.pixiatech.com
                  </div>
                </div>
              </div>
              <span style={{ color: accentColor, fontSize: 16, fontWeight: 800 }}>→</span>
            </a>

            {/* Accès rapide Espace Administration */}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push('/admin');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                padding: '9px 14px',
                marginBottom: 14,
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.07)',
                borderRadius: 8,
                color: '#A8A6A0',
                fontSize: 12,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <Shield size={14} color={accentColor} />
              <span>{activeLang === 'FR' ? 'Espace Administration' : 'Admin Console'}</span>
            </button>

            {/* Search Input trigger */}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSearchOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                width: '100%',
                background: 'rgba(255,255,255,.04)',
                border: '1px solid rgba(255,255,255,.14)',
                borderRadius: 8,
                color: '#B9B7B1',
                padding: '12px 14px',
                marginBottom: 18,
                cursor: 'pointer',
                fontSize: 13,
                letterSpacing: '.04em',
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#B9B7B1" strokeWidth="1.6">
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.5" y2="16.5" />
              </svg>
              {activeLang === 'FR' ? 'Recherche de produits ou specs (⌘K)' : 'Search products & specs (⌘K)'}
            </button>

            {mobileSubMenu === 'main' ? (
              /* Level 1: Main Menu */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <a
                  href={webLink('/')}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    router.push(webLink('/'));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  style={{
                    fontSize: 15,
                    letterSpacing: '.14em',
                    textTransform: 'uppercase',
                    fontWeight: 600,
                    color: routeKey === 'home' && !activeSection ? accentColor : '#EDEBE6',
                    padding: '14px 0',
                    borderBottom: '1px solid #1F1F1F',
                    textDecoration: 'none',
                  }}
                >
                  {activeLang === 'FR' ? 'ACCUEIL' : 'HOME'}
                </a>

                {/* Trigger into Products Submenu */}
                <button
                  type="button"
                  onClick={() => setMobileSubMenu('products')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    background: 'transparent',
                    border: 0,
                    borderBottom: '1px solid #1F1F1F',
                    padding: '14px 0',
                    fontSize: 15,
                    letterSpacing: '.14em',
                    textTransform: 'uppercase',
                    fontWeight: 700,
                    // Comme sur desktop : l'onglet actif suit la route, pas
                    // l'ouverture du sous-menu.
                    color: routeKey === 'products' ? accentColor : '#EDEBE6',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span>{activeLang === 'FR' ? 'PRODUITS & SÉRIES' : 'PRODUCTS & SERIES'}</span>
                  <span style={{ fontSize: 18 }}>›</span>
                </button>

                {/* Navigation interne de la fiche, en version mobile (le
                    conteneur desktop est masqué sous 1240px). Mêmes ancres,
                    même ordre : une seule navigation, deux présentations. */}
                {productNav.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavAnchor(`#${s.id}`);
                    }}
                    style={{
                      fontSize: 15,
                      letterSpacing: '.14em',
                      textTransform: 'uppercase',
                      fontWeight: 600,
                      color: '#EDEBE6',
                      padding: '14px 0',
                      borderBottom: '1px solid #1F1F1F',
                      textDecoration: 'none',
                    }}
                  >
                    {s.label}
                  </a>
                ))}

                {/* Sections de l'accueil : rendues sur l'accueil seulement. */}
                {isHome && (
                  <>
                    <a
                      href="#markets"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavAnchor('#markets');
                      }}
                      style={{
                        fontSize: 15,
                        letterSpacing: '.14em',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                        color: activeSection === '#markets' ? accentColor : '#EDEBE6',
                        padding: '14px 0',
                        borderBottom: '1px solid #1F1F1F',
                        textDecoration: 'none',
                      }}
                    >
                      {activeLang === 'FR' ? 'MARCHÉS' : 'MARKETS'}
                    </a>

                    <a
                      href="#projects"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavAnchor('#projects');
                      }}
                      style={{
                        fontSize: 15,
                        letterSpacing: '.14em',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                        color: activeSection === '#projects' ? accentColor : '#EDEBE6',
                        padding: '14px 0',
                        borderBottom: '1px solid #1F1F1F',
                        textDecoration: 'none',
                      }}
                    >
                      {activeLang === 'FR' ? 'PROJETS' : 'PROJECTS'}
                    </a>

                    <a
                      href="#technology"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavAnchor('#technology');
                      }}
                      style={{
                        fontSize: 15,
                        letterSpacing: '.14em',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                        color: activeSection === '#technology' ? accentColor : '#EDEBE6',
                        padding: '14px 0',
                        borderBottom: '1px solid #1F1F1F',
                        textDecoration: 'none',
                      }}
                    >
                      {activeLang === 'FR' ? 'TECHNOLOGIE' : 'TECHNOLOGY'}
                    </a>

                    <a
                      href="#manifesto"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavAnchor('#manifesto');
                      }}
                      style={{
                        fontSize: 15,
                        letterSpacing: '.14em',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                        color: activeSection === '#manifesto' ? accentColor : '#EDEBE6',
                        padding: '14px 0',
                        borderBottom: '1px solid #1F1F1F',
                        textDecoration: 'none',
                      }}
                    >
                      {activeLang === 'FR' ? 'À PROPOS' : 'ABOUT'}
                    </a>
                  </>
                )}

                <a
                  href={webLink('/' + insightsSlug)}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    router.push(webLink('/' + insightsSlug));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  style={{
                    fontSize: 15,
                    letterSpacing: '.14em',
                    textTransform: 'uppercase',
                    fontWeight: 600,
                    color: routeKey === 'insights' ? accentColor : '#EDEBE6',
                    padding: '14px 0',
                    borderBottom: '1px solid #1F1F1F',
                    textDecoration: 'none',
                  }}
                >
                  {activeLang === 'FR' ? 'NOS CONSEILS' : 'INSIGHTS'}
                </a>

                <a
                  href={webLink('/contact')}
                  onClick={(e) => {
                    e.preventDefault();
                    setMobileMenuOpen(false);
                    router.push(webLink('/contact'));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  style={{
                    fontSize: 15,
                    letterSpacing: '.14em',
                    textTransform: 'uppercase',
                    fontWeight: 600,
                    color: routeKey === 'contact' ? accentColor : '#EDEBE6',
                    padding: '14px 0',
                    borderBottom: '1px solid #1F1F1F',
                    textDecoration: 'none',
                  }}
                >
                  CONTACT
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (clientSession?.loggedIn) {
                      window.location.href = '/mon-compte/tableau-de-bord';
                    } else {
                      setClientModalOpen(true);
                    }
                  }}
                  style={{
                    marginTop: 20,
                    width: '100%',
                    padding: '13px 18px',
                    borderRadius: 12,
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    backgroundColor: 'rgba(255, 255, 255, 0.06)',
                    color: '#FFFFFF',
                    fontSize: 15,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    cursor: 'pointer',
                  }}
                >
                  <User size={17} />
                  <span>
                    {clientSession?.loggedIn
                      ? clientSession.displayName || (activeLang === 'EN' ? 'My Client Space' : 'Mon espace client')
                      : activeLang === 'EN'
                        ? 'Client Space'
                        : 'Espace client'}
                  </span>
                  {clientSession?.loggedIn && (
                    <span
                      aria-hidden="true"
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: '#22C55E',
                      }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    window.location.href = START_PROJECT_URL;
                  }}
                  style={{
                    marginTop: 12,
                    width: '100%',
                    padding: '15px 20px',
                    background: accentColor,
                    border: '1px solid ' + accentColor,
                    borderRadius: 8,
                    color: '#080808',
                    fontWeight: 800,
                    fontSize: 13,
                    letterSpacing: '.12em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    boxShadow: '0 4px 18px rgba(195, 249, 16, 0.28)',
                  }}
                >
                  <span>{activeLang === 'FR' ? 'Démarrer un projet' : 'Start a Project'}</span>
                  <span style={{ fontSize: 16 }}>→</span>
                </button>

                {/* Direct Contacts Strip on mobile */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
                  <a
                    href="https://wa.me/337771593166"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '11px 12px',
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid rgba(255, 255, 255, 0.09)',
                      borderRadius: 8,
                      color: '#C9C7C1',
                      fontSize: 11.5,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      textDecoration: 'none',
                    }}
                  >
                    <span style={{ color: '#25D366', fontSize: 13 }}>●</span> WhatsApp
                  </a>
                  <a
                    href="tel:+33771593166"
                    style={{
                      padding: '11px 12px',
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid rgba(255, 255, 255, 0.09)',
                      borderRadius: 8,
                      color: '#C9C7C1',
                      fontSize: 11.5,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      textDecoration: 'none',
                    }}
                  >
                    <span style={{ color: accentColor }}>✆</span> +33 7 71 59 31 66
                  </a>
                </div>

                {/* All products quick list */}
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: '.22em',
                    color: '#7A7A76',
                    margin: '24px 0 10px',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {activeLang === 'FR' ? 'SÉRIES PHARE' : 'FEATURED SERIES'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px' }}>
                  {model.flat
                    .filter((m) => m.clickable)
                    .slice(0, 6)
                    .map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => navigateTo(m)}
                        style={{
                          background: 'transparent',
                          border: 0,
                          padding: '6px 0',
                          textAlign: 'left',
                          color: '#C9C7C1',
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                </div>
                {clickableCount === 0 && (
                  <p
                    style={{
                      fontSize: 12,
                      color: '#7A7A76',
                      padding: '6px 0',
                    }}
                  >
                    {activeLang === 'FR'
                      ? 'Aucune série disponible pour le moment.'
                      : 'No series available at the moment.'}
                  </p>
                )}
              </div>
            ) : (
              /* Level 2: Products Submenu with Back button */
              <div>
                {/* Back to main menu button */}
                <button
                  type="button"
                  onClick={() => setMobileSubMenu('main')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    background: '#181816',
                    border: '1px solid #333',
                    color: accentColor,
                    padding: '12px 16px',
                    width: '100%',
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    letterSpacing: '.14em',
                    cursor: 'pointer',
                    marginBottom: 16,
                  }}
                >
                  ← {activeLang === 'FR' ? 'RETOUR AU MENU PRINCIPAL' : 'BACK TO MAIN MENU'}
                </button>

                {model.columns.map((col) => (
                  <div key={col.id} style={{ marginBottom: 18 }}>
                    <div
                      style={{
                        fontSize: 10.5,
                        letterSpacing: '.22em',
                        color: '#7A7A76',
                        marginBottom: 8,
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {activeLang === 'FR' ? col.titleFr : col.titleEn}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {col.items.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => navigateTo(m)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            padding: '10px 12px',
                            background: '#121211',
                            border: '1px solid #1c1c1b',
                            cursor: m.clickable ? 'pointer' : 'default',
                            opacity: m.clickable ? 1 : 0.5,
                          }}
                        >
                          {m.img ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={m.img}
                              alt={m.label}
                              style={{ width: 44, height: 44, objectFit: 'cover', background: '#000' }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 44,
                                height: 44,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: '#181816',
                                border: '1px solid #242423',
                                fontSize: 9,
                                fontFamily: 'var(--font-mono)',
                                letterSpacing: '.1em',
                                color: '#7A7A76',
                              }}
                            >
                              {m.label.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>{m.label}</span>
                              <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: accentColor }}>
                                {m.tag}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: '#888',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {activeLang === 'FR' ? m.descFr : m.descEn}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <div style={{ marginTop: 20 }}>
                  <a
                    href={webLink('/products')}
                    onClick={(e) => {
                      e.preventDefault();
                      setMobileMenuOpen(false);
                      router.push(webLink('/products'));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      padding: '13px 16px',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: 8,
                      textAlign: 'center',
                      color: accentColor,
                      fontSize: 12,
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 700,
                      letterSpacing: '.14em',
                      textDecoration: 'none',
                    }}
                  >
                    {activeLang === 'FR' ? 'VOIR TOUS LES PRODUITS →' : 'VIEW ALL PRODUCTS →'}
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Global Search Modal */}
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        lang={activeLang}
        products={searchProducts}
        onSelectProduct={(slug) => {
          navigateBySlug(slug);
        }}
      />

      {/* Client Space Direct Login Modal */}
      <ClientSpaceModal
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        lang={activeLang}
      />
    </>
  );
};