import type { CmsFieldTranslation, CmsI18nStore, CmsTranslationStatus } from './cms-types';

export interface CmsLanguageConfig {
  code: string;
  label: string;
  flag: string;
  isSource?: boolean;
  dir?: 'ltr' | 'rtl';
}

export const CMS_LANGUAGES: CmsLanguageConfig[] = [
  { code: 'fr', label: 'Français', flag: '🇫🇷', isSource: true, dir: 'ltr' },
  { code: 'en', label: 'English', flag: '🇬🇧', dir: 'ltr' },
  { code: 'ar', label: 'العربية', flag: '🇸🇦', dir: 'rtl' },
  { code: 'es', label: 'Español', flag: '🇪🇸', dir: 'ltr' },
  { code: 'zh', label: '中文', flag: '🇨🇳', dir: 'ltr' },
  { code: 'de', label: 'Deutsch', flag: '🇩🇪', dir: 'ltr' },
];

export const CMS_SOURCE_LANG = 'fr';

/** Langue par défaut de l'éditeur CMS (source FR utilisée comme référence). */
export const CMS_DEFAULT_LANG = CMS_SOURCE_LANG;

/**
 * Normalise les codes de langue (ex: 'FR' -> 'fr', 'en-US' -> 'en', 'zh-CN' -> 'zh').
 */
export function normalizeLang(lang?: string): string {
  if (!lang) return CMS_SOURCE_LANG;
  const l = lang.toLowerCase().trim();
  if (l.startsWith('fr')) return 'fr';
  if (l.startsWith('en')) return 'en';
  if (l.startsWith('ar')) return 'ar';
  if (l.startsWith('es')) return 'es';
  if (l.startsWith('zh')) return 'zh';
  if (l.startsWith('de')) return 'de';
  return l;
}

/**
 * Récupère l'objet de traduction complet d'un champ pour une langue donnée.
 */
/**
 * Lit un texte depuis le surcadrage éditorial `_elements[fieldKey]`.
 * Les surcroquis portent les textes (`text`, `text_fr`, `text_en`) et éventuellement
 * le style. Retourne null si aucune valeur textuelle n'est présente (le style seul,
 * ou une clé inconnue).
 */
function readElementTextOverride(
  section: Record<string, unknown> | any,
  fieldKey: string,
  lang: string
): string | null {
  const sec = (section && typeof section === 'object') ? (section as Record<string, unknown>) : undefined;
  const elements = sec?._elements as Record<string, Record<string, unknown>> | undefined;
  const el = elements?.[fieldKey];
  if (!el || typeof el !== 'object') return null;
  const e = el as Record<string, unknown>;
  const pick = (l: string): string => {
    const v = l === CMS_SOURCE_LANG ? (e.text_fr as string | undefined) ?? (e.text as string | undefined) : (e.text_en as string | undefined) ?? (e.text_fr as string | undefined) ?? (e.text as string | undefined);
    return typeof v === 'string' ? v : '';
  };
  const value = pick(lang);
  if (value && value.trim().length > 0) return value;
  const source = pick(CMS_SOURCE_LANG);
  if (source && source.trim().length > 0) return source;
  return null;
}

/**
 * Texte d'un surcroquis éditorial `_elements[key]` (clé explicite OU chemin DOM
 * historique `section:1/div:…`), résolu dès le rendu serveur pour que le premier
 * rendu affiche déjà la valeur finale enregistrée. Retourne '' si absent.
 */
export function getCmsElementText(
  section: Record<string, unknown> | any,
  key: string,
  lang?: string
): string {
  return readElementTextOverride(section, key, normalizeLang(lang)) ?? '';
}

/**
 * Texte d'un clone `_elements[key__clone_…]` associé à `key`, s'il existe.
 * Les clones sont des cellules ajoutées par l'éditeur : leur valeur est celle
 * réellement affichée pour la cellule d'origine dans le DOM final.
 */
export function getCmsElementCloneText(
  section: Record<string, unknown> | any,
  key: string,
  lang?: string
): string {
  const sec = (section && typeof section === 'object') ? (section as Record<string, unknown>) : undefined;
  const elements = sec?._elements as Record<string, Record<string, unknown>> | undefined;
  if (!elements) return '';
  const prefix = `${key}__clone_`;
  const cloneKey = Object.keys(elements).find((k) => k.startsWith(prefix));
  if (!cloneKey) return '';
  return readElementTextOverride(sec, cloneKey, normalizeLang(lang)) ?? '';
}

export function getCmsFieldTranslation(
  section: Record<string, unknown> | any,
  fieldKey: string,
  lang: string
): CmsFieldTranslation {
  const normLang = normalizeLang(lang);
  const sec = (section && typeof section === 'object') ? (section as Record<string, unknown>) : undefined;

  // Surcharge éditoriale `_elements[fieldKey]` : elle prime sur `_i18n` et sur le
  // champ plat, pour que le rendu SSR (première version) utilise la valeur finale
  // déjà sauvegardée, et non une valeur stale.
  const override = readElementTextOverride(sec, fieldKey, normLang);
  if (override) {
    const status: CmsTranslationStatus = normLang === CMS_SOURCE_LANG ? 'source' : 'translated';
    return { value: override, status, updatedAt: new Date().toISOString(), sourceText: override };
  }

  const i18n = (sec?._i18n as CmsI18nStore | undefined)?.[fieldKey];
  const stored = i18n?.[normLang];

  if (normLang === CMS_SOURCE_LANG) {
    if (stored && typeof stored.value === 'string' && stored.value.length > 0) {
      return stored;
    }
    // Si stored existe (même vide), l'utilisateur a explicitement effacé le champ → retourner vide avec statut pour
    // permettre à getCmsText de respecter l'intention (ne pas appliquer le fallback composant)
    if (stored && typeof stored.value === 'string') {
      return stored; // value peut être '' mais c'est une suppression volontaire
    }
    // Fallback rétrocompatible : lire la racine du champ plat existant
    const rootVal = sec?.[fieldKey];
    if (typeof rootVal === 'string' && rootVal.length > 0) {
      return { value: rootVal, status: 'source' };
    }
    return { value: '', status: 'missing' };
  }

  if (stored && typeof stored.value === 'string' && stored.value.length > 0) {
    return stored;
  }

  return { value: '', status: 'missing' };
}

/**
 * Récupère la valeur textuelle d'un champ pour la langue active avec cascade de fallback.
 */
export function getCmsText(
  section: Record<string, unknown> | any,
  fieldKey: string,
  lang?: string,
  fallback?: string
): string {
  const normLang = normalizeLang(lang);
  const translation = getCmsFieldTranslation(section, fieldKey, normLang);

  if (translation.value && translation.value.trim().length > 0) {
    return translation.value;
  }

  // Suppression volontaire : si le statut indique que l'utilisateur a édité le champ (source/manual),
  // ne pas appliquer le fallback du composant — respecter le vide intentionnel.
  if (translation.status !== 'missing') {
    return '';
  }

  // Si langue cible vide, repli sur la source FR pour éviter un blanc non traduit
  if (normLang !== CMS_SOURCE_LANG) {
    const sourceTrans = getCmsFieldTranslation(section, fieldKey, CMS_SOURCE_LANG);
    if (sourceTrans.value && sourceTrans.value.trim().length > 0) {
      return sourceTrans.value;
    }
    // Même logique pour la source : suppression volontaire en FR → ne pas fallback
    if (sourceTrans.status !== 'missing') {
      return '';
    }
  }

  return fallback !== undefined ? fallback : '';
}

/**
 * Met à jour un champ dans la section en protégeant les traductions manuelles.
 */
export function setCmsFieldTranslation(
  section: Record<string, unknown>,
  fieldKey: string,
  lang: string,
  value: string,
  options?: {
    isManual?: boolean;
    sourceText?: string;
    forceOverwrite?: boolean;
  }
): Record<string, unknown> {
  const normLang = normalizeLang(lang);
  const now = new Date().toISOString();
  const existingI18n: CmsI18nStore = (section._i18n as CmsI18nStore) || {};
  const fieldStore: Record<string, CmsFieldTranslation> = { ...(existingI18n[fieldKey] || {}) };
  const currentEntry = fieldStore[normLang];

  // Règle d'or : une traduction automatique ne doit JAMAIS écraser une saisie manuelle
  if (
    !options?.forceOverwrite &&
    !options?.isManual &&
    currentEntry?.status === 'manual'
  ) {
    // Ne pas écraser la traduction manuelle de l'utilisateur
    return section;
  }

  const isSource = normLang === CMS_SOURCE_LANG;
  const status: CmsTranslationStatus = isSource
    ? 'source'
    : options?.isManual
    ? 'manual'
    : 'translated';

  fieldStore[normLang] = {
    value,
    status,
    updatedAt: now,
    sourceText: options?.sourceText || (isSource ? value : getCmsFieldTranslation(section, fieldKey, CMS_SOURCE_LANG).value),
  };

  const updatedSection: Record<string, unknown> = {
    ...section,
    _i18n: {
      ...existingI18n,
      [fieldKey]: fieldStore,
    },
  };

  // Rétrocompatibilité absolue : la source FR met également à jour le champ racine plat
  if (isSource) {
    updatedSection[fieldKey] = value;
  }

  return updatedSection;
}
