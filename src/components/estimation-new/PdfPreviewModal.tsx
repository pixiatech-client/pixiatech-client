'use client';

import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Check,
  Download,
  FileText,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {Customer, Estimation, Invoice, Supplier, UserRole} from '@/lib/estimation-new/types/estimation';
import {
  buildPdfDocumentModel,
  type PdfDocumentKind,
  type PdfDocumentModel,
} from '@/lib/estimation-new/utils/pdfDocumentModel';
import {downloadPdfDocument} from '@/lib/estimation-new/utils/pdfGenerator';
import {ExecutivePdfSheet} from './PrintableSheet';

interface PdfPreviewModalProps {
  open: boolean;
  estimation: Estimation | null;
  invoice?: Invoice | null;
  customer?: Customer | null;
  role: UserRole;
  supplier?: Supplier;
  warehouseAddress?: string;
  documentKind?: PdfDocumentKind;
  shipmentId?: string;
  hidePrint?: boolean;
  onClose: () => void;
  onAfterDownload?: (model: PdfDocumentModel) => void;
  onAfterPrint?: (model: PdfDocumentModel) => void;
}

const ZOOM_STEPS = [0.65, 0.8, 0.95, 1.1, 1.25] as const;

export function PdfPreviewModal({
  open,
  estimation,
  invoice,
  customer,
  role,
  supplier,
  warehouseAddress,
  documentKind,
  shipmentId,
  hidePrint = false,
  onClose,
  onAfterDownload,
  onAfterPrint,
}: PdfPreviewModalProps) {
  const [zoomIndex, setZoomIndex] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 900 ? 0 : 2,
  );
  const [downloaded, setDownloaded] = useState(false);

  const model = useMemo(() => {
    if (!estimation) return null;
    return buildPdfDocumentModel({
      estimation,
      invoice,
      customer,
      role,
      supplier,
      warehouseAddress,
      documentKind,
      shipmentId,
    });
  }, [estimation, invoice, customer, role, supplier, warehouseAddress, documentKind, shipmentId]);

  useEffect(() => {
    if (!open) {
      setDownloaded(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || !model || typeof document === 'undefined') return null;

  const zoom = ZOOM_STEPS[zoomIndex] ?? 0.95;

  const handleDownload = () => {
    downloadPdfDocument(model);
    setDownloaded(true);
    onAfterDownload?.(model);
    window.setTimeout(() => setDownloaded(false), 2200);
  };

  const handlePrint = () => {
    onAfterPrint?.(model);
    requestAnimationFrame(() => {
      window.setTimeout(() => window.print(), 80);
    });
  };

  return createPortal(
    <div
      data-surface="amber"
      className="estimation-new-root dark no-print fixed inset-0 z-[80] flex flex-col bg-slate-950/75 backdrop-blur-sm text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-title"
    >
      {/* Top toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel-top)] px-4 py-3 text-[var(--ink)] shadow-md sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <FileText className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2
              id="pdf-preview-title"
              className="truncate text-sm font-semibold text-[var(--ink)]"
            >
              {model.title} · <span className="font-mono">{model.reference}</span>
            </h2>
            <p className="truncate text-[11.5px] text-[var(--muted)]">
              {model.fileName} · Format A4 vectoriel
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Zoom controls */}
          <div className="hidden items-center gap-0.5 rounded-full border border-[var(--line)] bg-[var(--well)] p-0.5 sm:inline-flex">
            <button
              type="button"
              onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
              disabled={zoomIndex === 0}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-soft)] transition hover:bg-[var(--panel-top)] hover:text-[var(--ink)] disabled:opacity-35"
              title="Dézoomer"
              aria-label="Dézoomer l’aperçu PDF"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[44px] text-center font-mono text-[11px] font-medium tabular-nums text-[var(--ink)]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
              disabled={zoomIndex === ZOOM_STEPS.length - 1}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-soft)] transition hover:bg-[var(--panel-top)] hover:text-[var(--ink)] disabled:opacity-35"
              title="Zoomer"
              aria-label="Zoomer l’aperçu PDF"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {!hidePrint && (
            <button
              type="button"
              onClick={handlePrint}
              className="obs-btn inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Imprimer</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="obs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap"
          >
            {downloaded ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                Téléchargé
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" strokeWidth={2.2} />
                Télécharger PDF
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’aperçu PDF"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink-soft)] transition hover:bg-[var(--well)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable A4 paper stage */}
      <div
        className="flex-1 overflow-auto px-4 py-6 sm:px-8 sm:py-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="mx-auto flex justify-center transition-transform duration-150 ease-out"
          style={{
            width: `${210 * zoom}mm`,
            minHeight: `${297 * zoom}mm`,
          }}
        >
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top center',
            }}
          >
            <ExecutivePdfSheet model={model} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
