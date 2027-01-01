export type NotificationRecipientBadge =
  | 'Client'
  | 'Commercial'
  | 'Admin en copie'
  | 'Entrepôt'
  | 'Fournisseur'
  | 'Transitaire';

export type NotificationGroupId =
  | 'paiement'
  | 'compte_client'
  | 'remboursement'
  | 'fournisseur_commande'
  | 'expedition_livraison'
  | 'relation_client'
  | 'estimations_commercial'
  | 'location_prolongations'
  | 'qualite_entrepot'
  | 'retractation_litiges'
  | 'validations_securite'
  | 'admin_maintenance';

export interface NotificationCatalogEvent {
  id: string;
  groupId: NotificationGroupId;
  label: string;
  recipients: NotificationRecipientBadge[];
  /** Hint used when rendering the row (e.g. blocks auto-close, SMS cost warning, etc.) */
  note?: string;
}

export interface NotificationGroupDef {
  id: NotificationGroupId;
  number: number;
  title: string;
  description: string;
  helpKey: string;
  events: NotificationCatalogEvent[];
}

export const RECOMMENDED_TRACKING_STAGE_KEYS: readonly string[] = [
  'en_transit',
  'douane',
  'entrepot',
  'en_livraison',
  'livre',
];

/** Default admin-editable list of recommended ("conseillé") notification event IDs. */
export const DEFAULT_RECOMMENDED_NOTIFICATION_EVENTS: readonly string[] = [
  // Groupe 1 : Paiement
  'paiement_demande',
  'paiement_confirme',
  'rappel_solde',
  // Groupe 2 : Compte client
  'compte_active',
  // Groupe 3 : Remboursement
  'remboursement_demande',
  'remboursement_accepte',
  'remboursement_effectue',
  'remboursement_non_recu',
  // Groupe 4 : Fournisseur et commande
  'date_modifiee',
  // Groupe 5 : Expédition et livraison
  'expedition_client',
  'etape_suivi',
  'livraison_effectuee',
  // Groupe 6 : Relation client
  'appel_injoignable',
  // Groupe 8 : Location et prolongations
  'prolongation_approuvee_bloc24h',
  'prolongation_confirmee',
  'location_rappel_debut',
  'location_rappel_fin',
  // Groupe 10 : Rétractation, retours et litiges
  'retractation_debut_14j',
  'litige_ouvert',
  'litige_resolu',
];

export const NOTIFICATION_GROUPS: readonly NotificationGroupDef[] = [
  {
    id: 'paiement',
    number: 1,
    title: 'Paiement',
    description: 'Liens de paiement, confirmations d’encaissement, rappels de solde et expiration des devis.',
    helpKey: 'alertes.group.paiement',
    events: [
      {
        id: 'paiement_demande',
        groupId: 'paiement',
        label: 'Facture / lien de paiement envoyé',
        recipients: ['Client'],
      },
      {
        id: 'paiement_confirme',
        groupId: 'paiement',
        label: 'Paiement confirmé',
        recipients: ['Client', 'Commercial', 'Admin en copie'],
      },
      {
        id: 'rappel_solde',
        groupId: 'paiement',
        label: 'Rappel de règlement du solde',
        recipients: ['Client'],
      },
      {
        id: 'estimation_expiree',
        groupId: 'paiement',
        label: 'Estimation expirée (30 j)',
        recipients: ['Client', 'Commercial'],
      },
    ],
  },
  {
    id: 'compte_client',
    number: 2,
    title: 'Compte client',
    description: 'Activation de l’espace personnel et envoi du lien de personnalisation du mot de passe.',
    helpKey: 'alertes.group.compte_client',
    events: [
      {
        id: 'compte_active',
        groupId: 'compte_client',
        label: 'Compte client activé',
        recipients: ['Client'],
      },
    ],
  },
  {
    id: 'remboursement',
    number: 3,
    title: 'Remboursement',
    description:
      'Suivi informatif uniquement : l’application ne déplace pas d’argent. Le virement est effectué à la main puis suivi ici.',
    helpKey: 'alertes.group.remboursement',
    events: [
      {
        id: 'remboursement_demande',
        groupId: 'remboursement',
        label: 'Remboursement demandé',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'remboursement_accepte',
        groupId: 'remboursement',
        label: 'Remboursement accepté (délai 2 à 3 jours ouvrables)',
        recipients: ['Client'],
      },
      {
        id: 'remboursement_effectue',
        groupId: 'remboursement',
        label: 'Remboursement effectué (virement parti)',
        recipients: ['Client'],
      },
      {
        id: 'remboursement_non_recu',
        groupId: 'remboursement',
        label: 'Client signale ne rien avoir reçu',
        recipients: ['Commercial', 'Admin en copie'],
        note: 'E-mail et App conseillés. Bloque la clôture automatique.',
      },
      {
        id: 'remboursement_clos_auto',
        groupId: 'remboursement',
        label: 'Remboursement clos automatiquement (15 j)',
        recipients: ['Client', 'Commercial'],
        note: 'Passe à « Remboursé » sans réaction du client après 15 jours.',
      },
    ],
  },
  {
    id: 'fournisseur_commande',
    number: 4,
    title: 'Fournisseur et commande',
    description: 'Aléas de fabrication et mises à jour de dates annoncées au client.',
    helpKey: 'alertes.group.fournisseur_commande',
    events: [
      {
        id: 'retard_fournisseur',
        groupId: 'fournisseur_commande',
        label: 'Retard fournisseur signalé',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'date_modifiee',
        groupId: 'fournisseur_commande',
        label: 'Changement de date annoncé au client',
        recipients: ['Client'],
      },
    ],
  },
  {
    id: 'expedition_livraison',
    number: 5,
    title: 'Expédition et livraison',
    description: 'Départ d’entrepôt, étapes de suivi colis (anti-spam) et confirmation de livraison client.',
    helpKey: 'alertes.group.expedition_livraison',
    events: [
      {
        id: 'expedition_client',
        groupId: 'expedition_livraison',
        label: 'Expédition vers le client',
        recipients: ['Client'],
      },
      {
        id: 'etape_suivi',
        groupId: 'expedition_livraison',
        label: 'Nouvelle étape de suivi colis',
        recipients: ['Client'],
        note: 'Filtré par les cartes « Étapes de suivi envoyées au client » ci-dessous.',
      },
      {
        id: 'livraison_effectuee',
        groupId: 'expedition_livraison',
        label: 'Livraison client effectuée',
        recipients: ['Client', 'Commercial', 'Admin en copie'],
      },
    ],
  },
  {
    id: 'relation_client',
    number: 6,
    title: 'Relation client',
    description: 'Rappels d’appels internes et relances automatiques lorsque le client est injoignable.',
    helpKey: 'alertes.group.relation_client',
    events: [
      {
        id: 'rappel_appel_client',
        groupId: 'relation_client',
        label: 'Rappel d’appel client',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'appel_injoignable',
        groupId: 'relation_client',
        label: 'Client injoignable (occupé / répondeur)',
        recipients: ['Client'],
      },
    ],
  },
  {
    id: 'estimations_commercial',
    number: 7,
    title: 'Estimations et suivi commercial',
    description: 'Cycle de vie des devis, versions, acceptations, refus, réassignations et renouvellements.',
    helpKey: 'alertes.group.estimations_commercial',
    events: [
      {
        id: 'estimation_creee',
        groupId: 'estimations_commercial',
        label: 'Nouvelle estimation créée (client ou configurateur)',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'estimation_envoyee',
        groupId: 'estimations_commercial',
        label: 'Estimation envoyée au client',
        recipients: ['Client'],
      },
      {
        id: 'estimation_consultee',
        groupId: 'estimations_commercial',
        label: 'Estimation consultée / ouverte par le client',
        recipients: ['Commercial'],
      },
      {
        id: 'estimation_nouvelle_version',
        groupId: 'estimations_commercial',
        label: 'Nouvelle version d’estimation émise (v2, v3…)',
        recipients: ['Client', 'Commercial'],
      },
      {
        id: 'estimation_acceptee',
        groupId: 'estimations_commercial',
        label: 'Estimation acceptée / passée en « Traité »',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'estimation_refusee',
        groupId: 'estimations_commercial',
        label: 'Client signale « Pas intéressé » / dossier refusé',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'dossier_reassigne',
        groupId: 'estimations_commercial',
        label: 'Dossier réassigné à un autre commercial',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'commande_racheter_creee',
        groupId: 'estimations_commercial',
        label: 'Commande « Racheter » créée depuis un ancien dossier',
        recipients: ['Commercial', 'Admin en copie'],
      },
    ],
  },
  {
    id: 'location_prolongations',
    number: 8,
    title: 'Location et prolongations',
    description: 'Demandes de prolongation, blocages de 24 h, vérifications bancaires, conflits et rappels de retour.',
    helpKey: 'alertes.group.location_prolongations',
    events: [
      {
        id: 'prolongation_location',
        groupId: 'location_prolongations',
        label: 'Demande de prolongation de location reçue',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'prolongation_approuvee_bloc24h',
        groupId: 'location_prolongations',
        label: 'Prolongation approuvée, blocage 24 h activé (lien de paiement)',
        recipients: ['Client'],
      },
      {
        id: 'prolongation_refusee',
        groupId: 'location_prolongations',
        label: 'Prolongation refusée (avec motif)',
        recipients: ['Client'],
      },
      {
        id: 'prolongation_bloc24h_rappel',
        groupId: 'location_prolongations',
        label: 'Blocage 24 h bientôt expiré (rappel 2 h avant libération)',
        recipients: ['Client', 'Admin en copie'],
      },
      {
        id: 'prolongation_bloc24h_expire',
        groupId: 'location_prolongations',
        label: 'Blocage 24 h expiré, créneau libéré',
        recipients: ['Client', 'Commercial'],
      },
      {
        id: 'prolongation_client_paye',
        groupId: 'location_prolongations',
        label: 'Client déclare « J’ai payé » (prolongation)',
        recipients: ['Admin en copie', 'Commercial'],
      },
      {
        id: 'prolongation_confirmee',
        groupId: 'location_prolongations',
        label: 'Prolongation confirmée après validation bancaire',
        recipients: ['Client', 'Commercial'],
      },
      {
        id: 'prolongation_paiement_refuse',
        groupId: 'location_prolongations',
        label: 'Paiement de prolongation refusé / non reçu, créneau libéré',
        recipients: ['Client', 'Commercial'],
      },
      {
        id: 'prolongation_revalidee_manuel',
        groupId: 'location_prolongations',
        label: 'Paiement tardif revalidé manuellement',
        recipients: ['Client', 'Admin en copie'],
      },
      {
        id: 'location_conflit_detecte',
        groupId: 'location_prolongations',
        label: 'Conflit de disponibilité détecté (« déjà loué »)',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'location_rappel_debut',
        groupId: 'location_prolongations',
        label: 'Rappel avant début de location (J-1)',
        recipients: ['Client'],
      },
      {
        id: 'location_rappel_fin',
        groupId: 'location_prolongations',
        label: 'Rappel avant fin de location / retour matériel (J-1 et jour J)',
        recipients: ['Client'],
      },
      {
        id: 'location_retard_retour',
        groupId: 'location_prolongations',
        label: 'Retard de retour de location',
        recipients: ['Client', 'Commercial', 'Admin en copie'],
      },
    ],
  },
  {
    id: 'qualite_entrepot',
    number: 9,
    title: 'Contrôle qualité et entrepôt',
    description: 'Inspections entrepôt à réception et vérifications qualité avant départ et au retour.',
    helpKey: 'alertes.group.qualite_entrepot',
    events: [
      {
        id: 'controle_entrepot_demande',
        groupId: 'qualite_entrepot',
        label: 'Contrôle entrepôt demandé (à réception fournisseur)',
        recipients: ['Entrepôt', 'Commercial'],
      },
      {
        id: 'location_a_inspecter_depart',
        groupId: 'qualite_entrepot',
        label: 'Location à inspecter avant départ',
        recipients: ['Commercial'],
      },
      {
        id: 'materiel_pret_usage',
        groupId: 'qualite_entrepot',
        label: 'Matériel déclaré « Prêt à l’usage »',
        recipients: ['Commercial', 'Entrepôt'],
      },
      {
        id: 'defaut_avant_livraison',
        groupId: 'qualite_entrepot',
        label: 'Défaut signalé avant livraison (bloque le départ)',
        recipients: ['Admin en copie', 'Commercial'],
      },
      {
        id: 'retour_materiel_a_controler',
        groupId: 'qualite_entrepot',
        label: 'Retour matériel à contrôler',
        recipients: ['Entrepôt'],
      },
      {
        id: 'retour_materiel_conforme',
        groupId: 'qualite_entrepot',
        label: 'Retour matériel conforme',
        recipients: ['Commercial'],
      },
      {
        id: 'casse_panne_retour',
        groupId: 'qualite_entrepot',
        label: 'Casse ou panne signalée au retour',
        recipients: ['Admin en copie', 'Commercial'],
      },
    ],
  },
  {
    id: 'retractation_litiges',
    number: 10,
    title: 'Rétractation, retours et litiges',
    description: 'Compte à rebours légal de 14 jours, archivage automatique et gestion des litiges.',
    helpKey: 'alertes.group.retractation_litiges',
    events: [
      {
        id: 'retractation_debut_14j',
        groupId: 'retractation_litiges',
        label: 'Début du délai de rétractation de 14 jours (à la livraison)',
        recipients: ['Client'],
      },
      {
        id: 'retractation_fin_proche',
        groupId: 'retractation_litiges',
        label: 'Fin prochaine du délai de rétractation (J-2)',
        recipients: ['Client'],
      },
      {
        id: 'retractation_ecoulee_archive',
        groupId: 'retractation_litiges',
        label: 'Délai de rétractation écoulé, commande archivée (« Mes commandes »)',
        recipients: ['Client', 'Commercial'],
      },
      {
        id: 'demande_retractation_client',
        groupId: 'retractation_litiges',
        label: 'Demande de rétractation / retour initiée par le client',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'litige_ouvert',
        groupId: 'retractation_litiges',
        label: 'Litige ouvert par le client',
        recipients: ['Commercial', 'Admin en copie'],
      },
      {
        id: 'litige_nouvelle_reponse',
        groupId: 'retractation_litiges',
        label: 'Nouvelle réponse / pièce jointe sur un litige',
        recipients: ['Client', 'Commercial'],
      },
      {
        id: 'litige_resolu',
        groupId: 'retractation_litiges',
        label: 'Litige résolu / clôturé',
        recipients: ['Client', 'Admin en copie'],
      },
    ],
  },
  {
    id: 'validations_securite',
    number: 11,
    title: 'Validations internes et sécurité',
    description: 'Alertes de marge, dérogations administrateur, expéditions forcées et refus d’accès.',
    helpKey: 'alertes.group.validations_securite',
    events: [
      {
        id: 'alerte_risque_marge',
        groupId: 'validations_securite',
        label: 'Alerte risque marge (orange ou rouge) déclenchée',
        recipients: ['Admin en copie'],
      },
      {
        id: 'validation_admin_attente',
        groupId: 'validations_securite',
        label: 'Demande de validation admin en attente (marge, acompte, dérogation)',
        recipients: ['Admin en copie'],
      },
      {
        id: 'validation_admin',
        groupId: 'validations_securite',
        label: 'Validation admin accordée ou refusée',
        recipients: ['Commercial'],
      },
      {
        id: 'expedition_forcee_solde_impaye',
        groupId: 'validations_securite',
        label: 'Expédition forcée par l’admin malgré solde impayé',
        recipients: ['Admin en copie', 'Commercial'],
      },
      {
        id: 'acces_refuse_ressource',
        groupId: 'validations_securite',
        label: 'Accès refusé à une ressource non autorisée',
        recipients: ['Admin en copie'],
        note: 'Optionnel — destiné à l’administrateur uniquement.',
      },
    ],
  },
  {
    id: 'admin_maintenance',
    number: 12,
    title: 'Administration et maintenance',
    description: 'Opérations de nettoyage, corbeille, restaurations, suppressions définitives et campagnes groupées.',
    helpKey: 'alertes.group.admin_maintenance',
    events: [
      {
        id: 'nettoyage_expirations_effectue',
        groupId: 'admin_maintenance',
        label: 'Nettoyage des estimations expirées effectué',
        recipients: ['Admin en copie'],
      },
      {
        id: 'dossier_corbeille',
        groupId: 'admin_maintenance',
        label: 'Dossier mis à la corbeille',
        recipients: ['Admin en copie'],
      },
      {
        id: 'dossier_restaure',
        groupId: 'admin_maintenance',
        label: 'Dossier restauré depuis la corbeille ou les archives',
        recipients: ['Admin en copie'],
      },
      {
        id: 'dossier_supprime_definitif',
        groupId: 'admin_maintenance',
        label: 'Suppression définitive d’un dossier (trace d’audit)',
        recipients: ['Admin en copie'],
      },
      {
        id: 'rappel_groupe_solde_envoye',
        groupId: 'admin_maintenance',
        label: 'Rappel groupé de solde envoyé (récapitulatif de campagne)',
        recipients: ['Admin en copie'],
      },
    ],
  },
];

export const ALL_CATALOG_EVENTS: readonly NotificationCatalogEvent[] = NOTIFICATION_GROUPS.flatMap(
  (g) => g.events,
);

export const CATALOG_EVENT_ID_SET: ReadonlySet<string> = new Set(
  ALL_CATALOG_EVENTS.map((e) => e.id),
);

export function getCatalogEventById(id: string): NotificationCatalogEvent | undefined {
  return ALL_CATALOG_EVENTS.find((e) => e.id === id);
}

/**
 * Returns an all-disabled map for every catalog event (default rule:
 * everything is disabled until PixiaTech explicitly turns it on).
 */
export function buildAllDisabledChannelsMap(): Record<string, ('email' | 'sms' | 'app')[]> {
  const map: Record<string, ('email' | 'sms' | 'app')[]> = {};
  for (const ev of ALL_CATALOG_EVENTS) {
    map[ev.id] = [];
  }
  return map;
}
