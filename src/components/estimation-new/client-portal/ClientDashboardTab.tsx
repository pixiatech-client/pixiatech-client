'use client';

import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FileText,
  Mail,
  Package,
  Phone,
  Printer,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import {
  INVOICE_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TEXT_CLASSES,
  type Customer,
  type Estimation,
  type Invoice,
  type ProductLine,
} from '@/lib/estimation-new/types/estimation';
import {formatCurrency, formatDateShort} from '@/lib/estimation-new/utils/calculations';
import {computePaymentSummary} from '@/lib/estimation-new/utils/commerce';
import {getDisplayPrimaryRef, shouldShowOrderNumber} from '@/lib/estimation-new/shared/orderRules';
import {translateAppLabel} from '@/lib/estimation-new/shared/appI18n';
import {
  formatTimeGreeting,
  getFirstName,
  type ClientDispute,
  type ClientLocale,
  type ClientPortalSection,
} from './types';

interface ClientDashboardTabProps {
  customer: Customer;
  allRecords: Estimation[];
  allInvoices: Array<{estimation: Estimation; invoice: Invoice}>;
  disputes: ClientDispute[];
  locale: ClientLocale;
  onNavigate: (section: ClientPortalSection) => void;
  onOpenDisputeModal: (estimation?: Estimation) => void;
  onOpenBoutique: () => void;
  onOpenProductSpecs: (line: ProductLine, estimation: Estimation) => void;
  onPrintEstimate: (estimation: Estimation) => void;
  onPrintInvoice: (estimation: Estimation, invoice: Invoice) => void;
  onVerifyEmail?: () => void;
}

export function ClientDashboardTab({
  customer,
  allRecords,
  allInvoices,
  disputes,
  locale,
  onNavigate,
  onOpenDisputeModal,
  onOpenBoutique,
  onOpenProductSpecs,
  onPrintEstimate,
  onPrintInvoice,
  onVerifyEmail,
}: ClientDashboardTabProps) {
  const tr3 = (fr: string, en: string, zh: string) =>
    locale === 'zh' ? zh : locale === 'en' ? en : fr;
  const firstName = getFirstName(customer.name, customer.company);
  const greeting = formatTimeGreeting(locale);
  const initials = (customer.name || customer.company || 'C')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  const isConfirmedOrder = (e: Estimation) =>
    shouldShowOrderNumber(e.status) && Boolean(e.orderNumber);
  const confirmedOrders = allRecords.filter(isConfirmedOrder);
  const pendingQuotes = allRecords.filter((e) => !isConfirmedOrder(e));

  const deliveredCount = confirmedOrders.filter(
    (e) => e.status === 'livre' || e.status === 'reception_confirmee' || e.status === 'archive',
  ).length;
  const inTransitCount = confirmedOrders.filter(
    (e) => e.status === 'fournisseur' || e.status === 'en_livraison' || e.status === 'livraison_client',
  ).length;
  const totalSpentTTC = allRecords.reduce((sum, est) => {
    const pay = computePaymentSummary(est);
    return sum + pay.netPaidTTC;
  }, 0);
  const resolvedDisputes = disputes.filter((d) => d.status === 'resolu').length;
  const openDisputes = disputes.filter((d) => d.status !== 'resolu').length;

  const recentOrders = [...confirmedOrders, ...pendingQuotes].slice(0, 4);
  const recentInvoices = allInvoices.slice(0, 3);

  return (
    <div className="space-y-4">
      {/* Greeting Banner */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-amber-500/35 bg-amber-500/12 text-xl font-bold text-amber-600 dark:text-amber-300">
            {customer.avatarUrl ? (
              <img
                src={customer.avatarUrl}
                alt={customer.name}
                className="h-full w-full object-cover"
              />
            ) : (
              initials
            )}
            <span
              aria-hidden="true"
              className={`absolute bottom-1 right-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--card-top)] ${
                customer.accessStatus === 'disabled' ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-[var(--ink)] sm:text-2xl">
                {greeting}, {firstName}
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {tr3('En ligne', 'Online', '在线')}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {tr3(
                'Gérez vos commandes LED, vos estimations, vos factures certifiées et vos réclamations.',
                'Manage your LED orders, quotes, certified invoices, and support claims.',
                '管理您的 LED 订单、报价单、认证发票及售后申诉。',
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!customer.emailVerified && onVerifyEmail && (
            <button
              type="button"
              onClick={onVerifyEmail}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {tr3('Vérifier e-mail', 'Verify e-mail', '验证邮箱')}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenBoutique}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {tr3('Boutique', 'Store', '商城')}
          </button>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('mes_commandes')}
          className="group flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4 text-left transition hover:border-amber-500/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Commandes', 'Orders', '订单')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-300">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {confirmedOrders.length}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {deliveredCount} {tr3('livrée(s)', 'delivered', '已送达')} · {inTransitCount}{' '}
            {tr3('en transit', 'in transit', '运输中')}
            {pendingQuotes.length > 0
              ? ` · ${pendingQuotes.length} ${tr3('estimation(s)', 'quote(s)', '份报价')}`
              : ''}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="group flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4 text-left transition hover:border-sky-500/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Factures', 'Invoices', '发票')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-300">
              <Receipt className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {allInvoices.length}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {tr3('Conformes TVA 20% · Art. 289 CGI', 'VAT 20% compliant', '符合 20% 增值税规范')}
          </p>
        </button>

        <div className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Total dépensé', 'Total spent', '累计消费')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300">
              <CreditCard className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {formatCurrency(totalSpentTTC)}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {tr3('Montants encaissés nets TTC', 'Net paid incl. VAT', '含税实付净额')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('litiges')}
          className="group flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4 text-left transition hover:border-rose-500/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Litiges', 'Disputes', '争议')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {disputes.length}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {resolvedDisputes} {tr3('résolu(s)', 'resolved', '已解决')} · {openDisputes}{' '}
            {tr3('ouvert(s)', 'open', '处理中')}
          </p>
        </button>
      </section>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left column */}
        <div className="space-y-4 lg:col-span-7">
          {/* Commandes Récentes */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                {confirmedOrders.length > 0
                  ? tr3('Commandes & Estimations', 'Orders & Quotes', '订单与报价单')
                  : tr3('Estimations en attente', 'Pending Quotes', '待处理报价单')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('mes_commandes')}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-amber-600 transition hover:text-amber-500 dark:text-amber-300"
              >
                {tr3('Voir tout', 'View all', '查看全部')}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentOrders.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line-strong)] px-4 py-10 text-center">
                <Package className="h-7 w-7 text-[var(--muted)] opacity-60" />
                <p className="mt-2.5 text-sm font-medium text-[var(--ink)]">
                  {tr3('Aucune commande pour le moment', 'No orders yet', '暂无订单')}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {tr3(
                    'Vos estimations et commandes LED apparaîtront ici.',
                    'Your LED quotes and orders will appear here.',
                    '您的 LED 报价单与订单将显示于此处。',
                  )}
                </p>
                <button
                  type="button"
                  onClick={onOpenBoutique}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  {tr3('Découvrir la boutique', 'Explore store', '浏览商城')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentOrders.map((est) => {
                  const summary = computePaymentSummary(est);
                  const firstLine = est.products[0];
                  return (
                    <div
                      key={est.id}
                      className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.015] p-3.5 transition hover:border-[var(--line-strong)] dark:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--ink)]">
                            {getDisplayPrimaryRef(est)}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              isConfirmedOrder(est)
                                ? 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isConfirmedOrder(est)
                              ? tr3('Commande', 'Order', '订单')
                              : tr3('Estimation', 'Quote', '报价单')}
                          </span>
                          <span className="rounded-full border border-[var(--line)] bg-slate-900/[0.03] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-soft)] dark:bg-white/[0.05]">
                            {est.mode === 'vente'
                              ? tr3('Vente', 'Sale', '销售')
                              : tr3('Location', 'Rental', '租赁')}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${PAYMENT_STATUS_TEXT_CLASSES[summary.derivedStatus]}`}
                          >
                            {translateAppLabel(PAYMENT_STATUS_LABELS[summary.derivedStatus], locale)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11.5px] text-[var(--muted)]">
                          {est.products.map((p) => `${p.quantity} × ${p.name}`).join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                          {formatCurrency(summary.totalTTC)}
                        </span>
                        {firstLine && (
                          <button
                            type="button"
                            onClick={() => onOpenProductSpecs(firstLine, est)}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[10.5px] font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
                          >
                            <Sparkles className="h-3 w-3" />
                            {tr3('Détails', 'Specs', '详情')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onPrintEstimate(est)}
                          title={tr3('Récapitulatif PDF', 'Summary PDF', 'PDF 汇总')}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Factures Certifiées */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                {tr3('Factures Certifiées', 'Certified Invoices', '认证发票')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-amber-600 transition hover:text-amber-500 dark:text-amber-300"
              >
                {tr3('Voir tout', 'View all', '查看全部')}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentInvoices.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--line-strong)] px-4 py-7 text-center text-xs text-[var(--muted)]">
                {tr3(
                  'Aucune facture émise pour le moment.',
                  'No certified invoices issued yet.',
                  '暂未开具认证发票。',
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {recentInvoices.map(({estimation, invoice}) => (
                  <div
                    key={invoice.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.015] px-3.5 py-2.5 text-xs dark:bg-white/[0.02]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText className="h-3.5 w-3.5 text-sky-500" />
                        <span className="font-mono font-semibold text-[var(--ink)]">
                          {invoice.number}
                        </span>
                        <span className="text-[11px] text-[var(--muted)]">
                          · {translateAppLabel(INVOICE_TYPE_LABELS[invoice.type], locale)}
                        </span>
                      </div>
                      <p className="mt-0.5 pl-5 text-[10.5px] text-[var(--muted)]">
                        {getDisplayPrimaryRef(estimation)} · {formatDateShort(invoice.issuedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                        {invoice.type === 'avoir'
                          ? `−${formatCurrency(Math.abs(invoice.amountTTC))}`
                          : formatCurrency(invoice.amountTTC)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(estimation, invoice)}
                        className="obs-btn rounded-full px-2.5 py-1 text-[10.5px] font-medium"
                      >
                        <Printer className="h-3 w-3" />
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right column */}
        <div className="space-y-4 lg:col-span-5">
          {/* Identité & Conformité */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                {tr3('Identité & Conformité', 'Identity & Compliance', '身份与合规')}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                {tr3('Certifié INSEE', 'INSEE Verified', 'INSEE 认证')}
              </span>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                  <User className="h-3.5 w-3.5" />
                  {tr3('Nom', 'Name', '姓名')}
                </dt>
                <dd className="truncate font-medium text-[var(--ink)]">{customer.name}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                  <Mail className="h-3.5 w-3.5" />
                  {tr3('E-mail', 'E-mail', '邮箱')}
                </dt>
                <dd className="truncate font-medium text-[var(--ink)]">{customer.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                  <Phone className="h-3.5 w-3.5" />
                  {tr3('Téléphone', 'Phone', '电话')}
                </dt>
                <dd className="font-mono font-medium text-[var(--ink)]">
                  {customer.phone || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                  <Building2 className="h-3.5 w-3.5" />
                  {tr3('Entreprise', 'Company', '公司')}
                </dt>
                <dd className="truncate font-medium text-[var(--ink)]">
                  {customer.company || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] pt-2.5">
                <dt className="text-[var(--muted)]">SIRET</dt>
                <dd className="font-mono font-semibold text-[var(--ink)]">
                  {customer.siret || tr3('Non renseigné', 'Not provided', '未填写')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">{tr3('TVA Intra.', 'VAT No.', '增值税号')}</dt>
                <dd className="font-mono font-medium text-[var(--ink)]">
                  {customer.vatNumber || '—'}
                </dd>
              </div>
            </dl>

            {!customer.emailVerified ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {tr3(
                    'Votre adresse e-mail n’est pas encore confirmée. Vérifiez-la pour sécuriser vos factures.',
                    'Your e-mail address is not verified yet.',
                    '您的邮箱尚未验证，请尽快验证以保障发票安全。',
                  )}
                </span>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {tr3(
                  'E-mail et identité fiscale vérifiés',
                  'E-mail & tax identity verified',
                  '邮箱与税务身份已验证',
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('parametres')}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-slate-900/[0.03] px-3.5 py-2 text-xs font-medium text-[var(--ink)] transition hover:border-amber-500/45 hover:bg-amber-500/10 dark:bg-white/[0.04]"
            >
              {tr3('Gérer les paramètres', 'Manage settings', '管理设置')}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </section>

          {/* Actions Rapides */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
            <h3 className="mb-3 text-sm font-semibold text-[var(--ink)]">
              {tr3('Actions Rapides', 'Quick Actions', '快捷操作')}
            </h3>
            <div className="space-y-2">
              <button
                type="button"
                onClick={onOpenBoutique}
                className="flex w-full items-center justify-between rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] transition hover:border-amber-500/45 hover:bg-amber-500/[0.07] dark:bg-white/[0.025]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <ShoppingBag className="h-4 w-4 text-amber-500" />
                  {tr3('Boutique PIXIATECH', 'PIXIATECH Store', 'PIXIATECH 商城')}
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[var(--muted)]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="flex w-full items-center justify-between rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] transition hover:border-sky-500/45 hover:bg-sky-500/[0.07] dark:bg-white/[0.025]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Receipt className="h-4 w-4 text-sky-500" />
                  {tr3('Mes factures', 'My invoices', '我的发票')}
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)]" />
              </button>
              <button
                type="button"
                onClick={() => onOpenDisputeModal()}
                className="flex w-full items-center justify-between rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] transition hover:border-rose-500/45 hover:bg-rose-500/[0.07] dark:bg-white/[0.025]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-rose-500" />
                  {tr3('Ouvrir un litige', 'Open a dispute', '发起争议')}
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)]" />
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Subtle compliance footer */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 text-[10.5px] text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          TLS 1.3 · Art. 289 CGI · INSEE / SIRENE
        </span>
        <span>PixiaTech · {tr3('Espace Membre B2B', 'B2B Member Portal', 'B2B 会员门户')}</span>
      </footer>
    </div>
  );
}
