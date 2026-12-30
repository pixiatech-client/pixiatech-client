'use client';

import {
  AlertCircle,
  Check,
  ChevronDown,
  Languages,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type KeyboardEvent} from 'react';
import {
  DEEPL_LANGUAGE_CATALOG,
  DEFAULT_SUPPLIER_LANGUAGE_CODE,
  getLanguageByCode,
  getLanguageLabel,
  getLanguageShortCode,
} from '@/lib/estimation-new/shared/languages';
import type {ActorProfile, Estimation, Supplier, UserRole} from '@/lib/estimation-new/types/estimation';
import {formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {getExternalRecipientPrimaryLabel} from '@/lib/estimation-new/utils/permissionsApi';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';

interface EstimationChatProps {
  estimation: Estimation | null;
  role: UserRole;
  currentActor: ActorProfile;
  supplier: Supplier | undefined;
  availableLanguageCodes: string[];
  onToggleTranslation: (supplierId: string, enabled: boolean) => void;
  onChangeSupplierLanguage: (supplierId: string, languageCode: string) => void;
  onAddLanguage: (languageCode: string, supplierId?: string) => void;
  onClose: () => void;
  onSendMessage: (estimationId: string, content: string) => Promise<void> | void;
}

export function EstimationChat({
  estimation,
  role,
  currentActor,
  supplier,
  availableLanguageCodes,
  onToggleTranslation,
  onChangeSupplierLanguage,
  onAddLanguage,
  onClose,
  onSendMessage,
}: EstimationChatProps) {
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [langQuery, setLangQuery] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const currentSide: 'internal' | 'supplier' = role === 'fournisseur' ? 'supplier' : 'internal';
  const isInternal = currentSide === 'internal';

  const translationEnabled = Boolean(supplier?.translationEnabled);
  const activeLanguageCode = supplier?.chatLanguage || DEFAULT_SUPPLIER_LANGUAGE_CODE;
  const activeLanguage = getLanguageByCode(activeLanguageCode);

  const selectableLanguages = useMemo(() => {
    const codeSet = new Set(availableLanguageCodes);
    if (activeLanguageCode && !codeSet.has(activeLanguageCode)) {
      codeSet.add(activeLanguageCode);
    }
    return Array.from(codeSet)
      .map((code) => getLanguageByCode(code))
      .filter((lang): lang is NonNullable<typeof lang> => Boolean(lang));
  }, [availableLanguageCodes, activeLanguageCode]);

  const addableLanguages = useMemo(() => {
    const existing = new Set(selectableLanguages.map((l) => l.code));
    const q = langQuery.trim().toLowerCase();
    return DEEPL_LANGUAGE_CATALOG.filter((lang) => {
      if (existing.has(lang.code)) return false;
      if (!q) return true;
      return (
        lang.label.toLowerCase().includes(q) ||
        lang.nativeLabel.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
      );
    });
  }, [selectableLanguages, langQuery]);

  const totalRemainingCount = useMemo(() => {
    const existing = new Set(selectableLanguages.map((l) => l.code));
    return DEEPL_LANGUAGE_CATALOG.filter((lang) => !existing.has(lang.code)).length;
  }, [selectableLanguages]);

  useEffect(() => {
    setDraft('');
    setIsSending(false);
    setLangMenuOpen(false);
    setAddOpen(false);
    setLangQuery('');
    setRevealedIds({});
  }, [estimation?.id]);

  useEffect(() => {
    setLangMenuOpen(false);
    setAddOpen(false);
  }, [supplier?.id]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [langMenuOpen]);

  useEffect(() => {
    if (!langMenuOpen && !addOpen) return;
    const handleEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLangMenuOpen(false);
        setAddOpen(false);
      }
    };
    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [langMenuOpen, addOpen]);

  useEffect(() => {
    if (addOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setLangQuery('');
    }
  }, [addOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [estimation?.messages?.length, estimation?.id]);

  const handleSend = async () => {
    if (!estimation || isSending) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    setIsSending(true);
    try {
      await onSendMessage(estimation.id, trimmed);
      setDraft('');
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const toggleReveal = (messageId: string) => {
    setRevealedIds((prev) => ({...prev, [messageId]: !prev[messageId]}));
  };

  const activeLangLabel = activeLanguage?.label ?? getLanguageLabel(activeLanguageCode);
  const activeShortCode = activeLanguage?.shortCode ?? getLanguageShortCode(activeLanguageCode);

  return (
    <SlideOver
      open={Boolean(estimation)}
      onClose={onClose}
      title="Messagerie du dossier"
      headerBackdrop={
        <span
          className={`chat-header-halo block h-full w-full transition-opacity duration-300 ${
            supplier && translationEnabled ? 'opacity-100' : 'opacity-70'
          }`}
        />
      }
      headerExtra={
        estimation && supplier && isInternal ? (
          <button
            type="button"
            role="switch"
            aria-checked={translationEnabled}
            aria-label={`Activer ou désactiver la traduction automatique pour ${supplier.name}`}
            onClick={() => onToggleTranslation(supplier.id, !translationEnabled)}
            className={`chat-switch-pill inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              translationEnabled ? 'chat-switch-pill--on' : ''
            }`}
          >
            <span>Traduction</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-all duration-200 ${
                translationEnabled
                  ? 'chat-switch-track--on'
                  : 'bg-slate-900/20 dark:bg-white/22'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full shadow-xs transition-transform duration-200 ${
                  translationEnabled
                    ? 'translate-x-[16px] bg-white dark:bg-[#0b0c12]'
                    : 'translate-x-[2px] bg-white dark:bg-[#e6e8f2]'
                }`}
              />
            </span>
          </button>
        ) : undefined
      }
      subtitle={
        estimation ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono text-[var(--ink-soft)]">{estimation.number}</span>
            <span aria-hidden="true">·</span>
            <span>{getExternalRecipientPrimaryLabel(estimation, role)}</span>
            {supplier && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[var(--ink-soft)]">{supplier.name}</span>
              </>
            )}
          </div>
        ) : undefined
      }
      headerBottom={
        estimation && supplier ? (
          isInternal ? (
            <div>
              <div className="flex items-center justify-between gap-2.5">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium text-[var(--muted)]">
                  <Languages
                    className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                      translationEnabled ? 'text-[var(--accent)]' : 'text-[var(--faint)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    Langue<span className="hidden sm:inline"> du fournisseur</span>
                  </span>
                </span>

                <div ref={langMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={langMenuOpen}
                    aria-label={`Langue de discussion pour ${supplier.name}`}
                    onClick={() => {
                      setAddOpen(false);
                      setLangMenuOpen((prev) => !prev);
                    }}
                    className={`inline-flex h-8 min-w-[164px] max-w-[230px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--line-strong)] bg-white/80 px-2.5 text-xs font-medium text-[var(--ink)] backdrop-blur-sm transition-all hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] dark:bg-white/[0.045] dark:hover:bg-white/[0.08] ${
                      langMenuOpen ? 'chat-lang-trigger--open' : ''
                    } ${translationEnabled || langMenuOpen ? '' : 'opacity-80'}`}
                  >
                    <span className="min-w-0 truncate">{activeLangLabel}</span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                      {activeShortCode && (
                        <span className="rounded bg-slate-900/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--muted)] dark:bg-white/10">
                          {activeShortCode}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-[var(--muted)] transition-transform duration-200 ${
                          langMenuOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {langMenuOpen && (
                    <div className="absolute top-[calc(100%+6px)] right-0 z-30 w-60 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-1 shadow-[0_18px_48px_-14px_rgba(15,23,42,0.28)] dark:bg-[#14151c] dark:shadow-[0_22px_54px_-14px_rgba(0,0,0,0.85)]">
                      <div
                        role="listbox"
                        aria-label={`Langues disponibles pour ${supplier.name}`}
                        className="max-h-56 space-y-0.5 overflow-y-auto"
                      >
                        {selectableLanguages.map((lang) => {
                          const isSelected = lang.code === activeLanguageCode;
                          return (
                            <button
                              key={lang.code}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                onChangeSupplierLanguage(supplier.id, lang.code);
                                setLangMenuOpen(false);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'chat-lang-option--selected text-[var(--ink)]'
                                  : 'text-[var(--ink-soft)] hover:bg-slate-900/[0.045] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]'
                              }`}
                            >
                              <span className="min-w-0 truncate">
                                <span className="font-medium text-[var(--ink)]">{lang.label}</span>
                                {lang.nativeLabel && lang.nativeLabel !== lang.label && (
                                  <span className="ml-1.5 text-[10.5px] text-[var(--muted)]">
                                    {lang.nativeLabel}
                                  </span>
                                )}
                              </span>
                              <span className="inline-flex shrink-0 items-center gap-1.5">
                                <span className="font-mono text-[9.5px] font-semibold text-[var(--muted)]">
                                  {lang.shortCode}
                                </span>
                                {isSelected && (
                                  <Check
                                    className="h-3.5 w-3.5 text-[var(--accent)]"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {totalRemainingCount > 0 && (
                        <>
                          <div
                            role="separator"
                            className="my-1 border-t border-[var(--line)]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setLangMenuOpen(false);
                              setAddOpen(true);
                            }}
                            className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--accent)] transition-colors hover:bg-slate-900/[0.045] dark:hover:bg-white/[0.06]"
                          >
                            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Ajouter une langue</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Add DeepL language selector panel */}
              {addOpen && (
                <div className="mt-2.5 rounded-xl border border-[var(--line-strong)] bg-white/92 p-2.5 backdrop-blur-md dark:bg-[#101118]/92">
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 dark:bg-[#0b0c12]">
                    <Search className="h-3.5 w-3.5 shrink-0 text-[var(--faint)]" aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={langQuery}
                      onChange={(e) => setLangQuery(e.target.value)}
                      placeholder="Rechercher une langue DeepL (ex. arabe, allemand)…"
                      className="min-w-0 flex-1 bg-transparent text-xs text-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Fermer la liste des langues"
                      onClick={() => setAddOpen(false)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/10"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>

                  {addableLanguages.length === 0 ? (
                    <p className="py-4 text-center text-[11.5px] text-[var(--muted)]">
                      Aucune autre langue correspondante.
                    </p>
                  ) : (
                    <div className="mt-2 grid max-h-44 grid-cols-1 gap-1 overflow-y-auto pr-0.5 sm:grid-cols-2">
                      {addableLanguages.map((lang) => (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => {
                            onAddLanguage(lang.code, supplier.id);
                            setAddOpen(false);
                          }}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-slate-900/[0.045] dark:hover:bg-white/[0.07]"
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-medium text-[var(--ink)]">{lang.label}</span>
                            <span className="ml-1.5 text-[10.5px] text-[var(--muted)]">
                              {lang.nativeLabel}
                            </span>
                          </span>
                          <span className="shrink-0 rounded bg-slate-900/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--muted)] dark:bg-white/10">
                            {lang.shortCode}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="mt-2 flex items-center gap-1 text-[10px] text-[var(--faint)]">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    La langue ajoutée devient disponible pour tous les fournisseurs.
                  </p>
                </div>
              )}
            </div>
          ) : translationEnabled ? (
            <div className="flex items-center gap-2 text-[11.5px] text-[var(--muted)]">
              <Languages className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span>
                Traduction automatique active ·{' '}
                <span className="font-medium text-[var(--ink-soft)]">
                  Français ↔ {activeLangLabel}
                </span>
              </span>
            </div>
          ) : undefined
        ) : undefined
      }
      size="md"
      footer={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
            <p>
              Expéditeur actif :{' '}
              <span className="font-medium text-[var(--ink)]">{currentActor.name}</span> (
              {currentActor.roleLabel})
            </p>
            {supplier && translationEnabled && (
              <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                <Languages className="h-3 w-3" aria-hidden="true" />
                {isInternal
                  ? `FR → ${activeLangLabel}`
                  : `Traduit → Français`}
              </span>
            )}
          </div>
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={draft}
              disabled={isSending}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                supplier && translationEnabled && isInternal
                  ? `Écrire en français (traduit en ${activeLangLabel.toLowerCase()})…`
                  : 'Écrire un message… (Entrée pour envoyer)'
              }
              className="obs-input min-h-[42px] flex-1 resize-none rounded-xl px-3 py-2 text-sm disabled:opacity-60"
            />
            <button
              type="button"
              disabled={!draft.trim() || isSending}
              onClick={() => void handleSend()}
              aria-label="Envoyer le message"
              className="obs-btn-primary h-10 shrink-0 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>{translationEnabled ? 'Traduction…' : 'Envoi…'}</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Envoyer</span>
                </>
              )}
            </button>
          </div>
        </div>
      }
    >
      {estimation && (
        <div className="space-y-4">
          {estimation.status === 'retourne' && estimation.returnReason && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-[#ff7a8a]/25 dark:bg-[#ff7a8a]/10 dark:text-[#ffb3bc]">
              <span className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                Dossier retourné :
              </span>{' '}
              {estimation.returnReason}
            </div>
          )}

          {(() => {
            const chatMessages = (estimation.messages ?? []).filter((msg) => {
              const rawMsg = msg as any;
              const txt = String(
                msg.originalText ?? msg.content ?? rawMsg.body ?? rawMsg.text ?? '',
              );
              return !txt.startsWith('Paiement non confirmé :');
            });
            return chatMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <MessageSquare className="h-7 w-7 text-[var(--faint)]" />
              <p className="mt-3 text-sm font-medium text-[var(--ink)]">
                Aucun message pour le moment
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">
                Démarrez une discussion liée à ce dossier. Changez de rôle en haut pour vérifier la
                réception en direct.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {chatMessages.map((msg) => {
                const rawMsg = msg as any;
                const senderName =
                  msg.sender?.name || rawMsg.senderName || 'Équipe PixiaTech';
                const senderRoleLabel =
                  msg.sender?.roleLabel ||
                  (rawMsg.senderRole === 'admin'
                    ? 'Administrateur'
                    : rawMsg.senderRole === 'commercial'
                      ? 'Commercial'
                      : 'Système');
                const senderAvatar = msg.sender?.avatarUrl;
                const senderInitials =
                  msg.sender?.initials ||
                  senderName
                    .split(/\s+/)
                    .map((p: string) => p[0] || '')
                    .join('')
                    .slice(0, 2)
                    .toUpperCase() ||
                  'PX';
                const msgTimestamp = msg.timestamp || rawMsg.createdAt || new Date().toISOString();
                const isMine = msg.senderSide
                  ? msg.senderSide === currentSide
                  : currentSide === 'internal' &&
                    (rawMsg.senderRole === 'admin' || rawMsg.senderRole === 'commercial');
                const originalText = msg.originalText ?? msg.content ?? rawMsg.body ?? rawMsg.text ?? '';
                const hasTranslation =
                  msg.translationStatus === 'translated' &&
                  Boolean(msg.translatedText && msg.translatedText.trim());
                const primaryText =
                  hasTranslation && !isMine ? msg.translatedText! : originalText;
                const secondaryText =
                  hasTranslation ? (!isMine ? originalText : msg.translatedText!) : null;
                const isRevealed = Boolean(revealedIds[msg.id]);
                const srcTag = getLanguageShortCode(msg.sourceLang);
                const tgtTag = getLanguageShortCode(msg.targetLang);

                let fallbackNotice: string | null = null;
                if (msg.translationStatus === 'unavailable') {
                  if (msg.senderSide === 'internal') {
                    fallbackNotice = 'Traduction indisponible, message envoyé en français';
                  } else if (isInternal) {
                    fallbackNotice =
                      'Traduction indisponible, message affiché en version originale';
                  } else {
                    fallbackNotice = 'Traduction indisponible, message envoyé sans traduction';
                  }
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
                      <UserAvatar
                        name={senderName}
                        src={senderAvatar}
                        initials={senderInitials}
                        size="xs"
                      />
                      <span className="font-medium text-[var(--ink-soft)]">{senderName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(msgTimestamp)}</span>
                    </div>
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        isMine
                          ? 'bg-blue-600/12 text-slate-950 ring-1 ring-blue-600/25 dark:bg-[#84a9ff]/20 dark:text-[#f2f4ff] dark:ring-[#84a9ff]/35'
                          : 'bg-slate-900/[0.045] text-[var(--ink)] ring-1 ring-[var(--line)] dark:bg-white/[0.045]'
                      }`}
                    >
                      <p dir="auto" className="whitespace-pre-wrap break-words">
                        {primaryText}
                      </p>

                      {hasTranslation && secondaryText && isRevealed && (
                        <div className="mt-2 border-t border-slate-900/10 pt-2 text-xs leading-relaxed text-[var(--muted)] dark:border-white/12">
                          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide opacity-80">
                            {isMine
                              ? `Traduction (${tgtTag})`
                              : `Original${srcTag ? ` (${srcTag})` : ''}`}
                          </span>
                          <p dir="auto" className="whitespace-pre-wrap break-words">
                            {secondaryText}
                          </p>
                        </div>
                      )}
                    </div>

                    <div
                      className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[var(--faint)] ${
                        isMine ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <span>{senderRoleLabel}</span>
                      {hasTranslation && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => toggleReveal(msg.id)}
                            className="inline-flex items-center gap-1 font-medium text-[var(--muted)] underline-offset-2 transition-colors hover:text-[var(--ink)] hover:underline"
                          >
                            <Languages className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>
                              {isMine
                                ? isRevealed
                                  ? 'Masquer la traduction'
                                  : `Voir la traduction (${tgtTag})`
                                : isRevealed
                                  ? 'Masquer l’original'
                                  : `Traduit${srcTag && tgtTag ? ` (${srcTag} → ${tgtTag})` : ''} · Voir l’original`}
                            </span>
                          </button>
                        </>
                      )}
                    </div>

                    {fallbackNotice && (
                      <p
                        className={`mt-1 inline-flex items-center gap-1 text-[10.5px] text-amber-700 dark:text-[#f3ad66] ${
                          isMine ? 'justify-end text-right' : 'justify-start text-left'
                        }`}
                      >
                        <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{fallbackNotice}</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          );
          })()}
          <div ref={bottomRef} />
        </div>
      )}
    </SlideOver>
  );
}
