'use client';

import {Check, ChevronDown, Copy, Pencil, Plus, Trash2, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  CHECKLIST_MODE_LABELS,
  getOppositeChecklistMode,
  type ChecklistCloneTarget,
  type ChecklistImportance,
  type ChecklistInputType,
  type ChecklistMode,
  type ChecklistModeAnswers,
  type ChecklistScope,
  type ChecklistSectionTemplate,
  type QuestionNoteRecipient,
} from '@/lib/estimation-new/shared/checklist';
import {ChecklistQuestionRow} from './ChecklistQuestionRow';

interface ChecklistSectionProps {
  section: ChecklistSectionTemplate;
  activeMode: ChecklistMode;
  isOpen: boolean;
  modeAnswers: ChecklistModeAnswers;
  canEdit: boolean;
  readOnly: boolean;
  editingQuestionId: string | null;
  onToggleOpen: () => void;
  onToggleQuestion: (questionId: string, checked: boolean) => void;
  onChangeQuestionValue: (questionId: string, value: string) => void;
  onChangeQuestionNote: (questionId: string, note: string) => void;
  onChangeQuestionShare: (
    questionId: string,
    recipient: QuestionNoteRecipient,
    shared: boolean,
  ) => void;
  onChangeSectionNote: (note: string) => void;
  onRenameSection: (title: string) => void;
  onCloneSection: (target: ChecklistCloneTarget) => void;
  onRequestDeleteSection: () => void;
  onAddQuestionInSection: () => void;
  onSaveQuestionEdit: (
    questionId: string,
    patch: {
      label: string;
      importance: ChecklistImportance;
      scope: ChecklistScope;
      inputType: ChecklistInputType;
      inputPlaceholder?: string;
      inputUnit?: string;
    },
  ) => void;
  onCloneQuestion: (questionId: string, target: ChecklistCloneTarget) => void;
  onRequestDeleteQuestion: (questionId: string, label: string) => void;
  onClearEditingQuestionId: () => void;
}

export function ChecklistSection({
  section,
  activeMode,
  isOpen,
  modeAnswers,
  canEdit,
  readOnly,
  editingQuestionId,
  onToggleOpen,
  onToggleQuestion,
  onChangeQuestionValue,
  onChangeQuestionNote,
  onChangeQuestionShare,
  onChangeSectionNote,
  onRenameSection,
  onCloneSection,
  onRequestDeleteSection,
  onAddQuestionInSection,
  onSaveQuestionEdit,
  onCloneQuestion,
  onRequestDeleteQuestion,
  onClearEditingQuestionId,
}: ChecklistSectionProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(section.title);
  const [cloneMenuOpen, setCloneMenuOpen] = useState(false);
  const cloneRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingTitle) {
      setDraftTitle(section.title);
      const t = window.setTimeout(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      }, 20);
      return () => window.clearTimeout(t);
    }
  }, [editingTitle, section.title]);

  useEffect(() => {
    if (!cloneMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (cloneRef.current && !cloneRef.current.contains(e.target as Node)) {
        setCloneMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCloneMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [cloneMenuOpen]);

  const checkedCount = section.questions.filter(
    (q) => Boolean(modeAnswers.answers[q.id]?.checked),
  ).length;
  const note = modeAnswers.sectionNotes[section.id] ?? '';
  const otherMode = getOppositeChecklistMode(activeMode);

  const commitTitle = () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    onRenameSection(trimmed);
    setEditingTitle(false);
  };

  return (
    <section
      className={`relative rounded-xl border transition-colors focus-within:z-20 ${
        cloneMenuOpen ? 'z-30' : 'z-0'
      } ${
        isOpen
          ? 'border-orange-500/55 bg-white/[0.025]'
          : 'border-[var(--line)] bg-white/[0.015] hover:border-orange-500/35'
      }`}
    >
      {/* Header */}
      <div className="flex items-center gap-1.5 px-3 py-2.5">
        {editingTitle && canEdit ? (
          <div className="flex flex-1 items-center gap-1.5">
            <input
              ref={titleInputRef}
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditingTitle(false);
                }
              }}
              aria-label="Nom de la section"
              className="obs-input h-7.5 min-w-0 flex-1 rounded-lg px-2 text-xs font-semibold"
            />
            <button
              type="button"
              onClick={commitTitle}
              aria-label="Enregistrer le nom de la section"
              className="obs-btn-primary inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditingTitle(false)}
              aria-label="Annuler"
              className="obs-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleOpen}
            aria-expanded={isOpen}
            className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[12.5px] font-semibold text-[var(--ink)]">
                {section.title}
              </span>
              <span
                className={`shrink-0 text-[10.5px] font-medium tabular-nums ${
                  checkedCount > 0 && checkedCount === section.questions.length
                    ? 'text-emerald-400'
                    : 'text-[var(--muted)]'
                }`}
              >
                {checkedCount}/{section.questions.length}
              </span>
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-orange-400 transition-transform duration-200 ${
                isOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        )}

        {canEdit && !editingTitle && (
          <div className="flex shrink-0 items-center gap-0.5 border-l border-[var(--line)] pl-1.5">
            <button
              type="button"
              onClick={onAddQuestionInSection}
              title="Ajouter une question dans cette section"
              aria-label="Ajouter une question dans cette section"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] hover:bg-white/[0.08] hover:text-orange-400"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="Renommer la section"
              aria-label="Renommer la section"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] hover:bg-white/[0.08] hover:text-[var(--ink)]"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <div ref={cloneRef} className="relative">
              <button
                type="button"
                onClick={() => setCloneMenuOpen((v) => !v)}
                title="Cloner la section"
                aria-label="Cloner la section"
                aria-expanded={cloneMenuOpen}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] hover:bg-white/[0.08] hover:text-orange-400"
              >
                <Copy className="h-3 w-3" />
              </button>
              {cloneMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-xl border border-[var(--line)] bg-white p-1 shadow-2xl dark:bg-[#14141a]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCloneMenuOpen(false);
                      onCloneSection('here');
                    }}
                    className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--ink)] hover:bg-white/[0.08]"
                  >
                    Cloner ici ({CHECKLIST_MODE_LABELS[activeMode]})
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCloneMenuOpen(false);
                      onCloneSection('other');
                    }}
                    className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--ink)] hover:bg-white/[0.08]"
                  >
                    Cloner dans {CHECKLIST_MODE_LABELS[otherMode]}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCloneMenuOpen(false);
                      onCloneSection('both');
                    }}
                    className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-orange-400 hover:bg-orange-500/10"
                  >
                    Cloner dans les deux
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onRequestDeleteSection}
              title="Supprimer la section"
              aria-label="Supprimer la section"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] hover:bg-rose-500/15 hover:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Collapsible body */}
      {isOpen && (
        <div className="border-t border-[var(--line)] px-2.5 pb-3 pt-2">
          {section.questions.length === 0 ? (
            <p className="px-1.5 py-2 text-xs text-[var(--muted)]">
              Aucune question dans cette section.
            </p>
          ) : (
            <div className="space-y-1">
              {section.questions.map((q) => (
                <ChecklistQuestionRow
                  key={q.id}
                  question={q}
                  activeMode={activeMode}
                  answer={modeAnswers.answers[q.id]}
                  canEdit={canEdit}
                  readOnly={readOnly}
                  initialEditing={editingQuestionId === q.id}
                  onToggleChecked={(checked) => onToggleQuestion(q.id, checked)}
                  onChangeValue={(value) => onChangeQuestionValue(q.id, value)}
                  onChangeNote={(note) => onChangeQuestionNote(q.id, note)}
                  onChangeShare={(recipient, shared) =>
                    onChangeQuestionShare(q.id, recipient, shared)
                  }
                  onSaveEdit={(patch) => onSaveQuestionEdit(q.id, patch)}
                  onClone={(target) => onCloneQuestion(q.id, target)}
                  onRequestDelete={() => onRequestDeleteQuestion(q.id, q.label)}
                  onCancelInitialEdit={onClearEditingQuestionId}
                />
              ))}
            </div>
          )}

          {/* Free notes per section */}
          <div className="mt-2.5 border-t border-[var(--line)] pt-2.5 px-1">
            <label className="block text-[10.5px] font-medium text-[var(--muted)]">
              Notes — {section.title}
            </label>
            <textarea
              value={note}
              disabled={readOnly}
              onChange={(e) => onChangeSectionNote(e.target.value)}
              rows={2}
              placeholder="Ajouter une précision libre pour cette catégorie…"
              className="obs-input mt-1 w-full resize-y rounded-lg px-2.5 py-1.5 text-xs leading-relaxed"
            />
          </div>
        </div>
      )}
    </section>
  );
}
