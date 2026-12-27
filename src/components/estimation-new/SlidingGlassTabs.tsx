'use client';

import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';

export interface SlidingGlassTabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: number | string;
  disabled?: boolean;
  tone?: 'default' | 'primary' | 'accent' | 'emerald' | 'danger' | 'amber';
  title?: string;
  onClick: () => void;
}

interface SlidingGlassTabsProps {
  items: SlidingGlassTabItem[];
  activeId?: string | null;
  ariaLabel: string;
  tabIndex?: number;
  className?: string;
  /** Compact spacing for row action bars. */
  size?: 'sm' | 'md';
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Sliding glass lens tab bar inspired by "Dashboard tabs with the sliding glass lens".
 * Works seamlessly in light/dark AND grainy/smooth themes with GPU-composited transform.
 */
export function SlidingGlassTabs({
  items,
  activeId,
  ariaLabel,
  tabIndex = 0,
  className = '',
  size = 'sm',
}: SlidingGlassTabsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    activeId ?? items.find((i) => !i.disabled)?.id ?? null,
  );
  const [lens, setLens] = useState<{left: number; width: number; ready: boolean}>({
    left: 0,
    width: 0,
    ready: false,
  });

  const currentId = activeId !== undefined ? activeId : internalActiveId;

  useEffect(() => {
    if (activeId !== undefined) return;
    if (!currentId || !items.some((i) => i.id === currentId)) {
      setInternalActiveId(items.find((i) => !i.disabled)?.id ?? null);
    }
  }, [activeId, currentId, items]);

  const measure = () => {
    const container = containerRef.current;
    const btn = currentId ? btnRefs.current[currentId] : null;
    if (!container || !btn) {
      setLens((prev) => ({...prev, ready: false}));
      return;
    }
    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    setLens({
      left: bRect.left - cRect.left + container.scrollLeft,
      width: bRect.width,
      ready: bRect.width > 0,
    });
  };

  useIsomorphicLayoutEffect(() => {
    measure();
  }, [currentId, items.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(container);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [currentId, items.length]);

  const heightCls = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-3.5 text-[12.5px]';

  const toneText = (tone: SlidingGlassTabItem['tone'], isActive: boolean) => {
    if (tone === 'emerald') return 'text-emerald-700 dark:text-[#4fdc9f]';
    if (tone === 'accent') return 'text-[var(--accent)]';
    if (tone === 'danger') return 'text-rose-700 dark:text-[#ff7a8a]';
    if (tone === 'amber') return 'text-amber-700 dark:text-[#f3ad66]';
    return isActive ? 'text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]';
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`sgt-track no-scrollbar relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`sgt-lens pointer-events-none absolute top-1 bottom-1 left-0 rounded-full ${
          lens.ready ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          width: `${lens.width}px`,
          transform: `translate3d(${lens.left}px, 0, 0)`,
        }}
      />
      {items.map((item) => {
        const isActive = item.id === currentId;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={item.disabled ? -1 : tabIndex}
            disabled={item.disabled}
            title={item.title}
            onMouseEnter={() => {
              if (!item.disabled && activeId === undefined) {
                setInternalActiveId(item.id);
              }
            }}
            onFocus={() => {
              if (!item.disabled && activeId === undefined) {
                setInternalActiveId(item.id);
              }
            }}
            onClick={() => {
              if (item.disabled) return;
              if (activeId === undefined) {
                setInternalActiveId(item.id);
              }
              item.onClick();
            }}
            className={`relative z-10 inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${heightCls} ${toneText(item.tone, isActive)}`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
              <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                ({item.badge})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
