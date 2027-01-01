import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {formatSharedQuestionLine} from '@/lib/estimation-new/shared/checklist';
import {
  PIXIATECH_COMPANY_META,
  sanitizePdfText,
  type PdfDocumentModel,
  type PdfStatusTone,
} from './pdfDocumentModel';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_SAFE_Y = PAGE_H - 18;

// Refined Swiss industrial palette (60-30-10 discipline)
const INK: [number, number, number] = [15, 23, 42]; // #0f172a
const INK_SOFT: [number, number, number] = [51, 65, 85]; // #334155
const MUTED: [number, number, number] = [100, 116, 139]; // #64748b
const BORDER: [number, number, number] = [226, 232, 240]; // #e2e8f0
const BORDER_STRONG: [number, number, number] = [203, 213, 225]; // #cbd5e1
const SURFACE: [number, number, number] = [248, 250, 252]; // #f8fafc
const AMBER: [number, number, number] = [217, 119, 6]; // #d97706
const WHITE: [number, number, number] = [255, 255, 255];

function getStatusColors(tone: PdfStatusTone): {
  bg: [number, number, number];
  border: [number, number, number];
  text: [number, number, number];
} {
  switch (tone) {
    case 'paid':
      return {bg: [236, 253, 245], border: [167, 243, 208], text: [4, 120, 87]};
    case 'pending':
      return {bg: [255, 251, 235], border: [253, 230, 138], text: [180, 83, 9]};
    case 'credit':
      return {bg: [240, 249, 255], border: [186, 230, 253], text: [3, 105, 161]};
    case 'provisional':
      return {bg: [255, 247, 237], border: [254, 215, 170], text: [194, 65, 12]};
    case 'neutral':
    default:
      return {bg: [241, 245, 249], border: [203, 213, 225], text: [51, 65, 85]};
  }
}

function drawBrandMark(doc: jsPDF, x: number, y: number) {
  // Minimal 3x3 LED matrix emblem
  doc.setFillColor(INK[0], INK[1], INK[2]);
  doc.roundedRect(x, y, 10.5, 10.5, 2.2, 2.2, 'F');
  const cell = 1.9;
  const gap = 0.9;
  const startX = x + 1.5;
  const startY = y + 1.5;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const isLit = (r === 0 && c === 2) || (r === 1 && c === 1) || (r === 2 && c === 0);
      if (isLit) {
        doc.setFillColor(245, 158, 11); // crisp LED amber pixel
      } else {
        doc.setFillColor(71, 85, 105);
      }
      doc.roundedRect(startX + c * (cell + gap), startY + r * (cell + gap), cell, cell, 0.4, 0.4, 'F');
    }
  }
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  if (currentY + neededHeight > FOOTER_SAFE_Y) {
    doc.addPage();
    // Subtle continuation top accent bar
    doc.setFillColor(INK[0], INK[1], INK[2]);
    doc.rect(0, 0, PAGE_W, 2.5, 'F');
    doc.setFillColor(AMBER[0], AMBER[1], AMBER[2]);
    doc.rect(0, 0, 56, 2.5, 'F');
    return 14;
  }
  return currentY;
}

function getLastTableFinalY(doc: jsPDF, fallback: number): number {
  const maybe = doc as unknown as {lastAutoTable?: {finalY?: number}};
  return typeof maybe.lastAutoTable?.finalY === 'number' ? maybe.lastAutoTable.finalY : fallback;
}

export function generatePdfDocument(model: PdfDocumentModel): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const t = sanitizePdfText;
  const primaryRgb = model.theme?.primaryRgb ?? INK;
  const accentRgb = model.theme?.accentRgb ?? AMBER;
  const showTopAccentBar = model.theme?.showTopAccentBar ?? true;

  doc.setProperties({
    title: `${t(model.title)} - ${t(model.reference)}`,
    subject: `${t(model.kicker)} ${t(model.reference)}`,
    author: PIXIATECH_COMPANY_META.legalName,
    creator: PIXIATECH_COMPANY_META.brand,
  });

  // Top precision structural band
  if (showTopAccentBar) {
    doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.rect(0, 0, PAGE_W, 3.2, 'F');
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(0, 0, 62, 3.2, 'F');
  }

  let y = 13;

  // --- HEADER: Brand mark + wordmark (left) / Document title & ref (right) ---
  drawBrandMark(doc, MARGIN, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.text(t(PIXIATECH_COMPANY_META.brand), MARGIN + 13.5, y + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text(t(PIXIATECH_COMPANY_META.tagline), MARGIN + 13.5, y + 9.4);

  // Right document block
  const rightX = PAGE_W - MARGIN;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(AMBER[0], AMBER[1], AMBER[2]);
  doc.text(t(model.kicker).toUpperCase(), rightX, y + 2.2, {align: 'right'});

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16.5);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.text(t(model.title), rightX, y + 8.6, {align: 'right'});

  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
  doc.text(t(model.reference), rightX, y + 14.0, {align: 'right'});

  // Status badge below reference (right) & dates (left)
  y += 17;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  const metaLine = [t(model.issuedAtLabel), t(model.dueOrValidityLabel)]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(metaLine, MARGIN, y + 2.8);

  if (model.secondaryRef) {
    doc.setFontSize(7.4);
    doc.text(t(model.secondaryRef), MARGIN, y + 7.2);
  }

  // Restrained status label box (right)
  const sc = getStatusColors(model.statusTone);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  const statusText = t(model.statusLabel).toUpperCase();
  const statusW = doc.getTextWidth(statusText) + 7;
  const statusH = 5.4;
  doc.setFillColor(sc.bg[0], sc.bg[1], sc.bg[2]);
  doc.setDrawColor(sc.border[0], sc.border[1], sc.border[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(rightX - statusW, y - 0.8, statusW, statusH, 1.2, 1.2, 'FD');
  doc.setTextColor(sc.text[0], sc.text[1], sc.text[2]);
  doc.text(statusText, rightX - statusW / 2, y + 2.7, {align: 'center'});

  y += model.secondaryRef ? 11.5 : 8.5;

  // Hairline divider
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.setLineWidth(0.35);
  doc.line(MARGIN, y, rightX, y);
  y += 6;

  // --- TWO-COLUMN PARTY CARDS: Emitter & Recipient ---
  const colGap = 6;
  const colW = (CONTENT_W - colGap) / 2;

  const measurePartyCard = (party: PdfDocumentModel['emitter'], extraTitle?: string, extraLines?: string[]) => {
    let lines = 1 + 1; // heading + name
    if (party.contactName) lines += 1;
    lines += party.addressLines.length;
    if (party.email || party.phone) lines += 1;
    if (party.legalLines.length > 0) lines += Math.min(3, party.legalLines.length);
    if (extraTitle && extraLines && extraLines.length > 0) {
      lines += 1.4 + extraLines.length;
    }
    return 9 + lines * 3.9;
  };

  const cardH = Math.max(
    33,
    measurePartyCard(model.emitter),
    measurePartyCard(model.recipient, model.secondaryAddress?.heading, model.secondaryAddress?.lines),
  );

  const renderPartyCard = (
    x: number,
    cardY: number,
    width: number,
    height: number,
    party: PdfDocumentModel['emitter'],
    extra?: {heading: string; lines: string[]},
  ) => {
    doc.setFillColor(SURFACE[0], SURFACE[1], SURFACE[2]);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, cardY, width, height, 1.8, 1.8, 'FD');

    let py = cardY + 5.5;
    const padX = x + 4.5;
    const maxTextW = width - 9;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(t(party.heading).toUpperCase(), padX, py);
    py += 4.3;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    const nameLines = doc.splitTextToSize(t(party.name), maxTextW);
    doc.text(nameLines, padX, py);
    py += nameLines.length * 4.1;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);

    if (party.contactName) {
      const cLines = doc.splitTextToSize(t(party.contactName), maxTextW);
      doc.text(cLines, padX, py);
      py += cLines.length * 3.6;
    }
    for (const addr of party.addressLines) {
      const aLines = doc.splitTextToSize(t(addr), maxTextW);
      doc.text(aLines, padX, py);
      py += aLines.length * 3.6;
    }
    if (party.email || party.phone) {
      const contact = [t(party.email), t(party.phone)].filter(Boolean).join(' · ');
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.setFontSize(7.3);
      doc.text(contact, padX, py + 0.5);
      py += 4.1;
    }
    if (party.legalLines.length > 0) {
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.setFontSize(6.9);
      for (const line of party.legalLines) {
        doc.text(t(line), padX, py + 0.4);
        py += 3.3;
      }
    }
    if (extra && extra.lines.length > 0) {
      py += 1.4;
      doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
      doc.setLineWidth(0.2);
      doc.line(padX, py - 1.5, x + width - 4.5, py - 1.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.text(t(extra.heading).toUpperCase(), padX, py + 1.8);
      py += 4.8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
      for (const line of extra.lines) {
        const el = doc.splitTextToSize(t(line), maxTextW);
        doc.text(el, padX, py);
        py += el.length * 3.5;
      }
    }
  };

  renderPartyCard(MARGIN, y, colW, cardH, model.emitter);
  renderPartyCard(MARGIN + colW + colGap, y, colW, cardH, model.recipient, model.secondaryAddress);
  y += cardH + 5;

  // --- CONTEXT METADATA STRIP ---
  if (model.contextFacts.length > 0) {
    const facts = model.contextFacts.slice(0, 6);
    const cellGap = 3;
    const stripH = 12.5;
    doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(MARGIN, y, CONTENT_W, stripH, 1.4, 1.4, 'FD');

    const perCell = (CONTENT_W - cellGap * (facts.length - 1) - 8) / facts.length;
    facts.forEach((fact, idx) => {
      const fx = MARGIN + 4 + idx * (perCell + cellGap);
      if (idx > 0) {
        doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        doc.line(fx - cellGap / 2, y + 2.6, fx - cellGap / 2, y + stripH - 2.6);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.text(t(fact.label).toUpperCase(), fx, y + 4.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      const valTrunc = doc.splitTextToSize(t(fact.value), perCell - 0.5)[0] || '';
      doc.text(valTrunc, fx, y + 9.3);
    });
    y += stripH + 6;
  }

  // --- INVOICE PRIMARY BILLING TABLE (if invoice / credit note) ---
  if (model.invoicePrimaryRow) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(t('Objet de la facturation').toUpperCase(), MARGIN, y);
    y += 2.2;

    const row = model.invoicePrimaryRow;
    const desc = row.description ? `\n${t(row.description)}` : '';
    autoTable(doc, {
      startY: y,
      margin: {left: MARGIN, right: MARGIN},
      head: [['Libellé', 'Montant HT', t(row.vatLabel), 'Total TTC']],
      body: [[`${t(row.label)}${desc}`, t(row.amountHT), t(row.vatAmount), t(row.amountTTC)]],
      theme: 'plain',
      headStyles: {
        fillColor: INK,
        textColor: WHITE,
        fontStyle: 'bold',
        fontSize: 7.5,
        cellPadding: {top: 2.6, right: 3, bottom: 2.6, left: 3},
      },
      bodyStyles: {
        fontSize: 8.2,
        textColor: INK,
        cellPadding: {top: 3.4, right: 3, bottom: 3.4, left: 3},
        lineColor: BORDER,
        lineWidth: {bottom: 0.25},
      },
      columnStyles: {
        0: {cellWidth: 'auto'},
        1: {halign: 'right', font: 'courier', fontSize: 8, cellWidth: 28},
        2: {halign: 'right', font: 'courier', fontSize: 8, cellWidth: 26},
        3: {halign: 'right', font: 'courier', fontStyle: 'bold', fontSize: 8.4, cellWidth: 30},
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index >= 1) {
          data.cell.styles.halign = 'right';
        }
      },
    });
    y = getLastTableFinalY(doc, y + 18) + 6;
  }

  // --- PRODUCTS TABLE ---
  if (model.productRows.length > 0) {
    y = ensureSpace(doc, y, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(t(model.productSectionTitle || 'Détail des articles').toUpperCase(), MARGIN, y);

    if (model.productSummaryMeta) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.text(t(model.productSummaryMeta), rightX, y, {align: 'right'});
    }
    y += 2.2;

    const head = [model.productColumns.map((c) => t(c.label))];
    const body = model.productRows.map((row) =>
      model.productColumns.map((col) => {
        switch (col.key) {
          case 'ref':
            return t(row.reference);
          case 'designation': {
            const sub = [row.specs, row.ledSummary].filter(Boolean).map(t).join('\n');
            return sub ? `${t(row.name)}\n${sub}` : t(row.name);
          }
          case 'qty':
            return t(row.quantity);
          case 'unitPrice':
            return t(row.unitPriceHT || '—');
          case 'discount':
            return t(row.discount || '—');
          case 'total':
            return t(row.totalHT || '—');
        }
      }),
    );

    const columnStyles: Record<number, Record<string, unknown>> = {};
    model.productColumns.forEach((col, i) => {
      if (col.key === 'ref') columnStyles[i] = {cellWidth: 26, font: 'courier', fontSize: 6.9, textColor: MUTED};
      if (col.key === 'designation') columnStyles[i] = {cellWidth: 'auto', fontSize: 7.7};
      if (col.key === 'qty') columnStyles[i] = {cellWidth: 12, halign: 'right', fontSize: 7.7, fontStyle: 'bold'};
      if (col.key === 'unitPrice') columnStyles[i] = {cellWidth: 24, halign: 'right', font: 'courier', fontSize: 7.4};
      if (col.key === 'discount') columnStyles[i] = {cellWidth: 15, halign: 'right', fontSize: 7.2, textColor: MUTED};
      if (col.key === 'total') columnStyles[i] = {cellWidth: 25, halign: 'right', font: 'courier', fontStyle: 'bold', fontSize: 7.6};
    });

    autoTable(doc, {
      startY: y,
      margin: {left: MARGIN, right: MARGIN, bottom: 20},
      head,
      body,
      theme: 'plain',
      headStyles: {
        fillColor: model.isInvoiceDoc ? [241, 245, 249] : INK,
        textColor: model.isInvoiceDoc ? INK : WHITE,
        fontStyle: 'bold',
        fontSize: 7.2,
        cellPadding: {top: 2.3, right: 2.4, bottom: 2.3, left: 2.4},
      },
      alternateRowStyles: {
        fillColor: [250, 251, 253],
      },
      bodyStyles: {
        textColor: INK,
        valign: 'top',
        cellPadding: {top: 2.5, right: 2.4, bottom: 2.5, left: 2.4},
        lineColor: BORDER,
        lineWidth: {bottom: 0.2},
      },
      columnStyles,
      didParseCell: (data) => {
        if (data.section === 'head') {
          const colDef = model.productColumns[data.column.index];
          if (colDef) data.cell.styles.halign = colDef.align;
        }
      },
    });
    y = getLastTableFinalY(doc, y + 20) + 6;
  }

  // --- TOTALS & PAYMENT SUMMARY (side-by-side clean row) ---
  const showTotals = model.totals.length > 0;
  const showPaymentSummary = model.paymentSummaryLines.length > 0;
  if (showTotals || showPaymentSummary) {
    const estBoxH = Math.max(
      showTotals ? model.totals.length * 5.8 + 12 : 0,
      showPaymentSummary ? model.paymentSummaryLines.length * 5.8 + 12 : 0,
    );
    y = ensureSpace(doc, y, estBoxH + 4);

    const boxW = 78;
    const totalsX = rightX - boxW;

    // Left: Payment summary (for invoices / orders with payments)
    if (showPaymentSummary) {
      const leftBoxW = CONTENT_W - boxW - 8;
      doc.setFillColor(SURFACE[0], SURFACE[1], SURFACE[2]);
      doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
      doc.setLineWidth(0.25);
      const pH = model.paymentSummaryLines.length * 5.8 + 10;
      doc.roundedRect(MARGIN, y, leftBoxW, pH, 1.8, 1.8, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.text(t('SITUATION DE PAIEMENT'), MARGIN + 4, y + 5.2);

      let py = y + 10.5;
      for (const line of model.paymentSummaryLines) {
        doc.setFont('helvetica', line.emphasis === 'grand' ? 'bold' : 'normal');
        doc.setFontSize(line.emphasis === 'grand' ? 8.2 : 7.6);
        doc.setTextColor(
          line.emphasis === 'grand' ? INK[0] : INK_SOFT[0],
          line.emphasis === 'grand' ? INK[1] : INK_SOFT[1],
          line.emphasis === 'grand' ? INK[2] : INK_SOFT[2],
        );
        doc.text(t(line.label), MARGIN + 4, py);
        doc.setFont('courier', line.emphasis === 'grand' || line.emphasis === 'subtotal' ? 'bold' : 'normal');
        doc.text(t(line.value), MARGIN + leftBoxW - 4, py, {align: 'right'});
        py += 5.5;
      }
    }

    // Right: Totals summary
    if (showTotals) {
      let ty = y;
      const regularLines = model.totals.filter((l) => l.emphasis !== 'grand' && l.emphasis !== 'credit');
      const finalLine = model.totals.find((l) => l.emphasis === 'grand' || l.emphasis === 'credit');

      if (regularLines.length > 0) {
        doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
        doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        doc.setLineWidth(0.25);
        const regH = regularLines.length * 5.6 + 4;
        doc.roundedRect(totalsX, ty, boxW, regH, 1.6, 1.6, 'FD');

        let ry = ty + 5.4;
        for (const line of regularLines) {
          if (line.emphasis === 'subtotal') {
            doc.setDrawColor(BORDER_STRONG[0], BORDER_STRONG[1], BORDER_STRONG[2]);
            doc.line(totalsX + 3.5, ry - 3.6, totalsX + boxW - 3.5, ry - 3.6);
          }
          doc.setFont('helvetica', line.emphasis === 'subtotal' ? 'bold' : 'normal');
          doc.setFontSize(line.emphasis === 'subtotal' ? 8.1 : 7.6);
          doc.setTextColor(
            line.emphasis === 'subtotal' ? INK[0] : MUTED[0],
            line.emphasis === 'subtotal' ? INK[1] : MUTED[1],
            line.emphasis === 'subtotal' ? INK[2] : MUTED[2],
          );
          doc.text(t(line.label), totalsX + 4, ry);

          doc.setFont('courier', line.emphasis === 'subtotal' ? 'bold' : 'normal');
          doc.setTextColor(INK[0], INK[1], INK[2]);
          doc.text(t(line.value), totalsX + boxW - 4, ry, {align: 'right'});
          ry += 5.5;
        }
        ty += regH + 1.8;
      }

      if (finalLine) {
        const isCredit = finalLine.emphasis === 'credit';
        doc.setFillColor(isCredit ? 3 : INK[0], isCredit ? 105 : INK[1], isCredit ? 161 : INK[2]);
        doc.roundedRect(totalsX, ty, boxW, 10.5, 1.6, 1.6, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(WHITE[0], WHITE[1], WHITE[2]);
        doc.text(t(finalLine.label), totalsX + 4, ty + 6.6);
        doc.setFont('courier', 'bold');
        doc.setFontSize(10.2);
        doc.text(t(finalLine.value), totalsX + boxW - 4, ty + 6.7, {align: 'right'});
        ty += 10.5;
      }

      y = Math.max(ty, showPaymentSummary ? y + model.paymentSummaryLines.length * 5.8 + 10 : ty) + 6;
    } else {
      y += estBoxH + 6;
    }
  }

  // --- RECENT TRANSACTIONS ---
  if (model.recentTransactions.length > 0) {
    y = ensureSpace(doc, y, 24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(t('HISTORIQUE DES RÈGLEMENTS'), MARGIN, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      margin: {left: MARGIN, right: MARGIN, bottom: 20},
      head: [['Date', 'Mode', 'Opération', 'Référence', 'Montant TTC']],
      body: model.recentTransactions.map((tx) => [
        t(tx.date),
        t(tx.method),
        t(tx.kind),
        t(tx.reference),
        t(tx.amountTTC),
      ]),
      theme: 'plain',
      headStyles: {
        fillColor: SURFACE,
        textColor: MUTED,
        fontStyle: 'bold',
        fontSize: 6.8,
        cellPadding: {top: 1.8, right: 2.2, bottom: 1.8, left: 2.2},
      },
      bodyStyles: {
        fontSize: 7.2,
        textColor: INK_SOFT,
        cellPadding: {top: 1.8, right: 2.2, bottom: 1.8, left: 2.2},
        lineColor: BORDER,
        lineWidth: {bottom: 0.18},
      },
      columnStyles: {
        3: {font: 'courier', fontSize: 6.9},
        4: {halign: 'right', font: 'courier', fontStyle: 'bold', textColor: INK},
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 4) {
          data.cell.styles.halign = 'right';
        }
      },
    });
    y = getLastTableFinalY(doc, y + 16) + 6;
  }

  // --- INFORMATIONS TECHNIQUES DU CLIENT (partenaires externes uniquement) ---
  if (model.clientTechnicalInfo && model.clientTechnicalInfo.length > 0) {
    const blocks = model.clientTechnicalInfo.map((group) => ({
      title: t(group.sectionTitle),
      lines: group.items.map((item) =>
        doc.splitTextToSize(t(`• ${formatSharedQuestionLine(item)}`), CONTENT_W - 10) as string[],
      ),
    }));
    let totalHeight = 9;
    for (const blk of blocks) {
      totalHeight += 5.2;
      for (const wrappedLine of blk.lines) {
        totalHeight += wrappedLine.length * 3.7 + 1.0;
      }
      totalHeight += 1.6;
    }
    y = ensureSpace(doc, y, Math.min(totalHeight + 4, 80));
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(253, 186, 116);
    doc.setLineWidth(0.3);
    const startY = y;
    let cursorY = y + 5.2;
    const drawTitle = () => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(154, 52, 18);
      doc.text(t('INFORMATIONS TECHNIQUES DU CLIENT'), MARGIN + 4, startY + 5);
    };
    // Measure first & draw single rounded container when fitting on page
    if (y + totalHeight <= PAGE_H - 18) {
      doc.roundedRect(MARGIN, startY, CONTENT_W, totalHeight, 1.6, 1.6, 'FD');
      drawTitle();
      cursorY = startY + 9.2;
      for (const blk of blocks) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(INK[0], INK[1], INK[2]);
        doc.text(blk.title, MARGIN + 4, cursorY);
        cursorY += 4.2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
        for (const wrappedLine of blk.lines) {
          doc.text(wrappedLine, MARGIN + 6, cursorY);
          cursorY += wrappedLine.length * 3.7 + 1.0;
        }
        cursorY += 1.6;
      }
      y = startY + totalHeight + 5;
    } else {
      // Multi-page fallback: draw each category block cleanly
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(154, 52, 18);
      doc.text(t('INFORMATIONS TECHNIQUES DU CLIENT'), MARGIN, y + 4);
      y += 7;
      for (const blk of blocks) {
        const blkH =
          6 + blk.lines.reduce((acc, l) => acc + l.length * 3.7 + 1.0, 0) + 2;
        y = ensureSpace(doc, y, blkH + 3);
        doc.setFillColor(255, 247, 237);
        doc.setDrawColor(253, 186, 116);
        doc.roundedRect(MARGIN, y, CONTENT_W, blkH, 1.4, 1.4, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(INK[0], INK[1], INK[2]);
        doc.text(blk.title, MARGIN + 4, y + 4.8);
        let ly = y + 8.6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
        for (const wrappedLine of blk.lines) {
          doc.text(wrappedLine, MARGIN + 6, ly);
          ly += wrappedLine.length * 3.7 + 1.0;
        }
        y += blkH + 3;
      }
      y += 2;
    }
  }

  // --- NOTES & PAYMENT INSTRUCTIONS ---
  if (model.notesBody) {
    const wrapped = doc.splitTextToSize(t(model.notesBody), CONTENT_W - 8);
    const boxH = wrapped.length * 3.8 + 10;
    y = ensureSpace(doc, y, boxH + 4);
    doc.setFillColor(SURFACE[0], SURFACE[1], SURFACE[2]);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 1.6, 1.6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(t(model.notesHeading || 'Observations').toUpperCase(), MARGIN + 4, y + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
    doc.text(wrapped, MARGIN + 4, y + 9.2);
    y += boxH + 5;
  }

  // --- DELIVERY SLIP (Bon de livraison papier de secours) ---
  if (model.deliverySlipMeta) {
    y = ensureSpace(doc, y, 68);
    const meta = model.deliverySlipMeta;

    // Customer reserves box
    doc.setFillColor(SURFACE[0], SURFACE[1], SURFACE[2]);
    doc.setDrawColor(BORDER_STRONG[0], BORDER_STRONG[1], BORDER_STRONG[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(MARGIN, y, CONTENT_W, 24, 1.6, 1.6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(t(meta.reservesTitle).toUpperCase(), MARGIN + 4, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(t(meta.reservesHint), MARGIN + 4, y + 8.6);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.line(MARGIN + 4, y + 13.5, rightX - 4, y + 13.5);
    doc.line(MARGIN + 4, y + 18.5, rightX - 4, y + 18.5);
    y += 28;

    const halfW = (CONTENT_W - 6) / 2;
    const rightColX = MARGIN + halfW + 6;
    const boxH = 38;

    // Left: Company stamp + 6-digit offline code boxes
    doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
    doc.setDrawColor(BORDER_STRONG[0], BORDER_STRONG[1], BORDER_STRONG[2]);
    doc.roundedRect(MARGIN, y, halfW, boxH, 1.6, 1.6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(t(meta.stampTitle).toUpperCase(), MARGIN + 3.5, y + 4.8);
    doc.setFillColor(SURFACE[0], SURFACE[1], SURFACE[2]);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.roundedRect(MARGIN + 3.5, y + 6.5, halfW - 7, 13.5, 1.2, 1.2, 'FD');
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
    const stampLines = doc.splitTextToSize(t(meta.stampText), halfW - 12);
    doc.text(stampLines, MARGIN + halfW / 2, y + 10.8, {align: 'center'});

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(t(meta.offlineCodeTitle).toUpperCase(), MARGIN + 3.5, y + 24.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    const hintLines = doc.splitTextToSize(t(meta.offlineCodeHint), halfW - 7);
    doc.text(hintLines, MARGIN + 3.5, y + 27.6);
    const cellW = (halfW - 7 - 5 * 2) / 6;
    for (let i = 0; i < 6; i++) {
      doc.setDrawColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
      doc.rect(MARGIN + 3.5 + i * (cellW + 2), y + 30.2, cellW, 6.2);
    }

    // Right: Client signature box with Lu et approuvé
    doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
    doc.setDrawColor(BORDER_STRONG[0], BORDER_STRONG[1], BORDER_STRONG[2]);
    doc.roundedRect(rightColX, y, halfW, boxH, 1.6, 1.6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(t('Signature du client').toUpperCase(), rightColX + 3.5, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    const sigHint = doc.splitTextToSize(
      t('Date, nom lisible et signature précédés de la mention manuscrite « Lu et approuvé »'),
      halfW - 7,
    );
    doc.text(sigHint, rightColX + 3.5, y + 8.6);
    doc.setFontSize(6.8);
    doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
    doc.text('Date : ____ / ____ / ________', rightColX + 3.5, y + 19);
    doc.text('Nom : _____________________________', rightColX + 3.5, y + 24);
    doc.setDrawColor(BORDER_STRONG[0], BORDER_STRONG[1], BORDER_STRONG[2]);
    doc.line(rightColX + 3.5, y + 34, rightColX + halfW - 3.5, y + 34);
    y += boxH + 5;
  }

  // --- SIGNATURE BOX (quotes/estimations/contracts) + PAYMENT INSTRUCTIONS ---
  const showSig = model.showSignatureBox;
  if (showSig || model.paymentInstructionsBody) {
    const blockH = showSig ? 27 : 18;
    y = ensureSpace(doc, y, blockH + 4);

    if (showSig && model.paymentInstructionsBody) {
      const leftW = CONTENT_W - 72;
      const sigX = MARGIN + leftW + 6;
      const sigW = 66;

      // Left: payment info
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(t(model.paymentInstructionsTitle || 'Modalités').toUpperCase(), MARGIN, y + 3.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      const pLines = doc.splitTextToSize(t(model.paymentInstructionsBody), leftW);
      doc.text(pLines, MARGIN, y + 8);

      // Right: signature box
      doc.setDrawColor(BORDER_STRONG[0], BORDER_STRONG[1], BORDER_STRONG[2]);
      doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
      doc.setLineWidth(0.25);
      doc.roundedRect(sigX, y, sigW, 25, 1.6, 1.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(t(model.signatureTitle).toUpperCase(), sigX + 3.5, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      const sLines = doc.splitTextToSize(t(model.signatureHint), sigW - 7);
      doc.text(sLines, sigX + 3.5, y + 8.4);
      if (model.signedContractMeta?.signed && model.signedContractMeta.signatureText) {
        doc.setFillColor(236, 253, 245);
        doc.setDrawColor(167, 243, 208);
        doc.roundedRect(sigX + 3.5, y + 14.2, sigW - 7, 8.2, 1, 1, 'FD');
        doc.setFont('helvetica', 'bolditalic');
        doc.setFontSize(6.8);
        doc.setTextColor(6, 78, 59);
        doc.text(t(model.signedContractMeta.signatureText), sigX + 5.5, y + 18.1);
        if (model.signedContractMeta.signedAtLabel) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.8);
          doc.text(t(`Signe le ${model.signedContractMeta.signedAtLabel}`), sigX + 5.5, y + 21.2);
        }
      } else {
        doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        doc.line(sigX + 3.5, y + 20.5, sigX + sigW - 3.5, y + 20.5);
      }
      y += 29;
    } else if (model.paymentInstructionsBody) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(t(model.paymentInstructionsTitle || 'Modalités').toUpperCase(), MARGIN, y + 3.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      const pLines = doc.splitTextToSize(t(model.paymentInstructionsBody), CONTENT_W);
      doc.text(pLines, MARGIN, y + 7.8);
      y += pLines.length * 3.5 + 8;
    }
  }

  // --- FRENCH LEGAL CLAUSES ---
  if (model.legalLines.length > 0) {
    const legalWrapped = model.legalLines.flatMap((line) =>
      doc.splitTextToSize(t(line), CONTENT_W),
    );
    const legalH = legalWrapped.length * 3.1 + 4;
    y = ensureSpace(doc, y, legalH);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y, rightX, y);
    y += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(legalWrapped, MARGIN, y);
  }

  // --- CONSISTENT FOOTER WITH PAGE X / Y ON EVERY PAGE ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, PAGE_H - 12.5, rightX, PAGE_H - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(t(model.footerLeft), MARGIN, PAGE_H - 8.5);
    doc.text(t(model.footerCenter), MARGIN, PAGE_H - 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(INK_SOFT[0], INK_SOFT[1], INK_SOFT[2]);
    doc.text(`Page ${p} / ${totalPages}`, rightX, PAGE_H - 7, {align: 'right'});
  }

  return doc;
}

export function downloadPdfDocument(model: PdfDocumentModel): void {
  const doc = generatePdfDocument(model);
  doc.save(model.fileName);
}

export function generatePdfBase64(model: PdfDocumentModel): {
  base64: string;
  byteLength: number;
  fileName: string;
} {
  const doc = generatePdfDocument(model);
  const buffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return {
    base64: btoa(binary),
    byteLength: bytes.length,
    fileName: model.fileName,
  };
}
