
import admin from "firebase-admin";
import { getApps, initializeApp, cert, applicationDefault, type App, type Credential } from 'firebase-admin/app';
import { getFirestore, type Firestore, FieldValue, Timestamp, AggregateField } from 'firebase-admin/firestore';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { firebaseConfig } from "@/firebase/config";

interface FirebaseAdminServices {
  app: App;
  adminAuth: Auth;
  adminDb: Firestore;
  FieldValue: typeof FieldValue;
  Timestamp: typeof Timestamp;
  AggregateField: typeof AggregateField;
}

export type FirebaseAdminCredentialSource =
  | 'service-account-env'
  | 'service-account-file'
  | 'adc-impersonated'
  | 'adc-user-file'
  | 'adc-default'
  | 'adc-metadata'
  | 'existing-app'
  | 'unresolved';

export interface FirebaseAdminDiagnostics {
  projectId: string | undefined;
  credentialSource: FirebaseAdminCredentialSource;
  /** Chemin du fichier d'identifiants effectivement utilisé (jamais son contenu). */
  credentialPath?: string;
  /**
   * Compte de service ciblé par l'impersonation. Nécessaire aux opérations de
   * signature (custom tokens) et, surtout, pour que `getAccessToken()` renvoie
   * un jeton de service accepté par l'API Identity Toolkit (cookies de session).
   */
  serviceAccountId?: string;
  warnings: string[];
}

/**
 * Erreur d'initialisation Admin SDK. Le `code` est stable et exploitable par
 * l'appelant ; le message ne contient jamais de secret (clé, jeton, contenu ADC).
 */
export class FirebaseAdminInitError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'FirebaseAdminInitError';
    this.code = code;
  }
}

let services: FirebaseAdminServices | null = null;
let diagnostics: FirebaseAdminDiagnostics = {
  projectId: firebaseConfig.projectId,
  credentialSource: 'unresolved',
  warnings: [],
};

/** Informations non sensibles sur les identifiants réellement utilisés. */
export function getFirebaseAdminDiagnostics(): FirebaseAdminDiagnostics {
  return { ...diagnostics, warnings: [...diagnostics.warnings] };
}

/**
 * Détecte une erreur transitoire réseau ou d'authentification locale Admin SDK
 * (hors-ligne, DNS, invalid_grant) afin d'activer un repli gracieux sans
 * bloquer le rendu par un overlay d'erreur ou une 500.
 */
export function isFirestoreFallbackError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code = (error as { code?: unknown } | null)?.code;
  return (
    msg.includes('14 UNAVAILABLE') ||
    msg.includes('16 UNAUTHENTICATED') ||
    msg.includes('4 DEADLINE_EXCEEDED') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ENOTFOUND') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('Name resolution failed') ||
    msg.includes('invalid_grant') ||
    msg.includes('Getting metadata from plugin failed') ||
    msg.includes('Could not load the default credentials') ||
    code === 14 ||
    code === 16 ||
    code === 4 ||
    code === 'unavailable' ||
    code === 'unauthenticated' ||
    code === 'deadline-exceeded'
  );
}

/**
 * Vrai uniquement pour un document réellement absent côté Firestore
 * (gRPC 5 / NOT_FOUND). À ne jamais confondre avec une panne d'authentification.
 */
export function isFirestoreNotFoundError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code = (error as { code?: unknown } | null)?.code;
  return (
    code === 5 ||
    code === 'not-found' ||
    msg.includes('5 NOT_FOUND') ||
    msg.includes('No such document') ||
    msg.includes('Document not found')
  );
}

interface ResolvedCredential {
  credential?: Credential;
  source: FirebaseAdminCredentialSource;
  path?: string;
  warnings: string[];
  projectId?: string;
  serviceAccountId?: string;
}

function readJsonFile(path: string): Record<string, unknown> | null {
  try {
    // `require` dynamique : évite de lier le module `fs` côté client/edge.
    const fs = require('fs') as typeof import('fs');
    if (!fs.existsSync(path)) return null;
    return JSON.parse(fs.readFileSync(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function fileExists(path: string): boolean {
  try {
    const fs = require('fs') as typeof import('fs');
    return fs.existsSync(path);
  } catch {
    return false;
  }
}

/**
 * Extrait l'e-mail du compte de service ciblé par un ADC d'impersonation.
 * Ne lit que le champ `service_account_impersonation_url` (aucun secret).
 */
function extractImpersonationTarget(json: Record<string, unknown>): string | undefined {
  const url = json.service_account_impersonation_url;
  if (typeof url !== 'string') return undefined;
  const match = url.match(/serviceAccounts\/([^/:]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

/**
 * Analyse un fichier d'identifiants (ADC ou compte de service) et renvoie le
 * `Credential` Firebase approprié, sans jamais exposer de secret.
 *
 * Cas `impersonated_service_account` : c'est un ADC standard accepté par
 * Firestore, dont `getAccessToken()` renvoie un jeton du compte de service.
 * C'est indispensable aux API Admin (cookies de session) qui refusent les
 * jetons d'un compte utilisateur.
 */
function resolveAdcFile(
  explicitPath: string,
  expectedProjectId: string | undefined,
  warnings: string[]
): ResolvedCredential {
  const json = readJsonFile(explicitPath);
  if (!json) {
    throw new FirebaseAdminInitError(
      'ADC_FILE_UNREADABLE',
      `GOOGLE_APPLICATION_CREDENTIALS pointe vers un fichier absent ou illisible : ${explicitPath}`
    );
  }

  const type = typeof json.type === 'string' ? json.type : '';
  const fileProjectId = typeof json.project_id === 'string' ? json.project_id : undefined;

  if (fileProjectId && expectedProjectId && fileProjectId !== expectedProjectId) {
    warnings.push(
      `Le fichier d'identifiants cible le projet "${fileProjectId}" alors que l'application attend "${expectedProjectId}".`
    );
  }

  if (type === 'service_account') {
    const fileEmail = typeof json.client_email === 'string' ? json.client_email : '';
    const fileKey = typeof json.private_key === 'string' ? json.private_key.replace(/\\n/g, '\n') : '';
    if (!fileEmail || !fileKey) {
      throw new FirebaseAdminInitError(
        'ADC_SERVICE_ACCOUNT_INVALID',
        'Le fichier de compte de service est incomplet (client_email / private_key manquant).'
      );
    }
    return {
      source: 'service-account-file',
      path: explicitPath,
      projectId: fileProjectId || expectedProjectId,
      serviceAccountId: fileEmail,
      warnings,
      credential: cert({
        projectId: fileProjectId || expectedProjectId,
        clientEmail: fileEmail,
        privateKey: fileKey,
      }),
    };
  }

  if (type === 'impersonated_service_account') {
    const sourceCredentials = json.source_credentials;
    if (!sourceCredentials || typeof sourceCredentials !== 'object') {
      throw new FirebaseAdminInitError(
        'ADC_IMPERSONATION_INVALID',
        "L'ADC d'impersonation ne contient pas de `source_credentials` exploitable."
      );
    }
    const serviceAccountId =
      extractImpersonationTarget(json) || process.env.ADMIN_SERVICE_ACCOUNT_EMAIL;
    if (!serviceAccountId) {
      throw new FirebaseAdminInitError(
        'ADC_IMPERSONATION_NO_TARGET',
        "Impossible de déterminer le compte de service cible de l'impersonation (service_account_impersonation_url)."
      );
    }
    return {
      source: 'adc-impersonated',
      path: explicitPath,
      projectId: fileProjectId || expectedProjectId,
      serviceAccountId,
      warnings,
      // `applicationDefault()` lit GOOGLE_APPLICATION_CREDENTIALS au moment
      // de l'appel et gère nativement l'impersonation.
      credential: applicationDefault(),
    };
  }

  if (type === 'authorized_user' && typeof json.refresh_token !== 'string') {
    throw new FirebaseAdminInitError(
      'ADC_USER_WITHOUT_REFRESH_TOKEN',
      `Le fichier ADC utilisateur ne contient pas de refresh_token : ${explicitPath}`
    );
  }

  warnings.push(
    "ADC utilisateur (authorized_user) : Firestore reste accessible, mais les cookies de session Firebase exigent une identité de service. Lancez `npm run setup:adc-impersonation`."
  );

  return {
    source: 'adc-user-file',
    path: explicitPath,
    projectId: fileProjectId || expectedProjectId,
    serviceAccountId: process.env.ADMIN_SERVICE_ACCOUNT_EMAIL,
    warnings,
    credential: applicationDefault(),
  };
}

/**
 * Résout les identifiants dans un ordre explicite et vérifiable :
 *   1. Variables ADMIN_* (production / compte de service dédié)
 *   2. GOOGLE_APPLICATION_CREDENTIALS (fichier compte de service ou ADC utilisateur)
 *   3. ADC par défaut (gcloud / metadata server)
 *
 * On ne laisse plus l'Admin SDK échouer silencieusement sur un fichier périmé :
 * un fichier déclaré mais absent ou illisible produit une erreur explicite.
 */
function resolveCredential(expectedProjectId: string | undefined): ResolvedCredential {
  const warnings: string[] = [];

  const clientEmail = process.env.ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const envProjectId = process.env.ADMIN_PROJECT_ID;

  if (clientEmail && privateKey) {
    return {
      source: 'service-account-env',
      projectId: envProjectId || expectedProjectId,
      warnings,
      credential: cert({
        projectId: envProjectId || expectedProjectId,
        clientEmail,
        privateKey,
      }),
    };
  }

  if (clientEmail || privateKey) {
    // Configuration partielle : ne pas retomber silencieusement sur ADC.
    warnings.push(
      'ADMIN_CLIENT_EMAIL / ADMIN_PRIVATE_KEY incomplets : variables ignorées, repli sur ADC.'
    );
  }

  const explicitPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (explicitPath) {
    return resolveAdcFile(explicitPath, expectedProjectId, warnings);
  }

  // Aucun chemin explicite : ADC standard (fichier gcloud ou metadata server).
  const appData = process.env.APPDATA;
  const home = process.env.HOME || process.env.USERPROFILE;
  const defaultCandidates = [
    appData ? `${appData}\\gcloud\\application_default_credentials.json` : '',
    home ? `${home}/.config/gcloud/application_default_credentials.json` : '',
  ].filter(Boolean);

  const defaultPath = defaultCandidates.find(fileExists);
  if (defaultPath) {
    return resolveAdcFile(defaultPath, expectedProjectId, warnings);
  }

  return {
    source: process.env.K_SERVICE ? 'adc-metadata' : 'adc-default',
    projectId: expectedProjectId,
    serviceAccountId: process.env.ADMIN_SERVICE_ACCOUNT_EMAIL,
    warnings,
    credential: applicationDefault(),
  };
}

function getFirestoreInstance(app: App): Firestore {
  const db = getFirestore(app);
  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {
    // déjà configuré
  }
  return db;
}

function initializeAdminApp(): FirebaseAdminServices {
  const projectId = process.env.ADMIN_PROJECT_ID || firebaseConfig.projectId;

  if (getApps().length > 0) {
    const defaultApp = getApps()[0];
    if (defaultApp) {
      const existingServiceAccountId =
        typeof defaultApp.options.serviceAccountId === 'string'
          ? defaultApp.options.serviceAccountId
          : undefined;
      diagnostics = {
        projectId,
        credentialSource: 'existing-app',
        serviceAccountId: existingServiceAccountId,
        warnings: [],
      };
      console.log('[Admin SDK] Using existing Firebase app instance.');
      return {
        app: defaultApp,
        adminAuth: getAuth(defaultApp),
        adminDb: getFirestoreInstance(defaultApp),
        FieldValue,
        Timestamp,
        AggregateField,
      };
    }
  }

  let resolved: ResolvedCredential;
  try {
    resolved = resolveCredential(projectId);
  } catch (err) {
    if (err instanceof FirebaseAdminInitError) {
      diagnostics = {
        projectId,
        credentialSource: 'unresolved',
        warnings: [err.message],
      };
      console.error('[Admin SDK] Credential resolution failed:', err.code, err.message);
    }
    throw err;
  }

  diagnostics = {
    projectId,
    credentialSource: resolved.source,
    credentialPath: resolved.path,
    serviceAccountId: resolved.serviceAccountId,
    warnings: resolved.warnings,
  };

  console.log('[Admin SDK] Initializing Admin App...', {
    projectId: projectId ? 'PRESENT' : 'MISSING',
    credentialSource: resolved.source,
    credentialPath: resolved.path ? '[fichier présent]' : undefined,
    serviceAccountId: resolved.serviceAccountId,
    warnings: resolved.warnings.length ? resolved.warnings : undefined,
  });

  try {
    const app = initializeApp({
      credential: resolved.credential ?? applicationDefault(),
      projectId: resolved.projectId || projectId,
      storageBucket: firebaseConfig.storageBucket,
      ...(resolved.serviceAccountId ? { serviceAccountId: resolved.serviceAccountId } : {}),
    });
    console.log('[Admin SDK] Initialized successfully.');
    return {
      app,
      adminAuth: getAuth(app),
      adminDb: getFirestoreInstance(app),
      FieldValue,
      Timestamp,
      AggregateField,
    };
  } catch (error: any) {
    console.error('[Admin SDK] Initialization failed:', error?.code, error?.message);
    throw new FirebaseAdminInitError(
      'ADMIN_INIT_FAILED',
      `Initialisation Firebase Admin impossible : ${error?.message || String(error)}`
    );
  }
}

export function getFirebaseAdmin(): FirebaseAdminServices {
    if (!services) {
        services = initializeAdminApp();
    }
    return services;
}

export async function verifyAdminSession(): Promise<{ ok: boolean; uid?: string; error?: string; status?: number }> {
  try {
    const { adminAuth, adminDb } = getFirebaseAdmin();
    const sessionCookie = (await (await import('next/headers')).cookies()).get('session')?.value;
    if (!sessionCookie) {
      return { ok: false, error: 'Non authentifié', status: 401 };
    }

    const decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    if (!userDoc.exists || userDoc.data()?.role !== 'admin') {
      return { ok: false, error: 'Non autorisé', status: 403 };
    }

    return { ok: true, uid: decoded.uid };
  } catch (err: any) {
    console.error('[verifyAdminSession] Error:', err?.code, err?.message);
    if (err instanceof FirebaseAdminInitError || isFirestoreFallbackError(err)) {
      // Panne d'infrastructure : ce n'est pas une session invalide.
      return { ok: false, error: 'Service temporairement indisponible', status: 503 };
    }
    return { ok: false, error: err.message || 'Erreur d\'authentification', status: 401 };
  }
}
