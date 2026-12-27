'use client';

import {AlertTriangle} from 'lucide-react';
import {Modal} from './Modal';

interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  variant?: 'danger' | 'warning';
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  detail,
  confirmLabel,
  variant = 'danger',
}: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              variant === 'danger'
                ? 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-[#ff6b7d] dark:text-[#09090d] dark:hover:bg-[#ff8594]'
                : 'bg-amber-600 text-white hover:bg-amber-700 dark:bg-[#f3ad66] dark:text-[#09090d] dark:hover:bg-[#f7be83]'
            }`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            variant === 'danger'
              ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200 dark:bg-[#ff6b7d]/15 dark:text-[#ff7a8a] dark:ring-[#ff6b7d]/30'
              : 'bg-amber-50 text-amber-600 ring-1 ring-amber-200 dark:bg-[#f3ad66]/15 dark:text-[#f3ad66] dark:ring-[#f3ad66]/30'
          }`}
        >
          <AlertTriangle className="h-4.5 w-4.5" />
        </div>
        <div className="text-sm leading-relaxed text-[var(--ink)]">
          <p>{message}</p>
          {detail && <p className="mt-1.5 text-xs text-[var(--muted)]">{detail}</p>}
        </div>
      </div>
    </Modal>
  );
}
