export const DEFAULT_TRACKING_PRESETS: readonly string[] = [
  'Port de départ',
  'Aéroport de départ',
  'En vol',
  'Port d’arrivée',
  'Douane',
  'Hub régional',
  'Entrepôt PixiaTech',
];

/** Returns a direct official carrier tracking page URL (no live tracking API). */
export function getCarrierTrackingUrl(carrier?: string, trackingNumber?: string): string | null {
  const num = (trackingNumber || '').trim();
  if (!num) return null;
  const encoded = encodeURIComponent(num);
  const c = (carrier || '').trim().toLowerCase();
  if (c.includes('dhl')) return `https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=${encoded}`;
  if (c.includes('ups')) return `https://www.ups.com/track?loc=fr_FR&tracknum=${encoded}`;
  if (c.includes('fedex')) return `https://www.fedex.com/fedextrack/?trknbr=${encoded}`;
  if (c.includes('chronopost')) return `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${encoded}`;
  if (c.includes('colissimo') || c.includes('la poste') || c.includes('laposte')) {
    return `https://www.laposte.fr/outils/suivre-vos-envois?code=${encoded}`;
  }
  if (c.includes('geodis')) return `https://espace-client.geodis.com/services/destinataires/#/fr/suivi/${encoded}`;
  if (c.includes('kuehne')) return `https://mykn.kuehne-nagel.com/public-tracking/shipments?query=${encoded}`;
  if (c.includes('schenker')) return `https://www.dbschenker.com/app/tracking-public/?refNumber=${encoded}`;
  if (c.includes('bollor') || c.includes('ceva')) return `https://www.cevalogistics.com/en/ceva-trak?reference=${encoded}`;
  if (c.includes('tnt')) return `https://www.tnt.com/express/fr_fr/site/outils-expedition/suivi.html?searchType=con&cons=${encoded}`;
  if (c.includes('dpd')) return `https://trace.dpd.fr/fr/trace/${encoded}`;
  if (c.includes('gls')) return `https://gls-group.com/FR/fr/suivi-colis?match=${encoded}`;
  return `https://www.google.com/search?q=${encodeURIComponent(`${carrier || ''} suivi ${num}`.trim())}`;
}

export interface TrackingStageNotifyDef {
  key: string;
  label: string;
  description: string;
  defaultNotify: boolean;
}

export const TRACKING_STAGES_FOR_NOTIFY: readonly TrackingStageNotifyDef[] = [
  {
    key: 'enlevement',
    label: 'Enlèvement usine',
    description: 'Prise en charge par le transitaire chez le fournisseur',
    defaultNotify: false,
  },
  {
    key: 'port_depart',
    label: 'Port / Aéroport de départ',
    description: 'Départ international confirmé',
    defaultNotify: false,
  },
  {
    key: 'en_transit',
    label: 'En transit / En vol',
    description: 'Colis en cours d’acheminement vers la France',
    defaultNotify: true,
  },
  {
    key: 'douane',
    label: 'Passage en douane',
    description: 'Contrôle et dédouanement',
    defaultNotify: true,
  },
  {
    key: 'hub_regional',
    label: 'Hub régional',
    description: 'Arrivée sur la plateforme logistique locale',
    defaultNotify: false,
  },
  {
    key: 'entrepot',
    label: 'Arrivée entrepôt PixiaTech',
    description: 'Réception et inspection avant départ client',
    defaultNotify: true,
  },
  {
    key: 'en_livraison',
    label: 'En livraison vers le client',
    description: 'Colis pris en charge par le commercial ou le transporteur',
    defaultNotify: true,
  },
  {
    key: 'livre',
    label: 'Livré à destination',
    description: 'Réception enregistrée et contrôlée',
    defaultNotify: true,
  },
];

export function inferTrackingStageKey(location: string): string {
  const norm = location.trim().toLowerCase();
  if (!norm) return 'en_transit';
  if (norm.includes('enlève') || norm.includes('usine') || norm.includes('pickup')) return 'enlevement';
  if (norm.includes('départ') || norm.includes('depart')) return 'port_depart';
  if (norm.includes('douane')) return 'douane';
  if (norm.includes('entrepôt') || norm.includes('entrepot') || norm.includes('pixiatech')) return 'entrepot';
  if (norm.includes('hub')) return 'hub_regional';
  if (norm.includes('livré') || norm.includes('livre')) return 'livre';
  if (norm.includes('livraison')) return 'en_livraison';
  return 'en_transit';
}

export function getTodayYmdLocal(nowMs: number = Date.now()): string {
  const dt = new Date(nowMs);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffCalendarDaysYmd(fromYmd: string, toYmd: string): number {
  const a = new Date(`${fromYmd.slice(0, 10)}T12:00:00`);
  const b = new Date(`${toYmd.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export interface ForwarderDateValidationResult {
  valid: boolean;
  error?: string;
  delayExceeded: boolean;
  actualDays: number;
  maxDays: number;
}

/**
 * Validates freight forwarder dates:
 * - Neither departure nor arrival may be in the past.
 * - Arrival may never be before departure (same day IS allowed).
 * - Checks whether the transit span exceeds admin-configured forwarder lead time.
 */
export function validateForwarderDates(input: {
  shippedDate: string;
  estimatedDeliveryDate: string;
  maxForwarderLeadDays: number;
  todayYmd?: string;
  alreadyPickedUp?: boolean;
}): ForwarderDateValidationResult {
  const today = input.todayYmd ?? getTodayYmdLocal();
  const maxDays = Math.max(1, Math.round(input.maxForwarderLeadDays || 6));
  const ship = (input.shippedDate || '').trim().slice(0, 10);
  const arr = (input.estimatedDeliveryDate || '').trim().slice(0, 10);

  if (!input.alreadyPickedUp && ship && ship < today) {
    return {
      valid: false,
      error: 'La date de départ ne peut pas être dans le passé.',
      delayExceeded: false,
      actualDays: 0,
      maxDays,
    };
  }
  if (arr && arr < today) {
    return {
      valid: false,
      error: 'La date d’arrivée ne peut pas être dans le passé.',
      delayExceeded: false,
      actualDays: 0,
      maxDays,
    };
  }
  if (ship && arr && arr < ship) {
    return {
      valid: false,
      error: 'La date d’arrivée ne peut pas être antérieure à la date de départ (même jour autorisé).',
      delayExceeded: false,
      actualDays: 0,
      maxDays,
    };
  }

  const actualDays = ship && arr ? diffCalendarDaysYmd(ship, arr) : 0;
  const delayExceeded = Boolean(ship && arr && actualDays > maxDays);

  return {
    valid: true,
    delayExceeded,
    actualDays,
    maxDays,
  };
}

export interface ForwarderTrackingCheckInput {
  receipt?: {
    trackingNumber?: string | null;
    shippedDate?: string | null;
    estimatedDeliveryDate?: string | null;
  } | null;
  tracking?: {
    trackingNumber?: string | null;
    shippedDate?: string | null;
    estimatedDeliveryDate?: string | null;
  } | null;
  forwarderExpectedArrivalDate?: string | null;
}

const ISO_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks whether the forwarder has supplied a tracking number, pickup/shipping date,
 * and a valid YYYY-MM-DD estimated arrival date before delivering to the warehouse.
 */
export function hasForwarderTrackingReady(
  order: ForwarderTrackingCheckInput,
  options?: {requireDeliveryDate?: boolean; requireShippedDate?: boolean},
): boolean {
  const trackingNumber = (
    order.receipt?.trackingNumber ||
    order.tracking?.trackingNumber ||
    ''
  ).trim();
  if (!trackingNumber) return false;

  if (options?.requireShippedDate !== false) {
    const shipped = (
      order.receipt?.shippedDate ||
      order.tracking?.shippedDate ||
      ''
    )
      .trim()
      .slice(0, 10);
    if (!ISO_YMD_RE.test(shipped)) return false;
  }

  if (options?.requireDeliveryDate === false) {
    return true;
  }

  const eta = (
    order.forwarderExpectedArrivalDate ||
    order.receipt?.estimatedDeliveryDate ||
    order.tracking?.estimatedDeliveryDate ||
    ''
  )
    .trim()
    .slice(0, 10);
  return ISO_YMD_RE.test(eta);
}

export interface DelayOverrunResult {
  exceeded: boolean;
  plannedDays: number;
  actualDays: number;
  overByDays: number;
  message: string;
}

/**
 * Computes whether an actor (supplier, forwarder, or PixiaTech) exceeded its
 * configured lead time and formats the user-facing French warning message.
 */
export function computeDelayOverrun(
  actualDays: number,
  plannedDays: number,
): DelayOverrunResult {
  const safePlanned = Math.max(0, Math.round(plannedDays || 0));
  const safeActual = Math.max(0, Math.round(actualDays || 0));
  const overByDays = safePlanned > 0 ? safeActual - safePlanned : 0;
  const exceeded = safePlanned > 0 && overByDays > 0;
  const plannedLabel = `${safePlanned} jour${safePlanned > 1 ? 's' : ''}`;
  const overLabel = `${overByDays} jour${overByDays > 1 ? 's' : ''}`;
  return {
    exceeded,
    plannedDays: safePlanned,
    actualDays: safeActual,
    overByDays: exceeded ? overByDays : 0,
    message: exceeded
      ? `Attention : le délai prévu est de ${plannedLabel}. Vous avez dépassé ce délai de ${overLabel}.`
      : '',
  };
}

export const RETRACTION_DAYS = 14;
export const HOLD_DURATION_HOURS = 24;

export function computeRetractionCountdown(
  retractionEndsAtIso?: string,
  nowMs: number = Date.now(),
): {expired: boolean; daysLeft: number; hoursLeft: number; label: string} | null {
  if (!retractionEndsAtIso) return null;
  const endMs = Date.parse(retractionEndsAtIso);
  if (!Number.isFinite(endMs)) return null;
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    return {expired: true, daysLeft: 0, hoursLeft: 0, label: 'Délai de rétractation terminé'};
  }
  const daysLeft = Math.floor(diffMs / 86_400_000);
  const hoursLeft = Math.floor((diffMs % 86_400_000) / 3_600_000);
  const label =
    daysLeft >= 1
      ? `${daysLeft} j ${hoursLeft} h restantes`
      : `${Math.max(1, hoursLeft)} h restante${hoursLeft > 1 ? 's' : ''}`;
  return {expired: false, daysLeft, hoursLeft, label};
}

export function computeHoldCountdown(
  holdExpiresAtIso?: string,
  nowMs: number = Date.now(),
): {expired: boolean; label: string} | null {
  if (!holdExpiresAtIso) return null;
  const endMs = Date.parse(holdExpiresAtIso);
  if (!Number.isFinite(endMs)) return null;
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) return {expired: true, label: 'Blocage 24 h expiré'};
  const hrs = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  return {expired: false, label: `Bloqué ${hrs} h ${String(mins).padStart(2, '0')} min`};
}

export function parseRentalDateTimeMs(dateYmd: string, timeHm = '09:00'): number {
  const safeTime = /^\d{2}:\d{2}$/.test(timeHm) ? timeHm : '09:00';
  const ms = Date.parse(`${dateYmd.slice(0, 10)}T${safeTime}:00`);
  return Number.isFinite(ms) ? ms : NaN;
}

export function computeExtensionPricing(input: {
  currentStartDate: string;
  currentStartTime: string;
  currentEndDate: string;
  currentEndTime: string;
  requestedEndDate: string;
  requestedEndTime: string;
  currentTotalHT: number;
  vatRate: number;
}): {valid: boolean; extraDays: number; extraAmountHT: number; extraAmountTTC: number; error?: string} {
  const startMs = parseRentalDateTimeMs(input.currentStartDate, input.currentStartTime);
  const oldEndMs = parseRentalDateTimeMs(input.currentEndDate, input.currentEndTime);
  const newEndMs = parseRentalDateTimeMs(input.requestedEndDate, input.requestedEndTime);

  if (!Number.isFinite(startMs) || !Number.isFinite(oldEndMs) || !Number.isFinite(newEndMs)) {
    return {valid: false, extraDays: 0, extraAmountHT: 0, extraAmountTTC: 0, error: 'Dates invalides.'};
  }
  if (newEndMs <= oldEndMs) {
    return {
      valid: false,
      extraDays: 0,
      extraAmountHT: 0,
      extraAmountTTC: 0,
      error: 'La nouvelle date de fin doit être postérieure à la fin actuelle.',
    };
  }
  const origDays = Math.max(1, Math.ceil((oldEndMs - startMs) / 86_400_000));
  const dailyRateHT = input.currentTotalHT / origDays;
  const extraDays = Math.max(1, Math.ceil((newEndMs - oldEndMs) / 86_400_000));
  const extraAmountHT = Math.round(dailyRateHT * extraDays * 100) / 100;
  const extraAmountTTC = Math.round(extraAmountHT * (1 + (input.vatRate ?? 0.2)) * 100) / 100;
  return {valid: true, extraDays, extraAmountHT, extraAmountTTC};
}

export interface RentalOverlapCandidate {
  id: string;
  number: string;
  status: string;
  mode: string;
  productRefs: string[];
  startMs: number;
  endMs: number;
  holdExpiresAt?: string;
  extensionStatus?: string;
}

/**
 * "Lampe à double allumage" availability check:
 * Returns conflict if another active rental OR valid 24h hold / awaiting_bank_check
 * overlaps the requested window and shares at least one product reference.
 */
export function findRentalConflict(
  target: {
    excludeOrderId: string;
    productRefs: string[];
    windowStartMs: number;
    windowEndMs: number;
  },
  candidates: RentalOverlapCandidate[],
  nowMs: number = Date.now(),
): {available: boolean; conflictOrderNumber?: string; reason?: string} {
  const wantedRefs = new Set(target.productRefs.filter(Boolean));
  if (wantedRefs.size === 0) return {available: true};

  for (const c of candidates) {
    if (c.id === target.excludeOrderId) continue;
    if (c.mode !== 'location') continue;
    if (c.status === 'corbeille' || c.status === 'archive' || c.status === 'retourne') continue;
    const sharesProduct = c.productRefs.some((r) => wantedRefs.has(r));
    if (!sharesProduct) continue;

    // A pending unpaid extension with expired 24h hold releases the lock automatically
    const isActiveHold =
      c.extensionStatus === 'approved_hold' &&
      c.holdExpiresAt &&
      Date.parse(c.holdExpiresAt) > nowMs;
    const isBankCheck = c.extensionStatus === 'awaiting_bank_check';
    const isBooked = c.status === 'loue' || c.status === 'livraison_client' || c.status === 'traite';

    if (!isBooked && !isActiveHold && !isBankCheck) continue;

    const overlaps = c.startMs < target.windowEndMs && target.windowStartMs < c.endMs;
    if (overlaps) {
      return {
        available: false,
        conflictOrderNumber: c.number,
        reason: 'Indisponible, déjà loué sur ce créneau.',
      };
    }
  }
  return {available: true};
}
