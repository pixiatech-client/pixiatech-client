import type {PartnerLanguageCode} from './partnerI18n';

export type AppLang = PartnerLanguageCode;

export interface AppLanguageOption {
  code: AppLang;
  nativeLabel: string;
  shortLabel: string;
  intlLocale: string;
}

export const APP_LANGUAGES: readonly AppLanguageOption[] = [
  {code: 'fr', nativeLabel: 'Français', shortLabel: 'FR', intlLocale: 'fr-FR'},
  {code: 'en', nativeLabel: 'English', shortLabel: 'EN', intlLocale: 'en-GB'},
  {code: 'zh', nativeLabel: '中文（简体）', shortLabel: '中文', intlLocale: 'zh-CN'},
];

export const APP_LANG_STORAGE_KEY = 'pixiatech_app_lang';

export function normalizeAppLang(raw?: string | null): AppLang {
  if (!raw) return 'fr';
  const low = raw.trim().toLowerCase();
  if (low === 'zh' || low.startsWith('zh-')) return 'zh';
  if (low === 'en' || low.startsWith('en-')) return 'en';
  return 'fr';
}

export interface AppDictionary {
  // Header & navigation
  newQuote: string;
  roleSwitcherAria: string;
  modeSale: string;
  modeRental: string;
  accountCommercial: string;
  accountSupplier: string;
  accountForwarder: string;
  accountClient: string;
  contact: string;
  searchCommercial: string;
  searchSupplier: string;
  searchForwarder: string;
  searchClient: string;
  customers: string;
  auditLog: string;
  settings: string;
  notifications: string;
  unread: string;
  testMode: string;
  reset: string;
  lightMode: string;
  darkMode: string;
  visualTheme: string;
  languageLabel: string;
  // Rental end alert
  rentalEnd: string;
  overdue: string;
  todayLabel: string;
  tomorrowLabel: string;
  // Page header & KPIs
  loading: string;
  orderSingular: string;
  orderPlural: string;
  emptyTrash: string;
  refresh: string;
  totalHT: string;
  exclTax: string;
  amountTTC: string;
  inclTax: string;
  selectionHT: string;
  selectionTTC: string;
  filtered: string;
  onWord: string;
  excludingTestOrders: string;
  // Overview panel
  overview: string;
  show: string;
  hide: string;
  filterLabel: string;
  clearFilter: string;
  // Search, filters, sub-filters
  searchPlaceholder: string;
  searchAria: string;
  clearSearch: string;
  filters: string;
  all: string;
  received: string;
  checked: string;
  // Extendable filter bars
  paymentGroup: string;
  dossierGroup: string;
  balancePaymentGroup: string;
  deliveryGroup: string;
  resetFilters: string;
  // Table headers & cell labels
  photoCol: string;
  dossierCol: string;
  clientCol: string;
  recipientCol: string;
  trackingCol: string;
  rentalPeriodCol: string;
  statusCol: string;
  createdCol: string;
  totalClientCol: string;
  totalPurchaseCol: string;
  actionsCol: string;
  meLabel: string;
  verifiedLabel: string;
  unverifiedLabel: string;
  expectedShort: string;
  receivedShort: string;
  noOrdersFound: string;
  noOrdersSubtitle: string;
  // Pagination
  showing: string;
  toWord: string;
  ofWord: string;
  perPage: string;
  pageLabel: string;
  prevPage: string;
  nextPage: string;
  // Warehouse drawer
  warehouseCard1Title: string;
  warehouseCard1Sub: string;
  warehouseCard2Title: string;
  warehouseCard2Sub: string;
  warehouseCard3Title: string;
  warehouseCard3Sub: string;
  warehouseCard4Title: string;
  warehouseCard5Title: string;
  warehouseCard5Sub: string;
  expectedReceipt: string;
  actualReceipt: string;
  editDate: string;
  promisedDateToClient: string;
  deliveryTimeWindow: string;
  fromTime: string;
  toTime: string;
  reasonForChange: string;
  saveDate: string;
  cancel: string;
  save: string;
  close: string;
  addShipment: string;
  mainDelivery: string;
  downloadPdf: string;
  print: string;
  carrier: string;
  clientTrackingNo: string;
  finalDeliveryAddress: string;
  plannedDelivery: string;
  edit: string;
  signedSlipPhoto: string;
  deliveredGoodsPhoto: string;
  remainingBalanceTTC: string;
  fullBilling: string;
  reportIssue: string;
  proofOfflineTitle: string;
  proofConfirmedBadge: string;
  proofToVerifyBadge: string;
  proofConfirmedHint: string;
  proofMaskedHint: string;
  verifyCode: string;
  codeSentValidated: string;
  codeVerifiedMatch: string;
  codeMaskedUntilValidated: string;
  deliveryConfirmedByClientOn: string;
  deliveryConfirmedOfflineOn: string;
  // Client menu & portal
  clientPortalTitle: string;
  visitWebsite: string;
  dashboard: string;
  myOrders: string;
  myInvoices: string;
  disputesClaims: string;
  accountSettings: string;
  directSignIn: string;
  signOut: string;
  openDispute: string;
  estimates: string;
  inProgress: string;
  documentsInvoices: string;
  allOrders: string;
  inTransit: string;
  deliveredArchived: string;
  noRecentNotifications: string;
}

export const APP_DICTIONARY: Record<AppLang, AppDictionary> = {
  fr: {
    newQuote: 'Nouveau devis',
    roleSwitcherAria: 'Sélecteur de rôle',
    modeSale: 'Vente',
    modeRental: 'Location',
    accountCommercial: 'Compte commercial',
    accountSupplier: 'Compte fournisseur',
    accountForwarder: 'Compte transitaire',
    accountClient: 'Client connecté',
    contact: 'Contact',
    searchCommercial: 'Rechercher un commercial…',
    searchSupplier: 'Rechercher un fournisseur…',
    searchForwarder: 'Rechercher un transitaire…',
    searchClient: 'Rechercher un client…',
    customers: 'Clients',
    auditLog: 'Journal',
    settings: 'Paramètres',
    notifications: 'Notifications',
    unread: 'non lues',
    testMode: 'Mode test',
    reset: 'Réinitialiser',
    lightMode: 'Passer en mode clair',
    darkMode: 'Passer en mode sombre',
    visualTheme: 'Style de l’interface',
    languageLabel: 'Langue de l’application',
    rentalEnd: 'Fin de location',
    overdue: 'En retard',
    todayLabel: 'Aujourd’hui',
    tomorrowLabel: 'Demain',
    loading: 'Chargement',
    orderSingular: 'dossier',
    orderPlural: 'dossiers',
    emptyTrash: 'Vider la corbeille',
    refresh: 'Actualiser',
    totalHT: 'Total HT',
    exclTax: 'Hors taxes',
    amountTTC: 'Montant TTC',
    inclTax: 'Toutes taxes comprises',
    selectionHT: 'Sélection HT',
    selectionTTC: 'Sélection TTC',
    filtered: 'filtré',
    onWord: 'sur',
    excludingTestOrders: 'Hors {n} dossier(s) test',
    overview: 'Vue d’ensemble',
    show: 'Afficher',
    hide: 'Masquer',
    filterLabel: 'Filtre',
    clearFilter: 'Effacer le filtre',
    searchPlaceholder: 'Rechercher par numéro, client, suivi, destination, référence…',
    searchAria: 'Rechercher un dossier',
    clearSearch: 'Effacer la recherche',
    filters: 'Filtres',
    all: 'Tous',
    received: 'Réceptionné',
    checked: 'Contrôlé',
    paymentGroup: 'Paiement',
    dossierGroup: 'Dossier',
    balancePaymentGroup: 'Paiement du solde',
    deliveryGroup: 'Livraison',
    resetFilters: 'Réinitialiser',
    photoCol: 'Photo',
    dossierCol: 'Dossier',
    clientCol: 'Client',
    recipientCol: 'Destinataire',
    trackingCol: 'Suivi',
    rentalPeriodCol: 'Période de location',
    statusCol: 'Statut',
    createdCol: 'Créé le',
    totalClientCol: 'Total client',
    totalPurchaseCol: 'Total achat HT',
    actionsCol: 'Actions',
    meLabel: 'Moi',
    verifiedLabel: 'Vérifié',
    unverifiedLabel: 'Non vérifié',
    expectedShort: 'Prévu',
    receivedShort: 'Reçu',
    noOrdersFound: 'Aucun dossier ne correspond à ce filtre.',
    noOrdersSubtitle: 'Ajustez la recherche ou les filtres actifs pour afficher vos dossiers.',
    showing: 'Affichage de',
    toWord: 'à',
    ofWord: 'sur',
    perPage: 'Par page',
    pageLabel: 'Page',
    prevPage: 'Page précédente',
    nextPage: 'Page suivante',
    warehouseCard1Title: '1. Réception à l’entrepôt',
    warehouseCard1Sub: 'Dates attendues et effectives de réception physique',
    warehouseCard2Title: '2. Promesse au client',
    warehouseCard2Sub: 'Date unique visible par le client',
    warehouseCard3Title: '3. Paiement du solde',
    warehouseCard3Sub: 'Deuxième tranche (solde restant avant expédition)',
    warehouseCard4Title: '4. Expéditions client',
    warehouseCard5Title: '5. Problème à l’arrivée',
    warehouseCard5Sub: 'Bloque la demande automatique de solde et la livraison',
    expectedReceipt: 'Réception prévue',
    actualReceipt: 'Réception réelle',
    editDate: 'Modifier la date',
    promisedDateToClient: 'Date promise au client',
    deliveryTimeWindow: 'Créneau horaire de livraison',
    fromTime: 'De',
    toTime: 'À',
    reasonForChange: 'Motif du changement *',
    saveDate: 'Enregistrer la date',
    cancel: 'Annuler',
    save: 'Enregistrer',
    close: 'Fermer',
    addShipment: 'Ajouter une expédition',
    mainDelivery: 'Livraison principale',
    downloadPdf: 'Télécharger en PDF',
    print: 'Imprimer',
    carrier: 'Transporteur',
    clientTrackingNo: 'N° de suivi client',
    finalDeliveryAddress: 'Adresse de livraison finale',
    plannedDelivery: 'Livraison prévue',
    edit: 'Modifier',
    signedSlipPhoto: 'Photo du bon signé',
    deliveredGoodsPhoto: 'Photo du matériel livré',
    remainingBalanceTTC: 'Solde restant TTC',
    fullBilling: 'Facturation complète',
    reportIssue: 'Signaler un problème',
    proofOfflineTitle: 'Preuve de livraison — Code hors ligne (secours)',
    proofConfirmedBadge: 'Livraison confirmée',
    proofToVerifyBadge: 'À vérifier',
    proofConfirmedHint:
      'La livraison est confirmée. Utilisez le code validé ci-dessous pour le comparer avec le bon papier signé.',
    proofMaskedHint:
      'Le code à 6 chiffres reste masqué tant que la livraison n’est pas validée. Saisissez le code recopié du bon papier pour le vérifier.',
    verifyCode: 'Vérifier le code',
    codeSentValidated: 'Code envoyé & validé :',
    codeVerifiedMatch: 'Code vérifié conforme',
    codeMaskedUntilValidated: 'masqué jusqu’à validation.',
    deliveryConfirmedByClientOn: 'Livraison confirmée par le client le',
    deliveryConfirmedOfflineOn: 'Livraison confirmée (code papier) le',
    clientPortalTitle: 'Espace client',
    visitWebsite: 'Accéder au site',
    dashboard: 'Tableau de bord',
    myOrders: 'Mes commandes',
    myInvoices: 'Mes factures',
    disputesClaims: 'Litiges & Réclamations',
    accountSettings: 'Paramètres du compte',
    directSignIn: 'Connexion directe…',
    signOut: 'Déconnexion',
    openDispute: 'Ouvrir un litige',
    estimates: 'Estimations',
    inProgress: 'En cours',
    documentsInvoices: 'Documents & factures',
    allOrders: 'Toutes les commandes',
    inTransit: 'En cours d’acheminement',
    deliveredArchived: 'Livrées / Archivées',
    noRecentNotifications: 'Aucune notification récente.',
  },
  en: {
    newQuote: 'New quote',
    roleSwitcherAria: 'Role switcher',
    modeSale: 'Sales',
    modeRental: 'Rental',
    accountCommercial: 'Sales account',
    accountSupplier: 'Supplier account',
    accountForwarder: 'Forwarder account',
    accountClient: 'Signed-in client',
    contact: 'Contact',
    searchCommercial: 'Search sales rep…',
    searchSupplier: 'Search supplier…',
    searchForwarder: 'Search forwarder…',
    searchClient: 'Search client…',
    customers: 'Clients',
    auditLog: 'Audit log',
    settings: 'Settings',
    notifications: 'Notifications',
    unread: 'unread',
    testMode: 'Test mode',
    reset: 'Reset',
    lightMode: 'Switch to light mode',
    darkMode: 'Switch to dark mode',
    visualTheme: 'Interface style',
    languageLabel: 'Application language',
    rentalEnd: 'Rental end',
    overdue: 'Overdue',
    todayLabel: 'Today',
    tomorrowLabel: 'Tomorrow',
    loading: 'Loading',
    orderSingular: 'order',
    orderPlural: 'orders',
    emptyTrash: 'Empty trash',
    refresh: 'Refresh',
    totalHT: 'Total excl. VAT',
    exclTax: 'Excluding tax',
    amountTTC: 'Total incl. VAT',
    inclTax: 'All taxes included',
    selectionHT: 'Selection excl. VAT',
    selectionTTC: 'Selection incl. VAT',
    filtered: 'filtered',
    onWord: 'of',
    excludingTestOrders: 'Excl. {n} test order(s)',
    overview: 'Overview',
    show: 'Show',
    hide: 'Hide',
    filterLabel: 'Filter',
    clearFilter: 'Clear filter',
    searchPlaceholder: 'Search by number, client, tracking, destination, reference…',
    searchAria: 'Search orders',
    clearSearch: 'Clear search',
    filters: 'Filters',
    all: 'All',
    received: 'Received',
    checked: 'Checked',
    paymentGroup: 'Payment',
    dossierGroup: 'File',
    balancePaymentGroup: 'Balance payment',
    deliveryGroup: 'Delivery',
    resetFilters: 'Reset',
    photoCol: 'Photo',
    dossierCol: 'Order',
    clientCol: 'Client',
    recipientCol: 'Recipient',
    trackingCol: 'Tracking',
    rentalPeriodCol: 'Rental period',
    statusCol: 'Status',
    createdCol: 'Created',
    totalClientCol: 'Client total',
    totalPurchaseCol: 'Purchase total excl. VAT',
    actionsCol: 'Actions',
    meLabel: 'Me',
    verifiedLabel: 'Verified',
    unverifiedLabel: 'Unverified',
    expectedShort: 'ETA',
    receivedShort: 'Received',
    noOrdersFound: 'No orders match this filter.',
    noOrdersSubtitle: 'Adjust your search or active filters to display orders.',
    showing: 'Showing',
    toWord: 'to',
    ofWord: 'of',
    perPage: 'Per page',
    pageLabel: 'Page',
    prevPage: 'Previous page',
    nextPage: 'Next page',
    warehouseCard1Title: '1. Warehouse reception',
    warehouseCard1Sub: 'Expected and actual physical receipt dates',
    warehouseCard2Title: '2. Client promise',
    warehouseCard2Sub: 'Single date visible to the client',
    warehouseCard3Title: '3. Balance payment',
    warehouseCard3Sub: 'Second instalment (remaining balance before shipment)',
    warehouseCard4Title: '4. Client shipments',
    warehouseCard5Title: '5. Issue on arrival',
    warehouseCard5Sub: 'Blocks automatic balance request and delivery',
    expectedReceipt: 'Expected receipt',
    actualReceipt: 'Actual receipt',
    editDate: 'Edit date',
    promisedDateToClient: 'Date promised to client',
    deliveryTimeWindow: 'Delivery time window',
    fromTime: 'From',
    toTime: 'To',
    reasonForChange: 'Reason for change *',
    saveDate: 'Save date',
    cancel: 'Cancel',
    save: 'Save',
    close: 'Close',
    addShipment: 'Add shipment',
    mainDelivery: 'Main delivery',
    downloadPdf: 'Download PDF',
    print: 'Print',
    carrier: 'Carrier',
    clientTrackingNo: 'Client tracking no.',
    finalDeliveryAddress: 'Final delivery address',
    plannedDelivery: 'Planned delivery',
    edit: 'Edit',
    signedSlipPhoto: 'Signed slip photo',
    deliveredGoodsPhoto: 'Delivered goods photo',
    remainingBalanceTTC: 'Remaining balance incl. VAT',
    fullBilling: 'Full billing',
    reportIssue: 'Report an issue',
    proofOfflineTitle: 'Delivery proof — Offline code (fallback)',
    proofConfirmedBadge: 'Delivery confirmed',
    proofToVerifyBadge: 'To verify',
    proofConfirmedHint:
      'Delivery is confirmed. Use the validated code below to compare against the signed paper slip.',
    proofMaskedHint:
      'The 6-digit code stays masked until delivery is validated. Enter the code from the paper slip to verify it.',
    verifyCode: 'Verify code',
    codeSentValidated: 'Code sent & validated:',
    codeVerifiedMatch: 'Code verified',
    codeMaskedUntilValidated: 'masked until validated.',
    deliveryConfirmedByClientOn: 'Delivery confirmed by client on',
    deliveryConfirmedOfflineOn: 'Delivery confirmed (paper code) on',
    clientPortalTitle: 'Client portal',
    visitWebsite: 'Visit website',
    dashboard: 'Dashboard',
    myOrders: 'My orders',
    myInvoices: 'My invoices',
    disputesClaims: 'Disputes & Claims',
    accountSettings: 'Account settings',
    directSignIn: 'Direct sign-in…',
    signOut: 'Sign out',
    openDispute: 'Open a dispute',
    estimates: 'Quotes',
    inProgress: 'In progress',
    documentsInvoices: 'Documents & invoices',
    allOrders: 'All orders',
    inTransit: 'In transit',
    deliveredArchived: 'Delivered / Archived',
    noRecentNotifications: 'No recent notifications.',
  },
  zh: {
    newQuote: '新建报价',
    roleSwitcherAria: '角色切换',
    modeSale: '销售',
    modeRental: '租赁',
    accountCommercial: '销售账号',
    accountSupplier: '供应商账号',
    accountForwarder: '货代账号',
    accountClient: '当前客户',
    contact: '联系人',
    searchCommercial: '搜索销售…',
    searchSupplier: '搜索供应商…',
    searchForwarder: '搜索货代…',
    searchClient: '搜索客户…',
    customers: '客户',
    auditLog: '日志',
    settings: '设置',
    notifications: '通知',
    unread: '条未读',
    testMode: '测试模式',
    reset: '重置',
    lightMode: '切换为浅色模式',
    darkMode: '切换为深色模式',
    visualTheme: '界面风格',
    languageLabel: '应用语言',
    rentalEnd: '租赁到期',
    overdue: '已逾期',
    todayLabel: '今天',
    tomorrowLabel: '明天',
    loading: '加载中',
    orderSingular: '个订单',
    orderPlural: '个订单',
    emptyTrash: '清空回收站',
    refresh: '刷新',
    totalHT: '不含税总额',
    exclTax: '不含税',
    amountTTC: '含税总额',
    inclTax: '含税',
    selectionHT: '已选不含税',
    selectionTTC: '已选含税',
    filtered: '已筛选',
    onWord: '共',
    excludingTestOrders: '不含 {n} 个测试订单',
    overview: '总览',
    show: '展开',
    hide: '收起',
    filterLabel: '筛选',
    clearFilter: '清除筛选',
    searchPlaceholder: '按单号、客户、运单号、目的地、参考号搜索…',
    searchAria: '搜索订单',
    clearSearch: '清除搜索',
    filters: '筛选',
    all: '全部',
    received: '已收货',
    checked: '已质检',
    paymentGroup: '付款状态',
    dossierGroup: '订单状态',
    balancePaymentGroup: '尾款支付',
    deliveryGroup: '配送',
    resetFilters: '重置',
    photoCol: '图片',
    dossierCol: '订单号',
    clientCol: '客户',
    recipientCol: '收货方',
    trackingCol: '物流跟踪',
    rentalPeriodCol: '租赁周期',
    statusCol: '状态',
    createdCol: '创建时间',
    totalClientCol: '客户总额',
    totalPurchaseCol: '采购总额（不含税）',
    actionsCol: '操作',
    meLabel: '我',
    verifiedLabel: '已认证',
    unverifiedLabel: '未认证',
    expectedShort: '预计',
    receivedShort: '实收',
    noOrdersFound: '没有符合筛选条件的订单。',
    noOrdersSubtitle: '请调整搜索词或当前筛选条件以查看订单。',
    showing: '显示第',
    toWord: '至',
    ofWord: '条，共',
    perPage: '每页',
    pageLabel: '第',
    prevPage: '上一页',
    nextPage: '下一页',
    warehouseCard1Title: '1. 仓库收货',
    warehouseCard1Sub: '预计及实际实物收货日期',
    warehouseCard2Title: '2. 客户承诺日期',
    warehouseCard2Sub: '向客户展示的唯一交期',
    warehouseCard3Title: '3. 尾款支付',
    warehouseCard3Sub: '第二笔款项（发货前付清尾款）',
    warehouseCard4Title: '4. 客户发货',
    warehouseCard5Title: '5. 到货异常',
    warehouseCard5Sub: '锁定自动催尾款与发货操作',
    expectedReceipt: '预计收货',
    actualReceipt: '实际收货',
    editDate: '修改日期',
    promisedDateToClient: '向客户承诺日期',
    deliveryTimeWindow: '配送时间段',
    fromTime: '从',
    toTime: '至',
    reasonForChange: '修改原因 *',
    saveDate: '保存日期',
    cancel: '取消',
    save: '保存',
    close: '关闭',
    addShipment: '新增发货',
    mainDelivery: '主配送',
    downloadPdf: '下载 PDF',
    print: '打印',
    carrier: '承运商',
    clientTrackingNo: '客户运单号',
    finalDeliveryAddress: '最终收货地址',
    plannedDelivery: '预计送达',
    edit: '修改',
    signedSlipPhoto: '签收单照片',
    deliveredGoodsPhoto: '送达货物照片',
    remainingBalanceTTC: '待付尾款（含税）',
    fullBilling: '完整账单',
    reportIssue: '报告异常',
    proofOfflineTitle: '签收凭证 — 离线验证码（备用）',
    proofConfirmedBadge: '已确认签收',
    proofToVerifyBadge: '待核验',
    proofConfirmedHint: '签收已确认。请将下方已验证的 6 位验证码与纸质签收单照片比对。',
    proofMaskedHint: '在确认签收前 6 位验证码保持隐藏。请输入纸质签收单上的验证码进行核验。',
    verifyCode: '验证验证码',
    codeSentValidated: '已发送并验证：',
    codeVerifiedMatch: '验证码一致',
    codeMaskedUntilValidated: '确认前保持隐藏。',
    deliveryConfirmedByClientOn: '客户已于以下时间确认收货：',
    deliveryConfirmedOfflineOn: '已于以下时间通过纸质验证码确认：',
    clientPortalTitle: '客户中心',
    visitWebsite: '访问官网',
    dashboard: '控制台',
    myOrders: '我的订单',
    myInvoices: '我的发票',
    disputesClaims: '争议与售后',
    accountSettings: '账户设置',
    directSignIn: '直接登录…',
    signOut: '退出登录',
    openDispute: '发起售后',
    estimates: '报价单',
    inProgress: '进行中',
    documentsInvoices: '单据与发票',
    allOrders: '全部订单',
    inTransit: '运输中',
    deliveredArchived: '已送达 / 已归档',
    noRecentNotifications: '暂无最新通知。',
  },
};

export function getAppDict(lang: AppLang = 'fr'): AppDictionary {
  return APP_DICTIONARY[normalizeAppLang(lang)];
}

export function getAppLanguageOption(lang: AppLang = 'fr'): AppLanguageOption {
  const code = normalizeAppLang(lang);
  return APP_LANGUAGES.find((o) => o.code === code) ?? APP_LANGUAGES[0];
}

export function translateRoleLabel(role: string, lang: AppLang): string {
  if (lang === 'fr') {
    const fr: Record<string, string> = {
      admin: 'Admin',
      commercial: 'Commercial',
      fournisseur: 'Fournisseur',
      transitaire: 'Transitaire',
      client: 'Client',
      entrepot: 'Entrepôt',
    };
    return fr[role] ?? role;
  }
  if (lang === 'en') {
    const en: Record<string, string> = {
      admin: 'Admin',
      commercial: 'Sales',
      fournisseur: 'Supplier',
      transitaire: 'Forwarder',
      client: 'Client',
      entrepot: 'Warehouse',
    };
    return en[role] ?? role;
  }
  const zh: Record<string, string> = {
    admin: '管理员',
    commercial: '销售',
    fournisseur: '供应商',
    transitaire: '货代',
    client: '客户',
    entrepot: '仓库',
  };
  return zh[role] ?? role;
}

export function translateTabLabel(tabId: string, frenchFallback: string, lang: AppLang): string {
  if (lang === 'fr') return frenchFallback;
  const en: Record<string, string> = {
    en_attente: 'Pending',
    traite: 'Processed',
    retourne: 'Returned',
    fournisseur: 'Supplier',
    transitaire: 'Forwarder',
    entrepot: 'Warehouse',
    livraison_client: 'Client delivery',
    loue: 'Rented',
    retour: 'Return',
    archive: 'Archived',
    corbeille: 'Trash',
    a_preparer: 'To prepare',
    prete: 'Ready',
    a_recuperer: 'To pick up',
    en_cours: 'In progress',
    livre_entrepot: 'Delivered to warehouse',
  };
  const zh: Record<string, string> = {
    en_attente: '待处理',
    traite: '已处理',
    retourne: '已退回',
    fournisseur: '供应商',
    transitaire: '货代',
    entrepot: '仓库',
    livraison_client: '客户配送',
    loue: '租赁中',
    retour: '已归还',
    archive: '已归档',
    corbeille: '回收站',
    a_preparer: '待备货',
    prete: '已备妥',
    a_recuperer: '待提货',
    en_cours: '运输中',
    livre_entrepot: '已送达仓库',
  };
  const map = lang === 'en' ? en : zh;
  return map[tabId] ?? translateAppLabel(frenchFallback, lang);
}

const APP_LABEL_EN: Record<string, string> = {
  // Core statuses & tabs
  'En attente': 'Pending',
  'En attente de validation admin': 'Pending admin approval',
  'Traité': 'Processed',
  'Traitée': 'Processed',
  'Traitées': 'Processed',
  'Retourné': 'Returned',
  'Retournée': 'Returned',
  'Retournées': 'Returned',
  'Fournisseur': 'Supplier',
  'Chez le fournisseur': 'At supplier',
  'Transitaire': 'Forwarder',
  'Chez le transitaire': 'At forwarder',
  'Entrepôt': 'Warehouse',
  'À l’entrepôt': 'At warehouse',
  'Livraison client': 'Client delivery',
  'Livrée au client': 'Delivered to client',
  'Livrée à l’entrepôt': 'Delivered to warehouse',
  'Livré à l’entrepôt': 'Delivered to warehouse',
  'Livrée': 'Delivered',
  'Livré': 'Delivered',
  'Archivé': 'Archived',
  'Archivée': 'Archived',
  'Archivées': 'Archived',
  'Corbeille': 'Trash',
  'Loué': 'Rented',
  'En location': 'On rental',
  'Retour': 'Return',
  'À préparer': 'To prepare',
  'En préparation': 'In preparation',
  'En préparation chez le fournisseur': 'In preparation at supplier',
  'Prête': 'Ready',
  'Prêtes': 'Ready',
  'Prête à partir': 'Ready to ship',
  'Prête à être livrée': 'Ready for delivery',
  'Prête à récupérer': 'Ready for pickup',
  'À récupérer': 'To pick up',
  'Récupérée': 'Picked up',
  'En cours': 'In progress',
  'En transit': 'In transit',
  'En livraison': 'Out for delivery',
  'Expédiée': 'Shipped',
  'Réceptionnée': 'Received',
  'Réceptionné': 'Received',
  'Réception confirmée': 'Receipt confirmed',
  'Contrôlé': 'Checked',
  'Reçue': 'Received',
  'Commande': 'Order',
  // Pending / Warehouse filter pills
  'À envoyer': 'To send',
  'Lien envoyé': 'Link sent',
  'Paiement déclaré': 'Payment declared',
  'Acompte encaissé': 'Deposit received',
  'Acompte payé': 'Deposit paid',
  'Payé en totalité': 'Paid in full',
  'Payées intégralement': 'Paid in full',
  'Payé': 'Paid',
  'Non payé': 'Unpaid',
  'Non demandé': 'Not requested',
  'Partiel': 'Partial',
  'Remboursé': 'Refunded',
  'En échec': 'Failed',
  'Reste à payer': 'Balance due',
  'Non traitées': 'Unprocessed',
  'Expirée': 'Expired',
  'Expirées': 'Expired',
  'Devis expiré': 'Quote expired',
  'Validation admin': 'Admin approval',
  'Validation admin requise': 'Admin approval required',
  'Transfert demandé': 'Transfer requested',
  'Annulé client': 'Cancelled by client',
  'À vérifier': 'To verify',
  'Solde dû': 'Balance due',
  'Solde à envoyer': 'Balance to send',
  'Solde payé': 'Balance paid',
  'Problème à l’arrivée': 'Issue on arrival',
  // Origins & access labels
  'Manuel': 'Manual',
  'Configurateur': 'Configurator',
  'Configurateur guidé': 'Guided configurator',
  'Boutique': 'Store',
  'Robot': 'Bot',
  'Vente': 'Sales',
  'Location': 'Rental',
  'Provisoire': 'Provisional',
  'Compte provisoire': 'Provisional account',
  'Actif': 'Active',
  'Compte actif': 'Active account',
  'Désactivé': 'Disabled',
  'Compte désactivé': 'Disabled account',
  'Administrateur': 'Administrator',
  'Commercial': 'Sales',
  'Commercial Senior': 'Senior Sales',
  'Commerciale': 'Sales',
  // Common actions
  'Tous': 'All',
  'Toutes': 'All',
  'Paiement': 'Payment',
  'Dossier': 'File',
  'Paiement du solde': 'Balance payment',
  'Livraison': 'Delivery',
  'Filtres': 'Filters',
  'Réinitialiser': 'Reset',
  'Actualiser': 'Refresh',
  'Enregistrer': 'Save',
  'Fermer': 'Close',
  'Annuler': 'Cancel',
  'Vérifié': 'Verified',
  'Non vérifié': 'Unverified',
  'Moi': 'Me',
  'À payer': 'Due',
  'Émise': 'Issued',
  'Payée': 'Paid',
  'Annulée': 'Cancelled',
  'Non partagé': 'Not shared',
  'Non assigné': 'Unassigned',
  // Pending status controls & payment states
  'À confirmer': 'To confirm',
  'Payé intégralement': 'Paid in full',
  'Payé (soldé)': 'Paid (settled)',
  'Acompte reçu': 'Deposit received',
  'Refusé par l’admin': 'Rejected by admin',
  'Annulé': 'Cancelled',
  'Retour arrière': 'Rollback',
  'Client & contact': 'Client & contact',
  'Destinataire & livraison': 'Recipient & delivery',
  'Logistique & dates': 'Logistics & dates',
  'Période de location': 'Rental period',
  'Produits': 'Products',
  'Permissions & partage': 'Permissions & sharing',
  'Paiement & facture': 'Payment & invoice',
  'Remboursement': 'Refund',
  'Historique': 'History',
  'Historique des appels': 'Call history',
  'Messagerie': 'Messages',
  'Ouvrir la fiche complète': 'Open full file',
  'Consulter la fiche': 'View file',
  'Créer le dossier': 'Create order',
  'Délai à renseigner': 'Lead time required',
  'Confirmer le délai': 'Confirm lead time',
  'Enregistrement…': 'Saving…',
  'Enregistrer les permissions': 'Save permissions',
  'Livré, solde dû': 'Delivered, balance due',
  'E-mail vérifié': 'Email verified',
  'E-mail non vérifié': 'Email unverified',
  'Matériel récupéré': 'Equipment picked up',
  'Mode test': 'Test mode',
  'Approuver': 'Approve',
  'Refuser': 'Reject',
  'Confirmer': 'Confirm',
  'En retard': 'Overdue',
  'Aujourd’hui': 'Today',
  'Demain': 'Tomorrow',
  'Échec paiement': 'Payment failed',
  'Photo du site': 'Site photo',
};

const APP_LABEL_ZH: Record<string, string> = {
  // Core statuses & tabs
  'En attente': '待处理',
  'En attente de validation admin': '待管理员审批',
  'Traité': '已处理',
  'Traitée': '已处理',
  'Traitées': '已处理',
  'Retourné': '已退回',
  'Retournée': '已退回',
  'Retournées': '已退回',
  'Fournisseur': '供应商',
  'Chez le fournisseur': '供应商处',
  'Transitaire': '货代',
  'Chez le transitaire': '货代处',
  'Entrepôt': '仓库',
  'À l’entrepôt': '在仓库',
  'Livraison client': '客户配送',
  'Livrée au client': '已送达客户',
  'Livrée à l’entrepôt': '已送达仓库',
  'Livré à l’entrepôt': '已送达仓库',
  'Livrée': '已送达',
  'Livré': '已送达',
  'Archivé': '已归档',
  'Archivée': '已归档',
  'Archivées': '已归档',
  'Corbeille': '回收站',
  'Loué': '租赁中',
  'En location': '租赁中',
  'Retour': '已归还',
  'À préparer': '待备货',
  'En préparation': '备货中',
  'En préparation chez le fournisseur': '供应商备货中',
  'Prête': '已备妥',
  'Prêtes': '已备妥',
  'Prête à partir': '待发货',
  'Prête à être livrée': '待发货',
  'Prête à récupérer': '待提货',
  'À récupérer': '待提货',
  'Récupérée': '已提货',
  'En cours': '进行中',
  'En transit': '运输中',
  'En livraison': '配送中',
  'Expédiée': '已发货',
  'Réceptionnée': '已收货',
  'Réceptionné': '已收货',
  'Réception confirmée': '已确认收货',
  'Contrôlé': '已质检',
  'Reçue': '已收货',
  'Commande': '订单',
  // Pending / Warehouse filter pills
  'À envoyer': '待发送',
  'Lien envoyé': '已发链接',
  'Paiement déclaré': '已申报付款',
  'Acompte encaissé': '已收定金',
  'Acompte payé': '已付定金',
  'Payé en totalité': '已全额支付',
  'Payées intégralement': '已全额支付',
  'Payé': '已支付',
  'Non payé': '未支付',
  'Non demandé': '未发起',
  'Partiel': '部分支付',
  'Remboursé': '已退款',
  'En échec': '支付失败',
  'Reste à payer': '待付尾款',
  'Non traitées': '未处理',
  'Expirée': '已过期',
  'Expirées': '已过期',
  'Devis expiré': '报价已过期',
  'Validation admin': '管理员审批',
  'Validation admin requise': '需要管理员审批',
  'Transfert demandé': '申请转单',
  'Annulé client': '客户已取消',
  'À vérifier': '待核验',
  'Solde dû': '待付尾款',
  'Solde à envoyer': '待催尾款',
  'Solde payé': '尾款已付',
  'Problème à l’arrivée': '到货异常',
  // Origins & access labels
  'Manuel': '手动',
  'Configurateur': '配置器',
  'Configurateur guidé': '引导配置器',
  'Boutique': '商城',
  'Robot': '机器人',
  'Vente': '销售',
  'Location': '租赁',
  'Provisoire': '临时',
  'Compte provisoire': '临时账户',
  'Actif': '已激活',
  'Compte actif': '已激活账户',
  'Désactivé': '已停用',
  'Compte désactivé': '已停用账户',
  'Administrateur': '管理员',
  'Commercial': '销售',
  'Commercial Senior': '高级销售',
  'Commerciale': '销售',
  // Common actions
  'Tous': '全部',
  'Toutes': '全部',
  'Paiement': '付款',
  'Dossier': '订单',
  'Paiement du solde': '尾款支付',
  'Livraison': '配送',
  'Filtres': '筛选',
  'Réinitialiser': '重置',
  'Actualiser': '刷新',
  'Enregistrer': '保存',
  'Fermer': '关闭',
  'Annuler': '取消',
  'Vérifié': '已认证',
  'Non vérifié': '未认证',
  'Moi': '我',
  'À payer': '待付款',
  'Émise': '已开具',
  'Payée': '已支付',
  'Annulée': '已取消',
  'Non partagé': '未共享',
  'Non assigné': '未分配',
  // Pending status controls & payment states
  'À confirmer': '待确认',
  'Payé intégralement': '已全额支付',
  'Payé (soldé)': '已结清',
  'Acompte reçu': '已收定金',
  'Refusé par l’admin': '管理员已驳回',
  'Annulé': '已取消',
  'Retour arrière': '回退',
  'Client & contact': '客户与联系方式',
  'Destinataire & livraison': '收件人与配送',
  'Logistique & dates': '物流与日期',
  'Période de location': '租赁周期',
  'Produits': '产品清单',
  'Permissions & partage': '权限与共享',
  'Paiement & facture': '付款与发票',
  'Remboursement': '退款',
  'Historique': '历史记录',
  'Historique des appels': '通话记录',
  'Messagerie': '消息',
  'Ouvrir la fiche complète': '打开完整详情',
  'Consulter la fiche': '查看详情',
  'Créer le dossier': '创建订单',
  'Délai à renseigner': '待填写备货期',
  'Confirmer le délai': '确认备货期',
  'Enregistrement…': '保存中…',
  'Enregistrer les permissions': '保存权限设置',
  'Livré, solde dû': '已送达，尾款待付',
  'E-mail vérifié': '邮箱已认证',
  'E-mail non vérifié': '邮箱未认证',
  'Matériel récupéré': '设备已收回',
  'Mode test': '测试模式',
  'Approuver': '批准',
  'Refuser': '拒绝',
  'Confirmer': '确认',
  'En retard': '已逾期',
  'Aujourd’hui': '今天',
  'Demain': '明天',
  'Échec paiement': '支付失败',
  'Photo du site': '现场照片',
};

export function translateAppLabel(frenchText: string, lang: AppLang): string {
  if (lang === 'fr' || !frenchText) return frenchText;
  const trimmed = frenchText.trim();
  const map = lang === 'en' ? APP_LABEL_EN : APP_LABEL_ZH;
  return map[trimmed] ?? frenchText;
}

export function formatAppCurrency(amount: number, lang: AppLang = 'fr'): string {
  const opt = getAppLanguageOption(lang);
  return new Intl.NumberFormat(opt.intlLocale, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatAppDate(isoOrYmd?: string | null, lang: AppLang = 'fr'): string {
  if (!isoOrYmd) return '—';
  const raw = String(isoOrYmd).trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const opt = getAppLanguageOption(lang);
  return parsed.toLocaleDateString(opt.intlLocale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
