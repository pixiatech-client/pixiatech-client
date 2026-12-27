export type PartnerLanguageCode = 'fr' | 'en' | 'zh';

export interface PartnerLanguageOption {
  code: PartnerLanguageCode;
  nativeLabel: string;
  shortLabel: string;
  intlLocale: string;
  flag: string;
}

/**
 * Centralized language registry for Supplier & Forwarder spaces.
 * To add a new language later, append an entry here and add its dictionary object
 * to `PARTNER_TRANSLATIONS` — no component changes required.
 */
export const PARTNER_LANGUAGES: readonly PartnerLanguageOption[] = [
  {code: 'fr', nativeLabel: 'Français', shortLabel: 'FR', intlLocale: 'fr-FR', flag: 'FR'},
  {code: 'en', nativeLabel: 'English', shortLabel: 'EN', intlLocale: 'en-GB', flag: 'EN'},
  {code: 'zh', nativeLabel: '中文（简体）', shortLabel: '中文', intlLocale: 'zh-CN', flag: 'ZH'},
];

export const DEFAULT_PARTNER_ACCOUNT_LANGUAGES: Record<string, PartnerLanguageCode> = {
  'sup-novaled': 'zh',
  'sup-euroscreen': 'en',
  'sup-lumipro': 'fr',
  'fwd-bollore': 'fr',
  'fwd-kuehne': 'en',
  'fwd-dhl': 'en',
};

export interface PartnerDictionary {
  // Header & switcher
  languageLabel: string;
  supplierAccountLabel: string;
  forwarderAccountLabel: string;
  contactLabel: string;
  notificationsLabel: string;
  lightModeLabel: string;
  darkModeLabel: string;
  searchSupplierPlaceholder: string;
  searchForwarderPlaceholder: string;
  externalLoginTitle: string;
  externalLoginSubtitle: string;
  // Tabs & cards
  tabToPrepare: string;
  tabReady: string;
  tabToPickup: string;
  tabInProgress: string;
  tabDeliveredWarehouse: string;
  tabArchive: string;
  // Common UI
  searchPlaceholder: string;
  filtersButton: string;
  openFullSheet: string;
  viewSheet: string;
  close: string;
  save: string;
  cancel: string;
  saveAndPickup: string;
  saving: string;
  pickup: string;
  markReady: string;
  markDeliveredWarehouse: string;
  inPrepAtSupplier: string;
  // Status labels
  statusOrder: string;
  statusInPreparation: string;
  statusReady: string;
  statusToPickup: string;
  statusPickedUp: string;
  statusInTransit: string;
  statusDeliveredWarehouse: string;
  statusReceiptConfirmed: string;
  // Logistics drawer
  logisticsTitle: string;
  carrierLabel: string;
  trackingNumberLabel: string;
  shippedDateLabel: string;
  expectedArrivalLabel: string;
  actualArrivalLabel: string;
  transitLabel: string;
  selectPlaceholder: string;
  currentPackagePosition: string;
  trackingSteps: string;
  noTrackingSteps: string;
  delayReasonRequired: string;
  forwarderMissingFieldsWarning: string;
  forwarderFooterHint: string;
  // Notification / email / SMS templates
  notifOrderAssignedTitle: string;
  notifOrderAssignedBody: string;
  notifPickupConfirmedTitle: string;
  notifPickupConfirmedBody: string;
  notifDeliveredWarehouseTitle: string;
  notifDeliveredWarehouseBody: string;
  notifDelayTitle: string;
  notifDelayBody: string;
  emailGreeting: string;
  smsPrefix: string;
  // Table / pagination
  photoCol: string;
  recipientCol: string;
  trackingCol: string;
  rentalPeriodCol: string;
  ordersCountLabel: string;
  noOrdersFound: string;
  noOrdersSubtitle: string;
  refresh: string;
  actionsCol: string;
  dossierCol: string;
  statusCol: string;
  createdCol: string;
  totalPurchaseCol: string;
  pageLabel: string;
  ofLabel: string;
  showingLabel: string;
  toLabel: string;
  onLabel: string;
  perPageLabel: string;
  prevPageLabel: string;
  nextPageLabel: string;
  resetFilters: string;
  sortLabel: string;
  // Accordion cards & actions
  logisticsCardTitle: string;
  productsCardTitle: string;
  supplierLabel: string;
  destinationLabel: string;
  expectedLabel: string;
  actualLabel: string;
  unassigned: string;
  unspecified: string;
  notShipped: string;
  pending: string;
  notShared: string;
  productDetailsNotShared: string;
  noProductLines: string;
  moreDetails: string;
  otherLines: string;
  updatedLabel: string;
  clientNoteLabel: string;
  internalNoteLabel: string;
  supplierInstructionsLabel: string;
  sitePhotoNotShared: string;
  enlargeProductPhoto: string;
  openChat: string;
  openTracking: string;
  downloadPdf: string;
  markInPrep: string;
  markPickedUp: string;
  markAllRead: string;
  noNotifications: string;
  readOnlyHint: string;
  // Status labels (extra)
  statusDeliveredClient: string;
  statusPending: string;
  statusReceived: string;
  statusArchived: string;
  // Admin history guarantee
  adminHistoryPrefix: string;
}

export const PARTNER_TRANSLATIONS: Record<PartnerLanguageCode, PartnerDictionary> = {
  fr: {
    languageLabel: 'Langue',
    supplierAccountLabel: 'Compte fournisseur',
    forwarderAccountLabel: 'Compte transitaire',
    contactLabel: 'Contact',
    notificationsLabel: 'Notifications',
    lightModeLabel: 'Passer en mode clair',
    darkModeLabel: 'Passer en mode sombre',
    searchSupplierPlaceholder: 'Rechercher un fournisseur…',
    searchForwarderPlaceholder: 'Rechercher un transitaire…',
    externalLoginTitle: 'Espace partenaire PixiaTech',
    externalLoginSubtitle: 'Sélectionnez votre langue avant de vous connecter.',
    tabToPrepare: 'À préparer',
    tabReady: 'Prêtes',
    tabToPickup: 'À récupérer',
    tabInProgress: 'En cours',
    tabDeliveredWarehouse: 'Livré à l’entrepôt',
    tabArchive: 'Archivées',
    searchPlaceholder: 'Rechercher par numéro, suivi, destination, référence…',
    filtersButton: 'Filtres',
    openFullSheet: 'Ouvrir la fiche complète',
    viewSheet: 'Consulter la fiche',
    close: 'Fermer',
    save: 'Enregistrer',
    cancel: 'Annuler',
    saveAndPickup: 'Enregistrer et récupérer',
    saving: 'Enregistrement…',
    pickup: 'Récupérer',
    markReady: 'Prête à être livrée',
    markDeliveredWarehouse: 'Livré à l’entrepôt',
    inPrepAtSupplier: 'En préparation chez le fournisseur',
    statusOrder: 'Commande',
    statusInPreparation: 'En préparation',
    statusReady: 'Prête',
    statusToPickup: 'À récupérer',
    statusPickedUp: 'Récupérée',
    statusInTransit: 'En transit',
    statusDeliveredWarehouse: 'Livrée à l’entrepôt',
    statusReceiptConfirmed: 'Réception confirmée',
    logisticsTitle: 'Logistique & livraisons',
    carrierLabel: 'Transporteur',
    trackingNumberLabel: 'N° de suivi',
    shippedDateLabel: 'Envoi',
    expectedArrivalLabel: 'Arrivée prévue',
    actualArrivalLabel: 'Arrivée réelle',
    transitLabel: 'Transit',
    selectPlaceholder: 'Sélectionner…',
    currentPackagePosition: 'Position actuelle du colis',
    trackingSteps: 'Étapes de suivi',
    noTrackingSteps: 'Aucune étape enregistrée.',
    delayReasonRequired: 'Cause du dépassement (obligatoire) *',
    forwarderMissingFieldsWarning:
      'Renseignez le numéro de suivi, la date de récupération et la date d’arrivée prévue avant de livrer à l’entrepôt.',
    forwarderFooterHint:
      'Chaque mise à jour de transport est enregistrée dans le suivi de commande.',
    notifOrderAssignedTitle: 'Nouvelle commande assignée — {ref}',
    notifOrderAssignedBody: 'La commande {ref} est prête à être consultée dans votre espace.',
    notifPickupConfirmedTitle: 'Enlèvement confirmé — {ref}',
    notifPickupConfirmedBody: 'La commande {ref} a été prise en charge.',
    notifDeliveredWarehouseTitle: 'Livré à l’entrepôt — {ref}',
    notifDeliveredWarehouseBody: 'La commande {ref} a été déposée à l’entrepôt.',
    notifDelayTitle: 'Retard signalé — {ref}',
    notifDelayBody: 'Nouvelle estimation pour {ref} : {detail}.',
    emailGreeting: 'Bonjour,',
    smsPrefix: 'PixiaTech',
    photoCol: 'Photo',
    recipientCol: 'Destinataire',
    trackingCol: 'Suivi',
    rentalPeriodCol: 'Période de location',
    ordersCountLabel: 'dossiers',
    noOrdersFound: 'Aucun dossier ne correspond à ce filtre.',
    noOrdersSubtitle: 'Ajustez la recherche ou les filtres actifs pour afficher vos dossiers.',
    refresh: 'Actualiser',
    actionsCol: 'Actions',
    dossierCol: 'Dossier',
    statusCol: 'Statut',
    createdCol: 'Créé le',
    totalPurchaseCol: 'Total achat HT',
    pageLabel: 'Page',
    ofLabel: 'sur',
    showingLabel: 'Affichage de',
    toLabel: 'à',
    onLabel: 'sur',
    perPageLabel: 'Par page',
    prevPageLabel: 'Page précédente',
    nextPageLabel: 'Page suivante',
    resetFilters: 'Réinitialiser',
    sortLabel: 'Trier',
    logisticsCardTitle: 'Logistique & livraison',
    productsCardTitle: 'Produits',
    supplierLabel: 'Fournisseur',
    destinationLabel: 'Destination',
    expectedLabel: 'Prévue',
    actualLabel: 'Effective',
    unassigned: 'Non assigné',
    unspecified: 'Non précisée',
    notShipped: 'Non expédié',
    pending: 'En attente',
    notShared: 'Non partagé',
    productDetailsNotShared: 'Détail produits non partagé',
    noProductLines: 'Aucune ligne produit.',
    moreDetails: 'Plus de détails',
    otherLines: 'autre(s) ligne(s)',
    updatedLabel: 'Maj',
    clientNoteLabel: 'Note client',
    internalNoteLabel: 'Note interne',
    supplierInstructionsLabel: 'Instructions fournisseur',
    sitePhotoNotShared: 'Photo du site non partagée',
    enlargeProductPhoto: 'Agrandir la photo du produit',
    openChat: 'Discussion',
    openTracking: 'Suivi transport',
    downloadPdf: 'Télécharger PDF',
    markInPrep: 'En préparation',
    markPickedUp: 'Enlever / Récupérer',
    markAllRead: 'Tout marquer lu',
    noNotifications: 'Aucune notification.',
    readOnlyHint: 'Consultation en lecture seule.',
    statusDeliveredClient: 'Livrée au client',
    statusPending: 'En attente',
    statusReceived: 'Reçue',
    statusArchived: 'Archivée',
    adminHistoryPrefix: 'Historique (FR)',
  },
  en: {
    languageLabel: 'Language',
    supplierAccountLabel: 'Supplier account',
    forwarderAccountLabel: 'Forwarder account',
    contactLabel: 'Contact',
    notificationsLabel: 'Notifications',
    lightModeLabel: 'Switch to light mode',
    darkModeLabel: 'Switch to dark mode',
    searchSupplierPlaceholder: 'Search supplier…',
    searchForwarderPlaceholder: 'Search forwarder…',
    externalLoginTitle: 'PixiaTech Partner Portal',
    externalLoginSubtitle: 'Select your language before signing in.',
    tabToPrepare: 'To prepare',
    tabReady: 'Ready',
    tabToPickup: 'To pick up',
    tabInProgress: 'In progress',
    tabDeliveredWarehouse: 'Delivered to warehouse',
    tabArchive: 'Archived',
    searchPlaceholder: 'Search by order number, tracking, destination, reference…',
    filtersButton: 'Filters',
    openFullSheet: 'Open full sheet',
    viewSheet: 'View order sheet',
    close: 'Close',
    save: 'Save',
    cancel: 'Cancel',
    saveAndPickup: 'Save & pick up',
    saving: 'Saving…',
    pickup: 'Pick up',
    markReady: 'Ready for pickup',
    markDeliveredWarehouse: 'Delivered to warehouse',
    inPrepAtSupplier: 'In preparation at supplier',
    statusOrder: 'Order',
    statusInPreparation: 'In preparation',
    statusReady: 'Ready',
    statusToPickup: 'To pick up',
    statusPickedUp: 'Picked up',
    statusInTransit: 'In transit',
    statusDeliveredWarehouse: 'Delivered to warehouse',
    statusReceiptConfirmed: 'Receipt confirmed',
    logisticsTitle: 'Logistics & deliveries',
    carrierLabel: 'Carrier',
    trackingNumberLabel: 'Tracking no.',
    shippedDateLabel: 'Shipped',
    expectedArrivalLabel: 'Expected arrival',
    actualArrivalLabel: 'Actual arrival',
    transitLabel: 'Transit',
    selectPlaceholder: 'Select…',
    currentPackagePosition: 'Current shipment status',
    trackingSteps: 'Tracking steps',
    noTrackingSteps: 'No tracking updates yet.',
    delayReasonRequired: 'Delay reason (required) *',
    forwarderMissingFieldsWarning:
      'Enter tracking number, pickup date, and expected arrival date before marking delivered to warehouse.',
    forwarderFooterHint: 'Every transport update is recorded in the order timeline.',
    notifOrderAssignedTitle: 'New order assigned — {ref}',
    notifOrderAssignedBody: 'Order {ref} is now available in your portal.',
    notifPickupConfirmedTitle: 'Pickup confirmed — {ref}',
    notifPickupConfirmedBody: 'Order {ref} has been picked up from factory.',
    notifDeliveredWarehouseTitle: 'Delivered to warehouse — {ref}',
    notifDeliveredWarehouseBody: 'Order {ref} has arrived at the PixiaTech warehouse.',
    notifDelayTitle: 'Delay reported — {ref}',
    notifDelayBody: 'Updated schedule for {ref}: {detail}.',
    emailGreeting: 'Hello,',
    smsPrefix: 'PixiaTech',
    photoCol: 'Photo',
    recipientCol: 'Recipient',
    trackingCol: 'Tracking',
    rentalPeriodCol: 'Rental period',
    ordersCountLabel: 'orders',
    noOrdersFound: 'No orders match this filter.',
    noOrdersSubtitle: 'Adjust your search or active filters to display your orders.',
    refresh: 'Refresh',
    actionsCol: 'Actions',
    dossierCol: 'Order',
    statusCol: 'Status',
    createdCol: 'Created',
    totalPurchaseCol: 'Purchase total excl. VAT',
    pageLabel: 'Page',
    ofLabel: 'of',
    showingLabel: 'Showing',
    toLabel: 'to',
    onLabel: 'of',
    perPageLabel: 'Per page',
    prevPageLabel: 'Previous page',
    nextPageLabel: 'Next page',
    resetFilters: 'Reset',
    sortLabel: 'Sort',
    logisticsCardTitle: 'Logistics & delivery',
    productsCardTitle: 'Products',
    supplierLabel: 'Supplier',
    destinationLabel: 'Destination',
    expectedLabel: 'Expected',
    actualLabel: 'Actual',
    unassigned: 'Unassigned',
    unspecified: 'Unspecified',
    notShipped: 'Not shipped',
    pending: 'Pending',
    notShared: 'Not shared',
    productDetailsNotShared: 'Product details not shared',
    noProductLines: 'No product lines.',
    moreDetails: 'More details',
    otherLines: 'other line(s)',
    updatedLabel: 'Updated',
    clientNoteLabel: 'Client note',
    internalNoteLabel: 'Internal note',
    supplierInstructionsLabel: 'Supplier instructions',
    sitePhotoNotShared: 'Site photo not shared',
    enlargeProductPhoto: 'Enlarge product photo',
    openChat: 'Messages',
    openTracking: 'Transport tracking',
    downloadPdf: 'Download PDF',
    markInPrep: 'In preparation',
    markPickedUp: 'Confirm pickup',
    markAllRead: 'Mark all read',
    noNotifications: 'No notifications.',
    readOnlyHint: 'Read-only view.',
    statusDeliveredClient: 'Delivered to client',
    statusPending: 'Pending',
    statusReceived: 'Received',
    statusArchived: 'Archived',
    adminHistoryPrefix: 'Historique (FR)',
  },
  zh: {
    languageLabel: '语言',
    supplierAccountLabel: '供应商账号',
    forwarderAccountLabel: '货代账号',
    contactLabel: '联系人',
    notificationsLabel: '通知',
    lightModeLabel: '切换为浅色模式',
    darkModeLabel: '切换为深色模式',
    searchSupplierPlaceholder: '搜索供应商…',
    searchForwarderPlaceholder: '搜索货代…',
    externalLoginTitle: 'PixiaTech 合作伙伴门户',
    externalLoginSubtitle: '登录前请选择您的显示语言。',
    tabToPrepare: '待备货',
    tabReady: '已备妥',
    tabToPickup: '待提货',
    tabInProgress: '运输中',
    tabDeliveredWarehouse: '已送达仓库',
    tabArchive: '已归档',
    searchPlaceholder: '按订单号、运单号、目的地或参考号搜索…',
    filtersButton: '筛选',
    openFullSheet: '打开完整订单',
    viewSheet: '查看订单详情',
    close: '关闭',
    save: '保存',
    cancel: '取消',
    saveAndPickup: '保存并确认提货',
    saving: '保存中…',
    pickup: '确认提货',
    markReady: '已备妥待提',
    markDeliveredWarehouse: '已送达仓库',
    inPrepAtSupplier: '供应商备货中',
    statusOrder: '订单',
    statusInPreparation: '备货中',
    statusReady: '已备妥',
    statusToPickup: '待提货',
    statusPickedUp: '已提货',
    statusInTransit: '运输中',
    statusDeliveredWarehouse: '已送达仓库',
    statusReceiptConfirmed: '已确认收货',
    logisticsTitle: '物流与配送',
    carrierLabel: '承运商',
    trackingNumberLabel: '运单号',
    shippedDateLabel: '发货日期',
    expectedArrivalLabel: '预计到达',
    actualArrivalLabel: '实际到达',
    transitLabel: '运输天数',
    selectPlaceholder: '请选择…',
    currentPackagePosition: '当前货物状态',
    trackingSteps: '物流跟踪记录',
    noTrackingSteps: '暂无跟踪记录。',
    delayReasonRequired: '延误原因（必填）*',
    forwarderMissingFieldsWarning: '在标记送达仓库前，请填写运单号、提货日期及预计到达日期。',
    forwarderFooterHint: '每次物流更新都会记录在订单跟踪历史中。',
    notifOrderAssignedTitle: '新订单已分配 — {ref}',
    notifOrderAssignedBody: '订单 {ref} 已可在您的门户中查看。',
    notifPickupConfirmedTitle: '提货已确认 — {ref}',
    notifPickupConfirmedBody: '订单 {ref} 已从工厂提货。',
    notifDeliveredWarehouseTitle: '已送达仓库 — {ref}',
    notifDeliveredWarehouseBody: '订单 {ref} 已送达 PixiaTech 仓库。',
    notifDelayTitle: '延误通知 — {ref}',
    notifDelayBody: '订单 {ref} 新计划：{detail}。',
    emailGreeting: '您好，',
    smsPrefix: 'PixiaTech',
    photoCol: '图片',
    recipientCol: '收货方',
    trackingCol: '物流跟踪',
    rentalPeriodCol: '租赁周期',
    ordersCountLabel: '个订单',
    noOrdersFound: '没有符合筛选条件的订单。',
    noOrdersSubtitle: '请调整搜索词或当前筛选条件以查看订单。',
    refresh: '刷新',
    actionsCol: '操作',
    dossierCol: '订单号',
    statusCol: '状态',
    createdCol: '创建时间',
    totalPurchaseCol: '采购总额（不含税）',
    pageLabel: '第',
    ofLabel: '页 / 共',
    showingLabel: '显示第',
    toLabel: '至',
    onLabel: '条，共',
    perPageLabel: '每页条数',
    prevPageLabel: '上一页',
    nextPageLabel: '下一页',
    resetFilters: '重置筛选',
    sortLabel: '排序',
    logisticsCardTitle: '物流与配送',
    productsCardTitle: '产品清单',
    supplierLabel: '供应商',
    destinationLabel: '目的地',
    expectedLabel: '预计',
    actualLabel: '实际',
    unassigned: '未分配',
    unspecified: '未指定',
    notShipped: '未发货',
    pending: '待处理',
    notShared: '未共享',
    productDetailsNotShared: '产品明细未共享',
    noProductLines: '暂无产品明细。',
    moreDetails: '更多详情',
    otherLines: '项其他明细',
    updatedLabel: '更新于',
    clientNoteLabel: '客户备注',
    internalNoteLabel: '内部备注',
    supplierInstructionsLabel: '供应商说明',
    sitePhotoNotShared: '现场照片未共享',
    enlargeProductPhoto: '放大查看产品图片',
    openChat: '沟通消息',
    openTracking: '物流跟踪',
    downloadPdf: '下载 PDF',
    markInPrep: '标记备货中',
    markPickedUp: '确认提货',
    markAllRead: '全部标记已读',
    noNotifications: '暂无通知。',
    readOnlyHint: '只读视图。',
    statusDeliveredClient: '已送达客户',
    statusPending: '待处理',
    statusReceived: '已收货',
    statusArchived: '已归档',
    adminHistoryPrefix: 'Historique (FR)',
  },
};

export function normalizePartnerLanguage(raw?: string | null): PartnerLanguageCode {
  if (!raw) return 'fr';
  const low = raw.trim().toLowerCase();
  if (low === 'zh' || low.startsWith('zh-')) return 'zh';
  if (low === 'en' || low.startsWith('en-')) return 'en';
  return 'fr';
}

export function getPartnerDictionary(lang?: PartnerLanguageCode | string | null): PartnerDictionary {
  return PARTNER_TRANSLATIONS[normalizePartnerLanguage(lang)];
}

export function getPartnerLanguageOption(
  lang?: PartnerLanguageCode | string | null,
): PartnerLanguageOption {
  const code = normalizePartnerLanguage(lang);
  return PARTNER_LANGUAGES.find((o) => o.code === code) ?? PARTNER_LANGUAGES[0];
}

export function formatPartnerTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : `{${key}}`,
  );
}

export function formatPartnerDate(
  isoOrYmd?: string | null,
  lang: PartnerLanguageCode = 'fr',
): string {
  if (!isoOrYmd) return '—';
  const raw = String(isoOrYmd).trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const opt = getPartnerLanguageOption(lang);
  return parsed.toLocaleDateString(opt.intlLocale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPartnerCurrency(
  amount: number,
  lang: PartnerLanguageCode = 'fr',
  currency = 'EUR',
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const opt = getPartnerLanguageOption(lang);
  return new Intl.NumberFormat(opt.intlLocale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function translatePartnerTabLabel(tabId: string, lang: PartnerLanguageCode): string {
  const d = getPartnerDictionary(lang);
  switch (tabId) {
    case 'a_preparer':
      return d.tabToPrepare;
    case 'prete':
      return d.tabReady;
    case 'a_recuperer':
      return d.tabToPickup;
    case 'en_cours':
      return d.tabInProgress;
    case 'livre_entrepot':
      return d.tabDeliveredWarehouse;
    case 'archive':
      return d.tabArchive;
    default:
      return tabId;
  }
}

export function translatePartnerStatusLabel(
  frenchLabel: string,
  lang: PartnerLanguageCode,
): string {
  if (lang === 'fr') return frenchLabel;
  const d = getPartnerDictionary(lang);
  const map: Record<string, string> = {
    'Commande': d.statusOrder,
    'En attente': d.statusPending,
    'En préparation': d.statusInPreparation,
    'En préparation chez le fournisseur': d.inPrepAtSupplier,
    'Prête': d.statusReady,
    'Prête à être livrée': d.markReady,
    'Prête à récupérer': d.statusReady,
    'Prête à partir': lang === 'en' ? 'Ready to ship' : '待发货',
    'À récupérer': d.statusToPickup,
    'Récupérée': d.statusPickedUp,
    'En transit': d.statusInTransit,
    'En livraison': d.statusInTransit,
    'Expédiée': lang === 'en' ? 'Shipped' : '已发货',
    'Livrée à l’entrepôt': d.statusDeliveredWarehouse,
    'Livré à l’entrepôt': d.statusDeliveredWarehouse,
    'Livré': d.statusDeliveredWarehouse,
    'Livrée': d.statusDeliveredWarehouse,
    'Livrée au client': d.statusDeliveredClient,
    'Livraison client': lang === 'en' ? 'Client delivery' : '客户配送',
    'Réception confirmée': d.statusReceiptConfirmed,
    'Reçue': d.statusReceived,
    'Reçu': d.statusReceived,
    'Réceptionnée': d.statusReceived,
    'Réceptionné': d.statusReceived,
    'Contrôlé': lang === 'en' ? 'Checked' : '已质检',
    'À préparer': d.tabToPrepare,
    'Prêtes': d.tabReady,
    'En cours': d.tabInProgress,
    'Archivée': d.statusArchived,
    'Archivées': d.tabArchive,
    'Archivé': d.statusArchived,
    'Traité': lang === 'en' ? 'Processed' : '已处理',
    'Traitée': lang === 'en' ? 'Processed' : '已处理',
    'Retourné': lang === 'en' ? 'Returned' : '已退回',
    'Retournée': lang === 'en' ? 'Returned' : '已退回',
    'Fournisseur': lang === 'en' ? 'Supplier' : '供应商',
    'Transitaire': lang === 'en' ? 'Forwarder' : '货代',
    'Entrepôt': lang === 'en' ? 'Warehouse' : '仓库',
    'Corbeille': lang === 'en' ? 'Trash' : '回收站',
    'Loué': lang === 'en' ? 'Rented' : '租赁中',
    'Retour': lang === 'en' ? 'Return' : '已归还',
    'Payé': lang === 'en' ? 'Paid' : '已支付',
    'Payée': lang === 'en' ? 'Paid' : '已支付',
    'Payé en totalité': lang === 'en' ? 'Paid in full' : '已全额支付',
    'Acompte payé': lang === 'en' ? 'Deposit paid' : '已付定金',
    'Acompte encaissé': lang === 'en' ? 'Deposit received' : '已收定金',
    'Non payé': lang === 'en' ? 'Unpaid' : '未支付',
    'Non demandé': lang === 'en' ? 'Not requested' : '未发起',
    'Partiel': lang === 'en' ? 'Partial' : '部分支付',
    'Paiement déclaré': lang === 'en' ? 'Payment declared' : '已申报付款',
    'À vérifier': lang === 'en' ? 'To verify' : '待核验',
    'Remboursé': lang === 'en' ? 'Refunded' : '已退款',
    'En échec': lang === 'en' ? 'Failed' : '支付失败',
    'Expiré': lang === 'en' ? 'Expired' : '已过期',
    'Expirée': lang === 'en' ? 'Expired' : '已过期',
    'Manuel': lang === 'en' ? 'Manual' : '手动',
    'Configurateur': lang === 'en' ? 'Configurator' : '配置器',
    'Boutique': lang === 'en' ? 'Store' : '商城',
    'Robot': lang === 'en' ? 'Bot' : '机器人',
    'Vérifié': lang === 'en' ? 'Verified' : '已认证',
    'Non vérifié': lang === 'en' ? 'Unverified' : '未认证',
    'Moi': lang === 'en' ? 'Me' : '我',
  };
  return map[frenchLabel] ?? frenchLabel;
}

/**
 * Guarantees Admin history entries always remain in French regardless of partner language.
 */
export function buildFrenchAdminHistoryNote(
  event: 'pickup' | 'delivered_warehouse' | 'ready' | 'delay' | 'language_changed',
  vars: Record<string, string | number>,
): string {
  switch (event) {
    case 'pickup':
      return formatPartnerTemplate(
        'Enlèvement confirmé chez l’usine par {actor} ({ref}).',
        vars,
      );
    case 'delivered_warehouse':
      return formatPartnerTemplate(
        'Livraison confirmée à l’entrepôt PixiaTech par {actor} ({ref}).',
        vars,
      );
    case 'ready':
      return formatPartnerTemplate(
        'Commande marquée prête par le fournisseur {actor} ({ref}).',
        vars,
      );
    case 'delay':
      return formatPartnerTemplate(
        'Retard signalé par {actor} sur {ref} : {reason}.',
        vars,
      );
    case 'language_changed':
      return formatPartnerTemplate(
        'Langue du compte {account} définie sur {language}.',
        vars,
      );
  }
}

export function getPartnerNotificationPayload(
  event: 'assigned' | 'pickup' | 'delivered_warehouse' | 'delay',
  lang: PartnerLanguageCode,
  vars: {ref: string; detail?: string},
): {title: string; body: string; sms: string; emailSubject: string; emailBody: string} {
  const d = getPartnerDictionary(lang);
  const templateVars = {ref: vars.ref, detail: vars.detail ?? ''};
  let title = '';
  let body = '';
  if (event === 'assigned') {
    title = formatPartnerTemplate(d.notifOrderAssignedTitle, templateVars);
    body = formatPartnerTemplate(d.notifOrderAssignedBody, templateVars);
  } else if (event === 'pickup') {
    title = formatPartnerTemplate(d.notifPickupConfirmedTitle, templateVars);
    body = formatPartnerTemplate(d.notifPickupConfirmedBody, templateVars);
  } else if (event === 'delivered_warehouse') {
    title = formatPartnerTemplate(d.notifDeliveredWarehouseTitle, templateVars);
    body = formatPartnerTemplate(d.notifDeliveredWarehouseBody, templateVars);
  } else {
    title = formatPartnerTemplate(d.notifDelayTitle, templateVars);
    body = formatPartnerTemplate(d.notifDelayBody, templateVars);
  }
  return {
    title,
    body,
    sms: `${d.smsPrefix}: ${body}`,
    emailSubject: title,
    emailBody: `${d.emailGreeting}\n\n${body}\n\nPixiaTech`,
  };
}
