'use client';

import {useEffect, useState} from 'react';
import {getActiveSessionToken} from '@/lib/estimation-new/utils/permissionsApi';
import type {Customer, Estimation, Invoice, Supplier, UserRole} from '@/lib/estimation-new/types/estimation';
import type {InvoicePdfConfig} from '@/lib/estimation-new/shared/invoicePdfSettings';
import {
  PIXIATECH_COMPANY_META,
  buildPdfDocumentModel,
  type PdfDocumentModel,
  type PdfStatusTone,
} from '@/lib/estimation-new/utils/pdfDocumentModel';

const STATUS_BADGE_CLASSES: Record<PdfStatusTone, string> = {
  paid: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  credit: 'border-sky-200 bg-sky-50 text-sky-800',
  provisional: 'border-orange-200 bg-orange-50 text-orange-800',
  neutral: 'border-slate-300 bg-slate-100 text-slate-700',
};

function BrandPixelMark({accentHex, primaryHex}: {accentHex?: string; primaryHex?: string}) {
  const lit = new Set(['0-2', '1-1', '2-0']);
  return (
    <span
      aria-hidden="true"
      className="grid h-10 w-10 shrink-0 grid-cols-3 grid-rows-3 gap-[3px] rounded-lg p-[6px]"
      style={{backgroundColor: primaryHex || '#0f172a'}}
    >
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => (
          <span
            key={`${r}-${c}`}
            className={`rounded-[1.5px] ${lit.has(`${r}-${c}`) ? '' : 'bg-slate-600'}`}
            style={lit.has(`${r}-${c}`) ? {backgroundColor: accentHex || '#f59e0b'} : undefined}
          />
        )),
      )}
    </span>
  );
}

/** Shared A4 executive sheet rendered in BOTH the interactive PDF preview modal and @media print. */
export function ExecutivePdfSheet({model}: {model: PdfDocumentModel}) {
  const accentHex = model.theme?.accentHex || '#d97706';
  const primaryHex = model.theme?.primaryHex || '#0f172a';
  const bgColor = model.theme?.bgColor || '#ffffff';
  const backgroundUrl = model.theme?.backgroundUrl || null;
  const logoUrl = model.theme?.logoUrl || null;
  const brandName = model.theme?.brandName || PIXIATECH_COMPANY_META.brand;
  const brandTagline = model.theme?.brandTagline || PIXIATECH_COMPANY_META.tagline;
  const showTopAccentBar = model.theme?.showTopAccentBar ?? true;
  const elStyles = model.theme?.elementStyles || {};

  const s = (id: string): React.CSSProperties | undefined => {
    const st = elStyles[id];
    if (!st) return undefined;
    return {
      ...(st.fontSize ? {fontSize: `${st.fontSize}px`} : {}),
      ...(st.color ? {color: st.color} : {}),
      ...(st.fontWeight ? {fontWeight: st.fontWeight} : {}),
      ...(st.fontStyle ? {fontStyle: st.fontStyle} : {}),
      ...(st.textTransform ? {textTransform: st.textTransform} : {}),
      ...(st.textAlign ? {textAlign: st.textAlign} : {}),
    };
  };

  return (
    <article
      className="pdf-preview-paper relative mx-auto flex w-[210mm] min-h-[297mm] flex-col text-slate-900 shadow-2xl print:min-h-0 print:w-full print:shadow-none"
      style={{
        backgroundColor: bgColor,
        backgroundImage: backgroundUrl ? `url(${backgroundUrl})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {/* Top precision accent rule */}
      {showTopAccentBar && (
        <div className="flex h-[5px] w-full shrink-0" style={{backgroundColor: primaryHex}}>
          <div className="h-full w-[30%]" style={{backgroundColor: accentHex}} />
        </div>
      )}

      <div className="flex flex-1 flex-col px-[14mm] pb-[8mm] pt-[7.5mm]">
        {/* Header */}
        <header className="flex items-start justify-between gap-6 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-10 w-10 shrink-0 rounded-lg object-contain"
                />
              ) : (
                <BrandPixelMark accentHex={accentHex} primaryHex={primaryHex} />
              )}
              <div>
                <p
                  className="text-[19px] font-bold leading-tight tracking-tight text-slate-900"
                  style={s('brandName')}
                >
                  {brandName}
                </p>
                <p className="text-[10.5px] text-slate-500" style={s('brandTagline')}>
                  {brandTagline}
                </p>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              {model.issuedAtLabel}
              {model.dueOrValidityLabel ? ` · ${model.dueOrValidityLabel}` : ''}
            </p>
            {model.secondaryRef && (
              <p className="mt-0.5 text-[10.5px] text-slate-500">{model.secondaryRef}</p>
            )}
          </div>

          <div className="shrink-0 text-right">
            <p
              className="text-[9.5px] font-bold uppercase tracking-[0.14em]"
              style={{color: accentHex, ...s('kicker')}}
            >
              {model.kicker}
            </p>
            <h1
              className="mt-0.5 text-[22px] font-bold leading-tight tracking-tight text-slate-900"
              style={s('title')}
            >
              {model.title}
            </h1>
            <p className="mt-1 font-mono text-[13px] font-bold text-slate-700">
              {model.reference}
            </p>
            <div className="mt-2 flex justify-end">
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${STATUS_BADGE_CLASSES[model.statusTone]}`}
              >
                {model.statusLabel}
              </span>
            </div>
          </div>
        </header>

        {/* Two-column party cards */}
        <section className="mt-4 grid grid-cols-2 gap-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3.5 text-[11px] leading-snug">
            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {model.emitter.heading}
            </p>
            <p className="mt-1.5 text-[13px] font-bold text-slate-900">{model.emitter.name}</p>
            {model.emitter.contactName && (
              <p className="mt-0.5 text-slate-600">{model.emitter.contactName}</p>
            )}
            <div className="mt-1.5 space-y-0.5 text-slate-700">
              {model.emitter.addressLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
            {(model.emitter.email || model.emitter.phone) && (
              <p className="mt-1.5 text-[10.5px] text-slate-500">
                {[model.emitter.email, model.emitter.phone].filter(Boolean).join(' · ')}
              </p>
            )}
            {model.emitter.legalLines.length > 0 && (
              <div className="mt-2 space-y-0.5 text-[9.5px] text-slate-500">
                {model.emitter.legalLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3.5 text-[11px] leading-snug">
            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {model.recipient.heading}
            </p>
            <p className="mt-1.5 text-[13px] font-bold text-slate-900">{model.recipient.name}</p>
            {model.recipient.contactName && (
              <p className="mt-0.5 text-slate-600">{model.recipient.contactName}</p>
            )}
            <div className="mt-1.5 space-y-0.5 text-slate-700">
              {model.recipient.addressLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
            {(model.recipient.email || model.recipient.phone) && (
              <p className="mt-1.5 text-[10.5px] text-slate-500">
                {[model.recipient.email, model.recipient.phone].filter(Boolean).join(' · ')}
              </p>
            )}
            {model.recipient.legalLines.length > 0 && (
              <div className="mt-2 space-y-0.5 text-[9.5px] text-slate-500">
                {model.recipient.legalLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
            {model.secondaryAddress && model.secondaryAddress.lines.length > 0 && (
              <div className="mt-2.5 border-t border-slate-200 pt-2">
                <p className="text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  {model.secondaryAddress.heading}
                </p>
                <div className="mt-0.5 space-y-0.5 text-[10.5px] text-slate-700">
                  {model.secondaryAddress.lines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Context metadata strip */}
        {model.contextFacts.length > 0 && (
          <section className="mt-4 grid grid-flow-col auto-cols-fr divide-x divide-slate-200 rounded-md border border-slate-200 bg-white px-2 py-2">
            {model.contextFacts.slice(0, 6).map((fact, idx) => (
              <div key={idx} className="min-w-0 px-2.5">
                <p className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-slate-400">
                  {fact.label}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] font-semibold text-slate-900">
                  {fact.value}
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Primary invoice billing line */}
        {model.invoicePrimaryRow && (
          <section className="mt-4">
            <h2 className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-900">
              Objet de la facturation
            </h2>
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="px-3 py-2 font-semibold">Libellé</th>
                  <th className="px-3 py-2 text-right font-semibold">Montant HT</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    {model.invoicePrimaryRow.vatLabel}
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">Total TTC</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-900">{model.invoicePrimaryRow.label}</p>
                    {model.invoicePrimaryRow.description && (
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {model.invoicePrimaryRow.description}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                    {model.invoicePrimaryRow.amountHT}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                    {model.invoicePrimaryRow.vatAmount}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[12px] font-bold tabular-nums text-slate-900">
                    {model.invoicePrimaryRow.amountTTC}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        )}

        {/* Products / services table */}
        {model.productRows.length > 0 && (
          <section className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between gap-4">
              <h2 className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-900">
                {model.productSectionTitle || 'Détail des articles'}
              </h2>
              {model.productSummaryMeta && (
                <p className="text-[10px] text-slate-500">{model.productSummaryMeta}</p>
              )}
            </div>
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead>
                <tr
                  className={
                    model.isInvoiceDoc
                      ? 'bg-slate-100 text-slate-900'
                      : 'bg-slate-900 text-white'
                  }
                >
                  {model.productColumns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-2.5 py-2 font-semibold ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {model.productRows.map((row, idx) => (
                  <tr key={row.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    {model.productColumns.map((col) => {
                      if (col.key === 'ref') {
                        return (
                          <td
                            key={col.key}
                            className="whitespace-nowrap px-2.5 py-2.5 align-top font-mono text-[9.5px] text-slate-500"
                          >
                            {row.reference}
                          </td>
                        );
                      }
                      if (col.key === 'designation') {
                        return (
                          <td key={col.key} className="px-2.5 py-2.5 align-top">
                            <p className="font-semibold text-slate-900">{row.name}</p>
                            {row.specs && (
                              <p className="mt-0.5 text-[9.5px] text-slate-500">{row.specs}</p>
                            )}
                            {row.ledSummary && (
                              <p className="mt-0.5 text-[9.5px] font-medium text-slate-600">
                                {row.ledSummary}
                              </p>
                            )}
                          </td>
                        );
                      }
                      if (col.key === 'qty') {
                        return (
                          <td
                            key={col.key}
                            className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-semibold tabular-nums text-slate-900"
                          >
                            {row.quantity}
                          </td>
                        );
                      }
                      if (col.key === 'unitPrice') {
                        return (
                          <td
                            key={col.key}
                            className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-mono text-[10px] tabular-nums text-slate-700"
                          >
                            {row.unitPriceHT}
                          </td>
                        );
                      }
                      if (col.key === 'discount') {
                        return (
                          <td
                            key={col.key}
                            className="whitespace-nowrap px-2.5 py-2.5 text-right align-top text-[10px] tabular-nums text-slate-500"
                          >
                            {row.discount}
                          </td>
                        );
                      }
                      return (
                        <td
                          key={col.key}
                          className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-mono text-[10.5px] font-bold tabular-nums text-slate-900"
                        >
                          {row.totalHT}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Payment Summary & Totals */}
        {(model.totals.length > 0 || model.paymentSummaryLines.length > 0) && (
          <section className="mt-4 flex items-start justify-between gap-6">
            <div className="min-w-0 flex-1">
              {model.paymentSummaryLines.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500" style={s('paymentSummaryHeading')}>
                    {model.theme?.paymentSummaryHeading || 'Situation de paiement'}
                  </p>
                  <div className="mt-2 space-y-1.5 text-[11px]">
                    {model.paymentSummaryLines.map((line, i) => (
                      <div
                        key={i}
                        className={`flex justify-between gap-4 ${
                          line.emphasis === 'grand'
                            ? 'border-t border-slate-200 pt-1.5 font-bold text-slate-900'
                            : 'text-slate-600'
                        }`}
                      >
                        <span>{line.label}</span>
                        <span className="font-mono tabular-nums">{line.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {model.totals.length > 0 && (
              <div className="w-[78mm] shrink-0 space-y-2">
                <div className="rounded-md border border-slate-200 bg-white px-4 py-2.5 text-[11px]">
                  <div className="space-y-1.5">
                    {model.totals
                      .filter((l) => l.emphasis !== 'grand' && l.emphasis !== 'credit')
                      .map((line, i) => (
                        <div
                          key={i}
                          className={`flex justify-between gap-3 ${
                            line.emphasis === 'subtotal'
                              ? 'border-t border-slate-300 pt-1.5 font-bold text-slate-900'
                              : 'text-slate-600'
                          }`}
                        >
                          <span>{line.label}</span>
                          <span className="font-mono tabular-nums text-slate-900">
                            {line.value}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
                {model.totals
                  .filter((l) => l.emphasis === 'grand' || l.emphasis === 'credit')
                  .map((finalLine, i) => (
                    <div
                      key={i}
                      className={`flex items-center justify-between gap-3 rounded-md px-4 py-2.5 text-white ${
                        finalLine.emphasis === 'credit' ? 'bg-sky-700' : ''
                      }`}
                      style={
                        finalLine.emphasis !== 'credit' ? {backgroundColor: primaryHex} : undefined
                      }
                    >
                      <span className="text-[11px] font-bold">{finalLine.label}</span>
                      <span className="font-mono text-[14px] font-bold tabular-nums">
                        {finalLine.value}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </section>
        )}

        {/* Recent transactions */}
        {model.recentTransactions.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-500" style={s('paymentHistoryHeading')}>
              {model.theme?.paymentHistoryHeading || 'Historique des règlements'}
            </h3>
            <table className="w-full border-collapse text-left text-[10px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  <th className="px-2.5 py-1.5 font-semibold">Date</th>
                  <th className="px-2.5 py-1.5 font-semibold">Mode</th>
                  <th className="px-2.5 py-1.5 font-semibold">Opération</th>
                  <th className="px-2.5 py-1.5 font-semibold">Référence</th>
                  <th className="px-2.5 py-1.5 text-right font-semibold">Montant TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {model.recentTransactions.map((tx, idx) => (
                  <tr key={idx}>
                    <td className="px-2.5 py-1.5 text-slate-600">{tx.date}</td>
                    <td className="px-2.5 py-1.5 text-slate-600">{tx.method}</td>
                    <td className="px-2.5 py-1.5 text-slate-700">{tx.kind}</td>
                    <td className="px-2.5 py-1.5 font-mono text-[9.5px] text-slate-500">
                      {tx.reference}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {tx.amountTTC}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Informations techniques du client (partenaires externes uniquement) */}
        {model.clientTechnicalInfo && model.clientTechnicalInfo.length > 0 && (
          <section className="mt-3.5 rounded-md border border-orange-200 bg-orange-50/70 px-4 py-3 text-[10.5px]">
            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-orange-800">
              Informations techniques du client
            </p>
            <div className="mt-2 space-y-2.5">
              {model.clientTechnicalInfo.map((group) => (
                <div key={group.sectionId}>
                  <p className="text-[10px] font-semibold text-slate-900">
                    {group.sectionTitle}
                  </p>
                  <ul className="mt-1 space-y-1 text-slate-700">
                    {group.items.map((item) => {
                      const val = item.value
                        ? item.unit
                          ? `${item.value} ${item.unit}`
                          : item.value
                        : '';
                      return (
                        <li key={item.questionId} className="leading-snug">
                          <span>
                            • <span className="font-medium text-slate-900">{item.label}</span>
                            {val ? ` : ${val}` : ''}{' '}
                            <span className="text-[9.5px] text-slate-500">
                              ({item.checked ? 'Cochée' : 'Non cochée'})
                            </span>
                          </span>
                          {item.note && (
                            <p className="mt-0.5 pl-3 text-[10px] whitespace-pre-wrap text-slate-600">
                              Note : {item.note}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Notes */}
        {model.notesBody && (
          <section className="mt-3.5 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-[10.5px]">
            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {model.notesHeading || 'Observations'}
            </p>
            <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700">
              {model.notesBody}
            </p>
          </section>
        )}

        {/* Delivery slip (bon de livraison papier de secours) */}
        {model.deliverySlipMeta && (
          <section className="mt-4 space-y-3 text-[10px]">
            <div className="rounded-md border border-slate-300 bg-slate-50 px-3.5 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-900">
                {model.deliverySlipMeta.reservesTitle}
              </p>
              <p className="mt-0.5 text-[8.5px] text-slate-500">
                {model.deliverySlipMeta.reservesHint}
              </p>
              <div className="mt-3 space-y-4">
                <div className="border-b border-dashed border-slate-300" />
                <div className="border-b border-dashed border-slate-300" />
                <div className="border-b border-dashed border-slate-300" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="flex flex-col justify-between rounded-md border border-slate-300 bg-white px-3.5 py-2.5">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-900">
                    {model.deliverySlipMeta.stampTitle}
                  </p>
                  <p className="mt-1.5 whitespace-pre-line rounded border border-dashed border-slate-300 bg-slate-50 px-2.5 py-2 text-center font-mono text-[8.5px] leading-relaxed text-slate-600">
                    {model.deliverySlipMeta.stampText}
                  </p>
                </div>
                <div className="mt-2.5">
                  <p className="text-[8.5px] font-bold uppercase tracking-[0.08em] text-slate-700">
                    {model.deliverySlipMeta.offlineCodeTitle}
                  </p>
                  <p className="mt-0.5 text-[8px] text-slate-500">
                    {model.deliverySlipMeta.offlineCodeHint}
                  </p>
                  <div className="mt-1.5 grid grid-cols-6 gap-1.5">
                    {[0, 1, 2, 3, 4, 5].map((n) => (
                      <div
                        key={n}
                        className="h-7 rounded border border-slate-400 bg-white"
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex min-h-[34mm] flex-col justify-between rounded-md border border-slate-300 bg-white px-3.5 py-2.5">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-900">
                    Signature du client
                  </p>
                  <p className="mt-0.5 text-[8.5px] leading-snug text-slate-500">
                    Date, nom lisible et signature précédés de la mention manuscrite « Lu et approuvé »
                  </p>
                </div>
                <div className="space-y-3 pt-4 text-[8.5px] text-slate-500">
                  <p>Date : ____ / ____ / ________</p>
                  <p>Nom : ______________________________</p>
                  <div className="border-b border-slate-300 pt-6" />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Payment instructions & Quote / Contract signature box */}
        {(model.showSignatureBox || model.paymentInstructionsBody) && (
          <section
            className={`mt-3.5 grid gap-5 ${model.showSignatureBox && model.paymentInstructionsBody ? 'grid-cols-[1fr_68mm]' : 'grid-cols-1'}`}
          >
            {model.paymentInstructionsBody && (
              <div className="text-[10px] leading-relaxed text-slate-600">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-900">
                  {model.paymentInstructionsTitle || 'Modalités de règlement'}
                </p>
                <p className="mt-1">{model.paymentInstructionsBody}</p>
              </div>
            )}
            {model.showSignatureBox && (
              <div className="flex min-h-[26mm] flex-col justify-between rounded-md border border-slate-300 bg-white px-3 py-2">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-900">
                    {model.signatureTitle}
                  </p>
                  <p className="mt-0.5 text-[8.5px] leading-snug text-slate-500">
                    {model.signatureHint}
                  </p>
                </div>
                {model.signedContractMeta?.signed ? (
                  <div className="mt-2 rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5">
                    <p className="font-serif text-[12px] italic text-emerald-900">
                      {model.signedContractMeta.signatureText}
                    </p>
                    {model.signedContractMeta.signedAtLabel && (
                      <p className="text-[8px] text-emerald-700">
                        Signé le {model.signedContractMeta.signedAtLabel}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="border-b border-slate-200" />
                )}
              </div>
            )}
          </section>
        )}

        {/* Legal clauses */}
        {model.legalLines.length > 0 && (
          <section className="mt-auto border-t border-slate-200 pt-3 text-[8.5px] leading-relaxed text-slate-500">
            {model.legalLines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </section>
        )}

        {/* Document footer */}
        <footer className="mt-3 flex items-end justify-between border-t border-slate-200 pt-2.5 text-[8.5px] text-slate-500">
          <div>
            <p>{model.footerLeft}</p>
            <p className="mt-0.5">{model.footerCenter}</p>
          </div>
          <p className="font-semibold text-slate-700">Page 1 / 1</p>
        </footer>
      </div>
    </article>
  );
}

interface PrintableSheetProps {
  estimation: Estimation | null;
  invoice?: Invoice | null;
  customer?: Customer | null;
  role: UserRole;
  supplier: Supplier | undefined;
  warehouseAddress?: string;
  invoicePdfConfig?: InvoicePdfConfig | null;
}

export function PrintableSheet({
  estimation,
  invoice,
  customer,
  role,
  supplier,
  warehouseAddress,
  invoicePdfConfig,
}: PrintableSheetProps) {
  const [loadedConfig, setLoadedConfig] = useState<InvoicePdfConfig | null>(
    invoicePdfConfig ?? null,
  );

  useEffect(() => {
    if (invoicePdfConfig) {
      setLoadedConfig(invoicePdfConfig);
      return;
    }
    if (!estimation) return;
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
        if (!cancelled && data?.config) setLoadedConfig(data.config);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [estimation, invoicePdfConfig]);

  if (!estimation) return null;
  const model = buildPdfDocumentModel({
    estimation,
    invoice,
    customer,
    role,
    supplier,
    warehouseAddress,
    invoicePdfConfig: loadedConfig,
  });
  return (
    <div className="print-only hidden bg-white text-slate-900">
      <ExecutivePdfSheet model={model} />
    </div>
  );
}
