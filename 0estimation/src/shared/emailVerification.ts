/**
 * Pure helpers for real-time client email verification and provisional access links.
 * Decoupled from UI and server I/O so they can be unit-tested with node:test.
 */

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeVerificationEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isPlausibleEmail(raw: unknown): boolean {
  const email = normalizeVerificationEmail(raw);
  if (!email || email.length > 254) return false;
  return SIMPLE_EMAIL_RE.test(email);
}

export function isValidHexToken(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-f0-9]{64}$/i.test(raw.trim());
}

export function buildEmailVerificationUrl(baseUrl: string, rawToken: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  return `${cleanBase}/api/client/verify-email?token=${encodeURIComponent(rawToken.trim())}`;
}

export function buildProvisionalPortalUrl(
  baseUrl: string,
  provisionalToken: string,
  dossierNumber?: string,
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const suffix = dossierNumber ? `&dossier=${encodeURIComponent(dossierNumber.trim())}` : '';
  return `${cleanBase}/?acces=${encodeURIComponent(provisionalToken.trim())}${suffix}`;
}

export type EmailVerificationDeliveryMode = 'email' | 'manual_link' | 'already_verified';

export interface EmailVerificationFeedback {
  tone: 'emerald' | 'amber' | 'sky';
  title: string;
  subtitle: string;
}

export function getEmailVerificationFeedback(input: {
  emailVerified: boolean;
  verifiedAutomatically?: boolean;
  deliveryMode?: EmailVerificationDeliveryMode;
  customerCreated?: boolean;
  email?: string;
}): EmailVerificationFeedback | null {
  if (input.emailVerified) {
    if (input.deliveryMode === 'already_verified') {
      return {
        tone: 'emerald',
        title: 'Espace existant déjà vérifié',
        subtitle: input.email
          ? `Le client ${input.email} peut déjà accéder à son espace existant.`
          : 'Ce client dispose déjà d’un compte vérifié.',
      };
    }
    return {
      tone: 'emerald',
      title: input.verifiedAutomatically
        ? 'E-mail vérifié automatiquement'
        : 'E-mail vérifié',
      subtitle: input.customerCreated
        ? 'Le client a confirmé son adresse et son espace provisoire est prêt.'
        : 'Le client a confirmé son adresse et accède à son espace.',
    };
  }

  if (input.deliveryMode === 'email') {
    return {
      tone: 'sky',
      title: input.customerCreated
        ? 'Lien envoyé · Espace provisoire créé'
        : 'Lien envoyé · Espace existant réutilisé',
      subtitle:
        'En attente du clic client. La case « Vérifié » se cochera automatiquement dès confirmation.',
    };
  }

  if (input.deliveryMode === 'manual_link') {
    return {
      tone: 'amber',
      title: input.customerCreated
        ? 'Espace provisoire créé · Lien prêt à envoyer'
        : 'Espace existant réutilisé · Lien prêt à envoyer',
      subtitle:
        'L’envoi e-mail automatique n’est pas configuré ici : copiez le lien ci-dessous et partagez-le au client.',
    };
  }

  return null;
}
