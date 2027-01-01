import crypto from 'node:crypto';
import type {NextFunction, Request, Response} from 'express';

export type SessionRole =
  | 'admin'
  | 'commercial'
  | 'entrepot'
  | 'fournisseur'
  | 'transitaire'
  | 'client';

export interface SessionPayload {
  role: SessionRole;
  actorId: string;
  actorName: string;
  actorRoleLabel: string;
  supplierId?: string;
  forwarderId?: string;
  customerId?: string;
  iat: number;
  exp: number;
}

export type AuthenticatedRequest = Request & {session?: SessionPayload};

export const VALID_ROLES: ReadonlySet<SessionRole> = new Set([
  'admin',
  'commercial',
  'entrepot',
  'fournisseur',
  'transitaire',
  'client',
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const BANNED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SESSION_TTL_SECONDS = 12 * 60 * 60;

// Ephemeral in-memory fallback when SESSION_SECRET is unset; never logged or exported.
const SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function isSafeEntityId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_RE.test(value) && !BANNED_KEYS.has(value);
}

export function sanitizeDisplayText(value: unknown, maxLength: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLength);
}

function signSegment(payloadB64: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(payloadB64).digest('base64url');
}

export function signSessionToken(
  input: Omit<SessionPayload, 'iat' | 'exp'>,
): {token: string; session: SessionPayload} {
  const nowSec = Math.floor(Date.now() / 1000);
  const session: SessionPayload = {
    role: input.role,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRoleLabel: input.actorRoleLabel,
    ...(input.supplierId ? {supplierId: input.supplierId} : {}),
    ...(input.forwarderId ? {forwarderId: input.forwarderId} : {}),
    ...(input.customerId ? {customerId: input.customerId} : {}),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sigB64 = signSegment(payloadB64);
  return {token: `${payloadB64}.${sigB64}`, session};
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = signSegment(payloadB64);
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.role !== 'string' || !VALID_ROLES.has(obj.role as SessionRole)) return null;
    if (!isSafeEntityId(obj.actorId)) return null;
    if (typeof obj.exp !== 'number' || !Number.isFinite(obj.exp)) return null;
    if (Math.floor(Date.now() / 1000) > obj.exp) return null;
    if (obj.role === 'fournisseur' && !isSafeEntityId(obj.supplierId)) return null;
    if (obj.role === 'transitaire' && !isSafeEntityId(obj.forwarderId)) return null;
    if (obj.role === 'client' && obj.customerId !== undefined && !isSafeEntityId(obj.customerId)) {
      return null;
    }

    return {
      role: obj.role as SessionRole,
      actorId: obj.actorId,
      actorName: sanitizeDisplayText(obj.actorName, 120, 'Utilisateur'),
      actorRoleLabel: sanitizeDisplayText(obj.actorRoleLabel, 120, obj.role),
      ...(obj.role === 'fournisseur' ? {supplierId: String(obj.supplierId)} : {}),
      ...(obj.role === 'transitaire' ? {forwarderId: String(obj.forwarderId)} : {}),
      ...(obj.role === 'client' && obj.customerId ? {customerId: String(obj.customerId)} : {}),
      iat: typeof obj.iat === 'number' ? obj.iat : 0,
      exp: obj.exp,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9._-]+)$/.exec(header.trim());
  return match ? match[1] : null;
}

export function requireSession(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Session requise.'});
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({error: 'Session invalide ou expirée.'});
    return;
  }
  (req as AuthenticatedRequest).session = session;
  next();
}

export function isInternalRole(role: SessionRole): boolean {
  return role === 'admin' || role === 'commercial' || role === 'entrepot';
}

export const CLIENT_SESSION_COOKIE_NAME = 'pixiatech_client_session';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SCRYPT_KEY_LEN = 64;
const SCRYPT_SALT_BYTES = 16;

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized.length >= 5 && normalized.length <= 254 && EMAIL_RE.test(normalized);
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  const pairs = header.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const rawVal = pair.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function extractClientSessionCookie(req: Request): SessionPayload | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[CLIENT_SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const session = verifySessionToken(rawToken);
  if (!session || session.role !== 'client' || !session.customerId) return null;
  return session;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.get('x-forwarded-proto');
  if (!forwardedProto) return false;
  return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
}

export function setClientSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearClientSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${CLIENT_SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function hashPasswordScrypt(password: string): string {
  const saltHex = crypto.randomBytes(SCRYPT_SALT_BYTES).toString('hex');
  const derivedHex = crypto.scryptSync(password, saltHex, SCRYPT_KEY_LEN).toString('hex');
  return `scrypt:${saltHex}:${derivedHex}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const saltHex = parts[1];
  const expectedHex = parts[2];
  if (!/^[a-f0-9]+$/i.test(saltHex) || !/^[a-f0-9]+$/i.test(expectedHex)) return false;
  if (expectedHex.length !== SCRYPT_KEY_LEN * 2) return false;
  try {
    const derived = crypto.scryptSync(password, saltHex, SCRYPT_KEY_LEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

