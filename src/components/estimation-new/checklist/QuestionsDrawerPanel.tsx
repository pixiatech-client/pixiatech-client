'use client';

import {AlertCircle, Check, Plus, RefreshCw, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  buildAnsweredChecklistReport,
  cloneQuestionInTemplates,
  cloneSectionInTemplates,
  computeChecklistStats,
  createDefaultChecklistTemplates,
  createEmptyChecklistModeAnswers,
  createEmptyChecklistState,
  filterChecklistSections,
  makeChecklistId,
  normalizeEstimationChecklist,
  type ChecklistCloneTarget,
  type ChecklistImportance,
  type ChecklistInputType,
  type ChecklistMode,
  type ChecklistSectionTemplate,
  type ChecklistTemplatesConfig,
  type EstimationChecklistState,
  type QuestionNoteRecipient,
} from '@/lib/estimation-new/shared/checklist';
import {
  fetchChecklistTemplatesFromServer,
  saveChecklistTemplatesOnServer,
} from '@/lib/estimation-new/utils/permissionsApi';
import {ConfirmModal} from '../ConfirmModal';
import {ChecklistPdfPreviewModal} from './ChecklistPdfPreviewModal';
import {ChecklistSection} from './ChecklistSection';
import {ChecklistToolbar} from './ChecklistToolbar';

interface QuestionsDrawerPanelProps {
  dossierNumber: string;
  dossierMode: ChecklistMode;
  clientCompany: string;
  clientContact?: string;
  clientEmail?: string;
  clientPhone?: string;
  checklist?: EstimationChecklistState;
  isAdmin: boolean;
  readOnly?: boolean;
  onChangeChecklist: (next: EstimationChecklistState) => void;
  onClose: () => void;
}

type PendingDelete =
  | {kind: 'section'; sectionId: string; label: string}
  | {kind: 'question'; sectionId: string; questionId: string; label: string};

export function QuestionsDrawerPanel({
  dossierNumber,
  dossierMode,
  clientCompany,
  clientContact,
  clientEmail,
  clientPhone,
  checklist,
  isAdmin,
  readOnly = false,
  onChangeChecklist,
  onClose,
}: QuestionsDrawerPanelProps) {
  const [templates, setTemplates] = useState<ChecklistTemplatesConfig>(() =>
    createDefaultChecklistTemplates(),
  );
  const [serverCanEdit, setServerCanEdit] = useState<boolean>(isAdmin);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string>('');

  const [activeMode, setActiveMode] = useState<ChecklistMode>(
    () => checklist?.activeMode ?? dossierMode,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [openSectionIds, setOpenSectionIds] = useState<Set<string>>(() => {
    const first = createDefaultChecklistTemplates()[checklist?.activeMode ?? dossierMode][0];
    return first ? new Set([first.id]) : new Set();
  });

  // Admin inline creation states
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [addingQuestionForSection, setAddingQuestionForSection] = useState<string | null>(null);
  const [newQLabel, setNewQLabel] = useState('');
  const [newQImportance, setNewQImportance] = useState<ChecklistImportance>('required');
  const [newQInputType, setNewQInputType] = useState<ChecklistInputType>('none');
  const [newQPlaceholder, setNewQPlaceholder] = useState('');
  const [newQUnit, setNewQUnit] = useState('');
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);

  const canEdit = isAdmin && serverCanEdit;
  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const prevDossierRef = useRef(dossierNumber);

  // Sync activeMode when dossierMode or saved checklist changes, and reset open section when dossier changes
  useEffect(() => {
    const nextMode = checklist?.activeMode ?? dossierMode;
    setActiveMode(nextMode);
    if (prevDossierRef.current !== dossierNumber) {
      prevDossierRef.current = dossierNumber;
      const first = templatesRef.current[nextMode][0];
      setOpenSectionIds(first ? new Set([first.id]) : new Set());
      setAddingSection(false);
      setAddingQuestionForSection(null);
      setEditingQuestionId(null);
      setSearchQuery('');
    }
  }, [dossierNumber, dossierMode, checklist?.activeMode]);

  const loadTemplates = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true);
      setStatusError('');
      try {
        const res = await fetchChecklistTemplatesFromServer();
        if (isCancelled?.()) return;
        setTemplates(res.templates);
        setServerCanEdit(res.canEdit);
        const targetMode = checklist?.activeMode ?? dossierMode;
        const firstSec = res.templates[targetMode][0];
        if (firstSec) {
          setOpenSectionIds((prev) => (prev.size > 0 ? prev : new Set([firstSec.id])));
        }
      } catch (err) {
        if (isCancelled?.()) return;
        setStatusError(
          err instanceof Error
            ? `${err.message} (modèle local affiché)`
            : 'Chargement des questionnaires impossible (modèle local affiché).',
        );
      } finally {
        if (!isCancelled?.()) setLoading(false);
      }
    },
    // Reload when role changes so canEdit and server templates stay in sync
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin],
  );

  useEffect(() => {
    let cancelled = false;
    void loadTemplates(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadTemplates]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 2400);
  };

  const persistTemplates = async (nextTemplates: ChecklistTemplatesConfig, toast?: string) => {
    const prev = templates;
    setTemplates(nextTemplates);
    if (!canEdit) return;
    setSaving(true);
    setStatusError('');
    try {
      const saved = await saveChecklistTemplatesOnServer(nextTemplates);
      setTemplates(saved.templates);
      if (toast) showToast(toast);
    } catch (err) {
      setTemplates(prev);
      setStatusError(
        err instanceof Error ? err.message : 'Impossible d’enregistrer les modifications.',
      );
    } finally {
      setSaving(false);
    }
  };

  const normalizedChecklist = useMemo(
    () => normalizeEstimationChecklist(checklist ?? createEmptyChecklistState(activeMode)),
    [checklist, activeMode],
  );

  const activeSections = templates[activeMode];
  const activeAnswers = normalizedChecklist[activeMode] ?? createEmptyChecklistModeAnswers();

  const filteredSections = useMemo(
    () => filterChecklistSections(activeSections, searchQuery),
    [activeSections, searchQuery],
  );

  const stats = useMemo(
    () => computeChecklistStats(activeSections, activeAnswers),
    [activeSections, activeAnswers],
  );

  const answeredReport = useMemo(
    () => buildAnsweredChecklistReport(activeSections, activeAnswers),
    [activeSections, activeAnswers],
  );

  const answeredCount = useMemo(
    () => answeredReport.reduce((acc, s) => acc + s.questions.length, 0),
    [answeredReport],
  );

  const handleModeChange = (nextMode: ChecklistMode) => {
    setActiveMode(nextMode);
    setAddingSection(false);
    setAddingQuestionForSection(null);
    setEditingQuestionId(null);
    const first = templates[nextMode][0];
    setOpenSectionIds(first ? new Set([first.id]) : new Set());
    onChangeChecklist({
      ...normalizedChecklist,
      activeMode: nextMode,
      updatedAt: new Date().toISOString(),
    });
  };

  const updateAnswers = (
    updater: (prev: typeof activeAnswers) => typeof activeAnswers,
  ) => {
    const nextModeAnswers = updater(activeAnswers);
    onChangeChecklist({
      ...normalizedChecklist,
      activeMode,
      [activeMode]: nextModeAnswers,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleQuestion = (questionId: string, checked: boolean) => {
    updateAnswers((prev) => {
      const existing = prev.answers[questionId];
      const nextAnswers = {...prev.answers};
      const hasNote = Boolean(existing?.note);
      const hasShare = Boolean(existing?.shareWithSupplier || existing?.shareWithForwarder);
      if (!checked && !existing?.value && !hasNote && !hasShare) {
        delete nextAnswers[questionId];
      } else {
        nextAnswers[questionId] = {
          ...(existing ?? {}),
          checked,
        };
      }
      return {...prev, answers: nextAnswers};
    });
  };

  const handleChangeQuestionValue = (questionId: string, value: string) => {
    updateAnswers((prev) => {
      const existing = prev.answers[questionId];
      const nextAnswers = {...prev.answers};
      const hasNote = Boolean(existing?.note);
      const hasShare = Boolean(existing?.shareWithSupplier || existing?.shareWithForwarder);
      if (!value && !existing?.checked && !hasNote && !hasShare) {
        delete nextAnswers[questionId];
      } else {
        const nextEntry = {
          ...(existing ?? {}),
          checked: Boolean(existing?.checked),
        };
        if (value) nextEntry.value = value;
        else delete nextEntry.value;
        nextAnswers[questionId] = nextEntry;
      }
      return {...prev, answers: nextAnswers};
    });
  };

  const handleChangeQuestionNote = (questionId: string, note: string) => {
    updateAnswers((prev) => {
      const existing = prev.answers[questionId];
      const nextAnswers = {...prev.answers};
      const hasShare = Boolean(existing?.shareWithSupplier || existing?.shareWithForwarder);
      if (!note && !existing?.checked && !existing?.value && !hasShare) {
        delete nextAnswers[questionId];
      } else {
        const nextEntry = {
          ...(existing ?? {}),
          checked: Boolean(existing?.checked),
        };
        if (note) nextEntry.note = note;
        else delete nextEntry.note;
        nextAnswers[questionId] = nextEntry;
      }
      return {...prev, answers: nextAnswers};
    });
  };

  const handleChangeQuestionShare = (
    questionId: string,
    recipient: QuestionNoteRecipient,
    shared: boolean,
  ) => {
    updateAnswers((prev) => {
      const existing = prev.answers[questionId];
      const nextAnswers = {...prev.answers};
      const nextEntry = {
        ...(existing ?? {}),
        checked: Boolean(existing?.checked),
      };
      if (recipient === 'supplier') {
        if (shared) nextEntry.shareWithSupplier = true;
        else delete nextEntry.shareWithSupplier;
      } else {
        if (shared) nextEntry.shareWithForwarder = true;
        else delete nextEntry.shareWithForwarder;
      }
      const hasAnyContent =
        nextEntry.checked ||
        Boolean(nextEntry.value) ||
        Boolean(nextEntry.note) ||
        Boolean(nextEntry.shareWithSupplier) ||
        Boolean(nextEntry.shareWithForwarder);
      if (!hasAnyContent) {
        delete nextAnswers[questionId];
      } else {
        nextAnswers[questionId] = nextEntry;
      }
      return {...prev, answers: nextAnswers};
    });
  };

  const handleChangeSectionNote = (sectionId: string, note: string) => {
    updateAnswers((prev) => {
      const nextNotes = {...prev.sectionNotes};
      if (!note) delete nextNotes[sectionId];
      else nextNotes[sectionId] = note;
      return {...prev, sectionNotes: nextNotes};
    });
  };

  const handleToggleSectionOpen = (sectionId: string) => {
    setOpenSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  // Admin CRUD handlers
  const handleAddSection = () => {
    const title = newSectionTitle.trim();
    if (!title || !canEdit) return;
    const newSec: ChecklistSectionTemplate = {
      id: makeChecklistId('sec'),
      title,
      order: templates[activeMode].length,
      questions: [],
    };
    const next: ChecklistTemplatesConfig = {
      ...templates,
      [activeMode]: [...templates[activeMode], newSec],
    };
    setNewSectionTitle('');
    setAddingSection(false);
    setOpenSectionIds((prev) => new Set([...Array.from(prev), newSec.id]));
    void persistTemplates(next, 'Section ajoutée.');
  };

  const handleOpenAddQuestionGlobal = () => {
    const firstOpen = activeSections.find((s) => openSectionIds.has(s.id)) ?? activeSections[0];
    if (!firstOpen) {
      setAddingSection(true);
      return;
    }
    setOpenSectionIds((prev) => new Set([...Array.from(prev), firstOpen.id]));
    setAddingQuestionForSection(firstOpen.id);
    setNewQLabel('');
    setNewQImportance('required');
    setNewQInputType('none');
    setNewQPlaceholder('');
    setNewQUnit('');
  };

  const handleAddQuestion = () => {
    const label = newQLabel.trim();
    if (!label || !addingQuestionForSection || !canEdit) return;
    const targetSecId = addingQuestionForSection;
    const newQId = makeChecklistId('q');
    const next: ChecklistTemplatesConfig = {
      ...templates,
      [activeMode]: templates[activeMode].map((sec) => {
        if (sec.id !== targetSecId) return sec;
        return {
          ...sec,
          questions: [
            ...sec.questions,
            {
              id: newQId,
              label,
              importance: newQImportance,
              scope: activeMode,
              inputType: newQInputType,
              ...(newQInputType !== 'none' && newQPlaceholder.trim()
                ? {inputPlaceholder: newQPlaceholder.trim()}
                : {}),
              ...(newQInputType !== 'none' && newQUnit.trim()
                ? {inputUnit: newQUnit.trim()}
                : {}),
              order: sec.questions.length,
            },
          ],
        };
      }),
    };
    setAddingQuestionForSection(null);
    setNewQLabel('');
    setNewQPlaceholder('');
    setNewQUnit('');
    void persistTemplates(next, 'Question ajoutée.');
  };

  const handleRenameSection = (sectionId: string, title: string) => {
    if (!canEdit) return;
    const next: ChecklistTemplatesConfig = {
      ...templates,
      [activeMode]: templates[activeMode].map((sec) =>
        sec.id === sectionId ? {...sec, title} : sec,
      ),
    };
    void persistTemplates(next, 'Section renommée.');
  };

  const handleCloneSection = (sectionId: string, target: ChecklistCloneTarget) => {
    if (!canEdit) return;
    const res = cloneSectionInTemplates(templates, activeMode, sectionId, target);
    const createdInActive = res.createdSectionIds.find((c) => c.mode === activeMode);
    if (createdInActive) {
      setOpenSectionIds((prev) => new Set([...Array.from(prev), createdInActive.id]));
    }
    const label =
      target === 'here'
        ? 'Section clonée ici.'
        : target === 'other'
          ? `Section clonée dans ${activeMode === 'vente' ? 'Location' : 'Vente'}.`
          : 'Section clonée dans les deux questionnaires.';
    void persistTemplates(res.templates, label);
  };

  const handleSaveQuestionEdit = (
    sectionId: string,
    questionId: string,
    patch: {
      label: string;
      importance: ChecklistImportance;
      scope: 'vente' | 'location' | 'both';
      inputType: ChecklistInputType;
      inputPlaceholder?: string;
      inputUnit?: string;
    },
  ) => {
    if (!canEdit) return;
    const next: ChecklistTemplatesConfig = {
      ...templates,
      [activeMode]: templates[activeMode].map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          questions: sec.questions.map((q) => {
            if (q.id !== questionId) return q;
            return {
              ...q,
              label: patch.label,
              importance: patch.importance,
              scope: patch.scope,
              inputType: patch.inputType,
              inputPlaceholder: patch.inputPlaceholder,
              inputUnit: patch.inputUnit,
            };
          }),
        };
      }),
    };
    void persistTemplates(next, 'Question enregistrée.');
  };

  const handleCloneQuestion = (
    sectionId: string,
    questionId: string,
    target: ChecklistCloneTarget,
  ) => {
    if (!canEdit) return;
    const res = cloneQuestionInTemplates(templates, activeMode, sectionId, questionId, target);
    const createdInActive = res.createdIds.find((c) => c.mode === activeMode);
    if (createdInActive) {
      setOpenSectionIds((prev) => new Set([...Array.from(prev), sectionId]));
      setEditingQuestionId(createdInActive.id);
    }
    const label =
      target === 'here'
        ? 'Question clonée ici (prête à éditer).'
        : target === 'other'
          ? `Question clonée dans ${activeMode === 'vente' ? 'Location' : 'Vente'}.`
          : 'Question clonée dans les deux questionnaires.';
    void persistTemplates(res.templates, label);
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete || !canEdit) return;
    if (pendingDelete.kind === 'section') {
      const next: ChecklistTemplatesConfig = {
        ...templates,
        [activeMode]: templates[activeMode].filter((s) => s.id !== pendingDelete.sectionId),
      };
      void persistTemplates(next, 'Section supprimée.');
    } else {
      const next: ChecklistTemplatesConfig = {
        ...templates,
        [activeMode]: templates[activeMode].map((s) =>
          s.id === pendingDelete.sectionId
            ? {...s, questions: s.questions.filter((q) => q.id !== pendingDelete.questionId)}
            : s,
        ),
      };
      void persistTemplates(next, 'Question supprimée.');
    }
    setPendingDelete(null);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <ChecklistToolbar
        activeMode={activeMode}
        onModeChange={handleModeChange}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        stats={stats}
        answeredCount={answeredCount}
        canEdit={canEdit}
        saving={saving}
        onOpenAddSection={() => {
          setAddingSection(true);
          setAddingQuestionForSection(null);
        }}
        onOpenAddQuestion={handleOpenAddQuestionGlobal}
        onExportPdf={() => setPdfOpen(true)}
        onClose={onClose}
      />

      {/* Feedback banners */}
      {(statusError || toastMsg) && (
        <div className="shrink-0 px-4 pt-2.5">
          {statusError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 leading-snug">{statusError}</span>
              <button
                type="button"
                onClick={() => void loadTemplates()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 transition-colors hover:bg-rose-500/25"
              >
                <RefreshCw className="h-2.5 w-2.5" />
                Réessayer
              </button>
              <button
                type="button"
                onClick={() => setStatusError('')}
                aria-label="Fermer l’alerte"
                className="text-rose-300/80 hover:text-rose-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {toastMsg && !statusError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* Single vertical scroll area — no pagination, no infinite scroll */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {/* Admin inline Add Section */}
        {canEdit && addingSection && (
          <div className="mb-3 rounded-xl border border-orange-500/50 bg-orange-500/[0.06] p-3">
            <p className="text-[11px] font-semibold text-orange-400">
              Nouvelle section ({activeMode === 'vente' ? 'Vente' : 'Location'})
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddSection();
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setAddingSection(false);
                  }
                }}
                placeholder="Ex. Gestion thermique & ventilation"
                className="obs-input h-8.5 min-w-0 flex-1 rounded-lg px-2.5 text-xs"
              />
              <button
                type="button"
                onClick={handleAddSection}
                disabled={!newSectionTitle.trim()}
                className="obs-btn-primary inline-flex h-8.5 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
              <button
                type="button"
                onClick={() => setAddingSection(false)}
                aria-label="Annuler l’ajout de section"
                className="obs-btn inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Admin inline Add Question */}
        {canEdit && addingQuestionForSection && (
          <div className="mb-3 rounded-xl border border-orange-500/50 bg-orange-500/[0.06] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-orange-400">
                Nouvelle question
              </p>
              <button
                type="button"
                onClick={() => setAddingQuestionForSection(null)}
                aria-label="Fermer"
                className="text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <select
              value={addingQuestionForSection}
              onChange={(e) => setAddingQuestionForSection(e.target.value)}
              aria-label="Catégorie cible"
              className="obs-input mt-2 h-8 w-full rounded-lg px-2 text-xs"
            >
              {activeSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>

            <input
              type="text"
              autoFocus
              value={newQLabel}
              onChange={(e) => setNewQLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddQuestion();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setAddingQuestionForSection(null);
                }
              }}
              placeholder="Intitulé de la question…"
              className="obs-input mt-2 h-8.5 w-full rounded-lg px-2.5 text-xs"
            />

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <select
                value={newQImportance}
                onChange={(e) => setNewQImportance(e.target.value as ChecklistImportance)}
                aria-label="Priorité"
                className="obs-input h-8 rounded-lg px-2 text-[11px]"
              >
                <option value="required">Indispensable</option>
                <option value="optional">Optionnel</option>
              </select>
              <select
                value={newQInputType}
                onChange={(e) => setNewQInputType(e.target.value as ChecklistInputType)}
                aria-label="Champ de réponse"
                className="obs-input h-8 rounded-lg px-2 text-[11px]"
              >
                <option value="none">Case seule</option>
                <option value="text">Champ texte</option>
                <option value="number">Champ nombre</option>
              </select>
            </div>

            {newQInputType !== 'none' && (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={newQPlaceholder}
                  onChange={(e) => setNewQPlaceholder(e.target.value)}
                  placeholder="Indication (ex. Ex. 4)"
                  className="obs-input h-8 rounded-lg px-2 text-[11px]"
                />
                <input
                  type="text"
                  value={newQUnit}
                  onChange={(e) => setNewQUnit(e.target.value)}
                  placeholder="Unité (ex. prises)"
                  className="obs-input h-8 rounded-lg px-2 text-[11px]"
                />
              </div>
            )}

            <div className="mt-2.5 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setAddingQuestionForSection(null)}
                className="obs-btn h-7.5 rounded-lg px-2.5 text-[11px] font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleAddQuestion}
                disabled={!newQLabel.trim()}
                className="obs-btn-primary h-7.5 rounded-lg px-3 text-[11px] font-semibold disabled:opacity-50"
              >
                Ajouter la question
              </button>
            </div>
          </div>
        )}

        {loading && activeSections.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--muted)]">
            Chargement du questionnaire…
          </p>
        ) : filteredSections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center">
            <p className="text-xs text-[var(--muted)]">
              Aucune question ne correspond à « {searchQuery} ».
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredSections.map((section) => {
              const isOpen = searchQuery.trim().length > 0 || openSectionIds.has(section.id);
              return (
                <ChecklistSection
                  key={section.id}
                  section={section}
                  activeMode={activeMode}
                  isOpen={isOpen}
                  modeAnswers={activeAnswers}
                  canEdit={canEdit}
                  readOnly={readOnly}
                  editingQuestionId={editingQuestionId}
                  onToggleOpen={() => handleToggleSectionOpen(section.id)}
                  onToggleQuestion={handleToggleQuestion}
                  onChangeQuestionValue={handleChangeQuestionValue}
                  onChangeQuestionNote={handleChangeQuestionNote}
                  onChangeQuestionShare={handleChangeQuestionShare}
                  onChangeSectionNote={(note) => handleChangeSectionNote(section.id, note)}
                  onRenameSection={(title) => handleRenameSection(section.id, title)}
                  onCloneSection={(target) => handleCloneSection(section.id, target)}
                  onRequestDeleteSection={() =>
                    setPendingDelete({
                      kind: 'section',
                      sectionId: section.id,
                      label: section.title,
                    })
                  }
                  onAddQuestionInSection={() => {
                    setOpenSectionIds((prev) => new Set([...Array.from(prev), section.id]));
                    setAddingQuestionForSection(section.id);
                    setAddingSection(false);
                    setNewQLabel('');
                    setNewQImportance('required');
                    setNewQInputType('none');
                    setNewQPlaceholder('');
                    setNewQUnit('');
                  }}
                  onSaveQuestionEdit={(questionId, patch) =>
                    handleSaveQuestionEdit(section.id, questionId, patch)
                  }
                  onCloneQuestion={(questionId, target) =>
                    handleCloneQuestion(section.id, questionId, target)
                  }
                  onRequestDeleteQuestion={(questionId, label) =>
                    setPendingDelete({
                      kind: 'question',
                      sectionId: section.id,
                      questionId,
                      label,
                    })
                  }
                  onClearEditingQuestionId={() => setEditingQuestionId(null)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle footer hint */}
      <div className="shrink-0 border-t border-[var(--line)] bg-slate-900/[0.03] px-4 py-2 text-[10.5px] text-[var(--muted)] dark:bg-black/30">
        {canEdit
          ? 'Réponses liées au devis · Modèle modifiable par l’administrateur'
          : 'Réponses liées au devis · Enregistrez le dossier pour conserver'}
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title={
          pendingDelete?.kind === 'section'
            ? 'Supprimer cette section ?'
            : 'Supprimer cette question ?'
        }
        message={
          pendingDelete?.kind === 'section'
            ? `La section « ${pendingDelete.label} » et toutes ses questions seront retirées du modèle.`
            : `La question « ${pendingDelete?.label ?? ''} » sera retirée du modèle.`
        }
        detail="Cette action met à jour immédiatement le questionnaire pour toute l’équipe."
        confirmLabel="Supprimer"
        variant="danger"
      />

      <ChecklistPdfPreviewModal
        open={pdfOpen}
        payload={{
          dossierNumber,
          clientCompany,
          clientContact,
          clientEmail,
          clientPhone,
          mode: activeMode,
          sections: answeredReport,
          generatedAtIso: new Date().toISOString(),
        }}
        onClose={() => setPdfOpen(false)}
      />
    </div>
  );
}
