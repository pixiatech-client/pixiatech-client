'use client';

import {EyeOff, Info, Lightbulb, X} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {createPortal} from 'react-dom';
import {
  HELP_CATEGORY_LABELS,
  OPTION_HELP,
  SECTION_HELP,
} from '@/lib/estimation-new/content/helpContent';

interface HelpVisibilityContextValue {
  visible: boolean;
  setVisible?: (next: boolean) => void;
}

const HelpVisibilityContext = createContext<HelpVisibilityContextValue>({
  visible: true,
});

export function HelpVisibilityProvider({
  visible,
  onToggleVisible,
  children,
}: {
  visible: boolean;
  onToggleVisible?: (next: boolean) => void;
  children: ReactNode;
}) {
  return (
    <HelpVisibilityContext.Provider value={{visible, setVisible: onToggleVisible}}>
      {children}
    </HelpVisibilityContext.Provider>
  );
}

export function useHelpVisible(): boolean {
  return useContext(HelpVisibilityContext).visible;
}

export function useHelpControl(): HelpVisibilityContextValue {
  return useContext(HelpVisibilityContext);
}

/**
 * Section-level "i" button. Opens a viewport-safe portal explanation modal
 * detailing the section's role, who uses it, what happens on action, an optional tip,
 * and a quick button to disable contextual help if the user no longer needs it.
 */
function getEstimationThemeProps() {
  const rootEl =
    typeof document !== 'undefined' ? document.querySelector('.estimation-new-root') : null;
  const isDark = rootEl ? rootEl.classList.contains('dark') : true;
  const isNoGrain = rootEl ? rootEl.classList.contains('no-grain') : false;
  const surfaceAttr = rootEl?.getAttribute('data-surface') || undefined;
  return {
    surfaceAttr,
    rootClass: `estimation-new-root ${isDark ? 'dark' : ''} ${isNoGrain ? 'no-grain' : ''}`,
  };
}

export function SectionHelpButton({
  helpKey,
  className = '',
  visibleOverride,
}: {
  helpKey: string;
  className?: string;
  visibleOverride?: boolean;
}) {
  const {visible: contextVisible, setVisible} = useHelpControl();
  const visible = visibleOverride ?? contextVisible;
  const [open, setOpen] = useState(false);
  const entry = SECTION_HELP[helpKey];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  if (!visible || !entry) return null;

  const canDisableGlobalHelp = Boolean(setVisible) && visibleOverride === undefined;
  const categoryLabel = entry.category ? HELP_CATEGORY_LABELS[entry.category] : null;

  return (
    <>
      <button
        type="button"
        aria-label={`Aide : ${entry.title}`}
        title={`En savoir plus : ${entry.title}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--line-strong)] bg-slate-900/[0.03] text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--accent)]/12 hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] dark:bg-white/[0.05] ${className}`}
      >
        <Info className="h-3 w-3" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        (() => {
          const {surfaceAttr, rootClass} = getEstimationThemeProps();
          return createPortal(
          <div
            data-surface={surfaceAttr}
            style={{backgroundColor: 'transparent'}}
            className={`${rootClass} no-print fixed inset-0 z-[140] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] text-[var(--ink)]`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={entry.title}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-top)] p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/12 text-[var(--accent)]">
                    <Info className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    {categoryLabel && (
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                        {categoryLabel}
                      </p>
                    )}
                    <h4 className="text-[14px] font-semibold leading-snug text-[var(--ink)]">
                      {entry.title}
                    </h4>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Fermer l’aide"
                  onClick={() => setOpen(false)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-[12.5px] leading-relaxed">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Rôle de cette section
                  </p>
                  <p className="mt-0.5 text-[var(--ink-soft)]">{entry.role}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Qui l’utilise ?
                  </p>
                  <p className="mt-0.5 text-[var(--ink-soft)]">{entry.whoUsesIt}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Que se passe-t-il quand on agit ?
                  </p>
                  <p className="mt-0.5 text-[var(--ink-soft)]">{entry.whatHappens}</p>
                </div>
                {entry.tip && (
                  <div className="flex items-start gap-2 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent)]/[0.07] px-3 py-2.5 text-[12px] text-[var(--ink-soft)]">
                    <Lightbulb
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold text-[var(--ink)]">À retenir : </strong>
                      {entry.tip}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3.5">
                {canDisableGlobalHelp ? (
                  <button
                    type="button"
                    onClick={() => {
                      setVisible?.(false);
                      setOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
                  >
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Désactiver l’aide</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="obs-btn-primary rounded-full px-4 py-1.5 text-xs font-semibold"
                >
                  Compris
                </button>
              </div>
            </div>
          </div>,
          document.body,
        );
        })()}
    </>
  );
}

/**
 * Option-level short "i" tooltip rendered through a portal so it never clips
 * inside drawers, scroll containers, or overflow-hidden panels.
 * Works on hover, keyboard focus, click/tap, and dismisses on Escape.
 */
export function OptionHelpTip({
  helpKey,
  className = '',
  visibleOverride,
}: {
  helpKey: string;
  className?: string;
  visibleOverride?: boolean;
}) {
  const contextVisible = useHelpVisible();
  const visible = visibleOverride ?? contextVisible;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || focused || pinned;
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: 'top' | 'bottom';
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const entry = OPTION_HELP[helpKey];

  const closeAll = useCallback(() => {
    setHovered(false);
    setFocused(false);
    setPinned(false);
  }, []);

  const updatePosition = useCallback(() => {
    const el = buttonRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const tooltipWidth = 264;
    const margin = 12;
    const spaceAbove = rect.top;
    const placement: 'top' | 'bottom' = spaceAbove >= 140 ? 'top' : 'bottom';
    const center = rect.left + rect.width / 2;
    const minLeft = margin + tooltipWidth / 2;
    const maxLeft = Math.max(minLeft, window.innerWidth - margin - tooltipWidth / 2);
    const clampedLeft = Math.min(maxLeft, Math.max(minLeft, center));
    setCoords({
      top: placement === 'top' ? rect.top - 8 : rect.bottom + 8,
      left: clampedLeft,
      placement,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleScrollOrResize = () => updatePosition();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeAll();
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      if (buttonRef.current && !buttonRef.current.contains(e.target as Node)) {
        closeAll();
      }
    };
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('keydown', handleKey, true);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, updatePosition, closeAll]);

  if (!visible || !entry) return null;

  return (
    <span
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={entry.title ? `Aide : ${entry.title}` : 'Aide sur cette option'}
        aria-expanded={open}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setPinned((prev) => !prev);
        }}
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--line-strong)] bg-slate-900/[0.02] text-[var(--muted)] transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--accent)]/12 hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] dark:bg-white/[0.04]"
      >
        <Info className="h-2.5 w-2.5" aria-hidden="true" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        (() => {
          const {surfaceAttr, rootClass} = getEstimationThemeProps();
          return createPortal(
          <div
            role="tooltip"
            data-surface={surfaceAttr}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              transform:
                coords.placement === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
              width: '264px',
            }}
            className={`${rootClass} no-print pointer-events-none z-[160] rounded-xl border border-[var(--line-strong)] bg-[var(--panel-top)] px-3.5 py-2.5 text-left text-[var(--ink)] shadow-2xl`}
          >
            {entry.title && (
              <p className="mb-1 text-[11.5px] font-semibold leading-snug text-[var(--ink)]">
                {entry.title}
              </p>
            )}
            <p className="text-[11px] font-normal leading-relaxed text-[var(--ink-soft)]">
              {entry.text}
            </p>
          </div>,
          document.body,
        );
        })()}
    </span>
  );
}
