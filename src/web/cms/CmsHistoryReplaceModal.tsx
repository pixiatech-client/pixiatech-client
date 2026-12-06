'use client';

import React, { useState } from 'react';
import { AlertTriangle, Clock, User, Check, X } from 'lucide-react';
import { useCms } from '@/lib/site-web/cms-context';

function formatDateFr(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })} – ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  } catch {
    return iso;
  }
}

export const CmsHistoryReplaceModal: React.FC = () => {
  const { historyReplacePrompt, resolveHistoryReplace } = useCms();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!historyReplacePrompt) return null;

  const versions = historyReplacePrompt.versions;
  const effectiveSelectedId =
    selectedId && versions.some((v) => v.id === selectedId)
      ? selectedId
      : versions[versions.length - 1]?.id ?? null;

  const handleConfirm = async () => {
    if (!effectiveSelectedId || submitting) return;
    setSubmitting(true);
    try {
      await resolveHistoryReplace(effectiveSelectedId);
    } finally {
      setSubmitting(false);
      setSelectedId(null);
    }
  };

  const handleCancel = async () => {
    if (submitting) return;
    setSelectedId(null);
    await resolveHistoryReplace(null);
  };

  return (
    <div
      data-cms-ui
      data-testid="cms-history-replace-modal"
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={() => void handleCancel()}
    >
      <div
        className="w-full max-w-lg bg-[#141412] border border-[#333330] rounded-2xl p-5 shadow-2xl text-[#EDEBE6] flex flex-col gap-4 max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <h3 className="font-mono text-sm font-bold text-white">
              10 / 10 sauvegardes atteintes
            </h3>
            <p className="text-xs text-[#A3A39C] mt-1 leading-relaxed">
              Choisissez l&apos;ancienne sauvegarde à remplacer par cette nouvelle version. Les 9 autres resteront intactes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="p-1 text-[#888] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {versions.map((v, idx) => {
            const num = versions.length - idx;
            const isSelected = v.id === effectiveSelectedId;
            return (
              <button
                key={v.id}
                type="button"
                data-testid={`replace-choice-${v.id}`}
                onClick={() => setSelectedId(v.id)}
                className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  isSelected
                    ? 'bg-[#1D1D1A] border-[color:var(--ui-accent)]'
                    : 'bg-[#0E0E0D] border-[#262623] hover:border-[#3A3A36]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-mono text-xs font-bold text-white">
                    <span>Sauvegarde {num}</span>
                    <span className="text-[11px] font-normal text-[color:var(--ui-accent)] flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDateFr(v.createdAt)}
                    </span>
                  </div>
                  <div className="text-xs text-[#D5D3CD] truncate mt-1">
                    {v.summary?.[0] || 'Sauvegarde enregistrée'}
                  </div>
                  <div className="text-[10px] font-mono text-[#8A8880] flex items-center gap-1 mt-1">
                    <User className="w-3 h-3" />
                    <span>Par {v.author || 'Administrateur'}</span>
                  </div>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                    isSelected
                      ? 'bg-[color:var(--ui-accent)] border-[color:var(--ui-accent)] text-[#080808]'
                      : 'border-[#444]'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262623]">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleCancel()}
            className="px-3.5 py-2 rounded-xl bg-[#222220] hover:bg-[#2C2C28] text-xs font-mono font-bold text-[#D5D3CD] cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!effectiveSelectedId || submitting}
            data-testid="confirm-replace-history-btn"
            onClick={() => void handleConfirm()}
            className="px-4 py-2 rounded-xl bg-[color:var(--ui-accent)] text-[#080808] text-xs font-mono font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Remplacement…' : 'Remplacer et enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
};
