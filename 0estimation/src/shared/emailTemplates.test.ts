import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMAIL_TEMPLATE_DEFINITIONS,
  createDefaultEmailTemplates,
  isEmailTemplateCustomized,
  normalizeEmailTemplatesConfig,
  renderEmailTemplateText,
  resolveEmailTemplate,
} from './emailTemplates';

test('createDefaultEmailTemplates includes all definitions with non-empty copy', () => {
  const defaults = createDefaultEmailTemplates();
  for (const def of EMAIL_TEMPLATE_DEFINITIONS) {
    assert.ok(defaults[def.id].subject.length > 5);
    assert.ok(defaults[def.id].body.length > 20);
  }
});

test('normalizeEmailTemplatesConfig preserves valid edits and falls back on blanks/invalid', () => {
  const normalized = normalizeEmailTemplatesConfig({
    email_verification: {
      subject: '  Sujet personnalisé {{numero_dossier}}  ',
      body: 'Bonjour {{nom_client}},\nCliquez ici : {{lien}}',
      updatedAt: '2026-12-25T10:00:00.000Z',
    },
    magic_link: {
      subject: '   ',
      body: '',
    },
  });
  assert.equal(normalized.email_verification.subject, 'Sujet personnalisé {{numero_dossier}}');
  assert.equal(normalized.email_verification.updatedAt, '2026-12-25T10:00:00.000Z');
  assert.equal(
    normalized.magic_link.subject,
    createDefaultEmailTemplates().magic_link.subject,
  );
});

test('renderEmailTemplateText replaces known placeholders and preserves unknown ones', () => {
  const out = renderEmailTemplateText(
    'Bonjour {{nom_client}}, dossier {{numero_dossier}}, {{inconnue}}',
    {nom_client: 'Claire', numero_dossier: 'EST-2026-0190'},
  );
  assert.equal(out, 'Bonjour Claire, dossier EST-2026-0190, {{inconnue}}');
});

test('resolveEmailTemplate and isEmailTemplateCustomized detect overrides cleanly', () => {
  const defaults = createDefaultEmailTemplates();
  assert.equal(isEmailTemplateCustomized(defaults, 'payment_link'), false);

  const custom = {
    ...defaults,
    payment_link: {
      subject: 'Votre règlement {{numero_dossier}}',
      body: defaults.payment_link.body,
    },
  };
  assert.equal(isEmailTemplateCustomized(custom, 'payment_link'), true);
  assert.equal(
    resolveEmailTemplate(custom, 'payment_link').subject,
    'Votre règlement {{numero_dossier}}',
  );
});
