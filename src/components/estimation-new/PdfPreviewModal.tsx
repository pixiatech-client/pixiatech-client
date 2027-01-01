'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Check,
  Download,
  FileText,
  Loader2,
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
import {
  estimationToLegacyQuoteRequest,
  isLegacyEstimationPdfStage,
  renderLegacyQuoteContainerToJsPdf,
} from '@/lib/estimation-new/utils/legacyQuotePdfAdapter';
import {QuotePDF} from '@/app/admin/quote-pdf';
import {getPdfSettings} from '@/app/actions/quote-actions';
import {getActiveSessionToken} from '@/lib/estimation-new/utils/permissionsApi';
import {getSettings, getProducts, getProductSpecs} from '@/app/actions/public-actions';
import type {InvoicePdfConfig} from '@/lib/estimation-new/shared/invoicePdfSettings';
import type {PdfSettings, Product, ProductSpec, Settings} from '@/lib/types';
import {ExecutivePdfSheet} from './PrintableSheet';

let _invoicePdfConfigCache: InvoicePdfConfig | null = null;

let _legacyPdfDepsCache: {
  pdfSettings: PdfSettings;
  globalSettings: Settings;
  allProducts: Product[];
  specs: Record<string, ProductSpec[]>;
} | null = null;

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
  const [downloadingLegacy, setDownloadingLegacy] = useState(false);
  const [legacyDeps, setLegacyDeps] = useState(_legacyPdfDepsCache);
  const [invoicePdfConfig, setInvoicePdfConfig] = useState<InvoicePdfConfig | null>(
    _invoicePdfConfigCache,
  );
  const legacyContainerRef = useRef<HTMLDivElement | null>(null);

  const useLegacyEstimationPdf = isLegacyEstimationPdfStage(estimation, invoice, documentKind);

  useEffect(() => {
    if (!open || useLegacyEstimationPdf) return;
    let cancelled = false;
    const token = getActiveSessionToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    void fetch('/api/estimation-new/invoice-pdf-config', {
      method: 'GET',
      headers,
      cache: 'no-store',
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.config) return;
        _invoicePdfConfigCache = data.config;
        setInvoicePdfConfig(data.config);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, useLegacyEstimationPdf]);

  const legacyRequest = useMemo(() => {
    if (!estimation || !useLegacyEstimationPdf) return null;
    return estimationToLegacyQuoteRequest(estimation);
  }, [estimation, useLegacyEstimationPdf]);

  useEffect(() => {
    if (!open || !useLegacyEstimationPdf || _legacyPdfDepsCache) return;
    let cancelled = false;
    void Promise.all([
      getPdfSettings(true),
      getSettings(),
      getProducts({limit: 1000}),
      getProductSpecs(),
    ])
      .then(([pdfSettings, globalSettings, prodRes, specs]) => {
        if (cancelled) return;
        const next = {
          pdfSettings,
          globalSettings,
          allProducts: prodRes.products || [],
          specs: specs || {},
        };
        _legacyPdfDepsCache = next;
        setLegacyDeps(next);
      })
      .catch((err) => {
        console.error('Failed to load legacy QuotePDF settings:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [open, useLegacyEstimationPdf]);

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
      invoicePdfConfig,
    });
  }, [estimation, invoice, customer, role, supplier, warehouseAddress, documentKind, shipmentId, invoicePdfConfig]);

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

  const handleDownload = async () => {
    if (useLegacyEstimationPdf && legacyContainerRef.current && estimation) {
      setDownloadingLegacy(true);
      try {
        const pdf = await renderLegacyQuoteContainerToJsPdf(legacyContainerRef.current);
        pdf.save(`estimation-${estimation.number}.pdf`);
        setDownloaded(true);
        onAfterDownload?.(model);
        window.setTimeout(() => setDownloaded(false), 2200);
      } finally {
        setDownloadingLegacy(false);
      }
      return;
    }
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
            onClick={() => void handleDownload()}
            disabled={downloadingLegacy || (useLegacyEstimationPdf && !legacyDeps)}
            className="obs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
          >
            {downloadingLegacy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Génération…
              </>
            ) : downloaded ? (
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
            {useLegacyEstimationPdf ? (
              legacyDeps && legacyRequest ? (
                <div ref={legacyContainerRef} className="bg-white text-slate-900 shadow-2xl">
                  <QuotePDF
                    id="estimation-new-legacy-quote-pdf"
                    request={legacyRequest}
                    settings={legacyDeps.pdfSettings}
                    selectedCity={null}
                    globalSettings={legacyDeps.globalSettings}
                    allProducts={legacyDeps.allProducts}
                    specs={legacyDeps.specs}
                  />
                </div>
              ) : (
                <div className="flex h-[297mm] w-[210mm] items-center justify-center bg-white text-slate-500 shadow-2xl">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              )
            ) : (
              <ExecutivePdfSheet model={model} />
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
