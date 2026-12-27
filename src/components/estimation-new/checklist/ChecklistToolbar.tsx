'use client';

import {FileDown, FolderPlus, ListPlus, Plus, Search, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {ChecklistMode, ChecklistStats} from '@/lib/estimation-new/shared/checklist';

interface ChecklistToolbarProps {
  activeMode: ChecklistMode;
  onModeChange: (mode: ChecklistMode) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  stats: ChecklistStats;
  answeredCount: number;
  canEdit: boolean;
  saving?: boolean;
  onOpenAddSection: () => void;
  onOpenAddQuestion: () => void;
  onExportPdf: () => void;
  onClose: () => void;
}

export function ChecklistToolbar({
  activeMode,
  onModeChange,
  searchQuery,
  onSearchChange,
  stats,
  answeredCount,
  canEdit,
  saving = false,
  onOpenAddSection,
  onOpenAddQuestion,
  onExportPdf,
  onClose,
}: ChecklistToolbarProps) {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [addMenuOpen]);

  const progressPct = stats.total > 0 ? Math.round((stats.checked / stats.total) * 100) : 0;

  return (
    <div className="shrink-0 border-b border-[var(--line)] px-4 py-3.5">
      {/* Row 1: Title + actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-[var(--ink)]">
            Questions à poser
          </h2>
          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--muted)]">
            {stats.checked}/{stats.total} cochées ·{' '}
            <span
              className={
                stats.requiredChecked === stats.requiredTotal && stats.requiredTotal > 0
                  ? 'text-emerald-400'
                  : 'text-orange-400'
              }
            >
              {stats.requiredChecked}/{stats.requiredTotal} indispensables
            </span>
            {saving && <span className="ml-2 text-[var(--muted)]">· Enregistrement…</span>}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canEdit && (
            <div ref={addMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAddMenuOpen((v) => !v)}
                title="Ajouter une section ou une question"
                aria-label="Ajouter une section ou une question"
                aria-expanded={addMenuOpen}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/50 bg-orange-500/15 text-orange-400 transition-colors hover:bg-orange-500/25 hover:text-orange-300"
              >
                <Plus className="h-4 w-4" />
              </button>
              {addMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-50 mt-1.5 w-52 overflow-hidden rounded-xl border border-[var(--line)] bg-white p-1 shadow-2xl dark:bg-[#14141a]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onOpenAddQuestion();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--ink)] transition-colors hover:bg-white/[0.08]"
                  >
                    <ListPlus className="h-3.5 w-3.5 text-orange-400" />
                    Ajouter une question
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onOpenAddSection();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--ink)] transition-colors hover:bg-white/[0.08]"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-orange-400" />
                    Ajouter une section
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onExportPdf}
            title="Exporter en PDF les réponses choisies"
            aria-label="Exporter en PDF"
            className="obs-btn inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5 text-orange-400" />
            <span>PDF{answeredCount > 0 ? ` (${answeredCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Fermer le volet Questions à poser"
            aria-label="Fermer le volet Questions à poser"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Progress line */}
      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.08]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-orange-500 to-emerald-400 transition-[width] duration-300"
          style={{width: `${progressPct}%`}}
        />
      </div>

      {/* Row 2: Vente / Location switcher + Search */}
      <div className="mt-3 flex flex-col gap-2">
        <div
          role="tablist"
          aria-label="Questionnaire Vente ou Location"
          className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-slate-900/[0.04] p-1 dark:bg-black/30"
        >
          {(['vente', 'location'] as const).map((mode) => {
            const active = activeMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onModeChange(mode)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? 'border border-orange-500/60 bg-orange-500/15 text-orange-400 shadow-sm'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {mode === 'vente' ? 'Vente' : 'Location'}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher une question…"
            aria-label="Rechercher une question"
            className="obs-input h-8.5 w-full rounded-lg pl-8 pr-7 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Effacer la recherche"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
