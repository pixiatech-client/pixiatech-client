/**
 * Pure definitions, defaults, sanitization, and variable rendering for PixiaTech client email templates.
 * Shared between server.ts (actual email delivery) and SettingsDrawer (live editing & preview).
 */

export type EmailTemplateId =
  | 'email_verification'
  | 'estimation_pdf'
  | 'magic_link'
  | 'payment_link'
  | 'balance_reminder'
  | 'account_activated';

export interface EmailTemplateVariable {
  key: string;
  label: string;
}

export interface EmailTemplateDefinition {
  id: EmailTemplateId;
  label: string;
  shortLabel: string;
  description: string;
  triggerHint: string;
  activeDelivery: boolean;
  variables: EmailTemplateVariable[];
  sampleValues: Record<string, string>;
  defaultSubject: string;
  defaultBody: string;
  ctaLabel: string;
}

export interface EmailTemplateOverride {
  subject: string;
  body: string;
  updatedAt?: string;
}

export type EmailTemplatesConfig = Record<EmailTemplateId, EmailTemplateOverride>;

export const MAX_EMAIL_SUBJECT_CHARS = 180;
export const MAX_EMAIL_BODY_CHARS = 4000;

export const EMAIL_TEMPLATE_DEFINITIONS: EmailTemplateDefinition[] = [
  {
    id: 'email_verification',
    label: 'Vérification d’e-mail & espace provisoire',
    shortLabel: 'Vérification e-mail',
    description:
      'Envoyé depuis la fiche d’estimation lorsque le conseiller clique sur « Vérifier par e-mail ».',
    triggerHint: 'Envoi automatique lors du clic sur « Vérifier par e-mail » (si RESEND_API_KEY est configurée).',
    activeDelivery: true,
    variables: [
      {key: 'nom_client', label: 'Nom du client'},
      {key: 'numero_dossier', label: 'N° de dossier'},
      {key: 'lien', label: 'Lien de vérification'},
      {key: 'nom_entreprise', label: 'Société émettrice'},
    ],
    sampleValues: {
      nom_client: 'Jean Dupont',
      numero_dossier: 'EST-2026-0172',
      lien: 'https://pixiatech.fr/api/client/verify-email?token=exemple-securise',
      nom_entreprise: 'PixiaTech',
    },
    defaultSubject: 'Confirmez votre e-mail · Dossier {{numero_dossier}} {{nom_entreprise}}',
    defaultBody:
      'Bonjour {{nom_client}},\n\nCliquez sur le lien ci-dessous (valable 48 heures) pour vérifier votre adresse e-mail, suivre votre dossier {{numero_dossier}} et accéder à vos liens de paiement :\n{{lien}}\n\nSi vous n’êtes pas à l’origine de cet échange avec {{nom_entreprise}}, ignorez simplement cet e-mail.',
    ctaLabel: 'Vérifier mon e-mail & accéder à mon espace',
  },
  {
    id: 'estimation_pdf',
    label: 'Envoi du devis / document PDF par e-mail',
    shortLabel: 'Envoi PDF client',
    description:
      'Envoyé depuis la fiche d’estimation ou de commande avec le document PDF officiel en pièce jointe.',
    triggerHint:
      'Envoi depuis le bouton « Envoyer par e-mail » en bas de la fiche (pièce jointe PDF vectorielle).',
    activeDelivery: true,
    variables: [
      {key: 'nom_client', label: 'Nom du client'},
      {key: 'numero_dossier', label: 'N° de dossier'},
      {key: 'montant', label: 'Montant TTC'},
      {key: 'nom_entreprise', label: 'Société émettrice'},
    ],
    sampleValues: {
      nom_client: 'Jean Dupont',
      numero_dossier: 'EST-2026-0172',
      montant: '13 476,00 € TTC',
      nom_entreprise: 'PixiaTech',
    },
    defaultSubject: 'Votre dossier {{numero_dossier}} · {{nom_entreprise}}',
    defaultBody:
      'Bonjour {{nom_client}},\n\nVeuillez trouver en pièce jointe le document PDF correspondant à votre dossier {{numero_dossier}} (montant total : {{montant}}).\n\nN’hésitez pas à répondre directement à cet e-mail pour toute question ou précision complémentaire.\n\nCordialement,\nL’équipe {{nom_entreprise}}',
    ctaLabel: 'Télécharger le document PDF',
  },
  {
    id: 'magic_link',
    label: 'Lien magique de connexion',
    shortLabel: 'Connexion client',
    description:
      'Envoyé lorsqu’un client demande un lien de connexion unique sans mot de passe depuis la boutique.',
    triggerHint: 'Envoi automatique via /api/boutique/send-magic-link.',
    activeDelivery: true,
    variables: [
      {key: 'nom_client', label: 'Nom du client'},
      {key: 'lien', label: 'Lien magique (15 min)'},
      {key: 'nom_entreprise', label: 'Société émettrice'},
    ],
    sampleValues: {
      nom_client: 'Jean Dupont',
      lien: 'https://pixiatech.fr/api/boutique/verify-magic-link?token=exemple-15min',
      nom_entreprise: 'PixiaTech',
    },
    defaultSubject: 'Votre lien de connexion Espace client {{nom_entreprise}}',
    defaultBody:
      'Bonjour {{nom_client}},\n\nCliquez sur ce lien (valable 15 minutes, usage unique) pour accéder à votre espace client {{nom_entreprise}} :\n{{lien}}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.',
    ctaLabel: 'Accéder à mon espace client',
  },
  {
    id: 'payment_link',
    label: 'Demande de paiement & lien sécurisé',
    shortLabel: 'Paiement / Acompte',
    description:
      'Modèle affiché au client lorsqu’une facture d’acompte, de solde ou intégrale est émise avec son lien de paiement.',
    triggerHint: 'Modèle de référence utilisé lors de l’envoi de facture et du lien sécurisé.',
    activeDelivery: false,
    variables: [
      {key: 'nom_client', label: 'Nom du client'},
      {key: 'numero_dossier', label: 'N° de dossier'},
      {key: 'numero_facture', label: 'N° de facture'},
      {key: 'montant', label: 'Montant TTC'},
      {key: 'echeance', label: 'Date limite'},
      {key: 'lien', label: 'Lien d’accès paiement'},
      {key: 'nom_entreprise', label: 'Société émettrice'},
    ],
    sampleValues: {
      nom_client: 'Atelier Lumière',
      numero_dossier: 'EST-2026-0163',
      numero_facture: 'FA-2026-0048',
      montant: '3 490,56 € TTC',
      echeance: '18 janvier 2027',
      lien: 'https://pixiatech.fr/?acces=exemple-espace-client',
      nom_entreprise: 'PixiaTech',
    },
    defaultSubject: 'Votre lien de paiement {{numero_dossier}} · {{montant}}',
    defaultBody:
      'Bonjour {{nom_client}},\n\nVotre facture {{numero_facture}} pour le dossier {{numero_dossier}} est prête.\nMontant à régler : {{montant}}\nÉchéance : {{echeance}}\n\nAccédez à votre espace sécurisé pour consulter la facture, effectuer le virement et déposer votre justificatif de paiement (« J’ai payé ») :\n{{lien}}\n\nMerci pour votre confiance,\nL’équipe {{nom_entreprise}}',
    ctaLabel: 'Consulter la facture & payer',
  },
  {
    id: 'balance_reminder',
    label: 'Rappel de solde avant expédition',
    shortLabel: 'Rappel de solde',
    description:
      'Envoyé pour inviter le client à régler le solde restant dès que la commande est prête à partir.',
    triggerHint: 'Modèle utilisé lors des relances de solde.',
    activeDelivery: false,
    variables: [
      {key: 'nom_client', label: 'Nom du client'},
      {key: 'numero_dossier', label: 'N° de commande'},
      {key: 'montant', label: 'Solde restant TTC'},
      {key: 'lien', label: 'Lien d’accès espace client'},
      {key: 'nom_entreprise', label: 'Société émettrice'},
    ],
    sampleValues: {
      nom_client: 'Brasserie Centrale',
      numero_dossier: 'CMD-2026-0171',
      montant: '7 417,44 € TTC',
      lien: 'https://pixiatech.fr/?acces=exemple-solde',
      nom_entreprise: 'PixiaTech',
    },
    defaultSubject: 'Rappel de solde · Commande {{numero_dossier}} ({{montant}})',
    defaultBody:
      'Bonjour {{nom_client}},\n\nVotre commande {{numero_dossier}} est en cours de préparation. Il reste un solde de {{montant}} à régler avant expédition.\n\nRetrouvez votre facture et déclarez votre virement depuis votre espace :\n{{lien}}\n\nRestant à votre disposition,\nL’équipe {{nom_entreprise}}',
    ctaLabel: 'Régler le solde restant',
  },
  {
    id: 'account_activated',
    label: 'Compte client activé & confirmé',
    shortLabel: 'Compte activé',
    description:
      'Informe le client que son premier paiement a été validé et que son compte provisoire est désormais actif.',
    triggerHint: 'Modèle utilisé lors de l’activation automatique d’un compte client.',
    activeDelivery: false,
    variables: [
      {key: 'nom_client', label: 'Nom du client'},
      {key: 'numero_dossier', label: 'N° de commande'},
      {key: 'lien', label: 'Lien vers l’espace client'},
      {key: 'nom_entreprise', label: 'Société émettrice'},
    ],
    sampleValues: {
      nom_client: 'Groupe Horizon Auto',
      numero_dossier: 'CMD-2026-0174',
      lien: 'https://pixiatech.fr/?espace=client',
      nom_entreprise: 'PixiaTech',
    },
    defaultSubject: 'Votre compte client {{nom_entreprise}} est désormais actif',
    defaultBody:
      'Bonjour {{nom_client}},\n\nNous confirmons la bonne réception de votre paiement pour la commande {{numero_dossier}}. Votre compte client {{nom_entreprise}} est désormais activé définitivement.\n\nVous pouvez suivre la préparation, la livraison et télécharger vos factures à tout moment depuis votre espace :\n{{lien}}\n\nÀ très bientôt,\nL’équipe {{nom_entreprise}}',
    ctaLabel: 'Ouvrir mon espace client',
  },
];

export const EMAIL_TEMPLATE_MAP: Record<EmailTemplateId, EmailTemplateDefinition> =
  Object.fromEntries(EMAIL_TEMPLATE_DEFINITIONS.map((def) => [def.id, def])) as Record<
    EmailTemplateId,
    EmailTemplateDefinition
  >;

export const EMAIL_TEMPLATE_IDS: EmailTemplateId[] = EMAIL_TEMPLATE_DEFINITIONS.map((d) => d.id);

export function createDefaultEmailTemplates(): EmailTemplatesConfig {
  const result = {} as EmailTemplatesConfig;
  for (const def of EMAIL_TEMPLATE_DEFINITIONS) {
    result[def.id] = {
      subject: def.defaultSubject,
      body: def.defaultBody,
    };
  }
  return result;
}

export function normalizeEmailTemplatesConfig(raw: unknown): EmailTemplatesConfig {
  const defaults = createDefaultEmailTemplates();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const source = raw as Record<string, unknown>;
  for (const def of EMAIL_TEMPLATE_DEFINITIONS) {
    const entry = source[def.id];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as {subject?: unknown; body?: unknown; updatedAt?: unknown};
    const subject =
      typeof obj.subject === 'string' && obj.subject.trim()
        ? obj.subject.trim().slice(0, MAX_EMAIL_SUBJECT_CHARS)
        : def.defaultSubject;
    const body =
      typeof obj.body === 'string' && obj.body.trim()
        ? obj.body.trim().slice(0, MAX_EMAIL_BODY_CHARS)
        : def.defaultBody;
    defaults[def.id] = {
      subject,
      body,
      ...(typeof obj.updatedAt === 'string' ? {updatedAt: obj.updatedAt} : {}),
    };
  }
  return defaults;
}

export function resolveEmailTemplate(
  config: Partial<EmailTemplatesConfig> | null | undefined,
  id: EmailTemplateId,
): EmailTemplateOverride {
  const def = EMAIL_TEMPLATE_MAP[id];
  const entry = config?.[id];
  return {
    subject:
      entry && typeof entry.subject === 'string' && entry.subject.trim()
        ? entry.subject.trim()
        : def.defaultSubject,
    body:
      entry && typeof entry.body === 'string' && entry.body.trim()
        ? entry.body.trim()
        : def.defaultBody,
    ...(entry?.updatedAt ? {updatedAt: entry.updatedAt} : {}),
  };
}

export function renderEmailTemplateText(
  template: string,
  values: Record<string, string | undefined>,
): string {
  return template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const val = values[key];
    return typeof val === 'string' ? val : match;
  });
}

export function isEmailTemplateCustomized(
  config: Partial<EmailTemplatesConfig> | null | undefined,
  id: EmailTemplateId,
): boolean {
  const def = EMAIL_TEMPLATE_MAP[id];
  const resolved = resolveEmailTemplate(config, id);
  return resolved.subject.trim() !== def.defaultSubject.trim() || resolved.body.trim() !== def.defaultBody.trim();
}
