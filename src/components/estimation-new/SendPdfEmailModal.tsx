'use client';

import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  Send,
  X,
} from 'lucide-react';
import type {Customer, Estimation, UserRole} from '@/lib/estimation-new/types/estimation';
import {
  renderEmailTemplateText,
  resolveEmailTemplate,
} from '@/lib/estimation-new/shared/emailTemplates';
import {
  MAX_PDF_EMAIL_MESSAGE_CHARS,
  MAX_PDF_EMAIL_SUBJECT_CHARS,
  buildMailtoHref,
  formatAttachmentSize,
  isValidPdfRecipientEmail,
  normalizePdfRecipientEmail,
} from '@/lib/estimation-new/shared/pdfEmail';
import {buildPdfDocumentModel} from '@/lib/estimation-new/utils/pdfDocumentModel';
import {downloadPdfDocument, generatePdfBase64} from '@/lib/estimation-new/utils/pdfGenerator';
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
import {sendEstimationPdfByEmail} from '@/lib/estimation-new/utils/pdfEmailApi';
import {fetchEmailTemplatesFromServer} from '@/lib/estimation-new/utils/permissionsApi';

interface SendPdfEmailModalProps {
  open: boolean;
  estimation: Estimation | null;
  customer?: Customer | null;
  role: UserRole;
  warehouseAddress?: string;
  onClose: () => void;
  onSent?: (payload: {to: string; fileName: string; byteLength: number}) => void;
}

export function SendPdfEmailModal({
  open,
  estimation,
  customer,
  role,
  warehouseAddress,
  onClose,
  onSent,
}: SendPdfEmailModalProps) {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [mailerNotConfigured, setMailerNotConfigured] = useState(false);
  const [sentInfo, setSentInfo] = useState<{to: string; fileName: string; byteLength: number} | null>(
    null,
  );
  const [downloaded, setDownloaded] = useState(false);
  const [userEditedCopy, setUserEditedCopy] = useState(false);
  const [invoicePdfConfig, setInvoicePdfConfig] = useState<InvoicePdfConfig | null>(null);
  const [legacyDeps, setLegacyDeps] = useState<{
    pdfSettings: PdfSettings;
    globalSettings: Settings;
    allProducts: Product[];
    specs: Record<string, ProductSpec[]>;
  } | null>(null);
  const [legacyPdf, setLegacyPdf] = useState<{
    fileName: string;
    base64: string;
    byteLength: number;
  } | null>(null);
  const legacyEmailContainerRef = useRef<HTMLDivElement | null>(null);

  const useLegacyEstimationPdf = isLegacyEstimationPdfStage(estimation, null, undefined);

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
        if (!cancelled && data?.config) setInvoicePdfConfig(data.config);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, useLegacyEstimationPdf]);

  const legacyRequest = useMemo(() => {
    if (!open || !estimation || !useLegacyEstimationPdf) return null;
    return estimationToLegacyQuoteRequest(estimation);
  }, [open, estimation, useLegacyEstimationPdf]);

  const toInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const templateValuesRef = useRef<Record<string, string>>({});

  const model = useMemo(() => {
    if (!open || !estimation) return null;
    return buildPdfDocumentModel({
      estimation,
      customer: customer ?? null,
      role,
      warehouseAddress,
      invoicePdfConfig,
    });
  }, [open, estimation, customer, role, warehouseAddress, invoicePdfConfig]);

  const generatedPdf = useMemo(() => {
    if (useLegacyEstimationPdf) return legacyPdf;
    if (!open || !model) return null;
    try {
      return generatePdfBase64(model);
    } catch {
      return null;
    }
  }, [open, model, useLegacyEstimationPdf, legacyPdf]);

  useEffect(() => {
    if (!open || !useLegacyEstimationPdf || !legacyRequest) {
      setLegacyPdf(null);
      return;
    }
    let cancelled = false;
    void Promise.all([
      getPdfSettings(true),
      getSettings(),
      getProducts({limit: 1000}),
      getProductSpecs(),
    ])
      .then(([pdfSettings, globalSettings, prodRes, specs]) => {
        if (cancelled) return;
        setLegacyDeps({
          pdfSettings,
          globalSettings,
          allProducts: prodRes.products || [],
          specs: specs || {},
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, useLegacyEstimationPdf, legacyRequest]);

  useEffect(() => {
    if (!open || !useLegacyEstimationPdf || !legacyDeps || !legacyRequest || !estimation) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled || !legacyEmailContainerRef.current) return;
      try {
        const pdf = await renderLegacyQuoteContainerToJsPdf(legacyEmailContainerRef.current);
        if (cancelled) return;
        const dataUri = pdf.output('datauristring');
        const base64 = dataUri.split(',')[1] || '';
        const byteLength = Math.floor((base64.length * 3) / 4);
        setLegacyPdf({
          fileName: `estimation-${estimation.number}.pdf`,
          base64,
          byteLength,
        });
      } catch {
        // Keep null if render fails
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, useLegacyEstimationPdf, legacyDeps, legacyRequest, estimation]);

  useEffect(() => {
    if (!open || !estimation || !model) return;
    const initialEmail = (estimation.client?.email || customer?.email || '').trim();
    const grandTotalLine =
      model.totals.find((line) => line.emphasis === 'grand') ||
      model.totals[model.totals.length - 1];
    const rawAmount = grandTotalLine?.value?.trim() || 'voir PDF';
    const amountLabel =
      rawAmount === 'voir PDF' || /\b(TTC|HT)\b/i.test(rawAmount) ? rawAmount : `${rawAmount} TTC`;
    const values = {
      nom_client:
        estimation.client?.name?.trim() ||
        estimation.client?.company?.trim() ||
        customer?.name?.trim() ||
        'Client',
      numero_dossier: model.reference,
      montant: amountLabel,
      nom_entreprise: 'PixiaTech',
    };
    templateValuesRef.current = values;

    const defaults = resolveEmailTemplate(undefined, 'estimation_pdf');
    setTo(initialEmail);
    setSubject(renderEmailTemplateText(defaults.subject, values));
    setMessage(renderEmailTemplateText(defaults.body, values));
    setError('');
    setSending(false);
    setMailerNotConfigured(false);
    setSentInfo(null);
    setDownloaded(false);
    setUserEditedCopy(false);

    if (!initialEmail) {
      window.setTimeout(() => toInputRef.current?.focus(), 40);
    }

    let cancelled = false;
    void fetchEmailTemplatesFromServer()
      .then((res) => {
        if (cancelled) return;
        setMailerNotConfigured(!res.mailerConfigured);
        const tpl = resolveEmailTemplate(res.templates, 'estimation_pdf');
        setUserEditedCopy((edited) => {
          if (!edited) {
            setSubject(renderEmailTemplateText(tpl.subject, templateValuesRef.current));
            setMessage(renderEmailTemplateText(tpl.body, templateValuesRef.current));
          }
          return edited;
        });
      })
      .catch(() => {
        // Keep defaults if template fetch fails.
      });

    return () => {
      cancelled = true;
    };
  }, [open, estimation?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, sending]);

  if (!open || !estimation || !model || typeof document === 'undefined') return null;

  const mailtoHref = buildMailtoHref({
    to,
    subject,
    body: message,
  });

  const handleDownloadCopy = () => {
    if (useLegacyEstimationPdf && generatedPdf) {
      const link = document.createElement('a');
      link.href = `data:application/pdf;base64,${generatedPdf.base64}`;
      link.download = generatedPdf.fileName;
      link.click();
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 2000);
      return;
    }
    downloadPdfDocument(model);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2000);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const normalizedTo = normalizePdfRecipientEmail(to);
    if (!isValidPdfRecipientEmail(normalizedTo)) {
      setError('Veuillez saisir une adresse e-mail client valide.');
      toInputRef.current?.focus();
      return;
    }
    if (!subject.trim()) {
      setError('Veuillez renseigner l’objet de l’e-mail.');
      return;
    }
    if (!message.trim()) {
      setError('Veuillez renseigner un message avant l’envoi.');
      return;
    }
    if (!generatedPdf) {
      setError('Impossible de générer le document PDF pour cet envoi.');
      return;
    }

    setSending(true);
    try {
      const result = await sendEstimationPdfByEmail({
        orderId: estimation.id,
        dossierNumber: model.reference,
        to: normalizedTo,
        subject: subject.trim(),
        message: message.trim(),
        fileName: generatedPdf.fileName,
        pdfBase64: generatedPdf.base64,
      });

      if (result.ok) {
        setSentInfo({
          to: result.sentTo,
          fileName: result.fileName,
          byteLength: result.byteLength || generatedPdf.byteLength,
        });
        setMailerNotConfigured(false);
        onSent?.({
          to: result.sentTo,
          fileName: result.fileName,
          byteLength: result.byteLength || generatedPdf.byteLength,
        });
        return;
      }

      if ('code' in result && result.code === 'MAILER_NOT_CONFIGURED') {
        setMailerNotConfigured(true);
        setError(
          'L’envoi automatique depuis le serveur n’est pas encore configuré. Téléchargez le PDF puis ouvrez votre messagerie pré-remplie ci-dessous.',
        );
      } else if ('error' in result) {
        setError(result.error);
      }
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      data-surface="amber"
      className="estimation-new-root dark no-print fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-pdf-email-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-top)] text-[var(--ink)] shadow-2xl">
        {useLegacyEstimationPdf && legacyDeps && legacyRequest && (
          <div
            ref={legacyEmailContainerRef}
            aria-hidden="true"
            style={{position: 'fixed', left: '-99999px', top: 0, pointerEvents: 'none'}}
          >
            <QuotePDF
              id="estimation-new-legacy-email-pdf"
              request={legacyRequest}
              settings={legacyDeps.pdfSettings}
              selectedCity={null}
              globalSettings={legacyDeps.globalSettings}
              allProducts={legacyDeps.allProducts}
              specs={legacyDeps.specs}
            />
          </div>
        )}
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Mail className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="send-pdf-email-title"
                className="truncate text-sm font-semibold text-[var(--ink)]"
              >
                Envoyer le PDF par e-mail
              </h2>
              <p className="truncate text-[11.5px] text-[var(--muted)]">
                {model.title} · <span className="font-mono">{model.reference}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            aria-label="Fermer la fenêtre d’envoi par e-mail"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink-soft)] transition hover:bg-[var(--well)] hover:text-[var(--ink)] disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {sentInfo ? (
          <div className="flex flex-col gap-4 p-6">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-800 dark:text-emerald-200">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20">
                <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <div className="min-w-0 text-xs leading-relaxed">
                <p className="text-sm font-semibold">PDF envoyé avec succès</p>
                <p className="mt-1">
                  Le document <span className="font-mono font-medium">{sentInfo.fileName}</span> (
                  {formatAttachmentSize(sentInfo.byteLength)}) a été envoyé à{' '}
                  <span className="font-medium">{sentInfo.to}</span>.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleDownloadCopy}
                className="obs-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Télécharger une copie
              </button>
              <button
                type="button"
                onClick={onClose}
                className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden" noValidate>
            <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-3.5">
              {/* Attachment summary */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--well)] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-medium text-[var(--ink)]">
                      {generatedPdf?.fileName || model.fileName}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      Pièce jointe PDF A4 vectoriel
                      {generatedPdf ? ` · ${formatAttachmentSize(generatedPdf.byteLength)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadCopy}
                  className="obs-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium whitespace-nowrap"
                >
                  {downloaded ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                      Téléchargé
                    </>
                  ) : (
                    <>
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Télécharger
                    </>
                  )}
                </button>
              </div>

              {/* Recipient */}
              <div>
                <label
                  htmlFor="send-pdf-to"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-soft)]"
                >
                  Adresse e-mail du client
                </label>
                <input
                  ref={toInputRef}
                  id="send-pdf-to"
                  type="email"
                  required
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="client@entreprise.fr"
                  className="obs-input h-10 w-full rounded-xl px-3.5 text-sm"
                />
              </div>

              {/* Subject */}
              <div>
                <label
                  htmlFor="send-pdf-subject"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-soft)]"
                >
                  Objet
                </label>
                <input
                  id="send-pdf-subject"
                  type="text"
                  required
                  maxLength={MAX_PDF_EMAIL_SUBJECT_CHARS}
                  value={subject}
                  onChange={(e) => {
                    setUserEditedCopy(true);
                    setSubject(e.target.value);
                    if (error) setError('');
                  }}
                  className="obs-input h-10 w-full rounded-xl px-3.5 text-sm"
                />
              </div>

              {/* Message */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="send-pdf-message"
                    className="block text-xs font-medium text-[var(--ink-soft)]"
                  >
                    Message
                  </label>
                  <span className="text-[10.5px] text-[var(--muted)] tabular-nums">
                    {message.length}/{MAX_PDF_EMAIL_MESSAGE_CHARS}
                  </span>
                </div>
                <textarea
                  id="send-pdf-message"
                  rows={7}
                  required
                  maxLength={MAX_PDF_EMAIL_MESSAGE_CHARS}
                  value={message}
                  onChange={(e) => {
                    setUserEditedCopy(true);
                    setMessage(e.target.value);
                    if (error) setError('');
                  }}
                  className="obs-input w-full resize-y rounded-xl px-3.5 py-2 text-[13px] leading-snug"
                />
              </div>

              {/* Server mailer warning / fallback */}
              {mailerNotConfigured && !error && (
                <div
                  data-testid="pdf-email-not-configured"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-snug text-amber-800 dark:text-amber-200"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Envoi automatique serveur non configuré</p>
                    <p className="mt-0.5 opacity-90">
                      Téléchargez le PDF ci-dessus puis ouvrez votre messagerie pré-remplie.
                    </p>
                  </div>
                  {mailtoHref && (
                    <a
                      href={mailtoHref}
                      className="obs-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      Ouvrir ma messagerie
                    </a>
                  )}
                </div>
              )}

              {/* Validation / send error */}
              {error && (
                <div
                  role="alert"
                  className={`rounded-xl border px-3.5 py-2.5 text-xs leading-snug ${
                    mailerNotConfigured
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                    {mailerNotConfigured && mailtoHref && (
                      <a
                        href={mailtoHref}
                        className="obs-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        Ouvrir ma messagerie
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] bg-[var(--panel-top)] px-5 py-3.5">
              <button
                type="button"
                onClick={onClose}
                disabled={sending}
                className="obs-btn rounded-full px-4 py-2 text-xs font-medium disabled:opacity-45"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={sending || !generatedPdf}
                className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Envoi en cours…
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Envoyer le PDF
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
