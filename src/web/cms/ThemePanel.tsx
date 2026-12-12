'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { X, RotateCcw, Check, Palette } from 'lucide-react';
import { useCms } from '@/lib/site-web/cms-context';

export const DEFAULT_ACCENT = '#C3F910';
export const STORAGE_KEY = 'pixiatech_theme_accent';

// Palette de couleurs prédéfinies (24 couleurs)
export const PRESET_COLORS = [
  // Ligne 1
  { name: 'Orange Dolcavio', value: '#FF5E00', darkText: false },
  { name: 'Lime Électrique', value: '#B8FF00', darkText: true },
  { name: 'Bleu Azur', value: '#0099FF', darkText: false },
  { name: 'Cyan Lagon', value: '#00E5FF', darkText: true },
  { name: 'Violet Iris', value: '#9D4EDD', darkText: false },
  { name: 'Ambre Doré', value: '#FF9900', darkText: true },
  // Ligne 2
  { name: 'Corail Rubis', value: '#FF334B', darkText: false },
  { name: 'Rose Fuchsia', value: '#FF2E93', darkText: false },
  { name: 'Or Solaire', value: '#FFE600', darkText: true },
  { name: 'Émeraude', value: '#00D084', darkText: true },
  { name: 'Perle Claire', value: '#F5F5F7', darkText: true },
  { name: 'Framboise', value: '#E63946', darkText: false },
  // Ligne 3
  { name: 'Bleu Cobalt', value: '#3A86FF', darkText: false },
  { name: 'Menthe Turquoise', value: '#2EC4B6', darkText: true },
  { name: 'Mandarine', value: '#FB8500', darkText: true },
  { name: 'Indigo Royal', value: '#8338EC', darkText: false },
  { name: 'Pêche Corail', value: '#FF6B6B', darkText: true },
  { name: 'Vert Sauge', value: '#10B981', darkText: true },
  // Ligne 4
  { name: 'Lavande Douce', value: '#C084FC', darkText: true },
  { name: 'Grenat Vif', value: '#F43F5E', darkText: false },
  { name: 'Ciel Glacé', value: '#38BDF8', darkText: true },
  { name: 'Caramel Cuivré', value: '#D97706', darkText: false },
  { name: 'Vert Pistache', value: '#84CC16', darkText: true },
  { name: 'Rose Pivoine', value: '#EC4899', darkText: false },
];

/** Calcule les dérivées de couleur à partir d'un code HEX (#RRGGBB) */
export function deriveThemeTokens(hex: string): Record<string, string> {
  const cleanHex = hex.startsWith('#') ? hex : `#${hex}`;
  let r = 195, g = 249, b = 16;
  if (/^#[0-9a-fA-F]{6}$/.test(cleanHex)) {
    r = parseInt(cleanHex.slice(1, 3), 16);
    g = parseInt(cleanHex.slice(3, 5), 16);
    b = parseInt(cleanHex.slice(5, 7), 16);
  }

  const hoverR = Math.max(0, Math.min(255, Math.round(r * 0.9)));
  const hoverG = Math.max(0, Math.min(255, Math.round(g * 0.9)));
  const hoverB = Math.max(0, Math.min(255, Math.round(b * 0.9)));
  const hoverHex = `#${hoverR.toString(16).padStart(2, '0')}${hoverG.toString(16).padStart(2, '0')}${hoverB.toString(16).padStart(2, '0')}`;

  const activeR = Math.max(0, Math.min(255, Math.round(r * 0.78)));
  const activeG = Math.max(0, Math.min(255, Math.round(g * 0.78)));
  const activeB = Math.max(0, Math.min(255, Math.round(b * 0.78)));
  const activeHex = `#${activeR.toString(16).padStart(2, '0')}${activeG.toString(16).padStart(2, '0')}${activeB.toString(16).padStart(2, '0')}`;

  return {
    '--accent': cleanHex,
    '--accent-rgb': `${r}, ${g}, ${b}`,
    '--accent-hover': hoverHex,
    '--accent-active': activeHex,
    '--accent-muted': `rgba(${r}, ${g}, ${b}, 0.15)`,
    '--accent-border': `rgba(${r}, ${g}, ${b}, 0.4)`,
    '--accent-glow': `rgba(${r}, ${g}, ${b}, 0.35)`,
    // Miroir de `theme-tokens.ts` (source unique côté serveur) : le panneau
    // applique ces tokens en direct pour un retour visuel immédiat.
    '--ui-accent': cleanHex,
    '--ui-accent-rgb': `${r}, ${g}, ${b}`,
    '--ui-accent-hover': hoverHex,
    '--ui-accent-active': activeHex,
    '--ui-accent-muted': `rgba(${r}, ${g}, ${b}, 0.15)`,
    '--ui-accent-border': `rgba(${r}, ${g}, ${b}, 0.4)`,
    '--ui-accent-glow': `rgba(${r}, ${g}, ${b}, 0.35)`,
  };
}

/** Applique les variables CSS sur tous les éléments racine et injecte la feuille de style globale */
export function applyThemeTokens(hex: string): void {
  if (typeof document === 'undefined') return;
  const tokens = deriveThemeTokens(hex);
  const color = tokens['--accent'];

  // Appliquer sur les conteneurs DOM clés
  const targets = [
    document.documentElement,
    document.body,
    document.getElementById('pixia-web'),
    document.getElementById('admin-top-bar'),
    document.getElementById('cms-section-bar'),
    document.getElementById('floating-element-toolbar'),
  ];

  targets.forEach((t) => {
    if (!t) return;
    for (const [key, val] of Object.entries(tokens)) {
      t.style.setProperty(key, val);
    }
    t.style.setProperty('--pxt-nav-hover', color);
    t.style.setProperty('--pxt-nav-active', color);
  });

  // Notifier les composants React à l'écoute (AdminTopBar, Nav, etc.)
  try {
    window.dispatchEvent(new CustomEvent('pixiatech-theme-change', { detail: { accent: color, tokens } }));
  } catch {}

  // Injecter ou mettre à jour la balise de style globale
  let dynamicStyleTag = document.getElementById('pixiatech-theme-override-styles') as HTMLStyleElement | null;
  if (!dynamicStyleTag) {
    dynamicStyleTag = document.createElement('style');
    dynamicStyleTag.id = 'pixiatech-theme-override-styles';
    document.head.appendChild(dynamicStyleTag);
  }

  dynamicStyleTag.textContent = `
    :root, html, body, #pixia-web, #admin-top-bar, #cms-section-bar, #floating-element-toolbar, [data-cms-ui], nav, header {
      --accent: ${color} !important;
      --accent-rgb: ${tokens['--accent-rgb']} !important;
      --accent-hover: ${tokens['--accent-hover']} !important;
      --accent-active: ${tokens['--accent-active']} !important;
      --accent-muted: ${tokens['--accent-muted']} !important;
      --accent-border: ${tokens['--accent-border']} !important;
      --accent-glow: ${tokens['--accent-glow']} !important;
      --ui-accent: ${tokens['--ui-accent']} !important;
      --ui-accent-rgb: ${tokens['--ui-accent-rgb']} !important;
      --ui-accent-hover: ${tokens['--ui-accent-hover']} !important;
      --ui-accent-active: ${tokens['--ui-accent-active']} !important;
      --ui-accent-muted: ${tokens['--ui-accent-muted']} !important;
      --ui-accent-border: ${tokens['--ui-accent-border']} !important;
      --ui-accent-glow: ${tokens['--ui-accent-glow']} !important;
      --pxt-nav-hover: ${color} !important;
      --pxt-nav-active: ${color} !important;
    }

    /* ── Barre CMS d'administration ── */
    #admin-top-bar .animate-pulse,
    #admin-top-bar [data-accent-badge] {
      background-color: ${color} !important;
    }
    #admin-top-bar [data-accent-icon] {
      color: ${color} !important;
    }

    /* ── Isolation stricte des barres et outils d'édition CMS ── */
    #admin-top-bar,
    #cms-section-bar,
    #floating-element-toolbar,
    [data-cms-ui] {
      /* Les barres d'outils CMS conservent leurs transparences et badges fonctionnels */
    }

    /* ── Cartes Marchés (Image 1 : EXPLORER COMMERCE, puces, etc.) ── */
    .mkt-cta-btn,
    .mkt-cta-btn span,
    button[data-text-key*="market_"] {
      color: ${color} !important;
    }

    /* ── Process / Étapes (Image 2 : 01, 02, 03 ÉTUDE, ligne de suivi) ── */
    .proc-row span:first-child,
    .proc-row span[style*="font-mono"] {
      color: ${color} !important;
    }

    /* ── Boutons pleins d'accent (Image 4 : Visiter Experience Center) ── */
    .btn-solid,
    button.btn-solid {
      background: ${color} !important;
      background-color: ${color} !important;
      color: #080808 !important;
    }

    /* ── Liens de navigation & États actifs (ACCUEIL, etc.) ── */
    .pxt-nav-link.active,
    .pxt-nav-link:hover,
    #site-header .pxt-nav-link.active,
    #site-header .pxt-nav-link:hover,
    nav a.active,
    nav a[class*="active"],
    .subnav a:hover,
    .subnav a.active {
      color: ${color} !important;
      border-bottom-color: ${color} !important;
    }
    .mega-card-item:hover .mega-title {
      color: ${color} !important;
    }

    /* ── Boutons Hero & CTA (Estimer mon projet, etc.) ── */
    .hero-cta2,
    .hero-cta2[style],
    [data-slide-field*="secondaryCta"],
    [data-text-key*="secondaryCta"],
    [data-cms-styled-id*="secondaryCta"],
    [data-cms-styled-id*="secondaryCta"][data-cms-styled-id*="secondaryCta"][data-cms-styled-id*="secondaryCta"][data-cms-styled-id*="secondaryCta"] {
      border-color: ${color} !important;
    }

    .hero-cta2:hover:not([data-cms-styled-id]),
    .hero-cta1:hover:not([data-cms-styled-id]),
    .btn-solid:hover:not([data-cms-styled-id]),
    .btn-ink:hover:not([data-cms-styled-id]),
    .btn-outline:hover:not([data-cms-styled-id]),
    .hov-acc-bg:hover:not([data-cms-styled-id]) {
      background: ${color} !important;
      border-color: ${color} !important;
      color: #080808 !important;
    }

    /* ── Sélection & Focus ── */
    ::selection {
      background: ${color} !important;
      color: #000000 !important;
    }
    :focus-visible {
      outline-color: ${color} !important;
    }

    /* ── Liens & Soulignements d'accent ── */
    .link-ul,
    .link-ul:hover,
    .link-acc,
    .hov-acc:hover,
    .hov-border-acc:hover,
    a:not(.btn):not(.no-acc):hover {
      color: ${color} !important;
      border-color: ${color} !important;
    }

    /* ── Tags & Puces ── */
    .tag.on,
    .chip.on {
      border-color: ${color} !important;
      color: ${color} !important;
    }
    .fstage-step.on .fstage-step-line,
    .fstage-step.on:before,
    .fstage-seg.on i {
      background: ${color} !important;
    }
    .tech-panel--active {
      border-color: ${color} !important;
    }
  `;
}

/** Charge et applique le thème depuis le localStorage */
export function loadSavedTheme(): string {
  if (typeof window === 'undefined') return DEFAULT_ACCENT;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) {
      applyThemeTokens(saved);
      return saved;
    }
  } catch {}
  applyThemeTokens(DEFAULT_ACCENT);
  return DEFAULT_ACCENT;
}

interface ThemePanelProps {
  onClose: () => void;
}

export const ThemePanel: React.FC<ThemePanelProps> = ({ onClose }) => {
  // Le CMS est la source de vérité : le context est mis à jour par saveSettings,
  // ce qui évite que WebCmsBridge réapplique une ancienne couleur au prochain focus.
  const { isAdmin, settings: cmsSettings, saveSettings } = useCms();
  const serverColor = cmsSettings?.accentColor && /^#[0-9a-fA-F]{6}$/.test(cmsSettings.accentColor)
    ? cmsSettings.accentColor
    : null;

  const [persistedColor, setPersistedColor] = useState<string>(() => {
    if (serverColor) return serverColor;
    if (typeof window === 'undefined') return DEFAULT_ACCENT;
    return localStorage.getItem(STORAGE_KEY) || DEFAULT_ACCENT;
  });
  const [selectedColor, setSelectedColor] = useState<string>(persistedColor);
  const [hexInput, setHexInput] = useState<string>(persistedColor);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  // Quand les settings arrivent du serveur après le montage, on les reflète
  // tant que l'utilisateur n'a pas commencé à prévisualiser une autre couleur.
  useEffect(() => {
    if (!dirtyRef.current && serverColor && serverColor !== persistedColor) {
      setPersistedColor(serverColor);
      setSelectedColor(serverColor);
      setHexInput(serverColor);
      setStatusMessage(null);
    }
  }, [serverColor, persistedColor]);

  // Prévisualisation en temps réel dès le montage et à chaque changement
  useEffect(() => {
    if (/^#[0-9a-fA-F]{6}$/.test(selectedColor)) {
      applyThemeTokens(selectedColor);
    }
  }, [selectedColor]);

  const selectColor = useCallback((color: string) => {
    dirtyRef.current = true;
    setSelectedColor(color);
    setHexInput(color);
    applyThemeTokens(color);
  }, []);

  const handleHexChange = (val: string) => {
    setHexInput(val);
    const candidate = val.startsWith('#') ? val : `#${val}`;
    if (/^#[0-9a-fA-F]{6}$/.test(candidate)) {
      const clean = candidate.toUpperCase();
      selectColor(clean);
    }
  };

  const handleApply = useCallback(async () => {
    if (!/^#[0-9a-fA-F]{6}$/.test(selectedColor)) return;
    // Aperçu immédiat, puis une SEULE écriture qui met à jour le serveur ET le
    // context React. Sans le context, WebCmsBridge réappliquait l'ancienne
    // couleur dès que la fenêtre reprenait le focus.
    applyThemeTokens(selectedColor);
    const ok = await saveSettings({ accentColor: selectedColor });
    if (ok) {
      try { localStorage.setItem(STORAGE_KEY, selectedColor); } catch {}
      setPersistedColor(selectedColor);
      dirtyRef.current = false;
      setStatusMessage('✓ Thème appliqué pour tout le monde !');
    } else {
      setStatusMessage('⚠ Enregistrement impossible : la couleur sera perdue au rechargement');
    }
    setTimeout(() => setStatusMessage(null), 4000);
  }, [selectedColor, saveSettings]);

  const handleReset = useCallback(async () => {
    applyThemeTokens(DEFAULT_ACCENT);
    const ok = await saveSettings({ accentColor: DEFAULT_ACCENT });
    if (ok) {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      setPersistedColor(DEFAULT_ACCENT);
      dirtyRef.current = false;
      setStatusMessage('✓ Réinitialisé au vert PIXIATECH');
    } else {
      setStatusMessage('⚠ Enregistrement impossible : la couleur sera perdue au rechargement');
    }
    setSelectedColor(DEFAULT_ACCENT);
    setHexInput(DEFAULT_ACCENT);
    setTimeout(() => setStatusMessage(null), 4000);
  }, [saveSettings]);

  const handleCancel = useCallback(() => {
    applyThemeTokens(persistedColor);
    dirtyRef.current = false;
    onClose();
  }, [persistedColor, onClose]);

  if (!isAdmin) return null;

  return (
    <div
      data-cms-ui
      style={{
        position: 'fixed',
        top: 'calc(var(--admin-bar-h, 0px) + var(--preview-bar-h, 0px) + var(--cms-section-bar-h, 0px) + 8px)',
        right: 16,
        zIndex: 350,
        width: 310,
      }}
      className="bg-[#0e0e0d]/98 backdrop-blur-md border border-[#262624] text-[#f5f4f0] rounded-xl shadow-2xl font-sans select-none animate-in fade-in zoom-in-95 duration-150"
      onClick={(e) => e.stopPropagation()}
    >
      {/* En-tête */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#222220]">
        <div className="flex items-center gap-2">
          <div
            className="w-4 h-4 rounded-full border border-black shadow"
            style={{ backgroundColor: selectedColor }}
          />
          <span className="font-mono text-xs font-bold text-[#F5F4F0] tracking-wider uppercase">
            GESTIONNAIRE DE THÈMES
          </span>
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className="text-[#777] hover:text-white p-1 rounded transition-colors cursor-pointer"
          title="Fermer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Sélecteur de couleur personnalisé + champ HEX */}
        <div>
          <label className="block text-[10px] font-mono font-bold text-[#9A9A94] uppercase tracking-wider mb-2">
            Couleur Principale (Accent)
          </label>
          <div className="flex items-center gap-2">
            <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-[#2b2b28] shrink-0 cursor-pointer">
              <input
                type="color"
                value={selectedColor}
                onChange={(e) => selectColor(e.target.value.toUpperCase())}
                className="absolute -inset-2 w-16 h-16 cursor-pointer bg-transparent border-0"
              />
            </div>
            <input
              type="text"
              value={hexInput}
              onChange={(e) => handleHexChange(e.target.value)}
              placeholder="#C3F910"
              maxLength={7}
              className="flex-1 bg-[#141412] border border-[#262624] focus:border-[color:var(--ui-accent)] rounded-lg px-3 py-2 text-xs font-mono font-bold text-white focus:outline-none uppercase tracking-wider"
            />
          </div>
        </div>

        {/* Palette de couleurs prédéfinies */}
        <div>
          <label className="block text-[10px] font-mono font-bold text-[#9A9A94] uppercase tracking-wider mb-2">
            Palettes Prédéfinies ({PRESET_COLORS.length} couleurs)
          </label>
          <div className="grid grid-cols-6 gap-2">
            {PRESET_COLORS.map((p) => {
              const isSelected = selectedColor.toLowerCase() === p.value.toLowerCase();
              if (!isAdmin) return null;

  return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => selectColor(p.value)}
                  className={`relative w-full aspect-square rounded-lg border-2 transition-transform hover:scale-110 cursor-pointer flex items-center justify-center ${
                    isSelected ? 'border-white shadow-lg scale-105' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: p.value }}
                  title={p.name}
                >
                  {isSelected && (
                    <Check
                      className="w-3.5 h-3.5"
                      style={{ color: p.darkText ? '#080808' : '#ffffff' }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Aperçu direct des composants d'accentuation */}
        <div>
          <label className="block text-[10px] font-mono font-bold text-[#9A9A94] uppercase tracking-wider mb-1.5">
            Aperçu des Composants
          </label>
          <div className="bg-[#141412] p-3 rounded-lg border border-[#222220] flex items-center justify-between gap-2">
            {/* Bouton démo */}
            <div
              className="px-2.5 py-1 rounded font-mono text-[10px] font-bold shadow text-black"
              style={{ backgroundColor: selectedColor }}
            >
              BOUTON
            </div>
            {/* Tag / badge démo */}
            <div
              className="px-2 py-0.5 rounded font-mono text-[9px] font-bold border"
              style={{
                borderColor: selectedColor,
                color: selectedColor,
                backgroundColor: `rgba(${deriveThemeTokens(selectedColor)['--accent-rgb']}, 0.12)`,
              }}
            >
              ACTIF
            </div>
            {/* Lien démo */}
            <div
              className="font-mono text-[10px] font-bold underline cursor-pointer"
              style={{ color: selectedColor }}
            >
              LIEN_WEB →
            </div>
          </div>
        </div>

        {/* Message de statut */}
        {statusMessage && (
          <div
            className="text-center font-mono text-[11px] font-bold animate-in fade-in duration-150"
            style={{ color: selectedColor }}
          >
            {statusMessage}
          </div>
        )}

        {/* Barre d'actions : Réinitialiser, Annuler, Appliquer */}
        <div className="flex items-center gap-2 pt-2 border-t border-[#222220]">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-mono text-[#888] hover:text-[#ff4444] hover:bg-[#1f1313] transition-colors cursor-pointer"
            title="Revenir au vert PIXIATECH d'origine"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>RÉINIT.</span>
          </button>

          <button
            type="button"
            onClick={handleCancel}
            className="flex-1 px-3 py-1.5 rounded text-xs font-mono text-[#AAA] hover:text-white bg-[#171715] hover:bg-[#20201D] transition-colors cursor-pointer"
          >
            Annuler
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono font-bold transition-transform active:scale-95 cursor-pointer shadow-md text-black"
            style={{ backgroundColor: selectedColor }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Appliquer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
