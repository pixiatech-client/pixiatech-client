import {
  DEFAULT_SETTINGS,
  type NotificationChannel,
  type NotificationTemplateSet,
  type PixiaTechSettings,
} from '@/lib/estimation-new/types/estimation';
import {ALL_CATALOG_EVENTS} from '@/lib/estimation-new/shared/notificationCatalog';

export interface NotificationVariableDef {
  token: string;
  label: string;
  sample: string;
}

export const NOTIFICATION_VARIABLES: readonly NotificationVariableDef[] = [
  {token: '{{client}}', label: 'Nom du client', sample: 'Groupe Horizon Auto'},
  {token: '{{commande}}', label: 'Numéro de commande', sample: 'CMD-2026-0157'},
  {token: '{{date}}', label: 'Date', sample: '19/12/2026'},
  {token: '{{heure}}', label: 'Heure', sample: '14:30'},
  {token: '{{date_appel}}', label: 'Date de l’appel', sample: '20/12/2026'},
  {token: '{{heure_appel}}', label: 'Heure de l’appel', sample: '10:15'},
  {token: '{{montant}}', label: 'Montant', sample: '20 412,00 € TTC'},
  {token: '{{position_colis}}', label: 'Position du colis', sample: 'Douane — Roissy CDG'},
  {
    token: '{{lien_espace}}',
    label: 'Lien espace & mot de passe',
    sample: 'https://pixiatech.fr/?acces=tok-demo#mot-de-passe',
  },
  {
    token: '{{lien_paiement}}',
    label: 'Lien de paiement',
    sample: 'https://pixiatech.fr/payer/cmd-0157',
  },
];

export function renderTemplateWithSample(template: string): string {
  let output = template;
  for (const v of NOTIFICATION_VARIABLES) {
    output = output.split(v.token).join(v.sample);
  }
  return output;
}

export function getDefaultTemplateForEvent(
  eventKey: string,
  eventLabel: string,
): Required<NotificationTemplateSet> {
  switch (eventKey) {
    case 'paiement_demande':
      return {
        email: {
          subject: 'Lien de paiement — {{commande}} ({{montant}})',
          body: 'Bonjour {{client}},\n\nVotre dossier {{commande}} est prêt pour règlement ({{montant}}).\nVous pouvez payer en toute sécurité via ce lien : {{lien_paiement}}\n\nL’équipe PixiaTech',
        },
        sms: {
          body: 'PixiaTech : règlement de {{montant}} pour {{commande}}. Lien : {{lien_paiement}}',
        },
        app: {
          title: 'Lien de paiement envoyé',
          body: '{{client}} · {{commande}} ({{montant}}) — envoyé le {{date}} à {{heure}}.',
        },
      };
    case 'paiement_confirme':
      return {
        email: {
          subject: 'Paiement confirmé — {{commande}}',
          body: 'Bonjour {{client}},\n\nNous confirmons la réception de votre règlement de {{montant}} le {{date}} à {{heure}} pour la commande {{commande}}.\n\nMerci pour votre confiance,\nPixiaTech',
        },
        sms: {
          body: 'PixiaTech : paiement confirmé ({{montant}}) pour {{commande}}. Merci !',
        },
        app: {
          title: 'Paiement confirmé',
          body: '{{client}} a réglé {{montant}} pour {{commande}} le {{date}} à {{heure}}.',
        },
      };
    case 'compte_active':
      return {
        email: {
          subject: 'Bienvenue chez PixiaTech — Votre compte est activé ({{commande}})',
          body: 'Bonjour {{client}},\n\nPixiaTech a bien reçu votre paiement et votre compte a été créé automatiquement.\nVoici le lien pour accéder à votre espace et personnaliser votre mot de passe : {{lien_espace}}\n\nL’équipe PixiaTech',
        },
        sms: {
          body: 'PixiaTech a bien reçu votre paiement ({{commande}}). Votre compte est créé : {{lien_espace}}',
        },
        app: {
          title: 'Compte client activé',
          body: 'L’espace client de {{client}} est actif ({{commande}}). Lien mot de passe transmis.',
        },
      };
    case 'estimation_expiree':
      return {
        email: {
          subject: 'Estimation expirée — {{commande}}',
          body: 'Bonjour {{client}},\n\nLa validité du dossier {{commande}} ({{montant}}) a expiré le {{date}}. Contactez-nous si vous souhaitez recevoir une mise à jour.',
        },
        sms: {
          body: 'PixiaTech : validité expirée pour {{commande}} le {{date}}.',
        },
        app: {
          title: 'Estimation expirée',
          body: '{{client}} · {{commande}} déplacé en corbeille le {{date}}.',
        },
      };
    case 'retard_fournisseur':
      return {
        email: {
          subject: 'Information délai — {{commande}}',
          body: 'Bonjour {{client}},\n\nUn ajustement de délai est en cours sur la commande {{commande}}. Nouvelle date estimée au {{date}}.',
        },
        sms: {
          body: 'PixiaTech : retard signalé sur {{commande}}. Mise à jour au {{date}}.',
        },
        app: {
          title: 'Retard fournisseur signalé',
          body: 'Retard détecté sur {{commande}} ({{client}}) le {{date}} à {{heure}}.',
        },
      };
    case 'date_modifiee':
      return {
        email: {
          subject: 'Mise à jour de date de livraison — {{commande}}',
          body: 'Bonjour {{client}},\n\nLa date prévue de livraison pour la commande {{commande}} a été mise à jour : {{date}} à {{heure}}.',
        },
        sms: {
          body: 'PixiaTech : nouvelle date de livraison pour {{commande}} : {{date}} {{heure}}.',
        },
        app: {
          title: 'Date de livraison modifiée',
          body: '{{commande}} ({{client}}) replanifiée au {{date}} à {{heure}}.',
        },
      };
    case 'expedition_client':
      return {
        email: {
          subject: 'Votre commande {{commande}} est expédiée',
          body: 'Bonjour {{client}},\n\nVotre commande {{commande}} a quitté notre entrepôt le {{date}} à {{heure}}.',
        },
        sms: {
          body: 'PixiaTech : commande {{commande}} expédiée le {{date}}.',
        },
        app: {
          title: 'Expédition vers le client',
          body: '{{commande}} ({{client}}) expédiée le {{date}} à {{heure}}.',
        },
      };
    case 'rappel_solde':
      return {
        email: {
          subject: 'Rappel de solde — {{commande}} ({{montant}})',
          body: 'Bonjour {{client}},\n\nUn solde de {{montant}} reste à régler avant expédition pour la commande {{commande}}.\nLien de paiement : {{lien_paiement}}',
        },
        sms: {
          body: 'PixiaTech : solde de {{montant}} à régler pour {{commande}}. {{lien_paiement}}',
        },
        app: {
          title: 'Rappel de règlement du solde',
          body: '{{client}} · solde {{montant}} attendu pour {{commande}}.',
        },
      };
    case 'livraison_effectuee':
      return {
        email: {
          subject: 'Livraison effectuée — {{commande}}',
          body: 'Bonjour {{client}},\n\nVotre commande {{commande}} a bien été livrée le {{date}} à {{heure}}.',
        },
        sms: {
          body: 'PixiaTech : commande {{commande}} livrée le {{date}} à {{heure}}.',
        },
        app: {
          title: 'Livraison client effectuée',
          body: '{{commande}} ({{client}}) livrée le {{date}} à {{heure}}.',
        },
      };
    case 'rappel_appel_client':
      return {
        email: {
          subject: 'Rappel d’appel client : {{client}} ({{commande}})',
          body: 'Bonjour,\n\nRappel interne : vous devez rappeler {{client}} concernant le dossier {{commande}} le {{date}} à {{heure}}.\n\n(Cette alerte est envoyée uniquement à l’équipe interne.)',
        },
        sms: {
          body: 'Rappel PixiaTech : appeler {{client}} ({{commande}}) le {{date}} à {{heure}}.',
        },
        app: {
          title: 'Rappel d’appel client',
          body: 'Pensez à rappeler {{client}} ({{commande}}) — prévu le {{date}} à {{heure}}.',
        },
      };
    case 'appel_injoignable':
      return {
        email: {
          subject: 'Nous avons tenté de vous joindre — {{commande}}',
          body: 'Bonjour {{client}},\n\nUn conseiller de PixiaTech a tenté de vous joindre le {{date_appel}} à {{heure_appel}} pour valider votre commande numéro {{commande}}.\n\nN’hésitez pas à nous rappeler ou à répondre à cet e-mail dès que vous êtes disponible.\n\nL’équipe PixiaTech',
        },
        sms: {
          body: 'Un conseiller de PixiaTech a tenté de vous joindre le {{date_appel}} à {{heure_appel}} pour valider votre commande numéro {{commande}}.',
        },
        app: {
          title: 'Client injoignable — SMS & e-mail envoyés',
          body: 'Tentative le {{date_appel}} à {{heure_appel}} pour {{client}} ({{commande}}).',
        },
      };
    case 'etape_suivi':
      return {
        email: {
          subject: 'Suivi de votre commande {{commande}} — {{position_colis}}',
          body: 'Bonjour {{client}},\n\nVotre colis pour la commande {{commande}} a atteint une nouvelle étape le {{date}} à {{heure}} : {{position_colis}}.\n\nSuivez votre commande en ligne : {{lien_espace}}',
        },
        sms: {
          body: 'PixiaTech ({{commande}}) : étape {{position_colis}} atteinte le {{date}} à {{heure}}.',
        },
        app: {
          title: 'Nouvelle étape de suivi',
          body: '{{commande}} : {{position_colis}} ({{date}} à {{heure}}).',
        },
      };
    case 'prolongation_location':
      return {
        email: {
          subject: 'Prolongation de location — {{commande}}',
          body: 'Bonjour {{client}},\n\nVotre demande de prolongation pour la location {{commande}} ({{montant}}) a bien été traitée.\nLien de paiement (réservé 24 h) : {{lien_paiement}}',
        },
        sms: {
          body: 'PixiaTech : prolongation {{commande}} ({{montant}}). Paiement 24 h : {{lien_paiement}}',
        },
        app: {
          title: 'Prolongation de location',
          body: '{{client}} · {{commande}} · {{montant}}.',
        },
      };
    case 'remboursement_demande':
      return {
        email: {
          subject: 'Demande de remboursement — {{commande}}',
          body: 'Bonjour,\n\nUne demande de remboursement a été enregistrée pour le client {{client}} ({{commande}}, {{montant}}).\nRappel : le virement bancaire réel est effectué manuellement depuis votre banque.',
        },
        sms: {
          body: 'PixiaTech interne : remboursement demandé pour {{client}} ({{commande}}).',
        },
        app: {
          title: 'Remboursement demandé',
          body: '{{client}} · {{commande}} ({{montant}}) — en attente de validation.',
        },
      };
    case 'remboursement_accepte':
      return {
        email: {
          subject: 'Remboursement accepté — {{commande}}',
          body: 'Bonjour {{client}},\n\nVotre remboursement a été accepté et est en cours de traitement, comptez 2 à 3 jours ouvrables selon la banque et les jours fériés.\n\nCommande concernée : {{commande}} ({{montant}}).\n\nL’équipe PixiaTech',
        },
        sms: {
          body: 'PixiaTech : Votre remboursement a été accepté et est en cours de traitement, comptez 2 à 3 jours ouvrables selon la banque et les jours fériés.',
        },
        app: {
          title: 'Remboursement accepté',
          body: 'Votre remboursement ({{commande}}) a été accepté et est en cours de traitement (2 à 3 jours ouvrables).',
        },
      };
    case 'remboursement_effectue':
      return {
        email: {
          subject: 'Virement de remboursement effectué — {{commande}}',
          body: 'Bonjour {{client}},\n\nNous vous confirmons que le virement de votre remboursement ({{montant}}) pour la commande {{commande}} a bien été effectué le {{date}}.\n\nSi vous ne le recevez pas sous quelques jours ouvrables, vous pouvez nous le signaler depuis votre espace client.',
        },
        sms: {
          body: 'PixiaTech : votre virement de remboursement ({{montant}}, {{commande}}) est parti le {{date}}.',
        },
        app: {
          title: 'Remboursement effectué',
          body: 'Virement envoyé pour {{commande}} ({{montant}}) le {{date}}.',
        },
      };
    case 'remboursement_non_recu':
      return {
        email: {
          subject: 'ALERTE — Remboursement non reçu : {{commande}}',
          body: 'Bonjour,\n\nLe client {{client}} signale ne rien avoir reçu pour le remboursement de la commande {{commande}} ({{montant}}).\nLa clôture automatique de 15 jours est bloquée jusqu’à vérification.',
        },
        sms: {
          body: 'PixiaTech ALERTE : {{client}} signale ne pas avoir reçu le remboursement {{commande}}.',
        },
        app: {
          title: 'Remboursement non reçu (clôture bloquée)',
          body: '{{client}} signale ne rien avoir reçu sur {{commande}}. Clôture auto suspendue.',
        },
      };
    case 'remboursement_clos_auto':
      return {
        email: {
          subject: 'Remboursement clôturé — {{commande}}',
          body: 'Bonjour {{client}},\n\nSans signalement de votre part sous 15 jours après le virement, le remboursement pour la commande {{commande}} est désormais clôturé (statut : Remboursé).',
        },
        sms: {
          body: 'PixiaTech : remboursement {{commande}} clôturé automatiquement (15 j).',
        },
        app: {
          title: 'Remboursement clos automatiquement',
          body: '{{commande}} ({{client}}) passé à « Remboursé » après 15 jours sans réaction.',
        },
      };
    default:
      return {
        email: {
          subject: `${eventLabel} — {{commande}}`,
          body: `Bonjour,\n\nÉvénement « ${eventLabel} » enregistré pour {{client}} ({{commande}}) le {{date}} à {{heure}}.`,
        },
        sms: {
          body: `PixiaTech — ${eventLabel} : {{client}} ({{commande}}) le {{date}} à {{heure}}.`,
        },
        app: {
          title: eventLabel,
          body: `{{client}} · {{commande}} · {{date}} à {{heure}}.`,
        },
      };
  }
}

export function getResolvedTemplate(
  settings: PixiaTechSettings,
  eventKey: string,
  eventLabel: string,
  channel: NotificationChannel,
): {subject?: string; title?: string; body: string; isCustom: boolean} {
  const defaults = getDefaultTemplateForEvent(eventKey, eventLabel);
  const customSet = settings.notificationTemplates?.[eventKey];
  if (channel === 'email') {
    const custom = customSet?.email;
    return {
      subject: custom?.subject ?? defaults.email.subject,
      body: custom?.body ?? defaults.email.body,
      isCustom: Boolean(custom),
    };
  }
  if (channel === 'sms') {
    const custom = customSet?.sms;
    return {
      body: custom?.body ?? defaults.sms.body,
      isCustom: Boolean(custom),
    };
  }
  const custom = customSet?.app;
  return {
    title: custom?.title ?? defaults.app.title,
    body: custom?.body ?? defaults.app.body,
    isCustom: Boolean(custom),
  };
}

export function getAllNotificationEvents(settings: PixiaTechSettings): Array<{
  id: string;
  label: string;
  isCustom: boolean;
}> {
  const builtIn = ALL_CATALOG_EVENTS.map((ev) => ({
    id: ev.id,
    label: ev.label,
    isCustom: false,
  }));

  const custom = (settings.customNotificationEvents ?? []).map((ev) => ({
    id: ev.id,
    label: ev.label,
    isCustom: true,
  }));

  return [...builtIn, ...custom];
}

export function getChannelsForEvent(
  settings: PixiaTechSettings,
  eventId: string,
  isCustom = false,
): NotificationChannel[] {
  if (isCustom) {
    return settings.channelsByCustomEvent?.[eventId] ?? [];
  }
  return (
    settings.channelsByEvent[eventId as keyof typeof settings.channelsByEvent] ??
    DEFAULT_SETTINGS.channelsByEvent[eventId as keyof typeof DEFAULT_SETTINGS.channelsByEvent] ??
    []
  );
}
