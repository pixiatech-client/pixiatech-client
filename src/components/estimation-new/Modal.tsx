'use client';

import {X} from 'lucide-react';
import {useEffect, type ReactNode} from 'react';
import {createPortal} from 'react-dom';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: ReactNode;
  children: ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-3xl',
  xl: 'max-w-4xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  footer,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-surface="amber"
      style={{backgroundColor: 'transparent'}}
      className="estimation-new-root dark no-print fixed inset-0 z-[70] flex items-center justify-center p-4 text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div onClick={onClose} className="fixed inset-0 bg-slate-950/40 backdrop-blur-[3px] dark:bg-black/75" />
      <div
        className={`obs-panel relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl ${SIZE_CLASSES[size]}`}
      >
        <span className="obs-card__glow" aria-hidden="true" />
        <span className="obs-card__grain" aria-hidden="true" />

        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--ink)]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            title="Fermer"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.07]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--line)] bg-slate-900/[0.03] px-5 py-3 dark:bg-black/30">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
