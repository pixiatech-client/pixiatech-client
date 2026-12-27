import { NextRequest, NextResponse } from 'next/server';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { getClientSessionCustomerId } from '@/lib/client-session';
import { getSmtpTransport } from '@/lib/smtpService';
import { getProfessionalInfo } from '@/lib/professional-info';
import {
  SALE_BILLABLE_STATUSES,
  RENTAL_BILLABLE_STATUSES,
  ESTIMATION_NEW_BILLABLE_STATUSES,
  invoiceDocId,
  allocateInvoiceNumber,
  getCompanySnapshot,
  buildInvoiceItems,
  computeInvoiceAmounts,
  type InvoiceDoc,
  type InvoiceItem,
} from '@/lib/invoices';
import { ESTIMATION_NEW_ORDERS_COLLECTION } from '@/lib/estimation-new/transitaire-service';
import { generateInvoicePdf, type InvoicePdfBuyer } from '@/lib/server-invoice-pdf';

function buildInvoiceEmailHtml(invoiceNumber: string, customerName: string, totalTtc: number): string {
  const formatted = `${totalTtc.toFixed(2).replace('.', ',')} €`;
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center" style="padding:40px 20px;">
      <table width="480" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;box-shadow:0 2px 12px rgba(0,0,0,0.08);">
        <tr><td style="padding:32px 32px 0;">
          <h1 style="font-size:20px;font-weight:800;color:#111827;margin:0 0 8px;">Votre facture ${invoiceNumber}</h1>
          <p style="font-size:14px;color:#6b7280;margin:0 0 16px;line-height:1.5;">
            Bonjour ${customerName || ''},<br/>
            Merci pour votre commande. Votre facture ${invoiceNumber} d'un montant de <strong>${formatted}</strong> est disponible en pièce jointe.
          </p>
        </td></tr>
        <tr><td style="padding:0 32px 32px;border-top:1px solid #f0f0f0;">
          <p style="font-size:12px;color:#9ca3af;margin:16px 0 0;line-height:1.4;">
            Vous pouvez également retrouver cette facture dans votre espace client, rubrique « Mes factures ».
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function orderAsAny(order: Record<string, unknown>) {
  return order as any;
}

export async function POST(req: NextRequest) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const orderId = body?.orderId;
    const orderType = body?.orderType;

    if (typeof orderId !== 'string' || !orderId) {
      return NextResponse.json({ error: 'orderId requis' }, { status: 400 });
    }
    if (orderType !== 'sale' && orderType !== 'rental' && orderType !== 'estimation_new') {
      return NextResponse.json(
        { error: 'orderType invalide (attendu sale, rental ou estimation_new)' },
        { status: 400 }
      );
    }

    const { adminDb } = getFirebaseAdmin();

    const orderColl =
      orderType === 'estimation_new'
        ? ESTIMATION_NEW_ORDERS_COLLECTION
        : orderType === 'sale'
          ? 'sale_orders'
          : 'rental_orders';
    const orderRef = adminDb.collection(orderColl).doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return NextResponse.json({ error: 'Commande introuvable' }, { status: 404 });
    }
    const order = orderSnap.data() as Record<string, unknown>;
    const o = orderAsAny(order);

    if (!o.customerId || o.customerId !== customerId) {
      return NextResponse.json({ error: 'Commande non accessible' }, { status: 403 });
    }

    const billableStatuses =
      orderType === 'estimation_new'
        ? ESTIMATION_NEW_BILLABLE_STATUSES
        : orderType === 'sale'
          ? SALE_BILLABLE_STATUSES
          : RENTAL_BILLABLE_STATUSES;
    if (!billableStatuses.includes(o.status)) {
      return NextResponse.json(
        { error: `La commande (statut « ${o.status || 'inconnu'} ») n'est pas facturable` },
        { status: 400 }
      );
    }
    if (orderType === 'estimation_new' && !o.paymentConfirmed && o.paymentStatus !== 'paye') {
      return NextResponse.json(
        { error: 'Le paiement doit être validé avant d’émettre la facture.' },
        { status: 400 }
      );
    }

    const invoiceRef = adminDb.collection('invoices').doc(invoiceDocId(orderType, orderId));
    const existingSnap = await invoiceRef.get();
    if (existingSnap.exists) {
      return NextResponse.json({ error: 'Une facture existe déjà pour cette commande' }, { status: 409 });
    }

    const profInfo = await getProfessionalInfo(customerId);
    const buyerCompany =
      orderType === 'estimation_new'
        ? String(o.client?.company || '')
        : orderType === 'sale'
          ? String(o.customerCompany || '')
          : String(o.renterCompany || '');

    const isB2B = !!profInfo || !!buyerCompany;
    const vatValidated = !!(profInfo?.vatValidated && profInfo?.vatNumber);
    const vatNumber = profInfo?.vatNumber || '';

    // Taux de TVA admin (pourcentage entier, ex: 19 → décimal 0.19). Fallback 0.19 si absent.
    // L'autoliquidation (0%) reste gérée dans computeInvoiceAmounts (vatValidated + vatNumber).
    const settingsSnap = await adminDb.collection('settings').doc('main').get();
    const settingsData = settingsSnap.exists ? (settingsSnap.data() || {}) : {};
    const adminTaxRate =
      typeof settingsData?.estimationFlow?.taxRate === 'number' && settingsData.estimationFlow.taxRate >= 0
        ? settingsData.estimationFlow.taxRate
        : 19;

    const items: InvoiceItem[] = buildInvoiceItems(order);
    const amounts = computeInvoiceAmounts(order, { vatValidated, vatNumber, vatRate: adminTaxRate / 100 });
    const company = await getCompanySnapshot(adminDb);

    const customerName = String(
      o.customerName || o.renterRepresentative || o.client?.name || profInfo?.companyName || ''
    );
    const customerEmail = String(
      o.customerEmail || o.renterEmail || o.client?.email || profInfo?.companyEmail || ''
    );

    const buyer: InvoicePdfBuyer = {
      name: customerName,
      company: buyerCompany || profInfo?.companyName || undefined,
      address: String(
        orderType === 'estimation_new'
          ? o.client?.billingAddress || o.client?.shippingAddress || ''
          : orderType === 'sale'
            ? o.customerAddress || ''
            : o.renterAddress || ''
      ) || profInfo?.address || undefined,
      city:
        String(orderType === 'sale' ? o.customerCity || '' : o.renterCity || '') ||
        profInfo?.city ||
        undefined,
      postcode:
        String(orderType === 'sale' ? o.customerPostcode || '' : o.renterPostcode || '') ||
        profInfo?.postcode ||
        undefined,
      country: String(orderType === 'sale' ? o.customerCountry || '' : o.renterCountry || '') || profInfo?.country || undefined,
      siren: String(o.customerSiren || (profInfo?.siret ? profInfo.siret.slice(0, 9) : '')) || undefined,
      vatNumber: String(o.customerVatNumber || profInfo?.vatNumber || '') || undefined,
      email: customerEmail || undefined,
    };

    const { invoiceNumber } = await allocateInvoiceNumber(adminDb);

    const orderDate = String(o.createdAt || new Date().toISOString());
    const generatedAt = new Date().toISOString();

    const pdfContent = generateInvoicePdf({
      invoiceNumber,
      orderType: orderType === 'rental' ? 'rental' : 'sale',
      orderDate,
      company,
      buyer,
      isB2B,
      vatValidated,
      rentalStartDate: o.rentalStartDate || undefined,
      rentalEndDate: o.rentalEndDate || undefined,
      items,
      subtotal: amounts.subtotal,
      discount: amounts.discount,
      deliveryCost: amounts.deliveryCost,
      vat: amounts.vat,
      vatRate: amounts.vatRate,
      totalTtc: amounts.totalTtc,
      promoCode: typeof o.promoCode === 'string' && o.promoCode ? o.promoCode : undefined,
    });

    const requestedBillingType = body?.billingType === 'entreprise' ? 'entreprise' : (isB2B ? 'entreprise' : 'particulier');

    const invoiceDoc: Record<string, unknown> = {
      ...company,
      orderId,
      orderType,
      customerId,
      customerEmail,
      customerName,
      invoiceNumber,
      status: 'pending',
      billingType: requestedBillingType,
      isB2B: requestedBillingType === 'entreprise',
      vatValidated,
      items,
      subtotal: amounts.subtotal,
      discount: amounts.discount,
      deliveryCost: amounts.deliveryCost,
      vat: amounts.vat,
      vatRate: amounts.vatRate,
      totalTtc: amounts.totalTtc,
      orderDate,
      requestedAt: generatedAt,
      generatedAt,
      clientSnapshot: {
        billingType: requestedBillingType,
        clientName: customerName,
        email: customerEmail,
        siret: buyer.siren || profInfo?.siret || '',
        companyName: buyer.company || '',
        vatNumber: buyer.vatNumber || '',
        billingAddress: buyer.address || '',
        city: buyer.city || '',
        postalCode: buyer.postcode || '',
        country: buyer.country || 'France',
      },
      // Document template préparatoire pour la certification
      pdfContent,
      pdfSize: Buffer.byteLength(Buffer.from(pdfContent, 'base64')),
    };

    await invoiceRef.set(invoiceDoc);

    const returned: Record<string, unknown> = { ...invoiceDoc };
    delete returned.pdfContent;
    return NextResponse.json({ invoice: returned, emailSentAt: null }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
