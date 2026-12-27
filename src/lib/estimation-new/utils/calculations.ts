import type {DiscountType, Estimation, ProductLine, RentalPeriod} from '@/lib/estimation-new/types/estimation';

export interface FinancialTotals {
  productsSubtotalHT: number;
  globalDiscountHT: number;
  netProductsHT: number;
  shippingFeeHT: number;
  installationFeeHT: number;
  totalHT: number;
  vatAmount: number;
  totalTTC: number;
  purchaseSubtotalHT: number;
  grossMarginHT: number;
  marginRatePercent: number;
  totalCabinetCount: number;
  totalSurfaceM2: number;
}

export function computeLineSaleHT(line: ProductLine): number {
  const qty = Number(line?.quantity) || 0;
  const price = Number(line?.salePriceHT) || 0;
  const gross = qty * price;
  const discPct = Number(line?.discountPercent ?? 0) || 0;
  const discount = gross * (Math.min(100, Math.max(0, discPct)) / 100);
  return Math.max(0, gross - discount);
}

export function computeLinePurchaseHT(line: ProductLine): number {
  const qty = Number(line?.quantity) || 0;
  const price = Number(line?.purchasePriceHT) || 0;
  return Math.max(0, qty * price);
}

export function computeTotals(input: {
  products?: ProductLine[];
  globalDiscountType?: DiscountType;
  globalDiscountValue?: number;
  shippingFeeHT?: number;
  installationFeeHT?: number;
  vatRate?: number;
}): FinancialTotals {
  let productsSubtotalHT = 0;
  let purchaseSubtotalHT = 0;
  let totalCabinetCount = 0;
  let totalSurfaceM2 = 0;

  for (const line of Array.isArray(input?.products) ? input.products : []) {
    productsSubtotalHT += computeLineSaleHT(line);
    purchaseSubtotalHT += computeLinePurchaseHT(line);
    if (line.category === 'dalle') {
      totalCabinetCount += Number(line.quantity) || 0;
      if (line.widthMm && line.heightMm) {
        totalSurfaceM2 += (Number(line.quantity) || 0) * (line.widthMm / 1000) * (line.heightMm / 1000);
      }
    }
  }

  const discountVal = Number(input?.globalDiscountValue ?? 0) || 0;
  const rawDiscount =
    input?.globalDiscountType === 'percent'
      ? productsSubtotalHT * (Math.min(100, Math.max(0, discountVal)) / 100)
      : Math.max(0, discountVal);
  const globalDiscountHT = Math.min(productsSubtotalHT, rawDiscount);
  const netProductsHT = Math.max(0, productsSubtotalHT - globalDiscountHT);

  const shippingFeeHT = Math.max(0, Number(input?.shippingFeeHT ?? 0) || 0);
  const installationFeeHT = Math.max(0, Number(input?.installationFeeHT ?? 0) || 0);
  const totalHT = netProductsHT + shippingFeeHT + installationFeeHT;
  const vatAmount = totalHT * (input?.vatRate ?? 0.2);
  const totalTTC = totalHT + vatAmount;

  const grossMarginHT = totalHT - purchaseSubtotalHT;
  const marginRatePercent = totalHT > 0 ? (grossMarginHT / totalHT) * 100 : 0;

  return {
    productsSubtotalHT,
    globalDiscountHT,
    netProductsHT,
    shippingFeeHT,
    installationFeeHT,
    totalHT,
    vatAmount,
    totalTTC,
    purchaseSubtotalHT,
    grossMarginHT,
    marginRatePercent,
    totalCabinetCount,
    totalSurfaceM2,
  };
}

const currencyFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(value: number): string {
  return currencyFormatter.format(Number.isFinite(value) ? value : 0);
}

export function formatDateShort(isoOrYmd: string): string {
  if (!isoOrYmd) return '—';
  const normalized = isoOrYmd.length === 10 ? `${isoOrYmd}T12:00:00` : isoOrYmd;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateCompact(isoOrYmd?: string): string {
  if (!isoOrYmd) return '—';
  const normalized = isoOrYmd.length === 10 ? `${isoOrYmd}T12:00:00` : isoOrYmd;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  });
}

export function computeTransitDays(shippedDate?: string, arrivalDate?: string): number | null {
  if (!shippedDate || !arrivalDate) return null;
  const s = new Date(shippedDate.length === 10 ? `${shippedDate}T12:00:00` : shippedDate);
  const a = new Date(arrivalDate.length === 10 ? `${arrivalDate}T12:00:00` : arrivalDate);
  if (Number.isNaN(s.getTime()) || Number.isNaN(a.getTime())) return null;
  return Math.round((a.getTime() - s.getTime()) / 86400000);
}

export function formatDateTime(iso: string, withSeconds = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? {second: '2-digit'} : {}),
  });
  return `${datePart} · ${timePart}`;
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
}

export function formatRentalCountdown(
  period: RentalPeriod | undefined,
  nowMs: number,
): {label: string; tone: 'upcoming' | 'active' | 'ended'} | null {
  if (!period?.startDate || !period?.endDate) return null;
  const start = new Date(`${period.startDate}T${period.startTime || '08:00'}:00`).getTime();
  const isoEnd = period.endAtIso ? Date.parse(period.endAtIso) : Number.NaN;
  const end = Number.isNaN(isoEnd)
    ? new Date(`${period.endDate}T${period.endTime || '18:00'}:00`).getTime()
    : isoEnd;
  if (Number.isNaN(start) || Number.isNaN(end)) return null;

  const formatDelta = (ms: number): string => {
    const totalMinutes = Math.max(1, Math.floor(ms / 60000));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return `${days} j ${hours} h`;
    if (hours > 0) return `${hours} h ${minutes} min`;
    return `${minutes} min`;
  };

  if (nowMs < start) {
    return {label: `Début dans ${formatDelta(start - nowMs)}`, tone: 'upcoming'};
  }
  if (nowMs >= start && nowMs <= end) {
    return {label: `En cours · reste ${formatDelta(end - nowMs)}`, tone: 'active'};
  }
  return {label: `Terminée (${formatDelta(nowMs - end)})`, tone: 'ended'};
}

export function formatRentalDuration(period: RentalPeriod | undefined): string {
  if (!period?.startDate || !period?.endDate) return '—';
  const start = new Date(`${period.startDate}T${period.startTime || '08:00'}:00`).getTime();
  const end = new Date(`${period.endDate}T${period.endTime || '18:00'}:00`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 'Période invalide';
  const totalHours = Math.round((end - start) / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days === 0) return `${hours} h`;
  if (hours === 0) return `${days} jour${days > 1 ? 's' : ''}`;
  return `${days} jour${days > 1 ? 's' : ''} · ${hours} h`;
}

export function nextEstimationNumber(existing: Estimation[]): string {
  let max = 0;
  for (const item of existing) {
    const match = item.number.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return `EST-${String(max + 1).padStart(7, '0')}`;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
