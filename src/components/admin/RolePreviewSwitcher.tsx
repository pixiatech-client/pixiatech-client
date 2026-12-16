'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Truck,
  Briefcase,
  Users,
  Eye,
  ChevronDown,
  ArrowLeft,
  Search,
  Headphones,
  LogOut,
  Loader2,
  Layers,
  ExternalLink,
  Check,
} from 'lucide-react';
import { useRolePreview, type PreviewSpaceRole } from '@/contexts/RolePreviewContext';
import {
  getAssistanceOverviewAction,
  listAssistanceTargetsAction,
  type AssistanceCategoryOverview,
  type AssistanceTargetAccount,
} from '@/app/admin/actions';
import type { AssistanceTargetType } from '@/lib/assistance-session';

const SPACE_LABELS: Record<PreviewSpaceRole, string> = {
  admin: 'Administrateur',
  fournisseur: 'Fournisseur',
  commercial: 'Commercial',
  user: 'Utilisateur',
};

const CATEGORY_VISUALS: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; color: string; bg: string }
> = {
  admin: { icon: ShieldCheck, color: 'text-rose-500', bg: 'bg-rose-500/10' },
  fournisseur: { icon: Truck, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  commercial: { icon: Briefcase, color: 'text-blue-500', bg: 'bg-blue-500/10' },
  client: { icon: Users, color: 'text-violet-500', bg: 'bg-violet-500/10' },
};

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'U').substring(0, 2).toUpperCase();
}

const DEFAULT_CATEGORIES: AssistanceCategoryOverview[] = [
  { id: 'admin', targetType: 'admin', label: 'Administrateurs', subtitle: '0 connecté • 0 inscrit', count: 0, connectedCount: 0 },
  { id: 'fournisseur', targetType: 'fournisseur', label: 'Fournisseurs', subtitle: '0 connecté • 0 inscrit', count: 0, connectedCount: 0 },
  { id: 'commercial', targetType: 'commercial', label: 'Commerciaux', subtitle: '0 connecté • 0 inscrit', count: 0, connectedCount: 0 },
  { id: 'client', targetType: 'client', label: 'Utilisateurs / Clients', subtitle: '0 connecté • 0 inscrit', count: 0, connectedCount: 0 },
];

export function RolePreviewSwitcher() {
  const {
    canPreviewSpaces,
    previewRole,
    isPreviewActive,
    assistanceSession,
    isAssistanceLoading,
    switchPreviewSpace,
    startAssistance,
    exitPreview,
  } = useRolePreview();

  const [open, setOpen] = useState(false);
  const [categories, setCategories] = useState<AssistanceCategoryOverview[]>(DEFAULT_CATEGORIES);
  const [loadingOverview, setLoadingOverview] = useState(false);

  // Single open accordion category ID
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [accountsCache, setAccountsCache] = useState<Record<string, AssistanceTargetAccount[]>>({});
  const [loadingCatId, setLoadingCatId] = useState<string | null>(null);
  const [searchByCat, setSearchByCat] = useState<Record<string, string>>({});
  const [limitByCat, setLimitByCat] = useState<Record<string, number>>({});
  const [confirmTarget, setConfirmTarget] = useState<{
    account: AssistanceTargetAccount;
    categoryLabel: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setConfirmTarget(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  // Fetch real category counts whenever menu opens
  useEffect(() => {
    if (!open || !canPreviewSpaces) return;
    let cancelled = false;
    setLoadingOverview(true);
    getAssistanceOverviewAction()
      .then((res) => {
        if (!cancelled && res.length > 0) setCategories(res);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingOverview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, canPreviewSpaces]);

  const handleToggleCategory = async (cat: AssistanceCategoryOverview) => {
    setConfirmTarget(null);
    if (expandedCatId === cat.id) {
      setExpandedCatId(null);
      return;
    }
    setExpandedCatId(cat.id);

    if (!accountsCache[cat.id]) {
      setLoadingCatId(cat.id);
      try {
        const customRoleId = cat.id.startsWith('role:') ? cat.id.replace('role:', '') : undefined;
        const list = await listAssistanceTargetsAction(cat.targetType, customRoleId);
        setAccountsCache((prev) => ({ ...prev, [cat.id]: list }));
      } catch {
        setAccountsCache((prev) => ({ ...prev, [cat.id]: [] }));
      } finally {
        setLoadingCatId(null);
      }
    }
  };

  if (!canPreviewSpaces) return null;

  const activeId: PreviewSpaceRole = previewRole || 'admin';

  return (
    <div ref={containerRef} className="relative flex items-center gap-2">
      {isPreviewActive && !assistanceSession && (
        <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold">
          <Eye className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="whitespace-nowrap">
            Mode prévisualisation : {SPACE_LABELS[activeId]}
          </span>
          <button
            type="button"
            onClick={exitPreview}
            className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3 h-3" />
            Retour à l&apos;administration
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Prévisualiser / assister un compte"
        className={`flex items-center gap-1.5 h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer shadow-sm ${
          assistanceSession
            ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
            : isPreviewActive
            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
            : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
        }`}
      >
        {assistanceSession ? (
          <Headphones className="w-4 h-4 shrink-0 text-rose-600" />
        ) : (
          <Eye className={`w-4 h-4 shrink-0 ${isPreviewActive ? 'text-amber-600' : 'text-blue-600'}`} />
        )}
        <span className="hidden sm:inline whitespace-nowrap">
          {assistanceSession ? `Assistance : ${assistanceSession.targetName}` : SPACE_LABELS[activeId]}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-[140] w-[min(94vw,410px)] rounded-2xl bg-white dark:bg-[#141414] border border-gray-200 dark:border-white/10 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-gray-100 dark:border-white/10 bg-slate-50/90 dark:bg-white/5 flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Prévisualiser / assister un compte
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Sélectionner un espace ou un compte existant.
              </p>
            </div>
            {loadingOverview && <Loader2 className="w-4 h-4 animate-spin text-blue-500 shrink-0" />}
          </div>

          {/* Confirmation modal bar inside dropdown */}
          {confirmTarget && (
            <div className="p-3.5 bg-blue-50 dark:bg-blue-500/15 border-b border-blue-200 dark:border-blue-500/30 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <Headphones className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs">
                  <p className="font-extrabold text-slate-900 dark:text-white">
                    Démarrer le mode assistance ?
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Compte : <strong>{confirmTarget.account.name}</strong> ({confirmTarget.categoryLabel})
                    {confirmTarget.account.email ? ` — ${confirmTarget.account.email}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={isAssistanceLoading}
                  onClick={async () => {
                    const ok = await startAssistance(
                      confirmTarget.account.id,
                      confirmTarget.account.targetType
                    );
                    if (ok) {
                      setConfirmTarget(null);
                      setOpen(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  {isAssistanceLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Confirmer l&apos;accès
                </button>
              </div>
            </div>
          )}

          {/* Accordion Categories */}
          <div className="p-2.5 space-y-2 max-h-[70vh] overflow-y-auto">
            {categories.map((cat) => {
              const vis = CATEGORY_VISUALS[cat.targetType] || {
                icon: Layers,
                color: 'text-amber-500',
                bg: 'bg-amber-500/10',
              };
              const Icon = vis.icon;
              const isExpanded = expandedCatId === cat.id;
              const isLoadingList = loadingCatId === cat.id;
              const rawList = accountsCache[cat.id] || [];
              const q = (searchByCat[cat.id] || '').trim().toLowerCase();
              const filteredList = q
                ? rawList.filter((a) =>
                    [a.name, a.email, a.companyName || '', a.id, a.phone || '']
                      .join(' ')
                      .toLowerCase()
                      .includes(q)
                  )
                : rawList;
              const visibleLimit = limitByCat[cat.id] || 20;
              const visibleItems = filteredList.slice(0, visibleLimit);
              const spaceRoleToOpen: PreviewSpaceRole =
                cat.targetType === 'client' ? 'user' : cat.targetType;

              return (
                <div
                  key={cat.id}
                  className="rounded-xl border border-gray-200/80 dark:border-white/10 overflow-hidden bg-white dark:bg-[#1a1a1a]"
                >
                  {/* Accordion Header */}
                  <button
                    type="button"
                    onClick={() => void handleToggleCategory(cat)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg ${vis.bg} flex items-center justify-center shrink-0`}>
                        <Icon className={`w-4 h-4 ${vis.color}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {cat.label}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {cat.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        title={`${cat.connectedCount} connecté(s) actuellement`}
                        className={`h-6 px-2 rounded-full text-[10px] font-black inline-flex items-center gap-1 ${
                          cat.connectedCount > 0
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-500/10 text-slate-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            cat.connectedCount > 0 ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {cat.connectedCount}
                      </span>
                      <span
                        title={`${cat.count} compte(s) inscrit(s) au total`}
                        className="min-w-[26px] h-6 px-2 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[11px] font-black inline-flex items-center justify-center"
                      >
                        {cat.count}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {/* Accordion Body */}
                  {isExpanded && (
                    <div className="border-t border-gray-100 dark:border-white/10 p-3 space-y-2.5 bg-slate-50/50 dark:bg-black/20">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchByCat[cat.id] || ''}
                            onChange={(e) =>
                              setSearchByCat((prev) => ({ ...prev, [cat.id]: e.target.value }))
                            }
                            placeholder="Rechercher par nom, e-mail, ID..."
                            className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#121212] text-[11px] text-slate-900 dark:text-white outline-none focus:border-blue-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            switchPreviewSpace(spaceRoleToOpen);
                            setOpen(false);
                          }}
                          title={`Ouvrir l'espace ${cat.label}`}
                          className="h-8 px-2.5 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#121212] text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Espace
                        </button>
                      </div>

                      {isLoadingList ? (
                        <div className="flex items-center justify-center py-5 gap-2 text-xs text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                          Chargement...
                        </div>
                      ) : visibleItems.length === 0 ? (
                        <p className="text-center py-4 text-[11px] text-slate-400">
                          Aucun compte disponible.
                        </p>
                      ) : (
                        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                          {visibleItems.map((acc) => {
                            const isCurrent = assistanceSession?.targetId === acc.id;
                            return (
                              <div
                                key={acc.id}
                                onClick={() =>
                                  !isCurrent && setConfirmTarget({ account: acc, categoryLabel: cat.label })
                                }
                                className={`p-2 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
                                  isCurrent
                                    ? 'bg-emerald-500/10 border-emerald-500/30'
                                    : 'bg-white dark:bg-[#161616] border-gray-100 dark:border-white/10 hover:border-blue-300 dark:hover:border-blue-500/40 cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="relative w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-blue-500 to-indigo-600 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                                    {acc.photoURL ? (
                                      <img
                                        src={acc.photoURL}
                                        alt={acc.name}
                                        className="w-full h-full object-cover"
                                        referrerPolicy="no-referrer"
                                      />
                                    ) : (
                                      <span>{getInitials(acc.name)}</span>
                                    )}
                                    <span
                                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white ${
                                        acc.isConnected ? 'bg-emerald-500' : 'bg-slate-400'
                                      }`}
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                                      {acc.name}
                                    </p>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                      {acc.email || acc.id}
                                    </p>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span
                                        className={`text-[9px] font-bold ${
                                          acc.isConnected ? 'text-emerald-600' : 'text-slate-400'
                                        }`}
                                      >
                                        {acc.isConnected ? '● Connecté' : '○ Déconnecté'}
                                      </span>
                                      {acc.lastActiveAt && (
                                        <span className="text-[9px] text-slate-400">
                                          • {new Date(acc.lastActiveAt).toLocaleDateString('fr-FR')}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <span
                                  className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-bold ${
                                    isCurrent
                                      ? 'bg-emerald-500/20 text-emerald-700'
                                      : 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300'
                                  }`}
                                >
                                  {isCurrent ? 'Actif' : 'Assister'}
                                </span>
                              </div>
                            );
                          })}

                          {filteredList.length > visibleLimit && (
                            <button
                              type="button"
                              onClick={() =>
                                setLimitByCat((prev) => ({ ...prev, [cat.id]: visibleLimit + 20 }))
                              }
                              className="w-full py-1.5 text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                            >
                              Afficher plus ({filteredList.length - visibleLimit} restants)
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {isPreviewActive && (
            <div className="p-2.5 border-t border-gray-100 dark:border-white/10 bg-amber-50/70 dark:bg-amber-500/10">
              <button
                type="button"
                onClick={() => {
                  exitPreview();
                  setOpen(false);
                }}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Retour à l&apos;administration
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Permanent Assistance Mode banner (when assisting a specific user) or
 * Preview Mode banner (mobile / external route).
 */
export function RolePreviewBanner() {
  const {
    canPreviewSpaces,
    previewRole,
    isPreviewActive,
    assistanceSession,
    isAssistanceLoading,
    switchPreviewSpace,
    stopAssistance,
    exitPreview,
  } = useRolePreview();

  if (!canPreviewSpaces || (!isPreviewActive && !assistanceSession)) return null;

  if (assistanceSession) {
    return (
      <div className="sticky top-0 w-full bg-rose-600 text-white px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 z-[150] shadow-lg border-b border-rose-700">
        <div className="flex items-center gap-2.5 min-w-0">
          <Headphones className="w-4 h-4 shrink-0 animate-pulse" />
          <span className="truncate">
            MODE ASSISTANCE — Vous intervenez sur le compte de :{' '}
            <strong className="underline underline-offset-2">{assistanceSession.targetName}</strong>
            {assistanceSession.targetEmail ? ` (${assistanceSession.targetEmail})` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isAssistanceLoading}
            onClick={() => void stopAssistance()}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5" />
            Quitter le mode assistance
          </button>
          <button
            type="button"
            disabled={isAssistanceLoading}
            onClick={exitPreview}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Retour à l&apos;administration
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-full bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 z-[90] shadow-md ${
        previewRole !== 'user' ? 'lg:hidden' : 'sticky top-0'
      }`}
    >
      <div className="flex items-center gap-2">
        <Eye className="w-4 h-4 shrink-0" />
        <span>Mode prévisualisation : {SPACE_LABELS[previewRole || 'admin']}</span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <select
          aria-label="Changer d'espace"
          value={previewRole || 'admin'}
          onChange={(e) => switchPreviewSpace(e.target.value as PreviewSpaceRole)}
          className="px-2.5 py-1 rounded-lg bg-white/90 text-slate-900 text-[11px] font-bold border border-amber-700/20 outline-none cursor-pointer"
        >
          <option value="admin">Espace administrateur</option>
          <option value="fournisseur">Espace fournisseur</option>
          <option value="commercial">Espace commercial</option>
          <option value="user">Espace utilisateur / client</option>
        </select>
        <button
          type="button"
          onClick={exitPreview}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 text-[11px] font-bold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Retour à l&apos;administration
        </button>
      </div>
    </div>
  );
}

const TARGET_LABEL: Record<AssistanceTargetType, { title: string; singular: string }> = {
  admin: { title: 'Sélectionner un administrateur à assister', singular: 'administrateur' },
  fournisseur: { title: 'Sélectionner un fournisseur à assister', singular: 'fournisseur' },
  commercial: { title: 'Sélectionner un commercial à assister', singular: 'commercial' },
  client: { title: 'Sélectionner un client à assister', singular: 'client' },
};

/**
 * Accordion account selector rendered inside each previewed space so the admin
 * can search any existing account and enter their real account.
 */
export function AssistanceAccountSelector({
  targetType,
  defaultExpanded = true,
}: {
  targetType: AssistanceTargetType;
  defaultExpanded?: boolean;
}) {
  const { canPreviewSpaces, assistanceSession, isAssistanceLoading, startAssistance } =
    useRolePreview();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [accounts, setAccounts] = useState<AssistanceTargetAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!canPreviewSpaces) return;
    let cancelled = false;
    setLoading(true);
    listAssistanceTargetsAction(targetType)
      .then((res) => {
        if (!cancelled) setAccounts(res);
      })
      .catch(() => {
        if (!cancelled) setAccounts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canPreviewSpaces, targetType]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) =>
      [a.name, a.email, a.companyName || '', a.id, a.phone || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [accounts, search]);

  if (!canPreviewSpaces) return null;

  const labels = TARGET_LABEL[targetType];

  return (
    <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-500/20 bg-white dark:bg-[#141414] shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 bg-blue-50/70 dark:bg-blue-500/10 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Headphones className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              {labels.title}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {assistanceSession?.targetType === targetType
                ? `Compte actif : ${assistanceSession.targetName}`
                : `${accounts.length} compte(s) disponible(s)`}
            </p>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {expanded && (
        <div className="p-4 space-y-3 border-t border-slate-100 dark:border-white/10">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Rechercher un ${labels.singular} par nom, e-mail ou identifiant...`}
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-6 text-xs text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
              Chargement des comptes...
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-center py-4 text-xs text-slate-400">
              Aucun compte trouvé.
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5 border border-slate-100 dark:border-white/10 rounded-xl">
              {filtered.map((acc) => {
                const isSelected = selectedId === acc.id;
                const isCurrent = assistanceSession?.targetId === acc.id;
                return (
                  <div
                    key={acc.id}
                    onClick={() => setSelectedId(acc.id)}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected || isCurrent
                        ? 'bg-blue-50 dark:bg-blue-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {acc.name}
                        {acc.companyName && acc.companyName !== acc.name ? ` — ${acc.companyName}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {acc.email || acc.id} {acc.phone ? `• ${acc.phone}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isAssistanceLoading || isCurrent}
                      onClick={(e) => {
                        e.stopPropagation();
                        void startAssistance(acc.id, targetType);
                      }}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 cursor-default'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {isCurrent ? 'Compte actif' : 'Accéder à ce compte'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
