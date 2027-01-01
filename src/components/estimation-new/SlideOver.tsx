'use client';

import {Maximize2, Minimize2, X} from 'lucide-react';
import {useEffect, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';

interface SlideOverProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  headerExtra?: ReactNode;
  headerBottom?: ReactNode;
  headerBackdrop?: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
  allowFullscreen?: boolean;
  sidePanel?: ReactNode;
  sidePanelOpen?: boolean;
  sidePanelWidthClass?: string;
  sidePanelLabel?: string;
  onSidePanelClose?: () => void;
  children: ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<SlideOverProps['size']>, string> = {
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-4xl',
};

export function SlideOver({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  headerBottom,
  headerBackdrop,
  footer,
  size = 'lg',
  allowFullscreen = true,
  sidePanel,
  sidePanelOpen = false,
  sidePanelWidthClass = 'lg:w-[480px] xl:w-[560px] 2xl:w-[680px]',
  sidePanelLabel = 'Volet latéral',
  onSidePanelClose,
  children,
}: SlideOverProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sideRendered, setSideRendered] = useState(Boolean(sidePanel && sidePanelOpen));
  const [sideVisible, setSideVisible] = useState(Boolean(sidePanel && sidePanelOpen));

  useEffect(() => {
    if (open) {
      setRendered(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setFullscreen(false);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !sidePanel) {
      setSideVisible(false);
      setSideRendered(false);
      return;
    }
    if (sidePanelOpen) {
      setSideRendered(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setSideVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    }
    setSideVisible(false);
    const timer = window.setTimeout(() => {
      setSideRendered(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [open, sidePanel, sidePanelOpen]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sidePanelOpen && onSidePanelClose) {
          onSidePanelClose();
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose, sidePanelOpen, onSidePanelClose]);

  if (!rendered) return null;

  const hasSideDock = Boolean(sidePanel && sideRendered);
  const sideActive = Boolean(sidePanel && sidePanelOpen && sideVisible);

  // 3 states on desktop (static literals matching lg:480px / xl:560px / 2xl:680px):
  // 1) Closed: fullscreen => 100vw, normal => SIZE_CLASSES[size]
  // 2) Open side-by-side: keep main drawer at its normal size clamped to remaining viewport
  // 3) Fullscreen with side panel open: expand main drawer to remaining viewport, pushing side panel to x=0
  const sideOpenClasses: Record<NonNullable<SlideOverProps['size']>, string> = {
    md: 'max-w-md lg:max-w-[min(28rem,calc(100vw-480px))] xl:max-w-[min(28rem,calc(100vw-560px))] 2xl:max-w-[min(28rem,calc(100vw-680px))]',
    lg: 'max-w-xl lg:max-w-[min(36rem,calc(100vw-480px))] xl:max-w-[min(36rem,calc(100vw-560px))] 2xl:max-w-[min(36rem,calc(100vw-680px))]',
    xl: 'max-w-4xl lg:max-w-[min(56rem,calc(100vw-480px))] xl:max-w-[min(56rem,calc(100vw-560px))] 2xl:max-w-[min(56rem,calc(100vw-680px))]',
  };
  const mainPanelSizeClass = fullscreen
    ? sideActive
      ? 'max-w-none lg:w-[calc(100%-480px)] lg:max-w-[calc(100%-480px)] xl:w-[calc(100%-560px)] xl:max-w-[calc(100%-560px)] 2xl:w-[calc(100%-680px)] 2xl:max-w-[calc(100%-680px)]'
      : 'max-w-none border-l-0'
    : sideActive
      ? sideOpenClasses[size]
      : SIZE_CLASSES[size];

  const rootEl =
    typeof document !== 'undefined' ? document.querySelector('.estimation-new-root') : null;
  const isDark = rootEl ? rootEl.classList.contains('dark') : true;
  const isNoGrain = rootEl ? rootEl.classList.contains('no-grain') : false;
  const surfaceAttr = rootEl?.getAttribute('data-surface') || undefined;

  const content = (
    <div
      data-surface={surfaceAttr}
      style={{backgroundColor: 'transparent'}}
      className={`estimation-new-root ${isDark ? 'dark' : ''} ${isNoGrain ? 'no-grain' : ''} no-print fixed inset-y-0 right-0 ${
        fullscreen ? 'left-0 lg:left-[var(--admin-sidebar-width,0px)]' : 'left-0'
      } z-[80] flex justify-end overflow-hidden text-[var(--ink)] transition-[left] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={onClose}
        className={`fixed inset-y-0 right-0 ${
          fullscreen ? 'left-0 lg:left-[var(--admin-sidebar-width,0px)]' : 'left-0'
        } bg-slate-950/35 backdrop-blur-[3px] transition-[opacity,left] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] dark:bg-black/70 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Docked pair container anchored right */}
      <div className="pointer-events-none relative z-10 flex h-full w-full justify-end">
        {/* Sliding side panel tucked BEHIND the main drawer (z-10 < z-20) */}
        {hasSideDock && (
          <aside
            aria-label={sidePanelLabel}
            className={`obs-panel pointer-events-auto fixed inset-y-0 left-0 z-30 flex h-full w-full max-w-[680px] flex-col overflow-hidden border-r border-orange-500/35 shadow-2xl transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:relative lg:inset-auto lg:z-10 lg:shrink-0 lg:max-w-none lg:border-l lg:border-r-0 ${sidePanelWidthClass} ${
              sideVisible ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'
            }`}
          >
            <span className="obs-card__glow" aria-hidden="true" />
            <span className="obs-card__grain" aria-hidden="true" />
            <div className="relative z-10 flex h-full min-h-0 flex-1 flex-col overflow-hidden">
              {sidePanel}
            </div>
          </aside>
        )}

        {/* Main drawer panel (z-20 sits above the sliding side panel) */}
        <div
          className={`obs-panel pointer-events-auto relative z-20 flex h-full w-full shrink-0 flex-col overflow-hidden border-l border-[var(--line)] transition-[transform,max-width,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${mainPanelSizeClass} ${
            visible ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <span className="obs-card__glow" aria-hidden="true" />
          <span className="obs-card__grain" aria-hidden="true" />

          <div className="relative z-20 shrink-0 border-b border-[var(--line)] px-4 py-3.5 sm:px-6 sm:py-4">
            {headerBackdrop && (
              <div
                className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
                aria-hidden="true"
              >
                {headerBackdrop}
              </div>
            )}

            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[var(--ink)] sm:text-base">
                  {title}
                </h2>
                <div className="flex shrink-0 items-center gap-1.5">
                  {headerExtra}
                  {allowFullscreen && (
                    <button
                      type="button"
                      onClick={() => setFullscreen((prev) => !prev)}
                      title={
                        fullscreen
                          ? 'Réduire la fenêtre'
                          : sideActive
                            ? 'Agrandir (pousse le volet vers la gauche)'
                            : 'Afficher en plein écran'
                      }
                      aria-label={fullscreen ? 'Réduire la fenêtre' : 'Afficher en plein écran'}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
                    >
                      {fullscreen ? (
                        <Minimize2 className="h-4 w-4" />
                      ) : (
                        <Maximize2 className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    title="Fermer"
                    aria-label="Fermer la fenêtre"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {subtitle && <div className="mt-1 text-xs text-[var(--muted)]">{subtitle}</div>}
              {headerBottom && <div className="mt-2.5">{headerBottom}</div>}
            </div>
          </div>

          <div className="relative z-0 min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            {children}
          </div>

          {footer && (
            <div className="relative z-10 shrink-0 border-t border-[var(--line)] bg-slate-900/[0.03] px-4 py-3.5 sm:px-6 dark:bg-black/30">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
