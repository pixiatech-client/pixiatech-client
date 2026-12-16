'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  History,
  Clock,
  ArrowRight,
  Archive,
  CheckCircle2,
  Send,
  Trash2,
  RotateCcw,
  FilePlus2,
  Edit3,
  DollarSign,
  Calendar,
  Phone,
  Shield,
} from 'lucide-react';
import { getDocumentHistoryAction } from '@/app/admin/actions';
import type { AuditDocumentType, AuditEventRecord } from '@/lib/audit-trail';
import { translateStatus } from '@/lib/utils';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  documentId: string | null;
  documentType?: AuditDocumentType;
  documentTitle?: string;
}

const ROLE_FR: Record<string, string> = {
  admin: 'Administrateur',
  commercial: 'Commercial',
  fournisseur: 'Fournisseur',
  client: 'Client',
  system: 'Système',
};

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || 'U').substring(0, 2).toUpperCase();
}

function formatCreationDateFr(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1970) return null;
  const datePart = d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} à ${timePart}`;
}

function translateDetailsToFrench(details: string): string {
  if (!details) return '';
  let out = details;
  const replacements: Array<[RegExp, string]> = [
    [/\bpending\b/gi, 'En attente'],
    [/\bprocessed\b/gi, 'Traité'],
    [/\btrashed\b/gi, 'Corbeille'],
    [/\breturned\b/gi, 'Retourné'],
    [/\bsupplier\b/gi, 'Fournisseur'],
    [/\bdelivery\b/gi, 'Livraison'],
    [/\bdelivered\b/gi, 'Livraison'],
    [/\barchived\b/gi, 'Archivé'],
    [/\bin_progress\b/gi, 'En cours'],
    [/\brented\b/gi, 'Loué'],
    [/\bStatus changed to\b/gi, 'Statut modifié vers'],
    [/\bSubmitted to supplier:/gi, 'Transmis au fournisseur :'],
  ];
  for (const [pattern, target] of replacements) {
    out = out.replace(pattern, target);
  }
  return out;
}

function isRedundantStatusDetails(details: string, prevStatus: string | null, newStatus: string | null): boolean {
  if (!details) return true;
  const normalized = details.trim().toLowerCase();
  if (/^statut\s*:\s*\S+\s*→\s*\S+$/i.test(normalized)) return true;
  if (/^status\s*:\s*\S+\s*→\s*\S+$/i.test(normalized)) return true;
  if (/^statut modifié vers\s+/i.test(normalized) && (prevStatus || newStatus)) return true;
  if (/^status changed (to|for)\s+/i.test(normalized) && (prevStatus || newStatus)) return true;
  return false;
}

function getActionStyle(actionType: string) {
  switch (actionType) {
    case 'create':
      return { icon: FilePlus2, badge: 'bg-sky-500/15 text-sky-700 border-sky-500/30', dot: 'bg-sky-500' };
    case 'validate':
      return { icon: CheckCircle2, badge: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30', dot: 'bg-emerald-500' };
    case 'transmit_supplier':
      return { icon: Send, badge: 'bg-blue-500/15 text-blue-700 border-blue-500/30', dot: 'bg-blue-500' };
    case 'archive':
      return { icon: Archive, badge: 'bg-indigo-500/15 text-indigo-700 border-indigo-500/30', dot: 'bg-indigo-500' };
    case 'cancel':
    case 'delete':
      return { icon: Trash2, badge: 'bg-rose-500/15 text-rose-700 border-rose-500/30', dot: 'bg-rose-500' };
    case 'reactivate':
    case 'restore':
      return { icon: RotateCcw, badge: 'bg-amber-500/15 text-amber-700 border-amber-500/30', dot: 'bg-amber-500' };
    case 'price_change':
      return { icon: DollarSign, badge: 'bg-violet-500/15 text-violet-700 border-violet-500/30', dot: 'bg-violet-500' };
    default:
      return { icon: Edit3, badge: 'bg-slate-500/15 text-slate-700 border-slate-500/30', dot: 'bg-slate-500' };
  }
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  onClose,
  documentId,
  documentType,
  documentTitle,
}) => {
  const [events, setEvents] = useState<AuditEventRecord[]>([]);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTooltipId, setActiveTooltipId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !documentId) return;
    let cancelled = false;
    setLoading(true);
    setActiveTooltipId(null);
    getDocumentHistoryAction(documentId, documentType)
      .then((res) => {
        if (!cancelled) {
          setEvents(res.events || []);
          setCreatedAt(res.createdAt || null);
          setClientName(res.clientName || null);
        }
      })
      .catch((err) => {
        console.error('[HistoryDrawer] Failed to load history:', err);
        if (!cancelled) {
          setEvents([]);
          setCreatedAt(null);
          setClientName(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, documentId, documentType]);

  const createdAtDisplay = formatCreationDateFr(createdAt);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[250] flex justify-end"
          onClick={() => setActiveTooltipId(null)}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
          />

          {/* Slide-over panel (Right -> Left) */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-xl bg-white dark:bg-[#121212] text-slate-900 dark:text-slate-100 h-full shadow-2xl border-l border-slate-200 dark:border-white/10 flex flex-col"
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-extrabold tracking-tight truncate">
                      Historique &amp; Traçabilité
                    </h2>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate mt-0.5">
                      {clientName ? `Client : ${clientName}` : (documentTitle || documentId || 'Document')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  aria-label="Fermer l’historique"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {createdAtDisplay && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/20 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Créé le :</span>
                  <span className="font-bold text-blue-700 dark:text-blue-300">{createdAtDisplay}</span>
                </div>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
                  <Clock className="w-6 h-6 animate-spin text-blue-500" />
                  <p className="text-xs font-semibold">Chargement de la chronologie...</p>
                </div>
              ) : events.length === 0 ? (
                <div className="text-center py-16 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-white/10">
                  <History className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    Aucun événement enregistré
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Les prochaines actions effectuées sur cet élément apparaîtront ici dans l’ordre chronologique.
                  </p>
                </div>
              ) : (
                <div className="relative pl-7 space-y-5">
                  <div className="absolute left-[10px] top-3 bottom-3 w-0.5 bg-slate-200 dark:bg-white/10" />
                  {events.map((ev) => {
                    const style = getActionStyle(ev.actionType);
                    const Icon = style.icon;
                    const dt = new Date(ev.timestamp);
                    const isValidDate = !Number.isNaN(dt.getTime()) && dt.getFullYear() > 1970;
                    const dateStr = isValidDate
                      ? dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
                      : 'Date inconnue';
                    const timeStr = isValidDate
                      ? dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                      : '';

                    const nonStatusChanges = (ev.changes || []).filter((c) => c.field !== 'status');
                    const translatedDetails = translateDetailsToFrench(ev.details || '');
                    const showDetails =
                      Boolean(translatedDetails) &&
                      !isRedundantStatusDetails(ev.details || '', ev.previousStatus, ev.newStatus);

                    const roleLabel = ROLE_FR[ev.userRole] || ev.userRole || 'Utilisateur';
                    const isTooltipOpen = activeTooltipId === ev.id;

                    return (
                      <div key={ev.id} className="relative">
                        <span
                          className={`absolute -left-[22px] top-5 w-3 h-3 rounded-full ring-4 ring-white dark:ring-[#121212] ${style.dot}`}
                        />
                        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-white/[0.03] shadow-sm p-5 space-y-3.5 transition-shadow hover:shadow-md">
                          {/* Ligne 1 : Photo de profil + Badge événement + Date & heure */}
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {/* Avatar auteur + Tooltip hover/tap */}
                              <div className="relative group/avatar shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveTooltipId(isTooltipOpen ? null : ev.id);
                                  }}
                                  className="w-9 h-9 rounded-full overflow-hidden border-2 border-white dark:border-zinc-800 shadow-sm bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-extrabold cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  aria-label={`Auteur : ${ev.userName}`}
                                >
                                  {ev.userPhotoUrl ? (
                                    <img
                                      src={ev.userPhotoUrl}
                                      alt={ev.userName}
                                      className="w-full h-full object-cover"
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <span>{getInitials(ev.userName)}</span>
                                  )}
                                </button>

                                {/* Tooltip profil auteur (desktop hover + mobile tap) */}
                                <div
                                  className={`absolute left-0 top-full mt-2 z-30 w-56 rounded-xl bg-slate-900 text-white p-3 shadow-xl border border-white/10 text-xs transition-all duration-150 ${
                                    isTooltipOpen
                                      ? 'opacity-100 pointer-events-auto translate-y-0'
                                      : 'opacity-0 pointer-events-none translate-y-1 group-hover/avatar:opacity-100 group-hover/avatar:pointer-events-auto group-hover/avatar:translate-y-0'
                                  }`}
                                >
                                  <p className="font-bold text-white truncate">{ev.userName}</p>
                                  <div className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                                    <p className="flex items-center gap-1.5">
                                      <Shield className="w-3 h-3 text-blue-400 shrink-0" />
                                      <span>{roleLabel}</span>
                                    </p>
                                    {ev.userPhone && (
                                      <p className="flex items-center gap-1.5">
                                        <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
                                        <span className="font-mono">{ev.userPhone}</span>
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <span
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${style.badge} truncate`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{ev.actionLabel}</span>
                              </span>
                            </div>

                            <div className="text-right shrink-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{dateStr}</p>
                              {timeStr && (
                                <p className="text-[11px] font-mono text-slate-400 mt-0.5">{timeStr}</p>
                              )}
                            </div>
                          </div>

                          {/* Ligne 2 : Ancien statut -> Nouveau statut (en français uniquement) */}
                          {(ev.previousStatus || ev.newStatus) && (
                            <div className="flex items-center gap-2.5 flex-wrap text-xs">
                              {ev.previousStatus && (
                                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 font-bold text-slate-700 dark:text-slate-200">
                                  {translateStatus(ev.previousStatus, 'fr')}
                                </span>
                              )}
                              {ev.previousStatus && ev.newStatus && (
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              {ev.newStatus && (
                                <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 font-bold text-blue-700 dark:text-blue-300">
                                  {translateStatus(ev.newStatus, 'fr')}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Ligne 3 : Description complémentaire (sans répétition de statut) */}
                          {showDetails && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {translatedDetails}
                            </p>
                          )}

                          {nonStatusChanges.length > 0 && (
                            <div className="pt-2 space-y-1.5 border-t border-slate-100 dark:border-white/10">
                              {nonStatusChanges.map((c, idx) => (
                                <div key={`${c.field}-${idx}`} className="text-xs flex items-center justify-between gap-3">
                                  <span className="font-semibold text-slate-500 dark:text-slate-400">{c.label}</span>
                                  <span className="font-mono text-slate-700 dark:text-slate-200 truncate">
                                    {String(c.oldValue ?? '—')} → {String(c.newValue ?? '—')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
