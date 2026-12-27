export type CallOutcome =
  | 'client_joint'
  | 'pas_de_reponse'
  | 'occupe'
  | 'rappelez_moi'
  | 'faux_numero'
  | 'non_interesse'
  | 'autre';

export interface CallOutcomeOption {
  id: CallOutcome;
  label: string;
  shortLabel: string;
  description: string;
  tone: 'emerald' | 'amber' | 'orange' | 'sky' | 'rose' | 'slate' | 'violet';
}

export const CALL_OUTCOMES: readonly CallOutcomeOption[] = [
  {
    id: 'client_joint',
    label: 'Client joint',
    shortLabel: 'Joint',
    description: 'Échange effectué avec le client',
    tone: 'emerald',
  },
  {
    id: 'pas_de_reponse',
    label: 'Pas de réponse (messagerie)',
    shortLabel: 'Messagerie',
    description: 'Appel non décroché ou répondeur',
    tone: 'amber',
  },
  {
    id: 'occupe',
    label: 'Occupé',
    shortLabel: 'Occupé',
    description: 'Ligne occupée pour le moment',
    tone: 'orange',
  },
  {
    id: 'rappelez_moi',
    label: 'Rappelez-moi',
    shortLabel: 'À rappeler',
    description: 'Planifier une date et une heure de rappel',
    tone: 'sky',
  },
  {
    id: 'faux_numero',
    label: 'Faux numéro ou ligne hors service',
    shortLabel: 'Numéro invalide',
    description: 'Coordonnée erronée ou injoignable',
    tone: 'rose',
  },
  {
    id: 'non_interesse',
    label: 'Client non intéressé',
    shortLabel: 'Non intéressé',
    description: 'Le client décline ou met fin au projet',
    tone: 'slate',
  },
  {
    id: 'autre',
    label: 'Autre',
    shortLabel: 'Autre',
    description: 'Préciser librement le résultat',
    tone: 'violet',
  },
] as const;

export const CALL_OUTCOME_MAP: Record<CallOutcome, CallOutcomeOption> = CALL_OUTCOMES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CallOutcome, CallOutcomeOption>,
);

export const VALID_CALL_OUTCOMES = new Set<CallOutcome>(CALL_OUTCOMES.map((o) => o.id));

export function getCallOutcomeLabel(outcome: CallOutcome, otherLabel?: string): string {
  if (outcome === 'autre' && otherLabel && otherLabel.trim()) {
    return `Autre : ${otherLabel.trim()}`;
  }
  return CALL_OUTCOME_MAP[outcome]?.label ?? outcome;
}

export interface ReminderPreset {
  id: string;
  label: string;
  minutesBefore: number;
}

export const REMINDER_PRESETS: readonly ReminderPreset[] = [
  {id: '10m', label: '10 minutes', minutesBefore: 10},
  {id: '1h', label: '1 heure', minutesBefore: 60},
  {id: '2d', label: '2 jours', minutesBefore: 2 * 24 * 60},
] as const;

export const DAY_PERIOD_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  time: string;
  hint: string;
}> = [
  {id: 'morning', label: 'Matin', time: '09:00', hint: '09 h 00'},
  {id: 'midday', label: 'Midi', time: '12:00', hint: '12 h 00'},
  {id: 'afternoon', label: 'Après-midi', time: '15:00', hint: '15 h 00'},
  {id: 'late', label: 'Fin de journée', time: '17:30', hint: '17 h 30'},
];

export interface CallCorrectionNote {
  id: string;
  text: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorRoleLabel: string;
  authorInitials: string;
  authorAvatarUrl?: string;
  createdAt: string; // ISO
}

export interface CallLogEntry {
  id: string;
  orderId: string;
  orderNumber?: string;
  estimationNumber: string;
  customerId: string;
  customerName: string;
  phone: string;
  outcome: CallOutcome;
  otherLabel?: string;
  callbackAt?: string; // ISO
  reminderEnabled: boolean;
  reminderMinutesBefore?: number;
  reminderAt?: string; // ISO
  note?: string;
  callerId: string;
  callerName: string;
  callerRole: string;
  callerRoleLabel: string;
  callerInitials: string;
  callerAvatarUrl?: string;
  calledAt: string; // ISO
  corrections: CallCorrectionNote[];
}

export interface CreateCallPayload {
  orderId: string;
  orderNumber?: string;
  estimationNumber: string;
  customerId: string;
  customerName: string;
  phone: string;
  outcome: CallOutcome;
  otherLabel?: string;
  callbackAt?: string;
  reminderEnabled?: boolean;
  reminderMinutesBefore?: number;
  note?: string;
  callerAvatarUrl?: string;
  callerInitials?: string;
}

export function computeReminderAtIso(
  callbackAtIso: string | undefined,
  minutesBefore: number | undefined,
): string | undefined {
  if (!callbackAtIso || !minutesBefore || minutesBefore <= 0) return undefined;
  const targetMs = Date.parse(callbackAtIso);
  if (!Number.isFinite(targetMs)) return undefined;
  return new Date(targetMs - minutesBefore * 60_000).toISOString();
}

export function formatReminderLeadTime(minutes?: number): string {
  if (!minutes || minutes <= 0) return 'À l’heure prévue';
  if (minutes % (24 * 60) === 0) {
    const days = minutes / (24 * 60);
    return `${days} jour${days > 1 ? 's' : ''} avant`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} heure${hours > 1 ? 's' : ''} avant`;
  }
  return `${minutes} min avant`;
}

export function getCallbackUrgency(
  callbackAtIso?: string,
  nowMs: number = Date.now(),
): 'overdue' | 'today' | 'upcoming' | null {
  if (!callbackAtIso) return null;
  const targetMs = Date.parse(callbackAtIso);
  if (!Number.isFinite(targetMs)) return null;
  if (targetMs < nowMs) return 'overdue';
  const now = new Date(nowMs);
  const target = new Date(targetMs);
  if (
    now.getFullYear() === target.getFullYear() &&
    now.getMonth() === target.getMonth() &&
    now.getDate() === target.getDate()
  ) {
    return 'today';
  }
  return 'upcoming';
}

export function getActiveCallbackForCalls(
  calls: CallLogEntry[],
  nowMs: number = Date.now(),
): {call: CallLogEntry; urgency: 'overdue' | 'today' | 'upcoming'} | null {
  if (!calls || calls.length === 0) return null;
  // Calls are expected sorted newest first; if the latest call already resolved with a different outcome,
  // still pick the most recent call that explicitly scheduled a callback unless a later 'client_joint' closed it.
  const sorted = [...calls].sort((a, b) => Date.parse(b.calledAt) - Date.parse(a.calledAt));
  for (const call of sorted) {
    if (call.outcome === 'client_joint' || call.outcome === 'non_interesse' || call.outcome === 'faux_numero') {
      return null;
    }
    if (call.outcome === 'rappelez_moi' && call.callbackAt) {
      const urgency = getCallbackUrgency(call.callbackAt, nowMs);
      if (urgency) return {call, urgency};
    }
  }
  return null;
}

export function formatPhoneForTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  return `tel:${cleaned}`;
}
