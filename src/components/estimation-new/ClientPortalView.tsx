'use client';

import {
  AlertTriangle,
  Bell,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  MapPin,
  Package,
  PenTool,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
} from 'lucide-react';
import gsap from 'gsap';
import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TEXT_CLASSES,
  type AppNotification,
  type Customer,
  type Estimation,
  type Invoice,
  type PaymentProofAttachment,
  type ProductLine,
  type RentalPeriod,
} from '@/lib/estimation-new/types/estimation';
import {
  computeExtensionPricing,
  computeHoldCountdown,
  computeRetractionCountdown,
  getCarrierTrackingUrl,
} from '@/lib/estimation-new/shared/logistics';
import {
  computeTotals,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  makeId,
} from '@/lib/estimation-new/utils/calculations';
import {computePaymentSummary} from '@/lib/estimation-new/utils/commerce';
import {getEffectiveCatalog} from '@/lib/estimation-new/utils/catalogOverrides';
import {
  formatDateLongFr,
  formatValidityCountdown,
  getCommittedClientDate,
} from '@/lib/estimation-new/utils/leadTime';
import {checkRentalAvailability} from '@/lib/estimation-new/utils/workflowApi';
import {
  getDisplayPrimaryRef,
  getDisplaySecondaryEstRef,
  shouldShowOrderNumber,
} from '@/lib/estimation-new/shared/orderRules';
import {AnimatedProofUpload} from './AnimatedProofUpload';
import {ClientSpaceModal, type BoutiqueClientSession} from './ClientSpaceModal';
import {Modal} from './Modal';
import {ProductTechSpecsModal} from './ProductTechSpecsModal';
import {RentalContractModal, invalidateRentalContractCache} from './RentalContractModal';
import {UserAvatar} from './UserAvatar';
import SignaturePad from '@/components/SignaturePad';
import {getActiveSessionToken} from '@/lib/estimation-new/utils/permissionsApi';
import {ClientDashboardTab} from './client-portal/ClientDashboardTab';
import {ClientDeliveryCodePanel} from './client-portal/ClientDeliveryCodePanel';
import {ClientDisputesTab, OpenDisputeModal} from './client-portal/ClientDisputesTab';
import {ClientInvoicesTab} from './client-portal/ClientInvoicesTab';
import {ClientSettingsTab} from './client-portal/ClientSettingsTab';
import {
  getFirstName,
  loadCustomerDisputes,
  loadCustomerInvoiceRequests,
  saveCustomerDisputes,
  saveCustomerInvoiceRequests,
  type ClientDispute,
  type ClientInvoiceRequest,
  type ClientLocale,
  type ClientPortalSection,
} from './client-portal/types';

interface ClientPortalViewProps {
  customer: Customer;
  estimations: Estimation[];
  notifications?: AppNotification[];
  onDeclarePaid: (
    estimationId: string,
    requestId?: string,
    note?: string,
    proof?: PaymentProofAttachment,
  ) => void | Promise<void>;
  onConfirmReceipt: (estimationId: string, note: string) => void;
  onPrintEstimate: (estimation: Estimation) => void;
  onPrintInvoice: (estimation: Estimation, invoice: Invoice) => void;
  onReorder?: (estimation: Estimation, options?: {rentalPeriod?: RentalPeriod}) => void;
  onOpenDispute?: (estimation: Estimation) => void;
  onUpdateCustomer?: (customerId: string, patch: Partial<Pick<Customer, 'phone' | 'avatarUrl'>>) => void;
  onOrderUpdated?: (updatedOrder: Estimation) => void;
  onRentalExtensionAction?: (input: {
    orderId: string;
    action: 'request' | 'mark_paid';
    extensionId?: string;
    requestedEndDate?: string;
    requestedEndTime?: string;
    extraDays?: number;
    extraAmountHT?: number;
    extraAmountTTC?: number;
  }) => Promise<void>;
  onClientRefundAction?: (
    estimationId: string,
    action: 'request' | 'report_missing',
    note?: string,
  ) => void;
  onNotifyToast?: (message: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
  onMarkNotificationsRead?: () => void;
  requestedTab?: {tab: ClientPortalSection; nonce: number} | null;
  appLang?: ClientLocale;
}

type OrdersFilter = 'all' | 'estimations' | 'en_cours' | 'livrees';
type NavGroupId = 'dashboard' | 'orders' | 'invoices' | 'disputes' | 'settings';
type ProvisionalTabId = 'estimations' | 'commandes' | 'mes_commandes' | 'documents';

function sectionToNavGroup(section: ClientPortalSection): NavGroupId {
  if (section === 'dashboard') return 'dashboard';
  if (section === 'documents') return 'invoices';
  if (section === 'litiges') return 'disputes';
  if (section === 'parametres') return 'settings';
  return 'orders';
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface ReorderPriceLine {
  id: string;
  name: string;
  reference: string;
  quantity: number;
  oldSalePriceHT: number;
  newSalePriceHT: number;
  diff: number;
  diffPercent: number;
  status: 'up' | 'down' | 'same';
}

function computeReorderPriceComparison(est: Estimation) {
  const catalog = getEffectiveCatalog();
  const lines: ReorderPriceLine[] = est.products.map((p) => {
    const match = catalog.find((c) => c.reference === p.reference);
    const oldSalePriceHT = p.salePriceHT;
    const newSalePriceHT = match ? match.salePriceHT : p.salePriceHT;
    const diff = newSalePriceHT - oldSalePriceHT;
    const diffPercent = oldSalePriceHT > 0 ? (diff / oldSalePriceHT) * 100 : 0;
    const status: 'up' | 'down' | 'same' =
      diff > 0.005 ? 'up' : diff < -0.005 ? 'down' : 'same';
    return {
      id: p.id,
      name: p.name,
      reference: p.reference,
      quantity: p.quantity,
      oldSalePriceHT,
      newSalePriceHT,
      diff,
      diffPercent,
      status,
    };
  });
  const updatedProducts = est.products.map((p) => {
    const match = catalog.find((c) => c.reference === p.reference);
    return {
      ...p,
      salePriceHT: match ? match.salePriceHT : p.salePriceHT,
      purchasePriceHT: match ? match.purchasePriceHT : p.purchasePriceHT,
      discountPercent: 0,
    };
  });
  const oldTotals = computeTotals(est);
  const newTotals = computeTotals({...est, products: updatedProducts});
  const hasPriceChanges = lines.some((l) => l.status !== 'same');
  return {lines, oldTotals, newTotals, hasPriceChanges};
}

export function ClientPortalView({
  customer,
  estimations,
  notifications = [],
  onDeclarePaid,
  onConfirmReceipt,
  onPrintEstimate,
  onPrintInvoice,
  onReorder,
  onOpenDispute,
  onUpdateCustomer,
  onOrderUpdated,
  onRentalExtensionAction,
  onClientRefundAction,
  onNotifyToast,
  onMarkNotificationsRead,
  requestedTab,
  appLang,
}: ClientPortalViewProps) {
  const isActiveAccount = customer.accessStatus === 'active';
  const [section, setSection] = useState<ClientPortalSection>('dashboard');
  const [provisionalTab, setProvisionalTab] = useState<ProvisionalTabId>('estimations');
  const [ordersFilter, setOrdersFilter] = useState<OrdersFilter>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [portalMode, setPortalMode] = useState<'vente' | 'location'>('vente');
  const [locale, setLocale] = useState<ClientLocale>(appLang ?? 'fr');
  useEffect(() => {
    if (appLang && appLang !== locale) {
      setLocale(appLang);
    }
  }, [appLang, locale]);
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const prevAccessStatusRef = useRef(customer.accessStatus);

  // Header session / menu state
  const [sessionLoggedOut, setSessionLoggedOut] = useState(false);
  const [serverSession, setServerSession] = useState<BoutiqueClientSession | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const bellRef = useRef<HTMLDivElement | null>(null);

  // Disputes & invoice requests persisted per customer
  const [disputes, setDisputes] = useState<ClientDispute[]>(() =>
    loadCustomerDisputes(customer.id),
  );
  const [invoiceRequests, setInvoiceRequests] = useState<ClientInvoiceRequest[]>(() =>
    loadCustomerInvoiceRequests(customer.id),
  );
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeTargetEst, setDisputeTargetEst] = useState<Estimation | null>(null);

  // Product technical sheet modal
  const [specModalTarget, setSpecModalTarget] = useState<{
    line: ProductLine;
    estimation: Estimation;
  } | null>(null);

  // Rental contract preview & re-signature modals
  const [contractModalTarget, setContractModalTarget] = useState<{
    estimation: Estimation;
    autoDownload: boolean;
  } | null>(null);
  const [resignModalTarget, setResignModalTarget] = useState<Estimation | null>(null);
  const [resignSignatureDataUrl, setResignSignatureDataUrl] = useState<string | null>(null);
  const [resignBusy, setResignBusy] = useState(false);

  const renderRentalContractButtons = (est: Estimation) => {
    if (est.mode !== 'location') return null;
    const isSigned = Boolean(
      est.contractSigned || est.rentalContract?.signedAt || est.rentalContract?.signatureDataUrl,
    );
    const needsSign = Boolean(est.contractResignRequested) || !isSigned;
    return (
      <>
        {isSigned && (
          <button
            type="button"
            onClick={() => setContractModalTarget({estimation: est, autoDownload: false})}
            className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
          >
            <FileText className="h-3.5 w-3.5" />
            Contrat de location
          </button>
        )}
        {needsSign && customer.accessStatus !== 'disabled' && (
          <button
            type="button"
            onClick={() => {
              setResignSignatureDataUrl(null);
              setResignModalTarget(est);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:text-amber-300"
          >
            <PenTool className="h-3.5 w-3.5" />
            {est.contractResignRequested ? 'Re-signer le contrat' : 'Signer le contrat'}
          </button>
        )}
      </>
    );
  };

  // Existing payment / receipt / rental extension modals
  const [checkoutTarget, setCheckoutTarget] = useState<{
    estimation: Estimation;
    requestId?: string;
    invoiceNumber?: string;
    amountTTC: number;
    label: string;
  } | null>(null);
  const [declaredNote, setDeclaredNote] = useState('');
  const [declaredProof, setDeclaredProof] = useState<PaymentProofAttachment | null>(null);
  const [proofUploading, setProofUploading] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<Estimation | null>(null);
  const [confirmNote, setConfirmNote] = useState('Colis reçu en bon état et conforme.');
  const [extendTarget, setExtendTarget] = useState<Estimation | null>(null);
  const [extendDate, setExtendDate] = useState('');
  const [extendTime, setExtendTime] = useState('18:00');
  const [extendAvailError, setExtendAvailError] = useState<string | null>(null);
  const [extendBusy, setExtendBusy] = useState(false);

  // Re-rent / Reorder modal with dates & live catalog price verification
  const [reorderTarget, setReorderTarget] = useState<Estimation | null>(null);
  const [reorderStartDate, setReorderStartDate] = useState('');
  const [reorderStartTime, setReorderStartTime] = useState('09:00');
  const [reorderEndDate, setReorderEndDate] = useState('');
  const [reorderEndTime, setReorderEndTime] = useState('18:00');
  const [reorderLocation, setReorderLocation] = useState('');

  const openReorderModal = (est: Estimation) => {
    if (!onReorder) return;
    if (est.mode === 'location') {
      let durationDays = 1;
      if (est.rentalPeriod?.startDate && est.rentalPeriod?.endDate) {
        const s = new Date(`${est.rentalPeriod.startDate}T00:00:00`).getTime();
        const e = new Date(`${est.rentalPeriod.endDate}T00:00:00`).getTime();
        if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
          durationDays = Math.max(1, Math.round((e - s) / 86_400_000));
        }
      }
      const tomorrow = new Date();
      tomorrow.setHours(0, 0, 0, 0);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const endDefault = new Date(tomorrow);
      endDefault.setDate(endDefault.getDate() + durationDays);
      setReorderStartDate(toLocalYmd(tomorrow));
      setReorderStartTime(est.rentalPeriod?.startTime || '09:00');
      setReorderEndDate(toLocalYmd(endDefault));
      setReorderEndTime(est.rentalPeriod?.endTime || '18:00');
      setReorderLocation(est.rentalPeriod?.eventLocation || est.client?.address || '');
      setReorderTarget(est);
      return;
    }
    const cmp = computeReorderPriceComparison(est);
    if (cmp.hasPriceChanges) {
      setReorderTarget(est);
      return;
    }
    onReorder(est);
  };

  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelMountedRef = useRef(false);

  // Reload per-customer disputes & invoice requests when switching demo customer
  useEffect(() => {
    setDisputes(loadCustomerDisputes(customer.id));
    setInvoiceRequests(loadCustomerInvoiceRequests(customer.id));
    setSessionLoggedOut(false);
    setOrderSearch('');
  }, [customer.id]);

  // Automatically switch UI view when account transitions from provisional -> active
  useEffect(() => {
    const prev = prevAccessStatusRef.current;
    prevAccessStatusRef.current = customer.accessStatus;
    if (prev !== 'active' && customer.accessStatus === 'active') {
      setTabDirection(1);
      setSection('dashboard');
    } else if (customer.accessStatus !== 'active') {
      setProvisionalTab('estimations');
    }
  }, [customer.accessStatus, customer.id]);

  // Check real server cookie session status on mount
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/boutique/session-status', {credentials: 'same-origin'})
      .then((res) => res.json())
      .then((data: {loggedIn?: boolean} & Partial<BoutiqueClientSession>) => {
        if (cancelled) return;
        if (data?.loggedIn && data.customerId && data.email) {
          setServerSession(data as BoutiqueClientSession);
          setSessionLoggedOut(false);
        } else {
          setServerSession(null);
        }
      })
      .catch(() => {
        if (!cancelled) setServerSession(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close dropdown menus on outside click / Escape
  useEffect(() => {
    if (!profileMenuOpen && !bellOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen, bellOpen]);

  // Sync external navigation requests from main app header dropdown
  useEffect(() => {
    if (!requestedTab) return;
    const target = requestedTab.tab;
    setTabDirection(1);
    setSection(target);
    if (
      target === 'estimations' ||
      target === 'commandes' ||
      target === 'mes_commandes' ||
      target === 'documents'
    ) {
      setProvisionalTab(target);
    }
    if (target === 'estimations') setOrdersFilter('estimations');
    else if (target === 'commandes') setOrdersFilter('en_cours');
    else if (target === 'mes_commandes') setOrdersFilter('all');
  }, [requestedTab]);

  // Strictly scope records to this customer only
  const allCustomerRecords = useMemo(
    () =>
      estimations
        .filter((e) => e.customerId === customer.id && e.status !== 'corbeille')
        .sort((a, b) => {
          const diff = (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
          if (diff !== 0) return diff;
          return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
        }),
    [estimations, customer.id],
  );

  const clientNotifications = useMemo(
    () =>
      notifications
        .filter((n) => n.targetRoles.includes('client') || n.targetCustomerId === customer.id)
        .slice(0, 8),
    [notifications, customer.id],
  );
  const unreadNotifCount = clientNotifications.filter((n) => !n.read).length;

  const venteCount = useMemo(
    () => allCustomerRecords.filter((e) => e.mode === 'vente').length,
    [allCustomerRecords],
  );
  const locationCount = useMemo(
    () => allCustomerRecords.filter((e) => e.mode === 'location').length,
    [allCustomerRecords],
  );

  // Auto-select Location if customer only has rental records
  useEffect(() => {
    if (portalMode === 'vente' && venteCount === 0 && locationCount > 0) {
      setPortalMode('location');
    } else if (portalMode === 'location' && locationCount === 0 && venteCount > 0) {
      setPortalMode('vente');
    }
  }, [customer.id, portalMode, venteCount, locationCount]);

  // All invoices across both modes for Dashboard & Mes factures
  const allInvoices = useMemo(() => {
    const rows: Array<{estimation: Estimation; invoice: Invoice}> = [];
    for (const est of allCustomerRecords) {
      for (const inv of est.invoices ?? []) {
        rows.push({estimation: est, invoice: inv});
      }
    }
    rows.sort(
      (a, b) => new Date(b.invoice.issuedAt).getTime() - new Date(a.invoice.issuedAt).getTime(),
    );
    return rows;
  }, [allCustomerRecords]);

  // Invoices scoped to active mode for the provisional 4-tab view
  const modeInvoices = useMemo(
    () => allInvoices.filter((row) => row.estimation.mode === portalMode),
    [allInvoices, portalMode],
  );

  // Mode-scoped records for Mes commandes view
  const modeRecords = useMemo(
    () => allCustomerRecords.filter((e) => e.mode === portalMode),
    [allCustomerRecords, portalMode],
  );

  const searchNeedle = orderSearch.trim().toLowerCase();
  const matchesSearch = (est: Estimation) => {
    if (!searchNeedle) return true;
    const refs = `${est.number} ${est.orderNumber || ''} ${est.products
      .map((p) => `${p.name} ${p.reference}`)
      .join(' ')}`.toLowerCase();
    return refs.includes(searchNeedle);
  };

  const orders = useMemo(
    () =>
      modeRecords.filter(
        (e) =>
          shouldShowOrderNumber(e.status) &&
          Boolean(e.orderNumber) &&
          e.status !== 'archive' &&
          e.status !== 'termine' &&
          matchesSearch(e),
      ),
    [modeRecords, searchNeedle],
  );

  const archivedOrders = useMemo(
    () =>
      modeRecords.filter(
        (e) => (e.status === 'archive' || e.status === 'termine') && matchesSearch(e),
      ),
    [modeRecords, searchNeedle],
  );

  const quotes = useMemo(
    () =>
      modeRecords.filter(
        (e) =>
          (!shouldShowOrderNumber(e.status) || !e.orderNumber) &&
          e.status !== 'archive' &&
          e.status !== 'termine' &&
          matchesSearch(e),
      ),
    [modeRecords, searchNeedle],
  );

  const activeNavGroup = sectionToNavGroup(section);

  // Subtle transition animation when switching top sections
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!panelMountedRef.current) {
      panelMountedRef.current = true;
      return;
    }
    gsap.fromTo(
      el,
      {opacity: 0.35, x: tabDirection * 14},
      {
        opacity: 1,
        x: 0,
        duration: 0.28,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        overwrite: true,
      },
    );
  }, [activeNavGroup, tabDirection]);

  const navigateTo = (next: ClientPortalSection, filterOverride?: OrdersFilter) => {
    const order: NavGroupId[] = ['dashboard', 'orders', 'invoices', 'disputes', 'settings'];
    const curIdx = order.indexOf(activeNavGroup);
    const nextIdx = order.indexOf(sectionToNavGroup(next));
    setTabDirection(nextIdx >= curIdx ? 1 : -1);
    setSection(next);
    if (filterOverride) setOrdersFilter(filterOverride);
    else if (next === 'estimations') setOrdersFilter('estimations');
    else if (next === 'commandes') setOrdersFilter('en_cours');
    else if (next === 'mes_commandes') setOrdersFilter('all');
    setProfileMenuOpen(false);
  };

  const openCheckout = (est: Estimation, explicitRequestId?: string) => {
    const summary = computePaymentSummary(est);
    const paymentReqs = Array.isArray(est.paymentRequests) ? est.paymentRequests : [];
    const pending = explicitRequestId
      ? paymentReqs.find((r) => r.id === explicitRequestId && r.status === 'en_attente')
      : paymentReqs.find((r) => r.status === 'en_attente');
    if (pending) {
      setCheckoutTarget({
        estimation: est,
        requestId: pending.id,
        invoiceNumber: pending.invoiceNumber,
        amountTTC: pending.amountTTC,
        label:
          pending.kind === 'acompte'
            ? 'Règlement de l’acompte'
            : pending.kind === 'solde'
              ? 'Règlement du solde'
              : 'Règlement intégral',
      });
      return;
    }
    if (summary.remainingTTC > 0.01) {
      setCheckoutTarget({
        estimation: est,
        amountTTC: summary.remainingTTC,
        label: summary.hasAnyPayment ? 'Règlement du solde' : 'Règlement intégral',
      });
    }
  };

  const handleOpenBoutique = () => {
    onNotifyToast?.(
      locale === 'zh'
        ? '正在打开 PixiaTech 在线商城（集成预览模式）。'
        : locale === 'en'
          ? 'Opening PixiaTech Store (integrated preview mode).'
          : 'Navigation vers la Boutique PixiaTech (mode aperçu intégré).',
      'info',
    );
  };

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    try {
      await fetch('/api/boutique/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Clear local UI state even if offline
    }
    setServerSession(null);
    setSessionLoggedOut(true);
    onNotifyToast?.(
      locale === 'zh'
        ? '已退出商城会话。点击“客户中心”可重新登录。'
        : locale === 'en'
          ? 'Signed out of store session. Click “Client Portal” to sign back in.'
          : 'Déconnecté de la session boutique. Cliquez sur « Espace client » pour vous reconnecter.',
      'info',
    );
  };

  const handleCreateDispute = (payload: {
    estimation?: Estimation;
    orderRef: string;
    category: ClientDispute['category'];
    subject: string;
    description: string;
  }) => {
    const nowIso = new Date().toISOString();
    const refNumber = `LIT-${new Date().getFullYear()}-${String(disputes.length + 101).padStart(
      3,
      '0',
    )}`;
    const nextItem: ClientDispute = {
      id: makeId('lit'),
      reference: refNumber,
      estimationId: payload.estimation?.id,
      orderRef: payload.orderRef,
      category: payload.category,
      subject: payload.subject,
      description: payload.description,
      status: 'ouvert',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextList = [nextItem, ...disputes];
    setDisputes(nextList);
    saveCustomerDisputes(customer.id, nextList);
    if (payload.estimation && onOpenDispute) {
      onOpenDispute(payload.estimation);
    } else {
      onNotifyToast?.(
        locale === 'zh'
          ? `售后申请 ${refNumber} 已提交至我们的团队。`
          : locale === 'en'
            ? `Claim ${refNumber} submitted to our support team.`
            : `Réclamation ${refNumber} enregistrée et transmise à notre équipe.`,
        'success',
      );
    }
  };

  const handleSubmitInvoiceRequest = (orderRef: string, note: string) => {
    const nextReq: ClientInvoiceRequest = {
      id: makeId('invreq'),
      orderRef,
      note,
      createdAt: new Date().toISOString(),
      status: 'envoyee',
    };
    const nextList = [nextReq, ...invoiceRequests];
    setInvoiceRequests(nextList);
    saveCustomerInvoiceRequests(customer.id, nextList);
    onNotifyToast?.(
      locale === 'zh'
        ? `已提交订单 ${orderRef} 的发票申请。`
        : locale === 'en'
          ? `Invoice request submitted for ${orderRef}.`
          : `Demande de facture envoyée pour ${orderRef}.`,
      'success',
    );
  };

  const firstName = getFirstName(
    serverSession?.displayName || customer.name,
    serverSession?.companyName || customer.company,
  );
  const avatarInitial = (serverSession?.displayName || customer.name || customer.company || 'C')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  const visibleOrdersCount =
    ordersFilter === 'estimations'
      ? quotes.length
      : ordersFilter === 'en_cours'
        ? orders.length
        : ordersFilter === 'livrees'
          ? archivedOrders.length
          : quotes.length + orders.length + archivedOrders.length;

  const renderQuoteCard = (est: Estimation) => {
    const totals = computeTotals(est);
    const summary = computePaymentSummary(est);
    const validity = formatValidityCountdown(est.expiresAt, Date.now());
    const paymentReqs = Array.isArray(est.paymentRequests) ? est.paymentRequests : [];
    const pendingReq = paymentReqs.find((r) => r.status === 'en_attente');
    const declaredReq = paymentReqs.find((r) => r.status === 'declare');
    const committedDate = getCommittedClientDate(est.leadTime);
    const primaryRef = getDisplayPrimaryRef(est);
    const secondaryEst = getDisplaySecondaryEstRef(est);

    return (
      <article
        key={est.id}
        className="space-y-3 rounded-2xl border border-[var(--row-card-border)] bg-[var(--row-card-bg)] p-5 shadow-sm"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono text-sm font-semibold text-[var(--ink)]">
                {primaryRef}
              </span>
              <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                Estimation
              </span>
              {secondaryEst && (
                <span className="font-mono text-[11px] text-[var(--muted)]">({secondaryEst})</span>
              )}
              <span className="font-mono text-xs text-[var(--muted)]">
                v{est.lastSentVersion || est.currentVersion}
              </span>
              <span
                className={`text-xs font-medium ${PAYMENT_STATUS_TEXT_CLASSES[summary.derivedStatus]}`}
              >
                · {PAYMENT_STATUS_LABELS[summary.derivedStatus]}
              </span>
              {validity && (
                <span
                  className={`text-xs ${
                    validity.tone === 'expired'
                      ? 'text-rose-700 dark:text-[#ff7a8a]'
                      : validity.tone === 'soon'
                        ? 'text-amber-700 dark:text-[#f3ad66]'
                        : 'text-[var(--muted)]'
                  }`}
                >
                  · {validity.label}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {est.products.map((p) => `${p.quantity} × ${p.name}`).join(' · ')}
            </p>
            {committedDate && est.mode === 'vente' && (
              <p className="mt-1 text-xs text-[var(--ink-soft)]">
                Date de livraison estimée :{' '}
                <span className="font-medium text-[var(--ink)]">
                  {formatDateLongFr(committedDate)}
                </span>
              </p>
            )}
          </div>

          <div className="text-left sm:text-right">
            <p className="font-mono text-base font-semibold tabular-nums text-[var(--ink)]">
              {formatCurrency(totals.totalTTC)} TTC
            </p>
            <p className="font-mono text-xs tabular-nums text-[var(--muted)]">
              {formatCurrency(totals.totalHT)} HT
            </p>
          </div>
        </div>

        {(() => {
          const clientNotice = (est as any).clientPaymentNotice;
          const rejectionReason =
            (pendingReq as any)?.lastRejectionReason ||
            (est as any).lastPaymentRejectionReason ||
            '';
          const publicMessages: any[] = Array.isArray(est.messages)
            ? (est.messages as any[]).filter(
                (m) =>
                  !m?.internalOnly &&
                  ((typeof m?.body === 'string' && m.body.trim()) ||
                    (typeof m?.text === 'string' && m.text.trim())),
              )
            : [];
          const latestMsg = publicMessages[0];
          const msgAuthor = clientNotice?.senderName || latestMsg?.senderName || latestMsg?.authorName;
          const msgText = clientNotice?.body || latestMsg?.body || latestMsg?.text || rejectionReason;
          if (!msgText) return null;
          return (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-900 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/[0.08] dark:text-[#fde6c4]">
              <p className="font-semibold">
                {msgAuthor ? `Message de ${msgAuthor}` : 'Message de l’équipe PixiaTech'}
              </p>
              <p className="mt-0.5 leading-relaxed">{msgText}</p>
            </div>
          );
        })()}

        <div className="flex flex-wrap items-center gap-2">
          {declaredReq ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/35 bg-violet-500/12 px-3.5 py-2 text-xs font-medium text-violet-800 dark:border-[#c59bff]/40 dark:bg-[#c59bff]/15 dark:text-[#e2cdff]">
              <Clock className="h-3.5 w-3.5" />
              Paiement déclaré — vérification bancaire en cours
            </span>
          ) : pendingReq && customer.accessStatus !== 'disabled' ? (
            <button
              type="button"
              onClick={() => {
                setDeclaredNote('');
                openCheckout(est, pendingReq.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <CreditCard className="h-3.5 w-3.5" />
              J’ai payé ({formatCurrency(pendingReq.amountTTC)})
            </button>
          ) : (summary.derivedStatus === 'echec' || summary.derivedStatus === 'expire') &&
            summary.remainingTTC > 0.01 &&
            customer.accessStatus !== 'disabled' ? (
            <button
              type="button"
              onClick={() => {
                setDeclaredNote('');
                openCheckout(est);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Réessayer le paiement ({formatCurrency(summary.remainingTTC)})
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <span>En cours de préparation par</span>
              <UserAvatar name={est.assignedSalesName} size="xs" />
              <span className="font-medium text-[var(--ink-soft)]">{est.assignedSalesName}</span>
            </span>
          )}
          {est.products[0] && (
            <button
              type="button"
              onClick={() => setSpecModalTarget({line: est.products[0], estimation: est})}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Plus de détails
            </button>
          )}
          <button
            type="button"
            onClick={() => onPrintEstimate(est)}
            className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
          >
            <Printer className="h-3.5 w-3.5" />
            Consulter / PDF
          </button>
          {renderRentalContractButtons(est)}
        </div>
      </article>
    );
  };

  const renderActiveOrderCard = (est: Estimation) => {
    const summary = computePaymentSummary(est);
    const committedDate = getCommittedClientDate(est.leadTime);
    const primaryShipment = (est.shipments ?? [])[0];
    const canConfirm = primaryShipment?.status === 'livree' && !est.clientConfirmedReceiptAt;
    const paymentReqs = Array.isArray(est.paymentRequests) ? est.paymentRequests : [];
    const pendingReq = paymentReqs.find((r) => r.status === 'en_attente');
    const declaredReq = paymentReqs.find((r) => r.status === 'declare');

    return (
      <article
        key={est.id}
        className="space-y-4 rounded-2xl border border-[var(--row-card-border)] bg-[var(--row-card-bg)] p-5 shadow-sm"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-[var(--ink)]">
                {est.orderSource === 'boutique' ? (
                  <ShoppingBag className="h-3.5 w-3.5 text-amber-500" />
                ) : (
                  <Package className="h-3.5 w-3.5 text-amber-500" />
                )}
                {est.orderNumber}
              </span>
              <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                {est.status === 'fournisseur'
                  ? 'Votre commande est en préparation'
                  : est.status === 'en_livraison'
                    ? 'En transit'
                    : est.status === 'livre' || est.status === 'reception_confirmee'
                      ? 'Livrée'
                      : 'En cours'}
              </span>
              <span className="text-xs text-[var(--muted)]">
                · {est.orderSource === 'boutique' ? 'Boutique' : `Issu de ${est.number}`}
              </span>
              <span
                className={`text-xs font-medium ${PAYMENT_STATUS_TEXT_CLASSES[summary.derivedStatus]}`}
              >
                · {PAYMENT_STATUS_LABELS[summary.derivedStatus]}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {est.products.map((p) => `${p.quantity} × ${p.name}`).join(' · ')}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="font-mono text-base font-semibold tabular-nums text-[var(--ink)]">
              {formatCurrency(summary.totalTTC)} TTC
            </p>
            {summary.remainingTTC > 0.01 && (
              <p className="text-xs text-amber-700 dark:text-[#f3ad66]">
                Solde restant : {formatCurrency(summary.remainingTTC)}
              </p>
            )}
          </div>
        </div>

        {/* Tracking / Rental period */}
        {est.mode === 'vente' ? (
          (() => {
            const isPickedUp = Boolean(est.pickedUpAt);
            const trackingNumber = (
              est.tracking?.trackingNumber ||
              est.receipt?.trackingNumber ||
              primaryShipment?.trackingNumber ||
              ''
            ).trim();
            const carrierName = (
              est.tracking?.carrier ||
              est.receipt?.carrier ||
              primaryShipment?.carrier ||
              ''
            ).trim();
            const trackingUrl = trackingNumber
              ? getCarrierTrackingUrl(carrierName, trackingNumber)
              : null;
            const forwarderArrivalDate = (
              est.forwarderExpectedArrivalDate ||
              est.receipt?.estimatedDeliveryDate ||
              est.tracking?.estimatedDeliveryDate ||
              ''
            ).trim();
            const effectiveClientDeliveryDate =
              committedDate ||
              primaryShipment?.estimatedDeliveryDate ||
              forwarderArrivalDate;
            const isPreparing = est.status === 'fournisseur' || est.status === 'traite';
            if (!forwarderArrivalDate && !isPreparing && !effectiveClientDeliveryDate) return null;

            if (!isPickedUp || !trackingNumber) {
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-4 py-3 text-sm font-medium text-[var(--ink)] dark:bg-white/[0.03]">
                  <span>Votre commande est en préparation</span>
                  {effectiveClientDeliveryDate && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-normal text-[var(--muted)]">
                      <Calendar className="h-3.5 w-3.5 text-amber-500" />
                      Livraison prévue : {formatDateLongFr(effectiveClientDeliveryDate)}
                    </span>
                  )}
                </div>
              );
            }

            return (
              <div className="space-y-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-4 text-xs dark:bg-white/[0.03]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                    <Truck className="h-3.5 w-3.5 text-amber-500" />
                    Colis expédié{carrierName ? ` · ${carrierName}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                    <Calendar className="h-3.5 w-3.5 text-amber-500" />
                    {est.leadTime?.actualClientDeliveryDate
                      ? `Livrée le ${formatDateLongFr(est.leadTime.actualClientDeliveryDate)}`
                      : `Livraison prévue : ${formatDateLongFr(effectiveClientDeliveryDate)}`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-[var(--ink-soft)]">
                    Numéro de suivi :{' '}
                    <span className="font-mono font-semibold text-[var(--ink)]">
                      {trackingNumber}
                    </span>
                  </p>
                  {trackingUrl && (
                    <a
                      href={trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-amber-600 underline-offset-2 hover:underline dark:text-amber-300"
                    >
                      Suivre sur le site du transporteur
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          est.rentalPeriod && (
            <p className="text-xs text-[var(--ink-soft)]">
              Location du {formatDateShort(est.rentalPeriod.startDate)} au{' '}
              {formatDateShort(est.rentalPeriod.endDate)}
              {est.rentalPeriod.eventLocation ? ` · ${est.rentalPeriod.eventLocation}` : ''}
            </p>
          )
        )}

        {/* 14-day legal retraction countdown */}
        {est.status === 'livre' &&
          (() => {
            const ret = computeRetractionCountdown(est.retractionEndsAt);
            if (!ret) return null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-2 text-xs text-amber-900 dark:border-[#f3ad66]/30 dark:bg-[#f3ad66]/[0.08] dark:text-[#f7c894]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Clock className="h-3.5 w-3.5" />
                  Délai de rétractation légal (14 jours)
                </span>
                <span className="font-mono font-semibold tabular-nums">{ret.label}</span>
              </div>
            );
          })()}

        {/* Rental extensions */}
        {est.mode === 'location' && est.rentalExtensions && est.rentalExtensions.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3.5 dark:bg-white/[0.025]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Prolongation de location
            </p>
            {est.rentalExtensions.slice(0, 2).map((ext) => {
              const hold = computeHoldCountdown(ext.holdExpiresAt);
              return (
                <div
                  key={ext.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-[var(--ink)]">
                      Jusqu’au {formatDateShort(ext.requestedEndDate)} à {ext.requestedEndTime} (+
                      {ext.extraDays} j · {formatCurrency(ext.extraAmountTTC)} TTC)
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {ext.status === 'pending' && 'En attente de validation PixiaTech'}
                      {ext.status === 'approved_hold' &&
                        (hold?.expired
                          ? 'Blocage 24 h expiré — créneau libéré'
                          : `Approuvée · ${hold?.label || 'Blocage 24 h actif'}`)}
                      {ext.status === 'awaiting_bank_check' &&
                        'Paiement déclaré — vérification bancaire en cours'}
                      {ext.status === 'confirmed' && 'Prolongation confirmée'}
                      {ext.status === 'rejected' && 'Indisponible ou refusée'}
                      {ext.status === 'expired' && 'Expirée'}
                    </p>
                  </div>
                  {ext.status === 'approved_hold' && onRentalExtensionAction && (
                    <button
                      type="button"
                      disabled={extendBusy}
                      onClick={async () => {
                        setExtendBusy(true);
                        try {
                          await onRentalExtensionAction({
                            orderId: est.id,
                            action: 'mark_paid',
                            extensionId: ext.id,
                          });
                        } finally {
                          setExtendBusy(false);
                        }
                      }}
                      className="rounded-full bg-amber-500 px-3.5 py-1.5 text-[11px] font-semibold text-slate-950"
                    >
                      J’ai payé
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {est.mode === 'location' &&
            est.rentalPeriod &&
            onRentalExtensionAction &&
            customer.accessStatus !== 'disabled' && (
              <button
                type="button"
                onClick={() => {
                  setExtendTarget(est);
                  setExtendDate(est.rentalPeriod!.endDate);
                  setExtendTime(est.rentalPeriod!.endTime || '18:00');
                  setExtendAvailError(null);
                }}
                className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-amber-500" />
                Prolonger
              </button>
            )}
          {declaredReq && !summary.isFullyPaid ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/35 bg-violet-500/12 px-3.5 py-2 text-xs font-medium text-violet-800 dark:border-[#c59bff]/40 dark:bg-[#c59bff]/15 dark:text-[#e2cdff]">
              <Clock className="h-3.5 w-3.5" />
              Paiement déclaré — vérification bancaire en cours
            </span>
          ) : summary.remainingTTC > 0.01 && customer.accessStatus !== 'disabled' ? (
            <button
              type="button"
              onClick={() => {
                setDeclaredNote('');
                openCheckout(est, pendingReq?.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <CreditCard className="h-3.5 w-3.5" />
              J’ai payé ({formatCurrency(summary.remainingTTC)})
            </button>
          ) : null}
          {canConfirm && (() => {
            const isCodeVerified = Boolean(
              est.deliveryProof?.verified || est.deliveryProof?.status === 'confirmed',
            );
            return (
              <button
                type="button"
                disabled={!isCodeVerified}
                title={
                  isCodeVerified
                    ? 'Confirmer la bonne réception de votre commande'
                    : 'Validez d’abord votre code à 6 chiffres ci-dessous'
                }
                onClick={() => {
                  if (!isCodeVerified) return;
                  setConfirmTarget(est);
                  setConfirmNote('Colis reçu en bon état et conforme.');
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#4fdc9f] dark:text-[#08120d]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirmer la réception
              </button>
            );
          })()}
          {est.clientConfirmedReceiptAt && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-[#4fdc9f]">
              <Check className="h-3.5 w-3.5" />
              Réception confirmée le {formatDateShort(est.clientConfirmedReceiptAt)}
            </span>
          )}
          {est.products[0] && (
            <button
              type="button"
              onClick={() => setSpecModalTarget({line: est.products[0], estimation: est})}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Plus de détails
            </button>
          )}
          <button
            type="button"
            onClick={() => onPrintEstimate(est)}
            className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
          >
            <Printer className="h-3.5 w-3.5" />
            Récapitulatif PDF
          </button>
          {renderRentalContractButtons(est)}
        </div>

        {(est.status === 'livraison_client' ||
          Boolean(est.deliveryProof?.codeSentAt) ||
          Boolean(est.deliveryProof?.verified) ||
          (est.shipments ?? []).some(
            (s) => s.status === 'en_livraison' || s.status === 'livree',
          )) && (
          <ClientDeliveryCodePanel
            estimation={est}
            customer={customer}
            onOrderUpdated={onOrderUpdated}
          />
        )}
      </article>
    );
  };

  const renderArchivedOrderCard = (est: Estimation) => {
    const totals = computeTotals(est);
    const latestInvoice = (est.invoices ?? [])[0];
    return (
      <article
        key={est.id}
        className="space-y-3 rounded-2xl border border-[var(--row-card-border)] bg-[var(--row-card-bg)] p-5 shadow-sm"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono text-sm font-semibold text-[var(--ink)]">
                {getDisplayPrimaryRef(est)}
              </span>
              <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-[#6ee7b7]">
                Terminée
              </span>
              {est.deliveryProof?.verified && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-[#4fdc9f]">
                  Code validé
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {est.products.map((p) => `${p.quantity} × ${p.name}`).join(' · ')}
            </p>
          </div>
          <p className="font-mono text-base font-semibold tabular-nums text-[var(--ink)]">
            {formatCurrency(totals.totalTTC)} TTC
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              latestInvoice ? onPrintInvoice(est, latestInvoice) : onPrintEstimate(est)
            }
            className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
          >
            <Printer className="h-3.5 w-3.5" />
            Facture PDF
          </button>
          {renderRentalContractButtons(est)}
          {est.products[0] && (
            <button
              type="button"
              onClick={() => setSpecModalTarget({line: est.products[0], estimation: est})}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Plus de détails
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDisputeTargetEst(est);
              setDisputeModalOpen(true);
            }}
            className="obs-btn rounded-full border-rose-500/35 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-500/10 dark:text-[#ffb3bc]"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Litige
          </button>
          {onReorder && (
            <button
              type="button"
              onClick={() => openReorderModal(est)}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {est.mode === 'location'
                ? locale === 'en'
                  ? 'Re-rent'
                  : locale === 'zh'
                    ? '再次租赁'
                    : 'Relouer'
                : locale === 'en'
                  ? 'Buy again'
                  : locale === 'zh'
                    ? '再次购买'
                    : 'Racheter'}
            </button>
          )}
          {onClientRefundAction && (!est.refund || est.refund.status === 'non_demande') && (
            <button
              type="button"
              onClick={() => onClientRefundAction(est.id, 'request')}
              className="obs-btn rounded-full px-3.5 py-2 text-xs font-medium"
            >
              Demander un remboursement
            </button>
          )}
          {onClientRefundAction &&
            est.refund?.status === 'effectue' &&
            !est.refund.clientReportedMissing && (
              <button
                type="button"
                onClick={() =>
                  onClientRefundAction(
                    est.id,
                    'report_missing',
                    'Le client signale ne rien avoir reçu sur son compte bancaire.',
                  )
                }
                className="obs-btn rounded-full border-amber-500/40 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-500/10 dark:text-[#f7c894]"
              >
                Je n’ai rien reçu
              </button>
            )}
        </div>
        {est.refund && est.refund.status !== 'non_demande' && (
          <div className="mt-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--ink-soft)] dark:bg-white/[0.03]">
            {est.refund.status === 'demande' &&
              'Remboursement demandé — en attente de traitement par PixiaTech.'}
            {est.refund.status === 'accepte' &&
              'Votre remboursement a été accepté et est en cours de traitement, comptez 2 à 3 jours ouvrables selon la banque et les jours fériés.'}
            {est.refund.status === 'effectue' &&
              'Virement de remboursement effectué par PixiaTech. Sans signalement sous 15 jours, le dossier sera clôturé automatiquement.'}
            {est.refund.status === 'non_recu' &&
              'Signalement de non-réception enregistré — la clôture automatique est bloquée jusqu’à vérification.'}
            {est.refund.status === 'rembourse' && 'Remboursement clôturé (Remboursé).'}
            {est.refund.status === 'refuse' &&
              `Demande de remboursement refusée.${est.refund.adminNote ? ` ${est.refund.adminNote}` : ''}`}
          </div>
        )}
        {est.deliveryProof?.status === 'to_verify' && !est.deliveryProof?.verified && (
          <ClientDeliveryCodePanel
            estimation={est}
            customer={customer}
            onOrderUpdated={onOrderUpdated}
          />
        )}
      </article>
    );
  };

  const clientInitials = (customer.name || customer.company || 'C')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  const provisionalExpired =
    customer.accessStatus === 'disabled' ||
    Boolean(
      customer.provisionalExpiresAt &&
        new Date(customer.provisionalExpiresAt).getTime() < Date.now(),
    );

  return (
    <div className="mx-auto w-full max-w-[1380px] space-y-4">
      {!isActiveAccount ? (
        /* CLASSIC 4-TAB INTERFACE FOR PROVISIONAL / TEMPORARY ACCOUNTS (Capture #6) */
        <div className="obs-card rounded-[24px] p-5 sm:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[24px]"
          >
            <span className="obs-card__glow" />
            <span className="obs-card__grain" />
          </div>

          {/* Provisional header */}
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5 sm:items-center">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-200/90 text-sm font-bold text-slate-900 dark:bg-indigo-200 dark:text-slate-950">
                {customer.avatarUrl ? (
                  <img
                    src={customer.avatarUrl}
                    alt={customer.name}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : (
                  clientInitials
                )}
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--card-top)] ${
                    customer.accessStatus === 'disabled' ? 'bg-rose-500' : 'bg-amber-500'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <p className="text-[11.5px] font-medium text-[var(--muted)]">
                  Espace client PixiaTech
                </p>
                <h2 className="truncate font-display text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-[26px]">
                  {customer.company || customer.name}
                </h2>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--muted)]">
                  <span>{customer.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{customer.email}</span>
                  {(customer.shippingAddress || customer.billingAddress) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0 opacity-75" />
                        {customer.shippingAddress || customer.billingAddress}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="text-left md:text-right">
              <p
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  customer.accessStatus === 'disabled'
                    ? 'text-rose-600 dark:text-[#ff7a8a]'
                    : 'text-amber-600 dark:text-[#f3ad66]'
                }`}
              >
                {customer.accessStatus === 'disabled' ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                {customer.accessStatus === 'disabled'
                  ? 'Accès provisoire désactivé'
                  : 'Accès provisoire via lien sécurisé'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                {customer.accessStatus === 'disabled'
                  ? 'Votre demande a expiré · contactez votre conseiller'
                  : customer.provisionalExpiresAt
                    ? provisionalExpired
                      ? `Expiré le ${formatDateLongFr(customer.provisionalExpiresAt.slice(0, 10))} · en attente de renouvellement`
                      : `Valide jusqu’au ${formatDateLongFr(customer.provisionalExpiresAt.slice(0, 10))} · activé dès confirmation du paiement`
                    : 'Activé automatiquement dès confirmation du paiement'}
              </p>
            </div>
          </div>

          {/* Expired provisional account notice */}
          {customer.accessStatus === 'disabled' && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-4 py-3 text-xs text-rose-700 dark:text-[#ffb3bc]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Votre accès provisoire a été désactivé après expiration de votre demande. Contactez
                votre conseiller PixiaTech à{' '}
                <strong className="font-semibold">contact@pixiatech.fr</strong> pour réouvrir votre
                dossier.
              </span>
            </div>
          )}

          {/* Mode switch row (Vente / Location) */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-5">
            <div
              role="tablist"
              aria-label="Type de dossier"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-slate-900/[0.03] p-1 dark:bg-white/[0.03]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={portalMode === 'vente'}
                onClick={() => setPortalMode('vente')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  portalMode === 'vente'
                    ? 'border border-amber-500/50 bg-amber-500/[0.12] text-[var(--ink)] shadow-[inset_0_1px_0_rgba(245,158,11,0.18)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <span>Vente</span>
                <span className="font-mono text-[10.5px] font-semibold opacity-80 tabular-nums">
                  {venteCount}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={portalMode === 'location'}
                onClick={() => setPortalMode('location')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  portalMode === 'location'
                    ? 'border border-amber-500/50 bg-amber-500/[0.12] text-[var(--ink)] shadow-[inset_0_1px_0_rgba(245,158,11,0.18)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <span>Location</span>
                <span className="font-mono text-[10.5px] font-semibold opacity-80 tabular-nums">
                  {locationCount}
                </span>
              </button>
            </div>

            <p className="text-xs text-[var(--muted)]">
              Affichage :{' '}
              <span className="font-semibold text-[var(--ink)]">
                {portalMode === 'vente' ? 'Vente' : 'Location'}
              </span>
            </p>
          </div>

          {/* 4 classic tabs matching Capture #6 */}
          <div
            role="tablist"
            aria-label="Sections espace client provisoire"
            className="no-scrollbar mt-5 flex items-center gap-1 overflow-x-auto border-b border-[var(--line)]"
          >
            {(
              [
                {
                  id: 'estimations' as const,
                  label: locale === 'zh' ? '报价单' : locale === 'en' ? 'Quotes' : 'Estimations',
                  count: quotes.length,
                  icon: FileText,
                },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = provisionalTab === tab.id;
              return (
                <div key={tab.id} className="flex shrink-0 items-center">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setProvisionalTab(tab.id)}
                    className={`relative inline-flex items-center gap-2 rounded-t-xl px-4 py-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-x border-t border-amber-500/40 bg-amber-500/[0.08] text-amber-600 dark:text-[#f3ad66]'
                        : 'border-x border-t border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                    <span>{tab.label}</span>
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-semibold tabular-nums ${
                        active
                          ? 'bg-amber-500/20 text-amber-700 dark:text-[#f3ad66]'
                          : 'bg-slate-900/[0.06] text-[var(--muted)] dark:bg-white/[0.08]'
                      }`}
                    >
                      {tab.count}
                    </span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-amber-500"
                      />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Provisional tab content: strictly Estimations only */}
          <div className="mt-5 space-y-3">
            {quotes.length === 0 ? (
              <p className="py-12 text-center text-sm text-[var(--muted)]">
                Aucune estimation en cours.
              </p>
            ) : (
              quotes.map((est) => renderQuoteCard(est))
            )}
          </div>
        </div>
      ) : (
        /* FULL 5-TAB MEMBER PORTAL FOR ACTIVATED ACCOUNTS (accessStatus === 'active') */
        <div className="obs-card rounded-[24px] p-4 sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[24px]"
          >
            <span className="obs-card__glow" />
          <span className="obs-card__grain" />
        </div>

        {/* 1. Integrated PixiaTech Client Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-base font-bold tracking-[0.08em] text-[var(--ink)]">
              PIXIATECH
            </span>
            <span className="inline-flex items-center rounded-md bg-amber-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-950">
              {locale === 'zh' ? '客户' : 'CLIENT'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenBoutique}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--line)] bg-slate-900/[0.03] px-3.5 text-xs font-medium text-[var(--ink-soft)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)] dark:bg-white/[0.04]"
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {locale === 'zh' ? '访问官网' : locale === 'en' ? 'Visit website' : 'Accéder au site'}
              </span>
              <ExternalLink className="h-3 w-3 opacity-65" />
            </button>

            {/* Notifications bell */}
            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setBellOpen((o) => {
                    const next = !o;
                    if (next) onMarkNotificationsRead?.();
                    return next;
                  });
                }}
                aria-label={locale === 'zh' ? '通知' : 'Notifications'}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-slate-900/[0.03] text-[var(--ink-soft)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)] dark:bg-white/[0.04]"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-[var(--card-top)]" />
                )}
              </button>
              {bellOpen && (
                <div className="absolute right-0 top-11 z-50 w-72 overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-2 shadow-2xl">
                  <p className="px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    {locale === 'zh' ? '通知' : 'Notifications'}
                  </p>
                  {clientNotifications.length === 0 ? (
                    <p className="px-2.5 py-5 text-center text-xs text-[var(--muted)]">
                      {locale === 'zh'
                        ? '暂无最新通知。'
                        : locale === 'en'
                          ? 'No recent notifications.'
                          : 'Aucune notification récente.'}
                    </p>
                  ) : (
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {clientNotifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-2.5 py-2 text-xs dark:bg-white/[0.03]"
                        >
                          <p className="font-semibold text-[var(--ink)]">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-[var(--muted)]">{n.body}</p>
                          <p className="mt-1 text-[10px] text-[var(--faint)]">
                            {formatDateTime(n.createdAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile pill / Direct Login button (language switcher moved to global top header) */}
            {sessionLoggedOut ? (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-amber-500 px-4 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                <User className="h-3.5 w-3.5" />
                {locale === 'zh' ? '客户中心' : locale === 'en' ? 'Client portal' : 'Espace client'}
              </button>
            ) : (
              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--line)] bg-slate-900/[0.03] pl-1 pr-3 text-xs font-medium text-[var(--ink)] transition hover:border-amber-500/45 dark:bg-white/[0.04]"
                >
                  <span className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-amber-500 text-xs font-bold text-slate-950">
                    {customer.avatarUrl ? (
                      <img
                        src={customer.avatarUrl}
                        alt={customer.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      avatarInitial
                    )}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 h-2 w-2 rounded-full border border-[var(--card-top)] bg-emerald-500"
                    />
                  </span>
                  <span className="max-w-[110px] truncate">{firstName}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[var(--muted)] transition-transform ${
                      profileMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-11 z-50 w-60 overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-1.5 shadow-2xl"
                  >
                    <div className="border-b border-[var(--line)] px-3 py-2.5">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">
                        {serverSession?.displayName || customer.name}
                      </p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {serverSession?.email || customer.email}
                      </p>
                      {customer.company && (
                        <p className="mt-0.5 truncate text-[10.5px] font-medium text-amber-600 dark:text-amber-300">
                          {customer.company}
                        </p>
                      )}
                    </div>
                    <div className="space-y-0.5 py-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateTo('dashboard')}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition hover:bg-slate-900/[0.04] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        {locale === 'zh' ? '控制台' : locale === 'en' ? 'Dashboard' : 'Tableau de bord'}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateTo('mes_commandes', 'all')}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition hover:bg-slate-900/[0.04] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                      >
                        <Package className="h-3.5 w-3.5" />
                        {locale === 'zh' ? '我的订单' : locale === 'en' ? 'My orders' : 'Mes commandes'}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateTo('parametres')}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition hover:bg-slate-900/[0.04] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        {locale === 'zh' ? '账户设置' : locale === 'en' ? 'Account settings' : 'Paramètres du compte'}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setLoginModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-soft)] transition hover:bg-slate-900/[0.04] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                        {locale === 'zh' ? '直接登录…' : locale === 'en' ? 'Direct sign-in…' : 'Connexion directe…'}
                      </button>
                    </div>
                    <div className="border-t border-[var(--line)] pt-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleLogout()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-500/10 dark:text-[#ffb3bc]"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        {locale === 'zh' ? '退出登录' : locale === 'en' ? 'Sign out' : 'Déconnexion'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* 2. Secondary Sub-Nav Pill Bar + right-side Ouvrir un litige */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Navigation espace client"
            className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[var(--line)] bg-slate-900/[0.025] p-1 dark:bg-white/[0.03]"
          >
            {(
              [
                {
                  id: 'dashboard' as const,
                  target: 'dashboard' as const,
                  label: locale === 'zh' ? '控制台' : locale === 'en' ? 'Dashboard' : 'Tableau de bord',
                  icon: LayoutGrid,
                },
                {
                  id: 'orders' as const,
                  target: 'mes_commandes' as const,
                  label: locale === 'zh' ? '我的订单' : locale === 'en' ? 'My orders' : 'Mes commandes',
                  icon: Package,
                },
                {
                  id: 'invoices' as const,
                  target: 'documents' as const,
                  label: locale === 'zh' ? '我的发票' : locale === 'en' ? 'My invoices' : 'Mes factures',
                  icon: Receipt,
                },
                {
                  id: 'disputes' as const,
                  target: 'litiges' as const,
                  label: locale === 'zh' ? '争议与售后' : locale === 'en' ? 'Disputes & Claims' : 'Litiges & Réclamations',
                  icon: AlertTriangle,
                },
                {
                  id: 'settings' as const,
                  target: 'parametres' as const,
                  label: locale === 'zh' ? '账户设置' : locale === 'en' ? 'Account settings' : 'Paramètres du compte',
                  icon: Settings,
                },
              ]
            ).map((item) => {
              const Icon = item.icon;
              const active = activeNavGroup === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.target)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border border-amber-500/60 bg-amber-500/[0.10] text-[var(--ink)] shadow-[inset_0_1px_0_rgba(245,158,11,0.18)]'
                      : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]"
                    />
                  )}
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              setDisputeTargetEst(null);
              setDisputeModalOpen(true);
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-slate-900/[0.03] px-3.5 text-xs font-medium text-[var(--ink-soft)] transition hover:border-amber-500/50 hover:text-[var(--ink)] dark:bg-white/[0.04]"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            {locale === 'zh' ? '发起售后' : locale === 'en' ? 'Open a dispute' : 'Ouvrir un litige'}
          </button>
        </div>

        {/* Expired provisional account notice */}
        {customer.accessStatus === 'disabled' && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-4 py-3 text-xs text-rose-700 dark:text-[#ffb3bc]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Votre accès provisoire a été désactivé après expiration de votre demande. Contactez
              votre conseiller PixiaTech à{' '}
              <strong className="font-semibold">contact@pixiatech.fr</strong> pour réouvrir votre
              dossier.
            </span>
          </div>
        )}

        {/* Active Section Body */}
        <div ref={panelRef} className="mt-5">
          {activeNavGroup === 'dashboard' && (
            <ClientDashboardTab
              customer={customer}
              allRecords={allCustomerRecords}
              allInvoices={allInvoices}
              disputes={disputes}
              locale={locale}
              onNavigate={(target) => navigateTo(target)}
              onOpenDisputeModal={(est) => {
                setDisputeTargetEst(est ?? null);
                setDisputeModalOpen(true);
              }}
              onOpenBoutique={handleOpenBoutique}
              onOpenProductSpecs={(line, estimation) => setSpecModalTarget({line, estimation})}
              onPrintEstimate={onPrintEstimate}
              onPrintInvoice={onPrintInvoice}
              onVerifyEmail={() => navigateTo('parametres')}
            />
          )}

          {activeNavGroup === 'invoices' && (
            <ClientInvoicesTab
              customer={customer}
              allRecords={allCustomerRecords}
              allInvoices={allInvoices}
              invoiceRequests={invoiceRequests}
              locale={locale}
              onPayInvoice={(est, reqId) => openCheckout(est, reqId)}
              onPrintInvoice={onPrintInvoice}
              onSubmitInvoiceRequest={handleSubmitInvoiceRequest}
            />
          )}

          {activeNavGroup === 'disputes' && (
            <ClientDisputesTab
              disputes={disputes}
              locale={locale}
              onOpenNewDispute={() => {
                setDisputeTargetEst(null);
                setDisputeModalOpen(true);
              }}
            />
          )}

          {activeNavGroup === 'settings' && (
            <ClientSettingsTab
              customer={customer}
              locale={locale}
              isServerAuthenticated={Boolean(serverSession)}
              onUpdateCustomer={(patch) => {
                onUpdateCustomer?.(customer.id, patch);
                onNotifyToast?.(
                  locale === 'zh'
                    ? '个人资料已更新。'
                    : locale === 'en'
                      ? 'Profile updated.'
                      : 'Profil mis à jour.',
                  'success',
                );
              }}
              onOpenLoginModal={() => setLoginModalOpen(true)}
              onLogout={() => void handleLogout()}
            />
          )}

          {activeNavGroup === 'orders' && (
            <div className="space-y-4">
              {/* Header card */}
              <section className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300">
                    <Package className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
                      {locale === 'zh' ? '我的订单' : locale === 'en' ? 'My Orders' : 'Mes Commandes'}
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      {locale === 'zh'
                        ? '报价单、运输中订单、租赁延期与历史记录。'
                        : locale === 'en'
                          ? 'Quotes, orders in transit, rental extensions, and completed history.'
                          : 'Estimations, commandes en cours d’acheminement, prolongations et historique.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Vente / Location mode switch preserved */}
                  <div
                    role="tablist"
                    aria-label={locale === 'zh' ? '订单类型' : locale === 'en' ? 'Order type' : 'Type de dossier'}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalMode === 'vente'}
                      onClick={() => setPortalMode('vente')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                        portalMode === 'vente'
                          ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                          : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span>{locale === 'zh' ? '销售' : locale === 'en' ? 'Sales' : 'Vente'}</span>
                      <span className="font-mono text-[10.5px] font-semibold opacity-80 tabular-nums">
                        {venteCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={portalMode === 'location'}
                      onClick={() => setPortalMode('location')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                        portalMode === 'location'
                          ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                          : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span>{locale === 'zh' ? '租赁' : locale === 'en' ? 'Rental' : 'Location'}</span>
                      <span className="font-mono text-[10.5px] font-semibold opacity-80 tabular-nums">
                        {locationCount}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenBoutique}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    {locale === 'zh' ? '访问商城' : locale === 'en' ? 'Visit store' : 'Accéder à la boutique'}
                  </button>
                </div>
              </section>

              {/* Filter & Search Bar */}
              <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
                  {(
                    [
                      {
                        id: 'all' as const,
                        label: locale === 'zh' ? '全部订单' : locale === 'en' ? 'All orders' : 'Toutes les commandes',
                        count: quotes.length + orders.length + archivedOrders.length,
                      },
                      {
                        id: 'estimations' as const,
                        label: locale === 'zh' ? '报价单' : locale === 'en' ? 'Quotes' : 'Estimations',
                        count: quotes.length,
                      },
                      {
                        id: 'en_cours' as const,
                        label: locale === 'zh' ? '运输中' : locale === 'en' ? 'In transit' : 'En cours d’acheminement',
                        count: orders.length,
                      },
                      {
                        id: 'livrees' as const,
                        label: locale === 'zh' ? '已送达 / 已归档' : locale === 'en' ? 'Delivered / Archived' : 'Livrées / Archivées',
                        count: archivedOrders.length,
                      },
                    ]
                  ).map((pill) => {
                    const active = ordersFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setOrdersFilter(pill.id)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                            : 'border border-transparent text-[var(--muted)] hover:bg-slate-900/[0.04] hover:text-[var(--ink)] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span className="font-mono text-[10.5px] opacity-75 tabular-nums">
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder={
                      locale === 'zh'
                        ? '按单号或产品搜索…'
                        : locale === 'en'
                          ? 'Search by ref or product…'
                          : 'Rechercher par n° ou produit…'
                    }
                    className="obs-input w-full rounded-full py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
              </div>

              {visibleOrdersCount === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--row-card-bg)] px-6 py-12 text-center">
                  <Package className="h-8 w-8 text-[var(--muted)] opacity-60" />
                  <p className="mt-3 text-sm font-medium text-[var(--ink)]">
                    {locale === 'zh'
                      ? '没有符合当前筛选条件的记录。'
                      : locale === 'en'
                        ? 'No records match this filter.'
                        : 'Aucun dossier trouvé pour ce filtre.'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {locale === 'zh'
                      ? '请尝试切换销售与租赁，或清除搜索词。'
                      : locale === 'en'
                        ? 'Try switching between Sale and Rental or clear your search.'
                        : 'Essayez de basculer entre Vente et Location ou réinitialisez la recherche.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* QUOTES (Estimations) */}
                  {(ordersFilter === 'all' || ordersFilter === 'estimations') &&
                    quotes.map((est) => renderQuoteCard(est))}

                  {/* ACTIVE ORDERS (En cours) */}
                  {(ordersFilter === 'all' || ordersFilter === 'en_cours') &&
                    orders.map((est) => renderActiveOrderCard(est))}

                  {/* ARCHIVED / DELIVERED ORDERS */}
                  {(ordersFilter === 'all' || ordersFilter === 'livrees') &&
                    archivedOrders.map((est) => renderArchivedOrderCard(est))}
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      )}

      {/* Direct Login Modal */}
      <ClientSpaceModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        locale={locale}
        initialEmail={customer.email}
        onSuccess={(session) => {
          setServerSession(session);
          setSessionLoggedOut(false);
          navigateTo('dashboard');
          onNotifyToast?.(
            locale === 'zh'
              ? `已登录为 ${session.displayName}。`
              : locale === 'en'
                ? `Signed in as ${session.displayName}.`
                : `Connecté en tant que ${session.displayName}.`,
            'success',
          );
        }}
      />

      {/* Open Dispute Modal */}
      <OpenDisputeModal
        open={disputeModalOpen}
        onClose={() => setDisputeModalOpen(false)}
        allRecords={allCustomerRecords}
        initialEstimation={disputeTargetEst}
        locale={locale}
        onCreate={handleCreateDispute}
      />

      {/* Product Technical Specs Modal */}
      <ProductTechSpecsModal
        open={Boolean(specModalTarget)}
        onClose={() => setSpecModalTarget(null)}
        line={specModalTarget?.line ?? null}
        estimation={specModalTarget?.estimation}
      />

      {/* Payment declaration modal */}
      <Modal
        open={Boolean(checkoutTarget)}
        onClose={() => {
          setCheckoutTarget(null);
          setDeclaredNote('');
          setDeclaredProof(null);
          setProofUploading(false);
        }}
        title="Déclarer mon paiement"
        subtitle={
          checkoutTarget
            ? `${checkoutTarget.label}${checkoutTarget.invoiceNumber ? ` · ${checkoutTarget.invoiceNumber}` : ''}`
            : undefined
        }
        size="md"
        footer={
          checkoutTarget && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCheckoutTarget(null);
                  setDeclaredNote('');
                  setDeclaredProof(null);
                  setProofUploading(false);
                }}
                className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={proofUploading}
                onClick={() => {
                  void onDeclarePaid(
                    checkoutTarget.estimation.id,
                    checkoutTarget.requestId,
                    declaredNote.trim() || undefined,
                    declaredProof || undefined,
                  );
                  setCheckoutTarget(null);
                  setDeclaredNote('');
                  setDeclaredProof(null);
                  setProofUploading(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition-opacity hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#c59bff] dark:text-[#180d29]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {proofUploading ? 'Téléversement en cours…' : 'J’ai versé, je confirme le paiement'}
              </button>
            </>
          )
        }
      >
        {checkoutTarget && (
          <div className="space-y-4 text-xs">
            <div className="flex items-baseline justify-between border-b border-[var(--line)] pb-3">
              <span className="text-[var(--muted)]">Montant concerné TTC</span>
              <span className="font-mono text-xl font-semibold tabular-nums text-[var(--ink)]">
                {formatCurrency(checkoutTarget.amountTTC)}
              </span>
            </div>
            <div className="space-y-3.5">
              <AnimatedProofUpload
                value={declaredProof}
                onChange={setDeclaredProof}
                onUploadingChange={setProofUploading}
              />
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
                  Commentaire / référence de virement (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={declaredNote}
                  onChange={(e) => setDeclaredNote(e.target.value)}
                  placeholder="Ex. Virement effectué ce jour depuis mon compte bancaire"
                  className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                Cette action enregistre uniquement votre déclaration et alerte votre conseiller. La
                commande sera traitée et votre compte activé dès validation de la réception bancaire
                par notre équipe.
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Client receipt confirmation modal */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title="Confirmer la bonne réception"
        subtitle={confirmTarget?.orderNumber || confirmTarget?.number}
        size="sm"
        footer={
          confirmTarget && (
            <>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfirmReceipt(confirmTarget.id, confirmNote.trim());
                  setConfirmTarget(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-[#4fdc9f] dark:text-[#08120d]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirmer
              </button>
            </>
          )
        }
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--ink-soft)]">
            Votre confirmation clôture la livraison et reste conservée dans l’historique de votre
            commande.
          </p>
          <textarea
            rows={3}
            value={confirmNote}
            onChange={(e) => setConfirmNote(e.target.value)}
            className="obs-input w-full rounded-xl px-3 py-2 text-xs"
            placeholder="Remarque éventuelle…"
          />
        </div>
      </Modal>

      {/* Rental extension request modal */}
      <Modal
        open={Boolean(extendTarget)}
        onClose={() => setExtendTarget(null)}
        title="Prolonger la location"
        subtitle={extendTarget?.orderNumber || extendTarget?.number}
        size="sm"
        footer={
          extendTarget &&
          extendTarget.rentalPeriod &&
          (() => {
            const totals = computeTotals(extendTarget);
            const pricing = computeExtensionPricing({
              currentStartDate: extendTarget.rentalPeriod.startDate,
              currentStartTime: extendTarget.rentalPeriod.startTime || '09:00',
              currentEndDate: extendTarget.rentalPeriod.endDate,
              currentEndTime: extendTarget.rentalPeriod.endTime || '18:00',
              requestedEndDate: extendDate,
              requestedEndTime: extendTime,
              currentTotalHT: totals.totalHT,
              vatRate: extendTarget.vatRate,
            });
            return (
              <>
                <button
                  type="button"
                  onClick={() => setExtendTarget(null)}
                  className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={!pricing.valid || extendBusy || !onRentalExtensionAction}
                  onClick={async () => {
                    if (!onRentalExtensionAction) return;
                    setExtendBusy(true);
                    setExtendAvailError(null);
                    try {
                      const avail = await checkRentalAvailability({
                        excludeOrderId: extendTarget.id,
                        productRefs: extendTarget.products.map((p) => p.reference || p.id),
                        startDate: extendTarget.rentalPeriod!.endDate,
                        startTime: extendTarget.rentalPeriod!.endTime || '18:00',
                        endDate: extendDate,
                        endTime: extendTime,
                      });
                      if (!avail.available) {
                        setExtendAvailError(avail.reason || 'Indisponible, déjà loué');
                        return;
                      }
                      await onRentalExtensionAction({
                        orderId: extendTarget.id,
                        action: 'request',
                        requestedEndDate: extendDate,
                        requestedEndTime: extendTime,
                        extraDays: pricing.extraDays,
                        extraAmountHT: pricing.extraAmountHT,
                        extraAmountTTC: pricing.extraAmountTTC,
                      });
                      setExtendTarget(null);
                    } catch (err) {
                      setExtendAvailError(
                        err instanceof Error ? err.message : 'Indisponible, déjà loué',
                      );
                    } finally {
                      setExtendBusy(false);
                    }
                  }}
                  className="rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45"
                >
                  Envoyer la demande
                </button>
              </>
            );
          })()
        }
      >
        {extendTarget &&
          extendTarget.rentalPeriod &&
          (() => {
            const totals = computeTotals(extendTarget);
            const pricing = computeExtensionPricing({
              currentStartDate: extendTarget.rentalPeriod.startDate,
              currentStartTime: extendTarget.rentalPeriod.startTime || '09:00',
              currentEndDate: extendTarget.rentalPeriod.endDate,
              currentEndTime: extendTarget.rentalPeriod.endTime || '18:00',
              requestedEndDate: extendDate,
              requestedEndTime: extendTime,
              currentTotalHT: totals.totalHT,
              vatRate: extendTarget.vatRate,
            });
            return (
              <div className="space-y-3 text-xs">
                <p className="text-[var(--muted)]">
                  Fin actuelle :{' '}
                  <strong className="text-[var(--ink)]">
                    {extendTarget.rentalPeriod.endDate} à{' '}
                    {extendTarget.rentalPeriod.endTime || '18:00'}
                  </strong>
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--muted)]">
                      Nouvelle date de fin
                    </label>
                    <input
                      type="date"
                      min={extendTarget.rentalPeriod.endDate}
                      value={extendDate}
                      onChange={(e) => {
                        setExtendDate(e.target.value);
                        setExtendAvailError(null);
                      }}
                      className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--muted)]">Heure</label>
                    <input
                      type="time"
                      value={extendTime}
                      onChange={(e) => {
                        setExtendTime(e.target.value);
                        setExtendAvailError(null);
                      }}
                      className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
                {pricing.valid ? (
                  <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-slate-900/[0.025] px-3.5 py-2.5 dark:bg-white/[0.03]">
                    <span className="text-[var(--muted)]">
                      Supplément estimé (+{pricing.extraDays} j)
                    </span>
                    <span className="font-mono font-semibold text-amber-600 tabular-nums dark:text-amber-300">
                      {formatCurrency(pricing.extraAmountTTC)} TTC
                    </span>
                  </div>
                ) : (
                  pricing.error && (
                    <p className="text-[11px] text-rose-700 dark:text-[#ffb3bc]">{pricing.error}</p>
                  )
                )}
                {extendAvailError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11.5px] font-medium text-rose-700 dark:text-[#ffb3bc]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{extendAvailError}</span>
                  </div>
                )}
                <p className="text-[11px] text-[var(--muted)]">
                  Une fois approuvée par PixiaTech, un lien de paiement est généré et le matériel
                  est bloqué exclusivement pour vous pendant 24 h.
                </p>
              </div>
            );
          })()}
      </Modal>

      {/* Re-rent / Reorder modal with rental dates & live catalog price check */}
      <Modal
        open={Boolean(reorderTarget)}
        onClose={() => setReorderTarget(null)}
        title={
          reorderTarget
            ? reorderTarget.mode === 'location'
              ? `Louer à nouveau · ${getDisplayPrimaryRef(reorderTarget)}`
              : `Racheter · ${getDisplayPrimaryRef(reorderTarget)}`
            : ''
        }
        size="md"
        footer={
          reorderTarget &&
          (() => {
            const isLoc = reorderTarget.mode === 'location';
            const startMs =
              isLoc && reorderStartDate
                ? new Date(`${reorderStartDate}T${reorderStartTime || '09:00'}:00`).getTime()
                : NaN;
            const endMs =
              isLoc && reorderEndDate
                ? new Date(`${reorderEndDate}T${reorderEndTime || '18:00'}:00`).getTime()
                : NaN;
            const datesValid =
              !isLoc || (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs);
            return (
              <>
                <button
                  type="button"
                  onClick={() => setReorderTarget(null)}
                  className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={!datesValid}
                  onClick={() => {
                    if (!onReorder || !reorderTarget) return;
                    if (isLoc) {
                      const rentalPeriod: RentalPeriod = {
                        startDate: reorderStartDate,
                        startTime: reorderStartTime || '09:00',
                        endDate: reorderEndDate,
                        endTime: reorderEndTime || '18:00',
                        endAtIso: new Date(endMs).toISOString(),
                        eventLocation: reorderLocation.trim() || undefined,
                      };
                      onReorder(reorderTarget, {rentalPeriod});
                    } else {
                      onReorder(reorderTarget);
                    }
                    setReorderTarget(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Confirmer et créer l’estimation
                </button>
              </>
            );
          })()
        }
      >
        {reorderTarget &&
          (() => {
            const isLoc = reorderTarget.mode === 'location';
            const comparison = computeReorderPriceComparison(reorderTarget);
            const startMs =
              isLoc && reorderStartDate
                ? new Date(`${reorderStartDate}T${reorderStartTime || '09:00'}:00`).getTime()
                : NaN;
            const endMs =
              isLoc && reorderEndDate
                ? new Date(`${reorderEndDate}T${reorderEndTime || '18:00'}:00`).getTime()
                : NaN;
            const datesValid =
              !isLoc || (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs);
            const durationHours = datesValid && isLoc ? Math.round((endMs - startMs) / 3_600_000) : 0;
            const durationDays = Math.floor(durationHours / 24);
            const remHours = durationHours % 24;
            const durationLabel =
              durationDays > 0
                ? `${durationDays} jour${durationDays > 1 ? 's' : ''}${remHours > 0 ? ` · ${remHours} h` : ''}`
                : `${Math.max(1, durationHours)} h`;

            return (
              <div className="space-y-4 text-xs">
                {isLoc && (
                  <div className="space-y-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3.5 dark:bg-white/[0.025]">
                    <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
                      <Calendar className="h-3.5 w-3.5 text-amber-500" />
                      Nouvelle période de location
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] text-[var(--muted)]">
                          Date de début
                        </label>
                        <input
                          type="date"
                          value={reorderStartDate}
                          onChange={(e) => setReorderStartDate(e.target.value)}
                          className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[var(--muted)]">
                          Heure de début
                        </label>
                        <input
                          type="time"
                          value={reorderStartTime}
                          onChange={(e) => setReorderStartTime(e.target.value)}
                          className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[var(--muted)]">
                          Date de fin
                        </label>
                        <input
                          type="date"
                          min={reorderStartDate || undefined}
                          value={reorderEndDate}
                          onChange={(e) => setReorderEndDate(e.target.value)}
                          className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[var(--muted)]">
                          Heure de fin
                        </label>
                        <input
                          type="time"
                          value={reorderEndTime}
                          onChange={(e) => setReorderEndTime(e.target.value)}
                          className="obs-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[11px] text-[var(--muted)]">
                        <MapPin className="h-3 w-3" />
                        Lieu / événement (optionnel)
                      </label>
                      <input
                        type="text"
                        value={reorderLocation}
                        onChange={(e) => setReorderLocation(e.target.value)}
                        placeholder="Ex. Palais des Congrès, Lyon"
                        className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    {datesValid ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <Clock className="h-3.5 w-3.5" />
                        Durée sélectionnée : {durationLabel}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700 dark:text-[#ffb3bc]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        La date et l’heure de fin doivent être postérieures au début.
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[11.5px] font-medium ${
                      comparison.hasPriceChanges
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {comparison.hasPriceChanges ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {comparison.hasPriceChanges
                        ? `Des tarifs ont évolué depuis votre précédente ${isLoc ? 'location' : 'commande'} : les tarifs actuels du catalogue seront appliqués.`
                        : `Tous les tarifs actuels du catalogue sont identiques à votre précédente ${isLoc ? 'location' : 'commande'}.`}
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
                    {comparison.lines.map((line) => {
                      const absPct = Math.abs(line.diffPercent).toFixed(
                        Math.abs(line.diffPercent) % 1 === 0 ? 0 : 1,
                      );
                      return (
                        <div
                          key={line.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--ink)]">
                              {line.quantity} × {line.name}
                            </p>
                            <p className="font-mono text-[10.5px] text-[var(--muted)]">
                              {line.reference}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 text-right">
                            <div className="font-mono tabular-nums">
                              {line.status !== 'same' && (
                                <span className="mr-1.5 text-[10.5px] text-[var(--muted)] line-through">
                                  {formatCurrency(line.oldSalePriceHT)}
                                </span>
                              )}
                              <span className="font-semibold text-[var(--ink)]">
                                {formatCurrency(line.newSalePriceHT)} HT
                              </span>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                line.status === 'up'
                                  ? 'bg-rose-500/12 text-rose-700 dark:text-[#ff9aa6]'
                                  : line.status === 'down'
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-500/10 text-[var(--muted)]'
                              }`}
                            >
                              {line.status === 'up'
                                ? `Hausse +${absPct} %`
                                : line.status === 'down'
                                  ? `Baisse -${absPct} %`
                                  : 'Inchangé'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-slate-900/[0.025] px-3.5 py-2.5 dark:bg-white/[0.03]">
                    <span className="text-[var(--muted)]">Nouveau total estimé</span>
                    <div className="text-right font-mono tabular-nums">
                      <span className="font-semibold text-[var(--ink)]">
                        {formatCurrency(comparison.newTotals.totalHT)} HT
                      </span>
                      <span className="mx-1.5 text-[var(--muted)]">·</span>
                      <span className="font-semibold text-amber-600 dark:text-amber-300">
                        {formatCurrency(comparison.newTotals.totalTTC)} TTC
                      </span>
                      {Math.abs(comparison.newTotals.totalTTC - comparison.oldTotals.totalTTC) >
                        0.01 && (
                        <div className="text-[10.5px] text-[var(--muted)] line-through">
                          Ancien : {formatCurrency(comparison.oldTotals.totalTTC)} TTC
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-[var(--muted)]">
                  Une nouvelle estimation en attente (EST) sera créée avec ces informations, sans
                  reprise des anciens paiements ni factures.
                </p>
              </div>
            );
          })()}
      </Modal>

      <RentalContractModal
        open={Boolean(contractModalTarget)}
        estimation={contractModalTarget?.estimation ?? null}
        autoDownload={contractModalTarget?.autoDownload ?? false}
        onClose={() => setContractModalTarget(null)}
      />

      <Modal
        open={Boolean(resignModalTarget)}
        onClose={() => {
          if (!resignBusy) setResignModalTarget(null);
        }}
        title={
          resignModalTarget?.contractResignRequested
            ? 'Re-signer le contrat de location'
            : 'Signer le contrat de location'
        }
        subtitle={
          resignModalTarget
            ? `Dossier ${getDisplayPrimaryRef(resignModalTarget)} · Signez ci-dessous pour valider votre contrat`
            : undefined
        }
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={resignBusy}
              onClick={() => setResignModalTarget(null)}
              className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={resignBusy || !resignSignatureDataUrl || !resignModalTarget}
              onClick={async () => {
                if (!resignModalTarget || !resignSignatureDataUrl) return;
                setResignBusy(true);
                try {
                  const token = getActiveSessionToken();
                  const headers: Record<string, string> = {
                    'Content-Type': 'application/json',
                  };
                  if (token) headers.Authorization = `Bearer ${token}`;
                  const res = await fetch(
                    `/api/estimation-new/orders/${encodeURIComponent(resignModalTarget.id)}/sign-contract`,
                    {
                      method: 'POST',
                      headers,
                      body: JSON.stringify({
                        signatureDataUrl: resignSignatureDataUrl,
                        signedBy: customer.name,
                      }),
                    },
                  );
                  if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    onNotifyToast?.(
                      err.error || 'Impossible d’enregistrer votre signature.',
                      'error',
                    );
                    return;
                  }
                  const data = await res.json().catch(() => ({}));
                  invalidateRentalContractCache(resignModalTarget.id);
                  const updatedOrder: Estimation = {
                    ...resignModalTarget,
                    contractSigned: true,
                    contractSignedAt: data.signedAt || new Date().toISOString(),
                    contractResignRequested: false,
                    rentalContract: data.rentalContract || {
                      ...(resignModalTarget.rentalContract || {}),
                      signedAt: data.signedAt || new Date().toISOString(),
                      signedBy: customer.name,
                      signatureDataUrl: resignSignatureDataUrl,
                    },
                  };
                  onOrderUpdated?.(updatedOrder);
                  onNotifyToast?.('Contrat de location signé avec succès.', 'success');
                  setResignModalTarget(null);
                } finally {
                  setResignBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {resignBusy ? 'Enregistrement…' : 'Valider ma signature'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {resignModalTarget?.contractResignRequested && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              L’équipe PixiaTech vous demande de renouveler votre signature pour ce contrat de location.
            </div>
          )}
          <div className="rounded-xl border border-[var(--line)] bg-white p-3 dark:bg-slate-950/60">
            <SignaturePad
              isValidated={Boolean(resignSignatureDataUrl)}
              onSave={(dataUrl) => setResignSignatureDataUrl(dataUrl)}
              onClear={() => setResignSignatureDataUrl(null)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
