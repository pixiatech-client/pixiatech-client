import {
  isTransmittedOrderStatus,
  type DeliveryDestination,
  type OrderSharePermissions,
  type RecipientPermissions,
  type ShareableSectionKey,
} from '@/lib/estimation-new/shared/permissions';
import {FORWARDERS, getForwarderById, type Forwarder} from '@/lib/estimation-new/shared/forwarders';
import {
  DEFAULT_MARGIN_RISK_SETTINGS,
  type MarginRiskArea,
  type MarginRiskLevel,
  type MarginRiskSettings,
} from '@/lib/estimation-new/shared/margins';
import {
  DEFAULT_RECOMMENDED_NOTIFICATION_EVENTS,
  buildAllDisabledChannelsMap,
} from '@/lib/estimation-new/shared/notificationCatalog';
import type {EstimationChecklistState, SharedQuestionNote} from '@/lib/estimation-new/shared/checklist';
export type {
  AnsweredChecklistQuestion,
  AnsweredChecklistSection,
  ChecklistCloneTarget,
  ChecklistImportance,
  ChecklistInputType,
  ChecklistMode,
  ChecklistModeAnswers,
  ChecklistQuestionAnswer,
  ChecklistQuestionTemplate,
  ChecklistScope,
  ChecklistSectionTemplate,
  ChecklistStats,
  ChecklistTemplatesConfig,
  EstimationChecklistState,
  QuestionNoteRecipient,
  SharedQuestionNote,
  SharedQuestionNotesPreviewItem,
} from '@/lib/estimation-new/shared/checklist';
import type {
  DossierGroupStatus,
  PaymentGroupStatus,
  TransferRequestInfo,
} from '@/lib/estimation-new/shared/pendingStatuses';
import type {
  ActiveNotificationChannel,
  ArrivalIssueSolution,
  ArrivalIssueSolutionSettings,
  WarehouseChannelPrefs,
} from '@/lib/estimation-new/shared/warehouseRules';
import type {PartnerLanguageCode} from '@/lib/estimation-new/shared/partnerI18n';
import type {PaymentProofAttachment} from '@/lib/estimation-new/shared/paymentProof';

export {FORWARDERS, getForwarderById, isTransmittedOrderStatus};
export type {
  DeliveryDestination,
  DossierGroupStatus,
  Forwarder,
  OrderSharePermissions,
  PaymentGroupStatus,
  PaymentProofAttachment,
  RecipientPermissions,
  ShareableSectionKey,
  TransferRequestInfo,
};

export type UserRole =
  | 'admin'
  | 'commercial'
  | 'entrepot'
  | 'fournisseur'
  | 'transitaire'
  | 'client';

export type ActorRole = UserRole | 'system';

export type EstimationMode = 'vente' | 'location';

export type EstimationStatus =
  | 'en_attente'
  | 'en_attente_validation_admin'
  | 'traite'
  | 'loue'
  | 'termine'
  | 'retourne'
  | 'fournisseur'
  | 'en_livraison'
  | 'livre'
  | 'reception_confirmee'
  | 'livraison_client'
  | 'archive'
  | 'corbeille';

export type StatusTabId =
  | 'en_attente'
  | 'traite'
  | 'loue'
  | 'retourne'
  | 'fournisseur'
  | 'transitaire'
  | 'entrepot'
  | 'a_preparer'
  | 'prete'
  | 'a_recuperer'
  | 'en_cours'
  | 'livre_entrepot'
  | 'en_livraison'
  | 'livre'
  | 'reception_confirmee'
  | 'livraison_client'
  | 'archive'
  | 'corbeille';

export type ReceiptSubFilter = 'all' | 'en_livraison' | 'livre' | 'reception_confirmee';

export type ShipmentSubFilter = 'all' | ShipmentStatus;

export type OriginChannel = 'configurateur' | 'manuel' | 'robot' | 'boutique';

export type OrderSource = 'estimation' | 'boutique';

export type TaxMode = 'HT' | 'TTC';

export type DiscountType = 'percent' | 'amount';

export interface ActorProfile {
  id: string;
  name: string;
  role: ActorRole;
  roleLabel: string;
  phone: string;
  email: string;
  initials: string;
  avatarUrl?: string;
  supplierId?: string;
  forwarderId?: string;
  customerId?: string;
}

export interface Supplier {
  id: string;
  name: string;
  city: string;
  country: string;
  contactName: string;
  email: string;
  phone: string;
  leadTimeDays: string;
  avatarUrl?: string;
  /** DeepL target language code saved for this supplier (e.g. 'zh-HANS', 'en-GB'). */
  chatLanguage?: string;
  /** Whether automatic DeepL translation is active for this supplier. */
  translationEnabled?: boolean;
  /** Per-account UI/notification language for supplier space (fr, en, zh). */
  preferredLanguage?: PartnerLanguageCode;
}

export interface SupplierTranslationPref {
  languageCode: string;
  translationEnabled: boolean;
  updatedAt?: string;
}

export type CustomerAccessStatus = 'provisional' | 'active' | 'disabled';

export interface Customer {
  id: string;
  /** Lowercase trimmed e-mail — deduplication key */
  email: string;
  name: string;
  company: string;
  phone: string;
  billingAddress: string;
  shippingAddress: string;
  emailVerified: boolean;
  accessStatus: CustomerAccessStatus;
  provisionalToken: string;
  provisionalExpiresAt?: string; // ISO
  activatedAt?: string; // ISO
  disabledAt?: string; // ISO
  disabledReason?: string;
  avatarUrl?: string;
  /** Verified B2B legal identity (immutable in Client Settings) */
  siret?: string;
  vatNumber?: string;
  legalForm?: string;
  personalAddress?: string;
  headquartersAddress?: string;
  /** Client notification channels enabled for balance requests, codes, and arrival issues. */
  notificationChannels?: WarehouseChannelPrefs;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface ClientInfo {
  name: string;
  company: string;
  phone: string;
  email: string;
  emailVerified: boolean;
  /** Shipping / delivery address (kept as `address` for compatibility) */
  address: string;
  billingAddress?: string;
  sameBillingAsShipping?: boolean;
}

export type {LedEnvironment} from '@/lib/estimation-new/shared/catalogFilters';

export type LedScreenShape = 'plat' | 'incurve' | '360';

export interface ProductLine {
  id: string;
  reference: string;
  name: string;
  specs: string;
  category: 'dalle' | 'processeur' | 'structure' | 'accessoire' | 'service';
  widthMm?: number;
  heightMm?: number;
  quantity: number;
  purchasePriceHT: number;
  salePriceHT: number;
  discountPercent: number;
  imageUrl?: string;
  /** Optional LED wall environment chosen when adding the line (never forced on legacy quotes) */
  environment?: import('../shared/catalogFilters').LedEnvironment;
  /** Optional LED wall geometry edited by Admin/Commercial or selected by client */
  screenShape?: LedScreenShape;
  screenWidthM?: number;
  screenHeightM?: number;
  curveAngleLeftDeg?: number;
  curveAngleRightDeg?: number;
}

export interface EstimateVersion {
  version: number;
  createdAt: string; // ISO
  sentAt?: string; // ISO
  authorName: string;
  note?: string;
  totalHT: number;
  totalTTC: number;
  supplierLeadDays: number;
  internalLeadDays: number;
  announcedDeliveryDate?: string; // YYYY-MM-DD (single date shown to client)
  products: ProductLine[];
  globalDiscountType: DiscountType;
  globalDiscountValue: number;
  shippingFeeHT: number;
  installationFeeHT: number;
  vatRate: number;
  clientNotes: string;
}

export interface RentalPeriod {
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:mm
  /** Optional exact ISO end timestamp used for live second-level countdown precision (e.g. test rentals). */
  endAtIso?: string;
  eventLocation?: string;
}

export interface SiteAttachment {
  url: string;
  caption: string;
  fileName: string;
}

export type PaymentPlanType = 'integral' | 'acompte';
export type DepositMode = 'percent' | 'amount';
export type BalanceDueTrigger = 'avant_expedition' | 'a_la_livraison';

export type PaymentStatus =
  | 'non_demande'
  | 'en_attente'
  | 'paiement_declare'
  | 'partiellement_paye'
  | 'paye'
  | 'echec'
  | 'expire'
  | 'rembourse';

export interface PaymentConfig {
  planType: PaymentPlanType;
  depositMode: DepositMode;
  depositValue: number;
  balanceDue: BalanceDueTrigger;
}

export type InvoiceType = 'integral' | 'acompte' | 'solde' | 'avoir';
export type InvoiceStatus = 'emise' | 'payee' | 'annulee' | 'expiree';

export interface Invoice {
  id: string;
  number: string; // FAC-2026-0101 or FAV-2026-0001
  type: InvoiceType;
  status: InvoiceStatus;
  issuedAt: string; // ISO
  dueAt?: string; // ISO
  paidAt?: string; // ISO
  amountHT: number;
  vatAmount: number;
  amountTTC: number;
  label: string;
  estimateVersion: number;
  relatedInvoiceNumber?: string;
}

export interface PaymentRequest {
  id: string;
  kind: 'integral' | 'acompte' | 'solde';
  invoiceId: string;
  invoiceNumber: string;
  amountTTC: number;
  status: 'en_attente' | 'declare' | 'paye' | 'echec' | 'expire' | 'annule';
  paymentUrl: string;
  sentAt: string; // ISO
  lastResentAt?: string; // ISO
  sendCount?: number;
  sentByName?: string;
  lastResentByName?: string;
  sendHistory?: Array<{
    sentAt: string;
    sentByName: string;
    sentTo?: string;
  }>;
  expiresAt: string; // ISO
  declaredAt?: string; // ISO
  declaredBy?: string;
  declaredNote?: string;
  declaredProof?: PaymentProofAttachment;
  paidAt?: string; // ISO
  idempotencyKey: string;
}

export interface PaymentReceiptPhoto {
  url: string;
  fileName: string;
  uploadedAt: string; // ISO
}

export interface PaymentTransaction {
  id: string;
  webhookEventId: string;
  paymentRequestId?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  kind: 'paiement' | 'remboursement' | 'echec';
  amountTTC: number;
  method: 'carte' | 'virement' | 'lien_securise';
  providerRef: string;
  createdAt: string; // ISO
  note?: string;
  receiptPhoto?: PaymentReceiptPhoto;
}

export type CalendarMode = 'ouvrables' | 'calendaires';

export interface LeadTimeInfo {
  supplierLeadDays: number;
  forwarderLeadDays?: number;
  internalLeadDays: number;
  clientMarginDays?: number;
  prepRemainingDays?: number;
  calendarMode: CalendarMode;
  startDate?: string; // YYYY-MM-DD
  initialPromisedDate?: string; // YYYY-MM-DD
  expectedReceiptDate?: string; // YYYY-MM-DD
  actualReceiptDate?: string; // YYYY-MM-DD
  recalculatedClientDate?: string; // YYYY-MM-DD
  promisedTimeStart?: string; // HH:MM
  promisedTimeEnd?: string; // HH:MM
  actualClientDeliveryDate?: string; // YYYY-MM-DD
  lastDelayReason?: string;
  lastRecalculatedAt?: string; // ISO
}

export interface TrackingEvent {
  id: string;
  date: string; // ISO
  label: string;
  location?: string;
  stageKey?: string;
  authorName: string;
}

export interface RentalInspectionInfo {
  preStatus: 'en_attente' | 'pret' | 'defaut';
  preDefects?: string;
  preCheckedBy?: string;
  preReadyAt?: string; // ISO
  postStatus?: 'en_attente' | 'pret' | 'defaut';
  postDefects?: string;
  postCheckedBy?: string;
  postCheckedAt?: string; // ISO
}

export type RentalExtensionStatus =
  | 'pending'
  | 'approved_hold'
  | 'awaiting_bank_check'
  | 'confirmed'
  | 'rejected'
  | 'expired';

export interface RentalExtensionRequest {
  id: string;
  requestedEndDate: string; // YYYY-MM-DD
  requestedEndTime: string; // HH:mm
  previousEndDate: string;
  previousEndTime: string;
  extraDays: number;
  extraAmountHT: number;
  extraAmountTTC: number;
  status: RentalExtensionStatus;
  requestedAt: string; // ISO
  decidedAt?: string; // ISO
  decidedBy?: string;
  holdExpiresAt?: string; // ISO (24h exclusive lock after admin approval)
  paymentUrl?: string;
  clientMarkedPaidAt?: string; // ISO
  bankValidatedAt?: string; // ISO
  bankValidatedBy?: string;
  adminNote?: string;
  isManualRevalidation?: boolean;
}

/** Legacy mirror of Leg A kept synced for backward-compatible readers */
export interface TrackingInfo {
  carrier: string;
  trackingNumber: string;
  destination?: string;
  shippedDate?: string; // YYYY-MM-DD
  estimatedDeliveryDate: string; // YYYY-MM-DD
  receivedDate: string; // YYYY-MM-DD
  events: TrackingEvent[];
}

export type ReceiptStatus =
  | 'a_commander'
  | 'creee'
  | 'en_preparation'
  | 'expediee'
  | 'en_transit'
  | 'receptionnee'
  | 'controlee'
  | 'directe';

export interface LogisticsReceipt {
  status: ReceiptStatus;
  carrier: string;
  trackingNumber: string;
  destination: string;
  shippedDate: string; // YYYY-MM-DD
  estimatedDeliveryDate: string; // YYYY-MM-DD
  actualReceiptDate: string; // YYYY-MM-DD
  checkedBy?: string;
  checkedAt?: string; // ISO
  notes?: string;
  events: TrackingEvent[];
}

export type ShipmentMethod =
  | 'transporteur'
  | 'installation'
  | 'retrait'
  | 'direct_fournisseur';

export type ShipmentStatus =
  | 'a_preparer'
  | 'en_preparation'
  | 'prete'
  | 'expediee'
  | 'en_livraison'
  | 'livree';

export interface CustomerShipment {
  id: string;
  label: string;
  method: ShipmentMethod;
  status: ShipmentStatus;
  carrier: string;
  trackingNumber: string;
  destination: string;
  shippedDate: string; // YYYY-MM-DD
  estimatedDeliveryDate: string; // YYYY-MM-DD
  /** True once a user manually edits Livraison prévue so auto-sync never overwrites it. */
  estimatedDeliveryDateManual?: boolean;
  /** Internal target date aligned when the promised client date is adjusted. */
  internalDeliveryDate?: string; // YYYY-MM-DD
  deliveredDate: string; // YYYY-MM-DD
  technicianName?: string;
  technicianPhone?: string;
  appointmentDate?: string; // YYYY-MM-DD
  appointmentSlot?: string;
  itemSummary?: string;
  proofNote?: string;
  /** Optional photo of signed paper delivery note attached to this shipment. */
  deliveryNotePhoto?: PaymentReceiptPhoto;
  /** Optional photo of delivered LED equipment with automatic timestamp. */
  deliveredEquipmentPhoto?: PaymentReceiptPhoto;
  events: TrackingEvent[];
}

export interface BalanceRequestLogEntry {
  id: string;
  sentAt: string; // ISO
  channels: ActiveNotificationChannel[];
  amountTTC: number;
  authorName: string;
  paymentUrl?: string;
  automatic?: boolean;
}

export interface DeliverAnywayOverride {
  status: 'approved' | 'pending_admin' | 'rejected';
  remainingTTC: number;
  deadlineDate: string; // YYYY-MM-DD
  reason: string;
  confirmedCheckbox: boolean;
  requestedBy: string;
  requestedByRole: UserRole;
  requestedAt: string; // ISO
  authorizedBy?: string;
  authorizedAt?: string; // ISO
  rejectedReason?: string;
}

export interface DeliveryProofPhoto {
  url: string;
  fileName: string;
  uploadedAt: string; // ISO
  kind: 'signed_bon' | 'delivered_equipment';
}

export interface DeliveryProofInfo {
  /** Hashed 6-digit code state (plaintext code is NEVER stored or sent to admin/commercial). */
  hasCode?: boolean;
  codeSentAt?: string | null;
  codeSentChannels?: ActiveNotificationChannel[];
  attempts: number;
  maxAttempts: number;
  locked: boolean;
  verified: boolean;
  verifiedAt?: string | null;
  verifiedByClientId?: string | null;
  verificationMethod?: 'client_code' | 'offline_code' | 'paper_only' | null;
  /** Populated strictly once the 6-digit code has been verified, so teams can compare with the signed paper slip photo. Never exposed before confirmation. */
  verifiedCode?: string | null;
  status: 'pending' | 'confirmed' | 'to_verify';
  photos?: DeliveryProofPhoto[];
  reservesNote?: string;
}

export interface ArrivalIssueInfo {
  active: boolean;
  reason: string;
  reportedAt: string; // ISO
  reportedBy: string;
  offeredSolutions: ArrivalIssueSolution[];
  notifiedChannels?: ActiveNotificationChannel[];
  resolvedAt?: string; // ISO
  resolvedBy?: string;
}

export interface RentalContractInfo {
  contractNumber?: string;
  signedAt?: string; // ISO
  signedBy?: string;
  /** Optional rendered signature image (data URL) read from existing contract record. */
  signatureDataUrl?: string;
  /** Optional URL of the signed contract PDF stored in Firebase Storage. */
  pdfUrl?: string;
  termsSummary?: string;
}

export type HistoryActionType =
  | 'creation'
  | 'validation'
  | 'modification'
  | 'version'
  | 'facture'
  | 'paiement'
  | 'remboursement'
  | 'compte'
  | 'expiration'
  | 'transmission'
  | 'permissions'
  | 'consultation'
  | 'retour'
  | 'expedition'
  | 'enlevement'
  | 'livraison'
  | 'reception'
  | 'location_activee'
  | 'location_terminee'
  | 'suivi'
  | 'message'
  | 'export'
  | 'archivage'
  | 'verrouillage'
  | 'restauration'
  | 'corbeille'
  | 'suppression'
  | 'appel'
  | 'alerte_risque'
  | 'validation_admin';

export interface HistoryFieldChange {
  field: string;
  from: string;
  to: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string; // ISO
  author: ActorProfile;
  action: HistoryActionType;
  actionLabel: string;
  fromStatus: EstimationStatus | null;
  toStatus: EstimationStatus;
  details?: string;
  changes?: HistoryFieldChange[];
  internalChanges?: HistoryFieldChange[];
  internalPriceDetails?: string;
  internalOnly?: boolean;
}

export interface AuditLogEntry extends HistoryEntry {
  estimationId: string;
  estimationNumber: string;
  orderNumber?: string;
  clientLabel: string;
  mode: EstimationMode;
}

export type ChatTranslationStatus = 'translated' | 'disabled' | 'unavailable';

export type ChatTranslationErrorCode =
  | 'missing_key'
  | 'quota'
  | 'auth'
  | 'network'
  | 'rate_limit'
  | 'error';

export interface ChatMessage {
  id: string;
  timestamp: string; // ISO
  senderSide: 'internal' | 'supplier';
  sender: ActorProfile;
  /** Original message text as typed by the sender (preserved for compatibility). */
  content: string;
  /** Explicit original text stored alongside translatedText. */
  originalText?: string;
  /** Translated version returned by DeepL (null when disabled or unavailable). */
  translatedText?: string | null;
  /** Source language code ('fr' or DeepL detected language code). */
  sourceLang?: string | null;
  /** Target language code used for translation (e.g. 'zh-HANS', 'en-GB', 'fr'). */
  targetLang?: string | null;
  /** Outcome of automatic translation when sending this message. */
  translationStatus?: ChatTranslationStatus;
  /** Optional non-sensitive error code when translation is unavailable. */
  translationErrorCode?: ChatTranslationErrorCode;
}

export interface Estimation {
  id: string;
  number: string; // e.g. EST-2026-0158
  customerId: string;
  orderNumber?: string; // e.g. CMD-2026-0154
  orderCreatedAt?: string; // ISO
  orderSource: OrderSource;
  mode: EstimationMode;
  status: EstimationStatus;
  /** Marks synthetic simulation records excluded from real financial totals, stats, and exports. */
  isTestData?: boolean;
  previousStatus?: EstimationStatus;
  channel: OriginChannel;
  assignedSalesName: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  expiresAt: string; // ISO
  expiredAt?: string; // ISO
  trashReason?: string;
  currentVersion: number;
  versions: EstimateVersion[];
  lastSentVersion?: number;
  lastSentAt?: string; // ISO
  client: ClientInfo;
  products: ProductLine[];
  globalDiscountType: DiscountType;
  globalDiscountValue: number;
  shippingFeeHT: number;
  installationFeeHT: number;
  taxMode: TaxMode;
  vatRate: number;
  clientNotes: string;
  internalNotes: string;
  supplierNotes: string;
  attachment: SiteAttachment | null;
  rentalPeriod?: RentalPeriod;
  supplierId?: string;
  forwarderId?: string;
  deliveryDestination?: DeliveryDestination;
  transmittedAt?: string; // ISO
  supplierReadAt?: string; // ISO — recorded automatically when supplier opens the order
  commercialReadAt?: string; // ISO — recorded automatically when assigned commercial opens the estimation
  supplierReadyAt?: string; // ISO — recorded when supplier clicks "Prête à être livrée"
  supplierPrepMaxDays?: number;
  /** Number of days announced by supplier after opening the order */
  supplierExpectedDays?: number;
  /** ISO deadline computed from supplierReadAt + supplierExpectedDays */
  supplierExpectedReadyAt?: string;
  /** Planned lead time in days exposed to supplier for delay comparison (Part G) */
  supplierPlannedLeadDays?: number;
  /** Average historical prep days for this supplier & same product(s) when history exists */
  supplierHistoryAvgDays?: number;
  supplierHistorySampleCount?: number;
  /** Free-text justification submitted by supplier when exceeding planned or historical delay */
  supplierDelayReason?: string;
  /** Free-text justification submitted when internal PixiaTech delay is exceeded */
  internalDelayReason?: string;
  /** YYYY-MM-DD arrival date at PixiaTech warehouse announced by forwarder */
  forwarderExpectedArrivalDate?: string;
  pickedUpAt?: string; // ISO
  pickedUpBy?: string;
  deliveredAt?: string; // ISO
  deliveredBy?: string;
  /** Admin-only persisted permissions map (omitted on server-filtered partner responses). */
  sharePermissions?: OrderSharePermissions;
  /** Marker set exclusively by the server when returning a filtered view. */
  redacted?: boolean;
  /** Sections granted to the caller on a server-filtered view. */
  grantedSections?: ShareableSectionKey[];
  /** Label for the visible delivery address (Entrepôt PixiaTech or Adresse client). */
  visibleDeliveryLabel?: string;
  /** Resolved delivery address visible only when deliveryAddress permission is enabled. */
  visibleDeliveryAddress?: string;
  /** Server-computed purchase total HT included only when purchasePriceHT is enabled. */
  purchaseTotalHT?: number;
  /** Non-sensitive catalog product photo exposed to supplier and forwarder even when sitePhoto is hidden. */
  productThumbnailUrl?: string;
  /** Optional label for the product thumbnail. */
  productThumbnailName?: string;
  returnReason?: string;
  isLocked: boolean;
  paymentConfig: PaymentConfig;
  paymentStatus: PaymentStatus;
  invoices: Invoice[];
  paymentRequests: PaymentRequest[];
  payments: PaymentTransaction[];
  balanceReminderSentAt?: string; // ISO
  leadTime: LeadTimeInfo;
  receipt: LogisticsReceipt;
  shipments: CustomerShipment[];
  directDelivery: boolean;
  clientConfirmedReceiptAt?: string; // ISO
  clientConfirmedReceiptNote?: string;
  tracking: TrackingInfo;
  history: HistoryEntry[];
  messages: ChatMessage[];
  unreadForInternal: number;
  unreadForSupplier: number;
  /** Technical "Questions à poser" checklist answers saved with this quote (internal admin/commercial only). */
  checklist?: EstimationChecklistState;
  /** Strictly allowlisted question notes shared with the active external partner (supplier or forwarder). */
  sharedQuestionNotes?: SharedQuestionNote[];
  /** Safe non-numeric risk badge level ('none' | 'orange' | 'red'). */
  lastRiskLevel?: MarginRiskLevel;
  adminApproval?: {
    status: 'pending' | 'approved' | 'rejected';
    reason: MarginRiskArea | 'les_deux';
    requestedBy: string;
    requestedAt: string;
    requestNote?: string;
    requestedDepositMode?: DepositMode;
    requestedDepositValue?: number;
    rejectedDepositMode?: DepositMode;
    rejectedDepositValue?: number;
    riskLevel: 'red';
    decidedBy?: string;
    decidedAt?: string;
    comment?: string;
  };
  /** 14-day legal retraction window countdown end (ISO), set automatically when delivered. */
  retractionEndsAt?: string;
  /** Rental pre-delivery & post-return inspection (Commercial / Admin). */
  rentalInspection?: RentalInspectionInfo;
  /** Rental extension requests with 24h hold & bank validation workflow. */
  rentalExtensions?: RentalExtensionRequest[];
  /** Audit trail when freight forwarder acknowledges exceeding admin lead time. */
  forwarderDelayWarningConfirmed?: {
    confirmedAt: string;
    confirmedBy: string;
    selectedShippedDate: string;
    selectedArrivalDate: string;
    expectedMaxDays: number;
    actualDays: number;
    reason?: string;
  };
  /** Informative manual refund tracking (app never moves money). */
  refund?: RefundInfo;
  /** Explicit Payment group status override from the accordion header dropdown. */
  paymentGroupOverride?: PaymentGroupStatus | null;
  /** Cumulable Dossier statuses (devis_expire, validation_admin_requise, transfert_demande, annule_client). */
  dossierStatuses?: DossierGroupStatus[];
  /** Client cancellation flag & mandatory reason. */
  cancelledByClient?: boolean;
  cancelledReason?: string;
  /** Single pending (or last decided) dossier transfer request. */
  transferRequest?: TransferRequestInfo | null;
  /** Warehouse balance payment automation checkbox (default false when manually controlled). */
  autoSendBalanceRequest?: boolean;
  /** History of multi-channel balance payment request sends (channels, date, time). */
  balanceRequestLogs?: BalanceRequestLogEntry[];
  /** Override when admin authorizes (or commercial requests) delivery with unpaid balance. */
  deliverAnywayOverride?: DeliverAnywayOverride | null;
  /** Delivery proof state (NO plaintext 6-digit code ever exposed to staff). */
  deliveryProof?: DeliveryProofInfo | null;
  /** Arrival issue blocker (blocks auto balance send and delivery). */
  arrivalIssue?: ArrivalIssueInfo | null;
  /** Optional read-only rental contract metadata & signature for location document downloads. */
  rentalContract?: RentalContractInfo | null;
  contractSigned?: boolean;
  contractSignedAt?: string;
  /** True when admin requested the client to sign or re-sign the rental contract. */
  contractResignRequested?: boolean;
  contractResignRequestedAt?: string;
}

export type RefundStatus =
  | 'non_demande'
  | 'demande'
  | 'accepte'
  | 'effectue'
  | 'non_recu'
  | 'rembourse'
  | 'refuse';

export interface RefundInfo {
  status: RefundStatus;
  amountTTC?: number;
  reason?: string;
  transferReference?: string;
  adminNote?: string;
  requestedAt?: string;
  requestedBy?: string;
  acceptedAt?: string;
  acceptedBy?: string;
  sentAt?: string;
  sentBy?: string;
  /** 15 days after sentAt; auto-closes to 'rembourse' unless clientReportedMissing is true. */
  autoCloseAt?: string;
  clientReportedMissing?: boolean;
  clientReportedMissingAt?: string;
  clientReportedMissingNote?: string;
  closedAt?: string;
  closedAuto?: boolean;
  refusedAt?: string;
  refusedBy?: string;
}

export type NotificationChannel = 'email' | 'sms' | 'app';

export type NotificationEventType =
  // Legacy / existing keys kept for compatibility
  | 'estimation_creee'
  | 'estimation_envoyee'
  | 'paiement_demande'
  | 'paiement_declare'
  | 'paiement_confirme'
  | 'paiement_echec'
  | 'compte_active'
  | 'compte_desactive'
  | 'estimation_expiree'
  | 'commande_fournisseur'
  | 'commande_transitaire'
  | 'enlevement_usine'
  | 'livraison_transitaire'
  | 'retard_fournisseur'
  | 'date_modifiee'
  | 'reception_entrepot'
  | 'expedition_client'
  | 'rappel_solde'
  | 'livraison_effectuee'
  | 'reception_client_confirmee'
  | 'rappel_appel_client'
  | 'validation_admin'
  | 'appel_injoignable'
  | 'etape_suivi'
  | 'prolongation_location'
  // Groupe 3 : Remboursement
  | 'remboursement_demande'
  | 'remboursement_accepte'
  | 'remboursement_effectue'
  | 'remboursement_non_recu'
  | 'remboursement_clos_auto'
  // Groupe 7 : Estimations et suivi commercial
  | 'estimation_consultee'
  | 'estimation_nouvelle_version'
  | 'estimation_acceptee'
  | 'estimation_refusee'
  | 'dossier_reassigne'
  | 'commande_racheter_creee'
  // Groupe 8 : Location et prolongations
  | 'prolongation_approuvee_bloc24h'
  | 'prolongation_refusee'
  | 'prolongation_bloc24h_rappel'
  | 'prolongation_bloc24h_expire'
  | 'prolongation_client_paye'
  | 'prolongation_confirmee'
  | 'prolongation_paiement_refuse'
  | 'prolongation_revalidee_manuel'
  | 'location_conflit_detecte'
  | 'location_rappel_debut'
  | 'location_rappel_fin'
  | 'location_retard_retour'
  // Groupe 9 : Contrôle qualité et entrepôt
  | 'controle_entrepot_demande'
  | 'location_a_inspecter_depart'
  | 'materiel_pret_usage'
  | 'defaut_avant_livraison'
  | 'retour_materiel_a_controler'
  | 'retour_materiel_conforme'
  | 'casse_panne_retour'
  // Groupe 10 : Rétractation, retours et litiges
  | 'retractation_debut_14j'
  | 'retractation_fin_proche'
  | 'retractation_ecoulee_archive'
  | 'demande_retractation_client'
  | 'litige_ouvert'
  | 'litige_nouvelle_reponse'
  | 'litige_resolu'
  // Groupe 11 : Validations internes et sécurité
  | 'alerte_risque_marge'
  | 'validation_admin_attente'
  | 'expedition_forcee_solde_impaye'
  | 'acces_refuse_ressource'
  // Groupe 12 : Administration et maintenance
  | 'nettoyage_expirations_effectue'
  | 'dossier_corbeille'
  | 'dossier_restaure'
  | 'dossier_supprime_definitif'
  | 'rappel_groupe_solde_envoye';

export interface CustomNotificationEvent {
  id: string;
  label: string;
  isCustom: true;
}

export interface NotificationTemplateSet {
  email?: {subject: string; body: string};
  sms?: {body: string};
  app?: {title: string; body: string};
}

export interface AppNotification {
  id: string;
  event: NotificationEventType;
  title: string;
  body: string;
  createdAt: string; // ISO
  channels: NotificationChannel[];
  read: boolean;
  targetRoles: UserRole[];
  targetCustomerId?: string;
  targetSupplierId?: string;
  targetForwarderId?: string;
  estimationId?: string;
  estimationNumber?: string;
  orderNumber?: string;
}

export interface PixiaTechSettings {
  calendarMode: CalendarMode;
  defaultSupplierLeadDays: number;
  defaultSupplierPrepMaxDays?: number;
  defaultForwarderLeadDays?: number;
  defaultInternalLeadDays: number;
  clientMarginDays?: number;
  defaultValidityDays: number;
  defaultDepositPercent: number;
  requireFullPaymentBeforeShipment: boolean;
  activateAccountOnDeposit: boolean;
  commercialCanSeePurchasePrices: boolean;
  warehouseName: string;
  warehouseAddress: string;
  channelsByEvent: Record<NotificationEventType, NotificationChannel[]>;
  customNotificationEvents?: CustomNotificationEvent[];
  channelsByCustomEvent?: Record<string, NotificationChannel[]>;
  notificationTemplates?: Record<string, NotificationTemplateSet>;
  marginRisk?: MarginRiskSettings;
  trackingLocationPresets?: string[];
  trackingStageNotify?: Record<string, boolean>;
  /** Admin-editable list of event IDs displaying the green "conseillé" marker. */
  recommendedNotificationEvents?: string[];
  /** Global "Afficher l'aide" toggle for section/option contextual help icons. */
  showContextualHelp?: boolean;
  /** User-facing groundwork flag for future Firebase Cloud Messaging push notifications. */
  pushNotificationsEnabled?: boolean;
  /** Admin-only toggles for solutions offered to clients on arrival issue. */
  arrivalIssueSolutions?: ArrivalIssueSolutionSettings;
  /** Per-account language overrides for suppliers & forwarders (keyed by account ID). */
  partnerLanguages?: Record<string, PartnerLanguageCode>;
}

export type SortOption = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

export interface EstimationFilters {
  channel: OriginChannel | 'all';
  emailVerified: 'all' | 'verified' | 'unverified';
  supplierId: string;
  paymentStatus: PaymentStatus | 'all';
  dateFrom: string;
  dateTo: string;
  sortBy: SortOption;
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  text: string;
}

export const EXPIRED_MOTIF =
  "Le client n'a pas confirmé son estimation dans le délai imparti.";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrateur',
  commercial: 'Commercial',
  entrepot: 'Entrepôt',
  fournisseur: 'Fournisseur',
  transitaire: 'Transitaire',
  client: 'Client',
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  commercial: 'Commercial',
  entrepot: 'Entrepôt',
  fournisseur: 'Fournisseur',
  transitaire: 'Transitaire',
  client: 'Client',
};

export const CHANNEL_LABELS: Record<OriginChannel, string> = {
  configurateur: 'Configurateur guidé',
  manuel: 'Manuel',
  robot: 'Robot',
  boutique: 'Boutique en ligne',
};

export const CUSTOMER_ACCESS_LABELS: Record<CustomerAccessStatus, string> = {
  provisional: 'Provisoire',
  active: 'Compte actif',
  disabled: 'Désactivé',
};

export const STATUS_LABELS: Record<EstimationStatus, string> = {
  en_attente: 'En attente',
  en_attente_validation_admin: 'En attente validation admin',
  traite: 'Traité',
  loue: 'Loué',
  termine: 'Terminé',
  retourne: 'Retourné',
  fournisseur: 'Commande',
  en_livraison: 'En transit',
  livre: 'Réceptionné',
  reception_confirmee: 'Contrôlé',
  livraison_client: 'Livraison client',
  archive: 'Archivé',
  corbeille: 'Corbeille',
};

export const SUPPLIER_STATUS_LABELS: Partial<Record<EstimationStatus, string>> = {
  fournisseur: 'Commande',
  en_livraison: 'En livraison',
  livre: 'Livré',
  reception_confirmee: 'Réception confirmée',
};

export const FORWARDER_STATUS_LABELS: Partial<Record<EstimationStatus, string>> = {
  fournisseur: 'À récupérer',
  en_livraison: 'En transit',
  livre: 'Livré',
  reception_confirmee: 'Livré',
  livraison_client: 'Livré',
};

export const STATUS_TINTS: Record<EstimationStatus, string> = {
  en_attente: 'var(--st-en_attente)',
  en_attente_validation_admin: '#e11d48',
  traite: 'var(--st-traite)',
  loue: 'var(--st-loue)',
  termine: 'var(--st-termine)',
  retourne: 'var(--st-retourne)',
  fournisseur: 'var(--st-fournisseur)',
  en_livraison: 'var(--st-en_livraison)',
  livre: 'var(--st-livre)',
  reception_confirmee: 'var(--st-reception_confirmee)',
  livraison_client: 'var(--st-livraison_client)',
  archive: 'var(--st-archive)',
  corbeille: 'var(--st-corbeille)',
};

export const STATUS_TEXT_CLASSES: Record<EstimationStatus, string> = {
  en_attente: 'text-amber-500',
  en_attente_validation_admin: 'text-rose-700 dark:text-[#ff7a8a]',
  traite: 'text-[var(--st-traite)]',
  loue: 'text-[var(--st-loue)]',
  termine: 'text-[var(--st-termine)]',
  retourne: 'text-[var(--st-retourne)]',
  fournisseur: 'text-[var(--st-fournisseur)]',
  en_livraison: 'text-sky-500',
  livre: 'text-[var(--st-livre)]',
  reception_confirmee: 'text-emerald-500',
  livraison_client: 'text-indigo-500',
  archive: 'text-[var(--st-archive)]',
  corbeille: 'text-[var(--st-corbeille)]',
};

export const STATUS_BAR_CLASSES: Record<EstimationStatus, string> = {
  en_attente: 'bg-amber-500',
  en_attente_validation_admin: 'bg-rose-600 dark:bg-[#ff7a8a]',
  traite: 'bg-[var(--st-traite)]',
  loue: 'bg-[var(--st-loue)]',
  termine: 'bg-[var(--st-termine)]',
  retourne: 'bg-[var(--st-retourne)]',
  fournisseur: 'bg-[var(--st-fournisseur)]',
  en_livraison: 'bg-sky-500',
  livre: 'bg-[var(--st-livre)]',
  reception_confirmee: 'bg-emerald-500',
  livraison_client: 'bg-indigo-500',
  archive: 'bg-[var(--st-archive)]',
  corbeille: 'bg-[var(--st-corbeille)]',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  non_demande: 'Non demandé',
  en_attente: 'En attente de paiement',
  paiement_declare: 'Paiement déclaré par le client',
  partiellement_paye: 'Acompte réglé',
  paye: 'Payé',
  echec: 'Échec paiement',
  expire: 'Lien expiré',
  rembourse: 'Remboursé',
};

export const PAYMENT_STATUS_TEXT_CLASSES: Record<PaymentStatus, string> = {
  non_demande: 'text-[var(--muted)]',
  en_attente: 'text-amber-700 dark:text-[#f3ad66]',
  paiement_declare: 'text-purple-700 dark:text-purple-300',
  partiellement_paye: 'text-sky-700 dark:text-[#6ecbff]',
  paye: 'text-emerald-700 dark:text-[#4fdc9f]',
  echec: 'text-rose-700 dark:text-[#ff7a8a]',
  expire: 'text-slate-600 dark:text-[#a4a2b2]',
  rembourse: 'text-violet-700 dark:text-[#c59bff]',
};

export const PAYMENT_STATUS_BADGE_CLASSES: Record<PaymentStatus, string> = {
  non_demande:
    'bg-slate-900/[0.045] text-[var(--muted)] ring-1 ring-inset ring-slate-900/10 dark:bg-white/[0.05] dark:ring-white/10',
  en_attente:
    'bg-amber-500/12 text-amber-800 ring-1 ring-inset ring-amber-600/25 dark:bg-[#f3ad66]/14 dark:text-[#f7c894] dark:ring-[#f3ad66]/30',
  paiement_declare:
    'bg-purple-500/14 text-purple-800 ring-1 ring-inset ring-purple-600/30 dark:bg-purple-400/16 dark:text-purple-200 dark:ring-purple-400/35',
  partiellement_paye:
    'bg-sky-500/12 text-sky-800 ring-1 ring-inset ring-sky-600/25 dark:bg-[#6ecbff]/14 dark:text-[#98dbff] dark:ring-[#6ecbff]/30',
  paye:
    'bg-emerald-500/14 text-emerald-800 ring-1 ring-inset ring-emerald-600/30 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7] dark:ring-[#4fdc9f]/35',
  echec:
    'bg-rose-500/12 text-rose-800 ring-1 ring-inset ring-rose-600/25 dark:bg-[#ff7a8a]/14 dark:text-[#ffb3bc] dark:ring-[#ff7a8a]/30',
  expire:
    'bg-slate-500/12 text-slate-700 ring-1 ring-inset ring-slate-500/25 dark:bg-white/[0.08] dark:text-[#b5b3c4] dark:ring-white/15',
  rembourse:
    'bg-violet-500/12 text-violet-800 ring-1 ring-inset ring-violet-600/25 dark:bg-[#c59bff]/14 dark:text-[#dbc2ff] dark:ring-[#c59bff]/30',
};

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  integral: 'Facture',
  acompte: 'Facture d’acompte',
  solde: 'Facture de solde',
  avoir: 'Avoir',
};

export const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  a_commander: 'À commander',
  creee: 'Commande créée',
  en_preparation: 'En préparation',
  expediee: 'Expédiée',
  en_transit: 'En transit',
  receptionnee: 'Réceptionnée',
  controlee: 'Contrôlée',
  directe: 'Livraison directe',
};

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  a_preparer: 'À préparer',
  en_preparation: 'En préparation',
  prete: 'Prête à partir',
  expediee: 'Expédiée',
  en_livraison: 'En livraison',
  livree: 'Livrée',
};

export const SHIPMENT_METHOD_LABELS: Record<ShipmentMethod, string> = {
  transporteur: 'Transporteur',
  installation: 'Livraison + installation',
  retrait: 'Retrait entrepôt',
  direct_fournisseur: 'Direct fournisseur',
};

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEventType, string> = {
  estimation_creee: 'Nouvelle estimation créée (client ou configurateur)',
  estimation_envoyee: 'Estimation envoyée au client',
  paiement_demande: 'Facture / lien de paiement envoyé',
  paiement_declare: 'Paiement déclaré par le client (vérification requise)',
  paiement_confirme: 'Paiement confirmé',
  paiement_echec: 'Échec de paiement',
  compte_active: 'Compte client activé',
  compte_desactive: 'Compte provisoire désactivé',
  estimation_expiree: 'Estimation expirée (30 j)',
  commande_fournisseur: 'Commande transmise au fournisseur',
  commande_transitaire: 'Commande assignée au transitaire',
  enlevement_usine: 'Commande récupérée chez l’usine',
  livraison_transitaire: 'Commande livrée par le transitaire',
  retard_fournisseur: 'Retard fournisseur signalé',
  date_modifiee: 'Changement de date annoncé au client',
  reception_entrepot: 'Réception à l’entrepôt PixiaTech',
  expedition_client: 'Expédition vers le client',
  rappel_solde: 'Rappel de règlement du solde',
  livraison_effectuee: 'Livraison client effectuée',
  reception_client_confirmee: 'Réception confirmée par le client',
  rappel_appel_client: 'Rappel d’appel client',
  validation_admin: 'Validation admin accordée ou refusée',
  appel_injoignable: 'Client injoignable (occupé / répondeur)',
  etape_suivi: 'Nouvelle étape de suivi colis',
  prolongation_location: 'Demande de prolongation de location reçue',
  remboursement_demande: 'Remboursement demandé',
  remboursement_accepte: 'Remboursement accepté (délai 2 à 3 jours ouvrables)',
  remboursement_effectue: 'Remboursement effectué (virement parti)',
  remboursement_non_recu: 'Client signale ne rien avoir reçu',
  remboursement_clos_auto: 'Remboursement clos automatiquement (15 j)',
  estimation_consultee: 'Estimation consultée / ouverte par le client',
  estimation_nouvelle_version: 'Nouvelle version d’estimation émise (v2, v3…)',
  estimation_acceptee: 'Estimation acceptée / passée en « Traité »',
  estimation_refusee: 'Client signale « Pas intéressé » / dossier refusé',
  dossier_reassigne: 'Dossier réassigné à un autre commercial',
  commande_racheter_creee: 'Commande « Racheter » créée depuis un ancien dossier',
  prolongation_approuvee_bloc24h: 'Prolongation approuvée, blocage 24 h activé (lien de paiement)',
  prolongation_refusee: 'Prolongation refusée (avec motif)',
  prolongation_bloc24h_rappel: 'Blocage 24 h bientôt expiré (rappel 2 h avant libération)',
  prolongation_bloc24h_expire: 'Blocage 24 h expiré, créneau libéré',
  prolongation_client_paye: 'Client déclare « J’ai payé » (prolongation)',
  prolongation_confirmee: 'Prolongation confirmée après validation bancaire',
  prolongation_paiement_refuse: 'Paiement de prolongation refusé / non reçu, créneau libéré',
  prolongation_revalidee_manuel: 'Paiement tardif revalidé manuellement',
  location_conflit_detecte: 'Conflit de disponibilité détecté (« déjà loué »)',
  location_rappel_debut: 'Rappel avant début de location (J-1)',
  location_rappel_fin: 'Rappel avant fin de location / retour matériel (J-1 et jour J)',
  location_retard_retour: 'Retard de retour de location',
  controle_entrepot_demande: 'Contrôle entrepôt demandé (à réception fournisseur)',
  location_a_inspecter_depart: 'Location à inspecter avant départ',
  materiel_pret_usage: 'Matériel déclaré « Prêt à l’usage »',
  defaut_avant_livraison: 'Défaut signalé avant livraison (bloque le départ)',
  retour_materiel_a_controler: 'Retour matériel à contrôler',
  retour_materiel_conforme: 'Retour matériel conforme',
  casse_panne_retour: 'Casse ou panne signalée au retour',
  retractation_debut_14j: 'Début du délai de rétractation de 14 jours (à la livraison)',
  retractation_fin_proche: 'Fin prochaine du délai de rétractation (J-2)',
  retractation_ecoulee_archive: 'Délai de rétractation écoulé, commande archivée (« Mes commandes »)',
  demande_retractation_client: 'Demande de rétractation / retour initiée par le client',
  litige_ouvert: 'Litige ouvert par le client',
  litige_nouvelle_reponse: 'Nouvelle réponse / pièce jointe sur un litige',
  litige_resolu: 'Litige résolu / clôturé',
  alerte_risque_marge: 'Alerte risque marge (orange ou rouge) déclenchée',
  validation_admin_attente: 'Demande de validation admin en attente (marge, acompte, dérogation)',
  expedition_forcee_solde_impaye: 'Expédition forcée par l’admin malgré solde impayé',
  acces_refuse_ressource: 'Accès refusé à une ressource non autorisée',
  nettoyage_expirations_effectue: 'Nettoyage des estimations expirées effectué',
  dossier_corbeille: 'Dossier mis à la corbeille',
  dossier_restaure: 'Dossier restauré depuis la corbeille ou les archives',
  dossier_supprime_definitif: 'Suppression définitive d’un dossier (trace d’audit)',
  rappel_groupe_solde_envoye: 'Rappel groupé de solde envoyé (récapitulatif de campagne)',
};

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  email: 'E-mail',
  sms: 'SMS',
  app: 'App',
};

export interface TabDefinition {
  id: StatusTabId;
  label: string;
  statuses: EstimationStatus[];
}

export const VENTE_TABS: TabDefinition[] = [
  {id: 'en_attente', label: 'En attente', statuses: ['en_attente', 'en_attente_validation_admin']},
  {id: 'traite', label: 'Traité', statuses: ['traite']},
  {id: 'retourne', label: 'Retourné', statuses: ['retourne']},
  {id: 'fournisseur', label: 'Fournisseur', statuses: ['fournisseur']},
  {id: 'transitaire', label: 'Transitaire', statuses: ['fournisseur', 'en_livraison']},
  {
    id: 'entrepot',
    label: 'Entrepôt',
    statuses: ['livre', 'reception_confirmee', 'livraison_client'],
  },
  {id: 'archive', label: 'Archivé', statuses: ['archive']},
  {id: 'corbeille', label: 'Corbeille', statuses: ['corbeille']},
];

export const ENTREPOT_TABS: TabDefinition[] = [
  {
    id: 'entrepot',
    label: 'Entrepôt',
    statuses: ['livre', 'reception_confirmee', 'livraison_client'],
  },
  {id: 'archive', label: 'Archive', statuses: ['archive']},
];

export const LOGISTICS_TABS = ENTREPOT_TABS;

export const LOCATION_TABS: TabDefinition[] = [
  {id: 'en_attente', label: 'En attente', statuses: ['en_attente', 'en_attente_validation_admin']},
  {id: 'traite', label: 'Traité', statuses: ['traite']},
  {id: 'loue', label: 'Loué', statuses: ['loue']},
  {id: 'archive', label: 'Archivé', statuses: ['termine', 'archive']},
  {id: 'corbeille', label: 'Corbeille', statuses: ['corbeille']},
];

export const SUPPLIER_TABS: TabDefinition[] = [
  {id: 'a_preparer', label: 'À préparer', statuses: ['fournisseur']},
  {id: 'prete', label: 'Prête', statuses: ['fournisseur']},
  {
    id: 'archive',
    label: 'Archive',
    statuses: ['en_livraison', 'livre', 'reception_confirmee', 'livraison_client', 'archive'],
  },
];

export const FORWARDER_TABS: TabDefinition[] = [
  {id: 'a_recuperer', label: 'À récupérer', statuses: ['fournisseur']},
  {id: 'en_cours', label: 'En cours', statuses: ['en_livraison']},
  {id: 'livre_entrepot', label: 'Livré à l’entrepôt', statuses: ['livre']},
  {id: 'archive', label: 'Archive', statuses: ['reception_confirmee', 'livraison_client', 'archive']},
];

export function isOrderStatus(status: EstimationStatus): boolean {
  return (
    status === 'fournisseur' ||
    status === 'en_livraison' ||
    status === 'livre' ||
    status === 'reception_confirmee' ||
    status === 'livraison_client'
  );
}

/** Keeps suppliers seeing only their own Leg A progress regardless of Leg B state */
export function getSupplierEffectiveStatus(est: Estimation): EstimationStatus | null {
  if (!est.supplierId) return null;
  if (
    est.status === 'fournisseur' ||
    est.status === 'en_livraison' ||
    est.status === 'livre' ||
    est.status === 'reception_confirmee'
  ) {
    return est.status;
  }
  if (est.status === 'livraison_client') {
    if (est.directDelivery) {
      const s = est.shipments?.[0]?.status;
      if (est.clientConfirmedReceiptAt) return 'reception_confirmee';
      if (
        s === 'livree' ||
        est.receipt?.status === 'receptionnee' ||
        est.receipt?.status === 'controlee'
      ) {
        return 'livre';
      }
      if (
        s === 'expediee' ||
        s === 'en_livraison' ||
        est.receipt?.status === 'expediee' ||
        est.receipt?.status === 'en_transit'
      ) {
        return 'en_livraison';
      }
      return 'fournisseur';
    }
    return 'reception_confirmee';
  }
  return null;
}

/** Computes simplified 3-stage status for the assigned freight forwarder (transitaire). */
export function getForwarderEffectiveStatus(est: Estimation): EstimationStatus | null {
  if (!est.forwarderId) return null;
  if (
    est.deliveredAt ||
    est.status === 'livre' ||
    est.status === 'reception_confirmee' ||
    (est.status === 'livraison_client' &&
      (est.shipments?.[0]?.status === 'livree' || est.directDelivery === false))
  ) {
    return 'livre';
  }
  if (est.pickedUpAt || est.status === 'en_livraison') {
    return 'en_livraison';
  }
  if (
    est.status === 'fournisseur' ||
    est.status === 'retourne' ||
    est.status === 'livraison_client'
  ) {
    return 'fournisseur';
  }
  return null;
}

export function getDisplayStatusLabel(status: EstimationStatus, role: UserRole): string {
  if (role === 'fournisseur') {
    return SUPPLIER_STATUS_LABELS[status] ?? STATUS_LABELS[status] ?? String(status);
  }
  if (role === 'transitaire') {
    return FORWARDER_STATUS_LABELS[status] ?? STATUS_LABELS[status] ?? String(status);
  }
  return STATUS_LABELS[status] ?? String(status);
}

export function isOrderDeliveredToClient(est: Estimation): boolean {
  if (est.clientConfirmedReceiptAt) return true;
  if (est.leadTime?.actualClientDeliveryDate) return true;
  const shipments = Array.isArray(est.shipments) ? est.shipments : [];
  return shipments.length > 0 && shipments.every((s) => s.status === 'livree');
}

export function getCoherentOrderStatusLabel(
  est: Estimation,
  effectiveStatus: EstimationStatus,
  role: UserRole,
): string {
  if (role === 'fournisseur') {
    if (effectiveStatus === 'fournisseur') {
      return est.supplierReadyAt ? 'Prête' : 'En préparation';
    }
    if (effectiveStatus === 'en_livraison') return 'Récupérée';
    if (effectiveStatus === 'livre' || effectiveStatus === 'reception_confirmee') {
      return 'Livrée à l’entrepôt';
    }
    return SUPPLIER_STATUS_LABELS[effectiveStatus] ?? STATUS_LABELS[effectiveStatus];
  }
  if (role === 'transitaire') {
    if (effectiveStatus === 'fournisseur') return 'À récupérer';
    if (effectiveStatus === 'en_livraison') return 'Récupérée';
    if (
      effectiveStatus === 'livre' ||
      effectiveStatus === 'reception_confirmee' ||
      effectiveStatus === 'livraison_client'
    ) {
      return 'Livrée à l’entrepôt';
    }
    return FORWARDER_STATUS_LABELS[effectiveStatus] ?? STATUS_LABELS[effectiveStatus];
  }
  if (est.mode === 'vente') {
    if (effectiveStatus === 'fournisseur') {
      return est.supplierReadyAt ? 'Prête' : 'En préparation';
    }
    if (effectiveStatus === 'en_livraison') {
      return 'Récupérée';
    }
    if (effectiveStatus === 'livre' || effectiveStatus === 'reception_confirmee') {
      return 'Livrée à l’entrepôt';
    }
    if (effectiveStatus === 'livraison_client') {
      return isOrderDeliveredToClient(est) ? 'Livrée au client' : 'Livraison client';
    }
  }
  return STATUS_LABELS[effectiveStatus] ?? String(effectiveStatus);
}

export function matchesSupplierTab(est: Estimation, tabId: StatusTabId): boolean {
  if (tabId === 'a_preparer') {
    return est.status === 'fournisseur' && !est.supplierReadyAt && !est.pickedUpAt && !est.deliveredAt;
  }
  if (tabId === 'prete') {
    return est.status === 'fournisseur' && Boolean(est.supplierReadyAt) && !est.pickedUpAt && !est.deliveredAt;
  }
  if (tabId === 'archive') {
    return (
      Boolean(est.pickedUpAt) ||
      Boolean(est.deliveredAt) ||
      est.status === 'en_livraison' ||
      est.status === 'livre' ||
      est.status === 'reception_confirmee' ||
      est.status === 'livraison_client' ||
      est.status === 'archive'
    );
  }
  return false;
}

export function matchesForwarderTab(est: Estimation, tabId: StatusTabId): boolean {
  if (tabId === 'a_recuperer') {
    return est.status === 'fournisseur' && !est.pickedUpAt && !est.deliveredAt;
  }
  if (tabId === 'en_cours') {
    return est.status === 'en_livraison' && !est.deliveredAt;
  }
  if (tabId === 'livre_entrepot') {
    return est.status === 'livre';
  }
  if (tabId === 'archive') {
    return (
      est.status === 'reception_confirmee' ||
      est.status === 'livraison_client' ||
      est.status === 'archive'
    );
  }
  return false;
}

export interface PreviousStepTarget {
  targetStatus: EstimationStatus;
  shortLabel: string;
  actionLabel: string;
  extraUpdates: Record<string, unknown>;
}

/**
 * Computes the exact 1-step rollback target for an estimation/order so an admin
 * or commercial can undo an accidental action without restarting from scratch.
 */
export function getPreviousStepTarget(est: Estimation): PreviousStepTarget | null {
  if (est.isLocked) return null;
  const st = est.status;

  if (st === 'archive') {
    let target: EstimationStatus | null =
      est.previousStatus && est.previousStatus !== 'archive' && est.previousStatus !== 'corbeille'
        ? est.previousStatus
        : null;
    if (!target && Array.isArray(est.history)) {
      for (const h of est.history) {
        if (h?.fromStatus && h.fromStatus !== 'archive' && h.fromStatus !== 'corbeille') {
          target = h.fromStatus;
          break;
        }
      }
    }
    if (!target) {
      if (
        est.deliveryProof?.verified ||
        (est.shipments ?? []).some((s) => s.status === 'livree' || s.status === 'en_livraison')
      ) {
        target = 'livraison_client';
      } else if (est.receipt?.actualReceiptDate) {
        target = 'reception_confirmee';
      } else if (est.deliveredAt) {
        target = 'livre';
      } else if (est.pickedUpAt) {
        target = 'en_livraison';
      } else if (est.supplierId) {
        target = 'fournisseur';
      } else {
        target = 'traite';
      }
    }
    const nextShipments = (est.shipments ?? []).map((s) =>
      s.status === 'livree'
        ? { ...s, status: 'en_livraison' as const, deliveredDate: '' }
        : s,
    );
    const nextDeliveryProof = est.deliveryProof
      ? {
          ...est.deliveryProof,
          verified: false,
          status: 'to_verify' as const,
          verifiedAt: undefined,
        }
      : undefined;
    const nextLeadTime = est.leadTime?.actualClientDeliveryDate
      ? { ...est.leadTime, actualClientDeliveryDate: undefined }
      : est.leadTime;
    return {
      targetStatus: target,
      shortLabel: STATUS_LABELS[target] ?? target,
      actionLabel: `Annuler l’archivage (revenir à « ${STATUS_LABELS[target] ?? target} »)`,
      extraUpdates: {
        ...(nextShipments.length > 0 ? { shipments: nextShipments } : {}),
        ...(nextDeliveryProof ? { deliveryProof: nextDeliveryProof } : {}),
        ...(nextLeadTime ? { leadTime: nextLeadTime } : {}),
      },
    };
  }

  if (st === 'livraison_client') {
    const target: EstimationStatus = est.receipt?.actualReceiptDate ? 'reception_confirmee' : 'livre';
    const nextShipments = (est.shipments ?? []).map((s) => ({
      ...s,
      status: 'a_preparer' as const,
      deliveredDate: '',
    }));
    return {
      targetStatus: target,
      shortLabel: STATUS_LABELS[target] ?? 'Entrepôt',
      actionLabel: `Revenir à l’étape précédente (« ${STATUS_LABELS[target] ?? target} »)`,
      extraUpdates: {
        ...(nextShipments.length > 0 ? { shipments: nextShipments } : {}),
        deliveryProof: null,
        leadTime: est.leadTime
          ? { ...est.leadTime, actualClientDeliveryDate: undefined }
          : undefined,
      },
    };
  }

  if (st === 'reception_confirmee') {
    return {
      targetStatus: 'livre',
      shortLabel: 'Livrée à l’entrepôt',
      actionLabel: 'Revenir à « Livrée à l’entrepôt »',
      extraUpdates: {
        receiptConfirmed: false,
        receipt: {
          ...est.receipt,
          status: 'en_transit',
          actualReceiptDate: '',
          checkedAt: undefined,
          checkedBy: undefined,
        },
      },
    };
  }

  if (st === 'livre') {
    return {
      targetStatus: 'en_livraison',
      shortLabel: 'En transit',
      actionLabel: 'Revenir à « En transit » (Transitaire)',
      extraUpdates: {
        deliveredAt: null,
        forwarderStatus: 'en_cours',
      },
    };
  }

  if (st === 'en_livraison') {
    return {
      targetStatus: 'fournisseur',
      shortLabel: 'Chez fournisseur',
      actionLabel: 'Revenir à « Chez fournisseur »',
      extraUpdates: {
        pickedUpAt: null,
        deliveredAt: null,
        forwarderStatus: null,
      },
    };
  }

  if (st === 'fournisseur') {
    if (est.supplierReadyAt) {
      return {
        targetStatus: 'fournisseur',
        shortLabel: 'À préparer',
        actionLabel: 'Annuler « Prête à être livrée »',
        extraUpdates: {
          supplierReadyAt: null,
          supplierReadyForDelivery: false,
          supplierStatus: 'a_preparer',
        },
      };
    }
    return {
      targetStatus: 'traite',
      shortLabel: 'Traité',
      actionLabel: 'Revenir à « Traité »',
      extraUpdates: {
        supplierReadyAt: null,
        supplierReadyForDelivery: false,
      },
    };
  }

  if (st === 'traite') {
    return {
      targetStatus: 'en_attente',
      shortLabel: 'En attente',
      actionLabel: 'Revenir à « En attente »',
      extraUpdates: {},
    };
  }

  return null;
}

export function matchesStatusTab(est: Estimation, tab: TabDefinition): boolean {
  if (tab.id === 'a_preparer' || tab.id === 'prete') {
    return matchesSupplierTab(est, tab.id);
  }
  if (tab.id === 'a_recuperer' || tab.id === 'en_cours' || tab.id === 'livre_entrepot') {
    return matchesForwarderTab(est, tab.id);
  }
  if (tab.id === 'fournisseur') {
    // Keep orders in the single Admin/Commercial Fournisseur tab through Reçue, À préparer, and Prête
    return est.status === 'fournisseur' && !est.pickedUpAt && Boolean(est.supplierId);
  }
  if (tab.id === 'transitaire') {
    return (
      (est.status === 'fournisseur' &&
        !est.pickedUpAt &&
        Boolean(est.forwarderId) &&
        (Boolean(est.supplierReadyAt) || !est.supplierId)) ||
      (est.status === 'fournisseur' && Boolean(est.supplierReadyAt) && !est.pickedUpAt) ||
      est.status === 'en_livraison' ||
      est.status === 'livre'
    );
  }
  if (tab.id === 'entrepot') {
    return (
      est.status === 'livre' ||
      est.status === 'reception_confirmee' ||
      est.status === 'livraison_client'
    );
  }
  const statusStr = String(est.status || '');
  if (statusStr === 'sent' && tab.statuses.includes('en_attente')) {
    return true;
  }
  if (statusStr === 'rented' && tab.statuses.includes('loue')) {
    return true;
  }
  return tab.statuses.includes(est.status);
}

export interface SupplierPrepStatus {
  maxDays: number;
  readAt: string;
  deadlineMs: number;
  expectedReadyAt: string;
  announced: boolean;
  remainingMs: number;
  overdue: boolean;
  label: string;
}

export function getSupplierPrepStatus(
  est: Estimation,
  defaultMaxDays = 3,
  nowMs = Date.now(),
): SupplierPrepStatus | null {
  if (!est.supplierReadAt || est.supplierReadyAt || est.pickedUpAt || est.deliveredAt) {
    return null;
  }
  const readMs = Date.parse(est.supplierReadAt);
  if (!Number.isFinite(readMs)) return null;
  const maxDays = Math.max(1, est.supplierExpectedDays ?? est.supplierPrepMaxDays ?? defaultMaxDays ?? 3);
  const announcedMs = est.supplierExpectedReadyAt ? Date.parse(est.supplierExpectedReadyAt) : NaN;
  const deadlineMs = Number.isFinite(announcedMs)
    ? announcedMs
    : readMs + maxDays * 24 * 60 * 60 * 1000;
  const expectedReadyAt = new Date(deadlineMs).toISOString();
  const remainingMs = deadlineMs - nowMs;
  const overdue = remainingMs < 0;
  const absHours = Math.ceil(Math.abs(remainingMs) / (60 * 60 * 1000));
  const days = Math.floor(absHours / 24);
  const hours = absHours % 24;
  const span = days > 0 ? `${days} j${hours > 0 ? ` ${hours} h` : ''}` : `${Math.max(1, absHours)} h`;
  return {
    maxDays,
    readAt: est.supplierReadAt,
    deadlineMs,
    expectedReadyAt,
    announced: typeof est.supplierExpectedDays === 'number' || Number.isFinite(announcedMs),
    remainingMs,
    overdue,
    label: overdue
      ? `Retard préparation (+${span})`
      : `Prête dans ${span}`,
  };
}

export function getTabsForView(role: UserRole, mode: EstimationMode): TabDefinition[] {
  if (role === 'fournisseur') return SUPPLIER_TABS;
  if (role === 'transitaire') return FORWARDER_TABS;
  if (role === 'entrepot') return mode === 'vente' ? ENTREPOT_TABS : LOCATION_TABS.slice(0, 4);
  return mode === 'vente' ? VENTE_TABS : LOCATION_TABS;
}

export const DEFAULT_FILTERS: EstimationFilters = {
  channel: 'all',
  emailVerified: 'all',
  supplierId: 'all',
  paymentStatus: 'all',
  dateFrom: '',
  dateTo: '',
  sortBy: 'date_desc',
};

export const DEFAULT_PAYMENT_CONFIG: PaymentConfig = {
  planType: 'integral',
  depositMode: 'percent',
  depositValue: 30,
  balanceDue: 'avant_expedition',
};

export const DEFAULT_SETTINGS: PixiaTechSettings = {
  calendarMode: 'calendaires',
  defaultSupplierLeadDays: 10,
  defaultSupplierPrepMaxDays: 3,
  defaultForwarderLeadDays: 6,
  defaultInternalLeadDays: 5,
  clientMarginDays: 3,
  defaultValidityDays: 30,
  defaultDepositPercent: 30,
  requireFullPaymentBeforeShipment: true,
  activateAccountOnDeposit: true,
  commercialCanSeePurchasePrices: false,
  warehouseName: 'Entrepôt PixiaTech · Pantin',
  warehouseAddress: '18 rue Denis Papin, 93500 Pantin',
  channelsByEvent: {
    ...buildAllDisabledChannelsMap(),
    estimation_creee: [],
    estimation_envoyee: [],
    paiement_demande: [],
    paiement_declare: ['app'],
    paiement_confirme: [],
    paiement_echec: [],
    compte_active: [],
    compte_desactive: [],
    estimation_expiree: [],
    commande_fournisseur: [],
    commande_transitaire: [],
    enlevement_usine: [],
    livraison_transitaire: [],
    retard_fournisseur: [],
    date_modifiee: [],
    reception_entrepot: [],
    expedition_client: [],
    rappel_solde: [],
    livraison_effectuee: [],
    reception_client_confirmee: [],
    rappel_appel_client: [],
    validation_admin: ['app'],
    appel_injoignable: [],
    etape_suivi: [],
    prolongation_location: [],
  } as unknown as Record<NotificationEventType, NotificationChannel[]>,
  customNotificationEvents: [],
  channelsByCustomEvent: {},
  notificationTemplates: {},
  marginRisk: {...DEFAULT_MARGIN_RISK_SETTINGS},
  trackingLocationPresets: [
    'Port de départ',
    'Aéroport de départ',
    'En vol',
    'Port d’arrivée',
    'Douane',
    'Hub régional',
    'Entrepôt PixiaTech',
  ],
  trackingStageNotify: {
    enlevement: false,
    port_depart: false,
    en_transit: true,
    douane: true,
    hub_regional: false,
    entrepot: true,
    en_livraison: true,
    livre: true,
  },
  recommendedNotificationEvents: [...DEFAULT_RECOMMENDED_NOTIFICATION_EVENTS],
  showContextualHelp: true,
  pushNotificationsEnabled: false,
  arrivalIssueSolutions: {
    reorderEnabled: true,
    refundEnabled: true,
  },
  partnerLanguages: {
    'sup-novaled': 'zh',
    'sup-euroscreen': 'en',
    'sup-lumipro': 'fr',
    'fwd-bollore': 'fr',
    'fwd-kuehne': 'en',
    'fwd-dhl': 'en',
  },
};

export const CARRIERS = [
  'DHL Freight',
  'Geodis',
  'DB Schenker',
  'Kuehne+Nagel',
  'UPS Freight',
  'Chronopost',
  'Transport dédié',
  'Autre',
];

export const SALES_REPS = ['Thomas Mercier', 'Camille Laurent', 'Inès Carpentier'];
