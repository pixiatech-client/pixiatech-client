'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useMemo, useState } from 'react';

export const MIN_RENTAL_LEAD_DAYS = 4;

/**
 * Formats a Date into a local YYYY-MM-DD string without UTC timezone shifts.
 */
export function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Parses a YYYY-MM-DD string into a local Date at 12:00:00 (noon) to avoid DST/UTC boundary issues.
 */
export function fromLocalIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/**
 * Returns local midnight Date for today + leadDays (default 4: today..today+3 disabled, today+4 first bookable).
 */
export function getMinBookableDate(leadDays = MIN_RENTAL_LEAD_DAYS): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + leadDays);
  return d;
}

export function getMinBookableIsoDate(leadDays = MIN_RENTAL_LEAD_DAYS): string {
  return toLocalIsoDate(getMinBookableDate(leadDays));
}

export interface CalendarBlockedPeriod {
  from: string;
  to: string;
  reasonFr?: string;
  reasonEn?: string;
}

export interface RentalRangeCalendarProps {
  variant?: 'light' | 'dark';
  lang?: 'fr' | 'en';
  startDate: string;
  endDate: string;
  blockedPeriods?: CalendarBlockedPeriod[];
  leadDays?: number;
  onDayClick: (iso: string) => void;
  showYearNav?: boolean;
}

export function RentalRangeCalendar({
  variant = 'light',
  lang = 'fr',
  startDate,
  endDate,
  blockedPeriods = [],
  leadDays = MIN_RENTAL_LEAD_DAYS,
  onDayClick,
  showYearNav = true,
}: RentalRangeCalendarProps) {
  const todayIso = toLocalIsoDate(new Date());
  const minBookableIso = getMinBookableIsoDate(leadDays);
  const minBookableYear = Number(minBookableIso.slice(0, 4));

  const [viewYear, setViewYear] = useState(() => {
    if (startDate && startDate >= minBookableIso) return Number(startDate.slice(0, 4));
    return Number(minBookableIso.slice(0, 4));
  });
  const [viewMonth, setViewMonth] = useState(() => {
    if (startDate && startDate >= minBookableIso) return Number(startDate.slice(5, 7)) - 1;
    return Number(minBookableIso.slice(5, 7)) - 1;
  });

  const weekdays =
    lang === 'fr'
      ? ['lu', 'ma', 'me', 'je', 've', 'sa', 'di']
      : ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];

  const monthTitle = useMemo(() => {
    const dt = new Date(viewYear, viewMonth, 1);
    const label = dt.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [viewYear, viewMonth, lang]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < startOffset; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({
        day: d,
        iso: `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePrevYear = () => {
    setViewYear((y) => Math.max(minBookableYear, y - 1));
  };

  const handleNextYear = () => {
    setViewYear((y) => y + 1);
  };

  const isDark = variant === 'dark';

  return (
    <div className={isDark ? 'space-y-2' : 'p-3 space-y-2.5 w-[280px] bg-white text-slate-900 rounded-xl'}>
      {/* Month & Year Navigation Header */}
      <div className="flex items-center justify-between gap-1 px-0.5">
        <div className="flex items-center gap-0.5">
          {showYearNav && (
            <button
              type="button"
              onClick={handlePrevYear}
              aria-label={lang === 'fr' ? 'Année précédente' : 'Previous year'}
              title={lang === 'fr' ? 'Année précédente' : 'Previous year'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer transition-colors ${
                isDark
                  ? 'text-[#64748B] hover:bg-white/8 hover:text-white'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label={lang === 'fr' ? 'Mois précédent' : 'Previous month'}
            title={lang === 'fr' ? 'Mois précédent' : 'Previous month'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer transition-colors ${
              isDark
                ? 'text-[#94A3B8] hover:bg-white/8 hover:text-white'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <span className={`text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
          {monthTitle}
        </span>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label={lang === 'fr' ? 'Mois suivant' : 'Next month'}
            title={lang === 'fr' ? 'Mois suivant' : 'Next month'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer transition-colors ${
              isDark
                ? 'text-[#94A3B8] hover:bg-white/8 hover:text-white'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {showYearNav && (
            <button
              type="button"
              onClick={handleNextYear}
              aria-label={lang === 'fr' ? 'Année suivante' : 'Next year'}
              title={lang === 'fr' ? 'Année suivante' : 'Next year'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer transition-colors ${
                isDark
                  ? 'text-[#64748B] hover:bg-white/8 hover:text-white'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Weekdays */}
      <div
        className={`grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider ${
          isDark ? 'text-[#64748B]' : 'text-slate-400'
        }`}
      >
        {weekdays.map((w) => (
          <span key={w} className="py-0.5">
            {w}
          </span>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {calendarCells.map((cell, idx) => {
          if (!cell) return <span key={`empty-${idx}`} />;
          const { day, iso } = cell;
          const isBeforeMinLead = iso < minBookableIso;
          const blocked = blockedPeriods.find((b) => iso >= b.from && iso <= b.to);
          const isToday = iso === todayIso;
          const isDisabled = isBeforeMinLead || Boolean(blocked);
          const isStart = iso === startDate;
          const isEnd = iso === endDate && Boolean(endDate);
          const isInRange = Boolean(startDate && endDate) && iso > startDate && iso < endDate;

          let cellClasses = '';
          if (isToday) {
            cellClasses = isDark
              ? 'text-[#52525B] border border-white/15 rounded-full cursor-not-allowed line-through'
              : 'text-slate-400 bg-slate-100 border border-slate-300 rounded-full cursor-not-allowed line-through';
          } else if (isDisabled) {
            cellClasses = isDark
              ? 'text-[#3F3F46] opacity-55 cursor-not-allowed'
              : 'text-slate-300 bg-slate-50/70 opacity-60 cursor-not-allowed';
          } else if (isStart || isEnd) {
            cellClasses =
              'bg-[#007bff] text-white font-bold rounded-full shadow-[0_2px_10px_rgba(0,123,255,0.45)] hover:bg-[#007bff] hover:text-white cursor-pointer';
          } else if (isInRange) {
            cellClasses = isDark
              ? 'bg-[#007bff]/25 text-white font-medium rounded-md hover:bg-[#007bff] hover:text-white cursor-pointer'
              : 'bg-[#007bff]/15 text-[#0056b3] font-medium rounded-md hover:bg-[#007bff] hover:text-white cursor-pointer';
          } else {
            cellClasses = isDark
              ? 'text-[#D4D4D8] rounded-full hover:bg-[#007bff] hover:text-white cursor-pointer'
              : 'text-slate-800 rounded-full hover:bg-[#007bff] hover:text-white cursor-pointer';
          }

          return (
            <button
              key={iso}
              type="button"
              disabled={isDisabled}
              title={
                blocked
                  ? lang === 'fr'
                    ? blocked.reasonFr
                    : blocked.reasonEn
                  : isBeforeMinLead
                    ? lang === 'fr'
                      ? `Délai minimum de ${leadDays} jours requis`
                      : `Minimum ${leadDays}-day lead time required`
                    : undefined
              }
              onClick={() => onDayClick(iso)}
              className={`relative h-8 w-full text-xs font-mono tabular-nums flex items-center justify-center transition-colors ${cellClasses}`}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}
