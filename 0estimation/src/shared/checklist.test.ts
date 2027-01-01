import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {
  buildAnsweredChecklistReport,
  cloneQuestionInTemplates,
  cloneSectionInTemplates,
  computeChecklistStats,
  createDefaultChecklistTemplates,
  createEmptyChecklistModeAnswers,
  extractSharedQuestionNotes,
  extractSharedQuestionNotesPreview,
  filterChecklistSections,
  formatQuestionNoteDestination,
  formatSharedQuestionLine,
  groupSharedQuestionsBySection,
  normalizeChecklistTemplates,
  normalizeEstimationChecklist,
} from './checklist.ts';

function makeDeterministicIdFactory() {
  let n = 0;
  return (prefix: 'sec' | 'q') => `${prefix}-test-${++n}`;
}

describe('checklist defaults & normalization', () => {
  it('provides all 10 required starting categories for Vente and Location', () => {
    const defaults = createDefaultChecklistTemplates();
    const expectedTitles = [
      'Alimentation électrique',
      'Source vidéo et connectique',
      'Contenu et format',
      'Sonorisation',
      'Réseau et streaming',
      'Accès et logistique',
      'Sécurité et stabilité',
      'Horaires et personnel',
      'Tests et démontage',
      'À confirmer via photos ou visite technique',
    ];
    assert.deepEqual(
      defaults.vente.map((s) => s.title),
      expectedTitles,
    );
    assert.deepEqual(
      defaults.location.map((s) => s.title),
      expectedTitles,
    );
  });

  it('sanitizes invalid payloads back to defaults', () => {
    const normalized = normalizeChecklistTemplates(null);
    assert.equal(normalized.vente.length, 10);
    assert.equal(normalized.location.length, 10);

    const estState = normalizeEstimationChecklist({
      activeMode: 'location',
      vente: {answers: {'q-1': {checked: true, value: '4'}, 'q-empty': {checked: false}}},
      location: {sectionNotes: {'sec-power': 'Triphasé dispo'}},
    });
    assert.equal(estState.activeMode, 'location');
    assert.deepEqual(estState.vente.answers['q-1'], {checked: true, value: '4'});
    assert.equal(estState.vente.answers['q-empty'], undefined);
    assert.equal(estState.location.sectionNotes['sec-power'], 'Triphasé dispo');
  });
});

describe('cloning questions and sections', () => {
  it('clones a question here, in the other mode, or in both', () => {
    const base = createDefaultChecklistTemplates();
    const secId = base.vente[0].id;
    const qId = base.vente[0].questions[0].id;
    const venteCountBefore = base.vente[0].questions.length;
    const locCountBefore = base.location[0].questions.length;

    const hereRes = cloneQuestionInTemplates(
      base,
      'vente',
      secId,
      qId,
      'here',
      makeDeterministicIdFactory(),
    );
    assert.equal(hereRes.templates.vente[0].questions.length, venteCountBefore + 1);
    assert.equal(hereRes.templates.location[0].questions.length, locCountBefore);
    assert.equal(hereRes.createdIds.length, 1);
    assert.equal(hereRes.createdIds[0].mode, 'vente');

    const otherRes = cloneQuestionInTemplates(
      base,
      'vente',
      secId,
      qId,
      'other',
      makeDeterministicIdFactory(),
    );
    assert.equal(otherRes.templates.vente[0].questions.length, venteCountBefore);
    assert.equal(otherRes.templates.location[0].questions.length, locCountBefore + 1);
    assert.equal(otherRes.templates.location[0].questions.at(-1)?.scope, 'location');

    const bothRes = cloneQuestionInTemplates(
      base,
      'vente',
      secId,
      qId,
      'both',
      makeDeterministicIdFactory(),
    );
    assert.equal(bothRes.templates.vente[0].questions.length, venteCountBefore + 1);
    assert.equal(bothRes.templates.location[0].questions.length, locCountBefore + 1);
    assert.equal(bothRes.createdIds.length, 2);
    assert.equal(bothRes.templates.vente[0].questions[1].scope, 'both');
    assert.equal(bothRes.templates.location[0].questions.at(-1)?.scope, 'both');
  });

  it('clones a section with fresh question IDs', () => {
    const base = createDefaultChecklistTemplates();
    const sec = base.location[1];
    const origQIds = new Set(sec.questions.map((q) => q.id));

    const res = cloneSectionInTemplates(
      base,
      'location',
      sec.id,
      'both',
      makeDeterministicIdFactory(),
    );
    assert.equal(res.templates.location.length, base.location.length + 1);
    assert.equal(res.templates.vente.length, base.vente.length + 1);
    const clonedInLoc = res.templates.location[2];
    assert.equal(clonedInLoc.title, `${sec.title} (copie)`);
    assert.ok(clonedInLoc.questions.every((q) => !origQIds.has(q.id)));
  });
});

describe('filtering, stats and chosen-answers PDF report', () => {
  it('filters sections by question text and returns whole section on title match', () => {
    const base = createDefaultChecklistTemplates();
    const byQuestion = filterChecklistSections(base.vente, 'rj45');
    assert.equal(byQuestion.length, 1);
    assert.equal(byQuestion[0].title, 'Réseau et streaming');
    assert.ok(byQuestion[0].questions.length >= 1);

    const byTitle = filterChecklistSections(base.vente, 'sonorisation');
    assert.equal(byTitle.length, 1);
    assert.equal(byTitle[0].questions.length, base.vente[3].questions.length);
  });

  it('computes stats and builds report with ONLY answered items and non-empty notes', () => {
    const base = createDefaultChecklistTemplates();
    const modeAnswers = createEmptyChecklistModeAnswers();
    modeAnswers.answers['q-power-16a'] = {checked: true, value: '4'};
    modeAnswers.answers['q-power-kw'] = {checked: false, value: '8'};
    modeAnswers.sectionNotes['sec-audio'] = 'Prévoir câble XLR 10 m';

    const stats = computeChecklistStats(base.vente, modeAnswers);
    assert.equal(stats.checked, 1);
    assert.equal(stats.requiredChecked, 1);
    assert.ok(stats.total > 10);

    const report = buildAnsweredChecklistReport(base.vente, modeAnswers);
    assert.equal(report.length, 2);
    assert.equal(report[0].title, 'Alimentation électrique');
    assert.equal(report[0].questions.length, 2);
    assert.equal(report[0].questions[0].value, '4');
    assert.equal(report[0].questions[0].unit, 'prises');
    assert.equal(report[1].title, 'Sonorisation');
    assert.equal(report[1].questions.length, 0);
    assert.equal(report[1].note, 'Prévoir câble XLR 10 m');
  });
});

describe('per-question answers & partner sharing', () => {
  it('keeps share flags independent of note text and trims whitespace-only notes', () => {
    const normalized = normalizeEstimationChecklist({
      activeMode: 'vente',
      vente: {
        answers: {
          'q-power-16a': {checked: false, note: 'Prévoir adaptateur P17'},
          'q-power-kw': {checked: true, shareWithSupplier: true, shareWithForwarder: true},
          'q-audio-needed': {checked: false, note: '   ', shareWithSupplier: true},
        },
      },
    });
    assert.deepEqual(normalized.vente.answers['q-power-16a'], {
      checked: false,
      note: 'Prévoir adaptateur P17',
    });
    assert.deepEqual(normalized.vente.answers['q-power-kw'], {
      checked: true,
      shareWithSupplier: true,
      shareWithForwarder: true,
    });
    assert.deepEqual(normalized.vente.answers['q-audio-mix'], {
      checked: false,
      shareWithSupplier: true,
    });
    assert.equal(formatQuestionNoteDestination(false, false), 'Interne');
    assert.equal(formatQuestionNoteDestination(true, false), 'Fournisseur');
    assert.equal(formatQuestionNoteDestination(false, true), 'Transitaire');
    assert.equal(formatQuestionNoteDestination(true, true), 'Fournisseur & Transitaire');
  });

  it('extracts shared answers with or without notes, groups by section, and excludes empty shares and internal data', () => {
    const templates = createDefaultChecklistTemplates();
    const checklist = {
      activeMode: 'vente' as const,
      vente: {
        answers: {
          'q-power-16a': {
            checked: true,
            value: '3',
            shareWithSupplier: true, // NO note — must be sent!
          },
          'q-power-kw': {
            checked: true,
            value: '12',
            note: 'Note interne confidentielle', // NOT shared — must never leave!
          },
          'q-access-parking': {
            checked: false,
            note: 'Hayon obligatoire cour étroite',
            shareWithForwarder: true,
          },
          'q-video-processor': {
            checked: true,
            value: '4K',
            note: 'Double carton sur processeur vidéo',
            shareWithSupplier: true,
            shareWithForwarder: true,
          },
          'q-audio-mix': {
            checked: false,
            shareWithSupplier: true, // Empty share — warned in preview, excluded from server output!
          },
        },
        sectionNotes: {
          'sec-power': 'Note globale de section qui ne doit jamais sortir',
        },
      },
      location: createEmptyChecklistModeAnswers(),
    };

    const forSupplier = extractSharedQuestionNotes(templates, checklist, 'supplier', 'vente');
    assert.deepEqual(
      forSupplier.map((n) => ({
        id: n.questionId,
        sectionTitle: n.sectionTitle,
        checked: n.checked,
        value: n.value,
        unit: n.unit,
        note: n.note,
      })),
      [
        {
          id: 'q-power-16a',
          sectionTitle: 'Alimentation électrique',
          checked: true,
          value: '3',
          unit: 'prises',
          note: undefined,
        },
        {
          id: 'q-video-processor',
          sectionTitle: 'Source vidéo et connectique',
          checked: true,
          value: '4K',
          unit: undefined,
          note: 'Double carton sur processeur vidéo',
        },
      ],
    );
    assert.equal(
      formatSharedQuestionLine(forSupplier[0]),
      'Nombre de prises 16 A dédiées disponibles à proximité : 3 prises (Cochée)',
    );
    const groupedSup = groupSharedQuestionsBySection(forSupplier);
    assert.equal(groupedSup.length, 2);
    assert.equal(groupedSup[0].sectionTitle, 'Alimentation électrique');

    const forForwarder = extractSharedQuestionNotes(templates, checklist, 'forwarder', 'vente');
    assert.deepEqual(
      forForwarder.map((n) => n.questionId),
      ['q-video-processor', 'q-access-parking'],
    );
    // Forwarder must never receive supplier-only question or internal note
    assert.equal(
      forForwarder.some((n) => n.questionId === 'q-power-16a' || n.questionId === 'q-power-kw'),
      false,
    );

    const preview = extractSharedQuestionNotesPreview(templates, checklist, 'vente');
    assert.equal(preview.length, 4);
    assert.equal(
      preview.some((item) => (item.note ?? '').includes('confidentielle')),
      false,
    );
    const emptyWarning = preview.find((item) => item.questionId === 'q-audio-mix');
    assert.ok(emptyWarning);
    assert.equal(emptyWarning.hasSendableContent, false);

    const internalReport = buildAnsweredChecklistReport(templates.vente, checklist.vente);
    const powerSec = internalReport.find((s) => s.title === 'Alimentation électrique');
    assert.ok(powerSec);
    const supAnswer = powerSec.questions.find((q) => q.id === 'q-power-16a');
    assert.equal(supAnswer?.shareWithSupplier, true);
    const internalNote = powerSec.questions.find((q) => q.id === 'q-power-kw');
    assert.equal(internalNote?.note, 'Note interne confidentielle');
    assert.equal(internalNote?.shareWithSupplier, undefined);
  });

  it('handles legacy quotes without checklist or note fields gracefully', () => {
    const templates = createDefaultChecklistTemplates();
    assert.deepEqual(extractSharedQuestionNotes(templates, undefined, 'supplier', 'vente'), []);
    assert.deepEqual(
      extractSharedQuestionNotes(
        templates,
        {activeMode: 'vente', vente: {answers: {'q-power-16a': {checked: true, value: '2'}}}},
        'forwarder',
        'vente',
      ),
      [],
    );
  });
});
