'use client';

import {Camera, FileText, ImageUp, Upload, X} from 'lucide-react';
import {useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent} from 'react';
import {
  formatProofFileSize,
  isImageProofMime,
  sanitizeProofFileName,
  validatePaymentProofMeta,
  type PaymentProofAttachment,
} from '@/lib/estimation-new/shared/paymentProof';

interface AnimatedProofUploadProps {
  value: PaymentProofAttachment | null;
  onChange: (next: PaymentProofAttachment | null) => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}

type UploadPhase = 'idle' | 'leaving' | 'uploading' | 'done';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Lecture du fichier impossible.'));
    };
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function AnimatedProofUpload({
  value,
  onChange,
  onUploadingChange,
  disabled = false,
}: AnimatedProofUploadProps) {
  const inputId = useId();
  const cameraInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<UploadPhase>(value ? 'done' : 'idle');
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState(value ? 100 : 0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(value?.dataUrl ?? null);
  const [meta, setMeta] = useState<{fileName: string; mimeType: string; sizeBytes: number} | null>(
    value
      ? {
          fileName: value.fileName,
          mimeType: value.mimeType,
          sizeBytes: value.sizeBytes,
        }
      : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const cancelTimers = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelTimers();
      revokeObjectUrl();
    };
  }, [cancelTimers, revokeObjectUrl]);

  // Sync reset when parent clears value externally
  useEffect(() => {
    if (!value && phase === 'done') {
      cancelTimers();
      revokeObjectUrl();
      setPreviewUrl(null);
      setMeta(null);
      setProgress(0);
      setCelebrate(false);
      setPhase('idle');
    }
  }, [value, phase, cancelTimers, revokeObjectUrl]);

  const handleSelectedFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file || disabled) return;
      setError(null);
      cancelTimers();
      revokeObjectUrl();

      const mimeType = (file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')).toLowerCase();
      const validation = validatePaymentProofMeta({mimeType, sizeBytes: file.size});
      if (!validation.ok) {
        setError('error' in validation ? validation.error : 'Fichier invalide.');
        return;
      }

      const cleanName = sanitizeProofFileName(file.name);
      const reduced = prefersReducedMotion();
      const localUrl = isImageProofMime(mimeType) ? URL.createObjectURL(file) : null;
      if (localUrl) objectUrlRef.current = localUrl;

      setMeta({fileName: cleanName, mimeType, sizeBytes: file.size});
      setPreviewUrl(localUrl);
      setProgress(0);
      setCelebrate(false);
      onUploadingChange?.(true);

      const dataUrlPromise = (async () => {
        const raw = await readFileAsDataUrl(file);
        if (!isImageProofMime(mimeType) || file.size <= 250_000) return raw;
        return new Promise<string>((resolveCompressed) => {
          const img = new Image();
          img.onload = () => {
            try {
              const maxDim = 1600;
              const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(img.width * scale));
              canvas.height = Math.max(1, Math.round(img.height * scale));
              const ctx = canvas.getContext('2d');
              if (!ctx) return resolveCompressed(raw);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              resolveCompressed(canvas.toDataURL('image/jpeg', 0.85));
            } catch {
              resolveCompressed(raw);
            }
          };
          img.onerror = () => resolveCompressed(raw);
          img.src = raw;
        });
      })();

      const startRevealAnimation = async () => {
        setPhase('uploading');
        let resolvedDataUrl: string;
        try {
          resolvedDataUrl = await dataUrlPromise;
        } catch {
          onUploadingChange?.(false);
          revokeObjectUrl();
          setPreviewUrl(null);
          setMeta(null);
          setPhase('idle');
          setError('Impossible de lire ce fichier. Veuillez réessayer.');
          return;
        }

        const finalize = () => {
          setProgress(100);
          setPhase('done');
          setCelebrate(true);
          onUploadingChange?.(false);
          onChange({
            dataUrl: resolvedDataUrl,
            fileName: cleanName,
            mimeType,
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString(),
          });
        };

        if (reduced) {
          setProgress(50);
          timerRef.current = window.setTimeout(finalize, 120);
          return;
        }

        const durationMs = 1050;
        const startTime = performance.now();

        const tick = (now: number) => {
          const elapsed = now - startTime;
          const t = Math.min(1, elapsed / durationMs);
          // Smooth ease-out curve with subtle mid-upload pause feel
          const eased = 1 - Math.pow(1 - t, 2.35);
          const pct = Math.min(100, Math.round(eased * 100));
          setProgress(pct);
          if (t < 1) {
            rafRef.current = window.requestAnimationFrame(tick);
          } else {
            rafRef.current = null;
            finalize();
          }
        };

        rafRef.current = window.requestAnimationFrame(tick);
      };

      if (reduced) {
        void startRevealAnimation();
      } else {
        setPhase('leaving');
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          void startRevealAnimation();
        }, 180);
      }
    },
    [cancelTimers, disabled, onChange, onUploadingChange, revokeObjectUrl],
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    void handleSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0] ?? null;
    void handleSelectedFile(file);
  };

  const handleRemove = () => {
    if (disabled) return;
    cancelTimers();
    revokeObjectUrl();
    setPreviewUrl(null);
    setMeta(null);
    setProgress(0);
    setCelebrate(false);
    setError(null);
    setPhase('idle');
    onUploadingChange?.(false);
    onChange(null);
  };

  const isCompact = phase === 'uploading' || phase === 'done';
  const isImage = meta ? isImageProofMime(meta.mimeType) : false;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-[var(--ink-soft)]"
        >
          Justificatif / bon de paiement <span className="font-normal text-[var(--muted)]">(optionnel)</span>
        </label>
        <div className="flex items-center gap-1.5">
          <input
            ref={cameraInputRef}
            id={cameraInputId}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={disabled}
            onChange={handleFileInputChange}
            className="sr-only"
            aria-label="Prendre le bon de paiement en photo"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => cameraInputRef.current?.click()}
            className="obs-btn inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium disabled:opacity-50"
          >
            <Camera className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
            <span>Prendre en photo</span>
          </button>
        </div>
      </div>

      {/* Main Animorio-inspired morphing upload box */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          if (!disabled && !isCompact) setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !isCompact) setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={handleDrop}
        className={`proof-upload-shell relative overflow-hidden rounded-2xl border transition-all focus-within:ring-2 focus-within:ring-[var(--accent)]/45 ${
          isCompact
            ? 'h-[96px] border-solid border-[var(--line-strong)] bg-slate-900/[0.02] dark:bg-white/[0.03]'
            : dragOver
              ? 'h-[148px] border-dashed border-[var(--accent)] bg-[var(--accent)]/[0.08]'
              : 'h-[148px] border-dashed border-[var(--line-strong)] bg-slate-900/[0.02] hover:border-[var(--accent)]/55 hover:bg-slate-900/[0.035] dark:bg-white/[0.02] dark:hover:bg-white/[0.04]'
        } ${phase === 'done' ? 'border-emerald-500/40 dark:border-[#5fe0a2]/35' : ''} ${
          disabled ? 'opacity-60' : ''
        }`}
      >
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/heic,image/heif,application/pdf"
          disabled={disabled}
          onChange={handleFileInputChange}
          className="sr-only"
        />

        {/* Dropzone layer (idle & leaving) */}
        {!isCompact && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className={`proof-upload-dropzone flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center focus:outline-none ${
              phase === 'leaving' ? 'is-leaving' : ''
            }`}
          >
            <span
              className={`proof-upload-icon flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--line)] bg-slate-900/[0.03] text-[var(--accent)] dark:bg-white/[0.05] ${
                dragOver ? 'scale-105 border-[var(--accent)]/50' : ''
              }`}
            >
              {dragOver ? (
                <Upload className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ImageUp className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div className="space-y-0.5">
              <p className="text-[12.5px] font-medium text-[var(--ink)]">
                Glissez un bon de paiement ou{' '}
                <span className="text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2">
                  parcourez vos fichiers
                </span>
              </p>
              <p className="text-[11px] text-[var(--muted)]">
                PNG, JPG, WebP, HEIC ou PDF · 5 Mo maximum
              </p>
            </div>
          </button>
        )}

        {/* Compact preview row (uploading & done) */}
        {isCompact && meta && (
          <div className="proof-upload-row flex h-full items-center gap-3.5 px-3.5">
            {/* 64x64 thumbnail with top-to-bottom withdrawing blurred veil */}
            <div
              className={`proof-thumb-frame relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--line)] bg-slate-900/10 dark:bg-black/40 ${
                celebrate ? 'is-pop' : ''
              }`}
            >
              {isImage && previewUrl ? (
                <img
                  src={previewUrl}
                  alt={meta.fileName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[var(--accent)]/10 text-[var(--accent)]">
                  <FileText className="h-6 w-6" aria-hidden="true" />
                  <span className="text-[9px] font-bold uppercase tracking-wider">PDF</span>
                </div>
              )}

              {/* Dark blurred veil withdrawing top-to-bottom */}
              <div
                aria-hidden="true"
                className={`proof-thumb-veil pointer-events-none absolute inset-0 ${
                  phase === 'done' ? 'is-revealed' : ''
                }`}
                style={{clipPath: `inset(${progress}% 0 0 0)`}}
              />

              {/* Accent horizon line tracking the receding veil edge */}
              {phase === 'uploading' && progress > 0 && progress < 100 && (
                <div
                  aria-hidden="true"
                  className="proof-thumb-edge pointer-events-none absolute inset-x-0 h-[2px]"
                  style={{top: `${progress}%`}}
                />
              )}

              {/* Diagonal light sheen sweep on completion */}
              {celebrate && <div aria-hidden="true" className="proof-thumb-sheen" />}

              {/* Emerald completion check badge */}
              {phase === 'done' && (
                <span
                  className="proof-check-badge absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#5fe0a2] text-slate-950 shadow-md ring-2 ring-white/90 dark:ring-[#111318]"
                  aria-label="Téléversé"
                >
                  <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" aria-hidden="true">
                    <path
                      d="M3.5 8.4L6.6 11.4L12.6 4.8"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="proof-check-tick"
                    />
                  </svg>
                </span>
              )}
            </div>

            {/* File details & progress */}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[12.5px] font-semibold text-[var(--ink)]">
                  {meta.fileName}
                </p>
                <span
                  className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                    phase === 'done'
                      ? 'text-emerald-600 dark:text-[#5fe0a2]'
                      : 'text-[var(--accent)]'
                  }`}
                >
                  {phase === 'done' ? 'Téléversé' : `${progress} %`}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
                <span>{formatProofFileSize(meta.sizeBytes)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {phase === 'done'
                    ? 'Prêt à être envoyé avec votre déclaration'
                    : 'Révélation de l’aperçu…'}
                </span>
              </div>

              {/* Progress bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.09]">
                <div
                  className={`proof-progress-bar h-full w-full origin-left rounded-full ${
                    phase === 'done'
                      ? 'bg-emerald-500 dark:bg-[#5fe0a2]'
                      : 'bg-[var(--accent)]'
                  }`}
                  style={{transform: `scaleX(${progress / 100})`}}
                />
              </div>
            </div>

            {/* Remove button */}
            <button
              type="button"
              disabled={disabled}
              onClick={handleRemove}
              aria-label="Retirer le justificatif"
              title="Retirer le justificatif"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-transparent text-[var(--muted)] transition-colors hover:border-[var(--line)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] disabled:opacity-40 dark:hover:bg-white/[0.08]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[11.5px] font-medium text-rose-600 dark:text-[#ff7a8a]">
          {error}
        </p>
      )}
    </div>
  );
}
