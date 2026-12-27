'use client';

import {Check, Copy, Pencil, StickyNote, Trash2, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  CHECKLIST_IMPORTANCE_LABELS,
  CHECKLIST_MODE_LABELS,
  CHECKLIST_SCOPE_LABELS,
  formatQuestionNoteDestination,
  getOppositeChecklistMode,
  type ChecklistCloneTarget,
  type ChecklistImportance,
  type ChecklistInputType,
  type ChecklistMode,
  type ChecklistQuestionAnswer,
  type ChecklistQuestionTemplate,
  type ChecklistScope,
  type QuestionNoteRecipient,
} from '@/lib/estimation-new/shared/checklist';

interface ChecklistQuestionRowProps {
  question: ChecklistQuestionTemplate;
  activeMode: ChecklistMode;
  answer?: ChecklistQuestionAnswer;
  canEdit: boolean;
  readOnly: boolean;
  initialEditing?: boolean;
  onToggleChecked: (checked: boolean) => void;
  onChangeValue: (value: string) => void;
  onChangeNote: (note: string) => void;
  onChangeShare: (recipient: QuestionNoteRecipient, shared: boolean) => void;
  onSaveEdit: (patch: {
    label: string;
    importance: ChecklistImportance;
    scope: ChecklistScope;
    inputType: ChecklistInputType;
    inputPlaceholder?: string;
    inputUnit?: string;
  }) => void;
  onClone: (target: ChecklistCloneTarget) => void;
  onRequestDelete: () => void;
  onCancelInitialEdit?: () => void;
}

export function ChecklistQuestionRow({
  question,
  activeMode,
  answer,
  canEdit,
  readOnly,
  initialEditing = false,
  onToggleChecked,
  onChangeValue,
  onChangeNote,
  onChangeShare,
  onSaveEdit,
  onClone,
  onRequestDelete,
  onCancelInitialEdit,
}: ChecklistQuestionRowProps) {
  const [editing, setEditing] = useState(initialEditing);
  const [noteOpen, setNoteOpen] = useState(false);
  const [cloneMenuOpen, setCloneMenuOpen] = useState(false);
  const cloneRef = useRef<HTMLDivElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [draftLabel, setDraftLabel] = useState(question.label);
  const [draftImportance, setDraftImportance] = useState<ChecklistImportance>(question.importance);
  const [draftScope, setDraftScope] = useState<ChecklistScope>(question.scope);
  const [draftInputType, setDraftInputType] = useState<ChecklistInputType>(question.inputType);
  const [draftPlaceholder, setDraftPlaceholder] = useState(question.inputPlaceholder ?? '');
  const [draftUnit, setDraftUnit] = useState(question.inputUnit ?? '');

  useEffect(() => {
    if (initialEditing) {
      setEditing(true);
    }
  }, [initialEditing]);

  useEffect(() => {
    if (editing) {
      setDraftLabel(question.label);
      setDraftImportance(question.importance);
      setDraftScope(question.scope);
      setDraftInputType(question.inputType);
      setDraftPlaceholder(question.inputPlaceholder ?? '');
      setDraftUnit(question.inputUnit ?? '');
      const t = window.setTimeout(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      }, 20);
      return () => window.clearTimeout(t);
    }
  }, [editing, question]);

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

  const checked = Boolean(answer?.checked);
  const value = answer?.value ?? '';
  const note = answer?.note ?? '';
  const hasNote = note.trim().length > 0;
  const hasValue = value.trim().length > 0;
  const shareWithSupplier = Boolean(answer?.shareWithSupplier);
  const shareWithForwarder = Boolean(answer?.shareWithForwarder);
  const isShared = shareWithSupplier || shareWithForwarder;
  const hasSendableContent = checked || hasValue || hasNote;
  const destinationLabel = formatQuestionNoteDestination(shareWithSupplier, shareWithForwarder);
  const otherMode = getOppositeChecklistMode(activeMode);

  const toggleNoteOpen = () => {
    setNoteOpen((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => noteInputRef.current?.focus(), 20);
      }
      return next;
    });
  };

  const handleSave = () => {
    const trimmed = draftLabel.trim();
    if (!trimmed) return;
    onSaveEdit({
      label: trimmed,
      importance: draftImportance,
      scope: draftScope,
      inputType: draftInputType,
      inputPlaceholder: draftInputType !== 'none' ? draftPlaceholder.trim() || undefined : undefined,
      inputUnit: draftInputType !== 'none' ? draftUnit.trim() || undefined : undefined,
    });
    setEditing(false);
    onCancelInitialEdit?.();
  };

  if (editing && canEdit) {
    return (
      <div className="rounded-xl border border-orange-500/45 bg-orange-500/[0.06] p-3">
        <input
          ref={editInputRef}
          type="text"
          value={draftLabel}
          onChange={(e) => setDraftLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditing(false);
              onCancelInitialEdit?.();
            }
          }}
          placeholder="Intitulé de la question"
          className="obs-input h-8.5 w-full rounded-lg px-2.5 text-xs"
        />

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          <select
            value={draftImportance}
            onChange={(e) => setDraftImportance(e.target.value as ChecklistImportance)}
            aria-label="Importance"
            className="obs-input h-8 rounded-lg px-2 text-[11px]"
          >
            <option value="required">Indispensable</option>
            <option value="optional">Optionnel</option>
          </select>
          <select
            value={draftScope}
            onChange={(e) => setDraftScope(e.target.value as ChecklistScope)}
            aria-label="Portée Vente ou Location"
            className="obs-input h-8 rounded-lg px-2 text-[11px]"
          >
            <option value="vente">Vente</option>
            <option value="location">Location</option>
            <option value="both">Les deux</option>
          </select>
          <select
            value={draftInputType}
            onChange={(e) => setDraftInputType(e.target.value as ChecklistInputType)}
            aria-label="Champ de réponse"
            className="obs-input h-8 rounded-lg px-2 text-[11px]"
          >
            <option value="none">Case seule</option>
            <option value="text">Texte</option>
            <option value="number">Nombre</option>
          </select>
        </div>

        {draftInputType !== 'none' && (
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={draftPlaceholder}
              onChange={(e) => setDraftPlaceholder(e.target.value)}
              placeholder="Indication (ex. Ex. 4)"
              className="obs-input h-8 rounded-lg px-2 text-[11px]"
            />
            <input
              type="text"
              value={draftUnit}
              onChange={(e) => setDraftUnit(e.target.value)}
              placeholder="Unité (ex. prises, kW)"
              className="obs-input h-8 rounded-lg px-2 text-[11px]"
            />
          </div>
        )}

        <div className="mt-2.5 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              onCancelInitialEdit?.();
            }}
            className="obs-btn inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium"
          >
            <X className="h-3 w-3" />
            Annuler
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!draftLabel.trim()}
            className="obs-btn-primary inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-50"
          >
            <Check className="h-3 w-3" />
            Valider
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group relative rounded-lg border px-2.5 py-2 transition-colors focus-within:z-30 ${
        cloneMenuOpen ? 'z-40' : 'z-0'
      } ${
        checked
          ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
          : 'border-transparent hover:border-[var(--line)] hover:bg-white/[0.03]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {/* Simple square checkbox (no switch) */}
        <label className="relative mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            checked={checked}
            disabled={readOnly}
            onChange={(e) => onToggleChecked(e.target.checked)}
            className="peer sr-only"
            aria-label={question.label}
          />
          <span
            className={`flex h-4.5 w-4.5 items-center justify-center rounded-[5px] border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500/60 ${
              checked
                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                : 'border-orange-500/70 bg-transparent text-transparent group-hover:border-orange-400'
            } ${readOnly ? 'opacity-60' : ''}`}
          >
            <Check className="h-3.5 w-3.5 stroke-[3]" />
          </span>
        </label>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => onToggleChecked(!checked)}
              className={`min-w-0 flex-1 rounded text-left text-xs leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 ${
                checked ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)] group-hover:text-[var(--ink)]'
              }`}
            >
              {question.label}
            </button>

            <div className="flex shrink-0 items-center gap-0.5 opacity-85 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={toggleNoteOpen}
                title={
                  hasNote
                    ? isShared
                      ? `Note (${destinationLabel}) — ouvrir ou replier`
                      : 'Note interne — ouvrir ou replier'
                    : 'Ajouter une note à cette question'
                }
                aria-label={
                  hasNote ? `Note pour : ${question.label}` : `Ajouter une note pour : ${question.label}`
                }
                aria-expanded={noteOpen}
                className={`relative inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 ${
                  noteOpen
                    ? 'bg-orange-500/15 text-orange-400'
                    : hasNote
                      ? isShared
                        ? 'text-sky-400 hover:bg-sky-500/15 hover:text-sky-300'
                        : 'text-amber-400 hover:bg-amber-500/15 hover:text-amber-300'
                      : 'text-[var(--muted)] hover:bg-white/[0.08] hover:text-[var(--ink)]'
                }`}
              >
                <StickyNote className="h-3 w-3" />
                {hasNote && (
                  <span
                    aria-hidden="true"
                    className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${
                      isShared ? 'bg-sky-400' : 'bg-amber-400'
                    }`}
                  />
                )}
              </button>

              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    title="Modifier la question"
                    aria-label="Modifier la question"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] hover:bg-white/[0.08] hover:text-[var(--ink)]"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <div ref={cloneRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setCloneMenuOpen((v) => !v)}
                      title="Cloner la question"
                      aria-label="Cloner la question"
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
                            onClone('here');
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
                            onClone('other');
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
                            onClone('both');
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
                    onClick={onRequestDelete}
                    title="Supprimer la question"
                    aria-label="Supprimer la question"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted)] hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Meta markers + inline optional value field */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <span
              className={`text-[10px] font-semibold tracking-wide uppercase ${
                question.importance === 'required' ? 'text-orange-400' : 'text-[var(--muted)]'
              }`}
            >
              {question.importance === 'required' ? '● ' : '○ '}
              {CHECKLIST_IMPORTANCE_LABELS[question.importance]}
            </span>

            <span className="text-[10px] text-[var(--muted)]" aria-hidden="true">
              ·
            </span>

            <span className="text-[10px] font-medium text-[var(--ink-soft)]">
              {CHECKLIST_SCOPE_LABELS[question.scope]}
            </span>

            {isShared && (
              <span
                title={
                  hasSendableContent
                    ? `Réponse partagée avec : ${destinationLabel}`
                    : 'Partage coché mais vide — rien ne sera transmis tant que la question n’a ni coche, ni valeur, ni note.'
                }
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                  !hasSendableContent
                    ? 'border-amber-500/45 bg-amber-500/12 text-amber-300'
                    : shareWithSupplier && shareWithForwarder
                      ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300'
                      : shareWithSupplier
                        ? 'border-sky-500/45 bg-sky-500/12 text-sky-300'
                        : 'border-violet-500/45 bg-violet-500/12 text-violet-300'
                }`}
              >
                {destinationLabel}
                {!hasSendableContent ? ' · vide' : ''}
              </span>
            )}

            {hasNote && (
              <button
                type="button"
                onClick={toggleNoteOpen}
                className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 transition-colors hover:bg-amber-500/15"
              >
                <StickyNote className="h-2.5 w-2.5" aria-hidden="true" />
                Note
              </button>
            )}

            {question.inputType !== 'none' && (
              <div className="ml-auto flex items-center gap-1">
                <input
                  type={question.inputType === 'number' ? 'number' : 'text'}
                  value={value}
                  disabled={readOnly}
                  onChange={(e) => onChangeValue(e.target.value)}
                  placeholder={question.inputPlaceholder ?? 'Valeur…'}
                  aria-label={`Valeur pour : ${question.label}`}
                  className={`obs-input h-7 rounded-md px-2 text-[11px] tabular-nums ${
                    question.inputType === 'number' ? 'w-20' : 'w-32'
                  }`}
                />
                {question.inputUnit && (
                  <span className="text-[10px] text-[var(--muted)]">{question.inputUnit}</span>
                )}
              </div>
            )}
          </div>

          {/* Direct sharing checkboxes on the question row (independent of note text) */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <label
              className={`inline-flex items-center gap-1.5 text-[10.5px] ${
                readOnly
                  ? 'cursor-not-allowed text-[var(--muted)]/60'
                  : shareWithSupplier
                    ? 'cursor-pointer font-medium text-sky-300'
                    : 'cursor-pointer text-[var(--muted)] hover:text-[var(--ink-soft)]'
              }`}
            >
              <input
                type="checkbox"
                checked={shareWithSupplier}
                disabled={readOnly}
                onChange={(e) => onChangeShare('supplier', e.target.checked)}
                aria-label={`Partager avec le fournisseur : ${question.label}`}
                className="h-3.5 w-3.5 rounded border-slate-500 accent-sky-500"
              />
              <span>Partager avec le fournisseur</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 text-[10.5px] ${
                readOnly
                  ? 'cursor-not-allowed text-[var(--muted)]/60'
                  : shareWithForwarder
                    ? 'cursor-pointer font-medium text-violet-300'
                    : 'cursor-pointer text-[var(--muted)] hover:text-[var(--ink-soft)]'
              }`}
            >
              <input
                type="checkbox"
                checked={shareWithForwarder}
                disabled={readOnly}
                onChange={(e) => onChangeShare('forwarder', e.target.checked)}
                aria-label={`Partager avec le transitaire : ${question.label}`}
                className="h-3.5 w-3.5 rounded border-slate-500 accent-violet-500"
              />
              <span>Partager avec le transitaire</span>
            </label>
          </div>

          {/* Collapsible per-question note (optional; sharing is controlled on the row) */}
          {noteOpen && (
            <div
              className={`mt-2 rounded-lg border p-2.5 ${
                isShared
                  ? 'border-sky-500/35 bg-sky-500/[0.05]'
                  : 'border-orange-500/25 bg-black/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-medium text-[var(--ink-soft)]">
                  Note optionnelle sur cette question
                </span>
                {isShared && (
                  <span className="text-[10px] font-semibold text-sky-300">
                    {destinationLabel}
                  </span>
                )}
              </div>

              <textarea
                ref={noteInputRef}
                value={note}
                disabled={readOnly}
                onChange={(e) => onChangeNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setNoteOpen(false);
                  }
                }}
                rows={2}
                placeholder="Précision utile pour cette question (interne par défaut)…"
                aria-label={`Note pour : ${question.label}`}
                className="obs-input mt-1.5 w-full resize-y rounded-md px-2 py-1.5 text-xs leading-relaxed"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
