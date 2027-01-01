import * as deepl from 'deepl-node';
import type {SourceLanguageCodeInput, TargetLanguageCodeInput} from 'deepl-node';
import {
  INTERNAL_LANGUAGE_CODE,
  canonicalizeTargetLanguageCode,
} from '../src/shared/languages.ts';

export type TranslationErrorCode =
  | 'missing_key'
  | 'quota'
  | 'auth'
  | 'network'
  | 'rate_limit'
  | 'error';

export interface TranslateMessageParams {
  text: string;
  /** Pass null/undefined to let DeepL auto-detect the source language. */
  sourceLang?: string | null;
  /** DeepL target language code (supplier code or 'fr'). */
  targetLang: string;
}

export interface TranslateMessageResult {
  translated: boolean;
  originalText: string;
  translatedText: string | null;
  sourceLang: string | null;
  targetLang: string;
  status: 'translated' | 'unavailable';
  errorCode?: TranslationErrorCode;
}

const REQUEST_TIMEOUT_MS = 10_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;

const rateBuckets = new Map<string, {count: number; resetAt: number}>();

let cachedKey = '';
let cachedClient: deepl.DeepLClient | null = null;

function readApiKey(): string {
  const raw = process.env.DEEPL_API_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

function getDeepLClient(): deepl.DeepLClient | null {
  const key = readApiKey();
  if (!key) {
    cachedKey = '';
    cachedClient = null;
    return null;
  }
  if (cachedClient && cachedKey === key) {
    return cachedClient;
  }
  cachedKey = key;
  cachedClient = new deepl.DeepLClient(key, {
    maxRetries: 1,
    minTimeout: REQUEST_TIMEOUT_MS,
  });
  return cachedClient;
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const key = readApiKey();
  return key ? raw.split(key).join('[REDACTED]') : raw;
}

function classifyDeepLError(err: unknown): TranslationErrorCode {
  if (err instanceof deepl.QuotaExceededError) return 'quota';
  if (err instanceof deepl.AuthorizationError) return 'auth';
  if (err instanceof deepl.TooManyRequestsError) return 'rate_limit';
  if (err instanceof deepl.ConnectionError) return 'network';
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return 'network';
  }
  return 'error';
}

export function isDeepLConfigured(): boolean {
  return readApiKey().length > 0;
}

export function checkTranslateRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || 'local';
  const entry = rateBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    rateBuckets.set(key, {count: 1, resetAt: now + RATE_WINDOW_MS});
    if (rateBuckets.size > 500) {
      for (const [k, v] of rateBuckets) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) return false;
  entry.count += 1;
  return true;
}

/**
 * Translates a single chat message via the official DeepL Node.js SDK.
 * Uses targetLang directly without per-language special casing.
 * Never throws: any error is logged server-side and returns a clean fallback payload.
 */
export async function translateMessageText({
  text,
  sourceLang = null,
  targetLang,
}: TranslateMessageParams): Promise<TranslateMessageResult> {
  const canonicalTarget = canonicalizeTargetLanguageCode(targetLang) ?? targetLang;
  const normalizedSource =
    typeof sourceLang === 'string' && sourceLang.trim().toLowerCase() === INTERNAL_LANGUAGE_CODE
      ? INTERNAL_LANGUAGE_CODE
      : null;

  const client = getDeepLClient();
  if (!client) {
    console.error('[DeepL] Traduction ignorée : variable d’environnement DEEPL_API_KEY absente.', {
      targetLang: canonicalTarget,
      chars: text.length,
    });
    return {
      translated: false,
      originalText: text,
      translatedText: null,
      sourceLang: normalizedSource,
      targetLang: canonicalTarget,
      status: 'unavailable',
      errorCode: 'missing_key',
    };
  }

  try {
    const result = await client.translateText(
      text,
      normalizedSource as SourceLanguageCodeInput | null,
      canonicalTarget as TargetLanguageCodeInput,
      {
        preserveFormatting: true,
      },
    );

    const detected =
      typeof result.detectedSourceLang === 'string' && result.detectedSourceLang.trim()
        ? result.detectedSourceLang.trim().toLowerCase()
        : normalizedSource;

    const translatedText = typeof result.text === 'string' ? result.text : '';
    if (!translatedText) {
      console.error('[DeepL] Réponse vide renvoyée par DeepL.', {
        targetLang: canonicalTarget,
        chars: text.length,
      });
      return {
        translated: false,
        originalText: text,
        translatedText: null,
        sourceLang: detected,
        targetLang: canonicalTarget,
        status: 'unavailable',
        errorCode: 'error',
      };
    }

    return {
      translated: true,
      originalText: text,
      translatedText,
      sourceLang: detected,
      targetLang: canonicalTarget,
      status: 'translated',
    };
  } catch (err) {
    const errorCode = classifyDeepLError(err);
    const statusCode =
      err && typeof err === 'object' && 'httpStatusCode' in err
        ? (err as {httpStatusCode?: unknown}).httpStatusCode
        : undefined;
    console.error('[DeepL] Échec de traduction (message envoyé sans traduction) :', {
      errorCode,
      errorName: err instanceof Error ? err.name : typeof err,
      httpStatusCode: statusCode,
      message: sanitizeErrorMessage(err),
      sourceLang: normalizedSource ?? 'auto',
      targetLang: canonicalTarget,
      chars: text.length,
    });
    return {
      translated: false,
      originalText: text,
      translatedText: null,
      sourceLang: normalizedSource,
      targetLang: canonicalTarget,
      status: 'unavailable',
      errorCode,
    };
  }
}
