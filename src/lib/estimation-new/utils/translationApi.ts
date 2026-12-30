'use client';

import type {
  ChatTranslationErrorCode,
  SupplierTranslationPref,
} from '@/lib/estimation-new/types/estimation';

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

export async function fetchTranslationConfig(): Promise<ServerTranslationConfig | null> {
  try {
    const res = await fetch('/api/estimation-new/translation/config', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      configured?: boolean;
      availableLanguageCodes?: string[];
      availableLanguages?: string[];
      suppliers?: Record<string, SupplierTranslationPref>;
      supplierPreferences?: Record<string, SupplierTranslationPref>;
    };
    return {
      configured: Boolean(data.configured),
      availableLanguageCodes: Array.isArray(data.availableLanguageCodes)
        ? data.availableLanguageCodes
        : Array.isArray(data.availableLanguages)
          ? data.availableLanguages
          : [],
      suppliers: data.suppliers ?? data.supplierPreferences ?? {},
    };
  } catch {
    return null;
  }
}

export async function saveSupplierTranslationPref(
  supplierId: string,
  patch: { languageCode?: string; translationEnabled?: boolean }
): Promise<{ pref: SupplierTranslationPref; availableLanguageCodes: string[] } | null> {
  try {
    const res = await fetch('/api/estimation-new/translation/supplier', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplierId, ...patch }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      pref?: SupplierTranslationPref;
      availableLanguageCodes?: string[];
    };
    if (!data.pref) return null;
    return {
      pref: data.pref,
      availableLanguageCodes: Array.isArray(data.availableLanguageCodes)
        ? data.availableLanguageCodes
        : [],
    };
  } catch {
    return null;
  }
}

export async function addServerChatLanguage(code: string): Promise<string[] | null> {
  try {
    const res = await fetch('/api/estimation-new/translation/languages', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { availableLanguageCodes?: string[] };
    return Array.isArray(data.availableLanguageCodes) ? data.availableLanguageCodes : null;
  } catch {
    return null;
  }
}

export async function resetServerTranslationConfig(): Promise<void> {
  // No-op on production database
}

export async function requestMessageTranslation(params: {
  text: string;
  targetLang: string;
  sourceLang?: string | null;
}): Promise<ClientTranslationResult> {
  try {
    const res = await fetch('/api/estimation-new/translate', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: params.text,
        targetLang: params.targetLang,
        sourceLang: params.sourceLang ?? null,
      }),
    });
    const data = (await res.json().catch(() => null)) as ClientTranslationResult | null;
    if (data && typeof data.translated === 'boolean') {
      return data;
    }
  } catch {
    // Fall through to unavailable
  }
  return {
    translated: false,
    originalText: params.text,
    translatedText: null,
    sourceLang: params.sourceLang ?? null,
    targetLang: params.targetLang,
    status: 'unavailable',
    errorCode: 'network',
  };
}
