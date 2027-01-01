export interface ChatLanguageOption {
  /** Official DeepL target language code (e.g. 'zh-HANS', 'en-GB', 'ar'). */
  code: string;
  /** French display name shown in the PixiaTech interface. */
  label: string;
  /** Native script label to ease identification. */
  nativeLabel: string;
  /** Short uppercase badge code. */
  shortCode: string;
}

export const INTERNAL_LANGUAGE_CODE = 'fr';
export const DEFAULT_SUPPLIER_LANGUAGE_CODE = 'en-GB';
export const DEFAULT_SUPPLIER_LANGUAGE_CODES: readonly string[] = ['zh-HANS', 'en-GB'];

/**
 * DeepL-supported target languages available for supplier conversations.
 * Default list starts with Chinese (zh-HANS) and English (en-GB); any other
 * language can be added from the chat UI and becomes available to all suppliers.
 */
export const DEEPL_LANGUAGE_CATALOG: readonly ChatLanguageOption[] = [
  {code: 'zh-HANS', label: 'Chinois', nativeLabel: '中文（简体）', shortCode: 'ZH'},
  {code: 'en-GB', label: 'Anglais', nativeLabel: 'English (UK)', shortCode: 'EN'},
  {code: 'en-US', label: 'Anglais (US)', nativeLabel: 'English (US)', shortCode: 'EN-US'},
  {code: 'zh-HANT', label: 'Chinois (traditionnel)', nativeLabel: '中文（繁體）', shortCode: 'ZH-T'},
  {code: 'ar', label: 'Arabe', nativeLabel: 'العربية', shortCode: 'AR'},
  {code: 'de', label: 'Allemand', nativeLabel: 'Deutsch', shortCode: 'DE'},
  {code: 'es', label: 'Espagnol', nativeLabel: 'Español', shortCode: 'ES'},
  {code: 'it', label: 'Italien', nativeLabel: 'Italiano', shortCode: 'IT'},
  {code: 'pt-PT', label: 'Portugais', nativeLabel: 'Português', shortCode: 'PT'},
  {code: 'pt-BR', label: 'Portugais (Brésil)', nativeLabel: 'Português (BR)', shortCode: 'PT-BR'},
  {code: 'nl', label: 'Néerlandais', nativeLabel: 'Nederlands', shortCode: 'NL'},
  {code: 'pl', label: 'Polonais', nativeLabel: 'Polski', shortCode: 'PL'},
  {code: 'ja', label: 'Japonais', nativeLabel: '日本語', shortCode: 'JA'},
  {code: 'ko', label: 'Coréen', nativeLabel: '한국어', shortCode: 'KO'},
  {code: 'tr', label: 'Turc', nativeLabel: 'Türkçe', shortCode: 'TR'},
  {code: 'ru', label: 'Russe', nativeLabel: 'Русский', shortCode: 'RU'},
  {code: 'uk', label: 'Ukrainien', nativeLabel: 'Українська', shortCode: 'UK'},
  {code: 'vi', label: 'Vietnamien', nativeLabel: 'Tiếng Việt', shortCode: 'VI'},
  {code: 'id', label: 'Indonésien', nativeLabel: 'Bahasa Indonesia', shortCode: 'ID'},
  {code: 'th', label: 'Thaï', nativeLabel: 'ไทย', shortCode: 'TH'},
  {code: 'he', label: 'Hébreu', nativeLabel: 'עברית', shortCode: 'HE'},
  {code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', shortCode: 'HI'},
  {code: 'sv', label: 'Suédois', nativeLabel: 'Svenska', shortCode: 'SV'},
  {code: 'nb', label: 'Norvégien', nativeLabel: 'Norsk', shortCode: 'NB'},
  {code: 'da', label: 'Danois', nativeLabel: 'Dansk', shortCode: 'DA'},
  {code: 'fi', label: 'Finnois', nativeLabel: 'Suomi', shortCode: 'FI'},
  {code: 'cs', label: 'Tchèque', nativeLabel: 'Čeština', shortCode: 'CS'},
  {code: 'sk', label: 'Slovaque', nativeLabel: 'Slovenčina', shortCode: 'SK'},
  {code: 'ro', label: 'Roumain', nativeLabel: 'Română', shortCode: 'RO'},
  {code: 'hu', label: 'Hongrois', nativeLabel: 'Magyar', shortCode: 'HU'},
  {code: 'el', label: 'Grec', nativeLabel: 'Ελληνικά', shortCode: 'EL'},
  {code: 'bg', label: 'Bulgare', nativeLabel: 'Български', shortCode: 'BG'},
];

const SUPPLIER_CODE_SET = new Set<string>(DEEPL_LANGUAGE_CATALOG.map((lang) => lang.code));
const SUPPLIER_BY_LOWER = new Map<string, ChatLanguageOption>(
  DEEPL_LANGUAGE_CATALOG.map((lang) => [lang.code.toLowerCase(), lang]),
);

const ALLOWED_TARGET_CODES = new Set<string>([
  INTERNAL_LANGUAGE_CODE,
  ...DEEPL_LANGUAGE_CATALOG.map((lang) => lang.code),
]);

export function canonicalizeSupplierLanguageCode(code: string): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  if (SUPPLIER_CODE_SET.has(trimmed)) return trimmed;
  const matched = SUPPLIER_BY_LOWER.get(trimmed.toLowerCase());
  return matched ? matched.code : null;
}

export function isValidDeepLTargetCode(code: string): boolean {
  if (typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (ALLOWED_TARGET_CODES.has(trimmed)) return true;
  if (trimmed.toLowerCase() === INTERNAL_LANGUAGE_CODE) return true;
  return SUPPLIER_BY_LOWER.has(trimmed.toLowerCase());
}

export function canonicalizeTargetLanguageCode(code: string): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === INTERNAL_LANGUAGE_CODE) return INTERNAL_LANGUAGE_CODE;
  return canonicalizeSupplierLanguageCode(trimmed);
}

export function getLanguageByCode(code?: string | null): ChatLanguageOption | undefined {
  if (!code) return undefined;
  return SUPPLIER_BY_LOWER.get(code.trim().toLowerCase());
}

export function getLanguageLabel(code?: string | null): string {
  if (!code) return '';
  if (code.trim().toLowerCase() === INTERNAL_LANGUAGE_CODE) return 'Français';
  return getLanguageByCode(code)?.label ?? code.toUpperCase();
}

export function getLanguageShortCode(code?: string | null): string {
  if (!code) return '';
  const trimmed = code.trim();
  if (trimmed.toLowerCase() === INTERNAL_LANGUAGE_CODE) return 'FR';
  return getLanguageByCode(trimmed)?.shortCode ?? trimmed.split('-')[0].toUpperCase();
}

export function normalizeAvailableLanguageCodes(codes: unknown): string[] {
  const result = new Set<string>(DEFAULT_SUPPLIER_LANGUAGE_CODES);
  if (Array.isArray(codes)) {
    for (const raw of codes) {
      if (typeof raw !== 'string') continue;
      const canonical = canonicalizeSupplierLanguageCode(raw);
      if (canonical) result.add(canonical);
    }
  }
  return Array.from(result);
}
