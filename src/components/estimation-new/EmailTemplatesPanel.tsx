'use client';

import {
  Check,
  Eye,
  Mail,
  RotateCcw,
  Save,
  Send,
  Sparkles,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  EMAIL_TEMPLATE_DEFINITIONS,
  EMAIL_TEMPLATE_MAP,
  MAX_EMAIL_BODY_CHARS,
  MAX_EMAIL_SUBJECT_CHARS,
  createDefaultEmailTemplates,
  isEmailTemplateCustomized,
  normalizeEmailTemplatesConfig,
  renderEmailTemplateText,
  type EmailTemplateId,
  type EmailTemplatesConfig,
} from '@/lib/estimation-new/shared/emailTemplates';
import {
  fetchEmailTemplatesFromServer,
  saveEmailTemplatesOnServer,
} from '@/lib/estimation-new/utils/permissionsApi';

interface EmailTemplatesPanelProps {
  open: boolean;
  companyName?: string;
}

export function EmailTemplatesPanel({open, companyName = 'PixiaTech'}: EmailTemplatesPanelProps) {
  const [templates, setTemplates] = useState<EmailTemplatesConfig>(() =>
    createDefaultEmailTemplates(),
  );
  const [savedSnapshot, setSavedSnapshot] = useState<EmailTemplatesConfig>(() =>
    createDefaultEmailTemplates(),
  );
  const [selectedId, setSelectedId] = useState<EmailTemplateId>('email_verification');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mailerConfigured, setMailerConfigured] = useState(false);
  const [feedback, setFeedback] = useState<{tone: 'success' | 'error'; text: string} | null>(
    null,
  );
  const [activeField, setActiveField] = useState<'subject' | 'body'>('body');

  const subjectInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setFeedback(null);
    void fetchEmailTemplatesFromServer()
      .then((res) => {
        if (cancelled) return;
        const normalized = normalizeEmailTemplatesConfig(res.templates);
        setTemplates(normalized);
        setSavedSnapshot(normalized);
        setMailerConfigured(res.mailerConfigured);
      })
      .catch((err) => {
        if (cancelled) return;
        setFeedback({
          tone: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Impossible de charger les modèles enregistrés.',
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const activeDef = EMAIL_TEMPLATE_MAP[selectedId];
  const activeEntry = templates[selectedId];
  const activeSavedEntry = savedSnapshot[selectedId];

  const isDirty = useMemo(() => {
    return EMAIL_TEMPLATE_DEFINITIONS.some((def) => {
      const curr = templates[def.id];
      const prev = savedSnapshot[def.id];
      return curr.subject !== prev.subject || curr.body !== prev.body;
    });
  }, [templates, savedSnapshot]);

  const activeCustomized = isEmailTemplateCustomized(templates, selectedId);
  const activeHasUnsaved =
    activeEntry.subject !== activeSavedEntry.subject ||
    activeEntry.body !== activeSavedEntry.body;

  const previewValues = useMemo(
    () => ({
      ...activeDef.sampleValues,
      nom_entreprise: companyName.trim() || 'PixiaTech',
    }),
    [activeDef.sampleValues, companyName],
  );

  const previewSubject = renderEmailTemplateText(activeEntry.subject, previewValues);
  const previewBody = renderEmailTemplateText(activeEntry.body, previewValues);

  const updateSelectedField = (field: 'subject' | 'body', value: string) => {
    setFeedback(null);
    setTemplates((prev) => ({
      ...prev,
      [selectedId]: {
        ...prev[selectedId],
        [field]: value,
      },
    }));
  };

  const insertVariable = (varKey: string) => {
    const token = `{{${varKey}}}`;
    const isSubject = activeField === 'subject';
    const el = isSubject ? subjectInputRef.current : bodyTextareaRef.current;
    const current = isSubject ? activeEntry.subject : activeEntry.body;
    const maxLen = isSubject ? MAX_EMAIL_SUBJECT_CHARS : MAX_EMAIL_BODY_CHARS;

    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = (current.slice(0, start) + token + current.slice(end)).slice(0, maxLen);
      updateSelectedField(activeField, next);
      window.requestAnimationFrame(() => {
        el.focus();
        const cursor = Math.min(start + token.length, next.length);
        el.setSelectionRange(cursor, cursor);
      });
      return;
    }

    const sep = current && !current.endsWith(' ') && !current.endsWith('\n') ? ' ' : '';
    const next = (current + sep + token).slice(0, maxLen);
    updateSelectedField(activeField, next);
  };

  const handleResetSelected = () => {
    setFeedback(null);
    setTemplates((prev) => ({
      ...prev,
      [selectedId]: {
        subject: activeDef.defaultSubject,
        body: activeDef.defaultBody,
      },
    }));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const normalized = normalizeEmailTemplatesConfig(templates);
      const res = await saveEmailTemplatesOnServer(normalized);
      const saved = normalizeEmailTemplatesConfig(res.templates);
      setTemplates(saved);
      setSavedSnapshot(saved);
      setMailerConfigured(res.mailerConfigured);
      setFeedback({
        tone: 'success',
        text: 'Modèles d’e-mails enregistrés. Les prochains envois utiliseront cette version.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de l’enregistrement des modèles.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Status line */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-2.5 text-[11.5px] dark:bg-white/[0.025]">
        <span className="flex items-center gap-2 text-[var(--ink-soft)]">
          <Send className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span>
            {mailerConfigured
              ? 'Envoi automatique actif : les modèles de vérification et de connexion sont utilisés en direct.'
              : 'Envoi automatique prêt : dès que la messagerie serveur (RESEND_API_KEY) est active, ces modèles sont envoyés tels quels.'}
          </span>
        </span>
        {loading && (
          <span className="text-[11px] font-medium text-[var(--muted)]">Chargement…</span>
        )}
      </div>

      {/* Template selector */}
      <div
        role="tablist"
        aria-label="Choisir un modèle d’e-mail client"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
      >
        {EMAIL_TEMPLATE_DEFINITIONS.map((def) => {
          const selected = def.id === selectedId;
          const customized = isEmailTemplateCustomized(templates, def.id);
          return (
            <button
              key={def.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setSelectedId(def.id);
                setFeedback(null);
              }}
              className={`group flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all ${
                selected
                  ? 'border-[var(--accent)]/60 bg-[var(--accent)]/[0.09] ring-1 ring-[var(--accent)]/25'
                  : 'border-[var(--line)] bg-slate-900/[0.015] hover:border-[var(--line-strong)] dark:bg-white/[0.02]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="truncate text-[12px] font-semibold text-[var(--ink)]">
                  {def.shortLabel}
                </span>
                {customized && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                    title="Modèle personnalisé"
                    aria-label="Modèle personnalisé"
                  />
                )}
              </div>
              <span className="text-[10.5px] font-medium text-[var(--muted)]">
                {def.activeDelivery ? 'Envoi auto' : 'Modèle prêt'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected template metadata + Editor & Preview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        {/* Editor */}
        <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-slate-900/[0.015] p-4 dark:bg-white/[0.02]">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[var(--ink)]">{activeDef.label}</p>
              {activeCustomized && (
                <button
                  type="button"
                  onClick={handleResetSelected}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Réinitialiser</span>
                </button>
              )}
            </div>
            <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
              {activeDef.description}
            </p>
            <p className="text-[11px] text-[var(--faint)]">{activeDef.triggerHint}</p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`email-tpl-subject-${selectedId}`}
                className="text-[11.5px] font-medium text-[var(--ink-soft)]"
              >
                Objet de l’e-mail
              </label>
              <span className="font-mono text-[10.5px] text-[var(--faint)] tabular-nums">
                {activeEntry.subject.length}/{MAX_EMAIL_SUBJECT_CHARS}
              </span>
            </div>
            <input
              ref={subjectInputRef}
              id={`email-tpl-subject-${selectedId}`}
              type="text"
              maxLength={MAX_EMAIL_SUBJECT_CHARS}
              value={activeEntry.subject}
              onFocus={() => setActiveField('subject')}
              onChange={(e) => updateSelectedField('subject', e.target.value)}
              className="obs-input w-full rounded-xl px-3.5 py-2.5 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`email-tpl-body-${selectedId}`}
                className="text-[11.5px] font-medium text-[var(--ink-soft)]"
              >
                Contenu du message
              </label>
              <span className="font-mono text-[10.5px] text-[var(--faint)] tabular-nums">
                {activeEntry.body.length}/{MAX_EMAIL_BODY_CHARS}
              </span>
            </div>
            <textarea
              ref={bodyTextareaRef}
              id={`email-tpl-body-${selectedId}`}
              rows={10}
              maxLength={MAX_EMAIL_BODY_CHARS}
              value={activeEntry.body}
              onFocus={() => setActiveField('body')}
              onChange={(e) => updateSelectedField('body', e.target.value)}
              className="obs-input w-full resize-y rounded-xl px-3.5 py-2.5 text-xs leading-relaxed"
            />
          </div>

          {/* Variable insertion buttons */}
          <div className="space-y-2 border-t border-[var(--line)] pt-3">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <Sparkles className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
              <span>
                Insérer une variable dynamique dans{' '}
                {activeField === 'subject' ? 'l’objet' : 'le message'} :
              </span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeDef.variables.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => insertVariable(v.key)}
                  title={v.label}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-slate-900/[0.025] px-2 py-1 font-mono text-[10.5px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--accent)]/50 hover:bg-[var(--accent)]/[0.09] hover:text-[var(--ink)] dark:bg-white/[0.03]"
                >
                  <span>{`{{${v.key}}}`}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live preview */}
        <div className="flex flex-col rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-black/25">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--ink-soft)]">
              <Eye className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Aperçu reçu par le client</span>
            </span>
            {activeHasUnsaved && (
              <span className="text-[10.5px] font-medium text-amber-600 dark:text-amber-300">
                Modifications non enregistrées
              </span>
            )}
          </div>

          <div className="flex-1 overflow-hidden rounded-xl border border-[var(--line)] bg-white text-slate-900 shadow-sm dark:bg-[#14151a] dark:text-[#ececf1]">
            {/* Mail header */}
            <div className="space-y-1.5 border-b border-slate-200/80 bg-slate-50/90 px-4 py-3 text-[11px] dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-slate-500 dark:text-[#8f92a3]">De :</span>
                <span className="truncate font-medium">
                  {companyName.trim() || 'PixiaTech'} &lt;noreply@pixiatech.fr&gt;
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-slate-500 dark:text-[#8f92a3]">À :</span>
                <span className="truncate text-slate-600 dark:text-[#b6b9c8]">
                  client@exemple.fr
                </span>
              </div>
              <div className="flex items-start gap-2 pt-0.5">
                <span className="w-10 shrink-0 text-slate-500 dark:text-[#8f92a3]">Objet :</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {previewSubject || '—'}
                </span>
              </div>
            </div>

            {/* Mail body */}
            <div className="space-y-3.5 px-4 py-4 text-[12px] leading-relaxed">
              <div className="flex items-center gap-2 pb-1">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="text-[12.5px] font-semibold tracking-tight">
                  {companyName.trim() || 'PixiaTech'}
                </span>
              </div>

              <p className="whitespace-pre-wrap break-words text-slate-700 dark:text-[#d7d9e3]">
                {previewBody || '—'}
              </p>

              <div className="pt-1">
                <span className="inline-flex items-center rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[11.5px] font-semibold text-white">
                  {activeDef.ctaLabel}
                </span>
              </div>
            </div>
          </div>

          <p className="mt-2.5 text-[10.5px] text-[var(--faint)]">
            Exemple simulé avec des données fictives. Les vrais liens sécurisés sont insérés automatiquement lors de l’envoi.
          </p>
        </div>
      </div>

      {/* Save bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
        <div className="min-w-0 flex-1">
          {feedback && (
            <p
              className={`flex items-center gap-1.5 text-[11.5px] font-medium ${
                feedback.tone === 'success'
                  ? 'text-emerald-700 dark:text-[#6ee7b7]'
                  : 'text-rose-700 dark:text-[#ff7a8a]'
              }`}
            >
              {feedback.tone === 'success' && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span>{feedback.text}</span>
            </p>
          )}
          {!feedback && (
            <p className="text-[11px] text-[var(--muted)]">
              {isDirty
                ? 'Pensez à enregistrer pour appliquer vos modifications.'
                : 'Tous les modèles sont à jour.'}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={saving || loading || !isDirty}
          onClick={() => void handleSave()}
          className="obs-btn-primary inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{saving ? 'Enregistrement…' : 'Enregistrer les modèles'}</span>
        </button>
      </div>
    </div>
  );
}
