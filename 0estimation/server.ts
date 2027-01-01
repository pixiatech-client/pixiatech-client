import 'dotenv/config';
import express, {type NextFunction, type Request, type Response} from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEEPL_LANGUAGE_CATALOG,
  INTERNAL_LANGUAGE_CODE,
  canonicalizeSupplierLanguageCode,
  canonicalizeTargetLanguageCode,
} from './src/shared/languages.ts';
import {
  checkTranslateRateLimit,
  isDeepLConfigured,
  translateMessageText,
} from './server/translationService.ts';
import {
  addAvailableLanguage,
  isValidSupplierId,
  readTranslationStore,
  resetTranslationStore,
  updateSupplierTranslationPref,
} from './server/translationStore.ts';

import {
  DEFAULT_WAREHOUSE_ADDRESS,
  SHAREABLE_SECTIONS,
  validatePermissionsPatch,
  type DeliveryDestination,
} from './src/shared/permissions.ts';
import {FORWARDER_ID_SET} from './src/shared/forwarders.ts';
import {
  VALID_ROLES,
  clearClientSessionCookie,
  extractBearerToken,
  extractClientSessionCookie,
  hashOpaqueToken,
  hashPasswordScrypt,
  isInternalRole,
  isSafeEntityId,
  isValidEmail,
  normalizeEmail,
  requireSession,
  sanitizeDisplayText,
  setClientSessionCookie,
  signSessionToken,
  verifyPasswordScrypt,
  verifySessionToken,
  type AuthenticatedRequest,
  type SessionRole,
} from './server/sessionAuth.ts';
import {
  filterOrderForRecipient,
  isOrderVisibleToForwarder,
  isOrderVisibleToSupplier,
} from './server/orderFilter.ts';
import {isOrderVisibleToCommercial} from './src/shared/orderRules.ts';
import {VALID_CALL_OUTCOMES, type CallOutcome} from './src/shared/calls.ts';
import {
  addCallCorrectionInDb,
  appendAuditLog,
  applyDeliverAnywayInDb,
  applyForwarderActionInDb,
  applyRentalExtensionActionInDb,
  applySupplierActionInDb,
  checkRentalAvailabilityInDb,
  consumeClientMagicLinkInDb,
  consumeEmailVerificationLinkInDb,
  createClientMagicLinkInDb,
  createCustomerCallInDb,
  createOrReuseProvisionalCustomerInDb,
  declareOrderPaymentInDb,
  decideOrderTransferInDb,
  deleteTestOrdersInDb,
  enrichSupplierDelayMetadata,
  generateClientDeliveryCodeInDb,
  getArrivalIssueSettingsFromDb,
  getCustomerByEmailFullInDb,
  getCustomerByProvisionalTokenInDb,
  getChecklistTemplatesFromDb,
  getEmailTemplatesFromDb,
  getPartnerLanguagesFromDb,
  markPaymentNotReceivedInDb,
  reportArrivalIssueInDb,
  requestOrderTransferInDb,
  saveArrivalIssueSettingsInDb,
  saveChecklistTemplatesInDb,
  saveEmailTemplatesInDb,
  sendBalanceRequestInDb,
  setPartnerLanguageInDb,
  updateOrderDossierStatusInDb,
  updateOrderPaymentStatusInDb,
  verifyDeliveryCodeInDb,
  findCustomerByEmailInDb,
  getClientAuthByEmailInDb,
  getCustomerInDb,
  getDefaultSharePermissions,
  getFullOrder,
  getMarginRiskSettingsFromDb,
  getRawOrderForRiskCheck,
  getTrackingPresetsFromDb,
  getWarehouseAddress,
  listAuditLogs,
  listCustomerCalls,
  listCustomersInDb,
  listFullOrders,
  listUserDevicesInDb,
  markCommercialOrderRead,
  recordRiskAlertInDb,
  recordRiskApprovalDecisionInDb,
  recordRiskApprovalRequestInDb,
  regenerateTestOrdersInDb,
  resetOrderDb,
  saveMarginRiskSettingsInDb,
  saveTrackingPresetsInDb,
  setDefaultSharePermissions,
  setWarehouseAddress,
  syncCustomersInDb,
  syncOrdersFromInternal,
  transmitOrderInDb,
  upsertClientPasswordInDb,
  upsertUserDeviceInDb,
  updateOrderPermissionsInDb,
  validateOrderPaymentInDb,
  validateOrderToTraiteInDb,
} from './server/orderDb.ts';
import {canRoleAccessCustomerPortalOrLink} from './src/shared/orderRules.ts';
import {parseRentalDateTimeMs} from './src/shared/logistics.ts';
import {
  buildEmailVerificationUrl,
  buildProvisionalPortalUrl,
  isPlausibleEmail,
  isValidHexToken,
  normalizeVerificationEmail,
} from './src/shared/emailVerification.ts';
import {
  renderEmailTemplateText,
  resolveEmailTemplate,
} from './src/shared/emailTemplates.ts';
import {
  isValidPdfRecipientEmail,
  normalizePdfRecipientEmail,
  sanitizeEmailMessage,
  sanitizeEmailSubject,
  sanitizePdfFileName,
  validatePdfBase64Payload,
} from './src/shared/pdfEmail.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_MESSAGE_CHARS = 5_000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SECTION_LABEL_MAP = new Map<string, string>(
  SHAREABLE_SECTIONS.map((s) => [s.key, s.shortLabel]),
);

function canTransmitRole(role: SessionRole): boolean {
  return role === 'admin' || role === 'commercial';
}

function verifySameOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get('origin');
  if (!origin) {
    next();
    return;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (expectedHost && originHost === expectedHost) {
      next();
      return;
    }
  } catch {
    // Malformed Origin header rejected below
  }
  res.status(403).json({error: 'Origine non autorisée.'});
}

function logDenied(req: Request, actionLabel: string, details: string, orderId = ''): void {
  const session = (req as AuthenticatedRequest).session;
  if (!session) return;
  try {
    appendAuditLog({
      actorId: session.actorId,
      actorName: session.actorName,
      actorRole: session.role,
      actorRoleLabel: session.actorRoleLabel,
      action: 'denied',
      actionLabel,
      orderId,
      recipientRole:
        session.role === 'fournisseur'
          ? 'supplier'
          : session.role === 'transitaire'
            ? 'forwarder'
            : null,
      recipientId:
        session.role === 'fournisseur'
          ? session.supplierId ?? null
          : session.role === 'transitaire'
            ? session.forwarderId ?? null
            : null,
      details,
    });
  } catch {
    // Never crash error responses on audit write failure.
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Internal state sync carries full estimation bundles (possibly including uploaded photos).
  app.use('/api/orders/sync', express.json({limit: '10mb'}));
  app.use('/api/orders/:id/validate-payment', express.json({limit: '10mb'}));
  app.use('/api/orders/:id/declare-payment', express.json({limit: '10mb'}));
  app.use('/api/settings/email-templates', express.json({limit: '256kb'}));
  app.use('/api/settings/checklist-templates', express.json({limit: '512kb'}));
  app.use('/api/orders/send-pdf-email', express.json({limit: '8mb'}));
  app.use('/api/customers/sync', express.json({limit: '2mb'}));
  app.use('/api', express.json({limit: '32kb'}));

  // Issue a server-signed HMAC-SHA256 Bearer session token for the active workspace role.
  app.post('/api/session/switch', verifySameOrigin, (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({error: 'Corps de requête invalide.'});
      return;
    }
    const raw = body as Record<string, unknown>;
    if (typeof raw.role !== 'string' || !VALID_ROLES.has(raw.role as SessionRole)) {
      res.status(400).json({error: 'Rôle invalide.'});
      return;
    }
    const role = raw.role as SessionRole;
    if (!isSafeEntityId(raw.actorId)) {
      res.status(400).json({error: 'Identifiant utilisateur invalide.'});
      return;
    }
    let supplierId: string | undefined;
    let forwarderId: string | undefined;
    let customerId: string | undefined;

    if (role === 'fournisseur') {
      if (!isSafeEntityId(raw.supplierId)) {
        res.status(400).json({error: 'Identifiant fournisseur requis.'});
        return;
      }
      supplierId = raw.supplierId;
    }
    if (role === 'transitaire') {
      if (!isSafeEntityId(raw.forwarderId) || !FORWARDER_ID_SET.has(raw.forwarderId)) {
        res.status(400).json({error: 'Identifiant transitaire invalide.'});
        return;
      }
      forwarderId = raw.forwarderId;
    }
    if (role === 'client' && raw.customerId !== undefined && raw.customerId !== '') {
      if (!isSafeEntityId(raw.customerId)) {
        res.status(400).json({error: 'Identifiant client invalide.'});
        return;
      }
      customerId = raw.customerId;
    }

    const {token, session} = signSessionToken({
      role,
      actorId: raw.actorId,
      actorName: sanitizeDisplayText(raw.actorName, 120, 'Utilisateur'),
      actorRoleLabel: sanitizeDisplayText(raw.actorRoleLabel, 120, role),
      supplierId,
      forwarderId,
      customerId,
    });

    res.json({token, session});
  });

  // Synchronize internal estimation dataset into SQLite without overriding newer server permissions/statuses.
  app.post(
    '/api/orders/sync',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (!isInternalRole(session.role)) {
        logDenied(req, 'Synchronisation refusée', 'Un profil externe ne peut pas synchroniser les dossiers.');
        res.status(403).json({error: 'Action réservée aux équipes internes.'});
        return;
      }
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }
      const {orders, warehouseAddress, fullReplace} = body as {
        orders?: unknown;
        warehouseAddress?: unknown;
        fullReplace?: unknown;
      };
      if (!Array.isArray(orders)) {
        res.status(400).json({error: 'Le champ orders doit être un tableau.'});
        return;
      }
      try {
        const merged = syncOrdersFromInternal(orders as Array<Record<string, unknown>>, {
          warehouseAddress: typeof warehouseAddress === 'string' ? warehouseAddress : undefined,
          fullReplace: session.role === 'admin' && fullReplace === true,
          sessionRole: session.role,
          sessionActorName: session.actorName,
        });
        res.json({orders: merged});
      } catch (err) {
        console.error('[OrdersAPI] Échec de synchronisation :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de synchroniser les dossiers.'});
      }
    },
  );

  async function sendPdfAttachmentEmail(input: {
    to: string;
    subject: string;
    text: string;
    fileName: string;
    pdfBase64: string;
  }): Promise<void> {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const from = (process.env.MAIL_FROM || 'PixiaTech <noreply@pixiatech.fr>').trim();
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        attachments: [
          {
            filename: input.fileName,
            content: input.pdfBase64,
          },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`Mail provider returned ${response.status}`);
    }
  }

  app.post(
    '/api/orders/send-pdf-email',
    verifySameOrigin,
    requireSession,
    async (req: Request, res: Response) => {
      res.set('Cache-Control', 'no-store');
      const session = (req as AuthenticatedRequest).session!;
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Envoi PDF par e-mail refusé',
          'Réservé à l’administrateur et au commercial.',
        );
        res.status(403).json({
          error: 'Action réservée à l’administrateur et au commercial.',
        });
        return;
      }

      const rateKey = `pdf-email:${session.actorId}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
      if (!checkBoutiqueRateLimit(rateKey)) {
        res.status(429).json({
          error: 'Trop d’envois en peu de temps. Réessayez dans une minute.',
        });
        return;
      }

      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};

      const orderId =
        typeof body.orderId === 'string' && isSafeEntityId(body.orderId) ? body.orderId : '';
      let existingOrder: Record<string, unknown> | null = null;
      if (orderId) {
        const record = getFullOrder(orderId);
        if (record) {
          if (
            session.role === 'commercial' &&
            !isOrderVisibleToCommercial(record.order, session.actorName)
          ) {
            logDenied(
              req,
              'Envoi PDF par e-mail refusé',
              'Estimation non assignée à ce commercial.',
              orderId,
            );
            res.status(403).json({error: 'Accès refusé : estimation non assignée.'});
            return;
          }
          existingOrder = record.order;
        }
      }

      if (!isValidPdfRecipientEmail(body.to)) {
        res.status(400).json({error: 'Veuillez saisir une adresse e-mail destinataire valide.'});
        return;
      }
      const to = normalizePdfRecipientEmail(body.to);
      const dossierNumber =
        typeof body.dossierNumber === 'string'
          ? sanitizeDisplayText(body.dossierNumber, 64, '')
          : String(existingOrder?.number || '');
      const subject = sanitizeEmailSubject(
        body.subject,
        dossierNumber ? `Votre dossier ${dossierNumber} · PixiaTech` : 'Votre document PixiaTech',
      );
      const text = sanitizeEmailMessage(body.message);
      if (!text) {
        res.status(400).json({error: 'Veuillez renseigner un message avant l’envoi.'});
        return;
      }

      const fileName = sanitizePdfFileName(body.fileName);
      const pdfValidation = validatePdfBase64Payload(body.pdfBase64);
      if (!pdfValidation.ok) {
        res.status(400).json({error: pdfValidation.error});
        return;
      }

      if (!isMagicLinkMailerConfigured()) {
        res.status(503).json({
          error:
            'L’envoi automatique d’e-mails n’est pas encore configuré sur ce serveur (clé RESEND_API_KEY manquante). Téléchargez le PDF et utilisez votre messagerie en attendant.',
          code: 'MAILER_NOT_CONFIGURED',
        });
        return;
      }

      try {
        await sendPdfAttachmentEmail({
          to,
          subject,
          text,
          fileName,
          pdfBase64: pdfValidation.cleanBase64,
        });

        try {
          appendAuditLog({
            actorId: session.actorId,
            actorName: session.actorName,
            actorRole: session.role,
            actorRoleLabel: session.actorRoleLabel,
            action: 'pdf_email_sent',
            actionLabel: 'Envoi PDF par e-mail',
            orderId: existingOrder ? String(existingOrder.id || orderId) : orderId || undefined,
            orderNumber: existingOrder ? String(existingOrder.orderNumber || '') : undefined,
            estimationNumber: dossierNumber || undefined,
            details: `Document ${fileName} envoyé à ${to}.`,
          });
        } catch {
          // Never fail a successful email delivery because of audit logging.
        }

        res.json({
          ok: true,
          deliveryMode: 'email',
          sentTo: to,
          fileName,
          byteLength: pdfValidation.byteLength,
          sentAt: new Date().toISOString(),
        });
      } catch (err) {
        console.error('[PdfEmail] Échec envoi e-mail PDF :', err);
        res.status(502).json({
          error:
            'Le prestataire d’envoi d’e-mails a refusé la requête. Vérifiez la configuration ou réessayez.',
        });
      }
    },
  );

  // Mark an assigned estimation/order as read by the commercial (clears green "new" indicator).
  app.post(
    '/api/orders/:id/commercial-read',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'commercial') {
        res.status(403).json({error: 'Action réservée au commercial assigné.'});
        return;
      }
      const orderId = String(req.params.id || '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      try {
        const result = markCommercialOrderRead(orderId, session.actorName);
        if (!result.order) {
          res
            .status(result.statusCode || 400)
            .json({error: result.error || 'Impossible de marquer comme lue.'});
          return;
        }
        res.json({order: result.order});
      } catch (err) {
        console.error('[OrdersAPI] Échec marquage lecture commerciale :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de marquer cette estimation comme lue.'});
      }
    },
  );

  // Reset SQLite order/permission/audit tables during demo reset (admin only).
  app.post(
    '/api/orders/reset',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        logDenied(req, 'Réinitialisation refusée', 'Seul un administrateur peut réinitialiser la base.');
        res.status(403).json({error: 'Action réservée à l’administrateur.'});
        return;
      }
      try {
        resetOrderDb();
        res.json({ok: true});
      } catch (err) {
        console.error('[OrdersAPI] Échec de réinitialisation :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de réinitialiser les commandes.'});
      }
    },
  );

  // Admin-only: delete ONLY synthetic orders whose orderNumber/number contains TEST.
  app.post(
    '/api/orders/test-rentals/delete',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        res.status(403).json({error: 'Action réservée à l’administrateur.'});
        return;
      }
      try {
        const deletedCount = deleteTestOrdersInDb();
        res.json({ok: true, deletedCount});
      } catch (err) {
        console.error('[OrdersAPI] Échec suppression TEST :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de supprimer les données de test.'});
      }
    },
  );

  // Admin-only: replace synthetic TEST orders with freshly computed relative-time test rentals.
  app.post(
    '/api/orders/test-rentals/regenerate',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        res.status(403).json({error: 'Action réservée à l’administrateur.'});
        return;
      }
      const body = req.body as {orders?: unknown} | undefined;
      if (!body || !Array.isArray(body.orders) || body.orders.length === 0) {
        res.status(400).json({error: 'Le champ orders doit être un tableau non vide.'});
        return;
      }
      try {
        const orders = regenerateTestOrdersInDb(body.orders as Array<Record<string, unknown>>);
        res.json({ok: true, orders});
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('[OrdersAPI] Échec régénération TEST :', {message});
        res.status(400).json({error: message || 'Impossible de régénérer les données de test.'});
      }
    },
  );

  // List orders strictly scoped and filtered on the server according to the verified caller role.
  app.get('/api/orders', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    try {
      const all = listFullOrders();
      const warehouseAddress = getWarehouseAddress();

      if (isInternalRole(session.role)) {
        if (session.role === 'commercial') {
          const visible = all
            .filter((entry) => isOrderVisibleToCommercial(entry.order, session.actorName))
            .map((entry) => ({...entry.order, history: []}));
          res.json({orders: visible});
          return;
        }
        const isAdmin = session.role === 'admin';
        res.json({
          orders: all.map((entry) => (isAdmin ? entry.order : {...entry.order, history: []})),
        });
        return;
      }

      if (session.role === 'fournisseur' && session.supplierId) {
        const checklistTemplates = getChecklistTemplatesFromDb();
        const visible = all
          .filter((entry) => isOrderVisibleToSupplier(entry.order, session.supplierId!))
          .map((entry) =>
            filterOrderForRecipient(
              enrichSupplierDelayMetadata(entry.order),
              entry.permissions,
              'supplier',
              warehouseAddress,
              checklistTemplates,
            ),
          );
        res.json({orders: visible});
        return;
      }

      if (session.role === 'transitaire' && session.forwarderId) {
        const checklistTemplates = getChecklistTemplatesFromDb();
        const visible = all
          .filter((entry) => isOrderVisibleToForwarder(entry.order, session.forwarderId!))
          .map((entry) =>
            filterOrderForRecipient(
              entry.order,
              entry.permissions,
              'forwarder',
              warehouseAddress,
              checklistTemplates,
            ),
          );
        res.json({orders: visible});
        return;
      }


      if (session.role === 'client') {
        if (!session.customerId) {
          res.json({orders: []});
          return;
        }
        const visible = all
          .filter((entry) => String(entry.order.customerId || '') === session.customerId)
          .map((entry) => {
            const safeOrder = {...entry.order, history: []} as Record<string, unknown>;
            delete safeOrder.checklist;
            delete safeOrder.sharedQuestionNotes;
            return safeOrder;
          });
        res.json({orders: visible});
        return;
      }

      res.status(403).json({error: 'Accès non autorisé.'});
    } catch (err) {
      console.error('[OrdersAPI] Échec de lecture liste :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de charger les commandes.'});
    }
  });

  // Helper matching src/utils/commerce.ts computePaymentSummary for authoritative server-side checks.
  const computeServerOrderPaymentSummary = (order: Record<string, unknown>) => {
    const products = Array.isArray(order.products) ? (order.products as Array<Record<string, unknown>>) : [];
    const productsSubtotalHT = products.reduce((sum, p) => {
      const qty = Math.max(0, Number(p.quantity ?? 0));
      const unitHT = Math.max(0, Number(p.salePriceHT ?? p.unitPriceHT ?? 0));
      const disc = Math.min(100, Math.max(0, Number(p.discountPercent ?? 0)));
      const gross = qty * unitHT;
      return sum + Math.max(0, gross - (gross * disc) / 100);
    }, 0);
    const globalDiscType = String(order.globalDiscountType ?? 'percent');
    const globalDiscVal = Math.max(0, Number(order.globalDiscountValue ?? 0));
    const rawDiscount =
      globalDiscType === 'percent'
        ? productsSubtotalHT * (Math.min(100, globalDiscVal) / 100)
        : globalDiscVal;
    const globalDiscountHT = Math.min(productsSubtotalHT, rawDiscount);
    const netProductsHT = Math.max(0, productsSubtotalHT - globalDiscountHT);
    const shippingFeeHT = Math.max(0, Number(order.shippingFeeHT ?? 0));
    const installationFeeHT = Math.max(0, Number(order.installationFeeHT ?? 0));
    const totalHT = Math.max(0, netProductsHT + shippingFeeHT + installationFeeHT);
    const vatRate = typeof order.vatRate === 'number' && Number.isFinite(order.vatRate) ? order.vatRate : 0.2;
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const totalTTC = round2(totalHT * (1 + vatRate));

    const payments = Array.isArray(order.payments) ? (order.payments as Array<Record<string, unknown>>) : [];
    const requests = Array.isArray(order.paymentRequests)
      ? (order.paymentRequests as Array<Record<string, unknown>>)
      : [];
    let paidTTC = 0;
    let refundedTTC = 0;
    for (const tx of payments) {
      const amount = Number(tx.amountTTC ?? 0);
      if (tx.kind === 'paiement') paidTTC += amount;
      if (tx.kind === 'remboursement') refundedTTC += amount;
    }
    paidTTC = round2(paidTTC);
    refundedTTC = round2(refundedTTC);
    const netPaidTTC = round2(Math.max(0, paidTTC - refundedTTC));
    const remainingTTC = round2(Math.max(0, totalTTC - netPaidTTC));
    const isFullyPaid = totalTTC > 0 && remainingTTC <= 0.01;
    const hasDeclaredRequest = requests.some((r) => r.status === 'declare');
    const hasPendingRequest = requests.some((r) => r.status === 'en_attente');
    const hasExpiredRequest = !hasPendingRequest && requests.some((r) => r.status === 'expire');
    const hasFailedRequest =
      !hasPendingRequest &&
      (requests.some((r) => r.status === 'echec') || payments.some((t) => t.kind === 'echec'));

    let derivedStatus: string = 'non_demande';
    if (paidTTC > 0.005 && netPaidTTC <= 0.01 && refundedTTC > 0.005) {
      derivedStatus = 'rembourse';
    } else if (isFullyPaid) {
      derivedStatus = 'paye';
    } else if (hasDeclaredRequest) {
      derivedStatus = 'paiement_declare';
    } else if (netPaidTTC > 0.005) {
      derivedStatus = 'partiellement_paye';
    } else if (hasPendingRequest) {
      derivedStatus = 'en_attente';
    } else if (hasFailedRequest) {
      derivedStatus = 'echec';
    } else if (hasExpiredRequest) {
      derivedStatus = 'expire';
    }

    return {totalHT: round2(totalHT), totalTTC, paidTTC, refundedTTC, netPaidTTC, remainingTTC, isFullyPaid, derivedStatus};
  };

  // Authoritative server-side order counts using the exact same visibility filters as GET /api/orders.
  app.get('/api/orders/counts', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    try {
      const all = listFullOrders();
      const modeParam = req.query.mode === 'location' ? 'location' : 'vente';
      const nowMs = Date.now();
      const todayYmd = new Date(nowMs).toISOString().slice(0, 10);

      if (session.role === 'fournisseur' && session.supplierId) {
        const visible = all
          .filter((entry) => isOrderVisibleToSupplier(entry.order, session.supplierId!))
          .map((entry) => entry.order);
        let a_preparer = 0;
        let prete = 0;
        let archive = 0;
        for (const o of visible) {
          const st = String(o.status || '');
          const ready = Boolean(o.supplierReadyAt);
          const picked = Boolean(o.pickedUpAt);
          const delivered = Boolean(o.deliveredAt);
          if (st === 'fournisseur' && !ready && !picked && !delivered) a_preparer += 1;
          else if (st === 'fournisseur' && ready && !picked && !delivered) prete += 1;
          else if (
            picked ||
            delivered ||
            st === 'en_livraison' ||
            st === 'livre' ||
            st === 'reception_confirmee' ||
            st === 'livraison_client' ||
            st === 'archive'
          ) {
            archive += 1;
          }
        }
        res.json({role: 'fournisseur', a_preparer, prete, archive, total: visible.length});
        return;
      }

      if (session.role === 'transitaire' && session.forwarderId) {
        const visible = all
          .filter((entry) => isOrderVisibleToForwarder(entry.order, session.forwarderId!))
          .map((entry) => entry.order);
        let a_recuperer = 0;
        let en_cours = 0;
        let livre_entrepot = 0;
        let archive = 0;
        for (const o of visible) {
          const st = String(o.status || '');
          const picked = Boolean(o.pickedUpAt);
          const delivered = Boolean(o.deliveredAt);
          if (st === 'fournisseur' && !picked && !delivered) a_recuperer += 1;
          else if (st === 'en_livraison' && !delivered) en_cours += 1;
          else if (st === 'livre') livre_entrepot += 1;
          else if (st === 'reception_confirmee' || st === 'livraison_client' || st === 'archive') {
            archive += 1;
          }
        }
        res.json({
          role: 'transitaire',
          a_recuperer,
          en_cours,
          livre_entrepot,
          archive,
          total: visible.length,
        });
        return;
      }

      if (isInternalRole(session.role)) {
        const scoped = all
          .map((entry) => entry.order)
          .filter((o) => String(o.mode || 'vente') === modeParam);

        const counts = {
          role: session.role,
          mode: modeParam,
          en_attente: 0,
          en_attente_non_traitees: 0,
          en_attente_expirees: 0,
          validation_admin: 0,
          traite: 0,
          retourne: 0,
          fournisseur: 0,
          fournisseur_a_preparer: 0,
          fournisseur_pretes: 0,
          transitaire: 0,
          transitaire_a_recuperer: 0,
          transitaire_en_transit: 0,
          entrepot: 0,
          entrepot_en_attente: 0,
          entrepot_recues: 0,
          entrepot_solde_a_encaisser: 0,
          archive: 0,
          corbeille: 0,
          payees: 0,
          a_payer: 0,
          remboursees: 0,
          a_traiter: 0,
        };

        for (const o of scoped) {
          const st = String(o.status || '');
          const hasSupplier = Boolean(o.supplierId);
          const hasForwarder = Boolean(o.forwarderId);
          const supReady = Boolean(o.supplierReadyAt);
          const picked = Boolean(o.pickedUpAt);
          const pay = computeServerOrderPaymentSummary(o);
          const refundObj = (o.refund && typeof o.refund === 'object' ? o.refund : null) as Record<
            string,
            unknown
          > | null;
          const refundStatus = refundObj ? String(refundObj.status || '') : '';
          const expiresAtMs = typeof o.expiresAt === 'string' ? Date.parse(o.expiresAt) : NaN;
          const isExpiredQuote =
            (st === 'en_attente' && Number.isFinite(expiresAtMs) && expiresAtMs < nowMs) ||
            String(o.returnReason || '').toLowerCase().includes('expir');

          if (st === 'en_attente') {
            counts.en_attente += 1;
            if (isExpiredQuote) counts.en_attente_expirees += 1;
            else counts.en_attente_non_traitees += 1;
          } else if (st === 'en_attente_validation_admin') {
            counts.en_attente += 1;
            counts.validation_admin += 1;
          } else if (st === 'traite' || st === 'loue') {
            counts.traite += 1;
          } else if (st === 'retourne') {
            counts.retourne += 1;
          } else if (st === 'archive') {
            counts.archive += 1;
          } else if (st === 'corbeille') {
            counts.corbeille += 1;
          }

          if (st === 'fournisseur' && !picked && hasSupplier) {
            counts.fournisseur += 1;
            if (supReady) counts.fournisseur_pretes += 1;
            else counts.fournisseur_a_preparer += 1;
          }
          const fwdPickupReady =
            (st === 'fournisseur' && !picked && hasForwarder && (supReady || !hasSupplier)) ||
            (st === 'fournisseur' && supReady && !picked);
          if (fwdPickupReady || st === 'en_livraison') {
            counts.transitaire += 1;
            if (st === 'en_livraison') counts.transitaire_en_transit += 1;
            else counts.transitaire_a_recuperer += 1;
          }
          if (st === 'livre' || st === 'reception_confirmee' || st === 'livraison_client') {
            counts.entrepot += 1;
            if (st === 'livre') counts.entrepot_en_attente += 1;
            else counts.entrepot_recues += 1;
            if (modeParam === 'vente' && pay.totalTTC > 0 && pay.remainingTTC > 0.01) {
              counts.entrepot_solde_a_encaisser += 1;
            }
          }

          if (st !== 'corbeille') {
            if (pay.derivedStatus === 'rembourse' || refundStatus === 'rembourse') {
              counts.remboursees += 1;
            } else if (pay.isFullyPaid || pay.derivedStatus === 'paye') {
              counts.payees += 1;
            } else if (pay.totalTTC > 0 && pay.remainingTTC > 0.01) {
              counts.a_payer += 1;
            }

            const readAtMs =
              typeof o.supplierReadAt === 'string' ? Date.parse(o.supplierReadAt) : NaN;
            const supOverdue =
              st === 'fournisseur' &&
              !supReady &&
              !picked &&
              Number.isFinite(readAtMs) &&
              nowMs - readAtMs > 3 * 24 * 60 * 60 * 1000;
            const fwdDue = String(o.forwarderExpectedArrivalDate || '').trim().slice(0, 10);
            const fwdOverdue =
              st === 'en_livraison' &&
              picked &&
              !o.deliveredAt &&
              /^\d{4}-\d{2}-\d{2}$/.test(fwdDue) &&
              fwdDue < todayYmd;

            if (
              st === 'en_attente_validation_admin' ||
              st === 'retourne' ||
              isExpiredQuote ||
              supOverdue ||
              fwdOverdue ||
              pay.derivedStatus === 'echec' ||
              refundStatus === 'demande' ||
              refundStatus === 'non_recu'
            ) {
              counts.a_traiter += 1;
            }
          }
        }

        res.json(counts);
        return;
      }

      res.status(403).json({error: 'Accès non autorisé.'});
    } catch (err) {
      console.error('[OrdersAPI] Échec du calcul des compteurs :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de calculer les compteurs.'});
    }
  });

  // Strict server-side guardrail: block launching client delivery while remaining balance is unpaid.
  app.post(
    '/api/orders/:id/launch-delivery',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      if (!isInternalRole(session.role)) {
        logDenied(req, 'Lancement livraison refusé', 'Rôle non autorisé.', orderId);
        res.status(403).json({error: 'Action réservée à l’équipe interne.'});
        return;
      }
      const record = getFullOrder(orderId);
      if (!record) {
        res.status(404).json({error: 'Commande introuvable.'});
        return;
      }
      const pay = computeServerOrderPaymentSummary(record.order);
      if (
        String(record.order.mode || 'vente') === 'vente' &&
        pay.totalTTC > 0 &&
        pay.remainingTTC > 0.01
      ) {
        logDenied(
          req,
          'Livraison client bloquée (solde impayé)',
          `Solde à encaisser : ${pay.remainingTTC.toFixed(2)} € TTC.`,
          orderId,
        );
        res.status(409).json({
          error:
            'Solde à encaisser : le paiement du solde restant doit être confirmé avant de lancer la livraison au client.',
          remainingTTC: pay.remainingTTC,
        });
        return;
      }
      res.json({ok: true, remainingTTC: pay.remainingTTC});
    },
  );

  // Read a single order strictly filtered on the server, recording an audit entry on every view.
  app.get('/api/orders/:id', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    const orderId = String(req.params.id ?? '');
    if (!isSafeEntityId(orderId)) {
      res.status(400).json({error: 'Identifiant de commande invalide.'});
      return;
    }

    try {
      const record = getFullOrder(orderId);
      if (!record) {
        res.status(404).json({error: 'Commande introuvable.'});
        return;
      }

      const warehouseAddress = getWarehouseAddress();
      const orderNumber = String(record.order.orderNumber || '');
      const estimationNumber = String(record.order.number || orderId);

      if (isInternalRole(session.role)) {
        if (
          session.role === 'commercial' &&
          !isOrderVisibleToCommercial(record.order, session.actorName)
        ) {
          logDenied(
            req,
            'Accès fiche refusé',
            'Estimation non assignée à ce commercial.',
            orderId,
          );
          res.status(403).json({error: 'Accès refusé : estimation non assignée.'});
          return;
        }
        res.json({
          order: session.role === 'admin' ? record.order : {...record.order, history: []},
        });
        return;
      }

      if (session.role === 'fournisseur' && session.supplierId) {
        if (!isOrderVisibleToSupplier(record.order, session.supplierId)) {
          logDenied(req, 'Accès fiche refusé', 'Commande non assignée à ce fournisseur.', orderId);
          res.status(403).json({error: 'Accès refusé à cette commande.'});
          return;
        }
        const filtered = filterOrderForRecipient(
          enrichSupplierDelayMetadata(record.order),
          record.permissions,
          'supplier',
          warehouseAddress,
          getChecklistTemplatesFromDb(),
        );
        const granted = Array.isArray(filtered.grantedSections)
          ? (filtered.grantedSections as string[]).map((k) => SECTION_LABEL_MAP.get(k) || k)
          : [];
        appendAuditLog({
          actorId: session.actorId,
          actorName: session.actorName,
          actorRole: session.role,
          actorRoleLabel: session.actorRoleLabel,
          action: 'view_order',
          actionLabel: 'Fiche consultée par le fournisseur',
          orderId,
          orderNumber,
          estimationNumber,
          recipientRole: 'supplier',
          recipientId: session.supplierId,
          details:
            granted.length > 0
              ? `Sections visibles : ${granted.join(', ')}`
              : 'Aucune section partagée (référence uniquement)',
        });
        res.json({order: filtered});
        return;
      }

      if (session.role === 'transitaire' && session.forwarderId) {
        if (!isOrderVisibleToForwarder(record.order, session.forwarderId)) {
          logDenied(req, 'Accès fiche refusé', 'Commande non assignée à ce transitaire.', orderId);
          res.status(403).json({error: 'Accès refusé à cette commande.'});
          return;
        }
        const filtered = filterOrderForRecipient(
          record.order,
          record.permissions,
          'forwarder',
          warehouseAddress,
          getChecklistTemplatesFromDb(),
        );
        const granted = Array.isArray(filtered.grantedSections)
          ? (filtered.grantedSections as string[]).map((k) => SECTION_LABEL_MAP.get(k) || k)
          : [];
        appendAuditLog({
          actorId: session.actorId,
          actorName: session.actorName,
          actorRole: session.role,
          actorRoleLabel: session.actorRoleLabel,
          action: 'view_order',
          actionLabel: 'Fiche consultée par le transitaire',
          orderId,
          orderNumber,
          estimationNumber,
          recipientRole: 'forwarder',
          recipientId: session.forwarderId,
          details:
            granted.length > 0
              ? `Sections visibles : ${granted.join(', ')}`
              : 'Aucune section partagée (référence uniquement)',
        });
        res.json({order: filtered});
        return;
      }


      if (session.role === 'client' && session.customerId && String(record.order.customerId || '') === session.customerId) {
        const safeOrder = {...record.order, history: []} as Record<string, unknown>;
        delete safeOrder.checklist;
        delete safeOrder.sharedQuestionNotes;
        res.json({order: safeOrder});
        return;
      }

      logDenied(req, 'Accès fiche refusé', 'Rôle non autorisé.', orderId);
      res.status(403).json({error: 'Accès refusé.'});
    } catch (err) {
      console.error('[OrdersAPI] Échec de lecture fiche :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de charger cette commande.'});
    }
  });

  // Read global default share permissions (admin & commercial only).
  app.get('/api/permissions/defaults', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (!canTransmitRole(session.role)) {
      logDenied(
        req,
        'Lecture permissions par défaut refusée',
        'Réservée à l’administrateur et au commercial.',
      );
      res.status(403).json({error: 'Action réservée à l’administrateur et au commercial.'});
      return;
    }
    try {
      res.json({defaults: getDefaultSharePermissions()});
    } catch (err) {
      console.error('[PermissionsAPI] Échec de lecture des réglages par défaut :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de charger les permissions par défaut.'});
    }
  });

  // Save global default share permissions (admin & commercial only).
  app.put(
    '/api/permissions/defaults',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Modification permissions par défaut refusée',
          'Réservée à l’administrateur et au commercial.',
        );
        res.status(403).json({error: 'Action réservée à l’administrateur et au commercial.'});
        return;
      }
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }
      const raw = body as Record<string, unknown>;
      if (typeof raw.applyToAll !== 'boolean') {
        res.status(400).json({error: 'Le champ applyToAll doit être un booléen.'});
        return;
      }
      const supCheck = validatePermissionsPatch(raw.supplier);
      if (supCheck.ok === false) {
        logDenied(req, 'Permission par défaut interdite rejetée', supCheck.error);
        res.status(400).json({error: supCheck.error, forbiddenKeys: supCheck.forbiddenKeys});
        return;
      }
      const fwdCheck = validatePermissionsPatch(raw.forwarder);
      if (fwdCheck.ok === false) {
        logDenied(req, 'Permission par défaut interdite rejetée', fwdCheck.error);
        res.status(400).json({error: fwdCheck.error, forbiddenKeys: fwdCheck.forbiddenKeys});
        return;
      }
      try {
        const saved = setDefaultSharePermissions(
          {
            applyToAll: raw.applyToAll,
            supplier: supCheck.value,
            forwarder: fwdCheck.value,
          },
          session,
          new Date().toISOString(),
        );
        res.json({defaults: saved});
      } catch (err) {
        console.error('[PermissionsAPI] Échec d’enregistrement des réglages par défaut :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible d’enregistrer les permissions par défaut.'});
      }
    },
  );

  // Transmit an order with explicit per-recipient permissions and delivery destination (admin & commercial).
  app.post(
    '/api/orders/:id/transmit',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Transmission refusée',
          'Seuls l’administrateur et le commercial peuvent définir les permissions et transmettre.',
          orderId,
        );
        res.status(403).json({
          error: 'Seuls l’administrateur et le commercial peuvent transmettre avec permissions.',
        });
        return;
      }
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }
      const raw = body as Record<string, unknown>;
      const sendToSupplier = raw.sendToSupplier !== false;
      const sendToForwarder = raw.sendToForwarder === true;
      if (!sendToSupplier && !sendToForwarder) {
        res.status(400).json({error: 'Sélectionnez au moins un destinataire (fournisseur ou transitaire).'});
        return;
      }

      let supplierId: string | null = null;
      if (sendToSupplier) {
        if (!isSafeEntityId(raw.supplierId)) {
          res.status(400).json({error: 'Sélectionnez un fournisseur valide.'});
          return;
        }
        supplierId = raw.supplierId;
      }

      let forwarderId: string | null = null;
      if (sendToForwarder) {
        if (!isSafeEntityId(raw.forwarderId) || !FORWARDER_ID_SET.has(raw.forwarderId)) {
          res.status(400).json({error: 'Sélectionnez un transitaire valide.'});
          return;
        }
        forwarderId = raw.forwarderId;
      }

      const destination: DeliveryDestination = raw.destination === 'client' ? 'client' : 'warehouse';
      if (raw.destination !== undefined && raw.destination !== 'warehouse' && raw.destination !== 'client') {
        res.status(400).json({error: 'Destination de livraison invalide.'});
        return;
      }

      const supCheck = validatePermissionsPatch(raw.supplierPermissions);
      if (supCheck.ok === false) {
        logDenied(req, 'Permission interdite rejetée', supCheck.error, orderId);
        res.status(400).json({error: supCheck.error, forbiddenKeys: supCheck.forbiddenKeys});
        return;
      }
      const fwdCheck = validatePermissionsPatch(raw.forwarderPermissions);
      if (fwdCheck.ok === false) {
        logDenied(req, 'Permission interdite rejetée', fwdCheck.error, orderId);
        res.status(400).json({error: fwdCheck.error, forbiddenKeys: fwdCheck.forbiddenKeys});
        return;
      }

      const note = typeof raw.note === 'string' ? raw.note.slice(0, 4000) : '';
      const supplierName =
        typeof raw.supplierName === 'string' ? sanitizeDisplayText(raw.supplierName, 120) : undefined;
      if (typeof raw.warehouseAddress === 'string' && raw.warehouseAddress.trim()) {
        setWarehouseAddress(raw.warehouseAddress);
      }

      try {
        const result = transmitOrderInDb({
          orderId,
          sendToSupplier,
          supplierId,
          supplierName,
          sendToForwarder,
          forwarderId,
          destination,
          supplierPermissions: supCheck.value,
          forwarderPermissions: fwdCheck.value,
          isException: raw.isException === true,
          note,
          warehouseAddress:
            typeof raw.warehouseAddress === 'string' && raw.warehouseAddress.trim()
              ? raw.warehouseAddress.trim()
              : getWarehouseAddress() || DEFAULT_WAREHOUSE_ADDRESS,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({order: result.order});
      } catch (err) {
        console.error('[OrdersAPI] Échec de transmission :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de transmettre la commande.'});
      }
    },
  );

  // Update per-recipient permissions and delivery destination immediately after transmission (admin & commercial).
  app.patch(
    '/api/orders/:id/permissions',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Modification de permissions refusée',
          'Seuls l’administrateur et le commercial peuvent modifier les permissions de partage.',
          orderId,
        );
        res.status(403).json({
          error: 'Seuls l’administrateur et le commercial peuvent modifier les permissions.',
        });
        return;
      }
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }
      const raw = body as Record<string, unknown>;
      if (raw.destination !== undefined && raw.destination !== 'warehouse' && raw.destination !== 'client') {
        res.status(400).json({error: 'Destination de livraison invalide.'});
        return;
      }
      const destination: DeliveryDestination = raw.destination === 'client' ? 'client' : 'warehouse';

      const supCheck = validatePermissionsPatch(raw.supplierPermissions);
      if (supCheck.ok === false) {
        logDenied(req, 'Permission interdite rejetée', supCheck.error, orderId);
        res.status(400).json({error: supCheck.error, forbiddenKeys: supCheck.forbiddenKeys});
        return;
      }
      const fwdCheck = validatePermissionsPatch(raw.forwarderPermissions);
      if (fwdCheck.ok === false) {
        logDenied(req, 'Permission interdite rejetée', fwdCheck.error, orderId);
        res.status(400).json({error: fwdCheck.error, forbiddenKeys: fwdCheck.forbiddenKeys});
        return;
      }

      let updateForwarder = false;
      let forwarderId: string | null = null;
      if (Object.prototype.hasOwnProperty.call(raw, 'forwarderId')) {
        updateForwarder = true;
        if (raw.forwarderId === null || raw.forwarderId === '') {
          forwarderId = null;
        } else if (isSafeEntityId(raw.forwarderId) && FORWARDER_ID_SET.has(raw.forwarderId)) {
          forwarderId = raw.forwarderId;
        } else {
          res.status(400).json({error: 'Identifiant transitaire invalide.'});
          return;
        }
      }

      if (typeof raw.warehouseAddress === 'string' && raw.warehouseAddress.trim()) {
        setWarehouseAddress(raw.warehouseAddress);
      }

      try {
        const result = updateOrderPermissionsInDb({
          orderId,
          forwarderId,
          updateForwarder,
          destination,
          supplierPermissions: supCheck.value,
          forwarderPermissions: fwdCheck.value,
          ...(typeof raw.isException === 'boolean' ? {isException: raw.isException} : {}),
          warehouseAddress:
            typeof raw.warehouseAddress === 'string' && raw.warehouseAddress.trim()
              ? raw.warehouseAddress.trim()
              : getWarehouseAddress() || DEFAULT_WAREHOUSE_ADDRESS,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({order: result.order});
      } catch (err) {
        console.error('[OrdersAPI] Échec de mise à jour permissions :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de mettre à jour les permissions.'});
      }
    },
  );

  // Forwarder (transitaire) actions: pickup, deliver, and save_logistics (tracking/dates/carrier).
  app.post(
    '/api/orders/:id/forwarder-action',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (session.role !== 'transitaire') {
        logDenied(req, 'Action transitaire refusée', 'Réservée au rôle transitaire.', orderId);
        res.status(403).json({error: 'Action réservée au transitaire assigné.'});
        return;
      }
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      const body = req.body;
      const action =
        body && typeof body === 'object' && !Array.isArray(body)
          ? (body as {action?: unknown}).action
          : undefined;
      if (action !== 'pickup' && action !== 'deliver' && action !== 'save_logistics') {
        res.status(400).json({error: 'Action transitaire invalide.'});
        return;
      }
      const payload =
        body &&
        typeof body === 'object' &&
        !Array.isArray(body) &&
        (body as {payload?: unknown}).payload &&
        typeof (body as {payload?: unknown}).payload === 'object' &&
        !Array.isArray((body as {payload?: unknown}).payload)
          ? ((body as {payload: Record<string, unknown>}).payload)
          : undefined;

      try {
        const result = applyForwarderActionInDb({
          orderId,
          action,
          payload,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        const filtered = filterOrderForRecipient(
          result.order,
          result.permissions,
          'forwarder',
          getWarehouseAddress(),
          getChecklistTemplatesFromDb(),
        );
        res.json({
          order: filtered,
          action,
          destination: result.destination,
          orderNumber: result.orderNumber,
        });
      } catch (err) {
        console.error('[OrdersAPI] Échec d’action transitaire :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible d’enregistrer cette étape.'});
      }
    },
  );

  // Scoped supplier updates (chat reply, mark read, tracking/shipment, return) — never touches prices/client/permissions.
  app.post(
    '/api/orders/:id/supplier-action',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (session.role !== 'fournisseur') {
        logDenied(req, 'Action fournisseur refusée', 'Réservée au rôle fournisseur.', orderId);
        res.status(403).json({error: 'Action réservée au fournisseur assigné.'});
        return;
      }
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }
      const raw = body as {action?: unknown; payload?: unknown};
      if (
        raw.action !== 'message' &&
        raw.action !== 'mark_read' &&
        raw.action !== 'read' &&
        raw.action !== 'set_prep_days' &&
        raw.action !== 'ready' &&
        raw.action !== 'return'
      ) {
        if (raw.action === 'logistics') {
          res.status(403).json({error: 'Le suivi transport et la logistique sont gérés par le transitaire.'});
          return;
        }
        res.status(400).json({error: 'Action fournisseur invalide.'});
        return;
      }
      const payload =
        raw.payload && typeof raw.payload === 'object' && !Array.isArray(raw.payload)
          ? (raw.payload as Record<string, unknown>)
          : {};
      try {
        const result = applySupplierActionInDb({
          orderId,
          action: raw.action,
          payload,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        const filtered = filterOrderForRecipient(
          enrichSupplierDelayMetadata(result.order),
          result.permissions,
          'supplier',
          getWarehouseAddress(),
          getChecklistTemplatesFromDb(),
        );
        res.json({
          order: filtered,
          ...(result.delayMeta ? {delayMeta: result.delayMeta} : {}),
        });
      } catch (err) {
        console.error('[OrdersAPI] Échec d’action fournisseur :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible de mettre à jour la commande.'});
      }
    },
  );

  // Explicit read-only guard rejecting direct PUT/PATCH/DELETE on /api/orders/:id from external roles.
  app.all('/api/orders/:id', requireSession, (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (req.method === 'POST' && req.params.id === 'send-pdf-email') {
      next();
      return;
    }
    const session = (req as AuthenticatedRequest).session!;
    logDenied(
      req,
      'Modification directe refusée',
      `Tentative ${req.method} non autorisée par ${session.role}.`,
      String(req.params.id ?? ''),
    );
    res.status(403).json({error: 'Modification directe de la fiche non autorisée.'});
  });

  // --- Customers & portal/link access enforcement (Part C) ---
  app.get('/api/customers', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (!canTransmitRole(session.role)) {
      logDenied(req, 'Lecture fichier clients refusée', 'Réservée à l’administrateur et au commercial.');
      res.status(403).json({error: 'Accès au fichier clients réservé à l’administrateur et au commercial.'});
      return;
    }
    try {
      const list = listCustomersInDb();
      const sanitized =
        session.role === 'admin'
          ? list
          : list.map((c) => {
              const status = String(c.accessStatus || 'provisional');
              if (status === 'provisional') return c;
              const copy = {...c};
              delete copy.provisionalToken;
              return copy;
            });
      res.json({customers: sanitized});
    } catch (err) {
      console.error('[CustomersAPI] Échec de lecture :', err);
      res.status(500).json({error: 'Impossible de charger les clients.'});
    }
  });

  app.post(
    '/api/customers/sync',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (!isInternalRole(session.role)) {
        logDenied(req, 'Synchronisation clients refusée', 'Réservée aux équipes internes.');
        res.status(403).json({error: 'Action réservée aux équipes internes.'});
        return;
      }
      const rawCustomers =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {customers?: unknown}).customers
          : undefined;
      if (!Array.isArray(rawCustomers)) {
        res.status(400).json({error: 'Le champ customers doit être un tableau.'});
        return;
      }
      try {
        const saved = syncCustomersInDb(rawCustomers as Array<Record<string, unknown>>);
        const sanitized =
          session.role === 'admin'
            ? saved
            : saved.map((c) => {
                if (String(c.accessStatus || 'provisional') === 'provisional') return c;
                const copy = {...c};
                delete copy.provisionalToken;
                return copy;
              });
        res.json({customers: sanitized});
      } catch (err) {
        console.error('[CustomersAPI] Échec de synchronisation :', err);
        res.status(500).json({error: 'Impossible de synchroniser les clients.'});
      }
    },
  );

  app.get('/api/customers/:id/link', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    const customerId = String(req.params.id ?? '');
    if (!isSafeEntityId(customerId)) {
      res.status(400).json({error: 'Identifiant client invalide.'});
      return;
    }
    const customer = getCustomerInDb(customerId);
    if (!customer) {
      res.status(404).json({error: 'Client introuvable.'});
      return;
    }
    const accessStatus = String(customer.accessStatus || 'provisional');
    if (!canRoleAccessCustomerPortalOrLink(session.role, accessStatus)) {
      logDenied(
        req,
        'Accès lien client refusé',
        `Tentative ${session.role} sur un compte ${accessStatus}.`,
        customerId,
      );
      res.status(403).json({
        error:
          'Accès refusé : un commercial ne peut copier le lien que pour un compte provisoire.',
      });
      return;
    }
    const token = String(customer.provisionalToken || customer.id);
    const link = `/espace-client/${token}`;
    res.json({customerId: customer.id, accessStatus, link, token});
  });

  app.get('/api/customers/:id/portal', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    const customerId = String(req.params.id ?? '');
    if (!isSafeEntityId(customerId)) {
      res.status(400).json({error: 'Identifiant client invalide.'});
      return;
    }
    const customer = getCustomerInDb(customerId);
    if (!customer) {
      res.status(404).json({error: 'Client introuvable.'});
      return;
    }
    const accessStatus = String(customer.accessStatus || 'provisional');
    if (!canRoleAccessCustomerPortalOrLink(session.role, accessStatus)) {
      logDenied(
        req,
        'Accès espace client refusé',
        `Tentative ${session.role} sur un compte ${accessStatus}.`,
        customerId,
      );
      res.status(403).json({
        error:
          'Accès refusé : un commercial ne peut pas accéder à l’espace d’un compte client actif.',
      });
      return;
    }
    res.json({ok: true, customerId: customer.id, accessStatus});
  });

  // --- Boutique / Espace client authentication routes ---
  const BOUTIQUE_RATE_WINDOW_MS = 60_000;
  const BOUTIQUE_RATE_LIMIT = 15;
  const BOUTIQUE_MAGIC_TTL_MS = 15 * 60 * 1000;
  const DUMMY_PASSWORD_HASH = hashPasswordScrypt(crypto.randomBytes(24).toString('hex'));
  const boutiqueRateHits = new Map<string, number[]>();

  function checkBoutiqueRateLimit(key: string): boolean {
    const now = Date.now();
    if (boutiqueRateHits.size > 2000) {
      for (const [k, stamps] of boutiqueRateHits.entries()) {
        const fresh = stamps.filter((ts) => now - ts < BOUTIQUE_RATE_WINDOW_MS);
        if (fresh.length === 0) boutiqueRateHits.delete(k);
        else boutiqueRateHits.set(k, fresh);
      }
    }
    const existing = boutiqueRateHits.get(key) ?? [];
    const fresh = existing.filter((ts) => now - ts < BOUTIQUE_RATE_WINDOW_MS);
    if (fresh.length >= BOUTIQUE_RATE_LIMIT) {
      boutiqueRateHits.set(key, fresh);
      return false;
    }
    fresh.push(now);
    boutiqueRateHits.set(key, fresh);
    return true;
  }

  function buildClientSessionResponse(customer: {
    customerId: string;
    email: string;
    displayName: string;
    companyName?: string;
    avatarUrl?: string;
  }) {
    return {
      loggedIn: true as const,
      customerId: customer.customerId,
      email: customer.email,
      displayName: customer.displayName,
      ...(customer.companyName ? {companyName: customer.companyName} : {}),
      ...(customer.avatarUrl ? {avatarUrl: customer.avatarUrl} : {}),
    };
  }

  function isMagicLinkMailerConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim().length > 0);
  }

  async function sendMagicLinkEmail(to: string, magicUrl: string, displayName?: string): Promise<void> {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const from = (process.env.MAIL_FROM || 'PixiaTech <noreply@pixiatech.fr>').trim();
    const templates = getEmailTemplatesFromDb();
    const tpl = resolveEmailTemplate(templates, 'magic_link');
    const values = {
      nom_client: displayName?.trim() || 'Client',
      lien: magicUrl,
      nom_entreprise: 'PixiaTech',
    };
    const subject = renderEmailTemplateText(tpl.subject, values);
    const text = renderEmailTemplateText(tpl.body, values);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
      }),
    });
    if (!response.ok) {
      throw new Error(`Mail provider returned ${response.status}`);
    }
  }

  app.get('/api/boutique/session-status', (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const session = extractClientSessionCookie(req);
    if (!session || !session.customerId) {
      res.json({loggedIn: false});
      return;
    }
    const customer = getCustomerInDb(session.customerId);
    if (!customer) {
      clearClientSessionCookie(req, res);
      res.json({loggedIn: false});
      return;
    }
    const accessStatus = String(customer.accessStatus || 'provisional');
    if (accessStatus === 'disabled') {
      clearClientSessionCookie(req, res);
      res.json({loggedIn: false});
      return;
    }
    const email = String(customer.email || '').trim().toLowerCase();
    const displayName = sanitizeDisplayText(
      customer.name || customer.company || session.actorName,
      120,
      'Client',
    );
    const companyName = sanitizeDisplayText(customer.company, 120, '') || undefined;
    const avatarUrl =
      typeof customer.avatarUrl === 'string' && /^https?:\/\//i.test(customer.avatarUrl)
        ? customer.avatarUrl
        : undefined;
    res.json(
      buildClientSessionResponse({
        customerId: String(customer.id),
        email,
        displayName,
        companyName,
        avatarUrl,
      }),
    );
  });

  app.post('/api/boutique/login-password', verifySameOrigin, (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkBoutiqueRateLimit(`login:${clientIp}`)) {
      res.status(429).json({error: 'Trop de tentatives. Veuillez réessayer dans une minute.'});
      return;
    }
    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as {email?: unknown; password?: unknown})
        : {};
    if (!isValidEmail(body.email) || typeof body.password !== 'string') {
      res.status(400).json({error: 'Veuillez saisir une adresse e-mail et un mot de passe valides.'});
      return;
    }
    const email = normalizeEmail(body.email);
    const password = body.password;
    if (password.length === 0 || password.length > 256) {
      res.status(400).json({error: 'Identifiants invalides.'});
      return;
    }

    const authRecord = getClientAuthByEmailInDb(email);
    const candidateHash = authRecord?.passwordHash || DUMMY_PASSWORD_HASH;
    const passwordMatches = verifyPasswordScrypt(password, candidateHash);

    if (!authRecord || !passwordMatches || authRecord.accessStatus === 'disabled') {
      res.status(401).json({error: 'Identifiants invalides.'});
      return;
    }

    const {token} = signSessionToken({
      role: 'client',
      actorId: authRecord.customerId,
      actorName: sanitizeDisplayText(authRecord.displayName, 120, 'Client'),
      actorRoleLabel: 'Client',
      customerId: authRecord.customerId,
    });
    setClientSessionCookie(req, res, token);
    res.json({
      ok: true,
      session: buildClientSessionResponse({
        customerId: authRecord.customerId,
        email: authRecord.email,
        displayName: authRecord.displayName,
        companyName: authRecord.companyName,
        avatarUrl:
          authRecord.avatarUrl && /^https?:\/\//i.test(authRecord.avatarUrl)
            ? authRecord.avatarUrl
            : undefined,
      }),
    });
  });

  app.post('/api/boutique/send-magic-link', verifySameOrigin, async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkBoutiqueRateLimit(`magic:${clientIp}`)) {
      res.status(429).json({error: 'Trop de demandes. Veuillez réessayer dans une minute.'});
      return;
    }
    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as {email?: unknown})
        : {};
    if (!isValidEmail(body.email)) {
      res.status(400).json({error: 'Adresse e-mail invalide.'});
      return;
    }
    if (!isMagicLinkMailerConfigured()) {
      res.status(503).json({
        error:
          "L'envoi de lien magique n'est pas encore configuré sur ce serveur. Veuillez utiliser la connexion par mot de passe.",
      });
      return;
    }
    const email = normalizeEmail(body.email);
    const customer = findCustomerByEmailInDb(email);
    if (customer && customer.accessStatus !== 'disabled') {
      try {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashOpaqueToken(rawToken);
        const expiresAtIso = new Date(Date.now() + BOUTIQUE_MAGIC_TTL_MS).toISOString();
        createClientMagicLinkInDb(
          crypto.randomUUID(),
          customer.customerId,
          customer.email,
          tokenHash,
          expiresAtIso,
        );
        const baseUrl =
          (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL.trim())
            ? process.env.APP_URL.trim().replace(/\/+$/, '')
            : `${req.protocol}://${req.get('x-forwarded-host') || req.get('host') || 'localhost:3000'}`);
        const magicUrl = `${baseUrl}/api/boutique/verify-magic-link?token=${encodeURIComponent(rawToken)}`;
        await sendMagicLinkEmail(customer.email, magicUrl, customer.displayName);
      } catch (err) {
        console.error('[BoutiqueAuth] Échec envoi lien magique :', err);
      }
    }
    // Always return the same generic success message to prevent email enumeration.
    res.json({
      ok: true,
      message:
        'Si un compte actif correspond à cette adresse, un lien de connexion vient de vous être envoyé.',
    });
  });

  app.get('/api/boutique/verify-magic-link', (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
      res.redirect(302, '/?espace=login&error=magic_invalid');
      return;
    }
    const tokenHash = hashOpaqueToken(rawToken);
    const customer = consumeClientMagicLinkInDb(tokenHash, new Date().toISOString());
    if (!customer || customer.accessStatus === 'disabled') {
      res.redirect(302, '/?espace=login&error=magic_expired');
      return;
    }
    const {token} = signSessionToken({
      role: 'client',
      actorId: customer.customerId,
      actorName: sanitizeDisplayText(customer.displayName, 120, 'Client'),
      actorRoleLabel: 'Client',
      customerId: customer.customerId,
    });
    setClientSessionCookie(req, res, token);
    res.redirect(302, '/?espace=client');
  });

  const EMAIL_VERIFY_TTL_MS = 48 * 60 * 60 * 1000;

  function resolveRequestBaseUrl(req: Request): string {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, '');
    }
    const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    const host = String(req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`)
      .split(',')[0]
      .trim();
    return `${proto}://${host}`;
  }

  async function sendEmailVerificationEmail(
    to: string,
    verificationUrl: string,
    displayName?: string,
    dossierNumber?: string,
  ): Promise<void> {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const from = (process.env.MAIL_FROM || 'PixiaTech <noreply@pixiatech.fr>').trim();
    const templates = getEmailTemplatesFromDb();
    const tpl = resolveEmailTemplate(templates, 'email_verification');
    const values = {
      nom_client: displayName?.trim() || 'Client',
      numero_dossier: dossierNumber?.trim() || 'en cours',
      lien: verificationUrl,
      nom_entreprise: 'PixiaTech',
    };
    const subject = renderEmailTemplateText(tpl.subject, values);
    const text = renderEmailTemplateText(tpl.body, values);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
      }),
    });
    if (!response.ok) {
      throw new Error(`Mail provider returned ${response.status}`);
    }
  }

  function sanitizeCustomerForRole(
    role: SessionRole,
    customer: Record<string, unknown>,
  ): Record<string, unknown> {
    const copy = {...customer};
    delete copy.passwordHash;
    if (role !== 'admin' && String(copy.accessStatus || 'provisional') !== 'provisional') {
      delete copy.provisionalToken;
    }
    return copy;
  }

  app.post(
    '/api/customers/send-verification-link',
    verifySameOrigin,
    requireSession,
    async (req: Request, res: Response) => {
      res.set('Cache-Control', 'no-store');
      const session = (req as AuthenticatedRequest).session!;
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Envoi lien de vérification e-mail refusé',
          'Réservé à l’administrateur et au commercial.',
        );
        res.status(403).json({
          error: 'Action réservée à l’administrateur et au commercial.',
        });
        return;
      }

      const rateKey = `verify-email:${session.actorId}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
      if (!checkBoutiqueRateLimit(rateKey)) {
        res.status(429).json({
          error: 'Trop de demandes en peu de temps. Réessayez dans une minute.',
        });
        return;
      }

      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      if (!isPlausibleEmail(body.email)) {
        res.status(400).json({error: 'Veuillez saisir une adresse e-mail valide.'});
        return;
      }
      const email = normalizeVerificationEmail(body.email);
      const dossierNumber =
        typeof body.estimationNumber === 'string'
          ? sanitizeDisplayText(body.estimationNumber, 64, '')
          : '';
      const rawName = typeof body.name === 'string' ? sanitizeDisplayText(body.name, 140, '') : '';
      const rawCompany =
        typeof body.company === 'string' ? sanitizeDisplayText(body.company, 140, '') : '';
      const rawPhone =
        typeof body.phone === 'string' ? sanitizeDisplayText(body.phone, 40, '') : '';
      const rawAddress =
        typeof body.address === 'string' ? sanitizeDisplayText(body.address, 280, '') : '';
      const rawBillingAddress =
        typeof body.billingAddress === 'string'
          ? sanitizeDisplayText(body.billingAddress, 280, '')
          : '';
      const validityDays =
        typeof body.validityDays === 'number' && Number.isFinite(body.validityDays)
          ? body.validityDays
          : 30;

      try {
        const {customer, created} = createOrReuseProvisionalCustomerInDb({
          email,
          name: rawName || undefined,
          company: rawCompany || undefined,
          phone: rawPhone || undefined,
          address: rawAddress || undefined,
          billingAddress: rawBillingAddress || undefined,
          sameBillingAsShipping: body.sameBillingAsShipping !== false,
          validityDays,
          provisionalToken: `pxt_${crypto.randomBytes(10).toString('hex')}`,
          customerIdCandidate: `cus-${crypto.randomBytes(8).toString('hex')}`,
        });

        const accessStatus = String(customer.accessStatus || 'provisional');
        if (accessStatus === 'disabled') {
          res.status(403).json({
            error: 'Ce compte client est désactivé et ne peut pas recevoir de lien de vérification.',
          });
          return;
        }

        const baseUrl = resolveRequestBaseUrl(req);
        const allowPortalLink = canRoleAccessCustomerPortalOrLink(session.role, accessStatus);
        const provisionalToken =
          typeof customer.provisionalToken === 'string' ? customer.provisionalToken : '';
        const portalUrl =
          allowPortalLink && provisionalToken
            ? buildProvisionalPortalUrl(baseUrl, provisionalToken, dossierNumber || undefined)
            : undefined;
        const safeCustomer = sanitizeCustomerForRole(session.role, customer);

        if (customer.emailVerified === true) {
          res.json({
            ok: true,
            customer: safeCustomer,
            customerCreated: false,
            alreadyVerified: true,
            emailSent: false,
            deliveryMode: 'already_verified',
            ...(portalUrl ? {portalUrl} : {}),
          });
          return;
        }

        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashOpaqueToken(rawToken);
        const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString();
        createClientMagicLinkInDb(
          crypto.randomUUID(),
          String(customer.id),
          email,
          tokenHash,
          expiresAt,
        );

        const verificationUrl = buildEmailVerificationUrl(baseUrl, rawToken);
        let emailSent = false;
        if (isMagicLinkMailerConfigured()) {
          try {
            await sendEmailVerificationEmail(
              email,
              verificationUrl,
              rawName || String(customer.name || ''),
              dossierNumber || undefined,
            );
            emailSent = true;
          } catch (mailErr) {
            console.error('[EmailVerify] Échec envoi e-mail de vérification :', mailErr);
          }
        }

        res.json({
          ok: true,
          customer: safeCustomer,
          customerCreated: created,
          alreadyVerified: false,
          emailSent,
          deliveryMode: emailSent ? 'email' : 'manual_link',
          verificationUrl,
          ...(portalUrl ? {portalUrl} : {}),
          expiresAt,
        });
      } catch (err) {
        console.error('[EmailVerify] Erreur création lien :', err);
        res.status(500).json({error: 'Impossible de générer le lien de vérification e-mail.'});
      }
    },
  );

  app.get('/api/client/verify-email', (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!isValidHexToken(rawToken)) {
      res.redirect(302, '/?email_verified=invalid');
      return;
    }
    try {
      const tokenHash = hashOpaqueToken(rawToken);
      const outcome = consumeEmailVerificationLinkInDb(tokenHash, new Date().toISOString());
      if (outcome.status === 'expired') {
        res.redirect(302, '/?email_verified=expired');
        return;
      }
      if (outcome.status === 'disabled') {
        res.redirect(302, '/?email_verified=disabled');
        return;
      }
      if (outcome.status !== 'ok') {
        res.redirect(302, '/?email_verified=invalid');
        return;
      }

      const customer = outcome.customer;
      const customerId = String(customer.id);
      const {token} = signSessionToken({
        role: 'client',
        actorId: customerId,
        actorName: sanitizeDisplayText(
          String(customer.name || customer.company || 'Client'),
          120,
          'Client',
        ),
        actorRoleLabel: 'Client',
        customerId,
      });
      setClientSessionCookie(req, res, token);

      const provisionalToken =
        typeof customer.provisionalToken === 'string' && customer.provisionalToken.trim()
          ? customer.provisionalToken.trim()
          : '';
      if (provisionalToken) {
        res.redirect(
          302,
          `/?acces=${encodeURIComponent(provisionalToken)}&email_verified=1`,
        );
      } else {
        res.redirect(302, '/?email_verified=1');
      }
    } catch (err) {
      console.error('[EmailVerify] Erreur validation lien :', err);
      res.redirect(302, '/?email_verified=invalid');
    }
  });

  app.get('/api/customers/verification-status', requireSession, (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const session = (req as AuthenticatedRequest).session!;
    if (!canTransmitRole(session.role)) {
      res.status(403).json({error: 'Accès réservé à l’administrateur et au commercial.'});
      return;
    }
    const rawCustomerId =
      typeof req.query.customerId === 'string' ? req.query.customerId.trim() : '';
    const rawEmail = typeof req.query.email === 'string' ? req.query.email.trim() : '';

    let customer: Record<string, unknown> | null = null;
    if (rawCustomerId && isSafeEntityId(rawCustomerId)) {
      customer = getCustomerInDb(rawCustomerId);
    } else if (rawEmail && isPlausibleEmail(rawEmail)) {
      customer = getCustomerByEmailFullInDb(normalizeVerificationEmail(rawEmail));
    } else {
      res.status(400).json({error: 'Paramètre customerId ou email requis.'});
      return;
    }

    if (!customer) {
      res.json({found: false, emailVerified: false});
      return;
    }

    const accessStatus = String(customer.accessStatus || 'provisional');
    const allowPortalLink = canRoleAccessCustomerPortalOrLink(session.role, accessStatus);
    const provisionalToken =
      allowPortalLink && typeof customer.provisionalToken === 'string'
        ? customer.provisionalToken
        : undefined;
    const portalUrl = provisionalToken
      ? buildProvisionalPortalUrl(resolveRequestBaseUrl(req), provisionalToken)
      : undefined;

    res.json({
      found: true,
      customerId: String(customer.id),
      emailVerified: customer.emailVerified === true,
      ...(typeof customer.emailVerifiedAt === 'string'
        ? {emailVerifiedAt: customer.emailVerifiedAt}
        : {}),
      accessStatus,
      ...(provisionalToken ? {provisionalToken} : {}),
      ...(portalUrl ? {portalUrl} : {}),
    });
  });

  app.get('/api/client/by-access-token', (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!token || token.length < 4 || token.length > 160 || /\s/.test(token)) {
      res.status(400).json({error: 'Lien d’accès invalide.'});
      return;
    }
    const customer = getCustomerByProvisionalTokenInDb(token);
    if (!customer || String(customer.accessStatus || 'provisional') === 'disabled') {
      res.status(404).json({error: 'Espace client introuvable ou désactivé.'});
      return;
    }
    res.json({
      customer: {
        id: customer.id,
        email: customer.email,
        name: customer.name,
        company: customer.company,
        phone: customer.phone,
        billingAddress: customer.billingAddress,
        shippingAddress: customer.shippingAddress,
        emailVerified: customer.emailVerified === true,
        ...(typeof customer.emailVerifiedAt === 'string'
          ? {emailVerifiedAt: customer.emailVerifiedAt}
          : {}),
        accessStatus: customer.accessStatus || 'provisional',
        provisionalToken: customer.provisionalToken,
        ...(typeof customer.provisionalExpiresAt === 'string'
          ? {provisionalExpiresAt: customer.provisionalExpiresAt}
          : {}),
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt,
      },
    });
  });

  app.post('/api/boutique/logout', verifySameOrigin, (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    clearClientSessionCookie(req, res);
    res.json({ok: true});
  });

  app.post('/api/boutique/set-password', verifySameOrigin, (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const cookieSession = extractClientSessionCookie(req);
    const bearer = extractBearerToken(req);
    const bearerSession = bearer ? verifySessionToken(bearer) : null;
    const isAdmin = bearerSession?.role === 'admin';
    if (!cookieSession?.customerId && !isAdmin) {
      res.status(401).json({error: 'Authentification requise.'});
      return;
    }
    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as {customerId?: unknown; password?: unknown})
        : {};
    const targetCustomerId = isAdmin && isSafeEntityId(body.customerId)
      ? body.customerId
      : cookieSession?.customerId;
    if (!targetCustomerId) {
      res.status(400).json({error: 'Identifiant client manquant.'});
      return;
    }
    if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 256) {
      res.status(400).json({error: 'Le mot de passe doit contenir entre 8 et 256 caractères.'});
      return;
    }
    const customer = getCustomerInDb(targetCustomerId);
    if (!customer) {
      res.status(404).json({error: 'Client introuvable.'});
      return;
    }
    const email = String(customer.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({error: 'Ce client ne possède pas d’adresse e-mail valide.'});
      return;
    }
    const passwordHash = hashPasswordScrypt(body.password);
    const updated = upsertClientPasswordInDb(targetCustomerId, email, passwordHash);
    if (!updated) {
      res.status(404).json({error: 'Client introuvable.'});
      return;
    }
    res.json({ok: true});
  });

  // --- Two-step payment: client declaration + bank receipt validation (Part B) ---
  app.post(
    '/api/orders/:id/declare-payment',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (session.role !== 'client' && session.role !== 'admin' && session.role !== 'commercial') {
        logDenied(req, 'Déclaration de paiement refusée', 'Rôle non autorisé.', orderId);
        res.status(403).json({error: 'Rôle non autorisé à déclarer un paiement.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {requestId?: unknown; note?: unknown; proof?: unknown})
          : {};
      try {
        const result = declareOrderPaymentInDb({
          orderId,
          requestId: typeof raw.requestId === 'string' ? raw.requestId : undefined,
          note: typeof raw.note === 'string' ? raw.note : undefined,
          proof: raw.proof,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({
          order: session.role === 'admin' ? result.order : {...result.order, history: []},
          requestId: result.requestId,
        });
      } catch (err) {
        console.error('[PaymentAPI] Échec de déclaration :', err);
        res.status(500).json({error: 'Impossible d’enregistrer la déclaration de paiement.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/validate-payment',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Validation encaissement refusée',
          'Seuls l’administrateur et le commercial peuvent valider un encaissement.',
          orderId,
        );
        res.status(403).json({
          error: 'Seuls l’administrateur et le commercial peuvent valider un encaissement.',
        });
        return;
      }
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const reference = typeof raw.reference === 'string' ? raw.reference : '';
      if (!reference.trim()) {
        res.status(400).json({error: 'La référence du reçu bancaire est obligatoire.'});
        return;
      }
      try {
        const result = validateOrderPaymentInDb({
          orderId,
          amountTTC: Number(raw.amountTTC ?? 0),
          method: typeof raw.method === 'string' ? raw.method : 'virement',
          reference,
          receiptPhoto: typeof raw.receiptPhoto === 'string' ? raw.receiptPhoto : undefined,
          receiptPhotoName:
            typeof raw.receiptPhotoName === 'string' ? raw.receiptPhotoName : undefined,
          requestId: typeof raw.requestId === 'string' ? raw.requestId : undefined,
          note: typeof raw.note === 'string' ? raw.note : undefined,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({
          order: session.role === 'admin' ? result.order : {...result.order, history: []},
          activatedCustomer: result.activatedCustomer,
          paymentStatus: result.paymentStatus,
        });
      } catch (err) {
        console.error('[PaymentAPI] Échec de validation encaissement :', err);
        res.status(500).json({error: 'Impossible de valider cet encaissement.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/payment-status',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!canTransmitRole(session.role)) {
        logDenied(req, 'Changement statut paiement refusé', 'Rôle non autorisé.', orderId);
        res.status(403).json({error: 'Rôle non autorisé à modifier le statut de paiement.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {nextStatus?: unknown; reason?: unknown})
          : {};
      const result = updateOrderPaymentStatusInDb({
        orderId,
        nextStatus: typeof raw.nextStatus === 'string' ? raw.nextStatus : '',
        reason: typeof raw.reason === 'string' ? raw.reason : undefined,
        session,
        nowIso: new Date().toISOString(),
      });
      if ('error' in result) {
        res.status(result.status).json({error: result.error});
        return;
      }
      res.json({
        order: session.role === 'admin' ? result.order : {...result.order, history: []},
        previousStatus: result.previousStatus,
        nextStatus: result.nextStatus,
      });
    },
  );

  app.post(
    '/api/orders/:id/payment-not-received',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!canTransmitRole(session.role)) {
        logDenied(req, 'Signalement paiement non reçu refusé', 'Rôle non autorisé.', orderId);
        res.status(403).json({error: 'Rôle non autorisé.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {reason?: unknown; sendEmail?: unknown})
          : {};
      const result = markPaymentNotReceivedInDb({
        orderId,
        reason: typeof raw.reason === 'string' ? raw.reason : '',
        sendEmail: Boolean(raw.sendEmail),
        session,
        nowIso: new Date().toISOString(),
      });
      if ('error' in result) {
        res.status(result.status).json({error: result.error});
        return;
      }
      res.json({
        order: session.role === 'admin' ? result.order : {...result.order, history: []},
        emailQueued: result.emailQueued,
      });
    },
  );

  app.post(
    '/api/orders/:id/dossier-status',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!canTransmitRole(session.role)) {
        logDenied(req, 'Changement état dossier refusé', 'Rôle non autorisé.', orderId);
        res.status(403).json({error: 'Rôle non autorisé à modifier l’état du dossier.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {targetStatus?: unknown; enabled?: unknown; reason?: unknown})
          : {};
      const result = updateOrderDossierStatusInDb({
        orderId,
        targetStatus: typeof raw.targetStatus === 'string' ? raw.targetStatus : '',
        enabled: Boolean(raw.enabled),
        reason: typeof raw.reason === 'string' ? raw.reason : undefined,
        session,
        nowIso: new Date().toISOString(),
      });
      if ('error' in result) {
        res.status(result.status).json({error: result.error});
        return;
      }
      res.json({
        order: session.role === 'admin' ? result.order : {...result.order, history: []},
        activeStatuses: result.activeStatuses,
      });
    },
  );

  app.post(
    '/api/orders/:id/transfer-request',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!canTransmitRole(session.role)) {
        logDenied(req, 'Demande de transfert refusée', 'Rôle non autorisé.', orderId);
        res.status(403).json({error: 'Seuls les collaborateurs internes peuvent demander un transfert.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {toSalesName?: unknown; reason?: unknown})
          : {};
      const result = requestOrderTransferInDb({
        orderId,
        toSalesName: typeof raw.toSalesName === 'string' ? raw.toSalesName : '',
        reason: typeof raw.reason === 'string' ? raw.reason : '',
        session,
        nowIso: new Date().toISOString(),
      });
      if ('error' in result) {
        res.status(result.status).json({error: result.error});
        return;
      }
      res.json({
        order: session.role === 'admin' ? result.order : {...result.order, history: []},
        transferRequest: result.transferRequest,
      });
    },
  );

  app.post(
    '/api/orders/:id/transfer-decision',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (session.role !== 'admin') {
        logDenied(req, 'Décision de transfert refusée', 'Réservé à l’administrateur.', orderId);
        res.status(403).json({error: 'Seul l’administrateur peut approuver ou refuser un transfert.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {decision?: unknown; comment?: unknown})
          : {};
      const decision = raw.decision === 'approved' || raw.decision === 'rejected' ? raw.decision : null;
      if (!decision) {
        res.status(400).json({error: 'Décision invalide (approved ou rejected attendu).'});
        return;
      }
      const result = decideOrderTransferInDb({
        orderId,
        decision,
        comment: typeof raw.comment === 'string' ? raw.comment : undefined,
        session,
        nowIso: new Date().toISOString(),
      });
      if ('error' in result) {
        res.status(result.status).json({error: result.error});
        return;
      }
      res.json({
        order: result.order,
        transferRequest: result.transferRequest,
      });
    },
  );

  // --- Transition En attente -> Traité with payment gate & single CMD generation (Parts A & B) ---
  app.post(
    '/api/orders/:id/validate',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Validation Traité refusée',
          'Seuls l’administrateur et le commercial peuvent passer un dossier en Traité.',
          orderId,
        );
        res.status(403).json({
          error: 'Seuls l’administrateur et le commercial peuvent passer un dossier en Traité.',
        });
        return;
      }
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      try {
        const result = validateOrderToTraiteInDb({
          orderId,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({
          order: session.role === 'admin' ? result.order : {...result.order, history: []},
          orderNumber: result.orderNumber,
        });
      } catch (err) {
        console.error('[OrdersAPI] Échec de validation en Traité :', err);
        res.status(500).json({error: 'Impossible de valider ce dossier.'});
      }
    },
  );

  // --- Entrepôt & Livraison: arrival issue settings, partner languages, balance request,
  // deliver anyway override, hashed 6-digit delivery confirmation code, and arrival issue report.
  app.get('/api/settings/arrival-issue', requireSession, (_req: Request, res: Response) => {
    try {
      res.json({settings: getArrivalIssueSettingsFromDb()});
    } catch (err) {
      console.error('[SettingsAPI] Lecture arrival-issue :', err);
      res.status(500).json({error: 'Impossible de charger les options de problème à l’arrivée.'});
    }
  });

  app.post(
    '/api/settings/arrival-issue',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        logDenied(req, 'Modification réglages problème à l’arrivée refusée', 'Réservé à l’administrateur.');
        res.status(403).json({error: 'Réservé à l’administrateur.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {reorderEnabled?: unknown; refundEnabled?: unknown})
          : {};
      try {
        const settings = saveArrivalIssueSettingsInDb(
          {
            ...(typeof raw.reorderEnabled === 'boolean' ? {reorderEnabled: raw.reorderEnabled} : {}),
            ...(typeof raw.refundEnabled === 'boolean' ? {refundEnabled: raw.refundEnabled} : {}),
          },
          session,
          new Date().toISOString(),
        );
        res.json({settings});
      } catch (err) {
        console.error('[SettingsAPI] Sauvegarde arrival-issue :', err);
        res.status(500).json({error: 'Impossible d’enregistrer les options de problème à l’arrivée.'});
      }
    },
  );

  app.get('/api/settings/email-templates', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (session.role !== 'admin' && session.role !== 'commercial') {
      logDenied(req, 'Lecture modèles d’e-mails refusée', 'Réservé à l’équipe commerciale et admin.');
      res.status(403).json({error: 'Accès réservé à l’administrateur et au commercial.'});
      return;
    }
    try {
      res.json({
        templates: getEmailTemplatesFromDb(),
        mailerConfigured: isMagicLinkMailerConfigured(),
      });
    } catch (err) {
      console.error('[SettingsAPI] Lecture email-templates :', err);
      res.status(500).json({error: 'Impossible de charger les modèles d’e-mails.'});
    }
  });

  app.post(
    '/api/settings/email-templates',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        logDenied(req, 'Modification modèles d’e-mails refusée', 'Réservé à l’administrateur.');
        res.status(403).json({error: 'Seul l’administrateur peut modifier les modèles d’e-mails.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {templates?: unknown})
          : {};
      try {
        const saved = saveEmailTemplatesInDb(raw.templates, new Date().toISOString(), session);
        res.json({
          templates: saved,
          mailerConfigured: isMagicLinkMailerConfigured(),
        });
      } catch (err) {
        console.error('[SettingsAPI] Sauvegarde email-templates :', err);
        res.status(500).json({error: 'Impossible d’enregistrer les modèles d’e-mails.'});
      }
    },
  );

  app.get('/api/settings/checklist-templates', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (session.role !== 'admin' && session.role !== 'commercial') {
      logDenied(
        req,
        'Lecture modèles Questions à poser refusée',
        'Réservé à l’administrateur et au commercial.',
      );
      res.status(403).json({error: 'Accès réservé à l’administrateur et au commercial.'});
      return;
    }
    try {
      res.json({
        templates: getChecklistTemplatesFromDb(),
        canEdit: session.role === 'admin',
      });
    } catch (err) {
      console.error('[SettingsAPI] Lecture checklist-templates :', err);
      res.status(500).json({error: 'Impossible de charger les questionnaires techniques.'});
    }
  });

  app.post(
    '/api/settings/checklist-templates',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        logDenied(
          req,
          'Modification modèles Questions à poser refusée',
          'Réservé à l’administrateur.',
        );
        res.status(403).json({
          error: 'Seul l’administrateur peut modifier les questionnaires techniques.',
        });
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {templates?: unknown})
          : {};
      try {
        const saved = saveChecklistTemplatesInDb(
          raw.templates,
          new Date().toISOString(),
          session,
        );
        res.json({
          templates: saved,
          canEdit: true,
        });
      } catch (err) {
        console.error('[SettingsAPI] Sauvegarde checklist-templates :', err);
        res.status(500).json({error: 'Impossible d’enregistrer les questionnaires techniques.'});
      }
    },
  );

  app.get('/api/partners/languages', requireSession, (_req: Request, res: Response) => {
    try {
      res.json({languages: getPartnerLanguagesFromDb()});
    } catch (err) {
      console.error('[PartnersAPI] Lecture langues :', err);
      res.status(500).json({error: 'Impossible de charger les langues partenaires.'});
    }
  });

  app.post(
    '/api/partners/languages',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {accountId?: unknown; language?: unknown})
          : {};
      const accountId = typeof raw.accountId === 'string' ? raw.accountId.trim() : '';
      const language = typeof raw.language === 'string' ? raw.language.trim() : '';
      if (!accountId || !isSafeEntityId(accountId)) {
        res.status(400).json({error: 'Identifiant de compte partenaire invalide.'});
        return;
      }
      const isOwnSupplier = session.role === 'fournisseur' && session.supplierId === accountId;
      const isOwnForwarder = session.role === 'transitaire' && session.forwarderId === accountId;
      if (session.role !== 'admin' && !isOwnSupplier && !isOwnForwarder) {
        logDenied(req, 'Changement langue partenaire refusé', 'Non autorisé.', accountId);
        res.status(403).json({error: 'Non autorisé à modifier la langue de ce compte.'});
        return;
      }
      try {
        const languages = setPartnerLanguageInDb(
          accountId,
          language,
          session,
          new Date().toISOString(),
        );
        res.json({languages});
      } catch (err) {
        console.error('[PartnersAPI] Sauvegarde langue :', err);
        res.status(500).json({error: 'Impossible d’enregistrer la langue du compte.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/balance-request',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!isInternalRole(session.role)) {
        logDenied(req, 'Demande de solde refusée', 'Réservé à l’équipe interne.', orderId);
        res.status(403).json({error: 'Action réservée à l’équipe interne.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {channels?: unknown; automatic?: unknown})
          : {};
      const allowed = new Set(['email', 'sms', 'app']);
      const channels = Array.isArray(raw.channels)
        ? (raw.channels.filter(
            (c): c is 'email' | 'sms' | 'app' => typeof c === 'string' && allowed.has(c),
          ) as ('email' | 'sms' | 'app')[])
        : undefined;
      try {
        const result = sendBalanceRequestInDb({
          orderId,
          channels,
          automatic: Boolean(raw.automatic),
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({
          order: session.role === 'admin' ? result.order : {...result.order, history: []},
          channels: result.channels,
          paymentUrl: result.paymentUrl,
          amountTTC: result.amountTTC,
        });
      } catch (err) {
        console.error('[OrdersAPI] Demande de solde :', err);
        res.status(500).json({error: 'Impossible d’envoyer la demande de paiement du solde.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/deliver-anyway',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!canTransmitRole(session.role)) {
        logDenied(req, 'Livrer quand même refusé', 'Rôle non autorisé.', orderId);
        res.status(403).json({
          error: 'Seuls l’administrateur et le commercial peuvent utiliser « Livrer quand même ».',
        });
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {
              action?: unknown;
              confirmed?: unknown;
              reason?: unknown;
              deadlineDate?: unknown;
            })
          : {};
      const action =
        raw.action === 'approve' || raw.action === 'reject' || raw.action === 'request'
          ? raw.action
          : 'request';
      try {
        const result = applyDeliverAnywayInDb({
          orderId,
          action,
          confirmed: Boolean(raw.confirmed),
          reason: typeof raw.reason === 'string' ? raw.reason : '',
          deadlineDate: typeof raw.deadlineDate === 'string' ? raw.deadlineDate : '',
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({
          order: session.role === 'admin' ? result.order : {...result.order, history: []},
          status: result.status,
        });
      } catch (err) {
        console.error('[OrdersAPI] Livrer quand même :', err);
        res.status(500).json({error: 'Impossible d’enregistrer cette dérogation de livraison.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/delivery-code/request',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      if (session.role !== 'client') {
        logDenied(
          req,
          'Demande de code livraison refusée',
          'Le code est réservé exclusivement au client.',
          orderId,
        );
        res.status(403).json({
          error: 'Seul le client peut demander son code de confirmation de livraison.',
        });
        return;
      }
      const existing = getFullOrder(orderId);
      if (!existing) {
        res.status(404).json({error: 'Commande introuvable.'});
        return;
      }
      if (
        session.customerId &&
        existing.order.customerId &&
        String(existing.order.customerId) !== session.customerId
      ) {
        logDenied(req, 'Demande code livraison hors périmètre client', 'Mauvais client.', orderId);
        res.status(403).json({error: 'Accès refusé à cette commande.'});
        return;
      }
      try {
        const result = generateClientDeliveryCodeInDb({
          orderId,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        // Code is strictly returned to the owning client session only — never stored plaintext or sent to staff.
        res.json({
          order: {...result.order, history: []},
          sentChannels: result.sentChannels,
          sentAt: result.sentAt,
          clientCode: result.clientCode,
        });
      } catch (err) {
        console.error('[OrdersAPI] Génération code livraison :', err);
        res.status(500).json({error: 'Impossible de générer le code de confirmation.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/delivery-code/verify',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {code?: unknown; method?: unknown})
          : {};
      const method = raw.method === 'offline_code' ? 'offline_code' : 'client_code';
      if (method === 'client_code') {
        if (session.role !== 'client') {
          res.status(403).json({error: 'Saisie client réservée au compte client.'});
          return;
        }
        const existing = getFullOrder(orderId);
        if (!existing) {
          res.status(404).json({error: 'Commande introuvable.'});
          return;
        }
        if (
          session.customerId &&
          existing.order.customerId &&
          String(existing.order.customerId) !== session.customerId
        ) {
          res.status(403).json({error: 'Accès refusé à cette commande.'});
          return;
        }
      } else if (!canTransmitRole(session.role)) {
        res.status(403).json({
          error: 'Seuls l’administrateur et le commercial peuvent saisir un code papier hors ligne.',
        });
        return;
      }
      try {
        const result = verifyDeliveryCodeInDb({
          orderId,
          code: typeof raw.code === 'string' ? raw.code : '',
          method,
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result && !('ok' in result)) {
          res.status(result.status).json({error: result.error});
          return;
        }
        const orderOut =
          session.role === 'admin' ? result.order : {...result.order, history: []};
        if (result.ok) {
          res.json({ok: true, order: orderOut, status: result.status});
        } else {
          res.json({
            ok: false,
            order: orderOut,
            status: result.status,
            attemptsRemaining: result.attemptsRemaining,
            error: result.error,
          });
        }
      } catch (err) {
        console.error('[OrdersAPI] Vérification code livraison :', err);
        res.status(500).json({error: 'Impossible de vérifier le code de confirmation.'});
      }
    },
  );

  app.post(
    '/api/orders/:id/arrival-issue',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de dossier invalide.'});
        return;
      }
      if (!isInternalRole(session.role)) {
        logDenied(req, 'Signalement problème à l’arrivée refusé', 'Équipe interne requise.', orderId);
        res.status(403).json({error: 'Action réservée à l’équipe interne.'});
        return;
      }
      const raw =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {action?: unknown; reason?: unknown})
          : {};
      const action = raw.action === 'resolve' ? 'resolve' : 'report';
      try {
        const result = reportArrivalIssueInDb({
          orderId,
          action,
          reason: typeof raw.reason === 'string' ? raw.reason : '',
          session,
          nowIso: new Date().toISOString(),
        });
        if ('error' in result) {
          res.status(result.status).json({error: result.error});
          return;
        }
        res.json({
          order: session.role === 'admin' ? result.order : {...result.order, history: []},
          clientMessage: result.clientMessage,
          offeredSolutions: result.offeredSolutions,
          channels: result.channels,
        });
      } catch (err) {
        console.error('[OrdersAPI] Problème à l’arrivée :', err);
        res.status(500).json({error: 'Impossible d’enregistrer le problème à l’arrivée.'});
      }
    },
  );

  // Read persistent server-side access & permissions audit log (admin only).
  app.get('/api/audit', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (session.role !== 'admin') {
      logDenied(req, 'Lecture journal refusée', 'Le journal d’audit complet est réservé à l’administrateur.');
      res.status(403).json({error: 'Journal d’audit réservé à l’administrateur.'});
      return;
    }
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 300;
    try {
      res.json({entries: listAuditLogs(limit)});
    } catch (err) {
      console.error('[AuditAPI] Échec de lecture :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de charger le journal d’audit.'});
    }
  });

  // Read customer call history (internal roles only: admin, commercial, entrepot).
  app.get('/api/calls', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (!isInternalRole(session.role)) {
      logDenied(req, 'Lecture appels refusée', 'L’historique des appels est réservé aux équipes internes.');
      res.status(403).json({error: 'Historique des appels réservé aux équipes internes.'});
      return;
    }
    const customerId =
      typeof req.query.customerId === 'string' && req.query.customerId.trim()
        ? req.query.customerId.trim()
        : undefined;
    const orderId =
      typeof req.query.orderId === 'string' && req.query.orderId.trim()
        ? req.query.orderId.trim()
        : undefined;
    if (customerId && !isSafeEntityId(customerId)) {
      res.status(400).json({error: 'Identifiant client invalide.'});
      return;
    }
    if (orderId && !isSafeEntityId(orderId)) {
      res.status(400).json({error: 'Identifiant dossier invalide.'});
      return;
    }
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 2000) : 500;
    try {
      res.json({calls: listCustomerCalls({customerId, orderId, limit})});
    } catch (err) {
      console.error('[CallsAPI] Échec de lecture :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de charger l’historique des appels.'});
    }
  });

  // Log a customer call (admin & commercial only — entrepot is read-only, external roles 403).
  app.post('/api/calls', verifySameOrigin, requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (!canTransmitRole(session.role)) {
      logDenied(req, 'Enregistrement d’appel refusé', 'Réservé à l’administrateur et au commercial.');
      res.status(403).json({error: 'Action réservée à l’administrateur et au commercial.'});
      return;
    }
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({error: 'Corps de requête invalide.'});
      return;
    }
    const raw = body as Record<string, unknown>;
    if (!isSafeEntityId(raw.orderId) || !isSafeEntityId(raw.customerId)) {
      res.status(400).json({error: 'Identifiants de dossier ou de client invalides.'});
      return;
    }
    if (typeof raw.outcome !== 'string' || !VALID_CALL_OUTCOMES.has(raw.outcome as CallOutcome)) {
      res.status(400).json({error: 'Résultat d’appel invalide.'});
      return;
    }
    const outcome = raw.outcome as CallOutcome;
    const otherLabel =
      outcome === 'autre' && typeof raw.otherLabel === 'string'
        ? raw.otherLabel.trim().slice(0, 140)
        : undefined;
    if (outcome === 'autre' && !otherLabel) {
      res.status(400).json({error: 'Veuillez préciser le résultat pour le cas « Autre ».'});
      return;
    }
    let callbackAt: string | undefined;
    if (outcome === 'rappelez_moi' && typeof raw.callbackAt === 'string' && raw.callbackAt.trim()) {
      const parsedMs = Date.parse(raw.callbackAt);
      if (!Number.isFinite(parsedMs)) {
        res.status(400).json({error: 'Date de rappel invalide.'});
        return;
      }
      callbackAt = new Date(parsedMs).toISOString();
    }
    const reminderEnabled = Boolean(raw.reminderEnabled && callbackAt);
    const rawMinutes = Number(raw.reminderMinutesBefore);
    const reminderMinutesBefore =
      reminderEnabled && Number.isFinite(rawMinutes) && rawMinutes > 0
        ? Math.min(Math.round(rawMinutes), 60 * 24 * 60)
        : undefined;

    try {
      const created = createCustomerCallInDb({
        orderId: raw.orderId,
        orderNumber:
          typeof raw.orderNumber === 'string' ? raw.orderNumber.trim().slice(0, 60) : undefined,
        estimationNumber:
          typeof raw.estimationNumber === 'string'
            ? raw.estimationNumber.trim().slice(0, 60)
            : '',
        customerId: raw.customerId,
        customerName: sanitizeDisplayText(raw.customerName, 160, 'Client'),
        phone: typeof raw.phone === 'string' ? raw.phone.trim().slice(0, 60) : '',
        outcome,
        otherLabel,
        callbackAt,
        reminderEnabled,
        reminderMinutesBefore,
        note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 600) : undefined,
        callerInitials:
          typeof raw.callerInitials === 'string'
            ? raw.callerInitials.trim().slice(0, 3)
            : undefined,
        callerAvatarUrl:
          typeof raw.callerAvatarUrl === 'string' ? raw.callerAvatarUrl.trim() : undefined,
        session,
        nowIso: new Date().toISOString(),
      });
      res.status(201).json({call: created});
    } catch (err) {
      console.error('[CallsAPI] Échec d’enregistrement :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible d’enregistrer l’appel.'});
    }
  });

  // Append an immutable correction note to an existing call (admin & commercial only).
  app.post(
    '/api/calls/:id/corrections',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (!canTransmitRole(session.role)) {
        logDenied(
          req,
          'Correction d’appel refusée',
          'Réservée à l’administrateur et au commercial.',
        );
        res.status(403).json({error: 'Action réservée à l’administrateur et au commercial.'});
        return;
      }
      const callId = String(req.params.id ?? '');
      if (!isSafeEntityId(callId)) {
        res.status(400).json({error: 'Identifiant d’appel invalide.'});
        return;
      }
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }
      const raw = body as Record<string, unknown>;
      const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 600) : '';
      if (!text) {
        res.status(400).json({error: 'La note de correction ne peut pas être vide.'});
        return;
      }
      try {
        const updated = addCallCorrectionInDb({
          callId,
          text,
          callerInitials:
            typeof raw.callerInitials === 'string'
              ? raw.callerInitials.trim().slice(0, 3)
              : undefined,
          callerAvatarUrl:
            typeof raw.callerAvatarUrl === 'string' ? raw.callerAvatarUrl.trim() : undefined,
          session,
          nowIso: new Date().toISOString(),
        });
        if (!updated) {
          res.status(404).json({error: 'Appel introuvable.'});
          return;
        }
        res.json({call: updated});
      } catch (err) {
        console.error('[CallsAPI] Échec d’ajout de correction :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible d’enregistrer la note de correction.'});
      }
    },
  );

  // Calls are immutable records and can never be deleted.
  app.delete('/api/calls/:id', requireSession, (req: Request, res: Response) => {
    logDenied(req, 'Suppression d’appel interdite', 'Les appels enregistrés ne peuvent pas être supprimés.');
    res.status(403).json({
      error: 'Un appel enregistré ne peut pas être supprimé. Ajoutez une note de correction.',
    });
  });

  // Margin risk threshold settings (admin only — commercials never read raw thresholds).
  app.get('/api/margin-settings', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    if (session.role !== 'admin') {
      logDenied(req, 'Lecture des seuils de marge refusée', 'Réservé à l’administrateur.');
      res.status(403).json({error: 'Accès réservé à l’administrateur.'});
      return;
    }
    res.json({settings: getMarginRiskSettingsFromDb()});
  });

  app.put(
    '/api/margin-settings',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        logDenied(req, 'Modification des seuils de marge refusée', 'Réservé à l’administrateur.');
        res.status(403).json({error: 'Accès réservé à l’administrateur.'});
        return;
      }
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const saved = saveMarginRiskSettingsInDb({
        taxBase: body.taxBase === 'TTC' ? 'TTC' : 'HT',
        redMaxPercent: Number(body.redMaxPercent),
        orangeMaxPercent: Number(body.orangeMaxPercent),
      });
      res.json({settings: saved});
    },
  );

  // Zero-leak margin risk evaluation: returns ONLY colors + safe generic messages.
  // For commercial callers, authoritative purchase prices are always read from SQLite.
  app.post(
    '/api/risk-check',
    verifySameOrigin,
    requireSession,
    async (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin' && session.role !== 'commercial') {
        logDenied(req, 'Vérification de risque refusée', 'Rôle non autorisé.');
        res.status(403).json({error: 'Accès non autorisé.'});
        return;
      }
      const {evaluateOrderMarginRisk} = await import('./src/shared/margins.ts');
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const orderId = typeof body.orderId === 'string' && body.orderId.trim() ? body.orderId.trim() : undefined;
      const serverOrder = orderId ? getRawOrderForRiskCheck(orderId) : null;

      const incomingProducts = Array.isArray(body.products) ? (body.products as Array<Record<string, unknown>>) : [];
      const serverProducts =
        serverOrder && Array.isArray(serverOrder.products)
          ? (serverOrder.products as Array<Record<string, unknown>>)
          : [];

      const mergedProducts = (incomingProducts.length > 0 ? incomingProducts : serverProducts).map(
        (line, idx) => {
          const lineId = typeof line.id === 'string' ? line.id : '';
          const matchedServer =
            serverProducts.find((sp) => lineId && sp.id === lineId) ?? serverProducts[idx];
          const serverCost =
            matchedServer && typeof matchedServer.purchasePriceHT === 'number'
              ? matchedServer.purchasePriceHT
              : undefined;
          const clientCost =
            typeof line.purchasePriceHT === 'number' ? line.purchasePriceHT : undefined;

          return {
            quantity: Number(line.quantity ?? matchedServer?.quantity ?? 0),
            salePriceHT: Number(line.salePriceHT ?? matchedServer?.salePriceHT ?? 0),
            // Commercial callers ALWAYS use server-side authoritative purchase cost when stored.
            purchasePriceHT:
              session.role === 'commercial' && serverCost !== undefined
                ? serverCost
                : (clientCost ?? serverCost ?? 0),
            discountPercent: Number(line.discountPercent ?? matchedServer?.discountPercent ?? 0),
          };
        },
      );

      const settings = getMarginRiskSettingsFromDb();
      const result = evaluateOrderMarginRisk(
        {
          products: mergedProducts,
          globalDiscountType: body.globalDiscountType === 'amount' ? 'amount' : 'percent',
          globalDiscountValue: Number(body.globalDiscountValue ?? serverOrder?.globalDiscountValue ?? 0),
          shippingFeeHT: Number(body.shippingFeeHT ?? serverOrder?.shippingFeeHT ?? 0),
          installationFeeHT: Number(body.installationFeeHT ?? serverOrder?.installationFeeHT ?? 0),
          vatRate: Number(body.vatRate ?? serverOrder?.vatRate ?? 0.2),
          planType: body.planType === 'acompte' ? 'acompte' : 'integral',
          depositMode: body.depositMode === 'amount' ? 'amount' : 'percent',
          depositValue: Number(body.depositValue ?? 0),
        },
        settings,
      );

      res.json(result);
    },
  );

  // Commercial requests admin approval after encountering a red risk badge.
  app.post(
    '/api/orders/:id/risk-approval/request',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin' && session.role !== 'commercial') {
        logDenied(req, 'Demande de validation refusée', 'Rôle non autorisé.');
        res.status(403).json({error: 'Accès non autorisé.'});
        return;
      }
      const orderId = String(req.params.id ?? '').trim();
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const area =
        body.area === 'les_deux' ? 'les_deux' : body.area === 'acompte' ? 'acompte' : 'remise';
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 600) : undefined;
      const depositMode =
        body.depositMode === 'percent' || body.depositMode === 'amount'
          ? body.depositMode
          : undefined;
      const depositValue =
        typeof body.depositValue === 'number' && Number.isFinite(body.depositValue) && body.depositValue > 0
          ? body.depositValue
          : undefined;
      const nowIso = new Date().toISOString();
      const ok = recordRiskApprovalRequestInDb({
        orderId,
        area,
        note,
        depositMode,
        depositValue,
        session,
        nowIso,
      });
      if (!ok) {
        recordRiskAlertInDb({
          orderId,
          area: area === 'les_deux' ? 'remise' : area,
          riskLevel: 'red',
          session,
          nowIso,
        });
      }
      res.json({ok: true});
    },
  );

  // Admin approves or rejects a red-flagged dossier (strictly admin only).
  app.post(
    '/api/orders/:id/risk-approval/decide',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (session.role !== 'admin') {
        logDenied(req, 'Décision de validation refusée', 'Réservé à l’administrateur.');
        res.status(403).json({error: 'Seul un administrateur peut valider ou refuser ce dossier.'});
        return;
      }
      const orderId = String(req.params.id ?? '').trim();
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      if (body.decision !== 'approved' && body.decision !== 'rejected') {
        res.status(400).json({error: 'Décision invalide.'});
        return;
      }
      const comment = typeof body.comment === 'string' ? body.comment.slice(0, 600) : undefined;
      const ok = recordRiskApprovalDecisionInDb({
        orderId,
        decision: body.decision,
        comment,
        session,
        nowIso: new Date().toISOString(),
      });
      if (!ok) {
        res.status(404).json({error: 'Dossier introuvable.'});
        return;
      }
      res.json({ok: true});
    },
  );

  // Tracking location shortcut presets (shared between admin, commercial, entrepot, transitaire).
  app.get('/api/tracking-presets', requireSession, (_req: Request, res: Response) => {
    res.json({presets: getTrackingPresetsFromDb()});
  });

  app.put(
    '/api/tracking-presets',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      if (!isInternalRole(session.role) && session.role !== 'transitaire') {
        res.status(403).json({error: 'Accès non autorisé.'});
        return;
      }
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      if (!Array.isArray(body.presets)) {
        res.status(400).json({error: 'Le champ presets doit être un tableau.'});
        return;
      }
      const saved = saveTrackingPresetsInDb(body.presets as string[]);
      res.json({presets: saved});
    },
  );



  // Real-time rental overlap check ("lampe à double allumage").
  app.post(
    '/api/rentals/check-availability',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const excludeOrderId = typeof body.excludeOrderId === 'string' ? body.excludeOrderId.trim() : '';
      const productRefs = Array.isArray(body.productRefs)
        ? body.productRefs.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        : [];
      const startDate = typeof body.startDate === 'string' ? body.startDate : '';
      const startTime = typeof body.startTime === 'string' ? body.startTime : '09:00';
      const endDate = typeof body.endDate === 'string' ? body.endDate : '';
      const endTime = typeof body.endTime === 'string' ? body.endTime : '18:00';
      const windowStartMs = parseRentalDateTimeMs(startDate, startTime);
      const windowEndMs = parseRentalDateTimeMs(endDate, endTime);
      if (!Number.isFinite(windowStartMs) || !Number.isFinite(windowEndMs) || windowEndMs <= windowStartMs) {
        res.status(400).json({error: 'Période de location invalide.'});
        return;
      }
      const check = checkRentalAvailabilityInDb({
        excludeOrderId,
        productRefs,
        windowStartMs,
        windowEndMs,
      });
      res.json(check);
    },
  );

  // Rental extension lifecycle (client request, admin approve + 24h hold, client "J'ai payé", admin bank check).
  app.post(
    '/api/orders/:id/rental-extension',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const orderId = String(req.params.id ?? '');
      if (!isSafeEntityId(orderId)) {
        res.status(400).json({error: 'Identifiant de commande invalide.'});
        return;
      }
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const validActions = new Set([
        'request',
        'approve',
        'reject',
        'mark_paid',
        'validate_payment',
        'refuse_payment',
        'revalidate_manual',
      ]);
      const action = typeof body.action === 'string' ? body.action : '';
      if (!validActions.has(action)) {
        res.status(400).json({error: 'Action de prolongation invalide.'});
        return;
      }
      const outcome = applyRentalExtensionActionInDb({
        orderId,
        action: action as Parameters<typeof applyRentalExtensionActionInDb>[0]['action'],
        extensionId: typeof body.extensionId === 'string' ? body.extensionId : undefined,
        requestedEndDate: typeof body.requestedEndDate === 'string' ? body.requestedEndDate : undefined,
        requestedEndTime: typeof body.requestedEndTime === 'string' ? body.requestedEndTime : undefined,
        extraDays: typeof body.extraDays === 'number' ? body.extraDays : undefined,
        extraAmountHT: typeof body.extraAmountHT === 'number' ? body.extraAmountHT : undefined,
        extraAmountTTC: typeof body.extraAmountTTC === 'number' ? body.extraAmountTTC : undefined,
        adminNote: typeof body.adminNote === 'string' ? body.adminNote : undefined,
        session,
        nowIso: new Date().toISOString(),
      });
      if ('error' in outcome) {
        res.status(outcome.status).json({error: outcome.error});
        return;
      }
      res.json({order: outcome.order});
    },
  );

  // Multi-device push token groundwork (to be connected to Firebase Cloud Messaging).
  app.get('/api/devices', requireSession, (req: Request, res: Response) => {
    const session = (req as AuthenticatedRequest).session!;
    res.json({devices: listUserDevicesInDb(session.actorId)});
  });

  app.post(
    '/api/devices',
    verifySameOrigin,
    requireSession,
    (req: Request, res: Response) => {
      const session = (req as AuthenticatedRequest).session!;
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      if (!token || token.length > 512) {
        res.status(400).json({error: 'Jeton appareil invalide.'});
        return;
      }
      const platform =
        body.platform === 'android' || body.platform === 'ios' || body.platform === 'desktop'
          ? body.platform
          : 'desktop';
      const browser = typeof body.browser === 'string' ? body.browser.trim().slice(0, 64) : 'Navigateur';
      const enabled = body.enabled !== false;
      const device = upsertUserDeviceInDb({
        userId: session.actorId,
        role: session.role,
        token,
        platform,
        browser,
        enabled,
        nowIso: new Date().toISOString(),
      });
      res.json({device});
    },
  );

  // Read saved supplier translation preferences and active DeepL language list.
  app.get('/api/translation/config', async (_req: Request, res: Response) => {
    const store = await readTranslationStore();
    res.json({
      configured: isDeepLConfigured(),
      availableLanguageCodes: store.availableLanguageCodes,
      suppliers: store.suppliers,
      catalog: DEEPL_LANGUAGE_CATALOG,
    });
  });

  // Persist language code and/or translation switch state for a single supplier.
  app.patch(
    '/api/translation/suppliers/:supplierId',
    verifySameOrigin,
    async (req: Request, res: Response) => {
      const supplierId = String(req.params.supplierId ?? '');
      if (!isValidSupplierId(supplierId)) {
        res.status(400).json({error: 'Identifiant fournisseur invalide.'});
        return;
      }

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Corps de requête invalide.'});
        return;
      }

      const {languageCode, translationEnabled} = body as {
        languageCode?: unknown;
        translationEnabled?: unknown;
      };

      const patch: {languageCode?: string; translationEnabled?: boolean} = {};
      if (languageCode !== undefined) {
        if (typeof languageCode !== 'string' || !canonicalizeSupplierLanguageCode(languageCode)) {
          res.status(400).json({error: 'Code de langue non pris en charge par DeepL.'});
          return;
        }
        patch.languageCode = languageCode;
      }
      if (translationEnabled !== undefined) {
        if (typeof translationEnabled !== 'boolean') {
          res.status(400).json({error: 'Le champ translationEnabled doit être un booléen.'});
          return;
        }
        patch.translationEnabled = translationEnabled;
      }

      if (patch.languageCode === undefined && patch.translationEnabled === undefined) {
        res.status(400).json({error: 'Aucun champ à mettre à jour.'});
        return;
      }

      try {
        const updated = await updateSupplierTranslationPref(supplierId, patch);
        res.json({supplierId, ...updated});
      } catch (err) {
        console.error('[TranslationAPI] Échec de mise à jour fournisseur :', {
          message: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({error: 'Impossible d’enregistrer la préférence.'});
      }
    },
  );

  // Add a DeepL-supported language globally for all suppliers.
  app.post('/api/translation/languages', verifySameOrigin, async (req: Request, res: Response) => {
    const body = req.body;
    const rawCode =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as {code?: unknown}).code
        : undefined;

    if (typeof rawCode !== 'string' || !canonicalizeSupplierLanguageCode(rawCode)) {
      res.status(400).json({error: 'Code de langue DeepL invalide.'});
      return;
    }

    try {
      const availableLanguageCodes = await addAvailableLanguage(rawCode);
      res.json({availableLanguageCodes});
    } catch (err) {
      console.error('[TranslationAPI] Échec d’ajout de langue :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible d’ajouter cette langue.'});
    }
  });

  // Reset stored translation settings (triggered by demo reset).
  app.post('/api/translation/reset', verifySameOrigin, async (_req: Request, res: Response) => {
    try {
      const store = await resetTranslationStore();
      res.json(store);
    } catch (err) {
      console.error('[TranslationAPI] Échec de réinitialisation :', {
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({error: 'Impossible de réinitialiser les préférences.'});
    }
  });

  // Translate a chat message via DeepL on the server (API key never leaves Node.js).
  app.post('/api/translate', verifySameOrigin, async (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({error: 'Corps de requête invalide.'});
      return;
    }

    const {text, targetLang, sourceLang} = body as {
      text?: unknown;
      targetLang?: unknown;
      sourceLang?: unknown;
    };

    if (typeof text !== 'string' || text.trim().length === 0) {
      res.status(400).json({error: 'Le texte à traduire est requis.'});
      return;
    }
    if (text.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({error: `Le message dépasse la limite de ${MAX_MESSAGE_CHARS} caractères.`});
      return;
    }

    const canonicalTarget =
      typeof targetLang === 'string' ? canonicalizeTargetLanguageCode(targetLang) : null;
    if (!canonicalTarget) {
      res.status(400).json({error: 'Langue cible invalide ou non prise en charge.'});
      return;
    }

    const resolvedSource =
      typeof sourceLang === 'string' && sourceLang.trim().toLowerCase() === INTERNAL_LANGUAGE_CODE
        ? INTERNAL_LANGUAGE_CODE
        : null;

    const clientIp = req.ip || req.socket.remoteAddress || 'local';
    if (!checkTranslateRateLimit(clientIp)) {
      console.error('[DeepL] Limite locale de requêtes dépassée pour le client.');
      res.json({
        translated: false,
        originalText: text,
        translatedText: null,
        sourceLang: resolvedSource,
        targetLang: canonicalTarget,
        status: 'unavailable',
        errorCode: 'rate_limit',
      });
      return;
    }

    const result = await translateMessageText({
      text,
      sourceLang: resolvedSource,
      targetLang: canonicalTarget,
    });
    res.json(result);
  });

  // Catch invalid or oversized JSON payloads on /api routes cleanly.
  app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err) {
      const errType = (err as {type?: string}).type;
      if (errType === 'entity.parse.failed') {
        res.status(400).json({error: 'JSON invalide.'});
        return;
      }
      if (errType === 'entity.too.large') {
        res.status(413).json({error: 'Requête trop volumineuse.'});
        return;
      }
    }
    next(err);
  });

  // Unknown API routes return JSON 404.
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({error: 'Route API introuvable.'});
  });

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
      res.status(404).send('Build introuvable. Exécutez npm run build.');
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`[PixiaTech] Serveur prêt sur http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('[PixiaTech] Erreur fatale au démarrage du serveur :', err);
  process.exit(1);
});
