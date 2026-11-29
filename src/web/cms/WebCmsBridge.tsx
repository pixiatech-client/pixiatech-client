'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useCms } from '@/lib/site-web/cms-context';
import { useI18n } from '@/lib/i18n';
import { AdminTopBar } from './AdminTopBar';
import { CmsSectionBar } from './CmsSectionBar';
import { BackendExportModal } from './BackendExportModal';
import { VisualInPlaceEditor } from './VisualInPlaceEditor';
import { useCmsElementStyles } from './useCmsElementStyles';
import { DEFAULT_ACCENT, applyThemeTokens } from './ThemePanel';
import { isInsideCmsPreviewIframe, useCmsViewportMode } from './responsive-mode';

// Pont CMS pour l'univers /web.
// L'authentification se fait UNIQUEMENT côté serveur (session admin /admin).
// Le rendu public (/web) est strictement identique pour les visiteurs : aucune UI CMS.

export const WebCmsBridge: React.FC = () => {
  const { isAdmin, isEditing, pages, currentPageId, setCurrentLang, settings } = useCms();
  const { locale } = useI18n();
  const [isBackendModalOpen, setIsBackendModalOpen] = useState(false);
  const [viewportMode] = useCmsViewportMode();
  const isIframe = isInsideCmsPreviewIframe();
  const showEditorOverlays = isIframe || viewportMode === 'desktop';

  // Source de vérité unique de la langue d'édition : la locale affichée par le
  // site (contexte i18n global, persisté par cookie + localStorage). Sans cela,
  // `currentLang` restait bloqué sur 'fr' hors accueil/fiche produit : éditer un
  // texte anglais écrivait dans le slot FR, et `useCmsElementStyles` réappliquait
  // les surcharges en FR. Ce pont est monté sur TOUTES les pages /web.
  useEffect(() => {
    setCurrentLang(locale);
  }, [locale, setCurrentLang]);

  // Réapplique les styles d'élément enregistrés par la barre contextuelle
  // (couleurs, tailles, alignement, décalages). Monté AVANT le retour anticipé
  // pour que ces styles valent aussi pour les visiteurs et après un refresh —
  // sinon une modification validée n'existerait que le temps d'une session
  // d'édition.
  useCmsElementStyles();

  // Charge et applique le thème couleur global (sauvegardé via le Gestionnaire de Thèmes)
  // Appelé pour TOUS (admin + visiteurs) pour que le thème soit cohérent sur tout le site.
  useEffect(() => {
    // Le context CMS est la source de vérité. ThemePanel.saveSettings() le met
    // à jour dès l'enregistrement : le focus ne peut donc plus restaurer une
    // couleur obsolète. Le localStorage n'est plus utilisé comme source ici.
    const accent = settings?.accentColor && /^#[0-9a-fA-F]{6}$/.test(settings.accentColor)
      ? settings.accentColor
      : DEFAULT_ACCENT;
    applyThemeTokens(accent);

    const onFocus = () => applyThemeTokens(accent);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [settings?.accentColor]);

  const pageTitle = useMemo(() => {
    const page = pages[currentPageId];
    if (page?.name) return page.name;
    return currentPageId === 'product_wp' ? 'Produit : PXT Fine' : "Page d'Accueil & Showreel";
  }, [pages, currentPageId]);

  useEffect(() => {
    const root = document.getElementById('pixia-web');
    if (!root) return;
    if (isAdmin && isEditing) {
      root.style.paddingBottom = '120px';
    } else {
      root.style.removeProperty('padding-bottom');
    }
    return () => {
      root.style.removeProperty('padding-bottom');
    };
  }, [isAdmin, isEditing]);

  // La console developpeur (JSON brut, API, export, reglages serveur) n'est
  // plus un bouton de la barre d'edition : elle reste accessible par
  // Ctrl+Shift+D, donc hors du quotidien CMS sans etre supprimee.
  useEffect(() => {
    if (!isAdmin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        setIsBackendModalOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAdmin]);

  // Visiteur non authentifié : AUCUN contenu CMS ajouté.
  if (!isAdmin) return null;

  return (
    <React.Fragment>
      {/* Interface Admin Complète lorsqu'on est connecté */}
      <>
        <AdminTopBar onOpenBackendModal={() => setIsBackendModalOpen(true)} currentPageTitle={pageTitle} />
        {showEditorOverlays && <CmsSectionBar />}
        <BackendExportModal isOpen={isBackendModalOpen} onClose={() => setIsBackendModalOpen(false)} />
        {/* Éditeur Visuel Direct : Clic sur n'importe quel texte ou photo pour modifier.
            Toute l'UI de style vit désormais dans la barre contextuelle
            EditableWrapper (SectionStylePanel) — l'ancien ElementorDrawer a été retiré. */}
        {showEditorOverlays && <VisualInPlaceEditor />}
      </>
    </React.Fragment>
  );
};
