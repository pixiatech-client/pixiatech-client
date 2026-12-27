'use client';

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  computeRentalAlertSummary,
  formatClockOffsetLabel,
  formatRentalAlertCountdown,
  getLocalYmd,
  getSimulatedNowMs,
  type RentalAlertOrderLike,
} from '@/lib/estimation-new/shared/rentalAlerts';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';

interface RentalEndAlertButtonProps {
  estimations: readonly RentalAlertOrderLike[];
  clockOffsetMs?: number;
  onClick: () => void;
  /** Called once when the clock crosses a rental end time or local midnight boundary. */
  onBoundaryTick?: (nowMs: number) => void;
}

function pointOnPillPerimeter(
  phase: number,
  width: number,
  height: number,
): {x: number; y: number} {
  const r = height / 2;
  const straight = Math.max(0, width - 2 * r);
  const arc = Math.PI * r;
  const perimeter = 2 * straight + 2 * arc;
  if (perimeter <= 0) return {x: width / 2, y: height / 2};

  const normalized = ((phase % 1) + 1) % 1;
  const d = normalized * perimeter;

  if (d < straight) {
    return {x: r + d, y: 0};
  }
  if (d < straight + arc) {
    const theta = -Math.PI / 2 + (d - straight) / r;
    return {x: width - r + r * Math.cos(theta), y: r + r * Math.sin(theta)};
  }
  if (d < 2 * straight + arc) {
    return {x: width - r - (d - straight - arc), y: height};
  }
  const theta = Math.PI / 2 + (d - 2 * straight - arc) / r;
  return {x: r + r * Math.cos(theta), y: r + r * Math.sin(theta)};
}

// Revolutions per second: slow calm orange vs faster urgent red.
const ORBIT_SPEED_UPCOMING = 1 / 5.4;
const ORBIT_SPEED_OVERDUE = 1 / 2.2;

export const RentalEndAlertButton: React.FC<RentalEndAlertButtonProps> = ({
  estimations,
  clockOffsetMs = 0,
  onClick,
  onBoundaryTick,
}) => {
  const {t, tl} = useAppLang();
  const [liveNowMs, setLiveNowMs] = useState<number>(() =>
    getSimulatedNowMs(Date.now(), clockOffsetMs),
  );
  const lastDayRef = useRef<string>(getLocalYmd(liveNowMs));
  const lastOverdueKeyRef = useRef<string>('');
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const orbitDot1Ref = useRef<HTMLSpanElement | null>(null);
  const orbitDot2Ref = useRef<HTMLSpanElement | null>(null);
  const orbitBloom1Ref = useRef<HTMLSpanElement | null>(null);
  const orbitBloom2Ref = useRef<HTMLSpanElement | null>(null);
  const orbitPhaseRef = useRef<number>(0);
  const orbitSpeedRef = useRef<number>(ORBIT_SPEED_UPCOMING);
  const targetOrbitSpeedRef = useRef<number>(ORBIT_SPEED_UPCOMING);
  const buttonSizeRef = useRef<{width: number; height: number}>({width: 0, height: 0});

  const summary = useMemo(
    () => computeRentalAlertSummary(estimations, liveNowMs),
    [estimations, liveNowMs],
  );

  // Immediately jump when the Admin changes the simulated clock offset.
  useEffect(() => {
    setLiveNowMs(getSimulatedNowMs(Date.now(), clockOffsetMs));
  }, [clockOffsetMs]);

  // Keep a lightweight 1s local clock strictly inside this button so the countdown
  // updates live without triggering 1Hz re-renders of the entire dashboard table.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setLiveNowMs(getSimulatedNowMs(Date.now(), clockOffsetMs));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [clockOffsetMs]);

  useEffect(() => {
    const currentDay = getLocalYmd(liveNowMs);
    const overdueKey = summary.items
      .filter((item) => item.urgency === 'overdue')
      .map((item) => item.estimation.id)
      .join(',');

    if (currentDay !== lastDayRef.current || overdueKey !== lastOverdueKeyRef.current) {
      lastDayRef.current = currentDay;
      lastOverdueKeyRef.current = overdueKey;
      onBoundaryTick?.(liveNowMs);
    }
  }, [liveNowMs, summary.items, onBoundaryTick]);

  // Smooth fade + slide exit: keep last rendered label while collapsing out.
  const [snapshot, setSnapshot] = useState<{
    countdownText: string;
    badgeCount: number;
    isOverdue: boolean;
    title: string;
    ariaLabel: string;
  } | null>(null);

  const primary = summary.primary;
  const primaryId = primary?.estimation.id ?? '';
  const primaryRef = primary ? primary.estimation.orderNumber || primary.estimation.number : '';
  const primaryClient =
    primary?.estimation.client?.company || primary?.estimation.client?.name || 'Client';
  const primaryEndMs = primary?.endMs ?? 0;
  const primaryEndYmd = primary?.endYmd ?? '';
  const primaryEndTime = primary?.endTime ?? '';
  const liveCountdown = primary ? formatRentalAlertCountdown(primaryEndMs, liveNowMs) : null;
  const countdownText = liveCountdown?.text ?? '';
  const countdownDetail = liveCountdown?.detail ?? '';
  const countdownIsOverdue = liveCountdown?.isOverdue ?? false;

  const activeTitle = useMemo(() => {
    if (!summary.visible || !primary) return '';
    const titleParts = [
      `${primaryRef} · ${primaryClient}`,
      `Fin prévue : ${primaryEndYmd.split('-').reverse().join('/')} à ${primaryEndTime}`,
      countdownDetail,
      summary.badgeCount > 1
        ? `${summary.badgeCount} locations concernées`
        : '1 location concernée',
    ];
    if (summary.overdueCount > 0 && summary.todayCount > 0) {
      titleParts.push(`${summary.overdueCount} en retard · ${summary.todayCount} aujourd’hui`);
    } else if (summary.overdueCount === 0 && summary.todayCount === 0 && summary.tomorrowCount > 0) {
      titleParts.push('À prévoir dès demain');
    }
    if (clockOffsetMs > 0) {
      titleParts.push(`Horloge simulée (${formatClockOffsetLabel(clockOffsetMs)})`);
    }
    return titleParts.join(' — ');
  }, [
    summary.visible,
    primary,
    primaryRef,
    primaryClient,
    primaryEndYmd,
    primaryEndTime,
    countdownDetail,
    summary.badgeCount,
    summary.overdueCount,
    summary.todayCount,
    summary.tomorrowCount,
    clockOffsetMs,
  ]);

  const activeAriaLabel = useMemo(() => {
    if (!summary.visible || !primary) return '';
    return `Fin de location : ${countdownText}, ${summary.badgeCount} location${summary.badgeCount > 1 ? 's' : ''} concernée${summary.badgeCount > 1 ? 's' : ''}. Voir dans Location, onglet Loué.`;
  }, [summary.visible, primary, countdownText, summary.badgeCount]);

  useEffect(() => {
    if (!summary.visible || !primaryId) return;
    setSnapshot((prev) => {
      if (
        prev &&
        prev.countdownText === countdownText &&
        prev.badgeCount === summary.badgeCount &&
        prev.isOverdue === countdownIsOverdue &&
        prev.title === activeTitle &&
        prev.ariaLabel === activeAriaLabel
      ) {
        return prev;
      }
      return {
        countdownText,
        badgeCount: summary.badgeCount,
        isOverdue: countdownIsOverdue,
        title: activeTitle,
        ariaLabel: activeAriaLabel,
      };
    });
  }, [
    summary.visible,
    primaryId,
    countdownText,
    summary.badgeCount,
    countdownIsOverdue,
    activeTitle,
    activeAriaLabel,
  ]);

  const activeData =
    summary.visible && primary
      ? {
          countdownText,
          badgeCount: summary.badgeCount,
          isOverdue: countdownIsOverdue,
          title: activeTitle,
          ariaLabel: activeAriaLabel,
        }
      : snapshot;

  const isRendered = Boolean(activeData);
  const isOverdue = Boolean(activeData?.isOverdue);

  // Update target speed live without resetting the orbit phase or restarting any animation.
  useEffect(() => {
    targetOrbitSpeedRef.current = isOverdue ? ORBIT_SPEED_OVERDUE : ORBIT_SPEED_UPCOMING;
  }, [isOverdue]);

  // Continuously drive both opposite clockwise dots along the exact pill perimeter.
  useEffect(() => {
    if (!isRendered || !summary.visible) return;
    const btn = buttonRef.current;
    if (!btn) return;

    const applyPositions = (phase: number) => {
      const {width, height} = buttonSizeRef.current;
      if (width <= 0 || height <= 0) return;
      const p1 = pointOnPillPerimeter(phase, width, height);
      const p2 = pointOnPillPerimeter(phase + 0.5, width, height);
      const t1 = `translate3d(${p1.x.toFixed(2)}px, ${p1.y.toFixed(2)}px, 0) translate(-50%, -50%)`;
      const t2 = `translate3d(${p2.x.toFixed(2)}px, ${p2.y.toFixed(2)}px, 0) translate(-50%, -50%)`;
      if (orbitDot1Ref.current) orbitDot1Ref.current.style.transform = t1;
      if (orbitDot2Ref.current) orbitDot2Ref.current.style.transform = t2;
      if (orbitBloom1Ref.current) orbitBloom1Ref.current.style.transform = t1;
      if (orbitBloom2Ref.current) orbitBloom2Ref.current.style.transform = t2;
    };

    const measure = () => {
      const rect = btn.getBoundingClientRect();
      buttonSizeRef.current = {width: rect.width, height: rect.height};
      applyPositions(orbitPhaseRef.current);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(btn);

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId: number | null = null;
    let lastTs = performance.now();

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      // Ease current speed smoothly toward target speed when orange <-> red switches live.
      const blend = 1 - Math.exp(-8 * dt);
      orbitSpeedRef.current += (targetOrbitSpeedRef.current - orbitSpeedRef.current) * blend;
      orbitPhaseRef.current = (orbitPhaseRef.current + orbitSpeedRef.current * dt) % 1;
      applyPositions(orbitPhaseRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    const startIfAllowed = () => {
      stopLoop();
      if (mediaQuery.matches) {
        // Place both opposite dots statically on the left/right edges when reduced motion is preferred.
        applyPositions(orbitPhaseRef.current);
        return;
      }
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    // Initialize speed directly on first start so it doesn't ramp from the wrong urgency.
    orbitSpeedRef.current = targetOrbitSpeedRef.current;
    startIfAllowed();

    const handlePrefChange = () => startIfAllowed();
    mediaQuery.addEventListener('change', handlePrefChange);

    return () => {
      stopLoop();
      ro.disconnect();
      mediaQuery.removeEventListener('change', handlePrefChange);
    };
  }, [isRendered, summary.visible]);

  return (
    <div
      data-visible={summary.visible ? 'true' : 'false'}
      aria-hidden={!summary.visible}
      className="rental-end-alert-slot"
    >
      {activeData && (
        <button
          ref={buttonRef}
          type="button"
          onClick={onClick}
          tabIndex={summary.visible ? 0 : -1}
          data-urgency={activeData.isOverdue ? 'overdue' : 'upcoming'}
          title={activeData.title}
          aria-label={activeData.ariaLabel}
          className="rental-end-alert cursor-pointer"
        >
          <span
            ref={orbitBloom1Ref}
            className="rental-end-alert__orbit-bloom"
            aria-hidden="true"
          />
          <span
            ref={orbitBloom2Ref}
            className="rental-end-alert__orbit-bloom"
            aria-hidden="true"
          />
          <span
            ref={orbitDot1Ref}
            className="rental-end-alert__orbit-dot"
            aria-hidden="true"
          />
          <span
            ref={orbitDot2Ref}
            className="rental-end-alert__orbit-dot"
            aria-hidden="true"
          />
          <span className="rental-end-alert__dot" aria-hidden="true" />
          <span>{t.rentalEnd}</span>
          <span aria-hidden="true" className="opacity-55">
            ·
          </span>
          <span className="font-mono text-[11.5px] font-semibold tabular-nums">
            {tl(activeData.countdownText)}
          </span>
          <span className="rental-end-alert__count font-mono" aria-hidden="true">
            {activeData.badgeCount}
          </span>
        </button>
      )}
    </div>
  );
};
