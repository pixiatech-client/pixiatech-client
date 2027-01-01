import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_SUPPLIER_LANGUAGE_CODE,
  DEFAULT_SUPPLIER_LANGUAGE_CODES,
  canonicalizeSupplierLanguageCode,
  normalizeAvailableLanguageCodes,
} from '../src/shared/languages.ts';

export interface StoredSupplierPref {
  languageCode: string;
  translationEnabled: boolean;
  updatedAt: string;
}

export interface TranslationStoreData {
  availableLanguageCodes: string[];
  suppliers: Record<string, StoredSupplierPref>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'translation-store.json');
const TEMP_PATH = path.resolve(DATA_DIR, 'translation-store.json.tmp');

const SUPPLIER_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

let writeQueue: Promise<void> = Promise.resolve();

function createDefaultStore(): TranslationStoreData {
  return {
    availableLanguageCodes: [...DEFAULT_SUPPLIER_LANGUAGE_CODES],
    suppliers: {},
  };
}

export function isValidSupplierId(supplierId: string): boolean {
  return (
    typeof supplierId === 'string' &&
    SUPPLIER_ID_PATTERN.test(supplierId) &&
    !FORBIDDEN_KEYS.has(supplierId)
  );
}

function sanitizeStore(raw: unknown): TranslationStoreData {
  if (!raw || typeof raw !== 'object') return createDefaultStore();
  const record = raw as Record<string, unknown>;
  const availableLanguageCodes = normalizeAvailableLanguageCodes(record.availableLanguageCodes);
  const suppliers: Record<string, StoredSupplierPref> = {};

  if (record.suppliers && typeof record.suppliers === 'object' && !Array.isArray(record.suppliers)) {
    for (const [id, value] of Object.entries(record.suppliers as Record<string, unknown>)) {
      if (!isValidSupplierId(id) || !value || typeof value !== 'object') continue;
      const entry = value as Record<string, unknown>;
      const canonicalLang =
        typeof entry.languageCode === 'string'
          ? canonicalizeSupplierLanguageCode(entry.languageCode)
          : null;
      const languageCode = canonicalLang ?? DEFAULT_SUPPLIER_LANGUAGE_CODE;
      if (!availableLanguageCodes.includes(languageCode)) {
        availableLanguageCodes.push(languageCode);
      }
      suppliers[id] = {
        languageCode,
        translationEnabled: Boolean(entry.translationEnabled),
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
      };
    }
  }

  return {availableLanguageCodes, suppliers};
}

export async function readTranslationStore(): Promise<TranslationStoreData> {
  try {
    const rawText = await fs.readFile(STORE_PATH, 'utf8');
    return sanitizeStore(JSON.parse(rawText));
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && (err as {code?: string}).code === 'ENOENT') {
      return createDefaultStore();
    }
    console.error('[TranslationStore] Lecture impossible, utilisation des valeurs par défaut :', {
      message: err instanceof Error ? err.message : String(err),
    });
    return createDefaultStore();
  }
}

async function writeStoreAtomic(data: TranslationStoreData): Promise<void> {
  await fs.mkdir(DATA_DIR, {recursive: true});
  const payload = JSON.stringify(data, null, 2);
  await fs.writeFile(TEMP_PATH, payload, 'utf8');
  await fs.rename(TEMP_PATH, STORE_PATH);
}

function enqueueMutation<T>(mutator: (current: TranslationStoreData) => T): Promise<T> {
  const run = writeQueue.then(async () => {
    const current = await readTranslationStore();
    const result = mutator(current);
    await writeStoreAtomic(current);
    return result;
  });
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function updateSupplierTranslationPref(
  supplierId: string,
  patch: {languageCode?: string; translationEnabled?: boolean},
): Promise<{pref: StoredSupplierPref; availableLanguageCodes: string[]}> {
  if (!isValidSupplierId(supplierId)) {
    throw new Error('INVALID_SUPPLIER_ID');
  }
  return enqueueMutation((store) => {
    const existing = store.suppliers[supplierId] ?? {
      languageCode: DEFAULT_SUPPLIER_LANGUAGE_CODE,
      translationEnabled: false,
      updatedAt: new Date().toISOString(),
    };

    let nextLang = existing.languageCode;
    if (patch.languageCode !== undefined) {
      const canonical = canonicalizeSupplierLanguageCode(patch.languageCode);
      if (!canonical) throw new Error('INVALID_LANGUAGE_CODE');
      nextLang = canonical;
      if (!store.availableLanguageCodes.includes(canonical)) {
        store.availableLanguageCodes.push(canonical);
      }
    }

    const nextEnabled =
      patch.translationEnabled !== undefined
        ? Boolean(patch.translationEnabled)
        : existing.translationEnabled;

    const updated: StoredSupplierPref = {
      languageCode: nextLang,
      translationEnabled: nextEnabled,
      updatedAt: new Date().toISOString(),
    };
    store.suppliers[supplierId] = updated;
    return {
      pref: updated,
      availableLanguageCodes: [...store.availableLanguageCodes],
    };
  });
}

export async function addAvailableLanguage(code: string): Promise<string[]> {
  const canonical = canonicalizeSupplierLanguageCode(code);
  if (!canonical) {
    throw new Error('INVALID_LANGUAGE_CODE');
  }
  return enqueueMutation((store) => {
    if (!store.availableLanguageCodes.includes(canonical)) {
      store.availableLanguageCodes.push(canonical);
    }
    return [...store.availableLanguageCodes];
  });
}

export async function resetTranslationStore(): Promise<TranslationStoreData> {
  return enqueueMutation((store) => {
    const fresh = createDefaultStore();
    store.availableLanguageCodes = fresh.availableLanguageCodes;
    store.suppliers = fresh.suppliers;
    return fresh;
  });
}
