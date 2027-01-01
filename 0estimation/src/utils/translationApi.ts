import type {
  ChatTranslationErrorCode,
  SupplierTranslationPref,
} from '../types/estimation';

export interface ServerTranslationConfig {
  configured: boolean;
  availableLanguageCodes: string[];
  suppliers: Record<string, SupplierTranslationPref>;
}

export interface ClientTranslationResult {
  translated: boolean;
  originalText: string;
  translatedText: string | null;
  sourceLang: string | null;
  targetLang: string;
  status: 'translated' | 'unavailable';
  errorCode?: ChatTranslationErrorCode;
}

const CLIENT_TIMEOUT_MS = 11_000;

export async function fetchTranslationConfig(): Promise<ServerTranslationConfig | null> {
  try {
    const res = await fetch('/api/translation/config', {
      method: 'GET',
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ServerTranslationConfig>;
    if (!Array.isArray(data.availableLanguageCodes) || !data.suppliers) return null;
    return {
      configured: Boolean(data.configured),
      availableLanguageCodes: data.availableLanguageCodes,
      suppliers: data.suppliers,
    };
  } catch {
    return null;
  }
}

export async function saveSupplierTranslationPref(
  supplierId: string,
  patch: {languageCode?: string; translationEnabled?: boolean},
): Promise<{pref: SupplierTranslationPref; availableLanguageCodes: string[]} | null> {
  try {
    const res = await fetch(`/api/translation/suppliers/${encodeURIComponent(supplierId)}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      pref?: SupplierTranslationPref;
      availableLanguageCodes?: string[];
    };
    if (!data.pref || !Array.isArray(data.availableLanguageCodes)) return null;
    return {pref: data.pref, availableLanguageCodes: data.availableLanguageCodes};
  } catch {
    return null;
  }
}

export async function addServerChatLanguage(code: string): Promise<string[] | null> {
  try {
    const res = await fetch('/api/translation/languages', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify({code}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {availableLanguageCodes?: string[]};
    return Array.isArray(data.availableLanguageCodes) ? data.availableLanguageCodes : null;
  } catch {
    return null;
  }
}

export async function resetServerTranslationConfig(): Promise<void> {
  try {
    await fetch('/api/translation/reset', {method: 'POST'});
  } catch {
    // Non-blocking fallback
  }
}

/**
 * Sends a chat message to our Node.js backend for DeepL translation.
 * Never calls DeepL directly and never throws: falls back gracefully so chat stays usable.
 */
export async function requestMessageTranslation(params: {
  text: string;
  sourceLang: string | null;
  targetLang: string;
}): Promise<ClientTranslationResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        translated: false,
        originalText: params.text,
        translatedText: null,
        sourceLang: params.sourceLang,
        targetLang: params.targetLang,
        status: 'unavailable',
        errorCode: res.status === 429 ? 'rate_limit' : 'network',
      };
    }
    const data = (await res.json()) as Partial<ClientTranslationResult>;
    if (data.translated && typeof data.translatedText === 'string' && data.translatedText.trim()) {
      return {
        translated: true,
        originalText: params.text,
        translatedText: data.translatedText,
        sourceLang: typeof data.sourceLang === 'string' ? data.sourceLang : params.sourceLang,
        targetLang: typeof data.targetLang === 'string' ? data.targetLang : params.targetLang,
        status: 'translated',
      };
    }
    return {
      translated: false,
      originalText: params.text,
      translatedText: null,
      sourceLang: typeof data.sourceLang === 'string' ? data.sourceLang : params.sourceLang,
      targetLang: params.targetLang,
      status: 'unavailable',
      errorCode: data.errorCode ?? 'error',
    };
  } catch {
    return {
      translated: false,
      originalText: params.text,
      translatedText: null,
      sourceLang: params.sourceLang,
      targetLang: params.targetLang,
      status: 'unavailable',
      errorCode: 'network',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
