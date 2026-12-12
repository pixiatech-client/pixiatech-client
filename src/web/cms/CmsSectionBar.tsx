'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { Eye, EyeOff, GripVertical, Layers, Lock, Menu, Sliders } from 'lucide-react';
import { useCms } from '@/lib/site-web/cms-context';
import { useRawProduct3DPreviewModelId } from '@/components/product-3d/preview-store';
import { getRegisteredSections, subscribeSections, getSectionLabel } from './section-registry';
import { getSectionDragController } from './SectionDragDropManager';
import { heroSlideStore, megaMenuLockedStore, useStoreValue } from './editor-ui-store';
import { resolveFramerHeroConfig } from '@/web/pixiatech/sections/hero-framer-types';
import { HeroFramerManagerDrawer } from './HeroFramerManagerDrawer';
import { SectionReorderDrawer } from './SectionReorderDrawer';

/** Libellés pour les blocs qui ne passent pas par `EditableWrapper`. */
const STATIC_LABELS: Record<string, string> = {
  header: 'En-tête',
  footer: 'Pied de page',
};

/**
 * Section actuellement sous la ligne de détection (bas de la barre + 8px).
 *
 * Suivi continu par `IntersectionObserver` : l'observateur utilise une bande
 * de 1px exactement positionnée sur la ligne, donc chaque franchissement de
 * frontière déclenche une mise à jour — sans gestionnaire de défilement
 * permanent. Les rects ne sont lus qu'à ce moment précis.
 */
function useVisibleSection(barRef: React.RefObject<HTMLElement>, enabled: boolean): string | null {
  const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setKey(null);
      return;
    }

    let observer: IntersectionObserver | null = null;
    let raf = 0;

    const lineOf = () => {
      const el = barRef.current;
      const top = el ? el.getBoundingClientRect().bottom : 0;
      return top + 8;
    };

    const pick = () => {
      raf = 0;
      const nodes = getRegisteredSections().filter((n) => {
        // Le chrome fixe (en-tête) chevauche la ligne de détection : il ne doit
        // pas être considéré comme la « section visible » au défilement.
        return getComputedStyle(n.node).position !== 'fixed';
      });
      if (!nodes.length) {
        setKey(null);
        return;
      }
      const line = lineOf();
      let covering: string | null = null;
      let below: string | null = null;
      let belowTop = Infinity;
      for (const { node, sectionKey } of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.top <= line && rect.bottom > line) {
          covering = sectionKey;
          break;
        }
        if (rect.top > line && rect.top < belowTop) {
          belowTop = rect.top;
          below = sectionKey;
        }
      }
      setKey(covering ?? below ?? nodes[nodes.length - 1].sectionKey);
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(pick);
    };

    const build = () => {
      if (observer) observer.disconnect();
      const line = lineOf();
      const bottomMargin = Math.min(0, -(window.innerHeight - line - 1));
      observer = new IntersectionObserver(schedule, {
        rootMargin: `-${Math.max(0, line)}px 0px ${bottomMargin}px 0px`,
        threshold: [0, 1],
      });
      for (const { node } of getRegisteredSections()) observer.observe(node);
      schedule();
    };

    const unsubscribe = subscribeSections(build);
    window.addEventListener('resize', build);
    // L'observateur et `requestAnimationFrame` peuvent être suspendus quand
    // l'onglet n'est pas au premier plan. Le défilement reste un événement
    // fiable : on lit directement la section sous la ligne de détection.
    window.addEventListener('scroll', pick, { passive: true });
    build();
    pick();

    return () => {
      if (observer) observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
      unsubscribe();
      window.removeEventListener('resize', build);
      window.removeEventListener('scroll', pick);
    };
  }, [enabled, barRef]);

  return key;
}

/**
 * Barre de section unique de l'éditeur, épinglée sous la barre d'administration.
 *
 * Regroupe pour la section active (celle visible au défilement) : le nom, la
 * visibilité, le glisser-déposer et l'accès aux réglages de style — plus le
 * sélecteur de photo du Hero. Remplace l'ancienne barre flottante par section
 * et le panneau « SLIDER ACTIF » qui se superposaient en haut à gauche.
 */
export const CmsSectionBar: React.FC = () => {
  const {
    isEditing,
    currentPageData,
    currentLang,
    selectedBlockId,
    setSelectedBlockId,
    toggleSectionVisibility,
    updateSectionField,
    saveCurrentPage,
    currentPageId,
  } = useCms();

  const barRef = useRef<HTMLDivElement>(null);
  const visibleKey = useVisibleSection(barRef, isEditing);
  const pathname = usePathname();
  // Tant qu'une prévisualisation 3D est en attente, la barre reste sur la
  // section « design » : changer de module change la hauteur de la section, ce
  // qui ne doit pas faire disparaître le panneau sous prétexte que la ligne de
  // détection tombe dans la section suivante.
  const productSlug = currentPageId?.startsWith('product__')
    ? currentPageId.slice('product__'.length)
    : pathname?.match(/^\/web\/product\/([^/]+)\/?$/)?.[1] ?? null;
  const pending3dModel = useRawProduct3DPreviewModelId(productSlug);
  const heroSlide = useStoreValue(heroSlideStore);
  const megaMenuLocked = useStoreValue(megaMenuLockedStore);

  useEffect(() => {
    if (!isEditing) {
      megaMenuLockedStore.set(false);
    }
  }, [isEditing]);

  // La version du registre force un rendu quand des sections montent/démontent.
  const registryVersion = useSyncExternalStore(
    subscribeSections,
    () => getRegisteredSections().map((s) => s.sectionKey).join('|'),
    () => ''
  );

  // Réserve la hauteur réelle de la barre dans le flux (padding + header).
  useEffect(() => {
    const root = document.getElementById('pixia-web');
    if (!root) return;
    if (!isEditing) {
      root.style.setProperty('--cms-section-bar-h', '0px');
      return;
    }
    const el = barRef.current;
    const apply = () => {
      const h = el ? el.getBoundingClientRect().height : 0;
      root.style.setProperty('--cms-section-bar-h', `${h}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    if (el) ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.setProperty('--cms-section-bar-h', '0px');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, registryVersion]);

  const sections = getRegisteredSections();
  const keys = sections.map((s) => s.sectionKey);
  const activeKey =
    (pending3dModel && keys.includes('design') ? 'design' : null) ??
    (visibleKey && keys.includes(visibleKey) ? visibleKey : null) ??
    (selectedBlockId && keys.includes(selectedBlockId) ? selectedBlockId : null) ??
    keys[0] ??
    null;

  const activeLabel = activeKey
    ? getSectionLabel(activeKey) || STATIC_LABELS[activeKey] || activeKey
    : '';

  const sectionData = activeKey
    ? (currentPageData?.sections?.[activeKey] as Record<string, unknown> | undefined)
    : undefined;
  const layout = (sectionData?.layout as Record<string, unknown> | undefined) || {};
  const isVisible = sectionData?.visible !== false && layout.visible !== false;

  const dragController = getSectionDragController();

  const heroConfig = useMemo(
    () =>
      resolveFramerHeroConfig(
        currentPageData?.sections?.hero as Record<string, unknown> | undefined
      ),
    [currentPageData]
  );
  const heroSlides = heroConfig.slides;

  const activeHeroSlide = heroSlides.length ? heroSlide % heroSlides.length : 0;
  const [reorderDrawerOpen, setReorderDrawerOpen] = useState(false);
  const [heroDrawerOpen, setHeroDrawerOpen] = useState(false);

  if (!isEditing) return null;

  return (
    <>
    <div
      id="cms-section-bar"
      ref={barRef}
      data-cms-ui="true"
      aria-label="Barre de section CMS"
      style={{ top: 'calc(var(--admin-bar-h, 0px) + var(--preview-bar-h, 0px))' }}
      className="fixed left-0 right-0 z-[279] bg-[#0A0A09]/95 backdrop-blur-md border-b border-[#262624] text-[#F5F4F0] px-3 py-1.5 select-none shadow-lg"
    >
      <div className="mx-auto max-w-[1920px] flex items-center gap-2 flex-wrap font-mono text-[11px]">
        <span className="flex items-center gap-1.5 font-bold tracking-wider" style={{ color: 'var(--accent, var(--ui-accent))' }}>
          <Layers className="w-3.5 h-3.5" />
          SECTION
        </span>

        {activeKey ? (
          <>
            <span className="px-2 py-0.5 rounded bg-[#171715] border border-[#2B2B28] text-white font-semibold uppercase truncate max-w-[40vw]">
              {activeLabel}
            </span>

            <span className="text-[#7A7A76]">|</span>

            <button
              type="button"
              onClick={() => {
                toggleSectionVisibility(activeKey);
                void saveCurrentPage();
              }}
              style={{
                backgroundColor: isVisible ? 'var(--accent-muted, rgba(var(--ui-accent-rgb), 0.12))' : 'rgba(255, 68, 68, 0.15)',
                color: isVisible ? 'var(--accent, var(--ui-accent))' : '#ff6666',
                borderColor: isVisible ? 'var(--accent-border, rgba(var(--ui-accent-rgb), 0.4))' : 'rgba(255, 68, 68, 0.5)',
              }}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors cursor-pointer"
              title={isVisible ? 'Masquer cette section sur le site public' : 'Réafficher cette section'}
            >
              {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{isVisible ? 'Visible' : 'Masquée'}</span>
            </button>

            {keys.length > 1 && (
              <button
                type="button"
                onClick={() => setReorderDrawerOpen(true)}
                className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#2B2B28] text-[#9A9A94] hover:text-white transition-colors cursor-pointer"
                title="Déplacer / réorganiser les sections de la page"
              >
                <GripVertical className="w-3.5 h-3.5" />
                Déplacer
              </button>
            )}

            <button
              type="button"
              onClick={() => megaMenuLockedStore.set(!megaMenuLocked)}
              style={
                megaMenuLocked
                  ? {
                      backgroundColor: 'var(--accent-muted, rgba(var(--ui-accent-rgb), 0.12))',
                      color: 'var(--accent, var(--ui-accent))',
                      borderColor: 'var(--accent-border, rgba(var(--ui-accent-rgb), 0.4))',
                    }
                  : undefined
              }
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                megaMenuLocked
                  ? 'font-semibold'
                  : 'border-[#2B2B28] text-[#9A9A94] hover:text-white'
              }`}
              title={
                megaMenuLocked
                  ? 'Déverrouiller et fermer le méga-menu'
                  : 'Ouvrir et verrouiller le méga-menu pour éditer son contenu'
              }
            >
              {megaMenuLocked ? <Lock className="w-3.5 h-3.5" /> : <Menu className="w-3.5 h-3.5" />}
              <span>Méga menu</span>
            </button>

            {activeKey === 'showreel' && (
              <a
                href="/admin/site-web/showreel"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-2 py-0.5 rounded border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/15 transition-colors cursor-pointer"
                title="Gérer tous les textes du Showreel 3D dans l'administration"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Textes Showreel</span>
              </a>
            )}

            {activeKey === 'hero' && (
              <span className="flex items-center gap-1 ml-1 pl-2 border-l border-[#2B2B28]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setHeroDrawerOpen((v) => !v);
                  }}
                  className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#ff9900]/50 text-[#ff9900] hover:bg-[#ff9900]/15 transition-colors cursor-pointer text-[10px] font-bold"
                  title="Gérer les slides, images, boutons et transitions du Hero"
                >
                  <Sliders className="w-3 h-3" />
                  <span>Slides &amp; Hero</span>
                </button>
                {heroSlides.length > 1 && heroSlides.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      heroSlideStore.set(i);
                    }}
                    style={
                      i === activeHeroSlide
                        ? {
                            backgroundColor: 'var(--accent, var(--ui-accent))',
                            color: '#080808',
                            borderColor: 'var(--accent, var(--ui-accent))',
                          }
                        : {}
                    }
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors ${
                      i === activeHeroSlide
                        ? ''
                        : 'bg-[#171715] text-[#9A9A94] border-[#2B2B28] hover:text-white'
                    }`}
                    title={`Afficher le slide ${i + 1}`}
                  >
                    0{i + 1}
                  </button>
                ))}
                {/* Vitesse de slide (transitionDuration) */}
                <label
                  className="flex items-center gap-1 ml-1 pl-2 border-l border-[#2B2B28] text-[10px] text-[#9A9A94]"
                  title="Vitesse de transition entre les slides"
                >
                  <span>Vitesse</span>
                  <select
                    value={String(heroConfig.transitionDuration)}
                    onChange={(e) => {
                      e.stopPropagation();
                      updateSectionField('hero', 'transitionDuration', Number(e.target.value) || 600);
                    }}
                    className="bg-[#171715] text-white border border-[#2B2B28] rounded px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer focus:outline-none focus:border-[#ff9900]"
                  >
                    <option value="300">0.3s</option>
                    <option value="450">0.45s</option>
                    <option value="600">0.6s</option>
                    <option value="800">0.8s</option>
                    <option value="1000">1.0s</option>
                    <option value="1400">1.4s</option>
                    <option value="2000">2.0s</option>
                  </select>
                </label>

                {/* Durée d'attente avant passage automatique au slide suivant */}
                <label
                  className="flex items-center gap-1 text-[10px] text-[#9A9A94]"
                  title="Temps d'affichage avant de passer au slide suivant"
                >
                  <span>Attente</span>
                  <select
                    value={heroConfig.autoplay ? String(heroConfig.autoplayDelay) : '0'}
                    onChange={(e) => {
                      e.stopPropagation();
                      const val = Number(e.target.value);
                      if (val <= 0) {
                        updateSectionField('hero', 'autoplay', false);
                      } else {
                        updateSectionField('hero', 'autoplay', true);
                        updateSectionField('hero', 'autoplayDelay', val);
                      }
                    }}
                    className="bg-[#171715] text-white border border-[#2B2B28] rounded px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer focus:outline-none focus:border-[#ff9900]"
                  >
                    <option value="0">Pause</option>
                    <option value="2000">2s</option>
                    <option value="3000">3s</option>
                    <option value="4000">4s</option>
                    <option value="5000">5s</option>
                    <option value="7000">7s</option>
                    <option value="10000">10s</option>
                  </select>
                </label>
              </span>
            )}
          </>
        ) : (
          <span className="text-[#7A7A76]">
            Aucune section éditable détectée sur cette page.
          </span>
        )}
      </div>
    </div>
    <SectionReorderDrawer open={reorderDrawerOpen} onClose={() => setReorderDrawerOpen(false)} />
    <HeroFramerManagerDrawer open={heroDrawerOpen} onClose={() => setHeroDrawerOpen(false)} />
    </>
  );
};

export default CmsSectionBar;
