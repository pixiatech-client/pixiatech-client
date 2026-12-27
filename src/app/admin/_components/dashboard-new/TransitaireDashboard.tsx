'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck,
  Package,
  Clock,
  CheckCircle2,
  Lock,
  Search,
  MessageSquare,
  Bell,
  User,
  Send,
  MapPin,
} from 'lucide-react';
import Link from 'next/link';
import { useUser } from '@/firebase';
import { toast } from 'sonner';
import LiquidLoader from '@/components/LiquidLoader';
import {
  getTransitaireOrdersAction,
  updateTransitaireTrackingAction,
} from '@/app/admin/transitaire/actions';
import type { TransitaireOrderView } from '@/lib/estimation-new/transitaire-service';

interface TransitaireDashboardProps {
  userName?: string;
  userAvatar?: string;
  isDark?: boolean;
}

export const TransitaireDashboard: React.FC<TransitaireDashboardProps> = ({
  userName,
  userAvatar,
}) => {
  const { userProfile } = useUser();
  const [orders, setOrders] = useState<TransitaireOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const res = await getTransitaireOrdersAction();
      if (!res.success) {
        toast.error(res.error || 'Impossible de charger vos commandes.');
        setOrders([]);
        return;
      }
      const list = res.orders || [];
      setOrders(list);
      const drafts: Record<string, string> = {};
      list.forEach((o) => {
        drafts[o.id] = o.trackingNumber || '';
      });
      setTrackingDrafts(drafts);
    } catch {
      toast.error('Erreur lors du chargement des commandes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.reference.toLowerCase().includes(q) ||
        (o.trackingNumber || '').toLowerCase().includes(q) ||
        (o.deliveryAddress || '').toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  const stats = useMemo(() => {
    const total = orders.length;
    const ready = orders.filter((o) => !o.isReadOnly).length;
    const waitingSupplier = orders.filter((o) => o.isReadOnly).length;
    const withTracking = orders.filter((o) => Boolean(o.trackingNumber)).length;
    return { total, ready, waitingSupplier, withTracking };
  }, [orders]);

  const handleSaveTracking = async (order: TransitaireOrderView) => {
    if (order.isReadOnly) {
      toast.error('Commande en lecture seule : en attente de « Prête à être livrée » par le fournisseur.');
      return;
    }
    const value = (trackingDrafts[order.id] || '').trim();
    if (value.length < 3) {
      toast.error('Veuillez saisir un numéro de suivi valide (3 caractères minimum).');
      return;
    }
    setSavingOrderId(order.id);
    try {
      const res = await updateTransitaireTrackingAction(order.id, value);
      if (!res.success || !res.order) {
        toast.error(res.error || 'Échec de l’enregistrement du numéro de suivi.');
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === order.id ? res.order! : o)));
      toast.success(`Numéro de suivi enregistré pour ${order.reference}.`);
    } finally {
      setSavingOrderId(null);
    }
  };

  const displayName = userName || userProfile?.displayName || 'Transitaire';

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* En-tête Espace Transitaire */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-card border border-border rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-4">
          {userAvatar ? (
            <img
              src={userAvatar}
              alt={displayName}
              className="w-12 h-12 rounded-2xl object-cover border border-border"
            />
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
              <Truck className="w-6 h-6" />
            </div>
          )}
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Espace Transitaire
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Bonjour, {displayName}
            </h1>
            <p className="text-sm text-muted-foreground">
              Consultez vos commandes attribuées et saisissez les numéros de suivi dès qu&apos;elles sont prêtes à être livrées.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/messages"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-sm font-medium transition-colors"
          >
            <MessageSquare className="w-4 h-4 text-sky-500" />
            Chat
          </Link>
          <Link
            href="/admin/notification"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-sm font-medium transition-colors"
          >
            <Bell className="w-4 h-4 text-amber-500" />
            Notifications
          </Link>
          {userProfile?.uid && (
            <Link
              href={`/admin/users/${userProfile.uid}`}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-sm font-medium transition-colors"
            >
              <User className="w-4 h-4 text-purple-500" />
              Profil &amp; Mot de passe
            </Link>
          )}
        </div>
      </div>

      {/* KPIs logistiques (sans aucune donnée financière / marge) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-2xl p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Commandes attribuées</span>
            <Package className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{stats.total}</div>
        </div>
        <div className="bg-card border border-border rounded-2xl p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>En attente fournisseur</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{stats.waitingSupplier}</div>
        </div>
        <div className="bg-card border border-border rounded-2xl p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Prêtes à être livrées</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{stats.ready}</div>
        </div>
        <div className="bg-card border border-border rounded-2xl p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Suivis renseignés</span>
            <Truck className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">{stats.withTracking}</div>
        </div>
      </div>

      {/* Liste des commandes attribuées */}
      <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-lg font-bold text-foreground">
            Commandes attribuées &amp; Numéros de suivi
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher une référence ou un suivi..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <LiquidLoader size={36} />
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-12 text-center space-y-2 border border-dashed border-border rounded-2xl">
            <Truck className="w-8 h-8 text-muted-foreground mx-auto opacity-50" />
            <p className="text-sm font-medium text-foreground">
              Aucune commande attribuée pour le moment.
            </p>
            <p className="text-xs text-muted-foreground">
              Seules les commandes qui vous sont attribuées par un administrateur ou un commercial apparaissent ici.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((order) => (
              <div
                key={order.id}
                className={`rounded-2xl border p-4 transition-all ${
                  order.isReadOnly
                    ? 'bg-muted/40 border-border/60 opacity-65'
                    : 'bg-background border-sky-500/30 shadow-xs'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-base text-foreground">
                        {order.reference}
                      </span>
                      {order.isReadOnly ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                          <Lock className="w-3 h-3" />
                          Lecture seule — en attente de « Prête à être livrée »
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          Prête à être livrée
                        </span>
                      )}
                    </div>

                    {order.deliveryAddress && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>{order.deliveryAddress}</span>
                      </div>
                    )}

                    {order.productsSummary.length > 0 && (
                      <div className="text-xs text-muted-foreground">
                        Produits :{' '}
                        {order.productsSummary
                          .map((p) => `${p.quantity}× ${p.name}`)
                          .join(', ')}
                      </div>
                    )}
                  </div>

                  {/* Saisie du numéro de suivi */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:min-w-[360px]">
                    <input
                      type="text"
                      disabled={order.isReadOnly || savingOrderId === order.id}
                      value={trackingDrafts[order.id] ?? ''}
                      onChange={(e) =>
                        setTrackingDrafts((prev) => ({
                          ...prev,
                          [order.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        order.isReadOnly
                          ? 'Débloqué après « Prête à être livrée »'
                          : 'Saisir le numéro de suivi...'
                      }
                      className="flex-1 px-3 py-2 rounded-xl border border-border bg-background text-sm disabled:cursor-not-allowed disabled:bg-muted"
                    />
                    <button
                      type="button"
                      disabled={order.isReadOnly || savingOrderId === order.id}
                      onClick={() => handleSaveTracking(order)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {savingOrderId === order.id ? 'Enregistrement...' : 'Enregistrer'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
