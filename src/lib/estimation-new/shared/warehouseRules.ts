import type {PaymentSummary} from '@/lib/estimation-new/utils/commerce';

export type BalanceGroupStatus =
  | 'a_envoyer'
  | 'lien_envoye'
  | 'paiement_declare'
  | 'paye_totalite';

export type WarehouseDeliveryGroupStatus = 'a_preparer' | 'prete' | 'livree';

export interface WarehouseStatusMeta<T extends string> {
  id: T;
  label: string;
  shortLabel: string;
  description: string;
  rgb: string;
  textDark: string;
  textLight: string;
  rank: number;
}

export const BALANCE_GROUP_ORDER: BalanceGroupStatus[] = [
  'a_envoyer',
  'lien_envoye',
  'paiement_declare',
  'paye_totalite',
];

/**
 * Statuts de paiement du solde à l’entrepôt.
 * Volontairement SANS « Acompte encaissé » : l’acompte est déjà réglé avant l’arrivée à l’entrepôt.
 */
export const BALANCE_GROUP_META: Record<BalanceGroupStatus, WarehouseStatusMeta<BalanceGroupStatus>> = {
  a_envoyer: {
    id: 'a_envoyer',
    label: 'À envoyer',
    shortLabel: 'À envoyer',
    description: 'La demande de paiement du solde n’est pas encore partie.',
    rgb: '148, 163, 184',
    textDark: '#cbd5e1',
    textLight: '#475569',
    rank: 0,
  },
  lien_envoye: {
    id: 'lien_envoye',
    label: 'Lien envoyé',
    shortLabel: 'Lien envoyé',
    description: 'Demande de solde transmise au client.',
    rgb: '122, 162, 194',
    textDark: '#a7c6df',
    textLight: '#355c7d',
    rank: 1,
  },
  paiement_declare: {
    id: 'paiement_declare',
    label: 'Paiement déclaré',
    shortLabel: 'Déclaré',
    description: 'Le client a déclaré avoir payé — vérifiez le relevé bancaire.',
    rgb: '164, 146, 188',
    textDark: '#d5b8ff',
    textLight: '#5b4b73',
    rank: 2,
  },
  paye_totalite: {
    id: 'paye_totalite',
    label: 'Payé en totalité',
    shortLabel: 'Payé',
    description: 'Solde encaissé : la livraison client est débloquée.',
    rgb: '134, 173, 148',
    textDark: '#b2d1bd',
    textLight: '#3d634b',
    rank: 3,
  },
};

export const WAREHOUSE_DELIVERY_ORDER: WarehouseDeliveryGroupStatus[] = [
  'a_preparer',
  'prete',
  'livree',
];

export const WAREHOUSE_DELIVERY_META: Record<
  WarehouseDeliveryGroupStatus,
  WarehouseStatusMeta<WarehouseDeliveryGroupStatus>
> = {
  a_preparer: {
    id: 'a_preparer',
    label: 'À préparer',
    shortLabel: 'À préparer',
    description: 'Commande en cours de préparation ou bloquée avant départ.',
    rgb: '198, 164, 118',
    textDark: '#dfc49c',
    textLight: '#7c5c2e',
    rank: 0,
  },
  prete: {
    id: 'prete',
    label: 'Prête à partir',
    shortLabel: 'Prête',
    description: 'Prête pour l’expédition ou en cours de livraison.',
    rgb: '122, 162, 194',
    textDark: '#a7c6df',
    textLight: '#355c7d',
    rank: 1,
  },
  livree: {
    id: 'livree',
    label: 'Livrée',
    shortLabel: 'Livrée',
    description: 'Toutes les expéditions ont été livrées au client.',
    rgb: '134, 173, 148',
    textDark: '#b2d1bd',
    textLight: '#3d634b',
    rank: 2,
  },
};

export const DELIVERY_CODE_MAX_ATTEMPTS = 5;

export type ArrivalIssueSolution = 'reorder' | 'refund';

export interface ArrivalIssueSolutionSettings {
  reorderEnabled: boolean;
  refundEnabled: boolean;
}

export const DEFAULT_ARRIVAL_ISSUE_SOLUTIONS: ArrivalIssueSolutionSettings = {
  reorderEnabled: true,
  refundEnabled: true,
};

export interface WarehouseChannelPrefs {
  email?: boolean;
  sms?: boolean;
  app?: boolean;
}

export type ActiveNotificationChannel = 'email' | 'sms' | 'app';

export interface MinimalOrderForWarehouse {
  mode?: string;
  status?: string;
  paymentStatus?: string;
  paymentRequests?: Array<{
    id?: string;
    kind?: string;
    status?: string;
    amountTTC?: number;
    sentAt?: string;
  }>;
  shipments?: Array<{
    id: string;
    status: string;
    estimatedDeliveryDate?: string;
    estimatedDeliveryDateManual?: boolean;
    internalDeliveryDate?: string;
  }>;
  leadTime?: {
    initialPromisedDate?: string;
    recalculatedClientDate?: string;
    actualClientDeliveryDate?: string;
  };
  deliverAnywayOverride?: {
    status?: 'approved' | 'pending_admin' | 'rejected';
    remainingTTC?: number;
    deadlineDate?: string;
    reason?: string;
    requestedBy?: string;
    authorizedBy?: string;
  } | null;
  arrivalIssue?: {
    active?: boolean;
    reason?: string;
    offeredSolutions?: ArrivalIssueSolution[];
  } | null;
  deliveryProof?: {
    codeHash?: string | null;
    codeSentAt?: string | null;
    attempts?: number;
    locked?: boolean;
    verified?: boolean;
    verifiedAt?: string | null;
    verificationMethod?: 'client_code' | 'offline_code' | 'paper_only' | null;
    status?: 'pending' | 'confirmed' | 'to_verify' | null;
  } | null;
  autoSendBalanceRequest?: boolean;
}

export function deriveBalanceGroupStatus(
  order: MinimalOrderForWarehouse,
  pay?: Pick<PaymentSummary, 'totalTTC' | 'remainingTTC' | 'isFullyPaid'>,
): BalanceGroupStatus {
  const isPaid =
    Boolean(pay?.isFullyPaid) ||
    (pay !== undefined && pay.totalTTC > 0 && pay.remainingTTC <= 0.01) ||
    order.paymentStatus === 'paye';
  if (isPaid) return 'paye_totalite';

  const requests = Array.isArray(order.paymentRequests) ? order.paymentRequests : [];
  if (
    requests.some((r) => r.status === 'declare') ||
    order.paymentStatus === 'paiement_declare'
  ) {
    return 'paiement_declare';
  }
  if (
    requests.some((r) => r.kind === 'solde' && r.status === 'en_attente') ||
    requests.some((r) => r.status === 'en_attente') ||
    order.paymentStatus === 'en_attente'
  ) {
    return 'lien_envoye';
  }
  return 'a_envoyer';
}

export function deriveWarehouseDeliveryGroupStatus(
  order: MinimalOrderForWarehouse,
): WarehouseDeliveryGroupStatus {
  const shipments = Array.isArray(order.shipments) ? order.shipments : [];
  if (shipments.length > 0 && shipments.every((s) => s.status === 'livree')) {
    return 'livree';
  }
  if (
    shipments.some(
      (s) =>
        s.status === 'prete' ||
        s.status === 'expediee' ||
        s.status === 'en_livraison' ||
        s.status === 'livree',
    )
  ) {
    return 'prete';
  }
  return 'a_preparer';
}

export function isBalanceDueForWarehouse(
  order: MinimalOrderForWarehouse,
  pay: Pick<PaymentSummary, 'totalTTC' | 'remainingTTC'>,
): boolean {
  return (order.mode ?? 'vente') === 'vente' && pay.totalTTC > 0 && pay.remainingTTC > 0.01;
}

export function isDeliverAnywayApproved(order: MinimalOrderForWarehouse): boolean {
  return order.deliverAnywayOverride?.status === 'approved';
}

export function isDeliveredWithBalanceDue(
  order: MinimalOrderForWarehouse,
  pay: Pick<PaymentSummary, 'totalTTC' | 'remainingTTC'>,
): boolean {
  if (!isBalanceDueForWarehouse(order, pay)) return false;
  if (isDeliverAnywayApproved(order)) return true;
  const shipments = Array.isArray(order.shipments) ? order.shipments : [];
  return shipments.some((s) => s.status === 'livree');
}

export function canLaunchWarehouseDelivery(
  order: MinimalOrderForWarehouse,
  pay: Pick<PaymentSummary, 'totalTTC' | 'remainingTTC'>,
): {
  allowed: boolean;
  reason?: string;
  isDeliverAnyway: boolean;
  blockedByArrivalIssue: boolean;
} {
  if (order.arrivalIssue?.active) {
    return {
      allowed: false,
      reason: 'Livraison bloquée : un problème à l’arrivée est actif sur ce dossier.',
      isDeliverAnyway: false,
      blockedByArrivalIssue: true,
    };
  }
  if (!isBalanceDueForWarehouse(order, pay)) {
    return {allowed: true, isDeliverAnyway: false, blockedByArrivalIssue: false};
  }
  if (isDeliverAnywayApproved(order)) {
    return {allowed: true, isDeliverAnyway: true, blockedByArrivalIssue: false};
  }
  return {
    allowed: false,
    reason: 'Solde à encaisser : le bouton de livraison reste bloqué tant que le solde n’est pas payé.',
    isDeliverAnyway: false,
    blockedByArrivalIssue: false,
  };
}

export function resolveCustomerActiveChannels(
  prefs?: WarehouseChannelPrefs | null,
): ActiveNotificationChannel[] {
  if (!prefs) {
    // Default legacy client profile has email enabled when preferences were never explicitly disabled.
    return ['email'];
  }
  const active: ActiveNotificationChannel[] = [];
  if (prefs.email) active.push('email');
  if (prefs.sms) active.push('sms');
  if (prefs.app) active.push('app');
  return active;
}

export function formatChannelListFr(channels: ActiveNotificationChannel[]): string {
  const labels: Record<ActiveNotificationChannel, string> = {
    email: 'E-mail',
    sms: 'SMS',
    app: 'Notification téléphone',
  };
  return channels.map((c) => labels[c]).join(', ');
}

export function validateDeliverAnywayInput(input: {
  confirmed: boolean;
  reason: string;
  deadlineDate: string;
}): {valid: boolean; error?: string} {
  if (!input.confirmed) {
    return {
      valid: false,
      error: 'Cochez la confirmation obligatoire avant de livrer avec solde dû.',
    };
  }
  if (!input.reason.trim()) {
    return {
      valid: false,
      error: 'Le motif est obligatoire pour autoriser une livraison sans solde encaissé.',
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.deadlineDate.trim())) {
    return {
      valid: false,
      error: 'Indiquez une date limite de paiement valide.',
    };
  }
  return {valid: true};
}

export interface ShipmentDateSyncResult<
  T extends {
    id: string;
    estimatedDeliveryDate: string;
    estimatedDeliveryDateManual?: boolean;
    internalDeliveryDate?: string;
  },
> {
  shipments: T[];
  syncedCount: number;
  preservedManualIds: string[];
  delayedShipmentIds: string[];
}

/**
 * Fix for Section 9 bug:
 * When the promised client date changes, update `estimatedDeliveryDate` ONLY for shipments
 * whose delivery date was NOT manually edited (`estimatedDeliveryDateManual !== true`).
 * Manually edited dates are preserved verbatim and flagged if later than the promised date.
 */
export function syncShipmentsWithPromisedDate<
  T extends {
    id: string;
    estimatedDeliveryDate: string;
    estimatedDeliveryDateManual?: boolean;
    internalDeliveryDate?: string;
  },
>(shipments: T[], newPromisedDateYmd: string): ShipmentDateSyncResult<T> {
  const target = newPromisedDateYmd.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    return {
      shipments: [...shipments],
      syncedCount: 0,
      preservedManualIds: [],
      delayedShipmentIds: [],
    };
  }
  let syncedCount = 0;
  const preservedManualIds: string[] = [];
  const delayedShipmentIds: string[] = [];

  const next = shipments.map((shp) => {
    if (shp.estimatedDeliveryDateManual) {
      preservedManualIds.push(shp.id);
      if (shp.estimatedDeliveryDate && shp.estimatedDeliveryDate.slice(0, 10) > target) {
        delayedShipmentIds.push(shp.id);
      }
      return {
        ...shp,
        internalDeliveryDate: shp.internalDeliveryDate || target,
      };
    }
    if (shp.estimatedDeliveryDate !== target) {
      syncedCount += 1;
    }
    return {
      ...shp,
      estimatedDeliveryDate: target,
      internalDeliveryDate: target,
    };
  });

  return {shipments: next, syncedCount, preservedManualIds, delayedShipmentIds};
}

export function isShipmentAfterPromisedDate(
  shipmentEstimatedYmd?: string,
  promisedDateYmd?: string,
): boolean {
  const a = (shipmentEstimatedYmd || '').trim().slice(0, 10);
  const b = (promisedDateYmd || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return false;
  return a > b;
}

export function shouldAutoSendBalanceOnArrival(
  order: MinimalOrderForWarehouse,
  pay: Pick<PaymentSummary, 'totalTTC' | 'remainingTTC'>,
): boolean {
  if (order.arrivalIssue?.active) return false;
  if (!isBalanceDueForWarehouse(order, pay)) return false;
  return order.autoSendBalanceRequest === true;
}

export function isDeliveryProofLocked(
  proof?: {attempts?: number; locked?: boolean; verified?: boolean} | null,
): boolean {
  if (!proof || proof.verified) return false;
  return Boolean(proof.locked) || (proof.attempts ?? 0) >= DELIVERY_CODE_MAX_ATTEMPTS;
}

export function normalizeDeliveryCodeInput(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 6);
}

export function getEnabledArrivalIssueSolutions(
  cfg?: Partial<ArrivalIssueSolutionSettings> | null,
): ArrivalIssueSolution[] {
  const reorderEnabled = cfg?.reorderEnabled ?? DEFAULT_ARRIVAL_ISSUE_SOLUTIONS.reorderEnabled;
  const refundEnabled = cfg?.refundEnabled ?? DEFAULT_ARRIVAL_ISSUE_SOLUTIONS.refundEnabled;
  const out: ArrivalIssueSolution[] = [];
  if (reorderEnabled) out.push('reorder');
  if (refundEnabled) out.push('refund');
  return out;
}

export const ARRIVAL_ISSUE_SOLUTION_LABELS: Record<ArrivalIssueSolution, string> = {
  reorder: 'Refaire une commande',
  refund: 'Remboursement',
};

export function buildArrivalIssueClientMessage(input: {
  orderRef: string;
  reason: string;
  solutions: ArrivalIssueSolution[];
}): string {
  const base = `Un problème a été constaté à l’arrivée de votre commande ${input.orderRef} : ${input.reason.trim()}.`;
  if (input.solutions.length === 0) {
    return `${base} Notre équipe vous contactera très rapidement pour convenir de la suite.`;
  }
  const labels = input.solutions.map((s) => ARRIVAL_ISSUE_SOLUTION_LABELS[s]);
  if (labels.length === 1) {
    return `${base} Solution proposée : ${labels[0]}.`;
  }
  return `${base} Solutions proposées : ${labels.join(' ou ')}.`;
}
