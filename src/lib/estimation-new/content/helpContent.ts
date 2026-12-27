export type HelpCategory =
  | 'demarrage'
  | 'dossiers'
  | 'paiements'
  | 'logistique'
  | 'location'
  | 'clients'
  | 'parametres'
  | 'alertes';

export type HelpRoleFilter =
  | 'all'
  | 'admin'
  | 'commercial'
  | 'fournisseur'
  | 'transitaire'
  | 'entrepot'
  | 'client';

export interface SectionHelpEntry {
  title: string;
  role: string;
  whoUsesIt: string;
  whatHappens: string;
  tip?: string;
  category?: HelpCategory;
  roles?: Exclude<HelpRoleFilter, 'all'>[];
}

export interface OptionHelpEntry {
  title?: string;
  text: string;
}

export interface HelpGuideTopic {
  id: string;
  title: string;
  category: HelpCategory;
  roles: Exclude<HelpRoleFilter, 'all'>[];
  summary: string;
  details: string[];
  tip?: string;
}

export const HELP_CATEGORY_LABELS: Record<HelpCategory, string> = {
  demarrage: 'Prise en main',
  dossiers: 'Estimations & dossiers',
  paiements: 'Paiements & marges',
  logistique: 'Fournisseur, transitaire & entrepôt',
  location: 'Location & relouer',
  clients: 'Clients & espace sécurisé',
  parametres: 'Paramètres & règles',
  alertes: 'Notifications & alertes',
};

export const HELP_ROLE_LABELS: Record<HelpRoleFilter, string> = {
  all: 'Tous les rôles',
  admin: 'Administrateur',
  commercial: 'Commercial',
  fournisseur: 'Fournisseur',
  transitaire: 'Transitaire',
  entrepot: 'Entrepôt',
  client: 'Client',
};

/**
 * Single centralized file for all contextual help copy across PixiaTech.
 * Keep every existing key intact so existing components continue to resolve help text cleanly.
 */
export const SECTION_HELP: Record<string, SectionHelpEntry> = {
  'alertes.main': {
    title: 'Centre de notifications (Alertes)',
    category: 'alertes',
    roles: ['admin'],
    role: 'Organise toutes les alertes par thème dans 12 groupes repliables. Chaque événement dispose de trois canaux indépendants : E-mail, SMS et App.',
    whoUsesIt: 'Administrateur PixiaTech (réglages globaux). Les responsables de dossier et clients reçoivent les messages selon ce qui est activé.',
    whatHappens: 'Tout est désactivé par défaut afin qu’aucun message non souhaité ne parte. Vous choisissez librement quoi activer. Chaque modification est enregistrée automatiquement.',
    tip: 'Les marqueurs verts « conseillé » vous aident à repérer les alertes les plus utiles sans rien cocher à votre place.',
  },
  'alertes.group.paiement': {
    title: 'Groupe 1 : Paiement',
    category: 'alertes',
    roles: ['admin', 'commercial', 'client'],
    role: 'Regroupe les alertes liées au règlement : envoi de facture ou lien, paiement confirmé, rappel de solde et expiration après 30 jours.',
    whoUsesIt: 'Clients (reçoivent liens et confirmations), commerciaux et administrateur en copie.',
    whatHappens: 'Les e-mails partent via le serveur SMTP. Les SMS sont facturés à l’unité. Les alertes App s’affichent dans la cloche (et en notifications push après installation PWA).',
  },
  'alertes.group.compte_client': {
    title: 'Groupe 2 : Compte client',
    category: 'alertes',
    roles: ['admin', 'client'],
    role: 'Gère l’annonce d’activation du compte client permanent après le paiement ou la confirmation de commande, avec le lien pour créer ou personnaliser son mot de passe.',
    whoUsesIt: 'Client concerné.',
    whatHappens: 'Lorsque le compte passe de provisoire à actif, le message personnalisé est préparé sur les canaux cochés.',
  },
  'alertes.group.remboursement': {
    title: 'Groupe 3 : Remboursement',
    category: 'alertes',
    roles: ['admin', 'commercial', 'client'],
    role: 'Assure le suivi informatif des remboursements. L’application ne déplace pas d’argent : le virement réel est fait manuellement puis suivi ici.',
    whoUsesIt: 'Client (demande, suivi, signalement), commercial responsable du dossier et administrateur en copie.',
    whatHappens: 'L’acceptation annonce un délai indicatif de 2 à 3 jours ouvrables. Après « Remboursement effectué », sans réaction du client, le dossier se clôture automatiquement au bout de 15 jours — sauf si le client signale ne rien avoir reçu.',
  },
  'alertes.group.fournisseur_commande': {
    title: 'Groupe 4 : Fournisseur et commande',
    category: 'alertes',
    roles: ['admin', 'commercial', 'fournisseur', 'client'],
    role: 'Prévient en cas de retard usine et informe le client lorsque la date de livraison annoncée change.',
    whoUsesIt: 'Équipe interne (retard) et client (changement de date).',
    whatHappens: 'Chaque changement de date et confirmation de dépassement de délai reste horodaté dans l’historique du dossier.',
  },
  'alertes.group.expedition_livraison': {
    title: 'Groupe 5 : Expédition et livraison',
    category: 'alertes',
    roles: ['admin', 'commercial', 'entrepot', 'client'],
    role: 'Suit le colis depuis son départ jusqu’à la remise au client. Inclut le filtre anti-spam des étapes de transit envoyées au client.',
    whoUsesIt: 'Client (suivi clair sans spam), commercial, entrepôt et administrateur.',
    whatHappens: 'Seules les étapes cochées dans le bloc « Étapes de suivi envoyées au client » déclenchent un SMS ou un e-mail lorsque « Nouvelle étape de suivi colis » est actif.',
  },
  'alertes.group.relation_client': {
    title: 'Groupe 6 : Relation client',
    category: 'alertes',
    roles: ['admin', 'commercial', 'client'],
    role: 'Rassemble les rappels d’appels internes et le message envoyé automatiquement si le client est occupé ou ne répond pas.',
    whoUsesIt: 'Commercial / administrateur (rappel interne) et client (message d’appel manqué).',
    whatHappens: 'L’envoi automatique « injoignable » ne se déclenche jamais pour les autres résultats d’appel (pas intéressé, faux numéro, etc.).',
  },
  'alertes.group.estimations_commercial': {
    title: 'Groupe 7 : Estimations et suivi commercial',
    category: 'alertes',
    roles: ['admin', 'commercial', 'client'],
    role: 'Couvre la vie commerciale des devis : création, envoi, ouverture client, nouvelles versions, acceptation, refus, réassignation et demandes « Racheter / Relouer ».',
    whoUsesIt: 'Commercial responsable, administrateur en copie et client pour les étapes externes.',
    whatHappens: 'Permet de réagir vite lorsqu’un client ouvre un devis ou demande une nouvelle vente ou location depuis son historique.',
  },
  'alertes.group.location_prolongations': {
    title: 'Groupe 8 : Location et prolongations',
    category: 'alertes',
    roles: ['admin', 'commercial', 'client'],
    role: 'Centralise le parcours de prolongation (blocage exclusif 24 h, vérification bancaire manuelle, paiement tardif), les conflits de disponibilité et les rappels de retour.',
    whoUsesIt: 'Client, commercial et administrateur.',
    whatHappens: 'Un conflit détecte automatiquement tout chevauchement de location (« déjà loué ») avant validation ou prolongation.',
  },
  'alertes.group.qualite_entrepot': {
    title: 'Groupe 9 : Contrôle qualité et entrepôt',
    category: 'alertes',
    roles: ['admin', 'commercial', 'entrepot'],
    role: 'Relie l’équipe entrepôt et le commercial pour les contrôles entrepôt, la préparation avant départ et l’état des retours de location.',
    whoUsesIt: 'Entrepôt, commercial et administrateur.',
    whatHappens: 'Un défaut signalé avant livraison bloque le départ et alerte immédiatement l’administrateur.',
  },
  'alertes.group.retractation_litiges': {
    title: 'Groupe 10 : Rétractation, retours et litiges',
    category: 'alertes',
    roles: ['admin', 'commercial', 'client'],
    role: 'Suit le délai légal de rétractation de 14 jours dès la livraison, l’archivage automatique dans « Mes commandes » et les litiges.',
    whoUsesIt: 'Client, commercial et administrateur.',
    whatHappens: 'Une fois les 14 jours écoulés (ou la location terminée), la commande passe en archive et reste accessible avec sa facture PDF et le bouton « Racheter / Relouer ».',
  },
  'alertes.group.validations_securite': {
    title: 'Groupe 11 : Validations internes et sécurité',
    category: 'alertes',
    roles: ['admin', 'commercial'],
    role: 'Regroupe les alertes de marge/acompte (orange et rouge), les demandes de dérogation administrateur, les expéditions forcées et les refus d’accès.',
    whoUsesIt: 'Administrateur et commerciaux concernés.',
    whatHappens: 'Aucune donnée sensible de marge ou d’achat n’est jamais envoyée vers un client, fournisseur ou transitaire.',
  },
  'alertes.group.admin_maintenance': {
    title: 'Groupe 12 : Administration et maintenance',
    category: 'alertes',
    roles: ['admin'],
    role: 'Trace les nettoyages automatiques, mises à la corbeille, restaurations, suppressions définitives et campagnes groupées de relance.',
    whoUsesIt: 'Administrateur uniquement.',
    whatHappens: 'Fournit un récapitulatif clair des opérations d’entretien et de sécurité effectuées sur les dossiers.',
  },
  'remboursement.main': {
    title: 'Suivi du remboursement',
    category: 'paiements',
    roles: ['admin', 'commercial', 'client'],
    role: 'Panneau dédié, séparé de la facturation, pour suivre l’état informatif d’un remboursement manuel. Aucun virement bancaire n’est déclenché automatiquement.',
    whoUsesIt: 'Client (peut demander un remboursement ou signaler ne rien avoir reçu), commercial responsable et administrateur.',
    whatHappens: 'Le commercial effectue le virement depuis la banque, puis passe l’état à « Effectué ». Sans réaction du client sous 15 jours, l’état se clôture automatiquement — sauf signalement de non-réception.',
  },
  'settings.general': {
    title: 'Réglages généraux',
    category: 'parametres',
    roles: ['admin'],
    role: 'Définit le mode de calcul des délais, les délais par défaut (fournisseur, transitaire, PixiaTech, marge client), les seuils de marge, l’entrepôt, l’aide contextuelle et la préparation mobile (PWA).',
    whoUsesIt: 'Administrateur.',
    whatHappens: 'Toute modification s’enregistre immédiatement et sert de base aux nouvelles commandes.',
  },
  'settings.warehouse': {
    title: 'Entreprise & entrepôt PixiaTech',
    category: 'parametres',
    roles: ['admin'],
    role: 'Renseigne le nom et l’adresse officielle de réception utilisée pour vos livraisons fournisseurs et transitaires.',
    whoUsesIt: 'Administrateur uniquement pour la modification ; visible dans le suivi entrepôt et les documents transmis.',
    whatHappens: 'Les nouvelles fiches PDF, bons de préparation et instructions d’acheminement reprennent immédiatement cette adresse.',
  },
  'settings.lead_times': {
    title: 'Calcul des délais',
    category: 'parametres',
    roles: ['admin'],
    role: 'Fixe la durée de validité d’une estimation non réglée et les délais de référence (fournisseur, transitaire, PixiaTech, marge de sécurité client).',
    whoUsesIt: 'Administrateur.',
    whatHappens: 'Le délai total affiché au client est additionné automatiquement. Si un fournisseur ou transitaire dépasse son seuil, une alerte de retard apparaît sur la ligne concernée.',
    tip: 'Passez en « Jours ouvrés » pour exclure automatiquement les week-ends et jours fériés français.',
  },
  'settings.margins': {
    title: 'Calcul des marges et seuils d’acompte',
    category: 'parametres',
    roles: ['admin'],
    role: 'Définit les paliers de risque (Rouge = validation admin obligatoire, Orange = confirmation requise, Sans alerte) basés sur le taux de couverture du coût d’achat.',
    whoUsesIt: 'Administrateur uniquement. Les commerciaux ne voient jamais ni prix d’achat, ni marge exacte, ni valeur précise des seuils.',
    whatHappens: 'Si un acompte ou une remise fait passer le dossier en zone rouge, l’envoi de la facture/lien et le bouton « Virement reçu » sont bloqués jusqu’à décision d’un administrateur.',
    tip: 'Les pourcentages sont calculés côté serveur et arrondis par pas de 5 % pour protéger la confidentialité tarifaire.',
  },
  'settings.show_help': {
    title: 'Aide contextuelle',
    category: 'parametres',
    roles: ['admin', 'commercial', 'fournisseur', 'transitaire', 'entrepot', 'client'],
    role: 'Permet d’afficher ou de masquer tous les petits boutons « i » d’explication présents dans les écrans et réglages.',
    whoUsesIt: 'Utile pour les nouveaux utilisateurs ; peut être désactivé dès que l’équipe maîtrise les écrans.',
    whatHappens: 'Même si les bulles « i » sont désactivées, le guide complet reste toujours accessible depuis l’icône « ? » de la barre du haut et depuis cette section.',
  },
  'settings.arrival_issue': {
    title: 'Problème à l’arrivée',
    category: 'logistique',
    roles: ['admin'],
    role: 'Définit quelles solutions sont proposées au client lorsqu’un problème qualité ou une avarie est signalé à la réception entrepôt.',
    whoUsesIt: 'Administrateur.',
    whatHappens: 'Activez « Refaire une commande » et/ou « Remboursement ». Si les deux sont coupés, le client voit uniquement le message explicatif de l’équipe.',
  },
  'settings.partner_languages': {
    title: 'Langues des comptes partenaires',
    category: 'parametres',
    roles: ['admin'],
    role: 'Attribue une langue par défaut (Français, English ou 中文) à chaque compte fournisseur et transitaire.',
    whoUsesIt: 'Administrateur.',
    whatHappens: 'L’interface du partenaire s’ouvre automatiquement dans sa langue. Les références produits/commandes et l’historique administrateur restent toujours en français.',
  },
  'settings.permissions': {
    title: 'Permissions par défaut (partage)',
    category: 'parametres',
    roles: ['admin'],
    role: 'Détermine quels blocs de chaque dossier sont visibles par les fournisseurs et les transitaires par défaut.',
    whoUsesIt: 'Administrateur uniquement.',
    whatHappens: 'Le serveur filtre strictement chaque fiche selon ces cases. Pour déroger sur une seule commande, utilisez l’interrupteur « Exception » dans la fenêtre de transmission.',
  },
  'settings.access_rules': {
    title: 'Paiements, comptes & visibilité',
    category: 'parametres',
    roles: ['admin'],
    role: 'Regroupe les règles globales de blocage d’expédition si solde impayé, d’activation automatique du compte client et de visibilité commerciale.',
    whoUsesIt: 'Administrateur uniquement.',
    whatHappens: 'Chaque interrupteur modifie immédiatement les contrôles appliqués aux commandes et aux droits commerciaux.',
  },
  'settings.automations': {
    title: 'Automatisations planifiées',
    category: 'parametres',
    roles: ['admin'],
    role: 'Permet de lancer à la main les tâches d’entretien : expiration des estimations échues et envoi groupé des rappels de solde.',
    whoUsesIt: 'Administrateur uniquement.',
    whatHappens: 'Chaque traitement est sans risque en cas de double clic (idempotent) : il ne traite jamais deux fois le même dossier.',
  },
  'settings.pwa': {
    title: 'Application installable & notifications push',
    category: 'parametres',
    roles: ['admin', 'commercial', 'fournisseur', 'transitaire', 'entrepot', 'client'],
    role: 'Permet d’installer PixiaTech sur téléphone ou ordinateur (PWA) et d’activer volontairement les notifications push sur cet appareil.',
    whoUsesIt: 'Tous les utilisateurs.',
    whatHappens: 'L’autorisation de notification n’est jamais demandée au chargement : uniquement lorsque vous l’activez volontairement ici.',
  },
  'dashboard.main': {
    title: 'Tableau des dossiers',
    category: 'dossiers',
    roles: ['admin', 'commercial', 'entrepot', 'fournisseur', 'transitaire', 'client'],
    role: 'Vue centrale regroupant toutes les estimations (EST) et commandes (CMD), séparées entre Vente et Location, et classées par étape.',
    whoUsesIt: 'Administrateur (tout voir), commerciaux (uniquement leurs dossiers affectés), entrepôt, et portails cloisonnés pour fournisseur, transitaire et client.',
    whatHappens: 'Un dossier en attente reste « EST ». Dès validation ou paiement, il devient une commande « CMD ». Chaque action est horodatée dans l’historique administrateur.',
  },
  'dashboard.assignment': {
    title: 'Affectation & dossiers verts « Nouvelle »',
    category: 'dossiers',
    roles: ['admin', 'commercial'],
    role: 'Contrôle quel commercial est responsable de chaque estimation et signale les nouvelles affectations non encore ouvertes.',
    whoUsesIt: 'Administrateur (attribue ou réattribue) et commerciaux (ne voient que les dossiers qui leur sont affectés).',
    whatHappens: 'Lorsqu’un administrateur affecte un dossier à un commercial, la ligne apparaît en vert avec le badge « Nouvelle ». Dès que le commercial ouvre le dossier, la couleur verte disparaît automatiquement.',
    tip: 'Les dossiers « Non attribué » sont visibles uniquement par l’administrateur tant qu’aucun commercial n’a été désigné.',
  },
  'dashboard.rental_alerts': {
    title: 'Alertes fin de location & mode test',
    category: 'location',
    roles: ['admin', 'commercial', 'entrepot'],
    role: 'Repère les locations proches de leur échéance ou en retard de retour, et permet de tester le parcours complet via des dossiers « LOC-TEST-* ».',
    whoUsesIt: 'Administrateur, commercial et entrepôt.',
    whatHappens: 'Les dossiers de test sont exclus des totaux financiers et peuvent passer directement de « Loué » à « Terminée / Archivé » sans bloquer sur un virement.',
  },
  'payment.main': {
    title: 'Facturation, acompte & validation admin',
    category: 'paiements',
    roles: ['admin', 'commercial'],
    role: 'Gère la durée de validité, le mode de règlement (100 % ou acompte + solde), l’envoi du lien sécurisé et la confirmation des virements.',
    whoUsesIt: 'Administrateur et commercial responsable du dossier.',
    whatHappens: 'Si l’acompte passe en zone rouge (prix/acompte trop bas), l’envoi de facture et « Virement reçu » sont verrouillés jusqu’à validation d’un administrateur. En cas de refus, le motif admin s’affiche à la place des boutons d’envoi.',
  },
  'customers.main': {
    title: 'Fichier clients & accès portail',
    category: 'clients',
    roles: ['admin', 'commercial'],
    role: 'Regroupe les fiches clients dédupliquées par e-mail avec leur statut de compte (Provisoire, Compte actif, Désactivé), le bouton « Lien » et l’accès direct à leur « Espace ».',
    whoUsesIt: 'Administrateur et commerciaux (selon le dossier ouvert).',
    whatHappens: 'Un client qui possède uniquement une estimation reste « Provisoire ». Dès qu’une commande confirmée (« CMD- ») ou un paiement validé existe, son compte passe automatiquement à « Compte actif ».',
    tip: 'Cliquer sur l’icône personnage d’une ligne ouvre le fichier clients en plaçant et surlignant ce client directement en bleu en haut de la liste.',
  },
  'history.main': {
    title: 'Historique & traçabilité',
    category: 'dossiers',
    roles: ['admin'],
    role: 'Journal complet et chronologique de toutes les actions effectuées sur les dossiers, prix, statuts, livraisons et décisions.',
    whoUsesIt: 'Administrateur uniquement (strictement protégé côté serveur).',
    whatHappens: 'L’historique reste toujours en français, même lorsqu’un fournisseur ou transitaire agit depuis une interface anglaise ou chinoise.',
  },
  'client.portal': {
    title: 'Espace client sécurisé',
    category: 'clients',
    roles: ['client', 'admin', 'commercial'],
    role: 'Portail privé accessible via lien sécurisé ou compte actif : suivi des estimations, factures PDF, livraisons, codes de remise, litiges et commandes archivées.',
    whoUsesIt: 'Client concerné (et aperçu interne pour l’équipe PixiaTech).',
    whatHappens: 'Les commandes terminées ou archivées restent consultables dans « Mes commandes » avec la facture téléchargeable et le bouton « Racheter » (vente) ou « Relouer » (location).',
  },
  'client.relouer': {
    title: 'Relouer une location archivée',
    category: 'location',
    roles: ['client', 'admin', 'commercial'],
    role: 'Permet de renouveler une location passée (par exemple de 2025 à 2026) en choisissant de nouvelles dates et heures de début et de fin.',
    whoUsesIt: 'Client depuis « Mes commandes », traité ensuite par l’équipe commerciale.',
    whatHappens: 'L’application compare automatiquement les anciens prix avec les tarifs actuels du catalogue afin de signaler toute hausse ou baisse, puis crée une nouvelle estimation « En attente ».',
  },
  'partners.supplier': {
    title: 'Portail Fournisseur',
    category: 'logistique',
    roles: ['fournisseur', 'admin'],
    role: 'Espace cloisonné où le fournisseur consulte uniquement les commandes qui lui sont attribuées et les champs autorisés par l’administrateur.',
    whoUsesIt: 'Fournisseur.',
    whatHappens: 'Le fournisseur peut ouvrir directement chaque dossier pour lire les informations autorisées et mettre à jour l’avancement de préparation sans voir ni marge ni prix client.',
  },
  'partners.forwarder': {
    title: 'Portail Transitaire',
    category: 'logistique',
    roles: ['transitaire', 'admin'],
    role: 'Espace dédié à l’enlèvement et au transport vers l’entrepôt PixiaTech.',
    whoUsesIt: 'Transitaire.',
    whatHappens: 'Le transitaire doit d’abord confirmer l’enlèvement (« En cours »), renseigner le numéro de suivi et la date d’enlèvement avant que le bouton « Livré à l’entrepôt » ne se déverrouille.',
  },
};

export const OPTION_HELP: Record<string, OptionHelpEntry> = {
  // Existing notification & refund options (preserved)
  'alertes.recommended_badge': {
    title: 'Marqueur conseillé',
    text: 'Le marqueur vert « conseillé » guide votre choix sans rien cocher automatiquement. L’administrateur peut l’ajouter ou le retirer sur chaque ligne.',
  },
  'alertes.sms_cost': {
    title: 'Coût des SMS',
    text: 'Chaque SMS envoyé est facturé à l’unité par votre opérateur. Activez-le uniquement sur les alertes vraiment importantes pour le client.',
  },
  'alertes.bulk_all': {
    title: 'Tout activer / désactiver',
    text: 'Active ou coupe d’un coup toutes les cases de la page. Si des SMS sont activés, une confirmation vous est demandée.',
  },
  'alertes.bulk_channel': {
    title: 'Action par canal',
    text: 'Active ou coupe toute une colonne (E-mail, SMS ou App) en un seul clic. La colonne SMS demande toujours une confirmation.',
  },
  'alertes.bulk_group': {
    title: 'Action par groupe',
    text: 'Active ou coupe tous les événements de ce groupe sans toucher aux autres groupes.',
  },
  'alertes.recipient_badge': {
    title: 'Destinataires',
    text: 'Indique qui reçoit le message quand l’événement est activé (Client, Commercial, Entrepôt, Admin en copie, Fournisseur, Transitaire).',
  },
  'alertes.edit_template': {
    title: 'Personnaliser le message',
    text: 'Ouvre le stylo pour modifier l’objet et le texte par canal, avec variables automatiques ({{client}}, {{commande}}, etc.).',
  },
  'alertes.tracking_stages': {
    title: 'Filtre anti-spam de suivi',
    text: 'Cochez uniquement les étapes de transit pour lesquelles le client doit recevoir une alerte. Les cartes vertes sont recommandées.',
  },
  'alertes.toggle_recommended_mode': {
    title: 'Mode édition « conseillé »',
    text: 'Permet à l’administrateur de modifier librement quels événements portent le marqueur vert « conseillé ».',
  },
  'alertes.pwa_install': {
    title: 'Installer sur l’appareil',
    text: 'Sur Android/Chrome, lance l’installation en un clic. Sur iPhone, affiche la marche à suivre (Partager → Sur l’écran d’accueil).',
  },
  'alertes.pwa_notifications': {
    title: 'Notifications push',
    text: 'Prépare l’autorisation de notifications sur cet appareil (HTTPS requis). Aucune demande n’est faite automatiquement au chargement du site.',
  },
  'settings.show_help': {
    title: 'Afficher les bulles « i »',
    text: 'Affiche ou masque tous les petits boutons « i » d’aide contextuelle dans toute l’application. Vous pouvez réactiver l’aide ici ou via l’icône « ? » à tout moment.',
  },
  'remboursement.manual_notice': {
    title: 'Virement manuel',
    text: 'Aucun argent ne transite par l’application : vous faites le virement à la main depuis la banque, puis vous mettez à jour l’état ici.',
  },
  'remboursement.client_missing': {
    title: 'Non-réception signalée',
    text: 'Signale que le virement n’est pas arrivé sur le compte du client. Cela alerte le responsable et bloque la clôture automatique des 15 jours.',
  },
  'remboursement.auto_close': {
    title: 'Clôture automatique (15 j)',
    text: 'Sans réaction du client 15 jours après le passage à « Effectué », l’état passe automatiquement à « Remboursé ».',
  },

  // New SettingsDrawer General options
  'settings.warehouse_name': {
    title: 'Nom de l’entrepôt',
    text: 'Nom affiché aux fournisseurs, transitaires et sur les fiches PDF comme lieu officiel de réception.',
  },
  'settings.warehouse_address': {
    title: 'Adresse complète',
    text: 'Adresse postale complète utilisée pour les instructions de livraison et le contrôle entrepôt.',
  },
  'settings.calendar_mode': {
    title: 'Jours calendaires vs ouvrés',
    text: 'En jours calendaires, tous les jours comptent. En jours ouvrés, les week-ends et jours fériés français sont exclus automatiquement du calcul des dates.',
  },
  'settings.validity_days': {
    title: 'Validité d’une estimation',
    text: 'Durée pendant laquelle un devis non payé reste actif. Passé ce délai, l’automatisation d’expiration peut le déplacer vers la corbeille.',
  },
  'settings.lead_supplier': {
    title: 'Seuil fournisseur',
    text: 'Nombre de jours prévus pour la fabrication ou préparation fournisseur. Au-delà, le dossier signale un retard fournisseur.',
  },
  'settings.lead_forwarder': {
    title: 'Seuil transitaire',
    text: 'Durée prévue d’acheminement entre le fournisseur et votre entrepôt. Au-delà, une alerte de retard transitaire s’affiche.',
  },
  'settings.lead_internal': {
    title: 'Seuil PixiaTech',
    text: 'Temps prévu pour le contrôle qualité à l’entrepôt et la livraison finale au client.',
  },
  'settings.client_margin': {
    title: 'Marge de sécurité client',
    text: 'Jours tampons ajoutés discrètement à la date annoncée au client pour absorber les imprévus de transport ou de douane.',
  },
  'settings.lead_total': {
    title: 'Délai total annoncé',
    text: 'Somme automatique des 3 délais de référence et de la marge de sécurité. Elle sert de base aux nouvelles estimations.',
  },
  'settings.margin_base': {
    title: 'Comparaison HT ou TTC',
    text: 'Choisit si le taux de couverture (acompte ou remise ÷ coût d’achat) est comparé en hors taxe (recommandé) ou en TTC.',
  },
  'settings.margin_red': {
    title: 'Zone rouge (validation admin)',
    text: 'En dessous de ce pourcentage, le commercial ne peut ni envoyer le lien/facture ni cliquer sur « Virement reçu » sans accord explicite d’un administrateur.',
  },
  'settings.margin_orange': {
    title: 'Zone orange (confirmation)',
    text: 'Entre le seuil rouge et ce seuil, le commercial voit un avertissement et doit confirmer son action avant de poursuivre.',
  },
  'settings.guide_open': {
    title: 'Guide complet',
    text: 'Ouvre le guide illustré et filtrable par rôle (Admin, Commercial, Fournisseur, Transitaire, Entrepôt, Client) pour retrouver n’importe quelle option.',
  },
  'settings.arrival_reorder': {
    title: 'Option « Refaire une commande »',
    text: 'Si activé, le client confronté à un défaut à l’arrivée peut demander la relance d’un nouveau lot.',
  },
  'settings.arrival_refund': {
    title: 'Option « Remboursement »',
    text: 'Si activé, le client peut ouvrir une demande de remboursement informatif de son acompte encaissé.',
  },
  'settings.partner_language_select': {
    title: 'Langue du partenaire',
    text: 'Change la langue d’affichage du portail de ce partenaire uniquement (FR / EN / 中文). Vos références et votre historique restent en français.',
  },

  // SettingsDrawer Access & Rules options
  'settings.require_full_payment': {
    title: 'Blocage solde impayé',
    text: 'Empêche de lancer l’expédition finale tant que le solde n’est pas réglé (sauf échéance « à la livraison »). L’admin peut forcer au cas par cas.',
  },
  'settings.activate_on_deposit': {
    title: 'Activation dès l’acompte',
    text: 'Active immédiatement le compte client permanent dès le premier acompte validé (ou à la confirmation de commande CMD-).',
  },
  'settings.commercial_purchase_prices': {
    title: 'Prix d’achat pour commerciaux',
    text: 'Laissez désactivé pour protéger vos coûts fournisseurs. Si activé, les commerciaux peuvent consulter les prix d’achat et marges.',
  },

  // SettingsDrawer Actions options
  'settings.auto_expire': {
    title: 'Expiration des devis échus',
    text: 'Déplace les estimations non payées et dépassées vers la corbeille. Ne désactive un compte provisoire que s’il n’a aucun autre dossier actif ou payé.',
  },
  'settings.auto_balance_reminder': {
    title: 'Rappels de solde groupés',
    text: 'Envoie une relance aux commandes dont l’acompte est déjà payé mais dont le solde reste attendu avant expédition.',
  },

  // Key workflow options across dashboard & drawers
  'payment.deposit_gate': {
    title: 'Validation admin requise',
    text: 'Lorsque l’acompte est trop bas (rouge), l’admin reçoit une demande. Il peut accepter (les boutons réapparaissent) ou refuser avec un message visible par le commercial.',
  },
  'customers.access_status': {
    title: 'Statuts de compte client',
    text: 'Provisoire : estimation non confirmée. Compte actif : commande CMD- confirmée ou paiement reçu. Désactivé : accès coupé manuellement ou après expiration.',
  },
  'customers.link_portal': {
    title: 'Lien & Espace direct',
    text: '« Lien » copie l’URL privée à envoyer au client. « Espace » ouvre directement son portail sécurisé pour vérifier ce qu’il voit.',
  },
  'table.new_green': {
    title: 'Indicateur vert « Nouvelle »',
    text: 'Signale au commercial une estimation nouvellement affectée par l’administrateur. La couleur verte disparaît dès la première ouverture du dossier.',
  },
};

export const HELP_GUIDE_TOPICS: HelpGuideTopic[] = [
  {
    id: 'guide-demarrage',
    title: 'Comprendre EST, CMD et la vue Vente / Location',
    category: 'demarrage',
    roles: ['admin', 'commercial', 'entrepot', 'client'],
    summary: 'Chaque dossier démarre comme une estimation (EST) puis devient une commande (CMD) dès sa validation ou son paiement.',
    details: [
      'Utilisez l’interrupteur Vente / Location pour séparer les achats classiques des locations avec dates et heures.',
      'Les dossiers en attente (EST) n’engagent pas encore de commande fournisseur.',
      'Dès qu’un règlement est confirmé ou une commande validée, la référence passe en CMD- et le compte client devient « Compte actif ».',
      'L’aide contextuelle « i » peut être désactivée à tout moment dans Paramètres → Aide contextuelle ou depuis le bouton en haut de ce guide.',
    ],
    tip: 'Besoin de retrouver une option plus tard ? Cliquez simplement sur l’icône « ? » dans la barre supérieure, même si les bulles « i » sont masquées.',
  },
  {
    id: 'guide-commercial-scope',
    title: 'Visibilité commerciale & badge vert « Nouvelle »',
    category: 'dossiers',
    roles: ['admin', 'commercial'],
    summary: 'Un commercial ne voit que les estimations et commandes que l’administrateur lui a affectées.',
    details: [
      'Les dossiers marqués « Non attribué » restent visibles uniquement par l’administrateur.',
      'Lorsqu’un dossier est attribué ou réattribué à un commercial, sa ligne apparaît en vert avec le badge « Nouvelle ».',
      'Dès que le commercial ouvre la ligne, la fiche détaillée ou le chat, le dossier est marqué comme lu et la couleur verte disparaît définitivement.',
      'En cas de réattribution vers un autre commercial, la couleur verte se réactive pour le nouveau responsable.',
    ],
  },
  {
    id: 'guide-margin-approval',
    title: 'Acompte trop bas & validation administrateur',
    category: 'paiements',
    roles: ['admin', 'commercial'],
    summary: 'Les seuils de marge et d’acompte protègent la rentabilité avant tout envoi de facture ou encaissement simulé.',
    details: [
      'En zone rouge (risque élevé), il est impossible d’envoyer la facture/lien sécurisé ou de cliquer sur « Virement reçu ».',
      'L’administrateur reçoit une notification et peut accepter ou refuser en laissant un message explicatif.',
      'Si l’administrateur refuse, son message s’affiche directement à la place des boutons d’envoi pour informer le commercial (qui doit augmenter la marge ou l’acompte).',
      'Si l’administrateur accepte, les boutons « Envoyer l’email » et « Virement reçu » réapparaissent immédiatement.',
    ],
    tip: 'Les pourcentages exacts et prix d’achat ne sont jamais exposés aux commerciaux : ils sont vérifiés côté serveur et arrondis par pas de 5 %.',
  },
  {
    id: 'guide-payment-flow',
    title: 'Facturation, solde & activation du compte client',
    category: 'paiements',
    roles: ['admin', 'commercial', 'client'],
    summary: 'Suivez les paiements intégraux (100 %) ou en deux temps (acompte + solde) et la preuve de livraison.',
    details: [
      'Réglez la durée de validité d’une estimation (+15 j, +30 j ou réinitialisation) depuis le panneau Facturation & paiement.',
      'Lorsque l’option « Bloquer l’expédition si solde impayé » est active, l’expédition finale reste protégée tant que le solde n’est pas réglé.',
      'Un client qui possède une estimation non confirmée reste « Provisoire » ; dès qu’il obtient une commande CMD- ou un paiement confirmé, son compte passe automatiquement en « Compte actif ».',
      'La preuve de livraison hors ligne (code à 6 chiffres) permet au client de confirmer la réception même sans réseau sur le bon papier.',
    ],
  },
  {
    id: 'guide-refunds',
    title: 'Suivi manuel des remboursements',
    category: 'paiements',
    roles: ['admin', 'commercial', 'client'],
    summary: 'L’application suit l’avancement d’un remboursement mais ne déclenche aucun virement bancaire automatique.',
    details: [
      'Effectuez d’abord le virement réel depuis votre banque, puis passez le statut à « Effectué ».',
      'Sans réaction du client pendant 15 jours, le dossier se clôture automatiquement en « Remboursé ».',
      'Si le client clique sur « Je n’ai rien reçu », le responsable est alerté et la clôture automatique est immédiatement bloquée.',
    ],
  },
  {
    id: 'guide-customers',
    title: 'Fichier clients, lien sécurisé & accès direct',
    category: 'clients',
    roles: ['admin', 'commercial', 'client'],
    summary: 'Retrouvez rapidement un client, copiez son lien privé ou ouvrez son espace pour vérifier ce qu’il voit.',
    details: [
      'Cliquer sur l’icône personnage sur une ligne ouvre le fichier clients avec ce client automatiquement placé en haut et surligné en bleu.',
      'Le bouton « Lien » copie immédiatement l’URL privée du portail client (même pour un client de test LOC-TEST-*).',
      'Le bouton « Espace » ouvre directement sa boîte sécurisée (estimations, commandes actives, factures, commandes archivées et litiges).',
      'Les fiches sont automatiquement dédupliquées par adresse e-mail.',
    ],
  },
  {
    id: 'guide-rental-relouer',
    title: 'Location, mode test & bouton « Relouer »',
    category: 'location',
    roles: ['admin', 'commercial', 'entrepot', 'client'],
    summary: 'Gérez le cycle complet des locations, les retours et le renouvellement avec vérification des prix.',
    details: [
      'Depuis l’onglet « Mes commandes » de l’espace client, une location terminée ou archivée affiche le bouton « Relouer » (au lieu de « Racheter »).',
      'Le client doit obligatoirement choisir ses nouvelles dates et heures de début et de fin (ex. pour relouer en 2026 un matériel loué en 2025).',
      'PixiaTech vérifie automatiquement les tarifs actuels du catalogue et affiche clairement s’ils ont augmenté ou baissé avant de créer la nouvelle estimation en attente.',
      'En « Mode test », les dossiers LOC-TEST-* peuvent passer de « Loué » à « Terminée / Archivé » sans paiement et restent exclus des totaux financiers.',
    ],
    tip: 'Une alerte de fin de location signale les retours proches ou en retard dans la barre dédiée.',
  },
  {
    id: 'guide-supplier-forwarder',
    title: 'Portails Fournisseur, Transitaire & langues',
    category: 'logistique',
    roles: ['admin', 'fournisseur', 'transitaire'],
    summary: 'Chaque partenaire ne voit que ses commandes et les informations autorisées, dans sa langue.',
    details: [
      'Le fournisseur peut ouvrir directement un dossier sans fenêtre bloquante pour consulter les détails autorisés.',
      'Le transitaire doit d’abord passer le dossier « En cours », saisir le numéro de suivi et la date d’enlèvement avant que « Livré à l’entrepôt » se déverrouille.',
      'L’administrateur définit la langue par défaut de chaque fournisseur et transitaire (FR, EN ou 中文) dans Paramètres → Langues des comptes partenaires.',
      'Les références produits/commandes et l’historique administrateur restent toujours en français.',
    ],
  },
  {
    id: 'guide-warehouse',
    title: 'Entrepôt, réception & problème à l’arrivée',
    category: 'logistique',
    roles: ['admin', 'entrepot', 'commercial', 'client'],
    summary: 'Contrôlez la marchandise reçue, gérez les photos de preuve et déclenchez les solutions en cas d’avarie.',
    details: [
      'En cas de défaut signalé à la réception entrepôt, la livraison client et la demande automatique de solde sont bloquées.',
      'Selon vos réglages (Paramètres → Problème à l’arrivée), le client peut se voir proposer « Refaire une commande » et/ou « Remboursement ».',
      'Pour l’expédition finale, joignez la photo du bon signé et du matériel livré et suivez la confirmation du code à 6 chiffres.',
    ],
  },
  {
    id: 'guide-settings-delays',
    title: 'Délais, validité & automatisations',
    category: 'parametres',
    roles: ['admin'],
    summary: 'Paramétrez les durées par défaut et exécutez les tâches de maintenance en toute sécurité.',
    details: [
      'Choisissez entre « Jours calendaires » (7j/7) et « Jours ouvrés » (hors week-ends et jours fériés FR).',
      'Ajustez la validité des estimations et les 3 seuils d’alerte (fournisseur, transitaire, PixiaTech) plus la marge de sécurité client.',
      'Dans l’onglet Actions, « Expiration automatique » met les devis dépassés à la corbeille sans toucher aux comptes possédant une commande active.',
      '« Envoyer les rappels de solde » relance uniquement les commandes dont le solde est encore dû avant expédition.',
    ],
  },
  {
    id: 'guide-permissions-history',
    title: 'Permissions serveur & historique administrateur',
    category: 'parametres',
    roles: ['admin'],
    summary: 'Cloisonnez précisément ce que voit chaque partenaire et conservez une trace fiable de chaque action.',
    details: [
      'Dans Paramètres → Permissions, choisissez les champs visibles par défaut par les fournisseurs et transitaires.',
      'Dans la fenêtre de transmission d’une commande précise, activez « Exception » pour adapter les droits au cas par cas.',
      'L’historique complet (qui a modifié quoi, quand et avec quelle valeur) est réservé exclusivement à l’administrateur et protégé côté serveur.',
    ],
  },
  {
    id: 'guide-notifications-pwa',
    title: 'Centre d’alertes (12 groupes) & application mobile (PWA)',
    category: 'alertes',
    roles: ['admin', 'commercial', 'fournisseur', 'transitaire', 'entrepot', 'client'],
    summary: 'Choisissez finement les alertes E-mail, SMS et App, personnalisez les modèles et installez PixiaTech sur mobile.',
    details: [
      'Tout est désactivé par défaut afin d’éviter les envois accidentels.',
      'Le stylo permet d’éditer l’objet et le corps de chaque message avec des variables automatiques ({{client}}, {{commande}}, etc.).',
      'Pour les colis, le filtre anti-spam limite les SMS/e-mails aux seules étapes de transit cochées.',
      'Dans Paramètres → Application installable & notifications, installez PixiaTech sur Android/Chrome ou iPhone et activez les notifications push uniquement quand vous le décidez.',
    ],
  },
];

export const HELP_STATS = {
  sectionsCount: Object.keys(SECTION_HELP).length,
  optionsCount: Object.keys(OPTION_HELP).length,
  topicsCount: HELP_GUIDE_TOPICS.length,
};
