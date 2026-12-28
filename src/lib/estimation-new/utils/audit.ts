import type {
  AuditLogEntry,
  Estimation,
  HistoryFieldChange,
  TrackingInfo,
} from '@/lib/estimation-new/types/estimation';
import {formatLedEnvironmentLabel} from '@/lib/estimation-new/shared/catalogFilters';
import {normalizeEstimationChecklist} from '@/lib/estimation-new/shared/checklist';
import {computeTotals, formatCurrency, formatDateShort} from './calculations';
import {LED_SHAPE_SHORT_LABELS} from './ledSpecs';

const EMPTY_LABEL = 'Vide';

function cleanText(value?: string): string {
  return (value ?? '').trim();
}

export function truncateSnippet(text: string, max = 100): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return EMPTY_LABEL;
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

function fmtText(value?: string, max = 90): string {
  const v = cleanText(value);
  return v ? truncateSnippet(v, max) : EMPTY_LABEL;
}

function fmtDate(ymd?: string): string {
  const v = cleanText(ymd);
  return v ? formatDateShort(v) : EMPTY_LABEL;
}

export function diffTracking(
  prev: TrackingInfo,
  next: {
    carrier: string;
    trackingNumber: string;
    destination?: string;
    shippedDate?: string;
    estimatedDeliveryDate: string;
    receivedDate: string;
  },
): HistoryFieldChange[] {
  const changes: HistoryFieldChange[] = [];
  const checkText = (field: string, a?: string, b?: string) => {
    if (cleanText(a) !== cleanText(b)) {
      changes.push({field, from: fmtText(a, 110), to: fmtText(b, 110)});
    }
  };
  const checkDate = (field: string, a?: string, b?: string) => {
    if (cleanText(a) !== cleanText(b)) {
      changes.push({field, from: fmtDate(a), to: fmtDate(b)});
    }
  };

  checkText('Transporteur', prev.carrier, next.carrier);
  checkText('N° de suivi', prev.trackingNumber, next.trackingNumber);
  checkText('Destination', prev.destination, next.destination);
  checkDate('Date d’envoi', prev.shippedDate, next.shippedDate);
  checkDate('Date d’arrivée prévue', prev.estimatedDeliveryDate, next.estimatedDeliveryDate);
  checkDate('Date d’arrivée effective', prev.receivedDate, next.receivedDate);

  return changes;
}

export interface EstimationDiffResult {
  changes: HistoryFieldChange[];
  internalChanges: HistoryFieldChange[];
  internalPriceDetails?: string;
  internalOnly: boolean;
  checklistChanged: boolean;
  summary: string;
  hasAnyChange: boolean;
}

export function diffEstimation(
  prev: Estimation,
  next: Estimation,
  isSupplier: boolean,
): EstimationDiffResult {
  const changes: HistoryFieldChange[] = [];
  const internalChanges: HistoryFieldChange[] = [];

  const pushText = (
    target: HistoryFieldChange[],
    field: string,
    a?: string,
    b?: string,
    max = 90,
  ) => {
    if (cleanText(a) !== cleanText(b)) {
      target.push({field, from: fmtText(a, max), to: fmtText(b, max)});
    }
  };

  // Client fields
  pushText(changes, 'Entreprise', prev.client.company, next.client.company);
  pushText(changes, 'Nom du contact', prev.client.name, next.client.name);
  pushText(changes, 'Téléphone', prev.client.phone, next.client.phone);
  pushText(changes, 'E-mail', prev.client.email, next.client.email);
  if (prev.client.emailVerified !== next.client.emailVerified) {
    changes.push({
      field: 'E-mail vérifié',
      from: prev.client.emailVerified ? 'Oui' : 'Non',
      to: next.client.emailVerified ? 'Oui' : 'Non',
    });
  }
  pushText(changes, 'Adresse de livraison', prev.client.address, next.client.address, 120);
  if (!isSupplier) {
    const prevBilling = prev.client.sameBillingAsShipping
      ? prev.client.address
      : prev.client.billingAddress || prev.client.address;
    const nextBilling = next.client.sameBillingAsShipping
      ? next.client.address
      : next.client.billingAddress || next.client.address;
    pushText(internalChanges, 'Adresse de facturation', prevBilling, nextBilling, 120);
    pushText(internalChanges, 'Commercial assigné', prev.assignedSalesName, next.assignedSalesName);
    if ((prev.leadTime?.supplierLeadDays ?? 0) !== (next.leadTime?.supplierLeadDays ?? 0)) {
      internalChanges.push({
        field: 'Délai fournisseur',
        from: `${prev.leadTime?.supplierLeadDays ?? 0} j`,
        to: `${next.leadTime?.supplierLeadDays ?? 0} j`,
      });
    }
    if ((prev.leadTime?.internalLeadDays ?? 0) !== (next.leadTime?.internalLeadDays ?? 0)) {
      internalChanges.push({
        field: 'Délai interne',
        from: `${prev.leadTime?.internalLeadDays ?? 0} j`,
        to: `${next.leadTime?.internalLeadDays ?? 0} j`,
      });
    }
  }

  // Rental period
  if (next.mode === 'location' || prev.mode === 'location') {
    const pStart = prev.rentalPeriod
      ? `${fmtDate(prev.rentalPeriod.startDate)} ${cleanText(prev.rentalPeriod.startTime)}`.trim()
      : '';
    const nStart = next.rentalPeriod
      ? `${fmtDate(next.rentalPeriod.startDate)} ${cleanText(next.rentalPeriod.startTime)}`.trim()
      : '';
    if (pStart !== nStart) {
      changes.push({
        field: 'Début location',
        from: pStart || EMPTY_LABEL,
        to: nStart || EMPTY_LABEL,
      });
    }
    const pEnd = prev.rentalPeriod
      ? `${fmtDate(prev.rentalPeriod.endDate)} ${cleanText(prev.rentalPeriod.endTime)}`.trim()
      : '';
    const nEnd = next.rentalPeriod
      ? `${fmtDate(next.rentalPeriod.endDate)} ${cleanText(next.rentalPeriod.endTime)}`.trim()
      : '';
    if (pEnd !== nEnd) {
      changes.push({
        field: 'Fin location',
        from: pEnd || EMPTY_LABEL,
        to: nEnd || EMPTY_LABEL,
      });
    }
    pushText(
      changes,
      'Lieu de l’événement',
      prev.rentalPeriod?.eventLocation,
      next.rentalPeriod?.eventLocation,
      110,
    );
  }

  // Attachment
  if (!prev.attachment && next.attachment) {
    changes.push({
      field: 'Photo du site',
      from: 'Aucune',
      to: next.attachment.fileName || 'Ajoutée',
    });
  } else if (prev.attachment && !next.attachment) {
    changes.push({
      field: 'Photo du site',
      from: prev.attachment.fileName || 'Présente',
      to: 'Supprimée',
    });
  } else if (prev.attachment && next.attachment) {
    if (prev.attachment.url !== next.attachment.url) {
      changes.push({
        field: 'Photo du site',
        from: prev.attachment.fileName || 'Ancienne photo',
        to: next.attachment.fileName || 'Remplacée',
      });
    }
    pushText(changes, 'Légende photo', prev.attachment.caption, next.attachment.caption);
  }

  // Products
  const prevMap = new Map(prev.products.map((p) => [p.id, p]));
  const nextMap = new Map(next.products.map((p) => [p.id, p]));

  for (const line of next.products) {
    const old = prevMap.get(line.id);
    const label = cleanText(line.name) || cleanText(line.reference) || 'Ligne produit';
    if (!old) {
      changes.push({
        field: 'Produit ajouté',
        from: '—',
        to: `${truncateSnippet(label, 52)} × ${line.quantity}`,
      });
      continue;
    }
    pushText(changes, `${truncateSnippet(label, 38)} · Référence`, old.reference, line.reference);
    pushText(changes, 'Désignation produit', old.name, line.name, 70);
    if (old.quantity !== line.quantity) {
      changes.push({
        field: `${truncateSnippet(label, 38)} · Qté`,
        from: String(old.quantity),
        to: String(line.quantity),
      });
    }
    if (Math.abs(old.purchasePriceHT - line.purchasePriceHT) > 0.005) {
      changes.push({
        field: `${truncateSnippet(label, 38)} · PU achat HT`,
        from: formatCurrency(old.purchasePriceHT),
        to: formatCurrency(line.purchasePriceHT),
      });
    }
    if (!isSupplier) {
      if (Math.abs(old.salePriceHT - line.salePriceHT) > 0.005) {
        internalChanges.push({
          field: `${truncateSnippet(label, 38)} · PU vente HT`,
          from: formatCurrency(old.salePriceHT),
          to: formatCurrency(line.salePriceHT),
        });
      }
      if (Math.abs(old.discountPercent - line.discountPercent) > 0.005) {
        internalChanges.push({
          field: `${truncateSnippet(label, 38)} · Remise`,
          from: `${old.discountPercent} %`,
          to: `${line.discountPercent} %`,
        });
      }
    }
    if ((old.screenShape ?? 'plat') !== (line.screenShape ?? 'plat')) {
      changes.push({
        field: `${truncateSnippet(label, 38)} · Forme`,
        from: LED_SHAPE_SHORT_LABELS[old.screenShape ?? 'plat'],
        to: LED_SHAPE_SHORT_LABELS[line.screenShape ?? 'plat'],
      });
    }
    if (old.environment !== line.environment) {
      changes.push({
        field: `${truncateSnippet(label, 38)} · Environnement`,
        from: old.environment ? formatLedEnvironmentLabel(old.environment) : EMPTY_LABEL,
        to: line.environment ? formatLedEnvironmentLabel(line.environment) : EMPTY_LABEL,
      });
    }
  }

  for (const old of prev.products) {
    if (!nextMap.has(old.id)) {
      const label = cleanText(old.name) || cleanText(old.reference) || 'Ligne produit';
      changes.push({
        field: 'Produit retiré',
        from: `${truncateSnippet(label, 52)} × ${old.quantity}`,
        to: 'Retiré',
      });
    }
  }

  // Commercial totals & fees (strictly internal)
  let internalPriceDetails: string | undefined;
  if (!isSupplier) {
    const prevDisc =
      prev.globalDiscountType === 'percent'
        ? `${prev.globalDiscountValue} %`
        : formatCurrency(prev.globalDiscountValue);
    const nextDisc =
      next.globalDiscountType === 'percent'
        ? `${next.globalDiscountValue} %`
        : formatCurrency(next.globalDiscountValue);
    if (
      prev.globalDiscountType !== next.globalDiscountType ||
      Math.abs(prev.globalDiscountValue - next.globalDiscountValue) > 0.005
    ) {
      internalChanges.push({field: 'Remise globale', from: prevDisc, to: nextDisc});
    }
    if (Math.abs(prev.shippingFeeHT - next.shippingFeeHT) > 0.005) {
      internalChanges.push({
        field: 'Frais de livraison HT',
        from: formatCurrency(prev.shippingFeeHT),
        to: formatCurrency(next.shippingFeeHT),
      });
    }
    if (Math.abs(prev.installationFeeHT - next.installationFeeHT) > 0.005) {
      internalChanges.push({
        field: 'Frais d’installation HT',
        from: formatCurrency(prev.installationFeeHT),
        to: formatCurrency(next.installationFeeHT),
      });
    }
    if (prev.taxMode !== next.taxMode) {
      internalChanges.push({field: 'Affichage fiscal', from: prev.taxMode, to: next.taxMode});
    }
    pushText(internalChanges, 'Notes internes', prev.internalNotes, next.internalNotes, 100);

    const prevTotals = computeTotals(prev);
    const nextTotals = computeTotals(next);
    if (
      Math.abs(prevTotals.totalHT - nextTotals.totalHT) > 0.005 ||
      Math.abs(prevTotals.totalTTC - nextTotals.totalTTC) > 0.005
    ) {
      internalPriceDetails = `Total HT : ${formatCurrency(prevTotals.totalHT)} → ${formatCurrency(nextTotals.totalHT)} · TTC : ${formatCurrency(prevTotals.totalTTC)} → ${formatCurrency(nextTotals.totalTTC)}`;
    }
  }

  // Notes shared with supplier / client
  pushText(changes, 'Notes fournisseur', prev.supplierNotes, next.supplierNotes, 100);
  pushText(changes, 'Notes client', prev.clientNotes, next.clientNotes, 100);

  // Technical checklist (strictly internal in audit trail; shared subset is projected server-side on read)
  let checklistChanged = false;
  if (!isSupplier) {
    const prevNorm = normalizeEstimationChecklist(prev.checklist);
    const nextNorm = normalizeEstimationChecklist(next.checklist);
    const canonical = (c: typeof prevNorm) => {
      const sortObj = <T>(rec: Record<string, T>) =>
        Object.fromEntries(
          Object.keys(rec)
            .sort()
            .map((k) => [k, rec[k]]),
        );
      return JSON.stringify({
        activeMode: c.activeMode,
        vente: {
          answers: sortObj(c.vente.answers),
          sectionNotes: sortObj(c.vente.sectionNotes),
        },
        location: {
          answers: sortObj(c.location.answers),
          sectionNotes: sortObj(c.location.sectionNotes),
        },
      });
    };
    if (canonical(prevNorm) !== canonical(nextNorm)) {
      checklistChanged = true;
      internalChanges.push({
        field: 'Questions à poser',
        from: prev.checklist ? 'Version précédente' : EMPTY_LABEL,
        to: 'Mis à jour',
      });
    }
  }

  const totalCount = changes.length + internalChanges.length;
  const hasAnyChange = totalCount > 0 || Boolean(internalPriceDetails);
  const internalOnly = changes.length === 0 && (internalChanges.length > 0 || Boolean(internalPriceDetails));

  const summary = !hasAnyChange
    ? ''
    : internalOnly
      ? `${internalChanges.length} modification${internalChanges.length > 1 ? 's' : ''} interne${internalChanges.length > 1 ? 's' : ''} enregistrée${internalChanges.length > 1 ? 's' : ''}.`
      : `${changes.length} champ${changes.length > 1 ? 's' : ''} modifié${changes.length > 1 ? 's' : ''}${
          internalChanges.length > 0 ? ' (dont éléments tarifaires/internes)' : ''
        }.`;

  return {
    changes,
    internalChanges,
    internalPriceDetails,
    internalOnly,
    checklistChanged,
    summary,
    hasAnyChange,
  };
}

export function seedAuditLogFromEstimations(estimations: Estimation[]): AuditLogEntry[] {
  const entries: AuditLogEntry[] = [];
  for (const est of estimations) {
    const clientLabel = est.client.company || est.client.name || 'Client';
    for (const h of est.history) {
      entries.push({
        ...h,
        estimationId: est.id,
        estimationNumber: est.number,
        orderNumber: est.orderNumber,
        clientLabel,
        mode: est.mode,
      });
    }
  }
  entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return entries;
}
