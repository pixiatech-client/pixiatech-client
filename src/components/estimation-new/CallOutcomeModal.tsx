'use client';

import {
  ArrowLeft,
  Bell,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Phone,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  MessageSquareText,
  UserX,
  HelpCircle,
  Loader2,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState, type ComponentType} from 'react';
import {
  CALL_OUTCOMES,
  DAY_PERIOD_PRESETS,
  REMINDER_PRESETS,
  type CallOutcome,
  type CreateCallPayload,
} from '@/lib/estimation-new/shared/calls';
import type {ActorProfile, Customer, Estimation} from '@/lib/estimation-new/types/estimation';
import {formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {Modal} from './Modal';
import {UserAvatar} from './UserAvatar';

interface CallOutcomeModalProps {
  open: boolean;
  estimation: Estimation | null;
  customer?: Customer;
  currentActor: ActorProfile;
  onClose: () => void;
  onSave: (payload: CreateCallPayload) => Promise<void>;
}

const OUTCOME_ICONS: Record<CallOutcome, ComponentType<{className?: string}>> = {
  client_joint: PhoneCall,
  pas_de_reponse: PhoneMissed,
  occupe: Phone,
  rappelez_moi: CalendarClock,
  faux_numero: PhoneOff,
  non_interesse: UserX,
  autre: HelpCircle,
};

const OUTCOME_ACTIVE_STYLES: Record<CallOutcome, string> = {
  client_joint:
    'border-emerald-600/50 bg-emerald-500/12 text-emerald-900 dark:border-[#4fdc9f]/50 dark:bg-[#4fdc9f]/15 dark:text-[#6ee7b7]',
  pas_de_reponse:
    'border-amber-600/50 bg-amber-500/12 text-amber-900 dark:border-[#f3ad66]/50 dark:bg-[#f3ad66]/15 dark:text-[#f7c894]',
  occupe:
    'border-orange-600/50 bg-orange-500/12 text-orange-900 dark:border-orange-400/50 dark:bg-orange-400/15 dark:text-orange-200',
  rappelez_moi:
    'border-sky-600/50 bg-sky-500/12 text-sky-900 dark:border-[#6ecbff]/50 dark:bg-[#6ecbff]/15 dark:text-[#98dbff]',
  faux_numero:
    'border-rose-600/50 bg-rose-500/12 text-rose-900 dark:border-[#ff7a8a]/50 dark:bg-[#ff7a8a]/15 dark:text-[#ffb3bc]',
  non_interesse:
    'border-slate-500/50 bg-slate-500/12 text-slate-900 dark:border-white/30 dark:bg-white/10 dark:text-[#e2e1eb]',
  autre:
    'border-violet-600/50 bg-violet-500/12 text-violet-900 dark:border-[#c59bff]/50 dark:bg-[#c59bff]/15 dark:text-[#dbc2ff]',
};

const WEEKDAYS_FR = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'];
const MONTHS_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

function toYmdLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayFr(ymd: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function buildCalendarCells(year: number, month: number): Array<{date: Date; inMonth: boolean}> {
  const first = new Date(year, month, 1);
  // Convert JS Sunday=0 to Monday=0
  const startOffset = (first.getDay() + 6) % 7;
  const cells: Array<{date: Date; inMonth: boolean}> = [];
  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(year, month, 1 - startOffset + i);
    cells.push({date: dt, inMonth: dt.getMonth() === month});
  }
  return cells;
}

export function CallOutcomeModal({
  open,
  estimation,
  customer,
  currentActor,
  onClose,
  onSave,
}: CallOutcomeModalProps) {
  const today = useMemo(() => new Date(), [open]);
  const todayYmd = useMemo(() => toYmdLocal(today), [today]);

  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [otherLabel, setOtherLabel] = useState('');
  const [note, setNote] = useState('');

  // Callback calendar -> time slider
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('15:00');
  const [calStep, setCalStep] = useState<'date' | 'time'>('date');
  const [callbackValidated, setCallbackValidated] = useState(false);

  // Reminder before call
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderMode, setReminderMode] = useState<'10m' | '1h' | '2d' | 'custom'>('1h');
  const [customReminderValue, setCustomReminderValue] = useState(30);
  const [customReminderUnit, setCustomReminderUnit] = useState<'minutes' | 'heures' | 'jours'>(
    'minutes',
  );

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    setOutcome(null);
    setOtherLabel('');
    setNote('');
    setCalYear(now.getFullYear());
    setCalMonth(now.getMonth());
    setSelectedDate('');
    setSelectedTime('15:00');
    setCalStep('date');
    setCallbackValidated(false);
    setReminderEnabled(false);
    setReminderMode('1h');
    setCustomReminderValue(30);
    setCustomReminderUnit('minutes');
    setError(null);
    setSaving(false);
  }, [open, estimation?.id]);

  if (!estimation) return null;

  const clientDisplay = estimation.client.company || estimation.client.name || 'Client';
  const phone = estimation.client.phone || '';
  const calendarCells = buildCalendarCells(calYear, calMonth);

  const resolvedMinutesBefore = (() => {
    if (!reminderEnabled) return undefined;
    if (reminderMode === 'custom') {
      const val = Math.max(1, Math.round(customReminderValue || 1));
      if (customReminderUnit === 'jours') return val * 24 * 60;
      if (customReminderUnit === 'heures') return val * 60;
      return val;
    }
    return REMINDER_PRESETS.find((p) => p.id === reminderMode)?.minutesBefore ?? 60;
  })();

  const callbackIso = (() => {
    if (outcome !== 'rappelez_moi' || !selectedDate) return undefined;
    const [y, m, d] = selectedDate.split('-').map(Number);
    const [hh, mm] = (selectedTime || '09:00').split(':').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
    if (Number.isNaN(dt.getTime())) return undefined;
    return dt.toISOString();
  })();

  const handleSelectOutcome = (id: CallOutcome) => {
    setOutcome(id);
    setError(null);
    if (id === 'rappelez_moi' && !selectedDate) {
      setCalStep('date');
      setCallbackValidated(false);
    }
  };

  const handlePickDay = (ymd: string) => {
    setSelectedDate(ymd);
    setCallbackValidated(false);
    setError(null);
    // Slide calendar right-to-left to the time/period selector
    setCalStep('time');
  };

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleSubmit = async () => {
    if (!outcome) {
      setError('Sélectionnez un résultat d’appel.');
      return;
    }
    if (outcome === 'autre' && !otherLabel.trim()) {
      setError('Précisez brièvement le cas « Autre ».');
      return;
    }
    if (outcome === 'rappelez_moi' && !callbackIso) {
      setError('Choisissez un jour et une heure de rappel.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        orderId: estimation.id,
        orderNumber: estimation.orderNumber,
        estimationNumber: estimation.number,
        customerId: estimation.customerId,
        customerName: clientDisplay,
        phone,
        outcome,
        otherLabel: outcome === 'autre' ? otherLabel.trim() : undefined,
        callbackAt: outcome === 'rappelez_moi' ? callbackIso : undefined,
        reminderEnabled: outcome === 'rappelez_moi' && reminderEnabled,
        reminderMinutesBefore:
          outcome === 'rappelez_moi' && reminderEnabled ? resolvedMinutesBefore : undefined,
        note: note.trim() || undefined,
        callerAvatarUrl: currentActor.avatarUrl,
        callerInitials: currentActor.initials,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Résultat de l’appel"
      subtitle={
        <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-soft)]">
            <UserAvatar
              name={clientDisplay}
              src={customer?.avatarUrl}
              customerId={estimation.customerId}
              size="sm"
            />
            {clientDisplay}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{estimation.orderNumber || estimation.number}</span>
          {phone && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{phone}</span>
            </>
          )}
        </span>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-[var(--muted)]">
            <UserAvatar
              name={currentActor.name}
              src={currentActor.avatarUrl}
              initials={currentActor.initials}
              size="sm"
            />
            <span className="truncate">
              Enregistré par <strong className="font-medium text-[var(--ink-soft)]">{currentActor.name}</strong> ·{' '}
              {formatDateTime(new Date().toISOString())}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="obs-btn rounded-full px-3.5 py-1.5 text-xs font-medium"
            >
              Plus tard
            </button>
            <button
              type="button"
              disabled={saving || !outcome}
              onClick={() => void handleSubmit()}
              className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Enregistrer</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Preset outcomes grid */}
        <div>
          <p className="mb-2 text-[11.5px] font-semibold text-[var(--ink-soft)]">
            Quel a été le résultat de cet appel ?
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CALL_OUTCOMES.map((opt) => {
              const Icon = OUTCOME_ICONS[opt.id];
              const selected = outcome === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectOutcome(opt.id)}
                  className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    selected
                      ? `${OUTCOME_ACTIVE_STYLES[opt.id]} shadow-xs ring-1 ring-current/15`
                      : 'border-[var(--line)] bg-slate-900/[0.02] text-[var(--ink-soft)] hover:border-[var(--line-strong)] hover:bg-slate-900/[0.04] dark:bg-white/[0.025] dark:hover:bg-white/[0.05]'
                  } ${opt.id === 'autre' ? 'sm:col-span-2' : ''}`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-semibold leading-tight">
                      {opt.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] opacity-80">{opt.description}</span>
                  </span>
                  {selected && <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-send SMS & Email notice strictly for unreachable / busy outcomes */}
        {(outcome === 'occupe' || outcome === 'pas_de_reponse') && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-[11.5px] text-amber-900 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/[0.1] dark:text-[#f7c894]">
            <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              Un <strong className="font-semibold">SMS et un e-mail automatiques</strong> seront
              envoyés au client avec la date et l’heure de l’appel (modèle{' '}
              <span className="italic">Appel injoignable</span> modifiable dans les Paramètres).
            </p>
          </div>
        )}

        {/* "Autre" inline text field */}
        {outcome === 'autre' && (
          <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3 dark:bg-white/[0.025]">
            <label
              htmlFor="call-other-label"
              className="mb-1.5 block text-[11.5px] font-medium text-[var(--ink-soft)]"
            >
              Précisez le résultat de l’appel
            </label>
            <input
              id="call-other-label"
              type="text"
              maxLength={140}
              value={otherLabel}
              onChange={(e) => {
                setOtherLabel(e.target.value);
                setError(null);
              }}
              placeholder="Ex. : Standard fermé, secrétaire demande un e-mail…"
              className="obs-input w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>
        )}

        {/* "Rappelez-moi" sliding Calendar -> Time picker */}
        {outcome === 'rappelez_moi' && (
          <div className="overflow-hidden rounded-2xl border border-sky-600/25 bg-sky-500/[0.04] dark:border-[#6ecbff]/25 dark:bg-[#6ecbff]/[0.05]">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                <CalendarClock className="h-4 w-4 shrink-0 text-sky-700 dark:text-[#6ecbff]" />
                <span className="truncate">
                  {calStep === 'date'
                    ? 'Choisir le jour du rappel'
                    : 'Choisir l’heure du rappel'}
                </span>
              </div>
              {selectedDate && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10.5px] font-medium text-sky-800 tabular-nums dark:text-[#98dbff]">
                  {formatDayFr(selectedDate)}
                  {callbackValidated ? ` · ${selectedTime}` : ''}
                </span>
              )}
            </div>

            {/* Horizontal two-pane slide container */}
            <div className="relative overflow-hidden">
              <div
                className="flex w-[200%] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{
                  transform: calStep === 'date' ? 'translateX(0%)' : 'translateX(-50%)',
                }}
              >
                {/* Pane 1: Calendar */}
                <div className="w-1/2 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={handlePrevMonth}
                      aria-label="Mois précédent"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-white/70 text-[var(--ink-soft)] hover:bg-white dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      {MONTHS_FR[calMonth]} {calYear}
                    </span>
                    <button
                      type="button"
                      onClick={handleNextMonth}
                      aria-label="Mois suivant"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-white/70 text-[var(--ink-soft)] hover:bg-white dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center">
                    {WEEKDAYS_FR.map((wd) => (
                      <div
                        key={wd}
                        className="py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]"
                      >
                        {wd}
                      </div>
                    ))}
                    {calendarCells.map(({date, inMonth}) => {
                      const ymd = toYmdLocal(date);
                      const isToday = ymd === todayYmd;
                      const isSelected = ymd === selectedDate;
                      const isPast = ymd < todayYmd;
                      return (
                        <button
                          key={ymd}
                          type="button"
                          disabled={isPast}
                          onClick={() => handlePickDay(ymd)}
                          className={`h-8 rounded-lg text-xs font-medium tabular-nums transition-all ${
                            isSelected
                              ? 'bg-[var(--accent)] font-semibold text-white shadow-xs dark:text-[#0b0d14]'
                              : isPast
                                ? 'cursor-not-allowed text-[var(--faint)]/45'
                                : inMonth
                                  ? isToday
                                    ? 'border border-[var(--accent)]/60 font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/10'
                                    : 'text-[var(--ink)] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                                  : 'text-[var(--faint)] hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          {date.getDate()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Pane 2: Time & period of day */}
                <div className="w-1/2 space-y-3.5 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCalStep('date')}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-white/80 px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] dark:bg-white/[0.06]"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Changer de jour
                    </button>
                    {selectedDate && (
                      <span className="text-[11.5px] font-semibold capitalize text-[var(--ink)]">
                        {formatDayFr(selectedDate)}
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 text-[11px] font-medium text-[var(--muted)]">
                      Période de la journée
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {DAY_PERIOD_PRESETS.map((preset) => {
                        const active = selectedTime === preset.time;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setSelectedTime(preset.time);
                              setCallbackValidated(true);
                            }}
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                              active
                                ? 'border-[var(--accent)]/60 bg-[var(--accent)]/12 font-semibold text-[var(--ink)]'
                                : 'border-[var(--line)] bg-white/70 text-[var(--ink-soft)] hover:border-[var(--line-strong)] dark:bg-white/[0.04]'
                            }`}
                          >
                            <span>{preset.label}</span>
                            <span className="font-mono text-[10.5px] text-[var(--muted)] tabular-nums">
                              {preset.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-white/60 px-3 py-2.5 dark:bg-white/[0.03]">
                    <label
                      htmlFor="call-exact-time"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-soft)]"
                    >
                      <Clock className="h-3.5 w-3.5 text-[var(--muted)]" />
                      Heure précise
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="call-exact-time"
                        type="time"
                        value={selectedTime}
                        onChange={(e) => {
                          setSelectedTime(e.target.value);
                          setCallbackValidated(false);
                        }}
                        className="obs-input rounded-lg px-2.5 py-1 font-mono text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setCallbackValidated(true)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                          callbackValidated
                            ? 'bg-emerald-600 text-white dark:bg-[#4fdc9f] dark:text-[#08120d]'
                            : 'obs-btn-primary'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        {callbackValidated ? 'Validé' : 'Valider'}
                      </button>
                    </div>
                  </div>

                  {/* Reminder before call (internal alert only) */}
                  <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white/60 p-3 dark:bg-white/[0.03]">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                          <Bell className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Me prévenir avant l’appel
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-[var(--muted)]">
                          Alerte envoyée uniquement à vous (commercial), jamais au client.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={reminderEnabled}
                        aria-label="Activer le rappel avant l’appel"
                        onClick={() => setReminderEnabled((prev) => !prev)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                          reminderEnabled
                            ? 'border-transparent bg-[var(--accent)]'
                            : 'border-[var(--line-strong)] bg-slate-900/[0.1] dark:bg-white/[0.12]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                            reminderEnabled ? 'translate-x-[17px]' : 'translate-x-[2px]'
                          }`}
                        />
                      </button>
                    </div>

                    {reminderEnabled && (
                      <div className="space-y-2 border-t border-[var(--line)] pt-2">
                        <div className="flex flex-wrap gap-1.5">
                          {REMINDER_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setReminderMode(preset.id as '10m' | '1h' | '2d')}
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                reminderMode === preset.id
                                  ? 'border-[var(--accent)]/60 bg-[var(--accent)]/12 text-[var(--ink)]'
                                  : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setReminderMode('custom')}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              reminderMode === 'custom'
                                ? 'border-[var(--accent)]/60 bg-[var(--accent)]/12 text-[var(--ink)]'
                                : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            Durée personnalisée
                          </button>
                        </div>

                        {reminderMode === 'custom' && (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={365}
                              value={customReminderValue}
                              onChange={(e) =>
                                setCustomReminderValue(
                                  Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                                )
                              }
                              aria-label="Durée avant rappel"
                              className="obs-input w-20 rounded-lg px-2.5 py-1 text-right font-mono text-xs tabular-nums"
                            />
                            <select
                              value={customReminderUnit}
                              onChange={(e) =>
                                setCustomReminderUnit(
                                  e.target.value as 'minutes' | 'heures' | 'jours',
                                )
                              }
                              aria-label="Unité de durée"
                              className="obs-input rounded-lg px-2.5 py-1 text-xs"
                            >
                              <option value="minutes">minutes avant</option>
                              <option value="heures">heures avant</option>
                              <option value="jours">jours avant</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Short optional note */}
        <div>
          <label
            htmlFor="call-note-input"
            className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--ink-soft)]"
          >
            <MessageSquareText className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
            Note libre (facultative)
          </label>
          <textarea
            id="call-note-input"
            rows={2}
            maxLength={600}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Un mot rapide pour vous souvenir de l’échange…"
            className="obs-input w-full resize-none rounded-xl px-3 py-2 text-xs leading-relaxed"
          />
        </div>

        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-[#ffb3bc]">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Fermer l’alerte"
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
