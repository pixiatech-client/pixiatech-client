'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Check, Download, FileText, Loader2, X } from 'lucide-react';
import ContractDocument from '@/components/ContractDocument';
import type { Estimation } from '@/lib/estimation-new/types/estimation';
import {getActiveSessionToken, safeComputeTotals} from '@/lib/estimation-new/utils/permissionsApi';
import type { Pack, RenterDetails } from '@/lib/signature-types';

interface RentalContractModalProps {
  open: boolean;
  estimation: Estimation | null;
  autoDownload?: boolean;
  onClose: () => void;
}

interface LiveContractData {
  signatureDataUrl: string | null;
  signedAt: string | null;
  companySignatureDataUrl: string | null;
  rentalContractTemplate: string | null;
  savedPdfUrl?: string | null;
}

const contractDataCache = new Map<string, LiveContractData>();

export function invalidateRentalContractCache(orderId?: string) {
  if (orderId) {
    contractDataCache.delete(orderId);
  } else {
    contractDataCache.clear();
  }
}

export function RentalContractModal({
  open,
  estimation,
  autoDownload = false,
  onClose,
}: RentalContractModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [contractData, setContractData] = useState<LiveContractData | null>(null);
  const [contractDataReady, setContractDataReady] = useState(false);
  const pagesRootRef = useRef<HTMLDivElement | null>(null);
  const autoTriggeredRef = useRef(false);
  const estimationRef = useRef(estimation);
  estimationRef.current = estimation;
  const estimationId = estimation?.id ?? null;

  useEffect(() => {
    const current = estimationRef.current;
    if (!open || !current || !estimationId) {
      setContractData(null);
      setContractDataReady(false);
      autoTriggeredRef.current = false;
      return;
    }

    setContractDataReady(false);
    const savedPdfUrl =
      (typeof (current as any).contractUrl === 'string' && (current as any).contractUrl.trim()) ||
      (typeof current.rentalContract?.pdfUrl === 'string' && current.rentalContract.pdfUrl.trim()) ||
      null;
    if (savedPdfUrl) {
      setContractData({
        signatureDataUrl: current.rentalContract?.signatureDataUrl || null,
        signedAt: current.rentalContract?.signedAt || current.createdAt || null,
        companySignatureDataUrl: null,
        rentalContractTemplate: null,
        savedPdfUrl,
      });
      setContractDataReady(true);
      return;
    }

    const cached = contractDataCache.get(estimationId);
    if (cached) {
      setContractData(cached);
      setContractDataReady(true);
      return;
    } else {
      setContractData({
        signatureDataUrl: current.rentalContract?.signatureDataUrl || null,
        signedAt: current.rentalContract?.signedAt || current.createdAt || null,
        companySignatureDataUrl: null,
        rentalContractTemplate: null,
      });
    }

    let cancelled = false;
    const token = getActiveSessionToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    void fetch(`/api/estimation-new/orders/${encodeURIComponent(estimationId)}/contract-data`, {
      method: 'GET',
      headers,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setContractDataReady(true);
          return;
        }
        const resolved: LiveContractData = {
          signatureDataUrl: data.signatureDataUrl || current.rentalContract?.signatureDataUrl || null,
          signedAt: data.signedAt || current.rentalContract?.signedAt || current.createdAt || null,
          companySignatureDataUrl: data.companySignatureDataUrl || null,
          rentalContractTemplate: data.rentalContractTemplate || null,
        };
        contractDataCache.set(estimationId, resolved);
        setContractData(resolved);
        setContractDataReady(true);
      })
      .catch(() => {
        // Keep immediate fallback / cached data without blocking UI
        if (!cancelled) setContractDataReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [open, estimationId]);

  const pack: Pack = useMemo(() => {
    const first = estimation?.products?.[0];
    const totalArea = (estimation?.products || []).reduce((acc, p) => {
      const w = p.widthMm ? p.widthMm / 1000 : 1;
      const h = p.heightMm ? p.heightMm / 1000 : 1;
      return acc + w * h * Math.max(1, p.quantity || 1);
    }, 0);
    const price = estimation ? Math.round(safeComputeTotals(estimation).totalTTC * 100) / 100 : 0;
    return {
      id: first?.id || 'pack-rental',
      name: first?.name || 'Écran LED Location',
      surface: `${totalArea.toFixed(2).replace('.', ',')} m²`,
      price,
      deposit: Math.round(price * 0.3 * 100) / 100,
      description: '',
      specs: [],
    };
  }, [estimation]);

  const renter: RenterDetails = useMemo(() => {
    const addr = estimation?.client?.billingAddress || estimation?.client?.address || '';
    const pcMatch = addr.match(/\b(\d{5})\b/);
    return {
      company: estimation?.client?.company || estimation?.client?.name || 'Client',
      representative: estimation?.client?.name || estimation?.client?.company || 'Client',
      address: addr,
      postcode: pcMatch ? pcMatch[1] : '',
      city: '',
      email: estimation?.client?.email || '',
      phone: estimation?.client?.phone || '',
    };
  }, [estimation]);

  const handleDownloadPdf = async () => {
    if (contractData?.savedPdfUrl) {
      window.open(contractData.savedPdfUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!pagesRootRef.current || !estimation) return;
    setDownloading(true);
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const pageNodes = pagesRootRef.current.querySelectorAll('.contract-pdf-page');
      const targets = pageNodes.length > 0 ? Array.from(pageNodes) : [pagesRootRef.current];

      for (let i = 0; i < targets.length; i += 1) {
        const el = targets[i] as HTMLElement;
        const canvas = await html2canvas(el, {
          scale: 2,
          useCORS: true,
          logging: false,
          allowTaint: true,
          backgroundColor: '#ffffff',
          width: el.scrollWidth,
          height: el.scrollHeight,
          windowWidth: el.scrollWidth,
          scrollX: 0,
          scrollY: 0,
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        const imgHeightMm = (canvas.height * pdfWidth) / canvas.width;
        if (i > 0) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(imgHeightMm, pageHeight), undefined, 'FAST');
      }

      pdf.save(`Contrat-location-${estimation.number}.pdf`);
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 2000);
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (open && autoDownload && contractDataReady && contractData && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      const timer = window.setTimeout(() => {
        void handleDownloadPdf().then(() => {
          onClose();
        });
      }, 250);
      return () => window.clearTimeout(timer);
    }
  }, [open, autoDownload, contractData, contractDataReady]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !estimation || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-surface="amber"
      className="estimation-new-root dark no-print fixed inset-0 z-[95] flex flex-col bg-slate-950/80 backdrop-blur-sm text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-label={`Contrat de location ${estimation.number}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel-top)] px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <FileText className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[var(--ink)]">
              Contrat de location · <span className="font-mono">{estimation.number}</span>
            </h2>
            <p className="truncate text-[11px] text-[var(--muted)]">
              Régénéré en direct à partir du modèle actuel et des données de signature
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={downloading || !contractData}
            onClick={() => void handleDownloadPdf()}
            className="obs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
          >
            {downloading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Génération…
              </>
            ) : downloaded ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Téléchargé
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Télécharger PDF
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le contrat"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink-soft)] hover:bg-[var(--well)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-auto px-4 py-6 sm:px-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {!contractData || !contractDataReady ? (
          <div className="mx-auto flex h-[297mm] w-[210mm] items-center justify-center bg-white text-slate-500 shadow-2xl">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : contractData.savedPdfUrl ? (
          <iframe
            title={`Contrat de location ${estimation.number}`}
            src={contractData.savedPdfUrl}
            className="mx-auto h-[calc(100vh-7rem)] min-h-[720px] w-full max-w-5xl rounded-lg border-0 bg-white shadow-2xl"
          />
        ) : (
          <div ref={pagesRootRef} className="mx-auto w-[210mm] space-y-6">
            <ContractDocument
              pack={pack}
              renter={renter}
              signatureDataUrl={contractData.signatureDataUrl}
              isValidated={true}
              signedAt={contractData.signedAt}
              companySignatureDataUrl={contractData.companySignatureDataUrl}
              projectMode="location"
              rentalPeriod={
                estimation.rentalPeriod
                  ? {
                      from: estimation.rentalPeriod.startDate,
                      to: estimation.rentalPeriod.endDate,
                    }
                  : undefined
              }
              rentalStartTime={estimation.rentalPeriod?.startTime}
              rentalEndTime={estimation.rentalPeriod?.endTime}
              rentalContractTemplate={contractData.rentalContractTemplate || undefined}
              isPdfMode={true}
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
