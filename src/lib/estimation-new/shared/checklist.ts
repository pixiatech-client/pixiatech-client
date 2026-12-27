export type ChecklistMode = 'vente' | 'location';
export type ChecklistScope = 'vente' | 'location' | 'both';
export type ChecklistImportance = 'required' | 'optional';
export type ChecklistInputType = 'none' | 'text' | 'number';
export type ChecklistCloneTarget = 'here' | 'other' | 'both';

export interface ChecklistQuestionTemplate {
  id: string;
  label: string;
  importance: ChecklistImportance;
  scope: ChecklistScope;
  inputType: ChecklistInputType;
  inputPlaceholder?: string;
  inputUnit?: string;
  order: number;
}

export interface ChecklistSectionTemplate {
  id: string;
  title: string;
  order: number;
  questions: ChecklistQuestionTemplate[];
}

export interface ChecklistTemplatesConfig {
  vente: ChecklistSectionTemplate[];
  location: ChecklistSectionTemplate[];
  updatedAt?: string;
}

export type QuestionNoteRecipient = 'supplier' | 'forwarder';

export interface ChecklistQuestionAnswer {
  checked: boolean;
  value?: string;
  note?: string;
  shareWithSupplier?: boolean;
  shareWithForwarder?: boolean;
}

export interface SharedQuestionNote {
  questionId: string;
  sectionId?: string;
  sectionTitle?: string;
  label: string;
  checked?: boolean;
  value?: string;
  unit?: string;
  note?: string;
}

export interface SharedQuestionNotesPreviewItem extends SharedQuestionNote {
  shareWithSupplier: boolean;
  shareWithForwarder: boolean;
  hasSendableContent: boolean;
}

export interface SharedQuestionSectionGroup {
  sectionId: string;
  sectionTitle: string;
  items: SharedQuestionNote[];
}

export interface ChecklistModeAnswers {
  answers: Record<string, ChecklistQuestionAnswer>;
  sectionNotes: Record<string, string>;
}

export interface EstimationChecklistState {
  activeMode?: ChecklistMode;
  vente: ChecklistModeAnswers;
  location: ChecklistModeAnswers;
  updatedAt?: string;
}

export interface ChecklistStats {
  total: number;
  checked: number;
  requiredTotal: number;
  requiredChecked: number;
}

export interface AnsweredChecklistQuestion {
  id: string;
  label: string;
  importance: ChecklistImportance;
  scope: ChecklistScope;
  checked: boolean;
  value: string;
  unit?: string;
  note?: string;
  shareWithSupplier?: boolean;
  shareWithForwarder?: boolean;
}

export interface AnsweredChecklistSection {
  id: string;
  title: string;
  note: string;
  questions: AnsweredChecklistQuestion[];
}

export const CHECKLIST_SCOPE_LABELS: Record<ChecklistScope, string> = {
  vente: 'Vente',
  location: 'Location',
  both: 'Les deux',
};

export const CHECKLIST_IMPORTANCE_LABELS: Record<ChecklistImportance, string> = {
  required: 'Indispensable',
  optional: 'Optionnel',
};

export const CHECKLIST_MODE_LABELS: Record<ChecklistMode, string> = {
  vente: 'Vente',
  location: 'Location',
};

export function formatQuestionNoteDestination(
  shareWithSupplier?: boolean,
  shareWithForwarder?: boolean,
): string {
  const sup = Boolean(shareWithSupplier);
  const fwd = Boolean(shareWithForwarder);
  if (sup && fwd) return 'Fournisseur & Transitaire';
  if (sup) return 'Fournisseur';
  if (fwd) return 'Transitaire';
  return 'Interne';
}

const MAX_SECTIONS = 40;
const MAX_QUESTIONS_PER_SECTION = 80;
const MAX_LABEL_LENGTH = 260;
const MAX_TITLE_LENGTH = 100;
const MAX_UNIT_LENGTH = 24;
const MAX_PLACEHOLDER_LENGTH = 80;
const MAX_NOTE_LENGTH = 2000;
const MAX_VALUE_LENGTH = 200;

interface SeedQuestion {
  id: string;
  label: string;
  importance: ChecklistImportance;
  scope: ChecklistScope;
  inputType: ChecklistInputType;
  inputPlaceholder?: string;
  inputUnit?: string;
}

interface SeedSection {
  id: string;
  title: string;
  questions: SeedQuestion[];
}

const BASE_SEED_SECTIONS: SeedSection[] = [
  {
    id: 'sec-power',
    title: 'Alimentation électrique',
    questions: [
      {
        id: 'q-power-16a',
        label: 'Nombre de prises 16 A dédiées disponibles à proximité',
        importance: 'required',
        scope: 'both',
        inputType: 'number',
        inputPlaceholder: 'Ex. 2',
        inputUnit: 'prises',
      },
      {
        id: 'q-power-kw',
        label: 'Puissance électrique disponible / compteur sur site',
        importance: 'required',
        scope: 'both',
        inputType: 'number',
        inputPlaceholder: 'Ex. 6',
        inputUnit: 'kW',
      },
      {
        id: 'q-power-32a',
        label: 'Arrivée triphasée 32 A ou P17 présente (gros écrans)',
        importance: 'optional',
        scope: 'location',
        inputType: 'text',
        inputPlaceholder: 'Ex. P17 32A à 15 m',
      },
      {
        id: 'q-power-distance',
        label: 'Distance entre le tableau électrique et l’écran',
        importance: 'required',
        scope: 'both',
        inputType: 'number',
        inputPlaceholder: 'Ex. 10',
        inputUnit: 'm',
      },
      {
        id: 'q-power-dedicated',
        label: 'Ligne électrique protégée dédiée prévue (sans partage micro-ondes / frigo)',
        importance: 'required',
        scope: 'vente',
        inputType: 'none',
      },
    ],
  },
  {
    id: 'sec-video',
    title: 'Source vidéo et connectique',
    questions: [
      {
        id: 'q-video-source',
        label: 'Type de source vidéo client (PC HDMI, régie SDI, player autonome, USB)',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. HDMI 2.0 / SDI',
      },
      {
        id: 'q-video-inputs',
        label: 'Nombre de sources à afficher / commuter simultanément',
        importance: 'optional',
        scope: 'location',
        inputType: 'number',
        inputPlaceholder: 'Ex. 2',
        inputUnit: 'sources',
      },
      {
        id: 'q-video-cable-length',
        label: 'Longueur de câblage entre la régie / source et l’écran',
        importance: 'required',
        scope: 'both',
        inputType: 'number',
        inputPlaceholder: 'Ex. 15',
        inputUnit: 'm',
      },
      {
        id: 'q-video-processor',
        label: 'Processeur vidéo / scaler fourni ou déjà existant chez le client',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. NovaStar VX1000',
      },
    ],
  },
  {
    id: 'sec-content',
    title: 'Contenu et format',
    questions: [
      {
        id: 'q-content-resolution',
        label: 'Résolution / format du contenu prévu (16:9, vertical, bandeau)',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. 1920×1080',
      },
      {
        id: 'q-content-usage',
        label: 'Type de contenu (vidéos HD, présentations texte, vitrine retail, live)',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Boucle vidéo 4K',
      },
      {
        id: 'q-content-cms',
        label: 'Logiciel de diffusion / CMS à distance souhaité par le client',
        importance: 'optional',
        scope: 'vente',
        inputType: 'none',
      },
      {
        id: 'q-content-testfile',
        label: 'Média de test fourni avant l’événement pour validation',
        importance: 'optional',
        scope: 'location',
        inputType: 'none',
      },
    ],
  },
  {
    id: 'sec-audio',
    title: 'Sonorisation',
    questions: [
      {
        id: 'q-audio-needed',
        label: 'Diffusion sonore nécessaire avec l’écran',
        importance: 'optional',
        scope: 'both',
        inputType: 'none',
      },
      {
        id: 'q-audio-system',
        label: 'Sonorisation déjà présente sur le lieu (XLR / jack) ou à prévoir',
        importance: 'optional',
        scope: 'location',
        inputType: 'text',
        inputPlaceholder: 'Ex. Régie son XLR',
      },
    ],
  },
  {
    id: 'sec-network',
    title: 'Réseau et streaming',
    questions: [
      {
        id: 'q-net-rj45',
        label: 'Prise réseau RJ45 filaire disponible à l’emplacement de l’écran',
        importance: 'required',
        scope: 'vente',
        inputType: 'none',
      },
      {
        id: 'q-net-rj45-loc',
        label: 'Connexion Internet filaire / 4G nécessaire pour le direct',
        importance: 'optional',
        scope: 'location',
        inputType: 'text',
        inputPlaceholder: 'Ex. RJ45 100 Mb/s',
      },
      {
        id: 'q-net-streaming',
        label: 'Streaming / visioconférence prévu pendant l’événement',
        importance: 'optional',
        scope: 'location',
        inputType: 'none',
      },
      {
        id: 'q-net-remote',
        label: 'Accès réseau distant autorisé par la DSI (monitoring / mises à jour)',
        importance: 'optional',
        scope: 'vente',
        inputType: 'none',
      },
    ],
  },
  {
    id: 'sec-access',
    title: 'Accès et logistique',
    questions: [
      {
        id: 'q-access-floor',
        label: 'Étage d’installation et présence d’un monte-charge / ascenseur',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. RDC / 2e avec asc.',
      },
      {
        id: 'q-access-door',
        label: 'Largeur minimale des portes / couloirs sur le passage des flight-cases',
        importance: 'required',
        scope: 'both',
        inputType: 'number',
        inputPlaceholder: 'Ex. 90',
        inputUnit: 'cm',
      },
      {
        id: 'q-access-parking',
        label: 'Accès camion / zone de livraison et autorisation de stationnement',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Quai livr. jusqu’à 10h',
      },
      {
        id: 'q-access-storage',
        label: 'Espace de stockage sur place pour les flight-cases vides',
        importance: 'optional',
        scope: 'location',
        inputType: 'none',
      },
    ],
  },
  {
    id: 'sec-safety',
    title: 'Sécurité et stabilité',
    questions: [
      {
        id: 'q-safety-mount',
        label: 'Mode de pose confirmé (mural, totems, structure alu, accroche plafond)',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Fixation murale béton',
      },
      {
        id: 'q-safety-wall',
        label: 'Nature du mur / sol porteur vérifiée (béton, placo, parquet, enrobé)',
        importance: 'required',
        scope: 'vente',
        inputType: 'text',
        inputPlaceholder: 'Ex. Béton armé',
      },
      {
        id: 'q-safety-ballast',
        label: 'Lestage / résistance au vent et indice IP65 (si extérieur)',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Ext. IP65 + lest 400 kg',
      },
      {
        id: 'q-safety-public',
        label: 'Zone d’accès public / barrières de sécurité autour de la structure',
        importance: 'optional',
        scope: 'location',
        inputType: 'none',
      },
    ],
  },
  {
    id: 'sec-schedule',
    title: 'Horaires et personnel',
    questions: [
      {
        id: 'q-sched-install',
        label: 'Créneau d’accès pour le montage / l’installation',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Veille 14h–18h',
      },
      {
        id: 'q-sched-show',
        label: 'Dates et horaires d’exploitation / d’ouverture au public',
        importance: 'required',
        scope: 'location',
        inputType: 'text',
        inputPlaceholder: 'Ex. 12–14 juin, 9h–20h',
      },
      {
        id: 'q-sched-tech',
        label: 'Technicien sur place (permanence / régie) demandé',
        importance: 'optional',
        scope: 'location',
        inputType: 'number',
        inputPlaceholder: 'Ex. 1',
        inputUnit: 'pers.',
      },
      {
        id: 'q-sched-contact',
        label: 'Interlocuteur technique sur site (nom et téléphone)',
        importance: 'required',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Marc · 06 12...',
      },
    ],
  },
  {
    id: 'sec-testing',
    title: 'Tests et démontage',
    questions: [
      {
        id: 'q-test-rehearsal',
        label: 'Créneau de tests vidéo / répétition générale validé',
        importance: 'required',
        scope: 'location',
        inputType: 'text',
        inputPlaceholder: 'Ex. J-1 à 17h',
      },
      {
        id: 'q-test-training',
        label: 'Formation prise en main du client prévue à la réception',
        importance: 'required',
        scope: 'vente',
        inputType: 'none',
      },
      {
        id: 'q-test-dismantle',
        label: 'Horaire impératif de démontage / reprise du matériel',
        importance: 'required',
        scope: 'location',
        inputType: 'text',
        inputPlaceholder: 'Ex. Dimanche dès 22h',
      },
      {
        id: 'q-test-warranty',
        label: 'Conditions de maintenance / dalles de secours (spare) expliquées',
        importance: 'optional',
        scope: 'vente',
        inputType: 'none',
      },
    ],
  },
  {
    id: 'sec-visit',
    title: 'À confirmer via photos ou visite technique',
    questions: [
      {
        id: 'q-visit-photos',
        label: 'Photos de l’emplacement et du tableau électrique demandées au client',
        importance: 'required',
        scope: 'both',
        inputType: 'none',
      },
      {
        id: 'q-visit-recul',
        label: 'Distance de recul / angle de vue mesuré ou à vérifier sur place',
        importance: 'optional',
        scope: 'both',
        inputType: 'number',
        inputPlaceholder: 'Ex. 6',
        inputUnit: 'm',
      },
      {
        id: 'q-visit-brightness',
        label: 'Exposition plein soleil / baies vitrées à évaluer en visite technique',
        importance: 'optional',
        scope: 'both',
        inputType: 'none',
      },
      {
        id: 'q-visit-date',
        label: 'Visite technique programmée',
        importance: 'optional',
        scope: 'both',
        inputType: 'text',
        inputPlaceholder: 'Ex. Mardi 10h',
      },
    ],
  },
];

function buildDefaultModeSections(mode: ChecklistMode): ChecklistSectionTemplate[] {
  return BASE_SEED_SECTIONS.map((sec, sIdx) => ({
    id: sec.id,
    title: sec.title,
    order: sIdx,
    questions: sec.questions
      .filter((q) => q.scope === 'both' || q.scope === mode)
      .map((q, qIdx) => ({
        id: q.id,
        label: q.label,
        importance: q.importance,
        scope: q.scope,
        inputType: q.inputType,
        ...(q.inputPlaceholder ? {inputPlaceholder: q.inputPlaceholder} : {}),
        ...(q.inputUnit ? {inputUnit: q.inputUnit} : {}),
        order: qIdx,
      })),
  }));
}

export function createDefaultChecklistTemplates(): ChecklistTemplatesConfig {
  return {
    vente: buildDefaultModeSections('vente'),
    location: buildDefaultModeSections('location'),
  };
}

export function createEmptyChecklistModeAnswers(): ChecklistModeAnswers {
  return {
    answers: {},
    sectionNotes: {},
  };
}

export function createEmptyChecklistState(activeMode?: ChecklistMode): EstimationChecklistState {
  return {
    ...(activeMode ? {activeMode} : {}),
    vente: createEmptyChecklistModeAnswers(),
    location: createEmptyChecklistModeAnswers(),
  };
}

export function getOppositeChecklistMode(mode: ChecklistMode): ChecklistMode {
  return mode === 'vente' ? 'location' : 'vente';
}

export function makeChecklistId(prefix: 'sec' | 'q'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`;
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeQuestion(raw: unknown, fallbackOrder: number): ChecklistQuestionTemplate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = cleanString(obj.id, 80);
  const label = cleanString(obj.label, MAX_LABEL_LENGTH);
  if (!id || !label) return null;
  const importance: ChecklistImportance =
    obj.importance === 'required' ? 'required' : 'optional';
  const scope: ChecklistScope =
    obj.scope === 'vente' || obj.scope === 'location' || obj.scope === 'both'
      ? obj.scope
      : 'both';
  const inputType: ChecklistInputType =
    obj.inputType === 'text' || obj.inputType === 'number' ? obj.inputType : 'none';
  const inputPlaceholder = cleanString(obj.inputPlaceholder, MAX_PLACEHOLDER_LENGTH);
  const inputUnit = cleanString(obj.inputUnit, MAX_UNIT_LENGTH);
  const order = typeof obj.order === 'number' && Number.isFinite(obj.order) ? obj.order : fallbackOrder;
  return {
    id,
    label,
    importance,
    scope,
    inputType,
    ...(inputPlaceholder ? {inputPlaceholder} : {}),
    ...(inputUnit ? {inputUnit} : {}),
    order,
  };
}

function normalizeSectionList(raw: unknown): ChecklistSectionTemplate[] | null {
  if (!Array.isArray(raw)) return null;
  const sections: ChecklistSectionTemplate[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && sections.length < MAX_SECTIONS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = cleanString(obj.id, 80);
    const title = cleanString(obj.title, MAX_TITLE_LENGTH);
    if (!id || !title || seenIds.has(id)) continue;
    seenIds.add(id);
    const rawQuestions = Array.isArray(obj.questions) ? obj.questions : [];
    const seenQIds = new Set<string>();
    const questions: ChecklistQuestionTemplate[] = [];
    for (let j = 0; j < rawQuestions.length && questions.length < MAX_QUESTIONS_PER_SECTION; j++) {
      const q = normalizeQuestion(rawQuestions[j], j);
      if (!q || seenQIds.has(q.id)) continue;
      seenQIds.add(q.id);
      questions.push({...q, order: questions.length});
    }
    sections.push({
      id,
      title,
      order: sections.length,
      questions,
    });
  }
  return sections;
}

export function normalizeChecklistTemplates(raw: unknown): ChecklistTemplatesConfig {
  const defaults = createDefaultChecklistTemplates();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  const vente = normalizeSectionList(obj.vente) ?? defaults.vente;
  const location = normalizeSectionList(obj.location) ?? defaults.location;
  const updatedAt = cleanString(obj.updatedAt, 64);
  return {
    vente,
    location,
    ...(updatedAt ? {updatedAt} : {}),
  };
}

function normalizeModeAnswers(raw: unknown): ChecklistModeAnswers {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyChecklistModeAnswers();
  }
  const obj = raw as Record<string, unknown>;
  const answers: Record<string, ChecklistQuestionAnswer> = {};
  if (obj.answers && typeof obj.answers === 'object' && !Array.isArray(obj.answers)) {
    for (const [k, v] of Object.entries(obj.answers as Record<string, unknown>)) {
      const key = cleanString(k, 80);
      if (!key || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const entry = v as Record<string, unknown>;
      const checked = Boolean(entry.checked);
      const value = typeof entry.value === 'string' ? entry.value.slice(0, MAX_VALUE_LENGTH) : '';
      const rawNote = typeof entry.note === 'string' ? entry.note.slice(0, MAX_NOTE_LENGTH) : '';
      const hasNote = rawNote.trim().length > 0;
      const shareWithSupplier = Boolean(entry.shareWithSupplier);
      const shareWithForwarder = Boolean(entry.shareWithForwarder);
      if (checked || value || hasNote || shareWithSupplier || shareWithForwarder) {
        answers[key] = {
          checked,
          ...(value ? {value} : {}),
          ...(hasNote ? {note: rawNote} : {}),
          ...(shareWithSupplier ? {shareWithSupplier: true} : {}),
          ...(shareWithForwarder ? {shareWithForwarder: true} : {}),
        };
      }
    }
  }
  const sectionNotes: Record<string, string> = {};
  if (obj.sectionNotes && typeof obj.sectionNotes === 'object' && !Array.isArray(obj.sectionNotes)) {
    for (const [k, v] of Object.entries(obj.sectionNotes as Record<string, unknown>)) {
      const key = cleanString(k, 80);
      if (!key || typeof v !== 'string') continue;
      const note = v.slice(0, MAX_NOTE_LENGTH);
      if (note) sectionNotes[key] = note;
    }
  }
  return {answers, sectionNotes};
}

export function normalizeEstimationChecklist(raw: unknown): EstimationChecklistState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyChecklistState();
  }
  const obj = raw as Record<string, unknown>;
  const activeMode: ChecklistMode | undefined =
    obj.activeMode === 'vente' || obj.activeMode === 'location' ? obj.activeMode : undefined;
  const updatedAt = cleanString(obj.updatedAt, 64);
  return {
    ...(activeMode ? {activeMode} : {}),
    vente: normalizeModeAnswers(obj.vente),
    location: normalizeModeAnswers(obj.location),
    ...(updatedAt ? {updatedAt} : {}),
  };
}

function reindexSections(sections: ChecklistSectionTemplate[]): ChecklistSectionTemplate[] {
  return sections.map((sec, sIdx) => ({
    ...sec,
    order: sIdx,
    questions: sec.questions.map((q, qIdx) => ({...q, order: qIdx})),
  }));
}

function insertQuestionIntoTargetMode(
  sections: ChecklistSectionTemplate[],
  sourceSection: ChecklistSectionTemplate,
  questionToInsert: ChecklistQuestionTemplate,
  insertAfterQuestionId?: string,
): ChecklistSectionTemplate[] {
  const byIdIdx = sections.findIndex((s) => s.id === sourceSection.id);
  const byTitleIdx =
    byIdIdx === -1
      ? sections.findIndex((s) => s.title.toLowerCase() === sourceSection.title.toLowerCase())
      : -1;
  const targetIdx = byIdIdx !== -1 ? byIdIdx : byTitleIdx;

  if (targetIdx === -1) {
    const newSection: ChecklistSectionTemplate = {
      id: sourceSection.id,
      title: sourceSection.title,
      order: sections.length,
      questions: [{...questionToInsert, order: 0}],
    };
    return reindexSections([...sections, newSection]);
  }

  return reindexSections(
    sections.map((sec, idx) => {
      if (idx !== targetIdx) return sec;
      const copy = [...sec.questions];
      const afterIdx = insertAfterQuestionId
        ? copy.findIndex((q) => q.id === insertAfterQuestionId)
        : -1;
      if (afterIdx !== -1) {
        copy.splice(afterIdx + 1, 0, questionToInsert);
      } else {
        copy.push(questionToInsert);
      }
      return {...sec, questions: copy};
    }),
  );
}

export function cloneQuestionInTemplates(
  templates: ChecklistTemplatesConfig,
  sourceMode: ChecklistMode,
  sectionId: string,
  questionId: string,
  target: ChecklistCloneTarget,
  idFactory: (prefix: 'sec' | 'q') => string = makeChecklistId,
): {templates: ChecklistTemplatesConfig; createdIds: Array<{mode: ChecklistMode; id: string}>} {
  const sourceSections = templates[sourceMode];
  const sourceSection = sourceSections.find((s) => s.id === sectionId);
  const sourceQuestion = sourceSection?.questions.find((q) => q.id === questionId);
  if (!sourceSection || !sourceQuestion) {
    return {templates, createdIds: []};
  }

  const otherMode = getOppositeChecklistMode(sourceMode);
  const next: ChecklistTemplatesConfig = {
    vente: templates.vente,
    location: templates.location,
    ...(templates.updatedAt ? {updatedAt: templates.updatedAt} : {}),
  };
  const createdIds: Array<{mode: ChecklistMode; id: string}> = [];

  if (target === 'here' || target === 'both') {
    const newId = idFactory('q');
    const clone: ChecklistQuestionTemplate = {
      ...sourceQuestion,
      id: newId,
      label: `${sourceQuestion.label} (copie)`,
      scope: target === 'both' ? 'both' : sourceMode,
    };
    next[sourceMode] = insertQuestionIntoTargetMode(
      next[sourceMode],
      sourceSection,
      clone,
      questionId,
    );
    createdIds.push({mode: sourceMode, id: newId});
  }

  if (target === 'other' || target === 'both') {
    const newId = idFactory('q');
    const clone: ChecklistQuestionTemplate = {
      ...sourceQuestion,
      id: newId,
      label: target === 'both' ? `${sourceQuestion.label} (copie)` : sourceQuestion.label,
      scope: target === 'both' ? 'both' : otherMode,
    };
    next[otherMode] = insertQuestionIntoTargetMode(next[otherMode], sourceSection, clone);
    createdIds.push({mode: otherMode, id: newId});
  }

  return {templates: next, createdIds};
}

export function cloneSectionInTemplates(
  templates: ChecklistTemplatesConfig,
  sourceMode: ChecklistMode,
  sectionId: string,
  target: ChecklistCloneTarget,
  idFactory: (prefix: 'sec' | 'q') => string = makeChecklistId,
): {templates: ChecklistTemplatesConfig; createdSectionIds: Array<{mode: ChecklistMode; id: string}>} {
  const sourceSections = templates[sourceMode];
  const sourceIdx = sourceSections.findIndex((s) => s.id === sectionId);
  const sourceSection = sourceIdx !== -1 ? sourceSections[sourceIdx] : undefined;
  if (!sourceSection) return {templates, createdSectionIds: []};

  const otherMode = getOppositeChecklistMode(sourceMode);
  const next: ChecklistTemplatesConfig = {
    vente: templates.vente,
    location: templates.location,
    ...(templates.updatedAt ? {updatedAt: templates.updatedAt} : {}),
  };
  const createdSectionIds: Array<{mode: ChecklistMode; id: string}> = [];

  const duplicateFor = (mode: ChecklistMode, appendSuffix: boolean, scopeOverride: ChecklistScope) => {
    const newSecId = idFactory('sec');
    return {
      id: newSecId,
      title: appendSuffix ? `${sourceSection.title} (copie)` : sourceSection.title,
      order: 0,
      questions: sourceSection.questions.map((q, idx) => ({
        ...q,
        id: idFactory('q'),
        scope: scopeOverride,
        order: idx,
      })),
    };
  };

  if (target === 'here' || target === 'both') {
    const copy = duplicateFor(sourceMode, true, target === 'both' ? 'both' : sourceMode);
    const list = [...next[sourceMode]];
    list.splice(sourceIdx + 1, 0, copy);
    next[sourceMode] = reindexSections(list);
    createdSectionIds.push({mode: sourceMode, id: copy.id});
  }

  if (target === 'other' || target === 'both') {
    const copy = duplicateFor(
      otherMode,
      target === 'both',
      target === 'both' ? 'both' : otherMode,
    );
    next[otherMode] = reindexSections([...next[otherMode], copy]);
    createdSectionIds.push({mode: otherMode, id: copy.id});
  }

  return {templates: next, createdSectionIds};
}

export function filterChecklistSections(
  sections: ChecklistSectionTemplate[],
  query: string,
): ChecklistSectionTemplate[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return sections;
  const result: ChecklistSectionTemplate[] = [];
  for (const sec of sections) {
    const sectionMatches = sec.title.toLowerCase().includes(needle);
    if (sectionMatches) {
      result.push(sec);
      continue;
    }
    const matchingQuestions = sec.questions.filter(
      (q) =>
        q.label.toLowerCase().includes(needle) ||
        CHECKLIST_IMPORTANCE_LABELS[q.importance].toLowerCase().includes(needle) ||
        CHECKLIST_SCOPE_LABELS[q.scope].toLowerCase().includes(needle) ||
        (q.inputUnit ?? '').toLowerCase().includes(needle),
    );
    if (matchingQuestions.length > 0) {
      result.push({...sec, questions: matchingQuestions});
    }
  }
  return result;
}

export function computeChecklistStats(
  sections: ChecklistSectionTemplate[],
  modeAnswers: ChecklistModeAnswers,
): ChecklistStats {
  let total = 0;
  let checked = 0;
  let requiredTotal = 0;
  let requiredChecked = 0;
  for (const sec of sections) {
    for (const q of sec.questions) {
      total += 1;
      const isChecked = Boolean(modeAnswers.answers[q.id]?.checked);
      if (isChecked) checked += 1;
      if (q.importance === 'required') {
        requiredTotal += 1;
        if (isChecked) requiredChecked += 1;
      }
    }
  }
  return {total, checked, requiredTotal, requiredChecked};
}

/**
 * Produces the filtered checklist summary containing ONLY answered/chosen items:
 * checked questions, questions with a non-empty value, question notes (with sharing
 * destinations for internal PDF), and non-empty section notes.
 */
export function buildAnsweredChecklistReport(
  sections: ChecklistSectionTemplate[],
  modeAnswers: ChecklistModeAnswers,
): AnsweredChecklistSection[] {
  const report: AnsweredChecklistSection[] = [];
  for (const sec of sections) {
    const sectionNote = (modeAnswers.sectionNotes[sec.id] ?? '').trim();
    const answeredQuestions: AnsweredChecklistQuestion[] = [];
    for (const q of sec.questions) {
      const entry = modeAnswers.answers[q.id];
      const checked = Boolean(entry?.checked);
      const value = (entry?.value ?? '').trim();
      const note = (entry?.note ?? '').trim();
      if (!checked && !value && !note) continue;
      const shareWithSupplier = Boolean(entry?.shareWithSupplier);
      const shareWithForwarder = Boolean(entry?.shareWithForwarder);
      answeredQuestions.push({
        id: q.id,
        label: q.label,
        importance: q.importance,
        scope: q.scope,
        checked,
        value,
        ...(q.inputUnit ? {unit: q.inputUnit} : {}),
        ...(note ? {note} : {}),
        ...(shareWithSupplier ? {shareWithSupplier: true} : {}),
        ...(shareWithForwarder ? {shareWithForwarder: true} : {}),
      });
    }
    if (answeredQuestions.length > 0 || sectionNote) {
      report.push({
        id: sec.id,
        title: sec.title,
        note: sectionNote,
        questions: answeredQuestions,
      });
    }
  }
  return report;
}

/**
 * Strict allowlist extractor for external partners (supplier / forwarder).
 * Returns ONLY answers explicitly checked for the target recipient that contain
 * sendable content (checked status, value, or note). Never exposes unshared
 * questions, internal notes, or section notes.
 */
export function extractSharedQuestionNotes(
  templates: ChecklistTemplatesConfig,
  checklist: unknown,
  recipient: QuestionNoteRecipient,
  fallbackMode: ChecklistMode = 'vente',
): SharedQuestionNote[] {
  if (!checklist || typeof checklist !== 'object' || Array.isArray(checklist)) {
    return [];
  }
  const normalized = normalizeEstimationChecklist(checklist);
  const activeMode: ChecklistMode = normalized.activeMode ?? fallbackMode;
  const sections = templates[activeMode] ?? [];
  const modeAnswers = normalized[activeMode] ?? createEmptyChecklistModeAnswers();
  const result: SharedQuestionNote[] = [];

  for (const sec of sections) {
    for (const q of sec.questions) {
      const entry = modeAnswers.answers[q.id];
      if (!entry) continue;
      const allowed =
        recipient === 'supplier'
          ? Boolean(entry.shareWithSupplier)
          : Boolean(entry.shareWithForwarder);
      if (!allowed) continue;
      const checked = Boolean(entry.checked);
      const value = (entry.value ?? '').trim();
      const note = (entry.note ?? '').trim();
      if (!checked && !value && !note) continue;
      result.push({
        questionId: q.id,
        sectionId: sec.id,
        sectionTitle: sec.title,
        label: q.label,
        checked,
        ...(value ? {value} : {}),
        ...(q.inputUnit ? {unit: q.inputUnit} : {}),
        ...(note ? {note} : {}),
      });
    }
  }
  return result;
}

/**
 * Builds the transmission preview listing every question explicitly marked for
 * sharing with the supplier and/or forwarder (including empty ones flagged with
 * `hasSendableContent: false` so the commercial is warned before sending).
 */
export function extractSharedQuestionNotesPreview(
  templates: ChecklistTemplatesConfig,
  checklist: unknown,
  fallbackMode: ChecklistMode = 'vente',
): SharedQuestionNotesPreviewItem[] {
  if (!checklist || typeof checklist !== 'object' || Array.isArray(checklist)) {
    return [];
  }
  const normalized = normalizeEstimationChecklist(checklist);
  const activeMode: ChecklistMode = normalized.activeMode ?? fallbackMode;
  const sections = templates[activeMode] ?? [];
  const modeAnswers = normalized[activeMode] ?? createEmptyChecklistModeAnswers();
  const result: SharedQuestionNotesPreviewItem[] = [];

  for (const sec of sections) {
    for (const q of sec.questions) {
      const entry = modeAnswers.answers[q.id];
      if (!entry) continue;
      const shareWithSupplier = Boolean(entry.shareWithSupplier);
      const shareWithForwarder = Boolean(entry.shareWithForwarder);
      if (!shareWithSupplier && !shareWithForwarder) continue;
      const checked = Boolean(entry.checked);
      const value = (entry.value ?? '').trim();
      const note = (entry.note ?? '').trim();
      const hasSendableContent = Boolean(checked || value || note);
      result.push({
        questionId: q.id,
        sectionId: sec.id,
        sectionTitle: sec.title,
        label: q.label,
        checked,
        ...(value ? {value} : {}),
        ...(q.inputUnit ? {unit: q.inputUnit} : {}),
        ...(note ? {note} : {}),
        shareWithSupplier,
        shareWithForwarder,
        hasSendableContent,
      });
    }
  }
  return result;
}

/**
 * Validates and sanitizes an already-filtered list of SharedQuestionNote items
 * returned by the server for partner roles.
 */
export function sanitizeSharedQuestionNotes(raw: unknown): SharedQuestionNote[] {
  if (!Array.isArray(raw)) return [];
  const out: SharedQuestionNote[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const questionId = cleanString(obj.questionId, 80);
    const label = cleanString(obj.label, MAX_LABEL_LENGTH);
    const sectionId = cleanString(obj.sectionId, 80);
    const sectionTitle = cleanString(obj.sectionTitle, MAX_TITLE_LENGTH);
    const checked = Boolean(obj.checked);
    const value = typeof obj.value === 'string' ? obj.value.trim().slice(0, MAX_VALUE_LENGTH) : '';
    const unit = typeof obj.unit === 'string' ? obj.unit.trim().slice(0, MAX_UNIT_LENGTH) : '';
    const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, MAX_NOTE_LENGTH) : '';
    if (!questionId || !label) continue;
    if (!checked && !value && !note) continue;
    out.push({
      questionId,
      ...(sectionId ? {sectionId} : {}),
      ...(sectionTitle ? {sectionTitle} : {}),
      label,
      checked,
      ...(value ? {value} : {}),
      ...(unit ? {unit} : {}),
      ...(note ? {note} : {}),
    });
  }
  return out;
}

export function formatSharedQuestionValue(item: Pick<SharedQuestionNote, 'value' | 'unit'>): string {
  const value = (item.value ?? '').trim();
  if (!value) return '';
  const unit = (item.unit ?? '').trim();
  return unit ? `${value} ${unit}` : value;
}

export function formatSharedQuestionLine(item: SharedQuestionNote): string {
  const val = formatSharedQuestionValue(item);
  const status = item.checked ? 'Cochée' : 'Non cochée';
  const main = val ? `${item.label} : ${val} (${status})` : `${item.label} (${status})`;
  const note = (item.note ?? '').trim();
  return note ? `${main} — Note : ${note}` : main;
}

export function groupSharedQuestionsBySection(
  items: SharedQuestionNote[],
): SharedQuestionSectionGroup[] {
  const groups: SharedQuestionSectionGroup[] = [];
  const byKey = new Map<string, SharedQuestionSectionGroup>();
  for (const item of items) {
    if (!item || !item.label) continue;
    if (!item.checked && !(item.value ?? '').trim() && !(item.note ?? '').trim()) continue;
    const sectionTitle = (item.sectionTitle ?? '').trim() || 'Autres informations techniques';
    const sectionId = (item.sectionId ?? '').trim() || sectionTitle.toLowerCase();
    let group = byKey.get(sectionId);
    if (!group) {
      group = {sectionId, sectionTitle, items: []};
      byKey.set(sectionId, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
