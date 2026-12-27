'use client';

import {Check, Download, FileText, Printer, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  CHECKLIST_IMPORTANCE_LABELS,
  CHECKLIST_MODE_LABELS,
  formatQuestionNoteDestination,
} from '@/lib/estimation-new/shared/checklist';
import {
  downloadChecklistPdf,
  type ChecklistPdfPayload,
} from '@/lib/estimation-new/utils/checklistPdfGenerator';
import {PIXIATECH_COMPANY_META} from '@/lib/estimation-new/utils/pdfDocumentModel';

interface ChecklistPdfPreviewModalProps {
  open: boolean;
  payload: ChecklistPdfPayload | null;
  onClose: () => void;
}

export function ChecklistPdfPreviewModal({
  open,
  payload,
  onClose,
}: ChecklistPdfPreviewModalProps) {
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    if (!open) {
      setDownloaded(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open || !payload || typeof document === 'undefined') return null;

  const totalAnswers = payload.sections.reduce((acc, s) => acc + s.questions.length, 0);
  const generatedLabel = new Date(payload.generatedAtIso ?? Date.now()).toLocaleDateString(
    'fr-FR',
    {day: '2-digit', month: 'long', year: 'numeric'},
  );

  const handleDownload = () => {
    downloadChecklistPdf(payload);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2200);
  };

  const handlePrint = () => {
    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const sectionsHtml = payload.sections
      .map((sec) => {
        const rows = sec.questions
          .map((q) => {
            const val = q.value ? (q.unit ? `${q.value} ${q.unit}` : q.value) : '—';
            const badge = q.checked
              ? '<span style="color:#047857;font-weight:700;">☑ Validé</span>'
              : '<span style="color:#b45309;font-weight:600;">☐ À confirmer</span>';
            const isShared = Boolean(q.shareWithSupplier || q.shareWithForwarder);
            const destLabel = formatQuestionNoteDestination(q.shareWithSupplier, q.shareWithForwarder);
            const shareBadge = isShared
              ? `<span style="display:inline-block;margin-left:6px;padding:1px 5px;border-radius:4px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;font-size:9.5px;font-weight:700;">Partagée · ${escapeHtml(destLabel)}</span>`
              : '';
            const noteLine = q.note
              ? `<div style="margin-top:4px;padding:4px 7px;border-radius:4px;background:${isShared ? '#fff7ed' : '#f8fafc'};border:1px solid ${isShared ? '#fed7aa' : '#e2e8f0'};color:${isShared ? '#9a3412' : '#475569'};font-size:10.5px;white-space:pre-wrap;"><strong>Note (${escapeHtml(destLabel)}) :</strong> ${escapeHtml(q.note)}</div>`
              : '';
            return `<tr>
              <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;vertical-align:top;">${badge}</td>
              <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top;"><div>${escapeHtml(q.label)}${shareBadge}</div>${noteLine}</td>
              <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:11px;vertical-align:top;">${escapeHtml(CHECKLIST_IMPORTANCE_LABELS[q.importance])}</td>
              <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;vertical-align:top;">${escapeHtml(val)}</td>
            </tr>`;
          })
          .join('');
        const tableHtml =
          sec.questions.length > 0
            ? `<table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:6px;">
                <thead>
                  <tr style="background:#f8fafc;color:#64748b;text-transform:uppercase;font-size:10px;">
                    <th style="padding:6px 8px;text-align:left;border-bottom:1px solid #cbd5e1;">Statut</th>
                    <th style="padding:6px 8px;text-align:left;border-bottom:1px solid #cbd5e1;">Question</th>
                    <th style="padding:6px 8px;text-align:left;border-bottom:1px solid #cbd5e1;">Priorité</th>
                    <th style="padding:6px 8px;text-align:right;border-bottom:1px solid #cbd5e1;">Réponse</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>`
            : '';
        const noteHtml = sec.note
          ? `<div style="margin-top:8px;padding:8px 10px;border-radius:6px;background:#fffbeb;border:1px solid #fde68a;color:#78350f;font-size:12px;white-space:pre-wrap;"><strong>Notes :</strong> ${escapeHtml(sec.note)}</div>`
          : '';
        return `<section style="margin-top:18px;page-break-inside:avoid;">
          <h3 style="margin:0;padding-left:8px;border-left:3px solid #d97706;font-size:14px;color:#0f172a;">${escapeHtml(sec.title)}</h3>
          ${tableHtml}
          ${noteHtml}
        </section>`;
      })
      .join('');

    const htmlDoc = `<!doctype html>
      <html lang="fr"><head><meta charset="utf-8"><title>Réponses techniques — ${escapeHtml(payload.dossierNumber)}</title></head>
      <body style="font-family:system-ui,-apple-system,sans-serif;color:#0f172a;padding:24px;max-width:820px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px;">
          <div>
            <div style="font-size:20px;font-weight:800;">${escapeHtml(PIXIATECH_COMPANY_META.brand)}</div>
            <div style="font-size:12px;color:#64748b;">${escapeHtml(PIXIATECH_COMPANY_META.tagline)}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:15px;font-weight:700;">RÉCAPITULATIF TECHNIQUE</div>
            <div style="font-size:12px;color:#d97706;font-weight:600;">Dossier ${escapeHtml(payload.dossierNumber)} · ${escapeHtml(CHECKLIST_MODE_LABELS[payload.mode])}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(generatedLabel)}</div>
          </div>
        </div>
        <p style="font-size:12px;color:#475569;margin-top:12px;">
          <strong>Client :</strong> ${escapeHtml(payload.clientCompany || 'Non renseigné')}
          ${payload.clientContact ? ` · ${escapeHtml(payload.clientContact)}` : ''}
          ${payload.clientPhone ? ` · ${escapeHtml(payload.clientPhone)}` : ''}
        </p>
        <p style="font-size:11px;color:#64748b;font-style:italic;">Document interne — réponses choisies, valeurs saisies et notes par question avec leur destination de partage.</p>
        ${sectionsHtml || '<p style="color:#64748b;margin-top:16px;">Aucune réponse sélectionnée.</p>'}
      </body></html>`;

    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const win = iframe.contentWindow;
      const doc = win?.document;
      if (!win || !doc) {
        iframe.remove();
        handleDownload();
        return;
      }
      doc.open();
      doc.write(htmlDoc);
      doc.close();
      win.focus();
      win.print();
      window.setTimeout(() => iframe.remove(), 1500);
    } catch {
      handleDownload();
    }
  };

  return createPortal(
    <div
      data-surface="amber"
      className="estimation-new-root dark no-print fixed inset-0 z-[80] flex flex-col bg-slate-950/85 backdrop-blur-md text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-label="Aperçu PDF des réponses techniques"
    >
      {/* Top toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d0d14]/95 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400">
            <FileText className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white">
              PDF Réponses techniques — {payload.dossierNumber}
            </h2>
            <p className="text-[11px] text-slate-400">
              {CHECKLIST_MODE_LABELS[payload.mode]} · {totalAnswers} réponse
              {totalAnswers > 1 ? 's' : ''} retenue{totalAnswers > 1 ? 's' : ''}
              {payload.sections.length > 0
                ? ` · ${payload.sections.length} section${payload.sections.length > 1 ? 's' : ''}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-white transition-colors hover:bg-white/10"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="obs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            {downloaded ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
            {downloaded ? 'Téléchargé' : 'Télécharger PDF'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’aperçu PDF"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable A4 preview */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <article className="mx-auto w-full max-w-[210mm] rounded-md bg-white text-slate-900 shadow-2xl">
          <div className="flex h-[5px] w-full overflow-hidden rounded-t-md bg-slate-900">
            <div className="h-full w-[30%] bg-amber-600" />
          </div>

          <div className="px-6 py-7 sm:px-10 sm:py-8">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-lg font-extrabold tracking-tight text-slate-900">
                  {PIXIATECH_COMPANY_META.brand}
                </p>
                <p className="text-xs text-slate-500">{PIXIATECH_COMPANY_META.tagline}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                  Récapitulatif technique
                </p>
                <p className="text-xs font-semibold text-amber-600">
                  Dossier {payload.dossierNumber} · {CHECKLIST_MODE_LABELS[payload.mode]}
                </p>
                <p className="text-[11px] text-slate-500">{generatedLabel}</p>
              </div>
            </header>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Client / Projet
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {payload.clientCompany || 'Client non renseigné'}
                </p>
                <p className="text-slate-600">
                  {[payload.clientContact, payload.clientPhone, payload.clientEmail]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Contenu inclus
                </p>
                <p className="mt-0.5 font-semibold text-emerald-700">
                  {totalAnswers} réponse{totalAnswers > 1 ? 's' : ''} retenue
                  {totalAnswers > 1 ? 's' : ''}
                </p>
                <p className="text-[11px] text-slate-500">
                  Réponses choisies uniquement
                </p>
              </div>
            </div>

            {payload.sections.length === 0 ? (
              <div className="mt-8 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Aucune réponse choisie pour le moment.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Cochez des questions, saisissez des valeurs ou ajoutez une note de section pour
                  les voir apparaître dans ce PDF.
                </p>
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                {payload.sections.map((sec) => (
                  <section key={sec.id} className="break-inside-avoid">
                    <h3 className="border-l-[3px] border-amber-600 pl-2.5 text-sm font-bold text-slate-900">
                      {sec.title}
                    </h3>
                    {sec.questions.length > 0 && (
                      <div className="mt-2 overflow-hidden rounded-md border border-slate-200">
                        <table className="w-full border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                              <th className="border-b border-slate-200 px-3 py-2 text-left">
                                Statut
                              </th>
                              <th className="border-b border-slate-200 px-3 py-2 text-left">
                                Question technique
                              </th>
                              <th className="border-b border-slate-200 px-3 py-2 text-left">
                                Priorité
                              </th>
                              <th className="border-b border-slate-200 px-3 py-2 text-right">
                                Réponse / Valeur
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {sec.questions.map((q) => {
                              const hasNote = Boolean(q.note);
                              const isShared = Boolean(
                                q.shareWithSupplier || q.shareWithForwarder,
                              );
                              const destLabel = formatQuestionNoteDestination(
                                q.shareWithSupplier,
                                q.shareWithForwarder,
                              );
                              return (
                                <tr key={q.id} className="border-b border-slate-100 last:border-b-0">
                                  <td className="px-3 py-2 align-top whitespace-nowrap">
                                    {q.checked ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                        <Check className="h-3.5 w-3.5" />
                                        Validé
                                      </span>
                                    ) : (
                                      <span className="font-medium text-amber-700">À confirmer</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 align-top text-slate-800">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span>{q.label}</span>
                                      {isShared && (
                                        <span className="inline-flex items-center rounded border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-orange-800">
                                          Partagée · {destLabel}
                                        </span>
                                      )}
                                    </div>
                                    {hasNote && (
                                      <div
                                        className={`mt-1.5 rounded border px-2 py-1 text-[11px] whitespace-pre-wrap ${
                                          isShared
                                            ? 'border-orange-200 bg-orange-50 text-orange-900'
                                            : 'border-slate-200 bg-slate-50 text-slate-700'
                                        }`}
                                      >
                                        <span className="font-semibold">
                                          Note · {destLabel} :{' '}
                                        </span>
                                        {q.note}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 align-top text-[11px] text-slate-500 whitespace-nowrap">
                                    {CHECKLIST_IMPORTANCE_LABELS[q.importance]}
                                  </td>
                                  <td className="px-3 py-2 align-top text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                    {q.value ? (q.unit ? `${q.value} ${q.unit}` : q.value) : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {sec.note && (
                      <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 whitespace-pre-wrap">
                        <span className="font-semibold">Notes : </span>
                        {sec.note}
                      </div>
                    )}
                  </section>
                ))}
              </div>
            )}

            <footer className="mt-8 border-t border-slate-200 pt-3 text-[10px] text-slate-500 flex items-center justify-between">
              <span>
                {PIXIATECH_COMPANY_META.brand} · Récapitulatif technique {payload.dossierNumber}
              </span>
              <span>Document interne — réponses et destinations de notes</span>
            </footer>
          </div>
        </article>
      </div>
    </div>,
    document.body,
  );
}
