'use client';

import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { Estimation, Invoice } from '@/lib/estimation-new/types/estimation';
import type { PdfDocumentKind } from '@/lib/estimation-new/utils/pdfDocumentModel';
import type { QuoteRequest } from '@/lib/types';

/**
 * Returns true when an Estimation New dossier is still in the initial
 * estimation stage (`en_attente` without an invoice or order/invoice kind),
 * meaning preview/download/send must render the legacy `QuotePDF` template.
 * Once validated (`traite`, `en_cours`, `loue`, `fournisseur`, etc.) or
 * associated with an invoice, the new Executive PDF is used.
 */
export function isLegacyEstimationPdfStage(
  estimation: Estimation | null | undefined,
  invoice?: Invoice | null,
  documentKind?: PdfDocumentKind,
): boolean {
  if (!estimation || invoice) return false;
  if (documentKind && documentKind !== 'estimation') return false;
  return estimation.status === 'en_attente';
}

/**
 * Adapts an Estimation New record into the legacy `QuoteRequest` shape expected
 * by `src/app/admin/quote-pdf.tsx` (`QuotePDF`) without modifying `QuotePDF`.
 */
export function estimationToLegacyQuoteRequest(estimation: Estimation): QuoteRequest {
  const products = (estimation.products || []).map((line) => {
    const widthM = line.widthMm ? line.widthMm / 1000 : 1;
    const heightM = line.heightMm ? line.heightMm / 1000 : 1;
    const qty = Math.max(1, Number(line.quantity || 1));
    const unitSale = Number(line.salePriceHT ?? 0);
    const discountPct = Number(line.discountPercent || 0);
    const lineTotal = Math.round(unitSale * qty * (1 - discountPct / 100) * 100) / 100;
    return {
      productId: line.reference || line.id,
      productName: line.name,
      quantity: qty,
      width: widthM,
      height: heightM,
      productType: 'indoor' as const,
      unitPrice: unitSale,
      lineTotal,
      transactionType: estimation.mode === 'location' ? ('rental' as const) : ('sale' as const),
      screenLayout: 'flat' as const,
      isCurved: false,
      is360: false,
      hasDimensions: Boolean(widthM && heightM),
      ...(estimation.mode === 'location' && estimation.rentalPeriod
        ? {
            rentalPeriod: {
              from: estimation.rentalPeriod.startDate,
              to: estimation.rentalPeriod.endDate,
            },
            rentalStartTime: estimation.rentalPeriod.startTime,
            rentalEndTime: estimation.rentalPeriod.endTime,
          }
        : {}),
    };
  });

  const subtotalHT = products.reduce((sum, p) => sum + Number(p.lineTotal || 0), 0);
  const deliveryCost = Number(estimation.shippingFeeHT || 0);
  const installationCost = Number(estimation.installationFeeHT || 0);
  const totalHT = Math.round((subtotalHT + deliveryCost + installationCost) * 100) / 100;

  return {
    id: estimation.id,
    number: estimation.number,
    userId: estimation.customerId || 'client',
    status: 'pending',
    isRead: false,
    emailVerified: Boolean(estimation.client?.emailVerified),
    createdAt: estimation.createdAt ? new Date(estimation.createdAt) : new Date(),
    productName: products[0]?.productName || 'Écran LED',
    screenType: 'indoor',
    techniciansRequired: 0,
    width: products[0]?.width || 1,
    height: products[0]?.height || 1,
    quantity: products[0]?.quantity || 1,
    transactionType: estimation.mode === 'location' ? 'rental' : 'sale',
    includeInstallation: installationCost > 0,
    installationCost,
    includeDelivery: deliveryCost > 0,
    deliveryCost,
    totalQuote: totalHT,
    lang: 'fr',
    configuratorType:
      estimation.channel === 'robot'
        ? 'lumi'
        : estimation.channel === 'configurateur'
          ? 'guided'
          : 'manual',
    ...(estimation.mode === 'location' && estimation.rentalPeriod
      ? {
          rentalPeriod: {
            from: estimation.rentalPeriod.startDate,
            to: estimation.rentalPeriod.endDate,
          } as any,
          rentalStartTime: estimation.rentalPeriod.startTime,
          rentalEndTime: estimation.rentalPeriod.endTime,
        }
      : {}),
    client: {
      companyName: estimation.client?.company || estimation.client?.name || 'Client',
      representative: estimation.client?.name || estimation.client?.company || 'Client',
      address: estimation.client?.billingAddress || estimation.client?.address || '',
      email: estimation.client?.email || '',
      phone: estimation.client?.phone || '',
      notes: estimation.clientNotes || '',
      sitePhoto: estimation.attachment?.url || '',
    },
    products: products as any,
  } as QuoteRequest;
}

/**
 * Renders `.page-break-after` pages inside a `QuotePDF` container into a `jsPDF` instance.
 */
export async function renderLegacyQuoteContainerToJsPdf(container: HTMLElement): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  const pages = container.querySelectorAll('.page-break-after');
  const targets = pages.length > 0 ? Array.from(pages) : [container];

  for (let i = 0; i < targets.length; i += 1) {
    const pageEl = targets[i] as HTMLElement;
    const canvas = await html2canvas(pageEl, {
      scale: 2.2,
      useCORS: true,
      logging: false,
      allowTaint: true,
      backgroundColor: '#ffffff',
    });
    const imgData = canvas.toDataURL('image/jpeg', 0.96);
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    if (i > 0) pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
  }

  return pdf;
}
