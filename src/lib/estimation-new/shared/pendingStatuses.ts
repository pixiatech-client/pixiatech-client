export type PaymentGroupStatus =
  | 'a_envoyer'
  | 'lien_envoye'
  | 'paiement_declare'
  | 'acompte_encaisse'
  | 'paye_totalite';

export type DossierGroupStatus =
  | 'devis_expire'
  | 'validation_admin_requise'
  | 'transfert_demande'
  | 'annule_client';

export interface TransferRequestInfo {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  fromSalesName: string;
  toSalesName: string;
  reason: string;
  requestedBy: string;
  requestedById?: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionComment?: string;
}

export interface StatusStyleDef<T extends string> {
  id: T;
  label: string;
  shortLabel: string;
  description: string;
  /** RGB triplet for ~15% bg, ~40% border, and soft light text on dark UI */
  rgb: string;
  /** Light text color matching the subdued hue on dark surface */
  textDark: string;
  /** Readable text color on light surface */
  textLight: string;
  rank: number;
}

export const PAYMENT_GROUP_ORDER: PaymentGroupStatus[] = [
  'a_envoyer',
  'lien_envoye',
  'paiement_declare',
  'acompte_encaisse',
  'paye_totalite',
];

export const DOSSIER_GROUP_ORDER: DossierGroupStatus[] = [
  'devis_expire',
  'validation_admin_requise',
  'transfert_demande',
  'annule_client',
];

/**
 * Palette sobre, teintes douces et désaturées (froid -> chaud) sur fond sombre :
 * - À envoyer : gris ardoise
 * - Lien envoyé : bleu acier
 * - Paiement déclaré : violet sourd
 * - Acompte encaissé : ambre doux
 * - Payé en totalité : vert sauge
 */
export const PAYMENT_GROUP_META: Record<PaymentGroupStatus, StatusStyleDef<PaymentGroupStatus>> = {
  a_envoyer: {
    id: 'a_envoyer',
    label: 'À envoyer',
    shortLabel: 'À envoyer',
    description: 'Le lien de paiement n’est pas encore parti.',
    rgb: '148, 163, 184', // gris ardoise
    textDark: '#cbd5e1',
    textLight: '#475569',
    rank: 0,
  },
  lien_envoye: {
    id: 'lien_envoye',
    label: 'Lien envoyé',
    shortLabel: 'Lien envoyé',
    description: 'Lien transmis, en attente du règlement client.',
    rgb: '122, 162, 194', // bleu acier
    textDark: '#a7c6df',
    textLight: '#355c7d',
    rank: 1,
  },
  paiement_declare: {
    id: 'paiement_declare',
    label: 'Paiement déclaré',
    shortLabel: 'Déclaré',
    description: 'Le client a cliqué sur J’ai payé — à vérifier dans la banque.',
    rgb: '164, 146, 188', // violet sourd
    textDark: '#c9bddb',
    textLight: '#5b4b73',
    rank: 2,
  },
  acompte_encaisse: {
    id: 'acompte_encaisse',
    label: 'Acompte encaissé',
    shortLabel: 'Acompte',
    description: 'Une partie validée sur le compte bancaire.',
    rgb: '198, 164, 118', // ambre doux
    textDark: '#dfc49c',
    textLight: '#7c5c2e',
    rank: 3,
  },
  paye_totalite: {
    id: 'paye_totalite',
    label: 'Payé en totalité',
    shortLabel: 'Payé',
    description: 'Encaissement intégral validé avec numéro de reçu.',
    rgb: '134, 173, 148', // vert sauge
    textDark: '#b2d1bd',
    textLight: '#3d634b',
    rank: 4,
  },
};

/**
 * Palette sobre pour les états de dossier (rouges discrets, bleu givré, gris anthracite) :
 * - Devis expiré : rouge brique
 * - Validation admin requise : bordeaux
 * - Transfert demandé : bleu givré
 * - Annulé par le client : gris anthracite
 */
export const DOSSIER_GROUP_META: Record<DossierGroupStatus, StatusStyleDef<DossierGroupStatus>> = {
  devis_expire: {
    id: 'devis_expire',
    label: 'Devis expiré',
    shortLabel: 'Expiré',
    description: 'Validité de 30 jours dépassée (aucun acompte encaissé).',
    rgb: '184, 112, 102', // rouge brique
    textDark: '#d8a098',
    textLight: '#7f3f36',
    rank: 0,
  },
  validation_admin_requise: {
    id: 'validation_admin_requise',
    label: 'Validation admin requise',
    shortLabel: 'Validation admin',
    description: 'Une exception attend l’accord de l’administrateur.',
    rgb: '166, 94, 112', // bordeaux
    textDark: '#d295a5',
    textLight: '#6e2c3e',
    rank: 1,
  },
  transfert_demande: {
    id: 'transfert_demande',
    label: 'Transfert demandé',
    shortLabel: 'Transfert',
    description: 'Un collaborateur demande à passer le dossier à un collègue.',
    rgb: '134, 168, 189', // bleu givré
    textDark: '#b2cedf',
    textLight: '#3b6078',
    rank: 2,
  },
  annule_client: {
    id: 'annule_client',
    label: 'Annulé par le client',
    shortLabel: 'Annulé',
    description: 'Le client a demandé l’annulation de cette estimation.',
    rgb: '118, 124, 134', // gris anthracite
    textDark: '#aeb4be',
    textLight: '#424852',
    rank: 3,
  },
};

export interface DerivedPaymentGroupInfo {
  status: PaymentGroupStatus;
  depositPercent?: number;
  receiptRef?: string;
}

interface MinimalOrderForStatus {
  status?: string;
  expiresAt?: string;
  returnReason?: string;
  paymentStatus?: string;
  paymentGroupOverride?: PaymentGroupStatus | null;
  dossierStatuses?: DossierGroupStatus[];
  cancelledByClient?: boolean;
  adminApproval?: {status?: string} | null;
  transferRequest?: {status?: string} | null;
  paymentConfig?: {
    planType?: string;
    depositMode?: string;
    depositValue?: number;
  };
  paymentRequests?: Array<{status?: string; createdAt?: string; sentAt?: string}>;
  payments?: Array<{kind?: string; amountTTC?: number; reference?: string; paidAt?: string}>;
}

export function derivePaymentGroupStatus(
  order: MinimalOrderForStatus,
  totals?: {totalTTC: number; netPaidTTC: number; remainingTTC: number; isFullyPaid?: boolean},
): DerivedPaymentGroupInfo {
  const payments = Array.isArray(order.payments) ? order.payments : [];
  const requests = Array.isArray(order.paymentRequests) ? order.paymentRequests : [];

  const validPayments = payments.filter((p) => p.kind === 'paiement' && Number(p.amountTTC) > 0);
  const latestReceiptRef =
    validPayments
      .slice()
      .sort((a, b) => Date.parse(b.paidAt || '') - Date.parse(a.paidAt || ''))
      .find((p) => typeof p.reference === 'string' && p.reference.trim())
      ?.reference?.trim() || undefined;

  let depositPercent: number | undefined;
  if (totals && totals.totalTTC > 0 && totals.netPaidTTC > 0.005) {
    depositPercent = Math.min(100, Math.max(1, Math.round((totals.netPaidTTC / totals.totalTTC) * 100)));
  } else if (
    order.paymentConfig?.planType === 'acompte' &&
    order.paymentConfig?.depositMode === 'percent' &&
    typeof order.paymentConfig?.depositValue === 'number'
  ) {
    depositPercent = Math.min(99, Math.max(1, Math.round(order.paymentConfig.depositValue)));
  }

  // Respect explicit override set via header status dropdown (when present)
  if (order.paymentGroupOverride && PAYMENT_GROUP_ORDER.includes(order.paymentGroupOverride)) {
    return {
      status: order.paymentGroupOverride,
      depositPercent:
        order.paymentGroupOverride === 'acompte_encaisse' ? depositPercent : undefined,
      receiptRef:
        order.paymentGroupOverride === 'paye_totalite' ? latestReceiptRef : undefined,
    };
  }

  const isFullyPaid =
    Boolean(totals?.isFullyPaid) ||
    (totals !== undefined && totals.totalTTC > 0 && totals.remainingTTC <= 0.01) ||
    order.paymentStatus === 'paye';

  if (isFullyPaid) {
    return {
      status: 'paye_totalite',
      receiptRef: latestReceiptRef,
    };
  }

  const hasDeclaredRequest =
    requests.some((r) => r.status === 'declare') || order.paymentStatus === 'paiement_declare';
  if (hasDeclaredRequest) {
    return {status: 'paiement_declare'};
  }

  const hasPartialPaid =
    (totals !== undefined && totals.netPaidTTC > 0.005) ||
    validPayments.length > 0 ||
    order.paymentStatus === 'partiellement_paye';
  if (hasPartialPaid) {
    return {
      status: 'acompte_encaisse',
      depositPercent,
    };
  }

  const hasPendingLink =
    requests.some((r) => r.status === 'en_attente' || r.status === 'expire' || r.status === 'echec') ||
    order.paymentStatus === 'en_attente';
  if (hasPendingLink) {
    return {status: 'lien_envoye'};
  }

  return {status: 'a_envoyer'};
}

export function hasEncaisseDeposit(
  order: MinimalOrderForStatus,
  totals?: {totalTTC: number; netPaidTTC: number; remainingTTC: number; isFullyPaid?: boolean},
): boolean {
  const pay = derivePaymentGroupStatus(order, totals);
  if (pay.status === 'acompte_encaisse' || pay.status === 'paye_totalite') return true;
  if (totals && totals.netPaidTTC > 0.005) return true;
  const payments = Array.isArray(order.payments) ? order.payments : [];
  return payments.some((p) => p.kind === 'paiement' && Number(p.amountTTC) > 0.005);
}

/**
 * Derive all active (cumulable) Dossier statuses.
 * Rule: an estimation no longer expires once a deposit has been encaissé.
 */
export function deriveDossierGroupStatuses(
  order: MinimalOrderForStatus,
  nowMs: number = Date.now(),
  totals?: {totalTTC: number; netPaidTTC: number; remainingTTC: number; isFullyPaid?: boolean},
): DossierGroupStatus[] {
  const set = new Set<DossierGroupStatus>();
  const explicit = Array.isArray(order.dossierStatuses) ? order.dossierStatuses : [];
  for (const s of explicit) {
    if (DOSSIER_GROUP_ORDER.includes(s)) set.add(s);
  }

  // Rule: "Un devis ne expire plus dès qu'un acompte est encaissé."
  const hasDeposit = hasEncaisseDeposit(order, totals);
  if (hasDeposit) {
    set.delete('devis_expire');
  } else {
    const expiredByDate =
      (order.status === 'en_attente' || order.status === 'en_attente_validation_admin') &&
      Boolean(order.expiresAt) &&
      Date.parse(order.expiresAt!) < nowMs;
    const expiredByReturn = (order.returnReason || '').toLowerCase().includes('expir');
    if (expiredByDate || expiredByReturn) {
      set.add('devis_expire');
    }
  }

  if (
    order.status === 'en_attente_validation_admin' ||
    order.adminApproval?.status === 'pending'
  ) {
    set.add('validation_admin_requise');
  }

  if (order.transferRequest?.status === 'pending') {
    set.add('transfert_demande');
  } else {
    set.delete('transfert_demande');
  }

  if (order.cancelledByClient) {
    set.add('annule_client');
  }

  return DOSSIER_GROUP_ORDER.filter((s) => set.has(s));
}

export function isPaymentRollback(
  fromStatus: PaymentGroupStatus,
  toStatus: PaymentGroupStatus,
): boolean {
  const fromRank = PAYMENT_GROUP_META[fromStatus].rank;
  const toRank = PAYMENT_GROUP_META[toStatus].rank;
  return fromRank >= PAYMENT_GROUP_META.acompte_encaisse.rank && toRank < fromRank;
}

export function isValidPaymentGroupStatus(value: unknown): value is PaymentGroupStatus {
  return typeof value === 'string' && PAYMENT_GROUP_ORDER.includes(value as PaymentGroupStatus);
}

export function isValidDossierGroupStatus(value: unknown): value is DossierGroupStatus {
  return typeof value === 'string' && DOSSIER_GROUP_ORDER.includes(value as DossierGroupStatus);
}

export function canEditPendingOrderStatuses(
  role: string,
  assignedSalesName: string | undefined | null,
  currentActorName: string | undefined | null,
): boolean {
  if (role === 'admin') return true;
  if (role !== 'commercial') return false;
  const a = (assignedSalesName || '').trim().toLowerCase();
  const b = (currentActorName || '').trim().toLowerCase();
  return Boolean(a && b && a === b);
}

export function formatPaymentGroupLabel(info: DerivedPaymentGroupInfo): string {
  const base = PAYMENT_GROUP_META[info.status].label;
  if (info.status === 'acompte_encaisse' && info.depositPercent) {
    return `${base} (${info.depositPercent} %)`;
  }
  if (info.status === 'paye_totalite' && info.receiptRef) {
    return `${base} · ${info.receiptRef}`;
  }
  return base;
}

export function getSubduedPillStyle(
  meta: {rgb: string; textDark: string; textLight: string},
  isDark: boolean,
  active = false,
): {backgroundColor: string; borderColor: string; color: string} {
  return {
    backgroundColor: `rgba(${meta.rgb}, ${active ? 0.24 : 0.15})`,
    borderColor: `rgba(${meta.rgb}, ${active ? 0.65 : 0.4})`,
    color: isDark ? meta.textDark : meta.textLight,
  };
}
