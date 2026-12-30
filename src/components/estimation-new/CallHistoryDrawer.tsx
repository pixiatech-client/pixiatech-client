'use client';

import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  Loader2,
  Lock,
  MessageSquarePlus,
  Phone,
  PhoneCall,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {
  formatReminderLeadTime,
  getCallbackUrgency,
  getCallOutcomeLabel,
  type CallLogEntry,
  type CallOutcome,
} from '@/lib/estimation-new/shared/calls';
import type {Customer, UserRole} from '@/lib/estimation-new/types/estimation';
import {formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';

interface CallHistoryDrawerProps {
  open: boolean;
  customerName: string;
  customer?: Customer;
  customerId: string;
  phone?: string;
  calls: CallLogEntry[];
  role: UserRole;
  onClose: () => void;
  onStartCall?: () => void;
  onAddCorrection: (callId: string, text: string) => Promise<void>;
}

const OUTCOME_BADGE_CLASSES: Record<CallOutcome, string> = {
  client_joint:
    'bg-emerald-500/12 text-emerald-800 ring-1 ring-inset ring-emerald-600/25 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7]',
  pas_de_reponse:
    'bg-amber-500/12 text-amber-800 ring-1 ring-inset ring-amber-600/25 dark:bg-[#f3ad66]/15 dark:text-[#f7c894]',
  occupe:
    'bg-orange-500/12 text-orange-800 ring-1 ring-inset ring-orange-600/25 dark:bg-orange-400/15 dark:text-orange-200',
  rappelez_moi:
    'bg-sky-500/12 text-sky-800 ring-1 ring-inset ring-sky-600/25 dark:bg-[#6ecbff]/15 dark:text-[#98dbff]',
  faux_numero:
    'bg-rose-500/12 text-rose-800 ring-1 ring-inset ring-rose-600/25 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc]',
  non_interesse:
    'bg-slate-500/12 text-slate-700 ring-1 ring-inset ring-slate-500/25 dark:bg-white/10 dark:text-[#d4d2df]',
  autre:
    'bg-violet-500/12 text-violet-800 ring-1 ring-inset ring-violet-600/25 dark:bg-[#c59bff]/15 dark:text-[#dbc2ff]',
};

export function CallHistoryDrawer({
  open,
  customerName,
  customer,
  customerId,
  phone,
  calls,
  role,
  onClose,
  onStartCall,
  onAddCorrection,
}: CallHistoryDrawerProps) {
  const canEdit = role === 'admin' || role === 'commercial';
  const [editingCallId, setEditingCallId] = useState<string | null>(null);
  const [correctionDraft, setCorrectionDraft] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingCallId(null);
      setCorrectionDraft('');
      setSavingId(null);
      setErrorMsg(null);
    }
  }, [open, customerId]);

  const sortedCalls = [...calls].sort((a, b) => Date.parse(b.calledAt) - Date.parse(a.calledAt));

  const handleSaveCorrection = async (callId: string) => {
    const trimmed = correctionDraft.trim();
    if (!trimmed) {
      setErrorMsg('Saisissez votre note de correction.');
      return;
    }
    setSavingId(callId);
    setErrorMsg(null);
    try {
      await onAddCorrection(callId, trimmed);
      setEditingCallId(null);
      setCorrectionDraft('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de l’ajout.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      size="lg"
      allowFullscreen
      title="Historique des appels"
      subtitle={
        <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-soft)]">
            <UserAvatar
              name={customerName}
              src={customer?.avatarUrl}
              customerId={customerId}
              size="sm"
            />
            {customerName}
          </span>
          {phone && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{phone}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {sortedCalls.length} appel{sortedCalls.length > 1 ? 's' : ''}
          </span>
        </span>
      }
      headerExtra={
        canEdit && onStartCall ? (
          <button
            type="button"
            onClick={onStartCall}
            className="obs-btn-primary h-8 rounded-full px-3 text-xs font-semibold whitespace-nowrap"
          >
            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nouvel appel</span>
          </button>
        ) : undefined
      }
      footer={
        <div className="flex w-full items-center justify-between gap-3 text-[11px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              Appels non supprimables · conservés même en archive ou corbeille
            </span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn shrink-0 rounded-full px-4 py-1.5 text-xs font-medium"
          >
            Fermer
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {!canEdit && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.025] px-3 py-2 text-xs text-[var(--muted)] dark:bg-white/[0.03]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Lecture seule : seul un administrateur ou un commercial peut enregistrer un appel.</span>
          </div>
        )}

        {sortedCalls.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)] bg-slate-900/[0.03] text-[var(--faint)] dark:bg-white/[0.04]">
              <Phone className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium text-[var(--ink)]">Aucun appel enregistré</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">
              Utilisez l’icône téléphone à côté du numéro du client dans la fiche pour appeler et
              garder une trace.
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {sortedCalls.map((call) => {
              const urgency = getCallbackUrgency(call.callbackAt);
              const isEditing = editingCallId === call.id;
              return (
                <li
                  key={call.id}
                  className="rounded-2xl border border-[var(--line)] bg-white/80 p-3.5 dark:bg-white/[0.025]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${OUTCOME_BADGE_CLASSES[call.outcome]}`}
                      >
                        {getCallOutcomeLabel(call.outcome, call.otherLabel)}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                        {call.orderNumber || call.estimationNumber}
                      </span>
                      {call.phone && (
                        <span className="font-mono text-[11px] text-[var(--faint)] tabular-nums">
                          · {call.phone}
                        </span>
                      )}
                    </div>
                    <time
                      dateTime={call.calledAt}
                      className="font-mono text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap"
                    >
                      {formatDateTime(call.calledAt, true)}
                    </time>
                  </div>

                  {/* Author row with shared avatar */}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <UserAvatar
                      name={call.callerName}
                      src={call.callerAvatarUrl}
                      initials={call.callerInitials}
                      size="sm"
                    />
                    <span className="font-medium text-[var(--ink-soft)]">{call.callerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{call.callerRoleLabel}</span>
                  </div>

                  {/* Scheduled callback badge */}
                  {call.callbackAt && (
                    <div
                      className={`mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                        urgency === 'overdue'
                          ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-[#ffb3bc]'
                          : urgency === 'today'
                            ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-[#f7c894]'
                            : 'border-sky-500/25 bg-sky-500/[0.08] text-sky-800 dark:text-[#98dbff]'
                      }`}
                    >
                      {urgency === 'overdue' ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="font-semibold">
                        {urgency === 'overdue'
                          ? 'Rappel en retard :'
                          : urgency === 'today'
                            ? 'Rappel aujourd’hui :'
                            : 'Rappel prévu :'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDateTime(call.callbackAt)}
                      </span>
                      {call.reminderEnabled && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] font-medium dark:bg-white/[0.1]">
                          <Bell className="h-2.5 w-2.5" aria-hidden="true" />
                          Alerte {formatReminderLeadTime(call.reminderMinutesBefore)}
                        </span>
                      )}
                    </div>
                  )}

                  {call.note && (
                    <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink-soft)]">
                      {call.note}
                    </p>
                  )}

                  {/* Append-only correction notes */}
                  {(call.corrections ?? []).length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-[var(--line)] pt-2.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Notes de correction ({(call.corrections ?? []).length})
                      </p>
                      {(call.corrections ?? []).map((cor) => (
                        <div
                          key={cor.id}
                          className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-3 py-2 text-xs dark:bg-white/[0.025]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-soft)]">
                              <UserAvatar
                                name={cor.authorName}
                                src={cor.authorAvatarUrl}
                                initials={cor.authorInitials}
                                size="xs"
                              />
                              {cor.authorName}
                            </span>
                            <time
                              dateTime={cor.createdAt}
                              className="font-mono text-[10.5px] tabular-nums"
                            >
                              {formatDateTime(cor.createdAt)}
                            </time>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--ink-soft)]">
                            {cor.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline correction form (admin & commercial only) */}
                  {canEdit && (
                    <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            maxLength={600}
                            value={correctionDraft}
                            onChange={(e) => {
                              setCorrectionDraft(e.target.value);
                              setErrorMsg(null);
                            }}
                            placeholder="Préciser ou corriger une information sur cet appel…"
                            className="obs-input w-full resize-none rounded-xl px-3 py-2 text-xs"
                          />
                          {errorMsg && (
                            <p className="text-[11px] text-rose-700 dark:text-[#ffb3bc]">
                              {errorMsg}
                            </p>
                          )}
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={savingId === call.id}
                              onClick={() => {
                                setEditingCallId(null);
                                setCorrectionDraft('');
                                setErrorMsg(null);
                              }}
                              className="obs-btn rounded-full px-3 py-1 text-[11px] font-medium"
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              disabled={savingId === call.id}
                              onClick={() => void handleSaveCorrection(call.id)}
                              className="obs-btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold"
                            >
                              {savingId === call.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Check className="h-3 w-3" />
                              )}
                              Ajouter
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCallId(call.id);
                            setCorrectionDraft('');
                            setErrorMsg(null);
                          }}
                          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ajouter une note de correction</span>
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </SlideOver>
  );
}
