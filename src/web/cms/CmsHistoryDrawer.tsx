'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { History, RotateCcw, X, Clock, User, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useCms } from '@/lib/site-web/cms-context';
import type { CmsPageData } from '@/lib/site-web/cms-types';

interface HistoryVersionItem {
  id: string;
  pageId: string;
  createdAt: string;
  author: string;
  type: 'manual' | 'auto';
  summary?: string[];
  pageData: CmsPageData;
}

interface CmsHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

function formatDateFr(iso: string): string {
  try {
    const d = new Date(iso);
    const datePart = d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart} – ${timePart}`;
  } catch {
    return iso;
  }
}

export const CmsHistoryDrawer: React.FC<CmsHistoryDrawerProps> = ({ open, onClose }) => {
  const { currentPageId, applyRestoredPage } = useCms();
  const [versions, setVersions] = useState<HistoryVersionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadHistory = useCallback(async () => {
    if (!currentPageId) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/site-web/pages/${encodeURIComponent(currentPageId)}/history`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list = Array.isArray(data?.versions) ? (data.versions as HistoryVersionItem[]) : [];
      setVersions(list);
      setSelectedId((prev) => (prev && list.some((v) => v.id === prev) ? prev : list[0]?.id ?? null));
    } catch (err) {
      setStatusMsg({ ok: false, text: `Erreur de chargement : ${(err as Error).message}` });
    } finally {
      setLoading(false);
    }
  }, [currentPageId]);

  useEffect(() => {
    if (open) {
      void loadHistory();
    }
  }, [open, loadHistory]);

  if (!open) return null;

  const selectedIndex = versions.findIndex((v) => v.id === selectedId);
  const selectedVersion = selectedIndex >= 0 ? versions[selectedIndex] : null;
  const selectedNumber = selectedIndex >= 0 ? versions.length - selectedIndex : 0;

  const handleRestorePage = async () => {
    if (!selectedVersion || restoring) return;
    setRestoring(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/site-web/pages/${encodeURIComponent(currentPageId)}/history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionId: selectedVersion.id,
          scope: 'page',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.page) {
        throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
      }
      applyRestoredPage(currentPageId, data.page as CmsPageData);
      setStatusMsg({
        ok: true,
        text: `Sauvegarde ${selectedNumber} restaurée avec succès.`,
      });
      void loadHistory();
    } catch (err) {
      setStatusMsg({ ok: false, text: `Échec de la restauration : ${(err as Error).message}` });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      data-cms-ui
      data-testid="cms-history-drawer"
      className="fixed inset-0 z-[450] flex justify-end bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full bg-[#111110] border-l border-[#2B2B28] text-[#EDEBE6] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2B2B28]">
          <div className="flex items-center gap-3">
            <History className="w-4 h-4 text-[color:var(--ui-accent)]" />
            <div>
              <h2 className="font-mono text-sm font-bold uppercase tracking-wider text-white">
                Historique des modifications
              </h2>
              <p className="font-mono text-[11px] text-[#8A8880]">
                {versions.length} / 10 sauvegardes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'historique"
            className="p-1.5 rounded-lg text-[#888] hover:text-white hover:bg-[#1f1f1d] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {statusMsg && (
          <div
            className={`mx-5 mt-3 px-3 py-2 rounded-lg text-xs font-mono flex items-center gap-2 ${
              statusMsg.ok
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border border-red-500/30 text-red-300'
            }`}
          >
            {statusMsg.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Liste des 10 sauvegardes */}
          <div className="md:w-1/2 border-b md:border-b-0 md:border-r border-[#2B2B28] overflow-y-auto p-4 space-y-2.5">
            {loading && <div className="text-xs font-mono text-[#888] p-2">Chargement…</div>}
            {!loading && versions.length === 0 && (
              <div className="text-xs font-mono text-[#888] p-2 leading-relaxed">
                Aucune sauvegarde enregistrée pour le moment. Une sauvegarde sera créée automatiquement lors de votre prochaine modification enregistrée.
              </div>
            )}
            {versions.map((v, idx) => {
              const active = v.id === selectedId;
              const num = versions.length - idx;
              const isInitial = idx === versions.length - 1 && v.summary?.includes('Version initiale');
              const headline = v.summary?.[0] || (isInitial ? 'Version initiale de la page' : 'Modification enregistrée');
              return (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`history-version-${v.id}`}
                  onClick={() => setSelectedId(v.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1D1D1A] border-[color:var(--ui-accent)]'
                      : 'bg-[#161614] border-[#262623] hover:border-[#3A3A36]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-xs font-bold text-white">
                      {isInitial ? `Sauvegarde ${num} · Version initiale` : `Sauvegarde ${num}`}
                    </span>
                    <span className="font-mono text-[10px] text-[#8A8880]">
                      {v.type === 'auto' ? 'Auto' : 'Manuel'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-[color:var(--ui-accent)] mb-1.5">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{formatDateFr(v.createdAt)}</span>
                  </div>
                  <div className="text-xs text-[#D5D3CD] line-clamp-2 mb-1.5">
                    {headline}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#8A8880]">
                    <User className="w-3 h-3 shrink-0" />
                    <span className="truncate">Par {v.author || 'Administrateur'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Détail & bouton unique de restauration complète */}
          <div className="md:w-1/2 p-5 flex flex-col justify-between overflow-y-auto">
            {!selectedVersion ? (
              <div className="text-xs font-mono text-[#888]">
                Sélectionnez une sauvegarde dans la liste pour afficher le résumé et restaurer la page.
              </div>
            ) : (
              <div className="space-y-5">
                <div className="space-y-1">
                  <div className="font-mono text-xs uppercase tracking-wider text-[color:var(--ui-accent)] font-bold">
                    Sauvegarde {selectedNumber}
                  </div>
                  <div className="font-mono text-sm font-bold text-white">
                    {formatDateFr(selectedVersion.createdAt)}
                  </div>
                  <div className="font-mono text-xs text-[#8A8880]">
                    Par {selectedVersion.author || 'Administrateur'}
                  </div>
                </div>

                <div className="bg-[#161614] border border-[#262623] rounded-xl p-4 space-y-2.5">
                  <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#A3A39C]">
                    Résumé des modifications
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#EDEBE6]">
                    {(selectedVersion.summary && selectedVersion.summary.length > 0
                      ? selectedVersion.summary
                      : ['Version complète enregistrée']
                    ).map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-[color:var(--ui-accent)] mt-0.5">•</span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="text-xs text-[#8A8880] leading-relaxed">
                  La restauration remet toute la page exactement dans son état au moment de cette sauvegarde (textes, photos, sections, éléments et paramètres).
                </p>

                <button
                  type="button"
                  disabled={restoring}
                  data-testid="restore-full-page-btn"
                  onClick={() => void handleRestorePage()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[color:var(--ui-accent)] text-[#080808] font-mono text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer shadow-lg"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{restoring ? 'Restauration en cours…' : 'Restaurer cette sauvegarde'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
