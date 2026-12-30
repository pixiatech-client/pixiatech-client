'use client';

import gsap from 'gsap';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SPRING_CONFIG,
  computePillDrawRect,
  stepSpring,
  type SpringAxisState,
} from '@/lib/estimation-new/utils/tabMotion';

export type TabAccentColor =
  | 'orange'
  | 'blue'
  | 'pink'
  | 'green'
  | 'yellow'
  | 'cyan'
  | 'purple'
  | 'red'
  | 'neutral';

export interface ScheduleTabItem<T extends string = string> {
  id: T;
  label: string;
  count: number;
  icon?: ReactNode;
  accent?: TabAccentColor;
  dividerBefore?: boolean;
}

interface ScheduleTabsBarProps<T extends string> {
  tabs: ScheduleTabItem<T>[];
  activeId: T;
  pulsedTabId?: T | null;
  ariaLabel: string;
  bleed?: boolean;
  rightSlot?: ReactNode;
  onSelect: (tabId: T, direction: 1 | -1) => void;
}

/**
 * Attached folder-tab bar (v.2 S-curve geometry with SVG wings covering the
 * recessed baseline so no line cuts under the active tab), status icons,
 * per-status accent color on icon/count/indicator dot, and a spring-synced
 * downward ambient light spill that softly illuminates the toolbar below.
 */
export function ScheduleTabsBar<T extends string>({
  tabs,
  activeId,
  pulsedTabId = null,
  ariaLabel,
  bleed = false,
  rightSlot,
  onSelect,
}: ScheduleTabsBarProps<T>) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const spillRef = useRef<HTMLSpanElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const countRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const rafRef = useRef<number | null>(null);
  const initializedRef = useRef(false);
  const lastTimeRef = useRef(0);
  const prevActiveIdRef = useRef<T>(activeId);
  const springRef = useRef<SpringAxisState>({
    x: 0,
    w: 0,
    vx: 0,
    vw: 0,
    tx: 0,
    tw: 0,
  });

  const activeTab = tabs.find((t) => t.id === activeId);
  const activeAccent: TabAccentColor = activeTab?.accent ?? 'neutral';

  const paintPill = useCallback(() => {
    const pill = pillRef.current;
    const spill = spillRef.current;
    const track = trackRef.current;
    if (!pill) return;
    const {left, width} = computePillDrawRect(
      springRef.current,
      DEFAULT_SPRING_CONFIG,
    );
    pill.style.width = `${width}px`;
    pill.style.transform = `translate3d(${left}px, 0, 0)`;

    if (spill && track) {
      const centerX = left - track.scrollLeft + width / 2;
      const spillWidth = Math.max(240, width * 2.1);
      const spillHeight = 148;
      const dotCenterY = track.offsetHeight - 6.5;
      spill.style.width = `${spillWidth}px`;
      spill.style.height = `${spillHeight}px`;
      spill.style.transform = `translate3d(${centerX - spillWidth / 2}px, ${dotCenterY - spillHeight / 2}px, 0)`;
    }
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const measureTarget = useCallback((id: string): {x: number; w: number} | null => {
    const track = trackRef.current;
    const btn = btnRefs.current[id];
    if (!track || !btn) return null;
    const trackRect = track.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    return {
      x: btnRect.left - trackRect.left + track.scrollLeft,
      w: btnRect.width,
    };
  }, []);

  const ensureActiveVisible = useCallback(
    (id: string, smooth: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      const target = measureTarget(id);
      if (!target) return;
      const pad = 20;
      const leftEdge = target.x - pad;
      const rightEdge = target.x + target.w + pad;
      if (leftEdge < track.scrollLeft) {
        track.scrollTo({left: Math.max(0, leftEdge), behavior: smooth ? 'smooth' : 'auto'});
      } else if (rightEdge > track.scrollLeft + track.clientWidth) {
        track.scrollTo({
          left: Math.max(0, rightEdge - track.clientWidth),
          behavior: smooth ? 'smooth' : 'auto',
        });
      }
    },
    [measureTarget],
  );

  const movePillTo = useCallback(
    (id: string, instant: boolean) => {
      const target = measureTarget(id);
      const pill = pillRef.current;
      if (!target || !pill || target.w <= 0) return;

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const s = springRef.current;
      s.tx = target.x;
      s.tw = target.w;

      if (instant || reduced) {
        stopLoop();
        s.x = target.x;
        s.w = target.w;
        s.vx = 0;
        s.vw = 0;
        paintPill();
        pill.style.opacity = '1';
        if (spillRef.current) spillRef.current.style.opacity = '1';
        if (reduced && !instant) {
          gsap.fromTo(pill, {opacity: 0.55}, {opacity: 1, duration: 0.22, overwrite: true});
        }
        return;
      }

      pill.style.opacity = '1';
      if (spillRef.current) spillRef.current.style.opacity = '1';
      if (rafRef.current !== null) return;

      lastTimeRef.current = performance.now();
      const tick = (now: number) => {
        const dt = (now - lastTimeRef.current) / 1000;
        lastTimeRef.current = now;
        const {next, settled} = stepSpring(springRef.current, dt, DEFAULT_SPRING_CONFIG);
        springRef.current = next;
        paintPill();
        if (settled) {
          rafRef.current = null;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [measureTarget, paintPill, stopLoop],
  );

  useLayoutEffect(() => {
    const isInitial = !initializedRef.current;
    movePillTo(activeId, isInitial);
    ensureActiveVisible(activeId, !isInitial);

    if (!isInitial && prevActiveIdRef.current !== activeId) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const countEl = countRefs.current[activeId];
      if (!reduced && countEl) {
        gsap.fromTo(
          countEl,
          {scale: 0.72},
          {scale: 1, duration: 0.48, ease: 'back.out(3)', overwrite: true},
        );
      }
    }

    if (isInitial) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduced && pillRef.current) {
        gsap.fromTo(
          pillRef.current,
          {opacity: 0},
          {opacity: 1, duration: 0.48, delay: 0.12, ease: 'power2.out'},
        );
        if (spillRef.current) {
          gsap.fromTo(
            spillRef.current,
            {opacity: 0},
            {opacity: 1, duration: 0.55, delay: 0.14, ease: 'power2.out'},
          );
        }
      }
    }

    initializedRef.current = true;
    prevActiveIdRef.current = activeId;
  }, [activeId, tabs, movePillTo, ensureActiveVisible]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let lastWidth = track.clientWidth;
    const sync = (forceSnap = false) => {
      const nextWidth = track.clientWidth;
      if (!forceSnap && Math.abs(nextWidth - lastWidth) < 1) return;
      lastWidth = nextWidth;
      if (!forceSnap && rafRef.current !== null) return;
      movePillTo(activeId, true);
      ensureActiveVisible(activeId, false);
    };
    const onScroll = () => paintPill();
    track.addEventListener('scroll', onScroll, {passive: true});
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => sync(false)) : null;
    ro?.observe(track);
    const onResize = () => sync(true);
    window.addEventListener('resize', onResize);
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (rafRef.current === null) sync(true);
      });
    }
    return () => {
      track.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [activeId, tabs, movePillTo, ensureActiveVisible, paintPill]);

  useEffect(() => {
    return () => stopLoop();
  }, [stopLoop]);

  const handleTabSelect = (tabId: T, focusBtn = false) => {
    const prevIdx = tabs.findIndex((t) => t.id === activeId);
    const nextIdx = tabs.findIndex((t) => t.id === tabId);
    const direction: 1 | -1 = prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? -1 : 1;
    if (focusBtn) {
      btnRefs.current[tabId]?.focus({preventScroll: true});
    }
    onSelect(tabId, direction);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, idx: number) => {
    let targetIdx = -1;
    if (e.key === 'ArrowRight') targetIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') targetIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') targetIdx = 0;
    else if (e.key === 'End') targetIdx = tabs.length - 1;
    if (targetIdx < 0) return;
    e.preventDefault();
    handleTabSelect(tabs[targetIdx].id, true);
  };

  return (
    <div
      ref={outerRef}
      data-tab-accent={activeAccent}
      className={`cst-v2-outer relative ${bleed ? '-mx-4 sm:-mx-6' : ''}`}
    >
      <div
        ref={trackRef}
        role="tablist"
        aria-label={ariaLabel}
        className={`cst-v2-track no-scrollbar relative z-10 flex w-full max-w-full items-end overflow-x-auto ${
          bleed ? 'px-5 pt-2 sm:px-7' : 'px-6 pt-2 sm:px-8'
        }`}
      >
        {/* Baseline hairline sitting behind the active folder tab (so zero line cuts under it) */}
        <span aria-hidden="true" className="cst-v2-baseline" />

        {/* Spring-driven raised folder tab (exact v.2 S-curve silhouette with SVG wings) */}
        <span ref={pillRef} aria-hidden="true" className="cst-v2-folder opacity-0">
          <svg
            viewBox="0 0 24 46"
            preserveAspectRatio="none"
            className="cst-v2-wing cst-v2-wing--left"
            aria-hidden="true"
          >
            <path
              d="M0 45.5 C7.5 45.5 10 42.5 11.4 33 L13.6 13 C15 4.2 18.2 0.75 24 0.75 L24 46.5 L0 46.5 Z"
              className="cst-v2-wing__fill"
            />
            <path
              d="M0 45.5 C7.5 45.5 10 42.5 11.4 33 L13.6 13 C15 4.2 18.2 0.75 24 0.75"
              className="cst-v2-wing__stroke"
            />
          </svg>
          <span className="cst-v2-folder__mid" />
          <svg
            viewBox="0 0 24 46"
            preserveAspectRatio="none"
            className="cst-v2-wing cst-v2-wing--right"
            aria-hidden="true"
          >
            <path
              d="M0 45.5 C7.5 45.5 10 42.5 11.4 33 L13.6 13 C15 4.2 18.2 0.75 24 0.75 L24 46.5 L0 46.5 Z"
              className="cst-v2-wing__fill"
            />
            <path
              d="M0 45.5 C7.5 45.5 10 42.5 11.4 33 L13.6 13 C15 4.2 18.2 0.75 24 0.75"
              className="cst-v2-wing__stroke"
            />
          </svg>
        </span>

        {tabs.map((tab, idx) => {
          const active = tab.id === activeId;
          const accent = tab.accent ?? 'neutral';
          return (
            <div key={tab.id} className="relative z-10 flex shrink-0 items-center">
              {tab.dividerBefore && (
                <span aria-hidden="true" className="cst-v2-divider mx-1.5 mb-2.5 h-4 w-px shrink-0" />
              )}
              <button
                ref={(el) => {
                  btnRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                data-tab-accent={accent}
                tabIndex={active ? 0 : -1}
                onClick={() => handleTabSelect(tab.id)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className={`cst-v2-tab ${active ? 'is-active' : ''}`}
              >
                <span className="cst-v2-tab__inner">
                  {tab.icon && (
                    <span className="cst-v2-tab__icon" aria-hidden="true">
                      {tab.icon}
                    </span>
                  )}
                  <span className="cst-v2-tab__label" data-label={tab.label}>
                    <span>{tab.label}</span>
                  </span>
                  <span
                    ref={(el) => {
                      countRefs.current[tab.id] = el;
                    }}
                    className={`cst-v2-tab__count ${pulsedTabId === tab.id ? 'tab-count-pulse' : ''}`}
                  >
                    {tab.count}
                  </span>
                </span>
                {/* Luminous indicator dot matching active status color (v.3 "you are here") */}
                <span className="cst-v2-dot" aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {rightSlot && (
          <div className="relative z-10 ml-auto flex shrink-0 items-center gap-1.5 pb-2 pl-3">
            {rightSlot}
          </div>
        )}
      </div>

      {/* Unclipped ambient light spilling gently down over the search bar & toolbar below */}
      <div aria-hidden="true" className="cst-v2-spill-host">
        <span ref={spillRef} className="cst-v2-spill opacity-0" />
      </div>
    </div>
  );
}
