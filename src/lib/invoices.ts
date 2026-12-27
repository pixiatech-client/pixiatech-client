import type { Firestore } from 'firebase-admin/firestore';

export interface InvoiceItem {
  productName: string;
  variantName?: string | null;
  productImage?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CompanySnapshot {
  companyName: string;
  companySiren: string;
  companySiret: string;
  companyVatNumber: string;
  companyAddress: string;
  companyCity: string;
  companyPostcode: string;
  companyCountry: string;
  companyPhone: string;
  companyEmail: string;
}

export type InvoiceStatus = 'draft' | 'generated' | 'sent' | 'failed' | 'pending' | 'in_progress' | 'completed' | 'archived' | 'trash';

export type InvoiceRequestStatus = 'pending' | 'in_progress' | 'completed' | 'archived' | 'trash';

export interface InvoiceRequestSummary {
  id: string;
  orderType: 'sale' | 'rental' | 'estimation_new';
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhoto: string;
  requestedAt: string;
  status: string;
  isB2B: boolean;
  hasPdf: boolean;
  invoiceNumber: string;
  issueDate: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  deliveryCost: number;
  vat: number;
  vatRate: number;
  totalTtc: number;
  siret: string;
  billingAddress: string;
  city: string;
  postalCode: string;
  country: string;
  pdfUrl: string;
  certPdfName: string;
  hasCustomCertPdf: boolean;
  certifiedUploadedAt?: string;
}

export const INVOICE_REQUEST_STATUSES: InvoiceRequestStatus[] = ['pending', 'in_progress', 'completed', 'archived'];

export interface InvoiceDoc extends CompanySnapshot {
  orderId: string;
  orderType: 'sale' | 'rental';
  customerId: string;
  customerEmail: string;
  customerName: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  isB2B: boolean;
  vatValidated: boolean;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  deliveryCost: number;
  vat: number;
  vatRate: number;
  totalTtc: number;
  orderDate: string;
  generatedAt: string;
  pdfContent: string;
  pdfSize: number;
  emailSentAt?: string;
}

export interface InvoiceAmounts {
  subtotal: number;
  discount: number;
  deliveryCost: number;
  vat: number;
  vatRate: number;
  totalTtc: number;
}

const COLLECTION = 'invoices';
const COUNTER_YEARLY = 'invoice';
const COUNTER_COLLECTION = 'counters';

export const SALE_BILLABLE_STATUSES = ['commande', 'archive'];
export const RENTAL_BILLABLE_STATUSES = ['validated', 'completed', 'shipped'];
export const ESTIMATION_NEW_BILLABLE_STATUSES = [
  'traite',
  'fournisseur',
  'transitaire',
  'en_livraison',
  'livre',
  'reception_confirmee',
  'loue',
  'termine',
  'archive',
];

export function invoiceDocId(orderType: string, orderId: string): string {
  return `${orderType}_${orderId}`;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function invoiceExists(adminDb: Firestore, orderType: string, orderId: string): Promise<boolean> {
  const snap = await adminDb.collection(COLLECTION).doc(invoiceDocId(orderType, orderId)).get();
  return snap.exists;
}

export async function allocateInvoiceNumber(adminDb: Firestore): Promise<{ invoiceNumber: string; year: number; seq: number }> {
  const counterRef = adminDb.collection(COUNTER_COLLECTION).doc(COUNTER_YEARLY);
  const year = new Date().getFullYear();

  const seq = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const data = snap.exists ? snap.data() || {} : {};
    let nextSeq = 1;
    if (snap.exists && data.year === year && typeof data.lastSeq === 'number') {
      nextSeq = data.lastSeq + 1;
    }
    tx.set(counterRef, { year, lastSeq: nextSeq }, { merge: true });
    return nextSeq;
  });

  return {
    invoiceNumber: `PIX-${year}-${String(seq).padStart(5, '0')}`,
    year,
    seq,
  };
}

const DEFAULT_COMPANY: CompanySnapshot = {
  companyName: 'PIXIATECH',
  companySiren: '993747161',
  companySiret: '',
  companyVatNumber: 'FR39993747161',
  companyAddress: '5 Rue La Fontaine',
  companyCity: 'Saint-Ouen-sur-Seine',
  companyPostcode: '93400',
  companyCountry: 'France',
  companyPhone: '07 56 81 66 26',
  companyEmail: 'contact@pixiatech.com',
};

export async function getCompanySnapshot(adminDb: Firestore): Promise<CompanySnapshot> {
  try {
    const snap = await adminDb.collection('settings').doc('pdf').get();
    if (!snap.exists) return DEFAULT_COMPANY;
    const d = snap.data() || {};
    const siret = typeof d.siret === 'string' ? d.siret.replace(/\s+/g, '') : '';
    const siren = siret.length >= 9 ? siret.slice(0, 9) : DEFAULT_COMPANY.companySiren;
    return {
      companyName: typeof d.companyName === 'string' && d.companyName ? d.companyName : DEFAULT_COMPANY.companyName,
      companySiren: siren,
      companySiret: siret,
      companyVatNumber: DEFAULT_COMPANY.companyVatNumber,
      companyAddress: typeof d.address === 'string' && d.address ? d.address : DEFAULT_COMPANY.companyAddress,
      companyCity: DEFAULT_COMPANY.companyCity,
      companyPostcode: DEFAULT_COMPANY.companyPostcode,
      companyCountry: DEFAULT_COMPANY.companyCountry,
      companyPhone: typeof d.phone === 'string' && d.phone ? d.phone : DEFAULT_COMPANY.companyPhone,
      companyEmail: typeof d.email === 'string' && d.email ? d.email : DEFAULT_COMPANY.companyEmail,
    };
  } catch (err) {
    console.error('[Invoices] Failed to load company snapshot from settings/pdf:', err);
    return DEFAULT_COMPANY;
  }
}

export function buildInvoiceItems(order: any): InvoiceItem[] {
  const asNumber = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items.map((it: any) => {
      const quantity = Math.floor(asNumber(it.quantity)) || 1;
      const unitPrice = asNumber(it.unitPrice);
      const img = typeof it.productImage === 'string' && it.productImage
        ? it.productImage
        : typeof it.image === 'string' && it.image
          ? it.image
          : null;
      return {
        productName: String(it.productName || it.name || 'Produit'),
        variantName: typeof it.variantName === 'string' && it.variantName ? it.variantName : null,
        productImage: img,
        quantity,
        unitPrice,
        lineTotal: round2(unitPrice * quantity),
      };
    });
  }

  if (Array.isArray(order.lines) && order.lines.length > 0) {
    return order.lines.map((it: any) => {
      const quantity = Math.max(1, Math.floor(asNumber(it.quantity)) || 1);
      const unitPrice = asNumber(it.unitPriceHT ?? it.unitPrice);
      const lineTotal = asNumber(it.lineTotalHT) || round2(unitPrice * quantity);
      return {
        productName: String(it.name || it.productName || it.sku || 'Produit'),
        variantName: typeof it.sku === 'string' && it.sku ? it.sku : null,
        productImage: null,
        quantity,
        unitPrice,
        lineTotal: round2(lineTotal),
      };
    });
  }

  const quantity = Math.max(1, Math.floor(asNumber(order.quantity)) || 1);
  const unitPrice = asNumber(order.productPrice);
  return [
    {
      productName: String(order.productName || order.productReference || 'Produit'),
      variantName: typeof order.variantName === 'string' && order.variantName ? order.variantName : null,
      productImage: typeof order.productImage === 'string' && order.productImage ? order.productImage : null,
      quantity,
      unitPrice,
      lineTotal: round2(unitPrice * quantity),
    },
  ];
}

export function computeInvoiceAmounts(
  order: any,
  opts: { vatValidated: boolean; vatNumber?: string; vatRate?: number }
): InvoiceAmounts {
  const asNumber = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const storedSubtotal = asNumber(order.subtotal ?? order.totalHT);
  const storedDiscount = asNumber(order.discount);
  const storedDeliveryCost = asNumber(order.deliveryCost ?? order.deliveryCostHT);

  const itemSubtotal = buildInvoiceItems(order).reduce((sum, i) => sum + i.lineTotal, 0);

  const subtotal = round2(storedSubtotal > 0 ? storedSubtotal : itemSubtotal);
  const discount = round2(storedDiscount > 0 ? storedDiscount : 0);
  const deliveryCost = round2(storedDeliveryCost > 0 ? storedDeliveryCost : 0);

  const hasVatExemption =
    opts.vatValidated === true && typeof opts.vatNumber === 'string' && opts.vatNumber.trim() !== '';

  // Taux admin en décimal (ex: 19 → 0.19), fallback 0.19 si absent.
  // L'autoliquidation (0%) reste réservée aux clients TVA validée + numéro présent.
  const adminRate = typeof opts.vatRate === 'number' && opts.vatRate >= 0 ? opts.vatRate : 0.19;
  const fallbackRate = hasVatExemption ? 0 : adminRate;
  const subtotalAfterDiscount = round2(subtotal - discount);

  // Un montant de TVA stocké sur la commande fait foi : la facture reflète ce qui a
  // réellement été facturé, y compris une TVA légitime à 0 € (autoliquidation).
  // Le recalcul n'est utilisé qu'en dernier recours si la commande n'a pas de TVA.
  const rawVat = order.vat !== undefined && order.vat !== null && order.vat !== '' ? order.vat : order.vatAmount;
  const hasStoredVat = rawVat !== undefined && rawVat !== null && rawVat !== '';
  const storedRate =
    typeof order.vatRate === 'number' && order.vatRate >= 0
      ? order.vatRate
      : typeof order.taxRate === 'number' && order.taxRate >= 0
        ? order.taxRate
        : null;

  let vat: number;
  let vatRate: number;
  if (hasStoredVat) {
    vat = round2(asNumber(rawVat));
    vatRate = storedRate !== null ? storedRate : vat > 0 ? fallbackRate : 0;
  } else {
    vatRate = fallbackRate;
    vat = round2(subtotalAfterDiscount * vatRate);
  }
  const totalTtc = round2(subtotalAfterDiscount + vat + deliveryCost);

  return { subtotal, discount, deliveryCost, vat, vatRate, totalTtc };
}

export function getInvoice(adminDb: Firestore, orderType: string, orderId: string) {
  return adminDb.collection(COLLECTION).doc(invoiceDocId(orderType, orderId));
}

export const INVOICES_COLLECTION = COLLECTION;
