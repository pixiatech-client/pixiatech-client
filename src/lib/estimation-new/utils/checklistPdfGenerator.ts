import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {AnsweredChecklistSection, ChecklistMode} from '@/lib/estimation-new/shared/checklist';
import {
  CHECKLIST_IMPORTANCE_LABELS,
  CHECKLIST_MODE_LABELS,
  formatQuestionNoteDestination,
} from '@/lib/estimation-new/shared/checklist';
import {PIXIATECH_COMPANY_META, sanitizePdfText} from './pdfDocumentModel';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_SAFE_Y = PAGE_H - 18;

const INK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [100, 116, 139];
const BORDER: [number, number, number] = [226, 232, 240];
const SURFACE: [number, number, number] = [248, 250, 252];
const AMBER: [number, number, number] = [217, 119, 6];
const EMERALD: [number, number, number] = [4, 120, 87];

export interface ChecklistPdfPayload {
  dossierNumber: string;
  clientCompany: string;
  clientContact?: string;
  clientEmail?: string;
  clientPhone?: string;
  mode: ChecklistMode;
  sections: AnsweredChecklistSection[];
  generatedAtIso?: string;
}

function drawBrandMark(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(INK[0], INK[1], INK[2]);
  doc.roundedRect(x, y, 10.5, 10.5, 2.2, 2.2, 'F');
  const cell = 1.9;
  const gap = 0.9;
  const startX = x + 1.5;
  const startY = y + 1.5;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const isLit = (r === 0 && c === 2) || (r === 1 && c === 1) || (r === 2 && c === 0);
      if (isLit) doc.setFillColor(245, 158, 11);
      else doc.setFillColor(71, 85, 105);
      doc.roundedRect(startX + c * (cell + gap), startY + r * (cell + gap), cell, cell, 0.4, 0.4, 'F');
    }
  }
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  if (currentY + neededHeight > FOOTER_SAFE_Y) {
    doc.addPage();
    doc.setFillColor(INK[0], INK[1], INK[2]);
    doc.rect(0, 0, PAGE_W, 2.5, 'F');
    doc.setFillColor(AMBER[0], AMBER[1], AMBER[2]);
    doc.rect(0, 0, 56, 2.5, 'F');
    return 14;
  }
  return currentY;
}

function getLastTableFinalY(doc: jsPDF, fallback: number): number {
  const withTable = doc as jsPDF & {lastAutoTable?: {finalY?: number}};
  return typeof withTable.lastAutoTable?.finalY === 'number'
    ? withTable.lastAutoTable.finalY
    : fallback;
}

function formatFrenchDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function buildChecklistPdfFileName(dossierNumber: string, mode: ChecklistMode): string {
  const safeRef = (dossierNumber || 'devis')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-');
  return `Reponses-techniques-${safeRef}-${mode}.pdf`;
}

export function downloadChecklistPdf(payload: ChecklistPdfPayload): void {
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const generatedIso = payload.generatedAtIso ?? new Date().toISOString();

  // Top rule
  doc.setFillColor(INK[0], INK[1], INK[2]);
  doc.rect(0, 0, PAGE_W, 3.5, 'F');
  doc.setFillColor(AMBER[0], AMBER[1], AMBER[2]);
  doc.rect(0, 0, 62, 3.5, 'F');

  // Header
  drawBrandMark(doc, MARGIN, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.text(sanitizePdfText(PIXIATECH_COMPANY_META.brand), MARGIN + 13.5, 14.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text(sanitizePdfText(PIXIATECH_COMPANY_META.tagline), MARGIN + 13.5, 19.2);

  // Right title block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.text('RECAPITULATIF TECHNIQUE', PAGE_W - MARGIN, 14.5, {align: 'right'});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(AMBER[0], AMBER[1], AMBER[2]);
  doc.text(
    sanitizePdfText(
      `Dossier ${payload.dossierNumber} · ${CHECKLIST_MODE_LABELS[payload.mode]}`,
    ),
    PAGE_W - MARGIN,
    19.2,
    {align: 'right'},
  );

  // Meta bar
  let y = 26;
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 5;

  doc.setFillColor(SURFACE[0], SURFACE[1], SURFACE[2]);
  doc.roundedRect(MARGIN, y, CONTENT_W, 18, 2, 2, 'F');
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.roundedRect(MARGIN, y, CONTENT_W, 18, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text('CLIENT / PROJET', MARGIN + 4, y + 5.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.text(sanitizePdfText(payload.clientCompany || 'Client non renseigné'), MARGIN + 4, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  const contactParts = [payload.clientContact, payload.clientPhone, payload.clientEmail].filter(
    Boolean,
  );
  if (contactParts.length > 0) {
    doc.text(sanitizePdfText(contactParts.join(' · ')), MARGIN + 4, y + 15);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text('DATE DU RECAPITULATIF', PAGE_W - MARGIN - 4, y + 5.5, {align: 'right'});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  doc.text(sanitizePdfText(formatFrenchDate(generatedIso)), PAGE_W - MARGIN - 4, y + 10.5, {
    align: 'right',
  });
  const totalItems = payload.sections.reduce((acc, s) => acc + s.questions.length, 0);
  doc.setFontSize(8);
  doc.setTextColor(EMERALD[0], EMERALD[1], EMERALD[2]);
  doc.text(
    sanitizePdfText(
      `${totalItems} réponse${totalItems > 1 ? 's' : ''} retenue${totalItems > 1 ? 's' : ''}`,
    ),
    PAGE_W - MARGIN - 4,
    y + 15,
    {align: 'right'},
  );

  y += 24;

  // Subtitle explaining scope
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text(
    sanitizePdfText(
      'Document interne : réponses choisies, valeurs saisies et notes par question avec leur destination.',
    ),
    MARGIN,
    y,
  );
  y += 6;

  if (payload.sections.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Aucune réponse cochée ni note saisie pour ce dossier.', MARGIN, y + 6);
  } else {
    for (const sec of payload.sections) {
      y = ensureSpace(doc, y, 24);
      // Section header banner
      doc.setFillColor(INK[0], INK[1], INK[2]);
      doc.rect(MARGIN, y, 2.2, 6.5, 'F');
      doc.setFillColor(AMBER[0], AMBER[1], AMBER[2]);
      doc.rect(MARGIN, y, 2.2, 3.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(sanitizePdfText(sec.title), MARGIN + 4.5, y + 4.6);
      y += 8.5;

      if (sec.questions.length > 0) {
        const rows = sec.questions.map((q) => {
          const status = q.checked ? '[X] Validé' : '[ ] À confirmer';
          const valueStr = q.value
            ? q.unit
              ? `${q.value} ${q.unit}`
              : q.value
            : '—';
          const isShared = Boolean(q.shareWithSupplier || q.shareWithForwarder);
          const destLabel = formatQuestionNoteDestination(q.shareWithSupplier, q.shareWithForwarder);
          const shareLine = isShared && !q.note ? `\n[Partagée · ${destLabel}]` : '';
          const noteText = q.note ? `\nNote (${destLabel}) : ${q.note}` : '';
          return [
            sanitizePdfText(status),
            sanitizePdfText(`${q.label}${shareLine}${noteText}`),
            sanitizePdfText(CHECKLIST_IMPORTANCE_LABELS[q.importance]),
            sanitizePdfText(valueStr),
          ];
        });

        autoTable(doc, {
          startY: y,
          margin: {left: MARGIN, right: MARGIN},
          head: [['Statut', 'Question technique', 'Priorité', 'Réponse / Valeur']],
          body: rows,
          styles: {
            fontSize: 8.2,
            cellPadding: 2.5,
            textColor: INK,
            lineColor: BORDER,
            lineWidth: 0.2,
          },
          headStyles: {
            fillColor: SURFACE,
            textColor: MUTED,
            fontStyle: 'bold',
            fontSize: 7.5,
          },
          columnStyles: {
            0: {cellWidth: 26, fontStyle: 'bold'},
            1: {cellWidth: 'auto'},
            2: {cellWidth: 24},
            3: {cellWidth: 36, halign: 'right'},
          },
          didParseCell: (data) => {
            if (data.section === 'body' && data.column.index === 0) {
              const raw = String(data.cell.raw ?? '');
              data.cell.styles.textColor = raw.startsWith('[X]') ? EMERALD : AMBER;
            }
          },
        });

        y = getLastTableFinalY(doc, y + 10) + 3;
      }

      if (sec.note) {
        const noteLines = doc.splitTextToSize(
          sanitizePdfText(`Notes : ${sec.note}`),
          CONTENT_W - 8,
        ) as string[];
        const boxH = noteLines.length * 4 + 5;
        y = ensureSpace(doc, y, boxH + 4);
        doc.setFillColor(255, 251, 235);
        doc.setDrawColor(253, 230, 138);
        doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(120, 53, 15);
        doc.text(noteLines, MARGIN + 4, y + 4.8);
        y += boxH + 4;
      }

      y += 3;
    }
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.line(MARGIN, PAGE_H - 12, PAGE_W - MARGIN, PAGE_H - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text(
      sanitizePdfText(
        `${PIXIATECH_COMPANY_META.brand} — Réponses techniques · ${payload.dossierNumber}`,
      ),
      MARGIN,
      PAGE_H - 7.5,
    );
    doc.text(`Page ${i} / ${pageCount}`, PAGE_W - MARGIN, PAGE_H - 7.5, {align: 'right'});
  }

  doc.save(buildChecklistPdfFileName(payload.dossierNumber, payload.mode));
}
