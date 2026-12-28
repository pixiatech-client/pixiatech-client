'use client';

import {CheckCircle2, FileText, Printer, Receipt, Send} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {
  INVOICE_TYPE_LABELS,
  type Customer,
  type Estimation,
  type Invoice,
} from '@/lib/estimation-new/types/estimation';
import {formatCurrency, formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {getDisplayPrimaryRef} from '@/lib/estimation-new/shared/orderRules';
import {translateAppLabel} from '@/lib/estimation-new/shared/appI18n';
import type {ClientInvoiceRequest, ClientLocale} from './types';

interface ClientInvoicesTabProps {
  customer: Customer;
  allRecords: Estimation[];
  allInvoices: Array<{estimation: Estimation; invoice: Invoice}>;
  invoiceRequests: ClientInvoiceRequest[];
  locale: ClientLocale;
  onPayInvoice: (estimation: Estimation, requestId: string) => void;
  onPrintInvoice: (estimation: Estimation, invoice: Invoice) => void;
  onSubmitInvoiceRequest: (orderRef: string, note: string) => void;
}

export function ClientInvoicesTab({
  customer,
  allRecords,
  allInvoices,
  invoiceRequests,
  locale,
  onPayInvoice,
  onPrintInvoice,
  onSubmitInvoiceRequest,
}: ClientInvoicesTabProps) {
  const tr3 = (fr: string, en: string, zh: string) =>
    locale === 'zh' ? zh : locale === 'en' ? en : fr;
  const [view, setView] = useState<'list' | 'request'>('list');
  const [orderRef, setOrderRef] = useState(
    () => (allRecords[0] ? getDisplayPrimaryRef(allRecords[0]) : ''),
  );
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setOrderRef(allRecords[0] ? getDisplayPrimaryRef(allRecords[0]) : '');
    setNote('');
    setSubmitted(false);
  }, [customer.id]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!orderRef.trim()) return;
    onSubmitInvoiceRequest(orderRef.trim(), note.trim());
    setNote('');
    setSubmitted(true);
    window.setTimeout(() => setSubmitted(false), 3500);
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300">
            <Receipt className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
              {tr3('Mes Factures', 'My Invoices', '我的发票')}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              {tr3(
                'Documents comptables certifiés conformes TVA 20% · Art. 289 CGI.',
                'Certified accounting documents compliant with French VAT 20%.',
                '符合法国 20% 增值税规范的认证会计凭证。',
              )}
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-full border border-[var(--line)] bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]">
          <button
            type="button"
            onClick={() => setView('list')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
              view === 'list'
                ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${view === 'list' ? 'bg-amber-500' : 'bg-transparent'}`}
            />
            {tr3('Toutes mes factures', 'All invoices', '全部发票')}
          </button>
          <button
            type="button"
            onClick={() => setView('request')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
              view === 'request'
                ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${view === 'request' ? 'bg-amber-500' : 'bg-transparent'}`}
            />
            {tr3('Demander une facture', 'Request invoice', '申请开票')}
          </button>
        </div>
      </section>

      {view === 'list' ? (
        <section className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
          {allInvoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line-strong)] px-4 py-12 text-center">
              <FileText className="h-8 w-8 text-[var(--muted)] opacity-60" />
              <p className="mt-3 text-sm font-medium text-[var(--ink)]">
                {tr3(
                  'Aucune facture émise pour le moment',
                  'No invoices issued yet',
                  '暂未开具任何发票',
                )}
              </p>
              <p className="mt-1 max-w-sm text-xs text-[var(--muted)]">
                {tr3(
                  'Vos factures d’acompte, de solde et avoirs certifiés apparaîtront ici dès validation.',
                  'Your deposit, balance, and credit invoices will appear here once issued.',
                  '确认后，您的定金发票、尾款发票及红字发票将显示于此处。',
                )}
              </p>
            </div>
          ) : (
            allInvoices.map(({estimation, invoice}) => {
              const matchingReq = (estimation.paymentRequests ?? []).find(
                (r) => r.invoiceId === invoice.id && r.status === 'en_attente',
              );
              return (
                <div
                  key={invoice.id}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.015] px-4 py-3.5 text-xs transition hover:border-[var(--line-strong)] dark:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <FileText className="h-3.5 w-3.5 text-amber-500" />
                      <span className="font-mono font-semibold text-[var(--ink)]">
                        {invoice.number}
                      </span>
                      <span className="text-[var(--ink-soft)]">
                        {translateAppLabel(INVOICE_TYPE_LABELS[invoice.type], locale)}
                      </span>
                      <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                        {estimation.mode === 'vente'
                          ? tr3('Vente', 'Sale', '销售')
                          : tr3('Location', 'Rental', '租赁')}
                      </span>
                      <span
                        className={
                          invoice.status === 'payee'
                            ? 'font-medium text-emerald-700 dark:text-[#4fdc9f]'
                            : invoice.status === 'emise'
                              ? 'font-medium text-amber-700 dark:text-[#f3ad66]'
                              : 'text-[var(--muted)]'
                        }
                      >
                        ·{' '}
                        {invoice.status === 'payee'
                          ? tr3('Payée', 'Paid', '已支付')
                          : invoice.status === 'emise'
                            ? tr3('À régler', 'Due', '待支付')
                            : tr3('Clôturée', 'Closed', '已关闭')}
                      </span>
                    </div>
                    <p className="mt-0.5 pl-5 text-[11px] text-[var(--muted)]">
                      {getDisplayPrimaryRef(estimation)} · {tr3('émise le', 'issued on', '开具于')}{' '}
                      {formatDateTime(invoice.issuedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">
                      {invoice.type === 'avoir'
                        ? `−${formatCurrency(Math.abs(invoice.amountTTC))}`
                        : formatCurrency(invoice.amountTTC)}
                    </span>
                    {matchingReq && customer.accessStatus !== 'disabled' && (
                      <button
                        type="button"
                        onClick={() => onPayInvoice(estimation, matchingReq.id)}
                        className="rounded-full bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400"
                      >
                        {tr3('Payer', 'Pay', '支付')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrintInvoice(estimation, invoice)}
                      className="obs-btn rounded-full px-3 py-1.5 text-[11px] font-medium"
                    >
                      <Printer className="h-3 w-3" />
                      PDF
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 lg:col-span-7"
          >
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              {tr3(
                'Demander un duplicata ou une facture acquittée',
                'Request an invoice copy',
                '申请发票副本或已付款凭证',
              )}
            </h3>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--muted)]">
                {tr3(
                  'Référence de commande / estimation',
                  'Order / quote reference',
                  '订单 / 报价单编号',
                )}
              </label>
              {allRecords.length > 0 ? (
                <select
                  value={orderRef}
                  onChange={(e) => setOrderRef(e.target.value)}
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  {allRecords.map((est) => {
                    const ref = getDisplayPrimaryRef(est);
                    return (
                      <option key={est.id} value={ref}>
                        {ref} ·{' '}
                        {est.mode === 'vente'
                          ? tr3('Vente', 'Sale', '销售')
                          : tr3('Location', 'Rental', '租赁')}
                      </option>
                    );
                  })}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={orderRef}
                  onChange={(e) => setOrderRef(e.target.value)}
                  placeholder="Ex. CMD-2026-0154"
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                />
              )}
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[var(--muted)]">
                {tr3(
                  'Précisions pour le service comptable',
                  'Accounting notes',
                  '财务备注说明',
                )}
              </label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr3(
                  'Ex. Mention de bon de commande interne, facture acquittée, etc.',
                  'Optional purchase order note or billing instructions…',
                  '可选：内部采购单号、付款凭证要求等…',
                )}
                className="obs-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            {submitted && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {tr3(
                  'Votre demande de facture a bien été enregistrée.',
                  'Your invoice request has been saved.',
                  '您的开票申请已保存。',
                )}
              </div>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <Send className="h-3.5 w-3.5" />
              {tr3('Envoyer la demande', 'Send request', '提交申请')}
            </button>
          </form>

          <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              {tr3('Demandes récentes', 'Recent requests', '最近申请')}
            </h3>
            {invoiceRequests.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--line-strong)] px-3 py-6 text-center text-xs text-[var(--muted)]">
                {tr3('Aucune demande envoyée.', 'No requests submitted.', '暂无申请记录。')}
              </p>
            ) : (
              invoiceRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3 text-xs dark:bg-white/[0.025]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[var(--ink)]">{req.orderRef}</span>
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      {req.status === 'traitee'
                        ? tr3('Traitée', 'Processed', '已处理')
                        : tr3('Envoyée', 'Sent', '已提交')}
                    </span>
                  </div>
                  {req.note && <p className="mt-1 text-[11px] text-[var(--ink-soft)]">{req.note}</p>}
                  <p className="mt-1 text-[10.5px] text-[var(--muted)]">
                    {formatDateTime(req.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
