'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { trackFormSubmit } from '@/lib/analytics/tracker';
import { DEFAULT_CONTACT_INFO, DEFAULT_PAGE_CONTENT } from '@/lib/site-web/defaultPageContent';
import AuroraBackground from '@/components/ui/aurora-background';
import type { ContactInfo, ContactSubmissionPayload, PageContentConfig } from '@/lib/site-web/types';
import type { Language } from '../../pixiatech-translations';
import { CONTACT_REFRESH_EVENT } from '../../cms/contact-edit';
import { EditableWrapper } from '../../cms/EditableWrapper';
import { SectionDragDropProvider } from '../../cms/SectionDragDropManager';
import { useCms } from '@/lib/site-web/cms-context';
import ContactStarfield from './ContactStarfield';

export const DEFAULT_CONTACT_SECTION_ORDER = ['contact-hero', 'info', 'faq'];

/* Drapeau temporaire : masque l'etape "choisissez votre type de projet"
   (fieldset des categories) pour raccourcir la tablette. Passez a `true`
   pour la restaurer. */
const SHOW_PROJECT_TYPE_STEP = false;

/* Fond de la carte tablette : blanc uni. Tous les arrière-plans décoratifs
   (studio sombre, texture merch, nuages 3D) ont été retirés. */

/* ──────────────────────────────  Styles  ──────────────────────────────
   Repris de web.css / pixiatech.css : encre #080808, accent lime var(--accent, #C3F910), mono
   pour les surtitres, filets 1px, aucune couleur décorative.

   Les états :hover / :focus-visible / :active / :checked ne sont pas
   exprimables en inline style, ils vivent donc dans une feuille injectée — en
   `innerHTML` et non comme texte enfant, sinon le rendu serveur peut émettre un
   <style/> vide et l'hydratation échoue.

   Règles suivies : accent lime sur chaque survol, anneau de focus visible
   (jamais `outline: none` sans remplacement), cibles tactiles >= 44px,
   transitions 200-300ms, contrast >= 4.5:1 pour le texte des libellés, et
   uniquement des transitions de couleur / opacité / transform — aucun survol
   qui décale la mise en page.

   Les couleurs de texte / fond / filet ne sont pas écrites en dur : elles
   passent par les variables `--ct-*` que chaque section définit selon sa
   tonalité (voir TONE_DARK / TONE_LIGHT). Une seule feuille sert donc aux
   sections noires et à la section blanche.

   Le lime est en revanche écrit en hexadécimal littéral partout : `--accent`
   pouvait être redéfini à l'exécution par le CMS, ce qui rendait un chip
   sélectionné noir sur noir. Ici la couleur est non négociable. */
const CONTACT_CSS = `
.ct-input, .ct-area {
  width: 100%;
  background: var(--ct-surface);
  border: 1px solid var(--ct-line-strong);
  color: var(--ct-text);
  font-family: var(--font);
  font-size: 16px;
  line-height: 1.5;
  padding: 13px 15px;
  transition: border-color .2s ease, background .2s ease, box-shadow .2s ease;
}
.ct-input::placeholder, .ct-area::placeholder { color: var(--ct-placeholder); opacity: 1; }
.ct-input:hover, .ct-area:hover { border-color: var(--ct-line-hover); }
.ct-input:focus, .ct-area:focus {
  border-color: var(--accent, #C3F910);
  background: var(--ct-surface-focus);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb, 195, 249, 16), .2);
}
.ct-input:focus-visible, .ct-area:focus-visible {
  outline: 2px solid var(--accent, #C3F910);
  outline-offset: 2px;
}
.ct-area { resize: vertical; min-height: 132px; }
.ct-label {
  display: block;
  font-family: var(--font);
  font-size: 10.5px;
  letter-spacing: .18em;
  text-transform: uppercase;
  font-weight: 700;
  color: var(--ct-muted);
  margin-bottom: 8px;
}
.ct-link {
  color: var(--ct-sub);
  border-bottom: 1px solid transparent;
  transition: color .2s ease, border-color .2s ease;
}
.ct-link:hover, .ct-link:active { color: var(--accent, #C3F910); border-bottom-color: var(--accent, #C3F910); }
.ct-link:focus-visible {
  outline: 2px solid var(--accent, #C3F910);
  outline-offset: 2px;
}

/* Lignes de coordonnées : le libellé passe au lime au survol de la ligne. */
.ct-row-label { transition: color .2s ease; }
.ct-row:hover .ct-row-label { color: var(--accent, #C3F910); }

/* Titre de carte en Satoshi, comme tous les titres du site. */
.ct-chip {
  font-family: var(--font);
  font-size: 14.5px;
  letter-spacing: -.01em;
  text-transform: none;
  font-weight: 700;
  color: var(--ct-text);
  background: transparent;
  border: 1px solid var(--ct-line-strong);
  padding: 13px 15px;
  min-height: 44px;
  cursor: pointer;
  text-align: left;
  line-height: 1.35;
  transition: color .2s ease, border-color .2s ease, background .2s ease,
    transform .12s ease;
}
.ct-chip:hover {
  border-color: var(--accent, #C3F910);
  background: rgba(var(--accent-rgb, 195, 249, 16), .12);
  color: var(--ct-text);
}
/* Élément sélectionné ou activé : lime plein, texte quasi noir. */
.ct-chip[aria-pressed='true'],
.ct-chip:active {
  background: var(--accent, #C3F910);
  border-color: var(--accent, #C3F910);
  color: #0a0a0a;
}
.ct-chip[aria-pressed='true']:hover { background: var(--accent-hover, #b0e20e); }
.ct-chip:active { transform: scale(.985); }
.ct-chip:focus-visible {
  outline: 2px solid var(--accent, #C3F910);
  outline-offset: 2px;
}
.ct-chip-sub {
  display: block;
  font-family: var(--font);
  font-size: 9.5px;
  letter-spacing: .16em;
  text-transform: uppercase;
  opacity: .72;
  margin-top: 6px;
  font-weight: 600;
}

.ct-check {
  appearance: none;
  -webkit-appearance: none;
  width: 16px;
  height: 16px;
  flex: none;
  margin: 2px 0 0;
  border: 1px solid var(--ct-muted);
  background: transparent;
  display: inline-grid;
  place-content: center;
  cursor: pointer;
  transition: background .2s ease, border-color .2s ease;
}
.ct-check:hover, .ct-check:active { border-color: var(--accent, #C3F910); background: rgba(var(--accent-rgb, 195, 249, 16), .22); }
.ct-check:checked { background: var(--accent, #C3F910); border-color: var(--accent, #C3F910); }
.ct-check:checked::after {
  content: '';
  width: 8px;
  height: 4px;
  border-left: 2px solid #0a0a0a;
  border-bottom: 2px solid #0a0a0a;
  transform: rotate(-45deg) translate(1px, -2px);
}
.ct-check:focus-visible {
  outline: 2px solid var(--accent, #C3F910);
  outline-offset: 2px;
}

/* Boutons : primaire plein lime, secondaire transparent qui vire au lime. */
.ct-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 48px;
  padding: 14px 26px;
  font-family: var(--font);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: .14em;
  text-transform: uppercase;
  border: 1px solid var(--ct-line-strong);
  background: transparent;
  color: var(--ct-text);
  cursor: pointer;
  text-decoration: none;
  transition: background .2s ease, color .2s ease, border-color .2s ease,
    box-shadow .2s ease, transform .12s ease;
}
.ct-btn:hover, .ct-btn:active {
  background: var(--accent, #C3F910);
  border-color: var(--accent, #C3F910);
  color: #0a0a0a;
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb, 195, 249, 16), .2);
}
.ct-btn:active { transform: scale(.985); }
.ct-btn:focus-visible {
  outline: 2px solid var(--accent, #C3F910);
  outline-offset: 3px;
}
.ct-btn:disabled {
  cursor: progress;
  opacity: .65;
  background: transparent;
  color: var(--ct-text);
  border-color: var(--ct-line-strong);
  box-shadow: none;
}
.ct-btn-solid {
  background: var(--accent, #C3F910);
  border-color: var(--accent, #C3F910);
  color: #0a0a0a;
}
.ct-btn-solid:hover {
  background: var(--accent-hover, #b0e20e);
  border-color: var(--accent-hover, #b0e20e);
  box-shadow: 0 0 0 4px rgba(var(--accent-rgb, 195, 249, 16), .26);
}
.ct-btn-solid:disabled {
  background: rgba(var(--accent-rgb, 195, 249, 16), .4);
  border-color: transparent;
  color: #0a0a0a;
  box-shadow: none;
}

/* FAQ : le "+" devient une pastille lime pleine au survol et à l'ouverture. */
.ct-faq-btn {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  background: none;
  border: 0;
  padding: 26px 0;
  text-align: left;
  cursor: pointer;
  color: var(--ct-text);
}
.ct-faq-q {
  font-size: clamp(17px, 1.6vw, 21px);
  font-weight: 700;
  letter-spacing: -.01em;
  line-height: 1.3;
  transition: color .2s ease;
}
.ct-faq-btn:hover .ct-faq-q { color: var(--ct-body); }
.ct-faq-plus {
  flex: none;
  display: inline-grid;
  place-content: center;
  width: 30px;
  height: 30px;
  font-size: 20px;
  line-height: 1;
  color: var(--ct-muted);
  background: transparent;
  border: 1px solid var(--ct-line);
  transition: background .2s ease, color .2s ease, border-color .2s ease,
    transform .3s ease;
}
.ct-faq-btn:hover .ct-faq-plus, .ct-faq-btn:active .ct-faq-plus {
  background: var(--accent, #C3F910);
  border-color: var(--accent, #C3F910);
  color: #0a0a0a;
}
.ct-faq-btn[aria-expanded='true'] .ct-faq-plus {
  background: var(--accent, #C3F910);
  border-color: var(--accent, #C3F910);
  color: #0a0a0a;
  transform: rotate(45deg);
}
.ct-faq-btn:focus-visible {
  outline: 2px solid var(--accent, #C3F910);
  outline-offset: 2px;
}

/* ── Fond mesh animé ────────────────────────────────────────────────────
   Un voile de quatre taches floutes derive lentement derriere la carte. La
   teinte vient de --mesh-1/2/3, que fixent les classes .ct-mesh-1 … .ct-mesh-6 :
   les six melanges sont des fenetres glissantes sur une meme rampe
   (lime → vert → sarcelle → cyan → bleu → violet), donc la 1re carte prend la
   1re teinte, la 2e la suivante, etc., sans jamais sortir du registre de la
   marque.

   L'animation porte sur transform et non sur background-position : le voile
   est donc rasterise une fois puis compose sur le GPU, au lieu d'etre
   re-floute a chaque image.

   L'opacite vient de --ct-mesh-op, que chaque tonalite regle (voir
   TONE_DARK / TONE_LIGHT) : lisible sans ecrire la valeur en dur, et le
   contraste du texte au-dessus reste celui de la section. */
@keyframes ct-mesh-drift {
  0%   { transform: translate3d(-5%, -4%, 0) scale(1.05); }
  50%  { transform: translate3d(6%, 5%, 0) scale(1.15); }
  100% { transform: translate3d(-3%, 6%, 0) scale(1.07); }
}
.ct-mesh {
  position: relative;
  isolation: isolate;
  overflow: hidden;
}
.ct-mesh::before {
  content: '';
  position: absolute;
  inset: -45%;
  z-index: -1;
  pointer-events: none;
  background-image:
    radial-gradient(38% 42% at 14% 20%, var(--mesh-1, var(--accent, #C3F910)) 0px, transparent 100%),
    radial-gradient(40% 38% at 86% 14%, var(--mesh-2, #8FE83A) 0px, transparent 100%),
    radial-gradient(42% 44% at 80% 86%, var(--mesh-3, #4AE07A) 0px, transparent 100%),
    radial-gradient(36% 40% at 18% 84%, var(--mesh-2, #8FE83A) 0px, transparent 100%);
  filter: blur(38px);
  opacity: var(--ct-mesh-op, .2);
  animation: ct-mesh-drift 28s ease-in-out infinite alternate;
  /* Le decalage evite que toutes les cartes battent a la meme phase. */
  animation-delay: calc(var(--i, 0) * -4.6s);
  will-change: transform;
}
.ct-mesh-1 { --mesh-1: var(--accent, #C3F910); --mesh-2: #8FE83A; --mesh-3: #4AE07A; }
.ct-mesh-2 { --mesh-1: #8FE83A; --mesh-2: #4AE07A; --mesh-3: #22C9A8; }
.ct-mesh-3 { --mesh-1: #4AE07A; --mesh-2: #22C9A8; --mesh-3: #2BB6E0; }
.ct-mesh-4 { --mesh-1: #22C9A8; --mesh-2: #2BB6E0; --mesh-3: #4A8CE8; }
.ct-mesh-5 { --mesh-1: #2BB6E0; --mesh-2: #4A8CE8; --mesh-3: #7A70FF; }
.ct-mesh-6 { --mesh-1: #4A8CE8; --mesh-2: #7A70FF; --mesh-3: #A96BFF; }

/* Grande surface (hero, carte du formulaire) : l'opacite baisse sur son seul
   voile, sans toucher a --ct-mesh-op — sinon elle herriterait dans les cartes
   imbriquees (chips du formulaire) qui doivent garder leur tonalite. */
.ct-mesh.ct-mesh--faint::before { opacity: .07; }
/* Carte selectionnee : le lime plein est deja la couleur, le voile s'eteint. */
.ct-chip[aria-pressed='true'] { --ct-mesh-op: 0; }

/* ── Hero : scroll fluide (sans zoom ni épingle sticky) ─────────────────────
   Section plein écran en flux normal. Le mesh décoratif anime en ambient,
   sans aucun couplage au scrollYProgress. */
.ct-zoom-pin { /* wrapper flux normal — plus de hauteur extra */ }
.ct-zoom-hero {
  position: relative;
  min-height: 100svh;
  overflow: hidden;
}
.ct-zoom-scale { position: relative; min-height: 100svh; }
.ct-zoom-bg {
  position: absolute;
  inset: -45%;
  z-index: 0;
  pointer-events: none;
  background-image:
    radial-gradient(38% 42% at 14% 20%, var(--mesh-1, var(--accent, #C3F910)) 0px, transparent 100%),
    radial-gradient(40% 38% at 86% 14%, var(--mesh-2, #8FE83A) 0px, transparent 100%),
    radial-gradient(42% 44% at 80% 86%, var(--mesh-3, #4AE07A) 0px, transparent 100%),
    radial-gradient(36% 40% at 18% 84%, var(--mesh-2, #8FE83A) 0px, transparent 100%);
  filter: blur(55px);
  opacity: .14;
  animation: ct-mesh-drift 34s ease-in-out infinite alternate;
  will-change: transform;
}

/* ═══════════════════════════════════════════════════════════════════════════
   HERO CONTACT — composition « Starfield » (démo Animorio)
   Le fond spatial est conservé. La mise en page est alignée sur la référence :
   colonne centrée, pastille, titre en dégradé, lede lisible, CTA pilule et
   ligne de métadonnées. Aucun texte n'est ajouté ni réécrit.

   Toutes les couleurs vives passent par --ct-hero-accent / --ct-hero-rgb,
   alias locaux des tokens du thème CMS : changer le thème recolore le Hero
   entier (pastille, titre, halo, traits, bouton, étoiles du canvas compris).
   Tout est scopé à .ct-zoom-hero : aucune autre section n'est affectée.
   ═══════════════════════════════════════════════════════════════════════════ */

/* Fond : la structure reste la même, seul le bleu devient la couleur du thème. */
.ct-zoom-hero {
  background:
    radial-gradient(92% 76% at 72% 42%, rgba(var(--ct-hero-rgb), .16), transparent 70%),
    radial-gradient(68% 62% at 6% 92%, rgba(var(--ct-hero-rgb), .07), transparent 74%),
    linear-gradient(158deg, #050b14 0%, #03070e 46%, #020407 100%) !important;
}
.ct-zoom-hero .ct-zoom-bg {
  opacity: .055;
  filter: blur(80px);
  --mesh-1: var(--ct-hero-accent);
  --mesh-2: var(--ct-hero-hover);
  --mesh-3: var(--ct-hero-active);
}

/* Calques décoratifs ajoutés APRÈS .wrap : peints en dessous (z-index 0
   contre 1), aria-hidden et non cliquables. Aucun nœud CMS ne bouge. */
.ct-starfield,
.ct-starfield-hush,
.ct-hero-grid,
.ct-hero-glow,
.ct-hero-crosshair,
.ct-hero-fade {
  position: absolute;
  z-index: 0;
  pointer-events: none;
}
.ct-starfield { inset: 0; width: 100%; height: 100%; display: block; }
/* Mare sombre centrée derrière les mots, comme dans la démo. */
.ct-starfield-hush {
  inset: 0;
  width: 100%;
  height: 100%;
  background:
    radial-gradient(min(52vw, 72vh) min(30vh, 38vw) at 50% 52%, rgba(3, 7, 14, .86), transparent 100%),
    linear-gradient(180deg, rgba(3, 7, 14, .3), transparent 26%, transparent 72%, rgba(3, 7, 14, .34));
}
.ct-hero-grid {
  inset: 0;
  width: 100%;
  height: 100%;
  background-image:
    linear-gradient(to right, rgba(var(--ct-hero-rgb), .055) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(var(--ct-hero-rgb), .045) 1px, transparent 1px);
  background-size: clamp(76px, 8vw, 128px) clamp(76px, 8vw, 128px);
  -webkit-mask-image: radial-gradient(96% 80% at 50% 50%, #000 0%, transparent 78%);
  mask-image: radial-gradient(96% 80% at 50% 50%, #000 0%, transparent 78%);
}
.ct-hero-glow {
  inset: auto;
  left: calc(var(--ct-vpx, 64%) - 30vw);
  top: calc(var(--ct-vpy, 50%) - 28vh);
  width: 60vw;
  height: 56vh;
  background: radial-gradient(circle, rgba(var(--ct-hero-rgb), .18), rgba(var(--ct-hero-rgb), .07) 38%, transparent 70%);
  filter: blur(10px);
  opacity: calc(.5 + var(--ct-warp, 0) * .5);
}
.ct-hero-crosshair {
  inset: auto;
  left: var(--ct-vpx, 64%);
  top: var(--ct-vpy, 50%);
  width: 44px;
  height: 44px;
  transform: translate(-50%, -50%);
  opacity: calc(.16 + var(--ct-warp, 0) * .34);
}
.ct-hero-crosshair::before,
.ct-hero-crosshair::after {
  content: '';
  position: absolute;
  background: rgba(var(--ct-hero-rgb), .9);
  box-shadow: 0 0 10px rgba(var(--ct-hero-rgb), .8);
}
.ct-hero-crosshair::before { left: 50%; top: 0; bottom: 0; width: 1px; }
.ct-hero-crosshair::after { top: 50%; left: 0; right: 0; height: 1px; }
.ct-hero-fade {
  inset: auto;
  left: 0;
  right: 0;
  bottom: 0;
  height: 20vh;
  background: linear-gradient(to bottom, transparent, rgba(2, 5, 10, .9));
  border-bottom: 1px solid rgba(var(--ct-hero-rgb), .1);
}

/* Colonne centrée : même esprit que .hero dans la démo Animorio. Les nœuds
   du CMS restent identiques, seule la composition change. */
#pixia-web .ct-zoom-hero .wrap {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 960px;
  min-height: 100svh;
  margin: 0 auto;
  padding: calc(var(--nav-h) + clamp(28px, 6vh, 72px)) clamp(24px, 5vw, 48px) clamp(72px, 12vh, 130px) !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: clamp(12px, 2.4vh, 24px);
}

/* Pastille, calquée sur .pill : pastille pleine + petite flèche en CSS,
   sans ajouter le moindre texte (le contenu reste "PIXIATECH / CONTACT"). */
.ct-hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 5px 13px 5px 6px;
  border: 1px solid rgba(var(--ct-hero-rgb), .24);
  border-radius: 999px;
  background: rgba(10, 12, 18, .66);
  box-shadow: 0 8px 24px -12px rgba(0, 0, 0, .7);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  color: #9aa1ae !important;
  font-size: clamp(10px, 1.5vh, 12px) !important;
  letter-spacing: .16em !important;
  font-weight: 600 !important;
  text-transform: uppercase !important;
}
.ct-hero-eyebrow::before {
  content: '';
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 999px;
  background: var(--ct-hero-accent);
  box-shadow: 0 0 12px rgba(var(--ct-hero-rgb), .6);
}
.ct-hero-eyebrow::after {
  content: '';
  width: 9px;
  height: 9px;
  flex: none;
  margin-left: -4px;
  border-right: 1.5px solid rgba(var(--ct-hero-rgb), .9);
  border-bottom: 1.5px solid rgba(var(--ct-hero-rgb), .9);
  transform: rotate(-45deg) translate(-2px, -2px);
}

/* Titre : le <h1> ne porte AUCUN dégradé. Le dégradé est posé une seule fois,
   directement sur chaque span éditable : sinon le h1 peignait un « fantôme »
   du texte qui restait à sa place quand le CMS déplaçait/redimensionnait
   le span (deux textes superposés et décalés). */
#pixia-web .ct-zoom-hero .ct-hero-title {
  margin: 0;
  /* Le h1 est un item flex centré : sans plafond il prend sa largeur
     max-content et peut dépasser .wrap quand le CMS pose une largeur fixe
     sur les spans. 100% le ramène toujours dans la gouttière. */
  max-width: 100% !important;
  font-size: clamp(32px, min(7.2vw, 9.6vh), 84px) !important;
  font-weight: 600;
  line-height: 1.02;
  letter-spacing: -.04em;
  text-wrap: balance;
  filter: drop-shadow(0 8px 28px rgba(0, 0, 0, .55));
}
/* Filet de sécurité : même sans neutralisation CMS (édition en cours), le
   texte ne peut pas créer de débordement horizontal. */
#pixia-web .ct-zoom-hero .ct-hero-title-main,
#pixia-web .ct-zoom-hero .ct-hero-title-accent {
  max-width: 100%;
  overflow-wrap: anywhere;
}
.ct-hero-title-main {
  display: inline;
  background: linear-gradient(180deg, #ffffff 30%, rgba(var(--ct-hero-rgb), .72) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.ct-hero-title-main[contenteditable="true"],
.ct-hero-title-main.pixia-el-selected {
  -webkit-text-fill-color: #ffffff !important;
  color: #ffffff !important;
  background: none !important;
}
.ct-hero-title-accent {
  display: inline;
  background: linear-gradient(180deg, var(--ct-hero-accent), rgba(var(--ct-hero-rgb), .6));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.ct-hero-title-accent[contenteditable="true"],
.ct-hero-title-accent.pixia-el-selected {
  -webkit-text-fill-color: var(--ct-hero-accent) !important;
  color: var(--ct-hero-accent) !important;
  background: none !important;
}

/* Lede : neutre lisible et ombrée pour rester au-dessus des traînées. */
#pixia-web .ct-zoom-hero .ct-hero-lede {
  margin: 0;
  max-width: min(56em, 94vw);
  font-size: clamp(13px, min(3.4vw, 2.2vh), 17px);
  line-height: 1.5;
  color: #9aa1ae;
  text-wrap: pretty;
  text-shadow: 0 1px 14px rgba(3, 7, 14, .95), 0 0 2px rgba(3, 7, 14, .7);
}

/* Métadonnées : une ligne discrète sous le CTA, séparée par des filets fins.
   order:2 conserve l'ordre DOM d'origine (clés CMS stables). */
#pixia-web .ct-zoom-hero .ct-hero-stats {
  order: 2;
  display: flex;
  /* Les trois métadonnées forment UNE seule ligne sur desktop/tablette. */
  flex-wrap: nowrap;
  align-items: center;
  justify-content: center;
  gap: 6px 0;
  margin: clamp(14px, 2.6vh, 30px) 0 0;
  padding: 0;
  border: 0;
}
.ct-hero-stat {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0 clamp(6px, 1vw, 12px);
  white-space: nowrap;
  font-family: var(--font);
  font-size: clamp(8px, 1.1vw, 11px);
  letter-spacing: .1em;
  line-height: 1.5;
  font-weight: 600;
  color: #8d96a4;
}
.ct-hero-stat + .ct-hero-stat { border-left: 1px solid rgba(var(--ct-hero-rgb), .3); }
.ct-hero-stat-mark {
  width: 12px;
  height: 2px;
  flex: none;
  background: var(--ct-hero-accent);
  box-shadow: 0 0 8px rgba(var(--ct-hero-rgb), .7);
}

/* CTA pilule plein : la couleur suit le thème ; balayage lumineux au survol,
   comportement et destination inchangés. */
#pixia-web .ct-zoom-hero .ct-hero-actions {
  order: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin: clamp(2px, 1vh, 10px) 0 0;
}
.ct-hero-actions .ct-btn {
  position: relative;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-height: 0;
  padding: clamp(10px, 1.6vh, 14px) clamp(16px, 2.4vh, 22px);
  border: 0;
  border-radius: 999px;
  background: var(--ct-hero-accent);
  color: #0b0d12;
  font-size: clamp(13px, 1.7vh, 15px);
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
  box-shadow: 0 1px 0 rgba(255, 255, 255, .35) inset, 0 0 0 1px rgba(255, 255, 255, .12),
    0 12px 32px -10px rgba(var(--ct-hero-rgb), .65);
  transition: background .3s ease, box-shadow .3s ease, transform .18s ease;
}
.ct-hero-actions .ct-btn::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 40%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .35), rgba(255, 255, 255, .7), transparent);
  transform: translateX(-140%);
  pointer-events: none;
  transition: transform .75s var(--ease-out-expo);
}
.ct-hero-actions .ct-btn:hover,
.ct-hero-actions .ct-btn:focus-visible {
  background: var(--ct-hero-hover);
  color: #0b0d12;
  box-shadow: 0 0 0 3px rgba(var(--ct-hero-rgb), .25), 0 16px 40px -10px rgba(var(--ct-hero-rgb), .75);
  outline-color: var(--ct-hero-accent);
}
.ct-hero-actions .ct-btn:hover::before,
.ct-hero-actions .ct-btn:focus-visible::before { transform: translateX(240%); }
.ct-hero-actions .ct-btn:active { transform: scale(.98); }

/* Mobile : même composition, souffles et taille réduits. */
@media (max-width: 700px) {
  #pixia-web .ct-zoom-hero .wrap {
    min-height: 100svh;
    padding: calc(var(--nav-h) + 28px) 24px 72px !important;
    gap: 18px;
  }
  #pixia-web .ct-zoom-hero .ct-hero-title {
    font-size: clamp(31px, 9.4vw, 52px) !important;
    letter-spacing: -.045em !important;
  }
  #pixia-web .ct-zoom-hero .ct-hero-lede { font-size: 14px; line-height: 1.55; }
  #pixia-web .ct-zoom-hero .ct-hero-stats {
    /* Sur mobile les trois textes restent lisibles empilés (choix validé). */
    flex-direction: column;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 22px;
  }
  .ct-hero-stat,
  .ct-hero-stat + .ct-hero-stat {
    padding: 0;
    border-left: 0;
    font-size: clamp(9px, 2.8vw, 11px);
  }
  .ct-hero-actions .ct-btn { width: 100%; justify-content: center; }
  .ct-hero-crosshair { display: none; }
  .ct-hero-glow { width: 100vw; height: 52vh; }
  .ct-hero-grid { background-size: 64px 64px; }
  .ct-starfield-hush {
    background: radial-gradient(125% 62vh at 50% 50%, rgba(3, 7, 14, .82), transparent 84%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ct-hero-glow { opacity: .5; }
  .ct-starfield-hush {
    background: radial-gradient(120% 70vh at 50% 50%, rgba(3, 7, 14, .84), rgba(3, 7, 14, 0) 80%);
  }
}

/* ── Tablette « Our fastest-ever POS » (Shopify Editions Spring 2026) ───────
   Composition fidèle au référence : fond noir #080808, environnement studio
   sombre avec lumière diffuse haute et texture merch, grande tablette widescreen
   en aluminium anodisé avec chanfrein diamant CNC, caméra paysage, boutons
   physiques, reflets spéculaires et perspective 3D pilotée par la souris. */
.ct-retail-section {
  position: relative;
  background: var(--black, #080808);
  overflow: hidden;
  padding: clamp(80px, 10vh, 120px) 0 clamp(80px, 10vh, 130px);
}
.ct-retail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 24px 40px;
  margin-bottom: clamp(36px, 4.5vw, 64px);
  position: relative;
  z-index: 2;
}
.ct-retail-head-title {
  max-width: 680px;
}
.ct-retail-head-side {
  max-width: 480px;
}
.ct-stage {
  position: relative;
  perspective: 1600px;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 10px 0 30px;
}
.ct-device-glow {
  position: absolute;
  inset: -16%;
  z-index: -1;
  background:
    radial-gradient(56% 62% at 50% 38%, rgba(255, 255, 255, .08), transparent 66%),
    radial-gradient(44% 54% at 80% 84%, rgba(130, 142, 160, .06), transparent 72%);
  filter: blur(60px);
  pointer-events: none;
}
.ct-device-3d {
  position: relative;
  transform: rotateX(7.5deg);
  transform-style: preserve-3d;
  width: 100%;
  display: flex;
  justify-content: center;
}
.ct-device-frame {
  position: relative;
  width: min(100%, 1160px);
  margin-inline: auto;
  transform-style: preserve-3d;
}
.ct-device {
  position: relative;
  z-index: 2;
  width: 100%;
  padding: clamp(14px, 1.6vw, 22px);
  border-radius: clamp(30px, 3.4vw, 44px);
  background: linear-gradient(160deg, #3d3c42 0%, #29282e 30%, #1c1b20 70%, #141317 100%);
  border: 1px solid rgba(255, 255, 255, .22);
  box-shadow:
    /* Hairline métallique extérieur */
    0 0 0 1px rgba(255, 255, 255, .08),
    /* Épaisseur 3D métallique extrudée (chanfrein latéral) */
    0 1px 0 #3a393f,
    0 2px 0 #323136,
    0 3px 0 #2a292e,
    0 4px 0 #222126,
    0 5px 0 #1b1a1f,
    0 6px 0 #151418,
    0 7px 1px rgba(0, 0, 0, .55),
    /* Ombres flottantes d'ambiance studio */
    0 25px 50px -12px rgba(0, 0, 0, .88),
    0 70px 140px -30px rgba(0, 0, 0, .98),
    0 0 100px rgba(0, 0, 0, .75),
    /* Chanfrein diamant CNC et liseré supérieur */
    inset 0 1.5px 0.5px rgba(255, 255, 255, .45),
    inset 1px 0 0 rgba(255, 255, 255, .2),
    inset -1px 0 0 rgba(0, 0, 0, .6),
    inset 0 -1.5px 0.5px rgba(0, 0, 0, .85);
  transform-style: preserve-3d;
  will-change: transform;
}
.ct-device::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(120deg, rgba(255, 255, 255, .14), transparent 22%, transparent 76%, rgba(255, 255, 255, .08));
}
.ct-device::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, .2), rgba(255, 255, 255, .04) 8%, transparent 24%),
    linear-gradient(0deg, rgba(0, 0, 0, .65), transparent 12%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .12),
    inset 0 0 0 1px rgba(255, 255, 255, .04);
}

/* Caméra paysage & capteur au centre du bord supérieur */
.ct-dev-cam {
  position: absolute;
  top: clamp(6px, .8vw, 10px);
  left: 50%;
  transform: translateX(-50%);
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #2a3c50 0%, #0d1722 55%, #05080c 100%);
  box-shadow: inset 0 0 2px rgba(0, 0, 0, .9), 0 0 0 1px rgba(255, 255, 255, .15);
  z-index: 5;
  pointer-events: none;
}
.ct-dev-sensor {
  position: absolute;
  top: clamp(8px, .95vw, 12px);
  left: calc(50% + 14px);
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #0d1218;
  box-shadow: inset 0 0 1px rgba(0, 0, 0, .8), 0 0 0 1px rgba(255, 255, 255, .08);
  z-index: 5;
  pointer-events: none;
}

/* Boutons physiques tranches : volume à gauche, power en haut à droite */
.ct-dev-vol, .ct-dev-power {
  position: absolute;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(180deg, #717078, #3c3b41 55%, #232226);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, .55),
    inset 0 1px 0 rgba(255, 255, 255, .25),
    inset 0 -1px 0 rgba(0, 0, 0, .45);
}
.ct-dev-vol {
  left: -6px;
  width: 6px;
  height: clamp(30px, 3.2vw, 42px);
  border-radius: 4px 0 0 4px;
}
.ct-dev-vol-1 { top: clamp(75px, 9vw, 130px); }
.ct-dev-vol-2 { top: calc(clamp(75px, 9vw, 130px) + clamp(38px, 4.2vw, 54px)); }
.ct-dev-power {
  right: clamp(48px, 6vw, 90px);
  top: -6px;
  width: clamp(40px, 4.5vw, 60px);
  height: 6px;
  border-radius: 4px 4px 0 0;
}

/* Écran tablette */
.ct-device-screen {
  position: relative;
  border-radius: clamp(22px, 2.6vw, 32px);
  overflow: hidden;
  background: linear-gradient(180deg, #0d0e13 0%, #0a0b10 100%);
  border: 1px solid rgba(255, 255, 255, .09);
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, .04),
    inset 0 2px 28px rgba(0, 0, 0, .92),
    inset 0 0 120px rgba(0, 0, 0, .82);
  /* Subtle active-display ambient glow */
  isolation: isolate;
}
/* Glass sheen overlay */
.ct-device-screen::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 10;
  pointer-events: none;
  border-radius: inherit;
  background: linear-gradient(
    128deg,
    rgba(255,255,255,.055) 0%,
    transparent 28%,
    transparent 72%,
    rgba(255,255,255,.02) 100%
  );
}
/* Scrollable inner area so form is never clipped. La barre de scroll est
   masquee : le formulaire compacte rentre dans l'ecran ; s'il reste un
   trop-plein, la molette/le doigt scrollent sans barre visible. */
.ct-screen-scroll {
  max-height: clamp(560px, 72vh, 880px);
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.ct-screen-scroll::-webkit-scrollbar { display: none; }

/* OS status bar */
.ct-os-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 9px clamp(14px, 2vw, 26px) 8px;
  background: rgba(10, 11, 16, .9);
  border-bottom: 1px solid rgba(255, 255, 255, .06);
  font-family: var(--font);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: .12em;
  color: rgba(255, 255, 255, .55);
  user-select: none;
  position: relative;
  z-index: 3;
}
.ct-os-bar-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ct-os-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent, #C3F910);
  box-shadow: 0 0 6px var(--accent, #C3F910);
  flex: none;
  animation: ct-dot-pulse 2.8s ease-in-out infinite;
}
@keyframes ct-dot-pulse {
  0%, 100% { opacity: 1; box-shadow: 0 0 6px var(--accent, #C3F910); }
  50% { opacity: .6; box-shadow: 0 0 10px var(--accent, #C3F910); }
}
.ct-os-bar-right {
  display: flex;
  align-items: center;
  gap: 14px;
}
.ct-os-signal {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 10px;
}
.ct-os-signal span {
  width: 3px;
  background: rgba(255,255,255,.5);
  border-radius: 1px;
  display: block;
}
.ct-os-signal span:nth-child(1) { height: 4px; }
.ct-os-signal span:nth-child(2) { height: 6px; }
.ct-os-signal span:nth-child(3) { height: 8px; }
.ct-os-signal span:nth-child(4) { height: 10px; }
.ct-os-battery {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 9px;
  color: rgba(255,255,255,.55);
}
.ct-os-battery-icon {
  width: 18px;
  height: 9px;
  border: 1.5px solid rgba(255,255,255,.4);
  border-radius: 2px;
  position: relative;
  display: flex;
  align-items: center;
  padding: 1px;
}
.ct-os-battery-icon::after {
  content: '';
  position: absolute;
  right: -5px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 5px;
  background: rgba(255,255,255,.35);
  border-radius: 0 1px 1px 0;
}
.ct-os-battery-fill {
  height: 100%;
  width: 72%;
  background: var(--accent, #C3F910);
  border-radius: 1px;
}

/* App bar below OS bar */
.ct-tablet-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 11px clamp(14px, 2vw, 26px) 10px;
  border-bottom: 1px solid rgba(255, 255, 255, .06);
  background: rgba(13, 14, 20, .8);
  font-family: var(--font);
  font-size: 10.5px;
  letter-spacing: .14em;
  text-transform: uppercase;
  font-weight: 700;
  position: relative;
  z-index: 2;
}
.ct-tablet-bar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  color: rgba(255, 255, 255, .72);
}
.ct-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent, #C3F910);
  box-shadow: 0 0 8px var(--accent, #C3F910);
  flex: none;
}
.ct-tablet-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  letter-spacing: .14em;
  color: var(--accent, #C3F910);
  background: rgba(var(--accent-rgb, 195, 249, 16), .1);
  border: 1px solid rgba(var(--accent-rgb, 195, 249, 16), .25);
  padding: 3px 9px;
}
.ct-device-screen .ct-form-shell {
  position: relative;
  z-index: 2;
  padding: clamp(14px, 1.6vw, 24px);
}
/* Formulaire compacte : doit tenir dans l'ecran de la tablette sans barre de
   defilement. Le textarea est ramene a une hauteur fixe coherente avec
   l'ecran (pas de barre verticale). */
.ct-device-screen .ct-area {
  min-height: 88px;
  resize: none;
}

/* Widescreen 2-colonnes pour la tablette */
.ct-form-cols {
  display: grid;
  grid-template-columns: 1fr;
  gap: 28px;
}
@media (min-width: 900px) {
  .ct-form-cols {
    grid-template-columns: 1.05fr 1fr;
    gap: clamp(28px, 3.2vw, 48px);
    align-items: start;
  }
}
.ct-reassurance-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 22px 0 24px;
  padding-top: 18px;
  border-top: 1px solid var(--ct-line-strong);
}
.ct-reassurance-item {
  display: flex;
  align-items: center;
  gap: 12px;
  font-family: var(--font);
  font-size: 12.5px;
  color: var(--ct-sub);
  letter-spacing: .02em;
}
.ct-reassurance-dash {
  width: 14px;
  height: 2px;
  background: var(--accent, #C3F910);
  flex: none;
}

/* Ombre de contact au sol */
.ct-floor-shadow {
  position: absolute;
  bottom: -40px;
  left: 4%;
  right: 4%;
  height: 60px;
  background: radial-gradient(ellipse at 50% 50%, rgba(0, 0, 0, .95) 0%, rgba(0, 0, 0, .5) 45%, transparent 75%);
  filter: blur(28px);
  pointer-events: none;
  z-index: -1;
}

/* Console coordonnées sous la tablette */
.ct-coords-console {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
  max-width: 1160px;
  margin: clamp(48px, 6vh, 80px) auto 0;
  position: relative;
  z-index: 2;
}
.ct-coord-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px 20px;
  background: rgba(255, 255, 255, .02);
  border: 1px solid var(--ct-line-strong);
  transition: border-color .2s ease, background .2s ease;
}
.ct-coord-card:hover {
  border-color: rgba(var(--accent-rgb, 195, 249, 16), .55);
  background: rgba(var(--accent-rgb, 195, 249, 16), .06);
}
.ct-coord-card:hover .ct-coord-label {
  color: var(--accent, #C3F910);
}
.ct-coord-card:hover .ct-coord-value,
.ct-coord-card:hover .ct-coord-value a {
  color: var(--accent, #C3F910);
}
.ct-coord-label {
  font-family: var(--font);
  font-size: 10.5px;
  letter-spacing: .2em;
  text-transform: uppercase;
  font-weight: 700;
  color: var(--ct-muted);
  transition: color .2s ease;
}
.ct-coord-value {
  font-size: 14.5px;
  line-height: 1.5;
  color: var(--ct-text);
  transition: color .2s ease;
}
.ct-coord-value a { color: var(--ct-text); }
.ct-coord-value a:hover { color: var(--accent, #C3F910); }
.ct-coord-sub {
  display: block;
  font-size: 12px;
  color: var(--ct-muted);
  margin-top: 4px;
}

/* Carte tablette : fond Aurora animé (nouveau) en couche de fond, contenu par
   dessus. Structure, flou, pulsation et étoiles inchangés : seule la teinte
   mauve/violette est remplacée par la couleur choisie dans le thème CMS. */
.ct-retail-aurora {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  --aurora-color1: rgba(var(--ct-aurora-rgb, var(--accent-rgb, 195, 249, 16)), .2);
  --aurora-color2: rgba(var(--ct-aurora-rgb, var(--accent-rgb, 195, 249, 16)), .12);
}
.ct-retail-aurora .bg-purple-600,
.ct-retail-aurora .bg-fuchsia-600,
.ct-retail-aurora .bg-indigo-700 {
  background-color: var(--ct-aurora-accent, var(--accent, var(--ui-accent, #C3F910))) !important;
}
.ct-retail-section > .wrap {
  position: relative;
  z-index: 1;
}

@media (max-width: 768px) {
  .ct-device-3d {
    transform: none !important;
  }
  .ct-stage {
    perspective: none !important;
    padding: 0 0 16px !important;
  }
  .ct-retail-head {
    flex-direction: column !important;
    align-items: flex-start !important;
    gap: 16px !important;
    margin-bottom: 28px !important;
  }
  .ct-coords-console {
    grid-template-columns: 1fr !important;
    gap: 12px !important;
    margin-top: 36px !important;
  }
}

@media (max-width: 480px) {
  .ct-device {
    padding: 10px !important;
    border-radius: 20px !important;
  }
  .ct-device-screen .ct-form-shell {
    padding: 12px !important;
  }
  .ct-btn, .ct-btn-solid {
    width: 100% !important;
    justify-content: center !important;
    min-height: 48px !important;
    padding: 14px 20px !important;
    font-size: 13px !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ct-input, .ct-area, .ct-chip, .ct-link, .ct-check, .ct-btn,
  .ct-faq-q, .ct-faq-plus, .ct-row-label { transition: none; }
  .ct-chip:active, .ct-btn:active, .ct-faq-btn[aria-expanded='true'] .ct-faq-plus { transform: none; }
  .ct-mesh::before, .ct-zoom-bg { animation: none; }
}
`;

/* Tonalités : une section = un jeu de `--ct-*`. Le lime, lui, ne change pas. */
type Tone = React.CSSProperties & Record<'--ct-text' | '--ct-body' | '--ct-sub' | '--ct-muted' | '--ct-line' | '--ct-line-strong' | '--ct-line-hover' | '--ct-surface' | '--ct-surface-focus' | '--ct-placeholder' | '--ct-error' | '--ct-accent' | '--ct-mesh-op', string>;

const TONE_DARK: Tone = {
  '--ct-text': 'var(--dark-text, #f5f4f0)',
  '--ct-body': 'var(--dark-body, #a3a3a3)',
  '--ct-sub': 'var(--dark-text-2, #c9c7c1)',
  '--ct-muted': '#8a8880',
  '--ct-line': 'var(--dark-line-2, #161615)',
  '--ct-line-strong': 'var(--dark-line, #1f1f1f)',
  '--ct-line-hover': '#3a3a3a',
  '--ct-surface': 'transparent',
  '--ct-surface-focus': 'rgba(var(--accent-rgb, 195, 249, 16), .06)',
  '--ct-placeholder': '#7a7a76',
  '--ct-error': '#ffb3a4',
  '--ct-accent': 'var(--accent, var(--ui-accent))',
  /* Sur le noir le voile peut monter : le texte clair garde son contraste. */
  '--ct-mesh-op': '.24',
};

const TONE_LIGHT: Tone = {
  '--ct-text': 'var(--ink, #111110)',
  '--ct-body': 'var(--body, #4a4a46)',
  '--ct-sub': 'var(--muted-2, #6b6a66)',
  '--ct-muted': 'var(--muted-2, #6b6a66)',
  '--ct-line': 'var(--line, #dad8d2)',
  '--ct-line-strong': 'var(--line-2, #e2e0da)',
  '--ct-line-hover': '#c9c7c2',
  '--ct-surface': 'var(--paper-2, #fff)',
  '--ct-surface-focus': 'rgba(var(--accent-rgb, 195, 249, 16), .05)',
  '--ct-placeholder': 'var(--muted-2, #6b6a66)',
  '--ct-error': '#a3271b',
  '--ct-accent': 'var(--ink, #111110)',
  /* Sur le papier le voile reste un lavis : l'encre garde ses 4.5:1. */
  '--ct-mesh-op': '.18',
};

/* Lime : hexadécimal littéral, jamais `var(--accent)`. Le CMS peut redéfinir
   `--accent` à l'exécution, ce qui rendait les chips sélectionnés illisibles
   (noir sur noir). Ici la couleur est fixe. */
const ACCENT = 'var(--accent, var(--ui-accent))';

/* Le lime n'est lisible qu'en fond ou en texte sur fond noir (15:1). Sur le
   papier il tombe à 1.5:1 : sur section blanche, l'accent en texte devient
   donc l'encre du site. `--ct-accent` est le pendant "côté texte" du lime. */
const ACCENT_TEXT = 'var(--ct-accent)';

/* Six melanges = six fenetres sur une rampe unique. `mesh()` donne a la carte
   d'index `i` le melange `i`, en rebouclant si le CMS en ajoute davantage :
   la 1re carte prend la 1re teinte, la 2e la suivante, etc. `meshVars()`
   fournit le `--i` qui decale la phase de l'animation d'une carte a l'autre. */
const MESH_COUNT = 6;

const mesh = (i: number) => `ct-mesh ct-mesh-${(i % MESH_COUNT) + 1}`;

const meshVars = (i: number) => ({ '--i': String(i) }) as React.CSSProperties;

/* Les couleurs de texte, de fond et de filet vivent dans les variables
   `--ct-*` définies par la tonalité de chaque section (TONE_DARK /
   TONE_LIGHT). On garde des alias pour ne pas répéter `var(--ct-…)` partout. */
const DARK_TEXT = 'var(--ct-text)';
const DARK_BODY = 'var(--ct-body)';
const DARK_TEXT_2 = 'var(--ct-sub)';
const DARK_MUTED = 'var(--ct-muted)';
const DARK_LINE_2 = 'var(--ct-line)';
const DARK_LINE = 'var(--ct-line-strong)';
const DARK_SURFACE = 'var(--ct-surface)';
const ERROR_TEXT = 'var(--ct-error)';

const eyebrowDark: React.CSSProperties = {
  fontSize: 11,
  letterSpacing: '.24em',
  textTransform: 'uppercase',
  fontFamily: 'var(--font)',
  fontWeight: 700,
  color: DARK_MUTED,
  marginBottom: 28,
};

const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

const digits = (value: string) => value.replace(/[^0-9]/g, '');

/**
 * Extrait une URL propre depuis un champ qui pourrait contenir du markdown.
 * Cas typique : "... [texte](https://maps.google.com/...)" -> URL propre.
 */
const extractUrl = (value: string): string => {
  if (!value) return '';
  const mdMatch = value.match(/\(https?:\/\/[^)]+\)/);
  if (mdMatch) return mdMatch[0].slice(1, -1);
  if (/^https?:\/\//.test(value.trim())) return value.trim();
  return value;
};

/**
 * Coordonnées publiques issues du back-office (`siteWeb/contactInfo`).
 *
 * Elles ne vivent pas dans `PageContentConfig.info` : ce document ne porte que
 * la mise en forme (libellés, titres). Le back-office « Coordonnées publiques »
 * est donc la source de vérité de ces valeurs.
 */
type ContactPublicInfo = {
  companyName: string;
  tagline: string;
  supportEmail: string;
  responseTimeCommitment: string;
  googleMapsUrl: string;
  fullAddress: string;
};

/**
 * Recompose l'adresse postale à partir des champs séparés du back-office.
 *
 * Règle d'anti-doublon : si le champ `address` contient déjà un code postal
 * à 5 chiffres (pattern \d{5}), on considère que l'adresse est complète et on
 * n'ajoute PAS les champs postalCode+city — cela évite d'afficher deux villes
 * différentes (ex : "93000 Bobigny" et "93400 Saint-Ouen") côte à côte.
 * Le pays n'est ajouté que s'il est absent du texte final.
 */
const composeAddress = (
  address: string,
  postalCode?: string,
  city?: string,
  country?: string
): string => {
  const street = (address ?? '').trim();
  const nation = (country ?? '').trim();
  const parts: string[] = [];
  if (street) parts.push(street);

  // Si l'adresse ne contient pas encore de code postal (5 chiffres), on ajoute
  // postalCode + city. Sinon l'adresse est déjà complète → on ne les ajoute pas.
  const addressAlreadyHasPostalCode = /\d{5}/.test(street);
  if (!addressAlreadyHasPostalCode) {
    const pc = (postalCode ?? '').trim();
    const ct = (city ?? '').trim();
    const locality = [pc, ct].filter(Boolean).join(' ');
    if (locality) parts.push(locality);
  }

  const haystack = parts.join(' ').toLowerCase();
  if (nation && !haystack.includes(nation.toLowerCase())) parts.push(nation);
  return parts.join(', ');
};

/* ──────────────────────────────  Primitives  ────────────────────────────── */

/* Horloge live pour la barre de status OS */
function OsTime() {
  const [time, setTime] = useState(() =>
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  );
  useEffect(() => {
    const id = setInterval(() => {
      setTime(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    }, 30_000);
    return () => clearInterval(id);
  }, []);
  return <span>{time}</span>;
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  required,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
}) {
  return (
    <div>
      <label className="ct-label" htmlFor={id}>
        {label}
        {required ? ' *' : ''}
      </label>
      <input
        id={id}
        name={id}
        className="ct-input"
        type={type}
        value={value}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function ActionButton({
  children,
  onClick,
  href,
  type = 'button',
  disabled,
  variant = 'ghost',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  variant?: 'ghost' | 'solid';
}) {
  // `solid` = action primaire : lime plein dès l'état de repos, parce que le
  // site reserve l'accent à l'action retenue. `ghost` vire au lime au survol
  // comme à l'activation.
  const className = variant === 'solid' ? 'ct-btn ct-btn-solid' : 'ct-btn';

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={className}>
      {children}
    </button>
  );
}

/* ──────────────────────────────  Formulaire  ────────────────────────────── */

function ContactFormCard({
  form,
  visibility,
  lang,
}: {
  form: PageContentConfig['form'];
  visibility: PageContentConfig['visibility'];
  lang: Language;
}) {
  const categories = useMemo(() => (form.categories ?? []).filter((c) => c.visible), [form.categories]);

  // `null` = l'utilisateur n'a rien choisi : on suit alors la première catégorie
  // visible, y compris quand le contenu CMS arrive après le premier rendu.
  const [picked, setPicked] = useState<string | null>(null);
  const projectType = picked ?? categories[0]?.title ?? 'Autre';

  const [fields, setFields] = useState({ name: '', email: '', phone: '', company: '', subject: '', message: '' });
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const set = (key: keyof typeof fields) => (value: string) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  const empty = { name: '', email: '', phone: '', company: '', subject: '', message: '' };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setError(null);
    setSending(true);

    const payload: ContactSubmissionPayload = { ...fields, projectType, consent };

    try {
      const response = await fetch('/api/site-web/contact/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message ?? "Erreur lors de l'envoi de votre demande.");
      }
      trackFormSubmit();
      setSent(result.message ?? 'Votre demande a bien été enregistrée.');
      setFields(empty);
      setConsent(false);
      setPicked(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur inattendue est survenue.');
    } finally {
      setSending(false);
    }
  }

  if (!visibility.contactFormCard) return null;

  if (sent) {
    return (
      <div
        className="ct-mesh ct-mesh-1 ct-mesh--faint"
        style={{
          ...meshVars(0),
          border: `1px solid ${ACCENT}`,
          background: 'rgba(var(--accent-rgb, 195, 249, 16), .04)',
          padding: 'clamp(28px, 4vw, 48px)',
        }}
      >
        <div style={{ ...eyebrowDark, marginBottom: 18, color: ACCENT_TEXT }}>
          {lang === 'FR' ? 'Demande envoyée' : 'Request sent'}
        </div>
        <h3 className="display" style={{ margin: 0, color: DARK_TEXT, fontSize: 'clamp(26px, 3vw, 40px)' }}>
          {lang === 'FR' ? 'Merci, votre demande est partie.' : 'Thanks, your request is on its way.'}
        </h3>
        <p style={{ margin: '20px 0 0', color: DARK_BODY, fontSize: 15.5, lineHeight: 1.6, maxWidth: 520 }}>{sent}</p>
        <p style={{ margin: '14px 0 0', color: DARK_MUTED, fontSize: 13, lineHeight: 1.6 }}>
          {lang === 'FR'
            ? `Technologie déclarée : ${projectType}`
            : `Declared technology: ${projectType}`}
        </p>
        <div style={{ marginTop: 30 }}>
          <ActionButton onClick={() => setSent(null)}>
            {lang === 'FR' ? 'Envoyer une autre demande' : 'Send another request'}
          </ActionButton>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="ct-mesh ct-mesh-1 ct-mesh--faint"
      style={{
        ...meshVars(0),
        border: `1px solid ${DARK_LINE_2}`,
        background: DARK_SURFACE,
        padding: 'clamp(16px, 2vw, 26px)',
      }}
    >
      <div style={eyebrowDark}>{form.badge}</div>
      <h3 className="display" style={{ margin: 0, color: DARK_TEXT, fontSize: 'clamp(18px, 1.9vw, 24px)' }}>
        {form.title}
      </h3>
      <p style={{ margin: '10px 0 0', color: DARK_BODY, fontSize: 13, lineHeight: 1.55, maxWidth: 560 }}>
        {form.subtitle}
      </p>

      {error && (
        <div
          role="alert"
          style={{
            marginTop: 26,
            padding: '14px 16px',
            border: '1px solid #ff6b57',
            background: 'rgba(255, 107, 87, .08)',
            color: ERROR_TEXT,
            fontSize: 14,
            lineHeight: 1.5,
          }}
        >
          {error}
        </div>
      )}

      {SHOW_PROJECT_TYPE_STEP && visibility.formCategorySelection && categories.length > 0 && (
        <fieldset style={{ border: 0, padding: 0, margin: '30px 0 0' }}>
          <legend className="ct-label" style={{ marginBottom: 12 }}>
            {form.step1Title}
          </legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
            {categories.map((cat, i) => {
              const active = cat.title === projectType;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`ct-chip ${mesh(i)}`}
                  style={meshVars(i)}
                  aria-pressed={active}
                  onClick={() => setPicked(cat.title)}
                >
                  {cat.title}
                  <span className="ct-chip-sub">{cat.tag}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 14 }}>
        <Field
          id="ct-name"
          label={lang === 'FR' ? 'Nom complet' : 'Full name'}
          value={fields.name}
          onChange={set('name')}
          placeholder="ex. Alexandre Bernard"
          required
          autoComplete="name"
        />
        <Field
          id="ct-email"
          label={lang === 'FR' ? 'Email professionnel' : 'Work email'}
          type="email"
          value={fields.email}
          onChange={set('email')}
          placeholder="contact@entreprise.fr"
          required
          autoComplete="email"
        />
        {visibility.formPhoneField && (
          <Field
            id="ct-phone"
            label={lang === 'FR' ? 'Téléphone' : 'Phone'}
            type="tel"
            value={fields.phone}
            onChange={set('phone')}
            placeholder="+33 6 00 00 00 00"
            autoComplete="tel"
          />
        )}
        {visibility.formCompanyField && (
          <Field
            id="ct-company"
            label={lang === 'FR' ? 'Entreprise / Organisation' : 'Company'}
            value={fields.company}
            onChange={set('company')}
            placeholder="Nom de la société"
            autoComplete="organization"
          />
        )}
        {visibility.formSubjectField && (
          <div style={{ gridColumn: '1 / -1' }}>
            <Field
              id="ct-subject"
              label={lang === 'FR' ? 'Objet' : 'Subject'}
              value={fields.subject}
              onChange={set('subject')}
              placeholder={lang === 'FR' ? 'ex. Écran vitrine 3m × 2m en boutique' : 'ex. 3m × 2m shopfront display'}
            />
          </div>
        )}
      </div>

      <div style={{ marginTop: 12 }}>
        <label className="ct-label" htmlFor="ct-message">
          {form.step3Title}
        </label>
        <textarea
          id="ct-message"
          name="message"
          className="ct-area"
          rows={4}
          required
          value={fields.message}
          onChange={(e) => set('message')(e.target.value)}
          placeholder={
            lang === 'FR'
              ? 'Dimensions prévues, environnement (intérieur / vitrine / extérieur), ville d’installation, planning souhaité…'
              : 'Expected dimensions, environment (indoor / shopfront / outdoor), city, target timeline…'
          }
        />
      </div>

      <label
        htmlFor="ct-consent"
        style={{
          display: 'flex',
          gap: 12,
          alignItems: 'flex-start',
          marginTop: 12,
          color: DARK_TEXT_2,
          fontSize: 12,
          lineHeight: 1.55,
          cursor: 'pointer',
        }}
      >
        <input
          id="ct-consent"
          name="consent"
          type="checkbox"
          className="ct-check"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          {lang === 'FR' ? (
            <>
              J’accepte que PIXIATECH traite mes informations dans le cadre de ma demande de devis et
              d’échange technique, conformément à la{' '}
              <a href="/web/politique-confidentialite" className="ct-link">
                politique de confidentialité
              </a>
              .
            </>
          ) : (
            <>
              I agree that PIXIATECH processes my information for the purpose of my quote and technical
              enquiry, in accordance with the{' '}
              <a href="/web/politique-confidentialite" className="ct-link">
                privacy policy
              </a>
              .
            </>
          )}
        </span>
      </label>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20, marginTop: 16 }}>
        <ActionButton type="submit" disabled={sending} variant="solid">
          {sending
            ? lang === 'FR'
              ? 'Transmission…'
              : 'Sending…'
            : form.submitButtonText}
          {!sending && <span aria-hidden="true">→</span>}
        </ActionButton>
        <span
          style={{
            fontFamily: 'var(--font)',
            fontSize: 10.5,
            letterSpacing: '.14em',
            textTransform: 'uppercase',
            color: DARK_MUTED,
          }}
        >
          {form.trustReassuranceText}
        </span>
      </div>
    </form>
  );
}

/* ──────────────────────  Retail : tablette + coordonnées  ──────────────────
   Recréation en CSS de la section « Our fastest-ever POS » des Shopify
   Editions Spring 2026 : fond quasi noir, tablette aluminium argentée au
   centre (col 3 → 10 de la grille), et un volant de coordonnées dans la
   colonne de gauche — la ou le reference pose ses onglets « Add product… ».
   Le formulaire vit sur l'écran de la tablette (la couleur de l'écran est
   conservee). Un parallaxe souris incline la tablette et decale le halo,
   sauf si l'utilisateur reduit les animations. */
function RetailContact({
  info,
  publicInfo,
  form,
  visibility,
  lang,
}: {
  info: PageContentConfig['info'];
  publicInfo: ContactPublicInfo;
  form: PageContentConfig['form'];
  visibility: PageContentConfig['visibility'];
  lang: Language;
}) {
  const reduceMotion = useReducedMotion();
  // Sur ecran tactile (pas de souris) la scene reste statique : l'orientation
  // par defaut est donnee par le CSS (.ct-device-3d), sans calcul JS.
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    setCoarse(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setCoarse(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Parallaxe souris : position normalisée (-0.5..0.5) déposée dans mx/my,
  // amortie par deux ressorts souples, puis répercutée en 3D sur la tablette et le halo.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 65, damping: 20, mass: 0.8 });
  const sy = useSpring(my, { stiffness: 65, damping: 20, mass: 0.8 });

  // Rotation 3D de la tablette (perspective) façon Shopify Editions Spring 2026 POS :
  // - Au repos : tablette légèrement inclinée vers l'arrière (~7.5°)
  // - Souris vers le haut (sy < 0) : s'incline/pivote davantage vers l'arrière pour faire face au curseur (~13°)
  // - Souris vers le bas (sy > 0) : s'incline vers l'avant (~2°)
  const devRotX = useTransform(sy, [-0.5, 0.5], [13, 2]);

  // - Souris vers la gauche (sx < 0) : pivote vers la gauche (-9°)
  // - Souris vers la droite (sx > 0) : pivote vers la droite (+9°)
  const devRotY = useTransform(sx, [-0.5, 0.5], [-9, 9]);

  // Roulis Z léger pour le réalisme physique
  const devRotZ = useTransform(sx, [-0.5, 0.5], [-1.2, 1.2]);

  // Micro-translation parallaxe X / Y
  const devX = useTransform(sx, [-0.5, 0.5], [-14, 14]);
  const devY = useTransform(sy, [-0.5, 0.5], [-10, 10]);

  // Déplacement opposé du halo studio pour une sensation de profondeur optique
  const glowX = useTransform(sx, [-0.5, 0.5], [26, -26]);
  const glowY = useTransform(sy, [-0.5, 0.5], [18, -18]);

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reduceMotion || e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };
  const onPointerLeave = () => {
    // Retour doux à la position initiale de repos
    mx.set(0);
    my.set(0);
  };

  const deviceActive = !reduceMotion && !coarse;
  const whatsappHref = `https://wa.me/${digits(info.whatsappNumber)}?text=${encodeURIComponent(
    "Bonjour PIXIATECH, je souhaite échanger sur un projet d'affichage / écran LED.",
  )}`;
  // Valeurs du back-office, avec repli sur le contenu de page si l'API
  // `contact/info` est momentanément injoignable.
  const displayAddress = publicInfo.fullAddress || info.addressValue;
  const directionsHref = (publicInfo.googleMapsUrl ? extractUrl(publicInfo.googleMapsUrl) : null) || mapsUrl(displayAddress);
  const responseBadge = publicInfo.responseTimeCommitment || '';

  return (
    <section
      className="theme-dark ct-retail-section"
      style={{
        ...TONE_DARK,
        position: 'relative',
        zIndex: 2,
        background: 'var(--black, #080808)',
        overflow: 'hidden',
        padding: 'clamp(64px, 8vh, 110px) 0 clamp(80px, 10vh, 130px)',
        // Alias locaux : comme le Hero, les halos Aurora suivent la couleur
        // du panneau THÈME du CMS, sans toucher au reste du fond.
        '--ct-aurora-accent': 'var(--accent, var(--ui-accent, #C3F910))',
        '--ct-aurora-rgb': 'var(--accent-rgb, var(--ui-accent-rgb, 195, 249, 16))',
      } as React.CSSProperties}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {/* Fond Aurora conservé : seuls les halos mauves suivent désormais le thème. */}
      <div className="ct-retail-aurora" aria-hidden="true">
        <AuroraBackground className="!w-full !h-full" />
      </div>

      <div className="wrap">
        {/* En-tête façon Shopify : Titre showroom & consultation */}
        {visibility.contactInfoCard && (
          <header className="ct-retail-head" data-reveal="true">
            <div className="ct-retail-head-title">
              <div style={eyebrowDark}>{info.hqBadge}</div>
              <h2 className="display" style={{ margin: 0, color: DARK_TEXT, fontSize: 'clamp(30px, 3.4vw, 48px)', maxWidth: 720 }}>
                {info.hqTitle}
              </h2>
            </div>
            <div className="ct-retail-head-side">
              <p style={{ margin: 0, color: DARK_BODY, fontSize: 16, lineHeight: 1.62 }}>{info.hqDesc}</p>
            </div>
          </header>
        )}

        {/* Scène centrale : Grande tablette 3D widescreen flottante */}
        <div
          className="ct-stage"
          id="contact-form"
          data-reveal="true"
          style={{
            scrollMarginTop: 'calc(var(--nav-h) + 32px)',
          }}
        >
          <motion.div
            className="ct-device-glow"
            aria-hidden="true"
            style={deviceActive ? { x: glowX, y: glowY } : undefined}
          />
          <motion.div
            className="ct-device-3d"
            style={{
              transformStyle: 'preserve-3d',
              ...(deviceActive ? { rotateX: devRotX, rotateY: devRotY, rotateZ: devRotZ, x: devX, y: devY } : {}),
            }}
          >
            <div className="ct-device-frame">
              {/* Boutons physiques sur les tranches */}
              <span className="ct-dev-vol ct-dev-vol-1" aria-hidden="true" />
              <span className="ct-dev-vol ct-dev-vol-2" aria-hidden="true" />
              <span className="ct-dev-power" aria-hidden="true" />

              {/* Châssis métallique 3D */}
              <div className="ct-device">
                {/* Caméra frontale & capteur au centre du bord supérieur */}
                <span className="ct-dev-cam" aria-hidden="true" />
                <span className="ct-dev-sensor" aria-hidden="true" />

                {/* Écran avec reflet de verre */}
                <div className="ct-device-screen">
                  {/* Barre de status OS façon POS */}
                  <div className="ct-os-bar" aria-hidden="true">
                    <div className="ct-os-bar-left">
                      <span className="ct-os-dot" />
                      <span>PIXIATECH POS</span>
                    </div>
                    <div className="ct-os-bar-right">
                      <OsTime />
                      <div className="ct-os-signal">
                        <span /><span /><span /><span />
                      </div>
                      <div className="ct-os-battery">
                        <div className="ct-os-battery-icon">
                          <div className="ct-os-battery-fill" />
                        </div>
                        72%
                      </div>
                    </div>
                  </div>
                  {/* App bar */}
                  <div className="ct-tablet-bar">
                    <div className="ct-tablet-bar-left">
                      <span className="ct-status-dot" aria-hidden="true" />
                      <span style={{ color: 'rgba(255,255,255,.72)' }}>
                        {lang === 'FR' ? 'Formulaire de contact' : 'Contact form'}
                      </span>
                    </div>
                    <span className="ct-tablet-badge">
                      {responseBadge || (lang === 'FR' ? 'Réponse sous 2h' : 'Reply within 2h')}
                    </span>
                  </div>
                  {/* Formulaire scrollable à l'intérieur de la tablette */}
                  <div className="ct-screen-scroll">
                    <div className="ct-form-shell" style={TONE_DARK}>
                      <ContactFormCard form={form} visibility={visibility} lang={lang} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Ombre de contact au sol */}
              <div className="ct-floor-shadow" aria-hidden="true" />
            </div>
          </motion.div>
        </div>

        {/* Console de coordonnées réelles sous la tablette */}
        {visibility.contactInfoCard && (
          <div className="ct-coords-console" data-reveal-group="true">
            {visibility.infoCompanyRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{lang === 'FR' ? 'Entreprise' : 'Company'}</span>
                <span className="ct-coord-value">{publicInfo.companyName || DEFAULT_CONTACT_INFO.companyName}</span>
                {(publicInfo.tagline || DEFAULT_CONTACT_INFO.tagline) && (
                  <span className="ct-coord-sub">{publicInfo.tagline || DEFAULT_CONTACT_INFO.tagline}</span>
                )}
              </div>
            )}
            {visibility.infoAddressRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{info.addressLabel}</span>
                <span className="ct-coord-value">
                  <span data-contact-key="contact.info.addressValue">{displayAddress}</span>{' '}
                  <a
                    href={directionsHref}
                    target="_blank"
                    rel="noreferrer"
                    className="ct-link"
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    {lang === 'FR' ? 'Itinéraire →' : 'Directions →'}
                  </a>
                </span>
              </div>
            )}
            {visibility.infoPhonesRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{info.phonesLabel}</span>
                <span className="ct-coord-value">
                  <a
                    href={`tel:${digits(info.phone1)}`}
                    className="ct-link"
                    data-contact-key="contact.info.phone1"
                  >
                    {info.phone1}
                  </a>
                  {info.phone2 && (
                    <>
                      {' · '}
                      <a
                        href={`tel:${digits(info.phone2)}`}
                        className="ct-link"
                        data-contact-key="contact.info.phone2"
                      >
                        {info.phone2}
                      </a>
                    </>
                  )}
                </span>
              </div>
            )}
            {visibility.infoEmailRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{info.emailLabel}</span>
                <span className="ct-coord-value">
                  <a
                    href={`mailto:${info.emailValue}`}
                    className="ct-link"
                    data-contact-key="contact.info.emailValue"
                  >
                    {info.emailValue}
                  </a>
                </span>
              </div>
            )}
            {visibility.infoSupportEmailRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{lang === 'FR' ? 'Assistance' : 'Support'}</span>
                <span className="ct-coord-value">
                  <a href={`mailto:${publicInfo.supportEmail || DEFAULT_CONTACT_INFO.supportEmail}`} className="ct-link">
                    {publicInfo.supportEmail || DEFAULT_CONTACT_INFO.supportEmail}
                  </a>
                </span>
              </div>
            )}
            {visibility.infoWhatsappRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{info.whatsappLabel}</span>
                <span className="ct-coord-value">
                  <a href={whatsappHref} target="_blank" rel="noreferrer" className="ct-link">
                    {info.whatsappNumber}
                  </a>
                  <span className="ct-coord-sub">{info.whatsappSubtext}</span>
                </span>
              </div>
            )}
            {visibility.infoWorkingHoursRow && (
              <div className="ct-coord-card" data-reveal="true">
                <span className="ct-coord-label">{info.hoursLabel.replace(':', '')}</span>
                <span className="ct-coord-value">{info.hoursValue}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* ──────────────────────────────  FAQ  ────────────────────────────── */

function FaqList({ faq }: { faq: PageContentConfig['faq'] }) {
  const { isEditing } = useCms();
  const items = useMemo(() => (faq.items ?? []).filter((i) => i.visible), [faq.items]);
  // `undefined` = l'utilisateur n'a encore rien choisi : on affiche alors le
  // premier item, y compris quand le contenu CMS arrive après le premier rendu.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const open = picked === undefined ? items[0]?.id ?? null : picked;
  const toggle = (id: string) => setPicked(open === id ? null : id);

  if (!items.length) return null;

  return (
    <div data-reveal-group="true" style={{ borderTop: `1px solid ${DARK_LINE_2}` }}>
      {items.map((item) => {
        const expanded = open === item.id;
        return (
          <div key={item.id} data-reveal="true" style={{ borderBottom: `1px solid ${DARK_LINE_2}` }}>
            <button
              type="button"
              className="ct-faq-btn"
              aria-expanded={expanded}
              aria-controls={`ct-faq-panel-${item.id}`}
              onClick={() => toggle(item.id)}
            >
              <span>
                <span
                  data-contact-key={`contact.faq.${item.id}.category`}
                  style={{
                    display: 'block',
                    fontFamily: 'var(--font)',
                    fontSize: 10.5,
                    letterSpacing: '.18em',
                    textTransform: 'uppercase',
                    fontWeight: 700,
                    color: DARK_MUTED,
                    marginBottom: 10,
                  }}
                >
                  {item.category || (isEditing ? 'CATÉGORIE' : '')}
                </span>
                <span
                  className="ct-faq-q"
                  data-contact-key={`contact.faq.${item.id}.question`}
                  style={{
                    display: 'inline-block',
                    minWidth: isEditing ? 120 : undefined,
                    minHeight: isEditing ? '1.2em' : undefined,
                  }}
                >
                  {item.question || (isEditing ? 'Cliquez pour saisir le titre / la question…' : '')}
                </span>
              </span>
              <span className="ct-faq-plus" aria-hidden="true">
                +
              </span>
            </button>
            {expanded && (
              <div id={`ct-faq-panel-${item.id}`} style={{ padding: '0 0 28px', maxWidth: 760 }}>
                {item.subtitle && (
                  <p
                    data-contact-key={`contact.faq.${item.id}.subtitle`}
                    style={{
                      margin: '0 0 14px',
                      fontSize: 13,
                      fontWeight: 700,
                      letterSpacing: '.06em',
                      textTransform: 'uppercase',
                      color: 'var(--accent, var(--ui-accent))',
                    }}
                  >
                    {item.subtitle}
                  </p>
                )}
                <div
                  data-contact-key={`contact.faq.${item.id}.answer`}
                  style={{ color: DARK_BODY, fontSize: 15.5, lineHeight: 1.65 }}
                >
                  {item.answer}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ──────────────────────────────  Sections  ────────────────────────────── */

export function ContactSections({
  lang,
  initialContent,
  initialInfo,
}: {
  lang: Language;
  initialContent?: PageContentConfig;
  initialInfo?: ContactInfo;
}) {
  // Le contenu Firestore est fourni par le rendu serveur : aucun texte par
  // défaut n'est affiché avant lui (plus de bascule « visuel » → valeur CMS).
  const [content, setContent] = useState<PageContentConfig>(
    () => initialContent ?? DEFAULT_PAGE_CONTENT
  );
  // Coordonnées canoniques. Le contenu de page ne porte QUE la mise en forme
  // (libellés, titres) : les valeurs affichées viennent d'ici, et d'ici
  // seulement. C'est ce qui empêche l'adresse ou le téléphone de diverger
  // entre le module Contact et l'éditeur de page.
  // Amorçage serveur : les coordonnées rendues au SSR sont déjà celles de
  // l'API info (même lecture) — pas de bascule adresse/téléphone après montage.
  const [contactInfo, setContactInfo] = useState<ContactInfo>(() => initialInfo ?? DEFAULT_CONTACT_INFO);

  useEffect(() => {
    let alive = true;

    // Contenu de page : plus de lecture au montage. Il vient du serveur ; on
    // ne le relit que lorsqu'une sauvegarde CMS le modifie réellement.
    const loadContent = () => {
      fetch('/api/site-web/contact/page-content', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          const incoming = body?.data as PageContentConfig | undefined;
          if (!alive || !body?.success || !incoming) return;
          setContent((prev) => ({
            ...prev,
            ...incoming,
            visibility: { ...prev.visibility, ...incoming.visibility },
            hero: { ...prev.hero, ...incoming.hero },
            info: { ...prev.info, ...incoming.info },
            form: { ...prev.form, ...incoming.form },
            faq: { ...prev.faq, ...incoming.faq },
          }));
        })
        .catch(() => {
          /* Le contenu déjà rendu par le serveur reste affiché. */
        });
    };

    // Coordonnées canoniques : comportement de chargement inchangé.
    const loadInfo = () => {
      fetch('/api/site-web/contact/info')
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          const info = body?.data as ContactInfo | undefined;
          if (!alive || !body?.success || !info) return;
          setContactInfo(info);
        })
        .catch(() => {
          /* Aucune coordonnée ne disparaît : le repli reste affiché. */
        });
    };

    // Lire le contenu dès le montage pour s'assurer d'avoir la version fraîche Firestore
    loadContent();
    loadInfo();
    // Après une sauvegarde de l'éditeur visuel (Contact), on relit Firestore
    // pour afficher la nouvelle valeur : FR et EN partagent la même source.
    const onContentSaved = () => {
      loadContent();
      loadInfo();
    };
    window.addEventListener(CONTACT_REFRESH_EVENT, onContentSaved);
    return () => {
      alive = false;
      window.removeEventListener(CONTACT_REFRESH_EVENT, onContentSaved);
    };
  }, []);

  const { hero, info: contentInfo, form, faq, visibility } = content;

  // Les VALEURS viennent de `contactInfo` (source unique) ; `contentInfo` ne
  // fournit que les libellés et sert de repli si `contactInfo` est injoignable.
  const info: PageContentConfig['info'] = {
    ...contentInfo,
    addressValue: contactInfo?.address || contentInfo.addressValue,
    phone1: contactInfo?.phone1 || contentInfo.phone1,
    phone2: contactInfo?.phone2 || contentInfo.phone2,
    emailValue: contactInfo?.primaryEmail || contentInfo.emailValue,
    whatsappNumber: contactInfo?.whatsappNumber || contentInfo.whatsappNumber,
    hoursValue: contactInfo?.workingHours || contentInfo.hoursValue,
  };

  // Coordonnées publiées par le back-office « Coordonnées publiques ». Elles sont
  // lues ici, jamais recopiées dans le contenu de page : une seule source.
  const publicInfo: ContactPublicInfo = {
    companyName: contactInfo?.companyName ?? '',
    tagline: contactInfo?.tagline ?? '',
    supportEmail: contactInfo?.supportEmail ?? '',
    responseTimeCommitment: contactInfo?.responseTimeCommitment ?? '',
    googleMapsUrl: contactInfo?.googleMapsUrl ?? '',
    fullAddress: composeAddress(
      info.addressValue,
      contactInfo?.postalCode,
      contactInfo?.city,
      contactInfo?.country
    ),
  };
  const scrollToForm = () =>
    document.getElementById('contact-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Clés CMS explicites : sans elles, les trois derniers textes du Hero
  // n'étaient pas éditables en mode édition (contrairement au reste).
  const stats = [
    { key: 'stat1Text', text: hero.stat1Text },
    { key: 'stat2Text', text: hero.stat2Text },
    { key: 'stat3Text', text: hero.stat3Text },
  ].filter((stat) => Boolean(stat.text));

  const { currentPageData } = useCms();
  const configuredOrder = currentPageData?.sectionOrder;
  const activeOrder = useMemo(() => {
    if (configuredOrder && Array.isArray(configuredOrder) && configuredOrder.length > 0) {
      const validConfigured = configuredOrder.filter((k) => DEFAULT_CONTACT_SECTION_ORDER.includes(k));
      const missing = DEFAULT_CONTACT_SECTION_ORDER.filter((k) => !validConfigured.includes(k));
      return [...validConfigured, ...missing];
    }
    return DEFAULT_CONTACT_SECTION_ORDER;
  }, [configuredOrder]);

  const contactSectionsMap: Record<string, { label: string; render: () => React.ReactNode } | null> = {
    'contact-hero': {
      label: lang === 'FR' ? 'Hero Contact (Introduction)' : 'Contact Hero (Introduction)',
      render: () => (
        <div className="ct-zoom-pin" style={{ position: 'relative' }}>
          <section
            id="contact"
            className="theme-dark ct-mesh ct-mesh-1 ct-zoom-hero"
            style={{
              ...TONE_DARK,
              ...meshVars(0),
              // Alias locaux : tout le Hero (y compris le canvas) suit la
              // couleur choisie dans le panneau THÈME du CMS.
              '--ct-hero-accent': 'var(--accent, var(--ui-accent, #C3F910))',
              '--ct-hero-hover': 'var(--accent-hover, var(--ui-accent-hover, #b0e20e))',
              '--ct-hero-active': 'var(--accent-active, var(--ui-accent-active, #9acc0c))',
              '--ct-hero-rgb': 'var(--accent-rgb, var(--ui-accent-rgb, 195, 249, 16))',
            } as React.CSSProperties}
          >
            <div className="ct-zoom-scale">
              <div className="ct-zoom-bg" aria-hidden="true" />
              <div className="wrap" style={{ position: 'relative', zIndex: 1 }}>
                {visibility.heroBadge && (
                  <div className="ct-hero-eyebrow" data-reveal="true">
                    {lang === 'FR' ? 'PIXIATECH / CONTACT' : 'PIXIATECH / CONTACT'}
                  </div>
                )}
                {visibility.heroTitle && (
                  <h1 className="display ct-hero-title" data-reveal="true">
                    <span className="ct-hero-title-main" data-contact-key="contact.hero.titleLine1">
                      {hero.titleLine1}
                    </span>
                    {hero.titleHighlight && (
                      <>
                        <br />
                        <span className="ct-hero-title-accent" data-contact-key="contact.hero.titleHighlight">
                          {hero.titleHighlight}
                        </span>
                      </>
                    )}
                  </h1>
                )}
                {visibility.heroSubtitle && (
                  <p className="lede ct-hero-lede" data-reveal="true">
                    <span data-contact-key="contact.hero.subtitle">{hero.subtitle}</span>
                  </p>
                )}

                {visibility.heroStatsPills && stats.length > 0 && (
                  <div className="ct-hero-stats" data-reveal="true">
                    {stats.map((stat) => (
                      <span className="ct-hero-stat" key={stat.key}>
                        <span className="ct-hero-stat-mark" aria-hidden="true" />
                        <span data-contact-key={`contact.hero.${stat.key}`}>{stat.text}</span>
                      </span>
                    ))}
                  </div>
                )}

                {visibility.heroCtaButton && (
                  <div className="ct-hero-actions" data-reveal="true">
                    <ActionButton onClick={scrollToForm}>
                      <span data-contact-key="contact.hero.ctaButtonText">{hero.ctaButtonText}</span>
                      <span aria-hidden="true">↓</span>
                    </ActionButton>
                  </div>
                )}
              </div>
              {/* Décor uniquement, ajouté APRÈS .wrap : le contenu et ses clés CMS
                  restent inchangés ; tout est aria-hidden et pointer-events:none. */}
              <ContactStarfield />
              <div className="ct-hero-glow" aria-hidden="true" />
              <div className="ct-hero-grid" aria-hidden="true" />
              <div className="ct-starfield-hush" aria-hidden="true" />
              <div className="ct-hero-crosshair" aria-hidden="true" />
              <div className="ct-hero-fade" aria-hidden="true" />
            </div>
          </section>
        </div>
      ),
    },
    info: {
      label: lang === 'FR' ? 'Coordonnées & Formulaire' : 'Contact Details & Form',
      render: () => (
        <RetailContact info={info} publicInfo={publicInfo} form={form} visibility={visibility} lang={lang} />
      ),
    },
    faq: visibility.faqSection
      ? {
          label: lang === 'FR' ? 'Questions Fréquentes (FAQ)' : 'Frequently Asked Questions (FAQ)',
          render: () => (
            <section
              id="faq"
              className="theme-dark"
              style={{
                ...TONE_DARK,
                background: 'var(--black, #080808)',
                borderTop: '1px solid var(--dark-line-2, #161615)',
                padding: 'clamp(72px, 9vh, 120px) 0',
              }}
            >
              <div className="wrap">
                <div style={eyebrowDark} data-reveal="true">{faq.badge}</div>
                <h2 className="display" data-reveal="true" style={{ margin: 0, color: DARK_TEXT, maxWidth: 780 }}>
                  {faq.title}
                </h2>
                <p
                  data-reveal="true"
                  style={{ margin: '24px 0 52px', maxWidth: 620, color: DARK_BODY, fontSize: 16.5, lineHeight: 1.62 }}
                >
                  {faq.subtitle}
                </p>
                <FaqList faq={faq} />
              </div>
            </section>
          ),
        }
      : null,
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CONTACT_CSS }} />
      <SectionDragDropProvider allSectionKeys={activeOrder}>
        {activeOrder.map((key) => {
          const sec = contactSectionsMap[key];
          if (!sec) return null;
          return (
            <EditableWrapper key={key} sectionKey={key} sectionLabel={sec.label}>
              {sec.render()}
            </EditableWrapper>
          );
        })}
      </SectionDragDropProvider>
    </>
  );
}
