import { NextRequest, NextResponse } from 'next/server';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import { getClientSessionCustomerId } from '@/lib/client-session';
import {
  formatOrderNumber,
  getDisputeStatusLabel,
  getReasonLabel,
  isDisputeOpen,
} from '@/lib/client-status';

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
});

function toDisplayDate(value: unknown): string {
  if (!value) return '';
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? String(value) : dateFormatter.format(d);
}

function toDisplayTime(value: unknown): string {
  if (!value) return '';
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? '' : timeFormatter.format(d);
}

function formatMessage(
  id: string,
  raw: {
    sender?: string;
    text?: string;
    createdAt?: unknown;
    mediaUrl?: string;
    mediaType?: string;
    mediaName?: string;
    attachment?: string;
  },
  customerLabel: string
) {
  const sender = raw.sender === 'admin' ? 'admin' : 'customer';
  return {
    id,
    sender,
    senderName: sender === 'admin' ? 'Service Client PIXIATECH' : customerLabel,
    message: String(raw.text || ''),
    date: toDisplayDate(raw.createdAt),
    time: toDisplayTime(raw.createdAt).replace(':', 'h'),
    mediaUrl: raw.mediaUrl || null,
    mediaType: raw.mediaType || (raw.mediaUrl && /\.(mp4|webm|mov)$/i.test(raw.mediaUrl) ? 'video' : raw.mediaUrl ? 'image' : null),
    mediaName: raw.mediaName || null,
    attachment: raw.attachment || undefined,
  };
}

export async function GET(req: NextRequest) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const { adminDb } = getFirebaseAdmin();

    const disputeSnap = await adminDb
      .collection('disputes')
      .where('customerId', '==', customerId)
      .orderBy('updatedAt', 'desc')
      .get();

    const orderContext = new Map<string, { number: string; productName?: string; productImage?: string }>();
    const [saleSnap, rentalSnap] = await Promise.all([
      adminDb.collection('sale_orders').where('customerId', '==', customerId).get(),
      adminDb.collection('rental_orders').where('customerId', '==', customerId).get(),
    ]);
    saleSnap.docs.forEach((d) => {
      const data = d.data();
      orderContext.set(`sale_${d.id}`, {
        number: formatOrderNumber('sale', d.id, data.createdAt),
        productName: typeof data.productName === 'string' ? data.productName : undefined,
        productImage: typeof data.productImage === 'string' ? data.productImage : undefined,
      });
    });
    rentalSnap.docs.forEach((d) => {
      const data = d.data();
      orderContext.set(`rental_${d.id}`, {
        number: formatOrderNumber('rental', d.id, data.createdAt),
        productName: typeof data.productName === 'string' ? data.productName : undefined,
        productImage: typeof data.productImage === 'string' ? data.productImage : undefined,
      });
    });

    const customerSnap = await adminDb.collection('customers').doc(customerId).get();
    const customerName = customerSnap.exists
      ? String(customerSnap.data()?.displayName || customerSnap.data()?.email || 'Client')
      : 'Client';

    const disputes = disputeSnap.docs.map((doc) => {
      const data = doc.data();
      const status = String(data.status || 'open');
      const orderId = typeof data.orderId === 'string' ? data.orderId : undefined;
      const orderType = typeof data.orderType === 'string' ? data.orderType : undefined;
      const ctx = orderId && orderType ? orderContext.get(`${orderType}_${orderId}`) : undefined;

      const messages = Array.isArray(data.messages)
        ? data.messages.map((m, i) => formatMessage(String(i), (m as Record<string, unknown>) || {}, customerName))
        : [];

      return {
        id: doc.id,
        customerId,
        reason: String(data.reason || 'other'),
        reasonLabel: getReasonLabel(String(data.reason || 'other')),
        description: String(data.description || ''),
        status,
        statusLabel: getDisputeStatusLabel(status),
        unreadByClient: data.unreadByClient === true,
        isOpen: isDisputeOpen(status),
        date: toDisplayDate(data.createdAt),
        lastResponseDate: toDisplayDate(data.updatedAt),
        orderId,
        orderType,
        orderNumber: ctx?.number || (typeof data.orderNumber === 'string' ? data.orderNumber : undefined),
        productName: ctx?.productName || (typeof data.productName === 'string' ? data.productName : undefined),
        productImage: ctx?.productImage || (typeof data.productImage === 'string' ? data.productImage : undefined),
        carrierNote: '',
        messages,
      };
    });

    return NextResponse.json({ disputes });
  } catch (err: any) {
    console.error('[Litige GET] Error:', err);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const customerId = await getClientSessionCustomerId(req);
    if (!customerId) {
      return NextResponse.json({ error: 'Non connecté' }, { status: 401 });
    }

    const { adminDb, FieldValue } = getFirebaseAdmin();
    const customerSnapForEmail = await adminDb.collection('customers').doc(customerId).get();
    const customerEmail =
      typeof customerSnapForEmail.data()?.email === 'string'
        ? String(customerSnapForEmail.data()?.email)
        : '';

    const body = await req.json();
    const { reason, description } = body;
    if (!reason || !description) {
      return NextResponse.json({ error: 'Motif et description requis' }, { status: 400 });
    }

    const orderId = typeof body.orderId === 'string' && body.orderId ? body.orderId : undefined;
    const orderType =
      typeof body.orderType === 'string' &&
      (body.orderType === 'sale' || body.orderType === 'rental' || body.orderType === 'estimation_new')
        ? body.orderType
        : undefined;

    // Contexte commande (facultatif) : vérifie la propriété si un orderId est fourni
    // et copie les métadonnées produit pour l'affichage côté client.
    let orderNumber: string | undefined;
    let productName: string | undefined;
    let productImage: string | undefined;
    if (orderId && orderType) {
      const orderColl =
        orderType === 'estimation_new'
          ? 'estimation_new_orders'
          : orderType === 'sale'
            ? 'sale_orders'
            : 'rental_orders';
      const orderSnap = await adminDb.collection(orderColl).doc(orderId).get();
      if (orderSnap.exists) {
        const orderData = orderSnap.data() || {};
        const ownerId = String(orderData.customerId || '');
        if (ownerId && ownerId !== customerId) {
          return NextResponse.json({ error: 'Commande non accessible' }, { status: 403 });
        }
        orderNumber =
          typeof orderData.reference === 'string'
            ? orderData.reference
            : typeof orderData.number === 'string'
              ? orderData.number
              : undefined;
        productName =
          typeof orderData.productName === 'string'
            ? orderData.productName
            : Array.isArray(orderData.lines) && typeof orderData.lines[0]?.name === 'string'
              ? orderData.lines[0].name
              : undefined;
        productImage = typeof orderData.productImage === 'string' ? orderData.productImage : undefined;
      }
    }

    // Create the dispute
    const disputeRef = adminDb.collection('disputes').doc();
    await disputeRef.set({
      customerId,
      customerEmail,
      reason,
      description,
      status: 'open',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      unreadByClient: false,
      orderId: orderId || null,
      orderType: orderType || null,
      productName: productName || null,
      productImage: productImage || null,
      messages: [{
        sender: 'customer',
        text: `Motif : ${reason}\n\n${description}`,
        createdAt: new Date().toISOString(),
      }],
    });

    // Notify all admins
    const adminsSnap = await adminDb.collection('users').get();
    if (!adminsSnap.empty) {
      const notifBatch = adminDb.batch();
      const customerSnap = await adminDb.collection('customers').doc(customerId).get();
      const customerName = customerSnap.exists ? (customerSnap.data()?.displayName || customerEmail) : customerEmail;

      const productInfo = productName
        ? ` [${productName}]`
        : (orderNumber ? ` [Cmd ${orderNumber}]` : '');
      const reasonLabel = getReasonLabel(reason);
      const truncatedDesc = description.length > 90 ? `${description.slice(0, 87)}...` : description;

      adminsSnap.forEach(adminDoc => {
        const notifRef = adminDb.collection('notifications').doc();
        notifBatch.set(notifRef, {
          userId: adminDoc.id,
          type: 'message',
          title: 'Nouveau litige client',
          description: `${customerName}${productInfo} (${reasonLabel}) : "${truncatedDesc}"`,
          href: '/admin/litiges',
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      await notifBatch.commit();
    }

    return NextResponse.json({
      success: true,
      disputeId: disputeRef.id,
      orderNumber,
      productName,
      productImage,
    });
  } catch (err: any) {
    console.error('[Litige] Error:', err);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
