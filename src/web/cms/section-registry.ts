'use client';

/**
 * Registre des sections CMS rendues + suivi de l'élément sélectionné.
 *
 * 1. Clé de section
 * -----------------
 * Le problème résolu : la clé de section ne doit JAMAIS être devinée à partir
 * du DOM (`closest('section[id], div[id]')`). Un `id` de layout comme `top` ou
 * `pixia-web` n'est pas une clé de contenu et finissait par créer des sections
 * parasites (`pages.home.sections["top"]`).
 *
 * `EditableWrapper` connaît déjà la vraie clé sémantique (`sectionKey`) et
 * l'enregistre ici avec son nœud DOM. `VisualInPlaceEditor` retrouve la clé par
 * appartenance d'ancêtre — donc par une donnée transmise explicitement par le
 * parent, et non par une heuristique.
 *
 * Un bloc qui ne peut pas être enveloppé (en-tête, pied de page, ou page dont
 * l'intégration arrive plus tard) peut s'optiner explicitement avec
 * `data-cms-section="hero"`. C'est une clé réelle, saisie par le développeur :
 * ce n'est toujours pas une devinette.
 *
 * 2. Élément sélectionné
 * ----------------------
 * La barre contextuelle d'`EditableWrapper` doit piloter l'élément sur lequel
 * l'admin vient de cliquer. Les poignées DOM ne sont pas des données CMS : on
 * les garde donc dans ce module (même pattern que le registre) plutôt que dans
 * le contexte CMS.
 */

type SectionEntry = {
  node: HTMLElement;
  sectionKey: string;
  label?: string;
  cmsPageId?: string;
};

const entries: SectionEntry[] = [];
const sectionListeners = new Set<() => void>();

function notifySections(): void {
  sectionListeners.forEach((l) => l());
}

/** S'abonner aux montages/démontages de sections (pour l'observateur de scroll). */
export function subscribeSections(listener: () => void): () => void {
  sectionListeners.add(listener);
  return () => {
    sectionListeners.delete(listener);
  };
}

/**
 * Libellé éditorial déclaré par la section (`EditableWrapper`), sinon `null`.
 */
export function getSectionLabel(sectionKey: string): string | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].sectionKey === sectionKey) return entries[i].label ?? null;
  }
  return null;
}

export function registerSection(
  node: HTMLElement,
  sectionKey: string,
  label?: string,
  cmsPageId?: string
): () => void {
  const entry: SectionEntry = { node, sectionKey, label, cmsPageId };
  entries.push(entry);
  notifySections();
  return () => {
    const idx = entries.indexOf(entry);
    if (idx >= 0) entries.splice(idx, 1);
    notifySections();
  };
}

/** Liste des sections CMS actuellement montées. */
export function getRegisteredSections(): { node: HTMLElement; sectionKey: string; label?: string; cmsPageId?: string }[] {
  return entries.filter((e) => e.node.isConnected);
}

/**
 * Remonte l'arbre depuis `node` et renvoie la clé de la section CMS englobante
 * la plus proche. Deux sources, jamais de devinette :
 *  - un nœud enregistré par `EditableWrapper` ;
 *  - l'attribut opt-in `data-cms-section` portant une clé réelle.
 */
export function findSectionKey(node: EventTarget | null): string | null {
  let current: HTMLElement | null =
    node instanceof Node
      ? (node as HTMLElement)
      : node && 'parentElement' in node
      ? (node as HTMLElement)
      : null;

  const startNode = current;

  while (current) {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].node === current) return entries[i].sectionKey;
    }
    const explicit = current.getAttribute?.('data-cms-section');
    if (explicit) return explicit;
    if (current.tagName === 'HEADER' || current.id === 'site-header') return 'header';
    if (current.tagName === 'FOOTER' || current.id === 'site-footer') return 'footer';
    current = current.parentElement || null;
  }

  // Fallback universel : si l'élément se trouve dans le conteneur du site PixiaTech
  if (startNode && (startNode.closest('#pixia-web') || startNode.closest('main') || startNode.closest('.xer-site'))) {
    return 'main';
  }

  return null;
}

/** Nœud racine enregistré pour une clé de section donnée. */
export function getSectionNode(sectionKey: string): HTMLElement | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].sectionKey === sectionKey) return entries[i].node;
  }
  return null;
}

/**
 * Attribut optionnel qui isole la DESTINATION d'un élément de son style visuel.
 *
 * Le Hero réutilise le même nœud DOM pour les 3 slides : le style reste sur
 * `primaryCta` / `secondaryCta`, mais chaque slide doit écrire son URL dans sa
 * propre clé (`slider1.primaryCta`, `slider2.primaryCta`, ...). Sans cet
 * attribut, `resolveElementKey` continue à renvoyer la clé de style historique.
 */
export const CMS_LINK_KEY_ATTRIBUTE = 'data-cms-link-key';

export function getElementLinkKey(el: HTMLElement | null | undefined): string | null {
  return el?.getAttribute?.(CMS_LINK_KEY_ATTRIBUTE) || null;
}

/**
 * Clé stable d'un élément à l'intérieur de sa section.
 *
 * On privilégie les clés déjà portées par les sections (`data-element-key`,
 * `data-text-key`, `data-image-key`, `data-media-key`). Sinon on reconstruit un
 * chemin DOM déterministe (`H2:1/DIV:2/P:1`) : il est identique avant et après un
 * refresh tant que la structure de la section ne change pas — ce qui est
 * exactement le cas d'un simple rechargement de page.
 */
export function resolveElementKey(el: HTMLElement, sectionRoot: HTMLElement | null): string {
  const explicit =
    el.getAttribute('data-element-key') ||
    el.getAttribute('data-text-key') ||
    el.getAttribute('data-image-key') ||
    el.getAttribute('data-media-key');
  if (explicit) return explicit;

  const parts: string[] = [];
  let cur: HTMLElement | null = el;

  while (cur && cur !== sectionRoot && parts.length < 12) {
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent) break;
    const tag = cur.tagName.toLowerCase();
    let index = 0;
    for (const child of Array.from(parent.children)) {
      if (child.hasAttribute('data-cms-clone-key')) continue;
      if (child.tagName === cur.tagName) {
        index += 1;
        if (child === cur) break;
      }
    }
    parts.unshift(`${tag}:${index}`);
    cur = parent;
  }

  return parts.join('/') || el.tagName.toLowerCase();
}

// ── Détection centralisée des cibles texte éditables ─────────────────────────

/**
 * Cadres d'administration à exclure de toute sélection (barre admin, modales,
 * anciens panneaux). Un seul endroit de vérité, réutilisé par l'éditeur.
 */
export const CMS_UI_CLOSEST_SELECTOR =
  '#admin-top-bar, #image-edit-modal, #backend-export-modal, [data-cms-ui], [data-cms-ignore]';

/** Balises qui ne portent jamais un texte éditable. */
const NON_TEXT_TAGS = new Set([
  'IMG',
  'VIDEO',
  'CANVAS',
  'SVG',
  'SCRIPT',
  'STYLE',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
]);

/** L'élément appartient-il à l'interface d'administration ? (Supporte HTMLElement et SVGElement) */
export function isInsideCmsUi(el: Element | null | undefined): boolean {
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(CMS_UI_CLOSEST_SELECTOR));
}

/** Média dont le clic doit ouvrir le mécanisme d'image (jamais un texte). */
export function isMediaElement(el: HTMLElement): boolean {
  return el.tagName === 'IMG' || el.tagName === 'VIDEO';
}

/**
 * Cadre extérieur (viewport) d'un média.
 *
 * On remonte depuis l'image vers la racine de section et on s'arrête au premier
 * ancêtre qui CLIPPE son contenu (`overflow: hidden` ou `clip`) : c'est la fenêtre de
 * visualisation. À défaut, on retient le premier ancêtre positionné, qui joue
 * le même rôle de repère. On ne franchit jamais la section ni l'UI d'admin.
 *
 * Aucun wrapper n'est créé : le nœud existe déjà dans le composant React, donc
 * la sélection reste stable après re-render (contrairement à un div injecté).
 */
export function findMediaViewport(el: HTMLElement, sectionRoot?: HTMLElement | null): HTMLElement | null {
  if (typeof window === 'undefined') return null;
  let cur: HTMLElement | null = el.parentElement;
  let positioned: HTMLElement | null = null;

  while (cur && cur !== sectionRoot && cur !== document.body) {
    if (isInsideCmsUi(cur)) return positioned;
    let cs: CSSStyleDeclaration;
    try {
      cs = window.getComputedStyle(cur);
    } catch {
      break;
    }
    if (
      cs.overflowX === 'hidden' || cs.overflowY === 'hidden' ||
      cs.overflowX === 'clip' || cs.overflowY === 'clip'
    ) {
      // Les sections enveloppent souvent l'image dans un calque
      // `position:absolute; inset:0` : il suit la taille du parent et ne clippe
      // donc rien de visible. Le "cadre" que l'administrateur veut redimensionner
      // est le conteneur suivant, celui qui porte la hauteur visible.
      const isStretchWrapper =
        cs.position === 'absolute' &&
        cs.top === '0px' && cs.right === '0px' &&
        cs.bottom === '0px' && cs.left === '0px';
      if (!isStretchWrapper) return cur;
    }
    if (
      !positioned &&
      cur.tagName !== 'SECTION' &&
      (cs.position === 'relative' || cs.position === 'absolute')
    ) {
      positioned = cur;
    }
    cur = cur.parentElement;
  }

  return positioned;
}

/**
 * Inverse de `findMediaViewport` : média dont le conteneur donné est le cadre.
 * Utilisé quand le clic porte sur la zone VIDE du viewport (pas sur l'image).
 */
export function findViewportMedia(container: HTMLElement, sectionRoot?: HTMLElement | null): HTMLElement | null {
  const media = Array.from(container.querySelectorAll('img, video')) as HTMLElement[];
  for (const el of media) {
    if (isInsideCmsUi(el)) continue;
    if (findMediaViewport(el, sectionRoot) === container) return el;
  }
  return null;
}

/**
 * Décoratif / technique : jamais éditable (icônes SVG, contenus cachés aux
 * lecteurs d'écran, balises non textuelles). L'utilisateur a demandé d'exclure
 * les libellés SVG/canvas du périmètre CMS.
 */
export function isDecorativeOrTechnical(el: HTMLElement): boolean {
  if (NON_TEXT_TAGS.has(el.tagName)) return true;
  if (el.closest('svg')) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  return false;
}

/** Possède au moins un nœud texte direct non vide. */
function hasDirectVisibleText(el: HTMLElement): boolean {
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && (node.textContent || '').trim().length > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Élément « feuille de texte » éditable directement : porteur de texte direct,
 * sans autre enfant élément que des sauts de ligne. Ainsi écrire `textContent`
 * ne détruit jamais de <span>/<a> (aucun conflit avec la réconciliation React),
 * tout en autorisant les titres sur deux lignes.
 */
export function isSimpleTextElement(el: HTMLElement): boolean {
  if (isDecorativeOrTechnical(el)) return false;
  // Un `<br>` (ou `<wbr>`) n'est qu'un saut de ligne, pas du balisage de
  // mise en forme : un titre tel que « Donnons vie à <br>votre affichage. »
  // reste une feuille de texte éditable. Sans cette exception, le clic
  // sélectionnait tout au plus la section et le titre restait figé.
  for (const child of Array.from(el.children)) {
    if (child.tagName !== 'BR' && child.tagName !== 'WBR') return false;
  }
  return hasDirectVisibleText(el);
}

/**
 * Remonte jusqu'au plus proche ancêtre portant une clé CMS explicite
 * (`data-text-key`, `data-editable` ou `data-contact-key`). Ces clés indiquent
 * une destination d'écriture canonique (champ structuré / Contact), prioritaire
 * sur la détection structurelle.
 */
export function closestExplicitKeyElement(
  el: HTMLElement,
  root: HTMLElement | null
): HTMLElement | null {
  let cur: HTMLElement | null = el;
  while (cur && cur !== root) {
    if (
      cur.hasAttribute('data-text-key') ||
      cur.hasAttribute('data-element-key') ||
      cur.hasAttribute('data-editable') ||
      cur.hasAttribute('data-contact-key')
    ) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

/** Parcourt les éléments d'une section et fournit la clé stable de chacun. */
export function forEachElementInSection(
  sectionRoot: HTMLElement,
  cb: (el: HTMLElement, key: string) => void
): void {
  const walk = (el: HTMLElement, depth: number) => {
    if (depth > 14) return;
    for (const child of Array.from(el.children)) {
      const node = child as HTMLElement;
      if (node.getAttribute('data-cms-ui') || node.hasAttribute('data-cms-ignore')) continue;
      cb(node, resolveElementKey(node, sectionRoot));
      walk(node, depth + 1);
    }
  };
  walk(sectionRoot, 0);
}

// ── Élément sélectionné ──────────────────────────────────────────────────────

export type SelectedElement = {
  el: HTMLElement;
  clickableEl?: HTMLElement | null;
  sectionKey: string;
  elementKey: string;
  clickableElementKey?: string;
  /** Clé de destination figée à la sélection (Hero : bouton du slide courant). */
  linkKey?: string | null;
  clickableLinkKey?: string | null;
  kind: 'text' | 'media' | 'button' | 'link';
  /**
   * Niveau de sélection d'un média.
   * - 'element' : l'image elle-même (contour orange, poignées qui modifient l'image).
   * - 'viewport' : le cadre extérieur qui la contient (contour cyan, poignées qui
   *   modifient uniquement la fenêtre de visualisation).
   * Par défaut 'element' : tout le comportement historique reste inchangé.
   */
  level?: 'viewport' | 'element';
  viewportEl?: HTMLElement | null;
  imageEl?: HTMLElement | null;
};

let selectedElement: SelectedElement | null = null;
const listeners = new Set<() => void>();

export function getSelectedElement(): SelectedElement | null {
  return selectedElement;
}

export function setSelectedElement(next: SelectedElement | null): void {
  // Le Hero conserve le MÊME nœud `<a>` quand on change de slide. Sans cette
  // comparaison, cliquer le bouton du slide 2 après celui du slide 1 ne
  // notifiait pas la toolbar : elle continuait à afficher l'URL du slide 1.
  const contextKey = (entry: SelectedElement | null, clickable: boolean): string => {
    if (!entry) return '';
    const el = clickable ? entry.clickableEl : entry.el;
    const stored = clickable ? entry.clickableLinkKey : entry.linkKey;
    return (
      stored ||
      getElementLinkKey(el) ||
      el?.getAttribute?.('data-slide-field') ||
      ''
    );
  };

  const same =
    (selectedElement === null && next === null) ||
    (selectedElement !== null &&
      next !== null &&
      selectedElement.el === next.el &&
      selectedElement.elementKey === next.elementKey &&
      selectedElement.level === next.level &&
      contextKey(selectedElement, false) === contextKey(next, false) &&
      contextKey(selectedElement, true) === contextKey(next, true));
  if (same) return;
  selectedElement = next;
  listeners.forEach((l) => l());
}

export function subscribeSelectedElement(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
