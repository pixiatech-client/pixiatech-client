import type {CalendarMode, LeadTimeInfo} from '@/lib/estimation-new/types/estimation';

/** French national public holidays (2026–2027) for business-day scheduling */
const FRENCH_HOLIDAYS = new Set<string>([
  '2026-01-01',
  '2026-04-06',
  '2026-05-01',
  '2026-05-08',
  '2026-05-14',
  '2026-05-25',
  '2026-07-14',
  '2026-08-15',
  '2026-11-01',
  '2026-11-11',
  '2026-12-25',
  '2027-01-01',
  '2027-03-29',
  '2027-05-01',
  '2027-05-06',
  '2027-05-08',
  '2027-05-17',
  '2027-07-14',
  '2027-08-15',
  '2027-11-01',
  '2027-11-11',
  '2027-12-25',
]);

function parseYmd(ymd: string): Date {
  const clean = ymd.slice(0, 10);
  const d = new Date(`${clean}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  }
  return d;
}

export function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isBusinessDay(date: Date): boolean {
  const day = date.getDay();
  if (day === 0 || day === 6) return false;
  return !FRENCH_HOLIDAYS.has(formatYmd(date));
}

export function addDays(ymd: string, days: number, mode: CalendarMode): string {
  const d = parseYmd(ymd);
  const safeDays = Math.round(Number.isFinite(days) ? days : 0);
  if (safeDays === 0) return formatYmd(d);

  if (mode === 'calendaires') {
    d.setDate(d.getDate() + safeDays);
    return formatYmd(d);
  }

  const step = safeDays > 0 ? 1 : -1;
  let remaining = Math.abs(safeDays);
  while (remaining > 0) {
    d.setDate(d.getDate() + step);
    if (isBusinessDay(d)) remaining -= 1;
  }
  return formatYmd(d);
}

export function diffDaysYmd(fromYmd?: string, toYmdVal?: string): number | null {
  if (!fromYmd || !toYmdVal) return null;
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmdVal);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function computeInitialSchedule(input: {
  startDate: string;
  supplierLeadDays: number;
  forwarderLeadDays?: number;
  internalLeadDays: number;
  clientMarginDays?: number;
  calendarMode: CalendarMode;
  directDelivery?: boolean;
}): LeadTimeInfo {
  const supplier = Math.max(0, Math.round(input.supplierLeadDays));
  const forwarder = Math.max(0, Math.round(input.forwarderLeadDays ?? 0));
  const internal = input.directDelivery ? 0 : Math.max(0, Math.round(input.internalLeadDays));
  const margin = Math.max(0, Math.round(input.clientMarginDays ?? 0));
  const expectedReceiptDate = addDays(input.startDate, supplier + forwarder, input.calendarMode);
  const initialPromisedDate = addDays(expectedReceiptDate, internal + margin, input.calendarMode);
  return {
    supplierLeadDays: supplier,
    forwarderLeadDays: forwarder,
    internalLeadDays: Math.max(0, Math.round(input.internalLeadDays)),
    clientMarginDays: margin,
    calendarMode: input.calendarMode,
    startDate: input.startDate.slice(0, 10),
    expectedReceiptDate,
    initialPromisedDate,
    recalculatedClientDate: initialPromisedDate,
  };
}

export function recalculateOnSupplierDelay(
  current: LeadTimeInfo,
  newExpectedReceiptDate: string,
  reason: string,
  nowIso: string,
  directDelivery = false,
): {next: LeadTimeInfo; previousClientDate?: string; dateChanged: boolean; deltaDays: number} {
  const remainingInternal = directDelivery
    ? 0
    : Math.max(0, current.prepRemainingDays ?? current.internalLeadDays);
  const prevDate = current.recalculatedClientDate || current.initialPromisedDate;
  const nextClientDate = addDays(newExpectedReceiptDate, remainingInternal, current.calendarMode);
  const deltaDays = diffDaysYmd(prevDate, nextClientDate) ?? 0;

  return {
    next: {
      ...current,
      expectedReceiptDate: newExpectedReceiptDate.slice(0, 10),
      recalculatedClientDate: nextClientDate,
      lastDelayReason: reason.trim() || current.lastDelayReason,
      lastRecalculatedAt: nowIso,
    },
    previousClientDate: prevDate,
    dateChanged: Boolean(prevDate && prevDate !== nextClientDate),
    deltaDays,
  };
}

export function recalculateOnActualReceipt(
  current: LeadTimeInfo,
  actualReceiptDate: string,
  nowIso: string,
  directDelivery = false,
): {next: LeadTimeInfo; previousClientDate?: string; dateChanged: boolean; deltaDays: number} {
  const remainingInternal = directDelivery
    ? 0
    : Math.max(0, current.prepRemainingDays ?? current.internalLeadDays);
  const prevDate = current.recalculatedClientDate || current.initialPromisedDate;
  const nextClientDate = addDays(actualReceiptDate, remainingInternal, current.calendarMode);
  const deltaDays = diffDaysYmd(prevDate, nextClientDate) ?? 0;

  return {
    next: {
      ...current,
      actualReceiptDate: actualReceiptDate.slice(0, 10),
      recalculatedClientDate: nextClientDate,
      lastRecalculatedAt: nowIso,
    },
    previousClientDate: prevDate,
    dateChanged: Boolean(prevDate && prevDate !== nextClientDate),
    deltaDays,
  };
}

/** Single committed date ever exposed to the client */
export function getCommittedClientDate(leadTime?: LeadTimeInfo | null): string | undefined {
  if (!leadTime) return undefined;
  return leadTime.actualClientDeliveryDate || leadTime.recalculatedClientDate || leadTime.initialPromisedDate;
}

export function formatDateLongFr(ymd?: string): string {
  if (!ymd) return 'À confirmer';
  const d = parseYmd(ymd);
  const formatted = d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return formatted.replace(/^1 /, '1er ');
}

export function formatValidityCountdown(
  expiresAtIso: string | undefined,
  nowMs: number,
): {label: string; tone: 'ok' | 'soon' | 'expired'; daysLeft: number} | null {
  if (!expiresAtIso) return null;
  const exp = new Date(expiresAtIso).getTime();
  if (Number.isNaN(exp)) return null;
  const diffMs = exp - nowMs;
  const daysLeft = Math.ceil(diffMs / 86400000);
  if (diffMs <= 0) {
    const overdue = Math.max(1, Math.floor(Math.abs(diffMs) / 86400000));
    return {label: `Expirée (+${overdue} j)`, tone: 'expired', daysLeft};
  }
  if (daysLeft <= 5) {
    return {label: `Expire dans ${daysLeft} j`, tone: 'soon', daysLeft};
  }
  return {label: `Valide ${daysLeft} j`, tone: 'ok', daysLeft};
}
