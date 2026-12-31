'use client';

import {Check, ChevronDown, Search, User} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

export const AVATAR_GRADIENTS: Array<[string, string]> = [
  ['#ffd5b0', '#f39a6b'],
  ['#c9d8ff', '#7f9dff'],
  ['#d6f5e4', '#5fcf98'],
  ['#f1d6ff', '#b98af0'],
  ['#fff0bf', '#e6c25a'],
  ['#c8f0ff', '#65c4f0'],
  ['#ffd4e2', '#f082a9'],
];

export function getInitials(label?: string | null): string {
  const safe = typeof label === 'string' ? label : '';
  const parts = safe.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getAvatarGradient(seed?: string | null): [string, string] {
  const safe = typeof seed === 'string' ? seed : String(seed ?? '');
  let hash = 0;
  for (let i = 0; i < safe.length; i += 1) {
    hash = (hash * 31 + safe.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

interface MediaThumbProps {
  src?: string;
  alt: string;
  fallbackSeed?: string;
  fallbackInitials?: string;
  fallbackIcon?: ReactNode;
  shape?: 'circle' | 'square';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  muted?: boolean;
}

const SIZE_MAP: Record<NonNullable<MediaThumbProps['size']>, string> = {
  xs: 'h-4 w-4 text-[8px]',
  sm: 'h-6 w-6 text-[9.5px]',
  md: 'h-7 w-7 text-[10px]',
  lg: 'h-9 w-9 text-[11px]',
};

export function AvatarThumb({
  src,
  alt,
  fallbackSeed,
  fallbackInitials,
  fallbackIcon,
  shape = 'circle',
  size = 'sm',
  muted = false,
}: MediaThumbProps) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-lg';
  const dims = SIZE_MAP[size];

  if (src && !errored) {
    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-slate-200/80 ring-1 ring-slate-900/12 dark:bg-white/10 dark:ring-white/14 ${radius} ${dims}`}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setErrored(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  if (fallbackIcon || muted) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center border border-dashed border-slate-900/20 bg-slate-900/[0.04] text-[var(--muted)] dark:border-white/20 dark:bg-white/[0.05] ${radius} ${dims}`}
      >
        {fallbackIcon ?? <User className="h-[58%] w-[58%]" strokeWidth={1.9} />}
      </span>
    );
  }

  const [a1, a2] = getAvatarGradient(fallbackSeed || alt || 'PixiaTech');
  const style: CSSProperties = {
    background: `linear-gradient(135deg, ${a1}, ${a2})`,
  };

  return (
    <span
      aria-hidden="true"
      style={style}
      className={`inline-flex shrink-0 items-center justify-center font-semibold tracking-tight text-[#12131a] ring-1 ring-slate-900/10 dark:ring-white/15 ${radius} ${dims}`}
    >
      {fallbackInitials || getInitials(alt)}
    </span>
  );
}

export interface RichSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: string;
  searchText?: string;
  imageUrl?: string;
  fallbackSeed?: string;
  fallbackInitials?: string;
  fallbackIcon?: ReactNode;
  mutedAvatar?: boolean;
}

interface RichSelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  options: RichSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
  mediaShape?: 'circle' | 'square';
  mediaSize?: 'sm' | 'md' | 'lg';
  dropdownMode?: 'popover' | 'inline';
  menuPlacement?: 'bottom' | 'top';
  menuAlign?: 'left' | 'right';
  triggerVariant?: 'input' | 'pill';
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  renderTriggerContent?: (selected: RichSelectOption | undefined, open: boolean) => ReactNode;
}

export function RichSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Sélectionner…',
  disabled = false,
  searchable,
  searchPlaceholder = 'Rechercher…',
  emptyLabel = 'Aucun résultat',
  mediaShape = 'circle',
  mediaSize = 'sm',
  dropdownMode = 'popover',
  menuPlacement = 'bottom',
  menuAlign = 'left',
  triggerVariant = 'input',
  className = '',
  triggerClassName = '',
  menuClassName = '',
  renderTriggerContent,
}: RichSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const showSearch = searchable ?? options.length > 6;
  const selected = useMemo(() => options.find((o) => o.value === value), [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = (o.searchText ?? `${o.label} ${o.sublabel ?? ''} ${o.meta ?? ''}`).toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const idx = filtered.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    if (showSearch) {
      const raf = window.requestAnimationFrame(() => searchInputRef.current?.focus());
      return () => window.cancelAnimationFrame(raf);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex((prev) => (filtered.length === 0 ? 0 : Math.min(prev, filtered.length - 1)));
  }, [filtered.length, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscapeCapture = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscapeCapture, true);
    };
  }, [open]);

  const handleSelect = (opt: RichSelectOption) => {
    onChange(opt.value);
    setOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) handleSelect(target);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const defaultTriggerBase =
    triggerVariant === 'pill'
      ? 'obs-input flex h-9 w-full items-center justify-between gap-2 rounded-full pl-1.5 pr-3 text-left text-xs font-medium transition-colors'
      : 'obs-input flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl pl-2 pr-3 py-1 text-left text-xs transition-colors';

  const positionClass =
    dropdownMode === 'inline'
      ? 'mt-1.5 w-full'
      : `absolute z-50 min-w-full ${menuAlign === 'right' ? 'right-0' : 'left-0'} ${
          menuPlacement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
        }`;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`${
          renderTriggerContent
            ? 'border-0 bg-transparent p-0 rounded-full shadow-none outline-none hover:bg-transparent focus:outline-none focus-visible:outline-none'
            : defaultTriggerBase
        } disabled:cursor-not-allowed disabled:opacity-60 ${triggerClassName}`}
      >
        {renderTriggerContent ? (
          renderTriggerContent(selected, open)
        ) : (
          <>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {selected ? (
                <>
                  <AvatarThumb
                    src={selected.imageUrl}
                    alt={selected.label}
                    fallbackSeed={selected.fallbackSeed ?? selected.label}
                    fallbackInitials={selected.fallbackInitials}
                    fallbackIcon={selected.fallbackIcon}
                    muted={selected.mutedAvatar}
                    shape={mediaShape}
                    size={mediaSize === 'lg' ? 'sm' : mediaSize}
                  />
                  <span className="min-w-0 flex-1 truncate text-[var(--ink)]">
                    {selected.label}
                  </span>
                </>
              ) : (
                <span className="truncate pl-1 text-[var(--muted)]">{placeholder}</span>
              )}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150 ${
                open ? 'rotate-180 text-[var(--ink)]' : ''
              }`}
              aria-hidden="true"
            />
          </>
        )}
      </button>

      {open && (
        <div
          className={`${positionClass} overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel-top)] shadow-[0_18px_48px_-14px_rgba(15,23,42,0.28)] dark:bg-[#15151c] dark:shadow-[0_22px_56px_-14px_rgba(0,0,0,0.85)] ${menuClassName}`}
        >
          {showSearch && (
            <div className="flex items-center gap-2 border-b border-[var(--line)] px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="min-w-0 flex-1 bg-transparent text-xs text-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none"
              />
            </div>
          )}

          <ul
            id={listboxId}
            role="listbox"
            className="max-h-60 overflow-y-auto p-1.5"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-[var(--muted)]">{emptyLabel}</li>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <li key={opt.value || '__empty__'} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/12 text-[var(--ink)] ring-1 ring-inset ring-emerald-600/25 dark:bg-[#4fdc9f]/14 dark:ring-[#4fdc9f]/30'
                          : isActive
                            ? 'bg-slate-900/[0.05] text-[var(--ink)] dark:bg-white/[0.06]'
                            : 'text-[var(--ink-soft)] hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <AvatarThumb
                        src={opt.imageUrl}
                        alt={opt.label}
                        fallbackSeed={opt.fallbackSeed ?? opt.label}
                        fallbackInitials={opt.fallbackInitials}
                        fallbackIcon={opt.fallbackIcon}
                        muted={opt.mutedAvatar}
                        shape={mediaShape}
                        size={mediaSize}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-[var(--ink)]">
                          {opt.label}
                        </span>
                        {opt.sublabel && (
                          <span className="block truncate text-[11px] text-[var(--muted)]">
                            {opt.sublabel}
                          </span>
                        )}
                      </span>
                      {opt.meta && (
                        <span className="shrink-0 font-mono text-[11px] font-medium text-[var(--ink-soft)] tabular-nums">
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-[#4fdc9f]"
                          strokeWidth={2.4}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
