/**
 * Configuration centralisée du module « Estimation new ».
 * Modifier `ESTIMATION_NEW_LABEL` ici pour renommer l'entrée dans toute l'application
 * (ex. « Estimation 2027 »).
 */
export const ESTIMATION_NEW_LABEL = 'Estimation new';

export const ESTIMATION_NEW_ROUTE = '/admin/estimation-new';

/**
 * Interrupteur de déploiement général (désactivé par défaut jusqu'à validation).
 * Tant qu'il est à `false`, l'accès reste strictement réservé à l'administrateur.
 */
export const ESTIMATION_NEW_ROLLOUT_ENABLED = false;
