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
  return {
    configured: false,
    availableLanguageCodes: [],
    suppliers: {},
  };
}

export async function saveSupplierTranslationPref(
  supplierId: string,
  patch: { languageCode?: string; translationEnabled?: boolean }
): Promise<{ pref: SupplierTranslationPref; availableLanguageCodes: string[] } | null> {
  return {
    pref: {
      languageCode: patch.languageCode || 'fr',
      translationEnabled: Boolean(patch.translationEnabled),
      updatedAt: new Date().toISOString(),
    },
    availableLanguageCodes: [],
  };
}

export async function addServerChatLanguage(_code: string): Promise<string[] | null> {
  return [];
}

export async function resetServerTranslationConfig(): Promise<void> {
  // Traduction DeepL désactivée
}

export async function requestMessageTranslation(params: {
  text: string;
  targetLang: string;
  sourceLang?: string;
}): Promise<ClientTranslationResult> {
  return {
    translated: false,
    originalText: params.text,
    translatedText: null,
    sourceLang: params.sourceLang ?? null,
    targetLang: params.targetLang,
    status: 'unavailable',
  };
}
