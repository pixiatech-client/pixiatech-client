import {DEFAULT_WAREHOUSE_ADDRESS} from '@/lib/estimation-new/shared/permissions';
import {
  resolveInvoicePdfTheme,
  type InvoiceElementStyle,
  type InvoicePdfConfig,
} from '@/lib/estimation-new/shared/invoicePdfSettings';
import {
  CHANNEL_LABELS,
  INVOICE_TYPE_LABELS,
  getDisplayStatusLabel,
  getForwarderEffectiveStatus,
  getSupplierEffectiveStatus,
  isOrderStatus,
  type Customer,
  type Estimation,
  type Invoice,
  type Supplier,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {
  computeLinePurchaseHT,
  computeLineSaleHT,
  formatCurrency,
  formatDateShort,
  formatRentalDuration,
} from './calculations';
import {computePaymentSummary} from './commerce';
import {formatDateLongFr, getCommittedClientDate} from './leadTime';
import {computeLedTechnicalSpecs} from './ledSpecs';
import {getDisplayPrimaryRef, shouldShowOrderNumber} from '@/lib/estimation-new/shared/orderRules';
import {
  groupSharedQuestionsBySection,
  sanitizeSharedQuestionNotes,
  type SharedQuestionSectionGroup,
} from '@/lib/estimation-new/shared/checklist';
import {
  hasVisibleSection,
  isExternalPartnerRole,
  safeComputeTotals,
} from './permissionsApi';

export type PdfDocumentKind =
  | 'estimation'
  | 'commande'
  | 'facture'
  | 'avoir'
  | 'bon_preparation'
  | 'fiche_transport'
  | 'bon_livraison'
  | 'contrat_location';

export type PdfStatusTone = 'paid' | 'pending' | 'credit' | 'neutral' | 'provisional';

export interface PdfPartyBlock {
  heading: string;
  name: string;
  contactName?: string;
  addressLines: string[];
  email?: string;
  phone?: string;
  legalLines: string[];
}

export interface PdfContextFact {
  label: string;
  value: string;
}

export interface PdfTableColumn {
  key: 'ref' | 'designation' | 'qty' | 'unitPrice' | 'discount' | 'total';
  label: string;
  align: 'left' | 'right';
}

export interface PdfProductRow {
  id: string;
  reference: string;
  name: string;
  specs?: string;
  ledSummary?: string;
  quantity: string;
  unitPriceHT?: string;
  discount?: string;
  totalHT?: string;
}

export interface PdfSummaryLine {
  label: string;
  value: string;
  emphasis?: 'normal' | 'subtotal' | 'grand' | 'credit';
}

export interface PdfInvoicePrimaryRow {
  label: string;
  description?: string;
  amountHT: string;
  vatLabel: string;
  vatAmount: string;
  amountTTC: string;
  isCredit: boolean;
}

export interface PdfTransactionRow {
  date: string;
  method: string;
  reference: string;
  kind: string;
  amountTTC: string;
}

export interface PdfDocumentModel {
  kind: PdfDocumentKind;
  fileName: string;
  kicker: string;
  title: string;
  reference: string;
  secondaryRef?: string;
  modeLabel: 'Vente' | 'Location';
  statusLabel: string;
  statusTone: PdfStatusTone;
  issuedAtLabel: string;
  dueOrValidityLabel?: string;
  relatedInvoiceNumber?: string;
  versionLabel: string;
  theme?: {
    accentHex: string;
    primaryHex: string;
    accentRgb: [number, number, number];
    primaryRgb: [number, number, number];
    bgColor: string;
    backgroundUrl?: string | null;
    logoUrl?: string | null;
    brandName?: string;
    brandTagline?: string;
    paymentSummaryHeading?: string;
    paymentHistoryHeading?: string;
    showTopAccentBar: boolean;
    elementStyles?: Record<string, InvoiceElementStyle>;
  };
  emitter: PdfPartyBlock;
  recipient: PdfPartyBlock;
  secondaryAddress?: {
    heading: string;
    lines: string[];
  };
  contextFacts: PdfContextFact[];
  invoicePrimaryRow?: PdfInvoicePrimaryRow;
  productColumns: PdfTableColumn[];
  productRows: PdfProductRow[];
  productSectionTitle?: string;
  productSummaryMeta?: string;
  totals: PdfSummaryLine[];
  paymentSummaryLines: PdfSummaryLine[];
  recentTransactions: PdfTransactionRow[];
  clientTechnicalInfo?: SharedQuestionSectionGroup[];
  notesHeading?: string;
  notesBody?: string;
  paymentInstructionsTitle?: string;
  paymentInstructionsBody?: string;
  legalLines: string[];
  showSignatureBox: boolean;
  signatureTitle: string;
  signatureHint: string;
  deliverySlipMeta?: {
    shipmentLabel: string;
    deliveryDate: string;
    stampTitle: string;
    stampText: string;
    reservesTitle: string;
    reservesHint: string;
    offlineCodeTitle: string;
    offlineCodeHint: string;
  };
  signedContractMeta?: {
    signed: boolean;
    signedBy?: string;
    signedAtLabel?: string;
    signatureText?: string;
  };
  footerLeft: string;
  footerCenter: string;
  isExternal: boolean;
  isInvoiceDoc: boolean;
}

export interface BuildPdfDocumentInput {
  estimation: Estimation;
  invoice?: Invoice | null;
  customer?: Customer | null;
  role: UserRole;
  supplier?: Supplier;
  warehouseAddress?: string;
  generatedAtIso?: string;
  documentKind?: PdfDocumentKind;
  shipmentId?: string;
  invoicePdfConfig?: InvoicePdfConfig | null;
}

export const PIXIATECH_COMPANY_META = {
  brand: 'PixiaTech',
  legalName: 'PixiaTech SAS',
  tagline: 'Écrans LED professionnels & intégration audiovisuelle',
  email: 'contact@pixiatech.fr',
  billingEmail: 'facturation@pixiatech.fr',
  phone: '+33 1 86 95 42 10',
  siret: '894 217 605 00024',
  vatNumber: 'FR47894217605',
  rcs: 'RCS Bobigny B 894 217 605',
  capital: 'Capital social : 50 000 €',
  iban: 'FR76 3000 4028 3700 0104 9281 745',
  bic: 'BNPAFRPPXXX',
} as const;

/** Normalize Unicode punctuation & spaces for built-in PDF fonts (WinAnsi/Helvetica). */
export function sanitizePdfText(value: string | undefined | null): string {
  if (!value) return '';
  return String(value)
    .replace(/[\u202F\u00A0\u2009]/g, ' ')
    .replace(/\u2212/g, '-')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .trim();
}

/** Build a safe, clean French filename for downloaded PDF files. */
export function buildPdfFileName(prefix: string, reference: string): string {
  const safePrefix = sanitizePdfText(prefix)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const safeRef = sanitizePdfText(reference)
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${safePrefix || 'Document'}-${safeRef || 'PixiaTech'}.pdf`;
}

function splitAddressLines(raw?: string): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(/\r?\n|,\s*(?=\d{5}\b)/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function formatSiret(siret?: string): string {
  if (!siret) return '';
  const digits = siret.replace(/\D/g, '');
  if (digits.length === 14) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return siret;
}

function formatSignedAmount(value: number, isNegative: boolean): string {
  const absFormatted = formatCurrency(Math.abs(value));
  return isNegative ? `−${absFormatted}` : absFormatted;
}

function formatMethodLabel(method: 'carte' | 'virement' | 'lien_securise'): string {
  if (method === 'carte') return 'Carte bancaire';
  if (method === 'virement') return 'Virement bancaire';
  return 'Lien sécurisé';
}

function formatTxKindLabel(kind: 'paiement' | 'remboursement' | 'echec'): string {
  if (kind === 'paiement') return 'Paiement reçu';
  if (kind === 'remboursement') return 'Remboursement';
  return 'Échec';
}

function formatInvoiceStatusMeta(status: Invoice['status'], type: Invoice['type']): {
  label: string;
  tone: PdfStatusTone;
} {
  if (type === 'avoir') {
    return {label: status === 'payee' ? 'Avoir émis & réglé' : 'Avoir émis', tone: 'credit'};
  }
  switch (status) {
    case 'payee':
      return {label: 'Payée', tone: 'paid'};
    case 'emise':
      return {label: 'À régler', tone: 'pending'};
    case 'expiree':
      return {label: 'Expirée', tone: 'pending'};
    case 'annulee':
    default:
      return {label: 'Annulée', tone: 'neutral'};
  }
}

export function buildPdfDocumentModel(input: BuildPdfDocumentInput): PdfDocumentModel {
  const {
    estimation,
    invoice,
    customer,
    role,
    supplier,
    warehouseAddress,
    documentKind,
    shipmentId,
    invoicePdfConfig,
  } = input;
  const resolvedCompanyAddress = warehouseAddress?.trim() || DEFAULT_WAREHOUSE_ADDRESS;

  const isSupplier = role === 'fournisseur';
  const isForwarder = role === 'transitaire';
  const isExternal = isExternalPartnerRole(role);
  const isClient = role === 'client';

  const canSeeIdentity = hasVisibleSection(estimation, role, 'clientIdentity');
  const canSeeAddress = hasVisibleSection(estimation, role, 'deliveryAddress');
  const canSeeProducts = hasVisibleSection(estimation, role, 'products');
  const canSeePurchasePrice = hasVisibleSection(estimation, role, 'purchasePriceHT');
  const canSeeLeadTimes = hasVisibleSection(estimation, role, 'leadTimes');
  const canSeeInstructions = hasVisibleSection(estimation, role, 'supplierInstructions');

  const totals = safeComputeTotals(estimation);
  const paymentSummary = isExternal ? null : computePaymentSummary(estimation);
  const committedDate =
    canSeeLeadTimes && estimation.leadTime ? getCommittedClientDate(estimation.leadTime) : undefined;
  const client = estimation.client ?? ({} as Estimation['client']);
  const primaryShipment =
    (shipmentId && estimation.shipments?.find((s) => s.id === shipmentId)) ||
    estimation.shipments?.[0];
  const receipt = estimation.receipt;

  const billingAddress = !isExternal
    ? client.sameBillingAsShipping
      ? client.address
      : client.billingAddress || customer?.billingAddress || client.address
    : '';

  const shippingAddress = isExternal
    ? canSeeAddress
      ? estimation.visibleDeliveryAddress || client.address || ''
      : ''
    : primaryShipment?.destination || client.address || customer?.shippingAddress || '';

  const modeLabel: 'Vente' | 'Location' = estimation.mode === 'vente' ? 'Vente' : 'Location';
  const vatPercent = Math.round((estimation.vatRate ?? 0.2) * 100);
  const dossierRef = getDisplayPrimaryRef(estimation);

  const isDeliverySlip = documentKind === 'bon_livraison';
  const isRentalContract = documentKind === 'contrat_location';
  const isForcedEstimation = documentKind === 'estimation';

  // Build product columns & rows respecting strict role redaction.
  const showPriceCols = !isDeliverySlip && (!isExternal || canSeePurchasePrice);
  const showDiscountCol = !isDeliverySlip && !isExternal;

  const productColumns: PdfTableColumn[] = [
    {key: 'ref', label: 'Référence', align: 'left'},
    {key: 'designation', label: 'Désignation & spécifications', align: 'left'},
    {key: 'qty', label: 'Qté', align: 'right'},
  ];
  if (showPriceCols) {
    productColumns.push({
      key: 'unitPrice',
      label: isExternal ? 'PU achat HT' : 'PU HT',
      align: 'right',
    });
  }
  if (showDiscountCol) {
    productColumns.push({key: 'discount', label: 'Remise', align: 'right'});
  }
  if (showPriceCols) {
    productColumns.push({key: 'total', label: 'Total HT', align: 'right'});
  }

  const productRows: PdfProductRow[] = canSeeProducts
    ? (estimation.products ?? []).map((line) => {
        let ledSummary: string | undefined;
        if (line.category === 'dalle') {
          const led = computeLedTechnicalSpecs(line, estimation);
          const parts = [
            led.shapeLabel,
            `${led.dimensionsCompactLabel}`,
            led.pixelPitchLabel,
            `${led.surfaceM2.toFixed(2).replace('.', ',')} m²`,
            led.resolutionLabel,
          ];
          ledSummary = parts.filter(Boolean).join(' · ');
        }
        return {
          id: line.id,
          reference: line.reference,
          name: line.name,
          specs: line.specs || undefined,
          ledSummary,
          quantity: String(line.quantity),
          unitPriceHT: showPriceCols
            ? formatCurrency(isExternal ? line.purchasePriceHT : line.salePriceHT)
            : undefined,
          discount: showDiscountCol
            ? line.discountPercent > 0
              ? `${line.discountPercent} %`
              : '—'
            : undefined,
          totalHT: showPriceCols
            ? formatCurrency(
                isExternal
                  ? computeLinePurchaseHT({
                      ...line,
                      purchasePriceHT: line.purchasePriceHT ?? 0,
                    })
                  : computeLineSaleHT(line),
              )
            : undefined,
        };
      })
    : [];

  const productSummaryParts: string[] = [];
  if (canSeeProducts && productRows.length > 0) {
    productSummaryParts.push(`${productRows.length} ligne${productRows.length > 1 ? 's' : ''}`);
    if (totals.totalCabinetCount > 0) {
      productSummaryParts.push(
        `${totals.totalCabinetCount} dalle${totals.totalCabinetCount > 1 ? 's' : ''}`,
      );
    }
    if (totals.totalSurfaceM2 > 0) {
      productSummaryParts.push(`${totals.totalSurfaceM2.toFixed(2).replace('.', ',')} m²`);
    }
  }
  const productSummaryMeta =
    productSummaryParts.length > 0 ? productSummaryParts.join(' · ') : undefined;

  const isInvoiceDoc = Boolean(
    !isDeliverySlip && !isRentalContract && !isForcedEstimation && invoice && !isExternal && paymentSummary,
  );
  const isCreditNote = Boolean(isInvoiceDoc && invoice?.type === 'avoir');

  const emitter: PdfPartyBlock =
    supplier && isSupplier
      ? {
          heading: 'Fournisseur',
          name: supplier.name,
          contactName: supplier.contactName,
          addressLines: [`${supplier.city}, ${supplier.country}`],
          email: supplier.email,
          phone: supplier.phone,
          legalLines: [`Délai standard : ${supplier.leadTimeDays}`],
        }
      : {
          heading: 'Émetteur',
          name: PIXIATECH_COMPANY_META.legalName,
          contactName: PIXIATECH_COMPANY_META.tagline,
          addressLines: splitAddressLines(resolvedCompanyAddress),
          email: isInvoiceDoc ? PIXIATECH_COMPANY_META.billingEmail : PIXIATECH_COMPANY_META.email,
          phone: PIXIATECH_COMPANY_META.phone,
          legalLines: [
            `SIRET : ${PIXIATECH_COMPANY_META.siret}`,
            `TVA Intra. : ${PIXIATECH_COMPANY_META.vatNumber}`,
            PIXIATECH_COMPANY_META.rcs,
          ],
        };

  const clientLegalLines: string[] = [];
  if (!isExternal && customer) {
    if (customer.legalForm) clientLegalLines.push(`Forme juridique : ${customer.legalForm}`);
    if (customer.siret) clientLegalLines.push(`SIRET : ${formatSiret(customer.siret)}`);
    if (customer.vatNumber) clientLegalLines.push(`TVA Intra. : ${customer.vatNumber}`);
  }

  const recipient: PdfPartyBlock = isExternal
    ? {
        heading: 'Destinataire / Livraison',
        name: canSeeIdentity
          ? client.company || client.name || 'Destinataire'
          : 'Identité client confidentielle',
        contactName: canSeeIdentity && client.company ? client.name : undefined,
        addressLines: canSeeAddress
          ? splitAddressLines(shippingAddress)
          : ['Adresse de livraison non partagée'],
        email: canSeeIdentity ? client.email : undefined,
        phone: canSeeIdentity ? client.phone : undefined,
        legalLines: [],
      }
    : {
        heading: isInvoiceDoc ? 'Facturé à' : 'Client',
        name: client.company || customer?.company || client.name || 'Client',
        contactName:
          client.company || customer?.company ? client.name || customer?.name : undefined,
        addressLines: splitAddressLines(billingAddress || shippingAddress),
        email: client.email || customer?.email,
        phone: client.phone || customer?.phone,
        legalLines: clientLegalLines,
      };

  const showSeparateShipping =
    !isExternal &&
    Boolean(shippingAddress) &&
    shippingAddress.trim() !== billingAddress.trim();

  const secondaryAddress = showSeparateShipping
    ? {
        heading: 'Adresse de livraison',
        lines: splitAddressLines(shippingAddress),
      }
    : !isExternal && estimation.mode === 'location' && estimation.rentalPeriod?.eventLocation
      ? {
          heading: 'Lieu de l’événement',
          lines: splitAddressLines(estimation.rentalPeriod.eventLocation),
        }
      : undefined;

  // Context metadata strip
  const contextFacts: PdfContextFact[] = [
    {label: 'Dossier', value: dossierRef},
    {label: 'Type', value: modeLabel},
    {label: 'Version', value: `v${invoice ? invoice.estimateVersion : estimation.currentVersion}`},
  ];
  if (!isExternal && !isClient) {
    contextFacts.push({label: 'Canal', value: CHANNEL_LABELS[estimation.channel]});
  }
  if (estimation.mode === 'location' && estimation.rentalPeriod && !isExternal) {
    contextFacts.push({
      label: 'Période',
      value: `${formatDateShort(estimation.rentalPeriod.startDate)} (${estimation.rentalPeriod.startTime}) → ${formatDateShort(estimation.rentalPeriod.endDate)} (${estimation.rentalPeriod.endTime}) · ${formatRentalDuration(estimation.rentalPeriod)}`,
    });
  } else if (committedDate) {
    contextFacts.push({label: 'Livraison prévue', value: formatDateLongFr(committedDate)});
  }
  const trackingNo = receipt?.trackingNumber || primaryShipment?.trackingNumber;
  if (trackingNo) {
    const carrier = receipt?.carrier || primaryShipment?.carrier;
    contextFacts.push({
      label: 'Expédition',
      value: carrier ? `${carrier} · ${trackingNo}` : trackingNo,
    });
  }
  if (invoice?.relatedInvoiceNumber) {
    contextFacts.push({label: 'Facture d’origine', value: invoice.relatedInvoiceNumber});
  }

  // Determine document kind, titles, status & filename.
  let kind: PdfDocumentKind;
  let kicker: string;
  let title: string;
  let reference: string;
  let secondaryRef: string | undefined;
  let statusLabel: string;
  let statusTone: PdfStatusTone;
  let issuedAtLabel: string;
  let dueOrValidityLabel: string | undefined;
  let fileNamePrefix: string;

  if (isDeliverySlip) {
    kind = 'bon_livraison';
    kicker = 'Preuve de livraison papier (secours)';
    title = 'Bon de livraison';
    reference = dossierRef;
    secondaryRef = primaryShipment?.label
      ? `${primaryShipment.label}${primaryShipment.trackingNumber ? ` · Suivi ${primaryShipment.trackingNumber}` : ''}`
      : undefined;
    statusLabel =
      primaryShipment?.status === 'livree'
        ? 'Livrée'
        : primaryShipment?.status === 'prete'
          ? 'Prête à partir'
          : 'À préparer';
    statusTone = primaryShipment?.status === 'livree' ? 'paid' : 'neutral';
    issuedAtLabel = `Édité le ${formatDateShort(input.generatedAtIso || new Date().toISOString())}`;
    if (primaryShipment?.estimatedDeliveryDate || committedDate) {
      dueOrValidityLabel = `Livraison prévue : ${formatDateLongFr(primaryShipment?.estimatedDeliveryDate || committedDate || '')}`;
    }
    fileNamePrefix = 'Bon-livraison';
  } else if (isRentalContract) {
    const ext = estimation as unknown as {
      contractSigned?: boolean;
      contractSignedAt?: string;
      contractSignedBy?: string;
      signatureDate?: string;
      signatureName?: string;
    };
    const isSigned = Boolean(
      ext.contractSigned || ext.contractSignedAt || estimation.clientConfirmedReceiptAt,
    );
    kind = 'contrat_location';
    kicker = 'Contrat de location';
    title = 'Contrat de location LED';
    reference = dossierRef;
    secondaryRef = estimation.orderNumber ? `Réf. estimation ${estimation.number}` : undefined;
    statusLabel = isSigned ? 'Signé' : 'En attente de signature';
    statusTone = isSigned ? 'paid' : 'pending';
    issuedAtLabel = `Émis le ${formatDateShort(estimation.createdAt)}`;
    if (estimation.rentalPeriod) {
      dueOrValidityLabel = `Location du ${formatDateShort(estimation.rentalPeriod.startDate)} au ${formatDateShort(estimation.rentalPeriod.endDate)}`;
    }
    fileNamePrefix = 'Contrat-location';
  } else if (isForcedEstimation) {
    kind = 'estimation';
    kicker = 'Proposition commerciale';
    title = 'Estimation LED';
    reference = estimation.number;
    statusLabel = customer?.accessStatus === 'provisional' ? 'Estimation provisoire' : getDisplayStatusLabel(estimation.status, role);
    statusTone = 'provisional';
    issuedAtLabel = `Émis le ${formatDateShort(estimation.createdAt)}`;
    if (estimation.expiresAt) {
      dueOrValidityLabel = `Valable jusqu’au ${formatDateShort(estimation.expiresAt)}`;
    }
    fileNamePrefix = 'Estimation';
  } else if (isInvoiceDoc && invoice) {
    kind = invoice.type === 'avoir' ? 'avoir' : 'facture';
    kicker = invoice.type === 'avoir' ? 'Avoir comptable' : 'Document fiscal';
    title = INVOICE_TYPE_LABELS[invoice.type];
    reference = invoice.number;
    secondaryRef = `Dossier ${dossierRef}${estimation.orderNumber ? ` (${estimation.number})` : ''}`;
    const invStatus = formatInvoiceStatusMeta(invoice.status, invoice.type);
    statusLabel = invStatus.label;
    statusTone = invStatus.tone;
    issuedAtLabel = `Émise le ${formatDateShort(invoice.issuedAt)}`;
    if (invoice.paidAt) {
      dueOrValidityLabel = `Réglée le ${formatDateShort(invoice.paidAt)}`;
    } else if (invoice.dueAt) {
      dueOrValidityLabel = `Échéance le ${formatDateShort(invoice.dueAt)}`;
    }
    fileNamePrefix = invoice.type === 'avoir' ? 'Avoir' : 'Facture';
  } else if (isForwarder) {
    kind = 'fiche_transport';
    kicker = 'Logistique externe';
    title = 'Fiche de transport';
    reference = dossierRef;
    secondaryRef = estimation.orderNumber ? `Réf. estimation ${estimation.number}` : undefined;
    const effStatus = getForwarderEffectiveStatus(estimation) ?? estimation.status;
    statusLabel = getDisplayStatusLabel(effStatus, role);
    statusTone = 'neutral';
    issuedAtLabel = `Émis le ${formatDateShort(estimation.createdAt)}`;
    fileNamePrefix = 'Fiche-transport';
  } else if (isSupplier) {
    kind = 'bon_preparation';
    kicker = 'Production fournisseur';
    title = 'Bon de préparation';
    reference = dossierRef;
    secondaryRef = estimation.orderNumber ? `Réf. estimation ${estimation.number}` : undefined;
    const effStatus = getSupplierEffectiveStatus(estimation) ?? estimation.status;
    statusLabel = getDisplayStatusLabel(effStatus, role);
    statusTone = 'neutral';
    issuedAtLabel = `Émis le ${formatDateShort(estimation.createdAt)}`;
    if (committedDate) dueOrValidityLabel = `Échéance client : ${formatDateLongFr(committedDate)}`;
    fileNamePrefix = 'Bon-preparation';
  } else if (
    (shouldShowOrderNumber(estimation.status) && Boolean(estimation.orderNumber)) ||
    isOrderStatus(estimation.status)
  ) {
    const latestInvoice =
      Array.isArray(estimation.invoices) && estimation.invoices.length > 0
        ? estimation.invoices[0]
        : null;
    kind = 'commande';
    kicker = 'Facture';
    title = 'Facture';
    reference = latestInvoice?.number || dossierRef;
    secondaryRef = `Estimation d’origine ${estimation.number}`;
    statusLabel =
      paymentSummary?.derivedStatus === 'paye'
        ? 'Payée'
        : paymentSummary?.derivedStatus === 'partiellement_paye'
          ? 'Partiellement payée'
          : paymentSummary?.derivedStatus === 'paiement_declare'
            ? 'Paiement déclaré'
            : getDisplayStatusLabel(estimation.status, role);
    statusTone =
      paymentSummary?.derivedStatus === 'paye'
        ? 'paid'
        : paymentSummary?.derivedStatus === 'partiellement_paye' ||
            paymentSummary?.derivedStatus === 'paiement_declare'
          ? 'pending'
          : 'neutral';
    issuedAtLabel = `Créée le ${formatDateShort(estimation.createdAt)}`;
    if (committedDate) dueOrValidityLabel = `Livraison prévue : ${formatDateLongFr(committedDate)}`;
    fileNamePrefix = 'Facture';
  } else {
    kind = 'estimation';
    kicker = 'Proposition commerciale';
    title = 'Estimation LED';
    reference = estimation.number;
    statusLabel = customer?.accessStatus === 'provisional' ? 'Estimation provisoire' : 'En attente de validation';
    statusTone = 'provisional';
    issuedAtLabel = `Émis le ${formatDateShort(estimation.createdAt)}`;
    if (estimation.expiresAt) {
      dueOrValidityLabel = `Valable jusqu’au ${formatDateShort(estimation.expiresAt)}`;
    }
    fileNamePrefix = 'Estimation';
  }

  // Primary invoice line & totals
  let invoicePrimaryRow: PdfInvoicePrimaryRow | undefined;
  const pdfTotals: PdfSummaryLine[] = [];

  if (isDeliverySlip) {
    // No prices on delivery slip
  } else if (isInvoiceDoc && invoice) {
    invoicePrimaryRow = {
      label: invoice.label,
      description: invoice.relatedInvoiceNumber
        ? `Rattaché à la facture ${invoice.relatedInvoiceNumber} · Dossier ${dossierRef}`
        : `Dossier ${dossierRef} · Version ${invoice.estimateVersion} (${modeLabel})`,
      amountHT: formatSignedAmount(invoice.amountHT, isCreditNote),
      vatLabel: `TVA ${vatPercent} %`,
      vatAmount: formatSignedAmount(invoice.vatAmount, isCreditNote),
      amountTTC: formatSignedAmount(invoice.amountTTC, isCreditNote),
      isCredit: isCreditNote,
    };
    pdfTotals.push(
      {label: 'Total HT', value: formatSignedAmount(invoice.amountHT, isCreditNote), emphasis: 'normal'},
      {
        label: `TVA (${vatPercent} %)`,
        value: formatSignedAmount(invoice.vatAmount, isCreditNote),
        emphasis: 'normal',
      },
      {
        label: isCreditNote ? 'Total avoir TTC' : 'Total facture TTC',
        value: formatSignedAmount(invoice.amountTTC, isCreditNote),
        emphasis: isCreditNote ? 'credit' : 'grand',
      },
    );
  } else if (isExternal && canSeePurchasePrice) {
    const purchaseTotal =
      typeof estimation.purchaseTotalHT === 'number'
        ? estimation.purchaseTotalHT
        : totals.purchaseSubtotalHT;
    pdfTotals.push({
      label: 'Total achat HT',
      value: formatCurrency(purchaseTotal),
      emphasis: 'grand',
    });
  } else if (!isExternal) {
    pdfTotals.push({
      label: 'Sous-total produits HT',
      value: formatCurrency(totals.productsSubtotalHT),
      emphasis: 'normal',
    });
    if (totals.globalDiscountHT > 0) {
      pdfTotals.push({
        label:
          estimation.globalDiscountType === 'percent'
            ? `Remise globale (${estimation.globalDiscountValue} %)`
            : 'Remise globale HT',
        value: `−${formatCurrency(Math.abs(totals.globalDiscountHT))}`,
        emphasis: 'normal',
      });
    }
    if (totals.shippingFeeHT > 0 || kind === 'estimation' || kind === 'commande') {
      pdfTotals.push({
        label: 'Livraison & transport HT',
        value: formatCurrency(totals.shippingFeeHT),
        emphasis: 'normal',
      });
    }
    if (totals.installationFeeHT > 0) {
      pdfTotals.push({
        label: 'Installation & mise en service HT',
        value: formatCurrency(totals.installationFeeHT),
        emphasis: 'normal',
      });
    }
    pdfTotals.push(
      {label: 'Total HT', value: formatCurrency(totals.totalHT), emphasis: 'subtotal'},
      {label: `TVA (${vatPercent} %)`, value: formatCurrency(totals.vatAmount), emphasis: 'normal'},
      {label: 'Total TTC', value: formatCurrency(totals.totalTTC), emphasis: 'grand'},
    );
  }

  // Payment summary & recent transactions (non-external)
  const paymentSummaryLines: PdfSummaryLine[] = [];
  const recentTransactions: PdfTransactionRow[] = [];
  if (
    !isDeliverySlip &&
    !isExternal &&
    paymentSummary &&
    (isInvoiceDoc || kind === 'commande' || isRentalContract || paymentSummary.netPaidTTC > 0)
  ) {
    if (isCreditNote) {
      paymentSummaryLines.push(
        {label: 'Total commande TTC', value: formatCurrency(totals.totalTTC), emphasis: 'normal'},
        {label: 'Total encaissé TTC', value: formatCurrency(paymentSummary.paidTTC), emphasis: 'normal'},
        {
          label: 'Total remboursé TTC',
          value: paymentSummary.refundedTTC > 0 ? `−${formatCurrency(paymentSummary.refundedTTC)}` : formatCurrency(0),
          emphasis: 'subtotal',
        },
        {
          label: 'Solde net encaissé',
          value: formatCurrency(paymentSummary.netPaidTTC),
          emphasis: 'grand',
        },
      );
    } else {
      paymentSummaryLines.push(
        {label: 'Total commande TTC', value: formatCurrency(totals.totalTTC), emphasis: 'normal'},
        {label: 'Déjà réglé (net)', value: formatCurrency(paymentSummary.netPaidTTC), emphasis: 'subtotal'},
        {
          label: 'Reste à payer',
          value: formatCurrency(paymentSummary.remainingTTC),
          emphasis: paymentSummary.remainingTTC <= 0.01 ? 'normal' : 'grand',
        },
      );
    }
    const validTx = (estimation.payments ?? [])
      .filter((tx) => tx.kind === 'paiement' || tx.kind === 'remboursement')
      .slice(0, 4);
    for (const tx of validTx) {
      recentTransactions.push({
        date: formatDateShort(tx.createdAt),
        method: formatMethodLabel(tx.method),
        reference: tx.providerRef || tx.invoiceNumber || '—',
        kind: formatTxKindLabel(tx.kind),
        amountTTC: formatSignedAmount(tx.amountTTC, tx.kind === 'remboursement'),
      });
    }
  }

  // Dedicated "Informations techniques du client" strictly for external partners (never client, never mixed with admin instructions).
  const clientTechnicalInfo = isExternal
    ? (() => {
        const sanitized = sanitizeSharedQuestionNotes(estimation.sharedQuestionNotes);
        const groups = groupSharedQuestionsBySection(sanitized);
        return groups.length > 0 ? groups : undefined;
      })()
    : undefined;

  // Notes (strictly admin instructions for partners, clientNotes for client)
  let notesHeading: string | undefined;
  let notesBody: string | undefined;
  if (isExternal) {
    if (canSeeInstructions && estimation.supplierNotes) {
      notesHeading = 'Instructions de préparation & conditionnement';
      notesBody = estimation.supplierNotes;
    }
  } else if (estimation.clientNotes) {
    notesHeading = 'Observations & conditions particulières';
    notesBody = estimation.clientNotes;
  }

  // Payment instructions & legal notices (French B2B compliance)
  let paymentInstructionsTitle: string | undefined;
  let paymentInstructionsBody: string | undefined;
  const legalLines: string[] = [];

  if (!isExternal && !isDeliverySlip) {
    paymentInstructionsTitle = 'Modalités de règlement';
    paymentInstructionsBody =
      isCreditNote
        ? `Avoir imputable sur votre prochaine facture ou remboursable par virement SEPA selon accord commercial.`
        : `Virement bancaire SEPA : IBAN ${PIXIATECH_COMPANY_META.iban} · BIC ${PIXIATECH_COMPANY_META.bic} (indiquer la référence ${reference}). Paiement par carte et lien sécurisé disponibles depuis votre espace client.`;
  }

  if (isDeliverySlip) {
    legalLines.push(
      'Bon de livraison papier de secours — À signer uniquement après vérification visuelle du matériel et des quantités.',
      'Toute anomalie (casse, manquant, carton endommagé) doit être inscrite de façon précise dans la zone « Réserves du client ».',
    );
  } else if (isRentalContract) {
    legalLines.push(
      'Contrat de location de matériel audiovisuel et écrans LED conclu entre PixiaTech SAS et le locataire désigné ci-dessus.',
      'Le matériel loué demeure la propriété exclusive de PixiaTech SAS. Il doit être restitué en bon état de fonctionnement à la date et heure convenues.',
    );
  } else if (isCreditNote) {
    legalLines.push(
      `Avoir conforme à l’article 289 du CGI · TVA au taux en vigueur de ${vatPercent} %.`,
      'Ce document annule et remplace à hauteur du montant indiqué la facturation d’origine référencée ci-dessus.',
    );
  } else if (isInvoiceDoc) {
    legalLines.push(
      `Facture conforme à l’article 289 du CGI · TVA au taux en vigueur de ${vatPercent} %.`,
      'Escompte pour paiement anticipé : néant. Tout retard de paiement entraîne de plein droit des pénalités égales au taux BCE majoré de 10 points ainsi qu’une indemnité forfaitaire de recouvrement de 40 € (art. L441-10 du Code de commerce).',
      'Clause de réserve de propriété : les marchandises demeurent la propriété de PixiaTech SAS jusqu’au paiement intégral du prix (art. 2367 du Code civil).',
    );
  } else if (kind === 'estimation') {
    legalLines.push(
      `Estimation établie en euros, TVA ${vatPercent} %. Offre valable jusqu’à la date indiquée ci-dessus, sous réserve de disponibilité des dalles et composants.`,
      'La présente estimation vaut bon de commande dès acceptation signée ou validation avec règlement de l’acompte depuis votre espace client sécurisé.',
    );
  } else if (kind === 'commande') {
    legalLines.push(
      `Facture établie par ${PIXIATECH_COMPANY_META.legalName}. Les livraisons et prestations techniques s’effectuent conformément à nos conditions générales de vente et de location.`,
      'Pour toute question relative au suivi ou à la facturation, contactez votre interlocuteur commercial PixiaTech.',
    );
  } else {
    legalLines.push(
      'Document interne d’exploitation logistique établi par PixiaTech SAS. Merci de contrôler les quantités et l’emballage avant expédition.',
    );
  }

  const fileName = buildPdfFileName(fileNamePrefix, reference);

  const extContract = estimation as unknown as {
    contractSigned?: boolean;
    contractSignedAt?: string;
    contractSignedBy?: string;
  };
  const contractSigned = Boolean(
    extContract.contractSigned || extContract.contractSignedAt || estimation.clientConfirmedReceiptAt,
  );
  const signedAtIso = extContract.contractSignedAt || estimation.clientConfirmedReceiptAt || '';

  const resolvedTheme = invoicePdfConfig
    ? resolveInvoicePdfTheme(invoicePdfConfig.themeId)
    : undefined;
  const isCustomInvoiceTarget = Boolean(
    invoicePdfConfig && !isExternal && (kind === 'commande' || (isInvoiceDoc && !isCreditNote))
  );

  const finalEmitter: PdfPartyBlock =
    isCustomInvoiceTarget && invoicePdfConfig
      ? {
          ...emitter,
          heading: invoicePdfConfig.emitterHeading || emitter.heading,
          name: invoicePdfConfig.companyName || emitter.name,
          contactName: invoicePdfConfig.companyTagline || emitter.contactName,
          addressLines: invoicePdfConfig.companyAddress
            ? splitAddressLines(invoicePdfConfig.companyAddress)
            : emitter.addressLines,
          email: invoicePdfConfig.companyEmail || emitter.email,
          phone: invoicePdfConfig.companyPhone || emitter.phone,
          legalLines: [
            invoicePdfConfig.companySiret ? `SIRET : ${invoicePdfConfig.companySiret}` : '',
            invoicePdfConfig.companyVat ? `TVA Intra. : ${invoicePdfConfig.companyVat}` : '',
            invoicePdfConfig.companyRcs || '',
          ].filter(Boolean),
        }
      : emitter;

  const finalRecipient: PdfPartyBlock =
    isCustomInvoiceTarget && invoicePdfConfig?.recipientHeading?.trim()
      ? {
          ...recipient,
          heading: invoicePdfConfig.recipientHeading.trim(),
        }
      : recipient;

  const finalTitle =
    isCustomInvoiceTarget && invoicePdfConfig?.title?.trim()
      ? invoicePdfConfig.title.trim()
      : title;
  const finalKicker =
    isCustomInvoiceTarget && invoicePdfConfig?.kicker?.trim()
      ? invoicePdfConfig.kicker.trim()
      : kicker;

  const finalContextFacts =
    isCustomInvoiceTarget && invoicePdfConfig && !invoicePdfConfig.showContextStrip
      ? []
      : contextFacts;
  const finalPaymentSummaryLines =
    isCustomInvoiceTarget && invoicePdfConfig && !invoicePdfConfig.showPaymentSummary
      ? []
      : paymentSummaryLines;
  const finalRecentTransactions =
    isCustomInvoiceTarget && invoicePdfConfig && !invoicePdfConfig.showPaymentHistory
      ? []
      : recentTransactions;
  const finalPaymentInstructionsTitle =
    isCustomInvoiceTarget && invoicePdfConfig
      ? invoicePdfConfig.showPaymentInstructions
        ? invoicePdfConfig.paymentInstructionsTitle || paymentInstructionsTitle
        : undefined
      : paymentInstructionsTitle;
  const finalPaymentInstructionsBody =
    isCustomInvoiceTarget && invoicePdfConfig
      ? invoicePdfConfig.showPaymentInstructions
        ? invoicePdfConfig.paymentInstructionsBody || paymentInstructionsBody
        : undefined
      : paymentInstructionsBody;
  const finalLegalLines =
    isCustomInvoiceTarget && invoicePdfConfig
      ? invoicePdfConfig.showLegalNotice
        ? invoicePdfConfig.legalFooterText?.trim()
          ? invoicePdfConfig.legalFooterText.split(/\r?\n/).filter(Boolean)
          : legalLines
        : []
      : legalLines;

  return {
    kind,
    fileName,
    kicker: finalKicker,
    title: finalTitle,
    reference,
    secondaryRef,
    modeLabel,
    statusLabel,
    statusTone,
    issuedAtLabel,
    dueOrValidityLabel,
    relatedInvoiceNumber: invoice?.relatedInvoiceNumber,
    versionLabel: `v${invoice ? invoice.estimateVersion : estimation.currentVersion}`,
    ...(resolvedTheme
      ? {
          theme: {
            accentHex: resolvedTheme.accentHex,
            primaryHex: resolvedTheme.primaryHex,
            accentRgb: resolvedTheme.accentRgb,
            primaryRgb: resolvedTheme.primaryRgb,
            bgColor: invoicePdfConfig?.bgColor || '#ffffff',
            backgroundUrl: invoicePdfConfig?.backgroundUrl || null,
            logoUrl: invoicePdfConfig?.logoUrl || null,
            brandName: invoicePdfConfig?.brandName,
            brandTagline: invoicePdfConfig?.brandTagline,
            paymentSummaryHeading: invoicePdfConfig?.paymentSummaryHeading,
            paymentHistoryHeading: invoicePdfConfig?.paymentHistoryHeading,
            showTopAccentBar: invoicePdfConfig?.showTopAccentBar ?? true,
            elementStyles: invoicePdfConfig?.elementStyles,
          },
        }
      : {}),
    emitter: finalEmitter,
    recipient: finalRecipient,
    secondaryAddress,
    contextFacts: finalContextFacts,
    invoicePrimaryRow,
    productColumns,
    productRows,
    productSectionTitle: isDeliverySlip
      ? 'Articles & quantités livrés'
      : isInvoiceDoc
        ? 'Rappel des articles du dossier'
        : isCustomInvoiceTarget && invoicePdfConfig?.productSectionTitle?.trim()
          ? invoicePdfConfig.productSectionTitle.trim()
          : 'Détail des prestations & équipements',
    productSummaryMeta,
    totals: pdfTotals,
    paymentSummaryLines: finalPaymentSummaryLines,
    recentTransactions: finalRecentTransactions,
    clientTechnicalInfo,
    notesHeading,
    notesBody,
    paymentInstructionsTitle: finalPaymentInstructionsTitle,
    paymentInstructionsBody: finalPaymentInstructionsBody,
    legalLines: finalLegalLines,
    showSignatureBox: kind === 'estimation' || kind === 'contrat_location',
    signatureTitle:
      kind === 'contrat_location' ? 'Signature du contrat de location' : 'Bon pour accord',
    signatureHint:
      kind === 'contrat_location'
        ? contractSigned
          ? `Contrat signé électroniquement par ${extContract.contractSignedBy || client.name || 'Client'}${signedAtIso ? ` le ${formatDateShort(signedAtIso)}` : ''}.`
          : 'Signature manuscrite précédée de la mention « Lu et approuvé »'
        : 'Date, nom du signataire, cachet et signature précédés de la mention « Lu et approuvé »',
    ...(isDeliverySlip
      ? {
          deliverySlipMeta: {
            shipmentLabel: primaryShipment?.label || 'Expédition principale',
            deliveryDate: (() => {
              const base =
                primaryShipment?.deliveredDate ||
                primaryShipment?.estimatedDeliveryDate ||
                committedDate ||
                '';
              const s = estimation.leadTime?.promisedTimeStart;
              const e = estimation.leadTime?.promisedTimeEnd;
              if (!s && !e) return base;
              return `${base}${base ? ' · ' : ''}${s || '--:--'} - ${e || '--:--'}`;
            })(),
            stampTitle: 'Cachet de l’entreprise',
            stampText: `${PIXIATECH_COMPANY_META.legalName}\nSIRET ${PIXIATECH_COMPANY_META.siret}\n${PIXIATECH_COMPANY_META.phone}`,
            reservesTitle: 'Réserves du client',
            reservesHint: 'Indiquer toute anomalie constatée à la réception (colis ouvert, produit abîmé, manquant).',
            offlineCodeTitle: 'Code client hors ligne (6 chiffres)',
            offlineCodeHint: 'À recopier manuellement depuis le téléphone du client si la validation en ligne est indisponible :',
          },
        }
      : {}),
    ...(isRentalContract
      ? {
          signedContractMeta: {
            signed: contractSigned,
            signedBy: extContract.contractSignedBy || client.name || 'Client',
            signedAtLabel: signedAtIso ? formatDateShort(signedAtIso) : undefined,
            signatureText: contractSigned
              ? `Signé numériquement — ${extContract.contractSignedBy || client.name || 'Client'}`
              : undefined,
          },
        }
      : {}),
    footerLeft: `${PIXIATECH_COMPANY_META.legalName} · ${resolvedCompanyAddress} · ${PIXIATECH_COMPANY_META.siret}`,
    footerCenter: `${PIXIATECH_COMPANY_META.email} · ${PIXIATECH_COMPANY_META.phone}`,
    isExternal,
    isInvoiceDoc,
  };
}
