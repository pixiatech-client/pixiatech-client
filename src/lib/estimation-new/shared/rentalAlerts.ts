export type RentalAlertUrgency = 'overdue' | 'today' | 'tomorrow';

export interface RentalPeriodLike {
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  endAtIso?: string | null;
  eventLocation?: string | null;
}

export interface RentalAlertOrderLike {
  id: string;
  number: string;
  orderNumber?: string | null;
  mode: string;
  status: string;
  isTestData?: boolean;
  assignedSalesName?: string | null;
  rentalPeriod?: RentalPeriodLike | null;
  client?: {
    name?: string | null;
    company?: string | null;
  } | null;
}

export interface RentalAlertItem<T extends RentalAlertOrderLike = RentalAlertOrderLike> {
  estimation: T;
  endMs: number;
  endYmd: string;
  endTime: string;
  urgency: RentalAlertUrgency;
}

export interface RentalAlertSummary<T extends RentalAlertOrderLike = RentalAlertOrderLike> {
  items: RentalAlertItem<T>[];
  todayAndOverdueItems: RentalAlertItem<T>[];
  overdueCount: number;
  todayCount: number;
  tomorrowCount: number;
  /** True when at least one unclosed rental ends today, tomorrow (eve), or is overdue. */
  visible: boolean;
  /** The single most urgent unclosed rental (never auto-skipped when overdue). */
  primary: RentalAlertItem<T> | null;
  /** Total displayed in the compact badge beside the label. */
  badgeCount: number;
  /** True when the primary rental's end time has passed without being marked returned. */
  isOverdue: boolean;
}

export interface RentalAlertCountdownDisplay {
  /** Short live text shown right inside the header pill, e.g. "2 h 14" or "En retard". */
  text: string;
  /** Optional tooltip detail, e.g. "en retard depuis 1 j 3 h" or "fin dans 2 h 14 min 08 s". */
  detail: string;
  isOverdue: boolean;
}

/**
 * Parses a rental period's end timestamp.
 * Prefers exact `endAtIso` when present and valid (for second-level live countdowns),
 * otherwise parses local-timezone `endDate` + `endTime` (falling back to 18:00).
 */
export function getRentalEndTimestampMs(period?: RentalPeriodLike | null): number | null {
  const isoRaw = (period?.endAtIso ?? '').trim();
  if (isoRaw) {
    const parsed = Date.parse(isoRaw);
    if (!Number.isNaN(parsed)) return parsed;
  }

  const rawDate = (period?.endDate ?? '').trim();
  const dateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const rawTime = (period?.endTime ?? '').trim();
  const timeMatch = rawTime.match(/^(\d{1,2}):(\d{2})$/);
  const hours = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 18;
  const minutes = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;

  const dt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt.getTime();
}

export function getLocalYmd(nowMs: number): string {
  const dt = new Date(nowMs);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTomorrowYmd(nowMs: number): string {
  const dt = new Date(nowMs);
  const next = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1, 12, 0, 0, 0);
  return getLocalYmd(next.getTime());
}

/**
 * Classifies an unclosed rental (`mode === 'location' && status === 'loue'`)
 * relative to the user's local calendar day and current timestamp.
 */
export function classifyRentalAlertUrgency(
  est: RentalAlertOrderLike,
  nowMs: number,
): {endMs: number; endYmd: string; endTime: string; urgency: RentalAlertUrgency} | null {
  if (est.mode !== 'location' || est.status !== 'loue') return null;
  const endMs = getRentalEndTimestampMs(est.rentalPeriod);
  if (endMs === null) return null;

  const endYmd = getLocalYmd(endMs);
  const endDt = new Date(endMs);
  const endTime = `${String(endDt.getHours()).padStart(2, '0')}:${String(endDt.getMinutes()).padStart(2, '0')}`;

  if (endMs < nowMs) {
    return {endMs, endYmd, endTime, urgency: 'overdue'};
  }

  const todayYmd = getLocalYmd(nowMs);
  if (endYmd === todayYmd) {
    return {endMs, endYmd, endTime, urgency: 'today'};
  }

  const tomorrowYmd = getLocalTomorrowYmd(nowMs);
  if (endYmd === tomorrowYmd) {
    return {endMs, endYmd, endTime, urgency: 'tomorrow'};
  }

  return null;
}

/**
 * Returns all unclosed rentals ending today, tomorrow (eve), or overdue,
 * sorted strictly ascending by end timestamp so the oldest overdue / most urgent
 * rental always stays first until marked returned by the user.
 */
export function getRentalAlertItems<T extends RentalAlertOrderLike>(
  estimations: readonly T[],
  nowMs: number,
): RentalAlertItem<T>[] {
  const items: RentalAlertItem<T>[] = [];
  for (const est of estimations) {
    const info = classifyRentalAlertUrgency(est, nowMs);
    if (!info) continue;
    items.push({
      estimation: est,
      ...info,
    });
  }
  items.sort((a, b) => {
    if (a.endMs !== b.endMs) return a.endMs - b.endMs;
    return a.estimation.number.localeCompare(b.estimation.number, undefined, {numeric: true});
  });
  return items;
}

export function computeRentalAlertSummary<T extends RentalAlertOrderLike>(
  estimations: readonly T[],
  nowMs: number,
): RentalAlertSummary<T> {
  const items = getRentalAlertItems(estimations, nowMs);
  const todayAndOverdueItems = items.filter(
    (item) => item.urgency === 'overdue' || item.urgency === 'today',
  );
  const overdueCount = items.filter((item) => item.urgency === 'overdue').length;
  const todayCount = items.filter((item) => item.urgency === 'today').length;
  const tomorrowCount = items.filter((item) => item.urgency === 'tomorrow').length;
  const primary = items[0] ?? null;

  return {
    items,
    todayAndOverdueItems,
    overdueCount,
    todayCount,
    tomorrowCount,
    visible: items.length > 0,
    primary,
    badgeCount: todayAndOverdueItems.length > 0 ? todayAndOverdueItems.length : tomorrowCount,
    isOverdue: primary !== null && primary.urgency === 'overdue',
  };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function formatSpanDetailed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days >= 1) return `${days} j ${hours} h ${pad2(minutes)}`;
  if (hours >= 1) return `${hours} h ${pad2(minutes)} min ${pad2(seconds)} s`;
  if (minutes >= 1) return `${minutes} min ${pad2(seconds)} s`;
  return `${seconds} s`;
}

/**
 * Formats the real-time countdown for the header alert button.
 * Example outputs: "2 h 14", "1 j 06 h", "14 min 08", "En retard".
 */
export function formatRentalAlertCountdown(
  endMs: number,
  nowMs: number,
): RentalAlertCountdownDisplay {
  if (nowMs > endMs) {
    return {
      text: 'En retard',
      detail: `en retard depuis ${formatSpanDetailed(nowMs - endMs)}`,
      isOverdue: true,
    };
  }

  const remainingMs = Math.max(0, endMs - nowMs);
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  let text: string;
  if (days >= 1) {
    text = `${days} j ${pad2(hours)} h`;
  } else if (hours >= 1) {
    text = `${hours} h ${pad2(minutes)}`;
  } else if (minutes >= 1) {
    text = `${minutes} min ${pad2(seconds)}`;
  } else {
    text = `${seconds} s`;
  }

  return {
    text,
    detail: `fin dans ${formatSpanDetailed(remainingMs)}`,
    isOverdue: false,
  };
}

/**
 * Returns true if a rental matches the active "Fin de location" filter
 * in Location -> Loué: always includes today + unclosed overdue rentals from previous days.
 * When none are due today/overdue, includes tomorrow's rentals so clicking on the eve
 * of a rental never lands on an empty list.
 */
export function matchesRentalEndFilter(
  est: RentalAlertOrderLike,
  nowMs: number,
  includeTomorrowWhenEmpty: boolean,
): boolean {
  const info = classifyRentalAlertUrgency(est, nowMs);
  if (!info) return false;
  if (info.urgency === 'overdue' || info.urgency === 'today') return true;
  return includeTomorrowWhenEmpty && info.urgency === 'tomorrow';
}

export function isRentalOverdue(est: RentalAlertOrderLike, nowMs: number): boolean {
  const info = classifyRentalAlertUrgency(est, nowMs);
  return info?.urgency === 'overdue';
}

/**
 * Only the Admin or the assigned dossier owner (Commercial) can mark rental equipment returned.
 */
export function canMarkRentalReturned(
  est: RentalAlertOrderLike,
  role: string,
  currentActorName?: string | null,
): boolean {
  if (est.mode !== 'location' || est.status !== 'loue') return false;
  if (role === 'admin') return true;
  if (role === 'commercial') {
    const actor = (currentActorName ?? '').trim();
    const owner = (est.assignedSalesName ?? '').trim();
    return Boolean(actor && owner && actor === owner);
  }
  return false;
}

/**
 * Only Admin and Commercial roles see the header "Fin de location" alert button.
 */
export function canRoleSeeRentalEndAlert(role: string): boolean {
  return role === 'admin' || role === 'commercial';
}

/**
 * Identifies synthetic test rental records so they can be badged,
 * cleaned up safely, and excluded from real totals, stats, and exports.
 */
export function isTestRental(est: {
  isTestData?: boolean;
  orderNumber?: string | null;
  number?: string | null;
}): boolean {
  if (est.isTestData) return true;
  const orderNum = (est.orderNumber ?? '').toUpperCase();
  const estNum = (est.number ?? '').toUpperCase();
  return orderNum.includes('TEST') || estNum.includes('TEST');
}

export function getSimulatedNowMs(realNowMs: number, clockOffsetMs: number): number {
  if (!Number.isFinite(clockOffsetMs) || clockOffsetMs === 0) return realNowMs;
  return realNowMs + clockOffsetMs;
}

export function formatClockOffsetLabel(offsetMs: number): string {
  if (!Number.isFinite(offsetMs) || offsetMs <= 0) return 'Heure réelle';
  const totalHours = Math.round(offsetMs / 3_600_000);
  if (totalHours < 24) return `+${totalHours} h`;
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `+${days} j ${remHours} h` : `+${days} j`;
}

