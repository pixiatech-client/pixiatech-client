'use server';

import type { QuoteDetails, PdfSettings, PriceSnapshot } from '@/lib/types';
import { z } from 'zod';
import { getFirebaseAdmin, isFirestoreFallbackError } from '@/lib/firebase-admin';

import fr from '@/lib/locales/fr.json';
import en from '@/lib/locales/en.json';
import zhCN from '@/lib/locales/zh-CN.json';
import { getSettings } from '@/app/actions/public-actions';
import { updateStatsOnCreate } from '@/lib/statsService';
import { createHash, randomInt } from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { issueCapabilityCookie } from '@/lib/capability';
import type { MessageStyle, PreviewTheme } from '@/components/verification/types';
import { getSmtpTransport, type SmtpSettings } from '@/lib/smtpService';

type Locale = 'fr' | 'en' | 'zh-CN';
const translations = { fr, en, 'zh-CN': zhCN };

import { validatePhone } from '@/lib/phone-validation';
import { buildAuditEventPayload } from '@/lib/audit-trail';
import {
  computeRecommendedLedAudience,
  type LedAudienceInput,
  type LedAudienceEstimate,
} from '@/lib/led-audience';

/**
 * Returns the canonical base URL for the app.
 * Priority: NEXT_PUBLIC_SITE_URL env var → Firebase App Hosting URL → localhost fallback.
 * Ensures that even if NEXT_PUBLIC_SITE_URL is accidentally set to localhost in production,
 * the real hosted URL is used instead.
 */
function getBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  const firebaseUrl = 'https://pixiatech-client.us-central1.hosted.app';
  const isProduction = process.env.NODE_ENV === 'production';

  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl;
  }
  if (isProduction) {
    return firebaseUrl;
  }
  return envUrl || 'http://localhost:3000';
}
import { buildVerificationEmailHtml, buildSecureEmailHtml } from '@/lib/email-templates';

const formSchema = z.object({
  companyName: z.string().min(1, "Company name is required"),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(1, 'Phone number is required').superRefine((val, ctx) => {
    const result = validatePhone(val);
    if (!result.isValid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: result.error || "Invalid phone number",
      });
    }
  }),
  address: z.string().min(1, "Address is required"),
  notes: z.string().optional(),
  termsAccepted: z.boolean().refine(val => val === true, {
    message: "You must accept the terms to continue.",
  }),
});

type FormValues = z.infer<typeof formSchema>;


async function urlToDataUri(url: string | undefined): Promise<string> {
  if (!url) return '';
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      console.error(`Failed to fetch image: ${response.statusText} for URL: ${url}`);
      return '';
    }
    const arrayBuffer = await response.arrayBuffer();
    let contentType = response.headers.get('content-type') || 'image/png';
    if (url.endsWith('.svg') || contentType === 'image/svg+xml') {
      contentType = 'image/svg+xml';
    }
    const buffer = Buffer.from(arrayBuffer);
    return `data:${contentType};base64,${buffer.toString('base64')}`;
  } catch (error) {
    console.error(`Error converting URL to data URI for ${url}:`, error);
    return '';
  }
}


export async function getPdfSettings(rawUrls = false): Promise<PdfSettings> {
  const { adminDb } = getFirebaseAdmin();
  const defaultSettings: PdfSettings = {
    logoUrl: "https://firebasestorage.googleapis.com/v0/b/pixiatech-client.firebasestorage.app/o/uploads%2Flogo.png?alt=media",
    logoWidth: 190,
    backgroundUrl: "https://firebasestorage.googleapis.com/v0/b/pixiatech-client.firebasestorage.app/o/uploads%2Fbackground.jpg?alt=media",
    companyName: "PIXIATECH",
    siret: "123 456 789 00010 100",
    capital: "100000€",
    address: "123 Rue de l'Exemple, 75001 Paris, France",
    phone: "+33 1 23 45 67 89",
    email: "contact@pixiatech.com",
    textColor: "#000000",
    titleColor: "#000000",
    headerColor: "#0a5499",
    quoteTitle: "Estimation",
    quoteNumberPrefix: "EST-",
    termsAndConditions: "Merci de votre confiance. Cette estimation est valable 30 jours.",
  };

  try {
    const docRef = adminDb.collection('settings').doc('pdf');
    const docSnap = await docRef.get();
    const settings = docSnap.exists ? { ...defaultSettings, ...docSnap.data() } : defaultSettings;

    if (rawUrls) {
      return settings;
    }

    const [logoDataUri, backgroundDataUri] = await Promise.all([
      urlToDataUri(settings.logoUrl),
      urlToDataUri(settings.backgroundUrl)
    ]);

    return { ...settings, logoUrl: logoDataUri, backgroundUrl: backgroundDataUri };
  } catch (error) {
    if (isFirestoreFallbackError(error)) {
      console.warn("Firestore unavailable while fetching PDF settings, using fallback.");
    } else {
      console.error("Error fetching PDF settings from Firestore:", error);
    }
    return defaultSettings;
  }
}

export async function updatePdfSettings(data: Partial<PdfSettings>) {
  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc('pdf').set(data, { merge: true });
    return { success: true };
  } catch (error: any) {
    console.error("Error updating PDF settings:", error);
    return { success: false, error: error.message };
  }
}

export async function getInvoicePdfSettings(rawUrls = false): Promise<PdfSettings> {
  const { adminDb } = getFirebaseAdmin();
  const defaultSettings: PdfSettings = {
    logoUrl: "https://firebasestorage.googleapis.com/v0/b/pixiatech-client.firebasestorage.app/o/uploads%2Flogo.png?alt=media",
    logoWidth: 190,
    backgroundUrl: "https://firebasestorage.googleapis.com/v0/b/pixiatech-client.firebasestorage.app/o/uploads%2Fbackground.jpg?alt=media",
    companyName: "PIXIATECH",
    siret: "123 456 789 00010 100",
    capital: "100000€",
    address: "123 Rue de l'Exemple, 75001 Paris, France",
    phone: "+33 1 23 45 67 89",
    email: "contact@pixiatech.com",
    textColor: "#000000",
    titleColor: "#000000",
    headerColor: "#0a5499",
    quoteTitle: "Facture",
    quoteNumberPrefix: "FAC-",
    termsAndConditions: "Facture établie selon les conditions générales de vente PixiaTech.",
  };

  try {
    const docRef = adminDb.collection('settings').doc('pdf_invoice');
    const docSnap = await docRef.get();
    const settings = docSnap.exists ? { ...defaultSettings, ...docSnap.data() } : defaultSettings;

    if (rawUrls) {
      return settings;
    }

    const [logoDataUri, backgroundDataUri] = await Promise.all([
      urlToDataUri(settings.logoUrl),
      urlToDataUri(settings.backgroundUrl),
    ]);

    return { ...settings, logoUrl: logoDataUri, backgroundUrl: backgroundDataUri };
  } catch (error) {
    if (isFirestoreFallbackError(error)) {
      console.warn("Firestore unavailable while fetching invoice PDF settings, using fallback.");
    } else {
      console.error("Error fetching invoice PDF settings from Firestore:", error);
    }
    return defaultSettings;
  }
}

export async function updateInvoicePdfSettings(data: Partial<PdfSettings>) {
  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc('pdf_invoice').set(data, { merge: true });
    return { success: true };
  } catch (error: any) {
    console.error("Error updating invoice PDF settings:", error);
    return { success: false, error: error.message };
  }
}

export async function getNewInvoicePdfConfig(): Promise<import('@/lib/estimation-new/shared/invoicePdfSettings').InvoicePdfConfig> {
  const { DEFAULT_INVOICE_PDF_CONFIG } = await import('@/lib/estimation-new/shared/invoicePdfSettings');
  const { adminDb } = getFirebaseAdmin();
  try {
    const docSnap = await adminDb.collection('settings').doc('pdf_invoice').get();
    if (!docSnap.exists) return DEFAULT_INVOICE_PDF_CONFIG;
    const raw = docSnap.data() || {};
    return {
      ...DEFAULT_INVOICE_PDF_CONFIG,
      ...(raw.newInvoiceConfig && typeof raw.newInvoiceConfig === 'object' ? raw.newInvoiceConfig : {}),
    };
  } catch {
    return DEFAULT_INVOICE_PDF_CONFIG;
  }
}

export async function saveNewInvoicePdfConfig(
  config: import('@/lib/estimation-new/shared/invoicePdfSettings').InvoicePdfConfig
): Promise<{ success: boolean; error?: string }> {
  const { adminDb } = getFirebaseAdmin();
  try {
    await adminDb.collection('settings').doc('pdf_invoice').set(
      { newInvoiceConfig: config },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Erreur lors de la sauvegarde.' };
  }
}


async function sendQuoteEmail(recipientEmail: string, verificationToken: string, lang: Locale) {
  const safeBaseUrl = getBaseUrl();

  const verificationUrl = `${safeBaseUrl}/quote/verify?token=${verificationToken}`;
  const t = translations[lang] || translations.fr;

  const { transporter, fromHeader } = await getSmtpTransport();

  const emailHtml = buildVerificationEmailHtml(verificationUrl, lang);

  try {
    const result = await transporter.sendMail({
      from: fromHeader,
      to: recipientEmail,
      subject: t.email.subject,
      html: emailHtml,
    });
    console.log(`[Email] Sent successfully! MessageId: ${result.messageId}`);
  } catch (error) {
    console.error(`[Email] Error sending email to ${recipientEmail}:`, error);
    throw error;
  }
}

export async function testSmtpConnection(
  testEmail?: string,
  config?: SmtpSettings
): Promise<{ success: boolean; message: string; details?: Record<string, any> }> {
  try {
    const effectiveConfig = config && config.pass ? config : undefined;
    const { transporter, fromHeader, host, user, pass, port } = await getSmtpTransport(effectiveConfig);

    if (!host || !user || !pass) {
      return {
        success: false,
        message: 'Missing SMTP configuration.',
        details: {
          hostPresent: !!host,
          userPresent: !!user,
          passPresent: !!pass,
        },
      };
    }

    await transporter.verify();

    if (testEmail) {
      const info = await transporter.sendMail({
        from: fromHeader,
        to: testEmail,
        subject: 'Test SMTP PixiaTech - Connection Successful',
        text: 'This message confirms that the SMTP configuration is operational.',
      });
      return {
        success: true,
        message: `SMTP connection successful. Test email sent to ${testEmail}.`,
        details: { messageId: info.messageId },
      };
    }

    return {
      success: true,
      message: `SMTP connection successful (${host}:${port}).`,
    };
  } catch (error: any) {
    const code = error.code;
    const errno = error.errno;
    const responseCode = error.responseCode;
    let diagnosticMessage = 'Error during SMTP connection.';

    if (code === 'ECONNECTION' || errno === 'ECONNREFUSED' || error.message?.includes('ECONNREFUSED')) {
      diagnosticMessage = 'Port blocked or host not found (connection refused).';
    } else if (responseCode === 535 || error.message?.includes('Invalid login') || error.message?.includes('535')) {
      diagnosticMessage = 'Authentication refused: incorrect username or password.';
    } else if (error.message?.includes('self signed certificate') || error.message?.includes('certificate')) {
      diagnosticMessage = 'SSL/TLS certificate error. Try port 587 without SSL.';
    } else if (error.message?.includes('ETIMEDOUT') || error.message?.includes('ESOCKETTIMEDOUT')) {
      diagnosticMessage = 'Timeout: host or port blocked by firewall.';
    } else if (error.message?.includes('ENOTFOUND') || error.message?.includes('getaddrinfo')) {
      diagnosticMessage = 'Host not found: check SMTP_HOST.';
    }

    return {
      success: false,
      message: diagnosticMessage,
      details: { code, errno, responseCode, rawError: error.message },
    };
  }
}

async function getNextEstimationNumber(): Promise<string> {
  const { adminDb } = getFirebaseAdmin();
  const counterRef = adminDb.collection('counters').doc('quoteNumber');
  const result = await adminDb.runTransaction(async (transaction) => {
    const doc = await transaction.get(counterRef);
    const current = doc.data()?.current ?? 0;
    const next = current + 1;
    transaction.set(counterRef, { current: next }, { merge: true });
    return next;
  });
  return `EST-${String(result).padStart(8, '0')}`;
}

async function createQuoteDocument(
  userId: string,
  formData: FormValues,
  quoteDetails: QuoteDetails,
  emailVerification: boolean
): Promise<{ id: string; token: string; error?: string }> {
  const { adminDb, FieldValue } = getFirebaseAdmin();

  if (!userId) {
    throw new Error("User ID is required to create a quote request.");
  }

  const pdfSettings = await getPdfSettings(true); // Get raw URLs for DB
  const cleanedQuoteDetails = JSON.parse(JSON.stringify(quoteDetails));

  const documentData: any = {
    ...cleanedQuoteDetails,
    client: {
      companyName: formData.companyName,
      email: formData.email,
      phone: formData.phone,
      address: formData.address,
      notes: formData.notes || '',
      sitePhoto: cleanedQuoteDetails.sitePhoto || ''
    },
    userId: userId,
    createdAt: FieldValue.serverTimestamp(),
    isRead: false,
    status: 'pending',
    emailVerified: !emailVerification,
    pdfSettings: pdfSettings,
  };

  // Remove sitePhoto from root after placing it in client
  delete documentData.sitePhoto;

  let token = '';
  if (emailVerification) {
    token = require('crypto').randomBytes(32).toString('hex');
    const verificationToken = createHash('sha256').update(token).digest('hex');
    const expirationDate = new Date();
    expirationDate.setHours(expirationDate.getHours() + 24);
    documentData.verificationToken = verificationToken;
    documentData.verificationTokenExpires = Timestamp.fromDate(expirationDate);
  }

  if (quoteDetails.unconfiguredCityQuery) {
    documentData.unconfiguredCityQuery = quoteDetails.unconfiguredCityQuery;
  } else {
    delete documentData.unconfiguredCityQuery;
  }

  if (quoteDetails.selectedCityId) {
    documentData.selectedCityId = quoteDetails.selectedCityId;
  } else {
    delete documentData.selectedCityId;
  }

  try {
    documentData.number = await getNextEstimationNumber();
    const docRef = await adminDb.collection('quotes').add(documentData);

    // Phase 3: Increment stats on create
    const amount = documentData.totalClient || documentData.totalQuote || 0;
    try {
      await updateStatsOnCreate('pending', amount);
    } catch (statsError) {
      console.error("Error updating stats on create:", statsError);
    }

      // Create notifications for admins, sales reps, and suppliers
    try {
      const usersSnapshot = await adminDb.collection('users')
        .where('role', 'in', ['admin', 'commercial', 'fournisseur'])
        .where('status', '==', 'approved')
        .get();

      const notificationsBatch: any[] = [];
      usersSnapshot.forEach((userDoc: any) => {
        const userData = userDoc.data();
        if (userData.uid !== userId) { // Don't notify the user who created the quote
          notificationsBatch.push({
            userId: userData.uid,
            type: 'estimation',
            title: 'Nouvelle demande client',
            description: `Nouvelle estimation de ${formData.companyName || 'Client'}`,
            href: `/admin/quotes/${docRef.id}`,
            read: false,
            createdAt: FieldValue.serverTimestamp()
          });
        }
      });

      // Batch create notifications
      if (notificationsBatch.length > 0) {
        const batch = adminDb.batch();
        notificationsBatch.forEach(notifData => {
          const notifRef = adminDb.collection('notifications').doc();
          batch.set(notifRef, notifData);
        });
        await batch.commit();
      }
    } catch (notifError) {
      console.error("Error creating notifications:", notifError);
      // Don't fail the quote creation if notifications fail
    }


    return { id: docRef.id, token };
  } catch (error: any) {
    console.error("Error creating quote document:", error);
    return { id: '', token: '', error: error.message };
  }
}

export async function createQuoteRequest(userId: string, formData: FormValues, quoteDetails: QuoteDetails, skipVerification: boolean = false): Promise<{ id: string | null; success: boolean, requiresVerification: boolean, error?: string }> {
  if (!userId) {
    return { id: null, success: false, requiresVerification: true, error: 'Invalid user session. Please refresh the page.' };
  }

  const generalSettings = await getSettings();
  const emailVerificationEnabled = skipVerification ? false : (generalSettings.isEmailVerificationEnabled ?? true);

  const { id, token, error: createError } = await createQuoteDocument(userId, formData, quoteDetails, emailVerificationEnabled);

  if (createError) {
    return { id: null, success: false, requiresVerification: emailVerificationEnabled, error: createError };
  }

  if (id) {
    if (emailVerificationEnabled) {
      try {
        await sendQuoteEmail(formData.email, token, quoteDetails.lang || 'en');
      } catch (e) {
        console.error("Critical email error:", e);
        // We can either return an error here or let the user see the success message
        // For debugging, return the error
        return { id, success: false, requiresVerification: true, error: "Error sending confirmation email. Please verify the SMTP configuration." };
      }
    }
    return { id, success: true, requiresVerification: emailVerificationEnabled };
  }

  return { id: null, success: false, requiresVerification: emailVerificationEnabled, error: "An error occurred while creating the estimate." };
}

export async function getProductBlockedPeriodsAction(
  productId: string,
  quantityRequested: number,
  excludeQuoteId?: string
): Promise<{ from: string; to: string }[]> {
  try {
    const { getProductBlockedPeriods } = await import('@/lib/stockService');
    return await getProductBlockedPeriods(productId, quantityRequested, excludeQuoteId);
  } catch (error) {
    console.error('[quote-actions] getProductBlockedPeriodsAction error:', error);
    return [];
  }
}

export async function getProductRentalAvailabilityAction(
  productId: string,
  fromISO: string,
  toISO: string,
  quantityRequested: number,
  excludeQuoteId?: string
): Promise<{ available: boolean; total: number; reserved: number; remaining: number; nextAvailableDate: string | null }> {
  try {
    const { getProductRentalAvailability } = await import('@/lib/stockService');
    const result = await getProductRentalAvailability(
      productId,
      new Date(fromISO),
      new Date(toISO),
      quantityRequested,
      excludeQuoteId
    );
    return {
      ...result,
      nextAvailableDate: result.nextAvailableDate ? result.nextAvailableDate.toISOString() : null
    };
  } catch (error) {
    console.error('[quote-actions] getProductRentalAvailabilityAction error:', error);
    return { available: false, total: 0, reserved: 0, remaining: 0, nextAvailableDate: null };
  }
}

export async function getProductsRentalAvailabilityAction(
  productIds: string[],
  fromISO: string,
  toISO: string,
  neededTilesMap: Record<string, number>,
  excludeQuoteId?: string
): Promise<Record<string, { available: boolean; total: number; reserved: number; remaining: number; nextAvailableDate: string | null }>> {
  try {
    const { getProductsRentalAvailability } = await import('@/lib/stockService');
    const results = await getProductsRentalAvailability(
      productIds,
      new Date(fromISO),
      new Date(toISO),
      neededTilesMap,
      excludeQuoteId
    );

    // Convert Dates to ISO strings
    const serializedResults: Record<string, any> = {};
    for (const [key, val] of Object.entries(results)) {
      serializedResults[key] = {
        ...val,
        nextAvailableDate: val.nextAvailableDate ? val.nextAvailableDate.toISOString() : null
      };
    }
    return serializedResults;
  } catch (error) {
    console.error('[quote-actions] getProductsRentalAvailabilityAction error:', error);
    return {};
  }
}
export async function getBlockedPeriods(): Promise<{ from: string; to: string }[]> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return [];

  try {
    const snap = await adminDb.collection('quotes')
      .where('status', 'in', ['processed', 'rented'])
      .get();

    const periods: { from: string; to: string }[] = [];

    snap.forEach(doc => {
      const data = doc.data();
      if (data.rentalPeriod) {
        let fromStr = '';
        let toStr = '';
        if (data.rentalPeriod.from) {
          const fromDate = data.rentalPeriod.from.toDate ? data.rentalPeriod.from.toDate() : new Date(data.rentalPeriod.from);
          fromStr = fromDate.toISOString().split('T')[0];
        }
        if (data.rentalPeriod.to) {
          const toDate = data.rentalPeriod.to.toDate ? data.rentalPeriod.to.toDate() : new Date(data.rentalPeriod.to);
          toStr = toDate.toISOString().split('T')[0];
        }
        if (fromStr && toStr) {
          periods.push({ from: fromStr, to: toStr });
        }
      } else if (data.products) {
        data.products.forEach((p: any) => {
          if (p.rentalPeriod) {
            let fromStr = '';
            let toStr = '';
            if (p.rentalPeriod.from) {
              const fromDate = p.rentalPeriod.from.toDate ? p.rentalPeriod.from.toDate() : new Date(p.rentalPeriod.from);
              fromStr = fromDate.toISOString().split('T')[0];
            }
            if (p.rentalPeriod.to) {
              const toDate = p.rentalPeriod.to.toDate ? p.rentalPeriod.to.toDate() : new Date(p.rentalPeriod.to);
              toStr = toDate.toISOString().split('T')[0];
            }
            if (fromStr && toStr) {
              periods.push({ from: fromStr, to: toStr });
            }
          }
        });
      }
    });

    return periods;
  } catch (error) {
    if (isFirestoreFallbackError(error)) {
      console.warn("Firestore unavailable while fetching blocked periods, using fallback.");
    } else {
      console.error("Error fetching blocked periods:", error);
    }
    return [];
  }
}

export async function createQuoteWithContract(
  userId: string,
  clientDetails: {
    company: string;
    representative: string;
    address: string;
    postcode: string;
    city: string;
    email: string;
    phone: string;
    notes?: string;
    sitePhoto?: string;
  },
  quoteDetails: {
    products: any[];
    transactionType: 'sale' | 'rental';
    includeInstallation: boolean;
    installationCost: number;
    techniciansRequired: number;
    includeDelivery: boolean;
    deliveryCost: number;
    totalQuote: number;
    width: number;
    height: number;
    productName: string;
    lang: 'fr' | 'en' | 'zh-CN';
    rentalPeriod?: { from: string; to: string };
    rentalStartTime?: string;
    rentalEndTime?: string;
    configuratorType?: 'guided' | 'manual' | 'lumi';
    priceSnapshot?: PriceSnapshot;
    selectedCityId?: string | null;
    isDeliveryCostFinal?: boolean;
    unconfiguredCityQuery?: string;
  },
  signatureDataUrl: string
): Promise<{ success: boolean; id?: string; otpCode?: string; error?: string }> {
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) {
    return { success: false, error: 'Database service unavailable' };
  }

  try {
    const globalSettings = await getSettings();
    const evSettings = globalSettings?.emailVerification;
    const isEmailVerificationEnabled = globalSettings?.isEmailVerificationEnabled ?? true;
    const validityMinutes = evSettings?.validityMinutes || 10;

    const otpCode = randomInt(100000, 1000000).toString();
    const expirationDate = new Date();
    expirationDate.setMinutes(expirationDate.getMinutes() + validityMinutes);

    const pdfSettings = await getPdfSettings(true);

    const safeSitePhoto =
      typeof clientDetails.sitePhoto === 'string' && !clientDetails.sitePhoto.startsWith('blob:')
        ? clientDetails.sitePhoto
        : '';
    const cleanedProducts = Array.isArray(quoteDetails.products)
      ? quoteDetails.products.map((p: any) => {
          if (!p || typeof p !== 'object') return p;
          const ip = typeof p.installationPhoto === 'string' ? p.installationPhoto : '';
          return {
            ...p,
            installationPhoto: ip.startsWith('blob:') ? safeSitePhoto : ip || safeSitePhoto,
          };
        })
      : quoteDetails.products;

    const docData: any = {
      ...quoteDetails,
      products: cleanedProducts,
      sitePhoto: safeSitePhoto,
      client: {
        companyName: clientDetails.company,
        representative: clientDetails.representative,
        address: `${clientDetails.address}, ${clientDetails.postcode} ${clientDetails.city}`,
        email: clientDetails.email,
        phone: clientDetails.phone,
        notes: clientDetails.notes || '',
        sitePhoto: safeSitePhoto,
      },
      userId,
      createdAt: FieldValue.serverTimestamp(),
      isRead: false,
      status: 'pending',
      emailVerified: !isEmailVerificationEnabled,
      resendCount: 0,
      signatureDataUrl,
      signedAt: FieldValue.serverTimestamp(),
      pdfSettings,
    };

    if (isEmailVerificationEnabled) {
      docData.otpCode = otpCode;
      docData.previousOtpCodes = [otpCode];
      docData.otpExpires = Timestamp.fromDate(expirationDate);
    }

    docData.number = await getNextEstimationNumber();
    const createdTimestamp = Timestamp.fromDate(new Date());
    const channelLabel =
      (quoteDetails as any).configuratorType === 'lumi'
        ? 'Robot (PixiaBot)'
        : (quoteDetails as any).configuratorType === 'guided'
        ? 'Parcours (Configurateur guidé)'
        : 'Pixiatech (Configurateur)';
    docData.history = [
      {
        userId: userId || 'client',
        userName: clientDetails.representative || clientDetails.company || 'Client',
        userPhotoUrl: '',
        action: 'Création de la demande',
        details: `Demande créée via ${channelLabel} — Montant : ${(quoteDetails.totalQuote || 0).toFixed(2)} €`,
        timestamp: createdTimestamp,
      },
    ];
    const docRef = await adminDb.collection('quotes').add(docData);

    // Enregistrement dans la piste d'audit centralisée
    try {
      const auditPayload = buildAuditEventPayload(
        {
          documentId: docRef.id,
          documentType: 'estimation',
          documentLabel: `${docData.number} — ${clientDetails.company}`,
          actionType: 'create',
          actionLabel: 'Création de l’estimation',
          previousStatus: null,
          newStatus: 'pending',
          userId: userId || 'client',
          userName: clientDetails.representative || clientDetails.company || 'Client',
          userRole: 'client',
          details: `Créée via ${channelLabel} (${quoteDetails.width}m x ${quoteDetails.height}m - ${quoteDetails.productName})`,
          changes: [
            { field: 'status', label: 'Statut', oldValue: null, newValue: 'pending' },
            { field: 'totalQuote', label: 'Montant estimé', oldValue: null, newValue: quoteDetails.totalQuote },
            { field: 'configuratorType', label: 'Canal', oldValue: null, newValue: (quoteDetails as any).configuratorType || 'manual' },
          ],
          module: 'estimations',
        },
        Timestamp
      );
      await adminDb.collection('audit_events').add(auditPayload);
    } catch (auditErr) {
      console.error('Error recording creation audit event:', auditErr);
    }

    // Increment stats on create
    try {
      await updateStatsOnCreate('pending', quoteDetails.totalQuote);
    } catch (statsError) {
      console.error("Error updating stats on create:", statsError);
    }

    if (isEmailVerificationEnabled) {
      // Prepare SMTP and send OTP email
      const safeBaseUrl = getBaseUrl();

      const verificationUrl = `${safeBaseUrl}/verification-securite?otp=${otpCode}&id=${docRef.id}`;

      try {
        await sendSignatureOtpEmail(
          clientDetails.email,
          otpCode,
          quoteDetails.lang || 'en',
          clientDetails.company,
          clientDetails.representative,
          quoteDetails.totalQuote,
          `${quoteDetails.width}m x ${quoteDetails.height}m - ${quoteDetails.productName}`,
          verificationUrl,
          evSettings
        );
      } catch (emailErr: any) {
        console.error("sendSignatureOtpEmail failed:", emailErr.message);
        throw emailErr;
      }
    }

    return { success: true, id: docRef.id, otpCode: isEmailVerificationEnabled ? otpCode : '' };
  } catch (error: any) {
    console.error("Error in createQuoteWithContract:", error.message);
    return { success: false, error: error.message || 'Failed to create contract quote' };
  }
}

async function sendSignatureOtpEmail(
  recipientEmail: string,
  otpCode: string,
  lang: 'fr' | 'en' | 'zh-CN',
  companyName: string,
  representative: string,
  totalAmount: number,
  details: string,
  verificationUrl: string,
  emailSettings?: {
    companyName?: string;
    companySlogan?: string;
    documentLabel?: string;
    validityMinutes?: number;
    messageStyle?: string;
    previewTheme?: string;
  }
) {
  const { transporter, fromHeader, user, isCustom } = await getSmtpTransport();

  const emailHtml = buildSecureEmailHtml({
    code: otpCode,
    companyName: emailSettings?.companyName || 'PIXIATECH',
    companySlogan: emailSettings?.companySlogan || 'TECHNOLOGY PRO',
    documentLabel: emailSettings?.documentLabel || 'estimation du projet',
    validityMinutes: emailSettings?.validityMinutes || 10,
    messageStyle: (emailSettings?.messageStyle as MessageStyle) || 'collaborative_trust',
    theme: (emailSettings?.previewTheme as PreviewTheme) || 'light_premium',
    lang,
  });

  const displayName = emailSettings?.companyName || 'PixiaTech';
  const finalFrom = isCustom ? fromHeader : `"${displayName}" <${user || process.env.SMTP_USER}>`;

  try {
    await transporter.sendMail({
      from: finalFrom,
      to: recipientEmail,
      subject: lang === 'fr' ? `🛡️ Authentification ${displayName}` : `🛡️ ${displayName} Authentication`,
      html: emailHtml,
    });
  } catch (error) {
    console.error(`[Email] Error sending OTP email to ${recipientEmail}:`, error);
    throw error; // Re-throw so callers can handle the failure
  }
}

export async function verifyQuoteOtp(quoteId: string, otpCode: string): Promise<{ success: boolean; error?: string }> {
  const { adminDb } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    const docRef = adminDb.collection('quotes').doc(quoteId);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return { success: false, error: 'Estimate not found.' };
    }

    const quoteData = docSnap.data();
    if (!quoteData) {
      return { success: false, error: 'Invalid estimate.' };
    }

    const cleanInput = String(otpCode || '').replace(/\D/g, '').trim();

    // Check against current code, previously resent codes, and admin master code from settings
    const settings = await getSettings();
    const adminMasterCode = settings?.emailVerification?.code ? String(settings.emailVerification.code).replace(/\D/g, '').trim() : '';

    const validCodes: string[] = [
      quoteData.otpCode ? String(quoteData.otpCode).replace(/\D/g, '').trim() : '',
      ...(Array.isArray(quoteData.previousOtpCodes)
        ? quoteData.previousOtpCodes.map((c: any) => String(c).replace(/\D/g, '').trim())
        : []),
      adminMasterCode,
    ].filter(Boolean);

    if (!cleanInput || !validCodes.includes(cleanInput)) {
      return { success: false, error: 'Automatic validation failed. Enter the code received by email.' };
    }

    const expiresTimestamp = quoteData.otpExpires;
    if (expiresTimestamp) {
      const expDate = typeof expiresTimestamp.toDate === 'function'
        ? expiresTimestamp.toDate()
        : (expiresTimestamp instanceof Date ? expiresTimestamp : new Date(expiresTimestamp));
      if (expDate instanceof Date && !isNaN(expDate.getTime()) && new Date() > expDate) {
        return { success: false, error: 'The verification code has expired.' };
      }
    }

    if (!quoteData.emailVerified) {
      await docRef.update({ emailVerified: true });
    }

    // S1-5: Issue capability cookie so the client can call updateQuotePdfUrl
    // and updateQuoteContractUrl for this quote.
    try {
      await issueCapabilityCookie(quoteId);
    } catch (cookieErr) {
      console.warn("Could not issue capability cookie:", cookieErr);
    }

    return { success: true };
  } catch (error: any) {
    console.error("Error in verifyQuoteOtp:", error);
    return { success: false, error: error?.message || 'Error during verification.' };
  }
}

export async function sendVerificationOtp(params: {
  email: string;
  company: string;
  representative: string;
  lang: 'fr' | 'en' | 'zh-CN';
  totalQuote: number;
  productDetails: string;
}): Promise<{ success: boolean; pendingId?: string; otpCode?: string; error?: string }> {
  const { adminDb, FieldValue, Timestamp } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    // Read email verification settings from Firestore
    const settings = await getSettings();
    const evSettings = settings?.emailVerification;
    const validityMinutes = evSettings?.validityMinutes || 10;

    const otpCode = randomInt(100000, 1000000).toString();
    const expirationDate = new Date();
    expirationDate.setMinutes(expirationDate.getMinutes() + validityMinutes);

    const docRef = await adminDb.collection('pendingVerifications').add({
      email: params.email,
      company: params.company,
      representative: params.representative,
      lang: params.lang,
      totalQuote: params.totalQuote,
      productDetails: params.productDetails,
      otpCode,
      otpExpires: Timestamp.fromDate(expirationDate),
      verified: false,
      createdAt: FieldValue.serverTimestamp(),
    });

    const safeBaseUrl = getBaseUrl();

    const verificationUrl = `${safeBaseUrl}/verification-securite?otp=${otpCode}&id=${docRef.id}`;

    try {
      await sendSignatureOtpEmail(
        params.email,
        otpCode,
        params.lang,
        params.company,
        params.representative,
        params.totalQuote,
        params.productDetails,
        verificationUrl,
        evSettings
      );
    } catch (emailErr: any) {
      console.error("sendSignatureOtpEmail failed:", emailErr.message);
      throw emailErr;
    }

    return { success: true, pendingId: docRef.id, otpCode };
  } catch (error: any) {
    console.error("Error in sendVerificationOtp:", error.message);
    return { success: false, error: error.message || 'Failed to send verification code' };
  }
}

export async function verifyPendingOtp(
  pendingId: string,
  otpCode: string
): Promise<{ success: boolean; error?: string }> {
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    const docRef = adminDb.collection('pendingVerifications').doc(pendingId);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return { success: false, error: 'Session de vérification introuvable.' };
    }

    const data = docSnap.data();
    if (!data) {
      return { success: false, error: 'Session invalide.' };
    }

    if (data.verified) {
      return { success: true };
    }

    const cleanInput = String(otpCode || '').replace(/\D/g, '').trim();
    const settings = await getSettings();
    const adminMasterCode = settings?.emailVerification?.code ? String(settings.emailVerification.code).replace(/\D/g, '').trim() : '';

    const validCodes: string[] = [
      data.otpCode ? String(data.otpCode).replace(/\D/g, '').trim() : '',
      ...(Array.isArray(data.previousOtpCodes)
        ? data.previousOtpCodes.map((c: any) => String(c).replace(/\D/g, '').trim())
        : []),
      adminMasterCode,
    ].filter(Boolean);

    if (!cleanInput || !validCodes.includes(cleanInput)) {
      return { success: false, error: 'Code incorrect. Vérifiez votre email.' };
    }

    const expiresTimestamp = data.otpExpires;
    if (expiresTimestamp && new Date() > expiresTimestamp.toDate()) {
      return { success: false, error: 'Le code de vérification a expiré.' };
    }

    await docRef.update({
      verified: true,
      verifiedAt: FieldValue.serverTimestamp(),
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error in verifyPendingOtp:", error);
    return { success: false, error: 'Erreur lors de la vérification.' };
  }
}

export async function createEstimationFromPending(
  pendingId: string,
  userId: string,
  clientDetails: {
    company: string;
    representative: string;
    address: string;
    postcode: string;
    city: string;
    email: string;
    phone: string;
    notes?: string;
    sitePhoto?: string;
  },
  quoteDetails: {
    products: any[];
    transactionType: 'sale' | 'rental';
    includeInstallation: boolean;
    installationCost: number;
    techniciansRequired: number;
    includeDelivery: boolean;
    deliveryCost: number;
    totalQuote: number;
    width: number;
    height: number;
    productName: string;
    lang: 'fr' | 'en' | 'zh-CN';
    rentalPeriod?: { from: string; to: string };
    rentalStartTime?: string;
    rentalEndTime?: string;
  },
  signatureDataUrl: string
): Promise<{ success: boolean; id?: string; error?: string }> {
  const { adminDb, FieldValue } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    const pendingRef = adminDb.collection('pendingVerifications').doc(pendingId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return { success: false, error: 'Session de vérification introuvable.' };
    }

    const pendingData = pendingSnap.data();
    if (!pendingData?.verified) {
      return { success: false, error: 'Email non vérifié.' };
    }

    const pdfSettings = await getPdfSettings(true);

    const safeSitePhoto2 =
      typeof clientDetails.sitePhoto === 'string' && !clientDetails.sitePhoto.startsWith('blob:')
        ? clientDetails.sitePhoto
        : '';
    const cleanedProducts2 = Array.isArray(quoteDetails.products)
      ? quoteDetails.products.map((p: any) => {
          if (!p || typeof p !== 'object') return p;
          const ip = typeof p.installationPhoto === 'string' ? p.installationPhoto : '';
          return {
            ...p,
            installationPhoto: ip.startsWith('blob:') ? safeSitePhoto2 : ip || safeSitePhoto2,
          };
        })
      : quoteDetails.products;

    const docData: any = {
      ...quoteDetails,
      products: cleanedProducts2,
      sitePhoto: safeSitePhoto2,
      client: {
        companyName: clientDetails.company,
        representative: clientDetails.representative,
        address: `${clientDetails.address}, ${clientDetails.postcode} ${clientDetails.city}`,
        email: clientDetails.email,
        phone: clientDetails.phone,
        notes: clientDetails.notes || '',
        sitePhoto: safeSitePhoto2,
      },
      userId,
      createdAt: FieldValue.serverTimestamp(),
      isRead: false,
      status: 'pending',
      emailVerified: true,
      signatureDataUrl,
      signedAt: FieldValue.serverTimestamp(),
      pdfSettings,
    };

    docData.number = await getNextEstimationNumber();
    const createdTimestamp = Timestamp.fromDate(new Date());
    const channelLabel =
      (quoteDetails as any).configuratorType === 'lumi'
        ? 'Robot (PixiaBot)'
        : (quoteDetails as any).configuratorType === 'guided'
        ? 'Parcours (Configurateur guidé)'
        : 'Pixiatech (Configurateur)';
    docData.history = [
      {
        userId: userId || 'client',
        userName: clientDetails.representative || clientDetails.company || 'Client',
        userPhotoUrl: '',
        action: 'Création de la demande',
        details: `Demande créée via ${channelLabel} — Montant : ${(quoteDetails.totalQuote || 0).toFixed(2)} €`,
        timestamp: createdTimestamp,
      },
    ];
    const docRef = await adminDb.collection('quotes').add(docData);

    // Enregistrement dans la piste d'audit centralisée
    try {
      const auditPayload = buildAuditEventPayload(
        {
          documentId: docRef.id,
          documentType: 'estimation',
          documentLabel: `${docData.number} — ${clientDetails.company}`,
          actionType: 'create',
          actionLabel: 'Création de l’estimation',
          previousStatus: null,
          newStatus: 'pending',
          userId: userId || 'client',
          userName: clientDetails.representative || clientDetails.company || 'Client',
          userRole: 'client',
          details: `Créée via ${channelLabel} (${quoteDetails.width}m x ${quoteDetails.height}m - ${quoteDetails.productName})`,
          changes: [
            { field: 'status', label: 'Statut', oldValue: null, newValue: 'pending' },
            { field: 'totalQuote', label: 'Montant estimé', oldValue: null, newValue: quoteDetails.totalQuote },
            { field: 'configuratorType', label: 'Canal', oldValue: null, newValue: (quoteDetails as any).configuratorType || 'manual' },
          ],
          module: 'estimations',
        },
        Timestamp
      );
      await adminDb.collection('audit_events').add(auditPayload);
    } catch (auditErr) {
      console.error('Error recording creation audit event:', auditErr);
    }

    try {
      await updateStatsOnCreate('pending', quoteDetails.totalQuote);
    } catch (statsError) {
      console.error("Error updating stats on create:", statsError);
    }

    await pendingRef.delete();

    return { success: true, id: docRef.id };
  } catch (error: any) {
    console.error("Error in createEstimationFromPending:", error.message);
    return { success: false, error: error.message || 'Failed to create estimation' };
  }
}

export async function resendVerificationOtp(pendingId: string): Promise<{ success: boolean; otpCode?: string; error?: string }> {
  const { adminDb, Timestamp } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    // Read email verification settings from Firestore
    const settings = await getSettings();
    const evSettings = settings?.emailVerification;
    const validityMinutes = evSettings?.validityMinutes || 10;

    const docRef = adminDb.collection('pendingVerifications').doc(pendingId);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return { success: false, error: 'Session introuvable.' };
    }

    const data = docSnap.data();
    if (!data) {
      return { success: false, error: 'Session invalide.' };
    }

    const otpCode = randomInt(100000, 1000000).toString();
    const expirationDate = new Date();
    expirationDate.setMinutes(expirationDate.getMinutes() + validityMinutes);

    await docRef.update({
      otpCode,
      otpExpires: Timestamp.fromDate(expirationDate),
      verified: false,
    });

    const safeBaseUrl = getBaseUrl();

    const verificationUrl = `${safeBaseUrl}/verification-securite?otp=${otpCode}&id=${pendingId}`;

    await sendSignatureOtpEmail(
      data.email,
      otpCode,
      data.lang || 'fr',
      data.company || '',
      data.representative || '',
      data.totalQuote || 0,
      data.productDetails || '',
      verificationUrl,
      evSettings
    );

    return { success: true, otpCode };
  } catch (error: any) {
    console.error("Error in resendVerificationOtp:", error);
    return { success: false, error: error.message || 'Échec du renvoi du code' };
  }
}

export async function resendQuoteOtp(quoteId: string): Promise<{ success: boolean; error?: string }> {
  const { adminDb, Timestamp } = getFirebaseAdmin();
  if (!adminDb) return { success: false, error: 'Database service unavailable' };

  try {
    const settings = await getSettings();
    const evSettings = settings?.emailVerification;
    const validityMinutes = evSettings?.validityMinutes || 10;

    const docRef = adminDb.collection('quotes').doc(quoteId);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return { success: false, error: 'Estimate not found.' };
    }

    const quoteData = docSnap.data();
    if (!quoteData) {
      return { success: false, error: 'Invalid estimate.' };
    }

    const currentResendCount = quoteData.resendCount || 0;
    if (currentResendCount >= 3) {
      return { success: false, error: 'Maximum resend attempts reached.' };
    }

    const otpCode = randomInt(100000, 1000000).toString();
    const expirationDate = new Date();
    expirationDate.setMinutes(expirationDate.getMinutes() + validityMinutes);

    const existingCodes = Array.isArray(quoteData.previousOtpCodes)
      ? quoteData.previousOtpCodes
      : [quoteData.otpCode].filter(Boolean);

    await docRef.update({
      otpCode,
      previousOtpCodes: [...existingCodes, otpCode],
      otpExpires: Timestamp.fromDate(expirationDate),
      emailVerified: false,
      resendCount: currentResendCount + 1,
    });

    const clientEmail = quoteData.client?.email || quoteData.email;
    const clientCompany = quoteData.client?.companyName || quoteData.company || '';
    const clientRepresentative = quoteData.client?.representative || quoteData.representative || '';
    const totalAmount = quoteData.totalQuote || 0;
    const lang = quoteData.lang || 'en';
    const width = quoteData.width || 0;
    const height = quoteData.height || 0;
    const productName = quoteData.productName || '';

    const safeBaseUrl = getBaseUrl();

    const verificationUrl = `${safeBaseUrl}/verification-securite?otp=${otpCode}&id=${quoteId}`;

    await sendSignatureOtpEmail(
      clientEmail,
      otpCode,
      lang,
      clientCompany,
      clientRepresentative,
      totalAmount,
      `${width}m x ${height}m - ${productName}`,
      verificationUrl,
      evSettings
    );

    return { success: true };
  } catch (error: any) {
    console.error("Error in resendQuoteOtp:", error);
    return { success: false, error: error.message || 'Failed to resend OTP' };
  }
}

export async function estimateLedAudienceAction(
  input: LedAudienceInput
): Promise<LedAudienceEstimate> {
  return computeRecommendedLedAudience(input);
}


