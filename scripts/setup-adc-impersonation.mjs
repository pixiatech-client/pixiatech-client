#!/usr/bin/env node
/**
 * Génère un ADC d'impersonation pour Firebase Admin (Auth + Firestore + Storage).
 *
 * Pourquoi : l'ADC gcloud par défaut est un compte *utilisateur*
 * (`authorized_user`). Firestore l'accepte, mais les API Admin Firebase
 * (Identity Toolkit : cookies de session, listUsers…) le refusent avec
 * `auth/internal-error //cloud.google.com/docs/authentication/adc-troubleshooting/user-creds`.
 *
 * La solution est un ADC standard `impersonated_service_account`, qui échange
 * le jeton utilisateur contre un jeton de compte de service via l'API
 * IAM Credentials. Aucune clé privée n'est créée ni copiée.
 *
 * Prérequis IAM (une seule fois) :
 *   Le compte utilisateur doit avoir `roles/iam.serviceAccountTokenCreator`
 *   sur le compte de service cible. Ce rôle ne donne PAS l'administration du
 *   projet (contrairement à Owner) : il autorise uniquement l'émission de
 *   jetons pour ce compte de service.
 *
 * Usage :
 *   node scripts/setup-adc-impersonation.mjs
 *   node scripts/setup-adc-impersonation.mjs --service-account=sa@projet.iam.gserviceaccount.com
 *   node scripts/setup-adc-impersonation.mjs --source=<adc-utilisateur.json> --out=<sortie.json>
 *   node scripts/setup-adc-impersonation.mjs --no-check
 *
 * Le fichier de sortie contient un refresh token : il reste hors du dépôt et
 * n'est jamais affiché par ce script.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GoogleAuth } from 'google-auth-library';

const DEFAULT_SERVICE_ACCOUNT = 'firebase-adminsdk-fbsvc@pixiatech-client.iam.gserviceaccount.com';
const SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/identitytoolkit',
  'https://www.googleapis.com/auth/userinfo.email',
];

class CliError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CliError';
  }
}

function argValue(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

function defaultSourcePath() {
  const appData = process.env.APPDATA;
  if (appData) return join(appData, 'gcloud', 'application_default_credentials.json');
  const home = process.env.HOME || process.env.USERPROFILE;
  return home ? join(home, '.config', 'gcloud', 'application_default_credentials.json') : '';
}

function defaultOutputPath() {
  const appData = process.env.APPDATA;
  const base = appData || process.env.HOME || process.env.USERPROFILE || process.cwd();
  return join(base, 'pixiatech', 'adc-firebase-admin-impersonated.json');
}

function fail(message) {
  throw new CliError(message);
}

async function main() {
  const sourcePath = argValue('source') || defaultSourcePath();
  const outputPath = argValue('out') || defaultOutputPath();
  const serviceAccount = argValue('service-account') || DEFAULT_SERVICE_ACCOUNT;
  const shouldCheck = !process.argv.includes('--no-check');

  if (!sourcePath || !existsSync(sourcePath)) {
    fail(
      `ADC utilisateur introuvable : ${sourcePath || '(chemin inconnu)'}.\n` +
        'Lancez d’abord `gcloud auth application-default login`, ou passez --source=<fichier>.'
    );
  }

  let source;
  try {
    source = JSON.parse(readFileSync(sourcePath, 'utf8'));
  } catch (error) {
    fail(`Impossible de lire l’ADC source (${sourcePath}) : ${error?.message || error}`);
  }

  if (source.type === 'impersonated_service_account') {
    fail(
      'L’ADC source est déjà un ADC d’impersonation.\n' +
        'Indiquez l’ADC utilisateur gcloud via --source, ou régénérez-le avec `gcloud auth application-default login`.'
    );
  }

  if (source.type !== 'authorized_user' || !source.refresh_token || !source.client_id || !source.client_secret) {
    fail(
      'L’ADC source doit être un compte utilisateur gcloud (`authorized_user` avec refresh_token).\n' +
        'Un compte de service ne doit pas être utilisé comme source d’impersonation.'
    );
  }

  const payload = {
    type: 'impersonated_service_account',
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:generateAccessToken`,
    source_credentials: {
      type: source.type,
      client_id: source.client_id,
      client_secret: source.client_secret,
      refresh_token: source.refresh_token,
    },
  };

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    chmodSync(outputPath, 0o600);
  } catch {
    // Windows : ACL héritée du dossier utilisateur, acceptable.
  }

  console.log('='.repeat(72));
  console.log('PIXIATECH — ADC d’impersonation Firebase Admin');
  console.log('='.repeat(72));
  console.log(`Compte de service cible : ${serviceAccount}`);
  console.log(`Fichier écrit           : ${outputPath}`);
  console.log('Aucune clé privée n’a été créée ; le fichier reste hors du dépôt.');

  if (!shouldCheck) {
    console.log('\nVérification ignorée (--no-check).');
    console.log('Définissez GOOGLE_APPLICATION_CREDENTIALS sur ce fichier, puis `npm run verify:firebase -- --session`.');
    return;
  }

  console.log('\nVérification réelle de l’impersonation…');
  try {
    const auth = new GoogleAuth({ keyFilename: outputPath, scopes: SCOPES });
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    const accessToken = token?.token;
    if (!accessToken) throw new Error('Aucun jeton retourné par l’impersonation.');

    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!res.ok) throw new Error(`tokeninfo a répondu ${res.status}.`);
    const info = await res.json();
    const identity = info.email || '(sans e-mail)';
    const scopes = String(info.scope || '');
    const cloudPlatform = scopes.includes('cloud-platform') || scopes.includes('identitytoolkit');

    if (identity !== serviceAccount) {
      throw new Error(
        `le jeton appartient à « ${identity} » au lieu de « ${serviceAccount} ». ` +
          'Vérifiez le rôle roles/iam.serviceAccountTokenCreator.'
      );
    }
    if (!cloudPlatform) {
      throw new Error('le jeton ne porte pas les scopes Admin attendus.');
    }

    console.log(`PASS  Identité de service confirmée : ${identity}`);
    console.log('PASS  Scopes Admin présents.');
    console.log('\nProchaine étape :');
    console.log(`  GOOGLE_APPLICATION_CREDENTIALS=${outputPath}`);
    console.log('  npm run verify:firebase -- --session');
  } catch (error) {
    const message = error?.message || String(error);
    fail(
      `la vérification de l’impersonation a échoué : ${message}\n` +
        'Vérifiez que l’API iamcredentials.googleapis.com est activée et que votre compte\n' +
        `possède roles/iam.serviceAccountTokenCreator sur ${serviceAccount}.`
    );
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((error) => {
    if (error instanceof CliError) {
      console.error(`ERREUR — ${error.message}`);
    } else {
      console.error('Échec fatal :', error?.message || error);
    }
    // Pas de process.exit(): laisse les sockets HTTP se fermer proprement.
    process.exitCode = 1;
  });
}

export { DEFAULT_SERVICE_ACCOUNT };
