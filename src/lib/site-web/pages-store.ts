import fs from 'fs';
import path from 'path';
import { DEFAULT_CMS_SETTINGS, type CmsBackendSettings, type CmsDb, type CmsPageData } from './cms-types';

// ─────────────────────────────────────────────────────────────────────────────
// Firestore constants
// ─────────────────────────────────────────────────────────────────────────────

const FIRESTORE_COLLECTION = 'siteWebCms';  // collection dédiée au CMS pages
// IMPORTANT : Firestore interdit les IDs de documents encadrés par __ (ex: __db__).
// Erreur code 3 (INVALID_ARGUMENT) si le nom commence ET termine par "__".
const FIRESTORE_DB_DOC     = 'cms-db-settings'; // document settings/meta global

// ─────────────────────────────────────────────────────────────────────────────
// JSON local (fallback read-only en production, lecture/écriture en dev)
// ─────────────────────────────────────────────────────────────────────────────

const DATA_FILE = path.join(process.cwd(), 'data', 'pixel-tech-web-pages.json');

function readJsonDb(): CmsDb {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CmsDb>;
    if (!parsed || typeof parsed !== 'object') return { pages: {} };
    return {
      pages: parsed.pages && typeof parsed.pages === 'object' ? parsed.pages : {},
      settings: parsed.settings || undefined,
    } as CmsDb;
  } catch {
    return { pages: {} };
  }
}

function writeJsonDb(db: CmsDb): boolean {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.warn('[pages-store] JSON write failed:', err);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Firestore helpers (async)
// ─────────────────────────────────────────────────────────────────────────────

let firestoreDisabledInDev = false;

function handleFirestoreDevError(op: string, err: unknown): void {
  if (process.env.NODE_ENV === 'development') {
    if (!firestoreDisabledInDev) {
      firestoreDisabledInDev = true;
      const anyErr = err as { code?: string | number; message?: string };
      console.warn(
        `[pages-store] Firestore indisponible en environnement local (${anyErr?.code || anyErr?.message || 'code: 3'}), repli automatique et transparent sur data/pixel-tech-web-pages.json.`
      );
    }
  } else {
    console.error(`[pages-store] Firestore ${op} error:`, err);
  }
}

async function getFirestoreDb() {
  if (process.env.NODE_ENV === 'development' && firestoreDisabledInDev) {
    return null;
  }
  try {
    const hasServiceAccount = Boolean(process.env.ADMIN_CLIENT_EMAIL && process.env.ADMIN_PRIVATE_KEY);
    const hasGoogleCredentials = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.K_SERVICE);
    if (!hasServiceAccount && !hasGoogleCredentials) {
      return null;
    }
    const { getFirebaseAdmin } = await import('@/lib/firebase-admin');
    const { adminDb } = getFirebaseAdmin();
    return adminDb;
  } catch (err) {
    handleFirestoreDevError('getFirestoreDb', err);
    return null;
  }
}

/** Lit une page depuis Firestore. Retourne null si absente ou en cas d'erreur. */
async function firestoreGetPage(pageId: string): Promise<CmsPageData | null> {
  try {
    const db = await getFirestoreDb();
    if (!db) return null;
    const snap = await db.collection(FIRESTORE_COLLECTION).doc(pageId).get();
    if (snap.exists) {
      return snap.data() as CmsPageData;
    }
    return null;
  } catch (err) {
    handleFirestoreDevError(`getPage(${pageId})`, err);
    // En production : toute erreur Firestore est propagée (jamais masquée par un
    // fallback silencieux vers le JSON) — une panne ne doit pas faire servir un
    // contenu périmé comme s'il était actuel.
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return null;
  }
}

/** Lit toutes les pages depuis Firestore (exclut le doc de settings). */
async function firestoreGetAllPages(): Promise<Record<string, CmsPageData>> {
  try {
    const db = await getFirestoreDb();
    if (!db) return {};
    const snap = await db.collection(FIRESTORE_COLLECTION).get();
    const pages: Record<string, CmsPageData> = {};
    snap.docs.forEach((doc) => {
      if (doc.id !== FIRESTORE_DB_DOC) {
        pages[doc.id] = doc.data() as CmsPageData;
      }
    });
    return pages;
  } catch (err) {
    handleFirestoreDevError('getAllPages', err);
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return {};
  }
}

/** Écrit une page dans Firestore. */
async function firestoreSetPage(pageId: string, page: CmsPageData): Promise<boolean> {
  try {
    const db = await getFirestoreDb();
    if (!db) return false;
    await db.collection(FIRESTORE_COLLECTION).doc(pageId).set(page);
    return true;
  } catch (err) {
    handleFirestoreDevError(`setPage(${pageId})`, err);
    return false;
  }
}

/** Supprime une page dans Firestore. */
async function firestoreDeletePage(pageId: string): Promise<boolean> {
  try {
    const db = await getFirestoreDb();
    if (!db) return false;
    await db.collection(FIRESTORE_COLLECTION).doc(pageId).delete();
    return true;
  } catch (err) {
    handleFirestoreDevError(`deletePage(${pageId})`, err);
    return false;
  }
}

/** Lit les settings depuis Firestore. */
async function firestoreGetSettings(): Promise<CmsBackendSettings | null> {
  try {
    const db = await getFirestoreDb();
    if (!db) return null;
    const snap = await db.collection(FIRESTORE_COLLECTION).doc(FIRESTORE_DB_DOC).get();
    if (snap.exists) {
      const data = snap.data() as { settings?: CmsBackendSettings };
      return data.settings || null;
    }
    return null;
  } catch (err) {
    handleFirestoreDevError('getSettings', err);
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return null;
  }
}

/** Écrit les settings dans Firestore. */
async function firestoreSetSettings(settings: CmsBackendSettings): Promise<boolean> {
  try {
    const db = await getFirestoreDb();
    if (!db) return false;
    await db.collection(FIRESTORE_COLLECTION).doc(FIRESTORE_DB_DOC).set(
      { settings, updatedAt: new Date().toISOString() },
      { merge: true }
    );
    return true;
  } catch (err) {
    handleFirestoreDevError('setSettings', err);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// API publique (compatible avec l'existant — seules les fonctions async
// ont leur signature changée en Promise<>)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lit la base complète.
 * Firestore est la source de vérité. Le JSON local ne complète que les pages
 * absentes de Firestore (migration / hors-ligne). Jamais de fusion hybride
 * qui pourrait faire réapparaître des champs obsolètes.
 */
export async function readCmsDbAsync(): Promise<CmsDb> {
  const [firestorePages, firestoreSettings] = await Promise.all([
    firestoreGetAllPages(),
    firestoreGetSettings(),
  ]);

  const jsonDb = readJsonDb();

  const pages: Record<string, CmsPageData> = { ...firestorePages };
  for (const [id, page] of Object.entries(jsonDb.pages || {})) {
    if (!pages[id]) {
      pages[id] = page;
    }
  }

  return {
    pages,
    settings: firestoreSettings || jsonDb.settings || undefined,
  };
}

/**
 * Lecture synchrone (compatibilité back-compat pour le code non-migré).
 * En production Cloud Run, cette fonction lira un JSON vide.
 * Elle ne doit plus être utilisée pour les routes critiques.
 * @deprecated Préférer readCmsDbAsync()
 */
export function readCmsDb(): CmsDb {
  return readJsonDb();
}

export function writeCmsDb(db: CmsDb): boolean {
  return writeJsonDb(db);
}

// ─── Pages ────────────────────────────────────────────────────────────────────

export async function getCmsPages(): Promise<Record<string, CmsPageData>> {
  const firestorePages = await firestoreGetAllPages();
  const jsonPages = readJsonDb().pages || {};

  const pages: Record<string, CmsPageData> = { ...firestorePages };
  for (const [id, page] of Object.entries(jsonPages)) {
    if (!pages[id]) {
      pages[id] = page;
    }
  }
  return pages;
}

export async function getCmsPage(pageId: string): Promise<CmsPageData | null> {
  // Firestore est la source de vérité absolue lorsqu'il est accessible.
  // Document présent dans Firestore → on l'utilise.
  // Document absent de Firestore → la page est considérée comme absente,
  // aucun fallback JSON ne peut la faire réapparaître.
  // Le fallback JSON n'est autorisé que lorsque Firestore est indisponible
  // (situation hors-ligne ou erreur de connexion).
  try {
    const db = await getFirestoreDb();
    if (db) {
      const snap = await db.collection(FIRESTORE_COLLECTION).doc(pageId).get();
      if (snap.exists) {
        return snap.data() as CmsPageData;
      }
      return null;
    }
  } catch (err) {
    console.warn(`[pages-store] Firestore indisponible pour "${pageId}", fallback JSON local.`);
  }

  const jsonPage = readJsonDb().pages?.[pageId] || null;
  return jsonPage;
}

/**
 * Sauvegarde une page.
 * Firestore est écrit en premier (source de vérité). Le JSON local est mis à
 * jour comme cache secondaire, best-effort, jamais bloquant. Si Firestore
 * échoue, la sauvegarde est considérée comme échouée et une erreur est levée.
 */
export async function saveCmsPage(pageId: string, page: CmsPageData): Promise<CmsDb> {
  const existing = await getCmsPage(pageId);
  const mergedSections = (page.sections ?? existing?.sections ?? {}) as Record<string, unknown>;
  const rawMerged: CmsPageData = {
    ...(existing || {}),
    ...page,
    id: pageId,
    sections: mergedSections,
    updatedAt: new Date().toISOString(),
  };
  // Nettoie récursivement toute valeur undefined pour Firestore
  const merged: CmsPageData = JSON.parse(JSON.stringify(rawMerged));

  // 1. Écriture Firestore (source de vérité — obligatoire)
  let firestoreOk = false;
  try {
    firestoreOk = await firestoreSetPage(pageId, merged);
  } catch (err) {
    console.error(`[pages-store] Firestore setPage failed for "${pageId}":`, err);
    throw new Error(`Échec de la persistance Firestore pour la page "${pageId}".`);
  }

  if (!firestoreOk) {
    throw new Error(`Échec de la persistance Firestore pour la page "${pageId}".`);
  }

  // 2. Écriture JSON local comme cache secondaire (best effort, jamais bloquant)
  try {
    const jsonDb = readJsonDb();
    const nextDb: CmsDb = {
      ...jsonDb,
      pages: { ...(jsonDb.pages || {}), [pageId]: merged },
      updatedAt: new Date().toISOString(),
    };
    writeJsonDb(nextDb);
  } catch (err) {
    console.warn(`[pages-store] JSON cache write failed for "${pageId}":`, err);
  }

  // Invalidation immédiate du cache CMS pour servir la nouvelle version
  // (aucun cache mémoire global n'existe plus — lecture fraîche à chaque requête)
  return {
    pages: { [pageId]: merged },
    updatedAt: new Date().toISOString(),
  };
}

/** @deprecated — Utiliser saveCmsPage (async) */
export class CmsWriteConflictError extends Error {
  constructor(pageId: string) {
    super(
      `La page « ${pageId} » a été modifiée pendant l'opération. Aucune modification enregistrée.`
    );
    this.name = 'CmsWriteConflictError';
  }
}

/**
 * Écriture conditionnelle d'une page (protection contre les conflits de traduction).
 * Utilise Firestore comme source de vérité.
 */
export async function saveCmsPageIfUnchanged(
  pageId: string,
  page: CmsPageData,
  expectedUpdatedAt: string
): Promise<CmsDb> {
  const existing = await getCmsPage(pageId);
  if (!existing) throw new CmsWriteConflictError(pageId);
  if (existing.updatedAt !== expectedUpdatedAt) throw new CmsWriteConflictError(pageId);
  return saveCmsPage(pageId, page);
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function getCmsSettings(): Promise<CmsBackendSettings> {
  const firestoreSettings = await firestoreGetSettings();
  let result: CmsBackendSettings;
  if (firestoreSettings) {
    result = { ...DEFAULT_CMS_SETTINGS, ...firestoreSettings };
  } else {
    // Fallback JSON
    const db = readJsonDb();
    const legacy = db.pages?.contact && (db.pages.contact.sections as Record<string, unknown> | undefined)?.settings as CmsBackendSettings | undefined;
    result = { ...DEFAULT_CMS_SETTINGS, ...(db.settings || {}), ...(legacy || {}) };
  }
  return result;
}

export async function saveCmsSettings(partial: Partial<CmsBackendSettings>): Promise<CmsBackendSettings> {
  const current = await getCmsSettings();
  const merged: CmsBackendSettings = { ...current, ...partial };
  await firestoreSetSettings(merged);

  // Synchronisation de l'accentColor dans settings/global pour le RootLayout & cache invalidation
  if (merged.accentColor) {
    try {
      const db = await getFirestoreDb();
      if (db) {
        await db.collection('settings').doc('global').set(
          { accentColor: merged.accentColor },
          { merge: true }
        );
      }
      const { clearThemeCache } = await import('@/app/actions/public-actions');
      await clearThemeCache();
    } catch {
      /* best effort non bloquant */
    }
  }

  // Best-effort JSON local
  try {
    const db = readJsonDb();
    writeJsonDb({ ...db, settings: merged, updatedAt: new Date().toISOString() });
  } catch { /* ignoré */ }
  return merged;
}

export async function resetCmsPages(): Promise<CmsDb> {
  // Supprime toutes les pages dans Firestore
  const pages = await firestoreGetAllPages();
  await Promise.all(Object.keys(pages).map((id) => firestoreDeletePage(id)));
  // Efface aussi le JSON local
  writeJsonDb({ pages: {} });
  return { pages: {} };
}

export async function deleteCmsPage(pageId: string): Promise<CmsDb> {
  await firestoreDeletePage(pageId);
  try {
    const db = readJsonDb();
    if (db.pages) {
      const next: CmsDb = {
        ...db,
        pages: Object.fromEntries(Object.entries(db.pages).filter(([id]) => id !== pageId)),
        updatedAt: new Date().toISOString(),
      };
      writeJsonDb(next);
      return next;
    }
  } catch { /* ignoré */ }
  return { pages: {} };
}

// ─────────────────────────────────────────────────────────────────────────────
// Historique de versions par page (sous-collection siteWebCms/{pageId}/history)
// ─────────────────────────────────────────────────────────────────────────────

const HISTORY_SUBCOLLECTION = 'history';
const MAX_HISTORY_VERSIONS = 10;

export interface PageHistoryVersion {
  id: string;
  pageId: string;
  createdAt: string;
  author: string;
  type: 'manual' | 'auto';
  summary?: string[];
  pageData: CmsPageData;
}

const SECTION_LABELS: Record<string, string> = {
  header: 'En-tête',
  footer: 'Pied de page',
  hero: 'Hero',
  overview: 'Aperçu',
  design: 'Conception',
  features: 'Caractéristiques',
  specs: 'Spécifications',
  fieldwork: 'Sur le terrain',
  next: 'Navigation / Devis',
  manifesto: 'Manifeste',
  showreel: 'Showreel',
  markets: 'Marchés',
  kinetic: 'Kinetic',
  kinetic_3d: 'Kinetic 3D',
  products: 'Produits',
  technology: 'Technologies',
  pitch: 'Calculateur',
  projects: 'Projets',
  process: 'Processus',
  experience: 'Expérience',
  insights: 'Nos conseils',
  contact: 'Contact',
};

function labelForSection(key: string): string {
  return SECTION_LABELS[key] || key;
}

/**
 * Compare l'état précédent et le nouvel état d'une page pour produire un résumé
 * lisible par l'utilisateur (sans chemins techniques DOM).
 */
export function buildHumanHistorySummary(
  prevPage: CmsPageData,
  nextPage: CmsPageData
): string[] {
  const changes = new Set<string>();
  const prevSecs = (prevPage.sections || {}) as Record<string, Record<string, unknown>>;
  const nextSecs = (nextPage.sections || {}) as Record<string, Record<string, unknown>>;
  const allSecKeys = new Set([...Object.keys(prevSecs), ...Object.keys(nextSecs)]);

  if (JSON.stringify(prevPage.sectionOrder || []) !== JSON.stringify(nextPage.sectionOrder || [])) {
    changes.add('Ordre des sections modifié');
  }
  if (
    JSON.stringify(prevPage.meta || {}) !== JSON.stringify(nextPage.meta || {}) ||
    prevPage.name !== nextPage.name
  ) {
    changes.add('Paramètres de la page modifiés');
  }

  for (const secKey of Array.from(allSecKeys)) {
    const pSec = prevSecs[secKey];
    const nSec = nextSecs[secKey];
    const secLabel = labelForSection(secKey);

    if (!pSec && nSec) {
      changes.add(`Section « ${secLabel} » ajoutée`);
      continue;
    }
    if (pSec && !nSec) {
      changes.add(`Section « ${secLabel} » supprimée`);
      continue;
    }
    if (!pSec || !nSec) continue;

    if (pSec.visible !== nSec.visible || pSec.deleted !== nSec.deleted) {
      changes.add(
        nSec.visible === false || nSec.deleted === true
          ? `Section « ${secLabel} » masquée`
          : `Section « ${secLabel} » réaffichée`
      );
    }

    const pElems = (pSec._elements as Record<string, Record<string, unknown>> | undefined) || {};
    const nElems = (nSec._elements as Record<string, Record<string, unknown>> | undefined) || {};
    const elemKeys = new Set([...Object.keys(pElems), ...Object.keys(nElems)]);

    for (const ek of Array.from(elemKeys)) {
      const pe = pElems[ek] || {};
      const ne = nElems[ek] || {};
      if (JSON.stringify(pe) === JSON.stringify(ne)) continue;

      const isMedia =
        typeof pe.src === 'string' ||
        typeof ne.src === 'string' ||
        ek.includes('img') ||
        ek.includes('image') ||
        pe.mediaType === 'image' ||
        ne.mediaType === 'image';

      if (ne.hidden === true && pe.hidden !== true) {
        changes.add(isMedia ? `Photo supprimée dans « ${secLabel} »` : `Élément supprimé dans « ${secLabel} »`);
      } else if (pe.hidden === true && ne.hidden !== true) {
        changes.add(isMedia ? `Photo restaurée dans « ${secLabel} »` : `Élément restauré dans « ${secLabel} »`);
      } else if (pe.src !== ne.src && typeof ne.src === 'string' && ne.src) {
        changes.add(pe.src ? `Photo modifiée dans « ${secLabel} »` : `Photo ajoutée dans « ${secLabel} »`);
      } else if (pe.text_fr !== ne.text_fr || pe.text_en !== ne.text_en || pe.text !== ne.text) {
        changes.add(`Texte modifié dans « ${secLabel} »`);
      } else {
        changes.add(`Mise en page modifiée dans « ${secLabel} »`);
      }
    }

    // Champs directs de la section (hors _elements)
    const directKeys = new Set([...Object.keys(pSec), ...Object.keys(nSec)]);
    for (const dk of Array.from(directKeys)) {
      if (dk === '_elements' || dk === 'visible' || dk === 'deleted') continue;
      if (JSON.stringify(pSec[dk]) !== JSON.stringify(nSec[dk])) {
        if (dk.includes('image') || dk.includes('bgImage')) {
          changes.add(`Photo modifiée dans « ${secLabel} »`);
        } else if (dk === 'title' || dk === 'subtitle' || dk === 'description' || dk === 'badge' || dk === '_i18n') {
          changes.add(`Texte modifié dans « ${secLabel} »`);
        } else {
          changes.add(`Paramètre modifié dans « ${secLabel} »`);
        }
      }
    }
  }

  if (changes.size === 0) {
    return ['Sauvegarde de la page'];
  }
  return Array.from(changes).slice(0, 5);
}

/**
 * Enregistre l'état précédent d'une page dans `siteWebCms/{pageId}/history`.
 * Conserve au maximum 10 sauvegardes par page. Si 10 sauvegardes existent déjà
 * et qu'aucun `replaceVersionId` n'est fourni, retourne `{ ok: false, full: true, versions }`
 * sans rien écraser.
 */
export async function recordPageHistorySnapshot(
  pageId: string,
  previousPage: CmsPageData,
  options: {
    author: string;
    type: 'manual' | 'auto';
    summary?: string[];
    replaceVersionId?: string;
  }
): Promise<{ ok: boolean; full?: boolean; versions?: PageHistoryVersion[] }> {
  try {
    const db = await getFirestoreDb();
    if (!db) return { ok: false };
    const colRef = db.collection(FIRESTORE_COLLECTION).doc(pageId).collection(HISTORY_SUBCOLLECTION);

    const existingSnap = await colRef.orderBy('createdAt', 'desc').get();
    const existingVersions: PageHistoryVersion[] = existingSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PageHistoryVersion, 'id'>),
    }));

    const createdAt = new Date().toISOString();
    const payload = {
      pageId,
      createdAt,
      author: options.author || 'Administrateur',
      type: options.type,
      summary:
        options.summary && options.summary.length > 0
          ? options.summary
          : existingVersions.length === 0
          ? ['Version initiale']
          : ['Modification enregistrée'],
      pageData: previousPage,
    };

    if (options.replaceVersionId) {
      await colRef.doc(options.replaceVersionId).set(payload);
      return { ok: true };
    }

    if (existingVersions.length >= MAX_HISTORY_VERSIONS) {
      return {
        ok: false,
        full: true,
        versions: existingVersions.slice(0, MAX_HISTORY_VERSIONS),
      };
    }

    await colRef.add(payload);
    return { ok: true };
  } catch (err) {
    console.warn(`[pages-store] recordPageHistorySnapshot error for ${pageId}:`, err);
    return { ok: false };
  }
}

export async function listPageHistory(pageId: string, max = MAX_HISTORY_VERSIONS): Promise<PageHistoryVersion[]> {
  try {
    const db = await getFirestoreDb();
    if (!db) return [];
    const snap = await db
      .collection(FIRESTORE_COLLECTION)
      .doc(pageId)
      .collection(HISTORY_SUBCOLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(max)
      .get();
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PageHistoryVersion, 'id'>),
    }));
  } catch (err) {
    console.warn(`[pages-store] listPageHistory error for ${pageId}:`, err);
    return [];
  }
}

export async function getPageHistoryVersion(pageId: string, versionId: string): Promise<PageHistoryVersion | null> {
  try {
    const db = await getFirestoreDb();
    if (!db) return null;
    const doc = await db
      .collection(FIRESTORE_COLLECTION)
      .doc(pageId)
      .collection(HISTORY_SUBCOLLECTION)
      .doc(versionId)
      .get();
    if (!doc.exists) return null;
    return {
      id: doc.id,
      ...(doc.data() as Omit<PageHistoryVersion, 'id'>),
    };
  } catch (err) {
    console.warn(`[pages-store] getPageHistoryVersion error for ${pageId}/${versionId}:`, err);
    return null;
  }
}
