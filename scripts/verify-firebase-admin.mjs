#!/usr/bin/env node
/**
 * Validation réelle de Firebase Admin SDK pour PIXIATECH.
 *
 * Ce script ne se contente pas d'initialiser le SDK : il effectue des lectures
 * Firestore, vérifie le chemin d'authentification Firebase Auth et l'accès au
 * bucket Storage. Aucun document n'est créé, modifié ou supprimé.
 *
 * Usage :
 *   node scripts/verify-firebase-admin.mjs
 *   node scripts/verify-firebase-admin.mjs --json
 *   node scripts/verify-firebase-admin.mjs --session
 *
 * `--session` ajoute un test réel du parcours serveur de cookie de session :
 * custom token (signé) → ID token (échange REST Auth) → verifyIdToken →
 * createSessionCookie → verifySessionCookie. Aucun mot de passe utilisateur
 * n'est requis, et aucun jeton/cookie n'est affiché.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';

dotenv.config({ path: resolve(process.cwd(), '.env.local'), override: true, quiet: true });

const EXPECTED_PROJECT_ID = process.env.ADMIN_PROJECT_ID || 'pixiatech-client';
const JSON_OUTPUT = process.argv.includes('--json');
const WITH_SESSION = process.argv.includes('--session');

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!JSON_OUTPUT) {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function extractImpersonationTarget(json) {
  const url = json?.service_account_impersonation_url;
  if (typeof url !== 'string') return undefined;
  const match = url.match(/serviceAccounts\/([^/:]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

function resolveCredential() {
  const clientEmail = process.env.ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (clientEmail && privateKey) {
    return {
      credential: cert({ projectId: EXPECTED_PROJECT_ID, clientEmail, privateKey }),
      source: 'service-account-env',
      serviceAccountId: clientEmail,
      identityType: 'service_account',
    };
  }

  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (path) {
    const json = readJson(path);
    if (!json) {
      throw new Error(`Fichier d'identifiants illisible : ${path}`);
    }
    const identityType = typeof json.type === 'string' ? json.type : '(inconnu)';
    if (identityType === 'service_account') {
      const email = typeof json.client_email === 'string' ? json.client_email : undefined;
      const key = typeof json.private_key === 'string' ? json.private_key.replace(/\\n/g, '\n') : '';
      if (!email || !key) throw new Error('Fichier de compte de service incomplet.');
      return {
        credential: cert({
          projectId: json.project_id || EXPECTED_PROJECT_ID,
          clientEmail: email,
          privateKey: key,
        }),
        source: `adc:${path}`,
        serviceAccountId: email,
        identityType,
      };
    }
    return {
      credential: applicationDefault(),
      source: `adc:${path}`,
      serviceAccountId:
        extractImpersonationTarget(json) || process.env.ADMIN_SERVICE_ACCOUNT_EMAIL,
      identityType,
    };
  }

  return {
    credential: applicationDefault(),
    source: 'adc-default',
    serviceAccountId: process.env.ADMIN_SERVICE_ACCOUNT_EMAIL,
    identityType: 'adc-default',
  };
}

function readWebApiKey() {
  if (process.env.NEXT_PUBLIC_FIREBASE_API_KEY) return process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  try {
    const config = readFileSync(resolve(process.cwd(), 'src/firebase/config.ts'), 'utf8');
    const match = config.match(/apiKey["']?\s*[:=]\s*["']([^"']+)["']/);
    return match ? match[1] : undefined;
  } catch {
    return undefined;
  }
}

async function runSessionTest(app) {
  const auth = getAuth(app);
  let users = [];
  try {
    const list = await auth.listUsers(20);
    users = list.users;
    record('Session : listUsers()', true, `${users.length} utilisateur(s)`);
  } catch (error) {
    record('Session : listUsers()', false, error?.code || error?.message || String(error));
    return;
  }
  if (users.length === 0) {
    record('Session : utilisateur disponible', false, 'aucun utilisateur Auth à tester');
    return;
  }

  const selectedEmail = process.env.VERIFY_SESSION_USER_EMAIL;
  const user =
    (selectedEmail && users.find((u) => u.email === selectedEmail)) ||
    users.find((u) => u.email) ||
    users[0];
  const maskedEmail = user.email ? user.email.replace(/^(.).*(@.*)$/, '$1***$2') : '(sans e-mail)';
  record('Session : utilisateur sélectionné', !user.disabled, `${maskedEmail}${user.disabled ? ' (désactivé)' : ''}`);

  let customToken;
  try {
    customToken = await auth.createCustomToken(user.uid);
    record('Session : createCustomToken()', true, 'jeton signé par le compte de service');
  } catch (error) {
    record('Session : createCustomToken()', false, error?.code || error?.message || String(error));
    return;
  }

  const apiKey = readWebApiKey();
  if (!apiKey) {
    record('Session : clé Web publique', false, 'clé API Firebase introuvable');
    return;
  }

  let idToken;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: customToken, returnSecureToken: true }),
      }
    );
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 160);
      throw new Error(`HTTP ${res.status} ${detail}`);
    }
    const data = await res.json();
    idToken = data.idToken;
    if (!idToken) throw new Error('réponse sans idToken');
    record('Session : échange → ID token', true, `jeton reçu (${idToken.length} car.)`);
  } catch (error) {
    record('Session : échange → ID token', false, error?.message || String(error));
    return;
  }

  try {
    const decoded = await auth.verifyIdToken(idToken);
    record('Session : verifyIdToken()', decoded.uid === user.uid, decoded.uid === user.uid ? 'uid conforme' : 'uid différent');
  } catch (error) {
    record('Session : verifyIdToken()', false, error?.code || error?.message || String(error));
    return;
  }

  let sessionCookie;
  try {
    sessionCookie = await auth.createSessionCookie(idToken, { expiresIn: 60 * 60 * 24 * 5 * 1000 });
    record('Session : createSessionCookie()', sessionCookie.length > 0, `cookie créé (${sessionCookie.length} car.)`);
  } catch (error) {
    record('Session : createSessionCookie()', false, error?.code || error?.message || String(error));
    return;
  }

  try {
    const verified = await auth.verifySessionCookie(sessionCookie, true);
    record('Session : verifySessionCookie()', verified.uid === user.uid, verified.uid === user.uid ? 'cookie accepté' : 'uid différent');
  } catch (error) {
    record('Session : verifySessionCookie()', false, error?.code || error?.message || String(error));
  }
}

async function main() {
  const { credential, source, serviceAccountId, identityType } = resolveCredential();
  if (!JSON_OUTPUT) {
    console.log('='.repeat(72));
    console.log('PIXIATECH — vérification Firebase Admin SDK');
    console.log('='.repeat(72));
    console.log(`Projet attendu : ${EXPECTED_PROJECT_ID}`);
    console.log(`Source identifiants : ${source}`);
    console.log(`Type d'identifiant : ${identityType}`);
    console.log(`Compte de service ciblé : ${serviceAccountId || '(non spécifié)'}`);
    console.log('-'.repeat(72));
  }

  const app = initializeApp({
    credential,
    projectId: EXPECTED_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${EXPECTED_PROJECT_ID}.firebasestorage.app`,
    ...(serviceAccountId ? { serviceAccountId } : {}),
  });
  const db = getFirestore(app);

  // 0. Type d'identifiant : les API Admin refusent un compte utilisateur.
  record(
    "Type d'identifiant",
    identityType === 'service_account' || identityType === 'service-account-env' || identityType === 'impersonated_service_account',
    identityType
  );

  // 1. Identité réellement utilisée (jamais de jeton affiché).
  try {
    const token = await app.options.credential.getAccessToken();
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token.access_token)}`
    );
    const info = res.ok ? await res.json() : {};
    const identity = info.email || info.sub || 'identité non exposée';
    const matchesTarget = !serviceAccountId || identity === serviceAccountId;
    record(
      'Identité Google',
      matchesTarget,
      matchesTarget ? identity : `${identity} (attendu : ${serviceAccountId})`
    );
  } catch (error) {
    record('Identité Google', false, error?.message || String(error));
  }

  // 2. Firestore accessible + inventaire.
  let collections = [];
  try {
    const snap = await db.listCollections();
    collections = snap.map((c) => c.id);
    record('Firestore : listCollections()', collections.length > 0, `${collections.length} collection(s)`);
  } catch (error) {
    record('Firestore : listCollections()', false, error?.code || error?.message || String(error));
  }

  // 3. Documents de configuration attendus par l'application.
  const docs = [
    ['settings/main', db.collection('settings').doc('main')],
    ['settings/global (thème)', db.collection('settings').doc('global')],
    ['settings/delivery', db.collection('settings').doc('delivery')],
    ['settings/labor', db.collection('settings').doc('labor')],
    ['settings/pdf', db.collection('settings').doc('pdf')],
    ['settings/wizard', db.collection('settings').doc('wizard')],
  ];
  for (const [label, ref] of docs) {
    try {
      const snap = await ref.get();
      record(`Lecture ${label}`, true, snap.exists ? 'document présent' : 'document absent (lecture OK)');
    } catch (error) {
      record(`Lecture ${label}`, false, error?.code || error?.message || String(error));
    }
  }

  // 4. Collections métier (lecture limitée, aucune écriture).
  const reads = [
    ['products (3 max)', db.collection('products').limit(3).get()],
    ['users (1 max)', db.collection('users').limit(1).get()],
    ['themes (1 max)', db.collection('themes').limit(1).get()],
    ['locations/cities (1 max)', db.collection('cities').limit(1).get()],
  ];
  for (const [label, promise] of reads) {
    try {
      const snap = await promise;
      record(`Lecture ${label}`, true, `${snap.size} document(s)`);
    } catch (error) {
      record(`Lecture ${label}`, false, error?.code || error?.message || String(error));
    }
  }

  // 5. Auth Admin : un cookie bidon doit échouer en auth, pas en invalid_grant.
  try {
    await getAuth(app).verifySessionCookie('invalid-session-cookie', false);
    record('Auth Admin (verifySessionCookie)', false, 'aucune erreur alors que le cookie est invalide');
  } catch (error) {
    const code = String(error?.code || '');
    const credentialError = /invalid_grant|metadata|default credentials/i.test(String(error?.message || ''));
    record(
      'Auth Admin (verifySessionCookie)',
      code.startsWith('auth/') && !credentialError,
      `rejet attendu : ${code || error?.message}`
    );
  }

  // 6. Storage : le bucket doit être joignable (lecture de métadonnées).
  try {
    const bucket = getStorage(app).bucket();
    const [exists] = await bucket.exists();
    record('Storage : bucket', exists, bucket.name);
  } catch (error) {
    record('Storage : bucket', false, error?.code || error?.message || String(error));
  }

  // 7. Parcours réel de session (optionnel, aucune écriture Firestore).
  if (WITH_SESSION) {
    await runSessionTest(app);
  }

  const failed = results.filter((r) => !r.ok);
  if (JSON_OUTPUT) {
    console.log(
      JSON.stringify(
        { projectId: EXPECTED_PROJECT_ID, source, identityType, serviceAccountId, results },
        null,
        2
      )
    );
  } else {
    console.log('-'.repeat(72));
    console.log(
      failed.length === 0
        ? `OK — ${results.length}/${results.length} vérifications réussies.`
        : `ÉCHEC — ${failed.length}/${results.length} vérification(s) en erreur.`
    );
  }
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Échec fatal de la vérification :', error?.code || error?.message || error);
  process.exit(1);
});
