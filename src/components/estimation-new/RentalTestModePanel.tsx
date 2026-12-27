'use client';

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Clock,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  classifyRentalAlertUrgency,
  formatClockOffsetLabel,
  getSimulatedNowMs,
  isTestRental,
  type RentalAlertOrderLike,
} from '@/lib/estimation-new/shared/rentalAlerts';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';

interface RentalTestModePanelProps {
  estimations: readonly RentalAlertOrderLike[];
  clockOffsetMs: number;
  busy?: boolean;
  onAdvanceClock: (deltaMs: number) => void;
  onSetClockOffset: (offsetMs: number) => void;
  onResetClock: () => void;
  onRegenerateTestData: () => void;
  onDeleteTestData: () => void;
}

const HOUR_MS = 3_600_000;
const MAX_OFFSET_HOURS = 48;

export const RentalTestModePanel: React.FC<RentalTestModePanelProps> = ({
  estimations,
  clockOffsetMs,
  busy = false,
  onAdvanceClock,
  onSetClockOffset,
  onResetClock,
  onRegenerateTestData,
  onDeleteTestData,
}) => {
  const {t} = useAppLang();
  const [open, setOpen] = useState(false);
  const [realNowMs, setRealNowMs] = useState(() => Date.now());
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setRealNowMs(Date.now());
    const id = window.setInterval(() => setRealNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const simulatedNowMs = getSimulatedNowMs(realNowMs, clockOffsetMs);
  const offsetHours = Math.round(clockOffsetMs / HOUR_MS);
  const hasOffset = clockOffsetMs > 0;

  const stats = useMemo(() => {
    const testOrders = estimations.filter(isTestRental);
    let activeLoue = 0;
    let overdue = 0;
    let today = 0;
    let tomorrow = 0;
    let future = 0;
    let closed = 0;

    for (const est of testOrders) {
      if (est.status !== 'loue') {
        closed += 1;
        continue;
      }
      activeLoue += 1;
      const info = classifyRentalAlertUrgency(est, simulatedNowMs);
      if (!info) future += 1;
      else if (info.urgency === 'overdue') overdue += 1;
      else if (info.urgency === 'today') today += 1;
      else tomorrow += 1;
    }

    return {
      total: testOrders.length,
      activeLoue,
      overdue,
      today,
      tomorrow,
      future,
      closed,
    };
  }, [estimations, simulatedNowMs]);

  const formattedClock = useMemo(() => {
    const dt = new Date(simulatedNowMs);
    return dt.toLocaleString('fr-FR', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [simulatedNowMs]);

  const offsetLabel = formatClockOffsetLabel(clockOffsetMs);

  return (
    <div ref={panelRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Outil de simulation réservé à l’administrateur (Mode test)"
        className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-dashed px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
          open || hasOffset || stats.total > 0
            ? 'border-amber-500/60 bg-amber-500/12 text-amber-800 hover:bg-amber-500/18 dark:border-amber-400/50 dark:bg-amber-400/12 dark:text-amber-200 dark:hover:bg-amber-400/20'
            : 'border-[var(--line-strong)] bg-transparent text-[var(--muted)] hover:border-amber-500/50 hover:text-amber-700 dark:hover:text-amber-300'
        }`}
      >
        <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t.testMode}</span>
        {hasOffset && (
          <span className="rounded-full bg-amber-600/20 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-amber-900 dark:bg-amber-300/20 dark:text-amber-100 tabular-nums">
            {offsetLabel}
          </span>
        )}
        {!hasOffset && stats.total > 0 && (
          <span className="rounded-full bg-amber-600/15 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-amber-900 dark:bg-amber-300/15 dark:text-amber-100 tabular-nums">
            {stats.total}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-[70] mt-2 w-[340px] max-w-[calc(100vw-2rem)]">
          <div
            role="dialog"
            aria-label="Mode test — Simulation Fin de location"
            className="obs-panel w-full rounded-2xl border border-dashed border-amber-500/45 p-3.5 shadow-2xl dark:border-amber-400/35"
          >
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <FlaskConical
                  className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300"
                  aria-hidden="true"
                />
                <span className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                  Mode test
                </span>
                <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">
                  Admin
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--muted)]">
                Simule les fins de location et l’écoulement du temps sans modifier les vrais dossiers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fermer le panneau Mode test"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-slate-900/5 hover:text-[var(--ink)] dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Live simulated clock */}
          <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/70 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
                <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                Heure simulée
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  hasOffset
                    ? 'bg-amber-500/20 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200'
                    : 'bg-slate-500/10 text-[var(--muted)]'
                }`}
              >
                {offsetLabel}
              </span>
            </div>
            <div className="mt-1 font-mono text-sm font-semibold capitalize text-[var(--ink)] tabular-nums">
              {formattedClock}
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              {[
                {label: '+1 h', delta: HOUR_MS},
                {label: '+6 h', delta: 6 * HOUR_MS},
                {label: '+24 h', delta: 24 * HOUR_MS},
              ].map((step) => (
                <button
                  key={step.label}
                  type="button"
                  onClick={() => onAdvanceClock(step.delta)}
                  className="obs-btn h-7 cursor-pointer rounded-lg px-2 font-mono text-[11px] font-semibold tabular-nums hover:border-amber-500/50 hover:text-amber-700 dark:hover:text-amber-200"
                >
                  {step.label}
                </button>
              ))}
            </div>

            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[10.5px] text-[var(--muted)]">
                <span>Décalage horloge</span>
                <span className="font-mono tabular-nums">{offsetHours} h / {MAX_OFFSET_HOURS} h</span>
              </div>
              <input
                type="range"
                min={0}
                max={MAX_OFFSET_HOURS}
                step={1}
                value={Math.min(MAX_OFFSET_HOURS, Math.max(0, offsetHours))}
                onChange={(e) => onSetClockOffset(Number(e.target.value) * HOUR_MS)}
                aria-label="Décaler l’horloge simulée en heures"
                className="mt-1 w-full cursor-pointer accent-amber-500"
              />
            </div>

            {hasOffset && (
              <button
                type="button"
                onClick={onResetClock}
                className="mt-2 inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-500/20 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200 dark:hover:bg-amber-400/20"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Revenir à l’heure réelle</span>
              </button>
            )}
          </div>

          {/* Test dataset status */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 font-mono font-medium text-[var(--ink)] tabular-nums">
              {stats.total} TEST
            </span>
            {stats.overdue > 0 && (
              <span className="rounded-md bg-red-500/15 px-2 py-0.5 font-mono font-semibold text-red-700 dark:text-red-300 tabular-nums">
                {stats.overdue} retard
              </span>
            )}
            {stats.today > 0 && (
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono font-semibold text-amber-800 dark:text-amber-200 tabular-nums">
                {stats.today} auj.
              </span>
            )}
            {stats.tomorrow > 0 && (
              <span className="rounded-md bg-orange-500/12 px-2 py-0.5 font-mono font-medium text-orange-700 dark:text-orange-300 tabular-nums">
                {stats.tomorrow} demain
              </span>
            )}
            {stats.future > 0 && (
              <span className="rounded-md bg-slate-500/10 px-2 py-0.5 font-mono text-[var(--muted)] tabular-nums">
                {stats.future} +5 j
              </span>
            )}
            {stats.closed > 0 && (
              <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                {stats.closed} clôturé{stats.closed > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {/* Dataset actions */}
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onRegenerateTestData}
              className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-500 dark:text-[#111] dark:hover:bg-amber-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Régénérer les données de test (7)</span>
            </button>
            <button
              type="button"
              disabled={busy || stats.total === 0}
              onClick={onDeleteTestData}
              className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-500/18 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-400/30 dark:bg-red-500/12 dark:text-red-300 dark:hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Supprimer les données de test</span>
            </button>
          </div>

          <p className="mt-2.5 text-[10.5px] leading-snug text-[var(--faint)]">
            Numéros <span className="font-mono">CMD-LOC-TEST-001</span> à <span className="font-mono">007</span>. Exclus des totaux, statistiques et exports.
          </p>
          </div>
        </div>
      )}
    </div>
  );
};
