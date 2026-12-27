'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  FileText,
  Receipt,
  ShieldAlert,
  Building2,
  ShoppingBag,
  Settings,
} from 'lucide-react';
import '@/components/estimation-new/estimation-new.css';
import { ClientPortalView } from '@/components/estimation-new/ClientPortalView';
import type {
  AppNotification,
  Customer,
  Estimation,
} from '@/lib/estimation-new/types/estimation';
import { useCart } from '@/contexts/CartContext';
import { clientApi } from './lib/api';
import { mapApiDisputes, mapApiInvoice, mapApiInvoices, mapApiOrders } from './lib/mappers';
import { NoticeBanner } from './components/NoticeBanner';
import { InvoicesView } from './components/views/InvoicesView';
import { DisputesView } from './components/views/DisputesView';
import { AccountSettingsView } from './components/views/AccountSettingsView';
import { SiretVerificationModal } from './components/modals/SiretVerificationModal';
import { EmailVerificationModal } from './components/modals/EmailVerificationModal';
import { DisputeModal } from './components/modals/DisputeModal';
import { BoutiqueModal } from './components/modals/BoutiqueModal';
import { InvoiceDetailModal } from './components/modals/InvoiceDetailModal';
import type {
  BillingType,
  Dispute,
  DisputeMessage,
  Invoice,
  NotificationItem,
  Order,
  OrderItem,
  UserProfile,
} from './types';

interface EstimationNewClientPortalProps {
  initialTab?: string;
  initialDisputeId?: string;
}

export function EstimationNewClientPortal({
  initialTab,
  initialDisputeId,
}: EstimationNewClientPortalProps) {
  const router = useRouter();
  const { addItem } = useCart();

  const [activeSection, setActiveSection] = useState<
    'portal' | 'invoices' | 'disputes' | 'settings'
  >(() => {
    if (initialTab === 'disputes' || initialDisputeId) return 'disputes';
    if (initialTab === 'invoices') return 'invoices';
    if (initialTab === 'settings') return 'settings';
    return 'portal';
  });

  const [customer, setCustomer] = useState<Customer>({
    id: 'client-session',
    email: '',
    name: 'Client',
    company: '',
    phone: '',
    billingAddress: '',
    shippingAddress: '',
    emailVerified: false,
    accessStatus: 'active',
    provisionalToken: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const [userProfile, setUserProfile] = useState<UserProfile>({
    id: 'client-session',
    name: 'Client',
    email: '',
    phone: '',
    avatarUrl: '',
    emailVerified: false,
    role: 'client',
  });

  // Note : estimations reste vide jusqu'à l'étape 5 (connexion aux données réelles)
  const [estimations, setEstimations] = useState<Estimation[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Modales héritées de l'ancien ClientPortal
  const [showSiretModal, setShowSiretModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputePreselectedOrder, setDisputePreselectedOrder] = useState<Order | null>(null);
  const [showBoutiqueModal, setShowBoutiqueModal] = useState(false);
  const [boutiqueProductSheet, setBoutiqueProductSheet] = useState<OrderItem | null>(null);
  const [selectedInvoiceForModal, setSelectedInvoiceForModal] = useState<Invoice | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [ordersRes, invoicesRes, disputesRes, estNewRes] = await Promise.all([
        clientApi.orders().catch(() => null),
        clientApi.invoices().catch(() => null),
        clientApi.disputes().catch(() => null),
        fetch('/api/boutique/estimation-new/orders', { credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      if (estNewRes && Array.isArray(estNewRes.orders)) {
        setEstimations(estNewRes.orders as Estimation[]);
      }

      let loadedInvoices: Invoice[] | null = null;
      if (invoicesRes?.invoices && Array.isArray(invoicesRes.invoices)) {
        loadedInvoices = mapApiInvoices(invoicesRes.invoices);
        setInvoices(loadedInvoices);
      }

      if (ordersRes?.orders && Array.isArray(ordersRes.orders)) {
        const mappedOrders = mapApiOrders(ordersRes.orders);
        if (loadedInvoices) {
          mappedOrders.forEach((ord) => {
            const inv = loadedInvoices?.find(
              (i) => i.orderId === ord.id || i.orderNumber === ord.orderNumber
            );
            if (inv) {
              ord.hasInvoice = true;
              ord.invoiceId = inv.id;
              ord.invoiceStatus = inv.status;
            }
          });
        }
        setOrders(mappedOrders);
      }

      if (disputesRes?.disputes && Array.isArray(disputesRes.disputes)) {
        const mapped = mapApiDisputes(disputesRes.disputes);
        setDisputes(mapped);

        const unreadDisputes = mapped.filter((d) => d.unreadByClient);
        if (unreadDisputes.length > 0) {
          setNotifications((prev) => {
            const existingDisputeIds = new Set(prev.map((n) => n.disputeId).filter(Boolean));
            const newNotifs: NotificationItem[] = unreadDisputes
              .filter((d) => !existingDisputeIds.has(d.id))
              .map((d) => {
                const lastMsg =
                  d.messages && d.messages.length > 0 ? d.messages[d.messages.length - 1] : null;
                const lastAdminMsg = lastMsg?.sender === 'admin' ? lastMsg.message : '';
                const snippet =
                  lastAdminMsg.length > 80 ? `${lastAdminMsg.slice(0, 77)}...` : lastAdminMsg;
                const productStr = d.productName ? ` [${d.productName}]` : '';
                return {
                  id: `notif-dispute-reply-${d.id}`,
                  title: 'Réponse à votre litige',
                  message: snippet
                    ? `Support PIXIATECH${productStr} : "${snippet}"`
                    : `Le support PIXIATECH a répondu à votre réclamation « ${d.reasonLabel || d.reason} »${productStr}.`,
                  date: "À l'instant",
                  read: false,
                  type: 'dispute' as const,
                  linkTab: 'disputes' as const,
                  disputeId: d.id,
                };
              });
            return newNotifs.length > 0 ? [...newNotifs, ...prev] : prev;
          });
        }
      }
    } catch {
      // Keep current state on transient failure
    }
  }, []);

  useEffect(() => {
    let active = true;
    clientApi
      .sessionStatus()
      .then((session) => {
        if (!active || !session?.loggedIn) return;
        const name = String(session.displayName || session.name || 'Client');
        const email = String(session.email || '');
        const phone = String(session.phone || '');
        const address = String(session.companyAddress || '');

        setCustomer((prev) => ({
          ...prev,
          id: String(session.customerId || prev.id),
          email,
          name,
          company: String(session.companyName || ''),
          phone,
          billingAddress: address,
          shippingAddress: address,
          emailVerified: Boolean(session.emailVerified),
          siret: session.siret || prev.siret,
          vatNumber: session.vatNumber || prev.vatNumber,
          legalForm: session.legalStatus || prev.legalForm,
        }));

        setUserProfile((prev) => ({
          ...prev,
          id: String(session.customerId || prev.id),
          name,
          email,
          phone,
          avatarUrl: session.avatarUrl || prev.avatarUrl,
          emailVerified: Boolean(session.emailVerified),
          siretVerified: Boolean(session.siretVerified),
          companyName: session.companyName || prev.companyName,
          siret: session.siret || prev.siret,
          vatNumber: session.vatNumber || prev.vatNumber,
          companyAddress: session.companyAddress || prev.companyAddress,
          city: session.city || prev.city,
          postalCode: session.zipCode || prev.postalCode,
          legalStatus: session.legalStatus || prev.legalStatus,
          nafCode: session.nafCode || prev.nafCode,
        }));

        void refreshData();
      })
      .catch(() => {
        // Admin preview without customer session keeps safe defaults
      });

    return () => {
      active = false;
    };
  }, [refreshData]);

  const handleUpdateUser = (fields: Partial<UserProfile>) => {
    setUserProfile((prev) => ({ ...prev, ...fields }));
    showToast('success', 'Profil mis à jour');
  };

  const handleSiretValidated = (data: {
    siret: string;
    companyName: string;
    vatNumber: string;
    companyAddress: string;
    legalStatus: string;
    nafCode: string;
    city: string;
    postalCode: string;
  }) => {
    setUserProfile((prev) => ({
      ...prev,
      ...data,
      siretVerified: true,
    }));
    setCustomer((prev) => ({
      ...prev,
      siret: data.siret,
      company: data.companyName,
      vatNumber: data.vatNumber,
      billingAddress: data.companyAddress,
      legalForm: data.legalStatus,
    }));
    setNotifications((prev) => [
      {
        id: 'notif-siret-' + Date.now(),
        title: 'Entreprise Certifiée',
        message: `Le SIRET ${data.siret} a été définitivement associé et certifié pour votre compte.`,
        date: "À l'instant",
        read: false,
        type: 'security',
        linkTab: 'settings',
      },
      ...prev,
    ]);
    showToast('success', 'Entreprise vérifiée et verrouillée');
  };

  const handleEmailVerified = () => {
    setUserProfile((prev) => ({ ...prev, emailVerified: true }));
    setCustomer((prev) => ({ ...prev, emailVerified: true }));
    setNotifications((prev) => [
      {
        id: 'notif-email-' + Date.now(),
        title: 'E-mail Certifié',
        message: 'Votre adresse e-mail a été confirmée avec succès.',
        date: "À l'instant",
        read: false,
        type: 'security',
      },
      ...prev,
    ]);
    showToast('success', 'Adresse e-mail validée');
  };

  const handleCreateInvoice = async (
    order: Order,
    _item: OrderItem,
    billingType: BillingType = 'particulier'
  ) => {
    try {
      const res = await clientApi.generateInvoice(
        order.id,
        (order.type || 'sale') as 'sale' | 'rental',
        billingType
      );
      if (res?.invoice) {
        const mapped = mapApiInvoice(res.invoice);
        setInvoices((prev) => {
          const exists = prev.some((i) => i.id === mapped.id || i.orderId === mapped.orderId);
          if (exists) {
            return prev.map((i) =>
              i.id === mapped.id || i.orderId === mapped.orderId ? mapped : i
            );
          }
          return [mapped, ...prev];
        });
      }
      await refreshData();
      showToast('success', 'Votre demande de facturation a été enregistrée avec succès.');
    } catch (err: any) {
      showToast('error', err?.message || 'Erreur lors de la demande de facturation.');
    }
  };

  const handleSubmitDispute = async (disputeData: Omit<Dispute, 'id' | 'date' | 'status'>) => {
    try {
      await clientApi.createDispute({
        orderId: disputeData.orderId,
        orderType: (disputeData as any).orderType || 'sale',
        reason: disputeData.reason,
        description: disputeData.description,
      });
      await refreshData();
      showToast('success', 'Réclamation enregistrée auprès du support');
    } catch (err: any) {
      showToast('error', err?.message || 'Erreur lors de la création du litige.');
    }
  };

  const handleSendMessageInDispute = async (disputeId: string, messageText: string) => {
    try {
      await clientApi.replyDispute(disputeId, messageText);
      await refreshData();
      showToast('success', 'Message envoyé');
    } catch {
      const newMsg: DisputeMessage = {
        id: 'msg-' + Date.now(),
        sender: 'client',
        senderName: userProfile.name,
        message: messageText,
        date: new Date().toLocaleDateString('fr-FR'),
        time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      };
      setDisputes((prev) =>
        prev.map((d) => (d.id === disputeId ? { ...d, messages: [...(d.messages || []), newMsg] } : d))
      );
    }
  };

  const handleMarkDisputeAsRead = useCallback(async (disputeId: string) => {
    setDisputes((prev) =>
      prev.map((d) => (d.id === disputeId ? { ...d, unreadByClient: false } : d))
    );
    setNotifications((prev) => prev.filter((n) => n.disputeId !== disputeId));
    try {
      await clientApi.markDisputeRead(disputeId);
    } catch {
      // Non-blocking
    }
  }, []);

  const handleOrderProduct = (product: OrderItem) => {
    addItem({
      productId: product.productId,
      name: product.productName,
      price: product.unitPriceTTC,
      image: product.productImage || null,
      category: product.category || '',
      type: 'purchase',
    });
    showToast('success', 'Produit ajouté au panier.');
    router.push('/boutique/panier');
  };

  const handleMarkNotificationsAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const handleDeleteAccount = () => {
    localStorage.removeItem('pixiatech_client_profile');
    showToast('error', 'Compte client supprimé');
    setTimeout(() => {
      window.location.href = '/';
    }, 1200);
  };

  const portalNotifications: AppNotification[] = useMemo(
    () =>
      notifications.map((n) => ({
        id: n.id,
        event: 'estimation_creee',
        title: n.title,
        body: n.message,
        channels: ['app'],
        targetRoles: ['client'],
        targetCustomerId: customer.id,
        createdAt: new Date().toISOString(),
        read: n.read,
      })),
    [notifications, customer.id]
  );

  return (
    <div data-surface="amber" className="estimation-new-root dark min-h-screen bg-[#050507] text-[#f2f1f5]">
      <NoticeBanner user={userProfile} onOpenSiretModal={() => setShowSiretModal(true)} />

      {/* Barre de navigation conservant toutes les fonctions existantes sans équivalent */}
      <div className="border-b border-white/10 bg-[#0d0d10] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('portal')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors ${
              activeSection === 'portal'
                ? 'border-orange-500/60 bg-orange-500/15 text-orange-300'
                : 'border-white/10 bg-[#161619] text-zinc-300 hover:border-orange-500/40'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Tableau de bord &amp; Commandes
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('invoices')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors ${
              activeSection === 'invoices'
                ? 'border-orange-500/60 bg-orange-500/15 text-orange-300'
                : 'border-white/10 bg-[#161619] text-zinc-300 hover:border-orange-500/40'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Factures ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('disputes')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors ${
              activeSection === 'disputes'
                ? 'border-orange-500/60 bg-orange-500/15 text-orange-300'
                : 'border-white/10 bg-[#161619] text-zinc-300 hover:border-orange-500/40'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Litiges ({disputes.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('settings')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors ${
              activeSection === 'settings'
                ? 'border-orange-500/60 bg-orange-500/15 text-orange-300'
                : 'border-white/10 bg-[#161619] text-zinc-300 hover:border-orange-500/40'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Compte &amp; Sécurité
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.push('/boutique')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161619] px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:border-orange-500/40 hover:text-white transition-colors"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-orange-400" />
            Boutique
          </button>
          <Link
            href="/mon-compte/parametres/informations-fiscales"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161619] px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:border-orange-500/40 hover:text-white transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 text-orange-400" />
            Informations fiscales &amp; SIRET
          </Link>
        </div>
      </div>

      {activeSection === 'portal' && (
        <ClientPortalView
          customer={customer}
          estimations={estimations}
          notifications={portalNotifications}
          onMarkNotificationsRead={handleMarkNotificationsAsRead}
          onDeclarePaid={async (estimationId, _requestId, note) => {
            const target = estimations.find((e) => e.id === estimationId);
            const expectedVersion = typeof (target as any)?.version === 'number' ? (target as any).version : 0;
            try {
              const res = await fetch(
                `/api/boutique/estimation-new/orders/${encodeURIComponent(estimationId)}/declare-paid`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({ expectedVersion, note }),
                }
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                showToast('error', data.error || 'Impossible d’enregistrer la déclaration de paiement.');
                return;
              }
              showToast('success', 'Déclaration de paiement enregistrée. En attente de validation.');
              await refreshData();
            } catch {
              showToast('error', 'Erreur réseau lors de la déclaration de paiement.');
            }
          }}
          onConfirmReceipt={async (estimationId, note) => {
            const target = estimations.find((e) => e.id === estimationId);
            const expectedVersion = typeof (target as any)?.version === 'number' ? (target as any).version : 0;
            try {
              const res = await fetch(
                `/api/boutique/estimation-new/orders/${encodeURIComponent(estimationId)}/confirm-receipt`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({ expectedVersion, note }),
                }
              );
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                showToast('error', data.error || 'Impossible de confirmer la réception.');
                return;
              }
              showToast('success', 'Réception confirmée avec succès.');
              await refreshData();
            } catch {
              showToast('error', 'Erreur réseau lors de la confirmation de réception.');
            }
          }}
          onPrintEstimate={() => {
            showToast('error', 'Disponible à l’étape 5 après connexion aux devis réels.');
          }}
          onPrintInvoice={() => {
            setActiveSection('invoices');
          }}
          onOpenDispute={() => {
            setDisputePreselectedOrder(null);
            setShowDisputeModal(true);
          }}
          onUpdateCustomer={(customerId, patch) => {
            if (customerId === customer.id) {
              setCustomer((prev) => ({ ...prev, ...patch }));
            }
          }}
          onOrderUpdated={(updated) =>
            setEstimations((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          }
          onNotifyToast={(msg, tone) =>
            showToast(tone === 'error' ? 'error' : 'success', msg)
          }
        />
      )}

      {activeSection === 'invoices' && (
        <div className="p-4 md:p-8 max-w-6xl mx-auto">
          <InvoicesView
            user={userProfile}
            orders={orders}
            invoices={invoices}
            onCreateInvoice={handleCreateInvoice}
            onOpenStore={() => router.push('/boutique')}
            onOpenSiretModal={() => setShowSiretModal(true)}
            onOpenEmailModal={() => setShowEmailModal(true)}
            onEmailVerified={handleEmailVerified}
            showToast={showToast}
            onViewProductInStore={(item) => {
              setBoutiqueProductSheet(item);
              setShowBoutiqueModal(true);
            }}
            onViewInvoiceDetails={(inv) => setSelectedInvoiceForModal(inv)}
          />
        </div>
      )}

      {activeSection === 'disputes' && (
        <div className="p-4 md:p-8 max-w-6xl mx-auto">
          <DisputesView
            disputes={disputes}
            orders={orders}
            user={userProfile}
            initialDisputeId={initialDisputeId}
            onOpenDisputeModal={() => {
              setDisputePreselectedOrder(null);
              setShowDisputeModal(true);
            }}
            onSendMessage={handleSendMessageInDispute}
            onMarkAsRead={handleMarkDisputeAsRead}
          />
        </div>
      )}

      {activeSection === 'settings' && (
        <div className="p-4 md:p-8 max-w-6xl mx-auto">
          <AccountSettingsView
            user={userProfile}
            onUpdateUser={handleUpdateUser}
            onDeleteAccount={handleDeleteAccount}
            onOpenSiretModal={() => setShowSiretModal(true)}
            onOpenEmailModal={() => setShowEmailModal(true)}
            showToast={showToast}
          />
        </div>
      )}

      <SiretVerificationModal
        isOpen={showSiretModal}
        onClose={() => setShowSiretModal(false)}
        onSiretValidated={handleSiretValidated}
      />

      <EmailVerificationModal
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        email={userProfile.email}
        onEmailVerified={handleEmailVerified}
      />

      <DisputeModal
        isOpen={showDisputeModal}
        onClose={() => {
          setShowDisputeModal(false);
          setDisputePreselectedOrder(null);
        }}
        orders={orders}
        preselectedOrder={disputePreselectedOrder}
        onSubmitDispute={handleSubmitDispute}
      />

      <BoutiqueModal
        isOpen={showBoutiqueModal}
        onClose={() => {
          setShowBoutiqueModal(false);
          setBoutiqueProductSheet(null);
        }}
        selectedProduct={boutiqueProductSheet}
        onOrderProduct={handleOrderProduct}
      />

      <InvoiceDetailModal
        invoice={selectedInvoiceForModal}
        onClose={() => setSelectedInvoiceForModal(null)}
        onOpenStoreProduct={() => {
          setSelectedInvoiceForModal(null);
          setShowBoutiqueModal(true);
        }}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[120] rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl ${
            toast.type === 'error'
              ? 'border-rose-500/40 bg-[#1d1114] text-rose-200'
              : 'border-emerald-500/40 bg-[#0f1a15] text-emerald-200'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
